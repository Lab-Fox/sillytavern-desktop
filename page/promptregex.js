// page/promptregex.js — the regexes of a preset in the prompt editor (R1). Goes into the page with
// page/prompteditor.js (pagekit.js readPart), which calls kit.promptRegex(api) for its window.
//   at a prompt      one line "2 regexes"; a click shows them with their switches
//   "All regexes"    all of the preset in the order they run: switch, drag, find, delete, sort like the prompts
// Moving, switching off or deleting a prompt never changes a regex. Which prompt a regex goes with is a guess
// (shared/promptregex.js) and only used to show and to hint. The list in SillyTavern's settings is never
// changed in place: SillyTavern can hold the same list in the saved preset, and Undo keeps the old one.
(() => {
    const kit = window.__stDesktopPageKit, X = window.__stDesktopPromptRegex;
    if (!kit || kit.promptRegex || !X) return;

    const KIND = { screen: 'On screen', ai: 'What the AI gets', both: 'On screen and what the AI gets', chat: 'The chat itself' };
    const LOOK = `
        .regex { flex: 0 1 auto; max-height: 46%; overflow-y: auto; padding: 0 16px 8px; font-size: 13px; }
        .regex .hint { padding: 2px 0 6px; opacity: 0.85; }
        .rxline { display: flex; align-items: center; gap: 12px; }
        .rxline .fold { height: 28px; padding: 0 9px; margin-left: -9px; border-radius: 7px; opacity: 0.75; display: flex; align-items: center; gap: 8px; }
        .rxline .fold:hover { opacity: 1; background: var(--soft); } .rxline .fold i { font-size: 10px; width: 10px; }
        .hot { color: var(--hot); }
        .rxall { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
        .rxtop { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 10px 12px 4px 16px; } .rxtop b { white-space: nowrap; }
        .rxsay { flex: 0 0 auto; padding: 2px 16px 8px; font-size: 13px; opacity: 0.72; }
        .rxlist { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 8px 14px; }
        .rx { border-radius: 9px; } .rx.open { background: var(--soft); }
        .rxrow { display: grid; grid-template-columns: 18px 32px minmax(0, 1fr) minmax(0, auto); align-items: center; gap: 8px; min-height: 34px; padding: 0 10px 0 4px; border-radius: 9px; }
        .regex .rxrow { grid-template-columns: 32px minmax(0, 1fr) minmax(0, auto); }
        .rxrow:hover, .rxrow:focus-within { background: var(--soft); }
        .rxrow:hover .grip { opacity: 0.45; }
        .rx.off .name, .rx.off small { opacity: 0.45; }
        .rxrow small { max-width: 190px; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rxmore { padding: 2px 12px 12px 62px; font-size: 13px; } .regex .rxmore { padding-left: 40px; }
        .rxmore span { display: block; margin: 7px 0 2px; opacity: 0.6; }
        .rxmore pre, .rxdiff pre { margin: 0; max-height: 132px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.45 Consolas, monospace; user-select: text; }
        .rxmore p { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 10px 0 0; } .rxmore p :last-child { margin-left: auto; }
        .rxdiff { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 16px 16px; font-size: 13px; }
        .rxdiff .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); } .rxdiff span { opacity: 0.6; }
        .rxgo { flex: 0 0 auto; display: flex; gap: 10px; padding: 0 16px 10px; } .rxgo button { height: 30px; padding: 0 14px; border-radius: 8px; background: var(--soft); }
    `;

    kit.promptRegex = api => {
        const { el, btn, icon } = api;
        let engine = null, st = null, ext = null;
        const keep = X.tieKeeper(), known = new Map();     // known: preset -> what each regex went with last; keyed: regex -> the name of its row
        let tied = null, keyed = new Map(), atPrompt = false, open = '', query = '', compare = null, drag = null;
        let first = null, firstOk = true;                  // the list as the window found it

        async function load() {
            try { [engine, st, ext] = await Promise.all([import('/scripts/extensions/regex/engine.js'), import('/script.js'), import('/scripts/extensions.js')]); } catch { engine = null; }
        }
        const works = () => !!engine && !ext?.extension_settings?.disabledExtensions?.includes('regex');
        const raw = () => api.settings()?.extensions?.regex_scripts;
        const list = () => { const l = works() ? raw() : null; return Array.isArray(l) ? l.filter(s => s?.id) : []; };
        function put(next) {
            const s = api.settings(), e = { ...(s?.extensions || {}) };
            if (!s || next === raw()) return;
            if (next === undefined) delete e.regex_scripts; else e.regex_scripts = next;
            s.extensions = e;
        }
        const all = () => (Array.isArray(raw()) ? raw() : []);
        const allowed = () => { try { return engine.isPresetScriptsAllowed('openai', api.preset()); } catch { return true; } };
        const nameOf = s => String(s.scriptName ?? '').trim() || 'No name';
        const count = n => `${n} regex${n === 1 ? '' : 'es'}`;

        // ---- Which prompt ----
        const texts = () => api.prompts().filter(Boolean).map(p => ({ identifier: p.identifier, marker: p.marker, content: api.body(p) }));
        function look() {
            const now = texts();
            tied = keep(list(), now);
            let last = known.get(api.preset());
            if (!last) known.set(api.preset(), last = new Map());
            X.rememberTies(last, list(), tied, now);
            const l = list(), k = X.keysOf(l); keyed = new Map(l.map((s, i) => [s, k[i]]));
            return now;
        }
        const at = id => list().filter(s => tied?.get(s.id)?.includes(id));
        const names = s => (tied?.get(s.id) || []).map(id => api.promptOf(id)).filter(Boolean).map(p => api.plainName(p));

        // ---- Changing them (each with its own step back) ----
        const change = (s, more) => api.act(() => put(all().map(x => (x === s ? { ...x, ...more } : x))));
        function remove(s) { api.act(() => { put(all().filter(x => x !== s)); open = ''; }, `“${nameOf(s)}” deleted.`); }
        const byKey = key => [...keyed].find(([, k]) => k === key)?.[0] ?? null;
        function move(s, before) {
            const next = X.moveScripts(all(), s, before);
            if (next.some((s, i) => s !== all()[i])) api.act(() => put(next));
        }
        function allow() { if (api.readOnly()) return; try { engine.allowPresetScripts('openai', api.preset()); } catch { /* it stays off */ } api.draw(); }

        // ---- One of them ----
        function one(s, { full }) {
            const key = keyed.get(s), box = el('div', `rx${s.disabled ? ' off' : ''}${open === key ? ' open' : ''}`), row = el('div', 'rxrow'), on = !s.disabled;
            box.dataset.id = key;
            const sw = btn('sw', undefined, 'ui-plus-pe-regex-switch', () => change(s, { disabled: on }));
            sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(on)); sw.setAttribute('aria-label', nameOf(s)); sw.disabled = api.readOnly();
            const name = btn('name', nameOf(s), 'ui-plus-pe-regex', () => { open = open === key ? '' : key; api.draw(); }), with_ = names(s);
            name.title = nameOf(s); name.setAttribute('aria-expanded', String(open === key));
            const small = el('small', '', full ? (with_.length > 1 ? `${with_.length} prompts` : with_[0] || '') : KIND[X.kindOf(s)]);
            small.title = full ? with_.join(', ') : '';
            if (full) { const grip = el('span', 'grip'); grip.append(icon('fa-grip-vertical')); grip.title = 'Drag to move'; row.append(grip); }
            row.append(sw, name, small); box.append(row);
            if (open === key) {
                const more = el('div', 'rxmore'), foot = el('p'), changes = el('div');
                changes.append(el('span', '', 'Changes'), KIND[X.kindOf(s)]);
                more.append(el('span', '', 'Finds'), el('pre', '', String(s.findRegex ?? '')), el('span', '', 'Puts there'), el('pre', '', String(s.replaceString ?? '') || 'Nothing'));
                if (full) more.append(changes);
                if (full) for (const id of tied?.get(s.id) || []) { const p = api.promptOf(id); if (p) foot.append(btn('hot', api.plainName(p), 'ui-plus-pe-regex', () => api.select(id))); }
                const del = btn('', 'Delete', 'ui-plus-pe-regex', () => remove(s)); del.disabled = api.readOnly();
                foot.append(del); more.append(foot); box.append(more);
            }
            return box;
        }
        // (drawn anew: the same button keeps the focus)
        function fill(into, kids) {
            const now = into.getRootNode().activeElement, id = into.contains(now) && now.closest('.rx')?.dataset.id, cls = now?.classList?.[0], nth = into.contains(now) ? [...into.querySelectorAll('button')].indexOf(now) : -1, top = into.querySelector('.rxlist')?.scrollTop, own = into.scrollTop, find = into.contains(now) && now.matches('.find') && [now.selectionStart, now.selectionEnd];
            api.swap(into, ...kids);
            into.scrollTop = own; if (top) { const l = into.querySelector('.rxlist'); if (l) l.scrollTop = top; }
            if (id && cls) into.querySelector(`.rx[data-id="${CSS.escape(id)}"] .${cls}`)?.focus({ preventScroll: true });
            if (find) { const f = into.querySelector('.find'); f?.focus({ preventScroll: true }); f?.setSelectionRange(...find); }
            if (nth >= 0 && !into.contains(into.getRootNode().activeElement)) { const b = [...into.querySelectorAll('button:not(:disabled)')]; b[Math.min(nth, b.length - 1)]?.focus({ preventScroll: true }); } // (its button is gone: the next one)
        }
        const offLine = () => { const n = el('div', 'hint', 'The regexes of this preset are off. '); const b = btn('hot', 'Switch on', 'ui-plus-pe-regexes', allow); b.disabled = api.readOnly(); n.append(b); return n; };

        // ---- At a prompt ----
        function drawAt(into, p) {
            if (!works() || !tied || p.marker || !list().length) { into.replaceChildren(); return false; }
            const now = look(), mine = at(p.identifier), off = mine.filter(s => s.disabled).length, kids = [];
            const lost = allowed() ? X.lostTies(list(), known.get(api.preset()), tied, now).filter(l => l.prompts.includes(p.identifier)) : [];
            if (lost.length > 2) kids.push(el('div', 'hint', `${lost.length} regexes look for something that is gone from this prompt.`));
            else for (const l of lost) kids.push(el('div', 'hint', `The regex “${l.name}” looks for ${l.mark}, which is gone from this prompt.`));
            if (mine.length) {
                const line = el('div', 'rxline'), fold = btn('fold', undefined, 'ui-plus-pe-regexes', () => { atPrompt = !atPrompt; api.draw(); });
                fold.setAttribute('aria-expanded', String(atPrompt));
                fold.append(icon(atPrompt ? 'fa-chevron-down' : 'fa-chevron-right'), el('span', '', count(mine.length) + (!allowed() ? ', off' : off ? `, ${off} off` : '')));
                line.append(fold); kids.push(line);
                if (atPrompt) { if (!allowed()) kids.push(offLine()); kids.push(...mine.map(s => one(s, { full: false }))); }
            }
            fill(into, kids);
            return kids.length > 0;
        }

        // ---- All of them ----
        const found = () => { const q = query.trim().toLowerCase(); return q ? list().filter(s => [nameOf(s), s.findRegex, s.replaceString, ...names(s)].some(t => String(t ?? '').toLowerCase().includes(q))) : list(); };
        function before() {
            const n = t => { try { return engine.getScriptsByType(t, { allowedOnly: true }).filter(s => s && !s.disabled).length; } catch { return 0; } };
            const g = n(engine.SCRIPT_TYPES.GLOBAL), c = api.group() ? 0 : n(engine.SCRIPT_TYPES.SCOPED);
            return [g && `after ${g} for all chats`, c && `before ${c} of the character`].filter(Boolean).join(', ');
        }
        function drawAll(into) {
            look();
            if (compare) { drawCompare(into); return; }
            const top = el('div', 'rxtop'), find = el('input', 'find'), say = el('div', 'rxsay'), box = el('div', 'rxlist'), rows = found(), others = before();
            find.type = 'text'; find.placeholder = 'Find'; find.value = query; find.dataset.guide = 'ui-plus-pe-regexes'; find.setAttribute('aria-label', 'Find a regex');
            // (while a word is put together from several keys the field must stay)
            const search = e => { if (e.isComposing) return; query = find.value; drawAll(into); };
            find.addEventListener('input', search); find.addEventListener('compositionend', () => search({}));
            const more = btn('ico', undefined, 'ui-plus-pe-regexes', e => { if (!api.closeMenu()) api.openMenu([['Sort like the prompts', sort, { off: api.readOnly() || !unsorted() }]], null, e.currentTarget); }, 'More for the regexes');
            more.append(icon('fa-ellipsis'));
            top.append(el('b', '', count(list().length)), find, more);
            if (!allowed() && list().length) say.append(offLine()); else say.textContent = `They run from top to bottom${others ? `, ${others}` : ''}.`;
            box.append(...rows.map(s => one(s, { full: true })));
            if (!rows.length) box.append(el('div', 'empty', query.trim() ? 'Nothing found.' : 'This preset has none.'));
            box.addEventListener('pointerdown', dragStart); box.addEventListener('pointermove', dragMove); box.addEventListener('pointerup', e => dragEnd(e, true)); box.addEventListener('pointercancel', e => dragEnd(e, false));
            box.addEventListener('keydown', e => {
                const id = e.target.closest?.('.rx')?.dataset.id;
                if (!e.altKey || !id || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || api.readOnly()) return;
                e.preventDefault(); e.stopPropagation();
                const l = found(), i = l.indexOf(byKey(id));
                if (e.key === 'ArrowUp' ? i > 0 : i < l.length - 1) move(l[i], e.key === 'ArrowUp' ? l[i - 1] : behind(l[i + 1]));
            });
            fill(into, [top, say, box]);
        }
        const behind = s => { const l = all(); return l[l.indexOf(s) + 1] ?? null; };

        function dragStart(e) {
            const row = e.target.closest?.('.rx');
            if (!row || e.button !== 0 || api.readOnly() || !(e.target.closest('.grip') || (e.pointerType !== 'touch' && e.target.closest('.name')))) return;
            drag = { it: byKey(row.dataset.id), y: e.clientY, pointer: e.pointerId, box: e.currentTarget, line: el('div', 'drop') };
            if (e.target.closest('.grip')) e.preventDefault();
        }
        function dragMove(e) {
            if (!drag || e.pointerId !== drag.pointer) return;
            if (e.pointerType !== 'touch' && !(e.buttons & 1)) { dragEnd(null, false); return; }
            const { box, line } = drag;
            if (!drag.moving) { if (Math.abs(e.clientY - drag.y) < 5) return; drag.moving = true; try { box.setPointerCapture(e.pointerId); } catch { /* it goes on without */ } box.style.cursor = 'grabbing'; box.append(line); }
            const r = box.getBoundingClientRect();
            if (e.clientY < r.top + 28) box.scrollTop -= 12; else if (e.clientY > r.bottom - 28) box.scrollTop += 12;
            const rows = [...box.querySelectorAll('.rx')].map(n => ({ s: byKey(n.dataset.id), r: n.getBoundingClientRect() })), i = rows.findIndex(x => e.clientY < x.r.top + x.r.height / 2);
            drag.before = i < 0 ? behind(rows.at(-1).s) : rows[i].s;
            line.style.top = `${(i < 0 ? rows.at(-1).r.bottom : rows[i].r.top) - r.top + box.scrollTop - 1}px`;
        }
        function dragEnd(e, drop) {
            if (!drag || (e && e.pointerId !== drag.pointer)) return false;
            const d = drag; drag = null; d.line.remove(); d.box.style.cursor = '';
            if (!d.moving) return false;
            const eat = c => { c.stopPropagation(); c.preventDefault(); }; // (the click that follows opens nothing)
            d.box.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => d.box.removeEventListener('click', eat, true), 60);
            if (drop && d.before !== undefined && d.before !== d.it) move(d.it, d.before);
            return true;
        }

        // ---- Sort like the prompts: only by hand, and it looks first ----
        const sorted = () => X.sortLike(all(), tied, api.order());
        const unsorted = () => sorted().some((s, i) => s !== all()[i]);
        // (macros can set variables: nothing is filled in while comparing)
        const still = t => String(t ?? '').replace(/\{(?=\{)(?!\{match\}\})/gi, '{\u200b');
        const stillFind = t => String(t ?? '').replace(/\{(?=\{[^}]*var)/gi, '{\u200b'); // ({{user}} in a pattern is looked for)
        function samples() {
            const chat = (api.chat() || []).filter(m => m && !m.is_system), out = [];
            for (let i = chat.length - 1; i >= 0 && i >= chat.length - 40; i--) {
                const m = chat[i], depth = chat.length - 1 - i;
                out.push({ text: still(m.mes), place: m.is_user ? 1 : 2, depth, reply: i });
                if (m.extra?.reasoning) out.push({ text: still(m.extra.reasoning), place: 6, depth, reply: i });
            }
            const used = new Set([...(tied?.values() || [])].flat());
            for (const p of texts()) if (used.has(p.identifier) && p.content) for (const place of [2, 1, 3, 5, 6]) out.push({ text: still(p.content), place, depth: 0 });
            return out;
        }
        // What a regex finds can hold names ({{user}}); nothing else is filled in.
        function ready(s) {
            let find = stillFind(s.findRegex);
            const how = Number(s.substituteRegex);
            if (how) try { find = find.replace(/\{\{(user|char)\}\}/gi, m => { const v = st.substituteParams(m); return how === 2 ? v.replace(/[.^$*+?{}[\]\\/|()]/g, '\\$&') : v; }); } catch { /* as it stands */ }
            return { ...s, findRegex: find, replaceString: still(s.replaceString), trimStrings: (Array.isArray(s.trimStrings) ? s.trimStrings : []).map(still) };
        }
        // Both orders over the texts, one text after the other, in a worker: a pattern that hangs is stopped with it.
        function runBoth(a, b, texts) {
            const code = `${X.runsOn}\n${X.compareOrders}\n${X.runOne}\nonmessage = e => { const { list, a, b, texts } = e.data, A = a.map(i => list[i]), B = b.map(i => list[i]); for (const t of texts) postMessage(compareOrders(A, B, [t], runOne)); postMessage(null); };`;
            return new Promise(done => {
                const out = { differ: [], checked: 0, stopped: true };
                let w = null, url = '', timer = 0;
                const end = () => { clearTimeout(timer); w?.terminate(); if (url) URL.revokeObjectURL(url); stopRun = null; done(out); };
                stopRun = end; timer = setTimeout(end, 4000);
                try {
                    w = new Worker(url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
                    w.onmessage = e => { if (!e.data) { out.stopped = false; end(); return; } out.checked += e.data.checked; out.differ.push(...e.data.differ); };
                    w.onerror = end;
                    w.postMessage({ list: a.map(ready), a: a.map((_, i) => i), b: b.map(s => a.indexOf(s)), texts });
                } catch { end(); }
            });
        }
        let stopRun = null;
        async function sort() {
            const next = sorted(), preset = api.preset(), now = all();
            api.say('Comparing…');
            const r = await runBoth(now, next, samples());
            if (!api.isOpen() || api.preset() !== preset || all() !== now) return;
            if (!r.differ.length && !r.stopped) { api.act(() => put(next), r.checked ? 'Sorted. Everything looks the same.' : 'Sorted.'); return; }
            compare = { next, now, differ: r.differ, stopped: r.stopped }; api.say(''); api.draw();
        }
        function plain(html) { const t = new DOMParser().parseFromString(String(html), 'text/html').body.textContent; return t.replace(/\u200b/g, '').replace(/\n\s*\n+/g, '\n').trim(); }
        function pair(d) {
            let a = plain(d.before), b = plain(d.after);
            if (a === b) { a = d.before; b = d.after; }
            let i = 0;
            while (i < a.length && a[i] === b[i]) i++;
            const cut = t => { const from = Math.max(0, i - 60); return (from ? '…' : '') + t.slice(from, i + 340) + (t.length > i + 340 ? '…' : ''); };
            return [cut(a), cut(b)];
        }
        function drawCompare(into) {
            const c = compare, replies = new Set(c.differ.filter(d => d.reply !== undefined).map(d => d.reply)).size;
            const top = el('div', 'rxtop'), say = el('div', 'rxsay', !c.differ.length ? 'Comparing took too long, so messages may look different afterwards.' : replies ? `This changes ${replies} of the last messages.` : 'The last messages stay the same, but the formats in your prompts would look different.'), box = el('div', 'rxdiff'), go = el('div', 'rxgo');
            top.append(el('b', '', 'Sort like the prompts?'));
            go.append(btn('', 'Leave it', 'ui-plus-pe-regexes', () => { compare = null; api.draw(); }), btn('hot', 'Sort', 'ui-plus-pe-regexes', () => { compare = null; if (all() === c.now) api.act(() => put(c.next), 'Sorted.'); else api.draw(); }));
            for (const d of c.differ.slice(0, 12)) { const [a, b] = pair(d), n = el('div', 'pair'), l = el('div'), r = el('div'); l.append(el('span', '', 'Now'), el('pre', '', a)); r.append(el('span', '', 'Sorted'), el('pre', '', b)); n.append(l, r); box.append(n); }
            fill(into, [top, say, go, box]);
        }

        // ---- What changed since saving ----
        const saved = () => { const l = api.saved()?.extensions?.regex_scripts; return Array.isArray(l) ? l : []; };
        const changes = () => (works() ? X.regexChanges(saved(), list()) : []);

        // ---- The page behind the window ----
        // SillyTavern's own panel holds the old list and saves by its place in it: it must be drawn again.
        async function redrawPanel() {
            const es = st?.eventSource, fn = es?.events?.[st.event_types?.CHAT_CHANGED]?.find?.(f => f?.name === 'checkCharEmbeddedRegexScripts');
            try { if (fn) await fn(); else await st.reloadCurrentChat(); } catch { /* it is drawn with the next chat */ }
        }
        // The messages, where they are: SillyTavern's own way loads the chat again and jumps to its end.
        async function redrawChat() {
            const chat = api.chat(), box = document.querySelector('#chat');
            if (!chat?.length || !box) return;
            const busy = st.is_send_press || !!document.body.dataset.generating, editing = '.edit_textarea, .reasoning_edit_textarea', all = [...box.querySelectorAll('.mes')];
            // (they get taller or shorter: the first one in sight stays where it is, and the end stays the end)
            const end = box.scrollHeight - box.clientHeight - box.scrollTop < 4, line = box.getBoundingClientRect().top, first = all.find(m => m.getBoundingClientRect().bottom > line), id = first?.getAttribute('mesid'), y = first?.getBoundingClientRect().top;
            if (!busy && box.querySelector('.mes_text iframe')) { // (an extension drew into them: it hears only this)
                if (box.querySelector(editing)) return;
                await st.reloadCurrentChat();
            } else for (const [i, m] of all.entries()) {
                const n = Number(m.getAttribute('mesid'));
                if (!chat[n] || m.querySelector(editing) || (busy && i === all.length - 1)) continue;
                try { st.updateMessageBlock(n, chat[n]); } catch { /* the others */ }
            }
            const back = id && box.querySelector(`.mes[mesid="${CSS.escape(id)}"]`);
            if (end) box.scrollTop = box.scrollHeight; else if (back) box.scrollTop += back.getBoundingClientRect().top - y;
        }
        const screen = (l, ok) => (ok && Array.isArray(l) ? l.filter(s => s && !s.disabled && s.markdownOnly) : []);
        const same = (a, b) => a.length === b.length && a.every((s, i) => s === b[i] || (s.id === b[i].id && X.sameRegex(s, b[i])));

        return {
            LOOK, load, put, shot: raw,
            // the window opened, or another preset was chosen in it
            start() { first = raw(); firstOk = works() && allowed(); atPrompt = false; open = ''; query = ''; compare = null; tied = null; },
            // (the first look at a large preset takes a moment: after the window is there)
            warm() { if (works() && !tied) look(); },
            async end() {
                dragEnd(null, false); stopRun?.();
                if (!works()) return;
                const now = raw(), ok = allowed(), other = now !== first || ok !== firstOk, seen = !same(screen(first, firstOk), screen(now, ok));
                first = now; firstOk = ok; tied = null; compare = null;
                if (other) await redrawPanel();
                if (seen) await redrawChat();
            },
            total: () => list().length, changes, drawAt, drawAll,
            show(id) { compare = null; query = ''; open = id || ''; },
            // regexes that go with these prompts and no other
            staying(ids) { if (!tied) return 0; look(); return list().filter(s => !s.disabled && tied.get(s.id)?.length && tied.get(s.id).every(id => ids.includes(id))).length; },
            back() { if (dragEnd(null, false)) return true; if (compare) { compare = null; api.draw(); return true; } if (query) { query = ''; api.draw(); return true; } return false; },
            state: () => ({ works: works(), ready: !!tied, atPrompt, open, comparing: !!compare }),
        };
    };
})();
