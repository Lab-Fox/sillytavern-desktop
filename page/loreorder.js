// page/loreorder.js — the order of lorebook entries that go to the same place in the prompt (Batch 41), across all lorebooks that are in
// use. SillyTavern has only a number for it (Order). Goes into the page before page/lore.js, which calls kit.loreOrder() and does the
// writing. The rules are in shared/sendorder.js.
(() => {
    const kit = window.__stDesktopPageKit, O = window.__stDesktopSendOrder, L = window.__stDesktopLore;
    if (!kit || kit.loreOrder || !O || !L) return;

    const CSS = `
        .stand { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 0.87em; } .stand span { flex: 1 1 200px; opacity: 0.82; } .stand .btn { min-height: 30px; padding: 0 11px; }
        .oh { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .oh select { max-width: 100%; flex: 1 1 200px; } .olist { display: flex; flex-direction: column; gap: 2px; }
        .o { position: relative; display: grid; grid-template-columns: 18px auto minmax(0, 1fr) auto; align-items: center; gap: 0 10px; min-height: 42px; padding: 4px 8px 4px 4px; border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); user-select: none; } .o:hover { background: var(--soft); } .o.here { background: color-mix(in srgb, var(--hi) 15%, transparent); } .o:focus-visible { outline: 2px solid var(--hi); outline-offset: -2px; } .o.drag { opacity: 0.45; }
        .o .grip { position: static; width: 18px; opacity: 0.55; } .o small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.84em; opacity: 0.82; } .o b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; } .o .n { font-size: 0.84em; opacity: 0.82; font-variant-numeric: tabular-nums; } .o.tie .n { color: var(--hi); opacity: 1; }
        .o.before::before, .o.after::before { content: ''; position: absolute; left: 0; right: 0; height: 2px; background: var(--hi); } .o.before::before { top: -2px; } .o.after::before { bottom: -2px; }`;
    const same = (a, b) => a.book === b.book && a.uid === b.uid;

    // x: { el, button, W, book(): the one that is open, live(): its data, used(): names of all in use, in SillyTavern's order, write(changes, says), scroller(), say }
    kit.loreOrder = x => {
        const { el, button } = x; let all = [], stamp = 0;
        const idOf = (book, uid) => `${uid}\n${book}`;
        // All entries that are on, as SillyTavern finds them. The open lorebook as it is on the screen, saved or not
        async function load() {
            const no = ++stamp, out = [], names = x.used(); if (!names.includes(x.book())) names.push(x.book());
            for (const n of names) { const d = n === x.book() ? x.live() : await x.W.loadWorldInfo(n).catch(() => null); for (const e of Object.values(d?.entries || {})) if (e && !e.disable) out.push({ id: idOf(n, e.uid), uid: e.uid, book: n, order: Number(e.order) || 0, spot: O.loreSpot(e), name: L.nameOf(e).text, kind: L.kindOf(e) }); }
            if (no === stamp) all = out; return no === stamp;
        }
        // (what one types beside it is known at once)
        function fresh() { const d = x.live(); if (!d) return; all = all.filter(a => a.book !== x.book() || (d.entries[a.uid] && !d.entries[a.uid].disable)); for (const e of Object.values(d.entries)) { if (!e || e.disable) continue; const a = all.find(y => same(y, { book: x.book(), uid: e.uid })), now = { order: Number(e.order) || 0, spot: O.loreSpot(e), name: L.nameOf(e).text, kind: L.kindOf(e) }; if (a) Object.assign(a, now); else all.push({ id: idOf(x.book(), e.uid), uid: e.uid, book: x.book(), ...now }); } }
        const at = spot => O.loreSent(all.filter(e => e.spot === spot));
        const placeName = spot => { const [position, a, b] = JSON.parse(spot); return position === 4 ? (a === 0 ? Tx('{find}, after the last message', { find: L.PLACES.find(p => p[0] === `4:${b}`)?.[1] || Tx('In the chat') }) : Tx('{find}, before the last message|{find}, {n} messages from the end', { n: a, find: L.PLACES.find(p => p[0] === `4:${b}`)?.[1] || Tx('In the chat') })) : position === 7 ? Tx('Outlet “{a}”', { a: a || Tx('without a name') }) : L.PLACES.find(p => p[0] === String(position))?.[1] || Tx('Somewhere else'); };
        const short = t => `“${t.length > 44 ? `${t.slice(0, 42)}…` : t}”`;

        // ---- In the entry: where it stands, in words ----
        function stand(entry, open) {
            const box = el('div', 'stand'), words = el('span'), b = button('btn', Tx('Arrange …'), open, Tx('All entries that go there, to drag')); b.removeAttribute('aria-label'); box.append(words, b); box.hidden = true; let timer = 0, known = false;
            function show() {
                const e = entry(); if (!e || e.disable) { box.hidden = true; return; } fresh(); const l = at(O.loreSpot(e)), i = l.findIndex(y => same(y, { book: x.book(), uid: e.uid })), n = l.filter(y => y.order === l[i]?.order).length - 1; box.hidden = i < 0 || l.length < 2; if (box.hidden) return;
                words.textContent = n ? Tx('Another entry has the same number here: which one stands first is chance.|{n} other entries have the same number here: which one stands first is chance.', { n }) : i === 0 ? Tx('Stands first there, before {short}.', { short: short(l[1].name) }) : i === l.length - 1 ? Tx('Stands last there, after {short}.', { short: short(l[i - 1].name) }) : Tx('Stands after {short}, before {short2}.', { short: short(l[i - 1].name), short2: short(l[i + 1].name) });
            }
            const sync = () => { if (known) { show(); return; } clearTimeout(timer); timer = setTimeout(async () => { if (!box.isConnected) return; if (await load()) { known = true; if (box.isConnected) show(); } }, 180); };
            return { node: box, sync };
        }

        // ---- All of one place, to drag ----
        function list(box, first) {
            const f = el('div', 'form'), headline = el('h3', '', Tx('Order in the prompt')), oh = el('div', 'oh'), pick = el('select'), note = el('p'), rows = el('div', 'olist'), number = button('btn', Tx('Give each its own number'), () => put(O.loreNumber(at(spot)), Tx('Each has its own number now.'))); let spot = first, focus = null;
            pick.dataset.guide = 'ui-plus-lore'; pick.setAttribute('aria-label', Tx('Place in the prompt')); pick.addEventListener('change', () => { spot = pick.value; draw(); }); rows.setAttribute('role', 'list'); oh.append(pick, number); f.append(headline, oh, note, rows); box.append(f);
            function put(nums, says) {
                if (!nums) return; const l = at(spot).filter(e => nums.has(e.id)); if (!l.length) return;
                for (const e of l) { const a = all.find(y => y.id === e.id); a.order = nums.get(e.id); } draw(); x.write(l.map(e => ({ book: e.book, uid: e.uid, order: nums.get(e.id), was: e.order })), says);
            }
            const move = (id, before) => { focus = id; put(O.loreMove(at(spot), [id], before), Tx('Moved.')); };
            function draw() {
                fresh(); const spots = [...new Set(all.filter(e => e.book === x.book() || e.spot === spot).map(e => e.spot))].sort(), l = at(spot), ties = O.loreTies(l), books = new Set(l.map(e => e.book));
                pick.replaceChildren(...spots.map(s => { const o = el('option', '', `${placeName(s)} (${at(s).length})`); o.value = s; o.selected = s === spot; return o; }));
                note.textContent = l.length < 2 ? Tx('Only one entry goes there.') : ties.size ? Tx('{x} of these share a number. Which one stands first is chance: it depends on what comes up.', { x: ties.size === l.length ? Tx('All') : ties.size }) : Tx('From top to bottom, as the AI reads them.'); number.hidden = !ties.size;
                const had = rows.contains(rows.getRootNode().activeElement);
                rows.replaceChildren(...l.map((e, i) => {
                    const r = el('div', `o${ties.has(e.id) ? ' tie' : ''}${same(e, { book: x.book(), uid: x.chosen() }) ? ' here' : ''}`), g = el('span', 'grip'), t = el('div', 't'), num = el('span', 'n', String(e.order)); r.dataset.id = e.id; r.dataset.guide = 'ui-plus-lore'; r.tabIndex = -1; r.setAttribute('role', 'listitem'); r.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown'); r.title = Tx('Drag it, or Alt+↑ ↓');
                    t.append(el('b', '', e.name)); if (books.size > 1 || e.book !== x.book()) t.append(el('small', '', e.book)); num.title = Tx("SillyTavern's number for it (Order)"); r.append(g, el('i', `dot ${e.kind}`), t, num);
                    r.addEventListener('pointerdown', p => drag(p, r, e)); r.addEventListener('keydown', k => key(k, i, l)); return r;
                }));
                const to = [...rows.children].find(r => r.dataset.id === focus) || rows.querySelector('.here') || rows.firstChild; if (to) { to.tabIndex = 0; if (had || focus) to.focus({ preventScroll: true }); } focus = null;
            }
            function key(k, i, l) {
                if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k.key) || k.ctrlKey || k.shiftKey || k.metaKey) return; k.preventDefault(); k.stopPropagation();
                if (k.altKey) { if (k.key === 'ArrowUp' && i > 0) move(l[i].id, l[i - 1].id); else if (k.key === 'ArrowDown' && i < l.length - 1) move(l[i].id, l[i + 2]?.id ?? null); return; }
                const to = rows.children[k.key === 'Home' ? 0 : k.key === 'End' ? l.length - 1 : i + (k.key === 'ArrowUp' ? -1 : 1)]; if (to) { for (const r of rows.children) r.tabIndex = r === to ? 0 : -1; to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
            }
            function drag(p, r, e) {
                if (p.button || (p.pointerType === 'touch' && !p.target.closest('.grip'))) return; const sc = x.scroller(), y0 = p.clientY; let y = y0, on = false, to, over = null;
                const clear = () => { over?.classList.remove('before', 'after'); over = null; };
                const look = () => { clear(); to = undefined; const l = [...rows.children], k = l.findIndex(n => { const b = n.getBoundingClientRect(); return y < b.top + b.height / 2; }); over = k < 0 ? l.at(-1) : l[k]; over.classList.add(k < 0 ? 'after' : 'before'); to = k < 0 ? null : l[k].dataset.id; if (to === e.id) to = l[k + 1]?.dataset.id ?? null; };
                const timer = setInterval(() => { if (!on) return; const b = sc.getBoundingClientRect(), d = y < b.top + 60 ? -12 : y > b.bottom - 50 ? 12 : 0; if (d) { sc.scrollBy(0, d); look(); } }, 30);
                const go = m => { y = m.clientY; if (!on) { if (Math.abs(y - y0) < 5) return; on = true; r.classList.add('drag'); try { r.setPointerCapture(p.pointerId); } catch { /* already up */ } } look(); };
                const end = m => { clearInterval(timer); for (const t of ['pointermove', 'pointerup', 'pointercancel']) window.removeEventListener(t, t === 'pointermove' ? go : end, true); r.classList.remove('drag'); clear(); if (on && m.type === 'pointerup' && to !== undefined) move(e.id, to); };
                window.addEventListener('pointermove', go, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true); if (p.target.closest('.grip')) p.preventDefault();
            }
            load().then(ok => { if (!ok || !box.isConnected) return; if (!spot || !at(spot).length) { const n = new Map(); for (const e of all) if (e.book === x.book()) n.set(e.spot, (n.get(e.spot) || 0) + 1); spot = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; } if (spot) draw(); else note.textContent = Tx('No entry is on.'); });
            return { sync() { if (all.length && spot && !rows.querySelector('.drag')) load().then(ok => { if (ok && box.isConnected) draw(); }); } };
        }
        return { stand, list };
    };
    kit.loreOrder.CSS = CSS;
})();
