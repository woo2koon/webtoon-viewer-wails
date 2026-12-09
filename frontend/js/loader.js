// ============================================================
//  파일/폴더 열기, 드래그 앤 드롭, 이어보기, 최근 열기 기록
// ============================================================

let isOpenDialogActive = false;

async function triggerOpenDialog(type, side = 'left') {
    if (isOpenDialogActive) return;
    const api = getViewerAPI();
    if (api) {
        isOpenDialogActive = true;
        if (settingsPanel) settingsPanel.classList.remove('show');
        try {
            const result = (type === 'folder')
                ? await api.openFolderDialog()
                : await api.openFileDialog();
            if (result) {
                tLog(`📂 경로 선택 완료: ${result.folderPath} (영역: ${side})`);
                finalizePathAndRender(result, side);
            }
        } finally {
            isOpenDialogActive = false;
        }
    } else {
        tLog("⚠️ Wails viewerAPI를 찾을 수 없습니다.");
    }
}

function bindButton(id, type, side) {
    const btn = document.getElementById(id);
    if (btn) {
        btn.onclick = async (e) => {
            tLog(`🔘 버튼 클릭됨: ${id} (영역: ${side})`);
            e.preventDefault();
            e.stopImmediatePropagation();
            await triggerOpenDialog(type, side);
        };
    }
}

const btnConfigs = [
    { id: 'menu-folder-btn', type: 'folder', side: 'left' },
    { id: 'center-folder-btn', type: 'folder', side: 'left' },
    { id: 'menu-file-btn', type: 'file', side: 'left' },
    { id: 'center-file-btn', type: 'file', side: 'left' },
    { id: 'right-folder-btn', type: 'folder', side: 'right' },
    { id: 'right-file-btn', type: 'file', side: 'right' }
];

btnConfigs.forEach(config => {
    bindButton(config.id, config.type, config.side);
});

function resetRightPane() {
    rightCurrentFileKey = "";
    rightTotalFiles = 0;
    if (containerRight) {
        containerRight.classList.remove('has-images-right');
        containerRight.innerHTML = `
            <div id="message-box-right" class="message-box-compare">
                <div style="display:flex; flex-direction:column; gap:12px; align-items:center;">
                    <h3 style="color:var(--text-color); margin-bottom:10px;">비교 대상 웹툰 로드</h3>
                    <button id="right-file-btn" class="action-btn btn-primary" style="width:200px; padding: 10px 16px;">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                        <span>파일 열기 (오른쪽)</span>
                    </button>
                    <button id="right-folder-btn" class="action-btn btn-secondary" style="width:200px; padding: 10px 16px;">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                        <span>폴더 열기 (오른쪽)</span>
                    </button>
                </div>
            </div>
        `;
        bindButton('right-folder-btn', 'folder', 'right');
        bindButton('right-file-btn', 'file', 'right');
    }
    rightCreatedUrls.forEach(url => URL.revokeObjectURL(url));
    rightCreatedUrls = [];
}

