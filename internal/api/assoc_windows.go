//go:build windows

package api

import (
	"fmt"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows/registry"
)

var supportedAssociationExts = []string{
	".jpg", ".jpeg", ".png", ".webp", ".psd", ".gif", ".bmp", ".zip", ".cbz",
}

// RegisterFileAssociation registers WebtoonViewerPro.exe under HKCU Applications
// so it appears in Windows Explorer's "Open with" menu even in portable mode.
func RegisterFileAssociation() {
	exePath, err := os.Executable()
	if err != nil || exePath == "" {
		return
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil {
		exePath = resolved
	}
	exeName := filepath.Base(exePath)
	baseKey := `Software\Classes\Applications\` + exeName

	appKey, _, err := registry.CreateKey(registry.CURRENT_USER, baseKey, registry.SET_VALUE)
	if err != nil {
		fmt.Printf("[ASSOC_WARN] 레지스트리 등록 실패: %v\n", err)
		return
	}
	_ = appKey.SetStringValue("FriendlyAppName", "Webtoon Viewer Pro")
	_ = appKey.Close()

	if iconKey, _, err := registry.CreateKey(registry.CURRENT_USER, baseKey+`\DefaultIcon`, registry.SET_VALUE); err == nil {
		_ = iconKey.SetStringValue("", fmt.Sprintf(`"%s",0`, exePath))
		_ = iconKey.Close()
	}

	if cmdKey, _, err := registry.CreateKey(registry.CURRENT_USER, baseKey+`\shell\open\command`, registry.SET_VALUE); err == nil {
		_ = cmdKey.SetStringValue("", fmt.Sprintf(`"%s" "%%1"`, exePath))
		_ = cmdKey.Close()
	}

	if typesKey, _, err := registry.CreateKey(registry.CURRENT_USER, baseKey+`\SupportedTypes`, registry.SET_VALUE); err == nil {
		for _, ext := range supportedAssociationExts {
			_ = typesKey.SetStringValue(ext, "")
		}
		_ = typesKey.Close()
	}
}
