// Changes to the open chat (addons/copilot/apply-chat.cjs through apply.cjs)
// against a stand-in page: the chat in memory, saved to a real .jsonl file the
// way SillyTavern saves it, and chatState / chatApply answering like the
// app's page functions.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { openJournal } from '../../changes.js';

const require = createRequire(import.meta.url);
const apply = require('../../addons/copilot/apply.cjs');
const chat = require('../../addons/copilot/apply-chat.cjs');

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'apc-')); made.push(d); return d; };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const J = v => JSON.stringify(v ?? null);
const copy = v => JSON.parse(JSON.stringify(v));

function msg(i, isUser) {
    const m = { name: isUser ? 'Wren' : 'Kit', is_user: isUser, is_system: false, send_date: `2026-11-20T10:${String(i).padStart(2, '0')}:00.000Z`, mes: `Message ${i} ${isUser ? 'from Wren' : 'from Kit'}.`, extra: {} };
    if (!isUser) { m.swipe_id = 0; m.swipes = [m.mes]; m.swipe_info = [{ send_date: m.send_date, extra: {} }]; }
    return m;
}

function fakeChat({ count = 8 } = {}) {
    const root = tmp(), addon = tmp();
    fs.writeFileSync(path.join(root, 'server.js'), '');
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'sillytavern' }));
    const dir = path.join(root, 'data', 'default-user', 'chats', 'kit');
    fs.mkdirSync(dir, { recursive: true });
    const chatId = 'Kit - 2026-11-20@10h00m00s';
    const file = path.join(dir, `${chatId}.jsonl`);
    const st = { chatId, open: chatId, busy: null, header: { chat_metadata: { integrity: 'abc' }, user_name: 'unused', character_name: 'unused' }, chat: [] };
    for (let i = 0; i < count; i++) st.chat.push(msg(i, i % 2 === 1));
    const save = () => fs.writeFileSync(file, [st.header, ...st.chat].map(x => JSON.stringify(x)).join('\n'));
    save();
    const calls = [];
    const state = (indexes = []) => ({
        chatId: st.open, groupId: null, avatar: 'kit.png', characterName: 'Kit', members: [], userName: 'Wren',
        file: st.open ? `chats/kit/${st.open}.jsonl` : null, busy: st.busy, length: st.chat.length,
        messages: [...new Set(indexes)].filter(i => i >= 0 && i < st.chat.length).map(i => ({ index: i, message: copy(st.chat[i]) })),
    });
    function chatApply({ chatId: id, ops }) {
        if (st.failNext) { st.failNext = false; throw new Error('SillyTavern reloaded during the request.'); }
        if (st.busy) return { refused: st.busy, changed: false };
        if (st.open !== id) return { refused: 'The chat the co-pilot worked on isn\'t open in SillyTavern now.', changed: false };
        const sim = st.chat.slice();
        const fp = m => JSON.stringify([m?.name ?? '', !!m?.is_user, !!m?.is_system, m?.send_date ?? null, m?.mes ?? '', m?.swipe_id ?? null, Array.isArray(m?.swipes) ? m.swipes : null]);
        const same = (m, op) => m !== undefined && (op.identity ? m.send_date === op.identity.send_date && m.name === op.identity.name && !!m.is_user === !!op.identity.is_user : fp(m) === fp(op.expect));
        const locate = op => {
            if (op.identity) { const f = sim.map((m, i) => (same(m, op) ? i : -1)).filter(i => i >= 0); return f.length === 1 ? f[0] : -1; }
            if (Number.isInteger(op.index) && same(sim[op.index], op)) return op.index;
            if (op.search) { const f = sim.map((m, i) => (same(m, op) ? i : -1)).filter(i => i >= 0); if (f.length === 1) return f[0]; }
            return -1;
        };
        const madeNow = [];
        for (const op of ops) {
            if (op.kind === 'set') {
                const i = locate(op); if (i < 0) return { refused: 'that message changed or moved', changed: true };
                const n = copy(sim[i]); Object.assign(n, op.patch.fields || {});
                for (const [k, v] of Object.entries(op.patch.extra || {})) { if (v === null) { if (n.extra) delete n.extra[k]; } else (n.extra || (n.extra = {}))[k] = v; }
                sim[i] = n;
            }
            else if (op.kind === 'text' || op.kind === 'flag') {
                const who = m => m && m.send_date === op.identity.send_date && m.name === op.identity.name && !!m.is_user === !!op.identity.is_user && (op.was === undefined || m.mes === op.was);
                const found = who(sim[op.index]) ? [op.index] : sim.map((m, i) => (who(m) ? i : -1)).filter(i => i >= 0);
                if (found.length !== 1) return { refused: 'that message changed or moved', changed: true };
                const n = copy(sim[found[0]]);
                if (op.kind === 'flag') n.is_system = op.hidden;
                else { n.mes = op.text; if (typeof n.swipes?.[n.swipe_id] === 'string') { if (op.swipe !== undefined) { if (n.swipes[n.swipe_id] === op.swipeWas) n.swipes[n.swipe_id] = op.swipe; } else if (n.swipes[n.swipe_id] === op.was) n.swipes[n.swipe_id] = op.text; } if ('shownAs' in op) (n.extra ||= {}).display_text = op.shownAs; }
                sim[found[0]] = n;
            }
            else if (op.kind === 'remove') { const i = locate(op); if (i < 0) return { refused: 'that message changed or moved', changed: true }; sim.splice(i, 1); }
            else if (op.kind === 'insert') {
                if (op.index < 0 || op.index > sim.length) return { refused: 'shorter', changed: true };
                if (op.prev !== undefined && (op.prev === null ? op.index !== 0 : fp(sim[op.index - 1]) !== fp(op.prev))) return { refused: 'the message before that place changed', changed: true };
                let m = op.message ? copy(op.message) : null;
                if (!m) { const k = op.make; m = k.isUser ? { name: 'Wren', is_user: true, is_system: false, send_date: '2026-11-24T00:00:00.000Z', mes: k.text, extra: {} } : { name: k.name, is_user: false, is_system: false, send_date: '2026-11-24T00:00:00.000Z', mes: k.text, extra: {}, swipe_id: 0, swipes: [k.text], swipe_info: [{ send_date: '2026-11-24T00:00:00.000Z', extra: {} }] }; }
                sim.splice(op.index, 0, m); madeNow.push(copy(m));
            }
        }
        st.chat.splice(0, st.chat.length, ...sim);
        save();
        return { length: st.chat.length, made: madeNow };
    }
    const api = {
        dir: addon,
        changes: openJournal(addon),
        sillytavern: {
            folder: () => root,
            async request(method, p) { if (p === '/api/users/me') return { handle: 'default-user' }; throw new Error(`unexpected request ${p}`); },
            async page(name, a = {}) {
                calls.push([name, a]);
                if (name === 'chatState') return state(a.indexes);
                if (name === 'chatApply') return chatApply(a);
                if (name === 'chatMessages') { const to = Math.min(st.chat.length - 1, a.to ?? Infinity, (a.from || 0) + 499); return { chatId: st.open, total: st.chat.length, messages: st.chat.map((m, i) => ({ index: i, name: m.name, isUser: !!m.is_user, isSystem: !!m.is_system, text: m.mes, date: m.send_date ?? null, shownAs: m.extra?.display_text ?? null, type: m.extra?.type ?? null, swipe: typeof m.swipes?.[m.swipe_id] === 'string' && m.swipes[m.swipe_id] !== m.mes ? m.swipes[m.swipe_id] : null })).slice(a.from || 0, to + 1) }; }
                throw new Error(`unexpected page ${name}`);
            },
        },
    };
    // The user chatting in between: a message at the end, saved.
    const userSays = text => { st.chat.push({ ...msg(st.chat.length, true), mes: text }); save(); };
    const lines = () => fs.readFileSync(file, 'utf8').split('\n').map(l => JSON.parse(l));
    return { root, st, api, calls, file, userSays, lines, save };
}

