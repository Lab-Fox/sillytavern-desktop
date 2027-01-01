// SillyTavern's settings as its page shows them (stpage.js "settings"): every switch, number, list and text in its panels, also
// those of extensions, found by their id and set the way a hand does it. Runs in the page, so it must stand alone: nothing
// from outside the function. What holds a key, an address or a whole other set of settings isn't told and can't be set.
// The idea of reading settings from the controls, and which names stand for secrets: ST-Copilot by Supker (AGPL-3.0),
// src/features/feature-extension-inspector.js.
export async function settingsPage({ op = 'list', key = '', value = null, expect = null } = {}) {
    const S = await import('/script.js');
    if (!S.settingsReady) return { refused: 'SillyTavern is still starting.' };
    const PLACES = [['AI Response Configuration', '#left-nav-panel'], ['API Connections', '#rm_api_block'], ['AI Response Formatting', '#AdvancedFormatting'], ['World Info', '#world_info'], ['World Info', '#wiActivationSettings'], ['User Settings', '#user-settings-block'], ['Extensions', '#rm_extensions_block']];
    const SECRET = /password|passwd|secret|(?:^|[\s_-])(?:token|key)(?:$|[\s_-])|(?:access|refresh|auth)[\s_-]*token|(?:api|access|client|consumer|signing|encryption|private)[\s_-]*key|authorization|credential|bearer|account[\s_-]*id/i;
    const ADDRESS = /url|uri|endpoint|proxy|host|server|header|webhook|(?:include|exclude)_body|project_id|deployment/i;
    // These bring other settings with them (a preset, a connection, a theme), or are no settings: prompts of the preset, texts of the open chat or character
    const LOADS = /^(settings_preset\w*|connection_profiles|main_api|chat_completion_source|textgen_type|themes|customCSS|openai_proxy_preset|world_editor_select|openai_logit_bias_preset|ui_language_select|settingsSearch|custom_credential_select|\w+_quick_edit_textarea|memory_contents|expression_override|sd_character_\w+|qr--set.*)$/;
    const SKIP = 'template, [hidden], #completion_prompt_manager, #world_popup, .select2-container, [id^="stdesk"]';
    // (only what is inside the panel counts. SillyTavern+ marks blocks of SillyTavern with classes of its own: those stay)
    const skipped = (el, root) => { const s = el.closest(SKIP); return !!s && s !== root && root.contains(s); };
    const flat = t => String(t ?? '').replace(/\s+/g, ' ').trim();
    const words = node => { const c = node.cloneNode(true); for (const x of c.querySelectorAll('input, textarea, select, script, style, button, .menu_button, .fa-solid, .notes-link, .note-link-span, .select2-container')) x.remove(); return flat(c.textContent); };
    const own = [...PLACES.map(([name, sel]) => [name, document.querySelector(sel)])].filter(x => x[1]);
    const presetOf = new Map();
    try { for (const [k, [sel, , , connection]] of Object.entries((await import('/scripts/openai.js')).settingsToUpdate)) if (!connection) presetOf.set(String(sel).replace(/^#/, ''), k); } catch { /* another version */ }

    // What a control is called: its label, else the text beside it, as far as it is the only control there
    const nameOf = (el, root) => {
        const label = [...(el.labels || [])].map(words).filter(Boolean).join(' ') || flat(el.getAttribute('aria-label'));
        if (label) return [label, el.labels?.[0] || el];
        for (let box = el.parentElement, i = 0; box && box !== root.parentElement && i < 5; box = box.parentElement, i++) {
            const others = [...box.querySelectorAll('input, select, textarea')].filter(x => x !== el && x.type !== 'hidden' && x.dataset.for !== el.id && !x.closest('.select2-container') && !(x.type === 'radio' && x.name === el.name));
            if (others.length) break;
            const t = words(box);
            if (t) return [t, box];
        }
        // (among others: the heading or text right before it)
        for (let box = el, i = 0; box && box !== root && i < 3; box = box.parentElement, i++) for (let p = box.previousElementSibling, k = 0; p && k < 3; p = p.previousElementSibling, k++) {
            if (p.matches('input, select, textarea') || p.querySelector('input, select, textarea')) break;
            const t = words(p);
            if (t) return [t, p];
        }
        return [flat(el.title || el.placeholder), el];
    };
    const placeOf = (el, name) => {
        if (name !== 'Extensions') return name;
        let box = el; while (box && !/^extensions_settings2?$/.test(box.parentElement?.id || '')) box = box.parentElement;
        const head = box && (box.querySelector('.inline-drawer-header b, .inline-drawer-header strong, .inline-drawer-header, summary, h3, h4'));
        // (several extensions in one box: the nearest drawer)
        const near = el.closest('.inline-drawer')?.querySelector('.inline-drawer-header'), t = flat(head ? words(head) : near ? words(near) : box?.id);
        return t ? `Extensions > ${t.slice(0, 60)}` : name;
    };
    const kindOf = el => (el.type === 'checkbox' ? 'switch' : el.type === 'radio' ? 'choice' : el.localName === 'select' ? (el.multiple ? 'choices' : 'choice') : el.type === 'number' || el.type === 'range' ? 'number' : 'text');
    const radios = el => [...document.getElementsByName(el.name)].filter(x => x.type === 'radio');
    const read = el => { const k = kindOf(el); return k === 'switch' ? el.checked : k === 'choices' ? [...el.selectedOptions].map(o => flat(o.textContent)) : el.type === 'radio' ? radios(el).find(x => x.checked)?.value ?? null : k === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value; };
    const controls = () => {
        const out = new Map();
        for (const [name, root] of own) for (const el of root.matches('select') ? [root] : root.querySelectorAll('input, select, textarea')) {
            if (/^(hidden|file|button|submit|reset|image|password|search|color)$/.test(el.type) || el.dataset.for || /stdesk/.test(el.className) || skipped(el, root)) continue;
            const k = el.type === 'radio' ? el.name : el.id || el.name;
            if (!k || out.has(k) || LOADS.test(k) || (!el.id && el.type !== 'radio' && document.getElementsByName(k).length > 1)) continue;
            const kind = kindOf(el);
            if (kind === 'text' && (ADDRESS.test(`${el.id} ${el.name}`) || SECRET.test(`${el.id} ${el.name} ${el.placeholder} ${el.autocomplete}`) || SECRET.test(nameOf(el, root)[0]))) continue;
            out.set(k, { el, root, name, kind });
        }
        return out;
    };
    const row = (k, { el, root, name, kind }) => {
        const [label, at] = nameOf(el.type === 'radio' ? el.closest('fieldset, .range-block, .flex-container') || el : el, root), en = flat(at.querySelector?.('[data-i18n]:not([data-i18n^="["])')?.dataset.i18n || (/^\[/.test(at.dataset?.i18n || '') ? '' : at.dataset?.i18n));
        const help = flat(el.title || at.title || at.querySelector?.('[title]')?.title || at.parentElement?.querySelector?.('.fa-circle-info[title]')?.title);
        let off = false; for (let b = el; b && b !== root; b = b.parentElement) if (!b.classList.contains('inline-drawer-content') && !(b === el && el.localName === 'select') && getComputedStyle(b).display === 'none') { off = true; break; }
        const options = el.type === 'radio' ? radios(el).map(x => ({ v: x.value, t: flat([...(x.labels || [])].map(words).join(' ')) || x.value })) : el.localName === 'select' ? [...el.options].map(o => ({ v: o.value, t: flat(o.textContent) })) : null;
        const num = a => (el.getAttribute(a) === null || el.getAttribute(a) === '' ? null : Number(el.getAttribute(a)));
        return { key: k, kind, label: label.slice(0, 160), ...(en && en !== label ? { en: en.slice(0, 160) } : {}), ...(help && help !== label ? { help: help.slice(0, 400) } : {}), place: placeOf(el, name), value: read(el), ...(options ? { options } : {}),
            ...(kind === 'number' ? { min: num('min'), max: num('max'), step: num('step') } : {}), ...(off ? { off: true } : {}), ...(kind === 'text' && el.localName === 'input' ? { line: true } : {}), ...(el.disabled ? { disabled: true } : {}), ...(presetOf.has(el.id) ? { preset: presetOf.get(el.id) } : {}) };
    };
    const all = controls();
    if (op === 'list') return { rows: [...all].map(([k, x]) => { const r = row(k, x); if (r.kind === 'text' && r.value.length > 300) { r.length = r.value.length; r.value = r.value.slice(0, 300); } return r; }) };
    const x = all.get(String(key));
    if (!x) return { missing: true };
    if (op === 'get') return { row: row(key, x) };

    // ---- set, as by hand ----
    const { el, kind } = x, before = read(el), fire = (...types) => { for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true })); };
    if (JSON.stringify(before) !== JSON.stringify(expect)) return { changed: true, value: before };
    if (el.disabled) return { refused: 'SillyTavern has this setting locked at the moment.' };
    if (kind === 'switch') el.click();
    else if (el.type === 'radio' && value === null) { for (const r of radios(el)) r.checked = false; fire('input', 'change'); }
    else if (el.type === 'radio') radios(el).find(r => r.value === value)?.click();
    else if (kind === 'choices') { for (const o of el.options) o.selected = value.includes(flat(o.textContent)); fire('input', 'change'); }
    else { el.value = value === null ? '' : String(value); fire('input', 'change'); if (el.type === 'range') fire('mouseup'); }
    await new Promise(r => setTimeout(r, 250)); // (handlers that ask the server, or draw the panel anew)
    const now = controls().get(String(key)), after = now ? read(now.el) : null;
    await S.saveSettings();
    return { ok: true, before, value: after, gone: !now };
}

// The extensions SillyTavern has, its own ones too: { id: 'third-party/<folder>' or '<folder>', name, version, on }
export async function extensionsPage() {
    const S = await import('/script.js'), E = await import('/scripts/extensions.js');
    if (!S.settingsReady) return { refused: 'SillyTavern is still starting.' };
    const off = E.extension_settings.disabledExtensions || [];
    return { list: E.extensionNames.map(id => { const m = E.getExtensionManifest?.(id) || {}; return { id: String(id), name: String(m.display_name || id).slice(0, 80), version: String(m.version || '').slice(0, 20), on: !off.includes(id) }; }) };
}

// What is chosen in SillyTavern (the preset, the persona, the Connection Profile), another one chosen as by hand, the Connection
// Profile saved with what is set now, and the Author's Note of the open chat.
export async function switchesPage({ op = 'get', what = '', value = null, expect = null, chatId = null } = {}) {
    const S = await import('/script.js'), c = SillyTavern.getContext(), cm = c.extensionSettings?.connectionManager;
    if (!S.settingsReady) return { refused: 'SillyTavern is still starting.' };
    const wait = async (ok, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 100))) if (await ok()) return true; return false; };
    const pm = () => c.getPresetManager('openai'), same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), $ = i => document.getElementById(i);
    const lists = {
        preset: async () => {
            if (c.mainApi !== 'openai') return { none: 'SillyTavern is set to Text Completion: chat completion presets don\'t count there.' };
            const m = pm(), name = m.getSelectedPresetName(), file = m.getCompletionPresetByName(name), O = await import('/scripts/openai.js'), oai = c.chatCompletionSettings;
            // (what is different from the saved preset would be lost)
            const text = l => (l || []).map(p => [p.identifier, p.name ?? '', p.content ?? '', p.role ?? '', Number(p.injection_position ?? 0), Number(p.injection_depth ?? 4)]), order = l => (l || []).find(x => String(x.character_id) === '100001')?.order?.map(x => [x.identifier, !!x.enabled]);
            const unsaved = !!file && (Object.entries(O.settingsToUpdate || {}).some(([k, [, s, , connection]]) => !connection && file[k] !== undefined && typeof file[k] !== 'object' && String(file[k]) !== String(oai[s])) || !same(text(file.prompts), text(oai.prompts)) || !same(order(file.prompt_order), order(oai.prompt_order)));
            return { now: name, names: m.getAllPresets().map(n => ({ v: n, t: n })), ...(unsaved ? { unsaved } : {}) };
        },
        persona: async () => ({ now: (await import('/scripts/personas.js')).user_avatar || null, names: Object.entries(c.powerUserSettings.personas || {}).map(([v, t]) => ({ v, t: String(t || v) })) }),
        connection_profile: async () => ((c.extensionSettings.disabledExtensions || []).includes('connection-manager') || !cm || !$('connection_profiles') ? { none: 'SillyTavern\'s Connection Profiles are switched off.' }
            : { now: cm.selectedProfile || null, names: (cm.profiles || []).map(p => ({ v: p.id, t: p.name, about: [p.api, p.model, p.preset && `preset ${p.preset}`].filter(Boolean).join(', ') })) }),
    };
    if (op === 'get' || op === 'set') {
        if (!Object.hasOwn(lists, what)) return { refused: 'That can\'t be switched.' };
        const at = await lists[what]();
        if (op === 'get' || at.none) return at;
        if (!same(at.now, expect)) return { changed: true, now: at.now };
        if (S.isGenerating?.() || document.body.dataset.generating) return { refused: 'The AI is still answering. Try again when it has finished.' };
        if (what === 'preset') await pm().selectPreset(pm().findPreset(value));
        else if (what === 'persona') await (await import('/scripts/personas.js')).setUserAvatar(value, { toastPersonaNameChange: false });
        else { const s = $('connection_profiles'); s.value = value || ''; s.dispatchEvent(new Event('change')); }
        const ok = await wait(async () => same((await lists[what]()).now, value));
        await S.saveSettings();
        return { ok, now: (await lists[what]()).now };
    }
    const profile = () => (cm?.profiles || []).find(p => p.id === cm.selectedProfile) || null;
    if (op === 'profile') return profile() ? { profile: profile() } : { missing: true };
    if (op === 'profileSave') {
        const before = profile(); if (!before) return { missing: true };
        const was = structuredClone(before), heard = new Promise(r => { c.eventSource.once(c.eventTypes.CONNECTION_PROFILE_UPDATED, () => r(true)); setTimeout(() => r(false), 12000); });
        $('update_connection_profile').click();
        const ok = await heard; await S.saveSettings();
        return { ok, before: was, after: structuredClone(profile()) };
    }
    if (op === 'profilePut') {
        const p = (cm?.profiles || []).find(x => x.id === value?.id); if (!p) return { missing: true };
        if (!same(p, expect)) return { changed: true };
        for (const k of Object.keys(p)) delete p[k]; Object.assign(p, value); await S.saveSettings(); return { ok: true };
    }
    // ---- the Author's Note: { text, position: 'after' | 'chat' | 'before', depth, every, role } ----
    const PLACE = ['after', 'chat', 'before'], ROLE = ['system', 'user', 'assistant'], md = c.chatMetadata || {}, id = c.getCurrentChatId?.() || null;
    const note = () => ({ text: String(md.note_prompt || ''), position: PLACE[Number(md.note_position ?? 1)] || 'chat', depth: Number(md.note_depth ?? 4), every: Number(md.note_interval ?? 1), role: ROLE[Number(md.note_role ?? 0)] || 'system' });
    if (!id) return { none: 'No chat is open.' };
    if (op === 'note') return { chatId: id, note: note() };
    if (op === 'noteSet') {
        if (id !== chatId) return { refused: 'That note belongs to another chat: open that one first.' };
        if (!same(note(), expect)) return { changed: true, note: note() };
        const put = (el, v) => { el.value = String(v); for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); };
        if ('text' in value) put($('extension_floating_prompt'), value.text);
        if ('every' in value) put($('extension_floating_interval'), value.every);
        if ('depth' in value) put($('extension_floating_depth'), value.depth);
        if ('role' in value) put($('extension_floating_role'), ROLE.indexOf(value.role));
        if ('position' in value) document.querySelector(`input[name="extension_floating_position"][value="${PLACE.indexOf(value.position)}"]`)?.click();
        await wait(() => Object.entries(value).every(([k, v]) => same(note()[k], v)), 3000);
        await c.saveMetadata();
        return { ok: true, note: note() };
    }
    return { refused: 'Unknown.' };
}
