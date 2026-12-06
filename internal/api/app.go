package api

import (
	"context"
	"encoding/base64"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// LaunchOpenPayload describes initial files passed via command-line / "Open with".
type LaunchOpenPayload struct {
	SingleResult *OpenResult `json:"singleResult"`
	FolderResult *OpenResult `json:"folderResult,omitempty"`
	TargetFile   string      `json:"targetFile,omitempty"`
	OtherCount   int         `json:"otherCount,omitempty"`
}

// App exposes all ViewerAPI methods bound to the Wails frontend.
type App struct {
	ctx        context.Context
	updater    *updateState
	launchMu   sync.Mutex
	launchArgs []string
	dialogMu   sync.Mutex
}

// NewApp constructs a new App instance.
func NewApp() *App {
	return &App{
		updater: &updateState{},
	}
}

// SetLaunchArgs stores OS command-line arguments passed at startup.
func (a *App) SetLaunchArgs(args []string) {
	a.launchMu.Lock()
	defer a.launchMu.Unlock()
	a.launchArgs = append([]string(nil), args...)
}

// BuildLaunchOpenPayload resolves CLI/Open-with paths and checks for sibling images in the same folder.
func BuildLaunchOpenPayload(args []string) *LaunchOpenPayload {
	var cleanArgs []string
	for _, arg := range args {
		if arg == "" || strings.HasPrefix(arg, "-") {
			continue
		}
		cleanArgs = append(cleanArgs, arg)
	}
	if len(cleanArgs) == 0 {
		return nil
	}

	if len(cleanArgs) == 1 {
		norm := NormalizeFSPath(cleanArgs[0])
		if info, err := os.Stat(norm); err == nil && !info.IsDir() && !isArchiveExt(norm) && isSupportedImageExt(norm, false) {
			singleRes := ProcessSelectedFiles([]string{norm})
			if singleRes == nil || len(singleRes.Files) == 0 {
				return nil
			}
			payload := &LaunchOpenPayload{
				SingleResult: singleRes,
				TargetFile:   filepath.Base(norm),
			}
			if folderRes, folderErr := CollectFolderImages(filepath.Dir(norm)); folderErr == nil && len(folderRes.Files) > 1 {
				payload.FolderResult = folderRes
				payload.OtherCount = len(folderRes.Files) - 1
			}
			return payload
		}
	}

	res := CollectDroppedPaths(cleanArgs)
	if res == nil || len(res.Files) == 0 {
		return nil
	}
	return &LaunchOpenPayload{
		SingleResult: res,
	}
}

// GetLaunchOpenPayload returns and clears any pending startup file-open payload.
func (a *App) GetLaunchOpenPayload() *LaunchOpenPayload {
	a.launchMu.Lock()
	args := a.launchArgs
	a.launchArgs = nil
	a.launchMu.Unlock()
	return BuildLaunchOpenPayload(args)
}

// Startup initializes runtime context, restores window position, and registers file drop handling.
func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx

	go RegisterFileAssociation()

	settings := LoadAllSettings()
	if winCfg, ok := settings["window"].(map[string]any); ok {
		if runtime.GOOS == "darwin" {
			w, hasW := toIntPtr(winCfg["width"])
			h, hasH := toIntPtr(winCfg["height"])
			if hasW && hasH && w >= 200 && h >= 200 {
				wailsruntime.WindowSetSize(ctx, w, h)
			}
		}
		x, hasX := toIntPtr(winCfg["x"])
		y, hasY := toIntPtr(winCfg["y"])
		if hasX && hasY && x > -1000 && y > -1000 {
			wailsruntime.WindowSetPosition(ctx, x, y)
		}
	}

	wailsruntime.OnFileDrop(ctx, func(x, y int, paths []string) {
		res := CollectDroppedPaths(paths)
		w, _ := wailsruntime.WindowGetSize(ctx)
		wailsruntime.EventsEmit(ctx, "wails:files-dropped", map[string]any{
			"result":      res,
			"x":           x,
			"y":           y,
			"windowWidth": w,
		})
	})
}

// Context returns the stored Wails runtime context.
func (a *App) Context() context.Context {
	return a.ctx
}

// MediaHandler returns the HTTP handler for serving local and ZIP-embedded media.
func (a *App) MediaHandler() http.Handler {
	return MediaHandler()
}

// SaveCurrentWindowState saves the current window size and position to settings.json.
func (a *App) SaveCurrentWindowState() {
	if a.ctx == nil {
		return
	}
	w, h := wailsruntime.WindowGetSize(a.ctx)
	x, y := wailsruntime.WindowGetPosition(a.ctx)
	SyncWindowSettings(w, h, x, y)
}

// SyncWindowState is callable from JS to persist window bounds after resize/move.
func (a *App) SyncWindowState() bool {
	a.SaveCurrentWindowState()
	return true
}

func (a *App) CheckForUpdates() map[string]any {
	return CheckForUpdates()
}

