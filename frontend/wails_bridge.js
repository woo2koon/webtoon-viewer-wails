(function () {
    window.__WAILS_APP__ = true;

    function getApp() {
        return window.go && window.go.api && window.go.api.App
            ? window.go.api.App
            : (window.go && window.go.main && window.go.main.App ? window.go.main.App : null);
    }

    function callApp(method, ...args) {
        const app = getApp();
        if (!app || typeof app[method] !== 'function') {
            return Promise.reject(new Error('Wails App binding not ready: ' + method));
        }
        return app[method](...args);
    }

    function createViewerAPI() {
        return {
            checkForUpdates: () => callApp('CheckForUpdates'),
            startUpdateDownload: (url) => callApp('StartUpdateDownload', url),
            downloadAndInstallUpdate: (url) => callApp('DownloadAndInstallUpdate', url),
            cancelUpdate: () => callApp('CancelUpdate'),
            applyUpdateAndRelaunch: () => callApp('ApplyUpdateAndRelaunch'),
            getSettings: () => callApp('GetSettings'),
            saveSettings: (settings) => callApp('SaveSettings', settings),
            openFolderDialog: () => callApp('OpenFolderDialog'),
            openFileDialog: () => callApp('OpenFileDialog'),
            openHistoryPath: (path, isZip) => callApp('OpenHistoryPath', path, Boolean(isZip)),
            selectCaptureDir: () => callApp('SelectCaptureDir'),
            openFileLocation: (path) => callApp('OpenFileLocation', path),
            getImageData: (path) => callApp('GetImageData', path),
            convertPsdData: (dataStr) => callApp('ConvertPsdData', dataStr),
            saveImage: (dataUrl, filename) => callApp('SaveImage', dataUrl, filename),
            captureOriginalRegion: (req) => callApp('CaptureOriginalRegion', req),
            openNewWindow: () => callApp('OpenNewWindow'),
            getLaunchOpenPayload: () => callApp('GetLaunchOpenPayload'),
            debugLog: (msg) => callApp('DebugLog', String(msg))
        };
    }

    let eventsBound = false;
    function bindRuntimeEvents() {
        if (eventsBound) return true;
        if (!window.runtime || typeof window.runtime.EventsOn !== 'function') {
            return false;
        }
        eventsBound = true;

        window.runtime.EventsOn('update:progress', (data) => {
            if (typeof window.onUpdateDownloadProgress === 'function' && data) {
                window.onUpdateDownloadProgress(data.percent || 0, data.statusText || '');
            }
        });

        window.runtime.EventsOn('update:ready', () => {
            if (typeof window.onUpdateReadyToInstall === 'function') {
                window.onUpdateReadyToInstall();
            }
        });

        window.runtime.EventsOn('update:failed', (errMsg) => {
            if (typeof window.onUpdateFailed === 'function') {
                window.onUpdateFailed(errMsg || '');
            }
        });

        window.runtime.EventsOn('wails:files-dropped', (payload) => {
            const dropOverlay = document.getElementById('drop-overlay');
            if (dropOverlay) {
                dropOverlay.style.display = 'none';
            }
            if (!payload || !payload.result || !payload.result.files || payload.result.files.length === 0) {
                return;
            }

            let side = 'left';
            const isCompare = typeof window.getIsCompareMode === 'function' && window.getIsCompareMode();
            if (isCompare) {
                const winW = payload.windowWidth > 0 ? payload.windowWidth : window.innerWidth;
                if (typeof payload.x === 'number' && payload.x > winW / 2) {
                    side = 'right';
                }
            }

            if (typeof window.finalizePathAndRender === 'function') {
                window.__WAILS_LAST_DROP_TS__ = Date.now();
                window.finalizePathAndRender(payload.result, side);
            }
        });

        window.runtime.EventsOn('menu:action', (action) => {
            switch (action) {
                case 'open-file':
                    if (typeof window.triggerOpenDialog === 'function') window.triggerOpenDialog('file', 'left');
                    break;
                case 'open-folder':
                    if (typeof window.triggerOpenDialog === 'function') window.triggerOpenDialog('folder', 'left');
                    break;
                case 'toggle-compare':
                    if (typeof window.setCompareMode === 'function' && typeof window.getIsCompareMode === 'function') {
                        window.setCompareMode(!window.getIsCompareMode());
                    }
                    break;
                case 'toggle-sync':
                    if (typeof window.setScrollSync === 'function' && typeof window.getIsScrollSync === 'function') {
                        window.setScrollSync(!window.getIsScrollSync());
                    }
                    break;
                case 'capture-screen': {
                    const btn = document.getElementById('btn-capture');
                    if (btn) btn.click();
                    break;
                }
                case 'capture-crop': {
                    const btn = document.getElementById('btn-crop-capture');
                    if (btn) btn.click();
                    break;
                }
                case 'capture-poly': {
                    const btn = document.getElementById('btn-poly-capture');
                    if (btn) btn.click();
                    break;
                }
                case 'open-settings': {
                    const panel = document.getElementById('settings-panel');
                    if (panel) panel.classList.add('show');
                    break;
                }
            }
        });

        return true;
    }

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            const app = getApp();
            if (app && typeof app.SyncWindowState === 'function') {
                app.SyncWindowState().catch(() => {});
            }
        }, 500);
    });

    function setupIfReady(dispatchEvent) {
        if (getApp() && bindRuntimeEvents()) {
            window.viewerAPI = createViewerAPI();
            if (dispatchEvent) {
                window.dispatchEvent(new CustomEvent('viewerapiready'));
            }
            return true;
        }
        return false;
    }

    if (!setupIfReady(false)) {
        const poll = () => {
            if (!setupIfReady(true)) {
                setTimeout(poll, 20);
            }
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', poll);
        } else {
            poll();
        }
    }
})();
