# 버전 관리 규칙

프로그램 수정 사항을 반영하여 빌드 및 배포할 때는 아래 두 가지 규칙을 반드시 함께 적용합니다.

## 1. 프로그램 버전명 변경

프로그램 수정이 반영되면 앱의 버전명을 갱신합니다.

- `internal/api/settings.go` — `AppVersion` 상수 (`const AppVersion = "x.y.z"`)
- `wails.json` — `info.productVersion` 항목 (`"productVersion": "x.y.z"`)
- `setup.iss` — `MyAppVersion` 정의 (`#define MyAppVersion "x.y.z"`)

## 2. 옵션의 프로그램 정보 버전명 숫자 변경

옵션 화면 내 **프로그램 정보** 모달에 표시되는 버전명 숫자도 동일한 버전으로 변경합니다.

- `frontend/index.html` — `.info-app-version` 요소 (`<p class="info-app-version">Version x.y.z</p>`)

## 체크리스트

- [ ] `internal/api/settings.go`의 `AppVersion` 수정
- [ ] `wails.json`의 `productVersion` 수정
- [ ] `setup.iss`의 `MyAppVersion` 수정
- [ ] `frontend/index.html`의 `Version x.y.z` 문구 수정