function bindThumbItemClick(thumbItem, wrapper, img, index) {
    thumbItem.onclick = (e) => {
        document.querySelectorAll('.nav-thumb-item').forEach(el => el.classList.remove('active'));
        thumbItem.classList.add('active');

        let clickRatio = 0.5;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
        } else {
            const rect = thumbItem.getBoundingClientRect();
            const clickY = e.clientY - rect.top;
            clickRatio = rect.height > 0 ? Math.max(0, Math.min(1, clickY / rect.height)) : 0.5;
        }

        let targetScrollY;
        if (wrapper.style.display === 'none' && wrapper.dataset.stitchOffsetY !== undefined) {
            let prevVisible = wrapper.previousElementSibling;
            while (prevVisible && prevVisible.style.display === 'none') {
                prevVisible = prevVisible.previousElementSibling;
            }
            const host = prevVisible || wrapper;
            const hostRect = host.getBoundingClientRect();
            const hostTop = hostRect.top + (isCompareMode ? container.scrollTop : (window.pageYOffset || document.documentElement.scrollTop || 0));
            const totalChunkH = parseFloat(wrapper.dataset.stitchChunkHeight) || hostRect.height;
            const offsetY = parseFloat(wrapper.dataset.stitchOffsetY) || 0;
            const scale = hostRect.height / totalChunkH;
            const pageH = (img.naturalHeight || 0) * scale;
            targetScrollY = hostTop + (offsetY * scale) + clickRatio * pageH - (isCompareMode ? container.clientHeight / 2 : window.innerHeight / 2);
        } else {
            const imgRect = wrapper.getBoundingClientRect();
            const imgTop = imgRect.top + (isCompareMode ? container.scrollTop : (window.pageYOffset || document.documentElement.scrollTop || 0));
            const imgHeight = imgRect.height;
            targetScrollY = imgTop + clickRatio * imgHeight - (isCompareMode ? container.clientHeight / 2 : window.innerHeight / 2);
        }

        if (isCompareMode) {
            container.scrollTo({ top: targetScrollY, behavior: 'auto' });
        } else if (isTwoPageMode) {
            const sIdx = parseInt(wrapper.dataset.spreadIndex || '0', 10) || 0;
            const curSlot = container.clientWidth > 0 ? Math.round(container.scrollLeft / container.clientWidth) : -1;
            if (sIdx !== curSlot && typeof resetZoomForHorizontalPageChange === 'function') {
                resetZoomForHorizontalPageChange();
            }
            container.scrollTo({ left: sIdx * container.clientWidth, behavior: 'auto' });
            if (typeof setHorizAnchorIdx === 'function') setHorizAnchorIdx(sIdx);
        } else if (isHorizontalMode) {
            const curSlot = container.clientWidth > 0 ? Math.round(container.scrollLeft / container.clientWidth) : -1;
            if (index !== curSlot && typeof resetZoomForHorizontalPageChange === 'function') {
                resetZoomForHorizontalPageChange();
            }
            container.scrollTo({ left: index * container.clientWidth, behavior: 'auto' });
            if (typeof setHorizAnchorIdx === 'function') setHorizAnchorIdx(index);
        } else {
            window.scrollTo({ top: targetScrollY, behavior: 'auto' });
        }
    };
}

function finalizePathAndRender(result, side = 'left') {
    if (side === 'left') {
        addToRecentHistory(result);
    }
    const { folderPath, files, isZip, zipPath, fullPaths, dimensions } = result;

    let fileObjects;
    if (fullPaths && fullPaths.length === files.length) {
        fileObjects = files.map((fileName, idx) => {
            const dim = dimensions && dimensions[idx];
            return {
                name: fileName,
                rawPath: fullPaths[idx],
                origWidth: dim ? dim.w : 0,
                origHeight: dim ? dim.h : 0
            };
        });
    } else {
        fileObjects = files.map((fileName, idx) => {
            const fullPath = isZip ? `${zipPath}::${fileName}` : `${folderPath}/${fileName}`;
            const dim = dimensions && dimensions[idx];
            return {
                name: fileName,
                rawPath: fullPath,
                origWidth: dim ? dim.w : 0,
                origHeight: dim ? dim.h : 0
            };
        });
    }

    renderNativeFiles(fileObjects, folderPath, side);
    if (settingsPanel) settingsPanel.classList.remove('show');
}

