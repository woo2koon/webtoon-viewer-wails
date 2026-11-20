#!/bin/bash
set -e

APP_VERSION="3.3.1"
echo "=== Webtoon Viewer Pro v${APP_VERSION} (macOS Wails) 빌드 및 DMG 패키징 시작 ==="

echo "[1/3] Wails Universal 바이너리 빌드 중..."
wails build -platform darwin/universal -clean

APP_BUNDLE="build/bin/Webtoon Viewer Pro.app"
if [ ! -d "${APP_BUNDLE}" ]; then
    APP_BUNDLE="build/bin/WebtoonViewerPro.app"
fi

echo "[2/3] 번들 메타데이터 정리 및 코드 서명..."
dot_clean "${APP_BUNDLE}"
find "${APP_BUNDLE}" -name "._*" -delete
codesign -s - --force --deep "${APP_BUNDLE}"

echo "[3/3] DMG 생성 중..."
rm -rf "build/dmg_source"
mkdir -p "build/dmg_source"
cp -R "${APP_BUNDLE}" "build/dmg_source/WebtoonViewerPro.app"
find "build/dmg_source" -name "._*" -delete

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
