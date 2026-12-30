// page/lore.js — a lorebook as a list one can read (Batch 32), with the entry beside it and several at once (Batch 33). Goes into the
// page with page/plus.js, which calls kit.lore(). The rules are in shared/lore.js, what stands beside the list in page/loreentry.js,
// what is hidden of SillyTavern's in page/plus.css (#WorldInfo.stdesk-lore).
//
// All of it works on one object, SillyTavern's own, and is saved with SillyTavern's own function. "More for this entry" shows SillyTavern's
// form: it draws what its filter lets through, and that is this one entry. Our form isn't there then: no field exists twice.
// Three things stand in #wi-holder: the list, the entry, SillyTavern's form. In a narrow panel one at a time, in a wide one two columns
// (:host is display: contents, so they are the grid's own). An extension that takes over the panel hides #wi-holder, and all of it.
(() => {
    const kit = window.__stDesktopPageKit, L = window.__stDesktopLore;
    if (!kit || kit.lore || !kit.loreEntry || !L) return;

    const PANEL = '#WorldInfo', ON = 'stdesk-lore', VIEW = 'data-stdesk-lore', NATIVE_KEY = 'stdesk-lore.native', GUIDE = 'ui-plus-lore', WIDE = 'stdesk-lore-wide', TWO = 860; // (from this width on: two columns)
    // The sorting is SillyTavern's own list: value → name
    const SORTS = [['13', Tx('My order')], ['0', Tx('Priority')], ['1', Tx('Name')], ['4', Tx('Size')], ['8', Tx('Order in the prompt')]];
    // SillyTavern's own buttons; what else stands there is an extension's
    const THEIRS = new Set(['world_create_button', 'world_import_button', 'world_popup_export', 'world_popup_name_button', 'world_duplicate', 'world_popup_delete', 'world_popup_new', 'OpenAllWIEntries', 'CloseAllWIEntries', 'world_backfill_memos', 'world_apply_current_sorting', 'world_refresh']);
    const CSS = `
        :host { display: contents; --fg: var(--SmartThemeBodyColor, #e8ebf0); --hi: var(--SmartThemeQuoteColor, #e18a24); --line: var(--SmartThemeBorderColor, #444); --soft: color-mix(in srgb, var(--fg) 9%, transparent); --back: oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); } .pane { width: 100%; min-width: 0; color: var(--fg); font-size: var(--mainFontSize, 15px); line-height: 1.35; text-align: start; }
        :host([data-wide]) .all { grid-column: 1; grid-row: 2 / span 2; overflow-y: auto; padding-right: 12px; border-right: 1px solid var(--line); } :host([data-wide]) .side { grid-column: 2; grid-row: 2 / span 2; display: flex; flex-direction: column; overflow-y: auto; padding: 0 10px 0 16px; } :host([data-wide]) .side.head { grid-row: 2; overflow: visible; } :host([data-wide]) .side .form { flex: 1 0 auto; width: 100%; max-width: 900px; }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: inherit; }
        .top { position: sticky; top: 0; z-index: 2; padding: 4px 2px 8px; container-type: scroll-state; } .top:empty { padding: 0; }
        /* (solid only over a scrolled list: at rest it would be a box on the picture behind the panel) */
        .top::before { content: ''; position: absolute; z-index: -1; inset: -12px -6px 0; border-radius: 0 0 12px 12px; background: var(--back); box-shadow: 0 6px 14px rgba(0, 0, 0, 0.28); opacity: 0; pointer-events: none; } @container scroll-state(stuck: top) { .top::before { opacity: 1; } }
        .line { display: flex; align-items: center; gap: 8px; } .line + .line { margin-top: 8px; }
        .book { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 4px 12px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); } .book b { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; } .book::after { content: '▾'; opacity: 0.6; font-size: 0.8em; }
        .btn { flex: 0 0 auto; min-height: 38px; padding: 0 13px; border-radius: 9px; background: var(--soft); white-space: nowrap; } .btn:hover, .btn[aria-pressed="true"], .btn[aria-expanded="true"] { background: color-mix(in srgb, var(--fg) 17%, transparent); } .btn[aria-pressed="true"] { color: var(--hi); }
        .sq { width: 38px; padding: 0; text-align: center; }
        input[type="search"], textarea, select { min-width: 0; padding: 7px 11px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); color: inherit; font: inherit; } input[type="search"] { flex: 1 1 auto; width: 100%; height: 38px; } textarea { width: 100%; min-height: 62px; resize: vertical; }
        select { flex: 0 1 auto; height: 38px; max-width: 44%; padding: 6px 8px; } select option { background: var(--SmartThemeBlurTintColor, #171717); color: var(--fg); } input:focus, textarea:focus, select:focus { outline: none; border-color: var(--hi); }
        .use { display: block; margin: 5px 0 9px; padding: 1px 3px; font-size: 0.87em; opacity: 0.82; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 3px; } .use:hover { opacity: 1; }
        .chips { flex-wrap: wrap; gap: 6px; } .chip { padding: 3px 11px; border-radius: 14px; background: var(--soft); font-size: 0.87em; } .chip:hover { background: color-mix(in srgb, var(--fg) 17%, transparent); } .chip[aria-pressed="true"] { background: var(--hi); color: oklch(from var(--hi) clamp(0, (0.62 - l) * 1000, 1) 0 0); }
        .none, .hint { padding: 14px 6px; opacity: 0.82; } .hint { padding: 6px 3px 0; font-size: 0.87em; }
        .e { position: relative; display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto 30px; align-items: center; gap: 0 10px; min-height: 52px; padding: 5px 4px 5px 6px; border-radius: 9px; cursor: pointer; content-visibility: auto; contain-intrinsic-size: auto 52px; }
        .e { user-select: none; } .e:hover { background: var(--soft); } .e.sel { background: color-mix(in srgb, var(--hi) 24%, transparent); } .e:focus-visible { outline: 2px solid var(--hi); outline-offset: -2px; } .e.now { background: color-mix(in srgb, var(--hi) 13%, transparent); } .e.lit { animation: lit 1.6s ease-out; } @keyframes lit { from { background: color-mix(in srgb, var(--hi) 34%, transparent); } }
        .t { min-width: 0; } .t b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; overflow-wrap: anywhere; font-weight: 500; } .t b.keys { font-style: italic; font-weight: 400; } .t small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.84em; opacity: 0.82; }
        .off .t, .off .dot, .off .size { opacity: 0.5; } .size { font-size: 0.87em; opacity: 0.82; font-variant-numeric: tabular-nums; } .came .t small { opacity: 1; color: var(--hi); }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #41c07a; } .dot.always { background: #4a8df0; } .dot.meaning { background: #b27cf0; }
        .sw { appearance: none; position: relative; flex: 0 0 auto; width: 32px; height: 19px; margin: 0; border-radius: 10px; background: color-mix(in srgb, var(--fg) 22%, transparent); cursor: pointer; } .sw::after { content: ''; position: absolute; left: 3px; top: 3px; width: 13px; height: 13px; border-radius: 50%; background: var(--fg); transition: transform 120ms ease; } .sw:checked { background: var(--hi); } .sw:checked::after { transform: translateX(13px); background: #fff; }
        .dots { width: 30px; height: 30px; border-radius: 7px; text-align: center; opacity: 0.82; } .dots:hover, .dots[aria-expanded="true"] { opacity: 1; background: color-mix(in srgb, var(--fg) 14%, transparent); }
        .mine .e { padding-left: 20px; } .grip { position: absolute; left: 0; top: 0; bottom: 0; width: 18px; display: grid; place-items: center; opacity: 0; cursor: grab; touch-action: none; } .grip::before { content: '⠿'; } .e:hover .grip, .e:focus .grip { opacity: 0.55; } .e.drag { opacity: 0.45; } .e.before::before, .e.after::before { content: ''; position: absolute; left: 0; right: 0; height: 2px; background: var(--hi); } .e.before::before { top: -1px; } .e.after::before { bottom: -1px; }
        .b { grid-template-columns: minmax(0, 1fr) auto; } .b .ev { display: flex; align-items: center; gap: 8px; padding: 6px; font-size: 0.84em; cursor: pointer; } .b .ev span { opacity: 0.82; }
        .menu { position: fixed; z-index: 20; min-width: 210px; max-width: min(330px, calc(100vw - 16px)); max-height: calc(100dvh - 16px); overflow-y: auto; padding: 6px; border: 1px solid var(--line); border-radius: 11px; background: var(--back); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45); font-size: 0.95em; }
        .menu button { display: flex; gap: 9px; width: 100%; padding: 7px 10px; border-radius: 7px; } .menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--soft); outline: none; } .menu button:disabled { opacity: 0.45; cursor: default; } .menu button::before { content: attr(data-mark); flex: 0 0 1em; color: var(--hi); } .menu small { display: block; opacity: 0.82; } .menu hr { margin: 5px 8px; border: 0; border-top: 1px solid var(--line); } .menu .plain::before { display: none; }
        .pos { flex: 1 1 auto; font-size: 0.87em; opacity: 0.82; } .bar { padding: 5px 5px 5px 12px; border-radius: 9px; background: color-mix(in srgb, var(--hi) 15%, transparent); } .bar b { flex: 1 1 auto; font-weight: 600; } .bar .btn { min-height: 32px; } .menu input { width: 100%; margin-bottom: 5px; }
        :host([data-wide]) .said { grid-column: 1 / -1; grid-row: 3; align-self: end; bottom: 10px; }
        .said { position: sticky; bottom: 8px; z-index: 3; display: flex; align-items: center; justify-content: space-between; gap: 14px; margin: 8px auto 0; width: fit-content; max-width: 100%; padding: 8px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--back); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4); } .said button { color: var(--hi); font-weight: 600; }
    ${kit.loreEntry.CSS}${kit.loreOrder?.CSS || ''}`;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const K = () => window.__stDesktopListKeys;

    kit.lore = () => {
        let on = false, W = null, U = null, S = null, Pe = null, Fi = null, host = null, root = null, menu = null, typer = null, all = null, side = null, form = null, formKey = '', E = null, ordering = null, orderSpot = ''; // ordering: page/loreorder.js
        let name = '', live = null, known = new Set(), dirty = false, recent = []; // the lorebook that is open: SillyTavern's own object
        // chosen: the entry that is open. pane: '' our form, 'all' SillyTavern's, 'several', 'titles'. picked: several, for one step
        let books = false, chosen = null, pane = '', picked = new Set(), many = false, from = null, wide = false, held = null, copying = null, aim = null, query = '', filter = '', trial = null, tried = null, tryNo = 0, tryTimer = 0, at = null, place = 0, stale = true, soon = 0, last = { chat: '', uids: new Map() }, native = false, bookQuery = '', saidTimer = 0;
        const offs = [];
        const $j = () => window.jQuery, panel = () => document.querySelector(PANEL), isOpen = () => !!panel()?.classList.contains('openDrawer'), chooser = () => document.querySelector('#world_editor_select');
        const entries = () => Object.values(live?.entries || {}).filter(e => e && typeof e === 'object' && !Array.isArray(e));

        // What stands beside the list, or instead of it in a narrow panel. '': nothing
        const beside = () => (pane === 'titles' || (pane === 'order' && ordering) ? pane : (pane === 'several' || wide) && (many || picked.size > 1) ? 'several' : chosen !== null ? (pane === 'all' ? 'all' : 'form') : '');
        const view = () => (books ? 'books' : beside() ? 'entry' : 'list'), whole = () => beside() === 'all' && (wide || !books);
        const entry = () => (chosen === null ? null : live?.entries?.[chosen] || null), pickedNow = () => W.sortWorldInfoEntries(entries().filter(e => picked.has(e.uid))); // (not only what the filter shows: "On", and they were just switched off)

        // ---- SillyTavern's object and its form ----
        const note = (n, d) => { if (!d?.entries) return; recent = [{ n, d }, ...recent.filter(r => r.d !== d)].slice(0, 12); };
        // SillyTavern draws a lorebook: these are all its entries, before the filter
        function seen(arr) {
            // (one without entries looks like every other one without: there its name decides)
            const shown = W.world_names?.[Number(chooser()?.value)], bare = d => !!d?.entries && !Object.keys(d.entries).length, mine = d => (arr.length ? d?.entries?.[arr[0].uid] === arr[0] : bare(d));
            const r = mine(live) && (arr.length || !shown || name === shown) ? null : (!arr.length && shown && recent.find(x => x.n === shown && bare(x.d))) || recent.find(x => mine(x.d));
            if (r) {
                const other = r.n !== name; if (other) form?.leave?.(); flush(); // (what one was typing belongs to the lorebook before)
                name = r.n; live = r.d; known = new Set(arr.map(e => e.uid));
                if (other) { chosen = null; pane = ''; letGo(); query = filter = ''; trial = tried = null; at = null; place = 0; books = false; }
                if (aim && (!aim.name || aim.name === name)) { if (known.has(aim.uid)) { at = chosen = aim.uid; books = false; } aim = null; }
                if (whole()) unfoldSoon();
            } else if (live) {
                // (made or copied in SillyTavern's form: that is the one to see now)
                const fresh = arr.find(e => !known.has(e.uid)); known = new Set(arr.map(e => e.uid));
                if (fresh && whole()) { at = chosen = fresh.uid; unfoldSoon(); }
            }
            if (chosen !== null && !known.has(chosen)) { chosen = null; if (pane === 'all') pane = ''; } for (const u of picked) if (!known.has(u)) picked.delete(u);
            later(0);
        }
        function hook() {
            const f = W.worldInfoFilter, cache = W.worldInfoCache, plain = Object.getPrototypeOf(f).applyFilters, map = Object.getPrototypeOf(cache);
            f.applyFilters = function (arr, o) { if (!on || native || !Array.isArray(arr)) return plain.call(this, arr, o); try { seen(arr); } catch (e) { console.warn('[SillyTavern+] lorebook:', e); return plain.call(this, arr, o); } return whole() ? arr.filter(e => e.uid === chosen) : []; };
            cache.get = function (k) { const v = map.get.call(this, k); note(k, v); return v; };
            cache.set = function (k, v) { note(k, v); return map.set.call(this, k, v); };
            offs.push(() => { delete f.applyFilters; delete cache.get; delete cache.set; recent = []; });
        }
        const redrawTheirs = () => { try { W.worldInfoFilter.onDataChanged(); } catch { /* no lorebook open yet */ } };
        function save() { if (!live) return; dirty = true; W.saveWorldInfo(name, live); }
        // SillyTavern saves a second later, and only the last lorebook that asked: one that is left is saved at once
        function flush() { const go = dirty && live && name ? W.saveWorldInfo(name, live, true) : null; dirty = false; return go; }

        // ---- What one does with an entry ----
        // Fields of an entry, also in what it was made from: a character card's own lorebook keeps the entries a second time (SillyTavern's names there)
        function write(e, patch, d = live) {
            Object.assign(e, patch); const map = W.originalWIDataKeyMap || {}, orig = (k, v) => W.setWIOriginalDataValue(d, e.uid, k, v);
            for (const [k, v] of Object.entries(patch)) { if (k === 'disable') orig('enabled', !v); else if (k === 'position') { orig('position', v === 0 ? 'before_char' : 'after_char'); orig('extensions.position', v); } else if (map[k]) orig(map[k], v); }
        }
        function apply(es, patch) { for (const e of es) write(e, patch); save(); for (const e of es) freshRow(e.uid); if ('disable' in patch || 'comment' in patch) counts(); if (whole()) theirsAnew(); }
        // For several: with a way back, only for the fields that were changed
        function applyMany(es, patch, says) {
            const book = name, was = es.map(e => [e.uid, structuredClone(Object.fromEntries(Object.keys(patch).map(k => [k, e[k]])))]); apply(es, patch);
            say('disable' in patch ? (patch.disable ? Tx('{what} switched off.', { what: numbered(es.length) }) : Tx('{what} switched on.', { what: numbered(es.length) })) : Tx('{what} changed: {says}.', { what: numbered(es.length), says }), () => change(book, d => { for (const [u, p] of was) { const e = d.entries[u]; if (e) write(e, p, d); } }));
        }
        // The way back works in the lorebook it belongs to, also when another one is open by now
        async function change(book, run) {
            if (!(W.world_names || []).includes(book)) return;
            if (book === name && live) { run(live); known = new Set(entries().map(e => e.uid)); save(); draw(); if (whole()) theirsAnew(); return; }
            const d = await W.loadWorldInfo(book); if (!d?.entries) return; await flush(); run(d); await W.saveWorldInfo(book, d, true);
        }
        const numbered = n => (n === 1 ? Tx('1 entry') : Tx('{count} entries', { count: n })), called = es => (es.length === 1 ? `“${L.nameOf(es[0]).text.slice(0, 40)}”` : numbered(es.length));
        function add() {
            if (!live) return;
            const e = W.createWorldInfoEntry(name, live); if (!e) return;
            e.displayIndex = Math.min(0, ...entries().map(x => Number(x.displayIndex) || 0)) - 1;
            known.add(e.uid); query = filter = ''; trial = tried = null; pane = ''; books = false; save(); draw(); openEntry(e.uid, 'title');
        }
        function copy(es) {
            const made = es.map(e => W.duplicateWorldInfoEntry(live, e.uid)).filter(Boolean); if (made.length) came(made);
        }
        // New ones stand in the list: chosen, so the next step is for them
        function came(made, says) {
            for (const n of made) known.add(n.uid); at = made[0].uid; letGo(); if (made.length > 1) { picked = new Set(made.map(n => n.uid)); from = at; } else if (wide) chosen = at;
            save(); draw(); light(at); focusRow(); if (says) say(says, () => change(name, d => { for (const n of made) { delete d.entries[n.uid]; W.deleteWIOriginalDataValue(d, n.uid); } }));
        }
        // Out of this lorebook. Gives the way back
        function takeOut(es) {
            const uids = new Set(es.map(e => e.uid)), saved = Array.isArray(live.originalData?.entries) ? live.originalData.entries.filter(o => uids.has(Number(o.uid))) : [], next = shownNow().map(x => x.uid), i = next.findIndex(u => uids.has(u));
            for (const e of es) { delete live.entries[e.uid]; W.deleteWIOriginalDataValue(live, e.uid); known.delete(e.uid); }
            at = next.slice(i).find(u => !uids.has(u)) ?? next.slice(0, Math.max(0, i)).findLast(u => !uids.has(u)) ?? null; letGo();
            if (uids.has(chosen)) { const all_ = whole(); chosen = wide ? at : null; if (chosen === null) pane = ''; if (all_) { redrawTheirs(); if (whole()) unfoldSoon(); } }
            save(); draw(); focusRow();
            return d => { for (const e of es) if (!d.entries[e.uid]) d.entries[e.uid] = e; const o = d.originalData?.entries; if (Array.isArray(o)) for (const s of saved) if (!o.some(y => y.uid === s.uid)) o.push(s); if (d === live) at = es[0].uid; };
        }
        function remove(es, cut = false) {
            if (!es.length) return; const book = name, text = called(es), back = takeOut(es);
            say(cut ? Tx('{what} cut.', { what: text }) : Tx('{what} deleted.', { what: text }), () => change(book, back).then(() => { if (name === book) { focusRow(); light(es[0].uid); } }));
        }
        // Into another lorebook, at its end. It is read back from the disk before anything goes away here: SillyTavern doesn't say when saving failed
        async function send(es, to, move) {
            if (!es.length || !live) return; const book = name, had = es.map(e => structuredClone(e)), d = await W.loadWorldInfo(to); if (!d?.entries) { say(Tx("“{to}” can't be read.", { to })); return; }
            await flush(); let last = Math.max(-1, ...Object.values(d.entries).map(e => Number(e?.displayIndex) || 0)); const uids = [];
            for (const e of had) { const uid = W.getFreeWorldEntryUid(d); if (!Number.isInteger(uid)) break; d.entries[uid] = { ...structuredClone(e), uid, displayIndex: ++last }; uids.push(uid); }
            if (uids.length !== had.length) { say(Tx('“{to}” has no room for them. Nothing was changed.', { to })); return; }
            const same = (a, b) => a?.content === b?.content && a?.comment === b?.comment; let safe = false;
            try { await W.saveWorldInfo(to, d, true); const r = await fetch('/api/worldinfo/get', { method: 'POST', headers: S.getRequestHeaders(), body: JSON.stringify({ name: to }), cache: 'no-cache' }), disk = r.ok ? await r.json() : null; safe = uids.every((u, i) => same(disk?.entries?.[u], had[i])); } catch (err) { console.warn('[SillyTavern+] lorebook:', err); }
            if (!safe) { W.worldInfoCache.delete(to); say(Tx('“{to}” could not be saved. Nothing was taken out here.', { to })); return; }
            // (somebody wrote this lorebook meanwhile, or another one is open: then it stays here too)
            const here = move && name === book ? es.map(e => live.entries[e.uid]).filter((e, i) => same(e, had[i])) : [], back = here.length ? takeOut(here) : null; if (!move) { letGo(); draw(); }
            if (move && here.length !== es.length) { say(Tx('{called} copied to “{to}”. Not taken out here: {names} changed meanwhile.', { called: called(had), to, names: numbered(es.length - here.length) })); return; }
            say((move ? Tx('{called} moved to “{to}”.', { called: called(had), to }) : Tx('{called} copied to “{to}”.', { called: called(had), to })), async () => { if (back) await change(book, back); await change(to, x => { uids.forEach((u, i) => { if (same(x.entries[u], had[i])) { delete x.entries[u]; W.deleteWIOriginalDataValue(x, u); } }); }); });
        }
        async function sendMenu(anchor, es, move, point) {
            const other = (W.world_names || []).filter(n => n !== name), any = n => Object.values(uses(n)).some(Boolean);
            openMenu(anchor, [...other.filter(any), ...other.filter(n => !any(n))].map(n => ({ text: n, run: () => send(es, n, move) })), point, {
                find: Tx('Find a lorebook, or name a new one'),
                async fresh(text) { const n = String(await U.getSanitizedFilename(text) || '').replace(/[. ]+$/, ''); if (!n || (W.world_names || []).some(y => y.toLowerCase() === n.toLowerCase())) { say(Tx("“{text}” can't be used as a name.", { text })); return; } await flush(); await W.saveWorldInfo(n, { entries: {} }, true); await W.updateWorldInfoList(); if (W.world_names.includes(n)) await send(es, n, move); },
            });
        }
        function openTitles(only) { if (!wide && view() === 'list') place = scroller()?.scrollTop || 0; letGo(true); pane = 'titles'; titled = L.titlesFor(entries(), only).map(t => ({ ...t, text: String(live.entries[t.uid].content || '').replace(/\s+/g, ' ').trim().slice(0, 140) })); marks(); bar(); arrange(); drawSide(); }
        let titled = [];
        // The entries that go to one place, of all lorebooks in use. e: the one it is about, none: the place most entries go to
        function openOrder(e) { if (!ordering) return; form?.leave?.(); if (!wide && view() === 'list') place = scroller()?.scrollTop || 0; const was = whole(); letGo(true); pane = 'order'; orderSpot = e ? window.__stDesktopSendOrder.loreSpot(e) : ''; books = false; if (was) redrawTheirs(); marks(); bar(); arrange(); drawSide(); if (!wide) scroller()?.scrollTo(0, 0); }
        // (SillyTavern: the chat's first, then the persona's, then as "Insertion strategy" says)
        function usedBooks() {
            const c = ctxOf(), p = person(), all = [...W.selected_world_info], mine = [p?.data?.extensions?.world, ...(p ? auxOf() : [])], first = Number(W.world_info_character_strategy) === 1 ? [...mine, ...all] : [...all, ...mine];
            return [...new Set([c?.chatId && c.chatMetadata?.[W.METADATA_KEY], c?.powerUserSettings?.persona_description_lorebook, ...first])].filter(n => n && (W.world_names || []).includes(n));
        }
        // l: [{ book, uid, order, was }]
        async function writeOrders(l, says) {
            const put = async key => {
                for (const book of new Set(l.map(c => c.book))) {
                    const mine = l.filter(c => c.book === book);
                    if (book === name && live) { for (const c of mine) if (live.entries[c.uid]) write(live.entries[c.uid], { order: c[key] }); save(); for (const c of mine) freshRow(c.uid); } else await change(book, d => { for (const c of mine) if (d.entries[c.uid]) write(d.entries[c.uid], { order: c[key] }, d); });
                }
                form?.sync?.();
            };
            await put('order'); say(says, () => put('was'));
        }
        function giveTitles(l) {
            const es = l.filter(t => live?.entries[t.uid] && !String(live.entries[t.uid].comment || '').trim()), book = name; for (const t of es) write(live.entries[t.uid], { comment: t.title }); pane = ''; if (filter === 'untitled') filter = ''; save(); draw(); focusRow();
            say(es.length === 1 ? Tx('1 title given.') : Tx('{count} titles given.', { count: es.length }), () => change(book, d => { for (const t of es) { const e = d.entries[t.uid]; if (e?.comment === t.title) write(e, { comment: '' }, d); } }));
        }
        function order(uids) { uids.forEach((u, i) => { const e = live.entries[u]; if (!e || e.displayIndex === i) return; write(e, { displayIndex: i }); }); save(); draw(); }

        // ---- Copy, cut, paste: also into another lorebook ----
        const clipMark = () => { try { let m = localStorage.getItem('stdesk-clip'); if (!m) localStorage.setItem('stdesk-clip', m = U.uuidv4()); return m; } catch { return ''; } };
        function clipboard(x) {
            if (!on || native || !isOpen() || books || !live || (menu && !copying)) return; const a = root?.activeElement, row = a?.closest?.('.list .e'), inList = a && (a === row || a.classList.contains('none'));
            if (!copying && !inList) return;
            if (x.type === 'paste') { const l = L.readClip(x.clipboardData?.getData(L.CLIP), clipMark()), text = x.clipboardData?.getData('text/plain'); if (!l && !text?.trim()) return; x.preventDefault(); x.stopImmediatePropagation(); paste(l, text); return; }
            const es = copying || forKeys(live.entries[row?.dataset.uid]); if (!es.length) return; const c = L.toClip(es, clipMark());
            x.preventDefault(); x.stopImmediatePropagation(); x.clipboardData.setData('text/plain', c.text); x.clipboardData.setData(L.CLIP, held = c.data); if (x.type === 'cut') remove(es, true); else say(Tx('{called} copied.', { called: called(es) }));
        }
        function copyFromMenu(es) { copying = es; try { document.execCommand('copy'); } finally { copying = null; } }
        function paste(l, text) {
            const line = W.sortWorldInfoEntries([...entries()], { customSort: { sortRule: 'custom' } }).map(e => e.uid), made = [];
            for (const e of l || [{ content: String(text).replace(/\r\n?/g, '\n').trim() }]) { const n = W.createWorldInfoEntry(name, live); if (!n) break; Object.assign(n, structuredClone(e), { uid: n.uid }); made.push(n); } if (!made.length) return;
            const i = line.indexOf(at), put = [...line.slice(0, i + 1 || line.length), ...made.map(n => n.uid), ...(i < 0 ? [] : line.slice(i + 1))]; put.forEach((u, k) => { if (live.entries[u].displayIndex !== k) write(live.entries[u], { displayIndex: k }); });
            query = filter = ''; trial = tried = null; came(made, Tx('{called} pasted.', { called: called(made) }));
        }

        // ---- Several at once ----
        function letGo(keepPane = false) { picked = new Set(); many = false; from = null; if (!keepPane && pane !== 'all') pane = ''; }
        const forKeys = e => { const l = pickedNow(); return l.length ? l : e ? [e] : []; };
        function marks() { for (const r of rows()) { const u = Number(r.dataset.uid); r.classList.toggle('sel', picked.has(u)); r.classList.toggle('now', wide && u === chosen && !picked.size); r.setAttribute('aria-selected', String(picked.has(u) || (!picked.size && u === chosen))); } }
        function picks() { const was = panel()?.getAttribute(VIEW) === 'all'; marks(); bar(); arrange(); drawSide(); if (!was && whole()) theirsAnew(); }
        function pick(u) { if (!many && !picked.size && wide && chosen !== null && chosen !== u && rows().some(r => Number(r.dataset.uid) === chosen)) picked.add(chosen); if (!picked.delete(u)) picked.add(u); from = at = u; focusRow(); picks(); }
        function range(u) { const l = shownNow().map(e => e.uid), a = l.indexOf(from ?? (wide ? chosen : null) ?? at ?? u), b = l.indexOf(u); if (b < 0) return; if (from === null) from = l[a < 0 ? b : a]; picked = new Set(l.slice(Math.min(a < 0 ? b : a, b), Math.max(a, b) + 1)); at = u; focusRow(); picks(); }
        // In a narrow panel: the line over the list
        function bar() {
            const b = root?.querySelector('.bar'); if (!b) return; const n = picked.size; b.hidden = wide || !(many || n > 1); if (b.hidden) return;
            const act = (text, run) => { const k = button('btn', text, run); k.disabled = !n; return k; }; b.replaceChildren(el('b', '', Tx('{count} chosen', { count: n || Tx('None') })), act(Tx('On'), () => applyMany(pickedNow(), { disable: false })), act(Tx('Off'), () => applyMany(pickedNow(), { disable: true })), act(Tx('Change …'), () => { place = scroller()?.scrollTop || 0; pane = 'several'; arrange(); drawSide(); scroller()?.scrollTo(0, 0); }), button('btn sq', '×', () => { letGo(); picks(); focusRow(); }, Tx('Choose none')));
        }

        // ---- SillyTavern's form for one entry ----
        const theirNode = uid => document.querySelector(`#world_popup_entries_list [uid="${uid}"]`);
        async function unfold(uid) {
            let n = null; for (let i = 0; i < 80 && !(n = theirNode(uid)); i++) await new Promise(r => setTimeout(r, 25));
            const c = n?.querySelector('.inline-drawer-content'); if (!n || !c || getComputedStyle(c).display !== 'none' || chosen !== uid) return n;
            const $ = $j(), was = $.fx.off; $.fx.off = true; try { n.querySelector('.inline-drawer-toggle')?.click(); } finally { setTimeout(() => { $.fx.off = was; }, 60); }
            return n;
        }
        const unfoldSoon = () => { const u = chosen; setTimeout(() => unfold(u), 0); };
        const theirsAnew = () => { redrawTheirs(); unfoldSoon(); }; // (its fields show what was changed beside it)
        // focus: 'title', 'text', '' (a wide panel leaves the keyboard in the list)
        function openEntry(uid, focus = '') {
            if (!live?.entries?.[uid]) return; form?.leave?.(); const before = whole(), narrow = !wide && view() === 'list';
            if (narrow) { place = scroller()?.scrollTop || 0; if (pane === 'all') pane = ''; } if (pane === 'titles' || pane === 'order') pane = '';
            letGo(); at = chosen = Number(uid); books = false; marks(); bar(); arrange(); if (before || whole()) theirsAnew(); drawSide(); if (!wide) scroller()?.scrollTo(0, 0); else if (side) side.scrollTop = 0;
            if (focus) form?.focus?.(focus); else if (!wide) side?.querySelector('.back')?.focus({ preventScroll: true });
        }
        function openWhole() { form?.leave?.(); pane = 'all'; arrange(); redrawTheirs(); drawSide(); unfoldSoon(); side?.querySelector('.whole')?.focus({ preventScroll: true }); }
        function closeWhole() { pane = ''; arrange(); redrawTheirs(); drawSide(); side?.querySelector('.whole')?.focus({ preventScroll: true }); }
        function back() { form?.leave?.(); const was = whole(); chosen = null; pane = ''; if (was) redrawTheirs(); draw(); scroller()?.scrollTo(0, place); focusRow(); }
        const scroller = () => { if (wide) return all; for (let p = host?.parentElement; p && p !== document.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return panel(); };

        // ---- Where a lorebook is used ----
        const person = () => { const c = ctxOf(); return c?.characterId !== undefined && !c.groupId ? c.characters?.[c.characterId] || null : null; };
        const fileOf = () => { try { return U.getCharaFilename() || ''; } catch { return ''; } };
        const auxOf = () => (W.world_info?.charLore || []).find(x => x.name === fileOf())?.extraBooks || [];
        function uses(n) { const c = ctxOf(), p = person(); return { all: W.selected_world_info.includes(n), card: !!p && p.data?.extensions?.world === n, person: !!p && auxOf().includes(n), chat: !!c?.chatId && c.chatMetadata?.[W.METADATA_KEY] === n, you: c?.powerUserSettings?.persona_description_lorebook === n }; }
        function useAll(n, v) { const s = document.querySelector('#world_info'), o = s?.options && [...s.options].find(x => x.value !== '' && W.world_names[Number(x.value)] === n); if (!o) return; o.selected = v; $j()(s).trigger('change'); }
        function usePerson(n, v) { const f = fileOf(); if (!f || S.menu_type === 'create') return; W.charSetAuxWorlds(f, v ? [...auxOf(), n] : auxOf().filter(x => x !== n)); }
        function useChat(n, v) { const c = ctxOf(); if (!c?.chatId) return; if (v) c.chatMetadata[W.METADATA_KEY] = n; else delete c.chatMetadata[W.METADATA_KEY]; $j()('.chat_lorebook_button').toggleClass('world_set', v); c.saveMetadata(); }
        function useYou(n, v) { const c = ctxOf(), p = c.powerUserSettings; if (!p.personas?.[Pe.user_avatar]) return; p.persona_description_lorebook = v ? n : ''; Pe.getOrCreatePersonaDescriptor().lorebook = p.persona_description_lorebook; $j()('#persona_lore_button').toggleClass('world_set', v); c.saveSettingsDebounced(); c.eventSource.emit((c.eventTypes || c.event_types).PERSONA_UPDATED, Pe.user_avatar); }
        function usesMenu(anchor, n) {
            const c = ctxOf(), u = uses(n), p = person(), chat = c?.chatMetadata?.[W.METADATA_KEY], you = c?.powerUserSettings?.persona_description_lorebook, set = f => () => { f(); draw(); };
            const one = (now, mine) => (now && !mine ? Tx('Instead of “{now}”', { now }) : '');
            openMenu(anchor, [
                { text: Tx('Everywhere'), mark: u.all, run: set(() => useAll(n, !u.all)) },
                p && { text: Tx('With {name}', { name: p.name }), mark: u.card || u.person, off: u.card || S.menu_type === 'create', small: u.card ? Tx('Its own lorebook, chosen in the character') : '', run: set(() => usePerson(n, !u.person)) },
                c?.chatId && { text: Tx('In this chat'), mark: u.chat, small: one(chat, u.chat), run: set(() => useChat(n, !u.chat)) },
                c?.powerUserSettings?.personas?.[Pe.user_avatar] && { text: Tx('With you, as {name1}', { name1: c.name1 }), mark: u.you, small: one(you, u.you), run: set(() => useYou(n, !u.you)) },
            ]);
        }

        // ---- Would it come up? ----
        async function runTrial() {
            const c = ctxOf(), text = String(trial || '').trim(), no = ++tryNo, book = live;
            if (!text || !live) { tried = null; draw(); return; }
            if (document.body.dataset.generating === 'true') return;
            const src = c.eventSource, T = c.eventTypes || c.event_types, lists = ['globalLore', 'characterLore', 'chatLore', 'personaLore'], line = W.world_info_include_names ? `${c.name1}: ${text}` : text;
            let mine = true, inUse = true;
            const load = d => {
                if (!mine) return; mine = false;
                inUse = lists.some(l => d?.[l]?.some(e => e.world === name));
                if (!inUse) d.globalLore?.push(...entries().map(e => ({ ...structuredClone(e), world: name })));
                // (what comes only now and then: said in words, never rolled for)
                for (const l of lists) for (const e of d?.[l] || []) e.useProbability = false;
            };
            let came = new Set(), f = {};
            try { f = c.getCharacterCardFields?.() || {}; } catch { /* no character open */ }
            src.on(T.WORLDINFO_ENTRIES_LOADED, load);
            try {
                const r = await W.checkWorldInfo([line], Number(c.maxContext) || 8192, true, { personaDescription: f.persona || '', characterDescription: f.description || '', characterPersonality: f.personality || '', characterDepthPrompt: f.charDepthPrompt || '', scenario: f.scenario || '', creatorNotes: f.creatorNotes || '', trigger: 'normal' });
                const all = r?.allActivatedEntries; came = new Set([...(all?.values?.() || [])].filter(e => e?.world === name).map(e => Number(e.uid)));
            } catch (e) { console.warn('[SillyTavern+] lorebook trial:', e); } finally { src.removeListener(T.WORLDINFO_ENTRIES_LOADED, load); }
            if (no !== tryNo || book !== live || trial === null) return;
            const p = person(), who = { character: fileOf(), tags: (p && c.tagMap?.[p.avatar]) || [], persona: Pe.user_avatar }, says = new Map(), set = { caseSensitive: W.world_info_case_sensitive, wholeWords: W.world_info_match_whole_words };
            for (const e of entries()) { let pass = true; try { pass = Fi?.evaluateCharacterFilter ? Fi.evaluateCharacterFilter(e.characterFilter, who).pass : true; } catch { /* an old kind of filter */ } says.set(e.uid, { came: came.has(Number(e.uid)), says: L.why(e, { came: came.has(Number(e.uid)), text: line, settings: set, pass, fill: s => { try { return c.substituteParams(s); } catch { return s; } } }) }); }
            tried = { says, inUse, n: came.size }; draw();
        }

        // ---- Menus and the line with Undo ----
        const button = (cls, text, run, title) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = GUIDE; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', run); return b; };
        function closeMenu(focus = false) { if (!menu) return false; const { box, anchor } = menu; menu = null; box.remove(); anchor?.removeAttribute?.('aria-expanded'); if (focus && anchor?.isConnected) anchor.focus({ preventScroll: true }); return true; }
        // items: { text, run, mark, off, small } or '-'
        // more: { find: the words in its field, fresh(text): a line for what isn't there yet }
        function openMenu(anchor, items, point, more) {
            closeMenu(); const box = el('div', 'menu'), marks = items.some(i => i?.mark !== undefined && i?.mark !== null); box.setAttribute('role', 'menu');
            for (const i of items) {
                if (!i) continue; if (i === '-') { if (box.lastChild && box.lastChild.tagName !== 'HR') box.append(el('hr')); continue; }
                const b = button(marks ? '' : 'plain', '', () => { closeMenu(true); i.run(); }); b.setAttribute('role', marks ? 'menuitemcheckbox' : 'menuitem'); if (marks) { b.dataset.mark = i.mark ? '✓' : ''; b.setAttribute('aria-checked', String(!!i.mark)); } b.disabled = !!i.off;
                const s = el('span', '', i.text); if (i.small) s.append(el('small', '', i.small)); b.append(s); box.append(b);
            }
            if (box.lastChild?.tagName === 'HR') box.lastChild.remove();
            root.append(box); menu = { box, anchor }; anchor.setAttribute?.('aria-expanded', 'true');
            const r = point ? { left: point[0], right: point[0], top: point[1], bottom: point[1] } : anchor.getBoundingClientRect(), b = box.getBoundingClientRect(), under = r.bottom + 4 + b.height <= innerHeight - 8;
            // (inside the panel: beside it stand the icons and the chat)
            const w = panel().getBoundingClientRect(), left = point || r.left + b.width <= w.right - 6 ? r.left : r.right - b.width;
            box.style.left = `${Math.max(w.left + 6, Math.min(left, w.right - b.width - 6))}px`; box.style.top = `${Math.max(8, under ? r.bottom + 4 : r.top - b.height - 4)}px`;
            box.addEventListener('keydown', e => { const l = [...box.querySelectorAll('button:not(:disabled):not([hidden])')], i = l.indexOf(root.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key]; if (to === undefined) return; e.preventDefault(); e.stopPropagation(); l.at(to % l.length)?.focus(); });
            if (more) {
                const f = el('input'), lines = [...box.querySelectorAll('button')], make = button('plain', '', () => { const t = f.value.trim(); closeMenu(true); more.fresh(t); }); f.type = 'search'; f.placeholder = f.title = more.find; f.dataset.guide = GUIDE; f.setAttribute('aria-label', more.find); make.hidden = true; box.prepend(f); box.append(make);
                f.addEventListener('input', () => { const q = f.value.trim().toLowerCase(); for (const b of lines) b.hidden = !b.textContent.toLowerCase().includes(q); make.hidden = !q || lines.some(b => b.textContent.toLowerCase() === q); make.textContent = Tx('New lorebook “{f}”', { f: f.value.trim() }); });
                f.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); box.querySelector('button:not([hidden])')?.click(); } }); f.focus({ preventScroll: true }); return;
            }
            box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
        }
        function say(text, run) {
            clearTimeout(saidTimer); root?.querySelector('.said')?.remove(); if (!root) return;
            const s = el('div', 'said'); s.setAttribute('role', 'status'); s.append(el('span', '', text)); const gone = () => s.remove();
            if (run) s.append(button('', Tx('Undo'), () => { gone(); run(); })); root.append(s); saidTimer = setTimeout(gone, run ? 10000 : 4000);
        }
        const theirButton = id => { const b = document.getElementById(id); return b ? () => b.click() : null; };
        // What an extension put among SillyTavern's buttons there: still to be reached
        function foreign() {
            const out = [];
            for (const b of document.querySelectorAll('#world_popup > .flex-container .menu_button, #world_popup > .flex-container button')) {
                if (THEIRS.has(b.id) || b.closest('.select2-container, #world_info_pagination') || b.style.display === 'none') continue;
                const text = (b.textContent.trim() || b.title || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 60); if (text) out.push({ text, run: () => b.click() });
            }
            return out;
        }
        function bookMenu(anchor) {
            const go = (text, id, off) => { const run = theirButton(id); return run && { text, run, off }; };
            openMenu(anchor, [go(Tx('Rename'), 'world_popup_name_button'), go(Tx('Duplicate'), 'world_duplicate'), go(Tx('Export'), 'world_popup_export'), '-', live && { text: Tx('Give titles to those without …'), off: !entries().some(e => !String(e.comment || '').trim()), run: () => openTitles() }, live && { text: Tx('Choose several'), small: Tx('Ctrl+click, Shift+click'), run: () => { many = true; picks(); focusRow(); } }, live && held && { text: Tx('Paste'), small: 'Ctrl+V', run: () => paste(L.readClip(held, clipMark()), '') }, live && ordering && { text: Tx('Order in the prompt …'), off: !entries().some(e => !e.disable), run: () => openOrder(null) }, go(Tx('Make this the order in the prompt …'), 'world_apply_current_sorting'), '-', ...foreign(), '-', { text: Tx("SillyTavern's own list"), run: () => setNative(true) }, '-', go(Tx('Delete lorebook …'), 'world_popup_delete')]);
        }
        function entryMenu(anchor, e, point) {
            const es = picked.has(e.uid) ? pickedNow() : [e], k = L.common(es, L.kindOf), hint = id => K()?.keyHint?.(id), some = es.length > 1, rest = es.filter(x => !String(x.comment || '').trim());
            openMenu(anchor, [
                !some && { text: Tx('Edit'), run: () => openEntry(e.uid, 'text') }, some && { text: Tx('Switch on'), run: () => applyMany(es, { disable: false }) }, some && { text: Tx('Switch off'), run: () => applyMany(es, { disable: true }) }, '-',
                ...Object.entries(L.KINDS).map(([id, text]) => ({ text, mark: id === k, run: () => { const p = { constant: id === 'always', vectorized: id === 'meaning' }; if (some) applyMany(es, p, text); else { apply(es, p); form?.sync(); } } })), '-',
                { text: Tx('Copy'), small: hint('copy'), run: () => copyFromMenu(es) }, { text: Tx('Duplicate'), small: hint('duplicate'), run: () => copy(es) }, { text: Tx('Copy to another lorebook …'), run: () => sendMenu(anchor, es, false, point) }, { text: Tx('Move to another lorebook …'), run: () => sendMenu(anchor, es, true, point) }, rest.length > 0 && { text: some ? Tx('Give titles …') : Tx('Give a title …'), run: () => openTitles(rest) }, '-',
                { text: Tx('Delete'), small: hint('delete'), run: () => remove(es) }], point);
        }

        // ---- The list ----
        const sortNow = () => document.querySelector('#world_info_sort_order')?.value || '13';
        function setSort(v) { const s = document.querySelector('#world_info_sort_order'); if (!s) return; s.value = v; $j()(s).trigger('change'); draw(); }
        const usedNow = () => (last.chat && last.chat === String(ctxOf()?.chatId || '') ? last.uids.get(name) || new Set() : null);
        let bits = new Map();
        function shownNow() {
            const u = usedNow(); let l = entries().filter(e => L.passes(e, filter, u));
            if (trial === null && query.trim()) { bits = L.find(l, query); l = [...bits.keys()]; } else bits = new Map();
            l = W.sortWorldInfoEntries([...l]);
            if (tried) l = [...l.filter(e => tried.says.get(e.uid)?.came), ...l.filter(e => !tried.says.get(e.uid)?.came)];
            return l;
        }
        // One line anew: its entry was changed beside it
        function freshRow(uid) { const r = rows().find(x => Number(x.dataset.uid) === uid), e = live?.entries?.[uid]; if (!r || !e) return; const n = rowOf(e, canDrag()); n.className += ['sel', 'now'].filter(c => r.classList.contains(c)).map(c => ` ${c}`).join(''); n.tabIndex = r.tabIndex; const had = root.activeElement === r; r.replaceWith(n); if (had) n.focus({ preventScroll: true }); }
        const canDrag = () => sortNow() === '13' && !query.trim() && !filter && trial === null;
        function rowOf(e, drag) {
            const n = L.nameOf(e), t = tried?.says.get(e.uid), row = el('div', `e${e.disable ? ' off' : ''}${t?.came ? ' came' : ''}`), sw = el('input', 'sw'), dot = el('i', `dot ${L.kindOf(e)}`), text = el('div', 't'), size = L.sizeOf(e);
            row.dataset.uid = e.uid; row.dataset.guide = GUIDE; row.tabIndex = -1; row.setAttribute('role', 'option');
            sw.type = 'checkbox'; sw.checked = !e.disable; sw.tabIndex = -1; sw.dataset.guide = GUIDE; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', `${n.text}: on`);
            sw.addEventListener('click', x => x.stopPropagation()); sw.addEventListener('change', () => { const es = picked.has(e.uid) ? pickedNow() : [e], p = { disable: !sw.checked }; if (es.length > 1) applyMany(es, p); else apply(es, p); form?.sync(); });
            dot.title = L.KINDS[L.kindOf(e)]; text.append(el('b', n.own ? '' : 'keys', n.text), el('small', '', t?.says || bits.get(e) || L.underOf(e)));
            const s = el('span', 'size', size ? String(size) : ''); s.title = Tx('About {size} tokens', { size });
            row.append(sw, dot, text, s, button('dots', '⋯', x => { x.stopPropagation(); entryMenu(x.currentTarget, e); }, Tx('More'))); row.lastChild.tabIndex = -1;
            if (drag) { const g = el('span', 'grip'); g.addEventListener('pointerdown', x => dragRow(x, row, e)); g.addEventListener('click', x => x.stopPropagation()); row.append(g); }
            return row;
        }
        function dragRow(x, row, e) {
            if (x.button) return; x.preventDefault(); x.stopPropagation(); const g = x.currentTarget, sc = scroller(); const go = picked.has(e.uid) ? [...picked] : [e.uid]; let to = null, over = null, timer = 0, y = x.clientY, px = x.clientX;
            const clear = () => { over?.classList.remove('before', 'after'); over = null; };
            const look = () => { clear(); const r = root.elementFromPoint(px, y)?.closest?.('.e'); to = undefined; if (!r || r === row) return; const b = r.getBoundingClientRect(), low = y > b.top + b.height / 2; over = r; r.classList.add(low ? 'after' : 'before'); const next = low ? r.nextElementSibling : r; to = next?.classList.contains('e') ? Number(next.dataset.uid) : null; };
            const move = m => { y = m.clientY; px = m.clientX; look(); };
            // (near the edge the list goes on by itself)
            timer = setInterval(() => { const b = sc.getBoundingClientRect(), d = y < b.top + 110 ? -14 : y > b.bottom - 50 ? 14 : 0; if (d) { sc.scrollBy(0, d); look(); } }, 30);
            const end = m => { clearInterval(timer); g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); row.classList.remove('drag'); clear(); if (m.type === 'pointerup' && to !== undefined && to !== e.uid) { at = e.uid; order(L.moved(shownNow().map(k => k.uid), go, to)); light(e.uid); } };
            to = undefined; row.classList.add('drag'); try { g.setPointerCapture(x.pointerId); } catch { /* already up */ } g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
        }
        const rows = () => [...(root?.querySelectorAll('.list .e') || [])];
        // (the head of the list stays in place: a line must not end up under it)
        function see(r) { if (!r) return; r.scrollIntoView({ block: 'nearest' }); const under = (all.querySelector('.top')?.getBoundingClientRect().bottom || 0) - r.getBoundingClientRect().top; if (under > 0) scroller()?.scrollBy(0, -under); }
        function focusRow(i) { const l = rows(); if (!l.length) return; const k = i ?? l.findIndex(r => Number(r.dataset.uid) === at), r = l[k < 0 ? 0 : k]; for (const x of l) x.tabIndex = x === r ? 0 : -1; if (r.dataset.uid !== undefined) at = Number(r.dataset.uid); r.focus({ preventScroll: true }); see(r); }
        function light(uid) { const r = rows().find(x => Number(x.dataset.uid) === uid); if (!r) return; see(r); r.classList.add('lit'); setTimeout(() => r.classList.remove('lit'), 1700); }
        function onKeys(x) {
            const r = x.target.closest?.('.e'); if (!r || x.target !== r) return;
            const l = rows(), i = l.indexOf(r), book = r.dataset.book, e = book === undefined ? live?.entries?.[r.dataset.uid] : null;
            if (x.altKey && !x.ctrlKey && e && canDrag() && (x.key === 'ArrowUp' || x.key === 'ArrowDown')) { x.preventDefault(); x.stopPropagation(); const u = shownNow().map(k => k.uid), go = picked.has(e.uid) ? u.filter(k => picked.has(k)) : [e.uid], k = u.indexOf(x.key === 'ArrowUp' ? go[0] : go.at(-1)); if (x.key === 'ArrowUp' ? k > 0 : k < u.length - 1) { at = e.uid; order(L.moved(u, go, x.key === 'ArrowUp' ? u[k - 1] : u[k + 2] ?? null)); focusRow(); } return; }
            if (e && K()?.menuKey?.(x)) { x.preventDefault(); x.stopPropagation(); const b = r.getBoundingClientRect(); entryMenu(r, e, [b.left + 60, b.top + 34]); return; }
            const what = typer?.busy(x.timeStamp) && x.key === ' ' ? 'type' : K()?.listKey?.(x) || ''; if (!what) return;
            const done = () => { x.preventDefault(); x.stopPropagation(); };
            if (K().moves(what)) { done(); const k = K().jump(what, i, l.length, Math.max(1, Math.floor(((wide ? all : panel())?.clientHeight || 600) / 56) - 1)); if (x.shiftKey && e) { if (from === null) from = e.uid; range(Number(l[k].dataset.uid)); } else { if (picked.size) { letGo(); picks(); } focusRow(k); follow(); } }
            else if (what === 'all' && e) { done(); picked = new Set(shownNow().map(k => k.uid)); from = e.uid; picks(); } else if (what === 'open') { done(); if (e) openEntry(e.uid, 'text'); else r.click(); } else if (what === 'toggle') { done(); r.querySelector('.sw')?.click(); } else if (what === 'delete' && e) { done(); remove(forKeys(e)); } else if (what === 'duplicate' && e) { done(); copy(forKeys(e)); } else if (what === 'rename' && e) { done(); openEntry(e.uid, 'title'); }
            else if (what === 'type') { done(); const k = typer?.type(x.key, l.map(y => y.querySelector('b').textContent), i, x.timeStamp); if (k >= 0) { focusRow(k); follow(); } } else if (what === 'held') done();
        }
        // In a wide panel the entry beside the list goes with the keys, as in a mail program
        function follow() { if (!wide || books || many) return; clearTimeout(followTimer); const u = at; followTimer = setTimeout(() => { if (on && wide && at === u && chosen !== u && !picked.size && root?.activeElement?.closest?.('.list')) openEntry(u); }, 120); }
        let followTimer = 0;
        function counts(all0 = root) {
            const box = all0?.querySelector('.chips'); if (!box) return;
            const all = entries(), u = usedNow(); box.replaceChildren();
            for (const [id, text] of L.FILTERS) {
                const n = all.filter(e => L.passes(e, id, u)).length;
                // (a filter that changes nothing isn't there)
                if ((!n || (n === all.length && id !== 'used')) && filter !== id) continue;
                const b = button('chip', `${text} ${n}`, () => { filter = filter === id ? '' : id; draw(); root.querySelector(`.chip[data-id="${id}"]`)?.focus(); }); b.dataset.id = id; b.setAttribute('aria-pressed', String(filter === id)); box.append(b);
            }
            if (filter === 'untitled') box.append(button('chip titles', Tx('Give titles …'), () => openTitles()));
            box.hidden = !box.childNodes.length;
        }
        function drawList(box) {
            const top = el('div', 'top'), l1 = el('div', 'line'), l2 = el('div', 'line'), chips = el('div', 'line chips'), all = entries();
            const book = button('book', '', () => { form?.leave?.(); books = true; letGo(); bookQuery = ''; draw(); root.querySelector('.find')?.focus(); }, Tx('Choose a lorebook')); book.append(el('b', '', name)); book.title = name;
            l1.append(book, button('btn', Tx('+ Entry'), add), button('btn sq more', '⋯', x => bookMenu(x.currentTarget), Tx('More')));
            const use = button('use', L.usedWords(uses(name), { person: person()?.name }), x => usesMenu(x.currentTarget, name), Tx('Where it is used'));
            const test = button('btn', Tx('Try'), () => { trial = trial === null ? '' : null; tried = null; tryNo++; draw(); root.querySelector(trial === null ? '.find' : '.trial')?.focus(); }, Tx('Type a sentence and see which entries come')); test.setAttribute('aria-pressed', String(trial !== null)); test.removeAttribute('aria-label');
            top.append(l1, use);
            if (trial !== null) {
                const t = el('textarea', 'trial'); t.placeholder = Tx('Type a sentence as if it stood in the chat'); t.value = trial; t.dataset.guide = GUIDE; t.setAttribute('aria-label', Tx('A sentence to try'));
                t.addEventListener('input', () => { trial = t.value; clearTimeout(tryTimer); tryTimer = setTimeout(runTrial, 250); }); l2.append(t, test); top.append(l2);
                if (tried) top.append(el('div', 'hint', (tried.inUse ? Tx('1 entry comes.|{count} entries come.', { n: tried.n, count: tried.n || Tx('No') }) : Tx("1 entry comes. This lorebook isn't in use: tried as if it were.|{count} entries come. This lorebook isn't in use: tried as if it were.", { n: tried.n, count: tried.n || Tx('No') }))));
            } else if (all.length) {
                const f = el('input', 'find'); f.type = 'search'; f.placeholder = Tx('Find'); f.title = Tx('Finds in titles, keywords and texts'); f.value = query; f.dataset.guide = GUIDE; f.setAttribute('aria-label', f.title); f.addEventListener('input', () => { query = f.value; fill(); });
                f.addEventListener('keydown', x => { if (x.key === 'ArrowDown') { x.preventDefault(); focusRow(0); } });
                const s = el('select', 'sort'), v = sortNow(), theirs = document.querySelector('#world_info_sort_order'); s.dataset.guide = GUIDE; s.setAttribute('aria-label', Tx('Sort'));
                for (const [k, text] of SORTS.some(x => x[0] === v) ? SORTS : [...SORTS, [v, theirs?.selectedOptions[0]?.textContent.trim() || v]]) { const o = el('option', '', text); o.value = k; o.selected = k === v; s.append(o); }
                s.addEventListener('change', () => { setSort(s.value); root.querySelector('.sort')?.focus(); }); l2.append(f, s, test); top.append(l2, chips);
            }
            const list = el('div', 'list'); top.append(el('div', 'line bar')); list.setAttribute('role', 'listbox'); list.setAttribute('aria-multiselectable', 'true'); list.setAttribute('aria-label', name); box.append(top, list); fill(box); counts(box);
        }
        function fill(box = all) {
            const list = box.querySelector('.list'), l = shownNow(), drag = canDrag(); list.classList.toggle('mine', drag);
            // (what isn't in sight isn't chosen: nobody deletes what they don't see)
            if (picked.size) { const see = new Set(l.map(e => e.uid)); let gone = false; for (const u of picked) if (!see.has(u)) { picked.delete(u); gone = true; } if (gone) setTimeout(() => on && picks(), 0); }
            if (!l.length) { const no = el('div', 'none', entries().length ? Tx('Nothing found.') : Tx('Nothing in it yet.')); no.tabIndex = 0; list.replaceChildren(no); return; }
            const some = document.createDocumentFragment(); for (const e of l) some.append(rowOf(e, drag)); list.replaceChildren(some);
            (list.querySelector(`.e[data-uid="${at}"]`) || list.firstChild).tabIndex = 0; marks();
        }
        function drawBooks(box) {
            const top = el('div', 'top'), l1 = el('div', 'line'), l2 = el('div', 'line'), list = el('div', 'list'), all = W.world_names || [];
            const f = el('input', 'find'); f.type = 'search'; f.placeholder = Tx('Find a lorebook'); f.value = bookQuery; f.dataset.guide = GUIDE; f.setAttribute('aria-label', f.placeholder);
            if (live) l1.append(button('btn sq back', '‹', () => { books = false; draw(); focusRow(); }, Tx('Back')));
            l1.append(f); const go = (text, id) => { const run = theirButton(id); if (run) l2.append(button('btn', text, run)); }; go(Tx('+ Lorebook'), 'world_create_button'); go(Tx('Import'), 'world_import_button'); if (!live) l2.append(button('btn sq', '⋯', x => openMenu(x.currentTarget, [...foreign(), '-', { text: Tx("SillyTavern's own list"), run: () => setNative(true) }]), Tx('More'))); top.append(l1, l2);
            const put = () => {
                const q = bookQuery.trim().toLowerCase(), info = new Map(all.map(n => [n, uses(n)])), any = u => Object.values(u).some(Boolean);
                const l = all.filter(n => n.toLowerCase().includes(q)).sort((a, b) => Number(any(info.get(b))) - Number(any(info.get(a)))); // (those in use first, SillyTavern's order otherwise)
                list.replaceChildren(...(l.length ? l.map(n => {
                    const u = info.get(n), row = el('div', `e b${n === name ? ' now' : ''}`), t = el('div', 't'), lab = el('label', 'ev'), sw = el('input', 'sw');
                    row.dataset.book = n; row.dataset.guide = GUIDE; row.tabIndex = -1; row.setAttribute('role', 'option'); t.append(el('b', '', n), el('small', '', L.usedWords(u, { person: person()?.name })));
                    sw.type = 'checkbox'; sw.checked = u.all; sw.tabIndex = -1; sw.dataset.guide = GUIDE; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', Tx('{count}: used everywhere', { count: n })); lab.append(el('span', '', Tx('Everywhere')), sw);
                    lab.addEventListener('click', x => x.stopPropagation()); sw.addEventListener('change', () => { useAll(n, sw.checked); t.lastChild.textContent = L.usedWords(uses(n), { person: person()?.name }); });
                    row.append(t, lab); return row;
                }) : [el('div', 'none', all.length ? Tx('Nothing found.') : Tx('No lorebooks yet.'))]));
                const first = list.querySelector('.e'); if (first) first.tabIndex = 0;
            };
            f.addEventListener('input', () => { bookQuery = f.value; put(); }); f.addEventListener('keydown', x => { if (x.key === 'ArrowDown') { x.preventDefault(); focusRow(0); } else if (x.key === 'Enter' && !x.isComposing) list.querySelector('.e')?.click(); });
            list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', Tx('Lorebooks')); put(); box.append(top, list);
        }
        function choose(n) {
            const s = chooser(), i = (W.world_names || []).indexOf(n); if (!s || i < 0) return;
            if (n === name && live) { books = false; draw(); return; }
            $j()(s).val(String(i)).trigger('change');
        }
        // Beside the list. Drawn anew only when it shows something else: who types isn't disturbed
        function drawSide() {
            if (!side) return; const what = beside(), key = JSON.stringify([what, name, what === 'several' ? [...picked] : what === 'titles' ? titled.map(t => t.uid) : what === 'order' ? orderSpot : chosen, wide]);
            side.className = `pane side${what === 'all' ? ' head' : ''}`; if (key === formKey && side.firstChild) { head(); form?.sync(); return; }
            const top = side.scrollTop, had = side.contains(root.activeElement); formKey = key; form = null; side.replaceChildren(); if (had && !all.hidden && !books) focusRow(); // (the button one clicked is gone: the keyboard goes on in the list)
            if (!what) { if (wide && !books && entries().length) side.append(el('div', 'none', Tx('Choose an entry to edit it here.'))); return; }
            side.append(el('div', 'top')); head();
            if (what === 'form') form = E.one(side); else if (what === 'titles') form = E.titles(side, titled, giveTitles); else if (what === 'order') form = ordering.list(side, orderSpot);
            else if (what === 'several') form = E.several(side, { list: pickedNow, set: (p, says) => applyMany(pickedNow(), p, says), copy: () => copy(pickedNow()), remove: () => remove(pickedNow()), send: (a, move) => sendMenu(a, pickedNow(), move), titles: () => openTitles(pickedNow()) });
            side.scrollTop = top;
        }
        function head() {
            const top = side.querySelector('.top'); if (!top) return; const what = beside(), line = el('div', 'line'), had = root.activeElement && top.contains(root.activeElement) ? root.activeElement.className : '', put = [];
            const l = what === 'form' || what === 'all' ? shownNow().map(e => e.uid) : [], i = l.indexOf(chosen), go = d => { const u = l[i + d]; if (u === undefined) return; openEntry(u); if (wide) see(rows().find(r => Number(r.dataset.uid) === u)); };
            if (what === 'all') put.push(button('btn whole', Tx('‹ Simple'), closeWhole)); else if (!wide || what === 'titles' || what === 'order') put.push(button('btn back', wide || (what === 'order' && chosen !== null) ? Tx('‹ Back') : Tx('‹ List'), what === 'titles' || what === 'order' || what === 'several' ? leavePane : back));
            put.push(el('span', 'pos', i < 0 ? '' : Tx('{i} of {count}', { i: i + 1, count: l.length })));
            if (l.length) { const up = button('btn sq up', '↑', () => go(-1), Tx('The entry above')), down = button('btn sq down', '↓', () => go(1), Tx('The entry below')); up.disabled = i <= 0; down.disabled = i < 0 || i >= l.length - 1; put.push(up, down, button('btn sq dots2', '⋯', x => { if (entry()) entryMenu(x.currentTarget, entry()); }, Tx('More'))); }
            line.append(...put); top.replaceChildren(line); if (had) top.querySelector(`.${had.split(' ').at(-1)}:not(:disabled)`)?.focus({ preventScroll: true });
        }
        function leavePane() { pane = ''; if (!wide) letGo(); draw(); if (!wide) scroller()?.scrollTo(0, place); focusRow(); }
        // Which of the three is seen
        function arrange() {
            const p = panel(); if (!p || !root) return; const v = view(); p.classList.toggle(ON, !native); p.classList.toggle(WIDE, wide && !native); p.setAttribute(VIEW, native ? 'native' : whole() ? 'all' : v); host.toggleAttribute('data-wide', wide && !native);
            all.hidden = !native && !wide && v === 'entry'; side.hidden = native || (!wide && v !== 'entry'); if (wide) measure();
        }
        function measure() { const h = document.querySelector('#wi-holder'), p = panel(); if (!h || !p) return; const top = h.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop, last = [...p.children].filter(c => c.getBoundingClientRect().height && h.compareDocumentPosition(c) & 4).at(-1), under = last ? last.getBoundingClientRect().bottom - h.getBoundingClientRect().bottom : 0, tall = `${Math.max(320, Math.floor(p.clientHeight - top - Math.max(0, under) - 14))}px`; if (h.style.getPropertyValue('--stdesk-lore-h') !== tall) h.style.setProperty('--stdesk-lore-h', tall); }
        // Dragged wider, enlarged or made smaller while an entry is open: it stays, with what one types
        function fit() { const p = panel(); if (!on || !root || !isOpen()) return; const w = !native && p.clientWidth >= TWO; if (w === wide) { if (wide) measure(); return; } closeMenu(); const f = root.activeElement, typing = f && side.contains(f) && f.matches('input, textarea') ? f : null; wide = w; if (formKey) formKey = JSON.stringify([...JSON.parse(formKey).slice(0, 3), wide]); marks(); bar(); arrange(); drawSide(); if (typing?.isConnected) typing.focus({ preventScroll: true }); if (wide && chosen !== null) see(rows().find(r => Number(r.dataset.uid) === chosen)); }
        function draw() {
            clearTimeout(soon); soon = 0; if (!on || !W) return;
            build(); if (!root) return;
            if (live && !(W.world_names || []).includes(name)) { live = null; name = ''; chosen = null; pane = ''; letGo(); } // (deleted or renamed)
            if (!live) books = true;
            wide = !native && isOpen() && panel().clientWidth >= TWO; arrange(); if (!isOpen()) { stale = true; return; }
            stale = false; closeMenu();
            const f = root.activeElement, had = !f || !all.contains(f) ? '' : f.closest('.list') ? 'list' : f.matches('.find, .trial, .sort') ? f.className : '', at_ = had && had !== 'list' && f.matches('input, textarea') ? [f.selectionStart, f.selectionEnd] : null, box = document.createDocumentFragment(), div = el('div'); box.append(div);
            if (native) { const l = el('div', 'line'); l.append(button('btn', Tx('Simple list'), () => setNative(false))); div.append(l); } else if (books) drawBooks(div); else drawList(div);
            all.replaceChildren(...div.childNodes); if (!native && !books) { marks(); bar(); } drawSide();
            if (had === 'list' && !all.hidden) focusRow(); else if (had) { const n = all.querySelector(`.${had}`); n?.focus({ preventScroll: true }); if (n && at_) try { n.setSelectionRange(...at_); } catch { /* a field without a cursor */ } }
        }
        const later = ms => { if (soon && ms) return; clearTimeout(soon); soon = setTimeout(draw, ms); };
        function build() {
            const at = document.querySelector('#wi-holder > #world_popup') || document.querySelector('#world_popup');
            if (!at || host?.isConnected) return;
            host = el('div'); host.setAttribute('data-stdesk-part', 'lore'); root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }); all = el('div', 'pane all'); side = el('div', 'pane side'); formKey = ''; form = null; root.append(el('style', '', CSS), all, side); at.before(host);
            all.addEventListener('click', x => {
                const r = x.target.closest?.('.e'); if (!r || x.target.closest('button, label, input, .grip')) return; if (r.dataset.book !== undefined) { choose(r.dataset.book); return; }
                const u = Number(r.dataset.uid); if (x.shiftKey) range(u); else if (x.ctrlKey || x.metaKey || many) pick(u); else { openEntry(u); if (wide) focusRow(); }
            });
            all.addEventListener('contextmenu', x => { const r = x.target.closest?.('.e'), e = r?.dataset.uid !== undefined && live?.entries?.[r.dataset.uid]; if (!e) return; x.preventDefault(); at = e.uid; if (picked.size && !picked.has(e.uid)) { letGo(); picks(); } entryMenu(r, e, [x.clientX, x.clientY]); });
            all.addEventListener('keydown', onKeys);
        }
        function setNative(v) {
            native = !!v; try { if (native) localStorage.setItem(NATIVE_KEY, '1'); else localStorage.removeItem(NATIVE_KEY); } catch { /* until the page is closed */ }
            form?.leave?.(); chosen = null; pane = ''; letGo(); books = !live; draw(); redrawTheirs(); // (SillyTavern's filter lets all through again, or only the one)
        }
        const escape = () => {
            if (!on || native || !isOpen()) return false;
            if (closeMenu(true)) return true;
            const inside = panel().contains(document.activeElement); if (!inside) return false;
            if (root.activeElement?.matches?.('.kin') && form?.escape?.()) return true;
            const theirs = document.querySelector('#world_popup')?.contains(document.activeElement), beside_ = theirs || side.contains(root.activeElement), what = beside();
            if (what === 'titles' || what === 'order' || pane === 'several') { leavePane(); return true; }
            if (what === 'all' && (beside_ || !wide)) { closeWhole(); return true; }
            if (picked.size || many) { letGo(); picks(); focusRow(); return true; }
            if (!wide && what) { back(); return true; } if (wide && beside_) { form?.leave?.(); at = chosen ?? at; focusRow(); return true; }
            if (trial !== null) { trial = tried = null; tryNo++; draw(); root.querySelector('.find')?.focus(); return true; }
            if (!books && (query || filter)) { query = filter = ''; draw(); root.querySelector('.find')?.focus(); return true; }
            if (books && live) { books = false; draw(); focusRow(); return true; }
            return false;
        };
        function hear() {
            const c = ctxOf(), src = c.eventSource, T = c.eventTypes || c.event_types, listen = (n, fn) => { if (!n) return; src.on(n, fn); offs.push(() => src.removeListener(n, fn)); };
            const dom = (t, type, fn, o) => { t.addEventListener(type, fn, o); offs.push(() => t.removeEventListener(type, fn, o)); };
            listen(T.WORLDINFO_UPDATED, (n, d) => {
                if (n === name && d === live) { dirty = false; return; }
                // Somebody else wrote this lorebook (the co-pilot, an extension): SillyTavern's form still holds the one before and would write it back
                if (n !== name || !live) { later(60); return; }
                const go = () => { if (on && name === n && live !== d) { dirty = false; W.showWorldEditor(n); } }, form = document.querySelector('#world_popup_entries_list');
                if (form?.contains(document.activeElement)) form.addEventListener('focusout', () => setTimeout(go, 0), { once: true }); else go();
            });
            listen(T.WORLD_INFO_ACTIVATED, l => { const m = new Map(); for (const e of l || []) { if (!m.has(e.world)) m.set(e.world, new Set()); m.get(e.world).add(Number(e.uid)); } last = { chat: String(ctxOf()?.chatId || ''), uids: m }; if (!books) later(300); });
            for (const t of [T.CHAT_CHANGED, T.WORLDINFO_SETTINGS_UPDATED, T.PERSONA_CHANGED]) listen(t, () => later(60));
            const box = $j()('#world_popup_entries_list'), wrote = (x, more) => { if (more?.noSave) return; dirty = true; if (chosen !== null) setTimeout(() => { if (on && chosen !== null) freshRow(chosen); }, 0); }; box.on('input change', wrote); offs.push(() => box.off('input change', wrote)); dom(box[0], 'click', e => { if (e.target?.closest?.('.menu_button, .killSwitch, [name="entryKillSwitch"]')) wrote(e); }, true);
            for (const t of ['copy', 'cut', 'paste']) dom(document, t, clipboard, true);
            const wideNow = new ResizeObserver(() => requestAnimationFrame(fit)); wideNow.observe(panel()); offs.push(() => wideNow.disconnect());
            // (nothing chosen any more: SillyTavern says it only with jQuery)
            const s = $j()(chooser()), none = () => { if (chooser().value === '') { flush(); live = null; name = ''; chosen = null; pane = ''; letGo(); books = true; later(0); } }; s.on('change', none); offs.push(() => s.off('change', none));
            const names = new MutationObserver(() => later(80)); names.observe(chooser(), { childList: true }); offs.push(() => names.disconnect());
            const o = new MutationObserver(() => { if (isOpen() && stale) draw(); else if (!isOpen()) closeMenu(); }); o.observe(panel(), { attributes: true, attributeFilter: ['class'] }); offs.push(() => o.disconnect());
            dom(window, 'pointerdown', e => { if (menu && !e.composedPath().includes(menu.box) && !e.composedPath().includes(menu.anchor)) closeMenu(); }, true); dom(panel(), 'scroll', () => closeMenu(), { passive: true, capture: true });
        }
        async function start() {
            try { [W, U, S, Pe, Fi] = await Promise.all([import('/scripts/world-info.js'), import('/scripts/utils.js'), import('/script.js'), import('/scripts/personas.js'), import('/scripts/world-info-character-filter.js').catch(() => null)]); } catch { W = null; return; }
            for (let i = 0; on && i < 1800 && !(S.settingsReady && Array.isArray(W.world_names)); i++) await new Promise(r => setTimeout(r, 100));
            if (!on || !W.worldInfoFilter || !W.worldInfoCache || !panel() || !chooser()) return;
            try { native = localStorage.getItem(NATIVE_KEY) === '1'; } catch { native = false; }
            typer = K()?.makeTyper?.() || null; E = kit.loreEntry({ el, button, guide: GUIDE, split: s => W.splitKeywordsAndRegexes(s).map(k => k.trim()).filter(Boolean), entry, apply, whole: openWhole, order: ordering = kit.loreOrder?.({ el, button, W, book: () => name, live: () => live, chosen: () => chosen, used: usedBooks, write: writeOrders, scroller: () => (wide ? side : scroller()) }) || null, arrange: openOrder }); hook(); hear(); kit.esc?.register('lore', 42, escape);
            const i = chooser().value; draw(); if (i !== '' && W.world_names[Number(i)]) W.showWorldEditor(W.world_names[Number(i)]); // (one is open already)
        }
        return {
            enable() { if (on) return; on = true; start(); },
            disable() {
                if (!on) return;
                form?.leave?.(); flush(); on = false; clearTimeout(soon); clearTimeout(tryTimer); clearTimeout(saidTimer); soon = 0; closeMenu(); kit.esc?.unregister('lore'); for (const f of offs.splice(0)) f(); clearTimeout(followTimer); host?.remove(); host = root = all = side = form = null; formKey = ''; const p = panel(); p?.classList.remove(ON, WIDE); document.querySelector('#wi-holder')?.style.removeProperty('--stdesk-lore-h'); p?.removeAttribute(VIEW);
                if (W && live) redrawTheirs(); live = null; name = ''; chosen = null; pane = ''; books = false; wide = false; held = null; letGo(); query = filter = ''; trial = tried = null; stale = true;
            },
            // The search goes to an entry: call it before SillyTavern opens the lorebook
            aim(n, uid) { if (!on || native || !W) return false; if (n === name && live) { openEntry(Number(uid)); if (wide) focusRow(); } else aim = { name: n, uid: Number(uid) }; return true; },
            reset() { if (on && native) setNative(false); },
            now: () => ({ name, view: view(), chosen, pane, wide, picked: [...picked], native, n: entries().length, dirty }),
        };
    };
})();
