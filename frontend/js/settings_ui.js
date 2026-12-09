// ============================================================
//  설정 로드/저장, UI 컨트롤, 컨텍스트 메뉴, 업데이트 모달, 초기화
// ============================================================

async function loadSettings() {
    const api = getViewerAPI();
    if (!api) {
        tLog("⚠️ viewerAPI not found in loadSettings");
        return;
    }

    const settings = await api.getSettings();
    const app = settings.app || {};
    tLog(`⚙️ 로드된 설정: ${JSON.stringify(app)}`);

    // 0. 이어서 보기 활성화
    isResumeEnabled = app.resumeEnabled !== false;
    const resumeToggle = document.getElementById('toggle-resume');
    if (resumeToggle) resumeToggle.checked = isResumeEnabled;

    // 1. 다크 모드
    const isDark = app.darkMode === true;
    body.classList.toggle('dark-mode', isDark);
    try { localStorage.setItem('webtoon_darkMode', isDark ? 'true' : 'false'); } catch (e) {}
    const darkToggle = document.getElementById('toggle-dark');
    if (darkToggle) darkToggle.checked = isDark;

    // 2. 간격 제거
    const isSpacingCollapsed = app.spacingCollapsed !== false;
    body.classList.toggle('spacing-collapsed', isSpacingCollapsed);
    const spacingToggle = document.getElementById('toggle-spacing');
    if (spacingToggle) spacingToggle.checked = isSpacingCollapsed;

    // 3. 보기 모드
    const viewMode = app.viewMode || 'fit';
    body.classList.remove('zoom-free', 'zoom-original-scaled');
    currentOriginalZoomPercent = 100;
    if (viewMode === 'original') {
        body.classList.add('view-mode-original');
        body.classList.remove('view-mode-fit');
        document.getElementById('btn-original').classList.add('active');
        document.getElementById('btn-fit').classList.remove('active');
    } else {
        body.classList.add('view-mode-fit');
        body.classList.remove('view-mode-original');
        document.getElementById('btn-fit').classList.add('active');
        document.getElementById('btn-original').classList.remove('active');
    }

    // 4. 가로 크기
    const savedWidthScale = app.widthScale || '100';
    savedFitWidthScale = parseInt(savedWidthScale, 10) || 100;
    currentFitZoomPercent = savedFitWidthScale;
    syncFitZoomState(savedFitWidthScale);
    const widthSliderEl = document.getElementById('width-slider');
    if (widthSliderEl) widthSliderEl.value = savedWidthScale;
    const widthValue = document.getElementById('width-value');
    if (widthValue) widthValue.textContent = `${savedWidthScale}%`;

    // 5. 스크롤 가속
    isAccelEnabled = app.scrollAccel === true;
    const accelToggleEl = document.getElementById('toggle-accel');
    if (accelToggleEl) accelToggleEl.checked = isAccelEnabled;

    // 6. 스텝 스크롤
    isStepScrollEnabled = app.stepScroll !== false;
    const stepToggleEl = document.getElementById('toggle-step-scroll');
    if (stepToggleEl) {
        stepToggleEl.checked = isStepScrollEnabled;
        const stepSliderContainer = document.getElementById('step-slider-container');
        if (stepSliderContainer) stepSliderContainer.style.display = isStepScrollEnabled ? 'block' : 'none';
    }

    // 7. 스텝 거리 & 키보드 스크롤 이동량
    stepAmount = parseInt(app.stepAmount || '100');
    const stepSliderEl = document.getElementById('step-slider');
    if (stepSliderEl) {
        stepSliderEl.value = stepAmount;
        const stepVal = document.getElementById('step-value');
        if (stepVal) stepVal.textContent = `${stepAmount}px`;
    }

    keyScrollPercent = Math.max(10, Math.min(100, parseInt(app.keyScrollPercent || '50', 10) || 50));
    const keyScrollSliderEl = document.getElementById('key-scroll-slider');
    if (keyScrollSliderEl) {
        keyScrollSliderEl.value = keyScrollPercent;
        const keyScrollVal = document.getElementById('key-scroll-value');
        if (keyScrollVal) keyScrollVal.textContent = `${keyScrollPercent}%`;
    }

    // 7-2. 페이지 이동 시 배율 초기화
    isResetZoomOnPageChange = app.resetZoomOnPageChange === true;
    const resetZoomToggleEl = document.getElementById('toggle-reset-zoom-page');
    if (resetZoomToggleEl) {
        resetZoomToggleEl.checked = isResetZoomOnPageChange;
    }

    // 8. 미니맵
    isMinimapEnabled = app.minimapEnabled !== false;
    isMinimapPinned = app.minimapPinned === true;
    isMinimapPageScrollEnabled = app.minimapPageScroll !== false;
    if (typeof applyMinimapSize === 'function') {
        applyMinimapSize(app.minimapSize || MINIMAP_DEFAULT_SIZE, false);
    }
    body.classList.toggle('minimap-pinned', isMinimapPinned);

    const minimapToggle = document.getElementById('toggle-minimap');
    if (minimapToggle) {
        minimapToggle.checked = isMinimapEnabled;
        updateMinimapUI(isMinimapEnabled);
    }

    const minimapPageScrollToggleEl = document.getElementById('toggle-minimap-page-scroll');
    if (minimapPageScrollToggleEl) {
        minimapPageScrollToggleEl.checked = isMinimapPageScrollEnabled;
    }

    // 9. 캡처 저장 포맷
    currentCaptureFormat = app.captureFormat || "png";
    updateCustomDropdownUI(currentCaptureFormat);

    // 10. 캡처 저장 경로
    const captureDir = app.captureDir || "";
    const captureDirValue = document.getElementById('capture-dir-value');
    if (captureDirValue) {
        captureDirValue.textContent = captureDir || "기본 (사진/Webtoon capture)";
        captureDirValue.title = captureDir || "기본 사진 저장 폴더";
    }
    const resetBtnInit = document.getElementById('btn-reset-capture-dir');
    if (resetBtnInit) {
        resetBtnInit.style.display = captureDir ? 'inline-block' : 'none';
    }

    // 11. 캡처 정밀 돋보기(스코프) 설정
    isCaptureLoupeEnabled = app.captureLoupeEnabled !== false;
    const toggleCaptureLoupeEl = document.getElementById('toggle-capture-loupe');
    if (toggleCaptureLoupeEl) {
        toggleCaptureLoupeEl.checked = isCaptureLoupeEnabled;
    }

    // 11-2. 영역 지정 캡처 고정 비율 설정 복원
    if (app.captureCustomRatio && typeof app.captureCustomRatio === 'object') {
        const cw = parseInt(app.captureCustomRatio.w, 10);
        const ch = parseInt(app.captureCustomRatio.h, 10);
        if (cw > 0 && ch > 0) {
            customCropW = cw;
            customCropH = ch;
            const wIn = document.getElementById('crop-custom-w');
            const hIn = document.getElementById('crop-custom-h');
            if (wIn) wIn.value = String(cw);
            if (hIn) hIn.value = String(ch);
        }
    }
    if (typeof setSelectedCropRatio === 'function') {
        setSelectedCropRatio(app.captureAspectRatio || 'free', false);
    }

    // 12. 캡처 클립보드 자동 복사 설정
    isCaptureClipboardEnabled = app.captureClipboard !== false;
    const toggleCaptureClipboardEl = document.getElementById('toggle-capture-clipboard');
    if (toggleCaptureClipboardEl) {
        toggleCaptureClipboardEl.checked = isCaptureClipboardEnabled;
    }

    // 13. 드래그 후 바로 캡처 설정
    isCaptureInstantEnabled = app.captureInstant === true;
    const toggleCaptureInstantEl = document.getElementById('toggle-capture-instant');
    if (toggleCaptureInstantEl) {
        toggleCaptureInstantEl.checked = isCaptureInstantEnabled;
    }

    // 14. 가로 보기 / 두쪽 보기 모드 및 최근 열어본 파일 목록
    isTwoPageMode = app.twoPageMode === true;
    isTwoPageRtl = app.twoPageRtl === true;
    isTwoPageCover = app.twoPageCover !== false;
    isHorizontalMode = !isTwoPageMode && app.horizontalMode === true;
    body.classList.toggle('horizontal-mode', isHorizontalMode);
    body.classList.toggle('two-page-mode', isTwoPageMode);
    const toggleHorizontalEl = document.getElementById('toggle-horizontal');
    if (toggleHorizontalEl) {
        toggleHorizontalEl.checked = isHorizontalMode || isTwoPageMode;
    }
    updateTwoPageOptionsUI();
    applyTwoPageSpreadLayout();
    recentHistory = Array.isArray(settings.history) ? settings.history : [];
    renderRecentHistory();

    setTimeout(() => {
        body.classList.remove('no-transition');
    }, 150);
}

