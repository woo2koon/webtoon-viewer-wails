package main

import (
	"context"
	"embed"
	"log"
	"os"

	"webtoon-viewer-pro/internal/api"
	"webtoon-viewer-pro/internal/menu"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend
var assets embed.FS

func main() {
	app := api.NewApp()
	if len(os.Args) > 1 {
		app.SetLaunchArgs(os.Args[1:])
	}

	settings := api.LoadAllSettings()
	width := 690
	height := 1200
	windowStartState := options.Normal
	if winCfg, ok := settings["window"].(map[string]any); ok {
		if w := toIntValue(winCfg["width"], 690); w >= 200 {
			width = w
		}
		if h := toIntValue(winCfg["height"], 1200); h >= 200 {
			height = h
		}
		if maximized, ok := winCfg["maximized"].(bool); ok && maximized {
			windowStartState = options.Maximised
		}
	}

	appMenu := menu.BuildAppMenu(app.Context, func() {
		app.OpenNewWindow()
	})

	err := wails.Run(&options.App{
		Title:            "Webtoon Viewer Pro",
		Width:            width,
		Height:           height,
		WindowStartState: windowStartState,
		Menu:             appMenu,
		AssetServer: &assetserver.Options{
			Assets:  assets,
			Handler: app.MediaHandler(),
		},
		DragAndDrop: &options.DragAndDrop{
			EnableFileDrop:     true,
			DisableWebViewDrop: false,
			CSSDropProperty:    "--wails-drop-target",
			CSSDropValue:       "drop",
		},
		OnStartup: app.Startup,
		OnBeforeClose: func(_ context.Context) bool {
			app.SaveCurrentWindowState()
			api.CloseZipReaderCache()
			return false
		},
		Bind: []any{
			app,
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			DisableWindowIcon:    false,
		},
		Mac: &mac.Options{
			TitleBar: mac.TitleBarDefault(),
			About: &mac.AboutInfo{
				Title:   "Webtoon Viewer Pro",
				Message: "Version " + api.AppVersion + "\n© 2026 PAK JINWOO. All rights reserved.",
			},
		},
	})
	if err != nil {
		log.Fatal(err)
	}
}

func toIntValue(v any, fallback int) int {
	switch n := v.(type) {
	case int:
		return n
	case int64:
		return int(n)
	case float64:
		return int(n)
	default:
		return fallback
	}
}
