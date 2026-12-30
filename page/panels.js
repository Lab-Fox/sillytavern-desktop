// page/panels.js — SillyTavern's panels, quiet (Batch 26): the usual settings first, "All settings" at the end, headings that fold,
// long explanations behind a small ⓘ. What somebody touches stays there for good, and a pin in "All settings" puts any setting in
// or takes it out (Batch 28). Goes into the page with page/plus.js, which calls kit.panels(api). The rules and the lists
// are in shared/usual.js, SillyTavern's own values in shared/stdefaults.js. SillyTavern's controls stay where they are: they only
// get a class, and everything goes when this part is off.
(() => {
    const kit = window.__stDesktopPageKit, U = window.__stDesktopUsual;
    if (!kit || kit.panels || !U) return;

    const HIDE = 'stdesk-more-hide', FOLDED = 'stdesk-folded', HEAD = 'stdesk-fold', INFO = 'stdesk-info', BODY = 'stdesk-quiet', ALL = 'stdesk-all';
    const ALL_KEY = 'stdesk-panels-all', FOLD_KEY = 'stdesk-panels-folded', MINE_KEY = 'stdesk-panels-mine';
    const CONTROL = 'input:not([type=hidden]):not([type=file]), select, textarea, button, .menu_button', HEADING = 'h1, h2, h3, h4, h5, h6, .standoutHeader, .range-block-title', HINT = '.toggle-description, .neutral_warning';
    const OURS = '[data-stdesk-part]', SUB = 'stdesk-sub'; // (page/plus.css makes it pale while its switch is off)
    // Settings that only count while a switch is on: they stand under it. [the switch, a control of theirs, their box]
    const SUBS = [['openai_function_calling', 'tool_call_recurse_limit', '#tool_call_recurse_limit_block'], ['openai_media_inlining', 'openai_inline_image_quality', '.marginTop10'], ['openai_request_images', 'request_image_resolution', '#request_images_settings']];
    const read = key => { try { const l = JSON.parse(localStorage.getItem(key)); return new Set(Array.isArray(l) ? l : []); } catch { return new Set(); } }, keep = (key, set) => { try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* it counts until the page is loaded again */ } };

    kit.panels = () => {
        let on = false, all = read(ALL_KEY), folded = read(FOLD_KEY), mine = read(MINE_KEY), timer = 0; // mine: '+id' put in or touched, '-id' taken out
        const foot = new Map(), waiting = new Set(), stale = new Set(), steady = new Set(), offs = []; // steady: open panels whose usual settings are in sight: nothing goes from them; stale: closed panels, worked out when they open
        const panelOf = sel => document.querySelector(sel), selOf = el => Object.keys(U.PANELS).find(s => el?.closest?.(s)) || '';

        // ---- Which controls stand there ----
        const mineOf = id => (!id ? undefined : mine.has(`+${id}`) ? true : mine.has(`-${id}`) ? false : undefined);
        function setMine(id, yes) { mine.delete(`+${id}`); mine.delete(`-${id}`); mine.add(`${yes ? '+' : '-'}${id}`); keep(MINE_KEY, mine); }
        // (a slider and its number are one setting: it is the slider's)
        const idOf = e => { const id = e?.id || ''; if (!/_counter(_|$)/.test(id)) return id; const s = id.replace(/_counter/, ''); return document.getElementById(s) ? s : id; };
        const standard = (e, sel) => { const p = U.PANELS[sel]; return p.usual ? e.matches(list(p.usual)) : !e.matches(list(p.more)); };
        const valueOf = e => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.multiple ? [...e.selectedOptions].map(o => o.value).join() : e.value);
        const list = l => (l || []).join(', ') || ':not(*)';
        // What the chosen templates of Formatting say: their texts are changed when they are not that.
        function templates() {
            const ctx = window.SillyTavern?.getContext?.(), of = {};
            for (const k of ['context', 'instruct', 'reasoning']) { try { const m = ctx.getPresetManager(k), n = m.getSelectedPresetName(); of[k] = m.getAllPresets().includes(n) ? m.getCompletionPresetByName(n) : null; } catch { of[k] = null; } }
            return id => { const [, k, field] = /^(context|instruct|reasoning)_(.+)$/.exec(id || '') || []; return k ? of[k]?.[field] : undefined; };
        }
        function tree(panel, sel, still) {
            const p = U.PANELS[sel], mode = p.usual ? 'usual' : 'more', usual = list(p.usual), more = list(p.more), kept = p.keep || ':not(*)', stay = p.stay || ':not(*)', states = new Map(), own = p.templates ? templates() : () => undefined, lists = p.keep ? panel.querySelector(p.keep) : null; // (what is kept as a whole isn't looked through: 160 prompts have 800 buttons)
            for (const e of panel.querySelectorAll(CONTROL)) {
                if (lists?.contains(e) || e.closest(OURS) || e.parentElement?.closest('.menu_button, button, .select2')) continue;
                states.set(e, U.stateOf({ id: e.id, value: e.matches('input, select, textarea') ? valueOf(e) : undefined, mode, usual: e.matches(usual), more: e.matches(more), keep: !!e.closest(kept), list: e.matches('select'), own: own(e.id), mine: mineOf(idOf(e)) }, U.ST_DEFAULTS));
                // What is in sight stays until the panel is opened anew, also when another preset sets it back
                if (still && states.get(e) === 'hide' && mineOf(idOf(e)) !== false && !e.closest(`.${HIDE}`)) states.set(e, 'show');
            }
            // What belongs to the other kind of connection isn't there at all (page/layout.css): no heading stays for it.
            if (document.body.classList.contains('stdesk-mode-chat')) for (const e of states.keys()) if (e.closest('[data-cc-null]')) states.set(e, 'hide');
            // One choice of several buttons, and a slider with its number, stand together
            const groups = new Map();
            for (const e of states.keys()) { const k = e.type === 'radio' && e.name ? `r ${e.name}` : e.id && /_counter(_|$)/.test(e.id) ? `s ${e.id.replace(/_counter/, '')}` : e.type === 'range' && e.id ? `s ${e.id}` : ''; if (k) groups.set(k, [...(groups.get(k) || []), e]); }
            for (const g of groups.values()) if (g.some(e => states.get(e) === 'show') && !g.some(e => mineOf(idOf(e)) === false)) for (const e of g) states.set(e, 'show');
            // (nor does a setting stand there without the switch it belongs to)
            for (const [sw, sub] of SUBS) { const e = document.getElementById(sw); if (states.get(document.getElementById(sub)) === 'show' && states.get(e) === 'hide' && mineOf(sw) !== false) states.set(e, 'show'); }
            const words = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()), kind = e => (e.matches(HEADING) ? 'head' : e.matches(HINT) ? 'hint' : '');
            const node = e => {
                if (states.has(e)) return { ref: e, state: states.get(e) };
                if (e === lists || e.matches(stay)) return { ref: e, state: 'show' };
                if (e.matches('.select2')) { const s = e.previousElementSibling; return { ref: e, state: states.get(s) || '' }; }
                const kids = [...e.children].filter(x => !x.matches(`script, style, template, option, datalist, ${OURS}, .${INFO}`)).map(node);
                const names = e.matches('label[for]') ? e : e.children.length === 1 ? e.querySelector(':scope > label[for]') : null, whose = names?.htmlFor && document.getElementById(names.htmlFor);
                return { ref: e, kids, own: (whose && !e.contains(whose) && states.get(whose)) || undefined, text: words(e) || kids.some(k => k.text), kind: kind(e) };
            };
            return { root: node(panel), some: [...states.values()].includes('hide') };
        }

        // ---- Drawing ----
        const mark = (panel, cls, set) => { for (const e of panel.querySelectorAll(`.${cls}`)) if (!set.has(e)) e.classList.remove(cls); for (const e of set) e.classList.add(cls); };
        // (a panel that can't be read stays as SillyTavern has it; the others go on)
        function apply(sel) { stale.delete(sel); try { draw(sel); } catch (e) { console.warn('[SillyTavern+] panel', sel, e); mark(panelOf(sel), HIDE, new Set()); } }
        function draw(sel) {
            const panel = panelOf(sel);
            if (!on || !panel) return;
            const open = all.has(sel), { root, some } = tree(panel, sel, !open && steady.has(sel));
            mark(panel, HIDE, new Set(open || !some ? [] : U.hidden(root))); panel.classList.toggle(ALL, open);
            if (!open && panel.classList.contains('openDrawer')) steady.add(sel); else steady.delete(sel);
            footer(panel, sel, some, open);
            if (U.PANELS[sel].folds) folds(panel, sel);
            infos(panel); if (sel === '#left-nav-panel') subs();
            if (sel === '#left-nav-panel') kit.fit?.drawn(); // (it counts what is in sight)
        }
        function footer(panel, sel, some, open) {
            let f = foot.get(sel);
            if (!some) { f?.host.remove(); foot.delete(sel); return; }
            if (!f?.host.isConnected) {
                const host = document.createElement('div'), root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), css = document.createElement('style'), b = document.createElement('button');
                host.setAttribute('data-stdesk-part', 'panel-more'); b.type = 'button'; b.dataset.guide = 'ui-plus-basic-more';
                css.textContent = ':host { display: block; width: 100%; margin: 14px 0 8px; } button { display: block; margin: 0 auto; height: 34px; padding: 0 18px; border: 0; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 9%, transparent); color: var(--SmartThemeBodyColor, #e8ebf0); font: inherit; cursor: pointer; } button:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 16%, transparent); }';
                b.addEventListener('click', () => { set(sel, !all.has(sel)); });
                root.append(css, b); (panel.querySelector(':scope > .scrollableInner') || panel).append(host);
                foot.set(sel, f = { host, b });
            }
            f.b.textContent = open ? Tx('Usual settings') : Tx('All settings'); f.b.setAttribute('aria-expanded', String(open));
        }
        function set(sel, open) { if (open) all.add(sel); else all.delete(sel); keep(ALL_KEY, all); hidePin(); apply(sel); if (!open) foot.get(sel)?.host.scrollIntoView({ block: 'nearest' }); }

        function subs() {
            for (const [, sub, box] of SUBS) document.getElementById(sub)?.closest(box)?.classList.add(SUB);
        }

        // ---- Headings fold: what follows them up to the next one ----
        const under = h => {
            const out = [];
            for (let e = h.nextElementSibling; e && !e.matches('h4, .standoutHeader') && !e.querySelector?.(':scope > h4, :scope > .standoutHeader') && !e.matches(OURS); e = e.nextElementSibling) out.push(e);
            // (a heading in a box of its own stands for what follows that box)
            const box = h.parentElement, next = box?.nextElementSibling; if (!h.previousElementSibling && next && !box.previousElementSibling && !box.matches('.drawer-content') && ![...box.parentElement.children].some(e => e !== box && e.querySelector('h4'))) for (let e = next; e; e = e.nextElementSibling) out.push(e);
            return out;
        };
        const heads = panel => [...panel.querySelectorAll('h4')].filter(h => !h.closest('.inline-drawer, details') && h.textContent.trim() && under(h).length), nameOf = (h, sel) => `${sel} ${h.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}`;
        function folds(panel, sel) {
            const hide = new Set(), hs = heads(panel);
            for (const h of panel.querySelectorAll(`.${HEAD}`)) if (!hs.includes(h)) unfold(h);
            for (const h of hs) {
                const shut = folded.has(nameOf(h, sel));
                if (!h.classList.contains(HEAD)) { h.classList.add(HEAD); h.tabIndex = 0; h.setAttribute('role', 'button'); h.dataset.guide = 'ui-plus-panel-fold'; }
                h.setAttribute('aria-expanded', String(!shut));
                if (shut) for (const e of under(h)) hide.add(e);
            }
            mark(panel, FOLDED, hide);
        }
        function unfold(h) { h.classList.remove(HEAD); delete h.dataset.guide; for (const a of ['tabindex', 'role', 'aria-expanded']) h.removeAttribute(a); }
        function onFold(e) {
            const h = e.target.closest?.(`.${HEAD}`), sel = h && selOf(h);
            if (!sel || (e.type === 'keydown' ? e.target !== h || (e.key !== 'Enter' && e.key !== ' ') : e.target.closest('input, select, label, a, .menu_button, .notes-link') && e.target.closest('input, select, label, a, .menu_button, .notes-link') !== h)) return;
            e.preventDefault(); const n = nameOf(h, sel); if (!folded.delete(n)) folded.add(n); keep(FOLD_KEY, folded); folds(panelOf(sel), sel);
        }

        // ---- Long explanations: SillyTavern's words behind a small ⓘ ----
        function infos(panel) {
            for (const d of panel.querySelectorAll('.range-block > .toggle-description, .oneline-dropdown > .toggle-description, .range-block-title + .toggle-description')) {
                if (d.dataset.stdeskInfo || d.closest(OURS) || d.querySelector('input, select, button')) continue;
                const box = d.parentElement; if (box.querySelector(`.${INFO}`)) { d.dataset.stdeskInfo = '1'; continue; }
                const name = box.querySelector(':scope > .checkbox_label > span, :scope > .range-block-title, :scope > label, :scope > .checkbox_label');
                if (!name) continue;
                const i = document.createElement('i'); i.className = `fa-solid fa-circle-info ${INFO}`; i.dataset.guide = 'ui-plus-panel-info'; i.tabIndex = 0; i.setAttribute('role', 'button'); i.setAttribute('aria-expanded', 'false');
                // (it stands in the label of a switch: a click is for the words, which unfold below, with their links)
                const unroll = e => { if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.stopPropagation(); const now = i.getAttribute('aria-expanded') !== 'true'; i.setAttribute('aria-expanded', String(now)); for (const x of box.querySelectorAll(':scope > [data-stdesk-info]')) x.dataset.stdeskInfo = now ? 'open' : '1'; };
                i.addEventListener('click', unroll); i.addEventListener('keydown', unroll);
                const say = () => { i.title = [...box.querySelectorAll(':scope > [data-stdesk-info]')].filter(x => x.style.display !== 'none').map(x => x.textContent.trim().replace(/\s+/g, ' ')).join('\n'); }; // (those SillyTavern shows for this service)
                i.addEventListener('pointerenter', say); const own = name.querySelector(':scope > .right_menu_button') && name.querySelector(':scope > span'); if (own) own.after(i); else name.append(i); // (the restore arrow stays at the end)
                d.dataset.stdeskInfo = '1'; say();
            }
        }

        // ---- The pin: one for all, at the setting under the mouse while "All settings" are shown ----
        const ICON = 'i, .fa-solid, .fa-regular, .fa-brands, .right_menu_button', PIN_W = 24, PIN_H = 22;
        let pin = null, pinned = null, way = 0, wayTimer = 0; // pinned: the control it stands at; way: how far the mouse was from the pin
        const settingAt = t => {
            const sel = selOf(t), panel = sel && panelOf(sel);
            if (!panel || !all.has(sel) || t.closest(OURS)) return null;
            const box = t.closest('label, .checkbox_label, .range-block, .oneline-dropdown') || t, forId = t.closest('label[for]')?.htmlFor;
            const e = t.matches('input, select, textarea') ? t : (forId && document.getElementById(forId)) || box.querySelector?.('input:not([type=hidden]):not([type=file]), select, textarea');
            const id = idOf(e);
            if (!id || !panel.contains(e) || !Object.hasOwn(U.ST_DEFAULTS, id) || e.closest(U.PANELS[sel].keep || ':not(*)')) return null;
            // (where the words are: a slider's own row, not the block with several)
            const words = document.querySelector(`label[for="${CSS.escape(id)}"]`) || e.closest('label, .range-block') || e;
            return { sel, panel, id, e, at: words.offsetParent ? words : e };
        };
        // The first line of a setting's words, up to the first wide gap
        function lineOf(el) {
            const rects = [], w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), g = document.createRange();
            for (let n = w.nextNode(); n; n = w.nextNode()) {
                if (n.nodeType === 3) { if (!n.data.trim() || n.parentElement.closest('option, textarea, style, script')) continue; g.selectNodeContents(n); rects.push(...g.getClientRects()); } else if (n.matches(`${CONTROL}, ${ICON}`)) rects.push(n.getBoundingClientRect());
            }
            const l = rects.filter(r => r.width && r.height); if (!l.length) return el.getBoundingClientRect();
            const top = Math.min(...l.map(r => r.top)), row = l.filter(r => r.top < top + 16).sort((x, y) => x.left - y.left); let right = row[0].right; for (const r of row) { if (r.left - right > 24) break; right = Math.max(right, r.right); }
            return { left: row[0].left, right, mid: (row[0].top + row[0].bottom) / 2 };
        }
        // Is there nothing at this place: no control, no icon, no words?
        function isFree(panel, x, y) {
            const g = document.createRange(), seen = new Set();
            for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) {
                const hit = document.elementFromPoint(x - 1 + i * (PIN_W + 2) / 3, y + j * PIN_H / 3); if (!hit || !panel.contains(hit)) return false; if (seen.has(hit)) continue; seen.add(hit);
                const thing = hit.closest(`${CONTROL}, ${ICON}, ${OURS}, .select2, a, img`); if (thing && panel.contains(thing)) return false;
                for (const n of hit.childNodes) if (n.nodeType === 3 && n.data.trim()) { g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.left < x + PIN_W + 1 && r.right > x - 1 && r.top < y + PIN_H - 1 && r.bottom > y + 1) return false; }
            }
            return true;
        }
        // Behind the words when there is room, else in front of them, else the nearest free place in the lines around, else beside the panel
        function placeOf({ at, panel }) {
            const l = lineOf(at), p = panel.getBoundingClientRect(), mid = l.mid ?? l.top + Math.min(l.bottom - l.top, 26) / 2, y0 = Math.round(mid - PIN_H / 2), first = Math.max(p.left + 3, Math.min(l.right + 6, p.right - PIN_W - 12)), last = p.right - PIN_W - 12; // (its edge is for the mouse that makes the panel wider)
            for (const dy of [0, -20, 20, -28, 28]) {
                for (let x = first; x <= last; x += 6) if (isFree(panel, x, y0 + dy)) return [x, y0 + dy];
                for (let x = dy ? first : Math.min(first, l.left - PIN_W - 5); x >= p.left + 3; x -= 6) if (isFree(panel, x, y0 + dy)) return [x, y0 + dy];
            }
            return p.right + 12 + PIN_W < innerWidth ? [p.right + 10, y0] : p.left - 12 - PIN_W > 0 ? [p.left - 10 - PIN_W, y0] : [last, y0];
        }
        const isIn = s => { const m = mineOf(s.id); return m ?? (standard(document.getElementById(s.id), s.sel) || U.stateOf({ id: s.id, value: valueOf(document.getElementById(s.id)), mode: U.PANELS[s.sel].usual ? 'usual' : 'more', more: true, list: s.e.matches('select') }, U.ST_DEFAULTS) === 'show'); };
        function hidePin() { if (pin) pin.b.hidden = true; pinned = null; way = 0; clearTimeout(wayTimer); }
        // On its way to the pin the mouse can cross other settings: the pin waits for it
        function onItsWay(e, s) {
            clearTimeout(wayTimer); const r = pin.b.getBoundingClientRect(), far = Math.hypot(e.clientX - r.left - PIN_W / 2, e.clientY - r.top - PIN_H / 2), nearer = way && far < way; way = far;
            if (nearer) wayTimer = setTimeout(() => { if (pinned && s.e.isConnected) { pinned = s; way = 0; drawPin(true); } }, 220);
            return nearer;
        }
        function drawPin(anew) {
            const yes = isIn(pinned);
            pin.b.setAttribute('aria-pressed', String(yes)); pin.b.title = yes ? Tx('One of the usual settings. Click: only in All settings') : Tx('Show it with the usual settings'); pin.b.setAttribute('aria-label', pin.b.title);
            if (!anew) return;
            pin.b.hidden = true; const [x, y] = placeOf(pinned); pin.b.style.left = `${Math.round(x)}px`; pin.b.style.top = `${Math.round(y)}px`; pin.b.hidden = false;
        }
        function onOver(e) {
            if (!all.size && !pinned) return;
            if (pin && e.composedPath().includes(pin.host)) return;
            const s = e.target.closest ? settingAt(e.target) : null;
            if (!s) { if (pinned && !pinned.panel.contains(e.target)) hidePin(); return; } // (on the way to the pin it stays)
            if (s.id === pinned?.id) { clearTimeout(wayTimer); if (pin) { const r = pin.b.getBoundingClientRect(); way = Math.hypot(e.clientX - r.left - PIN_W / 2, e.clientY - r.top - PIN_H / 2); } return; }
            if (pinned && pin && onItsWay(e, s)) return;
            if (!pin) {
                const host = document.createElement('div'), root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), css = document.createElement('style'), b = document.createElement('button');
                host.setAttribute('data-stdesk-part', 'panel-pin'); b.type = 'button'; b.dataset.guide = 'ui-plus-panel-pin'; b.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M5 1.5h6l-.8 5 2.3 2.3v1.2H8.7L8 15l-.7-5H3.5V8.8l2.3-2.3z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
                css.textContent = ':host { position: fixed; z-index: 3010; inset: 0 auto auto 0; width: 0; height: 0; } button { position: fixed; display: grid; place-items: center; width: 24px; height: 22px; padding: 0; border: 0; border-radius: 7px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, var(--SmartThemeBlurTintColor, #1f232c)); color: var(--SmartThemeBodyColor, #e8ebf0); cursor: pointer; } button[hidden] { display: none; } svg { fill: none; opacity: 0.75; } button:hover svg { opacity: 1; } button[aria-pressed="true"] { color: var(--SmartThemeQuoteColor, #e18a24); } button[aria-pressed="true"] svg { fill: currentColor; opacity: 1; }';
                b.addEventListener('click', () => { if (!pinned) return; setMine(pinned.id, !isIn(pinned)); drawPin(); });
                // (SillyTavern closes a panel at a click beside it)
                for (const t of ['pointerdown', 'mousedown', 'touchstart', 'click']) host.addEventListener(t, e => e.stopPropagation(), { passive: true });
                root.append(css, b); document.body.append(host); pin = { host, b };
            }
            pinned = s; way = 0; drawPin(true);
        }

        // ---- When ----
        // What somebody touched is theirs from then on; what they took out with the pin stays out.
        function touched(e) {
            const sel = selOf(e), id = idOf(e);
            if (!sel || !id || !e.matches('input, select, textarea') || mineOf(id) !== undefined || !Object.hasOwn(U.ST_DEFAULTS, id) || standard(document.getElementById(id), sel) || e.closest(U.PANELS[sel].keep || ':not(*)')) return;
            setMine(id, true);
        }
        const look = s => { if (panelOf(s)?.classList.contains('openDrawer')) apply(s); else stale.add(s); };
        function soon(sel) { if (!on) return; for (const s of sel ? [sel] : Object.keys(U.PANELS)) waiting.add(s); clearTimeout(timer); timer = setTimeout(() => { const l = [...waiting]; waiting.clear(); for (const s of l) look(s); }, 120); }
        return {
            HIDE,
            enable() {
                if (on) { soon(); return; }
                on = true; document.body.classList.add(BODY);
                const add = (t, fn) => { document.addEventListener(t, fn, true); offs.push(() => document.removeEventListener(t, fn, true)); };
                add('change', e => { const s = selOf(e.target); if (!s) return; touched(e.target); soon(s); });
                add('pointerover', onOver); add('pointermove', e => { if (all.size && (!pinned || !pin?.b.hidden)) onOver(e); }); // (the page can change under a mouse that stays)
                add('scroll', () => { if (pinned) hidePin(); });
                add('click', onFold); add('keydown', onFold);
                add('input', e => { if (e.target.id === 'settingsSearch' && e.target.value.trim() && !all.has('#user-settings-block')) set('#user-settings-block', true); });
                add('click', e => { const s = e.target.closest?.('.inline-drawer-toggle') && selOf(e.target); if (s) soon(s); }); // (a panel that opens: below)
                // (the callback comes before the next picture: nobody sees them all first)
                const opened = new MutationObserver(l => { for (const s of new Set(l.map(m => selOf(m.target)))) { if (!panelOf(s)?.classList.contains('openDrawer')) { steady.delete(s); stale.add(s); if (pinned?.sel === s) hidePin(); } else if (stale.has(s)) look(s); } });
                offs.push(() => opened.disconnect());
                // A persona's whole text stands in its row, for one line of it: with long ones that is most of the time the panel takes to open.
                const short = () => { for (const d of document.querySelectorAll('#user_avatar_block .ch_description')) if (d.textContent.length > 400) d.textContent = `${d.textContent.slice(0, 300)}…`; };
                const block = document.querySelector('#user_avatar_block'), rows = new MutationObserver(short);
                if (block) { rows.observe(block, { childList: true, subtree: true }); short(); offs.push(() => rows.disconnect()); }
                for (const s of Object.keys(U.PANELS)) { const p = panelOf(s); if (p) opened.observe(p, { attributes: true, attributeFilter: ['class'] }); look(s); }
            },
            soon,
            // A setting somebody looks for: its panel shows all, its heading unfolds.
            show(el) {
                const sel = selOf(el), panel = sel && panelOf(sel);
                if (!on || !panel) return;
                if (stale.has(sel)) apply(sel);
                if (el.closest(`.${HIDE}`)) set(sel, true);
                if (el.closest(`.${FOLDED}`)) { for (const h of heads(panel)) if (under(h).some(e => e.contains(el))) folded.delete(nameOf(h, sel)); keep(FOLD_KEY, folded); folds(panel, sel); }
            },
            // (the page "SillyTavern+": as on the first day)
            reset() { all.clear(); folded.clear(); mine.clear(); steady.clear(); hidePin(); keep(ALL_KEY, all); keep(FOLD_KEY, folded); keep(MINE_KEY, mine); soon(); },
            disable() {
                on = false; clearTimeout(timer); waiting.clear(); stale.clear(); steady.clear(); pin?.host.remove(); pin = pinned = null; document.body.classList.remove(BODY);
                for (const off of offs.splice(0)) off();
                for (const [, f] of foot) f.host.remove(); foot.clear();
                for (const c of [HIDE, FOLDED, ALL]) for (const e of document.querySelectorAll(`.${c}`)) e.classList.remove(c);
                for (const h of document.querySelectorAll(`.${HEAD}`)) unfold(h);
                for (const i of document.querySelectorAll(`.${INFO}`)) i.remove(); for (const b of document.querySelectorAll(`.${SUB}`)) b.classList.remove(SUB);
                for (const d of document.querySelectorAll('[data-stdesk-info]')) delete d.dataset.stdeskInfo;
            },
            state: () => ({ on, all: [...all], folded: [...folded], mine: [...mine] }),
        };
    };
})();
