// page/aipanel.js — one button for the AI in SillyTavern+ (Batch 23). Goes into the page with
// page/layout.js (pagekit.js readPart), whose small menu shows this panel.
//
//   Model, Preset          open the lists the names in the bar open
//   Limit                  SillyTavern's own "Max Response Length"
//   Steady, Wild           the temperature of a request while it is sent; the preset isn't changed
// Nothing is added to the prompt: its order belongs to the preset. The rules are in shared/ai.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.ai) return;
    const C = window.__stDesktopAi;
    if (!C) return;

    const KEY = 'stdesk-ai';
    const HINT = { steady: 'More predictable replies', '': 'As the preset says', wild: 'More surprising replies' };
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const TEMP = { textgenerationwebui: '#temp_textgenerationwebui', novel: '#temp_novel', kobold: '#temp', koboldhorde: '#temp', openai: '#temp_openai' };

    let on = false, api = {}, offs = [], hearing = false, ui = null;
    let reply = false, asking = false;       // a reply is being put together; an add-on's question, maybe in the middle of it
    let picked = { style: '', noTemp: [] };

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
        ui.unsaved = el('div', 'ai-row ai-unsaved');
        ui.unsaved.append(ui.what, ui.save);
        const tokens = el('span', 'ai-limit');
        tokens.append(limit, el('span', '', 'tokens'));
        box.append(row('Model', ui.model), row('Preset', ui.preset), ui.unsaved, row('Limit', tokens), row('Temperature', ui.style), ui.hint, el('hr'),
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
        enable(a) { api = a || {}; if (!on) { on = true; read(); } listen(); },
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
