// The rules of the one search box (shared/search.js): what fits, in what order, what is shown of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rank, marks, excerpt, remember, lastUsed, scoreItem, wordsFor } from '../../shared/search.js';

const it = (kind, title, more = {}) => ({ kind, id: `${kind}:${title}`, title, words: '', sub: '', text: '', ...more });
const ids = r => r.rows.map(x => x.id);

test('the best of each kind first, then the rest by score', () => {
    const items = [];
    for (let i = 1; i <= 20; i++) items.push(it('preset', `Lantern ${i}`));
    items.push(it('character', 'Old Lantern Keeper'), it('lorebook', 'Brass lantern'), it('command', '/lantern'));
    const r = rank(items, 'lantern');
    assert.equal(r.best, 8);
    const first = r.rows.slice(0, 8).map(x => x.kind);
    assert.deepEqual([...new Set(first)].sort(), ['character', 'command', 'lorebook', 'preset']);
    assert.equal(first.filter(k => k === 'preset').length, 5);
    // a kind stands together
    assert.equal(first.join().replace(/(\w+)(,\1)+/g, '$1').split(',').length, 4);
    assert.equal(r.rows.length, 23);
    assert.equal(new Set(ids(r)).size, 23);
});

test('the kind with the best hit stands first; a wanted kind before it', () => {
    const items = [it('character', 'Mira'), it('preset', 'Admiral 3'), it('words', 'she saw Mira', { fixed: 200 })];
    assert.equal(rank(items, 'mira').rows[0].kind, 'character');
    assert.equal(rank(items, 'mira', { lead: 'words' }).rows[0].kind, 'words');
});

test('what only fits in the explanation takes no place from what fits by name', () => {
    const items = [];
    for (let i = 0; i < 9; i++) items.push(it('character', `Rain ${i}`));
    items.push(it('setting', 'Streaming', { text: 'comes in like rain' }));
    const r = rank(items, 'rain');
    assert.ok(r.rows.slice(0, 8).every(x => x.kind === 'character'));
    assert.equal(r.rows.at(-1).kind, 'setting');
});

test('nothing asked, nothing found', () => {
    assert.deepEqual(rank([it('preset', 'A')], '  '), { rows: [], best: 0 });
    assert.deepEqual(rank([it('preset', 'A')], 'zzz'), { rows: [], best: 0 });
});

test('accents don\'t matter, either way', () => {
    const items = [it('character', 'Émile Zola'), it('character', 'Anna')];
    assert.deepEqual(ids(rank(items, 'emile')), ['character:Émile Zola']);
    assert.deepEqual(ids(rank(items, 'ánna')), ['character:Anna']);
    assert.deepEqual(marks('Émile Zola', 'emile'), [[0, 5]]);
});

test('a typing mistake is forgiven only when nothing fits', () => {
    const items = [it('setting', 'Temperature'), it('setting', 'Template'), it('character', 'Seraphina')];
    assert.deepEqual(ids(rank(items, 'temprature')), ['setting:Temperature']);
    assert.deepEqual(ids(rank(items, 'serafina')), ['character:Seraphina']); // two letters in eight
    assert.deepEqual(ids(rank(items, 'template')), ['setting:Template']);
    assert.deepEqual(ids(rank(items, 'tepm')), []); // four letters: too short to guess
    assert.deepEqual(ids(rank(items, 'seraphnia')), ['character:Seraphina']);
});

test('names of many words and odd signs cost no time', () => {
    const items = [];
    for (let i = 0; i < 2000; i++) items.push(it('character', `Somebody With A Long Name ${i}`, { words: 'character card bot', text: 'x '.repeat(60) }));
    rank(items, 'warm up');
    const t = performance.now();
    rank(items, 'qqwwqq');
    assert.ok(performance.now() - t < 250);
    for (const q of ['(', '[a', '\\', '*+?', ' '.repeat(5000) + 'a', 'a'.repeat(5000)]) { rank(items.slice(0, 20), q); marks('a (b) [a \\', q); }
});

test('where the word stands in a title', () => {
    assert.deepEqual(marks('Lantern v4', 'lantern'), [[0, 7]]);
    assert.deepEqual(marks('The brass lantern', 'lantern brass'), [[4, 9], [10, 17]]);
    assert.deepEqual(marks('Lantern', 'shorter replies'), []);
    assert.deepEqual(marks('aaaa', 'aa a'), [[0, 4]]); // never one over the other
    assert.deepEqual(marks('🦊 Kitsune', '🦊'), [[0, 2]]);
    assert.deepEqual(marks('İstanbul lantern', 'lantern'), [[9, 16]]);
});

