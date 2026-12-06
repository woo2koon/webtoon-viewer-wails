if (navigator.userAgent.indexOf('Mac') === -1) {
    document.title = 'Webtoon Viewer Pro';
}

function dLog(msg) {
    console.log(msg);
    try {
        if (window.pywebview && window.pywebview.api && window.pywebview.api.debug_log) {
            window.pywebview.api.debug_log(String(msg));
        }
    } catch(e) {}
}

// ============================================================
//  0. [디자인 & 렌더링 패치] 스타일 강제 주입
// ============================================================
const stylePatch = document.createElement('style');
stylePatch.innerHTML = `
    /* 1. 사이드바 스타일 */
    #nav-sidebar {
        display: flex !important;
        flex-direction: column !important;
        gap: 5px !important;
        overflow-y: auto !important;
        flex-wrap: nowrap !important;
        height: 100vh !important;
        padding-bottom: 50px !important;
        background: var(--sidebar-bg) !important;
        border-left: 1px solid var(--sidebar-border) !important;
        position: fixed; top: 0; right: 0; width: 100px; z-index: 301;
        box-sizing: border-box !important;
        transform: translateX(100%); transition: transform 0.3s;
        
        /* 스크롤바 숨기기 (영역 스크롤 기능은 유지) */
        scrollbar-width: none !important; /* Firefox */
        -ms-overflow-style: none !important; /* IE/Edge */
    }
    #nav-sidebar::-webkit-scrollbar {
        display: none !important; /* Chrome, Safari, WebView2 */
    }
    #nav-trigger { position: fixed; top: 0; right: 0; bottom: 0; width: 35px; z-index: 300; display: none; }
    #nav-trigger:hover ~ #nav-sidebar, #nav-sidebar:hover { transform: translateX(0); }

    /* 미니맵 고정 상태 레이아웃 */
    body {
        transition: padding-right 0.3s ease !important;
    }
    body.minimap-pinned {
        padding-right: 100px !important;
    }
    body.minimap-pinned #nav-sidebar {
        transform: translateX(0) !important;
    }

    /* 임시 레이아웃 변경 시 트랜지션 해제 클래스 */
    body.no-transition, body.no-transition * {
        transition: none !important;
    }


    /* 미니맵 고정(핀) 버튼 스타일 */
    #btn-pin-minimap {
        position: sticky !important;
        top: 0px !important;
        align-self: flex-end !important;
        background: rgba(34, 34, 34, 0.85) !important;
        border: 1px solid #444 !important;
        border-radius: 50% !important;
        width: 30px !important;
        height: 30px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        cursor: pointer !important;
        color: #888 !important;
        z-index: 100 !important;
        margin-bottom: 8px !important;
        flex-shrink: 0 !important;
        transition: background-color 0.2s, color 0.2s, transform 0.2s !important;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4) !important;
    }
    #btn-pin-minimap:hover {
        background-color: #333 !important;
        color: #fff !important;
        transform: scale(1.1) !important;
    }
    #btn-pin-minimap.pinned {
        color: #007aff !important;
        background-color: rgba(0, 122, 255, 0.15) !important;
        border-color: #007aff !important;
    }

    /* 개별 썸네일 내부의 뷰포트 시각화 오버레이 */
    .thumb-viewport-overlay {
        position: absolute !important;
        left: 0 !important;
        top: 0;
        width: 100% !important;
        height: 0;
        border: 2px dashed #007aff !important;
        background-color: rgba(0, 122, 255, 0.15) !important;
        pointer-events: none !important;
        z-index: 5 !important;
        box-sizing: border-box !important;
        display: block;
        opacity: 0;
    }

    .nav-thumb-item {
        position: relative !important;
        flex-shrink: 0 !important;
        height: auto !important;
        margin-bottom: 10px !important;
        border: 2px solid #333;
        background: #000;
        display: block !important;
        border-radius: 4px;
        overflow: hidden;
        cursor: pointer;
        transition: border-color 0.2s;
    }
    .nav-thumb-item.active { border: 2px solid #007aff !important; }
    .nav-thumb-item img {
        width: 100% !important;
        height: auto !important;
        display: block !important;
        transform: translateZ(0);
    }
    .thumb-label {
        position: absolute !important;
        top: 4px !important; left: 4px !important; z-index: 10 !important;
        background: rgba(0, 0, 0, 0.8) !important; color: #fff !important;
        padding: 3px 8px !important; border-radius: 4px !important;
        font-size: 12px !important; font-weight: bold !important;
        box-shadow: 0 1px 2px rgba(0,0,0,0.5) !important;
    }
    .nav-thumb-item.active .thumb-label { background: #007aff !important; color: #fff !important; }

    /* 1.5. [추가] 이미지 로딩 스켈레톤 및 페이드인 스타일 */
    .image-wrapper {
        position: relative !important;
        width: 100% !important;
        min-height: 800px !important;
        background-color: #151515 !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
        display: flex !important;
        justify-content: center !important;
        align-items: center !important;
    }
    
    .image-wrapper.skeleton::after {
        content: "" !important;
        position: absolute !important;
        top: 0 !important; left: 0 !important;
        width: 100% !important; height: 100% !important;
        background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.05), transparent) !important;
        transform: translateX(-100%) !important;
        animation: shimmer 1.5s infinite !important;
    }
    
    @keyframes shimmer {
        100% { transform: translateX(100%) !important; }
    }
    
    .image-wrapper img {
        opacity: 0 !important;
        transition: opacity 0.3s ease-in-out !important;
        display: block !important;
        width: 100% !important;
        height: auto !important;
    }
    
    .image-wrapper.loaded img {
        opacity: 1 !important;
    }
    
    .image-wrapper.loaded {
        min-height: auto !important;
        background-color: transparent !important;
    }

    /* 2. [핵심 수정] 메인 뷰어 컨테이너 및 비교모드 스플릿 */
    #split-wrapper {
        display: block;
        width: 100%;
    }
    body.compare-mode {
        overflow: hidden !important;
    }
    body.compare-mode #split-wrapper {
        display: flex !important;
        flex-direction: row !important;
        width: 100vw !important;
        height: 100vh !important;
        overflow: hidden !important;
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        z-index: 10 !important;
    }
    body.compare-mode.minimap-pinned #split-wrapper {
        width: calc(100vw - 100px) !important;
    }
    body.compare-mode #split-wrapper #viewer-container,
    body.compare-mode #split-wrapper #viewer-container-right,
    body.compare-mode.has-images #split-wrapper #viewer-container,
    body.compare-mode.has-images #split-wrapper #viewer-container-right {
        flex: 1 !important;
        height: 100% !important;
        overflow-y: scroll !important;
        overflow-x: auto !important;
        position: relative !important;
        background-color: var(--bg-color) !important; /* 다크모드 시 까만색(#000000)으로 덮이는 현상 방지 및 다크 차콜(#1a1a1a) 통일 */
        box-sizing: border-box !important;
        min-height: 100vh !important;
        max-width: none !important; /* 비교모드 시 50% 분할 공간을 꽉 채우도록 제한 해제 */
    }
    body.compare-mode #viewer-container {
        border-right: 2px solid var(--divider-color) !important;
    }
    
    body.compare-mode.view-mode-fit #viewer-container,
    body.compare-mode.view-mode-fit #viewer-container-right {
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
    }
    body.compare-mode .webtoon-page {
        background-color: var(--viewer-bg) !important; /* 이미지 안쪽 영역 캔버스 배경 */
        box-shadow: none !important; /* 그림자 완전 제거 */
    }
    body.compare-mode.view-mode-fit #viewer-container .webtoon-page,
    body.compare-mode.view-mode-fit #viewer-container-right .webtoon-page {
        width: 100% !important;
        max-width: var(--container-width) !important;
        margin: 0 auto !important;
    }
    body.compare-mode.view-mode-fit .viewer-image {
        width: 100% !important;
        height: auto !important;
    }
    
    body.compare-mode.view-mode-original #viewer-container .webtoon-page,
    body.compare-mode.view-mode-original #viewer-container-right .webtoon-page {
        width: fit-content !important;
        max-width: none !important;
    }
    body.compare-mode.view-mode-original .viewer-image {
        width: auto !important;
        max-width: none !important;
        height: auto !important;
    }

    /* 비교모드 수직 칼럼 래퍼 및 안내 메시지 레이아웃 (단일 모드와 100% 동일하게 위아래로 길게 이어진 캔버스 칼럼) */
    body.compare-mode #message-box,
    body.compare-mode #message-box-right,
    body.compare-mode .message-box-compare {
        position: absolute !important;
        top: 0 !important;
        left: 50% !important;
        transform: translateX(-50%) !important;
        width: 100% !important;
        max-width: var(--container-width) !important;
        min-height: 100vh !important;
        background-color: var(--viewer-bg) !important;
        box-shadow: none !important;
        box-sizing: border-box !important;
        margin: 0 !important;
        padding: 40px 20px !important;
        border-radius: 0 !important;
        border: none !important;
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        color: var(--text-color) !important;
    }

    #viewer-container {
        font-size: 0 !important;
        line-height: 0 !important;
        display: flex;
        flex-direction: column;
        
        /* 테마별 배경 적용 (그림자 및 테두리 없이 깔끔하게 밀착) */
        background-color: var(--viewer-bg) !important;
        box-shadow: none !important;
        border: none !important;
        min-height: 100vh !important;
        margin: 0 auto !important; /* 가로 맞춤 시 중앙 배치 */
        position: relative !important; /* [추가] 정밀한 위치 계산을 위한 기준점 */
        transition: background-color 0.3s ease !important;
    }

    /* 로딩 완료 후 배경 처리 */
    body.has-images #viewer-container {
        background-color: var(--viewer-bg) !important;
    }

    /* 안내 메시지 스타일 (유지) */
    #message-box {
        font-size: 16px !important; line-height: 1.5 !important; color: #888 !important;
        position: absolute !important;
        top: 50% !important;
        left: 50% !important;
        transform: translate(-50%, -50%) !important;
        width: calc(100% - 40px) !important;
        max-width: 340px !important;
        box-sizing: border-box !important;
        text-align: center !important;
    }

    /* 3. 이미지 조각 스타일 (모드별 대응) */
    .viewer-image {
        display: block !important;
        border: none !important;
        padding: 0 !important;
        margin: 0 !important;
        margin-bottom: 0 !important;
        transform: none !important;
        image-rendering: auto; 
        background: transparent !important;
        width: 100% !important;
        max-width: 100% !important;
    }

    /* [가로 맞춤] 창 너비나 슬라이더에 맞춤 */
    body:not(.compare-mode).view-mode-fit #viewer-container {
        width: 100% !important;
        max-width: var(--container-width) !important;
    }
    body:not(.compare-mode).view-mode-fit .viewer-image {
        width: 100% !important;
        height: auto !important;
    }

    /* [원본 크기] 이미지 실제 픽셀 크기 고정 및 외곽/내부 배경 구분 */
    body:not(.compare-mode).view-mode-original #viewer-container {
        width: 100% !important;
        max-width: none !important;
        min-width: 100% !important;
        align-items: center !important;
        background-color: var(--bg-color) !important; /* 외곽 바탕은 슬레이트 그레이로 지정하여 명확한 구분 형성 */
        border: none !important;
    }
    body:not(.compare-mode).view-mode-original .webtoon-page {
        background-color: var(--viewer-bg) !important; /* 이미지가 있는 캔버스 칼럼 영역만 순백색 적용 */
        width: fit-content !important;
        max-width: none !important;
        border: none !important;
    }
    body:not(.compare-mode).view-mode-original .viewer-image {
        width: auto !important;
        max-width: none !important;
        height: auto !important;
        margin-bottom: 0 !important;
        vertical-align: bottom !important;
        transform: none !important;
        image-rendering: auto !important;
    }

    /* 4. 페이지(파일) 단위 컨테이너 */
    .webtoon-page {
        display: flex !important;
        flex-direction: column !important;
        margin: 0 !important;
        padding: 0 !important;
        background: transparent !important;
        flex-shrink: 0 !important; /* 비교모드 Flex 컨테이너 내 찌부러짐 방지 */
        line-height: 0 !important;
        font-size: 0 !important;
    }

    .viewer-image, .seamless-canvas {
        display: block !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        margin-bottom: 0 !important;
        vertical-align: bottom !important;
        transform: none !important;
        image-rendering: auto !important;
    }
    
    /* 원본 크기 모드에서 페이지 박스 크기 제한 해제 */
    body.view-mode-original .webtoon-page {
        width: fit-content !important;
        max-width: none !important;
    }

    /* (A) 간격 제거 켜짐: 파일 간 0px 완벽 밀착 (파란색 선 제거) */
    body.spacing-collapsed .webtoon-page {
        margin-bottom: 0 !important;
        border-bottom: none !important;
    }

    /* (B) 간격 제거 꺼짐: 파일 사이에 20px 띄우고 슬레이트 구분 바탕 및 포커스 디바이더 라인 표시 */
    body:not(.spacing-collapsed) .webtoon-page {
        margin-bottom: 20px !important;
        position: relative !important;
    }
    body:not(.spacing-collapsed) .webtoon-page:not(:last-child)::after {
        content: '' !important;
        position: absolute !important;
        bottom: -12px !important;
        left: 50% !important;
        transform: translateX(-50%) !important;
        width: 80px !important;
        height: 3px !important;
        background-color: #94a3b8 !important;
        border-radius: 2px !important;
        opacity: 0.7 !important;
        pointer-events: none !important;
    }

    /* 5. 설정창 디자인 */
    #settings-panel {
        background-color: var(--panel-bg) !important;
        backdrop-filter: blur(16px) saturate(180%) !important;
        -webkit-backdrop-filter: blur(16px) saturate(180%) !important;
        border: 1px solid var(--panel-border) !important;
        box-shadow: 0 10px 30px var(--panel-shadow) !important;
        border-radius: 12px !important;
        padding: 16px 20px !important;
        width: 282px !important;
        box-sizing: border-box !important;
        max-height: calc(100vh - 96px) !important;
        overflow: hidden !important;
        flex-direction: column !important;
        color: var(--panel-text) !important;
        position: fixed; top: 80px; left: 20px; z-index: 199; display: none;
        transition: background-color 0.3s, color 0.3s, border-color 0.3s;
    }
    #settings-panel.show { display: flex !important; }
    .settings-scroll-body {
        flex: 1 1 auto !important;
        min-height: 0 !important;
        max-height: calc(100vh - 164px) !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        scrollbar-width: none !important;
        -ms-overflow-style: none !important;
    }
    .settings-scroll-body::-webkit-scrollbar {
        display: none !important;
    }
    .settings-scroll-body.scrolled {
        -webkit-mask-image: linear-gradient(to bottom, transparent 0px, #000 18px, #000 100%);
        mask-image: linear-gradient(to bottom, transparent 0px, #000 18px, #000 100%);
    }
    .panel-header, .group-title {
        color: var(--panel-group-label) !important;
        font-size: 13px !important;
        font-weight: bold !important;
        margin-bottom: 6px !important;
    }
    .btn-row { display: flex; gap: 8px; margin-bottom: 10px; }
    .size-btn, .size-select-btn {
        flex: 1; padding: 8px 0 !important; border-radius: 6px !important;
        border: 1px solid var(--panel-border) !important; background: var(--btn-secondary-bg) !important; color: var(--btn-secondary-text) !important;
        font-weight: bold !important; cursor: pointer; transition: 0.2s;
    }
    .size-btn:hover:not(.active), .size-select-btn:hover:not(.active) {
        background: var(--btn-secondary-hover) !important;
    }
    .size-btn.active, .size-select-btn.active { background: #007aff !important; color: #fff !important; border-color: #007aff !important; }
    body.view-mode-original #width-slider-container {
        display: none !important;
    }
    body.view-mode-original #width-value {
        display: none !important;
    }
    body.view-mode-original .btn-group {
        margin-bottom: 0 !important;
        padding-bottom: 12px !important;
        border-bottom: 1px solid var(--divider-color) !important;
    }
    input[type=range] {
        width: 100% !important;
        margin: 8px 0 0 0 !important;
        padding: 0 !important;
        display: block !important;
        box-sizing: border-box !important;
        accent-color: #007aff !important;
        cursor: pointer;
    }
    .slider-labels {
        display: flex !important;
        width: 100% !important;
        margin-top: 6px !important;
        font-size: 11px !important;
        color: var(--panel-group-label) !important;
        font-weight: bold !important;
        padding: 0 !important;
        box-sizing: border-box !important;
    }
    .slider-labels span {
        flex: 1 !important;
    }
    .slider-labels span:first-child {
        text-align: left !important;
    }
    .slider-labels span:nth-child(2) {
        text-align: center !important;
    }
    .slider-labels span:last-child {
        text-align: right !important;
    }

    #settings-panel input[type="checkbox"] {
        appearance: none; width: 40px; height: 22px; background: #555;
        border-radius: 20px; position: relative; cursor: pointer; outline: none;
        transition: background 0.3s; margin: 0 !important;
        flex-shrink: 0;
    }
    #settings-panel input[type="checkbox"]::after {
        content: ''; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px;
        background: white; border-radius: 50%; transition: transform 0.3s cubic-bezier(0.4, 0.0, 0.2, 1);
        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
    }
    #settings-panel input[type="checkbox"]:checked { background: #007aff; }
    #settings-panel input[type="checkbox"]:checked::after { transform: translateX(18px); }
    #settings-panel label {
        display: flex !important; justify-content: space-between !important;
        align-items: center !important; margin: 0 !important; cursor: pointer;
    }
    #settings-panel label.toggle-row, #settings-panel .accordion-header.toggle-row {
        display: flex !important; justify-content: space-between !important;
        align-items: center !important;
        height: 42px !important;
        padding: 0 !important;
        margin: 0 !important;
        border-bottom: 1px solid var(--divider-color) !important;
        box-sizing: border-box !important;
    }
    #settings-panel label.toggle-row:last-of-type,
    #settings-panel label.toggle-row[style*="border-bottom: none"],
    #settings-panel label.toggle-row[style*="border-bottom:none"] {
        border-bottom: none !important;
    }
    #settings-panel #two-page-mode-row {
        padding-left: 12px !important;
    }
    #settings-panel .toggle-text {
        font-size: 14px !important;
        font-weight: 500 !important;
        line-height: 1 !important;
        margin: 0 !important;
    }

    /* 6. 토스트 알림 메시지 스타일 */
    #toast-message {
        position: fixed;
        top: 45px;
        left: 50%;
        transform: translateX(-50%) translateY(-50px);
        background: rgba(30, 30, 30, 0.95);
        color: #fff;
        padding: 12px 24px;
        border-radius: 8px;
        font-size: 15px;
        font-weight: bold;
        z-index: 10000;
        opacity: 0;
        pointer-events: none;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.5);
        border: 1px solid #007aff; /* 포인트 컬러 적용 */
        transition: transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.4s;
        display: flex;
        align-items: center;
        gap: 10px;
    }
    #toast-message.show {
        transform: translateX(-50%) translateY(0);
        opacity: 1;
    }

    /* 6-1. Alt+휠 자유 확대/축소 레이아웃 및 배율 HUD 팝업 */
    body:not(.compare-mode):not(.horizontal-mode):not(.two-page-mode).view-mode-fit.zoom-free #viewer-container {
        width: var(--container-width) !important;
        max-width: none !important;
        min-width: 0 !important;
    }
    body.compare-mode.view-mode-fit.zoom-free #viewer-container,
    body.compare-mode.view-mode-fit.zoom-free #viewer-container-right {
        align-items: flex-start !important;
    }
    body.compare-mode.view-mode-fit.zoom-free #viewer-container .webtoon-page,
    body.compare-mode.view-mode-fit.zoom-free #viewer-container-right .webtoon-page {
        width: var(--container-width) !important;
        max-width: none !important;
        margin-left: auto !important;
        margin-right: auto !important;
    }
    body.view-mode-original.zoom-original-scaled #viewer-container,
    body.view-mode-original.zoom-original-scaled #viewer-container-right {
        align-items: flex-start !important;
    }
    body.view-mode-original.zoom-original-scaled #viewer-container .webtoon-page,
    body.view-mode-original.zoom-original-scaled #viewer-container-right .webtoon-page {
        margin-left: auto !important;
        margin-right: auto !important;
    }

    #zoom-hud-popup {
        position: fixed;
        top: auto;
        bottom: 36px;
        left: 50%;
        transform: translateX(-50%) translateY(10px) scale(0.96);
        background: rgba(24, 26, 32, 0.52);
        color: #ffffff;
        padding: 10px 20px;
        border-radius: 14px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        backdrop-filter: blur(16px) saturate(180%);
        -webkit-backdrop-filter: blur(16px) saturate(180%);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
        z-index: 10001;
        opacity: 0;
        pointer-events: none;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        transition: opacity 0.16s ease, transform 0.16s ease;
        user-select: none;
    }
    body.minimap-pinned #zoom-hud-popup {
        left: calc(50% - 50px);
    }
    #zoom-hud-popup.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
    }
    #zoom-hud-popup .zoom-hud-row {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    #zoom-hud-popup .zoom-hud-value {
        font-size: 24px;
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        line-height: 1.1;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }
    #zoom-hud-popup .zoom-hud-sub {
        font-size: 11px;
        color: rgba(255, 255, 255, 0.82);
        font-weight: 500;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }

    body.hand-panning,
    body.hand-panning * {
        cursor: grabbing !important;
        user-select: none !important;
    }

    /* 다각형 캡처: 선 위 호버 시 조절점 추가(+) 커서 및 미리보기 점 */
    body.poly-edge-hover,
    body.poly-edge-hover * {
        cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='8' fill='%23007aff' stroke='%23ffffff' stroke-width='2'/%3E%3Cpath d='M12 8v8M8 12h8' stroke='%23ffffff' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E") 12 12, copy !important;
    }
    #poly-edge-preview {
        position: fixed;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: rgba(0, 122, 255, 0.9);
        border: 2px solid #ffffff;
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.5);
        transform: translate(-50%, -50%);
        pointer-events: none;
        z-index: 9998;
        display: none;
    }

    /* 7. 아이콘 공통 스타일 */
    .icon, .icon * {
        width: 18px;
        height: 18px;
        stroke: currentColor !important;
        stroke-width: 2 !important;
        stroke-linecap: round !important;
        stroke-linejoin: round !important;
        fill: none !important;
        vertical-align: middle;
        flex-shrink: 0;
        display: inline-block;
        pointer-events: none;
    }
    .icon.spin {
        animation: icon-spin 1s linear infinite;
    }
    @keyframes icon-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
    }

    /* 8. 영역 지정 캡처 시 레이아웃 제어 (우선순위를 보장하기 위해 가장 하단에 정의) */
    body.selecting:not(.minimap-pinned) {
        padding-right: 0 !important;
    }
    body.selecting, body.selecting *:not(.viewer-image):not(.image-wrapper) {
        transition: none !important;
    }
    body.selecting #nav-trigger {
        display: none !important;
    }
    body.selecting:not(.minimap-pinned) #nav-sidebar {
        transform: translateX(100%) !important;
        pointer-events: none !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode).selecting:not(.minimap-pinned) {
        padding-bottom: 0 !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode).selecting:not(.minimap-pinned) #nav-sidebar {
        transform: translateY(100%) !important;
        pointer-events: none !important;
    }
    body.selecting.minimap-pinned #nav-sidebar {
        pointer-events: none !important; /* 캡처 드래그 중 오동작 방지 */
    }
    /* 영역 지정 캡처 시 레이아웃 축소 처리 */
    /* 1) 일반 단일 세로 모드: 컨테이너와 배경이 이미지와 함께 60px 축소 (가로/두쪽 보기는 뷰포트 스냅 유지를 위해 제외) */
    body:not(.compare-mode):not(.horizontal-mode):not(.two-page-mode).selecting #viewer-container {
        max-width: calc(var(--container-width) - 60px) !important;
        width: calc(100% - 60px) !important;
    }

    /* 9. 가로 계열 보기 모드(가로 보기 / 두쪽 보기) 하단 미니맵 배치 */
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) #nav-trigger {
        top: auto !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100% !important;
        height: 35px !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) #nav-sidebar {
        top: auto !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100% !important;
        height: 100px !important;
        flex-direction: row !important;
        align-items: center !important;
        overflow-x: auto !important;
        overflow-y: hidden !important;
        padding: 8px 12px !important;
        border-left: none !important;
        border-top: 1px solid var(--sidebar-border) !important;
        transform: translateY(100%);
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) #nav-trigger:hover ~ #nav-sidebar,
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) #nav-sidebar:hover {
        transform: translateY(0) !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode).minimap-pinned {
        padding-right: 0 !important;
        padding-bottom: 0 !important;
        overflow: hidden !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode).minimap-pinned #nav-sidebar {
        transform: translateY(0) !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode).minimap-pinned.has-images #viewer-container {
        height: calc(100vh - 100px) !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) #btn-pin-minimap {
        left: 0 !important;
        top: auto !important;
        align-self: center !important;
        margin-bottom: 0 !important;
        margin-right: 8px !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) .nav-thumb-item {
        height: 80px !important;
        width: auto !important;
        margin-bottom: 0 !important;
        margin-right: 6px !important;
    }
    body:not(.compare-mode):is(.horizontal-mode, .two-page-mode) .nav-thumb-item img {
        height: 100% !important;
        width: auto !important;
        object-fit: contain !important;
    }

    /* 2) 비교 모드: 50/50 분할 레이아웃 유지를 위해 좌/우 각 컨테이너 내부 이미지 표시 영역(.webtoon-page)과 캔버스 배경이 함께 60px 축소 */
    body.compare-mode.selecting #viewer-container .webtoon-page,
    body.compare-mode.selecting #viewer-container-right .webtoon-page {
        max-width: calc(var(--container-width) - 60px) !important;
        width: calc(100% - 60px) !important;
        margin: 0 auto !important;
    }

    body.selecting #viewer-container,
    body.selecting-transition #viewer-container,
    body.selecting #viewer-container-right,
    body.selecting-transition #viewer-container-right,
    body.selecting .webtoon-page,
    body.selecting-transition .webtoon-page,
    body.selecting .viewer-image,
    body.selecting-transition .viewer-image,
    body.selecting .image-wrapper,
    body.selecting-transition .image-wrapper {
        transition: width 0.15s ease-in-out, max-width 0.15s ease-in-out, min-height 0.15s ease-in-out, height 0.15s ease-in-out !important;
    }

    /* 커스텀 컨텍스트 메뉴 스타일 */
    .custom-context-menu {
        position: fixed !important;
        background: var(--context-bg) !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        border: 1px solid var(--context-border) !important;
        border-radius: 8px !important;
        padding: 6px 0 !important;
        width: 190px !important;
        box-shadow: 0 10px 25px var(--panel-shadow) !important;
        z-index: 99999 !important;
        color: var(--context-text) !important;
        font-family: 'Pretendard', sans-serif !important;
        font-size: 13px !important;
        user-select: none !important;
        transition: background 0.3s, color 0.3s, border-color 0.3s;
    }
    .context-item {
        display: flex !important;
        align-items: center !important;
        padding: 8px 12px !important;
        cursor: pointer !important;
        transition: background 0.15s, color 0.15s !important;
    }
    .context-item:hover {
        background: var(--context-hover-bg) !important;
        color: var(--context-hover-text) !important;
    }
    .context-item.disabled {
        opacity: 0.3 !important;
        cursor: not-allowed !important;
        pointer-events: none !important;
    }
    .context-item .icon {
        width: 16px !important;
        height: 16px !important;
        margin-right: 8px !important;
        fill: currentColor !important;
    }
    .context-item .ctx-shortcut {
        margin-left: auto !important;
        font-size: 11px !important;
        color: var(--panel-group-label);
    }
    .context-item:hover .ctx-shortcut {
        color: rgba(255, 255, 255, 0.8) !important;
    }
    .context-divider {
        height: 1px !important;
        background: var(--divider-color) !important;
        margin: 4px 0 !important;
    }

    /* 서브메뉴 스타일 */
    .context-item.has-submenu {
        position: relative !important;
    }
    .context-submenu {
        position: absolute !important;
        top: -6px !important;
        left: 98% !important;
        background: var(--context-bg) !important;
        backdrop-filter: blur(16px) saturate(180%) !important;
        -webkit-backdrop-filter: blur(16px) saturate(180%) !important;
        border: 1px solid var(--context-border) !important;
        border-radius: 8px !important;
        padding: 6px 0 !important;
        width: 140px !important;
        box-shadow: 0 10px 25px var(--panel-shadow) !important;
        display: none !important;
        z-index: 100000 !important;
        color: var(--context-text) !important;
        transition: background 0.3s, color 0.3s, border-color 0.3s !important;
    }
    .context-item.has-submenu:hover .context-submenu {
        display: block !important;
    }
    .context-item .ctx-arrow {
        margin-left: auto !important;
        font-size: 9px !important;
        color: var(--panel-group-label) !important;
    }
    .context-item:hover .ctx-arrow {
        color: var(--context-hover-text) !important;
    }


`;
document.head.appendChild(stylePatch);

