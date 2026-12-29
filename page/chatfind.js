// page/chatfind.js — the words of the open chat (Batch 17D, 24).
// The one search box (page/plus.js) asks peek() for them; choosing the hit opens the
// small bar here: older / newer, Replace, and behind ⋯ capitals, whole word, regex,
// who, swipes, hidden messages and the word list. CSS Custom Highlight API (zero DOM
// mutation), older messages loaded in pieces, 6 busy guards, changes.js pre-write
// .jsonl safety backup, and 1-click Undo.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.chatfind) return;

    const TR = window.__stDesktopTextReplace;
    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'chatfind';
    const HL_ALL = 'stdesk-chat-find';
    const HL_ACTIVE = 'stdesk-chat-find-active';
    const MAX_UNDO = 10;

    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5090;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13px;
            line-height: 1.35;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .bar {
            position: fixed;
            top: 48px;
            right: 16px;
            width: min(460px, calc(100vw - 32px));
            pointer-events: auto;
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 7px;
            border-radius: 12px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(24, 27, 34, 0.96)) 96%, #000));
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
        }
        .row {
            display: flex;
            align-items: center;
            gap: 5px;
            min-width: 0;
        }

        .inp-wrap {
            flex: 1 1 210px;
            min-width: 140px;
            height: 30px;
            display: flex;
            align-items: center;
            gap: 2px;
            padding: 0 4px 0 8px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: rgba(0, 0, 0, 0.24);
            transition: border-color 110ms ease;
        }
        .inp-wrap:focus-within {
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            box-shadow: 0 0 0 1px color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 40%, transparent);
        }
        .inp-wrap.err {
            border-color: #ef4444;
        }
        .inp {
            flex: 1 1 auto;
            min-width: 0;
            height: 100%;
            border: 0;
            background: transparent;
            outline: none;
            font-size: 13px;
            color: var(--SmartThemeBodyColor, #f1f3f6);
        }
        .inp::placeholder { opacity: 0.48; }

        .opt {
            height: 24px;
            padding: 0 9px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            display: inline-flex;
            align-items: center;
            font-size: 12px;
            opacity: 0.8;
            transition: background 100ms ease, opacity 100ms ease, border-color 100ms ease;
        }
        .opt:hover { opacity: 1; background: rgba(255, 255, 255, 0.09); }
        .opt.on {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 22%, transparent);
        }

        .status {
            flex: 0 0 auto;
            min-width: 54px;
            text-align: right;
            font-size: 12px;
            font-variant-numeric: tabular-nums;
            opacity: 0.78;
            padding: 0 3px;
            white-space: nowrap;
        }
        .status.none { color: #f87171; opacity: 0.95; }

        .ibtn {
            width: 26px;
            height: 26px;
            flex: 0 0 26px;
            border-radius: 5px;
            border: 1px solid transparent;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 0.8;
            transition: background 100ms ease, opacity 100ms ease, border-color 100ms ease;
        }
        .ibtn:hover:not(:disabled) { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .ibtn.on {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 65%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 18%, transparent);
        }
        .ibtn:disabled { opacity: 0.32; cursor: default; }
        .ibtn svg { width: 15px; height: 15px; }

        .rbtn {
            height: 28px;
            padding: 0 9px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 75%, transparent);
            background: rgba(255, 255, 255, 0.06);
            font-size: 12px;
            font-weight: 600;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            transition: background 100ms ease, border-color 100ms ease;
        }
        .rbtn:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.13);
            border-color: var(--SmartThemeQuoteColor, #e18a24);
        }
        .rbtn.primary {
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 22%, transparent);
        }
        .rbtn.primary:hover:not(:disabled) {
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 34%, transparent);
        }
        .rbtn:disabled { opacity: 0.35; cursor: default; }

        /* Behind ⋯: how to search, whom, and the word list */
        .scope {
            border-top: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 45%, transparent);
            padding-top: 7px;
            display: flex;
            flex-direction: column;
            gap: 7px;
            font-size: 12px;
        }
        .scope-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
        }
        .scope-lbl {
            opacity: 0.7;
        }
        .seg {
            display: inline-flex;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            overflow: hidden;
        }
        .seg button {
            padding: 2px 8px;
            font-size: 11.5px;
            opacity: 0.76;
            border-right: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 45%, transparent);
        }
        .seg button:last-child { border-right: 0; }
        .seg button:hover { opacity: 1; background: rgba(255, 255, 255, 0.08); }
        .seg button.on {
            opacity: 1;
            font-weight: 700;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 20%, transparent);
        }
        .chk {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            cursor: pointer;
            opacity: 0.85;
            user-select: none;
        }
        .chk input { accent-color: var(--SmartThemeQuoteColor, #e18a24); cursor: pointer; }

        .slop-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .slop-acts {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .mini-btn {
            padding: 2px 7px;
            border-radius: 5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            font-size: 11px;
            opacity: 0.85;
        }
        .mini-btn:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .slop-list {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            max-height: 92px;
            overflow-y: auto;
        }
        .slop-chip {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            border-radius: 999px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 65%, transparent);
            background: rgba(255, 255, 255, 0.05);
            padding: 2px 4px 2px 8px;
            font-size: 11.5px;
        }
        .slop-chip:hover { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .slop-pick { max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .slop-del {
            width: 16px;
            height: 16px;
            border-radius: 50%;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            opacity: 0.55;
        }
        .slop-del:hover { opacity: 1; background: rgba(239, 68, 68, 0.28); color: #fca5a5; }
        .slop-scan-box {
            display: flex;
            flex-direction: column;
            gap: 5px;
            max-height: 150px;
            overflow-y: auto;
            padding: 6px 8px;
            border-radius: 7px;
            border: 1px solid rgba(225, 138, 36, 0.35);
            background: rgba(225, 138, 36, 0.08);
        }
        .slop-scan-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 11.5px;
            font-weight: 700;
            color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 78%, var(--SmartThemeBodyColor, #e8ebf0));
        }
        .slop-scan-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 12px;
        }
        .slop-scan-word { font-weight: 600; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .slop-scan-cnt { font-size: 11px; opacity: 0.78; white-space: nowrap; }

        /* Truncated & Toast Strips */
        .notice {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 5px 8px;
            border-radius: 6px;
            font-size: 12px;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 55%, transparent);
        }
        .notice.warn {
            border-color: rgba(245, 158, 11, 0.6);
            background: color-mix(in srgb, #f59e0b 16%, var(--SmartThemeBlurTintColor, rgba(24, 27, 34, 0.96)));
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .notice.ok {
            border-color: rgba(34, 197, 94, 0.5);
            background: rgba(34, 197, 94, 0.14);
        }
        .notice-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .notice-acts { display: flex; align-items: center; gap: 5px; flex: 0 0 auto; }

        @media (max-width: 440px) {
            .bar { width: calc(100vw - 16px); padding: 6px; }
            .inp-wrap { min-width: 88px; }
            .status { min-width: 46px; font-size: 11px; }
        }
        @media (prefers-reduced-motion: reduce) {
            .inp-wrap, .opt, .ibtn, .rbtn { transition: none !important; }
        }
    `;

    // ---- State ----
    let on = false;
    let built = false;
    let readOnly = false;
    let host = null;
    let root = null;
    let ui = null;

    let openState = false;
    let replaceExpanded = false;
    let scopeExpanded = false;
    let matchCase = false;
    let wholeWord = false;
    let useRegex = false;
    let preserveCaseOpt = false;
    let speaker = 'all'; // 'all' | 'ai' | 'user'
    let swipeScope = 'active'; // 'active' | 'all'
    let includeHidden = false;

    let slopItems = [];
    let slopLoaded = false;

    let compiled = null;
    let scanResult = { matches: [], totalMatches: 0, messageCount: 0, capped: false };
    let activeIdx = -1;
    let anchor = Infinity; // the message to start from: what was on the screen when the bar opened
    let undoStack = [];
    let scanTimer = null;
    let loadingEarlier = false, loadTarget = 0;
    let replacing = false; // one replacement or undo at a time
    let letGo = null; // the focus is held (kit.holdFocus)
    let letScroll = null; // the hit is kept in sight (keepInSight)
    let stPromise = null;
    let stEventOffs = [];
    const winListeners = [];

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const getS = () => {
        if (!stPromise) stPromise = import('/script.js').catch(e => { stPromise = null; throw e; });
        return stPromise;
    };

    async function callStore(op, ...args) {
        const api = window.__stDesktopPlus?.chatfind;
        if (typeof api !== 'function') return null;
        try { return await api(op, ...args); } catch { return null; }
    }

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function svgIcon(paths, vb = '0 0 24 24') {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', vb);
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'currentColor');
        s.setAttribute('stroke-width', '2');
        s.setAttribute('stroke-linecap', 'round');
        s.setAttribute('stroke-linejoin', 'round');
        for (const d of paths) {
            const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            p.setAttribute('d', d);
            s.append(p);
        }
        return s;
    }

    function positionBar() {
        if (!ui) return;
        let top = 12;
        try {
            const layQuick = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('.quick');
            if (layQuick && !layQuick.hidden) {
                const qr = layQuick.getBoundingClientRect();
                if (qr.height > 4 && qr.bottom > 0) top = Math.max(top, Math.round(qr.bottom + 8));
            } else {
                const tb = document.querySelector('#top-bar');
                if (tb && getComputedStyle(tb).display !== 'none') {
                    const tr = tb.getBoundingClientRect();
                    if (tr.height > 4 && tr.bottom > 0) top = Math.max(top, Math.round(tr.bottom + 8));
                }
            }
        } catch { /* fallback */ }
        let right = 16;
        try {
            const rightDock = kit.parts?.layout?.room?.().right || 0;
            if (Number.isFinite(rightDock) && rightDock > 20 && !document.body.classList.contains('stdesk-focus')) {
                right = Math.round(rightDock + 14);
            }
        } catch { /* fallback */ }
        ui.bar.style.top = `${top}px`;
        ui.bar.style.right = `${right}px`;
    }

    // ---- CSS Custom Highlight API ----
    function clearHighlights() {
        try {
            if (typeof CSS !== 'undefined' && CSS.highlights) {
                CSS.highlights.delete(HL_ALL);
                CSS.highlights.delete(HL_ACTIVE);
            }
        } catch { /* ignore */ }
    }

    function collectMesRanges(mesTextEl, comp) {
        if (!mesTextEl || !comp || !comp.ok) return [];
        const nodes = [];
        const walker = document.createTreeWalker(mesTextEl, NodeFilter.SHOW_TEXT);
        let full = '';
        let n;
        while ((n = walker.nextNode())) {
            const val = n.nodeValue || '';
            if (!val.length) continue;
            nodes.push({ node: n, start: full.length, end: full.length + val.length });
            full += val;
        }
        if (!full.length) return [];
        const hits = TR.findMatches(full, comp, { maxMatches: 800 });
        if (!hits.length) return [];
        const ranges = [];
        let ni = 0;
        for (const h of hits) {
            while (ni < nodes.length && nodes[ni].end <= h.start) ni++;
            if (ni >= nodes.length) break;
            const startEntry = nodes[ni];
            let ej = ni;
            while (ej < nodes.length && nodes[ej].end < h.end) ej++;
            if (ej >= nodes.length) break;
            const endEntry = nodes[ej];
            try {
                const r = document.createRange();
                r.setStart(startEntry.node, Math.max(0, h.start - startEntry.start));
                r.setEnd(endEntry.node, Math.max(0, h.end - endEntry.start));
                ranges.push(r);
            } catch { /* detached node */ }
        }
        return ranges;
    }

    function paintHighlights(scrollToActive = false) {
        clearHighlights();
        if (!openState || !compiled || !compiled.ok || !scanResult.totalMatches) return;
        const canHighlight = typeof CSS !== 'undefined' && CSS.highlights && typeof window.Highlight === 'function';
        const activeMatch = activeIdx >= 0 ? scanResult.matches[activeIdx] : null;

        const allRanges = [];
        let activeRange = null;
        let activeMesEl = null;

        const visibleNodes = document.querySelectorAll('#chat > .mes[mesid]');
        const matchedMsgs = new Set(scanResult.matches.filter(m => m.isActiveSwipe).map(m => m.msgIndex));

        for (const mesEl of visibleNodes) {
            const idx = Number(mesEl.getAttribute('mesid'));
            if (!matchedMsgs.has(idx)) continue;
            const textEl = mesEl.querySelector('.mes_text');
            if (!textEl) continue;
            const ranges = collectMesRanges(textEl, compiled);
            for (let k = 0; k < ranges.length; k++) {
                allRanges.push(ranges[k]);
                if (activeMatch && activeMatch.isActiveSwipe && activeMatch.msgIndex === idx && activeMatch.occInMsg === k) {
                    activeRange = ranges[k];
                    activeMesEl = mesEl;
                }
            }
            if (activeMatch && activeMatch.msgIndex === idx && !activeMesEl) {
                activeMesEl = mesEl;
                if (ranges.length) activeRange = ranges[Math.min(activeMatch.occInMsg, ranges.length - 1)];
            }
        }

        if (canHighlight) {
            try {
                if (allRanges.length) CSS.highlights.set(HL_ALL, new window.Highlight(...allRanges));
                if (activeRange) CSS.highlights.set(HL_ACTIVE, new window.Highlight(activeRange));
            } catch { /* ignore */ }
        }

        if (scrollToActive && activeMatch) {
            scrollToMatch(activeMatch, activeMesEl, activeRange);
        }
    }

    // SillyTavern goes to the end of a chat it just opened, in a later frame: the hit comes back into sight,
    // for a moment and until the user does something.
    function keepInSight() {
        letScroll?.();
        const timers = [60, 200, 450, 800, 1300].map(ms => setTimeout(() => { if (openState && !loadingEarlier) paintHighlights(true); }, ms));
        const what = ['wheel', 'pointerdown', 'keydown', 'touchstart'];
        letScroll = () => { timers.forEach(clearTimeout); what.forEach(w => window.removeEventListener(w, letScroll, true)); letScroll = null; };
        what.forEach(w => window.addEventListener(w, letScroll, { capture: true, passive: true }));
    }

    function lowestLoadedMesId() {
        const first = document.querySelector('#chat > .mes[mesid]');
        if (!first) return Infinity;
        const id = Number(first.getAttribute('mesid'));
        return Number.isFinite(id) ? id : Infinity;
    }

    function scrollToMatch(match, mesEl, range) {
        const chatEl = document.querySelector('#chat');
        if (!chatEl) return;
        if (range) {
            const rect = range.getBoundingClientRect();
            const cRect = chatEl.getBoundingClientRect();
            if (rect.height > 0 && (rect.top < cRect.top + 24 || rect.bottom > cRect.bottom - 24)) {
                const delta = rect.top - cRect.top - Math.round(cRect.height * 0.35);
                // Near: a glide shows where it went. Far: straight there.
                chatEl.scrollBy({ top: delta, behavior: Math.abs(delta) > cRect.height * 2 ? 'instant' : 'smooth' });
            }
            return;
        }
        if (mesEl) {
            try { kit.intoView(mesEl, { block: 'center', gentle: true }); } catch { /* ignore */ }
        }
    }

    function syncTruncatedNotice() {
        if (!ui) return;
        const activeMatch = activeIdx >= 0 ? scanResult.matches[activeIdx] : null;
        if (!activeMatch) { ui.truncStrip.hidden = true; return; }
        const lowest = lowestLoadedMesId();
        if (activeMatch.msgIndex < lowest) {
            ui.truncStrip.hidden = false;
            ui.truncText.textContent = Tx('Further up, not loaded yet');
            ui.truncBtn.hidden = false;
            ui.truncBtn.disabled = loadingEarlier;
            ui.truncBtn.textContent = loadingEarlier ? Tx('Loading…') : Tx('Go there');
            return;
        }
        if (!activeMatch.isActiveSwipe) {
            ui.truncStrip.hidden = false;
            ui.truncText.textContent = Tx('In swipe {swipe} of message {message}, not the one shown', { swipe: activeMatch.swipeIndex + 1, message: activeMatch.msgIndex });
            ui.truncBtn.hidden = true;
            return;
        }
        ui.truncBtn.hidden = false;
        ui.truncStrip.hidden = true;
    }

    async function loadEarlierToMessage(targetIdx) {
        loadTarget = targetIdx; // (on the way already: further or less far now)
        if (loadingEarlier) return;
        loadingEarlier = true;
        const where = getCtx()?.getCurrentChatId?.(), go = () => openState && getCtx()?.getCurrentChatId?.() === where && lowestLoadedMesId() > loadTarget;
        syncTruncatedNotice();
        try {
            const S = await getS();
            const showMore = typeof S?.showMoreMessages === 'function' ? S.showMoreMessages : null;
            for (let step = 0; step < 400 && go(); step++) {
                const moreBtn = document.querySelector('#show_more_messages');
                if (!moreBtn) break;
                if (showMore) {
                    const remaining = Math.max(1, lowestLoadedMesId() - loadTarget);
                    await showMore(Math.min(25, remaining));
                } else {
                    moreBtn.click();
                }
                await new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)));
            }
        } catch { /* ignore */ } finally {
            loadingEarlier = false;
            syncTruncatedNotice();
            paintHighlights(true);
        }
    }

    // ---- Notice / Toast ----
    function showNotice(text, { kind = 'info', undo = false } = {}) {
        if (!ui) return;
        ui.noticeStrip.hidden = !text;
        ui.noticeStrip.className = 'notice' + (kind === 'warn' ? ' warn' : kind === 'ok' ? ' ok' : '');
        ui.noticeText.textContent = text || '';
        ui.undoBtn.hidden = !undo || !undoStack.length;
    }

    function hideNotice() {
        if (ui) ui.noticeStrip.hidden = true;
    }

    // ---- Search & Navigation ----
    // The last message that is on the screen (or above it).
    function lastInSight() {
        const chatEl = document.querySelector('#chat');
        const bottom = chatEl ? chatEl.getBoundingClientRect().bottom : 0;
        for (let e = chatEl?.lastElementChild; e; e = e.previousElementSibling) {
            if (e.hasAttribute('mesid') && e.getBoundingClientRect().top < bottom - 8) return Number(e.getAttribute('mesid'));
        }
        return Infinity;
    }
    // The newest hit from there upwards; when all are further down, the first of them.
    function startAt(matches, from) {
        for (let i = matches.length - 1; i >= 0; i--) if (matches[i].isActiveSwipe && matches[i].msgIndex <= from) return i;
        return 0;
    }

    // For the search box: how often the open chat has it, and the line it would jump to.
    function peek(query) {
        if (!on) return null;
        const comp = TR.compileQuery({ query }), S = window.__stDesktopSearch, chat = getCtx()?.chat;
        if (!comp.ok || !S || !Array.isArray(chat) || !chat.length) return null;
        const res = TR.scanChat(chat, comp, { newest: true });
        if (!res.totalMatches) return { total: 0 };
        const m = res.matches[startAt(res.matches, lastInSight())];
        return { total: res.totalMatches, capped: res.capped, ...S.excerpt(chat[m.msgIndex].mes, m.start, m.end) };
    }

    function runScan({ keepPosition = false, scroll = false } = {}) {
        if (!ui || !TR) return;
        const query = ui.findInp.value;
        compiled = TR.compileQuery({ query, matchCase, wholeWord, regex: useRegex });
        ui.findWrap.classList.toggle('err', !compiled.ok && !compiled.empty);

        if (!compiled.ok) {
            scanResult = { matches: [], totalMatches: 0, messageCount: 0, capped: false };
            activeIdx = -1;
            clearHighlights();
            if (compiled.empty) {
                ui.status.textContent = '';
                ui.status.classList.remove('none');
            } else {
                ui.status.textContent = Tx('Invalid regex');
                ui.status.title = compiled.error || '';
                ui.status.classList.add('none');
            }
            syncButtons();
            syncTruncatedNotice();
            return;
        }
        ui.status.title = '';

        const ctx = getCtx();
        const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
        scanResult = TR.scanChat(chat, compiled, { speaker, swipeScope, includeHidden, newest: true });

        if (!scanResult.totalMatches) {
            activeIdx = -1;
            ui.status.textContent = Tx('No results');
            ui.status.classList.add('none');
        } else {
            if (keepPosition && activeIdx >= 0) {
                activeIdx = Math.min(activeIdx, scanResult.totalMatches - 1);
            } else {
                activeIdx = startAt(scanResult.matches, anchor);
            }
            updateStatusText();
        }
        syncButtons();
        syncTruncatedNotice();
        paintHighlights(scroll);
    }

    function updateStatusText() {
        if (!ui) return;
        if (!scanResult.totalMatches) {
            ui.status.textContent = compiled && !compiled.empty ? Tx('No results') : '';
            ui.status.classList.toggle('none', Boolean(compiled && !compiled.empty));
            return;
        }
        ui.status.classList.remove('none');
        const cap = scanResult.capped ? '+' : '';
        ui.status.textContent = Tx('{i} of {count}', { i: activeIdx + 1, count: `${scanResult.totalMatches}${cap}` });
    }

    function syncButtons() {
        if (!ui) return;
        const has = scanResult.totalMatches > 0;
        ui.prevBtn.disabled = !has;
        ui.nextBtn.disabled = !has;
        const roTip = readOnly ? Tx('Read-only tab: replace is disabled') : '';
        ui.repOneBtn.disabled = !has || readOnly;
        ui.repAllBtn.disabled = !has || readOnly;
        ui.repOneBtn.title = roTip || Tx('Replace this one (Enter)');
        ui.repAllBtn.title = roTip || Tx('Replace all of them (Ctrl+Alt+Enter)');
        ui.repAllBtn.textContent = has ? (scanResult.capped ? Tx('All {count}+', { count: scanResult.totalMatches }) : Tx('All {count}', { count: scanResult.totalMatches })) : Tx('All');
    }

    function stepMatch(delta) {
        if (!scanResult.totalMatches) return;
        activeIdx = (activeIdx + delta + scanResult.totalMatches) % scanResult.totalMatches;
        anchor = scanResult.matches[activeIdx].msgIndex;
        if (loadingEarlier) loadTarget = anchor;
        updateStatusText();
        syncTruncatedNotice();
        paintHighlights(true);
    }

    function scheduleScan() {
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
            if (openState) runScan({ keepPosition: true, scroll: false });
        }, 160);
    }

    // ---- Busy Guards & Atomic Replace / Undo ----
    async function checkBusyAndFlush() {
        const S = await getS();
        if (!S || typeof S.getCurrentChatId !== 'function' || !Array.isArray(S.chat)) {
            return { error: Tx('SillyTavern chat API unavailable.') };
        }
        const chatId = S.getCurrentChatId() || null;
        if (!chatId) return { error: Tx('No chat is open.') };

        const g = window.__stDesktopGen || { on: false, at: 0 };
        const guard = () => {
            const del = document.querySelector('#dialogue_del_mes');
            if (S.isGenerating?.() || (g.on && Date.now() - g.at < 30000)) return Tx('SillyTavern is writing a reply: wait until it is done.');
            if (S.swipeState && S.swipeState !== 'none') return Tx('A swipe is in progress: wait until it is done.');
            if (S.isChatSaving) return Tx('SillyTavern is saving the chat: try again in a moment.');
            if (S.reloadChatMutex?.isBusy) return Tx('SillyTavern is loading the chat: try again in a moment.');
            if (document.querySelector('#chat .edit_textarea, #chat .reasoning_edit_textarea')) return Tx('A message is being edited: finish or cancel that edit first.');
            if (del && del.offsetParent !== null) return Tx('SillyTavern is choosing messages to delete: finish or cancel that first.');
            return null;
        };

        const b1 = guard();
        if (b1) return { error: b1 };

        try { S.cancelDebouncedChatSave?.(); } catch { /* ignore */ }
        try { await S.saveChatConditional?.(); } catch { /* ignore */ }

        const b2 = guard();
        if (b2) return { error: b2 };
        if ((S.getCurrentChatId() || null) !== chatId) return { error: Tx('Chat changed before replace could run.') };

        let chatRel = null;
        try {
            const gc = await import('/scripts/group-chats.js');
            const group = gc?.selected_group || null;
            const ch = !group && S.this_chid !== undefined ? S.characters?.[S.this_chid] : null;
            chatRel = group ? `group chats/${chatId}.jsonl`
                : ch?.avatar ? `chats/${ch.avatar.replace(/\.png$/i, '')}/${chatId}.jsonl` : null;
        } catch { /* ignore */ }

        // Asked again after the copy was made: only then nothing waits any more until the text is changed.
        const still = () => guard() || ((S.getCurrentChatId() || null) !== chatId ? Tx('Another chat is open now: nothing was replaced.') : '');
        return { S, chatId, chatRel, still };
    }
    const alone = fn => async () => {
        if (replacing) return false;
        replacing = true;
        try { return await fn(); } finally { replacing = false; }
    };

    let pendingSave = Promise.resolve();
    function rerenderMessages(S, touchedIndexes) {
        const ctx = getCtx();
        const touchedSet = new Set(touchedIndexes);
        if (touchedSet.has(0) || S.chat.length <= 1) {
            if (S.chat_metadata && !S.chat_metadata.tainted) S.chat_metadata.tainted = true;
            if (ctx?.chatMetadata && !ctx.chatMetadata.tainted) ctx.chatMetadata.tainted = true;
        }
        for (const elMes of document.querySelectorAll('#chat > .mes[mesid]')) {
            const idx = Number(elMes.getAttribute('mesid'));
            if (!touchedSet.has(idx) || !S.chat[idx]) continue;
            try {
                if (typeof ctx?.updateMessageBlock === 'function') {
                    ctx.updateMessageBlock(idx, S.chat[idx], { rerenderMessage: true });
                } else if (typeof S.updateMessageBlock === 'function') {
                    S.updateMessageBlock(idx, S.chat[idx]);
                }
            } catch { /* ignore */ }
            try {
                if (ctx?.eventSource && ctx?.event_types?.MESSAGE_UPDATED) {
                    ctx.eventSource.emit(ctx.event_types.MESSAGE_UPDATED, idx);
                }
            } catch { /* ignore */ }
        }
    }
    async function saveChatNow(S) {
        const ctx = getCtx();
        if (typeof S.saveChatConditional === 'function') await S.saveChatConditional();
        else if (typeof ctx?.saveChat === 'function') await ctx.saveChat();
    }
    async function rerenderAndSave(S, touchedIndexes) {
        rerenderMessages(S, touchedIndexes);
        await saveChatNow(S);
    }

    function msgIdentity(m) {
        return { send_date: m?.send_date ?? null, name: String(m?.name || ''), is_user: !!m?.is_user };
    }

    const doReplaceOne = alone(async () => {
        if (readOnly) { showNotice(Tx('Read-only tab: replace is disabled.'), { kind: 'warn' }); return false; }
        if (!compiled || !compiled.ok || !scanResult.totalMatches || activeIdx < 0) return false;
        const at = activeIdx, target = scanResult.matches[at];
        if (!target) return false;

        const env = await checkBusyAndFlush();
        if (env.error) { showNotice(env.error, { kind: 'warn' }); return false; }
        const { S, chatId, chatRel, still } = env;

        const replacement = ui.repInp.value;
        const bak = await callStore('backupBegin', {
            chatRel,
            meta: { chatId, find: compiled.query, replace: replacement, count: 1 },
        });
        const no = bak?.error || still();
        if (no) { showNotice(no, { kind: 'warn' }); return false; }
        // The very text that was found must still stand there.
        const m = S.chat[target.msgIndex], there = target.isActiveSwipe ? m?.mes : m?.swipes?.[target.swipeIndex];
        if (String(there ?? '').slice(target.start, target.end) !== target.text) { runScan({ keepPosition: true }); return false; }

        const rec = {
            chatId,
            count: 0,
            entries: [],
            backupId: bak?.id || null,
        };

        const entry = {
            index: target.msgIndex,
            identity: msgIdentity(m),
            mes: null,
            swipes: {},
            display: null,
        };

        if (target.isActiveSwipe) {
            const was = String(m.mes ?? '');
            const r = TR.replaceAt(was, target.start, target.end, replacement, { preserve: preserveCaseOpt, compiled });
            if (!r.hit) return false;
            m.mes = r.text;
            entry.mes = { hits: [r.hit], afterFp: TR.fingerprint(r.text) };
            // Keep shown swipe in sync when it matched the old message text.
            if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && typeof m.swipes[m.swipe_id] === 'string') {
                if (m.swipes[m.swipe_id] === was) {
                    m.swipes[m.swipe_id] = r.text;
                    entry.swipes[m.swipe_id] = { hits: [r.hit], afterFp: TR.fingerprint(r.text) };
                }
            }
            if (typeof m.extra?.display_text === 'string') {
                const dhits = TR.findMatches(m.extra.display_text, compiled, { maxMatches: 800 });
                const dh = dhits.length ? dhits[Math.min(target.occInMsg || 0, dhits.length - 1)] : null;
                if (dh) {
                    const dr = TR.replaceAt(m.extra.display_text, dh.start, dh.end, replacement, { preserve: preserveCaseOpt, compiled });
                    if (dr.hit) {
                        m.extra.display_text = dr.text;
                        entry.display = { hits: [dr.hit], afterFp: TR.fingerprint(dr.text) };
                    }
                }
            }
            rec.count = 1;
        } else {
            if (!Array.isArray(m.swipes) || typeof m.swipes[target.swipeIndex] !== 'string') return false;
            const was = m.swipes[target.swipeIndex];
            const r = TR.replaceAt(was, target.start, target.end, replacement, { preserve: preserveCaseOpt, compiled });
            if (!r.hit) return false;
            m.swipes[target.swipeIndex] = r.text;
            entry.swipes[target.swipeIndex] = { hits: [r.hit], afterFp: TR.fingerprint(r.text) };
            rec.count = 1;
        }

        rec.entries.push(entry);
        await rerenderAndSave(S, [target.msgIndex]);
        if (bak?.id) await callStore('backupFinish', bak.id);

        undoStack.push(rec);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        showNotice(Tx('Replaced.'), { kind: 'ok', undo: true });
        runScan({ keepPosition: true, scroll: false });
        // On to the next older one: also when the new word has the old one in it.
        const next = Math.min(at, scanResult.totalMatches) - 1;
        if (scanResult.totalMatches) { activeIdx = next < 0 ? scanResult.totalMatches - 1 : next; stepMatch(0); }
        return true;
    });

    const doReplaceAll = alone(async () => {
        if (readOnly) { showNotice(Tx('Read-only tab: replace is disabled.'), { kind: 'warn' }); return false; }
        if (!compiled || !compiled.ok || !scanResult.totalMatches) return false;

        const env = await checkBusyAndFlush();
        if (env.error) { showNotice(env.error, { kind: 'warn' }); return false; }
        const { S, chatId, chatRel, still } = env;

        const replacement = ui.repInp.value;
        const bak = await callStore('backupBegin', {
            chatRel,
            meta: { chatId, find: compiled.query, replace: replacement, count: scanResult.totalMatches },
        });
        const no = bak?.error || still();
        if (no) { showNotice(no, { kind: 'warn' }); return false; }

        const touched = [];
        const entries = [];
        let totalReplaced = 0;

        for (let i = 0; i < S.chat.length; i++) {
            const m = S.chat[i];
            if (!m || typeof m !== 'object') continue;
            if (!includeHidden && m.is_system) continue;
            if (speaker === 'ai' && m.is_user) continue;
            if (speaker === 'user' && !m.is_user) continue;

            const activeSwipe = Number.isInteger(m.swipe_id) ? m.swipe_id : 0;
            const entry = {
                index: i,
                identity: msgIdentity(m),
                mes: null,
                swipes: {},
                display: null,
            };
            let changed = false;

            const wasMes = String(m.mes ?? '');
            const rMes = TR.replaceAllInText(wasMes, compiled, replacement, { preserve: preserveCaseOpt });
            if (rMes.hits.length) {
                m.mes = rMes.text;
                entry.mes = { hits: rMes.hits, afterFp: TR.fingerprint(rMes.text) };
                totalReplaced += rMes.hits.length;
                changed = true;
                if (Array.isArray(m.swipes) && typeof m.swipes[activeSwipe] === 'string') {
                    if (m.swipes[activeSwipe] === wasMes) {
                        m.swipes[activeSwipe] = rMes.text;
                        entry.swipes[activeSwipe] = { hits: rMes.hits, afterFp: TR.fingerprint(rMes.text) };
                    } else {
                        const rSw = TR.replaceAllInText(m.swipes[activeSwipe], compiled, replacement, { preserve: preserveCaseOpt });
                        if (rSw.hits.length) {
                            m.swipes[activeSwipe] = rSw.text;
                            entry.swipes[activeSwipe] = { hits: rSw.hits, afterFp: TR.fingerprint(rSw.text) };
                        }
                    }
                }
            }

            if (swipeScope === 'all' && Array.isArray(m.swipes)) {
                for (let s = 0; s < m.swipes.length; s++) {
                    if (s === activeSwipe) continue;
                    if (typeof m.swipes[s] !== 'string') continue;
                    const rSw = TR.replaceAllInText(m.swipes[s], compiled, replacement, { preserve: preserveCaseOpt });
                    if (rSw.hits.length) {
                        m.swipes[s] = rSw.text;
                        entry.swipes[s] = { hits: rSw.hits, afterFp: TR.fingerprint(rSw.text) };
                        totalReplaced += rSw.hits.length;
                        changed = true;
                    }
                }
            }

            if (changed && typeof m.extra?.display_text === 'string') {
                const rDisp = TR.replaceAllInText(m.extra.display_text, compiled, replacement, { preserve: preserveCaseOpt });
                if (rDisp.hits.length) {
                    m.extra.display_text = rDisp.text;
                    entry.display = { hits: rDisp.hits, afterFp: TR.fingerprint(rDisp.text) };
                }
            }

            if (changed) {
                touched.push(i);
                entries.push(entry);
            }
        }

        if (!touched.length) {
            showNotice(Tx('Nothing changed.'), { kind: 'info' });
            return false;
        }

        undoStack.push({ chatId, count: totalReplaced, entries, backupId: bak?.id || null });
        if (undoStack.length > MAX_UNDO) undoStack.shift();

        rerenderMessages(S, touched);
        showNotice(touched.length === 1 ? Tx('Replaced {n} match in 1 message.|Replaced {n} matches in 1 message.', { n: totalReplaced }) : Tx('Replaced {n} match in {messages} messages.|Replaced {n} matches in {messages} messages.', { n: totalReplaced, messages: touched.length }), { kind: 'ok', undo: true });
        runScan({ keepPosition: false, scroll: false });

        const saveJob = (async () => {
            try { await saveChatNow(S); } catch { /* ignore */ }
            if (bak?.id) {
                try { await callStore('backupFinish', bak.id); } catch { /* ignore */ }
            }
        })();
        pendingSave = pendingSave.then(() => saveJob, () => saveJob);
        await saveJob;
        return true;
    });

    function locateMessageForUndo(chat, entry) {
        const matchesId = m => m && (m.send_date ?? null) === entry.identity.send_date
            && String(m.name || '') === entry.identity.name
            && !!m.is_user === entry.identity.is_user;
        const matchesFp = m => {
            if (!m) return false;
            if (entry.mes && TR.fingerprint(String(m.mes ?? '')) !== entry.mes.afterFp) return false;
            return true;
        };
        if (matchesId(chat[entry.index]) && matchesFp(chat[entry.index])) return entry.index;
        const found = [];
        for (let i = 0; i < chat.length; i++) {
            if (matchesId(chat[i]) && matchesFp(chat[i])) found.push(i);
        }
        return found.length === 1 ? found[0] : -1;
    }

    async function doUndo() {
        if (readOnly || !undoStack.length) return false;
        // (the chat is still being saved: said at once, or the click looks lost)
        showNotice(Tx('Undoing…'), { kind: 'info' });
        try { await pendingSave; } catch { /* ignore */ }
        if (!undoStack.length) return false;
        const rec = undoStack[undoStack.length - 1];
        const env = await checkBusyAndFlush();
        if (env.error) { showNotice(env.error, { kind: 'warn', undo: true }); return false; }
        const { S, chatId } = env;
        if (chatId !== rec.chatId) {
            showNotice(Tx('Cannot undo: a different chat is open now.'), { kind: 'warn' });
            return false;
        }

        const touched = [];
        let skipped = 0;
        for (const entry of rec.entries) {
            const idx = locateMessageForUndo(S.chat, entry);
            if (idx < 0) { skipped++; continue; }
            const m = S.chat[idx];
            let reverted = false;
            if (entry.mes) {
                const orig = TR.revertText(String(m.mes ?? ''), entry.mes.hits);
                if (orig != null) { m.mes = orig; reverted = true; }
            }
            for (const [swIdxStr, swInfo] of Object.entries(entry.swipes || {})) {
                const swIdx = Number(swIdxStr);
                if (Array.isArray(m.swipes) && typeof m.swipes[swIdx] === 'string' && TR.fingerprint(m.swipes[swIdx]) === swInfo.afterFp) {
                    const orig = TR.revertText(m.swipes[swIdx], swInfo.hits);
                    if (orig != null) { m.swipes[swIdx] = orig; reverted = true; }
                }
            }
            if (entry.display && typeof m.extra?.display_text === 'string' && TR.fingerprint(m.extra.display_text) === entry.display.afterFp) {
                const orig = TR.revertText(m.extra.display_text, entry.display.hits);
                if (orig != null) m.extra.display_text = orig;
            }
            if (reverted) touched.push(idx);
            else skipped++;
        }

        undoStack.pop();
        if (!touched.length) {
            showNotice(Tx('Nothing to undo: those messages were already changed.'), { kind: 'warn', undo: undoStack.length > 0 });
            return false;
        }

        await rerenderAndSave(S, touched);
        showNotice(skipped ? Tx('Undone. {n} edited since then stays as it is.|Undone. {n} edited since then stay as they are.', { n: skipped }) : Tx('Undone.'), { kind: 'ok', undo: undoStack.length > 0 });
        runScan({ keepPosition: true, scroll: false });
        return true;
    }

    // ---- Slop Watchlist UI ----
    async function ensureSlopLoaded() {
        if (slopLoaded) return;
        slopLoaded = true;
        const res = await callStore('loadSlop');
        if (res && Array.isArray(res.items)) slopItems = res.items;
        renderSlopList();
    }

    function renderSlopList() {
        if (!ui) return;
        ui.slopList.replaceChildren();
        if (!slopItems.length) {
            ui.slopList.append(el('span', '', Tx('No words yet.')));
            return;
        }
        for (const item of slopItems) {
            const chip = el('span', 'slop-chip');
            const pick = el('button', 'slop-pick', item.label || item.find);
            pick.type = 'button';
            pick.title = (item.replace ? (item.regex ? Tx('Find "{find}" → "{replace}" (Regex)', { find: item.find, replace: item.replace }) : Tx('Find "{find}" → "{replace}"', { find: item.find, replace: item.replace })) : (item.regex ? Tx('Find "{find}" (Regex)', { find: item.find }) : Tx('Find "{find}"', { find: item.find })));
            pick.setAttribute('data-guide', 'ui-plus-chatfind-scope');
            pick.addEventListener('click', () => {
                ui.findInp.value = item.find || '';
                ui.repInp.value = item.replace || '';
                useRegex = !!item.regex;
                wholeWord = !!item.wholeWord;
                matchCase = !!item.matchCase;
                setReplaceExpanded(true);
                syncOptionBtns();
                runScan({ keepPosition: false, scroll: true });
                ui.repInp.focus();
            });
            const del = el('button', 'slop-del', '×');
            del.type = 'button';
            del.title = Tx('Remove "{item}"', { item: item.label || item.find });
            del.setAttribute('data-guide', 'ui-plus-chatfind-scope');
            del.addEventListener('click', async e => {
                e.stopPropagation();
                slopItems = slopItems.filter(x => x.id !== item.id);
                const res = await callStore('saveSlop', slopItems);
                if (res && Array.isArray(res.items)) slopItems = res.items;
                renderSlopList();
            });
            chip.append(pick, del);
            ui.slopList.append(chip);
        }
    }

    function runWatchlistBatchScan() {
        if (!ui || !ui.slopScanBox) return null;
        const chat = getCtx()?.chat;
        if (!Array.isArray(chat) || !chat.length) {
            ui.slopScanBox.hidden = false;
            ui.slopScanBox.replaceChildren(el('div', 'slop-scan-head', Tx('No chat is open')));
            return { rows: [], totalHits: 0, matchedWords: 0 };
        }
        const TR = window.__stDesktopTextReplace;
        if (!TR || typeof TR.scanWatchlist !== 'function') return null;
        const res = TR.scanWatchlist(chat, slopItems, { speaker, swipeScope, includeHidden });
        ui.slopScanBox.hidden = false;
        ui.slopScanBox.replaceChildren();
        const hdr = el('div', 'slop-scan-head');
        hdr.append(
            el('span', '', res.totalHits ? Tx('{count} found, {words} of {total} words', { count: res.totalHits, words: res.matchedWords, total: slopItems.length }) : Tx('None of them in this chat')),
        );
        const closeScan = el('button', 'mini-btn', '×');
        closeScan.type = 'button';
        closeScan.setAttribute('data-guide', 'ui-plus-chatfind-scope');
        closeScan.addEventListener('click', () => { ui.slopScanBox.hidden = true; });
        hdr.append(closeScan);
        ui.slopScanBox.append(hdr);
        for (const r of res.rows) {
            const row = el('div', 'slop-scan-row');
            row.append(
                el('span', 'slop-scan-word', r.item.label || r.item.find),
                el('span', 'slop-scan-cnt', r.totalMatches === 1 ? Tx('once') : Tx('{count} times', { count: r.totalMatches }))
            );
            const jumpBtn = el('button', 'mini-btn', Tx('Show'));
            jumpBtn.type = 'button';
            jumpBtn.setAttribute('data-guide', 'ui-plus-chatfind-scope');
            jumpBtn.addEventListener('click', () => {
                ui.findInp.value = r.item.find || '';
                ui.repInp.value = r.item.replace || '';
                useRegex = !!r.item.regex;
                wholeWord = !!r.item.wholeWord;
                matchCase = !!r.item.matchCase;
                setReplaceExpanded(true);
                syncOptionBtns();
                runScan({ keepPosition: false, scroll: true });
            });
            row.append(jumpBtn);
            if (r.item.replace) {
                const fixBtn = el('button', 'mini-btn', `→ ${r.item.replace.slice(0, 14)}`);
                fixBtn.type = 'button';
                fixBtn.title = Tx('Replace all "{find}" with "{replace}" (Undo supported)', { find: r.item.find, replace: r.item.replace });
                fixBtn.setAttribute('data-guide', 'ui-plus-chatfind-scope');
                fixBtn.addEventListener('click', async () => {
                    ui.findInp.value = r.item.find || '';
                    ui.repInp.value = r.item.replace || '';
                    useRegex = !!r.item.regex;
                    wholeWord = !!r.item.wholeWord;
                    matchCase = !!r.item.matchCase;
                    syncOptionBtns();
                    runScan({ keepPosition: false, scroll: false });
                    await doReplaceAll();
                    runWatchlistBatchScan();
                });
                row.append(fixBtn);
            }
            ui.slopScanBox.append(row);
        }
        return res;
    }

    async function addCurrentToSlop() {
        const find = ui.findInp.value.trim();
        if (!find) return;
        const next = [
            {
                id: `slop-${Date.now().toString(36)}`,
                label: find.slice(0, 32),
                find,
                replace: ui.repInp.value,
                regex: useRegex,
                wholeWord,
                matchCase,
            },
            ...slopItems,
        ];
        const res = await callStore('saveSlop', next);
        if (res && Array.isArray(res.items)) slopItems = res.items;
        renderSlopList();
    }

    async function resetSlopDefaults() {
        const res = await callStore('resetSlop');
        if (res && Array.isArray(res.items)) slopItems = res.items;
        renderSlopList();
    }

    // ---- UI Toggles ----
    function syncOptionBtns() {
        if (!ui) return;
        ui.optCase.classList.toggle('on', matchCase);
        ui.optCase.setAttribute('aria-pressed', matchCase ? 'true' : 'false');
        ui.optWord.classList.toggle('on', wholeWord);
        ui.optWord.setAttribute('aria-pressed', wholeWord ? 'true' : 'false');
        ui.optRegex.classList.toggle('on', useRegex);
        ui.optRegex.setAttribute('aria-pressed', useRegex ? 'true' : 'false');
        ui.optPreserve.classList.toggle('on', preserveCaseOpt);
        ui.optPreserve.setAttribute('aria-pressed', preserveCaseOpt ? 'true' : 'false');
        // (something behind ⋯ is on: seen without opening it)
        ui.scopeBtn.classList.toggle('on', matchCase || wholeWord || useRegex || preserveCaseOpt || includeHidden || speaker !== 'all' || swipeScope !== 'active');
        for (const b of ui.speakerBtns) b.classList.toggle('on', b.dataset.val === speaker);
        for (const b of ui.swipeBtns) b.classList.toggle('on', b.dataset.val === swipeScope);
        ui.hiddenChk.checked = includeHidden;
    }

    function setReplaceExpanded(exp) {
        replaceExpanded = !!exp;
        if (!ui) return;
        ui.repRow.hidden = !replaceExpanded;
        ui.repBtn.classList.toggle('on', replaceExpanded);
        ui.repBtn.setAttribute('aria-expanded', replaceExpanded ? 'true' : 'false');
    }

    function setScopeExpanded(exp) {
        scopeExpanded = !!exp;
        if (!ui) return;
        ui.scopeBox.hidden = !scopeExpanded;
        ui.scopeBtn.setAttribute('aria-expanded', scopeExpanded ? 'true' : 'false');
        if (scopeExpanded) ensureSlopLoaded();
    }

    // ---- Build Shadow DOM ----
    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        host.setAttribute('data-stdesk-no-wheel', '1');
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });

        const style = el('style');
        style.textContent = SHADOW_CSS;

        const bar = el('div', 'bar');
        bar.hidden = true;
        bar.setAttribute('role', 'search');
        bar.setAttribute('aria-label', Tx('Search and replace in chat'));

        // How to search (behind ⋯)
        const option = (text, title, flip) => {
            const b = el('button', 'opt', text);
            b.type = 'button';
            b.title = title;
            b.setAttribute('data-guide', 'ui-plus-chatfind-opt');
            b.addEventListener('click', () => { flip(); syncOptionBtns(); runScan({ keepPosition: false, scroll: true }); });
            return b;
        };
        const optCase = option(Tx('Match case'), Tx('Capitals must be the same'), () => { matchCase = !matchCase; });
        const optWord = option(Tx('Whole word'), Tx('Not inside longer words'), () => { wholeWord = !wholeWord; });
        const optRegex = option(Tx('Regex'), Tx('The word is a regular expression'), () => { useRegex = !useRegex; });
        const optPreserve = option(Tx('Keep capitals'), Tx('What is put in gets the capitals of what was there'), () => { preserveCaseOpt = !preserveCaseOpt; });

        // Row 1: Find
        const findRow = el('div', 'row');
        const findWrap = el('div', 'inp-wrap');
        const findInp = el('input', 'inp');
        findInp.type = 'text';
        findInp.placeholder = Tx('Find in chat…');
        findInp.setAttribute('aria-label', Tx('Find in chat'));
        findInp.setAttribute('data-guide', 'ui-plus-chatfind-input');

        findWrap.append(findInp);

        const status = el('span', 'status', '');
        status.setAttribute('aria-live', 'polite');

        const prevBtn = el('button', 'ibtn');
        prevBtn.type = 'button';
        prevBtn.title = Tx('Older (Enter)');
        prevBtn.setAttribute('aria-label', Tx('Older'));
        prevBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        prevBtn.append(svgIcon(['M12 19V5', 'm5 12 7-7 7 7']));
        prevBtn.addEventListener('click', () => stepMatch(-1));

        const nextBtn = el('button', 'ibtn');
        nextBtn.type = 'button';
        nextBtn.title = Tx('Newer (Shift+Enter)');
        nextBtn.setAttribute('aria-label', Tx('Newer'));
        nextBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        nextBtn.append(svgIcon(['M12 5v14', 'm19 12-7 7-7-7']));
        nextBtn.addEventListener('click', () => stepMatch(1));

        const repBtn = el('button', 'rbtn', Tx('Replace'));
        repBtn.type = 'button';
        repBtn.title = Tx('Replace (Ctrl+H)');
        repBtn.setAttribute('aria-expanded', 'false');
        repBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        repBtn.addEventListener('click', () => {
            setReplaceExpanded(!replaceExpanded);
            (replaceExpanded ? ui.repInp : ui.findInp).focus();
        });

        const scopeBtn = el('button', 'ibtn', '⋯');
        scopeBtn.type = 'button';
        scopeBtn.title = Tx('How to search, word list');
        scopeBtn.setAttribute('aria-label', Tx('How to search, word list'));
        scopeBtn.setAttribute('aria-expanded', 'false');
        scopeBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        scopeBtn.addEventListener('click', () => setScopeExpanded(!scopeExpanded));

        const closeBtn = el('button', 'ibtn');
        closeBtn.type = 'button';
        closeBtn.title = Tx('Close (Esc)');
        closeBtn.setAttribute('aria-label', Tx('Close'));
        closeBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        closeBtn.append(svgIcon(['M6 6l12 12', 'M18 6 6 18']));
        closeBtn.addEventListener('click', () => close());

        findRow.append(findWrap, status, prevBtn, nextBtn, repBtn, scopeBtn, closeBtn);

        // Row 2: Replace
        const repRow = el('div', 'row');
        repRow.hidden = true;
        const repWrap = el('div', 'inp-wrap');
        const repInp = el('input', 'inp');
        repInp.type = 'text';
        repInp.placeholder = Tx('Replace with…');
        repInp.setAttribute('aria-label', Tx('Replace with'));
        repInp.setAttribute('data-guide', 'ui-plus-chatfind-input');

        repWrap.append(repInp);

        const repOneBtn = el('button', 'rbtn', Tx('This one'));
        repOneBtn.type = 'button';
        repOneBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        repOneBtn.addEventListener('click', () => { doReplaceOne(); });

        const repAllBtn = el('button', 'rbtn primary', Tx('All'));
        repAllBtn.type = 'button';
        repAllBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        repAllBtn.addEventListener('click', () => { doReplaceAll(); });

        repRow.append(repWrap, repOneBtn, repAllBtn);

        // Behind ⋯
        const scopeBox = el('div', 'scope');
        scopeBox.hidden = true;

        const rSpeaker = el('div', 'scope-row');
        const spSeg = el('div', 'seg');
        const speakerBtns = [];
        for (const [val, lbl] of [['all', Tx('Everybody')], ['ai', 'AI'], ['user', Tx('You')]]) {
            const b = el('button', '', lbl);
            b.type = 'button';
            b.dataset.val = val;
            b.setAttribute('data-guide', 'ui-plus-chatfind-scope');
            b.addEventListener('click', () => { speaker = val; syncOptionBtns(); runScan({ keepPosition: false, scroll: true }); });
            speakerBtns.push(b);
            spSeg.append(b);
        }
        rSpeaker.append(spSeg);

        const swSeg = el('div', 'seg');
        const swipeBtns = [];
        for (const [val, lbl] of [['active', Tx('Shown swipe')], ['all', Tx('All swipes')]]) {
            const b = el('button', '', lbl);
            b.type = 'button';
            b.dataset.val = val;
            b.setAttribute('data-guide', 'ui-plus-chatfind-scope');
            b.addEventListener('click', () => { swipeScope = val; syncOptionBtns(); runScan({ keepPosition: false, scroll: true }); });
            swipeBtns.push(b);
            swSeg.append(b);
        }
        rSpeaker.append(swSeg);

        const hiddenLbl = el('label', 'chk');
        const hiddenChk = document.createElement('input');
        hiddenChk.type = 'checkbox';
        hiddenChk.setAttribute('data-guide', 'ui-plus-chatfind-scope');
        hiddenChk.addEventListener('change', () => { includeHidden = hiddenChk.checked; runScan({ keepPosition: false, scroll: true }); });
        hiddenLbl.append(hiddenChk, document.createTextNode(Tx('Hidden messages')));
        rSpeaker.append(hiddenLbl);

        const slopHead = el('div', 'slop-head');
        slopHead.append(el('span', 'scope-lbl', Tx('Word list')));
        const slopActs = el('div', 'slop-acts');
        const scanAllSlopBtn = el('button', 'mini-btn', Tx('Look for all'));
        scanAllSlopBtn.type = 'button';
        scanAllSlopBtn.title = Tx('Look for every word of the list in this chat');
        scanAllSlopBtn.setAttribute('data-guide', 'ui-plus-chatfind-scope');
        scanAllSlopBtn.addEventListener('click', () => { runWatchlistBatchScan(); });
        const addSlopBtn = el('button', 'mini-btn', Tx('Save word'));
        addSlopBtn.title = Tx('Put the word above on the list, with what replaces it');
        addSlopBtn.type = 'button';
        addSlopBtn.setAttribute('data-guide', 'ui-plus-chatfind-scope');
        addSlopBtn.addEventListener('click', () => { addCurrentToSlop(); });
        const resetSlopBtn = el('button', 'mini-btn', Tx('Reset'));
        resetSlopBtn.title = Tx('The list as it came with the app');
        resetSlopBtn.type = 'button';
        resetSlopBtn.setAttribute('data-guide', 'ui-plus-chatfind-scope');
        resetSlopBtn.addEventListener('click', () => { resetSlopDefaults(); });
        slopActs.append(scanAllSlopBtn, addSlopBtn, resetSlopBtn);
        slopHead.append(slopActs);

        const slopList = el('div', 'slop-list');
        const slopScanBox = el('div', 'slop-scan-box');
        slopScanBox.hidden = true;
        const rHow = el('div', 'scope-row');
        rHow.append(optCase, optWord, optRegex, optPreserve);
        scopeBox.append(rHow, rSpeaker, slopHead, slopList, slopScanBox);

        // Truncated message banner
        const truncStrip = el('div', 'notice');
        truncStrip.hidden = true;
        const truncText = el('span', 'notice-text', '');
        const truncBtn = el('button', 'rbtn', Tx('Go there'));
        truncBtn.type = 'button';
        truncBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        truncBtn.addEventListener('click', () => {
            const m = activeIdx >= 0 ? scanResult.matches[activeIdx] : null;
            if (m) loadEarlierToMessage(m.msgIndex);
        });
        truncStrip.append(truncText, truncBtn);

        // Status / Undo / Warning strip
        const noticeStrip = el('div', 'notice');
        noticeStrip.hidden = true;
        const noticeText = el('span', 'notice-text', '');
        const noticeActs = el('div', 'notice-acts');
        const undoBtn = el('button', 'rbtn primary', Tx('Undo'));
        undoBtn.type = 'button';
        undoBtn.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        undoBtn.addEventListener('click', () => { doUndo(); });
        const noticeClose = el('button', 'ibtn');
        noticeClose.type = 'button';
        noticeClose.title = Tx('Dismiss');
        noticeClose.setAttribute('data-guide', 'ui-plus-chatfind-btn');
        noticeClose.append(svgIcon(['M6 6l12 12', 'M18 6 6 18']));
        noticeClose.addEventListener('click', hideNotice);
        noticeActs.append(undoBtn, noticeClose);
        noticeStrip.append(noticeText, noticeActs);

        // Input events
        findInp.addEventListener('input', () => {
            clearTimeout(scanTimer);
            scanTimer = setTimeout(() => runScan({ keepPosition: false, scroll: true }), 80);
        });
        findInp.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                stepMatch(e.shiftKey ? 1 : -1);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                close();
            }
        });
        repInp.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (e.repeat || e.isComposing) return;
                if (e.ctrlKey && e.altKey) doReplaceAll();
                else doReplaceOne();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                close();
            }
        });

        bar.append(findRow, repRow, scopeBox, truncStrip, noticeStrip);
        root.append(style, bar);
        document.body.append(host);

        ui = {
            bar, repBtn, findWrap, findInp, optCase, optWord, optRegex, status,
            prevBtn, nextBtn, scopeBtn, closeBtn,
            repRow, repInp, optPreserve, repOneBtn, repAllBtn,
            scopeBox, speakerBtns, swipeBtns, hiddenChk, slopList, slopScanBox,
            truncStrip, truncText, truncBtn,
            noticeStrip, noticeText, undoBtn,
        };
        built = true;
        syncOptionBtns();
        syncButtons();
    }

    // ---- Open / Close / Toggle ----
    // The search box comes first (it opens this with a query); replacing starts here.
    function open({ replace = false, fromShortcut = false, query = '', jump = false, newest = false } = {}) {
        if (!on || !built) return false;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return false;

        if (fromShortcut && kit.editorFind?.(replace)) return true;
        if (kit.dialogOpen?.()) return false;

        const plus = kit.parts.plus;
        if (!replace && !query && plus?.isOn?.()) return plus.openFind({ chat: true, query: openState ? ui.findInp.value : '' });

        const wasOpen = openState;
        if (kit.opening?.('chatfind') === false) return true;
        openState = true;
        kit.parts.layout?.showChat?.();
        if (!wasOpen) anchor = lastInSight();
        positionBar();
        ui.bar.hidden = false;
        if (query) {
            // (what the box counted, not what was set behind ⋯ the last time)
            matchCase = wholeWord = useRegex = includeHidden = false;
            speaker = 'all';
            swipeScope = 'active';
            setReplaceExpanded(replace);
            setScopeExpanded(false);
            ui.findInp.value = query;
            anchor = newest ? Infinity : lastInSight(); // (a chat just opened may not be scrolled to its end yet)
            if (!undoStack.length) hideNotice(); // (Undo stays)
            syncOptionBtns();
        }
        if (replace) setReplaceExpanded(true);

        // Pre-fill from current page text selection if short & single-line.
        if (!wasOpen && !query) {
            try {
                const sel = String(window.getSelection?.()?.toString?.() || '').trim();
                if (sel && sel.length <= 120 && !sel.includes('\n')) {
                    ui.findInp.value = sel;
                }
            } catch { /* ignore */ }
        }

        runScan({ keepPosition: wasOpen && !query, scroll: true });
        // Several words, from another chat: SillyTavern finds them anywhere in it, here they stand together.
        // It also looks into hidden messages.
        const words = query.split(/\s+/).sort((a, b) => b.length - a.length);
        for (const [w, hidden] of jump && !scanResult.totalMatches ? [[query, true], ...words.map(w => [w, false]), ...words.map(w => [w, true])] : []) {
            includeHidden = hidden;
            ui.findInp.value = w;
            runScan({ scroll: true });
            if (scanResult.totalMatches) break;
        }
        syncOptionBtns();
        const first = scanResult.matches[activeIdx];
        if (jump && first && first.msgIndex < lowestLoadedMesId()) loadEarlierToMessage(first.msgIndex);
        if (newest && first) keepInSight();
        requestAnimationFrame(() => {
            if (!openState || !ui) return;
            if (replace && ui.findInp.value.trim()) {
                ui.repInp.focus();
                ui.repInp.select();
            } else {
                ui.findInp.focus();
                ui.findInp.select();
            }
            letGo?.();
            letGo = kit.holdFocus?.(root, 2500) || null;
        });
        return true;
    }

    function close() {
        if (!openState) return false;
        openState = false;
        letScroll?.();
        letGo?.();
        letGo = null;
        clearTimeout(scanTimer);
        clearHighlights();
        if (ui) ui.bar.hidden = true;
        return true;
    }

    function toggle(opts = {}) {
        if (openState && !opts.replace) return close();
        if (!opts.replace && kit.parts.plus?.isFindOpen?.()) { kit.parts.plus.closeFind(); return true; }
        return open(opts);
    }

    // ---- Page & ST Listeners ----
    let stBindTimer = 0;
    let bodyPosObs = null;
    function attachStEventsOnce(triesLeft = 60) {
        if (!on) return;
        const ctx = getCtx();
        if (ctx?.eventSource && ctx?.event_types) {
            const es = ctx.eventSource;
            const et = ctx.event_types;
            const onChatChanged = () => {
                undoStack = [];
                hideNotice();
                if (openState) scheduleScan();
            };
            const onMsgChanged = () => { if (openState) scheduleScan(); };
            const watch = (evName, fn) => {
                if (!evName || typeof es.on !== 'function') return;
                es.on(evName, fn);
                stEventOffs.push(() => { try { es.removeListener?.(evName, fn); } catch { /* ignore */ } });
            };
            watch(et.CHAT_CHANGED, onChatChanged);
            watch(et.MESSAGE_RECEIVED, onMsgChanged);
            watch(et.MESSAGE_SENT, onMsgChanged);
            watch(et.MESSAGE_EDITED, onMsgChanged);
            watch(et.MESSAGE_SWIPED, onMsgChanged);
            watch(et.MESSAGE_DELETED, onMsgChanged);
            watch(et.MORE_MESSAGES_LOADED, onMsgChanged);
            return;
        }
        if (triesLeft > 0) {
            stBindTimer = setTimeout(() => { stBindTimer = 0; attachStEventsOnce(triesLeft - 1); }, 250);
        }
    }
    function bindEvents() {
        kit.esc?.register('chatfind', 70, () => {
            if (on && openState) { close(); return true; }
            return false;
        });
        const onResize = () => { if (openState) positionBar(); };
        window.addEventListener('resize', onResize, { passive: true });
        try {
            bodyPosObs = new MutationObserver(() => { if (openState) positionBar(); });
            bodyPosObs.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
        } catch { bodyPosObs = null; }
        winListeners.push(
            () => kit.esc?.unregister('chatfind'),
            () => window.removeEventListener('resize', onResize),
            () => { if (bodyPosObs) { bodyPosObs.disconnect(); bodyPosObs = null; } },
        );
        attachStEventsOnce();
    }

    function unbindEvents() {
        if (stBindTimer) { clearTimeout(stBindTimer); stBindTimer = 0; }
        for (const off of winListeners.splice(0)) { try { off(); } catch { /* ignore */ } }
        for (const off of stEventOffs.splice(0)) { try { off(); } catch { /* ignore */ } }
    }

    // ---- Pagekit Lifecycle ----
    function enable(cfg) {
        if (!TR) return 'not possible: text replace helper missing';
        readOnly = Boolean(cfg && cfg.readOnly);
        if (on) {
            syncButtons();
            return 'on';
        }
        on = true;
        buildHost();
        bindEvents();
        syncButtons();
        return 'on';
    }

    function configure(cfg) {
        readOnly = Boolean(cfg && cfg.readOnly);
        syncButtons();
        return 'on';
    }

    function disable() {
        if (!on) return;
        on = false;
        close();
        unbindEvents();
        clearHighlights();
        if (host && host.parentNode) host.remove();
        host = null;
        root = null;
        ui = null;
        built = false;
        slopLoaded = false;
        slopItems = [];
        replaceExpanded = false;
        scopeExpanded = false;
        loadingEarlier = false;
        undoStack = [];
    }

    kit.parts.chatfind = {
        enable,
        configure,
        disable,
        isOn: () => on,
        open,
        close,
        toggle,
        setReplaceExpanded,
        setScopeExpanded,
        peek,
        scanWatchlist: () => runWatchlistBatchScan(),
        getState: () => ({
            on,
            open: openState,
            replaceExpanded,
            scopeExpanded,
            readOnly,
            totalMatches: scanResult.totalMatches,
            messageCount: scanResult.messageCount,
            activeIdx,
            undoCount: undoStack.length,
        }),
    };
})();