async function renderNativeFiles(fileObjects, folderPath, side = 'left') {
    const isRight = side === 'right';
    const vContainer = isRight ? containerRight : container;
    const sidebarEl = document.getElementById('nav-sidebar');

    if (!vContainer) return;

    if (!fileObjects || fileObjects.length === 0) {
        showToast("인식 가능한 이미지 파일이 없습니다.", "alert");
        return;
    }

    const sideSuffix = isCompareMode ? ` (${side === 'left' ? '왼쪽' : '오른쪽'})` : '';
    showToast(`${fileObjects.length}개의 이미지를 불러옵니다.${sideSuffix}`, "camera");

    if (isRight) {
        if (containerRight) containerRight.scrollTop = 0;
    } else {
        if (isCompareMode) {
            if (container) container.scrollTop = 0;
        } else {
            if (container) container.scrollLeft = 0;
            if (typeof setHorizAnchorIdx === 'function') setHorizAnchorIdx(0);
            if (typeof resetVertAnchor === 'function') resetVertAnchor();
            window.scrollTo(0, 0);
        }
    }

    vContainer.innerHTML = '';
    if (!isRight) {
        if (sidebarEl) sidebarEl.innerHTML = '';
        currentFileKey = folderPath;
        totalFiles = fileObjects.length;
    } else {
        rightCurrentFileKey = folderPath;
        rightTotalFiles = fileObjects.length;
    }

    const loaderBar = document.getElementById('top-loading-bar');
    if (loaderBar) {
        loaderBar.style.opacity = '1';
        loaderBar.style.width = '0%';
    }
    const loadGenKey = isRight ? '_rightLoadGen' : '_leftLoadGen';
    window[loadGenKey] = (window[loadGenKey] || 0) + 1;
    const myLoadGen = window[loadGenKey];
    const pendingLoads = [];
    const thumbItems = [];
    const isHorizAtOpen = !isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode);

    for (const [index, file] of fileObjects.entries()) {
        const wrapper = document.createElement('div');
        wrapper.className = 'image-wrapper skeleton webtoon-page';
        wrapper.id = `${side}-file-start-${index}`;
        wrapper.dataset.fileIndex = index;
        wrapper.dataset.rawPath = file.rawPath;
        if (!isRight) wrapper.dataset.thumbId = `thumb-img-${index}`;

        const shouldSplit = !isHorizAtOpen &&
            file.origWidth > 0 &&
            file.origHeight > STRIP_SPLIT_THRESHOLD &&
            (file.origHeight / file.origWidth) >= STRIP_MIN_ASPECT_RATIO &&
            !/\.gif$/i.test(file.name);
        let img = null;
        if (shouldSplit) {
            wrapper.dataset.isStripped = '1';
            wrapper.dataset.origWidth = String(file.origWidth);
            wrapper.dataset.origHeight = String(file.origHeight);
            wrapper.dataset.loadState = 'pending';
            for (let sy = 0; sy < file.origHeight; sy += STRIP_SLICE_HEIGHT) {
                const sh = Math.min(STRIP_SLICE_HEIGHT, file.origHeight - sy);
                const stripImg = document.createElement('img');
                stripImg.className = 'viewer-image viewer-strip';
                stripImg.draggable = false;
                stripImg.decoding = 'async';
                stripImg.dataset.origWidth = String(file.origWidth);
                stripImg.dataset.origHeight = String(sh);
                stripImg.dataset.ratio = String(sh / file.origWidth);
                stripImg.dataset.loadState = 'pending';
                stripImg.style.aspectRatio = `${file.origWidth} / ${sh}`;
                wrapper.appendChild(stripImg);
                if (!img) img = stripImg;
                pendingLoads.push({
                    slotIndex: pendingLoads.length,
                    index,
                    file,
                    wrapper,
                    img: stripImg,
                    stripY: sy,
                    stripH: sh
                });
            }
        } else {
            img = document.createElement('img');
            img.className = 'viewer-image';
            img.draggable = false;
            img.decoding = 'async';
            if (file.origWidth > 0 && file.origHeight > 0) {
                img.dataset.origWidth = String(file.origWidth);
                img.dataset.origHeight = String(file.origHeight);
                img.dataset.ratio = String(file.origHeight / file.origWidth);
                const ar = `${file.origWidth} / ${file.origHeight}`;
                img.style.aspectRatio = ar;
                if (!isHorizAtOpen) {
                    wrapper.style.aspectRatio = ar;
                }
            }
            img.dataset.loadState = 'pending';
            wrapper.dataset.loadState = 'pending';
            wrapper.appendChild(img);
            pendingLoads.push({
                slotIndex: pendingLoads.length,
                index,
                file,
                wrapper,
                img,
                stripY: 0,
                stripH: 0
            });
        }
        vContainer.appendChild(wrapper);

        let thumbImg = null;
        let thumbItem = null;
        if (!isRight && sidebarEl) {
            thumbItem = document.createElement('div');
            thumbItem.className = 'nav-thumb-item';
            thumbItem.id = `thumb-${index}`;
            thumbItem.dataset.idx = index;

            const label = document.createElement('div');
            label.className = 'thumb-label';
            label.textContent = index + 1;
            thumbItem.appendChild(label);

            thumbImg = document.createElement('img');
            thumbImg.id = `thumb-img-${index}`;
            thumbItem.appendChild(thumbImg);
            sidebarEl.appendChild(thumbItem);

            bindThumbItemClick(thumbItem, wrapper, img, index);
        }

        thumbItems.push({ index, file, wrapper, img, thumbImg, thumbItem });
    }

    const api = getViewerAPI();
    if (pendingLoads.length > 0 && api) {
        createImageVirtualizer(vContainer, sidebarEl, pendingLoads, loadGenKey, myLoadGen, () => {
            if (window[loadGenKey] !== myLoadGen) return;
            if (loaderBar) {
                loaderBar.style.width = '100%';
            }
            applySeamlessEngine(vContainer);
            setTimeout(() => {
                if (window[loadGenKey] !== myLoadGen) return;
                if (loaderBar) loaderBar.style.opacity = '0';
                applySeamlessEngine(vContainer);
                updateMinimapViewportIndicator();

                if (isRight && isCompareMode && container && containerRight) {
                    const leftScrollHeight = container.scrollHeight - container.clientHeight;
                    const leftPercent = leftScrollHeight > 0 ? (container.scrollTop / leftScrollHeight) : 0;
                    const rightScrollHeight = containerRight.scrollHeight - containerRight.clientHeight;
                    containerRight.scrollTop = rightScrollHeight * leftPercent;
                }
            }, 250);
        }, thumbItems);
    }

    if (!isRight) {
        document.body.classList.add('has-images');
        pageIndicator.style.display = 'block';
        updatePageIndicator(1);

        if (api) {
            const settings = await api.getSettings();
            if (settings && settings.app) {
                isMinimapEnabled = settings.app.minimapEnabled !== false;
                isMinimapPinned = settings.app.minimapPinned === true;
            }
        }

        if (typeof updateMinimapUI === 'function') updateMinimapUI(isMinimapEnabled);
        applyTwoPageSpreadLayout();
        if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && container) {
            container.scrollLeft = 0;
            if (typeof setHorizAnchorIdx === 'function') setHorizAnchorIdx(0);
        }
        setupScrollObserver();
        checkResumeHistory(currentFileKey);
        if (vContainer._virtualizer) {
            requestAnimationFrame(() => vContainer._virtualizer && vContainer._virtualizer.pump());
        }
    } else {
        containerRight.classList.add('has-images-right');
        if (vContainer._virtualizer) {
            requestAnimationFrame(() => vContainer._virtualizer && vContainer._virtualizer.pump());
        }
    }
}

