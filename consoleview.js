// consoleview.js — draws the console (Batch 60): the launcher's, and the one in the SillyTavern window (console.html).
// The rules (what belongs together, how serious, what it means) are in consolelog.js. A plain script, like that one.
//   StConsoleView.create({ box, tools, t, lang, onCounts(counts), copy(text), buttons, keys })
//     box     the list; tools: where search and filters go; buttons: elements put after them;
//             keys: where the arrows' keys are heard (without it: in the console itself)
//     → { add(lines), set(lines), clear(), focusFind(), setFilter(f), text(), last(), redraw(), counts() }
(() => {
    const R = globalThis.StConsoleLog;
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const svg = d => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); n.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d); n.append(p); return n; };
    const CHUNK = 200; // lines of an opened entry drawn as one piece, so only what is in sight costs time

    function colours(c, root = document.documentElement) { for (const [k, v] of Object.entries(R.cssOf(c))) root.style.setProperty(k, v); }

    function create({ box, tools, t, lang, onCounts, copy, buttons = [], keys = null }) {
        let log = R.createLog(), filter = 'all', words = [], open = new Set(), shut = new Set(), rows = new Map(), at = -1, unseen = 0, dirty = false, timer = 0;

        // ---- Search and filters ----
        const find = el('div', 'log-find'), input = el('input'), hitBox = el('span', 'hits'), say = el('span'), seg = el('div', 'seg'), chips = new Map();
        input.type = 'search'; input.id = 'logSearch'; input.spellcheck = false; input.placeholder = t('Find in the console'); input.setAttribute('aria-label', input.placeholder); input.title = t('Every word counts; "in quotes" as it stands. Enter: older, Shift+Enter: newer.');
        const step = (title, d, by) => { const b = el('button'); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.append(svg(d)); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => go(by)); return b; };
        say.setAttribute('role', 'status'); hitBox.hidden = true;
        hitBox.append(say, step(t('Older (Enter)'), 'm6 15 6-6 6 6', -1), step(t('Newer (Shift+Enter)'), 'm6 9 6 6 6-6', 1));
        find.append(input, hitBox);
        seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', t('What is shown'));
        for (const [f, name, title] of [['all', t('All'), t('Everything')], ['problems', t('Problems'), t('Only errors and warnings')], ['ai', t('AI'), t('Only requests to the AI and its replies')], ['app', t('App'), t('Only what this app says, without SillyTavern\'s server')]]) {
            const b = el('button', f === filter ? 'on' : '', name), n = el('i'); b.type = 'button'; b.dataset.f = f; b.title = title; b.setAttribute('aria-pressed', String(f === filter)); b.append(n);
            b.addEventListener('click', () => setFilter(f === filter ? 'all' : f)); chips.set(f, { b, n }); seg.append(b);
        }
        tools.classList.add('log-tools'); tools.append(find, seg, ...buttons);
        input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 90); });
        input.addEventListener('keydown', e => {
            if (e.isComposing) return;
            if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); if (words.join(' ') !== R.wordsOf(input.value).join(' ')) search(); else go(e.shiftKey ? 1 : -1); }
            if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); leave(); }
        });

        // Cleared: the line that was looked at stays in sight, now with everything around it.
        function leave(id = here()) { input.value = ''; words = []; shut.clear(); draw(); if (id) show(id); }
        const here = () => Number(box.querySelector('mark.now')?.closest('.log-row')?.dataset.id) || 0;
        // Into sight, and again in the next frames: what was only guessed at gets its real height as it is drawn.
        function toSight(n, times = 3) {
            const a = n.getBoundingClientRect(), b = box.getBoundingClientRect();
            if (a.top < b.top + 34 || a.top > b.bottom - 34) box.scrollTop += a.top - b.top - b.height / 2;
            if (times > 1) requestAnimationFrame(() => { if (n.isConnected) toSight(n, times - 1); });
        }
        function show(id) {
            const n = rows.get(id);
            if (!n) return;
            toSight(n); flash(n);
        }
        // One at a time: the last one is the one that is meant.
        let lit = null, litTimer = 0;
        function flash(n) {
            clearTimeout(litTimer); lit?.classList.remove('here'); lit = n; void n.offsetWidth;
            n.classList.add('here'); litTimer = setTimeout(() => n.classList.remove('here'), 1700);
        }
        function search() { const id = here(), was = words.length; words = R.wordsOf(input.value); shut.clear(); if (!words.length && was) { leave(id); return; } draw(); if (words.length) go(0); }
        // by: -1 older, 1 newer, 0 the newest
        function go(by) {
            const l = [...box.querySelectorAll('mark')]; l[at]?.classList.remove('now');
            at = !l.length ? -1 : by === 0 || at < 0 ? l.length - 1 : (at + by + l.length) % l.length;
            const m = l[at]; if (m) { m.classList.add('now'); toSight(m); }
            tell(l.length);
        }
        function tell(n = box.querySelectorAll('mark').length) {
            const on = words.length > 0; find.classList.toggle('on', on); hitBox.hidden = !on;
            // (counted from the newest, as the arrows go)
            say.textContent = !on ? '' : n ? `${at < 0 ? 1 : n - at}/${n}` : t('Nothing found');
        }
        function setFilter(f) { const id = topRow(); filter = chips.has(f) ? f : 'all'; for (const [k, { b }] of chips) { b.classList.toggle('on', k === filter); b.setAttribute('aria-pressed', String(k === filter)); } draw(); if (filter === 'all' && id && !words.length && rows.has(id)) toSight(rows.get(id)); }
        const topRow = () => { if (filter === 'all' || atEnd()) return 0; const top = box.getBoundingClientRect().top; for (const [id, n] of rows) if (n.getBoundingClientRect().bottom > top) return id; return 0; };
        function count() {
            const c = log.counts();
            for (const [k, { b, n }] of chips) { n.textContent = k === 'all' || !c[k] ? '' : c[k] > 999 ? '999+' : c[k]; b.classList.toggle('bad', k === 'problems' && c.problems > 0); }
            onCounts?.(c);
        }

        // ---- One entry ----
        const shown = e => R.fits(e, filter) && R.has(e, words);
        function marked(into, text) {
            const l = words.length ? R.hits(text, words) : [];
            let i = 0; for (const [a, b] of l) { if (a > i) into.append(text.slice(i, a)); into.append(el('mark', '', text.slice(a, b))); i = b; }
            into.append(text.slice(i)); return into;
        }
        // Names, texts and numbers of a request in their own colours
        const PIECE = /^(\s*)((?:[\w$-]+|'[^']*'|"[^"]*"):)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|\b(true|false|null|undefined|-?\d+(?:\.\d+)?)\b/g;
        function coloured(into, line) {
            let i = 0;
            for (const m of line.matchAll(PIECE)) { const text = m[2] || m[3] || m[4], from = m.index + (m[1]?.length || 0); if (from > i) into.append(line.slice(i, from)); into.append(el('span', m[2] ? 'k' : m[3] ? 's' : 'd', text)); i = from + text.length; }
            into.append(line.slice(i)); return into;
        }
        function body(e) {
            const n = el('div', 'body'), from = e.kind === 'req' || e.kind === 'res' ? 0 : 1;
            for (let i = from; i < e.lines.length; i += CHUNK) {
                const part = el('div'), lines = e.lines.slice(i, i + CHUNK);
                if (words.length || !e.kind || lines.join('').length > 60000) marked(part, lines.join('\n'));
                else lines.forEach((l, j) => { if (j) part.append('\n'); coloured(part, l); });
                n.append(part);
            }
            return n;
        }
        function act(text, title, run) { const b = el('button', '', text); b.type = 'button'; b.title = title; b.addEventListener('click', ev => { ev.stopPropagation(); run(b); }); return b; }
        function row(e) {
            const folds = e.lines.length > 1, isOpen = folds && !shut.has(e.id) && (open.has(e.id) || (words.length > 0 && !R.has({ lines: [R.title(e, t, lang).text] }, words))), n = el('div', `log-row${folds ? ' fold' : ''}${isOpen ? ' open' : ''}`), head = el('div', 'head'), { text, facts } = R.title(e, t, lang);
            const cls = e.level ? `l-${e.level}` : e.kind === 'req' || e.kind === 'res' ? 'l-ai' : e.src === 'app' ? 'l-app' : '';
            n.dataset.id = e.id;
            head.append(el('span', 'l-time', R.timeOf(e, lang)));
            if (folds) { const s = el('span', 'sign', isOpen ? '▾' : '▸'); s.setAttribute('aria-hidden', 'true'); head.append(s); }
            head.append(marked(el('span', `text ${cls}`), text));
            if (facts.length || folds) head.append(marked(el('span', 'facts'), [...facts, folds && !facts.length ? t('{n} line|{n} lines', { n: e.lines.length }) : ''].filter(Boolean).join(' · ')));
            if (e.count > 1) { const c = el('span', 'count', `×${e.count}`); c.title = t('The same line, {n} times in a row', { n: e.count }); head.append(c); }
            n.append(head);
            if (folds) {
                head.tabIndex = 0; head.setAttribute('role', 'button'); head.setAttribute('aria-expanded', String(isOpen));
                const flip = () => { if (getSelection()?.toString()) return; if (isOpen) { open.delete(e.id); if (words.length) shut.add(e.id); } else { open.add(e.id); shut.delete(e.id); } const now = row(e), top = n.getBoundingClientRect().top < box.getBoundingClientRect().top; n.replaceWith(now); rows.set(e.id, now); now.querySelector('.head').focus({ preventScroll: true }); if (top) now.scrollIntoView({ block: 'nearest' }); if (e.kind === 'req') stop = e.id; held = false; railSoon(); };
                head.addEventListener('click', flip); head.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); flip(); } });
            }
            const means = R.meaning(e, t);
            if (means) { const m = el('div', `means ${cls}`); m.append(el('span', '', means)); n.append(m); }
            if (isOpen) n.append(body(e));
            const acts = el('div', 'acts');
            if (words.length || filter !== 'all') acts.append(act(t('Show around it'), t('Shows this line with everything before and after it'), () => { if (filter !== 'all') { words = []; input.value = ''; setFilter('all'); show(e.id); } else leave(e.id); }));
            acts.append(act(t('Copy'), t('Copies this entry'), b => { copy(R.asText(e, lang)); b.textContent = t('Copied'); setTimeout(() => { b.textContent = t('Copy'); }, 1200); }));
            n.append(acts); return n;
        }

        // ---- The list ----
        const atEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        const more = el('button', 'log-more'); more.type = 'button'; more.addEventListener('click', () => toEnd());
        const seen = () => { unseen = 0; more.remove(); };
        box.addEventListener('scroll', () => { if (unseen && atEnd()) seen(); railSoon(); }, { passive: true });

        // ---- The arrows: to the very top, to the newest line, and from one request to the AI to the next ----
        // stop: the request they led to last. held: it stays where it is, also when new lines come.
        let stop = 0, held = false, jump = 0, railRaf = 0;
        const rail = el('div', 'log-rail'), arrow = (cls, title, d, run) => { const b = el('button', cls); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.append(svg(d)); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => run()); return b; };
        const railUp = arrow('up', t('Previous request to the AI (Ctrl+↑)'), 'm5 15 7-7 7 7', () => toRequest(-1)), railAi = el('span', 'l-ai', 'AI'), railDown = arrow('down', t('Next request to the AI (Ctrl+↓)'), 'm5 9 7 7 7-7', () => toRequest(1));
        const railTop = arrow('top', t('To the very top (Ctrl+Home)'), 'M5 4h14M12 20V9m-6 6 6-6 6 6', () => toStart()), railEnd = arrow('end', t('To the newest line (Ctrl+End)'), 'M5 20h14M12 4v11m-6-6 6 6 6-6', () => toEnd());
        railAi.setAttribute('aria-hidden', 'true'); rail.setAttribute('role', 'group'); rail.setAttribute('aria-label', t('Jump')); rail.hidden = true;
        rail.append(railTop, railUp, railAi, railDown, railEnd); box.classList.add('railed'); box.after(rail);
        const requests = () => { const top = box.getBoundingClientRect().top + box.clientTop; return log.all().filter(e => e.kind === 'req' && rows.has(e.id)).map(e => ({ id: e.id, top: rows.get(e.id).getBoundingClientRect().top - top })); };
        // Again in the next frames until it stands: heights that were only guessed at become real as they are drawn.
        function settle(place, done) {
            const mine = ++jump; let n = 0;
            const go = () => { if (mine !== jump) return; const was = box.scrollTop; place(); railSoon(); if (++n < 12 && (n < 4 || Math.abs(box.scrollTop - was) > 1)) requestAnimationFrame(go); else done?.(); };
            go();
        }
        const toStart = () => { stop = 0; held = false; settle(() => { box.scrollTop = 0; }); };
        const toEnd = () => { stop = 0; held = false; settle(() => { box.scrollTop = box.scrollHeight; }, () => { if (atEnd()) seen(); }); };
        function toRequest(by, focus = false) {
            const next = R.nextStop(requests(), by, { stop, end: atEnd(), height: box.clientHeight });
            if (!next) { if (by < 0) toStart(); else toEnd(); return; }
            stop = next.id; held = true; flash(rows.get(stop));
            settle(() => { const n = rows.get(next.id); if (n) box.scrollTop += n.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientTop; });
            if (focus) rows.get(stop)?.querySelector('.head').focus({ preventScroll: true });
        }
        const letGo = () => { stop = 0; held = false; jump++; };
        box.addEventListener('wheel', e => { if (!e.ctrlKey) letGo(); }, { passive: true }); box.addEventListener('pointerdown', e => { if (e.target === box) letGo(); });
        for (const n of keys ? [keys] : [box, tools, rail]) n.addEventListener('keydown', e => {
            if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.shiftKey) return;
            const typing = e.target.matches?.('input, textarea, select');
            if (!e.ctrlKey) { if (!typing && /^(?:Page(?:Up|Down)|Home|End|Arrow(?:Up|Down))$/.test(e.key)) letGo(); return; }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); toRequest(e.key === 'ArrowUp' ? -1 : 1, !typing); }
            else if (!typing && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); if (e.key === 'Home') toStart(); else toEnd(); }
        });
        // Beside the text, never over it; only when there is something to scroll.
        function drawRail() {
            railRaf = 0;
            const high = box.clientHeight, on = high > 0 && box.scrollHeight > high + 4, low = high < 150;
            rail.hidden = !on; if (!on) return;
            const ai = log.all().some(e => e.kind === 'req' && rows.has(e.id)), end = atEnd(), start = box.scrollTop < 3;
            rail.classList.toggle('low', low); box.classList.toggle('low', low); rail.style.right = `${box.offsetWidth - box.clientWidth + 5}px`;
            railUp.hidden = railDown.hidden = !ai; railAi.hidden = !ai || low;
            for (const [b, off] of [[railTop, start], [railEnd, end && !stop], [railUp, start], [railDown, end && !stop]]) { b.classList.toggle('off', off); b.setAttribute('aria-disabled', String(off)); }
        }
        const railSoon = () => { railRaf ||= requestAnimationFrame(drawRail); };
        new ResizeObserver(railSoon).observe(box);
        function draw() {
            if (document.hidden) { dirty = true; count(); return; }
            dirty = false; at = -1; rows = new Map(); seen(); letGo();
            const l = log.all().filter(shown); for (const e of l) rows.set(e.id, row(e));
            if (l.length) box.replaceChildren(...rows.values()); else nothing();
            box.scrollTop = box.scrollHeight; count(); tell(); railSoon();
        }
        function nothing() { box.replaceChildren(el('div', 'muted', words.length || filter !== 'all' ? t('Nothing here.') : t('Nothing yet.'))); }
        function add(lines) {
            const { added, changed, dropped } = log.add(lines);
            if (document.hidden) { dirty = true; count(); return; }
            const end = atEnd(), now = here();
            for (const e of dropped) { rows.get(e.id)?.remove(); rows.delete(e.id); open.delete(e.id); }
            let n = 0;
            for (const e of changed) { const was = rows.get(e.id); if (was) { const is = row(e); was.replaceWith(is); rows.set(e.id, is); } }
            for (const e of [...changed.filter(e => !rows.has(e.id)), ...added]) if (shown(e)) {
                const r = row(e); if (!rows.size) box.replaceChildren();
                // (one that fits only now, because a line was added to it, goes where it belongs)
                const after = added.includes(e) ? null : [...rows.keys()].find(id => id > e.id); if (after) rows.get(after).before(r); else if (more.isConnected) more.before(r); else box.append(r);
                rows.set(e.id, r); n++;
            }
            if (!rows.size) nothing();
            count(); railSoon();
            if (words.length) { const l = [...box.querySelectorAll('mark')], m = now && rows.get(now)?.querySelector('mark'); if (at >= l.length || !l[at]?.classList.contains('now')) { at = m ? l.indexOf(m) : -1; l[at]?.classList.add('now'); } tell(l.length); }
            if (end && !words.length && !held) { box.scrollTop = box.scrollHeight; return; }
            if (n && !atEnd()) { unseen += n; more.textContent = t('↓ {n} new line|↓ {n} new lines', { n: unseen }); box.append(more); }
        }
        document.addEventListener('visibilitychange', () => { if (!document.hidden && dirty) draw(); });

        return {
            add, setFilter, redraw: draw, counts: () => log.counts(),
            set(lines) { log = R.createLog(); open = new Set(); log.add(lines); draw(); },
            clear() { log.clear(); open = new Set(); draw(); },
            focusFind() { input.focus(); input.select(); },
            text: () => log.all().filter(shown).map(e => R.asText(e, lang)).join('\n'),
            last() { const e = log.all().at(-1); if (!e) return null; const { text, facts } = R.title(e, t, lang); return { text: [`[${R.timeOf(e, lang)}] ${text}`, ...facts].join(' · '), cls: e.level ? `l-${e.level}` : e.kind === 'req' || e.kind === 'res' ? 'l-ai' : '' }; },
            state: () => ({ filter, words, at, open: [...open], rows: rows.size, unseen, stop }),
        };
    }
    globalThis.StConsoleView = { create, colours };
})();
