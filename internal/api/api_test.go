package api

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"testing"
)

func TestNaturalLess(t *testing.T) {
	items := []string{"10화_02.png", "2화_10.png", "2화_2.png", "001.jpg", "a10.png", "a2.png"}
	sort.Slice(items, func(i, j int) bool {
		return NaturalLess(items[i], items[j])
	})

	want := []string{"001.jpg", "2화_2.png", "2화_10.png", "10화_02.png", "a2.png", "a10.png"}
	for i := range want {
		if items[i] != want[i] {
			t.Fatalf("index %d: got %q, want %q (all=%v)", i, items[i], want[i], items)
		}
	}
}

func TestNormalizeFSPath(t *testing.T) {
	if runtime.GOOS == "windows" {
		if got := NormalizeFSPath("file:///C:/webtoon/ep%201/01.png"); got != `C:\webtoon\ep 1\01.png` {
			t.Fatalf("file URL got %q", got)
		}
		if got := NormalizeFSPath("/C:/webtoon/01.png"); got != `C:\webtoon\01.png` {
			t.Fatalf("leading slash got %q", got)
		}
		if got := NormalizeFSPath("//NasServer/Share/webtoon/01.png"); got != `\\NasServer\Share\webtoon\01.png` {
			t.Fatalf("UNC slash got %q", got)
		}
		if got := NormalizeFSPath(`\\NasServer\Share\webtoon\01.png`); got != `\\NasServer\Share\webtoon\01.png` {
			t.Fatalf("UNC backslash got %q", got)
		}
	} else {
		if got := NormalizeFSPath("file:///tmp/ep%201/01.png"); got != "/tmp/ep 1/01.png" {
			t.Fatalf("posix file URL got %q", got)
		}
	}
}

func TestSettingsLifecycleAndSync(t *testing.T) {
	tmp := t.TempDir()
	prev := settingsDirOverride
	settingsDirOverride = tmp
	defer func() { settingsDirOverride = prev }()

	s := LoadAllSettings()
	appCfg, ok := s["app"].(map[string]any)
	if !ok || appCfg["viewMode"] != "fit" {
		t.Fatalf("unexpected default settings: %#v", s)
	}

	if err := SaveAllSettings(map[string]any{
		"window": map[string]any{"width": 800, "height": 900, "x": 100, "y": 50},
		"app":    map[string]any{"darkMode": true},
		"resume": map[string]any{"ep1": 420},
	}); err != nil {
		t.Fatalf("SaveAllSettings failed: %v", err)
	}

	// Minimized coordinates (-32000) and tiny dimensions must be ignored
	SyncWindowSettings(800, 900, -32000, -32000, false)
	SyncWindowSettings(100, 100, 10, 10, false)

	reloaded := LoadAllSettings()
	winCfg := reloaded["window"].(map[string]any)
	if toInt(winCfg["width"], 0) != 800 || toInt(winCfg["x"], 0) != 100 {
		t.Fatalf("window settings overwritten unexpectedly: %#v", winCfg)
	}

	// Maximized state preserves previous normal bounds while setting maximized=true
	SyncWindowSettings(1920, 1080, 0, 0, true)
	reloadedMax := LoadAllSettings()
	winCfgMax := reloadedMax["window"].(map[string]any)
	if winCfgMax["maximized"] != true || toInt(winCfgMax["width"], 0) != 800 || toInt(winCfgMax["x"], 0) != 100 {
		t.Fatalf("maximized window settings unexpected: %#v", winCfgMax)
	}

	merged := DeepMerge(reloaded, map[string]any{
		"app": map[string]any{"stepAmount": 250},
	})
	appMerged := merged["app"].(map[string]any)
	if appMerged["darkMode"] != true || toInt(appMerged["stepAmount"], 0) != 250 {
		t.Fatalf("DeepMerge failed: %#v", appMerged)
	}

	// Corrupt JSON must recover to defaults
	if err := os.WriteFile(filepath.Join(tmp, "settings.json"), []byte("{bad-json"), 0o644); err != nil {
		t.Fatal(err)
	}
	recovered := LoadAllSettings()
	if recovered["app"].(map[string]any)["viewMode"] != "fit" {
		t.Fatalf("corrupt JSON did not recover: %#v", recovered)
	}
}

