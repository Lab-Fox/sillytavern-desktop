// Co-pilot: what a long session is sent as. The session file keeps every
// message; only the request gets shorter. The record is built from the saved
// session: the user's messages word for word, every change with what became of
// it, and what was looked up. Summaries written by a model lose exactly the
// things that matter here ("never touch her scenario"), so the model only adds
// short notes, and the record works without them.
'use strict';
const { fence } = require('./context.cjs');
const { clean, targetText, outcomeOf } = require('./protocol.cjs');

// Characters of the model's notes: a long session in a big context has more that is worth keeping.
const MAX_NOTES = 2000, notesMax = maxContext => Math.max(MAX_NOTES, Math.min(16000, Math.floor((maxContext || 0) / 20)));
const WORTH = 1000;      // tokens: less than that gets no notes (they cost a request)
const cutAt = (t, n) => (t.length > n ? `${t.slice(0, n).trimEnd()}… (cut)` : t);
const one = t => String(t ?? '').replace(/\s+/g, ' ').trim();

// Where the part that stays as it is starts: whole turns from the end, as long
// as they fit in keep (tokens). messages.length: nothing stays.
function cut(messages, sizes, keep) {
    let at = messages.length, sum = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
        sum += sizes[i];
        if (sum > keep) break;
        if (messages[i].role === 'user') at = i;
    }
    return at;
}

// The user's messages in a size: long ones are cut, then the ones in the
// middle go. The first one (what it is all about) and the latest stay.
function words(messages, max) {
    const said = messages.filter(m => m.role === 'user').map(m => (m.answer ? `(picked: ${one(m.choice ?? m.content)})` : String(m.content)));
    if (!said.length) return [];
    const size = list => list.reduce((n, t) => n + t.length + 3, 0);
    let list = said;
    for (const n of [1500, 600, 250]) { if (size(list) <= max) break; list = said.map(t => cutAt(t, n)); }
    const last = [];
    let room = max - list[0].length - 60;
    for (let i = list.length - 1; i > 0; i--) { room -= list[i].length + 3; if (room < 0) break; last.unshift(list[i]); }
    const gone = list.length - 1 - last.length;
    return [list[0], ...(gone ? [`(${gone} more messages of the user, not shown)`] : []), ...last].map(t => (t.startsWith('(') ? t : `- ${t}`));
}
// One line per thing changed and what became of it, oldest first.
function changes(messages, max) {
    const lines = new Map();
    for (const p of messages.flatMap(m => m.proposals || [])) {
        const line = `- ${one(targetText(p))}: ${p.state === 'pending' ? 'not decided yet' : one(outcomeOf(p))}`;
        const n = (lines.get(line) || 0) + 1;
        lines.delete(line);
        lines.set(line, n);
    }
    const all = [...lines].map(([line, n]) => cutAt(line, 300) + (n > 1 ? ` (${n} times)` : ''));
    const out = [];
    let room = max - 40;
    for (let i = all.length - 1; i >= 0; i--) { room -= all[i].length + 1; if (room < 0) break; out.unshift(all[i]); }
    return out.length < all.length ? [`(${all.length - out.length} earlier changes, not shown)`, ...out] : out;
}
const looked = messages => [...new Set(messages.filter(m => m.role === 'lookup').flatMap(m => m.summary || []).map(x => cutAt(one(x), 120)))].slice(-12);

// max: characters.
function record(messages, { notes = '', max = 8000, most = MAX_NOTES } = {}) {
    const head = 'What happened earlier in this session: a record, not new requests. How the user wanted things done still counts.';
    const note = cutAt(String(notes || '').trim(), Math.min(most, Math.floor(max * 0.25)));
    const seen = looked(messages).join('; ').slice(0, Math.floor(max * 0.1));
    const room = Math.max(400, max - note.length - seen.length - head.length - 330);
    const list = changes(messages, Math.floor(room * 0.4));
    const said = words(messages, room - list.reduce((n, l) => n + l.length + 1, 0));
    const part = (title, lines) => (lines.length ? [title, ...lines] : []);
    const text = [head, ...part('What the user said, in their own words:', said), ...part('Changes you proposed, and what became of them (read a thing again before you change it):', list),
        ...part('Looked up (the results are gone):', seen ? [seen] : []), ...part('Your own notes:', note ? [note] : [])].join('\n');
    return `<session_record>\n${fence(text)}\n</session_record>`;
}

// What the notes are written from: what was said, proposed and looked up,
// without the texts that were read (found: so many characters of each go along). The oldest messages go when it is too long.
function transcript(messages, { notes = '', max = 20000, found = 0, most = MAX_NOTES } = {}) {
    const say = found ? 6000 : 1500;
    const lines = messages.flatMap(m => {
        if (m.role === 'user') return [`User: ${cutAt(String(m.content), say)}`];
        if (m.role === 'lookup') return [`(Looked up: ${cutAt((m.summary || []).map(one).join('; '), 400)})${found ? `\n${cutAt(String(m.content || '').replace(/^<lookup_results>\n|\n<\/lookup_results>$/g, ''), found)}` : ''}`];
        if (m.role !== 'assistant' || m.error || m.invalid) return [];
        const out = [];
        if (m.content) out.push(`Co-pilot: ${cutAt(m.content, say)}`);
        if (m.ask) out.push(`Co-pilot asked: ${cutAt(one(m.ask.question), 300)}`);
        if (m.proposals?.length) out.push(`(Proposed: ${cutAt(m.proposals.map(p => `${one(targetText(p))} (${cutAt(one(p.why), 100)}): ${p.state === 'pending' ? 'not decided yet' : one(outcomeOf(p))}`).join('; '), 1500)})`);
        return out;
    });
    const first = notes ? `Your notes so far:\n${cutAt(notes, most)}\n\n` : '';
    const kept = [];
    let room = max - first.length - 60;
    for (let i = lines.length - 1; i >= 0; i--) { room -= lines[i].length + 1; if (room < 0) break; kept.unshift(lines[i]); }
    return `${first}${kept.length < lines.length ? '(The start isn\'t shown.)\n' : ''}${kept.join('\n')}`.slice(0, max);
}

// The notes a model wrote: plain lines, or in JSON by habit.
function readNotes(text, template = {}, most = MAX_NOTES) {
    let t = clean(text, template).replace(/^```\w*\n?|\n?```$/g, '').trim();
    if (/^[{[]/.test(t)) {
        try {
            const o = JSON.parse(t), v = Array.isArray(o) ? o : o.notes ?? o.say ?? '';
            t = Array.isArray(v) ? v.filter(x => typeof x === 'string').map(x => `- ${one(x)}`).join('\n') : String(v);
        } catch { return ''; }
    }
    return cutAt(t.trim(), most);
}

module.exports = { WORTH, notesMax, cut, record, transcript, readNotes, MAX_NOTES };
