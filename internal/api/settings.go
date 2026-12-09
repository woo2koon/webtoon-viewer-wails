package api

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sync"
)

const AppVersion = "3.3.44"

var (
	settingsMu          sync.Mutex
	settingsDirOverride string
)

// GetSettingsDir returns the persistent settings directory matching the legacy Python app.
func GetSettingsDir() string {
	if settingsDirOverride != "" {
		return settingsDirOverride
	}
	if runtime.GOOS == "windows" {
		appdata := os.Getenv("LOCALAPPDATA")
		if appdata == "" {
			if home, err := os.UserHomeDir(); err == nil {
				appdata = home
			}
		}
		return filepath.Join(appdata, "WebtoonViewerPro")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		home = "."
	}
	return filepath.Join(home, "Library", "Application Support", "WebtoonViewerPro")
}

func getSettingsFilePath() string {
	return filepath.Join(GetSettingsDir(), "settings.json")
}

func defaultSettings() map[string]any {
	return map[string]any{
		"window": map[string]any{
			"width":  690,
			"height": 1200,
			"x":      nil,
			"y":      nil,
		},
		"app": map[string]any{
			"darkMode":                 false,
			"spacingCollapsed":         true,
			"viewMode":                 "fit",
			"widthScale":               "100",
			"scrollAccel":              false,
			"stepScroll":               true,
			"stepAmount":               100,
			"minimapEnabled":           true,
			"minimapSize":              100,
			"captureDir":               "",
			"captureLoupeEnabled":      true,
			"captureClipboard":         true,
			"captureInstant":           false,
			"horizontalMode":           false,
			"twoPageMode":              false,
			"twoPageRtl":               false,
			"twoPageCover":             true,
			"seamlessStitchingEnabled": true,
			"resetZoomOnPageChange":    false,
			"keyScrollPercent":         50,
		},
		"resume":  map[string]any{},
		"history": []any{},
	}
}

// DeepMerge recursively merges overrides into dst.
func DeepMerge(dst, overrides map[string]any) map[string]any {
	if dst == nil {
		dst = map[string]any{}
	}
	for k, v := range overrides {
		if vMap, ok := v.(map[string]any); ok && len(vMap) > 0 {
			if dstMap, exists := dst[k].(map[string]any); exists {
				dst[k] = DeepMerge(dstMap, vMap)
				continue
			}
		}
		dst[k] = v
	}
	return dst
}

// LoadAllSettings reads settings.json safely and fills missing defaults.
func LoadAllSettings() map[string]any {
	settingsMu.Lock()
	defer settingsMu.Unlock()

	defaults := defaultSettings()
	dir := GetSettingsDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		fmt.Printf("설정 디렉토리 생성 실패: %v\n", err)
		return defaults
	}

	settingsFile := getSettingsFilePath()
	info, err := os.Stat(settingsFile)
	if err != nil || info.Size() == 0 {
		writeSettingsFileLocked(settingsFile, defaults)
		return defaults
	}

	data, err := os.ReadFile(settingsFile)
	if err != nil {
		fmt.Printf("설정 로드 실패: %v\n", err)
		return defaults
	}

	var saved map[string]any
	if err := json.Unmarshal(data, &saved); err != nil {
		fmt.Println("설정 파일이 손상되어 기본 설정을 사용합니다.")
		writeSettingsFileLocked(settingsFile, defaults)
		return defaults
	}

	for key := range defaults {
		if savedVal, ok := saved[key]; ok {
			if defMap, isDefMap := defaults[key].(map[string]any); isDefMap {
				if savedMap, isSavedMap := savedVal.(map[string]any); isSavedMap {
					for sk, sv := range savedMap {
						defMap[sk] = sv
					}
					continue
				}
			}
			defaults[key] = savedVal
		}
	}
	return defaults
}

// SaveAllSettings persists the settings map to settings.json.
func SaveAllSettings(settings map[string]any) error {
	settingsMu.Lock()
	defer settingsMu.Unlock()

	if err := os.MkdirAll(GetSettingsDir(), 0o755); err != nil {
		return err
	}
	return writeSettingsFileLocked(getSettingsFilePath(), settings)
}

func writeSettingsFileLocked(path string, settings map[string]any) error {
	encoded, err := json.MarshalIndent(settings, "", "    ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, encoded, 0o644)
}

// SyncWindowSettings persists window geometry and maximized state while filtering minimized/off-screen coordinates.
func SyncWindowSettings(width, height, x, y int, maximized bool) {
	settings := LoadAllSettings()
	if maximized {
		winCfg, ok := settings["window"].(map[string]any)
		if !ok || winCfg == nil {
			winCfg = map[string]any{}
		}
		if x > -32000 && y > -32000 && width >= 200 && height >= 200 {
			if _, hasW := winCfg["width"]; !hasW {
				winCfg["width"] = width
			}
			if _, hasH := winCfg["height"]; !hasH {
				winCfg["height"] = height
			}
			if _, hasX := winCfg["x"]; !hasX {
				winCfg["x"] = x
			}
			if _, hasY := winCfg["y"]; !hasY {
				winCfg["y"] = y
			}
		}
		winCfg["maximized"] = true
		settings["window"] = winCfg
	} else {
		if x <= -32000 || y <= -32000 || width < 200 || height < 200 {
			return
		}
		settings["window"] = map[string]any{
			"width":     width,
			"height":    height,
			"x":         x,
			"y":         y,
			"maximized": false,
		}
	}
	if err := SaveAllSettings(settings); err != nil {
		fmt.Printf("창 설정 동기화 실패: %v\n", err)
	}
}

func toInt(v any, fallback int) int {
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

func toIntPtr(v any) (int, bool) {
	if v == nil {
		return 0, false
	}
	switch n := v.(type) {
	case int:
		return n, true
	case int64:
		return int(n), true
	case float64:
		return int(n), true
	default:
		return 0, false
	}
}
