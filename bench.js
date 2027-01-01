// bench.js — the test SillyTavern (Batch 68): a second SillyTavern where new things are tried, so nobody's chats are touched.
//
// <userData>/bench/SillyTavern   SillyTavern's own files, copied from the user's folder (about 65 MB): only what belongs to
//                                SillyTavern, never data, settings, keys, extensions or plugins. Its modules are a link to the
//                                user's node_modules, which are only read.
// <userData>/bench/data          its own data: made-up characters, chats and an AI that is made up too (bench-ai.js)
//
// Its page runs in a hidden window with a session of its own that is never kept. It reaches the test server and nothing else:
// not the internet, not the user's SillyTavern. What goes wrong in the page or the server is collected (errors()).
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';

const IDLE = 15 * 60 * 1000;  // stopped after so long without use
const SKIP = /^(data|node_modules|\.git|backups|plugins|dist|config\.yaml|config\.conf|secrets\.json|whitelist\.txt|cache|access\.log|\.st-.*|public[\\/]scripts[\\/]extensions[\\/]third-party)([\\/]|$)/i;
const NOISE = /^(%c|\[HMR\]|Deprecat|DevTools|Third-party cookie|\[Violation\])|preload for .* was not used|Electron Security Warning|ResizeObserver loop|^\[Thumbnails\]/i;

// What stands in the page when it is ready
const READY = `(async () => { try { const s = await import('/script.js'); return s.settingsReady === true && !!window.SillyTavern?.getContext && !document.querySelector('.splash-screen, #preloader'); } catch { return false; } })()`;
// Made-up people and a chat, once. The first card, Seraphina, is SillyTavern's own.
const SEED = `(async () => {
    const S = await import('/script.js'), wait = async (ok, ms = 15000) => { for (let t = 0; t < ms && !ok(); t += 100) await new Promise(r => setTimeout(r, 100)); return ok(); }, c = () => SillyTavern.getContext();
    if (!c().characters.length) await S.getCharacters();
    const make = async (name, description, first_mes, tags) => {
        if (c().characters.some(x => x.name === name)) return;
        const f = new FormData(); for (const [k, v] of Object.entries({ ch_name: name, description, first_mes, tags, personality: '', scenario: 'A lighthouse at the end of a stone pier.', mes_example: '', creator_notes: 'Made up for tests.', talkativeness: '0.5', world: '', extensions: '{}' })) f.append(k, v);
        const r = await fetch('/api/characters/create', { method: 'POST', headers: S.getRequestHeaders({ omitContentType: true }), body: f }); if (!r.ok) throw new Error('character ' + r.status);
    };
    await make('Lantern Keeper', 'Keeps the light of the harbour. Dry humour, few words, ink on her fingers.', '*The lamp is out again.* "Hold this," *she says, and puts a lantern into your hand.*', 'test, harbour');
    await make('Ferry Captain', 'Knows every rock in the bay and hits one of them each year.', '"Mind the step," *he says, too late.*', 'test, harbour');
    await S.getCharacters();
    const i = c().characters.findIndex(x => x.name === 'Lantern Keeper'); await c().selectCharacterById(i); if (!await wait(() => c().getCurrentChatId?.() && c().chat.length)) throw new Error('the chat did not open');
    if (c().chat.length < 6) {
        const t0 = Date.now() - 3600000, say = ['Is it always this dark here?', '*She trims the wick.* "Only at night."', 'How long have you been the keeper?', '"Since the last one stopped counting." *She writes a number into the book.* "**Four hundred and six** days."', 'What is the number for?', '"Ships," *she says.*\\n\\n"And the ones that did not come."'];
        say.forEach((mes, n) => { const user = n % 2 === 0, send_date = new Date(t0 + n * 60000).toISOString(), extra = !user && n === 3 ? { reasoning: 'They want to know how long. The number matters more than the time.', reasoning_duration: 1800 } : {}; c().chat.push({ name: user ? c().name1 : c().name2, is_user: user, is_system: false, send_date, mes, extra, ...(user ? {} : { swipes: [mes, mes + ' *The wind answers first.*'], swipe_id: 0, swipe_info: [{ send_date, extra }, { send_date, extra: {} }] }) }); });
        await c().saveChat(); await c().printMessages();
    }
    await S.saveSettings(); return { characters: c().characters.length, messages: c().chat.length };
})()`;

