// bar-guide.js — Ask mode in the top bar (Batch 16). The bar is only 34 px
// tall, so the explanation bubble is drawn by the active page's guide part;
// this file frames and explains the bar's own buttons and forwards what was
// clicked. While Ask is off it adds nothing and listens to nothing.
(() => {
    const bar = window.bar;
    if (!bar) return;
    const T = window.I18N?.t || (s => s);

    const BLOCK = [
        'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick',
        'contextmenu', 'dragstart', 'drag', 'submit', 'selectstart',
    ];
    const CONTROL = 'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

    let entries = [];
    let byId = new Map();
    let rules = [];
    let ask = false;
    let frame = null;
    let live = null;
    let hover = null;
    let kbEl = null;
    let bubbleOpen = false;
    let listeners = [];

    const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const attr = (el, n) => (el && el.getAttribute ? clean(el.getAttribute(n)) : '');

    function setMap(m) {
        const list = Array.isArray(m) ? m : (m && Array.isArray(m.bar) ? m.bar : []);
        entries = list;
        byId = new Map(entries.map(e => [e.id, e]));
        rules = [];
        for (const e of entries) {
            for (const sel of e.sel || []) {
                const id = /^#([\w-]+)$/.exec(sel);
                rules.push({ e, sel, id: id ? id[1] : null });
            }
        }
    }
    bar.onGuideMap(setMap);

    function pathOf(e) {
        return e && typeof e.composedPath === 'function' ? e.composedPath() : [e && e.target];
    }

    function realTarget(e) {
        for (const n of pathOf(e)) if (n && n.nodeType === 1) return n;
        const t = e && e.target;
        return t && t.nodeType === 1 ? t : null;
    }

    // The element itself first (data-guide, then map order), then its
    // parents, crossing the Chrome extension buttons' shadow root.
    function resolve(target) {
        let node = target;
        const seen = new Set();
        while (node && !seen.has(node)) {
            seen.add(node);
            if (node.nodeType === 1) {
                const gid = attr(node, 'data-guide');
                if (gid) {
                    const e = byId.get(gid);
                    if (e) return { entry: e, el: node };
                }
                for (const r of rules) {
                    if (r.id) {
                        if (node.id === r.id) return { entry: r.e, el: node };
                        continue;
                    }
                    try {
                        if (node.matches && node.matches(r.sel)) return { entry: r.e, el: node };
                    } catch { /* a bad selector is skipped */ }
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
        let txt = clean(el.textContent);
        if (txt.length > 80) txt = txt.slice(0, 80) + '…';
        return (txt || attr(el, 'title') || attr(el, 'id')).slice(0, 120);
    }

    function fallbackInfo(el) {
        return {
            tooltip: attr(el, 'title').slice(0, 160),
            label: labelOf(el),
            heading: '',
            extension: '',
        };
    }

    function fallbackName(info) {
        return (info && (info.tooltip || info.label)) || T('Not in the map yet');
    }

    function announce(text) {
        if (!live) return;
        const next = String(text == null ? '' : text);
        if (live.textContent !== next) live.textContent = next;
    }

    function positionFrame(el) {
        if (!frame || !el || !el.getBoundingClientRect) { hideFrame(); return; }
        const r = el.getBoundingClientRect();
        if (r.width < 1 && r.height < 1) { hideFrame(); return; }
        frame.hidden = false;
        frame.style.left = Math.round(r.left) + 'px';
        frame.style.top = Math.round(r.top) + 'px';
        frame.style.width = Math.max(2, Math.round(r.width)) + 'px';
        frame.style.height = Math.max(2, Math.round(r.height)) + 'px';
    }

    function hideFrame() {
        hover = null;
        if (frame) frame.hidden = true;
    }

    function hoverTarget(target) {
        if (!target) return;
        const hit = resolve(target);
        const el = hit ? hit.el : target;
        hover = { el, hit };
        positionFrame(el);
        announce(hit ? hit.entry.name : fallbackName(fallbackInfo(target)));
    }

    function explain(target) {
        if (!target) return;
        const hit = resolve(target);
        const el = hit ? hit.el : target;
        const r = el.getBoundingClientRect();
        const payload = { x: Math.round(r.left), width: Math.max(2, Math.round(r.width)) };
        if (hit) {
            payload.id = hit.entry.id;
            payload.name = hit.entry.name;
            payload.text = hit.entry.text;
            if (hit.entry.doc) payload.doc = hit.entry.doc;
        } else {
            const f = fallbackInfo(target);
            payload.fallback = f;
            payload.name = fallbackName(f);
        }
        bubbleOpen = true;
        bar.action('guide-show', payload);
        announce(hit ? hit.entry.name : payload.name);
    }

    function visible(el) {
        if (!el || !el.isConnected || el.hidden || el.disabled) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 2 && r.height >= 2;
    }

    function controls() {
        const out = [];
        for (const el of document.querySelectorAll(CONTROL)) {
            if (!visible(el)) continue;
            if (el.closest && el.closest('#stdesk-bar-guide-frame, #stdesk-bar-guide-live')) continue;
            out.push(el);
        }
        return out;
    }

    function cycle(back) {
        const list = controls();
        if (!list.length) { hideFrame(); return; }
        let i = kbEl ? list.indexOf(kbEl) : -1;
        if (i === -1) i = back ? list.length - 1 : 0;
        else i = (i + (back ? -1 : 1) + list.length) % list.length;
        kbEl = list[i];
        hoverTarget(kbEl);
    }

    function block(e) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }

    const isAsk = el => !!(el && el.closest && el.closest('#btnAsk'));

    function onBlock(e) {
        if (!ask) return;
        const target = realTarget(e);
        // The Ask button itself is the off switch: a left click goes through
        // to it. Its right-click is explained like everything else.
        if (isAsk(target) && (e.type === 'click' || e.type === 'pointerdown' || e.type === 'mousedown' || e.type === 'pointerup' || e.type === 'mouseup') && (e.button === 0 || e.type === 'click')) return;
        block(e);
        if (e.type === 'click' || e.type === 'contextmenu' || e.type === 'dblclick' || e.type === 'auxclick') explain(target);
    }

    function onMove(e) {
        if (!ask) return;
        const path = pathOf(e);
        if (path.some(n => n && n.id === 'stdesk-bar-guide-frame')) return;
        hoverTarget(realTarget(e));
    }

    function onOut(e) {
        if (!ask || e.relatedTarget) return;
        if (!bubbleOpen) hideFrame();
    }

    function onKey(e) {
        if (!ask) return;
        block(e);
        if (e.key === 'Escape') { bar.action('guide-off'); return; }
        if (e.key === 'Tab') { cycle(e.shiftKey); return; }
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
            if (!hover) cycle(false);
            if (hover) explain(hover.el);
        }
    }

    function onKeyOther(e) {
        if (!ask) return;
        block(e);
    }

    function start() {
        if (frame) return;
        document.documentElement.classList.add('stdesk-guide-ask');
        frame = document.createElement('div');
        frame.id = 'stdesk-bar-guide-frame';
        frame.hidden = true;
        frame.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483000;display:block;box-sizing:border-box;border:2px solid #e18a24;border-radius:6px;background:rgba(225,138,36,0.10);box-shadow:0 0 0 1px rgba(0,0,0,0.45),0 0 12px rgba(225,138,36,0.25);';
        document.body.appendChild(frame);
        live = document.createElement('div');
        live.id = 'stdesk-bar-guide-live';
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        live.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;opacity:0;pointer-events:none;';
        document.body.appendChild(live);
        const on = (target, type, fn, opts) => {
            target.addEventListener(type, fn, opts);
            listeners.push([target, type, fn, opts]);
        };
        on(window, 'pointermove', onMove, true);
        on(window, 'mousemove', onMove, true);
        on(window, 'mouseout', onOut, true);
        for (const type of BLOCK) on(window, type, onBlock, true);
        on(window, 'keydown', onKey, true);
        on(window, 'keyup', onKeyOther, true);
        on(window, 'keypress', onKeyOther, true);
    }

    function stop() {
        if (!frame && !live) {
            document.documentElement.classList.remove('stdesk-guide-ask');
            return;
        }
        for (const [target, type, fn, opts] of listeners.splice(0)) {
            try { target.removeEventListener(type, fn, opts); } catch { /* gone */ }
        }
        document.documentElement.classList.remove('stdesk-guide-ask');
        try { if (frame && frame.parentNode) frame.remove(); } catch { /* gone */ }
        try { if (live && live.parentNode) live.remove(); } catch { /* gone */ }
        frame = live = null;
        hover = kbEl = null;
        if (bubbleOpen) { bubbleOpen = false; bar.action('guide-hide'); }
    }

    function setAsk(on) {
        on = !!on;
        if (on === ask) return;
        ask = on;
        if (on) start(); else stop();
    }

    bar.onState(s => setAsk(!!s.ask));
})();
