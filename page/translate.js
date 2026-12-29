// page/translate.js — translate marked words (Batch 39). Goes into the page with page/plus.js, which calls kit.translate().
//
//   button   after words were marked in a message (or one was double-clicked): "Translate" right below them. Only where
//            one reads; in a text field it would be in the way, there it is in the right-click menu (contextmenu.js)
//   box      the translation, and for a word or two also that of its sentence. From a text field: "Replace"
//   sent     nothing before a click. Then the words go to the service chosen in SillyTavern's translation extension,
//            through SillyTavern's own server. The box names it.
// Two languages are remembered: one for reading, one for writing. The box is a popover, so it stands above every window.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.translate) return;
    const T = window.__stDesktopTranslate;
    if (!T) return;

    const KEY = 'stdesk-translate', GUIDE = 'ui-plus-translate', READS = '#chat .mes_text, #chat .mes_reasoning, dialog .popup-content', WAIT = 25000;
    const BLOCKS = 'p, li, td, th, dd, dt, blockquote, h1, h2, h3, h4, h5, h6, pre, div';
    const CSS = `
        :host { all: initial; position: fixed; inset: auto; left: 0; top: 0; width: 100vw; height: 100dvh; margin: 0; padding: 0; border: 0; background: none; overflow: visible; z-index: 2147482000; pointer-events: none; color: var(--SmartThemeBodyColor, #e8ebf0); font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 14px; line-height: 1.4; }
        :host { --fg: var(--SmartThemeBodyColor, #e8ebf0); --hi: var(--SmartThemeQuoteColor, #e18a24); --card: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000); --line: color-mix(in srgb, var(--fg) 20%, transparent); }
        [hidden] { display: none !important; } * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        .go { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px 0 10px; border-radius: 9px; background: var(--card); box-shadow: 0 5px 18px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--line); font-size: 13.5px; pointer-events: auto; user-select: none; }
        .go:hover { background: color-mix(in srgb, var(--fg) 14%, var(--card)); } .go i { color: var(--hi); }
        .box { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; width: max-content; min-width: min(290px, calc(100vw - 16px)); max-width: min(460px, calc(100vw - 16px)); max-height: min(420px, calc(100dvh - 16px)); border-radius: 12px; background: var(--card); box-shadow: 0 12px 36px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--line); pointer-events: auto; }
        .head { display: flex; align-items: center; gap: 6px; padding: 8px 8px 0 12px; } .head .by { margin-left: auto; font-size: 12.5px; opacity: 0.8; white-space: nowrap; }
        select { min-width: 0; max-width: 210px; height: 30px; padding: 0 6px; border: 1px solid transparent; border-radius: 8px; background: color-mix(in srgb, var(--fg) 9%, transparent); color: inherit; font: inherit; font-size: 13px; cursor: pointer; } select:hover { border-color: var(--line); } option { background: var(--SmartThemeBlurTintColor, #1f232c); color: var(--fg); }
        .x { flex: 0 0 auto; width: 30px; height: 30px; border-radius: 8px; font-size: 19px; line-height: 1; opacity: 0.82; } .x:hover { opacity: 1; background: color-mix(in srgb, var(--fg) 12%, transparent); }
        .text { flex: 0 1 auto; min-height: 0; overflow-y: auto; padding: 8px 14px 12px; overflow-wrap: anywhere; user-select: text; cursor: text; } .word { white-space: pre-wrap; } .short .word { font-size: 18px; font-weight: 600; }
        .in { margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line); } .in small { display: block; margin-bottom: 2px; font-size: 12.5px; opacity: 0.8; } .note { opacity: 0.85; } .wait { opacity: 0.8; }
        .foot { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 12px 12px; } .btn { height: 32px; padding: 0 13px; border-radius: 9px; background: color-mix(in srgb, var(--fg) 10%, transparent); } .btn:hover { background: color-mix(in srgb, var(--fg) 18%, transparent); }
        .btn.main { background: var(--hi); color: oklch(from var(--hi) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    kit.translate = () => {
        let on = false, ui = null, offs = [], prefs = T.cleanPrefs(null), soon = 0, touch = false, known = new Map();
        let marked = null;      // what the button stands for: { text, sentence, at, kind: 'read' | 'write', field }
        let field = null;       // where the right mouse button went down in a text field
        let now = null, ticket = 0, stop = null; // what the box shows

        const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* until the page is loaded again */ } };
        const settings = () => ctxOf()?.extensionSettings?.translate || {};
        const asking = () => document.documentElement.classList.contains('stdesk-guide-ask');

        // ---- Asking SillyTavern ----
        async function ask(text, lang, signal) {
            const id = T.serviceOf(settings()), key = `${id}|${lang}|${text}`;
            if (known.has(key)) return known.get(key);
            let out = '';
            for (const part of T.pieces(text, T.longest(id))) {
                // (the room between two pieces is ours: some services eat it)
                const { before, body, after } = T.trimmed(part), q = T.requestFor(id, body, lang, settings());
                if (!body) { out += part; continue; }
                let r;
                try { r = await fetch(q.path, { method: 'POST', headers: ctxOf().getRequestHeaders(), body: JSON.stringify(q.body), signal }); } catch (e) { throw Object.assign(new Error(T.whyNot(id, signal.reason === 'time' ? 'time' : 0)), { gone: signal.aborted && signal.reason !== 'time', cause: e }); }
                if (!r.ok) throw new Error(T.whyNot(id, r.status));
                out += before + (await r.text()).trim() + after;
            }
            if (known.size > 200) known.clear();
            known.set(key, out);
            return out;
        }

        // ---- The parts ----
        function build() {
            if (ui) return;
            const host = el('div'); host.setAttribute('data-stdesk-part', 'translate'); host.setAttribute('data-stdesk-no-wheel', '1'); host.setAttribute('popover', 'manual');
            const root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), go = el('button', 'go'), box = el('div', 'box'), i = el('i', 'fa-solid fa-language');
            const link = href => Object.assign(el('link'), { rel: 'stylesheet', href });
            i.setAttribute('aria-hidden', 'true'); go.type = 'button'; go.dataset.guide = GUIDE; go.append(i, Tx('Translate')); go.hidden = box.hidden = true;
            // (the marks stay, and a text field keeps its cursor)
            go.addEventListener('pointerdown', e => e.preventDefault()); go.addEventListener('mousedown', e => e.preventDefault());
            go.addEventListener('click', () => { const m = marked; hideButton(); if (m) open(m); });
            box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', Tx('Translation'));
            root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), el('style', '', CSS), go, box);
            for (const t of ['pointerdown', 'mousedown', 'touchstart', 'click', 'pointerup']) host.addEventListener(t, e => e.stopPropagation()); // (SillyTavern closes a panel at a click beside it)
            ui = { host, root, go, box };
        }
        // Above everything, also above a dialog of SillyTavern: what isn't inside that one can't be clicked
        function raise() {
            build();
            const home = [...document.querySelectorAll('dialog:modal')].pop() || document.body;
            if (ui.host.parentElement !== home) home.append(ui.host);
            try { if (!ui.host.matches(':popover-open')) ui.host.showPopover(); } catch { /* its z-index then */ }
        }
        function lower() { if (!ui || !ui.go.hidden || !ui.box.hidden) return; try { if (ui.host.isConnected && ui.host.matches(':popover-open')) ui.host.hidePopover(); } catch { /* gone */ } ui.host.remove(); }
        function put(e, at) { const p = T.placeAt(at, { w: e.offsetWidth, h: e.offsetHeight }, { w: innerWidth, h: innerHeight }); e.style.transform = `translate(${p.x}px, ${p.y}px)`; }

        // ---- The button ----
        function hideButton() { clearTimeout(soon); marked = null; if (ui && !ui.go.hidden) { ui.go.hidden = true; lower(); } }
        // The text of a block with the place of the marks in it. (toString() forgets line breaks made by <br>)
        function sentenceOf(range) {
            const start = range.startContainer, block = (start.nodeType === 1 ? start : start.parentElement)?.closest(BLOCKS);
            if (!block || !block.contains(range.endContainer) || block.textContent.length > 20000) return '';
            let text = '', from = -1, to = -1;
            for (const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); w.nextNode();) {
                const n = w.currentNode;
                if (n.nodeType === 1) { if (n.tagName === 'BR') text += '\n'; continue; }
                if (n === range.startContainer) from = text.length + range.startOffset;
                if (n === range.endContainer) to = text.length + range.endOffset;
                text += n.data;
            }
            return from < 0 || to < 0 ? '' : T.sentenceAt(text, from, to, document.documentElement.lang || undefined);
        }
        function look(e) {
            if (!on || !prefs.button || asking() || now) return;
            const s = getSelection(), text = String(s || '').trim();
            if (!text || !s.rangeCount || s.isCollapsed || text.length > T.MOST || !/\p{L}/u.test(text)) { hideButton(); return; }
            const range = s.getRangeAt(0), of = n => (n.nodeType === 1 ? n : n.parentElement);
            // (only where one reads, and not over a message that is being edited)
            if (!of(range.startContainer)?.closest(READS) || !of(range.endContainer)?.closest(READS) || of(range.commonAncestorContainer)?.closest('textarea, input, [contenteditable="true"], button')) { hideButton(); return; }
            const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1), last = rects.at(-1);
            if (!last) { hideButton(); return; }
            // (marked upwards, or further than the window shows: where the hand is)
            const near = e && !(last.bottom < innerHeight && last.bottom > 0) ? { left: e.clientX, right: e.clientX, top: e.clientY - 10, bottom: e.clientY + 10 } : { left: Math.max(last.left, last.right - 60), right: last.right, top: last.top, bottom: last.bottom };
            marked = { text, sentence: T.isShort(text) ? sentenceOf(range) : '', at: near, kind: 'read', field: null };
            build(); ui.go.hidden = false; raise(); put(ui.go, near);
        }

        // ---- The box ----
        function open(what) {
            hideButton(); stop?.abort('closed');
            now = { ...what, lang: prefs[what.kind], state: 'wait', word: '', whole: '', error: '', undo: false };
            if (now.text.length > T.MOST) { now.state = 'error'; now.error = Tx('That is too much at once. Mark a smaller part.'); }
            else if (!now.lang) { now.lang = T.guess(now.kind, { tags: navigator.languages, target: settings().target_language, internal: settings().internal_language }); now.state = 'first'; }
            build(); ui.box.hidden = false; raise(); draw();
            if (now.state === 'wait') run();
            return true;
        }
        function close() {
            if (!now) return false;
            ticket++; stop?.abort('closed'); stop = null; now = null;
            if (ui) { ui.box.hidden = true; ui.box.replaceChildren(); lower(); }
            return true;
        }
        async function run() {
            const mine = ++ticket, it = now, c = stop = new AbortController(), late = setTimeout(() => c.abort('time'), WAIT);
            Object.assign(it, { state: 'wait', word: '', whole: '', error: '' }); draw();
            try {
                const word = await ask(it.text, it.lang, c.signal);
                if (mine !== ticket) return;
                Object.assign(it, { state: 'done', word }); draw();
                if (it.sentence) { const whole = await ask(it.sentence, it.lang, c.signal).catch(() => ''); if (mine === ticket && whole) { it.whole = whole; draw(); } }
            } catch (e) { if (mine === ticket && !e.gone) { Object.assign(it, { state: 'error', error: e.message }); draw(); } } finally { clearTimeout(late); }
        }
        const button = (text, run_, cls = 'btn') => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = GUIDE; b.addEventListener('click', run_); return b; };
        function draw() {
            if (!now || !ui) return;
            const it = now, id = T.serviceOf(settings()), head = el('div', 'head'), select = el('select'), text = el('div', 'text'), foot = el('div', 'foot'), x = button('×', close, 'x'), had = ui.root.activeElement?.tagName === 'SELECT';
            const option = c => { const o = el('option', '', T.langName(c)); o.value = c; o.selected = c === it.lang; return o; }, rest = T.CODES.filter(c => !prefs.recent.includes(c)).sort((a, b) => T.langName(a).localeCompare(T.langName(b)));
            if (prefs.recent.length) { const g = el('optgroup'); g.label = Tx('Used last'); g.append(...prefs.recent.map(option)); select.append(g); const all = el('optgroup'); all.label = Tx('All'); all.append(...rest.map(option)); select.append(all); } else select.append(...rest.map(option));
            select.dataset.guide = GUIDE; select.setAttribute('aria-label', Tx('Translate into')); select.title = Tx('Translate into');
            select.addEventListener('change', () => { it.lang = select.value; if (it.state === 'first') return; prefs = T.chose(prefs, it.kind, it.lang); save(); run(); });
            x.title = Tx('Close (Esc)'); x.setAttribute('aria-label', Tx('Close'));
            head.append(select, el('span', 'by', T.serviceName(id)), x);
            text.setAttribute('aria-live', 'polite');
            if (it.state === 'first') {
                text.append(el('div', '', it.kind === 'write' ? Tx('Into which language do you write?') : Tx('Into which language do you want to read?')), el('div', 'note', Tx('The words you marked are sent to {name}.', { name: T.serviceName(id) })));
                foot.append(button(Tx('Translate'), () => { prefs = T.chose(prefs, it.kind, it.lang); save(); run(); }, 'btn main'));
            } else if (it.state === 'wait') text.append(el('div', 'wait', Tx('Translating…')));
            else if (it.state === 'error') { text.append(el('div', '', it.error)); if (it.text.length <= T.MOST) foot.append(button(Tx('Try again'), run)); }
            else {
                text.classList.toggle('short', T.isShort(it.text));
                text.append(el('div', 'word', it.word));
                if (it.word.trim().toLowerCase() === it.text.trim().toLowerCase()) text.append(el('div', 'note', Tx('The same in {language}.', { language: T.langName(it.lang) })));
                if (it.whole) { const s = el('div', 'in'); s.append(el('small', '', Tx('In its sentence')), el('div', '', it.whole)); text.append(s); }
                if (it.undo) foot.append(button(Tx('Undo'), undo, 'btn main')); else if (it.field) foot.append(button(Tx('Replace'), replace, 'btn main'));
                const copy = button(Tx('Copy'), () => navigator.clipboard?.writeText(it.word).then(() => { copy.textContent = Tx('Copied'); }, () => { copy.textContent = Tx('Not copied'); })); foot.append(copy);
                if (it.said) text.append(el('div', 'note', it.said));
            }
            ui.box.replaceChildren(head, text, ...(foot.childNodes.length ? [foot] : []));
            put(ui.box, it.at); if (had) select.focus();
        }

        // ---- In a text field: typed there like by hand, so Ctrl+Z and SillyTavern know about it ----
        function replace() {
            const it = now, f = it?.field; if (!f) return;
            const { before, after } = T.trimmed(f.text), full = before + it.word + after;
            const fail = said => { it.said = said; draw(); };
            if (!f.el.isConnected) { fail(Tx('This text field is gone.')); return; }
            f.el.focus({ preventScroll: true });
            if (!f.rich) { if (f.el.value.slice(f.from, f.to) !== f.text) { fail(Tx('The text has changed since. Mark it again.')); return; } f.el.setSelectionRange(f.from, f.to); }
            if (!document.execCommand('insertText', false, full)) { fail(Tx("It can't be replaced here. Copy it instead.")); return; }
            it.undo = true; it.said = ''; draw();
        }
        function undo() { const it = now; if (!it?.field?.el.isConnected) return; it.field.el.focus({ preventScroll: true });
            // (the prompt editor has a history of its own and listens to the key)
            if (it.field.rich) it.field.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, ctrlKey: true, bubbles: true, cancelable: true, composed: true })); else document.execCommand('undo'); it.undo = false; draw(); }
        // The right mouse button: where it is, and what is marked there. (The menu is the app's: it says when "Translate" was chosen.)
        function onMenu(e) {
            const t = e.composedPath()[0], at = { left: e.clientX, right: e.clientX, top: e.clientY - 6, bottom: e.clientY + 6 };
            field = { at, field: null, sentence: '' };
            if (t?.matches?.('textarea, input') && t.selectionStart != null) { field.kind = 'write'; field.plain = t; } else if (t?.nodeType === 1 && t.closest('[contenteditable="true"], .cm-content')) {
                field.kind = 'write'; field.field = { el: t.closest('.cm-content, [contenteditable="true"]'), rich: true, text: '' };
            } else {
                const s = getSelection();
                field.kind = 'read'; if (s?.rangeCount && !s.isCollapsed && T.isShort(String(s))) field.sentence = sentenceOf(s.getRangeAt(0));
            }
        }
        // text: what the app saw as marked (it also sees into our own windows)
        function fromMenu(text) {
            const s = String(text || '');
            if (!on || !s.trim() || !field) return false;
            const f = field, t = f.plain; if (f.field?.rich) f.field.text = s;
            // (what is marked in a text field is looked at now: a right click on a misspelled word marks it a moment later)
            if (t?.isConnected) {
                const [from, to] = [t.selectionStart, t.selectionEnd], text = t.value.slice(from, to);
                if (text.trim() === s.trim()) { f.field = t.readOnly || t.disabled ? null : { el: t, from, to, text }; f.sentence = T.isShort(text) ? T.sentenceAt(t.value, from, to) : ''; }
            }
            return open({ text: s.trim(), sentence: f.sentence, at: f.at, kind: f.kind, field: f.field });
        }

        return {
            enable() {
                if (on) return;
                on = true;
                try { prefs = T.cleanPrefs(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { prefs = T.cleanPrefs(null); }
                const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); }, quiet = { capture: true, passive: true };
                const ours = e => !!ui && e.composedPath().includes(ui.host);
                listen(document, 'pointerdown', e => { touch = e.pointerType === 'touch'; if (ours(e)) return; hideButton(); close(); }, quiet);
                // (a moment later: the marks of a click on marked words go after this event)
                listen(document, 'pointerup', e => { if (e.button !== 0 || touch || ours(e)) return; clearTimeout(soon); soon = setTimeout(look, 10, { clientX: e.clientX, clientY: e.clientY }); }, quiet);
                listen(document, 'selectionchange', () => { if (marked && getSelection()?.isCollapsed) hideButton(); else if (touch && !now) { clearTimeout(soon); soon = setTimeout(look, 450); } }, quiet);
                listen(document, 'scroll', e => { if (marked && !e.composedPath().includes(ui?.host)) hideButton(); }, quiet);
                listen(window, 'resize', () => { hideButton(); if (now) put(ui.box, now.at); }, quiet);
                listen(window, 'keydown', e => { if (marked && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) && !((e.ctrlKey || e.metaKey) && /^c$/i.test(e.key))) hideButton(); }, quiet);
                listen(window, 'contextmenu', onMenu, quiet);
                kit.esc?.register('translate', 99, close);
            },
            disable() {
                if (!on) return;
                on = false; hideButton(); close(); clearTimeout(soon);
                for (const off of offs.splice(0)) off();
                kit.esc?.unregister('translate'); ui?.host.remove(); ui = null; field = null; known.clear();
            },
            fromMenu, close,
            prefs: () => ({ ...prefs }), setButton(v) { prefs.button = !!v; save(); if (!v) hideButton(); },
            // (the page "SillyTavern+": as on the first day)
            reset() { prefs = T.cleanPrefs(null); try { localStorage.removeItem(KEY); } catch { /* storage off */ } hideButton(); },
            state: () => ({ on, button: !!marked, box: now ? { state: now.state, word: now.word, whole: now.whole, error: now.error, lang: now.lang, kind: now.kind, text: now.text, sentence: now.sentence } : null }),
        };
    };
})();
