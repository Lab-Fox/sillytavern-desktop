// page/smooth.js — long chats stay smooth (Batch 12). Put into SillyTavern's
// page by pagekit.js while the performance setting wants it; adds nothing
// while off. SillyTavern's own controls and messages stay where they are.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.smooth) return;

    const MANY = 60;                         // shown messages before far ones are skipped
    const MANY_CLASS = 'stdesk-smooth-many'; // on <body>, read by page/smooth.css
    const PIECE = 25;                        // older messages per showMoreMessages call
    const PAUSE_MS = 30;                     // a breath between pieces, so the page paints
    const AUTO_KEY = 'st-desktop.smooth.autoLoad';
    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'smooth';
    const HLJS_MARGIN = 1500;                // px around the view: code blocks this near highlight now
    const RULES = 1000;                      // compiled selectors jQuery may keep (it keeps 50)
    const NEAR_BOTTOM = 8;                   // messages at the end highlight at once when built
    const PIN_CONTENT_MS = 600;              // content must have changed this recently to follow the end

    let on = false;
    let rulesWere = 0;       // jQuery's own limit while ours is in place
    let mutObs = null;       // #chat children: messages and SillyTavern's show-more button
    let contentObs = null;   // anything inside #chat changes (streaming text, new messages)
    let lastContentAt = 0;   // when #chat last changed: only then can end heights be estimates
    let chatEl = null;       // #chat with our scroll listener
    let stPromise = null;    // import('/script.js') once
    let host = null;         // our one element; all its controls live in its shadow root
    let ui = null;
    let loading = null;      // { mode, target, done, stop }
    let autoOn = true;
    let quietUntil = 0;      // ignore scroll changes made by loading itself
    let autoTimer = null;
    let pinOn = false;       // keep the end in view while skipped messages near it lay out
    let pinBase = 0;
    let pinRaf = 0;
    let pinTimers = [];
    let jumpRaf = 0;         // stepping to a flashed (/chat-jump) message
    let jumpTarget = null;
    let jumpTries = 0;
    let jumpStable = 0;
    let jumpUntil = 0;
    let printSaved = null;   // layout saved around a print, so printing matches off
    let hljsObj = null, hljsOrig = null, hljsWrapper = null, retryTimer = null;
    let formStyle = null;    // <html>.style with our setProperty while on (see patchFormVar)
    let formSet = null;      // its original setProperty
    let formPending = null;  // { value, priority } waiting for typing to pause
    let formTimer = null;
    let io = null;           // sees deferred code blocks come near the view
    const pending = new Map(); // code blocks waiting to be highlighted
    const SCROLL_TOP = typeof Element === 'function' ? Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop') : null;
    const SCROLL_TO = typeof Element === 'function' && typeof Element.prototype.scrollTo === 'function' ? Element.prototype.scrollTo : null;
    const scrollTopOf = el => (SCROLL_TOP ? SCROLL_TOP.get.call(el) : el.scrollTop);

    const chat = () => document.querySelector('#chat');
    const shown = () => Array.from(document.querySelectorAll('#chat > .mes'));
    const moreButton = () => document.querySelector('#show_more_messages');

    // ---- 38.5: jQuery asks every rule of SillyTavern and its extensions at every click and changed field. It keeps
    // 50 of them ready; a heavy user has over 300, so all were made anew each time (3.2 ms an event, 1 ms with room
    // for all; another connection sets a hundred fields: 570 ms, 235). The limit is jQuery's own setting for this. ----
    function moreRules(more) {
        const e = window.jQuery?.expr;
        if (!e || typeof e.cacheLength !== 'number') return;
        if (more) { if (e.cacheLength < RULES) { rulesWere = e.cacheLength; e.cacheLength = RULES; } } else if (rulesWere) { if (e.cacheLength === RULES) e.cacheLength = rulesWere; rulesWere = 0; }
    }

    // ---- 12.3: messages far from view are not laid out, from 60 shown messages on ----
    const refreshMany = () => {
        if (!on) return;
        const many = document.querySelectorAll('#chat > .mes').length >= MANY;
        document.body?.classList.toggle(MANY_CLASS, many);
    };

    // ---- 12.4: show more in pieces, Show all with progress and Stop, auto-load ----
    const readAuto = () => {
        try { autoOn = window.localStorage ? window.localStorage.getItem(AUTO_KEY) !== '0' : true; } catch { autoOn = true; }
    };
    const writeAuto = () => {
        try { window.localStorage?.setItem(AUTO_KEY, autoOn ? '1' : '0'); } catch { /* private or blocked storage */ }
    };

    const remaining = () => {
        if (!moreButton()) return 0;
        const first = document.querySelector('#chat > .mes');
        const id = Number(first?.getAttribute?.('mesid'));
        if (first && Number.isFinite(id) && id > 0) return id;
        const ctx = window.SillyTavern?.getContext?.();
        const total = Number(ctx?.chat?.length) || 0;
        return Math.max(0, total - shown().length);
    };

    const getS = () => {
        if (!stPromise) stPromise = import('/script.js').catch(e => { stPromise = null; throw e; });
        return stPromise;
    };

    // Keeps the message at the top of the view where it is while older ones are added above.
    const topAnchor = el => {
        const top = el.getBoundingClientRect().top;
        for (const m of el.querySelectorAll(':scope > .mes')) {
            const r = m.getBoundingClientRect();
            if (r.bottom > top + 1) return { id: m.getAttribute('mesid'), y: r.top - top };
        }
        return null;
    };
    const restoreAnchor = (el, a) => {
        if (!a) return;
        const m = el.querySelector(`:scope > .mes[mesid="${a.id}"]`);
        if (!m) return;
        const now = m.getBoundingClientRect().top - el.getBoundingClientRect().top;
        const d = now - a.y;
        if (Math.abs(d) >= 1) el.scrollTop += d;
    };

    const buildHost = () => {
        host = document.createElement('span');
        host.setAttribute(HOST_ATTR, PART);
        const root = kit.shadow && host.attachShadow ? kit.shadow(host) : host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
        const style = document.createElement('style');
        style.textContent = `
            :host { display: inline-flex; align-items: center; gap: 8px; }
            span, button, label { font: inherit; }
            button {
                font: inherit; cursor: pointer; padding: 2px 9px; border-radius: 8px;
                color: var(--SmartThemeBodyColor, #eee);
                background: transparent;
                border: 1px solid var(--SmartThemeBorderColor, #888);
            }
            button:hover { filter: brightness(1.2); }
            button:disabled { opacity: .5; cursor: default; }
            label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap; }
            input { margin: 0; cursor: pointer; }
            .progress { white-space: nowrap; font-variant-numeric: tabular-nums; }
            [hidden] { display: none !important; }
        `;
        const rest = document.createElement('span');
        rest.className = 'rest';
        const all = document.createElement('button');
        all.type = 'button';
        all.className = 'all';
        all.title = Tx('Load all older messages, in small pieces so the page stays smooth');
        const auto = document.createElement('label');
        auto.className = 'auto';
        auto.title = Tx('Load older messages by themselves when you scroll to the top');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'auto-load';
        auto.append(box, document.createTextNode(Tx('Load older on scroll')));
        rest.append(all, auto);

        const busy = document.createElement('span');
        busy.className = 'busy';
        busy.hidden = true;
        const progress = document.createElement('span');
        progress.className = 'progress';
        progress.setAttribute('role', 'status');
        progress.setAttribute('aria-live', 'polite');
        const stop = document.createElement('button');
        stop.type = 'button';
        stop.className = 'stop';
        stop.textContent = Tx('Stop');
        stop.title = Tx('Stop loading older messages');
        busy.append(progress, stop);

        all.addEventListener('click', () => {
            if (loading) return;
            startLoad('all');
        });
        stop.addEventListener('click', () => {
            if (loading) loading.stop = true;
        });
        box.addEventListener('change', () => {
            autoOn = box.checked;
            writeAuto();
        });

        root.append(style, rest, busy);
        // Clicks in our controls must not reach SillyTavern's own show-more button.
        host.addEventListener('click', e => e.stopPropagation());
        ui = { rest, all, auto, busy, progress, autoBox: box };
        renderUi();
    };

    const renderUi = () => {
        if (!ui) return;
        const rem = remaining();
        if (loading) {
            ui.rest.hidden = true;
            ui.busy.hidden = false;
            const text = `${loading.done} / ${loading.target}`;
            if (ui.progress.textContent !== text) ui.progress.textContent = text;
        } else {
            ui.rest.hidden = false;
            ui.busy.hidden = true;
            const text = Tx('Show all ({count})', { count: rem });
            if (ui.all.textContent !== text) ui.all.textContent = text;
            ui.all.disabled = rem <= 0;
            ui.autoBox.checked = autoOn;
        }
    };

    const ensureHost = () => {
        if (!on) return;
        const btn = moreButton();
        if (!btn) {
            if (host && host.isConnected) host.remove();
            return;
        }
        if (!host) buildHost();
        if (host.parentNode !== btn) btn.appendChild(host);
        renderUi();
    };

    const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const tick = () => new Promise(r => setTimeout(r, 0));

    // Puts SillyTavern's swipe buttons back after hideSwipeButtons(), in pieces.
    // showSwipeButtons() calls refreshSwipeButtons(), which touches the class of
    // every shown message at once; SillyTavern's keyboard.js watches class
    // changes and scans each changed message, so with 1,000 messages that one
    // call blocks for 300-400 ms. Do the same class and picker updates in small
    // groups (so each scan is short), then flip SillyTavern's flag without
    // running its full refresh a second time.
    const restoreSwipes = async S => {
        let constants = null;
        let picker = null;
        try {
            [constants, picker] = await Promise.all([
                import('/scripts/constants.js'),
                import('/scripts/swipe-picker.js'),
            ]);
        } catch { /* older SillyTavern: fall back to its own full refresh below */ }
        const ctx = window.SillyTavern?.getContext?.();
        // showSwipeButtons() clears SillyTavern's hidden flag and then refreshes
        // every message. With an empty chat list that refresh returns before it
        // touches any message, so the flag flips without the long block.
        let flipped = false;
        if (typeof S.showSwipeButtons === 'function') {
            const arr = ctx?.chat;
            if (Array.isArray(arr)) {
                const saved = arr.slice();
                try {
                    arr.length = 0;
                    S.showSwipeButtons();
                    flipped = true;
                } catch { /* fall back below */ } finally {
                    arr.length = 0;
                    arr.push(...saved);
                }
            } else {
                try { S.showSwipeButtons(); flipped = true; } catch { /* fall back below */ }
            }
        }
        const allowed = () => {
            if (typeof S.isSwipingAllowed === 'function') {
                try { return !!S.isSwipingAllowed(); } catch { /* older SillyTavern */ }
            }
            return true;
        };
        // Not allowed: generating, swipes off or hidden, mid-swipe or editing.
        // Leave hideAllSwipeButtons on <body> (our hideSwipeButtons() put it
        // there; SillyTavern's own refresh will update it when allowed again).
        if (flipped && !allowed()) return;
        if (!flipped || !ctx || !constants || !picker || typeof S.isSwipingAllowed !== 'function' || typeof S.isMessageSwipeable !== 'function') {
            // Older SillyTavern: its own full refresh handles allowed or not.
            if (!flipped) S.showSwipeButtons();
            return;
        }
        const all = Array.from(document.querySelectorAll('#chat > .mes[mesid]'));
        const OVER = constants.OVERSWIPE_BEHAVIOR || {};
        const firstId = Number(all[0]?.getAttribute('mesid') ?? 0);
        const CHUNK = 100;
        for (let start = 0; start < all.length; start += CHUNK) {
            if (!allowed()) return;
            const end = Math.min(all.length, start + CHUNK);
            for (let i = start; i < end; i++) {
                const div = all[i];
                const id = firstId + i;
                const message = ctx.chat?.[id];
                if (!message) continue;
                if (!div.classList.contains('fade')) div.classList.add('fade');
                const $p = $(div).find('.mes_swipe_picker');
                if (S.isMessageSwipeable(id, message)) {
                    const isLastSwipe = (message?.swipes?.length ?? 1) - 1 <= (message?.swipe_id ?? 0);
                    const hasSwipes = (message?.swipes?.length ?? 0) > 1;
                    const over = S.getOverswipeBehavior?.(id, message);
                    const pristine = over === OVER.PRISTINE_GREETING;
                    const overswipeable = (isLastSwipe && over === OVER.REGENERATE) || over === OVER.EDIT_GENERATE;
                    div.classList.toggle('last_swipe', overswipeable);
                    div.classList.toggle('swipes_visible', hasSwipes || pristine);
                } else if (div.classList.contains('swipes_visible') || div.classList.contains('last_swipe')) {
                    div.classList.remove('swipes_visible', 'last_swipe');
                }
                // Same as SillyTavern's refreshSwipeButtons(): historical AI
                // messages can open the picker even when not swipeable.
                if ($p.length) $p.toggle(picker.canOpenSwipePickerForMessage(id));
            }
            // Let SillyTavern's keyboard observer scan this group before the next one.
            await tick();
        }
        if (!allowed()) return;
        document.body?.classList.remove('hideAllSwipeButtons');
        await tick();
    };

    const startLoad = async mode => {
        if (!on || loading) return;
        const el = chat();
        if (!el || !moreButton()) return;
        const rem = remaining();
        if (rem <= 0) return;
        let target = rem;
        if (mode === 'more') {
            const trunc = Number(window.SillyTavern?.getContext?.()?.powerUserSettings?.chat_truncation);
            target = trunc > 0 ? Math.min(trunc, rem) : rem;
        } else if (mode === 'auto') {
            target = Math.min(PIECE, rem);
        }
        clearPin();
        stopJumpAlign();
        const job = { mode, target, done: 0, stop: false };
        loading = job;
        renderUi();
        let S;
        try { S = await getS(); } catch { S = null; }
        if (!S || typeof S.showMoreMessages !== 'function') {
            if (loading === job) { loading = null; renderUi(); }
            return;
        }
        let left = target;
        // SillyTavern's showMoreMessages() redraws the swipe buttons of every shown
        // message at each call, which grows with the chat (about 0.15 ms a message).
        // Its own hideSwipeButtons() makes that step cheap; showSwipeButtons() puts
        // them back, once, when loading ends.
        let hidSwipes = false;
        if (typeof S.hideSwipeButtons === 'function') {
            try { S.hideSwipeButtons(); hidSwipes = true; } catch { hidSwipes = false; }
        }
        // SillyTavern's keyboard observer scans the page when the body class
        // changes; let that settle as its own task before the first piece.
        if (hidSwipes) await tick();
        try {
            while (left > 0 && !job.stop && loading === job && on) {
                if (!host?.isConnected) break;
                const now = remaining();
                if (now <= 0) break;
                const piece = Math.min(PIECE, left, now);
                const anchor = topAnchor(el);
                try { await S.showMoreMessages(piece); } catch { break; }
                // Let the frame paint, then put the view back where it was.
                await nextFrame();
                restoreAnchor(el, anchor);
                quietUntil = performance.now() + 500;
                left -= piece;
                job.done += piece;
                if (loading === job) renderUi();
                if (job.stop || left <= 0 || !on) break;
                await new Promise(r => setTimeout(r, PAUSE_MS));
            }
        } finally {
            if (hidSwipes) {
                try { await restoreSwipes(S); } catch { try { S.showSwipeButtons(); } catch { /* older SillyTavern */ } }
            }
            if (loading === job) loading = null;
            quietUntil = performance.now() + 300;
            renderUi();
        }
    };

    const onScroll = () => {
        if (!on) return;
        if (pinOn && chatEl && !loading) {
            const top = scrollTopOf(chatEl);
            if (top < pinBase - 12) clearPin(); // the user moved away from the end
            else if (top > pinBase) pinBase = top;
        }
        if (!autoOn || loading) return;
        if (performance.now() < quietUntil) return;
        if (autoTimer) return;
        autoTimer = setTimeout(() => {
            autoTimer = null;
            if (!on || !autoOn || loading || performance.now() < quietUntil) return;
            const el = chat();
            if (!el || !host?.isConnected || !moreButton()) return;
            if (el.scrollTop > 120) return;
            startLoad('auto');
        }, 110);
    };

    // SillyTavern's own "Show more messages" button (capture, before its click handler).
    const onDocClick = e => {
        if (!on) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (host && (e.target === host || path.includes(host))) return; // our own controls
        const btn = e.target?.closest?.('#show_more_messages');
        if (!btn) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (loading) return;
        startLoad('more');
    };

    // ---- 12.6: code blocks far from view are highlighted when they come near ----
    // SillyTavern builds every message with addCopyToCodeBlocks() ->
    // hljs.highlightElement(), one after another. In a long chat most of those
    // messages are far off screen, and auto-detecting the language of each block
    // is most of the time opening a chat takes. Keep that work for later: only
    // blocks near the view (or in the last few messages, where a chat opens) are
    // highlighted right away; the rest when they come near, and all of them when
    // the part is turned off or the page is printed. A small chat is untouched.
    const isLongChat = () => {
        if (document.querySelectorAll('#chat > .mes').length >= MANY) return true;
        const ctx = window.SillyTavern?.getContext?.();
        return (Number(ctx?.chat?.length) || 0) >= MANY;
    };

    const highlightNow = (el, obj, orig) => {
        if (!el?.isConnected || !orig) return;
        let copy = null;
        for (const c of el.children || []) if (c.classList?.contains('code-copy')) { copy = c; break; }
        try { orig.call(obj, el); } catch { /* SillyTavern's own error path */ }
        // highlightElement() rewrote the inside of the code block; its copy button goes back last, as before.
        if (copy && !copy.isConnected) el.appendChild(copy);
    };

    const flushCode = el => {
        if (!pending.delete(el)) return;
        if (io) { try { io.unobserve(el); } catch { /* not observed */ } }
        highlightNow(el, hljsObj, hljsOrig);
    };

    const flushPending = () => { for (const el of [...pending.keys()]) flushCode(el); };

    // Off can come with hundreds of blocks still deferred: finish a few at a
    // time so turning the part off does not freeze the page.
    const flushLater = (jobs, obj, orig) => {
        if (!jobs.length || !orig) return;
        let i = 0;
        const step = () => {
            const until = performance.now() + 12;
            do highlightNow(jobs[i++], obj, orig);
            while (i < jobs.length && performance.now() < until);
            if (i < jobs.length) setTimeout(step, 0);
        };
        setTimeout(step, 0);
    };

    const shouldDefer = el => {
        if (!on || !el || el.nodeType !== 1) return false;
        if (el.dataset?.highlighted === 'yes' || el.classList?.contains('hljs')) return false;
        const mes = el.closest?.('.mes');
        if (!mes || (mes.isConnected && mes.parentElement?.id !== 'chat') || !isLongChat() || !io) return false;
        if (pending.has(el)) return true;
        if (el.isConnected) {
            const r = el.getBoundingClientRect?.();
            const vh = Number(window.innerHeight) || 800;
            return !(r && r.bottom >= -HLJS_MARGIN && r.top <= vh + HLJS_MARGIN);
        }
        // Being built for the page and not added yet: the last messages end up in view.
        const id = Number(mes.getAttribute('mesid'));
        const ctx = window.SillyTavern?.getContext?.();
        const len = Number(ctx?.chat?.length) || 0;
        if (Number.isFinite(id) && len > 0 && id >= len - NEAR_BOTTOM) return false;
        return true;
    };

    const deferCode = el => {
        pending.set(el, true);
        if (io) { try { io.observe(el); } catch { /* detached */ } }
    };

    const restoreHljs = () => {
        if (hljsObj && hljsWrapper && hljsObj.highlightElement === hljsWrapper) hljsObj.highlightElement = hljsOrig;
        hljsObj = null; hljsOrig = null; hljsWrapper = null;
    };

    const patchHljs = () => {
        const obj = window.hljs;
        if (!obj || typeof obj.highlightElement !== 'function') return false;
        if (hljsObj === obj && obj.highlightElement === hljsWrapper) return true;
        restoreHljs();
        hljsObj = obj;
        hljsOrig = obj.highlightElement;
        hljsWrapper = function (el) {
            if (on) {
                try {
                    if (shouldDefer(el)) { deferCode(el); return; }
                } catch { /* fall through to SillyTavern's own function */ }
            }
            return hljsOrig.apply(this, arguments);
        };
        obj.highlightElement = hljsWrapper;
        return true;
    };

    const ensureIo = () => {
        if (io || typeof IntersectionObserver !== 'function') return io;
        io = new IntersectionObserver(entries => {
            for (const e of entries) if (e.isIntersecting) flushCode(e.target);
        }, { rootMargin: `${HLJS_MARGIN}px 0px ${HLJS_MARGIN}px 0px` });
        return io;
    };

    // Printing with content-visibility: auto paints skipped messages as
    // bitmaps and, because their heights are only estimates, shows another
    // slice of the chat than SillyTavern does with the part off. For the
    // print, lay every message out like off mode, keeping the same message
    // at the same place; put the part back after printing.
    const onBeforePrint = () => {
        if (!on) return;
        // Never keep adding messages under the print dialog.
        if (loading) loading.stop = true;
        if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
        // The theme's variable must be current for the printed layout to match off.
        flushFormVar();
        clearPin();
        stopJumpAlign();
        const many = !!chatEl && document.body?.classList.contains(MANY_CLASS);
        const anchor = many ? topAnchor(chatEl) : null;
        if (many) {
            printSaved = { anchor };
            document.body.classList.remove(MANY_CLASS);
        }
        flushPending();
        if (many) restoreAnchor(chatEl, anchor);
    };
    const onAfterPrint = () => {
        if (!on || !printSaved) return;
        const { anchor } = printSaved;
        printSaved = null;
        document.body?.classList.add(MANY_CLASS);
        if (chatEl && anchor) restoreAnchor(chatEl, anchor);
        quietUntil = performance.now() + 300;
    };

    // ---- typing in a long chat: hold Moonlit Echoes' --formSheldHeight writes ----
    // The Moonlit Echoes theme measures #form_sheld on every input and form
    // resize and writes --formSheldHeight on <html>. Changing a custom property
    // on the root restyles every shown message: 1,000 messages took 75-85 ms a
    // keystroke (5-6 ms in the clone without the theme; measured 13.9 ms with
    // the write held). Only that theme's menus/drawers read the variable, never
    // the chat, and only while the smooth part is on. Hold the latest write
    // until typing pauses; put whatever is pending through when turned off.
    const FORM_VAR = '--formSheldHeight';
    const FORM_VAR_DELAY = 250; // ms after the last write

    const flushFormVar = () => {
        if (formTimer) { clearTimeout(formTimer); formTimer = null; }
        if (!formPending || !formStyle || !formSet) return;
        const { value, priority } = formPending;
        formPending = null;
        try {
            if (formStyle.getPropertyValue(FORM_VAR) === value
                && (priority || '') === formStyle.getPropertyPriority(FORM_VAR)) return;
            formSet.call(formStyle, FORM_VAR, value, priority);
        } catch { /* page is gone */ }
    };

    const restoreFormVar = () => {
        flushFormVar();
        if (formStyle) {
            try { delete formStyle.setProperty; } catch { /* not ours */ }
        }
        formStyle = null;
        formSet = null;
    };

    const patchFormVar = () => {
        if (formStyle || typeof document === 'undefined' || !document.documentElement?.style) return false;
        const style = document.documentElement.style;
        const set = style.setProperty;
        if (typeof set !== 'function') return false;
        const wrapped = function (name, value, priority) {
            if (name === FORM_VAR && on && document.body?.classList.contains(MANY_CLASS)) {
                const same = formStyle.getPropertyValue(FORM_VAR) === value
                    && (priority || '') === formStyle.getPropertyPriority(FORM_VAR);
                if (same) {
                    // Back to the value already shown: drop a pending write.
                    formPending = null;
                    if (formTimer) { clearTimeout(formTimer); formTimer = null; }
                    return;
                }
                formPending = { value, priority };
                if (formTimer) clearTimeout(formTimer);
                formTimer = setTimeout(() => { formTimer = null; flushFormVar(); }, FORM_VAR_DELAY);
                return;
            }
            if (name === FORM_VAR) {
                // Applied at once (short chat or part off): a held older write must not land later.
                formPending = null;
                if (formTimer) { clearTimeout(formTimer); formTimer = null; }
            }
            return set.call(this, name, value, priority);
        };
        try {
            Object.defineProperty(style, 'setProperty', { configurable: true, writable: true, value: wrapped });
            if (style.setProperty !== wrapped) return false;
        } catch { return false; }
        formStyle = style;
        formSet = set;
        return true;
    };

    const clearPin = () => {
        if (pinRaf) { cancelAnimationFrame(pinRaf); pinRaf = 0; }
        for (const t of pinTimers) clearTimeout(t);
        pinTimers = [];
        pinOn = false;
    };

    // 12.3 leaves far messages unlaid-out, so their height is an estimate until
    // they are shown. When SillyTavern scrolls to the end of the chat (opening,
    // a new message, streaming), the messages at the end get their real height
    // a frame later; without this the view stays the estimated amount short of
    // the end. Follow the end for a short moment; scrolling up stops it.
    const pinEnd = () => {
        if (!on || loading || !chatEl) return;
        const el = chatEl;
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        if (scrollTopOf(el) < max - 1) SCROLL_TOP.set.call(el, max);
        pinBase = scrollTopOf(el);
    };

    const schedulePin = () => {
        if (!on || loading || !chatEl) return;
        if (pinRaf) { cancelAnimationFrame(pinRaf); pinRaf = 0; }
        for (const t of pinTimers) clearTimeout(t);
        pinTimers = [];
        pinOn = true;
        pinBase = scrollTopOf(chatEl);
        let frames = 2;
        const frame = () => {
            pinRaf = 0;
            if (!pinOn || !on || loading || !chatEl) return;
            pinEnd();
            if (--frames > 0) pinRaf = requestAnimationFrame(frame);
        };
        pinRaf = requestAnimationFrame(frame);
        for (const ms of [90, 260, 600]) {
            pinTimers.push(setTimeout(() => {
                if (!pinOn || !on || loading || !chatEl) return;
                pinEnd();
                if (ms === 600) pinOn = false;
            }, ms));
        }
    };

    // SillyTavern's /chat-jump scrolls to the target message's position while
    // messages above it are only estimated, then flashes it. Scrolling there
    // through the estimates can leave the view far off (measured 84,000 px on
    // 1,000 messages). Once the flash shows, take over: step to the message's
    // real position a frame at a time until it sits at the top.
    const stopJumpAlign = () => {
        if (jumpRaf) { cancelAnimationFrame(jumpRaf); jumpRaf = 0; }
        jumpTarget = null;
        jumpTries = 0;
        jumpStable = 0;
    };

    const startJumpAlign = target => {
        if (!on || loading || !chatEl || !target) return;
        stopJumpAlign();
        clearPin();
        const el = chatEl;
        jumpTarget = target;
        jumpTries = 0;
        jumpStable = 0;
        jumpUntil = performance.now() + 2500;
        quietUntil = performance.now() + 1300; // the jump is not an auto-load scroll
        if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
        // Stop SillyTavern's smooth scroll through the estimated heights.
        SCROLL_TOP?.set.call(el, scrollTopOf(el));
        const step = () => {
            jumpRaf = 0;
            if (!on || chatEl !== el || !jumpTarget?.isConnected) { stopJumpAlign(); return; }
            const c = el.getBoundingClientRect(), m = jumpTarget.getBoundingClientRect();
            const top = m.top - c.top;
            const max = Math.max(0, el.scrollHeight - el.clientHeight);
            const st = scrollTopOf(el);
            const bound = (top > 0 && st >= max - 1) || (top < 0 && st <= 1);
            if (bound) { stopJumpAlign(); return; }
            if (Math.abs(top) <= 1.5) {
                // Reaching the spot once is not enough: messages that were
                // skipped near it lay out a frame later and move it again.
                if (++jumpStable >= 8) { stopJumpAlign(); return; }
                jumpRaf = requestAnimationFrame(step);
                return;
            }
            jumpStable = 0;
            if (++jumpTries > 120 || performance.now() > jumpUntil) { stopJumpAlign(); return; }
            const next = Math.max(0, Math.min(max, st + top));
            if (Math.abs(next - st) < 0.5) { stopJumpAlign(); return; }
            SCROLL_TOP?.set.call(el, next);
            jumpRaf = requestAnimationFrame(step);
        };
        jumpRaf = requestAnimationFrame(step);
    };

    // SillyTavern's own controls and extensions set chat.scrollTop. Passing it
    // through lets us notice when they go to the end.
    const onScrollTopSet = el => {
        if (!on || loading) return;
        // Right after messages change, heights at the end can still be estimates.
        // Typing and ordinary scrolling set scrollTop without touching #chat:
        // reading scrollHeight then would lay out the whole chat for nothing.
        if (performance.now() - lastContentAt > PIN_CONTENT_MS) return;
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        if (scrollTopOf(el) >= max - 2) schedulePin();
    };

    // Wheel, touch, a click or a key while /chat-jump is stepping: the user has
    // taken over, so stop moving the view.
    const onUserScroll = () => {
        if (jumpTarget) stopJumpAlign();
    };

    // Keep SillyTavern's show-more button in step when older messages appear or vanish.
    const refresh = () => {
        if (!on) return;
        refreshMany();
        ensureHost();
        if (pending.size) {
            // By the time the observer runs, messages SillyTavern just built are
            // in the page. Ones that left with their message need no highlight.
            for (const el of [...pending.keys()]) {
                if (el.isConnected) {
                    if (io) { try { io.observe(el); } catch { /* not layout yet */ } }
                } else {
                    pending.delete(el);
                    if (io) { try { io.unobserve(el); } catch { /* not observed */ } }
                }
            }
        }
        if (!moreButton() && loading) loading.stop = true;
    };

    // Takes everything enable() put in back out: also the rollback when enable()
    // fails half way.
    const turnOff = () => {
        moreRules(false);
        on = false;
        if (loading) loading.stop = true;
        loading = null;
        if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        clearPin();
        stopJumpAlign();
        restoreFormVar();
        if (mutObs) { mutObs.disconnect(); mutObs = null; }
        if (contentObs) { contentObs.disconnect(); contentObs = null; }
        lastContentAt = 0;
        document.removeEventListener('click', onDocClick, true);
        window.removeEventListener?.('beforeprint', onBeforePrint);
        window.removeEventListener?.('afterprint', onAfterPrint);
        window.removeEventListener?.('wheel', onUserScroll);
        window.removeEventListener?.('touchstart', onUserScroll);
        window.removeEventListener?.('keydown', onUserScroll);
        printSaved = null;
        chatEl?.removeEventListener?.('scroll', onScroll);
        chatEl?.removeEventListener?.('pointerdown', onUserScroll, true);
        if (chatEl) {
            try { delete chatEl.scrollTop; } catch { /* already a plain property */ }
            try { delete chatEl.scrollTo; } catch { /* already a plain property */ }
        }
        chatEl = null;
        if (host) { host.remove(); host = null; ui = null; }
        stPromise = null;
        document.body?.classList.remove(MANY_CLASS);
        // Off means off: finish the deferred highlights, a few at a time, and put SillyTavern's function back.
        const jobs = [...pending.keys()];
        pending.clear();
        if (io) { try { io.disconnect(); } catch { /* older engine */ } io = null; }
        const obj = hljsObj, orig = hljsOrig;
        restoreHljs();
        flushLater(jobs, obj, orig);
    };

    kit.parts.smooth = {
        enable() {
            const el = chat();
            if (!el) return 'not possible: this page has no chat';
            if (on) return 'on';
            on = true;
            try {
                readAuto();
                moreRules(true);
                chatEl = el;
                if (SCROLL_TOP) {
                    // Own property shadows the prototype only while the part is on.
                    Object.defineProperty(el, 'scrollTop', {
                        configurable: true,
                        get() { return SCROLL_TOP.get.call(this); },
                        set(v) { SCROLL_TOP.set.call(this, v); onScrollTopSet(this); },
                    });
                }
                if (SCROLL_TO) {
                    // /chat-jump scrolls, then flashes the target message in the same task.
                    Object.defineProperty(el, 'scrollTo', {
                        configurable: true,
                        value: function (...args) {
                            const r = SCROLL_TO.apply(this, args);
                            if (on && this === el) {
                                // /chat-jump flashes its target right after. An earlier jump's
                                // flash can still be on another message: take the new one.
                                const before = new Set(el.querySelectorAll(':scope > .mes.flash'));
                                setTimeout(() => {
                                    if (!on || chatEl !== el) return;
                                    const flashed = [...el.querySelectorAll(':scope > .mes.flash')];
                                    if (!flashed.length) return;
                                    const age = m => {
                                        const a = m.getAnimations?.()[0];
                                        return !a || a.currentTime == null ? -1 : Number(a.currentTime);
                                    };
                                    const target = flashed.find(m => !before.has(m))
                                        || flashed.reduce((best, m) => (age(m) < age(best) ? m : best), flashed[0]);
                                    startJumpAlign(target);
                                }, 0);
                            }
                            return r;
                        },
                    });
                }
                el.addEventListener?.('scroll', onScroll, { passive: true });
                el.addEventListener?.('pointerdown', onUserScroll, true);
                document.addEventListener('click', onDocClick, true);
                window.addEventListener?.('beforeprint', onBeforePrint);
                window.addEventListener?.('afterprint', onAfterPrint);
                window.addEventListener?.('wheel', onUserScroll, { passive: true });
                window.addEventListener?.('touchstart', onUserScroll, { passive: true });
                window.addEventListener?.('keydown', onUserScroll);
                mutObs = new MutationObserver(refresh);
                mutObs.observe(el, { childList: true });
                contentObs = new MutationObserver(() => { lastContentAt = performance.now(); });
                contentObs.observe(el, { childList: true, subtree: true, characterData: true });
                patchFormVar();
                ensureIo();
                if (!patchHljs()) {
                    // The page's scripts may not have loaded highlight.js yet.
                    let tries = 20;
                    const again = () => {
                        retryTimer = null;
                        if (!on || patchHljs() || --tries <= 0) return;
                        if (typeof setTimeout === 'function') retryTimer = setTimeout(again, 100);
                    };
                    if (typeof setTimeout === 'function') retryTimer = setTimeout(again, 100);
                }
                refresh();
                return 'on';
            } catch (e) {
                turnOff();
                throw e;
            }
        },
        disable() {
            turnOff();
        },
    };
})();
