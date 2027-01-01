// The add-on Chat (addons/chat): connections, keys, the stream of an answer, chat files, and the way to its page (addonpages.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire, registerHooks } from 'module';
const require = createRequire(import.meta.url);
const services = require('../../addons/chat/services.cjs'), makeKeys = require('../../addons/chat/keys.cjs'), talk = require('../../addons/chat/talk.cjs'), files = require('../../addons/chat/chats.cjs'), chat = require('../../addons/chat/main.cjs');

const tmp = () => fs.mkdtempSync(path.join(process.env.ST_RUNS || os.tmpdir(), 'chat-unit-'));
const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from([...Buffer.from(s)].map(b => b ^ 7)), decryptString: b => Buffer.from([...b].map(x => x ^ 7)).toString() };
const sse = (...parts) => new Response(new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
const d = delta => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
const ask = (res, more = {}) => talk.answer({ fetch: async () => res, base: 'https://x.test/v1', key: 'sk-secret-123456', service: {}, model: 'm', messages: [], ...more });
const until = async fn => { for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } throw new Error('never came'); };

test('a key stays with its service and address', () => {
    let list = []; const c = services.open({ get: () => list, set: l => { list = l; } });
    const a = c.save({ source: 'nanogpt', key: { enc: 'x' } });
    assert.throws(() => c.save({ id: a.id, source: 'openai' }), /needs a key/);
    assert.deepEqual(c.save({ id: a.id, source: 'nanogpt', name: 'Mine' }).key, { enc: 'x' });
    const own = c.save({ source: 'custom', url: 'http://127.0.0.1:5001/v1/chat/completions', key: { enc: 'y' } });
    assert.equal(own.url, 'http://127.0.0.1:5001/v1');
    assert.equal(c.save({ id: own.id, source: 'custom', url: 'http://other.test/v1' }).key, null);
    assert.throws(() => services.address('https://u:p@x.test'), /password/);
    assert.equal(services.baseOf({ source: 'zai', region: 'coding' }), 'https://api.z.ai/api/coding/paas/v4');
    for (const [k, s] of Object.entries(services.SERVICES)) if (k !== 'custom') assert.match(s.url, /^https:\/\//, k);
});

test('keys: encrypted, or read from SillyTavern only for the service that is asked for', () => {
    const dir = tmp(), K = makeKeys(safeStorage); fs.mkdirSync(path.join(dir, 'data/default-user'), { recursive: true });
    const sealed = K.seal(' sk-abcdefghijk '); assert.ok(!JSON.stringify(sealed).includes('abcdefg')); assert.equal(K.open(sealed), 'sk-abcdefghijk'); assert.equal(sealed.end, 'ijk');
    assert.throws(() => K.seal('a b'), /space/);
    fs.writeFileSync(path.join(dir, 'data/default-user/secrets.json'), JSON.stringify({ api_key_nanogpt: [{ id: '1', value: 'nano-key-00001', label: 'A', active: true }], api_key_openai: [{ id: '1', value: 'openai-key-0002', label: 'B' }], api_key_old: 'plain-old-key-9' }));
    assert.deepEqual(K.saved(dir, 'api_key_nanogpt'), [{ id: '1', label: 'A', end: '001', active: true }]);
    assert.equal(K.open({ st: { folder: dir, id: '1' } }, 'api_key_openai'), 'openai-key-0002');
    assert.equal(K.open({ st: { folder: dir, id: '' } }, 'api_key_old'), 'plain-old-key-9');
    assert.throws(() => K.open({ st: { folder: dir, id: '2' } }, 'api_key_openai'), /isn't in SillyTavern/);
    assert.throws(() => K.open({ st: { folder: dir, id: '1' } }, null), /isn't in SillyTavern/);
    fs.mkdirSync(path.join(dir, 'elsewhere/default-user'), { recursive: true }); fs.writeFileSync(path.join(dir, 'config.yaml'), 'port: 8000\ndataRoot: "./elsewhere" # moved\n');
    assert.deepEqual(K.saved(dir, 'api_key_nanogpt'), []);
    fs.rmSync(dir, { recursive: true });
});

test('an answer in pieces, cut anywhere', async () => {
    const all = ': hello\n\n' + d({ reasoning_content: 'hm ' }) + d({ reasoning_content: 'yes', reasoning: 'yes' }) + d({ content: 'Grüße ' }).replace(/\n/g, '\r\n') + d({ content: '🦊' }) + 'data: [DONE]\n\n';
    const bytes = new TextEncoder().encode(all);
    for (const size of [1, 3, 7, 1000]) {
        const res = new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } }));
        assert.deepEqual(await ask(res), { think: 'hm yes', text: 'Grüße 🦊', cut: false });
    }
    assert.equal((await ask(sse('data: {"choices":[{"delta":{"content":"a"}}]}\ndata: {"choices":[{"delta":{"content":"b"}}]}'))).text, 'ab');
    assert.equal((await ask(new Response('{"choices":[{"message":{"content":"whole"},"finish_reason":"length"}]}', { headers: { 'content-type': 'application/json' } }))).cut, true);
    assert.deepEqual(await ask(sse(d({ content: [{ type: 'thinking', thinking: [{ text: 't' }] }, { type: 'text', text: 'x' }] }))), { think: 't', text: 'x', cut: false });
});

