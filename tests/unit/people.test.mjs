// The rules of the list of characters and chats (shared/people.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { peopleOf, findPeople, tagChoices, rowsOf, windowOf, agoLabel, chatLabels, lastWords, HEIGHTS } from '../../shared/people.js';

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
