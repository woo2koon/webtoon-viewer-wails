package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

const releasesURL = "https://api.github.com/repos/woo2koon/webtoon-viewer-wails/releases"

var (
	releaseChecksumsMu sync.Mutex
	releaseChecksums   = map[string]string{} // downloadURL -> checksum asset URL
)

type updateState struct {
	mu                   sync.Mutex
	downloadedUpdatePath string
	updateMountPoint     string
	updateExtractDir     string
	newAppPath           string
}

type githubAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

type githubRelease struct {
	Draft   bool          `json:"draft"`
	TagName string        `json:"tag_name"`
	Assets  []githubAsset `json:"assets"`
}

func parseVersionParts(v string) []int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		if n, err := strconv.Atoi(p); err == nil {
			out = append(out, n)
		}
	}
	return out
}

func compareVersions(a, b []int) int {
	maxLen := len(a)
	if len(b) > maxLen {
		maxLen = len(b)
	}
	for i := 0; i < maxLen; i++ {
		var va, vb int
		if i < len(a) {
			va = a[i]
		}
		if i < len(b) {
			vb = b[i]
		}
		if va < vb {
			return -1
		}
		if va > vb {
			return 1
		}
	}
	return 0
}

// CheckForUpdates queries GitHub releases for a newer version matching the current OS.
func CheckForUpdates() map[string]any {
	client := &http.Client{Timeout: 10 * time.Second}
	req, err := http.NewRequest(http.MethodGet, releasesURL, nil)
	if err != nil {
		return map[string]any{"update_available": false, "error": err.Error()}
	}
	req.Header.Set("User-Agent", "WebtoonViewerUpdater")

	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("Update check failed: %v\n", err)
		return map[string]any{"update_available": false, "error": err.Error()}
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return map[string]any{"update_available": false}
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return map[string]any{"update_available": false, "error": err.Error()}
	}

	var releases []githubRelease
	if err := json.Unmarshal(body, &releases); err != nil {
		var single githubRelease
		if errSingle := json.Unmarshal(body, &single); errSingle != nil {
			return map[string]any{"update_available": false, "error": err.Error()}
		}
		releases = []githubRelease{single}
	}

	vCurrent := parseVersionParts(AppVersion)

	type candidate struct {
		verParts []int
		tag      string
		rel      githubRelease
	}
	var candidates []candidate
	for _, rel := range releases {
		if rel.Draft {
			continue
		}
		tagVer := strings.TrimPrefix(rel.TagName, "v")
		vRel := parseVersionParts(tagVer)
		if len(vRel) > 0 && compareVersions(vRel, vCurrent) > 0 {
			candidates = append(candidates, candidate{verParts: vRel, tag: tagVer, rel: rel})
		}
	}

	sort.Slice(candidates, func(i, j int) bool {
		return compareVersions(candidates[i].verParts, candidates[j].verParts) > 0
	})

	isMac := runtime.GOOS == "darwin"
	for _, cand := range candidates {
		var downloadURL string
		var checksumURL string
		for _, asset := range cand.rel.Assets {
			fname := strings.ToLower(asset.Name)
			if fname == "checksums.txt" || fname == "sha256sums.txt" || strings.HasSuffix(fname, ".sha256") {
				if checksumURL == "" {
					checksumURL = asset.BrowserDownloadURL
				}
				continue
			}
			if downloadURL == "" {
				if isMac {
					if strings.HasSuffix(fname, ".dmg") || strings.HasSuffix(fname, ".pkg") || (strings.Contains(fname, "mac") && strings.HasSuffix(fname, ".zip")) {
						downloadURL = asset.BrowserDownloadURL
					}
				} else {
					if strings.HasSuffix(fname, ".exe") || strings.HasSuffix(fname, ".msi") {
						downloadURL = asset.BrowserDownloadURL
					}
				}
			}
		}
		if downloadURL != "" {
			if checksumURL != "" {
				releaseChecksumsMu.Lock()
				releaseChecksums[downloadURL] = checksumURL
				releaseChecksumsMu.Unlock()
			}
			res := map[string]any{
				"update_available": true,
				"version":          cand.tag,
				"download_url":     downloadURL,
			}
			if checksumURL != "" {
				res["checksum_url"] = checksumURL
			}
			return res
		}
	}

	return map[string]any{"update_available": false}
}

