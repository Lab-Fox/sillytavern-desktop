// The test SillyTavern (bench.js) without Electron: what is copied, that the link to the user's modules is only ever unlinked,
// what counts as an error, what happens when a start fails, and one thing at a time. And its made-up AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBench } from '../../bench.js';
import { start as startAi } from '../../bench-ai.js';

const put = (root, files) => { for (const [f, text] of Object.entries(files)) { const p = path.join(root, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); } };
function made({ ready = true, seed = { characters: 3, messages: 7 } } = {}) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-')), st = path.join(tmp, 'st'), user = path.join(tmp, 'user'), log = [];
    put(st, { 'package.json': '{"version":"1.20.2"}', 'server.js': '1', 'src/a.js': '1', 'public/index.html': '1', 'public/scripts/extensions/third-party/Mine/index.js': 'secret', 'data/default-user/secrets.json': 'secret', 'data/default-user/chats/x.jsonl': 'secret', 'config.yaml': 'secret', 'plugins/p/index.js': 'secret', 'backups/b.zip': 'secret', 'node_modules/express/package.json': '{}' });
    const w = { tmp, st, user, log, starts: 0, stops: 0, lines: null, args: null, wins: [], handlers: {} };
    const BrowserWindow = class { constructor(o) { this.o = o; this.on_ = {}; w.wins.push(this); const self = this; this.webContents = { setAudioMuted() {}, setWindowOpenHandler(f) { w.open = f; }, on(k, f) { self.on_[k] = f; }, loadURL: async u => { w.url = u; }, executeJavaScript: async c => (c.includes('ch_name') ? seed : true) }; } on(k, f) { this.on_[k] = f; } isVisible() { return !!this.v; } show() { this.v = true; } focus() {} hide() { this.v = false; } destroy() { this.dead = true; } isDestroyed() { return !!this.dead; } };
    const session = { fromPartition: p => ({ p, clearStorageData: async () => {}, webRequest: { onBeforeRequest: f => { w.request = f; } }, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, removeAllListeners() {}, on() {} }) };
    w.bench = createBench({ userData: user, stRoot: () => st, freePort: async from => from, stopServer: async () => { w.stops++; }, startAi: async p => ({ url: `http://127.0.0.1:${p}/v1`, close: async () => { w.aiClosed = true; } }), log: l => log.push(l), BrowserWindow, session, quitting: () => !!w.quitting,
        startServer: (dir, port, _label, o) => { w.starts++; w.lines = o.onLine; w.args = o.serverArgs; w.env = o.env; put(path.join(user, 'bench', 'data', 'default-user'), { 'settings.json': JSON.stringify({ firstRun: true, power_user: { a: 1 } }) }); if (!ready) o.onLine('Error: Cannot find module "x"', true); return { ready: Promise.resolve(ready), child: { once() {} } }; } });
    w.done = () => fs.rmSync(tmp, { recursive: true, force: true });
    return w;
}
const all = d => { const out = []; const walk = (x, rel) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isSymbolicLink()) out.push(`${r} ->`); else if (e.isDirectory()) walk(path.join(x, e.name), r); else out.push(r); } }; walk(d, ''); return out.sort(); };

test('only SillyTavern\'s own files are copied, and nothing is ever deleted through the link', async () => {
    const w = made(); try {
        const i = await w.bench.start(); assert.equal(i.state, 'running'); const code = path.join(w.user, 'bench', 'SillyTavern'); assert.deepEqual(all(code), ['node_modules ->', 'package.json', 'public/index.html', 'server.js', 'src/a.js']);
        for (const f of all(path.join(w.user, 'bench')).filter(f => !f.endsWith('->'))) assert.notEqual(fs.readFileSync(path.join(w.user, 'bench', f), 'utf8'), 'secret', f);
        assert.ok(w.args.join(' ').includes(`--dataRoot ${path.join(w.user, 'bench', 'data')}`)); assert.ok(w.args.join(' ').includes('--listen false')); const s = JSON.parse(fs.readFileSync(path.join(w.user, 'bench', 'data', 'default-user', 'settings.json'), 'utf8')); assert.equal(s.firstRun, false); assert.equal(s.oai_settings.custom_url, 'http://127.0.0.1:20431/v1'); assert.equal(s.power_user.a, 1);
        await w.bench.remove(); assert.ok(!fs.existsSync(path.join(w.user, 'bench'))); assert.ok(fs.existsSync(path.join(w.st, 'node_modules', 'express', 'package.json')), 'the user\'s modules are still there'); assert.equal(w.stops, 1); assert.ok(w.aiClosed && w.wins[0].dead);
    } finally { w.done(); }
});

test('the modules became a real folder: it is left alone, and it says so', async () => {
    const w = made(); try {
        await w.bench.start(); await w.bench.stop(); const link = path.join(w.user, 'bench', 'SillyTavern', 'node_modules'); fs.unlinkSync(link); put(link, { 'a.txt': 'x' });
        await assert.rejects(w.bench.remove(), /no link/); assert.ok(fs.existsSync(path.join(link, 'a.txt')));
    } finally { w.done(); }
});

test('copied again only when SillyTavern is another version', async () => {
    const w = made(); try {
        await w.bench.start(); await w.bench.stop(); const mark = path.join(w.user, 'bench', 'SillyTavern', 'mark.txt'); fs.writeFileSync(mark, 'x'); await w.bench.start(); assert.ok(fs.existsSync(mark)); await w.bench.stop();
        fs.writeFileSync(path.join(w.st, 'package.json'), '{"version":"1.21.0"}'); assert.equal((await w.bench.start()).version, '1.21.0'); assert.ok(!fs.existsSync(mark));
    } finally { w.done(); }
});