function restoreSliderLabels() {
    const sliderContainer = document.getElementById('width-slider-container');
    if (sliderContainer && !sliderContainer.querySelector('.slider-labels')) {
        const labels = document.createElement('div');
        labels.className = 'slider-labels';
        labels.innerHTML = '<span>좁게</span><span>기본</span><span>넓게</span>';
        sliderContainer.appendChild(labels);
    }
}

function syncSettingsScrollHeight() {
    if (!settingsPanel || !settingsScrollBody) return;
    const panelTop = settingsPanel.getBoundingClientRect().top || 80;
    const titleEl = settingsPanel.querySelector('.panel-title');
    const titleH = titleEl ? titleEl.offsetHeight + 12 : 36;
    const hasBottomPinnedMinimap = !isCompareMode &&
        (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) &&
        body.classList.contains('minimap-pinned');
    const bottomReserve = hasBottomPinnedMinimap ? minimapSize : 0;
    const maxBodyH = Math.max(140, window.innerHeight - bottomReserve - panelTop - 16 - 32 - titleH);
    settingsScrollBody.style.setProperty('max-height', `${maxBodyH}px`, 'important');
}

if (menuBtn) {
    menuBtn.onclick = () => {
        tLog("⚙️ 메뉴 버튼 클릭됨");
        settingsPanel.classList.toggle('show');
        if (settingsPanel.classList.contains('show')) {
            syncSettingsScrollHeight();
        }
    };
}
window.addEventListener('resize', () => {
    if (settingsPanel && settingsPanel.classList.contains('show')) {
        syncSettingsScrollHeight();
    }
});
if (settingsScrollBody) {
    settingsScrollBody.addEventListener('scroll', () => {
        settingsScrollBody.classList.toggle('scrolled', settingsScrollBody.scrollTop > 2);
    }, { passive: true });
}
window.onclick = (e) => {
    if (settingsPanel && menuBtn && !settingsPanel.contains(e.target) && !menuBtn.contains(e.target)) {
        settingsPanel.classList.remove('show');
    }
};

// 보기 방식 / 일반 토글 이벤트
document.getElementById('toggle-resume').onchange = (e) => {
    isResumeEnabled = e.target.checked;
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { resumeEnabled: isResumeEnabled } });
};

document.getElementById('toggle-dark').onchange = (e) => {
    const isDark = e.target.checked;
    body.classList.toggle('dark-mode', isDark);
    try { localStorage.setItem('webtoon_darkMode', isDark ? 'true' : 'false'); } catch (err) {}
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { darkMode: isDark } });
};

