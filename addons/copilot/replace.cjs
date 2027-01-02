// Co-pilot: one word (or a name, or a short text) replaced everywhere. The app
// finds the places: the model only says what and where, so a rename over a
// whole chat costs no more than one over a single message.
//
// A rule: { find, replace, whole, case }.
// whole (on): "Ann" isn't found in "Anna". Languages written without spaces
//   between words (and Korean, where endings stick to the word) match inside.
// case: true = exactly as written, false = any case. Not given: a word with a
//   capital letter is found as it is or ALL IN CAPITALS ("Will" is never "will");
//   one in small letters in any case. The new word follows: Mill → Factory.
'use strict';
const crypto = require('crypto');

const MAX_FIND = 500;
const LINES = 200; // places shown with their line; the others only count
const AROUND = 50;
const SCRIPTS = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Hangul}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}';
const LETTER = `(?:(?![${SCRIPTS}])[\\p{L}\\p{M}\\p{N}])`; // ("Elara" ends before は, and _Elara_ is Markdown)
const isLetter = c => /[\p{L}\p{M}\p{N}]/u.test(c);
const INSIDE = new RegExp(`[${SCRIPTS}]`, 'u');

function problem({ find, replace } = {}) {
    if (typeof find !== 'string' || !find.trim()) return '"find" is empty';
    if (find.length > MAX_FIND) return `"find" is too long (at most ${MAX_FIND} characters)`;
    if (find === replace) return '"find" and "replace" are the same, so nothing would change';
    return null;
}

const upper = s => s !== s.toLowerCase() && s === s.toUpperCase() && [...s].filter(isLetter).length > 1;
// (an accent may be a part of its letter, or a sign of its own after it)
const source = s => [...s].map(c => (c === '\'' || c === '\u2019' ? '[\'\u2019]' : c.normalize('NFD') !== c && !INSIDE.test(c) ? `(?:${c}|${c.normalize('NFD')})` : c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))).join('');
const made = new Map();
function matcher(rule) {
    const key = JSON.stringify([rule.find, rule.whole !== false, rule.case ?? null]);
    if (made.has(key)) return made.get(key);
    const find = rule.find.normalize('NFC'), chars = [...find], whole = rule.whole !== false;
    const edge = c => whole && isLetter(c) && !INSIDE.test(c);
    const any = rule.case === false || (rule.case == null && find === find.toLowerCase());
    const caps = find.toUpperCase();
    const body = !any && rule.case == null && upper(caps) && caps !== find ? `(?:${source(find)}|${source(caps)})` : source(find);
    const re = new RegExp(`${edge(chars[0]) ? `(?<!${LETTER})` : ''}${body}${edge(chars.at(-1)) ? `(?!${LETTER})` : ''}`, any ? 'giu' : 'gu');
    if (made.size > 50) made.clear();
    made.set(key, re);
    return re;
}

const capital = s => s.replace(/\p{L}/u, c => c.toUpperCase());
// The new word in the way the old one stood there.
function follow(was, { find, replace }) {
    const plain = s => s.normalize('NFC').replace(/\u2019/g, '\'');
    if (plain(was) === plain(find)) return replace;
    if (upper(was)) return replace.toUpperCase();
    if (was === was.toLowerCase()) return replace.toLowerCase();
    return find === find.toLowerCase() ? capital(replace) : replace;
}

