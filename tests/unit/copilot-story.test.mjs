// The story so far (addons/copilot/apply-story.cjs) and entries only some
// characters know (onlyFor / notFor), with a stand-in SillyTavern page that
// keeps its lorebooks and the chat in files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { openJournal } from '../../changes.js';
const require = createRequire(import.meta.url);
const apply = require('../../addons/copilot/apply.cjs');
const story = require('../../addons/copilot/apply-story.cjs');
const F = require('../../addons/copilot/fields.cjs');
const protocol = require('../../addons/copilot/protocol.cjs');
const guard = require('../../addons/copilot/guard.cjs');

const made = [];
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const copy = x => JSON.parse(JSON.stringify(x));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const M = i => ({ name: i % 2 ? 'Wren' : 'Kit', is_user: i % 2 === 1, is_system: false, send_date: new Date(1.7e12 + i * 60000).toISOString(), mes: `Line ${i}: the tide turns.`, extra: {} });

// books: { name: entries }, link: the chat's lorebook
function world({ count = 60, books = {}, link = null, chatId = 'Kit - 2026' } = {}) {
    const dir = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'copilot-story-'));
    made.push(dir);
    const st = path.join(dir, 'st'), user = path.join(st, 'data', 'default-user'), worlds = path.join(user, 'worlds'), chats = path.join(user, 'chats', 'Kit');
    for (const d of [worlds, chats]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(st, 'server.js'), ''); fs.writeFileSync(path.join(st, 'package.json'), '{"name":"sillytavern"}');
    const s = { open: chatId, chat: Array.from({ length: count }, (_, i) => M(i)), link, dir, worlds, file: path.join(chats, `${chatId}.jsonl`), calls: [] };
    const bookFile = n => path.join(worlds, `${n}.json`), read = n => JSON.parse(fs.readFileSync(bookFile(n), 'utf8')), write = (n, d) => fs.writeFileSync(bookFile(n), JSON.stringify(d, null, 4));
    const names = () => fs.readdirSync(worlds).map(f => f.replace(/\.json$/, ''));
    s.save = () => fs.writeFileSync(s.file, [JSON.stringify({ chat_metadata: s.link ? { world_info: s.link } : {} }), ...s.chat.map(m => JSON.stringify(m))].join('\n'));
    for (const [n, entries] of Object.entries(books)) write(n, { entries });
    s.save();
    s.book = read; s.names = names; s.bookFile = bookFile; s.writeBook = write;
    const page = async (name, a = {}) => {
        s.calls.push(name);
        switch (name) {
            case 'lists': return { characters: [{ avatar: 'kit.png', name: 'Kit' }], personas: [], presets: [], lorebooks: names() };
            case 'chatState': return { chatId: s.open, file: `chats/Kit/${s.open}.jsonl`, busy: s.busy || null, length: s.chat.length, messages: (a.indexes || []).filter(i => s.chat[i]).map(i => ({ index: i, message: copy(s.chat[i]) })), userName: 'Wren', characterName: 'Kit' };
            case 'chatMessages': return { chatId: s.open, total: s.chat.length, messages: s.chat.map((m, i) => ({ index: i, name: m.name, isUser: m.is_user, isSystem: m.is_system, text: m.mes, date: m.send_date })).slice(a.from || 0, Math.min(a.to ?? Infinity, (a.from || 0) + 499) + 1) };
            case 'chatLorebook':
                if (a.name === undefined) return { chatId: s.open, name: s.link, exists: names().includes(s.link) };
                if (a.chatId !== s.open) return { refused: 'another chat is open' };
                if ((s.link ?? null) !== (a.expect ?? null)) return { refused: 'the chat has another lorebook by now' };
                if (a.name !== null && !a.back && !names().includes(a.name)) return { refused: 'there is no such lorebook' };
                s.link = a.name; s.save();
                return { ok: true };
            case 'loreEntries': return { chatId: s.open, entries: names().filter(n => n === s.link || n === 'Everywhere').flatMap(n => Object.values(read(n).entries).map(e => ({ book: n, uid: e.uid, comment: e.comment, keys: e.key, story: e.desktopStory ?? null }))), settings: {} };
            case 'version': return { version: s.version || '1.19.1', ...(s.filterList === undefined ? {} : { filterList: s.filterList }) };
            case 'lorebookFlush': return {};
            case 'lorebookReload': return {};
            case 'lorebookSave': write(a.name, a.data); return { ok: true };
            case 'lorebookDelete': fs.unlinkSync(bookFile(a.name)); return { ok: true };
            case 'lorebookEntry': {
                const d = read(a.name), at = Object.keys(d.entries).find(k => d.entries[k].uid === a.uid);
                if (a.expect && JSON.stringify(d.entries[at]) !== JSON.stringify(a.expect)) throw new Error('The entry changed meanwhile: nothing was written.');
                let uid = a.uid;
                if (a.op === 'add') { uid = Math.max(-1, ...Object.values(d.entries).map(e => e.uid)) + 1; d.entries[uid] = { uid, key: [], keysecondary: [], comment: '', content: '', constant: false, disable: false, order: 100, position: 0, ...a.values }; }
                if (a.op === 'set') { Object.assign(d.entries[at], a.values); for (const k of a.drop || []) delete d.entries[at][k]; }
                if (a.op === 'delete') delete d.entries[at];
                write(a.name, d);
                return { ok: true, uid };
            }
            default: throw new Error(`page ${name}`);
        }
    };
    const request = async (m, u, b) => { if (u.includes('users/me')) return { handle: 'default-user' }; if (u.includes('worldinfo/get')) return read(b.name); throw new Error(u); };
    s.api = { dir, changes: openJournal(dir), sillytavern: { folder: () => st, page, request, info: () => ({ running: true }) } };
    return s;
}
const stamp = async (s, p) => ({ ...p, why: 'x', shown: await apply.currentOf(s.api, p, { chatId: s.open }) });
const run = async (s, p) => apply.applyProposal(s.api, await stamp(s, p));
const only = s => { const n = s.link, e = Object.values(s.book(n).entries); assert.equal(e.length, 1); return e[0]; };

