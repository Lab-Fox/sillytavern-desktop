// Co-pilot: one message of a conversation taken out, a new session that goes on from a message, and back to a message (Batch 79).
// Only the session's own data; what is undone in SillyTavern for "Go back to here" goes through main.cjs (undoOne).
// A unit is what one sees as a message: the user's own, or the whole answer to it with what was looked up for it.
'use strict';
const crypto = require('crypto');

const copy = v => JSON.parse(JSON.stringify(v));
// A change that is in SillyTavern and can still be taken back
const live = p => !!p.change && (['applied', 'failed'].includes(p.state) || (p.state === 'undone' && !!p.undoRest));
const changesOf = list => list.flatMap(m => m.proposals || []).filter(live);

// (an answer ends here: nothing is looked up or corrected after it. Two answers can follow each other when the message between them was deleted)
const ends = m => m.role === 'user' || (m.role === 'assistant' && !m.lookups && !m.again);
// → [from, to) of the unit that message i belongs to
function unitOf(messages, i) {
    if (!messages[i]) throw new Error('That message isn\'t there any more.');
    if (messages[i].role === 'user') return [i, i + 1];
    let a = i, b = i + 1;
    while (a > 0 && !ends(messages[a - 1])) a--;
    while (b < messages.length && messages[b].role !== 'user' && !ends(messages[b - 1])) b++;
    return [a, b];
}
// How many answers stand behind message at
const answersAfter = (messages, at) => { const l = messages.slice(at + 1).filter(m => !m.gone); return l.filter((m, i) => m.role === 'assistant' && (ends(m) || i === l.length - 1)).length; };
// What stays of messages that are taken out while their changes are still in SillyTavern: an empty place that keeps their Undo.
// (invalid: no part of what the AI gets)
const keeper = list => { const p = changesOf(list); return p.length ? [{ role: 'assistant', content: '', invalid: true, gone: true, proposals: p, at: list.at(-1).at }] : []; };
// The session without messages a to b (b left out). The record of the older part is made anew when it told of them.
function without(s, a, b) {
    const next = { ...s, messages: [...s.messages.slice(0, a), ...keeper(s.messages.slice(a, b)), ...s.messages.slice(b)] };
    if (s.summary?.upTo > a) delete next.summary;
    return next;
}
// The plan as it was after message b - 1 (each message of the user has the one from before it)
const planAt = (s, b) => (b >= s.messages.length ? s.steps : s.messages.slice(b).find(m => m.role === 'user')?.plan);
// A new session with everything up to b. Its cards are copies: changes that are in SillyTavern stay with the session they were made in.
function branch(s, b, { id, name, now = Date.now(), text = x => x }) {
    const ids = new Map(), messages = copy(s.messages.slice(0, b)).filter(m => !m.gone), plan = planAt(s, b);
    for (const p of messages.flatMap(m => m.proposals || [])) { const was = p.id; p.id = crypto.randomBytes(4).toString('hex'); ids.set(was, p.id); }
    for (const p of messages.flatMap(m => m.proposals || [])) {
        if (p.chainTo) p.chainTo = ids.get(p.chainTo) || p.chainTo;
        if (p.change) { if (['applied', 'failed'].includes(p.state)) p.state = 'kept'; for (const k of ['change', 'conflict', 'undoError', 'undoNote', 'undoRest', 'reload', 'writing', 'error']) delete p[k]; }
    }
    for (const r of messages.flatMap(m => m.remembered || [])) delete r.change; // (taken back there)
    const keep = Object.fromEntries(['askOnly', 'about', 'guided', 'plain', 'private', 'touched'].filter(k => k in s).map(k => [k, s[k]]));
    return { ...keep, id, name, createdAt: now, updatedAt: now, messages, context: copy(s.context || []).map(text).filter(Boolean), ...(plan?.length ? { steps: copy(plan) } : {}), ...(b >= s.messages.length && s.build ? { build: copy(s.build) } : {}), ...(s.summary?.upTo <= b ? { summary: copy(s.summary) } : {}) };
}
// "Name (branch)", and a number when there is one
function nameFor(name, taken) {
    const base = String(name).replace(/ \(branch(?: \d+)?\)$/, '').slice(0, 66);
    for (let i = 1; ; i++) { const n = `${base} (branch${i > 1 ? ` ${i}` : ''})`; if (!taken.includes(n)) return n; }
}
// What came after message b - 1: how many messages one sees, and the changes made since then, the newest first. (Also changes from an
// earlier card that was applied later.) madeAt(p): when
function since(s, b, madeAt) {
    const rest = s.messages.slice(b), from = rest[0]?.at ?? Infinity, late = new Set(rest.flatMap(m => m.proposals || []).map(p => p.id));
    const changes = changesOf(s.messages).filter(p => late.has(p.id) || madeAt(p) >= from).map((p, i) => [madeAt(p), p, i]).sort((x, y) => y[0] - x[0] || y[2] - x[2]).map(x => x[1]);
    let seen = 0; for (let i = 0; i < rest.length; i = unitOf(rest, i)[1]) if (!rest[i].gone) seen++; // (an answer that was stopped while it looked things up is one, too)
    return { messages: seen, changes };
}
// Back to message b - 1 (what couldn't be undone keeps its place, with its Undo)
const backTo = (s, b) => { const plan = planAt(s, b), next = without(s, b, s.messages.length); if (plan?.length) next.steps = copy(plan); else if (b < s.messages.length) delete next.steps; if (b < s.messages.length) delete next.build; return next; };
// The messages that were taken out, back in their places, with their cards as they are by now.
function bringBack(before, now) {
    const cards = new Map(now.messages.flatMap(m => m.proposals || []).map(p => [p.id, p])), next = copy(before);
    for (const m of next.messages) if (m.proposals) m.proposals = m.proposals.map(p => cards.get(p.id) || p);
    return { ...now, messages: next.messages, ...(before.steps ? { steps: next.steps } : {}), ...(before.build ? { build: next.build } : {}), ...(before.summary ? { summary: next.summary } : {}) };
}
module.exports = { answersAfter, unitOf, without, branch, nameFor, since, backTo, bringBack, changesOf, live };