test('a start that fails says why and leaves nothing running; the next one may work', async () => {
    const w = made({ ready: false }); try { await assert.rejects(w.bench.start(), /didn't start.*Cannot find module/); const i = w.bench.info(); assert.equal(i.state, 'broken'); assert.match(i.problem, /Cannot find module/); assert.equal(w.stops, 1); assert.equal(w.wins.length, 0); } finally { w.done(); }
    const none = made(); try { fs.rmSync(path.join(none.st, 'node_modules'), { recursive: true }); await assert.rejects(none.bench.start(), /modules are missing/); } finally { none.done(); }
});

test('one thing at a time: two starts make one server, a stop waits for the start', async () => {
    const w = made(); try { const [a, b] = await Promise.all([w.bench.start(), w.bench.start()]); assert.equal(a.state, 'running'); assert.equal(b.state, 'running'); assert.equal(w.starts, 1); await w.bench.stop(); const s = w.bench.start(), t = w.bench.stop(); await s; await t; assert.equal(w.bench.info().state, 'stopped'); assert.equal(w.stops, 2); } finally { w.done(); }
});

test('its page reaches the test server only; what it tried is noted', async () => {
    const w = made(); try {
        await w.bench.start(); const ask = url => { let r; w.request({ url }, x => { r = x; }); return !r.cancel; };
        assert.ok(ask('http://127.0.0.1:20432/script.js')); assert.ok(ask('data:image/png;base64,AA')); for (const url of ['https://example.com/', 'http://127.0.0.1:8000/api/characters/all', 'http://127.0.0.1:204321/', 'http://127.0.0.1:20432.example.com/', 'file:///c:/x']) assert.ok(!ask(url), url);
        assert.equal(w.open({ url: 'https://example.com/a' }).action, 'deny'); assert.equal(w.bench.errors().filter(e => e.level === 'blocked').length, 6);
        const o = w.wins[0].o; assert.equal(o.show, false); assert.ok(o.webPreferences.sandbox && o.webPreferences.disableDialogs && !/^persist:/.test(o.webPreferences.partition));
    } finally { w.done(); }
});

test('its window: closed by the user it hides, closed by a script it is over, and the app can quit', async () => {
    const w = made(); try {
        await w.bench.start(); w.bench.show(); assert.equal(w.bench.info().visible, true); let kept = false; w.wins[0].on_.close({ preventDefault() { kept = true; } }); assert.ok(kept); assert.equal(w.bench.info().visible, false);
        w.quitting = true; kept = false; w.wins[0].on_.close({ preventDefault() { kept = true; } }); assert.ok(!kept); w.quitting = false;
        w.wins[0].dead = true; w.wins[0].on_.closed(); assert.doesNotThrow(() => w.bench.info()); await new Promise(r => setTimeout(r, 30)); assert.equal(w.bench.info().state, 'broken'); assert.equal(w.stops, 1); assert.equal((await w.bench.start()).state, 'running');
    } finally { w.done(); }
});

test('errors: from the page and the server, counted, with their stack, without noise', async () => {
    const w = made(); try {
        await w.bench.start(); const say = (level, message) => w.wins[0].on_['console-message']({ level, message, lineNumber: 7, sourceId: 'http://127.0.0.1:20432/scripts/extensions/third-party/X/index.js' });
        say('error', 'Uncaught Error: a'); say('error', 'Uncaught Error: a'); say('info', 'hello'); say('warning', 'Deprecated thing'); say('warning', 'mind this'); w.lines('TypeError: b is not a function', true); w.lines('    at run (x.js:1:2)', true); w.lines('GET / 200', false); w.lines('Found 0 errors', true);
        const l = w.bench.errors(); assert.deepEqual(l.map(e => [e.from, e.level, e.count]), [['page', 'error', 2], ['page', 'warning', 1], ['server', 'error', 1]]); assert.equal(l[0].where, '/scripts/extensions/third-party/X/index.js:7'); assert.match(l[2].text, /b is not a function\n\s+at run/); assert.equal(w.bench.info().errors, 2); w.bench.clearErrors(); assert.equal(w.bench.errors().length, 0);
    } finally { w.done(); }
});

test('the made-up AI: whole and streamed, with thinking, and it never says the same twice in a row', async () => {
    const ai = await startAi(0 || 20997); try {
        const ask = stream => fetch(`${ai.url}/chat/completions`, { method: 'POST', body: JSON.stringify({ stream, messages: [{ role: 'user', content: 'x' }] }) }); const a = await (await ask(false)).json(), b = await (await ask(false)).json(); assert.ok(a.choices[0].message.reasoning_content && a.choices[0].message.content); assert.notEqual(a.choices[0].message.content, b.choices[0].message.content);
        const s = await (await ask(true)).text(), text = [...s.matchAll(/^data: (\{.*\})$/gm)].map(m => JSON.parse(m[1]).choices[0].delta.content || '').join(''); assert.ok(text.length > 500); assert.match(s, /data: \[DONE\]/); assert.equal(ai.seen.length, 3); assert.equal((await (await fetch(`${ai.url}/models`)).json()).data[0].id, 'made-up');
    } finally { await ai.close(); }
});
