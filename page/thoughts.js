// page/thoughts.js — the thoughts of the AI in an area with a size of its own (Batch 30). Goes into the page with
// page/chatscreen.js (pagekit.js readPart), which turns it on; the look is in page/chatscreen.css.
//
//   height   40% of the window, 320 pixels at most; the lower edge can be dragged, remembered for all of them
//   grip     the lower edge, drawn by ::after of SillyTavern's own block: nothing is added to the messages.
//            Dragged it changes the height, a click shows all and less again
//   follow   while the AI thinks the newest line stays in sight, unless somebody scrolled up
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.thoughts) return;

    const KEY = 'stdesk-chat.thinkHeight', LONG = 'stdesk-think-long', ALL = 'stdesk-think-all';
    const BLOCK = '.mes_reasoning_details', BOX = '.mes_reasoning', GRIP = 26, MIN = 90;
    let on = false, hearing = false, height = 0, sheet = null, sizes = null, drag = null, raf = 0, hand = 0, holding = false;
    let loose = new WeakSet();   // where somebody scrolled up while the AI thinks
    const offs = [];
    const usual = () => Math.min(window.innerHeight * 0.4, 320);
    const boxOf = block => block?.querySelector(`:scope > ${BOX}`);
    const asking = () => document.documentElement.classList.contains('stdesk-guide-ask');

    function setHeight(px) {
        height = px ? Math.round(Math.max(MIN, Math.min(px, window.innerHeight * 0.8))) : 0;
        sheet?.replaceSync(height ? `body.stdesk-plus-layout.stdesk-plus-strip #chat ${BLOCK}:not(.${ALL}) > ${BOX} { max-height: min(${height}px, 80dvh); }` : '');
    }
    // Is there more than fits, or was it made to fit? Then the edge can be used.
    function measure(block) {
        const box = boxOf(block);
        if (!box) return;
        const long = block.open && (block.classList.contains(ALL) || box.scrollHeight > Math.min(usual(), box.clientHeight) + 2);
        if (block.classList.contains(LONG) !== long) block.classList.toggle(LONG, long);
    }
    function onToggle(e) {
        const block = e.target;
        if (!block?.matches?.(`#chat ${BLOCK}`)) return;
        const box = boxOf(block);
        if (!box) return;
        if (block.open) {
            sizes.observe(box);
            measure(block);
            if (block.dataset.state === 'thinking') box.scrollTop = box.scrollHeight;
        } else { sizes.unobserve(box); block.classList.remove(LONG, ALL); }
    }

    // ---- The newest line ----
    function follow() {
        raf = 0;
        const box = document.querySelector(`#chat .last_mes ${BLOCK}[open][data-state="thinking"] > ${BOX}`);
        if (on && box && !loose.has(box)) box.scrollTop = box.scrollHeight;
    }
    const followSoon = () => { if (!raf) raf = requestAnimationFrame(follow); };
    // (only what a hand does counts: the text grows between a scroll of ours and its event)
    const onHand = e => { if (e.target?.closest?.(BOX)) { hand = performance.now(); if (e.type === 'pointerdown') holding = true; } };
    const onLetGo = () => { holding = false; };
    function onScroll(e) {
        const box = e.target;
        if (!box?.matches?.(BOX) || (!holding && performance.now() - hand > 700)) return;
        if (box.scrollHeight - box.scrollTop - box.clientHeight < 24) loose.delete(box); else loose.add(box);
    }
    function hear() {
        let ctx = null;
        try { ctx = window.SillyTavern?.getContext?.(); } catch { /* it still starts */ }
        const src = ctx?.eventSource, T = ctx?.eventTypes || ctx?.event_types;
        if (hearing || !src || !T) return;
        hearing = true;
        const listen = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
        listen(T.STREAM_TOKEN_RECEIVED, followSoon);
        listen(T.GENERATION_STARTED, () => { loose = new WeakSet(); });
    }

    // ---- The lower edge ----
    const gripAt = e => {
        const block = e.target;
        if (e.button !== 0 || asking() || !block?.matches?.(`#chat ${BLOCK}.${LONG}`)) return null;
        return e.clientY >= block.getBoundingClientRect().bottom - GRIP ? block : null;
    };
    function onDown(e) {
        const block = gripAt(e), box = boxOf(block);
        if (!box) return;
        e.preventDefault();
        drag = { block, y: e.clientY, was: box.clientHeight, moved: false };
    }
    function onMove(e) {
        if (!drag) return;
        const by = e.clientY - drag.y;
        if (!drag.moved && Math.abs(by) < 4) return;
        if (!drag.moved) { drag.moved = true; drag.block.classList.remove(ALL); }
        setHeight(drag.was + by);
    }
    function onUp(e) {
        if (!drag) return;
        const { block, moved } = drag;
        drag = null;
        if (moved) { try { localStorage.setItem(KEY, String(height)); } catch { /* until the page is loaded again */ } } else if (e.type === 'pointerup') showAll(block);
        measure(block);
    }
    function showAll(block) {
        const all = block.classList.toggle(ALL), chat = document.querySelector('#chat');
        if (all || !chat) return;
        // (made small again it may be above the screen)
        const over = chat.getBoundingClientRect().top - block.getBoundingClientRect().top;
        if (over > 0) chat.scrollTop -= over + 8;
    }

    kit.thoughts = {
        enable() {
            if (on) { hear(); return; }
            on = true;
            sheet = new CSSStyleSheet();
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            let kept = 0;
            try { kept = Number(localStorage.getItem(KEY)) || 0; } catch { /* storage off */ }
            setHeight(kept);
            sizes = new ResizeObserver(list => { for (const e of list) measure(e.target.parentElement); });
            const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); };
            const quiet = { capture: true, passive: true };
            listen(document, 'toggle', onToggle, true);
            listen(document, 'pointerdown', onDown, true);
            for (const t of ['wheel', 'pointerdown', 'touchmove', 'keydown']) listen(document, t, onHand, quiet);
            listen(document, 'scroll', onScroll, quiet);
            listen(window, 'pointermove', onMove, quiet);
            for (const t of ['pointerup', 'pointercancel']) { listen(window, t, onUp, quiet); listen(window, t, onLetGo, quiet); }
            for (const block of document.querySelectorAll(`#chat ${BLOCK}[open]`)) onToggle({ target: block });
            hear();
        },
        refresh: hear,
        disable() {
            if (!on) return;
            on = false; hearing = false; drag = null; holding = false;
            for (const off of offs.splice(0)) off();
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            sizes?.disconnect(); sizes = null;
            document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); sheet = null;
            for (const e of document.querySelectorAll(`.${LONG}, .${ALL}`)) e.classList.remove(LONG, ALL);
        },
        // (the page "SillyTavern+": as on the first day)
        reset() { try { localStorage.removeItem(KEY); } catch { /* storage off */ } if (on) { setHeight(0); for (const b of document.querySelectorAll(`#chat ${BLOCK}[open]`)) measure(b); } },
    };
})();
