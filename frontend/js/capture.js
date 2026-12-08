// ============================================================
//  화면 캡처, 영역 지정(Crop) 캡처, 자유형(4점+) 다각형 캡처, 원형 돋보기
// ============================================================

function hasLoadedImages() {
    const hasLeft = document.body.classList.contains('has-images') && container && container.querySelectorAll('.webtoon-page').length > 0;
    const hasRight = containerRight && containerRight.classList.contains('has-images-right') && containerRight.querySelectorAll('.webtoon-page').length > 0;
    return hasLeft || hasRight;
}

const btnCapture = document.getElementById('btn-capture');
if (btnCapture) {
    btnCapture.onclick = async () => {
        if (!hasLoadedImages()) {
            showToast("캡처를 수행할 수 없습니다.", "alert");
            return;
        }
        try {
            const viewportRect = {
                left: 0,
                top: 0,
                right: window.innerWidth,
                bottom: window.innerHeight,
                width: window.innerWidth,
                height: window.innerHeight
            };
            await captureHighRes(viewportRect, "Pure");
        } catch (e) {
            console.error("현재 화면 캡처 실패:", e);
            showToast("캡처 중 오류가 발생했습니다.", "alert");
        }
    };
}

let startX = 0;
let startY = 0;
let startScrollLeft = 0;
let startScrollTop = 0;
let currentDragX = 0;
let currentDragY = 0;
let autoScrollTimer = null;

async function copyDataUrlToClipboard(dataUrl) {
    try {
        if (!navigator.clipboard || !window.ClipboardItem) return false;
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        if (blob.type === 'image/png') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            return true;
        } else {
            const img = new Image();
            img.src = dataUrl;
            await new Promise(r => img.onload = r);
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const pngBlob = await new Promise(r => c.toBlob(r, 'image/png'));
            if (pngBlob) {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
                return true;
            }
        }
    } catch (err) {
        console.warn("JS 클립보드 복사 시도:", err);
    }
    return false;
}

const captureLoupe = document.getElementById('capture-loupe');
const captureLoupeCanvas = document.getElementById('capture-loupe-canvas');
const captureLoupeCtx = captureLoupeCanvas ? captureLoupeCanvas.getContext('2d') : null;

const selectionBox = document.getElementById('selection-box') || document.createElement('div');
if (!selectionBox.id) {
    selectionBox.id = 'selection-box';
    document.body.appendChild(selectionBox);
}
const selectionSizeBadge = document.getElementById('selection-size-badge');
const cropHandles = [0, 1, 2, 3].map(i => document.getElementById(`crop-handle-${i}`)).filter(Boolean);
const cropRatioToolbar = document.getElementById('crop-ratio-toolbar');
const btnCropConfirm = document.getElementById('btn-crop-confirm');
const btnCropCancel = document.getElementById('btn-crop-cancel');

const CROP_RATIO_MAP = {
    free: null,
    '1:1': 1,
    '4:3': 4 / 3,
    '3:4': 3 / 4,
    '16:9': 16 / 9,
    '9:16': 9 / 16
};
const CROP_RATIO_LABELS = {
    free: '자유',
    '1:1': '1:1',
    '4:3': '4:3',
    '3:4': '3:4',
    '16:9': '16:9',
    '9:16': '9:16',
    custom: '커스텀'
};
const CROP_RATIO_SWAP = {
    '4:3': '3:4',
    '3:4': '4:3',
    '16:9': '9:16',
    '9:16': '16:9'
};
const dropdownCropRatio = document.getElementById('dropdown-crop-ratio');
const dropdownCropRatioTrigger = document.getElementById('dropdown-crop-ratio-trigger');
const cropRatioLabel = document.getElementById('crop-ratio-label');
const cropCustomInputs = document.getElementById('crop-custom-inputs');
const cropCustomWInput = document.getElementById('crop-custom-w');
const cropCustomHInput = document.getElementById('crop-custom-h');
const btnCropRotate = document.getElementById('btn-crop-rotate');

let selectedCropRatio = 'free';
let customCropW = 4;
let customCropH = 3;
let activeCropHandle = null; // 0: TL, 1: TR, 2: BR, 3: BL
let activeCropEdge = null;   // 'left' | 'right' | 'top' | 'bottom'
let cropEdgeOrigDocRect = null;
let isCropDragging = false;
let isCropMoving = false;
let cropMoveStartX = 0;
let cropMoveStartY = 0;
let cropMoveOrigDocRect = null;
let lastCropShiftKey = false;

function getActiveCropAspectRatio(shiftKey = false) {
    if (selectedCropRatio === 'free') {
        return shiftKey ? 1 : null;
    }
    if (selectedCropRatio === 'custom') {
        return (customCropW > 0 && customCropH > 0) ? (customCropW / customCropH) : null;
    }
    return CROP_RATIO_MAP[selectedCropRatio] || null;
}

function updateSelectionBadgeText(left, top, width, height) {
    if (!selectionSizeBadge) return;
    if (width < 2 || height < 2) {
        selectionSizeBadge.style.display = 'none';
        return;
    }
    const activeCont = activeDragContainer || container || document.body;
    const pages = Array.from(activeCont.querySelectorAll('.webtoon-page'));
    let scaleX = 1;
    let scaleY = 1;
    for (const p of pages) {
        const isStripped = p.dataset.isStripped === '1';
        const img = p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image');
        if (!img) continue;
        const r = isStripped ? p.getBoundingClientRect() : img.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.right > left && r.left < left + width && r.bottom > top && r.top < top + height) {
            const origW = parseInt((isStripped ? p.dataset.origWidth : img.dataset.origWidth) || '0', 10) || img.naturalWidth || img.width;
            const origH = parseInt((isStripped ? p.dataset.origHeight : img.dataset.origHeight) || '0', 10) || img.naturalHeight || img.height;
            scaleX = origW / r.width;
            scaleY = origH / r.height;
            break;
        }
    }
    const pxW = Math.max(1, Math.round(width * scaleX));
    const pxH = Math.max(1, Math.round(height * scaleY));
    let ratioTag = '';
    if (selectedCropRatio === 'custom') {
        ratioTag = ` (${customCropW}:${customCropH})`;
    } else if (selectedCropRatio !== 'free') {
        ratioTag = ` (${selectedCropRatio})`;
    }
    selectionSizeBadge.textContent = `${pxW} × ${pxH}${ratioTag}`;
    selectionSizeBadge.style.display = 'block';
}

function constrainRectFromAnchor(anchorX, anchorY, curX, curY, bounds, ratio) {
    const dx = curX - anchorX;
    const dy = curY - anchorY;
    const signX = dx >= 0 ? 1 : -1;
    const signY = dy >= 0 ? 1 : -1;

    const maxW = Math.max(0, signX >= 0 ? bounds.right - anchorX : anchorX - bounds.left);
    const maxH = Math.max(0, signY >= 0 ? bounds.bottom - anchorY : anchorY - bounds.top);

    let w = Math.min(Math.abs(dx), maxW);
    let h = Math.min(Math.abs(dy), maxH);

    if (ratio && ratio > 0) {
        const rawW = Math.abs(dx);
        const rawH = Math.abs(dy);
        w = Math.max(rawW, rawH * ratio);
        h = w / ratio;
        if (w > maxW || h > maxH) {
            const scale = Math.min(w > 0 ? maxW / w : 0, h > 0 ? maxH / h : 0);
            w *= scale;
            h *= scale;
        }
    }

    const left = signX >= 0 ? anchorX : anchorX - w;
    const top = signY >= 0 ? anchorY : anchorY - h;
    const cornerX = signX >= 0 ? left + w : left;
    const cornerY = signY >= 0 ? top + h : top;
    return { left, top, width: w, height: h, cornerX, cornerY };
}

function fitCropRectToRatio(ratio) {
    if (!cropDocRect) return;
    const bounds = getImageBounds(activeDragContainer);
    const scroll = getScrollOffset(activeDragContainer);
    const curLeft = cropDocRect.docLeft - scroll.x;
    const curTop = cropDocRect.docTop - scroll.y;
    const cx = curLeft + cropDocRect.width / 2;
    const cy = curTop + cropDocRect.height / 2;

    let w = cropDocRect.width;
    let h = cropDocRect.height;
    if (ratio && ratio > 0) {
        const area = Math.max(400, w * h);
        w = Math.sqrt(area * ratio);
        h = w / ratio;
        const maxW = Math.max(20, bounds.right - bounds.left);
        const maxH = Math.max(20, bounds.bottom - bounds.top);
        if (w > maxW || h > maxH) {
            const scale = Math.min(maxW / w, maxH / h);
            w *= scale;
            h *= scale;
        }
    }

    const left = Math.max(bounds.left, Math.min(bounds.right - w, cx - w / 2));
    const top = Math.max(bounds.top, Math.min(bounds.bottom - h, cy - h / 2));
    cropDocRect = {
        docLeft: left + scroll.x,
        docTop: top + scroll.y,
        width: w,
        height: h
    };
}

