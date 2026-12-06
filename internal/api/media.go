package api

import (
	"archive/zip"
	"encoding/base64"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"unicode"
)

var naturalSplitRe = regexp.MustCompile(`(\d+)`)

// OpenResult matches the payload expected by frontend finalizePathAndRender.
type OpenResult struct {
	IsZip      bool             `json:"isZip,omitempty"`
	ZipPath    string           `json:"zipPath,omitempty"`
	FolderPath string           `json:"folderPath"`
	Files      []string         `json:"files"`
	FullPaths  []string         `json:"fullPaths,omitempty"`
	Dimensions []ImageDimension `json:"dimensions,omitempty"`
}

func isSupportedImageExt(name string, includeArchive bool) bool {
	base := filepath.Base(name)
	if strings.HasPrefix(base, ".") {
		return false
	}
	ext := strings.ToLower(filepath.Ext(base))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".psd", ".gif", ".bmp":
		return true
	case ".zip", ".cbz":
		return includeArchive
	default:
		return false
	}
}

func isArchiveExt(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	return ext == ".zip" || ext == ".cbz"
}

// NaturalLess compares two strings using natural numeric ordering (case-insensitive).
func NaturalLess(a, b string) bool {
	pa := naturalSplitRe.Split(a, -1)
	da := naturalSplitRe.FindAllString(a, -1)
	pb := naturalSplitRe.Split(b, -1)
	db := naturalSplitRe.FindAllString(b, -1)

	maxTokens := len(pa) + len(da)
	if len(pb)+len(db) > maxTokens {
		maxTokens = len(pb) + len(db)
	}

	for i := 0; i < maxTokens; i++ {
		if i%2 == 0 {
			var sa, sb string
			if i/2 < len(pa) {
				sa = strings.ToLower(pa[i/2])
			}
			if i/2 < len(pb) {
				sb = strings.ToLower(pb[i/2])
			}
			if sa != sb {
				return sa < sb
			}
		} else {
			idx := i / 2
			hasA := idx < len(da)
			hasB := idx < len(db)
			if !hasA && !hasB {
				continue
			}
			if !hasA {
				return true
			}
			if !hasB {
				return false
			}
			na, errA := strconv.ParseUint(da[idx], 10, 64)
			nb, errB := strconv.ParseUint(db[idx], 10, 64)
			if errA == nil && errB == nil {
				if na != nb {
					return na < nb
				}
			} else if da[idx] != db[idx] {
				return da[idx] < db[idx]
			}
		}
	}
	return len(a) < len(b)
}

func hasNonASCIIOrDigitsOnly(s string) bool {
	for _, r := range s {
		if !unicode.IsDigit(r) {
			return false
		}
	}
	return true
}

