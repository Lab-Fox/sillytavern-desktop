// A chat with versions. messages: what is shown, in order. rest: the other versions and what followed them. Every message knows
// the one before it (up) and, once it was left, the one that followed it last (down). A chat of 1.0.0 has neither: it is one line.
'use strict';

function link(chat) { let up = null; for (const m of chat.messages) { m.up = up; up = m.id; } if (!Array.isArray(chat.rest)) chat.rest = []; return chat; }
const all = chat => [...chat.messages, ...chat.rest];
const byTime = (a, b) => a.at - b.at;
const kids = (chat, up) => all(chat).filter(m => m.up === up).sort(byTime);
// (also the order of the versions: no two at the same moment)
const stamp = chat => all(chat).reduce((n, m) => Math.max(n, (m.at || 0) + 1), Date.now());
const remember = chat => chat.messages.forEach((m, i) => { const next = chat.messages[i + 1]; if (next) m.down = next.id; });

// Shown from now on: everything up to this message (null: nothing). What came after it stays as another version.
function cutAfter(chat, id) {
    const at = id === null ? 0 : chat.messages.findIndex(m => m.id === id) + 1;
    if (id !== null && !at) throw new Error('That message isn\'t there any more.');
    remember(chat); chat.rest.push(...chat.messages.splice(at)); return chat;
}
// Shown from now on: this message, what led to it, and what followed it last.
function show(chat, id) {
    const list = all(chat), by = new Map(list.map(m => [m.id, m])); let m = by.get(id);
    if (!m) throw new Error('That message isn\'t there any more.');
    remember(chat);
    const line = [], seen = new Set();
    for (let x = m; x && !seen.has(x.id); x = by.get(x.up)) { line.unshift(x); seen.add(x.id); }
    for (;;) { const next = kids(chat, m.id).filter(x => !seen.has(x.id)); if (!next.length) break; m = next.find(x => x.id === m.down) || next.at(-1); line.push(m); seen.add(m.id); }
    chat.rest = list.filter(x => !seen.has(x.id)); chat.messages = line; return chat;
}
// A message without anything after it is taken out. If it had other versions, the one shown before it is shown.
function drop(chat, id) {
    const m = all(chat).find(x => x.id === id); if (!m) return chat;
    chat.messages = chat.messages.filter(x => x !== m); chat.rest = chat.rest.filter(x => x !== m);
    if ((chat.messages.at(-1)?.id ?? null) === m.up && m.up && kids(chat, m.up).length) show(chat, m.up);
    return chat;
}
const versions = (chat, m, list = kids(chat, m.up)) => { const i = list.findIndex(x => x.id === m.id); return list.length > 1 && i >= 0 ? { n: i + 1, of: list.length, prev: list[i - 1]?.id || null, next: list[i + 1]?.id || null } : null; };
function view(chat) {
    const by = new Map(); for (const m of all(chat)) { if (!by.has(m.up)) by.set(m.up, []); by.get(m.up).push(m); } for (const l of by.values()) l.sort(byTime);
    return chat.messages.map(m => { const v = versions(chat, m, by.get(m.up)); return v ? { ...m, v } : m; });
}
module.exports = { link, all, stamp, cutAfter, show, drop, versions, view };
