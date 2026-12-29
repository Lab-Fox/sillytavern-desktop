// page/meter.js — how full the context is (Batch 40): a bar and a percentage in the header, and what fills it behind a click.
// Goes into the page with page/layout.js, whose small menu shows it. The numbers come from page/sent.js, which knows them from
// SillyTavern itself: they are new after every message and every changed prompt. "About", because most services don't tell
// how they count. Only for Chat Completion: for the others SillyTavern doesn't say what it put together.
(() => {
    const kit = window.__stDesktopPageKit, S = window.__stDesktopSent;
    if (!kit || kit.meter || !S) return;

    const GUIDE = 'chat-meter', n = v => Math.round(v).toLocaleString(Tx.locale || 'en-US');
    const CSS = `
        .meter { display: inline-flex; align-items: center; gap: 9px; flex: 0 0 auto; height: 31px; padding: 0 11px; border-radius: 16px; font-size: 13px; font-variant-numeric: tabular-nums; }
        .meter:hover, .meter[aria-expanded="true"] { background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); }
        .mt-bar { display: flex; gap: 1px; overflow: hidden; border-radius: 4px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 16%, transparent); } .meter .mt-bar { width: 74px; height: 6px; } .mt-bar i { flex: 0 0 auto; height: 100%; }
        .mt-chat { background: #5fb8a4; } .mt-prompt { background: #8fa8cf; } .mt-card { background: #d6c27a; } .mt-lore { background: #b494d8; } .mt-ext { background: #d98f7c; } .mt-reply { background: color-mix(in srgb, var(--SmartThemeBodyColor) 45%, transparent); }
        .meter.warn b { color: color-mix(in srgb, #e1a824 45%, var(--SmartThemeBodyColor)); } .meter.high b { color: color-mix(in srgb, #e8604f 60%, var(--SmartThemeBodyColor)); } .meter b { font-weight: 500; }
        .menu:has(> .mt) { width: 430px; max-width: calc(100vw - 16px); max-height: min(80vh, 640px); padding: 0; border-radius: 14px; overflow-y: auto; }
        .mt { padding: 16px 16px 14px; font-size: 14px; line-height: 1.4; } .mt > .mt-bar { height: 14px; margin: 10px 0 10px; gap: 2px; border-radius: 5px; } .mt-top { font-size: 15px; font-weight: 600; } .mt-top small { font-size: 13px; font-weight: 400; opacity: 0.82; }
        .mt-row { display: grid; grid-template-columns: 11px minmax(0, 1fr) auto 40px; align-items: center; gap: 10px; width: 100%; min-height: 32px; padding: 3px 8px; margin: 0; border-radius: 8px; text-align: left; } button.mt-row:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .mt-row i { width: 11px; height: 11px; border-radius: 3px; } .mt-row span:nth-child(n+3) { text-align: right; font-variant-numeric: tabular-nums; } .mt-row span:last-child { opacity: 0.8; } .mt-row small { font-size: 12.5px; opacity: 0.8; }
        .mt-notes { margin: 10px 0 0; padding: 11px 8px 0; border-top: 1px solid var(--SmartThemeBorderColor); } .mt-notes p { margin: 0 0 6px; } .mt-notes .bad { padding: 7px 10px; margin-inline: -8px; border-radius: 8px; background: color-mix(in srgb, #e1a824 17%, transparent); } .mt-link { text-decoration: underline; text-underline-offset: 3px; }
        .mt-foot { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; } .mt-btn { height: 32px; padding: 0 13px; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor) 11%, transparent); } .mt-btn:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 18%, transparent); }
        .mt-btn.main { background: var(--SmartThemeQuoteColor); color: oklch(from var(--SmartThemeQuoteColor) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; }
        @container (max-width: 900px) { .meter .mt-bar { width: 40px; } } @container (max-width: 700px) { .meter { padding: 0 6px; } .meter .mt-bar { display: none; } } @container (max-width: 420px) { .meter { display: none; } }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    let on = false, api = {}, btn = null, box = null, drawn = '';

    const now = () => (ctxOf()?.mainApi === 'openai' ? kit.sent?.now() : null);
    // The colours by their share of the whole context
    function bar(m) {
        const b = el('span', 'mt-bar'), whole = Math.max(m.max, m.used + m.reply, 1);
        for (const [k] of S.GROUPS) if (m.sums[k] > 0) { const i = el('i', `mt-${k}`); i.style.width = `${(m.sums[k] / whole * 100).toFixed(2)}%`; b.append(i); }
        if (m.reply > 0) { const i = el('i', 'mt-reply'); i.style.width = `${(m.reply / whole * 100).toFixed(2)}%`; b.append(i); }
        b.setAttribute('aria-hidden', 'true');
        return b;
    }
    function sync() {
        if (!on || !btn) return;
        api.changed?.();
        const m = now()?.meter, sign = m ? JSON.stringify([m.pct, m.sums, m.reply, m.max]) : '';
        if (sign !== drawn) {
            drawn = sign; btn.hidden = !m || !m.max;
            if (m) {
                btn.className = `meter${m.pct >= 95 || m.cut ? ' high' : m.pct >= 85 ? ' warn' : ''}`; btn.replaceChildren(bar(m), el('b', '', `${m.pct}%`));
                btn.title = Tx('Context: about {count} of {count2} tokens', { count: n(m.used + m.reply), count2: n(m.max) }); btn.setAttribute('aria-label', Tx('Context {pct}% full. What fills it', { pct: m.pct }));
            }
        }
        if (box?.isConnected) fill();
    }
    function fill() {
        const w = now(), m = w?.meter;
        if (!m) { box.replaceChildren(el('div', '', Tx('Open a chat to see what fills the context.'))); return; }
        const had = box.getRootNode().activeElement?.dataset?.id, pct = v => (m.max ? `${Math.round(v / m.max * 100)}%` : ''), top = el('div', 'mt-top', (Tx('{count} of {count2} tokens', { count: n(m.used + m.reply), count2: n(m.max) }) + ' '));
        top.append(el('small', '', Tx('about')));
        const row = (k, name, v, run, more = '') => { const r = el(run ? 'button' : 'div', 'mt-row'), t = el('span', '', name); if (run) { r.type = 'button'; r.dataset.guide = GUIDE; r.dataset.id = k; r.addEventListener('click', () => { api.close?.(); run(); }); } if (more) t.append(' ', el('small', '', more)); r.append(el('i', `mt-${k}`), t, el('span', '', n(v)), el('span', '', pct(v))); return r; };
        const go = { chat: () => jump(m.first), prompt: () => kit.parts.prompteditor?.open?.({ view: 'list' }), card: () => api.panel?.('characters'), lore: () => api.panel?.('lorebooks'), ext: () => api.sent?.() };
        const rows = S.GROUPS.filter(([k]) => m.sums[k] > 0).map(([k, name]) => row(k, name, m.sums[k], go[k], k === 'chat' && m.count ? (m.first === m.last ? `#${m.first}` : Tx('#{first} to #{last}', { first: m.first, last: m.last })) : k === 'lore' ? loreCount(w) : ''));
        rows.push(row('reply', Tx('Kept free for the reply'), m.reply, null));
        // ---- What to know about it ----
        const notes = el('div', 'mt-notes'), p = (text, cls) => { const e = el('p', cls, text); notes.append(e); return e; }, link = (text, run) => { const b = el('button', 'mt-link', text); b.type = 'button'; b.dataset.guide = GUIDE; b.addEventListener('click', () => { api.close?.(); run(); }); return b; };
        if (m.cut) p((m.cut > 1 ? Tx("No room for the {cut} oldest messages: the AI doesn't get them.", { cut: m.cut }) : Tx("No room for the {cut} oldest message: the AI doesn't get it.", { cut: m.cut })), 'bad');
        else if (m.more) p(m.more > 999 ? Tx('Room for more than 1,000 messages like the last ones.') : (m.more > 1 ? Tx('Room for about {more} more messages like the last ones.', { more: m.more }) : Tx('Room for about {more} more message like the last ones.', { more: m.more })));
        const r = kit.sent.real();
        if (r?.type === 'normal' && r.meter.count + 2 < m.count) p(Tx('An extension sends less: last time {count} messages of the chat went out.', { count: r.meter.count }), 'bad');
        if (m.hidden) p((m.hidden > 1 ? Tx('{hidden} messages are hidden from the AI.', { hidden: m.hidden }) : Tx('{hidden} message is hidden from the AI.', { hidden: m.hidden })));
        if (m.biggest[0]?.id) { const e = p((Tx('The biggest prompt:') + ' ')); e.append(link(m.biggest[0].name, () => kit.parts.prompteditor?.open?.({ id: m.biggest[0].id })), `, ${n(m.biggest[0].tokens)}.`); }
        const kind = S.kindOf(w.type); if (w.final.length !== w.messages.length) p(Tx('{kind}: {messages} messages go out as {final}.', { kind: kind[0] ? kind[2] : Tx('Squash system messages'), messages: w.messages.length, final: w.final.length }));
        const foot = el('div', 'mt-foot'), b = (text, run, cls = '') => { const x = el('button', `mt-btn ${cls}`, text); x.type = 'button'; x.dataset.guide = GUIDE; x.addEventListener('click', () => { api.close?.(); run(); }); return x; };
        if (kit.parts.prompteditor?.canOpen?.()) foot.append(b(Tx('See what is sent'), () => api.sent?.(), 'main')); foot.append(b(Tx('Change the size'), () => api.size?.()));
        box.replaceChildren(top, bar(m), ...rows, ...(notes.childNodes.length ? [notes] : []), foot);
        if (had) box.querySelector(`[data-id="${had}"]`)?.focus();
    }
    function loreCount(w) { const c = new Set(), at = w.messages.flatMap(x => x.parts).filter(x => x.piece.kind === 'lore'); let k = 0; for (const x of at) { if (c.has(x.piece.id)) continue; c.add(x.piece.id); k += x.piece.entries?.length || 0; } return k ? (k > 1 ? Tx('{k} entries', { k }) : Tx('{k} entry', { k })) : ''; }
    function jump(id) { if (id >= 0) try { ctxOf().executeSlashCommandsWithOptions(`/chat-jump ${id}`); } catch { /* it stays where it is */ } }

    kit.meter = {
        CSS,
        // given: { close, panel(key), sent(), size() }
        enable(button, given) { on = true; btn = button; api = given || {}; drawn = '-'; window.addEventListener('stdesk:sent', sync); sync(); },
        disable() { on = false; window.removeEventListener('stdesk:sent', sync); btn = box = null; },
        draw(menu) { box = el('div', 'mt'); menu.replaceChildren(box); fill(); },
        closed() { box = null; }, sync,
        focus() { box?.querySelector('button')?.focus(); },
    };
})();