func TestZipOpenAndMediaHandler(t *testing.T) {
	tmp := t.TempDir()
	defer CloseZipReaderCache()
	zipPath := filepath.Join(tmp, "episode_1.cbz")

	zf, err := os.Create(zipPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(zf)

	writeEntry := func(name string, data []byte) {
		w, createErr := zw.Create(name)
		if createErr != nil {
			t.Fatal(createErr)
		}
		if _, writeErr := w.Write(data); writeErr != nil {
			t.Fatal(writeErr)
		}
	}

	pngBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}
	writeEntry("__MACOSX/._01.png", []byte("junk"))
	writeEntry("10.png", pngBytes)
	writeEntry("2.png", pngBytes)
	writeEntry("notes.txt", []byte("ignore"))
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := zf.Close(); err != nil {
		t.Fatal(err)
	}

	res, err := OpenZipArchive(zipPath)
	if err != nil {
		t.Fatalf("OpenZipArchive failed: %v", err)
	}
	if !res.IsZip || len(res.Files) != 2 || res.Files[0] != "2.png" || res.Files[1] != "10.png" {
		t.Fatalf("unexpected ZIP open result: %#v", res)
	}

	// CollectDroppedPaths on ZIP
	dropRes := CollectDroppedPaths([]string{zipPath})
	if dropRes == nil || !dropRes.IsZip || len(dropRes.Files) != 2 {
		t.Fatalf("CollectDroppedPaths failed: %#v", dropRes)
	}

	// MediaHandler serving zip::internal entry
	handler := MediaHandler()
	mediaURL := EncodeMediaURL(res.ZipPath + "::2.png")
	req := httptest.NewRequest(http.MethodGet, mediaURL, nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("MediaHandler status = %d, want 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
		t.Fatalf("Content-Type = %q, want image/png", ct)
	}
	if rec.Body.Len() != len(pngBytes) {
		t.Fatalf("body len = %d, want %d", rec.Body.Len(), len(pngBytes))
	}

	// Missing entry -> 404
	missReq := httptest.NewRequest(http.MethodGet, EncodeMediaURL(res.ZipPath+"::missing.png"), nil)
	missRec := httptest.NewRecorder()
	handler.ServeHTTP(missRec, missReq)
	if missRec.Code != http.StatusNotFound {
		t.Fatalf("missing MediaHandler status = %d, want 404", missRec.Code)
	}
}

func TestDecodePSDCorruptNoPanic(t *testing.T) {
	if _, err := DecodePSDToPNG([]byte("not-a-psd-file"), "corrupt-key"); err == nil {
		t.Fatal("expected error for corrupt PSD input")
	}
}

func TestCollectDroppedNestedFolder(t *testing.T) {
	tmp := t.TempDir()
	nested := filepath.Join(tmp, "에피소드1", "cuts")
	if err := os.MkdirAll(nested, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(tmp, "__MACOSX"), 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(tmp, "__MACOSX", "._01.png"), []byte("junk"), 0o644)
	_ = os.WriteFile(filepath.Join(nested, "10.png"), []byte("img"), 0o644)
	_ = os.WriteFile(filepath.Join(nested, "2.png"), []byte("img"), 0o644)

	res := CollectDroppedPaths([]string{tmp})
	if res == nil || len(res.Files) != 2 || res.Files[0] != "2.png" || res.Files[1] != "10.png" {
		t.Fatalf("unexpected nested folder drop result: %#v", res)
	}
}

func TestBuildLaunchOpenPayload(t *testing.T) {
	tmp := t.TempDir()
	img1 := filepath.Join(tmp, "01.png")
	img2 := filepath.Join(tmp, "02.png")
	_ = os.WriteFile(img1, []byte("a"), 0o644)
	_ = os.WriteFile(img2, []byte("b"), 0o644)

	p := BuildLaunchOpenPayload([]string{img1})
	if p == nil || p.SingleResult == nil || len(p.SingleResult.Files) != 1 {
		t.Fatalf("expected single result, got %#v", p)
	}
	if p.FolderResult == nil || len(p.FolderResult.Files) != 2 || p.OtherCount != 1 {
		t.Fatalf("expected folder prompt with otherCount=1, got %#v", p)
	}

	// Single image alone in folder -> no folder prompt needed
	aloneDir := t.TempDir()
	aloneImg := filepath.Join(aloneDir, "only.png")
	_ = os.WriteFile(aloneImg, []byte("x"), 0o644)
	p2 := BuildLaunchOpenPayload([]string{aloneImg})
	if p2 == nil || p2.SingleResult == nil || p2.FolderResult != nil || p2.OtherCount != 0 {
		t.Fatalf("expected single-only payload without folderResult, got %#v", p2)
	}
}

func TestCollectFolderSkipsAppleDouble(t *testing.T) {
	tmp := t.TempDir()
	_ = os.WriteFile(filepath.Join(tmp, "._1.jpg"), []byte("appledouble"), 0o644)
	_ = os.WriteFile(filepath.Join(tmp, ".DS_Store"), []byte("junk"), 0o644)
	_ = os.WriteFile(filepath.Join(tmp, "1.jpg"), []byte("img"), 0o644)
	_ = os.WriteFile(filepath.Join(tmp, "2.jpg"), []byte("img"), 0o644)

	res, err := CollectFolderImages(tmp)
	if err != nil {
		t.Fatalf("CollectFolderImages failed: %v", err)
	}
	if len(res.Files) != 2 || res.Files[0] != "1.jpg" || res.Files[1] != "2.jpg" {
		t.Fatalf("expected only real images, got %#v", res.Files)
	}
}

func makeTestPNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetRGBA(x, y, color.RGBA{R: uint8(x % 256), G: uint8(y % 256), B: 120, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestMediaDimensionsAndResizeHandler(t *testing.T) {
	tmp := t.TempDir()
	imgPath := filepath.Join(tmp, "sample.png")
	if err := os.WriteFile(imgPath, makeTestPNG(t, 1000, 500), 0o644); err != nil {
		t.Fatal(err)
	}

	res, err := CollectFolderImages(tmp)
	if err != nil {
		t.Fatalf("CollectFolderImages failed: %v", err)
	}
	if len(res.Dimensions) != 1 || res.Dimensions[0].Width != 1000 || res.Dimensions[0].Height != 500 {
		t.Fatalf("unexpected probed dimensions: %#v", res.Dimensions)
	}

	h := MediaHandler()
	url := EncodeMediaURL(imgPath)

	// Downscale to width=200 -> 200x100 JPEG (opaque source)
	req := httptest.NewRequest(http.MethodGet, url+"?w=200", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(rec.Body.Bytes()))
	if err != nil {
		t.Fatalf("decode resized image failed: %v", err)
	}
	if cfg.Width != 200 || cfg.Height != 100 {
		t.Fatalf("expected 200x100 resized image, got %dx%d", cfg.Width, cfg.Height)
	}

	// Target width larger than source -> pass-through without upscaling
	reqOrig := httptest.NewRequest(http.MethodGet, url+"?w=2000", nil)
	recOrig := httptest.NewRecorder()
	h.ServeHTTP(recOrig, reqOrig)
	if recOrig.Code != http.StatusOK {
		t.Fatalf("expected 200 for pass-through, got %d", recOrig.Code)
	}
	cfg2, _, err := image.DecodeConfig(bytes.NewReader(recOrig.Body.Bytes()))
	if err != nil {
		t.Fatalf("decode pass-through failed: %v", err)
	}
	if cfg2.Width != 1000 || cfg2.Height != 500 {
		t.Fatalf("expected original 1000x500 pass-through, got %dx%d", cfg2.Width, cfg2.Height)
	}
}

func TestMediaLRUCacheEviction(t *testing.T) {
	c := newMediaLRUCache(10)
	c.set("a", []byte("12345"), "image/jpeg")
	c.set("b", []byte("67890"), "image/jpeg")
	// Touch "a" so "b" becomes LRU
	if _, _, ok := c.get("a"); !ok {
		t.Fatal("expected cache hit for a")
	}
	c.set("c", []byte("abcde"), "image/jpeg")
	if _, _, ok := c.get("b"); ok {
		t.Fatal("expected b to be evicted")
	}
	if _, _, ok := c.get("a"); !ok {
		t.Fatal("expected a to remain")
	}
	if _, _, ok := c.get("c"); !ok {
		t.Fatal("expected c to remain")
	}
}

func TestSaveCaptureRegionOriginalResolution(t *testing.T) {
	tmp := t.TempDir()
	captureDir := filepath.Join(tmp, "captures")
	if err := os.MkdirAll(captureDir, 0o755); err != nil {
		t.Fatal(err)
	}
	prev := settingsDirOverride
	settingsDirOverride = tmp
	defer func() { settingsDirOverride = prev }()

	if err := SaveAllSettings(map[string]any{
		"app": map[string]any{
			"captureDir":       captureDir,
			"captureClipboard": false,
		},
	}); err != nil {
		t.Fatal(err)
	}

	imgPath := filepath.Join(tmp, "orig.png")
	if err := os.WriteFile(imgPath, makeTestPNG(t, 1000, 500), 0o644); err != nil {
		t.Fatal(err)
	}

	err := SaveCaptureRegion(CaptureRegionRequest{
		Width:    500,
		Height:   250,
		Format:   "png",
		Filename: "crop_test.png",
		Slices: []CaptureSlice{
			{
				RawPath: imgPath,
				SrcX:    0.25,
				SrcY:    0.25,
				SrcW:    0.5,
				SrcH:    0.5,
				DestX:   0,
				DestY:   0,
				DestW:   500,
				DestH:   250,
			},
		},
	})
	if err != nil {
		t.Fatalf("SaveCaptureRegion failed: %v", err)
	}

	outBytes, err := os.ReadFile(filepath.Join(captureDir, "crop_test.png"))
	if err != nil {
		t.Fatalf("saved capture file missing: %v", err)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(outBytes))
	if err != nil {
		t.Fatalf("decode saved capture failed: %v", err)
	}
	if cfg.Width != 500 || cfg.Height != 250 {
		t.Fatalf("expected 500x250 cropped capture, got %dx%d", cfg.Width, cfg.Height)
	}
}

func TestMediaStripSlicingHandler(t *testing.T) {
	tmp := t.TempDir()
	imgPath := filepath.Join(tmp, "tall.png")
	if err := os.WriteFile(imgPath, makeTestPNG(t, 800, 2000), 0o644); err != nil {
		t.Fatal(err)
	}

	h := MediaHandler()
	url := EncodeMediaURL(imgPath)

	// Slice top half [0..1000) scaled to width 400 -> 400x500
	req1 := httptest.NewRequest(http.MethodGet, url+"?w=400&y=0&h=1000", nil)
	rec1 := httptest.NewRecorder()
	h.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("strip 1 expected 200, got %d", rec1.Code)
	}
	cfg1, _, err := image.DecodeConfig(bytes.NewReader(rec1.Body.Bytes()))
	if err != nil {
		t.Fatalf("decode strip 1 failed: %v", err)
	}
	if cfg1.Width != 400 || cfg1.Height != 500 {
		t.Fatalf("expected 400x500 strip 1, got %dx%d", cfg1.Width, cfg1.Height)
	}

	// Slice bottom half [1000..2000) -> hits decodedSourceCache without re-decoding disk
	req2 := httptest.NewRequest(http.MethodGet, url+"?w=400&y=1000&h=1000", nil)
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("strip 2 expected 200, got %d", rec2.Code)
	}
	cfg2, _, err := image.DecodeConfig(bytes.NewReader(rec2.Body.Bytes()))
	if err != nil {
		t.Fatalf("decode strip 2 failed: %v", err)
	}
	if cfg2.Width != 400 || cfg2.Height != 500 {
		t.Fatalf("expected 400x500 strip 2, got %dx%d", cfg2.Width, cfg2.Height)
	}
}

func TestZipReaderCacheHitAndInvalidation(t *testing.T) {
	tmp := t.TempDir()
	defer CloseZipReaderCache()
	zipPath := filepath.Join(tmp, "cached.cbz")

	writeZip := func(entries map[string][]byte) {
		CloseZipReaderCache()
		zf, err := os.Create(zipPath)
		if err != nil {
			t.Fatal(err)
		}
		zw := zip.NewWriter(zf)
		for name, content := range entries {
			w, err := zw.Create(name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := w.Write(content); err != nil {
				t.Fatal(err)
			}
		}
		if err := zw.Close(); err != nil {
			t.Fatal(err)
		}
		if err := zf.Close(); err != nil {
			t.Fatal(err)
		}
	}

	writeZip(map[string][]byte{
		"01.png": []byte("first-version-1"),
		"02.png": []byte("first-version-2"),
	})

	if !MediaExists(zipPath + "::01.png") {
		t.Fatalf("expected 01.png to exist in cached zip")
	}
	if MediaExists(zipPath + "::99.png") {
		t.Fatalf("expected 99.png to not exist in cached zip")
	}

	// Concurrent reads hitting the same cached *zip.ReadCloser
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			name := "01.png"
			want := "first-version-1"
			if idx%2 == 1 {
				name = "02.png"
				want = "first-version-2"
			}
			got, err := readZipEntryBytes(zipPath, name)
			if err != nil {
				t.Errorf("readZipEntryBytes(%s) failed: %v", name, err)
				return
			}
			if string(got) != want {
				t.Errorf("readZipEntryBytes(%s) = %q, want %q", name, string(got), want)
			}
		}(i)
	}
	wg.Wait()

	// Rewrite archive with different size -> cache must invalidate cleanly
	writeZip(map[string][]byte{
		"01.png": []byte("second-version-updated-payload"),
	})
	got, err := readZipEntryBytes(zipPath, "01.png")
	if err != nil {
		t.Fatalf("read after rewrite failed: %v", err)
	}
	if string(got) != "second-version-updated-payload" {
		t.Fatalf("expected updated entry after rewrite, got %q", string(got))
	}
}

