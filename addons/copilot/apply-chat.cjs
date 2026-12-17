// Co-pilot: changes to the open chat. SillyTavern's page holds the open chat
// and saves it whole, so every change goes through the page (chatState /
// chatApply in the app's stpage.js). Messages have no id: a change names the
// message it expects, as the co-pilot's card showed it, and is refused when
// the chat moved on. The chat file is copied into the change journal before
// SillyTavern's own pending save goes out (that save can rewrite an old
// chat). Undo is per message: the user may have chatted on since.
'use strict';
const fs = require('fs');
const path = require('path');
const { fail, same, copy, checkValue, edited, handleOf, written, CHANGED } = require('./apply-util.cjs');

const R = require('./replace.cjs');

const OPS = new Set(['edit_message', 'add_message', 'delete_messages', 'hide_messages', 'unhide_messages', 'replace_in_chat']);
const MANY = new Set(['hide_messages', 'unhide_messages', 'replace_in_chat']); // over any number of messages
const MAX_MESSAGES = 200; // messages one change may delete (the copies of them are kept)
const NOT_OPEN = 'The chat the co-pilot worked on isn\'t open in SillyTavern now: open it, then try again.';

const state = (api, indexes = []) => api.sillytavern.page('chatState', { indexes });
// SillyTavern saves and loads a chat in a moment: that is waited for (up to 6 s).
// What takes longer (a reply being written, an edit) is said at once.
const MOMENT = /is (saving|loading) the chat/;
async function settled(look, busyOf) {
    for (let k = 0; ; k++) {
        const x = await look();
        if (k >= 30 || !MOMENT.test(busyOf(x) || '')) return x;
        await new Promise(r => setTimeout(r, 200));
    }
}
const calm = (api, indexes) => settled(() => state(api, indexes), st => st.busy);
const send = (api, chatId, ops) => settled(() => api.sillytavern.page('chatApply', { chatId, ops }), res => (res?.changed ? '' : res?.refused));
// Messages named one by one, or from .. to (at most one more than may be deleted).
const listOf = p => (Array.isArray(p.indexes) ? p.indexes : Number.isInteger(p.from) && Number.isInteger(p.to) ? Array.from({ length: Math.max(0, Math.min(p.to - p.from + 1, MAX_MESSAGES + 1)) }, (_, i) => p.from + i) : []);

// ---- changes over many messages ----
// The chat as it is now, in lean lines (name, date, text), read in pieces.
async function readAll(api, { from = 0, to = Infinity } = {}) {
    const out = [];
    for (let a = from; ;) {
        const r = await api.sillytavern.page('chatMessages', { from: a, ...(Number.isFinite(to) ? { to: Math.min(to, a + 499) } : {}), full: true });
        out.push(...r.messages);
        a += 500;
        if (!r.messages.length || a >= r.total || a > to) return out;
    }
}
// What a card shows of them: [{ index, h: mark of the message, name, line }].
// (a replace also says how many places; the line only for the first ones)
function hitsOf(p, all) {
    if (p.op === 'replace_in_chat') return R.scan(all, p);
    const wanted = Array.isArray(p.indexes) ? new Set(p.indexes) : null; // (else from .. to)
    return all.filter(m => (wanted ? wanted.has(m.index) : m.index >= p.from && m.index <= p.to))
        .map((m, k) => ({ index: m.index, h: R.markOf(m), ...(k < R.LINES ? { name: m.name, line: cutLine(m.text) } : {}) }));
}
const cutLine = t => (t.length > 160 ? `${t.slice(0, 160)}…` : t);
const rangeOf = p => ({ from: p.from ?? (Array.isArray(p.indexes) && p.indexes.length ? Math.min(...p.indexes) : 0), to: p.to ?? (Array.isArray(p.indexes) && p.indexes.length ? Math.max(...p.indexes) : Infinity) });
const idOf = m => ({ send_date: m.date, name: m.name, is_user: m.isUser });
const many = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
// The chat's message for each wanted one (or null), no message twice. wanted:
// { index, h } in order. By what a message says, not by its place: the chat may
// have lost or got messages. Twins (the same date, name and text) are taken in
// order; when there are more of them than wanted, only at their very places.
function pair(wanted, all, alike = () => true) {
    const got = new Array(wanted.length).fill(null), groups = new Map();
    wanted.forEach((w, i) => { if (!groups.has(w.h)) groups.set(w.h, { w: [], a: [] }); groups.get(w.h).w.push(i); });
    for (const m of all) groups.get(R.markOf(m))?.a.push(m);
    for (const { w, a } of groups.values()) {
        if (a.length === w.length || (a.length < w.length && alike(w.map(i => wanted[i])))) { a.forEach((m, k) => { got[w[k]] = m; }); continue; }
        const at = new Map(a.map(m => [m.index, m]));
        if (w.every(i => at.has(wanted[i].index))) for (const i of w) got[i] = at.get(wanted[i].index);
    }
    return got;
}
// One text, its shown swipe and its translation with the word replaced (those
// may say it in other words: "{{user}}" in a greeting's swipe).
const textOp = (m, text, swipe, shownAs) => ({ kind: 'text', index: m.index, identity: idOf(m), was: m.text, text, ...(swipe !== undefined ? { swipeWas: m.swipe ?? m.text, swipe } : {}), ...(shownAs !== undefined ? { shownAs } : {}) });
// What became of a message, for the other cards about it (follow).
const step = (m, x) => ({ index: m.index, h: R.markOf(m), to: R.markOf({ ...m, ...x }), ...x });
const SAVED_ELSE = 'SillyTavern saved something else than proposed. Undo puts the messages back.';

