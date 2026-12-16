// The co-pilot's table of lorebook entry and card fields (addons/copilot/fields.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const F = require('../../addons/copilot/fields.cjs');

test('values are checked by kind, with a reason a model can use', () => {
    const bad = (field, v) => F.problem(F.ENTRY[field], v);
    for (const [f, v] of [['depth', 0], ['depth', 4], ['role', 'user'], ['selectiveLogic', 'and_any'], ['probability', 100], ['scanDepth', null], ['scanDepth', 10], ['caseSensitive', null], ['caseSensitive', true], ['sticky', null], ['sticky', 3], ['outletName', 'notes'], ['group', ''], ['groupWeight', 100], ['excludeRecursion', true]]) assert.equal(bad(f, v), null, `${f} ${v}`);
    assert.match(bad('depth', -1), /whole number/);
    assert.match(bad('depth', null), /whole number/);
    assert.match(bad('role', 'bot'), /system, user, assistant/);
    assert.match(bad('selectiveLogic', 'maybe'), /and_any, not_all, not_any, and_all/);
    assert.match(bad('probability', 101), /0 to 100/);
    assert.match(bad('scanDepth', 5000), /1000/);
    assert.match(bad('caseSensitive', 'yes'), /true, false or null/);
    assert.match(bad('groupWeight', 0), /1/);
});

test('what models write is put right: numbers for words, other spellings, text for numbers', () => {
    const c = (field, v) => F.coerce(F.ENTRY[field], v);
    assert.equal(c('role', 1), 'user');
    assert.equal(c('role', 'Assistant'), 'assistant');
    assert.equal(c('selectiveLogic', 'AND ANY'), 'and_any');
    assert.equal(c('selectiveLogic', 'NOT-ALL'), 'not_all');
    assert.equal(c('selectiveLogic', 3), 'and_all');
    assert.equal(c('probability', '50%'), 50);
    assert.equal(c('depth', '2'), 2);
    assert.equal(c('caseSensitive', 'false'), false);
    assert.equal(c('scanDepth', 'null'), null);
    assert.equal(c('role', 'bot'), 'bot', 'a wrong one stays, to be refused');
});

test('to SillyTavern and back', () => {
    assert.deepEqual(F.toRaw('role', 'assistant'), { role: 2 });
    assert.deepEqual(F.toRaw('selectiveLogic', 'and_all'), { selectiveLogic: 3 });
    assert.deepEqual(F.toRaw('probability', 40), { probability: 40, useProbability: true }, 'a probability counts only while it is turned on');
    assert.deepEqual(F.toRaw('secondaryKeys', ['a']), { keysecondary: ['a'], selective: true }, 'secondary keys count only while selective is on');
    assert.deepEqual(F.toRaw('secondaryKeys', []), { keysecondary: [] });
    assert.deepEqual(F.toRaw('keys', ['a']), { key: ['a'] });
    assert.equal(F.fromRaw('role', { role: 1 }), 'user');
    assert.equal(F.fromRaw('role', {}), 'system', 'an older entry without one');
    assert.equal(F.fromRaw('depth', {}), 4);
    assert.equal(F.fromRaw('probability', { probability: 30, useProbability: false }), 100, 'turned off: it always fires');
    assert.equal(F.fromRaw('scanDepth', {}), null);
    assert.deepEqual(F.fromRaw('keys', {}), []);
});

test('only what differs from a new entry is worth showing', () => {
    assert.deepEqual(F.special({ content: 'x', position: 0, role: 0, depth: 4, probability: 100, useProbability: true }), {});
    assert.deepEqual(F.special({ position: 4, role: 1, depth: 2 }), { depth: 2, role: 'user' });
    assert.deepEqual(F.special({ position: 4 }), { depth: 4, role: 'system' }, 'in the chat: where exactly always matters');
    assert.deepEqual(F.special({ position: 0, depth: 2 }), {}, 'a depth that isn\'t used');
    assert.deepEqual(F.special({ position: 7, outletName: 'notes' }), { outletName: 'notes' });
    assert.deepEqual(F.special({ probability: 50, useProbability: true, sticky: 3, matchWholeWords: false, group: 'weather', groupWeight: 100, excludeRecursion: true }), { probability: 50, matchWholeWords: false, group: 'weather', sticky: 3, excludeRecursion: true });
    assert.deepEqual(F.special({ keysecondary: ['a'], selective: true, selectiveLogic: 2 }), { selectiveLogic: 'not_any' });
});
