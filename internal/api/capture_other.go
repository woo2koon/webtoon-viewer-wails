//go:build !darwin

package api

func nativeFastCropEncode(_ []byte, _ CaptureSlice, _ string) ([]byte, bool) {
	return nil, false
}
