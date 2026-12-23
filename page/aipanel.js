// page/aipanel.js — one button for the AI in SillyTavern+ (Batch 23). Goes into the page with
// page/layout.js (pagekit.js readPart), whose small menu shows this panel.
//
//   Model, Preset          open the lists the names in the bar open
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
        for (const [name, fn] of [['GENERATION_STARTED', onStart], ['CHAT_COMPLETION_SETTINGS_READY', onChatRequest], ['GENERATE_AFTER_DATA', onReady], ['GENERATION_ENDED', onEnd], ['GENERATION_STOPPED', onStop]]) {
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
    // As if it was written into the prompt by hand.
    function change(r, value) {
        const s = r.setting;
        if (r.preset !== api.preset()) return; // (another preset came while one typed)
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
        if (done.content !== was) {
            prompt.content = done.content;
            // SillyTavern has the text of a prompt in its form too, and of three in a box of their own: they would bring the old value back.
            const form = $('#completion_prompt_manager_popup_entry_form_prompt');
            if (form && $('#completion_prompt_manager_popup_entry_form_save')?.dataset.pmPrompt === s.prompt) {
                const there = S.writeSetting(form.value, s.name, value, how);
                if (!there.error) { form.value = there.content; form.dispatchEvent(new Event('input', { bubbles: true })); }
            }
            if ($(`#${CSS.escape(s.prompt)}_prompt_quick_edit_textarea`)) m.updateQuickEdit?.(s.prompt, prompt);
            Promise.resolve(m.saveServiceSettings()).then(() => m.renderDebounced?.()).catch(e => console.warn('[SillyTavern+] AI panel:', e));
        }
        sync(true);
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
        const r = row(s.label), box = el('div', 'ai-value'), put = value => change(r, value);
        r.classList.add('ai-setting');
        r.setting = s;
        r.preset = api.preset();
        r.note = el('div', 'ai-hint ai-note');
        r.note.hidden = true;
        r.note.setAttribute('role', 'status');
        r.firstChild.title = s.label;
        let c;
        if (s.kind === 'switch') { c = button('ai-switch', '', 'ai-setting', () => put(!S.isOn(r.setting.value))); c.setAttribute('role', 'switch'); }
        else {
            c = el({ choice: 'select', text: 'textarea' }[s.kind] || 'input');
            c.setAttribute('data-guide', 'ai-setting');
            if (s.kind === 'number') { c.type = 'text'; c.inputMode = 'decimal'; if (s.min !== undefined) c.title = `${s.min} to ${s.max}`; }
            if (s.kind === 'text') c.rows = 1;
            c.addEventListener('change', () => { if (c.value.trim() !== r.setting.value) put(c.value); else { drafts.delete(draftOf(r)); note(r, ''); sync(true); } });
            if (s.kind !== 'choice') c.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); c.blur(); c.focus(); } });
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
        const all = presetSettings(), of = api.preset(), same = all.map(s => [of, s.prompt, s.name, s.label, s.kind, s.unit, s.min, s.max, s.choices]);
        const names = JSON.stringify([of, all.map(s => s.name)]), mark = JSON.stringify([same, allShown && names === ui.names]);
        if (mark !== ui.mark) {
            if (ui.names !== undefined && names !== ui.names) allShown = false;
            const many = all.length > FIRST && !allShown;
            ui.names = names;
            ui.mark = JSON.stringify([same, allShown]);
            ui.rows = (many ? all.slice(0, FIRST) : all).map(settingRow);
            ui.settings.replaceChildren(...ui.rows.flatMap(r => [r, r.note]));
            if (many) ui.settings.append(button('ai-more', `${all.length - FIRST} more`, 'ai-setting-more', () => { allShown = true; sync(); ui.rows[FIRST]?.control.focus(); }));
            ui.group.hidden = !all.length;
            api.resized?.();
        }
        const typing = !force && ui.box.getRootNode().activeElement;
        ui.rows.forEach((r, i) => {
            const s = all[i], c = r.control;
            r.setting = s;
            r.back.hidden = s.initial === undefined || (s.kind === 'switch' ? S.isOn(s.initial) === S.isOn(s.value) : s.initial === s.value);
            if (s.initial !== undefined) r.back.title = `Back to ${s.initial || 'nothing'}`;
            if (s.kind === 'switch') { c.setAttribute('aria-checked', String(S.isOn(s.value))); return; }
            if (s.kind === 'choice') {
                const list = s.choices.includes(s.value) ? s.choices : [s.value, ...s.choices]; // (what is there stays, also when it isn't in the list)
                if (JSON.stringify([...c.options].map(o => o.value)) !== JSON.stringify(list)) c.replaceChildren(...list.map(v => { const o = el('option', '', v || '(nothing)'); o.value = v; return o; }));
            }
            const draft = drafts.get(draftOf(r));
            if (draft) note(r, draft.error);
            if (c !== typing && c.value !== (draft?.text ?? s.value)) c.value = draft?.text ?? s.value;
        });
        ui.engine.hidden = !all.length || !engineOff();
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
            box, limit, model: list('ai-model', 'model'), preset: list('ai-preset', 'preset'),
            save: button('ai-save', 'Save', 'ai-save', async () => { ui.save.disabled = true; try { await kit.parts.presets?.save?.(); } finally { if (ui) ui.save.disabled = false; sync(); } }),
            what: el('span', 'ai-what'),
            hint: el('div', 'ai-hint'),
            style: segments('Temperature', 'ai-style', [['steady', 'Steady'], ['', 'Preset'], ['wild', 'Wild']], v => { picked.style = v; save(); }),
        };
        // (the settings come right after the preset they belong to)
        Object.assign(ui, { group: el('div', 'ai-group'), settings: el('div', 'ai-settings'), rows: [], engine: el('div', 'ai-hint', 'SillyTavern\'s "Experimental Macro Engine" is off: some of these may do nothing') });
        ui.group.hidden = ui.engine.hidden = true;
        ui.group.append(ui.settings, ui.engine);
        ui.unsaved = el('div', 'ai-row ai-unsaved');
        ui.unsaved.append(ui.what, ui.save);
        const tokens = el('span', 'ai-limit');
        tokens.append(limit, el('span', '', 'tokens'));
        box.append(row('Model', ui.model), row('Preset', ui.preset), ui.unsaved, ui.group, row('Limit', tokens), row('Temperature', ui.style), ui.hint, el('hr'),
            go('Edit prompts', 'ai-prompts', () => api.prompts()), go('All settings', 'ai-all', () => api.all()));
        into.append(box);
        sync();
        if (byKey) ui.model.focus();
    }
    // Only what differs is touched: a pressed button keeps the keyboard, a number being typed stays.
    function sync(force = false) {
        if (!ui?.box.isConnected) { ui = null; return; }
        const ctx = getCtx(), put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
        put(ui.model.firstChild, api.model()); ui.model.title = api.model();
        put(ui.preset.firstChild, api.preset()); ui.preset.title = api.preset();
        const changed = kit.parts.presets?.unsaved?.() || [];
        const appears = ui.unsaved.hidden === !!changed.length;
        ui.unsaved.hidden = !changed.length;
        if (appears) api.resized?.();
        put(ui.what, 'Not saved');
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
        // a: { model(), preset(): their names; pick('model'|'preset'), prompts(), all(): opens them; changed(): the button says something else }
        enable(a) { api = a || {}; if (!on) { on = true; read(); if (!oai) import('/scripts/openai.js').then(m => { oai = m; sync(); }, () => { /* no settings then */ }); } listen(); },
        disable() {
            if (!on) return;
            on = false; hearing = false; ui = null; onStop();
            for (const f of offs.splice(0)) { try { f(); } catch { /* gone */ } }
        },
        refresh() { if (on) { listen(); sync(); } },
        draw,
        words: () => (on ? C.pickedWords(picked, { noTemp: noTemp(getCtx()) }) : ''),
        unsaved: () => (on ? kit.parts.presets?.unsaved?.() || [] : []),
    };
})();