function updateCropAdjustUI() {
    if (!isSelecting || cropStep !== 'adjust' || !cropDocRect) return;
    const scroll = getScrollOffset(activeDragContainer);
    const left = cropDocRect.docLeft - scroll.x;
    const top = cropDocRect.docTop - scroll.y;
    const w = cropDocRect.width;
    const h = cropDocRect.height;

    selectionBox.style.left = `${left}px`;
    selectionBox.style.top = `${top}px`;
    selectionBox.style.width = `${w}px`;
    selectionBox.style.height = `${h}px`;
    selectionBox.style.display = 'block';
    selectionBox.classList.add('adjusting');
    updateSelectionBadgeText(left, top, w, h);

    const corners = [
        { x: left, y: top },
        { x: left + w, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h }
    ];
    cropHandles.forEach((handle, idx) => {
        if (handle && corners[idx]) {
            handle.style.left = `${corners[idx].x}px`;
            handle.style.top = `${corners[idx].y}px`;
            handle.style.display = 'block';
        }
    });
    if (btnCropConfirm) btnCropConfirm.style.display = 'inline-flex';
}

function updateCropRotateBtnVisibility() {
    if (!btnCropRotate) return;
    const canRotate = (selectedCropRatio !== 'free' && selectedCropRatio !== '1:1') &&
        !(selectedCropRatio === 'custom' && customCropW === customCropH);
    btnCropRotate.style.display = canRotate ? 'inline-flex' : 'none';
}

function setSelectedCropRatio(ratioKey, persist = true) {
    const valid = Object.prototype.hasOwnProperty.call(CROP_RATIO_LABELS, ratioKey) ? ratioKey : 'free';
    selectedCropRatio = valid;

    if (cropRatioLabel) {
        cropRatioLabel.textContent = CROP_RATIO_LABELS[valid] || '자유';
    }
    if (dropdownCropRatio) {
        dropdownCropRatio.querySelectorAll('.crop-dropdown-option').forEach(opt => {
            opt.classList.toggle('active', opt.dataset.ratio === valid);
        });
    }
    if (cropCustomInputs) {
        cropCustomInputs.style.display = valid === 'custom' ? 'flex' : 'none';
    }
    updateCropRotateBtnVisibility();

    const api = getViewerAPI();
    if (persist && api) {
        api.saveSettings({ app: { captureAspectRatio: valid } });
    }
    if (isSelecting && cropStep === 'adjust' && cropDocRect) {
        fitCropRectToRatio(getActiveCropAspectRatio(false));
        updateCropAdjustUI();
    }
}

function rotateCropAspectRatio() {
    if (selectedCropRatio === 'custom') {
        const prevW = customCropW;
        customCropW = customCropH;
        customCropH = prevW;
        if (cropCustomWInput) cropCustomWInput.value = String(customCropW);
        if (cropCustomHInput) cropCustomHInput.value = String(customCropH);
        const api = getViewerAPI();
        if (api) {
            api.saveSettings({ app: { captureCustomRatio: { w: customCropW, h: customCropH } } });
        }
        if (isSelecting && cropStep === 'adjust' && cropDocRect) {
            fitCropRectToRatio(getActiveCropAspectRatio(false));
            updateCropAdjustUI();
        }
        return;
    }
    const swapped = CROP_RATIO_SWAP[selectedCropRatio];
    if (swapped) {
        setSelectedCropRatio(swapped, true);
    }
}

async function confirmCropCapture() {
    if (!isSelecting || cropStep !== 'adjust') return;
    const rect = selectionBox.getBoundingClientRect();
    await endCropCapture(rect);
}

if (dropdownCropRatio && dropdownCropRatioTrigger) {
    dropdownCropRatioTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownCropRatio.classList.toggle('open');
    });
    dropdownCropRatio.querySelectorAll('.crop-dropdown-option').forEach(opt => {
        opt.addEventListener('click', (e) => {
            e.stopPropagation();
            setSelectedCropRatio(opt.dataset.ratio, true);
            dropdownCropRatio.classList.remove('open');
        });
    });
    window.addEventListener('click', (e) => {
        if (!dropdownCropRatio.contains(e.target)) {
            dropdownCropRatio.classList.remove('open');
        }
    });
}

function handleCustomCropInputChange() {
    const w = Math.max(1, Math.min(9999, parseInt(cropCustomWInput ? cropCustomWInput.value : '4', 10) || 1));
    const h = Math.max(1, Math.min(9999, parseInt(cropCustomHInput ? cropCustomHInput.value : '3', 10) || 1));
    customCropW = w;
    customCropH = h;
    updateCropRotateBtnVisibility();
    const api = getViewerAPI();
    if (api) {
        api.saveSettings({ app: { captureCustomRatio: { w, h } } });
    }
    if (isSelecting && cropStep === 'adjust' && cropDocRect && selectedCropRatio === 'custom') {
        fitCropRectToRatio(getActiveCropAspectRatio(false));
        updateCropAdjustUI();
    }
}

[cropCustomWInput, cropCustomHInput].forEach(inp => {
    if (!inp) return;
    inp.addEventListener('input', handleCustomCropInputChange);
    inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            inp.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            inp.blur();
            if (isSelecting) endCropCapture(null);
        }
    });
});

if (btnCropRotate) {
    btnCropRotate.addEventListener('click', (e) => {
        e.stopPropagation();
        rotateCropAspectRatio();
    });
}
if (btnCropConfirm) {
    btnCropConfirm.addEventListener('click', (e) => {
        e.stopPropagation();
        confirmCropCapture();
    });
}
if (btnCropCancel) {
    btnCropCancel.addEventListener('click', (e) => {
        e.stopPropagation();
        endCropCapture(null);
    });
}