// NormalizeFSPath normalizes file:// URLs, Windows UNC paths, and slash styles.
func NormalizeFSPath(p string) string {
	if p == "" {
		return ""
	}

	if strings.HasPrefix(p, "file://") {
		if u, err := url.Parse(p); err == nil {
			unescapedPath, errUnesc := url.PathUnescape(u.Path)
			if errUnesc != nil {
				unescapedPath = u.Path
			}
			if runtime.GOOS == "windows" && len(unescapedPath) >= 3 && unescapedPath[0] == '/' && unescapedPath[2] == ':' {
				p = unescapedPath[1:]
			} else if u.Host != "" {
				p = `\\` + u.Host + strings.ReplaceAll(unescapedPath, "/", `\`)
			} else {
				p = unescapedPath
			}
		}
	}

	if strings.HasPrefix(p, "//") || strings.HasPrefix(p, `\\`) {
		trimmed := strings.TrimLeft(p, `/\`)
		if runtime.GOOS == "windows" {
			return `\\` + filepath.Clean(strings.ReplaceAll(trimmed, "/", `\`))
		}
		return "//" + filepath.Clean(trimmed)
	}

	if runtime.GOOS == "windows" && len(p) >= 3 && p[0] == '/' && p[2] == ':' {
		p = p[1:]
	}

	return filepath.Clean(p)
}

func stripZipSuffix(p string) string {
	if idx := strings.Index(p, "::"); idx >= 0 {
		return p[:idx]
	}
	return p
}

func parentDir(p string) string {
	return filepath.Dir(p)
}

// OpenZipArchive inspects a ZIP/CBZ archive and returns sorted image entries.
func OpenZipArchive(zipPath string) (*OpenResult, error) {
	normZip := NormalizeFSPath(zipPath)
	r, err := zip.OpenReader(normZip)
	if err != nil {
		return nil, err
	}
	defer r.Close()

	var names []string
	for _, f := range r.File {
		if f.FileInfo().IsDir() || strings.HasSuffix(f.Name, "/") {
			continue
		}
		if strings.HasPrefix(f.Name, "__MACOSX/") {
			continue
		}
		if isSupportedImageExt(f.Name, false) {
			names = append(names, f.Name)
		}
	}

	sort.Slice(names, func(i, j int) bool {
		return NaturalLess(names[i], names[j])
	})

	if len(names) == 0 {
		return nil, fmt.Errorf("no supported images inside archive: %s", normZip)
	}

	slashZip := filepath.ToSlash(normZip)
	res := &OpenResult{
		IsZip:      true,
		ZipPath:    slashZip,
		FolderPath: slashZip,
		Files:      names,
	}
	populateOpenResultDimensions(res)
	return res, nil
}

// CollectFolderImages lists supported image files in a directory sorted naturally.
func CollectFolderImages(folderPath string) (*OpenResult, error) {
	normDir := NormalizeFSPath(folderPath)
	entries, err := os.ReadDir(normDir)
	if err != nil {
		return nil, err
	}

	var files []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		if isSupportedImageExt(name, false) {
			files = append(files, name)
		}
	}

	sort.Slice(files, func(i, j int) bool {
		return NaturalLess(files[i], files[j])
	})

	res := &OpenResult{
		FolderPath: filepath.ToSlash(normDir),
		Files:      files,
	}
	populateOpenResultDimensions(res)
	return res, nil
}

// ProcessSelectedFiles normalizes file selection results (single archive or image list).
func ProcessSelectedFiles(fileList []string) *OpenResult {
	if len(fileList) == 0 {
		return nil
	}

	if len(fileList) == 1 && isArchiveExt(fileList[0]) {
		if res, err := OpenZipArchive(fileList[0]); err == nil && len(res.Files) > 0 {
			return res
		}
	}

	var validPaths []string
	for _, p := range fileList {
		norm := NormalizeFSPath(p)
		if info, err := os.Stat(norm); err == nil && !info.IsDir() && isSupportedImageExt(norm, false) {
			validPaths = append(validPaths, norm)
		}
	}
	if len(validPaths) == 0 {
		return nil
	}

	sort.Slice(validPaths, func(i, j int) bool {
		return NaturalLess(filepath.Base(validPaths[i]), filepath.Base(validPaths[j]))
	})

	folderPath := filepath.ToSlash(filepath.Dir(validPaths[0]))
	files := make([]string, len(validPaths))
	fullPaths := make([]string, len(validPaths))
	for i, p := range validPaths {
		files[i] = filepath.Base(p)
		fullPaths[i] = filepath.ToSlash(p)
	}

	res := &OpenResult{
		FolderPath: folderPath,
		Files:      files,
		FullPaths:  fullPaths,
	}
	populateOpenResultDimensions(res)
	return res
}

// CollectDroppedPaths resolves dropped files/folders/archives into an OpenResult.
func CollectDroppedPaths(rawPaths []string) *OpenResult {
	if len(rawPaths) == 0 {
		return nil
	}

	normPaths := make([]string, 0, len(rawPaths))
	for _, raw := range rawPaths {
		if raw == "" {
			continue
		}
		normPaths = append(normPaths, NormalizeFSPath(raw))
	}
	if len(normPaths) == 0 {
		return nil
	}

	if len(normPaths) == 1 && isArchiveExt(normPaths[0]) {
		if info, err := os.Stat(normPaths[0]); err == nil && !info.IsDir() {
			if res, zipErr := OpenZipArchive(normPaths[0]); zipErr == nil && len(res.Files) > 0 {
				return res
			}
		}
	}

	var collected []string
	for _, p := range normPaths {
		info, err := os.Stat(p)
		if err != nil {
			continue
		}
		if info.IsDir() {
			entries, readErr := os.ReadDir(p)
			if readErr != nil {
				continue
			}
			var dirImages []string
			for _, e := range entries {
				if e.IsDir() {
					continue
				}
				if isSupportedImageExt(e.Name(), false) {
					dirImages = append(dirImages, NormalizeFSPath(filepath.Join(p, e.Name())))
				}
			}
			if len(dirImages) == 0 {
				_ = filepath.WalkDir(p, func(path string, d fs.DirEntry, walkErr error) error {
					if walkErr != nil {
						return nil
					}
					name := d.Name()
					if d.IsDir() {
						if path != p && (name == "__MACOSX" || strings.HasPrefix(name, ".")) {
							return filepath.SkipDir
						}
						return nil
					}
					if isSupportedImageExt(name, false) {
						dirImages = append(dirImages, NormalizeFSPath(path))
					}
					return nil
				})
			}
			collected = append(collected, dirImages...)
		} else if isSupportedImageExt(p, false) {
			collected = append(collected, p)
		}
	}

	if len(collected) == 0 {
		return nil
	}

	sort.Slice(collected, func(i, j int) bool {
		return NaturalLess(filepath.Base(collected[i]), filepath.Base(collected[j]))
	})

	folderPath := filepath.ToSlash(filepath.Dir(collected[0]))
	files := make([]string, len(collected))
	fullPaths := make([]string, len(collected))
	for i, p := range collected {
		files[i] = filepath.Base(p)
		fullPaths[i] = filepath.ToSlash(p)
	}

	res := &OpenResult{
		FolderPath: folderPath,
		Files:      files,
		FullPaths:  fullPaths,
	}
	populateOpenResultDimensions(res)
	return res
}

const localMediaPrefix = "/local-media/"

// EncodeMediaURL encodes a local or zip::internal path as a safe same-origin AssetServer path.
func EncodeMediaURL(rawPath string) string {
	return localMediaPrefix + base64.RawURLEncoding.EncodeToString([]byte(rawPath))
}

// MediaExists checks whether the referenced local file or ZIP entry exists.
func MediaExists(filePath string) bool {
	if filePath == "" {
		return false
	}
	if strings.Contains(filePath, "::") {
		parts := strings.SplitN(filePath, "::", 2)
		zipPath := NormalizeFSPath(parts[0])
		internalPath := parts[1]
		r, err := zip.OpenReader(zipPath)
		if err != nil {
			return false
		}
		defer r.Close()
		for _, f := range r.File {
			if f.Name == internalPath {
				return true
			}
		}
		return false
	}
	norm := NormalizeFSPath(filePath)
	info, err := os.Stat(norm)
	return err == nil && !info.IsDir()
}

func readZipEntryBytes(zipPath, internalPath string) ([]byte, error) {
	r, err := zip.OpenReader(NormalizeFSPath(zipPath))
	if err != nil {
		return nil, err
	}
	defer r.Close()

	for _, f := range r.File {
		if f.Name == internalPath {
			rc, openErr := f.Open()
			if openErr != nil {
				return nil, openErr
			}
			defer rc.Close()
			return io.ReadAll(rc)
		}
	}
	return nil, os.ErrNotExist
}

func mimeForExt(ext string) string {
	switch strings.ToLower(ext) {
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".gif":
		return "image/gif"
	case ".bmp":
		return "image/bmp"
	case ".psd":
		return "image/png"
	default:
		return "application/octet-stream"
	}
}

// MediaHandler serves local and ZIP-embedded images (with optional ?w= resize and PSD->PNG conversion).
func MediaHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, localMediaPrefix) {
			http.NotFound(w, r)
			return
		}

		encoded := strings.TrimPrefix(r.URL.Path, localMediaPrefix)
		rawBytesPath, err := base64.RawURLEncoding.DecodeString(encoded)
		if err != nil {
			http.Error(w, "invalid media token", http.StatusBadRequest)
			return
		}
		rawPath := string(rawBytesPath)

		targetW := 0
		if wStr := r.URL.Query().Get("w"); wStr != "" {
			if parsed, pErr := strconv.Atoi(wStr); pErr == nil && parsed > 0 {
				targetW = parsed
				if targetW < minResizeWidth {
					targetW = minResizeWidth
				} else if targetW > maxResizeWidth {
					targetW = maxResizeWidth
				}
			}
		}

		stripY, stripH := 0, 0
		if hStr := r.URL.Query().Get("h"); hStr != "" {
			if parsedH, pErr := strconv.Atoi(hStr); pErr == nil && parsedH > 0 {
				stripH = parsedH
				if yStr := r.URL.Query().Get("y"); yStr != "" {
					if parsedY, yErr := strconv.Atoi(yStr); yErr == nil && parsedY >= 0 {
						stripY = parsedY
					}
				}
			}
		}

		isZipEntry := strings.Contains(rawPath, "::")
		var zipPath, internalPath, normPath, ext, cacheKey string
		var localInfo os.FileInfo

		if isZipEntry {
			parts := strings.SplitN(rawPath, "::", 2)
			zipPath = NormalizeFSPath(parts[0])
			internalPath = parts[1]
			ext = strings.ToLower(filepath.Ext(internalPath))
			if info, statErr := os.Stat(zipPath); statErr == nil {
				cacheKey = fmt.Sprintf("%s::%s@%d", zipPath, internalPath, info.ModTime().UnixNano())
			} else {
				cacheKey = rawPath
			}
		} else {
			normPath = NormalizeFSPath(rawPath)
			ext = strings.ToLower(filepath.Ext(normPath))
			info, statErr := os.Stat(normPath)
			if statErr != nil || info.IsDir() {
				http.NotFound(w, r)
				return
			}
			localInfo = info
			cacheKey = fmt.Sprintf("%s@%d:%d", normPath, info.ModTime().UnixNano(), info.Size())
		}

		// Fast-path: serve cached strip or resized image without re-reading disk or ZIP.
		if stripH > 0 {
			stripKey := fmt.Sprintf("%s|w=%d|y=%d|h=%d", cacheKey, targetW, stripY, stripH)
			if cached, ct, ok := globalMediaCache.get(stripKey); ok {
				w.Header().Set("Content-Type", ct)
				w.Header().Set("Cache-Control", "private, max-age=300")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(cached)
				return
			}
			// If decoded source is already in memory, slice directly without reading disk/ZIP again.
			srcKey := fmt.Sprintf("%s|src|w=%d", cacheKey, targetW)
			if _, ok := globalDecodedSourceCache.get(srcKey); ok {
				if stripBytes, ct, sErr := sliceAndEncodeStrip(nil, ext, targetW, stripY, stripH, cacheKey); sErr == nil {
					w.Header().Set("Content-Type", ct)
					w.Header().Set("Cache-Control", "private, max-age=300")
					w.WriteHeader(http.StatusOK)
					_, _ = w.Write(stripBytes)
					return
				}
			}
		} else if targetW > 0 {
			fullKey := fmt.Sprintf("%s|w=%d", cacheKey, targetW)
			if cached, ct, ok := globalMediaCache.get(fullKey); ok {
				w.Header().Set("Content-Type", ct)
				w.Header().Set("Cache-Control", "private, max-age=300")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(cached)
				return
			}
		}

		// Streaming fast-path for original non-PSD local files (avoids loading huge files into heap).
		if targetW == 0 && stripH == 0 && !isZipEntry && ext != ".psd" {
			f, openErr := os.Open(normPath)
			if openErr != nil {
				http.Error(w, "failed to open file", http.StatusInternalServerError)
				return
			}
			defer f.Close()
			w.Header().Set("Content-Type", mimeForExt(ext))
			w.Header().Set("Cache-Control", "private, max-age=300")
			http.ServeContent(w, r, localInfo.Name(), localInfo.ModTime(), f)
			return
		}

		var data []byte
		if isZipEntry {
			data, err = readZipEntryBytes(zipPath, internalPath)
			if err != nil {
				http.NotFound(w, r)
				return
			}
		} else {
			data, err = os.ReadFile(normPath)
			if err != nil {
				http.Error(w, "failed to read file", http.StatusInternalServerError)
				return
			}
		}

		if stripH > 0 {
			stripBytes, ct, sErr := sliceAndEncodeStrip(data, ext, targetW, stripY, stripH, cacheKey)
			if sErr == nil {
				w.Header().Set("Content-Type", ct)
				w.Header().Set("Cache-Control", "private, max-age=300")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(stripBytes)
				return
			}
		}

		if targetW > 0 {
			resizedBytes, ct, resized, rErr := resizeAndEncode(data, ext, targetW, cacheKey)
			if rErr == nil && resized {
				w.Header().Set("Content-Type", ct)
				w.Header().Set("Cache-Control", "private, max-age=300")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(resizedBytes)
				return
			}
		}

		if ext == ".psd" {
			pngBytes, psdErr := DecodePSDToPNG(data, cacheKey)
			if psdErr != nil {
				fmt.Printf("[PSD_ERR] PSD 디코딩 실패 (%s): %v\n", rawPath, psdErr)
				http.Error(w, "failed to decode PSD", http.StatusInternalServerError)
				return
			}
			data = pngBytes
		}

		w.Header().Set("Content-Type", mimeForExt(ext))
		w.Header().Set("Cache-Control", "private, max-age=300")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	})
}