// One change over many messages. Those the user took off the card, and those
// that changed since it was made, are left.
async function applyMany(api, p) {
    const b = await reach(api, p);
    if (b.error) return fail(b.error);
    if (!Array.isArray(p.shown?.hits)) return fail(NOT_CHECKED);
    if (!p.shown.hits.length) return fail(CHANGED);
    const skip = new Set(p.skip || []), shown = p.shown.hits.filter(h => !skip.has(h.index));
    if (!shown.length) return fail('No message is left on the card: nothing to change.');
    const replaces = p.op === 'replace_in_chat', bad = replaces && R.problem(p);
    if (bad) return fail(`Can't apply: ${bad}.`);
    // (more places than the card showed: another change put the word there)
    const fit = pair(shown, await readAll(api)).filter((m, i) => m && !(replaces && R.count(m.text, p) > shown[i].n)), left = shown.length - fit.length;
    if (!fit.length) return fail(CHANGED);
    const leftNote = left ? ` ${many(left, 'message')} changed or ${left === 1 ? 'is' : 'are'} gone since the card was made: left as ${left === 1 ? 'it is' : 'they are'}.` : '';
    if (!replaces) {
        const hidden = p.op === 'hide_messages';
        const todo = fit.filter(m => !!m.isSystem !== hidden), odd = hidden ? [] : todo.filter(m => m.type === 'comment');
        const sets = todo.filter(m => !odd.includes(m));
        const oddNote = odd.length ? `${odd.length === 1 ? `Message ${odd[0].index} is a comment` : `Messages ${odd.slice(0, 12).map(m => m.index).join(', ')}${odd.length > 12 ? ', …' : ''} are comments`}: the AI never gets those.` : '';
        if (!sets.length) return fail(oddNote || 'It is already like that: nothing to change.');
        const r = await run(api, b, p, {
            kind: 'chat-hide', target: { indexes: sets.slice(0, 200).map(m => m.index), count: sets.length },
            before: { flags: sets.map(m => ({ index: m.index, ...idOf(m), h: R.markOf(m) })) }, after: { hidden },
            ops: sets.map(m => ({ kind: 'flag', index: m.index, identity: idOf(m), was: m.text, hidden })),
            check: lines => (sets.every(m => lineHas(lines, m.index, x => !!x.is_system === hidden)) ? null : SAVED_ELSE),
        });
        return r.ok ? { ...r, note: `${hidden ? 'Hid' : 'Showed'} ${many(sets.length, 'message')}.${leftNote}${oddNote ? ` ${oddNote}` : ''}`, moved: sets.map(m => step(m, { hidden })) } : r;
    }
    const part = v => { if (v == null) return null; const s = R.swap(v, p); return s.hits.length ? s : null; };
    const sets = fit.map(m => ({ m, now: R.swap(m.text, p), swipe: part(m.swipe), shownAs: part(m.shownAs) })).filter(x => x.now.hits.length);
    if (!sets.length) return fail(CHANGED);
    const kept = s => ({ hits: s.hits, h: R.mark(s.text) });
    const r = await run(api, b, p, {
        kind: 'chat-replace', target: { find: p.find, replace: p.replace, count: sets.length },
        // (positions, old words and marks, not whole messages: a long chat fits)
        before: { sets: sets.map(({ m, now, swipe, shownAs }) => ({ index: m.index, hits: now.hits, h: R.markOf({ ...m, text: now.text }), was: R.markOf(m), ...(swipe ? { swipe: kept(swipe) } : {}), ...(shownAs ? { shownAs: kept(shownAs) } : {}) })) }, after: null,
        ops: sets.map(({ m, now, swipe, shownAs }) => textOp(m, now.text, swipe?.text, shownAs?.text)),
        check: lines => (sets.every(({ m, now }) => lineHas(lines, m.index, x => x.mes === now.text)) ? null : SAVED_ELSE),
    });
    if (!r.ok) return r;
    return { ...r, note: `Changed ${many(sets.reduce((n, x) => n + x.now.hits.length, 0), 'place')} in ${many(sets.length, 'message')}.${leftNote}`, moved: sets.map(({ m, now, swipe, shownAs }) => step(m, { text: now.text, ...(swipe ? { swipe: swipe.text } : {}), ...(shownAs ? { shownAs: shownAs.text } : {}) })) };
}
// Undo of those, message by message (the chat may have gone on, or lost
// messages before them); one that was edited since is left, and named. rest:
// how many: another Undo looks for them again.
async function undoMany(api, change, e) {
    const all = await readAll(api), flags = e.before.flags, sets = flags || e.before.sets, left = [], moved = [];
    let ops = [], again = [];
    const found = pair(sets, all, twins => twins.every(x => same(x.hits, twins[0].hits)));
    const used = new Set(found.filter(Boolean)), rest = all.filter(m => !used.has(m)), missing = sets.filter((x, i) => !found[i]);
    if (flags) {
        // Edited since, but it is the only one with that date and name: still the message.
        const key = x => JSON.stringify([x.send_date ?? null, x.name, !!x.is_user]), count = (list, f) => list.reduce((n, x) => n.set(f(x), (n.get(f(x)) || 0) + 1), new Map());
        const wants = count(missing, key), has = count(rest, m => key(idOf(m))), by = new Map(rest.map(m => [key(idOf(m)), m]));
        const twice = missing.filter(x => !(wants.get(key(x)) === 1 && has.get(key(x)) === 1));
        for (const m of [...used, ...missing.filter(x => !twice.includes(x)).map(x => by.get(key(x)))]) {
            const op = { kind: 'flag', index: m.index, identity: idOf(m), was: m.text, hidden: !e.after.hidden };
            if (!!m.isSystem === e.after.hidden) { ops.push(op); moved.push(step(m, { hidden: op.hidden })); } else again.push(op); // (the user did it already)
        }
        left.push(...twice.map(x => x.index));
    } else {
        sets.forEach((x, i) => {
            const m = found[i];
            if (!m) return;
            const back = (s, now) => (s && now != null && R.mark(now) === s.h ? R.back(now, s.hits) : undefined);
            const op = textOp(m, R.back(m.text, x.hits), back(x.swipe, m.swipe ?? m.text), back(x.shownAs, m.shownAs));
            ops.push(op);
            moved.push(step(m, { text: op.text, ...(op.swipe !== undefined ? { swipe: op.swipe } : {}), ...(op.shownAs !== undefined ? { shownAs: op.shownAs } : {}) }));
        });
        // As it was already (an Undo before this one): nothing to do, or only to save it.
        const was = pair(missing.map(x => ({ index: x.index, h: x.was })), rest);
        missing.forEach((x, i) => { if (was[i]) again.push(textOp(was[i], was[i].text)); else left.push(x.index); });
    }
    const named = `${many(left.length, 'message')} (${left.slice(0, 12).join(', ')}${left.length > 12 ? ', …' : ''}) changed or deleted since: left as ${left.length === 1 ? 'it is' : 'they are'}.`;
    if (!ops.length && left.length) return fail(`Nothing could be put back: ${named}`);
    const inFile = list => { const l = lines(api, change.file); return list.every(o => lineHas(l, o.index, x => (o.kind === 'flag' ? !!x.is_system === o.hidden : x.mes === o.text))); };
    if (!ops.length && !inFile(again)) ops = again;
    if (ops.length) {
        const res = await send(api, change.target.chatId, ops);
        if (res?.refused) return fail(res.changed ? 'The chat changed while this was put back: nothing was written. Try again.' : res.refused);
        if (!inFile(ops)) return fail('SillyTavern didn\'t save this as expected. Try Undo again.');
    }
    return { ok: true, how: 'item', moved, ...(left.length ? { note: named, rest: left.length } : {}) };
}
// Another card about messages this change (or its Undo) just changed goes on
// from the new texts. moved: what became of each (step). null: not touched.
function follow(p, moved, chatId) {
    if (!moved?.length || !p.shown || p.shown.chatId !== chatId) return null;
    const by = new Map();
    for (const x of moved) by.set(x.h, [...(by.get(x.h) || []), x]);
    const { hits, messages } = p.shown;
    const now = (list, h, index) => { const l = by.get(h); return l?.find(x => x.index === index) || (l?.length === 1 && list.filter(x => x === h).length === 1 ? l[0] : null); };
    if (hits) {
        const marks = hits.map(h => h.h);
        let any = false;
        const next = hits.map(h => {
            const x = now(by.has(h.h) ? marks : [], h.h, h.index);
            if (!x || x.to === x.h) return h;
            any = true;
            const line = h.line === undefined ? undefined : p.op === 'replace_in_chat' ? R.line(x.text, p) || h.line : cutLine(x.text);
            return { ...h, h: x.to, ...(line !== undefined ? { line } : {}) };
        });
        return any ? { ...p, shown: { ...p.shown, hits: next } } : null;
    }
    // (a whole new text was written for the old one: that card isn't about the new one)
    if (!messages?.length || (p.op === 'edit_message' && 'set' in p)) return null;
    const marks = messages.map(x => x.message && R.markOf(lean(x.message)));
    let any = false;
    const next = messages.map((x, i) => {
        const s = marks[i] && now(marks, marks[i], x.index);
        if (!s) return x;
        any = true;
        const m = copy(x.message), sw = Array.isArray(m.swipes) && typeof m.swipes[m.swipe_id] === 'string';
        if (s.message) return { ...x, message: copy(s.message) };
        if (s.hidden !== undefined) m.is_system = s.hidden;
        if (s.text !== undefined) {
            if (sw && s.swipe !== undefined) m.swipes[m.swipe_id] = s.swipe; else if (sw && m.swipes[m.swipe_id] === m.mes) m.swipes[m.swipe_id] = s.text;
            m.mes = s.text;
            if (s.shownAs !== undefined) (m.extra ||= {}).display_text = s.shownAs;
        }
        return { ...x, message: m };
    });
    return any ? { ...p, shown: { ...p.shown, messages: next } } : null;
}
const lean = m => ({ date: m.send_date, name: m.name, isUser: m.is_user, text: String(m.mes ?? '') });

