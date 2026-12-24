// Unsent text per chat (shared/drafts.js, Batch 27).
import test from 'node:test';
import assert from 'node:assert/strict';
import { put, read, clean, move, moveOwner, arrive, merge, fileName, MAX } from '../../shared/drafts.js';

const NOW = 1_800_000_000_000, DAY = 864e5;
test('a text is kept for its chat, an empty one goes', () => {
    let d = put({}, 'char:a.png|one', 'Hello', NOW); d = put(d, 'char:a.png|two', 'Other', NOW + 1);
    assert.equal(read(d, 'char:a.png|one'), 'Hello'); assert.equal(read(d, 'char:b.png|one'), ''); assert.equal(read(put(d, 'char:a.png|one', '  \n', NOW), 'char:a.png|one'), ''); assert.equal(read(put(d, '', 'x', NOW), ''), ''); assert.equal(read(d, '__proto__'), '');
});
test('old ones and too many go, damaged ones never come in', () => {
    let d = {}; for (let i = 0; i < MAX + 20; i++) d = put(d, `char:a|${i}`, 't' + i, NOW + i);
    assert.equal(Object.keys(d).length, MAX); assert.equal(read(d, 'char:a|0'), ''); assert.equal(read(d, `char:a|${MAX + 19}`), 't' + (MAX + 19));
    assert.deepEqual(clean({ a: { t: 'x', at: NOW - 100 * DAY }, b: { t: 'y', at: NOW }, c: 5, d: { t: 7, at: NOW } }, NOW), { b: { t: 'y', at: NOW } }); for (const bad of [null, 'x', [1], 5]) assert.deepEqual(clean(bad, NOW), {});
    assert.ok(read(put({}, 'k', 'x'.repeat(500000), NOW), 'k').length <= 100000);
});
test('it moves with a chat or a character that gets a new name', () => {
    const d = put(put(put({}, 'char:a.png|one', '1', NOW), 'char:a.png|two', '2', NOW), 'char:ab.png|one', '3', NOW);
    assert.equal(read(move(d, 'char:a.png|one', 'char:a.png|uno'), 'char:a.png|uno'), '1'); assert.equal(read(move(d, 'char:a.png|one', 'char:a.png|uno'), 'char:a.png|one'), '');
    const e = moveOwner(d, 'char:a.png', 'char:z.png'); assert.deepEqual([read(e, 'char:z.png|one'), read(e, 'char:z.png|two'), read(e, 'char:ab.png|one'), read(e, 'char:a.png|one')], ['1', '2', '3', '']);
});
// arrive: what stands in the box when a chat is open. from: the chat before ('' none), box: what stands there
test('coming into a chat: its own text, or what was typed with no chat open', () => {
    const d = put({}, 'A', 'for A', NOW), at = o => { const r = arrive(d, o); return [r.text, r.travels]; };
    assert.deepEqual(at({ from: 'A', to: 'B', box: 'for A' }), ['', false]); assert.deepEqual(at({ from: 'B', to: 'A', box: '' }), ['for A', false]); assert.deepEqual(at({ from: 'A', to: '', box: 'for A' }), ['', false]);
    assert.deepEqual(at({ from: '', to: 'B', box: 'typed on the start page' }), ['typed on the start page', true]); assert.deepEqual(at({ from: '', to: 'A', box: 'new' }), ['for A\nnew', false], 'both stay'); assert.deepEqual(at({ from: '', to: 'A', box: 'for A and more' }), ['for A and more', true]);
    assert.deepEqual(at({ from: '', to: 'B', box: 'for A' }), ['', false], 'SillyTavern put it there after a restart: it belongs to A'); assert.deepEqual(at({ from: '', to: 'A', box: 'for A' }), ['for A', false]);
    assert.deepEqual(at({ from: '', to: 'A', box: 'typed while SillyTavern+ was off', first: true }), ['typed while SillyTavern+ was off', false], 'the newer one');
});
test('two tabs: each writes only what it changed', () => {
    const disk = put(put({}, 'A', 'other tab', NOW), 'B', 'sent here since', NOW), mine = put(put({}, 'B', '', NOW), 'C', 'mine', NOW);
    const m = merge(disk, mine, new Set(['B', 'C']), NOW); assert.deepEqual([read(m, 'A'), read(m, 'B'), read(m, 'C')], ['other tab', '', 'mine']); assert.deepEqual(merge(null, mine, new Set(['C']), NOW), mine);
});
test('a chat name as SillyTavern\'s server writes it', () => { assert.deepEqual(['Storm: night?', 'a/b', 'end. ', 'x.jsonl', 'Ünd 猫'].map(fileName), ['Storm night', 'ab', 'end', 'x', 'Ünd 猫']); });
