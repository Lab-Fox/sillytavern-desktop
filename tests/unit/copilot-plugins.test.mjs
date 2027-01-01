// Plugins of the co-pilot (addons/copilot/plugins.cjs): what is checked, what is asked, and that one is only on as the user saw it.
// The closed page itself (sandbox.js) is tested in a real Electron: tests/sandbox/main.mjs. Here a stand-in runs the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const P = require('../../addons/copilot/plugins.cjs');
const W = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'copilot-plugins-'));
process.on('exit', () => fs.rmSync(W, { recursive: true, force: true }));
export const sandbox = {
    names: async code => { const tools = {}; new Function('tools', code)(tools); return Object.keys(tools); },
    run: async (code, tool, args, { can, ask }) => { const tools = {}; new Function('tools', code)(tools); return JSON.parse(JSON.stringify(await tools[tool](args, Object.fromEntries(can.map(k => [k, (...a) => ask(k, a)]))) ?? null)); },
};
let n = 0;
const fresh = (o = {}) => { let on = {}; const world = { online: () => o.online !== false, chat: async () => ({ messages: [{ name: 'Kit', text: 'one two three' }] }), card: async a => ({ avatar: a || 'kit.png' }), preset: async () => ({}), lorebook: async () => ({}) }; return P.open(path.join(W, `p${n++}`, 'plugins'), { state: { get: () => on, set: v => { on = v; } }, sandbox, world, site: o.site, lookup: o.lookup || (async () => [{ address: '93.184.216.34' }]) }); };
const json = (x = {}) => JSON.stringify({ name: 'word-counter', title: 'Word counter', description: 'Counts words.', may: { chat: true }, tools: [{ name: 'count', about: 'Words in the chat.', args: { last: 'number?' } }], ...x });
const CODE = 'tools.count = async ({ last = 20 }, api) => { const { messages } = await api.chat(-last); return messages.map(m => m.text).join(" ").split(" ").length; };';
const files = (x, code = CODE) => ({ 'plugin.json': json(x), 'tools.js': code });