// The messages a proposal is about (shown on its card, checked at Apply).
const touched = p => (p.op === 'edit_message' ? [p.index] : p.op === 'add_message' ? [p.after] : MANY.has(p.op) ? [] : listOf(p))
    .filter(i => Number.isInteger(i) && i >= 0);
// A message as the user sees it: SillyTavern adds things of its own to
// messages in memory (token counts, for one), so whole objects can't be
// compared. The page's chatApply compares the same way.
const fp = m => JSON.stringify([m?.name ?? '', !!m?.is_user, !!m?.is_system, m?.send_date ?? null, m?.mes ?? '', m?.swipe_id ?? null, Array.isArray(m?.swipes) ? m.swipes : null]);
const sameMsg = (a, b) => (a == null || b == null ? a == null && b == null : fp(a) === fp(b));
// The fields an edit or hide changes, as a patch from one version to another.
const patchTo = (from, to) => {
    const fields = {}, extra = {};
    for (const k of ['mes', 'swipes']) if (!same(from?.[k], to?.[k]) && to?.[k] !== undefined) fields[k] = to[k];
    // (a message without is_system counts as shown)
    if (!!from?.is_system !== !!to?.is_system) fields.is_system = !!to?.is_system;
    if (!same(from?.extra?.display_text, to?.extra?.display_text)) extra.display_text = to?.extra?.display_text ?? null;
    return { fields, extra };
};
const lineHas = (all, index, ok) => { try { return ok(JSON.parse(all[index + 1])); } catch { return false; } };
const describe = m => (m ? `${m.is_system ? '(hidden) ' : ''}${String(m.mes ?? '')}` : '(not in the chat)');

