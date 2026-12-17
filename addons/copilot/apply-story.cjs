// Co-pilot: the story so far of the open chat. It is one lorebook entry that is
// always sent, in the lorebook linked to this chat (a story in the character's
// lorebook would show up in every other chat with them). The model gives the
// text and how far it goes; the app finds the entry, or makes it, with the
// chat's lorebook when there is none.
//
// What it covers is known by the covered messages themselves, kept in the
// entry ("desktopStory", which SillyTavern leaves alone), not by their number:
// messages get deleted and inserted. The title names the range for people, and
// is the fallback for an entry written by hand.
//
// A branch of a chat is linked to the same lorebook, and a story is always
// sent: two chats in one lorebook would tell each other's story. So a chat that
// finds another chat's story there gets a copy of the lorebook of its own with
// its first change.
'use strict';
const fs = require('fs');
const path = require('path');
const { RESERVED, BAD_NAME, CHANGED, fail, hashNow, fold, handleOf, written } = require('./apply-util.cjs');
const chats = require('./apply-chat.cjs');
const R = require('./replace.cjs');

const OPS = new Set(['update_story']);
const LAST = 8, EVERY = 10; // covered messages kept to find the place again: the last ones, and every tenth
const MAX_TEXT = 30000;     // characters of a story
const RECENT = 20;          // the newest messages: the AI gets those anyway
const TITLED = /\bstory so far\b[^\d]*(\d+)\s*(?:to|-|–)\s*(\d+)/i;
const title = (from, to) => `Story so far (messages ${from} to ${to})`;

const bookNow = (api, name) => api.sillytavern.request('POST', '/api/worldinfo/get', { name });
const entries = data => Object.values(data?.entries || {}).filter(Boolean);
const entryOf = (data, uid) => entries(data).find(e => e.uid === uid) || null;
const isOff = e => !!e.disable || !e.constant;

// A message as it can be found again: as it is, and by who wrote it when (the
// text may be edited, or a name in it changed everywhere).
const markOf = m => [m.index, R.markOf(m), m.date == null ? null : R.mark(JSON.stringify([m.date, m.name, !!m.isUser]))];
function finder(chat) {
    const full = new Map(), who = new Map(), put = (map, k, i) => { if (k != null) map.set(k, [...(map.get(k) || []), i]); };
    for (const m of chat) { const [i, a, b] = markOf(m); put(full, a, i); put(who, b, i); }
    // (of several that say the same, the one nearest to where it was; by date only when it is the only one)
    return ([i, a, b]) => { const l = full.get(a) || (who.get(b)?.length === 1 ? who.get(b) : null); return l ? l.reduce((x, y) => (Math.abs(y - i) < Math.abs(x - i) ? y : x)) : null; };
}
const marksOf = (chat, to) => chat.filter(m => m.index <= to && (m.index > to - LAST || m.index % EVERY === 0)).map(markOf);

// How far an entry's story goes in this chat. last: the very end of it was
// found (else it tells more than this chat has, or its end was deleted).
function place(entry, chat, find) {
    const s = entry.desktopStory;
    if (s?.marks?.length) {
        for (let k = s.marks.length - 1; k >= 0; k--) { const at = find(s.marks[k]); if (at !== null) return { covered: at, from: s.from || 0, unsure: false, last: k === s.marks.length - 1 }; }
        return { covered: -1, from: s.from || 0, unsure: true, last: false, to: s.to };
    }
    const told = String(entry.comment || '').match(TITLED);
    return { covered: told ? Math.min(Number(told[2]), chat.length - 1) : -1, from: told ? Number(told[1]) : 0, unsure: true, last: true };
}

// Is a chat of this name still there, next to the open one?
async function chatThere(api, st, name) {
    if (!st.file || !name) return false;
    return fs.existsSync(path.join(api.sillytavern.folder(), 'data', await handleOf(api), path.dirname(st.file), `${name}.jsonl`));
}

