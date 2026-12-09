// ============================================================
//  뷰포트 앵커, 줌(확대/축소), 두쪽 보기 패닝, 스크롤 엔진, 비교 모드
// ============================================================

// 1. 실시간 뷰포트 중심 기준 앵커 계산
function calculateRealTimeAnchor() {
    const containerEl = document.getElementById('viewer-container');
    const pages = containerEl ? Array.from(containerEl.querySelectorAll('.webtoon-page')) : Array.from(document.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return null;

    const viewportMid = window.innerHeight / 2;
    for (let i = 0; i < pages.length; i++) {
        if (pages[i].style.display === 'none') continue;
        const rect = pages[i].getBoundingClientRect();
        if (rect.top <= viewportMid && rect.bottom >= viewportMid) {
            const ratio = rect.height > 0 ? (viewportMid - rect.top) / rect.height : 0.5;
            return { index: i, ratio: Math.max(0, Math.min(1, ratio)) };
        }
    }

    let closestIndex = 0;
    let minDistance = Infinity;
    for (let i = 0; i < pages.length; i++) {
        if (pages[i].style.display === 'none') continue;
        const rect = pages[i].getBoundingClientRect();
        const pageMid = rect.top + rect.height / 2;
        const dist = Math.abs(pageMid - viewportMid);
        if (dist < minDistance) {
            minDistance = dist;
            closestIndex = i;
        }
    }
    const rect = pages[closestIndex].getBoundingClientRect();
    const ratio = rect.height > 0 ? (viewportMid - rect.top) / rect.height : 0.5;
    return { index: closestIndex, ratio: Math.max(0, Math.min(1, ratio)) };
}

function applyRealTimeAnchor(anchor) {
    if (!anchor) return;
    const containerEl = document.getElementById('viewer-container');
    const pages = containerEl ? Array.from(containerEl.querySelectorAll('.webtoon-page')) : Array.from(document.querySelectorAll('.webtoon-page'));
    const page = pages[anchor.index];
    if (!page) return;

    const pageRect = page.getBoundingClientRect();
    const targetPoint = pageRect.top + (pageRect.height * anchor.ratio);
    const deltaY = targetPoint - (window.innerHeight / 2);
    if (Math.abs(deltaY) > 0.1) {
        window.scrollBy(0, deltaY);
    }
}

function animateScrollAnchor(anchor, duration = 150) {
    if (!anchor) return;
    const startTime = performance.now();
    function step(now) {
        const elapsed = now - startTime;
        applyRealTimeAnchor(anchor);
        if (elapsed < duration) {
            requestAnimationFrame(step);
        }
    }
    requestAnimationFrame(step);
}

function calculateCompareAnchor(side = 'left') {
    const containerEl = (side === 'right') ? containerRight : container;
    if (!containerEl) return null;

    const pages = Array.from(containerEl.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return null;

    const containerRect = containerEl.getBoundingClientRect();
    const viewportMid = (containerRect.top + containerRect.bottom) / 2;

    for (let i = 0; i < pages.length; i++) {
        const rect = pages[i].getBoundingClientRect();
        if (rect.top <= viewportMid && rect.bottom >= viewportMid) {
            const ratio = rect.height > 0 ? (viewportMid - rect.top) / rect.height : 0.5;
            return { index: i, ratio: Math.max(0, Math.min(1, ratio)) };
        }
    }

    let closestIndex = 0;
    let minDistance = Infinity;
    for (let i = 0; i < pages.length; i++) {
        const rect = pages[i].getBoundingClientRect();
        const pageMid = rect.top + rect.height / 2;
        const dist = Math.abs(pageMid - viewportMid);
        if (dist < minDistance) {
            minDistance = dist;
            closestIndex = i;
        }
    }
    const rect = pages[closestIndex].getBoundingClientRect();
    const ratio = rect.height > 0 ? (viewportMid - rect.top) / rect.height : 0.5;
    return { index: closestIndex, ratio: Math.max(0, Math.min(1, ratio)) };
}

function applyCompareAnchor(leftAnchor, rightAnchor) {
    if (leftAnchor && container) {
        const pages = Array.from(container.querySelectorAll('.webtoon-page'));
        const page = pages[leftAnchor.index];
        if (page) {
            const pageRect = page.getBoundingClientRect();
            const containerRect = container.getBoundingClientRect();
            const viewportMid = (containerRect.top + containerRect.bottom) / 2;
            const deltaY = pageRect.top + (pageRect.height * leftAnchor.ratio) - viewportMid;
            if (Math.abs(deltaY) > 0.1) {
                container.scrollBy(0, deltaY);
            }
        }
    }
    if (rightAnchor && containerRight) {
        const pages = Array.from(containerRight.querySelectorAll('.webtoon-page'));
        const page = pages[rightAnchor.index];
        if (page) {
            const pageRect = page.getBoundingClientRect();
            const containerRect = containerRight.getBoundingClientRect();
            const viewportMid = (containerRect.top + containerRect.bottom) / 2;
            const deltaY = pageRect.top + (pageRect.height * rightAnchor.ratio) - viewportMid;
            if (Math.abs(deltaY) > 0.1) {
                containerRight.scrollBy(0, deltaY);
            }
        }
    }
}

function animateCompareAnchor(leftAnchor, rightAnchor, duration = 150) {
    const startTime = performance.now();
    function step(now) {
        const elapsed = now - startTime;
        applyCompareAnchor(leftAnchor, rightAnchor);
        if (elapsed < duration) {
            requestAnimationFrame(step);
        }
    }
    requestAnimationFrame(step);
}

function getGlobalScrollAnchor() {
    if (isCompareMode) {
        return {
            mode: 'compare',
            left: calculateCompareAnchor('left'),
            right: calculateCompareAnchor('right')
        };
    }
    return {
        mode: 'single',
        anchor: calculateRealTimeAnchor()
    };
}

function restoreGlobalScrollAnchor(saved) {
    if (!saved) return;
    if (saved.mode === 'compare') {
        applyCompareAnchor(saved.left, saved.right);
    } else {
        applyRealTimeAnchor(saved.anchor);
    }
}

// ============================================================
//  Alt+휠 자유 확대/축소 & 배율 HUD 팝업
// ============================================================
let zoomHudTimer = null;
let zoomSyncAllTimer = null;
let zoomMinimapTimer = null;
let wheelZoomRaf = 0;
let pendingWheelZoomDelta = 0;
let pendingWheelZoomX = null;
let pendingWheelZoomY = null;

function showZoomHud(percent, modeLabel) {
    let hud = document.getElementById('zoom-hud-popup');
    if (!hud) {
        hud = document.createElement('div');
        hud.id = 'zoom-hud-popup';
        hud.innerHTML = `
            <div class="zoom-hud-row">
                <svg class="icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
                <span class="zoom-hud-value">100%</span>
            </div>
            <div class="zoom-hud-sub"></div>
        `;
        document.body.appendChild(hud);
    }

    const valEl = hud.querySelector('.zoom-hud-value');
    const subEl = hud.querySelector('.zoom-hud-sub');
    if (valEl) valEl.textContent = `${percent}%`;
    if (subEl) subEl.textContent = `${modeLabel} · Alt+0 초기화`;

    const hasBottomPinnedMinimap = !isCompareMode &&
        (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) &&
        body.classList.contains('minimap-pinned');
    if (hasBottomPinnedMinimap) {
        hud.style.bottom = `${minimapSize + 16}px`;
    } else {
        const hScrollbar = Math.max(0, window.innerHeight - document.documentElement.clientHeight);
        hud.style.bottom = `${Math.max(12, 36 - hScrollbar)}px`;
    }

    hud.classList.add('show');

    if (zoomHudTimer) clearTimeout(zoomHudTimer);
    zoomHudTimer = setTimeout(() => {
        hud.classList.remove('show');
    }, 1100);
}

function applyHorizontalFitZoomToImage(img, cachedAvailW, cachedAvailH) {
    if (!img) return;
    const page = img.closest('.webtoon-page');
    const isStripped = page && page.dataset.isStripped === '1';
    const nw = parseInt((isStripped ? page.dataset.origWidth : img.dataset.origWidth) || '0', 10) || img.naturalWidth;
    const nh = parseInt((isStripped ? page.dataset.origHeight : img.dataset.origHeight) || '0', 10) || img.naturalHeight;
    const isHorizOrTwo = (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) && !isCompareMode;
    if (!body.classList.contains('view-mode-original') && isHorizOrTwo && currentFitZoomPercent !== 100 && nw > 0 && nh > 0) {
        let availW = cachedAvailW;
        let availH = cachedAvailH;
        if (!availW || !availH) {
            availW = page ? page.clientWidth : window.innerWidth;
            availH = page ? page.clientHeight : window.innerHeight;
        } else if (body.classList.contains('two-page-mode')) {
            if (page && page.dataset.spreadPos !== 'single') {
                availW = availW / 2;
            }
        }
        if (availW > 0 && availH > 0) {
            const fitRatio = Math.min(availW / nw, availH / nh);
            let targetWidth = Math.max(1, Math.round(nw * fitRatio * (currentFitZoomPercent / 100)));
            if (!body.classList.contains('zoom-free')) {
                targetWidth = Math.min(targetWidth, Math.max(1, Math.floor(availW)));
            }
            img.style.setProperty('width', `${targetWidth}px`, 'important');
            return;
        }
    }
    if (!body.classList.contains('view-mode-original') && img.style.width) {
        img.style.removeProperty('width');
    }
}

function getVisibleViewerImages() {
    const imgs = [];
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;
    document.querySelectorAll('.webtoon-page').forEach(page => {
        if (page.style.display === 'none') return;
        const r = page.getBoundingClientRect();
        if (r.right >= -100 && r.left <= vpW + 100 && r.bottom >= -100 && r.top <= vpH + 100) {
            page.querySelectorAll('.viewer-image').forEach(img => imgs.push(img));
        }
    });
    return imgs;
}

function scheduleSyncAllZoomedImages() {
    if (zoomSyncAllTimer) clearTimeout(zoomSyncAllTimer);
    zoomSyncAllTimer = setTimeout(() => {
        zoomSyncAllTimer = null;
        if (body.classList.contains('view-mode-original')) {
            document.querySelectorAll('.viewer-image').forEach(applyOriginalZoomToImage);
        } else {
            syncFitZoomState(currentFitZoomPercent, false);
        }
    }, 150);
}

function syncFitZoomState(percent, activeOnly = false) {
    document.documentElement.style.setProperty('--container-width', `${Math.round(690 * (percent / 100))}px`);
    body.classList.toggle('horizontal-fit-zoomed', percent !== 100);
    const isHorizOrTwo = (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) && !isCompareMode;
    if (!isHorizOrTwo) {
        document.querySelectorAll('.viewer-image[style*="width"]').forEach(img => img.style.removeProperty('width'));
        return;
    }
    const availW = container ? container.clientWidth : window.innerWidth;
    const availH = container ? container.clientHeight : window.innerHeight;
    const targets = activeOnly ? getVisibleViewerImages() : document.querySelectorAll('.viewer-image');
    targets.forEach(img => applyHorizontalFitZoomToImage(img, availW, availH));
    if (activeOnly) scheduleSyncAllZoomedImages();
}

function applyOriginalZoomToImage(img) {
    if (!img) return;
    const nw = parseInt(img.dataset.origWidth || '0', 10) || img.naturalWidth;
    if (body.classList.contains('view-mode-original') && nw > 0) {
        const targetWidth = Math.max(1, Math.round(nw * (currentOriginalZoomPercent / 100)));
        img.style.setProperty('width', `${targetWidth}px`, 'important');
    } else if (!body.classList.contains('horizontal-fit-zoomed')) {
        img.style.removeProperty('width');
    }
}

function captureHorizontalScrollRatios() {
    if (isCompareMode) {
        const leftMax = container ? Math.max(0, container.scrollWidth - container.clientWidth) : 0;
        const rightMax = containerRight ? Math.max(0, containerRight.scrollWidth - containerRight.clientWidth) : 0;
        return {
            mode: 'compare',
            leftRatio: leftMax > 0 ? container.scrollLeft / leftMax : 0.5,
            rightRatio: rightMax > 0 ? containerRight.scrollLeft / rightMax : 0.5
        };
    }
    const scroller = document.scrollingElement || document.documentElement;
    const maxX = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const curX = scroller.scrollLeft || 0;
    return {
        mode: 'single',
        ratio: maxX > 0 ? curX / maxX : 0.5
    };
}

function restoreHorizontalScrollRatios(state) {
    if (!state) return;
    if (state.mode === 'compare') {
        if (container) {
            const leftMax = Math.max(0, container.scrollWidth - container.clientWidth);
            container.scrollLeft = leftMax * state.leftRatio;
        }
        if (containerRight) {
            const rightMax = Math.max(0, containerRight.scrollWidth - containerRight.clientWidth);
            containerRight.scrollLeft = rightMax * state.rightRatio;
        }
    } else {
        const scroller = document.scrollingElement || document.documentElement;
        const maxX = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
        scroller.scrollLeft = maxX * state.ratio;
    }
}

function findZoomTargetImage(clientX, clientY) {
    const hit = document.elementFromPoint(clientX, clientY);
    if (hit) {
        const direct = hit.closest ? hit.closest('.viewer-image') : null;
        if (direct && direct.offsetWidth > 0) return direct;
        const page = hit.closest ? hit.closest('.webtoon-page') : null;
        const pageImg = page ? page.querySelector('.viewer-image') : null;
        if (pageImg && pageImg.offsetWidth > 0) return pageImg;
    }
    let bestImg = null;
    let bestDist = Infinity;
    document.querySelectorAll('.viewer-image').forEach(img => {
        const r = img.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const dist = clientY < r.top ? r.top - clientY : (clientY > r.bottom ? clientY - r.bottom : 0);
        if (dist < bestDist) {
            bestDist = dist;
            bestImg = img;
        }
    });
    return bestImg;
}

function applyWheelZoom(nextPercent, showHud = true, clientX = null, clientY = null) {
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(nextPercent)));
    const isOriginal = body.classList.contains('view-mode-original');
    const oldZoom = isOriginal ? currentOriginalZoomPercent : currentFitZoomPercent;
    const hasCursor = typeof clientX === 'number' && typeof clientY === 'number';
    const savedAnchor = hasCursor ? null : getGlobalScrollAnchor();
    const savedHScroll = hasCursor ? null : captureHorizontalScrollRatios();

    let cursorImg = null;
    let cursorRelX = 0.5;
    let cursorRelY = 0.5;
    if (hasCursor && !(isTwoPageMode && !isCompareMode)) {
        cursorImg = findZoomTargetImage(clientX, clientY);
        if (cursorImg) {
            const r = cursorImg.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
                cursorRelX = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
                cursorRelY = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
            }
        }
    }

    if (isOriginal) {
        currentOriginalZoomPercent = clamped;
        body.classList.toggle('zoom-original-scaled', clamped !== 100);
        const targets = hasCursor ? getVisibleViewerImages() : document.querySelectorAll('.viewer-image');
        targets.forEach(applyOriginalZoomToImage);
        if (hasCursor) scheduleSyncAllZoomedImages();
    } else {
        currentFitZoomPercent = clamped;
        body.classList.add('zoom-free');
        syncFitZoomState(clamped, hasCursor);

        const widthVal = document.getElementById('width-value');
        if (widthVal) widthVal.textContent = `${clamped}%`;
        const widthSlider = document.getElementById('width-slider');
        if (widthSlider) widthSlider.value = String(Math.max(60, Math.min(140, clamped)));
    }

    body.offsetHeight;

    if (hasCursor && isTwoPageMode && !isCompareMode && container) {
        if (clamped <= 100) {
            resetTwoPagePan();
        } else if (oldZoom > 0) {
            const rect = container.getBoundingClientRect();
            const dx = clientX - (rect.left + rect.width / 2);
            const dy = clientY - (rect.top + rect.height / 2);
            const ratio = clamped / oldZoom;
            twoPagePanX = dx - (dx - twoPagePanX) * ratio;
            twoPagePanY = dy - (dy - twoPagePanY) * ratio;
            applyTwoPagePanTransform();
        }
    } else if (hasCursor && cursorImg) {
        const nr = cursorImg.getBoundingClientRect();
        const deltaX = (nr.left + cursorRelX * nr.width) - clientX;
        const deltaY = (nr.top + cursorRelY * nr.height) - clientY;
        if (isHorizontalMode && !isCompareMode) {
            const page = cursorImg.closest('.webtoon-page');
            if (page) {
                page.scrollLeft += deltaX;
                page.scrollTop += deltaY;
            }
        } else if (isCompareMode) {
            const rightPane = containerRight && containerRight.contains(cursorImg) ? containerRight : container;
            if (rightPane) {
                rightPane.scrollLeft += deltaX;
                rightPane.scrollTop += deltaY;
            }
        } else {
            const scroller = document.scrollingElement || document.documentElement;
            scroller.scrollLeft += deltaX;
            scroller.scrollTop += deltaY;
        }
        syncTwoPagePanState();
    } else {
        restoreGlobalScrollAnchor(savedAnchor);
        restoreHorizontalScrollRatios(savedHScroll);
        syncTwoPagePanState();
    }

    if (zoomMinimapTimer) clearTimeout(zoomMinimapTimer);
    zoomMinimapTimer = setTimeout(() => {
        zoomMinimapTimer = null;
        updateMinimapViewportIndicator();
    }, 100);

    if (showHud) {
        showZoomHud(clamped, isOriginal ? '원본 크기' : '화면 크기');
    }
}