document.getElementById('toggle-spacing').onchange = (e) => {
    const savedAnchor = getGlobalScrollAnchor();
    body.classList.toggle('spacing-collapsed', e.target.checked);
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { spacingCollapsed: e.target.checked } });
    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    setTimeout(updateMinimapViewportIndicator, 50);
};

document.getElementById('btn-fit').onclick = () => {
    const savedAnchor = getGlobalScrollAnchor();
    body.classList.remove('view-mode-original', 'zoom-free', 'zoom-original-scaled');
    body.classList.add('view-mode-fit');
    currentOriginalZoomPercent = 100;
    document.querySelectorAll('.viewer-image').forEach(img => img.style.removeProperty('width'));
    currentFitZoomPercent = savedFitWidthScale;
    document.documentElement.style.setProperty('--container-width', `${690 * (savedFitWidthScale / 100)}px`);
    const widthSliderEl = document.getElementById('width-slider');
    if (widthSliderEl) widthSliderEl.value = String(savedFitWidthScale);
    const widthValue = document.getElementById('width-value');
    if (widthValue) widthValue.textContent = `${savedFitWidthScale}%`;
    document.getElementById('btn-fit').classList.add('active');
    document.getElementById('btn-original').classList.remove('active');
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { viewMode: 'fit' } });
    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    refreshLoadedImagesForViewMode();
    if (typeof syncTwoPagePanState === 'function') syncTwoPagePanState();
    setTimeout(updateMinimapViewportIndicator, 50);
};

document.getElementById('btn-original').onclick = () => {
    const savedAnchor = getGlobalScrollAnchor();
    body.classList.add('view-mode-original');
    body.classList.remove('view-mode-fit', 'zoom-free', 'zoom-original-scaled');
    currentOriginalZoomPercent = 100;
    document.querySelectorAll('.viewer-image').forEach(applyOriginalZoomToImage);
    document.getElementById('btn-original').classList.add('active');
    document.getElementById('btn-fit').classList.remove('active');
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { viewMode: 'original' } });
    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    refreshLoadedImagesForViewMode();
    if (typeof syncTwoPagePanState === 'function') syncTwoPagePanState();
    setTimeout(updateMinimapViewportIndicator, 50);
};

document.getElementById('width-slider').oninput = (e) => {
    const savedAnchor = getGlobalScrollAnchor();
    const val = e.target.value;
    body.classList.remove('zoom-free');
    savedFitWidthScale = parseInt(val, 10) || 100;
    currentFitZoomPercent = savedFitWidthScale;
    syncFitZoomState(savedFitWidthScale);
    document.getElementById('width-value').textContent = `${val}%`;
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { widthScale: val } });

    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    updateMinimapViewportIndicator();
};

document.getElementById('toggle-minimap').onchange = (e) => {
    const enabled = e.target.checked;
    const savedAnchor = getGlobalScrollAnchor();

    body.classList.add('no-transition');

    isMinimapEnabled = enabled;
    const api = getViewerAPI();
    if (api) api.saveSettings({ app: { minimapEnabled: enabled } });
    updateMinimapUI(enabled);

    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);

    setTimeout(() => {
        body.classList.remove('no-transition');
    }, 50);
};

const minimapPageScrollToggle = document.getElementById('toggle-minimap-page-scroll');
if (minimapPageScrollToggle) {
    minimapPageScrollToggle.onchange = (e) => {
        isMinimapPageScrollEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { minimapPageScroll: isMinimapPageScrollEnabled } });
    };
}

// 캡처 포맷 드롭다운 & 경로 설정
function updateCustomDropdownUI(format) {
    const label = document.getElementById('selected-format-label');
    if (label) {
        const textMap = { png: "PNG", jpeg: "JPG", webp: "WebP" };
        label.textContent = textMap[format] || format.toUpperCase();
    }
    document.querySelectorAll('.dropdown-option').forEach(opt => {
        if (opt.dataset.value === format) {
            opt.classList.add('active');
        } else {
            opt.classList.remove('active');
        }
    });
}

const customDropdown = document.getElementById('dropdown-capture-format');
const dropdownTrigger = customDropdown ? customDropdown.querySelector('.dropdown-trigger') : null;

if (dropdownTrigger) {
    dropdownTrigger.onclick = (e) => {
        e.stopPropagation();
        customDropdown.classList.toggle('open');
    };
}

document.querySelectorAll('.dropdown-option').forEach(opt => {
    opt.onclick = (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        currentCaptureFormat = val;
        updateCustomDropdownUI(val);
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { captureFormat: val } });
        if (customDropdown) customDropdown.classList.remove('open');
    };
});

window.addEventListener('click', () => {
    if (customDropdown) customDropdown.classList.remove('open');
});

const btnChangeCaptureDir = document.getElementById('btn-change-capture-dir');
if (btnChangeCaptureDir) {
    btnChangeCaptureDir.onclick = async (e) => {
        e.stopPropagation();
        const api = getViewerAPI();
        if (api) {
            const result = await api.selectCaptureDir();
            if (result) {
                api.saveSettings({ app: { captureDir: result } });
                const captureDirValue = document.getElementById('capture-dir-value');
                if (captureDirValue) {
                    captureDirValue.textContent = result;
                    captureDirValue.title = result;
                }
                if (btnResetCaptureDir) {
                    btnResetCaptureDir.style.display = 'inline-block';
                }
            }
        }
    };
}