cropHandles.forEach((handle, idx) => {
    handle.addEventListener('mousedown', (e) => {
        if (!isSelecting || cropStep !== 'adjust' || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        activeCropHandle = idx;
        handle.classList.add('dragging');
        currentDragX = e.clientX;
        currentDragY = e.clientY;
        updateLoupe(e.clientX, e.clientY, activeDragContainer);
        startAutoScrollLoop();
    });
});

function detectCropEdge(clientX, clientY, rect, threshold = 8) {
    if (!rect || rect.width < 16 || rect.height < 16) return null;
    if (Math.abs(clientX - rect.left) <= threshold && clientY >= rect.top - threshold && clientY <= rect.bottom + threshold) {
        return 'left';
    }
    if (Math.abs(clientX - rect.right) <= threshold && clientY >= rect.top - threshold && clientY <= rect.bottom + threshold) {
        return 'right';
    }
    if (Math.abs(clientY - rect.top) <= threshold && clientX >= rect.left - threshold && clientX <= rect.right + threshold) {
        return 'top';
    }
    if (Math.abs(clientY - rect.bottom) <= threshold && clientX >= rect.left - threshold && clientX <= rect.right + threshold) {
        return 'bottom';
    }
    return null;
}

function resizeFromCropEdge(edge, clientX, clientY, origDocRect, bounds, scroll, ratio) {
    const origLeft = origDocRect.docLeft - scroll.x;
    const origTop = origDocRect.docTop - scroll.y;
    const origRight = origLeft + origDocRect.width;
    const origBottom = origTop + origDocRect.height;
    const cx = (origLeft + origRight) / 2;
    const cy = (origTop + origBottom) / 2;

    let left = origLeft;
    let top = origTop;
    let w = origDocRect.width;
    let h = origDocRect.height;

    if (!ratio) {
        if (edge === 'left') {
            left = Math.max(bounds.left, Math.min(origRight - 10, clientX));
            w = origRight - left;
        } else if (edge === 'right') {
            const right = Math.max(origLeft + 10, Math.min(bounds.right, clientX));
            w = right - origLeft;
        } else if (edge === 'top') {
            top = Math.max(bounds.top, Math.min(origBottom - 10, clientY));
            h = origBottom - top;
        } else if (edge === 'bottom') {
            const bottom = Math.max(origTop + 10, Math.min(bounds.bottom, clientY));
            h = bottom - origTop;
        }
        return { left, top, width: w, height: h };
    }

    const maxBoundsW = Math.max(10, bounds.right - bounds.left);
    const maxBoundsH = Math.max(10, bounds.bottom - bounds.top);

    if (edge === 'left' || edge === 'right') {
        const maxW = edge === 'left' ? Math.max(10, origRight - bounds.left) : Math.max(10, bounds.right - origLeft);
        const rawW = edge === 'left' ? (origRight - clientX) : (clientX - origLeft);
        w = Math.max(10, Math.min(maxW, rawW));
        h = w / ratio;
        if (h > maxBoundsH) {
            h = maxBoundsH;
            w = h * ratio;
        }
        left = edge === 'left' ? (origRight - w) : origLeft;
        top = Math.max(bounds.top, Math.min(bounds.bottom - h, cy - h / 2));
    } else {
        const maxH = edge === 'top' ? Math.max(10, origBottom - bounds.top) : Math.max(10, bounds.bottom - origTop);
        const rawH = edge === 'top' ? (origBottom - clientY) : (clientY - origTop);
        h = Math.max(10, Math.min(maxH, rawH));
        w = h * ratio;
        if (w > maxBoundsW) {
            w = maxBoundsW;
            h = w / ratio;
        }
        top = edge === 'top' ? (origBottom - h) : origTop;
        left = Math.max(bounds.left, Math.min(bounds.right - w, cx - w / 2));
    }
    return { left, top, width: w, height: h };
}

selectionBox.addEventListener('mousedown', (e) => {
    if (!isSelecting || cropStep !== 'adjust' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const edge = detectCropEdge(e.clientX, e.clientY, selectionBox.getBoundingClientRect());
    if (edge) {
        activeCropEdge = edge;
        cropEdgeOrigDocRect = { ...cropDocRect };
        body.classList.remove('crop-resizing-ew', 'crop-resizing-ns');
        body.classList.add((edge === 'left' || edge === 'right') ? 'crop-resizing-ew' : 'crop-resizing-ns');
        currentDragX = e.clientX;
        currentDragY = e.clientY;
        updateLoupe(e.clientX, e.clientY, activeDragContainer);
        startAutoScrollLoop();
        return;
    }
    isCropMoving = true;
    cropMoveStartX = e.clientX;
    cropMoveStartY = e.clientY;
    cropMoveOrigDocRect = { ...cropDocRect };
});

selectionBox.addEventListener('mousemove', (e) => {
    if (!isSelecting || cropStep !== 'adjust' || activeCropHandle !== null || activeCropEdge !== null || isCropMoving) return;
    const edge = detectCropEdge(e.clientX, e.clientY, selectionBox.getBoundingClientRect());
    if (edge === 'left' || edge === 'right') {
        selectionBox.style.cursor = 'ew-resize';
    } else if (edge === 'top' || edge === 'bottom') {
        selectionBox.style.cursor = 'ns-resize';
    } else {
        selectionBox.style.cursor = 'move';
    }
});

const polySvg = document.getElementById('poly-capture-svg');
const polyPolygon = document.getElementById('poly-capture-polygon');
const polyHandles = [0, 1, 2, 3].map(i => document.getElementById(`poly-handle-${i}`)).filter(Boolean);
const polyToolbar = document.getElementById('poly-capture-toolbar');
const btnPolyConfirm = document.getElementById('btn-poly-confirm');
const btnPolyCancel = document.getElementById('btn-poly-cancel');

let polyEdgePreview = document.getElementById('poly-edge-preview');
if (!polyEdgePreview) {
    polyEdgePreview = document.createElement('div');
    polyEdgePreview.id = 'poly-edge-preview';
    document.body.appendChild(polyEdgePreview);
}

function bindPolyHandleEvents(handle, idx) {
    if (!handle || handle.dataset.polyBound === '1') return;
    handle.dataset.polyBound = '1';
    handle.dataset.index = String(idx);
    handle.title = `꼭짓점 ${idx + 1} (더블클릭: 삭제)`;

    handle.addEventListener('mousedown', (e) => {
        if (!isPolyActive || polyStep !== 'adjust' || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const curIdx = parseInt(handle.dataset.index, 10);
        activePolyHandle = curIdx;
        clearPolyEdgeHover();
        handle.classList.add('dragging');
        const bounds = getImageBounds(activeDragContainer);
        const clampedX = Math.max(bounds.left, Math.min(bounds.right, e.clientX));
        const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, e.clientY));
        currentDragX = clampedX;
        currentDragY = clampedY;
        updateLoupe(clampedX, clampedY, activeDragContainer);
        startAutoScrollLoop();
    });

    handle.addEventListener('dblclick', (e) => {
        if (!isPolyActive || polyStep !== 'adjust') return;
        if (polyDocPoints.length <= 3) return;
        e.preventDefault();
        e.stopPropagation();
        const curIdx = parseInt(handle.dataset.index, 10);
        if (curIdx >= 0 && curIdx < polyDocPoints.length) {
            polyDocPoints.splice(curIdx, 1);
            activePolyHandle = null;
            updatePolyOverlayUI();
        }
    });
}

function ensurePolyHandles(count) {
    while (polyHandles.length < count) {
        const idx = polyHandles.length;
        const el = document.createElement('div');
        el.id = `poly-handle-${idx}`;
        el.className = 'poly-handle';
        el.style.display = 'none';
        document.body.appendChild(el);
        bindPolyHandleEvents(el, idx);
        polyHandles.push(el);
    }
    polyHandles.forEach((h, idx) => {
        if (h) {
            h.dataset.index = String(idx);
            h.title = `꼭짓점 ${idx + 1} (더블클릭: 삭제)`;
        }
    });
}

function clearPolyEdgeHover() {
    body.classList.remove('poly-edge-hover');
    if (polyEdgePreview) polyEdgePreview.style.display = 'none';
}

function findNearestPolyEdge(clientX, clientY, screenPoints, threshold = 10) {
    const n = screenPoints.length;
    if (n < 3) return null;

    for (let i = 0; i < n; i++) {
        const dx = clientX - screenPoints[i].x;
        const dy = clientY - screenPoints[i].y;
        if (Math.hypot(dx, dy) <= 12) return null;
    }

    let best = null;
    for (let i = 0; i < n; i++) {
        const a = screenPoints[i];
        const b = screenPoints[(i + 1) % n];
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const lenSq = vx * vx + vy * vy;
        if (lenSq < 1) continue;

        let t = ((clientX - a.x) * vx + (clientY - a.y) * vy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const px = a.x + t * vx;
        const py = a.y + t * vy;
        const dist = Math.hypot(clientX - px, clientY - py);

        if (dist <= threshold && (!best || dist < best.dist)) {
            best = { insertIndex: i + 1, x: px, y: py, dist };
        }
    }
    return best;
}

function updateLoupe(targetX, targetY, targetContainer) {
    if (!isCaptureLoupeEnabled || !captureLoupe || !captureLoupeCanvas || !captureLoupeCtx) {
        hideLoupe();
        return;
    }

    const activeCont = targetContainer || activeDragContainer || (isCompareMode && containerRight && targetX >= containerRight.getBoundingClientRect().left ? containerRight : container) || document.body;
    const allPages = Array.from(activeCont.querySelectorAll('.webtoon-page'));
    const pages = allPages.filter(p => p.offsetParent !== null || p.style.display !== 'none');
    if (pages.length === 0) {
        hideLoupe();
        return;
    }

    const loupeSize = 120;
    const zoom = 2.5;
    const srcRadius = (loupeSize / zoom) / 2;

    captureLoupeCtx.imageSmoothingEnabled = false;
    captureLoupeCtx.clearRect(0, 0, loupeSize, loupeSize);
    captureLoupeCtx.fillStyle = "#1e1e1e";
    captureLoupeCtx.fillRect(0, 0, loupeSize, loupeSize);

    const sampleLeft = targetX - srcRadius;
    const sampleRight = targetX + srcRadius;
    const sampleTop = targetY - srcRadius;
    const sampleBottom = targetY + srcRadius;

    for (const page of pages) {
        const imgs = page.dataset.isStripped === '1'
            ? Array.from(page.querySelectorAll('.viewer-image'))
            : [page.querySelector('.seamless-canvas') || page.querySelector('.viewer-image')];
        for (const img of imgs) {
            if (!img) continue;
            const r = img.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            const nw = img.naturalWidth || img.width;
            const nh = img.naturalHeight || img.height;
            if (!nw || !nh) continue;

            if (sampleRight > r.left && sampleLeft < r.right && sampleBottom > r.top && sampleTop < r.bottom) {
                const scaleX = nw / r.width;
                const scaleY = nh / r.height;

                const intersectLeft = Math.max(sampleLeft, r.left);
                const intersectRight = Math.min(sampleRight, r.right);
                const intersectTop = Math.max(sampleTop, r.top);
                const intersectBottom = Math.min(sampleBottom, r.bottom);

                const srcX = (intersectLeft - r.left) * scaleX;
                const srcY = (intersectTop - r.top) * scaleY;
                const srcW = (intersectRight - intersectLeft) * scaleX;
                const srcH = (intersectBottom - intersectTop) * scaleY;

                const destX = (intersectLeft - sampleLeft) * zoom;
                const destY = (intersectTop - sampleTop) * zoom;
                const destW = (intersectRight - intersectLeft) * zoom;
                const destH = (intersectBottom - intersectTop) * zoom;

                try {
                    captureLoupeCtx.drawImage(img, srcX, srcY, srcW, srcH, destX, destY, destW, destH);
                } catch (err) {}
            }
        }
    }

    let loupeLeft = targetX + 25;
    let loupeTop = targetY - loupeSize - 20;

    if (loupeLeft + loupeSize > window.innerWidth - 15) {
        loupeLeft = targetX - loupeSize - 25;
    }
    if (loupeTop < 15) {
        loupeTop = targetY + 25;
    }

    captureLoupe.style.left = `${Math.max(10, loupeLeft)}px`;
    captureLoupe.style.top = `${Math.max(10, loupeTop)}px`;
    captureLoupe.style.display = 'block';
}

function hideLoupe() {
    if (captureLoupe) {
        captureLoupe.style.display = 'none';
    }
}

function getScrollOffset(targetContainer) {
    if (isCompareMode && targetContainer) {
        return {
            x: targetContainer.scrollLeft,
            y: targetContainer.scrollTop
        };
    }
    if (!isCompareMode && (isHorizontalMode || isTwoPageMode) && container) {
        return {
            x: container.scrollLeft,
            y: container.scrollTop
        };
    }
    return {
        x: window.scrollX || window.pageXOffset || 0,
        y: window.scrollY || window.pageYOffset || 0
    };
}

function getCaptureBoundsFromPages(activeCont, pagesRects) {
    if (!pagesRects || pagesRects.length === 0) {
        return { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight };
    }
    const isHorizLayout = !isCompareMode && (isHorizontalMode || isTwoPageMode);
    if (isHorizLayout && activeCont && activeCont.getBoundingClientRect) {
        const vp = activeCont.getBoundingClientRect();
        const visibleRects = pagesRects.filter(r =>
            r.width > 0 && r.height > 0 &&
            r.right > vp.left + 1 && r.left < vp.right - 1 &&
            r.bottom > vp.top + 1 && r.top < vp.bottom - 1
        );
        const targetRects = visibleRects.length > 0 ? visibleRects : pagesRects;
        return {
            left: Math.max(vp.left, Math.min(...targetRects.map(r => r.left))),
            right: Math.min(vp.right, Math.max(...targetRects.map(r => r.right))),
            top: Math.max(vp.top, Math.min(...targetRects.map(r => r.top))),
            bottom: Math.min(vp.bottom, Math.max(...targetRects.map(r => r.bottom)))
        };
    }
    return {
        left: Math.min(...pagesRects.map(r => r.left)),
        right: Math.max(...pagesRects.map(r => r.right)),
        top: Math.min(...pagesRects.map(r => r.top)),
        bottom: Math.max(...pagesRects.map(r => r.bottom))
    };
}

function getImageBounds(targetContainer) {
    const activeCont = targetContainer || activeDragContainer || (isCompareMode && containerRight && currentDragX >= containerRight.getBoundingClientRect().left ? containerRight : container) || document.body;
    if (!activeCont) return { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight };
    const allPages = Array.from(activeCont.querySelectorAll('.webtoon-page'));
    const pages = allPages.filter(p => p.offsetParent !== null || p.style.display !== 'none');
    if (pages.length === 0) {
        return { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight };
    }
    const pagesRects = pages.map(p => {
        if (p.dataset.isStripped === '1') return p.getBoundingClientRect();
        const img = p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image');
        return img ? img.getBoundingClientRect() : p.getBoundingClientRect();
    });
    return getCaptureBoundsFromPages(activeCont, pagesRects);
}

function updateSelectionBox() {
    if (!(isSelecting && cropStep === 'drag') && !(isPolyActive && polyStep === 'drag')) return;

    const curScroll = getScrollOffset(activeDragContainer);
    const deltaScrollX = curScroll.x - startScrollLeft;
    const deltaScrollY = curScroll.y - startScrollTop;

    const adjustedStartX = startX - deltaScrollX;
    const adjustedStartY = startY - deltaScrollY;

    const bounds = getImageBounds(activeDragContainer);

    const clampedAdjustedStartX = Math.max(bounds.left, Math.min(bounds.right, adjustedStartX));
    const clampedAdjustedStartY = Math.max(bounds.top, Math.min(bounds.bottom, adjustedStartY));

    const clampedCurrentDragX = Math.max(bounds.left, Math.min(bounds.right, currentDragX));
    const clampedCurrentDragY = Math.max(bounds.top, Math.min(bounds.bottom, currentDragY));

    const ratio = (isSelecting && cropStep === 'drag') ? getActiveCropAspectRatio(lastCropShiftKey) : null;
    const rect = constrainRectFromAnchor(
        clampedAdjustedStartX,
        clampedAdjustedStartY,
        clampedCurrentDragX,
        clampedCurrentDragY,
        bounds,
        ratio
    );

    selectionBox.style.left = `${rect.left}px`;
    selectionBox.style.top = `${rect.top}px`;
    selectionBox.style.width = `${rect.width}px`;
    selectionBox.style.height = `${rect.height}px`;
    if (isSelecting) {
        updateSelectionBadgeText(rect.left, rect.top, rect.width, rect.height);
    } else if (selectionSizeBadge) {
        selectionSizeBadge.style.display = 'none';
    }
    return { cornerX: rect.cornerX, cornerY: rect.cornerY };
}

function startAutoScrollLoop() {
    if (autoScrollTimer) return;

    const threshold = 50;
    const speed = 15;

    function tick() {
        const cropBusy = isSelecting && (cropStep === 'drag' || activeCropHandle !== null || activeCropEdge !== null || isCropMoving);
        const polyBusy = isPolyActive && (polyStep === 'drag' || activePolyHandle !== null);
        if (!cropBusy && !polyBusy) {
            stopAutoScrollLoop();
            return;
        }

        let scrolled = false;

        if (isCompareMode) {
            if (activeDragContainer) {
                if (currentDragY > window.innerHeight - threshold) {
                    activeDragContainer.scrollBy(0, speed);
                    scrolled = true;
                } else if (currentDragY < threshold) {
                    activeDragContainer.scrollBy(0, -speed);
                    scrolled = true;
                }
            }
        } else {
            if (currentDragY > window.innerHeight - threshold) {
                window.scrollBy(0, speed);
                scrolled = true;
            } else if (currentDragY < threshold) {
                window.scrollBy(0, -speed);
                scrolled = true;
            }
        }

        if (scrolled) {
            if (isPolyActive && polyStep === 'adjust') {
                if (activePolyHandle !== null) {
                    const bounds = getImageBounds(activeDragContainer);
                    const clampedX = Math.max(bounds.left, Math.min(bounds.right, currentDragX));
                    const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, currentDragY));
                    const scroll = getScrollOffset(activeDragContainer);
                    polyDocPoints[activePolyHandle] = {
                        docX: clampedX + scroll.x,
                        docY: clampedY + scroll.y
                    };
                    updateLoupe(clampedX, clampedY, activeDragContainer);
                }
                updatePolyOverlayUI();
            } else if (isSelecting && cropStep === 'adjust' && cropDocRect) {
                if (activeCropHandle !== null) {
                    const pt = getCropHandleScreenPoint(activeCropHandle, getScrollOffset(activeDragContainer));
                    updateLoupe(pt.x, pt.y, activeDragContainer);
                } else if (activeCropEdge !== null) {
                    const pt = getCropEdgeScreenPoint(activeCropEdge, currentDragX, currentDragY, getScrollOffset(activeDragContainer));
                    updateLoupe(pt.x, pt.y, activeDragContainer);
                }
                updateCropAdjustUI();
            } else {
                const dragCorner = updateSelectionBox();
                if (dragCorner) {
                    updateLoupe(dragCorner.cornerX, dragCorner.cornerY, activeDragContainer);
                } else {
                    updateLoupe(currentDragX, currentDragY, activeDragContainer);
                }
            }
        }

        autoScrollTimer = requestAnimationFrame(tick);
    }

    autoScrollTimer = requestAnimationFrame(tick);
}