// A proposal as the co-pilot stamps it at reply time.
const stamped = async (s, p) => ({ ...p, shown: await apply.currentOf(s.api, p) });

test('editing a message changes its text and the shown swipe; Undo puts the file back byte for byte', async () => {
    const s = fakeChat();
    s.st.chat[2].extra.display_text = 'Translated text';
    s.save();
    const h0 = sha(s.file);
    const p = await stamped(s, { op: 'edit_message', index: 2, find: 'from Kit', replace: 'from the ferry pilot', why: 'x' });
    assert.equal(p.shown.chatId, s.st.chatId);
    assert.equal(p.shown.current, 'Message 2 from Kit.');
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    const m = s.lines()[3];
    assert.equal(m.mes, 'Message 2 from the ferry pilot.');
    assert.equal(m.swipes[0], 'Message 2 from the ferry pilot.');
    assert.equal(m.extra.display_text, undefined, 'the old translation no longer hides the new text');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(sha(s.file), h0);
});

test('nothing is written when another chat is open, SillyTavern is busy, or the message moved', async () => {
    const s = fakeChat();
    const p = await stamped(s, { op: 'edit_message', index: 4, set: 'New text.', why: 'x' });
    const h0 = sha(s.file);
    s.st.open = 'Kit - another chat';
    let r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, false); assert.match(r.error, /isn't open/); assert.equal(r.change, undefined);
    s.st.open = s.st.chatId; s.st.busy = 'SillyTavern is writing a reply: wait until it is done.';
    r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, false); assert.match(r.error, /writing a reply/); assert.equal(r.change, undefined);
    s.st.busy = null;
    s.st.chat.splice(1, 0, msg(40, true)); s.save(); // a message appeared before it: index 4 is another message now
    r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, false); assert.match(r.error, /changed since/i); assert.equal(r.change, undefined);
    assert.notEqual(sha(s.file), h0); // (the user's own message)
    assert.equal(s.lines().some(m => m.mes === 'New text.'), false);
});

