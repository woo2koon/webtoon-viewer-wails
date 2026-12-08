//go:build windows

package api

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

func escapePSLiteral(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

func buildWindowsSelfUpdateScript(pid int, newExePath, targetExePath string) string {
	return fmt.Sprintf(`$ErrorActionPreference = 'Stop'
$targetPid = %d
$newExe = %s
$targetExe = %s
$backupExe = $targetExe + '.bak'

for ($i = 0; $i -lt 100; $i++) {
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 150
}

$swapped = $false
for ($i = 0; $i -lt 25; $i++) {
    try {
        if (Test-Path -LiteralPath $backupExe) {
            Remove-Item -LiteralPath $backupExe -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $targetExe) {
            Move-Item -LiteralPath $targetExe -Destination $backupExe -Force
        }
        Copy-Item -LiteralPath $newExe -Destination $targetExe -Force
        $swapped = $true
        break
    } catch {
        if ((-not (Test-Path -LiteralPath $targetExe)) -and (Test-Path -LiteralPath $backupExe)) {
            Move-Item -LiteralPath $backupExe -Destination $targetExe -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Milliseconds 200
    }
}

if ($swapped) {
    Remove-Item -LiteralPath $backupExe -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $newExe -Force -ErrorAction SilentlyContinue
    Start-Process -FilePath $targetExe
} elseif (Test-Path -LiteralPath $targetExe) {
    Start-Process -FilePath $targetExe
}

Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`, pid, escapePSLiteral(newExePath), escapePSLiteral(targetExePath))
}

func isDirWritable(dir string) bool {
	f, err := os.CreateTemp(dir, ".wvp_write_probe_*")
	if err != nil {
		return false
	}
	name := f.Name()
	_ = f.Close()
	_ = os.Remove(name)
	return true
}

func launchElevatedPowerShell(scriptPath string) error {
	shell32 := syscall.NewLazyDLL("shell32.dll")
	shellExecuteW := shell32.NewProc("ShellExecuteW")

	verb, err := syscall.UTF16PtrFromString("runas")
	if err != nil {
		return err
	}
	file, err := syscall.UTF16PtrFromString("powershell.exe")
	if err != nil {
		return err
	}
	args := fmt.Sprintf(`-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%s"`, scriptPath)
	params, err := syscall.UTF16PtrFromString(args)
	if err != nil {
		return err
	}
	r, _, callErr := shellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)),
		uintptr(unsafe.Pointer(params)),
		0,
		0, // SW_HIDE
	)
	if r <= 32 {
		if callErr != nil && callErr != syscall.Errno(0) {
			return callErr
		}
		return fmt.Errorf("ShellExecuteW(runas) failed with code %d", r)
	}
	return nil
}

func launchWindowsSelfUpdate(pid int, newExePath, targetExePath string) error {
	script := buildWindowsSelfUpdateScript(pid, newExePath, targetExePath)
	scriptPath := filepath.Join(os.TempDir(), fmt.Sprintf("webtoon_update_%d.ps1", pid))
	// UTF-8 BOM so Windows PowerShell 5.1 parses non-ASCII/Korean paths correctly.
	bom := []byte{0xEF, 0xBB, 0xBF}
	if err := os.WriteFile(scriptPath, append(bom, []byte(script)...), 0o644); err != nil {
		return err
	}

	if isDirWritable(filepath.Dir(targetExePath)) {
		cmd := exec.Command("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath)
		cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
		return cmd.Start()
	}
	return launchElevatedPowerShell(scriptPath)
}