function stopAutoScrollLoop() {
    if (autoScrollTimer) {
        cancelAnimationFrame(autoScrollTimer);
        autoScrollTimer = null;
    }
}

function updatePolyOverlayUI() {
    if (!isPolyActive || polyDocPoints.length < 3) return;

    const scroll = getScrollOffset(activeDragContainer);
    const screenPoints = polyDocPoints.map(p => ({
        x: p.docX - scroll.x,
        y: p.docY - scroll.y
    }));

    const ptsString = screenPoints.map(p => `${p.x},${p.y}`).join(' ');
    if (polyPolygon) polyPolygon.setAttribute('points', ptsString);
    if (polySvg) polySvg.style.display = 'block';

    ensurePolyHandles(screenPoints.length);
    polyHandles.forEach((handle, idx) => {
        if (!handle) return;
        if (idx < screenPoints.length) {
            handle.style.left = `${screenPoints[idx].x}px`;
            handle.style.top = `${screenPoints[idx].y}px`;
            handle.style.display = 'block';
        } else {
            handle.style.display = 'none';
            handle.classList.remove('dragging');
        }
    });

    if (polyToolbar) {
        const maxY = Math.max(...screenPoints.map(p => p.y));
        const minX = Math.min(...screenPoints.map(p => p.x));
        const maxX = Math.max(...screenPoints.map(p => p.x));
        const centerX = (minX + maxX) / 2;

        const toolbarY = Math.min(window.innerHeight - 56, maxY + 20);
        polyToolbar.style.left = `${Math.max(120, Math.min(window.innerWidth - 120, centerX))}px`;
        polyToolbar.style.top = `${toolbarY}px`;
        polyToolbar.style.display = 'flex';
    }
}

function cleanUpPolyCapture() {
    stopAutoScrollLoop();
    hideLoupe();
    clearPolyEdgeHover();
    isPolyActive = false;
    polyStep = 'none';
    polyDocPoints = [];
    activePolyHandle = null;

    if (selectionBox) selectionBox.style.display = 'none';
    if (polySvg) polySvg.style.display = 'none';
    polyHandles.forEach(h => { if (h) h.style.display = 'none'; });
    if (polyToolbar) polyToolbar.style.display = 'none';

    if (isCompareMode) {
        const leftAnchor = calculateCompareAnchor('left');
        const rightAnchor = calculateCompareAnchor('right');
        document.body.classList.add('selecting-transition');
        document.body.classList.remove('selecting', 'poly-selecting');
        animateCompareAnchor(leftAnchor, rightAnchor, 150);
        setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
    } else {
        const anchor = calculateRealTimeAnchor();
        document.body.classList.add('selecting-transition');
        document.body.classList.remove('selecting', 'poly-selecting');
        animateScrollAnchor(anchor, 150);
        setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
    }
}

function cancelPolyCapture() {
    if (!isPolyActive) return;
    cleanUpPolyCapture();
    showToast("자유형 캡처가 취소되었습니다.", "x");
}

async function confirmPolyCapture() {
    if (!isPolyActive || polyDocPoints.length < 3) return;

    const scroll = getScrollOffset(activeDragContainer);
    const screenPoints = polyDocPoints.map(p => ({
        x: p.docX - scroll.x,
        y: p.docY - scroll.y
    }));

    await capturePolygonHighRes(screenPoints, "Poly");
    cleanUpPolyCapture();
}