function scheduleWheelZoom(delta, clientX, clientY) {
    pendingWheelZoomDelta += delta;
    pendingWheelZoomX = clientX;
    pendingWheelZoomY = clientY;
    if (wheelZoomRaf) return;
    wheelZoomRaf = requestAnimationFrame(() => {
        wheelZoomRaf = 0;
        const d = pendingWheelZoomDelta;
        const cx = pendingWheelZoomX;
        const cy = pendingWheelZoomY;
        if (d === 0) return;
        const step = d > 0 ? Math.min(d, ZOOM_STEP) : Math.max(d, -ZOOM_STEP);
        pendingWheelZoomDelta = d - step;
        const basePercent = body.classList.contains('view-mode-original')
            ? currentOriginalZoomPercent
            : currentFitZoomPercent;
        applyWheelZoom(basePercent + step, true, cx, cy);
        if (pendingWheelZoomDelta !== 0) {
            scheduleWheelZoom(0, cx, cy);
        }
    });
}

function resetZoomToDefault() {
    if (!body.classList.contains('has-images')) return;
    const savedAnchor = getGlobalScrollAnchor();
    const savedHScroll = captureHorizontalScrollRatios();
    const isOriginal = body.classList.contains('view-mode-original');

    if (isOriginal) {
        currentOriginalZoomPercent = 100;
        body.classList.remove('zoom-original-scaled');
        document.querySelectorAll('.viewer-image').forEach(applyOriginalZoomToImage);
    } else {
        body.classList.remove('zoom-free');
        currentFitZoomPercent = 100;
        syncFitZoomState(100);
        const widthVal = document.getElementById('width-value');
        if (widthVal) widthVal.textContent = '100%';
        const widthSlider = document.getElementById('width-slider');
        if (widthSlider) widthSlider.value = '100';
    }

    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    restoreHorizontalScrollRatios(savedHScroll);
    resetTwoPagePan();
    updateMinimapViewportIndicator();
    showZoomHud(100, isOriginal ? '원본 크기' : '화면 크기');
}

