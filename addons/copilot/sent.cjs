// Co-pilot: what a reply was made from. SillyTavern keeps the prompt it sent
// for each reply (the Prompt button on a message reads the same record). Here
// it is sorted: which messages of the chat were in it, which lorebook entries,
// which parts of the card, and what is left. Pure: everything comes from the
// page (the app's sentPrompt, chatMessages, loreEntries).
'use strict';
const keys = require('./keys.cjs');

const PARTS = ['chat', 'card', 'persona', 'lorebooks', 'notes', 'other'];
const LABEL = { chat: 'Chat', card: 'Card', persona: 'Persona', lorebooks: 'Lorebooks', notes: 'Notes', other: 'Preset prompts and the rest' };
const BRIEF = 30; // a text this short has to fill a line: "the old harbor" also stands in other texts
const SAME = 300; // places of the same text looked at

const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const normed = new WeakMap(); // (the same messages are looked at for two replies)
const normOf = m => { let n = normed.get(m); if (n === undefined) { n = norm(m.text); normed.set(m, n); } return n; };
const bare = t => t.replace(/^[^:\n]{1,60}: /, ''); // "Name: " in front
const wordsOf = t => new Set(t.toLowerCase().match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]|[\p{L}\p{N}]+/gu) || []);
// Two versions of one text (edited, renamed, shortened)?
function alike(a, b) {
    const [x, y] = a.length < b.length ? [a, b] : [b, a];
    if (x.length >= 20 && y.includes(x)) return true;
    const p = wordsOf(a), q = wordsOf(b);
    let n = 0;
    for (const w of p) if (q.has(w)) n++;
    return n >= 3 && n >= Math.min(p.size, q.size) * 0.5;
}

// Chat Completion: the prompt's own user and assistant messages are the chat.
// → Map(message → { entry, exact })
function byEntries(record, msgs) {
    const list = record.messages.map((m, i) => ({ i, role: m.role, n: norm(m.text), example: /^example_/.test(m.name || '') }));
    const said = list.filter(e => (e.role === 'user' || e.role === 'assistant') && !e.example && e.n), got = new Map();
    const is = (m, e) => e.n === normOf(m) || bare(e.n) === normOf(m);
    let k = msgs.length - 1, j = said.length - 1;
    // Nearly always the end of both is the same.
    for (; k >= 0 && j >= 0; k--) { if (is(msgs[k], said[j])) got.set(msgs[k], { entry: said[j--], exact: true }); else if (!msgs[k].isSystem) break; }
    // What is left: the longest common order, newest first (of messages that
    // say the same, the newest ones count). ends[l]: where the l-th match
    // stands, as far to the end as can be.
    const at = new Map();
    for (let p = j; p >= 0; p--) for (const text of new Set([said[p].n, bare(said[p].n)])) { const l = at.get(text); if (!l) at.set(text, [p]); else if (l.length < SAME) l.push(p); }
    const best = [], ends = [];
    for (let m = k; m >= 0; m--) {
        for (const p of [...(at.get(normOf(msgs[m])) || [])].reverse()) {
            let lo = 0, hi = ends.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (ends[mid] > p) lo = mid + 1; else hi = mid; }
            if (lo < ends.length && ends[lo] >= p) continue;
            ends[lo] = p;
            best[lo] = { m, p, before: lo ? best[lo - 1] : null };
        }
    }
    for (let x = best.at(-1); x; x = x.before) got.set(msgs[x.m], { entry: said[x.p], exact: true });
    // Between two matches: what stands there in the prompt is the same message in another form.
    const place = new Map(said.map((e, p) => [e, p])), used = new Set([...got.values()].map(x => x.entry));
    const stops = [{ i: -1, p: -1 }];
    msgs.forEach((m, i) => { if (got.has(m)) stops.push({ i, p: place.get(got.get(m).entry) }); });
    stops.push({ i: msgs.length, p: said.length });
    for (let s = stops.length - 1; s > 0; s--) {
        const left = stops[s - 1], right = stops[s], open = msgs.slice(left.i + 1, right.i), free = said.slice(left.p + 1, right.p).filter(e => !used.has(e));
        if (!open.length || !free.length) continue;
        // Before the first match a preset's own user prompts stand too: there,
        // only a run with replies in it is the chat; one or two have to read alike.
        const run = new Map();
        if (s === 1) {
            let group = [];
            for (const e of free) {
                if (group.length && list.slice(group.at(-1).i + 1, e.i).some(x => x.role === 'system')) group = [];
                group.push(e);
                for (const g of group) run.set(g, group);
            }
        }
        const sure = e => s !== 1 || (run.get(e).length >= 3 && run.get(e).some(x => x.role === 'assistant'));
        let u = open.length - 1;
        for (const e of [...free].reverse()) {
            const fits = m => (m.isUser ? 'user' : 'assistant') === e.role && (sure(e) && !m.isSystem || alike(e.n, normOf(m)));
            let v = u;
            while (v >= 0 && v > u - 200 && !fits(open[v])) v--;
            if (v < 0 || v <= u - 200) continue;
            got.set(open[v], { entry: e, exact: false });
            u = v - 1;
        }
    }
    return got;
}
// Text Completion: one long text. The messages are looked for in it from the
// end; SillyTavern's own count says how many there were.
function byText(record, msgs) {
    const all = record.messages.map(m => norm(m.text)).join(' \u0000 '), got = new Map(), count = Number(record.messagesCount) || 0;
    const last = (p, e) => (e >= p.length ? all.lastIndexOf(p, e - p.length) : -1);
    const find = (text, end) => {
        const at = last(text, end);
        if (at >= 0) return text.length >= 12 || at > end - 400 ? [at, at + text.length] : null;
        if (text.length < 120) return null;
        // (a script may have changed a part: two pieces, about as far from each other as in the message)
        const third = Math.floor(text.length / 3), cuts = [0, third, text.length - 60].map(i => ({ i, at: last(text.slice(i, i + 60), end) })).filter(x => x.at >= 0);
        for (const x of cuts) for (const y of cuts) if (x.i < y.i && y.at > x.at && y.at - x.at <= (y.i - x.i) * 1.5 + 200) return [x.at, y.at + 60];
        return null;
    };
    let end = all.length, gap = 0;
    for (let k = msgs.length - 1; k >= 0 && gap < 12; k--) {
        const where = find(normOf(msgs[k]), end);
        if (!where) { if (!msgs[k].isSystem) gap++; continue; }
        gap = 0;
        end = where[0];
        got.set(msgs[k], { span: where, exact: true });
    }
    if (count) {
        const found = [...got.keys()].reverse();
        while (got.size > count) got.delete(found.shift());
        // (fewer found than sent: the nearest others were in it in another form)
        for (let k = msgs.length - 1; k >= 0 && got.size < count - (record.injected ? 1 : 0); k--) if (!got.has(msgs[k]) && !msgs[k].isSystem) got.set(msgs[k], { exact: false });
    }
    return { got, all };
}