test('thinking inside the answer never shows half a mark', async () => {
    const seen = []; const r = await ask(sse(...'<think>a < b</think>\n\nok <think>'.split('').map(c => d({ content: c }))), { onPiece: p => seen.push(p) });
    assert.deepEqual(r, { think: 'a < b', text: 'ok <think>', cut: false });
    for (let i = 1; i < seen.length; i++) { assert.ok(seen[i].text.startsWith(seen[i - 1].text)); assert.ok(seen[i].think.startsWith(seen[i - 1].think), JSON.stringify(seen[i - 1])); }
    assert.equal(talk.split('<thi', true).text, '<thi');
});

test('what goes wrong is said in plain words, without the key', async () => {
    const no = async (res, re) => assert.rejects(ask(res), e => { assert.match(e.message, re); assert.ok(!e.message.includes('sk-secret')); return true; });
    await no(new Response('{"error":{"message":"bad key sk-secret-123456"}}', { status: 401 }), /refused the key.*bad key …/);
    await no(new Response('<html><b>Bad gateway</b></html>', { status: 502 }), /problem right now/);
    await no(sse(d({ content: 'x' }), 'data: {"error":{"message":"overloaded"}}\n\n'), /broke off: overloaded/);
    await no(sse('data: [DONE]\n\n'), /empty answer/);
    await no(sse(d({ reasoning: 'long' }), 'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n'), /room with thinking/);
    await assert.rejects(talk.answer({ fetch: async () => { throw new TypeError('x'); }, base: 'http://127.0.0.1:1', service: {} }), /Is the program running/);
});

test('a request: no redirect, the key only in its header, thinking not sent back', async () => {
    let got; await talk.answer({ fetch: async (url, o) => { got = { url, o }; return sse(d({ content: 'k' })); }, base: 'https://x.test/v1', key: 'K', service: { most: 5 }, model: 'm', messages: [{ role: 'user', content: 'u' }] });
    assert.equal(got.url, 'https://x.test/v1/chat/completions'); assert.equal(got.o.redirect, 'error'); assert.equal(got.o.headers.authorization, 'Bearer K');
    assert.deepEqual(JSON.parse(got.o.body), { model: 'm', messages: [{ role: 'user', content: 'u' }], stream: true, max_tokens: 5 });
});

test('the list of models', async () => {
    const list = await talk.models({ fetch: async () => Response.json({ data: [{ id: 'a', context_length: 1000, subscription: { included: true }, capabilities: { vision: true } }, { id: 'a' }, { id: 'text-embedding-3' }, { id: 'pic', architecture: { output_modalities: ['image'] } }, { id: 'models/g' }] }), base: 'https://x.test', service: {} });
    assert.deepEqual(list, [{ id: 'a', name: 'a', context: 1000, pictures: true, sub: true }, { id: 'g', name: 'g' }]);
});

