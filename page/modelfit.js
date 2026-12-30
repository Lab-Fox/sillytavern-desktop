// page/modelfit.js — the settings of the preset panel that fit the model in use (Batches 62 to 64). Goes into the page with
// page/plus.js, which calls kit.modelFit(). The rules and what makers write are in shared/modelfit.js.
//
//   Default            a small button at each slider: the setting is left out of the request, its number stays. Belongs to the preset
//   not for the model  what it doesn't take is folded behind one line and isn't sent; what it refused once too
//   Reasoning Effort   SillyTavern's own list with the levels the model has
//
// SillyTavern's controls stay where they are; they get a class and what stands beside them. Requests are changed right before they
// go: page/params.js calls kit.fit.out(), and requests in the background come through presetToGeneratePayload. Off: all as before.
(() => {
    const kit = window.__stDesktopPageKit, F = window.__stDesktopModelFit, P = window.__stDesktopParams;
    if (!kit || kit.modelFit || !F || !P) return;

    const PANEL = '#left-nav-panel', HIDE = 'stdesk-fit-hide', GREY = 'stdesk-fit-grey', BLOCK = 'stdesk-fit-block', SHOW = 'stdesk-fit-show', LATE = Symbol('stdesk fit');
    const CSS = `
        :host { color: var(--SmartThemeBodyColor, #e8ebf0); font-size: calc(var(--mainFontSize, 15px) * 0.87); line-height: 1.35; } * { box-sizing: border-box; } [hidden] { display: none !important; }
        button { padding: 2px 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; opacity: 0.82; } button:hover, button:focus-visible { opacity: 1; }
        .default { padding: 1px 9px; border-radius: 7px; } .default:hover { background: color-mix(in srgb, currentColor 11%, transparent); }
        .default[aria-pressed="true"] { opacity: 1; background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 24%, transparent); }
        .note { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; padding: 1px 2px 3px; text-align: start; } .note span { opacity: 0.82; } .note.warn span { opacity: 1; color: var(--SmartThemeQuoteColor, #e18a24); }
        .note button, .fold button, .all button { text-decoration: underline; text-underline-offset: 3px; }
        .fold { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin: 8px 0 6px; padding: 0 2px; } .fold span { opacity: 0.82; } .all { display: flex; justify-content: flex-end; padding: 2px 2px 0; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const $ = id => document.getElementById(id), ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const LEVELS = { none: Tx('None'), minimal: Tx('Minimal'), low: Tx('Low'), medium: Tx('Medium'), high: Tx('High'), xhigh: Tx('Extra high'), max: Tx('Maximum') };
    const button = (cls, text, guide, run) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = guide; b.addEventListener('click', run); return b; };
    // A place of ours beside SillyTavern's controls
    function place(part) { const host = el('div'), root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), box = el('div'); host.setAttribute('data-stdesk-part', part); root.append(el('style', '', CSS), box); return { host, box, said: '' }; }

    kit.modelFit = () => {
        let on = false, api = null, yaml = null, service = null, soon = 0, turn = 0, seen = null, open = '', now = { fields: {}, sends: null }, last = null, all = null, fold = null;
        const lists = {}, routes = new Map(), rows = new Map(), offs = []; // rows: field → { block, sw, note }

        const settings = () => ctxOf()?.chatCompletionSettings || null, isChat = () => ctxOf()?.mainApi === 'openai' && !!settings();
        const modelNow = () => { try { return String(ctxOf()?.getChatCompletionModel?.() || ''); } catch { return ''; } }, nameOf = model => P.shortName(model);
        const mine = () => F.read(settings()?.extensions), kept = () => ctxOf()?.extensionSettings?.[F.REFUSED_KEY];

        // ---- What is known about a model ----
        // SillyTavern has the list of one service at a time: each is remembered for requests in the background
        function lookList() { const l = api?.model_list; if (l === seen || !Array.isArray(l)) return; seen = l; if (l.length) lists[String(settings()?.chat_completion_source || '')] = l; }
        const entryOf = (source, model) => (lists[source] || []).find(m => (m?.id ?? m?.name) === model) || null;
        function routeOf(source, model, s) {
            if (source === 'nanogpt') return s.nanogpt_provider || null;
            const names = source === 'openrouter' && Array.isArray(s.openrouter_providers) ? s.openrouter_providers : [], ends = names.length ? routes.get(model) : null;
            return Array.isArray(ends) ? ends.filter(e => names.includes(e.name)) : null;
        }
        // Providers chosen at OpenRouter: what they take isn't in SillyTavern's list. Asked once, with the model's name only.
        function askRoutes(source, model, s) {
            if (source !== 'openrouter' || !s.openrouter_providers?.length || routes.has(model) || !/^[\w.~:-]+\/[\w.~:-]+$/.test(model)) return;
            routes.set(model, 'asked');
            fetch(`https://openrouter.ai/api/v1/models/${model}/endpoints`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(r => (r.ok ? r.json() : null)).then(d => {
                const l = d?.data?.endpoints; if (!Array.isArray(l)) return;
                routes.set(model, l.filter(e => Array.isArray(e?.supported_parameters)).map(e => ({ name: String(e.provider_name), params: e.supported_parameters }))); later();
            }).catch(() => { setTimeout(() => routes.delete(model), 60000); });
        }
        const factsFor = (source, model, s, more) => { lookList(); return F.fit({ source, model, entry: entryOf(source, model), route: routeOf(source, model, s), refused: F.refusedOf(kept(), source, model), ...more }); };
        // What SillyTavern itself would send: its own rules, asked with an empty chat. Nothing leaves the page.
        async function ask(s, model) {
            const source = s.chat_completion_source, copy = { ...s, reverse_proxy: '', bias_preset_selected: null, additional_parameters: {}, custom_include_body: '', custom_exclude_body: '', custom_include_headers: '' };
            const d = (await api.createGenerationParameters(copy, model, 'quiet', [])).generate_data;
            return { sends: F.FIELDS.map(f => f.id).filter(id => id in d), off: d.reasoning_effort === 'none' || source === 'nanogpt' };
        }

        // ---- The panel ----
        const later = () => { clearTimeout(soon); soon = setTimeout(draw, 70); };
        function keep(v) { const s = settings(), c = ctxOf(); if (!s) return; s.extensions = F.write(s.extensions, v); c.saveSettingsDebounced?.(); }
        function setOff(ids) { const s = mine(); if (ids.join() !== s.off.join()) { keep({ ...s, off: ids }); draw(); } }
        const switchOne = id => { const { off } = mine(); setOff(off.includes(id) ? off.filter(x => x !== id) : F.FIELDS.map(f => f.id).filter(x => x === id || off.includes(x))); };
        const used = () => F.FIELDS.filter(f => now.fields[f.id]?.use !== false && rows.has(f.id) && shown(rows.get(f.id).block)).map(f => f.id);
        const shown = block => block.style.display !== 'none'; // (SillyTavern hides what isn't for the service)
        const inSight = block => shown(block) && !block.closest('.stdesk-more-hide');
        function switchAll() {
            const was = mine().off, ids = used(), yes = !ids.every(id => was.includes(id)), next = F.FIELDS.map(f => f.id).filter(id => (yes ? was.includes(id) || ids.includes(id) : was.includes(id) && !ids.includes(id)));
            setOff(next);
            kit.chatscreen?.sayUndo?.(yes ? Tx("Not sent any more: the model's own values count.") : Tx('Your numbers are sent again.'), () => setOff(was));
        }
        function rowOf(f) {
            const block = $(f.input)?.closest('.range-block, [data-source]'); if (!block) return null;
            let r = rows.get(f.id);
            if (!r || r.block !== block) {
                r = { block, sw: null, note: place('fit-note') }; rows.set(f.id, r);
                if (f !== F.EFFORT) { r.sw = place('fit-default'); r.sw.host.className = 'stdesk-fit-default'; const b = button('default', Tx('Default'), 'ui-plus-fit-default', () => switchOne(f.id)); r.sw.box.append(b); r.sw.b = b; }
            }
            if (r.sw && r.sw.host.parentElement !== block) block.append(r.sw.host);
            if (r.note.host.parentElement !== block) block.append(r.note.host);
            block.classList.add(BLOCK);
            return r;
        }
        function say(p, text, { warn = false, act = '', run = null } = {}) {
            const sign = `${warn}|${text}|${act}`; if (p.said === sign) return; p.said = sign;
            const n = el('div', `note${warn ? ' warn' : ''}`); n.hidden = !text; n.append(el('span', '', text)); if (act) n.append(button('', act, 'ui-plus-fit-fold', run));
            p.box.replaceChildren(n);
        }
        // Why it isn't sent
        const why = (f, name, id) => (f.refused ? [Tx("{name} refused this once, so it isn't sent.", { name }), { act: Tx('Send it again'), run: () => { learn(id, false); } }] : [f.def !== undefined ? Tx('{name} always uses {def}.', { name, def: f.def }) : '']); // (else the line below the sliders says it)
        async function draw() {
            clearTimeout(soon); const my = ++turn, s = settings();
            if (!on || !api || !s) return;
            if (!isChat()) { fold?.host.remove(); return; }
            const source = String(s.chat_completion_source || ''), model = modelNow(); askRoutes(source, model, s);
            let own = { sends: null, off: false }; try { if (model) own = await ask(s, model); } catch { /* then only what is known counts */ }
            if (my !== turn || !on) return;
            const facts = now = { ...factsFor(source, model, s, { thoughts: !!s.show_thoughts, effort: s.reasoning_effort, sends: own.sends }), source, model, thinkOff: own.off }, { off, effort } = mine(), name = nameOf(model);
            if (open && open !== model) open = '';
            const hidden = [];
            for (const f of F.FIELDS) {
                const r = rowOf(f); if (!r) continue;
                const k = facts.fields[f.id], no = k.use === false, isOff = off.includes(f.id), bar = $(f.input).closest('.range-block-range-and-counter');
                if (no && inSight(r.block)) hidden.push(f.name);
                r.block.classList.toggle(HIDE, no && !open); bar?.classList.toggle(GREY, no || isOff);
                r.sw.host.hidden = no; r.sw.b.setAttribute('aria-pressed', String(isOff)); r.sw.b.title = isOff ? Tx('Send your number again') : Tx("Leave it out of the request: the model's own value counts");
                if (no) say(r.note, ...why(k, name, f.id));
                else if (isOff) say(r.note, k.def !== undefined ? Tx("The model's own value: {def}", { def: k.def }) : '');
                else { const t = F.limit(k, $(f.input).value); if (t) say(r.note, t, { warn: true }); else say(r.note, k.some ? Tx('Only some providers of this model use it.') : ''); }
            }
            if (drawEffort(facts, s, effort, name)) hidden.push(F.EFFORT.name);
            drawAll(off); drawFold(hidden, name, model);
        }
        function drawAll(off) {
            const first = rows.get('temperature')?.block, ids = used();
            // (with one slider in sight its own button is enough)
            if (!first || ids.filter(id => inSight(rows.get(id).block)).length < 2) { all?.host.remove(); return; }
            if (!all) { all = place('fit-all'); all.box.className = 'all'; all.b = button('', '', 'ui-plus-fit-all', switchAll); all.box.append(all.b); }
            if (first.previousElementSibling !== all.host) first.before(all.host);
            all.b.textContent = ids.every(id => off.includes(id)) ? Tx('Send my numbers again') : Tx('All to Default');
        }
        function drawFold(hidden, name, model) {
            const end = F.FIELDS.map(f => rows.get(f.id)?.block).filter(Boolean).reduce((a, b) => (a && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? a : b), null);
            if (!hidden.length || !end) { fold?.host.remove(); return; }
            if (!fold) { fold = place('fit-fold'); fold.box.className = 'fold'; fold.text = el('span'); fold.b = button('', '', 'ui-plus-fit-fold', () => { open = open ? '' : now.model; draw(); }); fold.box.append(fold.text, fold.b); }
            if (end.nextElementSibling !== fold.host) end.after(fold.host);
            fold.text.textContent = hidden.length === 1 ? Tx("{name} doesn't use {setting}.", { name, setting: hidden[0] }) : open ? Tx("{name} doesn't use these {n} settings. They aren't sent.", { n: hidden.length, name }) : Tx("{n} setting {name} doesn't use is hidden.|{n} settings {name} doesn't use are hidden.", { n: hidden.length, name });
            fold.text.title = hidden.join(', '); fold.b.textContent = open ? Tx('Hide') : Tx('Show'); fold.b.setAttribute('aria-expanded', String(!!open));
        }

        // ---- Reasoning Effort: SillyTavern's list, with the model's levels ----
        // Gives true when the model has none and the list is folded.
        function drawEffort(facts, s, exact, name) {
            const list = $(F.EFFORT.input), r = list && rowOf(F.EFFORT); if (!r) return false;
            const levels = facts.effort, none = !!levels && !levels.length;
            for (const o of list.querySelectorAll('option')) {
                if (o.dataset.stdeskFit) { if (!levels?.includes(o.value)) o.remove(); continue; }
                o.hidden = o.disabled = !!levels?.length && o.value !== 'auto' && !levels.includes(o.value);
            }
            if (levels?.length) for (const id of ['none', 'minimal', 'xhigh']) if (levels.includes(id) && ![...list.options].some(o => o.value === id)) {
                const o = el('option', '', LEVELS[id]), after = F.ORDER.slice(F.ORDER.indexOf(id) + 1); o.value = id; o.dataset.stdeskFit = '1';
                list.insertBefore(o, [...list.options].find(x => after.includes(x.value)) || null);
            }
            const value = levels?.length ? F.levelFor(levels, s.reasoning_effort, exact, { off: facts.thinkOff }) || 'auto' : s.reasoning_effort;
            if (list.value !== value) list.value = value;
            const wasIn = inSight(r.block);
            r.block.classList.toggle(SHOW, !!levels?.length); r.block.classList.toggle(HIDE, none && !open); list.classList.toggle(GREY, none);
            if (none) say(r.note, ...(facts.effortRefused ? why({ refused: true }, name, F.EFFORT.id) : [''])); else say(r.note, '');
            return none && wasIn;
        }
        function onInput(e) {
            const id = e.target?.id; if (!id) return;
            const f = F.FIELDS.find(x => x.input === id || x.input.replace(/_openai$/, '_counter_openai') === id);
            // (whoever moves a slider wants its number)
            if (f && mine().off.includes(f.id)) switchOne(f.id);
        }
        // (after SillyTavern's own answer: it took the value as it is)
        function onPicked(e) {
            const s = settings(); if (e.target?.id !== F.EFFORT.input || !s) return;
            const c = now.effort?.length && F.ORDER.includes(e.target.value) ? F.chosen(e.target.value) : { wish: e.target.value, exact: '' };
            s.reasoning_effort = c.wish; if (mine().effort !== c.exact) keep({ ...mine(), effort: c.exact }); later();
        }

        // ---- Requests ----
        function change(d, { s, ext, wish, given = [] }) {
            const source = String(d.chat_completion_source || ''), model = String(d.model || ''), { off, effort } = F.read(ext), facts = factsFor(source, model, s, { thoughts: d.include_reasoning !== false, effort: wish });
            const level = F.levelFor(facts.effort, wish, effort, { off: d.reasoning_effort === 'none' || source === 'nanogpt' });
            return F.apply(d, { off, fields: facts.fields, levels: facts.effort, level, kept: given });
        }
        const add = (d, body) => { if (body && d.chat_completion_source !== 'custom') d.additional_parameters = { ...(d.additional_parameters || {}), include_body: F.withBody(yaml, d.additional_parameters?.include_body, body) }; };
        // try: only to look at, nothing is remembered
        function out(d, look = false) {
            const s = settings(); if (!on || !s || !d || typeof d !== 'object') return null;
            try {
                const r = change(d, { s, ext: s.extensions, wish: s.reasoning_effort });
                if (!look) { add(d, r.body); last = { source: String(d.chat_completion_source || ''), model: String(d.model || ''), sent: [...F.FIELDS.map(f => f.id).filter(id => d[id] !== undefined), ...(d.reasoning_effort || r.body ? [F.EFFORT.id] : [])] }; }
                return r;
            } catch (e) { console.warn('[SillyTavern+] settings for the model:', e); return null; }
        }
        // A request in the background is made from a preset: its own switches count. What the caller gave by hand stays.
        function guard() {
            const plain = service?.presetToGeneratePayload; if (!plain) return;
            const ours = service.presetToGeneratePayload = async function (preset, overridePreset = {}, overridePayload = {}, ...rest) {
                const given = Object.keys(overridePayload || {}).filter(k => overridePayload[k] !== undefined), d = await plain.call(this, preset, overridePreset, overridePayload, ...rest);
                try {
                    const s = settings(), p = { ...preset, ...overridePreset }, whole = 'temperature' in p || 'prompts' in p;
                    if (on && s && d) { const r = change(d, { s, ext: whole ? p.extensions : s.extensions, wish: p.reasoning_effort ?? s.reasoning_effort, given }); if (r.body) d[LATE] = r.body; }
                } catch (e) { console.warn('[SillyTavern+] settings for the model:', e); }
                return d;
            };
            offs.push(() => { if (service.presetToGeneratePayload === ours) service.presetToGeneratePayload = plain; });
        }
        // (after page/params.js has put the right extra parameters in)
        function lateOut(d) { if (!d?.[LATE]) return d; const next = { ...d }, body = next[LATE]; delete next[LATE]; add(next, body); return next; }

        // ---- What a model refused ----
        function learn(id, yes, at = now) { const c = ctxOf(); if (!c?.extensionSettings || !at?.model) return; c.extensionSettings[F.REFUSED_KEY] = F.refuse(kept(), at.source, at.model, id, yes); c.saveSettingsDebounced?.(); draw(); }

        function hear() {
            const c = ctxOf(), src = c?.eventSource, T = c?.eventTypes || c?.event_types; if (offs.length || !src || !T) return;
            for (const t of [T.CHATCOMPLETION_MODEL_CHANGED, T.CHATCOMPLETION_SOURCE_CHANGED, T.CUSTOM_CONNECTION_CHANGED, T.MAIN_API_CHANGED, T.SETTINGS_LOADED, T.OAI_PRESET_CHANGED_AFTER, T.PRESET_CHANGED, T.ONLINE_STATUS_CHANGED, T.CONNECTION_PROFILE_LOADED]) if (t) { src.on(t, later); offs.push(() => src.removeListener(t, later)); }
            const hearing = (type, fn, capture) => { document.addEventListener(type, fn, capture); offs.push(() => document.removeEventListener(type, fn, capture)); };
            hearing('input', onInput, true); hearing('input', onPicked, false);
            for (const t of ['input', 'change']) hearing(t, e => { if (e.target?.closest?.(`${PANEL}, #rm_api_block`)) later(); }, false);
            // (lists drawn by select2 tell only jQuery)
            const jq = window.jQuery; if (jq) { const its = '#openrouter_providers_chat, #nanogpt_provider'; jq(document).on('change.stdeskfit', its, later); offs.push(() => jq(document).off('change.stdeskfit')); }
            guard();
        }
        async function start() {
            try {
                const [o, l, r] = await Promise.all([import('/scripts/openai.js'), import('/lib.js'), import('/scripts/custom-request.js').catch(() => null)]);
                if (typeof o.createGenerationParameters !== 'function' || !l.yaml) return;
                api = o; yaml = l.yaml; service = r?.ChatCompletionService || null;
            } catch { return; }
            for (let i = 0; on && i < 1800 && !(await import('/script.js')).settingsReady; i++) await new Promise(r => setTimeout(r, 100));
            if (on) { hear(); draw(); }
        }
        return {
            enable() {
                if (on) return; on = true;
                kit.fit = {
                    out, late: lateOut, drawn: later,
                    // An error about one of the settings of the last request: { id, name }, or null
                    about: text => { const f = on && last?.model ? F.named(text, last.sent) : null; return f && { id: f.id, name: f.name }; },
                    leave: id => learn(id, true, last),
                    // Somebody looks for a setting that is folded away: out with them
                    show: async node => { if (!node?.closest?.(`.${HIDE}`) || !now.model) return; open = now.model; await draw(); },
                };
                start();
            },
            disable() {
                on = false; turn++; clearTimeout(soon); delete kit.fit; for (const f of offs.splice(0)) f();
                for (const r of rows.values()) { r.sw?.host.remove(); r.note.host.remove(); r.block.classList.remove(BLOCK, HIDE, SHOW); } rows.clear();
                for (const e of document.querySelectorAll(`.${GREY}`)) e.classList.remove(GREY);
                all?.host.remove(); fold?.host.remove(); all = fold = null; open = '';
                const list = $(F.EFFORT.input); if (list) { for (const o of [...list.options]) if (o.dataset.stdeskFit) o.remove(); else o.hidden = o.disabled = false; const s = settings(); if (s) list.value = s.reasoning_effort; }
            },
            state: () => ({ on, now, open, last }),
        };
    };
})();
