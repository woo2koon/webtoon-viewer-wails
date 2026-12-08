#!/bin/bash
set -e

APP_VERSION=$(sed -n 's/.*"productVersion"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' wails.json | head -n 1)
APP_VERSION="${APP_VERSION:-3.3.32}"
echo "=== Webtoon Viewer Pro v${APP_VERSION} (macOS Wails) 빌드 및 DMG 패키징 시작 ==="

echo "[1/3] Wails Universal 바이너리 빌드 중..."
wails build -platform darwin/universal -clean || true

APP_BUNDLE="build/bin/Webtoon Viewer Pro.app"
if [ ! -d "${APP_BUNDLE}" ]; then
    APP_BUNDLE="build/bin/WebtoonViewerPro.app"
fi
if [ ! -f "${APP_BUNDLE}/Contents/MacOS/WebtoonViewerPro" ]; then
    echo "❌ 바이너리 빌드에 실패했습니다."
    exit 1
fi

echo "[2/3] macOS 원본 아이콘(icon.icns) 적용, 메타데이터 정리 및 코드 서명..."
if [ -f "build/darwin/icon.icns" ]; then
    cp "build/darwin/icon.icns" "${APP_BUNDLE}/Contents/Resources/iconfile.icns"
fi
if [ -d "build/darwin/Assets.xcassets" ] && xcrun --find actool >/dev/null 2>&1; then
    xcrun actool "build/darwin/Assets.xcassets" \
      --compile "${APP_BUNDLE}/Contents/Resources" \
      --app-icon AppIcon \
      --minimum-deployment-target 13.0 \
      --platform macosx \
      --output-partial-info-plist /tmp/webtoon_actool_partial.plist >/dev/null
fi
dot_clean -m "${APP_BUNDLE}"
find "${APP_BUNDLE}" -name "._*" -delete
codesign -s - --force --deep "${APP_BUNDLE}"
touch "${APP_BUNDLE}"

echo "[3/3] DMG 생성 중..."
rm -rf "build/dmg_source"
mkdir -p "build/dmg_source"
cp -R "${APP_BUNDLE}" "build/dmg_source/WebtoonViewerPro.app"
dot_clean -m "build/dmg_source/WebtoonViewerPro.app"
find "build/dmg_source" -name "._*" -delete
codesign -s - --force --deep "build/dmg_source/WebtoonViewerPro.app"

DMG_NAME="WebtoonViewerPro_v${APP_VERSION}_macOS.dmg"
rm -f "build/${DMG_NAME}"
create-dmg \
  --volname "Webtoon Viewer Pro" \
  --volicon "build/darwin/icon.icns" \
  --window-pos 200 120 \
  --window-size 600 400 \
  --icon-size 120 \
  --icon "WebtoonViewerPro.app" 160 190 \
  --hide-extension "WebtoonViewerPro.app" \
  --app-drop-link 440 190 \
  --no-internet-enable \
  "build/${DMG_NAME}" \
  "build/dmg_source"

rm -rf "build/dmg_source"

echo "=================================================="
echo "✅ macOS Wails 빌드 & DMG 생성 완료!"
echo "파일 위치: build/${DMG_NAME}"
echo "=================================================="
