// page/chatwheel.js — the wheel always moves the chat (Batch 49). Goes into the page with page/chatscreen.js (pagekit.js), which turns
// it on. Fox, 2026-12-27: after a reply the wheel stopped short of the end, while a click on "to the end" got there. So: when the wheel
// turned over the chat, there is room that way and nothing moved, the chat is moved from here, and the recorder gets a note of it.
// Batch 55: it went back at once (Fox, 2026-12-28). When no script did that, the scroll box is built anew.
// It only looks: SillyTavern's own scrolling, a box inside a message (thoughts, a text being edited) and whoever stopped the event go first.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.chatwheel) return;

    const WAIT = 130, AGAIN = 40, FRAMES = 3, INNER = 700, LINE = 24, NOTE_EVERY = 20000;
    let on = false, turn = null, helping = false, innerAt = 0, notedAt = -NOTE_EVERY;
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
        if (!path.includes(chat)) return;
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
        if (Math.abs(chat.scrollTop - t.top) >= 1) { helping = false; return; } // (it went by itself)
        if (t.events.some(e => e.defaultPrevented) || room(chat, down) < 2) return;
        const was = chat.scrollTop, before = { top: was, max: chat.scrollHeight - chat.clientHeight };
        const told = watchWriters(chat);
        Element.prototype.scrollTo.call(chat, { top: was + t.by, behavior: 'instant' });
        const went = chat.scrollTop;
        helping = true;
        // (does it stay there? On 2026-12-28 the chat was back at the same place each time)
        setTimeout(() => {
            const by = told(), back = Math.abs(went - was) >= 2 && Math.abs(chat.scrollTop - was) < 2;
            const rebuilt = back && !by.length && on && chat.isConnected && performance.now() - rebuiltAt > 1500;
            if (rebuilt) { rebuiltAt = performance.now(); rebuild(chat, went); }
            if (!back && performance.now() - notedAt < NOTE_EVERY) return;
            if (back && performance.now() - backAt < NOTE_EVERY) return;
            notedAt = performance.now(); if (back) backAt = notedAt;
            const say = held => window.dispatchEvent(new CustomEvent('stdesk:wheel-stuck', { detail: { path: t.path, down, ...before, view: chat.clientHeight, turns: t.n, bounced: t.moved, helped: Math.abs(went - was) >= 1 && !back, back, by, rebuilt, held, seen: document.visibilityState === 'visible', focus: document.hasFocus() } }));
            if (rebuilt) setTimeout(() => say(Math.abs(chat.scrollTop - was) >= 2), 400); else say(undefined);
        }, 180);
    }
    // Who else moves the chat meanwhile: the files of the scripts that do, for the note. (Nobody, and it went back: the browser itself.)
    function watchWriters(chat) {
        const by = new Set(), P = Element.prototype, d = Object.getOwnPropertyDescriptor(P, 'scrollTop'), names = ['scrollTo', 'scroll', 'scrollBy'];
        let ours = true; queueMicrotask(() => { ours = false; });
        const note = () => { if (!ours && by.size < 4) by.add((new Error().stack || '').split('\n').slice(3, 6).map(l => l.match(/\/([^/\s?]+\.js)[^:]*:(\d+)/)).filter(Boolean).map(m => `${m[1]}:${m[2]}`)[0] || 'unknown'); };
        Object.defineProperty(chat, 'scrollTop', { configurable: true, get() { return d.get.call(this); }, set(v) { note(); d.set.call(this, v); } });
        for (const n of names) chat[n] = function (...a) { note(); return P[n].apply(this, a); };
        return () => { delete chat.scrollTop; for (const n of names) delete chat[n]; return [...by]; };
    }
    // The scroll box anew: for one frame the chat is none, so the browser forgets what it thought of its height.
    let rebuiltAt = -1e9, backAt = -NOTE_EVERY;
    function rebuild(chat, to) {
        const was = chat.style.getPropertyValue('overflow'), how = chat.style.getPropertyPriority('overflow');
        chat.style.setProperty('overflow', 'clip', 'important');
        requestAnimationFrame(() => setTimeout(() => {
            if (was) chat.style.setProperty('overflow', was, how); else chat.style.removeProperty('overflow');
            Element.prototype.scrollTo.call(chat, { top: to, behavior: 'instant' });
        }, 0));
    }

    kit.chatwheel = {
        enable() { if (on) return; on = true; window.addEventListener('wheel', onWheel, { passive: true }); },
        disable() { if (!on) return; on = false; turn = null; helping = false; window.removeEventListener('wheel', onWheel); },
        isOn: () => on, helping: () => helping,
    };
})();