test('chat files: order, a broken one, delete and bring back', () => {
    const dir = tmp(), bad = []; fs.mkdirSync(path.join(dir, 'chats')); fs.writeFileSync(path.join(dir, 'chats/broken1.json'), '{');
    const c = files.open(dir, { broken: f => bad.push(f) }), a = c.save(c.create('# One\nmore', 1000)), b = c.save(c.create('x'.repeat(90), 2000));
    assert.deepEqual(c.list().map(x => x.id), [b.id, a.id]); assert.equal(a.title, 'One'); assert.equal(b.title.length, 60); assert.deepEqual(bad, ['broken1.json']); assert.ok(fs.existsSync(path.join(dir, 'chats/broken1.json')));
    c.remove(a.id); assert.throws(() => c.get(a.id)); c.bringBack(a.id); assert.equal(c.get(a.id).title, 'One');
    c.remove(a.id); files.open(dir); assert.deepEqual(fs.readdirSync(dir), ['chats']);
    assert.throws(() => c.get('../../x'), /isn't there/);
    fs.rmSync(dir, { recursive: true });
});

function app(answer) {
    const dir = tmp(), data = {}, on = {}, sent = [], log = [];
    const api = { dir, log: m => log.push(m), on: (e, fn) => { on[e] = fn; }, storage: { get: (k, f) => (k in data ? structuredClone(data[k]) : f), set: (k, v) => { data[k] = structuredClone(v); } }, sillytavern: { folder: () => dir }, launcherPage: { handle() {}, send: m => sent.push(structuredClone(m)) } };
    const H = chat.activate(api, { electron: { safeStorage, clipboard: {}, shell: {} }, fetch: answer });
    return { H, dir, data, on, sent, log, done: () => { on.quit(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const connected = a => { const c = a.H.connect({ source: 'custom', url: 'http://127.0.0.1:9/v1', key: { text: 'sk-very-secret-key' } }); a.H.pick(c.id, 'm1'); return c.id; };

test('a whole chat: title, memory, draft, key nowhere', async () => {
    const asked = []; const a = app(async (_u, o) => { asked.push(JSON.parse(o.body).messages); return sse(d({ reasoning: 'T' }), d({ content: 'A' + asked.length })); });
    assert.throws(() => a.H.send(null, 'hi'), /connection/); connected(a);
    a.H.draft(null, 'half'); assert.equal(a.H.state().draft, 'half');
    const { id } = a.H.send(null, 'Hello there'); await until(() => a.sent.some(m => m.type === 'end'));
    assert.equal(a.H.state().draft, ''); a.H.send(id, 'And?'); await until(() => a.sent.filter(m => m.type === 'end').length === 2);
    assert.deepEqual(asked[1], [{ role: 'user', content: 'Hello there' }, { role: 'assistant', content: 'A1' }, { role: 'user', content: 'And?' }]);
    assert.equal(a.H.chat(id).messages.length, 4); assert.equal(a.H.state().chats[0].title, 'Hello there');
    const disk = JSON.stringify([a.data, a.H.state(), a.sent, a.log, a.H.form(), fs.readFileSync(path.join(a.dir, 'user/chats', `${id}.json`), 'utf8')]);
    assert.ok(!disk.includes('very-secret')); a.done();
});

test('a key saved in SillyTavern: shown without its text, sent to its own service only', async () => {
    const got = []; const a = app(async (u, o) => { got.push([u, o.headers.authorization]); return sse(d({ content: 'ok' })); });
    fs.mkdirSync(path.join(a.dir, 'data/default-user'), { recursive: true }); fs.writeFileSync(path.join(a.dir, 'data/default-user/secrets.json'), JSON.stringify({ api_key_deepseek: [{ id: 'd1', value: 'deepseek-key-777', label: 'Mine', active: true }], api_key_openai: [{ id: 'o1', value: 'openai-key-888' }], api_key_custom: [{ id: 'c1', value: 'custom-key-999' }] }));
    const f = a.H.form(); assert.deepEqual(f.find(s => s.id === 'deepseek').saved, [{ id: 'd1', label: 'Mine', end: '777', active: true }]); assert.deepEqual(f.find(s => s.id === 'custom').saved, []); assert.ok(!/key-\d/.test(JSON.stringify(f)));
    const c = a.H.connect({ source: 'deepseek', key: { st: 'd1' } }); a.H.pick(c.id, 'm'); a.H.send(null, 'q'); await until(() => a.sent.some(m => m.type === 'end'));
    assert.deepEqual(got, [['https://api.deepseek.com/chat/completions', 'Bearer deepseek-key-777']]); assert.ok(!/key-\d/.test(JSON.stringify([a.data, a.sent, a.log])));
    a.H.connect({ source: 'custom', url: 'http://127.0.0.1:9/v1', key: { st: 'd1' } }); assert.equal(a.data.connections.at(-1).key, null); a.done();
});

test('failed, tried again, stopped, quit in the middle', async () => {
    let mode = 'fail', push; const a = app(async (_u, o) => {
        if (mode === 'fail') return new Response('', { status: 500 });
        return new Response(new ReadableStream({ start(c) { push = t => c.enqueue(new TextEncoder().encode(d({ content: t }))); push('part'); o.signal.addEventListener('abort', () => { try { c.error(new DOMException('x', 'AbortError')); } catch { /* ended */ } }); } }));
    });
    connected(a); const { id } = a.H.send(null, 'q'); await until(() => !a.H.state().running.length);
    assert.match(a.H.chat(id).messages[1].error, /problem/);
    mode = 'slow'; a.H.again(id); await until(() => a.sent.some(m => m.type === 'piece'));
    assert.equal(a.H.chat(id).messages.length, 1); assert.equal(a.H.chat(id).answer.text, 'part');
    assert.throws(() => a.H.send(id, 'more'), /Wait/);
    a.H.rename(id, 'New name'); a.H.stop(id);
    let c = a.H.chat(id); assert.deepEqual([c.title, c.messages.length, c.messages[1].text, c.messages[1].stopped], ['New name', 2, 'part', true]);
    a.H.send(id, 'q2'); await until(() => a.H.chat(id).answer?.text === 'part'); a.on.quit();
    c = a.H.chat(id); assert.deepEqual(c.messages.map(m => m.text), ['q', 'part', 'q2', 'part']);
    a.H.remove(id); assert.equal(a.H.state().chats.length, 0); a.H.bringBack(id); assert.equal(a.H.state().chats.length, 1); a.done();
});

test('a chat deleted while it is answered stays deleted', async () => {
    const a = app(async (_u, o) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(d({ content: 'x' }))); o.signal.addEventListener('abort', () => c.error(new DOMException('x', 'AbortError'))); } })));
    connected(a); const { id } = a.H.send(null, 'q'); await until(() => a.sent.some(m => m.type === 'piece')); a.H.remove(id);
    await new Promise(r => setTimeout(r, 50)); assert.deepEqual(a.H.state().chats, []); assert.ok(!fs.existsSync(path.join(a.dir, 'user/chats', `${id}.json`))); a.done();
});

