// The rules of the console (consolelog.js) and of the one in the SillyTavern window (stconsole.js), Batches 59 and 60.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import '../../consolelog.js';

const C = globalThis.StConsoleLog, APP = path.resolve(import.meta.dirname, '..', '..');
const t = (s, v = {}) => { const f = s.split('|'); return (f.length > 1 && v.n !== 1 ? f[1] : f[0]).replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m); };
let clock = 1e6;
const lines = (text, src = 'out') => text.split('\n').map(x => ({ at: clock, src, text: x }));
// (as SillyTavern prints it)
const print = (label, value, src = 'out') => lines(`${label} ${util.inspect(value, { depth: 5 })}`, src);
const body = (n = 3, more = {}) => ({ model: 'glm-5', messages: Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `Error: she failed\nand cannot go on ${i}` })), temperature: 0.8, max_tokens: 1200, stream: true, ...more });

test('a request with its whole chat is one entry, and says what matters', () => {
    const log = C.createLog(); clock += 5000;
    log.add([...lines('Loaded 12 characters'), ...print('Chat Completion request:', body(3)), ...lines('Streaming request in progress')]);
    assert.deepEqual(log.all().map(e => e.kind), ['', 'req', '']);
    const { text, facts } = C.title(log.all()[1], t, 'en');
    assert.equal(text, 'Request to the AI'); assert.deepEqual(facts, ['glm-5', '3 messages', 'temperature 0.8', 'at most 1,200 tokens']);
    clock += 12340; log.add(lines('Streaming request finished'));
    assert.ok(C.title(log.all()[1], t, 'en').facts.includes('took 12.3 s'));
});

test('a list is folded, its open bracket is not shown', () => {
    const log = C.createLog(); clock += 5000; log.add(lines("Extensions available [\n  'a',\n  'b'\n]"));
    assert.equal(log.all().length, 1); assert.equal(C.title(log.all()[0], t, 'en').text, 'Extensions available');
});

test('more messages than Node prints are counted too', () => {
    const log = C.createLog(); clock += 5000; log.add(print('Chat Completion request:', body(140)));
    assert.equal(C.title(log.all()[0], t, 'en').facts[1], '140 messages'); assert.equal(log.all().length, 1);
});

test('words of the chat are no errors', () => {
    const log = C.createLog(); clock += 5000; log.add([...print('Chat Completion request:', body(5)), ...print('Chat Completion response:', { choices: [{ message: { content: 'error failed' }, finish_reason: 'stop' }], usage: { prompt_tokens: 4200, completion_tokens: 310 } })]);
    assert.deepEqual(log.counts(), { all: 2, problems: 0, ai: 2, app: 0 });
    assert.deepEqual(C.title(log.all()[1], t, 'en'), { text: 'Reply of the AI', facts: ['4,200 tokens sent', '310 tokens received', 'ended with: stop'] });
});

test('a request for text completion (no name, only the brackets)', () => {
    const log = C.createLog(); clock += 5000; log.add(print('', { prompt: 'Once upon a time\nthere lived a fox. '.repeat(9), max_length: 300, temperature: 1 }).map((l, i) => (i ? l : { ...l, text: l.text.trim() })));
    assert.equal(log.all().length, 1); assert.equal(log.all()[0].kind, 'req');
});

test('two streams at the same time do not get mixed up', () => {
    const log = C.createLog(), req = print('Chat Completion request:', body(4)); clock += 5000;
    log.add([...req.slice(0, 5), { at: clock, src: 'err', text: 'Tokenizer not initialized: x' }, ...req.slice(5)].map(l => ({ ...l, at: clock })));
    assert.deepEqual(log.all().map(e => [e.kind, e.lines.length > 1]), [['req', true], ['', false]]);
});

test('a stack belongs to its error, later lines do not', () => {
    const log = C.createLog(); clock += 5000;
    log.add([...lines('TypeError: x is not a function\n    at a (F:\\st\\server.js:401:5)\n    at b', 'err')]); clock += 9000; log.add(lines('  Extensions are up to date', 'err'));
    assert.equal(log.all().length, 2); assert.equal(log.all()[0].lines.length, 3); assert.equal(log.all()[0].level, 'err'); assert.equal(C.meaning(log.all()[0], t), '');
});

test('the same line again is counted, not repeated', () => {
    const log = C.createLog(); clock += 5000; log.add(lines('Waiting\nWaiting\nWaiting\nDone'));
    assert.deepEqual(log.all().map(e => [e.lines[0], e.count]), [['Waiting', 3], ['Done', 1]]);
});

test('how serious a line is', () => {
    const level = (text, src = 'app') => { const log = C.createLog(); clock += 5000; return log.add([{ at: clock, src, text }]).added[0].level; };
    for (const [text, want, src] of [['ERROR: could not read it', 'err'], ['WARNING: an extension is out of date', 'warn'], ['npm warn deprecated x', 'warn'], ['found 0 vulnerabilities', ''], ['up to date, 0 errors', 'ok'], ['SillyTavern is listening on IPv4: 127.0.0.1:8000', 'ok', 'out'],
        ['EXTENSIONS and ENGLISH', '', 'out'], ['Some notice', 'warn', 'err'], ['connect ECONNREFUSED 127.0.0.1:5001', 'err', 'err'], ['Server exited with code 1.', '']]) assert.equal(level(text, src), want, text);
});

