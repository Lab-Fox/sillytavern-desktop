// Co-pilot: how much room a reply gets, and fitting a request into the
// profile's context. A local model given more than its context cuts from the
// front, where the instructions are, so nothing is sent that doesn't fit.
'use strict';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Tokens kept for the reply, thinking included: a quarter of the context, 1,024
// to 4,096; more when the profile's preset allows longer replies (maxReply, its
// "Max Response Length"), still at most a quarter. A shorter one in the preset is
// meant for chat messages: it doesn't count here.
const MIN_ROOM = 1024, MORE = 16000;
const replyRoom = (maxContext, maxReply = 0) => Math.max(maxContext ? clamp(Math.floor(maxContext / 4), MIN_ROOM, 4096) : 4096, Math.min(maxReply || 0, maxContext ? Math.floor(maxContext / 4) : 8192));
// A cut-off reply gets one retry with more room: at most a third of the context,
// and never more than the preset allows or 16,000.
const retryRoom = (maxContext, room, maxReply = 0) => Math.max(room, Math.min(Math.max(room * 2, MORE), maxContext ? Math.floor(maxContext / 3) : 8192, Math.max(MORE, maxReply || 0)));
// Code is long: more room for a reply while an extension is built, if the context has it.
const buildRoom = (maxContext, maxReply = 0) => (maxContext ? Math.max(replyRoom(maxContext, maxReply), Math.min(MORE, Math.floor(maxContext / 3))) : 8192);
// What gives a reply more room: the context when that is what held it back, else the preset's limit.
// (own: a connection of the co-pilot's own has these in the panel)
const moreRoom = (maxContext, wanted, had, own = false) => (maxContext && (had < wanted || had >= Math.floor(maxContext / 3))
    ? `raise the context ${own ? 'under "Settings for this model"' : 'size in the profile\'s preset'} if the model can take more` : own ? 'raise "Longest reply" under "Settings for this model"' : 'raise "Max Response Length" in the profile\'s preset');
// Characters of lookup results one turn may read: with a big context about two fifths of it.
const readBudget = maxContext => (maxContext ? Math.max(clamp(maxContext * 2, 8000, 80000), Math.min(Math.floor(maxContext * 1.6), 1200000)) : 80000);
// Characters of one result: more with a big context, so a long preset or lorebook is read in one go.
const resultMax = maxContext => clamp(Math.floor((maxContext || 0) / 4), 20000, 120000);
// Characters of a web page at once.
const pageMax = maxContext => clamp(Math.floor((maxContext || 0) / 10), 12000, 50000);
// Characters of results from earlier messages that stay whole, so a follow-up doesn't read
// everything again: with a big context all of them, until the older part is summarized (none with
// a small one: there they go back as a line each).
const BIG = 100000;
const keepResults = maxContext => (maxContext >= BIG ? Infinity : maxContext >= 32000 ? Math.min(60000, Math.floor(maxContext / 2)) : 0);

// Tokens the older messages may take before they are summarized. at: how full the context may get, in
// percent (the user's choice); left: the room there is for them; room: kept for the reply. What goes along
// anyway counts, but a summary must always be worth it, and come before anything has to be left out.
const AT = 80, ATS = [30, 40, 50, 60, 70, 80, 90];
function olderMost(maxContext, { at = AT, left = Infinity, room = 0 } = {}) {
    if (!maxContext || left === Infinity) return Infinity;
    const fixed = maxContext * (1 - SPARE) - room - left;
    return Math.floor(clamp(maxContext * (at / 100) - fixed, Math.min(left * 0.4, 12000), left * 0.9));
}

// A reply cut to what it said (its proposals and lookups were replayed as stubs already).
// (of a reply with tool calls: its text; the results go with the calls)
function sayOnly(m) {
    if (m.role === 'tool') return [];
    if (m.role !== 'assistant') return m;
    if (m.tool_calls) return m.content ? { role: 'assistant', content: m.content } : [];
    try { return { role: 'assistant', content: JSON.stringify({ say: JSON.parse(m.content).say ?? '' }) }; } catch { return m; }
}

