// Co-pilot: lorebook keys against messages, by SillyTavern's rules (its World
// Info: regex keys, whole words, upper and lower case per entry or as set).
// Pure: entries and messages come from the page.
// entry: { book, uid, comment, keys, secondary, constant, disabled, text,
//   caseSensitive, wholeWords, scanDepth } (null: SillyTavern's own setting);
//   ways: other ways it can fire; noRecurse: its text fires no others; alone:
//   no other entry fires it
// settings: { depth, includeNames, caseSensitive, wholeWords, recursive }
'use strict';
const vm = require('vm');

const SLOW = 250; // ms one regex key may take over a whole chat
const SLOW_ALL = 4000; // … and all of them together
const OFTEN = 1 / 3; // of the messages: a key that fires nearly all the time
const PIECE = 12; // ms of work before the app gets a breath

// A key written as /…/flags, as SillyTavern reads it.
function regexOf(key) {
    const m = String(key).match(/^\/([\w\W]+?)\/([gimsuy]*)$/);
    if (!m || /(^|[^\\])\//.test(m[1])) return null;
    try { return new RegExp(m[1].replace('\\/', '/'), m[2].replace(/[gy]/g, '')); } catch { return null; }
}
// A pattern somebody wrote can take forever on an unlucky text: given up after a moment.
// (SillyTavern puts \x01 in front of each message it scans: keys like
// /\x01Kit:[^\x01]*hello/ count on it)
const box = { re: null, texts: null };
let context = null, script = null;
function testAll(re, texts, ms) {
    context ??= vm.createContext(box);
    script ??= new vm.Script('texts.map(t => re.test(t))');
    Object.assign(box, { re, texts: texts.map(t => `\x01${t}`) });
    try { return Array.from(script.runInContext(context, { timeout: Math.max(1, Math.round(ms)) })); } catch { return null; } finally { box.re = box.texts = null; }
}
// A key with a macro in it ({{roll}}, {{getvar}}): what it is right now isn't known here.
const unclear = key => /\{\{/.test(key);
const word = c => c !== undefined && /\w/.test(c);
const how = (e, s) => ({ cs: e.caseSensitive ?? s.caseSensitive, whole: e.wholeWords ?? s.wholeWords });
const lineOf = (m, s) => (s.includeNames ? `${m.name}: ${m.text}` : m.text);

// Many texts in one long one: a key is looked for once, not once per text.
function corpus(texts) {
    const starts = [];
    let at = 0;
    for (const t of texts) { starts.push(at); at += t.length + 1; }
    return { all: texts.join('\u0000'), starts, size: texts.length };
}
// The texts of a corpus a plain key is in: their numbers, in order.
function placesOf({ all, starts, size }, key, whole) {
    const out = [], alone = whole && !/\s/.test(key);
    if (!key) return out;
    for (let at = all.indexOf(key), k = 0; at >= 0;) {
        while (k + 1 < size && starts[k + 1] <= at) k++;
        if (!alone || (!word(all[at - 1]) && !word(all[at + key.length]))) {
            out.push(k);
            if (k + 1 >= size) break;
            at = all.indexOf(key, starts[k + 1]);
        } else at = all.indexOf(key, at + 1);
    }
    return out;
}

// Why an entry was in a prompt, from the messages before it (newest last).
// budget.left: ms the regex keys of all entries may take together.
function reason(e, messages, settings, budget = { left: SLOW }) {
    if (e.constant) return 'constant';
    const depth = Math.max(0, Number(e.scanDepth ?? settings.depth) || 0), seen = depth ? messages.slice(-depth) : [], lines = seen.map(m => lineOf(m, settings)), { cs, whole } = how(e, settings);
    for (const raw of e.keys || []) {
        const key = String(raw).trim(), re = regexOf(key);
        if (!key || !lines.length || unclear(key)) continue;
        let hits = [];
        if (re) {
            if (budget.left <= 0) continue;
            const t0 = Date.now();
            hits = (testAll(re, lines, Math.min(60, budget.left)) || []).flatMap((x, i) => (x ? [i] : []));
            budget.left -= Date.now() - t0;
        } else hits = placesOf(corpus(lines.map(t => (cs ? t : t.toLowerCase()))), cs ? key : key.toLowerCase(), whole);
        if (hits.length) return `the key "${key}" is in message ${seen[hits.at(-1)].index}`;
    }
    const ways = e.ways?.length ? ` It can also fire through ${e.ways.join(', ')}.` : '';
    return `not through a key in the last ${depth} messages as they are now: perhaps through another entry, the card or the persona, or it was still sticky.${ways}`;
}

const breath = () => new Promise(r => setImmediate(r));
// Every key of the entries against every message (hidden ones aren't scanned
// by SillyTavern). → { messages, entries: [{ …, n: most messages one key is in,
// keys: [{ key, n, last, slow }], via }] }
async function wholeChat(messages, entries, settings, signal = null) {
    const seen = messages.filter(m => !m.isSystem), lines = seen.map(m => lineOf(m, settings));
    const plain = corpus(lines), low = corpus(lines.map(t => t.toLowerCase()));
    const other = corpus(entries.map(e => (e.disabled || e.noRecurse ? '' : String(e.text || '')))), otherLow = corpus(entries.map(e => (e.disabled || e.noRecurse ? '' : String(e.text || '').toLowerCase())));
    const known = new Map(), out = [];
    let t0 = Date.now(), left = SLOW_ALL;
    for (const [i, e] of entries.entries()) {
        const { cs, whole } = how(e, settings), list = [];
        let via = null;
        for (const raw of e.keys || []) {
            const key = String(raw).trim();
            if (!key) continue;
            const id = JSON.stringify([key, !!cs, !!whole]);
            if (!known.has(id)) {
                const re = regexOf(key), odd = unclear(key), t1 = Date.now();
                const at = re && !odd && left > 0 ? testAll(re, lines, Math.min(SLOW, left)) : null;
                if (re) left -= Date.now() - t1;
                const hits = odd ? [] : re ? (at || []).flatMap((x, k) => (x ? [k] : [])) : placesOf(cs ? plain : low, cs ? key : key.toLowerCase(), whole);
                known.set(id, { key, n: hits.length, last: hits.length ? seen[hits.at(-1)].index : null, ...(odd || (re && !at) ? { slow: true } : {}) });
            }
            list.push(known.get(id));
            // (with recursion on, the text of an entry that fired is searched too)
            if (!known.get(id).n && settings.recursive && !e.alone && !regexOf(key)) { const j = placesOf(cs ? other : otherLow, cs ? key : key.toLowerCase(), whole).find(k => k !== i); if (j !== undefined) via ??= name(entries[j]); }
            if (Date.now() - t0 > PIECE) { await breath(); if (signal?.aborted) throw new Error('Stopped.'); t0 = Date.now(); }
        }
        out.push({ book: e.book, uid: e.uid, comment: e.comment, constant: !!e.constant, disabled: !!e.disabled, secondary: (e.secondary || []).length > 0, ways: e.ways || [], keys: list, n: Math.max(0, ...list.map(k => k.n)), ...(via ? { via } : {}) });
    }
    return { messages: seen.length, entries: out };
}

const name = e => `${e.book} ${e.uid} "${String(e.comment || '').replace(/\s+/g, ' ').slice(0, 60)}"`;
const fmt = n => Number(n || 0).toLocaleString('en-US');
// In words, in parts (a long list is cut between lines).
function text(r) {
    const live = r.entries.filter(e => !e.constant && !e.disabled), slow = live.filter(e => e.keys.some(k => k.slow));
    const ways = live.filter(e => !e.n && e.ways.length), never = live.filter(e => !e.n && !e.ways.length && !e.keys.some(k => k.slow)), often = [];
    for (const e of live) for (const k of e.keys) if (r.messages >= 10 && k.n >= r.messages * OFTEN) often.push({ e, k });
    often.sort((a, b) => b.k.n - a.k.n);
    const other = [[r.entries.filter(e => e.constant && !e.disabled).length, 'constant (always sent)'], [r.entries.filter(e => e.disabled).length, 'disabled']].filter(x => x[0]).map(([n, w]) => `${fmt(n)} ${w}`);
    const parts = [];
    let id = 0;
    const add = t => parts.push([id++, t]);
    if (never.length) add(`NEVER: none of its keys is in any message (${fmt(never.length)} of ${fmt(live.length)} entries):`);
    for (const e of never) add(`- ${name(e)}: ${e.keys.map(k => k.key).join(', ') || '(no keys)'}${e.via ? ` (a key is in the entry ${e.via}: it can still fire through that one)` : ''}`);
    if (ways.length) add('OTHER WAYS: none of their keys is in a message, but they can fire without one:');
    for (const e of ways) add(`- ${name(e)}: through ${e.ways.join(', ')}`);
    if (often.length) add('OFTEN: these keys are in a third of the messages or more:');
    for (const { e, k } of often) add(`- "${k.key}" (${name(e)}): ${fmt(k.n)} of ${fmt(r.messages)}${e.secondary ? ', it needs a second key too' : ''}`);
    if (!never.length && !often.length && !ways.length) add('Every entry has a key that comes up, and none comes up all the time.');
    if (slow.length) add(`Not checked (a key with a macro in it, or a regex that takes too long): ${slow.slice(0, 40).map(name).join('; ')}${slow.length > 40 ? `; and ${slow.length - 40} more` : ''}`);
    const second = live.filter(e => e.secondary).length;
    if (second) add(`${fmt(second)} entries need a second key too: only their first keys were counted.`);
    return { head: `Looked through ${fmt(r.messages)} messages (hidden ones left out) for the keys of ${fmt(r.entries.length)} entries${other.length ? `, ${other.join(', ')}` : ''}.`, parts,
        more: left => `(${fmt(left.length)} more lines: ask again with the "name" of one lorebook.)` };
}

module.exports = { wholeChat, reason, text, regexOf, name };
