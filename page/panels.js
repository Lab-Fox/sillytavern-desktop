// page/panels.js — SillyTavern's panels, quiet (Batch 26): the usual settings first, "All settings" at the end, headings that fold,
// long explanations behind a small ⓘ. Goes into the page with page/plus.js, which calls kit.panels(api). The rules and the lists
// are in shared/usual.js, SillyTavern's own values in shared/stdefaults.js. SillyTavern's controls stay where they are: they only
// get a class, and everything goes when this part is off.
(() => {
    const kit = window.__stDesktopPageKit, U = window.__stDesktopUsual;
    if (!kit || kit.panels || !U) return;

    const HIDE = 'stdesk-more-hide', FOLDED = 'stdesk-folded', HEAD = 'stdesk-fold', INFO = 'stdesk-info', BODY = 'stdesk-quiet', ALL = 'stdesk-all';
    const ALL_KEY = 'stdesk-panels-all', FOLD_KEY = 'stdesk-panels-folded';
    const CONTROL = 'input:not([type=hidden]):not([type=file]), select, textarea, button, .menu_button', HEADING = 'h1, h2, h3, h4, h5, h6, .standoutHeader, .range-block-title', HINT = '.toggle-description, .neutral_warning';
    const OURS = '[data-stdesk-part]';
    const read = key => { try { const l = JSON.parse(localStorage.getItem(key)); return new Set(Array.isArray(l) ? l : []); } catch { return new Set(); } }, keep = (key, set) => { try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* it counts until the page is loaded again */ } };

    kit.panels = () => {
        let on = false, all = read(ALL_KEY), folded = read(FOLD_KEY), timer = 0;
        const foot = new Map(), waiting = new Set(), stale = new Set(), offs = []; // stale: closed panels, worked out when they open
        const panelOf = sel => document.querySelector(sel), selOf = el => Object.keys(U.PANELS).find(s => el?.closest?.(s)) || '';

        // ---- Which controls stand there ----
        const valueOf = e => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.multiple ? [...e.selectedOptions].map(o => o.value).join() : e.value);
        const list = l => (l || []).join(', ') || ':not(*)';
        // What the chosen templates of Formatting say: their texts are changed when they are not that.
        function templates() {
            const ctx = window.SillyTavern?.getContext?.(), of = {};
            for (const k of ['context', 'instruct', 'reasoning']) { try { const m = ctx.getPresetManager(k), n = m.getSelectedPresetName(); of[k] = m.getAllPresets().includes(n) ? m.getCompletionPresetByName(n) : null; } catch { of[k] = null; } }
            return id => { const [, k, field] = /^(context|instruct|reasoning)_(.+)$/.exec(id || '') || []; return k ? of[k]?.[field] : undefined; };
        }
        function tree(panel, sel) {
            const p = U.PANELS[sel], mode = p.usual ? 'usual' : 'more', usual = list(p.usual), more = list(p.more), kept = p.keep || ':not(*)', stay = p.stay || ':not(*)', states = new Map(), own = p.templates ? templates() : () => undefined;
            for (const e of panel.querySelectorAll(CONTROL)) {
                if (e.closest(OURS) || e.parentElement?.closest('.menu_button, button, .select2')) continue;
                states.set(e, U.stateOf({ id: e.id, value: e.matches('input, select, textarea') ? valueOf(e) : undefined, mode, usual: e.matches(usual), more: e.matches(more), keep: !!e.closest(kept), list: e.matches('select'), own: own(e.id) }, U.ST_DEFAULTS));
            }
            // What belongs to the other kind of connection isn't there at all (page/layout.css): no heading stays for it.
            if (document.body.classList.contains('stdesk-mode-chat')) for (const e of states.keys()) if (e.closest('[data-cc-null]')) states.set(e, 'hide');
            // One choice of several buttons, and a slider with its number, stand together
            const groups = new Map();
            for (const e of states.keys()) { const k = e.type === 'radio' && e.name ? `r ${e.name}` : e.id && /_counter(_|$)/.test(e.id) ? `s ${e.id.replace(/_counter/, '')}` : e.type === 'range' && e.id ? `s ${e.id}` : ''; if (k) groups.set(k, [...(groups.get(k) || []), e]); }
            for (const g of groups.values()) if (g.some(e => states.get(e) === 'show')) for (const e of g) states.set(e, 'show');
            const words = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()), kind = e => (e.matches(HEADING) ? 'head' : e.matches(HINT) ? 'hint' : '');
            const node = e => {
                if (states.has(e)) return { ref: e, state: states.get(e) };
                if (e.matches(stay)) return { ref: e, state: 'show' };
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
            const { root, some } = tree(panel, sel), open = all.has(sel);
            mark(panel, HIDE, new Set(open || !some ? [] : U.hidden(root))); panel.classList.toggle(ALL, open);
            footer(panel, sel, some, open);
            if (U.PANELS[sel].folds) folds(panel, sel);
            infos(panel);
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
            f.b.textContent = open ? 'Usual settings' : 'All settings'; f.b.setAttribute('aria-expanded', String(open));
        }
        function set(sel, open) { if (open) all.add(sel); else all.delete(sel); keep(ALL_KEY, all); apply(sel); if (!open) foot.get(sel)?.host.scrollIntoView({ block: 'nearest' }); }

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
                i.addEventListener('pointerenter', say); name.append(i); d.dataset.stdeskInfo = '1'; say();
            }
        }

        // ---- When ----
        const look = s => { if (panelOf(s)?.classList.contains('openDrawer')) apply(s); else stale.add(s); };
        function soon(sel) { if (!on) return; for (const s of sel ? [sel] : Object.keys(U.PANELS)) waiting.add(s); clearTimeout(timer); timer = setTimeout(() => { const l = [...waiting]; waiting.clear(); for (const s of l) look(s); }, 120); }
        return {
            HIDE,
            enable() {
                if (on) { soon(); return; }
                on = true; document.body.classList.add(BODY);
                const add = (t, fn) => { document.addEventListener(t, fn, true); offs.push(() => document.removeEventListener(t, fn, true)); };
                add('change', e => { const s = selOf(e.target); if (s) soon(s); });
                add('click', onFold); add('keydown', onFold);
                add('input', e => { if (e.target.id === 'settingsSearch' && e.target.value.trim() && !all.has('#user-settings-block')) set('#user-settings-block', true); });
                add('click', e => { if (e.target.closest?.('.drawer-toggle, .inline-drawer-toggle')) soon(); });
                // (the callback comes before the next picture: nobody sees them all first)
                const opened = new MutationObserver(l => { for (const s of new Set(l.map(m => selOf(m.target)))) if (stale.has(s)) look(s); });
                offs.push(() => opened.disconnect());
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
            reset() { all.clear(); folded.clear(); keep(ALL_KEY, all); keep(FOLD_KEY, folded); soon(); },
            disable() {
                on = false; clearTimeout(timer); waiting.clear(); stale.clear(); document.body.classList.remove(BODY);
                for (const off of offs.splice(0)) off();
                for (const [, f] of foot) f.host.remove(); foot.clear();
                for (const c of [HIDE, FOLDED, ALL]) for (const e of document.querySelectorAll(`.${c}`)) e.classList.remove(c);
                for (const h of document.querySelectorAll(`.${HEAD}`)) unfold(h);
                for (const i of document.querySelectorAll(`.${INFO}`)) i.remove();
                for (const d of document.querySelectorAll('[data-stdesk-info]')) delete d.dataset.stdeskInfo;
            },
            state: () => ({ on, all: [...all], folded: [...folded] }),
        };
    };
})();
