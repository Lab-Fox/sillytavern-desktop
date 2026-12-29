// page/people.js — characters and chats in SillyTavern+ (Batch 22): one list. Goes into the
// page with page/layout.js (pagekit.js readPart), which turns it on with the strip.
//
//   list   characters and groups by last use, the open one with its chats below it.
//          Only the rows in view are in the page. It sits in SillyTavern's Characters
//          panel, or on the start page instead of the "recent chats", never in both.
//   card   SillyTavern's own form for the character, with a way back on top
//   own    SillyTavern's own list (sorting, grid, several at once), the same way back
//   start  opens where you stopped, once per start of the app
//   bar    the same chats and deeds for the header (page/chatbar.js), also while this list isn't on the screen
// SillyTavern's own controls stay in the page: they are clicked, never copied.
// Its rules (order, search, names) are in shared/people.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.people) return;
    const C = window.__stDesktopPeople;
    if (!C) return;

    const HOST_ATTR = 'data-stdesk-part';
    const VIEW = 'data-stdesk-view';          // on SillyTavern's panel: what it shows
    const MODE_KEY = 'stdesk-people.mode';    // 'own' (default) or 'list'
    const LAST_KEY = 'stdesk-people.last';    // who was open
    const NAMES_KEY = 'stdesk-people.renamed';
    const BEFORE_KEY = 'stdesk-people.before'; // which chats were open, the newest first
    const TRY_KEY = 'stdesk-people.opening';  // set while we open it: a chat that breaks the page isn't tried twice
    const NEWEST = 40;                        // chats whose last words come in one go
    const PANEL = '#right-nav-panel';
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const st = () => import('/script.js');

    const readMode = () => { try { return localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'own'; } catch { return 'own'; } };
    let on = false, api = {}, offs = [], hearing = false;
    let host = null, root = null, ui = null, start = null;
    let mode = readMode(), view = mode, panelObs = null, chatObs = null, wasOpen = false, lastMenu = '', asked = '';
    let query = '', only = '';                // the search, the filter
    let people = [], rows = [], drawn = new Map(), at = 0;   // at: the row the keyboard is on
    let folded = false, all = false;          // the open one's chats
    let opening = '';                         // key of who is being opened
    let pressed = -1e4;                       // when the mouse was last pressed
    let naming = null;                        // { file, key, own }: a chat being renamed
    let busy = Promise.resolve(), switching = '', making = false;   // switching: the chat being opened
    let ticket = 0;                           // counts who was asked for: only the last one counts
    let owner = '';                           // whose chats the rows show
    let pins = null;                          // our copy counts (SillyTavern keeps one from its start, and writes that back at a rename)
    let seek = false;                         // the open one is to be scrolled to
    let touched = new Map(), words = new Map(), chats = new Map(), edited = new Map();
    let stale = new Set();                    // whose chats have to be read again
    let newestAt = 0, soon = 0, raf = 0, wordsTimer = 0, asking = new Set();
    let resumed = false, removing = false;    // removing: a chat is being deleted
    let gone = new Map(), showGone = false;   // chats deleted lately, by character: the app can put them back
    let visits = null;                        // the same, read once
    let renames = null;                       // old names of chats: a branch only knows that one
    const LK = window.__stDesktopListKeys, typer = LK?.makeTyper();

    const CSS = `
        :host { display: flex; flex-direction: column; min-height: 0; box-sizing: border-box; color: var(--SmartThemeBodyColor); font-size: 14px; line-height: 1.35; text-shadow: none; }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: left; }
        .back { display: flex; align-items: center; gap: 10px; width: 100%; height: 40px; padding: 0 12px; font-weight: 600; border-radius: 8px; }
        .back span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .back i { width: 16px; opacity: 0.7; }
        .back:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 8%, transparent); }
        .list { display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; }
        .tools { display: flex; align-items: center; gap: 4px; padding: 10px 10px 8px 12px; }
        .search { position: relative; flex: 1 1 auto; min-width: 0; }
        .search i { position: absolute; left: 11px; top: 50%; translate: 0 -50%; font-size: 12px; opacity: 0.5; pointer-events: none; }
        input { width: 100%; height: 34px; padding: 0 10px 0 31px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 10px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 5%, transparent); outline: none; }
        input::placeholder { color: inherit; opacity: 0.75; }
        input:focus { border-color: color-mix(in srgb, var(--SmartThemeQuoteColor) 70%, transparent); }
        input::-webkit-search-cancel-button { display: none; }
        .tool { flex: 0 0 auto; width: 34px; height: 34px; border-radius: 10px; text-align: center; opacity: 0.7; }
        .tool:hover, .tool[aria-expanded="true"] { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .tool.set { opacity: 1; color: var(--SmartThemeQuoteColor); }
        .chosen { display: flex; padding: 0 12px 8px; }
        .chosen button { display: flex; align-items: center; gap: 8px; max-width: 100%; height: 28px; padding: 0 10px; border-radius: 14px; font-size: 13px; background: color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent); }
        .chosen span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .chosen i { font-size: 11px; opacity: 0.7; }
        .scroll { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; overflow-anchor: none; padding: 0 6px; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--SmartThemeBodyColor) 25%, transparent) transparent; }
        .space { position: relative; }
        .row { position: absolute; left: 0; right: 0; top: 0; display: flex; align-items: center; border-radius: 10px; }
        .row:hover, .row:focus-within { background: color-mix(in srgb, var(--SmartThemeBodyColor) 7%, transparent); }
        .person { height: 56px; }
        .person.now { background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .open { flex: 1 1 auto; min-width: 0; height: 100%; display: flex; align-items: center; gap: 11px; padding: 0 9px; border-radius: 10px; }
        .face { position: relative; flex: 0 0 auto; width: 40px; height: 40px; }
        .face img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; border-radius: var(--face, 50%); background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); }
        .face.two img { inset: auto; width: 28px; height: 28px; left: 0; top: 0; }
        .face.two img + img { left: 12px; top: 12px; box-shadow: 0 0 0 2px var(--SmartThemeBlurTintColor); }
        .face > i { position: absolute; inset: 0; display: grid; place-items: center; border-radius: var(--face, 50%); background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); opacity: 0.8; }
        .text { flex: 1 1 auto; min-width: 0; display: grid; grid-template-columns: 1fr auto; column-gap: 8px; }
        .name, .words { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .name { font-weight: 600; }
        .when { font-size: 12px; opacity: 0.8; align-self: center; }
        .when i { font-size: 10px; margin-right: 5px; }
        .words { grid-column: 1 / -1; font-size: 13px; opacity: 0.8; }
        .act { flex: 0 0 auto; width: 30px; height: 30px; margin-right: 4px; border-radius: 8px; text-align: center; font-size: 13px; opacity: 0.6; }
        /* (there for the keyboard, but it takes no room from the time) */
        .person:not(:hover, :focus-within, .now) .act { position: absolute; right: 0; opacity: 0; pointer-events: none; }
        .row .act:hover, .row .act:focus-visible { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); }
        .chat, .more, .new, .gone, .back { left: 28px; height: 32px; border-radius: 0 8px 8px 0; border-left: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor) 22%, transparent); font-size: 13.5px; }
        .chat .open, .more .open, .new .open, .gone .open, .back .open { padding: 0 6px 0 14px; border-radius: 0 8px 8px 0; }
        .chat .name { font-weight: 400; opacity: 0.85; }
        .chat.now { background: color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, transparent); }
        .chat.now .name { opacity: 1; }
        .chat .act { width: 26px; height: 26px; margin-right: 2px; font-size: 12px; }
        .chat .act:not(.set) { display: none; }
        .chat:is(:hover, :focus-within) .act { display: block; }
        .chat input { height: 28px; margin: 0 6px 0 8px; padding: 0 8px; border-radius: 7px; }
        .more .name, .gone .name { font-weight: 400; opacity: 0.78; }
        .back .name { font-weight: 400; opacity: 0.78; text-decoration: line-through; }
        .back .put { flex: 0 0 auto; height: 26px; margin-right: 6px; padding: 0 10px; border-radius: 8px; font-size: 12.5px; color: var(--SmartThemeQuoteColor); }
        .back .put:hover, .back .put:focus-visible { background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); }
        .draft { color: var(--SmartThemeQuoteColor); }
        .chat .draft { margin-left: 8px; font-size: 12px; }
        .new .name { font-weight: 400; color: var(--SmartThemeQuoteColor); }
        .new .act { width: 28px; height: 28px; }
        .waiting { opacity: 0.6; }
        .none { padding: 26px 16px; text-align: center; opacity: 0.8; }
    `;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    const icon = cls => { const i = el('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
    function button(cls, guide, title, run) {
        const b = el('button', cls);
        b.type = 'button';
        if (title) { b.title = title; b.setAttribute('aria-label', title); }
        b.setAttribute('data-guide', guide);
        if (run) b.addEventListener('click', run);
        return b;
    }
    function listen(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        offs.push(() => target.removeEventListener(type, fn, opts));
    }

    // ---- what SillyTavern has ----
    function currentKey(ctx = getCtx()) {
        if (!ctx) return '';
        if (ctx.groupId) return C.personKey('group', ctx.groupId);
        const c = ctx.characterId != null ? ctx.characters?.[ctx.characterId] : null;
        return c?.avatar ? C.personKey('char', c.avatar) : '';
    }
    const currentChat = ctx => String(ctx?.getCurrentChatId?.() || ctx?.chatId || '');
    const locale = ctx => { if (Tx.locale) return Tx.locale; try { return ctx?.getCurrentLocale?.() || navigator.language; } catch { return navigator.language; } };
    // (its settings, and so the pins, are there before its characters)
    const pinsOf = ctx => {
        if (pins || !ctx?.characters?.length) return pins || {};
        try { pins = JSON.parse(ctx.accountStorage?.getItem?.('pinnedChats') || '{}') || {}; } catch { pins = {}; }
        return pins;
    };
    const pinKey = (p, file) => `${p.kind === 'group' ? 'group_' + p.id : 'char_' + p.id}_${file}.jsonl`;
    function writePins(next) {
        pins = next;
        try { getCtx().accountStorage.setItem('pinnedChats', JSON.stringify(next)); } catch { /* not in this version */ }
        kit.parts.plus?.forgetChats?.();
    }
    const find = key => people.find(p => p.key === key);
    const bare = f => String(f || '').replace(/\.jsonl$/i, '');
    function timeOf(v, ctx) {
        if (typeof v === 'number') return v;
        if (/^\d{12,13}$/.test(v || '')) return Number(v);
        try { const m = ctx.timestampToMoment?.(v); if (m?.isValid?.()) return m.valueOf(); } catch { /* below */ }
        return Date.parse(v) || 0;
    }
    async function post(ctx, url, body) {
        const r = await fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body), cache: 'no-cache' });
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
    }

    // The last words of the newest chats, in one request.
    async function loadNewest() {
        const ctx = getCtx();
        if (!ctx || Date.now() - newestAt < 60000) return;
        newestAt = Date.now();
        let list;
        try { list = await post(ctx, '/api/chats/recent', { max: NEWEST, pinned: [] }); } catch { newestAt = 0; return; }
        if (!on || !Array.isArray(list)) return;
        const seen = new Map();
        for (const c of list) {
            const key = c.group ? C.personKey('group', c.group) : c.avatar ? C.personKey('char', c.avatar) : '';
            const p = key && find(key);
            if (!p) continue;
            // (the chat a click opens, when it is among them)
            if (!seen.has(key) || (bare(c.file_name) === p.chat && seen.get(key) !== p.chat)) {
                seen.set(key, bare(c.file_name));
                words.set(key, C.lastWords(c.mes, { user: ctx.name1, char: p.name }));
            }
        }
        draw();
    }
    // The others, once they stay in view.
    function wordsSoon() {
        clearTimeout(wordsTimer);
        wordsTimer = setTimeout(async () => {
            const ctx = getCtx();
            if (!on || !ctx || !newestAt || !visible()) return;
            const need = [...drawn.values()].map(d => d.row.person).filter(p => p && (p.pinned ? !chats.has(p.key) : p.ts && !words.has(p.key)) && !asking.has(p.key));
            for (const p of need.slice(0, 12)) {
                asking.add(p.key);
                try { await loadChats(p); } catch { words.set(p.key, ''); }
                asking.delete(p.key);
                if (!on || !visible()) return;
            }
            if (need.length) draw();
        }, 220);
    }
    // family: with the chat each one came from (SillyTavern reads the head of every file for it)
    async function loadChats(p, { family = false } = {}) {
        const ctx = getCtx();
        if (!ctx || !p) return [];
        const raw = p.kind === 'group' ? await post(ctx, '/api/chats/search', { query: '', group_id: p.id }) : await post(ctx, '/api/characters/chats', { avatar_url: p.id, ...(family && { metadata: true }) });
        const list = (Array.isArray(raw) ? raw : []).filter(c => c?.file_name).map(c => ({ file: bare(c.file_name), count: Number(c.chat_items ?? c.message_count) || 0, ts: timeOf(c.last_mes, ctx), mes: c.mes ?? c.preview_message ?? '', parent: String(c.chat_metadata?.main_chat || '') }));
        const knew = new Map((chats.get(p.key) || []).map(c => [c.file, c.parent]));
        // (a chat that has that name now is meant, before one that had it once)
        const there = new Set(list.map(c => c.file));
        for (const c of list) { const from = c.parent || knew.get(c.file) || ''; c.parent = there.has(from) ? from : nameNow(p.key, from); }
        if (Array.isArray(raw)) tidyPins(p, chats.get(p.key) || [], list, ctx);
        chats.set(p.key, list);
        stale.delete(p.key);
        if (currentKey() === p.key) await loadGone(p.key);
        if (currentKey() === p.key) return list;      // (its words are on the page)
        const newest = list.find(c => c.file === p.chat) || [...list].sort((a, b) => b.ts - a.ts)[0];
        words.set(p.key, newest ? C.lastWords(newest.mes, { user: ctx.name1, char: p.name }) : '');
        return list;
    }
    // What the app kept of chats deleted here (deletedchats.js)
    const bin = (op, what) => Promise.resolve(window.__stDesktopPlus?.deleted?.(op, what)).catch(e => ({ error: String(e?.message || e) })).then(r => r || { error: 'no app' });
    async function loadGone(key) { const r = await bin('list', { person: key }); gone.set(key, Array.isArray(r.items) ? r.items : []); }
    // The pins of chats that are gone go too; that of a renamed one goes with it.
    function tidyPins(p, was, list, ctx) {
        const all = pinsOf(ctx), left = { ...all }, there = new Set(list.map(c => c.file)), before = new Map(was.map(c => [c.file, c]));
        const mine = p.kind === 'group' ? x => String(x?.group ?? '') === p.id : x => !x?.group && x?.avatar === p.id;
        for (const [k, x] of Object.entries(all)) {
            const file = bare(x?.file_name);
            if (!mine(x) || there.has(file) || (p.key === currentKey(ctx) && file === currentChat(ctx))) continue;
            delete left[k];
            const old = before.get(file), now = old && list.find(c => !before.has(c.file) && c.count === old.count && c.mes === old.mes);
            if (now) left[pinKey(p, now.file)] = { ...x, file_name: `${now.file}.jsonl` };
        }
        if (Object.keys(left).join('\n') === Object.keys(all).join('\n')) return;
        writePins(left);
        rebuildSoon(0);
    }
    function chatsOf(p, ctx) {
        const now = currentChat(ctx), pins = pinsOf(ctx);
        const list = (chats.get(p.key) || []).map(c => ({ ...c, pinned: pinKey(p, c.file) in pins }));
        const live = { file: now, count: ctx.chat?.length || 0, ts: timeOf(ctx.chat?.at?.(-1)?.send_date, ctx) || Date.now(), parent: (from => (list.some(c => c.file === from) ? from : nameNow(p.key, from)))(String(ctx.chatMetadata?.main_chat || '')) };
        const cur = list.find(c => c.file === now);
        if (cur) Object.assign(cur, live); else if (now) list.push({ ...live, pinned: pinKey(p, now) in pins });
        return list.sort((a, b) => (b.pinned - a.pinned) || (b.ts - a.ts));
    }

    // ---- the list ----
    const panelOpen = () => !!$(PANEL)?.classList.contains('openDrawer');
    const visible = () => !!host?.isConnected && (host.parentElement === start || (panelOpen() && view === 'list'));
    function rebuild() {
        clearTimeout(soon); soon = 0;
        const ctx = getCtx();
        if (!on || !ui || !ctx || !visible()) return;
        const tags = Array.isArray(ctx.tags) ? ctx.tags : [], folders = !!ctx.powerUserSettings?.bogus_folders, key = currentKey(ctx);
        people = C.peopleOf(ctx.characters, ctx.groups, { touched, pins: pinsOf(ctx), tagMap: ctx.tagMap || {} });
        const found = C.findPeople(people, { query, only, tags, folders, open: key }), cur = find(key);
        const own = cur ? chatsOf(cur, ctx) : [], names = cur ? C.chatLabels(own, cur.name, new Date(), locale(ctx)) : [];
        own.forEach((c, i) => { c.label = names[i]; });
        rows = C.rowsOf(found, { open: key, chats: own, now: currentChat(ctx), all, folded, gone: gone.get(key) || [], showGone });
        owner = key;
        const chosen = only === 'fav' ? Tx('Favorites') : only === 'groups' ? Tx('Groups') : only ? tags.find(t => t.id === only)?.name || '' : '';
        ui.chosen.hidden = !only;
        ui.chosen.querySelector('span').textContent = chosen;
        ui.filter.classList.toggle('set', !!only);
        ui.space.style.height = rows.length ? `${rows.at(-1).top + rows.at(-1).height + 8}px` : '0';
        ui.none.hidden = !!rows.length;
        ui.none.textContent = query || only ? Tx('Nobody found') : Tx('No characters yet');
        at = Math.max(0, Math.min(at, rows.length - 1));
        if (seek) {
            const i = rows.findIndex(r => r.key === key);
            seek = false;
            if (i >= 0) { at = i; ui.scroll.scrollTop = i ? rows[i].top - 6 : 0; }
        }
        draw();
    }
    const rebuildSoon = (ms = 60) => { if (on && !soon) soon = setTimeout(rebuild, ms); };
    const drawSoon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

    function draw() {
        const ctx = getCtx();
        if (!on || !ui || !ctx || !visible()) return;
        const box = ui.scroll, w = C.windowOf(rows, box.scrollTop, box.clientHeight), key = currentKey(ctx), now = new Date(), loc = locale(ctx), cur = currentChat(ctx);
        const keep = new Set(), held = root.activeElement?.closest?.('.row');
        const total = rows.reduce((n, r) => n + (r.kind === 'person'), 0);
        const tab = at >= w.from && at < w.to ? at : w.from;      // (Tab finds the list wherever it is scrolled)
        let place = 0;
        for (let i = 0; i < w.from; i++) place += rows[i].kind === 'person';
        for (let i = w.from; i < w.to; i++) {
            const r = rows[i];
            keep.add(r.key);
            if (r.kind === 'person') place++;
            const sign = signature(r, { key, now, loc, cur, ctx });
            let d = drawn.get(r.key);
            if (!d) { d = { e: el('div'), sign: '' }; d.e.setAttribute('role', 'listitem'); const it = d; d.e.addEventListener('dblclick', ev => { if (it.row.kind === 'chat' && !ev.target.closest('.act, input')) startNaming(it.row.chat); }); drawn.set(r.key, d); ui.space.append(d.e); }
            d.row = r;
            if (d.sign !== sign) {
                const act = root.activeElement, had = !act || !d.e.contains(act) ? '' : act.matches('input') ? 'open' : act.dataset.guide;
                fill(d.e, r, { key, now, loc, cur, ctx });
                d.sign = sign;
                if (had && !d.e.querySelector('input')) (d.e.querySelector(`[data-guide="${had}"]`) || d.e.querySelector('.open'))?.focus({ preventScroll: true });
            }
            d.e.style.transform = `translateY(${r.top}px)`;
            d.e.dataset.at = String(i);
            if (r.kind === 'person') { d.e.setAttribute('aria-posinset', String(place)); d.e.setAttribute('aria-setsize', String(total)); }
            for (const b of d.e.querySelectorAll('button')) b.tabIndex = i === tab ? 0 : -1;
        }
        // (the row with the keyboard stays, also out of view)
        for (const [k, d] of drawn) if (!keep.has(k) && !(d.e === held && rows.some(r => r.key === k))) { d.e.remove(); drawn.delete(k); }
        wordsSoon();
    }

    function wordsOf(p, isNow, ctx) {
        if (!isNow) return words.get(p.key) || '';
        const m = [...(ctx.chat || [])].reverse().find(x => x && !x.is_system && x.mes);
        return m ? C.lastWords(m.mes, { user: ctx.name1, char: m.name || p.name }) : '';
    }
    // What is typed and not sent there (page/drafts.js)
    const draft = (key, file) => kit.parts.plus?.draft?.(key, file) || '', waiting = (p, isNow) => (isNow ? '' : C.lastWords(kit.parts.plus?.draft?.(p.key) || '', {}));
    function signature(r, { key, now, loc, cur, ctx }) {
        if (r.kind === 'person') { const p = r.person; return [p.name, p.avatar, edited.get(p.id) || '', p.pinned, p.key === key, folded, opening === p.key, wordsOf(p, p.key === key, ctx), waiting(p, p.key === key), C.agoLabel(p.ts, now, loc)].join('\n'); }
        if (r.kind === 'chat') return naming?.file === r.chat.file ? 'naming' : [r.chat.label, r.chat.pinned, r.chat.file === cur, draft(key, r.chat.file) ? 'draft' : '', C.agoLabel(r.chat.ts, now, loc)].join('\n');
        return `${r.kind} ${r.count || ''} ${r.on || ''} ${r.item?.label || ''}`;
    }
    const picture = file => `/thumbnail?type=avatar&file=${encodeURIComponent(file)}${edited.has(file) ? `&t=${edited.get(file)}` : ''}`;
    // Small copies of the pictures: with SillyTavern's thumbnails off (many like sharp avatars) each is the
    // whole card, and 15 of them took 0.2 s to unpack at every opening, for 40 pixels. Kept until the page goes.
    const SMALL = 96, small = new Map(), queue = []; let unpacking = 0;
    function smallOf(src) {
        const had = small.get(src);
        if (had) { small.delete(src); small.set(src, had); return had; }
        const job = new Promise((yes, no) => { queue.push(() => copyOf(src).then(yes, no)); }).then(url => { if (small.get(src) === job) small.set(src, url); return url; });
        small.set(src, job); unpack();
        for (const [k, v] of small) { if (small.size <= 600) break; small.delete(k); if (typeof v === 'string' && v.startsWith('blob:')) URL.revokeObjectURL(v); }
        return job;
    }
    function unpack() { while (unpacking < 3 && queue.length) { unpacking++; queue.shift()().catch(() => {}).finally(() => { unpacking--; unpack(); }); } }
    async function copyOf(src) {
        const r = await fetch(src);
        if (!r.ok) throw new Error(String(r.status));
        const blob = await r.blob();
        if (blob.size < 60000) return src; // (a thumbnail already)
        const bmp = await createImageBitmap(blob, { resizeWidth: SMALL * Math.min(2, Math.ceil(devicePixelRatio || 1)), resizeQuality: 'high' }), c = new OffscreenCanvas(bmp.width, bmp.height);
        c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
        return URL.createObjectURL(await c.convertToBlob({ type: 'image/webp', quality: 0.9 }));
    }
    function face(p, ctx) {
        const box = el('span', 'face');
        let files = [];
        if (p.kind === 'char') files = p.avatar && p.avatar !== 'none' ? [picture(p.avatar)] : [];
        else if (p.avatar && !/^img\//.test(p.avatar)) files = [p.avatar];
        else files = p.members.filter(m => ctx.characters?.some(c => c?.avatar === m)).slice(0, 2).map(picture);
        if (files.length > 1) box.classList.add('two');
        for (const src of files) {
            const img = el('img');
            img.alt = '';
            img.decoding = 'async';
            img.draggable = false;
            img.addEventListener('error', () => img.remove());
            const s = smallOf(src);
            if (typeof s === 'string') img.src = s; else s.then(url => { img.src = url; }, () => { img.src = src; }); // (what can't be copied is shown as it is)
            box.append(img);
        }
        if (!files.length) box.append(icon(p.kind === 'group' ? 'fa-solid fa-users' : 'fa-solid fa-user'));
        return box;
    }
    function fill(e, r, { key, now, loc, cur, ctx }) {
        e.replaceChildren();
        if (r.kind === 'person') {
            const p = r.person, isNow = p.key === key, b = button('open', 'people-open', '', ev => { if (ev.detail < 2) openPerson(p.key, true); });
            e.className = 'row person' + (isNow ? ' now' : '') + (opening === p.key ? ' waiting' : '');
            if (isNow) { b.setAttribute('aria-current', 'true'); b.setAttribute('aria-expanded', String(!folded)); }
            const text = el('span', 'text'), when = el('span', 'when');
            if (p.pinned) when.append(icon('fa-solid fa-thumbtack'));
            when.append(C.agoLabel(p.ts, now, loc));
            text.append(el('span', 'name', p.name), when);
            const unsent = waiting(p, isNow), said = unsent || wordsOf(p, isNow, ctx);
            if (said) { const w = el('span', 'words'); if (unsent) w.append(el('span', 'draft', Tx('Draft')), ' '); w.append(said); text.append(w); }
            b.append(face(p, ctx), text);
            const pen = button('act', 'people-edit', Tx('Edit {name}', { name: p.name }), () => editPerson(p.key));
            pen.append(icon('fa-solid fa-pencil'));
            e.append(b, pen);
        } else if (r.kind === 'chat') {
            const c = r.chat, isNow = c.file === cur;
            e.className = 'row chat' + (isNow ? ' now' : '');
            if (naming?.file === c.file) { e.append(nameBox(c)); return; }
            const b = button('open', 'people-chat', '', () => openChat(c.file)), text = el('span', 'text');
            b.title = Tx('{file}\nDouble-click to rename', { file: c.file });
            if (isNow) b.setAttribute('aria-current', 'true');
            text.append(el('span', 'name', c.label));
            if (draft(key, c.file)) text.append(el('span', 'draft', Tx('Draft')));
            b.append(text);
            b.addEventListener('keydown', ev => { if (ev.key === 'F2') { ev.preventDefault(); startNaming(c); } });
            const pen = button('act', 'people-rename', Tx('Rename'), () => startNaming(c)), pin = button('act' + (c.pinned ? ' set' : ''), 'people-pin', c.pinned ? Tx('Unpin') : Tx('Keep on top'), () => togglePin(c));
            pen.append(icon('fa-solid fa-pencil'));
            pin.append(icon('fa-solid fa-thumbtack'));
            pin.setAttribute('aria-pressed', String(!!c.pinned));
            const cut = button('act', 'people-delete', Tx('Delete (can be undone)'), () => { at = Number(e.dataset.at) || 0; deleteChat(c); });
            cut.append(icon('fa-solid fa-trash-can'));
            e.append(b, pen, cut, pin);
        } else if (r.kind === 'more') {
            e.className = 'row more';
            const b = button('open', 'people-more', '', () => { all = true; rebuild(); });
            b.append(el('span', 'name', Tx('{count} more', { count: r.count })));
            e.append(b);
        } else if (r.kind === 'gone') {
            e.className = 'row gone';
            const b = button('open', 'people-gone', '', () => { showGone = !showGone; rebuild(); });
            b.title = Tx('The app keeps them for 30 days');
            b.setAttribute('aria-expanded', String(!!r.on));
            b.append(el('span', 'name', Tx('Deleted lately ({count})', { count: r.count })));
            e.append(b);
        } else if (r.kind === 'back') {
            e.className = 'row back';
            const g = r.item, t = el('span', 'open'), b = button('put', 'people-put-back', '', () => putBack(key, g));
            t.append(el('span', 'name', g.label || g.file));
            t.title = g.file;
            b.append(Tx('Put back'));
            b.setAttribute('aria-label', Tx('Put back {g}', { g: g.label || g.file }));
            e.append(t, b);
        } else {
            e.className = 'row new';
            const b = button('open', 'people-new-chat', '', newChat), m = button('act', 'people-manage', Tx('Search, export or delete chats'), () => $('#option_select_chat')?.click());
            b.append(el('span', 'name', Tx('New chat')));
            m.append(icon('fa-solid fa-folder-open'));
            e.append(b, m);
        }
    }

    // ---- doing something ----
    const say = text => { try { window.toastr?.info?.(text); } catch { /* no message then */ } };
    const writing = () => document.body.dataset.generating === 'true';
    const STOP = Tx('An answer is being written. Stop it first.');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // One after the other (before 1.20 SillyTavern mixes two up), and not while it saves a chat: it
    // refuses then. (Its isChatLoading is no help: closing a chat leaves it on.)
    function inTurn(run) {
        const before = busy;
        busy = (async () => {
            await Promise.race([before, wait(15000)]);
            const S = await st();
            for (let i = 0; i < 160 && S.isChatSaving; i++) await wait(50);
            return on ? await run(S) : false;
        })().catch(() => false);
        return busy;
    }
    const menuNow = () => $(PANEL)?.dataset.menuType || '';
    const peeking = () => !!getCtx()?.groupId && menuNow() === 'character_edit';      // a member's card, in a group
    function openPerson(key, fold = false) {
        const p = find(key), ctx = getCtx();
        if (!p || !ctx) return Promise.resolve(false);
        if (currentKey(ctx) === key && !opening) { folded = fold && !folded; all = false; rebuild(); return Promise.resolve(true); }
        if (writing()) { say(STOP); return Promise.resolve(false); }
        const mine = ++ticket;
        opening = key; folded = false; all = false; naming = null;
        draw();
        return inTurn(async S => {
            try {
                if (mine !== ticket || writing()) return false;
                if (currentKey() === key) return true;
                if (p.kind === 'group') {
                    await (await import('/scripts/group-chats.js')).openGroupById(p.id);
                    if (currentKey() === key) S.setActiveGroup?.(p.id);
                } else {
                    const i = getCtx().characters.findIndex(c => c?.avatar === p.id);
                    if (i < 0) return false;
                    await S.selectCharacterById(i);
                    if (currentKey() === key) S.setActiveCharacter?.(p.id);
                }
                S.saveSettingsDebounced?.();
                return currentKey() === key;
            } finally { if (mine === ticket) opening = ''; rebuildSoon(0); }
        });
    }
    async function openChat(file) {
        const ctx = getCtx();
        // (the rows of the one before stand here until the next one is open)
        // (still being opened themselves: this comes after it)
        if (!ctx || naming || (opening && opening !== owner) || owner !== currentKey(ctx) || (switching || currentChat(ctx)) === file) return;
        if (writing()) { say(STOP); return; }
        const key = owner;
        switching = file;
        await inTurn(async () => {
            const c = getCtx();
            if (switching !== file || currentKey(c) !== key || currentChat(c) === file || writing()) return;
            await (c.groupId ? c.openGroupChat?.(c.groupId, file) : c.openCharacterChat?.(file));
        });
        if (switching !== file) return;      // (another one was clicked since)
        switching = '';
        rebuildSoon(0);
    }
    async function newChat(e) {
        const key = currentKey();
        if (!key || e?.detail > 1 || making || (opening && opening !== key) || owner !== key) return;
        if (writing()) { say(STOP); return; }
        making = true;
        await inTurn(S => currentKey() === key && !writing() && S.doNewChat({ deleteCurrentChat: false }));
        making = false;
        rebuildSoon(0);
    }
    async function editPerson(key) {
        if (currentKey() !== key && !await openPerson(key)) return;
        show('card');
    }
    function togglePin(c) {
        const ctx = getCtx(), p = find(currentKey(ctx));
        if (!p) return;
        if (p.key !== owner) return;
        const next = { ...pinsOf(ctx) }, k = pinKey(p, c.file);
        if (k in next) delete next[k]; else next[k] = { file_name: `${c.file}.jsonl`, ...(p.kind === 'group' ? { group: p.id } : { avatar: p.id }) };
        writePins(next);
        rebuild();
    }
    function startNaming(c) {
        if (opening || owner !== currentKey()) return;
        if (writing()) { say(STOP); return; }
        naming = { file: c.file, key: currentKey() };
        draw();
        const i = root.querySelector('.chat input');
        i?.focus(); i?.select();
    }
    function nameBox(c) {
        const ctx = getCtx(), p = find(currentKey(ctx)), i = el('input'), own = window.__stDesktopChatScreen?.chatTitle(c.file, p?.name) || '';
        i.type = 'text';
        i.value = own;
        i.placeholder = c.label;
        i.setAttribute('aria-label', Tx('Name of the chat'));
        i.setAttribute('data-guide', 'people-rename');
        i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); endNaming(i.value); } });
        // A click elsewhere keeps the name. But SillyTavern also takes the cursor into its text
        // box a moment after a chat was opened: then it comes back here.
        const since = performance.now();
        i.addEventListener('blur', () => {
            if (!document.hasFocus()) return;      // (another window: the cursor comes back)
            if (performance.now() - since > 3000 || pressed > since) endNaming(i.value);
            else setTimeout(() => { if (i.isConnected && naming) i.focus(); }, 0);
        });
        naming.own = own;
        return i;
    }
    async function endNaming(value) {
        const n = naming;
        if (!n) return;
        naming = null;
        const name = String(value ?? '').trim().replace(/\.jsonl$/i, '').trim(), ctx = getCtx(), p = find(currentKey(ctx));
        rebuild();
        if (!name || name === n.own || !p) return;
        await rename(p, n.file, name);
    }
    async function rename(p, file, name) {
        await inTurn(async S => {
            // (somebody else is open by now: this chat isn't theirs)
            if (currentKey() !== p.key) return;
            if (writing()) { say(STOP); return; }
            await S.renameGroupOrCharacterChat({ characterId: p.kind === 'group' ? undefined : getCtx().characterId, groupId: p.kind === 'group' ? p.id : undefined, oldFileName: file, newFileName: name, loader: false });
        });
        kit.parts.plus?.forgetChats?.();
        rebuildSoon(0);
    }

    // SillyTavern empties the page for it, but leaves whoever is open there: closed first, or the
    // next message would be saved over their chat.
    async function temporary() {
        if (writing()) { say(STOP); return; }
        ticket++;
        const done = await inTurn(async S => {
            if (writing() || (currentKey() && !await S.closeCurrentChat()) || currentKey()) return false;
            await S.newAssistantChat({ temporary: true });
            return true;
        });
        opening = '';
        rebuildSoon(0);
        if (done) $('#send_textarea')?.focus();
    }

    // ---- the two menus ----
    const nameOf = e => (e.getAttribute('title') || e.textContent || e.getAttribute('aria-label') || '').trim().split('\n')[0];
    const iconOf = e => [...(e.matches('[class*="fa-"]') ? e : e.querySelector('[class*="fa-"]') || e).classList].filter(c => /^fa-/.test(c) && !/^fa-(fw|lg|sm|xl)$/.test(c)).join(' ');
    function openAdd(e) {
        const click = (sel, then) => () => { $(sel)?.click(); then?.(); };
        const has = (sel, label, ic, run) => ($(sel) ? [{ id: sel.slice(1), label, icon: ic, run: run || click(sel) }] : []);
        const extra = [...document.querySelectorAll('#rm_buttons_container > *')].filter(b => b.style.display !== 'none' && nameOf(b)).map(b => ({ id: b.id, label: nameOf(b), icon: iconOf(b), run: () => b.click() }));
        kit.chatscreen?.popup?.({
            label: Tx('New'), guide: 'people-add-item', anchor: ui.add, byKey: e.detail === 0,
            groups: [
                { name: '', rows: [
                    ...has('#rm_button_create', Tx('New character'), 'fa-solid fa-user-plus'),
                    ...has('#character_import_button', Tx('From a file'), 'fa-solid fa-file-import'),
                    ...has('#external_import_button', Tx('From a link'), 'fa-solid fa-cloud-arrow-down'),
                    ...has('#rm_button_group_chats', Tx('New group'), 'fa-solid fa-users'),
                    { id: 'temporary', label: Tx('Temporary chat'), icon: 'fa-solid fa-comment-dots', run: temporary },
                ] },
                { name: '', rows: extra },
            ].filter(g => g.rows.length),
        });
    }
    function openFilter(e) {
        const ctx = getCtx();
        if (!ctx) return;
        rebuild();      // (tags may have changed since)
        const tags = ctx.tags || [], folders = !!ctx.powerUserSettings?.bogus_folders, list = C.tagChoices(people, { tags, folders });
        const pick = id => () => { only = only === id ? '' : id; ui.scroll.scrollTop = 0; rebuild(); };
        const row = (id, label, ic) => ({ id, label, icon: only === id ? 'fa-solid fa-check' : ic, run: pick(id) });
        const groups = [
            { name: '', rows: [...(people.some(p => p.fav) ? [row('fav', Tx('Favorites'), 'fa-solid fa-star')] : []), ...(people.some(p => p.kind === 'group') ? [row('groups', Tx('Groups'), 'fa-solid fa-users')] : [])] },
            { name: Tx('Folders'), rows: list.filter(t => t.folder).map(t => row(t.id, t.name, 'fa-solid fa-folder')) },
            { name: Tx('Tags'), rows: list.filter(t => !t.folder).map(t => row(t.id, t.name, 'fa-solid fa-tag')) },
        ].filter(g => g.rows.length);
        kit.chatscreen?.popup?.({ label: Tx('Show only'), guide: 'people-filter-item', anchor: ui.filter, byKey: e.detail === 0, groups });
    }

    // ---- the three views of the panel ----
    function setMode(next) {
        const want = next === 'list' ? 'list' : 'own';
        mode = want;
        try { localStorage.setItem(MODE_KEY, mode); } catch { /* storage off */ }
        if (on && panelOpen()) show(mode);
        api.modeChanged?.(mode, view);
        return mode;
    }
    function setView(next) {
        const p = $(PANEL);
        if (!p || !on) return;
        view = next;
        if (p.getAttribute(VIEW) !== next) p.setAttribute(VIEW, next);
        ui.list.hidden = next !== 'list' && host.parentElement !== start;
        ui.back.hidden = next !== 'card' || host.parentElement === start;
        ui.back.querySelector('span').textContent = p.dataset.menuType === 'create' ? Tx('New character') : p.dataset.menuType === 'group_create' ? Tx('New group') : cardName();
        api.wide?.(next === 'card');
        if (next === 'list') rebuild();
        api.modeChanged?.(mode, view);
    }
    const cardName = () => { const c = getCtx(); return c?.groupId && !peeking() ? c.groups?.find(g => String(g.id) === String(c.groupId))?.name || '' : c?.characters?.[c?.characterId]?.name || ''; };
    // SillyTavern's own list: with its thumbnails off each picture is the whole card, and the page stood still until
    // all 50 were unpacked (240 to 630 ms). Now the list is there at once and the pictures come after it.
    function picturesLater() { for (const i of document.querySelectorAll('#rm_print_characters_block img')) if (i.decoding !== 'async') i.decoding = 'async'; }
    function show(next, opts = {}) {
        if (!on) return false;
        if (next === 'card' && !currentKey() && !/create/.test($(PANEL)?.dataset.menuType || '')) next = 'list';
        if (!wasOpen) asked = next; // (onPanel hears of the opening later: it keeps what was asked for)
        api.openPanel?.('characters');
        toPanel();
        const right = getCtx()?.groupId && !(opts.peek && peeking()) ? 'group_edit' : 'character_edit';
        if (next === 'card' && menuNow() !== right && currentKey()) $('#rm_button_selected_ch')?.click();
        // (out of "New character": SillyTavern has to leave it too, or "New chat" does nothing)
        if (next === 'list' && /create/.test(menuNow())) $('#rm_button_characters')?.click();
        if (next === 'own' && $(PANEL)?.dataset.menuType !== 'characters') $('#rm_button_characters')?.click();
        if (next === 'list') { query = ''; only = ''; ui.input.value = ''; folded = false; all = seek = !!opts.all; at = 0; }
        if (next === 'own') picturesLater();
        setView(next);
        if (next === 'list' && !opts.all) ui.scroll.scrollTop = 0;
        return true;
    }
    function goBack() {
        if (view === 'card' && peeking()) { show('card'); return; }
        show(mode);
        if (mode === 'list') ui.input.focus({ preventScroll: true });
    }
    // Something in SillyTavern's own panel is to be seen (search, ask mode).
    function reveal(target) {
        if (!on || !target?.closest?.(PANEL)) return false;
        if (target.closest('#rm_ch_create_block, #rm_group_chats_block, #rm_PinAndTabs')) return show('card', { peek: true });
        return show('own');
    }
    function onPanel() {
        const p = $(PANEL), menu = p?.dataset.menuType || '', isOpen = panelOpen();
        if (!on || !p) return;
        if (menu !== lastMenu) {
            lastMenu = menu;
            if (/create/.test(menu)) setView('card');
            else if (view === 'card' && menu === 'characters') { setView(mode); if (mode === 'own') picturesLater(); }
            else if (view === 'card') setView('card');      // (its name)
        }
        if (isOpen === wasOpen) return;
        wasOpen = isOpen;
        if (isOpen) {
            toPanel();
            const target = view === 'card' ? 'card' : asked || mode;
            asked = '';
            setView(target);
            if (target === 'own') picturesLater();
            loadSoon();
        } else {
            asked = '';
            if (view !== mode && !/create/.test(menu)) setView(mode);
            toStart();
        }
    }
    function loadSoon() {
        loadNewest();
        const p = find(currentKey());
        if (p && (!chats.has(p.key) || stale.delete(p.key))) loadChats(p).then(() => rebuildSoon(0), () => {});
    }

    // ---- the start page ----
    function toPanel() {
        const p = $(PANEL);
        if (p && host.parentElement !== p) { p.prepend(host); drawn.clear(); ui.space.replaceChildren(); start?.setAttribute('hidden', ''); setView(view); }
    }
    function toStart() {
        const welcome = $('#chat .welcomePanel');
        if (!on || !welcome || panelOpen()) return;
        if (!start?.isConnected) {
            start = el('div');
            start.setAttribute('data-stdesk-start', '');
            welcome.after(start);
            welcome.setAttribute('data-stdesk-away', '');
            // (a character chosen as assistant keeps its greeting; the default one's hints go)
            const here = start;
            import('/scripts/welcome-screen.js').then(m => here.toggleAttribute('data-assistant', !!getCtx()?.characters?.some(c => c?.avatar === m.getPermanentAssistantAvatar?.())), () => {});
        }
        start.removeAttribute('hidden');
        if (host.parentElement === start) return;
        start.append(host);
        drawn.clear(); ui.space.replaceChildren();
        query = ''; only = ''; ui.input.value = ''; at = 0;
        setView('list');
        loadSoon();
    }
    // SillyTavern makes its welcome page in several steps. A chat opened meanwhile (where one stopped, or a quick
    // click) got the page into it, and our list with it.
    function dropLateWelcome() {
        const w = $('#chat .welcomePanel'), c = w && getCtx();
        if (!c || !currentKey(c) || !c.getCurrentChatId?.() || !c.chat?.length || !$('#chat > .mes')) return;
        w.remove(); start?.remove();
    }
    function onChatChildren() {
        if (!on) return;
        dropLateWelcome();
        if (start && !start.isConnected) { start = null; if (!host.isConnected) { $(PANEL)?.prepend(host); setView(view); } }
        if ($('#chat .welcomePanel:not([data-stdesk-away])')) toStart();
    }

    // ---- where you stopped ----
    async function resume() {
        const ctx = getCtx();
        if (resumed || !ctx) return;
        resumed = true;
        let last = '', tried = '';
        try { last = localStorage.getItem(LAST_KEY) || ''; tried = localStorage.getItem(TRY_KEY) || ''; localStorage.removeItem(TRY_KEY); } catch { return; }
        // (what broke the page last time isn't tried again)
        if (last && tried === last) try { localStorage.removeItem(LAST_KEY); } catch { /* storage off */ }
        // (switched on later, nothing opens by itself)
        if (!api.resume || performance.now() > 120000 || !last || tried === last || currentKey(ctx) || ctx.powerUserSettings?.auto_load_chat) return;
        people = C.peopleOf(ctx.characters, ctx.groups);
        if (!find(last)) return;
        try { localStorage.setItem(TRY_KEY, last); } catch { return; }
        const ok = await openPerson(last);
        // (what can't be opened isn't tried at every start)
        if (!ok) try { localStorage.removeItem(LAST_KEY); } catch { /* storage off */ }
        try { localStorage.removeItem(TRY_KEY); } catch { /* storage off */ }
    }

    // ---- SillyTavern's events ----
    function hear() {
        const ctx = getCtx(), src = ctx?.eventSource, T = ctx?.eventTypes || ctx?.event_types;
        if (hearing || !src || !T) return;
        hearing = true;
        const add = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
        // (the words of the open chat come from the page: kept for when one goes elsewhere)
        const remember = () => { const c = getCtx(), k = currentKey(c); if (k && c?.chat?.length) words.set(k, wordsOf({ key: k, name: c.name2 }, true, c)); };
        const touch = () => { const k = currentKey(); if (k) { touched.set(k, Date.now()); remember(); rebuildSoon(250); } };
        add(T.MESSAGE_SENT, touch);
        // (a chat with only its greeting says this each time it is opened)
        add(T.MESSAGE_RECEIVED, (id, type) => { if (type !== 'first_message') touch(); });
        add(T.CHAT_CREATED, touch);
        add(T.GROUP_CHAT_CREATED, touch);
        for (const t of [T.CHAT_CREATED, T.GROUP_CHAT_CREATED, T.CHAT_DELETED, T.GROUP_CHAT_DELETED]) add(t, () => { stale.add(currentKey()); reload(); }); // (the old list stays until the new one is there: emptied, it would drop the cursor)
        // SillyTavern writes its own copy of the pins, from its start, when it hears this; it may hear it after us.
        add(T.CHAT_RENAMED, e => { const k = e?.groupId ? C.personKey('group', e.groupId) : e?.avatarId ? C.personKey('char', e.avatarId) : currentKey(); const from = bare(e?.oldFileName), to = bare(e?.newFileName); keepVisits(C.renamedIn(visitsNow(), { key: k, from, to })); renames = C.remembered(renamesNow(), k, from, to); try { localStorage.setItem(NAMES_KEY, JSON.stringify(renames)); } catch { /* storage off */ } });
        add(T.CHARACTER_RENAMED, (from, to) => keepVisits(C.renamedIn(visitsNow(), { person: C.personKey('char', from), key: C.personKey('char', to) })));
        add(T.CHAT_RENAMED, e => { setTimeout(() => { if (on) renamed(e); }, 0); });
        const renamed = async e => {
            const key = e?.groupId ? C.personKey('group', e.groupId) : e?.avatarId ? C.personKey('char', e.avatarId) : currentKey(), p = find(key);
            if (p) try { await loadChats(p); } catch { /* read again later */ }
            if (on && pins) writePins(pins);
            reload();
        };
        add(T.CHAT_CHANGED, () => {
            const k = currentKey();
            keepVisits(C.visited(visitsNow(), k, currentChat(getCtx())));
            if (resumed) try { localStorage.setItem(LAST_KEY, k); } catch { /* storage off */ }
            // (a double-click opens the chat first, then names it)
            if (naming && naming.key !== k) naming = null;
            if (showGone && owner !== k) showGone = false;
            if (view === 'card') setView('card');
            // (the chat one left has more messages than when its list was read)
            stale = new Set(chats.keys());
            remember();
            reload();
        });
        for (const t of [T.MESSAGE_EDITED, T.MESSAGE_DELETED, T.MESSAGE_SWIPED]) add(t, () => { remember(); rebuildSoon(120); });
        for (const t of [T.CHARACTER_DELETED, T.CHARACTER_DUPLICATED, T.CHARACTER_PAGE_LOADED, T.CHARACTER_RENAMED, T.GROUP_UPDATED]) add(t, () => rebuildSoon(120));
        // (what was deleted of somebody goes along to the new name)
        add(T.CHARACTER_RENAMED, (from, to) => { bin('renamed', { from, to }).then(() => { gone.delete(C.personKey('char', from)); reload(); }); });
        add(T.CHARACTER_PAGE_LOADED, () => { if (view === 'own') picturesLater(); });
        add(T.CHARACTER_EDITED, e => { const f = e?.detail?.character?.avatar; if (f) edited.set(f, Date.now()); rebuildSoon(120); });
        add(T.APP_READY, () => { resume(); });
        reload();
    }
    const renamesNow = () => { if (!renames) { try { renames = JSON.parse(localStorage.getItem(NAMES_KEY) || '{}') || {}; } catch { renames = {}; } } return renames; };
    const nameNow = (key, file) => (file ? C.nameNow(renamesNow(), key, file) : '');
    // Where one was, for the way back
    const visitsNow = () => { if (!visits) { try { visits = C.cleanVisits(JSON.parse(localStorage.getItem(BEFORE_KEY) || '[]')); } catch { visits = []; } } return visits; };
    function keepVisits(next) { if (next === visits) return; visits = next; try { localStorage.setItem(BEFORE_KEY, JSON.stringify(next)); } catch { /* storage off */ } }
    function reload() {
        window.dispatchEvent(new Event('stdesk:chats'));
        rebuildSoon(0);
        if (!visible()) return;
        const ctx = getCtx();
        people = people.length ? people : C.peopleOf(ctx?.characters, ctx?.groups);
        loadSoon();
    }

    function onKeys(e) {
        const row = e.target?.closest?.('.row');
        if (e.target === ui.input) {
            if (e.key === 'ArrowDown') { e.preventDefault(); goTo(0); } else if (e.key === 'Enter' && query) { const r = rows.find(x => x.kind === 'person'); if (r) { e.preventDefault(); openPerson(r.key); } }
            return;
        }
        const what = LK?.listKey(e) || '';
        if (!row || !what || e.target.matches('input')) return;
        const i = Number(row.dataset.at), now = performance.now();
        if (LK.moves(what)) { e.preventDefault(); if (what === 'up' && i === 0) ui.input.focus(); else goTo(LK.jump(what, i, rows.length, Math.max(1, Math.floor(ui.scroll.clientHeight / 56)))); return; }
        if (what === 'letter' || (e.key === ' ' && typer.busy(now))) { e.preventDefault(); goTo(typer.type(e.key, rows.map(r => r.person?.name || r.chat?.label || ''), i, now)); return; }
        if (what === 'delete' && rows[i]?.kind === 'chat') { e.preventDefault(); at = i; deleteChat(rows[i].chat); }
    }
    // The app copies the chat first, SillyTavern deletes it (and opens the next one when it was open), and "Undo" puts it back. Only
    // where no copy can be made (SillyTavern on another PC) it asks before.
    const plain = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const pathOf = (key, file) => (key.startsWith('group:') ? `group chats/${file}.jsonl` : `chats/${key.slice(5).replace('.png', '')}/${file}.jsonl`);
    const userNow = async () => { try { return (await import('/scripts/user.js')).currentUser?.handle || 'default-user'; } catch { return 'default-user'; } };
    async function deleteChat(c) {
        const key = currentKey(), ctx = getCtx();
        if (!key || owner !== key || opening || switching || naming || removing) return;
        if (writing()) { say(STOP); return; }
        removing = true; const i = at, wasOpen = currentChat(ctx) === c.file, alone = !(chats.get(key) || []).some(x => x.file !== c.file);
        let kept = null, went = false, blank = '', stayed = false;
        try {
            await inTurn(async () => {
                if (currentKey() !== key || writing()) return;
                // (what was changed last may not be in the file yet)
                if (wasOpen && currentChat(getCtx()) === c.file) await getCtx().saveChat?.();
                kept = await bin('keep', { chatRel: pathOf(key, c.file), person: key, file: c.file, label: c.label, userHandle: await userNow() });
            });
            if (!kept?.id && !await ctx.Popup.show.confirm(Tx('Delete this chat?'), Tx("“{plain}” can't be brought back.", { plain: plain(c.label) }), { okButton: Tx('Delete'), cancelButton: Tx('Keep it') })) return;
            await inTurn(async () => {
                if (currentKey() !== key) return;
                if (writing()) { say(STOP); return; }
                const now = getCtx();
                went = true;
                if (now.groupId) { const G = await import('/scripts/group-chats.js'); await G.deleteGroupChat(now.groupId, c.file, { jumpToNewChat: currentChat(now) === c.file }); await G.editGroup(now.groupId, true, false); }
                else if (currentChat(now) !== c.file) await (await st()).deleteCharacterChatByName(now.characterId, c.file);
                else { const x = el('div', 'PastChat_cross'); x.hidden = true; x.setAttribute('file_name', c.file); document.body.append(x); try { window.jQuery(x).trigger('click', { fromSlashCommand: true }); await deletedNow(c.file); } finally { x.remove(); } }
                // (the only one: SillyTavern has begun an empty one in its place)
                if (alone && wasOpen && currentKey() === key) blank = currentChat(getCtx());
                if (kept?.id) stayed = (await bin('done', { id: kept.id })).gone === false;
            });
            if (stayed) { say(Tx('SillyTavern did not delete this chat.')); reload(); return; }
            if (!went) return;
            stale.add(key); reload();
            for (let n = 0; n < 40 && visible() && rows.some(r => r.chat?.file === c.file); n++) await wait(75); // (until the list is without it)
            // (somebody may have put it back from the list meanwhile)
            if (kept?.id && !returned.has(kept.id)) kit.chatscreen?.sayUndo?.(Tx('Chat deleted.'), () => putBack(key, { id: kept.id, file: c.file }, { open: wasOpen, blank }));
        } finally { removing = false; if (visible() && [document.body, host].includes(document.activeElement)) goTo(Math.min(i, rows.length - 1)); }
    }
    // open: it was the open one, and is again; blank: the empty chat SillyTavern began meanwhile, which goes if nobody wrote in it
    let putting = false;
    const returned = new Set();      // copies put back already
    async function putBack(key, item, { open = false, blank = '' } = {}) {
        if (putting) return;
        putting = true;
        kit.chatscreen?.noUndo?.();
        try {
            const r = await bin('back', { id: item.id });
            if (r.ok) returned.add(item.id);
            if (!r.ok) { say(r.error || Tx('It could not be put back.')); return; }
            await inTurn(async S => {
                const ctx = getCtx(), G = key.startsWith('group:') ? await import('/scripts/group-chats.js') : null, g = G && ctx.groups.find(x => String(x.id) === key.slice(6));
                if (g && !g.chats.includes(item.file)) { g.chats.push(item.file); await G.editGroup(g.id, true, false); }
                if (!open || currentKey() !== key || writing()) return;
                const empty = blank && currentChat(getCtx()) === blank && blank !== item.file && !getCtx().chat.some(m => m?.is_user) && getCtx().chat.length < 2 && !$('#send_textarea')?.value.trim();
                await (g ? getCtx().openGroupChat?.(g.id, item.file) : getCtx().openCharacterChat?.(item.file));
                if (empty && currentKey() === key && currentChat(getCtx()) === item.file) { if (g) { await G.deleteGroupChat(g.id, blank, { jumpToNewChat: false }); await G.editGroup(g.id, true, false); } else await S.deleteCharacterChatByName(getCtx().characterId, blank); }
            });
            stale.add(key); reload();
        } finally { putting = false; }
    }
    // (that click tells nobody when it is done)
    const deletedNow = file => new Promise(done => { const es = getCtx().eventSource, t = getCtx().eventTypes.CHAT_DELETED, end = f => { if (f !== undefined && f !== file) return; clearTimeout(limit); es.removeListener(t, end); done(); }, limit = setTimeout(end, 15000); es.on(t, end); });
    function goTo(i) {
        const r = rows[i], box = ui.scroll;
        if (!r) return;
        at = i;
        if (r.top < box.scrollTop) box.scrollTop = r.top; else if (r.top + r.height > box.scrollTop + box.clientHeight) box.scrollTop = r.top + r.height - box.clientHeight;
        draw();
        drawn.get(r.key)?.e.querySelector('.open')?.focus({ preventScroll: true });
    }
    // Escape: the name being typed, the search, the filter; then the card goes back to the list.
    function escape() {
        if (!on || !host?.isConnected) return false;
        const inside = document.activeElement === host;
        if (naming && inside) { naming = null; rebuild(); return true; }
        if (!inside || !visible()) return false;
        if (query) { query = ''; ui.input.value = ''; rebuild(); return true; }
        if (only) { only = ''; rebuild(); return true; }
        return false;
    }

    // ---- for the header (page/chatbar.js) ----
    const allNow = ctx => C.peopleOf(ctx?.characters, ctx?.groups, { touched, pins: pinsOf(ctx), tagMap: ctx?.tagMap || {} });
    // (its rows aren't on the screen: whoever is open is the one meant)
    function stand() { const ctx = getCtx(), key = currentKey(ctx); people = allNow(ctx); if (!visible()) owner = key; return key; }
    const bar = {
        // { key, file, person, chats } of what is open now, from what was read last
        now() {
            const ctx = getCtx(), key = stand(), p = find(key) || null, list = p ? chatsOf(p, ctx) : [], names = p ? C.chatLabels(list, p.name, new Date(), locale(ctx)) : [];
            list.forEach((c, i) => { c.label = names[i]; c.own = !!window.__stDesktopChatScreen?.chatTitle(c.file, p.name); c.when = C.agoLabel(c.ts, new Date(), locale(ctx)); c.draft = !!draft(key, c.file); });
            return { key, file: currentChat(ctx), person: p, chats: list };
        },
        async load() { const p = find(stand()); if (p) await loadChats(p, { family: true }); },
        // The others by last use. (who is in a closed folder stays out of sight, as in the list)
        others(query, max) {
            const ctx = getCtx(), key = stand(), tags = Array.isArray(ctx?.tags) ? ctx.tags : [];
            const l = C.findPeople(people, { query, tags, folders: !!ctx?.powerUserSettings?.bogus_folders }).filter(p => p.key !== key && (query || p.ts));
            return (query ? l : l.sort((a, b) => b.ts - a.ts)).slice(0, max).map(p => ({ key: p.key, name: p.name, group: p.kind === 'group', when: C.agoLabel(p.ts, new Date(), locale(ctx)) }));
        },
        nameNow: file => nameNow(currentKey(), file),
        open(file) { stand(); return openChat(file); },
        person(key) { stand(); return openPerson(key); },
        add() { stand(); return newChat(); },
        rename(file, name) { const p = find(stand()), n = String(name ?? '').trim().replace(/\.jsonl$/i, '').trim(); return p && n && n !== window.__stDesktopChatScreen?.chatTitle(file, p.name) ? rename(p, file, n) : Promise.resolve(); },
        remove(c) { stand(); return deleteChat(c); },
        // The chat before this one: { key, file, name }, or null
        before() {
            const ctx = getCtx(), key = currentKey(ctx), all = allNow(ctx), x = C.before(visitsNow(), key, currentChat(ctx)).find(v => all.some(p => p.key === v.key)), p = x && all.find(q => q.key === x.key);
            return x ? { ...x, name: x.key === key ? window.__stDesktopChatScreen?.chatTitle(x.file, p.name) || C.chatLabels([(chats.get(key) || []).find(c => c.file === x.file) || { file: x.file, ts: 0, count: 0 }], p.name, new Date(), locale(ctx))[0] : p.name } : null;
        },
        // Back to it. One that was deleted meanwhile is passed over. (SillyTavern would begin an empty chat with its name)
        async back() {
            if (writing()) { say(STOP); return null; }
            for (let x = bar.before(); x; x = bar.before()) {
                stand();
                const p = find(x.key), there = p && await loadChats(p).catch(() => null);
                if (!there) return null;
                if (!there.some(c => c.file === x.file)) { keepVisits(visitsNow().filter(v => !(v.key === x.key && v.file === x.file))); continue; }
                if (currentKey() !== x.key && !await bar.person(x.key)) return null;
                if (currentChat(getCtx()) !== x.file) await bar.open(x.file);
                return currentChat(getCtx()) === x.file ? x : null;
            }
            return null;
        },
        inTurn, writing, stop: () => say(STOP),
    };

    function build() {
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, 'people');
        host.setAttribute('data-stdesk-no-wheel', '1');
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
        const link = href => Object.assign(el('link'), { rel: 'stylesheet', href });
        const back = button('back', 'people-back', '', goBack), list = el('div', 'list'), tools = el('div', 'tools'), search = el('div', 'search'), input = el('input');
        back.append(icon('fa-solid fa-arrow-left'), el('span'));
        back.hidden = true;
        input.type = 'search';
        input.placeholder = Tx('Search');
        input.setAttribute('aria-label', Tx('Search characters'));
        input.setAttribute('data-guide', 'people-search');
        input.addEventListener('input', () => { query = input.value; at = 0; ui.scroll.scrollTop = 0; rebuild(); });
        search.append(icon('fa-solid fa-magnifying-glass'), input);
        const filter = button('tool', 'people-filter', Tx('Show only…'), openFilter), add = button('tool', 'people-add', Tx('New character, import'), openAdd);
        filter.append(icon('fa-solid fa-filter'));
        add.append(icon('fa-solid fa-plus'));
        tools.append(search, filter, add);
        const chosen = el('div', 'chosen'), clear = button('', 'people-filter', Tx('Show all again'), () => { only = ''; rebuild(); });
        clear.append(el('span'), icon('fa-solid fa-xmark'));
        chosen.append(clear);
        chosen.hidden = true;
        const scroll = el('div', 'scroll'), space = el('div', 'space'), none = el('div', 'none');
        space.setAttribute('role', 'list');
        space.setAttribute('aria-label', Tx('Characters and chats'));
        none.hidden = true;
        scroll.append(space, none);
        scroll.addEventListener('scroll', drawSoon, { passive: true });
        list.append(tools, chosen, scroll);
        list.addEventListener('keydown', onKeys);
        root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), Object.assign(el('style'), { textContent: CSS }), back, list);
        // (SillyTavern sees no text box in here: an arrow key would swipe, Enter would continue)
        host.addEventListener('keydown', e => { if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key !== 'Escape') e.stopPropagation(); });
        new ResizeObserver(() => { if (on) drawSoon(); }).observe(scroll);
        ui = { back, list, input, filter, add, chosen, scroll, space, none };
        const b = document.body.classList;
        host.style.setProperty('--face', b.contains('square-avatars') ? '4px' : b.contains('rounded-avatars') || b.contains('big-avatars') ? '10px' : '50%');
    }

    function refresh() {
        if (!on || !$(PANEL)) return;
        if (!host) {
            build();
            $(PANEL).prepend(host);
            wasOpen = panelOpen();
            lastMenu = $(PANEL).dataset.menuType || '';
            panelObs = new MutationObserver(onPanel);
            panelObs.observe($(PANEL), { attributes: true, attributeFilter: ['class', 'data-menu-type'] });
            mode = readMode();
            setView(mode);
            if (mode === 'own') picturesLater();
        }
        const chat = $('#chat');
        if (chat && !chatObs) { chatObs = new MutationObserver(onChatChildren); chatObs.observe(chat, { childList: true }); onChatChildren(); }
        hear();
    }

    kit.people = {
        enable(given) {
            api = given || {};
            if (on) { refresh(); return; }
            on = true;
            kit.esc?.register('people', 40, escape);
            // (SillyTavern's button for the open character, whoever clicks it)
            listen(document, 'click', e => { if (on && view !== 'card' && e.target?.closest?.('#rm_button_selected_ch')) setView('card'); });
            listen(document, 'click', e => { if (on && view === 'card' && e.target?.id === 'creators_note_desc_hidden') $('#spoiler_free_desc_button')?.click(); });
            listen(window, 'pointerdown', () => { pressed = performance.now(); }, true);
            listen(window, 'stdesk:drafts', () => rebuildSoon(60));
            refresh();
        },
        disable() {
            if (!on) return;
            setView('list');
            on = false;
            kit.esc?.unregister('people');
            for (const off of offs.splice(0)) off();
            hearing = false;
            panelObs?.disconnect(); chatObs?.disconnect(); panelObs = chatObs = null;
            for (const t of [soon, wordsTimer]) clearTimeout(t);
            if (raf) cancelAnimationFrame(raf);
            soon = raf = wordsTimer = 0;
            $(PANEL)?.removeAttribute(VIEW);
            for (const w of document.querySelectorAll('[data-stdesk-away]')) w.removeAttribute('data-stdesk-away');
            host?.remove(); start?.remove();
            host = root = ui = start = null;
            drawn = new Map(); rows = []; people = []; naming = null; pins = null; owner = switching = ''; seek = making = false; ticket++; opening = ''; query = only = ''; newestAt = 0;
            words = new Map(); chats = new Map(); asking = new Set(); gone = new Map(); showGone = false;
            view = 'list';
        },
        refresh, show, reveal, openPerson, bar,
        mode: () => mode,
        shown: () => (view === 'own' || view === 'list' ? view : mode), // (the header's "All characters and chats" shows the list without choosing it)
        setMode,
        state: () => ({ on, mode, view, query, only, people: people.length, rows: rows.length, drawn: drawn.size, where: host?.parentElement === start && start ? 'start' : 'panel' }),
    };
})();
