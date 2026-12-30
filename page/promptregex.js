// page/promptregex.js — the regexes of a preset in the prompt editor (R1). Goes into the page with
// page/prompteditor.js (pagekit.js readPart), which calls kit.promptRegex(api) for its window.
//   at a prompt      one line "2 regexes"; a click shows them with their switches
//   "All regexes"    all of the preset in the order they run: switch, drag, find, change, delete, sort like the prompts
//   "+ Regex"        "Quick Regex": makes one from a format the prompt names (R2, rules in shared/regexmaker.js), attached to the prompt
//   the full editor  every field of SillyTavern's own regex editor, with its names and its numbers (Batch 58)
// Which prompt a regex goes with is a guess (shared/promptregex.js) and only used to show and to hint: moving,
// switching off or deleting a prompt changes no such regex. One the user attached follows its prompt: it is
// moved (when messages look the same after it) and deleted with it. The list in SillyTavern's settings is never
// changed in place: SillyTavern can hold the same list in the saved preset, and Undo keeps the old one.
(() => {
    const kit = window.__stDesktopPageKit, X = window.__stDesktopPromptRegex, Y = window.__stDesktopVersionRegex, M = window.__stDesktopRegexMaker, LK = window.__stDesktopListKeys;
    if (!kit || kit.promptRegex || !X || !Y || !M || !LK) return;

    // SillyTavern's own names (public/scripts/extensions/regex/editor.html), so nobody has to learn two; HELP is what the "?" beside them says.
    const KIND = { screen: Tx('Chat Display'), ai: Tx('Outgoing Prompt'), both: Tx('Chat Display and Outgoing Prompt'), chat: Tx('Saved messages') };
    const HELP = {
        name: Tx('Only for you, to find it again.'),
        find: Tx('What it looks for: a regular expression, for example /<status>([\\s\\S]*?)<\\/status>/gi. What stands in ( ) can be used in Replace With.'),
        put: Tx('What stands there instead. {{match}} is all that was found, $1, $2 … what stood in the first, second … ( ). Empty: it is taken out.'),
        attached: Tx('The prompt it belongs to: it moves, is copied and gets deleted with it. SillyTavern itself doesn\'t have this.'),
        affects: Tx('Whose texts it looks at.'),
        user: Tx('Messages you send'), ai: Tx('Messages the AI writes'), slash: Tx('Messages sent with STscript commands'), world: Tx('Entries of lorebooks. Works only with Alter Outgoing Prompt.'), reasoning: Tx('The thoughts of the AI'),
        ephemeral: Tx('With one or both ticked your saved messages stay as they are. With none, new messages are changed for good when they are saved.'),
        screen: Tx('Changes only what you see in the chat.'), prompt: Tx('Changes only what is sent to the AI.'),
        trim: Tx('Words to cut out of what was found, before it is put into Replace With. One per line.'),
        min: Tx('Leaves the newest messages alone. 0 is the last message, 1 the one before it: with 2 the last two stay as they are. Yours count too.'),
        max: Tx('Leaves old messages alone. 0 is the last message, 1 the one before it: with 3 only the last four are changed. Yours count too.'),
        macros: Tx('What happens to {{macros}} such as {{user}} in Find Regex before it looks. Escaped: signs like . and ? in a name count as plain letters.'),
        edit: Tx('It also runs when you edit a message.'),
        quickFind: Tx('The format it looks for. The buttons are what this prompt tells the AI to write. Or type it the way it looks; … stands for anything.'),
        quickScreen: Tx('How it looks in the chat. Your saved messages stay as they are.'),
        quickPrompt: Tx('Whether the AI gets it back with the next message. Taking it out saves tokens.'),
        made: Tx('The regular expression this makes for you. You can change it in the full editor.'),
    };
    const LOOK = `
        /* (never squeezed: beside a long text only a line of 11 pixels was left of it; --rxh: the line below it was dragged) */
        .regex { flex: 0 0 auto; max-height: var(--rxh, 50%); overflow-y: auto; padding: 0 16px 8px; font-size: 13px; }
        .regex .hint { padding: 2px 0 6px; opacity: 0.85; }
        .rxline { display: flex; align-items: center; gap: 12px; }
        .rxline .fold { height: 28px; padding: 0 9px; margin-left: -9px; border-radius: 7px; opacity: 0.75; display: flex; align-items: center; gap: 8px; }
        .rxline .fold:hover { opacity: 1; background: var(--soft); } .rxline .fold i { font-size: 10px; width: 10px; }
        .hot { color: var(--hot); }
        .linked { font-size: 10px; opacity: 0.6; margin-left: 2px; } .rxrow small .linked { margin: 0 6px 0 0; }
        .rxmore select { max-width: 240px; height: 28px; padding: 0 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--soft); outline: none; } .rxmore option { background: var(--SmartThemeBlurTintColor, #1f232c); }
        .rxpick { display: grid; grid-template-columns: 18px minmax(0, 1fr) minmax(0, auto); align-items: center; gap: 10px; min-height: 32px; padding: 0 10px; border-radius: 9px; cursor: pointer; } .rxpick:hover { background: var(--soft); } .rxpick span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .rxpick small { max-width: 240px; opacity: 0.6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .rxpick input { margin: 0; accent-color: var(--hot); }
        .rxall { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
        .rxtop { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 10px 12px 4px 16px; } .rxtop b { white-space: nowrap; }
        .rxsay { flex: 0 0 auto; padding: 2px 16px 8px; font-size: 13px; opacity: 0.72; }
        .rxlist { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 8px 14px; }
        .rx { border-radius: 9px; } .rx.open { background: var(--soft); }
        .rxrow { display: grid; grid-template-columns: 18px 32px fit-content(38%) minmax(0, 1fr) minmax(0, auto); align-items: center; gap: 8px; min-height: 34px; padding: 0 10px 0 4px; border-radius: 9px; }
        .regex .rxrow { grid-template-columns: 32px fit-content(38%) minmax(0, 1fr) minmax(0, auto); }
        .rxsays { min-width: 0; padding-left: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; cursor: pointer; } .rxsays b { font-weight: 500; opacity: 0.82; } .rxsays span { opacity: 0.82; }
        .rxread { margin: 0 12px 8px 60px; padding: 7px 10px; border-radius: 8px; background: var(--soft); content-visibility: auto; contain-intrinsic-size: auto 60px; } .regex .rxread { margin-left: 38px; }
        .rxread pre { margin: 0; max-height: 8.9em; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.45 Consolas, monospace; user-select: text; } .rxread pre + pre { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); }
        .rxtexts { flex: 0 0 auto; height: 28px; padding: 0 9px; border-radius: 7px; opacity: 0.82; font-size: 13px; white-space: nowrap; } .rxtexts:hover { opacity: 1; background: var(--soft); } .rxline .rxtexts { margin-left: auto; }
        @container pane (max-width: 520px) { .rxrow { grid-template-columns: 18px 32px minmax(0, 1fr) minmax(0, auto); } .regex .rxrow { grid-template-columns: 32px minmax(0, 1fr) minmax(0, auto); } .rxsays { grid-area: 2 / 3 / 3 / -1; padding: 0 0 6px; } .regex .rxsays { grid-area: 2 / 2 / 3 / -1; } }
        .rxrow:hover, .rxrow:focus-within { background: var(--soft); }
        .rxrow:hover .grip { opacity: 0.45; }
        .rx.off .name, .rx.off small, .rx.off .rxsays { opacity: 0.72; }
        .rxrow small { max-width: 190px; opacity: 0.82; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rxmore { padding: 2px 12px 12px 62px; font-size: 13px; } .regex .rxmore { padding-left: 40px; }
        .rxmore span { display: block; margin: 7px 0 2px; opacity: 0.6; }
        .rxmore pre, .rxdiff pre { margin: 0; max-height: 132px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.45 Consolas, monospace; user-select: text; }
        .rxmore p { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 10px 0 0; } .rxmore p :last-child { margin-left: auto; }
        .rxdiff { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 16px 16px; font-size: 13px; }
        .rxdiff .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); } .rxdiff span { opacity: 0.6; }
        .rxform { display: grid; grid-template-columns: 124px minmax(0, 1fr); gap: 8px 14px; align-items: center; margin: 4px 0 12px; } .rxform > span, .rxtry span { margin: 0; opacity: 0.6; } .rxform > .top { align-self: start; margin-top: 7px; }
        .rxform :is(input[type=text], input[type=number], textarea, select), .rxtry textarea { min-width: 0; padding: 6px 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--soft); color: inherit; outline: none; } .rxform select { justify-self: start; max-width: 100%; height: 32px; } .rxform option { background: var(--SmartThemeBlurTintColor, #1f232c); } .rxform :is(input, textarea, select):focus, .rxtry textarea:focus { border-color: var(--hot); }
        .rxform textarea, .rxtry textarea { display: block; width: 100%; resize: vertical; } .rxform textarea { font: 12.5px/1.45 Consolas, monospace; } .rxform input[type=number] { width: 58px; } .rxform .set input[placeholder][type=number] { width: 104px; }
        .rxform .set { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; } .rxform .set label { display: flex; align-items: center; gap: 7px; margin-right: 10px; cursor: pointer; } .rxform input[type=checkbox] { margin: 0; accent-color: var(--hot); }
        .rxform .set button { height: 30px; padding: 0 12px; border-radius: 8px; background: var(--soft); opacity: 0.8; } .rxform .set button:hover { opacity: 1; } .rxform .set button.on { opacity: 1; background: var(--hot); color: #14161a; } .rxform .set input[type=text] { flex: 1 1 170px; height: 30px; }
        .rxmake { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px 16px 14px; font-size: 13px; }
        .rxmore .rxtry { margin-top: 14px; } .rxtry { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 6px 16px; } .rxtry > div { min-width: 0; } .rxtry textarea { height: 168px; margin-top: 4px; font: inherit; font-size: 13px; line-height: 1.5; }
        .rxtry .shown { max-height: 260px; margin: 4px 0 10px; padding: 6px 9px; overflow: auto; contain: content; border-radius: 7px; border: 1px solid transparent; overflow-wrap: anywhere; line-height: 1.5; user-select: text; } .rxtry pre.shown { white-space: pre-wrap; font: inherit; line-height: 1.5; }
        .shown > :first-child { margin-top: 0; } .shown > :last-child { margin-bottom: 0; } .shown p { margin: 0 0 8px; } .shown p:empty { display: none; } .shown q { color: var(--SmartThemeQuoteColor); quotes: none; } .shown em { color: var(--SmartThemeEmColor); } .shown ul { margin: 4px 0; padding-left: 20px; } .shown summary { cursor: pointer; } .shown img { max-width: 100%; }
        .rxfound { grid-column: 1 / -1; min-height: 20px; opacity: 0.72; } .rxfound.bad { opacity: 1; color: var(--hot); }
        .rxgo button:disabled { opacity: 0.4; } .rxgo .hot { color: var(--hot); }
        .rxq { margin-left: 5px; font-size: 11px; opacity: 0.7; } .rxform [title] { cursor: help; } .rxform label[title], .rxform button[title] { cursor: pointer; }
        .rxtop .rxfull { margin-left: auto; height: 30px; padding: 0 12px; border-radius: 8px; background: var(--soft); white-space: nowrap; display: flex; align-items: center; gap: 7px; } .rxtop .rxfull i { font-size: 11px; opacity: 0.8; } .rxtop .rxfull:disabled { opacity: 0.4; }
        .rxform code { max-height: 4.4em; overflow: auto; font: 12px/1.45 Consolas, monospace; opacity: 0.75; overflow-wrap: anywhere; user-select: text; }
        .rxform small.rxwarn { flex-basis: 100%; color: var(--hot); font-size: 12.5px; }
        .rxfound button { margin-left: 8px; color: var(--hot); text-decoration: underline; }
        .rxsays_ { margin: 0 0 12px; opacity: 0.72; } .rxtop b { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .rxgo { flex: 0 0 auto; display: flex; gap: 10px; padding: 0 16px 10px; } .rxgo button { height: 30px; padding: 0 14px; border-radius: 8px; background: var(--soft); }
    `;

    kit.promptRegex = api => {
        const { el, btn, icon } = api;
        let engine = null, st = null, ext = null;
        const keep = X.tieKeeper(), known = new Map();     // own: regex -> its prompts; known: preset -> what each regex went with last; keyed: regex -> the name of its row
        let tied = null, own = new Map(), keyed = new Map(), atPrompt = false, open = '', query = '', compare = null, picking = null, drag = null;
        let making = null, tester = null, testerFor = '', moreOpen = null, quiet = false; // making: a new regex ({ id: its prompt, formats, f, typed, screen, ai, last }); tester: the part to try it
        const keyOf = new WeakMap(), checking = new Set(); // keyOf: also of those that were changed since; checking: patterns changed here, not tried yet
        let links = Object.create(null), moving = null;    // links: what the user attached; moving: prompts were moved, their regexes may follow
        let first = null, firstOk = true, visit = 0;                  // the list as the window found it

        async function load() {
            try { [engine, st, ext] = await Promise.all([import('/scripts/extensions/regex/engine.js'), import('/script.js'), import('/scripts/extensions.js')]); } catch { engine = null; }
        }
        const works = () => !!engine && !ext?.extension_settings?.disabledExtensions?.includes('regex');
        const raw = () => api.settings()?.extensions?.regex_scripts;
        const list = () => { const l = works() ? raw() : null; return Array.isArray(l) ? l.filter(s => s?.id) : []; };
        // to: the links with it (left out: they stay)
        function put(next, to) {
            const s = api.settings();
            if (!s || (next === raw() && !to)) return;
            const e = to ? X.withLinks(s.extensions, to) : { ...(s.extensions || {}) };
            if (next === undefined) delete e.regex_scripts; else e.regex_scripts = next;
            s.extensions = e;
        }
        const shot = () => ({ list: raw(), ours: api.settings()?.extensions?.[X.LINKS] });
        // moves: those that were not worked out yet when this was taken back (Redo)
        function restore(was, moves) {
            const s = api.settings();
            if (s && was && (was.list !== raw() || was.ours !== s.extensions?.[X.LINKS])) {
                const e = { ...(s.extensions || {}) };
                for (const [k, v] of [['regex_scripts', was.list], [X.LINKS, was.ours]]) if (v === undefined) delete e[k]; else e[k] = v;
                s.extensions = e;
            }
            if (moves?.length) moving = { moves: moves.map(m => (api.hasStep(m.step) ? m : { ...m, step: api.step() })), preset: api.preset() };
            else if (moving) moving.moves = moving.moves.filter(m => api.hasStep(m.step));
            if (moving) run(moving);
        }
        const all = () => (Array.isArray(raw()) ? raw() : []);
        const attached = () => X.linksIn(api.settings()?.extensions, all(), api.prompts());
        const allowed = () => { try { return engine.isPresetScriptsAllowed('openai', api.preset()); } catch { return true; } };
        // What it does in plain words, worked out once (a preset can have 490)
        const said_ = new WeakMap(), saysOf = s => { let w = said_.get(s); if (!w) said_.set(s, w = X.inWords(s)); return w; };
        const cut = t => (t.length > 1200 ? `${t.slice(0, 1200)}…` : t);
        function saysLine(s) { const w = saysOf(s), n = el('div', 'rxsays'); if (w.find) n.append(el('b', '', w.find), el('span', '', ` → ${w.does}`)); else n.append(el('span', '', w.does)); n.title = n.textContent; return n; }
        const textsButton = () => { const yes = api.texts(), b = btn('rxtexts', yes ? Tx('Hide texts') : Tx('Show texts'), 'ui-plus-pe-regex-texts', () => api.showTexts(!yes), Tx('Find Regex and Replace With of each')); b.setAttribute('aria-pressed', String(yes)); return b; };
        const nameOf = s => String(s.scriptName ?? '').trim() || Tx('No name');
        const count = n => Tx('{n} regex|{n} regexes', { n });

        // ---- Which prompt ----
        const texts = () => api.prompts().filter(Boolean).map(p => ({ identifier: p.identifier, marker: p.marker, content: api.body(p) }));
        // (what a version says that waits: nothing is gone while one of them names it)
        const waiting = () => api.prompts().flatMap(p => (p?.identifier && !p.marker ? (api.versions(p.identifier)?.list || []).filter(v => v.body).map(v => ({ content: v.body.content })) : []));
        function look() {
            const now = texts();
            links = attached();
            tied = keep(list(), now, { links });
            own = X.tiesOfEach(list(), tied, now);
            let last = known.get(api.preset());
            if (!last) known.set(api.preset(), last = new Map());
            X.rememberTies(last, list(), tied, now);
            const l = list(), k = X.keysOf(l); keyed = new Map(l.map((s, i) => [s, k[i]])); keyed.forEach((k, s) => keyOf.set(s, k));
            return now;
        }
        const goes = s => own.get(s) || [];
        // Those only for versions that wait are not there: "All regexes" has them, with the name of the version.
        const at = id => { const r = api.versions(id), shown = r && Y.regexesOf(r.list.find(v => v.id === r.on)); return list().filter(s => goes(s).includes(id) && (!r || shown.includes(s.id) || !heldIn(r, s).length)); };
        const heldIn = (r, s) => (links[s.id]?.length === 1 ? r.list.filter(v => Y.regexesOf(v).includes(s.id)) : []);
        const quoted = l => l.map(v => `“${v.name}”`).join(', ');
        // The versions of its prompt, when it goes with one that has some
        const versionsFor = s => { const to = goes(s), r = to.length === 1 ? api.versions(to[0]) : null; return r && { id: to[0], r, held: heldIn(r, s) }; };
        const names = s => goes(s).map(id => api.promptOf(id)).filter(Boolean).map(p => api.plainName(p));

        // ---- Changing them (each with its own step back) ----
        const byKey = key => [...keyed].find(([, k]) => k === key)?.[0] ?? null;
        // (a click right out of a field: the field was kept first, and that made a new one of it)
        const latest = s => (all().includes(s) ? s : byKey(keyOf.get(s)) ?? s);
        const change = (was, more, what) => { const s = latest(was); return api.act(() => put(all().map(x => (x === s ? { ...x, ...more } : x))), what); };
        const letGo = (id, but) => { const s = api.settings(), e = Y.release(s.extensions, api.prompts(), [id], but); if (e !== s.extensions) s.extensions = e; };
        function remove(was) { const s = latest(was); api.act(() => { put(all().filter(x => x !== s)); if (!all().some(x => x?.id === s.id)) letGo(s.id); open = ''; }, Tx('“{name}” deleted.', { name: nameOf(s) })); }
        function double(was) {
            const r = Y.double(api.settings().extensions, api.prompts(), latest(was), { newId: api.newId });
            if (r) api.act(() => { api.settings().extensions = r.extensions; }, Tx('“{name}” duplicated.', { name: nameOf(was) }));
            return r?.id || '';
        }
        // more: [regex, prompt ids][]; no ids: it is let go
        function link(more, what) {
            // (it is off only because its version waits, and that ends here)
            const e = api.settings()?.extensions, meant = X.asMeant(all(), e), off = more.filter(([was]) => { const i = all().indexOf(latest(was)); return all()[i]?.disabled && !meant[i]?.disabled; }).length;
            if (off) what += off === 1 ? (' ' + Tx('It is off now.')) : (' ' + Tx('{off} are off now.', { off }));
            api.act(() => {
                let next = all(); const to = { ...attached() };
                for (const [was, ids] of more) {
                    const s = latest(was); let id = s.id;
                    if (ids.length && next.filter(x => x?.id === id).length > 1) { id = api.newId(); next = next.map(x => (x === s ? { ...s, id } : x)); if (open === keyed.get(s)) open = id; } // (its id must be its own)
                    if (ids.length) to[id] = ids; else delete to[id];
                }
                put(next, to);
                for (const [was, ids] of more) letGo(latest(was).id, ids.length === 1 ? ids[0] : ''); // (one that goes with something else is no longer only for a version)
            }, what);
        }
        // For all versions of its prompt, or only for the one that is shown (it gets a copy, the others keep the old one).
        function forVersions(was) {
            const s = latest(was), x = versionsFor(s);
            if (!x) return null;
            const pick = el('select'), shown = x.r.list.find(v => v.id === x.r.on), only = x.held.length === 1 && x.held[0] === shown, add = (v, t) => { const o = el('option', '', t); o.value = v; pick.append(o); };
            add('all', Tx('All versions')); if (x.held.length && !only) add('*', Tx('Only {name}', { name: quoted(x.held) })); add('one', Tx('Only “{name}”', { name: shown.name }));
            pick.value = !x.held.length ? 'all' : only ? 'one' : '*'; pick.dataset.guide = 'ui-plus-pe-regex-version'; pick.disabled = api.readOnly(); pick.setAttribute('aria-label', Tx('For which versions'));
            pick.addEventListener('change', () => {
                const now = versionsFor(latest(s)), e = api.settings().extensions, more = { newId: api.newId, prompts: api.prompts() };
                if (!now || pick.value === '*') return;
                if (pick.value === 'all') { api.act(() => { api.settings().extensions = Y.everyone(e, now.id, now.r, latest(s), more); }, Tx('“{name}” is for all versions now.', { name: nameOf(s) })); return; }
                const r = Y.only(e, now.id, now.r, latest(s), more);
                if (r) { open = r.id; api.act(() => { api.settings().extensions = r.extensions; }, Tx('This one is only for “{name}”. The other versions keep the old one.', { name: shown.name })); }
            });
            return pick;
        }
        function attach(those, id) {
            const more = those.map(s => [s, [...new Set([...goes(s), id])]]), many = more.filter(m => m[1].length > 1).length, one = those.length === 1;
            link(more, !many ? (one ? Tx('Attached. It now moves, copies and gets deleted with “{name}”.', { name: api.plainName(api.promptOf(id)) }) : Tx('Attached. They now move, copy and get deleted with “{name}”.', { name: api.plainName(api.promptOf(id)) })) : one ? Tx('Attached to {more} prompts. It gets deleted with the last one.', { more: more[0][1].length }) : (many < more.length ? Tx('Attached. Those that fit several prompts get deleted with the last one.') : Tx('Attached. They fit several prompts and get deleted with the last one.')));
        }
        function move(s, before) {
            const next = X.moveScripts(all(), latest(s), before && latest(before));
            if (next.some((s, i) => s !== all()[i])) api.act(() => put(next));
        }
        function allow() { if (api.readOnly()) return; try { engine.allowPresetScripts('openai', api.preset()); } catch { /* it stays off */ } api.draw(); }

        // ---- One of them ----
        const clip = () => { const i = icon('fa-link'); i.classList.add('linked'); return i; };
        function attachTo(s) {
            const pick = el('select'), now = links[s.id] || [], add = (v, t) => { const o = el('option', '', t); o.value = v; pick.append(o); }, here = new Set(api.order().map(o => o.identifier));
            add('', Tx('Nothing'));
            if (now.length > 1) add('*', Tx('{count} prompts', { count: now.length }));
            for (const id of [...here, ...now.filter(i => !here.has(i))]) { const p = api.promptOf(id); if (p && !p.marker) add(id, api.plainName(p)); }
            pick.value = now.length > 1 ? '*' : now[0] || ''; pick.dataset.guide = 'ui-plus-pe-regex-attach'; pick.disabled = api.readOnly(); pick.setAttribute('aria-label', Tx('Attached to'));
            pick.addEventListener('change', () => { if (pick.value !== '*') link([[s, pick.value ? [pick.value] : []]], pick.value ? Tx('Attached to “{name}”.', { name: api.plainName(api.promptOf(pick.value)) }) : Tx('Detached.')); });
            return pick;
        }
        function one(s, { full, sign = full }) {
            const key = keyed.get(s), box = el('div', `rx${s.disabled ? ' off' : ''}${open === key ? ' open' : ''}`), row = el('div', 'rxrow'), on = !s.disabled;
            box.dataset.id = key;
            const sw = btn('sw', undefined, 'ui-plus-pe-regex-switch', () => change(s, { disabled: on }));
            sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(on)); sw.setAttribute('aria-label', nameOf(s)); sw.disabled = api.readOnly();
            const name = btn('name', nameOf(s), 'ui-plus-pe-regex', () => { open = open === key ? '' : key; api.draw(); }), with_ = names(s);
            name.title = nameOf(s); name.setAttribute('aria-expanded', String(open === key));
            const held = versionsFor(s)?.held || [], of = held.length ? ` · ${held.map(v => v.name).join(', ')}` : '', small = el('small', '', (full ? (with_.length > 1 ? Tx('{with_} prompts', { with_: with_.length }) : with_[0] || '') : KIND[X.kindOf(s)]) + of);
            small.title = full || of ? `${with_.join(', ')}${of}` : '';
            if (links[s.id] && sign) { small.prepend(clip()); small.title = Tx('Attached to {with_}{of}', { with_: with_.join(', '), of }); }
            if (full) { const grip = el('span', 'grip'); grip.append(icon('fa-grip-vertical')); grip.title = Tx('Drag to move'); row.append(grip); }
            const says = saysLine(s); says.addEventListener('click', () => name.click());
            row.append(sw, name, says, small); box.append(row);
            if (open !== key && api.texts()) { const read = el('div', 'rxread'); read.append(el('pre', '', cut(String(s.findRegex ?? ''))), el('pre', '', cut(String(s.replaceString ?? '')) || Tx('Nothing'))); box.append(read); }
            if (open === key) {
                const more = el('div', 'rxmore'), foot = el('p');
                if (full) more.append(fields(s, key));
                else more.append(el('span', '', Tx('Find Regex')), el('pre', '', String(s.findRegex ?? '')), el('span', '', Tx('Replace With')), el('pre', '', String(s.replaceString ?? '') || Tx('Nothing')));
                if (full) for (const id of goes(s)) { const p = api.promptOf(id); if (p) foot.append(btn('hot', api.plainName(p), 'ui-plus-pe-regex', () => api.select(id))); }
                const del = btn('', Tx('Delete'), 'ui-plus-pe-regex', () => remove(s)); del.disabled = api.readOnly();
                if (!full) { const b = links[s.id] ? btn('hot', Tx('Detach'), 'ui-plus-pe-regex-attach', () => link([[s, links[s.id].filter(id => id !== api.at())]], Tx('Detached. It stays when the prompt goes.'))) : btn('hot', Tx('Attach'), 'ui-plus-pe-regex-attach', () => attach([s], api.at())); b.disabled = api.readOnly(); foot.append(b); if (!api.readOnly()) foot.append(btn('hot', Tx('Edit'), 'ui-plus-pe-regex-edit', () => api.all(key))); }
                const which = !full && forVersions(s); if (which) foot.append(which);
                foot.append(del); more.append(foot); box.append(more);
                if (full) more.append(testing(`edit ${key}`, () => edited(key), slow => tried(key, slow))); // (last: what comes in later moves no button)
            }
            return box;
        }
        // ---- The keys everybody knows, on a row ----
        const typer = LK.makeTyper();
        function onKeys(e) {
            const box = e.currentTarget, row = e.target.closest?.('.rx'), s = row && byKey(row.dataset.id), what = LK.listKey(e), rows = [...box.querySelectorAll('.rx')], i = rows.indexOf(row), onName = e.target.matches?.('.name');
            if (!s || !what || e.target.closest('.rxmore')) return;
            // (after a change the list is another one)
            const top = box.getRootNode(), here = box.matches('.rxlist') ? '.rxlist' : '.regex', focus = key => top.querySelector(`${here} .rx[data-id="${CSS.escape(key)}"] .name`)?.focus({ preventScroll: true });
            const now = performance.now(), letter = what === 'letter' || (e.key === ' ' && onName && typer.busy(now)), stop = () => { e.preventDefault(); e.stopPropagation(); }, go = k => { const n = rows[k]?.querySelector('.name'); n?.focus({ preventScroll: true }); rows[k]?.scrollIntoView({ block: 'nearest' }); };
            if (letter) { stop(); go(typer.type(e.key, rows.map(r => r.querySelector('.name').textContent), i, now)); return; }
            if (LK.moves(what)) { stop(); go(LK.jump(what, i, rows.length, Math.floor(box.clientHeight / 34) - 1)); return; }
            if (what === 'held') { stop(); return; }
            if (what === 'open' || what === 'all' || (what === 'toggle' && !onName)) return; // (Enter opens it, as a click)
            stop();
            if (api.readOnly()) return;
            if (what === 'toggle') change(s, { disabled: !s.disabled });
            else if (what === 'delete') { const next = (rows[i + 1] || rows[i - 1])?.dataset.id; remove(s); if (next) focus(next); else api.toList(); }
            else if (what === 'duplicate') { const id = double(s); if (id) focus(id); }
            else if (what === 'rename') { const key = row.dataset.id; if (box.matches('.rxlist')) { open = key; api.draw(); } else api.all(key); setTimeout(() => { const f = top.querySelector('.rx.open [data-f="scriptName"]'); f?.focus(); f?.select(); }, 0); }
        }

        // ---- Changing one: a field counts when it is left, each is one step back ----
        const FIELD = 'ui-plus-pe-regex-edit';
        function commit(key, more, from) {
            const s = byKey(key);
            if (!s || api.readOnly() || from !== api.preset() || api.now() !== from || Object.entries(more).every(([k, v]) => JSON.stringify(s[k] ?? null) === JSON.stringify(v))) return;
            if ('findRegex' in more) { checking.add(key); api.hold(); }
            quiet = true; try { change(s, more); } finally { quiet = false; }
            look();
            setTimeout(() => { if (api.isOpen()) api.draw(); }, 0); // (the next field gets the focus first)
        }
        const depthOf = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? -1 : Number(v));
        // A name with a "?" that explains it, as in SillyTavern's own editor.
        const named = (words, help, cls = '') => { const n = el('span', cls, words); if (help) { const q = icon('fa-circle-question'); q.classList.add('rxq'); n.append(q); n.title = help; } return n; };
        // Something behind "More" is set: then it is open by itself, or nobody would see why the regex does what it does.
        const usesMore = s => (Array.isArray(s.trimStrings) && s.trimStrings.length > 0) || depthOf(s.minDepth) > 0 || depthOf(s.maxDepth) >= 0 || !!Number(s.substituteRegex);
        // A pattern that hangs must not get at the messages.
        function tried(key, slow) {
            const s = byKey(key);
            if (!checking.delete(key) || !slow || !s || s.disabled || api.readOnly()) return;
            change(s, { disabled: true }, Tx('“{name}” takes too long, so it is off.', { name: nameOf(s) }));
        }
        function fields(s, key) {
            const from = api.preset(), form = el('div', 'rxform'), row = (words, node, top, help) => { form.append(named(words, help, top ? 'top' : ''), node); if (help) (node.matches('input, textarea, select') ? node : node.querySelector('input[type=number]'))?.setAttribute('aria-description', help); return node; };
            const input = (n, name, words) => { n.dataset.f = name; n.dataset.guide = FIELD; n.disabled = api.readOnly(); n.setAttribute('aria-label', words); n.addEventListener('input', () => { api.typed(); tester?.run(); }); return n; };
            const write = (words, name, value, { lines = 1, empty, help, clean = v => v } = {}) => {
                const n = input(el(lines ? 'textarea' : 'input'), name, words);
                if (lines) n.rows = Math.min(8, Math.max(lines, String(value).split('\n').length, Math.ceil(String(value).length / 70))); else n.type = 'text';
                n.value = value; n.defaultValue = n.value; n.spellcheck = false; if (empty) n.placeholder = empty;
                n.addEventListener('blur', () => { if (n.value !== n.defaultValue) { n.defaultValue = n.value; commit(key, { [name]: clean(n.value) }, from); } });
                return row(words, n, lines > 0, help);
            };
            const choose = (words, name, options, value, set, help) => { const n = input(el('select'), name, words); for (const [v, t] of options) { const o = el('option', '', t); o.value = v; n.append(o); } n.value = String(value); n.addEventListener('change', () => commit(key, set(n.value), from)); return row(words, n, false, help); };
            const tick = (name, words, on, set, help) => { const l = el('label'), t = input(el('input'), name, words); t.type = 'checkbox'; t.checked = on; if (help) { l.title = help; t.setAttribute('aria-description', help); } t.addEventListener('change', () => commit(key, set(t.checked), from)); l.append(t, words); return l; };
            write(Tx('Script Name'), 'scriptName', String(s.scriptName ?? '').trim(), { lines: 0, help: HELP.name });
            const find = write(Tx('Find Regex'), 'findRegex', String(s.findRegex ?? ''), { help: HELP.find, clean: v => v.replace(/[\r\n]+/g, '') });
            find.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); }); // (SillyTavern reads one line)
            write(Tx('Replace With'), 'replaceString', String(s.replaceString ?? ''), { empty: Tx('Nothing: it is taken out'), help: HELP.put });
            const on = Array.isArray(s.placement) ? s.placement : [], places = el('div', 'set'), only = el('div', 'set');
            for (const [n, words, help] of [[1, Tx('User Input'), HELP.user], [2, Tx('AI Output'), HELP.ai], [3, Tx('Slash Commands'), HELP.slash], [5, Tx('World Info'), HELP.world], [6, Tx('Reasoning'), HELP.reasoning]])
                places.append(tick(`place${n}`, words, on.includes(n), yes => { const now = byKey(key), was = Array.isArray(now?.placement) ? now.placement : []; return { placement: yes ? [...was, n].sort((a, b) => a - b) : was.filter(x => x !== n) }; }, help));
            places.style.paddingTop = '6px'; row(Tx('Affects'), places, true, HELP.affects);
            only.append(tick('markdownOnly', Tx('Alter Chat Display'), !!s.markdownOnly, yes => ({ markdownOnly: yes }), HELP.screen), tick('promptOnly', Tx('Alter Outgoing Prompt'), !!s.promptOnly, yes => ({ promptOnly: yes }), HELP.prompt));
            if (X.kindOf(s) === 'chat') only.append(el('small', 'rxwarn', Tx('None ticked: new messages are changed for good.')));
            only.style.paddingTop = '6px'; row(Tx('Ephemerality'), only, true, HELP.ephemeral);
            row(Tx('Attached to'), attachTo(s), false, HELP.attached);
            { const which = forVersions(s); if (which) row(Tx('For'), which); }
            const wide = moreOpen ?? usesMore(s), fold = btn('', wide ? Tx('Less') : Tx('More'), FIELD, () => { moreOpen = !wide; api.draw(); }); fold.setAttribute('aria-expanded', String(wide)); if (!wide) fold.title = [Tx('Trim Out'), Tx('Min Depth'), Tx('Max Depth'), Tx('Macros in Find Regex'), Tx('Run On Edit')].join(', ');
            const at = el('div', 'set'); at.append(fold); row('', at);
            if (!wide) return form;
            write(Tx('Trim Out'), 'trimStrings', (Array.isArray(s.trimStrings) ? s.trimStrings : []).join('\n'), { empty: Tx('One per line'), help: HELP.trim, clean: v => v.split('\n').filter(x => x.length) });
            // (the same numbers as in SillyTavern: 0 is the last message)
            const number = (words, name, help) => {
                const box = el('div', 'set'), n = input(el('input'), name, words), now = depthOf(s[name]);
                n.type = 'number'; n.min = 0; n.max = 9999; n.placeholder = Tx('Unlimited'); n.value = n.defaultValue = now >= 0 ? now : '';
                n.addEventListener('blur', () => { if (n.value === n.defaultValue) return; const v = Math.round(Number(n.value)); n.defaultValue = n.value; commit(key, { [name]: n.value !== '' && v >= 0 ? v : null }, from); });
                box.append(n); return row(words, box, false, help);
            };
            number(Tx('Min Depth'), 'minDepth', HELP.min);
            number(Tx('Max Depth'), 'maxDepth', HELP.max);
            choose(Tx('Macros in Find Regex'), 'substituteRegex', [['0', Tx('Don\'t substitute')], ['1', Tx('Substitute (raw)')], ['2', Tx('Substitute (escaped)')]], Number(s.substituteRegex) || 0, v => ({ substituteRegex: Number(v) }), HELP.macros);
            const edit = el('div', 'set'); edit.append(tick('runOnEdit', Tx('Run On Edit'), !!s.runOnEdit, yes => ({ runOnEdit: yes }), HELP.edit)); row('', edit);
            return form;
        }
        // The regex as its fields say now, also while somebody types.
        function edited(key) {
            const s = byKey(key), at = tester?.node.closest('.rx');
            if (!s) return null;
            const v = f => at?.querySelector(`[data-f="${f}"]`)?.value, now = { ...s, disabled: false };
            for (const f of ['findRegex', 'replaceString']) if (v(f) !== undefined) now[f] = f === 'findRegex' ? v(f).replace(/[\r\n]+/g, '') : v(f);
            if (v('trimStrings') !== undefined) now.trimStrings = v('trimStrings').split('\n').filter(x => x.length);
            const place = (now.placement || []).includes(2) || !now.placement?.length ? 2 : now.placement[0];
            return { list: all().map(x => (x === s ? now : x)), mine: [now], place, example: M.exampleOf({ kind: 'raw', name: '' }), prompts: goes(s).map(api.promptOf).filter(Boolean).map(api.body) };
        }

        // ---- Trying it: a reply and what becomes of it ----
        // get: { list: the regexes of the preset with these in it, mine, place, example, prompts } or null; done(slow): it was tried.
        // The part stays the same while the rest is drawn anew: what was typed into it stays.
        function testing(name, get, done) {
            if (!tester || testerFor !== name) { tester?.stop(); tester = makeTester(keepText); testerFor = name; }
            keepText = null;
            tester.get = get; tester.done = done; tester.run(0);
            return tester.node;
        }
        const calm = t => String(t ?? '').replace(/\u200b/g, '').replace(/\{\{user\}\}/gi, st.name1 || '').replace(/\{\{char\}\}/gi, st.name2 || '');
        // As SillyTavern draws a message, with its cleaning; the regexes ran already, so they are off for this moment.
        function drawn(text) {
            const off = ext.extension_settings.disabledExtensions, node = el('div', 'shown mes_text');
            off.push('regex');
            try { node.innerHTML = st.messageFormatting(text, st.name2 || '', false, false, -1); } catch { node.textContent = text; } finally { off.splice(off.lastIndexOf('regex'), 1); }
            return node;
        }
        function said(place = 2) {
            const chat = api.chat() || [], out = [];
            for (let i = chat.length - 1; i >= 0 && out.length < 20 && (place === 1 || place === 2 || place === 6); i--) { const m = chat[i]; if (!m || m.is_system) continue; if (place === 6) { if (m.extra?.reasoning) out.push(String(m.extra.reasoning)); } else if (!!m.is_user === (place === 1)) out.push(String(m.mes ?? '')); }
            return out;
        }
        let keepText = null; // (typed while it was made: the opened one goes on with it)
        function makeTester(first) {
            const node = el('div', 'rxtry'), left = el('div'), head = el('span', '', Tx('AI Output')), text = el('textarea'), right = el('div'), say = el('div', 'rxfound'), me = { node, get: () => null, done: null, slow: false };
            let own = first, timer = 0, stop = null, pending = false, after = [];
            text.value = own || ''; me.own = () => own;
            text.dataset.f = 'try'; text.dataset.guide = 'ui-plus-pe-regex-try'; text.setAttribute('aria-label', Tx('A message to try it on')); say.setAttribute('role', 'status');
            text.addEventListener('input', () => { own = text.value || null; me.run(); });
            text.addEventListener('blur', () => { if (own === null && !text.value) me.run(0); }); // (emptied: a message comes back when it is left)
            left.append(head, text); node.append(say, left, right);
            const tell = (words, bad, go) => { say.textContent = words; say.classList.toggle('bad', !!bad); if (go) say.append(btn('', Tx('Show it'), 'ui-plus-pe-regex', go)); };
            me.stop = () => { clearTimeout(timer); stop?.(); };
            me.run = (wait = 160) => { pending = true; me.slow = false; clearTimeout(timer); timer = setTimeout(go, wait); };
            me.when = run => { if (pending) after.push(run); else run(me.slow); }; // (as soon as it was tried)
            const settle = slow => { pending = false; me.slow = slow; me.done?.(slow); const l = after; after = []; for (const run of l) run(slow); };
            function go() {
                stop?.();
                const job = me.get();
                if (!job || !engine) { right.replaceChildren(); tell(''); settle(false); return; }
                const wrong = job.mine.map(s => M.findsWhat(ready(s).findRegex)).find(Boolean), of = t => { try { return engine.getScriptsByType(t, { allowedOnly: true }); } catch { return []; } };
                const list = [...of(engine.SCRIPT_TYPES.GLOBAL), ...job.list, ...(api.group() ? [] : of(engine.SCRIPT_TYPES.SCOPED))].filter(Boolean), code = `${X.runsOn}\n${X.runOne}\n${M.tryOut}\nonmessage = e => postMessage(tryOut(e.data, { runsOn, runOne })); postMessage(0);`;
                let w = null, url = '', limit = 0;
                const end = () => { clearTimeout(limit); w?.terminate(); if (url) URL.revokeObjectURL(url); stop = null; }, late = () => { end(); right.replaceChildren(); tell(Tx('This pattern takes too long.'), true); settle(true); };
                stop = end; limit = setTimeout(late, 4000);
                // (two regexes can have one id: these get names of their own)
                const mine = new Map(job.mine.map((s, i) => [s, `mine ${i}`])), data = { list: list.map(s => ({ ...ready(s), id: mine.get(s) || '' })), mine: [...mine.values()], text: own === null ? null : still(own), replies: said(job.place).map(still), example: job.example, prompts: job.prompts || [], place: job.place };
                try {
                    w = new Worker(url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
                    w.onerror = () => { end(); tell(''); settle(false); };
                    w.onmessage = e => {
                        if (e.data === 0) { clearTimeout(limit); limit = setTimeout(late, 400); w.postMessage(data); return; }
                        end(); show(e.data, job, wrong, list); settle(false);
                    };
                } catch { end(); settle(false); }
            }
            function show(r, job, wrong, ran) {
                if (own === null && text.value !== calm(r.text) && (text.value || text.getRootNode().activeElement !== text)) text.value = calm(r.text);
                head.textContent = r.from >= 0 ? (job.place === 1 ? Tx('User Input') : job.place === 6 ? Tx('Reasoning') : Tx('AI Output')) : r.from === -1 ? Tx('An example') : Tx('Your text');
                const kinds = new Set(job.mine.map(X.kindOf)), kids = [];
                if (kinds.has('screen') || kinds.has('both')) kids.push(el('span', '', (r.later.screen ? Tx('Chat Display, later') : Tx('Chat Display'))), drawn(calm(r.screen)));
                if (kinds.has('ai') || kinds.has('both')) kids.push(el('span', '', (r.later.ai ? Tx('Outgoing Prompt, later') : Tx('Outgoing Prompt'))), el('pre', 'shown', calm(r.ai)));
                if (kinds.has('chat')) kids.push(el('span', '', (r.later.chat ? Tx('Saved message, later') : Tx('Saved message'))), el('pre', 'shown', calm(r.chat)));
                right.replaceChildren(...kids);
                const missing = job.mine.map(M.missesGroup).find(Boolean), reply = job.place === 2, seen = { found: r.found, of: r.of }, times = reply ? Tx('{found} of the last {of} replies', seen) : Tx('{found} of the last {of} messages', seen);
                if (wrong === 'broken') tell(Tx('This pattern is broken, so it does nothing.'), true);
                else if (wrong === 'nothing') tell(Tx('This pattern also fits where nothing stands, so its text comes between all letters.'), true);
                else if (wrong === 'empty') tell(Tx('It looks for nothing yet.'));
                else if (missing) tell(Tx('“${missing}” needs its own ( ) in the pattern.', { missing }), true);
                else if (r.blocked) { const by = keyed.get(ran[r.blockedAt]); tell(Tx('“{blocked}” changes it before, so there is nothing left to find.', { blocked: r.blocked }), true, by && (() => { making = null; api.all(by); })); }
                else if (r.wide) tell(Tx('It takes almost all of it. Found in {times}.', { times }), true);
                else tell(!r.of ? '' : r.found ? Tx('Found in {times}.', { times }) : reply ? Tx('Not in the last reply.|Not in the last {n} replies.', { n: r.of }) : Tx('Not in the last message.|Not in the last {n} messages.', { n: r.of }));
            }
            return me;
        }

        // ---- A new one ----
        let marks = { list: null, all: null };
        const handled = f => { const l = raw(); if (marks.list !== l) marks = { list: l, all: new Set(list().filter(s => !s.disabled).flatMap(s => X.marksOf(s.findRegex))) }; const n = f.name.toLowerCase(); return f.kind === 'tag' ? marks.all.has(`<${n}`) : [...marks.all].some(m => m.includes(n)); };
        let seen = { key: '', formats: [] };
        // (what the prompt tells the AI to write; those no regex handles first)
        function formatsOf(p) {
            const text = api.body(p), replies = said().slice(0, 10), key = `${p.identifier}\n${text}\n${replies.join('\n')}`;
            if (seen.key !== key) seen = { key, formats: M.formatsIn(text, replies) };
            const l = seen.formats.map(f => ({ ...f, handled: handled(f) }));
            return [...l.filter(f => !f.handled), ...l.filter(f => f.handled)];
        }
        const canMake = p => works() && !!p && !p.marker && !api.readOnly();
        function make(id = '') {
            const p = id && api.promptOf(id);
            if (!works() || api.readOnly() || (id && !canMake(p))) return;
            look();
            const formats = p ? formatsOf(p) : [];
            making = { id, formats, f: formats[0] || null, typed: '', screen: 'box', ai: 'all', last: M.LAST, fresh: true };
            open = '';
            compare = picking = null; tester?.stop(); tester = null; testerFor = '';
            api.side();
        }
        const makeNow = newId => M.makeRegexes(making.f, making, newId);
        function placed(made) { const l = all(), at = X.placeFor(l, tied, making.id ? [making.id] : [], api.order()); return [...l.slice(0, at), ...made, ...l.slice(at)]; }
        // An empty one for the full editor: only what you see changes until somebody says otherwise.
        const blank = p => ({ id: api.newId(), scriptName: p ? api.plainName(p) : Tx('New regex'), findRegex: '', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        function fresh(id = '') { if (!works() || api.readOnly()) return; look(); compare = picking = null; making = { id, f: null }; addNow(true); }
        // open: on to the full editor. A pattern that hangs is not added: it waits until it was tried.
        function add(open_) {
            const m = making;
            tester.when(slow => { if (making === m && !slow) addNow(open_); });
        }
        function addNow(open_) {
            const id = making.id && api.promptOf(making.id) ? making.id : '', others = list().length > 0;
            let made = makeNow(api.newId); const empty = !made.length;
            if (empty) { if (!open_) return; made = [blank(id && api.promptOf(id))]; }
            const next = placed(made), to = { ...attached(), ...(id ? Object.fromEntries(made.map(s => [s.id, [id]])) : {}) };
            // (the first one of a preset: nobody was asked about its regexes yet)
            if (!allowed() && !others) try { engine.allowPresetScripts('openai', api.preset()); } catch { /* the line says it */ }
            making = null; atPrompt = true; keepText = open_ ? tester?.own() ?? null : null;
            api.act(() => put(next, to), !allowed() ? Tx('Added, but the regexes of this preset are off.') : made.length === 1 ? Tx('Added.') : Tx('Added, {made} regexes.', { made: made.length }), allowed() ? true : [[Tx('Switch on'), allow], [Tx('Undo'), api.undo]]);
            look();
            if (open_ || !id) api.all(open_ ? keyed.get(made[0]) : ''); else api.text();
            if (open_ && empty) setTimeout(() => tester?.node.getRootNode().querySelector('.rxall .rx.open [data-f="findRegex"]')?.focus({ preventScroll: true }), 0);
        }
        function drawMaking(into) {
            const m = making, p = m.id && api.promptOf(m.id), top = el('div', 'rxtop'), body = el('div', 'rxmake'), form = el('div', 'rxform'), go = el('div', 'rxgo'), guide = 'ui-plus-pe-regex-new', again = () => drawAll(into);
            const row = (words, name, options, value, set, help) => {
                const box = el('div', 'set'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', words); box.setAttribute('aria-description', help);
                for (const [v, t, says] of options) { const b = btn(v === value ? 'on' : '', t, guide, () => { set(v); again(); }); if (says) { b.title = says; b.setAttribute('aria-description', says); } b.setAttribute('aria-pressed', String(v === value)); box.append(b); }
                form.append(named(words, help), box); return box;
            };
            const same_ = (a, b) => !!a && !!b && a.kind === b.kind && a.name === b.name;
            const which = row(Tx('Find'), 'f', m.formats.map((f, i) => [i, f.shown]), m.typed ? -1 : m.formats.findIndex(f => same_(f, m.f)), i => { m.f = m.formats[i]; m.typed = ''; }, HELP.quickFind), typed = el('input');
            typed.type = 'text'; typed.value = m.typed; typed.placeholder = m.formats.length ? Tx('or type it') : Tx('<status> or (Mood: …)'); typed.dataset.f = 'typed'; typed.dataset.guide = guide; typed.setAttribute('aria-label', Tx('What it finds; … stands for anything')); typed.title = Tx('… stands for anything'); typed.spellcheck = false;
            const typing = e => { m.typed = typed.value; m.f = M.formatOf(typed.value) || (typed.value.trim() ? null : m.formats[0] || null); if (e.isComposing) return; [...which.querySelectorAll('button')].forEach((b, i) => { const yes = !typed.value.trim() && same_(m.formats[i], m.f); b.classList.toggle('on', yes); b.setAttribute('aria-pressed', String(yes)); }); tester?.run(); able(); };
            typed.addEventListener('input', typing); typed.addEventListener('compositionend', () => typing({}));
            typed.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!run.disabled) add(); } });
            which.append(typed);
            row(Tx('Chat Display'), 'screen', [['as', Tx('Unchanged'), Tx('You see it as the AI wrote it')], ['hide', Tx('Hidden'), Tx('You don\'t see it')], ['fold', Tx('Folded'), Tx('One line, a click opens it')], ['box', Tx('In a box'), Tx('With a frame around it')]], m.screen, v => { m.screen = v; }, HELP.quickScreen);
            const ai = row(Tx('Outgoing Prompt'), 'ai', [['all', Tx('Kept'), Tx('The AI gets it back every time')], ['last', Tx('Only the last'), Tx('The AI gets it back only from its last replies, as many as you say')], ['never', Tx('Removed'), Tx('The AI never gets it back')]], m.ai, v => { m.ai = v; }, HELP.quickPrompt);
            if (m.ai === 'last') { const n = el('input'); n.type = 'number'; n.min = 1; n.max = 1000; n.value = m.last; n.dataset.f = 'last'; n.dataset.guide = guide; n.setAttribute('aria-label', Tx('So many of the last replies')); n.addEventListener('input', () => { m.last = n.value; tester?.run(); }); ai.children[1].after(n); }
            const run = btn('hot', Tx('Add'), guide, () => add()), own = btn('rxfull', undefined, guide, () => add(true), Tx('Opens this one in the full editor, with every field of SillyTavern\'s regex editor. Nothing chosen: an empty one.')), code = el('code'), able = () => { const made = makeNow(() => 'x'), no = !!made.length && M.findsWhat(made[0].findRegex) === 'broken' || !!tester?.slow; code.textContent = [...new Set(made.map(s => s.findRegex))].join('\n') || '–'; run.disabled = no || !made.length; own.disabled = no; };
            own.removeAttribute('aria-label'); own.append(icon('fa-pen'), Tx('Full editor')); code.dataset.guide = guide; form.append(named(Tx('Find Regex'), HELP.made), code);
            able(); go.append(btn('', Tx('Cancel'), guide, () => { making = null; if (m.id) api.text(); else api.draw(); }), run);
            const title = el('b', '', p ? Tx('Quick Regex for “{name}”', { name: api.plainName(p) }) : Tx('Quick Regex')); title.title = title.textContent;
            top.append(title, own); body.append(el('div', 'rxsays_', Tx('For simple formats, without knowing regex. The full editor has all of SillyTavern\'s fields.')));
            body.append(form, testing(`new ${m.id}`, () => { if (!making) return null; let n = 0; const made = makeNow(() => `new ${++n}`); return making.f ? { list: placed(made), mine: made, place: 2, example: M.exampleOf(making.f), prompts: p ? [api.body(p)] : [] } : null; }, able));
            fill(into, [top, body, go]);
            if (m.fresh) { m.fresh = false; setTimeout(() => (m.formats.length ? body.querySelector('.set button.on') : typed)?.focus({ preventScroll: true }), 0); }
        }

        // (drawn anew: the same button keeps the focus, a field also what is typed in it)
        function fill(into, kids) {
            const now = into.getRootNode().activeElement, id = into.contains(now) && now.closest('.rx')?.dataset.id, cls = now?.classList?.[0], nth = into.contains(now) ? [...into.querySelectorAll('button')].indexOf(now) : -1, top = into.querySelector('.rxlist')?.scrollTop, own = into.scrollTop, find = into.contains(now) && now.matches('.find') && [now.selectionStart, now.selectionEnd];
            const field = into.contains(now) && now.dataset?.f, typed = field && 'value' in now && { value: now.value, open: now.value !== now.defaultValue, sel: now.selectionStart === undefined || now.type === 'number' ? null : [now.selectionStart, now.selectionEnd], key: id };
            const put_ = into.querySelector('.rxmake')?.scrollTop;
            api.swap(into, ...kids);
            if (put_) { const l = into.querySelector('.rxmake'); if (l) l.scrollTop = put_; }
            into.scrollTop = own; if (top) { const l = into.querySelector('.rxlist'); if (l) l.scrollTop = top; }
            if (field) { const n = [...into.querySelectorAll(`[data-f="${field}"]`)].find(x => (x.closest('.rx')?.dataset.id || '') === (typed.key || '')); if (n) { if (typed.open && n !== now && n.tagName !== 'SELECT' && n.type !== 'checkbox') n.value = typed.value; n.focus({ preventScroll: true }); if (typed.sel) try { n.setSelectionRange(...typed.sel); } catch { /* it has none */ } return; } }
            if (id && cls) into.querySelector(`.rx[data-id="${CSS.escape(id)}"] .${cls}`)?.focus({ preventScroll: true });
            if (find) { const f = into.querySelector('.find'); f?.focus({ preventScroll: true }); f?.setSelectionRange(...find); }
            if (nth >= 0 && !into.contains(into.getRootNode().activeElement)) { const b = [...into.querySelectorAll('button:not(:disabled)')]; b[Math.min(nth, b.length - 1)]?.focus({ preventScroll: true }); } // (its button is gone: the next one)
        }
        const offLine = () => { const n = el('div', 'hint', (Tx('The regexes of this preset are off.') + ' ')); const b = btn('hot', Tx('Switch on'), 'ui-plus-pe-regexes', allow); b.disabled = api.readOnly(); n.append(b); return n; };

        // ---- At a prompt ----
        const plus = p => btn('hot', Tx('+ Regex'), 'ui-plus-pe-regex-new', () => make(p.identifier), Tx('Quick Regex for this prompt'));
        function drawAt(into, p) {
            if (!works() || !tied || p.marker || (!list().length && api.readOnly())) { into.replaceChildren(); return false; }
            const now = look(), mine = at(p.identifier), off = mine.filter(s => s.disabled).length, kids = [];
            const lost = allowed() ? X.lostTies(list(), known.get(api.preset()), tied, [...now, ...waiting()], links).filter(l => l.prompts.includes(p.identifier)) : [];
            if (lost.length > 2) kids.push(el('div', 'hint', Tx('{count} regexes look for something that is gone from this prompt.', { count: lost.length })));
            else for (const l of lost) kids.push(el('div', 'hint', Tx('The regex “{name}” looks for {mark}, which is gone from this prompt.', { name: l.name, mark: l.mark })));
            if (mine.length) {
                const line = el('div', 'rxline'), fold = btn('fold', undefined, 'ui-plus-pe-regexes', () => { atPrompt = !atPrompt; api.draw(); });
                fold.setAttribute('aria-expanded', String(atPrompt));
                fold.append(icon(atPrompt ? 'fa-chevron-down' : 'fa-chevron-right'), el('span', '', (!allowed() ? Tx('{count}, off', { count: count(mine.length) }) : (off ? Tx('{count}, {off} off', { count: count(mine.length), off }) : `${count(mine.length)}`))));
                const free = mine.filter(s => !links[s.id]);
                if (!free.length) { const c = clip(); c.title = Tx('Attached'); fold.append(c); }
                line.append(fold);
                if (free.length && !api.readOnly()) line.append(btn('hot', Tx('Attach'), 'ui-plus-pe-regex-attach', () => attach(free, p.identifier), Tx('Attach: they belong to the prompt then')));
                if (canMake(p)) line.append(plus(p));
                if (atPrompt) line.append(textsButton());
                kids.push(line);
                if (atPrompt) { if (!allowed()) kids.push(offLine()); kids.push(...mine.map(s => one(s, { full: false, sign: free.length > 0 }))); }
            }
            if (!mine.length && canMake(p) && formatsOf(p).some(f => f.likely && !f.handled)) { const line = el('div', 'rxline'); line.append(plus(p)); kids.push(line); }
            fill(into, kids);
            return kids.length > 0;
        }

        // ---- All of them ----
        const found = () => { const q = query.trim().toLowerCase(); return q ? list().filter(s => [nameOf(s), s.findRegex, s.replaceString, ...names(s)].some(t => String(t ?? '').toLowerCase().includes(q))) : list(); };
        function before() {
            const n = t => { try { return engine.getScriptsByType(t, { allowedOnly: true }).filter(s => s && !s.disabled).length; } catch { return 0; } };
            const g = n(engine.SCRIPT_TYPES.GLOBAL), c = api.group() ? 0 : n(engine.SCRIPT_TYPES.SCOPED);
            return [g && Tx('after {g} for all chats', { g }), c && Tx('before {c} of the character', { c })].filter(Boolean).join(', ');
        }
        function drawAll(into) {
            look();
            if (quiet) return; // (a field was left: drawn when the next one has the focus)
            if (making) { drawMaking(into); return; }
            if (compare) { drawCompare(into); return; }
            if (picking) { drawPicking(into); return; }
            const top = el('div', 'rxtop'), find = el('input', 'find'), say = el('div', 'rxsay'), box = el('div', 'rxlist'), rows = found(), others = before();
            find.type = 'text'; find.placeholder = Tx('Find'); find.value = query; find.dataset.guide = 'ui-plus-pe-regexes'; find.setAttribute('aria-label', Tx('Find a regex'));
            // (while a word is put together from several keys the field must stay)
            const search = e => { if (e.isComposing) return; query = find.value; drawAll(into); };
            find.addEventListener('input', search); find.addEventListener('compositionend', () => search({}));
            const more = btn('ico', undefined, 'ui-plus-pe-regexes', e => { if (!api.closeMenu()) api.openMenu([[Tx('Quick Regex'), () => make(), { off: api.readOnly() }], [Tx('New regex'), () => fresh(), { off: api.readOnly(), small: Tx('Full editor') }], [Tx('Attach to their prompts'), () => { picking = { list: clear(), off: new Set() }; api.draw(); }, { off: api.readOnly() || !clear().length }], [Tx('Sort like the prompts'), sort, { off: api.readOnly() || !unsorted() }]], null, e.currentTarget); }, Tx('More for the regexes'));
            more.append(icon('fa-ellipsis'));
            const read = textsButton(); read.hidden = !list().length;
            top.append(el('b', '', count(list().length)), find, read, more);
            if (!allowed() && list().length) say.append(offLine()); else say.textContent = (others ? Tx('They run from top to bottom, {others}.', { others }) : Tx('They run from top to bottom.'));
            box.append(...rows.map(s => one(s, { full: true })));
            if (!rows.length) box.append(el('div', 'empty', query.trim() ? Tx('Nothing found.') : Tx('This preset has none.')));
            box.addEventListener('pointerdown', dragStart); box.addEventListener('pointermove', dragMove); box.addEventListener('pointerup', e => dragEnd(e, true)); box.addEventListener('pointercancel', e => dragEnd(e, false));
            box.addEventListener('keydown', onKeys);
            box.addEventListener('keydown', e => {
                const id = e.target.closest?.('.rx')?.dataset.id;
                if (!e.altKey || !id || e.target.closest('.rxmore') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || api.readOnly()) return;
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

        // ---- Attach all that fit one prompt: shown first ----
        const clear = () => X.clearOnes(list(), tied, links);
        function drawPicking(into) {
            const now = new Set(clear()), l = picking.list.filter(s => now.has(s)), top = el('div', 'rxtop'), go = el('div', 'rxgo'), box = el('div', 'rxlist'), leave = () => { picking = null; api.draw(); };
            if (!l.length) { picking = null; drawAll(into); return; }
            const run = btn('hot', '', 'ui-plus-pe-regex-attach', () => { const t = l.filter(s => !picking.off.has(s)); picking = null; if (t.length) link(t.map(s => [s, goes(s)]), Tx('Attached {count}.', { count: count(t.length) })); else api.draw(); }), say = () => { run.textContent = Tx('Attach {l}', { l: l.filter(s => !picking.off.has(s)).length }); };
            say(); go.append(btn('', Tx('Leave it'), 'ui-plus-pe-regexes', leave), run);
            top.append(el('b', '', Tx('Attach to their prompts?')));
            box.append(...l.map(s => {
                const n = el('label', 'rxpick'), t = el('input'); t.type = 'checkbox'; t.checked = !picking.off.has(s); t.dataset.guide = 'ui-plus-pe-regex-attach';
                t.addEventListener('change', () => { if (t.checked) picking.off.delete(s); else picking.off.add(s); say(); });
                n.append(t, el('span', '', nameOf(s)), el('small', '', names(s)[0] || '')); return n;
            }));
            fill(into, [top, el('div', 'rxsay', Tx('Each of these fits one prompt. Attached, they move, copy and get deleted with it.')), go, box]);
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
        function runBoth(a, b, texts, limit = 4000) {
            stopRun?.(true);
            const code = `${X.runsOn}\n${X.compareOrders}\n${X.runOne}\nonmessage = e => { const { list, a, b, texts } = e.data, A = a.map(i => list[i]), B = b.map(i => list[i]); for (const t of texts) postMessage(compareOrders(A, B, [t], runOne)); postMessage(null); };`;
            return new Promise(done => {
                const out = { differ: [], checked: 0, stopped: true };
                let w = null, url = '', timer = 0;
                const end = off => { out.off = off === true; clearTimeout(timer); w?.terminate(); if (url) URL.revokeObjectURL(url); stopRun = null; done(out); };
                stopRun = end; timer = setTimeout(end, limit);
                try {
                    w = new Worker(url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
                    w.onmessage = e => { if (!e.data) { out.stopped = false; end(); return; } out.checked += e.data.checked; out.differ.push(...e.data.differ); };
                    w.onerror = end;
                    w.postMessage({ list: a.map(s => s && ready(s)), a: a.map((_, i) => i), b: b.map(s => a.indexOf(s)), texts });
                } catch { end(); }
            });
        }
        let stopRun = null;
        async function sort() {
            api.say(Tx('Comparing…'));
            await settled();
            const next = sorted(), preset = api.preset(), now = all(), at = orderNow();
            const r = await runBoth(now, next, samples());
            if (!api.isOpen() || api.preset() !== preset) return;
            if (r.off || all() !== now || orderNow() !== at) { if (!moving) api.say(''); return; }
            if (!r.differ.length && !r.stopped) { api.act(() => put(next), r.checked ? Tx('Sorted. Everything looks the same.') : Tx('Sorted.')); return; }
            compare = { next, now, differ: r.differ, stopped: r.stopped }; api.say(''); api.draw();
        }

        // ---- Attached ones follow their prompt ----
        // Each move is kept until it is worked out ({ ids, was, now: the orders, step: its Undo step }): several quick ones
        // are looked at together, and one that is taken back meanwhile drops out.
        function run(job) { job.done = following(job).catch(() => { if (moving === job) moving = null; }); }
        function follow(ids, was) {
            if (!works()) return;
            if (!moving) { if (!Object.values(attached()).some(to => to.some(id => ids.includes(id)))) return; moving = { moves: [], preset: api.preset() }; }
            moving.moves.push({ ids, was, now: api.order().map(o => ({ identifier: o.identifier })), step: api.step() });
            run(moving);
        }
        const settled = async () => { while (moving) await moving.done; };
        const orderNow = () => api.order().map(o => o.identifier).join('\n'), oursNow = () => api.settings()?.extensions?.[X.LINKS];
        async function following(job) {
            const token = job.token = {}, now = all(), at = orderNow(), ours = oursNow(), to = X.followAll(now, attached(), job.moves), same_ = () => all() === now && orderNow() === at && oursNow() === ours;
            if (!to.moved.length) { moving = null; if (job.busy) stopRun?.(true); return; }
            look(); job.busy = true;
            const r = await runBoth(now, to.scripts, samples(), 1500), n = to.moved.length, its = (n === 1 ? Tx('Its regex|Their regex', { n: new Set(job.moves.flatMap(m => m.ids)).size }) : Tx('Its {count} regexes|Their {count} regexes', { n: new Set(job.moves.flatMap(m => m.ids)).size, count: n }));
            if (moving !== job || job.token !== token) return;
            if (api.now() !== job.preset || api.preset() !== job.preset) { moving = null; return; }
            if (!same_()) { run(job); return; } // (something else was changed meanwhile)
            moving = null;
            if (!r.differ.length && !r.stopped) { put(to.scripts); api.along(job.moves); if (!api.busy()) api.say(Tx('{its} moved along.', { its })); return; }
            const what = (!r.differ.length ? Tx('{its} stays: comparing took too long.|{its} stay: comparing took too long.', { n, its }) : (r.differ.some(d => d.reply !== undefined) ? Tx('{its} stays: messages would look different.|{its} stay: messages would look different.', { n, its }) : Tx('{its} stays: the formats in your prompts would look different.|{its} stay: the formats in your prompts would look different.', { n, its })));
            const tell = () => { // (the notice of something done since comes first)
                if (!api.isOpen() || !same_()) return;
                if (api.busy()) { setTimeout(tell, 500); return; }
                api.say(what, [[Tx('Move anyway'), () => { if (same_()) api.act(() => put(to.scripts), Tx('Moved.')); }]]);
            };
            tell();
        }

        // These prompts are about to be deleted: run() does it to their regexes, keep() takes that back.
        function deleting(ids) {
            if (!works()) return null;
            const was = all(), d = X.deletedWith(was, attached(), ids);
            if (!d.gone.length) return { count: 0, run: () => { if (Object.keys(attached()).length) put(raw(), d.links); } };
            const left = was.filter(s => !d.gone.includes(s));
            return { count: d.gone.length, run: () => put(left, d.links), keep: () => { if (all() !== left) return false; put(was); return true; } };
        }
        // Another prompt just like it: its regexes belong to both. One that is only for the version shown is copied.
        function doubled(id, copy) {
            if (!works()) return;
            const now = attached(), r = api.versions(id), held = new Set((r?.list || []).flatMap(Y.regexesOf)), shown = r ? Y.regexesOf(r.list.find(v => v.id === r.on)) : [], to = { ...now };
            let next = raw(), any = false;
            for (const [k, l] of Object.entries(now)) {
                if (!l.includes(id) || (held.has(k) && !shown.includes(k))) continue;
                any = true;
                if (!held.has(k)) { to[k] = [...l, copy]; continue; }
                const twin = { ...structuredClone(all().find(s => s?.id === k)), id: api.newId() };
                next = next.flatMap(s => (s?.id === k ? [s, twin] : [s])); to[twin.id] = [copy];
            }
            if (any) put(next, to);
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
            const top = el('div', 'rxtop'), say = el('div', 'rxsay', !c.differ.length ? Tx('Comparing took too long, so messages may look different afterwards.') : replies ? Tx('This changes {replies} of the last messages.', { replies }) : Tx('The last messages stay the same, but the formats in your prompts would look different.')), box = el('div', 'rxdiff'), go = el('div', 'rxgo');
            top.append(el('b', '', Tx('Sort like the prompts?')));
            go.append(btn('', Tx('Leave it'), 'ui-plus-pe-regexes', () => { compare = null; api.draw(); }), btn('hot', Tx('Sort'), 'ui-plus-pe-regexes', () => { compare = null; if (all() === c.now) api.act(() => put(c.next), Tx('Sorted.')); else api.draw(); }));
            for (const d of c.differ.slice(0, 12)) { const [a, b] = pair(d), n = el('div', 'pair'), l = el('div'), r = el('div'); l.append(el('span', '', Tx('Now')), el('pre', '', a)); r.append(el('span', '', Tx('Sorted')), el('pre', '', b)); n.append(l, r); box.append(n); }
            fill(into, [top, say, go, box]);
        }

        // ---- What changed since saving ----
        const saved = () => { const l = api.saved()?.extensions?.regex_scripts; return Array.isArray(l) ? l : []; };
        const changes = () => (works() ? X.regexChanges(saved(), list(), { was: X.linksIn(api.saved()?.extensions, saved(), api.saved()?.prompts), is: attached() }) : []);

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
            LOOK, load, shot, restore, follow, deleting, doubled, onKeys, allowed: () => works() && allowed(), allow: () => { if (works()) allow(); }, disallow: () => { try { engine.disallowPresetScripts('openai', api.preset()); } catch { /* it stays on */ } },
            // (what follows a move is still being worked out)
            settled,
            pending: () => moving?.moves.slice(),
            // the window opened, or another preset was chosen in it
            start() { first = raw(); firstOk = works() && allowed(); atPrompt = false; open = ''; query = ''; compare = picking = making = null; tied = null; moving = null; visit++; },
            // (the first look at a large preset takes a moment: after the window is there)
            warm() { if (works() && !tied) look(); },
            isWarmed: () => !!tied,
            // other regexes than when the window opened, or than SillyTavern's own panel shows
            behind: () => works() && !moving && (raw() !== first || (works() && allowed()) !== firstOk),
            openAtPrompt() { atPrompt = true; },
            // Fast O(regexes) count per prompt from explicit attached links + cached ties (never triggers look()).
            counts() {
                const out = Object.create(null);
                if (!works()) return out;
                const byId = Object.create(null);
                const add = (pid, sid) => {
                    if (!pid || !sid) return;
                    (byId[pid] ||= new Set()).add(sid);
                };
                const ln = attached();
                for (const [sid, pids] of Object.entries(ln)) for (const pid of pids) add(pid, sid);
                if (tied) {
                    const scripts = list();
                    for (const s of scripts) {
                        if (!s || ln[s.id]) continue;
                        for (const pid of goes(s)) add(pid, s.id);
                    }
                }
                for (const [pid, set] of Object.entries(byId)) out[pid] = set.size;
                return out;
            },
            async end() {
                dragEnd(null, false);
                if (!works()) return;
                const v = visit, was = first, wasOk = firstOk;
                compare = picking = making = null; tester?.stop(); tester = null; testerFor = '';
                if (moving) await settled(); else stopRun?.(true); // (a move that is still being looked at is finished first)
                const now = raw(), ok = allowed(), other = now !== was || ok !== wasOk, seen = !same(screen(was, wasOk), screen(now, ok));
                if (v === visit) { first = now; firstOk = ok; tied = null; }
                if (other) await redrawPanel();
                if (seen) await redrawChat();
            },
            total: () => list().length, changes, drawAt, drawAll,
            make, fresh, canMake,
            show(id) { compare = picking = making = null; query = ''; open = id || ''; },
            // regexes that seem to go with these prompts and no other: they stay
            staying(ids) { if (!tied) return 0; look(); return list().filter(s => !s.disabled && !links[s.id] && goes(s).length && goes(s).every(id => ids.includes(id))).length; },
            back() { if (dragEnd(null, false)) return true; if (compare || picking) { compare = picking = null; api.draw(); return true; } if (making) { const free = !making.id; making = null; if (free) api.draw(); return free; } if (query) { query = ''; api.draw(); return true; } return false; },
            state: () => ({ works: works(), ready: !!tied, atPrompt, open, comparing: !!compare, picking: !!picking, making: making ? { id: making.id, screen: making.screen, ai: making.ai, formats: making.formats.map(f => f.shown), f: making.f?.shown || '' } : null, following: !!moving, attached: works() ? Object.keys(attached()).length : 0 }),
        };
    };
})();
