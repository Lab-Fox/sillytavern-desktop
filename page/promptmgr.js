// page/promptmgr.js — SillyTavern+ Prompt Manager Pro (Batch 17E).
// 17E.1 Overhauled searchable & grouped Prompt Selector popup (intercepts #completion_prompt_manager_footer_append_prompt)
// 17E.2 Ctrl+Click / Shift+Click / Left Checkboxes multi-select, Multi-Drag & Floating Bulk Action Bar
// 17E.3 Right-click Prompt Context Menu & Cross-Preset Migration dialog (zero preset switching, changes.js backup + Undo)
// 17E.4 Sticky Prompt Toolbar, instant body/macro filter, Quick-Jump anchors, Compact density & Virtual Collapsible Sections
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.promptmgr) return;

    const OPS = window.__stDesktopPromptOps;
    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'promptmgr';
    const BAR_PART = 'promptmgr-bar';
    const OWN_ATTR = 'data-stdesk-pm-own';

    const SECTION_COLORS = ['#e18a24', '#38bdf8', '#4ade80', '#a78bfa', '#f472b6', '#fb7185'];

    const BAR_CSS = `
        :host {
            display: block;
            width: 100%;
            max-width: 100%;
            position: sticky;
            top: 0;
            z-index: 12;
            margin: 6px 0;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 12.5px;
            line-height: 1.35;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .tb {
            width: 100%;
            max-width: 100%;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 7px 8px;
            border-radius: 8px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 32, 0.96)) 96%, #000);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
            backdrop-filter: blur(8px);
        }
        .tb-row {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
            min-width: 0;
            max-width: 100%;
        }
        .search-wrap {
            flex: 1 1 100%;
            width: 100%;
            min-width: 0;
            height: 27px;
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 0 6px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 70%, transparent);
            background: rgba(0, 0, 0, 0.3);
        }
        .search-wrap:focus-within { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .search-inp {
            flex: 1 1 auto;
            min-width: 0;
            border: 0;
            background: transparent;
            outline: none;
            font-size: 12.5px;
        }
        .search-inp::placeholder { opacity: 0.5; }
        .clear-x {
            width: 18px;
            height: 18px;
            border-radius: 4px;
            font-size: 13px;
            opacity: 0.65;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .clear-x:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }

        .tbtn {
            height: 26px;
            padding: 0 7px;
            border-radius: 5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            background: rgba(255, 255, 255, 0.05);
            font-size: 11.5px;
            font-weight: 600;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            opacity: 0.88;
        }
        .tbtn:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.1); }
        .tbtn.on {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 18%, transparent);
        }
        .tbtn.studio {
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 65%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 14%, transparent);
        }

        .pills {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
            flex: 1 1 auto;
        }
        .pill {
            padding: 2px 7px;
            border-radius: 999px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 55%, transparent);
            font-size: 11px;
            opacity: 0.78;
            white-space: nowrap;
        }
        .pill:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .pill.on {
            opacity: 1;
            font-weight: 700;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 20%, transparent);
        }
        .count {
            font-size: 11px;
            opacity: 0.68;
            font-variant-numeric: tabular-nums;
            margin-left: auto;
            white-space: nowrap;
        }

        .jump-row {
            display: flex;
            align-items: center;
            gap: 4px;
            overflow-x: auto;
            scrollbar-width: thin;
            padding-bottom: 1px;
        }
        .jump-lbl {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            opacity: 0.56;
            flex: 0 0 auto;
        }
        .jpill {
            flex: 0 0 auto;
            padding: 1px 7px;
            border-radius: 4px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 50%, transparent);
            background: rgba(255, 255, 255, 0.04);
            font-size: 11px;
            opacity: 0.82;
            white-space: nowrap;
        }
        .jpill:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #f59e0b); }
        .jpill.sec { border-left: 2px solid var(--jp-col, #e18a24); }
    `;

    const OVERLAY_CSS = `
        :host {
            all: initial;
            position: fixed;
            inset: 0;
            z-index: 5095;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13px;
            line-height: 1.38;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        /* Floating Bulk Action Bar */
        .bulk-bar {
            position: fixed;
            left: 50%;
            bottom: 18px;
            transform: translateX(-50%);
            max-width: calc(100vw - 32px);
            pointer-events: auto;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            padding: 8px 11px;
            border-radius: 10px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 70%, #fff 10%);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(20, 23, 30, 0.97)) 97%, #000);
            box-shadow: 0 12px 34px rgba(0, 0, 0, 0.62);
            backdrop-filter: blur(12px);
        }
        .bulk-cnt {
            font-weight: 700;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            padding-right: 4px;
            white-space: nowrap;
        }
        .bbtn {
            height: 27px;
            padding: 0 9px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: rgba(255, 255, 255, 0.06);
            font-size: 12px;
            font-weight: 600;
            white-space: nowrap;
        }
        .bbtn:hover:not(:disabled) { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.13); }
        .bbtn.primary {
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 22%, transparent);
        }
        .bbtn.danger { border-color: rgba(239, 68, 68, 0.55); color: #fca5a5; }
        .bbtn.danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.22); }
        .bbtn:disabled { opacity: 0.35; cursor: default; }
        .bsel {
            height: 27px;
            padding: 0 6px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: rgba(0, 0, 0, 0.42);
            font-size: 12px;
        }

        /* Toast Banner */
        .toast {
            position: fixed;
            right: 18px;
            bottom: 68px;
            max-width: min(460px, calc(100vw - 36px));
            pointer-events: auto;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 9px 12px;
            border-radius: 9px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 70%, transparent);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 32, 0.97)) 97%, #000);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.56);
            font-size: 12.5px;
        }
        .toast.warn { border-color: rgba(245, 158, 11, 0.7); color: #fde68a; }
        .toast-msg { flex: 1 1 auto; }

        /* Right-click Context Menu */
        .ctx-menu {
            position: fixed;
            min-width: 230px;
            max-width: 280px;
            pointer-events: auto;
            padding: 5px;
            border-radius: 9px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 85%, #fff 12%);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 97%, #000);
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .ctx-hdr {
            padding: 4px 8px 5px;
            font-size: 11px;
            font-weight: 700;
            opacity: 0.62;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            margin-bottom: 2px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ctx-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 9px;
            border-radius: 6px;
            text-align: left;
            font-size: 12.5px;
        }
        .ctx-item:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); color: #fff; }
        .ctx-item.accent { color: var(--SmartThemeQuoteColor, #f59e0b); font-weight: 600; }
        .ctx-item.danger { color: #fca5a5; }
        .ctx-item:disabled { opacity: 0.35; cursor: default; }
        .ctx-sep { height: 1px; background: rgba(255, 255, 255, 0.09); margin: 3px 4px; }

        /* Modal Backdrop & Dialog (Selector, Migrate, Inline Group Prompt) */
        .backdrop {
            position: fixed;
            inset: 0;
            pointer-events: auto;
            background: rgba(0, 0, 0, 0.54);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
        }
        .dialog {
            width: min(680px, 100%);
            max-height: min(86vh, 660px);
            display: flex;
            flex-direction: column;
            border-radius: 12px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 85%, #fff 12%);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 97%, #000);
            box-shadow: 0 20px 54px rgba(0, 0, 0, 0.72);
            overflow: hidden;
        }
        .dialog.narrow { width: min(560px, 100%); }
        .dialog.mini { width: min(400px, 100%); }
        .d-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 11px 14px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            font-weight: 700;
            font-size: 14.5px;
        }
        .d-close {
            width: 26px;
            height: 26px;
            border-radius: 6px;
            font-size: 16px;
            opacity: 0.75;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .d-close:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .d-sub {
            padding: 9px 14px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 7px;
        }
        .d-inp {
            width: 100%;
            height: 32px;
            padding: 0 10px;
            border-radius: 7px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 80%, transparent);
            background: rgba(0, 0, 0, 0.34);
            outline: none;
        }
        .d-inp:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .d-pills { display: flex; flex-wrap: wrap; gap: 5px; }
        .dpill {
            padding: 3px 9px;
            border-radius: 999px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            font-size: 11.5px;
            opacity: 0.8;
        }
        .dpill:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .dpill.on {
            opacity: 1;
            font-weight: 700;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 20%, transparent);
        }
        .d-body {
            flex: 1 1 auto;
            overflow-y: auto;
            padding: 10px 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .d-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 10px 14px;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
        }
        .d-foot-r { display: flex; gap: 8px; }

        /* Selector Group & Rows */
        .sel-grp {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .sel-grp-hdr {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            opacity: 0.65;
            padding: 2px 4px;
            display: flex;
            justify-content: space-between;
        }
        .sel-row {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            padding: 7px 9px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.03);
        }
        .sel-row:hover { border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 60%, transparent); background: rgba(255, 255, 255, 0.06); }
        .sel-info { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .sel-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .sel-name { font-weight: 700; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 310px; }
        .badge {
            padding: 1px 6px;
            border-radius: 999px;
            font-size: 10.5px;
            font-weight: 600;
            border: 1px solid rgba(255, 255, 255, 0.15);
            opacity: 0.85;
        }
        .badge.on { border-color: rgba(74, 222, 128, 0.55); color: #86efac; }
        .badge.off { border-color: rgba(148, 163, 184, 0.45); color: #cbd5e1; }
        .badge.un { border-color: rgba(245, 158, 11, 0.55); color: #fcd34d; }
        .badge.warn { border-color: rgba(249, 115, 22, 0.65); color: #fdba74; }
        .sel-prev {
            font-size: 11.5px;
            opacity: 0.64;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
        }
        .sel-acts { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }

        /* Migration Preset List & Controls */
        .mig-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            max-height: 200px;
            overflow-y: auto;
            border: 1px solid rgba(255, 255, 255, 0.09);
            border-radius: 8px;
            padding: 5px;
            background: rgba(0, 0, 0, 0.22);
        }
        .mig-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 9px;
            border-radius: 6px;
            border: 1px solid transparent;
            text-align: left;
        }
        .mig-item:hover { background: rgba(255, 255, 255, 0.08); }
        .mig-item.on {
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 20%, transparent);
        }
        .mig-grid {
            display: grid;
            grid-template-columns: 120px 1fr;
            gap: 8px 10px;
            align-items: center;
        }
        .mig-lbl { font-size: 12px; font-weight: 600; opacity: 0.78; }
        .mig-radios { display: flex; flex-wrap: wrap; gap: 10px; }
        .mig-radios label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
        .mig-radios input { accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .mig-sel {
            height: 30px;
            padding: 0 8px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: rgba(0, 0, 0, 0.38);
            width: 100%;
        }

        .empty { text-align: center; padding: 20px 10px; opacity: 0.62; }
    `;

    // ---- State ----
    let on = false;
    let readOnly = false;
    let pmPromise = null;
    let listObs = null;
    let bodyObs = null;
    let syncTimer = null;
    let lastPresetKey = '';
    let groupState = { compact: false, showCheckboxes: false, sections: [] };
    let autoCollapsed = new Set();

    let barHost = null;
    let barRoot = null;
    let barUi = null;

    let ovHost = null;
    let ovRoot = null;
    let ovUi = null;

    let filterQuery = '';
    let filterMode = 'all'; // 'all'|'enabled'|'disabled'|'macros'|'depth'|'heavy'
    const selectedIds = new Set();
    let lastClickedId = null;

    let selectorOpen = false;
    let selectorQuery = '';
    let selectorFilter = 'all';
    let ctxOpen = false;
    let migrateOpen = false;
    let migrateSourceIds = [];
    let migrateTargetName = '';
    let migrateSearch = '';
    let migrateMode = 'copy';
    let migratePos = 'end';
    let migrateAfterId = '';
    let migrateConflict = 'rename';
    let lastMigrationUndo = null; // { targetName, backupId, rel, movedIds, movedPrompts, movedOrder }
    let groupDialogIds = null;

    let draggingId = null;
    let dragSelectedSnapshot = [];
    let dragOrderSnapshot = [];
    let sortableBoundList = null;
    const winListeners = [];
    let stEventOffs = [];

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    async function getPM() {
        if (!pmPromise) {
            pmPromise = import('/scripts/openai.js').then(m => m?.promptManager || null).catch(() => { pmPromise = null; return null; });
        }
        return pmPromise;
    }

    async function callStore(op, ...args) {
        const api = window.__stDesktopPlus?.promptmgr;
        if (typeof api !== 'function') return null;
        try { return await api(op, ...args); } catch { return null; }
    }

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function activePresetName() {
        try {
            const ctx = getCtx();
            const pm = ctx?.getPresetManager?.('openai');
            return String(pm?.getSelectedPresetName?.() || '').trim() || 'Default';
        } catch { return 'Default'; }
    }

    function readBody(prompt) {
        if (!prompt) return '';
        const direct = typeof prompt.content === 'string' ? prompt.content : '';
        if (direct) return direct;
        try {
            if (typeof window.NemoColdPrompts?.readBody === 'function') {
                const v = window.NemoColdPrompts.readBody(prompt);
                // NemoColdPrompts.readBody can return a Promise; never stringify a Promise!
                if (typeof v === 'string') return v;
            }
        } catch { /* ignore */ }
        return '';
    }

    function getListEl() {
        return document.querySelector('#completion_prompt_manager_list');
    }

    function hasNemoAccordions(listEl) {
        if (!listEl) return false;
        return Boolean(listEl.querySelector('.nemo-engine-section, details.nemo-section, .nemo-section-header'));
    }

    async function refreshPMRender(pm) {
        if (!pm) return;
        try { await pm.saveServiceSettings(); } catch { /* ignore */ }
        try {
            if (typeof window.NemoPromptRendering?.refresh === 'function') {
                await window.NemoPromptRendering.refresh();
            } else {
                pm.render(false);
            }
        } catch {
            try { pm.render(false); } catch { /* ignore */ }
        }
        scheduleSync(120);
    }

    async function loadPresetGroups(force = false) {
        const key = activePresetName();
        if (!force && key === lastPresetKey) return;
        lastPresetKey = key;
        const res = await callStore('loadGroups', key);
        if (res && res.state) groupState = res.state;
        else groupState = { compact: false, showCheckboxes: false, sections: [] };
    }

    async function persistPresetGroups() {
        const key = activePresetName();
        lastPresetKey = key;
        await callStore('saveGroups', key, groupState);
    }

    // ---- Toast ----
    let toastTimer = null;
    function showToast(msg, { warn = false, undo = false, ms = 7000 } = {}) {
        if (!ovUi) return;
        clearTimeout(toastTimer);
        ovUi.toast.hidden = false;
        ovUi.toast.className = 'toast' + (warn ? ' warn' : '');
        ovUi.toastMsg.textContent = msg;
        ovUi.toastUndo.hidden = !undo;
        if (ms > 0) {
            toastTimer = setTimeout(() => { if (ovUi) ovUi.toast.hidden = true; }, ms);
        }
    }

    // ---- Prompt Data Snapshot ----
    async function getPromptData() {
        const pm = await getPM();
        if (!pm || !pm.serviceSettings) return null;
        const prompts = Array.isArray(pm.serviceSettings.prompts) ? pm.serviceSettings.prompts : [];
        const order = pm.activeCharacter ? pm.getPromptOrderForCharacter(pm.activeCharacter) : [];
        const byId = new Map(prompts.filter(Boolean).map(p => [p.identifier, p]));
        const orderMap = new Map(order.filter(Boolean).map(o => [o.identifier, o]));
        const tokens = pm.tokenHandler?.getCounts?.() || {};
        return { pm, prompts, order, byId, orderMap, tokens };
    }

    // ---- Selection & Bulk Bar ----
    function syncSelectionDom() {
        const list = getListEl();
        if (list) {
            list.classList.toggle('stdesk-pm-has-sel', selectedIds.size > 0);
            list.classList.toggle('stdesk-pm-show-chk', !!groupState.showCheckboxes);
            list.classList.toggle('stdesk-pm-compact', !!groupState.compact);
            for (const li of list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')) {
                const id = li.dataset.pmIdentifier;
                const sel = selectedIds.has(id);
                li.classList.toggle('stdesk-pm-selected', sel);
                const chk = li.querySelector(`.stdesk-pm-chk[${OWN_ATTR}]`);
                if (chk) chk.checked = sel;
            }
        }
        if (ovUi) {
            const listVisible = Boolean(list && list.isConnected && list.offsetParent !== null);
            ovUi.bulkBar.hidden = selectedIds.size === 0 || !listVisible;
            ovUi.bulkCnt.textContent = `${selectedIds.size} selected`;
            ovUi.bulkMigrate.disabled = readOnly;
        }
    }

    function clearSelection() {
        selectedIds.clear();
        lastClickedId = null;
        syncSelectionDom();
    }

    function toggleSelectId(id, { shift = false } = {}) {
        const list = getListEl();
        if (shift && lastClickedId && list) {
            const visibleIds = [...list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')]
                .filter(li => !li.classList.contains('stdesk-pm-filter-hide') && !li.classList.contains('stdesk-pm-sec-hide'))
                .map(li => li.dataset.pmIdentifier);
            const a = visibleIds.indexOf(lastClickedId);
            const b = visibleIds.indexOf(id);
            if (a >= 0 && b >= 0) {
                const [lo, hi] = a <= b ? [a, b] : [b, a];
                for (let i = lo; i <= hi; i++) selectedIds.add(visibleIds[i]);
                lastClickedId = id;
                syncSelectionDom();
                return;
            }
        }
        if (selectedIds.has(id)) selectedIds.delete(id);
        else selectedIds.add(id);
        lastClickedId = id;
        syncSelectionDom();
    }

    function selectAllVisible() {
        const list = getListEl();
        if (!list) return;
        for (const li of list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')) {
            if (li.classList.contains('stdesk-pm-filter-hide') || li.classList.contains('stdesk-pm-sec-hide')) continue;
            selectedIds.add(li.dataset.pmIdentifier);
        }
        syncSelectionDom();
    }

    // ---- Bulk Operations ----
    async function bulkSetEnabled(ids, mode) {
        const data = await getPromptData();
        if (!data || !ids.length) return;
        const { pm, orderMap, tokens } = data;
        let changed = 0;
        for (const id of ids) {
            const entry = orderMap.get(id);
            const p = data.byId.get(id);
            if (!entry || !p || !pm.isPromptToggleAllowed?.(p)) continue;
            const next = mode === 'invert' ? !entry.enabled : mode === 'enable';
            if (entry.enabled !== next) {
                entry.enabled = next;
                if (tokens) tokens[id] = null;
                changed++;
            }
        }
        if (changed) {
            await refreshPMRender(pm);
            showToast(`${mode === 'enable' ? 'Enabled' : mode === 'disable' ? 'Disabled' : 'Inverted'} ${changed} prompt${changed === 1 ? '' : 's'}.`);
        }
    }

    async function bulkMoveTo(ids, landmark) {
        const data = await getPromptData();
        if (!data || !ids.length || !OPS) return;
        const { pm, order } = data;
        const nextOrder = OPS.movePromptsToLandmark(order, ids, landmark);
        pm.removePromptOrderForCharacter(pm.activeCharacter);
        pm.addPromptOrderForCharacter(pm.activeCharacter, nextOrder);
        await refreshPMRender(pm);
        showToast(`Moved ${ids.length} prompt${ids.length === 1 ? '' : 's'}.`);
    }

    async function bulkDetach(ids) {
        const data = await getPromptData();
        if (!data || !ids.length) return;
        const { pm, byId } = data;
        let detached = 0;
        const protectedNames = [];
        for (const id of ids) {
            const p = byId.get(id);
            if (!p) continue;
            if (!pm.isPromptDeletionAllowed(p)) {
                protectedNames.push(p.name || id);
                continue;
            }
            pm.detachPrompt(p, pm.activeCharacter);
            selectedIds.delete(id);
            detached++;
        }
        if (detached) await refreshPMRender(pm);
        const note = protectedNames.length ? ` (kept system: ${protectedNames.slice(0, 3).join(', ')})` : '';
        showToast(`Detached ${detached} prompt${detached === 1 ? '' : 's'}${note}.`, { warn: !detached });
        syncSelectionDom();
    }

    async function bulkDelete(ids) {
        const data = await getPromptData();
        if (!data || !ids.length) return;
        const { pm, byId } = data;
        const deletable = ids.map(id => byId.get(id)).filter(p => p && pm.isPromptDeletionAllowed(p));
        const protectedCount = ids.length - deletable.length;
        if (!deletable.length) {
            showToast('Built-in system/marker prompts cannot be deleted.', { warn: true });
            return;
        }
        const ok = window.confirm(`Delete ${deletable.length} prompt${deletable.length === 1 ? '' : 's'} from this preset?${protectedCount ? `\n(${protectedCount} system prompt${protectedCount === 1 ? '' : 's'} will be kept.)` : ''}`);
        if (!ok) return;
        for (const p of deletable) {
            pm.detachPrompt(p, pm.activeCharacter);
            const idx = pm.getPromptIndexById(p.identifier);
            if (idx >= 0) pm.serviceSettings.prompts.splice(Number(idx), 1);
            selectedIds.delete(p.identifier);
        }
        await refreshPMRender(pm);
        showToast(`Deleted ${deletable.length} prompt${deletable.length === 1 ? '' : 's'}.`);
        syncSelectionDom();
    }

    async function duplicatePrompt(id) {
        const data = await getPromptData();
        if (!data) return;
        const { pm, byId, order } = data;
        const src = byId.get(id);
        if (!src) return;
        const newId = pm.getUuidv4();
        const copy = JSON.parse(JSON.stringify(src));
        copy.identifier = newId;
        copy.name = `${String(src.name || 'Prompt').trim()} (copy)`;
        copy.system_prompt = false;
        copy.marker = false;
        pm.serviceSettings.prompts.push(copy);
        const curIdx = order.findIndex(o => o.identifier === id);
        if (curIdx >= 0) order.splice(curIdx + 1, 0, { identifier: newId, enabled: false });
        else order.unshift({ identifier: newId, enabled: false });
        await refreshPMRender(pm);
        showToast(`Duplicated "${src.name}".`);
        return newId;
    }

    async function editPromptById(id) {
        const data = await getPromptData();
        if (!data) return;
        const { pm, byId } = data;
        const p = byId.get(id);
        if (!p || !pm.isPromptEditAllowed?.(p)) return;
        pm.clearEditForm?.();
        pm.clearInspectForm?.();
        pm.loadPromptIntoEditForm(p);
        pm.showPopup('edit');
    }

    function jumpToPromptRow(id) {
        const list = getListEl();
        if (!list) return false;
        const li = list.querySelector(`li.completion_prompt_manager_prompt[data-pm-identifier="${CSS.escape(id)}"]`);
        if (!li) return false;
        // If hidden by a collapsed section, expand that section first!
        if (li.classList.contains('stdesk-pm-sec-hide')) {
            let changed = false;
            for (const s of groupState.sections) {
                if (s.promptIds.includes(id) && s.collapsed) { s.collapsed = false; changed = true; }
            }
            for (const k of [...autoCollapsed]) autoCollapsed.delete(k);
            if (changed) persistPresetGroups();
            syncListDom();
        }
        li.scrollIntoView({ behavior: 'smooth', block: 'center' });
        li.classList.remove('stdesk-pm-flash');
        void li.offsetWidth;
        li.classList.add('stdesk-pm-flash');
        return true;
    }

    // ---- Virtual Collapsible Sections (17E.4) ----
    function openGroupDialog(ids) {
        groupDialogIds = Array.isArray(ids) ? [...ids] : [];
        if (!ovUi) return;
        ovUi.grpTitle.textContent = groupDialogIds.length
            ? `Group ${groupDialogIds.length} prompt${groupDialogIds.length === 1 ? '' : 's'} into section`
            : 'Create virtual section';
        ovUi.grpInp.value = '';
        ovUi.grpBackdrop.hidden = false;
        requestAnimationFrame(() => ovUi.grpInp.focus());
    }

    async function commitGroupDialog() {
        if (!ovUi) return;
        const name = ovUi.grpInp.value.trim();
        if (!name) return;
        const ids = groupDialogIds && groupDialogIds.length ? groupDialogIds : [...selectedIds];
        if (!ids.length) {
            showToast('Select at least one prompt first (Ctrl+Click or checkboxes).', { warn: true });
            ovUi.grpBackdrop.hidden = true;
            return;
        }
        // Remove these promptIds from any earlier manual section so each prompt belongs to at most one section
        const idSet = new Set(ids);
        for (const s of groupState.sections) s.promptIds = s.promptIds.filter(x => !idSet.has(x));
        groupState.sections = groupState.sections.filter(s => s.promptIds.length > 0);
        const color = SECTION_COLORS[groupState.sections.length % SECTION_COLORS.length];
        groupState.sections.push({
            id: `sec-${Date.now().toString(36)}`,
            name: name.slice(0, 56),
            color,
            collapsed: false,
            promptIds: ids,
        });
        ovUi.grpBackdrop.hidden = true;
        groupDialogIds = null;
        await persistPresetGroups();
        await syncListDom();
        showToast(`Grouped ${ids.length} prompt${ids.length === 1 ? '' : 's'} into "${name}".`);
    }

    function allActiveSections(prompts, order, listEl) {
        const manualIds = new Set();
        const out = [];
        for (const s of groupState.sections || []) {
            const validIds = s.promptIds.filter(id => order.some(o => o.identifier === id));
            if (!validIds.length) continue;
            validIds.forEach(id => manualIds.add(id));
            out.push({ ...s, promptIds: validIds, auto: false });
        }
        if (OPS && !hasNemoAccordions(listEl)) {
            const autoSecs = OPS.detectAutoSections(prompts, order);
            for (const a of autoSecs) {
                const filtered = a.promptIds.filter(id => !manualIds.has(id));
                if (filtered.length >= 2) {
                    out.push({ ...a, promptIds: filtered, collapsed: autoCollapsed.has(a.id) });
                }
            }
        }
        return out;
    }

    function collapseExpandAllSections(collapse) {
        let changed = false;
        for (const s of groupState.sections) {
            if (s.collapsed !== collapse) { s.collapsed = collapse; changed = true; }
        }
        if (collapse) {
            getPromptData().then(d => {
                if (!d) return;
                const list = getListEl();
                if (!hasNemoAccordions(list) && OPS) {
                    for (const a of OPS.detectAutoSections(d.prompts, d.order)) autoCollapsed.add(a.id);
                }
                if (changed) persistPresetGroups();
                syncListDom();
            });
        } else {
            autoCollapsed.clear();
            if (changed) persistPresetGroups();
            syncListDom();
        }
    }

    // ---- Sync Light DOM: Checkboxes, Filters, Virtual Section Headers, Jump Pills ----
    function scheduleSync(delay = 60) {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => { if (on) syncListDom(); }, delay);
    }

    async function syncListDom() {
        if (!on) return;
        const list = getListEl();
        if (!list) return;
        list.setAttribute('data-stdesk-no-wheel', '1');
        ensureBarHost(list);
        bindListEvents(list);
        await loadPresetGroups();

        const data = await getPromptData();
        if (!data) return;
        const { pm, prompts, order, byId, orderMap, tokens } = data;

        // Disconnect observer while we touch our own injected DOM elements
        if (listObs) listObs.disconnect();
        try {
            // 1. Remove stale section headers before re-rendering them cleanly
            for (const hdr of list.querySelectorAll(`li.stdesk-pm-section-hdr[${OWN_ATTR}]`)) hdr.remove();

            const rows = [...list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')];
            const rowById = new Map(rows.map(li => [li.dataset.pmIdentifier, li]));

            // 2. Inject left checkboxes & filter visibility
            const q = filterQuery.trim().toLowerCase();
            let visibleCount = 0;
            for (const li of rows) {
                const id = li.dataset.pmIdentifier;
                let chk = li.querySelector(`.stdesk-pm-chk[${OWN_ATTR}]`);
                if (!chk) {
                    chk = document.createElement('input');
                    chk.type = 'checkbox';
                    chk.className = 'stdesk-pm-chk';
                    chk.setAttribute(OWN_ATTR, '1');
                    chk.setAttribute('data-guide', 'ui-plus-pm-bulk');
                    chk.title = 'Select prompt (Ctrl+Click or Shift+Click)';
                    chk.addEventListener('click', e => {
                        e.stopPropagation();
                        toggleSelectId(id, { shift: e.shiftKey });
                    });
                    const nameSlot = li.querySelector('.completion_prompt_manager_prompt_name');
                    if (nameSlot) nameSlot.prepend(chk);
                    else li.prepend(chk);
                }
                const p = byId.get(id);
                const oe = orderMap.get(id);
                const tok = Number(tokens[id]) || 0;
                const body = p ? readBody(p) : '';
                let pass = true;
                if (q) {
                    const hay = `${p?.name || ''}\n${body}`.toLowerCase();
                    pass = hay.includes(q);
                }
                if (pass && filterMode === 'enabled') pass = Boolean(oe?.enabled);
                else if (pass && filterMode === 'disabled') pass = !oe?.enabled;
                else if (pass && filterMode === 'macros') pass = OPS ? OPS.hasMacros(body) : false;
                else if (pass && filterMode === 'depth') pass = Number(p?.injection_position) === 1;
                else if (pass && filterMode === 'heavy') pass = tok > 500;

                li.classList.toggle('stdesk-pm-filter-hide', !pass);
                li.classList.remove('stdesk-pm-sec-hide');
                if (pass) visibleCount++;
            }

            // 3. Render virtual collapsible section headers (auto-unfold while text-searching or filtering)
            const filtering = Boolean(q || filterMode !== 'all');
            const sections = allActiveSections(prompts, order, list);
            for (const sec of sections) {
                const members = sec.promptIds.map(id => rowById.get(id)).filter(Boolean);
                if (!members.length) continue;
                if (filtering && !members.some(mLi => !mLi.classList.contains('stdesk-pm-filter-hide'))) continue;
                const firstRow = members[0];
                const enabledCnt = sec.promptIds.filter(id => orderMap.get(id)?.enabled).length;
                const secTokens = sec.promptIds.reduce((sum, id) => sum + (orderMap.get(id)?.enabled ? (Number(tokens[id]) || 0) : 0), 0);

                const hdr = document.createElement('li');
                hdr.className = 'stdesk-pm-section-hdr' + (sec.collapsed && !filtering ? ' collapsed' : '');
                hdr.setAttribute(OWN_ATTR, '1');
                hdr.setAttribute('data-guide', 'ui-plus-pm-section');
                hdr.style.setProperty('--stdesk-sec-color', sec.color || '#e18a24');

                const chev = el('span', 'sec-chev', '▾');
                const title = el('span', 'sec-name', sec.name);
                const meta = el('span', 'sec-meta', `${enabledCnt}/${sec.promptIds.length} · ${secTokens}t`);
                const togBtn = el('button', 'sec-btn', enabledCnt === sec.promptIds.length ? 'Disable all' : 'Enable all');
                togBtn.type = 'button';
                togBtn.setAttribute('data-guide', 'ui-plus-pm-section');
                togBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    bulkSetEnabled(sec.promptIds, enabledCnt === sec.promptIds.length ? 'disable' : 'enable');
                });
                hdr.append(chev, title, meta, togBtn);

                if (!sec.auto) {
                    const unBtn = el('button', 'sec-btn', '×');
                    unBtn.type = 'button';
                    unBtn.title = 'Ungroup section (keeps prompts untouched)';
                    unBtn.setAttribute('data-guide', 'ui-plus-pm-section');
                    unBtn.addEventListener('click', async e => {
                        e.stopPropagation();
                        groupState.sections = groupState.sections.filter(x => x.id !== sec.id);
                        await persistPresetGroups();
                        await syncListDom();
                    });
                    hdr.append(unBtn);
                }

                hdr.addEventListener('click', async () => {
                    if (sec.auto) {
                        if (autoCollapsed.has(sec.id)) autoCollapsed.delete(sec.id);
                        else autoCollapsed.add(sec.id);
                    } else {
                        const target = groupState.sections.find(x => x.id === sec.id);
                        if (target) target.collapsed = !target.collapsed;
                        await persistPresetGroups();
                    }
                    await syncListDom();
                });

                firstRow.before(hdr);

                if (sec.collapsed && !filtering) {
                    for (const mLi of members) mLi.classList.add('stdesk-pm-sec-hide');
                }
            }

            // 4. Sync toolbar counts, toggle states, and Quick-Jump anchor pills
            if (barUi) {
                barUi.count.textContent = `${visibleCount} / ${rows.length}`;
                barUi.chkBtn.classList.toggle('on', !!groupState.showCheckboxes);
                barUi.compactBtn.classList.toggle('on', !!groupState.compact);
                if (barUi.foldBtn) {
                    const allFolded = sections.length > 0 && sections.every(s => s.collapsed);
                    barUi.foldBtn.textContent = allFolded ? 'Expand all' : 'Fold all';
                }
                for (const pBtn of barUi.filterBtns) pBtn.classList.toggle('on', pBtn.dataset.mode === filterMode);

                barUi.jumpRow.replaceChildren(el('span', 'jump-lbl', 'Jump:'));
                const addJump = (label, onClick, secColor = '') => {
                    const b = el('button', 'jpill' + (secColor ? ' sec' : ''), label);
                    b.type = 'button';
                    b.setAttribute('data-guide', 'ui-plus-pm-toolbar');
                    if (secColor) b.style.setProperty('--jp-col', secColor);
                    b.addEventListener('click', onClick);
                    barUi.jumpRow.append(b);
                };
                addJump('Top', () => { if (rows[0]) rows[0].scrollIntoView({ behavior: 'smooth', block: 'start' }); });
                for (const [id, lbl] of [['main', 'Main'], ['worldInfoBefore', 'World Info'], ['chatHistory', 'Chat History'], ['jailbreak', 'Post-History']]) {
                    if (rowById.has(id)) addJump(lbl, () => jumpToPromptRow(id));
                }
                for (const sec of sections) {
                    addJump(sec.name, () => jumpToPromptRow(sec.promptIds[0]), sec.color);
                }
                addJump('Bottom', () => { const last = rows[rows.length - 1]; if (last) last.scrollIntoView({ behavior: 'smooth', block: 'end' }); });
            }

            // Prune selection of any detached ids
            for (const id of [...selectedIds]) {
                if (!rowById.has(id)) selectedIds.delete(id);
            }
            syncSelectionDom();
        } finally {
            if (listObs && list.isConnected) {
                listObs.observe(list, { childList: true });
            }
        }
    }

    // ---- List Click / ContextMenu / Multi-Drag Bindings ----
    let boundListOff = null;
    let cachedPmRef = null;
    let sortDidUpdate = false;
    function unbindListEvents() {
        if (boundListOff) { try { boundListOff(); } catch { /* ignore */ } boundListOff = null; }
        sortableBoundList = null;
    }
    function bindListEvents(list) {
        if (sortableBoundList === list) return;
        unbindListEvents();
        sortableBoundList = list;
        getPromptData().then(d => { if (d?.pm) cachedPmRef = d.pm; }).catch(() => {});

        // Ctrl+Click & Shift+Click multi-select on prompt rows
        const onListClick = e => {
            if (!on) return;
            const li = e.target?.closest?.('li.completion_prompt_manager_prompt[data-pm-identifier]');
            if (!li) return;
            if (e.target.closest('.stdesk-pm-chk')) return;
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                toggleSelectId(li.dataset.pmIdentifier, { shift: e.shiftKey });
            }
        };
        list.addEventListener('click', onListClick, true);

        // Right-click Prompt Context Menu (17E.3)
        const onListCtx = e => {
            if (!on) return;
            if (document.documentElement.classList.contains('stdesk-guide-ask')) return;
            const li = e.target?.closest?.('li.completion_prompt_manager_prompt[data-pm-identifier]');
            if (!li) return;
            e.preventDefault();
            e.stopPropagation();
            const id = li.dataset.pmIdentifier;
            openContextMenu(id, e.clientX, e.clientY);
        };
        list.addEventListener('contextmenu', onListCtx, true);
        boundListOff = () => {
            list.removeEventListener('click', onListClick, true);
            list.removeEventListener('contextmenu', onListCtx, true);
        };

        // Multi-Drag via jQuery UI Sortable events (17E.2)
        const $ = window.jQuery || window.$;
        if (typeof $ === 'function') {
            $(list).off('.stdeskpm');
            $(list).on('sortstart.stdeskpm', (_ev, ui) => {
                sortDidUpdate = false;
                if (!on) return;
                const itemEl = ui?.item?.[0];
                const id = itemEl?.dataset?.pmIdentifier;
                if (!id || selectedIds.size < 2 || !selectedIds.has(id)) {
                    draggingId = null;
                    dragSelectedSnapshot = [];
                    return;
                }
                draggingId = id;
                dragSelectedSnapshot = [...selectedIds];
                if (cachedPmRef?.activeCharacter) {
                    try {
                        dragOrderSnapshot = cachedPmRef.getPromptOrderForCharacter(cachedPmRef.activeCharacter).map(x => ({ ...x }));
                    } catch { dragOrderSnapshot = []; }
                } else {
                    getPromptData().then(d => {
                        if (d?.pm) cachedPmRef = d.pm;
                        dragOrderSnapshot = d ? d.order.map(x => ({ ...x })) : [];
                    });
                }
                for (const li of list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')) {
                    if (li !== itemEl && selectedIds.has(li.dataset.pmIdentifier)) {
                        li.classList.add('stdesk-pm-drag-mate');
                    }
                }
                const badge = el('span', 'stdesk-pm-drag-badge', `Moving ${selectedIds.size} prompts`);
                badge.setAttribute(OWN_ATTR, '1');
                itemEl.append(badge);
            });
            $(list).on('sortupdate.stdeskpm', () => { sortDidUpdate = true; });

            $(list).on('sortstop.stdeskpm', async () => {
                for (const b of list.querySelectorAll(`.stdesk-pm-drag-badge[${OWN_ATTR}]`)) b.remove();
                for (const li of list.querySelectorAll('.stdesk-pm-drag-mate')) li.classList.remove('stdesk-pm-drag-mate');
                const didUpdate = sortDidUpdate;
                sortDidUpdate = false;
                if (!didUpdate || !draggingId || dragSelectedSnapshot.length < 2 || !OPS) {
                    draggingId = null;
                    dragSelectedSnapshot = [];
                    dragOrderSnapshot = [];
                    return;
                }
                const movedId = draggingId;
                const selSnap = dragSelectedSnapshot.slice();
                const orderSnap = dragOrderSnapshot.slice();
                draggingId = null;
                dragSelectedSnapshot = [];
                dragOrderSnapshot = [];

                const domOrderIds = [...list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')]
                    .map(li => li.dataset.pmIdentifier);
                const data = await getPromptData();
                if (!data) return;
                const baseOrder = orderSnap.length ? orderSnap : data.order;
                const merged = OPS.reorderMultiMove(baseOrder, selSnap, domOrderIds, movedId);
                data.pm.removePromptOrderForCharacter(data.pm.activeCharacter);
                data.pm.addPromptOrderForCharacter(data.pm.activeCharacter, merged);
                await refreshPMRender(data.pm);
                showToast(`Moved ${selSnap.length} selected prompts together.`);
            });
        }
    }

    // ---- Build Sticky Toolbar Host ----
    function ensureBarHost(listEl) {
        if (!listEl || !listEl.parentNode) return;
        if (!barHost) {
            barHost = document.createElement('div');
            barHost.setAttribute(HOST_ATTR, BAR_PART);
            barHost.setAttribute('data-stdesk-no-wheel', '1');
            barRoot = kit.shadow ? kit.shadow(barHost) : barHost.attachShadow({ mode: 'open' });
            const st = el('style');
            st.textContent = BAR_CSS;

            const tb = el('div', 'tb');
            const row1 = el('div', 'tb-row');
            const searchWrap = el('div', 'search-wrap');
            const searchInp = el('input', 'search-inp');
            searchInp.type = 'text';
            searchInp.placeholder = 'Filter prompts, body, or {{macros}}…';
            searchInp.setAttribute('aria-label', 'Filter prompts');
            searchInp.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            const clearX = el('button', 'clear-x', '×');
            clearX.type = 'button';
            clearX.title = 'Clear filter';
            clearX.hidden = true;
            clearX.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            searchInp.addEventListener('input', () => {
                filterQuery = searchInp.value;
                clearX.hidden = !filterQuery;
                scheduleSync(60);
            });
            clearX.addEventListener('click', () => {
                searchInp.value = '';
                filterQuery = '';
                clearX.hidden = true;
                syncListDom();
            });
            searchWrap.append(searchInp, clearX);

            const chkBtn = el('button', 'tbtn', '☑ Select');
            chkBtn.type = 'button';
            chkBtn.title = 'Always show multi-select checkboxes';
            chkBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            chkBtn.addEventListener('click', async () => {
                groupState.showCheckboxes = !groupState.showCheckboxes;
                await persistPresetGroups();
                syncSelectionDom();
                barUi.chkBtn.classList.toggle('on', !!groupState.showCheckboxes);
            });

            const compactBtn = el('button', 'tbtn', 'Compact');
            compactBtn.type = 'button';
            compactBtn.title = 'Toggle compact prompt density';
            compactBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            compactBtn.addEventListener('click', async () => {
                groupState.compact = !groupState.compact;
                await persistPresetGroups();
                syncSelectionDom();
                barUi.compactBtn.classList.toggle('on', !!groupState.compact);
            });

            const foldBtn = el('button', 'tbtn', 'Fold all');
            foldBtn.type = 'button';
            foldBtn.title = 'Collapse or expand all virtual sections';
            foldBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            foldBtn.addEventListener('click', () => {
                const wantFold = foldBtn.textContent !== 'Expand all';
                foldBtn.textContent = wantFold ? 'Expand all' : 'Fold all';
                collapseExpandAllSections(wantFold);
            });

            const addSecBtn = el('button', 'tbtn', '+ Section');
            addSecBtn.type = 'button';
            addSecBtn.title = 'Group selected prompts into a collapsible virtual section';
            addSecBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            addSecBtn.addEventListener('click', () => openGroupDialog([...selectedIds]));

            const studioBtn = el('button', 'tbtn studio', 'Prompt Studio');
            studioBtn.type = 'button';
            studioBtn.title = 'Open Advanced Prompt Studio (Visual Node Graph)';
            studioBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            studioBtn.addEventListener('click', () => {
                if (typeof kit.parts.nodestudio?.open === 'function') kit.parts.nodestudio.open();
                else openSelector();
            });

            row1.append(searchWrap);
            const rowActs = el('div', 'tb-row');
            rowActs.append(chkBtn, compactBtn, foldBtn, addSecBtn, studioBtn);

            const row2 = el('div', 'tb-row');
            const pills = el('div', 'pills');
            const filterBtns = [];
            for (const [mode, lbl] of [['all', 'All'], ['enabled', 'Enabled'], ['disabled', 'Disabled'], ['macros', 'Macros'], ['depth', '@Depth'], ['heavy', '>500t']]) {
                const b = el('button', 'pill' + (mode === 'all' ? ' on' : ''), lbl);
                b.type = 'button';
                b.dataset.mode = mode;
                b.setAttribute('data-guide', 'ui-plus-pm-toolbar');
                b.addEventListener('click', () => { filterMode = mode; syncListDom(); });
                filterBtns.push(b);
                pills.append(b);
            }
            const count = el('span', 'count', '0 / 0');
            row2.append(pills, count);

            const jumpRow = el('div', 'jump-row');
            tb.append(row1, rowActs, row2, jumpRow);
            barRoot.append(st, tb);
            barUi = { searchInp, clearX, chkBtn, compactBtn, foldBtn, addSecBtn, studioBtn, filterBtns, count, jumpRow };
        }
        if (barHost.parentNode !== listEl.parentNode || barHost.nextSibling !== listEl) {
            listEl.parentNode.insertBefore(barHost, listEl);
        }
    }

    // ---- 17E.1 Overhauled Prompt Selector Popup ----
    async function openSelector() {
        if (!on || !ovUi) return false;
        closeContextMenu();
        selectorOpen = true;
        selectorQuery = '';
        selectorFilter = 'all';
        ovUi.selInp.value = '';
        ovUi.selBackdrop.hidden = false;
        await renderSelectorList();
        requestAnimationFrame(() => ovUi.selInp.focus());
        return true;
    }

    function closeSelector() {
        selectorOpen = false;
        if (ovUi) ovUi.selBackdrop.hidden = true;
    }

    async function renderSelectorList() {
        if (!ovUi) return;
        for (const b of ovUi.selPills) b.classList.toggle('on', b.dataset.f === selectorFilter);
        const data = await getPromptData();
        if (!data) {
            ovUi.selBody.replaceChildren(el('div', 'empty', 'Open a Chat Completion preset to browse prompts.'));
            return;
        }
        const { pm, prompts, orderMap, tokens } = data;
        const q = selectorQuery.trim().toLowerCase();

        const groups = new Map();
        const ORDER_GROUPS = ['System / Markers', '[Bracketed]', '<XML Tags>', 'In-Chat @Depth', 'Custom Prompts'];
        for (const g of ORDER_GROUPS) groups.set(g, []);

        let matchedTotal = 0;
        for (const p of prompts) {
            if (!p || !p.identifier) continue;
            const oe = orderMap.get(p.identifier);
            const attached = Boolean(oe);
            const enabled = Boolean(oe?.enabled);
            if (selectorFilter === 'unattached' && attached) continue;
            if (selectorFilter === 'attached' && !attached) continue;
            if (selectorFilter === 'enabled' && !enabled) continue;
            if (selectorFilter === 'disabled' && !(attached && !enabled)) continue;
            if (selectorFilter === 'system' && !(p.marker || p.system_prompt)) continue;

            const body = readBody(p);
            if (q && !`${p.name || ''}\n${body}`.toLowerCase().includes(q)) continue;

            const cat = OPS ? OPS.classifyPromptCategory(p) : 'Custom Prompts';
            if (!groups.has(cat)) groups.set(cat, []);
            groups.get(cat).push({ p, attached, enabled, body, tok: Number(tokens[p.identifier]) || 0 });
            matchedTotal++;
        }

        ovUi.selBody.replaceChildren();
        ovUi.selMeta.textContent = `${matchedTotal} of ${prompts.length} prompts`;
        if (!matchedTotal) {
            ovUi.selBody.append(el('div', 'empty', 'No prompts match that search or filter.'));
            return;
        }

        for (const [grpName, items] of groups) {
            if (!items.length) continue;
            const sec = el('div', 'sel-grp');
            const hdr = el('div', 'sel-grp-hdr');
            hdr.append(el('span', '', grpName), el('span', '', String(items.length)));
            sec.append(hdr);

            for (const { p, attached, enabled, body, tok } of items) {
                const row = el('div', 'sel-row');
                const info = el('div', 'sel-info');
                const top = el('div', 'sel-top');
                top.append(el('span', 'sel-name', p.name || p.identifier));
                top.append(el('span', 'badge ' + (attached ? (enabled ? 'on' : 'off') : 'un'), attached ? (enabled ? 'Enabled' : 'Disabled') : 'Unattached'));
                if (p.role && p.role !== 'system') top.append(el('span', 'badge', p.role));
                if (tok > 0) top.append(el('span', 'badge', `${tok}t`));
                info.append(top);
                if (body.trim()) info.append(el('div', 'sel-prev', body.replace(/\s+/g, ' ').trim().slice(0, 180)));

                const acts = el('div', 'sel-acts');
                if (!attached) {
                    const attBtn = el('button', 'bbtn primary', 'Attach');
                    attBtn.type = 'button';
                    attBtn.setAttribute('data-guide', 'ui-plus-pm-selector');
                    attBtn.addEventListener('click', async () => {
                        pm.appendPrompt(p, pm.activeCharacter);
                        await refreshPMRender(pm);
                        await renderSelectorList();
                        showToast(`Attached "${p.name || p.identifier}" to prompt order.`);
                    });
                    acts.append(attBtn);
                } else {
                    const jmpBtn = el('button', 'bbtn', 'Jump');
                    jmpBtn.type = 'button';
                    jmpBtn.setAttribute('data-guide', 'ui-plus-pm-selector');
                    jmpBtn.addEventListener('click', () => {
                        closeSelector();
                        jumpToPromptRow(p.identifier);
                    });
                    acts.append(jmpBtn);
                }

                if (pm.isPromptEditAllowed?.(p)) {
                    const edBtn = el('button', 'bbtn', 'Edit');
                    edBtn.type = 'button';
                    edBtn.setAttribute('data-guide', 'ui-plus-pm-selector');
                    edBtn.addEventListener('click', () => {
                        closeSelector();
                        editPromptById(p.identifier);
                    });
                    acts.append(edBtn);
                }

                const dupBtn = el('button', 'bbtn', 'Dup');
                dupBtn.type = 'button';
                dupBtn.title = 'Duplicate prompt';
                dupBtn.setAttribute('data-guide', 'ui-plus-pm-selector');
                dupBtn.addEventListener('click', async () => {
                    await duplicatePrompt(p.identifier);
                    await renderSelectorList();
                });
                acts.append(dupBtn);

                if (pm.isPromptDeletionAllowed?.(p)) {
                    const delBtn = el('button', 'bbtn danger', '×');
                    delBtn.type = 'button';
                    delBtn.title = 'Delete prompt';
                    delBtn.setAttribute('data-guide', 'ui-plus-pm-selector');
                    delBtn.addEventListener('click', async () => {
                        await bulkDelete([p.identifier]);
                        await renderSelectorList();
                    });
                    acts.append(delBtn);
                }

                row.append(info, acts);
                sec.append(row);
            }
            ovUi.selBody.append(sec);
        }
    }

    // ---- 17E.3 Right-Click Prompt Context Menu ----
    async function openContextMenu(id, x, y) {
        if (!ovUi) return;
        const data = await getPromptData();
        if (!data) return;
        const { byId, orderMap, pm } = data;
        const p = byId.get(id);
        if (!p) return;

        const targetIds = selectedIds.size > 1 && selectedIds.has(id) ? [...selectedIds] : [id];
        const multi = targetIds.length > 1;
        const menu = ovUi.ctxMenu;
        menu.replaceChildren();

        menu.append(el('div', 'ctx-hdr', multi ? `${targetIds.length} selected prompts` : (p.name || id)));

        const addItem = (label, fn, { cls = '', disabled = false } = {}) => {
            const b = el('button', 'ctx-item' + (cls ? ` ${cls}` : ''), label);
            b.type = 'button';
            b.disabled = disabled;
            b.setAttribute('data-guide', 'ui-plus-pm-ctx');
            b.addEventListener('click', () => { closeContextMenu(); fn(); });
            menu.append(b);
        };
        const addSep = () => menu.append(el('div', 'ctx-sep'));

        if (!multi) {
            addItem('Edit prompt', () => editPromptById(id), { disabled: !pm.isPromptEditAllowed?.(p) });
        }
        const curOn = Boolean(orderMap.get(id)?.enabled);
        addItem(multi ? `Enable all (${targetIds.length})` : (curOn ? 'Disable prompt' : 'Enable prompt'),
            () => bulkSetEnabled(targetIds, multi ? 'enable' : (curOn ? 'disable' : 'enable')));
        if (multi) addItem(`Disable all (${targetIds.length})`, () => bulkSetEnabled(targetIds, 'disable'));
        if (!multi) addItem('Duplicate prompt', () => duplicatePrompt(id));

        addSep();
        addItem('Move to Top', () => bulkMoveTo(targetIds, 'top'));
        addItem('Move Before Chat History', () => bulkMoveTo(targetIds, 'before:chatHistory'));
        addItem('Move After Chat History', () => bulkMoveTo(targetIds, 'after:chatHistory'));
        addItem('Move to Bottom', () => bulkMoveTo(targetIds, 'bottom'));
        addItem('Group into Section…', () => openGroupDialog(targetIds));

        addSep();
        addItem(multi ? `Migrate ${targetIds.length} prompts to Another Preset…` : 'Migrate to Another Preset…',
            () => openMigrateDialog(targetIds), { cls: 'accent', disabled: readOnly });
        if (!multi) {
            addItem('Copy Prompt JSON', () => {
                try {
                    navigator.clipboard?.writeText?.(JSON.stringify(p, null, 2));
                    showToast(`Copied JSON for "${p.name || id}".`);
                } catch { showToast('Clipboard unavailable.', { warn: true }); }
            });
        }

        addSep();
        addItem(multi ? `Detach ${targetIds.length} from order` : 'Detach from order', () => bulkDetach(targetIds), { cls: 'danger' });
        addItem(multi ? `Delete ${targetIds.length} prompts…` : 'Delete prompt…', () => bulkDelete(targetIds), { cls: 'danger' });

        menu.hidden = false;
        ctxOpen = true;
        // Clamp to viewport
        const mw = menu.offsetWidth || 240;
        const mh = menu.offsetHeight || 300;
        menu.style.left = `${Math.max(8, Math.min(window.innerWidth - mw - 8, Math.round(x)))}px`;
        menu.style.top = `${Math.max(8, Math.min(window.innerHeight - mh - 8, Math.round(y)))}px`;
    }

    function closeContextMenu() {
        ctxOpen = false;
        if (ovUi) ovUi.ctxMenu.hidden = true;
    }

    // ---- 17E.3 Cross-Preset Migration Dialog ----
    async function openMigrateDialog(ids) {
        if (!on || !ovUi || readOnly) return false;
        const list = Array.isArray(ids) && ids.length ? [...ids] : [...selectedIds];
        if (!list.length) return false;
        closeContextMenu();
        migrateSourceIds = list;
        migrateTargetName = '';
        migrateSearch = '';
        migrateMode = 'copy';
        migratePos = 'end';
        migrateAfterId = '';
        migrateConflict = 'rename';
        migrateOpen = true;
        ovUi.migSearch.value = '';
        ovUi.migTitle.textContent = `Migrate ${list.length} prompt${list.length === 1 ? '' : 's'} to Another Preset`;
        ovUi.migBackdrop.hidden = false;
        await renderMigratePresets();
        requestAnimationFrame(() => ovUi.migSearch.focus());
        return true;
    }

    function closeMigrateDialog() {
        migrateOpen = false;
        if (ovUi) ovUi.migBackdrop.hidden = true;
    }

    async function renderMigratePresets() {
        if (!ovUi) return;
        const ctx = getCtx();
        const pmMgr = ctx?.getPresetManager?.('openai');
        const data = await getPromptData();
        const currentName = activePresetName();
        const allNames = (pmMgr?.getAllPresets?.() || []).filter(n => n && n !== currentName);
        const q = migrateSearch.trim().toLowerCase();
        const srcPrompts = data ? migrateSourceIds.map(id => data.byId.get(id)).filter(Boolean) : [];

        const filtered = q ? allNames.filter(n => n.toLowerCase().includes(q)) : allNames;
        ovUi.migList.replaceChildren();
        if (!filtered.length) {
            ovUi.migList.append(el('div', 'empty', 'No other Chat Completion presets found.'));
            ovUi.migRun.disabled = true;
            return;
        }
        if (!migrateTargetName || !filtered.includes(migrateTargetName)) {
            migrateTargetName = filtered[0];
        }

        for (const name of filtered) {
            const pObj = pmMgr?.getCompletionPresetByName?.(name);
            const pCount = Array.isArray(pObj?.prompts) ? pObj.prompts.length : 0;
            const colls = OPS && pObj ? OPS.detectCollisions(pObj, srcPrompts) : [];
            const row = el('button', 'mig-item' + (name === migrateTargetName ? ' on' : ''));
            row.type = 'button';
            row.setAttribute('data-guide', 'ui-plus-pm-migrate');
            row.append(el('span', '', name));
            const right = el('span', 'sel-acts');
            right.append(el('span', 'badge', `${pCount} prompts`));
            if (colls.length) right.append(el('span', 'badge warn', `${colls.length} conflict${colls.length === 1 ? '' : 's'}`));
            row.append(right);
            row.addEventListener('click', () => {
                migrateTargetName = name;
                renderMigratePresets();
            });
            ovUi.migList.append(row);
        }

        // Populate "After prompt" dropdown for the selected target preset
        const chosen = pmMgr?.getCompletionPresetByName?.(migrateTargetName);
        ovUi.migAfterSel.replaceChildren();
        if (chosen && Array.isArray(chosen.prompts)) {
            const order = OPS ? OPS.getPresetOrderList(JSON.parse(JSON.stringify(chosen))) : [];
            const byId = new Map(chosen.prompts.filter(Boolean).map(p => [p.identifier, p]));
            const ordered = order.map(o => byId.get(o.identifier)).filter(Boolean);
            for (const tp of ordered) {
                const opt = el('option', '', tp.name || tp.identifier);
                opt.value = tp.identifier;
                ovUi.migAfterSel.append(opt);
            }
            if (!ordered.some(tp => tp.identifier === migrateAfterId)) {
                migrateAfterId = ordered[0]?.identifier || '';
            }
            ovUi.migAfterSel.value = migrateAfterId;
        }
        ovUi.migAfterRow.hidden = migratePos !== 'afterId';
        ovUi.migRun.disabled = !migrateTargetName || readOnly;
    }

    async function executeMigration() {
        if (!migrateTargetName || !migrateSourceIds.length || readOnly || !OPS) return false;
        const ctx = getCtx();
        const pmMgr = ctx?.getPresetManager?.('openai');
        const data = await getPromptData();
        if (!pmMgr || !data) {
            showToast('Preset manager unavailable.', { warn: true });
            return false;
        }
        const targetObj = pmMgr.getCompletionPresetByName(migrateTargetName);
        if (!targetObj) {
            showToast(`Target preset "${migrateTargetName}" not found.`, { warn: true });
            return false;
        }
        const srcPrompts = migrateSourceIds.map(id => data.byId.get(id)).filter(Boolean);
        if (!srcPrompts.length) return false;

        const enabledMap = new Map(migrateSourceIds.map(id => [id, data.orderMap.get(id)?.enabled !== false]));

        // 1. Compute pure migration first so 0-change Skip never creates an orphan backup.
        const res = OPS.migratePromptsToPreset(targetObj, srcPrompts, enabledMap, {
            position: migratePos,
            afterId: migrateAfterId,
            conflict: migrateConflict,
        });
        const totalChanged = res.added.length + res.overwritten.length;
        if (!totalChanged) {
            closeMigrateDialog();
            showToast(`Skipped all ${res.skipped.length} colliding prompt(s) in "${migrateTargetName}".`, { warn: true });
            return false;
        }

        // 2. Atomic safety backup of target preset JSON via changes.js BEFORE writing
        const bak = await callStore('backupPreset', {
            presetName: migrateTargetName,
            meta: { count: totalChanged },
        });
        if (bak && bak.error) {
            showToast(bak.error, { warn: true });
            return false;
        }

        const prevTargetClone = JSON.parse(JSON.stringify(targetObj));
        await pmMgr.savePreset(migrateTargetName, res.preset, { skipUpdate: true });
        // Keep ST's in-memory preset object in sync with disk without switching presets!
        Object.assign(targetObj, JSON.parse(JSON.stringify(res.preset)));
        if (bak?.id) await callStore('finishPresetBackup', bak.id);

        // 3. If Move mode: snapshot exact source order before detaching movable prompts
        const sourcePresetName = activePresetName();
        const prevSourceOrder = migrateMode === 'move'
            ? JSON.parse(JSON.stringify(data.order || []))
            : null;
        const movedIds = [];
        if (migrateMode === 'move') {
            for (const p of srcPrompts) {
                if (data.pm.isPromptDeletionAllowed(p)) {
                    data.pm.detachPrompt(p, data.pm.activeCharacter);
                    selectedIds.delete(p.identifier);
                    movedIds.push(p.identifier);
                }
            }
            if (movedIds.length) await refreshPMRender(data.pm);
        }

        lastMigrationUndo = {
            targetName: migrateTargetName,
            prevTargetPreset: prevTargetClone,
            backupId: bak?.id || null,
            rel: bak?.rel || null,
            sourcePresetName,
            prevSourceOrder,
            movedIds,
        };
        closeMigrateDialog();
        const verb = migrateMode === 'move' ? 'Moved' : 'Copied';
        const skipTxt = res.skipped.length ? ` (${res.skipped.length} skipped)` : '';
        showToast(`${verb} ${totalChanged} prompt${totalChanged === 1 ? '' : 's'} to "${migrateTargetName}"${skipTxt}.`, { undo: true, ms: 12000 });
        syncSelectionDom();
        return true;
    }

    async function undoLastMigration() {
        if (!lastMigrationUndo || readOnly) return false;
        const u = lastMigrationUndo;
        lastMigrationUndo = null;
        const ctx = getCtx();
        const pmMgr = ctx?.getPresetManager?.('openai');
        if (u.backupId && u.rel) {
            await callStore('restorePresetBackup', u.backupId, u.rel);
        }
        if (pmMgr && u.prevTargetPreset) {
            try {
                await pmMgr.savePreset(u.targetName, u.prevTargetPreset, { skipUpdate: true });
                const liveTarget = pmMgr.getCompletionPresetByName(u.targetName);
                if (liveTarget) Object.assign(liveTarget, JSON.parse(JSON.stringify(u.prevTargetPreset)));
            } catch { /* ignore */ }
        }
        if (u.movedIds.length) {
            const curName = activePresetName();
            if (u.sourcePresetName && curName !== u.sourcePresetName) {
                showToast(`Restored "${u.targetName}", but skipped source restore (switched away from "${u.sourcePresetName}").`, { warn: true });
                return true;
            }
            const data = await getPromptData();
            if (data) {
                if (Array.isArray(u.prevSourceOrder) && u.prevSourceOrder.length && Array.isArray(data.order)) {
                    data.order.length = 0;
                    for (const item of u.prevSourceOrder) data.order.push(JSON.parse(JSON.stringify(item)));
                } else {
                    for (const id of u.movedIds) {
                        const p = data.byId.get(id);
                        if (p) data.pm.appendPrompt(p, data.pm.activeCharacter);
                    }
                }
                await refreshPMRender(data.pm);
            }
        }
        showToast(`Undid migration to "${u.targetName}".`, { undo: false });
        return true;
    }

    // ---- Build Overlay Host (Bulk Bar, Selector, Context Menu, Migration, Group Prompt) ----
    function buildOverlayHost() {
        if (ovHost) return;
        ovHost = document.createElement('div');
        ovHost.setAttribute(HOST_ATTR, PART);
        ovHost.setAttribute('data-stdesk-no-wheel', '1');
        ovRoot = kit.shadow ? kit.shadow(ovHost) : ovHost.attachShadow({ mode: 'open' });
        const st = el('style');
        st.textContent = OVERLAY_CSS;

        // 1. Floating Bulk Action Bar
        const bulkBar = el('div', 'bulk-bar');
        bulkBar.hidden = true;
        const bulkCnt = el('span', 'bulk-cnt', '0 selected');
        const mkB = (lbl, fn, cls = '') => {
            const b = el('button', 'bbtn' + (cls ? ` ${cls}` : ''), lbl);
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-pm-bulk');
            b.addEventListener('click', fn);
            return b;
        };
        const bulkAll = mkB('All visible', selectAllVisible);
        const bulkClear = mkB('Clear', clearSelection);
        const bulkEn = mkB('Enable', () => bulkSetEnabled([...selectedIds], 'enable'));
        const bulkDis = mkB('Disable', () => bulkSetEnabled([...selectedIds], 'disable'));
        const bulkInv = mkB('Invert', () => bulkSetEnabled([...selectedIds], 'invert'));

        const bulkMoveSel = el('select', 'bsel');
        bulkMoveSel.setAttribute('aria-label', 'Move selected prompts');
        bulkMoveSel.setAttribute('data-guide', 'ui-plus-pm-bulk');
        for (const [v, l] of [['', 'Move to…'], ['top', 'Top'], ['before:chatHistory', 'Before Chat History'], ['after:chatHistory', 'After Chat History'], ['bottom', 'Bottom']]) {
            const o = el('option', '', l); o.value = v; bulkMoveSel.append(o);
        }
        bulkMoveSel.addEventListener('change', () => {
            const v = bulkMoveSel.value;
            bulkMoveSel.value = '';
            if (v) bulkMoveTo([...selectedIds], v);
        });

        const bulkGrp = mkB('Group…', () => openGroupDialog([...selectedIds]));
        const bulkMigrate = mkB('Migrate…', () => openMigrateDialog([...selectedIds]), 'primary');
        const bulkDetachBtn = mkB('Detach', () => bulkDetach([...selectedIds]), 'danger');
        const bulkDelBtn = mkB('Delete', () => bulkDelete([...selectedIds]), 'danger');
        bulkBar.append(bulkCnt, bulkAll, bulkClear, bulkEn, bulkDis, bulkInv, bulkMoveSel, bulkGrp, bulkMigrate, bulkDetachBtn, bulkDelBtn);

        // 2. Toast
        const toast = el('div', 'toast');
        toast.hidden = true;
        const toastMsg = el('span', 'toast-msg', '');
        const toastUndo = el('button', 'bbtn primary', 'Undo');
        toastUndo.type = 'button';
        toastUndo.setAttribute('data-guide', 'ui-plus-pm-migrate');
        toastUndo.addEventListener('click', () => undoLastMigration());
        const toastX = el('button', 'd-close', '×');
        toastX.type = 'button';
        toastX.setAttribute('data-guide', 'ui-plus-pm-bulk');
        toastX.addEventListener('click', () => { toast.hidden = true; });
        toast.append(toastMsg, toastUndo, toastX);

        // 3. Context Menu
        const ctxMenu = el('div', 'ctx-menu');
        ctxMenu.hidden = true;
        ctxMenu.setAttribute('role', 'menu');

        // 4. Prompt Selector Modal (17E.1)
        const selBackdrop = el('div', 'backdrop');
        selBackdrop.hidden = true;
        const selDialog = el('div', 'dialog');
        selDialog.setAttribute('role', 'dialog');
        selDialog.setAttribute('aria-modal', 'true');
        const selHead = el('div', 'd-head');
        selHead.append(el('span', '', 'Prompt Selector'));
        const selClose = el('button', 'd-close', '×');
        selClose.type = 'button';
        selClose.setAttribute('data-guide', 'ui-plus-pm-selector');
        selClose.addEventListener('click', closeSelector);
        selHead.append(selClose);

        const selSub = el('div', 'd-sub');
        const selInp = el('input', 'd-inp');
        selInp.type = 'text';
        selInp.placeholder = 'Search all prompts by name, body, or {{macro}}…';
        selInp.setAttribute('data-guide', 'ui-plus-pm-selector');
        selInp.addEventListener('input', () => { selectorQuery = selInp.value; renderSelectorList(); });

        const selPillRow = el('div', 'd-pills');
        const selPills = [];
        for (const [f, lbl] of [['all', 'All'], ['unattached', 'Unattached'], ['attached', 'In Order'], ['enabled', 'Enabled'], ['disabled', 'Disabled'], ['system', 'System / Markers']]) {
            const b = el('button', 'dpill' + (f === 'all' ? ' on' : ''), lbl);
            b.type = 'button';
            b.dataset.f = f;
            b.setAttribute('data-guide', 'ui-plus-pm-selector');
            b.addEventListener('click', () => { selectorFilter = f; renderSelectorList(); });
            selPills.push(b);
            selPillRow.append(b);
        }
        selSub.append(selInp, selPillRow);
        const selBody = el('div', 'd-body');
        const selFoot = el('div', 'd-foot');
        const selMeta = el('span', '', '');
        const selDone = el('button', 'bbtn', 'Close');
        selDone.type = 'button';
        selDone.setAttribute('data-guide', 'ui-plus-pm-selector');
        selDone.addEventListener('click', closeSelector);
        selFoot.append(selMeta, selDone);
        selDialog.append(selHead, selSub, selBody, selFoot);
        selBackdrop.append(selDialog);
        selBackdrop.addEventListener('click', e => { if (e.target === selBackdrop) closeSelector(); });

        // 5. Cross-Preset Migration Modal (17E.3)
        const migBackdrop = el('div', 'backdrop');
        migBackdrop.hidden = true;
        const migDialog = el('div', 'dialog narrow');
        migDialog.setAttribute('role', 'dialog');
        migDialog.setAttribute('aria-modal', 'true');
        const migHead = el('div', 'd-head');
        const migTitle = el('span', '', 'Migrate Prompts to Another Preset');
        const migClose = el('button', 'd-close', '×');
        migClose.type = 'button';
        migClose.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migClose.addEventListener('click', closeMigrateDialog);
        migHead.append(migTitle, migClose);

        const migBody = el('div', 'd-body');
        const migSearch = el('input', 'd-inp');
        migSearch.type = 'text';
        migSearch.placeholder = 'Search target presets…';
        migSearch.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migSearch.addEventListener('input', () => { migrateSearch = migSearch.value; renderMigratePresets(); });

        const migList = el('div', 'mig-list');

        const migGrid = el('div', 'mig-grid');
        // Action mode (Copy vs Move)
        migGrid.append(el('span', 'mig-lbl', 'Action'));
        const modeRadios = el('div', 'mig-radios');
        for (const [val, lbl] of [['copy', 'Copy (keep in current)'], ['move', 'Move (copy & detach here)']]) {
            const l = el('label');
            const inp = document.createElement('input');
            inp.type = 'radio'; inp.name = 'pm-mig-mode'; inp.value = val; inp.checked = val === 'copy';
            inp.setAttribute('data-guide', 'ui-plus-pm-migrate');
            inp.addEventListener('change', () => { if (inp.checked) migrateMode = val; });
            l.append(inp, document.createTextNode(lbl));
            modeRadios.append(l);
        }
        migGrid.append(modeRadios);

        // Insert position
        migGrid.append(el('span', 'mig-lbl', 'Insert position'));
        const posSel = el('select', 'mig-sel');
        posSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        for (const [v, l] of [['end', 'End of prompt order'], ['start', 'Start of prompt order'], ['beforeChatHistory', 'Before Chat History'], ['afterChatHistory', 'After Chat History'], ['afterId', 'After a specific prompt…']]) {
            const o = el('option', '', l); o.value = v; posSel.append(o);
        }
        posSel.addEventListener('change', () => {
            migratePos = posSel.value;
            ovUi.migAfterRow.hidden = migratePos !== 'afterId';
        });
        migGrid.append(posSel);

        const migAfterLbl = el('span', 'mig-lbl', 'After prompt');
        const migAfterSel = el('select', 'mig-sel');
        migAfterSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migAfterSel.addEventListener('change', () => { migrateAfterId = migAfterSel.value; });
        const migAfterRow = el('div', 'mig-grid');
        migAfterRow.style.gridColumn = '1 / -1';
        migAfterRow.hidden = true;
        migAfterRow.append(migAfterLbl, migAfterSel);
        migGrid.append(migAfterRow);

        // Collision policy
        migGrid.append(el('span', 'mig-lbl', 'If name/ID exists'));
        const confSel = el('select', 'mig-sel');
        confSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        for (const [v, l] of [['rename', 'Keep both (auto-rename)'], ['overwrite', 'Overwrite target prompt'], ['skip', 'Skip colliding prompt']]) {
            const o = el('option', '', l); o.value = v; confSel.append(o);
        }
        confSel.addEventListener('change', () => { migrateConflict = confSel.value; });
        migGrid.append(confSel);

        migBody.append(migSearch, migList, migGrid);

        const migFoot = el('div', 'd-foot');
        migFoot.append(el('span', '', 'Target preset is backed up automatically (1-click Undo).'));
        const migBtns = el('div', 'd-foot-r');
        const migCancel = el('button', 'bbtn', 'Cancel');
        migCancel.type = 'button';
        migCancel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migCancel.addEventListener('click', closeMigrateDialog);
        const migRun = el('button', 'bbtn primary', 'Migrate');
        migRun.type = 'button';
        migRun.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migRun.addEventListener('click', () => executeMigration());
        migBtns.append(migCancel, migRun);
        migFoot.append(migBtns);
        migDialog.append(migHead, migBody, migFoot);
        migBackdrop.append(migDialog);
        migBackdrop.addEventListener('click', e => { if (e.target === migBackdrop) closeMigrateDialog(); });

        // 6. Group into Section Mini Modal
        const grpBackdrop = el('div', 'backdrop');
        grpBackdrop.hidden = true;
        const grpDialog = el('div', 'dialog mini');
        const grpHead = el('div', 'd-head');
        const grpTitle = el('span', '', 'Group into section');
        const grpClose = el('button', 'd-close', '×');
        grpClose.type = 'button';
        grpClose.setAttribute('data-guide', 'ui-plus-pm-section');
        grpClose.addEventListener('click', () => { grpBackdrop.hidden = true; });
        grpHead.append(grpTitle, grpClose);
        const grpBody = el('div', 'd-body');
        const grpInp = el('input', 'd-inp');
        grpInp.type = 'text';
        grpInp.placeholder = 'Section name (e.g. Core Rules, Thinking)…';
        grpInp.setAttribute('data-guide', 'ui-plus-pm-section');
        grpInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitGroupDialog(); } });
        grpBody.append(grpInp);
        const grpFoot = el('div', 'd-foot');
        grpFoot.append(el('span', '', 'Saved locally; never edits preset JSON.'));
        const grpBtns = el('div', 'd-foot-r');
        const grpCancel = el('button', 'bbtn', 'Cancel');
        grpCancel.type = 'button';
        grpCancel.setAttribute('data-guide', 'ui-plus-pm-section');
        grpCancel.addEventListener('click', () => { grpBackdrop.hidden = true; });
        const grpOk = el('button', 'bbtn primary', 'Create');
        grpOk.type = 'button';
        grpOk.setAttribute('data-guide', 'ui-plus-pm-section');
        grpOk.addEventListener('click', () => commitGroupDialog());
        grpBtns.append(grpCancel, grpOk);
        grpFoot.append(grpBtns);
        grpDialog.append(grpHead, grpBody, grpFoot);
        grpBackdrop.append(grpDialog);
        grpBackdrop.addEventListener('click', e => { if (e.target === grpBackdrop) grpBackdrop.hidden = true; });

        ovRoot.append(st, bulkBar, toast, ctxMenu, selBackdrop, migBackdrop, grpBackdrop);
        document.body.append(ovHost);

        ovUi = {
            bulkBar, bulkCnt, bulkMigrate,
            toast, toastMsg, toastUndo,
            ctxMenu,
            selBackdrop, selInp, selPills, selBody, selMeta,
            migBackdrop, migTitle, migSearch, migList, migAfterRow, migAfterSel, migRun,
            grpBackdrop, grpTitle, grpInp,
        };
    }

    // ---- Global Interceptors (Selector mousedown, Esc, click-away, ST events) ----
    function bindGlobal() {
        const onMouseDown = e => {
            if (!on) return;
            if (e.button === 0 && !document.documentElement.classList.contains('stdesk-guide-ask')) {
                const sel = e.target?.closest?.('#completion_prompt_manager_footer_append_prompt');
                if (sel) {
                    e.preventDefault();
                    e.stopPropagation();
                    openSelector();
                    return;
                }
            }
            if (ctxOpen) {
                const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
                if (!path.includes(ovUi?.ctxMenu)) closeContextMenu();
            }
        };

        window.addEventListener('mousedown', onMouseDown, true);
        kit.esc?.register('promptmgr', 75, () => {
            if (!on) return false;
            if (ctxOpen) { closeContextMenu(); return true; }
            if (ovUi && !ovUi.grpBackdrop.hidden) { ovUi.grpBackdrop.hidden = true; return true; }
            if (migrateOpen) { closeMigrateDialog(); return true; }
            if (selectorOpen) { closeSelector(); return true; }
            if (selectedIds.size > 0) { clearSelection(); return true; }
            return false;
        });
        winListeners.push(
            () => window.removeEventListener('mousedown', onMouseDown, true),
            () => kit.esc?.unregister('promptmgr'),
        );

        let stEvTimer = 0;
        const bindStEvents = (tries = 60) => {
            if (!on) return;
            const ctx = getCtx();
            if (ctx?.eventSource && ctx?.event_types) {
                const watch = (ev, fn) => {
                    if (!ev) return;
                    ctx.eventSource.on(ev, fn);
                    stEventOffs.push(() => { try { ctx.eventSource.removeListener?.(ev, fn); } catch { /* ignore */ } });
                };
                watch(ctx.event_types.OAI_PRESET_CHANGED_AFTER, () => {
                    clearSelection();
                    lastPresetKey = '';
                    scheduleSync(160);
                });
                watch(ctx.event_types.PRESET_CHANGED, () => {
                    clearSelection();
                    lastPresetKey = '';
                    scheduleSync(160);
                });
                return;
            }
            if (tries > 0) stEvTimer = setTimeout(() => { stEvTimer = 0; bindStEvents(tries - 1); }, 250);
        };
        bindStEvents();
        stEventOffs.push(() => { if (stEvTimer) { clearTimeout(stEvTimer); stEvTimer = 0; } });

        listObs = new MutationObserver(() => scheduleSync(80));
        bodyObs = new MutationObserver(() => {
            const list = getListEl();
            if (list && (!barHost || barHost.parentNode !== list.parentNode)) scheduleSync(120);
            if (selectedIds.size > 0) syncSelectionDom();
        });
        const left = document.querySelector('#left-nav-panel') || document.body;
        bodyObs.observe(left, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    function unbindGlobal() {
        for (const off of winListeners.splice(0)) { try { off(); } catch { /* ignore */ } }
        for (const off of stEventOffs.splice(0)) { try { off(); } catch { /* ignore */ } }
        if (listObs) { listObs.disconnect(); listObs = null; }
        if (bodyObs) { bodyObs.disconnect(); bodyObs = null; }
    }

    // ---- Pagekit Lifecycle ----
    function enable(cfg) {
        if (!OPS) return 'not possible: prompt ops helper missing';
        readOnly = Boolean(cfg && cfg.readOnly);
        if (on) {
            syncSelectionDom();
            return 'on';
        }
        on = true;
        buildOverlayHost();
        bindGlobal();
        scheduleSync(100);
        return 'on';
    }

    function configure(cfg) {
        readOnly = Boolean(cfg && cfg.readOnly);
        syncSelectionDom();
        return 'on';
    }

    function disable() {
        if (!on) return;
        on = false;
        clearTimeout(syncTimer);
        unbindGlobal();
        closeContextMenu();
        closeSelector();
        closeMigrateDialog();
        clearSelection();
        const list = getListEl();
        if (list) {
            list.removeAttribute('data-stdesk-no-wheel');
            list.classList.remove('stdesk-pm-has-sel', 'stdesk-pm-show-chk', 'stdesk-pm-compact');
            for (const n of list.querySelectorAll(`[${OWN_ATTR}]`)) n.remove();
            for (const li of list.querySelectorAll('li.completion_prompt_manager_prompt')) {
                li.classList.remove('stdesk-pm-selected', 'stdesk-pm-filter-hide', 'stdesk-pm-sec-hide', 'stdesk-pm-drag-mate', 'stdesk-pm-flash');
            }
            const $ = window.jQuery || window.$;
            if (typeof $ === 'function') { try { $(list).off('.stdeskpm'); } catch { /* ignore */ } }
        }
        unbindListEvents();
        if (barHost && barHost.parentNode) barHost.remove();
        barHost = null; barRoot = null; barUi = null;
        if (ovHost && ovHost.parentNode) ovHost.remove();
        ovHost = null; ovRoot = null; ovUi = null;
    }

    kit.parts.promptmgr = {
        enable,
        configure,
        disable,
        isOn: () => on,
        openSelector,
        closeSelector,
        openMigrateDialog,
        closeMigrateDialog,
        openContextMenu,
        closeContextMenu,
        openGroupDialog,
        sync: syncListDom,
        reloadGroups: async () => {
            lastPresetKey = '';
            await loadPresetGroups(true);
            await syncListDom();
        },
        getState: () => ({
            on,
            readOnly,
            selectedCount: selectedIds.size,
            selectedIds: [...selectedIds],
            selectorOpen,
            ctxOpen,
            migrateOpen,
            compact: !!groupState.compact,
            showCheckboxes: !!groupState.showCheckboxes,
            sectionCount: groupState.sections.length,
        }),
    };
})();
