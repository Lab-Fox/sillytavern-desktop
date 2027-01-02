// The co-pilot's context budget (addons/copilot/budget.cjs): reply room and
// fitting a request into the profile's context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const b = require('../../addons/copilot/budget.cjs');

// 1 token per 4 characters, like a rough tokenizer.
const count = async texts => texts.map(t => Math.ceil(String(t).length / 4));
const reply = (say, extra = '') => ({ role: 'assistant', content: JSON.stringify({ say, proposals: extra ? [{ op: 'edit_card', target: 'x', why: extra, outcome: 'applied' }] : undefined }) });

test('reply room by context size', () => {
    assert.equal(b.replyRoom(8192), 2048);
    assert.equal(b.replyRoom(32768), 4096);
    assert.equal(b.replyRoom(2000), 1024);
    assert.equal(b.replyRoom(0), 4096);
    assert.equal(b.retryRoom(8192, 2048), 2730);
    assert.equal(b.retryRoom(0, 4096), 8192);
    // A big context reads more at once, and keeps what it read.
    assert.deepEqual([64000, 200000, 1048576].map(b.readBudget), [102400, 320000, 1200000]);
    assert.deepEqual([0, 64000, 200000, 1048576].map(b.resultMax), [20000, 20000, 50000, 120000]);
    assert.deepEqual([0, 16000, 64000, 1048576].map(b.keepResults), [0, 0, 32000, Infinity]);
    // The preset's own limit counts when it is longer, up to a quarter of the context (a third for the retry).
    assert.equal(b.replyRoom(1048576, 90000), 90000);
    assert.equal(b.replyRoom(1048576, 300), 4096);
    assert.equal(b.replyRoom(32768, 90000), 8192);
    assert.equal(b.replyRoom(0, 90000), 8192);
    assert.equal(b.retryRoom(1048576, 90000, 90000), 90000);
    assert.equal(b.retryRoom(1048576, 4096, 300), 16000);
    assert.equal(b.retryRoom(32768, 8192, 90000), 10922);
    assert.equal(b.buildRoom(1048576, 90000), 90000);
    assert.equal(b.buildRoom(65536, 300), 16000);
    // What helps: the preset's limit, unless the context held it back.
    assert.match(b.moreRoom(1048576, 16000, 16000), /Max Response Length/);
    assert.match(b.moreRoom(32768, 10922, 10922), /context size/);
    assert.match(b.moreRoom(1048576, 90000, 20000), /context size/);
    assert.equal(b.readBudget(8192), 16384);
    assert.equal(b.readBudget(0), 80000);
});

test('fits untouched when small', async () => {
    const older = [{ role: 'user', content: 'hi' }, reply('hello')];
    const running = [{ role: 'user', content: 'fix it' }];
    const r = await b.fit({ system: 'S', older, running, tail: 'T', maxContext: 4096, room: 1024, count });
    assert.equal(r.ok, true);
    assert.deepEqual(r.history, [...older, ...running]);
});

test('shortens old replies first, then drops the oldest turns with a note', async () => {
    const long = 'x'.repeat(2000); // 500 tokens
    const older = [
        { role: 'user', content: 'one' }, reply('first', long),
        { role: 'user', content: 'two' }, reply('second', long),
        { role: 'user', content: 'three' }, reply('third', long),
    ];
    const running = [{ role: 'user', content: 'now' }];
    // shortening alone is enough: replies keep only "say"
    let r = await b.fit({ system: 'S', older, running, tail: 'T', maxContext: 1200, room: 400, count });
    assert.equal(r.ok, true);
    assert.equal(r.history.length, older.length + 1);
    assert.ok(!r.history.some(m => m.content.includes(long)), 'long replies shortened');
    assert.equal(JSON.parse(r.history[1].content).say, 'first');
    // longer user messages and a bigger system part: the oldest turn goes, with a note first
    const wordy = older.map(m => (m.role === 'user' ? { ...m, content: m.content.padEnd(200, '.') } : m));
    r = await b.fit({ system: 'S'.repeat(2416), older: wordy, running, tail: 'T', maxContext: 1200, room: 400, count });
    assert.equal(r.ok, true);
    assert.match(r.history[0].content, /2 earlier messages not shown/);
    assert.ok(r.history[1].content.startsWith('two'), 'the second turn is kept');
    assert.equal(r.history.at(-1).content, 'now');
});