if (btnPolyConfirm) btnPolyConfirm.onclick = (e) => { e.stopPropagation(); confirmPolyCapture(); };
if (btnPolyCancel) btnPolyCancel.onclick = (e) => { e.stopPropagation(); cancelPolyCapture(); };

polyHandles.forEach((handle, idx) => {
    bindPolyHandleEvents(handle, idx);
});

const btnCropCapture = document.getElementById('btn-crop-capture');
if (btnCropCapture) {
    btnCropCapture.onclick = async () => {
        if (!hasLoadedImages()) {
            showToast("캡처를 수행할 수 없습니다.", "alert");
            return;
        }
        cleanUpPolyCapture();
        cropStep = 'drag';
        cropDocRect = null;
        activeCropHandle = null;
        isCropDragging = false;
        isCropMoving = false;
        selectionBox.classList.remove('adjusting');
        selectionBox.style.display = 'none';
        cropHandles.forEach(h => { if (h) h.style.display = 'none'; });
        if (btnCropConfirm) btnCropConfirm.style.display = 'none';
        if (cropRatioToolbar) cropRatioToolbar.style.display = 'flex';

        if (isCompareMode) {
            const leftAnchor = calculateCompareAnchor('left');
            const rightAnchor = calculateCompareAnchor('right');

            document.body.classList.add('selecting-transition');
            isSelecting = true;
            document.body.classList.add('selecting');
            settingsPanel.classList.remove('show');
            showToast("비율을 선택하고 드래그하여 영역을 만드세요. (ESC: 취소)", "camera");

            animateCompareAnchor(leftAnchor, rightAnchor, 150);
            setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
            return;
        }

        const anchor = calculateRealTimeAnchor();
        document.body.classList.add('selecting-transition');
        isSelecting = true;
        document.body.classList.add('selecting');
        settingsPanel.classList.remove('show');
        showToast("비율을 선택하고 드래그하여 영역을 만드세요. (ESC: 취소)", "camera");

        animateScrollAnchor(anchor, 150);
        setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
    };
}

const btnPolyCapture = document.getElementById('btn-poly-capture');
if (btnPolyCapture) {
    btnPolyCapture.onclick = async () => {
        if (!hasLoadedImages()) {
            showToast("캡처를 수행할 수 없습니다.", "alert");
            return;
        }

        if (isSelecting) {
            await endCropCapture(null);
        }

        cleanUpPolyCapture();
        isPolyActive = true;
        polyStep = 'drag';

        if (isCompareMode) {
            const leftAnchor = calculateCompareAnchor('left');
            const rightAnchor = calculateCompareAnchor('right');

            document.body.classList.add('selecting-transition');
            document.body.classList.add('selecting', 'poly-selecting');
            settingsPanel.classList.remove('show');
            showToast("마우스로 드래그하여 기본 영역을 만드세요. (ESC: 취소)", "camera");

            animateCompareAnchor(leftAnchor, rightAnchor, 150);
            setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
            return;
        }

        const anchor = calculateRealTimeAnchor();
        document.body.classList.add('selecting-transition');
        document.body.classList.add('selecting', 'poly-selecting');
        settingsPanel.classList.remove('show');
        showToast("마우스로 드래그하여 기본 영역을 만드세요. (ESC: 취소)", "camera");

        animateScrollAnchor(anchor, 150);
        setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);
    };
}

window.addEventListener('mousedown', (e) => {
    if (polyToolbar && (polyToolbar === e.target || polyToolbar.contains(e.target))) return;
    if (cropRatioToolbar && (cropRatioToolbar === e.target || cropRatioToolbar.contains(e.target))) return;
    if (e.target.classList && e.target.classList.contains('poly-handle')) return;

    if (isPolyActive && polyStep === 'adjust' && e.button === 0 && polyDocPoints.length >= 3) {
        const scroll = getScrollOffset(activeDragContainer);
        const screenPoints = polyDocPoints.map(p => ({
            x: p.docX - scroll.x,
            y: p.docY - scroll.y
        }));
        const hit = findNearestPolyEdge(e.clientX, e.clientY, screenPoints);
        if (hit) {
            e.preventDefault();
            e.stopPropagation();
            const bounds = getImageBounds(activeDragContainer);
            const clampedX = Math.max(bounds.left, Math.min(bounds.right, hit.x));
            const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, hit.y));
            polyDocPoints.splice(hit.insertIndex, 0, {
                docX: clampedX + scroll.x,
                docY: clampedY + scroll.y
            });
            activePolyHandle = hit.insertIndex;
            clearPolyEdgeHover();
            updatePolyOverlayUI();
            if (polyHandles[activePolyHandle]) {
                polyHandles[activePolyHandle].classList.add('dragging');
            }
            currentDragX = clampedX;
            currentDragY = clampedY;
            updateLoupe(clampedX, clampedY, activeDragContainer);
            startAutoScrollLoop();
            return;
        }
    }

    if (!(isSelecting && cropStep === 'drag') && !(isPolyActive && polyStep === 'drag')) return;
    if (e.button !== 0) return;

    if (isSelecting && cropStep === 'drag') {
        isCropDragging = true;
    }

    e.preventDefault();

    startX = e.clientX;
    startY = e.clientY;
    currentDragX = e.clientX;
    currentDragY = e.clientY;

    if (isCompareMode) {
        activeDragContainer = (containerRight && e.clientX >= containerRight.getBoundingClientRect().left)
            ? containerRight : container;
    } else {
        activeDragContainer = null;
    }
    const startScroll = getScrollOffset(activeDragContainer);
    startScrollLeft = startScroll.x;
    startScrollTop = startScroll.y;

    selectionBox.style.left = `${startX}px`;
    selectionBox.style.top = `${startY}px`;
    selectionBox.style.width = '0px';
    selectionBox.style.height = '0px';
    selectionBox.style.display = 'block';

    startAutoScrollLoop();
});

function getCropHandleScreenPoint(handleIdx, scroll) {
    if (!cropDocRect) return { x: currentDragX, y: currentDragY };
    const left = cropDocRect.docLeft - scroll.x;
    const top = cropDocRect.docTop - scroll.y;
    const right = left + cropDocRect.width;
    const bottom = top + cropDocRect.height;
    const pts = [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom }
    ];
    return pts[handleIdx] || { x: currentDragX, y: currentDragY };
}

function getCropEdgeScreenPoint(edge, fallbackX, fallbackY, scroll) {
    if (!cropDocRect) return { x: fallbackX, y: fallbackY };
    const left = cropDocRect.docLeft - scroll.x;
    const top = cropDocRect.docTop - scroll.y;
    const right = left + cropDocRect.width;
    const bottom = top + cropDocRect.height;
    if (edge === 'left') return { x: left, y: Math.max(top, Math.min(bottom, fallbackY)) };
    if (edge === 'right') return { x: right, y: Math.max(top, Math.min(bottom, fallbackY)) };
    if (edge === 'top') return { x: Math.max(left, Math.min(right, fallbackX)), y: top };
    if (edge === 'bottom') return { x: Math.max(left, Math.min(right, fallbackX)), y: bottom };
    return { x: fallbackX, y: fallbackY };
}