// ============================================================
//  아이콘 데이터 정의 (SVG)
// ============================================================
const ICON_MAP = {
    check: `<svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
    alert: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    x: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    camera: `<svg class="icon" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    loader: `<svg class="icon spin" viewBox="0 0 24 24"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg>`,
    pin: `<svg class="icon" viewBox="0 0 24 24" style="transform: rotate(0deg);"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-.44-1.24l-2.78-3.55A2 2 0 0 1 15 9.24V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4.24a2 2 0 0 1-.78 1.21l-2.78 3.55A2 2 0 0 0 5 15.24V17z"/></svg>`,
    pinOff: `<svg class="icon" viewBox="0 0 24 24" style="transform: rotate(-45deg);"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-.44-1.24l-2.78-3.55A2 2 0 0 1 15 9.24V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4.24a2 2 0 0 1-.78 1.21l-2.78 3.55A2 2 0 0 0 5 15.24V17z"/></svg>`
};

// ============================================================
//  1. DOM 요소 & 변수 선언
// ============================================================

let isMinimapEnabled = true; // 여기에 한 번만 선언합니다.
let isMinimapPinned = false; // 미니맵 고정(Lock) 여부
let isMinimapPageScrollEnabled = true; // 미니맵 페이지 넘김(Page Turn) 연동 여부
let isHoveringSidebar = false; // 사이드바 마우스 호버 여부