function resetZoomForHorizontalPageChange() {
    if (!isResetZoomOnPageChange) return;
    if (!(isHorizontalMode || isTwoPageMode) || isCompareMode) return;
    if (!body.classList.contains('has-images')) return;

    const zoomed = isZoomedState();
    const isOriginal = body.classList.contains('view-mode-original');

    if (zoomed) {
        if (isOriginal) {
            currentOriginalZoomPercent = 100;
            body.classList.remove('zoom-original-scaled');
            document.querySelectorAll('.viewer-image').forEach(applyOriginalZoomToImage);
        } else {
            body.classList.remove('zoom-free');
            currentFitZoomPercent = 100;
            syncFitZoomState(100);
            const widthVal = document.getElementById('width-value');
            if (widthVal) widthVal.textContent = '100%';
            const widthSlider = document.getElementById('width-slider');
            if (widthSlider) widthSlider.value = '100';
        }
    }

    document.querySelectorAll('#viewer-container .webtoon-page').forEach(page => {
        if (page.scrollTop) page.scrollTop = 0;
        if (page.scrollLeft) page.scrollLeft = 0;
    });
    resetTwoPagePan();
    updateMinimapViewportIndicator();
}

function isZoomedState() {
    if (body.classList.contains('view-mode-original')) {
        return currentOriginalZoomPercent !== 100;
    }
    return body.classList.contains('zoom-free') || currentFitZoomPercent !== 100;
}

