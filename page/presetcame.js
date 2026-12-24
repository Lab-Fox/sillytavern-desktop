// How each preset came (U1): when it was imported, else when it was first used here. What differs from it is one's own, whichever
// tool changed it. The app keeps it (presetorigins.js), the page only what it needs at once. Used by page/aipanel.js (one's own
// regexes in a new version), page/prompteditor.js ("As it came") and page/presets.js (import, duplicate).
// Rules: shared/presetcame.js, for regexes baseOf in shared/promptregex.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.came) return;
    const R = window.__stDesktopPresetCame, X = window.__stDesktopPromptRegex;
    const users = new Set(), offs = [], bodies = new Map(); // bodies: the last ones read { name: promise }
    let recs = null, ready = null, looked = null, oai = null, trying = 0, synced = false, turn = Promise.resolve(), hurry = () => {}, rush = 0;
    const on = () => users.size > 0 && !!R && !!X;
    const ctx = () => window.SillyTavern?.getContext?.();
    const picker = () => ctx()?.getPresetManager?.('openai');
    const op = async (name, ...args) => { try { return await window.__stDesktopPlus?.came?.(name, ...args) || { error: 'no app' }; } catch (e) { return { error: String(e?.message || e) }; } };
    // (writes go one after the other: a slow one must not put back what a later one changed)
    let line = Promise.resolve();
    const write = (...args) => (line = line.then(() => op(...args)));
    const asPreset = body => ({ prompts: body?.prompts, order: R.orderIn(body), extensions: body?.extensions });
    const rec = name => (recs && Object.hasOwn(recs, name) ? recs[name] : null);

    // ---- What was kept before (in this page's storage, until U1) ----
    const OLD = ['stdesk-rx-base', 'stdesk-rx-seen'];
    function old() { try { const [base, seen] = OLD.map(k => JSON.parse(localStorage.getItem(k) || '{}') || {}); return Object.entries(base).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)).map(([n, rx]) => [n, { rx, rxSeen: Object.hasOwn(seen, n) ? seen[n] : null }]); } catch { return []; } }
    const left = new Set(); // the page was closed while one of these went back to the version before
    async function read() {
        const r = await op('all');
        // (without an answer nothing is known, and nothing may be kept: it could replace a good original)
        if (r.error || !r.presets) { ready = null; return; }
        recs = Object.assign(Object.create(null), r.presets);
        for (const n of Object.keys(recs)) if (recs[n].held) left.add(n);
        let all = true;
        for (const [name, marks] of old()) if (!rec(name)?.rx) all = !!(await set(name, { how: 'seen', ...marks }))?.ok && all;
        if (all) for (const k of OLD) localStorage.removeItem(k);
    }
    const start = () => (recs ? Promise.resolve() : ready ??= read().catch(e => { ready = null; console.warn('[SillyTavern+] how the presets came:', e); }));

    // (the page knows it at once; the app writes it)
    async function set(name, what) {
        if (!recs) return { error: 'not read yet' };
        const { text, ...more } = what;
        recs[name] = { how: 'seen', rx: null, rxSeen: null, seen: null, base: null, own: null, ...(rec(name) || {}), ...more, body: text !== undefined || !!rec(name)?.body };
        if (text !== undefined) bodies.delete(name);
        const r = await write('keep', name, what);
        if (r.error && text !== undefined && rec(name)) recs[name].body = false;
        return r;
    }

    // ---- The preset as it is ----
    const chosen = () => { try { return String(ctx()?.mainApi || 'openai') === 'openai' ? picker()?.getSelectedPresetName?.() || '' : ''; } catch { return ''; } };
    const saved = name => { try { return picker()?.getCompletionPresetByName?.(name) || null; } catch { return null; } };
    // (of the preset in use: also what isn't saved)
    function now(name) {
        const m = oai?.promptManager;
        if (m?.activeCharacter && Array.isArray(m.serviceSettings?.prompts) && chosen() === name) return { prompts: m.serviceSettings.prompts, order: m.getPromptOrderForCharacter(m.activeCharacter), extensions: m.serviceSettings.extensions };
        const body = saved(name);
        return body ? asPreset(body) : null;
    }
    function bodyNow(name) {
        // (also while another kind of API is in use: what isn't saved is there all the same)
        let sel = ''; try { sel = picker()?.getSelectedPresetName?.() || ''; } catch { /* starting */ }
        try { if (sel === name && oai?.oai_settings && typeof oai.getChatCompletionPreset === 'function') return oai.getChatCompletionPreset(oai.oai_settings); } catch { /* the saved one */ }
        return saved(name);
    }
    // NemoPresetExt can keep long texts in files of its own: they are fetched, a hint alone would be nothing.
    async function filled(body) {
        if (!R.promptsIn(body).some(p => p.nemoPromptBody)) return body;
        const prompts = await Promise.all(body.prompts.map(async p => {
            if (!p?.nemoPromptBody) return p;
            // (not for ever: SillyTavern waits for us before it saves an import)
            const text = await Promise.race([Promise.resolve(window.NemoColdPrompts?.readBody?.(p)).catch(() => undefined), new Promise(r => { setTimeout(r, 4000); })]), { nemoPromptBody, ...rest } = p;
            return typeof text === 'string' ? { ...rest, content: text } : p;
        }));
        return { ...body, prompts };
    }

    // ---- Looking at the preset in use ----
    const other = (a, b) => (a && !R.alike(a, b) ? b : null);     // (kept only when it is something else)
    const rxOf = name => rec(name)?.rx || null, rxSeenOf = name => rec(name)?.rxSeen || rxOf(name);
    function look() {
        if (!on()) return;
        listen();
        // (while SillyTavern starts it has no presets yet and throws: that would stop its start)
        const name = chosen(), body = name ? saved(name) : null;
        if (!body) return;
        if (looked?.name === name) looked.live = now(name); // (what isn't saved: other lists can have taken its place)
        const was = looked, list = body.extensions?.regex_scripts, ours = body.extensions?.st_desktop_regex, { prompts } = body;
        if (was?.name === name && was.list === list && was.ours === ours && was.prompts === prompts) return;
        looked = { name, list, ours, prompts, live: now(name) };
        const before = was && was.name !== name ? was : null, first = was?.name !== name;
        turn = turn.then(() => rush || new Promise(done => { hurry = done; (window.requestIdleCallback || setTimeout)(done, { timeout: 1500 }); })).then(() => note(name, body, before, first)).catch(e => console.warn('[SillyTavern+] how a preset came:', e));
    }
    // (what was chosen or saved a moment ago is noted first)
    async function settled() { rush++; try { await start(); look(); const mine = turn; hurry(); await mine; } finally { rush--; } }
    // first: it wasn't the one in use until now; before: the one that was
    async function note(name, body, before, first) {
        await start();
        if (!on() || !recs) return;
        if (!synced) { synced = true; const l = picker()?.getPresetList?.()?.preset_names; await op('sync', Array.isArray(l) ? l : Object.keys(l || {})); }
        if (left.delete(name)) { await write('back', name, R.alike(rec(name)?.seen, R.marksIn(await filled(body)))); await again(); }
        const whole = await filled(body), r = rec(name), rx = X.baseOf(asPreset(body)), seen = R.marksIn(whole);
        if (r && !(first && (X.replacedSince(rxSeenOf(name), rx) || R.putAnew(r.seen, seen)))) {
            const what = { rx: r.rx || rx, rxSeen: other(r.rx || rx, rx), seen };
            if (!r.body || !r.base) Object.assign(what, r.body ? { base: R.textMarks(await load(name)) } : { how: 'seen', text: JSON.stringify(R.cleanBody(whole)), base: R.textMarks(whole) });
            const own = wrote(r, whole, what.base || r.base); // (what the user wrote into it at any time: an older copy of it can be imported again)
            if (own) what.own = own;
            else if (r.body && r.base && r.rx && R.alike(r.seen, seen) && JSON.stringify(what.rxSeen) === JSON.stringify(r.rxSeen)) return;
            await set(name, what);
            return;
        }
        // (saved under another name: what is one's own in it is known)
        const from = !r && before ? rec(before.name) : null, live = from && before.live;
        const same = from && Object.keys(seen).length + Object.keys(rx).length > 0 && (R.alike(rx, rxSeenOf(before.name)) || R.alike(rx, X.baseOf(live))) && (R.alike(seen, from.seen) || R.alike(seen, R.marksIn(live)));
        if (same) { await copied(before.name, name, { rx, seen, whole }); return; }
        await set(name, { how: 'seen', text: JSON.stringify(R.cleanBody(whole)), rx, rxSeen: null, seen, base: R.textMarks(whole), own: null });
    }
    // Marks of the user's texts, with those of this body; null: nothing new
    function wrote(r, body, base) {
        const more = Object.keys(R.textMarks(body)).filter(m => !Object.hasOwn(base || {}, m) && !Object.hasOwn(r?.own || {}, m));
        return more.length ? Object.fromEntries([...Object.entries(r?.own || {}), ...more.map(m => [m, '1'])].slice(-3000)) : null;
    }
    async function copied(from, to, marks = null) {
        const { rx = null, seen = null, whole = null } = marks || {};
        if (!marks) await settled(); // (from here it is one step of looking)
        const r = rec(from);
        if (!on() || !r || from === to) return;
        recs[to] = { ...r, before: null }; bodies.delete(to);
        await write('copy', from, to);
        if (rx) { const own = wrote(r, whole, r.base); await set(to, { rxSeen: other(r.rx, rx), seen, ...(own ? { own } : {}) }); }
    }

    // ---- Imported ----
    // body: what is about to be saved. carry(note): puts one's own into it, and says in note.rx how its regexes count from now on.
    // what: only a part of the file is wanted.
    async function imported(name, body, carry, { settings = true, prompts = true } = {}) {
        if (!on() || !name || !Array.isArray(body?.prompts)) { carry?.({}); return; }
        await settled();
        if (!recs) { carry?.({}); return; }
        // (SillyTavern gives a regex its id only later: then what was changed since couldn't be told)
        for (const s of Array.isArray(body.extensions?.regex_scripts) ? body.extensions.regex_scripts : []) if (s && typeof s === 'object' && !s.id) s.id = ctx()?.uuidv4?.() || crypto.randomUUID();
        let it = R.cleanBody(await filled(body)); const was = rec(name)?.body ? await load(name) : null, is = was ? bodyNow(name) : null, rx = X.baseOf(asPreset(it)), note = {};
        const its = ['prompts', 'prompt_order', 'extensions'], half = (a, b) => ({ ...Object.fromEntries(Object.entries(b).filter(([k]) => !its.includes(k))), ...Object.fromEntries(Object.entries(a).filter(([k]) => its.includes(k))) });
        if (!prompts) { if (was) await set(name, { text: JSON.stringify(half(was, it)) }); return; }
        const mine = is && await filled(is), own = { ...(rec(name)?.own || {}), ...(was && mine ? R.textMarks(mine, was) : {}) };
        carry?.(note);
        if (!settings && was) it = half(it, was);
        const came = R.cameAfter(was, mine, it, own);
        await set(name, { how: 'import', text: JSON.stringify(came), rx: note.rx || rx, rxSeen: other(note.rx || rx, X.baseOf(asPreset(body))), seen: R.marksIn(await filled(body)), base: R.textMarks(came), own });
    }
    // (SillyTavern waits for this before it saves)
    const onImport = e => imported(e?.presetName, e?.data, note => kit.ai?.imported?.(e, note));

    async function onRenamed(e) {
        if (e?.apiId !== 'openai' || !e.oldName || !e.newName || e.oldName === e.newName) return;
        await settled();
        if (!rec(e.oldName)) return;
        // (SillyTavern saved it under the new name first, with what wasn't saved before: seen already)
        const there = rec(e.newName), last = there && { rxSeen: other(rec(e.oldName).rx, there.rxSeen || there.rx), seen: there.seen, own: { ...(rec(e.oldName).own || {}), ...(there.own || {}) } };
        recs[e.newName] = recs[e.oldName]; delete recs[e.oldName]; bodies.delete(e.oldName); bodies.delete(e.newName);
        await write('rename', e.oldName, e.newName);
        if (last) await set(e.newName, last);
    }
    // (renaming deletes the old one too, and says so afterwards)
    const onDeleted = e => {
        if (e?.apiId !== 'openai' || !e.name) return;
        setTimeout(async () => {
            if (looked?.name === e.name) looked = null;
            if (!on() || saved(e.name) || !rec(e.name)) return;
            delete recs[e.name]; bodies.delete(e.name);
            await write('gone', e.name);
        }, 3000);
    };
    // Another one was chosen, or this one saved under a new name; what was being worked on is still there.
    const onLeaving = e => { const m = oai?.promptManager; if (looked && e?.presetNameBefore === looked.name && m?.activeCharacter && Array.isArray(m.serviceSettings?.prompts)) looked.live = { prompts: m.serviceSettings.prompts, order: m.getPromptOrderForCharacter(m.activeCharacter), extensions: m.serviceSettings.extensions }; };
    function listen() {
        const c = ctx(), t = c?.eventTypes || c?.event_types;
        if (offs.length || !c?.eventSource || !t) return;
        for (const [name, fn] of [['OAI_PRESET_IMPORT_READY', onImport], ['PRESET_RENAMED', onRenamed], ['PRESET_DELETED', onDeleted], ['OAI_PRESET_CHANGED_BEFORE', onLeaving], ['OAI_PRESET_CHANGED_AFTER', look]]) {
            if (!t[name]) continue;
            // (an error here would stop SillyTavern's own work)
            const safe = async (...args) => { try { await fn(...args); } catch (e) { console.warn('[SillyTavern+] how a preset came:', e); } };
            c.eventSource.on(t[name], safe);
            offs.push(() => c.eventSource.removeListener(t[name], safe));
        }
    }

    async function again() { const all = await write('all'); if (all.presets) recs = Object.assign(Object.create(null), all.presets); bodies.clear(); }

    // ---- Reading ----
    // The preset as it came, or null. (one or two are held: they can be large)
    function load(name) {
        if (!bodies.has(name)) {
            bodies.set(name, start().then(() => (rec(name)?.body ? line.then(() => op('body', name)) : null)).then(r => { if (r?.broken && rec(name)) { recs[name].body = false; bodies.delete(name); if (looked?.name === name) looked = null; } return r?.text ? JSON.parse(r.text) : null; }).catch(() => null));
            if (bodies.size > 2) bodies.delete(bodies.keys().next().value);
        }
        return bodies.get(name);
    }

    kit.came = {
        // who: the part of SillyTavern+ that needs it
        use(who, yes) {
            if (yes) users.add(who); else users.delete(who);
            if (!on()) { for (const f of offs.splice(0)) { try { f(); } catch { /* gone */ } } clearTimeout(trying); trying = 0; looked = null; bodies.clear(); return; }
            start();
            oai || import('/scripts/openai.js').then(m => { oai = m; }, () => { /* the saved ones only */ });
            const again = n => { trying = 0; if (!on() || looked) return; look(); if (!looked && n) trying = setTimeout(again, 1000, n - 1); };
            if (!trying) again(120);
        },
        look, now, imported, copied, load, filled, bodyNow,
        // ---- For an update (page/presetupdate.js) ----
        since: name => rec(name)?.at || Date.now(),
        beforeName: name => rec(name)?.before?.name || '',
        async before(name, what) { await settled(); if (!recs) return { error: 'not read yet' }; const r = await write('before', name, what); if (r.ok) recs[name] = { how: 'seen', rx: null, rxSeen: null, seen: null, base: null, own: null, body: false, ...(rec(name) || {}), before: { name, at: Date.now() } }; return r; },
        beforeOf: async name => (await start(), await line.then(() => op('beforeOf', name)))?.before || null,
        // (saved: the way back there was before goes; else it is there again)
        async settle(name, undo) { const r = await write('settle', name, !!undo); if (undo) await again(); return r; },
        async hold(name, what) { await settled(); return write('hold', name, what); },
        async back(name, drop) { await settled(); const r = await write('back', name, !!drop); await again(); return r; },
        // It is another version now: came: how that one came; rx: how its regexes count; body: what was saved
        async updated(name, { came, rx, body }) {
            await settled();
            const whole = await filled(body);
            return set(name, { how: 'import', text: JSON.stringify(came), rx, rxSeen: other(rx, X.baseOf(asPreset(body))), seen: R.marksIn(whole), base: R.textMarks(came), own: { ...(rec(name)?.own || {}), ...R.textMarks(whole, came) } });
        },
        // A preset is deleted, and may come back (Undo): its record waits under another name. The app drops it after 30 days, like
        // that of every preset that isn't there.
        async shelve(name, back = false) {
            await settled();
            const aside = `~deleted ${name}`, [from, to] = back ? [aside, name] : [name, aside];
            if (!rec(from)) return;
            recs[to] = recs[from]; delete recs[from]; bodies.delete(from); bodies.delete(to);
            await write('rename', from, to);
        },
        settled,
        how: name => rec(name)?.how || '',
        rx: rxOf, rxSeen: rxSeenOf,
        // The regexes of a version that is about to be replaced, looked at first if it isn't the one in use.
        sureRx(name) {
            const r = rec(name), body = r?.rx && looked?.name !== name ? saved(name) : null;
            if (body) { const is = X.baseOf(asPreset(body)); if (X.replacedSince(rxSeenOf(name), is)) return is; }
            return rxOf(name);
        },
        keepRx: (name, rx, is) => set(name, { rx, rxSeen: other(rx, is) }),
    };
})();
