// page/thinkformat.js — the thinking format belongs to the preset (Batch 30): a row below "Reasoning Effort" in the preset
// panel. Goes into the page with page/plus.js, which calls kit.thinkFormat(). The rules are in shared/thinkformat.js.
//
// SillyTavern has one format for everything (Formatting › Reasoning), and a connection profile sets it again. While the preset
// in use has one of its own, SillyTavern reads that one: its three settings answer with it. What is saved, what Formatting shows
// and what a profile writes stays the general one, and it is back as soon as another preset is chosen or this part is off.
(() => {
    const kit = window.__stDesktopPageKit, F = window.__stDesktopThinkFormat;
    if (!kit || kit.thinkFormat || !F) return;

    const ASKED_KEY = 'stdesk-think-asked', FIELDS = ['prefix', 'suffix', 'auto_parse'];
    const CSS = `
        :host { display: block; width: 100%; margin-top: 10px; color: var(--SmartThemeBodyColor, #e8ebf0); font-size: var(--mainFontSize, 15px); }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        .row { display: flex; align-items: center; gap: 10px; } .row > label { flex: 1 1 auto; }
        select, input { flex: 0 1 50%; min-width: 0; height: 30px; padding: 2px 8px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 5px; background: var(--black30a, #0003); color: inherit; font: inherit; }
        select option, select optgroup { background: var(--SmartThemeBlurTintColor, #171717); color: var(--SmartThemeBodyColor, #e8ebf0); }
        .own { margin-top: 6px; } .own input { flex: 1 1 0; }
        .under { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; margin-top: 5px; font-size: 0.87em; } .under span { opacity: 0.75; }
        button { padding: 2px 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; opacity: 0.85; } button:hover { opacity: 1; }
        button.main { padding: 5px 13px; border-radius: 8px; background: var(--SmartThemeQuoteColor, #e18a24); color: oklch(from var(--SmartThemeQuoteColor, #e18a24) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; text-decoration: none; opacity: 1; }
        .try { margin-top: 8px; padding: 9px 11px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 8px; font-size: 0.9em; }
        .try b { display: block; margin-bottom: 2px; font-weight: 600; } .try p { max-height: 120px; margin: 0 0 9px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; opacity: 0.8; }
        .try .foot { display: flex; align-items: center; gap: 14px; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    kit.thinkFormat = () => {
        let on = false, host = null, root = null, use = null, armed = null, manager = null, quiet = 0, trying = false, writing = false, drawn = '', busy = false;
        const base = {}, offs = [];

        const settings = () => ctxOf()?.chatCompletionSettings || null;
        const isChat = () => ctxOf()?.mainApi === 'openai';
        const presets = () => { try { return ctxOf()?.getPresetManager?.('openai') || null; } catch { return null; } };
        const nameNow = () => { try { return String(presets()?.getSelectedPresetName?.() || ''); } catch { return ''; } };
        const ownNow = () => (isChat() ? F.clean(settings()?.extensions?.[F.KEY]) : null);
        const general = () => { const r = ctxOf()?.powerUserSettings?.reasoning; return F.clean(armed && armed === r ? base : r); };

        // ---- What SillyTavern reads ----
        function arm() {
            const r = ctxOf()?.powerUserSettings?.reasoning;
            if (!r || armed === r) return;
            disarm();
            for (const k of FIELDS) {
                base[k] = r[k];
                Object.defineProperty(r, k, { configurable: true, enumerable: true, get: () => (quiet || !use ? base[k] : k === 'auto_parse' ? true : use[k]), set: v => { base[k] = v; } });
            }
            // (saved is always the general one)
            Object.defineProperty(r, 'toJSON', { configurable: true, enumerable: false, value() { return { ...r, ...base }; } });
            armed = r;
            // (a template saved in Formatting takes a copy of what is there)
            try { manager = ctxOf().getPresetManager('reasoning') || null; } catch { manager = null; }
            if (manager) manager.getPresetSettings = function (...a) { quiet++; try { return Object.getPrototypeOf(this).getPresetSettings.apply(this, a); } finally { quiet--; } };
        }
        function disarm() {
            if (!armed) return;
            for (const k of FIELDS) Object.defineProperty(armed, k, { configurable: true, enumerable: true, writable: true, value: base[k] });
            delete armed.toJSON;
            if (manager) delete manager.getPresetSettings;
            armed = manager = null;
        }
        function sync() {
            use = on ? ownNow() : null;
            if (use) arm(); else disarm();
        }

        // ---- What the preset says ----
        function named() {
            const s = settings(), order = (s?.prompt_order || []).find(o => String(o?.character_id) === '100001')?.order || [], by = new Map((s?.prompts || []).map(p => [p?.identifier, p]));
            const sent = order.filter(o => o?.enabled).map(o => by.get(o.identifier)).filter(p => p && !p.marker && typeof p.content === 'string');
            return F.foundIn(sent, (s?.extensions?.regex_scripts || []).filter(r => !r?.disabled).map(r => r?.findRegex));
        }
        function templates() {
            try { const { presets: list } = ctxOf().getPresetManager('reasoning').getPresetList(); return (Array.isArray(list) ? list : []).map(F.clean).filter(Boolean); } catch { return []; }
        }
        // Kept at once, and only this: what else is changed in the preset stays as unsaved as it was.
        async function keep(format) {
            const m = presets(), name = nameNow(), f = F.clean(format);
            if (!m || !name || busy) return false;
            busy = true;
            try {
                await m.writePresetExtensionField({ name, path: F.KEY, value: f || undefined });
                if (!f) for (const p of [settings(), m.getCompletionPresetByName?.(name)]) if (p?.extensions) delete p.extensions[F.KEY];
            } catch { return false; } finally { busy = false; }
            sync(); draw();
            return true;
        }

        // ---- The last reply ----
        function lastReply() { const c = ctxOf(), i = (c?.chat?.length || 0) - 1, m = c?.chat?.[i]; return m && !m.is_user && !m.is_system ? { c, i, m } : null; }
        const busyNow = () => document.body.dataset.generating === 'true' || !!document.querySelector('#curEditTextarea');
        async function putApart(format, at = lastReply()) {
            const r = at && F.split(at.m.mes, format), chatId = at?.c.getCurrentChatId?.();
            if (!r || !['apart', 'unopened'].includes(r.state) || busyNow()) return false;
            const { c, i, m } = at, was = { mes: m.mes, extra: structuredClone(m.extra || {}) };
            const [st, rx] = await Promise.all([import('/script.js'), import('/scripts/extensions/regex/engine.js').catch(() => null)]);
            const put = async (mes, extra) => { m.mes = mes; m.extra = extra; st.syncMesToSwipe?.(i); c.updateMessageBlock(i, m); await c.saveChat(); };
            let thoughts = r.reasoning;
            try { thoughts = rx?.getRegexedString?.(thoughts, rx.regex_placement.REASONING) ?? thoughts; } catch { /* as they are */ }
            await put(r.content, { ...was.extra, reasoning: thoughts, reasoning_type: 'parsed' });
            const after = m.mes;
            const back = () => {
                if (ctxOf()?.getCurrentChatId?.() !== chatId || ctxOf().chat[i] !== m || m.mes !== after) return;
                // (not while the AI writes, and no text of a message being edited is lost: once more then)
                if (busyNow()) { kit.chatscreen?.sayUndo?.(Tx('Finish the message first.'), back); return; }
                put(was.mes, was.extra);
            };
            kit.chatscreen?.sayUndo?.(Tx('The thoughts are apart.'), back);
            return true;
        }

        // ---- The row ----
        const button = (text, run, main) => { const b = el('button', main ? 'main' : '', text); b.type = 'button'; b.dataset.guide = 'ui-preset-thinking'; b.addEventListener('click', run); return b; };
        function tried(format) {
            const box = el('div', 'try'), at = lastReply(), r = at && F.split(at.m.mes, format), say = text => box.append(el('div', '', text));
            if (!at) say(Tx('There is no reply to try it on.'));
            else if (at.m.extra?.reasoning && r.state !== 'apart') say(Tx('In the last reply the thoughts are apart already.'));
            else if (r.state === 'none') say(Tx('The last reply has no {prefix}.', { prefix: format.prefix }));
            else if (r.state === 'open') say(Tx('The last reply has {prefix}, but no {suffix}.', { prefix: format.prefix, suffix: format.suffix }));
            else if (r.state === 'late') say(Tx('Something stands before {prefix}. SillyTavern only looks at the beginning of a reply.', { prefix: format.prefix }));
            else {
                for (const [name, text] of [[Tx('Thoughts'), r.reasoning], [Tx('Reply'), r.content]]) box.append(el('b', '', name), el('p', '', text || Tx('(nothing)')));
                const foot = el('div', 'foot');
                foot.append(button(Tx('Put them apart'), async () => { trying = false; await putApart(format); draw(true); }, true), button(Tx('Cancel'), () => { trying = false; draw(true); }));
                box.append(foot);
            }
            return box;
        }
        function draw(always = false) {
            if (!root) return;
            const own = ownNow(), all = general(), found = named(), now = own || all;
            const sign = JSON.stringify([nameNow(), own, all, found, trying, writing, isChat()]);
            if (!always && sign === drawn) return;
            drawn = sign;
            const select = el('select'), row = el('div', 'row'), label = el('label', '', Tx('Thinking format')), list = [], under = el('div', 'under'), body = [row];
            const put = (parent, f, text) => { const o = el('option', '', text || F.words(f)); o.value = String(list.push(f) - 1); parent.append(o); if (own && F.same(f, own)) o.selected = true; return o; };
            const group = (name, items) => { if (!items.length) return null; const g = el('optgroup'); g.label = name; for (const f of items) put(g, f); select.append(g); return g; };
            const every = el('optgroup'); every.label = Tx('All presets (Formatting)'); const o = put(every, null, F.words(all) || Tx('None')); if (!own) o.selected = true; select.append(every);
            const others = [];
            for (const f of [...(own ? [own] : []), ...templates(), ...['think', 'thinking', 'thought', 'cot', 'reasoning'].map(n => ({ prefix: `<${n}>`, suffix: `</${n}>` }))]) if (![...found, ...others].some(x => F.same(x, f))) others.push(f);
            group(Tx('This preset names'), found);
            const mine = el('option', '', Tx('My own …')); mine.value = 'own'; const rest = group(Tx('Only this preset'), others) || select.appendChild(Object.assign(el('optgroup'), { label: Tx('Only this preset') })); rest.append(mine); if (writing) mine.selected = true;
            select.id = label.htmlFor = 'thinking'; select.dataset.guide = 'ui-preset-thinking';
            select.addEventListener('change', () => { trying = false; writing = select.value === 'own'; if (writing) { draw(true); root.querySelector('.own input')?.focus(); } else keep(list[Number(select.value)]); });
            row.append(label, select);
            if (writing) {
                const box = el('div', 'row own'), [a, b] = [[Tx('Begins with'), now?.prefix], [Tx('Ends with'), now?.suffix]].map(([name, v]) => { const i = el('input'); i.type = 'text'; i.placeholder = name; i.setAttribute('aria-label', name); i.dataset.guide = 'ui-preset-thinking'; i.value = v || ''; i.maxLength = 60; return i; });
                const done = () => { const f = F.clean({ prefix: a.value, suffix: b.value }); if (!f) return; writing = false; keep(f); };
                for (const i of [a, b]) i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); } });
                box.append(a, b, button(Tx('Use it'), done, true)); body.push(box);
            } else if (own) {
                under.append(el('span', '', found.some(f => f.in && F.same(f, own)) ? Tx('Belongs to this preset, from “{in}”', { in: found.find(f => F.same(f, own)).in }) : Tx('Belongs to this preset')), button(Tx('Try on the last reply'), () => { trying = !trying; draw(true); }));
            } else if (found.length && !F.same(found[0], all)) {
                under.append(el('span', '', (found[0].in ? Tx('This preset names {prefix} in “{in}”', { prefix: found[0].prefix, in: found[0].in }) : Tx('This preset names {prefix}', { prefix: found[0].prefix }))), button(Tx('Use it'), () => keep(found[0])));
            }
            if (under.childNodes.length) body.push(under);
            if (trying && own) body.push(tried(own));
            const had = root.activeElement?.tagName === 'SELECT';
            root.querySelector('.all')?.remove();
            const box = el('div', 'all'); box.append(...body); root.append(box);
            if (had) root.querySelector('select')?.focus({ preventScroll: true });
        }
        function build() {
            const at = document.querySelector('#openai_reasoning_effort')?.closest('[data-source]');
            if (!at || host?.isConnected) return;
            host = el('div'); host.setAttribute('data-stdesk-part', 'think-format');
            root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
            root.append(el('style', '', CSS));
            at.after(host); drawn = '';
        }
        // (worked out only while somebody can see it: a preset can have 200 prompts)
        const inSight = () => !!host?.offsetParent;
        let soon = 0;
        const drawSoon = () => { clearTimeout(soon); soon = setTimeout(() => { if (on) { build(); if (inSight()) draw(); } }, 80); };
        const look = () => { sync(); drawSoon(); };

        // ---- When a reply comes ----
        // The preset began the reply itself (a prompt in the AI's name that ends with the open mark): SillyTavern looks for it at the
        // beginning, so it is put there first. (With SillyTavern's own "Start Reply With" it knows by itself.)
        function before(id) {
            const m = ctxOf()?.chat?.[id];
            if (!use || !m || m.is_user || m.extra?.reasoning || String(ctxOf()?.powerUserSettings?.user_prompt_bias || '').toLowerCase().includes(use.prefix.toLowerCase())) return;
            if (F.split(m.mes, use).state === 'unopened') m.mes = `${use.prefix}\n${m.mes}`;
        }
        const asked = () => { try { const l = JSON.parse(localStorage.getItem(ASKED_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
        // The thoughts stand in the reply: said once for each preset
        function after(id) {
            const c = ctxOf(), m = c?.chat?.[id], name = nameNow(), f = m && !m.is_user && !m.extra?.reasoning && isChat() && !use ? F.begins(m.mes) : null;
            if (!f || !name || id !== c.chat.length - 1 || asked().includes(name)) return;
            try { localStorage.setItem(ASKED_KEY, JSON.stringify([...asked(), name].slice(-200))); } catch { /* asked again next time */ }
            kit.chatscreen?.sayUndo?.(Tx('This preset writes its thoughts as {prefix}.', { prefix: f.prefix }), async () => { if (nameNow() !== name || !await keep(f)) return; const at = lastReply(); if (at?.m === m) putApart(f, at); }, Tx('Put them apart'));
        }
        function hear() {
            const c = ctxOf(), src = c?.eventSource, T = c?.eventTypes || c?.event_types;
            if (offs.length || !src || !T) return;
            const listen = (name, fn, first) => { if (!name) return; if (first && src.makeFirst) src.makeFirst(name, fn); else src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
            for (const t of [T.OAI_PRESET_CHANGED_AFTER, T.PRESET_CHANGED, T.PRESET_RENAMED, T.MAIN_API_CHANGED, T.SETTINGS_LOADED, T.CONNECTION_PROFILE_LOADED, T.OAI_PRESET_SAVED]) listen(t, look);
            listen(T.GENERATION_STARTED, sync);
            listen(T.MESSAGE_RECEIVED, before, true);
            listen(T.MESSAGE_RECEIVED, id => setTimeout(() => { if (on) after(Number(id)); }, 300));
            // (the panel opens, or something in it was changed)
            const panel = document.querySelector('#left-nav-panel');
            if (panel) { const o = new MutationObserver(drawSoon); o.observe(panel, { attributes: true, attributeFilter: ['class'] }); offs.push(() => o.disconnect()); }
            const touched = e => { if (e.target?.closest?.('#left-nav-panel, #AdvancedFormatting')) drawSoon(); };
            document.addEventListener('change', touched, true); offs.push(() => document.removeEventListener('change', touched, true));
        }
        let waiting = 0;
        return {
            // (a slow start: until SillyTavern is there)
            enable() { on = true; hear(); clearInterval(waiting); if (!offs.length) { let n = 0; waiting = setInterval(() => { if (on) hear(); if (offs.length || ++n > 360) { clearInterval(waiting); look(); } }, 500); } look(); },
            disable() { on = false; clearInterval(waiting); clearTimeout(soon); for (const f of offs.splice(0)) f(); sync(); host?.remove(); host = root = null; drawn = ''; trying = writing = false; },
            now: () => use,
            // For the prompt editor: the thoughts one prompt asks for, and whether they are kept apart from the reply
            at(prompt) {
                const f = on && isChat() ? F.foundIn([prompt])[0] : null, r = ctxOf()?.powerUserSettings?.reasoning, now = ownNow() || ((armed && armed === r ? base : r)?.auto_parse ? general() : null);
                return f ? { format: { prefix: f.prefix, suffix: f.suffix }, words: F.words(f), apart: F.same(f, now) } : null;
            },
            keep,
        };
    };
})();
