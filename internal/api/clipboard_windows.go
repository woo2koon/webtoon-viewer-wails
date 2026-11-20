//go:build windows

package api

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/draw"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"unsafe"

	_ "golang.org/x/image/webp"
	"golang.org/x/sys/windows"
)

const (
	cfDIB        = 8
	gmemMoveable = 0x0002
)

var (
	user32                     = windows.NewLazySystemDLL("user32.dll")
	kernel32                   = windows.NewLazySystemDLL("kernel32.dll")
	procOpenClipboard          = user32.NewProc("OpenClipboard")
	procCloseClipboard         = user32.NewProc("CloseClipboard")
	procEmptyClipboard         = user32.NewProc("EmptyClipboard")
	procSetClipboardData       = user32.NewProc("SetClipboardData")
	procRegisterClipboardFmtW  = user32.NewProc("RegisterClipboardFormatW")
	procGlobalAlloc            = kernel32.NewProc("GlobalAlloc")
	procGlobalLock             = kernel32.NewProc("GlobalLock")
	procGlobalUnlock           = kernel32.NewProc("GlobalUnlock")
	procGlobalFree             = kernel32.NewProc("GlobalFree")
)

// CopyImageToClipboard writes both CF_DIB (32-bit BGRA) and PNG formats to the Windows clipboard.
func CopyImageToClipboard(rawBytes []byte) error {
	img, format, err := image.Decode(bytes.NewReader(rawBytes))
	if err != nil {
		return fmt.Errorf("image decode failed: %w", err)
	}

	var pngBytes []byte
	if format == "png" {
		pngBytes = rawBytes
	} else {
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err != nil {
			return fmt.Errorf("png re-encode failed: %w", err)
		}
		pngBytes = buf.Bytes()
	}

	dibBytes := encodeDIBV4(img)

	r, _, callErr := procOpenClipboard.Call(0)
	if r == 0 {
		return fmt.Errorf("OpenClipboard failed: %w", callErr)
	}
	defer procCloseClipboard.Call()

	procEmptyClipboard.Call()

	if err := setClipboardBytes(cfDIB, dibBytes); err != nil {
		return err
	}

	pngFmtName, _ := windows.UTF16PtrFromString("PNG")
	pngFmt, _, _ := procRegisterClipboardFmtW.Call(uintptr(unsafe.Pointer(pngFmtName)))
	if pngFmt != 0 {
		_ = setClipboardBytes(pngFmt, pngBytes)
	}
	return nil
}

func setClipboardBytes(format uintptr, data []byte) error {
	if len(data) == 0 {
		return nil
	}
	hMem, _, callErr := procGlobalAlloc.Call(gmemMoveable, uintptr(len(data)))
	if hMem == 0 {
		return fmt.Errorf("GlobalAlloc failed: %w", callErr)
	}

	ptr, _, lockErr := procGlobalLock.Call(hMem)
	if ptr == 0 {
		procGlobalFree.Call(hMem)
		return fmt.Errorf("GlobalLock failed: %w", lockErr)
	}

	dst := unsafe.Slice((*byte)(unsafe.Pointer(ptr)), len(data))
	copy(dst, data)
	procGlobalUnlock.Call(hMem)

	res, _, setErr := procSetClipboardData.Call(format, hMem)
	if res == 0 {
		procGlobalFree.Call(hMem)
		return fmt.Errorf("SetClipboardData failed: %w", setErr)
	}
	return nil
}

func encodeDIBV4(img image.Image) []byte {
	b := img.Bounds()
	w := b.Dx()
	h := b.Dy()
	nrgba := image.NewNRGBA(image.Rect(0, 0, w, h))
	draw.Draw(nrgba, nrgba.Bounds(), img, b.Min, draw.Src)

	const headerSize = 40 // BITMAPINFOHEADER
	pixelSize := w * h * 4
	out := make([]byte, headerSize+pixelSize)

	binary.LittleEndian.PutUint32(out[0:4], headerSize)
	binary.LittleEndian.PutUint32(out[4:8], uint32(w))
	binary.LittleEndian.PutUint32(out[8:12], uint32(h)) // positive = bottom-up DIB
	binary.LittleEndian.PutUint16(out[12:14], 1)        // planes
	binary.LittleEndian.PutUint16(out[14:16], 32)       // bpp
	binary.LittleEndian.PutUint32(out[16:20], 0)        // BI_RGB
	binary.LittleEndian.PutUint32(out[20:24], uint32(pixelSize))

	// Convert top-down NRGBA to bottom-up BGRA
	for y := 0; y < h; y++ {
		srcRow := (h - 1 - y) * nrgba.Stride
		dstRow := headerSize + y*w*4
		for x := 0; x < w; x++ {
			si := srcRow + x*4
			di := dstRow + x*4
			out[di+0] = nrgba.Pix[si+2] // B
			out[di+1] = nrgba.Pix[si+1] // G
			out[di+2] = nrgba.Pix[si+0] // R
			out[di+3] = nrgba.Pix[si+3] // A
		}
	}
	return out
}
