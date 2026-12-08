// ============================================================
//  미니맵 사이드바, 뷰포트 인디케이터, 페이지 인디케이터
// ============================================================

function isBottomMinimapMode() {
    return (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) && !isCompareMode;
}

function updatePageIndicator(curr) {
    if (pageIndicator) pageIndicator.textContent = `${curr} / ${totalFiles}`;
}

function updateMinimapUI(enabled) {
    const trigger = document.getElementById('nav-trigger');
    const sidebar = document.getElementById('nav-sidebar');
    const scrollRow = document.getElementById('minimap-scroll-row');
    const useRow = document.getElementById('minimap-use-row');

    if (scrollRow) {
        scrollRow.style.setProperty('display', enabled ? 'flex' : 'none', 'important');
    }
    if (useRow) {
        useRow.style.setProperty('border-bottom', 'none', 'important');
    }

    const hasImages = document.body.classList.contains('has-images');

    if (enabled && hasImages) {
        trigger.style.setProperty('display', 'block', 'important');
        sidebar.style.removeProperty('transform');

        body.classList.toggle('minimap-pinned', isMinimapPinned);

        let pinBtn = document.getElementById('btn-pin-minimap');
        if (!pinBtn) {
            pinBtn = document.createElement('button');
            pinBtn.id = 'btn-pin-minimap';
            pinBtn.title = isMinimapPinned ? "미니맵 고정 해제" : "미니맵 고정";

            if (isMinimapPinned) {
                pinBtn.classList.add('pinned');
                pinBtn.innerHTML = ICON_MAP.pin;
            } else {
                pinBtn.innerHTML = ICON_MAP.pinOff;
            }

            if (sidebar.firstChild) {
                sidebar.insertBefore(pinBtn, sidebar.firstChild);
            } else {
                sidebar.appendChild(pinBtn);
            }

            pinBtn.onclick = (e) => {
                e.stopPropagation();

                const savedAnchor = getGlobalScrollAnchor();
                body.classList.add('no-transition');

                isMinimapPinned = !isMinimapPinned;
                body.classList.toggle('minimap-pinned', isMinimapPinned);
                if (typeof syncSettingsScrollHeight === 'function' && settingsPanel && settingsPanel.classList.contains('show')) {
                    syncSettingsScrollHeight();
                }
                pinBtn.classList.toggle('pinned', isMinimapPinned);

                const api = getViewerAPI();
                if (api) api.saveSettings({ app: { minimapPinned: isMinimapPinned } });

                if (isMinimapPinned) {
                    pinBtn.innerHTML = ICON_MAP.pin;
                    pinBtn.title = "미니맵 고정 해제";
                } else {
                    pinBtn.innerHTML = ICON_MAP.pinOff;
                    pinBtn.title = "미니맵 고정";
                }

                body.offsetHeight;
                restoreGlobalScrollAnchor(savedAnchor);

                setTimeout(() => {
                    body.classList.remove('no-transition');
                }, 50);

                setTimeout(updateMinimapViewportIndicator, 100);
            };
        }

        setTimeout(updateMinimapViewportIndicator, 50);
    } else {
        if (trigger) trigger.style.setProperty('display', 'none', 'important');
        if (sidebar) {
            const hideTransform = isBottomMinimapMode()
                ? 'translateY(100%)'
                : 'translateX(100%)';
            sidebar.style.setProperty('transform', hideTransform, 'important');
        }

        body.classList.remove('minimap-pinned');

        const pinBtn = document.getElementById('btn-pin-minimap');
        if (pinBtn) pinBtn.remove();

        updateMinimapViewportIndicator();
    }
}

function snapMinimapToActiveThumb(thumb) {
    if (!thumb || !isMinimapPageScrollEnabled) return;
    const sidebar = document.getElementById('nav-sidebar');
    if (!sidebar) return;

    if (isBottomMinimapMode()) {
        const thumbLeft = thumb.offsetLeft;
        const thumbRight = thumbLeft + thumb.offsetWidth;
        const viewLeft = sidebar.scrollLeft;
        const viewRight = viewLeft + sidebar.clientWidth;

        if (thumbRight > viewRight) {
            sidebar.scrollTo({
                left: Math.max(0, thumbLeft - 10),
                behavior: 'auto'
            });
        } else if (thumbLeft < viewLeft) {
            sidebar.scrollTo({
                left: Math.max(0, thumbRight - sidebar.clientWidth + 10),
                behavior: 'auto'
            });
        }
        return;
    }

    const thumbTop = thumb.offsetTop;
    const thumbBottom = thumbTop + thumb.offsetHeight;
    const viewTop = sidebar.scrollTop;
    const viewBottom = viewTop + sidebar.clientHeight;

    if (thumbBottom > viewBottom) {
        sidebar.scrollTo({
            top: Math.max(0, thumbTop - 10),
            behavior: 'auto'
        });
    } else if (thumbTop < viewTop) {
        sidebar.scrollTo({
            top: Math.max(0, thumbBottom - sidebar.clientHeight + 10),
            behavior: 'auto'
        });
    }
}

