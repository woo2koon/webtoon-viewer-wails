//go:build windows

package api

import (
	"os"
	"path/filepath"
	"testing"
)

func TestBuildExplorerCmdLines(t *testing.T) {
	selectCmd := buildExplorerSelectCmdLine(`E:\웹툰 작업\1화 원고, 최종\01.png`)
	wantSelect := `explorer.exe /select,"E:\웹툰 작업\1화 원고, 최종\01.png"`
	if selectCmd != wantSelect {
		t.Fatalf("selectCmd = %q, want %q", selectCmd, wantSelect)
	}

	openCmd := buildExplorerOpenCmdLine(`\\NasServer\Share\웹툰 폴더`)
	wantOpen := `explorer.exe "\\NasServer\Share\웹툰 폴더"`
	if openCmd != wantOpen {
		t.Fatalf("openCmd = %q, want %q", openCmd, wantOpen)
	}
}

func TestCreatePIDLFromPathWithSpacesAndUnicode(t *testing.T) {
	tmp := t.TempDir()
	subDir := filepath.Join(tmp, "웹툰 폴더, 테스트")
	if err := os.MkdirAll(subDir, 0o755); err != nil {
		t.Fatal(err)
	}
	sampleFile := filepath.Join(subDir, "001 컷.png")
	if err := os.WriteFile(sampleFile, []byte("png"), 0o644); err != nil {
		t.Fatal(err)
	}

	pidl, err := createPIDLFromPath(sampleFile)
	if err != nil {
		t.Fatalf("createPIDLFromPath failed: %v", err)
	}
	if pidl == 0 {
		t.Fatal("expected non-zero PIDL")
	}
	procILFree.Call(pidl)
}