// The story of the open chat as it is now.
// → { chatId, chat, link: { name, exists }, entry (or null), book, covered, from,
//     unsure, off, shared: { chat, entry, beyond } (another chat's story in the linked lorebook) }
async function storyOf(api) {
    const page = (n, a) => api.sillytavern.page(n, a), link = await page('chatLorebook', {});
    if (!link.chatId) throw new Error('No chat is open.');
    const chat = await chats.readAll(api), find = finder(chat), st = await page('chatState', { indexes: [] });
    const own = [], none = { entry: null, book: null, covered: -1, from: 0, unsure: false, off: false };
    let shared = null;
    if (link.exists) {
        for (const e of entries(await bookNow(api, link.name))) {
            if (!e.desktopStory && !TITLED.test(String(e.comment || ''))) continue;
            const at = place(e, chat, find), wrote = e.desktopStory?.chat;
            // (a renamed chat: the old name is gone, and the messages are its own)
            if (wrote && wrote !== link.chatId && await chatThere(api, st, wrote)) { shared ??= { chat: wrote, entry: e, beyond: !at.last, covered: at.covered, from: at.from }; continue; }
            if (wrote && wrote !== link.chatId && at.covered < 0) continue;
            own.push({ entry: e, book: link.name, ...at, covered: at.covered < 0 && wrote === link.chatId ? Math.min(at.to ?? -1, chat.length - 1) : at.covered });
        }
    }
    // (moved to another lorebook by hand: only when it surely is this chat's)
    if (!own.length && !shared) {
        const list = (await page('loreEntries', {})).entries;
        for (const book of new Set(list.filter(e => e.story?.chat === link.chatId && e.book !== link.name).map(e => e.book))) {
            for (const e of entries(await bookNow(api, book))) if (e.desktopStory?.chat === link.chatId) { const at = place(e, chat, find); if (at.covered >= 0) own.push({ entry: e, book, ...at }); }
        }
    }
    own.sort((a, b) => b.covered - a.covered);
    const it = own[0];
    return { chatId: link.chatId, chat, find, file: st.file, link: { name: link.name || null, exists: !!link.exists }, ...(it ? { ...it, off: isOff(it.entry) } : none), shared: it ? null : shared };
}
// Where the next part begins, and what there is to go on from: the chat's own
// story, or the shared part of the story of the chat it branched off.
const base = s => (s.entry ? { covered: s.covered, from: s.from, text: String(s.entry.content || ''), anew: false }
    : s.shared ? { covered: s.shared.covered, from: s.shared.covered < 0 ? 0 : s.shared.from, text: s.shared.covered < 0 || s.shared.beyond ? '' : String(s.shared.entry.content || ''), anew: s.shared.beyond }
        : { covered: -1, from: 0, text: '', anew: false });

const needed = (s, p) => { const b = base(s), start = b.covered >= 0 ? b.covered + 1 : p.from ?? 0; return s.chat.filter(m => m.index >= start && m.index <= p.to && !m.isSystem && String(m.text).trim()); };
// What keeps a story from going as far as it says (null: nothing). read: marks
// (replace.cjs markOf) of the messages the model was really given.
function unread(s, p, read) {
    const need = needed(s, p), miss = need.filter(m => !read.has(R.markOf(m)));
    if (!miss.length) return null;
    const first = miss[0].index, good = need.filter(m => m.index < first).at(-1)?.index;
    return `you haven't read messages ${first} to ${miss.at(-1).index}: read them first (read_messages; a search doesn't count)${good === undefined ? '' : `, or set "to": ${good}`}`;
}
function outOfRange(s, p) {
    const b = base(s);
    if (p.to > s.chat.length - 1) return `the chat's last message is ${s.chat.length - 1}`;
    if (p.from != null && p.from > p.to) return '"from" comes after "to"';
    if ('text' in p ? p.to < b.covered : p.to <= b.covered) return 'text' in p ? `the story covers messages up to ${b.covered} already: written anew it has to go at least that far` : `the story covers messages up to ${b.covered} already`;
    if (b.anew && !('text' in p)) return `this chat branched off "${s.shared.chat}", whose story goes on differently: write this chat's own with "text"`;
    return null;
}
const check = (s, p, read) => outOfRange(s, p) || unread(s, p, read);
const result = (p, current) => ('text' in p ? p.text.trim() : [String(current || '').trimEnd(), p.add.trim()].filter(Boolean).join('\n\n'));