// turn.chatId: the chat open when the user sent the message (the one the
// model read). Another chat open by the time the reply ends: the card names
// the turn's chat and has no messages, so Apply refuses.
async function currentOf(api, p, turn = {}) {
    const st = await state(api, touched(p));
    if (turn.chatId && st.chatId !== turn.chatId) return { chatId: turn.chatId, messages: [], ...(MANY.has(p.op) ? { hits: [] } : {}) };
    if (!st.chatId) return null;
    if (MANY.has(p.op)) { const hits = hitsOf(p, await readAll(api, rangeOf(p))); return { chatId: st.chatId, hits, total: st.length }; }
    const out = { chatId: st.chatId, messages: st.messages };
    if (p.op === 'edit_message') {
        const m = st.messages.find(x => x.index === p.index);
        if (m) out.current = String(m.message.mes ?? ''); else out.absent = true;
    }
    return out;
}

const NOT_CHECKED = 'This card wasn\'t checked against a chat when it was made (no chat was open, or SillyTavern didn\'t answer): ask the co-pilot again with the chat open.';
// The right chat is open, SillyTavern isn't busy, its file is there and not newer.
async function reach(api, p, indexes = [], look = () => null) {
    const st = await calm(api, indexes);
    if (!st.chatId || !st.file) return { error: 'No chat is open in SillyTavern: open the chat first.' };
    // A card is only applied to the chat and messages it was checked against.
    if (!p.shown?.chatId) return { error: NOT_CHECKED };
    if (st.chatId !== p.shown.chatId) return { error: NOT_OPEN };
    if (st.busy) return { error: st.busy };
    const bad = look(st);
    if (bad) return { error: bad };
    const rel = `data/${await handleOf(api)}/${st.file}`;
    if (!fs.existsSync(path.join(api.sillytavern.folder(), rel))) return { error: 'This chat\'s file isn\'t in this SillyTavern\'s data folder, so no copy could be kept: nothing was written.' };
    if (await isNewer(api, rel)) return { error: NEWER };
    return { st, rel };
}