const count = (text, rule) => (String(text ?? '').match(matcher(rule)) || []).length;
// What goes with a passage that is taken out, so that nothing is left of it: the space beside it, marks around nothing (* *, " "), and
// the line, when it held nothing else. least: where the passage before ended. → [from, to]
const PAIRS = { '*': '*', _: '_', '~': '~', '"': '"', '“': '”', '„': '“', '«': '»', '(': ')' };
function wider(text, from, to, least) {
    const space = c => c === ' ' || c === '\t' || c === '\u00a0', edge = c => c === undefined || c === '\n' || c === '\r', opens = i => i < least || edge(text[i]) || space(text[i]) || Object.hasOwn(PAIRS, text[i]);
    for (;;) {
        // (marks that stand around it and nothing else)
        let a = from, b = to; while (a > least && space(text[a - 1])) a--; while (space(text[b])) b++;
        if (a > least && b < text.length && PAIRS[text[a - 1]] === text[b]) { from = a - 1; to = b + 1; continue; }
        // (all there was in its line: the line goes, with the empty ones after it, or before it at the end)
        if ((a === 0 || (a >= least && text[a - 1] === '\n')) && edge(text[b])) { let c = b; while (text[c] === '\n' || text[c] === '\r') c++; if (c < text.length) return [a, c]; while (a > least && (text[a - 1] === '\n' || text[a - 1] === '\r')) a--; return [a, b]; }
        break;
    }
    if (space(text[to]) && opens(from - 1)) while (space(text[to])) to++;
    else if (from > least && space(text[from - 1]) && (edge(text[to]) || /[.,;:!?…)*_~"”»]/.test(text[to]))) while (from > least && space(text[from - 1])) from--;
    return [from, to];
}
// → { text, hits: [[place in the new text, length there, what stood there]] }
function swap(text, rule) {
    const hits = [];
    let out = '', at = 0;
    for (const m of String(text ?? '').matchAll(matcher(rule))) {
        if (m.index < at) continue;
        const [from, to] = rule.replace === '' ? wider(text, m.index, m.index + m[0].length, at) : [m.index, m.index + m[0].length], now = follow(m[0], rule);
        out += text.slice(at, from);
        hits.push([out.length, now.length, text.slice(from, to)]);
        out += now;
        at = to;
    }
    return { text: out + String(text ?? '').slice(at), hits };
}
// The text as it was (only for a text that is still what swap made).
function back(text, hits) {
    let out = '', at = 0;
    for (const [from, length, was] of hits) { out += text.slice(at, from) + was; at = from + length; }
    return out + text.slice(at);
}

const mark = text => crypto.createHash('sha1').update(String(text ?? '')).digest('hex').slice(0, 12);
// A message as it is now: who wrote it when, and its text.
const markOf = m => mark(JSON.stringify([m.date ?? null, m.name || '', !!m.isUser, m.text]));
const one = s => s.replace(/\s+/g, ' ');
// The first place with a little around it: [before, the word, after].
function line(text, rule) {
    const m = text.matchAll(matcher(rule)).next().value;
    if (!m) return null;
    const a = Math.max(0, m.index - AROUND), end = m.index + m[0].length, b = Math.min(text.length, end + AROUND);
    return [(a ? '…' : '') + one(text.slice(a, m.index)), m[0], one(text.slice(end, b)) + (b < text.length ? '…' : '')];
}

const inRange = (p, i) => i >= (p.from ?? 0) && i <= (p.to ?? Infinity);
const bySpeaker = (p, m) => !p.who || p.who === 'all' || (p.who === 'user') === !!m.isUser;
// messages: { index, name, isUser, text }. → [{ index, n: places, h: mark of the message, name, line }]
function scan(messages, p) {
    const out = [];
    for (const m of messages) {
        if (!inRange(p, m.index) || !bySpeaker(p, m)) continue;
        const n = count(m.text, p);
        if (n) out.push({ index: m.index, n, h: markOf(m), ...(out.length < LINES ? { name: m.name, line: line(m.text, p) } : {}) });
    }
    return out;
}

// Several replaces one after the other: which goes first. One whose word stands
// in another's ("Elara Voss" and "Elara") goes before it, and so does one that
// would find what another puts in (A → B, B → C). When that can't be had (two
// names swapped), the later one is held: it would undo the first.
function inTurn(list) {
    const order = [], held = [];
    // x has to go before y
    const before = (x, y) => count(x.find, y) > 0 || count(y.replace, x) > count(y.find, x);
    const open = [...list];
    while (open.length) {
        const i = open.findIndex(y => open.every(x => x === y || !before(x, y) || (before(y, x) && count(y.find, x) > 0)));
        if (i >= 0) order.push(...open.splice(i, 1)); else held.unshift(open.pop());
    }
    return { list: order, held };
}

module.exports = { problem, count, swap, back, scan, line, mark, markOf, inTurn, LINES };
