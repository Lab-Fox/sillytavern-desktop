// page/sentmove.js — moving what stands in "What is sent" (Batch 41): drag it to where it should stand, or Alt+↑ and ↓. Goes into the
// page before page/prompteditor.js, which calls kit.sentMove(). Which numbers that takes is worked out in shared/sendorder.js; what
// is written are SillyTavern's own fields of a prompt (Depth, Order, its place in the list), with one step of Undo.
(() => {
    const kit = window.__stDesktopPageKit, O = window.__stDesktopSendOrder;
    if (!kit || kit.sentMove || !O) return;

    const LOOK = `
        .sent { position: relative; } .snt-p { position: relative; padding-left: 24px; } .snt-p > .grip { position: absolute; left: 5px; top: 3px; width: 14px; height: 24px; opacity: 0; } .snt-p:hover > .grip, .snt-p:focus-within > .grip, .snt-p.cur > .grip { opacity: 0.5; } @media (pointer: coarse) { .snt-p > .grip { width: 24px; height: 34px; left: -6px; opacity: 0.5; } }
        .snt-go { padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-align: start; cursor: pointer; overflow-wrap: anywhere; } .snt-go:hover { text-decoration: underline; text-underline-offset: 3px; } .snt-go:focus-visible { outline: 2px solid var(--hot); outline-offset: 3px; border-radius: 3px; }
        .snt-n .num { margin-left: auto; font-weight: 400; } .snt-n .num + small { margin-left: 0; min-width: 2.6em; text-align: right; }
        .snt-p.going { opacity: 0.45; } .snt-p.put { opacity: 0.6; }
        .snt-drop { position: absolute; left: 6px; right: 6px; height: 3px; border-radius: 2px; background: var(--hot); pointer-events: none; z-index: 3; } .snt-drop.no { background: #c9584e; } .snt-drop span { position: absolute; left: 10px; top: 6px; max-width: calc(100% - 20px); padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--SmartThemeBlurTintColor, #171717); background: oklch(from var(--SmartThemeBlurTintColor, #171717) l c h / 1); font-size: 13px; }
        .snt-note.ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; } .snt-note.ask button { padding: 5px 12px; border-radius: 8px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 12%, transparent); font-weight: 600; } .snt-note.ask button:hover:not(:disabled) { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 20%, transparent); }
        .odd { flex: 0 0 auto; padding: 2px 5px; border-radius: 6px; font-size: 11px; opacity: 0.7; } .odd:hover, .odd:focus-visible { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 12%, transparent); }`;
    const WHY = { between: Tx('Notes, extensions and lorebook entries stay together here: it can only stand before or behind them.'), fills: Tx('SillyTavern fills this one in: it can stand before or behind the chat, not in it.') };
    const ORDER = 'ui-plus-pe-order';

    // api: el, btn, icon, sent(): the box, root(), promptOf, order(), readOnly(), act, put(id, before), say, soon(): count now, select, next(): the next message, now(): the same, or null when what is shown can't be moved
    kit.sentMove = api => {
        const { el, btn, icon } = api;
        let pieces = [], at = new Map(), st = null, drag = null, line = null, busy = 0, more = 0, focus = '';
        const on = () => api.order().filter(o => o.enabled).map(o => api.promptOf(o.identifier)).filter(Boolean);
        const state = () => ({ prompts: on(), order: api.order(), ext: api.now()?.ext || [], fills: new Set(on().filter(p => p.marker).map(p => p.identifier)) });
        // Those whose place counts: a prompt that sends no text (it only sets variables, or is for other replies) has none. Without a chat nobody knows, then all
        const sent = () => { const w = api.next(); if (!w) return on(); const there = new Set(w.messages.flatMap(m => m.parts.flatMap(p => (p.piece.several ? on().filter(O.inChat).map(x => x.identifier) : [p.piece.id])))); return on().filter(p => !O.inChat(p) || there.has(p.identifier)); };
        const can = piece => !!api.now() && !api.readOnly() && O.canMove(piece, state());

        // ---- What prompteditor.js draws, with what belongs here ----
        function begin(w) { pieces = w && api.now() ? w.messages.flatMap(m => m.parts.map(p => p.piece)) : []; at = new Map(pieces.map((p, i) => [p, i])); st = state(); }
        const mark = (n, first, last = first) => { if (at.has(first) && at.has(last)) { n.dataset.from = at.get(first); n.dataset.to = at.get(last); } };
        // The head of a piece: its name to go to, its numbers, the grip
        function row(n, name, piece) {
            mark(n, piece);
            if (!at.has(piece) || !O.canMove(piece, st)) return el('span', '', name);
            const b = btn('snt-go', name, 'ui-plus-pe-sent', () => api.select(piece.id));
            if (!api.readOnly()) { const g = el('span', 'grip'); g.append(icon('fa-grip-vertical')); g.title = Tx('Drag it to where it should stand, or Alt+↑ ↓'); n.prepend(g); b.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown'); }
            return b;
        }
        function numbers(piece) {
            const p = piece.depth !== undefined && at.has(piece) ? api.promptOf(piece.id) : null; if (!p || !O.canMove(piece, st)) return null;
            const s = el('small', 'num', Tx('depth {depth} · order {order}', { depth: piece.depth, order: p.injection_order ?? 100 })); s.title = Tx("SillyTavern's numbers for this place. They change by themselves when you move it."); return s;
        }
        // Before the first piece of a spot that isn't sent as it stands in the list
        function notes() {
            if (!api.now()) return new Map();
            const out = new Map();
            for (const d of O.differs(sent())) {
                const first = pieces.find(p => p.depth === d.depth && d.ids.includes(p.id)); if (!first) continue;
                const n = el('div', 'snt-note ask'), b = btn('', Tx('Send in my order'), ORDER, () => asListed(d.depth)); b.disabled = api.readOnly();
                n.append(el('span', '', d.why === 'speaker' ? Tx("Not in your list's order: at one spot SillyTavern sorts by who says it.") : Tx("Not in your list's order: their numbers say so.")), b); out.set(first, n);
            }
            return out;
        }
        function asListed(depth) { const patch = O.asListed(on(), depth); if (patch?.size) write(patch, Tx('Sent in the order of your list.')); }
        // Which prompts of the list are sent in another order: id → why
        const odd = () => new Map(O.differs(sent()).flatMap(d => d.ids.map(id => [id, d.why])));
        function sign(why, go) { const b = btn('odd', undefined, ORDER, e => { e.stopPropagation(); go(); }, why === 'speaker' ? Tx('Sent in another order: SillyTavern sorts by who says it. Click to see it.') : Tx('Sent in another order: its number says so. Click to see it.')); b.append(icon('fa-shuffle')); return b; }

        // ---- Writing ----
        function write(patch, says) { const ok = api.act(() => { for (const [id, f] of patch) { const p = api.promptOf(id); if (p) Object.assign(p, f); } return true; }, says); if (ok) { busy = performance.now(); api.soon(); } return ok; }
        function move(id, r) {
            if (r.to === 'chat') return write(r.patch);
            const ok = api.put(id, r.before, r.patch.get(id)); if (ok) { busy = performance.now(); api.soon(); } return ok;
        }
        const waits = () => busy && performance.now() - busy < 2500; // (SillyTavern puts it together anew: 0.1 to 0.4 s)

        // ---- Dragging ----
        const lines = () => [...api.sent().querySelectorAll('[data-from]')].filter(n => n.getClientRects().length && !(n.matches('.snt-fold') && n.querySelector('details')?.open) && !n.classList.contains('put'));
        function down(e) {
            const g = e.target.closest?.('.snt-p > .grip'), name = e.target.closest?.('.snt-go'), n = (g || name)?.closest('.snt-p'); if (!n || e.button !== 0 || waits() || (!g && e.pointerType === 'touch')) return;
            const piece = pieces[n.dataset.from]; if (!piece || !can(piece)) return;
            drag = { id: piece.id, n, x: e.clientX, y: e.clientY, pointer: e.pointerId, on: false, r: null }; if (g) { e.preventDefault(); n.querySelector('.snt-go')?.focus({ preventScroll: true }); } // (Ctrl+Z is for this window, not for what lies below it)
        }
        function look(e) {
            const box = api.sent(), all = lines(), k = all.findIndex(n => { const r = n.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }), n = k < 0 ? all.at(-1) : all[k]; if (!n) return;
            const gap = k < 0 ? Number(n.dataset.to) + 1 : Number(n.dataset.from), r = O.drop(pieces, drag.id, gap, state()), b = n.getBoundingClientRect(), top = (k < 0 ? b.bottom : b.top) - box.getBoundingClientRect().top + box.scrollTop - 2;
            drag.r = r; drag.put = [n, k < 0];
            if (!line) { line = el('div', 'snt-drop'); box.append(line); } line.style.top = `${top}px`; line.classList.toggle('no', !!r.no); line.replaceChildren(...(WHY[r.no] ? [el('span', '', WHY[r.no])] : []));
        }
        function over(e) {
            if (!drag || e.pointerId !== drag.pointer) return;
            if (e.pointerType !== 'touch' && !(e.buttons & 1)) { up(null); return; }
            const box = api.sent();
            if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return; drag.on = true; drag.n.classList.add('going'); box.style.cursor = 'grabbing'; try { box.setPointerCapture(e.pointerId); } catch { /* it goes on without */ } drag.timer = setInterval(() => { if (!drag?.last) return; const r = box.getBoundingClientRect(), y = drag.last.clientY, by = y < r.top + 36 ? -12 : y > r.bottom - 36 ? 12 : 0; if (by) { box.scrollTop += by; look(drag.last); } }, 16); }
            drag.last = e; look(e);
        }
        function up(e) {
            if (!drag || (e && e.pointerId !== drag.pointer)) return;
            const d = drag; drag = null; clearInterval(d.timer); line?.remove(); line = null; d.n.classList.remove('going'); api.sent().style.cursor = ''; if (!d.on) return;
            // (the click that follows must not choose something)
            const eat = c => { c.stopPropagation(); c.preventDefault(); }, box = api.sent(); box.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => box.removeEventListener('click', eat, true), 60);
            if (e?.type !== 'pointerup' || !d.r || d.r.same) return;
            if (d.r.no) { if (WHY[d.r.no]) api.say(WHY[d.r.no]); return; }
            if (!move(d.id, d.r)) return;
            focus = d.id;
            // (it stands there at once; what SillyTavern makes of it comes right after)
            const [n, behind] = d.put; d.n.classList.add('put'); (n.closest('.snt-m') && n.matches('.snt-p') ? n : n.closest('.snt-m') || n)[behind ? 'after' : 'before'](d.n);
        }

        // ---- Keys ----
        function keys(e) {
            const b = api.root().activeElement; if (!b?.matches?.('.snt-go') || !['ArrowUp', 'ArrowDown'].includes(e.key) || e.ctrlKey || e.metaKey || e.shiftKey) return false;
            const by = e.key === 'ArrowUp' ? -1 : 1;
            if (!e.altKey) { const all = [...api.sent().querySelectorAll('.snt-go')].filter(n => n.getClientRects().length), to = all[all.indexOf(b) + by]; if (to) { to.focus({ preventScroll: true }); to.closest('.snt-p').scrollIntoView({ block: 'nearest' }); } return true; }
            if (api.readOnly()) { api.say(Tx('This SillyTavern can only be read here.')); return true; }
            if (!api.now()) return true;
            if (waits()) { more = Math.max(-3, Math.min(3, more + by)); return true; }
            go(pieces[b.closest('.snt-p').dataset.from]?.id, by); return true;
        }
        function go(id, by) {
            if (!id) return; const r = O.step(pieces, id, by, state());
            if (r.no) { more = 0; if (WHY[r.no]) api.say(WHY[r.no]); return; }
            focus = id; move(id, r);
        }
        // Drawn anew: the keyboard stays with the piece it was on
        function before() { const b = api.root().activeElement; if (b?.matches?.('.snt-go')) focus = b.closest('.snt-p').dataset.id; }
        function drawn(fresh) {
            line = null; if (drag) { clearInterval(drag.timer); drag = null; }
            if (focus) { const n = [...api.sent().querySelectorAll('.snt-p')].find(x => x.dataset.id === focus)?.querySelector('.snt-go'); if (n) { n.focus({ preventScroll: true }); n.closest('.snt-p').scrollIntoView({ block: 'nearest' }); } }
            if (!fresh) return;
            busy = 0; const by = Math.sign(more), id = focus; focus = ''; if (by) { more -= by; go(id, by); } else more = 0;
        }
        return { LOOK, begin, state: () => ({ pieces: pieces.map(p => ({ id: p.id, kind: p.kind, depth: p.depth })), busy: !!waits(), more }), mark, row, numbers, notes, odd, sign, keys, before, drawn, listen(box) { box.addEventListener('pointerdown', down); box.addEventListener('pointermove', over); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); } };
    };
})();