func (a *App) StartUpdateDownload(downloadURL string) bool {
	return a.updater.startDownload(a.ctx, downloadURL)
}

func (a *App) DownloadAndInstallUpdate(downloadURL string) bool {
	return a.StartUpdateDownload(downloadURL)
}

func (a *App) CancelUpdate() bool {
	return a.updater.cancel()
}

func (a *App) ApplyUpdateAndRelaunch() bool {
	return a.updater.applyAndRelaunch(a.ctx)
}

func (a *App) GetSettings() map[string]any {
	return LoadAllSettings()
}

func (a *App) SaveSettings(settings map[string]any) bool {
	if settings == nil {
		return false
	}
	current := LoadAllSettings()
	DeepMerge(current, settings)
	if err := SaveAllSettings(current); err != nil {
		fmt.Printf("설정 저장 실패: %v\n", err)
		return false
	}
	return true
}

func (a *App) OpenFolderDialog() *OpenResult {
	if a.ctx == nil || !a.dialogMu.TryLock() {
		return nil
	}
	defer a.dialogMu.Unlock()

	folderPath, err := openNativeFolderDialog(a.ctx, "웹툰 폴더 선택")
	if err != nil {
		fmt.Printf("[DIALOG] 폴더 선택 대화상자 오류: %v\n", err)
		return nil
	}
	if folderPath == "" {
		return nil
	}
	res, err := CollectFolderImages(folderPath)
	if err != nil {
		fmt.Printf("폴더 열기 오류: %v\n", err)
		return nil
	}
	return res
}

func (a *App) OpenFileDialog() *OpenResult {
	if a.ctx == nil || !a.dialogMu.TryLock() {
		return nil
	}
	defer a.dialogMu.Unlock()

	files, err := openNativeFilesDialog(a.ctx, "이미지 / PSD / ZIP 파일 선택", []string{
		"jpg", "jpeg", "png", "webp", "psd", "gif", "bmp", "zip", "cbz",
	})
	if err != nil {
		fmt.Printf("[DIALOG] 파일 선택 대화상자 오류: %v\n", err)
		return nil
	}
	if len(files) == 0 {
		return nil
	}
	return ProcessSelectedFiles(files)
}

func (a *App) OpenHistoryPath(targetPath string, isZip bool) *OpenResult {
	norm := NormalizeFSPath(targetPath)
	if norm == "" {
		return nil
	}
	info, err := os.Stat(norm)
	if err != nil {
		return nil
	}
	if info.IsDir() {
		res, err := CollectFolderImages(norm)
		if err != nil || res == nil || len(res.Files) == 0 {
			return nil
		}
		return res
	}
	if isZip || isArchiveExt(norm) {
		res, err := OpenZipArchive(norm)
		if err != nil || res == nil || len(res.Files) == 0 {
			return nil
		}
		return res
	}
	return ProcessSelectedFiles([]string{norm})
}

func (a *App) SelectCaptureDir() string {
	if a.ctx == nil || !a.dialogMu.TryLock() {
		return ""
	}
	defer a.dialogMu.Unlock()

	folderPath, err := openNativeFolderDialog(a.ctx, "캡처 저장 폴더 선택")
	if err != nil || folderPath == "" {
		return ""
	}
	return strings.ReplaceAll(NormalizeFSPath(folderPath), `\`, `/`)
}

// ProcessDroppedPaths is preserved for pywebview API compatibility; native drops arrive via wails:files-dropped.
func (a *App) ProcessDroppedPaths() *OpenResult {
	return nil
}

func (a *App) OpenFileLocation(path string) bool {
	return OpenFileLocation(path)
}

func (a *App) GetImageData(filePath string) string {
	if !MediaExists(filePath) {
		return ""
	}
	return EncodeMediaURL(filePath)
}

func (a *App) ConvertPsdData(dataStr string) string {
	if dataStr == "" {
		return ""
	}
	encoded := dataStr
	if idx := strings.IndexByte(dataStr, ','); idx >= 0 {
		encoded = dataStr[idx+1:]
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		fmt.Printf("PSD Base64 디코딩 실패: %v\n", err)
		return ""
	}
	out, err := DecodePSDToDataURL(raw)
	if err != nil {
		fmt.Printf("PSD 데이터 변환 실패: %v\n", err)
		return ""
	}
	return out
}

func (a *App) SaveImage(dataURL, filename string) bool {
	if err := SaveCaptureImage(dataURL, filename); err != nil {
		fmt.Printf("저장 실패: %v\n", err)
		return false
	}
	return true
}

func (a *App) CaptureOriginalRegion(req CaptureRegionRequest) bool {
	if err := SaveCaptureRegion(req); err != nil {
		fmt.Printf("원본 영역 캡처 실패: %v\n", err)
		return false
	}
	return true
}

func (a *App) OpenNewWindow() bool {
	return OpenNewWindow()
}

func (a *App) DebugLog(msg string) bool {
	fmt.Printf("[JS DEBUG] %s\n", msg)
	return true
}