async function startProcess(files, side = 'left') {
    if (files.length === 0) return;
    const isRight = side === 'right';
    const vContainer = isRight ? containerRight : container;
    const sidebarEl = document.getElementById('nav-sidebar');

    vContainer.innerHTML = '';
    if (!isRight) {
        if (sidebarEl) sidebarEl.innerHTML = '';
        createdUrls.forEach(url => URL.revokeObjectURL(url));
        createdUrls = [];
    } else {
        rightCreatedUrls.forEach(url => URL.revokeObjectURL(url));
        rightCreatedUrls = [];
    }

    try {
        let imageBlobs = [];
        let fileKey = "";

        if (files.length === 1 && (files[0].name.endsWith('.zip') || files[0].name.endsWith('.cbz'))) {
            if (typeof JSZip === 'undefined') throw new Error("JSZip 라이브러리가 필요합니다.");
            fileKey = files[0].path || `zip_${files[0].name}_${files[0].size}_${files[0].lastModified}`;
            imageBlobs = await unzipFiles(files[0]);
        } else {
            const imgs = files.filter(f => {
                const isImgType = f.type && f.type.startsWith('image/');
                const isImgExt = /\.(jpg|jpeg|png|gif|webp|bmp|psd)$/i.test(f.name);
                return isImgType || isImgExt;
            });

            if (imgs.length === 0) throw new Error("인식 가능한 이미지 파일이 없습니다.");

            const sideSuffix = isCompareMode ? ` (${side === 'left' ? '왼쪽' : '오른쪽'})` : '';
            showToast(`${imgs.length}개의 이미지를 불러옵니다.${sideSuffix}`, "camera");

            imgs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
            imgs.forEach(f => {
                if (f.path) {
                    f.rawPath = f.path;
                }
            });
            imageBlobs = imgs;
            fileKey = imgs[0].path ? imgs[0].path : `folder_${imgs[0].name}_${imgs.length}_${imgs[0].size}`;
        }

        if (!isRight) {
            totalFiles = imageBlobs.length;
            currentFileKey = fileKey;

            const api = getViewerAPI();
            const settings = api ? await api.getSettings() : {};
            isMinimapEnabled = settings.app ? settings.app.minimapEnabled !== false : true;
            isMinimapPinned = settings.app ? settings.app.minimapPinned === true : false;
            updateMinimapUI(isMinimapEnabled);
            pageIndicator.style.display = 'block';
            updatePageIndicator(1);
        } else {
            rightTotalFiles = imageBlobs.length;
            rightCurrentFileKey = fileKey;
        }

        await processImagesInBatches(imageBlobs, side);

        if (!isRight) {
            body.classList.add('has-images');
            updateMinimapUI(isMinimapEnabled);
            applyTwoPageSpreadLayout();
            checkResumeHistory(fileKey);
            setupScrollObserver();
            setTimeout(updateMinimapViewportIndicator, 100);
        } else {
            containerRight.classList.add('has-images-right');
        }
    } catch (err) {
        console.error("처리 오류:", err);
        showToast("오류: " + err.message, "alert");
    }
}