// [추가] 순차적 백그라운드 사전 로드(Queue Preloader)를 위한 전역 제어 변수 및 헬퍼 함수
const preloadQueue = []; // { index, file, wrapper, img, thumbImg } 로딩 대기 큐
let activeLoads = 0;
const MAX_CONCURRENT_LOADS = 2; // 동시 백그라운드 이미지 로드 수 제한 (파이썬 멈춤 방지)

function triggerBackgroundLoad() {
    if (activeLoads >= MAX_CONCURRENT_LOADS || preloadQueue.length === 0) return;
    
    const item = preloadQueue.shift();
    if (!item) return;
    
    // 이미 로드가 시작되었거나 완료된 경우는 스킵하고 다음 항목 탐색
    if (item.wrapper.dataset.loadState !== 'pending') {
        triggerBackgroundLoad();
        return;
    }
    
    loadSingleImage(item, () => {
        triggerBackgroundLoad(); // 완료 후 순차적으로 다음 항목 트리거
    });
    
    triggerBackgroundLoad(); // 남은 병렬 슬롯이 있다면 추가 실행
}

function loadSingleImage(item, callback) {
    const { wrapper, img, thumbImg, file } = item;
    
    wrapper.dataset.loadState = 'loading';
    activeLoads++;
    
    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.get_image_data(file.rawPath).then(dataUrl => {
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
let createdUrls = [];
let rightCreatedUrls = []; // 우측 화면 해제용 URL들
let currentFileKey = "";
let rightCurrentFileKey = "";
let scrollSaveTimer = null;
let currentCaptureFormat = "png";
let isResumeEnabled = true; // 이어서 보기 활성화 상태 변수 (기본값 true)

let scrollVelocityY = 0; // 수직 속도
let scrollVelocityX = 0; // 수평 속도
let isAccelEnabled = false; 
let isStepScrollEnabled = true;
let stepAmount = 100;

// 비교보기 모드 변수
let isCompareMode = false;
let isScrollSync = true;

const hiddenInput = document.getElementById('hidden-file-input');
const hiddenFolderInput = document.getElementById('hidden-folder-input');
const container = document.getElementById('viewer-container');
const containerRight = document.getElementById('viewer-container-right');
const menuBtn = document.getElementById('menu-btn');
const settingsPanel = document.getElementById('settings-panel');
const body = document.body;
const pageIndicator = document.getElementById('page-indicator');
const navSidebar = document.getElementById('nav-sidebar');
// 전역 변수로 한 번만 선언합니다.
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

let totalFiles = 0;
let rightTotalFiles = 0;

const friction = 0.80;    
const accelFactor = 0.7;

// ============================================================
//  2. 설정 로드
// ============================================================


function isBottomMinimapMode() {
    return (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) && !isCompareMode;
}

// 미니맵 가시성을 업데이트하는 함수 (최종 수정 버전)
function updateMinimapUI(enabled) {
    const trigger = document.getElementById('nav-trigger');
    const sidebar = document.getElementById('nav-sidebar');
    const scrollRow = document.getElementById('minimap-scroll-row');
    const useRow = document.getElementById('minimap-use-row');
    
    // 설정창 내 미니맵 스크롤 활성화 토글 행의 가시성을 '미니맵 사용' 토글 상태에 즉각 연동
    if (scrollRow) {
        scrollRow.style.setProperty('display', enabled ? 'flex' : 'none', 'important');
    }
    if (useRow) {
        useRow.style.setProperty('border-bottom', 'none', 'important');
    }

    // 이미지가 하나라도 로드되었는지 확인
    const hasImages = document.body.classList.contains('has-images');

    if (enabled && hasImages) {
        // [수정] 트리거를 보여주고, 사이드바를 가로막던 !important 속성을 제거합니다.
        trigger.style.setProperty('display', 'block', 'important');
        sidebar.style.removeProperty('transform'); 
        
        // 핀 상태 동기화
        body.classList.toggle('minimap-pinned', isMinimapPinned);
        
        // 핀 버튼 동적 추가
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
            
            // 첫 번째 자식으로 핀 버튼 삽입
            if (sidebar.firstChild) {
                sidebar.insertBefore(pinBtn, sidebar.firstChild);
            } else {
                sidebar.appendChild(pinBtn);
            }
            
            pinBtn.onclick = (e) => {
                e.stopPropagation();
                
                // 핀 토글 직전 현재 스크롤 앵커(보고 있는 위치) 추출
                const savedAnchor = getGlobalScrollAnchor();
                
                // 레이아웃 변화가 즉시 일어나도록 트랜지션 임시 해제 클래스 추가
                body.classList.add('no-transition');
                
                isMinimapPinned = !isMinimapPinned;
                body.classList.toggle('minimap-pinned', isMinimapPinned);
                if (typeof syncSettingsScrollHeight === 'function' && settingsPanel && settingsPanel.classList.contains('show')) {
                    syncSettingsScrollHeight();
                }
                pinBtn.classList.toggle('pinned', isMinimapPinned);
                
                window.pywebview.api.save_settings({ app: { minimapPinned: isMinimapPinned } });
                
                if (isMinimapPinned) {
                    pinBtn.innerHTML = ICON_MAP.pin;
                    pinBtn.title = "미니맵 고정 해제";
                } else {
                    pinBtn.innerHTML = ICON_MAP.pinOff;
                    pinBtn.title = "미니맵 고정";
                }
                
                // 브라우저 리플로우 강제 유도하여 컨테이너 너비 즉시 적용
                body.offsetHeight;
                
                // 바뀐 가로 너비 기준에 맞춰 스크롤 위치 보정 및 복원
                restoreGlobalScrollAnchor(savedAnchor);
                
                // 트랜지션 클래스 제거
                setTimeout(() => {
                    body.classList.remove('no-transition');
                }, 50);
                
                setTimeout(updateMinimapViewportIndicator, 100);
            };
        }
        
        // 미니맵 활성화 시 인디케이터 즉시 업데이트
        setTimeout(updateMinimapViewportIndicator, 50);
    } else {
        // 미니맵 미사용 시: 트리거를 숨기고, 사이드바를 강제로 화면 밖으로 밀어냅니다.
        if (trigger) trigger.style.setProperty('display', 'none', 'important');
        if (sidebar) {
            const hideTransform = isBottomMinimapMode()
                ? 'translateY(100%)'
                : 'translateX(100%)';
            sidebar.style.setProperty('transform', hideTransform, 'important');
        }
        
        // 고정 클래스 제거
        body.classList.remove('minimap-pinned');
        
        // 핀 버튼 제거
        const pinBtn = document.getElementById('btn-pin-minimap');
        if (pinBtn) pinBtn.remove();
        
        updateMinimapViewportIndicator(); // 각 썸네일별 오버레이 숨기기 유도
    }
}

// 미니맵 현재 뷰포트 시각화 인디케이터 및 활성 페이지 업데이트 함수
function updateMinimapViewportIndicator() {
    const sidebar = document.getElementById('nav-sidebar');
    if (!sidebar) return;

    const mainContainer = document.getElementById('viewer-container');
    if (!mainContainer) return;
    const pages = Array.from(mainContainer.querySelectorAll('.webtoon-page'));
    const thumbs = Array.from(sidebar.querySelectorAll('.nav-thumb-item'));

    // 미니맵 비활성화 혹은 이미지가 없는 경우 모든 개별 오버레이 제거/숨김
    const hasImages = document.body.classList.contains('has-images');
    if (!hasImages || !isMinimapEnabled || pages.length === 0 || thumbs.length === 0 || pages.length !== thumbs.length) {
        thumbs.forEach(thumb => {
            const overlay = thumb.querySelector('.thumb-viewport-overlay');
            if (overlay) overlay.style.opacity = '0';
        });
        return;
    }

    // 두쪽 보기 (출판물) 모드일 때는 container.scrollLeft 기준으로 스프레드 내 1~2페이지 동시 강조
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

    // 가로 보기 모드일 때는 container.scrollLeft 기준으로 활성 페이지 및 오버레이 계산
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

    // 1. 각 슬라이스(페이지)의 실제 화면상 절대 위치 가상 좌표계 계산 (심리스 캔버스 호환)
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

    // 2. 현재 화면 중앙에 위치한 활성 슬라이스 추적 (페이지 건너뜀 원천 방지)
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

    // 썸네일 active 클래스 및 페이지 인디케이터 순차 반영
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

    // 3. 각 썸네일마다 뷰포트와 겹치는 영역 계산 및 오버레이 렌더링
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

// 스크롤 및 창 크기 조절 시 미니맵 뷰포트 표시 영역 실시간 업데이트
window.addEventListener('scroll', queueMinimapUpdate, { passive: true });
window.addEventListener('resize', queueMinimapUpdate, { passive: true });

async function loadSettings() {
    if (!window.pywebview || !window.pywebview.api) {
        tLog("⚠️ pywebview API not found in loadSettings");
        return;
    }
    
    const settings = await window.pywebview.api.get_settings();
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
    if(spacingToggle) spacingToggle.checked = isSpacingCollapsed;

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
    const widthSlider = document.getElementById('width-slider');
    if (widthSlider) widthSlider.value = savedWidthScale;
    const widthValue = document.getElementById('width-value');
    if (widthValue) widthValue.textContent = `${savedWidthScale}%`;

    // 5. 스크롤 가속
    isAccelEnabled = app.scrollAccel === true;
    const accelToggle = document.getElementById('toggle-accel');
    if(accelToggle) accelToggle.checked = isAccelEnabled;

    // 6. 스텝 스크롤
    isStepScrollEnabled = app.stepScroll !== false;
    const stepToggle = document.getElementById('toggle-step-scroll');
    if(stepToggle) {
        stepToggle.checked = isStepScrollEnabled;
        const stepSliderContainer = document.getElementById('step-slider-container');
        if (stepSliderContainer) stepSliderContainer.style.display = isStepScrollEnabled ? 'block' : 'none';
    }

    // 7. 스텝 거리
    stepAmount = parseInt(app.stepAmount || '100');
    const stepSlider = document.getElementById('step-slider');
    if(stepSlider) {
        stepSlider.value = stepAmount;
        const stepVal = document.getElementById('step-value');
        if (stepVal) stepVal.textContent = `${stepAmount}px`;
    }

    // 8. 미니맵
    isMinimapEnabled = app.minimapEnabled !== false;
    isMinimapPinned = app.minimapPinned === true;
    isMinimapPageScrollEnabled = app.minimapPageScroll !== false;
    body.classList.toggle('minimap-pinned', isMinimapPinned);

    const minimapToggle = document.getElementById('toggle-minimap');
    if(minimapToggle) {
        minimapToggle.checked = isMinimapEnabled;
        updateMinimapUI(isMinimapEnabled);
    }

    const minimapPageScrollToggle = document.getElementById('toggle-minimap-page-scroll');
    if (minimapPageScrollToggle) {
        minimapPageScrollToggle.checked = isMinimapPageScrollEnabled;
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

    // 14. 가로 보기 모드 및 최근 열어본 파일 목록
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

    // 초기 설정 로드 완료 후 트랜지션 다시 활성화 (시작 시 스르륵 전환 깜빡임 방지)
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



// ============================================================
//  3. 이벤트 리스너
// ============================================================
// centerFileBtn.addEventListener('click', () => hiddenInput.click());
// menuFileBtn.addEventListener('click', () => { hiddenInput.click(); settingsPanel.classList.remove('show'); });

// centerFolderBtn.addEventListener('click', () => hiddenFolderInput.click());
// menuFolderBtn.addEventListener('click', () => { hiddenFolderInput.click(); settingsPanel.classList.remove('show'); });

// hiddenInput.addEventListener('change', (e) => startProcess(Array.from(e.target.files)));
// hiddenFolderInput.addEventListener('change', (e) => startProcess(Array.from(e.target.files)));

// ============================================================
//  [통합] 파일/폴더 열기 및 윈도우 보안 우회 경로 처리
// ============================================================

// 1. 직접 다이얼로그 호출 및 렌더링 통합 함수 (중복 호출 방지 가드 포함)
let isOpenDialogActive = false;
async function triggerOpenDialog(type, side = 'left') {
    if (isOpenDialogActive) return;
    if (window.pywebview && window.pywebview.api) {
        isOpenDialogActive = true;
        if (settingsPanel) settingsPanel.classList.remove('show');
        try {
            const result = (type === 'folder')
                ? await window.pywebview.api.open_folder_dialog()
                : await window.pywebview.api.open_file_dialog();
            if (result) {
                tLog(`📂 경로 선택 완료: ${result.folderPath} (영역: ${side})`);
                finalizePathAndRender(result, side);
            }
        } finally {
            isOpenDialogActive = false;
        }
    } else {
        tLog("⚠️ pywebview API를 찾을 수 없습니다.");
    }
}

// 2. 버튼 바인딩 헬퍼 함수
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

// 2. 모든 열기 버튼 연결 (메뉴 & 중앙 버튼, 그리고 우측 분할창 버튼)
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

// 우측 비교보기 영역 초기 상태로 리셋하는 함수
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

// [심리스 렌더링 엔진] 네이티브 서브픽셀 정밀 밀착(aspect-ratio + -0.5px margin)으로 메모리 부담 0%, 0.000px 무결점 심리스 렌더링 보장
let isSeamlessStitchingEnabled = false;

function applySeamlessEngine(vContainer) {
    if (!vContainer) return;
    // 네이티브 서브픽셀 밀착이 기본 적용되어 있으므로 캔버스 오버헤드 없이 순수 DOM으로 초경량 렌더링 유지
}

function applySeamlessEngineAll() {
    if (container) applySeamlessEngine(container);
    if (containerRight) applySeamlessEngine(containerRight);
}



// ============================================================
//  초고화질 성능 최적화: 해상도 분기 + 선디코딩 + 히스테리시스 LRU 가상화
// ============================================================
const THUMB_TARGET_WIDTH = 200;
const STRIP_SPLIT_THRESHOLD = 6000; // 세로 6000px 초과 + 세로 비율 2.5배 이상 초장문 웹툰만 2560px 스트립 분할
const STRIP_MIN_ASPECT_RATIO = 2.5;
const STRIP_SLICE_HEIGHT = 2560;
const VIRTUAL_MAX_DECODED_BYTES = 512 * 1024 * 1024; // ~512MB RGBA 비트맵 예산 (초장문 10000px+ 대응)
const VIRTUAL_PREFETCH_AHEAD = 8;
const VIRTUAL_PREFETCH_BEHIND = 3;
const VIRTUAL_UNLOAD_MARGIN = 15; // ±15장/스트립 이내는 언로드하지 않음 (히스테리시스)
const VIRTUAL_CONCURRENCY = 6;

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
    if (body.classList.contains('view-mode-original')) return 0; // 원본 모드
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const baseW = Math.max(window.innerWidth || 1200, 800);
    return Math.min(2000, Math.max(1200, Math.round(baseW * dpr)));
}

function createImageVirtualizer(vContainer, navSidebar, items, loadGenKey, myLoadGen, onInitialSettled, thumbItems) {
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
        if (!window.pywebview || !window.pywebview.api) return '';
        const baseUrl = await window.pywebview.api.get_image_data(key);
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
            // 언로드 전 비율을 고정해 레이아웃 점프(Reflow) 방지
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
            // 실제 DOM <img>에 직접 선디코딩(img.decode) 후 sync로 전환해 WebKit 빈 프레임 깜빡임 제거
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

        // 현재 보이는 영역의 LRU 타임스탬프 갱신
        for (let i = visStart; i <= visEnd; i++) {
            const entry = loadedMap.get(i);
            if (entry) entry.lastUsed = now;
        }

        // 우선순위 목록 생성: 현재 뷰포트 -> 진행 방향 앞쪽 -> 뒤쪽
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
            // 현재 화면에 보이는 페이지는 프리패치가 슬롯을 채워도 즉시 2슬롯까지 버스트 허용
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

    // 사이드바 썸네일 지연 로드: 현재 보이는 메인 페이지 로딩이 없을 때 동시성 6개 큐로 빠르게 로드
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
    if (!isRight && navSidebar) {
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
        }, { root: navSidebar, rootMargin: '200px 400px' });

        thumbList.forEach((item) => {
            if (item.thumbItem) thumbObserver.observe(item.thumbItem);
        });
    }

    const scrollTarget = isRight ? containerRight : (isCompareMode || isHorizontalMode || isTwoPageMode ? container : window);
    window.addEventListener('scroll', onScroll, { passive: true });
    if (vContainer) vContainer.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    const api = {
        pump: schedulePump,
        refreshForViewMode: () => schedulePump(),
        destroy: () => {
            destroyed = true;
            if (rafId) cancelAnimationFrame(rafId);
            window.removeEventListener('scroll', onScroll);
            if (vContainer) vContainer.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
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

// 3. 파이썬에 전달할 순수 경로만 정리하는 함수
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

    processPythonFiles(fileObjects, folderPath, side);
    if (settingsPanel) settingsPanel.classList.remove('show');
}

// 3. 브라우저 네트워크를 거치지 않고 메인 이미지와 썸네일을 동시 생성하는 최종 함수
async function processPythonFiles(fileObjects, folderPath, side = 'left') {
    const isRight = side === 'right';
    const vContainer = isRight ? containerRight : container;
    const navSidebar = document.getElementById('nav-sidebar'); // 썸네일 컨테이너

    if (!vContainer) return;

    if (!fileObjects || fileObjects.length === 0) {
        showToast("인식 가능한 이미지 파일이 없습니다.", "alert");
        return;
    }

    const sideSuffix = isCompareMode ? ` (${side === 'left' ? '왼쪽' : '오른쪽'})` : '';
    showToast(`${fileObjects.length}개의 이미지를 불러옵니다.${sideSuffix}`, "camera");

    // 새로운 파일 로드 시 기존 찌꺼기 스크롤 강제 초기화
    if (isRight) {
        if (containerRight) containerRight.scrollTop = 0;
    } else {
        if (isCompareMode) {
            if (container) container.scrollTop = 0;
        } else {
            if (container) container.scrollLeft = 0;
            window.scrollTo(0, 0);
        }
    }

    // 메인 화면과 미니맵 초기화
    vContainer.innerHTML = ''; 
    if (!isRight) {
        if (navSidebar) navSidebar.innerHTML = ''; 
        currentFileKey = folderPath; 
        totalFiles = fileObjects.length;
        // 비교모드 시 좌측 웹툰을 새로 열더라도 우측 비교 대상은 유지되도록 resetRightPane() 자동 초기화를 제거합니다.
    } else {
        rightCurrentFileKey = folderPath;
        rightTotalFiles = fileObjects.length;
    }

    let processedCount = 0;
    const countTarget = isRight ? rightTotalFiles : totalFiles;

    // 상단 프로그레스 바 상태 초기화
    const loaderBar = document.getElementById('top-loading-bar');
    if (loaderBar) {
        loaderBar.style.opacity = '1';
        loaderBar.style.width = '0%';
    }
    let loadedCount = 0;
    const loadGenKey = isRight ? '_rightLoadGen' : '_leftLoadGen';
    window[loadGenKey] = (window[loadGenKey] || 0) + 1;
    const myLoadGen = window[loadGenKey];
    const pendingLoads = [];
    const thumbItems = [];
    const isHorizAtOpen = !isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode);

    function markImageSettled() {
        if (window[loadGenKey] !== myLoadGen) return;
        loadedCount++;
        if (loaderBar) {
            const percent = Math.min(100, (loadedCount / countTarget) * 100);
            loaderBar.style.width = percent + '%';
            if (loadedCount >= countTarget) {
                applySeamlessEngine(vContainer);
                setTimeout(() => {
                    if (window[loadGenKey] !== myLoadGen) return;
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
    }

    for (const [index, file] of fileObjects.entries()) {
        // [A] 메인 뷰어 이미지 및 스켈레톤 틀 생성
        const wrapper = document.createElement('div');
        wrapper.className = 'image-wrapper skeleton webtoon-page';
        wrapper.id = `${side}-file-start-${index}`; // 썸네일 클릭 시 이동할 타겟 위치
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
        // [B] 사이드바 썸네일 틀 생성 (좌측 화면만 썸네일 생성)
        if (!isRight && navSidebar) {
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
            navSidebar.appendChild(thumbItem);

            // 썸네일 클릭 시 해당 이미지로 스크롤 이동 (Ctrl+클릭 시 이미지 정중앙으로 이동)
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

                // 메인 뷰어 상의 해당 이미지 절대 위치 및 높이 계산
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
                    container.scrollTo({ left: sIdx * container.clientWidth, behavior: 'auto' });
                } else if (isHorizontalMode) {
                    container.scrollTo({ left: index * container.clientWidth, behavior: 'auto' });
                } else {
                    window.scrollTo({ top: targetScrollY, behavior: 'auto' });
                }
            };
        }

        // [C] 사이드바 썸네일 항목 등록 (페이지 단위 1:1)
        thumbItems.push({ index, file, wrapper, img, thumbImg, thumbItem });

        processedCount++;
    }

    if (pendingLoads.length > 0 && window.pywebview && window.pywebview.api) {
        createImageVirtualizer(vContainer, navSidebar, pendingLoads, loadGenKey, myLoadGen, () => {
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
        
        if (window.pywebview && window.pywebview.api) {
            const settings = await window.pywebview.api.get_settings();
            if (settings && settings.app) {
                isMinimapEnabled = settings.app.minimapEnabled !== false;
                isMinimapPinned = settings.app.minimapPinned === true;
            }
        }
        
        if (typeof updateMinimapUI === 'function') updateMinimapUI(isMinimapEnabled);
        applyTwoPageSpreadLayout();
        if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && container) {
            container.scrollLeft = 0;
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


// ============================================================
//  4. 메인 처리 로직 (로컬 드래그 앤 드롭 파일용)
// ============================================================
async function startProcess(files, side = 'left') {
    if (files.length === 0) return;
    const isRight = side === 'right';
    const vContainer = isRight ? containerRight : container;
    const navSidebar = document.getElementById('nav-sidebar');

    vContainer.innerHTML = '';
    if (!isRight) {
        if (navSidebar) navSidebar.innerHTML = '';
        createdUrls.forEach(url => URL.revokeObjectURL(url));
        createdUrls = [];
        // 비교모드 드래그 앤 드롭 시 우측 비교 화면 내용 보존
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
            
            const settings = await window.pywebview.api.get_settings();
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
    const navSidebar = document.getElementById('nav-sidebar');
    
    // 새로운 파일 로드 시 기존 찌꺼기 스크롤 강제 초기화
    if (isRight) {
        if (containerRight) containerRight.scrollTop = 0;
    } else {
        if (isCompareMode) {
            if (container) container.scrollTop = 0;
        } else {
            if (container) container.scrollLeft = 0;
            window.scrollTo(0, 0);
        }
    }

    let processedCount = 0;
    const total = imageBlobs.length;

    // 상단 프로그레스 바 상태 초기화
    const loaderBar = document.getElementById('top-loading-bar');
    if (loaderBar) {
        loaderBar.style.opacity = '1';
        loaderBar.style.width = '0%';
    }
    let loadedCount = 0;
    const loadGenKey = isRight ? '_rightLoadGen' : '_leftLoadGen';
    window[loadGenKey] = (window[loadGenKey] || 0) + 1;
    const myLoadGen = window[loadGenKey];
    const pendingLoads = [];
    const thumbItems = [];
    const isHorizAtOpen = !isRight && !isCompareMode && (isHorizontalMode || isTwoPageMode);

    function markImageSettled() {
        if (window[loadGenKey] !== myLoadGen) return;
        loadedCount++;
        if (loaderBar) {
            const percent = Math.min(100, (loadedCount / countTarget) * 100);
            loaderBar.style.width = percent + '%';
            if (loadedCount >= countTarget) {
                applySeamlessEngine(vContainer);
                setTimeout(() => {
                    if (window[loadGenKey] !== myLoadGen) return;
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
    }

    for (let i = 0; i < total; i++) {
        const blob = imageBlobs[i];
        const fileName = blob.name || `image_${i}`;
        const isPsd = /\.psd$/i.test(fileName);

        // 메인 이미지 및 스켈레톤 틀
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
        // 썸네일 (좌측에만 생성)
        if (!isRight && navSidebar) {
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
            navSidebar.appendChild(thumbItem);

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

                // 메인 뷰어 상의 해당 이미지 절대 위치 및 높이 계산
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
                    container.scrollTo({ left: sIdx * container.clientWidth, behavior: 'auto' });
                } else if (isHorizontalMode) {
                    container.scrollTo({ left: index * container.clientWidth, behavior: 'auto' });
                } else {
                    window.scrollTo({ top: targetScrollY, behavior: 'auto' });
                }
            };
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
                            
                            // 우측 비교 대상 웹툰 로드 완료 시, 좌측 뷰어의 현재 감상 스크롤 백분율(%)을 기준으로 우측 스크롤을 즉시 정렬합니다. (슬라이스 수/크기가 다른 경우 대비)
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
            // PSD 파일인 경우 파이썬 API로 PNG 변환 요청
            const reader = new FileReader();
            reader.onload = () => {
                const base64Data = reader.result;
                if (window.pywebview && window.pywebview.api && window.pywebview.api.convert_psd_data) {
                    window.pywebview.api.convert_psd_data(base64Data).then(pngDataUrl => {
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

        processedCount++;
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
//  6. UI 유틸리티
// ============================================================
async function checkResumeHistory(key) {
    if (!isResumeEnabled) {
        // 이어서 보기가 비활성화된 경우, 복구 모달을 건너뛰고 스크롤을 무조건 0(최상단)으로 즉시 초기화합니다.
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
    const settings = await window.pywebview.api.get_settings();
    const saved = settings.resume ? settings.resume[key] : null;
    if (saved && parseInt(saved) > 100) {
        resumeModal.style.display = 'flex';
        btnResumeYes.onclick = () => {
            const targetScrollY = parseInt(saved);
            let attempts = 0;
            const maxAttempts = 40; // 최대 4초간 100ms 간격으로 스크롤 시도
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
        if (currentFileKey && window.pywebview && window.pywebview.api) {
            const settings = await window.pywebview.api.get_settings();
            if (!settings.resume) settings.resume = {};
            
            const currentScrollY = isCompareMode ? (container ? parseInt(container.scrollTop) : 0) : parseInt(window.scrollY);
            if (currentScrollY > 100) {
                settings.resume[currentFileKey] = currentScrollY;
            } else {
                delete settings.resume[currentFileKey];
            }
            window.pywebview.api.save_settings(settings);
        }
    }, 500);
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
    
    // 현재 썸네일이 미니맵 화면 범위 밖에 있다면 (미니맵을 휠로 탐색하다 돌아온 경우 포함), 해당 썸네일 페이지로 즉시 복귀 점프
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

let currentActiveThumb = null;

window.addEventListener('scroll', () => {
    saveScrollHistory();
    // 뷰어 스크롤 시 미니맵 수동 탐색 상태를 해제하고 현재 활성 컷 위치로 자동 동기화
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

const settingsScrollBody = document.getElementById('settings-scroll-body');
function syncSettingsScrollHeight() {
    if (!settingsPanel || !settingsScrollBody) return;
    const panelTop = settingsPanel.getBoundingClientRect().top || 80;
    const titleEl = settingsPanel.querySelector('.panel-title');
    const titleH = titleEl ? titleEl.offsetHeight + 12 : 36;
    const hasBottomPinnedMinimap = !isCompareMode &&
        (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) &&
        body.classList.contains('minimap-pinned');
    const bottomReserve = hasBottomPinnedMinimap ? 100 : 0;
    const maxBodyH = Math.max(140, window.innerHeight - bottomReserve - panelTop - 16 - 32 - titleH);
    settingsScrollBody.style.setProperty('max-height', `${maxBodyH}px`, 'important');
}
menuBtn.onclick = () => {
    tLog("⚙️ 메뉴 버튼 클릭됨");
    settingsPanel.classList.toggle('show');
    if (settingsPanel.classList.contains('show')) {
        syncSettingsScrollHeight();
    }
};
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
window.onclick = (e) => { if (!settingsPanel.contains(e.target) && !menuBtn.contains(e.target)) settingsPanel.classList.remove('show'); };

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
                
                // [프리미어 프로 타임라인 Page Scroll 방식]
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

function updatePageIndicator(curr) { pageIndicator.textContent = `${curr} / ${totalFiles}`; }

document.getElementById('toggle-resume').onchange = (e) => {
    isResumeEnabled = e.target.checked;
    window.pywebview.api.save_settings({ app: { resumeEnabled: isResumeEnabled } });
};
document.getElementById('toggle-dark').onchange = (e) => {
    const isDark = e.target.checked;
    body.classList.toggle('dark-mode', isDark);
    try { localStorage.setItem('webtoon_darkMode', isDark ? 'true' : 'false'); } catch (err) {}
    window.pywebview.api.save_settings({ app: { darkMode: isDark } });
};
document.getElementById('toggle-spacing').onchange = (e) => {
    const savedAnchor = getGlobalScrollAnchor();
    body.classList.toggle('spacing-collapsed', e.target.checked);
    window.pywebview.api.save_settings({ app: { spacingCollapsed: e.target.checked } });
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
    const widthSlider = document.getElementById('width-slider');
    if (widthSlider) widthSlider.value = String(savedFitWidthScale);
    const widthValue = document.getElementById('width-value');
    if (widthValue) widthValue.textContent = `${savedFitWidthScale}%`;
    document.getElementById('btn-fit').classList.add('active');
    document.getElementById('btn-original').classList.remove('active');
    window.pywebview.api.save_settings({ app: { viewMode: 'fit' } });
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
    window.pywebview.api.save_settings({ app: { viewMode: 'original' } });
    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    refreshLoadedImagesForViewMode();
    if (typeof syncTwoPagePanState === 'function') syncTwoPagePanState();
    setTimeout(updateMinimapViewportIndicator, 50);
};
// ============================================================
//  크기/모드 조절 시 스크롤 위치 완벽 보존 (Real-Time DOM Viewport Anchor)
// ============================================================

// 1. 실시간 뷰포트 중심 기준 앵커 계산 (어떤 이미지의 몇 % 지점이 화면 중앙에 있는지)
function calculateRealTimeAnchor() {
    const containerEl = document.getElementById('viewer-container');
    const pages = containerEl ? Array.from(containerEl.querySelectorAll('.webtoon-page')) : Array.from(document.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return null;
    
    const viewportMid = window.innerHeight / 2;
    for (let i = 0; i < pages.length; i++) {
        const rect = pages[i].getBoundingClientRect();
        if (rect.top <= viewportMid && rect.bottom >= viewportMid) {
            const ratio = rect.height > 0 ? (viewportMid - rect.top) / rect.height : 0.5;
            return { index: i, ratio: Math.max(0, Math.min(1, ratio)) };
        }
    }
    // Fallback: 화면 중앙에 가장 가까운 페이지 탐색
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

// 2. 계산된 앵커를 새로운 레이아웃에 맞춰 화면 중앙에 정확히 재배치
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

// [추가] 비교 모드용 스크롤 앵커 계산 및 동기화 함수들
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

// 3. 글로벌 앵커 획득 및 복원 통합 인터페이스
function getGlobalScrollAnchor() {
    if (isCompareMode) {
        return {
            mode: 'compare',
            left: calculateCompareAnchor('left'),
            right: calculateCompareAnchor('right')
        };
    } else {
        return {
            mode: 'single',
            anchor: calculateRealTimeAnchor()
        };
    }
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
const ZOOM_MIN = 20;
const ZOOM_MAX = 1000; // 최대 10배(1000%) 확대
const ZOOM_STEP = 10;
let savedFitWidthScale = 100;
let currentFitZoomPercent = 100;
let currentOriginalZoomPercent = 100;
let zoomHudTimer = null;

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

    // 가로/두쪽 보기 + 미니맵 고정 시 하단 미니맵(100px) 위로 띄워 겹침 방지
    const hasBottomPinnedMinimap = !isCompareMode &&
        (body.classList.contains('horizontal-mode') || body.classList.contains('two-page-mode')) &&
        body.classList.contains('minimap-pinned');
    if (hasBottomPinnedMinimap) {
        hud.style.bottom = '116px';
    } else {
        // 가로 스크롤바 생성 시에도 창 하단 기준 물리적 위치가 위로 들리지 않도록 보정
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
            const targetWidth = Math.max(1, Math.round(nw * fitRatio * (currentFitZoomPercent / 100)));
            img.style.setProperty('width', `${targetWidth}px`, 'important');
            return;
        }
    }
    if (!body.classList.contains('view-mode-original') && img.style.width) {
        img.style.removeProperty('width');
    }
}

let zoomSyncAllTimer = null;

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
        // 세로 모드에서는 CSS --container-width만으로 리사이즈되므로 인라인 width가 있는 요소만 정리
        document.querySelectorAll('.viewer-image[style*="width"]').forEach(img => img.style.removeProperty('width'));
        return;
    }
    // 루프 밖에서 컨테이너 크기를 1회만 읽어 레이아웃 스래싱(Read-Write 반복) 제거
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

let zoomMinimapTimer = null;
let wheelZoomRaf = 0;
let pendingWheelZoomDelta = 0;
let pendingWheelZoomX = null;
let pendingWheelZoomY = null;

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
        // 한 프레임에 1스텝(10%)씩 부드럽게 소진해 280->310 같은 배율 점프 방지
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

function isZoomedState() {
    if (body.classList.contains('view-mode-original')) {
        return currentOriginalZoomPercent !== 100;
    }
    return body.classList.contains('zoom-free') || currentFitZoomPercent !== 100;
}

window.addEventListener('dblclick', (e) => {
    if (!body.classList.contains('has-images')) return;
    if (!isZoomedState()) return;
    if ((typeof isSelecting !== 'undefined' && isSelecting) || (typeof isPolyActive !== 'undefined' && isPolyActive)) {
        return;
    }
    if (e.target && e.target.closest && e.target.closest('#settings-panel, #menu-btn, #nav-sidebar, #context-menu, #info-modal, #update-modal-backdrop, #resume-modal, #launch-choice-modal, .poly-handle, button, input, select, a')) {
        return;
    }
    e.preventDefault();
    resetZoomToDefault();
});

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
let altWheelZoomed = false;
let twoPagePanX = 0;
let twoPagePanY = 0;
let twoPagePanStartX = 0;
let twoPagePanStartY = 0;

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
    if ((typeof isSelecting !== 'undefined' && isSelecting) || (typeof isPolyActive !== 'undefined' && isPolyActive)) {
        return;
    }
    if (e.target && e.target.closest && e.target.closest('#settings-panel, #nav-sidebar, #context-menu, #info-modal, #update-modal-backdrop, #resume-modal')) {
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

// [1. 슬라이더 조절 시]
document.getElementById('width-slider').oninput = (e) => {
    const savedAnchor = getGlobalScrollAnchor();
    
    const val = e.target.value;
    body.classList.remove('zoom-free');
    savedFitWidthScale = parseInt(val, 10) || 100;
    currentFitZoomPercent = savedFitWidthScale;
    syncFitZoomState(savedFitWidthScale);
    document.getElementById('width-value').textContent = `${val}%`;
    window.pywebview.api.save_settings({ app: { widthScale: val } });
    
    body.offsetHeight; // 레이아웃 즉시 반영
    restoreGlobalScrollAnchor(savedAnchor);
    updateMinimapViewportIndicator();
};

// [2. 윈도우 창 크기 조절 시]
let _resizeTimer = null;
window.addEventListener('resize', () => {
    const savedAnchor = getGlobalScrollAnchor();
    body.offsetHeight;
    restoreGlobalScrollAnchor(savedAnchor);
    
    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => {
        const afterAnchor = getGlobalScrollAnchor();
        restoreGlobalScrollAnchor(afterAnchor);
    }, 100);
});

// [3. 미니맵 토글 이벤트]
document.getElementById('toggle-minimap').onchange = (e) => {
    const enabled = e.target.checked;
    const savedAnchor = getGlobalScrollAnchor();
    
    body.classList.add('no-transition');
    
    isMinimapEnabled = enabled;
    window.pywebview.api.save_settings({ app: { minimapEnabled: enabled } });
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
        window.pywebview.api.save_settings({ app: { minimapPageScroll: isMinimapPageScrollEnabled } });
    };
}

// 캡처 포맷 변경 이벤트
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

// 커스텀 드롭다운 토글 및 옵션 선택 이벤트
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
        window.pywebview.api.save_settings({ app: { captureFormat: val } });
        if (customDropdown) customDropdown.classList.remove('open');
    };
});

window.addEventListener('click', () => {
    if (customDropdown) customDropdown.classList.remove('open');
});

// 캡처 저장 경로 변경 이벤트
const btnChangeCaptureDir = document.getElementById('btn-change-capture-dir');
if (btnChangeCaptureDir) {
    btnChangeCaptureDir.onclick = async (e) => {
        e.stopPropagation();
        if (window.pywebview && window.pywebview.api) {
            const result = await window.pywebview.api.select_capture_dir();
            if (result) {
                window.pywebview.api.save_settings({ app: { captureDir: result } });
                const captureDirValue = document.getElementById('capture-dir-value');
                if (captureDirValue) {
                    captureDirValue.textContent = result;
                    captureDirValue.title = result;
                }
            }
        }
    };
}

const btnResetCaptureDir = document.getElementById('btn-reset-capture-dir');
if (btnResetCaptureDir) {
    btnResetCaptureDir.onclick = (e) => {
        e.stopPropagation();
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { captureDir: "" } });
            const captureDirValue = document.getElementById('capture-dir-value');
            if (captureDirValue) {
                captureDirValue.textContent = "기본 (사진/Webtoon capture)";
                captureDirValue.title = "기본 사진 저장 폴더";
            }
            showToast("기본 저장 폴더로 초기화되었습니다.", "camera");
        }
    };
}

// 아코디언 접기/펼치기 공용 토글 이벤트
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

// 캡처 정밀 돋보기(스코프) On/Off 이벤트
const toggleCaptureLoupe = document.getElementById('toggle-capture-loupe');
if (toggleCaptureLoupe) {
    toggleCaptureLoupe.addEventListener('change', (e) => {
        isCaptureLoupeEnabled = e.target.checked;
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { captureLoupeEnabled: isCaptureLoupeEnabled } });
        }
    });
}

// 캡처 클립보드 자동 복사 On/Off 이벤트
const toggleCaptureClipboard = document.getElementById('toggle-capture-clipboard');
if (toggleCaptureClipboard) {
    toggleCaptureClipboard.addEventListener('change', (e) => {
        isCaptureClipboardEnabled = e.target.checked;
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { captureClipboard: isCaptureClipboardEnabled } });
        }
    });
}

// 드래그 후 바로 캡처 On/Off 이벤트
const toggleCaptureInstant = document.getElementById('toggle-capture-instant');
if (toggleCaptureInstant) {
    toggleCaptureInstant.addEventListener('change', (e) => {
        isCaptureInstantEnabled = e.target.checked;
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { captureInstant: isCaptureInstantEnabled } });
        }
    });
}

let _lastEdgeToastAt = 0;
function stepHorizontalPage(dir) {
    if (!container) return;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    if (dir > 0 && container.scrollLeft >= maxScrollLeft - 2) {
        const now = Date.now();
        if (now - _lastEdgeToastAt > 800) {
            _lastEdgeToastAt = now;
            showToast("마지막 페이지입니다.", "info");
        }
        return;
    }
    container.scrollBy({ left: dir * container.clientWidth, behavior: 'smooth' });
}

// 단축키 로직 수정 (기존 window.onkeydown을 찾아서 내용을 추가하세요)
const originalOnKeyDown = window.onkeydown;
window.onkeydown = (e) => {
    // Escape 키로 캡처 취소
    if (e.key === 'Escape' && typeof isSelecting !== 'undefined' && isSelecting) {
        endCropCapture(null);
        return;
    }

    if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && body.classList.contains('has-images') && !(typeof isSelecting !== 'undefined' && isSelecting) && !(typeof isPolyActive !== 'undefined' && isPolyActive) && container) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
            e.preventDefault();
            stepHorizontalPage(1);
            return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
            e.preventDefault();
            stepHorizontalPage(-1);
            return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            return;
        }
    }

    // [추가] 영역 지정 캡처 조절 단계에서 Enter 키로 캡처 확정
    if (e.key === 'Enter' && typeof isSelecting !== 'undefined' && isSelecting && typeof cropStep !== 'undefined' && cropStep === 'adjust') {
        e.preventDefault();
        confirmCropCapture();
        return;
    }

    // [추가] 영역 지정 캡처 조절 단계에서 Alt+방향키로 1px 정밀 이동
    if (e.altKey && typeof isSelecting !== 'undefined' && isSelecting && typeof cropStep !== 'undefined' && cropStep === 'adjust' && cropDocRect) {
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


    // 포커스가 input이나 textarea에 있을 때는 단축키를 무시합니다.
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)) {
        if (originalOnKeyDown) originalOnKeyDown(e);
        return;
    }

    // 기존 스크롤 로직 실행
    if (originalOnKeyDown) originalOnKeyDown(e);

    const key = e.key.toLowerCase();



    // [추가] M 키를 누르면 미니맵 토글 (한글 입력 상태 'ㅡ' 및 물리 키 'KeyM' 대응)
    if (key === 'm' || key === 'ㅡ' || e.code === 'KeyM') {
        const toggle = document.getElementById('toggle-minimap');
        if (toggle) {
            toggle.checked = !toggle.checked;
            toggle.dispatchEvent(new Event('change'));
            e.preventDefault();
            e.stopPropagation();
        }
    }

    // [추가] Alt+C 키를 누르면 현재 화면 캡처 (한글 입력 상태 'ㅊ' 및 물리 키 'KeyC' 대응)
    if (e.altKey && (key === 'c' || key === 'ㅊ' || e.code === 'KeyC') && !(typeof isSelecting !== 'undefined' && isSelecting)) {
        const btn = document.getElementById('btn-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    // [추가] Alt+X 키를 누르면 영역 지정 캡처 (한글 입력 상태 'ㅌ' 및 물리 키 'KeyX' 대응)
    if (e.altKey && (key === 'x' || key === 'ㅌ' || e.code === 'KeyX') && !(typeof isSelecting !== 'undefined' && isSelecting) && !(typeof isPolyActive !== 'undefined' && isPolyActive)) {
        const btn = document.getElementById('btn-crop-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    // [추가] Alt+Z 키를 누르면 자유형(4점) 영역 지정 캡처 (한글 입력 상태 'ㅋ' 및 물리 키 'KeyZ' 대응)
    if (e.altKey && (key === 'z' || key === 'ㅋ' || e.code === 'KeyZ') && !(typeof isSelecting !== 'undefined' && isSelecting) && !(typeof isPolyActive !== 'undefined' && isPolyActive)) {
        const btn = document.getElementById('btn-poly-capture');
        if (btn) {
            btn.click();
            e.preventDefault();
            e.stopPropagation();
        }
    }

    // [추가] Alt+0 키를 누르면 배율 100% 초기화
    if (e.altKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') && !(typeof isSelecting !== 'undefined' && isSelecting) && !(typeof isPolyActive !== 'undefined' && isPolyActive)) {
        resetZoomToDefault();
        e.preventDefault();
        e.stopPropagation();
    }
};

// dropOverlay 전역 변수를 재사용합니다. (중복 선언 제거됨)

window.addEventListener('dragover', (e) => { 
    e.preventDefault(); 
    if (dropOverlay) dropOverlay.style.display = 'flex';
});

window.addEventListener('dragleave', (e) => { 
    e.preventDefault(); 
    // 드래그가 화면 밖으로 완전히 나갔을 때만 숨깁니다.
    if (e.relatedTarget === null || e.fromElement === null) {
        if (dropOverlay) dropOverlay.style.display = 'none';
    }
});

window.addEventListener('drop', async (e) => { 
    e.preventDefault(); 
    if (dropOverlay) dropOverlay.style.display = 'none';
    
    let side = 'left';
    if (isCompareMode) {
        const clientX = e.clientX;
        const width = window.innerWidth;
        if (clientX > width / 2) {
            side = 'right';
        }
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

    if (window.__WAILS_APP__) {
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
        return;
    }

    // 1. Windows WebView2인 경우 postMessageWithAdditionalObjects로 실제 OS 파일 경로를 파이썬으로 전달
    const filesArray = [];
    if (e.dataTransfer) {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            for (let i = 0; i < e.dataTransfer.files.length; i++) {
                filesArray.push(e.dataTransfer.files[i]);
            }
        } else if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
            for (let i = 0; i < e.dataTransfer.items.length; i++) {
                const f = e.dataTransfer.items[i].getAsFile();
                if (f) filesArray.push(f);
            }
        }
    }

    if (window.chrome && window.chrome.webview && window.chrome.webview.postMessageWithAdditionalObjects && filesArray.length > 0) {
        try {
            dLog(`[DnD] postMessageWithAdditionalObjects 전송: ${filesArray.length}개 파일`);
            window.chrome.webview.postMessageWithAdditionalObjects('FilesDropped', filesArray);
            // .NET on_script_notify 비동기 메시지 수신 대기
            await new Promise(r => setTimeout(r, 120));
            if (window.pywebview && window.pywebview.api && window.pywebview.api.process_dropped_paths) {
                let res = await window.pywebview.api.process_dropped_paths();
                if (!res || !res.files || res.files.length === 0) {
                    await new Promise(r => setTimeout(r, 100));
                    res = await window.pywebview.api.process_dropped_paths();
                }
                dLog("[DnD] process_dropped_paths 수신 결과: " + JSON.stringify(res));
                if (res && res.files && res.files.length > 0) {
                    finalizePathAndRender(res, side);
                    return;
                }
            }
        } catch (dndErr) {
            dLog("[DnD] Native WebView2 DnD 처리 예외, 폴백 로직 시도: " + dndErr);
        }
    }

    // 2. 일반 브라우저 / 폴백 JS 처리
    if (e.dataTransfer && e.dataTransfer.items) {
        const entries = [];
        for (let i = 0; i < e.dataTransfer.items.length; i++) {
            const item = e.dataTransfer.items[i];
            if (item.kind === 'file') {
                const entry = item.webkitGetAsEntry();
                if (entry) entries.push(entry);
            }
        }
        if (entries.length > 0) {
            const files = await getFilesFromEntries(entries);
            if (files.length > 0) startProcess(files, side);
        }
    } else if (e.dataTransfer && e.dataTransfer.files.length > 0) {
        startProcess(Array.from(e.dataTransfer.files), side);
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

// ============================================================
//  토스트 알림(Toast Notification) 함수
// ============================================================
function getToastCenterX() {
    const container = document.getElementById('viewer-container');
    const isCompare = document.body.classList.contains('compare-mode');
    
    let rect = null;
    if (isCompare) {
        const wrapper = document.getElementById('split-wrapper');
        if (wrapper) rect = wrapper.getBoundingClientRect();
    } else if (container) {
        rect = container.getBoundingClientRect();
    }
    
    if (rect) {
        // Calculate the visible horizontal center of the rect within the viewport
        const visibleLeft = Math.max(rect.left, 0);
        const visibleRight = Math.min(rect.right, window.innerWidth);
        return (visibleLeft + visibleRight) / 2;
    }
    
    // Fallback: center of the viewport excluding the pinned minimap
    const hasMinimapPinned = document.body.classList.contains('minimap-pinned');
    const rightOffset = hasMinimapPinned ? 100 : 0;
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
    
    // Position toast relative to the webtoon image's horizontal center!
    const centerX = getToastCenterX();
    toast.style.left = `${centerX}px`;
    
    toast.classList.add('show');
    
    if (toast.timeoutId) clearTimeout(toast.timeoutId);
    toast.timeoutId = setTimeout(() => {
        toast.classList.remove('show');
    }, 2500);
}

// ============================================================
//  7. 스크롤 가속 엔진 (Smooth Scroll Engine)
// ============================================================

let lastActiveComparePane = null;

function updateScroll() {
    if (isAccelEnabled) {
        // 1. 수직 스크롤 처리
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

        // 2. 수평 스크롤 처리 (Shift + 휠 대응)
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
    // Alt + 스크롤 휠: 자유 확대/축소 (20% ~ 400%)
    if (e.altKey) {
        e.preventDefault();
        altWheelZoomed = true;
        if ((typeof isSelecting !== 'undefined' && isSelecting) || (typeof isPolyActive !== 'undefined' && isPolyActive)) {
            return;
        }
        if (!body.classList.contains('has-images') || e.deltaY === 0) {
            return;
        }
        const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
        scheduleWheelZoom(delta, e.clientX, e.clientY);
        return;
    }

    // 마우스가 미니맵(사이드바) 영역 내에 물리적으로 위치할 때 수동 스크롤 처리
    const sidebar = document.getElementById('nav-sidebar');
    if (sidebar) {
        const rect = sidebar.getBoundingClientRect();
        const isBottomMinimap = isBottomMinimapMode();
        const isMinimapVisible = isBottomMinimap
            ? rect.top < window.innerHeight
            : rect.left < window.innerWidth;
        // 미니맵이 화면 안으로 들어와있는 상태이고, 마우스 포인터가 미니맵 영역 내부에 위치하는지 검사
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

    // 마우스가 설정 패널(#settings-panel) 영역 내에 위치할 때 패널 내부 스크롤 처리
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

    // 비교보기 모드 시 마우스 위치에 따른 스플릿 창 스크롤 처리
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

        // 일반 휠 스크롤 (가속/스텝 둘 다 꺼짐)
        activePane.scrollTop += e.deltaY;
        return;
    }

    // 가로 보기 / 두쪽 보기 모드 휠 페이지 넘김
    if ((isHorizontalMode || isTwoPageMode) && !isCompareMode && body.classList.contains('has-images') && !(typeof isSelecting !== 'undefined' && isSelecting) && container) {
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

    // 1. 빠른 스텝 스크롤 처리
    if (isStepScrollEnabled) {
        e.preventDefault();
        const direction = e.deltaY > 0 ? 1 : -1;
        window.scrollBy(0, direction * stepAmount);
        return;
    }

    // 2. 스크롤 가속 처리
    if (!isAccelEnabled) return;

    // 브라우저 기본 스크롤 동작 차단
    e.preventDefault();

    // Shift 키를 누르고 있거나, 트랙패드의 가로 스크롤 감지 시
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        // deltaY 값을 가로(X) 속도로 전환하여 적용합니다.
        scrollVelocityX += (e.deltaX || e.deltaY) * accelFactor;
    } else {
        // 일반적인 수직 스크롤
        scrollVelocityY += e.deltaY * accelFactor;
    }
}, { passive: false });

// (토글 이벤트 부분)
const accelToggle = document.getElementById('toggle-accel');
const stepToggle = document.getElementById('toggle-step-scroll');
const stepSlider = document.getElementById('step-slider');

if (accelToggle) {
    accelToggle.onchange = (e) => {
        isAccelEnabled = e.target.checked;
        window.pywebview.api.save_settings({ app: { scrollAccel: isAccelEnabled } });
        
        if (isAccelEnabled) {
            // 스텝 스크롤 해제
            isStepScrollEnabled = false;
            window.pywebview.api.save_settings({ app: { stepScroll: false } });
            if(stepToggle) {
                stepToggle.checked = false;
                document.getElementById('step-slider-container').style.display = 'none';
            }
        } else {
            scrollVelocityY = 0; scrollVelocityX = 0;
        }
    };
}

if (stepToggle) {
    stepToggle.onchange = (e) => {
        isStepScrollEnabled = e.target.checked;
        window.pywebview.api.save_settings({ app: { stepScroll: isStepScrollEnabled } });
        
        if (isStepScrollEnabled) {
            // 가속 스크롤 해제
            isAccelEnabled = false;
            window.pywebview.api.save_settings({ app: { scrollAccel: false } });
            if(accelToggle) accelToggle.checked = false;
            scrollVelocityY = 0; scrollVelocityX = 0;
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
        window.pywebview.api.save_settings({ app: { stepAmount: stepAmount } });
    };
}


// ============================================================
//  8. 비저블 영역 캡처 기능 (Visible Area Capture) - 여백 제거 버전
// ============================================================

function hasLoadedImages() {
    const hasLeft = document.body.classList.contains('has-images') && container && container.querySelectorAll('.webtoon-page').length > 0;
    const hasRight = containerRight && containerRight.classList.contains('has-images-right') && containerRight.querySelectorAll('.webtoon-page').length > 0;
    return hasLeft || hasRight;
}

document.getElementById('btn-capture').onclick = async () => {
    if (!hasLoadedImages()) {
        showToast("캡처를 수행할 수 없습니다.", "alert");
        return;
    }
    try {
        // 현재 화면(Viewport) 영역을 캡처 대상으로 지정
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
// ============================================================
//  9. 영역 지정 캡처 (Crop Capture) & 자유형 4점 캡처 (Poly Capture)
// ============================================================

let isSelecting = false;
let startX, startY;
let startScrollLeft = 0;
let startScrollTop = 0;
let currentDragX = 0;
let currentDragY = 0;
let activeDragContainer = null;
let autoScrollTimer = null;

// [자유형 캡처 상태 변수]
let isPolyActive = false;
let polyStep = 'none'; // 'none' | 'drag' | 'adjust'
let polyDocPoints = []; // 4개 꼭짓점 [{docX, docY}, ...]
let activePolyHandle = null;

// [클립보드 및 원형 돋보기(스코프) 상태 변수]
let isCaptureClipboardEnabled = true;
let isCaptureInstantEnabled = false;
let isHorizontalMode = false;
let isTwoPageMode = false;
let isTwoPageRtl = false;
let isTwoPageCover = true;
let recentHistory = [];
let _horizontalWheelLockUntil = 0;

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
            if (!window.pywebview || !window.pywebview.api || !window.pywebview.api.open_history_path) return;
            const res = await window.pywebview.api.open_history_path(item.path, !!item.isZip);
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
                if (window.pywebview && window.pywebview.api) {
                    window.pywebview.api.save_settings({ history: recentHistory });
                }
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
    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.save_settings({ history: recentHistory });
    }
    renderRecentHistory();
}

const btnClearHistory = document.getElementById('btn-clear-history');
if (btnClearHistory) {
    btnClearHistory.addEventListener('click', (e) => {
        e.stopPropagation();
        recentHistory = [];
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ history: [] });
        }
        renderRecentHistory();
    });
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
        const sIdx = spreads.findIndex(pair => pair.includes(targetIdx));
        container.scrollLeft = Math.max(0, sIdx) * container.clientWidth;
        return;
    }
    if (isHorizontalMode && !isCompareMode && container.clientWidth > 0) {
        container.scrollLeft = targetIdx * container.clientWidth;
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
}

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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { horizontalMode: isHorizontalMode, twoPageMode: isTwoPageMode } });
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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { twoPageMode: isTwoPageMode, horizontalMode: isHorizontalMode } });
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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { twoPageRtl: false } });
        }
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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { twoPageRtl: true } });
        }
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}

