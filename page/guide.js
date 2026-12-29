// page/guide.js - Ask mode (Batch 16). Click a control and the page explains
// it: what it does and when to change it, from guide/map.json. Own controls
// carry data-guide; anything not in the map gets its own tooltip and label,
// the heading and extension it stands under, and a docs link - never a made
// up explanation. While Ask is off nothing of this is on the page.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.guide) return;

    const PART = 'guide';
    const DOCS = 'https://docs.sillytavern.app/';
    const BLOCK_EVENTS = [
        'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick',
        'contextmenu', 'dragstart', 'drag', 'submit', 'selectstart',
    ];
    const CTRL_SEL = [
        'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea',
        '[role="button"]', '[role="link"]', '[role="checkbox"]', '[role="menuitem"]', '[role="tab"]',
        '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])',
        '.menu_button', '.drawer-icon', '.inline-drawer-toggle', '.swipe_left', '.swipe_right',
        '.mes_edit', '.mes_button', '.checkbox_label', 'label[for]', '.character_select',
    ].join(', ');
    const HEAD_SEL = 'h1,h2,h3,h4,h5,h6,legend,caption,summary,[role="heading"],.inline-drawer-header,.standoutHeader,.drawer-toggle';

    const SHADOW_CSS = `
        * { box-sizing: border-box; }
        .frame {
            position: fixed; z-index: 1; pointer-events: none; display: block;
            border: 2px solid #e18a24; border-radius: 6px;
            background: rgba(225, 138, 36, 0.10);
            box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45), 0 0 14px rgba(225, 138, 36, 0.28);
        }
        .frame[hidden] { display: none; }
        .shields { position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; pointer-events: none; z-index: 0; }
        .shield { position: fixed; pointer-events: auto; background: transparent; border: 0; margin: 0; padding: 0; }
        .shield[hidden] { display: none; }
        .note {
            position: fixed; top: 10px; left: 50%; transform: translateX(-50%);
            max-width: calc(100vw - 24px); padding: 7px 14px; border-radius: 999px;
            background: rgba(24, 27, 34, 0.96); color: #f2f4f8;
            border: 1px solid rgba(225, 138, 36, 0.85);
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
            font: 600 12.5px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
            white-space: nowrap; pointer-events: none; z-index: 2;
        }
        .bubble {
            position: fixed; z-index: 3; width: 360px; max-width: calc(100vw - 16px);
            padding: 13px 15px 12px; border-radius: 10px;
            background: #1f232c; color: #e8ebf0;
            border: 2px solid #e18a24;
            box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.55), 0 10px 28px rgba(0, 0, 0, 0.5);
            font: 400 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif;
            text-align: left; overflow-wrap: anywhere; pointer-events: auto;
        }
        .bubble[hidden] { display: none; }
        .bubble:focus { outline: none; }
        .bubble .title { font-size: 16px; font-weight: 700; color: #ffffff; margin: 0 0 5px; }
        .bubble .text { white-space: pre-line; margin: 0; color: #e6e9ef; }
        .bubble .links { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; }
        .bubble .link {
            display: inline-block; padding: 0; margin: 0; border: 0; background: none;
            color: #f0a04b; font: 600 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
            text-decoration: underline; text-underline-offset: 2px; cursor: pointer;
        }
        .bubble .link:hover, .bubble .link:focus-visible { color: #ffc078; }
        .bubble .link:focus-visible { outline: 1px solid #f0a04b; outline-offset: 2px; border-radius: 2px; }
        :host(.light) .note { background: rgba(248, 246, 242, 0.97); color: #1a1e26; border-color: #c97312; }
        :host(.light) .bubble { background: #f8f6f2; color: #1a1e26; border-color: #c97312; box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.16), 0 10px 28px rgba(0, 0, 0, 0.22); }
        :host(.light) .bubble .title { color: #11151c; }
        :host(.light) .bubble .text { color: #1e2430; }
        :host(.light) .bubble .link { color: #b46006; }
        :host(.light) .bubble .link:hover { color: #8a4703; }
    `;

    let running = false;
    let state = null;
    let mapCache = null;

    const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const attr = (el, n) => (el && el.getAttribute ? clean(el.getAttribute(n)) : '');

    function getMap() {
        if (mapCache) return mapCache;
        const m = window.__stDesktopGuideMap || {};
        const page = Array.isArray(m.page) ? m.page : [];
        const bar = Array.isArray(m.bar) ? m.bar : [];
        const byId = new Map();
        for (const e of bar) byId.set(e.id, e);
        for (const e of page) byId.set(e.id, e);
        const rules = [];
        for (const e of page) {
            for (const sel of e.sel || []) {
                const mId = /^#([\w-]+)$/.exec(sel);
                rules.push({ e, sel, id: mId ? mId[1] : null });
            }
        }
        mapCache = { page, bar, byId, rules };
        return mapCache;
    }

    // The control a <label> belongs to: clicking a label presses its control,
    // so Ask mode explains that control.
    function labelControl(el) {
        if (!el || el.nodeType !== 1 || el.tagName !== 'LABEL') return null;
        let c = null;
        try { c = el.control || null; } catch { c = null; }
        if (!c) {
            const f = el.getAttribute && el.getAttribute('for');
            if (f) {
                const root = el.getRootNode ? el.getRootNode() : document;
                try { c = root.getElementById ? root.getElementById(f) : document.getElementById(f); } catch { c = null; }
            }
        }
        if (!c) { try { c = el.querySelector('input, select, textarea, button'); } catch { c = null; } }
        return c && c !== el && c.nodeType === 1 ? c : null;
    }

    // The element itself first (data-guide, then map order), then its parents,
    // crossing open shadow roots. Exact match before ancestors.
    function resolveEl(target) {
        if (!target) return null;
        const map = getMap();
        const seen = new Set();
        const check = n => {
            if (!n || n.nodeType !== 1 || seen.has(n)) return null;
            seen.add(n);
            const gid = n.getAttribute && n.getAttribute('data-guide');
            if (gid) {
                const e = map.byId.get(gid);
                if (e) return { entry: e, el: n };
            }
            for (const r of map.rules) {
                if (r.id) {
                    if (n.id === r.id) return { entry: r.e, el: n };
                    continue;
                }
                try {
                    if (n.matches && n.matches(r.sel)) return { entry: r.e, el: n };
                } catch { /* bad selector in a map entry is skipped */ }
            }
            return null;
        };
        let node = target;
        while (node && node.nodeType !== 9) {
            const hit = check(node);
            if (hit) return hit;
            if (node.nodeType === 1 && node.tagName === 'LABEL') {
                const c = labelControl(node);
                if (c) {
                    const via = check(c);
                    if (via) return via;
                    let up = c.parentElement;
                    for (let d = 0; up && d < 4; d++, up = up.parentElement) {
                        if (up === node) break;
                        const h = check(up);
                        if (h) return h;
                    }
                }
            }
            node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
        }
        return null;
    }

    function labelOf(el) {
        if (!el || !el.getAttribute) return '';
        const aria = attr(el, 'aria-label');
        if (aria) return aria.slice(0, 120);
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
            const lbl = el.labels && el.labels[0] ? clean(el.labels[0].textContent) : '';
            const ph = attr(el, 'placeholder');
            const sel = tag === 'SELECT' && el.selectedOptions && el.selectedOptions[0] ? clean(el.selectedOptions[0].textContent) : '';
            const val = tag === 'INPUT' && el.type !== 'password' && el.type !== 'checkbox' && el.type !== 'radio' ? clean(el.value) : '';
            return (lbl || ph || sel || val || attr(el, 'name') || attr(el, 'id')).slice(0, 120);
        }
        let txt = clean(el.textContent);
        if (txt.length > 80) txt = txt.slice(0, 80) + '…';
        return (txt || attr(el, 'alt') || attr(el, 'id')).slice(0, 120);
    }

    function headingText(node) {
        if (!node || node.nodeType !== 1) return '';
        if ((node.matches && node.matches(HEAD_SEL)) || (node.matches && node.matches('.inline-drawer-toggle'))) {
            return clean(node.textContent).slice(0, 90);
        }
        const first = node.firstElementChild;
        if (first && clean(node.textContent).length <= clean(first.textContent).length + 40) {
            if (first.matches('.inline-drawer-toggle, .inline-drawer-header') || first.matches(HEAD_SEL)) {
                return clean(first.textContent).slice(0, 90);
            }
        }
        return '';
    }

    function headingOf(el) {
        let node = el;
        for (let d = 0; node && node !== document.body && d < 14; d++) {
            let prev = node.previousElementSibling;
            for (let i = 0; prev && i < 10; i++, prev = prev.previousElementSibling) {
                const t = headingText(prev);
                if (t) return t;
            }
            if (node.matches && node.matches(HEAD_SEL)) return clean(node.textContent).slice(0, 90);
            if (node.classList && node.classList.contains('inline-drawer')) {
                const h = node.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
                if (h) return clean(h.textContent).slice(0, 90);
            }
            const lb = attr(node, 'aria-labelledby');
            if (lb) {
                const ref = document.getElementById(lb.split(/\s+/)[0]);
                const t = clean(ref && ref.textContent);
                if (t) return t.slice(0, 90);
            }
            node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
        }
        return '';
    }

    function extensionOf(el) {
        let node = el;
        let container = null;
        for (let d = 0; node && node !== document.body && d < 16; d++) {
            if (node.nodeType === 1) {
                const de = attr(node, 'data-extension') || attr(node, 'data-extension-name');
                if (de) return de.slice(0, 80);
                const id = node.id || '';
                if (id === 'extensions_settings' || id === 'extensions_settings2' || id === 'extensions_settings_top') {
                    container = node;
                    break;
                }
                if (node.classList && (node.classList.contains('extension_settings') || node.classList.contains('extension-settings'))) {
                    container = node;
                    break;
                }
            }
            node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
        }
        if (!container) return '';
        let cur = el;
        while (cur && cur !== container) {
            if (cur.classList && cur.classList.contains('inline-drawer')) {
                const h = cur.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
                if (h) return clean(h.textContent).slice(0, 80);
            }
            cur = cur.parentElement || (cur.parentNode && cur.parentNode.host) || null;
        }
        return '';
    }

    function fallbackInfo(el) {
        const tooltip = attr(el, 'title') || attr(el, 'data-tooltip') || attr(el, 'aria-description');
        const label = labelOf(el);
        const heading = headingOf(el);
        const extension = extensionOf(el);
        return { tooltip: tooltip.slice(0, 160), label: label.slice(0, 120), heading, extension };
    }

    function infoFor(el) {
        const r = resolveEl(el);
        if (r) return { entry: r.entry, el: r.el, kind: 'map' };
        return { entry: null, el, kind: 'fallback', fallback: fallbackInfo(el) };
    }

    function frameInfo(iframe) {
        const fallback = fallbackInfo(iframe);
        const title = attr(iframe, 'title') || attr(iframe, 'aria-label') || clean(iframe.name) || fallback.label || Tx('Embedded frame');
        return {
            entry: null, el: iframe, kind: 'frame', fallback, name: title.slice(0, 100),
            text: Tx('An embedded frame inside SillyTavern. Its contents belong to the extension or page that loaded it, so it is explained here as a whole.'),
        };
    }

    function shortName(info) {
        if (info.entry) return info.entry.name || Tx('Control');
        if (info.kind === 'frame') return info.name || Tx('Embedded frame');
        const f = info.fallback || {};
        return f.tooltip || f.label || f.heading || Tx('Not in the map yet');
    }

    function questionFor(info) {
        if (info.entry) return `${Tx('What does "{f}" do in SillyTavern?', { f: info.entry.name })} ${info.entry.text || ''}`.trim();
        if (info.kind === 'frame') return Tx('What is the "{name}" frame for in SillyTavern?', { name: info.name });
        const f = info.fallback || {};
        return Tx('What does the "{f}" control do in SillyTavern?', { f: f.label || f.tooltip || 'control' });
    }

    function live() { return state && state.live; }
    function announce(text) {
        const l = live();
        const next = String(text == null ? '' : text);
        if (l && l.textContent !== next) l.textContent = next;
    }

    function positionFrame(rect) {
        if (!state) return;
        const f = state.frame;
        if (!rect || (rect.width < 1 && rect.height < 1)) { f.hidden = true; return; }
        f.hidden = false;
        f.style.left = Math.round(rect.left) + 'px';
        f.style.top = Math.round(rect.top) + 'px';
        f.style.width = Math.max(2, Math.round(rect.width)) + 'px';
        f.style.height = Math.max(2, Math.round(rect.height)) + 'px';
    }

    function hideFrame() {
        if (!state) return;
        state.hover = null;
        state.frame.hidden = true;
    }

    function setHover(target, forcedInfo, rectOverride) {
        if (!state || !target) return;
        const info = forcedInfo || infoFor(target);
        const el = info.el || target;
        const rect = rectOverride || (el.getBoundingClientRect ? el.getBoundingClientRect() : null);
        if (!rect || (rect.width < 1 && rect.height < 1)) { hideFrame(); return; }
        state.hover = { el, info, rect };
        positionFrame(rect);
        announce(shortName(info));
    }

    function hideBubble() {
        if (!state) return;
        state.bubbleToken++;
        state.bubble.hidden = true;
        state.bubble.replaceChildren();
        state.links = null;
        state.anchorEl = null;
        if (state.root && state.root.activeElement && state.bubble.contains(state.root.activeElement)) {
            try { state.root.activeElement.blur(); } catch { /* gone */ }
        }
    }

    function anchorRect() {
        const r = state && state.anchorEl;
        if (r && r.isConnected && r.getBoundingClientRect) return r.getBoundingClientRect();
        return state ? state.anchorRect : null;
    }

    function positionBubble(fixedRect) {
        if (!state || state.bubble.hidden) return;
        const rect = fixedRect || anchorRect();
        const b = state.bubble;
        const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
        const vh = window.innerHeight || document.documentElement.clientHeight || 768;
        const br = b.getBoundingClientRect();
        const bw = br.width || 340, bh = br.height || 120;
        const margin = 8, gap = 8;
        let left = rect ? rect.left : vw / 2 - bw / 2;
        if (rect && rect.width > bw) left = rect.left + 12;
        left = Math.max(margin, Math.min(left, vw - bw - margin));
        let top;
        const bottom = rect ? (rect.bottom != null ? rect.bottom : rect.top + (rect.height || 0)) : vh / 2;
        const rtop = rect && rect.top != null ? rect.top : vh / 2;
        if (bottom + gap + bh <= vh - margin) top = bottom + gap;
        else if (rtop - gap - bh >= margin) top = rtop - gap - bh;
        else top = Math.max(margin, Math.min(bottom + gap, vh - bh - margin));
        b.style.left = Math.round(left) + 'px';
        b.style.top = Math.round(top) + 'px';
    }

    function linkEl(label, href) {
        const a = document.createElement('a');
        a.className = 'link';
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = label;
        return a;
    }

    function docsUrl(label) {
        return DOCS + '?q=' + encodeURIComponent(label || '');
    }

    function addCopilotLink(info, token) {
        let bridge;
        try { bridge = window.__stDesktopGuide; } catch { bridge = null; }
        if (!bridge || typeof bridge.hasCopilot !== 'function') return;
        Promise.resolve().then(() => bridge.hasCopilot()).then(has => {
            if (!has || !running || !state || state.bubbleToken !== token || state.bubble.hidden) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'link copilot';
            btn.textContent = Tx('Ask the co-pilot');
            btn.addEventListener('click', ev => {
                ev.preventDefault();
                ev.stopPropagation();
                try { bridge.ask(questionFor(info)); } catch { /* copilot gone */ }
                hideBubble();
            });
            if (state.links) state.links.appendChild(btn);
            positionBubble();
        }).catch(() => {});
    }

    function showBubble(info, rect) {
        if (!state) return;
        hideBubble();
        state.anchorRect = rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width || 0, height: rect.height || 0 } : null;
        state.anchorEl = info.kind === 'bar' ? null : (info.el || null);
        const token = ++state.bubbleToken;
        const title = document.createElement('div');
        title.className = 'title';
        const text = document.createElement('div');
        text.className = 'text';
        const links = document.createElement('div');
        links.className = 'links';
        state.links = links;
        let full;
        if (info.entry) {
            const e = info.entry;
            title.textContent = e.name || Tx('Control');
            text.textContent = e.text || '';
            links.appendChild(e.doc ? linkEl(Tx('More in the documentation'), e.doc) : linkEl(Tx('Search the documentation'), docsUrl(e.en || e.name)));
            full = `${title.textContent}. ${text.textContent}`;
        } else if (info.kind === 'frame') {
            const f = info.fallback || {};
            title.textContent = info.name || Tx('Embedded frame');
            const rows = [info.text || ''];
            if (f.tooltip && f.tooltip !== title.textContent) rows.push(Tx('Tooltip: {tooltip}', { tooltip: f.tooltip }));
            if (f.label && f.label !== title.textContent) rows.push(Tx('Label: {f}', { f: f.label }));
            if (f.heading) rows.push(Tx('Under: {heading}', { heading: f.heading }));
            if (f.extension) rows.push(Tx('Extension: {extension}', { extension: f.extension }));
            text.textContent = rows.filter(Boolean).join('\n');
            links.appendChild(linkEl(Tx('Search the documentation'), docsUrl(title.textContent)));
            full = `${title.textContent}. ${text.textContent}`;
        } else {
            const f = info.fallback || {};
            title.textContent = Tx('Not in the map yet');
            const rows = [Tx('This control is not in the map yet.')];
            if (f.tooltip) rows.push(Tx('Tooltip: {tooltip}', { tooltip: f.tooltip }));
            if (f.label) rows.push(Tx('Label: {f}', { f: f.label }));
            if (f.heading) rows.push(Tx('Under: {heading}', { heading: f.heading }));
            if (f.extension) rows.push(Tx('Extension: {extension}', { extension: f.extension }));
            text.textContent = rows.join('\n');
            links.appendChild(linkEl(Tx('Search the documentation'), docsUrl(f.label || f.tooltip || '')));
            full = Tx('Not in the map yet. {rows}', { rows: rows.slice(1).join('. ') });
        }
        state.bubble.append(title, text, links);
        try {
            state.host?.classList?.toggle('light', Boolean(kit.isLightTheme?.()));
        } catch { /* dark default */ }
        state.bubble.hidden = false;
        positionBubble();
        addCopilotLink(info, token);
        announce(full);
    }

    // ---- keyboard ----
    function visible(el) {
        if (!el || !el.isConnected || el.hidden || el.disabled) return false;
        if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
        if (el.closest && el.closest('[hidden]')) return false;
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) return false;
        const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
        if (cs && (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0')) return false;
        return true;
    }

    function collectControls() {
        const out = [];
        const seen = new Set();
        const add = root => {
            let list;
            try { list = root.querySelectorAll(CTRL_SEL); } catch { return; }
            for (const el of list) {
                if (seen.has(el)) continue;
                seen.add(el);
                if (el.closest && el.closest('#stdesk-guide-host')) continue;
                if (!visible(el)) continue;
                out.push(el);
            }
        };
        add(document);
        let hosts = [];
        try { hosts = document.querySelectorAll('[data-stdesk-part]'); } catch { hosts = []; }
        for (const h of hosts) if (h.shadowRoot) add(h.shadowRoot);
        return out;
    }

    function cycleControl(back) {
        if (!state) return;
        const list = collectControls();
        if (!list.length) { hideFrame(); return; }
        if (state.root && state.root.activeElement && state.root.activeElement.blur) {
            try { state.root.activeElement.blur(); } catch { /* none */ }
        }
        let i = state.kbEl ? list.indexOf(state.kbEl) : -1;
        if (i === -1) i = back ? list.length - 1 : 0;
        else i = (i + (back ? -1 : 1) + list.length) % list.length;
        state.kbEl = list[i];
        hideBubble();
        setHover(list[i]);
        try { list[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* fine */ }
        const r = list[i].getBoundingClientRect();
        if (r.width || r.height) positionFrame(r);
    }

    function explainKeyboard() {
        if (!state) return;
        if (!state.kbEl || !state.kbEl.isConnected) cycleControl(false);
        const el = state.kbEl;
        if (!el) return;
        const info = infoFor(el);
        const rect = el.getBoundingClientRect();
        setHover(el, info, rect);
        showBubble(info, rect);
        // Into the bubble: Tab goes through its links, Escape ends Ask mode.
        try { state.bubble.focus({ preventScroll: true }); } catch { try { state.bubble.focus(); } catch { /* none */ } }
    }

    function bubbleLinks() {
        if (!state || state.bubble.hidden) return [];
        return [...state.bubble.querySelectorAll('a, button')];
    }

    function cycleBubbleFocus(back) {
        if (!state) return;
        const links = bubbleLinks();
        if (!links.length) return;
        const active = state.root.activeElement;
        let i = links.indexOf(active);
        if (i === -1) i = back ? links.length - 1 : 0;
        else i = (i + (back ? -1 : 1) + links.length) % links.length;
        try { links[i].focus(); } catch { /* none */ }
    }

    // ---- events ----
    function pathOf(e) {
        return e && typeof e.composedPath === 'function' ? e.composedPath() : [e && e.target];
    }

    // What was really hit, also inside an open shadow root (e.g. the
    // SillyTavern+ strip and preset library).
    function realTarget(e) {
        for (const n of pathOf(e)) if (n && n.nodeType === 1) return n;
        const t = e && e.target;
        return t && t.nodeType === 1 ? t : null;
    }

    function shieldFor(path) {
        if (!state) return null;
        for (const n of path) {
            const rec = state.shieldByEl.get(n);
            if (rec) return rec;
        }
        return null;
    }

    function onMove(e) {
        if (!state) return;
        const path = pathOf(e);
        if (path.includes(state.bubble)) return;
        const rec = shieldFor(path);
        if (rec) {
            setHover(rec.iframe, frameInfo(rec.iframe), rec.iframe.getBoundingClientRect());
            return;
        }
        if (path.includes(state.host)) return;
        setHover(realTarget(e));
    }

    function onOut(e) {
        if (!state) return;
        if (e.relatedTarget) return;
        if (state.bubble.hidden) hideFrame();
    }

    function block(e) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }

    // Events inside the bubble (links, the co-pilot button) must work and go
    // no further into SillyTavern's page, which has its own global handlers.
    // The bubble itself stops them in the bubble phase; at the window capture
    // phase they must keep going, or the target control never gets its click.
    function inBubble(e) {
        return pathOf(e).includes(state.bubble);
    }

    function onBlock(e) {
        if (!state || (e.type === 'click' && !e.isTrusted)) return; // (a script's own click is no question, and it must go through)
        const path = pathOf(e);
        if (path.includes(state.bubble)) return;
        const rec = shieldFor(path);
        if (!rec && path.includes(state.host)) return;
        block(e);
        const type = e.type;
        if (type !== 'click' && type !== 'contextmenu' && type !== 'dblclick' && type !== 'auxclick') return;
        if (rec) {
            const info = frameInfo(rec.iframe);
            const rect = rec.iframe.getBoundingClientRect();
            setHover(rec.iframe, info, rect);
            showBubble(info, rect);
            return;
        }
        const target = realTarget(e);
        if (!target) return;
        const info = infoFor(target);
        const el = info.el || target;
        const rect = el.getBoundingClientRect();
        setHover(el, info, rect);
        showBubble(info, rect);
    }

    function onKeyDown(e) {
        if (!state) return;
        if (inBubble(e)) {
            if (e.key === 'Escape') { block(e); endFromPage(); return; }
            if (e.key === 'Tab') { block(e); cycleBubbleFocus(e.shiftKey); return; }
            return;
        }
        block(e);
        if (e.key === 'Escape') { endFromPage(); return; }
        if (e.key === 'Tab') cycleControl(e.shiftKey);
        else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') explainKeyboard();
    }

    function onKeyOther(e) {
        if (!state) return;
        if (inBubble(e)) return;
        block(e);
    }

    function refreshShields() {
        if (!state) return;
        const doc = document;
        let iframes = [];
        try { iframes = [...doc.querySelectorAll('iframe')]; } catch { iframes = []; }
        const vw = window.innerWidth || doc.documentElement.clientWidth || 0;
        const vh = window.innerHeight || doc.documentElement.clientHeight || 0;
        const keep = new Set();
        for (const f of iframes) {
            if (!f.isConnected) continue;
            if (f.closest && f.closest('#stdesk-guide-host')) continue;
            const r = f.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            const left = Math.max(r.left, 0), top = Math.max(r.top, 0);
            const right = Math.min(r.right, vw), bottom = Math.min(r.bottom, vh);
            if (vw && (right - left < 2 || bottom - top < 2)) continue;
            // Skip shielding iframes completely covered by foreground drawers/modals.
            try {
                if (doc.elementsFromPoint) {
                    const insetX = Math.min(6, Math.max(1, (right - left) / 4));
                    const insetY = Math.min(6, Math.max(1, (bottom - top) / 4));
                    const pts = [
                        [(left + right) / 2, (top + bottom) / 2],
                        [left + insetX, top + insetY],
                        [right - insetX, top + insetY],
                        [left + insetX, bottom - insetY],
                        [right - insetX, bottom - insetY],
                    ];
                    const allCovered = pts.every(([px, py]) => {
                        const stack = doc.elementsFromPoint(px, py);
                        const topNonGuide = stack.find(el => el !== state.host && !state.host.contains(el));
                        return topNonGuide && topNonGuide !== f && !f.contains(topNonGuide);
                    });
                    if (allCovered) continue;
                }
            } catch { /* fall through */ }
            keep.add(f);
            let rec = state.shieldByFrame.get(f);
            if (!rec) {
                const el = doc.createElement('div');
                el.className = 'shield';
                rec = { el, iframe: f };
                state.shieldByFrame.set(f, rec);
                state.shieldByEl.set(el, rec);
                state.shields.appendChild(el);
            }
            rec.el.hidden = false;
            rec.el.style.left = Math.round(left) + 'px';
            rec.el.style.top = Math.round(top) + 'px';
            rec.el.style.width = Math.round(right - left) + 'px';
            rec.el.style.height = Math.round(bottom - top) + 'px';
        }
        for (const [f, rec] of [...state.shieldByFrame]) {
            if (keep.has(f)) continue;
            try { rec.el.remove(); } catch { /* gone */ }
            state.shieldByEl.delete(rec.el);
            state.shieldByFrame.delete(f);
            if (state.hover && state.hover.el === f) hideFrame();
        }
    }

    function onViewport() {
        if (!state) return;
        refreshShields();
        if (state.hover && state.hover.el && state.hover.el.isConnected) {
            const r = state.hover.el.getBoundingClientRect();
            if (r.width >= 1 || r.height >= 1) { state.hover.rect = r; positionFrame(r); }
            else hideFrame();
        }
        if (!state.bubble.hidden) positionBubble();
    }

    function onMutations() {
        if (!state || state.mutTimer) return;
        state.mutTimer = setTimeout(() => {
            if (!state) return;
            state.mutTimer = 0;
            refreshShields();
        }, 120);
    }

    // ---- start / stop ----
    function start() {
        if (running) return true;
        if (typeof document === 'undefined' || !document.documentElement || typeof document.createElement !== 'function') return false;
        const host = document.createElement('div');
        host.id = 'stdesk-guide-host';
        host.setAttribute('popover', 'manual');
        host.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:100vw;height:100vh;max-width:none;max-height:none;background:transparent;pointer-events:none;overflow:visible;z-index:2147483000;';
        const root = kit.shadow && host.attachShadow ? kit.shadow(host) : host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
        const style = document.createElement('style');
        style.textContent = SHADOW_CSS;
        const shields = document.createElement('div');
        shields.className = 'shields';
        const frame = document.createElement('div');
        frame.className = 'frame';
        frame.hidden = true;
        const note = document.createElement('div');
        note.className = 'note';
        note.textContent = Tx('Click what you want to know about. Esc ends it.');
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        bubble.hidden = true;
        bubble.setAttribute('role', 'dialog');
        bubble.setAttribute('aria-modal', 'false');
        bubble.setAttribute('aria-label', Tx('Control explanation'));
        bubble.tabIndex = -1;
        // Clicks, keys and pointers in the bubble work (links, the co-pilot
        // button) and go no further into SillyTavern's page.
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'keydown', 'keyup', 'keypress']) {
            bubble.addEventListener(type, ev => ev.stopPropagation());
        }
        root.append(style, shields, frame, note, bubble);
        document.documentElement.appendChild(host);
        let popped = false;
        try { if (typeof host.showPopover === 'function') { host.showPopover(); popped = true; } } catch { popped = false; }
        if (!popped) { host.removeAttribute('popover'); host.style.zIndex = '2147483000'; }
        const liveEl = document.createElement('div');
        liveEl.id = 'stdesk-guide-live';
        liveEl.setAttribute('role', 'status');
        liveEl.setAttribute('aria-live', 'polite');
        liveEl.setAttribute('aria-atomic', 'true');
        (document.body || document.documentElement).appendChild(liveEl);
        document.documentElement.classList.add('stdesk-guide-ask');
        try { host.classList.toggle('light', Boolean(kit.isLightTheme?.())); } catch { /* dark default */ }

        state = {
            host, root, shields, frame, note, bubble, live: liveEl,
            listeners: [], shieldByFrame: new Map(), shieldByEl: new Map(),
            bubbleToken: 0, links: null, hover: null, kbEl: null, anchorRect: null, anchorEl: null,
            mutTimer: 0, interval: 0, observer: null,
        };
        running = true;

        const on = (target, type, fn, opts) => {
            target.addEventListener(type, fn, opts);
            state.listeners.push([target, type, fn, opts]);
        };
        on(window, 'pointermove', onMove, true);
        on(window, 'mousemove', onMove, true);
        on(window, 'mouseout', onOut, true);
        for (const type of BLOCK_EVENTS) on(window, type, onBlock, true);
        on(window, 'keydown', onKeyDown, true);
        on(window, 'keyup', onKeyOther, true);
        on(window, 'keypress', onKeyOther, true);
        on(window, 'scroll', onViewport, true);
        on(window, 'resize', onViewport, true);
        on(document, 'scroll', onViewport, true);
        try {
            state.observer = new MutationObserver(onMutations);
            state.observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        } catch { state.observer = null; }
        try { state.interval = setInterval(refreshShields, 400); } catch { state.interval = 0; }
        refreshShields();
        return true;
    }

    function stop() {
        if (!running) return;
        running = false;
        const s = state;
        state = null;
        if (!s) return;
        for (const [t, type, fn, opts] of s.listeners.splice(0)) {
            try { t.removeEventListener(type, fn, opts); } catch { /* gone */ }
        }
        try { if (s.observer) s.observer.disconnect(); } catch { /* gone */ }
        try { if (s.mutTimer) clearTimeout(s.mutTimer); } catch { /* gone */ }
        try { if (s.interval) clearInterval(s.interval); } catch { /* gone */ }
        try { document.documentElement.classList.remove('stdesk-guide-ask'); } catch { /* gone */ }
        try { if (s.host.parentNode) s.host.remove(); } catch { /* gone */ }
        try { if (s.live.parentNode) s.live.remove(); } catch { /* gone */ }
    }

    function endFromPage() {
        stop();
        try { if (window.__stDesktopGuide && typeof window.__stDesktopGuide.off === 'function') window.__stDesktopGuide.off(); } catch { /* none */ }
    }

    function setAsk(on) {
        try {
            if (on) return start() !== false;
            stop();
            return true;
        } catch (e) {
            stop();
            return false;
        }
    }

    // The bar draws its explanation bubble in the active page, below the bar.
    function showFromBar(payload) {
        if (!running || !state) return false;
        if (payload == null) { hideBubble(); return true; }
        const map = getMap();
        let info = null;
        if (payload.entry && typeof payload.entry === 'object') info = { entry: payload.entry, el: null, kind: 'bar' };
        else if (payload.id) {
            const e = map.bar.find(x => x.id === payload.id) || map.byId.get(payload.id);
            if (e) info = { entry: e, el: null, kind: 'bar' };
        }
        if (!info && payload.fallback && typeof payload.fallback === 'object') info = { entry: null, el: null, kind: 'bar-fallback', fallback: payload.fallback };
        if (!info && payload.name && payload.text) info = { entry: payload, el: null, kind: 'bar' };
        if (!info) return false;
        const x = Number(payload.x != null ? payload.x : (payload.rect ? payload.rect.left : 60));
        const width = Number(payload.width != null ? payload.width : (payload.rect ? payload.rect.width : 24));
        const rect = { left: x, top: -2, right: x + width, bottom: 0, width, height: 2 };
        showBubble(info, rect);
        return true;
    }

    kit.parts[PART] = {
        enable() { return 'on'; },
        disable() { stop(); },
    };
    kit.guide = { setAsk, showFromBar };
})();
