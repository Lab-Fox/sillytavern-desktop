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
            ...(kind === 'number' ? { min: num('min'), max: num('max'), step: num('step') } : {}), ...(off ? { off: true } : {}), ...(el.disabled ? { disabled: true } : {}), ...(presetOf.has(el.id) ? { preset: presetOf.get(el.id) } : {}) };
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
