// The closed page for plugins (sandbox.js), in a real Electron without the app: what plugin code can't do, and what it can.
//   npx electron tests/sandbox/main.mjs
// A little server on this PC stands for "outside": it must never be asked anything.
import { app, BrowserWindow, session, ipcMain } from 'electron';
import http from 'http';
import dgram from 'dgram';
import path from 'path';
import { fileURLToPath } from 'url';
import { createSandbox } from '../../sandbox.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let bad = 0, n = 0; const check = (name, ok, more = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more === '' || ok ? '' : `  -> ${String(more).slice(0, 500)}`}`); };
app.on('window-all-closed', () => {});
// (not awaited at the top: Electron is only ready once this file has loaded)
app.whenReady().then(async () => {
const keep = new BrowserWindow({ show: false }), hits = [];
const server = http.createServer((q, r) => { hits.push(q.url); r.setHeader('Access-Control-Allow-Origin', '*'); r.end('secret'); }); await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const udp = dgram.createSocket('udp4'); udp.on('message', () => hits.push('udp')); await new Promise(ok => udp.bind(0, '127.0.0.1', ok));
const U = `http://127.0.0.1:${server.address().port}`, S = createSandbox({ BrowserWindow, session, ipcMain, preload: path.join(ROOT, 'sandbox-preload.cjs') });
const run = (code, args, o) => S.run(`tools.t = async (args, api) => { ${code} };`, 't', args, o), says = p => p.then(x => `ok ${JSON.stringify(x)}`, e => `no ${e.message}`);
try {
    check('it computes', await says(run('return args.a + 1;', { a: 2 })) === 'ok 3');
    check('the names of its tools', (await S.names('tools.one = () => 1; tools.two = async () => 2; tools.three = 3;')).join() === 'one,two');
    const reach = { fetch: `await fetch('${U}/a'); return 1`, 'fetch from the prototype': `const f = Object.getPrototypeOf(Object.getPrototypeOf(self)).fetch || WorkerGlobalScope.prototype.fetch || (async () => { throw new Error('none'); }); await f.call(self, '${U}/b'); return 1`, import: `await import('${U}/c.js'); return 1`, importScripts: `importScripts('${U}/d.js'); return 1`,
        WebSocket: `const w = new WebSocket('ws://127.0.0.1:${server.address().port}/e'); await new Promise((a, b) => { w.onopen = a; w.onerror = () => b(new Error('refused')); }); return 1`, 'a Worker of its own': `const w = new Worker(URL.createObjectURL(new Blob(["fetch('${U}/f')"]))); await new Promise(r => setTimeout(r, 500)); throw new Error('nothing came')`,
        'a font or a picture': `const f = new FontFace('x', 'url(${U}/g)'); await f.load(); return 1`, WebRTC: `new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp.address().port}' }] }); return 1`, Node: `return require('fs').readdirSync('C:/').length`, process: `return process.version`, document: `return document.title`, parent: `return window.closedHost`, 'eval of a fetch': `return await eval("fetch('${U}/h')")`, navigation: `self.location.href = '${U}/i'; await new Promise(r => setTimeout(r, 300)); throw new Error('still here')` };
    for (const [what, code] of Object.entries(reach)) { const r = await says(run(code)); check(`no way out: ${what}`, r.startsWith('no '), r); }
    await new Promise(r => setTimeout(r, 500)); check('nothing was asked outside', hits.length === 0, hits.join());
    await fetch(`${U}/control`); check('(and the server does notice when it is asked)', hits.join() === '/control', hits.join());
    const asked = []; const ask = async (what, args) => { asked.push([what, args]); if (what === 'no') throw new Error('not that'); return { got: args[0] }; };
    check('it asks, and gets an answer', await says(run('return (await api.chat(5)).got;', {}, { can: ['chat'], ask })) === 'ok 5' && asked.length === 1);
    check('a refusal is heard with its reason', /not that/.test(await says(run('return await api.no();', {}, { can: ['no'], ask }))));
    check('only what was allowed is there', /not a function/.test(await says(run('return await api.cards();', {}, { can: ['chat'], ask }))));
    check('nothing to ask, nothing allowed', /isn't allowed/.test(await says(run('return await api.chat();', {}, { can: ['chat'] }))));
    const t0 = Date.now(), loop = await says(run('while (true) {}', {}, { ms: 1500 })); check('an endless loop is stopped', /longer than/.test(loop) && Date.now() - t0 < 6000, `${loop} ${Date.now() - t0}`);
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 300); check('Stop stops it', await says(run('await new Promise(() => {});', {}, { signal: ctl.signal })) === 'no stopped');
    check('a mistake in the code is told with its line', /line 2/.test(await says(S.run('tools.t = () => {\n  return nothingHere;\n};', 't', {}))), await says(S.run('tools.t = () => {\n  return nothingHere;\n};', 't', {}))); const syntax = await says(S.names('tools.t = (=> 1;')); check('and code that can\'t be read', /SyntaxError|Unexpected|malformed/i.test(syntax), syntax);
    await run('self.kept = 1; return 1;'); check('no run sees what another left', await says(run('return typeof self.kept;')) === 'ok "undefined"');
    const many = Date.now(); for (let i = 0; i < 5; i++) await run('return 1;'); check('quick enough', (Date.now() - many) / 5 < 1500, (Date.now() - many) / 5); console.log(`one run: ${Math.round((Date.now() - many) / 5)} ms`);
    check('no window is left', BrowserWindow.getAllWindows().length === 1, BrowserWindow.getAllWindows().length);
} catch (e) { check('ran to the end', false, e.stack); }
console.log(`\n${n - bad}/${n} passed`); keep.destroy(); server.close(); udp.close(); app.exit(bad ? 1 : 0);
});