window.addEventListener('dblclick', (e) => {
    if (!body.classList.contains('has-images')) return;
    if (!isZoomedState()) return;
    if (isSelecting || isPolyActive) return;
    if (e.target && e.target.closest && e.target.closest('#settings-panel, #detail-settings-panel, #menu-btn, #nav-sidebar, #context-menu, #info-modal, #update-modal-backdrop, #resume-modal, #launch-choice-modal, .poly-handle, button, input, select, a')) {
        return;
    }
    e.preventDefault();
    resetZoomToDefault();
});

// ============================================================
//  두쪽 보기 (출판물) 스프레드 & 패닝
// ============================================================
function computeTwoPageSpreads(totalPages) {
    const spreads = [];
    if (totalPages <= 0) return spreads;
    let idx = 0;
    if (isTwoPageCover && idx < totalPages) {
        spreads.push([0]);
        idx = 1;
    }
    while (idx < totalPages) {
        if (idx + 1 < totalPages) {
            spreads.push([idx, idx + 1]);
            idx += 2;
        } else {
            spreads.push([idx]);
            idx += 1;
        }
    }
    return spreads;
}

function applyTwoPageSpreadLayout() {
    if (!container) return;
    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
    pages.forEach(p => {
        p.style.order = '';
        p.removeAttribute('data-spread-pos');
        p.removeAttribute('data-spread-index');
    });
    if (!isTwoPageMode || isCompareMode || pages.length === 0) return;

    const spreads = computeTwoPageSpreads(pages.length);
    spreads.forEach((pair, sIdx) => {
        if (pair.length === 1) {
            const p = pages[pair[0]];
            p.style.order = String(sIdx * 2);
            p.dataset.spreadPos = 'single';
            p.dataset.spreadIndex = String(sIdx);
        } else {
            const leftIdx = isTwoPageRtl ? pair[1] : pair[0];
            const rightIdx = isTwoPageRtl ? pair[0] : pair[1];
            const leftPage = pages[leftIdx];
            const rightPage = pages[rightIdx];
            leftPage.style.order = String(sIdx * 2);
            leftPage.dataset.spreadPos = 'left';
            leftPage.dataset.spreadIndex = String(sIdx);
            rightPage.style.order = String(sIdx * 2 + 1);
            rightPage.dataset.spreadPos = 'right';
            rightPage.dataset.spreadIndex = String(sIdx);
        }
    });
}

function updateTwoPageOptionsUI() {
    const twoPageRowEl = document.getElementById('two-page-mode-row');
    const toggleTwoPageEl = document.getElementById('toggle-two-page');
    const twoPageOptionsEl = document.getElementById('two-page-options');
    const btnLtr = document.getElementById('btn-two-page-ltr');
    const btnRtl = document.getElementById('btn-two-page-rtl');
    const toggleCoverEl = document.getElementById('toggle-two-page-cover');
    if (twoPageRowEl) twoPageRowEl.style.setProperty('display', (isHorizontalMode || isTwoPageMode) ? 'flex' : 'none', 'important');
    if (toggleTwoPageEl) toggleTwoPageEl.checked = isTwoPageMode;
    if (twoPageOptionsEl) twoPageOptionsEl.classList.toggle('show', isTwoPageMode);
    if (btnLtr) btnLtr.classList.toggle('active', !isTwoPageRtl);
    if (btnRtl) btnRtl.classList.toggle('active', isTwoPageRtl);
    if (toggleCoverEl) toggleCoverEl.checked = isTwoPageCover;
}

function isTwoPagePanActive() {
    if (!isTwoPageMode || isCompareMode || !body.classList.contains('has-images')) return false;
    const zoomPercent = body.classList.contains('view-mode-original')
        ? currentOriginalZoomPercent
        : currentFitZoomPercent;
    return zoomPercent > 100;
}

function getActiveTwoPageSpreadIndices() {
    if (!container || container.clientWidth <= 0) return [];
    const pages = container.querySelectorAll('.webtoon-page');
    const spreads = computeTwoPageSpreads(pages.length);
    const spreadIdx = Math.max(0, Math.min(spreads.length - 1, Math.round(container.scrollLeft / container.clientWidth)));
    return spreads[spreadIdx] || [];
}

function applyTwoPagePanTransform() {
    if (!container) return;
    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
    const active = isTwoPagePanActive();
    body.classList.toggle('two-page-pan-active', active);

    if (!active) {
        pages.forEach(p => {
            p.classList.remove('spread-pan-visible');
            const img = p.querySelector('.viewer-image');
            if (img) img.style.removeProperty('transform');
        });
        return;
    }

    const activePair = getActiveTwoPageSpreadIndices();
    const containerW = container.clientWidth;
    const containerH = container.clientHeight;
    let minPanX = 0, maxPanX = 0, maxPanY = 0;

    if (activePair.length === 1) {
        const img = pages[activePair[0]] ? pages[activePair[0]].querySelector('.viewer-image') : null;
        if (img) {
            const w = img.getBoundingClientRect().width;
            const h = img.getBoundingClientRect().height;
            maxPanX = Math.max(0, (w - containerW) / 2);
            minPanX = -maxPanX;
            maxPanY = Math.max(0, (h - containerH) / 2);
        }
    } else if (activePair.length === 2) {
        let leftPage = pages[activePair[0]];
        let rightPage = pages[activePair[1]];
        if (leftPage && leftPage.dataset.spreadPos === 'right') {
            [leftPage, rightPage] = [rightPage, leftPage];
        }
        const leftImg = leftPage ? leftPage.querySelector('.viewer-image') : null;
        const rightImg = rightPage ? rightPage.querySelector('.viewer-image') : null;
        const leftW = leftImg ? leftImg.getBoundingClientRect().width : 0;
        const rightW = rightImg ? rightImg.getBoundingClientRect().width : 0;
        const leftH = leftImg ? leftImg.getBoundingClientRect().height : 0;
        const rightH = rightImg ? rightImg.getBoundingClientRect().height : 0;
        maxPanX = Math.max(0, leftW - containerW / 2);
        minPanX = -Math.max(0, rightW - containerW / 2);
        maxPanY = Math.max(0, (Math.max(leftH, rightH) - containerH) / 2);
    }

    twoPagePanX = Math.max(minPanX, Math.min(maxPanX, twoPagePanX));
    twoPagePanY = Math.max(-maxPanY, Math.min(maxPanY, twoPagePanY));

    pages.forEach((p, idx) => {
        const isVis = activePair.includes(idx);
        p.classList.toggle('spread-pan-visible', isVis);
        if (isVis) {
            if (p.scrollTop !== 0) p.scrollTop = 0;
            if (p.scrollLeft !== 0) p.scrollLeft = 0;
        }
        const img = p.querySelector('.viewer-image');
        if (!img) return;
        if (isVis) {
            img.style.setProperty('transform', `translate(${twoPagePanX}px, ${twoPagePanY}px)`, 'important');
        } else {
            img.style.removeProperty('transform');
        }
    });
}

