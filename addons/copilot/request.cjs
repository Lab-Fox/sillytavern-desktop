// Co-pilot: builds the messages of a request from four zones, stable to live:
// - base: the built-in instructions, the same for every request of a tier;
// - session: house rules, memory and the setup snapshot, fixed for a session;
// - history: the conversation so far (append-only);
// - tail: what is open now, the ticked material, attached playbooks and a
//   short reminder, rebuilt for every request and never stored.
// Base and session go in one system message, base first, so the start of every
// request stays the same and providers and local servers can reuse it. The
// tail goes on the last user-role message (two messages of the same role in a
// row would trip strict chat templates, so those are merged).
'use strict';

const SEPARATOR = '\n\n---\n\n';

function merged(messages) {
    const out = [];
    for (const m of messages) {
        const last = out.at(-1);
        // (a tool call and each result stay messages of their own)
        if (last && last.role === m.role && m.role !== 'tool' && !m.tool_calls && !last.tool_calls) last.content = `${last.content}\n\n${m.content}`;
        else out.push({ ...m, content: String(m.content ?? '') });
    }
    return out;
}

const system = (base, session = '') => (session ? `${base}${SEPARATOR}${session}` : base);

function build({ base, session = '', history = [], tail = '' }) {
    const msgs = merged(history);
    if (tail) {
        let i = msgs.length - 1;
        while (i >= 0 && msgs[i].role !== 'user' && msgs[i].role !== 'tool') i--;
        if (i >= 0) msgs[i].content = `${msgs[i].content}\n\n${tail}`;
        else msgs.push({ role: 'user', content: tail });
    }
    return [{ role: 'system', content: system(base, session) }, ...msgs];
}

module.exports = { build, system, merged, SEPARATOR };
