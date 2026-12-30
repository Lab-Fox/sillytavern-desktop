// page/presets.js — SillyTavern+ preset library (Batch 14). Put into
// SillyTavern's page by pagekit.js while the SillyTavern+ setting is on; adds
// nothing while off. Clicking any of SillyTavern's own preset pickers opens
// this library instead (the picker stays in the page and keeps working):
// search, starred, recent, folders, right-click menu, drag into folders,
// "Sort for me" (groups only by the preset names; no AI, nothing sent), a
// details pane and a prompt for unsaved changes. All UI lives in one host
// element on <body> with its own shadow root. Preset actions call
// SillyTavern's own manager functions or its own buttons.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.presets) return;

    const PART = 'presets';
    const HOST_ATTR = 'data-stdesk-part';
    const SELECTOR = 'select[data-preset-manager-for]';
    const KIND_LABEL = {
        openai: Tx('Chat completion presets'),
        textgenerationwebui: Tx('Text completion presets'),
        kobold: Tx('KoboldAI presets'),
        novel: Tx('NovelAI presets'),
        context: Tx('Context templates'),
        instruct: Tx('Instruct templates'),
        sysprompt: Tx('System prompts'),
        reasoning: Tx('Reasoning templates'),
    };
    const COLORS = ['#e06c75', '#e5c07b', '#98c379', '#56b6c2', '#61afef', '#c678dd', '#d19a66', '#abb2bf'];
    const CANCEL = Symbol('cancel');
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const tick = () => new Promise(r => setTimeout(r, 0));
    const normalizeKind = id => {
        const k = String(id || '').trim();
        return k === 'koboldhorde' ? 'kobold' : k;
    };

    let on = false;
    let host = null;
    let root = null;
    let ui = null;
    let built = false;

    // Picker state
    let open = false;
    let kind = '';
    let selectEl = null;
    let anchorEl = null;           // element the panel sits under (the chip that opened it)
    let names = [];
    let lib = { folders: [], presets: {}, order: null, orderUndo: null };
    let libs = new Map();          // kind -> last library seen
    let collapsed = new Map();     // kind -> Set of collapsed keys
    let collapsedReady = new Set();// kinds whose default collapse was applied
    let query = '';
    let selection = new Set();
    let anchorName = null;
    let activeName = null;         // row the details show / keyboard lands on
    let detailsName = null;
    let navNames = [];             // visible rows for keyboard, in order, unique
    let rowsByName = new Map();    // name -> [row el]
    let iconsByKind = new Map();   // kind -> Map(name -> dataUrl)
    let iconsLoaded = new Set();   // kinds whose icons were fetched from store
    let iconLoadJobs = new Map();  // kind -> Promise
    let bridgeBroken = false;

    // Dirty tracking
    let openaiMod = null;
    let openaiLoading = null;
    let utilsMod = null;

    // Drag state
    let drag = null;
    let suppressClickUntil = 0;

    // Menu state
    let menuState = null;
    let menuOutside = null;

    // Dialog state
    let dialogState = null;

    // Token caching for prompt rows
    let tokenCache = new Map();    // name -> Map(identifier -> count)
    let tokenJob = 0;

    // Listeners to remove on disable
    const docListeners = [];
    const winListeners = [];
    let eventSubs = [];
    let jqChange = null;

    // While the picker itself switches, saves, renames or deletes presets,
    // SillyTavern fires its own change events. Those must not count as a use
    // or start another refresh; each flow records what it did itself.
    let internalOps = 0;
    async function internal(fn) {
        internalOps++;
        try { return await fn(); }
        finally { if (internalOps > 0) internalOps--; }
    }

    const ctx = () => {
        try { return window.SillyTavern?.getContext?.() || null; } catch { return null; }
    };
    const eventTypes = () => {
        const c = ctx();
        return c?.eventTypes || c?.event_types || null;
    };
    const pm = (apiId = kind) => {
        const c = ctx();
        if (!c || typeof c.getPresetManager !== 'function') return null;
        const k = normalizeKind(apiId);
        try { return c.getPresetManager(k) || null; } catch { return null; }
    };
    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    };
    const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
    const cleanErr = e => String(e && e.message || e || 'unknown error').slice(0, 160);

    // ---- bridge to the app (pluspresets.js in the main process) ----
    let bridgeWarned = false;
    // undo: what a button "Undo" beside it does
    let warnTimer = 0, undoTimer = 0;
    function notify(text, ms = 4500, undo = null) {
        if (!ui?.warn) return;
        clearTimeout(undoTimer); clearTimeout(warnTimer);
        setText(ui.warn, text || '');
        ui.warn.hidden = !text;
        for (const b of ui.warnUndo.parentNode ? [ui.warnUndo] : []) b.remove();
        if (text && undo) { ui.warnUndo.onclick = () => { ui.warn.hidden = true; ui.warnUndo.remove(); undo(); }; ui.warn.after(ui.warnUndo); undoTimer = setTimeout(() => ui?.warnUndo.remove(), ms); }
        if (ms) warnTimer = setTimeout(() => { if (ui?.warn && ui.warn.textContent === text) { ui.warn.hidden = true; ui.warn.textContent = ''; } }, ms);
    }
    // In the window of presets when it is open, else as SillyTavern's own notices.
    function tell(text, undo = null) {
        if (open) { notify(text, undo ? 15000 : 6000, undo); return; }
        const t = window.toastr;
        if (undo) t?.success(Tx('Click here to undo.'), text, { timeOut: 15000, extendedTimeOut: 8000, onclick: undo, escapeHtml: true }); else t?.info(text, '', { escapeHtml: true });
    }
    function warnBridge(reason) {
        bridgeBroken = true;
        if (!bridgeWarned) {
            bridgeWarned = true;
            console.warn('[SillyTavern+] preset library bridge unavailable:', reason);
        }
        notify(Tx('The preset library could not be reached. Changes here are not saved.'), 0);
    }
    async function storeOp(op, ...args) {
        const b = window.__stDesktopPlus;
        if (!b || typeof b.call !== 'function') { warnBridge('no bridge'); return null; }
        try {
            const r = await b.call(op, ...args);
            if (r && typeof r === 'object' && r.error) { warnBridge(r.error); return null; }
            if (bridgeBroken) { bridgeBroken = false; if (ui) ui.warn.hidden = true; }
            return r;
        } catch (e) {
            warnBridge(cleanErr(e));
            return null;
        }
    }
    function kindSlice(folderLib, k) {
        // pluspresets.js stores one library per SillyTavern folder:
        //   { kinds: { openai: { folders, presets, order, orderUndo }, … } }
        // The page works on the slice for one kind.
        const slice = k && folderLib && folderLib.kinds && typeof folderLib.kinds === 'object'
            ? folderLib.kinds[k] : null;
        if (!slice || typeof slice !== 'object') return emptyLib();
        return {
            folders: Array.isArray(slice.folders) ? slice.folders : [],
            presets: slice.presets && typeof slice.presets === 'object' ? slice.presets : {},
            order: Array.isArray(slice.order) ? slice.order : null,
            orderUndo: slice.orderUndo && typeof slice.orderUndo === 'object' ? slice.orderUndo : null,
        };
    }
    function takeLib(res, k = kind) {
        const folderLib = res && res.lib && typeof res.lib === 'object' ? res.lib : null;
        if (!folderLib || !folderLib.kinds || typeof folderLib.kinds !== 'object') return false;
        const slice = kindSlice(folderLib, k);
        if (k) libs.set(k, slice);
        if (open && k === kind) lib = slice;
        return true;
    }

    const emptyLib = () => ({ folders: [], presets: {}, order: null, orderUndo: null });
    const metaOf = name => lib?.presets?.[name] || null;
    const folderById = id => lib?.folders?.find(f => f.id === id) || null;

    function ordered(list, order) {
        const arr = (Array.isArray(list) ? list : []).slice();
        if (!Array.isArray(order) || !order.length) return arr;
        const rank = new Map(order.map((n, i) => [n, i]));
        return arr.map((n, i) => ({ n, i, r: rank.has(n) ? rank.get(n) : Number.MAX_SAFE_INTEGER }))
            .sort((a, b) => (a.r - b.r) || (a.i - b.i)).map(x => x.n);
    }

    function readNames(sel) {
        if (!sel) return [];
        const out = [];
        for (const o of sel.options) {
            if (!o || o.value === 'gui') continue;
            const t = o.text;
            if (t && !out.includes(t)) out.push(t);
        }
        return out;
    }

    async function ensureOpenAI() {
        if (openaiMod) return openaiMod;
        if (!openaiLoading) {
            openaiLoading = import('/scripts/openai.js')
                .then(m => { openaiMod = m; return m; })
                .catch(e => { openaiLoading = null; throw e; });
        }
        return openaiLoading;
    }
    async function getUtils() {
        if (utilsMod) return utilsMod;
        try { utilsMod = await import('/scripts/utils.js'); } catch { utilsMod = null; }
        return utilsMod;
    }
    async function emitEvent(name, payload) {
        const et = eventTypes();
        const es = ctx()?.eventSource;
        if (!et || !es || !name) return;
        const key = et[name];
        if (!key) return;
        try { await es.emit(key, payload); } catch { /* extensions may throw */ }
    }
    async function waitOpenAIApplied() {
        try {
            const m = await ensureOpenAI();
            if (typeof m?.getPresetApplicationPromise === 'function') {
                await Promise.race([m.getPresetApplicationPromise().catch(() => {}), sleep(3000)]);
            }
        } catch { /* not loaded */ }
    }
    const stableJson = v => {
        if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
        if (v && typeof v === 'object') {
            return `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stableJson(v[k])).join(',')}}`;
        }
        return JSON.stringify(v);
    };
    async function waitUntil(fn, ms = 2000, step = 80) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            try { if (fn()) return true; } catch { /* try again */ }
            await sleep(step);
        }
        try { return !!fn(); } catch { return false; }
    }

    // ---- CSS inside the shadow root ----
    const CSS = `
        :host { all: initial; }
        *, *::before, *::after { box-sizing: border-box; }
        [hidden] { display: none !important; }
        .overlay { position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 30000; pointer-events: auto; }
        .panel {
            position: fixed; display: flex; flex-direction: column; overflow: hidden;
            width: min(380px, calc(100vw - 16px));
            max-height: min(580px, calc(100vh - 24px)); min-height: 200px;
            color: var(--SmartThemeBodyColor, #e8e8ea);
            background: var(--SmartThemeBlurTintColor, rgba(22, 22, 27, .97));
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22,22,27,.97)) 92%, #000));
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 10px;
            box-shadow: 0 14px 44px rgba(0, 0, 0, .55);
            font-family: inherit; font-size: inherit; line-height: 1.35;
        }
        button { font: inherit; color: inherit; background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; padding: 3px 7px; }
        button:hover { background: rgba(127, 127, 127, .22); }
        button:focus-visible, input:focus-visible, textarea:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--SmartThemeQuoteColor, #7aa2f7); outline-offset: -2px; }
        button:disabled { opacity: .45; cursor: default; }
        input, textarea, select { font: inherit; color: inherit; background: rgba(127, 127, 127, .14); border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 6px; }
        input[type="checkbox"] { accent-color: var(--SmartThemeQuoteColor, #7aa2f7); }
        .top { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 10px; border-bottom: 1px solid rgba(127, 127, 127, .28); }
        .kind-tabs { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; padding: 5px 10px; border-bottom: 1px solid rgba(127, 127, 127, .24); background: rgba(127, 127, 127, .08); }
        .kind-tab { height: 24px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--SmartThemeBorderColor, #555); font-size: 12px; font-weight: 600; opacity: .78; }
        .kind-tab:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .kind-tab.active { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); background: var(--SmartThemeQuoteColor, #e18a24); color: #14161c; }
        .search { flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 9px; }
        .close { font-size: 15px; padding: 3px 8px; }
        .bulk { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid rgba(127, 127, 127, .28); background: rgba(127, 127, 127, .12); flex-wrap: wrap; }
        .bulk-text { font-weight: 600; margin-right: 4px; }
        .bulk button { border-color: var(--SmartThemeBorderColor, #555); padding: 2px 8px; }
        .more { flex: 0 0 auto; width: 30px; height: 30px; padding: 0; line-height: 1; font-size: 17px; opacity: .85; }
        .more:hover { opacity: 1; }
        .row .more { width: 26px; height: 22px; visibility: hidden; }
        .row:hover .more, .row.active .more, .row .more:focus-visible { visibility: visible; }
        .main { flex: 1 1 auto; min-height: 0; display: flex; }
        .list { flex: 1 1 380px; min-width: 0; overflow-y: auto; overflow-x: hidden; padding: 6px 6px 10px; outline: none; user-select: none; }
        .details { flex: 0 0 340px; overflow-y: auto; padding: 10px 12px; border-left: 1px solid rgba(127, 127, 127, .28); }
        .warn { padding: 7px 12px; border-top: 1px solid rgba(127, 127, 127, .28); font-size: .9em; color: var(--SmartThemeEmColor, #f0b232); font-weight: 600; }
        .section { margin-top: 4px; }
        .sec-head { display: flex; align-items: center; gap: 6px; width: 100%; text-align: left; padding: 4px 6px; font-weight: 600; opacity: .86; font-size: .86em; text-transform: uppercase; letter-spacing: .04em; }
        .sec-head .sec-count { opacity: .65; font-weight: 400; margin-left: auto; }
        .chev { display: inline-block; width: 12px; text-align: center; opacity: .75; flex: 0 0 auto; }
        .folder-row { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 6px; cursor: pointer; }
        .folder-row:hover { background: rgba(127, 127, 127, .16); }
        .folder-row.child { padding-left: 22px; }
        .folder-row.drop-hover, .folder-row.drop-target { background: rgba(127, 162, 247, .28); outline: 1px dashed var(--SmartThemeQuoteColor, #7aa2f7); outline-offset: -2px; }
        .fdot { width: 10px; height: 10px; border-radius: 3px; flex: 0 0 auto; }
        .fname { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .fcount { opacity: .6; font-size: .85em; font-variant-numeric: tabular-nums; padding-right: 2px; }
        .row { display: flex; align-items: center; gap: 6px; padding: 4px 6px 4px 4px; border-radius: 6px; cursor: pointer; content-visibility: auto; contain-intrinsic-size: auto 28px; }
        .row.indent { padding-left: 26px; }
        .row.child-indent { padding-left: 44px; }
        .row:hover { background: rgba(127, 127, 127, .16); }
        .row.active, .row.kbd { background: rgba(127, 127, 127, .22); }
        .row.selected { background: rgba(127, 162, 247, .24); box-shadow: inset 2px 0 0 var(--SmartThemeQuoteColor, #7aa2f7); }
        .row.current .rname { font-weight: 700; }
        .row.dragging { opacity: .55; }
        .row.drop-before { box-shadow: inset 0 2px 0 var(--SmartThemeQuoteColor, #7aa2f7); }
        .row.drop-after { box-shadow: inset 0 -2px 0 var(--SmartThemeQuoteColor, #7aa2f7); }
        .star { flex: 0 0 auto; width: 22px; height: 22px; padding: 0; line-height: 1; font-size: 13px; color: inherit; opacity: 0.8; border: 0; }
        .star.on { color: var(--SmartThemeQuoteColor, #e5c07b); opacity: 1; }
        .row-ico { flex: 0 0 auto; width: 20px; height: 20px; border-radius: 4px; object-fit: cover; border: 1px solid rgba(127, 127, 127, .35); background: rgba(0, 0, 0, .2); }
        .rname { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .chip { flex: 0 0 auto; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .78em; opacity: .72; border: 1px solid rgba(127, 127, 127, .45); border-radius: 9px; padding: 0 6px; }
        .dot { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: var(--SmartThemeEmColor, #e5c07b); }
        .empty { padding: 14px 10px; opacity: .75; }
        .sec-empty { padding: 4px 10px 6px 24px; opacity: .6; font-size: .9em; }
        .d-empty { opacity: .65; padding: 6px 2px; }
        .d-hero { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 6px; }
        .d-ico-slot { position: relative; flex: 0 0 54px; width: 54px; height: 54px; border-radius: 8px; border: 1px dashed rgba(127, 127, 127, .48); background: rgba(127, 127, 127, .12); display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: pointer; padding: 0; }
        .d-ico-slot.has-ico { border-style: solid; border-color: var(--SmartThemeBorderColor, #555); background: rgba(0, 0, 0, .25); }
        .d-ico-slot.drag-over { border-color: var(--SmartThemeQuoteColor, #7aa2f7); box-shadow: 0 0 0 2px rgba(122, 162, 247, .35); }
        .d-ico-slot img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .d-ico-placeholder { font-size: 11px; opacity: .65; text-align: center; line-height: 1.15; padding: 3px; }
        .d-hero-meta { flex: 1 1 auto; min-width: 0; }
        .d-ico-btns { display: flex; align-items: center; gap: 5px; margin-top: 3px; flex-wrap: wrap; }
        .d-ico-btn { font-size: .78em; padding: 1px 6px; border-color: rgba(127, 127, 127, .42); opacity: .88; }
        .d-ico-btn:hover { opacity: 1; }
        .d-head { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
        .d-title { font-weight: 700; word-break: break-word; flex: 1 1 auto; min-width: 0; }
        .d-save { border-color: var(--SmartThemeBorderColor, #555); padding: 1px 8px; flex: 0 0 auto; }
        .d-folder { display: flex; align-items: center; gap: 5px; font-size: .88em; opacity: .85; margin-bottom: 4px; }
        .d-usage { font-size: .82em; opacity: .65; margin-bottom: 8px; }
        .d-stats { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; font-size: .9em; margin-bottom: 8px; }
        .d-stats .k { opacity: .68; }
        .d-stats .v { font-variant-numeric: tabular-nums; text-align: right; }
        .d-prompts { margin: 6px 0 8px; border-top: 1px solid rgba(127, 127, 127, .25); padding-top: 6px; }
        .d-prompts h4 { margin: 0 0 4px; font-size: .86em; text-transform: uppercase; letter-spacing: .04em; opacity: .75; }
        .prow { display: flex; align-items: center; gap: 5px; padding: 1px 0; font-size: .88em; }
        .prow input { flex: 0 0 auto; margin: 0; }
        .prow .pname { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .prow .ptok { flex: 0 0 auto; opacity: .6; font-variant-numeric: tabular-nums; font-size: .86em; }
        .prow.off .pname { opacity: .5; }
        .d-note-label { display: block; font-size: .82em; opacity: .7; margin: 6px 0 3px; }
        .d-note { width: 100%; resize: vertical; min-height: 36px; padding: 4px 6px; display: block; }
        .d-preview { margin: 6px 0; padding: 6px 8px; border-radius: 6px; background: rgba(127, 127, 127, .12); font-size: .82em; white-space: pre-wrap; word-break: break-word; max-height: 160px; overflow: auto; opacity: .88; }
        .d-actions { margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap; }
        .d-use { font-size: .9em; border-color: var(--SmartThemeBorderColor, #555); padding: 3px 10px; }
        .cmp-ico { width: 18px; height: 18px; border-radius: 4px; object-fit: cover; flex: 0 0 auto; vertical-align: middle; margin-right: 5px; }
        .drop-veil { position: absolute; inset: 0; z-index: 50; background: rgba(18, 22, 32, .86); border: 2px dashed var(--SmartThemeQuoteColor, #7aa2f7); border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 6px; pointer-events: none; font-weight: 700; font-size: 1.05em; }
        .drop-veil small { font-weight: 400; opacity: .8; font-size: .84em; }
        .pkg-file { font-weight: 600; margin: 0 2px 10px; overflow-wrap: anywhere; }
        .warn-undo { align-self: flex-start; margin: 0 12px 8px; padding: 3px 12px; border-radius: 7px; border: 1px solid var(--SmartThemeBorderColor, #555); }
        .pkg-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; padding: 8px; border-radius: 8px; background: rgba(127, 127, 127, .12); border: 1px solid rgba(127, 127, 127, .25); }
        .pkg-thumb { flex: 0 0 56px; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; border: 1px solid var(--SmartThemeBorderColor, #555); background: rgba(0, 0, 0, .25); }
        .pkg-meta { flex: 1 1 auto; min-width: 0; }
        .pkg-title { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pkg-sub { font-size: .84em; opacity: .75; margin-top: 2px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .pkg-pill { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: .82em; border: 1px solid rgba(127, 127, 127, .45); }
        .pkg-pill.new { color: #7ee787; border-color: #7ee787; }
        .pkg-pill.upd { color: #f0b232; border-color: #f0b232; }
        .pkg-pill.warn { color: #ff8f8f; border-color: #ff8f8f; }
        .pkg-fmt-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
        .pkg-fmt { text-align: left; padding: 7px 9px; border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 8px; background: rgba(127, 127, 127, .08); }
        .pkg-fmt.active { border-color: var(--SmartThemeQuoteColor, #7aa2f7); background: rgba(122, 162, 247, .2); }
        .pkg-fmt b { display: block; font-size: .92em; }
        .pkg-fmt span { display: block; font-size: .78em; opacity: .76; margin-top: 2px; }
        .pkg-checks { display: flex; flex-direction: column; gap: 5px; margin: 8px 0; }
        .pkg-chk { display: flex; align-items: center; gap: 8px; padding: 4px 7px; border-radius: 6px; background: rgba(127, 127, 127, .08); cursor: pointer; }
        .pkg-chk.dis { opacity: .48; cursor: default; }
        .pkg-chk > :nth-child(2) { flex: none; }
        .pkg-chk .chk-hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: auto; font-size: .82em; opacity: .7; }
        .pkg-note { font-size: .82em; opacity: .76; margin-top: 6px; line-height: 1.4; }
        .pkg-raw-link { font-size: .82em; opacity: .78; text-decoration: underline; padding: 2px 4px; margin-right: auto; }
        .imp-drop { border: 2px dashed rgba(127, 127, 127, .5); border-radius: 10px; padding: 22px 14px; text-align: center; background: rgba(127, 127, 127, .08); cursor: pointer; }
        .imp-drop.drag-over { border-color: var(--SmartThemeQuoteColor, #7aa2f7); background: rgba(122, 162, 247, .18); }
        .imp-drop b { display: block; margin-bottom: 4px; }
        .imp-drop span { display: block; font-size: .84em; opacity: .76; }
        .menu { position: fixed; z-index: 30010; pointer-events: auto; min-width: 190px; max-width: 300px; max-height: min(70vh, 440px); overflow-y: auto; padding: 4px; color: var(--SmartThemeBodyColor, #e8e8ea); background: var(--stdesk-solid, var(--SmartThemeBlurTintColor, rgba(26, 26, 32, .98))); border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 8px; box-shadow: 0 10px 30px rgba(0, 0, 0, .5); font-size: .95em; }
        .menu-item { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 5px 8px; border-radius: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .menu-item[data-key]::after { content: attr(data-key); margin-left: auto; padding-left: 14px; opacity: .55; font-size: .82em; }
        .menu-item .mi-note { margin-left: auto; opacity: .55; font-size: .82em; }
        .menu-item.danger { color: #ff8f8f; }
        .menu-item.disabled { opacity: .45; pointer-events: none; }
        .menu-sep { height: 1px; margin: 4px 4px; background: rgba(127, 127, 127, .3); }
        .menu-title { padding: 3px 8px 4px; font-size: .78em; text-transform: uppercase; letter-spacing: .04em; opacity: .6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .swatch { width: 12px; height: 12px; border-radius: 3px; flex: 0 0 auto; }
        .modal { position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 30020; pointer-events: auto; background: rgba(0, 0, 0, .45); display: flex; align-items: center; justify-content: center; padding: 16px; }
        .dlg { width: min(460px, 100%); max-height: calc(100vh - 40px); display: flex; flex-direction: column; color: var(--SmartThemeBodyColor, #e8e8ea); background: var(--stdesk-solid, var(--SmartThemeBlurTintColor, rgba(26, 26, 32, .99))); border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 10px; box-shadow: 0 16px 46px rgba(0, 0, 0, .6); padding: 14px 16px; }
        .dlg.wide { width: min(680px, 100%); }
        .cmp-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
        .cmp-a { font-weight: 700; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cmp-vs { opacity: .6; font-size: .85em; }
        .cmp-select { flex: 1 1 180px; min-width: 140px; height: 28px; padding: 0 6px; }
        .cmp-summary { font-size: .85em; opacity: .75; margin-bottom: 8px; }
        .cmp-sec { margin-top: 10px; }
        .cmp-sec h5 { margin: 0 0 5px; font-size: .82em; text-transform: uppercase; letter-spacing: .04em; opacity: .75; }
        .cmp-tbl { width: 100%; border-collapse: collapse; font-size: .88em; }
        .cmp-tbl th, .cmp-tbl td { padding: 4px 7px; border-bottom: 1px solid rgba(127, 127, 127, .22); text-align: left; }
        .cmp-tbl th { opacity: .72; font-weight: 600; }
        .cmp-tbl td.num { font-variant-numeric: tabular-nums; }
        .cmp-plist { display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; }
        .cmp-prow { display: flex; align-items: center; gap: 6px; padding: 4px 7px; border-radius: 6px; background: rgba(127, 127, 127, .1); font-size: .88em; }
        .cmp-pname { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
        .cmp-tag { flex: 0 0 auto; font-size: .78em; padding: 1px 6px; border-radius: 999px; border: 1px solid rgba(127, 127, 127, .45); white-space: nowrap; }
        .cmp-tag.only-a { color: #7ee787; border-color: #7ee787; }
        .cmp-tag.only-b { color: #7aa2f7; border-color: #7aa2f7; }
        .cmp-tag.toggle { color: #f0b232; border-color: #f0b232; }
        .cmp-tag.edited { color: #d2a8ff; border-color: #d2a8ff; }
        .cmp-none { font-size: .88em; opacity: .68; padding: 4px 2px; }
        .dlg-title { font-weight: 700; font-size: 1.05em; margin-bottom: 8px; word-break: break-word; }
        .dlg-body { overflow-y: auto; font-size: .94em; }
        .dlg-text { white-space: pre-line; }
        .dlg-err { color: #ff8f8f; font-size: .88em; margin-top: 6px; min-height: 1em; }
        .dlg-buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
        .dlg-btn { border-color: var(--SmartThemeBorderColor, #555); padding: 4px 12px; }
        .dlg-btn.primary { background: rgba(122, 162, 247, .3); border-color: var(--SmartThemeQuoteColor, #7aa2f7); font-weight: 600; }
        .dlg-btn.danger { background: rgba(224, 108, 117, .28); border-color: #e06c75; }
        .prompt-label { display: block; margin-bottom: 5px; opacity: .85; }
        .prompt-input { width: 100%; height: 32px; padding: 0 8px; }
        .pick-list { display: flex; flex-direction: column; gap: 3px; margin-top: 4px; max-height: 260px; overflow-y: auto; }
        .pick-item { display: flex; align-items: center; gap: 7px; width: 100%; text-align: left; padding: 5px 8px; border-color: var(--SmartThemeBorderColor, #555); }
        .sort-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
        .sort-col h5 { margin: 0 0 4px; font-size: .82em; text-transform: uppercase; letter-spacing: .04em; opacity: .7; }
        .sort-list { border: 1px solid rgba(127, 127, 127, .35); border-radius: 6px; padding: 4px; max-height: 240px; overflow-y: auto; font-size: .86em; }
        .sort-item { padding: 1px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: 3px; }
        .sort-item.changed { background: rgba(127, 162, 247, .2); }
        .sort-hint { font-size: .84em; opacity: .72; margin-top: 8px; }
        .ghost { position: fixed; z-index: 30030; pointer-events: none; padding: 4px 9px; border-radius: 6px; font-size: .86em; color: var(--SmartThemeBodyColor, #e8e8ea); background: var(--stdesk-solid, var(--SmartThemeBlurTintColor, rgba(26, 26, 32, .96))); border: 1px solid var(--SmartThemeQuoteColor, #7aa2f7); box-shadow: 0 6px 18px rgba(0, 0, 0, .5); max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .panel.wide { width: min(740px, calc(100vw - 16px)); }
        @media (max-width: 700px) { .panel.wide .list { display: none; } .details { flex-basis: 100%; border-left: 0; } }
    `;

    const elRefs = {};
    const ref = name => elRefs[name];

    // Builds the one host element and its shadow tree. Nothing is added to the
    // page until this runs (part enabled and usable).
    function buildHost() {
        if (built) return true;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        root = kit.shadow && host.attachShadow ? kit.shadow(host) : host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
        const style = document.createElement('style');
        style.textContent = CSS + (update()?.LOOK || '');

        // Overlay + panel
        const overlay = el('div', 'overlay');
        overlay.hidden = true;
        const panel = el('div', 'panel');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', Tx('Preset library'));

        const top = el('div', 'top');
        const search = el('input', 'search');
        search.type = 'search';
        search.placeholder = Tx('Search');
        search.autocomplete = 'off';
        search.spellcheck = false;
        search.setAttribute('aria-label', Tx('Search presets or notes'));
        search.setAttribute('data-guide', 'ui-preset-search');
        const more = el('button', 'more', '⋯');
        more.type = 'button';
        more.title = Tx('Import, sort, folders, details');
        more.setAttribute('aria-label', more.title);
        more.setAttribute('data-guide', 'ui-preset-more');
        const closeBtn = el('button', 'close', '✕');
        closeBtn.type = 'button';
        closeBtn.title = Tx('Close (Esc)');
        closeBtn.setAttribute('data-guide', 'ui-preset-close');
        top.append(search, more, closeBtn);

        const kindTabs = el('div', 'kind-tabs');
        kindTabs.hidden = true;
        kindTabs.setAttribute('role', 'tablist');
        kindTabs.setAttribute('aria-label', Tx('Preset kind'));

        const bulk = el('div', 'bulk');
        bulk.hidden = true;
        const bulkText = el('span', 'bulk-text');
        const bulkStar = el('button', '', Tx('Star'));
        const bulkUnstar = el('button', '', Tx('Unstar'));
        const bulkMove = el('button', '', Tx('Move to folder…'));
        const bulkClear = el('button', '', Tx('Clear'));
        for (const b of [bulkStar, bulkUnstar, bulkMove, bulkClear]) b.type = 'button';
        bulkStar.setAttribute('data-guide', 'ui-preset-star');
        bulkUnstar.setAttribute('data-guide', 'ui-preset-unstar');
        bulkMove.setAttribute('data-guide', 'ui-preset-move');
        bulkClear.setAttribute('data-guide', 'ui-preset-clear');
        bulk.append(bulkText, bulkStar, bulkUnstar, bulkMove, bulkClear);

        const main = el('div', 'main');
        const list = el('div', 'list');
        list.tabIndex = -1;
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', Tx('Presets'));
        list.setAttribute('aria-multiselectable', 'true');

        const details = el('aside', 'details');
        details.hidden = true;
        details.tabIndex = -1;
        const dEmpty = el('div', 'd-empty', Tx('Hover or pick a preset to see its details here.'));
        const dBody = el('div', 'd-body');
        dBody.hidden = true;
        const dHero = el('div', 'd-hero');
        const dIcoSlot = el('button', 'd-ico-slot');
        dIcoSlot.type = 'button';
        dIcoSlot.title = Tx('Click or drop an image to set preset icon');
        dIcoSlot.setAttribute('aria-label', Tx('Set preset icon picture'));
        dIcoSlot.setAttribute('data-guide', 'ui-preset-icon');
        const dIcoImg = el('img');
        dIcoImg.alt = '';
        dIcoImg.hidden = true;
        const dIcoPh = el('span', 'd-ico-placeholder', Tx('Add\npicture'));
        dIcoSlot.append(dIcoImg, dIcoPh);
        const dHeroMeta = el('div', 'd-hero-meta');
        const dHead = el('div', 'd-head');
        const dTitle = el('div', 'd-title');
        const dDot = el('span', 'dot');
        dDot.title = Tx('Unsaved changes');
        dDot.hidden = true;
        const dSave = el('button', 'd-save', Tx('Save'));
        dSave.type = 'button';
        dSave.title = Tx('Save changes to this preset');
        dSave.setAttribute('data-guide', 'ui-preset-save');
        dSave.hidden = true;
        dHead.append(dTitle, dDot, dSave);
        const dIcoBtns = el('div', 'd-ico-btns');
        const dSetIco = el('button', 'd-ico-btn', Tx('Set picture…'));
        dSetIco.type = 'button';
        dSetIco.title = Tx('Pick a picture icon for this preset');
        dSetIco.setAttribute('data-guide', 'ui-preset-icon');
        const dClearIco = el('button', 'd-ico-btn', Tx('Remove picture'));
        dClearIco.type = 'button';
        dClearIco.title = Tx("Remove this preset's picture icon");
        dClearIco.setAttribute('data-guide', 'ui-preset-icon');
        dClearIco.hidden = true;
        dIcoBtns.append(dSetIco, dClearIco);
        dHeroMeta.append(dHead, dIcoBtns);
        dHero.append(dIcoSlot, dHeroMeta);
        const dFolder = el('div', 'd-folder');
        const dUsage = el('div', 'd-usage');
        const dStats = el('div', 'd-stats');
        const dPrompts = el('div', 'd-prompts');
        const dPreview = el('div', 'd-preview');
        dPreview.hidden = true;
        const dNoteLabel = el('label', 'd-note-label', Tx('Note'));
        const dNote = el('textarea', 'd-note');
        dNote.rows = 2;
        dNote.placeholder = Tx('Add a note for yourself…');
        dNote.setAttribute('aria-label', Tx('Preset note'));
        dNote.setAttribute('data-guide', 'ui-preset-note');
        dNoteLabel.append(dNote);
        const dActions = el('div', 'd-actions');
        const dUse = el('button', 'd-use', Tx('Use this preset'));
        dUse.type = 'button';
        dUse.setAttribute('data-guide', 'ui-preset-use');
        const dCompare = el('button', 'd-use d-compare', Tx('Compare…'));
        dCompare.type = 'button';
        dCompare.title = Tx('Compare this preset with another preset');
        dCompare.setAttribute('data-guide', 'ui-preset-compare');
        const dStudio = el('button', 'd-use d-compare', Tx('Edit prompts'));
        dStudio.type = 'button';
        dStudio.title = Tx('Open this preset in the prompt editor');
        dStudio.setAttribute('data-guide', 'ui-preset-studio');
        const dExport = el('button', 'd-use d-compare', Tx('Export…'));
        dExport.type = 'button';
        dExport.title = Tx('Export as .json preset or .png Preset Card with checkboxes');
        dExport.setAttribute('data-guide', 'ui-preset-export');
        dActions.append(dUse, dCompare, dStudio, dExport);
        dBody.append(dHero, dFolder, dUsage, dStats, dPrompts, dPreview, dNoteLabel, dActions);
        details.append(dEmpty, dBody);

        main.append(list, details);

        const warn = el('div', 'warn');
        warn.hidden = true;
        warn.setAttribute('role', 'status');
        const warnUndo = el('button', 'warn-undo', Tx('Undo'));
        warnUndo.type = 'button';
        warnUndo.setAttribute('data-guide', 'ui-preset-update');

        const dropVeil = el('div', 'drop-veil');
        dropVeil.hidden = true;
        dropVeil.append(el('div', '', Tx('Drop preset file to import')), el('small', '', Tx('Supports standard .json presets and visual .png Preset Cards')));

        const iconInput = el('input');
        iconInput.type = 'file';
        iconInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
        iconInput.hidden = true;

        const importInput = el('input');
        importInput.type = 'file';
        importInput.accept = '.json,.png,.settings,application/json,image/png';
        importInput.hidden = true;

        panel.append(top, kindTabs, bulk, main, warn, dropVeil);
        overlay.append(panel);

        const menu = el('div', 'menu');
        menu.hidden = true;
        menu.setAttribute('role', 'menu');

        const modal = el('div', 'modal');
        modal.hidden = true;
        const dlg = el('div', 'dlg');
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        const dlgTitle = el('div', 'dlg-title');
        const dlgBody = el('div', 'dlg-body');
        const dlgErr = el('div', 'dlg-err');
        const dlgButtons = el('div', 'dlg-buttons');
        dlg.append(dlgTitle, dlgBody, dlgErr, dlgButtons);
        modal.append(dlg);

        const ghost = el('div', 'ghost');
        ghost.hidden = true;

        root.append(style, overlay, menu, modal, ghost, iconInput, importInput);

        Object.assign(elRefs, {
            overlay, panel, top, search, more, closeBtn, kindTabs, bulk, bulkText, bulkStar, bulkUnstar, bulkMove, bulkClear,
            main, list, details, dEmpty, dBody, dHero, dIcoSlot, dIcoImg, dIcoPh, dSetIco, dClearIco, dHead, dTitle, dDot, dSave,
            dFolder, dUsage, dStats, dPrompts, dPreview, dNoteLabel, dNote, dActions, dUse, dCompare, dStudio, dExport,
            warn, warnUndo, dropVeil, iconInput, importInput,
            menu, modal, dlg, dlgTitle, dlgBody, dlgErr, dlgButtons, ghost,
        });
        ui = elRefs;
        built = true;
        document.body.appendChild(host);
        wireUi();
        return true;
    }

    // ---- dialogs ----
    function closeDialog(value) {
        const d = dialogState;
        if (!d) return;
        dialogState = null;
        ui.modal.hidden = true;
        ui.dlg.classList.remove('wide');
        ui.dlgBody.replaceChildren();
        ui.dlgButtons.replaceChildren();
        ui.dlgErr.textContent = '';
        d.resolve(value);
    }
    function showDialog({ title, body, buttons = [], initialFocus = null, onOpen = null, wide = false }) {
        if (!built) buildHost();
        if (dialogState) closeDialog(CANCEL);
        return new Promise(resolve => {
            const d = { resolve, cancelValue: CANCEL };
            dialogState = d;
            ui.dlg.classList.toggle('wide', !!wide);
            ui.dlgTitle.textContent = title || '';
            ui.dlgErr.textContent = '';
            ui.dlgBody.replaceChildren();
            if (body instanceof Node) ui.dlgBody.append(body);
            else if (body !== undefined && body !== null) ui.dlgBody.append(el('div', 'dlg-text', String(body)));
            ui.dlgButtons.replaceChildren();
            let primaryBtn = null;
            for (const b of buttons) {
                const btn = el('button', 'dlg-btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), b.label);
                btn.type = 'button';
                if (b.cancel) d.cancelValue = b.value;
                btn.addEventListener('click', () => {
                    if (typeof b.validate === 'function') {
                        const problem = b.validate();
                        if (problem) { ui.dlgErr.textContent = problem; return; }
                    }
                    closeDialog(b.value);
                });
                ui.dlgButtons.append(btn);
                if (b.primary && !primaryBtn) primaryBtn = btn;
            }
            ui.modal.hidden = false;
            const focus = initialFocus instanceof HTMLElement ? initialFocus : primaryBtn || ui.dlgButtons.lastElementChild;
            setTimeout(() => { try { focus?.focus?.(); focus?.select?.(); } catch { /* gone */ } }, 0);
            if (typeof onOpen === 'function') onOpen(ui.dlgBody);
        });
    }
    async function promptDialog({ title, label, value = '', ok = 'OK', validate = null }) {
        const wrap = el('div', 'prompt');
        if (label) wrap.append(el('label', 'prompt-label', label));
        const input = el('input', 'prompt-input');
        input.type = 'text';
        input.value = value;
        input.autocomplete = 'off';
        input.spellcheck = false;
        wrap.append(input);
        const res = await showDialog({
            title,
            body: wrap,
            initialFocus: input,
            buttons: [
                { label: ok, value: 'ok', primary: true, validate: () => { const v = input.value.trim(); return validate ? validate(v) : (v ? null : Tx('Please enter a name.')); } },
                { label: Tx('Cancel'), value: CANCEL, cancel: true },
            ],
        });
        return res === 'ok' ? input.value.trim() : null;
    }
    function confirmDialog({ title, text, ok = 'OK', danger = false }) {
        return showDialog({
            title,
            body: text,
            buttons: [
                { label: ok, value: true, primary: !danger, danger },
                { label: Tx('Cancel'), value: false, cancel: true },
            ],
        }).then(v => v === true);
    }
    function pickFolderDialog(title, opts = {}) {
        const { exclude = null, allowNew = true, noneLabel = Tx('Not in a folder') } = opts;
        const wrap = el('div');
        const listBox = el('div', 'pick-list');
        wrap.append(listBox);
        const add = (label, value, color) => {
            const b = el('button', 'pick-item');
            b.type = 'button';
            if (color) { const s = el('span', 'swatch'); s.style.background = color; b.append(s); }
            b.append(el('span', '', label));
            b.addEventListener('click', () => closeDialog(value));
            listBox.append(b);
        };
        add(noneLabel, null, null);
        const tops = (lib?.folders || []).filter(f => !f.parent);
        for (const f of tops) {
            if (exclude && f.id === exclude) continue;
            add(f.name, f.id, f.color);
            for (const c of (lib?.folders || []).filter(x => x.parent === f.id)) {
                if (exclude && c.id === exclude) continue;
                add(`└ ${c.name}`, c.id, c.color);
            }
        }
        if (allowNew) {
            listBox.append(el('div', 'menu-sep'));
            const nb = el('button', 'pick-item', Tx('+ New folder…'));
            nb.type = 'button';
            nb.addEventListener('click', () => closeDialog('__new__'));
            listBox.append(nb);
        }
        return showDialog({ title, body: wrap, buttons: [{ label: Tx('Cancel'), value: CANCEL, cancel: true }] });
    }

    // ---- context menu ----
    // A press that closed a menu does nothing else: '' none, 'again' on the ⋯ that opened it, 'beside'.
    let menuPress = '';
    function pressedBesideMenu(path) {
        const from = menuState?.opts.from, more = path.find(x => x.classList?.contains('more'));
        menuPress = from && path.includes(from) ? 'again' : !more && (path.includes(ui.list) || path[0] === ui.overlay) ? 'beside' : '';
        if (menuPress) document.addEventListener('pointerup', () => setTimeout(() => { menuPress = ''; }, 30), { once: true, capture: true });
    }
    function closeMenu() {
        if (menuOutside) { menuOutside(); menuOutside = null; }
        menuState = null;
        if (built) ui.menu.hidden = true;
    }
    function openMenu(items, x, y, opts = {}) {
        if (!built) buildHost();
        closeMenu();
        const menu = ui.menu;
        menu.replaceChildren();
        menuState = { items, opts, x, y };
        const build = list => {
            menu.replaceChildren();
            for (const it of list) {
                if (it === '-' || it === null) { menu.append(el('div', 'menu-sep')); continue; }
                if (it.title) { menu.append(el('div', 'menu-title', it.title)); continue; }
                const b = el('button', 'menu-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : ''));
                b.type = 'button';
                b.setAttribute('data-guide', it.guide || 'ui-preset-row-more');
                if (it.color) { const s = el('span', 'swatch'); s.style.background = it.color; b.append(s); }
                b.append(el('span', '', it.label));
                if (it.note) b.append(el('span', 'mi-note', it.note));
                if (it.key) { b.dataset.key = it.key; b.setAttribute('aria-keyshortcuts', it.key.replace('Ctrl', 'Control').replace('Del', 'Delete')); }
                b.addEventListener('click', () => {
                    if (it.disabled) return;
                    if (it.submenu) { build(typeof it.submenu === 'function' ? it.submenu() : it.submenu); positionMenu(x, y); return; }
                    closeMenu();
                    try { it.run?.(); } catch (e) { notify(cleanErr(e)); }
                });
                menu.append(b);
            }
        };
        build(items);
        menu.hidden = false;
        positionMenu(x, y);
        if (opts.byKey) menu.querySelector('.menu-item:not(.disabled)')?.focus();
        // Clicking anywhere else closes the menu; the same press still reaches
        // the page so the click is not swallowed.
        const onDown = e => {
            if (!built) return;
            const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
            if (path.includes(menu) || e.target === menu) return;
            pressedBesideMenu(path);
            closeMenu();
        };
        menuOutside = () => document.removeEventListener('pointerdown', onDown, true);
        document.addEventListener('pointerdown', onDown, true);
        menu.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); };
    }
    function positionMenu(x, y) {
        const menu = ui.menu;
        const r = menu.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        const left = Math.max(6, Math.min(x, vw - r.width - 6));
        const top = Math.max(6, Math.min(y, vh - r.height - 6));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    }

    // ---- list rendering ----
    function applyDefaultCollapse(k, library) {
        if (collapsedReady.has(k)) return;
        collapsedReady.add(k);
        let set = collapsed.get(k);
        if (!set) { set = new Set(); collapsed.set(k, set); }
        if ((library?.folders?.length || 0) > 0) { set.add('all'); set.add('f:__none__'); }
    }
    function isCollapsed(key) {
        return !!collapsed.get(kind)?.has(key);
    }
    function toggleCollapsed(key) {
        let set = collapsed.get(kind);
        if (!set) { set = new Set(); collapsed.set(kind, set); }
        if (set.has(key)) set.delete(key); else set.add(key);
        renderList();
        refreshRowStates();
        onReposition();
    }
    function countInFolder(id) {
        let n = 0;
        for (const name of names) if ((metaOf(name)?.folder || null) === id) n++;
        return n;
    }
    function folderChip(name) {
        const id = metaOf(name)?.folder;
        if (!id) return null;
        return folderById(id)?.name || null;
    }
    let navSet = new Set();

    function makeRow(name, opts = {}) {
        const meta = metaOf(name);
        const row = el('div', 'row' + (opts.indent ? ' indent' : '') + (opts.childIndent ? ' child-indent' : ''));
        row.dataset.name = name;
        row.title = name;
        row.setAttribute('role', 'option');
        const star = el('button', 'star' + (meta?.star ? ' on' : ''), meta?.star ? '★' : '☆');
        star.type = 'button';
        star.tabIndex = -1;
        star.title = meta?.star ? Tx('Unstar') : Tx('Star');
        star.dataset.star = name;
        star.setAttribute('data-guide', 'ui-preset-fav');
        const nm = el('span', 'rname', name);
        const icoUrl = getIconUrl(kind, name);
        if (icoUrl) {
            const img = el('img', 'row-ico');
            img.src = icoUrl;
            img.alt = '';
            img.loading = 'lazy';
            row.append(star, img, nm);
        } else {
            row.append(star, nm);
        }
        if (opts.chip) row.append(el('span', 'chip', opts.chip));
        const dot = el('span', 'dot');
        dot.hidden = true;
        row.append(dot);
        const more = el('button', 'more', '⋯');
        more.type = 'button';
        more.tabIndex = -1;
        more.title = Tx('More');
        more.setAttribute('aria-label', Tx('More for {name}', { name }));
        more.setAttribute('data-guide', 'ui-preset-row-more');
        row.append(more);
        row._star = star;
        row._dot = dot;
        let arr = rowsByName.get(name);
        if (!arr) { arr = []; rowsByName.set(name, arr); }
        arr.push(row);
        if (!navSet.has(name)) { navSet.add(name); navNames.push(name); }
        return row;
    }

    function sectionHead(key, title, count) {
        const b = el('button', 'sec-head');
        b.type = 'button';
        b.dataset.collapse = key;
        b.setAttribute('data-guide', 'ui-preset-section');
        b.setAttribute('aria-expanded', isCollapsed(key) ? 'false' : 'true');
        b.append(el('span', 'chev', isCollapsed(key) ? '▸' : '▾'), el('span', 'sec-title', title), el('span', 'sec-count', String(count)));
        b.title = isCollapsed(key) ? Tx('Show') : Tx('Hide');
        return b;
    }

    function renderList() {
        if (!built) return;
        const list = ui.list;
        list.replaceChildren();
        rowsByName = new Map();
        navNames = [];
        navSet = new Set();
        const orderedNames = ordered(names, lib.order);
        const addRows = (parent, listNames, opts = {}) => {
            for (const n of listNames) parent.append(makeRow(n, { ...opts, chip: opts.chip ? folderChip(n) : null }));
        };
        const section = (key, title, count, fill) => {
            const sec = el('div', 'section');
            sec.dataset.section = key;
            // (all there is: a heading above it says nothing)
            const alone = key === 'all' && !list.childElementCount;
            if (!alone) sec.append(sectionHead(key, title, count));
            if (alone || !isCollapsed(key)) {
                const body = el('div', 'sec-body');
                fill(body, sec);
                sec.append(body);
            }
            list.append(sec);
        };

        if (!names.length) {
            list.append(el('div', 'empty', Tx('No presets of this kind yet. They show up here when SillyTavern has them.')));
            return;
        }

        if (query) {
            const q = query.toLowerCase();
            const hits = orderedNames.filter(n => n.toLowerCase().includes(q)
                || String(metaOf(n)?.note || '').toLowerCase().includes(q));
            section('search', Tx('Search results'), hits.length, body => {
                if (!hits.length) body.append(el('div', 'empty', Tx('No presets match “{query}”.', { query })));
                addRows(body, hits, { chip: true });
            });
            return;
        }

        const starred = names.filter(n => metaOf(n)?.star);
        if (starred.length) {
            const inOrder = orderedNames.filter(n => metaOf(n)?.star);
            section('starred', Tx('Starred'), inOrder.length, body => addRows(body, inOrder, { chip: true }));
        }

        const recent = names.filter(n => (metaOf(n)?.lastUsed || 0) > 0)
            .sort((a, b) => (metaOf(b)?.lastUsed || 0) - (metaOf(a)?.lastUsed || 0))
            .slice(0, 6);
        if (recent.length && names.length > 10) { // (fewer: all are in sight, "Recent" would say them twice)
            section('recent', Tx('Recent'), recent.length, body => addRows(body, recent, { chip: true }));
        }

        const folders = Array.isArray(lib.folders) ? lib.folders : [];
        const appendFolder = (parent, folder, depth) => {
            const key = `f:${folder.id}`;
            const isOpen = !isCollapsed(key);
            const count = countInFolder(folder.id);
            const frow = el('div', 'folder-row' + (depth ? ' child' : ''));
            frow.dataset.folder = folder.id;
            frow.title = folder.name;
            const dot = el('span', 'fdot');
            dot.style.background = folder.color;
            frow.append(el('span', 'chev', isOpen ? '▾' : '▸'), dot, el('span', 'fname', folder.name), el('span', 'fcount', String(count)));
            parent.append(frow);
            if (!isOpen) return;
            const kids = folders.filter(f => f.parent === folder.id);
            for (const kid of kids) appendFolder(parent, kid, 1);
            const inside = orderedNames.filter(n => metaOf(n)?.folder === folder.id);
            if (!inside.length) {
                if (!kids.length) parent.append(el('div', 'sec-empty', Tx('Empty folder — drag presets here')));
            } else {
                addRows(parent, inside, depth ? { childIndent: true } : { indent: true });
            }
        };
        const tops = folders.filter(f => !f.parent);
        if (tops.length) {
            const box = el('div', 'folders');
            box.dataset.section = 'folders';
            for (const f of tops) appendFolder(box, f, 0);
            // Drop target to take presets out of folders.
            const noKey = 'f:__none__';
            const unsorted = names.filter(n => !metaOf(n)?.folder);
            const noOpen = !isCollapsed(noKey);
            const nrow = el('div', 'folder-row nofolder');
            nrow.dataset.nofolder = '1';
            nrow.title = Tx('Presets that are not in a folder');
            nrow.append(el('span', 'chev', noOpen ? '▾' : '▸'), el('span', 'fname', Tx('No folder')), el('span', 'fcount', String(unsorted.length)));
            box.append(nrow);
            if (noOpen) {
                const inOrder = orderedNames.filter(n => !metaOf(n)?.folder);
                if (inOrder.length) addRows(box, inOrder, { indent: true });
                else box.append(el('div', 'sec-empty', Tx('Presets outside folders show here')));
            }
            list.append(box);
        }

        section('all', Tx('All presets'), names.length, body => addRows(body, orderedNames, {}));
    }

    function refreshBulk() {
        const n = selection.size;
        ui.bulk.hidden = n < 2;
        if (n >= 2) setText(ui.bulkText, Tx('{count} selected', { count: n }));
    }

    function refreshRowStates() {
        if (!built) return;
        const cur = selectedNameOf(kind);
        const dirty = isDirty();
        const currentShown = names.includes(cur);
        for (const [name, rowList] of rowsByName) {
            const meta = metaOf(name);
            const starOn = !!meta?.star;
            const selected = selection.has(name);
            const active = activeName === name;
            const current = currentShown && cur === name;
            const dotShown = dirty && current;
            for (const [i, row] of rowList.entries()) {
                row.querySelector('.more').tabIndex = active && !i ? 0 : -1;
                row.classList.toggle('selected', selected);
                row.classList.toggle('active', active);
                row.classList.toggle('current', current);
                row.setAttribute('aria-selected', selected ? 'true' : 'false');
                if (row._star) {
                    const ch = starOn ? '★' : '☆';
                    if (row._star.textContent !== ch) row._star.textContent = ch;
                    row._star.classList.toggle('on', starOn);
                    row._star.title = starOn ? Tx('Unstar') : Tx('Star');
                }
                if (row._dot) row._dot.hidden = !dotShown;
            }
        }
        refreshBulk();
        const showDetailsDot = dirty && currentShown && detailsName === cur;
        ui.dDot.hidden = !showDetailsDot;
        ui.dSave.hidden = !showDetailsDot;
        ui.dSave.dataset.name = showDetailsDot ? cur : '';
        if (ui.warn.hidden && !bridgeBroken) ui.warn.textContent = '';
    }

    function setActive(name) {
        if (!built) return;
        if (name === activeName) return;
        const prev = activeName;
        activeName = name;
        if (prev) for (const row of rowsByName.get(prev) || []) row.classList.remove('active');
        if (name) for (const row of rowsByName.get(name) || []) row.classList.add('active');
        showDetails(name);
    }

    // ---- unsaved changes ----
    // What a preset looked like when it was chosen or saved: a fingerprint of each setting. It is
    // kept over a restart, because SillyTavern keeps the changed settings too. What belongs to the
    // connection (service, model) is left out. The rules are in shared/ai.js.
    const AI = window.__stDesktopAi;
    const BASE_KEY = 'stdesk-presets.base';
    const baselines = new Map();   // kind -> { name, marks }
    const baselineTimers = new Map();
    const baselineJobs = new Map();
    let unsavedNow = [];           // of the preset in use
    let checkTimer = null;
    function readBaselines() {
        try { for (const [k, b] of Object.entries(JSON.parse(localStorage.getItem(BASE_KEY) || '{}') || {})) if (KIND_LABEL[k] && b?.name && b.marks) baselines.set(k, b); } catch { /* none kept */ }
    }
    function keepBaselines() {
        try { localStorage.setItem(BASE_KEY, JSON.stringify(Object.fromEntries(baselines))); } catch { /* storage off */ }
    }
    function setBaseline(k) {
        const name = selectedNameOf(k), live = name && liveSettings(name, k);
        if (live) baselines.set(k, { name, marks: AI.fingerprint(live) }); else baselines.delete(k);
        keepBaselines();
        if (kind === k) updateDirty();
        checkUnsaved();
    }
    const KIND_OF_SERVICE = ['textgenerationwebui', 'novel', 'kobold'];
    function liveSettings(name, k) {
        try {
            if (k === 'openai') {
                const settings = openaiMod?.oai_settings || ctx()?.chatCompletionSettings;
                return settings && openaiMod?.getChatCompletionPreset ? openaiMod.getChatCompletionPreset(settings) : null;
            }
            const p = pm(k), live = p?.getPresetSettings?.(name) || null, raw = p?.getCompletionPresetByName?.(name);
            if (!live) return null;
            const out = {};
            for (const key of Object.keys(raw && typeof raw === 'object' ? raw : live)) if (key !== 'name') out[key] = live[key];
            // (Limit is saved with a preset, but the ones that come with SillyTavern have none yet)
            if (KIND_OF_SERVICE.includes(k)) for (const key of ['genamt', 'max_length']) if (key in live) out[key] = live[key];
            return out;
        } catch { return null; }
    }
    function liveJson(name, k) { const live = liveSettings(name, k); return live ? JSON.stringify(live) : ''; }
    function selectedNameOf(k) {
        try { return pm(k)?.getSelectedPresetName?.() || ''; } catch { return ''; }
    }
    // (settingsToUpdate: preset name -> [control, setting, is it a tick, does it belong to the connection])
    const ofConnection = k => key => k === 'openai' && openaiMod?.settingsToUpdate?.[key]?.[3] === true;
    function changedIn(k) {
        const base = baselines.get(k), cur = base && selectedNameOf(k);
        if (!cur || cur !== base.name) return [];
        try {
            const live = liveSettings(cur, k), saved = pm(k)?.getCompletionPresetByName?.(cur), marks = AI.settled(base.marks, live, saved);
            if (marks !== base.marks) { base.marks = marks; keepBaselines(); }
            return AI.changedKeys(marks, live, saved, ofConnection(k));
        } catch { return []; }
    }
    function isDirtyKind(k) { return changedIn(k).length > 0; }
    function isDirty() { return kind ? isDirtyKind(kind) : false; }
    function updateDirty() {
        if (!built) return;
        refreshRowStates();
    }
    // The preset of the connection in use.
    function kindInUse() {
        const api = String(ctx()?.mainApi || 'openai');
        return api === 'koboldhorde' ? 'kobold' : api;
    }
    // Tells the bar's button when there is something to save, or nothing any more.
    function checkUnsaved() {
        if (!on) return;
        const k = kindInUse(), base = baselines.get(k);
        if (base && selectedNameOf(k) && base.name !== selectedNameOf(k) && !baselineTimers.has(k)) resetBaselineFor(k, 200);
        const now = changedIn(k);
        if (now.join() === unsavedNow.join()) return;
        unsavedNow = now;
        if (open) updateDirty();
        window.dispatchEvent(new Event('stdesk:preset-unsaved'));
    }
    function checkSoon() {
        clearTimeout(checkTimer);
        checkTimer = setTimeout(checkUnsaved, 60);
    }
    async function captureBaselineFor(k, attempt = 0) {
        if (!on) return;
        const p = pm(k);
        if (!p) {
            if (attempt < 40) setTimeout(() => { if (on) captureBaselineFor(k, attempt + 1); }, 250);
            return;
        }
        if (k === 'openai') {
            try { await ensureOpenAI(); } catch { /* dirty stays off */ }
            await waitOpenAIApplied();
        }
        if (!on) return;
        // The same preset as last time: what was changed since then is still not saved.
        const base = baselines.get(k);
        if (base && base.name === selectedNameOf(k)) { if (kind === k) updateDirty(); checkUnsaved(); return; }
        setBaseline(k);
    }
    // Its changes that aren't saved go with it.
    function renamedStart(k, oldName, newName) {
        const base = baselines.get(k);
        if (base?.name === oldName) { base.name = newName; keepBaselines(); }
        setTimeout(() => captureBaselineFor(k), 40);
    }
    let isRead = false; // SillyTavern has its settings
    const settingsRead = () => import('/script.js').then(m => !!ctx() && m.settingsReady !== false, () => true);
    async function captureAllBaselines() {
        // SillyTavern may still be starting. (Before it has read its settings, the first preset of a list seems to be the one in use.)
        for (let i = 0; i < 480 && on && !await settingsRead(); i++) await sleep(250);
        if (!on) return;
        if (!isRead) { isRead = true; onTextService(); }
        for (const k of Object.keys(KIND_LABEL)) if (pm(k)) captureBaselineFor(k);
    }
    function resetBaselineFor(k, delay = 0) {
        if (!on) return;
        const job = (baselineJobs.get(k) || 0) + 1;
        baselineJobs.set(k, job);
        const old = baselineTimers.get(k);
        if (old) clearTimeout(old);
        baselineTimers.set(k, setTimeout(async () => {
            baselineTimers.delete(k);
            if (!on || baselineJobs.get(k) !== job) return;
            if (k === 'openai') {
                try { await ensureOpenAI(); } catch { /* stays as it was */ }
                await waitOpenAIApplied();
            }
            if (!on || baselineJobs.get(k) !== job) return;
            setBaseline(k);
        }, delay));
    }

    // ---- details pane ----
    const strHash = s => {
        let h = 5381;
        for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
        return (h >>> 0).toString(36);
    };
    function formatWhen(ms) {
        try { return new Date(Number(ms)).toLocaleDateString(Tx.locale, { year: 'numeric', month: 'short', day: 'numeric' }); }
        catch { return ''; }
    }
    function fmtNum(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n.toLocaleString(Tx.locale) : String(v);
    }
    // (k: also asked for while the window is closed, from the prompt editor)
    function settingsFor(name, selected, k = kind) {
        const p = pm(k);
        if (!p) return null;
        try {
            if (k === 'openai') {
                if (selected && openaiMod?.getChatCompletionPreset) {
                    const s = openaiMod.oai_settings || ctx()?.chatCompletionSettings;
                    if (s) return openaiMod.getChatCompletionPreset(s);
                }
                return p.getCompletionPresetByName?.(name) || null;
            }
            if (selected) return p.getPresetSettings?.(name) || null;
            return p.getCompletionPresetByName?.(name) || null;
        } catch { return null; }
    }
    function promptLists(settings) {
        const prompts = Array.isArray(settings?.prompts)
            ? settings.prompts.filter(p => p && typeof p === 'object' && p.identifier && !p.marker)
            : [];
        const orderList = Array.isArray(settings?.prompt_order) ? settings.prompt_order : [];
        let order = [];
        if (orderList.length) {
            const pmgr = openaiMod?.promptManager;
            const active = pmgr?.activeCharacter?.id;
            const list = (active !== undefined && active !== null
                ? orderList.find(o => o && String(o.character_id) === String(active))
                : null) || orderList[0];
            order = Array.isArray(list?.order) ? list.order : [];
        }
        const flags = new Map();
        for (const o of order) if (o && o.identifier) flags.set(o.identifier, o.enabled !== false);
        return { prompts, flags };
    }
    function showDetails(name) {
        if (!built) return;
        const valid = showsDetails && name && names.includes(name);
        if (!valid) {
            detailsName = null;
            ui.dEmpty.hidden = false;
            ui.dBody.hidden = true;
            return;
        }
        if (detailsName && detailsName !== name && ui.dNote.dataset.name === detailsName) {
            const prevNote = ui.dNote.value.slice(0, 2000);
            if (prevNote !== (metaOf(detailsName)?.note || '')) saveNote().catch(() => {});
        }
        detailsName = name;
        ui.dEmpty.hidden = true;
        ui.dBody.hidden = false;
        const cur = selectedNameOf(kind);
        const sel = name === cur;
        const meta = metaOf(name);
        ui.dTitle.textContent = name;
        const icoUrl = getIconUrl(kind, name);
        ui.dIcoSlot.classList.toggle('has-ico', !!icoUrl);
        ui.dIcoSlot.dataset.name = name;
        ui.dSetIco.dataset.name = name;
        ui.dClearIco.dataset.name = name;
        ui.dClearIco.hidden = !icoUrl;
        if (icoUrl) {
            if (ui.dIcoImg.src !== icoUrl) ui.dIcoImg.src = icoUrl;
            ui.dIcoImg.hidden = false;
            ui.dIcoPh.hidden = true;
        } else {
            ui.dIcoImg.hidden = true;
            ui.dIcoPh.hidden = false;
        }
        const dirty = sel && isDirty();
        ui.dDot.hidden = !dirty;
        ui.dSave.hidden = !dirty;
        ui.dSave.dataset.name = sel ? name : '';

        ui.dFolder.replaceChildren();
        const f = meta?.folder ? folderById(meta.folder) : null;
        if (f) {
            const sw = el('span', 'fdot');
            sw.style.background = f.color;
            ui.dFolder.append(sw, el('span', '', Tx('Folder: {name}', { name: f.name })));
        } else {
            ui.dFolder.append(el('span', '', Tx('Not in a folder')));
        }
        const bits = [];
        if (meta?.lastUsed) bits.push(Tx('Last used {when}', { when: formatWhen(meta.lastUsed) }));
        if (meta?.count) bits.push(Tx('{n} use|{n} uses', { n: meta.count }));
        ui.dUsage.textContent = bits.join(' · ');
        ui.dUsage.hidden = !bits.length;

        const settings = settingsFor(name, sel);
        renderStats(settings, name);
        renderPrompts(name, settings, sel);
        renderPreview(settings);

        if (!(root?.activeElement === ui.dNote && ui.dNote.dataset.name === name)) {
            ui.dNote.value = meta?.note || '';
            ui.dNote.dataset.name = name;
        }
        ui.dUse.textContent = sel ? Tx('This preset is in use') : Tx('Use this preset');
        ui.dUse.disabled = sel;
        ui.dUse.dataset.name = name;
        ui.dCompare.hidden = kind !== 'openai';
        ui.dCompare.disabled = names.length < 2;
        ui.dCompare.dataset.name = name;
        ui.dStudio.hidden = kind !== 'openai' || !kit.parts.prompteditor?.canOpen?.();
        ui.dStudio.dataset.name = name;
        ui.dExport.dataset.name = name;
        ui.dSave.title = sel ? Tx('Save changes to “{name}”', { name }) : '';
    }
    function renderStats(settings, name) {
        const rows = [];
        const num = v => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));
        const add = (k, v) => rows.push([k, String(v)]);
        if (settings && typeof settings === 'object') {
            if (kind === 'openai') {
                if (num(settings.openai_max_context)) add(Tx('Context size'), fmtNum(settings.openai_max_context));
                if (num(settings.openai_max_tokens)) add(Tx('Reply length'), fmtNum(settings.openai_max_tokens));
                if (num(settings.temperature)) add(Tx('Temperature'), inPreset(settings, 'temperature'));
            } else if (kind === 'textgenerationwebui' || kind === 'kobold') {
                // Context and reply length are global settings for these APIs,
                // not saved in the preset; only the selected preset knows them.
                if (num(settings.max_length)) add(Tx('Context size'), fmtNum(settings.max_length));
                if (num(settings.genamt)) add(Tx('Reply length'), fmtNum(settings.genamt));
                if (num(settings.temp)) add(Tx('Temperature'), String(settings.temp));
            } else if (kind === 'novel') {
                if (num(settings.max_context)) add(Tx('Context size'), fmtNum(settings.max_context));
                if (num(settings.max_length)) add(Tx('Reply length'), fmtNum(settings.max_length));
                if (num(settings.temperature)) add(Tx('Temperature'), String(settings.temperature));
            }
        }
        ui.dStats.replaceChildren();
        for (const [k, v] of rows) ui.dStats.append(el('span', 'k', k), el('span', 'v', v));
        ui.dStats.hidden = !rows.length;
    }
    function renderPrompts(name, settings, sel) {
        const box = ui.dPrompts;
        box.replaceChildren();
        if (kind !== 'openai') { box.hidden = true; return; }
        const { prompts, flags } = promptLists(settings);
        if (!prompts.length) { box.hidden = true; return; }
        box.hidden = false;
        const enabledCount = prompts.filter(p => flags.get(p.identifier) !== false).length;
        box.append(el('h4', '', Tx('Prompts ({on} of {total} on)', { on: enabledCount, total: prompts.length })));
        const entries = [];
        for (const p of prompts) {
            const on = flags.get(p.identifier) !== false;
            const row = el('div', 'prow' + (on ? '' : ' off'));
            row.dataset.prompt = p.identifier;
            row.title = p.name || p.identifier;
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = on;
            cb.disabled = !sel;
            cb.dataset.prompt = p.identifier;
            cb.setAttribute('data-guide', 'ui-preset-prompt');
            cb.title = sel ? Tx('Include this prompt when generating') : Tx('Use this preset to change its prompts');
            cb.setAttribute('aria-label', p.name || p.identifier);
            const nm = el('span', 'pname', p.name || p.identifier);
            const tok = el('span', 'ptok', '');
            row.append(cb, nm, tok);
            box.append(row);
            entries.push({ p, tok, cb });
        }
        const job = ++tokenJob;
        fillTokens(name, entries, job);
    }
    async function fillTokens(name, entries, job) {
        const c = ctx();
        const fn = c?.getTokenCountAsync;
        if (typeof fn !== 'function') return;
        let cache = tokenCache.get(name);
        if (!cache) {
            if (tokenCache.size > 30) tokenCache.clear();
            cache = new Map();
            tokenCache.set(name, cache);
        }
        const countOne = async p => {
            const text = typeof p.content === 'string' ? p.content
                : (typeof p.system_prompt === 'string' ? p.system_prompt : '');
            if (!text) return 0;
            const key = `${p.identifier}|${text.length}|${strHash(text)}`;
            if (cache.has(key)) return cache.get(key);
            let n = 0;
            try { n = Number(await fn.call(c, text)); } catch { n = 0; }
            if (!Number.isFinite(n)) n = 0;
            cache.set(key, n);
            return n;
        };
        let done = 0;
        for (const e of entries) {
            countOne(e.p).then(n => {
                if (job !== tokenJob || detailsName !== name) return;
                e.tok.textContent = n ? Tx('~{count} tok', { count: n }) : Tx('0 tok');
                e.tok.title = n ? Tx('About {count} tokens', { count: n }) : Tx('No tokens');
                done++;
            });
        }
        return done;
    }
    async function togglePrompt(identifier, enabled) {
        if (kind !== 'openai') return;
        const m = await ensureOpenAI();
        const pmgr = m.promptManager;
        const oai = m.oai_settings || ctx()?.chatCompletionSettings;
        if (!pmgr) throw new Error(Tx('Prompt manager is not ready'));
        let entry = null;
        const character = pmgr.activeCharacter || null;
        if (character && typeof pmgr.getPromptOrderEntry === 'function') {
            try { entry = pmgr.getPromptOrderEntry(character, identifier); } catch { entry = null; }
        }
        if (!entry) {
            const lists = oai?.prompt_order;
            if (Array.isArray(lists) && lists.length) {
                const list = (character ? lists.find(l => String(l?.character_id) === String(character.id)) : null) || lists[0];
                entry = (list?.order || []).find(o => o && o.identifier === identifier) || null;
            }
        }
        if (!entry) throw new Error(Tx('Prompt not found in this preset'));
        entry.enabled = enabled === true;
        // render(false): redraw SillyTavern's prompt list only; no dry-run.
        try { pmgr.render?.(false); } catch { /* UI only */ }
        updateDirty();
        try {
            const saved = typeof pmgr.saveServiceSettings === 'function' ? pmgr.saveServiceSettings() : null;
            if (saved && typeof saved.catch === 'function') saved.catch(() => {});
        } catch { /* saved later */ }
    }
    function renderPreview(settings) {
        let text = '';
        if (settings && typeof settings === 'object') {
            if (kind === 'sysprompt' && typeof settings.content === 'string') text = settings.content;
            else if (kind === 'context' && typeof settings.story_string === 'string') text = settings.story_string;
            else if (kind === 'instruct') {
                const a = settings.input_sequence, b = settings.output_sequence;
                if (typeof a === 'string' || typeof b === 'string') text = Tx('Input sequence: {a}\nOutput sequence: {b}', { a: typeof a === 'string' ? a : '', b: typeof b === 'string' ? b : '' });
            } else if (kind === 'reasoning') {
                const p = typeof settings.prefix === 'string' ? settings.prefix : '';
                const s = typeof settings.suffix === 'string' ? settings.suffix : '';
                if (p || s) text = `${p}…${s}`;
            }
        }
        if (!text.trim()) { ui.dPreview.hidden = true; ui.dPreview.textContent = ''; return; }
        const LIMIT = 700;
        ui.dPreview.hidden = false;
        ui.dPreview.textContent = text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text;
    }

    // Note editing
    let noteTimer = null;
    async function saveNote(k = kind) {
        if (noteTimer) { clearTimeout(noteTimer); noteTimer = null; }
        if (!built || !k) return;
        const name = ui.dNote.dataset.name;
        if (!name || !names.includes(name)) return;
        const note = ui.dNote.value.slice(0, 2000);
        if ((metaOf(name)?.note || '') === note) return;
        const r = await storeOp('meta', k, name, { note });
        takeLib(r, k);
    }

    // ---- actions ----
    function sanitizeName(name) {
        return String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    function uniqueCopyName(base) {
        const taken = new Set(names);
        const stem = sanitizeName(base) || 'Preset';
        let candidate = sanitizeName(`${stem} (copy)`);
        let n = 2;
        while (taken.has(candidate)) candidate = sanitizeName(`${stem} (copy ${n++})`);
        return candidate;
    }
    function expandFolder(id) {
        if (!id) return;
        let set = collapsed.get(kind);
        if (!set) { set = new Set(); collapsed.set(kind, set); }
        set.delete(`f:${id}`);
        const f = folderById(id);
        if (f?.parent) set.delete(`f:${f.parent}`);
    }
    async function switchTo(name) {
        const k = kind;
        const p = pm(k);
        if (!p) throw new Error(Tx('SillyTavern preset manager not found'));
        if (name === selectedNameOf(k)) return;
        const value = p.findPreset(name);
        if (value === undefined || value === null) throw new Error(Tx('Preset “{name}” was not found', { name }));
        await internal(async () => {
            await p.selectPreset(value);
            if (k === 'openai') await waitOpenAIApplied();
            const r = await storeOp('used', k, name);
            takeLib(r, k);
        });
        if (built && open && kind === k) {
            refreshRowStates();
            if (detailsName === name) showDetails(name);
        }
        resetBaselineFor(k, 0);
    }
    async function saveCurrentPreset(k = kind) {
        const p = pm(k);
        if (!p) return false;
        const name = selectedNameOf(k);
        try {
            const done = await internal(async () => {
                if (k === 'openai') {
                    const btn = document.querySelector('#update_oai_preset');
                    if (!btn) { notify(Tx('SillyTavern has no update button for this preset kind.')); return false; }
                    btn.click();
                    const okay = await waitUntil(() => {
                        const raw = p.getCompletionPresetByName?.(name);
                        const liveText = liveJson(name, 'openai');
                        if (!raw || !liveText) return false;
                        try { return stableJson(raw) === stableJson(JSON.parse(liveText)); } catch { return false; }
                    }, 2500);
                    if (!okay) await sleep(200);
                    await waitOpenAIApplied();
                } else {
                    // (what its Update button does; this way one hears when it fails)
                    if (typeof p.updatePreset === 'function') await p.updatePreset(); else await p.savePreset(name);
                    if (p.getSelectedPreset?.() === 'gui') return false; // (KoboldAI's own: there is no preset to save into)
                    await sleep(120);
                }
                await sleep(60);
                return true;
            });
            if (!done) return false;
        } catch (e) { notify(cleanErr(e)); return false; }
        if (k === 'openai') await captureBaselineFor(k); // (only what really is in the preset now counts as saved)
        else setBaseline(k);
        checkUnsaved();
        if (built && kind === k) updateDirty();
        return !changedIn(k).length;
    }
    async function activate(name) {
        if (!names.includes(name)) return;
        if (name === selectedNameOf(kind)) { closePicker(); return; }
        if (isDirtyKind(kind)) {
            const k = kind;
            const cur = selectedNameOf(k);
            const choice = await showDialog({
                title: Tx('Save changes?'),
                body: Tx('“{cur}” has unsaved changes. Save them before switching to “{name}”?', { cur, name }),
                buttons: [
                    { label: Tx('Save'), value: 'save', primary: true },
                    { label: Tx('Switch without saving'), value: 'discard' },
                    { label: Tx('Cancel'), value: CANCEL, cancel: true },
                ],
            });
            if (choice === CANCEL) return;
            if (choice === 'save') {
                const ok = await saveCurrentPreset();
                if (!ok) return;
            }
            if (!names.includes(name)) return;
        }
        try {
            await switchTo(name);
            closePicker();
        } catch (e) { notify(cleanErr(e)); }
    }
    async function setStar(targets, starT) {
        const k = kind;
        const list = targets.filter(n => names.includes(n));
        if (!list.length) return;
        let res = null;
        for (const name of list) {
            res = await storeOp('meta', k, name, { star: !!starT });
            if (!res) break;
        }
        if (takeLib(res, k)) render(); else updateDirty();
    }
    async function moveToFolder(targets, folderId) {
        const k = kind;
        const list = targets.filter(n => names.includes(n));
        if (!list.length) return;
        const r = await storeOp('move', k, list, folderId || null);
        if (takeLib(r, k)) {
            if (folderId) expandFolder(folderId);
            render();
        } else notify(Tx('Could not move the presets.'));
    }
    async function createFolder(parent = null, color = null) {
        const name = await promptDialog({
            title: parent ? Tx('New folder inside') : Tx('New folder'),
            label: Tx('Folder name'),
            value: '',
            ok: Tx('Create'),
            validate: v => {
                if (!v) return Tx('Please enter a folder name.');
                if (v.length > 60) return Tx('Keep it to 60 characters or fewer.');
                if ((lib?.folders || []).some(f => f.name.toLowerCase() === v.toLowerCase() && (f.parent || null) === (parent || null))) return Tx('A folder with that name already exists here.');
                return null;
            },
        });
        if (!name) return null;
        const r = await storeOp('addFolder', kind, { name: sanitizeName(name).slice(0, 60) || name.slice(0, 60), parent: parent || null, color: color || undefined });
        if (r && r.id) {
            takeLib(r);
            expandFolder(r.id);
            if (parent) expandFolder(parent);
            render();
            return r.id;
        }
        notify(Tx('Could not create the folder.'));
        return null;
    }
    async function renameFolder(id) {
        const f = folderById(id);
        if (!f) return;
        const name = await promptDialog({
            title: Tx('Rename folder'),
            label: Tx('Folder name'),
            value: f.name,
            ok: Tx('Rename'),
            validate: v => {
                if (!v) return Tx('Please enter a folder name.');
                if (v.length > 60) return Tx('Keep it to 60 characters or fewer.');
                if ((lib?.folders || []).some(x => x.id !== id && x.name.toLowerCase() === v.toLowerCase() && (x.parent || null) === (f.parent || null))) return Tx('A folder with that name already exists here.');
                return null;
            },
        });
        if (!name || name === f.name) return;
        const r = await storeOp('updateFolder', kind, id, { name: name.slice(0, 60) });
        if (takeLib(r)) render(); else notify(Tx('Could not rename the folder.'));
    }
    async function applyFolderColor(id, color) {
        const r = await storeOp('updateFolder', kind, id, { color });
        if (takeLib(r)) render(); else notify(Tx('Could not change the colour.'));
    }
    async function moveFolderTo(id, parentId) {
        const r = await storeOp('updateFolder', kind, id, { parent: parentId || null });
        if (takeLib(r)) {
            if (parentId) expandFolder(parentId);
            render();
        } else notify(Tx('Could not move the folder.'));
    }
    async function deleteFolderFlow(id) {
        const f = folderById(id);
        if (!f) return;
        const ok = await confirmDialog({
            title: Tx('Delete folder?'),
            text: Tx('Delete the folder “{name}”? Presets in it stay, but move to No folder.', { name: f.name }),
            ok: Tx('Delete folder'),
            danger: true,
        });
        if (!ok) return;
        const r = await storeOp('deleteFolder', kind, id);
        if (takeLib(r)) render(); else notify(Tx('Could not delete the folder.'));
    }
    async function settlePicker(k) {
        if (k === 'openai') await waitOpenAIApplied();
        await tick();
    }
    function registerSavedInactivePreset(k, p, name, preset) {
        try {
            const list = p.getPresetList?.();
            if (!list || !Array.isArray(list.presets)) return;
            const { presets, preset_names } = list;
            const keyed = typeof p.isKeyedApi === 'function' ? p.isKeyedApi() : Array.isArray(preset_names);
            const exists = keyed ? preset_names.includes(name) : Object.prototype.hasOwnProperty.call(preset_names, name);
            if (exists) {
                const idx = keyed ? preset_names.indexOf(name) : preset_names[name];
                if (idx >= 0) presets[idx] = preset;
                return;
            }
            presets.push(preset);
            const value = presets.length - 1;
            if (keyed) preset_names[value] = name;
            else preset_names[name] = value;
            const rawSel = typeof p.select === 'string' ? document.querySelector(p.select) : p.select;
            const sel = (rawSel && rawSel.tagName === 'SELECT') ? rawSel
                : (rawSel && rawSel[0] && rawSel[0].tagName === 'SELECT' ? rawSel[0] : null);
            if (sel && sel.tagName === 'SELECT') {
                const opt = document.createElement('option');
                opt.value = keyed ? name : String(value);
                opt.textContent = name;
                sel.appendChild(opt);
            }
        } catch { /* fallback to ST refresh */ }
    }

    async function renamePresetFlow(oldName, inputName) {
        const k = kind;
        const p = pm(k);
        if (!p) throw new Error(Tx('SillyTavern preset manager not found'));
        let newName = sanitizeName(inputName);
        if (!newName || newName === oldName) return null;
        try {
            const u = await getUtils();
            if (typeof u?.getSanitizedFilename === 'function') newName = await u.getSanitizedFilename(newName);
        } catch { /* keep local sanitizing */ }
        newName = sanitizeName(newName);
        if (!newName || newName === oldName) return null;
        if (names.includes(newName)) { notify(Tx('A preset with that name already exists.')); return null; }
        // (one file for Windows: the new one would be deleted with the old one)
        if (names.some(n => sameFile(n, newName))) { notify(sameFile(oldName, newName) ? Tx("Windows can't tell these two names apart. Choose one that differs in more than capitals.") : Tx('A preset with that name already exists.')); return null; }
        const before = p.getSelectedPresetName();
        const selected = before === oldName;
        const prevValue = p.getSelectedPreset();
        await internal(async () => {
            await emitEvent('PRESET_RENAMED_BEFORE', { apiId: k, oldName, newName });
            if (selected) {
                let extensions = null;
                try { extensions = p.readPresetExtensionField?.({ name: oldName, path: '' }); } catch { extensions = null; }
                await p.renamePreset(newName);
                if (extensions !== null && extensions !== undefined) {
                    try { await p.writePresetExtensionField?.({ name: newName, path: '', value: extensions }); } catch { /* extension data only */ }
                }
                await emitEvent('PRESET_RENAMED', { apiId: k, oldName, newName });
                if (k === 'openai') {
                    // Same as SillyTavern's own rename: the manager leaves an
                    // empty body behind for openai, and its update button saves
                    // the live settings over it.
                    const btn = document.querySelector('#update_oai_preset');
                    if (btn) {
                        btn.click();
                        await waitUntil(() => {
                            const raw = p.getCompletionPresetByName?.(newName);
                            return !!raw && Object.keys(raw).length > 0;
                        }, 2500);
                    }
                }
            } else {
                const raw = p.getCompletionPresetByName(oldName);
                if (!raw) throw new Error(Tx('Preset not found'));
                const body = structuredClone(raw);
                if (body && typeof body === 'object' && 'name' in body) body.name = newName;
                await p.savePreset(newName, body, { skipUpdate: true });
                registerSavedInactivePreset(k, p, newName, body);
                if (p.getSelectedPresetName() !== before) {
                    if (k === 'openai') await waitOpenAIApplied();
                    await p.selectPreset(prevValue);
                    if (k === 'openai') await waitOpenAIApplied();
                }
                await p.deletePreset(oldName);
                await emitEvent('PRESET_RENAMED', { apiId: k, oldName, newName });
            }
            await settlePicker(k);
            const r = await storeOp('rename', k, oldName, newName);
            takeLib(r, k);
            moveCachedIcon(k, oldName, newName);
        });
        await followRename(k, oldName, newName);
        renamedStart(k, oldName, newName);
        if (open) scheduleRefresh(10);
        return newName;
    }
    // (one file on Windows: capitals don't count, nor dots and spaces at the end)
    const fileKey = n => String(n ?? '').normalize('NFC').toLowerCase().replace(/[. ]+$/, ''), sameFile = (a, b) => fileKey(a) === fileKey(b);
    // SillyTavern's connection profiles that use this preset. (it calls everything but chat completion "tc")
    function profilesOf(k, name) {
        const mode = { openai: 'cc', textgenerationwebui: 'tc' }[k], l = ctx()?.extensionSettings?.connectionManager?.profiles;
        return mode && Array.isArray(l) ? l.filter(p => p?.preset === name && (p.mode || 'cc') === mode && !(mode === 'tc' && /^(novel|kobold|koboldhorde)$/.test(p.api || ''))) : [];
    }
    // What knows a preset by its name goes along: its sections, its graph, SillyTavern's connection profiles.
    async function followRename(k, oldName, newName) {
        if (k === 'openai') {
            await plusStore('promptmgr', 'renameGroups', oldName, newName);
            await plusStore('studio', 'renameStudio', oldName, newName);
            try { await kit.parts.promptmgr?.reloadGroups?.(); } catch { /* with the next drawing */ }
        }
        const mine = profilesOf(k, oldName);
        for (const p of mine) p.preset = newName;
        if (mine.length) ctx()?.saveSettingsDebounced?.();
    }
    const plusStore = async (part, op, ...args) => { try { const r = await window.__stDesktopPlus?.[part]?.(op, ...args); return r?.error ? null : r; } catch { return null; } };

    // ---- Updating (page/presetupdate.js) ----
    const openaiSelect = () => document.querySelector('select[data-preset-manager-for="openai"]');
    let updater = null;
    const update = () => {
        const k = 'openai', p = () => { const x = pm(k); if (!x) throw new Error(Tx('SillyTavern preset manager not found')); return x; };
        return updater ??= kit.presetUpdate?.({
            el, showDialog, CANCEL, tell, parse: parseImportFile, store: plusStore, internal,
            sanitize: sanitizeName, same: sameFile, names: () => readNames(openaiSelect()), body: n => pm(k)?.getCompletionPresetByName?.(n), selected: () => pm(k)?.getSelectedPresetName?.() || '',
            realName: async n => { const u = await getUtils(); return typeof u?.getSanitizedFilename === 'function' ? u.getSanitizedFilename(n) : n; },
            primary(can) { const b = ui.dlgButtons.querySelector('.dlg-btn.primary'); if (b) b.disabled = !can; },
            // SillyTavern's own steps
            async save(name, body, inUse) { await p().savePreset(name, body, inUse ? undefined : { skipUpdate: true }); if (inUse) await waitOpenAIApplied(); else registerSavedInactivePreset(k, p(), name, body); },
            erase: name => p().deletePreset(name), emit: (type, oldName, newName) => emitEvent(type, { apiId: k, oldName, newName }), settle: () => settlePicker(k),
            async select(name) { await internal(async () => { await p().selectPreset(p().findPreset(name)); await waitOpenAIApplied(); }); },
            async remove(name) { await internal(async () => { await p().deletePreset(p().getSelectedPresetName() === name ? undefined : name); await emitEvent('PRESET_DELETED', { apiId: k, name }); takeLib(await storeOp('deleted', k, name), k); await settlePicker(k); }); },
            async renamed(oldName, newName) { takeLib(await storeOp('rename', k, oldName, newName), k); moveCachedIcon(k, oldName, newName); await followRename(k, oldName, newName); },
            saved(oldName, name) { if (oldName) renamedStart(k, oldName, name); captureBaselineFor(k); },
            async drawn() { try { await kit.parts.promptmgr?.reloadGroups?.(); } catch { /* with the next drawing */ } },
            // beside a preset
            async ready() { if (!libs.has(k)) { const r = await storeOp('load'); if (r?.kinds) libs.set(k, kindSlice(r, k)); } await ensureIconsLoaded(k); return libs.has(k); },
            meta: n => libs.get(k)?.presets?.[n] || null, setMeta: async (n, patch) => takeLib(await storeOp('meta', k, n, patch), k),
            icon: n => getIconUrl(k, n), setIcon: (n, url) => (url ? setPresetIconFromDataUrl(n, url, k) : clearPresetIcon(n, k)),
            profiles: n => profilesOf(k, n).map(x => x.id), setProfiles(ids, n) { const l = ctx()?.extensionSettings?.connectionManager?.profiles; let any = false; for (const x of Array.isArray(l) ? l : []) if (ids.includes(x?.id) && x.preset !== n) { x.preset = n; any = true; } if (any) ctx()?.saveSettingsDebounced?.(); },
            refresh(name) { if (open && kind === k) { names = readNames(openaiSelect()); activeName = name; render(); scheduleRefresh(10); } },
        }) || null;
    };
    async function promptRenamePreset(oldName) {
        if (!names.includes(oldName)) return;
        const input = await promptDialog({
            title: Tx('Rename preset'),
            label: Tx('New name for “{name}”', { name: oldName }),
            value: oldName,
            ok: Tx('Rename'),
            validate: v => {
                if (!v) return Tx('Please enter a name.');
                const clean = sanitizeName(v);
                if (!clean) return Tx('That name is not allowed.');
                if (clean === oldName) return Tx('The name is the same.');
                if (names.includes(clean)) return Tx('A preset with that name already exists.');
                return null;
            },
        });
        if (!input) return;
        try {
            const done = await renamePresetFlow(oldName, input);
            if (done) notify(Tx('Renamed to “{done}”', { done }));
        } catch (e) { notify(Tx('Could not rename: {reason}', { reason: cleanErr(e) })); }
    }
    async function duplicatePreset(name) {
        const k = kind;
        const p = pm(k);
        if (!p) return;
        const copyName = uniqueCopyName(name);
        const selected = p.getSelectedPresetName();
        const prevValue = p.getSelectedPreset();
        const wasSelected = name === selected;
        let body;
        if (wasSelected) {
            if (k === 'openai') {
                const m = await ensureOpenAI();
                const live = m.oai_settings || ctx()?.chatCompletionSettings;
                body = live ? m.getChatCompletionPreset(live) : null;
            } else {
                body = p.getPresetSettings(name);
                if (body && typeof body === 'object') delete body.name;
            }
        } else {
            body = p.getCompletionPresetByName(name);
        }
        if (!body) throw new Error(Tx('Preset not found'));
        body = structuredClone(body);
        if (k !== 'openai' && body && typeof body === 'object' && 'name' in body) body.name = copyName;
        let made = copyName;
        await internal(async () => {
            await p.savePreset(copyName, body, wasSelected ? undefined : { skipUpdate: true });
            if (!wasSelected) registerSavedInactivePreset(k, p, copyName, body);
            if (wasSelected && k === 'openai') await waitOpenAIApplied();
            made = wasSelected ? (p.getSelectedPresetName() || copyName) : copyName;
            if (!wasSelected) {
                // If this preset manager ignored skipUpdate, put the old preset back.
                if (p.getSelectedPresetName() !== selected) {
                    if (k === 'openai') await waitOpenAIApplied();
                    await p.selectPreset(prevValue);
                    if (k === 'openai') await waitOpenAIApplied();
                }
            } else {
                await storeOp('used', k, made);
            }
            await settlePicker(k);
        });
        if (k === 'openai') kit.came?.copied(name, made);
        captureBaselineFor(k);
        if (open && kind === k) scheduleRefresh(10);
        notify(Tx('Created “{made}”', { made }));
    }
    // ---- Preset picture icons & Portable Preset Cards (.png / .json, Batch 18E) ----
    function iconMapOf(k) {
        const key = normalizeKind(k);
        let m = iconsByKind.get(key);
        if (!m) { m = new Map(); iconsByKind.set(key, m); }
        return m;
    }
    function notifyIconChanged(k, name, dataUrl) {
        try { window.dispatchEvent(new CustomEvent('stdesk:preset-icon-changed', { detail: { kind: normalizeKind(k), name, dataUrl: dataUrl || null } })); } catch { /* ignore */ }
    }
    function moveCachedIcon(k, oldName, newName) {
        const m = iconsByKind.get(normalizeKind(k));
        if (!m || !m.has(oldName)) return;
        const url = m.get(oldName);
        m.delete(oldName);
        m.set(newName, url);
        notifyIconChanged(k, newName, url);
    }
    async function ensureIconsLoaded(k) {
        const key = normalizeKind(k);
        if (!key || !KIND_LABEL[key]) return iconMapOf(key);
        if (iconsLoaded.has(key)) return iconMapOf(key);
        if (iconLoadJobs.has(key)) return iconLoadJobs.get(key);
        const job = storeOp('getIcons', key).then(r => {
            iconsLoaded.add(key);
            iconLoadJobs.delete(key);
            const m = iconMapOf(key);
            m.clear();
            if (r && r.icons && typeof r.icons === 'object') {
                for (const [n, url] of Object.entries(r.icons)) if (typeof url === 'string' && url) m.set(n, url);
            }
            if (m.size) {
                notifyIconChanged(key, '', null);
                if (open && built && kind === key) { renderList(); refreshRowStates(); showDetails(detailsName || activeName); }
            }
            return m;
        }).catch(() => { iconLoadJobs.delete(key); return iconMapOf(key); });
        iconLoadJobs.set(key, job);
        return job;
    }
    function getIconUrl(k, name) {
        const key = normalizeKind(k || kind);
        if (!key || !name) return null;
        if (!iconsLoaded.has(key) && on) ensureIconsLoaded(key);
        return iconsByKind.get(key)?.get(name) || null;
    }

    async function resizeImageToPngDataUrl(fileOrBlob, maxDim = 384) {
        const url = URL.createObjectURL(fileOrBlob);
        try {
            const img = await new Promise((resolve, reject) => {
                const im = new Image();
                im.onload = () => resolve(im);
                im.onerror = () => reject(new Error(Tx('Could not decode image file.')));
                im.src = url;
            });
            const sw = img.naturalWidth || img.width || 1;
            const sh = img.naturalHeight || img.height || 1;
            const side = Math.min(sw, sh);
            const sx = Math.floor((sw - side) / 2);
            const sy = Math.floor((sh - side) / 2);
            const renderAt = dim => {
                const outDim = Math.max(32, Math.min(dim, side));
                const c = document.createElement('canvas');
                c.width = outDim;
                c.height = outDim;
                const g = c.getContext('2d');
                g.imageSmoothingEnabled = true;
                g.imageSmoothingQuality = 'high';
                g.drawImage(img, sx, sy, side, side, 0, 0, outDim, outDim);
                return c.toDataURL('image/png');
            };
            let dataUrl = renderAt(maxDim);
            // Keep well under the 512 KB icon store cap even for dense photos.
            if (dataUrl.length > 620000) dataUrl = renderAt(256);
            if (dataUrl.length > 620000) dataUrl = renderAt(192);
            return dataUrl;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function generateFallbackCardPngDataUrl(name, k, accent = '#e18a24') {
        const size = 384;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const g = c.getContext('2d');
        const grad = g.createLinearGradient(0, 0, size, size);
        grad.addColorStop(0, '#1e2430');
        grad.addColorStop(1, '#12151d');
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
        // Subtle geometric accent ring & border
        g.strokeStyle = accent;
        g.globalAlpha = 0.22;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(size / 2, size * 0.42, 92, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 0.7;
        g.lineWidth = 4;
        g.strokeRect(12, 12, size - 24, size - 24);
        g.globalAlpha = 1;
        // Monogram badge
        const letters = String(name || 'P').trim().split(/[\s_-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'P';
        g.fillStyle = accent;
        g.font = '700 86px "Segoe UI", system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(letters, size / 2, size * 0.42);
        // Preset name & kind footer
        const shortName = String(name || 'Preset').slice(0, 24);
        g.fillStyle = '#eef2f9';
        g.font = '600 22px "Segoe UI", system-ui, sans-serif';
        g.fillText(shortName, size / 2, size * 0.76);
        g.fillStyle = 'rgba(220, 228, 242, 0.65)';
        g.font = '600 14px "Segoe UI", system-ui, sans-serif';
        g.fillText((KIND_SHORT[k] || k || 'Preset').toUpperCase() + ' PRESET CARD', size / 2, size * 0.86);
        return c.toDataURL('image/png');
    }

    async function setPresetIconFromDataUrl(name, dataUrl, k = kind) {
        const key = normalizeKind(k);
        if (!key || !name || !dataUrl) return false;
        const r = await storeOp('setIcon', key, name, dataUrl);
        if (!r || r.error) { notify(r?.error || Tx('Could not save preset icon.')); return false; }
        takeLib(r, key);
        iconMapOf(key).set(name, r.dataUrl || dataUrl);
        iconsLoaded.add(key);
        notifyIconChanged(key, name, r.dataUrl || dataUrl);
        if (open && built && kind === key) {
            renderList();
            refreshRowStates();
            if (detailsName === name) showDetails(name);
        }
        return true;
    }

    async function setPresetIconFromFile(name, file, k = kind) {
        if (!file || !name) return false;
        try {
            const dataUrl = await resizeImageToPngDataUrl(file);
            const ok = await setPresetIconFromDataUrl(name, dataUrl, k);
            if (ok) notify(Tx('Updated icon for “{name}”', { name }));
            return ok;
        } catch (e) {
            notify(Tx('Could not read icon image: {reason}', { reason: cleanErr(e) }));
            return false;
        }
    }

    async function clearPresetIcon(name, k = kind) {
        const key = normalizeKind(k);
        if (!key || !name) return false;
        const r = await storeOp('clearIcon', key, name);
        if (!r || r.error) { notify(r?.error || Tx('Could not remove preset icon.')); return false; }
        takeLib(r, key);
        iconMapOf(key).delete(name);
        notifyIconChanged(key, name, null);
        if (open && built && kind === key) {
            renderList();
            refreshRowStates();
            if (detailsName === name) showDetails(name);
        }
        notify(Tx('Removed icon for “{name}”', { name }));
        return true;
    }

    let pendingIconTarget = null;
    function pickIconFileFor(name) {
        if (!built || !name) return;
        pendingIconTarget = { name, kind };
        ui.iconInput.value = '';
        ui.iconInput.click();
    }

    async function rawExportPreset(name, k = kind || 'openai') {
        const p = pm(k);
        if (!p) return;
        const selected = p.getSelectedPresetName();
        if (name === selected) {
            if (k === 'openai') {
                const btn = document.querySelector('#export_oai_preset');
                if (btn) { closePicker(); await tick(); btn.click(); return; }
            } else {
                const btn = document.querySelector(`[data-preset-manager-export="${k}"]`);
                if (btn) { btn.click(); return; }
            }
        }
        let data = p.getCompletionPresetByName(name);
        if (name === selected && k !== 'openai') data = p.getPresetSettings(name);
        if (!data) { notify(Tx('Preset not found.')); return; }
        const text = JSON.stringify(data, null, 4);
        const file = `${sanitizeName(name).slice(0, 120) || 'preset'}.json`;
        const u = await getUtils();
        if (typeof u?.download === 'function') { u.download(text, file, 'application/json'); return; }
        const blob = new Blob([text], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file;
        a.click();
        URL.revokeObjectURL(a.href);
    }

    async function rawImportPreset() {
        const k = kind;
        closePicker();
        await tick();
        let btn = k === 'openai' ? document.querySelector('#import_oai_preset') : null;
        if (!btn) btn = document.querySelector(`[data-preset-manager-import="${k}"]`);
        if (btn) btn.click();
        else notify(Tx('SillyTavern has no import button for this preset kind.'));
    }

    async function loadPresetExtrasForExport(name, k) {
        await ensureIconsLoaded(k);
        const iconDataUrl = getIconUrl(k, name);
        if (!libs.has(k)) { const r = await storeOp('load'); if (r?.kinds) libs.set(k, kindSlice(r, k)); }
        const own = libs.get(k), m = own?.presets?.[name] || null;
        const folder = m?.folder ? own.folders?.find(f => f.id === m.folder) || null : null;
        const meta = (m && (m.note || m.star || folder)) ? {
            note: m.note || '',
            star: !!m.star,
            folderName: folder?.name || '',
            folderColor: folder?.color || '',
        } : null;
        let sections = null;
        let studio = null;
        if (k === 'openai') {
            try {
                const pmRes = await window.__stDesktopPlus?.promptmgr?.('loadGroups', name);
                if (Array.isArray(pmRes?.state?.sections) && pmRes.state.sections.length) sections = pmRes.state.sections;
            } catch { /* optional */ }
            try {
                const stRes = await window.__stDesktopPlus?.studio?.('loadStudio', name);
                const st = stRes?.state;
                if (st && (Object.keys(st.positions || {}).length || (st.frames || []).length || (st.reroutes || []).length)) studio = st;
            } catch { /* optional */ }
        }
        return { iconDataUrl, meta, folderColor: folder?.color || '#e18a24', sections, studio };
    }

    async function buildExportArtifact(name, k, opts = {}) {
        const PC = window.__stDesktopPresetCard;
        if (!PC) throw new Error(Tx('Preset card codec unavailable.'));
        const p = pm(k);
        if (!p) throw new Error(Tx('SillyTavern preset manager not found.'));
        const sel = p.getSelectedPresetName() === name;
        if (k === 'openai') { try { await ensureOpenAI(); } catch { /* the saved one */ } }
        const presetData = settingsFor(name, sel, k);
        if (!presetData) throw new Error(Tx('Preset data not found.'));
        const extras = await loadPresetExtrasForExport(name, k);
        const format = opts.format === 'png' ? 'png' : 'json';
        const coverDataUrl = opts.coverDataUrl || extras.iconDataUrl || null;
        const pkg = PC.buildExportPackage({
            name,
            kind: k,
            presetData,
            iconDataUrl: coverDataUrl,
            meta: extras.meta,
            sections: extras.sections,
            studio: extras.studio,
            include: opts.include || {},
            format,
        });
        const baseFile = sanitizeName(name).slice(0, 120) || 'preset';
        if (format === 'png') {
            const wantIcon = opts.include?.icon !== false;
            const imgDataUrl = (wantIcon && coverDataUrl) ? coverDataUrl : generateFallbackCardPngDataUrl(name, k, extras.folderColor);
            let parsed = PC.dataUrlToBytes(imgDataUrl);
            if (parsed && !PC.isPngBytes(parsed.bytes)) {
                const pngUrl = await resizeImageToPngDataUrl(new Blob([parsed.bytes], { type: parsed.mime || 'image/png' }));
                parsed = PC.dataUrlToBytes(pngUrl);
            }
            if (!parsed || !PC.isPngBytes(parsed.bytes)) throw new Error(Tx('Cover image could not be encoded as PNG.'));
            const pngBytes = PC.encodePresetPng(parsed.bytes, pkg.data);
            return { format: 'png', filename: `${baseFile}.png`, bytes: pngBytes, pkg };
        }
        const jsonText = JSON.stringify(pkg.data, null, 4);
        return { format: 'json', filename: `${baseFile}.json`, jsonText, pkg };
    }

    function triggerBlobDownload(blob, filename) {
        const a = document.createElement('a');
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    async function exportPreset(name, k = kind || 'openai') {
        const PC = window.__stDesktopPresetCard;
        if (!PC) { return rawExportPreset(name, k); }
        const p = pm(k);
        if (!p) return;
        const sel = p.getSelectedPresetName() === name;
        if (k === 'openai') { try { await ensureOpenAI(); } catch { /* ok */ } }
        const presetData = settingsFor(name, sel, k);
        if (!presetData) { notify(Tx('Preset not found.')); return; }
        const extras = await loadPresetExtrasForExport(name, k);
        const promptCount = k === 'openai' ? promptLists(presetData).prompts.length : 0;

        let chosenFormat = extras.iconDataUrl ? 'png' : 'json';
        let customCoverUrl = extras.iconDataUrl || null;
        const fallbackUrl = generateFallbackCardPngDataUrl(name, k, extras.folderColor);

        const wrap = el('div', 'pkg-wrap');
        const head = el('div', 'pkg-head');
        const thumb = el('img', 'pkg-thumb');
        thumb.alt = '';
        thumb.src = customCoverUrl || fallbackUrl;
        const metaBox = el('div', 'pkg-meta');
        metaBox.append(el('div', 'pkg-title', name));
        const sub = el('div', 'pkg-sub');
        sub.append(el('span', 'pkg-pill', KIND_SHORT[k] || k));
        const pickCoverBtn = el('button', 'd-ico-btn', customCoverUrl ? Tx('Change cover…') : Tx('Pick cover…'));
        pickCoverBtn.type = 'button';
        pickCoverBtn.setAttribute('data-guide', 'ui-preset-icon');
        sub.append(pickCoverBtn);
        metaBox.append(sub);
        head.append(thumb, metaBox);

        const coverInp = el('input');
        coverInp.type = 'file';
        coverInp.accept = 'image/png,image/jpeg,image/webp,image/gif';
        coverInp.hidden = true;
        pickCoverBtn.addEventListener('click', () => { coverInp.value = ''; coverInp.click(); });
        coverInp.addEventListener('change', async () => {
            const f = coverInp.files?.[0];
            if (!f) return;
            try {
                customCoverUrl = await resizeImageToPngDataUrl(f);
                thumb.src = customCoverUrl;
                chkIcon.cb.disabled = false;
                chkIcon.row.classList.remove('dis');
                chkIcon.cb.checked = true;
                chkIcon.hint.textContent = Tx('Custom picture');
                pickCoverBtn.textContent = Tx('Change cover…');
                syncNote();
            } catch (e) { ui.dlgErr.textContent = cleanErr(e); }
        });

        const fmtRow = el('div', 'pkg-fmt-row');
        const mkFmt = (fmt, title, desc) => {
            const b = el('button', 'pkg-fmt');
            b.type = 'button';
            b.dataset.fmt = fmt;
            b.setAttribute('data-guide', 'ui-preset-export');
            b.append(el('b', '', title), el('span', '', desc));
            return b;
        };
        const btnPng = mkFmt('png', '.png Preset Card', Tx('Picture card with embedded JSON'));
        const btnJson = mkFmt('json', '.json Standard Preset', Tx('Works in regular SillyTavern too'));
        fmtRow.append(btnPng, btnJson);

        const checksBox = el('div', 'pkg-checks');
        const mkChk = (key, label, hint, { checked = true, disabled = false } = {}) => {
            const row = el('label', 'pkg-chk' + (disabled ? ' dis' : ''));
            const cb = el('input');
            cb.type = 'checkbox';
            cb.dataset.expKey = key;
            cb.checked = checked && !disabled;
            cb.disabled = disabled;
            cb.setAttribute('data-guide', 'ui-preset-export');
            const lbl = el('span', '', label);
            const h = el('span', 'chk-hint', hint || '');
            row.append(cb, lbl, h);
            checksBox.append(row);
            return { row, cb, hint: h };
        };

        const chkSettings = mkChk('settings', k === 'openai' ? Tx('Sampler & generation settings') : Tx('Preset settings'), '', { checked: true });
        const chkPrompts = k === 'openai'
            ? mkChk('prompts', Tx('Prompt list & order'), Tx('{count} prompts', { count: promptCount }), { checked: true, disabled: promptCount === 0 })
            : null;
        const waiting = k === 'openai' ? window.__stDesktopVersionRegex?.countWaiting(presetData.extensions, presetData.prompts) || 0 : 0;
        const chkVersions = waiting ? mkChk('versions', Tx('Other versions of prompts'), String(waiting), { checked: true }) : null;
        const chkIcon = mkChk('icon', Tx('Icon picture'), customCoverUrl ? Tx('Custom picture') : (chosenFormat === 'png' ? Tx('Auto monogram cover') : Tx('None set')), {
            checked: !!customCoverUrl || chosenFormat === 'png',
            disabled: !customCoverUrl && chosenFormat === 'json',
        });
        const metaParts = [];
        if (extras.meta?.star) metaParts.push(Tx('Starred'));
        if (extras.meta?.folderName) metaParts.push(Tx('Folder “{name}”', { name: extras.meta.folderName }));
        if (extras.meta?.note) metaParts.push(Tx('Note'));
        const chkMeta = mkChk('meta', Tx('Note, star & folder'), metaParts.length ? metaParts.join(' · ') : Tx('None'), {
            checked: metaParts.length > 0,
            disabled: metaParts.length === 0,
        });
        const chkSections = k === 'openai'
            ? mkChk('sections', Tx('Prompt Manager Pro sections'), extras.sections ? Tx('{n} section|{n} sections', { n: extras.sections.length }) : Tx('None'), {
                checked: !!extras.sections,
                disabled: !extras.sections,
            })
            : null;
        const chkStudio = k === 'openai'
            ? mkChk('studio', Tx('Node Studio layout & frames'), extras.studio ? Tx('{count} nodes', { count: Object.keys(extras.studio.positions || {}).length }) : Tx('None'), {
                checked: !!extras.studio,
                disabled: !extras.studio,
            })
            : null;
        const presentSensitive = (PC.SENSITIVE_FIELDS || []).filter(sf => Boolean(presetData && presetData[sf]));
        const chkSensitive = presentSensitive.length
            ? mkChk('sensitive', Tx('Proxy / custom endpoint fields'), Tx('Stripped by default for safety'), { checked: false })
            : null;

        const noteEl = el('div', 'pkg-note');
        const readInclude = () => ({
            settings: !!chkSettings.cb.checked,
            prompts: chkPrompts ? !!chkPrompts.cb.checked : false,
            versions: chkVersions ? !!chkVersions.cb.checked : true,
            icon: !!chkIcon.cb.checked,
            meta: !!chkMeta.cb.checked,
            sections: chkSections ? !!chkSections.cb.checked : false,
            studio: chkStudio ? !!chkStudio.cb.checked : false,
            sensitive: chkSensitive ? !!chkSensitive.cb.checked : false,
        });
        const syncFormatUi = () => {
            btnPng.classList.toggle('active', chosenFormat === 'png');
            btnJson.classList.toggle('active', chosenFormat === 'json');
            if (chosenFormat === 'png') {
                chkIcon.cb.disabled = false;
                chkIcon.row.classList.remove('dis');
                chkIcon.hint.textContent = customCoverUrl ? Tx('Card image (custom)') : Tx('Auto monogram cover');
            } else {
                const hasCustom = !!customCoverUrl;
                chkIcon.cb.disabled = !hasCustom;
                chkIcon.row.classList.toggle('dis', !hasCustom);
                if (!hasCustom) chkIcon.cb.checked = false;
                chkIcon.hint.textContent = hasCustom ? Tx('Embedded in JSON') : Tx('None set');
            }
            const pri = ui.dlgButtons.querySelector('.dlg-btn.primary');
            if (pri) pri.textContent = chosenFormat === 'png' ? Tx('Export .png Card') : Tx('Export .json');
            syncNote();
        };
        const syncNote = () => {
            const inc = readInclude();
            const anyExtras = inc.icon || inc.meta || inc.sections || inc.studio || (inc.prompts && !!chkVersions?.cb.checked);
            if (chosenFormat === 'png') {
                noteEl.textContent = Tx('Saves a standard PNG image with your preset JSON embedded in a stpreset chunk (same method as Character Cards). Drop it back onto SillyTavern+ to import.');
            } else if (anyExtras) {
                noteEl.textContent = Tx('100% compatible with regular SillyTavern: SillyTavern imports all settings & prompts normally and safely ignores the inert SillyTavern+ extras field.');
            } else {
                noteEl.textContent = Tx('Pure vanilla SillyTavern JSON with zero extra fields.');
            }
        };
        btnPng.addEventListener('click', () => { chosenFormat = 'png'; if (!chkIcon.cb.checked) chkIcon.cb.checked = true; syncFormatUi(); });
        btnJson.addEventListener('click', () => { chosenFormat = 'json'; syncFormatUi(); });
        checksBox.addEventListener('change', syncNote);

        wrap.append(head, fmtRow, checksBox, noteEl, coverInp);

        const rawLink = el('button', 'pkg-raw-link', Tx('Raw ST export'));
        rawLink.type = 'button';
        rawLink.title = Tx("Trigger SillyTavern's built-in export button directly");
        rawLink.setAttribute('data-guide', 'ui-preset-export');
        rawLink.addEventListener('click', () => closeDialog('raw'));

        const res = await showDialog({
            title: Tx('Export preset'),
            body: wrap,
            onOpen: () => {
                ui.dlgButtons.prepend(rawLink);
                syncFormatUi();
            },
            buttons: [
                {
                    label: chosenFormat === 'png' ? Tx('Export .png Card') : Tx('Export .json'),
                    value: 'export',
                    primary: true,
                    validate: () => {
                        const inc = readInclude();
                        if (!inc.settings && !inc.prompts && !inc.icon && !inc.meta && !inc.sections && !inc.studio) {
                            return Tx('Select at least one item to export.');
                        }
                        return null;
                    },
                },
                { label: Tx('Cancel'), value: CANCEL, cancel: true },
            ],
        });
        if (res === 'raw') { await rawExportPreset(name, k); return; }
        if (res !== 'export') return;

        try {
            const art = await buildExportArtifact(name, k, {
                format: chosenFormat,
                include: readInclude(),
                coverDataUrl: customCoverUrl,
            });
            if (art.format === 'png') {
                triggerBlobDownload(new Blob([art.bytes], { type: 'image/png' }), art.filename);
            } else {
                const u = await getUtils();
                if (typeof u?.download === 'function') u.download(art.jsonText, art.filename, 'application/json');
                else triggerBlobDownload(new Blob([art.jsonText], { type: 'application/json' }), art.filename);
            }
            notify(Tx('Exported “{file}”', { file: art.filename }));
        } catch (e) {
            notify(Tx('Export failed: {reason}', { reason: cleanErr(e) }));
        }
    }

    async function parseImportFile(file) {
        const PC = window.__stDesktopPresetCard;
        if (!PC) return { ok: false, error: Tx('Preset card codec unavailable.') };
        const filename = String(file?.name || 'preset.json');
        const buf = new Uint8Array(await file.arrayBuffer());
        if (PC.isPngBytes(buf) || /\.png$/i.test(filename)) {
            const dec = PC.decodePresetPng(buf);
            if (!dec.ok) {
                const hint = !dec.hasChunk ? (' ' + Tx('(Tip: to use any image as the picture of a preset, choose Set picture… behind ⋯.)')) : '';
                return { ok: false, error: (dec.error || Tx('Invalid PNG preset card.')) + hint };
            }
            let imageDataUrl = null;
            try {
                imageDataUrl = await resizeImageToPngDataUrl(new Blob([buf], { type: 'image/png' }));
            } catch {
                imageDataUrl = PC.bytesToDataUrl(buf, 'image/png');
            }
            return PC.inspectImportPackage(dec.data, { filename, sourceFormat: 'png', imageDataUrl });
        }
        try {
            const text = new TextDecoder('utf-8').decode(buf);
            const obj = JSON.parse(text);
            return PC.inspectImportPackage(obj, { filename, sourceFormat: 'json' });
        } catch {
            return { ok: false, error: Tx('File is not a valid .json preset or .png Preset Card.') };
        }
    }

    // (page/presetcame.js remembers how it came, before one's own goes into it)
    const cameWith = (name, body, carry, what) => (kit.came ? kit.came.imported(name, body, carry, what) : carry({}));
    async function applyImportPackage(info, { targetName, targetKind = kind, include = {} }) {
        const PC = window.__stDesktopPresetCard;
        const k = normalizeKind(targetKind);
        const p = pm(k);
        if (!PC || !p) throw new Error(Tx('SillyTavern preset manager not found.'));
        const cleanName = sanitizeName(targetName);
        if (!cleanName) throw new Error(Tx('Please enter a preset name.'));

        const appliedParts = [];
        const existingNames = readNames(document.querySelector(`select[data-preset-manager-for="${k}"]`) || selectEl);
        const exists = existingNames.includes(cleanName);
        const existingPreset = exists ? p.getCompletionPresetByName?.(cleanName) : null;

        const wantSettings = !!include.settings && info.hasSettings;
        const wantPrompts = k === 'openai' && !!include.prompts && info.hasPrompts;

        if (wantSettings || wantPrompts) {
            const merged = PC.mergePresetForImport({
                existingPreset,
                incomingClean: info.cleanPreset,
                kind: k,
                include: { settings: wantSettings, prompts: wantPrompts },
            });
            if (merged && typeof merged === 'object') {
                if (k !== 'openai') merged.name = cleanName;
                const curSelected = p.getSelectedPresetName?.();
                const isReplacingActive = curSelected === cleanName;
                if (wantPrompts) await cameWith(cleanName, merged, note => kit.ai?.keep?.(cleanName, merged, { apply: !!include.keep, note }), { settings: wantSettings });
                else if (k === 'openai' && exists) await cameWith(cleanName, merged, () => {}, { prompts: false });
                await internal(async () => {
                    await p.savePreset(cleanName, merged, isReplacingActive ? undefined : { skipUpdate: true });
                    if (!isReplacingActive) registerSavedInactivePreset(k, p, cleanName, merged);
                    if (isReplacingActive && k === 'openai') await waitOpenAIApplied();
                    await settlePicker(k);
                });
                if (wantSettings) appliedParts.push(Tx('settings'));
                if (wantPrompts) appliedParts.push(Tx('prompts'));
            }
        }

        if (include.icon && info.hasIcon && info.iconDataUrl) {
            let iconUrl = info.iconDataUrl;
            try {
                const parsed = PC.dataUrlToBytes(iconUrl);
                if (parsed && parsed.bytes.length > 480 * 1024) {
                    iconUrl = await resizeImageToPngDataUrl(new Blob([parsed.bytes], { type: parsed.mime }));
                }
            } catch { /* use as-is */ }
            const ok = await setPresetIconFromDataUrl(cleanName, iconUrl, k);
            if (ok) appliedParts.push(Tx('icon'));
        }

        if (include.meta && info.hasMeta && info.meta) {
            let folderId = null;
            if (info.meta.folderName) {
                const curLib = libs.get(k) || lib;
                const match = (curLib?.folders || []).find(f => f.name.toLowerCase() === info.meta.folderName.toLowerCase());
                if (match) folderId = match.id;
                else {
                    const fr = await storeOp('addFolder', k, { name: info.meta.folderName, color: info.meta.folderColor || undefined, parent: null });
                    if (fr?.id) { takeLib(fr, k); folderId = fr.id; }
                }
            }
            const patch = {};
            if (info.meta.note) patch.note = info.meta.note;
            if (info.meta.star) patch.star = true;
            if (folderId) patch.folder = folderId;
            if (Object.keys(patch).length) {
                const mr = await storeOp('meta', k, cleanName, patch);
                takeLib(mr, k);
                appliedParts.push(Tx('note/folder'));
            }
        }

        if (k === 'openai' && include.sections && info.hasSections && info.sections) {
            try {
                const prev = await window.__stDesktopPlus?.promptmgr?.('loadGroups', cleanName).catch(() => null);
                const base = prev?.state || { compact: false, showCheckboxes: false, sections: [] };
                await window.__stDesktopPlus?.promptmgr?.('saveGroups', cleanName, {
                    compact: !!base.compact,
                    showCheckboxes: !!base.showCheckboxes,
                    sections: info.sections,
                });
                try { await (kit.parts.promptmgr?.reloadGroups?.() || kit.parts.promptmgr?.sync?.()); } catch { /* ignore */ }
                appliedParts.push(Tx('sections'));
            } catch { /* optional */ }
        }

        if (k === 'openai' && include.studio && info.hasStudio && info.studio) {
            try {
                await window.__stDesktopPlus?.studio?.('saveStudio', cleanName, info.studio);
                appliedParts.push(Tx('studio layout'));
            } catch { /* optional */ }
        }

        if (cleanName === selectedNameOf(k)) resetBaselineFor(k, 0); else captureBaselineFor(k);
        if (open && kind === k) {
            if (selectEl?.isConnected) names = readNames(selectEl);
            if (names.includes(cleanName)) activeName = cleanName;
            render();
        }
        return { name: cleanName, appliedParts };
    }

    async function openImportDialog(preloadedFile = null) {
        const PC = window.__stDesktopPresetCard;
        if (!PC) { return rawImportPreset(); }
        if (!open) names = readNames(openaiSelect()); // (without the list of presets behind it)
        const k = kind || 'openai';

        const wrap = el('div', 'pkg-wrap');
        const stage = el('div');
        wrap.append(stage);

        let inspected = null;
        let nameInp = null;
        let keepBox = null;
        let checks = {};
        let either = null; // update one or add a new one (page/presetupdate.js)

        // (what the button does stands on it)
        const syncButton = () => {
            const pri = ui.dlgButtons.querySelector('.dlg-btn.primary');
            if (!pri) return;
            const upd = either?.mode === 'update';
            pri.textContent = !either ? Tx('Import') : upd ? Tx('Update') : names.some(n => sameFile(n, sanitizeName(nameInp?.value || ''))) ? Tx('Replace') : Tx('Add');
            pri.disabled = !inspected || (upd && (!either.view.target || either.view.busy || !!either.view.error));
        };
        const renderInspectView = info => {
            inspected = info;
            ui.dlgErr.textContent = '';
            stage.replaceChildren();

            // (what "Add as a new preset" has under Details)
            const form = el('div'), canUpdate = k === 'openai' && info.hasPrompts && Array.isArray(info.cleanPreset?.prompts) && !!kit.came && !!update();
            const head = el('div', 'pkg-head');
            const thumb = el('img', 'pkg-thumb');
            thumb.alt = '';
            thumb.src = info.iconDataUrl || generateFallbackCardPngDataUrl(info.name, info.detectedKind || k);
            const metaBox = el('div', 'pkg-meta');
            const nLabel = el('label', 'prompt-label', Tx('Import as preset name'));
            nLabel.style.marginBottom = '3px';
            nLabel.style.fontSize = '.82em';
            nameInp = el('input', 'prompt-input');
            nameInp.type = 'text';
            nameInp.value = sanitizeName(info.name) || 'Imported Preset';
            // (new is new: over the one there only when somebody types its name)
            if (canUpdate) for (let i = 2, n = nameInp.value; names.some(x => sameFile(x, nameInp.value)); i++) nameInp.value = `${n} (${i})`;
            nameInp.setAttribute('data-guide', 'ui-preset-import');
            const sub = el('div', 'pkg-sub');
            const statusPill = el('span', 'pkg-pill');
            const kindPill = el('span', 'pkg-pill', info.detectedKind ? (KIND_SHORT[info.detectedKind] || info.detectedKind) : Tx('Unknown kind'));
            const syncStatus = () => {
                const nm = sanitizeName(nameInp.value);
                const exists = !!nm && names.includes(nm);
                statusPill.textContent = exists ? (canUpdate ? Tx('Replaces the one there') : Tx('Updates existing preset')) : Tx('New preset');
                statusPill.className = 'pkg-pill ' + (exists ? 'upd' : 'new');
                syncKeep();
                if (either) { either.as(nm && nm !== sanitizeName(info.name) && !exists ? nm : ''); syncButton(); }
            };
            // One's own values of the preset's settings, from the version before
            keepBox = el('input');
            keepBox.type = 'checkbox';
            keepBox.setAttribute('data-guide', 'ui-preset-import');
            let keepTouched = false;
            keepBox.addEventListener('change', () => { keepTouched = true; });
            const keepRow = el('label', 'pkg-chk'), keepHint = el('span', 'chk-hint');
            keepRow.append(keepBox, el('span', '', Tx('Keep my settings')), keepHint);
            keepRow.hidden = true;
            const syncKeep = () => {
                const nm = sanitizeName(nameInp.value), r = nm && k === 'openai' && info.hasPrompts ? kit.ai?.keep?.(nm, structuredClone(info.cleanPreset)) : null;
                keepRow.hidden = !r;
                // (nobody chose this other preset yet: only for the same name it is ticked by itself)
                keepBox.disabled = !!r && !r.any;
                if (!keepTouched || !r?.any) keepBox.checked = !!r?.any && r.sure;
                keepHint.textContent = r ? (r.from === nm ? r.said : Tx('from {from}: {said}', { from: r.from, said: r.said })) : '';
                keepRow.title = keepHint.textContent;
            };
            nameInp.addEventListener('input', syncStatus);
            syncStatus();
            sub.append(statusPill, kindPill);
            if (info.detectedKind && info.detectedKind !== k) {
                const warnPill = el('span', 'pkg-pill warn', Tx('Looks like {kind}', { kind: KIND_SHORT[info.detectedKind] || info.detectedKind }));
                sub.append(warnPill);
            }
            metaBox.append(nLabel, nameInp, sub);
            head.append(thumb, metaBox);
            form.append(head);

            const checksBox = el('div', 'pkg-checks');
            checks = {};
            const addChk = (key, label, hint, available, defaultChecked = true) => {
                if (!available) return;
                const row = el('label', 'pkg-chk');
                const cb = el('input');
                cb.type = 'checkbox';
                cb.dataset.impKey = key;
                cb.checked = defaultChecked;
                cb.setAttribute('data-guide', 'ui-preset-import');
                row.append(cb, el('span', '', label), el('span', 'chk-hint', hint || ''));
                checksBox.append(row);
                checks[key] = cb;
            };
            addChk('settings', k === 'openai' ? Tx('Sampler & generation settings') : Tx('Preset settings'), info.samplerKeyCount ? Tx('{count} fields', { count: info.samplerKeyCount }) : '', info.hasSettings, true);
            addChk('prompts', Tx('Prompt list & order'), Tx('{count} prompts', { count: info.promptCount }), k === 'openai' && info.hasPrompts, true);
            addChk('icon', Tx('Icon picture'), info.sourceFormat === 'png' ? Tx('From card image') : Tx('Embedded in JSON'), info.hasIcon, true);
            const mBits = [];
            if (info.meta?.star) mBits.push(Tx('Starred'));
            if (info.meta?.folderName) mBits.push(Tx('Folder “{name}”', { name: info.meta.folderName }));
            if (info.meta?.note) mBits.push(Tx('Note'));
            addChk('meta', Tx('Note, star & folder'), mBits.join(' · '), info.hasMeta, true);
            addChk('sections', Tx('Prompt Manager Pro sections'), Tx('{n} section|{n} sections', { n: info.sectionCount }), k === 'openai' && info.hasSections, true);
            addChk('studio', Tx('Node Studio layout & frames'), Tx('{count} nodes', { count: info.studioNodeCount }), k === 'openai' && info.hasStudio, true);
            checksBox.append(keepRow);
            form.append(checksBox);
            either = null;
            if (canUpdate) {
                const title = el('div', 'pkg-file', info.name);
                stage.append(title);
                either = update().choice(info, form, () => syncButton());
                stage.append(either.box);
                syncStatus();
            } else stage.append(form);
            syncButton();
        };

        const loadFile = async file => {
            if (!file) return;
            const parsed = await parseImportFile(file);
            if (!parsed.ok) {
                ui.dlgErr.textContent = parsed.error || Tx('Could not read preset file.');
                return;
            }
            renderInspectView(parsed);
        };

        const renderDropStep = () => {
            inspected = null;
            stage.replaceChildren();
            const drop = el('div', 'imp-drop');
            drop.setAttribute('data-guide', 'ui-preset-import');
            drop.append(
                el('b', '', Tx('Choose or drop a .json preset or .png Preset Card')),
                el('span', '', Tx('Preview contents and pick exactly what to import with checkboxes.')),
            );
            drop.addEventListener('click', () => { ui.importInput.value = ''; ui.importInput.click(); });
            drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag-over'); });
            drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'));
            drop.addEventListener('drop', e => {
                e.preventDefault();
                drop.classList.remove('drag-over');
                const f = e.dataTransfer?.files?.[0];
                if (f) loadFile(f);
            });
            stage.append(drop);
        };

        const onFilePicked = () => {
            const f = ui.importInput.files?.[0];
            if (f) loadFile(f);
        };
        ui.importInput.addEventListener('change', onFilePicked);

        const rawLink = el('button', 'pkg-raw-link', Tx('Raw ST import'));
        rawLink.type = 'button';
        rawLink.title = Tx("Open SillyTavern's built-in file importer directly");
        rawLink.setAttribute('data-guide', 'ui-preset-import');
        rawLink.addEventListener('click', () => closeDialog('raw'));

        if (preloadedFile) {
            const parsed = await parseImportFile(preloadedFile);
            if (!parsed.ok) {
                ui.importInput.removeEventListener('change', onFilePicked);
                notify(parsed.error || Tx('Could not read preset file.'));
                return;
            }
            renderInspectView(parsed);
        } else {
            renderDropStep();
        }

        const res = await showDialog({
            title: Tx('Import preset'),
            body: wrap,
            onOpen: () => {
                ui.dlgButtons.prepend(rawLink);
                syncButton();
            },
            buttons: [
                {
                    label: Tx('Import'),
                    value: 'import',
                    primary: true,
                    validate: () => {
                        if (!inspected) return Tx('Choose a .json or .png file first.');
                        if (either?.mode === 'update') return either.view.problem();
                        const nm = sanitizeName(nameInp?.value || '');
                        if (!nm) return Tx('Please enter a preset name.');
                        const any = Object.values(checks).some(cb => cb && cb.checked);
                        if (!any) return Tx('Select at least one item to import.');
                        const exists = names.includes(nm);
                        const wantBody = (checks.settings?.checked) || (checks.prompts?.checked);
                        if (!exists && !wantBody) return Tx('Preset does not exist yet — also tick settings or prompts, or enter an existing preset name.');
                        return null;
                    },
                },
                { label: Tx('Cancel'), value: CANCEL, cancel: true },
            ],
        });
        ui.importInput.removeEventListener('change', onFilePicked);
        if (res === 'raw') { await rawImportPreset(); return; }
        if (res !== 'import' || !inspected) return;

        try {
            if (either?.mode === 'update') {
                await update().run(either.view.plan, { to: sanitizeName(either.view.name.value), choices: either.view.choices, card: { icon: inspected.iconDataUrl, sections: inspected.sections, studio: inspected.studio } });
                return;
            }
            const include = {};
            for (const [key, cb] of Object.entries(checks)) include[key] = !!cb.checked;
            include.keep = !!keepBox?.checked;
            const out = await applyImportPackage(inspected, {
                targetName: nameInp?.value || inspected.name,
                targetKind: k,
                include,
            });
            notify(Tx('Imported “{name}” ({parts})', { name: out.name, parts: out.appliedParts.join(', ') || Tx('done') }));
        } catch (e) {
            notify(Tx('Import failed: {reason}', { reason: cleanErr(e) }));
        }
    }

    async function importPreset() {
        await openImportDialog(null);
    }
    async function deletePresetsFlow(targets) {
        const k = kind;
        const list = [...new Set(targets.filter(n => names.includes(n)))];
        if (!list.length) return;
        const p = pm(k);
        if (!p) return;
        // (its unsaved changes would be gone for good: that asks)
        const cur = p.getSelectedPresetName();
        if (list.includes(cur) && isDirtyKind(k) && !await confirmDialog({ title: Tx('Delete with unsaved changes?'), text: Tx("“{cur}” has changes that aren't saved. Undo brings back the saved one only.", { cur }), ok: Tx('Delete'), danger: true })) return;
        // Whole, with its connection fields: only in this page's memory, for Undo. (One that can't be read asks first.)
        const was = p.getSelectedPresetName(), copies = list.map(name => { const b = p.getCompletionPresetByName(name); return b && typeof b === 'object' ? { name, body: structuredClone(b) } : null; });
        if (copies.includes(null)) {
            const ok = await confirmDialog({ title: list.length === 1 ? Tx('Delete preset?') : Tx('Delete {count} presets?', { count: list.length }), text: (list.length > 8 ? Tx('{list}\n…\nThis cannot be undone.', { list: list.slice(0, 8).join('\n') }) : Tx('{list}\nThis cannot be undone.', { list: list.slice(0, 8).join('\n') })), ok: Tx('Delete'), danger: true });
            if (!ok) return;
        }
        const went = [];
        // (the next one in the list is chosen after, not the one in use: the same key again would mean that one)
        const from = Math.max(...list.map(n => navNames.indexOf(n))), next = navNames.slice(from + 1).find(n => !list.includes(n)) || navNames.slice(0, Math.max(0, from)).reverse().find(n => !list.includes(n));
        await internal(async () => {
            for (const name of list) {
                if (!names.includes(name)) continue;
                try {
                    const current = p.getSelectedPresetName() === name;
                    if (k === 'openai') await kit.came?.shelve?.(name);
                    await p.deletePreset(current ? undefined : name);
                    went.push(name);
                }
                catch (e) { notify(Tx('Could not delete “{name}”: {reason}', { name, reason: cleanErr(e) })); break; }
                await emitEvent('PRESET_DELETED', { apiId: k, name });
                const r = await storeOp('deleted', k, name);
                if (takeLib(r, k)) { /* lib updated */ }
                if (open && kind === k) {
                    names = readNames(selectEl);
                    render();
                }
            }
            await settlePicker(k);
        });
        captureBaselineFor(k);
        selection.clear();
        anchorName = null;
        if (open && kind === k) {
            names = readNames(selectEl);
            if (next && names.includes(next)) { activeName = next; followCurrent = false; } else if (activeName && !names.includes(activeName)) activeName = names[0] || null;
            render();
        }
        const back = copies.filter(c => c && went.includes(c.name)), now = p.getSelectedPresetName();
        if (!back.length) return;
        for (const c of back) deletedHere.push({ k, ...c, sel: c.name === was ? { was, now } : null });
        // (one after the other: Undo is for all of them since the window opened)
        const since = deletedHere.filter(x => x.k === k && (x.at === undefined || x.at === opened));
        for (const x of since) x.at = opened;
        tell(since.length === 1 ? Tx('“{name}” deleted.', { name: since[0].name }) : Tx('{count} presets deleted.', { count: since.length }), () => undoDeleted(k, since.filter(x => deletedHere.includes(x))));
    }
    // Deleted since the page began, by kind; the window's ⋯ has them once the notice is gone
    const deletedHere = [];
    let opened = 0;
    function undoDeleted(k, list = deletedHere.filter(x => x.k === k)) {
        for (const x of list) { const i = deletedHere.indexOf(x); if (i >= 0) deletedHere.splice(i, 1); }
        return putBackPresets(k, list).catch(e => { deletedHere.push(...list); tell(Tx('Could not put back: {reason}', { reason: cleanErr(e) })); });
    }
    // list: [{ name, body, sel }], sel: { was: it was in use, now: the one SillyTavern took instead }
    async function putBackPresets(k, list) {
        const p = pm(k);
        if (!p) return;
        const here = () => { const n = p.getPresetList().preset_names; return Array.isArray(n) ? n : Object.keys(n); }, done = [];
        await internal(async () => {
            for (const { name, body, sel } of list) {
                if (here().some(n => sameFile(n, name))) { tell(Tx('There is a preset “{name}” again: the deleted one stays away.', { name })); continue; }
                // (the one that was in use is in use again, unless another one was chosen since)
                const use = sel && sel.was === name && p.getSelectedPresetName() === sel.now;
                await p.savePreset(name, body, use ? undefined : { skipUpdate: true });
                if (use) { if (k === 'openai') await waitOpenAIApplied(); } else registerSavedInactivePreset(k, p, name, body);
                if (k === 'openai') await kit.came?.shelve?.(name, true);
                done.push(name);
            }
            await settlePicker(k);
        });
        captureBaselineFor(k);
        if (open && kind === k) { names = readNames(selectEl); if (done.length) { activeName = done[0]; followCurrent = false; } scheduleRefresh(10); }
        if (done.length) tell(done.length === 1 ? Tx('“{done}” is back.', { done: done[0] }) : Tx('{count} presets are back.', { count: done.length }));
    }
    async function openSortDialog() {
        const k = kind;
        if (names.length < 2) return;
        const base = ordered(names, lib.order);
        const suggestion = await storeOp('suggestSort', base);
        if (!Array.isArray(suggestion)) { notify(Tx('Could not sort the presets.')); return; }
        const set = new Set(names);
        const seen = new Set();
        const next = [];
        for (const n of suggestion) if (set.has(n) && !seen.has(n)) { seen.add(n); next.push(n); }
        for (const n of base) if (!seen.has(n)) { seen.add(n); next.push(n); }
        const changed = next.some((n, i) => n !== base[i]);
        const wrap = el('div', 'sort-wrap');
        wrap.append(el('div', '', Tx('Groups presets by name: same maker or family together, versions and dates newest first. Only the preset names are looked at — no AI, nothing is sent.')));
        const cols = el('div', 'sort-cols');
        const makeCol = (title, list, mark) => {
            const c = el('div', 'sort-col');
            c.append(el('h5', '', title));
            const box = el('div', 'sort-list');
            list.slice(0, 100).forEach((n, i) => {
                const item = el('div', 'sort-item' + (mark && base[i] !== n ? ' changed' : ''), n);
                item.title = n;
                box.append(item);
            });
            if (list.length > 100) box.append(el('div', 'sort-hint', Tx('…and {list} more', { list: list.length - 100 })));
            c.append(box);
            return c;
        };
        cols.append(makeCol(Tx('Current order ({base})', { base: base.length }), base, false), makeCol(Tx('New order ({next})', { next: next.length }), next, true));
        wrap.append(cols);
        if (!changed) wrap.append(el('div', 'sort-hint', Tx('These presets are already in this order.')));
        const res = await showDialog({
            title: Tx('Sort for me'),
            body: wrap,
            buttons: [
                { label: Tx('Apply'), value: 'apply', primary: true },
                { label: Tx('Cancel'), value: CANCEL, cancel: true },
            ],
        });
        if (res !== 'apply' || !changed) return;
        const r = await storeOp('applySort', k, next);
        if (takeLib(r, k)) {
            const set2 = collapsed.get(k);
            if (set2) set2.delete('all');
            render();
            notify(Tx('Presets sorted. Use Undo sort to go back.'));
        } else notify(Tx('Could not save the new order.'));
    }
    async function undoSort() {
        const k = kind;
        if (!lib?.orderUndo) return;
        const r = await storeOp('undoSort', k);
        if (takeLib(r, k)) { render(); notify(Tx('Sort undone.')); }
        else notify(Tx('Nothing to undo.'));
    }

    const COMPARE_PARAMS = [
        ['openai_max_context', Tx('Context size')],
        ['openai_max_tokens', Tx('Reply length')],
        ['temperature', Tx('Temperature')],
        ['top_p', Tx('Top P')],
        ['top_k', Tx('Top K')],
        ['min_p', Tx('Min P')],
        ['top_a', Tx('Top A')],
        ['frequency_penalty', Tx('Frequency penalty')],
        ['presence_penalty', Tx('Presence penalty')],
        ['repetition_penalty', Tx('Repetition penalty')],
        ['seed', Tx('Seed')],
        ['n', Tx('Choices (n)')],
        ['reasoning_effort', Tx('Reasoning effort')],
        ['verbosity', Tx('Verbosity')],
        ['stream_openai', Tx('Streaming')],
    ];

    function fmtCompareVal(v) {
        if (v === undefined || v === null || v === '') return '—';
        if (typeof v === 'boolean') return v ? Tx('On') : Tx('Off');
        if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '—';
        return String(v);
    }

    // A setting as it counts: one on Default isn't sent, whatever its number
    const inPreset = (s, key) => { if (!s || typeof s !== 'object') return undefined; const v = window.__stDesktopModelFit?.valueIn(s, key); return v === undefined ? s[key] ?? (/^(reasoning_effort|verbosity)$/.test(key) ? 'auto' : undefined) : v === '' ? Tx('Default (not sent)') : v; };

    function diffPresets(settingsA, settingsB) {
        const paramDiffs = [];
        for (const [key, label] of COMPARE_PARAMS) {
            const aVal = inPreset(settingsA, key), bVal = inPreset(settingsB, key);
            if (fmtCompareVal(aVal) !== fmtCompareVal(bVal)) {
                paramDiffs.push({ key, label, a: fmtCompareVal(aVal), b: fmtCompareVal(bVal) });
            }
        }
        const listA = promptLists(settingsA);
        const listB = promptLists(settingsB);
        const mapA = new Map(listA.prompts.map(p => [p.identifier, p]));
        const mapB = new Map(listB.prompts.map(p => [p.identifier, p]));
        const allIds = [];
        const seen = new Set();
        for (const p of listA.prompts) { if (!seen.has(p.identifier)) { seen.add(p.identifier); allIds.push(p.identifier); } }
        for (const p of listB.prompts) { if (!seen.has(p.identifier)) { seen.add(p.identifier); allIds.push(p.identifier); } }
        const promptDiffs = [], V = window.__stDesktopPromptVersions, versA = V?.versionsIn(settingsA?.extensions, listA.prompts) || {}, versB = V?.versionsIn(settingsB?.extensions, listB.prompts) || {};
        // (which version is shown, how many there are)
        const versionTag = id => {
            const a = versA[id], b = versB[id], shown = r => r.list.find(v => v.id === r.on).name, rest = r => JSON.stringify(r.list.filter(v => v.body).map(v => [v.name, v.body]));
            if (!a && !b) return null;
            const text = a?.list.length !== b?.list.length ? Tx('Versions: {list} → {list2}', { list: a?.list.length || 1, list2: b?.list.length || 1 }) : shown(a) !== shown(b) ? `“${shown(a)}” → “${shown(b)}”` : rest(a) !== rest(b) ? Tx('Other version edited') : '';
            return text && { cls: 'edited', text };
        };
        const textOf = p => typeof p?.content === 'string' ? p.content : (typeof p?.system_prompt === 'string' ? p.system_prompt : '');
        for (const id of allIds) {
            const pA = mapA.get(id);
            const pB = mapB.get(id);
            const name = pA?.name || pB?.name || id;
            if (pA && !pB) {
                promptDiffs.push({ id, name, tags: [{ cls: 'only-a', text: Tx('Only in A') }] });
                continue;
            }
            if (!pA && pB) {
                promptDiffs.push({ id, name, tags: [{ cls: 'only-b', text: Tx('Only in B') }] });
                continue;
            }
            const onA = listA.flags.get(id) !== false;
            const onB = listB.flags.get(id) !== false;
            const tA = textOf(pA);
            const tB = textOf(pB);
            const tags = [];
            if (onA !== onB) tags.push({ cls: 'toggle', text: onA ? Tx('On → Off') : Tx('Off → On') });
            if (tA !== tB) {
                const delta = tB.length - tA.length;
                const sign = delta > 0 ? `+${delta}` : String(delta);
                tags.push({ cls: 'edited', text: Tx('Edited ({count} chars)', { count: sign }) });
            }
            const vt = versionTag(id); if (vt) tags.push(vt);
            if (tags.length) promptDiffs.push({ id, name, tags });
        }
        return { paramDiffs, promptDiffs };
    }

    async function openCompareDialog(presetA, presetB) {
        if (kind !== 'openai' || names.length < 2 || !names.includes(presetA)) return;
        try { await ensureOpenAI(); } catch { /* fallback to saved JSON */ }
        const cur = selectedNameOf(kind);
        const others = ordered(names, lib.order).filter(n => n !== presetA);
        if (!others.length) return;
        let other = (presetB && others.includes(presetB))
            ? presetB
            : (cur && others.includes(cur) ? cur : others[0]);

        const wrap = el('div', 'cmp-wrap');
        const head = el('div', 'cmp-head');
        const aLbl = el('span', 'cmp-a');
        const aIco = getIconUrl(kind, presetA);
        if (aIco) {
            const im = el('img', 'cmp-ico');
            im.src = aIco;
            im.alt = '';
            aLbl.append(im);
        }
        aLbl.append(document.createTextNode(`A: ${presetA}`));
        aLbl.title = presetA;
        const vs = el('span', 'cmp-vs', Tx('vs'));
        const sel = el('select', 'cmp-select');
        sel.setAttribute('aria-label', Tx('Preset to compare against'));
        sel.setAttribute('data-guide', 'ui-preset-compare');
        for (const n of others) {
            const opt = el('option', '', `B: ${n}`);
            opt.value = n;
            if (n === other) opt.selected = true;
            sel.append(opt);
        }
        head.append(aLbl, vs, sel);

        const summary = el('div', 'cmp-summary');
        const content = el('div', 'cmp-content');
        wrap.append(head, summary, content);

        const renderDiff = () => {
            other = sel.value;
            const sA = settingsFor(presetA, presetA === cur);
            const sB = settingsFor(other, other === cur);
            const { paramDiffs, promptDiffs } = diffPresets(sA, sB);
            summary.textContent = (promptDiffs.length === 1 ? Tx('{n} setting difference · {prompts} prompt difference (read-only)|{n} setting differences · {prompts} prompt difference (read-only)', { n: paramDiffs.length, prompts: promptDiffs.length }) : Tx('{n} setting difference · {prompts} prompt differences (read-only)|{n} setting differences · {prompts} prompt differences (read-only)', { n: paramDiffs.length, prompts: promptDiffs.length }));
            content.replaceChildren();

            const pSec = el('div', 'cmp-sec');
            pSec.append(el('h5', '', Tx('Sampler & Generation Settings')));
            if (!paramDiffs.length) {
                pSec.append(el('div', 'cmp-none', Tx('All sampler settings are identical.')));
            } else {
                const tbl = el('table', 'cmp-tbl');
                const thead = el('thead');
                const hr = el('tr');
                hr.append(el('th', '', Tx('Setting')), el('th', '', 'A'), el('th', '', 'B'));
                thead.append(hr);
                const tbody = el('tbody');
                for (const d of paramDiffs) {
                    const tr = el('tr');
                    tr.append(el('td', '', d.label), el('td', 'num', d.a), el('td', 'num', d.b));
                    tbody.append(tr);
                }
                tbl.append(thead, tbody);
                pSec.append(tbl);
            }
            content.append(pSec);

            const mSec = el('div', 'cmp-sec');
            mSec.append(el('h5', '', Tx('Prompts')));
            if (!promptDiffs.length) {
                mSec.append(el('div', 'cmp-none', Tx('Prompts are identical.')));
            } else {
                const plist = el('div', 'cmp-plist');
                for (const d of promptDiffs) {
                    const row = el('div', 'cmp-prow');
                    const nm = el('span', 'cmp-pname', d.name);
                    nm.title = d.name;
                    row.append(nm);
                    for (const t of d.tags) row.append(el('span', `cmp-tag ${t.cls}`, t.text));
                    plist.append(row);
                }
                mSec.append(plist);
            }
            content.append(mSec);
        };

        sel.addEventListener('change', renderDiff);
        renderDiff();

        await showDialog({
            title: Tx('Compare presets'),
            body: wrap,
            wide: true,
            buttons: [{ label: Tx('Close'), value: 'close', primary: true, cancel: true }],
        });
    }

    async function reorderPresets(movedNames, targetName, after, targetFolder) {
        const k = kind;
        const base = ordered(names, lib.order);
        const movedSet = new Set(movedNames.filter(n => names.includes(n)));
        if (!movedSet.size || !names.includes(targetName) || movedSet.has(targetName)) return;
        const movedOrdered = base.filter(n => movedSet.has(n));
        const rest = base.filter(n => !movedSet.has(n));
        const idx = rest.indexOf(targetName);
        if (idx < 0) return;
        rest.splice(after ? idx + 1 : idx, 0, ...movedOrdered);
        if (targetFolder !== undefined) {
            const needMove = movedOrdered.filter(n => (metaOf(n)?.folder || null) !== targetFolder);
            if (needMove.length) {
                const mr = await storeOp('move', k, needMove, targetFolder);
                takeLib(mr, k);
            }
        }
        const changed = rest.some((n, i) => n !== base[i]);
        if (changed) {
            const r = await storeOp('applySort', k, rest);
            if (takeLib(r, k)) render();
            else notify(Tx('Could not save the new order.'));
        } else {
            render();
        }
    }

    // ---- drag into folders & manual reorder ----
    function startDrag(e, type, name, folderId) {
        cleanupDrag();
        drag = {
            type, name, folderId, x: e.clientX, y: e.clientY, active: false, names: null,
            targetEl: null, targetFolder: null, targetNone: false,
            dropLineEl: null, targetRowName: null, dropAfter: false, targetRowFolder: undefined,
        };
        window.addEventListener('pointermove', onDragMove);
        window.addEventListener('pointerup', onDragEnd);
        window.addEventListener('pointercancel', onDragCancel);
    }
    function cleanupDrag() {
        if (!drag) return;
        window.removeEventListener('pointermove', onDragMove);
        window.removeEventListener('pointerup', onDragEnd);
        window.removeEventListener('pointercancel', onDragCancel);
        const d = drag;
        drag = null;
        try { d.targetEl?.classList.remove('drop-hover'); } catch { /* gone */ }
        try { d.dropLineEl?.classList.remove('drop-before', 'drop-after'); } catch { /* gone */ }
        if (d.active) {
            for (const n of d.names || []) for (const r of rowsByName.get(n) || []) r.classList.remove('dragging');
            if (built && d.type === 'folder' && d.folderId) {
                for (const r of ui.list.querySelectorAll('.folder-row.dragging')) r.classList.remove('dragging');
            }
            if (built) { ui.ghost.hidden = true; ui.panel.classList.remove('dragging'); }
        }
    }
    function onDragMove(e) {
        if (!drag) return;
        if (!drag.active) {
            if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
            if (drag.type === 'preset') {
                if (!(selection.has(drag.name) && selection.size > 1)) {
                    selection = new Set([drag.name]);
                    refreshRowStates();
                }
                drag.names = [...selection].filter(n => names.includes(n));
                if (!drag.names.length) { cleanupDrag(); return; }
                ui.ghost.textContent = drag.names.length === 1 ? drag.names[0] : Tx('{count} presets', { count: drag.names.length });
                for (const n of drag.names) for (const r of rowsByName.get(n) || []) r.classList.add('dragging');
            } else {
                const f = folderById(drag.folderId);
                if (!f) { cleanupDrag(); return; }
                ui.ghost.textContent = Tx('Folder: {name}', { name: f.name });
                for (const r of ui.list.querySelectorAll(`.folder-row[data-folder="${drag.folderId}"]`)) r.classList.add('dragging');
            }
            drag.active = true;
            ui.ghost.hidden = false;
            ui.panel.classList.add('dragging');
        }
        if (e.cancelable) e.preventDefault();
        ui.ghost.style.left = `${e.clientX + 12}px`;
        ui.ghost.style.top = `${e.clientY + 12}px`;
        const under = root?.elementFromPoint ? root.elementFromPoint(e.clientX, e.clientY) : null;
        const folderEl = under?.closest?.('.folder-row[data-folder]') || null;
        const noneEl = under?.closest?.('.folder-row[data-nofolder]') || null;
        let targetEl = folderEl || noneEl;
        let targetId = folderEl ? folderEl.dataset.folder : null;
        if (drag.type === 'folder' && targetId) {
            const t = folderById(targetId);
            // Folders nest one level: only a top-level folder can take another,
            // and never itself.
            if (targetId === drag.folderId || !t || t.parent) { targetEl = null; targetId = null; }
        }
        if (drag.targetEl !== targetEl) {
            try { drag.targetEl?.classList.remove('drop-hover'); } catch { /* gone */ }
            targetEl?.classList.add('drop-hover');
            drag.targetEl = targetEl;
        }
        drag.targetFolder = targetId;
        drag.targetNone = !!noneEl && !folderEl && !!targetEl;

        // Manual drag-to-reorder between preset rows when not hovering a folder row.
        let dropLineEl = null;
        let targetRowName = null;
        let dropAfter = false;
        let targetRowFolder = undefined;
        if (drag.type === 'preset' && !targetEl) {
            const rowEl = under?.closest?.('.row[data-name]') || null;
            const rname = rowEl?.dataset?.name || '';
            if (rowEl && rname && !drag.names.includes(rname) && !rowEl.closest('[data-section="recent"]')) {
                const rect = rowEl.getBoundingClientRect();
                dropLineEl = rowEl;
                targetRowName = rname;
                dropAfter = e.clientY >= rect.top + rect.height / 2;
                if (rowEl.closest('[data-section="folders"]')) {
                    targetRowFolder = metaOf(rname)?.folder || null;
                }
            }
        }
        if (drag.dropLineEl && drag.dropLineEl !== dropLineEl) {
            try { drag.dropLineEl.classList.remove('drop-before', 'drop-after'); } catch { /* gone */ }
        }
        if (dropLineEl) {
            dropLineEl.classList.toggle('drop-before', !dropAfter);
            dropLineEl.classList.toggle('drop-after', dropAfter);
        }
        drag.dropLineEl = dropLineEl;
        drag.targetRowName = targetRowName;
        drag.dropAfter = dropAfter;
        drag.targetRowFolder = targetRowFolder;

        const lr = ui.list.getBoundingClientRect();
        if (e.clientX >= lr.left && e.clientX <= lr.right && e.clientY >= lr.top && e.clientY <= lr.bottom) {
            if (e.clientY < lr.top + 26) ui.list.scrollTop -= 14;
            else if (e.clientY > lr.bottom - 26) ui.list.scrollTop += 14;
        }
    }
    function onDragEnd(e) {
        const d = drag;
        if (!d) return;
        const hadFolderTarget = d.active && !!d.targetEl;
        const hadRowTarget = d.active && !hadFolderTarget && !!d.targetRowName;
        const targetNone = d.targetNone;
        const targetFolder = d.targetFolder;
        const targetRowName = d.targetRowName;
        const dropAfter = d.dropAfter;
        const targetRowFolder = d.targetRowFolder;
        if (d.active) {
            suppressClickUntil = performance.now() + 300;
            if (e?.cancelable) e.preventDefault();
        }
        cleanupDrag();
        if (!hadFolderTarget && !hadRowTarget) return;
        if (d.type === 'preset') {
            // The dragged presets were only selected for the drag.
            selection = new Set();
            anchorName = null;
            if (built) refreshRowStates();
            if (hadFolderTarget) {
                const folderId = targetNone ? null : targetFolder;
                moveToFolder(d.names || [], folderId).catch(err => notify(cleanErr(err)));
            } else if (hadRowTarget) {
                reorderPresets(d.names || [], targetRowName, dropAfter, targetRowFolder).catch(err => notify(cleanErr(err)));
            }
        } else if (d.folderId && hadFolderTarget) {
            const f = folderById(d.folderId);
            if (!f) return;
            if (targetNone) {
                if (f.parent) moveFolderTo(d.folderId, null).catch(err => notify(cleanErr(err)));
                return;
            }
            const target = folderById(targetFolder);
            if (!target || target.id === f.id || target.parent) return;
            if (f.parent !== target.id) moveFolderTo(d.folderId, target.id).catch(err => notify(cleanErr(err)));
        }
    }
    function onDragCancel() { cleanupDrag(); }

    // ---- list events ----
    function onListClick(e) {
        if (performance.now() < suppressClickUntil || menuPress) return;
        const t = e.target;
        const starBtn = t?.closest?.('.star');
        if (starBtn) {
            const name = starBtn.closest('.row')?.dataset.name;
            if (name) setStar([name], !metaOf(name)?.star);
            return;
        }
        const more = t?.closest?.('.more');
        if (more) { const r = more.getBoundingClientRect(); menuFor(more.closest('.row').dataset.name, r.right, r.bottom + 2, { from: more, byKey: e.detail === 0 }); return; }
        const collapse = t?.closest?.('[data-collapse]');
        if (collapse) { toggleCollapsed(collapse.dataset.collapse); return; }
        const frow = t?.closest?.('.folder-row');
        if (frow) {
            if (frow.dataset.nofolder) toggleCollapsed('f:__none__');
            else if (frow.dataset.folder) toggleCollapsed(`f:${frow.dataset.folder}`);
            return;
        }
        const row = t?.closest?.('.row');
        if (!row?.dataset.name) return;
        const name = row.dataset.name;
        if (e.shiftKey) {
            const nav = navNames;
            const a = anchorName && nav.includes(anchorName) ? nav.indexOf(anchorName) : nav.indexOf(name);
            const b = nav.indexOf(name);
            if (a >= 0 && b >= 0) {
                const [lo, hi] = a < b ? [a, b] : [b, a];
                if (!(e.ctrlKey || e.metaKey)) selection = new Set();
                for (let i = lo; i <= hi; i++) selection.add(nav[i]);
                anchorName = name;
                refreshRowStates();
                return;
            }
        }
        if (e.ctrlKey || e.metaKey) {
            if (selection.has(name)) selection.delete(name); else selection.add(name);
            anchorName = name;
            refreshRowStates();
            return;
        }
        anchorName = name;
        activate(name).catch(err => notify(cleanErr(err)));
    }
    function onListOver(e) {
        if (drag?.active) return;
        if (root && ui?.dNote && root.activeElement === ui.dNote) return;
        const row = e.target?.closest?.('.row');
        if (!row?.dataset.name) return;
        const name = row.dataset.name;
        if (name !== activeName) setActive(name);
    }
    function onListPointerDown(e) {
        byMenuKey = false;
        if (e.button !== 0 || drag) return;
        const t = e.target;
        if (t?.closest?.('.star, .more')) return;
        const row = t?.closest?.('.row');
        if (row?.dataset.name) { startDrag(e, 'preset', row.dataset.name, null); return; }
        const frow = t?.closest?.('.folder-row[data-folder]');
        if (frow?.dataset.folder) startDrag(e, 'folder', null, frow.dataset.folder);
    }
    function onListContextMenu(e) {
        e.preventDefault();
        e.stopPropagation();
        if (drag?.active) return;
        const row = e.target?.closest?.('.row');
        if (row?.dataset.name) { menuFor(row.dataset.name, e.clientX, e.clientY); return; }
        // (the key for the menu: it is for the preset the list is at)
        if (byMenuKey && root.activeElement === ui.list && activeName) { const r = rowsByName.get(activeName)?.[0]?.getBoundingClientRect(); if (r) { menuFor(activeName, r.left + 40, r.bottom, { from: ui.list, byKey: true }); return; } }
        const frow = e.target?.closest?.('.folder-row[data-folder]');
        if (frow?.dataset.folder) { openFolderMenu(e.clientX, e.clientY, frow.dataset.folder); return; }
        openMenu(windowItems(), e.clientX, e.clientY);
    }
    // The menu of a preset, or of all that are marked when it is one of them.
    function menuFor(name, x, y, opts) {
        if (!selection.has(name)) selection = new Set([name]);
        anchorName = name;
        activeName = name;
        refreshRowStates();
        showDetails(name);
        openPresetMenu(x, y, [...selection].filter(n => names.includes(n)), opts);
    }
    function moveSubmenu(targets) {
        const items = [];
        const list = lib?.folders || [];
        const tops = list.filter(f => !f.parent);
        items.push({ label: Tx('Not in a folder'), run: () => moveToFolder(targets, null) });
        if (tops.length) items.push('-');
        for (const f of tops) {
            items.push({ label: f.name, color: f.color, run: () => moveToFolder(targets, f.id) });
            for (const c of list.filter(x => x.parent === f.id)) {
                items.push({ label: `└ ${c.name}`, color: c.color, run: () => moveToFolder(targets, c.id) });
            }
        }
        items.push('-');
        items.push({
            label: Tx('+ New folder…'),
            run: async () => {
                const id = await createFolder(null);
                if (id) await moveToFolder(targets, id);
            },
        });
        return items;
    }
    function openPresetMenu(x, y, targets, opts) {
        const one = targets.length === 1;
        const name = targets[0];
        const meta = one ? metaOf(name) : null;
        const cur = selectedNameOf(kind);
        const items = [];
        if (one) {
            if (name === cur && isDirty()) items.push({ label: Tx('Save changes'), guide: 'ui-preset-save', run: () => saveCurrentPreset().catch(e => notify(cleanErr(e))) });
            if (!showsDetails) items.push({ label: Tx('Details'), guide: 'ui-preset-details', run: () => { activeName = name; followCurrent = false; setDetails(true); refreshRowStates(); } });
        }
        const starred = targets.filter(n => metaOf(n)?.star).length;
        if (starred < targets.length) items.push({ label: one ? Tx('Star') : Tx('Star selected'), guide: 'ui-preset-fav', run: () => setStar(targets, true) });
        if (starred > 0) items.push({ label: one ? Tx('Unstar') : Tx('Unstar selected'), guide: 'ui-preset-fav', run: () => setStar(targets, false) });
        items.push('-');
        items.push({ label: Tx('Move to folder…'), guide: 'ui-preset-move', submenu: () => moveSubmenu(targets) });
        items.push({ label: Tx('New folder…'), guide: 'ui-preset-folder', run: () => createFolder(null) });
        if (one) {
            items.push('-');
            if (kind === 'openai' && names.length >= 2) {
                items.push({
                    label: name !== cur && cur ? Tx('Compare with current…') : Tx('Compare with…'),
                    guide: 'ui-preset-compare',
                    run: () => openCompareDialog(name, name !== cur && cur ? cur : undefined).catch(e => notify(cleanErr(e))),
                });
            }
            items.push({ label: Tx('Set picture…'), guide: 'ui-preset-icon', run: () => pickIconFileFor(name) });
            if (getIconUrl(kind, name)) {
                items.push({ label: Tx('Remove picture'), guide: 'ui-preset-icon', run: () => clearPresetIcon(name).catch(e => notify(cleanErr(e))) });
            }
            items.push({ label: Tx('Rename…'), key: 'F2', run: () => promptRenamePreset(name) });
            items.push({ label: Tx('Duplicate'), key: 'Ctrl+D', run: () => duplicatePreset(name).catch(e => notify(cleanErr(e))) });
            if (kind === 'openai' && kit.came && update()) {
                const was = update().before(name);
                if (names.length >= 2) items.push({ label: Tx('Update from another preset…'), guide: 'ui-preset-update', run: () => update().openBetween({ target: name }).catch(e => notify(cleanErr(e))) });
                if (was) items.push({ label: Tx('Back to “{was}”', { was }), guide: 'ui-preset-update', run: () => update().back(name) });
            }
            items.push({ label: Tx('Export…'), guide: 'ui-preset-export', run: () => exportPreset(name).catch(e => notify(cleanErr(e))) });
            items.push('-');
            items.push({ label: Tx('Delete'), key: Tx('Del'), danger: true, run: () => deletePresetsFlow([name]).catch(e => notify(cleanErr(e))) });
        } else {
            items.push('-');
            items.push({ label: Tx('Delete {count} presets', { count: targets.length }), key: Tx('Del'), danger: true, run: () => deletePresetsFlow(targets).catch(e => notify(cleanErr(e))) });
        }
        openMenu(items, x, y, opts);
    }
    function openFolderMenu(x, y, id) {
        const f = folderById(id);
        if (!f) return;
        const items = [
            { label: Tx('Rename…'), run: () => renameFolder(id) },
            {
                label: Tx('Colour'),
                submenu: () => COLORS.map((c, i) => ({
                    label: [Tx('Red'), Tx('Yellow'), Tx('Green'), Tx('Cyan'), Tx('Blue'), Tx('Purple'), Tx('Orange'), Tx('Grey')][i] || c,
                    color: c,
                    run: () => applyFolderColor(id, c),
                })),
            },
        ];
        if (f.parent) {
            items.push({ label: Tx('Move to top level'), run: () => moveFolderTo(id, null) });
        } else {
            items.push({
                label: Tx('Move into folder…'),
                submenu: () => {
                    const tops = (lib?.folders || []).filter(x => !x.parent && x.id !== id);
                    if (!tops.length) return [{ label: Tx('No other folders'), disabled: true }];
                    return tops.map(x => ({ label: x.name, color: x.color, run: () => moveFolderTo(id, x.id) }));
                },
            });
        }
        items.push('-');
        items.push({ label: Tx('Delete folder…'), danger: true, run: () => deleteFolderFlow(id) });
        openMenu(items, x, y);
    }

    function onPromptToggle(e) {
        const cb = e.target?.closest?.('input[data-prompt]');
        if (!cb) return;
        const name = detailsName;
        const identifier = cb.dataset.prompt;
        const enabled = cb.checked;
        const prow = cb.closest('.prow');
        prow?.classList?.toggle('off', !enabled);
        togglePrompt(identifier, enabled)
            .then(() => {
                if (!built) return;
                if (detailsName === name) showDetails(name);
                updateDirty();
            })
            .catch(err => {
                cb.checked = !enabled;
                prow?.classList?.toggle('off', !cb.checked);
                notify(cleanErr(err));
            });
    }

    function wireUi() {
        ui.closeBtn.addEventListener('click', () => closePicker());
        ui.search.addEventListener('input', () => {
            // (the window keeps its size while one types)
            if (!query) ui.panel.style.minHeight = `${ui.panel.offsetHeight}px`;
            query = ui.search.value.trim();
            if (!query) ui.panel.style.minHeight = '';
            renderList();
            if (!activeName || !navNames.includes(activeName)) activeName = navNames[0] || null;
            followCurrent = !!activeName && activeName === selectedNameOf(kind);
            refreshRowStates();
            showDetails(activeName);
        });
        ui.list.addEventListener('click', onListClick);
        ui.list.addEventListener('pointerover', onListOver);
        ui.list.addEventListener('pointerdown', onListPointerDown);
        ui.list.addEventListener('contextmenu', onListContextMenu);
        ui.dPrompts.addEventListener('change', onPromptToggle);
        ui.dNote.addEventListener('input', () => {
            clearTimeout(noteTimer);
            noteTimer = setTimeout(() => { saveNote().catch(() => {}); }, 400);
        });
        ui.dNote.addEventListener('blur', () => { saveNote().catch(() => {}); });
        ui.dUse.addEventListener('click', () => {
            const name = ui.dUse.dataset.name;
            if (name) activate(name).catch(err => notify(cleanErr(err)));
        });
        ui.dCompare.addEventListener('click', () => {
            const name = ui.dCompare.dataset.name;
            if (name) openCompareDialog(name).catch(err => notify(cleanErr(err)));
        });
        ui.dStudio.addEventListener('click', async () => {
            const name = ui.dStudio.dataset.name;
            const cur = selectedNameOf(kind);
            if (name && name !== cur) {
                try { await activate(name); } catch { return; }
            }
            closePicker();
            setTimeout(() => kit.parts.prompteditor?.open?.(), 120);
        });
        ui.dSave.addEventListener('click', () => {
            if (ui.dSave.dataset.name) saveCurrentPreset().catch(err => notify(cleanErr(err)));
        });
        ui.dExport.addEventListener('click', () => {
            const name = ui.dExport.dataset.name;
            if (name) exportPreset(name).catch(err => notify(cleanErr(err)));
        });
        ui.dIcoSlot.addEventListener('click', () => {
            const name = ui.dIcoSlot.dataset.name;
            if (name) pickIconFileFor(name);
        });
        ui.dSetIco.addEventListener('click', () => {
            const name = ui.dSetIco.dataset.name;
            if (name) pickIconFileFor(name);
        });
        ui.dClearIco.addEventListener('click', () => {
            const name = ui.dClearIco.dataset.name;
            if (name) clearPresetIcon(name).catch(err => notify(cleanErr(err)));
        });
        let panelDragDepth = 0;
        const isFileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');
        ui.dIcoSlot.addEventListener('dragenter', e => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            e.stopPropagation();
            panelDragDepth = 0;
            ui.dropVeil.hidden = true;
            ui.dIcoSlot.classList.add('drag-over');
        });
        ui.dIcoSlot.addEventListener('dragover', e => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            ui.dropVeil.hidden = true;
            ui.dIcoSlot.classList.add('drag-over');
        });
        ui.dIcoSlot.addEventListener('dragleave', () => ui.dIcoSlot.classList.remove('drag-over'));
        ui.dIcoSlot.addEventListener('drop', e => {
            e.preventDefault();
            e.stopPropagation();
            panelDragDepth = 0;
            ui.dropVeil.hidden = true;
            ui.dIcoSlot.classList.remove('drag-over');
            const f = e.dataTransfer?.files?.[0];
            const name = ui.dIcoSlot.dataset.name;
            if (f && name) setPresetIconFromFile(name, f).catch(err => notify(cleanErr(err)));
        });
        ui.iconInput.addEventListener('change', () => {
            const f = ui.iconInput.files?.[0];
            const target = pendingIconTarget;
            pendingIconTarget = null;
            if (f && target) setPresetIconFromFile(target.name, f, target.kind).catch(err => notify(cleanErr(err)));
        });
        ui.panel.addEventListener('dragenter', e => {
            if (!isFileDrag(e) || dialogState) return;
            e.preventDefault();
            panelDragDepth++;
            ui.dropVeil.hidden = false;
        });
        ui.panel.addEventListener('dragover', e => {
            if (!isFileDrag(e) || dialogState) return;
            e.preventDefault();
        });
        ui.panel.addEventListener('dragleave', e => {
            if (!isFileDrag(e)) return;
            panelDragDepth = Math.max(0, panelDragDepth - 1);
            if (panelDragDepth === 0) ui.dropVeil.hidden = true;
        });
        ui.panel.addEventListener('drop', e => {
            if (!isFileDrag(e) || dialogState) return;
            e.preventDefault();
            panelDragDepth = 0;
            ui.dropVeil.hidden = true;
            const f = e.dataTransfer?.files?.[0];
            if (f) openImportDialog(f).catch(err => notify(cleanErr(err)));
        });
        ui.bulkStar.addEventListener('click', () => setStar([...selection], true).catch(err => notify(cleanErr(err))));
        ui.bulkUnstar.addEventListener('click', () => setStar([...selection], false).catch(err => notify(cleanErr(err))));
        ui.bulkMove.addEventListener('click', async () => {
            const targets = [...selection].filter(n => names.includes(n));
            if (!targets.length) return;
            const v = await pickFolderDialog(Tx('Move {n} preset to…|Move {n} presets to…', { n: targets.length }));
            if (v === CANCEL) return;
            if (v === '__new__') {
                const id = await createFolder(null);
                if (id) await moveToFolder(targets, id);
                return;
            }
            await moveToFolder(targets, v).catch(err => notify(cleanErr(err)));
        });
        ui.bulkClear.addEventListener('click', () => {
            selection.clear();
            anchorName = null;
            refreshRowStates();
        });
        ui.more.addEventListener('click', e => { if (menuPress) return; const r = ui.more.getBoundingClientRect(); openMenu(windowItems(), r.right, r.bottom + 4, { from: ui.more, byKey: e.detail === 0 }); });
        ui.modal.addEventListener('pointerdown', e => {
            if (e.target !== ui.modal) return;
            e.preventDefault();
            closeDialog(CANCEL);
        });
        ui.overlay.addEventListener('pointerdown', e => {
            if (e.target !== ui.overlay) return;
            e.preventDefault();
            if (menuPress) return;
            closeMenu();
            closePicker();
        });
        ui.overlay.addEventListener('contextmenu', e => e.preventDefault());
    }

    // ---- open / close / refresh ----
    let followCurrent = true;
    let refreshTimer = null;
    let posRaf = 0;
    const KIND_SHORT = {
        openai: Tx('Chat'),
        textgenerationwebui: Tx('Text'),
        kobold: Tx('Kobold'),
        novel: 'NovelAI',
        context: Tx('Context'),
        instruct: Tx('Instruct'),
        sysprompt: Tx('System'),
        reasoning: Tx('Reasoning'),
    };

    const OF_SERVICE = ['openai', 'textgenerationwebui', 'kobold', 'novel'];
    function renderKindTabs() {
        if (!built || !ui.kindTabs) return;
        const CM = window.__stDesktopCompletionMode;
        const mode = kit.parts.layout?.getCompletionMode?.() || 'all';
        const byKind = new Map();
        for (const s of document.querySelectorAll(SELECTOR)) {
            const k = normalizeKind(s.dataset.presetManagerFor);
            if (!KIND_LABEL[k] || byKind.has(k)) continue;
            if (k !== kind && CM && !CM.isPresetKindAllowed(k, mode)) continue;
            // (another service's own presets do nothing here; "All" shows them all the same)
            if (mode !== 'all' && k !== kind && OF_SERVICE.includes(k) && k !== kindInUse()) continue;
            byKind.set(k, s);
        }
        // With a chat connection there is one kind of preset. (The reasoning templates are in Formatting.)
        if (mode === 'chat' || byKind.size < 2) {
            ui.kindTabs.hidden = true;
            ui.kindTabs.replaceChildren();
            return;
        }
        ui.kindTabs.hidden = false;
        ui.kindTabs.replaceChildren();
        for (const [k, s] of byKind.entries()) {
            const b = el('button', 'kind-tab' + (k === kind ? ' active' : ''), KIND_SHORT[k] || k);
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.dataset.kind = k;
            b.setAttribute('aria-selected', String(k === kind));
            b.setAttribute('data-guide', 'ui-preset-kind');
            b.addEventListener('click', () => { if (k !== kind) openFor(s, anchorEl); });
            ui.kindTabs.append(b);
        }
    }

    // What is done once in a while: behind ⋯ beside the search (and a right-click beside the presets).
    function windowItems() {
        const run = fn => () => Promise.resolve(fn()).catch(e => notify(cleanErr(e)));
        return [
            { label: showsDetails ? Tx('Hide details') : Tx('Show details'), guide: 'ui-preset-details', run: () => setDetails(!showsDetails) },
            '-',
            { label: Tx('Import…'), guide: 'ui-preset-import', run: run(importPreset) },
            { label: Tx('New folder…'), guide: 'ui-preset-folder', run: run(() => createFolder(null)) },
            { label: Tx('Sort for me'), guide: 'ui-preset-sort', disabled: names.length < 2, run: run(openSortDialog) },
            ...(deletedHere.some(x => x.k === kind) ? [{ label: (n => (n.length === 1 ? Tx('Put back “{name}”', { name: n[0].name }) : Tx('Put back {count} deleted presets', { count: n.length })))(deletedHere.filter(x => x.k === kind)), guide: 'ui-preset-undo', run: run(() => undoDeleted(kind)) }] : []),
            ...(lib?.orderUndo ? [{ label: Tx('Undo sort'), guide: 'ui-preset-undo', run: run(undoSort) }] : []),
        ];
    }
    // The details stand beside the list for those who want them; that stays until they are hidden.
    const DETAILS_KEY = 'stdesk-presets.details';
    let showsDetails = false;
    function setDetails(next) {
        showsDetails = !!next;
        try { localStorage.setItem(DETAILS_KEY, showsDetails ? '1' : ''); } catch { /* storage off */ }
        layOutDetails();
        showDetails(activeName);
    }
    function layOutDetails() {
        ui.details.hidden = !showsDetails;
        ui.panel.classList.toggle('wide', showsDetails);
        positionPanel(anchorEl?.isConnected ? anchorEl : selectEl);
    }

    function renderFooter() {
        if (!built) return;
        renderKindTabs();
        ui.panel.setAttribute('aria-label', KIND_LABEL[kind] || Tx('Presets'));
    }
    function ensureSelectionValid() {
        for (const n of [...selection]) if (!names.includes(n)) selection.delete(n);
        if (anchorName && !names.includes(anchorName)) anchorName = null;
    }
    function render() {
        if (!built || !open) return;
        ensureSelectionValid();
        const cur = selectedNameOf(kind);
        if (followCurrent && names.includes(cur)) activeName = cur;
        if (!activeName || !names.includes(activeName)) activeName = names.includes(cur) ? cur : (names[0] || null);
        renderList();
        renderFooter();
        refreshRowStates();
        showDetails(activeName);
        if (!query) { ui.panel.style.minHeight = ''; onReposition(); }
    }
    function scheduleRefresh(delay = 30) {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            if (!open || !built) { updateDirty(); return; }
            if (selectEl?.isConnected) names = readNames(selectEl);
            if (activeName && !names.includes(activeName)) activeName = null;
            render();
        }, delay);
    }
    function positionPanel(sel) {
        if (!built || !sel) return;
        const r = sel.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        const pw = Math.max(240, Math.min(showsDetails ? 740 : 380, vw - 16));
        const most = Math.max(200, Math.min(580, vh - 24));
        ui.panel.style.maxHeight = `${most}px`;
        // (few presets: a small window)
        const ph = showsDetails ? most : Math.min(most, Math.max(200, ui.panel.offsetHeight));
        ui.panel.style.width = `${pw}px`;
        ui.panel.style.height = showsDetails ? `${most}px` : '';
        const strip = !!sel.closest('.rail'); // (AI in the strip: beside it)
        const left = Math.max(8, Math.min(strip ? r.right + 10 : r.left, vw - pw - 8));
        let top = strip ? r.top : r.bottom + 4;
        if (top + ph > vh - 8) {
            const above = r.top - 4 - ph;
            top = above >= 8 ? above : Math.max(8, vh - ph - 8);
        }
        ui.panel.style.left = `${Math.round(left)}px`;
        ui.panel.style.top = `${Math.round(top)}px`;
    }
    function onReposition() {
        if (!open || !built || posRaf) return;
        posRaf = requestAnimationFrame(() => {
            posRaf = 0;
            if (open) positionPanel(anchorEl?.isConnected ? anchorEl : selectEl);
        });
    }
    async function openFor(sel, anchor = null) {
        if (!on || !sel || !sel.isConnected) return;
        const k = normalizeKind(sel.dataset.presetManagerFor);
        if (!KIND_LABEL[k]) return;
        if (kit.opening?.('presets') === false) return;
        if (open) closePicker();
        ensureBuilt();
        kind = k;
        selectEl = sel;
        anchorEl = anchor && anchor.isConnected ? anchor : null;
        query = '';
        ui.search.value = '';
        selection = new Set();
        anchorName = null;
        activeName = null;
        detailsName = null;
        followCurrent = true;
        tokenJob++;
        lib = libs.get(k) || emptyLib();
        names = readNames(sel);
        const cur = selectedNameOf(k);
        activeName = names.includes(cur) ? cur : (names[0] || null);
        open = true;
        opened++;
        ui.overlay.hidden = false;
        try { showsDetails = window.innerWidth > 700 && localStorage.getItem(DETAILS_KEY) === '1'; } catch { /* storage off */ }
        layOutDetails();
        ensureIconsLoaded(k);
        render();
        try { ui.search.focus({ preventScroll: true }); } catch { /* older engine */ }
        const r = await storeOp('sync', k, names);
        if (!open || kind !== k) return;
        // sync gives the folder library itself; other store calls give { lib }.
        if (r && r.kinds && typeof r.kinds === 'object') {
            lib = kindSlice(r, k);
            libs.set(k, lib);
            applyDefaultCollapse(k, lib);
        }
        const base = baselines.get(k);
        if (!base || base.name !== selectedNameOf(k)) captureBaselineFor(k);
        render();
        updateDirty();
    }
    function closePicker() {
        if (!open) { cleanupDrag(); return; }
        open = false;
        followCurrent = true;
        if (noteTimer) { clearTimeout(noteTimer); noteTimer = null; }
        saveNote().catch(() => {});
        if (built) {
            closeMenu();
            if (dialogState) closeDialog(CANCEL);
            cleanupDrag();
            ui.overlay.hidden = true;
            ui.panel.classList.remove('dragging');
            ui.ghost.hidden = true;
            ui.list.replaceChildren();
            ui.dPrompts.replaceChildren();
            ui.bulk.hidden = true;
        }
        cleanupDrag();
        selection = new Set();
        query = '';
        detailsName = null;
        activeName = null;
        names = [];
        rowsByName = new Map();
        navNames = [];
        tokenJob++;
        kind = '';
        selectEl = null;
        anchorEl = null;
        lib = emptyLib();
    }

    // ---- page listeners ----
    function addDoc(type, fn, opts) {
        document.addEventListener(type, fn, opts);
        docListeners.push([type, fn, opts]);
    }
    function addWin(type, fn, opts) {
        window.addEventListener(type, fn, opts);
        winListeners.push([type, fn, opts]);
    }
    function onDocMouseDown(e) {
        if (!on || e.button !== 0) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
        if (host && path.includes(host)) return;
        const sel = e.target?.closest?.(SELECTOR);
        if (!sel) return;
        e.preventDefault();
        e.stopPropagation();
        openFor(sel).catch(err => notify(cleanErr(err)));
    }
    function onDocKeyDown(e) {
        if (!on) return;
        if (dialogState) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDialog(CANCEL); return; }
            if (e.key === 'Enter' && !e.shiftKey) {
                const t = root?.activeElement;
                if (t && t.tagName === 'INPUT' && t.type !== 'checkbox') {
                    const primary = ui.dlgButtons.querySelector('.dlg-btn.primary');
                    if (primary) { e.preventDefault(); e.stopPropagation(); primary.click(); }
                }
            }
            return;
        }
        if (e.key !== 'Shift') byMenuKey = !!window.__stDesktopListKeys?.menuKey(e);
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
        const inHost = !!host && path.includes(host);
        if (!open && !inHost) {
            const sel = e.target?.closest?.(SELECTOR);
            if (sel && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
                openFor(sel).catch(err => notify(cleanErr(err)));
            }
            return;
        }
        if (!open) return;
        if (menuState && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const { from, byKey } = menuState.opts; closeMenu(); if (byKey) (from?.isConnected ? from : ui.search).focus({ preventScroll: true }); return; }
        if (menuState && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            e.stopPropagation();
            const all = [...ui.menu.querySelectorAll('.menu-item:not(.disabled)')], i = all.indexOf(root.activeElement), step = e.key === 'ArrowDown' ? 1 : -1;
            all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (query) { query = ''; ui.search.value = ''; render(); try { ui.search.focus({ preventScroll: true }); } catch {} }
            else closePicker();
            return;
        }
        const active = root?.activeElement;
        const inSearch = active === ui.search;
        const inList = active === ui.list;
        // The keys everybody knows from Windows (shared/listkeys.js); in the search field only those that are none of a text
        const LK = window.__stDesktopListKeys, what = LK && (inList || inSearch) && activeName && !menuState ? (inList && e.key === ' ' && typer?.busy(performance.now()) ? 'letter' : LK.listKey(e)) : '';
        if (what === 'rename' || (inList && ['delete', 'duplicate', 'held', 'letter'].includes(what))) {
            e.preventDefault(); e.stopPropagation();
            const some = selection.has(activeName) ? [...selection].filter(n => names.includes(n)) : [activeName], fail = err => notify(cleanErr(err));
            if (what === 'rename') Promise.resolve(promptRenamePreset(activeName)).catch(fail).finally(backToList);
            else if (what === 'delete') deletePresetsFlow(some).catch(fail).finally(backToList);
            else if (what === 'duplicate') duplicatePreset(activeName).catch(fail).finally(backToList);
            else if (what === 'letter') { typer ??= LK.makeTyper(); const i = typer.type(e.key, navNames, navNames.indexOf(activeName), performance.now()); if (i >= 0) pickActive(navNames[i], true); }
            return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (inSearch && e.key === 'ArrowUp') return;
            if (!inSearch && !inList) return;
            e.preventDefault();
            e.stopPropagation();
            const nav = navNames;
            if (!nav.length) return;
            if (inSearch) {
                if (!nav.includes(activeName)) activeName = nav[0];
                pickActive(activeName, true);
                try { ui.list.focus({ preventScroll: true }); } catch { /* older */ }
                return;
            }
            const idx = nav.indexOf(activeName);
            if (e.key === 'ArrowUp' && idx <= 0) {
                try { ui.search.focus({ preventScroll: true }); } catch { /* older */ }
                return;
            }
            const next = e.key === 'ArrowDown'
                ? Math.min(nav.length - 1, idx < 0 ? 0 : idx + 1)
                : Math.max(0, idx - 1);
            pickActive(nav[next], true);
            return;
        }
        if (e.key === 'PageDown' || e.key === 'PageUp') {
            if (!inSearch && !inList) return;
            e.preventDefault();
            e.stopPropagation();
            const nav = navNames;
            if (!nav.length) return;
            const idx = Math.max(0, nav.indexOf(activeName));
            const step = e.key === 'PageDown' ? 10 : -10;
            pickActive(nav[Math.max(0, Math.min(nav.length - 1, idx + step))], true);
            if (inSearch) { try { ui.list.focus({ preventScroll: true }); } catch { /* older */ } }
            return;
        }
        if (inSearch && e.key === 'Enter') {
            if (activeName) {
                e.preventDefault();
                e.stopPropagation();
                activate(activeName).catch(err => notify(cleanErr(err)));
            }
            return;
        }
        if (inList) {
            if (e.key === 'Enter') {
                if (activeName) { e.preventDefault(); e.stopPropagation(); activate(activeName).catch(err => notify(cleanErr(err))); }
                return;
            }
            if (e.key === ' ') {
                if (activeName) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (selection.has(activeName)) selection.delete(activeName); else selection.add(activeName);
                    anchorName = activeName;
                    refreshRowStates();
                }
                return;
            }
            if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
                e.preventDefault();
                e.stopPropagation();
                selection = new Set(navNames);
                refreshRowStates();
                return;
            }
            if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault();
                e.stopPropagation();
                const nav = navNames;
                if (nav.length) pickActive(e.key === 'Home' ? nav[0] : nav[nav.length - 1], true);
                return;
            }
        }
    }
    let typer = null, byMenuKey = false; // byMenuKey: the menu that comes is asked for with a key
    function backToList() { if (open && !dialogState) try { ui.list.focus({ preventScroll: true }); } catch { /* older engine */ } }
    function pickActive(name, scroll) {
        setActive(name);
        if (followCurrent !== (name === selectedNameOf(kind))) {
            followCurrent = name === selectedNameOf(kind);
        }
        if (scroll) {
            const row = rowsByName.get(name)?.[0];
            if (row) { try { row.scrollIntoView({ block: 'nearest' }); } catch { /* older engine */ } }
        }
    }
    function onDocChange(e) {
        if (!on || internalOps > 0) return;
        const t = e?.target?.matches?.(SELECTOR) ? e.target
            : e?.currentTarget?.matches?.(SELECTOR) ? e.currentTarget : null;
        const sel = t;
        if (!sel) return;
        const k = normalizeKind(sel.dataset.presetManagerFor);
        const opt = sel.options?.[sel.selectedIndex];
        if (opt && opt.value === 'gui') return;
        const name = opt?.text || '';
        if (name) {
            storeOp('used', k, name).then(r => {
                if (!r?.lib) return;
                const slice = kindSlice(r.lib, k);
                libs.set(k, slice);
                if (open && kind === k) {
                    lib = slice;
                    refreshRowStates();
                    if (detailsName) showDetails(detailsName);
                }
            }).catch(() => {});
        }
        resetBaselineFor(k, 0);
        if (open && k === kind) scheduleRefresh(30);
    }

    // ---- SillyTavern events ----
    let eventsAttempts = 0;
    function attachEvents() {
        if (!on || eventSubs.length) return;
        const es = ctx()?.eventSource;
        const et = eventTypes();
        if (!es || !et || typeof es.on !== 'function') {
            if (++eventsAttempts < 60) setTimeout(() => { if (on && !eventSubs.length) attachEvents(); }, 250);
            return;
        }
        const onEv = (name, fn) => {
            const key = et[name];
            if (!key) return;
            try { es.on(key, fn); eventSubs.push({ es, key, fn }); } catch { /* not this version */ }
        };
        // (SillyTavern's own import: a preset that looks like a new version of one that is there)
        let came = '';
        onEv('OAI_PRESET_IMPORT_READY', e => { came = e?.presetName && !readNames(openaiSelect()).includes(e.presetName) ? e.presetName : ''; });
        onEv('PRESET_CHANGED', payload => {
            if (!came || payload?.name !== came || !kit.came || !update()) return;
            const name = came;
            came = '';
            setTimeout(() => {
                const o = on && update().imported(name);
                if (!o) return;
                kit.ai?.refresh?.();
                window.toastr?.info(Tx('Click here to update “{from}” with it. Your changes stay.', { from: o.from }), Tx('“{name}” looks like a new version', { name }), { timeOut: 15000, extendedTimeOut: 8000, escapeHtml: true, onclick: () => update().openBetween({ source: name, target: o.from }) });
            }, 300);
        });
        onEv('PRESET_CHANGED', payload => {
            if (internalOps > 0) return;
            const k = normalizeKind(payload?.apiId || '');
            if (!k) return;
            resetBaselineFor(k, 40);
            if (open && k === kind) scheduleRefresh(20);
        });
        onEv('PRESET_RENAMED', payload => {
            if (internalOps > 0) return;
            const k = normalizeKind(payload?.apiId || '');
            const oldName = payload?.oldName, newName = payload?.newName;
            if (!k || !oldName || !newName) return;
            storeOp('rename', k, oldName, newName).then(r => {
                if (!r?.lib) return;
                const slice = kindSlice(r.lib, k);
                libs.set(k, slice);
                moveCachedIcon(k, oldName, newName);
                if (open && kind === k) { lib = slice; scheduleRefresh(10); }
            }).catch(() => {});
            followRename(k, oldName, newName);
            renamedStart(k, oldName, newName);
            if (open && k === kind) scheduleRefresh(20);
        });
        onEv('PRESET_DELETED', payload => {
            if (internalOps > 0) return;
            const k = normalizeKind(payload?.apiId || '');
            const name = payload?.name;
            if (!k || !name) return;
            storeOp('deleted', k, name).then(r => {
                if (!r?.lib) return;
                const slice = kindSlice(r.lib, k);
                libs.set(k, slice);
                if (open && kind === k) { lib = slice; scheduleRefresh(10); }
            }).catch(() => {});
            setTimeout(() => captureBaselineFor(k), 40);
            if (open && k === kind) scheduleRefresh(20);
        });
        onEv('CONNECTION_PROFILE_LOADED', () => {
            setTimeout(captureAllBaselines, 180);
            if (open) scheduleRefresh(120);
        });
        onEv('CHATCOMPLETION_MODEL_CHANGED', onLimitsMoved);
        onEv('CHATCOMPLETION_SOURCE_CHANGED', onLimitsMoved);
        onEv('OAI_PRESET_SAVED', checkSoon);
        onEv('MAIN_API_CHANGED', () => {
            onTextService();
            setTimeout(captureAllBaselines, 180);
            if (open) scheduleRefresh(120);
        });
        onEv('SETTINGS_UPDATED', checkSoon);
    }
    // SillyTavern's own Save button says nothing when it is done.
    function onOwnSave(e) {
        if (!e.target?.closest?.('#update_oai_preset')) return;
        for (const ms of [500, 2000]) setTimeout(() => { if (on) checkUnsaved(); }, ms);
    }
    // Not the user: the start of these settings moves along.
    function moveStart(k, keys) {
        const base = baselines.get(k), name = base && selectedNameOf(k), live = name && name === base.name && liveSettings(name, k);
        if (!live) return;
        const marks = AI.moved(base.marks, live, keys(live));
        if (marks !== base.marks) { base.marks = marks; keepBaselines(); }
        checkUnsaved();
    }
    // SillyTavern lowers these two to what a model takes.
    const TOPS = { openai_max_context: '#openai_max_context', temperature: '#temp_openai' };
    function onLimitsMoved() {
        if (!isRead) return;
        const already = kindInUse() === 'openai' ? unsavedNow : [];
        moveStart('openai', live => Object.keys(TOPS).filter(x => !already.includes(x) && Number(live[x]) === Number(document.querySelector(TOPS[x])?.max)));
    }
    // Every text service has presets of its own, but the lengths are the same setting for all of them.
    const SHARED_LENGTHS = ['genamt', 'max_length'];
    let textKind = '';
    function onTextService() {
        const k = kindInUse();
        if (k === 'openai' || !isRead) return;
        if (textKind && textKind !== k) moveStart(k, () => SHARED_LENGTHS);
        textKind = k;
    }
    // SillyTavern's own switches call $(select).trigger('change'); jQuery's
    // synthetic change does not reach native change listeners, so listen
    // through jQuery when it is there (it also catches real changes) and fall
    // back to a native listener otherwise.
    function attachChangeWatch() {
        const jq = window.jQuery || window.$;
        if (typeof jq === 'function' && jq.fn && typeof jq.fn.on === 'function') {
            try {
                jq(document).on('change.presetsPlus', SELECTOR, onDocChange);
                jqChange = jq;
                return;
            } catch { /* fall back to the native listener */ }
        }
        addDoc('change', onDocChange, false);
    }
    function attachListeners() {
        addDoc('mousedown', onDocMouseDown, true);
        addDoc('click', onOwnSave, true);
        addDoc('keydown', onDocKeyDown, true);
        attachChangeWatch();
        addDoc('scroll', onReposition, true);
        addWin('resize', onReposition);
    }
    function ensureBuilt() { if (!built) buildHost(); }
    function turnOff() {
        on = false;
        kit.came?.use('presets', false);
        closePicker();
        for (const [type, fn, opts] of docListeners.splice(0)) document.removeEventListener(type, fn, opts);
        for (const [type, fn, opts] of winListeners.splice(0)) window.removeEventListener(type, fn, opts);
        if (jqChange) {
            try { jqChange(document).off('change.presetsPlus', SELECTOR, onDocChange); } catch { /* gone */ }
            jqChange = null;
        }
        for (const s of eventSubs.splice(0)) {
            try {
                if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
            } catch { /* gone */ }
        }
        eventsAttempts = 0;
        for (const t of baselineTimers.values()) clearTimeout(t);
        baselineTimers.clear();
        baselineJobs.clear();
        baselines.clear();
        clearTimeout(checkTimer);
        unsavedNow = [];
        if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
        if (noteTimer) { clearTimeout(noteTimer); noteTimer = null; }
        if (posRaf) { cancelAnimationFrame(posRaf); posRaf = 0; }
        cleanupDrag();
        if (host) { try { host.remove(); } catch { /* gone */ } }
        host = null;
        root = null;
        ui = null;
        built = false;
        for (const key of Object.keys(elRefs)) delete elRefs[key];
        open = false;
        kind = '';
        selectEl = null;
        anchorEl = null;
        names = [];
        rowsByName = new Map();
        navNames = [];
        selection = new Set();
        lib = emptyLib();
        libs = new Map();
        iconsByKind = new Map();
        iconsLoaded = new Set();
        iconLoadJobs = new Map();
        collapsed = new Map();
        collapsedReady = new Set();
        tokenCache = new Map();
        tokenJob++;
        followCurrent = true;
        openaiMod = null;
        openaiLoading = null;
        bridgeBroken = false;
        bridgeWarned = false;
        menuState = null;
        if (menuOutside) { menuOutside(); menuOutside = null; }
        dialogState = null;
    }

    kit.parts.presets = {
        enable() {
            if (on) return 'on';
            if (!document.querySelector(SELECTOR)) return 'not possible: this page has no preset pickers';
            on = true;
                kit.came?.use('presets', true);
            try {
                attachListeners();
                attachEvents();
                // One step back: dialog, menu, what was searched for, the window. (No key: another window opens.)
                kit.esc?.register('presets', 96, e => {
                    if (!on || (!open && !dialogState)) return false;
                    if (dialogState) closeDialog(CANCEL);
                    else if (menuState) closeMenu();
                    else if (e && query) { query = ''; ui.search.value = ''; render(); try { ui.search.focus({ preventScroll: true }); } catch { /* older engine */ } }
                    else closePicker();
                    return true;
                }, () => !!(on && dialogState));
                readBaselines();
                captureAllBaselines();
                // The layout part opens the picker from its own chips; the
                // host has to exist even if the picker was never opened.
                ensureBuilt();
                setTimeout(() => { if (on) ensureIconsLoaded('openai'); }, 150);
                return 'on';
            } catch (e) {
                turnOff();
                throw e;
            }
        },
        disable() {
            turnOff();
        },
        isOn() {
            return on;
        },
        // Used by the layout part's Preset chip: same picker, placed under
        // the chip instead of the native select.
        openFor(sel, anchor = null) {
            return openFor(sel, anchor);
        },
        // Used by page/layout.js Quick Bar & page/nodestudio.js header to show preset icon thumbnails.
        getIconUrl(k, name) {
            return getIconUrl(k, name);
        },
        async setIconFromDataUrl(k, name, dataUrl) {
            return setPresetIconFromDataUrl(name, dataUrl, k);
        },
        async clearIcon(k, name) {
            return clearPresetIcon(name, k);
        },
        openExportDialog(name) {
            return exportPreset(name);
        },
        openImportDialog(file = null) {
            return openImportDialog(file);
        },
        // For the small AI panel: the preset that could be updated with the one in use, and the window for it.
        updates: name => (on && updater ? updater.offered(name) : ''),
        openUpdate: o => (on ? update()?.openBetween(o) : null),
        back: name => (on ? update()?.back(name) : null),
        exportPresetPackage(name, k, opts = {}) {
            return buildExportArtifact(name, k || kind || 'openai', opts);
        },
        parseImportFile(file) {
            return parseImportFile(file);
        },
        applyImportPackage(info, opts = {}) {
            return applyImportPackage(info, opts);
        },
        // For the small AI panel: which settings of the preset in use aren't saved, and saving them.
        unsaved() { return on ? unsavedNow : []; },
        check() { checkUnsaved(); },
        save() { return on ? saveCurrentPreset(kindInUse()) : false; },
        // Used by page/plus.js Find so preset switches honour the unsaved-
        // changes prompt and record usage without double-firing change events.
        async selectPresetByName(sel, name) {
            if (!on || !sel || !name) return false;
            const k = normalizeKind(sel.dataset.presetManagerFor);
            if (!KIND_LABEL[k]) return false;
            if (name === selectedNameOf(k)) return true;
            if (isDirtyKind(k)) {
                await openFor(sel);
                await activate(name);
                return true;
            }
            const prevKind = kind;
            kind = k;
            try {
                await switchTo(name);
                return true;
            } finally {
                kind = prevKind;
            }
        },
    };
})();