const btnResetCaptureDir = document.getElementById('btn-reset-capture-dir');
if (btnResetCaptureDir) {
    btnResetCaptureDir.onclick = (e) => {
        e.stopPropagation();
        const api = getViewerAPI();
        if (api) {
            api.saveSettings({ app: { captureDir: "" } });
            const captureDirValue = document.getElementById('capture-dir-value');
            if (captureDirValue) {
                captureDirValue.textContent = "기본 (사진/Webtoon capture)";
                captureDirValue.title = "기본 사진 저장 폴더";
            }
            btnResetCaptureDir.style.display = 'none';
            showToast("기본 저장 폴더로 초기화되었습니다.", "camera");
        }
    };
}

document.querySelectorAll('.accordion-section').forEach((section) => {
    const header = section.querySelector('.accordion-header');
    const content = section.querySelector('.accordion-content');
    if (!header || !content) return;
    header.onclick = (e) => {
        e.stopPropagation();
        const isOpen = content.style.display !== 'none';
        content.style.display = isOpen ? 'none' : 'block';
        const icon = header.querySelector('.accordion-icon');
        if (icon) {
            icon.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)';
        }
    };
});

const toggleCaptureLoupe = document.getElementById('toggle-capture-loupe');
if (toggleCaptureLoupe) {
    toggleCaptureLoupe.addEventListener('change', (e) => {
        isCaptureLoupeEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { captureLoupeEnabled: isCaptureLoupeEnabled } });
    });
}

const toggleCaptureClipboard = document.getElementById('toggle-capture-clipboard');
if (toggleCaptureClipboard) {
    toggleCaptureClipboard.addEventListener('change', (e) => {
        isCaptureClipboardEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { captureClipboard: isCaptureClipboardEnabled } });
    });
}

const toggleCaptureInstant = document.getElementById('toggle-capture-instant');
if (toggleCaptureInstant) {
    toggleCaptureInstant.addEventListener('change', (e) => {
        isCaptureInstantEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { captureInstant: isCaptureInstantEnabled } });
    });
}

// 스크롤 가속 / 스텝 스크롤 토글
const accelToggle = document.getElementById('toggle-accel');
const stepToggle = document.getElementById('toggle-step-scroll');
const stepSlider = document.getElementById('step-slider');

if (accelToggle) {
    accelToggle.onchange = (e) => {
        isAccelEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { scrollAccel: isAccelEnabled } });

        if (isAccelEnabled) {
            isStepScrollEnabled = false;
            if (api) api.saveSettings({ app: { stepScroll: false } });
            if (stepToggle) {
                stepToggle.checked = false;
                document.getElementById('step-slider-container').style.display = 'none';
            }
        } else {
            scrollVelocityY = 0;
            scrollVelocityX = 0;
        }
    };
}

if (stepToggle) {
    stepToggle.onchange = (e) => {
        isStepScrollEnabled = e.target.checked;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { stepScroll: isStepScrollEnabled } });

        if (isStepScrollEnabled) {
            isAccelEnabled = false;
            if (api) api.saveSettings({ app: { scrollAccel: false } });
            if (accelToggle) accelToggle.checked = false;
            scrollVelocityY = 0;
            scrollVelocityX = 0;
            document.getElementById('step-slider-container').style.display = 'block';
        } else {
            document.getElementById('step-slider-container').style.display = 'none';
        }
    };
}

if (stepSlider) {
    stepSlider.oninput = (e) => {
        stepAmount = parseInt(e.target.value);
        document.getElementById('step-value').textContent = `${stepAmount}px`;
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { stepAmount: stepAmount } });
    };
}

