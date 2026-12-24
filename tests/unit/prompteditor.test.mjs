// The rules of the prompt editor (shared/prompteditor.js): names, sizes, order, sections, what is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plainName, sizeText, listRows, groupRows, moveIds, sectionsAfterMove, notInList, matches, readSent, changeLines, stepOrder, movedIds } from '../../shared/prompteditor.js';

const P = (identifier, more = {}) => ({ identifier, name: identifier, role: 'system', content: '', ...more });
const O = (...ids) => ids.map(x => ({ identifier: x.replace(/^-/, ''), enabled: !x.startsWith('-') }));
const ids = order => order.map(o => o.identifier).join(' ');

test('SillyTavern\'s own entries have plain names, but a name somebody gave stays', () => {
    assert.equal(plainName(P('charDescription', { name: 'Char Description', marker: true })), 'Character');
    assert.equal(plainName(P('personaDescription', { name: 'Persona Description', marker: true })), 'You');
    assert.equal(plainName(P('chatHistory', { name: 'Chat History', marker: true })), 'Chat');
    assert.equal(plainName(P('chatHistory', { name: 'The story so far', marker: true })), 'The story so far');
    assert.equal(plainName(P('x', { name: 'Char Description' })), 'Char Description');
    assert.equal(plainName(P('x', { name: '  ' })), 'No name');
    assert.equal(plainName(null), 'No name');
});

test('sizes are short', () => {
    assert.deepEqual([0, 7, 999, 1000, 6240, 9960, 12400, 131072, 1000000, NaN, -4].map(sizeText), ['0', '7', '999', '1k', '6.2k', '10k', '12k', '131k', '1M', '0', '0']);
});

const PROMPTS = [P('main', { name: 'Main Prompt', content: 'Be {{char}}.', system_prompt: true }), P('chatHistory', { name: 'Chat History', marker: true, system_prompt: true }), P('a', { content: 'abcdefgh' }), P('d', { content: '12345678', injection_position: 1, injection_depth: 2 }), P('b')];
const can = { toggle: p => p.identifier !== 'b', edit: p => !p.marker, remove: p => !p.system_prompt };

test('the list: in order, with switch, size and share of the largest', () => {
    const rows = listRows({ prompts: PROMPTS, order: O('main', '-a', 'chatHistory', 'd', 'gone', 'b'), counts: { main: 50, a: 30, chatHistory: 200 }, can });
    assert.equal(rows.map(r => r.id).join(' '), 'main a chatHistory d b');
    assert.deepEqual(rows.map(r => r.on), [true, false, true, true, true]);
    assert.deepEqual(rows.map(r => r.tokens), [50, 0, 200, 2, 0]);          // off: nothing is sent
    assert.deepEqual(rows.map(r => r.about), [false, false, false, true, false]); // in the chat: SillyTavern has no size of its own for it
    assert.deepEqual(rows.map(r => Math.round(r.share * 100)), [25, 0, 100, 1, 0]);
    assert.equal(rows[3].depth, 2);
    assert.equal(rows[2].filled, true);
    assert.equal(rows[4].canToggle, false);
    assert.equal(rows[0].canRemove, false);
    assert.equal(rows[1].canRemove, true);
});

test('a broken preset doesn\'t break the list', () => {
    assert.deepEqual(listRows({}), []);
    assert.equal(listRows({ prompts: [null, P('a')], order: [null, {}, { identifier: 'a' }, { identifier: 'a' }], counts: null }).length, 1);
});

test('what isn\'t in the list can be added', () => {
    assert.deepEqual(notInList(PROMPTS, O('main', 'a')).map(p => p.identifier), ['chatHistory', 'd', 'b']);
});