func (u *updateState) startDownload(ctx context.Context, downloadURL string) bool {
	go func() {
		emitFailed := func(msg string) {
			if ctx != nil {
				wailsruntime.EventsEmit(ctx, "update:failed", msg)
			}
		}
		emitProgress := func(percent int, status string) {
			if ctx != nil {
				wailsruntime.EventsEmit(ctx, "update:progress", map[string]any{
					"percent":    percent,
					"statusText": status,
				})
			}
		}

		tempDir := os.TempDir()
		filename := sanitizeDownloadFilename(downloadURL)
		destPath := filepath.Join(tempDir, filename)

		u.mu.Lock()
		u.downloadedUpdatePath = destPath
		u.updateMountPoint = ""
		u.updateExtractDir = ""
		u.newAppPath = ""
		u.mu.Unlock()

		client := &http.Client{Timeout: 0}
		req, err := http.NewRequest(http.MethodGet, downloadURL, nil)
		if err != nil {
			emitFailed(err.Error())
			return
		}
		req.Header.Set("User-Agent", "WebtoonViewerUpdater")

		resp, err := client.Do(req)
		if err != nil {
			emitFailed(err.Error())
			return
		}
		defer resp.Body.Close()

		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			emitFailed(fmt.Sprintf("HTTP %d", resp.StatusCode))
			return
		}

		outFile, err := os.Create(destPath)
		if err != nil {
			emitFailed(err.Error())
			return
		}

		totalSize := resp.ContentLength
		var downloaded int64
		buf := make([]byte, 64*1024)
		lastPercent := -1

		for {
			n, readErr := resp.Body.Read(buf)
			if n > 0 {
				if _, writeErr := outFile.Write(buf[:n]); writeErr != nil {
					_ = outFile.Close()
					emitFailed(writeErr.Error())
					return
				}
				downloaded += int64(n)
				if totalSize > 0 {
					percent := int((downloaded * 100) / totalSize)
					if percent > 100 {
						percent = 100
					}
					if percent != lastPercent {
						lastPercent = percent
						emitProgress(percent, fmt.Sprintf("최신 버전을 다운로드하고 있습니다. (%d%%)", percent))
					}
				}
			}
			if readErr == io.EOF {
				break
			}
			if readErr != nil {
				_ = outFile.Close()
				emitFailed(readErr.Error())
				return
			}
		}
		_ = outFile.Close()

		releaseChecksumsMu.Lock()
		checksumURL := releaseChecksums[downloadURL]
		releaseChecksumsMu.Unlock()
		if checksumURL != "" {
			emitProgress(100, "다운로드 파일 무결성(SHA-256) 검증 중...")
			if verifyErr := verifyDownloadedChecksum(destPath, filename, checksumURL); verifyErr != nil {
				_ = os.Remove(destPath)
				fmt.Printf("[UPDATER_ERR] 체크섬 검증 실패: %v\n", verifyErr)
				emitFailed("업데이트 파일 무결성 검증에 실패했습니다.")
				return
			}
		}

		if runtime.GOOS == "darwin" {
			lowerDest := strings.ToLower(destPath)
			if strings.HasSuffix(lowerDest, ".dmg") {
				emitProgress(100, "설치 패키지 마운트 및 검증 중...")
				mountDir := filepath.Join(tempDir, "webtoon_viewer_update_mount")
				_ = exec.Command("hdiutil", "detach", mountDir, "-force").Run()
				_ = os.MkdirAll(mountDir, 0o755)

				cmd := exec.Command("hdiutil", "attach", destPath, "-nobrowse", "-readonly", "-mountpoint", mountDir)
				out, mountErr := cmd.CombinedOutput()
				if mountErr != nil {
					fmt.Printf("[UPDATER_ERR] DMG 마운트 실패: %s\n", string(out))
					emitFailed("설치 패키지 마운트에 실패했습니다.")
					return
				}

				appInMount := findAppBundleInDir(mountDir)
				if appInMount == "" {
					_ = exec.Command("hdiutil", "detach", mountDir, "-force").Run()
					emitFailed("설치 패키지에서 앱(.app)을 찾을 수 없습니다.")
					return
				}

				u.mu.Lock()
				u.updateMountPoint = mountDir
				u.newAppPath = appInMount
				u.mu.Unlock()
			} else if strings.HasSuffix(lowerDest, ".zip") {
				emitProgress(100, "설치 패키지 압축 해제 및 검증 중...")
				extractDir := filepath.Join(tempDir, "webtoon_viewer_update_extract")
				_ = os.RemoveAll(extractDir)
				if mkErr := os.MkdirAll(extractDir, 0o755); mkErr != nil {
					emitFailed("임시 폴더 생성에 실패했습니다.")
					return
				}

				cmd := exec.Command("/usr/bin/ditto", "-xk", destPath, extractDir)
				out, zipErr := cmd.CombinedOutput()
				if zipErr != nil {
					fmt.Printf("[UPDATER_ERR] ZIP 압축 해제 실패: %s\n", string(out))
					_ = os.RemoveAll(extractDir)
					emitFailed("설치 패키지 압축 해제에 실패했습니다.")
					return
				}

				appInExtract := findAppBundleInDir(extractDir)
				if appInExtract == "" {
					_ = os.RemoveAll(extractDir)
					emitFailed("압축 해제된 패키지에서 앱(.app)을 찾을 수 없습니다.")
					return
				}

				u.mu.Lock()
				u.updateExtractDir = extractDir
				u.newAppPath = appInExtract
				u.mu.Unlock()
			}
		}

		if ctx != nil {
			wailsruntime.EventsEmit(ctx, "update:ready")
		}
	}()
	return true
}