// 가로 보기 / 두쪽 보기 토글
const toggleHorizontal = document.getElementById('toggle-horizontal');
if (toggleHorizontal) {
    toggleHorizontal.addEventListener('change', (e) => {
        const savedPageIdx = getCurrentPageIndex();
        const enabled = e.target.checked;
        if (enabled) {
            isHorizontalMode = true;
            isTwoPageMode = false;
        } else {
            isHorizontalMode = false;
            isTwoPageMode = false;
        }
        body.classList.toggle('horizontal-mode', isHorizontalMode);
        body.classList.toggle('two-page-mode', isTwoPageMode);
        if (settingsPanel && settingsPanel.classList.contains('show')) syncSettingsScrollHeight();
        updateTwoPageOptionsUI();
        applyTwoPageSpreadLayout();
        syncFitZoomState(currentFitZoomPercent);
        resetTwoPagePan();
        updateMinimapUI(isMinimapEnabled);
        body.offsetHeight;
        scrollToPageIndex(savedPageIdx);
        const api = getViewerAPI();
        if (api) {
            api.saveSettings({ app: { horizontalMode: isHorizontalMode, twoPageMode: isTwoPageMode } });
        }
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}

const toggleTwoPage = document.getElementById('toggle-two-page');
if (toggleTwoPage) {
    toggleTwoPage.addEventListener('change', (e) => {
        const savedPageIdx = getCurrentPageIndex();
        isTwoPageMode = e.target.checked;
        isHorizontalMode = !isTwoPageMode;
        if (toggleHorizontal) toggleHorizontal.checked = true;
        body.classList.toggle('two-page-mode', isTwoPageMode);
        body.classList.toggle('horizontal-mode', isHorizontalMode);
        if (settingsPanel && settingsPanel.classList.contains('show')) syncSettingsScrollHeight();
        updateTwoPageOptionsUI();
        applyTwoPageSpreadLayout();
        syncFitZoomState(currentFitZoomPercent);
        resetTwoPagePan();
        updateMinimapUI(isMinimapEnabled);
        body.offsetHeight;
        scrollToPageIndex(savedPageIdx);
        const api = getViewerAPI();
        if (api) {
            api.saveSettings({ app: { twoPageMode: isTwoPageMode, horizontalMode: isHorizontalMode } });
        }
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}

const btnTwoPageLtr = document.getElementById('btn-two-page-ltr');
const btnTwoPageRtl = document.getElementById('btn-two-page-rtl');
if (btnTwoPageLtr) {
    btnTwoPageLtr.addEventListener('click', (e) => {
        e.stopPropagation();
        const savedPageIdx = getCurrentPageIndex();
        isTwoPageRtl = false;
        updateTwoPageOptionsUI();
        applyTwoPageSpreadLayout();
        body.offsetHeight;
        scrollToPageIndex(savedPageIdx);
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { twoPageRtl: false } });
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}
if (btnTwoPageRtl) {
    btnTwoPageRtl.addEventListener('click', (e) => {
        e.stopPropagation();
        const savedPageIdx = getCurrentPageIndex();
        isTwoPageRtl = true;
        updateTwoPageOptionsUI();
        applyTwoPageSpreadLayout();
        body.offsetHeight;
        scrollToPageIndex(savedPageIdx);
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { twoPageRtl: true } });
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}

const toggleTwoPageCover = document.getElementById('toggle-two-page-cover');
if (toggleTwoPageCover) {
    toggleTwoPageCover.addEventListener('change', (e) => {
        isTwoPageCover = e.target.checked;
        applyTwoPageSpreadLayout();
        const api = getViewerAPI();
        if (api) api.saveSettings({ app: { twoPageCover: isTwoPageCover } });
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}

// ============================================================
//  플랫폼별 단축키/엔진 라벨 & 인플레이스 업데이터 모달
// ============================================================
function applyPlatformShortcuts() {
    const isMac = (navigator.userAgent.toUpperCase().includes('MAC') || navigator.platform.toUpperCase().includes('MAC'));
    if (isMac) {
        const scCap = document.getElementById('ctx-shortcut-capture-screen');
        if (scCap) scCap.textContent = '⌥C';
        const scCrop = document.getElementById('ctx-shortcut-capture-crop');
        if (scCrop) scCrop.textContent = '⌥X';
        const scPoly = document.getElementById('ctx-shortcut-capture-poly');
        if (scPoly) scPoly.textContent = '⌥Z';
    }

    const techEl = document.getElementById('info-app-tech') || document.querySelector('.info-app-tech');
    if (techEl) {
        const engine = isMac ? 'WKWebView' : 'WebView2';
        techEl.textContent = `Go + Wails (${engine}) + Canvas`;
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyPlatformShortcuts);
} else {
    applyPlatformShortcuts();
}

let dismissedUpdateVersion = null;
let lastUpdateCheckAt = 0;

function showUpdateModal(updateInfo) {
    const backdrop = document.getElementById('update-modal-backdrop');
    if (!backdrop) return;

    const titleEl = document.getElementById('update-window-title');
    const stateTitleEl = document.getElementById('update-state-title');
    const stateSubtitleEl = document.getElementById('update-state-subtitle');
    const progressWrap = document.getElementById('update-progress-wrap');
    const progressBar = document.getElementById('update-progress-bar');
    const btnCancel = document.getElementById('btn-update-cancel');
    const btnPrimary = document.getElementById('btn-update-primary');
    const btnClose = document.getElementById('btn-update-window-close');

    if (titleEl) titleEl.textContent = 'Webtoon Viewer Pro 업데이트';
    if (stateTitleEl) stateTitleEl.textContent = `새 버전 v${updateInfo.version} 출시`;
    if (stateSubtitleEl) stateSubtitleEl.textContent = '새로운 기능과 개선 사항이 포함되어 있습니다. 지금 업데이트하시겠습니까?';
    if (progressWrap) progressWrap.style.display = 'none';
    if (progressBar) progressBar.style.width = '0%';

    if (btnPrimary) {
        btnPrimary.textContent = '지금 업데이트';
        btnPrimary.disabled = false;
    }
    if (btnCancel) {
        btnCancel.style.display = 'inline-flex';
        btnCancel.textContent = '나중에';
    }

    const closeModal = () => {
        if (updateInfo && updateInfo.version) {
            dismissedUpdateVersion = updateInfo.version;
        }
        backdrop.classList.remove('show');
        setTimeout(() => { backdrop.style.display = 'none'; }, 200);
        const api = getViewerAPI();
        if (api && typeof api.cancelUpdate === 'function') {
            api.cancelUpdate();
        }
    };

    if (btnClose) btnClose.onclick = closeModal;
    if (btnCancel) btnCancel.onclick = closeModal;

    if (btnPrimary) {
        btnPrimary.onclick = () => {
            if (progressWrap) progressWrap.style.display = 'block';
            if (progressBar) progressBar.style.width = '0%';
            if (titleEl) titleEl.textContent = 'Webtoon Viewer Pro 업데이트 중';
            if (stateTitleEl) stateTitleEl.textContent = '업데이트 다운로드 중...';
            if (stateSubtitleEl) stateSubtitleEl.textContent = '최신 버전을 다운로드하고 있습니다. (0%)';
            btnPrimary.textContent = '다운로드 중...';
            btnPrimary.disabled = true;

            const api = getViewerAPI();
            if (api) {
                if (typeof api.startUpdateDownload === 'function') {
                    api.startUpdateDownload(updateInfo.download_url);
                } else if (typeof api.downloadAndInstallUpdate === 'function') {
                    api.downloadAndInstallUpdate(updateInfo.download_url);
                }
            }
        };
    }

    backdrop.style.display = 'flex';
    void backdrop.offsetWidth;
    backdrop.classList.add('show');
}

window.onUpdateDownloadProgress = function(percent, statusText) {
    const progressBar = document.getElementById('update-progress-bar');
    const stateSubtitleEl = document.getElementById('update-state-subtitle');
    const stateTitleEl = document.getElementById('update-state-title');

    if (progressBar) {
        progressBar.style.width = Math.min(100, Math.max(0, percent)) + '%';
    }
    if (stateSubtitleEl && statusText) {
        stateSubtitleEl.textContent = statusText;
    }
    if (percent >= 100 && stateTitleEl) {
        stateTitleEl.textContent = '설치 파일 준비 중...';
    }
};

window.onUpdateReadyToInstall = function() {
    const titleEl = document.getElementById('update-window-title');
    const stateTitleEl = document.getElementById('update-state-title');
    const stateSubtitleEl = document.getElementById('update-state-subtitle');
    const progressWrap = document.getElementById('update-progress-wrap');
    const progressBar = document.getElementById('update-progress-bar');
    const btnCancel = document.getElementById('btn-update-cancel');
    const btnPrimary = document.getElementById('btn-update-primary');

    if (titleEl) titleEl.textContent = 'Webtoon Viewer Pro 업데이트 중';
    if (stateTitleEl) stateTitleEl.textContent = '설치 준비 완료';
    if (stateSubtitleEl) stateSubtitleEl.textContent = '설치 & 재실행을 누르면 앱이 최신 버전으로 자동 교체되어 재실행됩니다.';
    if (progressWrap) progressWrap.style.display = 'block';
    if (progressBar) progressBar.style.width = '100%';

    if (btnCancel) btnCancel.style.display = 'none';

    if (btnPrimary) {
        btnPrimary.disabled = false;
        btnPrimary.textContent = '설치 & 재실행';
        btnPrimary.onclick = () => {
            btnPrimary.textContent = '설치 중...';
            btnPrimary.disabled = true;
            const api = getViewerAPI();
            if (api) {
                if (typeof api.applyUpdateAndRelaunch === 'function') {
                    api.applyUpdateAndRelaunch();
                } else if (typeof api.downloadAndInstallUpdate === 'function') {
                    api.downloadAndInstallUpdate("");
                }
            }
        };
    }
};

window.onUpdateFailed = function(errorMsg) {
    const stateTitleEl = document.getElementById('update-state-title');
    const stateSubtitleEl = document.getElementById('update-state-subtitle');
    const btnPrimary = document.getElementById('btn-update-primary');
    const btnCancel = document.getElementById('btn-update-cancel');

    if (stateTitleEl) stateTitleEl.textContent = '업데이트 실패';
    if (stateSubtitleEl) stateSubtitleEl.textContent = errorMsg || '업데이트 다운로드 또는 준비 중 오류가 발생했습니다.';

    if (btnCancel) btnCancel.style.display = 'inline-flex';
    if (btnPrimary) {
        btnPrimary.disabled = false;
        btnPrimary.textContent = '닫기';
        btnPrimary.onclick = () => {
            const backdrop = document.getElementById('update-modal-backdrop');
            if (backdrop) {
                backdrop.classList.remove('show');
                setTimeout(() => { backdrop.style.display = 'none'; }, 200);
            }
        };
    }
};

// ============================================================
//  커스텀 우클릭 컨텍스트 메뉴 & 제품 정보 모달
// ============================================================
let lastRightClickedFilePath = null;
const contextMenu = document.getElementById('context-menu');
let currentSideContext = 'left';

function updateCtxMenuUI() {
    const compareStatus = document.getElementById('ctx-compare-status');
    if (compareStatus) {
        compareStatus.textContent = isCompareMode ? 'On' : 'Off';
        compareStatus.style.setProperty('color', isCompareMode ? '#34c759' : '#a3a3a3', 'important');
        compareStatus.style.setProperty('font-weight', isCompareMode ? 'bold' : 'normal', 'important');
    }

    const syncStatus = document.getElementById('ctx-sync-status');
    if (syncStatus) {
        syncStatus.textContent = isScrollSync ? 'On' : 'Off';
        syncStatus.style.setProperty('color', isScrollSync ? '#38bdf8' : '#a3a3a3', 'important');
        syncStatus.style.setProperty('font-weight', isScrollSync ? 'bold' : 'normal', 'important');
    }

    const syncItem = document.getElementById('ctx-toggle-sync');
    if (syncItem) {
        if (isCompareMode) {
            syncItem.classList.remove('disabled');
        } else {
            syncItem.classList.add('disabled');
        }
    }
}

function getActiveVisibleFilePath(side = 'left') {
    if (lastRightClickedFilePath) {
        return lastRightClickedFilePath;
    }

    const containerEl = (side === 'right') ? containerRight : container;
    if (!containerEl) return null;

    const pages = Array.from(containerEl.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return null;

    const viewportCenter = window.innerHeight / 2;

    let closestPage = pages[0];
    let minDistance = Infinity;

    for (let page of pages) {
        const rect = page.getBoundingClientRect();
        const pageCenter = (rect.top + rect.bottom) / 2;
        const distance = Math.abs(pageCenter - viewportCenter);
        if (distance < minDistance) {
            minDistance = distance;
            closestPage = page;
        }
    }

    return closestPage ? closestPage.dataset.rawPath : null;
}

window.addEventListener('contextmenu', (e) => {
    if (isSelecting) {
        e.preventDefault();
        return;
    }

    e.preventDefault();

    const clickedPage = e.target.closest('.webtoon-page');
    if (clickedPage && clickedPage.dataset.rawPath) {
        lastRightClickedFilePath = clickedPage.dataset.rawPath;
    } else {
        lastRightClickedFilePath = null;
    }

    const rightContainerEl = document.getElementById('viewer-container-right');
    const isRightClick = rightContainerEl && (rightContainerEl === e.target || rightContainerEl.contains(e.target));
    currentSideContext = isRightClick ? 'right' : 'left';

    const submenuLabel = document.getElementById('ctx-open-submenu-label');
    if (submenuLabel) {
        if (isCompareMode) {
            submenuLabel.textContent = isRightClick ? '이미지 열기 (우측)' : '이미지 열기 (좌측)';
        } else {
            submenuLabel.textContent = '이미지 열기';
        }
    }

    const activePath = getActiveVisibleFilePath(currentSideContext);
    dLog(`[ContextMenu] activePath: "${activePath}" (side: ${currentSideContext})`);
    const locationItem = document.getElementById('ctx-open-location');
    if (locationItem) {
        if (activePath) {
            locationItem.classList.remove('disabled');
        } else {
            locationItem.classList.add('disabled');
        }
    }

    const posX = e.clientX + 1;
    const posY = e.clientY + 1;
    updateCtxMenuUI();
    contextMenu.style.left = `${posX}px`;
    contextMenu.style.top = `${posY}px`;
    contextMenu.style.display = 'block';
});

window.addEventListener('mousedown', (e) => {
    if (e.button === 0 && contextMenu && contextMenu.style.display === 'block') {
        if (!contextMenu.contains(e.target)) {
            contextMenu.style.display = 'none';
        }
    }
});

window.addEventListener('click', (e) => {
    if (contextMenu && !contextMenu.contains(e.target)) {
        contextMenu.style.display = 'none';
    }
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && contextMenu) {
        contextMenu.style.display = 'none';
    }
});

document.getElementById('ctx-toggle-compare').onclick = (e) => {
    e.stopPropagation();
    setCompareMode(!isCompareMode);
    contextMenu.style.display = 'none';
};

document.getElementById('ctx-toggle-sync').onclick = (e) => {
    e.stopPropagation();
    if (!isCompareMode) return;
    setScrollSync(!isScrollSync);
    contextMenu.style.display = 'none';
};

document.getElementById('ctx-open-file').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    triggerOpenDialog('file', currentSideContext);
};

document.getElementById('ctx-open-folder').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    triggerOpenDialog('folder', currentSideContext);
};

document.getElementById('ctx-open-location').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    const activePath = getActiveVisibleFilePath(currentSideContext);
    const api = getViewerAPI();
    if (activePath && api) {
        api.openFileLocation(activePath);
    } else {
        showToast("로드된 파일 위치를 찾을 수 없습니다.", "alert");
    }
};

document.getElementById('ctx-capture-screen').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    const target = document.getElementById('btn-capture');
    if (target) target.click();
};

document.getElementById('ctx-capture-crop').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    const target = document.getElementById('btn-crop-capture');
    if (target) target.click();
};

const ctxCapturePoly = document.getElementById('ctx-capture-poly');
if (ctxCapturePoly) {
    ctxCapturePoly.onclick = (e) => {
        e.stopPropagation();
        contextMenu.style.display = 'none';
        const target = document.getElementById('btn-poly-capture');
        if (target) target.click();
    };
}

document.getElementById('ctx-open-menu').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    settingsPanel.classList.add('show');
};