// For the card. Another chat than the one the model read: only its name, so Apply refuses.
async function currentOf(api, p, turn = {}) {
    const s = await storyOf(api);
    if (turn.chatId && s.chatId !== turn.chatId) return { chatId: turn.chatId };
    const b = base(s), end = s.chat[p.to];
    return { chatId: s.chatId, book: s.book || (s.link.exists ? s.link.name : null), uid: s.entry?.uid ?? null, make: !s.book && !s.link.exists, ...(s.shared ? { copyOf: s.shared.chat } : {}), ...(s.off ? { off: true } : {}),
        covered: b.covered, from: s.entry || b.covered >= 0 ? b.from : p.from ?? 0, current: b.text,
        // (which message "to" is, and the messages it is about: hidden and empty ones don't count)
        ...(end ? { end: markOf(end) } : {}), need: needed(s, p).map(m => m.index) };
}

// A name for the chat's own lorebook. (A file name may have 255 bytes.)
function bookName(chatId, taken) {
    let name = `Story - ${chatId}`.replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]/gu, '').replace(/\s+/g, ' ').slice(0, 100);
    while (Buffer.byteLength(name) > 180) name = [...name].slice(0, -1).join('');
    name = name.replace(/[. ]+$/, '').trim();
    if (!name || RESERVED.test(name) || BAD_NAME.test(name)) name = 'Story so far';
    const has = new Set(taken.map(fold));
    for (let i = 1; ; i++) { const n = i === 1 ? name : `${name} (${i})`; if (!has.has(fold(n))) return n; }
}

async function applyStory(api, p) {
    const b = await chats.reach(api, p);
    if (b.error) return fail(b.error);
    if (!p.shown || !('covered' in p.shown) || !p.shown.end) return fail('This card wasn\'t checked against the chat when it was made: ask the co-pilot again with the chat open.');
    const s = await storyOf(api);
    if (s.chatId !== p.shown.chatId) return fail(chats.NOT_OPEN);
    // (messages may have come or gone since: "to" is the message it was then)
    const to = s.find(p.shown.end), now = base(s);
    if (to === null || now.text !== p.shown.current || (s.entry?.uid ?? null) !== p.shown.uid || (s.shared?.chat ?? null) !== (p.shown.copyOf ?? null)) return fail(CHANGED);
    const bad = outOfRange(s, { ...p, to });
    if (bad) return fail(`Can't apply: ${bad}.`);
    const content = result(p, now.text), page = (n, a) => api.sillytavern.page(n, a);
    if (!content) return fail('The story can\'t be empty.');
    if (content.length > MAX_TEXT) return fail(`The story gets too long (${content.length.toLocaleString('en-US')} characters; at most ${MAX_TEXT.toLocaleString('en-US')}, and it is sent with every reply): have it written shorter.`);
    const from = s.entry || now.covered >= 0 ? now.from : p.from ?? 0;
    const values = { content, comment: title(from, to), desktopStory: { chat: s.chatId, from, to, marks: marksOf(s.chat, to) }, ...(s.off ? { disable: false, constant: true } : {}) };
    // (a new entry: always sent, in front when there isn't room for all, and its
    // words fire no other entries: it names everybody)
    const fresh = { ...values, constant: true, selective: true, order: 900, position: 1, preventRecursion: true, excludeRecursion: true };
    const folder = api.sillytavern.folder(), h = await handleOf(api), how = s.entry ? 'set' : s.shared ? 'copy' : s.link.exists ? 'add' : 'make', own = how === 'make' || how === 'copy';
    const book = s.book || (own ? bookName(s.chatId, (await page('lists')).lorebooks || []) : s.link.name), rel = `data/${h}/worlds/${book}.json`;
    if (!fs.existsSync(own ? path.dirname(path.join(folder, rel)) : path.join(folder, rel))) return fail('This SillyTavern\'s lorebooks aren\'t in its data folder, so no copy could be kept: nothing was written.');
    if (how !== 'make') await page('lorebookFlush');
    const target = { chatId: s.chatId, book, uid: s.entry?.uid ?? null };
    const journal = await api.changes.record({ folder, kind: 'story', target, before: { entry: s.entry, link: s.link.name, how }, after: { content, comment: values.comment }, files: [rel, b.rel] });
    const change = { journal, op: p.op, target, file: rel };
    const r = await written(api, journal, change, async () => {
        if (own) {
            // (the copy: everything of the shared lorebook but the stories of other chats)
            const data = how === 'copy' ? await bookNow(api, s.link.name) : { entries: {} };
            if (how === 'copy') data.entries = Object.fromEntries(Object.entries(data.entries).filter(([, e]) => !e?.desktopStory));
            await page('lorebookSave', { name: book, data });
            const l = await page('chatLorebook', { chatId: s.chatId, name: book, expect: s.link.name });
            if (l?.refused) throw new Error(`The new lorebook couldn't be linked to the chat: ${l.refused}. Undo takes it away again.`);
        }
        const w = await page('lorebookEntry', s.entry ? { name: book, op: 'set', uid: s.entry.uid, values, expect: s.entry } : { name: book, op: 'add', values: fresh });
        if (!s.entry) target.uid = w?.uid ?? null;
    }, async () => {
        const is = entryOf(await bookNow(api, book), target.uid);
        return is && is.content === content && is.comment === values.comment ? null : 'SillyTavern saved something else than proposed. Undo puts the story back.';
    });
    return r.ok ? { ...r, note: `Covers messages ${from} to ${to}.${how === 'make' ? ` Kept in a new lorebook of this chat, "${book}".` : how === 'copy' ? ` This chat has its own copy of the lorebook now, "${book}".` : ''}` } : r;
}