window.addEventListener('mousemove', (e) => {
    currentDragX = e.clientX;
    currentDragY = e.clientY;
    lastCropShiftKey = e.shiftKey;

    if (isSelecting && cropStep === 'adjust' && cropDocRect) {
        const bounds = getImageBounds(activeDragContainer);
        const scroll = getScrollOffset(activeDragContainer);

        if (activeCropHandle !== null) {
            const left = cropDocRect.docLeft - scroll.x;
            const top = cropDocRect.docTop - scroll.y;
            const right = left + cropDocRect.width;
            const bottom = top + cropDocRect.height;

            const anchors = [
                { x: right, y: bottom },
                { x: left, y: bottom },
                { x: left, y: top },
                { x: right, y: top }
            ];
            const anchor = anchors[activeCropHandle];
            const clampedX = Math.max(bounds.left, Math.min(bounds.right, e.clientX));
            const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, e.clientY));
            const ratio = getActiveCropAspectRatio(e.shiftKey);
            const resized = constrainRectFromAnchor(anchor.x, anchor.y, clampedX, clampedY, bounds, ratio);
            if (resized.width >= 10 && resized.height >= 10) {
                cropDocRect = {
                    docLeft: resized.left + scroll.x,
                    docTop: resized.top + scroll.y,
                    width: resized.width,
                    height: resized.height
                };
                updateCropAdjustUI();
            }
            const handlePt = getCropHandleScreenPoint(activeCropHandle, scroll);
            updateLoupe(handlePt.x, handlePt.y, activeDragContainer);
            return;
        }

        if (activeCropEdge !== null && cropEdgeOrigDocRect) {
            const clampedX = Math.max(bounds.left, Math.min(bounds.right, e.clientX));
            const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, e.clientY));
            const ratio = getActiveCropAspectRatio(e.shiftKey);
            const resized = resizeFromCropEdge(activeCropEdge, clampedX, clampedY, cropEdgeOrigDocRect, bounds, scroll, ratio);
            if (resized.width >= 10 && resized.height >= 10) {
                cropDocRect = {
                    docLeft: resized.left + scroll.x,
                    docTop: resized.top + scroll.y,
                    width: resized.width,
                    height: resized.height
                };
                updateCropAdjustUI();
            }
            const edgePt = getCropEdgeScreenPoint(activeCropEdge, clampedX, clampedY, scroll);
            updateLoupe(edgePt.x, edgePt.y, activeDragContainer);
            return;
        }

        if (isCropMoving && cropMoveOrigDocRect) {
            const dx = e.clientX - cropMoveStartX;
            const dy = e.clientY - cropMoveStartY;
            const origLeft = cropMoveOrigDocRect.docLeft - scroll.x;
            const origTop = cropMoveOrigDocRect.docTop - scroll.y;
            const clampedLeft = Math.max(bounds.left, Math.min(bounds.right - cropMoveOrigDocRect.width, origLeft + dx));
            const clampedTop = Math.max(bounds.top, Math.min(bounds.bottom - cropMoveOrigDocRect.height, origTop + dy));
            cropDocRect = {
                docLeft: clampedLeft + scroll.x,
                docTop: clampedTop + scroll.y,
                width: cropMoveOrigDocRect.width,
                height: cropMoveOrigDocRect.height
            };
            updateCropAdjustUI();
            return;
        }
    }

    if (isPolyActive && polyStep === 'adjust' && activePolyHandle !== null) {
        clearPolyEdgeHover();
        const bounds = getImageBounds(activeDragContainer);
        const clampedX = Math.max(bounds.left, Math.min(bounds.right, e.clientX));
        const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, e.clientY));
        const scroll = getScrollOffset(activeDragContainer);
        polyDocPoints[activePolyHandle] = {
            docX: clampedX + scroll.x,
            docY: clampedY + scroll.y
        };
        updatePolyOverlayUI();
        updateLoupe(clampedX, clampedY, activeDragContainer);
        return;
    }

    if (isPolyActive && polyStep === 'adjust' && activePolyHandle === null) {
        const overToolbar = polyToolbar && (polyToolbar === e.target || polyToolbar.contains(e.target));
        if (!overToolbar && polyDocPoints.length >= 3) {
            const scroll = getScrollOffset(activeDragContainer);
            const screenPoints = polyDocPoints.map(p => ({
                x: p.docX - scroll.x,
                y: p.docY - scroll.y
            }));
            const hit = findNearestPolyEdge(e.clientX, e.clientY, screenPoints);
            if (hit) {
                body.classList.add('poly-edge-hover');
                if (polyEdgePreview) {
                    polyEdgePreview.style.left = `${hit.x}px`;
                    polyEdgePreview.style.top = `${hit.y}px`;
                    polyEdgePreview.style.display = 'block';
                }
            } else {
                clearPolyEdgeHover();
            }
        } else {
            clearPolyEdgeHover();
        }
        return;
    }

    if ((isSelecting && cropStep === 'drag') || (isPolyActive && polyStep === 'drag')) {
        const overToolbar = (cropRatioToolbar && (cropRatioToolbar === e.target || cropRatioToolbar.contains(e.target))) ||
                            (polyToolbar && (polyToolbar === e.target || polyToolbar.contains(e.target)));
        if (overToolbar && !isCropDragging) {
            hideLoupe();
            return;
        }
        if (e.buttons === 1 && (isCropDragging || (isPolyActive && polyStep === 'drag'))) {
            const dragCorner = updateSelectionBox();
            if (dragCorner) {
                updateLoupe(dragCorner.cornerX, dragCorner.cornerY, activeDragContainer);
            } else {
                updateLoupe(currentDragX, currentDragY, activeDragContainer);
            }
        } else {
            updateLoupe(currentDragX, currentDragY, activeDragContainer);
        }
    }
});

window.addEventListener('mouseleave', () => {
    if (isSelecting || isPolyActive) {
        hideLoupe();
    }
});

window.addEventListener('mouseup', async (e) => {
    if (isPolyActive && polyStep === 'adjust' && activePolyHandle !== null) {
        polyHandles.forEach(h => { if (h) h.classList.remove('dragging'); });
        activePolyHandle = null;
        stopAutoScrollLoop();
        hideLoupe();
        return;
    }

    if (isPolyActive && polyStep === 'drag') {
        stopAutoScrollLoop();
        hideLoupe();
        const rect = selectionBox.getBoundingClientRect();
        selectionBox.style.display = 'none';

        if (rect && rect.width >= 15 && rect.height >= 15) {
            const bounds = getImageBounds(activeDragContainer);
            const clampedLeft = Math.max(bounds.left, Math.min(bounds.right, rect.left));
            const clampedRight = Math.max(bounds.left, Math.min(bounds.right, rect.right));
            const clampedTop = Math.max(bounds.top, Math.min(bounds.bottom, rect.top));
            const clampedBottom = Math.max(bounds.top, Math.min(bounds.bottom, rect.bottom));

            const scroll = getScrollOffset(activeDragContainer);
            polyDocPoints = [
                { docX: clampedLeft + scroll.x, docY: clampedTop + scroll.y },
                { docX: clampedRight + scroll.x, docY: clampedTop + scroll.y },
                { docX: clampedRight + scroll.x, docY: clampedBottom + scroll.y },
                { docX: clampedLeft + scroll.x, docY: clampedBottom + scroll.y }
            ];

            polyStep = 'adjust';
            updatePolyOverlayUI();
            showToast("모서리 핸들을 잡고 프레임에 맞춘 뒤 Enter를 누르세요.", "camera");
        } else {
            cancelPolyCapture();
        }
        return;
    }

    if (isSelecting) {
        if (cropRatioToolbar && (cropRatioToolbar === e.target || cropRatioToolbar.contains(e.target)) && !isCropDragging) {
            return;
        }
        stopAutoScrollLoop();
        hideLoupe();

        if (cropStep === 'adjust') {
            cropHandles.forEach(h => { if (h) h.classList.remove('dragging'); });
            activeCropHandle = null;
            activeCropEdge = null;
            cropEdgeOrigDocRect = null;
            isCropMoving = false;
            cropMoveOrigDocRect = null;
            body.classList.remove('crop-resizing-ew', 'crop-resizing-ns');
            return;
        }

        if (cropStep === 'drag') {
            if (!isCropDragging) return;
            isCropDragging = false;
            const rect = selectionBox.getBoundingClientRect();
            if (rect && rect.width >= 10 && rect.height >= 10) {
                if (isCaptureInstantEnabled || e.altKey) {
                    if (e.altKey) altWheelZoomed = true;
                    await endCropCapture(rect);
                    return;
                }
                const scroll = getScrollOffset(activeDragContainer);
                cropDocRect = {
                    docLeft: rect.left + scroll.x,
                    docTop: rect.top + scroll.y,
                    width: rect.width,
                    height: rect.height
                };
                cropStep = 'adjust';
                updateCropAdjustUI();
                showToast("영역 위치/크기를 조절한 뒤 Enter를 눌러 캡처하세요.", "camera");
            } else {
                await endCropCapture(null);
            }
        }
    }
});

window.addEventListener('scroll', () => {
    if ((isSelecting && cropStep === 'drag') || (isPolyActive && polyStep === 'drag')) {
        updateSelectionBox();
    } else if (isSelecting && cropStep === 'adjust') {
        updateCropAdjustUI();
    } else if (isPolyActive && polyStep === 'adjust') {
        updatePolyOverlayUI();
    }
}, true);

function guardMinimapPointerEvents() {
    const sidebar = document.getElementById('nav-sidebar');
    const trigger = document.getElementById('nav-trigger');
    if (!sidebar || !trigger) return;

    sidebar.style.setProperty('pointer-events', 'none', 'important');
    trigger.style.setProperty('pointer-events', 'none', 'important');

    const restorePointerEvents = () => {
        if (sidebar) sidebar.style.removeProperty('pointer-events');
        if (trigger) trigger.style.removeProperty('pointer-events');
        window.removeEventListener('mousemove', onMouseMove);
    };

    const onMouseMove = (e) => {
        if (e.clientX < window.innerWidth - 120) {
            restorePointerEvents();
        }
    };

    window.addEventListener('mousemove', onMouseMove);
    setTimeout(restorePointerEvents, 1500);
}

async function endCropCapture(rect) {
    if (!isSelecting) return;
    stopAutoScrollLoop();
    hideLoupe();
    cropStep = 'none';
    cropDocRect = null;
    activeCropHandle = null;
    activeCropEdge = null;
    cropEdgeOrigDocRect = null;
    isCropDragging = false;
    isCropMoving = false;
    body.classList.remove('crop-resizing-ew', 'crop-resizing-ns');
    selectionBox.style.removeProperty('cursor');
    cropMoveOrigDocRect = null;
    selectionBox.classList.remove('adjusting');
    if (selectionSizeBadge) selectionSizeBadge.style.display = 'none';
    cropHandles.forEach(h => {
        if (h) {
            h.style.display = 'none';
            h.classList.remove('dragging');
        }
    });
    if (cropRatioToolbar) cropRatioToolbar.style.display = 'none';
    if (dropdownCropRatio) dropdownCropRatio.classList.remove('open');
    if (btnCropConfirm) btnCropConfirm.style.display = 'none';

    if (isCompareMode) {
        const leftAnchor = calculateCompareAnchor('left');
        const rightAnchor = calculateCompareAnchor('right');

        document.body.classList.add('selecting-transition');
        isSelecting = false;
        document.body.classList.remove('selecting');
        selectionBox.style.display = 'none';

        guardMinimapPointerEvents();
        animateCompareAnchor(leftAnchor, rightAnchor, 150);
        setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);

        if (rect && rect.width >= 5 && rect.height >= 5) {
            await captureHighRes(rect, "Crop");
        } else {
            showToast("캡처가 취소되었습니다.", "x");
        }
        return;
    }

    const anchor = calculateRealTimeAnchor();
    document.body.classList.add('selecting-transition');
    isSelecting = false;
    document.body.classList.remove('selecting');
    selectionBox.style.display = 'none';

    guardMinimapPointerEvents();
    animateScrollAnchor(anchor, 150);
    setTimeout(() => { document.body.classList.remove('selecting-transition'); }, 150);

    if (rect && rect.width >= 5 && rect.height >= 5) {
        await captureHighRes(rect, "Crop");
    } else {
        showToast("캡처가 취소되었습니다.", "x");
    }
}