const toggleTwoPageCover = document.getElementById('toggle-two-page-cover');
if (toggleTwoPageCover) {
    toggleTwoPageCover.addEventListener('change', (e) => {
        isTwoPageCover = e.target.checked;
        applyTwoPageSpreadLayout();
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { twoPageCover: isTwoPageCover } });
        }
        setTimeout(updateMinimapViewportIndicator, 50);
    });
}
let isCaptureLoupeEnabled = true;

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
let cropStep = 'none'; // 'none' | 'drag' | 'adjust'
let cropDocRect = null; // { docLeft, docTop, width, height }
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
    return { left, top, width: w, height: h };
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

    if (persist && window.pywebview && window.pywebview.api) {
        window.pywebview.api.save_settings({ app: { captureAspectRatio: valid } });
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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.save_settings({ app: { captureCustomRatio: { w: customCropW, h: customCropH } } });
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
    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.save_settings({ app: { captureCustomRatio: { w, h } } });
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

    // 기존 조절점 반경(12px) 안이면 선 추가 대상에서 제외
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

// [원형 스코프(돋보기) 실시간 확대 렌더링 함수]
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
    const zoom = 2.5; // 2.5배 확대
    const srcRadius = (loupeSize / zoom) / 2; // 샘플링 반경 (24px)

    captureLoupeCtx.imageSmoothingEnabled = false;
    captureLoupeCtx.clearRect(0, 0, loupeSize, loupeSize);

    // 기본 배경 어둡게 채우기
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

            // 돋보기 샘플링 영역과 이미지 바운딩 교차 검사
            if (sampleRight > r.left && sampleLeft < r.right && sampleBottom > r.top && sampleTop < r.bottom) {
                const scaleX = nw / r.width;
                const scaleY = nh / r.height;

                // 교차 영역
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

    // 스마트 위치 배치 (마우스 우상단 우선, 화면 이탈 방지)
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
    const currentScrollLeft = curScroll.x;
    const currentScrollTop = curScroll.y;
    
    const deltaScrollX = currentScrollLeft - startScrollLeft;
    const deltaScrollY = currentScrollTop - startScrollTop;
    
    const adjustedStartX = startX - deltaScrollX;
    const adjustedStartY = startY - deltaScrollY;
    
    // 웹툰 이미지 영역 기준 경계값 계산 및 제한 적용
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
                updateSelectionBox();
                updateLoupe(currentDragX, currentDragY, activeDragContainer);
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

// [자유형 캡처 오버레이 및 툴바 업데이트]
function updatePolyOverlayUI() {
    if (!isPolyActive || polyDocPoints.length < 3) return;

    const scroll = getScrollOffset(activeDragContainer);
    const screenPoints = polyDocPoints.map(p => ({
        x: p.docX - scroll.x,
        y: p.docY - scroll.y
    }));

    // SVG polygon points 업데이트
    const ptsString = screenPoints.map(p => `${p.x},${p.y}`).join(' ');
    if (polyPolygon) polyPolygon.setAttribute('points', ptsString);
    if (polySvg) polySvg.style.display = 'block';

    // 동적 핸들 위치 업데이트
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

    // 툴바 위치 업데이트 (4개 점 하단 중심)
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

// [자유형 캡처 취소 및 정리]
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

    // 캡처 완료/취소 시 원래 레이아웃으로 부드럽게 복원 (스크롤 앵커 동기화)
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

// [자유형 캡처 완료 실행]
async function confirmPolyCapture() {
    if (!isPolyActive || polyDocPoints.length < 3) return;

    const scroll = getScrollOffset(activeDragContainer);
    const screenPoints = polyDocPoints.map(p => ({
        x: p.docX - scroll.x,
        y: p.docY - scroll.y
    }));

    // 축소 상태의 정확한 좌표계에서 먼저 고화질 캡처 수행 후 복원
    await capturePolygonHighRes(screenPoints, "Poly");
    cleanUpPolyCapture();
}

// 툴바 버튼 이벤트 연결
if (btnPolyConfirm) btnPolyConfirm.onclick = (e) => { e.stopPropagation(); confirmPolyCapture(); };
if (btnPolyCancel) btnPolyCancel.onclick = (e) => { e.stopPropagation(); cancelPolyCapture(); };

// 초기 4개 핸들 이벤트 연결
polyHandles.forEach((handle, idx) => {
    bindPolyHandleEvents(handle, idx);
});

// 직사각형 영역 캡처 버튼 이벤트
document.getElementById('btn-crop-capture').onclick = async () => {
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

// [추가] 자유형 4점 영역 캡처 버튼 이벤트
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
    // 툴바 내부 클릭 시 캡처 드래그 취소 방지
    if (polyToolbar && (polyToolbar === e.target || polyToolbar.contains(e.target))) {
        return;
    }
    if (cropRatioToolbar && (cropRatioToolbar === e.target || cropRatioToolbar.contains(e.target))) {
        return;
    }

    // 핸들 위에서 mousedown인 경우 핸들러에서 처리
    if (e.target.classList && e.target.classList.contains('poly-handle')) {
        return;
    }

    // 자유형 조절 모드에서 선(Edge) 위 클릭 시 해당 위치에 새 조절점 추가 후 즉시 드래그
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
    
    // 브라우저의 기본 드래그/선택 동작을 완전히 방지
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

    // 0. 직사각형 영역 조절 단계 (핸들 리사이즈 / 박스 이동)
    if (isSelecting && cropStep === 'adjust' && cropDocRect) {
        const bounds = getImageBounds(activeDragContainer);
        const scroll = getScrollOffset(activeDragContainer);

        if (activeCropHandle !== null) {
            const left = cropDocRect.docLeft - scroll.x;
            const top = cropDocRect.docTop - scroll.y;
            const right = left + cropDocRect.width;
            const bottom = top + cropDocRect.height;

            // 반대편 꼭짓점을 고정(anchor)으로 계산
            const anchors = [
                { x: right, y: bottom }, // handle 0 (TL) -> anchor BR
                { x: left, y: bottom },  // handle 1 (TR) -> anchor BL
                { x: left, y: top },     // handle 2 (BR) -> anchor TL
                { x: right, y: top }     // handle 3 (BL) -> anchor TR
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
            updateLoupe(clampedX, clampedY, activeDragContainer);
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
            updateLoupe(clampedX, clampedY, activeDragContainer);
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

    // 1. 자유형 조절 모드에서 핸들 드래그 중인 경우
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

    // 1-2. 자유형 조절 모드에서 선(Edge) 위 호버 시 조절점 추가 커서 및 미리보기 표시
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

    // 2. 영역 지정 캡처 또는 자유형 기본 드래그 단계인 경우
    if ((isSelecting && cropStep === 'drag') || (isPolyActive && polyStep === 'drag')) {
        const overToolbar = (cropRatioToolbar && (cropRatioToolbar === e.target || cropRatioToolbar.contains(e.target))) ||
                            (polyToolbar && (polyToolbar === e.target || polyToolbar.contains(e.target)));
        if (overToolbar && !isCropDragging) {
            hideLoupe();
            return;
        }
        if (e.buttons === 1 && (isCropDragging || (isPolyActive && polyStep === 'drag'))) {
            updateSelectionBox();
            updateLoupe(currentDragX, currentDragY, activeDragContainer);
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
    // 1. 자유형 조절 모드 핸들 드래그 종료
    if (isPolyActive && polyStep === 'adjust' && activePolyHandle !== null) {
        polyHandles.forEach(h => { if (h) h.classList.remove('dragging'); });
        activePolyHandle = null;
        stopAutoScrollLoop();
        hideLoupe();
        return;
    }

    // 2. 자유형 드래그 단계 완료 -> 모서리 조절 단계로 전환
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
            // 4개 꼭짓점 문서 절대 좌표 생성 (0: 좌상, 1: 우상, 2: 우하, 3: 좌하)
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

    // 3. 직사각형 영역 캡처 (방식 B: 드래그 완료 후 조절 단계 진입, 조절 중 마우스 떼면 상태 유지)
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

// 스크롤 시 선택 영역 및 자유형 오버레이 실시간 업데이트 (마우스 휠 스크롤 대응)
window.addEventListener('scroll', () => {
    if ((isSelecting && cropStep === 'drag') || (isPolyActive && polyStep === 'drag')) {
        updateSelectionBox();
    } else if (isSelecting && cropStep === 'adjust') {
        updateCropAdjustUI();
    } else if (isPolyActive && polyStep === 'adjust') {
        updatePolyOverlayUI();
    }
}, true);

// 영역 지정 캡처 종료/취소 처리 공통 함수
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
        // 비교보기 모드: 이미지 복원 직전 좌/우 화면의 중앙 앵커를 계산합니다.
        const leftAnchor = calculateCompareAnchor('left');
        const rightAnchor = calculateCompareAnchor('right');

        document.body.classList.add('selecting-transition');
        isSelecting = false;
        document.body.classList.remove('selecting');
        selectionBox.style.display = 'none';

        // 미니맵 마우스 튐 방지
        const sidebar = document.getElementById('nav-sidebar');
        const trigger = document.getElementById('nav-trigger');
        if (sidebar && trigger) {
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

        // 150ms 트랜지션 동안 매 프레임 앵커 기반 스크롤 동기화 수행
        animateCompareAnchor(leftAnchor, rightAnchor, 150);

        setTimeout(() => {
            document.body.classList.remove('selecting-transition');
        }, 150);

        if (rect && rect.width >= 5 && rect.height >= 5) {
            await captureHighRes(rect, "Crop");
        } else {
            showToast("캡처가 취소되었습니다.", "x");
        }
        return;
    }

    // 원래 레이아웃으로 돌아가기 전 앵커를 최신화
    const anchor = calculateRealTimeAnchor();

    // 트랜지션 효과 적용 클래스 추가
    document.body.classList.add('selecting-transition');
    isSelecting = false;
    document.body.classList.remove('selecting');
    selectionBox.style.display = 'none';

    // 미니맵 마우스 튐 방지
    const sidebar = document.getElementById('nav-sidebar');
    const trigger = document.getElementById('nav-trigger');
    if (sidebar && trigger) {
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

    // 애니메이션 프레임마다 스크롤을 앵커에 정교하게 동기화
    animateScrollAnchor(anchor, 150);

    setTimeout(() => {
        document.body.classList.remove('selecting-transition');
    }, 150);

    if (rect && rect.width >= 5 && rect.height >= 5) {
        await captureHighRes(rect, "Crop");
    } else {
        showToast("캡처가 취소되었습니다.", "x");
    }
}

/**
 * [핵심] 고화질 원본 해상도 캡처 공통 함수 (직사각형)
 * @param {Object} rect - 캡처할 영역 (화면 좌표 기준: left, top, right, bottom, width, height)
 * @param {String} type - 파일명에 포함할 타입 (Pure, Crop 등)
 */
async function captureHighRes(rect, type) {
    const btn = (type === "Crop") ? document.getElementById('btn-crop-capture') : document.getElementById('btn-capture');
    const originalBtnHTML = btn.innerHTML;
    
    try {
        btn.innerHTML = `${ICON_MAP.loader}<span>고화질 추출 중...</span>`;
        [menuBtn, pageIndicator].forEach(el => el.style.visibility = 'hidden');

        // 비교 모드에서는 rect(선택 영역)가 속한 컨테이너만을 대상으로 제한합니다.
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
        const minLeft = imgBounds.left;
        const maxRight = imgBounds.right;
        const minTop = imgBounds.top;
        const maxBottom = imgBounds.bottom;

        // 1. 영역 보정 (배경 제외 및 화면 범위 제한)
        const finalLeft = Math.max(rect.left, minLeft);
        const finalRight = Math.min(rect.right, maxRight);
        const finalTop = Math.max(rect.top, minTop);
        const finalBottom = Math.min(rect.bottom, maxBottom);
        const finalWidth = finalRight - finalLeft;
        const finalHeight = finalBottom - finalTop;

        if (finalWidth <= 0 || finalHeight <= 0) {
            showToast("캡처할 영역이 이미지 바깥입니다.", "alert");
            return;
        }

        // 2. 배율 계산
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
        const scaleRatio = scaleRatioX;

        const outWidth = Math.max(1, Math.round(finalWidth * scaleRatioX));
        const outHeight = Math.max(1, Math.round(finalHeight * scaleRatioY));
        const format = currentCaptureFormat || "png";
        const now = new Date();
        const timestamp = now.toISOString().slice(0,10).replace(/-/g,'') + "_" + 
                          now.getHours().toString().padStart(2,'0') + 
                          now.getMinutes().toString().padStart(2,'0') + 
                          now.getSeconds().toString().padStart(2,'0');
        const fileExt = format === "jpeg" ? "jpg" : format;
        const filename = `Webtoon_${type}_${timestamp}.${fileExt}`;

        // 3-A. 백엔드 원본 직접 크롭 경로 (표시용 리사이즈 상태에서도 100% 원본 화질 + 캔버스 크기 한계 회피)
        if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.capture_original_region === 'function') {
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
                const success = await window.pywebview.api.capture_original_region({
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

        // 3-B. 폴백: 프론트엔드 캔버스 캡처 (로컬 드래그 Blob / 심리스 캔버스용)
        const canvas = document.createElement('canvas');
        canvas.width = outWidth;
        canvas.height = outHeight;
        const ctx = canvas.getContext('2d');

        // 4. 원본 데이터 그리기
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

        if (window.pywebview && window.pywebview.api) {
            const success = await window.pywebview.api.save_image(dataUrl, filename);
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

/**
 * [추가] 자유형 4점 다각형 고화질 원본 해상도 캡처 함수
 * @param {Array<{x: number, y: number}>} screenPoints - 화면 좌표 기준 4개 꼭짓점
 * @param {String} type - 파일명에 포함할 타입 (Poly)
 */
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
        const minLeft = imgBounds.left;
        const maxRight = imgBounds.right;
        const minTop = imgBounds.top;
        const maxBottom = imgBounds.bottom;

        const finalLeft = Math.max(minX, minLeft);
        const finalRight = Math.min(maxX, maxRight);
        const finalTop = Math.max(minY, minTop);
        const finalBottom = Math.min(maxY, maxBottom);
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

        // [핵심] 4개 꼭짓점 다각형 클리핑 패스 적용 (외곽은 투명하게 처리됨)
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

        // 클리핑 영역 내에 고화질 웹툰 이미지 렌더링 (표시용 리사이즈 상태면 해당 페이지만 원본 임시 로드)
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
                if (imgEl.tagName === 'IMG' && page.dataset.rawPath && window.pywebview && window.pywebview.api &&
                    (page.dataset.isStripped === '1' || !imgEl.src || imgEl.src.includes('?w=') || imgEl.src.includes('&h='))) {
                    const origUrl = await window.pywebview.api.get_image_data(page.dataset.rawPath);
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
        const timestamp = now.toISOString().slice(0,10).replace(/-/g,'') + "_" + 
                          now.getHours().toString().padStart(2,'0') + 
                          now.getMinutes().toString().padStart(2,'0') + 
                          now.getSeconds().toString().padStart(2,'0');
        
        const fileExt = format === "jpeg" ? "jpg" : format;
        const filename = `Webtoon_${type}_${timestamp}.${fileExt}`;

        if (isCaptureClipboardEnabled) {
            copyDataUrlToClipboard(dataUrl);
        }

        if (window.pywebview && window.pywebview.api) {
            const success = await window.pywebview.api.save_image(dataUrl, filename);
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
    // 자유형 캡처 중 Enter 키로 캡처 완료
    if (e.key === 'Enter' && isPolyActive && polyStep === 'adjust') {
        e.preventDefault();
        confirmPolyCapture();
        return;
    }

    // Escape 키로 캡처 취소
    if (e.key === 'Escape') {
        hideLoupe();
        if (isPolyActive) {
            cancelPolyCapture();
        } else if (isSelecting) {
            endCropCapture(null);
        }
    }
});

// ============================================================
//  10. 비교보기 (Compare Mode) 및 스크롤 동기화 연동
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
        }
    });
}

if (containerRight) {
    containerRight.addEventListener('scroll', () => {
        if (isCompareMode) {
            syncScroll(containerRight, container);
            queueMinimapUpdate();
        }
    });
}

// [추가] 컨텍스트 메뉴 상태값 및 온오프 가시성 동적 스타일 제어 함수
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

// [리팩토링] 비교 모드 및 스크롤 동기화 공통 제어 함수
function setCompareMode(enabled) {
    if (isCompareMode === enabled) return; // 상태가 바뀌지 않으면 무시
    
    // 1. 전환 직전 보고 있던 화면 중앙의 웹툰 컷 앵커 추출
    let anchor = null;
    if (isCompareMode) {
        // 비교 모드 -> 단일 모드: 현재 비교 모드의 좌측 뷰어 기준 앵커 획득
        anchor = calculateCompareAnchor('left');
    } else {
        // 단일 모드 -> 비교 모드: 현재 일반 window 뷰어 기준 앵커 획득
        anchor = calculateRealTimeAnchor();
    }

    // 2. 모드 상태 및 CSS 클래스 토글 적용
    isCompareMode = enabled;
    body.classList.toggle('compare-mode', isCompareMode);
    
    if (containerRight) {
        containerRight.style.display = isCompareMode ? 'block' : 'none';
    }
    
    if (isCompareMode) {
        body.style.overflow = 'hidden';
    } else {
        body.style.removeProperty('overflow');
        // 비교모드를 껐다 켜더라도 프로그램 종료 전까지는 우측 웹툰 내용이 세션 동안 그대로 보존됩니다.
    }
    
    // 3. 레이아웃 변화가 완료된 후 새 스크롤 컨텍스트로 앵커 위치 복원
    if (anchor) {
        setTimeout(() => {
            if (isCompareMode) {
                // 비교 모드가 켜진 경우: 채취한 앵커를 좌측 컨테이너 스크롤에 투영
                if (container) {
                    const pages = Array.from(container.querySelectorAll('.webtoon-page'));
                    const page = pages[anchor.index];
                    if (page) {
                        const targetScrollY = page.offsetTop + (page.clientHeight * anchor.ratio) - (container.clientHeight / 2);
                        container.scrollTop = targetScrollY;
                    }
                }
                // 동기화 옵션 켜져있으면 좌측 스크롤에 맞춰 우측 동기화
                if (isScrollSync && container && containerRight) {
                    syncScroll(container, containerRight);
                }
            } else {
                // 단일 모드로 복귀한 경우: 채취한 앵커를 window 스크롤에 투영
                const pages = document.querySelectorAll('.webtoon-page');
                const page = pages[anchor.index];
                if (page) {
                    const targetScrollY = page.offsetTop + (page.clientHeight * anchor.ratio) - (window.innerHeight / 2);
                    window.scrollTo(0, targetScrollY);
                }
            }
            updateCtxMenuUI();
            updateMinimapViewportIndicator();
        }, 0);
    } else {
        updateCtxMenuUI();
        setTimeout(updateMinimapViewportIndicator, 100);
    }
}

function setScrollSync(enabled) {
    isScrollSync = enabled;
    if (isScrollSync && container && containerRight) {
        syncScroll(container, containerRight);
    }
    updateCtxMenuUI();
}

window.finalizePathAndRender = finalizePathAndRender;
window.setCompareMode = setCompareMode;
window.setScrollSync = setScrollSync;
window.getIsCompareMode = () => isCompareMode;
window.getIsScrollSync = () => isScrollSync;
window.triggerOpenDialog = triggerOpenDialog;


async function tLog(msg) {
    console.log(msg);
    if (window.pywebview && window.pywebview.api && window.pywebview.api.debug_log) {
        window.pywebview.api.debug_log(msg);
    }
}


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

    // 플랫폼별 웹뷰 렌더링 엔진 표기 (macOS: WKWebView, Windows: WebView2)
    const techEl = document.getElementById('info-app-tech') || document.querySelector('.info-app-tech');
    if (techEl) {
        if (window.__WAILS_APP__) {
            const engine = isMac ? 'WKWebView' : 'WebView2';
            techEl.textContent = `Go + Wails (${engine}) + Canvas`;
        } else {
            const engine = isMac ? 'pywebview (WebKit)' : 'pywebview (WebView2)';
            techEl.textContent = `Python 3.12 + ${engine} + Bottle + Canvas`;
        }
    }
}

// DOM 로드 즉시 및 초기화 시점에 단축키 라벨 적용
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyPlatformShortcuts);
} else {
    applyPlatformShortcuts();
}

// ==============================================================================
// BetterDisplay 스타일 원클릭 인플레이스 업데이트 모달 제어
// ==============================================================================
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
        backdrop.classList.remove('show');
        setTimeout(() => { backdrop.style.display = 'none'; }, 200);
        if (window.pywebview && window.pywebview.api && window.pywebview.api.cancel_update) {
            window.pywebview.api.cancel_update();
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

            if (window.pywebview && window.pywebview.api) {
                if (window.pywebview.api.start_update_download) {
                    window.pywebview.api.start_update_download(updateInfo.download_url);
                } else if (window.pywebview.api.download_and_install_update) {
                    window.pywebview.api.download_and_install_update(updateInfo.download_url);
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
            if (window.pywebview && window.pywebview.api) {
                if (window.pywebview.api.apply_update_and_relaunch) {
                    window.pywebview.api.apply_update_and_relaunch();
                } else if (window.pywebview.api.download_and_install_update) {
                    window.pywebview.api.download_and_install_update("");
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

async function initialize() {
    try {
        await tLog("🚀 Starting initialization...");
        applyPlatformShortcuts();
        await loadSettings();
        restoreSliderLabels();
        updateScroll();
        
        // 비교보기 관련 컴포넌트 초기 상태 강제 반영
        setCompareMode(false);
        setScrollSync(true);
        
        await tLog("✅ Initialization completed successfully.");

        // [실행 인자(연결 프로그램 등)로 전달된 파일/폴더 자동 열기]
        if (window.pywebview && window.pywebview.api && window.pywebview.api.get_launch_open_payload) {
            try {
                const payload = await window.pywebview.api.get_launch_open_payload();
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

        // [업데이트 체크 - BetterDisplay 스타일 인플레이스 업데이터]
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.check_for_updates().then(res => {
                if (res && res.update_available) {
                    showUpdateModal(res);
                }
            }).catch(e => console.error("Update check failed", e));
        }

    } catch (e) {
        await tLog(`❌ Initialization failed: ${e.message}`);
        console.error(e);
    }
}

if (window.pywebview && window.pywebview.api) {
    initialize();
} else {
    window.addEventListener('pywebviewready', initialize);
}

let lastRightClickedFilePath = null; // 우클릭된 컷의 실제 파일 경로를 캐싱하는 변수

// [추가] 현재 화면 뷰포트에 가장 많이 노출되어 감상 중인 웹툰 컷의 실제 파일 경로를 획득하는 함수
function getActiveVisibleFilePath(side = 'left') {
    // 1. 우클릭이 직접 이미지 위에서 발생한 경우 캐싱된 경로를 최우선 반환
    if (lastRightClickedFilePath) {
        return lastRightClickedFilePath;
    }

    const containerEl = (side === 'right') ? containerRight : container;
    if (!containerEl) return null;
    
    const pages = Array.from(containerEl.querySelectorAll('.webtoon-page'));
    if (pages.length === 0) return null;
    
    // 2. 차선책: 화면 기준 정중앙 Y좌표와 가장 가까운 컷 매칭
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

// ============================================================
//  11. 커스텀 우클릭 컨텍스트 메뉴 바인딩
// ============================================================
const contextMenu = document.getElementById('context-menu');
let currentSideContext = 'left'; // 우클릭이 발생한 뷰어 위치 컨텍스트 ('left' 또는 'right')

window.addEventListener('contextmenu', (e) => {
    // 캡처 드래그 중이거나 모달 활성화 중일 때는 우클릭 차단만
    if (isSelecting) {
        e.preventDefault();
        return;
    }
    
    e.preventDefault();

    // 우클릭 타겟 이미지로부터 즉각적인 rawPath 추출 및 캐싱
    const clickedPage = e.target.closest('.webtoon-page');
    if (clickedPage && clickedPage.dataset.rawPath) {
        lastRightClickedFilePath = clickedPage.dataset.rawPath;
    } else {
        lastRightClickedFilePath = null;
    }
    
    // 우클릭 마우스 위치에 따른 좌/우 뷰어 컨텍스트 감지
    const containerRight = document.getElementById('viewer-container-right');
    const isRightClick = containerRight && (containerRight === e.target || containerRight.contains(e.target));
    currentSideContext = isRightClick ? 'right' : 'left';
    
    const submenuLabel = document.getElementById('ctx-open-submenu-label');
    if (submenuLabel) {
        if (isCompareMode) {
            submenuLabel.textContent = isRightClick ? '이미지 열기 (우측)' : '이미지 열기 (좌측)';
        } else {
            submenuLabel.textContent = '이미지 열기';
        }
    }
    
    // 파일 위치 열기 메뉴 활성화 여부 동기화 (현재 노출 중인 개별 컷 파일 경로 기준)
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
    
    // 플랫폼과 무관하게 항상 HTML 커스텀 컨텍스트 메뉴 렌더링 (1px 오프셋)
    const posX = e.clientX + 1;
    const posY = e.clientY + 1;
    updateCtxMenuUI();
    contextMenu.style.left = `${posX}px`;
    contextMenu.style.top = `${posY}px`;
    contextMenu.style.display = 'block';
});

// 외부 좌클릭 시 HTML 메뉴 닫기 (Windows용)
window.addEventListener('mousedown', (e) => {
    if (e.button === 0 && contextMenu && contextMenu.style.display === 'block') {
        if (!contextMenu.contains(e.target)) {
            contextMenu.style.display = 'none';
        }
    }
});

// 메뉴 밖 영역 클릭 시 자동 닫기
window.addEventListener('click', (e) => {
    if (contextMenu && !contextMenu.contains(e.target)) {
        contextMenu.style.display = 'none';
    }
});

// ESC 키 입력 시 자동 닫기
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && contextMenu) {
        contextMenu.style.display = 'none';
    }
});

// 메뉴 아이템별 클릭 바인딩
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

// [A] 이미지 열기 서브메뉴 파일/폴더 클릭 처리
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
    if (activePath && window.pywebview && window.pywebview.api) {
        window.pywebview.api.open_file_location(activePath);
    } else {
        showToast("로드된 파일 위치를 찾을 수 없습니다.", "alert");
    }
};

document.getElementById('ctx-capture-screen').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    // 숨겨진 캡처 버튼 이벤트를 시뮬레이션 트리거
    const target = document.getElementById('btn-capture');
    if (target) target.click();
};

document.getElementById('ctx-capture-crop').onclick = (e) => {
    e.stopPropagation();
    contextMenu.style.display = 'none';
    // 숨겨진 영역 캡처 버튼 이벤트를 시뮬레이션 트리거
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
        if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.open_new_window();
        }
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
if (infoBtn) infoBtn.onclick = openInfoModal;
if (panelInfoBtn) panelInfoBtn.onclick = openInfoModal;
if (infoModalCloseBtn) infoModalCloseBtn.onclick = closeInfoModal;
if (infoModalCloseX) infoModalCloseX.onclick = closeInfoModal;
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
