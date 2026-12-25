// What the review of 2026-12-26 found in the app's own modules (Batch 34b, project note R-06 to R-27). Each failed before.
// Some of these modules need Electron: they get a stand-in here, so the real code runs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const NAMES = ['app', 'BrowserWindow', 'clipboard', 'contentTracing', 'crashReporter', 'desktopCapturer', 'dialog', 'globalShortcut', 'Menu', 'MenuItem', 'nativeImage', 'nativeTheme', 'Notification', 'powerMonitor', 'powerSaveBlocker', 'protocol', 'safeStorage', 'screen', 'session', 'shell', 'Tray', 'utilityProcess', 'webContents', 'WebContentsView', 'webFrameMain'];
const ELECTRON = `data:text/javascript,${encodeURIComponent(`export const ${NAMES.map(n => `${n} = {}`).join(', ').replace('protocol = {}', 'protocol = { registerSchemesAsPrivileged() {}, handle() {} }')}, net = { fetch: (...a) => globalThis.__fetch(...a) }, ipcMain = { handle() {}, on() {} }; export default {};`)}`;
registerHooks({ resolve: (s, c, next) => (s === 'electron' ? { url: ELECTRON, shortCircuit: true } : s === 'original-fs' ? { url: 'node:fs', shortCircuit: true } : next(s, c)) });
const T = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'found34b-')), dir = n => { const d = path.join(T, n); fs.mkdirSync(d, { recursive: true }); return d; }, put = (f, t = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f; };
after(() => fs.rmSync(T, { recursive: true, force: true }));
const wait = ms => new Promise(r => setTimeout(r, ms));