test('the user chats between Apply and Undo: Undo restores only that message', async () => {
    const s = fakeChat();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_message', index: 3, set: 'Edited by the co-pilot.', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    s.userSays('A new message from Wren.');
    s.userSays('And another one.');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    const l = s.lines();
    assert.equal(l[4].mes, 'Message 3 from Wren.');
    assert.equal(l.at(-1).mes, 'And another one.');
    assert.equal(l.length, 1 + 10);
});

test('Undo after the user changed the same message asks; "mine" puts the old text back', async () => {
    const s = fakeChat();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_message', index: 5, set: 'Co-pilot text.', why: 'x' }));
    s.st.chat[5] = { ...s.st.chat[5], mes: 'The user typed this.' }; s.save();
    const u = await apply.undoChange(s.api, r.change);
    assert.ok(u.conflict, JSON.stringify(u));
    assert.equal(u.conflict.current, 'The user typed this.');
    assert.equal(u.conflict.before, 'Message 5 from Wren.');
    const m = await apply.undoChange(s.api, r.change, { choice: 'mine' });
    assert.equal(m.ok, true, m.error);
    assert.equal(s.lines()[6].mes, 'Message 5 from Wren.');
});

test('adding a message puts it after the given one; Undo takes it out', async () => {
    const s = fakeChat();
    const h0 = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'add_message', after: 2, isUser: false, text: 'An added line.', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    const l = s.lines();
    assert.equal(l[4].mes, 'An added line.'); assert.equal(l[4].name, 'Kit'); assert.equal(l.length, 1 + 9);
    s.userSays('Chatting on.');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(s.lines().some(m => m.mes === 'An added line.'), false);
    assert.equal(s.lines().at(-1).mes, 'Chatting on.');
    void h0;
});

test('a user message is written as the persona in use; a character message only as the character', async () => {
    const s = fakeChat();
    let r = await apply.applyProposal(s.api, await stamped(s, { op: 'add_message', after: 0, isUser: true, name: 'Someone else', text: 'x', why: 'x' }));
    assert.equal(r.ok, false); assert.match(r.error, /Wren/);
    r = await apply.applyProposal(s.api, await stamped(s, { op: 'add_message', after: 0, isUser: false, name: 'Mira', text: 'x', why: 'x' }));
    assert.equal(r.ok, false); assert.match(r.error, /Kit/);
    r = await apply.applyProposal(s.api, await stamped(s, { op: 'add_message', after: 0, isUser: true, text: 'From Wren.', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines()[2].name, 'Wren');
});

test('deleting messages and Undo bring them back in their places, byte for byte', async () => {
    const s = fakeChat();
    const h0 = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'delete_messages', indexes: [4, 2], why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines().length, 1 + 6);
    assert.equal(s.lines().some(m => m.mes === 'Message 2 from Kit.' || m.mes === 'Message 4 from Kit.'), false);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(sha(s.file), h0);
});

test('hiding and showing messages, and Undo', async () => {
    const s = fakeChat();
    const h0 = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', indexes: [1, 3], why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines()[2].is_system, true); assert.equal(s.lines()[4].is_system, true);
    const again = await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', indexes: [1], why: 'x' }));
    assert.equal(again.ok, false); assert.match(again.error, /already/);
    const show = await apply.applyProposal(s.api, await stamped(s, { op: 'unhide_messages', indexes: [3], why: 'x' }));
    assert.equal(show.ok, true, show.error);
    assert.equal(s.lines()[4].is_system, false);
    assert.equal((await apply.undoChange(s.api, show.change)).ok, true);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.equal(sha(s.file), h0);
});

test('a message index that does not exist, or no chat open, is refused before anything', async () => {
    const s = fakeChat();
    let r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_message', index: 99, set: 'x', why: 'x' }));
    assert.equal(r.ok, false); assert.match(r.error, /no message 99/i);
    s.st.open = null;
    r = await apply.applyProposal(s.api, { op: 'delete_messages', indexes: [1], why: 'x' });
    assert.equal(r.ok, false); assert.match(r.error, /no chat is open/i);
    assert.equal(s.api.changes.list({}).length, 0);
});

test('SillyTavern adding token counts to messages between reads changes nothing for the co-pilot', async () => {
    const s = fakeChat();
    const p = await stamped(s, { op: 'edit_message', index: 4, set: 'Edited with token counts around.', why: 'x' });
    for (const m of s.st.chat) m.extra.token_count = 7; // done by SillyTavern after a render
    s.save();
    const h1 = sha(s.file);
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines()[5].extra.token_count, 7, 'its token count stays');
    for (const m of s.st.chat) m.extra.token_count = 9;
    s.save();
    const d = await apply.applyProposal(s.api, await stamped(s, { op: 'delete_messages', indexes: [2], why: 'x' }));
    assert.equal(d.ok, true, d.error);
    for (const m of s.st.chat) m.extra.token_count = 11;
    s.save();
    assert.equal((await apply.undoChange(s.api, d.change)).ok, true);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(s.lines()[5].mes, 'Message 4 from Kit.');
    void h1;
});

