// page/chatscreen.js — the chat itself in SillyTavern+ (Batch 21). Goes into the
// page with page/layout.js (pagekit.js readPart), which turns it on with the strip.
//
//   +        one menu for SillyTavern's two (☰ and the wand). Our groups use the
//            entries of ☰. "More" folds out the rare ones, "Extensions" opens
//            SillyTavern's real wand menu beside it, so everything extensions put
//            there works as before. Both stay as they were left.
//   ⋯        the message's other buttons, with names. A star puts one of them in
//            front. A right-click on a message opens the same menu.
//   days     "Today" where a day starts (an attribute; page/chatscreen.css draws it)
//   writing  "Ilse is writing…" at the end of the chat until the answer comes (an attribute)
//   text box "Message Ilse", a button to connect an AI, a line when the context is
//            nearly full
// All of SillyTavern's buttons stay in the page: they are clicked, never copied.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.chatscreen) return;
    const C = window.__stDesktopChatScreen;
    if (!C) return;

    const HOST_ATTR = 'data-stdesk-part';
    const STAR_KEY = 'stdesk-chat.star';
    const FOLD_KEY = 'stdesk-chat.plus';     // what is folded out in +: 'more', 'extensions'
    const WRITING = 'data-stdesk-writing';
    const REMEMBERS = Tx('The AI remembers from here');
    const PLUS = '#options_button', WAND = '#extensionsMenu';
    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    let on = false, api = {}, host = null, root = null, pop = null, offs = [];
    let connectHost = null, lineHost = null, line = null;
    let open = null;            // { kind: 'plus' } or { kind: 'message', id }
    let starSheet = null, star = '';
    let daysObs = null, daysRaf = 0, daysOf = null, dateCache = new Map();
    let texts = null, bookmarks = null;
    let folds = new Set(), hearing = false;
    let writer = '', busyObs = null;     // what to say once SillyTavern really asks the AI
    let back = null;                     // where the keyboard was before a menu

    const POP_CSS = `
        :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 29998; pointer-events: none; color: var(--SmartThemeBodyColor); font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.35; }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: left; }
        .pop { position: absolute; width: max-content; min-width: 226px; max-width: min(320px, calc(100vw - 16px)); overflow-y: auto; padding: 6px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 12px; background: var(--stdesk-solid, var(--SmartThemeBlurTintColor)); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45); pointer-events: auto; }
        .undo { position: absolute; transform: translate(-50%, -100%); display: flex; align-items: center; gap: 14px; padding: 8px 15px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 10px; background: var(--stdesk-solid, var(--SmartThemeBlurTintColor)); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); pointer-events: auto; }
        .undo button { color: var(--SmartThemeQuoteColor); font-weight: 600; }
        .group { padding: 7px 9px 3px; font-size: 12px; opacity: 0.8; }
        .sep { height: 1px; margin: 5px 8px; background: var(--SmartThemeBorderColor); }
        .line { display: flex; align-items: center; border-radius: 8px; }
        .line:hover, .line:focus-within { background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .item { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 32px; padding: 5px 9px; border-radius: 8px; }
        .item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .item i { width: 18px; text-align: center; font-size: 13px; opacity: 0.75; }
        .item[aria-disabled="true"] { opacity: 0.4; cursor: default; }
        .item.danger { color: color-mix(in srgb, #e5533d 68%, var(--SmartThemeBodyColor)); }
        .item[aria-expanded]::after { content: ''; width: 6px; height: 6px; margin-left: auto; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); opacity: 0.55; }
        .item[data-id="extensions"]::after { transform: rotate(-45deg); }
        .item[data-id="more"][aria-expanded="true"]::after { transform: rotate(-135deg); }
        .star { flex: 0 0 auto; width: 30px; height: 30px; text-align: center; border-radius: 8px; opacity: 0; font-size: 12px; }
        .line:hover .star, .line:focus-within .star, .star.set { opacity: 0.6; }
        .star.set { color: var(--SmartThemeQuoteColor); opacity: 1; }
        .star:hover { opacity: 1; }
    `;
    const CONNECT_CSS = `
        button { display: block; height: 32px; margin: 0 6px; padding: 0 14px; border: 0; border-radius: 10px; font-size: 13.5px; font-weight: 600; cursor: pointer; white-space: nowrap;
            background: var(--SmartThemeQuoteColor); color: oklch(from var(--SmartThemeQuoteColor) clamp(0, (0.62 - l) * 1000, 1) 0 0); }
        button:hover { filter: brightness(1.1); }
    `;
    const LINE_CSS = `
        button { position: absolute; left: 14px; right: 14px; top: -13px; height: 12px; padding: 0; border: 0; background: none; cursor: pointer; pointer-events: auto; }
        button[hidden] { display: none; }
        span { position: absolute; left: 0; right: 0; top: 5px; height: 3px; border-radius: 3px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 16%, transparent); overflow: hidden; }
        span::before { content: ''; position: absolute; inset: 0; width: var(--full, 0%); background: #e1a824; }
        .high span::before { background: #e15241; }
    `;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function listen(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        offs.push(() => target.removeEventListener(type, fn, opts));
    }
    // (its own rule counts, not that the menu around it is closed)
    const shown = e => getComputedStyle(e).display !== 'none' && !e.classList.contains('displayNone');
    const iconOf = e => { const i = e.matches('[class*="fa-"]') ? e : e.querySelector('[class*="fa-"]'); return [...(i?.classList || [])].filter(c => /^fa-/.test(c) && !/^fa-(lg|fw|xl|sm|2x)$/.test(c)).join(' '); };
    const nameOf = e => { const t = e.textContent.trim(); return ((/\p{L}/u.test(t) && t) || e.getAttribute('title') || e.dataset.tooltip || e.getAttribute('aria-label') || t).trim().split('\n')[0].replace(/\s+/g, ' '); };

    // ---- the pop-up ----
    function close() {
        if (!open) return false;
        open.anchor?.setAttribute('aria-expanded', 'false');
        open = null;
        const to = back, had = !!root?.activeElement;
        back = null;
        if (pop) { pop.hidden = true; pop.replaceChildren(); }
        $(WAND)?.removeAttribute('data-stdesk-plus');
        $(PLUS)?.removeAttribute('data-stdesk-open');
        if (had && to?.isConnected) to.focus({ preventScroll: true });
        return true;
    }
    // rows: { label, icon, run, danger?, off?, star?, fold? } ; groups: [{ name, rows }]
    function fill(groups, guide) {
        const frag = document.createDocumentFragment();
        groups.forEach((g, n) => {
            if (g.name) frag.append(el('div', 'group', g.name));
            else if (n) frag.append(el('div', 'sep'));
            for (const r of g.rows) {
                const ln = el('div', 'line'), b = el('button', 'item' + (r.danger ? ' danger' : ''));
                b.type = 'button';
                b.dataset.id = r.id || '';
                b.setAttribute('role', 'menuitem');
                b.setAttribute('data-guide', r.fold ? 'chat-plus-fold' : guide);
                b.title = r.label.length > 34 ? r.label : '';
                if (r.fold) b.setAttribute('aria-expanded', String(folds.has(r.id)));
                const i = el('i', r.icon || 'fa-solid fa-puzzle-piece');
                i.setAttribute('aria-hidden', 'true');
                b.append(i, el('span', '', r.label));
                if (r.key) b.append(el('span', 'key', r.key));
                if (r.off) b.setAttribute('aria-disabled', 'true');
                b.addEventListener('click', () => { if (r.off) return; if (!r.fold) close(); r.run(); });
                ln.append(b);
                if (r.star) {
                    const s = el('button', 'star' + (r.star === star ? ' set' : ''));
                    s.type = 'button';
                    s.title = r.star === star ? Tx('Only in this menu') : Tx('Show on every message');
                    s.setAttribute('aria-label', s.title);
                    s.setAttribute('aria-pressed', String(r.star === star));
                    s.setAttribute('data-guide', 'chat-star');
                    s.append(el('i', 'fa-solid fa-star'));
                    s.addEventListener('click', () => { setStar(r.star === star ? '' : r.star); close(); });
                    ln.append(s);
                }
                frag.append(ln);
            }
        });
        pop.replaceChildren(frag);
    }
    const focusFirst = () => pop.querySelector('.item:not([aria-disabled="true"])')?.focus();
    function onKeys(e) {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const all = [...pop.querySelectorAll('.item')], at = all.indexOf(root.activeElement);
        e.preventDefault();
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
        all[next]?.focus();
    }

    // ---- + ----
    function plusRows() {
        const rows = [], attach = $('#attachFile'), offline = !!$('#send_form.no-connection');
        if (attach && shown(attach)) rows.push({ id: 'attachFile', label: nameOf(attach), icon: iconOf(attach), run: () => attach.click() });
        for (const a of document.querySelectorAll('#options .options-content > a, #options .options-content > .list-group-item')) {
            if (shown(a)) rows.push({ id: a.id, label: nameOf(a), icon: iconOf(a), run: () => a.click() });
        }
        const groups = C.groupOptions(rows, { header: !!kit.chatbar?.state?.().on }), at = groups.findIndex(g => g.fold), more = at < 0 ? null : groups.splice(at, 1)[0];
        const foldRow = (id, label, icon) => ({ id, label, icon, fold: true, run: () => fold(id) });
        const last = [];
        if (api.focus) { const now = api.focus(); last.push({ id: 'focus', label: now ? Tx('Leave Focus') : Tx('Focus'), icon: `fa-solid ${now ? 'fa-compress' : 'fa-expand'}`, key: 'Alt+Z', run: () => api.focus(!now) }); }
        if (wandHas()) last.push(foldRow('extensions', Tx('Extensions'), 'fa-solid fa-puzzle-piece'));
        if (more) last.push(foldRow('more', Tx('More'), 'fa-solid fa-ellipsis'), ...(folds.has('more') ? more.rows : []));
        if (last.length) groups.push({ name: '', rows: last });
        if (offline) for (const g of groups) if (g.name === Tx('Write')) for (const r of g.rows) r.off = true;
        return groups;
    }
    const wandHas = () => [...document.querySelectorAll(`${WAND} .list-group-item, ${WAND} .interactable`)].some(e => e.id !== 'attachFile' && shown(e));
    function fold(id) {
        if (open?.kind !== 'plus') return;
        if (!folds.delete(id)) folds.add(id);
        try { localStorage.setItem(FOLD_KEY, [...folds].join(' ')); } catch { /* storage off */ }
        showPlus();
        pop.querySelector(`.item[data-id="${id}"]`)?.focus();
    }
    function showPlus() {
        $(WAND)?.removeAttribute('data-stdesk-plus');
        fill(plusRows(), 'chat-plus-item');
        placePlus();
    }
    function placePlus() {
        const b = $(PLUS)?.getBoundingClientRect(), form = $('#send_form')?.getBoundingClientRect();
        if (!b || !form) return;
        // (from the top: below 1000 px SillyTavern's page is a frame without height, "bottom" is nowhere)
        const end = Math.min(innerHeight, form.top) - 8, room = end - 8;
        const wand = $(WAND), more = wand && folds.has('extensions') && wandHas();
        pop.style.maxHeight = `${room}px`;
        const wide = pop.offsetWidth, left = Math.max(8, Math.min(form.left, innerWidth - wide - 8));
        const beside = left + wide + 6 + 226 + 8 <= innerWidth;
        if (more && !beside) pop.style.maxHeight = `${room / 2}px`;
        const top = end - pop.offsetHeight;
        Object.assign(pop.style, { left: `${left}px`, top: `${top}px` });
        if (!more) return;
        const wandEnd = beside ? end : top - 6;
        wand.style.setProperty('--stdesk-x', `${beside ? left + wide + 6 : left}px`);
        wand.style.setProperty('--stdesk-h', `${wandEnd - 8}px`);
        wand.setAttribute('data-stdesk-plus', '');
        wand.style.setProperty('--stdesk-y', `${wandEnd - wand.offsetHeight}px`);
    }
    async function openPlus(byKey) {
        if (!on) return false;
        if (open?.kind === 'plus') { close(); return false; }
        if (kit.opening?.('chat-menu') === false) return false;
        close();
        // "Back to parent chat" and the like: SillyTavern decides when its menu opens.
        try { (bookmarks ||= await import('/scripts/bookmarks.js')).showBookmarksButtons?.(); } catch { /* as they are */ }
        if (!on) return false;
        open = { kind: 'plus' };
        pop.setAttribute('aria-label', Tx('Write, add, chat'));
        pop.hidden = false;
        $(PLUS)?.setAttribute('data-stdesk-open', '');
        showPlus();
        if (byKey) { back = document.activeElement; focusFirst(); }
        return true;
    }

    // ---- a message ----
    function messageRows(mes) {
        const id = Number(mes.getAttribute('mesid')), ctx = getCtx(), rows = [], message = ctx?.chat?.[id];
        for (const b of mes.querySelectorAll('.extraMesButtons > *')) {
            if (!shown(b) || b.classList.contains('mes_copy')) continue;
            const sig = C.signatureOf({ className: b.className, actionId: b.dataset.actionId });
            rows.push({ id: sig, label: nameOf(b), icon: iconOf(b), star: sig, run: () => b.click() });
        }
        const again = $('#option_regenerate'), busy = document.body.dataset.generating === 'true';
        const first = mes.classList.contains('last_mes') && message && !message.is_user && again && shown(again) && !$('#send_form.no-connection') && !busy
            ? [{ id: 'again', label: nameOf(again), icon: iconOf(again), run: () => again.click() }] : [];
        // (SillyTavern's own bin in the message editor asks. Of several swipes one can go alone, as there.)
        const drop = swipe => () => { deleteWithUndo(message, swipe).catch(() => {}); };
        const last = message && !busy && typeof ctx.deleteMessage === 'function' ? [
            ...(!message.is_user && message.swipes?.length > 1 && id === ctx.chat.length - 1 ? [{ id: 'delete-swipe', label: Tx('Delete this swipe'), icon: 'fa-solid fa-delete-left', danger: true, run: drop(message.swipe_id ?? 0) }] : []),
            { id: 'delete', label: Tx('Delete'), icon: 'fa-solid fa-trash-can', danger: true, run: drop(undefined) },
        ] : [];
        return [{ name: '', rows: [...first, ...rows] }, { name: '', rows: last }].filter(g => g.rows.length);
    }
    // Deleted at once, with Undo beside the text box instead of a question.
    let undoBox = null, undoTimer = 0, undoing = false;
    function noUndo() { clearTimeout(undoTimer); undoBox?.remove(); undoBox = null; }
    function sayUndo(text, run, label = Tx('Undo')) {
        noUndo();
        const box = $('#form_sheld')?.getBoundingClientRect();
        undoBox = el('div', 'undo');
        undoBox.setAttribute('role', 'status');
        undoBox.append(el('span', '', text));
        if (run) { const b = el('button', '', label); b.type = 'button'; b.setAttribute('data-guide', 'chat-undo'); b.addEventListener('click', () => { noUndo(); run(); }); undoBox.append(b); }
        Object.assign(undoBox.style, { left: `${box ? box.left + box.width / 2 : innerWidth / 2}px`, top: `${(box ? box.top : innerHeight - 60) - 8}px` });
        root.append(undoBox);
        undoTimer = setTimeout(noUndo, run ? 10000 : 5000);
    }
    async function deleteWithUndo(message, swipe) {
        const c = getCtx(), id = c?.chat?.indexOf(message) ?? -1, chatId = c?.getCurrentChatId?.();
        if (id < 0) return;
        const was = [...c.chat], copy = JSON.parse(JSON.stringify(message)), all = await import('/scripts/itemized-prompts.js').catch(() => null);
        const asSent = (Array.isArray(all?.itemizedPrompts) ? all.itemizedPrompts : []).map(p => ({ p, id: p.mesId }));
        await c.deleteMessage(id, swipe, false);
        const state = m => JSON.stringify([m?.mes, m?.swipes, m?.swipe_id]), left = state(message);
        const gone = was.filter(m => !c.chat.includes(m)), at = was.indexOf(gone[0]); // (with a message go the tool calls that belong to it)
        if (!on || (swipe === undefined && !gone.length)) return;
        const words = swipe === undefined ? Tx('Message deleted.') : Tx('Swipe deleted.'), putBack = async () => {
            const now = getCtx(), no = () => { if (on) sayUndo(Tx("This chat has changed since: it can't be put back.")); };
            if (undoing || now?.getCurrentChatId?.() !== chatId || document.body.dataset.generating === 'true') { no(); return; }
            // (putting it back draws the chat anew: a message being edited would lose its text)
            if (document.querySelector('#curEditTextarea')) { sayUndo(Tx('Finish editing the message first.'), putBack); return; }
            const place = swipe === undefined ? C.undoPlace(now.chat, was[at - 1] || null, was[at + gone.length] || null) : now.chat.indexOf(message);
            if (place < 0 || (swipe !== undefined && state(message) !== left)) { no(); return; }
            undoing = true;
            try {
                now.chat.splice(place, swipe === undefined ? 0 : 1, ...(swipe === undefined ? gone : [copy]));
                // (what SillyTavern sent for each message is kept by its number)
                const list = all?.itemizedPrompts;
                if (swipe === undefined && Array.isArray(list)) {
                    for (const p of list) if (p.mesId >= place) p.mesId += gone.length;
                    list.push(...asSent.filter(x => x.id >= at && x.id < at + gone.length).map(x => Object.assign(x.p, { mesId: x.id - at + place })));
                }
                await now.saveChat();
                await now.reloadCurrentChat();
            } finally { undoing = false; }
        };
        sayUndo(words, putBack);
    }
    function openMessage(mes, x, y, byKey) {
        if (!on || !mes) return false;
        const id = mes.getAttribute('mesid');
        if (open?.kind === 'message' && open.id === id && !open.free && x == null) { close(); return false; }
        if (kit.opening?.('chat-menu') === false) return false;
        close();
        const groups = messageRows(mes);
        if (!groups.length) return false;
        open = { kind: 'message', id, free: x != null };
        fill(groups, 'chat-message-item');
        pop.setAttribute('aria-label', Tx('Message'));
        pop.hidden = false;
        let left = x, top = y, above = y;
        if (x == null) { const r = mes.querySelector('.extraMesButtonsHint')?.getBoundingClientRect() || mes.getBoundingClientRect(); left = r.left; top = r.bottom + 6; above = r.top - 6; }
        pop.style.maxHeight = `${innerHeight - 16}px`;
        const h = pop.offsetHeight;
        if (top + h > innerHeight - 8) top = above - h >= 8 ? above - h : Math.max(8, innerHeight - 8 - h);
        Object.assign(pop.style, { left: `${Math.max(8, Math.min(left, innerWidth - pop.offsetWidth - 8))}px`, top: `${top}px` });
        if (byKey) { back = document.activeElement; focusFirst(); }
        return true;
    }

    // ---- the same menu for others (page/people.js) ----
    // A second click on what opened it closes it.
    function popup({ groups, label, guide, anchor, byKey }) {
        if (!on || !groups.length) return false;
        if (open?.kind === 'other' && open.anchor === anchor) { close(); return false; }
        if (kit.opening?.('chat-menu') === false) return false;
        close();
        open = { kind: 'other', anchor };
        fill(groups, guide);
        pop.setAttribute('aria-label', label);
        pop.hidden = false;
        anchor.setAttribute('aria-expanded', 'true');
        const r = anchor.getBoundingClientRect();
        pop.style.maxHeight = `${innerHeight - r.bottom - 14}px`;
        Object.assign(pop.style, { left: `${Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8))}px`, top: `${r.bottom + 6}px` });
        if (byKey) { back = anchor; focusFirst(); }
        return true;
    }

    // ---- the star: one button in front, on every message ----
    function applyStar() {
        if (!starSheet) { try { starSheet = new CSSStyleSheet(); } catch { return; } }
        // (and the words at the line SillyTavern draws where the AI's memory starts)
        starSheet.replaceSync(!on ? '' : `body.stdesk-plus-layout.stdesk-plus-strip #chat .mes.lastInContext:not([mesid="0"])::after { content: ${JSON.stringify(REMEMBERS)}; }` + (!star ? '' : `body.stdesk-plus-layout.stdesk-plus-strip #chat .mes .extraMesButtons > ${star} { position: static !important; visibility: visible !important; width: auto !important; height: auto !important; overflow: visible !important; pointer-events: auto !important; order: 3; }`));
        const list = document.adoptedStyleSheets || [];
        if (on && !list.includes(starSheet)) document.adoptedStyleSheets = [...list, starSheet];
        if (!on) document.adoptedStyleSheets = list.filter(s => s !== starSheet);
    }
    function setStar(sig) {
        star = sig || '';
        try { if (star) localStorage.setItem(STAR_KEY, star); else localStorage.removeItem(STAR_KEY); } catch { /* storage off */ }
        applyStar();
    }

    // ---- days ----
    function dateOf(m, ctx) {
        const v = m?.send_date;
        if (v == null || v === '') return null;
        if (dateCache.has(v)) return dateCache.get(v);
        let d = null;
        try { const t = ctx.timestampToMoment?.(v); d = t?.isValid?.() ? t.toDate() : null; } catch { d = null; }
        if (dateCache.size > 20000) dateCache = new Map();
        dateCache.set(v, d);
        return d;
    }
    function markDays() {
        daysRaf = 0;
        const ctx = getCtx(), chat = $('#chat');
        if (!on || !ctx || !chat) return;
        const list = [...chat.children].filter(e => e.classList.contains('mes'));
        let locale; try { locale = ctx.getCurrentLocale?.(); } catch { /* the PC's */ }
        const marks = C.dayMarks(list.map(e => dateOf(ctx.chat?.[Number(e.getAttribute('mesid'))], ctx)), new Date(), Tx.locale || locale || navigator.language);
        list.forEach((e, i) => {
            const now = e.getAttribute('data-stdesk-day') || '';
            if (now === marks[i]) return;
            if (marks[i]) e.setAttribute('data-stdesk-day', marks[i]); else e.removeAttribute('data-stdesk-day');
        });
    }
    const daysSoon = () => { if (on && !daysRaf) daysRaf = requestAnimationFrame(markDays); };
    function watchDays() {
        const chat = $('#chat');
        if (chat === daysOf) return;
        daysObs?.disconnect();
        daysOf = chat;
        if (!chat) return;
        daysObs = new MutationObserver(list => {
            daysSoon();
            // (the answer has its message now: that says who is writing)
            if (list.some(r => [...r.addedNodes].some(n => n.classList?.contains('mes') && n.getAttribute('is_user') !== 'true'))) noWriting();
        });
        daysObs.observe(chat, { childList: true });
        daysSoon();
    }

    // ---- who is writing ----
    function setWriting(text) {
        const chat = $('#chat');
        if (!chat || (chat.getAttribute(WRITING) || '') === text) return;
        if (!text) { chat.removeAttribute(WRITING); return; }
        const near = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120;
        chat.setAttribute(WRITING, text);
        if (near) chat.scrollTop = chat.scrollHeight;
    }
    // GENERATION_STARTED also comes for slash commands and without an AI, and then nothing
    // ends it. data-generating on <body> is SillyTavern's own word that somebody writes.
    const writes = () => document.body.dataset.generating === 'true';
    const noWriting = () => { writer = ''; setWriting(''); };
    function watchWriting() {
        const ctx = getCtx(), src = ctx?.eventSource, T = ctx?.eventTypes || ctx?.event_types;
        if (hearing || !src || !T) return;
        hearing = true;
        const hear = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
        // (in a group name2 is whose turn it is)
        hear(T.GENERATION_STARTED, (type, opts, dry) => { if (dry) return; const c = getCtx() || {}; writer = C.writingText(type, c.groupId ? String(c.name2 || '') : partner(c)); setWriting(writes() ? writer : ''); });
        busyObs = new MutationObserver(() => { if (writes()) setWriting(writer); else noWriting(); });
        busyObs.observe(document.body, { attributes: true, attributeFilter: ['data-generating'] });
        for (const t of [T.STREAM_TOKEN_RECEIVED, T.MESSAGE_RECEIVED, T.GENERATION_ENDED, T.GENERATION_STOPPED, T.CHAT_CHANGED]) hear(t, noWriting);
    }

    // ---- the text box ----
    function partner(ctx) {
        if (ctx.groupId) return String(ctx.groups?.find(g => g.id === ctx.groupId)?.name || '');
        return ctx.characterId != null ? String(ctx.name2 || '') : '';
    }
    function nameTextBox(ctx) {
        const t = $('#send_textarea');
        if (!t) return;
        // (SillyTavern translates its page after our first look: what isn't from us is its own word)
        texts ||= { on: null, off: null, ours: {} };
        for (const [k, name] of [['on', 'connected_text'], ['off', 'no_connection_text']]) { const v = t.getAttribute(name); if (v !== texts.ours[name]) texts[k] = v; }
        const who = partner(ctx), text = who ? Tx('Message {who}', { who }) : '';
        const set = (k, v) => { if (v != null && t.getAttribute(k) !== v) t.setAttribute(k, v); };
        const old = [texts.on, texts.off, t.getAttribute('connected_text'), t.getAttribute('no_connection_text')];
        for (const name of ['connected_text', 'no_connection_text']) { set(name, text || texts.on); texts.ours[name] = t.getAttribute(name); }
        // (another extension's own words stay)
        if (old.includes(t.getAttribute('placeholder'))) set('placeholder', text || texts.on);
    }
    function textBoxBack() {
        const t = $('#send_textarea');
        if (t && texts) {
            const ours = [t.getAttribute('connected_text'), t.getAttribute('no_connection_text')];
            if (texts.on != null) t.setAttribute('connected_text', texts.on);
            if (texts.off != null) t.setAttribute('no_connection_text', texts.off);
            if (ours.includes(t.getAttribute('placeholder'))) t.setAttribute('placeholder', ($('#send_form.no-connection') ? texts.off : texts.on) || '');
        }
        texts = null;
    }
    function formHost(id, css, parent) {
        const h = document.createElement('div');
        h.setAttribute(HOST_ATTR, id);
        const r = kit.shadow ? kit.shadow(h) : h.attachShadow({ mode: 'open' });
        r.append(Object.assign(el('style'), { textContent: css }));
        parent.append(h);
        return h;
    }
    function buildForm() {
        const row = $('#nonQRFormItems'), form = $('#send_form');
        if (!row || !form || connectHost?.isConnected) return;
        connectHost?.remove(); lineHost?.remove();
        connectHost = formHost('chat-connect', CONNECT_CSS, row);
        const b = el('button', '', Tx('Connect an AI'));
        b.type = 'button';
        b.setAttribute('data-guide', 'chat-connect');
        b.addEventListener('click', () => api.openPanel?.('connection'));
        connectHost.shadowRoot.append(b);
        connectHost.addEventListener('mousedown', e => e.stopPropagation());
        lineHost = formHost('chat-context', LINE_CSS, form);
        line = el('button');
        line.type = 'button';
        line.hidden = true;
        line.setAttribute('data-guide', 'layout-chip-context');
        line.append(el('span'));
        line.addEventListener('click', () => api.openInspector?.());
        lineHost.shadowRoot.append(line);
    }
    function setContext({ pct = 0, used = 0, maxCtx = 0 } = {}) {
        if (!line) return;
        const level = C.contextLevel(pct);
        line.hidden = !level;
        if (!level) return;
        line.className = level;
        line.style.setProperty('--full', `${pct}%`);
        line.title = Tx('Context {pct}% full: {used} of {max} tokens', { pct, used: used.toLocaleString(Tx.locale), max: maxCtx.toLocaleString(Tx.locale) });
        line.setAttribute('aria-label', line.title);
    }

    // ---- on and off ----
    function refresh() {
        if (!on) return;
        const ctx = getCtx();
        if (!ctx) return;
        buildForm();
        kit.thoughts?.refresh(); kit.picture?.refresh(); kit.backdrop?.refresh();
        watchWriting();      // (here: SillyTavern's events come after the page part)
        watchDays();
        daysSoon();
        nameTextBox(ctx);
    }
    function onPlusClick(e) {
        const b = e.target?.closest?.(PLUS);
        if (!b || !on || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        openPlus(e.detail === 0);
    }
    function onChatClick(e) {
        if (!on || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const hint = e.target?.closest?.('#chat .extraMesButtonsHint');
        if (hint) { e.preventDefault(); e.stopImmediatePropagation(); openMessage(hint.closest('.mes'), null, null, e.detail === 0); return; }
        // An entry of the wand menu was used. (Those two open something of their own beside it.)
        if (open?.kind === 'plus' && e.target?.closest?.(`${WAND}, [data-popper-placement]`) && !e.target.closest('#sd_gen, #roll_dice')) setTimeout(close, 0);
    }
    function onContext(e) {
        if (!on || e.defaultPrevented || e.shiftKey || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const t = e.target?.closest ? e.target : e.target?.parentElement, mes = t?.closest?.('#chat .mes');
        // Links, pictures, text boxes and marked text keep the normal menu.
        if (!mes || t.closest('a[href], img, video, audio, input, textarea, select, [contenteditable="true"], iframe') || String(getSelection?.() || '').trim()) return;
        if (openMessage(mes, e.clientX, e.clientY)) e.preventDefault();
    }
    function onDown(e) {
        if (!open) return;
        const path = e.composedPath?.() || [];
        if (path.includes(host) || (open.anchor && path.includes(open.anchor)) || path.includes($(WAND)) || path.includes($(PLUS)) || path.some(n => n.classList?.contains('extraMesButtonsHint'))) return;
        // (what an entry of the wand menu opened beside it)
        if (open.kind === 'plus' && e.target?.closest?.('[data-popper-placement]')) return;
        close();
    }

    kit.chatscreen = {
        // one line with "Undo" above the text box, or another word (page/people.js: a deleted chat)
        sayUndo: (text, run, label) => { if (on) sayUndo(text, run, label); },
        noUndo: () => noUndo(),
        enable(given) {
            api = given || {};
            if (on) { refresh(); return; }
            on = true;
            try { star = localStorage.getItem(STAR_KEY) || ''; folds = new Set((localStorage.getItem(FOLD_KEY) || '').split(' ').filter(Boolean)); } catch { star = ''; }
            host = document.createElement('div');
            host.setAttribute(HOST_ATTR, 'chatscreen');
            root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
            const link = href => Object.assign(el('link'), { rel: 'stylesheet', href });
            pop = el('div', 'pop');
            pop.hidden = true;
            pop.setAttribute('role', 'menu');
            pop.setAttribute('data-stdesk-no-wheel', '1');
            pop.addEventListener('keydown', onKeys);
            root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), Object.assign(el('style'), { textContent: POP_CSS }), pop);
            for (const t of ['mousedown', 'touchstart']) host.addEventListener(t, e => e.stopPropagation());
            document.body.append(host);
            listen(window, 'click', onPlusClick, true);
            listen(document, 'click', onChatClick, true);
            listen(document, 'contextmenu', onContext);
            listen(document, 'mousedown', onDown, true);
            listen(window, 'resize', close);
            kit.esc?.register('chat-menu', 41, close);
            kit.thoughts?.enable(); kit.chatwheel?.enable(); kit.chatwidth?.enable(); kit.shown?.enable(); kit.picture?.enable(); kit.backdrop?.enable();
            applyStar();
            refresh();
        },
        disable() {
            if (!on) return;
            close();
            noUndo();
            on = false;
            kit.esc?.unregister('chat-menu');
            kit.thoughts?.disable(); kit.chatwheel?.disable(); kit.chatwidth?.disable(); kit.shown?.disable(); kit.picture?.disable(); kit.backdrop?.disable();
            for (const off of offs.splice(0)) off();
            hearing = false;
            applyStar();
            daysObs?.disconnect(); daysObs = null; daysOf = null;
            if (daysRaf) { cancelAnimationFrame(daysRaf); daysRaf = 0; }
            for (const e of document.querySelectorAll('[data-stdesk-day]')) e.removeAttribute('data-stdesk-day');
            busyObs?.disconnect(); busyObs = null;
            noWriting();
            textBoxBack();
            for (const h of [host, connectHost, lineHost]) h?.remove();
            host = root = pop = connectHost = lineHost = line = null;
        },
        refresh, setContext, close, openPlus, popup,
        openMessage: id => openMessage($(`#chat .mes[mesid="${Number(id)}"]`)),
        state: () => ({ on, open, star }),
    };
})();