test('a piece of a message around the hit, as plain text', () => {
    const mes = 'She waits.\n\n*The <i>lantern</i> swings once,\ntwice.* **"Sit."**';
    const at = mes.indexOf('lantern'), x = excerpt(mes, at, at + 7);
    assert.equal(x.text, 'She waits. The lantern swings once, twice. "Sit."');
    assert.equal(x.text.slice(...x.mark), 'lantern');
    const long = `${'word '.repeat(400)}lantern${' tail'.repeat(400)}`, k = long.indexOf('lantern'), y = excerpt(long, k, k + 7);
    assert.ok(y.text.startsWith('…word ') && y.text.endsWith('…') && y.text.length < 170, y.text);
    assert.equal(y.text.slice(...y.mark), 'lantern');
    // the start of the slice in the middle of a tag
    const tag = `<span style="${'color:red;'.repeat(20)}">lantern</span> on`, z = tag.indexOf('>lantern') + 1, w = excerpt(tag, z, z + 7);
    assert.equal(w.text, 'lantern on');
    // a picture character is never cut in half
    const fox = `${'🦊'.repeat(200)}lantern${'🦊'.repeat(200)}`, f = fox.indexOf('lantern');
    assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(excerpt(fox, f, f + 7).text));
    assert.ok(excerpt(' '.repeat(5000) + 'a' + ' '.repeat(5000), 5000, 5001).text === 'a');
});

test('what was used is remembered once, newest first, and not forever', () => {
    let l = remember([], 'a', 1);
    l = remember(l, 'b', 2);
    l = remember(l, 'a', 3);
    assert.deepEqual(l, [['a', 3], ['b', 2]]);
    for (let i = 0; i < 60; i++) l = remember(l, `x${i}`, 10 + i);
    assert.equal(l.length, 30);
    for (const bad of [null, 'x', {}, [1], [['a']], [[1, 2]]]) assert.deepEqual(remember(bad, 'a', 5), [['a', 5]]);
});

test('the empty box: used last, newest first, what is gone left out', () => {
    const items = [it('preset', 'P'), it('character', 'Mira', { who: 'mira.png' }), it('chat', 'The ferry', { who: 'mira.png' }), it('character', 'Ilse', { who: 'ilse.png' }), it('character', 'Open', { who: 'open.png' })];
    const by = id => items.find(x => x.id === id);
    const used = [['preset:P', 50], ['chat:The ferry', 40], ['preset:deleted', 60]];
    const last = [[by('character:Mira'), 30], [by('character:Ilse'), 45], [by('character:Open'), 99]];
    assert.deepEqual(lastUsed(used, items, last, { not: 'open.png' }).map(x => x.id), ['preset:P', 'character:Ilse', 'chat:The ferry']); // (Mira: her chat is there already)
    assert.ok(lastUsed(used, items, last, { not: 'mira.png' }).some(x => x.id === 'chat:The ferry')); // another chat with who is open
    assert.equal(lastUsed(used, items, last, { max: 2 }).length, 2);
    assert.deepEqual(lastUsed(null, items, [], {}), []);
});

test('when to look for words in the chat', () => {
    assert.equal(wordsFor('a'), false);
    assert.equal(wordsFor('  a '), false);
    assert.equal(wordsFor('ab'), true);
    assert.equal(wordsFor('猫'), true);
    assert.equal(wordsFor('ab', 3), false);
    assert.equal(wordsFor('猫舌', 3), true);
    assert.equal(wordsFor(''), false);
});

test('scoreItem takes a fixed score', () => assert.equal(scoreItem({ title: 'x', fixed: 200 }, 'nothing of it'), 200));

import * as S24 from '../../shared/search.js';

test('marks: a word with an apostrophe as it was typed, never single letters of it', () => {
    const cut = (t, q) => S24.marks(t, q).map(([a, b]) => t.slice(a, b));
    assert.deepEqual(cut("The table was set. I don't know.", "don't"), ["don't"]);
    assert.deepEqual(cut('The table was set. I don’t know.', "don't"), ['don’t']);
    assert.deepEqual(cut('A twist at the table: d. on.', "don't"), []);
    assert.deepEqual(cut('The bell of old copper', 'copper bell'), ['bell', 'copper']);
    assert.deepEqual(cut('Plan B', 'b'), ['B']);
});

test('firstMark: where a hit in another chat is shown: the phrase, else its longest word', () => {
    const cut = (t, q) => { const m = S24.firstMark(t, q); return m && t.slice(...m); };
    assert.equal(cut('It is a bell. The copper is warm.', 'a copper bell'), 'copper');
    assert.equal(cut('A bell and a copper bell.', 'copper bell'), 'copper bell');
    assert.equal(cut('nothing here', 'velvet'), null);
});

test('wordsFor: one emoji or sign is enough, one letter isn\'t', () => {
    assert.equal(S24.wordsFor('😭'), true);
    assert.equal(S24.wordsFor('😭', 3), true);
    assert.equal(S24.wordsFor('*'), true);
    assert.equal(S24.wordsFor('*', 3), false);
    assert.equal(S24.wordsFor('a'), false);
    assert.equal(S24.wordsFor(' '), false);
});
