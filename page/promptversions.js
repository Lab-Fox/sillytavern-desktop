// page/promptversions.js — versions of a prompt (V1): one row, one text sent, the others wait behind a small branch.
// Goes into the page with page/prompteditor.js (pagekit.js readPart), which calls kit.promptVersions(api). SillyTavern's
// own list (page/promptmgr.js) shows the same branch and uses the same functions. Where they are kept, and the rules:
// shared/promptversions.js; regexes of single versions and several prompts put into one: shared/versionregex.js.
(() => {
    const kit = window.__stDesktopPageKit, V = window.__stDesktopPromptVersions, Y = window.__stDesktopVersionRegex, PG = window.__stDesktopPromptGraph;
    if (!kit || kit.promptVersions || !V || !Y) return;

    const LOOK = `
        .nm { display: flex; align-items: center; gap: 6px; min-width: 0; } .nm .name { flex: 1 1 auto; }
        .branch { flex: 0 0 auto; height: 24px; padding: 0 7px; border-radius: 7px; font-size: 12px; opacity: 0.68; font-variant-numeric: tabular-nums; white-space: nowrap; } .branch i { font-size: 11px; margin-right: 5px; }
        .branch:hover, .branch[aria-expanded="true"] { opacity: 1; background: var(--soft); }
        .end { display: grid; align-items: center; justify-items: end; } .end > * { grid-area: 1 / 1; }
        .rowmore { width: 30px; height: 28px; visibility: hidden; }
        .row:hover .rowmore, .row:focus-within .rowmore { visibility: visible; } .row:hover .tok, .row:focus-within .tok { visibility: hidden; }
        .vers { flex: 0 0 auto; display: flex; align-items: center; gap: 2px; padding: 0 12px 4px 10px; font-size: 13px; }
        .vers .ico { width: 26px; height: 26px; font-size: 11px; } .vstar[aria-pressed="true"] { opacity: 1; color: var(--hot); }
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
            } catch { api.say(Tx('NemoPresetExt could not load the text of this prompt.')); return; }
            return run();
        }
        const withText = (ids, run) => { const list = ids.map(api.promptOf).filter(p => p?.nemoPromptBody); return list.length ? fetched(list, run) : run(); };
        const nameIn = (rec, vid) => rec?.list.find(v => v.id === vid)?.name || '';
        const keep = e => { if (e !== ext()) api.settings().extensions = e; };
        // (another one is shown: its regexes go on, those of the others off)
        const put = (id, rec) => keep(Y.follow(ext(), id, of(id), rec));
        const text = (id, p) => { const list = api.prompts(), i = list.findIndex(x => x?.identifier === id); if (p !== list[i]) { list[i] = p; api.fresh(); } };
        const show = (id, r) => { text(id, r.prompt); put(id, r.record); };
        const state = () => ({ prompts: api.prompts(), order: api.order(), extensions: ext() });
        const putAll = r => { api.prompts().splice(0, Infinity, ...r.prompts); api.setOrder(r.order); keep(r.extensions); api.fresh(); };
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
            const one = ids.length === 1, what = one ? (api.closed() ? Tx('“{name}” has a new version.', { name: api.plainName(api.promptOf(ids[0])) }) : '') : Tx('{count} prompts have a new version.', { count: ids.length });
            if (api.act(() => { for (const id of ids) put(id, V.addVersion(full(api.promptOf(id)), of(id), { id: api.newId() })); }, what) && one && !api.closed()) { api.select(ids[0]); api.write(); }
        }
        // (the settings in a text belong to its version: another prompt may read one that is gone now)
        function lost(id, now, more = []) {
            const all = [id, ...more].filter(api.isOn);
            if (!all.length) return '';
            const others = api.prompts().filter(p => !all.includes(p?.identifier) && !p?.marker && api.isOn(p?.identifier)).map(p => ({ content: api.body(p) }));
            const names = V.lostVariables(all.map(x => api.body(api.promptOf(x))).join('\n'), now, others, PG.analyzePromptMacros);
            return names.length ? Tx('{names} is no longer set, and another prompt reads it.|{names} are no longer set, and another prompt reads them.', { n: names.length, names: names.map(n => `“${n}”`).join(', ') }) : '';
        }
        const choose = (id, vid, tell) => withText([id], () => chooseNow(id, vid, tell));
        function chooseNow(id, vid, tell) {
            const p = full(api.promptOf(id)), rec = of(id), r = V.switchTo(p, rec, vid);
            if (!r) return;
            const missed = lost(id, String(r.prompt.content ?? '')); tell?.(missed);
            const what = [api.closed() && Tx('“{name}” is now “{nameIn}”.', { name: api.plainName(p), nameIn: nameIn(rec, vid) }), missed].filter(Boolean).join(' ');
            api.act(() => show(id, r), what);
        }
        // To compare: all that have an original go back to it, and to what they were. (which was which is kept in the preset, so a restart loses nothing)
        const those = fits => Object.entries(all()).filter(([id, r]) => fits(r) && api.canEdit(api.promptOf(id))).map(([id]) => id);
        const others = () => those(r => r.on !== V.FIRST && r.list.some(v => v.id === V.FIRST)), compared = () => those(r => !!r.back);
        function together(ids, turn, words, more) {
            if (ids.length) withText(ids, () => {
                const list = ids.map(id => [id, turn(full(api.promptOf(id)), of(id))]).filter(x => x[1]), n = list.length;
                if (n) api.act(() => { for (const [id, r] of list) show(id, r); }, `${words(n)}`, more);
            });
        }
        const toMine = () => together(compared(), V.toMine, n => Tx('{n} prompt is as you had it again.|{n} prompts are as you had them again.', { n }), true), toOriginals = () => together(others(), V.toOriginal, n => Tx('{n} prompt shows its original now.|{n} prompts show their original now.', { n }), [[Tx('Back to mine'), toMine]]);
        const star = id => { const r = of(id); if (r) api.act(() => put(id, V.withStar(r, !r.star)), r.star ? Tx('No longer in the Quick settings.') : Tx('You can switch it in the Quick settings now.')); };
        let settle = () => {}; // a name still being typed above the text counts
        function step(by) { settle(); const id = api.at(), to = V.stepTo(of(id), by); if (!to) return false; choose(id, to); return true; }
        function rename(id, vid, name) {
            const rec = of(id), next = rec && V.renameVersion(rec, vid, name);
            if (next && nameIn(next, vid) !== nameIn(rec, vid)) api.act(() => put(id, next), api.closed() && Tx('“{name}” is now called “{name2}”.', { name: nameIn(rec, vid), name2: nameIn(next, vid) }));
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
            return c && [kit.came.how(came.name) === 'import' ? Tx('As it came') : Tx('As first seen here'), () => putCame(id), { off: api.readOnly(), peek: c.content }];
        }
        function putCame(id) {
            const c = cameOf(id), p = c && full(api.promptOf(id)), rec = of(id), r = c && V.asItCame(p, rec, c, { id: api.newId(), same: C.sameBody });
            if (!r) return;
            const mine = nameIn(r.record, rec ? rec.on : r.record.list.at(-1).id);
            api.act(() => show(id, r), [(api.closed() ? Tx('“{name}” is as it came. What you had is “{mine}”.', { name: api.plainName(p), mine }) : Tx('It is as it came. What you had is “{mine}”.', { mine })), lost(id, c.content)].filter(Boolean).join(' '));
        }
        const remove = (id, vid) => withText([id], () => removeNow(id, vid));
        function removeNow(id, vid) {
            const rec = of(id), r = V.removeVersion(full(api.promptOf(id)), rec, vid);
            if (!r) return;
            const d = Y.dropped(ext(), id, rec, r.record, vid, { prompts: api.prompts() });
            api.act(() => { if (vid === rec.on || r.prompt.name !== api.promptOf(id).name) text(id, r.prompt); keep(d.extensions); }, (d.gone ? Tx('“{name}” deleted, with its regex.|“{name}” deleted, with its {n} regexes.', { n: d.gone, name: nameIn(rec, vid) }) : Tx('“{name}” deleted.', { name: nameIn(rec, vid) })));
        }
        // It leaves its prompt; one that was a prompt before several were put into one is that again.
        const toOwn = (id, vid) => withText([id], () => {
            const r = Y.apart(state(), id, vid, { newId: api.newId });
            if (r && api.act(() => putAll(r), Tx('“{name}” is its own prompt now, below this one and switched off.', { name: r.name }))) api.select(r.id);
        });

        // ---- Several prompts into one ----
        // (a setting in the panel of the AI can switch between prompts: they have to stay what they are)
        const settingOf = id => { try { const s = window.__stDesktopPresetSettings.readSettings(api.prompts(), api.order()).find(x => x.kind === 'prompts' && x.choices.includes(id)); return s ? s.label || s.name : ''; } catch { return ''; } };
        function join(ids) {
            const list = api.order().map(o => o.identifier).filter(id => ids.includes(id)).map(api.promptOf).filter(Boolean), fixed = p => !api.canRemove(p), why = Y.whyNotJoined(list, { fixed, setting: settingOf, nameOf: api.plainName });
            if (why) { api.say(why); return; }
            withText(ids, () => {
                const r = Y.joined(state(), ids, { newId: api.newId, fixed, nameOf: api.plainName });
                if (!r) return;
                const now = String(r.prompts.find(p => p?.identifier === r.id).content ?? ''), says = [r.sent > 1 ? Tx('Only “{shown}” is sent now.', { shown: r.shown }) : Tx('{count} prompts are one now.', { count: list.length }), lost(r.id, now, r.gone)].filter(Boolean).join(' ');
                if (!api.act(() => { putAll(r); api.letGo(); }, says)) return;
                api.select(r.id);
                if (!r.named && !fixed(api.promptOf(r.id)) && !api.closed()) api.write(true); // (nothing in common to call it by: its name can be typed)
            });
        }
        // Prompts are deleted: theirs go too. Gives the words for the notice.
        function deleted(ids) {
            const n = ids.map(id => of(id)?.list.length || 0).filter(Boolean);
            return { words: !n.length ? '' : ids.length === 1 ? (' ' + Tx('Its {count} versions are gone too.', { count: n[0] })) : (' ' + Tx('Their versions are gone too.')), run: () => { for (const id of ids) if (of(id)) put(id, null); } };
        }
        // The first letter typed into the original, when there are others (once each time the window is opened).
        function typing(p, before) {
            const id = p.identifier, rec = of(id);
            if (rec?.on !== V.FIRST || warned.has(id)) return;
            warned.add(id);
            api.say(Tx('You are changing the original.'), [[Tx('Put it in a new version'), () => {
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
                    [Tx('Rename'), () => show_(page(v.id)), { off: api.readOnly() }], [Tx('Make it its own prompt'), () => toOwn(id, v.id), { off: api.readOnly() }], '-', [Tx('Delete'), () => remove(id, v.id), { off: api.readOnly() }],
                ]) }])), '-', [Tx('New version'), () => add([id]), { off: api.readOnly() }], [Tx('Show versions in Quick settings'), () => star(id), { on: !!rec.star, off: api.readOnly() }]];
            return page('');
        }

        // ---- On the row and above the text ----
        const place = rec => `${rec.list.findIndex(v => v.id === rec.on) + 1}/${rec.list.length}`;
        function branch(rec, name, open) {
            const b = btn('branch', undefined, 'ui-plus-pe-versions', open, Tx('Versions of {name}: {nameIn}', { name, nameIn: nameIn(rec, rec.on) }));
            b.append(icon('fa-code-branch'), place(rec)); b.setAttribute('aria-haspopup', 'menu');
            return b;
        }
        function bar(openAt) {
            const box = api.el('div', 'vers'), prev = btn('ico vprev', undefined, 'ui-plus-pe-versions', () => step(-1), Tx('Version before (Alt+←)')), next = btn('ico vnext', undefined, 'ui-plus-pe-versions', () => step(1), Tx('Next version (Alt+→)'));
            const name = api.el('input', 'vname'), starred = btn('ico vstar', undefined, 'ui-plus-pe-star', () => { if (shown) star(shown.id); }, Tx('Switch it in the Quick settings too')), count = btn('branch vof', undefined, 'ui-plus-pe-versions', e => openAt(e.currentTarget), Tx('All versions')), number = document.createTextNode('');
            starred.append(icon('fa-star')); prev.append(icon('fa-chevron-left')); next.append(icon('fa-chevron-right')); count.append(icon('fa-code-branch'), number); count.setAttribute('aria-haspopup', 'menu');
            name.type = 'text'; name.dataset.guide = 'ui-plus-pe-versions'; name.setAttribute('aria-label', Tx('Name of this version'));
            let shown = null;
            name.addEventListener('change', () => { if (shown) { rename(shown.id, shown.on, name.value); if (!name.value.trim()) name.value = nameIn(of(shown.id), shown.on); } });
            name.addEventListener('input', () => api.typed());
            settle = () => { if (name.matches(':focus')) name.dispatchEvent(new Event('change')); };
            // (nothing typed: Undo is the editor's; the browser's own would bring the name of the version before)
            name.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z' && shown && name.value === nameIn(of(shown.id), shown.on)) { e.preventDefault(); shown = null; api.undo(); } });
            name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); api.write(); } });
            box.append(prev, name, next, count, starred); box.hidden = true;
            // (gives whether there is something to show)
            box.draw = p => {
                const rec = p && of(p.identifier);
                if (!rec) { shown = null; return false; }
                const same = shown?.id === p.identifier && shown.on === rec.on;
                shown = { id: p.identifier, on: rec.on };
                if (!same || !name.matches(':focus')) name.value = nameIn(rec, rec.on);
                name.readOnly = starred.disabled = api.readOnly(); number.data = place(rec); starred.setAttribute('aria-pressed', String(!!rec.star));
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

        return { LOOK, withText, all, of, shot, restore, add, join, step, items, branch, bar, place, changes, deleted, typing, choose, star, others, compared, toOriginals, toMine, settle: () => settle(), opened: () => { warned.clear(); loadCame(); }, loadCame, cameItem };
    };
})();
