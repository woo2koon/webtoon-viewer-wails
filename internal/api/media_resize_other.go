//go:build !darwin

package api

// nativeFastResize is a no-op on non-darwin platforms; resizeAndEncode uses the optimized Go path.
func nativeFastResize(_ []byte, _ string, _, _, _ int) ([]byte, string, bool) {
	return nil, "", false
}
