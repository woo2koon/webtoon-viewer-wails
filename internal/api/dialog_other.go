//go:build !darwin

package api

import (
	"context"
	"strings"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

func openNativeFolderDialog(ctx context.Context, title string) (string, error) {
	return wailsruntime.OpenDirectoryDialog(ctx, wailsruntime.OpenDialogOptions{
		Title: title,
	})
}

func openNativeFilesDialog(ctx context.Context, title string, exts []string) ([]string, error) {
	var filters []wailsruntime.FileFilter
	if len(exts) > 0 {
		parts := make([]string, len(exts))
		for i, ext := range exts {
			parts[i] = "*." + strings.TrimPrefix(ext, ".")
		}
		pattern := strings.Join(parts, ";")
		filters = []wailsruntime.FileFilter{
			{
				DisplayName: "Image and Archive Files (" + pattern + ")",
				Pattern:     pattern,
			},
			{
				DisplayName: "All Files (*.*)",
				Pattern:     "*.*",
			},
		}
	}
	return wailsruntime.OpenMultipleFilesDialog(ctx, wailsruntime.OpenDialogOptions{
		Title:   title,
		Filters: filters,
	})
}
