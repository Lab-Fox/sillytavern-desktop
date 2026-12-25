// The rules of the list of characters and chats (shared/people.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { before, chatLabels, cleanVisits, familyOf, findChats, findPeople, agoLabel, HEIGHTS, lastWords, marksIn, messageNumber, nameNow, peopleOf, remembered, renamedIn, rowsOf, tagChoices, visited, windowOf } from '../../shared/people.js';

const NOW = new Date(2026, 11, 23, 15, 0, 0);
const ago = (min) => +NOW - min * 60000;
const chars = [
    { avatar: 'old.png', name: 'Oskar Wren', chat: 'Oskar - x', date_last_chat: ago(60 * 24 * 40), date_added: 5 },
    { avatar: 'never1.png', name: 'Pell', date_last_chat: 0, date_added: 10 },
    { avatar: 'new.png', name: 'Ilse Harrow', chat: 'The ferry', date_last_chat: ago(5), date_added: 1, data: { creator: 'Tomas' } },
    { avatar: 'never2.png', name: 'Émile', date_last_chat: 0, date_added: 20 },
];
const groups = [{ id: '77', name: 'Harbor crew', chat_id: 'g', date_last_chat: ago(90), members: ['new.png', 'old.png'] }];

test('characters and groups by last use, then the unused ones, newest first', () => {
    assert.deepEqual(peopleOf(chars, groups).map(p => p.name), ['Ilse Harrow', 'Harbor crew', 'Oskar Wren', 'Émile', 'Pell']);
});

test('a chat used since the page was loaded counts, a pinned one stays on top', () => {
    const touched = new Map([['char:never1.png', +NOW]]);
    assert.equal(peopleOf(chars, groups, { touched })[0].name, 'Pell');
    const pins = { a: { avatar: 'old.png', file_name: 'x.jsonl' } };
    const list = peopleOf(chars, groups, { touched, pins });
    assert.deepEqual([list[0].name, list[0].pinned, list[1].name], ['Oskar Wren', true, 'Pell']);
});

test('holes in the lists of SillyTavern do no harm', () => {
    assert.deepEqual(peopleOf([null, { name: 'No file' }, ...chars.slice(1, 2)], null).map(p => p.name), ['Pell']);
    assert.deepEqual(peopleOf(undefined, undefined), []);
});

const tags = [{ id: 't1', name: 'Sea' }, { id: 't2', name: 'Private', folder_type: 'CLOSED' }, { id: 't3', name: 'Town', folder_type: 'OPEN' }, { id: 't4', name: 'Nobody' }];
const tagMap = { 'new.png': ['t1'], 'old.png': ['t1', 't2'], '77': ['t3'], 'never1.png': ['gone'] };
const tagged = peopleOf(chars, groups, { tagMap });

test('search: every word, accents and case don\'t matter, names before the rest', () => {
    const find = q => findPeople(tagged, { query: q, tags, folders: false }).map(p => p.name);
    assert.deepEqual(find('ILSE'), ['Ilse Harrow']);
    assert.deepEqual(find('emile'), ['Émile']);
    assert.deepEqual(find('har'), ['Harbor crew', 'Ilse Harrow']);
    assert.deepEqual(find('sea'), ['Ilse Harrow', 'Oskar Wren']);
    assert.deepEqual(find('tomas'), ['Ilse Harrow']);
    assert.deepEqual(find('ferry'), ['Ilse Harrow']);
    assert.deepEqual(find('ilse town'), []);
    assert.equal(find('  ').length, 5);
    // signs that mean something in a pattern, at the start of a second word
    const odd = peopleOf([{ avatar: 'a.png', name: 'Mia (AU) c++', date_last_chat: 2 }, { avatar: 'b.png', name: 'Xc++ (AU)', date_last_chat: 9 }], []);
    assert.deepEqual(findPeople(odd, { query: 'c++' }).map(p => p.name), ['Mia (AU) c++', 'Xc++ (AU)']);
    assert.deepEqual(findPeople(odd, { query: '(au' }).length, 2);
});