function syncTwoPagePanState() {
    if (!isTwoPagePanActive()) {
        twoPagePanX = 0;
        twoPagePanY = 0;
    }
    applyTwoPagePanTransform();
}

function resetTwoPagePan() {
    twoPagePanX = 0;
    twoPagePanY = 0;
    applyTwoPagePanTransform();
}

function getCurrentPageIndex() {
    if (!container) return 0;
    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return 0;
    if (isTwoPageMode && !isCompareMode && container.clientWidth > 0) {
        const spreads = computeTwoPageSpreads(pages.length);
        const spreadIdx = Math.max(0, Math.min(spreads.length - 1, Math.round(container.scrollLeft / container.clientWidth)));
        return (spreads[spreadIdx] && spreads[spreadIdx][0]) || 0;
    }
    if (isHorizontalMode && !isCompareMode && container.clientWidth > 0) {
        return Math.max(0, Math.min(pages.length - 1, Math.round(container.scrollLeft / container.clientWidth)));
    }
    if (isMinimapEnabled && currentActiveThumb && currentActiveThumb.id && currentActiveThumb.id.startsWith('thumb-')) {
        const idx = parseInt(currentActiveThumb.id.replace('thumb-', ''), 10);
        if (!Number.isNaN(idx)) return Math.max(0, Math.min(pages.length - 1, idx));
    }
    const anchor = calculateRealTimeAnchor();
    return anchor ? anchor.index : 0;
}

function scrollToPageIndex(pageIdx) {
    if (!container) return;
    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return;
    const targetIdx = Math.max(0, Math.min(pages.length - 1, pageIdx || 0));

    if (isTwoPageMode && !isCompareMode && container.clientWidth > 0) {
        const spreads = computeTwoPageSpreads(pages.length);
        const sIdx = Math.max(0, spreads.findIndex(pair => pair.includes(targetIdx)));
        container.scrollLeft = sIdx * container.clientWidth;
        setHorizAnchorIdx(sIdx);
        return;
    }
    if (isHorizontalMode && !isCompareMode && container.clientWidth > 0) {
        container.scrollLeft = targetIdx * container.clientWidth;
        setHorizAnchorIdx(targetIdx);
        return;
    }
    const page = pages[targetIdx];
    if (!page) return;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (page.style.display === 'none' && page.dataset.stitchOffsetY !== undefined) {
        let prevVisible = page.previousElementSibling;
        while (prevVisible && prevVisible.style.display === 'none') {
            prevVisible = prevVisible.previousElementSibling;
        }
        const host = prevVisible || page;
        const hostRect = host.getBoundingClientRect();
        const hostTop = hostRect.top + scrollY;
        const totalChunkH = parseFloat(page.dataset.stitchChunkHeight) || hostRect.height;
        const offsetY = parseFloat(page.dataset.stitchOffsetY) || 0;
        const scale = totalChunkH > 0 ? (hostRect.height / totalChunkH) : 1;
        window.scrollTo(0, Math.max(0, hostTop + offsetY * scale));
    } else {
        const pageTop = page.getBoundingClientRect().top + scrollY;
        window.scrollTo(0, Math.max(0, pageTop));
    }
    _vertAnchor = getGlobalScrollAnchor();
    _lastViewportW = window.innerWidth;
    _lastViewportH = window.innerHeight;
}

let _lastEdgeToastAt = 0;
function stepHorizontalPage(dir) {
    if (!container || container.clientWidth <= 0) return;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    if (dir > 0 && container.scrollLeft >= maxScrollLeft - 2) {
        const now = Date.now();
        if (now - _lastEdgeToastAt > 800) {
            _lastEdgeToastAt = now;
            showToast("마지막 페이지입니다.", "info");
        }
        return;
    }
    if (dir < 0 && container.scrollLeft <= 2) {
        return;
    }
    const curSlot = Math.round(container.scrollLeft / container.clientWidth);
    const maxSlot = Math.max(0, Math.round(maxScrollLeft / container.clientWidth));
    const targetSlot = Math.max(0, Math.min(maxSlot, curSlot + dir));
    resetZoomForHorizontalPageChange();
    container.scrollTo({ left: targetSlot * container.clientWidth, behavior: 'instant' });
}

// ============================================================
//  마우스 휠 클릭(중간 버튼) 드래그 핸드툴 이동
// ============================================================
let isHandPanning = false;
let handPanTargetPane = null;
let handPanSpreadPages = [];
let handPanSpreadStartTops = [];
let handPanStartX = 0;
let handPanStartY = 0;
let handPanStartScrollX = 0;
let handPanStartScrollY = 0;
let twoPagePanStartX = 0;
let twoPagePanStartY = 0;

window.addEventListener('keyup', (e) => {
    if (e.key === 'Alt' && altWheelZoomed) {
        e.preventDefault();
        e.stopPropagation();
        altWheelZoomed = false;
    }
}, true);

function stopHandPanning() {
    if (!isHandPanning) return;
    isHandPanning = false;
    handPanTargetPane = null;
    handPanSpreadPages = [];
    handPanSpreadStartTops = [];
    body.classList.remove('hand-panning');
}

window.addEventListener('mousedown', (e) => {
    if (e.button !== 1) return;
    if (!body.classList.contains('has-images')) return;
    if (isSelecting || isPolyActive) return;
    if (e.target && e.target.closest && e.target.closest('#settings-panel, #detail-settings-panel, #nav-sidebar, #context-menu, #info-modal, #update-modal-backdrop, #resume-modal')) {
        return;
    }

    e.preventDefault();
    e.stopPropagation();
    scrollVelocityX = 0;
    scrollVelocityY = 0;

    isHandPanning = true;
    handPanStartX = e.clientX;
    handPanStartY = e.clientY;

    if (isCompareMode) {
        const rightEl = containerRight && (containerRight === e.target || containerRight.contains(e.target));
        handPanTargetPane = rightEl ? containerRight : container;
        handPanSpreadPages = [];
        handPanSpreadStartTops = [];
        handPanStartScrollX = handPanTargetPane ? handPanTargetPane.scrollLeft : 0;
        handPanStartScrollY = handPanTargetPane ? handPanTargetPane.scrollTop : 0;
    } else if (isTwoPagePanActive()) {
        handPanTargetPane = null;
        handPanSpreadPages = [];
        handPanSpreadStartTops = [];
        twoPagePanStartX = twoPagePanX;
        twoPagePanStartY = twoPagePanY;
    } else if ((isHorizontalMode || isTwoPageMode) && container) {
        const hoveredPage = e.target && e.target.closest ? e.target.closest('.webtoon-page') : null;
        handPanTargetPane = hoveredPage;
        handPanStartScrollX = hoveredPage ? hoveredPage.scrollLeft : 0;
        if (isTwoPageMode && container.clientWidth > 0) {
            const pages = Array.from(container.querySelectorAll('.webtoon-page'));
            const spreads = computeTwoPageSpreads(pages.length);
            const spreadIdx = Math.max(0, Math.min(spreads.length - 1, Math.round(container.scrollLeft / container.clientWidth)));
            const activePair = spreads[spreadIdx] || [];
            handPanSpreadPages = activePair.map(idx => pages[idx]).filter(Boolean);
        } else {
            handPanSpreadPages = hoveredPage ? [hoveredPage] : [];
        }
        handPanSpreadStartTops = handPanSpreadPages.map(p => p.scrollTop);
    } else {
        handPanTargetPane = null;
        handPanSpreadPages = [];
        handPanSpreadStartTops = [];
        const scroller = document.scrollingElement || document.documentElement;
        handPanStartScrollX = scroller.scrollLeft || 0;
        handPanStartScrollY = scroller.scrollTop || 0;
    }

    body.classList.add('hand-panning');
}, true);

