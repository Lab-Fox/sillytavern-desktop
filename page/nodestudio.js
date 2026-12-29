// page/nodestudio.js — SillyTavern+ Batch 47: Calm 3-column Prompt Graph.
// Fixed layout: Left ("Comes from" + "Variables"), Center (3 sending stages top-to-bottom),
// Right ("What is chosen" + problems & 1-click repairs).
// Lines show ONLY for what is hovered or clicked (unless "Show all lines" is on).
// Disabled prompts fold into "+ N prompts that are off". Sections drag by their title to reorder.
// Zero startup cost: NO DOM until first open(). Legacy positions/reroutes/viewport/colors in
// <userData>/plus/prompt-studio.json are kept intact in the file, unused.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.nodestudio) return;

    const PG = window.__stDesktopPromptGraph;
    const HOST_ATTR = 'data-stdesk-part';
    const PART_NAME = 'nodestudio';
    const BODY_OPEN_CLASS = 'stdesk-nodestudio-open';
    const MAX_UNDO = 40;

    const el = (tag, cls, txt) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (txt !== undefined) n.textContent = txt;
        return n;
    };

    const CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            z-index: 5096;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13px;
            line-height: 1.4;
            color: var(--fg);
            --fg: var(--SmartThemeBodyColor, #e6e9f0);
            --base: var(--SmartThemeBlurTintColor, #17191f);
            --solid: color-mix(in srgb, var(--base) 97%, #000);
            --bg: color-mix(in srgb, var(--fg) 2%, var(--solid));
            --panel: color-mix(in srgb, var(--fg) 4%, var(--solid));
            --card: color-mix(in srgb, var(--fg) 7%, var(--solid));
            --card-hi: color-mix(in srgb, var(--fg) 12%, var(--solid));
            --line: color-mix(in srgb, var(--fg) 14%, transparent);
            --soft: color-mix(in srgb, var(--fg) 7%, transparent);
            --hi: var(--SmartThemeQuoteColor, #e18a24);
            --hi-soft: color-mix(in srgb, var(--hi) 18%, transparent);
            --ok: #38b29a;
            --err: #e05a6d;
            --err-soft: rgba(224, 90, 109, 0.16);
            --blue: #4f8fc9;
            --muted: color-mix(in srgb, var(--fg) 78%, var(--solid));
            --on-hi: #16120b;
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        button:disabled { opacity: 0.4; cursor: default; }

        .studio {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            pointer-events: auto;
            display: flex;
            flex-direction: column;
            background: var(--bg);
            color: var(--fg);
            overflow: hidden;
        }
        .studio.inside { position: absolute; width: 100%; height: 100%; }

        .topbar {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 7px;
            padding: 8px 14px;
            background: var(--panel);
            border-bottom: 1px solid var(--line);
            z-index: 5;
        }
        .brand { font-weight: 700; color: var(--hi); margin-right: 4px; white-space: nowrap; }
        .hint { font-size: 12px; color: var(--muted); white-space: nowrap; margin-right: auto; }
        .studio.inside .brand, .studio.inside .standalone-only { display: none; }
        .search {
            width: 190px;
            max-width: 30vw;
            height: 29px;
            padding: 0 10px;
            border-radius: 7px;
            border: 1px solid var(--line);
            background: var(--bg);
            font-size: 12.5px;
            outline: none;
        }
        .search:focus { border-color: var(--hi); }
        .tbtn {
            height: 29px;
            padding: 0 10px;
            border-radius: 7px;
            border: 1px solid var(--line);
            background: var(--soft);
            font-size: 12px;
            font-weight: 500;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .tbtn:hover:not(:disabled), .tbtn:focus-visible:not(:disabled) { border-color: var(--hi); background: color-mix(in srgb, var(--fg) 10%, transparent); outline: none; }
        .tbtn.on { border-color: var(--hi); background: var(--hi-soft); color: var(--fg); font-weight: 600; }
        .tbtn.warn { border-color: color-mix(in srgb, var(--err) 70%, transparent); background: var(--err-soft); color: color-mix(in srgb, var(--err) 18%, var(--fg)); }
        .tbtn.primary { border-color: var(--hi); background: var(--hi); color: var(--on-hi); font-weight: 600; }

        .cols {
            flex: 1 1 auto;
            min-height: 0;
            display: grid;
            grid-template-columns: 230px minmax(0, 1fr) 295px;
            position: relative;
            overflow: hidden;
        }
        .workspace {
            grid-column: 1 / 3;
            display: grid;
            grid-template-columns: 230px minmax(0, 1fr);
            min-height: 0;
            position: relative;
            overflow: hidden;
        }
        .col-left {
            min-height: 0;
            overflow-y: auto;
            padding: 14px 20px 18px 14px;
            border-right: 1px solid var(--line);
            background: var(--panel);
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .col-center {
            min-height: 0;
            overflow-y: auto;
            padding: 14px 18px 24px 26px;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .col-right {
            min-height: 0;
            overflow-y: auto;
            padding: 14px;
            border-left: 1px solid var(--line);
            background: var(--panel);
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .lines-svg {
            position: absolute;
            left: 0; top: 0;
            width: 100%; height: 100%;
            pointer-events: none;
            z-index: 3;
            overflow: visible;
        }

        .col-h {
            margin: 2px 0 2px;
            font-size: 12px;
            font-weight: 700;
            color: var(--fg);
            letter-spacing: 0.01em;
        }
        .col-h.mt { margin-top: 10px; }

        .src-card, .var-card {
            width: 100%;
            text-align: left;
            padding: 8px 11px;
            border-radius: 9px;
            border: 1px solid var(--line);
            background: var(--card);
            display: flex;
            flex-direction: column;
            gap: 2px;
            position: relative;
            z-index: 2;
        }
        .src-card:hover, .var-card:hover { background: var(--card-hi); border-color: color-mix(in srgb, var(--fg) 24%, transparent); }
        .src-card.active, .var-card.active { border-color: var(--hi); background: var(--hi-soft); }
        .src-card.lit, .var-card.lit { border-color: color-mix(in srgb, var(--hi) 75%, transparent); }
        .var-card { border-left: 3px solid var(--ok); cursor: grab; }
        .var-card.err { border-left-color: var(--err); border-color: color-mix(in srgb, var(--err) 75%, transparent); background: var(--err-soft); }
        .var-card.err small { color: color-mix(in srgb, var(--err) 18%, var(--fg)); }
        .src-card b, .var-card b { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .src-card small, .var-card small { font-size: 11.5px; color: var(--muted); }

        .stage {
            border: 1px solid var(--line);
            border-radius: 11px;
            background: color-mix(in srgb, var(--fg) 2%, transparent);
            padding: 10px 12px 12px;
            display: flex;
            flex-direction: column;
            gap: 7px;
        }
        .stage-hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 0 2px 3px;
            font-size: 12.5px;
        }
        .stage-hdr b { font-weight: 700; color: var(--fg); }
        .stage-hdr span { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }

        .frame-box {
            border: 1px solid color-mix(in srgb, var(--blue) 55%, transparent);
            border-radius: 10px;
            background: color-mix(in srgb, var(--blue) 7%, var(--card));
            padding: 8px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .frame-box.inchat {
            border-color: color-mix(in srgb, var(--ok) 55%, transparent);
            background: color-mix(in srgb, var(--ok) 7%, var(--card));
        }
        .frame-box.lost {
            border-style: dashed;
            border-color: color-mix(in srgb, var(--fg) 28%, transparent);
            background: color-mix(in srgb, var(--fg) 3%, transparent);
        }
        .frame-box.drop-over { outline: 2px dashed var(--hi); outline-offset: 2px; }
        .frame-hdr {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 2px 4px;
            cursor: grab;
            user-select: none;
        }
        .frame-hdr b { font-size: 12.5px; font-weight: 700; color: var(--fg); }
        .frame-cnt { font-size: 11px; padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--fg) 12%, transparent); color: var(--fg); }
        .frame-tip { margin-left: auto; font-size: 11px; color: var(--muted); }

        .node {
            width: 100%;
            min-height: 36px;
            padding: 6px 11px;
            border-radius: 8px;
            border: 1px solid var(--line);
            background: var(--card);
            display: flex;
            align-items: center;
            gap: 8px;
            text-align: left;
            cursor: pointer;
            position: relative;
            z-index: 2;
        }
        .node:hover { background: var(--card-hi); border-color: color-mix(in srgb, var(--fg) 24%, transparent); }
        .node.active { border-color: var(--hi); background: var(--hi-soft); }
        .node.lit { border-color: color-mix(in srgb, var(--hi) 75%, transparent); }
        .node.dim { opacity: 0.34; }
        .node.match { border-color: var(--hi); box-shadow: 0 0 0 1px var(--hi); }
        .node.off { opacity: 0.58; border-style: dashed; }
        .node.drop-over { box-shadow: 0 -2px 0 0 var(--hi); }
        .node-name { font-size: 12.5px; font-weight: 500; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .badges { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; max-width: 55%; overflow: hidden; }
        .badge {
            font-size: 10.5px;
            padding: 2px 7px;
            border-radius: 99px;
            background: color-mix(in srgb, var(--fg) 8%, transparent);
            color: var(--fg);
            white-space: nowrap;
        }
        .badge.char { border: 1px solid color-mix(in srgb, var(--hi) 60%, transparent); background: none; color: var(--fg); }
        .badge.persona { border: 1px solid color-mix(in srgb, var(--blue) 60%, transparent); background: none; color: var(--fg); }
        .badge.rbw { border: 1px solid color-mix(in srgb, var(--err) 75%, transparent); background: var(--err-soft); color: color-mix(in srgb, var(--err) 18%, var(--fg)); }

        .add-menu { position: absolute; z-index: 30; display: grid; gap: 4px; width: 280px; max-height: 60%; overflow: auto; padding: 8px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--fg) 18%, transparent); background: var(--card); box-shadow: 0 12px 30px rgba(0,0,0,0.5); }
        .add-menu[hidden] { display: none; }
        .add-menu small { padding: 6px 4px 0; }
        .sec-name { width: 200px; }
        .badge.depth { opacity: 0.85; }
        .node.drop-over.below { box-shadow: 0 2px 0 var(--hi); }
        .off-fold {
            width: 100%;
            min-height: 30px;
            padding: 4px 11px;
            border-radius: 7px;
            border: 1px dashed var(--line);
            background: transparent;
            color: var(--muted);
            font-size: 12px;
            text-align: left;
        }
        .off-fold:hover { color: var(--fg); border-color: color-mix(in srgb, var(--fg) 28%, transparent); background: var(--soft); }
        .off-group { display: flex; flex-direction: column; gap: 5px; }

        /* Right column */
        .sel-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--fg); overflow-wrap: anywhere; }
        .sel-sub { font-size: 12px; color: var(--muted); margin-top: -6px; }
        .link-list { display: flex; flex-direction: column; gap: 6px; }
        .link-item {
            width: 100%;
            text-align: left;
            padding: 7px 10px;
            border-radius: 8px;
            border: 1px solid color-mix(in srgb, var(--hi) 50%, transparent);
            background: var(--card);
            font-size: 12.5px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .link-item:hover { background: var(--hi-soft); border-color: var(--hi); }
        .link-item.plain { border-color: var(--line); }

        .prob-card {
            border: 1px solid var(--line);
            border-radius: 10px;
            background: var(--card);
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .prob-card.error { border-color: color-mix(in srgb, var(--err) 75%, transparent); background: var(--err-soft); }
        .prob-card b { font-size: 12.5px; font-weight: 700; }
        .prob-card p { margin: 0; font-size: 12px; color: var(--fg); }
        .prob-card .fix-btn {
            align-self: flex-start;
            height: 28px;
            padding: 0 12px;
            border-radius: 7px;
            background: var(--hi);
            color: var(--on-hi);
            font-weight: 600;
            font-size: 12px;
        }
        .prob-card .fix-btn:hover { filter: brightness(1.07); }

        .ins-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
        .ins-name {
            width: 100%;
            height: 30px;
            padding: 0 9px;
            border-radius: 7px;
            border: 1px solid var(--line);
            background: var(--bg);
            outline: none;
            font-weight: 600;
        }
        .ins-name:focus { border-color: var(--hi); }
        .ins-editor { flex: 1 1 240px; min-height: 200px; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; background: var(--bg); }
        .ins-fallback { width: 100%; min-height: 200px; border: 0; background: var(--bg); color: var(--fg); padding: 8px; font: 12.5px/1.45 Consolas, monospace; resize: vertical; outline: none; }

        .dry-bg {
            position: absolute;
            left: 0; top: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.58);
            z-index: 12;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 18px;
        }
        .dry-card {
            width: min(760px, 100%);
            max-height: 85%;
            display: flex;
            flex-direction: column;
            border-radius: 12px;
            border: 1px solid var(--line);
            background: var(--panel);
            overflow: hidden;
        }
        .dry-hdr { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid var(--line); }
        .dry-body { flex: 1 1 auto; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
        .dry-step { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; background: var(--card); font-size: 12px; }
        .dry-step pre { margin: 5px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 11.5px/1.4 Consolas, monospace; color: var(--fg); max-height: 110px; overflow: auto; }

        .toast {
            position: absolute;
            left: 50%; top: calc(100% - 46px);
            transform: translateX(-50%);
            padding: 6px 14px;
            border-radius: 8px;
            background: var(--card);
            border: 1px solid var(--line);
            box-shadow: 0 6px 20px rgba(0,0,0,0.5);
            font-size: 12.5px;
            z-index: 20;
            pointer-events: none;
        }

        @media (max-width: 1050px) {
            .cols { grid-template-columns: 195px minmax(0, 1fr) 245px; }
            .workspace { grid-template-columns: 195px minmax(0, 1fr); }
            .frame-tip { display: none; }
        }
    `;

    let on = false;
    let isOpen = false;
    let inside = false;
    let readOnly = false;
    let dirty = false;
    let showAllLines = false;
    let searchQuery = '';
    let selectedId = '';     // '__src_*' | 'var:*' | promptId | ''
    let hoveredId = '';      // '__src_*' | 'var:*' | promptId | ''
    let inspectedId = null;  // promptId currently open in right-hand editor
    let expandedOff = new Set(); // folded-off block ids currently expanded
    let dragPayload = null;  // { kind: 'prompt'|'section'|'var', ids, varType?, varName? }
    let activePresetName = '';
    let pmPromise = null;
    let studioState = { positions: {}, collapsed: {}, frames: [], reroutes: [], viewport: { x: 0, y: 0, zoom: 1 }, layers: { flow: true, vars: true, context: true }, hideUnusedSockets: false };
    let graph = null;
    let calm = null;
    let problems = [];
    let undoStack = [];
    let redoStack = [];
    let host = null;
    let root = null;
    let ui = null;
    let inspectorIde = null;
    let inspectorTextTimer = null;
    let lastPm = null;
    let saveLayoutTimer = null;
    let toastTimer = null;
    let lineRaf = 0;
    let keyOff = null;
    let resizeObs = null;

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    async function getPM() {
        if (window.__stDesktopPM) { lastPm = window.__stDesktopPM; return lastPm; }
        if (!pmPromise) pmPromise = import('/scripts/openai.js').then(m => m?.promptManager || null).catch(() => null);
        lastPm = await pmPromise;
        return lastPm;
    }
    function readBody(prompt) {
        if (!prompt) return '';
        if (typeof prompt.content === 'string') {
            if (prompt.content.length > 0) return prompt.content;
            try {
                if (typeof window.NemoColdPrompts?.readBody === 'function') {
                    const v = window.NemoColdPrompts.readBody(prompt);
                    if (typeof v === 'string') return v;
                }
            } catch { /* ignore */ }
            return prompt.content;
        }
        return '';
    }
    async function callStudioStore(op, ...args) {
        try { return await window.__stDesktopPlus?.studio?.(op, ...args); } catch { return null; }
    }
    async function callPromptMgrStore(op, ...args) {
        try { return await window.__stDesktopPlus?.promptmgr?.(op, ...args); } catch { return null; }
    }
    function getActivePresetName(pm) {
        try {
            const sel = document.querySelector('#settings_preset_openai');
            if (sel && sel.selectedOptions?.[0]?.textContent) return sel.selectedOptions[0].textContent.trim();
        } catch { /* ignore */ }
        return String(pm?.serviceSettings?.preset_name || 'Default');
    }
    function getOrderArr(pm) {
        if (!pm) return [];
        try {
            const arr = pm.getPromptOrderForCharacter?.(pm.activeCharacter);
            if (Array.isArray(arr)) return arr;
        } catch { /* ignore */ }
        const list = pm.serviceSettings?.prompt_order;
        if (!Array.isArray(list)) return [];
        const def = list.find(e => Number(e.character_id) === 100001) || list[0];
        return Array.isArray(def?.order) ? def.order : [];
    }
    function getLiveEnvVars() {
        const ctx = getCtx();
        return {
            user: ctx?.name1 || 'User',
            char: ctx?.name2 || 'Character',
            persona: document.querySelector('#persona_description')?.value || '',
            localVars: ctx?.chatMetadata?.variables && typeof ctx.chatMetadata.variables === 'object' ? { ...ctx.chatMetadata.variables } : {},
            globalVars: ctx?.extensionSettings?.variables?.global && typeof ctx.extensionSettings.variables.global === 'object' ? { ...ctx.extensionSettings.variables.global } : {},
            chatCount: Array.isArray(ctx?.chat) ? ctx.chat.length : 0,
        };
    }
    function showToast(msg) {
        if (!ui?.toast) return;
        ui.toast.textContent = msg;
        ui.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { if (ui?.toast) ui.toast.hidden = true; }, 2600);
    }

    // Typing: the text is in the preset at once, SillyTavern is told when the keys rest.
    let syncTimer = null;
    function syncSoon() { dirty = true; updateToolbar(); clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 350); }
    function syncNow() { if (!syncTimer) return; clearTimeout(syncTimer); syncTimer = null; if (lastPm) syncToSt(lastPm); }

    async function syncToSt(pm, { markDirty = true } = {}) {
        if (!pm) return;
        if (markDirty) dirty = true;
        try { pm.saveServiceSettings?.(); } catch { /* ignore */ }
        try {
            if (typeof window.NemoPromptRendering?.refresh === 'function') window.NemoPromptRendering.refresh();
            else pm.render?.(false);
        } catch { /* ignore */ }
        try { kit.parts.promptmgr?.sync?.(); } catch { /* ignore */ }
        updateToolbar();
    }

    function scheduleSaveLayout() {
        clearTimeout(saveLayoutTimer);
        saveLayoutTimer = setTimeout(() => {
            if (!activePresetName) return;
            // Preserves legacy positions, reroutes, viewport, and frame colors untouched (47.5).
            callStudioStore('saveStudio', activePresetName, studioState).catch(() => {});
        }, 260);
    }

    async function syncFramesToPromptMgr() {
        if (!activePresetName) return;
        const res = await callPromptMgrStore('loadGroups', activePresetName);
        const cur = res?.state || { compact: false, showCheckboxes: false, sections: [] };
        cur.sections = (studioState.frames || []).map(f => ({
            id: f.id,
            name: f.name,
            color: f.color,
            collapsed: !!f.collapsed,
            promptIds: [...(f.nodeIds || [])],
        }));
        await callPromptMgrStore('saveGroups', activePresetName, cur);
        try { await (kit.parts.promptmgr?.reloadGroups?.() || kit.parts.promptmgr?.sync?.()); } catch { /* ignore */ }
    }

    const framesFromSections = (sections, kept = []) => {
        const byId = new Map((kept || []).map(f => [f.id, f]));
        return (sections || []).map(s => {
            const old = byId.get(s.id);
            return {
                id: s.id,
                name: s.name || 'Section',
                color: s.color || old?.color || '#4f8fc9',
                collapsed: Boolean(s.collapsed),
                nodeIds: Array.isArray(s.promptIds) ? s.promptIds.map(String) : [],
                lostAt: old?.lostAt || null,
            };
        });
    };

    async function snapshotForUndo() {
        const pm = await getPM();
        if (!pm) return;
        takeTyped(); // (what was typed belongs to the state before)
        pushStep(pm);
    }
    const stateNow = pm => ({
        prompts: JSON.parse(JSON.stringify(pm.serviceSettings?.prompts || [])),
        order: JSON.parse(JSON.stringify(getOrderArr(pm))),
        studioState: JSON.parse(JSON.stringify(studioState)),
    });
    function pushStep(pm) {
        undoStack.push(stateNow(pm));
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        updateToolbar();
    }

    async function applySnapshot(snap) {
        const pm = await getPM();
        if (!pm || !snap) return;
        if (pm.serviceSettings) pm.serviceSettings.prompts = JSON.parse(JSON.stringify(snap.prompts));
        const order = getOrderArr(pm);
        order.length = 0;
        for (const it of snap.order) order.push({ ...it });
        studioState = JSON.parse(JSON.stringify(snap.studioState));
        await syncToSt(pm);
        await rebuildAndRender();
        scheduleSaveLayout();
        syncFramesToPromptMgr();
    }

    async function doUndo() {
        const pm = await getPM();
        if (!pm) return false;
        takeTyped();
        if (!undoStack.length) return false;
        redoStack.push(stateNow(pm));
        await applySnapshot(undoStack.pop());
        showToast(Tx('Undone'));
        return true;
    }

    async function doRedo() {
        if (!redoStack.length) return false;
        const pm = await getPM();
        if (!pm) return false;
        takeTyped();
        if (!redoStack.length) return false; // (typing made another way)
        undoStack.push(stateNow(pm));
        await applySnapshot(redoStack.pop());
        showToast(Tx('Redone'));
        return true;
    }

    async function rebuildAndRender({ keepInspectorEditor = false } = {}) {
        const pm = await getPM();
        if (!pm || !PG) return;
        const rawPrompts = (pm.serviceSettings?.prompts || []).map(p => ({ ...p, content: readBody(p) }));
        const order = getOrderArr(pm);
        const env = getLiveEnvVars();
        graph = PG.buildPromptGraph({ prompts: rawPrompts, order, chatVars: env.localVars, globalVars: env.globalVars });
        calm = PG.buildCalmGraphModel(graph, studioState.frames || [], { chatCount: env.chatCount, chatVars: env.localVars, globalVars: env.globalVars });
        problems = PG.analyzeGraphProblems(graph, calm);
        if (inspectedId && !graph.promptNodes.some(n => n.id === inspectedId)) inspectedId = null;
        if (ui && isOpen) {
            if (keepInspectorEditor && (!inspectedId || inspectorIde || ui.colRight.querySelector('.ins-editor'))) {
                renderLeft();
                renderCenter();
                const node = graph.promptNodes.find(n => n.id === inspectedId);
                const sub = ui.colRight.querySelector('.sel-sub');
                if (node && sub) sub.textContent = subText(node);
                applyHighlightClasses();
                scheduleRedrawLines();
            } else {
                renderAll();
            }
        }
        updateToolbar();
    }

    // ---- Focus / highlight helpers ----
    const activeFocusId = () => hoveredId || selectedId || '';
    function relatedSet(focusId) {
        if (!focusId || !calm) return null;
        const ids = new Set([focusId]);
        for (const c of calm.connections) {
            if (c.fromId === focusId) ids.add(c.toId);
            else if (c.toId === focusId) ids.add(c.fromId);
        }
        return ids;
    }

    function scheduleRedrawLines() {
        if (lineRaf) return;
        lineRaf = requestAnimationFrame(() => {
            lineRaf = 0;
            drawLines();
        });
    }

    function drawLines() {
        if (!ui?.linesSvg || !calm || !isOpen) return;
        const svg = ui.linesSvg;
        const wsRect = ui.workspace.getBoundingClientRect();
        if (wsRect.width < 10 || wsRect.height < 10) return;

        const focus = activeFocusId();
        const edges = showAllLines
            ? calm.connections
            : (focus ? calm.connections.filter(c => c.fromId === focus || c.toId === focus) : []);

        svg.textContent = '';
        if (!edges.length) return;

        const leftNodes = new Map();
        for (const n of ui.colLeft.querySelectorAll('[data-graph-id]')) leftNodes.set(n.dataset.graphId, n);
        const centerNodes = new Map();
        for (const n of ui.colCenter.querySelectorAll('.node[data-node-id]')) centerNodes.set(n.dataset.nodeId, n);

        const frag = document.createDocumentFragment();
        const ns = 'http://www.w3.org/2000/svg';
        for (const e of edges) {
            const aEl = leftNodes.get(e.fromId);
            const bEl = centerNodes.get(e.toId);
            if (!aEl || !bEl) continue;
            const ra = aEl.getBoundingClientRect();
            const rb = bEl.getBoundingClientRect();
            if (!ra.width || !rb.width) continue;
            const x1 = ra.right - wsRect.left;
            const y1 = ra.top + ra.height / 2 - wsRect.top;
            const x2 = rb.left - wsRect.left;
            const y2 = rb.top + rb.height / 2 - wsRect.top;
            // Skip lines far outside the visible viewport
            if ((y1 < -60 && y2 < -60) || (y1 > wsRect.height + 60 && y2 > wsRect.height + 60)) continue;
            const dx = Math.max(28, Math.abs(x2 - x1) * 0.48);
            const path = document.createElementNS(ns, 'path');
            path.setAttribute('d', `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`);
            path.setAttribute('fill', 'none');
            const color = e.warning ? '#e05a6d' : (e.kind === 'var' ? '#38b29a' : '#e18a24');
            path.setAttribute('stroke', color);
            path.setAttribute('stroke-width', showAllLines && !focus ? '1.3' : '2');
            path.setAttribute('stroke-opacity', showAllLines && !focus ? '0.32' : '0.92');
            if (e.warning) path.setAttribute('stroke-dasharray', '5 4');
            frag.appendChild(path);
        }
        svg.appendChild(frag);
    }

    function applyHighlightClasses() {
        if (!ui) return;
        const focus = activeFocusId();
        const rel = relatedSet(focus);
        const q = searchQuery.trim().toLowerCase();

        for (const c of ui.colLeft.querySelectorAll('[data-graph-id]')) {
            const id = c.dataset.graphId;
            c.classList.toggle('active', id === selectedId);
            c.classList.toggle('lit', !!rel && id !== selectedId && rel.has(id));
        }
        for (const n of ui.colCenter.querySelectorAll('.node[data-node-id]')) {
            const id = n.dataset.nodeId;
            n.classList.toggle('active', id === selectedId || id === inspectedId);
            n.classList.toggle('lit', !!rel && id !== selectedId && rel.has(id));
            const matches = q && (n.dataset.search || '').includes(q);
            n.classList.toggle('match', !!matches);
            n.classList.toggle('dim', !!q && !matches);
        }
        scheduleRedrawLines();
    }

    // ---- Rendering ----
    function renderAll() {
        if (!ui || !calm) return;
        renderLeft();
        renderCenter();
        renderRight();
        applyHighlightClasses();
        scheduleRedrawLines();
    }

    function renderLeft() {
        const frag = document.createDocumentFragment();
        frag.append(el('div', 'col-h', Tx('Comes from')));
        for (const s of calm.sources) {
            const b = el('button', 'src-card');
            b.type = 'button';
            b.dataset.graphId = s.id;
            b.append(el('b', '', s.name), el('small', '', s.subtitle));
            b.addEventListener('click', () => {
                selectedId = selectedId === s.id ? '' : s.id;
                inspectedId = null;
                closeInspectorEditor();
                renderRight();
                applyHighlightClasses();
            });
            b.addEventListener('pointerenter', () => { hoveredId = s.id; applyHighlightClasses(); });
            b.addEventListener('pointerleave', () => { if (hoveredId === s.id) { hoveredId = ''; applyHighlightClasses(); } });
            frag.append(b);
        }

        frag.append(el('div', 'col-h mt', Tx('Variables')));
        if (!calm.variables.length) {
            frag.append(el('small', '', Tx('None used in active prompts.')));
        } else {
            for (const v of calm.variables) {
                const b = el('button', `var-card${v.readBeforeWrite || v.undefinedVar ? ' err' : ''}`);
                b.type = 'button';
                b.draggable = !readOnly;
                b.dataset.graphId = v.id;
                b.title = Tx('Drag onto a prompt to insert it');
                b.append(el('b', '', v.kind === 'global' ? `$${v.name}` : v.name), el('small', '', v.summary));
                b.addEventListener('click', () => {
                    selectedId = selectedId === v.id ? '' : v.id;
                    inspectedId = null;
                    closeInspectorEditor();
                    renderRight();
                    applyHighlightClasses();
                });
                b.addEventListener('pointerenter', () => { hoveredId = v.id; applyHighlightClasses(); });
                b.addEventListener('pointerleave', () => { if (hoveredId === v.id) { hoveredId = ''; applyHighlightClasses(); } });
                b.addEventListener('dragstart', e => {
                    dragPayload = { kind: 'var', varType: v.kind, varName: v.name };
                    e.dataTransfer?.setData('text/plain', v.kind === 'global' ? `{{getglobalvar::${v.name}}}` : `{{getvar::${v.name}}}`);
                });
                b.addEventListener('dragend', () => { dragPayload = null; clearDropMarks(); });
                frag.append(b);
            }
        }
        ui.colLeft.replaceChildren(frag);
    }

    function clearDropMarks() {
        for (const x of ui?.colCenter?.querySelectorAll('.drop-over') || []) x.classList.remove('drop-over', 'below');
    }
    const inTheChat = node => node.depth !== null && node.depth !== undefined;
    const lowerHalf = (row, e) => { const r = row.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
    const rowOf = id => [...(ui?.colCenter?.querySelectorAll('.node[data-node-id]') || [])].find(n => n.dataset.nodeId === id);
    const offText = (n, shown) => (shown ? Tx('− {n} prompt that is off|− {n} prompts that are off', { n }) : Tx('+ {n} prompt that is off|+ {n} prompts that are off', { n }));

    function renderPromptRow(node, badges = []) {
        const row = el('div', `node${node.enabled === false ? ' off' : ''}`);
        row.dataset.nodeId = node.id;
        row.dataset.id = node.id;
        row.dataset.search = `${node.name || ''} ${node.rawContent ?? ''} ${node.id}`.toLowerCase();
        row.draggable = !readOnly && !inTheChat(node); // (its place in the chat is its depth, not its place here)
        row.tabIndex = 0;
        row.setAttribute('data-guide', 'ui-plus-studio-node');

        row.append(el('span', 'node-name', node.name || node.id));
        if (badges.length) {
            const bw = el('span', 'badges');
            for (const b of badges.slice(0, 3)) bw.append(el('span', `badge ${b.kind}`, b.text));
            row.append(bw);
        }

        row.addEventListener('click', () => {
            selectedId = node.id;
            openInspector(node.id);
            applyHighlightClasses();
        });
        row.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); }
            else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !inTheChat(node)) { e.preventDefault(); e.stopPropagation(); nudgePromptOrder(node.id, e.key === 'ArrowUp' ? -1 : 1).then(() => rowOf(node.id)?.focus()); }
            else if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'm') { e.preventDefault(); toggleMuteNodes([node.id]).then(() => rowOf(node.id)?.focus()); }
        });
        row.addEventListener('pointerenter', () => { hoveredId = node.id; applyHighlightClasses(); });
        row.addEventListener('pointerleave', () => { if (hoveredId === node.id) { hoveredId = ''; applyHighlightClasses(); } });

        row.addEventListener('dragstart', e => {
            dragPayload = { kind: 'prompt', ids: [node.id] };
            e.dataTransfer?.setData('text/plain', node.id);
        });
        row.addEventListener('dragend', () => { dragPayload = null; clearDropMarks(); });
        row.addEventListener('dragover', e => {
            if (!dragPayload || readOnly) return;
            if (dragPayload.kind !== 'var' && (dragPayload.ids.includes(node.id) || inTheChat(node))) return;
            if (dragPayload.kind === 'var' && node.marker) return;
            e.preventDefault();
            clearDropMarks();
            row.classList.add('drop-over');
            row.classList.toggle('below', dragPayload.kind !== 'var' && lowerHalf(row, e));
        });
        row.addEventListener('drop', async e => {
            if (!dragPayload || readOnly) return;
            e.preventDefault();
            const d = dragPayload;
            dragPayload = null;
            clearDropMarks();
            if (d.kind === 'var') {
                await insertVarReference(node.id, d.varType, d.varName);
            } else if (d.kind === 'prompt' || d.kind === 'section') {
                await moveIdsRelative(d.ids, node.id, lowerHalf(row, e) ? 'after' : 'before');
            }
        });
        return row;
    }

    function renderCenterItems(items) {
        const out = [];
        const q = searchQuery.trim().toLowerCase();
        for (const it of items) {
            if (it.kind === 'prompt') {
                out.push(renderPromptRow(it.node, it.badges));
            } else if (it.kind === 'folded-off') {
                const hasMatch = q && it.nodes.some(n => `${n.name} ${n.rawContent ?? ''}`.toLowerCase().includes(q));
                const isExp = expandedOff.has(it.id) || hasMatch;
                const toggle = el('button', 'off-fold', offText(it.count, isExp));
                toggle.type = 'button';
                toggle.dataset.foldId = it.id;
                toggle.addEventListener('click', () => {
                    if (expandedOff.has(it.id)) expandedOff.delete(it.id);
                    else expandedOff.add(it.id);
                    renderCenter();
                    applyHighlightClasses();
                });
                out.push(toggle);
                if (isExp) {
                    const grp = el('div', 'off-group');
                    for (const n of it.nodes) grp.append(renderPromptRow(n, []));
                    out.push(grp);
                }
            }
        }
        return out;
    }

    function renderCenter() {
        const frag = document.createDocumentFragment();
        for (const st of calm.stages) {
            const box = el('section', 'stage');
            box.dataset.stage = st.id;
            const hdr = el('div', 'stage-hdr');
            hdr.append(el('b', '', st.title), el('span', '', Tx('{tokens} tokens', { tokens: st.tokensEst.toLocaleString(Tx.locale) })));
            box.append(hdr);

            for (const blk of st.blocks) {
                if (blk.kind === 'orphan-section') {
                    const fb = el('div', 'frame-box lost');
                    fb.dataset.frameId = blk.frame.id;
                    const fh = el('div', 'frame-hdr');
                    fh.setAttribute('data-guide', 'ui-plus-studio-frame');
                    fh.append(el('b', '', blk.title), el('span', 'frame-cnt', '0'));
                    const rm = el('button', 'tbtn frame-tidy', Tx('Remove this section'));
                    rm.type = 'button';
                    rm.style.marginLeft = 'auto';
                    rm.addEventListener('click', async () => {
                        await snapshotForUndo();
                        studioState.frames = studioState.frames.filter(x => x.id !== blk.frame.id);
                        scheduleSaveLayout();
                        syncFramesToPromptMgr();
                        await rebuildAndRender();
                    });
                    fh.append(rm);
                    fb.append(fh, el('small', '', Tx("Its prompt isn't in this preset any more.")));
                    box.append(fb);
                } else if (blk.kind === 'section') {
                    const fb = el('div', `frame-box${blk.virtual ? ' inchat' : ''}`);
                    if (blk.frame?.id) fb.dataset.frameId = blk.frame.id;
                    const fh = el('div', 'frame-hdr');
                    fh.setAttribute('data-guide', 'ui-plus-studio-frame');
                    fh.draggable = !readOnly && !blk.virtual && naming !== blk.frame?.id;
                    fh.append(blk.frame && naming === blk.frame.id ? nameField(blk.frame) : el('b', '', blk.title));
                    if (blk.frame && !readOnly) fh.addEventListener('dblclick', () => { naming = blk.frame.id; renderCenter(); applyHighlightClasses(); });
                    if (blk.subtitle) fh.append(el('small', '', blk.subtitle));
                    else fh.append(el('span', 'frame-cnt', String(blk.activeCount)));
                    fh.append(el('span', 'frame-tip', blk.virtual ? Tx('their place is their depth') : Tx('drag the title to move all')));
                    fh.addEventListener('dragstart', e => {
                        dragPayload = { kind: 'section', ids: blk.memberIds };
                        e.dataTransfer?.setData('text/plain', blk.title);
                    });
                    fh.addEventListener('dragend', () => { dragPayload = null; clearDropMarks(); });
                    fh.addEventListener('dragover', e => {
                        if (!dragPayload || readOnly || dragPayload.kind === 'var' || blk.virtual) return;
                        if (dragPayload.ids.some(id => blk.memberIds.includes(id))) return;
                        e.preventDefault();
                        clearDropMarks();
                        fb.classList.add('drop-over');
                    });
                    fh.addEventListener('drop', async e => {
                        if (!dragPayload || readOnly || dragPayload.kind === 'var') return;
                        e.preventDefault();
                        const d = dragPayload;
                        dragPayload = null;
                        clearDropMarks();
                        await moveIdsRelative(d.ids, blk.memberIds[0], 'before', d.kind === 'prompt' ? blk.frame?.id : ''); // (a prompt dropped on the title goes into the section)
                    });
                    fb.append(fh, ...renderCenterItems(blk.items));
                    box.append(fb);
                } else {
                    for (const nodeEl of renderCenterItems([blk])) box.append(nodeEl);
                }
            }
            frag.append(box);
        }
        ui.colCenter.replaceChildren(frag);
    }

    // The title of a section, being written
    function nameField(frame) {
        const inp = el('input', 'ins-name sec-name');
        inp.type = 'text'; inp.value = frame.name; inp.setAttribute('aria-label', Tx('Name of the section'));
        const done = async keep => {
            if (naming !== frame.id) return;
            naming = '';
            const name = inp.value.trim();
            if (keep && name && name !== frame.name) { await snapshotForUndo(); const f = studioState.frames.find(x => x.id === frame.id); if (f) f.name = name; scheduleSaveLayout(); syncFramesToPromptMgr(); await rebuildAndRender(); } else { renderCenter(); applyHighlightClasses(); }
        };
        inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
        inp.addEventListener('blur', () => setTimeout(() => { if (inp.isConnected) done(true); }, 0)); // (drawn anew: the new field goes on)
        setTimeout(() => { if (inp.isConnected) { inp.focus(); inp.select(); } }, 0);
        return inp;
    }

    // ---- The text of the chosen prompt ----
    // editing: { id, preset, seen (what the editor held when we last looked), stepped }. Only what was typed is written, into the prompt it
    // was typed for: the preset or the prompt may have been changed elsewhere meanwhile.
    let editing = null, naming = '';
    const livePrompt = id => lastPm?.serviceSettings?.prompts?.find(x => x.identifier === id) || null;
    function typed(text) {
        if (!editing || readOnly || text === editing.seen || editing.preset !== getActivePresetName(lastPm)) return false;
        const p = livePrompt(editing.id);
        if (!p || p.marker) return false;
        editing.seen = text;
        if (!editing.stepped) { editing.stepped = true; pushStep(lastPm); }
        p.content = text;
        syncSoon();
        clearTimeout(inspectorTextTimer);
        inspectorTextTimer = setTimeout(() => { inspectorTextTimer = null; rebuildAndRender({ keepInspectorEditor: true }); }, 250);
        return true;
    }
    // The last keys, when the editor hasn't told them yet
    function takeTyped() { const val = inspectorIde?.getValue?.(); if (typeof val === 'string') typed(val); if (editing) editing.stepped = false; }
    function closeInspectorEditor({ drop = false } = {}) {
        if (!drop) takeTyped();
        const pending = inspectorTextTimer;
        clearTimeout(inspectorTextTimer); inspectorTextTimer = null;
        if (inspectorIde) { try { inspectorIde.destroy?.(); } catch { /* ignore */ } inspectorIde = null; }
        editing = null;
        if (!drop) syncNow(); else { clearTimeout(syncTimer); syncTimer = null; }
        if (pending && isOpen && !drop) setTimeout(() => { if (isOpen && !inspectorTextTimer) rebuildAndRender({ keepInspectorEditor: true }); }, 0); // (tokens and lines of the one just left)
    }

    function renderProblemCards(list, into) {
        for (const p of list) {
            const card = el('div', `prob-card${p.severity === 'error' ? ' error' : ''}`);
            card.dataset.problemId = p.id;
            card.append(el('b', '', p.title), el('p', '', p.detail));
            if (p.repairLabel && !readOnly) {
                const btn = el('button', 'fix-btn', p.repairLabel);
                btn.type = 'button';
                btn.addEventListener('click', () => applyProblemRepair(p.id));
                card.append(btn);
            }
            into.append(card);
        }
    }

    const subText = node => [{ system: Tx('System'), user: Tx('User'), assistant: Tx('Assistant') }[node.role] || node.role || Tx('System'), Tx('~{tokens} tokens', { tokens: node.tokensEst }), inTheChat(node) ? Tx('in the chat, depth {depth}', { depth: node.depth }) : Tx('number {number}', { number: node.orderNum }), node.triggers?.length ? Tx('only for: {names}', { names: node.triggers.join(', ') }) : ''].filter(Boolean).join(' · ');
    const allowed = (what, id) => { const p = livePrompt(id); try { return !p || typeof lastPm?.[what] !== 'function' || lastPm[what](p) !== false; } catch { return true; } };
    function renderRight() {
        if (!ui) return;
        closeInspectorEditor();
        const frag = document.createDocumentFragment();
        const byId = new Map((graph?.promptNodes || []).map(n => [n.id, n]));

        if (inspectedId && byId.has(inspectedId)) {
            const node = byId.get(inspectedId);
            const nameInp = el('input', 'ins-name');
            nameInp.type = 'text';
            nameInp.value = node.name || '';
            nameInp.disabled = readOnly;
            nameInp.setAttribute('aria-label', Tx('Prompt name'));
            nameInp.addEventListener('change', async () => {
                const pm = await getPM();
                const p = pm?.serviceSettings?.prompts?.find(x => x.identifier === node.id);
                if (!p || p.name === nameInp.value) return;
                await snapshotForUndo();
                p.name = nameInp.value;
                await syncToSt(pm);
                await rebuildAndRender();
            });
            frag.append(nameInp, el('div', 'sel-sub', subText(node)));

            const row = el('div', 'ins-row');
            const sw = el('button', `tbtn${node.enabled ? ' on' : ''}`, node.enabled ? Tx('On') : Tx('Off'));
            sw.type = 'button';
            sw.disabled = readOnly || !allowed('isPromptToggleAllowed', node.id);
            if (!readOnly && sw.disabled) sw.title = Tx('SillyTavern needs this one: it is always on.');
            sw.addEventListener('click', () => toggleMuteNodes([node.id], sw));
            const dup = el('button', 'tbtn', Tx('Duplicate'));
            dup.type = 'button';
            dup.disabled = readOnly || !!node.marker;
            dup.addEventListener('click', () => duplicatePromptNode(node.id));
            const up = el('button', 'tbtn', '↑');
            up.type = 'button';
            up.title = Tx('Move up');
            up.disabled = readOnly || inTheChat(node);
            up.addEventListener('click', () => nudgePromptOrder(node.id, -1));
            const dn = el('button', 'tbtn', '↓');
            dn.type = 'button';
            dn.title = Tx('Move down');
            dn.disabled = readOnly || inTheChat(node);
            dn.addEventListener('click', () => nudgePromptOrder(node.id, 1));
            row.append(sw, dup, up, dn);
            if (allowed('isPromptDeletionAllowed', node.id)) {
                const del = el('button', 'tbtn', Tx('Take out'));
                del.type = 'button';
                del.disabled = readOnly;
                del.title = Tx('Out of the list. It stays in the preset: "+ Prompt" brings it back. Delete it for good in the list.');
                del.addEventListener('click', () => deletePromptNode(node.id));
                row.append(del);
            }
            if (inside && kit.parts.prompteditor?.setView) {
                const inList = el('button', 'tbtn', Tx('Open in the list'));
                inList.type = 'button';
                inList.title = Tx('Role, place, versions and regexes of this prompt');
                inList.addEventListener('click', () => kit.parts.prompteditor.setView('list'));
                row.append(inList);
            }
            row.setAttribute('data-guide', 'ui-plus-studio-ins');
            frag.append(row);

            const edHost = el('div', 'ins-editor');
            const live = livePrompt(node.id), body = live ? readBody(live) : (node.rawContent ?? '');
            const saveBody = text => typed(text);
            editing = node.marker ? null : { id: node.id, preset: activePresetName, seen: body, stepped: false };
            const mine = editing;
            const idePart = kit.parts?.ide;
            if (typeof idePart?.createEditor === 'function' && !node.marker) {
                Promise.resolve(idePart.createEditor({
                    mountEl: edHost,
                    initialText: body,
                    title: node.name || node.id,
                    quiet: true, // (its tools come with Ctrl+F and the right-click menu; the column is narrow)
                    onChange: nextText => { if (editing === mine) saveBody(nextText); },
                })).then(inst => {
                    if (editing !== mine || !edHost.isConnected) { try { inst?.destroy?.(); } catch {} return; }
                    inspectorIde = inst;
                    const v = inst.getValue?.();
                    if (typeof v === 'string' && mine.seen === body) mine.seen = v; // (it writes line ends its own way: that is no typing)
                }).catch(() => {
                    const ta = el('textarea', 'ins-fallback');
                    ta.setAttribute('aria-label', Tx('Prompt text'));
                    ta.value = body;
                    ta.disabled = readOnly;
                    ta.addEventListener('input', () => saveBody(ta.value));
                    edHost.replaceChildren(ta);
                });
            } else {
                const ta = el('textarea', 'ins-fallback');
                ta.setAttribute('aria-label', Tx('Prompt text'));
                ta.value = node.marker ? Tx('(Built-in SillyTavern marker — text comes from your card, persona, lorebook, or chat.)') : body;
                ta.disabled = readOnly || !!node.marker;
                if (!node.marker) ta.addEventListener('input', () => saveBody(ta.value));
                edHost.append(ta);
            }
            frag.append(edHost);

            const relatedProbs = problems.filter(p => p.targetIds.includes(node.id));
            if (relatedProbs.length) renderProblemCards(relatedProbs, frag);
        } else if (selectedId.startsWith('__src_')) {
            const src = calm.sources.find(s => s.id === selectedId);
            if (src) {
                frag.append(el('h3', 'sel-title', src.name), el('div', 'sel-sub', Tx('Goes into {n} prompt|Goes into {n} prompts', { n: src.count })));
                const list = el('div', 'link-list');
                for (const pid of src.promptIds) {
                    const n = byId.get(pid);
                    if (!n) continue;
                    const item = el('button', 'link-item', n.name || pid);
                    item.type = 'button';
                    item.addEventListener('click', () => {
                        selectedId = pid;
                        openInspector(pid);
                        scrollCenterToPrompt(pid);
                        applyHighlightClasses();
                    });
                    list.append(item);
                }
                if (!src.promptIds.length) list.append(el('small', '', Tx('Not used by any active prompt.')));
                frag.append(list);

                const relProbs = problems.filter(p => p.targetIds.includes(src.id) || p.targetIds.some(id => src.promptIds.includes(id)));
                if (relProbs.length) renderProblemCards(relProbs, frag);
            }
        } else if (selectedId.startsWith('var:')) {
            const v = calm.variables.find(x => x.id === selectedId);
            if (v) {
                frag.append(el('h3', 'sel-title', v.kind === 'global' ? `$${v.name}` : v.name), el('div', 'sel-sub', v.summary));
                const list = el('div', 'link-list');
                for (const pid of v.writers) {
                    const b = el('button', 'link-item plain', Tx('Set in: {name}', { name: byId.get(pid)?.name || pid }));
                    b.type = 'button';
                    b.addEventListener('click', () => { selectedId = pid; openInspector(pid); scrollCenterToPrompt(pid); applyHighlightClasses(); });
                    list.append(b);
                }
                for (const pid of v.readers) {
                    const b = el('button', 'link-item', Tx('Read in: {name}', { name: byId.get(pid)?.name || pid }));
                    b.type = 'button';
                    b.addEventListener('click', () => { selectedId = pid; openInspector(pid); scrollCenterToPrompt(pid); applyHighlightClasses(); });
                    list.append(b);
                }
                frag.append(list);
                const relProbs = problems.filter(p => p.targetIds.includes(v.id));
                if (relProbs.length) renderProblemCards(relProbs, frag);
            }
        } else {
            frag.append(el('h3', 'sel-title', problems.length ? Tx('{n} thing to check|{n} things to check', { n: problems.length }) : Tx('Looks good')));
            if (!problems.length) {
                frag.append(el('div', 'sel-sub', Tx('Click any source, variable, or prompt to inspect it and see its lines.')));
            } else {
                renderProblemCards(problems, frag);
            }
        }

        ui.colRight.replaceChildren(frag);
    }

    function scrollCenterToPrompt(id) {
        if (!ui?.colCenter) return;
        for (const el_ of ui.colCenter.querySelectorAll('.node[data-node-id]')) {
            if (el_.dataset.nodeId === id) { el_.scrollIntoView?.({ block: 'nearest' }); break; }
        }
    }

    function updateToolbar() {
        if (!ui) return;
        ui.linesBtn.classList.toggle('on', showAllLines);
        ui.linesBtn.setAttribute('aria-pressed', String(showAllLines));
        ui.undoBtn.disabled = !undoStack.length;
        ui.redoBtn.disabled = !redoStack.length;
        ui.addBtn.disabled = readOnly;
        ui.secBtn.disabled = readOnly;
        ui.probBtn.hidden = problems.length === 0;
        ui.probBtn.textContent = Tx('{n} issue|{n} issues', { n: problems.length });
        ui.saveBtn.disabled = readOnly || !dirty;
    }

    // ---- Actions ----
    async function moveIdsRelative(dragIds, targetId, position = 'before', into = '') {
        if (readOnly || !PG) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        const next = PG.reorderBlocksOrder(order, dragIds, targetId, position);
        const frames = framesAfterMove(next, dragIds, into);
        if (JSON.stringify(next) === JSON.stringify(order) && !frames) return false;
        await snapshotForUndo();
        order.length = 0;
        for (const it of next) order.push(it);
        if (frames) { studioState.frames = frames; scheduleSaveLayout(); syncFramesToPromptMgr(); }
        await syncToSt(pm);
        await rebuildAndRender();
        showToast(dragIds.length > 1 ? Tx('Moved {count} prompts', { count: dragIds.length }) : Tx('Updated order'));
        return true;
    }

    // A prompt that is dragged out of a section leaves it, one dropped between two of a section is in it: the rule of the list.
    function framesAfterMove(next, ids, into) {
        const rule = window.__stDesktopPromptEditor?.sectionsAfterMove, frames = studioState.frames || [];
        let secs = frames.map(f => ({ id: f.id, promptIds: [...(f.nodeIds || [])] }));
        if (into) secs = secs.map(s => ({ ...s, promptIds: s.id === into ? next.map(o => o.identifier).filter(id => ids.includes(id) || s.promptIds.includes(id)) : s.promptIds.filter(id => !ids.includes(id)) }));
        else if (rule) secs = rule(secs, next, ids);
        const out = frames.map((f, i) => ({ ...f, nodeIds: secs[i].promptIds })).filter((f, i) => f.nodeIds.length || !(frames[i].nodeIds || []).length);
        return JSON.stringify(out) === JSON.stringify(frames) ? null : out;
    }

    async function reorderSection(frameId, targetId, position = 'before') {
        const f = studioState.frames.find(x => x.id === frameId);
        if (!f || !Array.isArray(f.nodeIds) || !f.nodeIds.length) return false;
        return moveIdsRelative(f.nodeIds, targetId, position);
    }

    async function reorderPromptAfter(sourceId, targetId) {
        return moveIdsRelative([targetId], sourceId, 'after');
    }

    async function nudgePromptOrder(nodeId, delta) {
        if (readOnly || !nodeId) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        const idx = order.findIndex(o => o.identifier === nodeId);
        if (idx < 0) return false;
        const nextIdx = Math.max(0, Math.min(order.length - 1, idx + delta));
        if (nextIdx === idx) return false;
        await snapshotForUndo();
        const [item] = order.splice(idx, 1);
        order.splice(nextIdx, 0, item);
        const frames = framesAfterMove(order, [nodeId], '');
        if (frames) { studioState.frames = frames; scheduleSaveLayout(); syncFramesToPromptMgr(); }
        await syncToSt(pm);
        await rebuildAndRender();
        return true;
    }

    async function insertVarReference(targetId, varType, varName) {
        if (readOnly || !targetId) return false;
        const pm = await getPM();
        const p = pm?.serviceSettings?.prompts?.find(x => x.identifier === targetId);
        if (!p || p.marker) return false;
        const macro = varType === 'global' ? `{{getglobalvar::${varName}}}` : `{{getvar::${varName}}}`;
        await snapshotForUndo();
        p.content = `${readBody(p)}${readBody(p) ? '\n' : ''}${macro}`;
        await syncToSt(pm);
        await rebuildAndRender();
        showToast(Tx('Inserted {macro}', { macro }));
        return true;
    }

    async function toggleMuteNodes(ids, from = null) {
        if (readOnly || !ids?.length) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        const targets = order.filter(o => ids.includes(o.identifier) && allowed('isPromptToggleAllowed', o.identifier));
        if (!targets.length) return false;
        const anyOn = targets.some(o => o.enabled !== false), more = anyOn ? null : await kit.parts?.prompteditor?.rivals?.(targets.map(o => o.identifier), from);
        if (more === null && !anyOn) return false; // (one that is on doesn't go with it, and it was left as it is)
        await snapshotForUndo();
        more?.also?.();
        for (const o of targets) if (!more?.skip.includes(o.identifier)) o.enabled = !anyOn;
        for (const o of order) if (more?.off.includes(o.identifier)) o.enabled = false;
        await syncToSt(pm);
        await rebuildAndRender();
        return true;
    }

    async function setMarkerEnabled(markerId, enabled) {
        if (readOnly || !markerId) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        const entry = order.find(o => o.identifier === markerId);
        if (!entry && !(enabled && pm.serviceSettings?.prompts?.some(p => p.identifier === markerId))) return false;
        await snapshotForUndo();
        if (entry) entry.enabled = !!enabled;
        else {
            // What describes somebody stands before the chat; the chat before the last instructions.
            const at = order.findIndex(o => o.identifier === (markerId === 'chatHistory' ? 'jailbreak' : 'chatHistory'));
            order.splice(at < 0 ? order.length : at, 0, { identifier: markerId, enabled: true });
        }
        await syncToSt(pm);
        await rebuildAndRender();
        return true;
    }

    async function applyProblemRepair(problemId) {
        if (readOnly) return false;
        const p = problems.find(x => x.id === problemId);
        if (!p?.repair) return false;
        const r = p.repair;
        if (r.action === 'move-before') {
            return moveIdsRelative([r.moveId], r.beforeId, 'before');
        }
        if (r.action === 'mute-prompt') {
            return toggleMuteNodes([r.promptId]);
        }
        if (r.action === 'enable-or-add-slot') {
            const pm = await getPM();
            if (!pm) return false;
            if (r.markerId && pm.serviceSettings?.prompts?.some(x => x.identifier === r.markerId)) {
                const ok = await setMarkerEnabled(r.markerId, true);
                if (ok) showToast(Tx('Added {slot}', { slot: r.slot }));
                return ok;
            }
            const macro = `{{${r.slot}}}`;
            await addNewPromptNode('system', { name: r.slot[0].toUpperCase() + r.slot.slice(1), content: macro });
            return true;
        }
        return false;
    }

    async function addNewPromptNode(template = 'system', custom = null) {
        if (readOnly) return null;
        const pm = await getPM();
        if (!pm?.serviceSettings) return null;
        await snapshotForUndo();
        const id = `stdesk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const tpls = {
            system: { name: 'New Prompt', role: 'system', content: '' },
            setvar: { name: 'Set Variable', role: 'system', content: '{{setvar::mood::calm}}' },
            depth: { name: 'In-Chat Prompt', role: 'system', content: '', injection_position: 1, injection_depth: 4, injection_order: 100 },
        };
        const base = tpls[template] || tpls.system;
        const obj = {
            identifier: id,
            name: custom?.name || base.name,
            role: custom?.role || base.role,
            content: custom?.content ?? base.content,
            system_prompt: false,
            marker: false,
            enabled: true,
            injection_position: base.injection_position || 0,
            injection_depth: base.injection_depth ?? 4,
            injection_order: base.injection_order ?? 100,
            injection_trigger: [],
            forbid_overrides: false,
        };
        pm.serviceSettings.prompts ||= [];
        pm.serviceSettings.prompts.push(obj);
        getOrderArr(pm).push({ identifier: id, enabled: true });
        selectedId = id;
        inspectedId = id;
        await syncToSt(pm);
        await rebuildAndRender();
        showToast(Tx('Added "{name}"', { name: obj.name }));
        return id;
    }

    async function duplicatePromptNode(id) {
        if (readOnly || !id) return null;
        const pm = await getPM();
        const orig = pm?.serviceSettings?.prompts?.find(x => x.identifier === id);
        if (!orig || orig.marker) return null;
        await snapshotForUndo();
        const copyId = `stdesk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const copy = JSON.parse(JSON.stringify(orig));
        copy.identifier = copyId;
        copy.name = `${orig.name || id} (Copy)`;
        copy.content = readBody(orig);
        pm.serviceSettings.prompts.push(copy);
        const order = getOrderArr(pm);
        const idx = order.findIndex(o => o.identifier === id);
        order.splice(idx >= 0 ? idx + 1 : order.length, 0, { identifier: copyId, enabled: true });
        kit.parts.prompteditor?.doubled?.(id, copyId);
        selectedId = copyId;
        inspectedId = copyId;
        await syncToSt(pm);
        await rebuildAndRender();
        showToast(Tx('Duplicated "{name}"', { name: orig.name || id }));
        return copyId;
    }

    async function deletePromptNode(id) {
        if (readOnly || !id) return false;
        const pm = await getPM();
        if (!pm?.serviceSettings?.prompts) return false;
        const orig = pm.serviceSettings.prompts.find(x => x.identifier === id);
        if (!orig || !allowed('isPromptDeletionAllowed', id)) { showToast(Tx('SillyTavern needs this one. It can be switched off.')); return false; }
        await snapshotForUndo();
        const order = getOrderArr(pm);
        const idx = order.findIndex(o => o.identifier === id);
        if (idx >= 0) order.splice(idx, 1);
        for (const f of studioState.frames) f.nodeIds = (f.nodeIds || []).filter(x => x !== id);
        if (inspectedId === id) inspectedId = null;
        if (selectedId === id) selectedId = '';
        await syncToSt(pm);
        await rebuildAndRender();
        scheduleSaveLayout();
        syncFramesToPromptMgr();
        showToast(Tx('"{name}" is out of the list. "+ Prompt" brings it back.', { name: orig.name || id }));
        return true;
    }

    async function createFrameFromSelection(name) {
        if (readOnly) return null;
        const target = inspectedId || (selectedId && !selectedId.startsWith('__') && !selectedId.startsWith('var:') ? selectedId : '');
        if (!target) { showToast(Tx('Choose the first prompt of the section, then click + Section.')); return null; }
        const label = String(name || 'New section').trim() || 'New section';
        await snapshotForUndo();
        const id = `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
        studioState.frames = studioState.frames.map(f => ({ ...f, nodeIds: (f.nodeIds || []).filter(x => x !== target) })).filter(f => f.nodeIds.length);
        studioState.frames.push({ id, name: label, color: '#4f8fc9', collapsed: false, nodeIds: [target] });
        naming = id;
        scheduleSaveLayout();
        syncFramesToPromptMgr();
        await rebuildAndRender();
        return id;
    }

    async function openInspector(id) {
        if (!id || !graph?.promptNodes?.some(n => n.id === id)) return false;
        inspectedId = id;
        selectedId = id;
        renderRight();
        applyHighlightClasses();
        return true;
    }
    function closeInspector() {
        inspectedId = null;
        closeInspectorEditor();
        renderRight();
        applyHighlightClasses();
    }

    function openDryRunPreview() {
        if (!ui || !graph || !PG) return;
        const env = getLiveEnvVars();
        const compiled = PG.compileDryRunStack({ graph, env, previewFn: window.__stDesktopIdeLang?.safeDryRunPreview || null });
        ui.dryBody.textContent = '';
        for (const step of (compiled.steps || []).filter(s => s.enabled)) {
            const box = el('div', 'dry-step');
            box.append(el('b', '', `#${step.orderNum} · ${step.name}`));
            box.append(el('pre', '', String(step.resolvedText || '').slice(0, 4000) || (graph.promptNodes.find(n => n.id === step.id)?.marker ? Tx('(comes from your card, persona, lorebook or chat)') : Tx('(empty)'))));
            ui.dryBody.append(box);
        }
        ui.dryBg.hidden = false;
    }

    // A new prompt, or one that is in the preset but not in the list
    function openAddMenu(btn) {
        if (!ui.addMenu.hidden) { ui.addMenu.hidden = true; return; }
        const listed = new Set(getOrderArr(lastPm).map(o => o.identifier)), missing = (lastPm?.serviceSettings?.prompts || []).filter(p => p.identifier && !listed.has(p.identifier));
        if (!missing.length) { addNewPromptNode('system'); return; }
        const item = (text, run) => { const b = el('button', 'link-item plain', text); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.addEventListener('click', () => { ui.addMenu.hidden = true; run(); }); return b; };
        ui.addMenu.replaceChildren(item(Tx('New prompt'), () => addNewPromptNode('system')), el('small', '', Tx('In the preset, but not in the list')), ...missing.map(p => item(p.name || p.identifier, () => bringBack(p.identifier))));
        ui.addMenu.style.left = `${btn.offsetLeft}px`; ui.addMenu.style.top = `${btn.offsetTop + btn.offsetHeight + 4}px`;
        ui.addMenu.hidden = false;
        ui.addMenu.querySelector('button')?.focus();
    }
    async function bringBack(id) {
        const pm = await getPM(), order = getOrderArr(pm);
        if (readOnly || order.some(o => o.identifier === id)) return false;
        await snapshotForUndo();
        order.push({ identifier: id, enabled: true });
        selectedId = inspectedId = id;
        await syncToSt(pm);
        await rebuildAndRender();
        scrollCenterToPrompt(id);
        return true;
    }

    function setShowAllLines(next) {
        showAllLines = Boolean(next);
        updateToolbar();
        scheduleRedrawLines();
    }

    // ---- Build UI lazily ----
    function buildHost() {
        if (host?.isConnected) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART_NAME);
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
        const style = el('style', '', CSS);

        const studio = el('div', 'studio');
        studio.hidden = true;

        const topbar = el('div', 'topbar');
        const brand = el('span', 'brand', Tx('Graph'));
        const hint = el('span', 'hint', Tx('Click something: only its lines are shown'));
        const search = el('input', 'search');
        search.type = 'search';
        search.placeholder = Tx('Find prompt or variable…');
        search.setAttribute('aria-label', Tx('Find prompt or variable'));
        search.addEventListener('input', () => {
            searchQuery = search.value;
            renderCenter();
            applyHighlightClasses();
        });
        topbar.setAttribute('data-guide', 'ui-plus-studio-tool');
        const addBtn = el('button', 'tbtn', Tx('+ Prompt'));
        addBtn.type = 'button';
        addBtn.addEventListener('click', () => openAddMenu(addBtn));
        const secBtn = el('button', 'tbtn', Tx('+ Section'));
        secBtn.type = 'button';
        secBtn.addEventListener('click', () => createFrameFromSelection('New section'));
        const dryBtn = el('button', 'tbtn', Tx('Dry run'));
        dryBtn.type = 'button';
        dryBtn.addEventListener('click', () => openDryRunPreview());
        const probBtn = el('button', 'tbtn warn', Tx('0 issues'));
        probBtn.type = 'button';
        probBtn.hidden = true;
        probBtn.addEventListener('click', () => {
            selectedId = '';
            inspectedId = null;
            closeInspectorEditor();
            renderRight();
            applyHighlightClasses();
        });
        const linesBtn = el('button', 'tbtn', Tx('Show all lines'));
        linesBtn.type = 'button';
        linesBtn.setAttribute('aria-pressed', 'false');
        linesBtn.addEventListener('click', () => setShowAllLines(!showAllLines));
        const undoBtn = el('button', 'tbtn', Tx('Undo'));
        undoBtn.type = 'button';
        undoBtn.addEventListener('click', () => doUndo());
        const redoBtn = el('button', 'tbtn', Tx('Redo'));
        redoBtn.type = 'button';
        redoBtn.addEventListener('click', () => doRedo());
        const saveBtn = el('button', 'tbtn primary standalone-only', Tx('Save'));
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', async () => {
            const pm = await getPM();
            try { await pm?.saveServiceSettings?.(); dirty = false; showToast(Tx('Saved')); updateToolbar(); } catch { showToast(Tx('Save failed')); }
        });
        const closeBtn = el('button', 'tbtn standalone-only', Tx('Close'));
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', () => close());

        topbar.append(brand, hint, search, addBtn, secBtn, dryBtn, probBtn, linesBtn, undoBtn, redoBtn, saveBtn, closeBtn);

        const cols = el('div', 'cols');
        const workspace = el('div', 'workspace');
        const colLeft = el('div', 'col-left');
        colLeft.setAttribute('data-guide', 'ui-plus-studio-source');
        const colCenter = el('div', 'col-center');
        colCenter.setAttribute('data-guide', 'ui-plus-studio-node');
        const linesSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        linesSvg.setAttribute('class', 'lines-svg');
        linesSvg.setAttribute('aria-hidden', 'true');
        workspace.append(colLeft, colCenter, linesSvg);
        const colRight = el('div', 'col-right');
        colRight.setAttribute('data-guide', 'ui-plus-studio-ins');
        cols.append(workspace, colRight);

        colLeft.addEventListener('scroll', scheduleRedrawLines, { passive: true });
        colCenter.addEventListener('scroll', scheduleRedrawLines, { passive: true });
        colCenter.addEventListener('click', e => {
            if (e.target === colCenter || e.target.classList?.contains('stage')) {
                selectedId = '';
                inspectedId = null;
                closeInspectorEditor();
                renderRight();
                applyHighlightClasses();
            }
        });

        const dryBg = el('div', 'dry-bg');
        dryBg.setAttribute('data-guide', 'ui-plus-studio-tool');
        dryBg.hidden = true;
        dryBg.addEventListener('click', e => { if (e.target === dryBg) dryBg.hidden = true; });
        const dryCard = el('div', 'dry-card');
        const dryHdr = el('div', 'dry-hdr');
        dryHdr.append(el('b', '', Tx('Dry run (read-only preview)')));
        const dryClose = el('button', 'tbtn', Tx('Close'));
        dryClose.type = 'button';
        dryClose.addEventListener('click', () => { dryBg.hidden = true; });
        dryHdr.append(dryClose);
        const dryBody = el('div', 'dry-body');
        dryCard.append(dryHdr, dryBody);
        dryBg.append(dryCard);

        const toast = el('div', 'toast');
        toast.hidden = true;

        const addMenu = el('div', 'add-menu');
        addMenu.hidden = true;
        addMenu.setAttribute('role', 'menu');
        studio.append(topbar, cols, dryBg, addMenu, toast);
        root.append(style, studio);
        document.body.append(host);

        resizeObs = new ResizeObserver(scheduleRedrawLines);
        resizeObs.observe(workspace);

        ui = {
            studio, topbar, search, addBtn, secBtn, dryBtn, probBtn, linesBtn, undoBtn, redoBtn, saveBtn,
            workspace, colLeft, colCenter, colRight, linesSvg,
            dryBg, dryBody, addMenu, toast,
        };
    }

    function attachKeys() {
        kit.esc?.register('nodestudio', 80, () => {
            if (!isOpen) return false;
            if (!ui.dryBg.hidden) { ui.dryBg.hidden = true; return true; }
            if (!ui.addMenu.hidden) { ui.addMenu.hidden = true; ui.addBtn.focus(); return true; }
            if (inside) return false; // prompteditor handles Escape
            close();
            return true;
        });
        const onKey = e => {
            if (!isOpen) return;
            const t = e.composedPath()[0];
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z' && !t?.matches?.('input, textarea, .cm-content')) {
                e.preventDefault();
                doRedo();
            } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !t?.matches?.('input, textarea, .cm-content')) {
                e.preventDefault();
                doUndo();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !t?.matches?.('input, textarea, .cm-content')) {
                e.preventDefault();
                doRedo();
            }
        };
        window.addEventListener('keydown', onKey, true);
        const onShortcut = e => { if (isOpen && e.detail?.action === 'search') { ui.search.focus(); ui.search.select(); } }; // Ctrl+F (page/shell.js)
        window.addEventListener('stdesk:nodestudio-shortcut', onShortcut);
        const away = e => { if (isOpen && !ui.addMenu.hidden && !e.composedPath().some(n => n === ui.addMenu || n === ui.addBtn)) ui.addMenu.hidden = true; };
        window.addEventListener('pointerdown', away, true);
        const ctx = getCtx(), es = ctx?.eventSource, et = ctx?.eventTypes || ctx?.event_types || {}, evs = [et.OAI_PRESET_CHANGED_AFTER, et.PRESET_CHANGED].filter(Boolean);
        for (const ev of evs) es?.on?.(ev, onPresetChanged);
        keyOff = () => {
            window.removeEventListener('stdesk:nodestudio-shortcut', onShortcut);
            window.removeEventListener('pointerdown', away, true);
            for (const ev of evs) es?.removeListener?.(ev, onPresetChanged);
            kit.esc?.unregister('nodestudio');
            window.removeEventListener('keydown', onKey, true);
        };
    }

    // Another preset (chosen elsewhere): nothing of the one before may get into it.
    async function onPresetChanged() {
        if (!isOpen) return;
        closeInspectorEditor({ drop: true });
        undoStack = []; redoStack = []; naming = ''; dirty = false;
        const pm = await getPM(), at = inspectedId;
        activePresetName = getActivePresetName(pm);
        await loadState();
        if (!isOpen) return;
        await rebuildAndRender();
        if (at && inspectedId !== at) { selectedId = ''; renderRight(); applyHighlightClasses(); }
    }
    async function loadState() {
        const name = activePresetName, [stRes, pmRes] = await Promise.all([callStudioStore('loadStudio', name), callPromptMgrStore('loadGroups', name)]);
        if (name !== activePresetName) return;
        const loaded = stRes?.state || { positions: {}, collapsed: {}, frames: [], reroutes: [], viewport: { x: 0, y: 0, zoom: 1 }, layers: { flow: true, vars: true, context: true }, hideUnusedSockets: false };
        if (Array.isArray(pmRes?.state?.sections)) loaded.frames = framesFromSections(pmRes.state.sections, loaded.frames); // (none there: none here)
        studioState = loaded;
    }

    async function open({ inside: target = null, find = '' } = {}) {
        if (!on || !PG) return false;
        buildHost();
        inside = Boolean(target);
        const home = inside ? target.getRootNode().host : document.body;
        if (host.parentNode !== home) home.append(host);
        if (inside) {
            host.slot = target.dataset.slot || '';
            host.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:0';
        } else {
            host.removeAttribute('slot');
            host.style.cssText = '';
        }
        ui.studio.classList.toggle('inside', inside);

        const pm = await getPM();
        activePresetName = getActivePresetName(pm);
        dirty = false;
        undoStack = [];
        redoStack = [];
        searchQuery = '';
        if (ui.search) ui.search.value = '';
        selectedId = '';
        hoveredId = '';
        inspectedId = null;

        naming = '';
        await loadState();
        if (keyOff) { keyOff(); keyOff = null; } // (opened again without being closed)

        isOpen = true;
        ui.studio.hidden = false;
        ui.dryBg.hidden = true;
        ui.addMenu.hidden = true;
        document.body.classList.add(BODY_OPEN_CLASS);
        attachKeys();

        await rebuildAndRender();
        if (find && graph?.promptNodes?.some(n => n.id === find)) {
            selectedId = find;
            inspectedId = find;
            renderRight();
            applyHighlightClasses();
            scrollCenterToPrompt(find);
        }
        scheduleRedrawLines();
        return true;
    }

    function close() {
        if (!isOpen) return;
        closeInspectorEditor();
        isOpen = false;
        if (ui) {
            ui.studio.hidden = true;
            ui.dryBg.hidden = true;
        }
        document.body.classList.remove(BODY_OPEN_CLASS);
        if (keyOff) { keyOff(); keyOff = null; }
        scheduleSaveLayout();
    }

    const tools = () => (!ui || !isOpen ? [] : [
        [Tx('Show all lines'), () => setShowAllLines(!showAllLines), { on: showAllLines }],
        [Tx('Dry run preview'), () => openDryRunPreview()],
    ]);

    function enable(cfg) {
        if (!PG) return 'not possible: prompt graph helpers missing';
        readOnly = !!cfg?.readOnly;
        if (on) return 'on';
        on = true;
        return 'on';
    }
    function configure(cfg) {
        readOnly = !!cfg?.readOnly;
        if (ui && isOpen) updateToolbar();
        return on ? 'on' : 'off';
    }
    function disable() {
        if (!on) return;
        on = false;
        close();
        clearTimeout(saveLayoutTimer);
        clearTimeout(toastTimer);
        if (lineRaf) { cancelAnimationFrame(lineRaf); lineRaf = 0; }
        resizeObs?.disconnect();
        resizeObs = null;
        inside = false;
        if (host) { host.remove(); host = null; root = null; ui = null; }
        graph = null;
        calm = null;
        problems = [];
    }

    kit.parts.nodestudio = {
        enable,
        configure,
        disable,
        isOn: () => on,
        open,
        close,
        tools,
        isSuggesting: () => !!inspectedId && !!inspectorIde?.root?.querySelector?.('.cm-tooltip-autocomplete'),
        openInspector,
        closeInspector,
        openDryRunPreview,
        addNewPromptNode,
        createFrameFromSelection,
        duplicatePromptNode,
        toggleMuteNodes,
        deletePrompt: deletePromptNode,
        setMarkerEnabled,
        nudgePromptOrder,
        insertVarReference,
        reorderPromptAfter,
        reorderSection,
        applyProblemRepair,
        setShowAllLines,
        doUndo,
        doRedo,
        getState: () => ({
            on,
            open: isOpen,
            mode: 'calm',
            domMounted: Boolean(host),
            preset: activePresetName,
            dirty,
            showAllLines,
            selectedId,
            inspectedId,
            inspectorOpen: Boolean(inspectedId && isOpen),
            dryRunOpen: Boolean(ui && !ui.dryBg.hidden),
            nodeCount: graph?.nodes?.length || 0,
            promptCount: graph?.promptNodes?.length || 0,
            edgeCount: calm?.connections?.length || 0,
            frameCount: (studioState.frames || []).length,
            problemCount: problems.length,
            foldedOffCount: calm?.foldedOffCount || 0,
            undoLen: undoStack.length,
            redoLen: redoStack.length,
            contextCoverage: graph?.contextCoverage || [],
        }),
    };
})();
