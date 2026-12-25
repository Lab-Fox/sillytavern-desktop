// page/aipanel.js — one button for the AI in SillyTavern+ (Batch 23). Goes into the page with
// page/layout.js (pagekit.js readPart), whose small menu shows this panel.
//
//   Connection             a saved connection, with its model and preset (only when there are some)
//   Model, Preset          open the lists the names in the bar open
//   versions of a prompt   those with a star in the prompt editor (page/promptversions.js)
//   the preset's settings  values its maker marked in the prompts; a change is written there
//   Limit                  SillyTavern's own "Max Response Length"
//   Steady, Wild           the temperature of a request while it is sent; the preset isn't changed
// Nothing is added to the prompt: its order belongs to the preset. The rules are in shared/ai.js
// and shared/presetsettings.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.ai) return;
    const C = window.__stDesktopAi;
    const S = window.__stDesktopPresetSettings;
    if (!C || !S) return;

    const KEY = 'stdesk-ai';
    const HINT = { steady: 'More predictable replies', '': 'As the preset says', wild: 'More surprising replies' };
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const TEMP = { textgenerationwebui: '#temp_textgenerationwebui', novel: '#temp_novel', kobold: '#temp', koboldhorde: '#temp', openai: '#temp_openai' };

    let on = false, api = {}, offs = [], hearing = false, ui = null;
    let reply = false, asking = false;       // a reply is being put together; an add-on's question, maybe in the middle of it
    let picked = { style: '', noTemp: [] };
    let oai = null;                          // SillyTavern's own openai.js: it has the prompts
    let allShown = false;                    // of a preset with many settings
    let picking = null;                      // the list of settings one can add, while it stands in the place of the panel
    const OWN = 'stdesk-ai-own';
    let own = {};                            // { preset: { variable: mark of the value the user chose } }

    function read() {
        try {
            const s = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
            picked = { style: ['steady', 'wild'].includes(s.style) ? s.style : '', noTemp: Array.isArray(s.noTemp) ? s.noTemp.map(String).slice(-40) : [] };
        } catch { picked = { style: '', noTemp: [] }; }
    }
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(picked)); } catch { /* storage off */ }
        sync();
        api.changed?.();
    }
    // What the user chose in the panel: only that stays by itself when a new version of the preset replaces this one.
    const markOf = v => { let h = 5381; for (const ch of String(v)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return `${String(v).length}.${h.toString(36)}`; };
    function readOwn() {
        try { own = JSON.parse(localStorage.getItem(OWN) || '{}') || {}; } catch { own = {}; }
        if (typeof own !== 'object' || Array.isArray(own)) own = {};
    }
    function remember(preset, values) {
        if (!preset || !values.length) return;
        const { [preset]: was, ...rest } = own;
        own = Object.fromEntries([...Object.entries(rest).slice(-199), [preset, { ...was, ...Object.fromEntries(values.map(([n, v]) => [n, markOf(v)])) }]]);
        try { localStorage.setItem(OWN, JSON.stringify(own)); } catch { /* storage off */ }
    }
    // How the regexes of each preset came: page/presetcame.js.
    const X = window.__stDesktopPromptRegex, V = window.__stDesktopVersionRegex;
    function onRenamed(e) {
        if (e?.apiId !== 'openai' || !e.oldName || !e.newName || e.oldName === e.newName) return;
        if (Object.hasOwn(own, e.oldName)) { const { [e.oldName]: mine, ...rest } = own; own = { ...rest, [e.newName]: mine }; try { localStorage.setItem(OWN, JSON.stringify(own)); } catch { /* storage off */ } }
    }
    const chosenIn = preset => (name, value) => Object.hasOwn(own, preset) && own[preset]?.[name] === markOf(value);
    const mainApi = ctx => String(ctx?.mainApi || 'openai');
    const modelOf = ctx => { try { return String((mainApi(ctx) === 'openai' && ctx.getChatCompletionModel?.()) || ''); } catch { return ''; } };
    const noTemp = ctx => { const m = modelOf(ctx); return !!m && picked.noTemp.includes(m); };
    const styled = (ctx, base, to) => { const box = $(TEMP[mainApi(ctx)]); return C.styleTemp(base, to, box?.max, box?.min); };

    // ---- what goes to the AI ----
    // (a text connection doesn't say what a request is for: an add-on's question can come in the middle of a reply)
    function onStart(type, _options, dry) {
        if (dry) return;
        asking = type === 'quiet';
        if (!asking) reply = true;
    }
    function onReady(data, dry) {
        if (dry) return;
        if (asking) { asking = false; return; }
        if (reply && mainApi(getCtx()) !== 'openai') style(data, '');
        reply = false;
    }
    function onEnd() { asking = false; }
    function onStop() { asking = reply = false; }
    function style(data, model) {
        if (!data || typeof data !== 'object') return;
        if (model) {
            // (what a service doesn't take, SillyTavern leaves out)
            const none = data.temperature === undefined, known = picked.noTemp.includes(model);
            if (none !== known) { picked.noTemp = none ? [...picked.noTemp, model].slice(-40) : picked.noTemp.filter(m => m !== model); save(); }
        }
        if (picked.style && data.temperature !== undefined) data.temperature = styled(getCtx(), data.temperature, picked.style) ?? data.temperature;
    }
    const onChatRequest = data => { if (data?.type !== 'quiet') style(data, String(data?.model || '')); };
    function listen() {
        const ctx = getCtx(), t = ctx?.eventTypes;
        if (!on || hearing || !ctx?.eventSource || !t) return;
        hearing = true;
        for (const [name, fn] of [['GENERATION_STARTED', onStart], ['CHAT_COMPLETION_SETTINGS_READY', onChatRequest], ['GENERATE_AFTER_DATA', onReady], ['GENERATION_ENDED', onEnd], ['GENERATION_STOPPED', onStop], ['PRESET_RENAMED', onRenamed]]) {
            if (!t[name]) continue;
            // (an error here would stop the reply)
            const safe = (...args) => { try { fn(...args); } catch (e) { console.warn('[SillyTavern+] AI panel:', e); } };
            ctx.eventSource.on(t[name], safe);
            offs.push(() => ctx.eventSource.removeListener(t[name], safe));
        }
    }

    // ---- the settings in the preset ----
    const FIRST = 6;
    function promptsNow() {
        const m = mainApi(getCtx()) === 'openai' ? oai?.promptManager : null;
        return m?.activeCharacter && Array.isArray(m.serviceSettings?.prompts) ? m : null;
    }
    function presetSettings() {
        const m = promptsNow();
        try { return m ? S.readSettings(m.serviceSettings.prompts, m.getPromptOrderForCharacter(m.activeCharacter)) : []; } catch { return []; }
    }
    const engineOff = () => getCtx()?.powerUserSettings?.experimental_macro_engine === false;
    const drafts = new Map();                // what was typed and refused, until it is mended
    const draftOf = r => `${r.preset}\n${r.setting.prompt}\n${r.setting.name}`;
    // As if it was written into the prompt by hand. make(text): the new text.
    // SillyTavern has the text of a prompt in its form too, and of three in a box of their own: they would bring the old value back.
    function put(m, id, content, make) {
        const prompt = m.serviceSettings.prompts.find(p => p?.identifier === id);
        if (!prompt || prompt.content === content) return;
        prompt.content = content;
        const form = $('#completion_prompt_manager_popup_entry_form_prompt');
        if (form && $('#completion_prompt_manager_popup_entry_form_save')?.dataset.pmPrompt === id) {
            const there = make(form.value);
            if (typeof there === 'string' && there !== form.value) { form.value = there; form.dispatchEvent(new Event('input', { bubbles: true })); }
        }
        if ($(`#${CSS.escape(id)}_prompt_quick_edit_textarea`)) m.updateQuickEdit?.(id, prompt);
    }
    // changes: [[identifier, on]], as if switched in SillyTavern's list
    function switchPrompts(m, changes) {
        const order = m.getPromptOrderForCharacter(m.activeCharacter) || [], counts = m.tokenHandler?.getCounts?.();
        for (const [id, enabled] of changes) {
            const e = order.find(x => x?.identifier === id);
            if (!e || !!e.enabled === enabled) continue;
            e.enabled = enabled;
            if (counts) counts[id] = null;
        }
    }
    const store = m => Promise.resolve(m.saveServiceSettings()).then(() => m.renderDebounced?.()).catch(e => console.warn('[SillyTavern+] AI panel:', e));
    function change(r, value) {
        const s = r.setting;
        if (r.preset !== api.preset()) return; // (another preset came while one typed)
        if (s.kind === 'prompts') {
            const m = promptsNow(), to = m && S.promptChanges(s, value);
            if (Array.isArray(to)) { switchPrompts(m, to); store(m); remember(r.preset, [[s.name, value]]); }
            sync(true);
            return;
        }
        const m = promptsNow(), prompt = m?.serviceSettings.prompts.find(p => p?.identifier === s.prompt);
        const was = prompt?.content, how = { longForm: !engineOff() }, done = S.writeSetting(was, s.name, value, how);
        if (done.error) {
            drafts.set(draftOf(r), { text: String(value), error: done.error });
            note(r, done.error);
            // (the panel is closing: nobody would see it)
            if (ui?.box.closest('.menu')?.hidden !== false) window.toastr?.warning(done.error, `${s.label}: not changed`);
            return;
        }
        drafts.delete(draftOf(r));
        note(r, '');
        remember(r.preset, [[s.name, done.value]]);
        if (done.content !== was) {
            put(m, s.prompt, done.content, t => S.writeSetting(t, s.name, value, how).content);
            store(m);
        }
        sync(true);
    }

    // ---- versions of a prompt, those with a star ----
    // Switched by the prompt editor: its regexes go along, and Undo there takes it back.
    const PV = window.__stDesktopPromptVersions, editor = () => { const e = kit.parts?.prompteditor; return e?.canOpen?.() ? e : null; };
    function starred() {
        const m = editor() && PV ? promptsNow() : null;
        try {
            if (!m) return { rows: [], back: 0 };
            const all = PV.versionsIn(m.serviceSettings.extensions, m.serviceSettings.prompts), on = new Map((m.getPromptOrderForCharacter(m.activeCharacter) || []).map(o => [o?.identifier, o?.enabled !== false]));
            return { back: Object.values(all).filter(r => r.back).length, rows: m.serviceSettings.prompts.filter(p => all[p?.identifier]?.star && on.has(p.identifier)).map(p => ({ id: p.identifier, name: window.__stDesktopPromptEditor?.plainName(p) || p.name || p.identifier, sent: on.get(p.identifier), on: all[p.identifier].on, list: all[p.identifier].list.map(v => [v.id, v.name]) })) };
        } catch { return { rows: [], back: 0 }; }
    }
    let swapping = false;
    async function swapVersions(run) {
        if (swapping) return;
        swapping = true;
        try { const lost = await run(editor()?.inList); if (typeof lost === 'string' && lost) window.toastr?.info(lost); } catch (e) { console.warn('[SillyTavern+] AI panel:', e); } finally { swapping = false; }
        sync(true); api.changed?.();
    }
    function syncVersions() {
        const { rows, back } = starred(), mark = JSON.stringify([api.preset(), rows, back]);
        if (mark === ui.versMark) return;
        const had = ui.versions.contains(ui.box.getRootNode().activeElement) && ui.box.getRootNode().activeElement.dataset.id;
        ui.versMark = mark; ui.versions.hidden = !rows.length && !back;
        ui.versions.replaceChildren(...rows.map(r => {
            const s = el('select'), box = el('div', 'ai-value'), l = row(r.name, box);
            for (const [v, name] of r.list) { const o = el('option', '', name); o.value = v; s.append(o); }
            s.value = r.on; s.dataset.id = r.id; s.setAttribute('data-guide', 'ai-version'); s.setAttribute('aria-label', `Version of ${r.name}`);
            s.addEventListener('change', () => swapVersions(e => e?.choose(r.id, s.value)));
            l.classList.add('ai-setting'); l.classList.toggle('ai-off', !r.sent); l.firstChild.title = r.sent ? r.name : `${r.name}: off in the list of prompts, so it isn't sent`; box.append(s);
            return l;
        }), ...(back ? [button('ai-more', `Back to my ${back === 1 ? 'version' : `${back} versions`}`, 'ai-version', () => swapVersions(e => e?.back()))] : []));
        if (had) ui.versions.querySelector(`[data-id="${CSS.escape(had)}"]`)?.focus();
        api.resized?.();
    }

    // ---- a new version of a preset: one's own values stay ----
    let offered = null;                      // { to, from, old }: a preset that was imported under a new name, and the one before as it was then
    const orderIn = body => { const all = Array.isArray(body?.prompt_order) ? body.prompt_order : []; return (all.find(o => String(o?.character_id) === '100001') || all[0])?.order; };
    const asPreset = body => ({ prompts: body.prompts, order: orderIn(body), extensions: body.extensions });
    const picker = () => getCtx()?.getPresetManager?.('openai');
    const presetNow = name => kit.came?.now(name) || null;    // (of the preset in use: as it is now, also what isn't saved)
    const newId = () => getCtx()?.uuidv4?.() || crypto.randomUUID();
    const ownRegexes = (old, next, base) => { try { return X?.carryRegexes(old, next, base, { newId }) || null; } catch (e) { console.warn('[SillyTavern+] regexes of the version before:', e); return null; } };
    // What would stay in this preset, from the version before: { from, kept, lost, contents, enabled, rx: the regexes }, or null.
    // The same name: it is replaced and nobody is asked, so only what the user chose. Another name: a click decides, so all that differs.
    const worth = r => r.kept.length > 0 || r.lost.length > 0 || r.contents.size > 0 || !!r.rx?.any || r.rx?.lost.length > 0;
    function fromBefore(name, next) {
        try {
            const list = picker()?.getPresetList?.()?.preset_names, all = Array.isArray(list) ? list : Object.keys(list || {});
            for (const from of all.includes(name) ? [name] : S.previousPreset(name, all)) {
                const old = presetNow(from), base = kit.came?.sureRx(from), rx = old && base ? ownRegexes(old, next, base) : null;
                if (from !== name && !S.readSettings(old?.prompts, old?.order).length && !rx?.any) continue;
                return { from, old, base, ...S.carryOver(old, next, from === name ? { mine: chosenIn(name) } : {}), rx };
            }
            return null;
        } catch (e) { console.warn('[SillyTavern+] settings of the version before:', e); return null; }
    }
    const short = k => `${k.label}: ${k.value.length > 30 ? `${k.value.slice(0, 29)}…` : k.value}`;
    const some = list => list.slice(0, 4).map(short).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');
    const named = list => list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
    function saidKept(r) {
        const rx = r.rx, says = [r.kept.length ? some(r.kept) : r.contents.size ? 'What you added to the panel' : '', rx?.kept.length ? `${rx.kept.length === 1 ? 'regex' : `${rx.kept.length} regexes`}: ${named(rx.kept)}` : rx?.any ? 'what your regexes are attached to' : '',
            r.lost.length ? `not possible any more: ${some(r.lost)}` : '', rx?.lost.length ? `the new version has its own: ${named(rx.lost)}` : ''].filter(Boolean).join('; ');
        return says && says[0].toUpperCase() + says.slice(1);
    }
    // Before a preset is saved by an import. body is changed when apply is asked for.
    // sure: the same name, so it is kept without a question
    // note: it is imported now; note.rx: how its regexes count from now on (page/presetcame.js keeps it)
    function keepIn(name, body, { apply = false, note = null } = {}) {
        const order = orderIn(body), r = Array.isArray(body?.prompts) ? fromBefore(name, asPreset(body)) : null;
        // (also with nothing to add: it can be one's own copy, and what is one's own in it stays known. Not wanted: all of it is the maker's)
        if (note && r?.rx && (apply || !r.rx.any)) note.rx = r.rx.base;
        if (!r || !worth(r)) return null;
        if (apply) {
            if (r.rx?.any) { const was = body.extensions?.regex_scripts; body.extensions = V.orphaned(V.applied(X.withLinks({ ...(body.extensions || {}), regex_scripts: r.rx.scripts }, r.rx.links), body.prompts, was), body.prompts, r.old?.extensions, r.rx.ids, was); }
            for (const p of body.prompts) if (r.contents.has(p?.identifier)) p.content = r.contents.get(p.identifier);
            for (const e of order || []) if (r.enabled.has(e?.identifier)) e.enabled = r.enabled.get(e.identifier);
            remember(name, r.kept.map(k => [k.name, k.raw]));
        }
        return { from: r.from, sure: r.from === name, any: r.kept.length > 0 || r.contents.size > 0 || !!r.rx?.any, said: saidKept(r), old: r.old, base: r.base };
    }
    // SillyTavern's own import. The same name: replaced, so one's values stay. A new name: the panel offers it.
    function onImport(e, note) {
        if (!on || !e?.data || !e.presetName) return;
        const r = keepIn(e.presetName, e.data);
        keepIn(e.presetName, e.data, { apply: !!r?.sure && r.any, note });
        if (!r) return;
        if (!r.sure) { if (r.any) offered = { to: e.presetName, from: r.from, old: structuredClone(r.old), base: r.base }; return; }
        window.toastr?.info(r.said, r.any ? 'Your settings are kept' : 'Your settings');
    }
    function beforeNow() {
        const now = offered && offered.to === api.preset() && promptsNow() ? presetNow(offered.to) : null;
        // (looked at again only when the regexes there are others)
        const l = now?.extensions?.regex_scripts, ours = now?.extensions?.[X?.LINKS];
        if (now && offered.base && (!offered.rx || offered.rx.l !== l || offered.rx.ours !== ours)) offered.rx = { l, ours, r: ownRegexes(offered.old, now, offered.base) };
        try { const r = now && { ...S.carryOver(offered.old, now), rx: offered.base ? offered.rx.r : null }; return r && (r.kept.length || r.contents.size || r.rx?.any) ? r : null; } catch { return null; }
    }
    function syncOffered() {
        // (it can go into the one before: page/presetupdate.js)
        const older = kit.parts?.presets?.updates?.(api.preset()) || '';
        if (older) { ui.before.hidden = false; ui.before.textContent = `Update “${older}” with it`; ui.before.title = 'What you changed there stays'; return; }
        const r = beforeNow();
        ui.before.hidden = !r;
        if (r) { ui.before.textContent = `Use my ${r.kept.length || r.contents.size ? 'settings' : 'regexes'} from ${offered.from}`; ui.before.title = saidKept(r); }
    }
    function useBefore() {
        const older = kit.parts?.presets?.updates?.(api.preset()) || '';
        if (older) { const source = api.preset(); api.close?.(); kit.parts.presets.openUpdate({ target: older, source }); return; }
        const m = promptsNow(), r = m && beforeNow();
        if (!r) return;
        // (a prompt that is open and was changed there isn't overwritten)
        for (const [id, content] of r.contents) { const was = m.serviceSettings.prompts.find(p => p?.identifier === id)?.content; put(m, id, content, t => (t === was ? content : t)); }
        switchPrompts(m, r.enabled);
        remember(offered.to, r.kept.map(k => [k.name, k.raw]));
        if (r.rx?.any) useRegexes(m, offered.to, r.rx, offered.old);
        offered = null;
        store(m);
        sync(true);
    }
    async function useRegexes(m, name, rx, old) {
        const first = !m.serviceSettings.extensions?.regex_scripts?.length, at = X.baseOf(presetNow(name));
        const was = m.serviceSettings.extensions?.regex_scripts;
        m.serviceSettings.extensions = V.orphaned(V.applied(X.withLinks({ ...(m.serviceSettings.extensions || {}), regex_scripts: rx.scripts }, rx.links), m.serviceSettings.prompts, was), m.serviceSettings.prompts, old?.extensions, rx.ids, was);
        kit.came?.keepRx(name, X.baseWith(kit.came.rx(name) || at, at, rx.base), kit.came.rxSeen(name) || at);
        try {
            // (the preset had none, so nobody was asked whether its regexes may run)
            if (first) (await import('/scripts/extensions/regex/engine.js')).allowPresetScripts('openai', name);
            const st = await import('/script.js');
            if (!st.is_send_press) await st.reloadCurrentChat();
        } catch { /* seen with the next chat */ }
    }

    // ---- settings a preset could have: variables it uses already ----
    let could = { mark: '', n: 0, some: false }, counting = 0;
    const offersNow = () => { const m = promptsNow(); try { return m ? S.offers(m.serviceSettings.prompts, m.getPromptOrderForCharacter(m.activeCharacter) || []) : []; } catch { return []; } };
    // (a big preset takes some ms the first time: after the panel is there)
    function syncOffers() {
        const m = promptsNow(), mark = m ? `${api.preset()}|${m.serviceSettings.prompts.reduce((n, p) => n + (p?.content?.length || 0), 0)}|${(m.getPromptOrderForCharacter(m.activeCharacter) || []).map(e => +!!e?.enabled).join('')}` : '';
        const show = () => { if (!ui) return; const hide = !could.n, says = could.some ? 'Change this list' : 'Add settings from this preset'; if (ui.add.textContent !== says) ui.add.textContent = says; if (ui.add.hidden !== hide) { ui.add.hidden = hide; ui.group.hidden = !ui.rows.length && hide && ui.before.hidden; api.resized?.(); } };
        if (mark === could.mark) { show(); return; }
        clearTimeout(counting);
        counting = setTimeout(() => { const all = on ? offersNow() : []; could = { mark, n: all.length, some: all.some(o => o.shown) }; show(); }, 30);
    }
    function tickOffer(o, wanted) {
        const m = promptsNow(), p = m?.serviceSettings.prompts.find(x => x?.identifier === o.prompt);
        if (!p) return;
        const make = t => (wanted ? S.showSetting(t, o) : S.hideSetting(t, o.name));
        put(m, o.prompt, make(p.content), make);
        store(m);
        if (wanted && o.value) remember(api.preset(), [[o.name, o.value]]);
    }
    // The list takes the place of the panel until "Done".
    function openPicker() {
        const list = offersNow(), of = api.preset(), view = el('div', 'ai-panel ai-add'), box = el('div', 'ai-offers'), menu = ui.box.parentNode;
        const search = el('input');
        Object.assign(search, { type: 'text', placeholder: `Search ${list.length}`, autocomplete: 'off', spellcheck: false });
        search.setAttribute('aria-label', 'Search these settings');
        search.setAttribute('data-guide', 'ai-offer');
        search.hidden = list.length <= 10;
        const rows = list.map(o => {
            const l = el('label', 'ai-offer'), c = el('input'), what = o.names ? (o.names.length > 1 ? `${o.names.length} choices` : 'On / off') : o.value;
            c.type = 'checkbox'; c.checked = !!o.shown;
            c.setAttribute('data-guide', 'ai-offer');
            c.addEventListener('change', () => { if (of !== api.preset()) { back(); return; } tickOffer(o, c.checked); });
            l.append(c, el('span', '', o.label), el('small', '', what));
            l.title = o.names ? o.names.join('\n').slice(0, 600) : `${o.label}: ${o.value}`;
            l.words = [o.label, o.name, ...(o.names || [])].join('\n').toLowerCase();
            return l;
        });
        search.addEventListener('input', () => { const q = search.value.trim().toLowerCase(); for (const l of rows) l.hidden = !!q && !l.words.includes(q); });
        const back = () => { if (!view.isConnected || !ui) return; picking = null; view.replaceWith(ui.box); sync(true); api.resized?.(); ui.add.hidden ? ui.preset.focus() : ui.add.focus(); };
        const done = button('ai-save', 'Done', 'ai-offer-done', back), end = el('div', 'ai-row');
        end.append(el('span'), done);
        box.append(...rows);
        view.append(el('div', 'ai-hint ai-lead', 'Show these in the panel:'), search, box, end);
        menu.replaceChild(view, ui.box);
        picking = { view, of, back };
        api.resized?.();
        (search.hidden ? rows[0]?.firstChild : search)?.focus();
    }

    // ---- the panel ----
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    function button(cls, text, guide, run) {
        const b = el('button', cls, text);
        b.type = 'button';
        b.setAttribute('data-guide', guide);
        b.addEventListener('click', run);
        return b;
    }
    function row(name, ...what) {
        const r = el('div', 'ai-row');
        r.append(el('span', 'ai-name', name), ...what);
        return r;
    }
    // Right under what is wrong.
    function note(r, text) {
        if (r.note.textContent === text) return;
        r.note.textContent = text;
        r.note.hidden = !text;
        api.resized?.();
    }
    function settingRow(s) {
        const r = row(s.label), box = el('div', 'ai-value'), put = value => change(r, value), one = s.kind === 'prompts' && s.choices.length === 1;
        r.classList.add('ai-setting');
        r.setting = s;
        r.preset = api.preset();
        r.note = el('div', 'ai-hint ai-note');
        r.note.hidden = true;
        r.note.setAttribute('role', 'status');
        r.firstChild.title = s.label;
        let c;
        if (s.kind === 'switch' || one) { c = button('ai-switch', '', 'ai-setting', () => put(one ? (r.setting.value ? '' : r.setting.choices[0]) : !S.isOn(r.setting.value))); c.setAttribute('role', 'switch'); }
        else {
            c = el({ choice: 'select', prompts: 'select', text: 'textarea' }[s.kind] || 'input');
            c.setAttribute('data-guide', 'ai-setting');
            if (s.kind === 'number') { c.type = 'text'; c.inputMode = 'decimal'; if (s.min !== undefined) c.title = `${s.min} to ${s.max}`; }
            if (s.kind === 'text') c.rows = 1;
            if (s.kind === 'prompts') c.addEventListener('change', () => put(c.value));
            else c.addEventListener('change', () => { if (c.value.trim() !== r.setting.value) put(c.value); else { drafts.delete(draftOf(r)); note(r, ''); sync(true); } });
            if (c.tagName !== 'SELECT') c.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); c.blur(); c.focus(); } });
        }
        c.setAttribute('aria-label', s.label);
        const back = button('ai-back', '', 'ai-setting-back', () => { put(r.setting.kind === 'switch' ? S.isOn(r.setting.initial) : r.setting.initial); c.focus(); });
        back.append(el('i', 'fa-solid fa-rotate-left'));
        back.setAttribute('aria-label', 'Back to the start value');
        box.append(back, c);
        if (s.kind === 'number' && s.unit) box.append(el('span', '', s.unit));
        r.append(box);
        r.control = c; r.back = back;
        return r;
    }
    // Rows are made anew only when the preset has other settings: a value being typed stays.
    function syncSettings(force) {
        const all = presetSettings(), of = api.preset(), same = all.map(s => [of, s.prompt, s.name, s.label, s.kind, s.unit, s.min, s.max, s.choices, s.names]);
        const names = JSON.stringify([of, all.map(s => s.name)]), mark = JSON.stringify([same, allShown && names === ui.names]);
        if (mark !== ui.mark) {
            if (ui.names !== undefined && names !== ui.names) allShown = false;
            const many = all.length > FIRST && !allShown;
            ui.names = names;
            ui.mark = JSON.stringify([same, allShown]);
            ui.rows = (many ? all.slice(0, FIRST) : all).map(settingRow);
            ui.settings.replaceChildren(...ui.rows.flatMap(r => [r, r.note]));
            if (many) ui.settings.append(button('ai-more', `${all.length - FIRST} more`, 'ai-setting-more', () => { allShown = true; sync(); ui.rows[FIRST]?.control.focus(); }));
            ui.group.hidden = !all.length && ui.add.hidden && ui.before.hidden;
            api.resized?.();
        }
        const typing = !force && ui.box.getRootNode().activeElement;
        ui.rows.forEach((r, i) => {
            const s = all[i], c = r.control;
            r.setting = s;
            r.back.hidden = s.kind === 'prompts' || s.initial === undefined || (s.kind === 'switch' ? S.isOn(s.initial) === S.isOn(s.value) : s.initial === s.value);
            if (s.initial !== undefined) r.back.title = `Back to ${s.initial || 'nothing'}`;
            if (s.kind === 'switch') { c.setAttribute('aria-checked', String(S.isOn(s.value))); return; }
            if (s.kind === 'prompts') {
                if (s.choices.length === 1) { c.setAttribute('aria-checked', String(!!s.value)); return; }
                const list = [...(s.several ? [['\n', 'Several']] : []), ['', 'None'], ...s.choices.map((id, k) => [id, s.names[k]])], now = s.several ? '\n' : s.value;
                if (JSON.stringify([...c.options].map(o => [o.value, o.textContent])) !== JSON.stringify(list)) c.replaceChildren(...list.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
                if (c.value !== now) c.value = now;
                return;
            }
            if (s.kind === 'choice') {
                const list = s.choices.includes(s.value) ? s.choices : [s.value, ...s.choices]; // (what is there stays, also when it isn't in the list)
                if (JSON.stringify([...c.options].map(o => o.value)) !== JSON.stringify(list)) c.replaceChildren(...list.map(v => { const o = el('option', '', v || '(nothing)'); o.value = v; return o; }));
            }
            const draft = drafts.get(draftOf(r));
            if (draft) note(r, draft.error);
            if (c !== typing && c.value !== (draft?.text ?? s.value)) c.value = draft?.text ?? s.value;
        });
        ui.engine.hidden = !all.length || !engineOff();
        syncOffered();
        syncOffers();
        ui.group.hidden = !all.length && ui.add.hidden && ui.before.hidden;
    }
    function segments(name, guide, choices, pick) {
        const box = el('div', 'ai-seg');
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', name);
        for (const [value, text] of choices) { const b = button('', '', guide, () => pick(value)); b.dataset.value = value; b.append(el('span', '', text), el('small')); box.append(b); }
        return box;
    }
    const limitBox = ctx => (mainApi(ctx) === 'openai' ? $('#openai_max_tokens') : $('#amount_gen'));
    function setLimit() {
        const box = limitBox(getCtx()), n = box && C.cleanLimit(ui.limit.value, { min: box.min, max: box.max });
        if (n != null && String(n) !== box.value) {
            box.value = String(n);
            const jq = window.jQuery;
            if (jq) jq(box).trigger('input'); else box.dispatchEvent(new Event('input', { bubbles: true }));
        }
        sync(true);
    }
    // into: the layout's menu, emptied.
    function draw(into, { byKey = false } = {}) {
        kit.parts.presets?.check?.(); // (SillyTavern doesn't say so when it saves a preset itself)
        const box = el('div', 'ai-panel');
        const list = (guide, key) => { const b = button('ai-pick', '', guide, e => api.pick(key, e.detail === 0)); b.append(el('span'), el('i', 'fa-solid fa-chevron-down')); return b; };
        const go = (text, guide, run) => { const b = button('ai-go', text, guide, run); b.append(el('i', 'fa-solid fa-chevron-right')); return b; };
        const limit = el('input');
        Object.assign(limit, { type: 'text', inputMode: 'numeric', title: 'A reply is cut off here (SillyTavern: Max Response Length)' });
        limit.setAttribute('aria-label', 'Limit in tokens');
        limit.setAttribute('data-guide', 'ai-limit');
        limit.addEventListener('change', setLimit);
        limit.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setLimit(); } });
        ui = {
            box, limit, connection: list('ai-connection', 'connection'), model: list('ai-model', 'model'), preset: list('ai-preset', 'preset'),
            save: button('ai-save', 'Save', 'ai-save', async () => { ui.save.disabled = true; try { await kit.parts.presets?.save?.(); } finally { if (ui) ui.save.disabled = false; sync(); } }),
            what: el('span', 'ai-what'),
            hint: el('div', 'ai-hint'),
            style: segments('Temperature', 'ai-style', [['steady', 'Steady'], ['', 'Preset'], ['wild', 'Wild']], v => { picked.style = v; save(); }),
        };
        // (the settings come right after the preset they belong to)
        Object.assign(ui, { versions: el('div', 'ai-group'), group: el('div', 'ai-group'), settings: el('div', 'ai-settings'), rows: [], engine: el('div', 'ai-hint', 'SillyTavern\'s "Experimental Macro Engine" is off: some of these may do nothing') });
        ui.before = button('ai-more', '', 'ai-setting-before', useBefore);
        ui.add = button('ai-more', 'Add settings from this preset', 'ai-setting-add', openPicker);
        ui.versions.hidden = ui.group.hidden = ui.engine.hidden = ui.before.hidden = ui.add.hidden = true;
        ui.group.append(ui.before, ui.settings, ui.engine, ui.add);
        ui.unsaved = el('div', 'ai-row ai-unsaved');
        ui.unsaved.append(ui.what, ui.save);
        const tokens = el('span', 'ai-limit');
        tokens.append(limit, el('span', '', 'tokens'));
        ui.saved = row('Connection', ui.connection);
        box.append(ui.saved, row('Model', ui.model), row('Preset', ui.preset), ui.unsaved, ui.versions, ui.group, row('Limit', tokens), row('Temperature', ui.style), ui.hint, el('hr'),
            go('Edit prompts', 'ai-prompts', () => api.prompts()), go('All settings', 'ai-all', () => api.all()));
        into.append(box);
        sync();
        if (byKey) (ui.saved.hidden ? ui.model : ui.connection).focus();
    }
    // Only what differs is touched: a pressed button keeps the keyboard, a number being typed stays.
    function sync(force = false) {
        // (while the list is open the panel is out of the page, but not gone)
        if (picking?.view.isConnected) { if (picking.of !== api.preset()) picking.back(); return; }
        picking = null;
        if (!ui?.box.isConnected) { ui = null; return; }
        const ctx = getCtx(), put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
        const saved = api.connection?.() || '';
        ui.saved.hidden = !saved; put(ui.connection.firstChild, saved); ui.connection.title = saved;
        put(ui.model.firstChild, api.model()); ui.model.title = api.model();
        put(ui.preset.firstChild, api.preset()); ui.preset.title = api.preset();
        const changed = kit.parts.presets?.unsaved?.() || [];
        const appears = ui.unsaved.hidden === !!changed.length;
        ui.unsaved.hidden = !changed.length;
        if (appears) api.resized?.();
        put(ui.what, 'Not saved');
        syncVersions();
        syncSettings(force);
        ui.unsaved.title = changed.length ? `Changed: ${changed.map(k => k.replace(/^openai_/, '').replace(/_/g, ' ')).join(', ')}` : '';
        const none = noTemp(ctx), base = Number($(TEMP[mainApi(ctx)])?.value);
        ui.style.classList.toggle('none', none); // (only pale: it may take one again, after another reasoning effort for example)
        put(ui.hint, none ? 'This model took no temperature last time' : HINT[picked.style]);
        for (const b of ui.style.children) {
            b.setAttribute('aria-pressed', String(b.dataset.value === picked.style));
            b.title = HINT[b.dataset.value];
            put(b.lastChild, !none && Number.isFinite(base) ? String(styled(ctx, base, b.dataset.value)) : '');
        }
        const box = limitBox(ctx);
        if (box && (force || ui.box.getRootNode().activeElement !== ui.limit) && ui.limit.value !== box.value) ui.limit.value = box.value;
    }

    kit.ai = {
        // a: { connection(), model(), preset(): their names; pick('connection'|'model'|'preset'), prompts(), all(): opens them; changed(): the button says something else }
        enable(a) { api = a || {}; if (!on) { on = true; kit.came?.use('ai', true); read(); readOwn(); if (!oai) import('/scripts/openai.js').then(m => { oai = m; sync(); }, () => { /* no settings then */ }); } listen(); },
        disable() {
            if (!on) return;
            on = false; hearing = false; kit.came?.use('ai', false); ui = picking = offered = null; onStop();
            for (const f of offs.splice(0)) { try { f(); } catch { /* gone */ } }
        },
        refresh() { if (on) { listen(); kit.came?.look(); sync(); } },
        draw,
        // For an import (page/presets.js): what stays of one's own settings, { from, said } or null.
        keep: (name, body, o) => (on ? keepIn(name, body, o) : null),
        // The same for SillyTavern's own import (page/presetcame.js calls it, before it is saved).
        imported: onImport,
        words: () => (on ? C.pickedWords(picked, { noTemp: noTemp(getCtx()) }) : ''),
        unsaved: () => (on ? kit.parts.presets?.unsaved?.() || [] : []),
    };
})();
