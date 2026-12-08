// ============================================================
//  이미지 가상화, 선디코딩, LRU 캐시 및 심리스 렌더링 엔진
// ============================================================

const preloadQueue = []; // { index, file, wrapper, img, thumbImg } 로딩 대기 큐
let activeLoads = 0;
const MAX_CONCURRENT_LOADS = 2;

const THUMB_TARGET_WIDTH = 200;
const STRIP_SPLIT_THRESHOLD = 6000; // 세로 6000px 초과 + 세로 비율 2.5배 이상 초장문 웹툰만 2560px 스트립 분할
const STRIP_MIN_ASPECT_RATIO = 2.5;
const STRIP_SLICE_HEIGHT = 2560;
const VIRTUAL_MAX_DECODED_BYTES = 512 * 1024 * 1024; // ~512MB RGBA 비트맵 예산 (초장문 10000px+ 대응)
const VIRTUAL_PREFETCH_AHEAD = 8;
const VIRTUAL_PREFETCH_BEHIND = 3;
const VIRTUAL_UNLOAD_MARGIN = 15; // ±15장/스트립 이내는 언로드하지 않음 (히스테리시스)
const VIRTUAL_CONCURRENCY = 6;

function triggerBackgroundLoad() {
    if (activeLoads >= MAX_CONCURRENT_LOADS || preloadQueue.length === 0) return;

    const item = preloadQueue.shift();
    if (!item) return;

    if (item.wrapper.dataset.loadState !== 'pending') {
        triggerBackgroundLoad();
        return;
    }

    loadSingleImage(item, () => {
        triggerBackgroundLoad();
    });

    triggerBackgroundLoad();
}

function loadSingleImage(item, callback) {
    const { wrapper, img, thumbImg, file } = item;

    wrapper.dataset.loadState = 'loading';
    activeLoads++;

    const api = getViewerAPI();
    if (api) {
        api.getImageData(file.rawPath).then(dataUrl => {
            if (dataUrl) {
                img.onload = () => {
                    if (img.naturalWidth > 0) {
                        img.dataset.ratio = img.naturalHeight / img.naturalWidth;
                    }
                    applyOriginalZoomToImage(img);
                    wrapper.classList.remove('skeleton');
                    wrapper.classList.add('loaded');
                    wrapper.dataset.loadState = 'loaded';
                };
                img.src = dataUrl;
                if (thumbImg) thumbImg.src = dataUrl;
            } else {
                wrapper.classList.remove('skeleton');
                wrapper.dataset.loadState = 'failed';
            }
            activeLoads--;
            if (callback) callback();
        }).catch(err => {
            console.error("이미지 로드 오류:", err);
            wrapper.classList.remove('skeleton');
            wrapper.dataset.loadState = 'failed';
            activeLoads--;
            if (callback) callback();
        });
    } else {
        activeLoads--;
        if (callback) callback();
    }
}

function applySeamlessEngine(vContainer) {
    if (!vContainer) return;
    // 네이티브 서브픽셀 밀착이 기본 적용되어 있으므로 캔버스 오버헤드 없이 순수 DOM으로 초경량 렌더링 유지
}

function applySeamlessEngineAll() {
    if (container) applySeamlessEngine(container);
    if (containerRight) applySeamlessEngine(containerRight);
}

function buildMediaUrl(baseUrl, targetWidth, stripY, stripH) {
    if (!baseUrl || !baseUrl.startsWith('/local-media/')) return baseUrl || '';
    const params = [];
    if (targetWidth && targetWidth > 0) params.push(`w=${Math.round(targetWidth)}`);
    if (stripH && stripH > 0) {
        params.push(`y=${Math.max(0, Math.round(stripY || 0))}`);
        params.push(`h=${Math.round(stripH)}`);
    }
    return params.length > 0 ? `${baseUrl}?${params.join('&')}` : baseUrl;
}

function getDisplayTargetWidth() {
    if (body.classList.contains('view-mode-original')) return 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const baseW = Math.max(window.innerWidth || 1200, 800);
    return Math.min(2000, Math.max(1200, Math.round(baseW * dpr)));
}

