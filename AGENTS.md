# 프로젝트 규칙

## 버전 관리 규칙

프로그램 수정이 반영될 때는 아래 두 가지 규칙을 반드시 함께 적용합니다.

1. **프로그램 버전명 변경**
   - `internal/api/settings.go` — `AppVersion` 상수 (`const AppVersion = "x.y.z"`)
   - `wails.json` — `info.productVersion` 항목 (`"productVersion": "x.y.z"`)
   - `setup.iss` — `MyAppVersion` 정의 (`#define MyAppVersion "x.y.z"`)

2. **옵션의 프로그램 정보 버전명 숫자 변경**
   - `frontend/index.html` — `.info-app-version` 요소 (`<p class="info-app-version">Version x.y.z</p>`)