async function processImagesInBatches(imageBlobs, side = 'left') {
    const isRight = side === 'right';
    const vContainer = isRight ? containerRight : container;
    const sidebarEl = document.getElementById('nav-sidebar');

    if (isRight) {
        if (containerRight) containerRight.scrollTop = 0;
    } else {
        if (isCompareMode) {
            if (container) container.scrollTop = 0;
        } else {
            if (container) container.scrollLeft = 0;
            if (typeof setHorizAnchorIdx === 'function') setHorizAnchorIdx(0);
            if (typeof resetVertAnchor === 'function') resetVertAnchor();
            window.scrollTo(0, 0);
        }
    }

    const total = imageBlobs.length;
    const loaderBar = document.getElementById('top-loading-bar');
    if (loaderBar) {
        loaderBar.style.opacity = '1';
        loaderBar.style.width = '0%';
    }
    let loadedCount = 0;

    for (let i = 0; i < total; i++) {
        const blob = imageBlobs[i];
        const fileName = blob.name || `image_${i}`;
        const isPsd = /\.psd$/i.test(fileName);

        const wrapper = document.createElement('div');
        wrapper.className = 'image-wrapper skeleton webtoon-page';
        wrapper.id = `${side}-file-start-${i}`;
        wrapper.dataset.fileIndex = i;
        const rawPath = blob.rawPath || blob.path || "";
        if (rawPath) {
            wrapper.dataset.rawPath = rawPath;
        }

        const img = document.createElement('img');
        img.className = 'viewer-image';
        img.draggable = false;

        wrapper.appendChild(img);
        vContainer.appendChild(wrapper);

        let thumbImg = null;
        if (!isRight && sidebarEl) {
            const thumbItem = document.createElement('div');
            thumbItem.className = 'nav-thumb-item';
            thumbItem.id = `thumb-${i}`;
            thumbItem.dataset.idx = i;

            const label = document.createElement('div');
            label.className = 'thumb-label';
            label.textContent = i + 1;
            thumbItem.appendChild(label);

            thumbImg = document.createElement('img');
            thumbItem.appendChild(thumbImg);
            sidebarEl.appendChild(thumbItem);

            bindThumbItemClick(thumbItem, wrapper, img, i);
        }

        const onImageReady = (srcUrl) => {
            img.onload = () => {
                if (img.naturalWidth > 0) {
                    img.dataset.ratio = img.naturalHeight / img.naturalWidth;
                    img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
                }
                applyOriginalZoomToImage(img);
                wrapper.classList.remove('skeleton');
                wrapper.classList.add('loaded');

                loadedCount++;
                if (loaderBar) {
                    const percent = (loadedCount / total) * 100;
                    loaderBar.style.width = percent + '%';
                    if (loadedCount === total) {
                        applySeamlessEngine(vContainer);
                        setTimeout(() => {
                            loaderBar.style.opacity = '0';
                            applySeamlessEngine(vContainer);
                            updateMinimapViewportIndicator();

                            if (isRight && isCompareMode && container && containerRight) {
                                const leftScrollHeight = container.scrollHeight - container.clientHeight;
                                const leftPercent = leftScrollHeight > 0 ? (container.scrollTop / leftScrollHeight) : 0;
                                const rightScrollHeight = containerRight.scrollHeight - containerRight.clientHeight;
                                containerRight.scrollTop = rightScrollHeight * leftPercent;
                            }
                        }, 300);
                    }
                }
            };
            img.onerror = () => {
                wrapper.classList.remove('skeleton');
                loadedCount++;
            };
            img.src = srcUrl;
            if (thumbImg) thumbImg.src = srcUrl;
        };

        if (isPsd) {
            const reader = new FileReader();
            reader.onload = () => {
                const base64Data = reader.result;
                const api = getViewerAPI();
                if (api && typeof api.convertPsdData === 'function') {
                    api.convertPsdData(base64Data).then(pngDataUrl => {
                        if (pngDataUrl) {
                            onImageReady(pngDataUrl);
                        } else {
                            wrapper.classList.remove('skeleton');
                        }
                    }).catch(err => {
                        console.error("PSD 변환 실패:", err);
                        wrapper.classList.remove('skeleton');
                    });
                } else {
                    wrapper.classList.remove('skeleton');
                }
            };
            reader.readAsDataURL(blob);
        } else {
            const url = URL.createObjectURL(blob);
            if (!isRight) {
                createdUrls.push(url);
            } else {
                rightCreatedUrls.push(url);
            }
            onImageReady(url);
        }

        if (i % 10 === 0) await new Promise(r => requestAnimationFrame(r));
    }
}