window.addEventListener('mousemove', (e) => {
    if (!isHandPanning) return;
    if ((e.buttons & 4) === 0) {
        stopHandPanning();
        return;
    }

    const dx = e.clientX - handPanStartX;
    const dy = e.clientY - handPanStartY;

    if (isCompareMode && handPanTargetPane) {
        handPanTargetPane.scrollLeft = handPanStartScrollX - dx;
        handPanTargetPane.scrollTop = handPanStartScrollY - dy;
    } else if (isTwoPagePanActive()) {
        twoPagePanX = twoPagePanStartX + dx;
        twoPagePanY = twoPagePanStartY + dy;
        applyTwoPagePanTransform();
    } else if ((isHorizontalMode || isTwoPageMode) && !isCompareMode) {
        if (handPanTargetPane) {
            handPanTargetPane.scrollLeft = handPanStartScrollX - dx;
        }
        handPanSpreadPages.forEach((p, i) => {
            p.scrollTop = handPanSpreadStartTops[i] - dy;
        });
    } else {
        const scroller = document.scrollingElement || document.documentElement;
        scroller.scrollLeft = handPanStartScrollX - dx;
        scroller.scrollTop = handPanStartScrollY - dy;
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 1 || isHandPanning) {
        stopHandPanning();
    }
});

window.addEventListener('auxclick', (e) => {
    if (e.button === 1 && body.classList.contains('has-images')) {
        e.preventDefault();
    }
});

window.addEventListener('blur', stopHandPanning);

let _resizeTimer = null;
let _horizAnchorIdx = 0;
let _horizLastWidth = 0;
let _horizResizing = false;
let _horizResizeLockedIdx = null;
let _vertAnchor = null;
let _vertAnchorRaf = 0;
let _lastViewportW = window.innerWidth;
let _lastViewportH = window.innerHeight;
let _vertResizing = false;
let _vertResizeLockedAnchor = null;

function resetVertAnchor() {
    _vertAnchor = null;
    _lastViewportW = window.innerWidth;
    _lastViewportH = window.innerHeight;
}

function scheduleVertAnchorSync() {
    if (_vertResizing || isHorizPagingActive() || !body.classList.contains('has-images')) return;
    if (window.innerWidth !== _lastViewportW || window.innerHeight !== _lastViewportH) return;
    if (_vertAnchorRaf) return;
    _vertAnchorRaf = requestAnimationFrame(() => {
        _vertAnchorRaf = 0;
        if (_vertResizing || isHorizPagingActive() || !body.classList.contains('has-images')) return;
        if (window.innerWidth !== _lastViewportW || window.innerHeight !== _lastViewportH) return;
        _vertAnchor = getGlobalScrollAnchor();
    });
}

window.addEventListener('scroll', scheduleVertAnchorSync, { passive: true });

function isHorizPagingActive() {
    return (isHorizontalMode || isTwoPageMode) && !isCompareMode && body.classList.contains('has-images') && container && container.clientWidth > 0;
}

function getHorizMaxSnapIdx() {
    if (!container) return 0;
    const pages = container.querySelectorAll('.webtoon-page');
    if (pages.length === 0) return 0;
    if (isTwoPageMode) {
        return Math.max(0, computeTwoPageSpreads(pages.length).length - 1);
    }
    return Math.max(0, pages.length - 1);
}

function setHorizAnchorIdx(snapIdx) {
    _horizAnchorIdx = Math.max(0, Math.min(getHorizMaxSnapIdx(), snapIdx || 0));
    if (container && container.clientWidth > 0) {
        _horizLastWidth = container.clientWidth;
    }
}

function syncHorizAnchorFromScroll() {
    if (_horizResizing || !isHorizPagingActive()) return;
    const w = container.clientWidth;
    // Ignore scroll events triggered by a width change before the resize handler locks the page
    if (_horizLastWidth > 0 && _horizLastWidth !== w) return;
    _horizLastWidth = w;
    _horizAnchorIdx = Math.max(0, Math.min(getHorizMaxSnapIdx(), Math.round(container.scrollLeft / w)));
}

window.addEventListener('resize', () => {
    if (isHorizPagingActive()) {
        if (!_horizResizing) {
            _horizResizing = true;
            if (_horizLastWidth === 0) {
                _horizAnchorIdx = Math.round(container.scrollLeft / container.clientWidth);
            }
            _horizResizeLockedIdx = Math.max(0, Math.min(getHorizMaxSnapIdx(), _horizAnchorIdx));
            container.style.scrollSnapType = 'none';
        }
        const curW = container.clientWidth;
        _horizLastWidth = curW;
        container.scrollLeft = _horizResizeLockedIdx * curW;
        if (!body.classList.contains('view-mode-original') && currentFitZoomPercent !== 100) {
            syncFitZoomState(currentFitZoomPercent, true);
            syncTwoPagePanState();
        }

        clearTimeout(_resizeTimer);
        _resizeTimer = setTimeout(() => {
            if (isHorizPagingActive() && _horizResizeLockedIdx !== null) {
                const settledW = container.clientWidth;
                _horizLastWidth = settledW;
                _horizAnchorIdx = _horizResizeLockedIdx;
                container.scrollLeft = _horizResizeLockedIdx * settledW;
                if (!body.classList.contains('view-mode-original')) {
                    syncFitZoomState(currentFitZoomPercent, false);
                    syncTwoPagePanState();
                }
                if (typeof queueMinimapUpdate === 'function') queueMinimapUpdate();
            }
            if (container) container.style.scrollSnapType = '';
            requestAnimationFrame(() => {
                _horizResizing = false;
                _horizResizeLockedIdx = null;
            });
        }, 120);
        return;
    }

    if (!body.classList.contains('has-images')) {
        _lastViewportW = window.innerWidth;
        _lastViewportH = window.innerHeight;
        return;
    }

    const expectedMode = isCompareMode ? 'compare' : 'single';
    if (!_vertResizing) {
        _vertResizing = true;
        _vertResizeLockedAnchor = (_vertAnchor && _vertAnchor.mode === expectedMode)
            ? _vertAnchor
            : getGlobalScrollAnchor();
    }
    _lastViewportW = window.innerWidth;
    _lastViewportH = window.innerHeight;
    restoreGlobalScrollAnchor(_vertResizeLockedAnchor);

    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => {
        if (_vertResizeLockedAnchor && !isHorizPagingActive() && body.classList.contains('has-images')) {
            _lastViewportW = window.innerWidth;
            _lastViewportH = window.innerHeight;
            restoreGlobalScrollAnchor(_vertResizeLockedAnchor);
            _vertAnchor = _vertResizeLockedAnchor;
            if (typeof queueMinimapUpdate === 'function') queueMinimapUpdate();
        }
        requestAnimationFrame(() => {
            _vertResizing = false;
            _vertResizeLockedAnchor = null;
        });
    }, 120);
});

