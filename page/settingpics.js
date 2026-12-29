// page/settingpics.js — pictures for settings that change how things are sent (Batch 40): before and after, with one's own prompt.
// Goes into the page with page/layout.js. The work is page/sent.js's, the same as for the meter and "What is sent".
//
//   hover, focus   a card beside the panel shows what the setting does. It never takes a click
//   a list         Windows draws the lists of SillyTavern, nothing can be shown beside their entries. For Prompt
//                  Post-Processing ours opens instead, over the same field; SillyTavern's own field is set, as by hand
(() => {
    const kit = window.__stDesktopPageKit, S = window.__stDesktopSent;
    if (!kit || kit.settingPics || !S) return;

    const PPP = '#custom_prompt_post_processing', WHO = { system: Tx('System'), user: Tx('User'), assistant: Tx('Assistant'), tool: Tx('Tool') }, WAIT = 280;
    const CSS = `
        :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 2147481000; pointer-events: none; color: var(--SmartThemeBodyColor, #e8ebf0); font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.4; }
        :host { --fg: var(--SmartThemeBodyColor, #e8ebf0); --hi: var(--SmartThemeQuoteColor, #e18a24); --card: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000); --line: color-mix(in srgb, var(--fg) 18%, transparent); }
        [hidden] { display: none !important; } * { box-sizing: border-box; } button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: left; cursor: pointer; }
        .card, .list { position: absolute; left: 0; top: 0; border-radius: 12px; background: var(--card); box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5), 0 0 0 1px var(--line); }
        .card { width: 540px; max-width: calc(100vw - 16px); max-height: calc(100dvh - 16px); overflow: hidden; padding: 14px 16px 15px; } .card.small { width: 330px; }
        .name { font-size: 15px; font-weight: 600; } .what { margin: 2px 0 11px; opacity: 0.88; } .cols { display: grid; grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1fr); } .cols > i { align-self: center; text-align: center; font-style: normal; font-size: 17px; opacity: 0.7; } .cap { margin-bottom: 6px; font-size: 12.5px; opacity: 0.82; }
        .m { --who: #8fa8cf; margin-bottom: 6px; padding: 5px 10px 6px; border-left: 4px solid var(--who); border-radius: 7px; background: color-mix(in srgb, var(--fg) 6%, transparent); } .m.user { --who: var(--hi); } .m.assistant { --who: #5fb8a4; } .m.tool { --who: #999; } .m > b { display: block; color: color-mix(in srgb, var(--who) 38%, var(--fg)); font-size: 12px; }
        .p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .p + .p { margin-top: 3px; padding-top: 3px; border-top: 1px dashed var(--line); } .p em { font-style: normal; color: color-mix(in srgb, var(--hi) 62%, var(--fg)); } .p small { opacity: 0.8; font-size: 12.5px; } .m.gap { padding: 2px 10px; border-left-color: transparent; background: none; opacity: 0.75; } .m.here { background: color-mix(in srgb, var(--hi) 22%, transparent); box-shadow: inset 0 0 0 1px var(--hi); }
        .foot { margin-top: 8px; font-size: 12.5px; opacity: 0.85; }
        .list { width: 290px; padding: 6px; pointer-events: auto; } .o { display: block; width: 100%; padding: 8px 11px; border-radius: 9px; } .o b { display: block; font-weight: 500; } .o.at { background: color-mix(in srgb, var(--fg) 11%, transparent); } .o[aria-selected="true"] { box-shadow: inset 0 0 0 1px var(--hi); background: color-mix(in srgb, var(--hi) 16%, transparent); }
        .tools { display: flex; align-items: center; gap: 9px; margin: 5px 0 0; padding: 9px 11px 6px; border-top: 1px solid var(--line); cursor: pointer; } .tools input { margin: 0; accent-color: var(--hi); }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const $ = s => document.querySelector(s), ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const cut = (s, n = 60) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
    let on = false, ui = null, offs = [], timer = 0, over = null, byKey = false, list = null;

    // ---- The two columns ----
    function message(m, mark = true) {
        const n = el('div', `m ${m.role}`); n.append(el('b', '', WHO[m.role] || m.role));
        // (a long row of the chat in one message: its beginning and its end)
        const parts = m.parts.length > 5 ? [...m.parts.slice(0, 2), null, ...m.parts.slice(-2)] : m.parts;
        for (const p of parts) {
            if (!p) { n.append(el('div', 'p', Tx('… {parts} more', { parts: m.parts.length - 4 }))); continue; }
            const row = el('div', 'p', p.piece.kind === 'chat' ? cut(`${p.pre || ''}${p.text}`, 48) : p.piece.name); if (p.piece.kind !== 'chat' && p.pre) row.prepend(p.pre);
            if (mark && S.turned(m, p)) row.append(' ', el('em', '', Tx('now as {role}', { role: WHO[m.role] }))); n.append(row);
        }
        return n;
    }
    const same = (a, b) => a.length === b.length && a.every((m, i) => m.role === b[i].role && S.textOf(m) === S.textOf(b[i]));
    function twoColumns(name, what, before, after, foot = '') {
        const box = document.createDocumentFragment(), cols = el('div', 'cols'), col = (cap, l) => { const c = el('div'); c.append(el('div', 'cap', cap), ...l.map(m => (m instanceof Node ? m : message(m)))); return c; };
        cols.append(col(Tx('Before'), before.map(m => (m instanceof Node ? m : message(m, false)))), el('i', '', '→'), col(Tx('What the AI gets'), after)); box.append(el('div', 'name', name), el('div', 'what', what), cols); if (foot) box.append(el('div', 'foot', foot));
        return { box };
    }
    const counts = (a, b) => (a === b ? Tx('All {a} messages go out as they are.', { a }) : Tx('Your prompt: {a} messages go out as {b}.', { a, b }));
    // One of the kinds of post-processing, with the prompt as it is now
    function processing(value, name, what) {
        const { messages, own } = kit.sent.source(), names = own ? kit.sent.names() : { charName: Tx('Mira'), userName: Tx('You'), groupNames: [] }, squashed = own && !!kit.sent.settings().squash_system_messages, all = S.finish(messages, { squashed, type: value, names }), few = S.sample(squashed ? S.squash(messages) : messages), done = S.process(few, value, names);
        return twoColumns(name, what, few, done, own ? counts(messages.length, all.length) : Tx('An example. With a chat open it is your own prompt.'));
    }
    function squashing() {
        const { messages, own } = kit.sent.source(), few = S.sample(messages), done = S.squash(few), all = S.squash(messages), kind = S.kindOf(kit.sent.settings().custom_prompt_post_processing);
        return twoColumns(Tx('Squash system messages'), Tx('System texts that stand next to each other become one message. You and the AI stay as they are.'), few, done, kind[0] && own ? Tx('Post-Processing ({kind}) joins them anyway: here it changes nothing more.', { kind: kind[2] }) : own ? counts(messages.length, all.length) : '');
    }
    // Names in front of the messages of the chat
    function naming(value) {
        const c = ctxOf(), chat = (c?.chat || []).filter(m => m && !m.is_system && m.mes).slice(-2), say = chat.length === 2 ? chat.map(m => [m.is_user ? 'user' : 'assistant', m.name, cut(m.mes, 34)]) : [['assistant', Tx('Mira'), Tx('"You came."')], ['user', Tx('Tobias'), Tx('I nod.')]];
        const line = (role, text, small) => { const n = el('div', `m ${role}`), p = el('div', 'p', text); if (small) p.append(' ', el('small', '', small)); n.append(el('b', '', WHO[role]), p); return n; }, processed = S.kindOf(kit.sent.settings().custom_prompt_post_processing)[0];
        const [name, what] = { '-1': [Tx('Names: none'), Tx('The AI only sees who is System, You or AI.')], 0: [Tx('Names: default'), Tx('Only in groups, and when another persona spoke.')], 1: [Tx('Names: beside the message'), Tx('In a field of its own. Not every service reads it.')], 2: [Tx('Names: in the message'), Tx('In front of every text.')] }[value];
        const with_ = value === '2' || (value === '1' && processed) || (value === '0' && c?.groupId);
        return twoColumns(name, what, say.map(([r, , t]) => line(r, t)), say.map(([r, n, t]) => (value === '1' && !processed ? line(r, t, Tx('name: {count}', { count: n })) : line(r, with_ && (value !== '0' || r === 'assistant') ? `${n}: ${t}` : t))), value === '1' && processed ? Tx('Post-Processing puts the names in front of the text.') : '');
    }
    const plain = (role, text, cls = '') => { const n = el('div', `m ${role} ${cls}`); n.append(el('b', '', WHO[role]), el('div', 'p', text)); return n; };
    const continuing = () => twoColumns(Tx('Continue prefill'), Tx('What "Continue" sends, when a reply stopped in the middle.'), [plain('assistant', Tx('"The tide is early to')), plain('system', Tx('Continue your last message.'))], [plain('assistant', Tx('"The tide is early to'))], Tx("On: the AI goes on right behind its own words. Some models don't take a message of the AI at the end. Off: it is asked to."));
    const sysprompt = () => twoColumns(Tx('Use system prompt'), Tx('For Claude and Gemini: System texts at the beginning.'), [plain('system', Tx('Main prompt')), plain('system', Tx('Character')), plain('user', Tx('Hello'))], [plain('system', Tx('Main prompt + Character'), 'here'), plain('user', Tx('Hello'))], Tx('On: they go into the field made for them. Off: they go out as User.'));

    // ---- Where a text stands ----
    const STAND = [Tx('Main prompt'), Tx('Lorebooks, before'), Tx('Character'), Tx('Lorebooks, after'), Tx('Example chats'), Tx('… the chat')];
    // at: the number of the line it stands behind (0: at the top), or { depth }
    function standing(name, what, at, role = 'system', foot = '') {
        const box = document.createDocumentFragment(), rows = STAND.map(t => { const n = el('div', 'm gap', t); return n; }), mine = plain(role, name, 'here'), last = [3, 2, 1].map(n => plain(n % 2 ? 'user' : 'assistant', n === 1 ? Tx('Your last message') : (n === 2 ? Tx('Last reply') : Tx('Your message'))));
        if (at && typeof at === 'object') { const d = Math.max(0, Number(at.depth) || 0); if (d > 3) { rows.push(mine, el('div', 'm gap', (d - 3 > 1 ? Tx('… {d} more messages', { d: d - 3 }) : Tx('… {d} more message', { d: d - 3 }))), ...last); } else { last.splice(3 - d, 0, mine); rows.push(...last); } } else if (at !== null) { rows.splice(at, 0, mine); rows.push(...last); } else rows.push(...last);
        box.append(el('div', 'name', name), el('div', 'what', what), ...rows, el('div', 'm gap', Tx('The AI replies')));
        if (foot) box.append(el('div', 'foot', foot));
        return { box, small: true };
    }
    const behind = d => (d === 0 ? Tx('After the last message: what the AI reads last.') : d === 1 ? Tx('Before the last message.') : Tx('Before the last {d} messages. It moves along with the chat.', { d })), ROLES = ['system', 'user', 'assistant'];
    const note = v => (v === '1' ? standing(Tx("Author's note"), behind(Number($('#extension_floating_depth')?.value ?? 4)), { depth: $('#extension_floating_depth')?.value ?? 4 }, ROLES[Number($('#extension_floating_role')?.value) || 0]) : v === '2' ? standing(Tx("Author's note"), Tx('At the very beginning.'), 0) : standing(Tx("Author's note"), Tx('Behind the main prompt.'), 1));
    const persona = v => (v === '4' ? standing(Tx('You (persona)'), behind(Number($('#persona_depth_value')?.value ?? 2)), { depth: $('#persona_depth_value')?.value ?? 2 }, ROLES[Number($('#persona_depth_role')?.value) || 0]) : v === '9' ? standing(Tx('You (persona)'), Tx('It is not sent.'), null) : v === '0' ? standing(Tx('You (persona)'), Tx('Where "You" stands in the prompt list.'), 3) : standing(Tx('You (persona)'), (v === '2' ? Tx("Above the author's note, wherever that stands.") : Tx("Below the author's note, wherever that stands.")), { depth: $('#extension_floating_depth')?.value ?? 4 }));
    function lorePlace(v, depth) {
        const name = Tx('This entry'), [p, r] = String(v).split(':');
        if (p === '4') return standing(name, behind(depth), { depth }, ROLES[Number(r) || 0], Tx('At the same spot: after the prompts of the preset with the same speaker.'));
        return p === '0' ? standing(name, Tx('Before the character.'), 1) : p === '1' ? standing(name, Tx('After the character.'), 3) : p === '5' ? standing(name, Tx('Before the example chats.'), 4) : p === '6' ? standing(name, Tx('After the example chats.'), 5) : p === '7' ? standing(name, Tx('Only where a prompt asks for it with a macro.'), null) : standing(name, (p === '2' ? Tx("Above the author's note, wherever that stands.") : Tx("Below the author's note, wherever that stands.")), { depth: $('#extension_floating_depth')?.value ?? 4 });
    }

    // ---- Which setting is under the mouse ----
    // [selector, what to show for it]; e: the element, path: from it outwards, also through our own shadow roots
    const SETTINGS = [
        [PPP, () => { const k = S.kindOf($(PPP).value); return processing($(PPP).value, k[2], k[3]); }],
        ['label[for="squash_system_messages"]', squashing],
        ['label[for^="character_names_"]', e => naming(document.getElementById(e.htmlFor)?.value)],
        ['label[for="continue_prefill"]', continuing], ['label[for="use_sysprompt"]', sysprompt],
        ['label[for^="extension_floating_position_"]', e => note(document.getElementById(e.htmlFor)?.value)],
        ['#persona_description_position', e => persona(e.value)], ['#persona_depth_value, #persona_depth_role', () => persona('4')],
        ['[data-stdesk-pic="lore-place"]', e => lorePlace(e.dataset.picAt, Number(e.dataset.picDepth) || 0)],
        ['[data-stdesk-pic="prompt-place"]', e => (e.dataset.picAt === '1' ? standing(e.dataset.picName || Tx('This prompt'), behind(Number(e.dataset.picDepth)), { depth: e.dataset.picDepth }, e.dataset.picRole, Tx('At the same spot SillyTavern sorts by who says it: AI, then You, then System.')) : standing(e.dataset.picName || Tx('This prompt'), Tx('Where it stands in the list, before the chat or behind it.'), 1, e.dataset.picRole))],
    ];
    function find(path) { for (const e of path) { if (e.nodeType !== 1) continue; const s = SETTINGS.find(([sel]) => e.matches(sel)); if (s) return [e, s[1]]; } return null; }

    // ---- The card ----
    function build() {
        if (ui?.host.isConnected) return;
        const host = el('div'); host.setAttribute('data-stdesk-part', 'setting-pics'); host.setAttribute('data-stdesk-no-wheel', '1');
        const root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }), card = el('div', 'card'), box = el('div', 'list'); card.hidden = box.hidden = true; card.setAttribute('role', 'tooltip'); box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', Tx('Prompt Post-Processing')); root.append(el('style', '', CSS), card, box);
        for (const t of ['mousedown', 'touchstart', 'click', 'pointerdown']) host.addEventListener(t, e => e.stopPropagation()); // (SillyTavern closes a panel at a click beside it)
        (document.querySelector('dialog:modal') || document.body).append(host); ui = { host, root, card, box };
    }
    // Beside what it belongs to: right of its panel, else left, else below. e: an element or its place
    function show(pic, e, panel) {
        build(); const c = ui.card; c.classList.toggle('small', !!pic.small); c.replaceChildren(pic.box); c.hidden = false;
        const r = e.getBoundingClientRect(), p = (panel || e.closest?.('.drawer-content, #floatingPrompt') || e.getRootNode().host || e).getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight, wide = p.width > innerWidth * 0.75 ? r : p;
        const x = wide.right + 10 + w <= innerWidth ? wide.right + 10 : wide.left - 10 - w >= 0 ? wide.left - 10 - w : Math.max(8, innerWidth - w - 8), beside = x >= wide.right || x + w <= wide.left, y = beside ? r.top - 20 : r.bottom + 8 + h <= innerHeight ? r.bottom + 8 : r.top - h - 8;
        c.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(8, Math.min(y, innerHeight - h - 8)))}px)`;
    }
    function hide() { clearTimeout(timer); over = null; if (ui && !list) ui.card.hidden = true; }
    function look(e, now = false) {
        if (!on || list || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const hit = find(e.composedPath());
        if (!hit) { if (over) hide(); return; }
        if (over === hit[0] && !now) return;
        clearTimeout(timer); over = hit[0];
        timer = setTimeout(() => { if (!on || list || over !== hit[0] || !hit[0].isConnected) return; try { show(hit[1](hit[0]), hit[0]); } catch (x) { console.warn('[SillyTavern+] picture of a setting:', x); } }, now ? 0 : WAIT);
    }

    // ---- The list for Prompt Post-Processing ----
    function open(select) {
        hide(); build(); const k0 = S.kindOf(select.value), tools = !select.value || select.value !== k0[0] || !k0[0];
        list = { select, at: S.KINDS.indexOf(k0), tools, back: document.activeElement }; ui.box.hidden = false; draw(); place(); preview(); ui.root.querySelector('.o.at')?.focus({ preventScroll: true });
    }
    const valueOf = i => S.KINDS[i][list.tools ? 1 : 0];
    function draw() {
        const now = S.KINDS.indexOf(S.kindOf(list.select.value)), rows = S.KINDS.map((k, i) => { const b = el('button', `o${i === list.at ? ' at' : ''}`); b.type = 'button'; b.tabIndex = i === list.at ? 0 : -1; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === now)); b.dataset.guide = 'ui-plus-post-list'; b.append(el('b', '', k[2])); b.addEventListener('pointerenter', () => at(i)); b.addEventListener('click', () => choose(i)); return b; });
        const l = el('label', 'tools'), t = el('input'); t.type = 'checkbox'; t.checked = list.tools; t.dataset.guide = 'ui-plus-post-list'; t.addEventListener('change', () => { list.tools = t.checked; const n = S.KINDS.indexOf(S.kindOf(list.select.value)); if (n > 0 && n < 4) set(S.KINDS[n][t.checked ? 1 : 0]); }); l.append(t, Tx('Tools may be used')); l.title = Tx('Off: calls of tools are taken out of the prompt.');
        ui.box.replaceChildren(...rows, l);
    }
    function place() { const r = list.select.getBoundingClientRect(), b = ui.box, h = b.offsetHeight, y = r.bottom + 5 + h <= innerHeight ? r.bottom + 5 : Math.max(8, r.top - 5 - h); b.style.transform = `translate(${Math.round(Math.max(8, Math.min(r.left, innerWidth - b.offsetWidth - 8)))}px, ${Math.round(y)}px)`; }
    function at(i) { if (!list || i === list.at) return; list.at = i; for (const [n, b] of [...ui.box.querySelectorAll('.o')].entries()) { b.classList.toggle('at', n === i); b.tabIndex = n === i ? 0 : -1; } preview(); }
    function preview() { const k = S.KINDS[list.at]; try { show(processing(valueOf(list.at), k[2], k[3]), ui.box, list.select.closest('.drawer-content')); } catch (x) { console.warn('[SillyTavern+] picture of a setting:', x); } }
    function set(value) { const s = list.select; if (s.value === value) return; s.value = value; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }
    function choose(i) { set(valueOf(i)); close(true); }
    function close(focus = false) { if (!list) return false; const s = list.select; list = null; ui.box.hidden = true; ui.card.hidden = true; if (focus) s.focus({ preventScroll: true }); return true; }
    function onListKey(e) {
        if (!list) return;
        const n = S.KINDS.length, to = { ArrowDown: Math.min(n - 1, list.at + 1), ArrowUp: Math.max(0, list.at - 1), Home: 0, End: n - 1 }[e.key];
        if (to !== undefined) { e.preventDefault(); e.stopPropagation(); at(to); ui.root.querySelector('.o.at').focus({ preventScroll: true }); } else if (e.key === 'Tab') close();
    }

    kit.settingPics = {
        enable() {
            if (on) return;
            on = true; kit.sent.use('pictures', true);
            const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); }, quiet = { capture: true, passive: true };
            // (the browser says nothing of going from one place to another inside a shadow root: so the mouse itself is followed)
            let under = null; listen(document, 'pointermove', e => { const x = e.composedPath()[0]; if (x === under || e.pointerType === 'touch') return; under = x; look(e); byKey = false; }, quiet); listen(document, 'pointerleave', () => { under = null; hide(); }, quiet);
            // The keyboard: where it is after a key
            listen(document, 'keyup', e => { if (list || !/^(Tab|Arrow|Home|End| |Enter)/.test(e.key)) return; let x = document.activeElement; while (x?.shadowRoot?.activeElement) x = x.shadowRoot.activeElement; if (!x?.matches?.(':focus-visible')) return; const path = []; for (let p = x; p; p = p.parentNode || p.host) path.push(p); const l = x.labels?.[0]; look({ composedPath: () => (l ? [l, ...path] : path) }); byKey = true; }, quiet);
            listen(document, 'focusout', () => { if (!list && byKey) hide(); }, quiet);
            // (changed while its picture is there: the picture of now)
            const again = e => { if (over && !list && ui && !ui.card.hidden) setTimeout(look, 30, { composedPath: () => [over] }, true); }; listen(document, 'change', again, quiet); listen(document, 'input', again, quiet);
            listen(document, 'pointerdown', e => { if (list && !e.composedPath().includes(ui.host)) close(); else if (!list && !e.composedPath().includes(ui?.host)) { clearTimeout(timer); if (ui) ui.card.hidden = true; } }, quiet);
            // (only when what it belongs to moves away: other parts of the page scroll by themselves)
            listen(document, 'scroll', e => { const s = e.composedPath()[0]; for (let x = list?.select || over; x; x = x.parentNode || x.host) if (x === s) { close(); hide(); return; } }, quiet); listen(window, 'resize', () => { close(); hide(); }, quiet);
            // Ours instead of the list of Windows
            const asks = document.documentElement.classList;
            listen(document, 'mousedown', e => { if (e.button !== 0 || !e.target.matches?.(PPP) || e.target.disabled || asks.contains('stdesk-guide-ask')) return; e.preventDefault(); if (!list) { e.target.focus({ preventScroll: true }); open(e.target); } }, true);
            listen(document, 'keydown', e => { if (list) { onListKey(e); return; } if (!e.target.matches?.(PPP) || e.ctrlKey || e.metaKey || !['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(e.key)) return; e.preventDefault(); open(e.target); }, true);
            kit.esc?.register('setting-pics', 98, () => close(true));
        },
        disable() { if (!on) return; on = false; close(); hide(); for (const off of offs.splice(0)) off(); kit.esc?.unregister('setting-pics'); kit.sent.use('pictures', false); ui?.host.remove(); ui = null; },
        state: () => ({ on, card: !!ui && !ui.card.hidden, list: !!list }),
    };
})();