test('known errors say what they mean, others stay as they are', () => {
    const says = (text, src = 'err') => { const log = C.createLog(); clock += 5000; return C.meaning(log.add([{ at: clock, src, text }]).added[0], t); };
    for (const [text, want] of [['Chat completion request error:  Unauthorized {"error":{"message":"Incorrect API key provided"}}', /does not accept your API key/], ['Chat completion request error: Too Many Requests', /Wait a minute/], ['returned error: 402 Payment Required', /used up/],
        ['Error: listen EADDRINUSE: address already in use 127.0.0.1:8000', /already uses this port/], ['FetchError: request failed, reason: connect ECONNREFUSED 127.0.0.1:5001', /start it first/], ['getaddrinfo ENOTFOUND api.example.com', /address was not found/],
        ['Error: ENOSPC: no space left on device, write', /drive is full/], ["Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'x'", /files are missing/], ['OpenRouter returned error: 503 Service Unavailable', /problem right now/], ['This model\'s maximum context length is 8192 tokens, error', /longer than this model/], ['OpenAI API key is missing.', /No API key is saved/]]) assert.match(says(text), want, text);
    assert.equal(says('Error at F:\\st\\src\\x.js:429:12'), ''); assert.equal(says('it took 500 ms and failed'), ''); assert.equal(says('SillyTavern is listening', 'out'), '');
});

test('search: every word, in quotes as it stands, also inside a request', () => {
    const log = C.createLog(); clock += 5000; log.add([...print('Chat Completion request:', body(3)), ...lines('Loaded 12 characters')]);
    const found = q => log.all().filter(e => C.has(e, C.wordsOf(q))).length;
    assert.equal(found('GLM temperature'), 1); assert.equal(found('loaded'), 1); assert.equal(found('"12 characters"'), 1); assert.equal(found('"characters 12"'), 0); assert.equal(found(''), 2);
    assert.deepEqual(C.hits('aXaxa', ['ax', 'xa']), [[0, 2], [2, 4]]);
});

test('it does not grow without end, and is quick with a lot', () => {
    const log = C.createLog(), many = []; clock += 5000; for (let i = 0; i < 20000; i++) many.push({ at: clock, src: 'out', text: `line ${i}` });
    const from = performance.now(); for (let i = 0; i < many.length; i += 500) log.add(many.slice(i, i + 500)); const ms = performance.now() - from;
    assert.ok(log.all().length <= C.MAX_LINES && log.all().length > C.MAX_LINES / 2); assert.equal(log.all().at(-1).lines[0], 'line 19999'); assert.ok(ms < 700, `${ms} ms`);
});

test('an AI app\'s lines are texts with their time', () => {
    const log = C.createLog(); log.add(['[12:03:04] Ready on http://127.0.0.1:5001/', '[stderr] odd']);
    assert.equal(C.timeOf(log.all()[0]), '12:03:04'); assert.equal(log.all()[0].lines[0], 'Ready on http://127.0.0.1:5001/'); assert.equal(C.asText(log.all()[0]), '[12:03:04] Ready on http://127.0.0.1:5001/'); assert.equal(log.all()[1].lines[0], '[stderr] odd');
});

test('the arrows go from request to request', () => {
    const l = [{ id: 3, top: -900 }, { id: 7, top: -200 }, { id: 9, top: 240 }, { id: 12, top: 700 }], go = (by, o = {}, list = l) => C.nextStop(list, by, { height: 400, ...o })?.id ?? null;
    assert.equal(go(-1), 7, 'inside a request: its own beginning first'); assert.equal(go(1), 9);
    assert.equal(go(-1, { end: true }), 12, 'at the end: the newest one, also when it can be seen'); assert.equal(go(1, { end: true }), null);
    const at = [{ id: 3, top: -700 }, { id: 7, top: 0 }, { id: 9, top: 440 }]; assert.equal(go(-1, { stop: 7 }, at), 3); assert.equal(go(1, { stop: 7 }, at), 9);
    // The last few can't be brought to the top: the one it led to counts, not where the view stands.
    const low = [{ id: 3, top: -700 }, { id: 7, top: 100 }, { id: 9, top: 130 }, { id: 12, top: 160 }]; assert.equal(go(-1, { stop: 12, end: true }, low), 9); assert.equal(go(-1, { stop: 9, end: true }, low), 7); assert.equal(go(1, { stop: 9, end: true }, low), 12); assert.equal(go(1, { stop: 12, end: true }, low), null);
    assert.equal(go(-1, { stop: 3 }), 7, 'scrolled away from it: where the view stands counts'); assert.equal(go(-1, {}, []), null); assert.equal(go(-1, { stop: 3 }, [{ id: 3, top: 0 }]), null);
});

test('the refusal this app asks for on purpose is no warning', () => {
    const log = C.createLog(); clock += 5000; assert.equal(log.add(lines('Request rejected: POST /api/desktop-is-this-read-only: Invalid CSRF token. Please refresh the page and try again.', 'err')).added[0].level, ''); assert.notEqual(log.add(lines('Request rejected: POST /api/chats/save: Invalid CSRF token.', 'err')).added[0].level, '');
});

test('colours: only real ones, a set is recognised', () => {
    assert.deepEqual(C.cleanColours({ err: '#FF0000', warn: 'red', nothing: '#000000', ok: 'url(x)' }), { err: '#ff0000' });
    assert.equal(C.setOf({}), 'theme'); assert.equal(C.setOf(C.SETS.soft), 'soft'); assert.equal(C.setOf({ ...C.SETS.soft, err: '#010203' }), 'own');
    assert.equal(C.cssOf({ err: '#010203' })['--log-err'], '#010203'); assert.equal(C.cssOf(null)['--log-err'], 'var(--bad)');
});

test('the new files are shipped', () => {
    const files = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).build.files;
    for (const f of ['stconsole.js', 'console.html', 'console-preload.cjs', 'consolelog.js', 'consoleview.js', 'consoleview.css']) assert.ok(files.includes(f) && fs.existsSync(path.join(APP, f)), f);
});
