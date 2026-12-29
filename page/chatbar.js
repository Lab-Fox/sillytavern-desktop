// page/chatbar.js — the header does more (Batch 34): the chats behind the chat's name, the ⋯ menu, and the last chat with Alt+X.
// Goes into the page with page/layout.js, whose small menu shows both lists, after page/people.js, which knows the chats and does what
// is done with them (open, rename, delete with Undo). The rules are in shared/people.js.
//
//   chats   the chats with whoever is open, branches below the chat they came from; then the others by last use
//   more    start of the chat, a message by its number, checkpoints, who one writes as in this chat, the last chat, export, close
(() => {
    const kit = window.__stDesktopPageKit, C = window.__stDesktopPeople;
    if (!kit || kit.chatbar || !C) return;
    const $ = s => document.querySelector(s), getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const OTHERS = 6, FOUND = 12;

    const CSS = `
        .menu:has(> .cb) { width: 420px; max-width: calc(100vw - 16px); max-height: min(76vh, 640px); padding: 8px; border-radius: 14px; }
        .cb { display: flex; flex-direction: column; min-height: 0; font-size: 14px; } .cb [hidden] { display: none; }
        .cb input { width: 100%; height: 36px; flex: 0 0 auto; padding: 0 12px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 5%, transparent); outline: none; box-sizing: border-box; } .cb input:focus { border-color: var(--SmartThemeQuoteColor); } .cb input::placeholder { color: inherit; opacity: 0.82; } .cb input::-webkit-search-cancel-button { display: none; }
        .cb-list { overflow-y: auto; min-height: 0; margin-top: 4px; scrollbar-width: thin; } .cb-group { padding: 9px 10px 4px; font-size: 12.5px; opacity: 0.82; } .cb-none { padding: 12px 10px; opacity: 0.82; } .cb hr { border: 0; border-top: 1px solid var(--SmartThemeBorderColor); margin: 6px 8px; opacity: 0.6; }
        .cb-row { position: relative; display: flex; align-items: center; min-height: 36px; border-radius: 9px; } .cb-row:hover, .cb-row:focus-within { background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); } .cb-row.now { background: color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, transparent); }
        .cb-go { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 5px 10px; border-radius: 9px; text-align: left; } .cb-go:focus-visible { outline-offset: -2px; } .cb-go:disabled { opacity: 0.45; cursor: default; }
        .cb-go > i { flex: 0 0 18px; text-align: center; font-size: 13px; opacity: 0.82; } .cb-go img { flex: 0 0 26px; width: 26px; height: 26px; border-radius: 50%; object-fit: cover; }
        .cb-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cb-name small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; opacity: 0.82; } .now .cb-name { font-weight: 600; } .now .cb-name small { font-weight: 400; }
        .cb-when { flex: 0 0 auto; font-size: 12.5px; opacity: 0.9; white-space: nowrap; } .cb-draft { flex: 0 0 auto; font-size: 12px; color: var(--SmartThemeQuoteColor); } .cb-branch { flex: 0 0 auto; margin-right: -4px; opacity: 0.55; }
        .cb-act { display: none; flex: 0 0 auto; width: 30px; height: 30px; border-radius: 8px; text-align: center; font-size: 12.5px; opacity: 0.82; } .cb-act:last-child { margin-right: 4px; } .cb-row:is(:hover, :focus-within, .now) .cb-act { display: block; } .cb-act:hover, .cb-act:focus-visible { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 14%, transparent); }
        .cb-row > input { margin: 2px 6px; height: 32px; } .cb-back { font-weight: 600; } .cb-hint { padding: 2px 10px 6px; font-size: 12.5px; opacity: 0.82; }
        @media (hover: none) { .cb-act { display: block; } }
    `;

    let on = false, api = {}, box = null, kind = '', page = '', query = '', naming = '', tick = 0, letGo = null;
    const bar = () => kit.people?.bar;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const icon = cls => { const i = el('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
    function button(cls, guide, run, title = '') { const b = el('button', cls); b.type = 'button'; b.setAttribute('data-guide', guide); if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', run); return b; }
    const isOpen = () => !!box?.isConnected, active = () => box?.getRootNode().activeElement, go = run => () => { api.close?.(true); run(); };

    // ---- The chats ----
    const KEY = c => `chat:${c.file}`;
    function chatRow(c, now) {
        const r = el('div', `cb-row${c.file === now ? ' now' : ''}`); r.dataset.key = KEY(c);
        if (naming === c.file) { r.append(nameBox(c)); return r; }
        const b = button('cb-go', 'chat-bar-chat', () => { api.close?.(); if (c.file !== now) bar().open(c.file); }), n = el('span', 'cb-name', c.label), hit = query && c.mes ? said(c.mes) : '';
        if (c.depth) { b.style.paddingLeft = `${10 + c.depth * 16}px`; b.append(el('span', 'cb-branch', '↳')); }
        if (hit) n.append(el('small', '', hit));
        b.title = c.file; if (c.file === now) b.setAttribute('aria-current', 'true');
        b.append(n); if (c.draft) b.append(el('span', 'cb-draft', Tx('Draft')));
        // (a chat without a name has its day and length for one)
        if (c.own) b.append(el('span', 'cb-when', [c.when, c.count > 0 && c.count].filter(Boolean).join(', ')));
        const pen = button('cb-act', 'chat-bar-rename', () => rename(c), Tx('Rename (F2)')), bin = button('cb-act', 'chat-bar-delete', () => remove(c), Tx('Delete (can be undone)'));
        pen.append(icon('fa-solid fa-pencil')); bin.append(icon('fa-solid fa-trash-can')); r.append(b, pen, bin); return r;
    }
    // Where the words stand in the last message
    function said(mes) {
        const t = C.lastWords(mes, { user: getCtx()?.name1, char: getCtx()?.name2 }), w = query.trim().split(/\s+/)[0].toLowerCase(), i = t.toLowerCase().indexOf(w);
        return i < 0 ? '' : `${i > 24 ? '…' : ''}${t.slice(Math.max(0, i - 24), i + 90)}`;
    }
    function drawChats() {
        const list = box.querySelector('.cb-list'), a = active(), had = a && list.contains(a) && !a.matches('input') ? [a.closest('.cb-row')?.dataset.key, a.dataset.guide] : null, { file, person, chats } = bar().now(), rows = [];
        const mine = C.findChats(C.familyOf(chats), query), others = bar().others(query, query ? FOUND : OTHERS);
        if (person && mine.length) rows.push(el('div', 'cb-group', person.kind === 'group' ? Tx('Chats of {name}', { name: person.name }) : Tx('Chats with {name}', { name: person.name })), ...mine.map(c => chatRow(c, file)));
        if (others.length) rows.push(el('div', 'cb-group', query ? Tx('Others') : Tx('Others, last used')), ...others.map(p => {
            const r = el('div', 'cb-row'), b = button('cb-go', 'chat-bar-person', go(() => bar().person(p.key))); r.dataset.key = p.key; b.title = p.name; b.append(el('span', 'cb-name', p.group ? Tx('{name} (group)', { name: p.name }) : p.name), el('span', 'cb-when', p.when)); r.append(b); return r;
        }));
        if (!rows.length) rows.push(el('div', 'cb-none', query ? Tx('Nothing found.') : Tx('No chats yet.')));
        const top = list.scrollTop; list.replaceChildren(...rows); list.scrollTop = top;
        if (had) ([...list.querySelectorAll('.cb-row')].find(r => r.dataset.key === had[0])?.querySelector(`[data-guide="${had[1]}"]`) || list.querySelector('.cb-go'))?.focus({ preventScroll: true });
        api.resized?.();
    }
    async function reload() { const mine = ++tick; try { await bar().load(); } catch { /* what was read last */ } if (mine === tick && isOpen() && kind === 'chats' && !naming) drawChats(); }
    function chats(byKey) {
        const f = el('input'), list = el('div', 'cb-list'), end = button('cb-go', 'chat-bar-all', go(() => kit.people.show('list', { all: true })));
        f.type = 'search'; f.placeholder = Tx('Find a chat'); f.setAttribute('aria-label', Tx('Find a chat')); f.setAttribute('data-guide', 'chat-bar-find'); f.addEventListener('input', () => { query = f.value; list.scrollTop = 0; drawChats(); });
        end.append(icon('fa-solid fa-address-book'), el('span', 'cb-name', Tx('All characters and chats'))); box.append(f, list, el('hr'), end); drawChats(); reload(); f.focus({ preventScroll: true });
    }
    function rename(c) {
        if (bar().writing()) { bar().stop(); return; }
        naming = c.file; drawChats(); const i = box.querySelector('.cb-row > input'); i?.focus(); i?.select();
    }
    function nameBox(c) {
        const i = el('input'), end = keep => { if (naming !== c.file) return; naming = ''; const v = i.value; if (isOpen()) { drawChats(); focusRow(KEY(c)); } if (keep) bar().rename(c.file, v).then(reload); };
        i.type = 'text'; i.value = c.own ? c.label : ''; i.placeholder = c.label; i.setAttribute('aria-label', Tx('Name of the chat')); i.setAttribute('data-guide', 'chat-bar-rename'); i.end = end;
        i.addEventListener('keydown', e => { e.stopPropagation(); if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); end(true); } }); i.addEventListener('blur', () => setTimeout(() => { if (document.hasFocus() && active() !== i) end(true); }, 0)); return i;
    }
    async function remove(c) { const all = [...box.querySelectorAll('.cb-row')], i = all.findIndex(r => r.dataset.key === KEY(c)), next = (all[i + 1] || all[i - 1])?.dataset.key; await bar().remove(c); if (!isOpen()) return; await reload(); focusRow(next); }
    const focusRow = key => { const l = [...(box?.querySelectorAll('.cb-row') || [])]; (l.find(r => r.dataset.key === key) || l[0])?.querySelector('.cb-go')?.focus({ preventScroll: true }); };

    // ---- ⋯ ----
    // rows: { icon, img, text, small, right, run, now, off, guide } or '-'
    function lines(rows, { back = '', hint = '', first } = {}) {
        box.replaceChildren(); const list = el('div', 'cb-list');
        if (back) { const r = el('div', 'cb-row'), b = button('cb-go cb-back', 'chat-bar-item', () => { page = ''; more(true); }); b.append(icon('fa-solid fa-chevron-left'), el('span', 'cb-name', back)); r.append(b); box.append(r); }
        if (hint) box.append(el('div', 'cb-hint', hint));
        for (const x of rows) {
            if (!x) continue; if (x === '-') { if (list.lastChild && list.lastChild.tagName !== 'HR') list.append(el('hr')); continue; }
            const r = el('div', `cb-row${x.now ? ' now' : ''}`), b = button('cb-go', x.guide || 'chat-bar-item', x.stay ? x.run : go(x.run)), n = el('span', 'cb-name', x.text);
            if (x.img) { const p = el('img'); p.alt = ''; p.loading = 'lazy'; p.decoding = 'async'; p.src = x.img; p.addEventListener('error', () => p.replaceWith(icon('fa-solid fa-user'))); b.append(p); } else if (x.icon) b.append(icon(x.icon));
            if (x.small) n.append(el('small', '', x.small)); b.append(n); if (x.right) b.append(el('span', 'cb-when', x.right)); if (x.now) b.setAttribute('aria-current', 'true'); b.disabled = !!x.off; b.title = x.text; r.append(b); list.append(r);
        }
        if (list.lastChild?.tagName === 'HR') list.lastChild.remove();
        box.append(list); api.resized?.(); if (first) (box.querySelector('.cb-list input') || list.querySelector('.now .cb-go') || list.querySelector('.cb-go:not(:disabled)') || box.querySelector('.cb-go'))?.focus({ preventScroll: true });
        return list;
    }
    function more(byKey) {
        const c = getCtx(), n = c?.chat?.length || 0, last = bar().before(), open = bar().now(), there = !!open.key, has = f => open.chats.length < 2 || open.chats.some(x => x.file === f || x.file === bar().nameNow(f)), marks = C.marksIn(c?.chat).filter(m => has(m.file)).length + (c?.chatMetadata?.main_chat && has(c.chatMetadata.main_chat) ? 1 : 0), sub = (name, draw) => ({ stay: true, right: '›', run: () => { page = name; draw(); } });
        lines([
            there && n > 0 && { icon: 'fa-solid fa-angles-up', text: Tx('Start of the chat'), run: () => toMessage(0) },
            there && n > 1 && { ...sub('number', number), icon: 'fa-solid fa-hashtag', text: Tx('Go to message') },
            there && { ...sub('marks', marksPage), icon: 'fa-solid fa-code-branch', text: Tx('Checkpoints and branches'), ...(marks && { right: `${marks} ›` }) },
            there && { ...sub('persona', persona), icon: 'fa-solid fa-user-pen', text: Tx('Write as {name1}', { name1: c.name1 }) },
            '-', last && { icon: 'fa-solid fa-arrow-right-arrow-left', text: Tx('Back to {name}', { name: last.name }), right: 'Alt+X', run: lastChat, guide: 'chat-bar-last' },
            '-', there && { icon: 'fa-solid fa-file-lines', text: Tx('Export as text'), run: () => exportChat('txt') }, there && { icon: 'fa-solid fa-file-export', text: Tx('Export as a file'), small: Tx('With all swipes, to import again'), run: () => exportChat('jsonl') },
            '-', there && { icon: 'fa-solid fa-xmark', text: Tx('Close the chat'), run: () => { if (bar().writing()) bar().stop(); else $('#option_close_chat')?.click(); } },
        ], { first: byKey });
    }
    function number() {
        const n = getCtx()?.chat?.length || 0, list = lines([], { back: Tx('Go to message') }), i = el('input'), hint = el('div', 'cb-hint', Tx('0 to {count}. The start of the chat is 0.', { count: n - 1 }));
        i.type = 'text'; i.inputMode = 'numeric'; i.placeholder = Tx('Number'); i.setAttribute('aria-label', Tx('Number of the message')); i.setAttribute('data-guide', 'chat-bar-item');
        i.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const to = C.messageNumber(i.value, getCtx()?.chat?.length || 0); if (to === null) { hint.textContent = Tx('There is no such message. 0 to {count}.', { count: n - 1 }); return; } api.close?.(); toMessage(to); });
        list.append(i, hint); api.resized?.(); i.focus({ preventScroll: true });
    }
    // Checkpoints and branches made here, and the chat this one came from
    async function marksPage() {
        const draw = first => {
            const c = getCtx(), { chats, person } = bar().now(), there = new Map(chats.map(x => [x.file, x])), now = f => (there.has(f) ? f : bar().nameNow(f)), from = now(String(c?.chatMetadata?.main_chat || '')), name = f => there.get(f)?.label || f, title = f => window.__stDesktopChatScreen?.chatTitle(f, person?.name) || name(f);
            const l = C.marksIn(c?.chat).map(m => ({ ...m, file: now(m.file) })).filter(m => there.has(m.file)).map(m => ({ icon: m.kind === 'branch' ? 'fa-solid fa-code-branch' : 'fa-solid fa-flag', text: title(m.file), small: Tx('At message {count}', { count: m.n }), run: () => bar().open(m.file) }));
            lines([there.has(from) && { icon: 'fa-solid fa-turn-up', text: title(from), small: Tx('This chat came from it'), run: () => bar().open(from) }, ...l, '-', { icon: 'fa-solid fa-plus', text: Tx('New checkpoint at the last message'), run: () => $('#option_new_bookmark')?.click(), off: !c?.chat?.length }], { back: Tx('Checkpoints and branches'), first });
        };
        draw(true); try { await bar().load(); } catch { return; } if (isOpen() && page === 'marks') draw(active() !== null);
    }
    async function persona() {
        const P = await import('/scripts/personas.js').catch(() => null), c = getCtx(); if (!P || !isOpen() || page !== 'persona') return;
        const all = Object.entries(c.powerUserSettings?.personas || {}).sort((a, b) => String(a[1]).localeCompare(String(b[1]))), told = c.powerUserSettings?.persona_descriptions || {}, tied = !!c.chatMetadata?.persona;
        lines([...all.map(([id, name]) => ({ img: `/thumbnail?type=persona&file=${encodeURIComponent(id)}`, text: String(name), small: String(told[id]?.title || ''), now: id === P.user_avatar, run: () => writeAs(id) })), '-', tied && { icon: 'fa-solid fa-rotate-left', text: Tx('The usual one again'), run: () => writeAs('') }], { back: Tx('Write as'), hint: Tx('For this chat. What is written already stays.'), first: true });
    }
    // id: the persona this chat belongs to from now on; '': whoever belongs to the character, or the default one
    async function writeAs(id) {
        const P = await import('/scripts/personas.js'), c = getCtx(), chat = c.getCurrentChatId?.(); if (bar().writing()) { bar().stop(); return; }
        if (id) {
            // (told first, or SillyTavern says that the persona is only there for a while)
            c.chatMetadata.persona = id; if (P.user_avatar !== id) await P.setUserAvatar(id, { toastPersonaNameChange: false });
            if (getCtx().getCurrentChatId?.() === chat && P.user_avatar === id) await P.setPersonaLockState(true, 'chat'); return;
        }
        await P.setPersonaLockState(false, 'chat'); const to = P.getConnectedPersonas()[0] || c.powerUserSettings.default_persona; if (to && to !== P.user_avatar) await P.setUserAvatar(to, { toastPersonaNameChange: false });
    }
    async function exportChat(format) {
        const c = getCtx(), file = c?.getCurrentChatId?.(); if (!file) return; if (bar().writing()) { bar().stop(); return; }
        try {
            await c.saveChat?.(); const name = `${file}.${format}`, r = await fetch('/api/chats/export', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ is_group: !!c.groupId, avatar_url: c.characters?.[c.characterId]?.avatar, file: `${file}.jsonl`, exportfilename: name, format }) }), d = await r.json();
            if (!r.ok) throw new Error(d?.message || String(r.status)); (await import('/scripts/utils.js')).download(d.result, name, format === 'txt' ? 'text/plain' : 'application/octet-stream');
        } catch (e) { window.toastr?.error?.(String(e.message || e), Tx('The chat could not be exported')); }
    }

    // ---- To a message, also one that isn't on the page yet ----
    let trip = 0;
    async function toMessage(n) {
        const mine = ++trip, chat = $('#chat'), id = getCtx()?.getCurrentChatId?.(), here = () => on && mine === trip && getCtx()?.getCurrentChatId?.() === id, first = () => Number($('#chat > .mes[mesid]')?.getAttribute('mesid')), frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        if (!chat) return; kit.parts.layout?.showChat?.(); let told = false; const since = performance.now();
        try {
            const S = await import('/script.js');
            while (here() && first() > n && $('#show_more_messages')) {
                if (!told && performance.now() - since > 700) { told = true; kit.chatscreen?.sayUndo?.(Tx('Loading older messages …'), () => { trip++; }, Tx('Stop')); }
                const was = first(); await S.showMoreMessages(Math.min(40, was - n)); await frame(); if (first() >= was) break;
            }
        } finally { if (told && mine === trip) kit.chatscreen?.noUndo?.(); }
        const m = here() && $(`#chat > .mes[mesid="${n}"]`); if (!m) return;
        // (pictures and code take their room a moment later)
        for (let i = 0; i < 12 && here(); i++) { const off = () => m.getBoundingClientRect().top - chat.getBoundingClientRect().top - 10; if (n) chat.scrollTop += off(); else chat.scrollTop = 0; await frame(); if (i > 2 && (n ? Math.abs(off()) < 3 : chat.scrollTop === 0)) break; }
        m.animate([{ backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 32%, transparent)' }, {}], { duration: 1500, easing: 'ease-out' });
    }

    async function lastChat() {
        if (!on || !bar()) return false;
        // One key is quickly pressed: not behind a window that stands over the chat, and no text of a message being edited is lost
        const r = $('#chat')?.getBoundingClientRect(), over = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (over && !over.closest('#sheld, #bg1, body > :not([data-stdesk-part], dialog, .popup)')) return false;
        if ($('#curEditTextarea')) { kit.chatscreen?.sayUndo?.(Tx('Finish editing the message first.')); return false; }
        if (!bar().before()) { window.toastr?.info?.(Tx('There is no other chat yet.')); return false; }
        const x = await bar().back(); if (!x || !on) return false;
        const { person, chats, file } = bar().now(); kit.chatscreen?.sayUndo?.([person?.name, chats.find(c => c.file === file)?.label].filter(Boolean).join(': ')); return true;
    }

    // Arrow keys, Enter, F2 and Del, as in our other lists; what one types goes into the search
    function onKeys(e) {
        const LK = window.__stDesktopListKeys, all = [...box.querySelectorAll('.cb-go:not(:disabled)')], a = active(), inField = a?.matches('input'), r = a?.closest('.cb-row');
        if (r?.querySelector(':scope > input')) return;
        if (e.key === 'Enter' && inField && kind === 'chats' && !e.isComposing) { const hit = query.trim() && box.querySelector('.cb-list .cb-row:not(.now) .cb-go'); if (hit) { e.preventDefault(); hit.click(); } return; }
        const what = LK?.listKey?.(e) || ''; if (inField ? !['up', 'down'].includes(what) : !what) return;
        const c = kind === 'chats' && r?.dataset.key?.startsWith('chat:') ? bar().now().chats.find(x => KEY(x) === r.dataset.key) : null;
        if (LK.moves(what)) { e.preventDefault(); const i = all.indexOf(r?.querySelector('.cb-go')); if (what === 'up' && i <= 0 && !inField && box.querySelector(':scope > input')) { box.querySelector('input').focus(); return; } const k = i < 0 ? (what === 'up' ? all.length - 1 : 0) : LK.jump(what, i, all.length, 8); all[k]?.focus({ preventScroll: true }); all[k]?.scrollIntoView({ block: 'nearest' }); }
        else if (what === 'rename' && c) { e.preventDefault(); rename(c); } else if (what === 'delete' && c) { e.preventDefault(); remove(c); }
        else if (what === 'letter' && kind === 'chats') box.querySelector('input')?.focus();
    }
    // Esc goes one step back, then the layout closes the menu
    function escape() {
        if (!on || !isOpen()) return false;
        if (naming) { const i = box.querySelector('.cb-row > input'); if (i) i.end(false); else naming = ''; return true; }
        if (kind === 'more' && page) { page = ''; more(true); return true; }
        if (kind === 'chats' && query) { query = ''; const f = box.querySelector('input'); f.value = ''; f.focus(); drawChats(); return true; }
        return false;
    }
    const heard = () => { if (isOpen() && kind === 'chats' && !naming) reload(); };

    kit.chatbar = {
        CSS,
        // a: { close(back), resized() } of the layout's menu
        enable(a) { api = a || {}; if (on) return; on = true; kit.esc?.register('chatbar', 42, escape); window.addEventListener('stdesk:chats', heard); },
        disable() { if (!on) return; on = false; letGo?.(); letGo = null; trip++; tick++; box = null; kind = page = query = naming = ''; kit.esc?.unregister('chatbar'); window.removeEventListener('stdesk:chats', heard); },
        // into: the layout's menu, emptied. what: 'chats' or 'more'
        draw(what, into, { byKey = false } = {}) { kind = what; page = query = naming = ''; box = el('div', 'cb'); box.addEventListener('keydown', onKeys); into.append(box); if (what === 'chats') chats(byKey); else more(byKey);
            // (a moment after a chat was opened SillyTavern takes the cursor into its text box)
            letGo?.(); letGo = kit.holdFocus?.(box.getRootNode(), 36e5) || null; },
        closed() { letGo?.(); letGo = null; },
        last: lastChat, toMessage,
        state: () => ({ on, open: isOpen(), kind, page, query, naming }),
    };
})();