// In front of the test server: nothing but its own AI on this PC can be reached, and no other program is started. So what is tried in
// its page can't get out through the server either (it has routes that load any address).
const GUARD = `'use strict';
const net = require('net'), cp = require('child_process'), ok = new Set(String(process.env.ST_BENCH_PORTS || '').split(','));
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
    const o = Array.isArray(a[0]) ? a[0][0] : a[0] && typeof a[0] === 'object' ? a[0] : { port: a[0], host: typeof a[1] === 'string' ? a[1] : 'localhost' };
    if (!o.path && ok.has(String(o.port)) && /^(127\\.0\\.0\\.1|localhost|::1)$/.test(o.host || 'localhost')) return connect.apply(this, a);
    process.stderr.write('[held back] ' + (o.path || (o.host || 'localhost') + ':' + o.port) + '\\n');
    process.nextTick(() => this.destroy(Object.assign(new Error('The test SillyTavern has no internet.'), { code: 'ENETUNREACH' })));
    return this;
};
for (const k of ['spawn', 'execFile', 'exec', 'fork', 'spawnSync', 'execFileSync', 'execSync']) { const f = cp[k]; cp[k] = (c, ...a) => f('st-bench-starts-no-programs', ...(Array.isArray(a[0]) ? [[], ...a.slice(1)] : a)); }
require('module').syncBuiltinESMExports();
`;

// In front of its page: an error that is only logged says where it came from too (SillyTavern catches those of extensions and logs them).
const PRELOAD = `require('electron').contextBridge.executeInMainWorld({ func: () => { for (const k of ['error', 'warn']) { const f = console[k].bind(console); console[k] = (...a) => f(...a.map(x => (x instanceof Error && x.stack ? x.stack : x))); }
    // (when each extension began and had run: SillyTavern loads them one after the other)
    const T = window.__benchTimes = {}; new MutationObserver(l => { for (const m of l) for (const e of m.addedNodes) { const n = e.tagName === 'SCRIPT' && /\\/scripts\\/extensions\\/((?:third-party\\/)?[^/]+)\\//.exec(e.src)?.[1]; if (n) { T[n] = [performance.now(), 0]; e.addEventListener('load', () => { T[n][1] = performance.now(); }); } } }).observe(document, { childList: true, subtree: true }); } });\n`;

// The time of each sample of a profile goes to the extension nearest to where the code was, up its callers ('': SillyTavern itself).
export function cpuOf(profile) {
    const by = new Map(profile.nodes.map(n => [n.id, n])), up = new Map(), who = new Map(), out = {};
    for (const n of profile.nodes) for (const c of n.children || []) up.set(c, n.id);
    const of = id => { const path = []; let w = null; for (let i = id; i !== undefined && w === null; i = up.get(i)) { if (who.has(i)) { w = who.get(i); break; } path.push(i); const m = /\/third-party\/([^/]+)\//.exec(by.get(i)?.callFrame.url || ''); if (m) w = decodeURIComponent(m[1]); } for (const i of path) who.set(i, w ?? ''); return w ?? ''; };
    (profile.samples || []).forEach((id, i) => { const f = by.get(id)?.callFrame.functionName; if (f === '(idle)' || f === '(program)') return; const w = of(id); out[w] = (out[w] || 0) + Math.max(0, profile.timeDeltas[i + 1] ?? 0) / 1000; });
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v)]));
}

