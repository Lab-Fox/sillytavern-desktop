// page/params.js — extra parameters by the model (Batch 31): a row below the model in Connection, and a small editor. Goes into the page
// with page/plus.js, which calls kit.params(). The rules are in shared/params.js.
//
// SillyTavern keeps one text for each service. The set of the model in use is put into that text with SillyTavern's own function, so its
// window and its request are as if one had typed it there. Kept in SillyTavern's settings (extension_settings.st_desktop_params).
// Switched off, SillyTavern's text stays as it is.
(() => {
    const kit = window.__stDesktopPageKit, P = window.__stDesktopParams;
    if (!kit || kit.params || !P) return;

    const GUIDE = 'ui-plus-params', SAMPLE = Tx('thinking:\n  type: enabled');
    const COLORS = '--fg: var(--SmartThemeBodyColor, #e8ebf0); --hi: var(--SmartThemeQuoteColor, #e18a24); --line: var(--SmartThemeBorderColor, #444); --soft: color-mix(in srgb, var(--fg) 9%, transparent);';
    const ROW_CSS = `
        :host { ${COLORS} display: block; width: 100%; margin: 12px 0 4px; color: var(--fg); font-size: var(--mainFontSize, 15px); }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        .row { display: flex; align-items: center; gap: 10px; } .row > label { flex: 1 1 auto; }
        select { flex: 0 1 55%; min-width: 0; height: 32px; padding: 2px 8px; border: 1px solid var(--line); border-radius: 5px; background: var(--black30a, #0003); color: inherit; font: inherit; }
        select option, select optgroup { background: var(--SmartThemeBlurTintColor, #171717); color: var(--fg); }
        .under { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; margin-top: 5px; font-size: 0.87em; } .under span { opacity: 0.82; } .under .bad { opacity: 1; color: var(--hi); }
        button { padding: 2px 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; opacity: 0.85; } button:hover { opacity: 1; }
    `;
    const WIN_CSS = `
        :host { ${COLORS} position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 5097; display: grid; place-items: center; background: rgba(0, 0, 0, 0.45); color: var(--fg); font-size: 14px; line-height: 1.4; }
        * { box-sizing: border-box; } [hidden] { display: none !important; }
        .win { display: flex; flex-direction: column; width: min(720px, calc(100vw - 24px)); max-height: min(860px, calc(100dvh - 24px)); border: 1px solid var(--line); border-radius: 12px; background: color-mix(in srgb, var(--SmartThemeBlurTintColor, #171717) 100%, #171717); background: oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); box-shadow: 0 16px 48px rgba(0, 0, 0, 0.5); }
        .head { display: flex; align-items: center; gap: 8px; padding: 14px 16px 10px 20px; } .body { flex: 1 1 auto; min-height: 0; padding: 0 20px 4px; overflow-y: auto; } .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 20px 16px; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
        .btn { height: 32px; padding: 0 13px; border-radius: 8px; background: var(--soft); } .btn:hover, .btn[aria-expanded="true"] { background: color-mix(in srgb, var(--fg) 17%, transparent); }
        .btn.main { background: var(--hi); color: oklch(from var(--hi) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; }
        .x { flex: 0 0 auto; width: 28px; height: 28px; border-radius: 7px; font-size: 18px; line-height: 1; opacity: 0.82; } .x:hover { opacity: 1; background: var(--soft); }
        input, textarea, select { width: 100%; min-width: 0; padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; background: color-mix(in srgb, var(--fg) 4%, transparent); color: inherit; font: inherit; }
        select { padding: 6px 8px; } select option { background: var(--SmartThemeBlurTintColor, #171717); color: var(--fg); }
        input:focus, textarea:focus, select:focus { outline: none; border-color: var(--hi); }
        .name { flex: 1 1 auto; padding: 4px 8px; margin-left: -9px; border-color: transparent; background: none; font-size: 16px; font-weight: 600; } .name:hover { border-color: var(--line); }
        .body textarea { min-height: 128px; resize: vertical; font: 13px/1.6 ui-monospace, Consolas, monospace; white-space: pre; tab-size: 2; } .body textarea.small { min-height: 62px; }
        .label { display: flex; justify-content: space-between; gap: 10px; margin: 14px 0 5px; opacity: 0.82; } .label:first-child { margin-top: 2px; } .tabs { display: flex; gap: 2px; } .tabs button { height: 28px; padding: 0 10px; border-radius: 7px; opacity: 0.9; } .tabs button[aria-pressed="true"] { background: var(--soft); opacity: 1; }
        .used { display: flex; gap: 8px; align-items: flex-start; } .used > select { flex: 0 0 auto; width: auto; max-width: 42%; height: 40px; }
        .chips { flex: 1 1 auto; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 40px; padding: 5px 7px; border: 1px solid var(--line); border-radius: 8px; background: color-mix(in srgb, var(--fg) 4%, transparent); } .chips:focus-within { border-color: var(--hi); }
        .chip { display: flex; align-items: center; gap: 5px; max-width: 100%; padding: 3px 5px 3px 10px; border-radius: 7px; background: var(--soft); overflow-wrap: anywhere; } .chip button { width: 20px; height: 20px; opacity: 0.82; } .chip button:hover { opacity: 1; }
        .chips input { flex: 1 1 130px; width: auto; padding: 3px 6px; border: 0; background: none; }
        .models { position: fixed; z-index: 1; display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 10px; background: color-mix(in srgb, var(--SmartThemeBlurTintColor, #171717) 100%, #171717); background: oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5); overflow: hidden; }
        .models .hits { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px; scrollbar-width: thin; }
        .models .count { flex: 0 0 auto; padding: 6px 12px; border-top: 1px solid var(--line); font-size: 12.5px; opacity: 0.82; }
        .hit { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 4px 8px; border-radius: 7px; cursor: pointer; content-visibility: auto; contain-intrinsic-height: auto 32px; } .hit.at { background: var(--soft); } .hit > span { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; } .hit small { flex: 0 1 auto; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; opacity: 0.82; }
        .hit::before { content: ''; flex: 0 0 16px; height: 16px; border: 1px solid color-mix(in srgb, var(--fg) 45%, transparent); border-radius: 4px; } .hit[aria-selected="true"]::before { border-color: var(--hi); background: var(--hi); box-shadow: inset 0 0 0 3px oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); } .hit.from::before { border-radius: 50%; }
        .f { display: grid; grid-template-columns: minmax(0, 1fr) minmax(120px, 42%) 28px; align-items: center; gap: 4px 10px; min-height: 42px; } .f > .n { overflow-wrap: anywhere; } .f small { display: block; opacity: 0.82; font: 11.5px/1.3 ui-monospace, Consolas, monospace; } .f .note { grid-column: 1 / -1; margin: -2px 0 6px; font-size: 13px; color: var(--hi); }
        .f code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.82; }
        .switch { appearance: none; position: relative; justify-self: start; width: 34px; height: 20px; padding: 0; border: 0; border-radius: 10px; background: color-mix(in srgb, var(--fg) 22%, transparent); cursor: pointer; } .switch::after { content: ''; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--fg); transition: transform 120ms ease; } .switch:checked { background: var(--hi); } .switch:checked::after { transform: translateX(14px); background: #fff; }
        .add { display: flex; gap: 8px; margin-top: 6px; } .add select { width: auto; } .add input { flex: 1 1 0; }
        .say { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; margin-top: 8px; padding: 8px 12px; border-radius: 8px; background: color-mix(in srgb, var(--hi) 14%, transparent); }
        .sent { margin: 12px 0 6px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; } .sent p { margin: 0 0 6px; opacity: 0.82; } .sent div { display: flex; gap: 10px; font: 13px/1.7 ui-monospace, Consolas, monospace; overflow-wrap: anywhere; } .sent div > span:first-child { flex: 0 0 46%; } .sent div > span:nth-child(2) { flex: 1 1 auto; } .sent .plain { opacity: 0.82; } .sent .out { text-decoration: line-through; opacity: 0.82; } .sent i { flex: 0 0 auto; font: 12px/1.9 inherit; font-style: normal; color: var(--hi); }
        .state { margin-left: auto; opacity: 0.82; }
        @media (max-width: 560px) { .used { flex-direction: column; align-items: stretch; } .used > select { max-width: none; } }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

    kit.params = () => {
        let on = false, api = null, yaml = null, service = null, plainSend = null, host = null, root = null, drawn = '', now = { by: '' }, data = null, held, soon = 0, watch = 0, once = 0, lastHad = false, tab = 'fields';
        let win = null; // the editor: { host, root, id, sent, letGo, back }
        const offs = [];

        const settings = () => ctxOf()?.chatCompletionSettings || null;
        const isChat = () => ctxOf()?.mainApi === 'openai' && !!settings();
        const sourceNow = () => String(settings()?.chat_completion_source || '');
        const modelNow = () => { try { return String(ctxOf()?.getChatCompletionModel?.() || ''); } catch { return ''; } };
        const sourceName = () => document.querySelector('#chat_completion_source')?.selectedOptions[0]?.textContent.trim() || sourceNow();
        const fieldNow = () => P.texts(api.getAdditionalParameters());
        // (its window stands open: what is typed there is left alone until it closes)
        const windowOpen = () => !!document.getElementById('custom_include_body');
        const line = (text, run, label) => kit.chatscreen?.sayUndo?.(text, run, label);

        // ---- What is kept ----
        function D() {
            const all = ctxOf()?.extensionSettings; if (!all) return data ||= P.clean(null);
            if (!data || all[P.KEY] !== held) { held = all[P.KEY]; data = P.clean(held); }
            return data;
        }
        function save() {
            const c = ctxOf(); if (!c?.extensionSettings) return;
            if (held === undefined && !P.isUsed(D())) return;
            c.extensionSettings[P.KEY] = held = data;
            c.saveSettingsDebounced?.();
        }

        // ---- SillyTavern's field ----
        function put(v) {
            const custom = sourceNow() === 'custom', c = ctxOf(), was = fieldNow(), again = custom && was.include_headers !== v.include_headers && c.onlineStatus && c.onlineStatus !== 'no_connection';
            api.setAdditionalParameters(v);
            // (other headers: SillyTavern lets go of a custom connection. It was connected, so it connects again.)
            if (again) setTimeout(() => api.connectChatCompletion?.().catch?.(() => {}), 0);
        }
        function sync(loaded = null) {
            if (!on || !api || !isChat() || windowOpen() || api.isCustomConnectionTransition?.()) return;
            const d = D(), before = JSON.stringify([d.sets, d.off, d.wrote, d.own]);
            now = P.decide(d, { source: sourceNow(), model: modelNow(), field: fieldNow(), loaded, id: newId() });
            if (now.write) put(now.write);
            if (JSON.stringify([d.sets, d.off, d.wrote, d.own]) !== before) save();
        }
        const later = () => { clearTimeout(soon); soon = setTimeout(() => { if (on) { sync(); draw(); drawWin(); } }, 60); };
        // The parameters a connection profile holds itself, or null
        function ofProfile(p) {
            const c = p?.['custom-connection']?.settings;
            let v = c ? { include_body: c.custom_include_body, exclude_body: c.custom_exclude_body, include_headers: c.custom_include_headers } : null;
            if (!v) try { v = JSON.parse(p?.['additional-parameters'] || 'null'); } catch { v = null; }
            return v && !P.empty(v) ? P.texts(v) : null;
        }
        function profileLoaded(name) {
            const p = (ctxOf()?.extensionSettings?.connectionManager?.profiles || []).find(x => x?.name === name);
            clearTimeout(soon); sync(p ? { name, own: ofProfile(p) } : null); draw(); drawWin();
        }
        function choose(id) {
            const d = D(), source = sourceNow(), model = modelNow(), field = fieldNow();
            if (!model) return;
            // (typed in SillyTavern: it stays in the list)
            if (now.by === 'own') P.keep(d, { source, model: '', field, id: newId() });
            P.pick(d, source, model, id); delete d.own[source]; d.wrote[source] = { id: '', print: P.print(field) }; save(); sync(); draw(); drawWin();
        }

        // ---- SillyTavern's own window ----
        function openedTheirs() {
            const d = D(), source = sourceNow(), model = modelNow(), was = fieldNow(), set = now.by === 'set' ? now.set : null;
            let seen = false, n = 0;
            clearInterval(watch); watch = setInterval(() => {
                if (windowOpen()) { seen = true; return; }
                if (!seen && n++ < 40) return;
                clearInterval(watch); if (!seen || !on || !api) return;
                const v = fieldNow();
                if (source !== sourceNow() || P.print(v) === P.print(was)) { later(); return; }
                if (set && d === D() && d.sets.includes(set) && !P.empty(v)) {
                    const old = P.texts(set); Object.assign(set, v); d.wrote[source] = { id: set.id, print: P.print(set) }; save(); later();
                    line(Tx('Kept in “{name}”.', { name: set.name }), () => { Object.assign(set, old); save(); later(); });
                    return;
                }
                if (P.empty(v)) { if (set) choose(''); later(); return; }
                later();
                if (model) line(Tx('Keep these parameters for {name}?', { name: P.shortName(model) }), keepTyped, Tx('Keep'));
            }, 150);
        }
        function keepTyped() {
            const v = fieldNow(), source = sourceNow(), model = modelNow();
            if (P.empty(v) || !model) return;
            const s = P.keep(D(), { source, model, field: v, id: newId() }); P.pick(D(), source, model, s.id); save(); sync(); draw();
        }

        // ---- The row ----
        const button = (text, run, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = GUIDE; b.addEventListener('click', run); return b; };
        const usedWith = t => (t.is ? P.shortName(t.is) : Tx('all that begin with {from}', { from: t.from }));
        const mistake = s => { const e = yaml && P.bodyError(yaml, s.include_body); return e ? (e.line ? Tx("Line {line} isn't right, so this isn't sent.", { line: e.line }) : Tx("Write it as name: value, so this isn't sent.")) : ''; };
        function build() {
            const at = document.querySelector('#prompt_post_processing_form');
            if (!at || host?.isConnected) return;
            host = el('div'); host.setAttribute('data-stdesk-part', 'params'); root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
            root.append(el('style', '', ROW_CSS)); at.before(host); drawn = '';
        }
        function draw() {
            if (!on || !api) return;
            build(); if (!root) return;
            const d = D(), source = sourceNow(), model = modelNow(), sets = d.sets.filter(s => !s.source || s.source === source), cur = now.by === 'set' ? now.set : null, foreign = now.by === 'own' || now.by === 'profile';
            const bad = cur ? mistake(cur) : '', sign = JSON.stringify([source, model, sets.map(s => [s.id, s.name]), cur?.id, now.by, now.profile, now.tie, bad]);
            host.hidden = !model; if (sign === drawn) return; drawn = sign;
            const row = el('div', 'row'), label = el('label', '', Tx('Extra parameters')), select = el('select'), opt = (v, text, chosen) => { const o = el('option', '', text); o.value = v; o.selected = !!chosen; return o; };
            if (foreign) select.append(opt('own', now.by === 'profile' ? Tx('From “{profile}”', { profile: now.profile }) : Tx('Typed in SillyTavern'), true));
            select.append(opt('', Tx('None'), !cur && !foreign), ...sets.map(s => opt(`s:${s.id}`, s.name, s === cur)));
            const more = el('optgroup'); more.label = '────'; more.append(opt('new', Tx('New …')), opt('import', Tx('Import …'))); select.append(more);
            select.id = label.htmlFor = 'params'; select.dataset.guide = GUIDE;
            select.addEventListener('change', () => {
                const v = select.value; drawn = '';
                if (v === 'new') { draw(); make(); } else if (v === 'import') { draw(); bringIn(); } else if (v === 'own') draw(); else choose(v.replace(/^s:/, ''));
            });
            row.append(label, select);
            const under = el('div', 'under'), says = bad || (cur ? (now.tie.is ? Tx('Belongs to {name}', { name: P.shortName(model) }) : Tx('Comes with {name}', { name: usedWith(now.tie) })) : now.by === 'profile' ? Tx('Kept in this connection') : now.by === 'own' ? Tx('For every model of this service') : '');
            if (says) under.append(el('span', bad ? 'bad' : '', says));
            if (cur) under.append(button(Tx('Edit'), () => open(cur.id))); else if (now.by === 'own') under.append(button(Tx('Keep for {name}', { name: P.shortName(model) }), keepTyped));
            const had = root.activeElement?.tagName === 'SELECT';
            root.querySelector('.all')?.remove(); const box = el('div', 'all'); box.append(row, ...(under.childNodes.length ? [under] : [])); root.append(box);
            if (had) root.querySelector('select').focus({ preventScroll: true });
        }

        // ---- The editor ----
        function make(copy = null) {
            const d = D(), source = sourceNow(), model = modelNow(), typedNow = !copy && (now.by === 'own' || now.by === 'profile') ? fieldNow() : null;
            const s = { id: newId(), name: P.freeName(d, copy ? `${copy.name} copy` : P.shortName(model) || 'Mine'), source: copy ? copy.source : source, ties: [], ...P.texts(copy || typedNow), prints: [] };
            d.sets.push(s);
            if (!copy && model) { P.pick(d, source, model, s.id); delete d.own[source]; d.wrote[source] = { id: s.id, print: P.print(fieldNow()) }; }
            save(); sync(); draw(); open(s.id, true);
        }
        function bringIn() {
            const i = el('input'); i.type = 'file'; i.accept = '.json';
            i.addEventListener('change', async () => {
                const f = i.files?.[0]; if (!f) return;
                const got = f.size < 1e6 ? P.fromFile(D(), await f.text().catch(() => ''), newId) : null;
                if (!got) { window.toastr?.warning?.(Tx('This file holds no extra parameters.')); return; }
                save(); sync(); draw(); open(got[0].id);
            });
            i.click();
        }
        const setOf = () => D().sets.find(s => s.id === win?.id);
        let typing = 0;
        // (each letter is kept at once; SillyTavern gets it when one stops for a moment)
        function touched() { save(); const s = win?.root.querySelector('.state'); if (s) s.textContent = Tx('Saving …'); clearTimeout(typing); typing = setTimeout(() => { sync(); drawn = ''; draw(); const e = win?.root.querySelector('.state'); if (e) e.textContent = Tx('Saved'); drawSent(); }, 350); }
        function close() {
            if (!win) return;
            if (win.half?.()) save();
            const { host: h, letGo, back } = win; clearTimeout(typing); win = null; letGo?.(); h.remove(); kit.esc?.unregister('params'); sync(); drawn = ''; draw();
            if (back?.isConnected) back.focus?.({ preventScroll: true }); else root?.querySelector('button, select')?.focus({ preventScroll: true });
        }
        function open(id, fresh = false) {
            close();
            if (kit.opening?.('params') === false) return;
            const h = el('div'), r = (h.setAttribute('data-stdesk-part', 'params-editor'), kit.shadow ? kit.shadow(h) : h.attachShadow({ mode: 'open' }));
            r.append(el('style', '', WIN_CSS)); win = { host: h, root: r, id, sent: false, back: null };
            h.addEventListener('pointerdown', e => { if (e.composedPath()[0] === h) win.outside = true; }); h.addEventListener('click', e => { if (e.composedPath()[0] === h && win?.outside) close(); else if (win) win.outside = false; });
            // (SillyTavern's keys are for the chat)
            h.addEventListener('keydown', e => {
                if (e.key === 'Tab') { const l = [...r.querySelectorAll('button, input, select, textarea')].filter(x => x.offsetParent && !x.disabled), end = e.shiftKey ? l[0] : l.at(-1); if (r.activeElement === end) { e.preventDefault(); (e.shiftKey ? l.at(-1) : l[0]).focus(); } }
                if (e.key !== 'Escape' && !e.ctrlKey && !e.altKey) e.stopPropagation();
            });
            document.body.append(h); kit.esc?.register('params', 88, () => { if (!win) return false; if (!win.shutList?.()) close(); return true; }); // (an open list first)
            drawWin(true); win.letGo = kit.holdFocus?.(r, 2500) || null;
            const first = fresh ? r.querySelector('.name') : r.querySelector('.close'); first?.focus({ preventScroll: true }); if (fresh) first?.select();
        }
        function drawWin(always = false) {
            if (!win) return;
            const s = setOf(); if (!s) { close(); return; }
            if (!always) return; // (what one is typing is never drawn anew)
            const r = win.root, at = r.querySelector('.body')?.scrollTop || 0, w = el('div', 'win'), head = el('div', 'head'), body = el('div', 'body'), foot = el('div', 'foot');
            w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', Tx('Extra parameters'));
            const input = (cls, value, name) => { const i = el('input', cls); i.type = 'text'; i.value = value; i.setAttribute('aria-label', name); i.dataset.guide = GUIDE; i.spellcheck = false; return i; };
            const area = (cls, value, name, hint) => { const i = el('textarea', cls); i.value = value; i.placeholder = hint; i.setAttribute('aria-label', name); i.dataset.guide = GUIDE; i.spellcheck = false; return i; };
            const title = (text, ...rest) => { const l = el('div', 'label'); l.append(el('span', '', text), ...rest); return l; };
            const again = () => { touched(); drawWin(true); };

            const name = input('name', s.name, Tx('Name')); name.maxLength = 80; name.addEventListener('input', () => { s.name = name.value.trim() || 'No name'; touched(); });
            const x = button('×', close, 'x close'); x.setAttribute('aria-label', Tx('Close')); head.append(name, x);

            // Used with
            const used = el('div', 'used'), chips = el('div', 'chips'), known = models();
            const add = input('', '', Tx('Add a model'));
            const drawChips = () => {
                for (const c of chips.querySelectorAll('.chip')) c.remove();
                add.before(...s.ties.map(t => { const c = el('span', 'chip', t.is ? P.shortName(t.is) : usedWith(t)), b = button('×', () => { s.ties.splice(s.ties.indexOf(t), 1); changed(); add.focus(); }); if (t.is) c.title = t.is; b.setAttribute('aria-label', Tx('Take away')); c.append(b); return c; }));
                add.placeholder = s.ties.length ? Tx('add a model') : Tx('a model, or how its name begins');
            };
            const putTie = (v = add.value) => {
                v = v.trim().replace(/\*$/, ''); if (!v) return false;
                const whole = known.find(m => m.toLowerCase() === v.toLowerCase()), t = whole ? { is: whole } : { from: v };
                // (a model belongs to one set of a service)
                if (whole) for (const o of D().sets) if (o !== s && (!s.source || o.source === s.source)) o.ties = o.ties.filter(y => y.is?.toLowerCase() !== v.toLowerCase());
                if (whole) D().off = D().off.filter(o => o.is.toLowerCase() !== v.toLowerCase() || (s.source && o.source !== s.source));
                if (!s.ties.some(y => JSON.stringify(y).toLowerCase() === JSON.stringify(t).toLowerCase())) s.ties.push(t);
                return true;
            };
            // What is typed is a search. When one goes on without choosing, it is kept only where it says something by itself:
            // a whole name, or how names begin ("glm-", "glm*"); or when there is no list to choose from.
            const meant = v => !known.length || known.some(m => m.toLowerCase() === v.toLowerCase()) || (/[-*/]$/.test(v) && known.some(m => P.begins(m, v.replace(/\*$/, ''))));
            const half = () => { const v = add.value.trim(), ok = !!v && meant(v) && putTie(v); add.value = ''; return ok; };
            win.half = half;
            const changed = () => { touched(); drawChips(); pop?.draw(); };
            // The models: our own list. (The browser's, a datalist, can't be scrolled with the wheel in the app, and it
            // takes the keys while it is open: Fox, 2027-01-01.)
            let pop = null;
            const shut = () => { pop?.box.remove(); pop = null; add.setAttribute('aria-expanded', 'false'); add.removeAttribute('aria-activedescendant'); };
            const openList = () => {
                if (pop || !known.length) return;
                const box = el('div', 'models'), hits = el('div', 'hits'), count = el('div', 'count'); hits.id = 'models'; hits.setAttribute('role', 'listbox'); hits.setAttribute('aria-multiselectable', 'true'); hits.setAttribute('aria-label', Tx('Models')); count.setAttribute('role', 'status');
                let rows = [], at = -1, moved = false;
                const mark = (i, show = true) => { rows[at]?.e.classList.remove('at'); at = i; const e = rows[at]?.e; if (!e) { add.removeAttribute('aria-activedescendant'); return; } e.classList.add('at'); add.setAttribute('aria-activedescendant', e.id); if (show) e.scrollIntoView({ block: 'nearest' }); };
                const has = t => s.ties.some(y => (t.is ? y.is?.toLowerCase() === t.is.toLowerCase() : y.from?.toLowerCase() === t.from.toLowerCase()));
                const take = t => { const i = s.ties.findIndex(y => (t.is ? y.is?.toLowerCase() === t.is.toLowerCase() : y.from?.toLowerCase() === t.from.toLowerCase())); if (i >= 0) s.ties.splice(i, 1); else putTie(t.is || t.from); changed(); add.focus(); };
                const row = (t, text, small) => { const e = el('div', `hit${t.from ? ' from' : ''}`); e.id = `hit-${rows.length}`; e.setAttribute('role', 'option'); e.append(el('span', '', text)); if (small) e.append(el('small', '', small)); if (t.is) e.title = t.is; rows.push({ e, t }); hits.append(e); };
                // (all anew only when the search changed: the place in the list and the row stay when one is ticked)
                const fill = () => {
                    const v = add.value.trim().replace(/\*$/, ''), found = P.search(known, v), begin = v ? known.filter(m => P.begins(m, v)) : []; rows = []; at = -1; moved = false; hits.replaceChildren();
                    for (const m of found) { const cutAt = m.lastIndexOf('/'); row({ is: m }, m.slice(cutAt + 1), cutAt > 0 ? m.slice(0, cutAt) : ''); }
                    if (begin.length > 1) row({ from: v }, usedWith({ from: v }), Tx('{n} now, and new ones', { n: begin.length }));
                    count.textContent = found.length ? (v ? Tx('{n} of {all} models', { n: found.length, all: known.length }) : Tx('{n} models', { n: known.length })) : Tx('No model with “{text}”', { text: v });
                    tick(); mark(v && rows.length ? 0 : -1); if (!v) hits.scrollTop = 0;
                };
                const tick = () => { for (const { e, t } of rows) e.setAttribute('aria-selected', String(has(t))); };
                const place = () => { const c = chips.getBoundingClientRect(), below = innerHeight - c.bottom - 14, above = c.top - 14, up = below < 220 && above > below; Object.assign(box.style, { left: `${c.left}px`, width: `${c.width}px`, maxHeight: `${Math.max(120, Math.min(380, up ? above : below))}px`, top: up ? '' : `${c.bottom + 4}px`, bottom: up ? `${innerHeight - c.top + 4}px` : '' }); };
                box.append(hits, count); r.append(box); pop = { box, fill, place, take, draw: () => { tick(); place(); }, step: d => { moved = true; if (rows.length) mark(at < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + d))); }, now: () => rows[at]?.t || null, moved: () => moved };
                box.addEventListener('pointerdown', e => e.preventDefault()); // (the field keeps the focus)
                box.addEventListener('mousedown', e => e.preventDefault());
                hits.addEventListener('pointermove', e => { const i = rows.findIndex(x => x.e === e.target.closest?.('.hit')); if (i >= 0 && i !== at) mark(i, false); });
                hits.addEventListener('click', e => { const x = rows.find(y => y.e === e.target.closest?.('.hit')); if (x) take(x.t); });
                add.setAttribute('aria-expanded', 'true'); fill(); place();
            };
            for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', 'models'], ['aria-expanded', 'false']]) add.setAttribute(k, v);
            add.addEventListener('input', () => { if (pop) pop.fill(); else openList(); });
            add.addEventListener('pointerdown', () => { if (pop) shut(); else setTimeout(openList); });
            add.addEventListener('keydown', e => {
                if (e.isComposing) return;
                const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
                if (step) { e.preventDefault(); if (pop) pop.step(step); else openList(); } else if (e.key === 'Enter') {
                    e.preventDefault(); const v = add.value.trim(), t = pop?.now();
                    // (how names begin, and nothing chosen with the arrows: that is what is added)
                    if (v && meant(v) && !pop?.moved()) { putTie(v); add.value = ''; changed(); pop?.fill(); } else if (t) pop.take(t);
                } else if (e.key === 'Backspace' && !add.value && s.ties.length) { s.ties.pop(); changed(); }
            });
            add.addEventListener('blur', () => setTimeout(() => { if (!win || !add.isConnected || r.activeElement === add) return; shut(); if (half()) changed(); }, 250)); // (after the click that took the focus)
            win.shutList = () => { if (!pop) return false; shut(); return true; };
            body.addEventListener('scroll', () => pop?.place()); addEventListener('resize', function f() { if (!add.isConnected) removeEventListener('resize', f); else pop?.place(); });
            chips.append(add); drawChips();
            const where = el('select'); where.setAttribute('aria-label', Tx('Service')); where.dataset.guide = GUIDE;
            const mine = s.source || sourceNow(); for (const [v, text] of [[mine, Tx('Only {name}', { name: mine === sourceNow() ? sourceName() : mine })], ['', Tx('Every service')]]) { const o = el('option', '', text); o.value = v; o.selected = s.source === v; where.append(o); }
            where.addEventListener('change', () => { s.source = where.value; touched(); });
            used.append(chips, where); body.append(title(Tx('Used with')), used);

            // Added
            const all = yaml ? P.fields(yaml, s.include_body) : null, asText = tab === 'text' || !all, tabs = el('div', 'tabs');
            for (const [id, text] of [['fields', Tx('Fields')], ['text', Tx('As text')]]) { const b = button(text, () => { tab = id; drawWin(true); win.root.querySelector(`.tabs [data-tab="${id}"]`)?.focus(); }); b.dataset.tab = id; b.setAttribute('aria-pressed', String(asText === (id === 'text'))); b.disabled = id === 'fields' && !all; tabs.append(b); }
            body.append(title(Tx('Added to the request'), tabs));
            const says = el('div'), warn = () => { says.replaceChildren(...warnings(s, again)); };
            if (asText) {
                const t = area('added', s.include_body, Tx('Added to the request'), SAMPLE);
                t.addEventListener('input', () => { s.include_body = t.value; touched(); warn(); const b = tabs.querySelector('[data-tab="fields"]'); if (b) b.disabled = !P.fields(yaml, t.value); }); body.append(t);
            } else body.append(...fieldRows(s, all, again, warn));
            warn(); body.append(says);

            // Taken out
            const out = input('out', yaml ? P.names(yaml, s.exclude_body).join(', ') : '', Tx('Taken out of the request')); out.placeholder = Tx('for example frequency_penalty'); out.addEventListener('input', () => { s.exclude_body = P.nameList(out.value); touched(); });
            body.append(title(Tx('Taken out of the request')), out);

            // Headers
            const headers = area('small headers', s.include_headers, Tx('Headers'), Tx('X-Title: value')); headers.addEventListener('input', () => { s.include_headers = headers.value; touched(); });
            const shown = win.headers || !!s.include_headers.trim();
            if (shown) body.append(title(Tx('Headers')), headers);
            const sentBox = el('div', 'sent'); sentBox.hidden = !win.sent; body.append(sentBox);

            const look = button(Tx('What is sent'), () => { win.sent = !win.sent; look.setAttribute('aria-expanded', String(win.sent)); sentBox.hidden = !win.sent; if (win.sent) { clearTimeout(typing); sync(); drawSent().then(() => sentBox.scrollIntoView({ block: 'nearest' })); } }, 'btn look'); look.setAttribute('aria-expanded', String(win.sent));
            foot.append(look, ...(shown ? [] : [button(Tx('Headers'), () => { win.headers = true; drawWin(true); win.root.querySelector('.headers').focus(); }, 'btn')]), button(Tx('Copy'), () => make(s), 'btn'), button(Tx('Export'), () => exportSet(s), 'btn'), button(Tx('Delete'), () => remove(s), 'btn'), el('span', 'state', Tx('Saved')));
            w.append(head, body, foot); r.querySelector('.win')?.remove(); r.querySelector('.models')?.remove(); r.append(w); body.scrollTop = at; if (win.sent) drawSent();
        }
        function models() {
            const m = modelNow(), s = [...document.querySelectorAll('#openai_api select')].find(x => x.options.length > 1 && x.value === m);
            return s ? [...new Set([...s.options].map(o => o.value).filter(Boolean))] : m ? [m] : [];
        }
        function warnings(s, again) {
            const out = [], box = (text, label, run) => { const b = el('div', 'say'); b.append(el('span', '', text)); if (label) b.append(button(label, run, 'btn main')); out.push(b); };
            const e = mistake(s), q = P.quoted(s.include_body);
            if (e) box(e);
            if (q.length) box(q.some(x => x.word) ? Tx('In quotes this is a word, not on or off. Many services refuse it.') : Tx('In quotes this is a word, not a number. Many services refuse it.'), Tx('Take the quotes away'), () => { s.include_body = P.unquote(s.include_body); again(); });
            return out;
        }
        function fieldRows(s, all, again, warn) {
            const rows = [], write = (path, v, redraw) => { s.include_body = P.setField(yaml, s.include_body, path, v); if (redraw) again(); else { touched(); warn(); } };
            for (const f of all) {
                const u = P.usualOf(f.path), at = f.path.join('.'), row = el('div', 'f'), n = el('div', 'n', u ? u.name : at); if (u) n.append(el('small', '', at));
                let c; const note = el('div', 'note'), tell = v => { note.textContent = P.note(modelNow(), f.path, v); note.hidden = !note.textContent; };
                if (f.kind === 'switch') { c = el('input', 'switch'); c.type = 'checkbox'; c.setAttribute('role', 'switch'); c.checked = f.value; c.addEventListener('change', () => { write(f.path, c.checked); tell(c.checked); }); }
                else if (f.kind === 'number') { c = el('input'); c.type = 'number'; c.step = 'any'; c.value = f.value; c.addEventListener('input', () => { if (c.value !== '' && Number.isFinite(c.valueAsNumber)) { write(f.path, c.valueAsNumber); tell(c.valueAsNumber); } }); c.addEventListener('blur', () => { if (c.value === '') c.value = P.fields(yaml, s.include_body)?.find(y => y.path.join('.') === at)?.value ?? ''; }); }
                else if (f.kind === 'word' && u?.values) { c = el('select'); for (const v of [...new Set([...u.values, f.value])]) { const o = el('option', '', v); o.value = v; o.selected = v === f.value; c.append(o); } c.addEventListener('change', () => { write(f.path, c.value); tell(c.value); }); }
                else if (f.kind === 'word') { c = el('input'); c.type = 'text'; c.value = f.value; c.addEventListener('input', () => write(f.path, c.value)); }
                else c = el('code', '', JSON.stringify(f.value));
                c.setAttribute('aria-label', u?.name || at); c.dataset.guide = GUIDE; tell(f.value);
                const x = button('×', () => write(f.path, undefined, true), 'x'); x.setAttribute('aria-label', Tx('Take {name} away', { name: u?.name || at }));
                row.append(n, c, x, note); rows.push(row);
            }
            const line = el('div', 'add'), pick = el('select'), have = new Set(all.map(f => f.path.join('.'))); pick.setAttribute('aria-label', Tx('Add')); pick.dataset.guide = GUIDE;
            for (const [v, text] of [['', Tx('Add …')], ...P.usualFor(s.source || sourceNow(), modelNow()).filter(u => !have.has(u.path)).map(u => [u.path, u.name]), ['own', Tx('Another …')]]) { const o = el('option', '', text); o.value = v; pick.append(o); }
            pick.addEventListener('change', () => {
                if (pick.value === 'own') {
                    const [a, b] = [[Tx('Name'), 'name'], [Tx('Value'), 'value']].map(([h, k]) => { const i = el('input', k); i.type = 'text'; i.placeholder = h; i.setAttribute('aria-label', h); i.dataset.guide = GUIDE; i.spellcheck = false; return i; });
                    const done = () => { const path = a.value.split('.').map(y => y.trim()).filter(Boolean); if (path.length && b.value.trim()) write(path, P.typed(b.value), true); else (path.length ? b : a).focus(); };
                    a.className = 'field-name'; for (const i of [a, b]) i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); } });
                    line.replaceChildren(a, b, button(Tx('Add'), done, 'btn main')); a.focus(); return;
                }
                const u = P.usualOf(pick.value.split('.')); if (!u) return;
                write(u.path.split('.'), u.first, true); [...win.root.querySelectorAll('.f')].find(y => y.querySelector('small')?.textContent === u.path)?.querySelector('input, select')?.focus();
            });
            line.append(pick); rows.push(line);
            return rows;
        }
        async function drawSent() {
            const box = win?.root.querySelector('.sent'), s = setOf(); if (!box || !s || !win.sent) return;
            const model = modelNow(), fill = v => { try { return ctxOf().substituteParams(v); } catch { return v; } };
            // (put together as for a reply, with an empty chat; nothing leaves the page)
            let base = null, left = {}; try { const data = (await api.createGenerationParameters(settings(), model, 'quiet', [])).generate_data, fit = kit.fit?.out(data, true); base = P.baseOf(data); if (base) { Object.assign(base, structuredClone(fit?.body || {})); left = fit?.left || {}; } } catch { base = null; }
            if (!box.isConnected) return;
            const rows = P.sent(yaml, base, { include_body: fill(s.include_body), exclude_body: fill(s.exclude_body) }), gone = Object.entries(left).filter(([k]) => !rows.some(y => y.name === k)).map(([name, value]) => ({ name, value, how: 'left' })), list = [el('p', '', base ? Tx('To {name} with your settings now, without the chat', { name: P.shortName(model) }) : Tx("Without SillyTavern's own settings: this service has its own names for them"))];
            const show = v => (typeof v === 'string' ? v : JSON.stringify(v));
            for (const f of [...rows.filter(y => y.how), ...rows.filter(y => !y.how), ...gone]) { const d = el('div', f.how ? '' : 'plain'); const v = el('span', ['out', 'left'].includes(f.how) ? 'out' : '', show(f.value)); d.append(el('span', ['out', 'left'].includes(f.how) ? 'out' : '', f.name), v, el('i', '', { added: Tx('added'), changed: Tx('was {show}', { show: show(f.was) }), out: Tx('taken out'), left: Tx('left out') }[f.how] || '')); list.push(d); }
            box.replaceChildren(...list);
        }
        async function exportSet(s) {
            const text = P.toFile(s), file = P.fileName(s.name), u = await import('/scripts/utils.js').catch(() => null);
            u?.download?.(text, file, 'application/json');
            if (s.include_headers.trim()) window.toastr?.info?.(Tx('The headers stayed here: they can hold keys.'));
        }
        function remove(s) {
            const d = D(), i = d.sets.indexOf(s); if (i < 0) return;
            d.sets.splice(i, 1); save(); close();
            line(Tx('“{name}” deleted.', { name: s.name }), () => { const e = D(); if (e.sets.some(y => y.id === s.id)) return; e.sets.splice(Math.min(i, e.sets.length), 0, s); save(); sync(); drawn = ''; draw(); });
        }

        // ---- Requests ----
        function goesOut(d) {
            if (!d || typeof d !== 'object') return;
            const custom = d.chat_completion_source === 'custom';
            if (once && Date.now() - once < 15000) { if (custom) d.custom_include_body = d.custom_exclude_body = ''; else delete d.additional_parameters; }
            once = 0;
            lastHad = custom ? !!`${d.custom_include_body || ''}${d.custom_exclude_body || ''}`.trim() : !!d.additional_parameters && !P.empty(d.additional_parameters);
            kit.fit?.out(d); // (last of all: page/modelfit.js. What it adds doesn't count as the user's extra parameters)
        }
        // An extension asks another model in the background: it doesn't get the set of the model in the chat (shared/params.js, guard)
        function guardSend() {
            if (!service || plainSend) return;
            plainSend = service.sendRequest;
            const mine = service.sendRequest = function (body, ...rest) {
                try {
                    const source = body?.chat_completion_source, d = D(), c = ctxOf();
                    // (a custom connection brings its own: SillyTavern does that right)
                    if (on && source !== 'custom' && d.wrote[source]?.id) {
                        const fill = v => Object.fromEntries(Object.entries(P.texts(v)).map(([k, t]) => [k, c.substituteParams(t)])), right = P.guard(d, { source, model: body.model, params: body.additional_parameters, filled: fill(api.getAdditionalParameters(settings(), source)) });
                        if (right !== undefined) { body = { ...body }; if (right) body.additional_parameters = fill(right); else delete body.additional_parameters; }
                    }
                } catch (e) { console.warn('[SillyTavern+] extra parameters:', e); }
                return plainSend.call(this, kit.fit?.late(body) || body, ...rest);
            };
            offs.push(() => { if (service.sendRequest === mine) service.sendRequest = plainSend; plainSend = null; });
        }
        function hear() {
            const c = ctxOf(), src = c?.eventSource, T = c?.eventTypes || c?.event_types;
            if (offs.length || !src || !T) return;
            const listen = (name, fn, last) => { if (!name) return; if (last && src.makeLast) src.makeLast(name, fn); else src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
            for (const t of [T.CHATCOMPLETION_MODEL_CHANGED, T.CHATCOMPLETION_SOURCE_CHANGED, T.CUSTOM_CONNECTION_CHANGED, T.MAIN_API_CHANGED, T.SETTINGS_LOADED, T.OAI_PRESET_CHANGED_AFTER]) listen(t, later);
            listen(T.CONNECTION_PROFILE_LOADED, profileLoaded);
            const copy = p => { const own = ofProfile(p); if (own && P.remember(D(), own)) save(); };
            listen(T.CONNECTION_PROFILE_CREATED, copy); listen(T.CONNECTION_PROFILE_UPDATED, (_, p) => copy(p));
            listen(T.GENERATION_STARTED, () => { clearTimeout(soon); sync(); draw(); }); listen(T.CHAT_COMPLETION_SETTINGS_READY, goesOut, true);
            const theirs = e => { if (e.target?.closest?.('#customize_additional_parameters') && on && api) openedTheirs(); };
            document.addEventListener('click', theirs, true); offs.push(() => document.removeEventListener('click', theirs, true));
            guardSend();
        }
        async function start() {
            try {
                const [o, l, r] = await Promise.all([import('/scripts/openai.js'), import('/lib.js'), import('/scripts/custom-request.js').catch(() => null)]);
                if (typeof o.setAdditionalParameters !== 'function' || !l.yaml) return;
                api = o; yaml = l.yaml; service = r?.ChatCompletionService || null;
            } catch { return; }
            for (let i = 0; on && i < 1800 && !(await import('/script.js')).settingsReady; i++) await new Promise(r => setTimeout(r, 100));
            if (!on) return;
            hear(); sync(); draw();
        }
        return {
            enable() { if (on) return; on = true; kit.extras = { had: () => lastHad, once: () => { once = Date.now(); } }; start(); },
            disable() { on = false; close(); clearTimeout(soon); clearInterval(watch); for (const f of offs.splice(0)) f(); host?.remove(); host = root = null; drawn = ''; once = 0; delete kit.extras; },
            open, now: () => now, isOpen: () => !!win,
        };
    };
})();
