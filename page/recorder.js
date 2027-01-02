// page/recorder.js — the eyes of the recorder (recorder.js, Batch D1; only in the Developer app). It looks at how long clicks take,
// at errors, at controls that go out of sight by their own click and at fields that are cut off, and says where that was. The app
// writes only what it knows (shared/recorder.js). F8: "Something's wrong here". All listeners are passive; between clicks it does nothing.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.recorder) return;

    const SLOW = 100, BLOCK = 200, SETTLED = 1500, TRAIL = 30000, KEY = 'F8';
    const send = (op, x) => { try { return window.__stDesktopPlus?.recorder?.(op, x)?.catch?.(() => null); } catch { return null; } };
    const note = n => send('note', n), ctx = () => { try { return window.SillyTavern?.getContext?.(); } catch { return null; } };
    const seen = e => { const r = e?.getBoundingClientRect?.(); return !!r && r.width > 0 && r.height > 0; };
    let on = false, offs = [], presses = [], now = null, sums = new Map(), sumFrom = 0, looked = new Set(), errors = new Map(), lastBlock = 0, box = null;

    // Where something is: the names of it and of what it stands in, from the inside out (through our own shadow roots too)
    function tokens(path) {
        const out = [];
        for (const e of path) {
            if (e.nodeType !== 1) continue;
            if (e.dataset?.guide) out.push(`g:${e.dataset.guide}`);
            if (e.id) out.push(`#${e.id}`);
            for (const c of e.classList || []) out.push(`.${c}`);
            if (out.length > 70) break;
        }
        return out;
    }
    const up = e => { const l = []; for (let x = e; x; x = x.parentNode || x.host) l.push(x); return l; };
    function counts() {
        const c = ctx(), n = s => document.querySelectorAll(s).length;
        return { messages: c?.chat?.length, shown: n('#chat .mes'), prompts: c?.chatCompletionSettings?.prompts?.length, entries: kit.parts.plus?.lore?.()?.now?.().n || n('#world_popup_entries_list .world_entry'), characters: c?.characters?.length, personas: Object.keys(c?.powerUserSettings?.personas || {}).length };
    }
    const size = () => [innerWidth, innerHeight];

    // ---- Clicks and keys: the time until the picture changed, and what blocked the page after it ----
    // (which key it was is nobody's business: only that it was one)
    function pressed(e) {
        if (!e.isTrusted) return;
        if (now) settle();
        now = { t: e.timeStamp, tokens: tokens(e.composedPath()), by: e.type === 'keydown' ? 'key' : 'mouse', ms: 0, late: 0, style: 0, scripts: [] };
        clearTimeout(now.timer); now.timer = setTimeout(settle, SETTLED);
    }
    let lookTimer = 0;
    function settle() {
        const p = now; now = null; if (!p) return;
        clearTimeout(lookTimer); lookTimer = setTimeout(() => idle(() => { if (!on || now) return; const what = squeezed(); if (what.length) note({ k: 'cut', tokens: what[0].tokens, size: size(), what }); }), 400);
        clearTimeout(p.timer); p.at = Date.now();
        presses.push(p); while (presses.length > 60) presses.shift();
        const key = p.tokens.slice(0, 4).join(' '), s = sums.get(key) || { tokens: p.tokens, ms: [] }; s.ms.push(p.ms); if (s.ms.length > 200) s.ms.shift(); sums.set(key, s);
        if (sums.size > 300) summary();
        if (p.ms >= SLOW || p.late >= SLOW) note({ k: 'click', tokens: p.tokens, by: p.by, ms: p.ms, late: p.late, style: p.style, scripts: p.scripts, counts: counts() });
    }
    function summary() {
        if (!sums.size) return;
        const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1];
        note({ k: 'sum', minutes: (Date.now() - sumFrom) / 60000, clicks: [...sums.values()].map(s => ({ tokens: s.tokens, n: s.ms.length, mid: mid(s.ms), worst: Math.max(...s.ms) })) });
        sums = new Map(); sumFrom = Date.now();
    }
    function watchTimes() {
        const look = (type, fn, more) => { try { const o = new PerformanceObserver(l => { if (on) for (const e of l.getEntries()) fn(e); }); o.observe({ type, ...more }); offs.push(() => o.disconnect()); } catch { /* not in this browser */ } };
        // (an event can be told after the next click began: then it is that one's)
        look('event', e => { const p = [now, ...presses.slice(-3).reverse()].find(x => x && e.startTime >= x.t - 2); if (p && e.startTime - p.t < SETTLED && /^(pointerdown|pointerup|mousedown|mouseup|click|keydown|keyup)$/.test(e.name)) p.ms = Math.max(p.ms, e.duration); }, { durationThreshold: 16 });
        look('long-animation-frame', e => {
            const scripts = (e.scripts || []).map(s => ({ file: s.sourceURL, fn: s.sourceFunctionName, pos: s.sourceCharPosition, ms: s.duration, layout: s.forcedStyleAndLayoutDuration })).sort((a, b) => b.ms - a.ms).slice(0, 4), style = e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0;
            if (now && e.startTime + e.duration >= now.t) { now.late += e.blockingDuration; now.style += style; now.scripts = [...now.scripts, ...scripts].sort((a, b) => b.ms - a.ms).slice(0, 5); return; }
            if (e.duration < BLOCK || performance.now() - lastBlock < 5000 || document.hidden) return;
            lastBlock = performance.now(); note({ k: 'block', ms: e.duration, style, scripts });
        });
    }

    // ---- Errors: each once, then the 10th, the 100th … ----
    function failed(e, message) {
        const key = `${e?.name}|${String(e?.stack || message).slice(0, 300)}`, n = (errors.get(key) || 0) + 1; errors.set(key, n); if (errors.size > 300) errors.clear();
        if (/^10*$/.test(String(n))) note({ k: 'error', name: e?.name, message: e?.message ?? message, stack: e?.stack, times: n > 1 ? n : undefined });
    }

    // ---- A control that goes out of sight by its own click, in a panel that is still open ----
    function changed(e) {
        const c = e.composedPath()[0], path = e.composedPath();
        if (!e.isTrusted || !c?.matches?.('input, select, textarea') || !seen(c)) return;
        const panel = path.find(x => x.nodeType === 1 && (x.matches('.drawer-content, dialog') || x.hasAttribute('data-stdesk-part'))), t = tokens(path);
        setTimeout(() => { if (on && c.isConnected && !seen(c) && (!panel || (panel.hasAttribute('data-stdesk-part') ? panel.isConnected : seen(panel)))) note({ k: 'gone', tokens: t }); }, 600);
    }

    // ---- What is cut off or too narrow to read, once for each panel and width ----
    // (in small pieces while the page rests: never more than some ms at once, and it stops when a click comes)
    async function lookAt(panel) {
        const w = panel.getBoundingClientRect(), key = `${panel.id} ${Math.round(w.width / 60)}`;
        if (!on || looked.has(key) || !seen(panel)) return;
        looked.add(key);
        const what = [], all = [...panel.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea, .menu_button')], add = (e, how, px) => what.push({ tokens: tokens(up(e)), how, px });
        let from = performance.now();
        for (const e of all) {
            if (performance.now() - from > 5) { await new Promise(r => idle(r)); if (!on || now || !panel.classList.contains('openDrawer')) { looked.delete(key); return; } from = performance.now(); }
            if (what.length >= 12) break;
            const r = e.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            const over = r.right - w.right, narrow = r.width < 70 && e.matches('input[type=text], input[type=search], input:not([type]), textarea'), letters = r.width < 130 && e.matches('select:not([multiple])') ? e.selectedOptions[0]?.text.length || 0 : 0, short = letters > 0 && letters * 6 > r.width - 20;
            // (the width of a text by its letters: measuring each cost more than all the rest)
            if ((over > 2 || narrow || short) && !e.closest('.select2, .select2-hidden-accessible')) add(e, over > 2 ? 'outside' : narrow ? 'narrow' : 'cut', over > 2 ? over : r.width);
        }
        if (what.length) note({ k: 'cut', tokens: [`#${panel.id}`], size: size(), what });
    }
    // In our own windows: an area that scrolls and shows less than a line and a half of what it holds, once for each place
    function squeezed() {
        const what = [];
        for (const host of document.querySelectorAll('[data-stdesk-part]')) {
            const root = host.shadowRoot; if (!root) continue;
            for (const e of root.querySelectorAll('div, section, pre, ul')) {
                if (what.length >= 12) return what;
                const h = e.clientHeight; if (h < 1 || h >= 40 || e.scrollHeight < h + 24 || e.clientWidth < 60) continue;
                const s = getComputedStyle(e); if (!/auto|scroll/.test(s.overflowY) || s.visibility === 'hidden') continue;
                const t = tokens(up(e)), key = `squeezed ${t.slice(0, 5).join(' ')}`; if (looked.has(key)) continue;
                looked.add(key); what.push({ tokens: t, how: 'squeezed', px: h });
            }
        }
        return what;
    }
    // ---- The wheel turned and the chat stood still (page/chatwheel.js moved it): what was there, for finding the cause ----
    let replyAt = 0, changedAt = 0;
    async function stuck(d) {
        const chat = document.querySelector('#chat'), path = d.path.filter(e => e.nodeType === 1), mes = path.find(e => e.matches('.mes')), all = [...document.querySelectorAll('#chat > .mes')], ago = t => (t ? Date.now() - t : undefined);
        const boxes = path.slice(0, Math.max(0, path.indexOf(chat))).map(e => [e, getComputedStyle(e)]).filter(([, s]) => /auto|scroll|hidden/.test(s.overflowY) || s.overscrollBehaviorY !== 'auto').map(([e, s]) => ({ tokens: tokens(up(e)), room: e.scrollHeight - e.clientHeight, holds: s.overscrollBehaviorY !== 'auto' }));
        const x = { k: 'stuck', tokens: tokens(path), way: d.down ? 'down' : 'up', top: d.top, max: d.max, view: d.view, turns: d.turns, bounced: d.bounced, helped: d.helped, back: d.back, by: d.by, own: d.own, held: d.held, resized: d.resized, tops: d.tops, seen: d.seen, focus: d.focus, last: mes ? all.length - 1 - all.indexOf(mes) : undefined, under: chat?.lastElementChild?.getBoundingClientRect().height,
            code: path.some(e => e.matches('pre, code')), thoughts: document.querySelectorAll('#chat .mes_reasoning_details[open]').length, inThoughts: path.some(e => e.matches('.mes_reasoning')), boxes, reply: ago(replyAt), changed: ago(changedAt), counts: counts() };
        const t = performance.now(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); note({ ...x, frame: (performance.now() - t) / 2 });
    }
    const idle = fn => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 500));

    // ---- F8: something's wrong here ----
    const CSS = `
        :host { all: initial; } * { box-sizing: border-box; } [hidden] { display: none !important; }
        .box { position: fixed; z-index: 2147483000; left: 50%; top: calc(100dvh - 26px); translate: -50% -100%; width: min(440px, calc(100vw - 24px)); margin: 0; padding: 14px 16px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 13px; background: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000); color: var(--SmartThemeBodyColor, #e8ebf0); font: 14px/1.45 var(--mainFontFamily, sans-serif); box-shadow: 0 16px 44px rgba(0, 0, 0, 0.55); }
        b { display: block; margin-bottom: 9px; } textarea { display: block; width: 100%; height: 62px; resize: vertical; padding: 8px 10px; border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 9px; background: rgba(0, 0, 0, 0.3); color: inherit; font: inherit; }
        label { display: flex; align-items: center; gap: 8px; margin: 10px 0 12px; cursor: pointer; } input { margin: 0; accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .end { display: flex; justify-content: flex-end; gap: 8px; } button { height: 32px; padding: 0 15px; border: 0; border-radius: 9px; font: inherit; color: inherit; cursor: pointer; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 11%, transparent); }
        .main { background: var(--SmartThemeQuoteColor, #e18a24); color: oklch(from var(--SmartThemeQuoteColor, #e18a24) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; } :is(button, textarea, input):focus-visible { outline: 2px solid var(--SmartThemeQuoteColor, #e18a24); outline-offset: 1px; }
        .said { width: auto; padding: 8px 15px; }`;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    function build() {
        if (box?.host.isConnected) return box;
        const host = el('div'), root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), pane = el('div', 'box'), text = el('textarea'), pic = el('input'), lab = el('label'), end = el('div', 'end'), no = el('button', '', 'Cancel'), yes = el('button', 'main', 'Save'), said = el('div', 'box said', 'Noted.');
        host.setAttribute('data-stdesk-part', 'recorder'); host.setAttribute('data-stdesk-no-wheel', '1');
        text.placeholder = 'What was it? (optional)'; text.setAttribute('aria-label', 'What was it?'); pic.type = 'checkbox'; lab.append(pic, 'Add a picture (it shows your chat)'); no.type = yes.type = 'button';
        for (const e of [text, pic, no, yes]) e.dataset.guide = 'ui-plus-recorder';
        end.append(no, yes); pane.append(el('b', '', "Something's wrong here"), text, lab, end); pane.setAttribute('role', 'dialog'); pane.setAttribute('aria-label', "Something's wrong here"); said.setAttribute('role', 'status');
        pane.hidden = said.hidden = true; root.append(el('style', '', CSS), pane, said); document.body.append(host);
        no.addEventListener('click', close); yes.addEventListener('click', save);
        root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target === text) { e.preventDefault(); save(); } });
        for (const t of ['pointerdown', 'mousedown', 'touchstart', 'click']) host.addEventListener(t, e => e.stopPropagation(), { passive: true }); // (SillyTavern closes a panel at a click beside it)
        box = { host, pane, text, pic, said, back: null, moment: null }; return box;
    }
    // What happened before: taken when the key is pressed, not when the box is saved
    const moment = () => ({ before: [...presses, ...(now ? [{ ...now, at: Date.now() }] : [])].filter(p => Date.now() - p.at < TRAIL).map(p => ({ tokens: p.tokens, by: p.by, ms: p.ms, late: p.late, ago: Date.now() - p.at })), open: [...document.querySelectorAll('.drawer-content.openDrawer, dialog[open]')].filter(seen).map(e => tokens([e])), size: size(), counts: counts() });
    function ask() {
        send('capture');
    }
    function close() { if (!box || box.pane.hidden) return; box.pane.hidden = true; box.back?.focus?.({ preventScroll: true }); box.back = null; }
    async function save() {
        const b = box, word = b.text.value, shot = b.pic.checked, m = b.moment; close();
        if (shot) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); // (without the box in it)
        const r = await send('mark', { ...m, word, shot });
        b.said.textContent = r?.ok ? 'Noted.' : 'It could not be noted.'; b.said.hidden = false; setTimeout(() => { b.said.hidden = true; }, 1600);
    }

    kit.parts.recorder = {
        enable() {
            if (on) return 'on';
            on = true; sumFrom = Date.now();
            const add = (where, type, fn) => { where.addEventListener(type, fn, { capture: true, passive: type !== 'keydown' }); offs.push(() => where.removeEventListener(type, fn, true)); };
            add(window, 'keydown', e => { if (!e.repeat) pressed(e); });
            add(window, 'pointerdown', pressed); add(document, 'change', changed);
            add(window, 'error', e => { if (e.error || e.message) failed(e.error, e.message); }); add(window, 'unhandledrejection', e => failed(e.reason instanceof Object ? e.reason : null, String(e.reason)));
            add(window, 'stdesk:notice', e => note({ k: 'notice', type: e.detail?.type, id: e.detail?.id })); add(window, 'pagehide', () => { settle(); summary(); });
            add(window, 'stdesk:wheel-stuck', e => stuck(e.detail));
            const chat = document.querySelector('#chat'), writes = new MutationObserver(() => { if (document.body.dataset.generating !== 'true') replyAt = Date.now(); }), alters = new MutationObserver(() => { changedAt = Date.now(); });
            writes.observe(document.body, { attributes: true, attributeFilter: ['data-generating'] }); if (chat) alters.observe(chat, { childList: true, subtree: true }); offs.push(() => { writes.disconnect(); alters.disconnect(); });
            const every = setInterval(summary, 180000); offs.push(() => clearInterval(every));
            const holder = document.querySelector('#top-settings-holder'), opened = new MutationObserver(l => { for (const p of new Set(l.map(m => m.target))) if (p.matches('.drawer-content.openDrawer')) setTimeout(() => idle(() => lookAt(p)), 900); });
            if (holder) { opened.observe(holder, { attributes: true, attributeFilter: ['class'], subtree: true }); offs.push(() => opened.disconnect()); }
            watchTimes();
            (async () => {
                for (let i = 0; i < 120 && !ctx()?.characters?.length; i++) await new Promise(r => setTimeout(r, 500));
                if (!on) return;
                let st = ''; try { st = (await (await fetch('/version')).json()).pkgVersion; } catch { /* unknown */ }
                note({ k: 'start', st, plus: !!kit.parts.plus?.isOn?.(), motion: !document.body.classList.contains('reduced-motion'), size: size(), zoom: devicePixelRatio, extensions: [...new Set([...document.querySelectorAll('script[src*="/scripts/extensions/third-party/"]')].map(s => { try { return decodeURIComponent(new URL(s.src).pathname.split('/third-party/')[1].split('/')[0]); } catch { return ''; } }).filter(Boolean))], counts: counts() });
            })();
            return 'on';
        },
        disable() { if (!on) return; settle(); summary(); on = false; for (const off of offs.splice(0)) off(); presses = []; looked.clear(); errors.clear(); box?.host.remove(); box = null; },
        isOn: () => on, ask, moment, state: () => ({ on, presses: presses.length, sums: sums.size }),
    };
})();