async function unzipFiles(file) {
    const zip = await new JSZip().loadAsync(file);
    const validFiles = [];
    zip.forEach((path, entry) => {
        if (!entry.dir && /\.(jpg|jpeg|png|gif|webp|bmp|psd)$/i.test(entry.name)) validFiles.push(entry);
    });
    validFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    const blobs = [];
    for (let i = 0; i < validFiles.length; i++) {
        const entryBlob = await validFiles[i].async('blob');
        entryBlob.name = validFiles[i].name;
        if (file && file.path) {
            entryBlob.rawPath = `${file.path}::${validFiles[i].name}`;
            entryBlob.path = file.path;
        }
        blobs.push(entryBlob);
        if (i % 20 === 0) await new Promise(r => requestAnimationFrame(r));
    }
    return blobs;
}

// ============================================================
//  이어서 보기 & 최근 열어본 파일
// ============================================================

async function checkResumeHistory(key) {
    if (!isResumeEnabled) {
        if (isCompareMode) {
            if (container) container.scrollTop = 0;
            if (containerRight) containerRight.scrollTop = 0;
        } else {
            window.scrollTo(0, 0);
        }
        return;
    }

    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    const api = getViewerAPI();
    if (!api) return;
    const settings = await api.getSettings();
    const saved = settings.resume ? settings.resume[key] : null;
    if (saved && parseInt(saved) > 100) {
        resumeModal.style.display = 'flex';
        btnResumeYes.onclick = () => {
            const targetScrollY = parseInt(saved);
            let attempts = 0;
            const maxAttempts = 40;
            const interval = setInterval(() => {
                if (isCompareMode) {
                    if (container) container.scrollTop = targetScrollY;
                    if (containerRight) containerRight.scrollTop = targetScrollY;
                } else {
                    window.scrollTo(0, targetScrollY);
                }
                attempts++;

                const currentScroll = isCompareMode ? (container ? container.scrollTop : 0) : window.scrollY;
                if (Math.abs(currentScroll - targetScrollY) < 5 || attempts >= maxAttempts) {
                    clearInterval(interval);
                }
            }, 100);
            resumeModal.style.display = 'none';
        };
        btnResumeNo.onclick = () => {
            if (isCompareMode) {
                if (container) container.scrollTop = 0;
                if (containerRight) containerRight.scrollTop = 0;
            } else {
                window.scrollTo(0, 0);
            }
            resumeModal.style.display = 'none';
        };
    }
}

