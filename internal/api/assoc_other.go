//go:build !windows

package api

// RegisterFileAssociation is a no-op on non-Windows platforms.
func RegisterFileAssociation() {}