function updateMinimapViewportIndicator() {
    const sidebar = document.getElementById('nav-sidebar');
    if (!sidebar) return;

    const mainContainer = document.getElementById('viewer-container');
    if (!mainContainer) return;
    const pages = Array.from(mainContainer.querySelectorAll('.webtoon-page'));
    const thumbs = Array.from(sidebar.querySelectorAll('.nav-thumb-item'));

    const hasImages = document.body.classList.contains('has-images');
    if (!hasImages || !isMinimapEnabled || pages.length === 0 || thumbs.length === 0 || pages.length !== thumbs.length) {
        thumbs.forEach(thumb => {
            const overlay = thumb.querySelector('.thumb-viewport-overlay');
            if (overlay) overlay.style.opacity = '0';
        });
        return;
    }

    if (isTwoPageMode && !isCompareMode && mainContainer.clientWidth > 0) {
        const spreads = computeTwoPageSpreads(pages.length);
        const spreadIdx = Math.max(0, Math.min(spreads.length - 1, Math.round(mainContainer.scrollLeft / mainContainer.clientWidth)));
        const activePair = spreads[spreadIdx] || [0];
        const pairChanged = activePair.some(i => thumbs[i] && !thumbs[i].classList.contains('active'));
        thumbs.forEach((thumb, idx) => {
            const isActive = activePair.includes(idx);
            thumb.classList.toggle('active', isActive);
            let overlay = thumb.querySelector('.thumb-viewport-overlay');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.className = 'thumb-viewport-overlay';
                thumb.appendChild(overlay);
            }
            if (isActive) {
                overlay.style.top = '0%';
                overlay.style.height = '100%';
                overlay.style.opacity = '1';
            } else {
                overlay.style.opacity = '0';
            }
        });
        currentActiveThumb = thumbs[activePair[0]] || null;
        if (pairChanged && isMinimapPageScrollEnabled && !isHoveringSidebar) {
            if (activePair.length === 2 && thumbs[activePair[1]]) {
                snapMinimapToActiveThumb(thumbs[activePair[1]]);
            }
            if (thumbs[activePair[0]]) {
                snapMinimapToActiveThumb(thumbs[activePair[0]]);
            }
        }
        if (activePair.length === 2) {
            pageIndicator.textContent = `${activePair[0] + 1}-${activePair[1] + 1} / ${totalFiles}`;
        } else {
            updatePageIndicator(activePair[0] + 1);
        }
        return;
    }

    if (isHorizontalMode && !isCompareMode && mainContainer.clientWidth > 0) {
        const activeSliceIdx = Math.max(0, Math.min(pages.length - 1, Math.round(mainContainer.scrollLeft / mainContainer.clientWidth)));
        thumbs.forEach((thumb, idx) => {
            if (idx === activeSliceIdx) {
                if (!thumb.classList.contains('active')) {
                    thumbs.forEach(t => t.classList.remove('active'));
                    thumb.classList.add('active');
                    currentActiveThumb = thumb;
                    if (isMinimapPageScrollEnabled && !isHoveringSidebar) {
                        snapMinimapToActiveThumb(thumb);
                    }
                }
            }
            let overlay = thumb.querySelector('.thumb-viewport-overlay');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.className = 'thumb-viewport-overlay';
                thumb.appendChild(overlay);
            }
            if (idx === activeSliceIdx) {
                overlay.style.top = '0%';
                overlay.style.height = '100%';
                overlay.style.opacity = '1';
            } else {
                overlay.style.opacity = '0';
            }
        });
        updatePageIndicator(activeSliceIdx + 1);
        return;
    }

    const scrollY = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
    const viewportHeight = window.innerHeight;
    const scrollBottom = scrollY + viewportHeight;
    const screenCenterY = scrollY + (viewportHeight * 0.45);

    let currentHost = null;
    let currentHostRect = null;
    let currentHostTop = 0;
    let currentTotalChunkH = 0;
    let currentScale = 1;

    const pageOffsets = pages.map((page, idx) => {
        const isHiddenStitch = (page.style.display === 'none' && page.dataset.stitchOffsetY !== undefined);
        const hasCanvas = !!page.querySelector('.seamless-canvas');

        if (hasCanvas) {
            currentHost = page;
            currentHostRect = page.getBoundingClientRect();
            currentHostTop = currentHostRect.top + scrollY;
            currentTotalChunkH = parseFloat(page.dataset.stitchChunkHeight) || currentHostRect.height;
            currentScale = currentTotalChunkH > 0 ? (currentHostRect.height / currentTotalChunkH) : 1;
        }

        if (isHiddenStitch && currentHost) {
            const img = page.querySelector('img.viewer-image');
            const naturalH = img ? (img.naturalHeight || 0) : 0;
            const pageH = naturalH * currentScale;
            const offsetY = parseFloat(page.dataset.stitchOffsetY) || 0;
            const top = currentHostTop + (offsetY * currentScale);
            return { top, height: pageH, bottom: top + pageH, index: idx };
        } else if (hasCanvas && currentHost) {
            const img = page.querySelector('img.viewer-image');
            const naturalH = img ? (img.naturalHeight || 0) : 0;
            const pageH = naturalH * currentScale;
            const top = currentHostTop;
            return { top, height: pageH, bottom: top + pageH, index: idx };
        } else {
            const rect = page.getBoundingClientRect();
            const top = rect.top + scrollY;
            return { top, height: rect.height, bottom: top + rect.height, index: idx };
        }
    });

    let activeSliceIdx = 0;
    for (let i = 0; i < pageOffsets.length; i++) {
        const p = pageOffsets[i];
        if (screenCenterY >= p.top && screenCenterY <= p.bottom) {
            activeSliceIdx = i;
            break;
        } else if (screenCenterY < p.top && i > 0) {
            activeSliceIdx = i - 1;
            break;
        } else if (i === pageOffsets.length - 1) {
            activeSliceIdx = i;
        }
    }

    thumbs.forEach((thumb, idx) => {
        if (idx === activeSliceIdx) {
            if (!thumb.classList.contains('active')) {
                thumbs.forEach(t => t.classList.remove('active'));
                thumb.classList.add('active');
                currentActiveThumb = thumb;
                if (isMinimapPageScrollEnabled && !isHoveringSidebar) {
                    snapMinimapToActiveThumb(thumb);
                }
            }
        }
    });
    updatePageIndicator(activeSliceIdx + 1);

    for (let i = 0; i < pageOffsets.length; i++) {
        const page = pageOffsets[i];
        const thumb = thumbs[i];

        let overlay = thumb.querySelector('.thumb-viewport-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'thumb-viewport-overlay';
            thumb.appendChild(overlay);
        }

        const overlapTop = Math.max(page.top, scrollY);
        const overlapBottom = Math.min(page.bottom, scrollBottom);

        if (overlapTop < overlapBottom && page.height > 0) {
            const visibleTopPercent = (overlapTop - page.top) / page.height;
            const visibleBottomPercent = (overlapBottom - page.top) / page.height;

            const topPercent = visibleTopPercent * 100;
            const heightPercent = (visibleBottomPercent - visibleTopPercent) * 100;

            overlay.style.top = `${topPercent}%`;
            overlay.style.height = `${heightPercent}%`;
            overlay.style.opacity = '1';
        } else {
            overlay.style.opacity = '0';
        }
    }
}