// Reads the chat and checks what every change needs: a chat open, the same
// one the card was about, SillyTavern not busy, the messages there and as
// shown, the file in the data folder. need: indexes that must exist; extra:
// indexes read too (the neighbours of deleted messages).
async function begin(api, p, need, extra = []) {
    let at;
    const b = await reach(api, p, [...need, ...extra].filter(i => i >= 0), st => {
        at = new Map(st.messages.map(m => [m.index, m.message]));
        for (const i of need) if (!at.has(i)) return `The open chat has no message ${i}.`;
        const shown = new Map((p.shown.messages || []).map(m => [m.index, m.message]));
        for (const i of need) if (!shown.has(i)) return CHANGED;
        // (find and replace depend only on their own passage: the same message, whatever else changed in it)
        const sameOne = (a, m) => !!a && !!m && a.send_date === m.send_date && a.name === m.name && !!a.is_user === !!m.is_user;
        for (const [i, m] of shown) if (!sameMsg(at.get(i), m) && !('find' in p && sameOne(at.get(i), m))) return CHANGED;
        return null;
    });
    if (b.error) return b;
    const { st, rel } = b;
    return { st, at, rel };
}

// The same chat may have gone on somewhere else (the phone, a second tab): its
// file then has messages this page doesn't know, and a save from here would cut
// them off. The file's last message has to be in the page's chat, at its place.
// (Looked at twice: SillyTavern's own save of something just deleted or swiped
// may still be on its way.)
const NEWER = 'This chat has newer messages in its file than SillyTavern shows here (from your phone, or another tab?). Reload the SillyTavern page, then try again: nothing was written.';
async function isNewer(api, rel) {
    const look = async () => {
        let all;
        try { all = lines(api, rel); } catch { return false; }
        const n = all.length - 1;
        if (n < 1) return false;
        const st = await state(api, [n - 1]);
        const here = st.messages[0]?.message;
        let last;
        try { last = JSON.parse(all[n]); } catch { return false; }
        return n > st.length || !here || here.send_date !== last.send_date || here.name !== last.name || !!here.is_user !== !!last.is_user;
    };
    if (!await look()) return false;
    await new Promise(r => setTimeout(r, 1500));
    return look();
}