const ctxNewWindow = document.getElementById('ctx-new-window');
if (ctxNewWindow) {
    ctxNewWindow.onclick = (e) => {
        e.stopPropagation();
        contextMenu.style.display = 'none';
        const api = getViewerAPI();
        if (api) api.openNewWindow();
    };
}

// 제품 정보 모달 제어
const infoBtn = document.getElementById('info-btn');
const infoModalBackdrop = document.getElementById('info-modal-backdrop');
const infoModalCloseBtn = document.getElementById('info-modal-close-btn');
const infoModalCloseX = document.getElementById('info-modal-close-x');

function openInfoModal() {
    if (infoModalBackdrop) infoModalBackdrop.classList.add('show');
}
function closeInfoModal() {
    if (infoModalBackdrop) infoModalBackdrop.classList.remove('show');
}

const panelInfoBtn = document.getElementById('panel-info-btn');
const infoCheckUpdateBtn = document.getElementById('info-check-update-btn');
if (infoBtn) infoBtn.onclick = openInfoModal;
if (panelInfoBtn) panelInfoBtn.onclick = openInfoModal;
if (infoModalCloseBtn) infoModalCloseBtn.onclick = closeInfoModal;
if (infoModalCloseX) infoModalCloseX.onclick = closeInfoModal;
if (infoCheckUpdateBtn) {
    infoCheckUpdateBtn.onclick = async () => {
        const api = getViewerAPI();
        if (!api || typeof api.checkForUpdates !== 'function') {
            showToast('업데이트 확인 기능을 사용할 수 없습니다.', 'alert');
            return;
        }
        const prevText = infoCheckUpdateBtn.textContent;
        infoCheckUpdateBtn.disabled = true;
        infoCheckUpdateBtn.textContent = '확인 중...';
        try {
            const res = await api.checkForUpdates();
            if (res && res.update_available) {
                closeInfoModal();
                showUpdateModal(res);
            } else if (res && res.error) {
                showToast('업데이트 확인에 실패했습니다.', 'alert');
            } else {
                showToast('현재 최신 버전을 사용 중입니다.', 'check');
            }
        } catch (err) {
            console.error('Manual update check failed:', err);
            showToast('업데이트 확인 중 오류가 발생했습니다.', 'alert');
        } finally {
            infoCheckUpdateBtn.disabled = false;
            infoCheckUpdateBtn.textContent = prevText;
        }
    };
}
if (infoModalBackdrop) {
    infoModalBackdrop.onclick = (e) => {
        if (e.target === infoModalBackdrop) closeInfoModal();
    };
}
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && infoModalBackdrop && infoModalBackdrop.classList.contains('show')) {
        closeInfoModal();
    }
});

