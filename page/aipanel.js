// page/aipanel.js — what one changes often about the AI, in SillyTavern's own panel "Presets" (Batch 51; before that a small panel
// of its own). Goes into the page with page/layout.js (pagekit.js readPart), which turns it on.
//
//   Quick settings         under "Max Response Length" and "Streaming"; open while there is something in them:
//     versions of a prompt     those with a star in the prompt editor (page/promptversions.js)
//     the preset's settings    values its maker marked in the prompts; a change is written there
//     switches                 of prompts the user put here (kept in the preset, shared/presetsettings.js)
// Nothing is added to the prompt: its order belongs to the preset. The rules are in
// shared/presetsettings.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.ai) return;
    const S = window.__stDesktopPresetSettings;
    if (!S) return;

    const SHUT = 'stdesk-ai-shut', PANEL = '#left-nav-panel';
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    const STYLE = `
        :host { display: block; width: 100%; margin: 12px 0; color: var(--SmartThemeBodyColor, #e8ebf0); font-size: 14px; }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        button { padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
        .ai-panel { border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 11px; padding: 4px 12px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 4%, transparent); }
        .ai-head { display: flex; align-items: center; gap: 10px; min-height: 34px; } .ai-fold { flex: 1 1 auto; display: flex; align-items: center; gap: 9px; height: 34px; text-align: left; font-weight: 600; }
        .ai-fold i { width: 12px; font-size: 10.5px; opacity: 0.65; transition: rotate 0.12s; } .ai-fold[aria-expanded="false"] i { rotate: -90deg; } .none .ai-fold i { display: none; }
        .ai-plus { height: 28px; padding: 0 9px; border-radius: 8px; font-size: 13px; opacity: 0.8; } .ai-plus:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .ai-body { padding-bottom: 5px; } .ai-setting { min-height: 38px !important; }
        .ai-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 42px; }
        .ai-name { opacity: 0.7; flex: 0 0 auto; }
        .ai-hint { text-align: right; font-size: 12px; opacity: 0.78; margin: 3px 0 0; } .ai-hint:empty { display: none; }
        .ai-setting .ai-name { flex: 0 1 auto; min-width: 60px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-value { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; max-width: 210px; flex: 0 0 auto; }
        .ai-value span { opacity: 0.78; font-size: 13px; max-width: 70px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-value input, .ai-value select, .ai-value textarea { height: 30px; padding: 0 10px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: none; outline: none; box-sizing: border-box; min-width: 0; margin: 0; }
        .ai-value input { width: 74px; text-align: right; }
        .ai-off { opacity: 0.6; }
        .ai-value select { max-width: 176px; padding: 0 6px; cursor: pointer; text-overflow: ellipsis; }
        .ai-value option { color: var(--SmartThemeBodyColor); background: var(--SmartThemeBlurTintColor); }
        .ai-value textarea { width: 176px; height: auto; min-height: 30px; max-height: 104px; padding: 5px 10px; line-height: 1.35; resize: none; field-sizing: content; }
        .ai-value :is(input, select, textarea):focus { border-color: var(--SmartThemeQuoteColor); }
        .ai-switch { position: relative; width: 40px; height: 22px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 11px; }
        .ai-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: currentColor; opacity: 0.6; transition: translate 0.12s; }
        .ai-switch[aria-checked="true"] { background: var(--SmartThemeQuoteColor); }
        .ai-switch[aria-checked="true"]::after { translate: 18px; background: #14161c; opacity: 1; }
        .ai-back { width: 24px; height: 24px; border-radius: 7px; font-size: 11.5px; opacity: 0.55; }
        .ai-back:hover, .ai-more:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .ai-more { width: 100%; min-height: 30px; border-radius: 9px; opacity: 0.7; font-size: 13px; overflow-wrap: anywhere; }
        .ai-lead { padding: 7px 8px 3px; font-size: 12.5px; font-weight: 600; opacity: 0.78; }
        .ai-add > input { width: 100%; height: 32px; padding: 0 10px; margin: 2px 0 6px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: none; outline: none; box-sizing: border-box; }
        .ai-add > input:focus { border-color: var(--SmartThemeQuoteColor); }
        .ai-offers { max-height: min(380px, 55vh); overflow-y: auto; margin: 0 -8px; }
        .ai-offer { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 8px; border-radius: 9px; cursor: pointer; }
        .ai-offer[hidden] { display: none; }
        .ai-offer:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .ai-offer input { appearance: none; flex: none; display: grid; place-content: center; margin: 0; width: 17px; height: 17px; border: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor) 45%, transparent); border-radius: 5px; cursor: pointer; }
        .ai-offer input:checked { border-color: var(--SmartThemeQuoteColor); background: var(--SmartThemeQuoteColor); }
        .ai-offer input:checked::before { content: ""; width: 10px; height: 10px; background: #14161c; clip-path: polygon(14% 44%, 0 65%, 40% 100%, 100% 16%, 84% 4%, 38% 67%); }
        .ai-offer input:focus-visible { outline: 2px solid var(--SmartThemeQuoteColor); outline-offset: 2px; }
        .ai-offer span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-offer small { flex: 0 1 auto; max-width: 45%; opacity: 0.78; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-note { color: var(--SmartThemeQuoteColor); opacity: 1; }
        .ai-unsaved { color: var(--SmartThemeQuoteColor); }
        .ai-what::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 8px; border-radius: 50%; background: currentColor; vertical-align: middle; }
        .ai-save { height: 30px; padding: 0 14px; border: 1px solid currentColor; border-radius: 9px; font-weight: 600; }
        .ai-save:disabled { opacity: 0.5; }
    `;
    let on = false, api = {}, offs = [], hearing = false, ui = null;
    let oai = null;                          // SillyTavern's own openai.js: it has the prompts
    let allShown = false;                    // of a preset with many settings
    let picking = null;                      // the list of settings one can add, while it stands in the place of the panel
    const OWN = 'stdesk-ai-own';
    let own = {};                            // { preset: { variable: mark of the value the user chose } }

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
    function listen() {
        const ctx = getCtx(), t = ctx?.eventTypes;
        if (!on || hearing || !ctx?.eventSource || !t) return;
        hearing = true;
        for (const [name, fn] of [['PRESET_RENAMED', onRenamed]]) {
            if (!t[name]) continue;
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
    // The list of prompts and the text beside it change the same prompts: one step for Undo there (page/prompteditor.js)
    const asStep = run => { const e = kit.parts?.prompteditor; return e?.edited ? e.edited(run) : run(); };
    const store = m => Promise.resolve(m.saveServiceSettings()).then(() => m.renderDebounced?.()).catch(e => console.warn('[SillyTavern+] AI panel:', e));
    function change(r, value) {
        const s = r.setting;
        if (r.preset !== api.preset()) return; // (another preset came while one typed)
        if (s.kind === 'prompts') {
            const m = promptsNow(), to = m && S.promptChanges(s, value);
            if (Array.isArray(to)) { asStep(() => switchPrompts(m, to)); store(m); remember(r.preset, [[s.name, value]]); }
            sync(true);
            return;
        }
        const m = promptsNow(), prompt = m?.serviceSettings.prompts.find(p => p?.identifier === s.prompt);
        const was = prompt?.content, how = { longForm: !engineOff() }, done = S.writeSetting(was, s.name, value, how);
        if (done.error) {
            drafts.set(draftOf(r), { text: String(value), error: done.error });
            note(r, done.error);
            // (the panel was closed: nobody would see it)
            setTimeout(() => { if (!inSight()) window.toastr?.warning(done.error, Tx('{s}: not changed', { s: s.label })); }, 350); // (a click beside the panel says so before it closes it)
            return;
        }
        drafts.delete(draftOf(r));
        note(r, '');
        remember(r.preset, [[s.name, done.value]]);
        if (done.content !== was) {
            asStep(() => put(m, s.prompt, done.content, t => S.writeSetting(t, s.name, value, how).content));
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
            s.value = r.on; s.dataset.id = r.id; s.setAttribute('data-guide', 'ai-version'); s.setAttribute('aria-label', Tx('Version of {name}', { name: r.name }));
            s.addEventListener('change', () => swapVersions(e => e?.choose(r.id, s.value)));
            l.classList.add('ai-setting'); l.classList.toggle('ai-off', !r.sent); l.firstChild.title = r.sent ? r.name : Tx("{name}: off in the list of prompts, so it isn't sent", { name: r.name }); box.append(s);
            return l;
        }), ...(back ? [button('ai-more', Tx('Back to my version|Back to my {n} versions', { n: back }), 'ai-version', () => swapVersions(e => e?.back()))] : []));
        if (had) ui.versions.querySelector(`[data-id="${CSS.escape(had)}"]`)?.focus();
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
    const worth = r => r.kept.length > 0 || r.lost.length > 0 || r.contents.size > 0 || !!r.quick || !!r.rx?.any || r.rx?.lost.length > 0;
    function fromBefore(name, next) {
        try {
            const list = picker()?.getPresetList?.()?.preset_names, all = Array.isArray(list) ? list : Object.keys(list || {});
            for (const from of all.includes(name) ? [name] : S.previousPreset(name, all)) {
                const old = presetNow(from), base = kit.came?.sureRx(from), rx = old && base ? ownRegexes(old, next, base) : null;
                if (from !== name && !S.readSettings(old?.prompts, old?.order).length && !rx?.any && !old?.extensions?.[S.QUICK]?.length) continue;
                return { from, old, base, ...S.carryOver(old, next, from === name ? { mine: chosenIn(name) } : {}), rx, quick: S.carryQuick(old?.extensions, next.extensions, next.prompts) !== next.extensions };
            }
            return null;
        } catch (e) { console.warn('[SillyTavern+] settings of the version before:', e); return null; }
    }
    const short = k => `${k.label}: ${k.value.length > 30 ? `${k.value.slice(0, 29)}…` : k.value}`;
    const some = list => (list.length > 4 ? Tx('{list} and {more} more', { list: list.slice(0, 4).map(short).join(', '), more: list.length - 4 }) : `${list.slice(0, 4).map(short).join(', ')}`);
    const named = list => (list.length > 3 ? Tx('{list} and {more} more', { list: list.slice(0, 3).join(', '), more: list.length - 3 }) : `${list.slice(0, 3).join(', ')}`);
    function saidKept(r) {
        const rx = r.rx, says = [r.kept.length ? some(r.kept) : r.contents.size || r.quick ? Tx('What you added to the Quick settings') : '', rx?.kept.length ? Tx('regex: {named}|{n} regexes: {named}', { n: rx.kept.length, named: named(rx.kept) }) : rx?.any ? Tx('what your regexes are attached to') : '',
            r.lost.length ? Tx('not possible any more: {some}', { some: some(r.lost) }) : '', rx?.lost.length ? Tx('the new version has its own: {named}', { named: named(rx.lost) }) : ''].filter(Boolean).join('; ');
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
            if (r.quick) body.extensions = S.carryQuick(r.old?.extensions, body.extensions || {}, body.prompts);
            remember(name, r.kept.map(k => [k.name, k.raw]));
        }
        return { from: r.from, sure: r.from === name, any: r.kept.length > 0 || r.contents.size > 0 || !!r.quick || !!r.rx?.any, said: saidKept(r), old: r.old, base: r.base };
    }
    // SillyTavern's own import. The same name: replaced, so one's values stay. A new name: the panel offers it.
    function onImport(e, note) {
        if (!on || !e?.data || !e.presetName) return;
        const r = keepIn(e.presetName, e.data);
        keepIn(e.presetName, e.data, { apply: !!r?.sure && r.any, note });
        if (!r) return;
        if (!r.sure) { if (r.any) offered = { to: e.presetName, from: r.from, old: structuredClone(r.old), base: r.base }; return; }
        window.toastr?.info(r.said, r.any ? Tx('Your settings are kept') : Tx('Your settings'));
    }
    function beforeNow() {
        const now = offered && offered.to === api.preset() && promptsNow() ? presetNow(offered.to) : null;
        // (looked at again only when the regexes there are others)
        const l = now?.extensions?.regex_scripts, ours = now?.extensions?.[X?.LINKS];
        if (now && offered.base && (!offered.rx || offered.rx.l !== l || offered.rx.ours !== ours)) offered.rx = { l, ours, r: ownRegexes(offered.old, now, offered.base) };
        try { const r = now && { ...S.carryOver(offered.old, now), rx: offered.base ? offered.rx.r : null, quick: S.carryQuick(offered.old?.extensions, now.extensions, now.prompts) !== now.extensions }; return r && (r.kept.length || r.contents.size || r.quick || r.rx?.any) ? r : null; } catch { return null; }
    }
    function syncOffered() {
        // (it can go into the one before: page/presetupdate.js)
        const older = kit.parts?.presets?.updates?.(api.preset()) || '';
        if (older) { ui.before.hidden = false; ui.before.textContent = Tx('Update “{older}” with it', { older }); ui.before.title = Tx('What you changed there stays'); return; }
        const r = beforeNow();
        ui.before.hidden = !r;
        if (r) { ui.before.textContent = (r.kept.length || r.contents.size || r.quick ? Tx('Use my settings from {from}', { from: offered.from }) : Tx('Use my regexes from {from}', { from: offered.from })); ui.before.title = saidKept(r); }
    }
    function useBefore() {
        const older = kit.parts?.presets?.updates?.(api.preset()) || '';
        if (older) { const source = api.preset(); kit.parts.presets.openUpdate({ target: older, source }); return; }
        const m = promptsNow(), r = m && beforeNow();
        if (!r) return;
        // (a prompt that is open and was changed there isn't overwritten)
        for (const [id, content] of r.contents) { const was = m.serviceSettings.prompts.find(p => p?.identifier === id)?.content; put(m, id, content, t => (t === was ? content : t)); }
        switchPrompts(m, r.enabled);
        remember(offered.to, r.kept.map(k => [k.name, k.raw]));
        if (r.quick) m.serviceSettings.extensions = S.carryQuick(offered.old?.extensions, m.serviceSettings.extensions, m.serviceSettings.prompts);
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
    const offersNow = () => { const m = promptsNow(); try { return m ? S.offers(m.serviceSettings.prompts, m.getPromptOrderForCharacter(m.activeCharacter) || []) : []; } catch { return []; } };
    function tickOffer(o, wanted) {
        const m = promptsNow(), p = m?.serviceSettings.prompts.find(x => x?.identifier === o.prompt);
        if (!p) return;
        const make = t => (wanted ? S.showSetting(t, o) : S.hideSetting(t, o.name));
        asStep(() => put(m, o.prompt, make(p.content), make));
        store(m);
        if (wanted && o.value) remember(api.preset(), [[o.name, o.value]]);
    }
    // ---- switches of prompts the user put here ----
    const orderNow = m => m.getPromptOrderForCharacter(m.activeCharacter) || [], quickNow = () => { const m = promptsNow(); try { return m ? S.quickRows(m.serviceSettings.extensions, m.serviceSettings.prompts, orderNow(m)) : []; } catch { return []; } };
    function setQuick(what, yes) {
        const m = promptsNow(); if (!m) return false;
        asStep(() => { m.serviceSettings.extensions = S.withQuick(m.serviceSettings.extensions, what, yes); }); store(m); api.changed?.(); return true;
    }
    async function flick(row, from) {
        const m = promptsNow(); if (!m) return;
        const r = S.quickSwitch(m.serviceSettings.extensions, row.key, !row.on, orderNow(m)), on = r.changes.filter(c => c[1]).map(c => c[0]), e = kit.parts?.prompteditor, name = api.preset();
        // (one that is on may not go with it: page/promptrivals.js asks)
        const more = on.length && e?.rivals ? await e.rivals(on, from) : { off: [], skip: [] };
        if (!more || api.preset() !== name) { sync(true); return; }
        const changes = [...r.changes.filter(c => !more.skip.includes(c[0])), ...more.off.map(id => [id, false])];
        asStep(() => { if (r.extensions !== m.serviceSettings.extensions) m.serviceSettings.extensions = r.extensions; more.also?.(); switchPrompts(m, changes); }); store(m); sync(true); api.changed?.();
        if (!more.off.length) e?.alike?.(on);
    }
    function syncSwitches() {
        const rows = quickNow(), mark = JSON.stringify(rows); if (mark === ui.quickMark) return;
        const root = ui.box.getRootNode(), had = ui.switches.contains(root.activeElement) && root.activeElement.dataset.key; ui.quickMark = mark;
        ui.switches.hidden = !rows.length; ui.switches.replaceChildren(...rows.map(r => {
            const b = button('ai-switch', '', 'ai-quick', () => flick(r, b)), box = el('div', 'ai-value'), l = row(r.label, box); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(r.on)); b.setAttribute('aria-label', r.label); b.dataset.key = r.key;
            l.classList.add('ai-setting'); l.firstChild.title = r.key.startsWith('s:') ? Tx('{r}: {count} prompts', { r: r.label, count: r.ids.length }) : r.label; box.append(b); return l;
        }));
        if (had) ui.switches.querySelector(`[data-key="${CSS.escape(had)}"]`)?.focus();
    }

    // The list takes the place of the settings until "Done".
    function openPicker() {
        const m = promptsNow(), of = api.preset(), view = el('div', 'ai-panel ai-add'), box = el('div', 'ai-offers'), menu = ui.box.parentNode; if (!m || picking) return;
        const byId = new Map(m.serviceSettings.prompts.map(p => [p?.identifier, p])), sections = S.quickRows(m.serviceSettings.extensions, m.serviceSettings.prompts, orderNow(m)).filter(r => r.key.startsWith('s:'));
        const list = [...offersNow().map(o => ({ ...o, tick: yes => tickOffer(o, yes) })), ...sections.map(r => ({ label: r.label, name: r.label, value: Tx('{count} prompts', { count: r.ids.length }), shown: true, tick: yes => setQuick({ s: r.label, ids: r.ids }, yes) })),
            ...orderNow(m).filter(e => byId.has(e?.identifier) && m.isPromptToggleAllowed?.(byId.get(e.identifier)) !== false).map(e => { const p = byId.get(e.identifier), name = window.__stDesktopPromptEditor?.plainName(p) || p.name || p.identifier; return { label: name, name: p.name || '', value: e.enabled ? Tx('On') : Tx('Off'), shown: S.inQuick(m.serviceSettings.extensions, { p: e.identifier }), flips: true, tick: yes => setQuick({ p: e.identifier }, yes) }; })];
        const search = el('input');
        Object.assign(search, { type: 'text', placeholder: Tx('Search {list}', { list: list.length }), autocomplete: 'off', spellcheck: false });
        search.setAttribute('aria-label', Tx('Search these settings'));
        search.setAttribute('data-guide', 'ai-offer');
        search.hidden = list.length <= 10;
        const rows = list.map(o => {
            const l = el('label', 'ai-offer'), c = el('input'), what = o.names ? (o.names.length > 1 ? Tx('{names} choices', { names: o.names.length }) : Tx('On / off')) : o.value;
            c.type = 'checkbox'; c.checked = !!o.shown;
            c.setAttribute('data-guide', 'ai-offer');
            c.addEventListener('change', () => { if (of !== api.preset()) { back(); return; } o.tick(c.checked); });
            l.append(c, el('span', '', o.label), el('small', '', what));
            l.title = o.names ? o.names.join('\n').slice(0, 600) : `${o.label}: ${o.value}`;
            l.flips = !!o.flips; l.words = [o.label, o.name, ...(o.names || [])].join('\n').toLowerCase();
            return l;
        });
        search.addEventListener('input', () => { const q = search.value.trim().toLowerCase(); for (const l of rows) l.hidden = !!q && !l.words.includes(q); heads(); });
        const back = () => { if (!view.isConnected || !ui) return; picking = null; view.replaceWith(ui.box); sync(true); ui.add.focus(); };
        const done = button('ai-save', Tx('Done'), 'ai-offer-done', back), end = el('div', 'ai-row');
        end.append(el('span'), done);
        const first = rows.findIndex(r => r.flips), one = el('div', 'ai-lead', Tx('Settings of this preset')), two = el('div', 'ai-lead', Tx('Switches of prompts')), heads = () => { one.hidden = !rows.some(r => !r.flips && !r.hidden); two.hidden = !rows.some(r => r.flips && !r.hidden); };
        box.append(one, ...rows.slice(0, first < 0 ? rows.length : first), two, ...(first < 0 ? [] : rows.slice(first))); heads();
        view.append(search, box, end);
        menu.replaceChild(view, ui.box);
        picking = { view, of, back };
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
            if (s.kind === 'number') { c.type = 'text'; c.inputMode = 'decimal'; if (s.min !== undefined) c.title = Tx('{min} to {max}', { min: s.min, max: s.max }); }
            if (s.kind === 'text') c.rows = 1;
            if (s.kind === 'prompts') c.addEventListener('change', () => put(c.value));
            else c.addEventListener('change', () => { if (c.value.trim() !== r.setting.value) put(c.value); else { drafts.delete(draftOf(r)); note(r, ''); sync(true); } });
            if (c.tagName !== 'SELECT') c.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); c.blur(); c.focus(); } });
        }
        c.setAttribute('aria-label', s.label);
        const back = button('ai-back', '', 'ai-setting-back', () => { put(r.setting.kind === 'switch' ? S.isOn(r.setting.initial) : r.setting.initial); c.focus(); });
        back.append(el('i', 'fa-solid fa-rotate-left'));
        back.setAttribute('aria-label', Tx('Back to the start value'));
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
            if (many) ui.settings.append(button('ai-more', Tx('{count} more', { count: all.length - FIRST }), 'ai-setting-more', () => { allShown = true; sync(); ui.rows[FIRST]?.control.focus(); }));
        }
        const typing = !force && ui.box.getRootNode().activeElement;
        ui.rows.forEach((r, i) => {
            const s = all[i], c = r.control;
            r.setting = s;
            r.back.hidden = s.kind === 'prompts' || s.initial === undefined || (s.kind === 'switch' ? S.isOn(s.initial) === S.isOn(s.value) : s.initial === s.value);
            if (s.initial !== undefined) r.back.title = Tx('Back to {initial}', { initial: s.initial || Tx('nothing') });
            if (s.kind === 'switch') { c.setAttribute('aria-checked', String(S.isOn(s.value))); return; }
            if (s.kind === 'prompts') {
                if (s.choices.length === 1) { c.setAttribute('aria-checked', String(!!s.value)); return; }
                const list = [...(s.several ? [['\n', Tx('Several')]] : []), ['', Tx('None')], ...s.choices.map((id, k) => [id, s.names[k]])], now = s.several ? '\n' : s.value;
                if (JSON.stringify([...c.options].map(o => [o.value, o.textContent])) !== JSON.stringify(list)) c.replaceChildren(...list.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
                if (c.value !== now) c.value = now;
                return;
            }
            if (s.kind === 'choice') {
                const list = s.choices.includes(s.value) ? s.choices : [s.value, ...s.choices]; // (what is there stays, also when it isn't in the list)
                if (JSON.stringify([...c.options].map(o => o.value)) !== JSON.stringify(list)) c.replaceChildren(...list.map(v => { const o = el('option', '', v || Tx('(nothing)')); o.value = v; return o; }));
            }
            const draft = drafts.get(draftOf(r));
            if (draft) note(r, draft.error);
            if (c !== typing && c.value !== (draft?.text ?? s.value)) c.value = draft?.text ?? s.value;
        });
        ui.engine.hidden = !all.length || !engineOff();
        syncOffered();
    }
    // ---- where it stands ----
    const link = href => { const l = el('link'); l.rel = 'stylesheet'; l.href = href; return l; };
    const inSight = () => !!ui?.host.isConnected && !!$(PANEL)?.classList.contains('openDrawer');
    function hostOf(part, ...kids) { const h = el('div'), root = kit.shadow ? kit.shadow(h) : h.attachShadow({ mode: 'open' }); h.setAttribute('data-stdesk-part', part); root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), el('style', '', STYLE), ...kids); return h; }
    function build() {
        const fold = button('ai-fold', undefined, 'ai-quick-fold', () => { if (!has()) { openPicker(); return; } shut = !shut; try { if (shut) localStorage.setItem(SHUT, '1'); else localStorage.removeItem(SHUT); } catch { /* storage off */ } sync(); });
        fold.append(el('i', 'fa-solid fa-chevron-down'), el('span', '', Tx('Quick settings')));
        const box = el('div', 'ai-panel'), head = el('div', 'ai-head'), body = el('div', 'ai-body');
        ui = {
            box, fold, body, versions: el('div'), settings: el('div', 'ai-settings'), switches: el('div'), rows: [], engine: el('div', 'ai-hint', Tx('SillyTavern\'s "Experimental Macro Engine" is off: some of these may do nothing')),
            add: button('ai-plus', Tx('+ Add'), 'ai-setting-add', openPicker), before: button('ai-more', '', 'ai-setting-before', useBefore), what: el('span', 'ai-what', Tx('Not saved')), unsaved: el('div', 'ai-row ai-unsaved'),
            save: button('ai-save', Tx('Save'), 'ai-save', async () => { ui.save.disabled = true; try { await kit.parts.presets?.save?.(); } finally { if (ui) ui.save.disabled = false; sync(); } }),
        };
        ui.add.title = Tx('Settings of this preset, and switches of its prompts'); ui.unsaved.append(ui.what, ui.save); head.append(fold, ui.add); body.append(ui.before, ui.versions, ui.settings, ui.switches, ui.engine); box.append(head, body);
        ui.host = hostOf('quick', ui.unsaved, box);
        for (const e of ['keydown', 'keyup', 'keypress']) ui.host.addEventListener(e, x => { if (x.key !== 'Escape' && !x.ctrlKey && !x.metaKey) x.stopPropagation(); }); // (SillyTavern's keys are for its own fields)
    }
    // Chat Completion: behind "Streaming". The others have no such prompts: only "Not saved", above their own settings.
    function stand() {
        const chat = mainApi(getCtx()) === 'openai', at = chat ? $('#stream_toggle')?.closest('.range-block') : null, ranges = $('#respective-ranges-and-temps');
        if (!at && !ranges) return false;
        if (at ? at.nextElementSibling !== ui.host : ranges.firstElementChild !== ui.host) { if (at) at.after(ui.host); else ranges.prepend(ui.host); }
        ui.box.hidden = ui.add.hidden = !chat; if (picking && !chat) picking.back();
        return true;
    }
    let shut = false, watcher = null, scroller = null;
    const onScroll = () => { const yes = scroller.scrollTop > 12, p = $(PANEL); if (p && p.classList.contains('stdesk-scrolled') !== yes) p.classList.toggle('stdesk-scrolled', yes); };
    const has = () => !!ui && (ui.rows.length > 0 || !ui.versions.hidden || !ui.switches.hidden || !ui.before.hidden);
    function mount() {
        if (!ui) { try { shut = localStorage.getItem(SHUT) === '1'; } catch { shut = false; } build(); }
        if (!stand()) return;
        // (nothing is worked out while the panel is closed; closed with the list open, the settings are there the next time)
        // ("?" of SillyTavern stands still while the panel scrolls under it: only at the top; page/layout.css)
        if (!scroller) { scroller = $(`${PANEL} > .scrollableInner`); scroller?.addEventListener('scroll', onScroll, { passive: true }); }
        if (!watcher && $(PANEL)) { let was = false; watcher = new MutationObserver(() => { const now = inSight(); if (!now && was) picking?.back(); if (now && !was) sync(true); was = now; }); watcher.observe($(PANEL), { attributes: true, attributeFilter: ['class'] }); }
    }
    // Only what differs is touched: a pressed button keeps the keyboard, a number being typed stays.
    function sync(force = false) {
        if (!on) return;
        mount();
        if (!inSight()) return;
        // (while the list is open the settings are out of the page, but not gone)
        if (picking?.view.isConnected) { if (picking.of !== api.preset()) picking.back(); return; }
        picking = null;
        const changed = kit.parts.presets?.unsaved?.() || [];
        ui.unsaved.hidden = !changed.length;
        ui.unsaved.title = changed.length ? Tx('Changed: {changed}', { changed: changed.map(k => k.replace(/^openai_/, '').replace(/_/g, ' ')).join(', ') }) : '';
        syncVersions(); syncSettings(force); syncSwitches();
        const open = has() && !shut; ui.body.hidden = !open; ui.fold.setAttribute('aria-expanded', String(open)); ui.box.classList.toggle('none', !has());
        ui.fold.title = has() ? '' : Tx('Nothing here yet: choose what you change often');
    }

    kit.ai = {
        // a: { preset(): its name; changed(): the button in the header says something else }
        enable(a) { api = a || {}; if (!on) { on = true; kit.came?.use('ai', true); readOwn(); try { localStorage.removeItem('stdesk-ai'); } catch { /* storage off */ } if (!oai) import('/scripts/openai.js').then(m => { oai = m; sync(); }, () => { /* no settings then */ }); } listen(); sync(); },
        disable() {
            if (!on) return;
            on = false; hearing = false; kit.came?.use('ai', false); watcher?.disconnect(); watcher = null; scroller?.removeEventListener('scroll', onScroll); scroller = null; $(PANEL)?.classList.remove('stdesk-scrolled'); ui?.host.remove(); ui = picking = offered = null;
            for (const f of offs.splice(0)) { try { f(); } catch { /* gone */ } }
        },
        refresh() { if (on) { listen(); kit.came?.look(); sync(); } },
        // Switches of prompts in the Quick settings, for the menus of the prompts: what is { p: id } or { s: name, ids }
        quick: { can: () => on && !!promptsNow(), has: what => S.inQuick(promptsNow()?.serviceSettings.extensions, what), set: (what, yes) => { const done = on && setQuick(what, yes); if (done && yes && shut) { shut = false; try { localStorage.removeItem(SHUT); } catch { /* storage off */ } } sync(true); return done; } },
        // For an import (page/presets.js): what stays of one's own settings, { from, said } or null.
        keep: (name, body, o) => (on ? keepIn(name, body, o) : null),
        // The same for SillyTavern's own import (page/presetcame.js calls it, before it is saved).
        imported: onImport,
        unsaved: () => (on ? kit.parts.presets?.unsaved?.() || [] : []),
    };
})();
