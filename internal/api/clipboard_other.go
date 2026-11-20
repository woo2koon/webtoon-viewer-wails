//go:build !windows && !darwin

package api

// CopyImageToClipboard is a no-op on unsupported platforms.
func CopyImageToClipboard(_ []byte) error {
	return nil
}