let _minimapUpdatePending = false;
function queueMinimapUpdate() {
    if (_minimapUpdatePending) return;
    _minimapUpdatePending = true;
    requestAnimationFrame(() => {
        updateMinimapViewportIndicator();
        _minimapUpdatePending = false;
    });
}

window.addEventListener('scroll', queueMinimapUpdate, { passive: true });
window.addEventListener('resize', queueMinimapUpdate, { passive: true });

window.addEventListener('scroll', () => {
    saveScrollHistory();
    if (!isHoveringSidebar && currentActiveThumb) {
        snapMinimapToActiveThumb(currentActiveThumb);
    }
}, { passive: true });

if (container) {
    container.addEventListener('scroll', () => {
        if (isCompareMode) {
            saveScrollHistory();
        }
        if ((isHorizontalMode || isTwoPageMode) && !isCompareMode) {
            queueMinimapUpdate();
        }
        if (!isHoveringSidebar && currentActiveThumb) {
            snapMinimapToActiveThumb(currentActiveThumb);
        }
    }, { passive: true });
}

const observer = new IntersectionObserver((entries) => {
    if (isMinimapEnabled || (isSeamlessStitchingEnabled && body.classList.contains('spacing-collapsed'))) return;
    entries.forEach(e => {
        if (e.isIntersecting) {
            const idx = parseInt(e.target.dataset.fileIndex);
            document.querySelectorAll('.nav-thumb-item').forEach(el => el.classList.remove('active'));
            const thumb = document.getElementById(`thumb-${idx}`);
            if (thumb) {
                thumb.classList.add('active');
                currentActiveThumb = thumb;

                if (isMinimapPageScrollEnabled && !isHoveringSidebar) {
                    snapMinimapToActiveThumb(thumb);
                }
            }
            updatePageIndicator(idx + 1);
        }
    });
}, { rootMargin: '-40% 0px -60% 0px' });

function setupScrollObserver() {
    observer.disconnect();
    container.querySelectorAll('.webtoon-page').forEach(page => observer.observe(page));
}