// ---- review fixes (Batch 8) ----
test('a chat card that was never checked against a chat is refused', async () => {
    const s = fakeChat();
    const r = await apply.applyProposal(s.api, { op: 'delete_messages', indexes: [2, 3], why: 'x' });
    assert.equal(r.ok, false); assert.match(r.error, /checked against a chat/);
    assert.equal(s.lines().length, 1 + 8);
    assert.equal(s.api.changes.list({}).length, 0);
});

test('a card made while another chat opened names the chat the turn read, and is refused', async () => {
    const s = fakeChat();
    const turn = { chatId: 'Kit - the chat the model read' };
    const p = { op: 'edit_message', index: 2, set: 'x', why: 'x' };
    const stamped2 = { ...p, shown: await apply.currentOf(s.api, p, turn) };
    assert.equal(stamped2.shown.chatId, turn.chatId);
    let r = await apply.applyProposal(s.api, stamped2);
    assert.equal(r.ok, false); assert.match(r.error, /isn't open/);
    s.st.open = turn.chatId;
    r = await apply.applyProposal(s.api, stamped2);
    assert.equal(r.ok, false); assert.match(r.error, /changed since/);
});

test('Undo of hiding a message that had no is_system field shows it again', async () => {
    const s = fakeChat();
    delete s.st.chat[3].is_system; s.save();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', indexes: [3], why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines()[4].is_system, true);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(!!s.lines()[4].is_system, false);
});

test('"Put back" is refused when several messages look the same, and overwrites nothing', async () => {
    const s = fakeChat();
    for (const i of [2, 4, 6]) s.st.chat[i].send_date = '2026-11-20T10:00:00.000Z'; // as an import writes them
    s.save();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_message', index: 4, set: 'Co-pilot text.', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    s.st.chat.splice(1, 1); s.st.chat[3] = { ...s.st.chat[3], mes: 'The user edited this.' }; s.save();
    const u = await apply.undoChange(s.api, r.change);
    assert.ok(u.conflict, JSON.stringify(u));
    const before = s.lines().map(m => m.mes);
    const m = await apply.undoChange(s.api, r.change, { choice: 'mine' });
    assert.equal(m.ok, false); assert.match(m.error, /for sure/);
    assert.deepEqual(s.lines().map(x => x.mes), before);
});

test('Undo of a delete that never happened (the page reloaded during Apply) writes nothing', async () => {
    const s = fakeChat();
    s.st.failNext = true;
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'delete_messages', indexes: [2, 3], why: 'x' }));
    assert.equal(r.ok, false); assert.ok(r.change, 'the copy was taken, so the change is kept');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u)); assert.equal(u.how, 'nothing to undo');
    assert.equal(s.lines().length, 1 + 8, 'no copies put in');
});

// ---- Batch 1 (co-pilot 2): several new messages in one reply ----

const add = (after, text) => ({ op: 'add_message', after, isUser: false, text, why: 'x' });

test('an add pointing at a message an earlier add makes is chained to it', () => {
    // a 20-message chat (0..19): "after 19" then "after 20" (message 20 doesn't exist yet)
    assert.deepEqual(chat.chainAdds([add(19, 'X'), add(20, 'Y')], 20), [null, 0]);
    // two adds after the same message: the second goes after the first
    assert.deepEqual(chat.chainAdds([add(19, 'X'), add(19, 'Y')], 20), [null, 0]);
    // an add after an existing message is not chained
    assert.deepEqual(chat.chainAdds([add(5, 'X'), add(6, 'Y')], 20), [null, null]);
    // other proposals in between are skipped
    assert.deepEqual(chat.chainAdds([add(19, 'X'), { op: 'edit_message', index: 3, set: 'z', why: 'x' }, add(20, 'Y'), add(21, 'Z')], 20), [null, null, 0, 2]);
});

test('Apply all order: highest anchor first, each chain in reply order', () => {
    const ps = [
        { id: 'a', op: 'add_message', after: 5 },
        { id: 'b', op: 'add_message', after: 19 },
        { id: 'c', op: 'add_message', after: 19, chainTo: 'b' },
        { id: 'd', op: 'add_message', after: 20, chainTo: 'c' },
    ];
    assert.deepEqual(chat.addOrder(ps), ['b', 'c', 'd', 'a']);
});

