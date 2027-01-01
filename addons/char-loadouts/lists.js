// A field with a list of what there is: it scrolls, and what is typed searches it. (The browser's own list, a datalist, can't be
// scrolled with the wheel in the app, and it takes the keys while it is open.) Typed text that isn't in the list stays allowed.
// many: several, with commas between them; a click adds one or takes it away.
(function () {
    'use strict';
    const plain = v => String(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    let count = 0;

    window.pickList = function (input, { many = false } = {}) {
        const id = 'pick' + (++count);
        let items = [], box = null, rows = [], at = -1;
        const cut = () => (many ? input.value.lastIndexOf(',') + 1 : 0);
        const chosen = () => (many ? input.value.split(',').map(v => v.trim()).filter(Boolean) : [input.value.trim()]);

        function close() {
            box?.remove();
            box = null; rows = []; at = -1;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
        }
        function mark(i, show = true) {
            rows[at]?.e.classList.remove('at');
            at = i;
            const e = rows[at]?.e;
            if (!e) { input.removeAttribute('aria-activedescendant'); return; }
            e.classList.add('at');
            input.setAttribute('aria-activedescendant', e.id);
            if (show) e.scrollIntoView({ block: 'nearest' });
        }
        function place() {
            const r = input.getBoundingClientRect(), below = innerHeight - r.bottom - 10, above = r.top - 10, up = below < 160 && above > below;
            box.style.left = r.left + 'px';
            box.style.width = r.width + 'px';
            box.style.maxHeight = Math.max(90, Math.min(280, up ? above : below)) + 'px';
            box.style.top = up ? '' : r.bottom + 3 + 'px';
            box.style.bottom = up ? innerHeight - r.top + 3 + 'px' : '';
        }
        // all: everything, whatever the field holds (it was just opened)
        function fill(all) {
            const words = all ? [] : plain(input.value.slice(cut())).split(' ').filter(Boolean), have = new Set(chosen());
            // (names that begin like what is typed first)
            const first = words.join(' '), fits = items.filter(x => words.every(w => x.plain.includes(w))), found = [...fits.filter(x => x.plain.startsWith(first)), ...fits.filter(x => !x.plain.startsWith(first))];
            box.textContent = '';
            rows = []; at = -1;
            for (const x of found) {
                const e = document.createElement('div');
                e.className = 'pick-row';
                e.id = id + '-' + rows.length;
                e.setAttribute('role', 'option');
                e.setAttribute('aria-selected', String(have.has(x.value)));
                const name = document.createElement('span');
                name.textContent = x.text;
                e.append(name);
                if (x.text !== x.value) { const s = document.createElement('small'); s.textContent = x.value; e.append(s); }
                rows.push({ e, x });
                box.append(e);
            }
            if (!found.length) close();
            else { mark(words.length ? 0 : found.findIndex(x => have.has(x.value))); place(); }
        }
        function open(all) {
            if (!items.length) return;
            if (!box) {
                box = document.createElement('div');
                box.className = 'pick-list';
                box.id = id;
                box.setAttribute('role', 'listbox');
                if (many) box.setAttribute('aria-multiselectable', 'true');
                box.addEventListener('mousedown', e => e.preventDefault()); // (the field keeps the focus)
                box.addEventListener('pointermove', e => { const i = rows.findIndex(r => r.e === e.target.closest('.pick-row')); if (i >= 0 && i !== at) mark(i, false); });
                box.addEventListener('click', e => { const r = rows.find(y => y.e === e.target.closest('.pick-row')); if (r) take(r.x); });
                // (on top of an open dialog, inside it)
                (input.closest('.modal-backdrop') || document.body).append(box);
                input.setAttribute('aria-expanded', 'true');
            }
            fill(all);
        }
        function take(x) {
            if (!many) { input.value = x.value; close(); input.dispatchEvent(new Event('change', { bubbles: true })); return; }
            const whole = new Set(items.map(y => y.value)), part = input.value.slice(cut()).trim();
            // (the word that was searched for goes, a whole one stays)
            const list = chosen().filter((v, i, l) => !(i === l.length - 1 && v === part && !whole.has(v))), i = list.indexOf(x.value);
            if (i >= 0) list.splice(i, 1); else list.push(x.value);
            input.value = list.length ? list.join(', ') + ', ' : '';
            const top = box.scrollTop;
            fill(true);
            if (box) { box.scrollTop = top; mark(rows.findIndex(r => r.x === x), false); }
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }

        for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', id], ['aria-expanded', 'false'], ['autocomplete', 'off']]) input.setAttribute(k, v);
        input.addEventListener('pointerdown', () => { if (box) close(); else setTimeout(() => open(true)); });
        input.addEventListener('input', e => { if (e.isTrusted || e.data != null) open(false); });
        input.addEventListener('blur', () => { close(); if (many) input.value = chosen().join(', '); });
        input.addEventListener('keydown', e => {
            if (e.isComposing) return;
            const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
            if (step) { e.preventDefault(); if (!box) open(true); else mark(at < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + step))); }
            else if (e.key === 'Enter' && box && rows[at]) { e.preventDefault(); take(rows[at].x); }
            else if (e.key === 'Escape' && box) { e.preventDefault(); e.stopPropagation(); close(); }
        });
        addEventListener('resize', () => box && place());
        document.addEventListener('scroll', e => { if (box && e.target !== box) place(); }, true);

        // values: texts, or { value, text }
        return { set(values) { items = (values || []).map(v => (typeof v === 'object' ? v : { value: v, text: v })).map(v => ({ value: String(v.value), text: String(v.text || v.value), plain: plain(v.text + ' ' + v.value) })); if (box) close(); } };
    };
})();
