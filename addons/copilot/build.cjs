// Co-pilot: extensions for SillyTavern (Batch 69). The model sends the files with a look-up (try_extension): they run in the test
// SillyTavern (api.bench) together with a test it wrote itself, and it hears what went wrong. What was tried last is the draft of the
// session. Only "install_extension", a proposal with a card and a click, puts a draft into the user's SillyTavern: as an extension
// in their own data folder, never among SillyTavern's files. Undo takes it out again or puts the version before back.
'use strict';
const fs = require('fs');
const path = require('path');
const { fail, handleOf } = require('./apply-util.cjs');

const OPS = new Set(['install_extension']);
const MAX_FILES = 8, MAX_SIZE = 60000, MAX_TEST = 12000;
const FILE = /^[a-z0-9][a-z0-9_-]{0,40}\.(js|css|html|json|svg|txt|md)$/i;
const FOLDER = /^[a-z0-9][a-z0-9_-]{0,48}$/;
const MADE = 'SillyTavern Desktop Co-pilot';
const lines = s => String(s).split('\n').length;
const slug = name => String(name || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// ---- the files ----
// The manifest is written here, so the model can't get it wrong: its hooks are the functions index.js exports.
function manifestOf(d) {
    const js = d.files['index.js'] || '', has = n => new RegExp(`export\\s+(async\\s+)?function\\s+${n}\\b|export\\s+(const|let)\\s+${n}\\b|export\\s*\\{[^}]*\\b${n}\\b`).test(js);
    const hooks = Object.fromEntries([['activate', 'onActivate'], ['clean', 'onClean'], ['disable', 'onDisable']].filter(([, f]) => has(f)));
    return `${JSON.stringify({ display_name: d.name, loading_order: 100, js: 'index.js', ...(d.files['style.css'] ? { css: 'style.css' } : {}), author: MADE, version: `1.0.${Math.max(0, (d.version || 1) - 1)}`, ...(Object.keys(hooks).length ? { hooks } : {}), ...(d.intercept ? { generate_interceptor: d.intercept } : {}) }, null, 4)}\n`;
}
const whole = d => ({ ...d.files, 'manifest.json': manifestOf(d) });
// What the model sent, put on top of the draft → { draft, problem }
function merge(old, a) {
    const name = String(a.name || old?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), folder = slug(name);
    if (!FOLDER.test(folder)) return { problem: '"name" must be a short name with letters, like "Word counter"' };
    const base = old && old.folder === folder ? old : null, files = { ...(base?.files || {}) };
    if (a.files !== undefined && !isObject(a.files)) return { problem: '"files" must be an object: {"index.js": "...", "style.css": "..."}' };
    for (const [f, text] of Object.entries(a.files || {})) {
        if (f === 'manifest.json') { continue; } // (made by the app)
        if (!FILE.test(f)) return { problem: `"${f.slice(0, 60)}" can't be a file here: only names like index.js, style.css or panel.html, no folders` };
        if (text === null) { delete files[f]; continue; }
        if (typeof text !== 'string') return { problem: `the content of "${f}" must be text` };
        files[f] = text.replace(/\r\n/g, '\n');
    }
    for (const [i, e] of (a.edits || []).entries()) {
        const f = String(e?.file || 'index.js'), was = files[f];
        if (was === undefined) return { problem: `edits[${i}]: there is no file "${f.slice(0, 60)}" yet. It has: ${Object.keys(files).join(', ') || 'none'}. Send new files in "files"` };
        let find = String(e.find ?? '').replace(/\r\n/g, '\n'), n = find ? was.split(find).length - 1 : 0;
        if (!n) { const same = sameBut(was, find); if (same) { find = same; n = was.split(find).length - 1; } } // (only its spaces and line breaks are others)
        if (n !== 1) return { problem: `edits[${i}]: "find" is ${n ? `${n} times` : 'not'} in ${f}. ${n ? 'Take more of the lines around it' : `Copy it exactly from the file as it is now, or send the whole file again${near(was, find)}`}` };
        files[f] = was.replace(find, () => String(e.replace ?? '').replace(/\r\n/g, '\n'));
    }
    if (!files['index.js']?.trim()) return { problem: 'an extension needs an "index.js"' };
    if (Object.keys(files).length > MAX_FILES) return { problem: `at most ${MAX_FILES} files` };
    const size = Object.values(files).reduce((n, t) => n + t.length, 0);
    if (size > MAX_SIZE) return { problem: `it is too long (${size} characters, at most ${MAX_SIZE}): do less, or simpler` };
    const js = files['index.js'], intercept = /(?:globalThis|window)(?:\.|\[['"])([A-Za-z_$][\w$]*_interceptor)\b/.exec(js)?.[1] || '';
    return { draft: { name, folder, files, intercept, version: base?.version || 1 } };
}

// The one place in a file that is this text but for its spaces. null: none, or more than one
function sameBut(text, find) {
    const words = find.trim().split(/\s+/).filter(Boolean); if (words.join('').length < 12) return null;
    const hits = [...text.matchAll(new RegExp(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g'))]; return hits.length === 1 ? hits[0][0] : null;
}
// The lines of the file that are most like what was looked for
function near(text, find) {
    const lines = text.split('\n'), want = find.split('\n').map(l => l.trim()).filter(l => l.length > 5), at = want.map(w => lines.findIndex(l => l.trim() === w)).find(i => i >= 0);
    return at === undefined ? '' : `. The file has there:\n${lines.slice(Math.max(0, at - 3), at + want.length + 3).join('\n').slice(0, 1500)}`;
}

// ---- what it can do: read from its code, for the user ----
const CAN = [
    [/\beval\s*\(|new\s+Function\s*\(/, 'Runs code it puts together itself', true],
    [/\bimport\s*\(\s*[^'"`\s)]|\bimport\s*\(\s*`[^`]*\$\{/, 'Loads other code while it runs', true],
    [/\/api\/secrets|secret_state|SECRET_KEYS/, 'Looks at your API keys', true],
    [/\/api\/(characters|chats|groups)\/(delete|edit|save|rename|create|import)/, 'Changes or deletes characters or chats', true],
    [/\/api\/files\//, 'Keeps files in SillyTavern\'s data folder', false],
    [/generateQuietPrompt|generateRaw|sendGenerationRequest|sendStreamingRequest|ConnectionManagerRequestService|ChatCompletionService|TextCompletionService|\.generate\s*\(/, 'Asks your AI by itself, which can cost money', false],
    [/setExtensionPrompt|generate_interceptor|_interceptor\b|CHAT_COMPLETION_PROMPT_READY|GENERATE_AFTER_COMBINE_PROMPTS|GENERATE_BEFORE_COMBINE_PROMPTS/, 'Changes what your AI is told', false],
    [/\.chat\b|\bchat\s*[[.]|\{[^}]*\bchat\b[^}]*\}\s*=\s*(SillyTavern|getContext)/, 'Reads the open chat', false],
    [/saveChat\b|deleteLastMessage|deleteMessage|\.mes\s*=[^=]|addOneMessage|saveReply/, 'Changes messages or adds some', false],
    [/writeExtensionField|\bcharacters\s*\[/, 'Reads or changes character cards', false],
    [/navigator\.clipboard/, 'Uses the clipboard', false],
    [/getUserMedia|navigator\.geolocation|navigator\.usb|navigator\.bluetooth/, 'Asks for the microphone, camera, place or devices', true],
    [/chatMetadata/, 'Keeps something with each chat', false],
    [/extensionSettings|localStorage|localforage|accountStorage/, 'Keeps settings of its own', false],
];
function powers(files) {
    const code = Object.entries(files).filter(([f]) => /\.(js|html|css|svg|json)$/i.test(f)).map(([, t]) => t).join('\n');
    const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}()])\/\/.*$/gm, '$1');
    const hosts = [...new Set([...bare.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+(?::\d+)?)/gi)].map(m => m[1].toLowerCase()).filter(h => !/^www\.w3\.org$/.test(h)))];
    const out = [];
    if (hosts.length) out.push({ text: `Names these addresses: ${hosts.slice(0, 8).join(', ')}`, hot: true });
    // (an address that isn't written out can't be told)
    const calls = [...bare.matchAll(/\b(?:fetch|\$\.(?:ajax|get|post|getJSON|getScript)|new\s+WebSocket|new\s+EventSource|sendBeacon|XMLHttpRequest|\.open)\s*\(\s*([^,)]*)/g)].map(m => m[1].trim()).filter(x => x && !/^(['"`])(\/(?!\/)|https?:|wss?:)/.test(x) && !/^['"](GET|POST)['"]$/i.test(x));
    if (calls.length) out.push({ text: `Loads from an address that isn't written out in the code (${calls[0].slice(0, 40)})`, hot: true });
    for (const [re, text, hot] of CAN) if (re.test(bare)) out.push({ text, hot });
    return out.sort((a, b) => b.hot - a.hot);
}

// ---- trying it ----
// The helpers of a test. Nothing of them is needed in the extension itself.
const HARNESS = `async (code, limit) => {
    const c = () => SillyTavern.getContext(), sleep = ms => new Promise(r => setTimeout(r, ms)), log = []; let faults = 0;
    const one = x => { const e = typeof x === 'string' ? document.querySelector(x) : x?.jquery ? x[0] : x; if (!e) throw new Error('There is no ' + x + ' on the page.'); return e; };
    const t = { ctx: c, sleep, log: (...a) => { log.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ').slice(0, 500)); },
        until: async (f, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) { const v = await f(); if (v) return v; } throw new Error('It never came true: ' + String(f).slice(0, 200)); },
        click: async x => { one(x).click(); await sleep(150); }, text: x => one(x).innerText.trim(), seen: x => { const e = typeof x === 'string' ? document.querySelector(x) : x; return !!e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); },
        type: async (x, v) => { const e = one(x); if (e.type === 'checkbox') { if (e.checked !== !!v) e.click(); } else { e.focus(); e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } await sleep(150); },
        slash: async s => { const r = await c().executeSlashCommandsWithOptions(s, { handleParserErrors: false, handleExecutionErrors: false }); return r?.pipe; },
        like: async ({ model, postProcessing, streaming } = {}) => { const o = (await import('/scripts/openai.js')).oai_settings; if (model !== undefined) o.custom_model = String(model); if (postProcessing !== undefined) o.custom_prompt_post_processing = String(postProcessing); if (streaming !== undefined) o.stream_openai = !!streaming; },
        sent: () => (window.__benchSent || []).at(-1) || null,
        send: async s => { if (c().mainApi !== 'openai' || (await import('/scripts/openai.js')).oai_settings.chat_completion_source !== 'custom') throw new Error('Your test switched the connection away from the made-up AI: only that one can be reached here. Leave the source as it is; t.like({ model, postProcessing }) makes it look like the setup of the user.'); const n = c().chat.length; await t.type('#send_textarea', s); one('#send_but').click(); let still = 0, said = '';
            for (const end = Date.now() + 15000; Date.now() < end && still < 2500; await sleep(60)) {
                const rest = !c().isGenerating() && !document.body.dataset.generating; said = [...document.querySelectorAll('#toast-container .toast')].map(e => e.innerText.trim().replace(/\\s+/g, ' ')).join(' | ') || said;
                if (rest && c().chat.length >= n + 2) { await sleep(400); return c().chat.at(-1).mes; }
                still = rest ? still + 60 : 0;
            }
            if (faults) { faults--; return null; }
            throw new Error('No answer came' + (still ? '' : ' in 15 seconds') + '.' + (said ? ' The page says: ' + said.slice(0, 300) : '')); },
        answer: async s => { if (s?.error) faults++; console.debug(typeof s === 'string' ? '[bench answer]' + s : '[bench reply]' + JSON.stringify(s)); await sleep(120); },
        swipe: async s => { const i = c().chat.length - 1; if (i < 1 || c().chat[i].is_user) throw new Error('The last message is not a reply: t.send first.'); if (s !== undefined) await t.answer(s); const was = c().chat[i].swipe_id ?? 0; await c().swipe.right(); await t.until(() => !c().isGenerating() && !document.body.dataset.generating && (c().chat[i].swipe_id ?? 0) > was && c().chat[i].mes, 15000); await sleep(400); return c().chat[i].mes; },
        edit: async (i, s) => { const k = i < 0 ? c().chat.length + i : i, m = c().chat[k]; if (!m) throw new Error('There is no message ' + i); m.mes = String(s); if (Array.isArray(m.swipes)) m.swipes[m.swipe_id ?? 0] = m.mes; const { eventSource: ev, eventTypes: on } = c(); await ev.emit(on.MESSAGE_EDITED, k); c().updateMessageBlock(k, m); await ev.emit(on.MESSAGE_UPDATED, k); await sleep(200); },
        remove: async () => { await c().deleteLastMessage(); await sleep(200); },
        openChat: async name => { const i = c().characters.findIndex(x => x.name === name); if (i < 0) throw new Error('No character ' + name); const there = () => c().name2 === name && c().chat.length; for (let k = 0; k < 4 && !there(); k++) { await c().selectCharacterById(i); await t.until(there, 2500).catch(() => {}); } if (!there()) throw new Error('The chat with ' + name + ' did not open.'); await sleep(400); } };
    let timer; const past = new Promise((_, no) => { timer = setTimeout(() => no(new Error('The test took longer than ' + limit / 1000 + ' seconds.')), limit); });
    try { const f = new (Object.getPrototypeOf(async () => {}).constructor)('t', code), v = await Promise.race([f(t), past]); return { ok: true, value: v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v), log }; }
    catch (e) {
        // (the line of the test it stopped at: two lines stand before its first)
        const n = Number(/eval at[^\\n]*<anonymous>:(\\d+):\\d+\\)/.exec(String(e?.stack || ''))?.[1]) - 2, line = n > 0 ? code.split('\\n')[n - 1]?.trim().slice(0, 200) : '';
        return { ok: false, error: String(e?.message || e) + (line ? ' (line ' + n + ' of your test: ' + line + ')' : ''), log };
    } finally { clearTimeout(timer); }
}`;
const LOADED = folder => `(async () => { const m = await import('/scripts/extensions.js'), n = 'third-party/${folder}'; return { known: m.extensionNames.includes(n), drawer: [...document.querySelectorAll('#extensions_settings > *, #extensions_settings2 > *')].map(e => (e.querySelector('.inline-drawer-header')?.innerText || e.id || '').trim()).filter(Boolean) }; })()`;
// What the test SillyTavern says about it, as the model reads it
// more: { also: [{ folder, files }] with their manifests, look } (pack.cjs). draft null: only a look
// The test SillyTavern itself may end under it: then it is started again and the same is done once more. Only when that doesn't help
// either, somebody has to know (benchDown: no fault of what was tried).
async function trial(api, draft, test, more = {}) {
    for (let k = 0; ; k++) {
        try { return await once(api, draft, test, more); }
        catch (e) {
            const b = api.bench.info(); if (b.state === 'running') throw e;
            if (k) throw Object.assign(new Error(`The test SillyTavern ${e.starting ? 'doesn\'t start' : 'ended twice while this was tried'}: ${b.problem || e.message}`), { benchDown: true, starting: !!e.starting });
        }
    }
}
async function once(api, draft, test, more) {
    const { errorLines, OUTLINE } = require('./bench.cjs'), b = api.bench, out = [];
    try { await b.start(); } catch (e) { e.starting = true; throw e; }
    const several = !!(more.also || more.look);
    try { if (several) await b.trial(draft?.folder || '', draft?.files || null, more); else await b.trial(draft.folder, whole(draft)); }
    catch (e) {
        if (b.info().state !== 'running' || /name that can't be used/.test(e.message)) throw e;
        // (what was tried keeps the page from starting: a result, not a fault of the test SillyTavern)
        const errors = b.errors().filter(x => x.level !== 'warning'); return { ok: false, tested: false, errors: errors.length || 1, result: String(e.message).slice(0, 600), text: [`SillyTavern's page didn't start with it: ${e.message}`, ...(errors.length ? ['What went wrong:', ...errorLines(errors.slice(0, 12))] : [])].join('\n') };
    }
    const names = [draft, ...(more.also || [])].filter(Boolean), at = { known: true }, missing = []; for (const x of names) if (!(await b.run(LOADED(x.folder))).known) { at.known = false; missing.push(x.name || x.folder); }
    const startErrors = b.errors();
    let ran = null;
    if (test) {
        ran = await b.run(`(${HARNESS})(${JSON.stringify(String(test).slice(0, MAX_TEST))}, 25000)`, 32000).catch(e => { if (b.info().state !== 'running') throw e; return { ok: false, error: String(e.message || e), log: [] }; });
        if (b.info().state !== 'running') throw new Error('It ended during the test.'); await new Promise(r => setTimeout(r, 300));
    }
    // (of a stack only the lines in its own files)
    const own = several ? '/scripts/extensions/third-party/' : `/scripts/extensions/third-party/${draft.folder}/`, short = e => ({ ...e, where: e.where.replace(own, ''), text: e.text.replace(/http:\/\/127\.0\.0\.1:\d+/g, '').split('\n').filter(l => !/^\s+at /.test(l) || l.includes(own)).slice(0, 8).join('\n').replaceAll(own, '') });
    const errors = b.errors().map(short), bad = errors.filter(e => e.level !== 'warning'), ok = at.known && !bad.length && (!ran || ran.ok);
    out.push(at.known ? (several ? 'All of it was loaded.' : 'It was loaded.') : `SillyTavern didn't find ${several ? missing.join(', ') : 'it'}.`);
    out.push(bad.length ? 'What went wrong:' : 'No errors.', ...errorLines(bad.slice(0, 12)));
    if (ran) { out.push(ran.ok ? `Your test ran to its end. It returned: ${ran.value.slice(0, 3000) || '(nothing)'}` : `Your test stopped: ${ran.error.slice(0, 800)}`); if (ran.log.length) out.push(`It logged: ${ran.log.slice(0, 20).join(' | ').slice(0, 2000)}`); } else out.push('(No test was sent.)');
    const sent = await b.sent?.(); if (sent?.length) out.push(`The made-up AI was asked ${sent.length} time${sent.length === 1 ? '' : 's'}. The end of what it got last: ${sent.at(-1).slice(-700)}`);
    if (!ok) out.push('(Your files are kept as they are now: send only "edits", or the name and "test" alone to run it again.)');
    if (!ok || !test) out.push('', 'The page now:', (await b.run(OUTLINE).catch(() => '')).slice(0, 2500));
    void startErrors;
    return { ok, tested: !!ran, errors: bad.length, text: out.join('\n'), result: ran ? (ran.ok ? ran.value : ran.error).slice(0, 600) : '' };
}
// The draft of a session is the one that was sent last; the ones before it (an overhaul has several) go along in "others".
const OTHERS = 8, alone = d => { const { others: _, ...x } = d; return x; };
function keep(store, d, picture) { const was = store.get(), l = { ...(was?.others || {}), ...(was && was.folder !== d.folder ? { [was.folder]: alone(was) } : {}) }; delete l[d.folder]; const names = Object.keys(l).slice(-OTHERS); store.set({ ...alone(d), ...(names.length ? { others: Object.fromEntries(names.map(n => [n, l[n]])) } : {}) }, picture); }
const draftOf = (store, folder) => { const d = store.get(); return !folder || d?.folder === folder ? d : d?.others?.[folder] || null; };
// store: { get(), set(draft) } of the session
// (asked once more for the same look-up when its result had to be cut shorter: it isn't run again)
const told = new WeakMap();
async function tryIt(api, a, store) {
    if (told.has(a)) return told.get(a);
    if (!api.bench?.trial) throw new Error('this app is too old to build extensions: tell the user that they need a newer SillyTavern Desktop');
    if (String(a.test || '').length > MAX_TEST) throw new Error(`the test is too long (${String(a.test).length} characters, at most ${MAX_TEST}): test one thing at a time`);
    // (one of the session, else the installed one, when only corrections were sent)
    const want = slug(a.name), old = draftOf(store, want) || (want && a.edits?.length ? (await installed(api).catch(() => [])).find(e => e.folder === want) : null) || store.get(), m = merge(old, a);
    if (m.problem) throw new Error(m.problem);
    looks.delete(store.of || store);
    const d = m.draft; let r;
    try { r = await trial(api, d, a.test); }
    catch (e) { keep(store, { ...d, tried: null }); if (!e.benchDown) throw e; throw new Error(`${e.message}\nIt was already started again by itself, without luck. Your files are kept: to try the same again, send try_extension with the name and the test only. ${e.starting ? 'If that fails too, tell the user this reason, and that ⋯ → Test SillyTavern → Start anew may help.' : 'Something in the files or the test may end its server: try with less.'}`); }
    let picture = null; try { picture = await api.bench.picture({ width: 900 }); } catch { /* none */ }
    keep(store, { ...d, ...(a.test || (old?.folder === d.folder && old.test) ? { test: String(a.test || old.test) } : {}), tried: { ok: r.ok, tested: r.tested, errors: r.errors, result: r.result, at: Date.now() } }, picture);
    told.set(a, r.text);
    return r.text;
}

// ---- SillyTavern's own code and guides, to look things up in ----
const GUIDES = { extensions: 'st-writing-extensions', commands: 'st-stscript', macros: 'st-macros', generation: 'st-generation', lorebooks: 'st-world-info', texts: 'st-ui-text' };
const CODE = /^(public\/(script\.js|style\.css|index\.html|scripts\/.+\.(js|html)|css\/.+\.css|global\.d\.ts)|src\/(?:[\w-]+\/)*[\w.-]+\.js|\.agents\/skills\/[\w-]+\/SKILL\.md)$/;
const allowed = f => CODE.test(f) && !f.includes('..') && !/^public\/scripts\/extensions\/third-party\//.test(f);
// (some models read on and on and never try anything)
const looks = new WeakMap();
function nudge(store, text) { if (!store) return text; const n = (looks.get(store.of || store) || 0) + 1; looks.set(store.of || store, n); return n < 5 ? text : `${text}\n\n(That was look-up ${n} without a try. Send try_extension now: its errors tell you more than the code does.)`; }
function readCode(root, { guide, search, file, from }, room = 9000) {
    if (guide) { const g = GUIDES[guide]; if (!g) throw new Error(`There is no guide "${String(guide).slice(0, 40)}": there are ${Object.keys(GUIDES).join(', ')}.`); file = `.agents/skills/${g}/SKILL.md`; if (!fs.existsSync(path.join(root, file))) throw new Error('This SillyTavern has no such guide.'); }
    const norm = file ? String(file).replace(/\\/g, '/').replace(/^\.?\/+/, '') : '', full = norm && !allowed(norm) && allowed(`public/${norm}`) ? `public/${norm}` : norm;
    if (full) {
        if (!allowed(full) || !fs.existsSync(path.join(root, full))) throw new Error(`"${full.slice(0, 80)}" can't be read. Search first; files are like public/scripts/st-context.js, or src/endpoints/chats.js for its server.`);
        const all = fs.readFileSync(path.join(root, full), 'utf8').split(/\r?\n/), out = [];
        let i = Math.max(1, Number(from) || 1), size = 0;
        if (String(search || '').includes(' | ')) { const l = [...new Set(String(search).split(' | ').map(x => x.trim()).filter(Boolean))].slice(0, 5); return l.map(x => readCode(root, { file: full, search: x }, Math.floor(room / l.length)).slice(0, Math.floor(room / l.length))).join('\n'); }
        if (search) { const q = String(search).toLowerCase(), hits = all.map((l, n) => [n + 1, l]).filter(([, l]) => l.toLowerCase().includes(q)).slice(0, 40); return hits.length ? hits.map(([n, l]) => `${full}:${n}: ${l.trim().slice(0, 200)}`).join('\n') : `"${search}" isn't in ${full}.`; }
        for (; i <= all.length && size < room; i++) { const l = `${guide ? '' : `${i}: `}${all[i - 1].slice(0, 300)}`; out.push(l); size += l.length + 1; }
        return `${out.join('\n')}${i <= all.length ? `\n(${all.length - i + 1} more lines: go on with "from": ${i})` : ''}`;
    }
    const q = String(search || '').trim(); if (q.length < 3) throw new Error('Give "search" (at least 3 letters), "file" or "guide".');
    // (several at once: "nameOne | nameTwo"; each gets its share of the room)
    const list = [...new Set(q.split(' | ').map(x => x.trim()).filter(x => x.length >= 3))].slice(0, 5), each = list.length > 1 ? list : [q], files = codeFiles(root);
    return each.map(x => { const r = find(files, x, Math.floor(room / each.length)); return each.length > 1 ? `== ${x}\n${r}` : r; }).join('\n\n');
}
function codeFiles(root) {
    const out = [], walk = rel => { let l = []; try { l = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; } for (const e of l) { const f = `${rel}/${e.name}`; if (e.isDirectory()) { if (!/^(lib|third-party|locales|img|sounds|webfonts)$/.test(e.name)) walk(f); } else if (allowed(f)) out.push({ f, text: fs.readFileSync(path.join(root, f), 'utf8') }); } };
    walk('public'); walk('src'); return out;
}
// The lines with it, where it is made first; and when it is a name that is made in one place, all of that function too
function find(files, q, room) {
    const hits = [], made = [], near = [], name = /^[A-Za-z_$][\w$]*$/.test(q) ? q.replace(/\$/g, '\\$') : '', def = name && new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:(?:async\\s+)?function\\s*\\*?\\s*${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*=>|\\w+\\s*=>)|class\\s+${name}\\b)`);
    for (const { f, text } of files) { if (!text.includes(q)) continue; const lines = text.split(/\r?\n/); let k = 0; lines.forEach((l, n) => { if (!l.includes(q) || l.length >= 1000) return; if (def && def.test(l)) made.push({ f, lines, n }); if (k++ < 6) { hits.push(`${f}:${n + 1}: ${l.trim().slice(0, 180)}`); near.push({ f, lines, n }); } }); }
    if (!hits.length) return `"${q.slice(0, 60)}" isn't in SillyTavern's code.`;
    // (few places: what stands around them, too)
    if (!made.length && hits.length <= 3) return near.map(({ f, lines, n }) => `${f}:\n${lines.slice(Math.max(0, n - 4), n + 9).map((l, i) => `${Math.max(0, n - 4) + i + 1}: ${l.slice(0, 200)}`).join('\n')}`).join('\n\n').slice(0, room);
    const body = made.length === 1 ? bodyOf(made[0], Math.min(4500, Math.floor(room * 0.6))) : '';
    const out = []; let size = body.length; for (const h of hits.sort((a, b) => /export|function|=>/.test(b) - /export|function|=>/.test(a)).slice(0, 40)) { if (out.length && size + h.length > room) break; out.push(h); size += h.length + 1; }
    return out.join('\n') + (body ? `\n\n${body}` : '');
}
function bodyOf({ f, lines, n }, room) {
    const indent = /^\s*/.exec(lines[n])[0], out = []; let size = 0, i = n;
    for (; i < lines.length; i++) { const l = `${i + 1}: ${lines[i].slice(0, 300)}`; if (size + l.length > room) return `${f}, all of it from here:\n${out.join('\n')}\n(goes on: "file": "${f}", "from": ${i + 1})`; out.push(l); size += l.length + 1; if ((i > n && lines[i].startsWith(`${indent}}`)) || (i === n && /[};]\s*$/.test(lines[i]) && !/\{\s*$/.test(lines[i]))) break; }
    return `${f}, all of it:\n${out.join('\n')}`;
}

// A page of SillyTavern's code on GitHub: the same file is on this PC, in the user's version. Said with the page.
function hereToo(root, url, text) {
    const f = /^https?:\/\/(?:raw\.githubusercontent\.com\/SillyTavern\/SillyTavern\/(?:refs\/heads\/)?[^/]+\/|github\.com\/SillyTavern\/SillyTavern\/(?:blob|raw)\/[^/]+\/)([^?#]+)/i.exec(String(url || ''))?.[1];
    return f && allowed(f) && fs.existsSync(path.join(root, f)) ? `${text}\n\n(This file is on this PC too, in the user's own version: read_st_code {"file": "${f}", "search": "..."} finds a place in it, and read_st_code {"search": "nameOfAFunction"} gives the whole function. Use that, not the internet, for SillyTavern's code.)` : text;
}

// ---- the user's own SillyTavern ----
async function placeOf(api, folder) { const h = await handleOf(api), root = api.sillytavern.folder(); if (!fs.existsSync(path.join(root, 'data', h, 'settings.json'))) throw new Error('This SillyTavern keeps its data somewhere else, so nothing was written.'); return { rel: `data/${h}/extensions/${folder}`, dir: path.join(root, 'data', h, 'extensions', folder) }; }
// (only files an extension of ours can have: a picture read as text would be broken when it is written again. null: no extension)
const readDir = dir => { try { const l = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && FILE.test(e.name)); return l.length ? Object.fromEntries(l.map(e => [e.name, fs.readFileSync(path.join(dir, e.name), 'utf8')])) : null; } catch { return null; } };
// Somebody else's extension of that name: in the user's folder, or the one for all users, which ours would hide
const taken = async (api, folder) => { const now = readDir((await placeOf(api, folder)).dir); return now ? !ours(now) : fs.existsSync(path.join(api.sillytavern.folder(), 'public', 'scripts', 'extensions', 'third-party', folder, 'manifest.json')); };
const ours = files => { try { return JSON.parse(files['manifest.json']).author === MADE; } catch { return false; } };
const sameFiles = (a, b) => { const k = Object.keys(a || {}).sort(); return !!a && !!b && k.join() === Object.keys(b).sort().join() && k.every(f => a[f].replace(/\r\n/g, '\n') === b[f].replace(/\r\n/g, '\n')); };
async function installed(api) {
    const { dir } = await placeOf(api, 'x'), root = path.dirname(dir), out = [];
    let names = []; try { names = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory() && FOLDER.test(e.name)).map(e => e.name); } catch { /* none */ }
    for (const folder of names) { const files = readDir(path.join(root, folder)); if (files && ours(files)) { const m = JSON.parse(files['manifest.json']); delete files['manifest.json']; out.push({ name: m.display_name || folder, folder, files, version: (Number(String(m.version).split('.')[2]) || 0) + 1, intercept: m.generate_interceptor || '' }); } }
    return out;
}
// The code of one made here: of this session, or installed (then it becomes the draft, to go on from)
async function readOwn(api, a, store) {
    const have = await installed(api).catch(() => []), d = store.get(), want = slug(a.name), mine = want ? draftOf(store, want) : d;
    const x = want ? mine || have.find(e => e.folder === want) : d || (have.length === 1 ? have[0] : null);
    if (!x) return have.length ? `Extensions you made for the user: ${have.map(e => `"${e.name}"`).join(', ')}. Say which with "name".` : 'You made no extension yet that is installed.';
    if (x !== d) keep(store, { ...x, tried: x === mine ? x.tried : null });
    return [`"${x.name}"${x === mine ? ', as you sent it last' : ', as it is installed'}. try_extension with "edits" changes these files.`, ...Object.entries(x.files).map(([f, t]) => `--- ${f}\n${t}`), ...(x.test ? [`--- (your last test of it, for "test")\n${x.test}`] : [])].join('\n');
}

const nowThere = async (api, folder) => readDir((await placeOf(api, folder)).dir);
const nextVersion = before => { try { return Number(JSON.parse(before['manifest.json']).version.split('.')[2]) + 2; } catch { return 1; } };
async function currentOf(api, p, store) {
    const d = store?.get();
    if (!d) return { problem: 'there is nothing to install yet: send the files with try_extension first' };
    if (!d.tried) return { problem: 'it wasn\'t tried since it was changed: use try_extension first' };
    if (!d.tried.ok) return { problem: 'its last try went wrong: fix that first and try it again' };
    if (!d.tried.tested) return { problem: 'it was never tested: send try_extension again with a "test" that uses it' };
    const { dir } = await placeOf(api, d.folder), before = readDir(dir);
    if (await taken(api, d.folder)) return { problem: `the user has another extension in the folder "${d.folder}": give yours another name and try it again` };
    let old = 0; try { old = Number(JSON.parse(before['manifest.json']).version.split('.')[2]) + 1; } catch { /* new */ }
    const files = whole({ ...d, version: before ? old + 1 : 1 });
    return { name: d.name, folder: d.folder, files, before, powers: powers(d.files), result: d.tried.result, lines: Object.values(d.files).reduce((n, t) => n + lines(t), 0) };
}
// An extension's folder as a whole, or not at all: made beside the extensions (SillyTavern loads every folder among them that has a
// manifest), then swapped. files null: taken out. What isn't one of our files (a picture, a folder the user put in) stays.
// between: done when the old one is out of the way and nothing was written yet (the copy for Undo).
const IN_USE = 'Its folder is in use by another program (a file of it is open somewhere). Close that, then try again. Nothing was changed.';
async function swap(dir, files, between = () => {}) {
    for (const f of Object.keys(files || {})) if (!FILE.test(f)) throw new Error(`"${f}" can't be written.`);
    const aside = path.join(dir, '..', '..', `.copilot-${path.basename(dir)}`), tmp = `${aside}.new`, old = `${aside}.old`, rm = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rm(tmp); rm(old); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(path.dirname(dir), { recursive: true });
    try {
        for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) if (!e.isFile() || !FILE.test(e.name)) fs.cpSync(path.join(dir, e.name), path.join(tmp, e.name), { recursive: true });
        for (const [f, text] of Object.entries(files || {})) fs.writeFileSync(path.join(tmp, f), text);
        for (let i = 0; fs.existsSync(dir); i++) try { fs.renameSync(dir, old); } catch (e) { if (!/^(EPERM|EBUSY|EACCES)$/.test(e.code)) throw e; if (i > 4) throw Object.assign(new Error(IN_USE), { inUse: true }); await new Promise(r => setTimeout(r, 150)); }
        try { await between(); if (files || fs.readdirSync(tmp).length) fs.renameSync(tmp, dir); } catch (e) { if (fs.existsSync(old)) fs.renameSync(old, dir); throw e; }
    } finally { rm(tmp); }
    try { rm(old); } catch { /* out of SillyTavern's sight, and gone with the next one */ }
}
async function apply(api, p) {
    const s = p.shown; if (!s?.files) return fail('This extension wasn\'t checked when it was made: ask the co-pilot again.');
    const { rel, dir } = await placeOf(api, s.folder), now = readDir(dir);
    if (now ? !sameFiles(now, s.before) : s.before) return fail('The extension in your SillyTavern was changed after this was made: ask the co-pilot again.');
    const target = { name: s.name, folder: s.folder }; let journal;
    try { await swap(dir, s.files, async () => { journal = await api.changes.record({ folder: api.sillytavern.folder(), kind: 'extension', target, before: now, after: s.files, files: [...new Set([...Object.keys(now || {}), ...Object.keys(s.files)])].map(f => `${rel}/${f}`) }); }); } catch (e) { if (e.inUse) return fail(e.message); throw e; }
    return { ok: true, change: { journal, op: p.op, target, file: rel }, reload: true, ...(await switchOn(api, s.folder)) };
}
// It was switched off, perhaps because of the fault this one mends: installed means on.
async function switchOn(api, folder) {
    const repair = require('./repair.cjs'); try {
        const x = (await repair.installed(api)).list.find(e => e.folder === folder); if (!x || x.on) return {};
        const r = await repair.turn(api, folder, true, { kept: true }); return { note: r.ok ? 'It was switched off in SillyTavern: it is on again.' : 'It is switched off in SillyTavern: switch it on under Extensions.' };
    } catch { return {}; }
}
async function undo(api, change, e, { choice } = {}) {
    const { dir } = await placeOf(api, e.target?.folder || change.target.folder), now = readDir(dir);
    if (!now && !e.before) return { ok: true, how: 'item', reload: true };
    if (choice !== 'mine' && !sameFiles(now, e.after)) return { conflict: { current: now ? 'Its files were changed after it was installed.' : 'It isn\'t there any more.', before: e.before ? 'The version before' : 'Not installed', after: 'The version the co-pilot installed' } };
    try { await swap(dir, e.before || null); } catch (x) { if (x.inUse) return fail(x.message); throw x; }
    return { ok: true, how: 'item', reload: true };
}

module.exports = { taken, nowThere, nextVersion, HARNESS, nudge, OPS, FILE, GUIDES, merge, manifestOf, whole, powers, trial, tryIt, readCode, hereToo, installed, readOwn, currentOf, apply, undo, slug, sameFiles };
