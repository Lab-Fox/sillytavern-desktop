// Updating a preset (U2): a new version of it goes into the one that is there, without losing one's own changes. The window (in
// the import window, and "Update from another preset…"), Undo, "Back to ...", and the offer after SillyTavern's own import.
// Rules: shared/presetupdate.js. How a preset came and the one before: page/presetcame.js. Used by page/presets.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.presetUpdate) return;
    const U = window.__stDesktopPresetUpdate, C = window.__stDesktopPresetCame, X = window.__stDesktopPromptRegex;
    if (!U || !C || !X) return;
    const GUIDE = 'ui-preset-update';

    const LOOK = `
        .up-one { display: grid; grid-template-columns: auto 1fr; gap: 3px 9px; align-items: center; padding: 9px 10px; border-radius: 8px; }
        .up-one + .up-one, .up-one + .pkg-chk { margin-top: 5px; }
        .up-one.on { background: rgba(127, 127, 127, .12); }
        .up-one > input { margin: 0; }
        .up-one > label { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; min-width: 0; cursor: pointer; }
        .up-pick { max-width: 100%; min-width: 0; flex: 0 1 auto; padding: 2px 6px; border-radius: 6px; border: 1px solid var(--SmartThemeBorderColor, #555); background: var(--SmartThemeBlurTintColor, #1a1a20); color: inherit; font: inherit; }
        .up-says { grid-column: 2; font-size: .92em; opacity: .85; line-height: 1.45; }
        .up-says p { margin: 0; }
        .up-says button, .up-more { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
        .up-more { margin: 12px 0 2px; text-decoration: none; opacity: .85; display: inline-flex; gap: 6px; }
        .up-details { max-height: min(46vh, 420px); overflow-y: auto; margin-top: 6px; }
        .up-name { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px; } .up-name input { flex: 1 1 auto; min-width: 0; }
        .up-group { width: 100%; text-align: left; padding: 6px 4px; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; cursor: pointer; display: flex; gap: 7px; }
        .up-group span { opacity: .6; font-weight: 400; }
        .up-row { padding: 2px 4px 2px 18px; }
        .up-line { display: flex; align-items: center; gap: 8px; min-height: 28px; }
        .up-line > button.up-what { flex: 1 1 auto; min-width: 0; text-align: left; padding: 3px 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .up-line > span.up-what { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .up-two { flex: none; display: inline-flex; border-radius: 7px; overflow: hidden; border: 1px solid var(--SmartThemeBorderColor, #555); }
        .up-two button { padding: 2px 9px; border: 0; border-radius: 0; background: none; color: inherit; font: inherit; font-size: .88em; opacity: .7; cursor: pointer; }
        .up-two button[aria-pressed="true"] { background: rgba(127, 127, 127, .32); opacity: 1; }
        .up-both { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 2px 0 8px; } .up-both b { font-weight: 600; font-size: .85em; opacity: .7; }
        .up-both pre { margin: 2px 0 0; padding: 7px 8px; max-height: 220px; overflow: auto; border-radius: 6px; background: rgba(0, 0, 0, .22); white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: .88em; }
        .up-both mark { background: rgba(122, 162, 247, .28); color: inherit; border-radius: 3px; }
        @media (max-width: 560px) { .up-both { grid-template-columns: 1fr; } }
    `;

    // api: what page/presets.js has: names and bodies, SillyTavern's own steps (save,
    // erase, emit ...), what the app has beside a preset (store, meta, icon, profiles), dialogs and notices
    kit.presetUpdate = api => {
        const { el } = api;
        const button = (cls, text, run, guide = GUIDE) => { const b = el('button', cls, text); b.type = 'button'; b.setAttribute('data-guide', guide); b.addEventListener('click', run); return b; };
        const newId = () => window.SillyTavern?.getContext?.()?.uuidv4?.() || crypto.randomUUID();
        const quoted = n => `“${n}”`;
        const others = not => api.names().filter(n => n !== not).map(name => ({ name, body: api.body(name) })).filter(x => Array.isArray(x.body?.prompts));
        const soon = () => new Promise(r => { setTimeout(r, 30); }); // (the window is drawn first: the largest presets take a moment)

        // ---- What it would do ----
        // from: { name, body } the new one: a file, or an installed preset (source: its name). old: how the target came, from a file somebody still has.
        async function plan(target, from, old) {
            await soon(); await kit.came.settled();
            const came = old || await kit.came.load(target), now = await kit.came.filled(kit.came.bodyNow(target)), next = structuredClone(await kit.came.filled(from.body));
            for (const s of Array.isArray(next.extensions?.regex_scripts) ? next.extensions.regex_scripts : []) if (s && typeof s === 'object' && !s.id) s.id = newId();
            const p = U.planUpdate(came, now, next, { newId, rx: old ? null : kit.came.rx(target) });
            // Taken out of the target by the user, but written into the source by the same user: it comes along
            const wrote = from.source ? C.textMarks(next, await kit.came.load(from.source) || next) : {}, pre = Object.fromEntries(p.items.filter(i => i.kind === 'out' && Object.hasOwn(wrote, X.mark(String(i.theirs ?? '').replace(/\r\n?/g, '\n')))).map(i => [i.key, 'theirs']));
            return { ...p, pre, target, now, next, seen: !old && kit.came.how(target) !== 'import' ? kit.came.since(target) : 0 };
        }
        // The new number when both names have one, else the old name stays.
        function nameFor(target, name, free) {
            const n = api.sanitize(name);
            if (!n || api.same(n, target) || n === api.sanitize(target) || U.compareVersions(n, target) === 0 || !U.sameFamily(n, target)) return target;
            return free(n) ? n : target;
        }

        // ---- Writing ----
        // The name a preset gets: SillyTavern's server leaves out signs and dots at the end, and names that differ in capitals only are
        // one file on Windows. mine: names that are free all the same.
        async function realName(wanted, mine) {
            const near = n => mine.filter(Boolean).find(x => x === n) || mine.filter(Boolean).find(x => api.same(x, n)), quick = near(wanted) || mine.filter(Boolean).find(x => api.sanitize(x) === api.sanitize(wanted));
            if (quick) return quick;
            const n = api.sanitize(await api.realName(api.sanitize(wanted)));
            if (!n) throw new Error(Tx('That name is not possible.'));
            if (new TextEncoder().encode(n).length > 240) throw new Error(Tx('That name is too long.'));
            if (near(n)) return near(n);
            if (api.names().some(x => api.same(x, n))) throw new Error(Tx('A preset with that name already exists.'));
            return n;
        }
        // The new text of a preset, under the same or another name (also that of the one that goes into it: it is written over).
        // The new file is there before the old one goes. names as realName gives them.
        async function replace(oldName, newName, body) {
            const sel = api.selected(), inUse = sel === oldName || sel === newName, renamed = !api.same(oldName, newName), to = renamed ? newName : oldName;
            await api.internal(async () => {
                if (renamed) await api.emit('PRESET_RENAMED_BEFORE', oldName, to);
                try { await api.save(to, body, inUse); } catch (e) { if (renamed) await api.emit('PRESET_RENAMED_BEFORE', to, oldName); throw e; }
                if (renamed) { await api.erase(oldName); await api.emit('PRESET_RENAMED', oldName, to); await api.renamed(oldName, to); }
                await api.settle();
            });
            api.saved(renamed ? oldName : '', to);
            return to;
        }
        // What the app and SillyTavern have beside a preset
        // (star, note, folder: only when the app could read them, or they would be taken for none)
        async function beside(name) { const known = await api.ready(), m = api.meta(name) || {}; return { groups: (await api.store('promptmgr', 'loadGroups', name))?.state || null, studio: (await api.store('studio', 'loadStudio', name))?.state || null, meta: known ? { folder: m.folder || null, star: !!m.star, note: m.note || '' } : null, icon: api.icon(name) || null, profiles: api.profiles(name) }; }
        async function putBeside(name, x) {
            if (!x) return;
            if (x.groups) await api.store('promptmgr', 'saveGroups', name, x.groups);
            if (x.studio) await api.store('studio', 'saveStudio', name, x.studio);
            if (x.meta) await api.setMeta(name, x.meta);
            if ((x.icon || null) !== (api.icon(name) || null)) await api.setIcon(name, x.icon || null);
            if (x.profiles?.length) api.setProfiles(x.profiles, name);
        }

        // ---- Doing it ----
        // p: a plan; to: the name afterwards; source: the installed preset it comes from, gone: whether that one is deleted
        async function run(p, { to: wanted, choices = {}, source = '', gone = false, card = null }) {
            if (busy) throw new Error(Tx('One moment, the last change is still being written.'));
            busy = true;
            try {
                const { target } = p, r = Object.keys(choices).length ? U.applyUpdate(p, choices) : p.first;
                if (r.problems.length) { console.warn('[SillyTavern+] update of a preset:', r.problems); throw new Error(Tx("This one can't be put together safely, so nothing was changed. Add it as a new preset instead.")); }
                if (source && api.same(source, target)) throw new Error(Tx('Choose two different presets.'));
                if (JSON.stringify(C.promptsIn(await kit.came.filled(kit.came.bodyNow(target)))) !== JSON.stringify(C.promptsIn(p.now))) throw new Error(Tx('{name} was changed since. Open this once more.', { name: quoted(target) }));
                let to = await realName(wanted, [target, gone && source]);
                const mine = await beside(target), theirs = source ? { body: kit.came.bodyNow(source), ...await beside(source) } : null;
                // (the one before first: without it there is no way back, and nothing is written)
                const kept = await kit.came.before(target, { text: JSON.stringify(C.cleanBody(p.now)), extra: mine, other: gone && theirs ? { name: source, text: JSON.stringify(C.cleanBody(theirs.body)), extra: { ...theirs, body: undefined } } : null });
                if (!kept?.ok) throw new Error(Tx('{name} as it is now could not be kept, so nothing was changed.', { name: quoted(target) }));
                const came = source ? await kit.came.load(source) || p.next : p.next, rx = source && kit.came.rx(source) ? X.baseWith(kit.came.rx(source), X.baseOf({ prompts: p.next.prompts, extensions: p.next.extensions }), r.rx) : r.rx;
                try { to = await replace(target, to, r.body); } catch (e) { await kit.came.settle(target, true); throw e; }
                memory = { name: to, other: gone && theirs ? { name: source, body: structuredClone(theirs.body) } : null };
                await kit.came.updated(to, { came: C.cleanBody(came), rx, body: r.body }); await kit.came.settle(to);
                // Beside it: the target's, and what it lacks from the new one
                const order = C.orderIn(r.body) || [], has = mine.groups?.sections?.length, secs = has ? U.mapSections(mine.groups.sections, r.ids, order) : theirs?.groups?.sections?.length ? theirs.groups.sections : card?.sections || null, own = mine.studio && Object.keys(mine.studio.positions || {}).length, graph = own ? U.mapStudio(mine.studio, r.ids) : theirs?.studio && Object.keys(theirs.studio.positions || {}).length ? theirs.studio : card?.studio || null;
                if (secs) await api.store('promptmgr', 'saveGroups', to, { compact: !!mine.groups?.compact, showCheckboxes: !!mine.groups?.showCheckboxes, sections: secs });
                if (graph) await api.store('studio', 'saveStudio', to, graph);
                if (mine.meta) await api.setMeta(to, { folder: mine.meta.folder || (gone && theirs?.meta?.folder) || null, star: mine.meta.star || !!(gone && theirs?.meta?.star), note: mine.meta.note || (gone && theirs?.meta?.note) || '' });
                const icon = mine.icon || (gone && theirs?.icon) || card?.icon;
                if (icon && api.icon(to) !== icon) await api.setIcon(to, icon);
                if (gone && theirs?.profiles.length) api.setProfiles(theirs.profiles, to);
                if (gone && !api.same(source, to)) { if (api.selected() === source) await api.select(to); await api.remove(source); }
                await api.drawn();
                offer = null;
                api.refresh(to);
                const s = U.summary(r.items);
                api.tell((s.yours ? (s.both ? Tx('{name} is updated. {yours} Changed by both: {n}. The new text waits behind the branch.|{name} is updated. {yours} Changed by both: {n}. The new texts wait behind the branch.', { n: s.both, name: quoted(to), yours: s.yours }) : Tx('{name} is updated. {yours}', { name: quoted(to), yours: s.yours })) : (s.both ? Tx('{name} is updated. Changed by both: {n}. The new text waits behind the branch.|{name} is updated. Changed by both: {n}. The new texts wait behind the branch.', { n: s.both, name: quoted(to) }) : Tx('{name} is updated.', { name: quoted(to) }))), () => back(to));
                return to;
            } finally { busy = false; }
        }

        // ---- The way back ----
        let memory = null, busy = false; // memory: whole presets of the last update, with their connection (the app keeps none of that)
        async function back(name) {
            if (busy) return;
            busy = true;
            try {
                const b = await kit.came.beforeOf(name), now = b && kit.came.bodyNow(name);
                if (!b || !now) { api.tell(Tx('The one before is not there any more.')); return; }
                const old = JSON.parse(b.text), body = { ...old };
                for (const [k, v] of Object.entries(now)) if (C.isConnection(k)) body[k] = v;
                let to = b.name;
                if (api.same(to, name)) to = name; else for (let i = 2; api.names().some(n => api.same(n, to)); i++) to = `${b.name} (${i})`;
                // (what is there now is kept first)
                const held = await kit.came.hold(name, { text: JSON.stringify(C.cleanBody(await kit.came.filled(now))), extra: await beside(name) });
                if (!held?.ok) throw new Error(Tx('{name} as it is now could not be kept, so nothing was changed.', { name: quoted(name) }));
                try { to = await replace(name, to, body); } catch (e) { await kit.came.back(name, true); throw e; }
                const done = await kit.came.back(to);
                await putBeside(to, b.extra);
                if (b.other && !api.names().some(n => api.same(n, b.other.name))) { await api.internal(async () => { await api.save(b.other.name, memory?.name === name && memory.other?.name === b.other.name ? memory.other.body : JSON.parse(b.other.text), false); await api.settle(); }); await putBeside(b.other.name, b.other.extra); }
                memory = null;
                await api.drawn();
                api.refresh(to);
                if (done?.ok) api.tell(Tx('{name} is back as it was.', { name: quoted(to) }), () => back(to)); else api.tell(Tx('{name} is back as it was.', { name: quoted(to) }));
            } catch (e) { api.tell(Tx('That did not work: {reason}', { reason: String(e?.message || e) })); } finally { busy = false; }
        }

        // ---- The window's part ----
        // What an update does: [box, state]. from(): { name, body, source, card }; changed(): the button of the window
        function view(from, changed) {
            const box = el('div'), says = el('div', 'up-says'), details = el('div', 'up-details'), name = el('input', 'prompt-input'), st = { target: '', plan: null, choices: {}, old: null, error: '', name, says, details, busy: false };
            let job = 0; const open = new Set(['both', 'left']), shown = new Set();
            says.setAttribute('role', 'status'); name.type = 'text'; name.setAttribute('data-guide', GUIDE); name.setAttribute('aria-label', Tx('Name'));
            const line = text => says.append(el('p', '', text));
            async function look(target, old = null) {
                const my = ++job; Object.assign(st, { target, plan: null, choices: {}, old, error: '', busy: !!target });
                shown.clear(); details.replaceChildren(); says.replaceChildren();
                if (target) line(Tx('Looking at the changes…'));
                changed();
                if (!target) return;
                let p = null, error = '';
                try { p = await plan(target, from(), old); } catch (e) { console.warn('[SillyTavern+] update of a preset:', e); error = Tx("This file can't be compared with it."); }
                if (my !== job) return;
                st.busy = false; st.plan = p; st.choices = { ...(p?.pre || {}) }; st.error = error || (p.first.problems.length ? Tx("This one can't be put together safely. Add it as a new preset instead.") : '');
                if (p?.first.problems.length) console.warn('[SillyTavern+] update of a preset:', p.first.problems);
                named();
                words(); draw(); changed();
            }
            // (the name of the one that goes into it is free when that one is deleted)
            const free = n => { const taken = api.names().find(x => api.same(x, n)); return !taken || api.same(taken, st.target) || (from().gone && api.same(taken, from().source)); }, named = () => { name.value = nameFor(st.target, from().name, free); };
            function words() {
                says.replaceChildren();
                if (st.error) { line(st.error); return; }
                const s = U.summary(st.plan.items);
                line([s.news, s.yours].filter(Boolean).join(' '));
                if (s.both) line(Tx('Changed by both of you: {n}. Yours stays, the new one waits behind the branch.|Changed by both of you: {n}. Yours stay, the new ones wait behind the branch.', { n: s.both }));
                if (st.plan.common < 0.3) line(Tx('They have little in common.'));
                if (from().source && U.compareVersions(from().source, st.target) < 0) line(Tx('{name} has the lower number.', { name: quoted(from().source) }));
                if (st.plan.seen) { const p = el('p', '', (Tx("What you changed before {date} can't be told from the maker's work.", { date: new Date(st.plan.seen).toLocaleDateString(Tx.locale) }) + ' ')); p.append(button('', Tx('I still have the old file'), pickOld)); says.append(p); }
            }
            function pickOld() {
                const i = el('input'); i.type = 'file'; i.accept = '.json,.png';
                i.addEventListener('change', async () => { const f = i.files?.[0], got = f && await api.parse(f); if (!got) return; if (!got.ok || !got.hasPrompts) { line(Tx('This is not a preset with prompts.')); return; } look(st.target, C.cleanBody(got.cleanPreset)); });
                i.click();
            }
            // Details: whose it is, prompt by prompt
            const GROUPS = [['both', Tx('Changed by both of you')], ['left', Tx('Changed by you, gone in the new one')], ['kept', Tx('Changed by you')], ['own', Tx('Made by you')], ['out', Tx('Taken out by you')], ['changed', Tx('Changed')], ['new', Tx('New')], ['gone', Tx('Gone')], ['rest', Tx('Settings, order, regexes')]];
            // [what it is without a click, words for 'mine', words for 'theirs']
            const SIDES = { both: ['mine', Tx('Mine'), Tx('New')], kept: ['mine', Tx('Mine'), Tx('New')], changed: ['theirs', Tx('Mine'), Tx('New')], new: ['theirs', Tx('Leave out'), Tx('Take')], gone: ['theirs', Tx('Keep'), Tx('Gone')], left: ['', Tx('Keep'), Tx('Gone')], out: ['mine', Tx('Stays out'), Tx('Take')], order: ['mine', Tx('Mine'), Tx('New')], regexes: ['mine', Tx('Mine'), Tx('New')] };
            function draw() {
                const top = details.scrollTop, focus = details.getRootNode().activeElement?.dataset?.key;
                details.replaceChildren();
                if (!st.plan || st.error) return;
                const label = el('label', 'up-name'); label.append(el('span', '', Tx('Name')), name); details.append(label);
                for (const [kind, words] of GROUPS) {
                    const list = st.plan.items.filter(i => (kind === 'rest' ? ['setting', 'order', 'regexes', 'values'].includes(i.kind) : i.kind === kind));
                    if (!list.length) continue;
                    const head = button('up-group', '', () => { if (!open.delete(kind)) open.add(kind); draw(); });
                    head.dataset.key = kind; head.setAttribute('aria-expanded', String(open.has(kind))); head.append(open.has(kind) ? '▾' : '▸', words, el('span', '', String(list.length))); details.append(head);
                    if (open.has(kind)) for (const i of list) details.append(rowOf(i));
                }
                details.scrollTop = top;
                if (focus) [...details.querySelectorAll('[data-key]')].find(b => b.dataset.key === focus)?.focus({ preventScroll: true });
            }
            const short = v => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === '' ? 'empty' : t.length > 40 ? `${t.slice(0, 39)}…` : t; };
            function textOf(i) {
                if (i.kind === 'setting') return `${U.settingName(i.name)}: ${short(i.mine)} → ${short(i.theirs)}`;
                if (i.kind === 'values') return Tx('Values you chose: {name}', { name: i.name });
                if (i.kind === 'order') return [Tx('Order and switches'), [i.switched.length && Tx('{switched} switched', { switched: i.switched.length }), i.moved.length && Tx('{moved} moved', { moved: i.moved.length })].filter(Boolean).join(', ')].filter(Boolean).join(': ');
                if (i.kind === 'regexes') return (i.kept.length ? (i.kept.length > 3 ? Tx('Regexes: {kept} and {more} more', { kept: i.kept.slice(0, 3).join(', '), more: i.kept.length - 3 }) : Tx('Regexes: {kept}', { kept: i.kept.slice(0, 3).join(', ') })) : Tx('Regexes: the maker has changed them too'));
                return i.name;
            }
            function rowOf(i) {
                const row = el('div', 'up-row'), l = el('div', 'up-line'), side = i.kind === 'setting' ? [i.who === 'you' ? 'mine' : 'theirs', Tx('Mine'), Tx('New')] : SIDES[i.kind], texts = i.mine !== undefined || i.theirs !== undefined, canOpen = texts && i.kind !== 'setting';
                const what = canOpen ? button('up-what', textOf(i), () => { if (!shown.delete(i.key)) shown.add(i.key); draw(); }) : el('span', 'up-what', textOf(i));
                what.title = textOf(i); if (canOpen) { what.dataset.key = i.key; what.setAttribute('aria-expanded', String(shown.has(i.key))); }
                l.append(what);
                if (side) {
                    const two = el('span', 'up-two'), now = st.choices[i.key] || side[0];
                    for (const [v, words] of [['mine', side[1]], ['theirs', side[2]]]) { const b = button('', words, () => { if (v === side[0]) delete st.choices[i.key]; else if (st.choices[i.key] === v) delete st.choices[i.key]; else st.choices[i.key] = v; draw(); }); b.dataset.key = `${i.key} ${v}`; b.setAttribute('aria-pressed', String(now === v)); two.append(b); }
                    l.append(two);
                }
                row.append(l);
                if (canOpen && shown.has(i.key)) row.append(beside(i));
                return row;
            }
            // Both texts, with the lines only one of them has marked
            function beside(i) {
                const out = el('div', 'up-both'), half = (words, text, other) => {
                    if (text === undefined) return;
                    const d = el('div'), pre = el('pre'), there = new Set(String(other ?? '').split(/\r?\n/).map(t => t.trim())), lines = String(text ?? '').slice(0, 60000).split(/\r?\n/);
                    for (const [n, t] of lines.entries()) { if (n) pre.append('\n'); pre.append(other !== undefined && t.trim() && !there.has(t.trim()) ? el('mark', '', t) : t); }
                    d.append(el('b', '', words), pre); out.append(d);
                };
                half(Tx('Mine'), i.mine, i.theirs); half(Tx('New'), i.theirs, i.mine);
                return out;
            }
            return Object.assign(st, { box, look, named, problem() {
                if (!st.target) return Tx('Choose the preset to update.');
                if (st.busy) return Tx('One moment…');
                if (st.error) return st.error;
                const n = api.sanitize(name.value) === api.sanitize(st.target) ? st.target : api.sanitize(name.value);
                return !n ? Tx('Please enter a name.') : !free(n) ? Tx('A preset with that name already exists.') : null;
            } });
        }
        // A list of presets to choose from; first: those that fit
        function picker(first, label, chosen, not, change) {
            const s = el('select', 'up-pick'); s.setAttribute('data-guide', GUIDE); s.setAttribute('aria-label', label);
            const add = (n, to = s) => { const o = el('option', '', n || Tx('Choose a preset…')); o.value = n; to.append(o); };
            if (!chosen) add('');
            const rest = api.names().filter(n => n !== not && !first.includes(n));
            first.forEach(n => add(n));
            if (first.length && rest.length) { const g = el('optgroup'); g.label = Tx('All'); rest.forEach(n => add(n, g)); s.append(g); } else rest.forEach(n => add(n));
            s.value = chosen; s.addEventListener('change', () => change(s.value));
            return s;
        }
        const fold = (details, words = Tx('Details')) => { const b = button('up-more', '', () => { details.hidden = !details.hidden; say(); }), say = () => { b.replaceChildren(details.hidden ? '▸' : '▾', words); b.setAttribute('aria-expanded', String(!details.hidden)); }; details.hidden = true; say(); return b; };

        // In the import window: update or new. info: the file (inspectImportPackage); form: what "new" has under Details; changed(state)
        function choice(info, form, changed) {
            const box = el('div'), from = () => ({ name: info.name, body: info.cleanPreset, source: '' }), v = view(from, () => changed(st)), fits = U.olderOnes(api.sanitize(info.name), info.cleanPreset, others('')), best = fits.find(f => !f.newer && f.family)?.name || '', near = best || fits.find(f => !f.newer)?.name || '';
            const st = { mode: best ? 'update' : 'new', view: v, box }, group = `up${Date.now()}`, names = api.names().filter(n => Array.isArray(api.body(n)?.prompts));
            const one = (mode, words, ...more) => {
                const row = el('div', 'up-one'), r = el('input'), l = el('label'); r.type = 'radio'; r.name = group; r.value = mode; r.id = `${group}-${mode}`; l.htmlFor = r.id; r.setAttribute('data-guide', GUIDE); r.checked = st.mode === mode;
                r.addEventListener('change', () => { if (!r.checked) return; set(mode); if (mode === 'update' && pick.value && v.target !== pick.value) v.look(pick.value); }); l.append(el('span', '', words), ...more); row.append(r, l); row.radio = r; return row;
            };
            const pick = picker(fits.map(f => f.name), Tx('Preset to update'), near, '', n => { set('update'); v.look(n); }), up = one('update', Tx('Update'), pick), add = one('new', Tx('Add as a new preset'));
            up.append(v.says); const extra = el('div'), more = fold(extra);
            function set(mode) { st.mode = mode; for (const [r, m] of [[up, 'update'], [add, 'new']]) { r.classList.toggle('on', m === mode); r.radio.checked = m === mode; } v.details.hidden = mode !== 'update'; form.hidden = mode !== 'new'; v.says.hidden = mode !== 'update'; changed(st); }
            // (typing into the form of "new" means that one)
            form.addEventListener('input', () => { if (st.mode !== 'new') set('new'); });
            extra.append(v.details, form); if (names.length) box.append(up, add); box.append(more, extra);
            // (its name was taken: it gets a number, and that is said)
            st.as = n => { add.querySelector('span').textContent = n ? Tx('Add as a new preset, {name}', { name: quoted(n) }) : Tx('Add as a new preset'); };
            set(st.mode); if (best) v.look(best);
            return st;
        }

        // Two installed ones: the source goes into the target
        async function openBetween({ target = '', source = '' }) {
            const body = el('div'), row = el('div', 'up-one on'), l = el('label'), del = el('input'), rest = el('label', 'pkg-chk'); row.style.gridTemplateColumns = '1fr';
            const fits = target ? U.olderOnes(target, api.body(target), others(target)) : U.olderOnes(source, api.body(source), others(source));
            if (target && !source) source = fits.find(f => f.newer)?.name || ''; else if (!target) target = fits.find(f => !f.newer)?.name || '';
            const from = () => ({ name: source, body: kit.came.bodyNow(source), source, gone: del.checked }), v = view(from, () => sync());
            const targets = picker(fits.map(f => f.name).filter(n => n !== source), Tx('Preset to update'), target, '', n => { target = n; again(); }), sources = picker(fits.map(f => f.name).filter(n => n !== target), Tx('The new version'), source, '', n => { source = n; again(); });
            const again = () => v.look(target && source && !api.same(target, source) ? target : '');
            del.type = 'checkbox'; del.checked = true; del.addEventListener('change', () => v.named()); del.setAttribute('data-guide', GUIDE); const words = el('span'); rest.append(del, words);
            l.append(el('span', '', Tx('Update')), targets, el('span', '', Tx('with')), sources); v.says.style.gridColumn = '1'; row.append(l, v.says); body.append(row, rest, fold(v.details), v.details);
            function sync() { words.textContent = Tx('Then delete {name}: all of it is in the updated one', { name: quoted(source) }); rest.hidden = !target || !source || !v.plan || !!v.error; api.primary(!!v.plan && !v.error); }
            const done = api.showDialog({ title: Tx('Update a preset'), body, wide: true, onOpen: () => { again(); sync(); }, buttons: [{ label: Tx('Update'), value: 'go', primary: true, validate: () => (api.same(target, source) ? Tx('Choose two different presets.') : v.problem()) }, { label: Tx('Cancel'), value: api.CANCEL, cancel: true }] });
            if (await done !== 'go') return '';
            try { return await run(v.plan, { to: api.sanitize(v.name.value), choices: v.choices, source, gone: del.checked }); } catch (e) { api.tell(String(e?.message || e)); return ''; }
        }

        // ---- After SillyTavern's own import: a new preset that looks like a new version of one that is there ----
        let offer = null; // { to: the imported one, from }
        function imported(name) {
            offer = null;
            const body = api.body(name), older = Array.isArray(body?.prompts) ? U.olderOnes(name, body, others(name).filter(x => !api.same(x.name, name))).find(f => !f.newer && f.family) : null;
            if (!older) return null;
            offer = { to: name, from: older.name };
            return offer;
        }

        return {
            LOOK, choice, plan, run, back, openBetween, imported,
            offered: name => (offer && offer.to === name && api.names().includes(offer.from) ? offer.from : ''),
            before: name => kit.came?.beforeName?.(name) || '',
        };
    };
})();