// ---- Batch 7: the same chat went on somewhere else (phone, second tab) ----
test('review: a chat with newer messages in its file is never cut back', async () => {
    const s = fakeChat({ count: 4 });
    const p = { op: 'edit_message', index: 0, set: 'Changed.', why: 'x' };
    const shown = await apply.currentOf(s.api, p);
    const more = [JSON.stringify(msg(4, false)), JSON.stringify(msg(5, true))];
    fs.appendFileSync(s.file, '\n' + more.join('\n'));
    const h = sha(s.file);
    const r = await apply.applyProposal(s.api, { ...p, shown });
    assert.equal(r.ok, false);
    assert.match(r.error, /newer messages.*reload/i);
    assert.equal(sha(s.file), h, 'the file is as it was');
    assert.equal(s.api.changes.list({}).length, 0);
});

test('review: nor by an Undo, and one that was replaced elsewhere is seen too', async () => {
    const s = fakeChat({ count: 4 });
    const p = { op: 'edit_message', index: 0, set: 'Changed.', why: 'x' };
    const r = await apply.applyProposal(s.api, { ...p, shown: await apply.currentOf(s.api, p) });
    assert.equal(r.ok, true, r.error);
    const all = fs.readFileSync(s.file, 'utf8').split('\n');
    // the last message was deleted on the phone, and the chat went on from there: as many as before
    fs.writeFileSync(s.file, [...all.slice(0, -1), JSON.stringify({ ...msg(9, true), mes: 'From the phone.' })].join('\n'));
    const h = sha(s.file);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, false);
    assert.match(u.error, /newer messages.*reload/i);
    assert.equal(sha(s.file), h);
});

test('review: messages the page hasn\'t saved yet are no reason to refuse', async () => {
    const s = fakeChat({ count: 4 });
    s.st.chat.push(msg(4, false));
    const p = { op: 'edit_message', index: 0, set: 'Changed.', why: 'x' };
    assert.equal((await apply.applyProposal(s.api, { ...p, shown: await apply.currentOf(s.api, p) })).ok, true);
});

test('real install: a chat that is just being saved is waited for, not refused', async () => {
    const s = fakeChat({ count: 4 });
    const SAVING = 'SillyTavern is saving the chat: try again in a moment.';
    const p = { op: 'edit_message', index: 0, set: 'Changed.', why: 'x' }, shown = await apply.currentOf(s.api, p);
    s.st.busy = SAVING; setTimeout(() => { s.st.busy = null; }, 700);
    const r = await apply.applyProposal(s.api, { ...p, shown });
    assert.equal(r.ok, true, r.error);
    s.st.busy = SAVING; setTimeout(() => { s.st.busy = null; }, 700);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    // a save that begins between the look and the change
    const real = s.api.sillytavern.page;
    let once = true;
    s.api.sillytavern.page = async (n, a) => { if (n === 'chatApply' && once) { once = false; return { refused: SAVING, changed: false }; } return real(n, a); };
    assert.equal((await apply.applyProposal(s.api, { ...p, shown: await apply.currentOf(s.api, p) })).ok, true);
    s.api.sillytavern.page = real;
    // (a reply being written takes as long as it takes: said at once)
    s.st.busy = 'SillyTavern is writing a reply: wait until it is done.';
    const t0 = Date.now();
    assert.match((await apply.applyProposal(s.api, { ...p, shown })).error, /writing a reply/);
    assert.ok(Date.now() - t0 < 600);
});

// ---- Batch 8: one word everywhere, and ranges ----
const tale = (n, text = i => `Elara ${i} walks. Elara\u2019s lamp. ELARA!`) => { const s = fakeChat({ count: n }); s.st.chat.forEach((m, i) => { if (i % 3) { m.mes = text(i); if (m.swipes) m.swipes = ['another swipe with Elara', m.mes], m.swipe_id = 1, m.swipe_info = [{}, {}]; } }); s.save(); return s; };
const { follow } = require('../../addons/copilot/apply-chat.cjs');
const rename = { op: 'replace_in_chat', find: 'Elara', replace: 'Sarah', why: 'x' };

test('one word in the whole chat: one change, one Undo byte for byte', async () => {
    const s = tale(1200), h = sha(s.file);
    const p = await stamped(s, rename);
    assert.equal(p.shown.hits.length, 800);
    assert.equal(p.shown.hits.reduce((n, x) => n + x.n, 0), 2400);
    const t0 = Date.now(), r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.match(r.note, /2,400 places in 800 messages/);
    const m = s.lines()[3];
    assert.equal(m.mes, 'Sarah 2 walks. Sarah\u2019s lamp. SARAH!');
    assert.deepEqual(m.swipes, ['another swipe with Elara', m.mes], 'only the swipe that is shown');
    const item = fs.statSync(path.join(s.api.dir, 'user', 'changes', r.change.journal, 'item.json')).size;
    assert.ok(item < 400000, `${item} bytes for 800 messages`);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.equal(sha(s.file), h);
    assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
});