// The chat file's lines: [header, ...messages].
const lines = (api, rel) => fs.readFileSync(path.join(api.sillytavern.folder(), rel), 'utf8').split('\n').filter(l => l.trim());
const lineIs = (all, index, m) => { try { return sameMsg(JSON.parse(all[index + 1]), m); } catch { return false; } };
// Every message line once, as fingerprints (a check looks many up).
const fps = all => new Set(all.slice(1).map(l => { try { return fp(JSON.parse(l)); } catch { return ''; } }));

// Copy, change through the page, check the file. A refusal before the write
// (busy, another chat, the chat moved on) keeps nothing to undo.
async function run(api, b, p, { kind, target, before, after, ops, check }) {
    const folder = api.sillytavern.folder();
    const journal = await api.changes.record({ folder, kind, target: { chatId: b.st.chatId, ...target }, before, after, files: [b.rel] });
    const change = { journal, op: p.op, target: { chatId: b.st.chatId, ...target }, file: b.rel };
    let res = null;
    const r = await written(api, journal, change, async () => {
        res = await send(api, b.st.chatId, ops);
        if (res?.refused) throw new Error(res.changed ? CHANGED : res.refused);
        if (res?.made?.[0]) change.added = res.made[0];
    }, async () => {
        const all = lines(api, b.rel);
        if (all.length - 1 !== res.length) return 'SillyTavern didn\'t save the chat as expected. Undo puts it back.';
        return check(all, res, change);
    });
    return !r.ok && res?.refused ? fail(r.error) : r;
}

