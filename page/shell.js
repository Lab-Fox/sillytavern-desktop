// What all page parts share: one Escape, one window at a time, one look.
// Put into every SillyTavern page with the first part (pagekit.js partCode).
// Parts stay on their own inside; here is only what they must agree on:
//   kit.esc.register(id, priority, fn, busy)  fn closes its topmost thing, true when it did.
//                                       The priority follows the z-index: what is on top goes first.
//                                       busy() true: something unfinished is in it.
//   kit.opening(id)                     called before a window opens: the others go. false: one
//                                       of them is busy, don't open
//   kit.editorFind(replace)             Ctrl+F / Ctrl+H with the prompt editor or the graph in use: true,
//                                       it searches there
//   kit.dialogOpen()                    a dialog of SillyTavern stands over the page: nothing opens behind it
//   kit.holdFocus(root, ms)             SillyTavern gives the message box the focus a moment after a chat
//                                       opened: root keeps it, unless the user clicks. Gives stop()
//   kit.shadow(host)                    a shadow root with the common font, scrollbars and focus ring
(() => {
    if (window.__stDesktopShell) return;
    // Windows that never stand side by side. (The graph, the text editor and the tutorial
    // open some of them from inside: they stay out of it. Focus isn't a window.)
    const WINDOWS = ['prompteditor', 'presets', 'params', 'plus-keys', 'plus-find', 'chatfind', 'layout-inspector', 'layout-menu', 'chat-menu', 'wheel-customizer', 'wheel-open'];
    const LOOK = `
        /* The background of windows and menus: the theme's colour, on a ground that lets nothing shine through (dark under light letters, light under dark ones). */
        :host { --stdesk-solid: linear-gradient(var(--SmartThemeBlurTintColor, #1f232c), var(--SmartThemeBlurTintColor, #1f232c)), oklch(from var(--SmartThemeBodyColor, #e8ebf0) clamp(0.17, (0.6 - l) * 1000, 0.97) 0 0); }
        :host { font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif); }
        button, input, select, textarea { font-family: inherit; }
        *, :host { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--SmartThemeBodyColor, #dcdcd2) 28%, transparent) transparent; }
        @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
        :host-context(.reduced-motion) *, :host-context(.reduced-motion) *::before, :host-context(.reduced-motion) *::after { animation: none !important; transition: none !important; } /* (never a tiny duration: then everything has a transition, and what appears on hover comes too late for a click) */
        :where(button, a, summary, [role="button"], input[type="checkbox"], input[type="radio"], input[type="range"]):focus-visible { outline: 2px solid var(--SmartThemeQuoteColor, #e18a24); outline-offset: 1px; }
    `;
    let sheet = null;
    const look = () => {
        if (!sheet && typeof CSSStyleSheet === 'function') { try { sheet = new CSSStyleSheet(); sheet.replaceSync(LOOK); } catch { sheet = null; } }
        return sheet;
    };
    const entries = new Map(); // id → { priority, fn }
    const asking = () => !!document.documentElement?.classList?.contains('stdesk-guide-ask');
    window.addEventListener?.('keydown', e => {
        if (e.key !== 'Escape' || asking()) return;
        for (const item of [...entries.values()].sort((a, b) => b.priority - a.priority)) {
            try {
                if (item.fn(e) === true) { e.preventDefault(); e.stopImmediatePropagation(); return; }
            } catch { /* that part is broken: the next one */ }
        }
    }, true);
    window.__stDesktopShell = {
        esc: {
            register(id, priority, fn, busy) { entries.set(id, { priority, fn, busy }); },
            unregister(id) { entries.delete(id); },
        },
        // Closes every other window, with all it has open (a menu, then itself). A name being
        // typed or a half-made wheel isn't thrown away for it: then nothing happens.
        opening(id) {
            if (!WINDOWS.includes(id)) return true;
            const busy = other => { try { return other !== id && entries.get(other)?.busy?.() === true; } catch { return false; } };
            if (WINDOWS.some(busy)) return false;
            for (const other of WINDOWS) {
                const item = other !== id && entries.get(other);
                for (let k = 0; item && k < 6; k++) { try { if (item.fn(null) !== true) break; } catch { break; } }
            }
            return true;
        },
        dialogOpen: () => !!document.querySelector('dialog:modal'),
        holdFocus(root, ms) {
            let last = root.activeElement;
            const stop = () => { clearTimeout(timer); root.removeEventListener('focusin', inside); document.removeEventListener('focusin', taken, true); window.removeEventListener('pointerdown', click, true); };
            const inside = e => { last = e.target; };
            const taken = e => { if (e.target?.id === 'send_textarea' && last?.isConnected) last.focus({ preventScroll: true }); };
            const click = e => { if (!e.composedPath().includes(root)) stop(); };
            const timer = setTimeout(stop, ms);
            root.addEventListener('focusin', inside);
            document.addEventListener('focusin', taken, true);
            window.addEventListener('pointerdown', click, true);
            return stop;
        },
        editorFind(replace = false) {
            let at = document.activeElement;
            while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
            const editor = at?.closest?.('.cm-editor, [data-stdesk-ide-editor]');
            if (editor) { editor.dispatchEvent(new CustomEvent('stdesk:ide-find', { bubbles: true, composed: true, detail: { replace: !!replace } })); return true; }
            if (!document.body.classList.contains('stdesk-nodestudio-open')) return false;
            window.dispatchEvent(new CustomEvent('stdesk:nodestudio-shortcut', { detail: { action: replace ? 'hideSockets' : 'search' } }));
            return true;
        },
        shadow(host) {
            const root = host.attachShadow({ mode: 'open' }), s = look();
            // (:where weighs nothing: a part's own outline wins)
            if (s) { try { root.adoptedStyleSheets = [...(root.adoptedStyleSheets || []), s]; } catch { /* its own font then */ } }
            return root;
        },
    };
})();