test('an add-on page reaches its own folder and the app\'s look, nothing else', async () => {
    registerHooks({ resolve: (s, c, n) => (s === 'electron' ? { url: 'data:text/javascript,export const protocol={registerSchemesAsPrivileged(){},handle(){}};export default {}', shortCircuit: true } : n(s, c)) });
    const { addonFile } = await import('../../addonpages.js'); const page = id => (id === 'chat' ? { root: 'R' } : undefined), f = u => addonFile(u, page, 'APP');
    assert.deepEqual(f('st-addon://chat/page.js'), { root: 'R', rel: 'page.js' });
    assert.deepEqual(f('st-addon://chat/_app/page.css'), { root: 'APP', rel: 'addonpage.css' });
    assert.deepEqual(f('st-addon://chat/_app/fonts/vt323-latin-400-normal.woff2'), { root: 'APP', rel: 'fonts/vt323-latin-400-normal.woff2' });
    for (const u of ['st-addon://chat/%2e%2e%2fmain.js', 'st-addon://chat/..%5cx.js', 'st-addon://chat/data.json', 'st-addon://other/page.js', 'st-addon://chat/_app/main.js', 'st-addon://chat/_app/fonts/../main.js', 'https://chat/page.js', 'st-addon://chat/']) assert.equal(f(u), null, u);
});