test('a range, a speaker, messages the user took off', async () => {
    const s = tale(30);
    const p = await stamped(s, { ...rename, from: 5, to: 14, who: 'user' });
    assert.deepEqual(p.shown.hits.map(x => x.index), [5, 7, 11, 13]);
    const r = await apply.applyProposal(s.api, { ...p, skip: [7] });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(s.lines().slice(1).map((m, i) => (/Sarah/.test(m.mes) ? i : null)).filter(i => i !== null), [5, 11, 13]);
    assert.match((await apply.applyProposal(s.api, { ...await stamped(s, { ...rename, from: 1, to: 2 }), skip: [1, 2] })).error, /no message/i);
});

test('messages that changed since the card was made are left, and said', async () => {
    const s = tale(12);
    const p = await stamped(s, rename);
    s.st.chat[1].mes = 'Elara, edited by hand.'; s.st.chat.push({ ...msg(12, true), mes: 'Elara again.' }); s.save();
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.match(r.note, /1 message .*changed/);
    assert.equal(s.lines()[2].mes, 'Elara, edited by hand.');
    assert.equal(s.lines().at(-1).mes, 'Elara again.', 'a message nobody saw on the card');
    // all of them changed: nothing is written
    const q = await stamped(s, { ...rename, from: 1, to: 1 });
    s.st.chat[1].mes = 'Elara, edited twice.'; s.save();
    const h = sha(s.file), x = await apply.applyProposal(s.api, q);
    assert.match(x.error, /changed since/i);
    assert.equal(sha(s.file), h);
});

test('Undo after chatting on: what was edited or deleted since stays, and is named', async () => {
    const s = tale(12);
    const r = await apply.applyProposal(s.api, await stamped(s, rename));
    s.st.chat[1].mes = 'Sarah, edited by hand.';
    s.st.chat.splice(4, 1); // a message goes: the ones after it moved
    s.userSays('More.');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.match(u.note, /2 messages.*changed or deleted/);
    const l = s.lines().slice(1);
    assert.equal(l[1].mes, 'Sarah, edited by hand.');
    assert.equal(l.filter(m => /ELARA/.test(m.mes)).length, 6);
    assert.equal(l.at(-1).mes, 'More.');
});

test('a translated message: the name in the translation changes along, the rest of it stays', async () => {
    const s = tale(3);
    s.st.chat[1].extra.display_text = 'Elara geht. Die Lampe.'; s.st.chat[2].extra.display_text = 'エララは歩く。'; s.save();
    const h = sha(s.file), r = await apply.applyProposal(s.api, await stamped(s, rename));
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([s.lines()[2].extra.display_text, s.lines()[3].extra.display_text], ['Sarah geht. Die Lampe.', 'エララは歩く。']);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.equal(sha(s.file), h);
});

test('two replaces in one reply over the same messages', async () => {
    const s = tale(6, i => `Elara and the mill ${i}.`);
    const a = await stamped(s, rename), b = await stamped(s, { op: 'replace_in_chat', find: 'mill', replace: 'factory', why: 'x' });
    const r = await apply.applyProposal(s.api, a);
    assert.equal(r.moved.length, 4, 'what became of each text');
    const b2 = follow(b, r.moved, s.st.open);
    assert.equal((await apply.applyProposal(s.api, b2)).ok, true);
    assert.equal(s.lines()[2].mes, 'Sarah and the factory 1.');
});

test('the same chat went on elsewhere, another chat is open: nothing is written', async () => {
    const s = tale(6), p = await stamped(s, rename);
    fs.appendFileSync(s.file, '\n' + JSON.stringify(msg(6, true)));
    const h = sha(s.file);
    assert.match((await apply.applyProposal(s.api, p)).error, /newer messages/);
    s.st.open = 'Other';
    assert.match((await apply.applyProposal(s.api, p)).error, /isn't open/);
    assert.equal(sha(s.file), h);
});

test('hide and unhide a range: thousands are fine, and Undo takes back only those', async () => {
    const s = fakeChat({ count: 900 });
    s.st.chat[12].is_system = true; s.save();
    const h = sha(s.file), p = await stamped(s, { op: 'hide_messages', from: 10, to: 800, why: 'x' });
    assert.equal(p.shown.hits.length, 791);
    assert.ok(JSON.stringify(p.shown).length < 120000);
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.match(r.note, /790 messages/);
    assert.equal(s.lines().slice(1).filter(m => m.is_system).length, 791);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.equal(sha(s.file), h, 'the one that was hidden before stays hidden');
});

test('delete takes a range too, up to 200', async () => {
    const s = fakeChat({ count: 260 }), h = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'delete_messages', from: 2, to: 4, why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.lines().length, 258);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.equal(sha(s.file), h);
    assert.match((await apply.applyProposal(s.api, await stamped(s, { op: 'delete_messages', from: 0, to: 250, why: 'x' }))).error, /200/);
});