function saveScrollHistory() {
    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(async () => {
        const api = getViewerAPI();
        if (currentFileKey && api) {
            const settings = await api.getSettings();
            if (!settings.resume) settings.resume = {};

            const currentScrollY = isCompareMode ? (container ? parseInt(container.scrollTop) : 0) : parseInt(window.scrollY);
            if (currentScrollY > 100) {
                settings.resume[currentFileKey] = currentScrollY;
            } else {
                delete settings.resume[currentFileKey];
            }
            api.saveSettings(settings);
        }
    }, 500);
}

function getPathBasename(p) {
    if (!p) return '';
    const cleaned = String(p).replace(/[\\/]+$/, '');
    const parts = cleaned.split(/[\\/]/);
    return parts[parts.length - 1] || cleaned;
}

function renderRecentHistory() {
    const box = document.getElementById('recent-history-box');
    const list = document.getElementById('recent-history-list');
    if (!box || !list) return;
    list.innerHTML = '';
    if (!recentHistory || recentHistory.length === 0) {
        box.style.display = 'none';
        return;
    }
    box.style.display = 'block';
    recentHistory.slice(0, 8).forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'recent-history-item';
        row.title = item.path || '';

        const iconSvg = item.kind === 'folder'
            ? '<svg class="recent-history-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>'
            : '<svg class="recent-history-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

        row.innerHTML = `${iconSvg}<div class="recent-history-meta"><span class="recent-history-name"></span><span class="recent-history-path"></span></div><button type="button" class="recent-history-del" title="목록에서 제거">&times;</button>`;
        row.querySelector('.recent-history-name').textContent = item.label || getPathBasename(item.path);
        row.querySelector('.recent-history-path').textContent = item.path || '';

        row.onclick = async () => {
            const api = getViewerAPI();
            if (!api || typeof api.openHistoryPath !== 'function') return;
            const res = await api.openHistoryPath(item.path, !!item.isZip);
            if (res && res.files && res.files.length > 0) {
                finalizePathAndRender(res, 'left');
            } else {
                showToast('파일 또는 폴더를 찾을 수 없습니다.', 'alert');
            }
        };

        const delBtn = row.querySelector('.recent-history-del');
        if (delBtn) {
            delBtn.onclick = (e) => {
                e.stopPropagation();
                recentHistory.splice(idx, 1);
                const api = getViewerAPI();
                if (api) api.saveSettings({ history: recentHistory });
                renderRecentHistory();
            };
        }
        list.appendChild(row);
    });
}

