package menu

import (
	"context"
	"runtime"

	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// BuildAppMenu returns a native macOS application menu bar; Windows returns nil to match Python behavior.
func BuildAppMenu(ctxProvider func() context.Context, onNewWindow func()) *menu.Menu {
	if runtime.GOOS != "darwin" {
		return nil
	}

	appMenu := menu.NewMenu()
	appMenu.Append(menu.AppMenu())

	emitAction := func(action string) {
		ctx := ctxProvider()
		if ctx != nil {
			wailsruntime.EventsEmit(ctx, "menu:action", action)
		}
	}

	fileMenu := appMenu.AddSubmenu("파일")
	fileMenu.AddText("파일 열기...", keys.CmdOrCtrl("o"), func(_ *menu.CallbackData) {
		emitAction("open-file")
	})
	fileMenu.AddText("폴더 열기...", keys.Combo("o", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		emitAction("open-folder")
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("새 창 열기", keys.CmdOrCtrl("n"), func(_ *menu.CallbackData) {
		if onNewWindow != nil {
			onNewWindow()
		}
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("창 닫기", keys.CmdOrCtrl("w"), func(_ *menu.CallbackData) {
		if ctx := ctxProvider(); ctx != nil {
			wailsruntime.Quit(ctx)
		}
	})

	appMenu.Append(menu.EditMenu())

	viewMenu := appMenu.AddSubmenu("보기")
	viewMenu.AddText("비교보기 모드 토글", keys.CmdOrCtrl("d"), func(_ *menu.CallbackData) {
		emitAction("toggle-compare")
	})
	viewMenu.AddText("스크롤 동기화 토글", keys.CmdOrCtrl("s"), func(_ *menu.CallbackData) {
		emitAction("toggle-sync")
	})

	captureMenu := appMenu.AddSubmenu("캡처")
	captureMenu.AddText("현재 화면 캡처", keys.OptionOrAlt("c"), func(_ *menu.CallbackData) {
		emitAction("capture-screen")
	})
	captureMenu.AddText("영역 지정 캡처", keys.OptionOrAlt("x"), func(_ *menu.CallbackData) {
		emitAction("capture-crop")
	})
	captureMenu.AddText("자유형 영역 캡처", keys.OptionOrAlt("z"), func(_ *menu.CallbackData) {
		emitAction("capture-poly")
	})

	settingsMenu := appMenu.AddSubmenu("설정")
	settingsMenu.AddText("상세 설정 열기", keys.CmdOrCtrl(","), func(_ *menu.CallbackData) {
		emitAction("open-settings")
	})

	return appMenu
}
