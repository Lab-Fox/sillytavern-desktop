// page/backdrop.js — the background picture can be seen (Batch 38). Goes into the page with page/chatscreen.js (pagekit.js
// readPart), which turns it on. In this layout the chat fills the page, so a theme with a solid chat colour hid the whole
// picture; in plain SillyTavern it shows left and right of the chat.
//
//   sides    with a solid theme the chat's colour lies only behind the text. Can be chosen for every theme
//   clear    how much of the picture shows behind the text, 0 to 85. Not touched: as the theme says
//   sprite   the character's figure (SillyTavern's Expressions) stands in the same place, so it counts too
// One sheet behind chat and text box (#sheld::before) instead of their two colours. Without a picture nothing is changed.
// Both choices stand in SillyTavern's panel for backgrounds; the theme itself is never written to.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.backdrop) return;
    const C = window.__stDesktopChatScreen;
    if (!C?.backdropOf) return;

    const KEY = 'stdesk-chat.backdrop', TINT = '--SmartThemeChatTintColor', GUIDE = 'chat-backdrop';
    const BODY = 'body.stdesk-plus-layout.stdesk-plus-strip:not(.waifuMode)', EDGE = 28;
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    let on = false, hearing = false, offs = [], sheet = null, written = '', choice = { sides: '', clear: null }, row = null, themeObs = null, spriteObs = null, seen = '';

    // (read from where SillyTavern writes them: nothing is measured)
    const tint = () => document.documentElement.style.getPropertyValue(TINT).trim() || getComputedStyle(document.documentElement).getPropertyValue(TINT).trim();
    const picture = () => C.isPicture($('#bg1')?.style.backgroundImage);
    const sprite = () => { const i = $('#expression-image'); return !!i?.getAttribute('src') && $('#expression-holder')?.style.display !== 'none'; };
    const state = () => ({ picture: picture(), sprite: sprite(), solid: C.solidOf(tint()), choice });

    function rules(b) {
        if (!b) return '';
        const wide = b.sides ? `min(100%, calc(var(--stdesk-read-w) + ${EDGE * 2}px))` : '100%', colour = b.solid === null ? `var(${TINT})` : `rgb(from var(${TINT}) r g b / ${b.solid})`;
        return `${BODY} #chat { background-color: transparent; backdrop-filter: none; }
            ${BODY} #form_sheld::before { content: none; }
            ${BODY} #sheld::before { content: ''; position: absolute; z-index: -1; top: 0; bottom: 0; left: 50%; width: ${wide}; translate: -50%; background-color: ${colour}; pointer-events: none; }
            ${BODY}:not(.no-blur) #sheld::before { backdrop-filter: blur(var(--SmartThemeBlurStrength)); }`;
    }
    function apply() {
        if (!on) return;
        const css = rules(C.backdropOf(state()));
        if (css !== written) { sheet.replaceSync(css); written = css; }
        draw();
    }

    // ---- In the panel for backgrounds ----
    const CSS = `
        :host { all: initial; display: block; padding: 10px 12px 11px; border-bottom: 1px solid var(--SmartThemeBorderColor); color: var(--SmartThemeBodyColor); font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.35; }
        :host([hidden]), [hidden] { display: none !important; }
        * { box-sizing: border-box; } button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
        .r { display: flex; align-items: center; gap: 12px; min-height: 34px; } .r > :first-child { flex: 0 0 112px; }
        .seg { display: flex; flex: 1; gap: 5px; } .seg button { flex: 1; min-height: 32px; padding: 0 9px; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); } .seg button:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 16%, transparent); }
        .seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent); box-shadow: inset 0 0 0 1px var(--SmartThemeQuoteColor); }
        input { flex: 1; min-width: 60px; margin: 0; accent-color: var(--SmartThemeQuoteColor); cursor: pointer; } .v { flex: 0 0 38px; text-align: right; font-variant-numeric: tabular-nums; }
        .back { padding: 4px 0; text-decoration: underline; text-underline-offset: 3px; opacity: 0.85; } .back:hover { opacity: 1; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    function save() { try { if (choice.sides || choice.clear !== null) localStorage.setItem(KEY, JSON.stringify(choice)); else localStorage.removeItem(KEY); } catch { /* until the page is loaded again */ } }
    function set(next) { Object.assign(choice, next); save(); apply(); }
    function build() {
        const at = $('#Backgrounds #bg_tabs');
        if (!at || row?.host.isConnected) return;
        const host = el('div'); host.setAttribute('data-stdesk-part', 'backdrop');
        const root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
        const seg = el('div', 'seg'), sides = el('div', 'r'), clear = el('div', 'r'), range = el('input'), v = el('span', 'v'), back = el('button', 'back', Tx('As my theme has it')), label = el('label', '', Tx('Behind the text'));
        const pick = (text, value) => { const b = el('button', '', text); b.type = 'button'; b.dataset.guide = GUIDE; b.addEventListener('click', () => set({ sides: value })); seg.append(b); return b; };
        const yes = pick(Tx('Picture'), 'on'), no = pick(Tx('Chat colour'), 'off');
        seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', Tx('Beside the text'));
        Object.assign(range, { type: 'range', min: 0, max: C.MOST_CLEAR, step: 1, id: 'clear' }); label.htmlFor = 'clear'; range.dataset.guide = back.dataset.guide = GUIDE; back.type = 'button';
        range.addEventListener('input', () => set({ clear: Number(range.value) }));
        back.addEventListener('click', () => set({ sides: '', clear: null }));
        sides.append(el('span', '', Tx('Beside the text')), seg); clear.append(label, range, v); root.append(el('style', '', CSS), sides, clear, back);
        at.before(host); row = { host, yes, no, range, v, back };
    }
    function draw() {
        build(); if (!row) return;
        const s = state(), b = C.backdropOf(s), clear = choice.clear ?? Math.min(C.MOST_CLEAR, Math.round((1 - s.solid) * 100));
        if (row.host.hidden !== !s.picture) row.host.hidden = !s.picture;
        if (!s.picture) return;
        row.yes.setAttribute('aria-pressed', String(!!b?.sides)); row.no.setAttribute('aria-pressed', String(!b?.sides));
        if (Number(row.range.value) !== clear) row.range.value = String(clear);
        row.v.textContent = `${clear}%`; row.range.setAttribute('aria-valuetext', Tx('{clear}% of the picture', { clear }));
        row.back.hidden = !choice.sides && choice.clear === null;
    }

    function hear() {
        if (!on) return;
        const c = getCtx(), src = c?.eventSource, T = c?.eventTypes || c?.event_types;
        if (!hearing && src && T) {
            hearing = true;
            const listen = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
            listen(T.BACKGROUND_CHANGED, apply); listen(T.SETTINGS_LOADED, apply); listen(T.CHAT_CHANGED, apply);
        }
        // (Expressions puts its figure into the page while SillyTavern starts)
        const holder = $('#expression-holder');
        if (holder && !spriteObs) { spriteObs = new MutationObserver(apply); spriteObs.observe(holder, { attributes: true, attributeFilter: ['src', 'style'], subtree: true }); }
        apply();
    }

    kit.backdrop = {
        enable() {
            if (on) { hear(); return; }
            on = true; choice = { sides: '', clear: null };
            try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'); if (p?.sides === 'on' || p?.sides === 'off') choice.sides = p.sides; if (Number.isFinite(p?.clear)) choice.clear = p.clear; } catch { /* as on the first day */ }
            sheet = new CSSStyleSheet(); written = '';
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            // A theme writes its colours into the page's own style; so do many others, so only a changed colour counts.
            seen = tint();
            themeObs = new MutationObserver(() => { const t = tint(); if (t !== seen) { seen = t; apply(); } });
            themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
            hear();
        },
        refresh: hear,
        disable() {
            if (!on) return;
            on = false; hearing = false;
            for (const off of offs.splice(0)) off();
            themeObs?.disconnect(); spriteObs?.disconnect(); themeObs = spriteObs = null;
            document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); sheet = null;
            row?.host.remove(); row = null;
        },
        // (the page "SillyTavern+": as on the first day)
        reset() { try { localStorage.removeItem(KEY); } catch { /* storage off */ } choice = { sides: '', clear: null }; if (on) apply(); },
        state: () => ({ on, ...state(), now: C.backdropOf(state()) }),
    };
})();