test('never cuts the system part, the tail or the running turn', async () => {
    const running = [{ role: 'user', content: 'now' }, { role: 'assistant', content: '{"say":"looking"}' }, { role: 'user', content: 'R'.repeat(800) }];
    const r = await b.fit({ system: 'S'.repeat(400), older: [{ role: 'user', content: 'old' }], running, tail: 'T'.repeat(400), maxContext: 1000, room: 300, count });
    assert.equal(r.ok, true);
    assert.deepEqual(r.history.slice(-3), running);
});

test('reports over when even the running turn does not fit', async () => {
    const r = await b.fit({ system: 'S'.repeat(4000), older: [], running: [{ role: 'user', content: 'now' }], tail: '', maxContext: 1000, room: 300, count });
    assert.equal(r.ok, false);
    assert.ok(r.over > 0);
});

test('unknown context size sends as it is', async () => {
    const r = await b.fit({ system: 'S'.repeat(40000), older: [], running: [{ role: 'user', content: 'x' }], tail: '', maxContext: 0, room: 4096, count });
    assert.equal(r.ok, true);
});

test('review #13: a request that only just fits leaves a margin (message overhead, other tokenizers)', async () => {
    const older = [{ role: 'user', content: 'o'.repeat(400) }];
    const running = [{ role: 'user', content: 'u'.repeat(400) }];
    // 800 + 100 + 100 = exactly 1000 without a margin
    const r = await b.fit({ system: 'S'.repeat(3200), older, running, tail: '', maxContext: 1000, room: 0, count });
    assert.equal(r.ok, true);
    assert.ok(!r.history.some(m => m.content === older[0].content), 'the older message should have gone');
});

test('review #8: the too-big message names the biggest items to untick', () => {
    const m = b.tooBigMessage(1200, [{ label: 'Persona in use', tokens: 40 }, { label: 'Desktop big card', tokens: 14000 }, { label: 'Last 20 messages of the open chat', tokens: 420 }]);
    assert.match(m, /about 1,200 tokens over/);
    assert.match(m, /"Desktop big card" \(about 14,000 tokens\)/);
    assert.ok(m.indexOf('Desktop big card') < m.indexOf('Last 20 messages'));
    assert.match(b.tooBigMessage(50, []), /too big/);
});

// ---- Batch 2 (co-pilot 2) ----
test('a context too small even without ticked items says so, not "untick"', () => {
    const m = b.tooBigMessage(900, [{ label: 'Persona', tokens: 50 }], 4095);
    assert.match(m, /4,095/);
    assert.match(m, /context size/i);
    assert.doesNotMatch(m, /Untick/);
    assert.match(b.tooBigMessage(900, [{ label: 'Card', tokens: 2000 }], 8192), /Untick/);
});

// ---- Batch 6 (co-pilot 2) ----
test('a session record stays in front, whatever else has to go', async () => {
    const record = { role: 'user', content: 'RECORD' }, running = [{ role: 'user', content: 'now' }];
    const older = [{ role: 'user', content: 'a'.repeat(2000) }, { role: 'assistant', content: 'b'.repeat(2000) }];
    const r = await b.fit({ system: 'S', pinned: [record], older, running, tail: '', maxContext: 900, room: 300, count });
    assert.equal(r.ok, true);
    assert.equal(r.history[0], record);
    assert.ok(!r.history.some(m => m.content.startsWith('aaa')));
    assert.ok(r.older >= 1000, 'says how big the older part was');
});