async function captureHighRes(rect, type) {
    const btn = (type === "Crop") ? document.getElementById('btn-crop-capture') : document.getElementById('btn-capture');
    const originalBtnHTML = btn.innerHTML;

    try {
        btn.innerHTML = `${ICON_MAP.loader}<span>고화질 추출 중...</span>`;
        [menuBtn, pageIndicator].forEach(el => el.style.visibility = 'hidden');

        let captureContainer;
        if (isCompareMode && containerRight) {
            const rightBounds = containerRight.getBoundingClientRect();
            const rectCenter = (rect.left + rect.right) / 2;
            captureContainer = (rectCenter >= rightBounds.left) ? containerRight : container;
        } else {
            captureContainer = container || document.body;
        }

        const allPages = Array.from(captureContainer.querySelectorAll('.webtoon-page'));
        const pages = allPages.filter(p => p.offsetParent !== null || p.style.display !== 'none');
        if (pages.length === 0) throw new Error("이미지가 없습니다.");

        const pagesRects = pages.map(p => {
            if (p.dataset.isStripped === '1') return p.getBoundingClientRect();
            const img = p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image');
            return img ? img.getBoundingClientRect() : p.getBoundingClientRect();
        });
        const imgBounds = getCaptureBoundsFromPages(captureContainer, pagesRects);

        const finalLeft = Math.max(rect.left, imgBounds.left);
        const finalRight = Math.min(rect.right, imgBounds.right);
        const finalTop = Math.max(rect.top, imgBounds.top);
        const finalBottom = Math.min(rect.bottom, imgBounds.bottom);
        const finalWidth = finalRight - finalLeft;
        const finalHeight = finalBottom - finalTop;

        if (finalWidth <= 0 || finalHeight <= 0) {
            showToast("캡처할 영역이 이미지 바깥입니다.", "alert");
            return;
        }

        const firstVisiblePage = pages.find(p => {
            const r = p.dataset.isStripped === '1'
                ? p.getBoundingClientRect()
                : ((p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image'))?.getBoundingClientRect());
            if (!r) return false;
            return r.right > finalLeft && r.left < finalRight && r.bottom > finalTop && r.top < finalBottom;
        }) || pages[0];

        const firstIsStripped = firstVisiblePage.dataset.isStripped === '1';
        const firstVisibleImg = firstVisiblePage.querySelector('.seamless-canvas') || firstVisiblePage.querySelector('.viewer-image');
        const firstRect = firstIsStripped
            ? firstVisiblePage.getBoundingClientRect()
            : (firstVisibleImg ? firstVisibleImg.getBoundingClientRect() : null);
        const firstNw = firstVisibleImg
            ? (parseInt((firstIsStripped ? firstVisiblePage.dataset.origWidth : firstVisibleImg.dataset.origWidth) || '0', 10) || firstVisibleImg.naturalWidth || firstVisibleImg.width)
            : 1;
        const firstNh = firstVisibleImg
            ? (parseInt((firstIsStripped ? firstVisiblePage.dataset.origHeight : firstVisibleImg.dataset.origHeight) || '0', 10) || firstVisibleImg.naturalHeight || firstVisibleImg.height)
            : 1;
        const scaleRatioX = firstRect && firstRect.width > 0 ? (firstNw / firstRect.width) : 1;
        const scaleRatioY = firstRect && firstRect.height > 0 ? (firstNh / firstRect.height) : scaleRatioX;

        const outWidth = Math.max(1, Math.round(finalWidth * scaleRatioX));
        const outHeight = Math.max(1, Math.round(finalHeight * scaleRatioY));
        const format = currentCaptureFormat || "png";
        const now = new Date();
        const timestamp = now.toISOString().slice(0, 10).replace(/-/g, '') + "_" +
                          now.getHours().toString().padStart(2, '0') +
                          now.getMinutes().toString().padStart(2, '0') +
                          now.getSeconds().toString().padStart(2, '0');
        const fileExt = format === "jpeg" ? "jpg" : format;
        const filename = `Webtoon_${type}_${timestamp}.${fileExt}`;

        const api = getViewerAPI();
        if (api && typeof api.captureOriginalRegion === 'function') {
            const slices = [];
            let canUseBackend = true;
            for (let i = 0; i < pages.length; i++) {
                const page = pages[i];
                const pRect = pagesRects[i];
                const intersectTop = Math.max(finalTop, pRect.top);
                const intersectBottom = Math.min(finalBottom, pRect.bottom);
                const intersectLeft = Math.max(finalLeft, pRect.left);
                const intersectRight = Math.min(finalRight, pRect.right);
                if (intersectTop >= intersectBottom || intersectLeft >= intersectRight) continue;

                if (page.querySelector('.seamless-canvas') || !page.dataset.rawPath) {
                    canUseBackend = false;
                    break;
                }
                const imgEl = page.querySelector('.viewer-image');
                if (!imgEl || pRect.width <= 0 || pRect.height <= 0) continue;

                const relX = Math.max(0, finalLeft - pRect.left);
                const relY = intersectTop - pRect.top;
                const clampedLeft = Math.max(finalLeft, pRect.left);
                const clampedRight = Math.min(finalRight, pRect.right);
                const relW = clampedRight - clampedLeft;
                const relH = intersectBottom - intersectTop;
                if (relW <= 0 || relH <= 0) continue;

                const destX = Math.round(Math.max(0, pRect.left - finalLeft) * scaleRatioX);
                const destY = Math.round((intersectTop - finalTop) * scaleRatioY);
                const destW = Math.round(relW * scaleRatioX);
                const destH = Math.round((intersectBottom - finalTop) * scaleRatioY) - destY;
                if (destW <= 0 || destH <= 0) continue;

                slices.push({
                    rawPath: page.dataset.rawPath,
                    srcX: relX / pRect.width,
                    srcY: relY / pRect.height,
                    srcW: relW / pRect.width,
                    srcH: relH / pRect.height,
                    destX, destY, destW, destH
                });
            }

            if (canUseBackend && slices.length > 0) {
                const success = await api.captureOriginalRegion({
                    width: outWidth,
                    height: outHeight,
                    format,
                    filename,
                    slices
                });
                if (success) {
                    const msg = isCaptureClipboardEnabled ? "캡쳐 완료! (클립보드 복사됨)" : "캡쳐 완료!";
                    showToast(msg, "camera");
                    return;
                }
            }
        }

        const canvas = document.createElement('canvas');
        canvas.width = outWidth;
        canvas.height = outHeight;
        const ctx = canvas.getContext('2d');

        for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            const pRect = pagesRects[i];
            const intersectTop = Math.max(finalTop, pRect.top);
            const intersectBottom = Math.min(finalBottom, pRect.bottom);
            const intersectLeft = Math.max(finalLeft, pRect.left);
            const intersectRight = Math.min(finalRight, pRect.right);

            if (intersectTop < intersectBottom && intersectLeft < intersectRight) {
                const imgEl = page.querySelector('.seamless-canvas') || page.querySelector('.viewer-image');
                if (!imgEl || !imgEl.offsetWidth) continue;

                const relX = Math.max(0, finalLeft - pRect.left);
                const relY = intersectTop - pRect.top;
                const clampedLeft = Math.max(finalLeft, pRect.left);
                const clampedRight = Math.min(finalRight, pRect.right);
                const relW = clampedRight - clampedLeft;
                const relH = intersectBottom - intersectTop;

                if (relW <= 0) continue;

                const imgNw = imgEl.naturalWidth || imgEl.width;
                const imgNh = imgEl.naturalHeight || imgEl.height;
                const scaleX = imgNw / (pRect.width || imgEl.offsetWidth);
                const scaleY = imgNh / (pRect.height || imgEl.offsetHeight);
                const srcX = relX * scaleX;
                const srcY = relY * scaleY;
                const srcW = relW * scaleX;
                const srcH = relH * scaleY;

                const destX = Math.round(Math.max(0, pRect.left - finalLeft) * scaleRatioX);
                const destY = Math.round((intersectTop - finalTop) * scaleRatioY);
                const destW = Math.round(relW * scaleRatioX);
                const destH = Math.round((intersectBottom - finalTop) * scaleRatioY) - destY;

                ctx.drawImage(imgEl, srcX, srcY, srcW, srcH, destX, destY, destW, destH);
            }
        }

        const mimeType = format === "jpeg" ? "image/jpeg" : `image/${format}`;
        const dataUrl = canvas.toDataURL(mimeType);

        if (isCaptureClipboardEnabled) {
            copyDataUrlToClipboard(dataUrl);
        }

        if (api) {
            const success = await api.saveImage(dataUrl, filename);
            if (success) {
                const msg = isCaptureClipboardEnabled ? "캡쳐 완료! (클립보드 복사됨)" : "캡쳐 완료!";
                showToast(msg, "camera");
            } else {
                showToast("저장에 실패했습니다.", "x");
            }
        }
    } catch (err) {
        console.error("고화질 캡처 실패:", err);
        showToast("캡처 중 오류가 발생했습니다.", "alert");
    } finally {
        btn.innerHTML = originalBtnHTML;
        [menuBtn, pageIndicator].forEach(el => el.style.visibility = 'visible');
    }
}

async function capturePolygonHighRes(screenPoints, type = "Poly") {
    const btn = document.getElementById('btn-poly-capture') || document.getElementById('btn-crop-capture');
    const originalBtnHTML = btn ? btn.innerHTML : "";

    try {
        if (btn) btn.innerHTML = `${ICON_MAP.loader}<span>자유형 고화질 추출 중...</span>`;
        [menuBtn, pageIndicator].forEach(el => el.style.visibility = 'hidden');

        const minX = Math.min(...screenPoints.map(p => p.x));
        const maxX = Math.max(...screenPoints.map(p => p.x));
        const minY = Math.min(...screenPoints.map(p => p.y));
        const maxY = Math.max(...screenPoints.map(p => p.y));

        let captureContainer;
        if (isCompareMode && containerRight) {
            const rightBounds = containerRight.getBoundingClientRect();
            const rectCenter = (minX + maxX) / 2;
            captureContainer = (rectCenter >= rightBounds.left) ? containerRight : container;
        } else {
            captureContainer = container || document.body;
        }

        const allPages = Array.from(captureContainer.querySelectorAll('.webtoon-page'));
        const pages = allPages.filter(p => p.offsetParent !== null || p.style.display !== 'none');
        if (pages.length === 0) throw new Error("이미지가 없습니다.");

        const pagesRects = pages.map(p => {
            if (p.dataset.isStripped === '1') return p.getBoundingClientRect();
            const img = p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image');
            return img ? img.getBoundingClientRect() : p.getBoundingClientRect();
        });
        const imgBounds = getCaptureBoundsFromPages(captureContainer, pagesRects);

        const finalLeft = Math.max(minX, imgBounds.left);
        const finalRight = Math.min(maxX, imgBounds.right);
        const finalTop = Math.max(minY, imgBounds.top);
        const finalBottom = Math.min(maxY, imgBounds.bottom);
        const finalWidth = finalRight - finalLeft;
        const finalHeight = finalBottom - finalTop;

        if (finalWidth <= 0 || finalHeight <= 0) {
            showToast("캡처할 영역이 이미지 바깥입니다.", "alert");
            return;
        }

        const firstVisiblePage = pages.find(p => {
            const r = p.dataset.isStripped === '1'
                ? p.getBoundingClientRect()
                : ((p.querySelector('.seamless-canvas') || p.querySelector('.viewer-image'))?.getBoundingClientRect());
            if (!r) return false;
            return r.right > finalLeft && r.left < finalRight && r.bottom > finalTop && r.top < finalBottom;
        }) || pages[0];

        const firstIsStripped = firstVisiblePage.dataset.isStripped === '1';
        const firstVisibleImg = firstVisiblePage.querySelector('.seamless-canvas') || firstVisiblePage.querySelector('.viewer-image');
        const firstRect = firstIsStripped
            ? firstVisiblePage.getBoundingClientRect()
            : (firstVisibleImg ? firstVisibleImg.getBoundingClientRect() : null);
        const firstNw = firstVisibleImg
            ? (parseInt((firstIsStripped ? firstVisiblePage.dataset.origWidth : firstVisibleImg.dataset.origWidth) || '0', 10) || firstVisibleImg.naturalWidth || firstVisibleImg.width)
            : 1;
        const firstNh = firstVisibleImg
            ? (parseInt((firstIsStripped ? firstVisiblePage.dataset.origHeight : firstVisibleImg.dataset.origHeight) || '0', 10) || firstVisibleImg.naturalHeight || firstVisibleImg.height)
            : 1;
        const scaleRatioX = firstRect && firstRect.width > 0 ? (firstNw / firstRect.width) : 1;
        const scaleRatioY = firstRect && firstRect.height > 0 ? (firstNh / firstRect.height) : scaleRatioX;

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(finalWidth * scaleRatioX);
        canvas.height = Math.round(finalHeight * scaleRatioY);
        const ctx = canvas.getContext('2d');

        ctx.save();
        ctx.beginPath();
        screenPoints.forEach((p, idx) => {
            const cx = (p.x - finalLeft) * scaleRatioX;
            const cy = (p.y - finalTop) * scaleRatioY;
            if (idx === 0) {
                ctx.moveTo(cx, cy);
            } else {
                ctx.lineTo(cx, cy);
            }
        });
        ctx.closePath();
        ctx.clip();

        const api = getViewerAPI();
        for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            const pRect = pagesRects[i];
            const intersectTop = Math.max(finalTop, pRect.top);
            const intersectBottom = Math.min(finalBottom, pRect.bottom);
            const intersectLeft = Math.max(finalLeft, pRect.left);
            const intersectRight = Math.min(finalRight, pRect.right);

            if (intersectTop < intersectBottom && intersectLeft < intersectRight) {
                const imgEl = page.querySelector('.seamless-canvas') || page.querySelector('.viewer-image');
                if (!imgEl || !imgEl.offsetWidth) continue;

                let drawSource = imgEl;
                if (imgEl.tagName === 'IMG' && page.dataset.rawPath && api &&
                    (page.dataset.isStripped === '1' || !imgEl.src || imgEl.src.includes('?w=') || imgEl.src.includes('&h='))) {
                    const origUrl = await api.getImageData(page.dataset.rawPath);
                    if (origUrl) {
                        const tmpImg = new Image();
                        tmpImg.src = origUrl;
                        await new Promise((resolve) => {
                            if (typeof tmpImg.decode === 'function') {
                                tmpImg.decode().then(resolve).catch(resolve);
                            } else {
                                tmpImg.onload = resolve;
                                tmpImg.onerror = resolve;
                            }
                        });
                        if (tmpImg.naturalWidth > 0) drawSource = tmpImg;
                    }
                }

                const relX = Math.max(0, finalLeft - pRect.left);
                const relY = intersectTop - pRect.top;
                const clampedLeft = Math.max(finalLeft, pRect.left);
                const clampedRight = Math.min(finalRight, pRect.right);
                const relW = clampedRight - clampedLeft;
                const relH = intersectBottom - intersectTop;

                if (relW <= 0) continue;

                const imgNw = drawSource.naturalWidth || drawSource.width;
                const imgNh = drawSource.naturalHeight || drawSource.height;
                const scaleX = imgNw / (pRect.width || imgEl.offsetWidth);
                const scaleY = imgNh / (pRect.height || imgEl.offsetHeight);
                const srcX = relX * scaleX;
                const srcY = relY * scaleY;
                const srcW = relW * scaleX;
                const srcH = relH * scaleY;

                const destX = Math.round(Math.max(0, pRect.left - finalLeft) * scaleRatioX);
                const destY = Math.round((intersectTop - finalTop) * scaleRatioY);
                const destW = Math.round(relW * scaleRatioX);
                const destH = Math.round((intersectBottom - finalTop) * scaleRatioY) - destY;

                ctx.drawImage(drawSource, srcX, srcY, srcW, srcH, destX, destY, destW, destH);
            }
        }
        ctx.restore();

        const format = currentCaptureFormat || "png";
        const mimeType = format === "jpeg" ? "image/jpeg" : `image/${format}`;
        const dataUrl = canvas.toDataURL(mimeType);

        const now = new Date();
        const timestamp = now.toISOString().slice(0, 10).replace(/-/g, '') + "_" +
                          now.getHours().toString().padStart(2, '0') +
                          now.getMinutes().toString().padStart(2, '0') +
                          now.getSeconds().toString().padStart(2, '0');

        const fileExt = format === "jpeg" ? "jpg" : format;
        const filename = `Webtoon_${type}_${timestamp}.${fileExt}`;

        if (isCaptureClipboardEnabled) {
            copyDataUrlToClipboard(dataUrl);
        }

        if (api) {
            const success = await api.saveImage(dataUrl, filename);
            if (success) {
                const msg = isCaptureClipboardEnabled ? "자유형 캡쳐 완료! (클립보드 복사됨)" : "자유형 캡쳐 완료!";
                showToast(msg, "camera");
            } else {
                showToast("저장에 실패했습니다.", "x");
            }
        }
    } catch (err) {
        console.error("자유형 고화질 캡처 실패:", err);
        showToast("캡처 중 오류가 발생했습니다.", "alert");
    } finally {
        if (btn) btn.innerHTML = originalBtnHTML;
        [menuBtn, pageIndicator].forEach(el => el.style.visibility = 'visible');
    }
}

window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && isPolyActive && polyStep === 'adjust') {
        e.preventDefault();
        confirmPolyCapture();
        return;
    }

    if (e.key === 'Escape') {
        hideLoupe();
        if (isPolyActive) {
            cancelPolyCapture();
        } else if (isSelecting) {
            endCropCapture(null);
        }
    }
});