function addToRecentHistory(result) {
    if (!result || !result.files || result.files.length === 0) return;
    let entryPath = result.folderPath || '';
    let kind = 'folder';
    if (result.isZip && result.zipPath) {
        entryPath = result.zipPath;
        kind = 'zip';
    } else if (result.fullPaths && result.fullPaths.length === 1) {
        entryPath = result.fullPaths[0];
        kind = 'file';
    }
    if (!entryPath) return;

    const entry = {
        path: entryPath,
        label: getPathBasename(entryPath) || entryPath,
        isZip: !!result.isZip,
        kind
    };
    recentHistory = [entry, ...recentHistory.filter(x => x && x.path !== entry.path)].slice(0, 10);
    const api = getViewerAPI();
    if (api) api.saveSettings({ history: recentHistory });
    renderRecentHistory();
}

const btnClearHistory = document.getElementById('btn-clear-history');
if (btnClearHistory) {
    btnClearHistory.addEventListener('click', (e) => {
        e.stopPropagation();
        recentHistory = [];
        const api = getViewerAPI();
        if (api) api.saveSettings({ history: [] });
        renderRecentHistory();
    });
}

// ============================================================
//  드래그 앤 드롭 처리 (Wails 네이티브 OnFileDrop + 브라우저 폴백)
// ============================================================

window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (dropOverlay) dropOverlay.style.display = 'flex';
});

window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    if (e.relatedTarget === null || e.fromElement === null) {
        if (dropOverlay) dropOverlay.style.display = 'none';
    }
});

window.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (dropOverlay) dropOverlay.style.display = 'none';

    let side = 'left';
    if (isCompareMode && e.clientX > window.innerWidth / 2) {
        side = 'right';
    }

    // 동기 구간에서 DataTransfer 항목 미리 추출 (await 이후 초기화 방지)
    const entries = [];
    if (e.dataTransfer && e.dataTransfer.items) {
        for (let i = 0; i < e.dataTransfer.items.length; i++) {
            const item = e.dataTransfer.items[i];
            if (item.kind === 'file') {
                const entry = item.webkitGetAsEntry();
                if (entry) entries.push(entry);
            }
        }
    }
    const fallbackFiles = (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0)
        ? Array.from(e.dataTransfer.files)
        : [];

    // Wails 네이티브 OnFileDrop 처리 대기 후, 폴더 등 경로 미수신 시 webkitGetAsEntry 폴백 실행
    await new Promise(r => setTimeout(r, 100));
    if (window.__WAILS_LAST_DROP_TS__ && (Date.now() - window.__WAILS_LAST_DROP_TS__ < 500)) {
        return;
    }
    if (entries.length > 0) {
        const files = await getFilesFromEntries(entries);
        if (files.length > 0) startProcess(files, side);
    } else if (fallbackFiles.length > 0) {
        startProcess(fallbackFiles, side);
    }
});

async function getFilesFromEntries(entries) {
    const files = [];
    async function traverse(entry) {
        if (entry.isFile) {
            const file = await new Promise((resolve) => entry.file(resolve));
            files.push(file);
        } else if (entry.isDirectory) {
            const reader = entry.createReader();
            let allEntries = [];
            let readMore = true;
            while (readMore) {
                const results = await new Promise((resolve) => reader.readEntries(resolve));
                if (results.length > 0) {
                    allEntries = allEntries.concat(results);
                } else {
                    readMore = false;
                }
            }
            for (const subEntry of allEntries) {
                await traverse(subEntry);
            }
        }
    }

    for (const entry of entries) {
        await traverse(entry);
    }
    return files;
}
