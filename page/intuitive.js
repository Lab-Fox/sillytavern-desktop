// page/intuitive.js — SillyTavern+ Batch 17B: Intuitive UI (Edge-Reveal Sliding Panels).
// Aiming the cursor at the left, right, or top viewport edge smoothly slides in the
// user's assigned SillyTavern drawer or SillyTavern+ HUD without moving native drawers
// out of their parent or reflowing the chat. Persisted in <userData>/plus/intuitive.json.
// All own controls live in one open shadow root; turning off restores everything cleanly.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.intuitive) return;

    const PART = 'intuitive';
    const HOST_ATTR = 'data-stdesk-part';
    const BODY_CLASS = 'stdesk-intuitive';
    const CLEAN_CLASS = 'stdesk-intuitive-clean';

    const DRAWERS = [
        { key: 'presets', label: 'Presets', icon: 'fa-solid fa-sliders', sel: '#left-nav-panel' },
        { key: 'characters', label: 'Characters', icon: 'fa-solid fa-address-book', sel: '#right-nav-panel' },
        { key: 'persona', label: 'Persona', icon: 'fa-solid fa-face-smile', sel: '#PersonaManagement' },
        { key: 'connection', label: 'Connection', icon: 'fa-solid fa-plug-circle-exclamation', sel: '#rm_api_block' },
        { key: 'formatting', label: 'Formatting', icon: 'fa-solid fa-font', sel: '#AdvancedFormatting' },
        { key: 'lorebooks', label: 'Lorebooks', icon: 'fa-solid fa-book-atlas', sel: '#WorldInfo' },
        { key: 'extensions', label: 'Extensions', icon: 'fa-solid fa-cubes', sel: '#rm_extensions_block' },
        { key: 'background', label: 'Background', icon: 'fa-solid fa-panorama', sel: '#Backgrounds' },
        { key: 'settings', label: 'Settings', icon: 'fa-solid fa-user-gear', sel: '#user-settings-block' },
    ];
    const DRAWER_BY_KEY = new Map(DRAWERS.map(d => [d.key, d]));

    const TARGET_OPTIONS = [
        { value: 'presets', label: 'Presets (AI Response Config)' },
        { value: 'characters', label: 'Characters & Chats' },
        { value: 'quickhud', label: 'Quick Settings HUD' },
        { value: 'chats', label: 'Chats quick list' },
        { value: 'strip', label: 'Panel strip (all 9 drawers)' },
        { value: 'persona', label: 'Persona' },
        { value: 'connection', label: 'Connection' },
        { value: 'formatting', label: 'Formatting' },
        { value: 'lorebooks', label: 'Lorebooks (World Info)' },
        { value: 'extensions', label: 'Extensions' },
        { value: 'background', label: 'Background' },
        { value: 'settings', label: 'User Settings' },
        { value: 'off', label: 'Off (disabled)' },
    ];

    const DEFAULT_CFG = {
        edges: { left: 'presets', right: 'characters', top: 'quickhud' },
        dwellMs: 120,
        graceMs: 280,
        thicknessPx: 8,
        cornerDeadzonePx: 64,
        showHints: true,
        keepOpenWhileTyping: true,
        autoHideChrome: false,
    };

    const MODEL_SELECTS = {
        openai: '#model_openai_select',
        claude: '#model_claude_select',
        openrouter: '#model_openrouter_select',
        ai21: '#model_ai21_select',
        makersuite: '#model_google_select',
        vertexai: '#model_vertexai_select',
        mistralai: '#model_mistralai_select',
        custom: '#model_custom_select',
        cohere: '#model_cohere_select',
        perplexity: '#model_perplexity_select',
        groq: '#model_groq_select',
        deepseek: '#model_deepseek_select',
        xai: '#model_xai_select',
        aimlapi: '#model_aimlapi_select',
        pollinations: '#model_pollinations_select',
        moonshot: '#model_moonshot_select',
        fireworks: '#model_fireworks_select',
        cometapi: '#model_cometapi_select',
        zai: '#model_zai_select',
        siliconflow: '#model_siliconflow_select',
        electronhub: '#model_electronhub_select',
        chutes: '#model_chutes_select',
        nanogpt: '#model_nanogpt_select',
        azure_openai: '#azure_openai_model',
        workers_ai: '#model_workers_ai_select',
        minimax: '#model_minimax_select',
    };

    function hitEdge(x, y, vw, vh, config) {
        if (!config || !config.edges || vw <= 0 || vh <= 0) return null;
        const t = Math.max(4, Math.min(16, Number(config.thicknessPx) || 8));
        const cz = Math.max(24, Math.min(140, Number(config.cornerDeadzonePx) || 64));
        if (x < 0 || y < 0 || x > vw || y > vh) return null;
        if (config.edges.left && config.edges.left !== 'off' && x <= t && y >= cz && y <= vh - cz) return 'left';
        if (config.edges.right && config.edges.right !== 'off' && x >= vw - t && y >= cz && y <= vh - cz) return 'right';
        if (config.edges.top && config.edges.top !== 'off' && y <= t && x >= cz && x <= vw - cz) return 'top';
        return null;
    }

    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5060;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 14px);
            line-height: 1.35;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        /* Subtle edge hint indicators (non-blocking) */
        .edge-hint {
            position: fixed;
            pointer-events: none;
            border-radius: 999px;
            background: var(--SmartThemeBodyColor, #e8ebf0);
            opacity: 0.24;
            transition: opacity 150ms ease, background-color 150ms ease, transform 150ms ease;
        }
        .edge-hint.approaching {
            opacity: 0.9;
            background: var(--SmartThemeQuoteColor, #e18a24);
        }
        .edge-hint.left {
            left: 2px;
            top: 50%;
            width: 3px;
            height: 52px;
            transform: translateY(-50%);
        }
        .edge-hint.left.approaching { transform: translateY(-50%) scaleX(1.6); }
        .edge-hint.right {
            right: 2px;
            top: 50%;
            width: 3px;
            height: 52px;
            transform: translateY(-50%);
        }
        .edge-hint.right.approaching { transform: translateY(-50%) scaleX(1.6); }
        .edge-hint.top {
            top: 2px;
            left: 50%;
            width: 56px;
            height: 3px;
            transform: translateX(-50%);
        }
        .edge-hint.top.approaching { transform: translateX(-50%) scaleY(1.6); }

        /* Floating peek header bar for native ST drawers */
        .peek-bar {
            position: fixed;
            height: 38px;
            padding: 0 10px;
            display: flex;
            align-items: center;
            gap: 8px;
            pointer-events: auto;
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.96)) 94%, #000);
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            z-index: 4310;
            transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
        }
        .peek-bar.edge-left {
            top: 0;
            left: 0;
            width: min(390px, 86vw);
            border-right: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 0 10px 0 0;
            transform: translateX(-104%);
        }
        .peek-bar.edge-left.open { transform: translateX(0); }
        .peek-bar.edge-right {
            top: 0;
            right: 0;
            width: min(390px, 86vw);
            border-left: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 10px 0 0 0;
            transform: translateX(104%);
        }
        .peek-bar.edge-right.open { transform: translateX(0); }
        .peek-bar.edge-top {
            top: 0;
            left: 50%;
            width: min(760px, 92vw);
            border-left: 1px solid var(--SmartThemeBorderColor, #444);
            border-right: 1px solid var(--SmartThemeBorderColor, #444);
            transform: translate(-50%, -104%);
        }
        .peek-bar.edge-top.open { transform: translate(-50%, 0); }
        .peek-title {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            font-weight: 700;
            font-size: 13px;
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .peek-badge {
            font-size: 10.5px;
            padding: 1px 6px;
            border-radius: 999px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            opacity: 0.72;
            font-weight: 500;
        }
        .icon-btn {
            width: 26px;
            height: 26px;
            border-radius: 6px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            opacity: 0.82;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .icon-btn:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .icon-btn.on { opacity: 1; color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(225, 138, 36, 0.14); }

        /* Built-in sliding panels (Quick Settings HUD, Chats, Strip) */
        .slide-panel {
            position: fixed;
            pointer-events: auto;
            display: flex;
            flex-direction: column;
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.96)) 94%, #000);
            backdrop-filter: blur(var(--SmartThemeBlurStrength, 10px));
            border: 1px solid var(--SmartThemeBorderColor, #444);
            box-shadow: 0 14px 44px rgba(0, 0, 0, 0.56);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
            will-change: transform;
            overflow: hidden;
        }
        .slide-panel.edge-top {
            top: 0;
            left: 50%;
            width: min(840px, 94vw);
            max-height: min(72dvh, 520px);
            border-top: 0;
            border-radius: 0 0 12px 12px;
            transform: translate(-50%, -106%);
        }
        .slide-panel.edge-top.open { transform: translate(-50%, 0); }
        .slide-panel.edge-left {
            top: 0;
            left: 0;
            bottom: 0;
            width: min(360px, 86vw);
            border-left: 0;
            border-radius: 0 12px 12px 0;
            transform: translateX(-106%);
        }
        .slide-panel.edge-left.open { transform: translateX(0); }
        .slide-panel.edge-right {
            top: 0;
            right: 0;
            bottom: 0;
            width: min(360px, 86vw);
            border-right: 0;
            border-radius: 12px 0 0 12px;
            transform: translateX(106%);
        }
        .slide-panel.edge-right.open { transform: translateX(0); }

        .sp-head {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
            flex: 0 0 auto;
        }
        .sp-title {
            font-weight: 700;
            font-size: 13.5px;
            display: inline-flex;
            align-items: center;
            gap: 7px;
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .sp-sub {
            font-size: 12px;
            opacity: 0.7;
            font-weight: 400;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .sp-body {
            padding: 10px 12px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 10px;
            flex: 1 1 auto;
            min-height: 0;
        }

        /* Quick Settings HUD chips & actions */
        .hud-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 7px;
        }
        .hud-chip {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 28px;
            max-width: 210px;
            padding: 0 10px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 14px;
            font-size: 12.5px;
            background: rgba(255, 255, 255, 0.04);
            white-space: nowrap;
            overflow: hidden;
        }
        .hud-chip:hover { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.09); }
        .hud-chip.active { border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); font-weight: 600; }
        .hud-mode-seg {
            display: inline-flex;
            align-items: center;
            height: 28px;
            padding: 2px;
            gap: 2px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 14px;
            background: rgba(0, 0, 0, 0.16);
        }
        .hud-mode-btn {
            height: 22px;
            padding: 0 9px;
            border-radius: 11px;
            font-size: 12px;
            font-weight: 600;
            opacity: 0.72;
            white-space: nowrap;
        }
        .hud-mode-btn:hover { opacity: 1; }
        .hud-mode-btn.active {
            opacity: 1;
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 26%, var(--SmartThemeBlurTintColor, #1a1c24));
            color: var(--SmartThemeBodyColor, #e8ebf0);
            box-shadow: inset 0 0 0 1px var(--SmartThemeQuoteColor, #e18a24);
        }
        .hud-chip i { font-size: 11.5px; opacity: 0.85; flex: 0 0 auto; }
        .hud-chip span { overflow: hidden; text-overflow: ellipsis; }

        /* Inline HUD dropdown picker */
        .hud-pick {
            border-top: 1px solid var(--SmartThemeBorderColor, #444);
            padding-top: 8px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .hud-pick-head { display: flex; align-items: center; gap: 6px; }
        .hud-pick-search {
            flex: 1 1 auto;
            min-width: 0;
            height: 28px;
            padding: 0 9px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 6px;
            background: rgba(0, 0, 0, 0.25);
            outline: none;
            font-size: 12.5px;
        }
        .hud-pick-search:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .hud-pick-list {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            max-height: 180px;
            overflow-y: auto;
        }
        .hud-pick-item {
            padding: 4px 9px;
            border-radius: 6px;
            border: 1px solid transparent;
            background: rgba(255, 255, 255, 0.05);
            font-size: 12.5px;
            max-width: 240px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .hud-pick-item:hover { border-color: var(--SmartThemeBorderColor, #555); background: rgba(255, 255, 255, 0.1); }
        .hud-pick-item.on { border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); font-weight: 600; }

        /* Chats slide-over */
        .chat-filter {
            width: 100%;
            height: 28px;
            padding: 0 9px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 6px;
            background: rgba(0, 0, 0, 0.25);
            outline: none;
            font-size: 12.5px;
        }
        .chat-filter:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .chat-sec-title {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            opacity: 0.75;
            margin: 2px 0 4px;
        }
        .chat-list { display: flex; flex-direction: column; gap: 3px; }
        .chat-item {
            display: flex;
            align-items: center;
            gap: 6px;
            width: 100%;
            padding: 5px 8px;
            border-radius: 6px;
            border: 1px solid transparent;
            text-align: left;
            font-size: 12.5px;
        }
        .chat-item:hover { border-color: var(--SmartThemeBorderColor, #444); background: rgba(255, 255, 255, 0.06); }
        .chat-item.active { border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); font-weight: 600; }
        .chat-item-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        /* Panel Strip slide-over */
        .strip-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
            gap: 6px;
        }
        .strip-btn {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 10px;
            border-radius: 7px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            background: rgba(255, 255, 255, 0.04);
            font-size: 13px;
            text-align: left;
        }
        .strip-btn:hover { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.09); }
        .strip-btn i { width: 16px; text-align: center; opacity: 0.85; }

        /* Customizer Modal */
        .cust-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.48);
            pointer-events: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            z-index: 4400;
        }
        .cust-dialog {
            width: min(520px, 100%);
            max-height: min(84vh, 640px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 12px;
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 96%, #000);
            box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62);
            overflow: hidden;
        }
        .cust-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 11px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
            font-weight: 700;
            font-size: 14.5px;
        }
        .cust-body {
            padding: 12px 14px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .cust-sec {
            display: flex;
            flex-direction: column;
            gap: 7px;
        }
        .cust-sec-title {
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            opacity: 0.72;
        }
        .cust-row {
            display: grid;
            grid-template-columns: 128px 1fr;
            align-items: center;
            gap: 10px;
            font-size: 13px;
        }
        .cust-select {
            height: 30px;
            padding: 0 8px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 6px;
            background-color: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1e2128) 92%, var(--SmartThemeBodyColor, #e8ebf0) 8%);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            color-scheme: dark light;
            outline: none;
        }
        .cust-select option, .cust-select optgroup {
            background-color: var(--SmartThemeBlurTintColor, #1e2128);
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .cust-select:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .cust-range-wrap { display: flex; align-items: center; gap: 8px; }
        .cust-range { flex: 1 1 auto; accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .cust-val { width: 54px; text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; opacity: 0.82; }
        .cust-chk {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            font-size: 13px;
            cursor: pointer;
        }
        .cust-chk input { margin-top: 3px; accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .cust-chk small { display: block; font-size: 11.5px; opacity: 0.68; }
        .cust-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 10px 14px;
            border-top: 1px solid var(--SmartThemeBorderColor, #444);
        }
        .cust-btn {
            padding: 5px 12px;
            border-radius: 7px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            font-size: 13px;
        }
        .cust-btn:hover { background: rgba(255, 255, 255, 0.1); }
        .cust-btn.primary {
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: rgba(225, 138, 36, 0.22);
            font-weight: 600;
        }
        .empty { font-size: 12.5px; opacity: 0.68; padding: 6px 4px; }

        @media (prefers-reduced-motion: reduce) {
            .edge-hint, .peek-bar, .slide-panel { transition: none !important; }
        }
    `;

    // ---- State ----
    let on = false;
    let built = false;
    let host = null;
    let root = null;
    let ui = null;
    let cfg = structuredClone(DEFAULT_CFG);
    let partState = { strip: true, quickBar: true, basic: false };

    let activeEdge = null;      // 'left' | 'right' | 'top' | null
    let activeTarget = null;    // target key string
    let activeDrawer = null;    // native ST drawer element if peeking a drawer
    let activeOpenedNative = false;
    let activePinned = false;
    let approachingEdge = null;

    let dwellTimer = 0;
    let leaveTimer = 0;
    let closeAnimTimer = 0;

    let hudPickKind = '';       // '' | 'connection' | 'model' | 'persona' | 'lorebooks'
    let hudPickFilter = '';
    let slideChatFilter = '';
    let customizerOpen = false;

    const winListeners = [];
    const docListeners = [];

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function addFaLinks(r) {
        const fa = el('link');
        fa.rel = 'stylesheet';
        fa.href = '/css/fontawesome.min.css';
        const faSolid = el('link');
        faSolid.rel = 'stylesheet';
        faSolid.href = '/css/solid.min.css';
        r.append(fa, faSolid);
    }

    async function callStore(op, ...args) {
        const fn = window.__stDesktopPlus?.intuitive;
        if (typeof fn !== 'function') return null;
        try { return await fn(op, ...args); } catch { return null; }
    }

    function isAnyModalOpen() {
        if (customizerOpen) return true;
        if (document.querySelector('dialog[open]')) return true;
        const plusBd = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot?.querySelector('.backdrop');
        if (plusBd && !plusBd.hidden) return true;
        const presetOv = document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot?.querySelector('.overlay');
        if (presetOv && !presetOv.hidden) return true;
        const inspBd = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('.inspector-backdrop');
        if (inspBd && !inspBd.hidden) return true;
        const wheelSt = kit.parts.wheel?.getState?.();
        if (wheelSt && (wheelSt.wheelOpen || wheelSt.customizerOpen)) return true;
        const pmSt = kit.parts.promptmgr?.getState?.();
        if (pmSt && (pmSt.selectorOpen || pmSt.migrateOpen)) return true;
        const ideSt = kit.parts.ide?.getState?.();
        if (ideSt && ideSt.modalOpen) return true;
        const nsSt = kit.parts.nodestudio?.getState?.();
        if (nsSt && nsSt.open) return true;
        const tutSt = kit.parts.tutorial?.getState?.();
        if (tutSt && tutSt.open) return true;
        if (kit.parts.plus?.isHubOpen?.()) return true;
        return false;
    }

    function isSuppressed(e) {
        if (!on) return true;
        if (e && typeof e.buttons === 'number' && e.buttons !== 0) return true;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return true;
        if (isAnyModalOpen()) return true;
        return false;
    }

    function clearTimers() {
        if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
        if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
        if (closeAnimTimer) { clearTimeout(closeAnimTimer); closeAnimTimer = 0; }
    }

    function setApproaching(edge) {
        if (approachingEdge === edge) return;
        approachingEdge = edge;
        if (!ui) return;
        for (const k of ['left', 'right', 'top']) {
            ui.hints[k].classList.toggle('approaching', k === edge);
        }
    }

    function syncHints() {
        if (!ui) return;
        for (const k of ['left', 'right', 'top']) {
            const enabled = cfg.showHints && cfg.edges[k] && cfg.edges[k] !== 'off' && activeEdge !== k;
            ui.hints[k].hidden = !enabled;
        }
    }

    function applyAutoHideChrome() {
        const hide = Boolean(on && cfg.autoHideChrome);
        document.body.classList.toggle(CLEAN_CLASS, hide);
        try { kit.parts.layout?.setAutoHideChrome?.(hide); } catch { /* layout may be off */ }
    }

    function isEditableFocusedInActive() {
        if (!cfg.keepOpenWhileTyping || !activeEdge) return false;
        const isEdit = n => {
            if (!n || n.nodeType !== 1) return false;
            const tag = n.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
            return n.isContentEditable === true;
        };
        const deepActive = () => {
            let cur = document.activeElement;
            while (cur && cur.shadowRoot && cur.shadowRoot.activeElement) cur = cur.shadowRoot.activeElement;
            return cur;
        };
        if (activeDrawer) {
            const ae = document.activeElement;
            if (ae && activeDrawer.contains(ae)) {
                if (isEdit(ae)) return true;
                const deep = deepActive();
                if (deep && isEdit(deep)) return true;
            }
        }
        if (root) {
            const sae = root.activeElement;
            if (sae && isEdit(sae)) return true;
        }
        return false;
    }

    function pointInRect(x, y, r, pad = 10) {
        if (!r || r.width < 2 || r.height < 2) return false;
        return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    }

    function isPointerInActivePanel(x, y) {
        if (!activeEdge) return false;
        if (activeDrawer && pointInRect(x, y, activeDrawer.getBoundingClientRect(), 12)) return true;
        if (ui && !ui.peekBar.hidden && pointInRect(x, y, ui.peekBar.getBoundingClientRect(), 12)) return true;
        if (ui && !ui.slidePanel.hidden && pointInRect(x, y, ui.slidePanel.getBoundingClientRect(), 12)) return true;
        return false;
    }

    function cleanupDrawerClasses(drawer, openedNative) {
        if (!drawer) return;
        drawer.classList.remove('stdesk-int-open', 'stdesk-int-peek', 'stdesk-int-edge-left', 'stdesk-int-edge-right', 'stdesk-int-edge-top');
        if (openedNative) {
            drawer.classList.remove('openDrawer');
            drawer.classList.add('closedDrawer');
        }
    }

    function hideEdge(immediate = false) {
        clearTimers();
        setApproaching(null);
        const prevDrawer = activeDrawer;
        const prevOpened = activeOpenedNative;
        activeEdge = null;
        activeTarget = null;
        activeDrawer = null;
        activeOpenedNative = false;
        activePinned = false;
        hudPickKind = '';
        hudPickFilter = '';

        if (ui) {
            ui.peekBar.classList.remove('open');
            ui.slidePanel.classList.remove('open');
            ui.peekPin.classList.remove('on');
        }
        if (prevDrawer) prevDrawer.classList.remove('stdesk-int-open');

        const finishHide = () => {
            closeAnimTimer = 0;
            cleanupDrawerClasses(prevDrawer, prevOpened);
            if (!activeDrawer) document.body.classList.remove('stdesk-int-peeking');
            if (ui && !activeEdge) {
                ui.peekBar.hidden = true;
                ui.slidePanel.hidden = true;
            }
            syncHints();
        };

        if (immediate) finishHide();
        else closeAnimTimer = setTimeout(finishHide, 170);
    }

    function revealTargetOnEdge(edge, target, opts = {}) {
        if (!on || !built || !edge || !target || target === 'off') return false;
        if (activeEdge === edge && activeTarget === target) {
            if (opts.pin) { activePinned = true; syncPinButtons(); }
            return true;
        }
        if (activeEdge) hideEdge(true);
        clearTimers();
        setApproaching(null);

        const drawerDef = DRAWER_BY_KEY.get(target);
        if (drawerDef) {
            const drawer = document.querySelector(drawerDef.sel);
            if (!drawer) return false;
            // If this drawer is already docked/pinned normally, do not hijack it.
            if (drawer.classList.contains('openDrawer') && !drawer.classList.contains('stdesk-int-peek')) {
                return false;
            }
            activeEdge = edge;
            activeTarget = target;
            activeDrawer = drawer;
            activeOpenedNative = true;
            activePinned = Boolean(opts.pin);

            drawer.classList.remove('closedDrawer');
            drawer.classList.add('stdesk-int-peek', `stdesk-int-edge-${edge}`, 'openDrawer');
            document.body.classList.add('stdesk-int-peeking');
            if (target === 'characters') {
                try { kit.parts.plus?.refreshChats?.(); } catch { /* ok */ }
            }

            ui.peekIcon.className = drawerDef.icon;
            ui.peekLabel.textContent = drawerDef.label;
            ui.peekEdgeBadge.textContent = edge.toUpperCase();
            ui.peekBar.className = `peek-bar edge-${edge}`;
            ui.peekBar.hidden = false;
            syncPinButtons();
            syncHints();

            requestAnimationFrame(() => {
                if (activeDrawer === drawer && activeEdge === edge) {
                    drawer.classList.add('stdesk-int-open');
                    ui.peekBar.classList.add('open');
                }
            });
            return true;
        }

        if (target === 'quickhud' || target === 'chats' || target === 'strip') {
            activeEdge = edge;
            activeTarget = target;
            activeDrawer = null;
            activeOpenedNative = false;
            activePinned = Boolean(opts.pin);
            hudPickKind = '';
            hudPickFilter = '';

            ui.slidePanel.className = `slide-panel edge-${edge}`;
            ui.slidePanel.hidden = false;
            renderSlidePanel();
            syncHints();

            requestAnimationFrame(() => {
                if (activeEdge === edge && activeTarget === target) {
                    ui.slidePanel.classList.add('open');
                }
            });
            return true;
        }
        return false;
    }

    function revealEdge(edge, opts = {}) {
        const target = cfg.edges?.[edge];
        return revealTargetOnEdge(edge, target, opts);
    }

    function syncPinButtons() {
        if (!ui) return;
        ui.peekPin.classList.toggle('on', activePinned);
        ui.peekPin.title = activePinned ? 'Unpin panel' : 'Keep panel open';
        const spPin = ui.slidePanel.querySelector('.sp-pin');
        if (spPin) {
            spPin.classList.toggle('on', activePinned);
            spPin.title = activePinned ? 'Unpin panel' : 'Keep panel open';
        }
    }

    // ---- Quick Settings HUD & Built-in Slide-Over Renderers ----
    function activeModelSelect(ctx) {
        const api = String(ctx?.mainApi || document.querySelector('#main_api')?.value || 'openai');
        if (api === 'openai') {
            const src = String(ctx?.chatCompletionSettings?.chat_completion_source || document.querySelector('#chat_completion_source')?.value || '');
            const directSel = MODEL_SELECTS[src];
            const direct = directSel ? document.querySelector(directSel) : null;
            if (direct && direct.options && direct.options.length > 0) return direct;
        }
        const block = document.querySelector('#rm_api_block');
        if (block) {
            for (const s of block.querySelectorAll('select')) {
                if (api !== 'openai' && s.closest('#openai_api')) continue;
                if (!/model/i.test(s.id || s.name || '') || !s.options?.length) continue;
                const cs = getComputedStyle(s);
                if (cs.display !== 'none' && cs.visibility !== 'hidden' && s.offsetParent !== null) return s;
            }
        }
        return null;
    }

    function readQuickSummary() {
        const ctx = getCtx();
        const charName = String(ctx?.name2 || '');
        const chatId = String(ctx?.getCurrentChatId?.() || ctx?.chatId || '');
        const cm = ctx?.extensionSettings?.connectionManager;
        const profSel = document.querySelector('#connection_profiles');
        const profId = cm?.selectedProfile || profSel?.value || '';
        const profName = cm?.profiles?.find(p => p.id === profId)?.name || 'Connection';
        const curApi = String(ctx?.mainApi || document.querySelector('#main_api')?.value || 'openai');
        let model = '';
        if (curApi === 'openai') {
            try { model = String(ctx?.getChatCompletionModel?.() || ''); } catch { model = ''; }
        }
        if (!model) {
            const ms = activeModelSelect(ctx);
            model = ms?.selectedOptions?.[0]?.textContent?.trim() || ms?.value || '';
        }
        if (!model) {
            if (curApi === 'textgenerationwebui') model = document.querySelector('#textgen_type')?.selectedOptions?.[0]?.textContent?.trim() || 'Text model';
            else if (curApi === 'novel') model = 'NovelAI';
            else if (curApi === 'kobold' || curApi === 'koboldhorde') model = 'Kobold';
            else model = 'Model';
        }
        const presetKind = curApi === 'koboldhorde' ? 'kobold' : curApi;
        let preset = 'Preset';
        try { preset = String(ctx?.getPresetManager?.(presetKind)?.getSelectedPresetName?.() || ''); } catch { preset = ''; }
        if (!preset) {
            const ps = curApi === 'textgenerationwebui' ? document.querySelector('#settings_preset_textgenerationwebui')
                : curApi === 'novel' ? document.querySelector('#settings_preset_novel')
                : (curApi === 'kobold' || curApi === 'koboldhorde') ? document.querySelector('#settings_preset')
                : document.querySelector('#settings_preset_openai');
            preset = ps?.selectedOptions?.[0]?.textContent?.trim() || 'Preset';
        }
        const avatar = document.querySelector('#user_avatar_block .avatar-container.selected')?.getAttribute('data-avatar-id') || '';
        const personas = ctx?.powerUserSettings?.personas || {};
        const persona = (avatar && personas[avatar]) ? String(personas[avatar]) : 'Persona';
        const wiSel = document.querySelector('#world_info');
        const loreCount = wiSel ? wiSel.selectedOptions.length : 0;
        const ctxChipText = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-context"] .chip-text')?.textContent?.trim() || 'Context';
        return { charName, chatId, profName, model, preset, presetKind, persona, loreCount, ctxChipText };
    }

    function hudPickEntries(kind) {
        const ctx = getCtx();
        const out = [];
        if (kind === 'connection') {
            const cm = ctx?.extensionSettings?.connectionManager;
            const sel = document.querySelector('#connection_profiles');
            const cur = (sel && sel.value) || cm?.selectedProfile || '';
            for (const p of cm?.profiles || []) out.push({ value: String(p.id), text: String(p.name || p.id), on: p.id === cur });
        } else if (kind === 'model') {
            const sel = activeModelSelect(ctx);
            if (sel) {
                for (const o of sel.options) {
                    if (!o.value) continue;
                    out.push({ value: o.value, text: o.textContent.trim() || o.value, on: o.selected });
                }
            }
        } else if (kind === 'persona') {
            const personas = ctx?.powerUserSettings?.personas || {};
            const cur = document.querySelector('#user_avatar_block .avatar-container.selected')?.getAttribute('data-avatar-id') || '';
            for (const [k, v] of Object.entries(personas)) out.push({ value: String(k), text: String(v || k), on: String(k) === cur });
        } else if (kind === 'lorebooks') {
            const sel = document.querySelector('#world_info');
            if (sel) {
                for (const o of sel.options) {
                    const name = o.textContent.trim();
                    if (!name) continue;
                    out.push({ value: name, text: name, on: o.selected });
                }
            }
        }
        return out;
    }

    function applyHudPick(kind, value) {
        if (kind === 'connection') {
            const sel = document.querySelector('#connection_profiles');
            if (sel) { sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            hudPickKind = '';
        } else if (kind === 'model') {
            const sel = activeModelSelect(getCtx());
            if (sel) { sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            hudPickKind = '';
        } else if (kind === 'persona') {
            import('/scripts/personas.js').then(m => m?.setUserAvatar?.(value)).catch(() => {});
            hudPickKind = '';
        } else if (kind === 'lorebooks') {
            const sel = document.querySelector('#world_info');
            const opt = sel ? [...sel.options].find(o => o.textContent.trim() === value) : null;
            if (opt) { opt.selected = !opt.selected; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        renderSlidePanel();
    }

    function makeSpHeader(iconCls, titleText, subText) {
        const head = el('div', 'sp-head');
        const title = el('div', 'sp-title');
        const ic = el('i', iconCls);
        ic.setAttribute('aria-hidden', 'true');
        title.append(ic, el('span', '', titleText));
        if (subText) title.append(el('span', 'sp-sub', subText));

        const pinBtn = el('button', 'icon-btn sp-pin' + (activePinned ? ' on' : ''));
        pinBtn.type = 'button';
        pinBtn.title = activePinned ? 'Unpin panel' : 'Keep panel open';
        pinBtn.setAttribute('aria-label', 'Pin panel');
        pinBtn.setAttribute('data-guide', 'ui-plus-int-pin');
        const pinIc = el('i', 'fa-solid fa-thumbtack');
        pinIc.setAttribute('aria-hidden', 'true');
        pinBtn.append(pinIc);
        pinBtn.addEventListener('click', () => { activePinned = !activePinned; syncPinButtons(); });

        const gearBtn = el('button', 'icon-btn');
        gearBtn.type = 'button';
        gearBtn.title = 'Customize Intuitive UI';
        gearBtn.setAttribute('aria-label', 'Customize Intuitive UI');
        gearBtn.setAttribute('data-guide', 'ui-plus-int-settings');
        const gearIc = el('i', 'fa-solid fa-gear');
        gearIc.setAttribute('aria-hidden', 'true');
        gearBtn.append(gearIc);
        gearBtn.addEventListener('click', () => { hideEdge(true); openCustomizer(); });

        const closeBtn = el('button', 'icon-btn');
        closeBtn.type = 'button';
        closeBtn.title = 'Close (Esc)';
        closeBtn.setAttribute('aria-label', 'Close panel');
        closeBtn.setAttribute('data-guide', 'ui-plus-int-close');
        const closeIc = el('i', 'fa-solid fa-xmark');
        closeIc.setAttribute('aria-hidden', 'true');
        closeBtn.append(closeIc);
        closeBtn.addEventListener('click', () => hideEdge(false));

        head.append(title, pinBtn, gearBtn, closeBtn);
        return head;
    }

    function renderQuickHud() {
        const sum = readQuickSummary();
        const sub = sum.charName ? (sum.chatId ? `${sum.charName} · ${sum.chatId}` : sum.charName) : '';
        ui.slidePanel.replaceChildren(makeSpHeader('fa-solid fa-wand-magic-sparkles', 'Quick Settings', sub));
        const body = el('div', 'sp-body');

        const chipRow = el('div', 'hud-row');
        const addChip = (icon, label, active, onClick, guide = 'ui-plus-int-hud') => {
            const b = el('button', 'hud-chip' + (active ? ' active' : ''));
            b.type = 'button';
            b.setAttribute('data-guide', guide);
            const ic = el('i', icon);
            ic.setAttribute('aria-hidden', 'true');
            b.append(ic, el('span', '', label));
            b.addEventListener('click', onClick);
            chipRow.append(b);
            return b;
        };

        addChip('fa-solid fa-plug-circle-exclamation', sum.profName, hudPickKind === 'connection', () => {
            hudPickKind = hudPickKind === 'connection' ? '' : 'connection';
            hudPickFilter = '';
            renderQuickHud();
        });
        addChip('fa-solid fa-microchip', sum.model, hudPickKind === 'model', () => {
            hudPickKind = hudPickKind === 'model' ? '' : 'model';
            hudPickFilter = '';
            renderQuickHud();
        });
        const presetBtn = addChip('fa-solid fa-sliders', sum.preset, false, () => {
            const api = String(getCtx()?.mainApi || document.querySelector('#main_api')?.value || 'openai');
            const sel = api === 'textgenerationwebui' ? document.querySelector('#settings_preset_textgenerationwebui')
                : api === 'novel' ? document.querySelector('#settings_preset_novel')
                : (api === 'kobold' || api === 'koboldhorde') ? document.querySelector('#settings_preset')
                : document.querySelector('#settings_preset_openai');
            hideEdge(true);
            if (sel && kit.parts.presets?.isOn?.()) kit.parts.presets.openFor(sel, null);
            else revealTargetOnEdge('left', 'presets');
        });
        const pIco = kit.parts.presets?.getIconUrl?.(sum.presetKind, sum.preset);
        if (pIco && presetBtn) {
            const fa = presetBtn.querySelector('i');
            if (fa) fa.hidden = true;
            const img = el('img');
            img.src = pIco;
            img.alt = '';
            img.style.cssText = 'width:15px;height:15px;border-radius:3px;object-fit:cover;flex:0 0 auto;';
            presetBtn.prepend(img);
        }
        addChip('fa-solid fa-face-smile', sum.persona, hudPickKind === 'persona', () => {
            hudPickKind = hudPickKind === 'persona' ? '' : 'persona';
            hudPickFilter = '';
            renderQuickHud();
        });
        addChip('fa-solid fa-book-atlas', `Lorebooks (${sum.loreCount})`, hudPickKind === 'lorebooks', () => {
            hudPickKind = hudPickKind === 'lorebooks' ? '' : 'lorebooks';
            hudPickFilter = '';
            renderQuickHud();
        });
        addChip('fa-solid fa-gauge-high', sum.ctxChipText, false, () => {
            hideEdge(true);
            kit.parts.layout?.openInspector?.();
        }, 'layout-chip-context');

        const actRow = el('div', 'hud-row');
        const addAct = (icon, label, active, onClick) => {
            const b = el('button', 'hud-chip' + (active ? ' active' : ''));
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-int-action');
            const ic = el('i', icon);
            ic.setAttribute('aria-hidden', 'true');
            b.append(ic, el('span', '', label));
            b.addEventListener('click', onClick);
            actRow.append(b);
            return b;
        };

        const curMode = partState.completionMode || kit.parts.layout?.getCompletionMode?.() || 'all';
        const modeSeg = el('div', 'hud-mode-seg');
        modeSeg.setAttribute('role', 'group');
        modeSeg.setAttribute('aria-label', 'Completion mode focus');
        for (const [m, lbl] of [['chat', 'Chat'], ['text', 'Text'], ['all', 'All']]) {
            const mb = el('button', 'hud-mode-btn' + (m === curMode ? ' active' : ''), lbl);
            mb.type = 'button';
            mb.dataset.mode = m;
            mb.setAttribute('data-guide', 'ui-plus-int-mode');
            mb.addEventListener('click', async () => {
                partState.completionMode = m;
                if (kit.parts.layout?.setCompletionMode) await kit.parts.layout.setCompletionMode(m);
                else try { await window.__stDesktopCompletion?.setMode?.(m); } catch { /* ignore */ }
                renderQuickHud();
                setTimeout(() => { if (on && activeTarget === 'quickhud') renderQuickHud(); }, 90);
            });
            modeSeg.append(mb);
        }
        actRow.append(modeSeg);

        addAct('fa-solid fa-magnifying-glass', 'Find… (Ctrl+Shift+K)', false, () => {
            hideEdge(true);
            kit.parts.plus?.openFind?.();
        });
        const isZen = document.body.classList.contains('stdesk-plus-zen');
        addAct(isZen ? 'fa-solid fa-compress' : 'fa-solid fa-expand', isZen ? 'Exit Zen' : 'Zen mode', isZen, () => {
            kit.parts.layout?.setZen?.(!isZen);
            renderQuickHud();
        });
        const isBasic = Boolean(partState.basic || document.body.classList.contains('stdesk-plus-basic'));
        addAct('fa-solid fa-filter', isBasic ? 'Basic settings: On' : 'Basic settings: Off', isBasic, async () => {
            const res = await callStore('setBasic', !isBasic);
            if (res && typeof res.basic === 'boolean') partState.basic = res.basic;
            renderQuickHud();
        });
        addAct('fa-solid fa-circle-question', 'Hub & Shortcuts', false, () => {
            hideEdge(true);
            kit.parts.plus?.openHub?.();
        });
        addAct('fa-solid fa-sliders', 'Customize edges…', false, () => {
            hideEdge(true);
            openCustomizer();
        });

        body.append(chipRow, actRow);

        if (hudPickKind) {
            const pickBox = el('div', 'hud-pick');
            const entries = hudPickEntries(hudPickKind);
            const listEl = el('div', 'hud-pick-list');
            const drawPick = () => {
                listEl.replaceChildren();
                const q = hudPickFilter.trim().toLowerCase();
                const shown = q ? entries.filter(x => x.text.toLowerCase().includes(q) || x.value.toLowerCase().includes(q)) : entries;
                if (!shown.length) { listEl.append(el('div', 'empty', 'No matches')); return; }
                for (const it of shown.slice(0, 80)) {
                    const b = el('button', 'hud-pick-item' + (it.on ? ' on' : ''), it.text);
                    b.type = 'button';
                    b.title = it.text;
                    b.setAttribute('data-guide', 'ui-plus-int-hud');
                    b.addEventListener('click', () => applyHudPick(hudPickKind, it.value));
                    listEl.append(b);
                }
            };
            if (entries.length > 6) {
                const ph = el('div', 'hud-pick-head');
                const inp = el('input', 'hud-pick-search');
                inp.type = 'search';
                inp.placeholder = `Filter ${hudPickKind}…`;
                inp.value = hudPickFilter;
                inp.setAttribute('aria-label', `Filter ${hudPickKind}`);
                inp.setAttribute('data-guide', 'ui-plus-int-hud');
                inp.addEventListener('input', () => { hudPickFilter = inp.value; drawPick(); });
                ph.append(inp);
                pickBox.append(ph);
            }
            drawPick();
            pickBox.append(listEl);
            body.append(pickBox);
        }

        ui.slidePanel.append(body);
    }

    async function renderChatsSlideOver() {
        const head = makeSpHeader('fa-solid fa-comments', 'Chats', '');
        const newBtn = el('button', 'icon-btn');
        newBtn.type = 'button';
        newBtn.title = 'Start a new chat';
        newBtn.setAttribute('aria-label', 'Start a new chat');
        newBtn.setAttribute('data-guide', 'ui-plus-int-action');
        const plusIc = el('i', 'fa-solid fa-plus');
        plusIc.setAttribute('aria-hidden', 'true');
        newBtn.append(plusIc);
        newBtn.addEventListener('click', async () => {
            try {
                const mod = await import('/script.js');
                await mod?.doNewChat?.({ deleteCurrentChat: false });
                renderChatsSlideOver();
            } catch { /* ignore */ }
        });
        head.insertBefore(newBtn, head.children[1]);

        const body = el('div', 'sp-body');
        const filter = el('input', 'chat-filter');
        filter.type = 'search';
        filter.placeholder = 'Filter chats…';
        filter.value = slideChatFilter;
        filter.setAttribute('aria-label', 'Filter chats');
        filter.setAttribute('data-guide', 'ui-plus-int-hud');
        const listWrap = el('div', 'chat-list');
        listWrap.append(el('div', 'empty', 'Loading chats…'));
        body.append(filter, listWrap);
        ui.slidePanel.replaceChildren(head, body);

        const ctx = getCtx();
        if (!ctx) return;
        const headers = typeof ctx.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const ch = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        let charChats = [];
        let recentChats = [];
        try {
            const [r1, r2] = await Promise.all([
                ch?.avatar ? fetch('/api/characters/chats', { method: 'POST', headers, body: JSON.stringify({ avatar_url: ch.avatar }) }).then(r => r.ok ? r.json() : []).catch(() => []) : Promise.resolve([]),
                fetch('/api/chats/recent', { method: 'POST', headers, body: JSON.stringify({ max: 10, pinned: [] }), cache: 'no-cache' }).then(r => r.ok ? r.json() : []).catch(() => []),
            ]);
            charChats = (Array.isArray(r1) ? r1 : Object.values(r1 || {})).filter(x => x && x.file_name).map(x => ({
                chat_name: String(x.file_name).replace(/\.jsonl$/i, ''),
                avatar: ch?.avatar || '',
                char_name: ch?.name || '',
            }));
            recentChats = (Array.isArray(r2) ? r2 : []).filter(x => x && x.file_name).map(x => ({
                chat_name: String(x.file_name).replace(/\.jsonl$/i, ''),
                avatar: x.avatar || '',
                group: x.group || '',
                char_name: (ctx.characters || []).find(c => c && c.avatar === x.avatar)?.name || '',
            }));
        } catch { /* ignore */ }

        const draw = () => {
            if (activeTarget !== 'chats') return;
            listWrap.replaceChildren();
            const q = slideChatFilter.trim().toLowerCase();
            const curChat = String(ctx.getCurrentChatId?.() || ctx.chatId || '');
            const addSec = (title, items, showChar) => {
                const shown = q ? items.filter(x => x.chat_name.toLowerCase().includes(q) || (x.char_name || '').toLowerCase().includes(q)) : items;
                listWrap.append(el('div', 'chat-sec-title', title));
                if (!shown.length) { listWrap.append(el('div', 'empty', q ? 'No matching chats' : 'No chats')); return; }
                for (const c of shown.slice(0, 20)) {
                    const b = el('button', 'chat-item' + (c.chat_name === curChat && (!c.avatar || c.avatar === ch?.avatar) ? ' active' : ''));
                    b.type = 'button';
                    b.setAttribute('data-guide', 'ui-plus-int-action');
                    b.append(el('span', 'chat-item-name', showChar && c.char_name ? `${c.char_name} — ${c.chat_name}` : c.chat_name));
                    b.addEventListener('click', async () => {
                        hideEdge(false);
                        if (c.group) {
                            const mod = await import('/scripts/group-chats.js').catch(() => null);
                            await mod?.openGroupById?.(c.group);
                            await getCtx()?.openGroupChat?.(c.group, c.chat_name);
                        } else if (c.avatar && c.avatar !== ch?.avatar) {
                            const idx = (ctx.characters || []).findIndex(x => x && x.avatar === c.avatar);
                            if (idx >= 0) {
                                await ctx.selectCharacterById?.(String(idx));
                                await getCtx()?.openCharacterChat?.(c.chat_name);
                            }
                        } else {
                            await ctx.openCharacterChat?.(c.chat_name);
                        }
                    });
                    listWrap.append(b);
                }
            };
            if (ch) addSec(`Chats with ${ch.name}`, charChats, false);
            addSec('Recent chats', recentChats, true);
        };
        filter.addEventListener('input', () => { slideChatFilter = filter.value; draw(); });
        draw();
    }

    function renderStripSlideOver() {
        const edge = activeEdge || 'left';
        ui.slidePanel.replaceChildren(makeSpHeader('fa-solid fa-bars', 'Panels', ''));
        const body = el('div', 'sp-body');
        const grid = el('div', 'strip-grid');
        for (const d of DRAWERS) {
            const b = el('button', 'strip-btn');
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-int-action');
            const ic = el('i', d.icon);
            ic.setAttribute('aria-hidden', 'true');
            b.append(ic, el('span', '', d.label));
            b.addEventListener('click', () => {
                revealTargetOnEdge(edge, d.key, { pin: activePinned });
            });
            grid.append(b);
        }
        const actions = el('div', 'hud-row');
        const findBtn = el('button', 'hud-chip');
        findBtn.type = 'button';
        findBtn.setAttribute('data-guide', 'ui-plus-int-action');
        findBtn.append(el('i', 'fa-solid fa-magnifying-glass'), el('span', '', 'Find…'));
        findBtn.addEventListener('click', () => { hideEdge(true); kit.parts.plus?.openFind?.(); });
        const custBtn = el('button', 'hud-chip');
        custBtn.type = 'button';
        custBtn.setAttribute('data-guide', 'ui-plus-int-settings');
        custBtn.append(el('i', 'fa-solid fa-gear'), el('span', '', 'Customize edges…'));
        custBtn.addEventListener('click', () => { hideEdge(true); openCustomizer(); });
        actions.append(findBtn, custBtn);
        body.append(grid, actions);
        ui.slidePanel.append(body);
    }

    function renderSlidePanel() {
        if (!ui) return;
        if (activeTarget === 'quickhud') renderQuickHud();
        else if (activeTarget === 'chats') renderChatsSlideOver();
        else if (activeTarget === 'strip') renderStripSlideOver();
    }

    // ---- Customizer Modal ----
    function populateCustomizer() {
        if (!ui) return;
        ui.cLeft.value = cfg.edges.left;
        ui.cRight.value = cfg.edges.right;
        ui.cTop.value = cfg.edges.top;
        ui.cDwell.value = String(cfg.dwellMs);
        ui.cDwellVal.textContent = `${cfg.dwellMs} ms`;
        ui.cGrace.value = String(cfg.graceMs);
        ui.cGraceVal.textContent = `${cfg.graceMs} ms`;
        ui.cThick.value = String(cfg.thicknessPx);
        ui.cThickVal.textContent = `${cfg.thicknessPx} px`;
        ui.cDead.value = String(cfg.cornerDeadzonePx);
        ui.cDeadVal.textContent = `${cfg.cornerDeadzonePx} px`;
        ui.cHints.checked = cfg.showHints;
        ui.cTyping.checked = cfg.keepOpenWhileTyping;
        ui.cAutoHide.checked = cfg.autoHideChrome;
    }

    function openCustomizer() {
        if (!on || !built) return false;
        hideEdge(true);
        customizerOpen = true;
        if (host) host.style.zIndex = '5106';
        populateCustomizer();
        ui.custBackdrop.hidden = false;
        return true;
    }

    function closeCustomizer() {
        customizerOpen = false;
        if (ui) ui.custBackdrop.hidden = true;
        if (host) host.style.zIndex = '';
    }

    async function saveCustomizer() {
        const draft = {
            edges: {
                left: ui.cLeft.value,
                right: ui.cRight.value,
                top: ui.cTop.value,
            },
            dwellMs: Number(ui.cDwell.value),
            graceMs: Number(ui.cGrace.value),
            thicknessPx: Number(ui.cThick.value),
            cornerDeadzonePx: Number(ui.cDead.value),
            showHints: ui.cHints.checked,
            keepOpenWhileTyping: ui.cTyping.checked,
            autoHideChrome: ui.cAutoHide.checked,
        };
        const res = await callStore('save', draft);
        if (res && res.config) cfg = res.config;
        else cfg = { ...cfg, ...draft, edges: { ...draft.edges } };
        applyAutoHideChrome();
        syncHints();
        closeCustomizer();
    }

    async function resetCustomizer() {
        const res = await callStore('reset');
        if (res && res.config) cfg = res.config;
        else cfg = structuredClone(DEFAULT_CFG);
        applyAutoHideChrome();
        syncHints();
        populateCustomizer();
    }

    // ---- Pointer & Keyboard Engine ----
    function onPointerMove(e) {
        if (isSuppressed(e)) {
            if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
            setApproaching(null);
            return;
        }
        const x = e.clientX;
        const y = e.clientY;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let edge = hitEdge(x, y, vw, vh, cfg);
        // When persistent left rail / top quick bar are shown (outside auto-hide or Zen),
        // tighten left/top trigger to the outer 4px screen edge so hovering rail icons or quick chips never fires by accident.
        if (edge && !cfg.autoHideChrome && !document.body.classList.contains('stdesk-plus-zen')) {
            if (edge === 'left' && document.body.classList.contains('stdesk-plus-strip') && x > 4) edge = null;
            else if (edge === 'top' && document.body.classList.contains('stdesk-plus-quick') && y > 4) edge = null;
        }

        if (activeEdge) {
            if (activePinned) return;
            const inActive = edge === activeEdge || isPointerInActivePanel(x, y);
            if (inActive) {
                if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
                if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
                setApproaching(null);
                return;
            }
            if (edge && edge !== activeEdge) {
                // Moving straight to another active edge: switch after dwell.
                setApproaching(edge);
                if (!dwellTimer) {
                    const targetEdge = edge;
                    dwellTimer = setTimeout(() => {
                        dwellTimer = 0;
                        if (on && !isSuppressed(null)) revealEdge(targetEdge);
                    }, cfg.dwellMs);
                }
                return;
            }
            setApproaching(null);
            if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
            if (isEditableFocusedInActive()) {
                if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
                return;
            }
            if (!leaveTimer) {
                leaveTimer = setTimeout(() => {
                    leaveTimer = 0;
                    if (on && activeEdge && !activePinned && !isEditableFocusedInActive()) hideEdge(false);
                }, cfg.graceMs);
            }
            return;
        }

        if (edge) {
            setApproaching(edge);
            if (!dwellTimer) {
                const targetEdge = edge;
                if (cfg.dwellMs <= 0) {
                    revealEdge(targetEdge);
                } else {
                    dwellTimer = setTimeout(() => {
                        dwellTimer = 0;
                        if (on && !isSuppressed(null)) revealEdge(targetEdge);
                    }, cfg.dwellMs);
                }
            }
        } else {
            setApproaching(null);
            if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
        }
    }

    function onDocMouseDown(e) {
        if (!on || !activeEdge) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (path.includes(host)) return;
        if (activeDrawer && (activeDrawer === e.target || activeDrawer.contains(e.target))) return;
        if (!activePinned) {
            hideEdge(false);
        } else if (activeDrawer) {
            const d = activeDrawer;
            setTimeout(() => {
                if (on && activePinned && activeDrawer === d && d.classList.contains('stdesk-int-peek')) {
                    d.classList.remove('closedDrawer');
                    d.classList.add('openDrawer');
                }
            }, 0);
        }
    }

    function onWinKeyDown() {
        // Escape handled centrally by kit.esc priority stack.
    }

    function onWinBlur() {
        if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
        setApproaching(null);
        if (activeEdge && !activePinned) hideEdge(false);
    }

    // ---- Build shadow DOM ----
    function makeSelect(guide) {
        const s = el('select', 'cust-select');
        s.setAttribute('data-guide', guide);
        for (const o of TARGET_OPTIONS) {
            const opt = el('option', '', o.label);
            opt.value = o.value;
            s.append(opt);
        }
        return s;
    }

    function makeRangeRow(labelText, min, max, step, unit) {
        const row = el('label', 'cust-row');
        row.append(el('span', '', labelText));
        const wrap = el('div', 'cust-range-wrap');
        const inp = el('input', 'cust-range');
        inp.type = 'range';
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(step);
        inp.setAttribute('data-guide', 'ui-plus-int-customizer');
        const val = el('span', 'cust-val', '');
        inp.addEventListener('input', () => { val.textContent = `${inp.value} ${unit}`; });
        wrap.append(inp, val);
        row.append(wrap);
        return { row, inp, val };
    }

    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        root = host.attachShadow({ mode: 'open' });
        addFaLinks(root);
        const style = el('style');
        style.textContent = SHADOW_CSS;

        const hints = {
            left: el('div', 'edge-hint left'),
            right: el('div', 'edge-hint right'),
            top: el('div', 'edge-hint top'),
        };

        // Peek bar for native ST drawers
        const peekBar = el('div', 'peek-bar');
        peekBar.hidden = true;
        const peekTitle = el('div', 'peek-title');
        const peekIcon = el('i', 'fa-solid fa-sliders');
        peekIcon.setAttribute('aria-hidden', 'true');
        const peekLabel = el('span', '', '');
        const peekEdgeBadge = el('span', 'peek-badge', '');
        peekTitle.append(peekIcon, peekLabel, peekEdgeBadge);

        const peekPin = el('button', 'icon-btn');
        peekPin.type = 'button';
        peekPin.title = 'Keep panel open';
        peekPin.setAttribute('aria-label', 'Pin panel');
        peekPin.setAttribute('data-guide', 'ui-plus-int-pin');
        peekPin.append(el('i', 'fa-solid fa-thumbtack'));
        peekPin.addEventListener('click', () => { activePinned = !activePinned; syncPinButtons(); });

        const peekGear = el('button', 'icon-btn');
        peekGear.type = 'button';
        peekGear.title = 'Customize Intuitive UI';
        peekGear.setAttribute('aria-label', 'Customize Intuitive UI');
        peekGear.setAttribute('data-guide', 'ui-plus-int-settings');
        peekGear.append(el('i', 'fa-solid fa-gear'));
        peekGear.addEventListener('click', () => { hideEdge(true); openCustomizer(); });

        const peekClose = el('button', 'icon-btn');
        peekClose.type = 'button';
        peekClose.title = 'Close (Esc)';
        peekClose.setAttribute('aria-label', 'Close panel');
        peekClose.setAttribute('data-guide', 'ui-plus-int-close');
        peekClose.append(el('i', 'fa-solid fa-xmark'));
        peekClose.addEventListener('click', () => hideEdge(false));

        peekBar.append(peekTitle, peekPin, peekGear, peekClose);

        // Built-in slide panel (Quick Settings HUD / Chats / Strip)
        const slidePanel = el('div', 'slide-panel');
        slidePanel.hidden = true;

        // Customizer Modal
        const custBackdrop = el('div', 'cust-backdrop');
        custBackdrop.hidden = true;
        const custDialog = el('div', 'cust-dialog');
        custDialog.setAttribute('role', 'dialog');
        custDialog.setAttribute('aria-modal', 'true');
        custDialog.setAttribute('aria-label', 'Intuitive UI settings');

        const custHead = el('div', 'cust-head');
        const custTitle = el('span', '', 'Intuitive UI — Edge-Reveal Panels');
        const custClose = el('button', 'icon-btn');
        custClose.type = 'button';
        custClose.title = 'Close (Esc)';
        custClose.setAttribute('aria-label', 'Close settings');
        custClose.setAttribute('data-guide', 'ui-plus-int-customizer');
        custClose.append(el('i', 'fa-solid fa-xmark'));
        custClose.addEventListener('click', closeCustomizer);
        custHead.append(custTitle, custClose);

        const custBody = el('div', 'cust-body');

        const secEdges = el('div', 'cust-sec');
        secEdges.append(el('div', 'cust-sec-title', 'Screen Edges'));
        const cLeft = makeSelect('ui-plus-int-customizer');
        const cRight = makeSelect('ui-plus-int-customizer');
        const cTop = makeSelect('ui-plus-int-customizer');
        const mkEdgeRow = (lbl, sel) => {
            const r = el('label', 'cust-row');
            r.append(el('span', '', lbl), sel);
            return r;
        };
        secEdges.append(mkEdgeRow('Left edge', cLeft), mkEdgeRow('Right edge', cRight), mkEdgeRow('Top edge', cTop));

        const secTune = el('div', 'cust-sec');
        secTune.append(el('div', 'cust-sec-title', 'Timing & Hot Zones'));
        const rDwell = makeRangeRow('Hover delay', 0, 400, 10, 'ms');
        const rGrace = makeRangeRow('Hide delay', 150, 600, 10, 'ms');
        const rThick = makeRangeRow('Edge thickness', 4, 16, 1, 'px');
        const rDead = makeRangeRow('Corner deadzone', 24, 140, 4, 'px');
        secTune.append(rDwell.row, rGrace.row, rThick.row, rDead.row);

        const secOpts = el('div', 'cust-sec');
        secOpts.append(el('div', 'cust-sec-title', 'Behaviour'));
        const mkChk = (title, desc) => {
            const l = el('label', 'cust-chk');
            const inp = el('input');
            inp.type = 'checkbox';
            inp.setAttribute('data-guide', 'ui-plus-int-customizer');
            const box = el('div');
            box.append(el('span', '', title), el('small', '', desc));
            l.append(inp, box);
            return { l, inp };
        };
        const chkHints = mkChk('Show subtle edge indicators', 'Faint 3 px pills along active edges that glow as your cursor approaches.');
        const chkTyping = mkChk('Keep panel open while typing inside it', 'Locks a revealed panel open while a search box, prompt field, or select has focus.');
        const chkAutoHide = mkChk('Auto-hide persistent strip & quick bar', 'Gives the chat the full window and lets your screen edges handle navigation.');
        secOpts.append(chkHints.l, chkTyping.l, chkAutoHide.l);

        custBody.append(secEdges, secTune, secOpts);

        const custFoot = el('div', 'cust-foot');
        const btnReset = el('button', 'cust-btn', 'Reset defaults');
        btnReset.type = 'button';
        btnReset.setAttribute('data-guide', 'ui-plus-int-customizer');
        btnReset.addEventListener('click', () => { resetCustomizer(); });
        const rightBtns = el('div', 'hud-row');
        const btnCancel = el('button', 'cust-btn', 'Cancel');
        btnCancel.type = 'button';
        btnCancel.setAttribute('data-guide', 'ui-plus-int-customizer');
        btnCancel.addEventListener('click', closeCustomizer);
        const btnSave = el('button', 'cust-btn primary', 'Save');
        btnSave.type = 'button';
        btnSave.setAttribute('data-guide', 'ui-plus-int-customizer');
        btnSave.addEventListener('click', () => { saveCustomizer(); });
        rightBtns.append(btnCancel, btnSave);
        custFoot.append(btnReset, rightBtns);

        custDialog.append(custHead, custBody, custFoot);
        custBackdrop.append(custDialog);
        custBackdrop.setAttribute('data-stdesk-no-wheel', '1');
        slidePanel.setAttribute('data-stdesk-no-wheel', '1');
        custBackdrop.addEventListener('mousedown', e => {
            e.stopPropagation();
            if (e.target === custBackdrop) closeCustomizer();
        });
        custDialog.addEventListener('mousedown', e => e.stopPropagation());
        peekBar.addEventListener('mousedown', e => e.stopPropagation());
        slidePanel.addEventListener('mousedown', e => e.stopPropagation());

        root.append(style, hints.left, hints.right, hints.top, peekBar, slidePanel, custBackdrop);
        document.body.appendChild(host);

        ui = {
            hints, peekBar, peekIcon, peekLabel, peekEdgeBadge, peekPin, peekGear, peekClose,
            slidePanel, custBackdrop, custDialog,
            cLeft, cRight, cTop,
            cDwell: rDwell.inp, cDwellVal: rDwell.val,
            cGrace: rGrace.inp, cGraceVal: rGrace.val,
            cThick: rThick.inp, cThickVal: rThick.val,
            cDead: rDead.inp, cDeadVal: rDead.val,
            cHints: chkHints.inp, cTyping: chkTyping.inp, cAutoHide: chkAutoHide.inp,
            btnReset, btnCancel, btnSave,
        };
        built = true;
    }

    function turnOff() {
        on = false;
        kit.esc?.unregister('intuitive-customizer');
        kit.esc?.unregister('intuitive-edge');
        hideEdge(true);
        closeCustomizer();
        document.body.classList.remove(BODY_CLASS, CLEAN_CLASS, 'stdesk-int-peeking');
        try { kit.parts.layout?.setAutoHideChrome?.(false); } catch { /* ok */ }
        for (const [t, f, o] of winListeners.splice(0)) window.removeEventListener(t, f, o);
        for (const [t, f, o] of docListeners.splice(0)) document.removeEventListener(t, f, o);
        if (host) { try { host.remove(); } catch { /* gone */ } }
        host = null;
        root = null;
        ui = null;
        built = false;
    }

    kit.parts.intuitive = {
        enable(nextState) {
            partState = {
                strip: nextState?.strip !== false,
                quickBar: nextState?.quickBar !== false,
                basic: nextState?.basic === true,
                completionMode: nextState?.completionMode || 'all',
            };
            if (on) {
                applyAutoHideChrome();
                if (activeTarget === 'quickhud') renderQuickHud();
                return 'on';
            }
            if (typeof document === 'undefined' || !document.body) return 'not possible: no document body';
            on = true;
            try {
                buildHost();
                document.body.classList.add(BODY_CLASS);
                const addWin = (t, f, o) => { window.addEventListener(t, f, o); winListeners.push([t, f, o]); };
                const addDoc = (t, f, o) => { document.addEventListener(t, f, o); docListeners.push([t, f, o]); };
                addWin('pointermove', onPointerMove, { passive: true });
                addWin('keydown', onWinKeyDown, true);
                addWin('blur', onWinBlur);
                addDoc('mousedown', onDocMouseDown, true);
                kit.esc?.register('intuitive-customizer', 80, () => {
                    if (on && customizerOpen) { closeCustomizer(); return true; }
                    return false;
                });
                kit.esc?.register('intuitive-edge', 55, () => {
                    if (!on || !activeEdge) return false;
                    // If focused in a shadow filter input with text, clear the filter first instead of closing the drawer.
                    let ae = document.activeElement;
                    while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
                    if (ae && ae.tagName === 'INPUT' && ae.value && activeDrawer?.contains(document.activeElement)) {
                        ae.value = '';
                        ae.dispatchEvent(new Event('input', { bubbles: true }));
                        return true;
                    }
                    hideEdge(false);
                    return true;
                });
                syncHints();
                callStore('load').then(res => {
                    if (!on) return;
                    if (res && res.config) {
                        cfg = res.config;
                        applyAutoHideChrome();
                        syncHints();
                    }
                });
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure(nextState) {
            partState = {
                strip: nextState?.strip !== false,
                quickBar: nextState?.quickBar !== false,
                basic: nextState?.basic === true,
                completionMode: nextState?.completionMode || 'all',
            };
            if (!on) return 'off';
            applyAutoHideChrome();
            if (activeTarget === 'quickhud') renderQuickHud();
            return 'on';
        },
        disable() {
            turnOff();
        },
        isOn() {
            return on;
        },
        revealEdge(edge, opts) {
            return revealEdge(edge, opts);
        },
        hideEdge(immediate) {
            hideEdge(immediate);
        },
        openCustomizer() {
            return openCustomizer();
        },
        closeCustomizer() {
            closeCustomizer();
        },
        getConfig() {
            return structuredClone(cfg);
        },
        getState() {
            return { on, activeEdge, activeTarget, activePinned, customizerOpen };
        },
        _helpers: { hitEdge },
    };
})();
