package api

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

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
		if err := CopyImageToClipboard(raw); err != nil {
			fmt.Printf("[CLIPBOARD] 클립보드 복사 실패: %v\n", err)
		}
	}
	return nil
}
