// page/layout.js — SillyTavern+ layout (Batch 15). Put into SillyTavern's
// page by pagekit.js while SillyTavern+ is on; adds nothing while off.
//
// One host on <body> with an open shadow root holds everything of our own:
//   .rail        left strip with SillyTavern's own drawer icons and names
//   .quick       quick bar above the chat (character, chat, Connection,
//                Model, Preset, Persona, Lorebooks)
//   .menu        one small list under the chip that was clicked
//   .resize-handle.left/.right   drag a drawer's width (remembered)
//   .scroll-end  "to the end" button while the chat is scrolled up
// SillyTavern's drawers stay where they are; page/layout.css only moves them
// beside the chat while the body class is on. Nothing is moved in the DOM.
// Features that change the page layout themselves (Moonlit Echoes,
// Guinevere UI, seeker, movable UI, native pinned panels, custom CSS, visual
// novel mode) cannot work with it: enable() says why once and leaves the page
// untouched.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.layout) return;

    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'layout';
    const BODY_CLASS = 'stdesk-plus-layout';
    const STRIP_CLASS = 'stdesk-plus-strip';
    const QUICK_CLASS = 'stdesk-plus-quick';
    const DOCK_KEY = 'stdesk-layout.dockWidth';
    const RIGHT_KEY = 'stdesk-layout.rightWidth';
    const MIN_W = 240;
    const MAX_W = 560;
    const DEFAULT_W = 300;

    // Rail order: same order as the plan. Each panel is SillyTavern's own
    // drawer (a .drawer-content inside a .drawer with a .drawer-toggle).
    const PANELS = [
        { key: 'characters', label: 'Characters', icon: 'fa-solid fa-address-card', drawer: '#right-nav-panel' },
        { key: 'persona', label: 'Persona', icon: 'fa-solid fa-face-smile', drawer: '#PersonaManagement' },
        { key: 'connection', label: 'Connection', icon: 'fa-solid fa-plug-circle-exclamation', drawer: '#rm_api_block' },
        { key: 'presets', label: 'Presets', icon: 'fa-solid fa-sliders', drawer: '#left-nav-panel' },
        { key: 'formatting', label: 'Formatting', icon: 'fa-solid fa-font', drawer: '#AdvancedFormatting' },
        { key: 'lorebooks', label: 'Lorebooks', icon: 'fa-solid fa-book-atlas', drawer: '#WorldInfo' },
        { key: 'extensions', label: 'Extensions', icon: 'fa-solid fa-cubes', drawer: '#rm_extensions_block' },
        { key: 'background', label: 'Background', icon: 'fa-solid fa-panorama', drawer: '#Backgrounds' },
        { key: 'settings', label: 'Settings', icon: 'fa-solid fa-user-cog', drawer: '#user-settings-block' },
    ];

    // Chat completion source -> its model <select> (see openai.js).
    const MODEL_SELECTS = {
        openai: '#model_openai_select',
        claude: '#model_claude_select',
        makersuite: '#model_google_select',
        vertexai: '#model_vertexai_select',
        custom: '#model_custom_select',
        azure_openai: '#azure_openai_model',
        openrouter: '#model_openrouter_select',
        ai21: '#model_ai21_select',
        mistralai: '#model_mistralai_select',
        cohere: '#model_cohere_select',
        perplexity: '#model_perplexity_select',
        groq: '#model_groq_select',
        chutes: '#model_chutes_select',
        siliconflow: '#model_siliconflow_select',
        minimax: '#model_minimax_select',
        electronhub: '#model_electronhub_select',
        nanogpt: '#model_nanogpt_select',
        deepseek: '#model_deepseek_select',
        aimlapi: '#model_aimlapi_select',
        xai: '#model_xai_select',
        pollinations: '#model_pollinations_select',
        cometapi: '#model_cometapi_select',
        moonshot: '#model_moonshot_select',
        fireworks: '#model_fireworks_select',
        workers_ai: '#model_workers_ai_select',
        zai: '#model_zai_select',
    };

    // The two menus beside the text box get readable group headings (15.3).
    const OPTION_GROUPS = [
        { before: '#option_toggle_AN', text: 'Tools' },
        { before: '#option_back_to_main', text: 'Chat' },
        { before: '#option_delete_mes', text: 'Message' },
    ];

    const ST_EVENTS = [
        'CHAT_CHANGED', 'CHAT_RENAMED', 'CHAT_CREATED',
        'PERSONA_CHANGED', 'PERSONA_UPDATED',
        'CONNECTION_PROFILE_LOADED', 'CONNECTION_PROFILE_UPDATED',
        'CHATCOMPLETION_MODEL_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'MAIN_API_CHANGED',
        'PRESET_CHANGED', 'OAI_PRESET_CHANGED_AFTER',
        'WORLDINFO_SETTINGS_UPDATED', 'WORLDINFO_UPDATED',
        'CHARACTER_EDITED', 'CHARACTER_RENAMED',
        'SETTINGS_LOADED', 'SETTINGS_UPDATED',
    ];

    // Shadow-root styles live here (pagekit puts page/layout.css into the
    // page, which cannot reach inside the shadow root).
    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            /* Explicit viewport size: at <=1000px SillyTavern fixes <body>, so
               <html> is 0px tall and inset: 0 would collapse the host. */
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5000;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 15px);
            line-height: 1.35;
            color: var(--SmartThemeBodyColor);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button {
            font: inherit;
            color: inherit;
            background: none;
            border: 0;
            padding: 0;
            margin: 0;
            cursor: pointer;
        }
        button:focus-visible { outline: 1px solid var(--SmartThemeQuoteColor); outline-offset: 1px; }

        .rail {
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            width: var(--stdesk-layout-strip, 148px);
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 6px;
            background-color: var(--SmartThemeBlurTintColor);
            border-right: 1px solid var(--SmartThemeBorderColor);
            overflow-y: auto;
            overflow-x: hidden;
            pointer-events: auto;
        }
        .row { position: relative; display: flex; align-items: center; border-radius: 7px; }
        .row-btn {
            display: flex;
            align-items: center;
            gap: 9px;
            width: 100%;
            min-height: 34px;
            padding: 5px 8px;
            border-radius: 7px;
            color: var(--SmartThemeBodyColor);
            text-align: left;
        }
        .row-btn:hover { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .rail-find {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            min-height: 32px;
            padding: 4px 8px;
            margin-bottom: 4px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 7px;
            color: var(--SmartThemeBodyColor);
            text-align: left;
            opacity: 0.92;
        }
        .rail-find:hover { opacity: 1; box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .rail-find .row-name { opacity: 0.78; }
        .row-icon {
            width: 20px;
            min-width: 20px;
            height: 20px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 15px;
            color: var(--SmartThemeBodyColor);
        }
        .row-name {
            font-size: 13px;
            color: var(--SmartThemeBodyColor);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .row-pin {
            position: absolute;
            right: 2px;
            top: 50%;
            transform: translateY(-50%);
            width: 20px;
            height: 20px;
            border-radius: 5px;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            color: var(--SmartThemeBodyColor);
        }
        .row-pin i { font-size: 11px; }
        .row:hover .row-pin, .row.pinned .row-pin { opacity: 1; pointer-events: auto; }
        .row.pinned .row-pin { color: var(--SmartThemeQuoteColor); }
        .row:hover .row-btn, .row.pinned .row-btn { padding-right: 26px; }

        @media (max-width: 899px) {
            .row-name { display: none; }
            .row-btn { justify-content: center; gap: 0; padding: 5px 0; }
            .rail-find { justify-content: center; gap: 0; padding: 4px 0; }
            .row:hover .row-btn, .row.pinned .row-btn { padding-right: 0; }
            .row-pin { right: -1px; }
        }

        .quick {
            position: absolute;
            top: 0;
            left: calc(var(--stdesk-layout-strip, 148px) + var(--stdesk-layout-dock, 0px));
            right: var(--stdesk-layout-right, 0px);
            height: 40px;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 0 10px;
            background-color: var(--SmartThemeBlurTintColor);
            border-bottom: 1px solid var(--SmartThemeBorderColor);
            pointer-events: auto;
            overflow: hidden;
        }
        .quick.quick-standalone {
            top: var(--topBarBlockSize, 45px);
            left: 0;
            right: 0;
        }
        .quick-who { display: flex; align-items: baseline; gap: 7px; min-width: 0; flex: 0 1 auto; }
        .quick-char { font-weight: 600; color: var(--SmartThemeBodyColor); white-space: nowrap; }
        .quick-chat {
            color: var(--SmartThemeBodyColor);
            opacity: 0.7;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 170px;
        }
        .quick-chips { display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; }
        .chip {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            max-width: 240px;
            height: 26px;
            padding: 0 9px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 13px;
            color: var(--SmartThemeBodyColor);
            font-size: 12.5px;
            white-space: nowrap;
        }
        .chip:hover { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .chip i { width: 13px; font-size: 11px; opacity: 0.8; flex: 0 0 auto; }
        .chip .chip-text { overflow: hidden; text-overflow: ellipsis; }

        .menu {
            position: absolute;
            min-width: 210px;
            max-width: min(420px, calc(100vw - 20px));
            max-height: min(60vh, 460px);
            overflow-y: auto;
            padding: 5px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 9px;
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 8px 24px var(--SmartThemeShadowColor);
            pointer-events: auto;
            z-index: 10;
        }
        .menu-item {
            display: flex;
            align-items: center;
            gap: 6px;
            width: 100%;
            padding: 6px 8px;
            border-radius: 6px;
            color: var(--SmartThemeBodyColor);
            font-size: 13px;
            text-align: left;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .menu-item::before { content: ''; width: 12px; flex: 0 0 auto; }
        .menu-item.active::before { content: '\\2713'; color: var(--SmartThemeQuoteColor); }
        .menu-item:hover { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .menu-item.active { color: var(--SmartThemeQuoteColor); font-weight: 600; }
        .menu-empty { padding: 8px; opacity: 0.7; font-size: 12.5px; }

        .resize-handle {
            position: absolute;
            top: 40px;
            bottom: 0;
            width: 9px;
            cursor: ew-resize;
            pointer-events: auto;
            z-index: 20;
        }
        .resize-handle.no-quick { top: 0; }
        .resize-handle:hover { background-color: var(--SmartThemeQuoteColor); opacity: 0.35; }
        .resize-handle.left { left: calc(var(--stdesk-layout-strip, 148px) + var(--stdesk-layout-dock, 0px) - 4px); }
        .resize-handle.right { right: calc(var(--stdesk-layout-right, 0px) - 4px); }

        .scroll-end {
            position: absolute;
            right: calc(var(--stdesk-layout-right, 0px) + 20px);
            bottom: 168px;
            width: 34px;
            height: 34px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 1px solid var(--SmartThemeBorderColor);
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 4px 12px var(--SmartThemeShadowColor);
            pointer-events: auto;
            z-index: 15;
        }
        .scroll-end:hover { color: var(--SmartThemeQuoteColor); }
    `;

    // ---- state ----
    let on = false;
    let showStrip = true;
    let showQuick = true;
    let host = null;
    let root = null;
    let ui = null;
    let built = false;
    let leftKey = null;          // drawer shown on the left (or about to open there)
    let pinnedKey = null;        // drawer pinned on the right
    let pinnedEl = null;
    let dockWidth = DEFAULT_W;
    let rightWidth = DEFAULT_W;
    let menuKind = '';
    let menuChip = null;
    let internalDepth = 0;
    let pendingKey = null;       // a drawer SillyTavern opens after its 125ms delay
    let pendingUntil = 0;
    let drag = null;
    let chatEl = null;
    let personasMod = null;
    let personasLoading = null;
    let stEventsAttached = false;
    let ctxTimer = null;
    let optionsObs = null;
    let pinRetryTimer = null;
    let chatBindTimer = null;

    const docListeners = [];
    const winListeners = [];
    const stSubs = [];

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const panelByKey = key => PANELS.find(p => p.key === key) || null;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function readWidth(key) {
        try {
            const v = Number(localStorage.getItem(key));
            if (Number.isFinite(v) && v >= MIN_W && v <= MAX_W) return Math.round(v);
        } catch { /* storage off */ }
        return DEFAULT_W;
    }
    function saveWidth(key, w) {
        try { localStorage.setItem(key, String(Math.round(w))); } catch { /* storage off */ }
    }

    // ---- conflicts (15.5) ----
    function pinCheckboxChecked(sel) {
        const el = document.querySelector(sel);
        return !!(el && el.checked);
    }
    function nativePinned() {
        if (pinCheckboxChecked('#rm_button_panel_pin') || pinCheckboxChecked('#lm_button_panel_pin') || pinCheckboxChecked('#WI_panel_pin')) return true;
        const ctx = getCtx();
        const as = ctx?.accountStorage;
        if (as && typeof as.getItem === 'function') {
            for (const k of ['NavLockOn', 'LNavLockOn', 'WINavLockOn']) {
                let v = null;
                try { v = as.getItem(k); } catch { /* none */ }
                if (v === 'true' || v === true) return true;
            }
        }
        return !!document.querySelector('#top-settings-holder .drawer-content.pinnedOpen:not(.stdesk-layout-pinned)');
    }
    function findConflict() {
        const ctx = getCtx();
        if (!ctx) return '';
        const pu = ctx.powerUserSettings || {};
        if (/moonlit\s*echoes/i.test(String(pu.theme || ''))) return 'Moonlit Echoes changes the page layout';
        if (ctx.extensionSettings?.['Guinevere-UI-Extension']?.enabled === true) return 'the Guinevere UI extension changes the page layout';
        if (document.body.classList.contains('seeker')) return 'seeker mode changes the page layout';
        if (pu.movingUI) return 'movable UI is on';
        if (nativePinned()) return 'native pinned panels are in use';
        if (String(pu.custom_css || '').trim() && pu.custom_css_enabled !== false) return 'custom CSS is on';
        if (pu.waifuMode) return 'visual novel mode is on';
        return '';
    }

    // ---- small helpers ----
    function internal(fn) {
        internalDepth++;
        try { return fn(); } finally { internalDepth--; }
    }
    function drawerElOf(panel) {
        return panel ? document.querySelector(panel.drawer) : null;
    }
    function toggleOf(panel) {
        const drawer = drawerElOf(panel);
        return drawer?.closest('.drawer')?.querySelector('.drawer-toggle') || null;
    }

    // ---- dock / pin state on <body> ----
    function applyDock() {
        if (!on || !showStrip) return;
        document.body.style.setProperty('--stdesk-layout-dock', Math.round(dockWidth) + 'px');
        if (ui) ui.leftHandle.hidden = false;
    }
    function clearDock() {
        document.body.style.removeProperty('--stdesk-layout-dock');
        if (ui) ui.leftHandle.hidden = true;
    }
    function applyRight() {
        if (!on || !showStrip) return;
        document.body.style.setProperty('--stdesk-layout-right', Math.round(rightWidth) + 'px');
        if (ui) ui.rightHandle.hidden = false;
    }
    function clearRight() {
        document.body.style.removeProperty('--stdesk-layout-right');
        if (ui) ui.rightHandle.hidden = true;
    }
    function updatePinButtons() {
        if (!ui) return;
        for (const [key, row] of Object.entries(ui.rows)) {
            row.classList.toggle('pinned', key === pinnedKey);
            const pin = row.querySelector('.row-pin');
            if (pin) pin.title = key === pinnedKey ? 'Unpin' : 'Pin on the right';
        }
    }

    // ---- drawers ----
    function openPanel(key) {
        if (!on) return;
        if (pinnedKey === key) return;
        const panel = panelByKey(key);
        const drawer = drawerElOf(panel);
        const toggle = toggleOf(panel);
        if (!drawer || !toggle) return;
        const wasOpen = drawer.classList.contains('openDrawer');
        internal(() => toggle.click());
        if (wasOpen) {
            leftKey = null;
            pendingKey = null;
            pendingUntil = 0;
            clearDock();
        } else {
            leftKey = key;
            // SillyTavern closes the previous drawer first and opens this one
            // 125ms later; keep the room reserved until it shows up.
            pendingKey = key;
            pendingUntil = Date.now() + 500;
            applyDock();
        }
    }

    function removePinnedClasses(drawer, key) {
        if (drawer) {
            drawer.classList.remove('stdesk-layout-pinned');
            drawer.classList.remove('pinnedOpen');
        }
        const toggle = key ? toggleOf(panelByKey(key)) : null;
        if (toggle) toggle.classList.remove('drawerPinnedOpen');
    }

    function pinDrawer(key, drawer) {
        if (!on || !drawer || !drawer.classList.contains('openDrawer')) return;
        pendingKey = null;
        pendingUntil = 0;
        // Only one drawer on the right: an older pinned one goes back to being
        // the left drawer.
        if (pinnedKey && pinnedKey !== key) {
            const oldKey = pinnedKey;
            const oldEl = pinnedEl;
            removePinnedClasses(oldEl, oldKey);
            pinnedKey = null;
            pinnedEl = null;
            clearRight();
            if (oldEl && oldEl.isConnected && oldEl.classList.contains('openDrawer')) {
                leftKey = oldKey;
                applyDock();
            }
        }
        if (leftKey === key) {
            leftKey = null;
            clearDock();
        }
        drawer.classList.add('pinnedOpen', 'stdesk-layout-pinned');
        const toggle = toggleOf(panelByKey(key));
        if (toggle) toggle.classList.add('drawerPinnedOpen');
        pinnedKey = key;
        pinnedEl = drawer;
        applyRight();
        updatePinButtons();
    }

    function unpinDrawer() {
        if (!pinnedKey) return;
        pendingKey = null;
        pendingUntil = 0;
        const key = pinnedKey;
        const drawer = pinnedEl;
        removePinnedClasses(drawer, key);
        pinnedKey = null;
        pinnedEl = null;
        clearRight();
        updatePinButtons();
        if (drawer && drawer.isConnected && drawer.classList.contains('openDrawer')) {
            // One open at a time again: close any other left drawer so this
            // one can take the left side.
            for (const p of PANELS) {
                if (p.key === key) continue;
                const other = drawerElOf(p);
                if (!other || !other.classList.contains('openDrawer')) continue;
                if (other.classList.contains('stdesk-layout-pinned')) continue;
                const t = toggleOf(p);
                if (t) internal(() => t.click());
            }
            leftKey = key;
            applyDock();
        } else {
            leftKey = null;
            clearDock();
        }
    }

    function onRowButton(key) {
        if (!on) return;
        closeMenu();
        if (pinnedKey === key) return;
        openPanel(key);
    }

    function onRowPin(key) {
        if (!on) return;
        closeMenu();
        if (pinnedKey === key) { unpinDrawer(); return; }
        const panel = panelByKey(key);
        const drawer = drawerElOf(panel);
        if (!drawer) return;
        if (drawer.classList.contains('openDrawer') && !(pinnedKey && pinnedEl === drawer)) {
            pinDrawer(key, drawer);
            return;
        }
        const toggle = toggleOf(panel);
        if (!toggle) return;
        const wasOpen = drawer.classList.contains('openDrawer');
        internal(() => toggle.click());
        if (drawer.classList.contains('openDrawer') && !wasOpen) {
            pinDrawer(key, drawer);
        } else if (!wasOpen) {
            // SillyTavern waits for another drawer to close first.
            if (pinRetryTimer) clearTimeout(pinRetryTimer);
            pinRetryTimer = setTimeout(() => {
                pinRetryTimer = null;
                if (!on) return;
                if (drawer.classList.contains('openDrawer')) pinDrawer(key, drawer);
            }, 200);
        }
    }

    // Adopt what SillyTavern's own drawer code did (outside clicks auto-close
    // open drawers, .drawer-opener opens one, etc.).
    function syncFromDom() {
        if (!on || !showStrip) return;
        // A drawer that SillyTavern is about to open after its own 125ms delay:
        // keep the room reserved, and do not treat the gap as "all closed".
        if (pendingKey) {
            const pd = drawerElOf(panelByKey(pendingKey));
            if (pd && pd.classList.contains('openDrawer')) {
                pendingKey = null;
                pendingUntil = 0;
            } else if (Date.now() < pendingUntil) {
                return;
            } else {
                pendingKey = null;
                pendingUntil = 0;
            }
        }
        // Pinned drawer closed or replaced by SillyTavern?
        if (pinnedKey) {
            if (!pinnedEl || !pinnedEl.isConnected || !pinnedEl.classList.contains('stdesk-layout-pinned')) {
                if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
                pinnedKey = null;
                pinnedEl = null;
                clearRight();
                updatePinButtons();
            }
        }
        let openLeft = null;
        for (const p of PANELS) {
            if (p.key === pinnedKey) continue;
            const d = drawerElOf(p);
            if (d && d.classList.contains('openDrawer') && !d.classList.contains('stdesk-layout-pinned')) {
                openLeft = p;
                break;
            }
        }
        if (openLeft) {
            leftKey = openLeft.key;
            if (!document.body.style.getPropertyValue('--stdesk-layout-dock') || Math.round(parseFloat(document.body.style.getPropertyValue('--stdesk-layout-dock'))) !== Math.round(dockWidth)) {
                applyDock();
            } else if (ui) {
                ui.leftHandle.hidden = false;
            }
        } else {
            leftKey = null;
            clearDock();
        }
        if (ui) {
            ui.leftHandle.hidden = leftKey == null;
            ui.rightHandle.hidden = pinnedKey == null;
        }
    }

    // ---- drag ----
    function startDrag(side) {
        return e => {
            if (e.button !== 0) return;
            e.preventDefault();
            const startX = e.clientX;
            const startW = side === 'left' ? dockWidth : rightWidth;
            drag = { side, startX, startW };
            const move = ev => {
                if (!drag || drag.side !== side) return;
                const delta = ev.clientX - startX;
                const w = Math.round(clamp(side === 'left' ? startW + delta : startW - delta, MIN_W, MAX_W));
                if (side === 'left') {
                    dockWidth = w;
                    if (leftKey) document.body.style.setProperty('--stdesk-layout-dock', w + 'px');
                    saveWidth(DOCK_KEY, w);
                } else {
                    rightWidth = w;
                    if (pinnedKey) document.body.style.setProperty('--stdesk-layout-right', w + 'px');
                    saveWidth(RIGHT_KEY, w);
                }
            };
            const up = () => {
                drag = null;
                window.removeEventListener('mousemove', move, true);
                window.removeEventListener('mouseup', up, true);
            };
            window.addEventListener('mousemove', move, true);
            window.addEventListener('mouseup', up, true);
        };
    }

    // ---- quick bar ----
    function setChip(key, text) {
        const c = ui?.chips?.[key];
        if (!c) return;
        const t = String(text == null ? '' : text);
        if (c.text.textContent !== t) c.text.textContent = t;
    }
    function setQuickText(el, text) {
        if (!el) return;
        const t = String(text == null ? '' : text);
        if (el.textContent !== t) el.textContent = t;
    }

    function loadPersonas() {
        if (personasMod) return Promise.resolve(personasMod);
        if (personasLoading) return personasLoading;
        personasLoading = import('/scripts/personas.js')
            .then(m => {
                personasMod = m;
                personasLoading = null;
                if (on) refresh();
                return m;
            })
            .catch(() => { personasLoading = null; return null; });
        return personasLoading;
    }

    function connectionManager(ctx) {
        const cm = ctx?.extensionSettings?.connectionManager;
        return cm && Array.isArray(cm.profiles) ? cm : null;
    }
    function connectionLabel(ctx) {
        const cm = connectionManager(ctx);
        if (!cm) return 'Connection';
        // SillyTavern commits selectedProfile only after it applies the profile
        // (and its connection check), so this is the connection actually in use.
        const sel = document.querySelector('#connection_profiles');
        const id = cm.selectedProfile || (sel && sel.value) || '';
        const profile = id ? cm.profiles.find(p => p.id === id) : null;
        return profile?.name || 'No profile';
    }
    function modelSelect(ctx) {
        const source = String(ctx?.chatCompletionSettings?.chat_completion_source || document.querySelector('#chat_completion_source')?.value || '');
        const selector = MODEL_SELECTS[source];
        return selector ? document.querySelector(selector) : null;
    }
    function modelLabel(ctx) {
        try {
            const m = ctx.getChatCompletionModel?.();
            if (m) return String(m);
        } catch { /* none */ }
        const select = modelSelect(ctx);
        const opt = select?.selectedOptions?.[0];
        return opt ? (opt.textContent.trim() || opt.value) : 'Model';
    }
    function presetLabel(ctx) {
        try {
            const name = ctx.getPresetManager?.('openai')?.getSelectedPresetName?.();
            if (name) return String(name);
        } catch { /* none */ }
        const sel = document.querySelector('#settings_preset_openai');
        const opt = sel?.selectedOptions?.[0];
        return opt ? (opt.textContent.trim() || opt.value) : 'Preset';
    }
    function personaLabel(ctx) {
        let avatar = '';
        if (personasMod) {
            try { avatar = String(personasMod.user_avatar || ''); } catch { /* none */ }
        }
        if (!avatar) {
            avatar = document.querySelector('#user_avatar_block .avatar-container.selected')?.getAttribute('data-avatar-id') || '';
        }
        if (!avatar) return 'Persona';
        const personas = ctx.powerUserSettings?.personas || {};
        return String(personas[avatar] || avatar);
    }
    function loreState() {
        const sel = document.querySelector('#world_info');
        if (!sel) return { active: new Set(), count: 0 };
        const opts = [...sel.selectedOptions];
        return { active: new Set(opts.map(o => o.textContent.trim())), count: opts.length };
    }
    function lorebookNames(ctx) {
        try {
            const names = ctx.getWorldInfoNames?.();
            if (Array.isArray(names)) return names.map(String);
        } catch { /* none */ }
        const sel = document.querySelector('#world_info');
        return sel ? [...sel.options].map(o => o.textContent.trim()).filter(Boolean) : [];
    }

    function bindChat() {
        const c = document.querySelector('#chat');
        if (c === chatEl) return;
        if (chatEl) chatEl.removeEventListener('scroll', onChatScroll);
        chatEl = c || null;
        if (chatEl) chatEl.addEventListener('scroll', onChatScroll, { passive: true });
    }
    function ensureChat() {
        if (chatEl && chatEl.isConnected) return;
        bindChat();
        if (!chatEl && !chatBindTimer) {
            chatBindTimer = setTimeout(() => { chatBindTimer = null; if (on) ensureChat(); }, 300);
        }
    }

    function refresh() {
        if (!on || !built) return;
        ensureChat();
        const ctx = getCtx();
        if (!ctx) { scheduleCtx(); return; }
        attachStEvents(ctx);

        // Character and chat name.
        let charName = '';
        try { charName = String(ctx.name2 || ''); } catch { /* none */ }
        let chatId = '';
        try { chatId = String(ctx.getCurrentChatId?.() || ctx.chatId || ''); } catch { /* none */ }
        setQuickText(ui.quickChar, charName);
        let chatText = chatId;
        if (chatId && charName && !chatId.startsWith(charName + ' - ')) chatText = `${charName} - ${chatId}`;
        setQuickText(ui.quickChat, chatText);

        setChip('connection', connectionLabel(ctx));
        setChip('model', modelLabel(ctx));
        setChip('preset', presetLabel(ctx));
        setChip('persona', personaLabel(ctx));
        if (!personasMod) loadPersonas();
        setChip('lorebooks', `Lorebooks (${loreState().count})`);

        syncLoreMenu();
        onChatScroll();
    }

    function scheduleCtx() {
        if (!on || ctxTimer) return;
        ctxTimer = setTimeout(() => {
            ctxTimer = null;
            if (!on) return;
            if (getCtx()) {
                // A page that was still starting when the part was enabled:
                // now that SillyTavern is ready, a look-changer is checked.
                if (findConflict()) { turnOff(); return; }
                refresh();
            } else {
                scheduleCtx();
            }
        }, 250);
    }

    function attachStEvents(ctx) {
        if (stEventsAttached) return;
        const es = ctx.eventSource;
        if (!es || typeof es.on !== 'function') return;
        stEventsAttached = true;
        const types = ctx.eventTypes || {};
        const notify = () => { if (on) refresh(); };
        for (const name of ST_EVENTS) {
            const key = types[name] || String(name).toLowerCase();
            try {
                es.on(key, notify);
                stSubs.push({ es, key, fn: notify });
            } catch { /* none */ }
        }
    }

    // ---- menu ----
    function closeMenu() {
        menuKind = '';
        menuChip = null;
        if (ui && ui.menu) {
            ui.menu.hidden = true;
            ui.menu.replaceChildren();
        }
    }

    function menuItem(value, text, active) {
        const b = el('button', 'menu-item' + (active ? ' active' : ''));
        b.type = 'button';
        b.dataset.value = value;
        b.setAttribute('role', 'menuitem');
        b.textContent = text;
        ui.menu.append(b);
        return b;
    }

    function renderMenu() {
        if (!ui) return;
        const ctx = getCtx();
        ui.menu.replaceChildren();
        if (!ctx) return;
        let added = 0;
        if (menuKind === 'model') {
            const select = modelSelect(ctx);
            const current = modelLabel(ctx);
            if (select) {
                for (const o of select.options) {
                    if (!o.value) continue;
                    const value = o.value;
                    const text = o.textContent.trim() || value;
                    menuItem(value, text, value === current || o.selected);
                    added++;
                }
            }
        } else if (menuKind === 'connection') {
            const cm = connectionManager(ctx);
            const sel = document.querySelector('#connection_profiles');
            const activeId = (sel && sel.value) || cm?.selectedProfile || '';
            if (cm) {
                const list = [...cm.profiles].sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
                for (const p of list) {
                    menuItem(String(p.id), String(p.name || p.id), p.id === activeId);
                    added++;
                }
            }
        } else if (menuKind === 'persona') {
            const personas = ctx.powerUserSettings?.personas || {};
            const avatar = personasMod?.user_avatar || '';
            const list = Object.entries(personas).sort((a, b) => String(a[1] || a[0]).localeCompare(String(b[1] || b[0])));
            for (const [file, name] of list) {
                menuItem(String(file), String(name || file), String(file) === avatar);
                added++;
            }
        } else if (menuKind === 'preset') {
            const select = document.querySelector('#settings_preset_openai');
            const current = presetLabel(ctx);
            if (select) {
                for (const o of select.options) {
                    if (o.disabled || o.value === 'gui') continue;
                    const text = o.textContent.trim();
                    if (!text) continue;
                    menuItem(o.value, text, text === current || o.selected);
                    added++;
                }
            }
        } else if (menuKind === 'lorebooks') {
            const names = lorebookNames(ctx);
            const { active } = loreState();
            for (const name of names) {
                menuItem(String(name), String(name), active.has(name));
                added++;
            }
        }
        if (!added) ui.menu.append(el('div', 'menu-empty', 'Nothing here yet'));
    }

    function syncLoreMenu() {
        if (!ui || ui.menu.hidden || menuKind !== 'lorebooks') return;
        const ctx = getCtx();
        const names = ctx ? lorebookNames(ctx) : [];
        const items = [...ui.menu.querySelectorAll('.menu-item')];
        if (items.length !== names.length) { renderMenu(); return; }
        const { active } = loreState();
        for (const item of items) item.classList.toggle('active', active.has(item.dataset.value));
    }

    function positionMenu(chipEl) {
        if (!ui || !chipEl) return;
        const r = chipEl.getBoundingClientRect();
        const mw = ui.menu.getBoundingClientRect().width;
        const mh = ui.menu.getBoundingClientRect().height;
        const left = clamp(r.left, 8, Math.max(8, window.innerWidth - mw - 8));
        let top = r.bottom + 4;
        if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - 4 - mh);
        ui.menu.style.left = `${Math.round(left)}px`;
        ui.menu.style.top = `${Math.round(top)}px`;
    }

    function openMenu(kind, chipEl) {
        if (!on || !ui) return;
        if (menuKind === kind && !ui.menu.hidden) { closeMenu(); return; }
        menuKind = kind;
        menuChip = chipEl;
        renderMenu();
        ui.menu.hidden = false;
        positionMenu(chipEl);
    }

    function onMenuClick(e) {
        const item = e.target?.closest?.('.menu-item');
        if (!item) return;
        const value = item.dataset.value;
        if (menuKind === 'model') { applyModel(value); closeMenu(); }
        else if (menuKind === 'connection') { applyConnection(value); closeMenu(); }
        else if (menuKind === 'preset') { applyPreset(value); closeMenu(); }
        else if (menuKind === 'persona') { applyPersona(value); closeMenu(); }
        else if (menuKind === 'lorebooks') { toggleLorebook(value); renderMenu(); }
    }

    function onChipClick(key, btn) {
        if (!on) return;
        if (key === 'preset') {
            closeMenu();
            const select = document.querySelector('#settings_preset_openai');
            const presets = kit.parts.presets;
            if (select && presets && presets.isOn?.() && typeof presets.openFor === 'function') {
                presets.openFor(select, btn);
                return;
            }
            if (select) { openMenu('preset', btn); return; }
            if (showStrip) openPanel('presets');
            return;
        }
        if (key === 'connection') {
            const ctx = getCtx();
            if (ctx && !connectionManager(ctx)) {
                closeMenu();
                if (showStrip) openPanel('connection');
                else toggleOf(panelByKey('connection'))?.click();
                return;
            }
        }
        openMenu(key, btn);
    }

    function applyPreset(value) {
        const select = document.querySelector('#settings_preset_openai');
        if (!select) return;
        select.value = value;
        let dispatched = false;
        const jq = window.jQuery || window.$;
        if (typeof jq === 'function') {
            try { jq(select).val(value).trigger('change'); dispatched = true; } catch { dispatched = false; }
        }
        if (!dispatched) {
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
        const opt = select.selectedOptions?.[0];
        if (opt) setChip('preset', opt.textContent.trim() || value);
    }

    function applyModel(value) {
        const ctx = getCtx();
        if (!ctx) return;
        const select = modelSelect(ctx);
        if (!select) return;
        select.value = value;
        try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        setChip('model', value);
    }

    function applyConnection(value) {
        const select = document.querySelector('#connection_profiles');
        if (select) {
            if ([...select.options].some(o => o.value === value)) select.value = value;
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
    }

    function applyPersona(value) {
        const ctx = getCtx();
        const personas = ctx?.powerUserSettings?.personas || {};
        setChip('persona', String(personas[value] || value));
        loadPersonas().then(mod => mod?.setUserAvatar?.(value)).catch(() => {});
    }

    function toggleLorebook(name) {
        const select = document.querySelector('#world_info');
        if (!select) return;
        const option = [...select.options].find(o => o.textContent.trim() === name);
        if (!option) return;
        option.selected = !option.selected;
        try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        setChip('lorebooks', `Lorebooks (${loreState().count})`);
    }

    function onSelectChange() {
        if (!on) return;
        refresh();
    }

    // ---- options menu headings (15.3) ----
    function injectOptionGroups() {
        const content = document.querySelector('#options .options-content');
        if (!content) return;
        for (const g of OPTION_GROUPS) {
            const anchor = content.querySelector(g.before);
            if (!anchor || !anchor.parentNode) continue;
            if (anchor.previousElementSibling?.classList?.contains('stdesk-layout-group')) continue;
            const div = el('div', 'stdesk-layout-group', g.text);
            anchor.parentNode.insertBefore(div, anchor);
        }
    }
    function removeOptionGroups() {
        for (const g of document.querySelectorAll('.stdesk-layout-group')) {
            try { g.remove(); } catch { /* gone */ }
        }
    }
    function watchOptions() {
        injectOptionGroups();
        if (optionsObs) return;
        const menu = document.querySelector('#options');
        if (!menu) return;
        try {
            optionsObs = new MutationObserver(() => { if (on) injectOptionGroups(); });
            optionsObs.observe(menu, { childList: true, subtree: true });
        } catch { optionsObs = null; }
    }

    // ---- scroll to end (15.3) ----
    function onChatScroll() {
        if (!ui) return;
        if (!showStrip) { ui.scrollEnd.hidden = true; return; }
        const c = chatEl && chatEl.isConnected ? chatEl : document.querySelector('#chat');
        if (!c) { ui.scrollEnd.hidden = true; return; }
        ui.scrollEnd.hidden = !(c.scrollTop + c.clientHeight < c.scrollHeight - 24);
    }
    function scrollToEnd() {
        const c = document.querySelector('#chat');
        if (!c) return;
        try { c.scrollTo({ top: c.scrollHeight, behavior: 'instant' }); }
        catch { c.scrollTop = c.scrollHeight; }
        requestAnimationFrame(() => { onChatScroll(); if (on) setTimeout(() => { if (on) onChatScroll(); }, 60); });
    }

    // ---- document / window listeners ----
    function onHostPointer(e) {
        // SillyTavern closes open drawers on html mousedown/touchstart; using
        // our own controls must not count as an outside click.
        e.stopPropagation();
    }
    function onDocMouseDown() {
        if (!on) return;
        closeMenu();
        if (internalDepth) return;
        syncFromDom();
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 0);
    }
    function onDocClick(e) {
        if (!on || internalDepth) return;
        if (e.target === host) return;
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 0);
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 190);
    }
    function onDocTransition(e) {
        if (!on || internalDepth) return;
        const t = e.target;
        if (t && t.classList && t.classList.contains('drawer-content')) syncFromDom();
    }
    function onDocKeyDown(e) {
        if (e.key === 'Escape') closeMenu();
    }
    function onResize() {
        if (on && !ui.menu.hidden) positionMenu(menuChip);
    }
    function addDoc(type, fn, opts) {
        document.addEventListener(type, fn, opts);
        docListeners.push([type, fn, opts]);
    }
    function addWin(type, fn, opts) {
        window.addEventListener(type, fn, opts);
        winListeners.push([type, fn, opts]);
    }

    function wireUi() {
        host.addEventListener('mousedown', onHostPointer);
        host.addEventListener('touchstart', onHostPointer);
        ui.menu.addEventListener('click', onMenuClick);

        ui.railFind.addEventListener('click', () => {
            if (!on) return;
            closeMenu();
            kit.parts.plus?.openFind?.();
        });
        for (const p of PANELS) {
            const row = ui.rows[p.key];
            row.querySelector('.row-btn').addEventListener('click', () => onRowButton(p.key));
            row.querySelector('.row-pin').addEventListener('click', () => onRowPin(p.key));
        }
        for (const [key, c] of Object.entries(ui.chips)) {
            c.btn.addEventListener('click', () => onChipClick(key, c.btn));
        }
        ui.leftHandle.addEventListener('mousedown', startDrag('left'));
        ui.rightHandle.addEventListener('mousedown', startDrag('right'));
        ui.scrollEnd.addEventListener('click', scrollToEnd);

        addDoc('mousedown', onDocMouseDown);
        addDoc('click', onDocClick);
        addDoc('transitionend', onDocTransition, true);
        addDoc('change', onSelectChange, true);
        // jQuery's .trigger('change') does not reach native listeners, and
        // SillyTavern switches its preset <select> that way.
        const jq = window.jQuery || window.$;
        if (typeof jq === 'function' && jq.fn && typeof jq.fn.on === 'function') {
            try {
                jq(document).on('change.stdeskLayout', 'select', onSelectChange);
                docListeners.push(['jq', jq, null]);
            } catch { /* native listener above still works */ }
        }
        addWin('resize', onResize);
        addWin('keydown', onDocKeyDown, true);
    }

    // ---- host ----
    function makeChip(key, icon, title) {
        const btn = el('button', 'chip');
        btn.type = 'button';
        btn.dataset.chip = key;
        btn.title = title;
        btn.setAttribute('data-guide', 'layout-chip-' + key);
        const i = el('i', icon);
        i.setAttribute('aria-hidden', 'true');
        const text = el('span', 'chip-text');
        btn.append(i, text);
        return { btn, text };
    }

    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        root = host.attachShadow({ mode: 'open' });

        const style = el('style');
        style.textContent = SHADOW_CSS;

        // Font Awesome's rules live in the page's stylesheets, which do not
        // cross into the shadow root.
        const fa = el('link');
        fa.rel = 'stylesheet';
        fa.href = '/css/fontawesome.min.css';
        const faSolid = el('link');
        faSolid.rel = 'stylesheet';
        faSolid.href = '/css/solid.min.css';

        const rail = el('div', 'rail');
        rail.setAttribute('role', 'toolbar');
        rail.setAttribute('aria-label', 'SillyTavern panels');
        rail.setAttribute('data-guide', 'layout-rail');
        const railFind = el('button', 'rail-find');
        railFind.type = 'button';
        railFind.title = 'Find anything (Ctrl+Shift+K)';
        railFind.setAttribute('aria-label', 'Find anything (Ctrl+Shift+K)');
        railFind.setAttribute('data-guide', 'layout-find');
        const findIcon = el('i', 'row-icon fa-solid fa-magnifying-glass');
        findIcon.setAttribute('aria-hidden', 'true');
        const findName = el('span', 'row-name', 'Find…');
        railFind.append(findIcon, findName);
        rail.append(railFind);
        const rows = {};
        for (const p of PANELS) {
            const row = el('div', 'row');
            row.dataset.panel = p.key;
            const btn = el('button', 'row-btn');
            btn.type = 'button';
            btn.title = p.label;
            btn.setAttribute('aria-label', p.label);
            btn.setAttribute('data-guide', 'layout-open-' + p.key);
            const icon = el('i', 'row-icon ' + p.icon);
            icon.setAttribute('aria-hidden', 'true');
            const name = el('span', 'row-name', p.label);
            btn.append(icon, name);
            const pin = el('button', 'row-pin');
            pin.type = 'button';
            pin.title = 'Pin on the right';
            pin.setAttribute('aria-label', `Pin ${p.label} on the right`);
            pin.setAttribute('data-guide', 'layout-pin-' + p.key);
            const pinIcon = el('i', 'fa-solid fa-thumbtack');
            pinIcon.setAttribute('aria-hidden', 'true');
            pin.append(pinIcon);
            row.append(btn, pin);
            rail.append(row);
            rows[p.key] = row;
        }

        const quick = el('div', 'quick');
        quick.setAttribute('data-guide', 'layout-quick-bar');
        const who = el('div', 'quick-who');
        const quickChar = el('span', 'quick-char');
        const quickChat = el('span', 'quick-chat');
        who.append(quickChar, quickChat);
        const chipsWrap = el('div', 'quick-chips');
        const chips = {
            connection: makeChip('connection', 'fa-solid fa-plug-circle-exclamation', 'Connection profile'),
            model: makeChip('model', 'fa-solid fa-microchip', 'Chat completion model'),
            preset: makeChip('preset', 'fa-solid fa-sliders', 'Chat completion preset'),
            persona: makeChip('persona', 'fa-solid fa-face-smile', 'Persona'),
            lorebooks: makeChip('lorebooks', 'fa-solid fa-book-atlas', 'Lorebooks'),
        };
        for (const c of Object.values(chips)) chipsWrap.append(c.btn);
        quick.append(who, chipsWrap);

        const menu = el('div', 'menu');
        menu.hidden = true;
        menu.setAttribute('role', 'menu');

        const leftHandle = el('div', 'resize-handle left');
        leftHandle.title = 'Drag to resize the open drawer';
        leftHandle.setAttribute('data-guide', 'layout-resize-left');
        leftHandle.hidden = true;
        const rightHandle = el('div', 'resize-handle right');
        rightHandle.title = 'Drag to resize the pinned drawer';
        rightHandle.setAttribute('data-guide', 'layout-resize-right');
        rightHandle.hidden = true;

        const scrollEnd = el('button', 'scroll-end');
        scrollEnd.type = 'button';
        scrollEnd.title = 'To the end';
        scrollEnd.setAttribute('aria-label', 'Scroll to the end of the chat');
        scrollEnd.setAttribute('data-guide', 'layout-scroll-end');
        scrollEnd.hidden = true;
        const down = el('i', 'fa-solid fa-arrow-down');
        down.setAttribute('aria-hidden', 'true');
        scrollEnd.append(down);

        root.append(fa, faSolid, style, rail, quick, menu, leftHandle, rightHandle, scrollEnd);
        document.body.appendChild(host);

        ui = {
            rail, railFind, quick, quickChar, quickChat, chips, rows, menu,
            leftHandle, rightHandle, scrollEnd,
        };
        built = true;
        wireUi();
    }

    function applyPieces(cfg) {
        const nextStrip = cfg?.strip !== false;
        const nextQuick = cfg?.quickBar !== false;
        showStrip = nextStrip;
        showQuick = nextQuick;
        document.body.classList.toggle(STRIP_CLASS, showStrip);
        document.body.classList.toggle(QUICK_CLASS, showQuick);
        if (ui) {
            ui.rail.hidden = !showStrip;
            ui.quick.hidden = !showQuick;
            ui.quick.classList.toggle('quick-standalone', showQuick && !showStrip);
            ui.leftHandle.classList.toggle('no-quick', !showQuick);
            ui.rightHandle.classList.toggle('no-quick', !showQuick);
        }
        if (!showQuick) closeMenu();
        if (!showStrip) {
            pendingKey = null;
            pendingUntil = 0;
            if (pinRetryTimer) { clearTimeout(pinRetryTimer); pinRetryTimer = null; }
            if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
            else if (pinnedKey) removePinnedClasses(null, pinnedKey);
            pinnedKey = null; pinnedEl = null;
            leftKey = null;
            clearDock();
            clearRight();
            updatePinButtons();
            if (optionsObs) { try { optionsObs.disconnect(); } catch { /* gone */ } optionsObs = null; }
            removeOptionGroups();
            if (ui) ui.scrollEnd.hidden = true;
        } else {
            watchOptions();
            syncFromDom();
            onChatScroll();
        }
        if (showQuick) refresh();
    }

    // ---- enable / disable ----
    function turnOff() {
        on = false;
        showStrip = true;
        showQuick = true;
        closeMenu();
        pendingKey = null;
        pendingUntil = 0;
        if (pinRetryTimer) { clearTimeout(pinRetryTimer); pinRetryTimer = null; }
        if (ctxTimer) { clearTimeout(ctxTimer); ctxTimer = null; }
        if (chatBindTimer) { clearTimeout(chatBindTimer); chatBindTimer = null; }
        if (host) {
            host.removeEventListener('mousedown', onHostPointer);
            host.removeEventListener('touchstart', onHostPointer);
            try { host.remove(); } catch { /* gone */ }
        }
        host = null; root = null; ui = null; built = false;
        for (const [type, fn, opts] of docListeners.splice(0)) {
            if (type === 'jq') {
                try { fn(document).off('change.stdeskLayout', 'select', onSelectChange); } catch { /* gone */ }
            } else {
                document.removeEventListener(type, fn, opts);
            }
        }
        for (const [type, fn, opts] of winListeners.splice(0)) window.removeEventListener(type, fn, opts);
        for (const s of stSubs.splice(0)) {
            try {
                if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
            } catch { /* gone */ }
        }
        stEventsAttached = false;
        if (optionsObs) { try { optionsObs.disconnect(); } catch { /* gone */ } optionsObs = null; }
        removeOptionGroups();
        if (chatEl) { chatEl.removeEventListener('scroll', onChatScroll); chatEl = null; }
        // Our pinned / dock state on SillyTavern's elements goes away.
        if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
        else if (pinnedKey) removePinnedClasses(null, pinnedKey);
        pinnedKey = null; pinnedEl = null;
        leftKey = null;
        document.body.classList.remove(BODY_CLASS, STRIP_CLASS, QUICK_CLASS);
        document.body.style.removeProperty('--stdesk-layout-dock');
        document.body.style.removeProperty('--stdesk-layout-right');
        personaModReset();
    }
    function personaModReset() {
        personasMod = null;
        personasLoading = null;
    }

    kit.parts.layout = {
        enable(cfg) {
            if (on) { applyPieces(cfg); return 'on'; }
            // Conflicts are checked before anything is added: the page stays
            // exactly as it is.
            const why = findConflict();
            if (why) return `not possible: ${why}`;
            on = true;
            try {
                dockWidth = readWidth(DOCK_KEY);
                rightWidth = readWidth(RIGHT_KEY);
                buildHost();
                document.body.classList.add(BODY_CLASS);
                applyPieces(cfg);
                // SillyTavern may have a drawer open already.
                const wc = window.SillyTavern?.getContext?.();
                if (wc) attachStEvents(wc);
                refresh();
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure(cfg) {
            if (!on) return 'off';
            applyPieces(cfg);
            return 'on';
        },
        disable() {
            turnOff();
        },
        // Used by page/plus.js Find to open a drawer while keeping the strip's
        // dock state in sync.
        openDrawer(drawerSelector) {
            if (!on || !showStrip) return false;
            const panel = PANELS.find(p => p.drawer === drawerSelector);
            if (!panel) return false;
            const drawer = drawerElOf(panel);
            if (!drawer) return false;
            if (drawer.classList.contains('openDrawer')) return true;
            openPanel(panel.key);
            return true;
        },
        hasConflict() {
            return Boolean(findConflict());
        },
    };
})();
