package api

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"image/jpeg"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"strings"

	xdraw "golang.org/x/image/draw"
)

// CaptureSlice describes a normalized region of one original image to composite onto the output.
type CaptureSlice struct {
	RawPath string  `json:"rawPath"`
	SrcX    float64 `json:"srcX"`
	SrcY    float64 `json:"srcY"`
	SrcW    float64 `json:"srcW"`
	SrcH    float64 `json:"srcH"`
	DestX   int     `json:"destX"`
	DestY   int     `json:"destY"`
	DestW   int     `json:"destW"`
	DestH   int     `json:"destH"`
}

// CaptureRegionRequest asks Go to crop and stitch original-resolution files directly.
type CaptureRegionRequest struct {
	Width    int            `json:"width"`
	Height   int            `json:"height"`
	Format   string         `json:"format"`
	Filename string         `json:"filename"`
	Slices   []CaptureSlice `json:"slices"`
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func readOriginalMediaBytes(rawPath string) ([]byte, string, error) {
	if strings.Contains(rawPath, "::") {
		parts := strings.SplitN(rawPath, "::", 2)
		zipPath := NormalizeFSPath(parts[0])
		internalPath := parts[1]
		data, err := readZipEntryBytes(zipPath, internalPath)
		return data, strings.ToLower(filepath.Ext(internalPath)), err
	}
	norm := NormalizeFSPath(rawPath)
	data, err := os.ReadFile(norm)
	return data, strings.ToLower(filepath.Ext(norm)), err
}

// SaveCaptureRegion crops and composites original-resolution images directly on the backend,
// avoiding WebView canvas size limits and preserving 100% original quality even in downscaled view mode.
func SaveCaptureRegion(req CaptureRegionRequest) error {
	if req.Width <= 0 || req.Height <= 0 || len(req.Slices) == 0 {
		return errors.New("invalid capture region request")
	}
	const (
		maxAxis          = 65536
		maxCapturePixels = 128_000_000 // ~512MB RGBA ceiling to prevent OOM
	)
	if req.Width > maxAxis || req.Height > maxAxis || int64(req.Width)*int64(req.Height) > maxCapturePixels {
		return fmt.Errorf("capture dimensions exceed limit: %dx%d", req.Width, req.Height)
	}

	// Fast-path for single-image capture (covers full-page capture and single-page crop).
	if len(req.Slices) == 1 {
		s := req.Slices[0]
		if s.RawPath != "" && s.DestW > 0 && s.DestH > 0 && s.SrcW > 0 && s.SrcH > 0 {
			raw, ext, err := readOriginalMediaBytes(s.RawPath)
			if err != nil {
				return fmt.Errorf("read %s failed: %w", s.RawPath, err)
			}
			format := strings.ToLower(strings.TrimSpace(req.Format))
			isFullPage := s.SrcX <= 0.002 && s.SrcY <= 0.002 && s.SrcW >= 0.998 && s.SrcH >= 0.998
			sameFormat := ((format == "jpeg" || format == "jpg") && (ext == ".jpg" || ext == ".jpeg")) ||
				((format == "" || format == "png") && ext == ".png")
			if isFullPage && sameFormat {
				return writeCaptureBytesAndClipboard(raw, req.Filename)
			}
			if ext != ".psd" {
				if outBytes, ok := nativeFastCropEncode(raw, s, req.Format); ok {
					return writeCaptureBytesAndClipboard(outBytes, req.Filename)
				}
			}
		}
	}

	dst := image.NewRGBA(image.Rect(0, 0, req.Width, req.Height))

	for _, s := range req.Slices {
		if s.RawPath == "" || s.DestW <= 0 || s.DestH <= 0 || s.SrcW <= 0 || s.SrcH <= 0 {
			continue
		}
		raw, ext, err := readOriginalMediaBytes(s.RawPath)
		if err != nil {
			return fmt.Errorf("read %s failed: %w", s.RawPath, err)
		}
		src, err := decodeImageBytes(raw, ext)
		if err != nil {
			return fmt.Errorf("decode %s failed: %w", s.RawPath, err)
		}

		b := src.Bounds()
		origW, origH := b.Dx(), b.Dy()
		if origW <= 0 || origH <= 0 {
			continue
		}

		sx := clampInt(int(math.Round(s.SrcX*float64(origW))), 0, origW-1)
		sy := clampInt(int(math.Round(s.SrcY*float64(origH))), 0, origH-1)
		sw := clampInt(int(math.Round(s.SrcW*float64(origW))), 1, origW-sx)
		sh := clampInt(int(math.Round(s.SrcH*float64(origH))), 1, origH-sy)

		srcRect := image.Rect(b.Min.X+sx, b.Min.Y+sy, b.Min.X+sx+sw, b.Min.Y+sy+sh)
		dstRect := image.Rect(s.DestX, s.DestY, s.DestX+s.DestW, s.DestY+s.DestH)

		if absInt(sw-s.DestW) <= 2 && absInt(sh-s.DestH) <= 2 {
			draw.Draw(dst, dstRect, src, srcRect.Min, draw.Over)
		} else {
			xdraw.BiLinear.Scale(dst, dstRect, src, srcRect, xdraw.Over, nil)
		}
	}

	var buf bytes.Buffer
	format := strings.ToLower(strings.TrimSpace(req.Format))
	if format == "jpeg" || format == "jpg" {
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 95}); err != nil {
			return err
		}
	} else {
		enc := &png.Encoder{CompressionLevel: png.BestSpeed}
		if err := enc.Encode(&buf, dst); err != nil {
			return err
		}
	}

	return writeCaptureBytesAndClipboard(buf.Bytes(), req.Filename)
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

