//go:build !windows && !darwin

package api

import (
	"fmt"
	"os"
	"os/exec"
)

// OpenFileLocation opens the containing folder using xdg-open.
func OpenFileLocation(rawPath string) bool {
	if rawPath == "" {
		return false
	}
	normPath := NormalizeFSPath(stripZipSuffix(rawPath))
	if info, err := os.Stat(normPath); err == nil {
		if !info.IsDir() {
			return exec.Command("xdg-open", parentDir(normPath)).Start() == nil
		}
		return exec.Command("xdg-open", normPath).Start() == nil
	}
	parent := parentDir(normPath)
	if info, err := os.Stat(parent); err == nil && info.IsDir() {
		return exec.Command("xdg-open", parent).Start() == nil
	}
	return false
}

// OpenNewWindow launches a new instance of the viewer.
func OpenNewWindow() bool {
	exe, err := os.Executable()
	if err != nil {
		fmt.Printf("새 창 열기 오류: %v\n", err)
		return false
	}
	return exec.Command(exe).Start() == nil
}

// LaunchInstaller launches an installer binary.
func LaunchInstaller(exePath string) error {
	return exec.Command(exePath).Start()
}