test('a closed folder hides its characters until it is chosen, as SillyTavern does', () => {
    const names = o => findPeople(tagged, { tags, ...o }).map(p => p.name);
    assert.ok(!names({ folders: true }).includes('Oskar Wren'));
    assert.ok(!names({ folders: true, query: 'oskar' }).includes('Oskar Wren'));
    assert.deepEqual(names({ folders: true, only: 't2' }), ['Oskar Wren']);
    assert.ok(names({ folders: false }).includes('Oskar Wren'));
    assert.deepEqual(names({ folders: true, only: 't1' }), ['Ilse Harrow']);
});

test('filters: favorites, groups, a tag', () => {
    const list = peopleOf([{ ...chars[0], fav: 'true' }, { ...chars[1], fav: false }, { ...chars[2], fav: true }], groups, { tagMap });
    assert.deepEqual(findPeople(list, { only: 'fav' }).map(p => p.name), ['Ilse Harrow', 'Oskar Wren']);
    assert.deepEqual(findPeople(list, { only: 'groups' }).map(p => p.name), ['Harbor crew']);
});

test('tags to choose from: folders first, then the most used, none without characters', () => {
    assert.deepEqual(tagChoices(tagged, { tags, folders: true }).map(t => [t.name, t.count, t.folder]), [['Private', 1, true], ['Town', 1, true], ['Sea', 2, false]]);
    assert.deepEqual(tagChoices(tagged, { tags, folders: false, max: 1 }).map(t => t.name), ['Sea']);
});

test('rows: the open one shows its chats, five at first', () => {
    const chats = Array.from({ length: 8 }, (_, i) => ({ file: 'c' + i }));
    const kinds = o => rowsOf(tagged.slice(0, 2), { open: 'char:new.png', chats, ...o }).map(r => r.kind);
    assert.deepEqual(kinds(), ['person', 'chat', 'chat', 'chat', 'chat', 'chat', 'more', 'new', 'person']);
    assert.equal(kinds({ all: true }).filter(k => k === 'chat').length, 8);
    assert.deepEqual(kinds({ folded: true }), ['person', 'person']);
    assert.equal(rowsOf(tagged, { open: 'char:new.png', chats }).find(r => r.kind === 'more').count, 3);
    // six chats: "1 more" would be as long as the chat itself
    assert.ok(!rowsOf(tagged, { open: 'char:new.png', chats: chats.slice(0, 6) }).some(r => r.kind === 'more'));
    // the open chat is always among them
    const last = rowsOf(tagged, { open: 'char:new.png', chats, now: 'c7' }).filter(r => r.kind === 'chat').map(r => r.chat.file);
    assert.deepEqual(last, ['c0', 'c1', 'c2', 'c3', 'c7']);
});

test('only what is in view is drawn', () => {
    const rows = rowsOf(Array.from({ length: 500 }, (_, i) => ({ key: 'k' + i })), {});
    assert.equal(rows.at(-1).top, 499 * HEIGHTS.person);
    const w = windowOf(rows, 100 * HEIGHTS.person, 600, 4);
    assert.equal(w.from, 96);
    assert.ok(w.to - w.from < 24 && rows[w.to - 5].top >= 100 * HEIGHTS.person + 600 - HEIGHTS.person);
    assert.deepEqual(windowOf(rows, 0, 0, 0), { from: 0, to: 1 });
    assert.deepEqual(windowOf([], 0, 600), { from: 0, to: 0 });
    const end = windowOf(rows, 1e9, 600, 2);
    assert.equal(end.to, 500);
});