test('other cards about the same messages follow a change, and its Undo', async () => {
    const s = tale(6, i => `Elara and teh mill ${i}.`);
    const all = await stamped(s, rename), one = await stamped(s, { op: 'edit_message', index: 1, find: 'teh', replace: 'the', why: 'x' });
    let r = await apply.applyProposal(s.api, one);
    assert.equal(r.ok, true, r.error);
    const here = s.st.open, after = follow(all, r.moved, here);
    assert.notEqual(after.shown.hits[0].h, all.shown.hits[0].h);
    assert.equal(after.shown.hits[1].h, all.shown.hits[1].h);
    r = await apply.applyProposal(s.api, after);
    assert.ok(r.ok && !/left/.test(r.note), r.note);
    assert.equal(s.lines()[2].mes, 'Sarah and the mill 1.');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(follow(after, r.moved, here).shown.hits[0].h !== after.shown.hits[0].h, true);
    assert.deepEqual(follow(follow(after, r.moved, here), u.moved, here).shown.hits, after.shown.hits);
    assert.equal(follow({ op: 'edit_card' }, r.moved, here), null);
    assert.equal(follow({ ...all, shown: { ...all.shown, chatId: 'Branch #1' } }, r.moved, here), null, 'a card for another chat');
});

test('a card over thousands of messages stays small', async () => {
    const s = tale(6000), p = await stamped(s, rename);
    assert.equal(p.shown.hits.length, 4000);
    assert.ok(JSON.stringify(p.shown).length < 230000, String(JSON.stringify(p.shown).length));
});

// ---- Batch 8, after the review ----
const mk = (texts, f = () => {}) => { const s = fakeChat({ count: texts.length }); s.st.chat.forEach((m, i) => { m.mes = texts[i]; if (m.swipes) m.swipes = [texts[i]], m.swipe_id = 0; f(m, i); }); s.save(); return s; };
const rep = (find, replace, x = {}) => ({ op: 'replace_in_chat', find, replace, why: 'x', ...x });
const txt = s => s.lines().slice(1).map(m => m.mes);
const sameDate = m => { m.send_date = 'December 17, 2026 10:34am'; };

test('review: Undo of a hide never shows a message the user hid, also with the same date', async () => {
    const s = mk(['a', 'u', 'b', 'u2', 'c', 'u3', 'd', 'u4'], sameDate);
    s.st.chat[6].is_system = true; s.save();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', from: 2, to: 4, why: 'x' }));
    s.st.chat.splice(0, 2); s.save();
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual(s.lines().slice(1).filter(m => m.is_system).map(m => m.mes), ['d']);
});

test('review: a hidden message that was edited since is shown again all the same', async () => {
    const s = mk(['a', 'u', 'b']);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', from: 0, to: 1, why: 'x' }));
    s.st.chat[1].mes = 'edited'; s.save();
    const u = await apply.undoChange(s.api, r.change);
    assert.ok(u.ok && !u.note, u.note || u.error);
    assert.equal(s.lines().slice(1).some(m => m.is_system), false);
});

test('review: messages that only moved are still the ones on the card', async () => {
    const s = mk(Array.from({ length: 40 }, (_, i) => `Elara ${i}.`)), p = await stamped(s, rep('Elara', 'Sarah'));
    s.st.chat.splice(5, 1); s.st.chat.unshift({ ...msg(99, true), mes: 'New at the start.' }); s.save();
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.equal(txt(s).filter(t => /Sarah/.test(t)).length, 39);
    assert.match(r.note, /1 message changed or is gone/);
    // a range that moved, too
    const q = await stamped(s, { op: 'hide_messages', from: 10, to: 12, why: 'x' }), want = txt(s).slice(10, 13);
    s.st.chat.splice(0, 1); s.save();
    assert.equal((await apply.applyProposal(s.api, q)).ok, true);
    assert.deepEqual(s.lines().slice(1).filter(m => m.is_system).map(m => m.mes), want);
});

test('review: twins (same date, name and text): one deleted, Undo puts the other back', async () => {
    const s = mk(['Elara?', 'y', 'Elara?', 'z', 'Elara one'], sameDate);
    const r = await apply.applyProposal(s.api, await stamped(s, rep('Elara', 'Sarah')));
    s.st.chat.splice(0, 1); s.save();
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error);
    assert.deepEqual(txt(s), ['y', 'Elara?', 'z', 'Elara one']);
    assert.match(u.note, /1 message/);
});

test('review: places that another change made are not taken for the card\'s', async () => {
    const s = mk(['Elara looks at Kit.', 'Kit nods.', 'Elara sits.']);
    const a = await stamped(s, rep('Elara', 'Kit')), b = await stamped(s, rep('Kit', 'Elara'));
    const r = await apply.applyProposal(s.api, a);
    const r2 = await apply.applyProposal(s.api, follow(b, r.moved, s.st.open));
    assert.equal(r2.ok, true, r2.error);
    assert.deepEqual(txt(s), ['Kit looks at Kit.', 'Elara nods.', 'Kit sits.']);
    assert.match(r2.note, /1 message/);
});

