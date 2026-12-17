// Replacing a word everywhere (addons/copilot/replace.cjs): the app finds the
// places, the model never lists them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const R = require('../../addons/copilot/replace.cjs');
const go = (text, find, replace, more = {}) => R.swap(text, { find, replace, ...more }).text;

test('whole words, in any script', () => {
    assert.equal(go('Ann met Anna. Ann\'s dog likes Ann, "Ann" and *Ann*.', 'Ann', 'Lea'), 'Lea met Anna. Lea\'s dog likes Lea, "Lea" and *Lea*.');
    assert.equal(go('Élan Éla élan_Éla Éla2', 'Éla', 'Mia'), 'Élan Mia élan_Mia Éla2');
    assert.equal(go('Анна и Ан', 'Ан', 'Ли'), 'Анна и Ли');
    assert.equal(go('catalog cat', 'cat', 'dog', { whole: false }), 'dogalog dog');
    // a Latin name inside Japanese, Korean or Chinese text
    assert.equal(go('ElaraはElaraさんを見た。Elaraine', 'Elara', 'Sarah'), 'SarahはSarahさんを見た。Elaraine');
    assert.equal(go('Elara가 웃었다', 'Elara', 'Sarah'), 'Sarah가 웃었다');
    // no spaces between words: inside the text
    assert.equal(go('美緒は笑った。美緒さん！', '美緒', '葵'), '葵は笑った。葵さん！');
    assert.equal(go('엘라라는 웃었다. 엘라라!', '엘라라', '사라'), '사라는 웃었다. 사라!');
    assert.equal(go('艾拉走了，艾拉说', '艾拉', '莎拉'), '莎拉走了，莎拉说');
    // a sign at the edge is no word
    assert.equal(go('(old) mill (old)', '(old)', '[new]'), '[new] mill [new]');
    assert.equal(go('It costs $5 and $50.', '$5', '$6'), 'It costs $6 and $50.');
    assert.equal(go('The co-pilot/pilot.', 'co-pilot', 'helper'), 'The helper/pilot.');
    assert.equal(go('a $& b', 'a', '$& $1'), '$& $1 $& b', 'nothing in the new text is special');
});

test('a name that is also a word: exactly, or all in capitals', () => {
    assert.equal(go('Will said: "I will go." WILL!', 'Will', 'Tom'), 'Tom said: "I will go." TOM!');
    assert.equal(go('will Will', 'Will', 'Tom', { case: false }), 'tom Tom');
    assert.equal(go('WILL Will', 'Will', 'Tom', { case: true }), 'WILL Tom');
    // a word in small letters: any case, and the new one follows
    assert.equal(go('The mill. Mill! MILL?', 'mill', 'factory'), 'The factory. Factory! FACTORY?');
    assert.equal(go('I saw it. i', 'I', 'We'), 'We saw it. i', 'one letter isn\'t "all in capitals"');
});

test('both kinds of apostrophe are one', () => {
    assert.equal(go('Mira\u2019s bakery, Mira\'s bread', 'Mira\'s', 'Lea\'s'), 'Lea\'s bakery, Lea\'s bread');
});

test('and back again, exactly', () => {
    for (const [text, find, replace] of [['Ann, ANN and Ann\u2019s Anna', 'Ann', 'Straße'], ['The mill. Mill! MILL?', 'mill', ''], ['美緒美緒', '美緒', '美緒子'], ['x', 'y', 'z']]) {
        const s = R.swap(text, { find, replace });
        assert.equal(R.back(s.text, s.hits), text, s.text);
        assert.equal(s.hits.length, R.count(text, { find, replace }));
    }
});

test('a rule that can\'t be used', () => {
    assert.match(R.problem({ find: '', replace: 'x' }), /find/);
    assert.match(R.problem({ find: '  ', replace: 'x' }), /find/);
    assert.match(R.problem({ find: 'a', replace: 'a' }), /same/);
    assert.match(R.problem({ find: 'x'.repeat(600), replace: 'a' }), /long/);
    assert.equal(R.problem({ find: 'Ann', replace: '' }), null);
    assert.equal(R.problem({ find: 'ann', replace: 'Ann' }), null, 'only the case');
    assert.equal(go('ann ANN Ann', 'ann', 'Ann', { case: true }), 'Ann ANN Ann');
});