// Lorebook files with this story in them (it may have been renamed).
function booksWith(dir, content) {
    const text = JSON.stringify(content), out = [];
    try { for (const f of fs.readdirSync(dir)) if (/\.json$/i.test(f) && fs.readFileSync(path.join(dir, f), 'utf8').includes(text)) out.push(f.replace(/\.json$/i, '')); } catch { /* none */ }
    return out;
}
// Other chats in the same folder that are linked to a lorebook (branches).
function linkedChats(file, book) {
    const text = `"world_info":${JSON.stringify(book)}`, out = [];
    try {
        for (const f of fs.readdirSync(path.dirname(file))) {
            if (!/\.jsonl$/i.test(f) || f === path.basename(file)) continue;
            const fd = fs.openSync(path.join(path.dirname(file), f), 'r'), buf = Buffer.alloc(65536);
            try { const n = fs.readSync(fd, buf, 0, buf.length, 0); if (buf.toString('utf8', 0, n).split('\n')[0].includes(text)) out.push(f.replace(/\.jsonl$/i, '')); } finally { fs.closeSync(fd); }
        }
    } catch { /* the folder is gone */ }
    return out;
}

async function undoStory(api, change, e, { choice } = {}) {
    if (choice === 'file') return fail('Put back just the story: the lorebook holds other entries too.');
    const page = (n, a) => api.sillytavern.page(n, a), t = { ...e.target, ...change.target }, { entry: was, how } = e.before, [f, chatFile] = e.files, own = how === 'make' || how === 'copy';
    const link = await page('chatLorebook', {});
    let book = t.book;
    if (!fs.existsSync(f.path)) {
        const [other] = booksWith(path.dirname(f.path), e.after.content);
        if (!other) {
            if (own && link.name === t.book && link.chatId) await page('chatLorebook', { chatId: link.chatId, name: e.before.link, expect: t.book, back: true });
            return { ok: true, how: 'gone already', note: 'The lorebook isn\'t there any more, and no other one has this story.' };
        }
        book = other;
    }
    // Is it the chat the lorebook was made for? (It may have another name by now.)
    const here = !!link.chatId && (link.chatId === t.chatId || link.name === book), away = own && !here;
    if (away && chatFile && fs.existsSync(chatFile.path)) return fail(chats.NOT_OPEN);
    let file = null; // (the chat's file now)
    if (own && here) {
        const b = await chats.reach(api, { shown: { chatId: link.chatId } });
        if (b.error) return fail(b.error);
        file = path.join(api.sillytavern.folder(), b.rel);
    }
    await page('lorebookFlush');
    const asLeft = book === t.book && e.finished && hashNow(f.path) === f.afterSha256;
    if (!own && !choice && asLeft) {
        await api.changes.restoreFile(change.journal, f.path, { force: true });
        await page('lorebookReload', { name: book });
        return { ok: true, how: 'file' };
    }
    const data = await bookNow(api, book);
    // (the app closed, or the page was reloaded, while it was written: the entry is known by its text)
    const it = t.uid != null ? entryOf(data, t.uid) : entries(data).find(x => x.content === e.after.content && x.desktopStory) || null;
    const before = was ? was.content : '(no story)';
    if (!it && was) return { conflict: { current: '(the entry was deleted)', before, after: e.after.content }, noMine: true };
    if (it && (it.content !== e.after.content || it.comment !== e.after.comment) && choice !== 'mine') return { conflict: { current: it.content, before, after: e.after.content } };
    if (was) {
        const keys = ['content', 'comment', 'desktopStory', 'disable', 'constant'];
        await page('lorebookEntry', { name: book, op: 'set', uid: it.uid, values: Object.fromEntries(keys.filter(k => was[k] !== undefined).map(k => [k, was[k]])), drop: keys.filter(k => was[k] === undefined && it[k] !== undefined), expect: it });
        return { ok: true, how: 'item' };
    }
    const takeOut = async () => { if (it) await page('lorebookEntry', { name: book, op: 'delete', uid: it.uid, expect: it }); };
    if (!own) { await takeOut(); return { ok: true, how: 'item' }; }
    const rest = entries(data).filter(x => x !== it).length, changed = how === 'copy' ? !asLeft : rest > 0;
    if (away) { await takeOut(); return { ok: true, how: 'item', note: `The chat it was made for isn't there under that name any more, so the lorebook "${book}" stays, without the story.` }; }
    // Other entries in it by now: they are the user's, so it stays, linked.
    if (changed) { await takeOut(); return { ok: true, how: 'item', note: `The lorebook "${book}" was changed since, so it stays; only the story is taken out.` }; }
    const others = linkedChats(file, book);
    const l = link.name === book ? await page('chatLorebook', { chatId: link.chatId, name: e.before.link, expect: book, back: true }) : null;
    if (l?.refused) return fail(`Couldn't take the link to the lorebook away: ${l.refused}.`);
    if (others.length) return { ok: true, how: 'item', note: `This chat isn't linked to "${book}" any more. The lorebook stays, because ${others.length === 1 ? `the chat "${others[0]}" uses` : `${others.length} other chats use`} it too.` };
    await page('lorebookDelete', { name: book });
    return { ok: true, how: 'item' };
}

