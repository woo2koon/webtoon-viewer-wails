# 프로젝트 규칙

## 버전 관리 규칙

프로그램 수정이 반영될 때는 아래 두 가지 규칙을 반드시 함께 적용합니다.

1. **프로그램 버전명 변경**
   - `internal/api/settings.go` — `AppVersion` 상수 (`const AppVersion = "x.y.z"`)
   - `wails.json` — `info.productVersion` 항목 (`"productVersion": "x.y.z"`)
   - `setup.iss` — `MyAppVersion` 정의 (`#define MyAppVersion "x.y.z"`)

2. **옵션의 프로그램 정보 버전명 숫자 변경**
   - `frontend/index.html` — `.info-app-version` 요소 (`<p class="info-app-version">Version x.y.z</p>`)

## 릴리스 및 푸시 규칙

- 프로그램 수정 후 사용자가 푸시 또는 배포를 요청할 때는, 현재 브랜치 커밋을 푸시한 뒤 변경된 버전에 맞춰 **`v{x.y.z}` 태그를 함께 생성하고 원격(`origin`)에 푸시**하여 GitHub Actions(`.github/workflows/ci-release.yml`)의 Windows/macOS 자동 빌드 및 Release 업로드가 실행되도록 합니다.
- 문서/규칙만 수정하는 등 프로그램 코드 변경이 없는 경우에는 버전을 올리거나 새 릴리스 태그를 생성하지 않습니다.