// Wails 브리지용 전역 인터페이스 노출
window.finalizePathAndRender = finalizePathAndRender;
window.setCompareMode = setCompareMode;
window.setScrollSync = setScrollSync;
window.getIsCompareMode = () => isCompareMode;
window.getIsScrollSync = () => isScrollSync;
window.triggerOpenDialog = triggerOpenDialog;

async function checkForUpdatesInBackground(force = false) {
    const api = getViewerAPI();
    if (!api || typeof api.checkForUpdates !== 'function') return;

    const backdrop = document.getElementById('update-modal-backdrop');
    if (backdrop && backdrop.classList.contains('show')) return;

    const now = Date.now();
    if (!force && now - lastUpdateCheckAt < 5 * 60 * 1000) return;
    lastUpdateCheckAt = now;

    try {
        const res = await api.checkForUpdates();
        if (res && res.update_available) {
            if (res.version && res.version === dismissedUpdateVersion) return;
            showUpdateModal(res);
        }
    } catch (e) {
        console.error("Update check failed", e);
    }
}

// ============================================================
//  애플리케이션 초기화
// ============================================================
async function initialize() {
    try {
        await tLog("🚀 Starting initialization...");
        applyPlatformShortcuts();
        await loadSettings();
        restoreSliderLabels();
        updateScroll();

        setCompareMode(false);
        setScrollSync(true);

        await tLog("✅ Initialization completed successfully.");

        const api = getViewerAPI();
        if (api && typeof api.getLaunchOpenPayload === 'function') {
            try {
                const payload = await api.getLaunchOpenPayload();
                if (payload && payload.singleResult) {
                    if (payload.folderResult && payload.otherCount > 0) {
                        const modal = document.getElementById('launch-choice-modal');
                        const desc = document.getElementById('launch-choice-desc');
                        const btnFolder = document.getElementById('btn-launch-folder');
                        const btnSingle = document.getElementById('btn-launch-single');
                        if (modal && btnFolder && btnSingle) {
                            if (desc) {
                                const fname = payload.targetFile ? `<b>${payload.targetFile}</b> 외 ` : '';
                                desc.innerHTML = `같은 폴더 내에 ${fname}다른 이미지가 <b>${payload.otherCount}개</b> 더 있습니다.<br>어떻게 여시겠습니까?`;
                            }
                            modal.style.display = 'flex';
                            btnFolder.onclick = () => {
                                modal.style.display = 'none';
                                finalizePathAndRender(payload.folderResult, 'left');
                            };
                            btnSingle.onclick = () => {
                                modal.style.display = 'none';
                                finalizePathAndRender(payload.singleResult, 'left');
                            };
                        } else {
                            finalizePathAndRender(payload.singleResult, 'left');
                        }
                    } else {
                        finalizePathAndRender(payload.singleResult, 'left');
                    }
                }
            } catch (launchErr) {
                console.error("Launch payload check failed", launchErr);
            }
        }

        checkForUpdatesInBackground(true);
        setInterval(() => checkForUpdatesInBackground(false), 10 * 60 * 1000);
        window.addEventListener('focus', () => checkForUpdatesInBackground(false));
    } catch (e) {
        await tLog(`❌ Initialization failed: ${e.message}`);
        console.error(e);
    }
}