const spansOf = list => { const out = []; for (const i of list) { const l = out.at(-1); if (l && i === l[1] + 1) l[1] = i; else out.push([i, i]); } return out; };
const span = list => { const l = spansOf(list); return l.slice(0, 12).map(([a, b]) => (a === b ? String(a) : `${a} to ${b}`)).join(', ') + (l.length > 12 ? ', …' : ''); };

// Is an entry in this text? It is stored with its macros: what stands between
// them has to be there, in order.
function entryIn(e, around, alone) {
    const pieces = String(e.text || '').split(/\{\{[^{}]*\}\}|<(?:USER|BOT|CHAR)>/i).map(norm).filter(Boolean);
    if (pieces.length === 1 && norm(e.text) === pieces[0]) return pieces[0].length < BRIEF ? alone.has(pieces[0]) : around.includes(pieces[0]);
    const long = pieces.filter(p => p.length >= 8);
    if (!long.some(p => p.length >= 12)) return false;
    let at = 0;
    return long.every(p => { const i = around.indexOf(p, at); if (i < 0) return false; at = i + p.length; return true; });
}

function analyze(record, { chat, entries, settings }) {
    const msgs = chat.filter(m => normOf(m)), text = record.messages.length === 1 && !record.messages[0].role;
    const { got, all } = text ? byText(record, msgs) : { got: byEntries(record, msgs), all: '' };
    // (an empty message goes with the one after it)
    const state = new Map();
    let last = 'no';
    for (let i = chat.length - 1; i >= 0; i--) { const m = chat[i]; if (normOf(m)) last = got.has(m) ? (got.get(m).exact ? 'sent' : 'other') : 'no'; state.set(m, last); }
    const pick = f => chat.filter(m => f(m, state.get(m))).map(m => m.index), sentAt = pick((m, s) => s !== 'no'), not = pick((m, s) => s === 'no');
    const messages = { n: sentAt.length, total: chat.length, sent: span(sentAt), notSent: span(not), notCount: not.length, lost: pick((m, s) => s === 'no' && !m.isSystem), altered: span(pick((m, s) => s === 'other')),
        hidden: span(pick((m, s) => s === 'no' && m.isSystem)), hiddenSince: span(pick((m, s) => s !== 'no' && m.isSystem)) };
    const near = msgs.filter(m => !m.isSystem).slice(-3), fits = !near.length || near.some(m => got.get(m)?.exact);
    // What isn't chat: only there the card, the entries and the notes are looked for.
    const used = new Set([...got.values()].map(x => x.entry?.i).filter(i => i !== undefined));
    let frame = record.messages.filter((m, i) => !used.has(i));
    if (text) {
        let cut = '', at = 0;
        for (const [a, b] of [...got.values()].filter(x => x.span).map(x => x.span).sort((x, y) => x[0] - y[0])) { cut += `${all.slice(at, Math.max(at, a))} \u0000 `; at = Math.max(at, b); }
        frame = [{ role: null, text: cut + all.slice(at) }];
    }
    const around = frame.map(m => norm(m.text)).join(' \u0000 '), alone = new Set(frame.flatMap(m => [norm(m.text), ...String(m.text).split(/[\n\u0000]/).map(norm)]));
    const inIt = s => { const t = norm(s); return t.length > 2 && around.includes(t); };
    const s = record.strings || {}, now = record.now || {}, take = list => list.filter(([, t]) => inIt(t));
    const example = record.messages.filter(m => /^example_/.test(m.name || ''));
    const card = take([['description', s.description], ['personality', s.personality], ['scenario', s.scenario], ...(example.length ? [] : [['example dialogue', s.examples]])]);
    if (example.length) card.push(['example dialogue', example.map(m => m.text).join('\n')]);
    const persona = take([['description', s.persona || now.persona]]);
    const notes = take([['Author\'s Note', s.authorsNote], ['Character\'s Note', now.characterNote], ['summary', s.summary], ['messages found by Vector Storage', s.vectors], ['Data Bank', s.dataBank]]);
    const budget = { left: 300 }, seen = chat.filter(m => !m.isSystem);
    const lore = entries.filter(e => !e.disabled && entryIn(e, around, alone)).map(e => ({ ...e, why: keys.reason(e, seen, settings, budget) }));
    const join = list => list.map(([, t]) => String(t)).join('\n');
    const part = (key, text, of = []) => ({ key, label: LABEL[key], text, of });
    const known = [...card.map(([n, t]) => [t, `the card's ${n}`]), ...persona.map(([, t]) => [t, 'the persona']), ...notes.map(([n, t]) => [t, n]), ...lore.map(e => [e.text, `lorebook entry ${keys.name(e)}`])];
    // The chat as it was sent (Text Completion: as it reads today).
    const sentText = m => {
        const e = got.get(m).entry;
        if (!e) return m.text;
        const t = String(record.messages[e.i].text);
        return norm(t) !== normOf(m) && bare(norm(t)) === normOf(m) ? m.text : t;
    };
    const sent = msgs.filter(m => got.has(m)).map(m => ({ index: m.index, name: m.name, text: sentText(m) }));
    const parts = [part('chat', sent.map(m => m.text).join('\n')), part('card', join(card), card.map(x => x[0])), part('persona', join(persona)), part('lorebooks', lore.map(e => e.text).join('\n')),
        part('notes', join(notes), notes.map(x => x[0])), part('other', rest(frame, known))].filter(p => p.text.trim());
    return { index: record.index, name: record.name, api: record.api, model: record.model, by: record.by || '', preset: record.preset, maxContext: record.maxContext, swipes: record.swipes, pictures: record.pictures || 0, chat: messages, fits,
        // (with who said it: the text a model reads)
        chatText: sent.map(m => [m.index, `#${m.index} ${m.name}: ${m.text}`]), parts, entries: lore.map(e => ({ book: e.book, uid: e.uid, comment: e.comment, position: e.position, why: e.why, text: e.text })) };
}
// The prompt without the messages and the known texts: what the preset added.
function rest(frame, known) {
    const out = [];
    for (const m of frame) {
        if (!norm(m.text) || /^example_/.test(m.name || '')) continue;
        let t = String(m.text).split('\u0000').map(x => x.trim()).filter(Boolean).join('\n[messages of the chat]\n');
        for (const [text, what] of known) { const x = m.role === null ? norm(text) : String(text).trim(); if (x.length > 2 && t.includes(x)) t = t.split(x).join(`[${what}]`); }
        // (only a label is left: nothing of its own)
        if (t.replace(/\[[^\]]*\]/g, '').trim()) out.push(`${m.role ? `${m.role}: ` : ''}${t.trim()}`);
    }
    return out.join('\n');
}