export function createBench({ userData, stRoot, freePort, startServer, stopServer, startAi, log, BrowserWindow, session, title = 'Test SillyTavern', changed = () => {}, quitting = () => false }) {
    const root = path.join(userData, 'bench'), code = path.join(root, 'SillyTavern'), data = path.join(root, 'data'), stampFile = path.join(root, 'stamp.json');
    let srv = null, ai = null, win = null, port = 0, state = 'stopped', problem = '', busy = null, idle = null, ses = null, step = '';
    let guests = false; // (copies of the user's extensions are in it, for a check)
    let hung = false; // (its page crashed or keeps itself busy without end: nothing in it answers until it is loaded anew)
    let entries = [], usual = new Set(); // (usual: what it says by itself at every start)
    const plain = text => text.split('\n')[0].replace(/\d+/g, '#');
    const readStamp = () => { try { return JSON.parse(fs.readFileSync(stampFile, 'utf8')); } catch { return null; } };
    const set = (s, p = '') => { state = s; problem = p; step = ''; changed(); };
    const doing = s => { step = s; changed(); };
    const used = () => { clearTimeout(idle); idle = setTimeout(() => { if (info().visible) used(); else stop().catch(() => {}); }, IDLE); idle.unref?.(); };

    // ---- what goes wrong ----
    function note(from, level, text, where = '') {
        text = String(text).replace(/\x1b\[[0-9;]*m/g, '').trim().slice(0, 1500);
        if (!text || NOISE.test(text) || usual.has(plain(text))) return null;
        const same = entries.find(e => e.from === from && e.text === text && e.where === where);
        if (same) { same.count++; same.at = Date.now(); return same; }
        entries.push({ from, level, text, where, count: 1, at: Date.now() });
        const made = entries.at(-1); if (entries.length > 200) entries.shift();
        return made;
    }
    // A line of the server that is an error (the stack below it belongs to it)
    let last = null;
    function serverLine(line) {
        if (/^\s+at /.test(line) && last) { if (last.text.length < 1200) last.text += `\n${line.trimEnd()}`; return; }
        last = null;
        const held = /^\[held back\] (.+)/.exec(line); if (held) { note('server', 'blocked', `It wanted to reach ${held[1].slice(0, 200)}`); return; }
        if (/(error|exception)\b|\b(cannot|failed|unhandled)\b/i.test(line)) last = note('server', 'error', line);
    }

    // ---- its files ----
    const git = args => new Promise(r => execFile('git', args, { cwd: stRoot(), windowsHide: true, maxBuffer: 32e6 }, (e, out) => r(e ? null : out)));
    async function versionOf() {
        const src = stRoot(); let version = '';
        try { version = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version; } catch { return null; }
        const head = (await git(['rev-parse', 'HEAD']))?.trim();
        return { version, commit: head || `v${version}`, from: path.resolve(src).toLowerCase() };
    }
    async function filesOf(src) {
        const out = await git(['ls-files', '-z']), list = out ? out.split('\0').filter(Boolean) : null;
        if (list?.length > 200) return list.filter(f => !SKIP.test(f) || /third-party[\\/]\.gitkeep$/.test(f));
        const found = []; // (a folder without git: everything but what is the user's)
        const walk = rel => { for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) { const f = rel ? `${rel}/${e.name}` : e.name; if (SKIP.test(f) || e.isSymbolicLink()) continue; if (e.isDirectory()) walk(f); else found.push(f); } };
        walk(''); return found;
    }
    async function copy() {
        const want = await versionOf(), src = stRoot(), have = readStamp();
        if (!want) throw new Error('SillyTavern isn\'t installed in the folder the launcher uses.');
        if (!fs.existsSync(path.join(src, 'node_modules'))) throw new Error('SillyTavern\'s modules are missing: start it once from the launcher.');
        const link = path.join(code, 'node_modules');
        if (have && have.commit === want.commit && have.from === want.from && fs.existsSync(path.join(code, 'server.js')) && fs.existsSync(path.join(link, 'express'))) return false;
        doing('Copying SillyTavern…');
        dropCode();
        const list = await filesOf(src);
        for (let i = 0; i < list.length; i += 64) await Promise.all(list.slice(i, i + 64).map(async f => {
            const to = path.join(code, f); await fs.promises.mkdir(path.dirname(to), { recursive: true });
            await fs.promises.copyFile(path.join(src, f), to).catch(e => { if (e.code !== 'ENOENT') throw e; }); // (a file of theirs that is deleted there)
        }));
        fs.mkdirSync(path.join(code, 'public', 'scripts', 'extensions', 'third-party'), { recursive: true });
        fs.symlinkSync(path.join(src, 'node_modules'), link, 'junction');
        fs.writeFileSync(stampFile, JSON.stringify({ ...want, at: Date.now() }));
        return true;
    }
    // The link goes first, by itself: nothing may ever be deleted through it.
    function dropCode() {
        const link = path.join(code, 'node_modules');
        try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); else throw new Error('The modules of the test SillyTavern are no link: its folder was left alone.'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        fs.rmSync(code, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        fs.rmSync(stampFile, { force: true });
    }

    // ---- running ----
    async function begin(again = false) {
        set('starting'); entries = []; last = null; usual = new Set(); hung = false; let before = false;
        try {
            fs.mkdirSync(root, { recursive: true });
            const copied = await copy();
            // Nothing of the last run: an extension that was tried last, or the user's from a check that was cut off. Its errors would be
            // taken for what SillyTavern says at every start, and never be told again.
            guests = false; if (fs.existsSync(own)) { fs.rmSync(path.join(own, 'extensions'), gone); toBase(); }
            // (another copy of the app may take the port between looking and listening)
            let aiPort = 0; const taken = [];
            for (let k = 0; !ai; k++) { aiPort = await freePort(20431, taken); try { ai = await startAi(aiPort, { asked: body => hand(body) }); } catch (e) { if (e.code !== 'EADDRINUSE' || k > 4) throw e; taken.push(aiPort); } }
            const settings = path.join(data, 'default-user', 'settings.json'), fresh = !fs.existsSync(settings); before = !again && !(copied && fresh);
            const guard = path.join(root, 'guard.cjs'); fs.writeFileSync(guard, GUARD);
            let said = false; // (that it listens: from its own mouth)
            const run = () => startServer(code, port, 'test SillyTavern', { quiet: true, args: ['--require', guard], onLine: (line, err) => { if (/listening on/i.test(line)) said = true; if (err || /error/i.test(line)) serverLine(line); }, serverArgs: ['--configPath', path.join(root, 'config.yaml'), '--dataRoot', data, '--listen', 'false', '--browserLaunchEnabled', 'false'],
                env: { ST_BENCH_PORTS: `${aiPort},${port}`, SILLYTAVERN_EXTENSIONS_AUTOUPDATE: 'false', SILLYTAVERN_EXTENSIONS_MODELS_AUTODOWNLOAD: 'false', SILLYTAVERN_ENABLESERVERPLUGINS: 'false', SILLYTAVERN_ENABLEUSERACCOUNTS: 'false', SILLYTAVERN_BASICAUTHMODE: 'false', SILLYTAVERN_SSL_ENABLED: 'false', SILLYTAVERN_BACKUPS_CHAT_ENABLED: 'false' } });
            doing(fresh ? 'Starting it for the first time…' : 'Starting it…');
            // Another copy of the app may take the port just then. Its server would answer in the place of ours: so ours must have said that it runs.
            let up = false;
            for (let k = 0; k < 4 && !up; k++) {
                said = false; port = await freePort(20432, [aiPort, ...taken]); srv = run(); up = await srv.ready;
                for (const end = Date.now() + 20000; up && !said && !srv.exited && Date.now() < end;) await new Promise(r => setTimeout(r, 100));
                if (up && !srv.exited) break;
                const lost = up || entries.some(e => /EADDRINUSE|already in use/i.test(e.text)); up = false; if (!lost) break;
                await stopServer(srv).catch(() => {}); srv = null; taken.push(port); entries = []; last = null;
            }
            if (!up) throw new Error(`Its server didn't start.${entries.length ? ` ${entries.at(-1).text.split('\n')[0]}` : ''}`);
            prepare(settings, ai.url);
            const mine = srv; srv.child?.once?.('exit', () => { if (srv === mine && state === 'running') alone(async () => { if (srv !== mine) return; await teardown(); const why = entries.findLast(e => e.from === 'server' && e.level === 'error')?.text.split('\n')[0]; log(`The test SillyTavern: its server ended by itself.${why ? ` ${why}` : ''}`); set('broken', `Its server ended.${why ? ` ${why}` : ''}`); }); });
            doing('Opening its page…');
            await openPage();
            const made = await within(win.webContents.executeJavaScript(SEED), 40000).catch(e => { throw new Error(`Its test chat couldn't be made: ${String(e.message || e).slice(0, 200)}`); });
            await new Promise(r => setTimeout(r, 400));
            keepBase();
            log(`The test SillyTavern runs on port ${port} (${made.characters} made-up characters).`);
            usual = new Set(entries.filter(e => e.level !== 'blocked').map(e => plain(e.text))); entries = []; // (what SillyTavern says by itself at a start isn't about what is tried)
            set('running'); used();
            return info();
        } catch (e) {
            await teardown();
            // What an earlier run left in it may be why. All of it is made up, so it is made anew, once.
            if (before && !quitting()) { log(`The test SillyTavern didn't start (${String(e.message || e)}): it is made anew.`); try { clean(); dropCode(); return await begin(true); } catch (e2) { set('broken', String(e2.message || e2)); throw e2; } }
            set('broken', String(e.message || e)); throw e;
        }
    }
    function clean() { fs.rmSync(full, { force: true }); fs.rmSync(base, gone); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.rmSync(path.join(root, 'config.yaml'), { force: true }); }
    // What its AI was asked goes to its page too, before the answer does: a test looks at it there (t.sent())
    async function hand(body) { if (alive() && !hung) await within(win.webContents.executeJavaScript(`(window.__benchSent ??= []).push(${JSON.stringify(body)}); window.__benchSent.splice(0, window.__benchSent.length - 20); 1`), 3000).catch(() => {}); }
    // Past its first run, with the made-up AI chosen. Before the page reads it.
    function prepare(file, url) {
        const s = JSON.parse(fs.readFileSync(file, 'utf8'));
        Object.assign(s, { firstRun: false, username: 'Tester', main_api: 'openai' });
        s.power_user = { ...s.power_user, auto_connect: true };
        s.oai_settings = { ...s.oai_settings, chat_completion_source: 'custom', custom_url: url, custom_model: 'made-up', stream_openai: true, openai_max_context: 32000 };
        fs.writeFileSync(file, JSON.stringify(s, null, 4));
    }
    // How its data was when it had started: what is tried begins from there each time, whatever was done in it before. All of it but what
    // is big or made anew by SillyTavern itself. Its folders are emptied, never deleted: ten minutes after its first save SillyTavern
    // looks into "backups", and its server ends when that isn't there. (And no copy of its settings stays: the user's own for their
    // extensions may be in it.)
    const base = path.join(root, 'base'), own = path.join(data, 'default-user'), full = path.join(root, 'base.json'), KEEP = /^(backups|extensions|thumbnails|backgrounds|assets|vectors|stats\.json|content\.log|_.*)$/i, gone = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 };
    function mirror(from, to, top = false) {
        fs.mkdirSync(to, { recursive: true }); const list = fs.readdirSync(from, { withFileTypes: true }).filter(e => !(top && KEEP.test(e.name))), names = new Set(list.map(e => e.name));
        for (const e of fs.readdirSync(to, { withFileTypes: true })) if (!names.has(e.name) && !(top && KEEP.test(e.name))) { const x = path.join(to, e.name); if (top && e.isDirectory()) for (const f of fs.readdirSync(x)) fs.rmSync(path.join(x, f), gone); else fs.rmSync(x, gone); }
        for (const e of list) {
            const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) { mirror(a, b); continue; } if (!e.isFile()) continue;
            const x = fs.statSync(a), y = fs.statSync(b, { throwIfNoEntry: false }); if (y && y.size === x.size && Math.abs(y.mtimeMs - x.mtimeMs) < 2) continue;
            fs.copyFileSync(a, b); fs.utimesSync(b, x.atime, x.mtime);
        }
    }
    function keepBase() { fs.rmSync(full, { force: true }); mirror(own, base, true); fs.writeFileSync(full, '{}'); }
    function toBase() { const b = path.join(own, 'backups'); fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(b)) fs.rmSync(path.join(b, f), gone); if (fs.existsSync(full)) mirror(base, own, true); }
    // (what its page keeps by itself)
    const freshPage = () => ses.clearStorageData({ storages: ['localstorage', 'indexdb', 'cachestorage', 'serviceworkers', 'filesystem'] }).catch(() => {});
    async function openPage() {
        const partition = 'bench', home = `http://127.0.0.1:${port}`;
        ses = session.fromPartition(partition); // not "persist:": nothing kept
        await ses.clearStorageData().catch(() => {});
        // Only the test server: not the internet, and not the user's SillyTavern on this PC.
        ses.webRequest.onBeforeRequest((d, done) => {
            const ok = d.url.startsWith(`${home}/`) || d.url.startsWith(`ws://127.0.0.1:${port}/`) || /^(data|blob|devtools|about):/.test(d.url);
            if (!ok) note('page', 'blocked', `It wanted to load ${d.url.slice(0, 300)}`);
            done({ cancel: !ok });
        });
        ses.setPermissionRequestHandler((_w, _p, done) => done(false)); ses.setPermissionCheckHandler(() => false);
        ses.removeAllListeners('will-download'); ses.on('will-download', e => { e.preventDefault(); note('page', 'blocked', 'It wanted to download a file.'); });
        const preload = path.join(root, 'preload.cjs'); fs.writeFileSync(preload, PRELOAD);
        win = new BrowserWindow({ show: false, width: 1280, height: 820, title, autoHideMenuBar: true, webPreferences: { partition, preload, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, disableDialogs: true, spellcheck: false } });
        const wc = win.webContents; wc.setAudioMuted(true);
        win.on('page-title-updated', e => e.preventDefault());
        win.on('close', e => { if (win && state !== 'closing' && !quitting()) { e.preventDefault(); win.hide(); changed(); } });
        // (a script of the page can close its window for good)
        const own = win; win.on('closed', () => { if (win === own && state === 'running') { win = null; alone(async () => { await teardown(); set('broken', 'A script closed its page.'); }); } });
        wc.setWindowOpenHandler(({ url }) => { note('page', 'blocked', `It wanted to open ${url.slice(0, 300)}`); return { action: 'deny' }; });
        wc.on('will-navigate', e => { if (!e.url.startsWith(`${home}/`)) e.preventDefault(); });
        wc.on('will-prevent-unload', e => e.preventDefault()); // (no question of the page holds it up)
        wc.on('console-message', e => { if (e.message.startsWith('[bench reply]')) { try { ai?.next?.push(JSON.parse(e.message.slice(13))); } catch { /* no JSON */ } return; } if (e.message.startsWith('[bench answer]')) { ai?.next?.push(e.message.slice(14)); return; } const level = e.level === 'error' ? 'error' : e.level === 'warning' ? 'warning' : ''; if (level) note('page', level, e.message, e.sourceId ? `${e.sourceId.replace(home, '')}:${e.lineNumber}` : ''); });
        wc.on('render-process-gone', (_e, d) => { hung = true; if (!quietCrash) note('page', 'error', `The page crashed (${d.reason}).`); });
        await load();
    }
    // (an answer that never comes, from a page that hangs)
    const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('The page doesn\'t answer.')), ms); t.unref?.(); })]).finally(() => clearTimeout(t)); };
    // Extensions of the user (copies of their code, never the ones they use) for a check: which of them breaks or slows the page.
    const guestsAt = path.join(data, 'default-user', 'extensions');
    async function borrow(list) {
        await blank(); fs.rmSync(guestsAt, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); guests = true;
        for (const x of list) {
            if (!/^[^\\/:*?"<>|]{1,120}$/.test(x.folder) || /^\.+$/.test(x.folder)) throw new Error('A name that can\'t be used.');
            const from = path.resolve(x.from);
            await fs.promises.cp(from, path.join(guestsAt, x.folder), { recursive: true, filter: async f => !/^(\.git|node_modules)$/.test(path.basename(f)) && (f === from || !(await fs.promises.lstat(f)).isSymbolicLink()), ...((await fs.promises.lstat(from)).isSymbolicLink() ? { dereference: true } : {}) });
        }
    }
    // One start of its page with some of them off. → { ready, ms, times: { name: ms }, error }
    async function round({ off = [], settings = null, limit = 30000 } = {}) {
        if (!guests) throw new Error('There are no extensions to check in it.');
        const wc = win.webContents; await blank(); await freshPage(); toBase();
        const file = path.join(own, 'settings.json'), s = JSON.parse(fs.readFileSync(file, 'utf8'));
        s.extension_settings = { ...settings, ...s.extension_settings, disabledExtensions: [...off] }; fs.writeFileSync(file, JSON.stringify(s));
        entries = []; last = null; ai.seen?.splice(0); const t0 = Date.now(); let ready = false, error = '';
        wc.loadURL(`http://127.0.0.1:${port}/`).catch(() => {});
        while (!ready && Date.now() - t0 < limit) { await new Promise(r => setTimeout(r, 60)); ready = !!await within(wc.executeJavaScript(READY), 5000).catch(() => false); }
        const ms = Date.now() - t0; let times = {};
        if (ready) {
            const T = await within(wc.executeJavaScript('window.__benchTimes || {}'), 5000).catch(() => ({})), l = Object.entries(T).sort((a, b) => a[1][0] - b[1][0]);
            times = Object.fromEntries(l.map(([n, [a, b]], i) => [n, Math.max(0, Math.round((l[i + 1]?.[1][0] ?? (b || a)) - a))]));
            await within(wc.executeJavaScript(SEED), 20000).catch(e => { error = String(e.message || e).slice(0, 300); }); await new Promise(r => setTimeout(r, 400));
            hung = false;
        } else await crash();
        changed(); return { ready, ms, times, error };
    }
    let quietCrash = false;
    async function crash() { hung = quietCrash = true; win?.webContents.forcefullyCrashRenderer(); await new Promise(r => setTimeout(r, 300)); quietCrash = false; }
    // Away from the page that is open, also when it is busy without end
    async function blank() { const wc = win.webContents; try { await within(wc.loadURL('about:blank'), 5000); } catch { await crash(); await within(wc.loadURL('about:blank'), 10000); } }
    const BUSY = 'The page stopped answering: something in it keeps it busy without end (a loop that never stops?).';
    // Runs code in its page; a page that gives no answer in time is ended, so the next try finds a free one.
    async function inPage(codeText, ms) {
        const wc = live(); if (hung) throw new Error('The page crashed or hangs. The next try loads it anew.');
        let late = false, t; const p = wc.executeJavaScript(String(codeText), true); p.catch(() => {});
        try { return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { late = true; no(new Error(BUSY)); }, ms); t.unref?.(); })]); }
        catch (e) { if (late) { note('page', 'error', BUSY); await crash(); } throw e; } finally { clearTimeout(t); }
    }
    // Runs code in its page and says who used the processor meanwhile. → { value, cpu: { folder of an extension or '': ms }, style (ms for style and layout), script }
    async function measure(codeText, ms = 60000) {
        const wc = win.webContents, d = wc.debugger, cmd = (m, p) => d.sendCommand(m, p), sum = l => Object.fromEntries(l.metrics.map(m => [m.name, m.value * 1000]));
        if (!d.isAttached()) d.attach('1.3');
        try {
            await cmd('Performance.enable'); await cmd('Profiler.enable'); await cmd('Profiler.setSamplingInterval', { interval: 500 }); await cmd('Profiler.start');
            const a = sum(await cmd('Performance.getMetrics')); let value = null, error = '';
            // (a page that gives no sign for twelve seconds hangs: nothing can be measured any more, and it is ended)
            let over = false, lost; const silent = new Promise((_, no) => { lost = no; }); silent.catch(() => {});
            (async () => { while (!over) { await new Promise(r => setTimeout(r, 1500)); if (!over) await within(wc.executeJavaScript('1'), 12000).catch(e => { if (!over && /doesn't answer/.test(e.message)) lost(new Error(BUSY)); }); } })();
            try { value = await Promise.race([within(wc.executeJavaScript(String(codeText), true), ms), silent]); } catch (e) { error = String(e.message || e).slice(0, 300); } finally { over = true; }
            if (error === BUSY || hung) { await crash(); return { value: null, error: error || BUSY, cpu: {}, style: 0, script: 0, hung: true }; }
            const b = sum(await within(cmd('Performance.getMetrics'), 10000)), { profile } = await within(cmd('Profiler.stop'), 20000);
            return { value, error, cpu: cpuOf(profile), style: Math.round(b.RecalcStyleDuration - a.RecalcStyleDuration + b.LayoutDuration - a.LayoutDuration), script: Math.round(b.ScriptDuration - a.ScriptDuration) };
        } finally { try { d.detach(); } catch { /* gone */ } }
    }
    async function load() {
        const gone = () => { if (!win || win.isDestroyed() || !srv || srv.exited) throw new Error('Its server ended while the page was loading.'); };
        hung = false; let silent = 0;
        win.webContents.loadURL(`http://127.0.0.1:${port}/`).catch(() => {});
        for (const end = Date.now() + 60000; Date.now() < end && silent < 6; await new Promise(r => setTimeout(r, 250))) {
            gone(); let quiet = false; if (await within(win.webContents.executeJavaScript(READY), 5000).catch(e => { quiet = /doesn't answer/.test(e.message); return false; })) return;
            silent = quiet ? silent + 1 : 0; if (hung) break;
        }
        gone(); const busy = silent || hung; if (busy) await crash();
        throw new Error(busy ? BUSY : 'Its page didn\'t get ready in a minute.');
    }
    async function teardown() {
        const w = win, s = srv, a = ai; state = 'closing'; guests = false; win = srv = ai = null; clearTimeout(idle);
        try { if (w && !w.isDestroyed()) w.destroy(); } catch { /* gone */ }
        if (s) await stopServer(s).catch(() => {});
        await a?.close().catch(() => {});
        // (never back to "running", and nothing over what was set meanwhile: a start that is believed to run is never made again)
        if (state === 'closing') state = 'stopped';
    }
    // One thing at a time: a second start waits for the first, a stop for the start.
    const alone = fn => { const run = (busy || Promise.resolve()).catch(() => {}).then(fn); busy = run; run.catch(() => {}).finally(() => { if (busy === run) busy = null; }); return run; };
    const alive = () => state === 'running' && !!win && !win.isDestroyed() && !!srv && !srv.exited;
    // (the user's SillyTavern was updated meanwhile: the new one is the one to try things in)
    const old = async () => { const have = readStamp(), now = guests ? null : await versionOf(); return !!have && !!now && (have.commit !== now.commit || have.from !== now.from); };
    const start = async () => (alive() && !await old() ? (used(), info()) : alone(async () => { if (alive() && !await old()) return info(); if (win || srv || ai) await teardown(); return begin(); }));
    const stop = () => alone(async () => { if (win || srv || ai) await teardown(); set('stopped'); return info(); });
    const live = () => { if (!alive()) throw new Error('The test SillyTavern isn\'t running.'); used(); return win.webContents; };

    // ---- for who uses it ----
    function info() {
        const s = readStamp();
        const dead = state === 'running' && !alive(); // (ended a moment ago)
        return { state: dead ? 'broken' : state, step, problem: dead ? 'Its server ended.' : problem, made: !!s, version: s?.version || '', port: state === 'running' ? port : 0, visible: !!win && !win.isDestroyed() && win.isVisible(), errors: entries.filter(e => e.level !== 'warning').length };
    }
    return {
        info, start, stop, folder: () => root,
        // Its characters, chats and settings as on the first day
        reset: () => alone(async () => { await teardown(); clean(); set('stopped'); return info(); }),
        remove: () => alone(async () => { await teardown(); dropCode(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); set('stopped'); return info(); }),
        errors: () => entries.map(e => ({ ...e })),
        clearErrors: () => { entries = []; last = null; changed(); },
        async reload() { const wc = live(); entries = []; last = null; void wc; await load(); await new Promise(r => setTimeout(r, 500)); changed(); return info(); },
        // A picture of its page, as a PNG
        async picture({ width = 900 } = {}) { const wc = live(); if (hung) throw new Error('Its page gave no picture.'); const img = await wc.capturePage(); if (img.isEmpty()) throw new Error('Its page gave no picture.'); return (img.getSize().width > width ? img.resize({ width, quality: 'good' }) : img).toPNG(); },
        // (ms: how long it may take; a page that is busy without end is ended then)
        run: (codeText, ms = 60000) => inPage(codeText, Math.max(500, Number(ms) || 60000)),
        // An extension of files { name: text } in it, and only that one, on data as at the start, with the test chat open. null: none.
        trial: async (folder, files, { also = [], look = null } = {}) => {
          // (a check of the user's extensions is running: its copies stay until it is over)
          if (files || also.length || look) { for (const end = Date.now() + 5 * 60000; guests && Date.now() < end;) { used(); await new Promise(r => setTimeout(r, 200)); } if (guests) throw new Error('The test SillyTavern is busy with the check of the user\'s extensions.'); }
          return alone(async () => {
            const wc = live(), at = path.join(own, 'extensions');
            const list = [...(files ? [{ folder, files }] : []), ...also]; // (also: more of them; look: values of power_user, as a theme has them)
            if (list.some(x => !/^[a-z0-9][a-z0-9_-]{0,48}$/.test(x.folder) || Object.keys(x.files).some(f => !/^[a-z0-9][a-z0-9_-]{0,40}\.[a-z0-9]{1,5}$/i.test(f)))) throw new Error('A name that can\'t be used.');
            await blank(); await new Promise(r => setTimeout(r, 150));
            fs.rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); guests = false; await freshPage(); toBase();
            for (const x of list) { fs.mkdirSync(path.join(at, x.folder), { recursive: true }); for (const [f, text] of Object.entries(x.files)) fs.writeFileSync(path.join(at, x.folder, f), text); }
            if (look) { const file = path.join(own, 'settings.json'), s = JSON.parse(fs.readFileSync(file, 'utf8')); s.power_user = { ...s.power_user, ...look }; fs.writeFileSync(file, JSON.stringify(s, null, 4)); }
            entries = []; last = null; ai.seen?.splice(0); ai.next?.splice(0);
            await load(); await within(wc.executeJavaScript(SEED), 40000); await new Promise(r => setTimeout(r, 700)); changed(); return info();
          });
        },
        borrow: list => alone(() => { live(); return borrow(list); }), round: o => alone(() => { live(); return round(o); }), measure: (c, ms) => alone(() => { live(); return measure(c, ms); }),
        sent: () => (ai?.seen || []).map(s => s.text),
        show() { live(); win.show(); win.focus(); changed(); return info(); },
        hide() { if (info().visible) win.hide(); changed(); return info(); },
        quit: () => teardown(),
    };
}