// ============================================================
//  논모달 세부 설정 사이드 패널 제어
// ============================================================
(function initDetailSettingsPanel() {
    const panel = document.getElementById('detail-settings-panel');
    const openBtn = document.getElementById('btn-open-detail-settings');
    const closeBtn = document.getElementById('btn-close-detail-settings');
    if (!panel) return;

    const openPanel = () => {
        panel.classList.add('open');
        panel.setAttribute('aria-hidden', 'false');
    };

    const closePanel = () => {
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
    };

    const togglePanel = () => {
        if (panel.classList.contains('open')) {
            closePanel();
        } else {
            openPanel();
        }
    };

    if (openBtn) {
        openBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openPanel();
            const sp = document.getElementById('settings-panel');
            if (sp) sp.classList.remove('show');
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', closePanel);
    }

    const tabBtns = panel.querySelectorAll('.detail-tab-btn');
    const tabPanes = panel.querySelectorAll('.detail-tab-pane');
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-tab');
            tabBtns.forEach(b => b.classList.toggle('active', b === btn));
            tabPanes.forEach(p => p.classList.toggle('active', p.getAttribute('data-tab-pane') === target));
        });
    });

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === ',') {
            e.preventDefault();
            togglePanel();
        } else if (e.key === 'Escape' && panel.classList.contains('open')) {
            closePanel();
        }
    });

    // 페이지 이동 시 배율 초기화 토글
    const resetZoomToggle = document.getElementById('toggle-reset-zoom-page');
    if (resetZoomToggle) {
        resetZoomToggle.addEventListener('change', (e) => {
            isResetZoomOnPageChange = e.target.checked;
            const api = getViewerAPI();
            if (api) api.saveSettings({ app: { resetZoomOnPageChange: isResetZoomOnPageChange } });
        });
    }

    // 세로 보기 키보드 스크롤 이동량 슬라이더
    const keyScrollSlider = document.getElementById('key-scroll-slider');
    if (keyScrollSlider) {
        keyScrollSlider.addEventListener('input', (e) => {
            const val = Math.max(10, Math.min(100, parseInt(e.target.value, 10) || 50));
            keyScrollPercent = val;
            const label = document.getElementById('key-scroll-value');
            if (label) label.textContent = `${val}%`;
            const api = getViewerAPI();
            if (api) api.saveSettings({ app: { keyScrollPercent: val } });
        });
    }
})();

if (window.viewerAPI) {
    initialize();
} else {
    window.addEventListener('viewerapiready', initialize);
}