// ============================================================
//  스크롤 가속 엔진 & 전역 키보드/휠 내비게이션
// ============================================================
let lastActiveComparePane = null;

function updateScroll() {
    if (isAccelEnabled) {
        if (Math.abs(scrollVelocityY) > 0.1) {
            if (isCompareMode) {
                const targetPane = lastActiveComparePane || container;
                if (targetPane) targetPane.scrollTop += scrollVelocityY;
            } else {
                window.scrollBy(0, scrollVelocityY);
            }
            scrollVelocityY *= friction;
        } else {
            scrollVelocityY = 0;
        }

        if (Math.abs(scrollVelocityX) > 0.1) {
            if (isCompareMode) {
                const targetPane = lastActiveComparePane || container;
                if (targetPane) targetPane.scrollLeft += scrollVelocityX;
            } else {
                window.scrollBy(scrollVelocityX, 0);
            }
            scrollVelocityX *= friction;
        } else {
            scrollVelocityX = 0;
        }
    }
    requestAnimationFrame(updateScroll);
}

window.addEventListener('wheel', (e) => {
    if (e.altKey) {
        e.preventDefault();
        altWheelZoomed = true;
        if (isSelecting || isPolyActive) return;
        if (!body.classList.contains('has-images') || e.deltaY === 0) return;
        const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
        scheduleWheelZoom(delta, e.clientX, e.clientY);
        return;
    }

    const sidebar = document.getElementById('nav-sidebar');
    if (sidebar) {
        const rect = sidebar.getBoundingClientRect();
        const isBottomMinimap = isBottomMinimapMode();
        const isMinimapVisible = isBottomMinimap
            ? rect.top < window.innerHeight
            : rect.left < window.innerWidth;
        if (isMinimapVisible) {
            const isOverSidebar = (
                e.clientX >= rect.left &&
                e.clientX <= rect.right &&
                e.clientY >= rect.top &&
                e.clientY <= rect.bottom
            );
            isHoveringSidebar = isOverSidebar;
            if (isOverSidebar) {
                e.preventDefault();
                if (isBottomMinimap) {
                    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                    sidebar.scrollLeft += delta;
                } else {
                    sidebar.scrollTop += e.deltaY;
                }
                return;
            }
        } else {
            isHoveringSidebar = false;
        }
    }

    const detailPanel = document.getElementById('detail-settings-panel');
    if (detailPanel && detailPanel.classList.contains('open')) {
        const dRect = detailPanel.getBoundingClientRect();
        if (
            e.clientX >= dRect.left &&
            e.clientX <= dRect.right &&
            e.clientY >= dRect.top &&
            e.clientY <= dRect.bottom
        ) {
            return;
        }
    }

    if (settingsPanel && settingsPanel.classList.contains('show')) {
        const panelRect = settingsPanel.getBoundingClientRect();
        if (
            e.clientX >= panelRect.left &&
            e.clientX <= panelRect.right &&
            e.clientY >= panelRect.top &&
            e.clientY <= panelRect.bottom
        ) {
            e.preventDefault();
            syncSettingsScrollHeight();
            if (settingsScrollBody) {
                settingsScrollBody.scrollTop += e.deltaY;
            }
            return;
        }
    }

    if (isCompareMode) {
        e.preventDefault();
        const activePane = (e.clientX > window.innerWidth / 2) ? containerRight : container;
        lastActiveComparePane = activePane;

        if (isStepScrollEnabled) {
            const direction = e.deltaY > 0 ? 1 : -1;
            activePane.scrollTop += direction * stepAmount;
            return;
        }

        if (isAccelEnabled) {
            if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
                scrollVelocityX += (e.deltaX || e.deltaY) * accelFactor;
            } else {
                scrollVelocityY += e.deltaY * accelFactor;
            }
            return;
        }

        activePane.scrollTop += e.deltaY;
        return;
    }

    if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && body.classList.contains('has-images') && !isSelecting && container) {
        const zoomPercent = body.classList.contains('view-mode-original')
            ? currentOriginalZoomPercent
            : currentFitZoomPercent;
        if (zoomPercent > 100) {
            if (isTwoPagePanActive()) {
                e.preventDefault();
                twoPagePanX -= e.deltaX;
                twoPagePanY -= e.deltaY;
                applyTwoPagePanTransform();
            }
            return;
        }
        e.preventDefault();
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (Math.abs(delta) < 2) return;
        const now = Date.now();
        if (now < _horizontalWheelLockUntil) return;
        _horizontalWheelLockUntil = now + 180;
        const dir = delta > 0 ? 1 : -1;
        stepHorizontalPage(dir);
        return;
    }

    if (isStepScrollEnabled) {
        e.preventDefault();
        const direction = e.deltaY > 0 ? 1 : -1;
        window.scrollBy(0, direction * stepAmount);
        return;
    }

    if (!isAccelEnabled) return;

    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        scrollVelocityX += (e.deltaX || e.deltaY) * accelFactor;
    } else {
        scrollVelocityY += e.deltaY * accelFactor;
    }
}, { passive: false });

