// page/promptrivals.js — prompts that don't go together (Batch 56): the question at the switch, the sign in the list, the choice in the
// menu and the hint. A part of page/prompteditor.js; the rules are in shared/promptrivals.js.
(() => {
    const kit = window.__stDesktopPageKit, V = window.__stDesktopPromptRivals;
    if (!kit || !V || kit.promptRivals) return;

    kit.promptRivals = api => {
        const { el, btn, icon, act, say, prompts, order, promptOf } = api;
        const ext = () => api.settings()?.extensions || {}, keep = next => { api.settings().extensions = next; };
        const groups = () => V.rivalGroups(ext(), prompts());
        const name = id => `“${api.plainName(promptOf(id))}”`;
        const names = ids => (ids.length > 3 ? `${ids.slice(0, 2).map(name).join(', ')} and ${ids.length - 2} more` : ids.length > 1 ? `${ids.slice(0, -1).map(name).join(', ')} and ${name(ids.at(-1))}` : name(ids[0]));
        const goes = ids => (ids.length === 1 ? 'goes' : 'go');
        let now = new Map(), hinted = new Set();

        // ---- The question ----
        const clash = (ids, chosen = ids) => (ids.length ? V.clash(ids, order(), groups(), ext(), chosen) : null);
        // → { off, skip }: what goes off for it, and which of them stay off after all. null: nothing is switched.
        function ask(c, ids, from, chosen = ids) {
            if (c.auto && !c.extra.length) return Promise.resolve({ off: c.off, skip: [], quiet: true });
            return new Promise(done => {
                const one = ids.length === 1 && !c.extra.length, rest = chosen.filter(id => !c.extra.includes(id));
                const why = c.message || (c.group?.name ? `Only one of “${c.group.name}” at a time.` : '');
                api.menu([
                    { note: one ? `${name(ids[0])} doesn't go with ${names(c.off)}, which ${c.off.length === 1 ? 'is' : 'are'} on.` : c.off.length ? `Not all of these go with ${names(c.off)}.` : 'Not all of these go together.' },
                    why && { note: why },
                    one ? ['Switch over', () => done({ off: c.off, skip: [] }), { small: `${c.off.length === 1 ? name(c.off[0]) : c.off.length} ${goes(c.off)} off` }] : ['Only one of each', () => done({ off: c.off, skip: c.extra }), { small: `${rest.length} on` }],
                    [one ? 'Keep both on' : 'All of them', () => done({ off: [], skip: [] })],
                    one && c.group && (c.group.by === 'you' || c.group.name) && ['Always switch over', () => done({ off: c.off, skip: [], also: () => keep(V.setAuto(ext(), c.group, true)) }), { small: 'no question' }],
                    ['Cancel', () => done(null)],
                ], from, api.rowOf(from), () => setTimeout(() => done(null), 0));
            });
        }
        const said = (ids, off) => (off.length ? `${names(off)} ${goes(off)} off: only one at a time.` : '');

        // ---- Two that are on although they don't go together ----
        function look() { now = V.together(order(), groups(), ext()); return now; }
        function sign(id) {
            const with_ = now.get(id); if (!with_?.length) return null;
            const b = btn('clash', undefined, 'ui-plus-pe-rivals', e => {
                e.stopPropagation();
                api.menu([
                    { note: `${names(with_)} ${with_.length === 1 ? 'is' : 'are'} on, too. Only one of them should be.` },
                    ['Only this one', () => act(() => { for (const o of order()) if (with_.includes(o.identifier)) o.enabled = false; }, said([id], with_))],
                    ['They go together', () => act(() => { let x = ext(); const g = groups(); for (const w of with_) x = V.setTogether(x, id, w, g); keep(x); }, `Noted: ${names([id, ...with_])} go together.`)],
                ], b, id);
            }, `${names(with_)} ${with_.length === 1 ? 'is' : 'are'} on, too, although only one of them should be`);
            b.append(icon('fa-triangle-exclamation'));
            return b;
        }

        // ---- The menu ----
        const known = ids => { const g = groups(); return ids.every((a, i) => ids.slice(i + 1).every(b => V.rivalsOf(a, g, ext()).includes(b))); };
        const real = ids => ids.filter(id => promptOf(id) && api.canToggle(promptOf(id)));
        function mark(ids, off = []) {
            return act(() => { keep(V.setApart(ext(), ids)); for (const o of order()) if (off.includes(o.identifier)) o.enabled = false; }, ids.length === 2 ? `${name(ids[0])} and ${name(ids[1])}: only one at a time.` : `Only one of these ${ids.length} at a time.`);
        }
        function items(ids, from) {
            const list = real(ids); if (!list.length || list.length !== ids.length) return [];
            if (list.length === 1) { const n = V.rivalsOf(list[0], groups(), ext()).length; return [['Not together with…', () => pick(list[0], from), { small: n ? String(n) : '', off: api.readOnly() }]]; }
            return [known(list) ? ['May be on together', () => act(() => { let x = ext(); const g = groups(); list.forEach((a, i) => list.slice(i + 1).forEach(b => { x = V.setTogether(x, a, b, g); })); keep(x); }, 'They may be on together.'), { off: api.readOnly() }] : ['Only one of these at a time', () => mark(list), { off: api.readOnly() }]];
        }
        // All prompts with a tick: those that don't go with this one. It stays open while one ticks.
        function pick(id, from) {
            const box = el('div', 'pick'), find = el('input'), rows = el('div', 'rows'), auto = el('div');
            find.type = 'text'; find.placeholder = 'Find a prompt'; find.setAttribute('aria-label', 'Find a prompt'); find.dataset.guide = 'ui-plus-pe-rivals';
            const first = new Set(V.rivalsOf(id, groups(), ext())), all = order().map(o => o.identifier).filter(x => x !== id && real([x]).length), kind = new Map(all.map(x => [x, V.alike(promptOf(id), promptOf(x))]));
            all.sort((a, b) => (first.has(b) - first.has(a)) || (!!kind.get(b) - !!kind.get(a)));
            const draw = () => {
                const g = groups(), mine = new Set(V.rivalsOf(id, g, ext())), q = find.value.trim().toLowerCase();
                const shown = all.filter(x => !q || api.plainName(promptOf(x)).toLowerCase().includes(q));
                rows.replaceChildren(...shown.map(x => {
                    const yes = mine.has(x), written = g.find(h => h.by === 'text' && h.ids.includes(id) && h.ids.includes(x)), b = btn('item', undefined, 'ui-plus-pe-rivals', () => {
                        act(() => keep(yes ? V.setTogether(ext(), id, x, groups()) : V.setApart(ext(), [id, x])));
                        draw(); rows.querySelector(`[data-id="${CSS.escape(x)}"]`)?.focus({ preventScroll: true });
                    });
                    b.dataset.id = x; b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', String(yes));
                    b.append(el('span', '', api.plainName(promptOf(x)))); const more = written ? 'by the maker' : kind.get(x) && !yes ? 'looks alike' : ''; if (more) b.append(el('small', '', more));
                    if (yes) b.append(icon('fa-check'));
                    return b;
                }));
                if (!shown.length) rows.append(el('p', '', 'Nothing found.'));
                const of = g.filter(h => h.ids.includes(id) && (h.by === 'you' || h.name));
                auto.replaceChildren(...(of.length ? [el('hr'), (() => { const yes = of.every(h => h.auto), b = btn('item', undefined, 'ui-plus-pe-rivals', () => { act(() => { let x = ext(); for (const h of of) x = V.setAuto(x, h, !yes); keep(x); }); draw(); auto.querySelector('.item')?.focus(); }); b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', String(yes)); b.append(el('span', '', 'Switch over without a question')); if (yes) b.append(icon('fa-check')); return b; })()] : []));
            };
            find.addEventListener('input', draw); find.addEventListener('keydown', e => { if (e.key !== 'Escape' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') e.stopPropagation(); });
            draw(); box.append(find, rows, auto);
            api.menu([{ note: `${name(id)} is not on together with:` }, { node: box }], from, id);
        }

        // ---- Look alike, both on, and nobody has said anything about them ----
        function hint(ids) {
            if (ids.length !== 1 || api.readOnly()) return;
            const id = ids[0], preset = api.preset();
            setTimeout(() => {
                if (api.preset() !== preset || api.busy() || !order().some(o => o.identifier === id && o.enabled)) return;
                const h = V.hintFor(id, prompts(), order(), groups(), ext()), key = h && [preset, ...[id, h.id].sort()].join('\n');
                if (!h || hinted.has(key)) return;
                hinted.add(key);
                say(`${name(id)} and ${name(h.id)} ${h.why === 'variable' ? 'set the same thing' : 'look alike'}, and both are on.`, [['Only this one', () => mark([h.id, id], [h.id])], ['They go together', () => act(() => keep(V.setFine(ext(), id, h.id)), 'Noted: they go together.')]]);
            }, 350);
        }
        return { clash, ask, said, look, now: () => now, sign, items, pick, mark, hint, groups };
    };
})();