// What people ask for most: which messages it knew.
function sentLine({ index, chat, fits }) {
    const out = [];
    if (fits === false) out.push(`SillyTavern's record doesn't fit the messages before reply ${index} (messages were added, deleted or rewritten since): don't rely on it.`);
    if (!chat.n) out.push(chat.total ? `No message of the chat was recognised in the prompt of reply ${index}.` : `Reply ${index} is the first message.`);
    else if (!chat.notCount) out.push(`All ${chat.total} messages before reply ${index} were sent.`);
    else out.push(`Sent: messages ${chat.sent}. NOT sent: ${chat.notSent}: the AI didn't know those when it wrote reply ${index}.${chat.hidden ? ` (Of them hidden: ${chat.hidden}.)` : ''} (search_messages tells in which message something was said.)`);
    if (chat.n && chat.altered) out.push(`Sent in another form (edited since, or changed by a script): ${chat.altered}.`);
    if (chat.hiddenSince) out.push(`Hidden now, but sent then: ${chat.hiddenSince}.`);
    return out.join(' ');
}

const fmt = n => Number(n || 0).toLocaleString('en-US');
// tokens: { total, parts: { chat, … } }; before: the analysis of the reply before.
function text(a, tokens, before = null) {
    const of = key => a.parts.find(p => p.key === key), share = n => (tokens.total ? ` (${Math.round(n / tokens.total * 100)} %)` : '');
    const size = key => { const n = tokens.parts[key] || 0; return `${fmt(n)} tokens${share(n)}`; };
    const out = [`Reply ${a.index} (${a.name})${[a.api, a.model].some(Boolean) ? `, from ${[a.api, a.model].filter(Boolean).join(', ')}${a.by ? ` (the provider behind it: ${String(a.by).replace(/[<>\s]+/g, ' ')})` : ''}` : ''}${a.preset ? `, preset ${a.preset}` : ''}.`,
        `The AI got about ${fmt(tokens.total)} tokens${a.maxContext ? `; there was room for ${fmt(a.maxContext)}` : ''}.`, sentLine(a)];
    if (a.swipes?.count > 1 && a.swipes.shown !== a.swipes.count - 1) out.push(`SillyTavern only keeps the prompt of the newest of its ${a.swipes.count} swipes: the one on screen may have been made from something else.`);
    if (of('chat')) out.push(`- Chat: ${size('chat')}.`);
    for (const key of ['card', 'persona', 'lorebooks', 'notes', 'other']) if (of(key)) out.push(`- ${LABEL[key]}${of(key).of.length ? ` (${of(key).of.join(', ')})` : ''}: ${size(key)}.`);
    if (a.pictures) out.push(`- ${a.pictures} picture${a.pictures === 1 ? '' : 's'} (not counted).`);
    out.push(a.entries.length ? 'Lorebook entries in it:' : 'No entry of the lorebooks active now was recognised in it.');
    for (const e of a.entries) out.push(`- ${keys.name(e)}: ${e.why}`);
    if (before) {
        const id = e => JSON.stringify([e.book, e.uid]), was = new Set(before.entries.map(id)), is = new Set(a.entries.map(id));
        const come = a.entries.filter(e => !was.has(id(e))), gone = before.entries.filter(e => !is.has(id(e)));
        const list = l => (l.length ? l.map(keys.name).join('; ') : 'none');
        out.push(`Against the reply before (${before.index}): new entries: ${list(come)}; gone: ${list(gone)}.`);
    }
    return out.join('\n');
}

