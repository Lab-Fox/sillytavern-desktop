// page/plus.js — SillyTavern+ Batch 17:
//   17.1 The one search box (the header's button, Ctrl+F, Ctrl+Shift+K; Ctrl+K untouched):
//        settings in all drawers, presets, characters, chats, lorebooks and their
//        entries, slash commands, the words of the open chat (page/chatfind.js) and
//        of all others; everyday words from the map. Its rules: shared/search.js.
//   26   the usual settings of SillyTavern's panels first: page/panels.js; the page with
//        our own settings: page/pluspage.js; the list of keys (Ctrl+/).
//   17.3 Chats at hand: open character's chats and last 10 recent chats
//        (pinned first) in the Characters panel, reading only what SillyTavern
//        already lists.
// All own controls live in open shadow roots; turning off removes everything.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.plus) return;

    const PART = 'plus';
    const HOST_ATTR = 'data-stdesk-part';
    const FLASH_CLASS = 'stdesk-plus-flash';

    const DRAWERS = [
        { key: 'characters', label: Tx('Characters'), sel: '#right-nav-panel' },
        { key: 'persona', label: Tx('Persona'), sel: '#PersonaManagement' },
        { key: 'connection', label: Tx('Connection'), sel: '#rm_api_block' },
        { key: 'presets', label: Tx('Presets'), sel: '#left-nav-panel' },
        { key: 'formatting', label: Tx('Formatting'), sel: '#AdvancedFormatting' },
        { key: 'lorebooks', label: Tx('Lorebooks'), sel: '#WorldInfo' },
        { key: 'extensions', label: Tx('Extensions'), sel: '#rm_extensions_block' },
        { key: 'background', label: Tx('Background'), sel: '#Backgrounds' },
        { key: 'settings', label: Tx('Settings'), sel: '#user-settings-block' },
    ];
    const DRAWER_BY_ID = new Map(DRAWERS.map(d => [d.sel.slice(1), d]));
    const DRAWER_SELECTOR = DRAWERS.map(d => d.sel).join(', ');

    const PRESET_KIND_LABELS = {
        openai: Tx('chat completion preset'),
        textgenerationwebui: Tx('text completion preset'),
        kobold: Tx('KoboldAI preset'),
        koboldhorde: Tx('KoboldAI preset'),
        novel: Tx('NovelAI preset'),
        context: Tx('context template'),
        instruct: Tx('instruct template'),
        sysprompt: Tx('system prompt'),
        reasoning: Tx('reasoning template'),
    };

    const KIND_ICON = { words: 'fa-comment', chat: 'fa-comment', preset: 'fa-sliders', setting: 'fa-gear', lorebook: 'fa-book-atlas', command: 'fa-terminal', character: 'fa-user', group: 'fa-users' };
    const USED_KEY = 'stdesk-find-used';
    const S = window.__stDesktopSearch;

    // ---- Pure helpers (also exposed on kit.parts.plus._helpers for unit tests) ----
    function pinKeyOf(chat) {
        return `${chat.group ? 'group_' + chat.group : ''}${chat.avatar ? 'char_' + chat.avatar : ''}_${chat.file_name}`;
    }

    function parseTimeMs(val) {
        if (typeof val === 'number' && Number.isFinite(val)) return val > 0 ? val : 0;
        const s = String(val || '').trim();
        if (!s) return 0;
        const n = Number(s);
        if (Number.isFinite(n) && n > 1e9) return n;
        // SillyTavern timestamp format: "YYYY-MM-DD @HHh MMm SSs" or "YYYY-MM-DD@HHhMMmSSsNNNms"
        const stMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s(?:\s*(\d{1,3})ms)?$/i.exec(s);
        if (stMatch) {
            const t = new Date(
                Number(stMatch[1]), Number(stMatch[2]) - 1, Number(stMatch[3]),
                Number(stMatch[4]), Number(stMatch[5]), Number(stMatch[6]),
                stMatch[7] ? Number(stMatch[7]) : 0,
            ).getTime();
            if (Number.isFinite(t)) return t;
        }
        // SillyTavern human format: "June 19, 2023 2:20pm" / "June 19, 2023 2:20 pm"
        const ampm = /^([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i.exec(s);
        if (ampm) {
            let hh = Number(ampm[2]);
            const ap = ampm[5].toLowerCase();
            if (ap === 'pm' && hh < 12) hh += 12;
            if (ap === 'am' && hh === 12) hh = 0;
            const d = Date.parse(`${ampm[1]} ${String(hh).padStart(2, '0')}:${ampm[3]}:${ampm[4] || '00'}`);
            if (Number.isFinite(d)) return d;
        }
        // SillyTavern's own Moment parser when running inside the app page.
        try {
            const m = window?.SillyTavern?.getContext?.()?.timestampToMoment?.(s);
            if (m && typeof m.isValid === 'function' && m.isValid()) {
                const v = m.valueOf();
                if (Number.isFinite(v)) return v;
            }
        } catch { /* fallback to Date.parse */ }
        const d = Date.parse(s);
        return Number.isFinite(d) ? d : 0;
    }


    function sortChats(list, pinnedState = {}) {
        const pin = pinnedState && typeof pinnedState === 'object' ? pinnedState : {};
        const seen = new Set();
        const out = [];
        for (const item of Array.isArray(list) ? list : []) {
            if (!item || !item.file_name) continue;
            const key = pinKeyOf(item);
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
                ...item,
                chat_name: item.chat_name || String(item.file_name).replace(/\.jsonl$/i, ''),
                pinned: Boolean(item.pinned || (key in pin)),
                _ts: parseTimeMs(item.last_mes),
            });
        }
        out.sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            if (a._ts !== b._ts) return b._ts - a._ts;
            if ((a._ord ?? -1) !== (b._ord ?? -1)) return (b._ord ?? -1) - (a._ord ?? -1);
            return String(b.file_name).localeCompare(String(a.file_name));
        });
        return out;
    }

    // ---- Shadow styles ----
    const FIND_SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5100;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 15px);
            line-height: 1.35;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        .backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            background: rgba(0, 0, 0, 0.45);
            pointer-events: auto;
            display: flex;
            align-items: flex-start;
            justify-content: center;
            padding: min(12vh, 96px) 14px 14px;
        }
        .dialog {
            width: min(640px, 100%);
            max-height: min(76vh, 560px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 14px;
            background: var(--stdesk-solid, var(--SmartThemeBlurTintColor, #1f232c));
            box-shadow: 0 14px 38px var(--SmartThemeShadowColor, rgba(0, 0, 0, 0.55));
            overflow: hidden;
            pointer-events: auto;
        }
        .head { display: flex; align-items: center; gap: 12px; padding: 0 18px; flex: 0 0 auto; }
        .head-icon { opacity: 0.75; font-size: 15px; flex: 0 0 auto; width: 18px; text-align: center; }
        .find-input { flex: 1 1 auto; min-width: 0; height: 52px; background: transparent; border: 0; outline: none; font-size: 16px; }
        .find-input::placeholder { color: inherit; opacity: 0.75; }
        .list { flex: 1 1 auto; overflow-y: auto; padding: 6px; border-top: 1px solid var(--SmartThemeBorderColor, #444); }
        .row { display: flex; align-items: center; gap: 12px; min-height: 38px; padding: 4px 12px; border-radius: 9px; cursor: pointer; }
        .row.active { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .pic { flex: 0 0 26px; width: 26px; height: 26px; display: grid; place-items: center; font-size: 14px; opacity: 0.75; }
        img.pic { border-radius: 50%; object-fit: cover; object-position: 50% 20%; opacity: 1; }
        .row-title { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row-title mark { background: none; color: var(--SmartThemeQuoteColor, #e18a24); }
        .kind { flex: 0 0 auto; max-width: 45%; font-size: 0.87em; opacity: 0.8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .act { margin-left: auto; flex: 0 0 auto; padding: 4px 8px; border: 0; border-radius: 6px; background: none; font-size: 0.87em; opacity: 0.8; cursor: pointer; visibility: hidden; }
        .row.active .act { visibility: visible; }
        .act:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 12%, transparent); }
        .empty { padding: 14px; text-align: center; opacity: 0.8; }
        .said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    `;

    // ---- State ----
    let on = false;
    let cfg = { strip: true, quickBar: true, picker: true };

    // Find state
    let findHost = null;
    let findRoot = null;
    let findUi = null;
    let findOpen = false;
    let findLead = '';      // the kind that comes first: 'words' with Ctrl+F
    let findQuery = '';
    let findItems = [];
    let findBooks = '';     // the lorebooks whose entries are in findItems
    let other = { query: '', rows: [] }; // hits in other chats, for this query
    let otherBusy = false;
    let otherTimer = 0;
    let letGo = null;       // the focus is held (kit.holdFocus)
    let shown = { query: null, best: 0 }; // the query the list stands for, and how many of its lines are the best
    let movedAt = 0, stood = []; // when late lines moved others, and what stood where before
    let findMatches = [];
    let findActiveIdx = 0;
    let findReturnFocus = null;
    let findChatCache = { key: '', items: [] };
    let findRecentCache = [];
    let findFetchToken = 0;
    let flashEl = null;
    let flashTimer = 0;

    let quiet = null;       // the panels: usual settings first (page/panels.js)
    let notices = null, drafts = null, thinking = null, params = null, fits = null, lore = null, translate = null, rename = null, greetings = null; // page/rename.js, page/notices.js, page/drafts.js, page/thinkformat.js, page/params.js, page/modelfit.js, page/lore.js, page/translate.js, page/greetings.js

    // Subscriptions
    const docListeners = [];
    const winListeners = [];
    const stSubs = [];
    let stEventsAttached = false;
    let ctxTimer = 0;

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const getMapPage = () => (Array.isArray(window.__stDesktopGuideMap?.page) ? window.__stDesktopGuideMap.page : []);

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function addFaLinks(root) {
        const fa = el('link');
        fa.rel = 'stylesheet';
        fa.href = '/css/fontawesome.min.css';
        const faSolid = el('link');
        faSolid.rel = 'stylesheet';
        faSolid.href = '/css/solid.min.css';
        root.append(fa, faSolid);
    }

    function readPinnedChats(ctx) {
        try {
            const raw = ctx?.accountStorage?.getItem?.('pinnedChats');
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch { return {}; }
    }

    // ---- 17.1 Find anything ----
    function buildFindHost() {
        if (findHost) return;
        findHost = document.createElement('div');
        findHost.setAttribute(HOST_ATTR, PART);
        findRoot = kit.shadow ? kit.shadow(findHost) : findHost.attachShadow({ mode: 'open' });
        addFaLinks(findRoot);
        const style = el('style');
        style.textContent = FIND_SHADOW_CSS;

        const backdrop = el('div', 'backdrop');
        backdrop.hidden = true;
        const dialog = el('div', 'dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', Tx('Search'));

        const head = el('div', 'head');
        const icon = el('i', 'head-icon fa-solid fa-magnifying-glass');
        icon.setAttribute('aria-hidden', 'true');
        const input = el('input', 'find-input');
        input.type = 'text';
        input.placeholder = Tx('Search');
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.setAttribute('data-guide', 'ui-plus-find-input');
        for (const [k, v] of [['role', 'combobox'], ['aria-label', Tx('Search')], ['aria-expanded', 'true'], ['aria-controls', 'hits'], ['aria-autocomplete', 'list']]) input.setAttribute(k, v);
        head.append(icon, input);

        const list = el('div', 'list');
        list.id = 'hits';
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', Tx('Results'));
        const said = el('div', 'said');
        said.setAttribute('role', 'status');

        dialog.append(head, list, said);
        backdrop.append(dialog);
        findRoot.append(style, backdrop);
        document.body.appendChild(findHost);

        backdrop.addEventListener('mousedown', e => {
            e.stopPropagation();
            if (e.target === backdrop) closeFind();
        });
        dialog.addEventListener('mousedown', e => { e.stopPropagation(); if (e.target !== input) e.preventDefault(); }); // (the caret stays in the field)
        dialog.addEventListener('keydown', onFindKeyDown);
        input.addEventListener('input', () => {
            findQuery = input.value;
            findActiveIdx = 0;
            stood = []; // (another list now: nothing of the old one is meant any more)
            renderFindList();
            askOtherChats();
            readEntries();
        });
        const rowOf = e => { const row = e.target?.closest?.('.row'); return row ? Number(row.dataset.idx) : -1; };
        // (only a real move: rows that appear under a resting pointer aren't chosen)
        list.addEventListener('mousemove', e => { const i = rowOf(e); if (i >= 0 && i !== findActiveIdx) { findActiveIdx = i; showActive(false); } });
        list.addEventListener('click', e => {
            // (aimed at what stood there a moment ago)
            const i = rowOf(e), item = i >= 0 && Date.now() - movedAt < 300 && stood[i] ? stood[i] : findMatches[i];
            if (item) activateFindItem(item, { replace: !!e.target.closest('.act') });
        });

        findUi = { backdrop, dialog, input, list, said };
    }

    function unmountFindHost() {
        closeFind();
        if (findHost) { try { findHost.remove(); } catch { /* gone */ } }
        findHost = null;
        findRoot = null;
        findUi = null;
        findItems = [];
        findMatches = [];
    }

    // Where a setting stands. Of several (every service has its own model and key) the one
    // that SillyTavern shows: what is folded, or in a panel that is closed, counts as shown.
    const OPENS = '.inline-drawer-content, #rm_ch_create_block, #rm_characters_block, .stdesk-more-hide, .stdesk-folded, .stdesk-fit-hide:not([style*="display: none"])';
    function hasPlace(node, drawer) {
        if (drawer.id === 'right-nav-panel') return true; // (our list stands in front of it: jumpToSetting brings it out)
        const page = drawer.hasAttribute('data-stdesk-view'); // (our page stands in front of it: jumpToSetting puts it away)
        for (let e = node.parentElement; e && e !== drawer; e = e.parentElement) {
            if (page && e.parentElement === drawer) continue;
            if (getComputedStyle(e).display === 'none' && !e.matches(OPENS)) return false;
        }
        return true;
    }
    function placesOf(sels) {
        const out = [];
        for (const sel of sels || []) {
            if (!sel) continue;
            const mId = /^#([\w-]+)$/.exec(sel);
            try { const found = mId ? [document.getElementById(mId[1])] : document.querySelectorAll(sel); for (const f of found) if (f) out.push(f); } catch { /* bad selector */ }
        }
        return out;
    }
    const firstMatchEl = sels => { for (const sel of sels || []) { const [found] = placesOf([sel]); if (found) return found; } return null; };
    const placeOf = item => { const d = document.querySelector(item.drawerSel); return placesOf(item.sels).find(n => d?.contains(n) && hasPlace(n, d)) || null; };

    function drawerOfEl(node) {
        if (!node || !node.closest) return null;
        const d = node.closest(DRAWER_SELECTOR);
        return d ? DRAWER_BY_ID.get(d.id) || null : null;
    }

    function gatherSyncItems() {
        const items = [];
        const ctx = getCtx();

        // 1. Settings across all drawers (from guide/map.json).
        const CM = window.__stDesktopCompletionMode;
        const mode = kit.parts.layout?.getCompletionMode?.() || 'all';
        const settingEntries = [];
        const nonGroupTitles = new Set();
        for (const entry of getMapPage()) {
            if (!entry.sel || !entry.sel.length) continue;
            if (entry.id.startsWith('top-') || entry.id.startsWith('mes-') || entry.id.startsWith('send-') || entry.id.startsWith('opt-')) continue;
            if (CM && !CM.isMapEntryAllowed(entry, mode)) continue;
            const node = firstMatchEl(entry.sel);
            if (!node) continue;
            const drawer = drawerOfEl(node);
            if (!drawer) continue;
            if (!entry.id.startsWith('grp-')) nonGroupTitles.add(`${drawer.sel}|${String(entry.name || '').toLowerCase()}`);
            settingEntries.push({ entry, drawer });
        }
        for (const { entry, drawer } of settingEntries) {
            if (entry.id.startsWith('grp-') && nonGroupTitles.has(`${drawer.sel}|${String(entry.name || '').toLowerCase()}`)) continue;
            items.push({
                kind: 'setting',
                id: 'set:' + entry.id,
                title: entry.name,
                sub: Tx('setting in {drawer}', { drawer: drawer.label }),
                words: `${Array.isArray(entry.words) ? entry.words.join(' ') : entry.words || ''} ${entry.en || ''}`.trim(), // (en: its English name, when the app speaks another language)
                text: entry.text || '',
                drawerSel: drawer.sel,
                sels: entry.sel,
                boost: entry.basic ? 15 : 0,
            });
        }

        // 2. Presets across all preset pickers.
        for (const sel of document.querySelectorAll('select[data-preset-manager-for]')) {
            const kind = sel.getAttribute('data-preset-manager-for') || '';
            if (CM && !CM.isPresetKindAllowed(kind, mode)) continue;
            const kindLabel = PRESET_KIND_LABELS[kind] || Tx('{kind} preset', { kind });
            // (only one kind of preset in sight: the short word)
            const sub = mode !== 'all' && /^(openai|textgenerationwebui|kobold|koboldhorde|novel)$/.test(kind) ? Tx('preset') : kindLabel;
            for (const opt of sel.options) {
                if (opt.disabled || opt.value === 'gui') continue;
                const name = opt.textContent.trim();
                if (!name) continue;
                items.push({
                    kind: 'preset',
                    id: `preset:${kind}:${opt.value}`,
                    title: name,
                    sub,
                    words: `preset ${kind} ${kindLabel}`,
                    text: '',
                    presetKind: kind,
                    selectId: sel.id || '',
                    optValue: opt.value,
                    optName: name,
                });
            }
        }

        // 3. Characters & Groups.
        if (ctx && Array.isArray(ctx.characters)) {
            const names = new Map(); // (two of the same name: by whom)
            for (const c of ctx.characters) if (c?.name) names.set(c.name, (names.get(c.name) || 0) + 1);
            for (let i = 0; i < ctx.characters.length; i++) {
                const ch = ctx.characters[i];
                if (!ch || !ch.name) continue;
                const by = names.get(ch.name) > 1 && String(ch.data?.creator || '').trim();
                items.push({
                    kind: 'character',
                    id: `char:${ch.avatar || ch.name}`,
                    title: String(ch.name),
                    sub: by ? Tx('character by {by}', { by }) : Tx('character'),
                    who: ch.avatar || '',
                    pic: ch.avatar || '',
                    ts: Number(ch.date_last_chat) || 0,
                    words: 'character card bot',
                    text: '',
                    charIndex: i,
                    avatar: ch.avatar || '',
                });
            }
        }
        if (ctx && Array.isArray(ctx.groups)) {
            for (const g of ctx.groups) {
                if (!g || !g.name) continue;
                items.push({
                    kind: 'character',
                    id: `group:${g.id}`,
                    title: String(g.name),
                    sub: Tx('group'),
                    icon: KIND_ICON.group,
                    who: `group:${g.id}`,
                    ts: Number(g.date_last_chat) || 0,
                    words: 'group character',
                    text: '',
                    groupId: g.id,
                });
            }
        }

        // 4. Lorebooks.
        let wiNames = [];
        try {
            const n = ctx?.getWorldInfoNames?.();
            if (Array.isArray(n)) wiNames = n.map(String).filter(Boolean);
        } catch { /* none */ }
        const wiSel = document.querySelector('#world_info');
        const activeWi = new Set(wiSel ? [...wiSel.selectedOptions].map(o => o.textContent.trim()) : []);
        if (!wiNames.length && wiSel) {
            wiNames = [...wiSel.options].map(o => o.textContent.trim()).filter(t => t && !/^--.*--$/.test(t));
        }
        if (!wiNames.length) {
            const edSel = document.querySelector('#world_editor_select');
            if (edSel) wiNames = [...edSel.options].filter(o => o.value !== '').map(o => o.textContent.trim()).filter(Boolean);
        }
        for (const name of wiNames) {
            items.push({
                kind: 'lorebook',
                id: `wi:${name}`,
                title: name,
                sub: activeWi.has(name) ? Tx('lorebook in use') : Tx('lorebook'),
                words: 'lorebook world info book memory',
                text: '',
                loreName: name,
            });
        }

        // 5. Slash commands.
        const cmds = ctx?.SlashCommandParser?.commands;
        if (cmds && typeof cmds === 'object') {
            const seenCmd = new Set();
            for (const cmd of Object.values(cmds)) {
                if (!cmd || !cmd.name || seenCmd.has(cmd.name)) continue;
                if (CM && typeof CM.isSlashCommandAllowed === 'function' && !CM.isSlashCommandAllowed(cmd.name, mode)) continue;
                seenCmd.add(cmd.name);
                const aliases = Array.isArray(cmd.aliases) ? cmd.aliases.filter(Boolean) : [];
                const help = S.stripHtml(cmd.helpString || '').slice(0, 140);
                items.push({
                    kind: 'command',
                    id: `cmd:${cmd.name}`,
                    title: '/' + cmd.name,
                    sub: Tx('command'),
                    hint: help,
                    words: `command slash ${cmd.name} ${aliases.join(' ')}`,
                    text: help,
                    cmdName: cmd.name,
                });
            }
        }

        // 6. What SillyTavern+ itself has.
        const own = (id, title, words, runAction, boost = 25) => items.push({ kind: 'setting', id: `stplus:${id}`, title, sub: 'SillyTavern+', words, text: '', boost, runAction });
        const may = id => !CM || CM.isActionAllowedInMode(id, mode);
        const { wheel, chatfind, prompteditor, layout } = kit.parts;
        if (wheel?.isOn?.()) own('wheel-customizer', Tx('Right-click wheel'), 'customize radial pie wheel right click hold menu quick pick slices', () => wheel.openCustomizer?.());
        if (chatfind?.isOn?.()) {
            own('replace', Tx('Replace in this chat'), 'search and replace find change words in chat ctrl h regex undo', () => chatfind.open({ replace: true }));
            own('word-list', Tx('Word list'), 'slop watchlist ai slop words overused phrases list scan replace', () => { chatfind.open({ replace: true }); chatfind.setScopeExpanded(true); });
        }
        if (prompteditor?.isOn?.() && may('stplus:prompt-selector')) own('prompt-selector', Tx('Edit prompts'), 'edit all prompts browse search prompt manager editor selector migrate copy multi select sections', () => prompteditor.open());
        if (prompteditor?.isOn?.() && may('stplus:node-studio')) own('node-studio', Tx('Prompts as a graph'), 'advanced prompt studio node graph blender macro wires sockets frames visual editor', () => prompteditor.open({ view: 'graph' }));
        if (document.body.classList.contains('stdesk-plus-layout')) own('focus', layout.isFocus() ? Tx('Leave Focus') : Tx('Focus'), 'leave focus zen only the chat full screen reading hide panels header strip slim minimal alt z', () => layout.setFocus(!layout.isFocus()));
        own('page', Tx('SillyTavern+ settings'), 'settings hub quick controls preferences names beside the icons start in focus open where i stopped resume right click wheel own custom css reset tutorial', () => openPage());
        own('shortcuts', Tx('Keyboard shortcuts'), 'keyboard shortcuts hotkeys gestures cheat sheet help keys ctrl', () => openKeys());

        return items;
    }

    // The entries of the lorebooks in use: the chosen ones, the character's, the chat's, the persona's.
    async function readEntries() {
        const ctx = getCtx();
        if (!ctx?.loadWorldInfo || !S.wordsFor(findQuery)) return;
        const has = new Set(findItems.filter(i => i.kind === 'lorebook' && i.loreName && !i.uid).map(i => i.loreName));
        const ch = ctx.groupId ? null : ctx.characters?.[ctx.characterId];
        const books = [...new Set([...[...(document.querySelector('#world_info')?.selectedOptions || [])].map(o => o.textContent.trim()), ch?.data?.extensions?.world, ctx.chatMetadata?.world_info, ctx.powerUserSettings?.persona_description_lorebook])].filter(n => n && has.has(n)).slice(0, 12);
        const key = books.join('\n');
        if (key === findBooks) return;
        findBooks = key;
        const tok = findFetchToken, read = await Promise.all(books.map(async name => [name, await Promise.resolve(ctx.loadWorldInfo(name)).catch(() => null)]));
        if (!findOpen || tok !== findFetchToken) return;
        findItems = findItems.filter(i => i.uid == null);
        for (const [name, data] of read) {
            for (const e of Object.values(data?.entries || {}).slice(0, 2000)) {
                const keys = (Array.isArray(e?.key) ? e.key : []).map(String).filter(Boolean), title = String(e?.comment || '').trim() || keys.slice(0, 3).join(', ');
                if (title && Number.isFinite(e.uid)) findItems.push({ kind: 'lorebook', id: `entry:${name}:${e.uid}`, title, sub: Tx('in lorebook {name}', { name }), words: keys.join(' '), text: '', loreName: name, uid: e.uid });
            }
        }
        renderFindList(true);
    }

    async function fetchOpenCharChats(ctx) {
        if (!ctx) return [];
        if (ctx.groupId && Array.isArray(ctx.groups)) {
            const g = ctx.groups.find(x => String(x.id) === String(ctx.groupId));
            const pinned = readPinnedChats(ctx);
            const raw = (g && Array.isArray(g.chats) ? g.chats : []).map((file, idx) => ({
                file_name: file.endsWith('.jsonl') ? file : file + '.jsonl',
                chat_name: file.replace(/\.jsonl$/i, ''),
                group: g.id,
                char_name: g.name,
                _ord: idx,
            }));
            return sortChats(raw, pinned);
        }
        const ch = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        if (!ch || !ch.avatar) return [];
        const headers = typeof ctx.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const res = await fetch('/api/characters/chats', {
            method: 'POST',
            headers,
            body: JSON.stringify({ avatar_url: ch.avatar }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        if (!data || data.error) return [];
        const pinned = readPinnedChats(ctx);
        const list = (Array.isArray(data) ? data : Object.values(data)).map(c => ({
            ...c,
            avatar: ch.avatar,
            char_name: ch.name,
        }));
        return sortChats(list, pinned);
    }

    function openCharCacheKey(ctx) {
        if (!ctx) return '';
        if (ctx.groupId) return 'group:' + ctx.groupId;
        const ch = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        return ch?.avatar ? 'char:' + ch.avatar : '';
    }

    // The same names as in the list of characters: "Yesterday, 12 messages" for a chat without one.
    function chatLabel(c) {
        const P = window.__stDesktopPeople;
        if (!P) return c.chat_name;
        return P.chatLabels([{ file: c.chat_name, count: Number(c.chat_items) || 0, ts: parseTimeMs(c.last_mes) }], c.char_name || getCtx()?.name2, new Date(), getCtx()?.getCurrentLocale?.() || navigator.language)[0] || c.chat_name;
    }

    const withWhom = c => (c.char_name ? Tx('chat with {name}', { name: c.char_name }) : 'chat');
    function chatItemsFromList(list, ctx) {
        const curChat = String(ctx?.getCurrentChatId?.() || ctx?.chatId || '');
        return list.filter(c => !(c.chat_name === curChat && (c.group || c.avatar) === (ctx.groupId || ctx.characters?.[ctx.characterId]?.avatar))).map(c => ({
            kind: 'chat',
            id: `chat:${c.group || c.avatar || ''}:${c.chat_name}`,
            title: chatLabel(c),
            sub: withWhom(c),
            words: 'chat conversation history ' + (c.char_name || '') + ' ' + c.chat_name,
            text: '',
            who: c.group ? `group:${c.group}` : c.avatar || '',
            chatName: c.chat_name,
            avatar: c.avatar || '',
            groupId: c.group || '',
            boost: c.pinned ? 12 : 0,
        }));
    }

    // Words in every other chat: SillyTavern looks for them. After a pause in typing, and never
    // two at once: it reads through all the files.
    function askOtherChats() {
        clearTimeout(otherTimer);
        const q = findQuery.trim();
        if (S.wordsFor(q, 3) && other.query !== q) otherTimer = setTimeout(searchOtherChats, 350);
    }
    async function searchOtherChats() {
        const ctx = getCtx(), q = findQuery.trim();
        if (!ctx || !findOpen || otherBusy || !S.wordsFor(q, 3)) return; // (busy: asked again when it is back)
        otherBusy = true;
        let found = [];
        try {
            const res = await fetch('/api/chats/search', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ query: q, all: true, max: 12 }) });
            const got = res.ok ? await res.json() : [];
            if (Array.isArray(got)) found = got;
        } catch { /* SillyTavern is gone: nothing from there */ }
        otherBusy = false;
        if (!findOpen) return;
        if (findQuery.trim() !== q) { askOtherChats(); return; }
        const now = String(ctx.getCurrentChatId?.() || ''), open = ctx.groupId || ctx.characters?.[ctx.characterId]?.avatar || '';
        other = { query: q, rows: [] };
        for (const c of found) {
            const ch = c.avatar ? ctx.characters?.find(x => x?.avatar === c.avatar) : null, g = c.group ? ctx.groups?.find(x => String(x?.id) === String(c.group)) : null;
            if ((!ch && !g) || (c.file_name === now && String(c.group || c.avatar) === String(open))) continue;
            const entry = { ...c, chat_name: String(c.file_name), chat_items: c.message_count, char_name: (ch || g).name }, [item] = chatItemsFromList([entry], ctx);
            if (!item) continue;
            const text = String(c.match_message || '').replace(/^\.\.\.|\.\.\.$/g, ''), at = S.firstMark(text, q);
            if (at) { const x = S.excerpt(text, at[0], at[1]); Object.assign(item, { name: item.title, title: x.text, at: x.mark, sub: Tx('chat with {name}', { name: (ch || g).name }), hint: item.title, jump: q }); }
            other.rows.push(item);
        }
        renderFindList(true);
    }

    function mergeChatFindItems(charItems, recentItems) {
        const seen = new Set();
        const out = [];
        for (const it of [...(charItems || []), ...(recentItems || [])]) {
            if (!it || seen.has(it.id)) continue;
            seen.add(it.id);
            out.push(it);
        }
        return out;
    }

    // chat: opened to look for words (Ctrl+F), what the chat has comes first.
    function openFind({ chat = false, query = '', fromShortcut = false } = {}) {
        if (!on || !S) return false;
        if (fromShortcut) { if (kit.editorFind?.()) return true; if (findOpen && !kit.parts.chatfind?.isOn?.()) { closeFind(); return true; } }
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return false;
        buildFindHost();
        if (!findUi) return false;
        // What is marked in the chat is what is looked for.
        if (chat && !query && !findOpen) { try { const s = String(getSelection()).trim(); if (s.length <= 120 && !s.includes('\n')) query = s; } catch { /* nothing marked */ } }
        if (kit.dialogOpen?.()) return false;
        if (kit.opening?.('plus-find') === false) return false;
        findLead = chat ? 'words' : '';
        if (findOpen) { if (query) findUi.input.value = findQuery = query; renderFindList(); findUi.input.select(); return true; }
        findReturnFocus = document.activeElement;
        findOpen = true;
        findQuery = query;
        findActiveIdx = 0;
        findUi.input.value = query;
        findBooks = '';
        other = { query: '', rows: [] };
        findItems = gatherSyncItems();
        const ctx = getCtx();
        const key = openCharCacheKey(ctx);
        const cachedChar = (key && findChatCache.key === key) ? findChatCache.items : [];
        const cachedMerged = mergeChatFindItems(cachedChar, findRecentCache);
        if (cachedMerged.length) findItems.push(...cachedMerged);
        if (ctx) {
            const tok = ++findFetchToken;
            Promise.all([
                key ? fetchOpenCharChats(ctx).catch(() => []) : Promise.resolve([]),
                fetchRecentChats(ctx).catch(() => []),
            ]).then(([charList, recentList]) => {
                if (!on || tok !== findFetchToken) return;
                const mappedChar = chatItemsFromList(charList, ctx);
                const mappedRecent = chatItemsFromList(recentList, ctx);
                if (key) findChatCache = { key, items: mappedChar };
                findRecentCache = mappedRecent;
                if (!findOpen) return;
                const merged = mergeChatFindItems(mappedChar, mappedRecent);
                findItems = findItems.filter(x => x.kind !== 'chat').concat(merged);
                renderFindList(true);
            }).catch(() => {});
        }
        findUi.backdrop.hidden = false;
        renderFindList();
        const focus = () => { try { findUi.input.focus(); findUi.input.select(); } catch { /* none */ } };
        focus();
        requestAnimationFrame(() => { if (findOpen && findUi && findRoot.activeElement !== findUi.input) focus(); });
        letGo?.();
        letGo = kit.holdFocus?.(findRoot, 36e5) || null;
        if (query) { askOtherChats(); readEntries(); }
        return true;
    }

    function toggleFind() {
        if (!on) return false;
        if (findOpen) { closeFind(); return true; }
        return openFind();
    }

    function closeFind() {
        if (!findOpen) return;
        findOpen = false;
        letGo?.();
        letGo = null;
        clearTimeout(otherTimer);
        if (findUi) findUi.backdrop.hidden = true;
        const ret = findReturnFocus;
        findReturnFocus = null;
        if (ret && ret.isConnected && typeof ret.focus === 'function') {
            try { ret.focus({ preventScroll: true }); } catch { /* none */ }
        }
    }

    // The open chat has the word: one line for all of it.
    function wordsItem(q) {
        if (!S.wordsFor(q)) return null;
        const hit = kit.parts.chatfind?.isOn?.() ? kit.parts.chatfind.peek?.(q) : null;
        if (!hit?.total) return null;
        const n = hit.total;
        return { kind: 'words', id: 'words', title: hit.text, at: hit.mark, sub: (hit.capped ? Tx('in this chat, once|in this chat, {n}+ times', { n }) : Tx('in this chat, once|in this chat, {n} times', { n })), fixed: 200, jump: q };
    }

    const readUsed = () => { try { return JSON.parse(localStorage.getItem(USED_KEY)) || []; } catch { return []; } };
    function useNow(id) { try { localStorage.setItem(USED_KEY, JSON.stringify(S.remember(readUsed(), id, Date.now()))); } catch { /* full or blocked */ } }

    function findRows() {
        const q = findQuery.trim(), ctx = getCtx();
        if (!q) return S.lastUsed(readUsed(), findItems, findItems.filter(i => i.ts).map(i => [i, i.ts]), { not: ctx?.groupId ? `group:${ctx.groupId}` : ctx?.characters?.[ctx?.characterId]?.avatar || '' });
        const words = wordsItem(q);
        let r;
        for (let k = 0; k < 6; k++) {
            r = S.rank(words ? [words, ...findItems] : findItems, q, { lead: findLead });
            // A setting without a place now (another service's field) leaves its line to the next one.
            const gone = r.rows.filter(i => i.sels && (i.place ??= !!placeOf(i)) === false);
            if (!gone.length) break;
            findItems = findItems.filter(i => !gone.includes(i));
        }
        // Other chats come late: their place is after the best, which stay where they are.
        const first = r.rows.slice(0, r.best), more = other.query === q ? other.rows.filter(o => !first.some(i => i.id === o.id)) : [];
        const rest = r.rows.slice(r.best).filter(i => !more.some(o => o.id === i.id));
        return Object.assign([...first, ...more.slice(0, 3), ...rest, ...more.slice(3)], { best: first.length });
    }

    // The words that were typed, in colour.
    function titleOf(item) {
        const t = el('div', 'row-title');
        let from = 0;
        for (const [a, b] of item.at ? [item.at] : S.marks(item.title, findQuery)) { t.append(item.title.slice(from, a), el('mark', '', item.title.slice(a, b))); from = b; }
        t.append(item.title.slice(from));
        return t;
    }

    function picOf(item) {
        const icon = () => { const i = el('i', `pic fa-solid ${item.icon || KIND_ICON[item.kind]}`); i.setAttribute('aria-hidden', 'true'); return i; };
        if (!item.pic) return icon();
        const img = el('img', 'pic');
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => img.replaceWith(icon()));
        img.src = `/thumbnail?type=avatar&file=${encodeURIComponent(item.pic)}`;
        return img;
    }

    // keep: something came in late, the chosen line stays the chosen one.
    function renderFindList(keep = false) {
        if (!findUi || !findOpen) return;
        const q = findQuery.trim(), was = keep && (q || findActiveIdx > 0) ? findMatches[findActiveIdx]?.id : '', top = findUi.list.scrollTop, old = findMatches;
        const rows = findRows();
        findMatches = rows;
        // What stands there stays there: late lines come after the best. (Empty: by time, whenever they come.)
        if (keep && q && shown.query === q && old.length) {
            const first = old.slice(0, shown.best).map(o => rows.find(i => i.id === o.id)).filter(Boolean);
            findMatches = [...first, ...rows.filter(i => !first.includes(i))];
        } else shown = { query: q, best: rows.best || 0 };
        if (keep && old.length) { movedAt = Date.now(); stood = old; }
        findActiveIdx = was ? Math.max(0, findMatches.findIndex(i => i.id === was)) : 0;
        findUi.list.replaceChildren(...findMatches.map((item, idx) => {
            const row = el('div', 'row');
            row.id = `hit-${idx}`;
            Object.assign(row.dataset, { idx, kind: item.kind, id: item.id });
            row.title = [item.at ? '' : item.title, item.hint].filter(Boolean).join('\n');
            row.setAttribute('data-guide', 'ui-plus-find-item');
            row.setAttribute('role', 'option');
            row.append(picOf(item), titleOf(item), el('span', 'kind', item.sub));
            if (item.kind === 'words' && !kit.parts.chatfind.getState().readOnly) {
                const act = el('button', 'act', Tx('Replace'));
                act.type = 'button';
                act.tabIndex = -1;
                act.title = Tx('Replace (Ctrl+H)');
                act.setAttribute('data-guide', 'ui-plus-find-item');
                row.append(act);
            }
            return row;
        }));
        const empty = findQuery.trim() && !findMatches.length;
        if (empty) findUi.list.append(el('div', 'empty', S.wordsFor(findQuery, 3) && other.query !== findQuery.trim() ? Tx('Looking in all chats…') : Tx('Nothing found')));
        findUi.list.hidden = !empty && !findMatches.length;
        if (keep) findUi.list.scrollTop = top;
        findUi.said.textContent = findQuery.trim() ? Tx('{count} found', { count: findMatches.length }) : '';
        showActive(!keep);
    }

    function showActive(scroll = true) {
        findUi.input.setAttribute('aria-activedescendant', findMatches.length ? `hit-${findActiveIdx}` : '');
        findUi.list.querySelectorAll('.row').forEach((r, i) => {
            r.classList.toggle('active', i === findActiveIdx);
            r.setAttribute('aria-selected', String(i === findActiveIdx));
            if (scroll && i === findActiveIdx) r.scrollIntoView({ block: 'nearest' });
        });
    }

    function onFindKeyDown(e) {
        if (e.isComposing) return; // (Enter ends a Japanese word, not the search)
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); return; }
        if (e.key === 'Tab') { e.preventDefault(); return; }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (step) {
            e.preventDefault();
            if (findMatches.length) { findActiveIdx = (findActiveIdx + step + findMatches.length) % findMatches.length; showActive(); }
        } else if (e.key === 'Enter' && !e.repeat) {
            e.preventDefault();
            const item = findMatches[findActiveIdx];
            if (item) activateFindItem(item);
        }
    }

    function clearFlash() {
        if (flashTimer) { clearTimeout(flashTimer); flashTimer = 0; }
        if (flashEl) {
            try { flashEl.classList.remove(FLASH_CLASS); } catch { /* gone */ }
            flashEl = null;
        }
    }

    function flashTarget(target) {
        clearFlash();
        if (!target || !target.isConnected) return;
        let show = target;
        const r = show.getBoundingClientRect ? show.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) {
            show = target.closest?.('label, .range-block, .flex-container') || target.parentElement || target;
        }
        flashEl = show;
        show.classList.remove(FLASH_CLASS);
        void show.offsetWidth; // restart animation if same control jumped to twice
        show.classList.add(FLASH_CLASS);
        flashTimer = setTimeout(clearFlash, 2250);
    }

    async function ensureDrawerOpen(drawerSel) {
        const drawer = document.querySelector(drawerSel);
        if (!drawer) return null;
        if (drawer.classList.contains('openDrawer')) return drawer;
        const handled = kit.parts.layout?.openDrawer?.(drawerSel);
        if (!handled) {
            const toggle = drawer.closest('.drawer')?.querySelector('.drawer-toggle');
            const icon = toggle?.querySelector?.('.drawer-icon') || toggle;
            if (icon) icon.click();
        }
        for (let i = 0; i < 20 && !drawer.classList.contains('openDrawer'); i++) {
            await new Promise(r => setTimeout(r, 30));
        }
        return drawer;
    }

    async function jumpToSetting(item) {
        page?.close();
        const drawer = await ensureDrawerOpen(item.drawerSel);
        if (!drawer) return;
        const target = placeOf(item) || firstMatchEl(item.sels);
        if (!target) return;
        // (the Characters panel shows our list: first what SillyTavern has there)
        if (kit.people?.reveal(target)) await new Promise(r => setTimeout(r, 80));
        // If the target lives inside the Character Editor (#rm_ch_create_block)
        // while the character list view is shown, open the selected character editor.
        const editBlock = target.closest?.('#rm_ch_create_block');
        if (editBlock && getComputedStyle(editBlock).display === 'none') {
            const selBtn = document.querySelector('#rm_button_selected_ch');
            if (selBtn && getComputedStyle(selBtn).display !== 'none') {
                try { selBtn.click(); } catch { /* none */ }
                await new Promise(r => setTimeout(r, 80));
            }
        }
        // (it can be one of "All settings", or under a folded heading)
        quiet?.show(target);
        // (or one the model doesn't use: page/modelfit.js)
        await kit.fit?.show(target);
        // Expand any collapsed .inline-drawer ancestors (outermost first).
        const collapsed = [];
        let cur = target.parentElement;
        while (cur && cur !== drawer) {
            if (cur.classList && cur.classList.contains('inline-drawer')) {
                const content = cur.querySelector(':scope > .inline-drawer-content');
                const toggle = cur.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
                if (content && toggle && getComputedStyle(content).display === 'none') collapsed.push(toggle);
            }
            cur = cur.parentElement;
        }
        for (let i = collapsed.length - 1; i >= 0; i--) {
            try { collapsed[i].click(); } catch { /* none */ }
        }
        if (collapsed.length) await new Promise(r => setTimeout(r, 60));
        let scrollEl = target;
        const r = scrollEl.getBoundingClientRect ? scrollEl.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) {
            scrollEl = target.closest?.('label, .range-block, .flex-container') || target;
        }
        try { kit.intoView(scrollEl, { block: 'center', gentle: true }); }
        catch { try { scrollEl.scrollIntoView(true); } catch { /* none */ } }
        flashTarget(scrollEl);
    }

    function selectDomOption(select, value) {
        if (!select) return;
        select.value = value;
        const jq = window.jQuery || window.$;
        let triggered = false;
        if (typeof jq === 'function') {
            try { jq(select).val(value).trigger('change'); triggered = true; } catch { triggered = false; }
        }
        if (!triggered) {
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
    }

    // After the box opened a chat: to the word in it.
    async function toWords(item) {
        for (let i = 0; i < 40; i++) {
            const c = getCtx();
            // (false: SillyTavern's loading screen still stands over the page)
            if (String(c?.getCurrentChatId?.() || '') === item.chatName && document.querySelector('#chat > .mes[mesid]') && kit.parts.chatfind?.open?.({ query: item.jump, jump: true, newest: true }) !== false) return;
            await new Promise(r => setTimeout(r, 50));
        }
    }

    // The editor shows its entries in pages: turned until the entry is there.
    async function toEntry(item, old) {
        const $ = window.jQuery, find = () => document.querySelector(`#world_popup_entries_list [uid="${item.uid}"]`), wait = ms => new Promise(r => setTimeout(r, ms));
        // (the entries of the book before stand there until this one is read)
        for (let i = 0; i < 60 && (old?.isConnected || !document.querySelector('#world_popup_entries_list [uid]')); i++) await wait(50);
        let pages = 1;
        try { pages = Number($('#world_info_pagination').pagination('getTotalPage')) || 1; } catch { /* one page */ }
        for (let p = 1; !find() && p <= Math.min(pages, 80); p++) {
            try { $('#world_info_pagination').pagination('go', p); } catch { break; }
            await wait(120);
        }
        const node = find();
        if (!node) return;
        kit.intoView(node, { block: 'center' });
        flashTarget(node);
    }

    async function activateFindItem(item, { replace = false } = {}) {
        closeFind();
        if (item.kind === 'words') { kit.parts.chatfind?.open?.({ query: item.jump, jump: true, replace }); return; }
        useNow(item.id);
        if (typeof item.runAction === 'function') {
            item.runAction();
            return;
        }
        const ctx = getCtx();
        if (item.kind === 'setting') {
            await jumpToSetting(item);
            return;
        }
        if (item.kind === 'preset') {
            const escKind = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(item.presetKind) : item.presetKind;
            const sel = item.selectId ? document.getElementById(item.selectId)
                : document.querySelector(`select[data-preset-manager-for="${escKind}"]`);
            if (sel) {
                if (kit.parts.presets?.isOn?.() && typeof kit.parts.presets.selectPresetByName === 'function') {
                    await kit.parts.presets.selectPresetByName(sel, item.optName);
                } else {
                    selectDomOption(sel, item.optValue);
                }
            }
            return;
        }
        if (item.kind === 'character') {
            if (item.groupId) {
                import('/scripts/group-chats.js').then(m => m.openGroupById?.(item.groupId)).catch(() => {});
            } else if (ctx && typeof ctx.selectCharacterById === 'function') {
                ctx.selectCharacterById(String(item.charIndex));
            }
            return;
        }
        if (item.kind === 'chat') {
            await openChatEntry({ group: item.groupId, avatar: item.avatar, chat_name: item.chatName });
            if (item.jump) await toWords(item);
            return;
        }
        if (item.kind === 'lorebook') {
            await ensureDrawerOpen('#WorldInfo');
            const ed = document.querySelector('#world_editor_select');
            if (ed) {
                const opt = [...ed.options].find(o => o.textContent.trim() === item.loreName);
                const old = document.querySelector('#world_popup_entries_list [uid]');
                const ours = opt && item.uid != null && lore?.aim(item.loreName, item.uid);
                if (opt) { selectDomOption(ed, opt.value); if (item.uid != null && !ours) await toEntry(item, old); }
            }
            return;
        }
        if (item.kind === 'command') {
            const box = document.querySelector('#send_textarea');
            if (box) {
                const snippet = `/${item.cmdName} `;
                box.focus();
                let start = box.value.length;
                let end = start;
                let text = snippet;
                if (box.value) {
                    start = typeof box.selectionStart === 'number' ? box.selectionStart : box.value.length;
                    end = typeof box.selectionEnd === 'number' ? box.selectionEnd : start;
                    const prefix = start > 0 && !/\s$/.test(box.value.slice(0, start)) ? '\n' : '';
                    text = prefix + snippet;
                }
                try { box.setSelectionRange(start, end); } catch { /* none */ }
                let inserted = false;
                try { inserted = document.execCommand('insertText', false, text); } catch { inserted = false; }
                if (!inserted) {
                    box.value = box.value.slice(0, start) + text + box.value.slice(end);
                    const caret = start + text.length;
                    try { box.setSelectionRange(caret, caret); } catch { /* none */ }
                    try { box.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* none */ }
                }
            }
        }
    }

    // ---- a chat found by its name (the list of characters and chats is page/people.js) ----
    async function openChatEntry(entry) {
        const ctx = getCtx();
        if (!ctx || !entry || !entry.chat_name) return;
        if (entry.group) {
            const sameGroup = String(ctx.groupId || '') === String(entry.group);
            if (!sameGroup) {
                try {
                    const mod = await import('/scripts/group-chats.js');
                    await mod.openGroupById?.(entry.group);
                } catch { return; }
            }
            const fresh = getCtx();
            if (!fresh || String(fresh.groupId || '') !== String(entry.group)) return;
            const after = String(fresh.getCurrentChatId?.() || fresh.chatId || '');
            if (after !== entry.chat_name) {
                await fresh.openGroupChat?.(entry.group, entry.chat_name);
            }
            return;
        }
        const curChar = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        if (entry.avatar && (ctx.groupId || !curChar || curChar.avatar !== entry.avatar)) {
            const idx = Array.isArray(ctx.characters) ? ctx.characters.findIndex(c => c && c.avatar === entry.avatar) : -1;
            if (idx < 0) return;
            await ctx.selectCharacterById?.(String(idx));
            const fresh = getCtx();
            const freshChar = fresh && fresh.characterId != null && Array.isArray(fresh.characters) ? fresh.characters[fresh.characterId] : null;
            if (!fresh || fresh.groupId || !freshChar || freshChar.avatar !== entry.avatar) return;
            const after = String(fresh.getCurrentChatId?.() || fresh.chatId || '');
            if (after !== entry.chat_name) {
                await fresh.openCharacterChat?.(entry.chat_name);
            }
            return;
        }
        const currentChat = String(ctx.getCurrentChatId?.() || ctx.chatId || '');
        if (currentChat !== entry.chat_name) {
            await ctx.openCharacterChat?.(entry.chat_name);
        }
    }

    async function fetchRecentChats(ctx) {
        if (!ctx) return [];
        const pinnedState = readPinnedChats(ctx);
        const pinnedList = Object.values(pinnedState);
        const headers = typeof ctx.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const res = await fetch('/api/chats/recent', {
            method: 'POST',
            headers,
            body: JSON.stringify({ max: 10, pinned: pinnedList }),
            cache: 'no-cache',
        });
        if (!res.ok) return [];
        const data = await res.json();
        if (!Array.isArray(data)) return [];
        const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
        const groups = Array.isArray(ctx.groups) ? ctx.groups : [];
        const enriched = data
            .map(c => {
                const ch = c.avatar ? chars.find(x => x && x.avatar === c.avatar) : null;
                const g = c.group ? groups.find(x => x && String(x.id) === String(c.group)) : null;
                if (!ch && !g) return null;
                return { ...c, char_name: ch?.name || g?.name || '' };
            })
            .filter(Boolean);
        return sortChats(enriched, pinnedState).slice(0, 10);
    }

    // ---- SillyTavern+ Hub & Shortcuts Cheat Sheet (Batch 18C, zero startup DOM) ----
    let keysHost = null;
    let keysRoot = null;
    let keysOpen = false;

    const KEYS_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5110;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13.5px;
            line-height: 1.4;
            color: var(--SmartThemeBodyColor, #eef1f7);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        .hub-bd {
            position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; pointer-events: auto;
            background: rgba(10, 12, 16, 0.56);
            backdrop-filter: blur(2px);
            display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .hub-dlg {
            width: min(620px, 95vw);
            max-height: min(86vh, 640px);
            display: flex; flex-direction: column;
            border-radius: 12px;
            border: 1.5px solid var(--SmartThemeBorderColor, #444);
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 33, 0.98)) 96%, #000));
            box-shadow: 0 20px 54px rgba(0, 0, 0, 0.65);
            overflow: hidden;
        }
        .hub-head {
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
            padding: 11px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
        }
        .hub-close {
            width: 28px; height: 28px; border-radius: 7px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            display: inline-flex; align-items: center; justify-content: center; font-size: 15px; opacity: 0.8;
        }
        .hub-close:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .hub-body { padding: 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
        .hub-sec { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.72; }
        .keys-list { display: flex; flex-direction: column; gap: 6px; }
        .key-row {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 7px 10px; border-radius: 8px;
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(127, 127, 127, 0.22);
        }
        .key-desc { font-size: 12.5px; }
        .key-kbd {
            flex: 0 0 auto; font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; font-weight: 700;
            padding: 2px 8px; border-radius: 6px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 9%, transparent);
            white-space: nowrap;
        }
    `;

    const SHORTCUTS_LIST = [
        ['Ctrl + F', Tx('Search: words in the chat, characters, chats, presets, settings')],
        ['Ctrl + Shift + K', Tx('The same, names first')],
        ['Ctrl + H', Tx('Replace in this chat')],
        ['Alt + Z', Tx('Focus: only the chat')],
        ['Alt + X', Tx('The last chat, and back')],
        ['Shift + F1', Tx('Ask mode: click anything to have it explained')],
        ['Ctrl + /', Tx('This list')],
        [Tx('Hold right-click'), Tx('The wheel'), 'wheel'],
        [Tx('Ctrl / Shift + Click'), Tx('Choose several prompts or presets')],
        [Tx('Alt + ↑ / ↓  (Prompts)'), Tx('Move the chosen prompts')],
        [Tx('Alt + ← / →  (Prompts)'), Tx('Other version of the prompt')],
        ['Shift + A  (Graph)', Tx('New prompt')],
        [Tx('M  (Graph)'), Tx('Switch the chosen prompt on or off')],
        ['Ctrl + J  (Graph)', Tx('Put the chosen ones in a frame')],
        ['Alt + Drag  (Graph)', Tx('Cut wires')],
    ];
    // (the same in our lists of prompts, regexes, presets and chats)
    const listKeys = () => (window.__stDesktopListKeys?.KEYS || []).map(k => [k.keys, k.says]);

    function closeKeys() {
        keysOpen = false;
        if (keysHost) { try { keysHost.remove(); } catch { /* gone */ } }
        keysHost = null;
        keysRoot = null;
    }

    // Without our strip (switched off, or it can't run beside Custom CSS and the like) SillyTavern's panels stay as they are.
    function layoutChanged() { if (on && document.body.classList.contains('stdesk-plus-strip')) quiet?.enable(); else quiet?.disable(); }
    const searches = () => cfg.strip || cfg.wheel || cfg.chatSearch;
    // The page "SillyTavern+" in Settings (page/pluspage.js).
    let page = null;
    function openPage() {
        if (!on || document.documentElement.classList.contains('stdesk-guide-ask')) return false;
        closeKeys();
        if (findOpen) closeFind();
        return page?.open() || false;
    }

    function openKeys() {
        if (!on || document.documentElement.classList.contains('stdesk-guide-ask')) return false;
        if (kit.opening?.('plus-keys') === false) return false;
        closeKeys();
        keysHost = document.createElement('div');
        keysHost.setAttribute(HOST_ATTR, 'plus-keys');
        keysHost.setAttribute('data-stdesk-no-wheel', '1');
        keysRoot = kit.shadow ? kit.shadow(keysHost) : keysHost.attachShadow({ mode: 'open' });
        const st = el('style'), bd = el('div', 'hub-bd'), dlg = el('div', 'hub-dlg'), head = el('div', 'hub-head'), body = el('div', 'hub-body'), x = el('button', 'hub-close', '×');
        st.textContent = KEYS_CSS;
        for (const [k, v] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', Tx('Keys')]]) dlg.setAttribute(k, v);
        x.type = 'button';
        x.title = Tx('Close (Esc)');
        x.setAttribute('data-guide', 'ui-plus-keys');
        x.addEventListener('click', closeKeys);
        head.append(el('b', '', Tx('Keys')), x);
        for (const [name, keys] of [['', SHORTCUTS_LIST.filter(([, , part]) => !part || kit.parts[part]?.isOn?.())], [Tx('In the lists of prompts, regexes, presets and chats'), listKeys()]]) {
            if (!keys.length) continue;
            if (name) body.append(el('div', 'hub-sec', name));
            const list = el('div', 'keys-list');
            for (const [kbd, desc] of keys) { const r = el('div', 'key-row'); r.append(el('span', 'key-desc', desc), el('span', 'key-kbd', kbd)); list.append(r); }
            body.append(list);
        }
        dlg.append(head, body);
        bd.append(dlg);
        bd.addEventListener('mousedown', e => { e.stopPropagation(); if (e.target === bd) closeKeys(); });
        dlg.addEventListener('mousedown', e => e.stopPropagation());
        keysRoot.append(st, bd);
        document.body.append(keysHost);
        keysOpen = true;
        return true;
    }

    // ---- Events & lifecycle ----
    function onWinKeyDown(e) {
        if (!on) return;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return;
        if (searches() && !e.repeat && (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey
            && (e.code === 'KeyK' || String(e.key || '').toLowerCase() === 'k')) {
            e.preventDefault();
            e.stopPropagation();
            toggleFind();
            return;
        }
        if (!e.repeat && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'Slash' || e.key === '/')) {
            let ae = document.activeElement;
            while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
            const inText = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable || ae.closest?.('.cm-content'));
            if (!inText) {
                e.preventDefault();
                e.stopPropagation();
                if (keysOpen) closeKeys();
                else openKeys();
                return;
            }
        }
    }

    const forgetChats = () => { findChatCache = { key: '', items: [] }; findRecentCache = []; };
    function attachStEvents(ctx) {
        if (stEventsAttached || !ctx?.eventSource?.on) return;
        stEventsAttached = true;
        const es = ctx.eventSource;
        const types = ctx.eventTypes || {};
        const onChatChange = () => {
            forgetChats();
        };
        const onSettingsChange = () => {
            if (on) quiet?.soon();
        };
        for (const name of ['CHAT_CHANGED', 'CHAT_CREATED', 'CHAT_RENAMED', 'CHAT_DELETED']) {
            const k = types[name] || name.toLowerCase();
            try { es.on(k, onChatChange); stSubs.push({ es, key: k, fn: onChatChange }); } catch { /* none */ }
        }
        for (const name of ['SETTINGS_LOADED', 'SETTINGS_UPDATED', 'PRESET_CHANGED', 'OAI_PRESET_CHANGED_AFTER', 'WORLDINFO_SETTINGS_UPDATED']) {
            const k = types[name] || name.toLowerCase();
            try { es.on(k, onSettingsChange); stSubs.push({ es, key: k, fn: onSettingsChange }); } catch { /* none */ }
        }
    }

    function scheduleCtx() {
        if (!on || ctxTimer) return;
        ctxTimer = setTimeout(() => {
            ctxTimer = 0;
            if (!on) return;
            const ctx = getCtx();
            if (ctx) {
                attachStEvents(ctx);
                quiet?.soon();
            } else {
                scheduleCtx();
            }
        }, 250);
    }

    function applyConfig(nextCfg) {
        cfg = { strip: true, quickBar: true, picker: true, chatSearch: true, promptPro: true, resume: true, wheel: false, allowCustomCss: false, ...nextCfg };
        if (searches()) buildFindHost(); else { if (findOpen) closeFind(); unmountFindHost(); }
        kit.esc?.register('plus-keys', 92, () => {
            if (on && keysOpen) { closeKeys(); return true; }
            return false;
        });
        kit.esc?.register('plus-find', 85, () => {
            if (on && findOpen) { closeFind(); return true; }
            return false;
        });
        quiet ??= kit.panels?.() || null;
        layoutChanged();
        (notices ??= kit.notices?.() || null)?.enable();
        (drafts ??= kit.drafts?.() || null)?.enable();
        (thinking ??= kit.thinkFormat?.() || null)?.enable();
        (params ??= kit.params?.() || null)?.enable();
        (fits ??= kit.modelFit?.() || null)?.enable();
        (lore ??= kit.lore?.() || null)?.enable();
        (translate ??= kit.translate?.() || null)?.enable();
        (rename ??= kit.rename?.() || null)?.enable();
        (greetings ??= kit.greetings?.() || null)?.enable();
        page ??= kit.plusPage?.({ parts: () => cfg, keys: () => openKeys(), translate: () => translate, reset: () => { quiet?.reset(); lore?.reset(); translate?.reset(); } }) || null;
        setTimeout(() => { if (on) page?.draw(); }, 0); // (the wheel's part comes after this one)
        if (findOpen) {
            findItems = gatherSyncItems();
            renderFindList();
        }
    }

    function turnOff() {
        on = false;
        kit.esc?.unregister('plus-keys');
        kit.esc?.unregister('plus-find');
        clearFlash();
        quiet?.disable();
        notices?.disable();
        drafts?.disable();
        thinking?.disable();
        params?.disable();
        fits?.disable();
        lore?.disable();
        translate?.disable();
        rename?.disable();
        greetings?.disable();
        page?.remove();
        if (ctxTimer) { clearTimeout(ctxTimer); ctxTimer = 0; }
        unmountFindHost();
        closeKeys();
        findChatCache = { key: '', items: [] };
        findRecentCache = [];
        for (const [type, fn, opts] of docListeners.splice(0)) document.removeEventListener(type, fn, opts);
        for (const [type, fn, opts] of winListeners.splice(0)) window.removeEventListener(type, fn, opts);
        for (const s of stSubs.splice(0)) {
            try {
                if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
            } catch { /* gone */ }
        }
        stEventsAttached = false;
    }

    kit.parts.plus = {
        enable(nextCfg) {
            if (on) { applyConfig(nextCfg); return 'on'; }
            if (typeof document === 'undefined' || !document.body) return 'not possible: no document body';
            on = true;
            try {
                const addDoc = (t, f, o) => { document.addEventListener(t, f, o); docListeners.push([t, f, o]); };
                const addWin = (t, f, o) => { window.addEventListener(t, f, o); winListeners.push([t, f, o]); };
                addWin('keydown', onWinKeyDown, true);
                applyConfig(nextCfg);
                const ctx = getCtx();
                if (ctx) attachStEvents(ctx);
                else scheduleCtx();
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure(nextCfg) {
            if (!on) return 'off';
            applyConfig(nextCfg);
            return 'on';
        },
        disable() {
            turnOff();
        },
        isOn: () => on,
        panels: () => quiet,
        lore: () => lore, // (page/lore.js, for the tests)
        translate: () => translate, // (page/translate.js, for the right-click menu)
        greetings: () => greetings, // (page/greetings.js, clean up greetings)
        think: () => thinking, // (page/thinkformat.js, for the prompt editor)
        layoutChanged,
        // what is typed and not sent: for the list of characters and chats
        draft: (who, file) => (file === undefined ? drafts?.ofPerson(who) : drafts?.of(who, file)) || '',
        // (a setting of SillyTavern: its panel opens and it lights up)
        showSetting: (drawerSel, sels) => jumpToSetting({ drawerSel, sels }),
        openFind(opts) {
            return openFind(opts);
        },
        toggleFind() {
            return toggleFind();
        },
        closeFind() {
            closeFind();
        },
        openPage: () => openPage(),
        closePage: () => page?.close(),
        isPageOpen: () => !!page?.isOpen(),
        openKeys() {
            return openKeys();
        },
        closeKeys() {
            closeKeys();
        },
        isFindOpen() {
            return findOpen;
        },
        isKeysOpen() {
            return keysOpen;
        },
        // a chat got a new name or a pin: the next search reads them again
        forgetChats,
        _helpers: {
            pinKeyOf,
            parseTimeMs,
            sortChats,
        },
    };
})();
