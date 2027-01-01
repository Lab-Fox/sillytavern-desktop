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
function made({ busy = 0, stolen = 0, ready = true, seed = { characters: 3, messages: 7 } } = {}) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-')), st = path.join(tmp, 'st'), user = path.join(tmp, 'user'), log = [];
    put(st, { 'package.json': '{"version":"1.20.2"}', 'server.js': '1', 'src/a.js': '1', 'public/index.html': '1', 'public/scripts/extensions/third-party/Mine/index.js': 'secret', 'data/default-user/secrets.json': 'secret', 'data/default-user/chats/x.jsonl': 'secret', 'config.yaml': 'secret', 'plugins/p/index.js': 'secret', 'backups/b.zip': 'secret', 'node_modules/express/package.json': '{}' });
    const w = { tmp, st, user, log, starts: 0, stops: 0, lines: null, args: null, wins: [], handlers: {} };
    const BrowserWindow = class { constructor(o) { this.o = o; this.on_ = {}; w.wins.push(this); const self = this; this.webContents = { setAudioMuted() {}, setWindowOpenHandler(f) { w.open = f; }, on(k, f) { self.on_[k] = f; }, loadURL: async u => { w.url = u; }, executeJavaScript: async c => c === 'endless' ? new Promise(() => {}) : (c.includes('ch_name') ? seed : c.includes('__benchTimes') ? { 'third-party/one': [100, 130], regex: [150, 160] } : !w.stuck), forcefullyCrashRenderer: () => { w.crashed = (w.crashed || 0) + 1; } }; } on(k, f) { this.on_[k] = f; } isVisible() { return !!this.v; } show() { this.v = true; } focus() {} hide() { this.v = false; } destroy() { this.dead = true; } isDestroyed() { return !!this.dead; } };
    const session = { fromPartition: p => ({ p, clearStorageData: async () => { w.cleared = (w.cleared || 0) + 1; }, webRequest: { onBeforeRequest: f => { w.request = f; } }, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, removeAllListeners() {}, on() {} }) };
    w.bench = createBench({ userData: user, stRoot: () => st, freePort: async (from, off = []) => { while (off.includes(from)) from++; return from; }, stopServer: async () => { w.stops++; }, startAi: async p => (busy-- > 0 ? Promise.reject(Object.assign(new Error('in use'), { code: 'EADDRINUSE' })) : { url: `http://127.0.0.1:${p}/v1`, close: async () => { w.aiClosed = true; } }), log: l => log.push(l), BrowserWindow, session, quitting: () => !!w.quitting,
        startServer: (dir, port, _label, o) => { w.starts++; w.lines = o.onLine; w.args = o.serverArgs; w.env = o.env; if (!w.keep || !fs.existsSync(path.join(user, 'bench', 'data', 'default-user', 'settings.json'))) put(path.join(user, 'bench', 'data', 'default-user'), { 'settings.json': JSON.stringify({ firstRun: true, power_user: { a: 1 } }) }); const bad = w.broken?.(); if (bad) return { ready: Promise.resolve(false), exited: true, child: { once() {} } }; if (!ready) o.onLine('Error: Cannot find module "x"', true); else if (stolen > 0) { stolen--; return { ready: Promise.resolve(true), exited: true, child: { once() {} } }; } else o.onLine('SillyTavern is listening on IPv4: 127.0.0.1', false); w.srv = { ready: Promise.resolve(ready), exited: false, child: { once(k, f) { w.exit = () => { w.srv.exited = true; f(1); }; } } }; return w.srv; } });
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

test('its server reaches nothing but its own two ports, and starts no other program', async () => {
    const w = made(); try {
        await w.bench.start(); const guard = path.join(w.user, 'bench', 'guard.cjs'), { spawn } = await import('node:child_process'), http = await import('node:http');
        const s = http.createServer((_q, r) => r.end('in')), other = http.createServer((_q, r) => r.end('user')); await new Promise(r => s.listen(0, '127.0.0.1', r)); await new Promise(r => other.listen(0, '127.0.0.1', r));
        const own = s.address().port, theirs = other.address().port, code = `import { spawn, exec } from 'node:child_process'; import http from 'node:http'; const say = async (n, p) => console.log(n + ':' + await p.then(String, e => 'no')); const get = u => fetch(u).then(r => r.text());
            await say('own', get('http://127.0.0.1:${own}/')); await say('user', get('http://127.0.0.1:${theirs}/')); await say('userlocal', get('http://localhost:${theirs}/')); await say('web', get('https://example.com/')); await say('http', new Promise((ok, no) => http.get('http://example.com/', r => ok('in')).on('error', no)));
            await say('spawn', new Promise((ok, no) => spawn(process.execPath, ['-e', '1']).on('error', no).on('exit', () => ok('ran')))); await say('exec', new Promise((ok, no) => exec('echo hi', (e, o) => e ? no(e) : ok(o)))); process.exit(0);`;
        const out = await new Promise(r => { let o = ''; const c = spawn(process.execPath, ['--require', guard, '--input-type=module', '-e', code], { env: { ...process.env, ST_BENCH_PORTS: `1,${own}` } }); c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; }); c.on('exit', () => r(o)); }); s.close(); other.close();
        assert.match(out, /own:in/); for (const n of ['user', 'userlocal', 'web', 'http', 'spawn', 'exec']) assert.match(out, new RegExp(`^${n}:no`, 'm'), out); assert.match(out, /\[held back\] example\.com:443/);
        w.lines('[held back] example.com:443', true); assert.equal(w.bench.errors().at(-1).level, 'blocked');
    } finally { w.done(); }
});

