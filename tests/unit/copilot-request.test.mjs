// The co-pilot's request builder (addons/copilot/request.cjs): four zones,
// stable to live; the tail goes on the last user message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const r = require('../../addons/copilot/request.cjs');

const turn1 = [{ role: 'user', content: 'Hello' }];
const turn2 = [...turn1, { role: 'assistant', content: '{"say":"Hi"}' }, { role: 'user', content: 'Fix the card' }];

test('the system message is base, then the session part after a separator', () => {
    const m = r.build({ base: 'BASE', session: 'SESSION', history: turn1, tail: '' });
    assert.equal(m[0].role, 'system');
    assert.equal(m[0].content, `BASE${r.SEPARATOR}SESSION`);
    assert.ok(m[0].content.startsWith('BASE'));
    assert.equal(r.build({ base: 'BASE', history: turn1, tail: '' })[0].content, 'BASE');
});

test('the tail goes on the last user message', () => {
    const m = r.build({ base: 'B', history: turn2, tail: '<data>x</data>' });
    assert.equal(m.length, 4);
    assert.equal(m.at(-1).role, 'user');
    assert.equal(m.at(-1).content, 'Fix the card\n\n<data>x</data>');
    assert.equal(m[1].content, 'Hello', 'earlier user messages untouched');
});

test('the tail goes on the last user-role message even when a lookup result is last', () => {
    const h = [...turn2, { role: 'assistant', content: '{"say":"Looking"}' }, { role: 'user', content: '<lookup_results>r</lookup_results>' }];
    const m = r.build({ base: 'B', history: h, tail: 'TAIL' });
    assert.ok(m.at(-1).content.endsWith('TAIL'));
    assert.ok(m.at(-1).content.startsWith('<lookup_results>'));
});

test('two messages of the same role in a row are merged', () => {
    const h = [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'assistant', content: 'c' }, { role: 'assistant', content: 'd' }, { role: 'user', content: 'e' }];
    const m = r.build({ base: 'B', history: h, tail: '' });
    assert.deepEqual(m.slice(1).map(x => x.role), ['user', 'assistant', 'user']);
    assert.equal(m[1].content, 'a\n\nb');
    assert.equal(m[2].content, 'c\n\nd');
});

test('the prefix up to the previous user message is the same across two turns', () => {
    const a = r.build({ base: 'B', session: 'S', history: turn2, tail: 'TAIL ONE' });
    const h3 = [...turn2, { role: 'assistant', content: '{"say":"Done"}' }, { role: 'user', content: 'Thanks' }];
    const b = r.build({ base: 'B', session: 'S', history: h3, tail: 'TAIL TWO' });
    // everything before the turn-2 user message is identical, and the tail of turn 2 isn't replayed
    assert.deepEqual(b.slice(0, 3), a.slice(0, 3));
    assert.equal(b[3].content, 'Fix the card');
});
