// page/loreentry.js — what stands beside the list of a lorebook (Batch 33): one entry, several at once, titles for those without.
// Goes into the page with page/plus.js, before page/lore.js, which calls kit.loreEntry() and does the writing. The rules are in
// shared/lore.js. What isn't here is in SillyTavern's own form: "More for this entry".
(() => {
    const kit = window.__stDesktopPageKit, L = window.__stDesktopLore;
    if (!kit || kit.loreEntry || !L) return;

    const CSS = `
        .form { display: flex; flex-direction: column; gap: 14px; padding: 4px 3px 12px; min-width: 0; } .form label > span, .form .lab { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 4px; font-size: 0.87em; opacity: 0.82; }
        .ttl { display: flex; align-items: flex-start; gap: 11px; } .ttl .sw { margin-top: 13px; } .form .title { flex: 1 1 auto; width: auto; min-height: 0; padding: 7px 11px; resize: none; field-sizing: content; overflow-wrap: anywhere; font-size: 1.15em; font-weight: 600; } .form.off .title { opacity: 0.6; }
        .seg { display: flex; flex-wrap: wrap; gap: 5px; } .seg button { display: flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 9px; font-size: 0.95em; border-radius: 9px; background: var(--soft); } .seg button:hover { background: color-mix(in srgb, var(--fg) 17%, transparent); } .seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--hi) 20%, transparent); box-shadow: inset 0 0 0 1px var(--hi); }
        .kbox { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-height: 168px; overflow-y: auto; padding: 6px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); cursor: text; } .kbox:focus-within { border-color: var(--hi); }
        .key { display: inline-flex; max-width: 100%; border-radius: 7px; background: color-mix(in srgb, var(--fg) 12%, transparent); } .key button { min-height: 28px; } .kt { padding: 2px 3px 2px 10px; overflow-wrap: anywhere; text-align: start; cursor: text; } .kx { flex: 0 0 26px; border-radius: 7px; text-align: center; opacity: 0.82; } .kx:hover { opacity: 1; background: color-mix(in srgb, var(--fg) 14%, transparent); }
        .kin { flex: 1 1 110px; min-width: 90px; height: 28px; padding: 0 6px; border: 0; background: none; color: inherit; font: inherit; outline: none; }
        .words { flex: 1 1 auto; display: flex; flex-direction: column; } .form .text { flex: 1 1 auto; min-height: max(230px, 30vh); padding: 11px 13px; line-height: 1.55; }
        .row { display: flex; flex-wrap: wrap; gap: 10px 12px; } .row label { flex: 0 1 auto; } .row label:first-child { flex: 1 1 150px; min-width: 0; } .row select { width: 100%; max-width: none; } .form input[type="number"] { width: 76px; height: 38px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); color: inherit; font: inherit; } .form input[type="number"]:focus { outline: none; border-color: var(--hi); }
        .whole { align-self: flex-start; } .also { margin: -8px 3px 0; font-size: 0.87em; opacity: 0.82; } .form h3 { margin: 6px 0 0; font-size: 1.15em; font-weight: 600; } .form p { margin: -8px 0 0; font-size: 0.9em; opacity: 0.82; }
        .acts { display: flex; flex-wrap: wrap; gap: 7px; } .danger { color: #e8776f; }
        .tl input[type="checkbox"] { accent-color: var(--hi); } .tl { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 1px 10px; padding: 5px 3px; content-visibility: auto; contain-intrinsic-size: auto 66px; } .tl input[type="text"] { width: 100%; height: 34px; padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px; background: color-mix(in srgb, var(--fg) 4%, transparent); color: inherit; font: inherit; } .tl input[type="text"]:focus { outline: none; border-color: var(--hi); } .tl small { grid-column: 2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.82; font-size: 0.84em; } .tl:has(input[type="checkbox"]:not(:checked)) input[type="text"] { opacity: 0.45; }
        .go { position: sticky; bottom: 0; padding: 9px 0; background: var(--back); } .go .btn { background: var(--hi); color: oklch(from var(--hi) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; } .go .btn:disabled { opacity: 0.45; }
    `;

    // x: what page/lore.js gives: { el, button, guide, split(text): keywords, entry(): the open one or null, apply(entries, patch), whole(): SillyTavern's form }
    kit.loreEntry = x => {
        const { el, button } = x, mark = n => { n.dataset.guide = x.guide; return n; };
        const labelled = (text, input) => { const l = el('label'); l.append(el('span', '', text), mark(input)); return l; };

        // Only a number that can be is written; leaving the field shows what holds
        function number(text, { min = 0, max = 1e6, title = '', late = false }, get, put) {
            const i = el('input'); i.type = 'number'; i.min = min; i.max = max; if (title) i.title = title;
            const write = () => { const v = i.value.trim() === '' ? NaN : Number(i.value); if (Number.isFinite(v) && v !== get()) put(Math.min(max, Math.max(min, v))); };
            const sync = () => { const v = get(); if (i.getRootNode().activeElement === i && i.value !== '') return; i.value = v ?? ''; i.placeholder = v === undefined ? Tx('Different') : ''; };
            i.addEventListener(late ? 'change' : 'input', write); i.addEventListener('blur', () => setTimeout(sync, 0)); sync();
            return { node: labelled(text, i), sync };
        }
        function place(get, put) {
            const s = el('select'), sync = () => { const v = get(), all = v === undefined ? [['', Tx('Different')], ...L.PLACES] : L.PLACES; s.replaceChildren(...all.map(([id, text]) => { const o = el('option', '', text); o.value = id; o.selected = id === (v ?? ''); return o; })); };
            s.addEventListener('change', () => { if (s.value) put(s.value); }); sync();
            // (a picture of where that is: page/settingpics.js)
            const node = labelled(Tx('Place'), s), pic = () => { node.dataset.picAt = s.value; node.dataset.picDepth = String(x.entry()?.depth ?? 4); }; node.dataset.stdeskPic = 'lore-place'; for (const t of ['pointerenter', 'focusin', 'change', 'input']) node.addEventListener(t, pic, true); pic();
            return { node, sync };
        }
        function kind(get, put) {
            const box = el('div', 'seg'), sync = () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.id === get())); }; box.setAttribute('role', 'group'); box.setAttribute('aria-label', Tx('When it comes'));
            for (const [id, text] of Object.entries(L.KINDS)) { const b = button('', '', () => put(id)); b.dataset.id = id; b.append(el('i', `dot ${id}`), el('span', '', text)); box.append(b); }
            sync(); return { node: box, sync };
        }
        // Keywords as chips: Enter or a comma makes one, a click changes one, Backspace takes the last one back
        function keywords(get, put) {
            const wrap = el('div'), box = el('div', 'kbox'), i = mark(el('input', 'kin')); let slot = null, busy = false, shown = '';
            i.type = 'text'; i.setAttribute('aria-label', Tx('New keyword')); i.autocomplete = 'off'; i.spellcheck = false; wrap.append(el('div', 'lab', Tx('Keywords')), box);
            function draw(focus = false) {
                busy = true; const l = get(); shown = JSON.stringify(l); i.placeholder = l.length ? '' : Tx('Words that bring it');
                const chips = l.map((k, n) => { if (n === slot) return i; const c = el('span', 'key'); c.append(button('kt', k, () => take(n), Tx('Change it')), button('kx', '×', () => { done(); put(get().filter(y => y !== k)); draw(true); }, Tx('Remove “{k}”', { k }))); return c; });
                box.replaceChildren(...(slot === null ? [...chips, i] : chips)); busy = false; if (focus) i.focus({ preventScroll: true });
            }
            // What stands in the field becomes keywords, at the place it came from
            function done() {
                if (slot === null && !i.value.trim()) { i.value = ''; return; }
                const l = [...get()], made = x.split(i.value); if (slot === null) l.push(...made); else l.splice(slot, 1, ...made); slot = null; i.value = ''; put([...new Set(l)]);
            }
            function take(n) { const k = get()[n]; done(); slot = get().indexOf(k); if (slot < 0) { slot = null; draw(true); return; } i.value = k; draw(true); i.select(); }
            const leave = () => { if (slot === null && !i.value) return false; slot = null; i.value = ''; draw(true); return true; };
            i.addEventListener('keydown', e => {
                if (e.isComposing) return;
                if (e.key === 'Enter' || (e.key === ',' && !i.value.trim().startsWith('/'))) { e.preventDefault(); done(); draw(true); }
                else if (e.key === 'Backspace' && !i.value && slot === null && get().length) { e.preventDefault(); take(get().length - 1); }
            });
            i.addEventListener('paste', e => { const t = e.clipboardData?.getData('text/plain') || ''; if (!/[,\r\n]/.test(t) || i.value.trim()) return; e.preventDefault(); i.value = t.trim().replace(/\s*[\r\n]+\s*/g, ', '); done(); draw(true); });
            i.addEventListener('blur', () => { if (busy) return; setTimeout(() => { if (!i.isConnected || i.getRootNode().activeElement === i) return; if (slot !== null || i.value.trim()) { done(); draw(); } }, 0); });
            box.addEventListener('pointerdown', e => { if (e.target === box) { e.preventDefault(); i.focus(); } }); draw();
            return { node: wrap, leave, done, sync: () => { if (JSON.stringify(get()) !== shown && slot === null) draw(i.getRootNode().activeElement === i); } };
        }

        // ---- One entry ----
        function one(box) {
            const uid = x.entry()?.uid, e = () => { const y = x.entry(); return y && y.uid === uid ? y : null; }, set = patch => { if (e()) x.apply([e()], patch); }, f = el('div', 'form'), ttl = el('div', 'ttl'), sw = mark(el('input', 'sw')), title = mark(el('textarea', 'title')), size = el('span'), words = el('label', 'words'), lab = el('span', '', Tx('Text')), text = mark(el('textarea', 'text')), row = el('div', 'row'), also = el('div', 'also');
            sw.type = 'checkbox'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', Tx('On')); sw.addEventListener('change', () => { set({ disable: !sw.checked }); look(); });
            title.rows = 1; title.setAttribute('aria-label', Tx('Title')); title.addEventListener('input', () => { if (/[\r\n]/.test(title.value)) title.value = title.value.replace(/\s*[\r\n]+\s*/g, ' '); set({ comment: title.value }); }); title.addEventListener('keydown', k => { if (k.key === 'Enter' && !k.isComposing) { k.preventDefault(); text.focus(); } });
            text.addEventListener('input', () => { set({ content: text.value }); look(); }); lab.append(size); words.append(lab, text);
            const k = kind(() => L.kindOf(e() || {}), v => { set({ constant: v === 'always', vectorized: v === 'meaning' }); sync(); }), keys = keywords(() => e()?.key || [], l => { set({ key: l }); look(); });
            const stand = x.order?.stand(e, () => x.arrange(e())); // (where it stands there, in words: page/loreorder.js)
            const where = place(() => L.placeOf(e()), v => { set(L.placed(v)); sync(); }), deep = number(Tx('Messages from the end'), { max: 1000, title: Tx('0: after the last message') }, () => Number(e()?.depth ?? 4), v => { set({ depth: v }); stand?.sync(); }), order = number(Tx('Order'), { min: -1e6, title: Tx('Higher numbers stand further down') }, () => Number(e()?.order) || 0, v => { set({ order: v }); stand?.sync(); }), chance = number(Tx('Chance %'), { max: 100, title: Tx('How often it comes when it could') }, () => L.chanceOf(e()), v => set({ probability: v, useProbability: true }));
            function look() {
                const y = e(); if (!y) return; f.classList.toggle('off', !!y.disable); sw.checked = !y.disable; title.placeholder = y.key?.join(', ') || Tx('Title'); size.textContent = Tx('about {size} tokens', { size: L.sizeOf(y) });
                keys.node.hidden = L.kindOf(y) === 'always' && !y.key?.length; deep.node.hidden = Number(y.position) !== 4; const l = L.extras(y); also.textContent = l.length ? Tx('Also set: {l}.', { l: l.join('; ') }) : ''; also.hidden = !l.length; stand?.sync();
            }
            // Written by another hand: what is new comes in, the cursor stays
            function sync() { const y = e(); if (!y) return; for (const [i, v] of [[title, y.comment], [text, y.content]]) if (i.value !== String(v ?? '')) { const at = [i.selectionStart, i.selectionEnd]; i.value = String(v ?? ''); if (i.getRootNode().activeElement === i) i.setSelectionRange(...at); } for (const p of [k, keys, where, deep, order, chance]) p.sync(); look(); }
            ttl.append(sw, title); row.append(where.node, deep.node, order.node, chance.node); f.append(ttl, k.node, keys.node, words, row, ...(stand ? [stand.node] : []), button('btn whole', Tx('More for this entry'), x.whole), also); box.append(f); sync();
            return { sync, escape: () => !!f.getRootNode().activeElement?.matches?.('.kin') && keys.leave(), leave: keys.done, focus(what) { const i = what === 'title' ? title : text; i.focus({ preventScroll: true }); if (what === 'title') i.select(); } };
        }

        // ---- Several at once ---- o: { list(): the entries, one word for each thing one can do }
        function several(box, o) {
            const l = o.list(), f = el('div', 'form'), n = l.length, acts = el('div', 'acts'), more = el('div', 'acts'), row = el('div', 'row'), act = (text, run, cls = '') => { const b = button(`btn ${cls}`, text, run); b.disabled = !n; return b; };
            f.append(el('h3', '', n === 1 ? Tx('1 entry chosen') : Tx('{count} entries chosen', { count: n || Tx('No') }))); if (n < 2) f.append(el('p', '', Tx('Click the entries to choose. Shift+click takes all in between.')));
            const same = get => () => L.common(o.list(), get), set = (patch, says) => { o.set(patch, says); sync(); };
            const k = kind(same(L.kindOf), v => set({ constant: v === 'always', vectorized: v === 'meaning' }, L.KINDS[v])), where = place(same(L.placeOf), v => set(L.placed(v), L.PLACES.find(p => p[0] === v)[1])), deep = number(Tx('Messages from the end'), { max: 1000, late: true }, same(e => Number(e.depth ?? 4)), v => set({ depth: v }, Tx('{count} messages from the end', { count: v }))), order = number(Tx('Order'), { min: -1e6, late: true, title: Tx('Higher numbers stand further down') }, same(e => Number(e.order) || 0), v => set({ order: v }, Tx('order {v}', { v }))), chance = number(Tx('Chance %'), { max: 100, late: true }, same(L.chanceOf), v => set({ probability: v, useProbability: true }, Tx('{v} of 100 times', { v })));
            function sync() { for (const p of [k, where, deep, order, chance]) p.sync(); deep.node.hidden = !String(L.common(o.list(), L.placeOf) ?? '').startsWith('4'); }
            acts.append(act(Tx('Switch on'), () => set({ disable: false })), act(Tx('Switch off'), () => set({ disable: true })));
            more.append(act(Tx('Duplicate'), o.copy), act(Tx('Copy to …'), b => o.send(b.currentTarget, false)), act(Tx('Move to …'), b => o.send(b.currentTarget, true))); if (l.some(e => !String(e.comment || '').trim())) more.append(act(Tx('Give titles …'), o.titles)); more.append(act(Tx('Delete'), o.remove, 'danger'));
            row.append(where.node, deep.node, order.node, chance.node); f.append(acts); if (n) f.append(k.node, row); f.append(more); box.append(f); sync(); return { sync };
        }

        // ---- Titles for those without: a look before ---- all: [{ uid, title, text }]
        function titles(box, all, give) {
            const f = el('div', 'form'), go = el('div', 'go'), rows = all.map(t => {
                const r = el('div', 'tl'), c = mark(el('input')), i = mark(el('input')); c.type = 'checkbox'; c.checked = true; c.setAttribute('aria-label', Tx('Give it: {t}', { t: t.title })); i.type = 'text'; i.value = t.title; i.setAttribute('aria-label', Tx('Title')); r.append(c, i, el('small', '', t.text)); return { r, c, i, uid: t.uid };
            }), take = () => rows.filter(r => r.c.checked && r.i.value.trim()), b = button('btn', '', () => give(take().map(r => ({ uid: r.uid, title: r.i.value.trim() })))), count = () => { const n = take().length; b.textContent = n === 1 ? Tx('Give 1 title') : Tx('Give {count} titles', { count: n }); b.disabled = !n; };
            f.append(el('h3', '', Tx('Give titles')), el('p', '', all.length ? Tx('Made from the first keyword, or from the text. Change them here, or take the tick away.') : Tx('All entries have a title, or nothing to make one from.'))); const l = el('div'); l.append(...rows.map(r => r.r)); f.append(l); if (rows.length) { go.append(b); f.append(go); }
            f.addEventListener('input', count); f.addEventListener('change', count); count(); box.append(f); return { sync() {} };
        }
        return { one, several, titles };
    };
    kit.loreEntry.CSS = CSS;
})();
