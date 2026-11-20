@echo off
echo Webtoon Viewer Pro (Wails) - Windows 빌드 시작...
set "PATH=C:\Program Files\Go\bin;%USERPROFILE%\go\bin;%PATH%"

wails build -platform windows/amd64 -clean
if %errorlevel% neq 0 (
    echo ❌ 빌드 실패!
    pause
    exit /b %errorlevel%
)

echo.
echo ==================================================
echo ✅ 빌드 완료!
echo 생성 경로: build\bin\WebtoonViewerPro.exe
echo ==================================================
pause
