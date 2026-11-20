//go:build darwin

package api

import (
	"fmt"
	"os"
	"os/exec"
)

// OpenFileLocation reveals a file or opens a folder in macOS Finder.
func OpenFileLocation(rawPath string) bool {
	if rawPath == "" {
		return false
	}
	normPath := NormalizeFSPath(stripZipSuffix(rawPath))
	if info, err := os.Stat(normPath); err == nil {
		if !info.IsDir() {
			return exec.Command("open", "-R", normPath).Run() == nil
		}
		return exec.Command("open", normPath).Run() == nil
	}

	parent := parentDir(normPath)
	if info, err := os.Stat(parent); err == nil && info.IsDir() {
		return exec.Command("open", parent).Run() == nil
	}
	return false
}

// OpenNewWindow launches a new independent instance of the viewer.
func OpenNewWindow() bool {
	exe, err := os.Executable()
	if err != nil {
		fmt.Printf("새 창 열기 오류: %v\n", err)
		return false
	}
	cmd := exec.Command(exe)
	if err := cmd.Start(); err != nil {
		fmt.Printf("새 창 열기 오류: %v\n", err)
		return false
	}
	return true
}

// LaunchInstaller is unused on macOS (replaced by shell updater).
func LaunchInstaller(_ string) error {
	return nil
}