async function applyChat(api, p) {
    if (MANY.has(p.op)) return applyMany(api, p);
    if (p.op === 'edit_message') {
        const b = await begin(api, p, [p.index]);
        if (b.error) return fail(b.error);
        const m = b.at.get(p.index);
        const r = edited(m.mes, p, 'text');
        if (r.error) return fail(r.error);
        if (r.value === m.mes) return fail('It is already like that: nothing to change.');
        const next = copy(m);
        next.mes = r.value;
        // The shown swipe is the message's text too.
        if (Array.isArray(next.swipes) && Number.isInteger(next.swipe_id) && next.swipe_id >= 0 && next.swipe_id < next.swipes.length) next.swipes[next.swipe_id] = r.value;
        // A translation shown instead of the text would hide the change.
        if (next.extra && Object.hasOwn(next.extra, 'display_text')) delete next.extra.display_text;
        const done = await run(api, b, p, {
            kind: 'chat-messages', target: { index: p.index },
            before: { sets: [{ index: p.index, message: m }] }, after: { sets: [{ index: p.index, message: next }] },
            ops: [{ kind: 'set', index: p.index, expect: m, patch: patchTo(m, next) }],
            check: all => (lineIs(all, p.index, next) ? null : 'SillyTavern saved something else than proposed. Undo puts the message back.'),
        });
        return done.ok ? { ...done, moved: [{ ...step({ ...lean(m), index: p.index }, { text: next.mes }), message: next }] } : done;
    }
    if (p.op === 'add_message') {
        if (!Number.isInteger(p.after) || p.after < -1) return fail('"after" must be a message index (or -1 for the start).');
        const bad = checkValue('text', p.text);
        if (bad || !String(p.text).trim()) return fail(`The message ${bad || 'is empty'}.`);
        const b = await begin(api, p, p.after >= 0 ? [p.after] : []);
        if (b.error) return fail(b.error);
        if (p.after >= b.st.length) return fail(`The open chat has no message ${p.after}.`);
        let name = '';
        if (p.isUser) {
            if (p.name != null && p.name !== b.st.userName) return fail(`Your messages are written as the persona in use ("${b.st.userName}"). Switch persona in SillyTavern to write as someone else.`);
        } else if (b.st.groupId) {
            if (!b.st.members.includes(p.name)) return fail(`In this group chat, "name" must be one of: ${b.st.members.join(', ')}.`);
            name = p.name;
        } else {
            if (p.name != null && p.name !== b.st.characterName) return fail(`In this chat, character messages are written as "${b.st.characterName}".`);
            name = b.st.characterName;
        }
        const index = p.after + 1;
        const prev = p.after >= 0 ? b.at.get(p.after) : null;
        return run(api, b, p, {
            kind: 'chat-message-add', target: { index },
            before: { prev }, after: { isUser: !!p.isUser, name, text: p.text },
            ops: [{ kind: 'insert', index, prev, make: { isUser: !!p.isUser, name, text: p.text } }],
            check: (all, res) => {
                const m = res.made?.[0];
                return m && m.mes === p.text && lineIs(all, index, m) ? null : 'SillyTavern saved something else than proposed. Undo takes the message out.';
            },
        });
    }
    if (p.op === 'delete_messages') {
        const idx = [...new Set(listOf(p))].sort((a, c) => a - c);
        if (!idx.length || idx.length > MAX_MESSAGES) return fail(`One change can delete 1 to ${MAX_MESSAGES} messages.`);
        const b = await begin(api, p, idx, idx.map(i => i - 1));
        if (b.error) return fail(b.error);
        // Each with the message before it in the chat as it is now (Undo puts them back there).
        const removed = idx.map(i => ({ index: i, message: b.at.get(i), prev: i > 0 ? b.at.get(i - 1) : null }));
        const length = b.st.length;
        return run(api, b, p, {
            kind: 'chat-messages-delete', target: { indexes: idx },
            before: { removed }, after: null,
            ops: [...removed].reverse().map(x => ({ kind: 'remove', index: x.index, expect: x.message })),
            check: all => (all.length - 1 === length - idx.length ? null : 'SillyTavern didn\'t save the chat as expected. Undo puts the messages back.'),
        });
    }
    return fail('Applying this kind of change comes in the next version of the co-pilot.');
}

