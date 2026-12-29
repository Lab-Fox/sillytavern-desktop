// page/wheel.js — SillyTavern+ Batch 17C: Hold-RMB Customizable Radial Pie Wheel.
// Quick right-click leaves Electron's native context menu (spellcheck, copy/paste,
// Writing Helper, Inspect) 100% untouched. Holding RMB >= holdMs opens a dark-glass
// SVG radial pie wheel centered on the cursor; releasing over a wedge runs its action
// and suppresses only that release's native context menu. Persisted in plus/wheel.json.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.wheel) return;

    const PART = 'wheel';
    const HOST_ATTR = 'data-stdesk-part';
    const OPEN_BODY_CLASS = 'stdesk-wheel-open';
    const WHEEL_SIZE = 308;
    const HALF = WHEEL_SIZE / 2;
    const R_IN = 46;
    const R_OUT = 144;
    const R_LABEL = 96;

    const DRAWER_MAP = {
        characters: '#right-nav-panel',
        persona: '#PersonaManagement',
        connection: '#rm_api_block',
        presets: '#left-nav-panel',
        formatting: '#AdvancedFormatting',
        lorebooks: '#WorldInfo',
        extensions: '#rm_extensions_block',
        background: '#Backgrounds',
        settings: '#user-settings-block',
    };

    const ACTION_CATALOG = [
        { id: 'find', label: Nx('Search'), icon: 'fa-magnifying-glass', group: Nx('Quick Actions') },
        { id: 'chatSearch', label: Nx('Words in chat'), icon: 'fa-search', group: Nx('Quick Actions') },
        { id: 'presetPicker', label: Nx('Presets'), icon: 'fa-sliders', group: Nx('Quick Actions') },
        { id: 'promptStudio', label: Nx('Prompts'), icon: 'fa-diagram-project', group: Nx('Quick Actions') },
        { id: 'scrollOrZen', label: Nx('End / Focus'), icon: 'fa-arrows-up-down', group: Nx('Quick Actions') },
        { id: 'zen', label: Nx('Focus'), icon: 'fa-expand', group: Nx('Quick Actions') },
        { id: 'contextInspector', label: Nx('Context'), icon: 'fa-gauge-high', group: Nx('Quick Actions') },
        { id: 'askMode', label: Nx('Ask Mode'), icon: 'fa-circle-question', group: Nx('Quick Actions') },
        { id: 'newChat', label: Nx('New Chat'), icon: 'fa-plus', group: Nx('Quick Actions') },
        { id: 'wheelCustom', label: Nx('Edit Wheel'), icon: 'fa-gear', group: Nx('Quick Actions') },
        { id: 'characters', label: Nx('Characters'), icon: 'fa-address-book', group: Nx('Drawers') },
        { id: 'persona', label: Nx('Persona'), icon: 'fa-face-smile', group: Nx('Drawers') },
        { id: 'connection', label: Nx('Connection'), icon: 'fa-plug-circle-exclamation', group: Nx('Drawers') },
        { id: 'presets', label: Nx('AI Config'), icon: 'fa-sliders', group: Nx('Drawers') },
        { id: 'formatting', label: Nx('Formatting'), icon: 'fa-font', group: Nx('Drawers') },
        { id: 'lorebooks', label: Nx('Lorebooks'), icon: 'fa-book-atlas', group: Nx('Drawers') },
        { id: 'extensions', label: Nx('Extensions'), icon: 'fa-cubes', group: Nx('Drawers') },
        { id: 'background', label: Nx('Background'), icon: 'fa-panorama', group: Nx('Drawers') },
        { id: 'settings', label: Nx('Settings'), icon: 'fa-user-gear', group: Nx('Drawers') },
        { id: 'switchPreset', label: Nx('Use Preset'), icon: 'fa-star', group: Nx('Switch / Insert'), needsArg: true, argHint: Tx('Exact preset name') },
        { id: 'switchPersona', label: Nx('Use Persona'), icon: 'fa-user', group: Nx('Switch / Insert'), needsArg: true, argHint: Tx('Persona name') },
        { id: 'switchProfile', label: Nx('Use Profile'), icon: 'fa-plug', group: Nx('Switch / Insert'), needsArg: true, argHint: Tx('Connection profile name') },
        { id: 'toggleLorebook', label: Nx('Toggle Lore'), icon: 'fa-book', group: Nx('Switch / Insert'), needsArg: true, argHint: Tx('Lorebook name') },
        { id: 'insertCommand', label: Nx('Insert /cmd'), icon: 'fa-terminal', group: Nx('Switch / Insert'), needsArg: true, argHint: '/command text (never auto-sent)' },
        { id: 'empty', label: Nx('Empty'), icon: 'fa-ban', group: Nx('Other') },
    ];
    const ACTION_BY_ID = new Map(ACTION_CATALOG.map(a => [a.id, a]));

    const ICON_CHOICES = [
        ['fa-magnifying-glass', Tx('Search')],
        ['fa-search', Tx('Magnifier')],
        ['fa-sliders', Tx('Sliders')],
        ['fa-diagram-project', Tx('Nodes')],
        ['fa-arrows-up-down', Tx('Scroll / Focus')],
        ['fa-expand', Tx('Expand / Focus')],
        ['fa-gauge-high', Tx('Gauge / Tokens')],
        ['fa-filter', Tx('Filter')],
        ['fa-circle-question', Tx('Question / Ask')],
        ['fa-address-book', Tx('Characters')],
        ['fa-face-smile', Tx('Persona')],
        ['fa-plug-circle-exclamation', Tx('Connection')],
        ['fa-font', Tx('Formatting')],
        ['fa-book-atlas', Tx('Lorebooks')],
        ['fa-cubes', Tx('Extensions')],
        ['fa-panorama', Tx('Background')],
        ['fa-user-gear', Tx('Settings')],
        ['fa-wand-magic-sparkles', Tx('Magic')],
        ['fa-plus', Tx('Plus / New')],
        ['fa-star', Tx('Star')],
        ['fa-terminal', Tx('Terminal')],
        ['fa-gear', Tx('Gear')],
        ['fa-ban', Tx('Empty')],
    ];

    const DEFAULT_CFG = {
        sliceCount: 8,
        holdMs: 220,
        deadzonePx: 28,
        allowInInputs: false,
        slices: [
            { action: 'find', label: 'Search', icon: 'fa-magnifying-glass', arg: '' },
            { action: 'chatSearch', label: 'Words in chat', icon: 'fa-search', arg: '' },
            { action: 'presetPicker', label: 'Presets', icon: 'fa-sliders', arg: '' },
            { action: 'promptStudio', label: 'Prompts', icon: 'fa-diagram-project', arg: '' },
            { action: 'scrollOrZen', label: 'End / Focus', icon: 'fa-arrows-up-down', arg: '' },
            { action: 'lorebooks', label: 'Lorebooks', icon: 'fa-book-atlas', arg: '' },
            { action: 'askMode', label: 'Ask Mode', icon: 'fa-circle-question', arg: '' },
            { action: 'characters', label: 'Characters', icon: 'fa-address-book', arg: '' },
        ],
    };

    // ---- Pure geometry helpers (exported on _helpers for unit tests) ----
    function angleToSlice(dx, dy, count, deadzonePx = 28) {
        if (!count || count < 1) return -1;
        if (Math.hypot(dx, dy) < deadzonePx) return -1;
        const step = (Math.PI * 2) / count;
        let a = Math.atan2(dy, dx) + Math.PI / 2 + step / 2;
        a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        return Math.floor(a / step) % count;
    }

    function polar(cx, cy, r, deg) {
        const rad = ((deg - 90) * Math.PI) / 180;
        return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
    }

    function sectorPath(cx, cy, rIn, rOut, startDeg, endDeg) {
        const [x1, y1] = polar(cx, cy, rOut, startDeg);
        const [x2, y2] = polar(cx, cy, rOut, endDeg);
        const [x3, y3] = polar(cx, cy, rIn, endDeg);
        const [x4, y4] = polar(cx, cy, rIn, startDeg);
        const large = endDeg - startDeg > 180 ? 1 : 0;
        const f = n => n.toFixed(2);
        return `M ${f(x1)} ${f(y1)} A ${rOut} ${rOut} 0 ${large} 1 ${f(x2)} ${f(y2)} L ${f(x3)} ${f(y3)} A ${rIn} ${rIn} 0 ${large} 0 ${f(x4)} ${f(y4)} Z`;
    }

    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5080;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 14px);
            line-height: 1.3;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .wheel-wrap {
            position: fixed;
            width: ${WHEEL_SIZE}px;
            height: ${WHEEL_SIZE}px;
            transform: translate(-50%, -50%) scale(0.9);
            opacity: 0;
            pointer-events: auto;
            transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1), opacity 110ms ease;
            filter: drop-shadow(0 14px 34px rgba(0, 0, 0, 0.65));
        }
        .wheel-wrap.open {
            transform: translate(-50%, -50%) scale(1);
            opacity: 1;
        }
        .wheel-svg {
            width: 100%;
            height: 100%;
            display: block;
            overflow: visible;
        }
        .wheel-halo {
            fill: rgba(14, 16, 22, 0.42);
            stroke: var(--SmartThemeBorderColor, rgba(255, 255, 255, 0.16));
            stroke-width: 1;
        }
        .wedge {
            fill: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(24, 26, 34, 0.94)) 92%, #000);
            stroke: var(--SmartThemeBorderColor, rgba(255, 255, 255, 0.18));
            stroke-width: 1.1;
            transition: fill 80ms ease, stroke 80ms ease;
            cursor: pointer;
        }
        .wedge.empty { opacity: 0.48; }
        .wedge.active {
            fill: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 24%, var(--SmartThemeBlurTintColor, rgba(26, 28, 36, 0.96)));
            stroke: var(--SmartThemeQuoteColor, #e18a24);
            stroke-width: 1.8;
        }
        .hub-circle {
            fill: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(18, 20, 26, 0.96)) 96%, #000);
            stroke: var(--SmartThemeBorderColor, rgba(255, 255, 255, 0.25));
            stroke-width: 1.4;
        }
        .hub-circle.active {
            stroke: var(--SmartThemeQuoteColor, #e18a24);
        }
        .slice-lbl {
            position: absolute;
            transform: translate(-50%, -50%);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            width: 74px;
            text-align: center;
            pointer-events: none;
            color: var(--SmartThemeBodyColor, #e8ebf0);
            opacity: 0.88;
            transition: color 80ms ease, opacity 80ms ease, transform 80ms ease;
        }
        .slice-lbl.empty { opacity: 0.35; }
        .slice-lbl.active {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #e18a24);
            transform: translate(-50%, -50%) scale(1.06);
        }
        .slice-lbl i { font-size: 16px; }
        .slice-lbl span {
            font-size: 11px;
            font-weight: 600;
            max-width: 74px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .hub-content {
            position: absolute;
            left: 50%;
            top: 50%;
            transform: translate(-50%, -50%);
            width: 74px;
            height: 74px;
            border-radius: 50%;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            text-align: center;
            pointer-events: none;
            padding: 4px;
        }
        .hub-icon { font-size: 14px; color: var(--SmartThemeQuoteColor, #e18a24); }
        .hub-text {
            font-size: 10.5px;
            font-weight: 700;
            max-width: 68px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            opacity: 0.92;
        }
        .hub-sub { font-size: 9.5px; opacity: 0.85; }
        .wheel-gear {
            position: absolute;
            left: 50%;
            top: calc(100% + 6px);
            transform: translateX(-50%);
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 3px 10px;
            border-radius: 999px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(20, 22, 28, 0.94)) 94%, #000);
            font-size: 11.5px;
            opacity: 0.88;
            white-space: nowrap;
        }
        .wheel-gear:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); }

        /* Customizer Modal */
        .wc-backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            background: rgba(0, 0, 0, 0.5);
            pointer-events: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 14px;
            z-index: 5090;
        }
        .wc-dialog {
            width: min(740px, 100%);
            max-height: min(88vh, 690px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 12px;
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 96%, #000));
            box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
            overflow: hidden;
        }
        .wc-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 11px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
            font-weight: 700;
            font-size: 14.5px;
        }
        .wc-close {
            width: 26px;
            height: 26px;
            border-radius: 6px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 0.8;
        }
        .wc-close:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .wc-body {
            padding: 12px 14px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .wc-top {
            display: flex;
            flex-wrap: wrap;
            gap: 14px;
            align-items: center;
        }
        .wc-preview-box {
            flex: 0 0 210px;
            height: 210px;
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 10px;
            background: rgba(0, 0, 0, 0.22);
        }
        .wc-preview-inner {
            position: relative;
            width: ${WHEEL_SIZE}px;
            height: ${WHEEL_SIZE}px;
            transform: scale(0.64);
            transform-origin: center center;
            flex: 0 0 auto;
        }
        .wc-controls {
            flex: 1 1 260px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .wc-row {
            display: grid;
            grid-template-columns: 118px 1fr;
            align-items: center;
            gap: 8px;
            font-size: 13px;
        }
        .wc-seg { display: inline-flex; gap: 5px; }
        .wc-seg-btn {
            padding: 4px 12px;
            border-radius: 6px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            font-size: 12.5px;
        }
        .wc-seg-btn.on {
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: rgba(225, 138, 36, 0.22);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            font-weight: 700;
        }
        .wc-range-wrap { display: flex; align-items: center; gap: 8px; }
        .wc-range { flex: 1 1 auto; accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .wc-val { width: 52px; text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; opacity: 0.82; }
        .wc-chk { display: flex; align-items: center; gap: 7px; font-size: 12.5px; cursor: pointer; }
        .wc-chk input { accent-color: var(--SmartThemeQuoteColor, #e18a24); }
        .wc-sec-title {
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            opacity: 0.72;
        }
        .wc-slices {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .wc-srow {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            padding: 6px 8px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 8px;
            background: rgba(255, 255, 255, 0.03);
        }
        .wc-snum {
            width: 22px;
            height: 22px;
            border-radius: 50%;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 11.5px;
            font-weight: 700;
            flex: 0 0 auto;
        }
        .wc-move {
            width: 22px;
            height: 24px;
            border-radius: 5px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 10.5px;
            opacity: 0.8;
        }
        .wc-move:hover:not(:disabled) { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .wc-move:disabled { opacity: 0.3; cursor: default; }
        .wc-sel, .wc-inp {
            height: 28px;
            padding: 0 7px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            border-radius: 6px;
            background-color: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1e2128) 92%, var(--SmartThemeBodyColor, #e8ebf0) 8%);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            color-scheme: dark light;
            font-size: 12.5px;
            outline: none;
        }
        .wc-sel option, .wc-sel optgroup {
            background-color: var(--SmartThemeBlurTintColor, #1e2128);
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .wc-sel:focus, .wc-inp:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .wc-sel.act { flex: 1 1 140px; min-width: 130px; }
        .wc-inp.lbl { flex: 1 1 110px; min-width: 95px; }
        .wc-sel.ico { flex: 0 1 120px; min-width: 105px; }
        .wc-inp.arg { flex: 1 1 100%; margin-left: 78px; }
        .wc-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 10px 14px;
            border-top: 1px solid var(--SmartThemeBorderColor, #444);
        }
        .wc-btns { display: flex; gap: 8px; }
        .wc-btn {
            padding: 5px 12px;
            border-radius: 7px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            font-size: 13px;
        }
        .wc-btn:hover { background: rgba(255, 255, 255, 0.1); }
        .wc-btn.primary {
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: rgba(225, 138, 36, 0.22);
            font-weight: 600;
        }
        .wheel-toast {
            position: fixed;
            left: 50vw;
            top: calc(100dvh - 24px);
            transform: translate(-50%, -100%);
            padding: 8px 14px;
            border-radius: 999px;
            background: #1f232c;
            border: 1px solid #e18a24;
            color: #eef1f7;
            font-size: 12.5px;
            font-weight: 600;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
            pointer-events: none;
            z-index: 6;
        }

        @media (prefers-reduced-motion: reduce) {
            .wheel-wrap, .wedge, .slice-lbl { transition: none !important; }
        }
    `;

    // ---- State ----
    let on = false;
    let built = false;
    let host = null;
    let root = null;
    let ui = null;
    let cfg = structuredClone(DEFAULT_CFG);

    let armed = null; // { startX, startY, timer }
    let wheelOpen = false;
    let wheelX = 0;
    let wheelY = 0;
    let hoveredIdx = -1;
    let suppressContextUntil = 0;
    let customizerOpen = false;
    let draftCfg = null;

    const winListeners = [];
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function svgEl(tag, attrs = {}) {
        const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
        return n;
    }

    function addFaLinks(r) {
        const fa = el('link'); fa.rel = 'stylesheet'; fa.href = '/css/fontawesome.min.css';
        const fas = el('link'); fas.rel = 'stylesheet'; fas.href = '/css/solid.min.css';
        r.append(fa, fas);
    }

    async function callStore(op, ...args) {
        const fn = window.__stDesktopPlus?.wheel;
        if (typeof fn !== 'function') return null;
        try { return await fn(op, ...args); } catch { return null; }
    }

    function isEditableTarget(target) {
        if (!target || target.nodeType !== 1) return false;
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        return target.isContentEditable === true || Boolean(target.closest?.('[contenteditable="true"]'));
    }

    function shouldSkipRmb(e) {
        if (!on || customizerOpen) return true;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return true;
        if (document.querySelector('dialog[open]')) return true;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
        for (const node of path) {
            if (!node || node.nodeType !== 1) continue;
            if (node.hasAttribute?.('data-stdesk-no-wheel')) return true;
            const part = node.getAttribute?.(HOST_ATTR);
            if (part === 'presets' || part === 'plus') return true;
        }
        if (!cfg.allowInInputs && path.some(isEditableTarget)) return true;
        return false;
    }

    function cancelArm() {
        if (armed) {
            clearTimeout(armed.timer);
            armed = null;
        }
    }

    // ---- Wheel Rendering ----
    function renderWheelInto(container, config, activeIdx, interactive = false) {
        container.replaceChildren();
        const count = config.sliceCount || 8;
        const step = 360 / count;
        const gap = count === 8 ? 2.4 : 2.0;

        const svg = svgEl('svg', { class: 'wheel-svg', viewBox: `0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}` });
        svg.append(svgEl('circle', { class: 'wheel-halo', cx: HALF, cy: HALF, r: R_OUT + 4 }));

        const slices = config.slices.slice(0, count);
        const wedges = [];
        const labels = [];

        slices.forEach((s, idx) => {
            const midDeg = idx * step;
            const startDeg = midDeg - step / 2 + gap / 2;
            const endDeg = midDeg + step / 2 - gap / 2;
            const isEmpty = s.action === 'empty';
            const w = svgEl('path', {
                class: 'wedge' + (isEmpty ? ' empty' : '') + (idx === activeIdx ? ' active' : ''),
                d: sectorPath(HALF, HALF, R_IN, R_OUT, startDeg, endDeg),
            });
            w.dataset.idx = String(idx);
            if (interactive) {
                w.setAttribute('data-guide', 'ui-plus-wheel-slice');
                w.addEventListener('click', ev => {
                    ev.stopPropagation();
                    closeWheel();
                    if (!isEmpty) executeSlice(s);
                });
            }
            svg.append(w);
            wedges.push(w);

            const [lx, ly] = polar(HALF, HALF, R_LABEL, midDeg);
            const lbl = el('div', 'slice-lbl' + (isEmpty ? ' empty' : '') + (idx === activeIdx ? ' active' : ''));
            lbl.style.left = `${lx.toFixed(1)}px`;
            lbl.style.top = `${ly.toFixed(1)}px`;
            const ic = el('i', `fa-solid ${s.icon || 'fa-circle'}`);
            ic.setAttribute('aria-hidden', 'true');
            lbl.append(ic, el('span', '', isEmpty ? '—' : Tx(s.label || s.action)));
            labels.push(lbl);
        });

        const hubCircle = svgEl('circle', {
            class: 'hub-circle' + (activeIdx >= 0 ? ' active' : ''),
            cx: HALF, cy: HALF, r: R_IN - 4,
        });
        svg.append(hubCircle);
        container.append(svg, ...labels);

        const hub = el('div', 'hub-content');
        const hubIcon = el('i', 'hub-icon fa-solid fa-xmark');
        hubIcon.setAttribute('aria-hidden', 'true');
        const hubText = el('span', 'hub-text', Tx('Cancel'));
        const hubSub = el('span', 'hub-sub', Tx('Release'));
        hub.append(hubIcon, hubText, hubSub);
        container.append(hub);

        const syncActive = idx => {
            wedges.forEach((w, i) => w.classList.toggle('active', i === idx));
            labels.forEach((l, i) => l.classList.toggle('active', i === idx));
            hubCircle.classList.toggle('active', idx >= 0);
            if (idx >= 0 && slices[idx] && slices[idx].action !== 'empty') {
                hubIcon.className = `hub-icon fa-solid ${slices[idx].icon || 'fa-circle'}`;
                hubText.textContent = Tx(slices[idx].label || slices[idx].action);
                hubSub.textContent = Tx('Release');
            } else {
                hubIcon.className = 'hub-icon fa-solid fa-xmark';
                hubText.textContent = Tx('Cancel');
                hubSub.textContent = Tx('Center');
            }
        };
        syncActive(activeIdx);
        return { syncActive, wedges };
    }

    let wheelSyncFn = null;

    function openAt(x, y) {
        if (!on || !built) return false;
        if (kit.opening?.('wheel-open') === false) return false;
        cancelArm();
        const pad = HALF + 16;
        const bottomPad = HALF + 46;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        wheelX = Math.max(pad, Math.min(vw - pad, Math.round(x)));
        wheelY = Math.max(pad, Math.min(vh - bottomPad, Math.round(y)));
        hoveredIdx = -1;
        wheelOpen = true;
        document.body.classList.add(OPEN_BODY_CLASS);
        ui.wheelWrap.style.left = `${wheelX}px`;
        ui.wheelWrap.style.top = `${wheelY}px`;
        const { syncActive } = renderWheelInto(ui.wheelBody, cfg, -1, true);
        wheelSyncFn = syncActive;
        ui.wheelWrap.hidden = false;
        requestAnimationFrame(() => { if (wheelOpen && ui) ui.wheelWrap.classList.add('open'); });
        return true;
    }

    function closeWheel(keepSuppress = false) {
        cancelArm();
        if (!keepSuppress) suppressContextUntil = 0;
        if (!wheelOpen) return;
        wheelOpen = false;
        hoveredIdx = -1;
        wheelSyncFn = null;
        document.body.classList.remove(OPEN_BODY_CLASS);
        if (ui) {
            ui.wheelWrap.classList.remove('open');
            ui.wheelWrap.hidden = true;
        }
    }

    // ---- Action Execution ----
    function openDrawerSafe(sel) {
        if (!sel) return;
        if (kit.parts.layout?.openDrawer?.(sel)) return;
        const drawer = document.querySelector(sel);
        if (!drawer) return;
        const toggle = drawer.closest('.drawer')?.querySelector('.drawer-toggle');
        const ic = toggle?.querySelector?.('.drawer-icon') || toggle;
        if (ic) ic.click();
    }

    function insertCommandText(text) {
        const clean = String(text || '').trim();
        if (!clean) return;
        const box = document.querySelector('#send_textarea');
        if (!box) return;
        box.focus();
        const snippet = clean.endsWith(' ') ? clean : `${clean} `;
        const prefix = box.value && !/\s$/.test(box.value) ? '\n' : '';
        const ins = prefix + snippet;
        const start = typeof box.selectionStart === 'number' ? box.selectionStart : box.value.length;
        const end = typeof box.selectionEnd === 'number' ? box.selectionEnd : start;
        box.value = box.value.slice(0, start) + ins + box.value.slice(end);
        const caret = start + ins.length;
        try { box.setSelectionRange(caret, caret); } catch { /* ok */ }
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async function executeSlice(slice) {
        if (!slice || !slice.action || slice.action === 'empty') return;
        const act = slice.action;
        const arg = String(slice.arg || '').trim();
        const ctx = getCtx();

        if (act === 'find') { kit.parts.plus?.openFind?.(); return; }
        if (act === 'chatSearch') {
            if (kit.parts.chatfind?.isOn?.()) kit.parts.chatfind.open();
            else kit.parts.plus?.openFind?.({ chat: true });
            return;
        }
        if (act === 'presetPicker') {
            const api = String(ctx?.mainApi || document.querySelector('#main_api')?.value || 'openai');
            const sel = api === 'textgenerationwebui' ? document.querySelector('#settings_preset_textgenerationwebui')
                : api === 'novel' ? document.querySelector('#settings_preset_novel')
                : (api === 'kobold' || api === 'koboldhorde') ? document.querySelector('#settings_preset')
                : document.querySelector('#settings_preset_openai');
            if (sel && kit.parts.presets?.isOn?.()) kit.parts.presets.openFor(sel, null);
            else openDrawerSafe('#left-nav-panel');
            return;
        }
        if (act === 'promptStudio') {
            const curMode = kit.parts.layout?.getCompletionMode?.() || 'all';
            if (curMode === 'text') {
                openDrawerSafe('#left-nav-panel');
                showWheelToast(Tx('The prompt list is for Chat Completion: you are connected with Text Completion.'));
                return;
            }
            if (kit.parts.prompteditor?.canOpen?.()) { kit.parts.prompteditor.open(); return; }
            openDrawerSafe('#left-nav-panel');
            setTimeout(() => {
                kit.intoView(document.querySelector('#completion_prompt_manager'), { block: 'center', gentle: true });
            }, 180);
            return;
        }
        if (act === 'scrollOrZen') {
            const c = document.querySelector('#chat');
            if (c && c.scrollTop + c.clientHeight < c.scrollHeight - 30) {
                try { c.scrollTo({ top: c.scrollHeight, behavior: 'smooth' }); } catch { c.scrollTop = c.scrollHeight; }
            } else {
                kit.parts.layout?.setFocus?.(!kit.parts.layout.isFocus());
            }
            return;
        }
        if (act === 'zen') {
            kit.parts.layout?.setFocus?.(!kit.parts.layout.isFocus());
            return;
        }
        if (act === 'contextInspector') { kit.parts.layout?.openInspector?.(); return; }
        if (act === 'askMode') { await callStore('toggleAsk'); return; }
        if (act === 'wheelCustom') { openCustomizer(); return; }
        if (act === 'newChat') {
            try {
                const mod = await import('/script.js');
                await mod?.doNewChat?.({ deleteCurrentChat: false });
            } catch { /* ignore */ }
            return;
        }
        if (DRAWER_MAP[act]) { openDrawerSafe(DRAWER_MAP[act]); return; }
        if (act === 'switchPreset' && arg) {
            const api = String(ctx?.mainApi || document.querySelector('#main_api')?.value || 'openai');
            const sel = api === 'textgenerationwebui' ? document.querySelector('#settings_preset_textgenerationwebui')
                : api === 'novel' ? document.querySelector('#settings_preset_novel')
                : (api === 'kobold' || api === 'koboldhorde') ? document.querySelector('#settings_preset')
                : document.querySelector('#settings_preset_openai');
            if (sel && kit.parts.presets?.isOn?.()) {
                await kit.parts.presets.selectPresetByName(sel, arg);
            } else if (sel) {
                const opt = [...sel.options].find(o => o.textContent.trim() === arg);
                if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            }
            return;
        }
        if (act === 'switchPersona' && arg) {
            const personas = ctx?.powerUserSettings?.personas || {};
            const entry = Object.entries(personas).find(([k, v]) => k === arg || String(v) === arg);
            if (entry) {
                import('/scripts/personas.js').then(m => m?.setUserAvatar?.(entry[0])).catch(() => {});
            }
            return;
        }
        if (act === 'switchProfile' && arg) {
            const cm = ctx?.extensionSettings?.connectionManager;
            const prof = cm?.profiles?.find(p => p.name === arg || p.id === arg);
            const sel = document.querySelector('#connection_profiles');
            if (prof && sel) { sel.value = prof.id; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            return;
        }
        if (act === 'toggleLorebook' && arg) {
            const sel = document.querySelector('#world_info');
            const opt = sel ? [...sel.options].find(o => o.textContent.trim() === arg) : null;
            if (opt) { opt.selected = !opt.selected; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            return;
        }
        if (act === 'insertCommand' && arg) { insertCommandText(arg); }
    }

    // ---- Pointer & ContextMenu Handlers ----
    function onPointerDown(e) {
        if (e.button !== 2) return;
        if (e.buttons !== 2) return;
        if (shouldSkipRmb(e)) return;
        cancelArm();
        const startX = e.clientX;
        const startY = e.clientY;
        const timer = setTimeout(() => {
            armed = null;
            if (on && !customizerOpen && !document.documentElement.classList.contains('stdesk-guide-ask')) {
                suppressContextUntil = performance.now() + 3000;
                openAt(startX, startY);
            }
        }, cfg.holdMs);
        armed = { startX, startY, timer };
    }

    function onPointerMove(e) {
        if (armed) {
            if (Math.hypot(e.clientX - armed.startX, e.clientY - armed.startY) > 14) cancelArm();
            return;
        }
        if (!wheelOpen) return;
        const nextIdx = angleToSlice(e.clientX - wheelX, e.clientY - wheelY, cfg.sliceCount, cfg.deadzonePx);
        if (nextIdx !== hoveredIdx) {
            hoveredIdx = nextIdx;
            if (wheelSyncFn) wheelSyncFn(hoveredIdx);
        }
    }

    function onPointerUp(e) {
        if (e.button !== 2) return;
        if (armed) {
            // Quick right-click (< holdMs): cancel hold, let native contextmenu run untouched!
            cancelArm();
            return;
        }
        if (!wheelOpen) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (ui?.wheelGear && path.includes(ui.wheelGear)) {
            suppressContextUntil = performance.now() + 450;
            closeWheel(true);
            openCustomizer();
            return;
        }
        const chosen = hoveredIdx;
        const slice = chosen >= 0 ? cfg.slices[chosen] : null;
        suppressContextUntil = performance.now() + 450;
        closeWheel(true);
        if (slice && slice.action !== 'empty') executeSlice(slice);
    }

    function onContextMenu(e) {
        if (!on) return;
        if (wheelOpen || performance.now() < suppressContextUntil) {
            e.preventDefault();
            e.stopPropagation();
            if (!wheelOpen) suppressContextUntil = 0;
        }
    }

    function onDocMouseDown(e) {
        if (!wheelOpen) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (path.includes(ui.wheelWrap)) return;
        closeWheel();
    }

    function onKeyDown() {
        // Escape handled centrally by kit.esc priority stack.
    }

    function onBlur() {
        cancelArm();
        if (wheelOpen) closeWheel();
    }

    // ---- Customizer Modal ----
    function makeActionSelect(currentVal) {
        const sel = el('select', 'wc-sel act');
        sel.setAttribute('data-guide', 'ui-plus-wheel-custom');
        const groups = new Map();
        for (const a of ACTION_CATALOG) {
            if (!groups.has(a.group)) groups.set(a.group, []);
            groups.get(a.group).push(a);
        }
        for (const [grp, items] of groups) {
            const og = document.createElement('optgroup');
            og.label = Tx(grp);
            for (const a of items) {
                const o = el('option', '', Tx(a.label));
                o.value = a.id;
                if (a.id === currentVal) o.selected = true;
                og.append(o);
            }
            sel.append(og);
        }
        return sel;
    }

    function makeIconSelect(currentIcon) {
        const sel = el('select', 'wc-sel ico');
        sel.setAttribute('data-guide', 'ui-plus-wheel-custom');
        let matched = false;
        for (const [cls, name] of ICON_CHOICES) {
            const o = el('option', '', name);
            o.value = cls;
            if (cls === currentIcon) { o.selected = true; matched = true; }
            sel.append(o);
        }
        if (!matched && currentIcon) {
            const o = el('option', '', currentIcon);
            o.value = currentIcon;
            o.selected = true;
            sel.append(o);
        }
        return sel;
    }

    function renderPreview() {
        if (!ui || !draftCfg) return;
        const { syncActive, wedges } = renderWheelInto(ui.wcPreviewInner, draftCfg, -1, false);
        wedges.forEach((w, i) => {
            w.addEventListener('pointerenter', () => syncActive(i));
            w.addEventListener('pointerleave', () => syncActive(-1));
        });
    }

    function renderSliceRows() {
        if (!ui || !draftCfg) return;
        ui.wcSlices.replaceChildren();
        const count = draftCfg.sliceCount;
        for (let i = 0; i < count; i++) {
            const s = draftCfg.slices[i];
            const row = el('div', 'wc-srow');
            const num = el('span', 'wc-snum', String(i + 1));

            const upBtn = el('button', 'wc-move');
            upBtn.type = 'button';
            upBtn.title = Tx('Move slice earlier');
            upBtn.disabled = i === 0;
            upBtn.setAttribute('aria-label', Tx('Move slice {i} up', { i: i + 1 }));
            upBtn.setAttribute('data-guide', 'ui-plus-wheel-custom');
            upBtn.append(el('i', 'fa-solid fa-chevron-up'));
            upBtn.addEventListener('click', () => {
                if (i <= 0) return;
                const tmp = draftCfg.slices[i - 1];
                draftCfg.slices[i - 1] = draftCfg.slices[i];
                draftCfg.slices[i] = tmp;
                renderSliceRows();
                renderPreview();
            });

            const dnBtn = el('button', 'wc-move');
            dnBtn.type = 'button';
            dnBtn.title = Tx('Move slice later');
            dnBtn.disabled = i >= count - 1;
            dnBtn.setAttribute('aria-label', Tx('Move slice {i} down', { i: i + 1 }));
            dnBtn.setAttribute('data-guide', 'ui-plus-wheel-custom');
            dnBtn.append(el('i', 'fa-solid fa-chevron-down'));
            dnBtn.addEventListener('click', () => {
                if (i >= count - 1) return;
                const tmp = draftCfg.slices[i + 1];
                draftCfg.slices[i + 1] = draftCfg.slices[i];
                draftCfg.slices[i] = tmp;
                renderSliceRows();
                renderPreview();
            });

            const actSel = makeActionSelect(s.action);
            const lblInp = el('input', 'wc-inp lbl');
            lblInp.type = 'text';
            lblInp.maxLength = 28;
            lblInp.value = Tx(s.label); // (kept in English: another language shows it in its own words)
            lblInp.placeholder = Tx('Label');
            lblInp.setAttribute('aria-label', Tx('Slice {i} label', { i: i + 1 }));
            lblInp.setAttribute('data-guide', 'ui-plus-wheel-custom');

            const icoSel = makeIconSelect(s.icon);

            const def = ACTION_BY_ID.get(s.action);
            const argInp = el('input', 'wc-inp arg');
            argInp.type = 'text';
            argInp.maxLength = 160;
            argInp.value = s.arg || '';
            argInp.placeholder = def?.argHint || Tx('Target value');
            argInp.hidden = !def?.needsArg;
            argInp.setAttribute('aria-label', Tx('Slice {i} target', { i: i + 1 }));
            argInp.setAttribute('data-guide', 'ui-plus-wheel-custom');

            actSel.addEventListener('change', () => {
                const nextAct = actSel.value;
                const nextDef = ACTION_BY_ID.get(nextAct);
                s.action = nextAct;
                if (nextDef) {
                    s.label = nextDef.label;
                    s.icon = nextDef.icon;
                    lblInp.value = Tx(s.label);
                    icoSel.value = s.icon;
                    argInp.hidden = !nextDef.needsArg;
                    argInp.placeholder = nextDef.argHint || Tx('Target value');
                }
                renderPreview();
            });
            lblInp.addEventListener('input', () => { s.label = lblInp.value; renderPreview(); });
            icoSel.addEventListener('change', () => { s.icon = icoSel.value; renderPreview(); });
            argInp.addEventListener('input', () => { s.arg = argInp.value; });

            row.append(num, upBtn, dnBtn, actSel, lblInp, icoSel, argInp);
            ui.wcSlices.append(row);
        }
    }

    function syncCustomizerUi() {
        if (!ui || !draftCfg) return;
        for (const b of ui.wcSegBtns) b.classList.toggle('on', Number(b.dataset.count) === draftCfg.sliceCount);
        ui.wcHold.value = String(draftCfg.holdMs);
        ui.wcHoldVal.textContent = `${draftCfg.holdMs} ms`;
        ui.wcDead.value = String(draftCfg.deadzonePx);
        ui.wcDeadVal.textContent = `${draftCfg.deadzonePx} px`;
        ui.wcInputs.checked = Boolean(draftCfg.allowInInputs);
        renderSliceRows();
        renderPreview();
    }

    function openCustomizer() {
        if (!on || !built) return false;
        if (kit.opening?.('wheel-customizer') === false) return false;
        closeWheel();
        draftCfg = structuredClone(cfg);
        customizerOpen = true;
        if (host) host.style.zIndex = '5107';
        syncCustomizerUi();
        ui.wcBackdrop.hidden = false;
        return true;
    }

    function closeCustomizer() {
        customizerOpen = false;
        draftCfg = null;
        if (ui) ui.wcBackdrop.hidden = true;
        if (host) host.style.zIndex = '';
    }

    async function saveCustomizer() {
        if (!draftCfg) return;
        const res = await callStore('save', draftCfg);
        if (res && res.config) cfg = res.config;
        else cfg = structuredClone(draftCfg);
        closeCustomizer();
    }

    async function resetCustomizer() {
        const res = await callStore('reset');
        if (res && res.config) cfg = res.config;
        else cfg = structuredClone(DEFAULT_CFG);
        draftCfg = structuredClone(cfg);
        syncCustomizerUi();
    }

    // ---- Build Host ----
    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
        addFaLinks(root);
        const style = el('style');
        style.textContent = SHADOW_CSS;

        const wheelWrap = el('div', 'wheel-wrap');
        wheelWrap.hidden = true;
        const wheelBody = el('div', 'wheel-body');
        const wheelGear = el('button', 'wheel-gear');
        wheelGear.type = 'button';
        wheelGear.setAttribute('data-guide', 'ui-plus-wheel-custom');
        wheelGear.append(el('i', 'fa-solid fa-gear'), el('span', '', Tx('Customize wheel')));
        wheelGear.addEventListener('click', e => { e.stopPropagation(); openCustomizer(); });
        wheelWrap.append(wheelBody, wheelGear);

        // Customizer Modal
        const wcBackdrop = el('div', 'wc-backdrop');
        wcBackdrop.hidden = true;
        const wcDialog = el('div', 'wc-dialog');
        wcDialog.setAttribute('role', 'dialog');
        wcDialog.setAttribute('aria-modal', 'true');
        wcDialog.setAttribute('aria-label', Tx('Customize radial pie wheel'));

        const wcHead = el('div', 'wc-head');
        wcHead.append(el('span', '', Tx('Radial Pie Wheel — Hold Right-Click')));
        const wcClose = el('button', 'wc-close');
        wcClose.type = 'button';
        wcClose.title = Tx('Close (Esc)');
        wcClose.setAttribute('aria-label', Tx('Close customizer'));
        wcClose.setAttribute('data-guide', 'ui-plus-wheel-custom');
        wcClose.append(el('i', 'fa-solid fa-xmark'));
        wcClose.addEventListener('click', closeCustomizer);
        wcHead.append(wcClose);

        const wcBody = el('div', 'wc-body');
        const wcTop = el('div', 'wc-top');
        const wcPreviewBox = el('div', 'wc-preview-box');
        const wcPreviewInner = el('div', 'wc-preview-inner');
        wcPreviewBox.append(wcPreviewInner);

        const wcControls = el('div', 'wc-controls');
        const segRow = el('div', 'wc-row');
        segRow.append(el('span', '', Tx('Slices')));
        const seg = el('div', 'wc-seg');
        const wcSegBtns = [4, 6, 8].map(n => {
            const b = el('button', 'wc-seg-btn', Tx('{count} slices', { count: n }));
            b.type = 'button';
            b.dataset.count = String(n);
            b.setAttribute('data-guide', 'ui-plus-wheel-custom');
            b.addEventListener('click', () => {
                if (!draftCfg) return;
                draftCfg.sliceCount = n;
                syncCustomizerUi();
            });
            seg.append(b);
            return b;
        });
        segRow.append(seg);

        const holdRow = el('label', 'wc-row');
        holdRow.append(el('span', '', Tx('Hold delay')));
        const holdWrap = el('div', 'wc-range-wrap');
        const wcHold = el('input', 'wc-range');
        wcHold.type = 'range'; wcHold.min = '140'; wcHold.max = '450'; wcHold.step = '10';
        wcHold.setAttribute('data-guide', 'ui-plus-wheel-custom');
        const wcHoldVal = el('span', 'wc-val', Tx('220 ms'));
        wcHold.addEventListener('input', () => {
            if (draftCfg) draftCfg.holdMs = Number(wcHold.value);
            wcHoldVal.textContent = `${wcHold.value} ms`;
        });
        holdWrap.append(wcHold, wcHoldVal);
        holdRow.append(holdWrap);

        const deadRow = el('label', 'wc-row');
        deadRow.append(el('span', '', Tx('Cancel deadzone')));
        const deadWrap = el('div', 'wc-range-wrap');
        const wcDead = el('input', 'wc-range');
        wcDead.type = 'range'; wcDead.min = '16'; wcDead.max = '56'; wcDead.step = '2';
        wcDead.setAttribute('data-guide', 'ui-plus-wheel-custom');
        const wcDeadVal = el('span', 'wc-val', Tx('28 px'));
        wcDead.addEventListener('input', () => {
            if (draftCfg) draftCfg.deadzonePx = Number(wcDead.value);
            wcDeadVal.textContent = `${wcDead.value} px`;
        });
        deadWrap.append(wcDead, wcDeadVal);
        deadRow.append(deadWrap);

        const inpLbl = el('label', 'wc-chk');
        const wcInputs = el('input');
        wcInputs.type = 'checkbox';
        wcInputs.setAttribute('data-guide', 'ui-plus-wheel-custom');
        wcInputs.addEventListener('change', () => { if (draftCfg) draftCfg.allowInInputs = wcInputs.checked; });
        inpLbl.append(wcInputs, el('span', '', Tx('Allow hold right-click inside text inputs (otherwise keeps spellcheck/paste menu)')));

        wcControls.append(segRow, holdRow, deadRow, inpLbl);
        wcTop.append(wcPreviewBox, wcControls);

        const wcSlices = el('div', 'wc-slices');
        wcBody.append(wcTop, el('div', 'wc-sec-title', Tx('Wheel Slices (clockwise from top)')), wcSlices);

        const wcFoot = el('div', 'wc-foot');
        const btnReset = el('button', 'wc-btn', Tx('Reset defaults'));
        btnReset.type = 'button';
        btnReset.setAttribute('data-guide', 'ui-plus-wheel-custom');
        btnReset.addEventListener('click', () => { resetCustomizer(); });
        const btns = el('div', 'wc-btns');
        const btnCancel = el('button', 'wc-btn', Tx('Cancel'));
        btnCancel.type = 'button';
        btnCancel.setAttribute('data-guide', 'ui-plus-wheel-custom');
        btnCancel.addEventListener('click', closeCustomizer);
        const btnSave = el('button', 'wc-btn primary', Tx('Save'));
        btnSave.type = 'button';
        btnSave.setAttribute('data-guide', 'ui-plus-wheel-custom');
        btnSave.addEventListener('click', () => { saveCustomizer(); });
        btns.append(btnCancel, btnSave);
        wcFoot.append(btnReset, btns);

        wcDialog.append(wcHead, wcBody, wcFoot);
        wcBackdrop.append(wcDialog);
        wcBackdrop.addEventListener('mousedown', e => {
            e.stopPropagation();
            if (e.target === wcBackdrop) closeCustomizer();
        });
        wcDialog.addEventListener('mousedown', e => e.stopPropagation());

        const toast = el('div', 'wheel-toast');
        toast.hidden = true;
        toast.setAttribute('role', 'status');

        root.append(style, wheelWrap, wcBackdrop, toast);
        document.body.appendChild(host);

        ui = {
            wheelWrap, wheelBody, wheelGear, toast,
            wcBackdrop, wcDialog, wcPreviewInner, wcSegBtns,
            wcHold, wcHoldVal, wcDead, wcDeadVal, wcInputs, wcSlices,
            btnReset, btnCancel, btnSave,
        };
        built = true;
    }

    let toastTimer = null;
    function showWheelToast(msg) {
        if (!ui?.toast) return;
        ui.toast.textContent = String(msg || '');
        ui.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { if (ui?.toast) ui.toast.hidden = true; }, 3200);
    }

    function turnOff() {
        clearTimeout(toastTimer);
        on = false;
        kit.esc?.unregister('wheel-customizer');
        kit.esc?.unregister('wheel-open');
        closeWheel();
        closeCustomizer();
        suppressContextUntil = 0;
        for (const [target, type, fn, opts] of winListeners.splice(0)) target.removeEventListener(type, fn, opts);
        if (host) { try { host.remove(); } catch { /* gone */ } }
        host = null; root = null; ui = null; built = false;
    }

    kit.parts.wheel = {
        enable() {
            if (on) return 'on';
            if (typeof document === 'undefined' || !document.body) return 'not possible: no document body';
            on = true;
            try {
                buildHost();
                const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); winListeners.push([target, type, fn, opts]); };
                listen(window, 'pointerdown', onPointerDown, true);
                listen(window, 'pointermove', onPointerMove, true);
                listen(window, 'pointerup', onPointerUp, true);
                listen(window, 'pointercancel', onBlur, true);
                listen(window, 'contextmenu', onContextMenu, true);
                listen(window, 'keydown', onKeyDown, true);
                listen(window, 'blur', onBlur, false);
                listen(document, 'mousedown', onDocMouseDown, true);
                kit.esc?.register('wheel-customizer', 91, () => {
                    if (on && customizerOpen) { closeCustomizer(); return true; }
                    return false;
                }, () => !!(on && customizerOpen && draftCfg && JSON.stringify(draftCfg) !== JSON.stringify(cfg)));
                kit.esc?.register('wheel-open', 65, () => {
                    if (on && wheelOpen) { closeWheel(); return true; }
                    return false;
                });
                callStore('load').then(res => {
                    if (on && res && res.config) cfg = res.config;
                });
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure() {
            return on ? 'on' : 'off';
        },
        disable() {
            turnOff();
        },
        isOn() { return on; },
        openAt(x, y) { return openAt(x, y); },
        close() { closeWheel(); },
        openCustomizer() { return openCustomizer(); },
        closeCustomizer() { closeCustomizer(); },
        getConfig() { return structuredClone(cfg); },
        getState() { return { on, wheelOpen, hoveredIdx, customizerOpen, wheelX, wheelY }; },
        _helpers: { angleToSlice, sectorPath },
    };
})();
