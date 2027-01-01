// For an add-on's page in the launcher (addonpages.js): window.desktopPage. Load it first: <script src="_app/page.js"></script>
//   invoke(channel, ...args) → a promise of what api.launcherPage.handle(channel, …) answers
//   onMessage(fn)            → everything from api.launcherPage.send
// The launcher's theme comes as the same CSS variables it uses itself (--bg, --accent, …), also when it changes.
'use strict';
(() => {
    const waiting = new Map(), listeners = new Set(), early = [];
    let n = 0;
    addEventListener('message', e => {
        if (e.source !== parent || !e.data) return;
        const m = e.data;
        if (m.type === 'look') {
            for (const [k, v] of Object.entries(m.vars || {})) document.documentElement.style.setProperty(k, v);
            document.documentElement.lang = m.lang || 'en';
            document.documentElement.dataset.ready = '';
        } else if (m.type === 'answer') {
            const w = waiting.get(m.n); waiting.delete(m.n);
            if (w) { if (m.error !== undefined) w.no(new Error(m.error)); else w.yes(m.value); }
        } else if (m.type === 'message') {
            if (listeners.size) for (const fn of listeners) fn(m.data); else early.push(m.data);
        }
    });
    window.desktopPage = Object.freeze({
        invoke: (channel, ...args) => new Promise((yes, no) => { waiting.set(++n, { yes, no }); parent.postMessage({ type: 'call', n, channel, args }, '*'); }),
        onMessage(fn) { listeners.add(fn); for (const m of early.splice(0)) fn(m); return () => listeners.delete(fn); },
    });
    parent.postMessage({ type: 'hello' }, '*');
})();
