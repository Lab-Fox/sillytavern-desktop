// The list of a lorebook (shared/lore.js, Batch 32).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chanceOf, common, extras, find, hits, kindOf, moved, nameOf, passes, placed, placeOf, PLACES, readClip, sizeOf, titlesFor, toClip, underOf, usedWords, why } from '../../shared/lore.js';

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
// ---- Batch 33: the entry beside the list, several at once ----
test('several moved together', () => {
    assert.deepEqual(moved([1, 2, 3, 4, 5], [4, 2], 1), [2, 4, 1, 3, 5]); assert.deepEqual(moved([1, 2, 3, 4], [1, 2], null), [3, 4, 1, 2]); assert.deepEqual(moved([1, 2, 3, 4], [2, 3], 3), [1, 2, 3, 4]); assert.deepEqual(moved([1, 2, 3, 4], [1, 3], 3), [2, 1, 3, 4]); assert.deepEqual(moved([1, 2, 3], [2, 3], 3), [1, 2, 3]); assert.deepEqual(moved([1, 2], [9], null), [1, 2]);
});
test('the place: there and back', () => {
    for (const [id] of PLACES) assert.equal(placeOf(placed(id)), id); assert.deepEqual(placed('4:2'), { position: 4, role: 2 }); assert.deepEqual(placed('1'), { position: 1, role: null }); assert.equal(placeOf({}), '0'); assert.equal(placeOf({ position: 4, role: null }), '4:0');
    assert.equal(chanceOf({ probability: 30 }), 30); assert.equal(chanceOf({ probability: null }), 100); assert.equal(chanceOf({ probability: 30, useProbability: false }), 100); assert.equal(chanceOf({ probability: 0 }), 0);
});
test('what else is set, in words', () => {
    assert.deepEqual(extras(E()), []); assert.deepEqual(extras({}), []); assert.deepEqual(extras(E({ keysecondary: ['rain'], selectiveLogic: 3, sticky: 3, group: 'weather' })), ['needs all of rain', 'stays for 3 messages', 'group “weather”']); assert.deepEqual(extras(E({ keysecondary: ['rain'], selective: false })), []);
    assert.deepEqual(extras(E({ delayUntilRecursion: 1, excludeRecursion: true })), ['only when another entry brings it along']); assert.deepEqual(extras(E({ position: 7 })), ['its outlet has no name yet']); assert.equal(extras(E({ characterFilter: [{ type: 'tag' }], triggers: ['swipe'], scanDepth: 0, matchScenario: true, ignoreBudget: true, caseSensitive: false, automationId: 'x', cooldown: 2, delay: 1, preventRecursion: true })).length, 10); assert.deepEqual(extras(E({ characterFilter: [], triggers: [], scanDepth: null, caseSensitive: null, sticky: 0 })), []);
    assert.equal(common([{ a: 1 }, { a: 1 }], e => e.a), 1); assert.equal(common([{ a: 1 }, { a: 2 }], e => e.a), undefined); assert.equal(common([], e => e.a), undefined);
});
test('titles for those without', () => {
    const u = (uid, key, content = '', comment = '') => ({ uid, key, content, comment }), t = (...l) => titlesFor(l).map(x => x.title);
    assert.deepEqual(t(u(1, ['ferry', 'captain'])), ['Ferry']); assert.deepEqual(t(u(1, ['/ferr(y|ies)/i', '{{char}}', 'old mill'])), ['Old mill']); assert.deepEqual(t(u(1, ['ferry'], '', 'It has one'), u(2, [], '')), []);
    assert.deepEqual(t(u(1, ['x'], '', 'ferry'), u(2, ['ferry', 'captain']), u(3, ['Ferry', 'captain']), u(4, ['ferry'])), ['Ferry, captain', 'Ferry, captain 2', 'Ferry 2']);
    assert.deepEqual(t(u(1, [], '\n## The Harbour: where all ships land')), ['The Harbour']); assert.deepEqual(t(u(1, [], '[Mara is a very old captain of the ferry who knows every single stone of the river]')), ['Mara is a very old captain of the ferry who']); assert.deepEqual(t(u(1, [], '***')), []); assert.deepEqual(t(u(1, [], 'élan vital')), ['Élan vital']);
    const a = u(1, ['a']), b = u(2, ['b']); assert.deepEqual(titlesFor([a, b], [b]), [{ uid: 2, title: 'B' }]);
});
test('the clipboard: only from this SillyTavern', () => {
    const c = toClip([E(), E({ uid: 2, comment: '', content: 'Second.' })], 'mark'); assert.equal(c.n, 2); assert.equal(c.text, 'The ferry\nferry, captain\nIt leaves at dawn.\n\n\nferry, captain\nSecond.'); assert.deepEqual(readClip(c.data, 'mark'), [E(), E({ uid: 2, comment: '', content: 'Second.' })]);
    for (const [d, m] of [[c.data, 'other'], [c.data, ''], ['', 'mark'], ['{}', 'mark'], ['null', 'mark'], [JSON.stringify({ v: 1, mark: 'mark', entries: [{ key: 1 }, null] }), 'mark']]) assert.equal(readClip(d, m), null);
});