function createImageVirtualizer(vContainer, navSidebarEl, items, loadGenKey, myLoadGen, onInitialSettled, thumbItems) {
    if (vContainer._virtualizer && typeof vContainer._virtualizer.destroy === 'function') {
        vContainer._virtualizer.destroy();
    }

    const isRight = vContainer === containerRight;
    const loadedMap = new Map(); // slotIdx -> { item, estBytes, lastUsed }
    let totalLoadedBytes = 0;
    let activeCount = 0;
    let visibleLoadingCount = 0;
    let destroyed = false;
    let lastScrollPos = 0;
    let scrollDir = 1; // +1: 아래/오른쪽, -1: 위/왼쪽
    let rafId = 0;
    let initialDone = false;
    const urlCache = new Map(); // rawPath -> baseUrl

    async function resolveBaseUrl(item) {
        const key = item.file.rawPath;
        if (urlCache.has(key)) return urlCache.get(key);
        const api = getViewerAPI();
        if (!api) return '';
        const baseUrl = await api.getImageData(key);
        if (baseUrl) urlCache.set(key, baseUrl);
        return baseUrl || '';
    }

    function isStitchedProtected(wrapper) {
        return wrapper.style.display === 'none' || !!wrapper.querySelector('.seamless-canvas');
    }

    function getScrollPos() {
        if (isRight) return containerRight ? containerRight.scrollTop : 0;
        if (isCompareMode) return container ? container.scrollTop : 0;
        if (isHorizontalMode || isTwoPageMode) return container ? container.scrollLeft : 0;
        return window.pageYOffset || document.documentElement.scrollTop || 0;
    }

    function findVisibleRange() {
        const total = items.length;
        if (total === 0) return [0, -1];
        const isHoriz = !isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode);
        const vpRect = (isRight && containerRight)
            ? containerRight.getBoundingClientRect()
            : ((isCompareMode || isHoriz) && container
                ? container.getBoundingClientRect()
                : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth });

        let first = -1;
        let last = -1;
        for (let i = 0; i < total; i++) {
            const it = items[i];
            const w = it.wrapper;
            if (w.style.display === 'none') continue;
            const r = (it.stripH > 0 ? it.img : w).getBoundingClientRect();
            const inView = isHoriz
                ? (r.right >= vpRect.left - 300 && r.left <= vpRect.right + 300)
                : (r.bottom >= vpRect.top - 1800 && r.top <= vpRect.bottom + 1800);
            if (inView) {
                if (first === -1) first = i;
                last = i;
            } else if (first !== -1) {
                break;
            }
        }
        if (first === -1) return [0, Math.min(total - 1, 2)];
        return [first, last];
    }

    function evictLRU(visStart, visEnd) {
        if (totalLoadedBytes <= VIRTUAL_MAX_DECODED_BYTES) return;
        const candidates = [];
        for (const [idx, entry] of loadedMap.entries()) {
            if (idx >= visStart - VIRTUAL_UNLOAD_MARGIN && idx <= visEnd + VIRTUAL_UNLOAD_MARGIN) continue;
            if (isStitchedProtected(entry.item.wrapper)) continue;
            candidates.push([idx, entry]);
        }
        candidates.sort((a, b) => a[1].lastUsed - b[1].lastUsed);

        for (const [idx, entry] of candidates) {
            if (totalLoadedBytes <= VIRTUAL_MAX_DECODED_BYTES * 0.8) break;
            const { wrapper, img } = entry.item;
            const nw = parseInt(img.dataset.origWidth || '0', 10) || img.naturalWidth;
            const nh = parseInt(img.dataset.origHeight || '0', 10) || img.naturalHeight;
            if (nw > 0 && nh > 0) {
                const ar = `${nw} / ${nh}`;
                img.style.aspectRatio = ar;
                if (!entry.item.stripH && !(!isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode))) {
                    wrapper.style.aspectRatio = ar;
                }
            }
            img.style.visibility = 'hidden';
            img.removeAttribute('src');
            img.dataset.loadState = 'unloaded';
            img.dataset.loadedWidth = '';
            if (!entry.item.stripH) {
                wrapper.dataset.loadState = 'unloaded';
                wrapper.dataset.loadedWidth = '';
            }
            totalLoadedBytes = Math.max(0, totalLoadedBytes - entry.estBytes);
            loadedMap.delete(idx);
        }
    }

    async function loadPage(item, targetW, isVisiblePriority, onDone) {
        const { wrapper, img, stripY, stripH } = item;
        if (destroyed || window[loadGenKey] !== myLoadGen) {
            onDone();
            return;
        }
        img.dataset.loadState = 'loading';
        if (!stripH) wrapper.dataset.loadState = 'loading';
        activeCount++;
        if (isVisiblePriority) visibleLoadingCount++;
        try {
            const baseUrl = await resolveBaseUrl(item);
            if (destroyed || window[loadGenKey] !== myLoadGen || !baseUrl) {
                wrapper.classList.remove('skeleton');
                img.dataset.loadState = baseUrl ? 'pending' : 'failed';
                if (!stripH) wrapper.dataset.loadState = img.dataset.loadState;
                return;
            }
            const url = buildMediaUrl(baseUrl, targetW, stripY, stripH);
            img.decoding = 'async';
            img.style.visibility = '';
            if (img.getAttribute('src') !== url) {
                img.src = url;
            }
            await new Promise((resolve) => {
                if (typeof img.decode === 'function') {
                    img.decode().then(resolve).catch(resolve);
                } else if (img.complete) {
                    resolve();
                } else {
                    img.onload = resolve;
                    img.onerror = resolve;
                }
            });
            if (destroyed || window[loadGenKey] !== myLoadGen) return;

            img.decoding = 'sync';
            const natW = img.naturalWidth || parseInt(img.dataset.origWidth || '0', 10);
            const natH = img.naturalHeight || parseInt(img.dataset.origHeight || '0', 10);
            if (natW > 0 && natH > 0) {
                if (!img.dataset.origWidth) img.dataset.origWidth = String(natW);
                if (!img.dataset.origHeight) img.dataset.origHeight = String(natH);
                img.dataset.ratio = String(natH / natW);
                const ar = `${natW} / ${natH}`;
                img.style.aspectRatio = ar;
                if (!stripH && !(!isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode))) {
                    wrapper.style.aspectRatio = ar;
                }
            }
            applyOriginalZoomToImage(img);
            applyHorizontalFitZoomToImage(img);
            wrapper.classList.remove('skeleton');
            wrapper.classList.add('loaded');
            img.dataset.loadState = 'loaded';
            img.dataset.loadedWidth = String(targetW);
            if (!stripH) {
                wrapper.dataset.loadState = 'loaded';
                wrapper.dataset.loadedWidth = String(targetW);
            }

            const estBytes = Math.max(1, (img.naturalWidth || natW || 1200) * (img.naturalHeight || natH || 1600) * 4);
            const prev = loadedMap.get(item.slotIndex);
            if (prev) totalLoadedBytes = Math.max(0, totalLoadedBytes - prev.estBytes);
            loadedMap.set(item.slotIndex, { item, estBytes, lastUsed: performance.now() });
            totalLoadedBytes += estBytes;
        } catch (err) {
            console.error("이미지 로드 오류:", err);
            wrapper.classList.remove('skeleton');
            img.dataset.loadState = 'failed';
            if (!stripH) wrapper.dataset.loadState = 'failed';
        } finally {
            activeCount--;
            if (isVisiblePriority) visibleLoadingCount = Math.max(0, visibleLoadingCount - 1);
            onDone();
        }
    }

    function schedulePump() {
        if (destroyed || window[loadGenKey] !== myLoadGen) return;

        const [visStart, visEnd] = findVisibleRange();
        const targetW = getDisplayTargetWidth();
        const now = performance.now();

        for (let i = visStart; i <= visEnd; i++) {
            const entry = loadedMap.get(i);
            if (entry) entry.lastUsed = now;
        }

        const order = [];
        const seen = new Set();
        const pushIdx = (idx, isVis) => {
            if (idx < 0 || idx >= items.length || seen.has(idx)) return;
            seen.add(idx);
            order.push({ idx, isVis });
        };
        for (let i = visStart; i <= visEnd; i++) pushIdx(i, true);
        if (scrollDir >= 0) {
            for (let d = 1; d <= VIRTUAL_PREFETCH_AHEAD; d++) pushIdx(visEnd + d, false);
            for (let d = 1; d <= VIRTUAL_PREFETCH_BEHIND; d++) pushIdx(visStart - d, false);
        } else {
            for (let d = 1; d <= VIRTUAL_PREFETCH_AHEAD; d++) pushIdx(visStart - d, false);
            for (let d = 1; d <= VIRTUAL_PREFETCH_BEHIND; d++) pushIdx(visEnd + d, false);
        }

        const needsLoad = (item) => {
            const st = item.img.dataset.loadState;
            if (st === 'loading') return false;
            if (st === 'loaded' && item.img.dataset.loadedWidth === String(targetW)) return false;
            return true;
        };

        let started = false;
        for (const { idx, isVis } of order) {
            const limit = isVis ? (VIRTUAL_CONCURRENCY + 2) : VIRTUAL_CONCURRENCY;
            if (activeCount >= limit) {
                if (!isVis) break;
                continue;
            }
            const item = items[idx];
            if (!needsLoad(item)) continue;
            started = true;
            loadPage(item, targetW, isVis, () => {
                if (!initialDone) {
                    const [vs, ve] = findVisibleRange();
                    let allVisLoaded = true;
                    for (let k = vs; k <= ve; k++) {
                        if (items[k].img.dataset.loadState !== 'loaded' && items[k].img.dataset.loadState !== 'failed') {
                            allVisLoaded = false;
                            break;
                        }
                    }
                    if (allVisLoaded) {
                        initialDone = true;
                        if (typeof onInitialSettled === 'function') onInitialSettled();
                    }
                }
                const [vs2, ve2] = findVisibleRange();
                evictLRU(vs2, ve2);
                schedulePump();
                pumpThumbQueue();
            });
        }

        if (!started && !initialDone && activeCount === 0) {
            initialDone = true;
            if (typeof onInitialSettled === 'function') onInitialSettled();
            pumpThumbQueue();
        }
    }

    function onScroll() {
        if (destroyed || rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = 0;
            const cur = getScrollPos();
            if (cur !== lastScrollPos) {
                scrollDir = cur > lastScrollPos ? 1 : -1;
                lastScrollPos = cur;
            }
            schedulePump();
        });
    }

    const THUMB_CONCURRENCY = 6;
    const thumbQueue = [];
    let activeThumbLoads = 0;

    function pumpThumbQueue() {
        if (destroyed || !initialDone || visibleLoadingCount > 0 || window[loadGenKey] !== myLoadGen) return;
        while (activeThumbLoads < THUMB_CONCURRENCY && thumbQueue.length > 0 && visibleLoadingCount === 0) {
            const item = thumbQueue.shift();
            if (!item || !item.thumbImg || item.thumbImg.dataset.thumbLoaded === 'done') continue;
            activeThumbLoads++;
            resolveBaseUrl(item).then((baseUrl) => {
                if (destroyed || window[loadGenKey] !== myLoadGen || !baseUrl) {
                    activeThumbLoads--;
                    pumpThumbQueue();
                    return;
                }
                const tImg = item.thumbImg;
                tImg.decoding = 'async';
                const done = () => {
                    tImg.dataset.thumbLoaded = 'done';
                    tImg.onload = null;
                    tImg.onerror = null;
                    activeThumbLoads--;
                    pumpThumbQueue();
                };
                tImg.onload = done;
                tImg.onerror = done;
                tImg.src = buildMediaUrl(baseUrl, THUMB_TARGET_WIDTH);
            }).catch(() => {
                activeThumbLoads--;
                pumpThumbQueue();
            });
        }
    }

    const thumbList = thumbItems || items;
    let thumbObserver = null;
    if (!isRight && navSidebarEl) {
        thumbObserver = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const idx = parseInt(entry.target.dataset.idx || '-1', 10);
                const item = thumbList[idx];
                if (!item || !item.thumbImg || item.thumbImg.dataset.thumbLoaded) continue;
                item.thumbImg.dataset.thumbLoaded = 'queued';
                thumbObserver.unobserve(entry.target);
                thumbQueue.push(item);
            }
            pumpThumbQueue();
        }, { root: navSidebarEl, rootMargin: '200px 400px' });

        thumbList.forEach((item) => {
            if (item.thumbItem) thumbObserver.observe(item.thumbItem);
        });
    }

    let resizePumpTimer = null;
    function onResize() {
        if (destroyed) return;
        clearTimeout(resizePumpTimer);
        resizePumpTimer = setTimeout(() => {
            resizePumpTimer = null;
            if (!destroyed) schedulePump();
        }, 140);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    if (vContainer) vContainer.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    const api = {
        pump: schedulePump,
        refreshForViewMode: () => schedulePump(),
        destroy: () => {
            destroyed = true;
            if (rafId) cancelAnimationFrame(rafId);
            if (resizePumpTimer) clearTimeout(resizePumpTimer);
            window.removeEventListener('scroll', onScroll);
            if (vContainer) vContainer.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onResize);
            if (thumbObserver) thumbObserver.disconnect();
            loadedMap.clear();
        }
    };
    vContainer._virtualizer = api;
    schedulePump();
    return api;
}

function refreshLoadedImagesForViewMode() {
    if (container && container._virtualizer) container._virtualizer.refreshForViewMode();
    if (containerRight && containerRight._virtualizer) containerRight._virtualizer.refreshForViewMode();
}
