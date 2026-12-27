// The log file without the user's texts (logtext.js), and when a server that ended starts again (serverrescue.js), Batch 42.
import test from 'node:test';
import assert from 'node:assert/strict';
import util from 'node:util';
import { withoutText, createLogFilter } from '../../logtext.js';
import { createRescue } from '../../serverrescue.js';

const SECRET = ['Zebra', 'quagga', 'okapi'];
const lines = value => util.inspect(value, { depth: 5, maxStringLength: null, maxArrayLength: null }).split('\n').map(l => l.trim());
const clean = value => lines(value).map(withoutText).join('\n');

test('a request leaves no word of the chat in the log, but its settings', () => {
    const body = {
        model: 'glm-5', temperature: 0.8, stream: true, stop: ['Zebra:', 'quagga'], user_name: 'Zebra', char_name: 'okapi',
        messages: [
            { role: 'system', content: 'You are Zebra.\nShe said: "it\'s `here`"\nquagga '.repeat(5) },
            { role: 'user', content: 'Zebra' }, { role: 'assistant', content: 'quagga', name: 'okapi' },
            { role: 'user', content: [{ type: 'text', text: 'okapi okapi' }, { type: 'image_url', image_url: { url: `data:image/png;base64,${'Zebra'.repeat(60)}` } }] },
        ],
        prompt: `one\ntwo Zebra\n${'x'.repeat(300)} quagga`,
    };
    const out = clean(body) + clean({ choices: [{ message: { role: 'assistant', content: 'Zebra', reasoning_content: 'quagga' } }] }) + withoutText(JSON.stringify({ role: 'user', content: 'Zebra "okapi"' }));
    for (const w of SECRET) assert.ok(!out.includes(w), w);
    for (const w of ['glm-5', '0.8', 'system', 'user', 'stream: true', '‹5 characters›']) assert.ok(out.includes(w), w);
});

test('everything else stays as it is', () => {
    for (const l of [
        'SillyTavern is listening on IPv4: 127.0.0.1:8000', 'Streaming request finished', "Error: ENOENT: no such file or directory, open 'F:\\a\\b.json'",
        "code: 'ERR_BAD', path: 'F:\\SillyTavern\\data'", `message: '${'This model takes less than that. '.repeat(8)}'`, "Can't find the file", 'at Object.<anonymous> (F:\\a\\server.js:1:2)',
        "model: 'x/y-z'", "api_server: 'http://127.0.0.1:5001'", 'Server exited with code 1.',
    ]) assert.equal(withoutText(l), l);
});

test('a text printed as it is, over several lines', () => {
    let t = 1000; const f = createLogFilter(() => t);
    assert.equal(f('Classify input: Zebra runs'), 'Classify input: ‹10 characters›');
    assert.equal(f('quagga, too'), '‹11 characters›');
    for (const l of ['She walks to the pier.', 'Mira: I love you', 'quagga again']) assert.equal(f(l), `‹${l.length} characters›`);
    assert.equal(f('[stderr] Translation error: DeepL returned 456'), '[stderr] Translation error: DeepL returned 456');
    t += 100;
    assert.equal(f('Streaming request finished'), 'Streaming request finished');
});

test('every plain text SillyTavern prints', () => {
    for (const l of ['Input text: Zebra kissed', 'Translated text: Zebra', 'NovelAI Output Zebra walked on, "slowly"', 'Tokenizer failed to encode: Zebra', 'Pollinations request URL: https://x.y/Zebra', 'Image caption: Zebra', 'Transcribed audio: Zebra']) assert.doesNotMatch(withoutText(l), /Zebra/, l);
    assert.equal(withoutText('Translation error: fetch failed'), 'Translation error: fetch failed');
});

test('long lines don\'t hold the app up', () => {
    const many = n => `Chat completion request error: Unprocessable ${JSON.stringify({ input: Array.from({ length: n }, (_, i) => ({ role: 'user', content: `Zebra ${i} `.repeat(5) })) })}`;
    for (const l of [many(1200), many(60000), `x ${'\'a\','.repeat(30000)} y`, `${',['.repeat(49000)}y`, `content: '${'Zebra '.repeat(900000)}'`]) {
        const t = performance.now(), out = withoutText(l); assert.ok(performance.now() - t < 400, `${l.length}: ${performance.now() - t} ms`); assert.doesNotMatch(out, /Zebra/);
    }
});

test('a server that ended by itself: twice in ten minutes, not when it never got going', () => {
    let t = 1e6; const r = createRescue({ now: () => t });
    assert.equal(r.next({ up: false }), 'no');
    assert.equal(r.next({ up: true }), 'restart');
    assert.equal(r.next({ up: false }), 'restart');
    assert.equal(r.next({ up: true }), 'give-up');
    assert.equal(r.next({ up: true }), 'restart'); // (started by the user again)
    t += 11 * 60000;
    assert.equal(r.next({ up: true }), 'restart'); assert.equal(r.next({ up: true }), 'restart'); assert.equal(r.next({ up: true }), 'give-up');
});