test('searching looks at the plain name, SillyTavern\'s name and the text', () => {
    const [row] = listRows({ prompts: PROMPTS, order: O('main') });
    for (const q of ['', '  ', 'MAIN', '{{char}}', 'be {{']) assert.equal(matches(row, q), true, q);
    assert.equal(matches(row, 'be dragon'), false);
    const [chat] = listRows({ prompts: PROMPTS, order: O('chatHistory') });
    assert.equal(matches(chat, 'history'), true);
});

test('moving: one or several, before another or to the end, the entries stay the same objects', () => {
    const order = O('a', 'b', '-c', 'd', 'e');
    assert.equal(ids(moveIds(order, ['d'], 'b')), 'a d b c e');
    assert.equal(ids(moveIds(order, ['a', 'c'], 'e')), 'b d a c e');
    assert.equal(ids(moveIds(order, ['c', 'a'], null)), 'b d e a c');   // in their own order
    assert.equal(ids(moveIds(order, ['b', 'c'], 'c')), 'a b c d e');    // dropped on itself
    assert.equal(ids(moveIds(order, ['nope'], 'a')), 'a b c d e');
    assert.equal(ids(order), 'a b c d e');
    assert.equal(moveIds(order, ['c'], 'a')[0], order[2]);
});

test('one step up or down skips what isn\'t in sight', () => {
    const order = O('a', 'b', 'c', 'd');
    assert.equal(ids(stepOrder(order, ['c'], -1, ['a', 'c', 'd'])), 'c a b d');
    assert.equal(ids(stepOrder(order, ['b'], 1, ['a', 'b', 'c', 'd'])), 'a c b d');
    assert.equal(stepOrder(order, ['a'], -1, ['a', 'b', 'c', 'd']), null);
    assert.equal(stepOrder(order, ['d'], 1, ['a', 'b', 'c', 'd']), null);
});

const S = (id, promptIds, more = {}) => ({ id, name: id, color: '#2a84c2', collapsed: false, promptIds, ...more });

test('sections: a heading over the ones that stand together', () => {
    const rows = listRows({ prompts: ['a', 'b', 'c', 'd', 'e'].map(x => P(x)), order: O('a', 'b', 'c', 'd', 'e') });
    const flat = items => items.map(i => (i.section ? `[${i.section.name}${i.section.collapsed ? ' closed' : ''} ${i.count}]` : i.row.id)).join(' ');
    assert.equal(flat(groupRows(rows, [])), 'a b c d e');
    assert.equal(flat(groupRows(rows, [S('one', ['b', 'c'])])), 'a [one 2] b c d e');
    assert.equal(flat(groupRows(rows, [S('one', ['b', 'c'], { collapsed: true })])), 'a [one closed 2] d e');
    assert.equal(flat(groupRows(rows, [S('one', ['b', 'd'])])), 'a [one 1] b c d e');        // (d stands alone)
    assert.equal(flat(groupRows(rows, [S('one', ['b', 'c'], { collapsed: true })], { open: true })), 'a [one closed 2] b c d e'); // searching
    assert.equal(flat(groupRows(rows, [S('none', ['x'])])), 'a b c d e');
});

test('a heading some presets write as an empty prompt is a heading here too', () => {
    const rows = listRows({ prompts: [P('x'), P('h', { name: '━━ Style ━━' }), P('a')], order: O('x', 'h', 'a') });
    const items = groupRows(rows, [], { auto: [{ id: 'auto:h', name: 'Style', auto: true, dividerId: 'h', promptIds: ['h', 'a'], collapsed: false }] });
    assert.deepEqual(items.map(i => (i.section ? `${i.section.name}:${i.count}:${i.section.dividerId}` : i.row.id)), ['x', 'Style:1:h', 'a']);
});

