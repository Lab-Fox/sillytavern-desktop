// page/promptmgr.js — SillyTavern+ Prompt Manager Pro (Batch 17E).
// 17E.2 Ctrl+Click / Shift+Click / Left Checkboxes multi-select, Multi-Drag & Floating Bulk Action Bar
// 17E.3 Right-click Prompt Context Menu & Cross-Preset Migration dialog (zero preset switching, changes.js backup + Undo)
//       (the editing itself: page/prompteditor.js)
// 17E.4 Sticky toolbar above SillyTavern's list (filter and Edit, the rest behind ⋯), instant body/macro filter, Quick-Jump anchors, Compact density & Virtual Collapsible Sections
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
            container-type: scroll-state;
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
        /* (rows shone through between it and the edge of the panel) */
        @container scroll-state(stuck: top) { .tb { box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32), 0 -16px 0 0 color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 32, 0.96)) 96%, #000); } }
        .tb-row {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
            min-width: 0;
            max-width: 100%;
        }
        .search-wrap {
            flex: 1 1 0;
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
        .ico { flex: 0 0 auto; height: 27px; min-width: 27px; padding: 0 7px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; opacity: 0.8; }
        .ico:hover, .ico.on { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .rest { display: flex; flex-direction: column; gap: 5px; }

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
            left: 0; top: 0; width: 100vw; height: 100dvh;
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
            position: absolute;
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
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(20, 23, 30, 0.97)) 97%, #000));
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
            position: absolute;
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
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 32, 0.97)) 97%, #000));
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
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 97%, #000));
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
        .ctx-item[aria-pressed]::after { content: '✓'; color: var(--SmartThemeQuoteColor, #f59e0b); }
        .ctx-line { display: flex; align-items: center; } .ctx-line .ctx-item { flex: 1 1 auto; min-width: 0; } .ctx-more { width: 28px; height: 28px; border-radius: 6px; opacity: 0.5; } .ctx-more:hover, .ctx-more:focus-visible { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .ctx-item.accent { color: var(--SmartThemeQuoteColor, #f59e0b); font-weight: 600; }
        .ctx-item.danger { color: #fca5a5; }
        .ctx-item:disabled { opacity: 0.35; cursor: default; }
        .ctx-sep { height: 1px; background: rgba(255, 255, 255, 0.09); margin: 3px 4px; }

        /* Modal Backdrop & Dialog (Migrate, Inline Group Prompt) */
        .backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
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
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 97%, #000));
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

        .badge {
            padding: 1px 6px;
            border-radius: 999px;
            font-size: 10.5px;
            font-weight: 600;
            border: 1px solid rgba(255, 255, 255, 0.15);
            opacity: 0.85;
        }
        .badge.warn { border-color: rgba(249, 115, 22, 0.65); color: #fdba74; }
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
        .mig-rx { display: flex; align-items: center; gap: 8px; cursor: pointer; } .mig-rx input { margin: 0; accent-color: var(--SmartThemeQuoteColor, #e18a24); }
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

    let barOpen = false; // the toolbar shows its rest
    let ctxOpen = false, menuFrom = null;
    let migrateOpen = false;
    let migrateSourceIds = [];
    let migrateTargetName = '';
    let migrateSearch = '';
    let migrateMode = 'copy';
    let migratePos = 'end';
    let migrateAfterId = '';
    let migrateConflict = 'rename';
    let migrateLinks = {};                                       // what of them is attached to a prompt by hand
    let migrateRegex = [];                                       // the regexes that go with these prompts (shared/promptregex.js)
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
    let toastTimer = null, menuField = null; // menuField(keep, whether the menu goes on): a name is being typed in the menu
    function showToast(msg, { warn = false, undo = false, ms = 7000 } = {}) {
        if (!ovUi) return;
        clearTimeout(toastTimer);
        ovUi.toast.hidden = false;
        ovUi.toast.className = 'toast' + (warn ? ' warn' : '');
        ovUi.toastMsg.textContent = msg;
        ovUi.toastUndo.hidden = !undo;
        for (const b of ovUi.toast.querySelectorAll('.own')) b.remove();
        if (ms > 0) {
            toastTimer = setTimeout(() => { if (ovUi) ovUi.toast.hidden = true; }, ms);
        }
    }

    // A notice of the prompt editor's own functions (page/prompteditor.js inList). buttons: [words, run][]
    function say(text, buttons = []) {
        if (!ovUi) return;
        if (!text) { ovUi.toast.hidden = true; return; }
        showToast(text, { ms: buttons.length ? 9000 : 4500 });
        for (const [words, run] of buttons) {
            const b = el('button', 'bbtn primary own', words);
            b.type = 'button'; b.setAttribute('data-guide', 'ui-plus-pe-undo');
            b.addEventListener('click', () => { ovUi.toast.hidden = true; run(); });
            ovUi.toast.insertBefore(b, ovUi.toast.lastChild);
        }
    }
    // The prompt editor's functions, for this list too: one way to duplicate, delete and change versions.
    const editorList = () => (kit.parts.prompteditor?.isOn?.() ? kit.parts.prompteditor.inList : null);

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
            ovUi.bulkCnt.textContent = Tx('{count} selected', { count: selectedIds.size });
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
            showToast((mode === 'enable' ? Tx('Enabled {n} prompt.|Enabled {n} prompts.', { n: changed }) : (mode === 'disable' ? Tx('Disabled {n} prompt.|Disabled {n} prompts.', { n: changed }) : Tx('Inverted {n} prompt.|Inverted {n} prompts.', { n: changed }))));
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
        showToast(Tx('Moved {n} prompt.|Moved {n} prompts.', { n: ids.length }));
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
        const note = protectedNames.length ? (' ' + Tx('(kept system: {names})', { names: protectedNames.slice(0, 3).join(', ') })) : '';
        showToast(Tx('Detached {n} prompt{note}.|Detached {n} prompts{note}.', { n: detached, note }), { warn: !detached });
        syncSelectionDom();
    }

    // (deleting and duplicating are the prompt editor's own: with versions and regexes, and with Undo)
    async function bulkDelete(ids) {
        if (!ids.length || !await editorList()?.remove(ids)) return;
        const data = await getPromptData();
        for (const id of ids) if (!data?.byId.has(id)) selectedIds.delete(id);
        syncSelectionDom();
    }

    async function editPromptById(id) {
        const data = await getPromptData();
        if (!data) return;
        const { pm, byId } = data;
        const p = byId.get(id);
        if (!p || !pm.isPromptEditAllowed?.(p)) return;
        if (kit.parts.prompteditor?.isOn?.()) { kit.parts.prompteditor.open({ id }); return; }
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
        kit.intoView(li, { block: 'center', gentle: true });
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
            ? Tx('Group {n} prompt into section|Group {n} prompts into section', { n: groupDialogIds.length })
            : Tx('Create virtual section');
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
            showToast(Tx('Select at least one prompt first (Ctrl+Click or checkboxes).'), { warn: true });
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
        if (kit.parts.prompteditor?.panelListOn?.()) await kit.parts.prompteditor.reloadSections?.();
        else await syncListDom();
        showToast(Tx('Grouped {n} prompt into "{name}".|Grouped {n} prompts into "{name}".', { n: ids.length, name }));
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

    // Versions of a prompt: the same small branch as in the prompt editor (page/promptversions.js).
    function drawBranch(li, id, rec, own) {
        let b = li.querySelector(`.stdesk-pm-ver[${OWN_ATTR}]`);
        if (!rec) { b?.remove(); return; }
        if (!b) {
            b = document.createElement('button');
            b.type = 'button'; b.className = 'stdesk-pm-ver'; b.setAttribute(OWN_ATTR, '1'); b.setAttribute('data-guide', 'ui-plus-pe-versions'); b.setAttribute('aria-haspopup', 'menu');
            const i = document.createElement('i'); i.className = 'fa-solid fa-code-branch'; i.setAttribute('aria-hidden', 'true');
            b.append(i, document.createTextNode(''));
            b.addEventListener('mousedown', e => e.stopPropagation()); // (not the start of a drag)
            b.addEventListener('click', e => {
                if (e.ctrlKey || e.shiftKey || e.metaKey || document.documentElement.classList.contains('stdesk-guide-ask')) return;
                e.preventDefault(); e.stopPropagation();
                const r = b.getBoundingClientRect(), byKey = e.detail === 0 ? b : null, show = items => showMenu(items, r.left, r.bottom + 4, byKey);
                closeContextMenu(); show(editorList()?.items(id, show) || []);
            });
            (li.querySelector('.completion_prompt_manager_prompt_name') || li).append(b);
        }
        const name = rec.list.find(v => v.id === rec.on).name;
        b.lastChild.data = own.place(rec); b.title = name; b.setAttribute('aria-label', Tx('Versions: {name}', { name }));
    }

    async function syncListDom() {
        if (!on) return;
        const list = getListEl();
        if (kit.parts.prompteditor?.panelListOn?.()) {
            if (barHost?.parentNode) barHost.remove();
            if (list) {
                list.classList.remove('stdesk-pm-has-sel', 'stdesk-pm-show-chk', 'stdesk-pm-compact');
                for (const n of list.querySelectorAll(`[${OWN_ATTR}]`)) n.remove();
                // (only rows that have one: each class taken away, also one that isn't there, lets SillyTavern look through the whole row)
                for (const li of list.querySelectorAll('li.completion_prompt_manager_prompt:is(.stdesk-pm-selected, .stdesk-pm-filter-hide, .stdesk-pm-sec-hide, .stdesk-pm-drag-mate, .stdesk-pm-flash)')) {
                    li.classList.remove('stdesk-pm-selected', 'stdesk-pm-filter-hide', 'stdesk-pm-sec-hide', 'stdesk-pm-drag-mate', 'stdesk-pm-flash');
                }
                unbindListEvents();
            }
            return;
        }
        if (!list) return;
        list.setAttribute('data-stdesk-no-wheel', '1');
        ensureBarHost(list);
        bindListEvents(list);
        await loadPresetGroups();

        const data = await getPromptData();
        if (!data) return;
        const { pm, prompts, order, byId, orderMap, tokens } = data;

        const own = editorList(), versions = own && await own.ready() ? own.versions() : {};
        if (!on) return;

        // Disconnect observer while we touch our own injected DOM elements (nothing may be waited for until it is back)
        if (listObs) listObs.disconnect();
        try {
            // 1. Remove stale section headers before re-rendering them cleanly
            for (const hdr of list.querySelectorAll(`li.stdesk-pm-section-hdr[${OWN_ATTR}]`)) hdr.remove();

            const rows = [...list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]')];
            const rowById = new Map(rows.map(li => [li.dataset.pmIdentifier, li]));

            // 2. Inject left checkboxes, the branch of prompts with versions & filter visibility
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
                    chk.title = Tx('Select prompt (Ctrl+Click or Shift+Click)');
                    chk.addEventListener('click', e => {
                        e.stopPropagation();
                        toggleSelectId(id, { shift: e.shiftKey });
                    });
                    const nameSlot = li.querySelector('.completion_prompt_manager_prompt_name');
                    if (nameSlot) nameSlot.prepend(chk);
                    else li.prepend(chk);
                }
                drawBranch(li, id, versions[id], own);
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
                const togBtn = el('button', 'sec-btn', enabledCnt === sec.promptIds.length ? Tx('Disable all') : Tx('Enable all'));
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
                    unBtn.title = Tx('Ungroup section (keeps prompts untouched)');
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

                // (its first row is the same heading once more)
                if (sec.dividerId && !filtering) rowById.get(sec.dividerId)?.classList.add('stdesk-pm-sec-hide');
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
                    barUi.foldBtn.textContent = allFolded ? Tx('Expand all') : Tx('Fold all');
                }
                for (const pBtn of barUi.filterBtns) pBtn.classList.toggle('on', pBtn.dataset.mode === filterMode);

                barUi.jumpRow.replaceChildren(el('span', 'jump-lbl', Tx('Jump:')));
                const addJump = (label, onClick, secColor = '') => {
                    const b = el('button', 'jpill' + (secColor ? ' sec' : ''), label);
                    b.type = 'button';
                    b.setAttribute('data-guide', 'ui-plus-pm-toolbar');
                    if (secColor) b.style.setProperty('--jp-col', secColor);
                    b.addEventListener('click', onClick);
                    barUi.jumpRow.append(b);
                };
                addJump(Tx('Top'), () => { if (rows[0]) kit.intoView(rows[0], { block: 'center', gentle: true }); });
                for (const [id, lbl] of [['main', Tx('Main')], ['worldInfoBefore', Tx('World Info')], ['chatHistory', Tx('Chat History')], ['jailbreak', Tx('Post-History')]]) {
                    if (rowById.has(id)) addJump(lbl, () => jumpToPromptRow(id));
                }
                for (const sec of sections) {
                    addJump(sec.name, () => jumpToPromptRow(sec.promptIds[0]), sec.color);
                }
                addJump(Tx('Bottom'), () => { const last = rows[rows.length - 1]; if (last) kit.intoView(last, { block: 'center', gentle: true }); });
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
                const badge = el('span', 'stdesk-pm-drag-badge', Tx('Moving {count} prompts', { count: selectedIds.size }));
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
                showToast(Tx('Moved {count} selected prompts together.', { count: selSnap.length }));
            });
        }
    }

    // ---- Build Sticky Toolbar Host ----
    function showBar() {
        if (!barUi) return;
        barUi.rest.hidden = !barOpen;
        barUi.moreBtn.classList.toggle('on', barOpen);
        barUi.moreBtn.setAttribute('aria-expanded', String(barOpen));
        // (a filter nobody sees would hide prompts without a word)
        if (!barOpen && filterMode !== 'all') { filterMode = 'all'; syncListDom(); }
    }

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
            searchInp.placeholder = Tx('Filter');
            searchInp.setAttribute('aria-label', Tx('Filter prompts'));
            searchInp.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            const clearX = el('button', 'clear-x', '×');
            clearX.type = 'button';
            clearX.title = Tx('Clear filter');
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

            const chkBtn = el('button', 'tbtn', Tx('☑ Select'));
            chkBtn.type = 'button';
            chkBtn.title = Tx('Always show multi-select checkboxes');
            chkBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            chkBtn.addEventListener('click', async () => {
                groupState.showCheckboxes = !groupState.showCheckboxes;
                await persistPresetGroups();
                syncSelectionDom();
                barUi.chkBtn.classList.toggle('on', !!groupState.showCheckboxes);
            });

            const compactBtn = el('button', 'tbtn', Tx('Compact'));
            compactBtn.type = 'button';
            compactBtn.title = Tx('Toggle compact prompt density');
            compactBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            compactBtn.addEventListener('click', async () => {
                groupState.compact = !groupState.compact;
                await persistPresetGroups();
                syncSelectionDom();
                barUi.compactBtn.classList.toggle('on', !!groupState.compact);
            });

            const foldBtn = el('button', 'tbtn', Tx('Fold all'));
            foldBtn.type = 'button';
            foldBtn.title = Tx('Collapse or expand all virtual sections');
            foldBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            foldBtn.addEventListener('click', () => {
                const wantFold = foldBtn.dataset.fold !== '1';
                foldBtn.dataset.fold = wantFold ? '1' : ''; foldBtn.textContent = wantFold ? Tx('Expand all') : Tx('Fold all');
                collapseExpandAllSections(wantFold);
            });

            const addSecBtn = el('button', 'tbtn', Tx('+ Section'));
            addSecBtn.type = 'button';
            addSecBtn.title = Tx('Group selected prompts into a collapsible virtual section');
            addSecBtn.setAttribute('data-guide', 'ui-plus-pm-toolbar');
            addSecBtn.addEventListener('click', () => openGroupDialog([...selectedIds]));

            // The filter, the way into the prompt editor, and ⋯ for everything else.
            const icoBtn = (icon, text, tip, run) => {
                const b = el('button', 'ico'), i = el('i', `fa-solid ${icon}`);
                b.type = 'button'; b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('data-guide', 'ui-plus-pm-toolbar');
                i.setAttribute('aria-hidden', 'true'); b.append(i);
                if (text) b.append(el('span', '', text));
                b.addEventListener('click', run);
                return b;
            };
            const editBtn = icoBtn('fa-pen', Tx('Edit'), Tx('Open the prompt editor'), () => kit.parts.prompteditor?.open?.());
            const moreBtn = icoBtn('fa-ellipsis', '', Tx('Filters, sections and more'), () => { barOpen = !barOpen; showBar(); });
            row1.append(searchWrap, editBtn, moreBtn);
            const rowActs = el('div', 'tb-row');
            rowActs.append(chkBtn, compactBtn, foldBtn, addSecBtn);

            const row2 = el('div', 'tb-row');
            const pills = el('div', 'pills');
            const filterBtns = [];
            for (const [mode, lbl] of [['all', Tx('All')], ['enabled', Tx('Enabled')], ['disabled', Tx('Disabled')], ['macros', Tx('Macros')], ['depth', '@Depth'], ['heavy', '>500t']]) {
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
            const rest = el('div', 'rest');
            rest.append(rowActs, row2, jumpRow);
            tb.append(row1, rest);
            barRoot.append(...['fontawesome', 'solid'].map(f => Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `/css/${f}.min.css` })), st, tb);
            barUi = { searchInp, clearX, chkBtn, compactBtn, foldBtn, addSecBtn, moreBtn, rest, filterBtns, count, jumpRow };
            showBar();
        }
        if (barHost.parentNode !== listEl.parentNode || barHost.nextSibling !== listEl) {
            listEl.parentNode.insertBefore(barHost, listEl);
        }
    }

    // ---- 17E.3 Right-Click Prompt Context Menu ----
    async function openContextMenu(id, x, y) {
        if (kit.parts.prompteditor?.panelListOn?.()) {
            await kit.parts.prompteditor.openPanelMenu?.(id, x, y);
            return;
        }
        if (!ovUi) return;
        const data = await getPromptData();
        if (!data) return;
        const { byId, orderMap, pm } = data;
        const p = byId.get(id);
        if (!p) return;

        const targetIds = selectedIds.size > 1 && selectedIds.has(id) ? [...selectedIds] : [id];
        const multi = targetIds.length > 1, n = targetIds.length, own = editorList();
        const curOn = Boolean(orderMap.get(id)?.enabled), came = own && !multi && !p.marker ? await own.came(id).catch(() => null) : null;
        if (!on || !ovUi) return;
        showMenu([
            { head: multi ? Tx('{count} selected prompts', { count: n }) : (p.name || id) },
            !multi && [Tx('Edit prompt'), () => editPromptById(id), { off: !pm.isPromptEditAllowed?.(p) }],
            [multi ? Tx('Enable all ({count})', { count: n }) : (curOn ? Tx('Disable prompt') : Tx('Enable prompt')), () => bulkSetEnabled(targetIds, multi ? 'enable' : (curOn ? 'disable' : 'enable'))],
            multi && [Tx('Disable all ({count})', { count: n }), () => bulkSetEnabled(targetIds, 'disable')],
            own && targetIds.some(x => !byId.get(x)?.marker) && [multi ? Tx('New versions') : Tx('New version'), () => own.add(targetIds), { off: readOnly }],
            own && multi && [Tx('Make one with versions'), () => { clearSelection(); own.join(targetIds); }, { off: readOnly }],
            came,
            own && !multi && !p.marker && [Tx('Duplicate prompt'), () => own.duplicate(id), { off: readOnly }],
            '-',
            [Tx('Move to Top'), () => bulkMoveTo(targetIds, 'top')],
            [Tx('Move Before Chat History'), () => bulkMoveTo(targetIds, 'before:chatHistory')],
            [Tx('Move After Chat History'), () => bulkMoveTo(targetIds, 'after:chatHistory')],
            [Tx('Move to Bottom'), () => bulkMoveTo(targetIds, 'bottom')],
            [Tx('Group into Section…'), () => openGroupDialog(targetIds)],
            ...(() => { const Q = kit.ai?.quick, what = targetIds.filter(x => byId.get(x) && pm.isPromptToggleAllowed?.(byId.get(x)) !== false).map(p => ({ p })); if (!what.length || !Q?.can()) return []; const all = what.every(w => Q.has(w)); return [[all ? Tx('Take out of Quick settings') : Tx('Show in Quick settings'), () => what.forEach(w => Q.has(w) !== !all && Q.set(w, !all)), { off: readOnly }]]; })(),
            '-',
            [multi ? Tx('Copy {count} prompts to another preset…', { count: n }) : Tx('Copy to another preset…'), () => openMigrateDialog(targetIds), { cls: 'accent', off: readOnly }],
            !multi && [Tx('Copy Prompt JSON'), () => {
                try {
                    navigator.clipboard?.writeText?.(JSON.stringify(p, null, 2));
                    showToast(Tx('Copied JSON for "{name}".', { name: p.name || id }));
                } catch { showToast(Tx('Clipboard unavailable.'), { warn: true }); }
            }],
            '-',
            [multi ? Tx('Detach {count} from order', { count: n }) : Tx('Detach from order'), () => bulkDetach(targetIds), { cls: 'danger' }],
            own && [multi ? Tx('Delete {count} prompts', { count: n }) : Tx('Delete prompt'), () => bulkDelete(targetIds), { cls: 'danger', off: readOnly }],
        ], x, y);
    }

    // items as in the prompt editor: [words, run, { on, off, cls, more, peek }] | '-' | { head } | { field, done }
    // byKey: what had the focus, when it was opened with the keyboard
    function showMenu(items, x, y, byKey = null) {
        if (!ovUi) return;
        const menu = ovUi.ctxMenu;
        menuField = null;
        menu.replaceChildren(...items.filter(Boolean).map(it => {
            if (it === '-') return el('div', 'ctx-sep');
            if (it.head !== undefined) return el('div', 'ctx-hdr', it.head);
            if (it.field !== undefined) {
                const i = el('input', 'd-inp');
                i.value = it.field; i.setAttribute('data-guide', 'ui-plus-pe-versions'); i.setAttribute('aria-label', Tx('Name'));
                menuField = (keep, on) => { menuField = null; closeContextMenu(); it.done(keep ? i.value : null, on); };
                i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); menuField?.(true, true); } });
                return i;
            }
            const [text, run, { on: ticked, off, cls = '', more, peek } = {}] = it, b = el('button', `ctx-item${cls ? ` ${cls}` : ''}`, text);
            b.type = 'button'; b.disabled = Boolean(off); b.setAttribute('role', 'menuitem');
            b.setAttribute('data-guide', 'ui-plus-pm-ctx');
            if (ticked) b.setAttribute('aria-pressed', 'true');
            if (peek) b.title = peek.length > 600 ? `${peek.slice(0, 600)}…` : peek;
            b.addEventListener('click', () => { closeContextMenu(); run(); });
            if (!more) return b;
            const line = el('div', 'ctx-line'), dots = el('button', 'ctx-more', '⋯');
            dots.type = 'button'; dots.setAttribute('data-guide', 'ui-plus-pm-ctx'); dots.setAttribute('aria-label', Tx('More for {text}', { text }));
            dots.addEventListener('click', () => { closeContextMenu(); more(); });
            line.append(b, dots);
            return line;
        }));
        menu.hidden = false;
        ctxOpen = true;
        // Clamp to viewport
        const mw = menu.offsetWidth || 240;
        const mh = menu.offsetHeight || 300;
        menu.style.left = `${Math.max(8, Math.min(window.innerWidth - mw - 8, Math.round(x)))}px`;
        menu.style.top = `${Math.max(8, Math.min(window.innerHeight - mh - 8, Math.round(y)))}px`;
        const field = menu.querySelector('input');
        if (field) { field.focus(); field.select(); }
        else if (byKey) (menu.querySelector('.ctx-item[aria-pressed]') || menu.querySelector('.ctx-item:not(:disabled)'))?.focus();
        menuFrom = byKey;
        menu.onkeydown = e => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const all = [...menu.querySelectorAll('button:not(:disabled)')], i = all.indexOf(ovUi.ctxMenu.getRootNode().activeElement);
            if (!all.length) return;
            e.preventDefault(); e.stopPropagation();
            all[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + all.length) % all.length].focus();
        };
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
        for (const r of ovUi.migBackdrop.querySelectorAll('input[type="radio"]')) r.checked = r.value === migrateMode;
        ovUi.migBackdrop.querySelectorAll('select.mig-sel').forEach(s => { s.selectedIndex = 0; });
        ovUi.migRun.textContent = Tx('Copy');
        ovUi.migTitle.textContent = Tx('Copy a prompt to another preset|Copy {n} prompts to another preset', { n: list.length });
        migrateRegex = [];
        ovUi.migRegexRow.hidden = true; ovUi.migRegex.checked = true;
        ovUi.migBackdrop.hidden = false;
        await renderMigratePresets();
        await findRegexes(list);
        requestAnimationFrame(() => ovUi.migSearch.focus());
        return true;
    }

    // What a prompt's format looks like comes with it: without its regexes the other preset shows bare tags.
    async function findRegexes(ids) {
        const X = window.__stDesktopPromptRegex, data = await getPromptData(), scripts = data?.pm?.serviceSettings?.extensions?.regex_scripts;
        if (!X || !data || !Array.isArray(scripts) || !migrateOpen || migrateSourceIds !== ids) return;
        const body = p => p.content || window.NemoColdPrompts?.readBody?.(p) || '', all = [...data.byId.values()], links = X.linksIn(data.pm.serviceSettings.extensions, scripts, all), meant = X.asMeant(scripts, data.pm.serviceSettings.extensions), tied = X.ties(scripts, all, { text: body, links });
        migrateLinks = links;
        const of = X.tiesOfEach(scripts, tied, all.map(p => ({ identifier: p.identifier, marker: p.marker, content: body(p) })));
        // (one of a version that waits is off here and isn't meant to be)
        migrateRegex = scripts.map((s, i) => ({ s: meant[i], ids: of.get(s) })).filter(r => r.ids?.some(id => ids.includes(id)));
        ovUi.migRegexText.textContent = migrateRegex.length === 1 ? Tx('With its regex') : Tx('With the {migrateRegex} regexes that go with it|With the {migrateRegex} regexes that go with them', { n: ids.length, migrateRegex: migrateRegex.length });
        ovUi.migRegexRow.hidden = !migrateRegex.length;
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
            ovUi.migList.append(el('div', 'empty', Tx('No other Chat Completion presets found.')));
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
            right.append(el('span', 'badge', Tx('{count} prompts', { count: pCount })));
            if (colls.length) right.append(el('span', 'badge warn', Tx('{n} conflict|{n} conflicts', { n: colls.length })));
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

    // (the prompt editor lies above this list and its notices: it shows them itself)
    const tellEditor = (text, changed, undo) => window.dispatchEvent(new CustomEvent('stdesk:prompts-moved', { detail: { text, changed, undo } }));
    async function executeMigration() {
        if (!migrateTargetName || !migrateSourceIds.length || readOnly || !OPS) return false;
        const ctx = getCtx();
        const pmMgr = ctx?.getPresetManager?.('openai');
        const data = await getPromptData();
        if (!pmMgr || !data) {
            showToast(Tx('Preset manager unavailable.'), { warn: true });
            return false;
        }
        const targetObj = pmMgr.getCompletionPresetByName(migrateTargetName);
        if (!targetObj) {
            showToast(Tx('Target preset "{name}" not found.', { name: migrateTargetName }), { warn: true });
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
            showToast(Tx('Skipped all {skipped} colliding prompt(s) in "{name}".', { skipped: res.skipped.length, name: migrateTargetName }), { warn: true });
            return false;
        }

        // The regexes of the prompts that went over, behind those of their neighbours there.
        const leftOut = new Set(res.skipped.map(x => x.identifier)), came = new Set(migrateSourceIds.filter(id => !leftOut.has(id)));
        const takeRegex = ovUi.migRegex.checked ? migrateRegex.filter(r => r.ids.some(id => came.has(id))).map(r => r.s) : [];
        const own = data.pm.serviceSettings.extensions, came_ = window.__stDesktopPromptClip?.bring({ prompts: res.preset.prompts, order: OPS.getPresetOrderList(res.preset), extensions: res.preset.extensions }, { regexes: takeRegex, links: migrateLinks, versions: window.__stDesktopPromptVersions?.versionsIn(own, srcPrompts) || {} }, new Map([...res.added, ...res.overwritten].map(x => [x.from, x.identifier])), { newId: () => data.pm.getUuidv4(), replace: res.overwritten.length > 0 });
        const regexes = came_?.added || 0, allow = !!came_?.first; // (all versions go along, with the regexes that are only for them)
        if (came_ && came_.extensions !== res.preset.extensions) res.preset.extensions = came_.extensions;
        // (which of them don't go together: that goes along as well)
        const apart = window.__stDesktopPresetSettings?.carryApart?.(own, res.preset.extensions, res.preset.prompts.filter(p => came.has(p?.identifier)));
        if (apart) res.preset.extensions = apart;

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
        // (it had none, so nobody said no to them: they work there as they do here)
        const engine = allow ? await import('/scripts/extensions/regex/engine.js').catch(() => null) : null;
        const allowed = !!engine && engine.isPresetScriptsAllowed('openai', activePresetName()) && !engine.isPresetScriptsAllowed('openai', migrateTargetName);
        if (allowed) engine.allowPresetScripts('openai', migrateTargetName);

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

        const lastTarget = migrateTargetName;
        lastMigrationUndo = {
            targetName: migrateTargetName,
            prevTargetPreset: prevTargetClone,
            backupId: bak?.id || null,
            rel: bak?.rel || null,
            sourcePresetName,
            prevSourceOrder,
            movedIds,
            disallow: allowed ? () => engine.disallowPresetScripts('openai', lastTarget) : null,
        };
        closeMigrateDialog();
        const what = Tx('{n} prompt|{n} prompts', { n: totalChanged }), its = regexes ? Tx('{n} regex|{n} regexes', { n: regexes }) : '', skip = res.skipped.length ? ` ${Tx('({count} skipped)', { count: res.skipped.length })}` : '', words = { what, its, name: migrateTargetName, skip };
        const said = migrateMode === 'move' ? (its ? Tx('Moved {what} and copied {its} to "{name}"{skip}.', words) : Tx('Moved {what} to "{name}"{skip}.', words)) : its ? Tx('Copied {what} and {its} to "{name}"{skip}.', words) : Tx('Copied {what} to "{name}"{skip}.', words);
        if (!kit.parts.prompteditor?.getState?.().open) showToast(said, { undo: true, ms: 12000 }); // (the prompt editor says it itself)
        tellEditor(said, movedIds.length > 0, undoLastMigration);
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
                if (liveTarget) {
                    for (const k of Object.keys(liveTarget)) if (!(k in u.prevTargetPreset)) delete liveTarget[k]; // (its regexes, when it had none)
                    Object.assign(liveTarget, JSON.parse(JSON.stringify(u.prevTargetPreset)));
                }
            } catch { /* ignore */ }
        }
        u.disallow?.();
        if (u.movedIds.length) {
            const curName = activePresetName();
            if (u.sourcePresetName && curName !== u.sourcePresetName) {
                showToast(Tx('Restored "{name}", but skipped source restore (switched away from "{source}").', { name: u.targetName, source: u.sourcePresetName }), { warn: true });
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
        showToast(Tx('"{name}" is as it was.', { name: u.targetName }), { undo: false });
        tellEditor(Tx('"{name}" is as it was.', { name: u.targetName }), u.movedIds.length > 0);
        return true;
    }

    // ---- Build Overlay Host (Bulk Bar, Context Menu, Migration, Group Prompt) ----
    function buildOverlayHost() {
        if (ovHost) return;
        ovHost = document.createElement('div');
        ovHost.setAttribute(HOST_ATTR, PART);
        ovHost.setAttribute('data-stdesk-no-wheel', '1');
        // (SillyTavern closes the panel with the list when something outside it is pressed: ours belongs to it)
        for (const t of ['mousedown', 'touchstart']) ovHost.addEventListener(t, e => e.stopPropagation(), { passive: true });
        ovRoot = kit.shadow ? kit.shadow(ovHost) : ovHost.attachShadow({ mode: 'open' });
        const st = el('style');
        st.textContent = OVERLAY_CSS;

        // 1. Floating Bulk Action Bar
        const bulkBar = el('div', 'bulk-bar');
        bulkBar.hidden = true;
        const bulkCnt = el('span', 'bulk-cnt', Tx('0 selected'));
        const mkB = (lbl, fn, cls = '') => {
            const b = el('button', 'bbtn' + (cls ? ` ${cls}` : ''), lbl);
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-pm-bulk');
            b.addEventListener('click', fn);
            return b;
        };
        const bulkAll = mkB(Tx('All visible'), selectAllVisible);
        const bulkClear = mkB(Tx('Clear'), clearSelection);
        const bulkEn = mkB(Tx('Enable'), () => bulkSetEnabled([...selectedIds], 'enable'));
        const bulkDis = mkB(Tx('Disable'), () => bulkSetEnabled([...selectedIds], 'disable'));
        const bulkInv = mkB(Tx('Invert'), () => bulkSetEnabled([...selectedIds], 'invert'));

        const bulkMoveSel = el('select', 'bsel');
        bulkMoveSel.setAttribute('aria-label', Tx('Move selected prompts'));
        bulkMoveSel.setAttribute('data-guide', 'ui-plus-pm-bulk');
        for (const [v, l] of [['', Tx('Move to…')], ['top', Tx('Top')], ['before:chatHistory', Tx('Before Chat History')], ['after:chatHistory', Tx('After Chat History')], ['bottom', Tx('Bottom')]]) {
            const o = el('option', '', l); o.value = v; bulkMoveSel.append(o);
        }
        bulkMoveSel.addEventListener('change', () => {
            const v = bulkMoveSel.value;
            bulkMoveSel.value = '';
            if (v) bulkMoveTo([...selectedIds], v);
        });

        const bulkGrp = mkB(Tx('Group…'), () => openGroupDialog([...selectedIds]));
        const bulkMigrate = mkB(Tx('Copy to…'), () => openMigrateDialog([...selectedIds]), 'primary');
        const bulkDetachBtn = mkB(Tx('Detach'), () => bulkDetach([...selectedIds]), 'danger');
        const bulkDelBtn = mkB(Tx('Delete'), () => bulkDelete([...selectedIds]), 'danger');
        bulkBar.append(bulkCnt, bulkAll, bulkClear, bulkEn, bulkDis, bulkInv, bulkMoveSel, bulkGrp, bulkMigrate, bulkDetachBtn, bulkDelBtn);

        // 2. Toast
        const toast = el('div', 'toast');
        toast.hidden = true;
        const toastMsg = el('span', 'toast-msg', '');
        const toastUndo = el('button', 'bbtn primary', Tx('Undo'));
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

        // 5. Cross-Preset Migration Modal (17E.3)
        const migBackdrop = el('div', 'backdrop');
        migBackdrop.hidden = true;
        const migDialog = el('div', 'dialog narrow');
        migDialog.setAttribute('role', 'dialog');
        migDialog.setAttribute('aria-modal', 'true');
        const migHead = el('div', 'd-head');
        const migTitle = el('span', '', Tx('Copy prompts to another preset'));
        const migClose = el('button', 'd-close', '×');
        migClose.type = 'button';
        migClose.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migClose.addEventListener('click', closeMigrateDialog);
        migHead.append(migTitle, migClose);

        const migBody = el('div', 'd-body');
        const migSearch = el('input', 'd-inp');
        migSearch.type = 'text';
        migSearch.placeholder = Tx('Search target presets…');
        migSearch.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migSearch.addEventListener('input', () => { migrateSearch = migSearch.value; renderMigratePresets(); });

        const migList = el('div', 'mig-list');

        const migGrid = el('div', 'mig-grid');
        // Action mode (Copy vs Move)
        migGrid.append(el('span', 'mig-lbl', Tx('Action')));
        const modeRadios = el('div', 'mig-radios');
        for (const [val, lbl] of [['copy', Tx('Copy (keep in current)')], ['move', Tx('Move (copy & detach here)')]]) {
            const l = el('label');
            const inp = document.createElement('input');
            inp.type = 'radio'; inp.name = 'pm-mig-mode'; inp.value = val; inp.checked = val === 'copy';
            inp.setAttribute('data-guide', 'ui-plus-pm-migrate');
            inp.addEventListener('change', () => { if (inp.checked) { migrateMode = val; migRun.textContent = val === 'move' ? Tx('Move') : Tx('Copy'); } });
            l.append(inp, document.createTextNode(lbl));
            modeRadios.append(l);
        }
        migGrid.append(modeRadios);

        // Insert position
        migGrid.append(el('span', 'mig-lbl', Tx('Insert position')));
        const posSel = el('select', 'mig-sel');
        posSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        for (const [v, l] of [['end', Tx('End of prompt order')], ['start', Tx('Start of prompt order')], ['beforeChatHistory', Tx('Before Chat History')], ['afterChatHistory', Tx('After Chat History')], ['afterId', Tx('After a specific prompt…')]]) {
            const o = el('option', '', l); o.value = v; posSel.append(o);
        }
        posSel.addEventListener('change', () => {
            migratePos = posSel.value;
            ovUi.migAfterRow.hidden = migratePos !== 'afterId';
        });
        migGrid.append(posSel);

        const migAfterLbl = el('span', 'mig-lbl', Tx('After prompt'));
        const migAfterSel = el('select', 'mig-sel');
        migAfterSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migAfterSel.addEventListener('change', () => { migrateAfterId = migAfterSel.value; });
        const migAfterRow = el('div', 'mig-grid');
        migAfterRow.style.gridColumn = '1 / -1';
        migAfterRow.hidden = true;
        migAfterRow.append(migAfterLbl, migAfterSel);
        migGrid.append(migAfterRow);

        // Collision policy
        migGrid.append(el('span', 'mig-lbl', Tx('If name/ID exists')));
        const confSel = el('select', 'mig-sel');
        confSel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        for (const [v, l] of [['rename', Tx('Keep both (auto-rename)')], ['overwrite', Tx('Overwrite target prompt')], ['skip', Tx('Skip colliding prompt')]]) {
            const o = el('option', '', l); o.value = v; confSel.append(o);
        }
        confSel.addEventListener('change', () => { migrateConflict = confSel.value; });
        migGrid.append(confSel);

        const migRegexRow = el('label', 'mig-rx'), migRegex = document.createElement('input'), migRegexText = el('span');
        migRegex.type = 'checkbox'; migRegex.checked = true; migRegex.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migRegexRow.style.gridColumn = '1 / -1'; migRegexRow.hidden = true;
        migRegexRow.append(migRegex, migRegexText);
        migGrid.append(migRegexRow);

        migBody.append(migSearch, migList, migGrid);

        const migFoot = el('div', 'd-foot');
        migFoot.append(el('span', '', Tx('Target preset is backed up automatically (1-click Undo).')));
        const migBtns = el('div', 'd-foot-r');
        const migCancel = el('button', 'bbtn', Tx('Cancel'));
        migCancel.type = 'button';
        migCancel.setAttribute('data-guide', 'ui-plus-pm-migrate');
        migCancel.addEventListener('click', closeMigrateDialog);
        const migRun = el('button', 'bbtn primary', Tx('Copy'));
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
        const grpTitle = el('span', '', Tx('Group into section'));
        const grpClose = el('button', 'd-close', '×');
        grpClose.type = 'button';
        grpClose.setAttribute('data-guide', 'ui-plus-pm-section');
        grpClose.addEventListener('click', () => { grpBackdrop.hidden = true; });
        grpHead.append(grpTitle, grpClose);
        const grpBody = el('div', 'd-body');
        const grpInp = el('input', 'd-inp');
        grpInp.type = 'text';
        grpInp.placeholder = Tx('Section name (e.g. Core Rules, Thinking)…');
        grpInp.setAttribute('data-guide', 'ui-plus-pm-section');
        grpInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitGroupDialog(); } });
        grpBody.append(grpInp);
        const grpFoot = el('div', 'd-foot');
        grpFoot.append(el('span', '', Tx('Saved locally; never edits preset JSON.')));
        const grpBtns = el('div', 'd-foot-r');
        const grpCancel = el('button', 'bbtn', Tx('Cancel'));
        grpCancel.type = 'button';
        grpCancel.setAttribute('data-guide', 'ui-plus-pm-section');
        grpCancel.addEventListener('click', () => { grpBackdrop.hidden = true; });
        const grpOk = el('button', 'bbtn primary', Tx('Create'));
        grpOk.type = 'button';
        grpOk.setAttribute('data-guide', 'ui-plus-pm-section');
        grpOk.addEventListener('click', () => commitGroupDialog());
        grpBtns.append(grpCancel, grpOk);
        grpFoot.append(grpBtns);
        grpDialog.append(grpHead, grpBody, grpFoot);
        grpBackdrop.append(grpDialog);
        grpBackdrop.addEventListener('click', e => { if (e.target === grpBackdrop) grpBackdrop.hidden = true; });

        ovRoot.append(st, bulkBar, toast, ctxMenu, migBackdrop, grpBackdrop);
        document.body.append(ovHost);

        ovUi = {
            bulkBar, bulkCnt, bulkMigrate, migRegex, migRegexRow, migRegexText,
            toast, toastMsg, toastUndo,
            ctxMenu,
            migBackdrop, migTitle, migSearch, migList, migAfterRow, migAfterSel, migRun,
            grpBackdrop, grpTitle, grpInp,
        };
    }

    // ---- Global Interceptors (Esc, click-away, ST events) ----
    function bindGlobal() {
        const onMouseDown = e => {
            if (!on) return;
            if (ctxOpen) {
                const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
                if (!path.includes(ovUi?.ctxMenu)) { if (menuField) menuField(true, false); else closeContextMenu(); }
            }
        };

        window.addEventListener('mousedown', onMouseDown, true);
        kit.esc?.register('promptmgr', 75, () => {
            if (!on) return false;
            if (menuField) { menuField(false, true); return true; }
            if (ctxOpen) { const from = menuFrom; closeContextMenu(); if (from?.isConnected) from.focus(); return true; }
            if (ovUi && !ovUi.grpBackdrop.hidden) { ovUi.grpBackdrop.hidden = true; return true; }
            if (migrateOpen) { closeMigrateDialog(); return true; }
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
        clearSelection,
        openMigrateDialog,
        closeMigrateDialog,
        openContextMenu,
        say,
        closeContextMenu,
        openGroupDialog,
        sync: syncListDom,
        reloadGroups: async (notify = true) => {
            lastPresetKey = '';
            await loadPresetGroups(true);
            if (notify && kit.parts.prompteditor?.panelListOn?.()) {
                await kit.parts.prompteditor.reloadSections?.();
                return;
            }
            await syncListDom();
        },
        getState: () => ({
            on,
            readOnly,
            selectedCount: selectedIds.size,
            selectedIds: [...selectedIds],
            ctxOpen,
            migrateOpen,
            compact: !!groupState.compact,
            showCheckboxes: !!groupState.showCheckboxes,
            sectionCount: groupState.sections.length,
        }),
    };
})();