// SaveCaptureImage decodes a data URL, writes it to the configured capture folder,
// and optionally copies the image to the system clipboard.
func SaveCaptureImage(dataURL, filename string) error {
	idx := strings.IndexByte(dataURL, ',')
	if idx < 0 {
		return errors.New("invalid data URL")
	}
	raw, err := base64.StdEncoding.DecodeString(dataURL[idx+1:])
	if err != nil {
		return fmt.Errorf("base64 decode failed: %w", err)
	}
	return writeCaptureBytesAndClipboard(raw, filename)
}

func writeCaptureBytesAndClipboard(raw []byte, filename string) error {
	settings := LoadAllSettings()
	appCfg, _ := settings["app"].(map[string]any)
	captureDir, _ := appCfg["captureDir"].(string)

	var targetDir string
	if captureDir != "" {
		if info, statErr := os.Stat(captureDir); statErr == nil && info.IsDir() {
			targetDir = captureDir
		}
	}

	if targetDir == "" {
		home, _ := os.UserHomeDir()
		picturesDir := filepath.Join(home, "Pictures")
		if info, statErr := os.Stat(picturesDir); statErr == nil && info.IsDir() {
			targetDir = filepath.Join(picturesDir, "Webtoon capture")
		} else {
			targetDir = filepath.Join(home, "Downloads", "Webtoon capture")
		}
		if mkErr := os.MkdirAll(targetDir, 0o755); mkErr != nil {
			return mkErr
		}
	}

	cleanName := filepath.Base(filename)
	if cleanName == "" || cleanName == "." {
		cleanName = "Webtoon_Capture.png"
	}
	destPath := filepath.Join(targetDir, cleanName)
	if err := os.WriteFile(destPath, raw, 0o644); err != nil {
		return err
	}
	fmt.Printf("저장 완료: %s\n", destPath)

	copyClip := true
	if appCfg != nil {
		if v, ok := appCfg["captureClipboard"].(bool); ok {
			copyClip = v
		}
	}
	if copyClip {
		clipData := append([]byte(nil), raw...)
		go func() {
			if err := CopyImageToClipboard(clipData); err != nil {
				fmt.Printf("[CLIPBOARD] 클립보드 복사 실패: %v\n", err)
			}
		}()
	}
	return nil
}