func (u *updateState) cancel() bool {
	u.mu.Lock()
	mountPoint := u.updateMountPoint
	extractDir := u.updateExtractDir
	dmgPath := u.downloadedUpdatePath
	u.updateMountPoint = ""
	u.updateExtractDir = ""
	u.downloadedUpdatePath = ""
	u.newAppPath = ""
	u.mu.Unlock()

	if mountPoint != "" && runtime.GOOS == "darwin" {
		_ = exec.Command("hdiutil", "detach", mountPoint, "-force").Run()
	}
	if extractDir != "" {
		_ = os.RemoveAll(extractDir)
	}
	if dmgPath != "" {
		_ = os.Remove(dmgPath)
	}
	return true
}

func (u *updateState) applyAndRelaunch(ctx context.Context) bool {
	u.mu.Lock()
	exePath := u.downloadedUpdatePath
	newApp := u.newAppPath
	mountPoint := u.updateMountPoint
	extractDir := u.updateExtractDir
	u.mu.Unlock()

	if runtime.GOOS == "darwin" {
		targetApp := "/Applications/WebtoonViewerPro.app"
		if curExe, err := os.Executable(); err == nil {
			p := filepath.Clean(curExe)
			for i := 0; i < 3; i++ {
				p = filepath.Dir(p)
			}
			if strings.HasSuffix(p, ".app") {
				if _, statErr := os.Stat(p); statErr == nil {
					targetApp = p
				}
			}
		}

		pid := os.Getpid()
		script := fmt.Sprintf(`#!/bin/bash
while kill -0 %d 2>/dev/null; do
    sleep 0.1
done

if [ -d %q ]; then
    BACKUP_APP="%s.bak.$$"
    rm -rf "$BACKUP_APP"
    if [ -d %q ]; then
        mv %q "$BACKUP_APP" || exit 1
    fi
    if /usr/bin/ditto %q %q; then
        xattr -dr com.apple.quarantine %q 2>/dev/null || true
        rm -rf "$BACKUP_APP"
    else
        rm -rf %q
        if [ -d "$BACKUP_APP" ]; then
            mv "$BACKUP_APP" %q
        fi
        exit 1
    fi
fi

if [ -n %q ]; then
    hdiutil detach %q -force 2>/dev/null || true
fi

if [ -n %q ]; then
    rm -rf %q 2>/dev/null || true
fi

if [ -f %q ]; then
    rm -f %q 2>/dev/null || true
fi

open -n %q
rm -f "$0" 2>/dev/null || true
`, pid, newApp, targetApp, targetApp, targetApp, newApp, targetApp, targetApp, targetApp, targetApp, mountPoint, mountPoint, extractDir, extractDir, exePath, exePath, targetApp)

		scriptPath := filepath.Join(os.TempDir(), fmt.Sprintf("webtoon_relaunch_%d.sh", pid))
		if err := os.WriteFile(scriptPath, []byte(script), 0o755); err != nil {
			if ctx != nil {
				wailsruntime.EventsEmit(ctx, "update:failed", err.Error())
			}
			return false
		}
		if err := exec.Command("/bin/bash", scriptPath).Start(); err != nil {
			if ctx != nil {
				wailsruntime.EventsEmit(ctx, "update:failed", err.Error())
			}
			return false
		}
		time.Sleep(300 * time.Millisecond)
		os.Exit(0)
		return true
	}

	if exePath != "" {
		if _, err := os.Stat(exePath); err == nil {
			if runtime.GOOS == "windows" && !isInstallerAssetName(exePath) {
				if curExe, exeErr := os.Executable(); exeErr == nil {
					if selfErr := launchWindowsSelfUpdate(os.Getpid(), exePath, filepath.Clean(curExe)); selfErr != nil {
						if ctx != nil {
							wailsruntime.EventsEmit(ctx, "update:failed", selfErr.Error())
						}
						return false
					}
					time.Sleep(300 * time.Millisecond)
					os.Exit(0)
					return true
				}
			}
			if launchErr := LaunchInstaller(exePath); launchErr != nil {
				if ctx != nil {
					wailsruntime.EventsEmit(ctx, "update:failed", launchErr.Error())
				}
				return false
			}
		}
	}
	time.Sleep(500 * time.Millisecond)
	os.Exit(0)
	return true
}