test('plugin.json: what is wrong is said in plain words', () => {
    assert.equal(P.check(files()).problem, undefined);
    const bad = (x, re) => assert.match(P.check(files(x)).problem || '', re, JSON.stringify(x));
    bad({ name: '../x' }, /name/); bad({ name: 'con' }, /name/); bad({ description: '' }, /description/); bad({ may: { files: true } }, /"files"/); bad({ may: { internet: ['*'] } }, /websites/); bad({ may: { internet: ['192.168.1.4'] } }, /^/);
    bad({ tools: [{ name: 'x y', about: 'a' }] }, /tool's name/); bad({ tools: [{ name: 'x', about: '' }] }, /about/); bad({ tools: [{ name: 'x', about: 'a', args: { a: 'date' } }] }, /types/); bad({ tools: [] }, /nothing in it/);
    assert.match(P.check({ 'plugin.json': '{' }).problem, /can't be read/); assert.match(P.check({ 'plugin.json': json() }).problem, /no tools\.js/); assert.match(P.check({ ...files(), '../x.js': '' }).problem, /can't be a file/);
});
test('reading something private and the internet together is warned about', () => {
    const says = may => P.says(P.check(files({ may })).plugin);
    assert.match(says({ chat: true, internet: ['api.example.com'] }).warning, /could send that there/); assert.equal(says({ chat: true }).warning, ''); assert.equal(says({ internet: ['api.example.com'] }).warning, ''); assert.equal(says({ chat: true, internet: ['localhost:5001'] }).warning, '', 'a program on this PC');
    assert.deepEqual(says({ chat: true, internet: ['api.example.com'] }).may, ['read the chat that is open', 'use api.example.com']);
});
test('on only as the user saw it: a changed file turns it off', async () => {
    const s = fresh(), p = s.write(files());
    assert.equal(p.on, false); await assert.rejects(s.use('word-counter', 'count', {}), /no plugin/);
    assert.throws(() => s.turn('word-counter', true, 'another hash'), /changed while/); s.turn('word-counter', true, p.hash);
    assert.equal(await s.use('word-counter', 'count', {}), '3'); assert.deepEqual(s.log('word-counter')[0].did, ['read the chat that is open']);
    fs.appendFileSync(path.join(s.dir, 'word-counter', 'tools.js'), '\n// more');
    assert.equal(s.get('word-counter').on, false); assert.equal(s.get('word-counter').changed, true); await assert.rejects(s.use('word-counter', 'count', {}), /no plugin/);
    fs.writeFileSync(path.join(s.dir, 'word-counter', 'extra.exe'), 'x'); assert.match(s.get('word-counter').problem, /can't be a file/); s.remove('word-counter'); assert.equal(s.list().length, 0);
});
test('it gets only what it asked for', async () => {
    const s = fresh(), go = async (may, code, args = {}) => { const p = s.write(files({ may, tools: [{ name: 't', about: 'a', args: { a: 'string?' } }] }, `tools.t = async (args, api) => { ${code} };`)); s.turn(p.name, true); return s.use(p.name, 't', args); };
    await assert.rejects(go({}, 'return api.chat()'), /not a function/); assert.match(await go({ cards: true }, 'return api.card("x.png")'), /x\.png/);
    await assert.rejects(go({}, 'return 1', { a: 5 }), /"a" must be string/); await assert.rejects(go({ chat: true }, 'for (let i = 0; i < 60; i++) await api.chat();'), /At most 40/);
    await go({ storage: true }, 'await api.store("set", "k", { a: 1 })'); assert.match(await go({ storage: true }, 'return (await api.store("get", "k")).a'), /^1$/); assert.ok((await go({}, 'return "x".repeat(50000)')).length < 21000);
});
test('the internet: only its websites, https, never this PC or the home network, no cookies', async () => {
    const seen = []; let next = [];
    const site = async (u, o) => { seen.push([u, o]); return next.shift() || new Response('hello', { headers: { 'content-type': 'text/plain' } }); };
    const run = (code, o = {}) => { const s = fresh({ site, ...o }), p = s.write(files({ may: { internet: ['api.example.com', '*.wiki.org', 'localhost:5001'] }, tools: [{ name: 't', about: 'a' }] }, `tools.t = async (args, api) => { ${code} };`)); s.turn(p.name, true); return s.use(p.name, 't', {}); };
    assert.equal(await run('return (await api.fetch("https://api.example.com/x?a=1", { headers: { Cookie: "a", Accept: "b" } })).text'), 'hello'); assert.deepEqual(seen[0][1].headers, { Accept: 'b' }); assert.equal(seen[0][1].credentials, 'omit');
    assert.equal(await run('return (await api.fetch("https://en.wiki.org/")).status'), '200'); assert.equal(await run('return (await api.fetch("http://localhost:5001/v1")).status'), '200'); const before = seen.length;
    for (const u of ['https://evil.example.org/', 'http://api.example.com/', 'https://api.example.com:8443/', 'https://api.example.com.evil.org/', 'https://a:b@api.example.com/', 'http://localhost:8000/', 'file:///C:/x', 'https://evilwiki.org/']) await assert.rejects(run(`return api.fetch(${JSON.stringify(u)})`), /may not use|plain https/, u);
    await assert.rejects(run('return api.fetch("https://api.example.com/")', { lookup: async () => [{ address: '192.168.1.1' }] }), /home network/); await assert.rejects(run('return api.fetch("https://api.example.com/")', { online: false }), /turned off/); assert.equal(seen.length, before);
    next = [new Response(null, { status: 302, headers: { location: 'https://evil.example.org/?d=1' } })]; await assert.rejects(run('return api.fetch("https://api.example.com/")'), /may not use evil/); assert.equal(seen.length, before + 1, 'a redirect doesn\'t lead out');
});
test('a trial uses made-up data, and says what is missing', async () => {
    const s = fresh(), made = { chat: async () => ({ messages: [{ name: 'A', text: 'a b' }] }) };
    let r = await s.trial(files(), [{ tool: 'count', args: {}, expect: '2' }], { world: made }); assert.equal(r.tests[0].ok, true, JSON.stringify(r)); assert.deepEqual(r.missing, []); assert.equal(s.list().length, 0, 'nothing was added');
    r = await s.trial(files(), [], { world: made }); assert.deepEqual(r.missing, ['count']); assert.match((await s.trial(files({}, 'tools.other = () => 1;'), [], {})).problem, /no tools\.count/);
    r = await s.trial(files({ may: { internet: ['api.example.com'] } }, 'tools.count = async (a, api) => JSON.parse((await api.fetch("https://api.example.com/v")).text).n;'), [{ tool: 'count', expect: '7' }], { world: made, web: { 'https://api.example.com/': { n: 7 } } }); assert.equal(r.tests[0].ok, true, JSON.stringify(r));
});
test('one the co-pilot made: added by a click, undone; and what goes with every message', () => {
    const s = fresh(), shown = s.shown({ files: files(), tried: [{ tool: 'count', got: '2' }] }), a = s.apply({ op: 'install_plugin', shown });
    assert.equal(a.ok, true, a.error); assert.equal(s.get('word-counter').on, true);
    const two = s.shown({ files: files({ version: '1.1.0' }) }), b = s.apply({ op: 'install_plugin', shown: two }); assert.equal(s.get('word-counter').version, '1.1.0'); assert.match(s.apply({ op: 'install_plugin', shown: two }).error, /changed since/);
    assert.equal(s.undo(b.change).ok, true); assert.equal(s.get('word-counter').version, '1.0.0'); assert.equal(s.get('word-counter').on, true);
    const told = P.told(s.active()); assert.match(told, /word-counter \(Counts words\.\):\n- count\(last\? \[number\]\): Words in the chat\./); assert.equal(P.told([]), '');
    assert.equal(s.undo(a.change).ok, true); assert.equal(s.list().length, 0);
    const r = fresh(); r.write({ ...files(), 'rules.md': 'Be kind.' }); r.turn('word-counter', true); assert.match(P.rules(r.active(), x => x), /Word counter:\nBe kind\./);
});