const NONE = 'SillyTavern has no record of a reply in this chat. It keeps the prompt of a reply only for those written in this window, not for imported ones, and only until its prompt records are cleared.';
// Reads all of it from the page. page(name, args): the app's page functions.
// → { records, index, analysis, tokens, before } or throws in plain words.
// chatId: the chat the index belongs to (another one is open by now: its newest reply).
async function gather(page, index = null, { compare = true, chatId = null } = {}) {
    let got = await page('sentPrompt', { index });
    if (chatId !== null && index !== null && got.chatId !== chatId) got = await page('sentPrompt', { index: null });
    if (!got.records.length) throw new Error(NONE);
    if (!got.record) throw new Error(`SillyTavern has no record of message ${got.index} (${index >= got.total ? 'there is no such message' : 'it isn\'t a reply, or it was written elsewhere'}). It has the prompts of: ${span(got.records)}.`);
    const lore = await page('loreEntries', { content: true }), chat = [];
    for (let from = 0; from < got.index;) {
        const r = await page('chatMessages', { from, to: Math.min(got.index - 1, from + 499) });
        if (!r.messages?.length) break;
        chat.push(...r.messages);
        from += r.messages.length;
    }
    const sort = (record, upTo) => analyze(record, { chat: upTo < got.index ? chat.filter(m => m.index < upTo) : chat, entries: lore.entries, settings: lore.settings });
    const analysis = sort(got.record, got.index), cc = got.record.messages.length > 1 ? 5 : 0; // (what each message costs besides its text)
    const { counts } = await page('tokenCounts', { texts: [got.record.messages.map(m => m.text).join('\n'), ...analysis.parts.filter(p => p.key !== 'other').map(p => p.text)] });
    const tokens = { total: counts[0] + cc * got.record.messages.length, parts: {} };
    analysis.parts.filter(p => p.key !== 'other').forEach((p, i) => { tokens.parts[p.key] = counts[i + 1] + (p.key === 'chat' ? cc * analysis.chat.n : 0); });
    tokens.parts.other = Math.max(0, tokens.total - Object.values(tokens.parts).reduce((a, b) => a + b, 0));
    const last = got.records.filter(i => i < got.index).at(-1);
    let before = null;
    if (compare && last !== undefined) { const b = await page('sentPrompt', { index: last }); if (b.record) { await new Promise(r => setImmediate(r)); before = sort(b.record, last); } }
    return { chatId: got.chatId, total: got.total, records: got.records, index: got.index, analysis, tokens, before };
}