test('review: an Undo that had to leave messages can be finished later', async () => {
    const s = mk(['Elara a', 'Elara and mill', 'Elara c']), h = sha(s.file);
    const a = await apply.applyProposal(s.api, await stamped(s, rep('Elara', 'Sarah')));
    const b = await apply.applyProposal(s.api, await stamped(s, rep('mill', 'factory')));
    let u = await apply.undoChange(s.api, a.change);
    assert.ok(u.ok && u.rest === 1, JSON.stringify(u));
    assert.equal((await apply.undoChange(s.api, b.change)).ok, true);
    u = await apply.undoChange(s.api, a.change);
    assert.ok(u.ok && !u.rest && !u.note, JSON.stringify(u));
    assert.equal(sha(s.file), h);
});

test('review: a swipe that isn\'t the message\'s text ({{user}} in a greeting) keeps its own words', async () => {
    const s = mk(['Hello Wren, says Elara.', 'ok'], (m, i) => { if (!i) Object.assign(m, { swipes: ['Hello {{user}}, says Elara.', 'Other'], swipe_id: 0 }); }), h = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, rep('Elara', 'Sarah')));
    assert.deepEqual(s.lines()[1].swipes, ['Hello {{user}}, says Sarah.', 'Other']);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.equal(sha(s.file), h);
});

test('review: Undo looks at the file; what didn\'t reach it is said, and the next Undo writes it', async () => {
    const s = mk(['Elara', 'u']), h = sha(s.file);
    const r = await apply.applyProposal(s.api, await stamped(s, rep('Elara', 'Sarah')));
    const page = s.api.sillytavern.page, kept = fs.readFileSync(s.file);
    s.api.sillytavern.page = async (n, x) => { const out = await page(n, x); if (n === 'chatApply') fs.writeFileSync(s.file, kept); return out; };
    assert.match((await apply.undoChange(s.api, r.change)).error || '', /didn't save|something else/);
    s.api.sillytavern.page = page;
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.equal(sha(s.file), h);
});

test('review: waiting cards about the same messages go on after a rename or a hide', async () => {
    const s = mk(['x', 'Elara one.', 'Elara waits.']);
    const a = await stamped(s, rep('Elara', 'Sarah')), hide = await stamped(s, { op: 'hide_messages', from: 2, to: 2, why: 'x' }), add = await stamped(s, { op: 'add_message', after: 2, isUser: true, text: 'Hello', why: 'x' }), del = await stamped(s, { op: 'delete_messages', from: 1, to: 1, why: 'x' });
    const set = await stamped(s, { op: 'edit_message', index: 1, set: 'Elara, written anew.', why: 'x' });
    let r = await apply.applyProposal(s.api, a);
    const on = p => follow(p, r.moved, s.st.open) || p;
    assert.equal(follow(set, r.moved, s.st.open), null, 'a whole new text was written for the old one');
    let [h2, add2, del2] = [hide, add, del].map(on);
    r = await apply.applyProposal(s.api, h2); assert.equal(r.ok, true, r.error);
    [add2, del2] = [add2, del2].map(on);
    r = await apply.applyProposal(s.api, del2); assert.equal(r.ok, true, r.error);
    assert.deepEqual(txt(s), ['x', 'Sarah waits.']);
    const add3 = await stamped(s, { op: 'add_message', after: 1, isUser: true, text: 'Hello', why: 'x' });
    assert.equal((await apply.applyProposal(s.api, add3)).ok, true);
    assert.equal(add2.shown.messages.find(m => m.index === 2).message.mes, 'Sarah waits.');
});

test('review: one of two twins edited: the card about both still knows the other', async () => {
    const s = mk(['Same.', 'u', 'Same.', 'u'], sameDate);
    const hide = await stamped(s, { op: 'hide_messages', from: 0, to: 3, why: 'x' });
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_message', index: 0, set: 'Changed.', why: 'x' }));
    const q = await apply.applyProposal(s.api, follow(hide, r.moved, s.st.open));
    assert.ok(q.ok && /4 messages\.$/.test(q.note), q.note || q.error);
});

test('review: unhide shows narrator messages; comments stay, and are named', async () => {
    const s = mk(['a', 'u', 'narration', 'note'], (m, i) => { if (i === 2) m.extra = { type: 'narrator' }; if (i === 3) { m.extra = { type: 'comment' }; m.is_system = true; } });
    await apply.applyProposal(s.api, await stamped(s, { op: 'hide_messages', from: 0, to: 2, why: 'x' }));
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'unhide_messages', from: 0, to: 3, why: 'x' }));
    assert.match(r.note, /Showed 3 messages.*3 is a comment/);
    assert.deepEqual(s.lines().slice(1).map(m => !!m.is_system), [false, false, false, true]);
});