test('when: short, in the reader\'s language', () => {
    const at = (min, loc = 'en-US') => agoLabel(ago(min), NOW, loc);
    assert.equal(at(0.2), 'now');
    assert.equal(at(5), '5 min');
    assert.equal(at(125), '2 hr');
    assert.equal(at(60 * 20), 'Yesterday');
    assert.equal(at(60 * 24 * 2), 'Mon');
    assert.equal(at(60 * 24 * 11), 'Dec 12');
    assert.equal(at(60 * 24 * 400), 'Nov 2025');
    assert.equal(at(-3), 'now');
    assert.equal(agoLabel(0, NOW, 'en-US'), '');
    assert.equal(at(5, 'de-DE'), '5 Min.');
    assert.equal(at(5, 'not a locale'), '5 min');
});

test('chats: their own name, or the day and how long they are', () => {
    const C = (file, count, min) => ({ file, count, ts: ago(min) });
    const L = list => chatLabels(list, 'Seraphina', NOW, 'en-US');
    assert.deepEqual(L([
        C('The ferry at night', 12, 5),
        C('Seraphina - 2023-5-12 @21h 32m 29s 224ms', 38, 60 * 20),
        C('Seraphina - 2026-12-23@14h55m07s574ms', 1, 5),
        C('Seraphina - 2026-12-01@14h55m07s574ms - Branch #2', 4, 5),
    ]), ['The ferry at night', 'Yesterday, 38 messages', 'Today, 1 message', 'Branch #2']);
    // two that would read the same get the time
    assert.deepEqual(L([C('Seraphina - 2026-12-23@14h55m07s574ms', 2, 5), C('Seraphina - 2026-12-23@10h55m07s574ms', 2, 240)]),
        ['Today 2:55 PM, 2 messages', 'Today 11:00 AM, 2 messages']);
    // without a date of its own: the one in the file's name
    assert.deepEqual(L([{ file: '2026-12-22@10h55m07s574ms', count: 0, ts: 0 }]), ['Yesterday']);
    assert.deepEqual(L([{ file: '???', count: 0, ts: 0 }]), ['???']);
});

test('last words: plain text, names filled in, thoughts and code left out', () => {
    const w = s => lastWords(s, { user: 'Fox', char: 'Ilse' });
    assert.equal(w('*She nods at {{user}}.*\n\n"Sit, **now**."'), 'She nods at Fox. "Sit, now."');
    assert.equal(w('<think>secret\nplan</think>Hello <b>there</b>, {{char}}'), 'Hello there, Ilse');
    assert.equal(w('<think>never closed'), '');
    assert.equal(w('```js\nlet a;\n```Done'), 'Done');
    assert.equal(w('![pic](x.png) 3 < 5 and snake_case_name'), '3 < 5 and snake_case_name');
    assert.equal(w('x'.repeat(5000)).length, 160);
    assert.equal(w(null), '');
});

test('the open one is in the list even when it is in a closed folder', () => {
    const list = peopleOf([{ avatar: 'a.png', name: 'Ann' }, { avatar: 'b.png', name: 'Bo' }], [], { tagMap: { 'a.png': ['x'], 'b.png': ['x'] } });
    const tags = [{ id: 'x', name: 'Shut', folder_type: 'CLOSED' }];
    assert.deepEqual(findPeople(list, { tags, folders: true, open: 'char:a.png' }).map(p => p.name), ['Ann']);
});

