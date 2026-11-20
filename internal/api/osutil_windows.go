//go:build windows

package api

import (
	"fmt"
	"os"
	"os/exec"
)

// OpenFileLocation reveals a file or opens a folder in Windows Explorer.
func OpenFileLocation(rawPath string) bool {
	if rawPath == "" {
		return false
	}
	normPath := NormalizeFSPath(stripZipSuffix(rawPath))
	if info, err := os.Stat(normPath); err == nil {
		if !info.IsDir() {
			if err := exec.Command("explorer.exe", "/select,"+normPath).Start(); err == nil {
				return true
			}
		} else {
			if err := exec.Command("explorer.exe", normPath).Start(); err == nil {
				return true
			}
		}
		return false
	}

	parent := parentDir(normPath)
	if info, err := os.Stat(parent); err == nil && info.IsDir() {
		return exec.Command("explorer.exe", parent).Start() == nil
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

// LaunchInstaller starts the downloaded Windows installer executable.
func LaunchInstaller(exePath string) error {
	return exec.Command("cmd", "/c", "start", "", exePath).Start()
}