// For the lookup: the story, what it covers, and what comes next. lost: the
// messages the newest reply no longer got (null: not known).
const HOW = k => `the change, with the text in it and not in "say": {"op": "update_story", "to": <the last message you read>, "${k}": "...", "why": "..."}`;
function tell(s, lost = null) {
    const n = s.chat.length, b = base(s), out = [];
    if (!n) return 'The chat is empty.';
    const gone = lost?.length ? `The AI no longer gets messages ${lost[0]} to ${lost.at(-1)}.` : '';
    if (!s.entry && !s.shared) {
        out.push(`This chat has no story so far yet. It has ${n} messages (0 to ${n - 1}).`);
        if (gone) out.push(gone);
        out.push(`To write it: read_messages from 0 on (as far as the user said), then ${HOW('text')}. The newest ${RECENT} don't have to be in it: the AI gets them anyway.`);
        return out.join('\n');
    }
    if (s.shared) {
        out.push(`This chat has no story of its own yet. Its lorebook holds the story of the chat "${s.shared.chat}"${b.covered >= 0 ? `, which this one branched off: messages 0 to ${b.covered} are the same` : ', which has other messages'}. With the first change this chat gets its own copy of the lorebook.`);
        if (b.covered >= 0) out.push(`That story${b.anew ? ` goes on after message ${b.covered} with things that did NOT happen here` : ''}:`, String(s.shared.entry.content || ''), '');
        out.push(b.covered < 0 || b.anew ? `To write it: read_messages from ${b.covered + 1} on, then ${HOW('text')}: only what happened in this chat.` : `To go on: read_messages from ${b.covered + 1}, then ${HOW('add')}.`);
        return out.join('\n');
    }
    out.push(`The story so far covers messages ${s.from} to ${s.covered}${s.unsure ? ' (by its title: its messages were changed or deleted since)' : ''}. It is entry ${s.entry.uid} of the lorebook ${s.book}:`, String(s.entry.content || ''), '');
    if (s.off) out.push('This entry is switched off (or not constant) now, so the AI does NOT get it. The next change switches it on again: tell the user.');
    out.push(s.covered < n - 1 ? `Not in it yet: messages ${s.covered + 1} to ${n - 1}. To go on: read_messages from ${s.covered + 1} (as far as the user said), then ${HOW('add')}.` : 'It covers the whole chat.');
    if (gone) out.push(gone);
    if (String(s.entry.content || '').length > 6000) out.push('It is long by now, and it is sent with every reply: write it anew with "text", older parts shorter.');
    return out.join('\n');
}

module.exports = { OPS, storyOf, base, currentOf, applyStory, undoStory, check, unread, result, tell, title, marksOf };