func TestSaveCaptureRegionPixelLimitGuard(t *testing.T) {
	err := SaveCaptureRegion(CaptureRegionRequest{
		Width:    20000,
		Height:   10000, // 200M pixels > 128M limit
		Format:   "png",
		Filename: "oom_guard.png",
		Slices:   []CaptureSlice{{RawPath: "dummy.png", SrcW: 1, SrcH: 1, DestW: 20000, DestH: 10000}},
	})
	if err == nil {
		t.Fatalf("expected SaveCaptureRegion to reject oversized total pixel count")
	}
}

func TestUpdaterVersionAndChecksum(t *testing.T) {
	if compareVersions(parseVersionParts("v3.3.32"), parseVersionParts("3.3.31")) <= 0 {
		t.Fatalf("expected 3.3.32 > 3.3.31")
	}
	if compareVersions(parseVersionParts("3.3.31"), parseVersionParts("3.3.31")) != 0 {
		t.Fatalf("expected equal versions to compare 0")
	}
	if compareVersions(parseVersionParts("3.2.99"), parseVersionParts("3.3.0")) >= 0 {
		t.Fatalf("expected 3.2.99 < 3.3.0")
	}

	if got := sanitizeDownloadFilename("https://github.com/org/repo/releases/download/v1.0.0/App_Setup.exe?token=abc"); got != "App_Setup.exe" {
		t.Fatalf("unexpected sanitized filename: %q", got)
	}

	tmp := t.TempDir()
	samplePath := filepath.Join(tmp, "WebtoonViewerPro_Setup.exe")
	payload := []byte("verified-installer-bytes")
	if err := os.WriteFile(samplePath, payload, 0o644); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(payload)
	hexSum := hex.EncodeToString(sum[:])

	checksumList := "# release checksums\n" + hexSum + "  WebtoonViewerPro_Setup.exe\n"
	parsed, ok := parseChecksumFile(checksumList, "WebtoonViewerPro_Setup.exe")
	if !ok || parsed != hexSum {
		t.Fatalf("parseChecksumFile failed: ok=%v parsed=%q want=%q", ok, parsed, hexSum)
	}
	if err := verifyFileSHA256(samplePath, parsed); err != nil {
		t.Fatalf("verifyFileSHA256 expected pass, got: %v", err)
	}
	if err := verifyFileSHA256(samplePath, "0000000000000000000000000000000000000000000000000000000000000000"); err == nil {
		t.Fatalf("verifyFileSHA256 expected mismatch error")
	}

	if !isInstallerAssetName("WebtoonViewerPro_Setup_v3.3.35.exe") {
		t.Fatalf("expected Setup exe to be detected as installer")
	}
	if !isInstallerAssetName("WebtoonViewerPro.msi") {
		t.Fatalf("expected msi to be detected as installer")
	}
	if isInstallerAssetName("WebtoonViewerPro_v3.3.35_Windows.exe") {
		t.Fatalf("expected standalone Windows exe not to be detected as installer")
	}
}

func TestBuildLaunchOpenPayloadFlagOnly(t *testing.T) {
	if got := BuildLaunchOpenPayload([]string{"--flag", ""}); got != nil {
		t.Fatalf("expected nil payload for flag-only args, got %#v", got)
	}
}
