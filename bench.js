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
const NOISE = /^(%c|\[HMR\]|Deprecat|DevTools|Third-party cookie|\[Violation\])|preload for .* was not used|Electron Security Warning|ResizeObserver loop/i;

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

export function createBench({ userData, stRoot, freePort, startServer, stopServer, startAi, log, BrowserWindow, session, title = 'Test SillyTavern', changed = () => {}, quitting = () => false }) {
    const root = path.join(userData, 'bench'), code = path.join(root, 'SillyTavern'), data = path.join(root, 'data'), stampFile = path.join(root, 'stamp.json');
    let srv = null, ai = null, win = null, port = 0, state = 'stopped', problem = '', busy = null, idle = null, ses = null, step = '';
    let entries = [];
    const readStamp = () => { try { return JSON.parse(fs.readFileSync(stampFile, 'utf8')); } catch { return null; } };
    const set = (s, p = '') => { state = s; problem = p; step = ''; changed(); };
    const doing = s => { step = s; changed(); };
    const used = () => { clearTimeout(idle); idle = setTimeout(() => { if (info().visible) used(); else stop().catch(() => {}); }, IDLE); idle.unref?.(); };

    // ---- what goes wrong ----
    function note(from, level, text, where = '') {
        text = String(text).replace(/\x1b\[[0-9;]*m/g, '').trim().slice(0, 1500);
        if (!text || NOISE.test(text)) return;
        const same = entries.find(e => e.from === from && e.text === text && e.where === where);
        if (same) { same.count++; same.at = Date.now(); return; }
        entries.push({ from, level, text, where, count: 1, at: Date.now() });
        if (entries.length > 200) entries.shift();
    }
    // A line of the server that is an error (the stack below it belongs to it)
    let last = null;
    function serverLine(line) {
        if (/^\s+at /.test(line) && last) { if (last.text.length < 1200) last.text += `\n${line.trimEnd()}`; return; }
        last = null;
        if (/(error|exception)\b|\b(cannot|failed|unhandled)\b/i.test(line)) { note('server', 'error', line); last = entries.at(-1); }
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
    async function begin() {
        set('starting'); entries = []; last = null;
        try {
            fs.mkdirSync(root, { recursive: true });
            await copy();
            const aiPort = await freePort(20431, []); ai = await startAi(aiPort);
            port = await freePort(20432, [aiPort]);
            const settings = path.join(data, 'default-user', 'settings.json'), fresh = !fs.existsSync(settings);
            const run = () => startServer(code, port, 'test SillyTavern', { quiet: true, onLine: (line, err) => { if (err || /error/i.test(line)) serverLine(line); }, serverArgs: ['--configPath', path.join(root, 'config.yaml'), '--dataRoot', data, '--listen', 'false', '--browserLaunchEnabled', 'false'],
                env: { SILLYTAVERN_EXTENSIONS_AUTOUPDATE: 'false', SILLYTAVERN_EXTENSIONS_MODELS_AUTODOWNLOAD: 'false', SILLYTAVERN_ENABLESERVERPLUGINS: 'false', SILLYTAVERN_ENABLEUSERACCOUNTS: 'false', SILLYTAVERN_BASICAUTHMODE: 'false', SILLYTAVERN_SSL_ENABLED: 'false', SILLYTAVERN_BACKUPS_CHAT_ENABLED: 'false' } });
            doing(fresh ? 'Starting it for the first time…' : 'Starting it…');
            srv = run();
            if (!await srv.ready) throw new Error(`Its server didn't start.${entries.length ? ` ${entries.at(-1).text.split('\n')[0]}` : ''}`);
            prepare(settings, ai.url);
            srv.child?.once?.('exit', () => { if (srv && state === 'running') { teardown(); set('broken', 'Its server ended.'); } });
            doing('Opening its page…');
            await openPage();
            const made = await win.webContents.executeJavaScript(SEED).catch(e => { throw new Error(`Its test chat couldn't be made: ${String(e.message || e).slice(0, 200)}`); });
            await new Promise(r => setTimeout(r, 400));
            log(`The test SillyTavern runs on port ${port} (${made.characters} made-up characters).`);
            entries = []; // (what SillyTavern says by itself at a start isn't about what is tried)
            set('running'); used();
            return info();
        } catch (e) { await teardown(); set('broken', String(e.message || e)); throw e; }
    }
    // Past its first run, with the made-up AI chosen. Before the page reads it.
    function prepare(file, url) {
        const s = JSON.parse(fs.readFileSync(file, 'utf8'));
        Object.assign(s, { firstRun: false, username: 'Tester', main_api: 'openai' });
        s.power_user = { ...s.power_user, auto_connect: true };
        s.oai_settings = { ...s.oai_settings, chat_completion_source: 'custom', custom_url: url, custom_model: 'made-up', stream_openai: true, openai_max_context: 32000 };
        fs.writeFileSync(file, JSON.stringify(s, null, 4));
    }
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
        win = new BrowserWindow({ show: false, width: 1280, height: 820, title, autoHideMenuBar: true, webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, disableDialogs: true, spellcheck: false } });
        const wc = win.webContents; wc.setAudioMuted(true);
        win.on('page-title-updated', e => e.preventDefault());
        win.on('close', e => { if (win && state !== 'closing' && !quitting()) { e.preventDefault(); win.hide(); changed(); } });
        // (a script of the page can close its window for good)
        const own = win; win.on('closed', () => { if (win === own && state === 'running') { win = null; alone(async () => { await teardown(); set('broken', 'A script closed its page.'); }); } });
        wc.setWindowOpenHandler(({ url }) => { note('page', 'blocked', `It wanted to open ${url.slice(0, 300)}`); return { action: 'deny' }; });
        wc.on('will-navigate', e => { if (!e.url.startsWith(`${home}/`)) e.preventDefault(); });
        wc.on('will-prevent-unload', e => e.preventDefault()); // (no question of the page holds it up)
        wc.on('console-message', e => { const level = e.level === 'error' ? 'error' : e.level === 'warning' ? 'warning' : ''; if (level) note('page', level, e.message, e.sourceId ? `${e.sourceId.replace(home, '')}:${e.lineNumber}` : ''); });
        wc.on('render-process-gone', (_e, d) => note('page', 'error', `The page crashed (${d.reason}).`));
        await load();
    }
    async function load() {
        await win.webContents.loadURL(`http://127.0.0.1:${port}/`);
        for (const end = Date.now() + 60000; Date.now() < end; await new Promise(r => setTimeout(r, 250))) if (await win.webContents.executeJavaScript(READY).catch(() => false)) return;
        throw new Error('Its page didn\'t get ready in a minute.');
    }
    async function teardown() {
        const w = win, s = srv, a = ai; const was = state; state = 'closing'; win = srv = ai = null; clearTimeout(idle);
        try { if (w && !w.isDestroyed()) w.destroy(); } catch { /* gone */ }
        if (s) await stopServer(s).catch(() => {});
        await a?.close().catch(() => {});
        state = was === 'closing' ? 'stopped' : was;
    }
    // One thing at a time: a second start waits for the first, a stop for the start.
    const alone = fn => { const run = (busy || Promise.resolve()).catch(() => {}).then(fn); busy = run; run.catch(() => {}).finally(() => { if (busy === run) busy = null; }); return run; };
    const start = () => (state === 'running' ? (used(), Promise.resolve(info())) : alone(() => (state === 'running' ? info() : begin())));
    const stop = () => alone(async () => { if (win || srv || ai) await teardown(); set('stopped'); return info(); });
    const live = () => { if (state !== 'running' || !win || win.isDestroyed()) throw new Error('The test SillyTavern isn\'t running.'); used(); return win.webContents; };

    // ---- for who uses it ----
    function info() {
        const s = readStamp();
        return { state, step, problem, made: !!s, version: s?.version || '', port: state === 'running' ? port : 0, visible: !!win && !win.isDestroyed() && win.isVisible(), errors: entries.filter(e => e.level !== 'warning').length };
    }
    return {
        info, start, stop, folder: () => root,
        // Its characters, chats and settings as on the first day
        reset: () => alone(async () => { await teardown(); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.rmSync(path.join(root, 'config.yaml'), { force: true }); set('stopped'); return info(); }),
        remove: () => alone(async () => { await teardown(); dropCode(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); set('stopped'); return info(); }),
        errors: () => entries.map(e => ({ ...e })),
        clearErrors: () => { entries = []; last = null; changed(); },
        async reload() { const wc = live(); entries = []; last = null; void wc; await load(); await new Promise(r => setTimeout(r, 500)); changed(); return info(); },
        // A picture of its page, as a PNG
        async picture({ width = 900 } = {}) { const wc = live(), img = await wc.capturePage(); if (img.isEmpty()) throw new Error('Its page gave no picture.'); return (img.getSize().width > width ? img.resize({ width, quality: 'good' }) : img).toPNG(); },
        run: codeText => live().executeJavaScript(String(codeText), true),
        show() { live(); win.show(); win.focus(); changed(); return info(); },
        hide() { if (info().visible) win.hide(); changed(); return info(); },
        quit: () => teardown(),
    };
}