test('the first story: a lorebook of the chat\'s own, linked, one constant entry; Undo takes all of it back', async () => {
    const s = world(), chat = sha(s.file);
    const p = await stamp(s, { op: 'update_story', to: 39, text: 'Kit met Wren at the harbor.' });
    assert.deepEqual([p.shown.make, p.shown.covered, p.shown.current], [true, -1, '']);
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.ok(s.link && s.names().includes(s.link) && /Kit - 2026/.test(s.link), s.link);
    const e = only(s);
    assert.deepEqual([e.content, e.comment, e.constant, e.preventRecursion], ['Kit met Wren at the harbor.', 'Story so far (messages 0 to 39)', true, true]);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual([s.link, s.names()], [null, []]);
    assert.equal(sha(s.file), chat);
});

test('going on: added at the end, the title and what is covered move along; Undo is one step back', async () => {
    const s = world();
    await run(s, { op: 'update_story', to: 19, text: 'Part one.' });
    const r = await run(s, { op: 'update_story', to: 39, add: 'Part two.' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([only(s).content, only(s).comment], ['Part one.\n\nPart two.', 'Story so far (messages 0 to 39)']);
    assert.equal((await story.storyOf(s.api)).covered, 39);
    const book = s.link, u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual([only(s).content, s.link, (await story.storyOf(s.api)).covered], ['Part one.', book, 19]);
    // written anew, shorter
    await run(s, { op: 'update_story', to: 45, text: 'All of it, short.' });
    assert.equal(only(s).content, 'All of it, short.');
});

test('what is covered is known by the messages, not by their numbers', async () => {
    const s = world();
    await run(s, { op: 'update_story', to: 39, text: 'x y z' });
    s.chat.splice(3, 2); s.save();
    assert.equal((await story.storyOf(s.api)).covered, 37);
    // the last covered one is gone: the one before it counts
    s.chat.splice(37, 1); s.save();
    assert.equal((await story.storyOf(s.api)).covered, 36);
    // the marks are gone (a book that came back from a card): the title tells
    const d = s.book(s.link); delete Object.values(d.entries)[0].desktopStory; s.writeBook(s.link, d);
    const now = await story.storyOf(s.api);
    assert.deepEqual([now.covered, now.unsure], [39, true]);
    // a name changed everywhere in the chat: still the same messages
    const t = world();
    await run(t, { op: 'update_story', to: 39, text: 'x' });
    for (const m of t.chat) m.mes = m.mes.replace('tide', 'ebb');
    t.save();
    assert.equal((await story.storyOf(t.api)).covered, 39);
});

test('the chat has a lorebook already: the story goes there, nothing else in it changes', async () => {
    const s = world({ books: { Harbor: { 0: { uid: 0, key: ['mill'], comment: 'Mill', content: 'Old.' } } }, link: 'Harbor' });
    const file = sha(s.bookFile('Harbor')), r = await run(s, { op: 'update_story', to: 9, text: 'Begin.' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([s.link, Object.values(s.book('Harbor').entries).map(e => e.comment)], ['Harbor', ['Mill', 'Story so far (messages 0 to 9)']]);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.deepEqual([s.link, sha(s.bookFile('Harbor'))], ['Harbor', file]);
});

test('a lorebook of that name exists already; the linked one is gone', async () => {
    const s = world({ books: { 'Story - Kit - 2026': {} } });
    assert.equal((await run(s, { op: 'update_story', to: 9, text: 'Begin.' })).ok, true);
    assert.equal(s.names().length, 2);
    const t = world({ link: 'Deleted long ago' }), r = await run(t, { op: 'update_story', to: 9, text: 'Begin.' });
    assert.equal(r.ok, true, r.error);
    assert.ok(t.names().includes(t.link));
    await apply.undoChange(t.api, r.change);
    assert.equal(t.link, 'Deleted long ago');
});

test('refused: another chat open, covered already, changed since, too far, empty', async () => {
    const s = world(), p = await stamp(s, { op: 'update_story', to: 9, text: 'Begin.' });
    s.open = 'Other';
    assert.match((await apply.applyProposal(s.api, p)).error, /isn't open/);
    s.open = 'Kit - 2026';
    assert.equal((await apply.applyProposal(s.api, p)).ok, true);
    assert.match((await run(s, { op: 'update_story', to: 9, add: 'Again.' })).error, /covers messages up to 9 already/);
    assert.match((await run(s, { op: 'update_story', to: 99, add: 'More.' })).error, /wasn't checked/);
    assert.match(story.check(await story.storyOf(s.api), { to: 99, add: 'x' }, new Set()), /last message is 59/);
    const q = await stamp(s, { op: 'update_story', to: 20, add: 'More.' });
    const d = s.book(s.link); Object.values(d.entries)[0].content = 'Edited by hand.'; s.writeBook(s.link, d);
    assert.match((await apply.applyProposal(s.api, q)).error, /changed since/);
    assert.equal(only(s).content, 'Edited by hand.');
});

test('Undo after the user edited the story: both versions, the user picks; other entries in the made lorebook stay', async () => {
    const s = world(), r = await run(s, { op: 'update_story', to: 9, text: 'Begin.' });
    const d = s.book(s.link); Object.values(d.entries)[0].content = 'Mine now.'; d.entries[7] = { uid: 7, key: ['x'], comment: 'By hand', content: 'y' }; s.writeBook(s.link, d);
    let u = await apply.undoChange(s.api, r.change);
    assert.deepEqual(u.conflict, { current: 'Mine now.', before: '(no story)', after: 'Begin.' });
    u = await apply.undoChange(s.api, r.change, { choice: 'mine' });
    assert.equal(u.ok, true, u.error);
    assert.ok(s.link, 'the lorebook holds something of the user by now: it stays, and stays linked');
    assert.deepEqual(Object.values(s.book(s.link).entries).map(e => e.comment), ['By hand']);
});

test('what the model has to have read', () => {
    const chat = Array.from({ length: 50 }, (_, i) => ({ index: i, isSystem: i === 5, text: i === 6 ? '' : `x ${i}`, date: i }));
    const R = require('../../addons/copilot/replace.cjs'), read = (...r) => new Set(r.flatMap(([a, b]) => chat.slice(a, b + 1).map(R.markOf)));
    const of = covered => ({ chat, entry: covered < 0 ? null : { content: 'x' }, covered, from: 0 });
    const gap = (t, to, covered = -1) => story.unread(of(covered), { to }, t);
    assert.equal(gap(read([0, 4], [7, 20]), 20), null, 'hidden and empty ones don\'t count');
    assert.match(gap(read([0, 10]), 20), /haven't read messages 11 to 20[\s\S]*"to": 10/);
    assert.match(gap(read([30, 49]), 40), /haven't read messages 0 to 29/);
    assert.equal(gap(read([21, 40]), 40, 20), null);
    assert.equal(story.unread(of(-1), { to: 40, from: 30 }, read([30, 40])), null, 'a story that begins later');
});

test('the reply format, its words, and the guard', () => {
    const one = x => { const r = protocol.parse(JSON.stringify({ say: 's', proposals: [{ why: 'w', ...x }] })); return r.ok ? r.reply.proposals[0] : r.error; };
    assert.deepEqual(one({ op: 'update_story', to: '40', add: 'More.' }), { op: 'update_story', to: 40, add: 'More.', why: 'w' });
    assert.match(one({ op: 'update_story', to: 40 }), /either "add".*"text"/);
    assert.match(one({ op: 'update_story', to: 40, text: 'a', add: 'b' }), /either/);
    const c = text => ({ text, names: { characters: [], personas: [], presets: [], lorebooks: [] }, ticked: [], current: { chatId: 'c', messageCount: 200 }, made: {} });
    const p = { op: 'update_story', to: 120, text: 'x', shown: { chatId: 'c', covered: -1, need: Array.from({ length: 121 }, (_, i) => i) } };
    for (const t of ['Write the story so far', 'Continue the story so far with messages 0 to 120.', 'Summarize this chat so the AI remembers it', 'rangkum cerita ini', 'これまでのあらすじを書いて', '지금까지의 줄거리를 요약해줘', '总结到目前为止的故事']) assert.equal(guard.outside(p, c(t)), null, t);
    assert.ok(guard.outside(p, c('Is the greeting any good?')));
    assert.ok(guard.outside(p, c('Continue the story so far with messages 0 to 60.')), 'further than asked');
});

test('who knows it: SillyTavern\'s character filter, by avatar; tags in it stay', () => {
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png', 'kit 2.png']), { characterFilter: { isExclude: false, names: ['mira', 'kit 2'], tags: [] } });
    const e = { characterFilter: { isExclude: true, names: ['tam'], tags: ['t1'] } };
    assert.deepEqual([F.fromRaw('onlyFor', e), F.fromRaw('notFor', e), F.fromRaw('onlyFor', {})], [[], ['tam.png'], []]);
    assert.deepEqual(F.toRaw('notFor', ['tam.png', 'kit.png'], e).characterFilter, { isExclude: true, names: ['tam', 'kit'], tags: ['t1'] });
    assert.deepEqual(F.special({ ...e, position: 0 }), { notFor: ['tam.png'], alsoFiltered: '1 tag (excluded)' });
    assert.match(apply.entryValues({ content: 'x', onlyFor: ['a.png'], notFor: ['b.png'] }).error, /onlyFor.*notFor/);
    const list = [{ avatar: 'mira.png', name: 'Mira' }, { avatar: 'kit.png', name: 'Kit' }, { avatar: 'kit_2.png', name: 'Kit' }];
    assert.deepEqual(F.who(['Mira', 'kit.png'], list), { value: ['mira.png', 'kit.png'] });
    assert.match(F.who(['Kit'], list).problem, /2 characters are named "Kit"[^]*kit\.png, kit_2\.png/);
    assert.match(F.who(['Nobody'], list).problem, /no character "Nobody"/);
});

// ---- after the review ----
const open = (s, chatId, chat, link = s.link) => { s.files ??= {}; s.files[s.open] = { chat: s.chat, link: s.link }; Object.assign(s, { open: chatId, chat, link, file: path.join(path.dirname(s.file), `${chatId}.jsonl`) }); s.save(); };
const textOf = (s, n) => Object.values(s.book(n).entries).filter(e => e.desktopStory).map(e => e.content);

test('review: messages deleted between the card and Apply: only what was read is covered', async () => {
    const s = world(), p = await stamp(s, { op: 'update_story', to: 39, text: 'x' }), last = s.chat[39].mes;
    s.chat.splice(0, 10); s.save();
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    const st = await story.storyOf(s.api);
    assert.deepEqual([st.covered, s.chat[st.covered].mes, only(s).comment], [29, last, 'Story so far (messages 0 to 29)']);
    const q = await stamp(s, { op: 'update_story', to: 45, add: 'y' });
    s.chat.splice(45, 1); s.save();
    assert.match((await apply.applyProposal(s.api, q)).error, /changed since/);
});

test('review: a lorebook linked by hand to two chats: each gets its own story', async () => {
    const s = world({ books: { Shared: { 0: { uid: 0, key: ['mill'], comment: 'Mill', content: 'Old.' } } }, link: 'Shared' });
    await run(s, { op: 'update_story', to: 39, text: 'Story of A.' });
    open(s, 'Other chat', Array.from({ length: 30 }, (_, i) => ({ ...M(i + 500), mes: `Quite another ${i}.` })));
    const st = await story.storyOf(s.api);
    assert.deepEqual([st.entry, story.base(st).covered, st.shared.chat], [null, -1, 'Kit - 2026']);
    const p = await stamp(s, { op: 'update_story', to: 9, text: 'Story of B.' });
    assert.equal(p.shown.copyOf, 'Kit - 2026');
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([textOf(s, 'Shared'), textOf(s, s.link), s.link !== 'Shared'], [['Story of A.'], ['Story of B.'], true]);
    assert.ok(Object.values(s.book(s.link).entries).some(e => e.comment === 'Mill'), 'the other entries come along');
    const own = s.link, u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual([s.link, s.names().includes(own), textOf(s, 'Shared')], ['Shared', false, ['Story of A.']]);
});

test('review: a branch: the shared part is known, what comes after is its own', async () => {
    const s = world();
    await run(s, { op: 'update_story', to: 39, text: 'Main 0-39.' });
    const main = s.link, chat = s.chat;
    // taken at message 22: the story tells more than happened here
    open(s, 'Branch #1', [...copy(chat.slice(0, 23)), ...Array.from({ length: 20 }, (_, i) => ({ ...M(i + 700), mes: `Branch ${i}.` }))]);
    let st = await story.storyOf(s.api);
    assert.deepEqual([story.base(st).covered, st.shared.beyond], [20, true]);
    assert.match(story.tell(st), /branched off: messages 0 to 20 are the same[\s\S]*did NOT happen here/);
    assert.match((await run(s, { op: 'update_story', to: 35, add: 'More.' })).error, /branched off[\s\S]*"text"/);
    let r = await run(s, { op: 'update_story', to: 35, text: 'Branch 0-35.' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([textOf(s, main), textOf(s, s.link)], [['Main 0-39.'], ['Branch 0-35.']]);
    // taken only a little before the story's end: it still tells more than happened here
    open(s, 'Branch #3', copy(chat.slice(0, 37)), main);
    st = await story.storyOf(s.api);
    assert.deepEqual([story.base(st).covered, st.shared.beyond], [36, true]);
    // taken after the story: it goes on from there, and the main chat keeps its own
    open(s, 'Branch #2', copy(chat.slice(0, 50)), main);
    r = await run(s, { op: 'update_story', to: 45, add: 'Branch 40-45.' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([textOf(s, main), textOf(s, s.link)], [['Main 0-39.'], ['Main 0-39.\n\nBranch 40-45.']]);
});

test('review: Undo of the first story while a branch uses the lorebook: the lorebook stays', async () => {
    const s = world(), r = await run(s, { op: 'update_story', to: 39, text: 'Main.' }), book = s.link, chat = s.chat;
    open(s, 'Branch #1', copy(chat)); open(s, 'Kit - 2026', chat, book);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.match(u.note, /Branch #1/);
    assert.deepEqual([s.link, s.names()], [null, [book]]);
});

test('review: the chat\'s old link pointed to nothing: Undo still works', async () => {
    const s = world({ link: 'Deleted long ago' }), r = await run(s, { op: 'update_story', to: 9, text: 'x' });
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual([s.link, s.names()], ['Deleted long ago', []]);
});

test('review: the chat or the lorebook got another name, or the chat is gone: Undo finds its way', async () => {
    // the chat renamed
    let s = world(), r = await run(s, { op: 'update_story', to: 9, text: 'x' }), old = s.file;
    s.open = 'New name'; s.file = path.join(path.dirname(old), 'New name.jsonl'); fs.unlinkSync(old); s.save();
    assert.equal((await story.storyOf(s.api)).covered, 9, 'still its own story');
    let u = await apply.undoChange(s.api, r.change);
    assert.ok(u.ok && s.link === null && !s.names().length, JSON.stringify(u));
    // the chat deleted, another one open
    s = world(); r = await run(s, { op: 'update_story', to: 9, text: 'x' }); fs.unlinkSync(s.file);
    Object.assign(s, { open: 'Other', link: null, file: path.join(path.dirname(s.file), 'Other.jsonl') }); s.save();
    u = await apply.undoChange(s.api, r.change);
    assert.ok(u.ok && /stays, without the story/.test(u.note), JSON.stringify(u));
    assert.deepEqual(textOf(s, s.names()[0]), []);
    // the lorebook renamed
    s = world(); await run(s, { op: 'update_story', to: 9, text: 'First.' }); r = await run(s, { op: 'update_story', to: 19, add: 'Second.' });
    fs.renameSync(s.bookFile(s.link), s.bookFile('My story')); s.link = 'My story'; s.save();
    u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual(textOf(s, 'My story'), ['First.']);
});

test('review: the page was reloaded while it was written: Undo knows the entry by its text', async () => {
    const s = world(), r = await run(s, { op: 'update_story', to: 9, text: 'x y' });
    r.change.target.uid = null;
    const u = await apply.undoChange(s.api, r.change);
    assert.ok(u.ok && !s.names().length && s.link === null, JSON.stringify(u));
});

test('review: a switched off story is no story: said, and on again with the change; Undo puts the switch back', async () => {
    const s = world();
    await run(s, { op: 'update_story', to: 9, text: 'x' });
    const d = s.book(s.link); Object.assign(Object.values(d.entries)[0], { disable: true }); s.writeBook(s.link, d);
    assert.match(story.tell(await story.storyOf(s.api)), /switched off/);
    const p = await stamp(s, { op: 'update_story', to: 19, add: 'y' });
    assert.equal(p.shown.off, true);
    const r = await apply.applyProposal(s.api, p);
    assert.deepEqual([only(s).disable, only(s).constant], [false, true]);
    await apply.undoChange(s.api, r.change);
    assert.equal(only(s).disable, true);
});

test('review: written anew it can\'t cover less; twins don\'t move the place', async () => {
    const s = world();
    s.chat[19] = { ...M(19), mes: '*nods*', send_date: 'x' }; s.chat[50] = { ...s.chat[19] }; s.save();
    await run(s, { op: 'update_story', to: 19, text: 'x' });
    assert.equal((await story.storyOf(s.api)).covered, 19);
    assert.match((await run(s, { op: 'update_story', to: 9, text: 'short' })).error, /at least that far/);
});

test('review: filters: an empty second one does nothing; the other kind is named before it is replaced', async () => {
    assert.deepEqual(apply.entryValues({ content: 'x', onlyFor: ['mira.png'], notFor: [] }).values.characterFilter, { isExclude: false, names: ['mira'], tags: [] });
    assert.deepEqual(apply.entryValues({ content: 'x', notFor: [], onlyFor: [] }).values.characterFilter, undefined);
    const s = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y', characterFilter: { isExclude: false, names: ['mira'], tags: ['t'] } } } } });
    const shown = await apply.currentOf(s.api, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'notFor', set: ['tam.png'] });
    assert.deepEqual([shown.current, shown.replaces], [[], 'only for mira.png, and characters with certain tags']);
});

test('review: the words for a story', () => {
    const c = text => ({ text, names: { characters: [], personas: [], presets: [], lorebooks: [] }, ticked: [], current: { chatId: 'c', messageCount: 200 }, made: {} });
    const p = { op: 'update_story', to: 60, text: 'x', shown: { chatId: 'c', covered: 40, need: Array.from({ length: 20 }, (_, i) => 41 + i).filter(i => i > 45) } };
    for (const t of ['Write down what happened so far so the AI keeps it', 'lanjutkan ceritanya', 'ringkaskan chat ini', 'supaya AI tidak lupa chat ini', 'supaya AI mengingat chat ini', 'この会話を記憶して', '让AI记得之前发生的事', '讓AI記得之前的對話', '까먹지 않게 해줘', 'Continue the story so far with messages 46 to 60.']) assert.equal(guard.outside(p, c(t)), null, t);
    for (const t of ['Why did she forget the letter?', 'Does the story make sense?', 'Make the greeting fit the story better', 'Apakah cerita ini bagus?', '프리셋 정리해줘', 'カードをまとめて直して', '这个故事怎么样？']) assert.ok(guard.outside(p, c(t)), t);
});

// ---- SillyTavern 1.20: the filter is a list of rules (characters, tags, personas; one of, required, excluded) ----
const RULES = [{ type: 'character', name: 'mira', state: 'oneOf' }, { type: 'character', name: 'tam', state: 'excluded' }, { type: 'tag', name: 't1', state: 'required' }, { type: 'persona', name: 'me.png', state: 'excluded' }];
test('1.20: the filter is read, and only the characters in it change', () => {
    const e = { characterFilter: RULES };
    assert.deepEqual([F.fromRaw('onlyFor', e), F.fromRaw('notFor', e), F.fromRaw('onlyFor', { characterFilter: [] })], [['mira.png'], ['tam.png'], []]);
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png', 'kit.png'], e).characterFilter, [...RULES, { type: 'character', name: 'kit', state: 'oneOf' }]);
    assert.deepEqual(F.toRaw('onlyFor', [], e).characterFilter, RULES.slice(1), 'tags, personas and the excluded ones stay');
    assert.deepEqual(F.toRaw('notFor', ['mira.png'], e).characterFilter, [RULES[2], RULES[3], { type: 'character', name: 'mira', state: 'excluded' }], 'nobody is in it twice');
    const must = { characterFilter: [{ type: 'character', name: 'mira', state: 'required' }] };
    assert.deepEqual([F.fromRaw('onlyFor', must), F.toRaw('onlyFor', ['mira.png'], must).characterFilter], [['mira.png'], must.characterFilter]);
    assert.deepEqual(F.otherFilter('notFor', e), { keeps: 'only for mira.png, 1 tag (required), persona me.png (excluded)' }, 'nothing is replaced');
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png'], null, true).characterFilter, [RULES[0]]);
    // (an array from before the names of the states)
    assert.deepEqual(F.fromRaw('notFor', { characterFilter: [{ type: 'character', name: 'mira', exclude: true }] }), ['mira.png']);
    const s = F.special({ ...e, position: 0 });
    assert.deepEqual([s.onlyFor, s.notFor], [['mira.png'], ['tam.png']]);
    assert.match(s.alsoFiltered, /1 tag \(required\).*persona me\.png \(excluded\)/);
});

test('1.20: changed and undone in a book, the other rules as they were; a new entry in the new form', async () => {
    const s = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y', characterFilter: structuredClone(RULES) } } } });
    s.version = '1.20.1';
    const p = { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'onlyFor', set: ['mira.png', 'kit.png'] };
    const shown = await apply.currentOf(s.api, p);
    assert.deepEqual([shown.current, shown.replaces], [['mira.png'], undefined]);
    const r = await run(s, p);
    assert.ok(r.ok, r.error);
    assert.deepEqual(s.book('Harbor').entries[0].characterFilter, [...RULES, { type: 'character', name: 'kit', state: 'oneOf' }]);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual(s.book('Harbor').entries[0].characterFilter, RULES);
    // no filter yet: 1.20 gets the new form, 1.19 the old one
    for (const [version, want] of [['1.20.0', [{ type: 'character', name: 'kit', state: 'oneOf' }]], ['1.19.1', { isExclude: false, names: ['kit'], tags: [] }]]) {
        const w = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y' } } } });
        w.version = version;
        const ok = await run(w, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'onlyFor', set: ['kit.png'] });
        assert.ok(ok.ok, ok.error);
        assert.deepEqual(w.book('Harbor').entries[0].characterFilter, want, version);
        const add = await run(w, { op: 'add_lorebook_entry', book: 'Harbor', entry: { comment: 'N', keys: ['n'], content: 'z', onlyFor: ['kit.png'] } });
        assert.ok(add.ok, add.error);
        assert.deepEqual(Object.values(w.book('Harbor').entries).at(-1).characterFilter, want, version);
    }
    assert.deepEqual(apply.entryValues({ content: 'x', onlyFor: ['mira.png'] }, true).values.characterFilter, [RULES[0]]);
});

// ---- review of Batch 20: the filter ----
const R = (type, name, state) => ({ type, name, state });
test('1.20, a book from before: what the old filter said stays (tags with names were a must)', async () => {
    const old = { characterFilter: { isExclude: false, names: ['mira'], tags: ['t1'] } };
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png', 'kit.png'], old, true).characterFilter, [R('character', 'mira', 'oneOf'), R('tag', 't1', 'required'), R('character', 'kit', 'oneOf')]);
    assert.deepEqual(F.toRaw('onlyFor', ['kit.png'], { characterFilter: { isExclude: false, names: [], tags: ['t1'] } }, true).characterFilter, [R('tag', 't1', 'oneOf'), R('character', 'kit', 'oneOf')]);
    assert.deepEqual(F.toRaw('notFor', ['kit.png'], { characterFilter: { isExclude: true, names: ['tam'], tags: ['t2'] } }, true).characterFilter, [R('tag', 't2', 'excluded'), R('character', 'kit', 'excluded')]);
    const s = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y', ...old } } } });
    s.version = '1.20.1';
    const p = { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'onlyFor', set: ['mira.png', 'kit.png'] }, shown = await apply.currentOf(s.api, p);
    assert.deepEqual([shown.current, shown.replaces, shown.keeps], [['mira.png'], undefined, '1 tag (required)']);
    assert.ok((await run(s, p)).ok);
    assert.equal(s.book('Harbor').entries[0].characterFilter.length, 3);
});

test('1.20: "only for A and B" is never "A and B at once"; who changes sides is said', async () => {
    const must = { characterFilter: [R('character', 'mira', 'required'), R('tag', 't1', 'required')] };
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png', 'kit.png'], must).characterFilter, [R('character', 'mira', 'oneOf'), R('tag', 't1', 'required'), R('character', 'kit', 'oneOf')]);
    assert.deepEqual(F.toRaw('onlyFor', ['mira.png'], must).characterFilter, must.characterFilter, 'one alone stays as it is');
    const only = { characterFilter: [R('character', 'mira', 'oneOf'), R('persona', 'me.png', 'required')] };
    assert.deepEqual(F.otherFilter('notFor', only, true, ['mira.png']), { keeps: 'persona me.png (required)', moves: 'mira.png' });
    assert.deepEqual(F.otherFilter('notFor', only, true, ['kit.png']), { keeps: 'only for mira.png, persona me.png (required)' });
    assert.deepEqual(F.otherFilter('onlyFor', only, true, ['kit.png']), { keeps: 'persona me.png (required)' });
});

test('1.20: undo of what was changed before the update is no conflict; the page says which form it keeps', async () => {
    const s = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y', characterFilter: { isExclude: false, names: ['mira'], tags: [] } } } } });
    const a = await run(s, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'onlyFor', set: ['mira.png', 'kit.png'] }), b = await run(s, { op: 'add_lorebook_entry', book: 'Harbor', entry: { comment: 'N', keys: ['n'], content: 'z' } });
    assert.ok(a.ok && b.ok);
    // SillyTavern 1.20 opens the book: every filter in the new form
    const d = s.book('Harbor');
    for (const e of Object.values(d.entries)) e.characterFilter = e.characterFilter ? e.characterFilter.names.map(n => R('character', n, 'oneOf')) : [];
    s.writeBook('Harbor', d);
    s.version = '1.20.1';
    for (const r of [b, a]) { const u = await apply.undoChange(s.api, r.change); assert.equal(u.ok, true, JSON.stringify(u)); }
    assert.deepEqual(Object.keys(s.book('Harbor').entries), ['0']);
    // a build that keeps the list already, whatever its number says
    const w = world({ books: { Harbor: { 0: { uid: 0, key: ['x'], comment: 'S', content: 'y' } } } });
    w.version = '1.19.1'; w.filterList = true;
    assert.ok((await run(w, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'notFor', set: ['kit.png'] })).ok);
    assert.deepEqual(w.book('Harbor').entries[0].characterFilter, [R('character', 'kit', 'excluded')]);
});

test('the model reads the filter: SillyTavern gives it, old and new form', async () => {
    const { FUNCTIONS } = await import('../../stpage.js'), material = require('../../addons/copilot/material.cjs');
    assert.match(/raw: Object\.fromEntries\(\[[^\]]+\]/.exec(FUNCTIONS.lorebook)[0], /'characterFilter'/);
    const say = cf => material.lorebook({ name: 'b', entries: [{ uid: 1, keys: ['a'], content: 'x', raw: { characterFilter: cf } }] });
    assert.match(say([R('character', 'mira', 'oneOf'), R('tag', 't', 'excluded')]), /onlyFor: .*mira\.png.*alsoFiltered: .*1 tag \(excluded\)/);
    assert.match(say({ isExclude: true, names: ['tam'], tags: ['a', 'b'] }), /notFor: .*tam\.png.*alsoFiltered: .*2 tags \(excluded\)/);
});