// ---- The chats in the header (Batch 34) ----
test('branches stand below the chat they came from', () => {
    const c = (file, ts, more = {}) => ({ file, ts, ...more }), t = l => familyOf(l).map(x => '  '.repeat(x.depth) + x.file);
    assert.deepEqual(t([c('A', 5), c('B', 9), c('b1', 3, { parent: 'A' }), c('b2', 4, { parent: 'b1' })]), ['B', 'A', '  b1', '    b2']);
    assert.deepEqual(t([c('A', 5), c('B', 7), c('A - Branch #1', 9)]), ['A', '  A - Branch #1', 'B'], 'a family stands where its newest one would; its name says it too');
    assert.deepEqual(t([c('A - Checkpoint #2', 9, { parent: 'gone' }), c('X', 1, { parent: 'gone' })]), ['A - Checkpoint #2', 'X'], 'the chat it came from is gone');
    assert.deepEqual(t([c('A', 9), c('B', 1, { pinned: true })]), ['B', 'A']); assert.deepEqual(t([]), []);
    const loop = t([c('A', 2, { parent: 'B' }), c('B', 1, { parent: 'A' }), c('S', 3, { parent: 'S' })]); assert.equal(loop.length, 3, 'two that name each other are not lost');
    assert.equal(familyOf([c('a', 1), c('b', 1, { parent: 'a' }), c('c', 1, { parent: 'b' }), c('d', 1, { parent: 'c' }), c('e', 1, { parent: 'd' })]).at(-1).depth, 3);
});
test('finding a chat: its name, its file, its last message', () => {
    const l = [{ label: 'The ferry', file: 'x1', mes: 'Until the STORM comes.', depth: 1 }, { label: 'Café', file: 'x2' }];
    assert.deepEqual(findChats(l, 'storm ferry').map(c => [c.file, c.depth]), [['x1', 0]]); assert.equal(findChats(l, 'cafe').length, 1); assert.equal(findChats(l, 'x').length, 2); assert.equal(findChats(l, ' ').length, 2); assert.equal(findChats(l, 'nothing').length, 0);
});
test('where one was: there and back', () => {
    let v = []; for (const [k, f] of [['char:a', '1'], ['char:b', '1'], ['char:a', '1']]) v = visited(v, k, f);
    assert.deepEqual(v, [{ key: 'char:a', file: '1' }, { key: 'char:b', file: '1' }]); assert.deepEqual(before(v, 'char:a', '1')[0], { key: 'char:b', file: '1' }); assert.deepEqual(before(v, '', '')[0], v[0], 'nothing open: the last one'); assert.equal(visited(v, 'char:a', ''), v);
    for (let i = 0; i < 30; i++) v = visited(v, 'char:c', String(i)); assert.equal(v.length, 12);
    assert.deepEqual(renamedIn([{ key: 'k', file: 'new' }, { key: 'k', file: 'old' }, { key: 'j', file: 'old' }], { key: 'k', from: 'old', to: 'new' }), [{ key: 'k', file: 'new' }, { key: 'j', file: 'old' }]); assert.deepEqual(renamedIn([{ key: 'char:a', file: '1' }], { person: 'char:a', key: 'char:b' }), [{ key: 'char:b', file: '1' }]);
    assert.deepEqual(cleanVisits([{ key: 'a', file: 'b', x: 1 }, null, { key: 1 }, 'x']), [{ key: 'a', file: 'b' }]); assert.deepEqual(cleanVisits({}), []);
});
test('a chat that got another name is still found by the old one', () => {
    let r = remembered({}, 'k', 'a', 'b'); r = remembered(r, 'k', 'b', 'c'); assert.equal(nameNow(r, 'k', 'a'), 'c'); assert.equal(nameNow(r, 'j', 'a'), 'a'); r = remembered(r, 'k', 'c', 'a'); assert.equal(nameNow(r, 'k', 'b'), 'a'); assert.equal(nameNow(r, 'k', 'a'), 'a', 'back to its first name'); assert.equal(nameNow(null, 'k', 'a'), 'a');
});
test('checkpoints, branches and message numbers', () => {
    assert.deepEqual(marksIn([{}, { extra: { bookmark_link: 'c' } }, { extra: { branches: ['b', 'c', 3] } }, null]), [{ n: 1, file: 'c', kind: 'checkpoint' }, { n: 2, file: 'b', kind: 'branch' }]); assert.deepEqual(marksIn(null), []);
    assert.deepEqual(['0', ' #12 ', '89', '90', '-1', '1.5', '', 'x', null].map(x => messageNumber(x, 90)), [0, 12, 89, null, null, null, null, null, null]);
});
