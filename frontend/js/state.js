// ============================================================
//  공통 상태, DOM 참조, 로깅 및 토스트 유틸리티
// ============================================================

if (navigator.userAgent.indexOf('Mac') === -1) {
    document.title = 'Webtoon Viewer Pro';
}

function getViewerAPI() {
    return window.viewerAPI || null;
}

function dLog(msg) {
    console.log(msg);
    try {
        const api = getViewerAPI();
        if (api && typeof api.debugLog === 'function') {
            api.debugLog(String(msg));
        }
    } catch (e) {}
}

async function tLog(msg) {
    console.log(msg);
    const api = getViewerAPI();
    if (api && typeof api.debugLog === 'function') {
        api.debugLog(msg);
    }
}

const ICON_MAP = {
    check: `<svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
    alert: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    x: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    camera: `<svg class="icon" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    loader: `<svg class="icon spin" viewBox="0 0 24 24"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg>`,
    pin: `<svg class="icon" viewBox="0 0 24 24" style="transform: rotate(0deg);"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-.44-1.24l-2.78-3.55A2 2 0 0 1 15 9.24V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4.24a2 2 0 0 1-.78 1.21l-2.78 3.55A2 2 0 0 0 5 15.24V17z"/></svg>`,
    pinOff: `<svg class="icon" viewBox="0 0 24 24" style="transform: rotate(-45deg);"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-.44-1.24l-2.78-3.55A2 2 0 0 1 15 9.24V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4.24a2 2 0 0 1-.78 1.21l-2.78 3.55A2 2 0 0 0 5 15.24V17z"/></svg>`
};

// 주요 DOM 요소
const hiddenInput = document.getElementById('hidden-file-input');
const hiddenFolderInput = document.getElementById('hidden-folder-input');
const container = document.getElementById('viewer-container');
const containerRight = document.getElementById('viewer-container-right');
const menuBtn = document.getElementById('menu-btn');
const settingsPanel = document.getElementById('settings-panel');
const settingsScrollBody = document.getElementById('settings-scroll-body');
const body = document.body;
const pageIndicator = document.getElementById('page-indicator');
const navSidebar = document.getElementById('nav-sidebar');
const dropOverlay = document.getElementById('drop-overlay');

const menuFileBtn = document.getElementById('menu-file-btn');
const menuFolderBtn = document.getElementById('menu-folder-btn');
const centerFileBtn = document.getElementById('center-file-btn');
const centerFolderBtn = document.getElementById('center-folder-btn');
const rightFileBtn = document.getElementById('right-file-btn');
const rightFolderBtn = document.getElementById('right-folder-btn');
const toggleCompare = document.getElementById('toggle-compare');
const toggleScrollSync = document.getElementById('toggle-scroll-sync');
const scrollSyncRow = document.getElementById('scroll-sync-row');

const resumeModal = document.getElementById('resume-modal');
const btnResumeYes = document.getElementById('btn-resume-yes');
const btnResumeNo = document.getElementById('btn-resume-no');

// 미니맵 상태
const MINIMAP_MIN_SIZE = 70;
const MINIMAP_MAX_SIZE = 200;
const MINIMAP_DEFAULT_SIZE = 100;
let minimapSize = MINIMAP_DEFAULT_SIZE;
let isMinimapEnabled = true;
let isMinimapPinned = false;
let isMinimapPageScrollEnabled = true;
let isHoveringSidebar = false;
let currentActiveThumb = null;

// 파일/세션 상태
let createdUrls = [];
let rightCreatedUrls = [];
let currentFileKey = "";
let rightCurrentFileKey = "";
let scrollSaveTimer = null;
let totalFiles = 0;
let rightTotalFiles = 0;
let recentHistory = [];
let isSeamlessStitchingEnabled = false;

// 스크롤 & 보기 모드 상태
let isResumeEnabled = true;
let scrollVelocityY = 0;
let scrollVelocityX = 0;
let isAccelEnabled = false;
let isStepScrollEnabled = true;
let stepAmount = 100;
let keyScrollPercent = 50;
const friction = 0.80;
const accelFactor = 0.7;

let isCompareMode = false;
let isScrollSync = true;
let isHorizontalMode = false;
let isTwoPageMode = false;
let isTwoPageRtl = false;
let isTwoPageCover = true;
let isResetZoomOnPageChange = false;
let _horizontalWheelLockUntil = 0;

// 줌 & 핸드 패닝 상태
const ZOOM_MIN = 20;
const ZOOM_MAX = 1000; // 최대 10배(1000%) 확대
const ZOOM_STEP = 10;
let savedFitWidthScale = 100;
let currentFitZoomPercent = 100;
let currentOriginalZoomPercent = 100;
let altWheelZoomed = false;
let twoPagePanX = 0;
let twoPagePanY = 0;

// 캡처 상태 (크롭/다각형/설정)
let currentCaptureFormat = "png";
let isCaptureLoupeEnabled = true;
let isCaptureClipboardEnabled = true;
let isCaptureInstantEnabled = false;
let isSelecting = false;
let cropStep = 'none'; // 'none' | 'drag' | 'adjust'
let cropDocRect = null; // { docLeft, docTop, width, height }
let activeDragContainer = null;
let isPolyActive = false;
let polyStep = 'none'; // 'none' | 'drag' | 'adjust'
let polyDocPoints = [];
let activePolyHandle = null;

function getToastCenterX() {
    const viewerEl = document.getElementById('viewer-container');
    const isCompare = document.body.classList.contains('compare-mode');

    let rect = null;
    if (isCompare) {
        const wrapper = document.getElementById('split-wrapper');
        if (wrapper) rect = wrapper.getBoundingClientRect();
    } else if (viewerEl) {
        rect = viewerEl.getBoundingClientRect();
    }

    if (rect) {
        const visibleLeft = Math.max(rect.left, 0);
        const visibleRight = Math.min(rect.right, window.innerWidth);
        return (visibleLeft + visibleRight) / 2;
    }

    const hasMinimapPinned = document.body.classList.contains('minimap-pinned');
    const rightOffset = hasMinimapPinned ? minimapSize : 0;
    return (window.innerWidth - rightOffset) / 2;
}

function showToast(message, iconKey = "check") {
    tLog(`토스트 알림: ${message}`);
    let toast = document.getElementById('toast-message');

    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast-message';
        document.body.appendChild(toast);
    }

    const iconHtml = ICON_MAP[iconKey] || ICON_MAP.check;
    toast.innerHTML = `${iconHtml}<span>${message}</span>`;

    const centerX = getToastCenterX();
    toast.style.left = `${centerX}px`;

    toast.classList.add('show');

    if (toast.timeoutId) clearTimeout(toast.timeoutId);
    toast.timeoutId = setTimeout(() => {
        toast.classList.remove('show');
    }, 2500);
}
