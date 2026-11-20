//go:build windows

package api

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const coinitApartmentThreaded = 0x2

var (
	ole32                          = windows.NewLazySystemDLL("ole32.dll")
	shell32                        = windows.NewLazySystemDLL("shell32.dll")
	procCoInitializeEx             = ole32.NewProc("CoInitializeEx")
	procCoUninitialize             = ole32.NewProc("CoUninitialize")
	procILCreateFromPathW          = shell32.NewProc("ILCreateFromPathW")
	procILFree                     = shell32.NewProc("ILFree")
	procSHOpenFolderAndSelectItems = shell32.NewProc("SHOpenFolderAndSelectItems")
)

func buildExplorerSelectCmdLine(normPath string) string {
	safe := strings.ReplaceAll(normPath, `"`, "")
	return fmt.Sprintf(`explorer.exe /select,"%s"`, safe)
}

func buildExplorerOpenCmdLine(dirPath string) string {
	safe := strings.ReplaceAll(dirPath, `"`, "")
	return fmt.Sprintf(`explorer.exe "%s"`, safe)
}

func createPIDLFromPath(normPath string) (uintptr, error) {
	utf16Path, err := windows.UTF16PtrFromString(normPath)
	if err != nil {
		return 0, err
	}
	pidl, _, callErr := procILCreateFromPathW.Call(uintptr(unsafe.Pointer(utf16Path)))
	if pidl == 0 {
		return 0, fmt.Errorf("ILCreateFromPathW failed for %q: %v", normPath, callErr)
	}
	return pidl, nil
}

func revealFileInExplorer(normPath string) error {
	done := make(chan error, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		hrInit, _, _ := procCoInitializeEx.Call(0, coinitApartmentThreaded)
		// S_OK (0) or S_FALSE (1) require matching CoUninitialize.
		if hrInit == 0 || hrInit == 1 {
			defer procCoUninitialize.Call()
		}

		pidl, err := createPIDLFromPath(normPath)
		if err != nil {
			done <- err
			return
		}
		defer procILFree.Call(pidl)

		hr, _, callErr := procSHOpenFolderAndSelectItems.Call(pidl, 0, 0, 0)
		if int32(hr) < 0 {
			done <- fmt.Errorf("SHOpenFolderAndSelectItems failed (hr=0x%08x): %v", uint32(hr), callErr)
			return
		}
		done <- nil
	}()
	return <-done
}

func openFolderInExplorer(dirPath string) error {
	cmd := exec.Command("explorer.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CmdLine: buildExplorerOpenCmdLine(dirPath),
	}
	return cmd.Start()
}

// OpenFileLocation reveals a file or opens a folder in Windows Explorer.
func OpenFileLocation(rawPath string) bool {
	if rawPath == "" {
		return false
	}
	normPath := NormalizeFSPath(stripZipSuffix(rawPath))
	if info, err := os.Stat(normPath); err == nil {
		if !info.IsDir() {
			if err := revealFileInExplorer(normPath); err == nil {
				return true
			} else {
				fmt.Printf("[OPEN_LOC_WARN] Shell reveal 실패, explorer 폴백 시도: %v\n", err)
			}
			cmd := exec.Command("explorer.exe")
			cmd.SysProcAttr = &syscall.SysProcAttr{
				CmdLine: buildExplorerSelectCmdLine(normPath),
			}
			if err := cmd.Start(); err == nil {
				return true
			} else {
				fmt.Printf("[OPEN_LOC_ERR] explorer 폴백 실패: %v\n", err)
			}
		} else {
			if err := openFolderInExplorer(normPath); err == nil {
				return true
			} else {
				fmt.Printf("[OPEN_LOC_ERR] 폴더 열기 실패: %v\n", err)
			}
		}
		return false
	}

	parent := parentDir(normPath)
	if info, err := os.Stat(parent); err == nil && info.IsDir() {
		if err := openFolderInExplorer(parent); err == nil {
			return true
		} else {
			fmt.Printf("[OPEN_LOC_ERR] 부모 폴더 열기 실패: %v\n", err)
		}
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