test('R-24: an update whose folder is busy never takes the user\'s files along', { skip: process.platform !== 'win32' }, async () => {
    const { swapIn } = await import('../../runtime.js'), d = dir('ooba/app'), tmp = `${d}.partial`, chat = put(path.join(d, 'user_data', 'my chat.json'), 'mine');
    put(path.join(tmp, 'new.txt')); put(path.join(tmp, 'user_data', 'default.json'));
    const busy = spawn('ping', ['-n', '30', '127.0.0.1'], { cwd: d, stdio: 'ignore' }); await wait(500);
    assert.throws(() => swapIn(tmp, d, ['user_data'])); fs.rmSync(tmp, { recursive: true, force: true }); // (what install() does then)
    assert.equal(fs.readFileSync(chat, 'utf8'), 'mine'); busy.kill(); await wait(500);
    put(path.join(tmp, 'new.txt')); put(path.join(tmp, 'user_data', 'default.json')); swapIn(tmp, d, ['user_data']);
    assert.equal(fs.readFileSync(chat, 'utf8'), 'mine'); assert.ok(fs.existsSync(path.join(d, 'new.txt'))); assert.ok(!fs.existsSync(path.join(d, 'user_data', 'default.json')), 'the user\'s folder as it was'); assert.ok(!fs.existsSync(`${d}.old`));
});
test('R-24: what an interrupted update left behind is not thrown away', async () => {
    const { swapIn } = await import('../../runtime.js'), d = path.join(dir('cut'), 'app'), tmp = `${d}.partial`;
    put(path.join(`${d}.old`, 'user_data', 'a.json'), 'mine'); put(path.join(tmp, 'new.txt')); swapIn(tmp, d, ['user_data']);
    assert.equal(fs.readFileSync(path.join(d, 'user_data', 'a.json'), 'utf8'), 'mine', 'only the old one was there: it is the one to keep');
    put(path.join(`${d}.old`, 'user_data', 'b.json'), 'older'); put(path.join(tmp, 'new2.txt')); swapIn(tmp, d, ['user_data']);
    assert.equal(fs.readFileSync(path.join(d, 'user_data', 'a.json'), 'utf8'), 'mine'); const kept = fs.readdirSync(path.dirname(d)).filter(n => /^app\.old-/.test(n)); assert.equal(kept.length, 1); assert.ok(fs.existsSync(path.join(path.dirname(d), kept[0], 'user_data', 'b.json')));
});
test('R-16: a list that can\'t be saved keeps its files', async () => {
    const O = await import('../../presetorigins.js'), d = dir('orig'), S = 'F:\\Some\\SillyTavern', body = x => JSON.stringify({ prompts: [{ identifier: 'a', content: x }] }); O.init({ userData: d });
    for (const n of ['A', 'B', 'C', 'D']) await O.keep(S, n, { text: body(n) }); const list = path.join(d, 'plus', (fs.readdirSync(path.join(d, 'plus')).find(f => f.endsWith('.json')))), before = O.all(S).presets, files = fs.readdirSync(path.join(d, 'plus', 'origins')).sort();
    fs.mkdirSync(`${list}.tmp`); // (writing it fails now)
    O.gone(S, 'A'); O.rename(S, 'B', 'C'); O.copy(S, 'B', 'D'); await O.keep(S, 'B', { text: body('other') });
    assert.deepEqual(fs.readdirSync(path.join(d, 'plus', 'origins')).sort(), files); assert.deepEqual(O.all(S).presets, before); fs.rmdirSync(`${list}.tmp`); O.init({ userData: d }); for (const n of ['A', 'B', 'C', 'D']) assert.equal((await O.body(S, n)).text, body(n));
});
test('R-18: the way back of a migration is on the disk while it runs', async () => {
    const M = await import('../../migrate.js'), src = dir('from'), dst = dir('to'); M.initMigrate({ logLine() {} }); for (let i = 0; i < 450; i++) put(path.join(src, 'data', 'default-user', 'worlds', `w${i}.json`), '{}'); fs.mkdirSync(path.join(dst, 'data', 'default-user'), { recursive: true });
    const s = await M.scan({ src, srcUser: 'default-user', dst, dstUser: 'default-user' }), keys = s.categories.flatMap(c => c.items.map(i => i.key)), real = fs.promises.copyFile; let n = 0, known = -1;
    fs.promises.copyFile = async (...a) => { if (++n === 430) { const j = path.join(M.journalsDir(dst), fs.readdirSync(M.journalsDir(dst))[0], 'journal.json'); known = JSON.parse(fs.readFileSync(j, 'utf8')).added.length; } return real(...a); };
    try { const r = await M.run(s.id, keys, 'newer'); assert.equal(r.added, 450, JSON.stringify(r)); } finally { fs.promises.copyFile = real; } assert.ok(known >= 400, `${known} of 430 known`);
});
test('R-23: a backup from another folder can be put back before the app made one here', async () => {
    const M = await import('../../maintenance.js'), st = dir('st23'), out = dir('elsewhere'); put(path.join(st, 'data', 'a.txt'), 'mine'); put(path.join(out, 'bad.zip'), 'no zip');
    const real = fs.renameSync; let aside = false; fs.renameSync = (a, b) => { real(a, b); if (/data-before-restore/.test(b)) aside = true; }; try { await M.restoreBackup(st, 'bad.zip', out); } finally { fs.renameSync = real; }
    assert.ok(aside, 'the data was moved aside, so the restore began'); assert.equal(fs.readFileSync(path.join(st, 'data', 'a.txt'), 'utf8'), 'mine', 'a bad zip: the data is back');
});
test('R-06: a choice for one service leaves the other services alone', async () => {
    const P = await import('../../shared/params.js'), d = () => P.clean({ sets: [{ id: 'all', name: 'All', source: '', ties: [{ is: 'glm' }], body: 'x: 1' }, { id: 'one', name: 'One', source: 'nanogpt', ties: [], body: 'x: 2' }, { id: 'more', name: 'More', source: '', ties: [], body: 'x: 3' }] }), of = (x, s) => P.find(x, s, 'glm')?.set.id ?? null;
    let x = d(); P.pick(x, 'nanogpt', 'glm', ''); assert.deepEqual([of(x, 'nanogpt'), of(x, 'openrouter')], [null, 'all'], 'none here, there as before'); P.pick(x, 'nanogpt', 'glm', 'all'); assert.equal(of(x, 'nanogpt'), 'all');
    x = d(); P.pick(x, 'nanogpt', 'glm', 'one'); assert.deepEqual([of(x, 'nanogpt'), of(x, 'openrouter')], ['one', 'all']); P.pick(x, 'nanogpt', 'glm', 'all'); assert.deepEqual([of(x, 'nanogpt'), of(x, 'openrouter')], ['all', 'all']); P.pick(x, 'nanogpt', 'glm', 'more'); assert.deepEqual([of(x, 'nanogpt'), of(x, 'openrouter')], ['more', 'more'], 'one for every service counts for every service');
});
test('R-19: a public name is not a private address', async () => {
    const { isPrivateHost: p } = await import('../../remote.js'); for (const h of ['fdroid.org', 'fcloud.example.com', 'fe80.example.com', 'example.com', '8.8.8.8', '2001:db8::1']) assert.equal(p(h), false, h); for (const h of ['::1', '[fd12::1]', 'fc00::2', 'fe80::1', 'febf::1', '192.168.0.5', 'mypc', 'nas.local']) assert.equal(p(h), true, h);
});
test('R-20: replacing with a look at what stands around it', async () => {
    const X = await import('../../shared/textreplace.js'), all = (t, q, r, o = {}) => X.replaceAllInText(t, X.compileQuery({ query: q, regex: true, ...o }), r).text;
    assert.equal(all('foobar foobaz', 'foo(?=bar)', 'X'), 'Xbar foobaz'); assert.equal(all('Mr. Smith, Smith', '(?<=Mr\\. )Smith', 'Jones'), 'Mr. Jones, Smith'); assert.equal(all('a1 b2', '(\\w)(\\d)', '$2$1'), '1a 2b'); assert.equal(all('a1', '(?<x>\\w)(\\d)', '$<x>-$&-$$-$2-$3-$10'), 'a-a1-$-1-$3-a0'); assert.equal(all('cat concat', 'cat', 'dog', { wholeWord: true }), 'dog concat'); assert.equal(all('b', '(a)?b', '[$1]'), '[]');
    const c = X.compileQuery({ query: 'foo(?=bar)', regex: true }), m = X.findMatches('foobar', c)[0]; assert.equal(X.replaceAt('foobar', m.start, m.end, 'X', { compiled: c }).text, 'Xbar');
});
test('R-21: stopping a server that is gone, or can\'t be stopped, ends', { timeout: 8000 }, async () => {
    const I = await import('../../instances.js'), srv = pid => ({ child: Object.assign(new EventEmitter(), { pid, kill() {} }), port: 1, label: 'x', exited: false }); await I.stopServer(srv(undefined), 400); await I.stopServer(srv(2 ** 22 + 1), 400);
});
test('R-22: a certificate counts for exactly its addresses', async () => {
    const S = await import('../../serveropts.js'), d = path.join(T, 'cert'), pem = () => fs.readFileSync(path.join(d, 'cert.pem'), 'utf8'), names = ['127.0.0.1', '10.20.30.40', 'my-pc.local']; S.certificate(d, names); const a = pem(); S.certificate(d, names); assert.equal(pem(), a, 'the same addresses: the same certificate, phones trust it already'); S.certificate(d, ['10.20.30.4']); assert.notEqual(pem(), a);
});
test('R-25: a download that was cut off after its last byte is finished, and a refused place starts over', async () => {
    const A = await import('../../aiapps.js'), d = dir('models'), text = 'model '.repeat(50), sha = (await import('node:crypto')).createHash('sha256').update(text).digest('hex'), size = text.length; let asked = 0; A.initAiApps({ modelProgress() {}, settings: () => ({}) });
    globalThis.__fetch = async (_u, o) => { asked++; const from = Number(/bytes=(\d+)/.exec(o.headers.Range || '')?.[1] || 0); return from >= size ? new Response('', { status: 416 }) : new Response(text.slice(from), { status: from ? 206 : 200 }); };
    put(path.join(d, 'a.gguf.partial'), text); assert.equal((await A.downloadModel({ repo: 'a/b', parts: [{ path: 'a.gguf', size, sha256: sha }], folder: d })).ok, true); assert.equal(asked, 0); assert.equal(fs.readFileSync(path.join(d, 'a.gguf'), 'utf8'), text);
    // (its size isn't known: only the server can say that there is no more)
    put(path.join(d, 'b.gguf.partial'), 'model '.repeat(50) + 'rest'); const r = await A.downloadModel({ repo: 'a/b', parts: [{ path: 'b.gguf', size: 0, sha256: sha }], folder: d }); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(fs.readFileSync(path.join(d, 'b.gguf'), 'utf8'), text);
});
test('R-13: another picture in front of the window is asked about again', async () => {
    (await import('../../themes.js')).initThemes(dir('themes')); const P = await import('../../themepackage.js'), root = path.join((await import('../../themes.js')).packagesDir(), 'one');
    const colors = Object.fromEntries((await import('../../themes.js')).COLOR_KEYS.map(k => [k, '#112233'])), make = (z, w, pic) => { put(path.join(root, 'theme.json'), JSON.stringify({ name: 'One', colors, layers: [{ id: 'l', src: 'assets/a.png', z, width: w }] })); put(path.join(root, 'assets', 'a.png'), pic); };
    make('above', '50%', 'x'); const key = P.list()[0]?.id; assert.ok(key, 'the theme is read'); const f = (z, w, pic) => { make(z, w, pic); return P.fingerprint(key); }; const a = f('above', '50%', 'x'); assert.equal(f('above', '50%', 'x'), a); assert.notEqual(f('above', '100%', 'x'), a); assert.notEqual(f('above', '50%', 'other'), a); assert.equal(f('behind', '50%', 'x'), f('behind', '90%', 'y'), 'behind the content nobody has to say yes');
});
test('R-11: taking something away twice takes one away', async () => { const { drop } = await import('../../extensions.js'), l = ['a', 'b', 'c']; drop(l, 'a'); drop(l, 'a'); assert.deepEqual(l, ['b', 'c']); });
test('R-27: the own folder is hidden however it is written', async () => { const S = await import('../../serveropts.js'), C = await import('../../pccheck.js'), h = os.homedir(); for (const p of [h, h.toUpperCase(), h.toLowerCase()]) { assert.equal(S.privatePath(`${p}\\x`), '%USERPROFILE%\\x'); assert.ok(!JSON.stringify(C.report([['Versions', [['app', `${p}\\x`]]]]) || '').toLowerCase().includes(JSON.stringify(h).slice(1, -1).toLowerCase())); } });

// SillyTavern gives <html> no height below 1000 pixels: what is fixed and measures from the bottom stands above the screen there
test('R-02, R-05, R-26: nothing fixed on the page measures from the bottom of <html>', () => {
    const page = path.join(import.meta.dirname, '..', '..', 'page'), bad = [];
    for (const f of fs.readdirSync(page).filter(n => /\.(js|css)$/.test(n))) for (const m of fs.readFileSync(path.join(page, f), 'utf8').matchAll(/\{([^{}]*position:\s*fixed[^{}]*)\}/g)) {
        const css = m[1].replace(/\/\*[\s\S]*?\*\//g, ''), inset = /(?:^|[;\s])inset:\s*([^;!]+)/.exec(css)?.[1].trim().split(/\s+(?![^(]*\))/), low = inset ? inset[2] ?? inset[0] : 'auto', bottom = /(?:^|[;\s])bottom:\s*([^;!]+)/.exec(css)?.[1].trim();
        if (low !== 'auto' || (bottom && bottom !== 'auto')) bad.push(`${f}: ${css.trim().slice(0, 70).replace(/\s+/g, ' ')}`);
    }
    assert.deepEqual(bad, []);
});