const M = (index, text, isUser = false, more = {}) => ({ index, name: isUser ? 'Wren' : 'Kit', isUser, isSystem: false, text, ...more });
const CHAT = [M(0, 'Elara waves.'), M(1, 'Hello Elara, ELARA!', true), M(2, 'No one here.'), M(3, 'Elara\u2019s hat.', false, { isSystem: true }), M(4, 'Bye, Elara.', true)];
test('the places in a chat: range, speaker, hidden ones too', () => {
    const at = p => R.scan(CHAT, { find: 'Elara', replace: 'Sarah', ...p }).map(h => [h.index, h.n]);
    assert.deepEqual(at({}), [[0, 1], [1, 2], [3, 1], [4, 1]]);
    assert.deepEqual(at({ from: 1, to: 3 }), [[1, 2], [3, 1]]);
    assert.deepEqual(at({ from: 3 }), [[3, 1], [4, 1]]);
    assert.deepEqual(at({ who: 'user' }), [[1, 2], [4, 1]]);
    assert.deepEqual(at({ who: 'character' }), [[0, 1], [3, 1]]);
    const h = R.scan(CHAT, { find: 'Elara', replace: 'Sarah' })[0];
    assert.deepEqual(h.line, ['', 'Elara', ' waves.']);
    assert.match(h.h, /^[0-9a-f]{12}$/);
    const long = R.scan([M(0, `${'a '.repeat(200)}Elara${' b'.repeat(200)}`)], { find: 'Elara', replace: 'S' })[0].line;
    assert.ok(long.join('').length < 160 && long[0].startsWith('…') && long[2].endsWith('…'));
    // lines only for the first ones: the card stays small
    const many = R.scan(Array.from({ length: 5000 }, (_, i) => M(i, `Elara ${i}`)), { find: 'Elara', replace: 'S' });
    assert.equal(many.length, 5000);
    assert.ok(many[0].line && !many[4999].line && JSON.stringify(many).length < 600000);
});

test('5,000 long messages are quick, and no text makes it slow', () => {
    const chat = Array.from({ length: 5000 }, (_, i) => M(i, `${'The rain fell on the harbor. '.repeat(60)} Elara ${i}`));
    const t0 = Date.now();
    assert.equal(R.scan(chat, { find: 'Elara', replace: 'Sarah' }).length, 5000);
    R.count('a'.repeat(200000), { find: 'a'.repeat(400), replace: 'b' });
    assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
});

test('review: Markdown underscores are no letters; an accent may be a sign of its own', () => {
    assert.equal(go('_Elara_ and __Elara__ and *Elara*', 'Elara', 'Sarah'), '_Sarah_ and __Sarah__ and *Sarah*');
    assert.equal(go('Jose\u0301 and Jos\u00e9, Jose', 'Jos\u00e9', 'Ana'), 'Ana and Ana, Jose');
    assert.equal(go('Jos\u00e9!', 'Jose\u0301', 'Ana'), 'Ana!');
    const s = R.swap('Jose\u0301.', { find: 'Jos\u00e9', replace: 'Ana' });
    assert.equal(R.back(s.text, s.hits), 'Jose\u0301.');
});

test('review: several replaces in one go: longer ones first, a swap isn\'t done blindly', () => {
    const c = (...l) => { const { list, held } = R.inTurn(l.map(([find, replace]) => ({ op: 'replace_in_chat', find, replace }))); return [list.map(p => p.find), held.map(p => p.find)]; };
    assert.deepEqual(c(['Elara', 'Sarah'], ['Elara Voss', 'Sarah Miles']), [['Elara Voss', 'Elara'], []]);
    assert.deepEqual(c(['Elara', 'Sarah'], ['Elara Voss', 'Elara Miles']), [['Elara Voss', 'Elara'], []]);
    assert.deepEqual(c(['Ann', 'Bea'], ['Bea', 'Cleo']), [['Bea', 'Ann'], []]);
    assert.deepEqual(c(['Elara', 'Kit'], ['Kit', 'Elara']), [['Elara'], ['Kit']]);
    assert.deepEqual(c(['teh', 'the'], ['mill', 'factory']), [['teh', 'mill'], []]);
    assert.deepEqual(c(['ann', 'Ann']), [['ann'], []]);
});