test('moved into a section: it belongs to it. Moved out: not any more', () => {
    const secs = [S('one', ['b', 'c'])];
    assert.deepEqual(sectionsAfterMove(secs, O('b', 'a', 'c', 'd'), ['a'])[0].promptIds, ['b', 'a', 'c']);
    assert.deepEqual(sectionsAfterMove(secs, O('c', 'a', 'd', 'b'), ['b'])[0].promptIds, ['c']);
    assert.deepEqual(sectionsAfterMove(secs, O('a', 'c', 'b', 'd'), ['b'])[0].promptIds, ['c', 'b']);
    assert.deepEqual(sectionsAfterMove(secs, O('a', 'd', 'b', 'c'), ['d'])[0].promptIds, ['b', 'c']); // beside it, not in it
    assert.equal(sectionsAfterMove([S('one', ['b'])], O('a', 'b'), ['b']).length, 1);                    // the whole section moved
    assert.deepEqual(secs[0].promptIds, ['b', 'c']);
});

test('what is sent: SillyTavern\'s own messages, the chat as one block', () => {
    const M = (identifier, role, content, tokens, name) => ({ identifier, role, content, name, getTokens: () => tokens });
    const C = (identifier, list) => ({ identifier, getCollection: () => list, getTokens: () => list.reduce((n, m) => n + m.getTokens(), 0) });
    const root = C('root', [C('main', [M('main', 'system', 'Be Seraphina.', 5)]), M('a', 'user', 'Hi', 1), C('chatHistory', [M('chatHistory-1', 'user', 'Hello', 2, 'Fox'), M('chatHistory-2', 'assistant', [{ type: 'text', text: 'Look' }, { type: 'image_url', image_url: { url: 'data:' } }], 90)]), C('empty', [])]);
    const sent = readSent(root);
    assert.deepEqual(sent.map(b => [b.id, b.role, b.tokens, b.parts.length]), [['main', 'system', 5, 1], ['a', 'user', 1, 1], ['chatHistory', '', 92, 2]]);
    assert.equal(sent[0].parts[0].text, 'Be Seraphina.');
    assert.equal(sent[2].parts[1].text, 'Look\n[image]');
    assert.equal(sent[2].parts[0].name, 'Fox');
    assert.deepEqual(readSent(null), []);
    assert.deepEqual(readSent({}), []);
});

test('what changed since saving, in words', () => {
    const diff = { added: [{ id: 'n', name: 'New' }], removed: [{ id: 'r', name: 'Old' }], byId: { n: { id: 'n', name: 'New', kind: 'added' }, r: { id: 'r', name: 'Old', kind: 'removed' }, e: { id: 'e', name: 'E', kind: 'toggled', tags: ['toggled', 'edited'], toEnabled: false }, m: { id: 'm', name: 'M', kind: 'reordered', tags: ['reordered'] } } };
    assert.deepEqual(changeLines(diff, ['m']), [{ id: 'n', name: 'New', what: 'added' }, { id: 'r', name: 'Old', what: 'removed' }, { id: 'e', name: 'E', what: 'off, changed' }, { id: 'm', name: 'M', what: 'moved' }]);
    // (one entry moved up: those that only slid down by it aren't changes)
    assert.deepEqual(changeLines(diff, []).map(x => x.id), ['n', 'r', 'e']);
    assert.deepEqual(changeLines(null), []);
});

test('which ones really moved: as few as possible', () => {
    assert.deepEqual(movedIds(O('a', 'b', 'c', 'd'), O('d', 'a', 'b', 'c')), ['d']);
    assert.deepEqual(movedIds(O('a', 'b', 'c', 'd'), O('a', 'b', 'c', 'd')), []);
    assert.deepEqual(movedIds(O('a', 'b', 'c', 'd'), O('a', 'new', 'c', 'b', 'd')).length, 1);
    assert.deepEqual(movedIds([], O('a')), []);
});

test('nothing counted yet (no chat open): sizes come from the texts', () => {
    const rows = listRows({ prompts: PROMPTS, order: O('main', 'a', 'chatHistory'), counts: {} });
    assert.deepEqual(rows.map(r => [r.tokens, r.about]), [[3, true], [2, true], [0, false]]);
});
