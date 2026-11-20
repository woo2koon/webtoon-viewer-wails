//go:build darwin

package api

import (
	"bytes"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"os"
	"os/exec"

	_ "golang.org/x/image/webp"
)

// CopyImageToClipboard writes PNG image bytes to the macOS pasteboard via osascript.
func CopyImageToClipboard(rawBytes []byte) error {
	img, format, err := image.Decode(bytes.NewReader(rawBytes))
	if err != nil {
		return fmt.Errorf("image decode failed: %w", err)
	}

	pngBytes := rawBytes
	if format != "png" {
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err != nil {
			return fmt.Errorf("png re-encode failed: %w", err)
		}
		pngBytes = buf.Bytes()
	}

	tmp, err := os.CreateTemp("", "webtoon_clip_*.png")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)

	if _, err := tmp.Write(pngBytes); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}

	script := fmt.Sprintf(`set the clipboard to (read (POSIX file %q) as «class PNGf»)`, tmpPath)
	return exec.Command("osascript", "-e", script).Run()
}