// Undo, per message. choice: undefined (decide), 'mine' (put it back over a
// later change), 'keep' is handled by the caller.
async function undoChat(api, change, e, { choice } = {}) {
    const st = await calm(api);
    if (!st.chatId) return fail('Open the chat this change was made in, then Undo.');
    if (st.chatId !== change.target.chatId) return fail('The chat this change was made in isn\'t open in SillyTavern: open it, then Undo.');
    if (st.busy) return fail(st.busy);
    const file = change.file || e.files[0].rel;
    if (await isNewer(api, file)) return fail(NEWER);
    if (change.op === 'replace_in_chat' || e.before?.flags) { try { return await undoMany(api, change, e); } catch (err) { return fail(err.message || String(err)); } }
    const mine = choice === 'mine';
    let ops, check, conflict;
    if (change.op === 'add_message') {
        const m = change.added;
        if (!m) return fail('The added message wasn\'t read back, so it can\'t be found again.');
        const ident = { send_date: m.send_date, name: m.name, is_user: m.is_user };
        ops = [{ kind: 'remove', index: change.target.index, ...(mine ? { identity: ident } : { expect: m }), search: true }];
        conflict = async () => ({ current: describe((await state(api, [change.target.index])).messages[0]?.message), before: '(no message)', after: m.mes });
        check = all => (fps(all).has(fp(m)) ? 'The message is still there.' : null);
    } else if (change.op === 'delete_messages') {
        const removed = e.before.removed;
        const now = await state(api, removed.map(x => x.index));
        const still = removed.filter(x => sameMsg(now.messages.find(m => m.index === x.index)?.message, x.message));
        if (still.length === removed.length) return { ok: true, how: 'nothing to undo', note: 'The messages were never deleted.' };
        if (still.length) return fail('Some of these messages are still in the chat, so Undo can\'t tell where the others belong: nothing was written.');
        ops = removed.map(x => ({ kind: 'insert', index: x.index, message: x.message, ...(mine ? {} : { prev: x.prev }) }));
        conflict = async () => ({ current: 'The messages around them changed since.', before: removed.map(x => x.message.mes).join('\n'), after: '(deleted)' });
        check = all => (removed.every(x => lineIs(all, x.index, x.message)) ? null : 'SillyTavern saved something else. The messages may be in other places.');
    } else {
        const sets = e.before.sets.map((x, k) => ({ index: x.index, before: x.message, after: e.after.sets[k].message }));
        ops = sets.map(x => ({ kind: 'set', index: x.index, patch: patchTo(x.after, x.before), search: true,
            ...(mine ? { identity: { send_date: x.before.send_date, name: x.before.name, is_user: x.before.is_user } } : { expect: x.after }) }));
        conflict = async () => {
            const now = await state(api, sets.map(x => x.index));
            return { current: sets.map(x => describe(now.messages.find(m => m.index === x.index)?.message)).join('\n'), before: sets.map(x => describe(x.before)).join('\n'), after: sets.map(x => describe(x.after)).join('\n') };
        };
        check = all => { const have = fps(all); return sets.every(x => have.has(fp(x.before))) ? null : 'SillyTavern saved something else than expected.'; };
    }
    try {
        const res = await send(api, change.target.chatId, ops);
        if (res?.refused) {
            if (!res.changed) return fail(res.refused);
            if (mine) return fail('That message can\'t be found for sure (it is gone, or several messages look the same): nothing was written.');
            return { conflict: await conflict() };
        }
        const problem = check(lines(api, file));
        return problem ? fail(problem) : { ok: true, how: 'item' };
    } catch (err) {
        return fail(err.message || String(err));
    }
}

// Several new messages in one reply. An add after the same message as an
// earlier add, or after a message that doesn't exist yet but the earlier add
// makes (message count = chat length when the reply was read), goes right
// after that earlier add's message. Returns, per proposal, the position of
// the add it is chained to (or null).
function chainAdds(proposals, messageCount) {
    let last = null; // { i, after }
    return proposals.map((p, i) => {
        if (p.op !== 'add_message') return null;
        let to = null;
        if (last && (p.after === last.after || (p.after === last.after + 1 && p.after >= messageCount))) to = last.i;
        last = { i, after: p.after };
        return to;
    });
}

// The order Apply all takes new messages in: the highest anchor first (an add
// moves every message after it, so lower anchors stay where the card showed
// them), each chain in reply order right after its first message.
function addOrder(proposals) {
    const adds = proposals.filter(p => p.op === 'add_message');
    const byId = new Map(adds.map(p => [p.id, p]));
    const rootOf = p => { let r = p; const seen = new Set(); while (r.chainTo && byId.has(r.chainTo) && !seen.has(r.id)) { seen.add(r.id); r = byId.get(r.chainTo); } return r; };
    const roots = adds.filter(p => !p.chainTo || !byId.has(p.chainTo));
    roots.sort((a, b) => b.after - a.after);
    return roots.flatMap(r => adds.filter(p => rootOf(p) === r).map(p => p.id));
}

module.exports = { NOT_OPEN, readAll, reach, OPS, MANY, MAX_MESSAGES, listOf, follow, applyChat, undoChat, currentOf, chainAdds, addOrder };