// The messages the newest reply no longer got (not the hidden ones). seen: the
// answer before: nothing is read again for the same reply.
// → { chatId, index, lost: [numbers] } or null (no record, or it doesn't fit)
async function known(page, seen = null) {
    const b = await page('sentPrompt', { brief: true });
    if (!b.records.length) return null;
    if (seen && seen.chatId === b.chatId && seen.index === b.index && seen.total === b.total) return seen;
    const got = await page('sentPrompt', { index: b.index }), chat = [];
    if (!got.record || got.chatId !== b.chatId) return null;
    for (let from = 0; from < got.index;) { const r = await page('chatMessages', { from, to: Math.min(got.index - 1, from + 499) }); if (!r.messages?.length) break; chat.push(...r.messages); from += r.messages.length; }
    const a = analyze(got.record, { chat, entries: [], settings: {} });
    return { chatId: got.chatId, index: got.index, total: got.total, lost: a.fits && a.chat.n ? a.chat.lost : [] };
}

// For the panel: the same, as rows, with the texts (cut).
const SHOWN = 20000;
function view(g) {
    const { analysis: a, tokens, before } = g, id = e => JSON.stringify([e.book, e.uid]);
    const was = before && new Set(before.entries.map(id)), is = new Set(a.entries.map(id));
    const row = e => ({ book: e.book, uid: e.uid, comment: e.comment, why: e.why });
    const textOf = p => (p.key === 'chat' ? a.chatText.map(x => x[1]).join('\n') : p.key === 'lorebooks' ? a.entries.map(e => `${keys.name(e)}\n${e.text}`).join('\n\n') : p.text);
    return { chatId: g.chatId, records: g.records, index: g.index, name: a.name, model: a.model, by: a.by, preset: a.preset, maxContext: a.maxContext, total: tokens.total, swipes: a.swipes, pictures: a.pictures, chat: { ...a.chat, lost: undefined }, fits: a.fits,
        parts: a.parts.map(p => { const t = textOf(p); return { key: p.key, label: p.label, of: p.of, tokens: tokens.parts[p.key] || 0, text: t.length > SHOWN ? `${t.slice(0, SHOWN)}\n…(${fmt(t.length - SHOWN)} more characters)` : t }; }),
        entries: a.entries.map(e => ({ ...row(e), fresh: !!was && !was.has(id(e)) })), gone: (before?.entries || []).filter(e => !is.has(id(e))).map(row), before: before ? before.index : null };
}

module.exports = { analyze, text, sentLine, gather, known, view, PARTS, LABEL };
