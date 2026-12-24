// page/promptversions.js — versions of a prompt (V1): one row, one text sent, the others wait behind a small branch.
// Goes into the page with page/prompteditor.js (pagekit.js readPart), which calls kit.promptVersions(api). SillyTavern's
// own list (page/promptmgr.js) shows the same branch and uses the same functions. Where they are kept, and the rules:
// shared/promptversions.js.
(() => {
    const kit = window.__stDesktopPageKit, V = window.__stDesktopPromptVersions, PG = window.__stDesktopPromptGraph;
    if (!kit || kit.promptVersions || !V) return;

    const LOOK = `
        .nm { display: flex; align-items: center; gap: 6px; min-width: 0; } .nm .name { flex: 1 1 auto; }
        .branch { flex: 0 0 auto; height: 24px; padding: 0 7px; border-radius: 7px; font-size: 12px; opacity: 0.68; font-variant-numeric: tabular-nums; white-space: nowrap; } .branch i { font-size: 11px; margin-right: 5px; }
        .branch:hover, .branch[aria-expanded="true"] { opacity: 1; background: var(--soft); }
        .end { display: grid; align-items: center; justify-items: end; } .end > * { grid-area: 1 / 1; }
        .rowmore { width: 30px; height: 28px; visibility: hidden; }
        .row:hover .rowmore, .row:focus-within .rowmore { visibility: visible; } .row:hover .tok, .row:focus-within .tok { visibility: hidden; }
        .vers { flex: 0 0 auto; display: flex; align-items: center; gap: 2px; padding: 0 12px 4px 10px; font-size: 13px; }
        .vers .ico { width: 26px; height: 26px; font-size: 11px; }
        .vname { min-width: 0; height: 26px; padding: 0 7px; border: 1px solid transparent; border-radius: 7px; background: none; outline: none; field-sizing: content; max-width: 50%; } .vname:not(:read-only):hover { background: var(--soft); } .vname:focus { border-color: var(--hot); }
        .peek { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin: 0; padding: 8px 18px 18px; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; opacity: 0.78; }
        .menu .line { display: flex; align-items: center; } .menu .line .item { flex: 1 1 auto; min-width: 0; width: auto; } .menu .imore { width: 28px; height: 28px; opacity: 0.45; font-size: 12px; } .menu .imore:hover, .menu .imore:focus-visible { opacity: 1; }
        .menu input { width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--hot); border-radius: 7px; background: var(--soft); color: inherit; font: inherit; outline: none; }
    `;

    // api: what the prompt editor lends (see enable() there)
    kit.promptVersions = api => {
        const { btn, icon } = api, warned = new Set();
        const ext = () => api.settings()?.extensions;
        const all = () => V.versionsIn(ext(), api.prompts());
        const of = id => { const p = api.promptOf(id); return p ? V.versionsIn(ext(), [p])[id] || null : null; };
        const full = p => ({ ...p, content: api.body(p) });
        // NemoPresetExt can keep long texts in files of its own, the prompt only has a hint (nemoPromptBody). They are
        // fetched before anything is done with them: a hint in a version would be nobody's when the preset is shared.
        async function fetched(list, run) {
            const closed = api.closed();
            try {
                const texts = await Promise.all(list.map(p => window.NemoColdPrompts.readBody(p)));
                if (list.some(p => api.promptOf(p.identifier) !== p) || api.closed() !== closed) return; // (another preset, or the window was opened or closed: not what was asked any more)
                if (texts.some(t => typeof t !== 'string')) throw new Error('no text');
                list.forEach((p, i) => { p.content = texts[i]; delete p.nemoPromptBody; });
            } catch { api.say('NemoPresetExt could not load the text of this prompt.'); return; }
            return run();
        }
        const withText = (ids, run) => { const list = ids.map(api.promptOf).filter(p => p?.nemoPromptBody); return list.length ? fetched(list, run) : run(); };
        const nameIn = (rec, vid) => rec?.list.find(v => v.id === vid)?.name || '';
        const put = (id, rec) => { api.settings().extensions = V.withVersion(ext(), id, rec); };
        const show = (id, r) => { const list = api.prompts(), i = list.findIndex(p => p?.identifier === id); if (r.prompt !== list[i]) { list[i] = r.prompt; api.fresh(); } put(id, r.record); };
        const allowed = ids => ids.filter(id => { const p = api.promptOf(id); return p && !p.marker && api.canEdit(p); });

        // ---- For Undo ----
        // (with the order of what is kept there: another one would look like a change that isn't saved)
        const shot = () => ({ kept: ext()?.[V.KEY], keys: Object.keys(ext() || {}) });
        function restore(was) {
            const s = api.settings();
            if (!s || !was || (was.kept === ext()?.[V.KEY] && was.keys.join() === Object.keys(ext() || {}).join())) return;
            const e = { ...(s.extensions || {}) }, out = {};
            if (was.kept === undefined) delete e[V.KEY]; else e[V.KEY] = was.kept;
            for (const k of [...was.keys, ...Object.keys(e)]) if (Object.hasOwn(e, k)) out[k] = e[k];
            s.extensions = out;
        }

        // ---- Changing them (each with its own step back) ----
        const add = ids => withText(allowed(ids), () => addTo(allowed(ids)));
        function addTo(ids) {
            if (!ids.length) return;
            const one = ids.length === 1, what = one ? (api.closed() ? `“${api.plainName(api.promptOf(ids[0]))}” has a new version.` : '') : `${ids.length} prompts have a new version.`;
            if (api.act(() => { for (const id of ids) put(id, V.addVersion(full(api.promptOf(id)), of(id), { id: api.newId() })); }, what) && one && !api.closed()) { api.select(ids[0]); api.write(); }
        }
        // (the settings in a text belong to its version: another prompt may read one that is gone now)
        function lost(id, now) {
            if (!api.isOn(id)) return '';
            const others = api.prompts().filter(p => p?.identifier !== id && !p?.marker && api.isOn(p?.identifier)).map(p => ({ content: api.body(p) }));
            const names = V.lostVariables(api.body(api.promptOf(id)), now, others, PG.analyzePromptMacros);
            return names.length ? `${names.map(n => `“${n}”`).join(', ')} ${names.length === 1 ? 'is' : 'are'} no longer set, and another prompt reads ${names.length === 1 ? 'it' : 'them'}.` : '';
        }
        const choose = (id, vid) => withText([id], () => chooseNow(id, vid));
        function chooseNow(id, vid) {
            const p = full(api.promptOf(id)), rec = of(id), r = V.switchTo(p, rec, vid);
            if (!r) return;
            const what = [api.closed() && `“${api.plainName(p)}” is now “${nameIn(rec, vid)}”.`, lost(id, String(r.prompt.content ?? ''))].filter(Boolean).join(' ');
            api.act(() => show(id, r), what);
        }
        let settle = () => {}; // a name still being typed above the text counts
        function step(by) { settle(); const id = api.at(), to = V.stepTo(of(id), by); if (!to) return false; choose(id, to); return true; }
        function rename(id, vid, name) {
            const rec = of(id), next = rec && V.renameVersion(rec, vid, name);
            if (next && nameIn(next, vid) !== nameIn(rec, vid)) api.act(() => put(id, next), api.closed() && `“${nameIn(rec, vid)}” is now called “${nameIn(next, vid)}”.`);
        }
        // ---- As it came (page/presetcame.js has the preset of its maker) ----
        const C = window.__stDesktopPresetCame;
        let came = null; // { name, by: prompt id -> the prompt then }
        async function loadCame() {
            const name = api.preset();
            if (!C || !kit.came || !name) { came = null; return; }
            await kit.came.settled();
            const body = await kit.came.load(name);
            came = body ? { name, by: new Map(C.promptsIn(body).map(p => [p.identifier, p])) } : null;
        }
        const cameOf = id => {
            const p = api.promptOf(id), c = came?.name === api.preset() ? came.by.get(id) : null;
            return !p || p.marker || p.nemoPromptBody || !c || c.nemoPromptBody || typeof c.content !== 'string' || !api.canEdit(p) || C.sameBody(full(p), c) ? null : C.fullBody(c, p);
        };
        // For the menu of a prompt; nothing when it is as it came.
        function cameItem(id) {
            const c = cameOf(id);
            return c && [kit.came.how(came.name) === 'import' ? 'As it came' : 'As first seen here', () => putCame(id), { off: api.readOnly(), peek: c.content }];
        }
        function putCame(id) {
            const c = cameOf(id), p = c && full(api.promptOf(id)), rec = of(id), r = c && V.asItCame(p, rec, c, { id: api.newId(), same: C.sameBody });
            if (!r) return;
            const mine = nameIn(r.record, rec ? rec.on : r.record.list.at(-1).id);
            api.act(() => show(id, r), [`${api.closed() ? `“${api.plainName(p)}” is` : 'It is'} as it came. What you had is “${mine}”.`, lost(id, c.content)].filter(Boolean).join(' '));
        }
        const remove = (id, vid) => withText([id], () => removeNow(id, vid));
        function removeNow(id, vid) {
            const rec = of(id), r = V.removeVersion(full(api.promptOf(id)), rec, vid);
            if (r) api.act(() => { if (vid === rec.on) show(id, r); else put(id, r.record); }, `“${nameIn(rec, vid)}” deleted.`);
        }
        const toOwn = (id, vid) => withText([id], () => toOwnNow(id, vid));
        function toOwnNow(id, vid) {
            const to = api.newId(), p = V.asPrompt(full(api.promptOf(id)), of(id), vid, to);
            if (api.act(() => { api.prompts().push(p); api.insert(to, id, false); api.doubled(id, to); }, `“${p.name}” stands below it, switched off.`)) api.select(to);
        }
        // Prompts are deleted: theirs go too. Gives the words for the notice.
        function deleted(ids) {
            const n = ids.map(id => of(id)?.list.length || 0).filter(Boolean);
            return { words: !n.length ? '' : ids.length === 1 ? ` Its ${n[0]} versions are gone too.` : ' Their versions are gone too.', run: () => { for (const id of ids) if (of(id)) put(id, null); } };
        }
        // The first letter typed into the original, when there are others (once each time the window is opened).
        function typing(p, before) {
            const id = p.identifier, rec = of(id);
            if (rec?.on !== V.FIRST || warned.has(id)) return;
            warned.add(id);
            api.say('You are changing the original.', [['Put it in a new version', () => {
                const now = api.promptOf(id), r = of(id);
                if (!now || r?.on !== V.FIRST) return;
                api.act(() => put(id, V.addVersion({ ...before, content: before.content }, r, { id: api.newId() })));
            }]]);
        }

        // ---- The menu of versions. show(items): opens its next page in the same place ----
        function items(id, show_) {
            const rec = of(id), p = rec && full(api.promptOf(id));
            if (!rec) return [];
            const page = field => [...rec.list.map(v => (field === v.id
                ? { field: v.name, done: (name, on) => { if (name !== null) rename(id, v.id, name); if (on) show_(items(id, show_)); } }
                : [v.name, () => choose(id, v.id), { on: v.id === rec.on, peek: v.id === rec.on ? null : V.versionText(p, rec, v.id), more: () => show_([
                    ['Rename', () => show_(page(v.id)), { off: api.readOnly() }], ['Duplicate as its own prompt', () => toOwn(id, v.id), { off: api.readOnly() }], '-', ['Delete', () => remove(id, v.id), { off: api.readOnly() }],
                ]) }])), '-', ['New version', () => add([id]), { off: api.readOnly() }]];
            return page('');
        }

        // ---- On the row and above the text ----
        const place = rec => `${rec.list.findIndex(v => v.id === rec.on) + 1}/${rec.list.length}`;
        function branch(rec, name, open) {
            const b = btn('branch', undefined, 'ui-plus-pe-versions', open, `Versions of ${name}: ${nameIn(rec, rec.on)}`);
            b.append(icon('fa-code-branch'), place(rec)); b.setAttribute('aria-haspopup', 'menu');
            return b;
        }
        function bar(openAt) {
            const box = api.el('div', 'vers'), prev = btn('ico vprev', undefined, 'ui-plus-pe-versions', () => step(-1), 'Version before (Alt+←)'), next = btn('ico vnext', undefined, 'ui-plus-pe-versions', () => step(1), 'Next version (Alt+→)');
            const name = api.el('input', 'vname'), count = btn('branch vof', undefined, 'ui-plus-pe-versions', e => openAt(e.currentTarget), 'All versions'), number = document.createTextNode('');
            prev.append(icon('fa-chevron-left')); next.append(icon('fa-chevron-right')); count.append(icon('fa-code-branch'), number); count.setAttribute('aria-haspopup', 'menu');
            name.type = 'text'; name.dataset.guide = 'ui-plus-pe-versions'; name.setAttribute('aria-label', 'Name of this version');
            let shown = null;
            name.addEventListener('change', () => { if (shown) { rename(shown.id, shown.on, name.value); if (!name.value.trim()) name.value = nameIn(of(shown.id), shown.on); } });
            name.addEventListener('input', () => api.typed());
            settle = () => { if (name.matches(':focus')) name.dispatchEvent(new Event('change')); };
            // (nothing typed: Undo is the editor's; the browser's own would bring the name of the version before)
            name.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z' && shown && name.value === nameIn(of(shown.id), shown.on)) { e.preventDefault(); shown = null; api.undo(); } });
            name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); api.write(); } });
            box.append(prev, name, next, count); box.hidden = true;
            // (gives whether there is something to show)
            box.draw = p => {
                const rec = p && of(p.identifier);
                if (!rec) { shown = null; return false; }
                const same = shown?.id === p.identifier && shown.on === rec.on;
                shown = { id: p.identifier, on: rec.on };
                if (!same || !name.matches(':focus')) name.value = nameIn(rec, rec.on);
                name.readOnly = api.readOnly(); number.data = place(rec);
                return true;
            };
            return box;
        }

        // What is different from the saved preset: prompt id -> words
        function changes(saved) {
            const out = {}, was = V.versionsIn(saved?.extensions, saved?.prompts), now = all();
            for (const id of new Set([...Object.keys(was), ...Object.keys(now)])) { const w = api.promptOf(id) && V.versionChange(was[id], now[id]); if (w) out[id] = w; }
            return out;
        }

        return { LOOK, all, of, shot, restore, add, step, items, branch, bar, place, changes, deleted, typing, settle: () => settle(), opened: () => { warned.clear(); loadCame(); }, loadCame, cameItem };
    };
})();