// older: the conversation before the running turn; running: the running turn
// (the user's last typed message and what followed it). Shortens the older
// part until system + history + tail + room fits (left: the tokens there were
// for the older part): first replies keep only
// what they said, then the oldest turns go (a note says how many). The
// system part, the tail and the running turn are never cut.
// A margin: each message costs a few tokens of the chat template, and the
// model's tokenizer may count more than SillyTavern's.
// What counts of a message: its text, its tool calls, and the thinking that goes along.
const textOf = m => (m.tool_calls ? `${m.content}${JSON.stringify(m.tool_calls)}${m.reasoning_content || ''}` : m.content);
const PER_MESSAGE = 4;
const SPARE = 0.03;
// pinned: messages before the older part that always stay (the session record).
async function fit({ system, pinned = [], older = [], running = [], tail = '', maxContext, room, count }) {
    const sizes = msgs => count(msgs.map(textOf)).then(n => n.reduce((a, x) => a + x, 0) + PER_MESSAGE * msgs.length);
    const before = older.length ? await sizes(older) : 0;
    const r = await fitOlder({ system, pinned, older, running, tail, maxContext, room, count, sizes });
    return r.ok ? { ...r, older: before, history: [...pinned, ...r.history] } : r;
}
async function fitOlder({ system, pinned, older, running, tail, maxContext, room, count, sizes }) {
    if (!maxContext) return { ok: true, left: Infinity, history: [...older, ...running] };
    const fixed = (await count([system, tail, ...[...pinned, ...running].map(textOf)])).reduce((a, n) => a + n, 0) + PER_MESSAGE * (1 + pinned.length + running.length);
    const limit = Math.floor(maxContext * (1 - SPARE)) - room - fixed;
    if (limit < 0) return { ok: false, over: -limit };
    if (await sizes(older) <= limit) return { ok: true, left: limit, history: [...older, ...running] };
    let kept = older.flatMap(sayOnly);
    if (await sizes(kept) <= limit) return { ok: true, left: limit, history: [...kept, ...running] };
    // Drop whole turns from the front (a turn starts at a user message).
    let dropped = 0;
    while (kept.length) {
        let next = kept.findIndex((m, i) => i > 0 && m.role === 'user');
        if (next < 0) next = kept.length;
        dropped += next;
        kept = kept.slice(next);
        const note = { role: 'user', content: `(${dropped} earlier messages not shown.)` };
        if (await sizes([note, ...kept]) <= limit) return { ok: true, left: limit, history: [note, ...kept, ...running] };
    }
    const note = { role: 'user', content: `(${dropped} earlier messages not shown.)` };
    return { ok: true, left: limit, history: dropped && await sizes([note]) <= limit ? [note, ...running] : [...running] };
}

// Tokens the next lookup results may take. left: what the request had for the
// older conversation (that part can be shortened); reply: the tokens of the
// reply that asks; room: kept for the answer; earlier: the turn's results so
// far. When it gets tight, the answer's room and the earlier results give way.
const RESULT_MIN = 1200;
function resultRoom({ left = Infinity, reply = 0, room = MIN_ROOM, earlier = 0 }) {
    if (left === Infinity) return Infinity;
    const free = left - reply - 4 * PER_MESSAGE;
    if (free >= RESULT_MIN) return free;
    return clamp(free + Math.max(0, room - MIN_ROOM) + earlier, 150, RESULT_MIN);
}

// What the panel says when a request can't fit: the biggest ticked items
// first; or, when unticking wouldn't be enough, that the context is too small.
function tooBigMessage(over, items = [], maxContext = 0, own = false) {
    const n = x => Math.round(x).toLocaleString('en-US');
    if (maxContext && items.reduce((sum, i) => sum + (i.tokens || 0), 0) < over) {
        return own ? `This context (${n(maxContext)} tokens) is too small for the co-pilot. Raise it under "Settings for this model" if the model can take more, or pick another model.` : `This profile's context (${n(maxContext)} tokens) is too small for the co-pilot. Raise the context size in the profile's preset if the model can take more, or pick another Connection Profile.`;
    }
    const big = items.filter(i => i.tokens > 0).sort((a, b) => b.tokens - a.tokens).slice(0, 3);
    const which = big.length ? ` (largest: ${big.map(i => `"${i.label}" (about ${n(i.tokens)} tokens)`).join(', ')})` : '';
    return `This request is too big for the ${own ? 'model' : 'profile'}'s context (about ${n(over)} tokens over). Untick some items in the list below${which}.`;
}

module.exports = { AT, ATS, BIG, pageMax, olderMost, textOf, MIN_ROOM, buildRoom, moreRoom, replyRoom, retryRoom, readBudget, resultMax, keepResults, resultRoom, fit, tooBigMessage };
