// page/lore.js — a lorebook as a list one can read (Batch 32). Goes into the page with page/plus.js, which calls kit.lore(). The rules
// are in shared/lore.js, what is hidden of SillyTavern's in page/plus.css (#WorldInfo.stdesk-lore).
//
// Two things make one: this list shows the whole lorebook, SillyTavern's own form shows the entry one opens. SillyTavern draws what its
// filter lets through, and that is this one entry. Both work on the same object, SillyTavern's own, so neither overwrites the other;
// it is saved with SillyTavern's own function. An extension that takes over the panel hides #wi-holder, and this list with it.
(() => {
    const kit = window.__stDesktopPageKit, L = window.__stDesktopLore;
    if (!kit || kit.lore || !L) return;

    const PANEL = '#WorldInfo', ON = 'stdesk-lore', VIEW = 'data-stdesk-lore', NATIVE_KEY = 'stdesk-lore.native', GUIDE = 'ui-plus-lore';
    // The sorting is SillyTavern's own list: value → name
    const SORTS = [['13', 'My order'], ['0', 'Priority'], ['1', 'Name'], ['4', 'Size'], ['8', 'Order in the prompt']];
    // SillyTavern's own buttons; what else stands there is an extension's
    const THEIRS = new Set(['world_create_button', 'world_import_button', 'world_popup_export', 'world_popup_name_button', 'world_duplicate', 'world_popup_delete', 'world_popup_new', 'OpenAllWIEntries', 'CloseAllWIEntries', 'world_backfill_memos', 'world_apply_current_sorting', 'world_refresh']);
    const CSS = `
        :host { --fg: var(--SmartThemeBodyColor, #e8ebf0); --hi: var(--SmartThemeQuoteColor, #e18a24); --line: var(--SmartThemeBorderColor, #444); --soft: color-mix(in srgb, var(--fg) 9%, transparent); --back: oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); display: block; width: 100%; color: var(--fg); font-size: var(--mainFontSize, 15px); line-height: 1.35; text-align: start; }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: inherit; }
        .top { position: sticky; top: 0; z-index: 2; padding: 4px 2px 8px; background: var(--back); }
        .line { display: flex; align-items: center; gap: 8px; } .line + .line { margin-top: 8px; }
        .book { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 4px 12px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); } .book b { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; } .book::after { content: '▾'; opacity: 0.6; font-size: 0.8em; }
        .btn { flex: 0 0 auto; min-height: 38px; padding: 0 13px; border-radius: 9px; background: var(--soft); white-space: nowrap; } .btn:hover, .btn[aria-pressed="true"], .btn[aria-expanded="true"] { background: color-mix(in srgb, var(--fg) 17%, transparent); } .btn[aria-pressed="true"] { color: var(--hi); }
        .sq { width: 38px; padding: 0; text-align: center; }
        input[type="search"], textarea, select { min-width: 0; padding: 7px 11px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); color: inherit; font: inherit; } input[type="search"] { flex: 1 1 auto; width: 100%; height: 38px; } textarea { width: 100%; min-height: 62px; resize: vertical; }
        select { flex: 0 1 auto; height: 38px; max-width: 44%; padding: 6px 8px; } select option { background: var(--SmartThemeBlurTintColor, #171717); color: var(--fg); } input:focus, textarea:focus, select:focus { outline: none; border-color: var(--hi); }
        .use { display: block; margin: 5px 0 9px; padding: 1px 3px; font-size: 0.87em; opacity: 0.75; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 3px; } .use:hover { opacity: 1; }
        .chips { flex-wrap: wrap; gap: 6px; } .chip { padding: 3px 11px; border-radius: 14px; background: var(--soft); font-size: 0.87em; } .chip:hover { background: color-mix(in srgb, var(--fg) 17%, transparent); } .chip[aria-pressed="true"] { background: var(--hi); color: oklch(from var(--hi) clamp(0, (0.62 - l) * 1000, 1) 0 0); }
        .none, .hint { padding: 14px 6px; opacity: 0.75; } .hint { padding: 6px 3px 0; font-size: 0.87em; }
        .e { position: relative; display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto 30px; align-items: center; gap: 0 10px; min-height: 52px; padding: 5px 4px 5px 6px; border-radius: 9px; cursor: pointer; content-visibility: auto; contain-intrinsic-size: auto 52px; }
        .e:hover { background: var(--soft); } .e:focus-visible { outline: 2px solid var(--hi); outline-offset: -2px; } .e.now { background: color-mix(in srgb, var(--hi) 13%, transparent); } .e.lit { animation: lit 1.6s ease-out; } @keyframes lit { from { background: color-mix(in srgb, var(--hi) 34%, transparent); } }
        .t { min-width: 0; } .t b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; overflow-wrap: anywhere; font-weight: 500; } .t b.keys { font-style: italic; font-weight: 400; } .t small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.84em; opacity: 0.65; }
        .off .t, .off .dot, .off .size { opacity: 0.5; } .size { font-size: 0.87em; opacity: 0.6; font-variant-numeric: tabular-nums; } .came .t small { opacity: 1; color: var(--hi); }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #41c07a; } .dot.always { background: #4a8df0; } .dot.meaning { background: #b27cf0; }
        .sw { appearance: none; position: relative; flex: 0 0 auto; width: 32px; height: 19px; margin: 0; border-radius: 10px; background: color-mix(in srgb, var(--fg) 22%, transparent); cursor: pointer; } .sw::after { content: ''; position: absolute; left: 3px; top: 3px; width: 13px; height: 13px; border-radius: 50%; background: var(--fg); transition: transform 120ms ease; } .sw:checked { background: var(--hi); } .sw:checked::after { transform: translateX(13px); background: #fff; }
        .dots { width: 30px; height: 30px; border-radius: 7px; text-align: center; opacity: 0.6; } .dots:hover, .dots[aria-expanded="true"] { opacity: 1; background: color-mix(in srgb, var(--fg) 14%, transparent); }
        .mine .e { padding-left: 20px; } .grip { position: absolute; left: 0; top: 0; bottom: 0; width: 18px; display: grid; place-items: center; opacity: 0; cursor: grab; touch-action: none; } .grip::before { content: '⠿'; } .e:hover .grip, .e:focus .grip { opacity: 0.55; } .e.drag { opacity: 0.45; } .e.before::before, .e.after::before { content: ''; position: absolute; left: 0; right: 0; height: 2px; background: var(--hi); } .e.before::before { top: -1px; } .e.after::before { bottom: -1px; }
        .b { grid-template-columns: minmax(0, 1fr) auto; } .b .all { display: flex; align-items: center; gap: 8px; padding: 6px; font-size: 0.84em; cursor: pointer; } .b .all span { opacity: 0.65; }
        .menu { position: fixed; z-index: 20; min-width: 210px; max-width: min(330px, calc(100vw - 16px)); max-height: calc(100dvh - 16px); overflow-y: auto; padding: 6px; border: 1px solid var(--line); border-radius: 11px; background: var(--back); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45); font-size: 0.95em; }
        .menu button { display: flex; gap: 9px; width: 100%; padding: 7px 10px; border-radius: 7px; } .menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--soft); outline: none; } .menu button:disabled { opacity: 0.45; cursor: default; } .menu button::before { content: attr(data-mark); flex: 0 0 1em; color: var(--hi); } .menu small { display: block; opacity: 0.65; } .menu hr { margin: 5px 8px; border: 0; border-top: 1px solid var(--line); } .menu .plain::before { display: none; }
        .said { position: sticky; bottom: 8px; z-index: 3; display: flex; align-items: center; justify-content: space-between; gap: 14px; margin: 8px auto 0; width: fit-content; max-width: 100%; padding: 8px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--back); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4); } .said button { color: var(--hi); font-weight: 600; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const K = () => window.__stDesktopListKeys;

    kit.lore = () => {
        let on = false, W = null, U = null, S = null, Pe = null, Fi = null, host = null, root = null, menu = null, typer = null;
        let name = '', live = null, known = new Set(), dirty = false, recent = []; // the lorebook that is open: SillyTavern's own object
        let view = 'list', chosen = null, aim = null, query = '', filter = '', trial = null, tried = null, tryNo = 0, tryTimer = 0, at = null, place = 0, stale = true, soon = 0, last = { chat: '', uids: new Map() }, native = false, bookQuery = '', saidTimer = 0;
        const offs = [];
        const $j = () => window.jQuery, panel = () => document.querySelector(PANEL), isOpen = () => !!panel()?.classList.contains('openDrawer'), chooser = () => document.querySelector('#world_editor_select');
        const entries = () => Object.values(live?.entries || {}).filter(e => e && typeof e === 'object' && !Array.isArray(e));

        // ---- SillyTavern's object and its form ----
        const note = (n, d) => { if (!d?.entries) return; recent = [{ n, d }, ...recent.filter(r => r.d !== d)].slice(0, 12); };
        // SillyTavern draws a lorebook: these are all its entries, before the filter
        function seen(arr) {
            const mine = d => (arr.length ? d?.entries?.[arr[0].uid] === arr[0] : !!d?.entries && !Object.keys(d.entries).length);
            const r = mine(live) ? null : recent.find(x => mine(x.d));
            if (r) {
                flush();
                const other = r.n !== name; name = r.n; live = r.d; known = new Set(arr.map(e => e.uid));
                if (other) { chosen = null; query = filter = ''; trial = tried = null; at = null; place = 0; view = 'list'; }
                if (aim && (!aim.name || aim.name === name)) { if (known.has(aim.uid)) { chosen = aim.uid; view = 'entry'; unfoldSoon(); } aim = null; }
                else if (view === 'books') view = 'list'; else if (view === 'entry' && chosen !== null) unfoldSoon();
            } else if (live) {
                // (made or copied in SillyTavern's form: that is the one to see now)
                const fresh = arr.find(e => !known.has(e.uid)); known = new Set(arr.map(e => e.uid));
                if (fresh) { chosen = fresh.uid; view = 'entry'; unfoldSoon(); }
            }
            if (chosen !== null && !known.has(chosen)) { chosen = null; if (view === 'entry') view = 'list'; }
            later(0);
        }
        function hook() {
            const f = W.worldInfoFilter, cache = W.worldInfoCache, plain = Object.getPrototypeOf(f).applyFilters, map = Object.getPrototypeOf(cache);
            f.applyFilters = function (arr, o) { if (!on || native || !Array.isArray(arr)) return plain.call(this, arr, o); try { seen(arr); } catch (e) { console.warn('[SillyTavern+] lorebook:', e); return plain.call(this, arr, o); } return chosen === null ? [] : arr.filter(e => e.uid === chosen); };
            cache.get = function (k) { const v = map.get.call(this, k); note(k, v); return v; };
            cache.set = function (k, v) { note(k, v); return map.set.call(this, k, v); };
            offs.push(() => { delete f.applyFilters; delete cache.get; delete cache.set; recent = []; });
        }
        const redrawTheirs = () => { try { W.worldInfoFilter.onDataChanged(); } catch { /* no lorebook open yet */ } };
        function save() { if (!live) return; dirty = true; W.saveWorldInfo(name, live); }
        // SillyTavern saves a second later, and only the last lorebook that asked: one that is left is saved at once
        function flush() { if (dirty && live && name) W.saveWorldInfo(name, live, true); dirty = false; }
        const orig = (e, key, v) => W.setWIOriginalDataValue(live, e.uid, key, v);

        // ---- What one does with an entry ----
        function toggle(e, v = !!e.disable) { e.disable = !v; orig(e, 'enabled', v); save(); }
        function setKind(e, k) { e.constant = k === 'always'; e.vectorized = k === 'meaning'; orig(e, 'constant', e.constant); orig(e, 'extensions.vectorized', e.vectorized); save(); draw(); }
        function add() {
            if (!live) return;
            const e = W.createWorldInfoEntry(name, live); if (!e) return;
            e.displayIndex = Math.min(0, ...entries().map(x => Number(x.displayIndex) || 0)) - 1;
            known.add(e.uid); query = filter = ''; trial = tried = null; save(); openEntry(e.uid, true);
        }
        function copy(e) {
            const n = W.duplicateWorldInfoEntry(live, e.uid); if (!n) return;
            known.add(n.uid); at = n.uid; save(); draw(); light(n.uid);
        }
        function remove(e) {
            const was = live, book = name, saved = Array.isArray(live.originalData?.entries) ? [...live.originalData.entries] : null, next = shownNow().map(x => x.uid), i = next.indexOf(e.uid);
            delete live.entries[e.uid]; W.deleteWIOriginalDataValue(live, e.uid); known.delete(e.uid); if (chosen === e.uid) { chosen = null; view = 'list'; redrawTheirs(); }
            at = next[i + 1] ?? next[i - 1] ?? null; save(); draw(); focusRow();
            say(`“${L.nameOf(e).text.slice(0, 40)}” deleted.`, () => {
                if (live !== was || name !== book || live.entries[e.uid]) return;
                live.entries[e.uid] = e; if (saved) live.originalData.entries = saved; known.add(e.uid); at = e.uid; save(); draw(); light(e.uid);
            });
        }
        function order(uids) { uids.forEach((u, i) => { const e = live.entries[u]; if (!e || e.displayIndex === i) return; e.displayIndex = i; orig(e, 'extensions.display_index', i); }); save(); draw(); }

        // ---- SillyTavern's form for one entry ----
        const theirNode = uid => document.querySelector(`#world_popup_entries_list [uid="${uid}"]`);
        async function unfold(uid) {
            let n = null; for (let i = 0; i < 80 && !(n = theirNode(uid)); i++) await new Promise(r => setTimeout(r, 25));
            const c = n?.querySelector('.inline-drawer-content'); if (!n || !c || getComputedStyle(c).display !== 'none' || chosen !== uid) return n;
            const $ = $j(), was = $.fx.off; $.fx.off = true; try { n.querySelector('.inline-drawer-toggle')?.click(); } finally { setTimeout(() => { $.fx.off = was; }, 60); }
            return n;
        }
        const unfoldSoon = () => { const u = chosen; setTimeout(() => unfold(u), 0); };
        async function openEntry(uid, fresh = false) {
            if (!live?.entries?.[uid]) return;
            if (view === 'list') place = scroller()?.scrollTop || 0;
            at = chosen = uid; view = 'entry'; redrawTheirs(); draw(); scroller()?.scrollTo(0, 0);
            const n = await unfold(uid); if (chosen !== uid) return;
            if (fresh) n?.querySelector('textarea[name="comment"]')?.focus(); else root?.querySelector('.back')?.focus({ preventScroll: true });
        }
        function back() { chosen = null; view = 'list'; redrawTheirs(); draw(); scroller()?.scrollTo(0, place); focusRow(); }
        const scroller = () => { for (let p = host?.parentElement; p && p !== document.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return panel(); };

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
            const one = (now, mine) => (now && !mine ? `Instead of “${now}”` : '');
            openMenu(anchor, [
                { text: 'Everywhere', mark: u.all, run: set(() => useAll(n, !u.all)) },
                p && { text: `With ${p.name}`, mark: u.card || u.person, off: u.card || S.menu_type === 'create', small: u.card ? 'Its own lorebook, chosen in the character' : '', run: set(() => usePerson(n, !u.person)) },
                c?.chatId && { text: 'In this chat', mark: u.chat, small: one(chat, u.chat), run: set(() => useChat(n, !u.chat)) },
                c?.powerUserSettings?.personas?.[Pe.user_avatar] && { text: `With you, as ${c.name1}`, mark: u.you, small: one(you, u.you), run: set(() => useYou(n, !u.you)) },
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
        function openMenu(anchor, items, point) {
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
            box.addEventListener('keydown', e => { const l = [...box.querySelectorAll('button:not(:disabled)')], i = l.indexOf(root.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key]; if (to === undefined) return; e.preventDefault(); e.stopPropagation(); l.at(to % l.length)?.focus(); });
            box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
        }
        function say(text, run) {
            clearTimeout(saidTimer); root?.querySelector('.said')?.remove(); if (!root) return;
            const s = el('div', 'said'); s.setAttribute('role', 'status'); s.append(el('span', '', text)); const gone = () => s.remove();
            if (run) s.append(button('', 'Undo', () => { gone(); run(); })); root.append(s); saidTimer = setTimeout(gone, run ? 10000 : 4000);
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
            openMenu(anchor, [go('Rename', 'world_popup_name_button'), go('Duplicate', 'world_duplicate'), go('Export', 'world_popup_export'), '-', go('Give titles to those without', 'world_backfill_memos', !entries().some(e => !String(e.comment || '').trim() && e.key?.length)), go('Make this the order in the prompt …', 'world_apply_current_sorting'), '-', ...foreign(), '-', { text: "SillyTavern's own list", run: () => setNative(true) }, '-', go('Delete lorebook …', 'world_popup_delete')]);
        }
        function entryMenu(anchor, e, point) {
            const k = L.kindOf(e), hint = id => K()?.keyHint?.(id);
            openMenu(anchor, [{ text: 'Edit', mark: null, run: () => openEntry(e.uid) }, '-', ...Object.entries(L.KINDS).map(([id, text]) => ({ text, mark: id === k, run: () => setKind(e, id) })), '-', { text: 'Duplicate', small: hint('duplicate'), run: () => copy(e) }, { text: 'Delete', small: hint('delete'), run: () => remove(e) }], point);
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
        const canDrag = () => sortNow() === '13' && !query.trim() && !filter && trial === null;
        function rowOf(e, drag) {
            const n = L.nameOf(e), t = tried?.says.get(e.uid), row = el('div', `e${e.disable ? ' off' : ''}${t?.came ? ' came' : ''}`), sw = el('input', 'sw'), dot = el('i', `dot ${L.kindOf(e)}`), text = el('div', 't'), size = L.sizeOf(e);
            row.dataset.uid = e.uid; row.dataset.guide = GUIDE; row.tabIndex = -1; row.setAttribute('role', 'option');
            sw.type = 'checkbox'; sw.checked = !e.disable; sw.tabIndex = -1; sw.dataset.guide = GUIDE; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', `${n.text}: on`);
            sw.addEventListener('click', x => x.stopPropagation()); sw.addEventListener('change', () => { toggle(e, sw.checked); row.classList.toggle('off', !sw.checked); counts(); });
            dot.title = L.KINDS[L.kindOf(e)]; text.append(el('b', n.own ? '' : 'keys', n.text), el('small', '', t?.says || bits.get(e) || L.underOf(e)));
            const s = el('span', 'size', size ? String(size) : ''); s.title = `About ${size} tokens`;
            row.append(sw, dot, text, s, button('dots', '⋯', x => { x.stopPropagation(); entryMenu(x.currentTarget, e); }, 'More')); row.lastChild.tabIndex = -1;
            if (drag) { const g = el('span', 'grip'); g.addEventListener('pointerdown', x => dragRow(x, row, e)); g.addEventListener('click', x => x.stopPropagation()); row.append(g); }
            return row;
        }
        function dragRow(x, row, e) {
            if (x.button) return; x.preventDefault(); x.stopPropagation(); const g = x.currentTarget, sc = scroller(); let to = null, over = null, timer = 0, y = x.clientY, px = x.clientX;
            const clear = () => { over?.classList.remove('before', 'after'); over = null; };
            const look = () => { clear(); const r = root.elementFromPoint(px, y)?.closest?.('.e'); to = undefined; if (!r || r === row) return; const b = r.getBoundingClientRect(), low = y > b.top + b.height / 2; over = r; r.classList.add(low ? 'after' : 'before'); const next = low ? r.nextElementSibling : r; to = next?.classList.contains('e') ? Number(next.dataset.uid) : null; };
            const move = m => { y = m.clientY; px = m.clientX; look(); };
            // (near the edge the list goes on by itself)
            timer = setInterval(() => { const b = sc.getBoundingClientRect(), d = y < b.top + 110 ? -14 : y > b.bottom - 50 ? 14 : 0; if (d) { sc.scrollBy(0, d); look(); } }, 30);
            const end = m => { clearInterval(timer); g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); row.classList.remove('drag'); clear(); if (m.type === 'pointerup' && to !== undefined && to !== e.uid) { at = e.uid; order(L.moved(shownNow().map(k => k.uid), e.uid, to)); light(e.uid); } };
            to = undefined; row.classList.add('drag'); try { g.setPointerCapture(x.pointerId); } catch { /* already up */ } g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
        }
        const rows = () => [...(root?.querySelectorAll('.list .e') || [])];
        function focusRow(i) { const l = rows(); if (!l.length) return; const k = i ?? l.findIndex(r => Number(r.dataset.uid) === at), r = l[k < 0 ? 0 : k]; for (const x of l) x.tabIndex = x === r ? 0 : -1; if (r.dataset.uid !== undefined) at = Number(r.dataset.uid); r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); }
        function light(uid) { const r = rows().find(x => Number(x.dataset.uid) === uid); if (!r) return; r.scrollIntoView({ block: 'nearest' }); r.classList.add('lit'); setTimeout(() => r.classList.remove('lit'), 1700); }
        function onKeys(x) {
            const r = x.target.closest?.('.e'); if (!r || x.target !== r) return;
            const l = rows(), i = l.indexOf(r), book = r.dataset.book, e = book === undefined ? live?.entries?.[r.dataset.uid] : null;
            if (x.altKey && !x.ctrlKey && e && canDrag() && (x.key === 'ArrowUp' || x.key === 'ArrowDown')) { x.preventDefault(); x.stopPropagation(); const u = shownNow().map(k => k.uid), k = u.indexOf(e.uid); if (x.key === 'ArrowUp' ? k > 0 : k < u.length - 1) { at = e.uid; order(L.moved(u, e.uid, x.key === 'ArrowUp' ? u[k - 1] : u[k + 2] ?? null)); focusRow(); } return; }
            if (e && K()?.menuKey?.(x)) { x.preventDefault(); x.stopPropagation(); const b = r.getBoundingClientRect(); entryMenu(r, e, [b.left + 60, b.top + 34]); return; }
            const what = typer?.busy(x.timeStamp) && x.key === ' ' ? 'type' : K()?.listKey?.(x) || ''; if (!what) return;
            const done = () => { x.preventDefault(); x.stopPropagation(); };
            if (K().moves(what)) { done(); focusRow(K().jump(what, i, l.length, Math.max(1, Math.floor((panel()?.clientHeight || 600) / 56) - 1))); }
            else if (what === 'open') { done(); r.click(); } else if (what === 'toggle') { done(); r.querySelector('.sw')?.click(); } else if (what === 'delete' && e) { done(); remove(e); } else if (what === 'duplicate' && e) { done(); copy(e); } else if (what === 'rename' && e) { done(); openEntry(e.uid, true); }
            else if (what === 'type') { done(); const k = typer?.type(x.key, l.map(y => y.querySelector('b').textContent), i, x.timeStamp); if (k >= 0) focusRow(k); } else if (what === 'held') done();
        }
        function counts(all0 = root) {
            const box = all0?.querySelector('.chips'); if (!box) return;
            const all = entries(), u = usedNow(); box.replaceChildren();
            for (const [id, text] of L.FILTERS) {
                const n = all.filter(e => L.passes(e, id, u)).length;
                // (a filter that changes nothing isn't there)
                if ((!n || (n === all.length && id !== 'used')) && filter !== id) continue;
                const b = button('chip', `${text} ${n}`, () => { filter = filter === id ? '' : id; draw(); root.querySelector(`.chip[data-id="${id}"]`)?.focus(); }); b.dataset.id = id; b.setAttribute('aria-pressed', String(filter === id)); box.append(b);
            }
            box.hidden = !box.childNodes.length;
        }
        function drawList(box) {
            const top = el('div', 'top'), l1 = el('div', 'line'), l2 = el('div', 'line'), chips = el('div', 'line chips'), all = entries();
            const book = button('book', '', () => { view = 'books'; bookQuery = ''; draw(); root.querySelector('.find')?.focus(); }, 'Choose a lorebook'); book.append(el('b', '', name)); book.title = name;
            l1.append(book, button('btn', '+ Entry', add), button('btn sq more', '⋯', x => bookMenu(x.currentTarget), 'More'));
            const use = button('use', L.usedWords(uses(name), { person: person()?.name }), x => usesMenu(x.currentTarget, name), 'Where it is used');
            const test = button('btn', 'Try', () => { trial = trial === null ? '' : null; tried = null; tryNo++; draw(); root.querySelector(trial === null ? '.find' : '.trial')?.focus(); }, 'Type a sentence and see which entries come'); test.setAttribute('aria-pressed', String(trial !== null)); test.removeAttribute('aria-label');
            top.append(l1, use);
            if (trial !== null) {
                const t = el('textarea', 'trial'); t.placeholder = 'Type a sentence as if it stood in the chat'; t.value = trial; t.dataset.guide = GUIDE; t.setAttribute('aria-label', 'A sentence to try');
                t.addEventListener('input', () => { trial = t.value; clearTimeout(tryTimer); tryTimer = setTimeout(runTrial, 250); }); l2.append(t, test); top.append(l2);
                if (tried) top.append(el('div', 'hint', `${tried.n === 1 ? '1 entry comes' : `${tried.n || 'No'} entries come`}.${tried.inUse ? '' : " This lorebook isn't in use: tried as if it were."}`));
            } else if (all.length) {
                const f = el('input', 'find'); f.type = 'search'; f.placeholder = 'Find'; f.title = 'Finds in titles, keywords and texts'; f.value = query; f.dataset.guide = GUIDE; f.setAttribute('aria-label', f.title); f.addEventListener('input', () => { query = f.value; fill(); });
                f.addEventListener('keydown', x => { if (x.key === 'ArrowDown') { x.preventDefault(); focusRow(0); } });
                const s = el('select', 'sort'), v = sortNow(), theirs = document.querySelector('#world_info_sort_order'); s.dataset.guide = GUIDE; s.setAttribute('aria-label', 'Sort');
                for (const [k, text] of SORTS.some(x => x[0] === v) ? SORTS : [...SORTS, [v, theirs?.selectedOptions[0]?.textContent.trim() || v]]) { const o = el('option', '', text); o.value = k; o.selected = k === v; s.append(o); }
                s.addEventListener('change', () => { setSort(s.value); root.querySelector('.sort')?.focus(); }); l2.append(f, s, test); top.append(l2, chips);
            }
            const list = el('div', 'list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', name); box.append(top, list); fill(box); counts(box);
        }
        function fill(box = root.querySelector('.all')) {
            const list = box.querySelector('.list'), l = shownNow(), drag = canDrag(); list.classList.toggle('mine', drag);
            if (!l.length) { list.replaceChildren(el('div', 'none', entries().length ? 'Nothing found.' : 'Nothing in it yet.')); return; }
            const some = document.createDocumentFragment(); for (const e of l) some.append(rowOf(e, drag)); list.replaceChildren(some);
            (list.querySelector(`.e[data-uid="${at}"]`) || list.firstChild).tabIndex = 0;
        }
        function drawBooks(box) {
            const top = el('div', 'top'), l1 = el('div', 'line'), l2 = el('div', 'line'), list = el('div', 'list'), all = W.world_names || [];
            const f = el('input', 'find'); f.type = 'search'; f.placeholder = 'Find a lorebook'; f.value = bookQuery; f.dataset.guide = GUIDE; f.setAttribute('aria-label', f.placeholder);
            if (live) l1.append(button('btn sq back', '‹', () => { view = 'list'; draw(); focusRow(); }, 'Back'));
            l1.append(f); const go = (text, id) => { const run = theirButton(id); if (run) l2.append(button('btn', text, run)); }; go('+ Lorebook', 'world_create_button'); go('Import', 'world_import_button'); if (!live) l2.append(button('btn sq', '⋯', x => openMenu(x.currentTarget, [...foreign(), '-', { text: "SillyTavern's own list", run: () => setNative(true) }]), 'More')); top.append(l1, l2);
            const put = () => {
                const q = bookQuery.trim().toLowerCase(), info = new Map(all.map(n => [n, uses(n)])), any = u => Object.values(u).some(Boolean);
                const l = all.filter(n => n.toLowerCase().includes(q)).sort((a, b) => Number(any(info.get(b))) - Number(any(info.get(a)))); // (those in use first, SillyTavern's order otherwise)
                list.replaceChildren(...(l.length ? l.map(n => {
                    const u = info.get(n), row = el('div', `e b${n === name ? ' now' : ''}`), t = el('div', 't'), lab = el('label', 'all'), sw = el('input', 'sw');
                    row.dataset.book = n; row.dataset.guide = GUIDE; row.tabIndex = -1; row.setAttribute('role', 'option'); t.append(el('b', '', n), el('small', '', L.usedWords(u, { person: person()?.name })));
                    sw.type = 'checkbox'; sw.checked = u.all; sw.tabIndex = -1; sw.dataset.guide = GUIDE; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', `${n}: used everywhere`); lab.append(el('span', '', 'Everywhere'), sw);
                    lab.addEventListener('click', x => x.stopPropagation()); sw.addEventListener('change', () => { useAll(n, sw.checked); t.lastChild.textContent = L.usedWords(uses(n), { person: person()?.name }); });
                    row.append(t, lab); return row;
                }) : [el('div', 'none', all.length ? 'Nothing found.' : 'No lorebooks yet.')]));
                const first = list.querySelector('.e'); if (first) first.tabIndex = 0;
            };
            f.addEventListener('input', () => { bookQuery = f.value; put(); }); f.addEventListener('keydown', x => { if (x.key === 'ArrowDown') { x.preventDefault(); focusRow(0); } else if (x.key === 'Enter' && !x.isComposing) list.querySelector('.e')?.click(); });
            list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Lorebooks'); put(); box.append(top, list);
        }
        function choose(n) {
            const s = chooser(), i = (W.world_names || []).indexOf(n); if (!s || i < 0) return;
            if (n === name && live) { view = 'list'; draw(); return; }
            $j()(s).val(String(i)).trigger('change');
        }
        function drawEntry(box) {
            const top = el('div', 'top'), l1 = el('div', 'line'), l = shownNow().map(e => e.uid), i = l.indexOf(chosen), go = d => { const u = l[i + d]; if (u !== undefined) openEntry(u); };
            const b = button('btn back', '‹ List', back), up = button('btn sq', '↑', () => go(-1), 'The entry above'), down = button('btn sq', '↓', () => go(1), 'The entry below'), where = el('span', 'use', i < 0 ? '' : `${i + 1} of ${l.length}`); where.style.cssText = 'flex:1 1 auto;text-decoration:none'; up.disabled = i <= 0; down.disabled = i < 0 || i >= l.length - 1;
            l1.append(b, where, up, down); top.append(l1); box.append(top);
        }
        function draw() {
            clearTimeout(soon); soon = 0; if (!on || !W) return;
            build(); if (!root) return;
            if (live && !(W.world_names || []).includes(name)) { live = null; name = ''; chosen = null; view = 'books'; } // (deleted or renamed)
            if (!live && view !== 'books') view = 'books';
            const p = panel(); p.classList.toggle(ON, !native); p.setAttribute(VIEW, native ? 'native' : view); if (!isOpen()) { stale = true; return; }
            stale = false; closeMenu();
            const had = root.activeElement?.closest?.('.list') ? 'list' : '', box = el('div', 'all'), theirBox = document.querySelector('#world_popup');
            if (native) { const l = el('div', 'line'); l.append(button('btn', 'Simple list', () => setNative(false))); box.append(l); } else if (view === 'books') drawBooks(box); else if (view === 'entry') drawEntry(box); else drawList(box);
            box.addEventListener('click', x => { const r = x.target.closest?.('.e'); if (!r || x.target.closest('button, label, input, .grip')) return; if (r.dataset.book !== undefined) choose(r.dataset.book); else openEntry(Number(r.dataset.uid)); });
            box.addEventListener('contextmenu', x => { const r = x.target.closest?.('.e'), e = r?.dataset.uid !== undefined && live?.entries?.[r.dataset.uid]; if (!e) return; x.preventDefault(); at = e.uid; entryMenu(r, e, [x.clientX, x.clientY]); });
            box.addEventListener('keydown', onKeys);
            root.querySelector('.all')?.remove(); root.prepend(box); if (theirBox) theirBox.inert = false;
            if (had && view === 'list') focusRow();
        }
        const later = ms => { if (soon && ms) return; clearTimeout(soon); soon = setTimeout(draw, ms); };
        function build() {
            const at = document.querySelector('#wi-holder > #world_popup') || document.querySelector('#world_popup');
            if (!at || host?.isConnected) return;
            host = el('div'); host.setAttribute('data-stdesk-part', 'lore'); root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }); root.append(el('style', '', CSS)); at.before(host);
        }
        function setNative(v) {
            native = !!v; try { if (native) localStorage.setItem(NATIVE_KEY, '1'); else localStorage.removeItem(NATIVE_KEY); } catch { /* until the page is closed */ }
            chosen = null; view = 'list'; draw(); redrawTheirs(); // (SillyTavern's filter lets all through again, or only the one)
        }
        const escape = () => {
            if (!on || native || !isOpen()) return false;
            if (closeMenu(true)) return true;
            const inside = panel().contains(document.activeElement); if (!inside) return false;
            if (view === 'entry') { back(); return true; }
            if (trial !== null) { trial = tried = null; tryNo++; draw(); root.querySelector('.find')?.focus(); return true; }
            if (view === 'list' && (query || filter)) { query = filter = ''; draw(); root.querySelector('.find')?.focus(); return true; }
            if (view === 'books' && live) { view = 'list'; draw(); focusRow(); return true; }
            return false;
        };
        function hear() {
            const c = ctxOf(), src = c.eventSource, T = c.eventTypes || c.event_types, listen = (n, fn) => { if (!n) return; src.on(n, fn); offs.push(() => src.removeListener(n, fn)); };
            const dom = (t, type, fn, o) => { t.addEventListener(type, fn, o); offs.push(() => t.removeEventListener(type, fn, o)); };
            listen(T.WORLDINFO_UPDATED, (n, d) => {
                if (n === name && d === live) { dirty = false; return; }
                // Somebody else wrote this lorebook (the co-pilot, an extension): SillyTavern's form still holds the one before and would write it back
                if (n !== name || !live) { later(60); return; }
                const go = () => { if (on && name === n && live !== d) { if (chosen !== null) aim = { name: n, uid: chosen }; const v = view; dirty = false; W.showWorldEditor(n).then(() => { if (v !== 'entry') view = v; }); } }, form = document.querySelector('#world_popup_entries_list');
                if (form?.contains(document.activeElement)) form.addEventListener('focusout', () => setTimeout(go, 0), { once: true }); else go();
            });
            listen(T.WORLD_INFO_ACTIVATED, l => { const m = new Map(); for (const e of l || []) { if (!m.has(e.world)) m.set(e.world, new Set()); m.get(e.world).add(Number(e.uid)); } last = { chat: String(ctxOf()?.chatId || ''), uids: m }; if (view === 'list') later(300); });
            for (const t of [T.CHAT_CHANGED, T.WORLDINFO_SETTINGS_UPDATED, T.PERSONA_CHANGED]) listen(t, () => later(60));
            const box = $j()('#world_popup_entries_list'), wrote = () => { dirty = true; }; box.on('input change', wrote); offs.push(() => box.off('input change', wrote)); dom(box[0], 'click', e => { if (e.target?.closest?.('.menu_button, .killSwitch, [name="entryKillSwitch"]')) dirty = true; }, true);
            // (nothing chosen any more: SillyTavern says it only with jQuery)
            const s = $j()(chooser()), none = () => { if (chooser().value === '') { flush(); live = null; name = ''; chosen = null; view = 'books'; later(0); } }; s.on('change', none); offs.push(() => s.off('change', none));
            const names = new MutationObserver(() => later(80)); names.observe(chooser(), { childList: true }); offs.push(() => names.disconnect());
            const o = new MutationObserver(() => { if (isOpen() && stale) draw(); else if (!isOpen()) closeMenu(); }); o.observe(panel(), { attributes: true, attributeFilter: ['class'] }); offs.push(() => o.disconnect());
            dom(window, 'pointerdown', e => { if (menu && !e.composedPath().includes(menu.box) && !e.composedPath().includes(menu.anchor)) closeMenu(); }, true); dom(panel(), 'scroll', () => closeMenu(), { passive: true, capture: true });
        }
        async function start() {
            try { [W, U, S, Pe, Fi] = await Promise.all([import('/scripts/world-info.js'), import('/scripts/utils.js'), import('/script.js'), import('/scripts/personas.js'), import('/scripts/world-info-character-filter.js').catch(() => null)]); } catch { W = null; return; }
            for (let i = 0; on && i < 1800 && !(S.settingsReady && Array.isArray(W.world_names)); i++) await new Promise(r => setTimeout(r, 100));
            if (!on || !W.worldInfoFilter || !W.worldInfoCache || !panel() || !chooser()) return;
            try { native = localStorage.getItem(NATIVE_KEY) === '1'; } catch { native = false; }
            typer = K()?.makeTyper?.() || null; hook(); hear(); kit.esc?.register('lore', 42, escape);
            const i = chooser().value; draw(); if (i !== '' && W.world_names[Number(i)]) W.showWorldEditor(W.world_names[Number(i)]); // (one is open already)
        }
        return {
            enable() { if (on) return; on = true; start(); },
            disable() {
                if (!on) return;
                flush(); on = false; clearTimeout(soon); clearTimeout(tryTimer); clearTimeout(saidTimer); soon = 0; closeMenu(); kit.esc?.unregister('lore'); for (const f of offs.splice(0)) f(); host?.remove(); host = root = null; const p = panel(); p?.classList.remove(ON); p?.removeAttribute(VIEW);
                if (W && live) redrawTheirs(); live = null; name = ''; chosen = null; view = 'list'; query = filter = ''; trial = tried = null; stale = true;
            },
            // The search goes to an entry: call it before SillyTavern opens the lorebook
            aim(n, uid) { if (!on || native) return; if (n === name && live) { openEntry(Number(uid)); return; } aim = { name: n, uid: Number(uid) }; },
            reset() { if (on && native) setNative(false); },
            now: () => ({ name, view, chosen, native, n: entries().length, dirty }),
        };
    };
})();
