// The list of a lorebook (shared/lore.js, Batch 32).
import test from 'node:test';
import assert from 'node:assert/strict';
import { find, hits, kindOf, moved, nameOf, passes, sizeOf, underOf, usedWords, why } from '../../shared/lore.js';

const E = (more = {}) => ({ uid: 1, key: ['ferry', 'captain'], keysecondary: [], comment: 'The ferry', content: 'It leaves at dawn.', selective: true, selectiveLogic: 0, useProbability: true, probability: 100, ...more });
test('a row says what it is, also without a title', () => {
    assert.deepEqual(nameOf(E()), { text: 'The ferry', own: true }); assert.deepEqual(nameOf(E({ comment: ' \n' })), { text: 'ferry, captain', own: false }); assert.equal(nameOf(E({ comment: '', key: [] })).text, 'It leaves at dawn.'); assert.equal(nameOf({}).text, 'Empty entry'); assert.equal(nameOf(E({ comment: 'Two\nlines' })).text, 'Two lines');
    assert.equal(underOf(E()), 'ferry, captain'); assert.equal(underOf(E({ constant: true })), 'Always there'); assert.match(underOf(E({ comment: '' })), /No title, so/); assert.equal(underOf(E({ key: [] })), 'No keywords'); assert.equal(underOf(E({ key: [], vectorized: true })), 'By meaning');
    assert.deepEqual([E({ constant: true, vectorized: true }), E({ vectorized: true }), E()].map(kindOf), ['always', 'meaning', 'keys']); assert.equal(sizeOf(E({ content: 'x'.repeat(335) })), 100); assert.equal(sizeOf({}), 0);
});
test('finding: every word, and the place when it is only in the text', () => {
    const a = E(), b = E({ uid: 2, comment: 'Market', key: ['fish'], content: `${'word '.repeat(30)}the FERRY sells fish ${'more '.repeat(30)}` }), r = find([a, b], 'ferry');
    assert.equal(r.get(a), ''); assert.match(r.get(b), /^….*the FERRY sells fish.*…$/); assert.ok(r.get(b).length < 110); assert.deepEqual([...find([a, b], 'fish market').keys()], [b]); assert.equal(find([a, b], '  ').size, 2); assert.equal(find([a, b], 'nothing').size, 0);
    assert.ok(passes(a, '', null)); assert.ok(!passes(E({ disable: true }), 'on')); assert.ok(passes(a, 'used', new Set([1]))); assert.ok(!passes(a, 'used', null)); assert.ok(passes(E({ comment: ' ' }), 'untitled'));
});
test('its own order', () => {
    assert.deepEqual(moved([1, 2, 3, 4], 4, 2), [1, 4, 2, 3]); assert.deepEqual(moved([1, 2, 3], 1, null), [2, 3, 1]); assert.deepEqual(moved([1, 2, 3], 1, 3), [2, 1, 3]); for (const [u, t] of [[1, 1], [9, 1], [1, 9]]) assert.deepEqual(moved([1, 2, 3], u, t), [1, 2, 3]);
});
test('keywords as SillyTavern reads them', () => {
    assert.ok(hits('The Ferry!', 'ferry')); assert.ok(!hits('The Ferry', 'ferry', { caseSensitive: true })); assert.ok(hits('ferryman', 'ferry')); assert.ok(!hits('ferryman', 'ferry', {}, { wholeWords: true })); assert.ok(hits('ferryman', 'ferry', { matchWholeWords: false }, { wholeWords: true }));
    assert.ok(hits('an old ferryman', 'old ferry', { matchWholeWords: true })); assert.ok(hits('Ferry 12', '/ferry \\d+/i')); assert.ok(!hits('Ferry', '/ferry/')); assert.ok(hits('a+b', 'a+b', { matchWholeWords: true })); assert.ok(!hits('x', '')); assert.ok(!hits('x', null));
});
test('why it comes, or not', () => {
    const w = (e, o) => why(E(e), { came: false, text: 'the ferry is late', ...o });
    assert.equal(w({}, { came: true }), '“ferry” is in it'); assert.equal(w({ probability: 30 }, { came: true }), '“ferry” is in it, 30 of 100 times'); assert.equal(w({ constant: true }, { came: true }), 'Always there'); assert.match(w({ key: ['x'] }, { came: true }), /Another entry/);
    assert.equal(w({ disable: true }), 'Switched off'); assert.match(w({ triggers: ['swipe'] }), /normal replies/); assert.match(w({}, { pass: false }), /this character/); assert.match(w({ delay: 5 }), /5 messages/); assert.equal(w({ key: ['x'] }), 'None of its keywords'); assert.match(w({ key: [] }), /no keywords/); assert.match(w({ key: ['x'], vectorized: true }), /By meaning/); assert.match(w({ delayUntilRecursion: 1 }), /Only when another/);
    const o = ['late', 'storm'];
    assert.equal(w({ keysecondary: ['storm', 'rain'] }), 'Also needs one of: storm, rain'); assert.equal(w({ keysecondary: o, selectiveLogic: 3 }), 'Also needs: storm'); assert.equal(w({ keysecondary: o, selectiveLogic: 2 }), 'Not together with: late'); assert.match(w({ keysecondary: ['late'], selectiveLogic: 1 }), /Not when all/);
    assert.match(w({ group: 'g' }), /group/); assert.match(w({}), /No room/); assert.equal(w({ key: ['{{user}}'] }, { came: true, text: 'Kit waits', fill: s => s.replace('{{user}}', 'Kit') }), '“{{user}}” is in it');
});
test('where it is used', () => {
    assert.equal(usedWords({}), 'Not in use'); assert.equal(usedWords({ all: true, person: true, chat: true, you: true }, { person: 'Mara' }), 'Used everywhere, with Mara, in this chat, with you');
});
