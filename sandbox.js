// sandbox.js: code that nobody vouches for (a plugin of the Co-pilot), run in a closed page (Batch 92).
// A hidden window with a session of its own, in Chromium's sandbox: no Node, no files, no cookies, nothing of SillyTavern or the app.
// Every request of it is refused, and the code runs in a Worker: no page, no WebRTC, no windows. What it may do goes through "ask": one
// message to the caller, which decides. Each run has a page of its own that is destroyed when it is over, or takes too long.
const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none'"><title>closed</title>`;
const MAX_TEXT = 2e6; // characters that go in or out at once
let count = 0;

// In the Worker, before the plugin's code. What could reach out is refused by the page's policy already; here it is also gone, so that
// the code hears a plain reason. (Runs as text: nothing from outside this function.)
function prelude() {
    const post = self.postMessage.bind(self), open = new Map(); let n = 0;
    const ask = (what, args) => new Promise((ok, no) => { const id = ++n; open.set(id, { ok, no }); post({ ask: what, id, args: JSON.stringify(args ?? null) }); });
    for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'BroadcastChannel', 'SharedWorker', 'indexedDB', 'caches', 'Worker']) { try { Object.defineProperty(self, k, { value: undefined, configurable: false }); } catch { /* not there */ } }
    try { Object.defineProperty(self, 'importScripts', { value: () => { throw new Error('Nothing can be loaded here: write the code into the file.'); } }); } catch { /* not there */ }
    const tools = Object.create(null);
    const plain = e => String(e?.stack || e?.message || e).replace(/blob:[^\s)]*?:(\d+)(:\d+)?/g, 'line $1').slice(0, 1500);
    self.onmessage = async ({ data }) => {
        if (data.answer) { const o = open.get(data.answer); open.delete(data.answer); if (o) { if (data.error) o.no(new Error(data.error)); else o.ok(data.text === undefined ? undefined : JSON.parse(data.text)); } return; }
        if (data.names) { post({ names: Object.keys(tools).filter(k => typeof tools[k] === 'function') }); return; }
        try {
            const fn = Object.hasOwn(tools, data.run) ? tools[data.run] : null; if (typeof fn !== 'function') throw new Error(`There is no tool "${data.run}" in the code.`);
            const api = Object.freeze(Object.fromEntries(data.can.map(k => [k, (...a) => ask(k, a)])));
            const r = await fn(JSON.parse(data.args), api); post({ done: JSON.stringify(r ?? null) ?? 'null' });
        } catch (e) { post({ failed: plain(e) }); }
    };
    self.addEventListener('unhandledrejection', e => { e.preventDefault(); post({ failed: plain(e.reason) }); });
    return tools;
}
// The page around the Worker: passes messages on, nothing else.
function page(source) {
    return new Promise(resolve => {
        const w = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
        const back = x => resolve(x);
        w.onerror = e => { e.preventDefault(); back({ failed: `${e.message || 'The code can\'t be read.'}${e.lineno ? ` (line ${e.lineno})` : ''}` }); };
        w.onmessage = ({ data: d }) => {
            if (d?.ask) { window.closedHost.ask(String(d.ask), String(d.args)).then(r => w.postMessage({ answer: d.id, ...r }), e => w.postMessage({ answer: d.id, error: String(e.message || e) })); return; }
            if (d && ('done' in d || 'failed' in d || 'names' in d)) back(d);
        };
        window.closedRun = m => w.postMessage(m);
        window.closedRun(window.closedFirst);
    });
}

export function createSandbox({ BrowserWindow, session, ipcMain, preload, log = () => {} }) {
    const hosts = new Map(); // webContents id → ask(what, args)
    ipcMain.handle('closed:ask', async (e, what, args) => {
        const ask = e.senderFrame === e.sender.mainFrame && hosts.get(e.sender.id); if (!ask) throw new Error('closed');
        try { if (String(args).length > MAX_TEXT) throw new Error('That is too much at once.'); const r = await ask(String(what), JSON.parse(args)); const text = r === undefined ? undefined : JSON.stringify(r); if (text?.length > MAX_TEXT) throw new Error('The answer is too big.'); return { text }; } catch (err) { return { error: String(err?.message || err).slice(0, 500) }; }
    });
    async function go(code, first, { ask = null, ms = 30000, signal = null } = {}) {
        if (signal?.aborted) throw new Error('stopped');
        // (not "persist:": nothing is kept, and no two runs share anything)
        const ses = session.fromPartition(`closed-${Date.now().toString(36)}-${++count}`);
        ses.setPermissionRequestHandler((_w, _p, done) => done(false)); ses.setPermissionCheckHandler(() => false);
        ses.on('will-download', e => e.preventDefault());
        let begun = false;
        ses.webRequest.onBeforeRequest((d, done) => { const own = d.url.startsWith('blob:') || (!begun && d.resourceType === 'mainFrame' && d.url.startsWith('data:text/html')); if (!own) log(`A plugin tried to open ${d.url.slice(0, 200)}`); done({ cancel: !own }); });
        await ses.setProxy({ mode: 'fixed_servers', proxyRules: '127.0.0.1:9', proxyBypassRules: '<-loopback>' }); // (a wall behind the wall: nothing listens there)
        const win = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, webPreferences: { session: ses, preload, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, webSecurity: true, backgroundThrottling: false, devTools: false, webgl: false, spellcheck: false } });
        const c = win.webContents, id = c.id; let timer, stop, gone;
        hosts.set(id, async (what, args) => { if (!ask) throw new Error(`"${what}" isn't allowed here.`); return ask(what, args); });
        try {
            c.setAudioMuted(true); c.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); c.setWindowOpenHandler(() => ({ action: 'deny' }));
            const over = new Promise((_ok, no) => {
                timer = setTimeout(() => no(new Error(`It took longer than ${Math.round(ms / 1000)} seconds and was stopped.`)), ms);
                stop = () => no(new Error('stopped')); signal?.addEventListener('abort', stop, { once: true });
                gone = () => no(new Error('It used too much and was stopped.')); c.on('render-process-gone', gone);
            });
            over.catch(() => {});
            await Promise.race([c.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`), over]); begun = true;
            for (const ev of ['will-navigate', 'will-frame-navigate']) c.on(ev, e => e.preventDefault());
            // (the plugin's first line stays line 1)
            const source = `const tools = (${prelude.toString().replace(/\s*\n\s*(\/\/.*)?/g, ' ')})(); ${code}\n`;
            const r = await Promise.race([c.executeJavaScript(`window.closedFirst = ${JSON.stringify(first)}; (${page})(${JSON.stringify(source)})`), over]);
            if (r.failed !== undefined) throw new Error(r.failed);
            return r;
        } finally {
            clearTimeout(timer); signal?.removeEventListener('abort', stop); hosts.delete(id);
            if (!win.isDestroyed()) win.destroy();
            ses.clearStorageData().catch(() => {});
        }
    }
    return {
        // The names of the tools the code has.
        names: async (code, o) => (await go(String(code), { names: true }, o)).names.map(String),
        // Runs tools[name](args, api). can: the names of what api has; ask(name, args): does it, or throws.
        run: async (code, name, args = {}, { can = [], ...o } = {}) => JSON.parse((await go(String(code), { run: String(name), args: JSON.stringify(args ?? {}), can: can.map(String) }, o)).done),
    };
}
