// page/picture.js — a picture large beside the chat (Batch 38). Goes into the page with page/chatscreen.js (pagekit.js
// readPart), which turns it on. SillyTavern puts its own large picture in the empty margin beside the chat; in this layout
// the chat fills the page, and the picture would lie behind it.
//
//   click    on somebody's picture in the chat, or on a picture in the text of a message. The same click closes it.
//            Pictures of SillyTavern's own kind (.mes_img) keep its large window, and get a button "Beside the chat"
//   frame    drag it, its corner changes the size (both remembered); the wheel zooms, then dragging moves the picture in it
//   keep     it stays with every chat and shows whoever one writes with; without it the next chat closes it
//   arrows   the other pictures of the messages on the page
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.picture) return;
    const C = window.__stDesktopChatScreen;
    if (!C?.placePicture) return;

    const KEY = 'stdesk-chat.picture', BUTTON = 'stdesk-beside', TEMPLATE = '#message_image_template .mes_img_controls', LEAST = 80;
    const $ = s => document.querySelector(s), J = JSON.stringify;
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const asking = () => document.documentElement.classList.contains('stdesk-guide-ask');
    let on = false, hearing = false, offs = [], ui = null, room = null, prefs = {};
    let now = null;              // { url, kind: 'person' | 'message', from, ratio }
    let view = { s: 1, x: 0, y: 0 }, box = null, drag = null, ticket = 0, roomObs = null, raf = 0;

    const CSS = `
        :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 2000; pointer-events: none; color: #fff; font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13px; }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        .frame { position: absolute; left: 0; top: 0; overflow: hidden; border-radius: 12px; background: var(--stdesk-solid, var(--SmartThemeBlurTintColor, #171717)); box-shadow: 0 10px 34px rgba(0, 0, 0, 0.5), 0 0 0 1px color-mix(in srgb, var(--SmartThemeBodyColor, #ddd) 14%, transparent); pointer-events: auto; cursor: grab; touch-action: none; user-select: none; }
        .frame.moving { cursor: grabbing; }
        .frame:focus-visible { outline: 2px solid var(--SmartThemeQuoteColor, #e18a24); outline-offset: 2px; }
        img { display: block; width: 100%; height: 100%; object-fit: contain; transform-origin: 50% 50%; pointer-events: none; }
        button { position: absolute; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 10px; background: rgba(16, 16, 18, 0.72); color: #fff; font: inherit; font-size: 15px; cursor: pointer; opacity: 0; transition: opacity 0.12s; }
        .frame:is(:hover, :focus-within) button, button.set { opacity: 1; }
        button:hover { background: rgba(16, 16, 18, 0.95); }
        button.set { color: var(--SmartThemeQuoteColor, #e18a24); }
        .close { top: 8px; right: 8px; } .keep { top: 8px; right: 48px; }
        .prev { left: 8px; top: calc(50% - 17px); } .next { right: 8px; top: calc(50% - 17px); }
        .corner { position: absolute; right: 0; bottom: 0; width: 26px; height: 26px; cursor: nwse-resize; touch-action: none; }
        .corner::after { content: ''; position: absolute; right: 6px; bottom: 6px; width: 9px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; border-radius: 0 0 3px 0; opacity: 0; filter: drop-shadow(0 0 2px #000); }
        .frame:is(:hover, :focus-within) .corner::after { opacity: 0.9; }
        .gone { display: grid; place-items: center; height: 100%; padding: 14px; text-align: center; color: var(--SmartThemeBodyColor, #ddd); }
        @media (hover: none) { button { opacity: 1; } .corner::after { opacity: 0.9; } }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const save = () => { try { localStorage.setItem(KEY, J(prefs)); } catch { /* until the page is loaded again */ } };
    function load() { prefs = {}; try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'); if (p && typeof p === 'object') prefs = p; } catch { /* as on the first day */ } }

    // ---- The frame ----
    function build() {
        if (ui?.host.isConnected) return;
        const host = el('div'); host.setAttribute('data-stdesk-part', 'picture');
        const root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), frame = el('div', 'frame'), img = el('img'), gone = el('div', 'gone', Tx('This picture could not be loaded.')), corner = el('div', 'corner');
        const button = (cls, icon, title, run) => { const b = el('button', cls); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.dataset.guide = cls === 'keep' ? 'chat-picture-keep' : 'chat-picture'; const i = el('i', `fa-solid ${icon}`); i.setAttribute('aria-hidden', 'true'); b.append(i); b.addEventListener('click', run); return b; };
        const keep = button('keep', 'fa-thumbtack', Tx('Keep it here'), () => setKeep(!prefs.keep)), shut = button('close', 'fa-xmark', Tx('Close'), close), prev = button('prev', 'fa-chevron-left', Tx('Picture before'), () => step(-1)), next = button('next', 'fa-chevron-right', Tx('Next picture'), () => step(1));
        img.alt = ''; img.draggable = false; gone.hidden = true;
        frame.tabIndex = -1; frame.dataset.guide = 'chat-picture'; frame.setAttribute('role', 'group'); frame.setAttribute('data-stdesk-no-wheel', '1'); frame.hidden = true;
        frame.append(img, gone, prev, next, keep, shut, corner);
        const link = href => Object.assign(el('link'), { rel: 'stylesheet', href });
        root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), el('style', '', CSS), frame);
        document.body.append(host);
        for (const t of ['mousedown', 'touchstart', 'click']) host.addEventListener(t, e => e.stopPropagation()); // (SillyTavern closes a panel at a click beside it)
        frame.addEventListener('pointerdown', onDown); frame.addEventListener('pointermove', onMove);
        for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) frame.addEventListener(t, onUp);
        frame.addEventListener('wheel', onWheel, { passive: false });
        frame.addEventListener('dblclick', e => { if (e.target.closest('button, .corner')) return; view = view.s > 1 ? { s: 1, x: 0, y: 0 } : C.zoomAt(view, 2.5, spot(e), box); look(); });
        frame.addEventListener('keydown', onKey);
        img.addEventListener('error', () => { if (now && img.src) { img.hidden = true; gone.hidden = false; } });
        ui = { host, root, frame, img, gone, keep, prev, next, corner };
        showKeep();
    }
    const spot = e => { const r = ui.frame.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; };
    function look() { ui.img.style.transform = view.s > 1 ? `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.s.toFixed(3)})` : ''; }
    function measure() {
        const s = $('#sheld')?.getBoundingClientRect();
        if (!s?.width) return false;
        const form = $('#form_sheld')?.getBoundingClientRect();
        room = { x: s.left, y: s.top, w: s.width, h: s.height, text: form?.width || s.width };
        return true;
    }
    function put(at) {
        box = at;
        Object.assign(ui.frame.style, { width: `${at.w}px`, height: `${at.h}px`, transform: `translate(${Math.round(room.x + at.x)}px, ${Math.round(room.y + at.y)}px)` });
    }
    function place() {
        if (!now || !ui || !measure()) return;
        put(C.placePicture({ room, text: room.text, ratio: now.ratio, kept: prefs }));
        view = C.zoomAt(view, 1, { x: 0, y: 0 }, box); look();
    }
    const placeSoon = () => { if (now && !drag && !raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };

    // ---- What is shown ----
    async function show(what) {
        build();
        const mine = ++ticket, first = !now, img = new Image();
        now = { ratio: 2 / 3, ...what };
        img.src = now.url;
        // (nothing jumps: the frame comes when the picture's shape is known)
        try { await img.decode(); } catch { /* the frame says so */ }
        if (mine !== ticket || !on) return false;
        const ok = img.naturalWidth > 0;
        if (ok) now.ratio = img.naturalWidth / img.naturalHeight;
        view = { s: 1, x: 0, y: 0 };
        ui.gone.hidden = ok; ui.img.hidden = !ok; ui.img.src = now.url;
        ui.frame.setAttribute('aria-label', now.name || Tx('Picture'));
        ui.frame.hidden = false;
        const more = now.kind === 'message' && pictures().length > 1;
        ui.prev.hidden = ui.next.hidden = !more;
        place(); showKeep();
        if (first) { roomObs ||= new ResizeObserver(placeSoon); const s = $('#sheld'); if (s) roomObs.observe(s); }
        return true;
    }
    function close() {
        ticket++;
        if (!now) return false;
        now = null; drag = null;
        if (prefs.keep) { prefs.keep = false; save(); }
        hide();
        return true;
    }
    function hide() { roomObs?.disconnect(); roomObs = null; if (ui) { ui.frame.hidden = true; ui.img.removeAttribute('src'); } }
    function showKeep() { if (!ui) return; ui.keep.classList.toggle('set', !!prefs.keep); ui.keep.setAttribute('aria-pressed', String(!!prefs.keep)); ui.keep.title = prefs.keep ? Tx('Kept here in every chat') : Tx('Keep it here, in every chat'); ui.keep.setAttribute('aria-label', ui.keep.title); }
    function setKeep(next) { prefs.keep = next; save(); showKeep(); }

    // ---- Whose picture ----
    function ofMessage(mes) {
        const src = mes?.querySelector('.avatar img')?.getAttribute('src');
        return src ? { url: C.fullPicture(src).url, kind: 'person', name: mes.getAttribute('ch_name') || '' } : null;
    }
    // Kept: the character of this chat; in a group whoever spoke last.
    function partner() {
        const c = getCtx();
        if (!c || (!c.groupId && c.characterId == null)) return null;
        if (c.groupId) { const last = [...document.querySelectorAll('#chat .mes[is_user="false"][is_system="false"]')].pop(); return ofMessage(last); }
        const ch = c.characters?.[c.characterId];
        return ch?.avatar && ch.avatar !== 'none' ? { url: C.fullPicture(`/thumbnail?type=avatar&file=${encodeURIComponent(ch.avatar)}`).url, kind: 'person', name: ch.name || '' } : null;
    }
    const plain = url => String(url || '').replace(/[?&]t=[^&]*$/, '');
    function follow({ fresh = false } = {}) {
        if (!on) return;
        if (!prefs.keep) return;
        const p = partner();
        if (!p) { ticket++; now = null; hide(); return; }
        if (!fresh && now && plain(now.url) === plain(p.url)) return;
        show(fresh ? { ...p, url: `${plain(p.url)}?t=${Date.now()}` } : p);
    }
    function chatChanged() { if (prefs.keep) follow(); else close(); }
    // (a picture in the text that does something when clicked keeps that; small ones are signs and smileys)
    const PICTURES = '#chat .mes_img, #chat .mes_text img', BUSY = 'a, button, summary, label, [role="button"], [onclick], .interactable, .custom-interactable';
    const inText = i => !!i?.matches?.('#chat .mes_text img:not(.mes_img)') && !i.closest(BUSY) && i.naturalWidth >= LEAST && i.naturalHeight >= LEAST && getComputedStyle(i).cursor !== 'pointer';
    const pictures = () => [...document.querySelectorAll(PICTURES)].filter(i => (i.matches('.mes_img') ? !i.classList.contains('error') : inText(i)) && i.currentSrc);
    const asPicture = i => ({ url: i.currentSrc || i.src, kind: 'message', from: i, name: i.title || i.alt || Tx('Picture') });
    function step(by) {
        const all = pictures(), at = all.indexOf(now?.from), here = at >= 0 ? at : all.findIndex(i => i.currentSrc === now?.url);
        if (!all.length) return;
        const next = all[(here + by + all.length) % all.length];
        next.scrollIntoView({ block: 'nearest' });
        show(asPicture(next));
    }
    function toggle(what) {
        if (!what?.url) return;
        const same = now && plain(new URL(now.url, location.href).href) === plain(new URL(what.url, location.href).href);
        if (same) close(); else show(what);
    }

    // ---- Hands ----
    function onClick(e) {
        if (!on || asking() || e.button !== 0) return;
        const t = e.target, face = t?.closest?.('#chat .mes .avatar'), beside = !face && t?.closest?.(`.${BUTTON}`);
        // (the visual novel mode has its own place for it)
        if (document.body.classList.contains('waifuMode') && !beside) return;
        const what = face ? ofMessage(face.closest('.mes')) : beside ? (() => { const i = beside.closest('.mes_img_container')?.querySelector('.mes_img'); return i ? asPicture(i) : null; })() : inText(t) ? asPicture(t) : null;
        if (!what) return;
        e.preventDefault(); e.stopImmediatePropagation();
        toggle(what);
    }
    function onDown(e) {
        if (e.button !== 0 || e.target.closest('button')) return;
        const size = !!e.target.closest('.corner');
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, box: { ...box }, view: { ...view }, how: size ? 'size' : view.s > 1 ? 'pan' : 'move', moved: false };
        ui.frame.setPointerCapture(e.pointerId);
    }
    function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        if (!drag.moved) { drag.moved = true; ui.frame.classList.add('moving'); }
        const b = drag.box;
        if (drag.how === 'pan') { view = C.zoomAt({ ...drag.view, x: drag.view.x + dx, y: drag.view.y + dy }, 1, { x: 0, y: 0 }, box); look(); return; }
        if (drag.how === 'move') { put({ ...b, x: Math.min(room.w - b.w, Math.max(0, b.x + dx)), y: Math.min(room.h - b.h, Math.max(0, b.y + dy)) }); return; }
        // (the shape stays: the longer way of the two counts)
        const by = Math.min((room.w - b.x) / b.w, (room.h - b.y) / b.h, Math.max(140 / Math.max(b.w, b.h), 1 + Math.max(dx / b.w, dy / b.h)));
        put({ ...b, w: Math.round(b.w * by), h: Math.round(b.h * by) });
    }
    function onUp(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const { moved, how } = drag; drag = null;
        ui.frame.classList.remove('moving');
        if (!moved || how === 'pan') return;
        Object.assign(prefs, C.keptPlace({ room, box })); save(); place();
    }
    function onWheel(e) {
        e.preventDefault(); e.stopPropagation();
        view = C.zoomAt(view, Math.exp(-Math.sign(e.deltaY) * Math.min(100, Math.abs(e.deltaY)) * 0.0022), spot(e), box); if (view.s < 1.02) view = { s: 1, x: 0, y: 0 }; look();
    }
    function onKey(e) {
        const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.key], by = { '+': 1.25, '=': 1.25, '-': 0.8 }[e.key];
        if (e.ctrlKey || e.altKey || e.metaKey || (!turn && !by)) return;
        if (turn && ui.next.hidden) return;
        e.preventDefault(); e.stopPropagation();
        if (turn) step(turn); else { view = C.zoomAt(view, by, { x: 0, y: 0 }, box); look(); }
    }
    // (Escape first stops the AI or closes the message editor, as always; a kept picture stays)
    const escape = () => (!now || prefs.keep || document.body.dataset.generating === 'true' || $('#curEditTextarea') || kit.dialogOpen?.() ? false : close());

    // ---- The button at SillyTavern's own pictures: in its template, so every new one has it ----
    function buttons(add) {
        for (const e of document.querySelectorAll(`.${BUTTON}`)) if (!add) e.remove();
        const t = $(TEMPLATE); if (!add || !t) return;
        for (const c of [t, ...document.querySelectorAll('#chat .mes_img_controls')]) {
            if (c.querySelector(`.${BUTTON}`) || !c.closest('.mes_img_container')) continue;
            const b = el('div', `right_menu_button fa-lg fa-solid fa-thumbtack ${BUTTON}`); b.title = Tx('Beside the chat');
            c.querySelector('.mes_media_enlarge')?.after(b);
        }
    }
    function hear() {
        const c = getCtx(), src = c?.eventSource, T = c?.eventTypes || c?.event_types;
        if (hearing || !src || !T) return;
        hearing = true;
        const listen = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
        listen(T.CHAT_CHANGED, chatChanged);
        listen(T.CHARACTER_MESSAGE_RENDERED, () => { if (prefs.keep && now?.kind !== 'message' && getCtx()?.groupId) follow(); });
        listen(T.CHARACTER_EDITED, () => { if (now?.kind === 'person' && prefs.keep) follow({ fresh: true }); });
        if (prefs.keep) follow();
    }

    kit.picture = {
        enable() {
            if (on) { hear(); return; }
            on = true; load();
            const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); };
            listen(document, 'click', onClick, true);
            listen(window, 'resize', placeSoon);
            kit.esc?.register('picture', 20, escape);
            buttons(true); hear();
        },
        refresh: hear,
        disable() {
            if (!on) return;
            on = false; hearing = false; ticket++; now = null; drag = null;
            for (const off of offs.splice(0)) off();
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            kit.esc?.unregister('picture'); buttons(false); hide();
            ui?.host.remove(); ui = null;
        },
        // (the page "SillyTavern+": as on the first day)
        reset() { try { localStorage.removeItem(KEY); } catch { /* storage off */ } prefs = {}; if (on) { showKeep(); place(); } },
        close, state: () => ({ on, open: !!now, kind: now?.kind || '', url: now?.url || '', keep: !!prefs.keep, box, zoom: view.s }),
    };
})();