const originalOnKeyDown = window.onkeydown;
window.onkeydown = (e) => {
    if (e.key === 'Escape' && isSelecting) {
        endCropCapture(null);
        return;
    }

    if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && body.classList.contains('has-images') && !isSelecting && !isPolyActive && container) {
        const activeTarget = document.activeElement;
        const inTextField = activeTarget && (
            activeTarget.tagName === 'TEXTAREA' ||
            activeTarget.isContentEditable ||
            (activeTarget.tagName === 'INPUT' && activeTarget.type !== 'range' && activeTarget.type !== 'checkbox')
        );
        const hasOpenModal = document.querySelector('#info-modal-backdrop.show, #update-modal-backdrop.show, #resume-modal[style*="flex"], #launch-choice-modal[style*="flex"]');
        if (!inTextField && !hasOpenModal) {
            if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
                e.preventDefault();
                stepHorizontalPage(1);
                return;
            }
            if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
                e.preventDefault();
                stepHorizontalPage(-1);
                return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                return;
            }
        }
    }

    if (e.key === 'Enter' && isSelecting && cropStep === 'adjust') {
        e.preventDefault();
        confirmCropCapture();
        return;
    }

    if (e.altKey && isSelecting && cropStep === 'adjust' && cropDocRect) {
        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -1;
        else if (e.key === 'ArrowRight') dx = 1;
        else if (e.key === 'ArrowUp') dy = -1;
        else if (e.key === 'ArrowDown') dy = 1;

        if (dx !== 0 || dy !== 0) {
            e.preventDefault();
            e.stopPropagation();
            altWheelZoomed = true;
            const bounds = getImageBounds(activeDragContainer);
            const scroll = getScrollOffset(activeDragContainer);
            const curLeft = cropDocRect.docLeft - scroll.x;
            const curTop = cropDocRect.docTop - scroll.y;
            const nextLeft = Math.max(bounds.left, Math.min(bounds.right - cropDocRect.width, curLeft + dx));
            const nextTop = Math.max(bounds.top, Math.min(bounds.bottom - cropDocRect.height, curTop + dy));
            cropDocRect.docLeft = nextLeft + scroll.x;
            cropDocRect.docTop = nextTop + scroll.y;
            updateCropAdjustUI();
            return;
        }
    }

    const activeEl = document.activeElement;
    const isTextInput = activeEl && (
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.isContentEditable ||
        (activeEl.tagName === 'INPUT' && activeEl.type !== 'range' && activeEl.type !== 'checkbox')
    );
    if (isTextInput) {
        if (originalOnKeyDown) originalOnKeyDown(e);
        return;
    }

    // 세로 보기 / 비교 보기 키보드 스크롤 이동량 적용
    if (
        (!((isHorizontalMode || isTwoPageMode) && !isCompareMode)) &&
        body.classList.contains('has-images') &&
        !isSelecting &&
        !isPolyActive &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey
    ) {
        const hasOpenModal = document.querySelector('#info-modal-backdrop.show, #update-modal-backdrop.show, #resume-modal[style*="flex"], #launch-choice-modal[style*="flex"]');
        if (!hasOpenModal) {
            let vDir = 0;
            if (e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
                vDir = 1;
            } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
                vDir = -1;
            }
            if (vDir !== 0) {
                e.preventDefault();
                scrollVelocityY = 0;
                const ratio = Math.max(10, Math.min(100, keyScrollPercent || 50)) / 100;
                if (isCompareMode) {
                    const pane = lastActiveComparePane || container;
                    if (pane) {
                        const dist = Math.round(pane.clientHeight * ratio);
                        pane.scrollTop += vDir * dist;
                    }
                } else {
                    const dist = Math.round(window.innerHeight * ratio);
                    window.scrollBy({ top: vDir * dist, behavior: 'instant' });
                }
                return;
            }
        }
    }

    if (originalOnKeyDown) originalOnKeyDown(e);

    const key = e.key.toLowerCase();

    if (key === 'm' || key === 'ㅡ' || e.code === 'KeyM') {
        const toggle = document.getElementById('toggle-minimap');
        if (toggle) {
            toggle.checked = !toggle.checked;
            toggle.dispatchEvent(new Event('change'));
            e.preventDefault();
            e.stopPropagation();
        }
    }

    if (e.altKey && (key === 'c' || key === 'ㅊ' || e.code === 'KeyC') && !isSelecting) {
        const btn = document.getElementById('btn-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    if (e.altKey && (key === 'x' || key === 'ㅌ' || e.code === 'KeyX') && !isSelecting && !isPolyActive) {
        const btn = document.getElementById('btn-crop-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    if (e.altKey && (key === 'z' || key === 'ㅋ' || e.code === 'KeyZ') && !isSelecting && !isPolyActive) {
        const btn = document.getElementById('btn-poly-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    if (e.altKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') && !isSelecting && !isPolyActive) {
        resetZoomToDefault();
        e.preventDefault();
        e.stopPropagation();
    }
};

// ============================================================
//  비교보기 (Compare Mode) 및 스크롤 동기화
// ============================================================
let isSyncingScroll = false;

function syncScroll(source, target) {
    if (!isScrollSync) return;
    if (isSyncingScroll) return;
    isSyncingScroll = true;

    const sourceMax = source.scrollHeight - source.clientHeight;
    const targetMax = target.scrollHeight - target.clientHeight;

    if (sourceMax > 0 && targetMax > 0) {
        const ratio = source.scrollTop / sourceMax;
        target.scrollTop = ratio * targetMax;
    }

    requestAnimationFrame(() => {
        isSyncingScroll = false;
    });
}

if (container) {
    container.addEventListener('scroll', () => {
        if (isCompareMode) {
            syncScroll(container, containerRight);
            queueMinimapUpdate();
            scheduleVertAnchorSync();
        } else {
            syncHorizAnchorFromScroll();
        }
    });
}

if (containerRight) {
    containerRight.addEventListener('scroll', () => {
        if (isCompareMode) {
            syncScroll(containerRight, container);
            queueMinimapUpdate();
            scheduleVertAnchorSync();
        }
    });
}

function setCompareMode(enabled) {
    if (isCompareMode === enabled) return;

    let anchor = null;
    if (isCompareMode) {
        anchor = calculateCompareAnchor('left');
    } else {
        anchor = calculateRealTimeAnchor();
    }

    isCompareMode = enabled;
    resetVertAnchor();
    body.classList.toggle('compare-mode', isCompareMode);

    if (containerRight) {
        containerRight.style.display = isCompareMode ? 'block' : 'none';
    }

    if (isCompareMode) {
        body.style.overflow = 'hidden';
    } else {
        body.style.removeProperty('overflow');
    }

    if (anchor) {
        setTimeout(() => {
            if (isCompareMode) {
                if (container) {
                    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
                    const page = pages[anchor.index];
                    if (page) {
                        const targetScrollY = page.offsetTop + (page.clientHeight * anchor.ratio) - (container.clientHeight / 2);
                        container.scrollTop = targetScrollY;
                    }
                }
                if (isScrollSync && container && containerRight) {
                    syncScroll(container, containerRight);
                }
            } else {
                const pages = document.querySelectorAll('.webtoon-page');
                const page = pages[anchor.index];
                if (page) {
                    const targetScrollY = page.offsetTop + (page.clientHeight * anchor.ratio) - (window.innerHeight / 2);
                    window.scrollTo(0, targetScrollY);
                }
            }
            if (typeof updateCtxMenuUI === 'function') updateCtxMenuUI();
            updateMinimapViewportIndicator();
        }, 0);
    } else {
        if (typeof updateCtxMenuUI === 'function') updateCtxMenuUI();
        setTimeout(updateMinimapViewportIndicator, 100);
    }
}

function setScrollSync(enabled) {
    isScrollSync = enabled;
    if (isScrollSync && container && containerRight) {
        syncScroll(container, containerRight);
    }
    if (typeof updateCtxMenuUI === 'function') updateCtxMenuUI();
}
