// page/chatwheel.js — the wheel always moves the chat (Batch 49). Goes into the page with page/chatscreen.js (pagekit.js), which turns
// it on. Fox, 2026-12-27: after a reply the wheel stopped short of the end, while a click on "to the end" got there. So: when the wheel
// turned over the chat, there is room that way and nothing moved, the chat is moved from here, and the recorder gets a note of it.
// Batch 55: it went back at once (Fox, 2026-12-28). When no script did that, the scroll box is built anew. Also when it stood there
// at first and only the next turn of the wheel took it back.
// Batch 96 (Fox's notes of 2027-01-02, after changing the width): a new scroll box didn't help, and it stood at the same 79 pixels with
// three different lengths of the chat. So the browser's own scrolling keeps an old end for as long as the page lives, while a position set
// from here stays. From then on the wheel over the chat is ours ("own"): the browser doesn't get it, and has nothing to take back.
// It only looks: SillyTavern's own scrolling, a box inside a message (thoughts, a text being edited) and whoever stopped the event go first.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.chatwheel) return;

    const WAIT = 130, AGAIN = 40, FRAMES = 3, INNER = 700, LINE = 24, NOTE_EVERY = 20000, WATCH = 10000;
    let on = false, turn = null, helping = false, last = null, innerAt = 0, notedAt = -NOTE_EVERY, times = 0;
    const chatOf = () => document.querySelector('#chat');
    const room = (e, down) => (down ? e.scrollHeight - e.clientHeight - e.scrollTop : e.scrollTop);
    const scrolls = e => /auto|scroll|overlay/.test(getComputedStyle(e).overflowY);
    // The box between the mouse and the chat that takes the wheel itself
    function inner(path, chat, down) {
        for (const e of path) {
            if (e === chat) return null;
            // (less than a line to scroll, as in a block of code a little too high: nobody means that one, but the browser gives it the
            // wheel, and keeps giving until the hand rests)
            if (e.nodeType !== 1 || e.scrollHeight < e.clientHeight + LINE || !scrolls(e)) continue;
            // (at its own end it hands the wheel on, unless it says that it doesn't)
            if (room(e, down) >= 1 || getComputedStyle(e).overscrollBehaviorY !== 'auto') return e;
        }
        return null;
    }
    const pixels = (e, chat) => e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? chat.clientHeight : 1);

    function onWheel(e) {
        const chat = chatOf();
        if (!chat || e.ctrlKey || e.shiftKey || e.altKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const path = e.composedPath(), down = e.deltaY > 0;
        if (!path.includes(chat) || (own && e.defaultPrevented)) return;
        if (inner(path, chat, down)) { innerAt = performance.now(); turn = null; return; }
        // (the browser keeps the wheel for the box it began in, until the hand rests)
        if (performance.now() - innerAt < INNER) { innerAt = performance.now(); return; }
        if (room(chat, down) < 2 || !scrolls(chat)) { turn = null; return; }
        if (turn && turn.down !== down) turn = null;
        if (!turn) {
            const t = turn = { chat, down, top: chat.scrollTop, by: 0, n: 0, moved: false, path, events: [] };
            const from = performance.now(); let frames = 0;
            const look = () => { if (turn !== t) return; if (chat.scrollTop !== t.top) t.moved = true; if (++frames >= (helping ? 2 : FRAMES) && performance.now() - from >= (helping ? AGAIN : WAIT)) { turn = null; judge(t); } else requestAnimationFrame(look); };
            requestAnimationFrame(look);
        }
        turn.by += pixels(e, chat); turn.n++; turn.events.push(e);
    }
    function judge(t) {
        const { chat, down } = t;
        if (!on || !chat.isConnected) return;
        const mine = last; last = null;
        // (it stuck before, and now the wheel moved it the wrong way)
        if (times && (down ? t.top - chat.scrollTop : chat.scrollTop - t.top) > 2) { wentBack(t, chat.scrollTop, t.top + t.by, writers()); return; }
        // (moved from here it stood, and this turn took it back to where it was held before)
        if (mine && mine.chat === chat && mine.down === down && performance.now() - mine.at < WATCH && Math.abs(chat.scrollTop - mine.was) < 2) { wentBack(t, mine.was, mine.went + t.by, writers()); return; }
        stopWatching();
        if (Math.abs(chat.scrollTop - t.top) >= 1) { helping = false; return; } // (it went by itself)
        if (t.events.some(e => e.defaultPrevented) || room(chat, down) < 2) return;
        const was = chat.scrollTop, max = chat.scrollHeight - chat.clientHeight;
        watchWriters(chat);
        Element.prototype.scrollTo.call(chat, { top: was + t.by, behavior: 'instant' });
        const went = chat.scrollTop, help = Math.abs(went - was) >= 2 ? { chat, down, was, went, at: performance.now() } : null;
        helping = true; last = help; times++;
        if (help) { takeOver(chat, times > 1 ? Infinity : REST); own.to = went; own.t = t; }
        // (does it stay there? On 2026-12-28 the chat was back at the same place each time)
        setTimeout(() => {
            if (last !== help || !on || !chat.isConnected) return; // (another turn came meanwhile: that one looks)
            if (help && Math.abs(chat.scrollTop - was) < 2) { last = null; wentBack(t, was, went, writers()); return; }
            if (performance.now() - notedAt < NOTE_EVERY) return;
            notedAt = performance.now(); say(t, { top: was, max, helped: Math.abs(went - was) >= 1, back: false, by: writers() });
        }, 180);
    }
    // It is where it was held before. No script did that: the browser goes by an old height, so it doesn't get the wheel any more.
    function wentBack(t, was, to, by) {
        const { chat } = t, max = chat.scrollHeight - chat.clientHeight, mine = !by.length;
        stopWatching(); helping = true; times++;
        if (mine) { takeOver(chat, Infinity); Element.prototype.scrollTo.call(chat, { top: to, behavior: 'instant' }); }
        if (performance.now() - backAt < NOTE_EVERY) return;
        notedAt = backAt = performance.now();
        const about = { top: was, max, helped: false, back: true, by, own: mine };
        if (mine) setTimeout(() => say(t, { ...about, held: Math.abs(chat.scrollTop - was) >= 2 }), 400); else say(t, about);
    }
    const say = (t, about) => window.dispatchEvent(new CustomEvent('stdesk:wheel-stuck', { detail: { path: t.path, down: t.down, view: t.chat.clientHeight, turns: t.n, bounced: t.moved, resized: sizedAt ? Math.round(performance.now() - sizedAt) : undefined, tops: [...t.chat.children].filter(e => e.classList.contains('mes')).slice(-6).map(e => e.offsetTop), ...about, seen: document.visibilityState === 'visible', focus: document.hasFocus() } }));
    // Who else moves the chat meanwhile: the files of the scripts that do, for the note. (Nobody, and it went back: the browser itself.)
    // One at a time, for WATCH at most. What page/smooth.js has put on the chat goes on working below it, and is there again afterwards.
    let watching = null;
    const writers = () => (watching ? [...watching.by] : []), stopWatching = () => { watching?.stop(); watching = null; };
    function watchWriters(chat) {
        stopWatching();
        const by = new Set(), P = Element.prototype, names = ['scrollTop', 'scrollTo', 'scroll', 'scrollBy'], had = new Map(names.map(n => [n, Object.getOwnPropertyDescriptor(chat, n)])), ours = new Map();
        const top = had.get('scrollTop') || Object.getOwnPropertyDescriptor(P, 'scrollTop');
        const note = () => { if (by.size < 4) by.add((new Error().stack || '').split('\n').slice(3, 6).map(l => l.match(/\/([^/\s?]+\.js)[^:]*:(\d+)/)).filter(Boolean).map(m => `${m[1]}:${m[2]}`)[0] || 'unknown'); };
        const put = (n, what) => { Object.defineProperty(chat, n, { configurable: true, ...what }); ours.set(n, Object.getOwnPropertyDescriptor(chat, n)); };
        put('scrollTop', { get() { return top.get.call(this); }, set(v) { note(); top.set.call(this, v); } });
        for (const n of names.slice(1)) put(n, { writable: true, value: function (...a) { note(); return (had.get(n)?.value || P[n]).apply(this, a); } });
        const timer = setTimeout(stopWatching, WATCH);
        watching = { by, stop() {
            clearTimeout(timer);
            for (const [n, was] of had) {
                const now = Object.getOwnPropertyDescriptor(chat, n), mine = ours.get(n);
                if (!now || now.set !== mine.set || now.value !== mine.value) continue; // (somebody else changed it meanwhile: theirs stays)
                delete chat[n]; if (was) Object.defineProperty(chat, n, was);
            }
        } };
    }
    // The wheel over the chat is ours: a listener the browser has to wait for, only while it is needed. Boxes inside a message, Ctrl and
    // whoever stopped the event go first here too. The chat glides to where the turns add up.
    const REST = 1500;
    let backAt = -NOTE_EVERY, own = null, sizes = null, sizedAt = 0;
    const gives = () => { if (!own) return; cancelAnimationFrame(own.raf); own.chat.removeEventListener('wheel', onOwn, { capture: false }); own = null; };
    function takeOver(chat, rest) {
        if (own?.chat === chat) { own.rest = Math.max(own.rest, rest); return; }
        gives();
        own = { chat, rest, at: performance.now(), to: null, raf: 0, t: null };
        chat.addEventListener('wheel', onOwn, { passive: false });
    }
    function onOwn(e) {
        const { chat } = own || {};
        if (!on || !chat?.isConnected) { gives(); return; }
        const now = performance.now();
        if (now - own.at > own.rest) { gives(); return; } // (once only, and the hand rested: the browser may try again)
        if (e.defaultPrevented || !e.cancelable || e.ctrlKey || e.shiftKey || e.altKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const down = e.deltaY > 0;
        if (inner(e.composedPath(), chat, down) || !scrolls(chat)) return;
        own.at = now;
        // (a script puts the chat back each time: that one has its reasons, and the note names it)
        const by = own.t && own.to !== null && !own.raf && Math.abs(chat.scrollTop - own.to) > 2 ? writers() : [];
        if (by.length) { const { t, to } = own; gives(); stopWatching(); last = null; if (now - backAt > NOTE_EVERY) { notedAt = backAt = now; say(t, { top: Math.round(chat.scrollTop), max: chat.scrollHeight - chat.clientHeight, helped: false, back: true, by, own: false, went: to }); } return; }
        const max = chat.scrollHeight - chat.clientHeight, from = own.raf ? own.to : chat.scrollTop, to = Math.max(0, Math.min(max, from + pixels(e, chat)));
        e.preventDefault(); turn = null;
        own.to = to;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { Element.prototype.scrollTo.call(chat, { top: to, behavior: 'instant' }); return; }
        if (!own.raf) { own.seen = chat.scrollTop; own.raf = requestAnimationFrame(glide); }
    }
    function glide() {
        if (!own) return;
        own.raf = 0;
        const { chat, to } = own, at = chat.scrollTop, left = to - at;
        if (!chat.isConnected || Math.abs(at - own.seen) > 2) return; // (somebody else moved it: theirs stands)
        const next = Math.abs(left) < 2 ? to : at + left * 0.35;
        Element.prototype.scrollTo.call(chat, { top: next, behavior: 'instant' });
        own.seen = chat.scrollTop;
        if (next !== to && own.seen !== at) own.raf = requestAnimationFrame(glide);
    }
    function watchSize() {
        const chat = chatOf(); if (!chat || typeof ResizeObserver !== 'function') return;
        let first = true, was = 0;
        sizes = new ResizeObserver(([x]) => { const w = Math.round(x.contentRect.width); if (!first && w !== was) sizedAt = performance.now(); first = false; was = w; });
        sizes.observe(chat);
    }

    kit.chatwheel = {
        enable() { if (on) return; on = true; window.addEventListener('wheel', onWheel, { passive: true }); watchSize(); },
        disable() { if (!on) return; on = false; turn = null; helping = false; last = null; times = 0; gives(); sizes?.disconnect(); sizes = null; stopWatching(); window.removeEventListener('wheel', onWheel); },
        isOn: () => on, helping: () => helping, own: () => (own ? own.rest : 0),
    };
})();