test('a trial: only that extension, on data as at the start, and no name that leads elsewhere', async () => {
    const w = made(); try {
        await w.bench.start(); const own = path.join(w.user, 'bench', 'data', 'default-user'), set = path.join(own, 'settings.json'), was = fs.readFileSync(set, 'utf8'); fs.writeFileSync(set, '{"changed":1}');
        await w.bench.trial('one', { 'index.js': '1' }); assert.equal(fs.readFileSync(set, 'utf8'), was); await w.bench.trial('two', { 'index.js': '2' }); assert.deepEqual(fs.readdirSync(path.join(own, 'extensions')), ['two']);
        for (const [f, files] of [['../x', { 'a.js': '' }], ['x', { '../a.js': '' }], ['x', { 'a/b.js': '' }]]) await assert.rejects(w.bench.trial(f, files), /name/); await w.bench.trial('', null); assert.ok(!fs.existsSync(path.join(own, 'extensions')));
    } finally { w.done(); }
});

test('the port of its AI was taken by another copy of the app just then: the next one', async () => {
    const w = made({ busy: 2 }); try { assert.equal((await w.bench.start()).state, 'running'); assert.equal(w.env.ST_BENCH_PORTS, '20433,20434'); } finally { w.done(); }
    const s = made({ stolen: 2 }); try { const i = await s.bench.start(); assert.equal(i.state, 'running'); assert.equal(i.port, 20434, 'never the page of another copy\'s server'); assert.match(s.url, /:20434\//); } finally { s.done(); }
    const full = made({ busy: 99 }); try { await assert.rejects(full.bench.start(), /in use/); assert.equal(full.bench.info().state, 'broken'); } finally { full.done(); }
});

test('a round: some off, the user\'s settings under its own, nothing of them left, and a page that hangs is ended', async () => {
    const w = made(); try {
        await w.bench.start(); const own = path.join(w.user, 'bench', 'data', 'default-user'), read = () => JSON.parse(fs.readFileSync(path.join(own, 'settings.json'), 'utf8')), src = path.join(w.tmp, 'theirs'); put(src, { 'index.js': '1', '.git/config': 'secret', 'node_modules/x/a.js': '1', 'lib/b.js': '1' });
        await assert.rejects(w.bench.round({}), /no extensions to check/); await assert.rejects(w.bench.borrow([{ folder: '..', from: src }]), /name/); await assert.rejects(w.bench.borrow([{ folder: 'a/b', from: src }]), /name/);
        await w.bench.borrow([{ folder: 'one', from: src }]); assert.deepEqual(all(path.join(own, 'extensions')), ['one/index.js', 'one/lib/b.js']);
        const r = await w.bench.round({ off: ['third-party/two'], settings: { theirs: { a: 1 }, disabledExtensions: ['x'] } }); assert.equal(r.ready, true); assert.deepEqual(r.times, { 'third-party/one': 50, regex: 10 }); assert.deepEqual(read().extension_settings, { theirs: { a: 1 }, disabledExtensions: ['third-party/two'] }); put(own, { 'backups/settings_1.json': 'theirs' });
        w.stuck = true; const s = await w.bench.round({ limit: 300 }); assert.equal(s.ready, false); assert.equal(w.crashed, 1); w.stuck = false; await w.bench.trial('', null); assert.ok(!('theirs' in (read().extension_settings || {}))); assert.deepEqual(fs.readdirSync(path.join(own, 'backups')), []); assert.ok(!fs.existsSync(path.join(own, 'extensions'))); assert.ok(fs.existsSync(path.join(src, 'index.js')));
    } finally { w.done(); }
});

test('its server ends by itself: never said to run, the reason is kept, and the next start makes a new one (Fox, 2027-01-01)', async () => {
    const w = made(); try {
        await w.bench.start(); w.lines('Uncaught exception: Error: ENOENT: no such folder', true); w.exit();
        assert.equal(w.bench.info().state, 'broken', 'at once'); await new Promise(r => setTimeout(r, 30)); const i = w.bench.info(); assert.equal(i.state, 'broken'); assert.match(i.problem, /server ended\. Uncaught exception.*ENOENT/); assert.ok(w.log.some(l => /ended by itself.*ENOENT/.test(l)));
        assert.equal((await w.bench.start()).state, 'running'); assert.equal(w.starts, 2); await w.bench.trial('one', { 'index.js': '1' });
        await w.bench.quit(); assert.equal(w.bench.info().state, 'stopped', 'left by the app, not running any more'); assert.equal((await w.bench.start()).state, 'running'); assert.equal(w.starts, 3);
        w.exit(); await w.bench.start(); assert.equal(w.starts, 4, 'asked for in the same moment'); assert.equal(w.bench.info().state, 'running');
    } finally { w.done(); }
});

test('a trial leaves the backups folder there: SillyTavern\'s server ends when it is gone', async () => {
    const w = made(); try {
        await w.bench.start(); const b = path.join(w.user, 'bench', 'data', 'default-user', 'backups'); put(b, { 'settings_1.json': 'x' }); await w.bench.trial('one', { 'index.js': '1' }); assert.deepEqual(fs.readdirSync(b), []);
    } finally { w.done(); }
});

test('its data is damaged: made anew once, by itself', async () => {
    const w = made(); try {
        await w.bench.start(); await w.bench.stop(); const data = path.join(w.user, 'bench', 'data'); put(data, { 'mark.txt': 'x' }); let n = 0; const real = w.bench; w.broken = () => fs.existsSync(path.join(data, 'mark.txt')) && ++n;
        assert.equal((await real.start()).state, 'running'); assert.equal(n, 1); assert.ok(!fs.existsSync(path.join(data, 'mark.txt'))); assert.ok(w.log.some(l => /made anew/.test(l)));
    } finally { w.done(); }
});

test('code that never ends: the page is ended, said so, and the next trial works', async () => {
    const w = made(); try {
        await w.bench.start(); await assert.rejects(w.bench.run('endless', 500), /stopped answering/); assert.equal(w.crashed, 1); await assert.rejects(w.bench.run('1'), /crashed or hangs/); assert.ok(w.bench.errors().some(e => /without end/.test(e.text))); await w.bench.trial('one', { 'index.js': '1' }); assert.ok(await w.bench.run('1')); assert.equal(w.starts, 1);
    } finally { w.done(); }
});

test('the made-up AI: an answer with thinking, a fault, and the whole request is handed on before the answer', async () => {
    const got = [], ai = await startAi(20996, { asked: async b => { got.push(b); } }); try {
        const ask = () => fetch(`${ai.url}/chat/completions`, { method: 'POST', body: JSON.stringify({ model: 'm', messages: [{ role: 'assistant', content: '', reasoning_content: 'seed', partial: true }] }) });
        ai.next.push({ text: 'Yes.', thinking: 'Hm.' }, { error: 429, text: 'Slow down' }, 'plain'); const a = (await (await ask()).json()).choices[0].message; assert.equal(a.content, 'Yes.'); assert.equal(a.reasoning_content, 'Hm.'); assert.equal(got[0].messages[0].reasoning_content, 'seed');
        const b = await ask(); assert.equal(b.status, 429); assert.match((await b.json()).error.message, /Slow down/); assert.equal((await (await ask()).json()).choices[0].message.content, 'plain');
    } finally { await ai.close(); }
});

// Bug hunt of 2027-01-01
test('a new start: without the last extension, on data as at the start, also after a check that was cut off', async () => {
    const w = made(); try {
        await w.bench.start(); const own = path.join(w.user, 'bench', 'data', 'default-user'), set = path.join(own, 'settings.json'), was = JSON.parse(fs.readFileSync(path.join(w.user, 'bench', 'base', 'settings.json'), 'utf8')); await w.bench.trial('one', { 'index.js': '1' }); fs.writeFileSync(set, JSON.stringify({ ...was, extension_settings: { theirs: 1 } })); await w.bench.stop(); let seen = null; w.broken = () => { seen = { ext: fs.existsSync(path.join(own, 'extensions', 'one')), theirs: 'theirs' in (JSON.parse(fs.readFileSync(set, 'utf8')).extension_settings || {}) }; return false; };
        w.keep = true; await w.bench.start(); assert.deepEqual(seen, { ext: false, theirs: false });
    } finally { w.done(); }
});

test('a trial takes away what the one before made: lorebooks, themes, the page\'s storage', async () => {
    const w = made(); try {
        await w.bench.start(); const own = path.join(w.user, 'bench', 'data', 'default-user'); put(own, { 'worlds/left.json': '{}', 'themes/left.json': '{}', 'groups/left.json': '{}' }); const n = w.cleared || 0; await w.bench.trial('one', { 'index.js': '1' }); for (const d of ['worlds', 'themes', 'groups']) assert.deepEqual(fs.readdirSync(path.join(own, d)), [], d); assert.equal(w.cleared, n + 1);
    } finally { w.done(); }
});

test('a try waits for a check that runs, and doesn\'t take its extensions away', async () => {
    const w = made(); try {
        await w.bench.start(); const src = path.join(w.tmp, 'theirs'); put(src, { 'index.js': '1' }); await w.bench.borrow([{ folder: 'one', from: src }]); let done = false; const t = w.bench.trial('two', { 'index.js': '2' }).then(() => { done = true; }); await new Promise(r => setTimeout(r, 400)); assert.equal(done, false); assert.equal((await w.bench.round({})).ready, true); await w.bench.trial('', null); await t; assert.deepEqual(fs.readdirSync(path.join(w.user, 'bench', 'data', 'default-user', 'extensions')), ['two']);
    } finally { w.done(); }
});