func isInstallerAssetName(p string) bool {
	lower := strings.ToLower(filepath.Base(p))
	return strings.HasSuffix(lower, ".msi") || strings.Contains(lower, "setup") || strings.Contains(lower, "installer")
}

func findAppBundleInDir(dir string) string {
	for _, preferred := range []string{"WebtoonViewerPro.app", "Webtoon Viewer Pro.app"} {
		candidate := filepath.Join(dir, preferred)
		if info, err := os.Stat(candidate); err == nil && info.IsDir() {
			return candidate
		}
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	for _, entry := range entries {
		if entry.IsDir() && strings.HasSuffix(entry.Name(), ".app") {
			return filepath.Join(dir, entry.Name())
		}
	}
	return ""
}

func sanitizeDownloadFilename(downloadURL string) string {
	var rawName string
	if u, err := url.Parse(downloadURL); err == nil && u.Path != "" {
		rawName = path.Base(u.Path)
	} else {
		trimmed := strings.SplitN(downloadURL, "?", 2)[0]
		parts := strings.Split(trimmed, "/")
		rawName = parts[len(parts)-1]
	}
	base := filepath.Base(strings.TrimSpace(rawName))
	if base == "" || base == "." || base == "/" || base == `\` {
		return "WebtoonViewerPro_Update"
	}
	return base
}

func parseChecksumFile(content, targetFilename string) (string, bool) {
	targetLower := strings.ToLower(filepath.Base(targetFilename))
	for _, line := range strings.Split(content, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		hash := strings.ToLower(fields[0])
		if len(hash) != 64 {
			continue
		}
		if _, err := hex.DecodeString(hash); err != nil {
			continue
		}
		// Single-hash .sha256 file (hash only)
		if len(fields) == 1 {
			return hash, true
		}
		fname := strings.TrimPrefix(fields[1], "*")
		if strings.ToLower(filepath.Base(fname)) == targetLower {
			return hash, true
		}
	}
	return "", false
}

func verifyFileSHA256(filePath, expectedHex string) error {
	f, err := os.Open(filePath)
	if err != nil {
		return err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	actual := hex.EncodeToString(h.Sum(nil))
	if !strings.EqualFold(actual, strings.TrimSpace(expectedHex)) {
		return fmt.Errorf("sha256 mismatch: expected %s, got %s", expectedHex, actual)
	}
	return nil
}

func verifyDownloadedChecksum(destPath, filename, checksumURL string) error {
	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequest(http.MethodGet, checksumURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "WebtoonViewerUpdater")

	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("checksum fetch HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}

	expected, ok := parseChecksumFile(string(body), filename)
	if !ok {
		return fmt.Errorf("no matching sha256 entry for %s", filename)
	}
	return verifyFileSHA256(destPath, expected)
}
