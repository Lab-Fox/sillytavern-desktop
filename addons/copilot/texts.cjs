// Co-pilot: texts the user adds as material: pasted, or a .txt / .md file. They
// are kept in files of their own (a session is written often, a book is long),
// and go with the item or the session they belong to. A text that is too long
// for a request shows its beginning and its headings, with how to read on.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_CHARS = 1000000;
const WHOLE = [4000, 60000]; // characters that may go in whole, least and most (by the model's context)
const START = 3000;          // of a longer one
const HEADINGS = 40;
const HITS = 12, AROUND = 250;
const fmt = n => Number(n || 0).toLocaleString('en-US');

const clean = text => String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/[\0-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').split('\n').map(l => l.trimEnd()).join('\n').replace(/\n{4,}/g, '\n\n\n').trim();
const nameOf = name => String(name ?? '').replace(/[\p{Cc}\p{Cf}"<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

// Old files of other countries, which don't say what they are: told apart by
// what comes out. null: none of them.
const OFTEN = new Set('的一是不了在人有我他她你这這个個们們中来來上大为為和说說到地要就出也时時，。、「」“”');
function oldCode(b) {
    // (letters above 127 stand alone in western texts, and in rows in these)
    let high = 0, rows = 0;
    for (let i = 0, run = 0; i <= b.length; i++) { if (b[i] > 127) { high++; run++; } else { if (run >= 3) rows += run; run = 0; } }
    if (!high || rows / high < 0.6) return null;
    const read = code => { try { return new TextDecoder(code, { fatal: true }).decode(b); } catch { return ''; } };
    const share = (text, is) => { const own = [...text].filter(c => c > '\x7f'); return own.length ? own.filter(is).length / own.length : 0; };
    const ru = read('windows-1251');
    if (share(ru, c => /[\u0400-\u04ff]/.test(c)) > 0.9 && (ru.match(/[а-яё]/g) || []).length > (ru.match(/[А-ЯЁ]/g) || []).length) return ru;
    const ja = read('shift_jis');
    if (share(ja, c => /[\u3041-\u30ff]/.test(c)) > 0.25) return ja;
    const ko = read('euc-kr');
    if (share(ko, c => /[\uac00-\ud7a3]/.test(c)) > 0.85) return ko;
    const [zh, n] = ['gb18030', 'big5'].map(code => { const t = read(code); return [t, share(t, c => OFTEN.has(c))]; }).sort((x, y) => y[1] - x[1])[0];
    return n > 0.04 ? zh : null;
}
// A file's bytes as text: UTF-8 or UTF-16 by its mark; else UTF-8 when it is,
// and an old Windows file when it isn't.
function decode(bytes) {
    const b = Buffer.from(bytes);
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return oldCode(b) ?? new TextDecoder('windows-1252').decode(b); }
}

function open(dir) {
    const file = id => { if (!/^[a-f0-9]{16}$/.test(String(id))) throw new Error('No such text.'); return path.join(dir(), `${id}.txt`); };
    return {
        // → { id, name, chars }. Throws in plain words.
        save(name, given) {
            const text = clean(given);
            if (!text) throw new Error('The text is empty.');
            if (text.length > MAX_CHARS) throw new Error(`That text is too long (${fmt(text.length)} characters; at most ${fmt(MAX_CHARS)}). Add a part of it.`);
            const odd = (text.match(/�/g) || []).length;
            if (odd > 20 && odd > text.length / 50) throw new Error('That doesn\'t look like a text file. (Word, PDF and pictures can\'t be read: copy the text and paste it.)');
            const id = crypto.randomBytes(8).toString('hex');
            fs.mkdirSync(dir(), { recursive: true });
            fs.writeFileSync(file(id), text);
            return { id, name: nameOf(name) || nameOf(text.split('\n')[0]).slice(0, 40) || 'Text', chars: text.length };
        },
        read(id) { try { return fs.readFileSync(file(id), 'utf8'); } catch { throw new Error('The text isn\'t there any more: add it again.'); } },
        remove(id) { try { fs.rmSync(file(id), { force: true }); } catch { /* not there */ } },
    };
}

// Headings with where they stand: Markdown, wiki ("== History ==") and chapters.
function headings(text) {
    const out = [];
    let at = 0;
    for (const line of text.split('\n')) {
        const m = line.length <= 200 && /^(?:#{1,6}[ \t]+(.+?)[ \t]*#*|={2,6}[ \t]*(.+?)[ \t]*={2,6}|((?:chapter|part|kapitel|bab|第)[ \t]*[\divxlc一二三四五六七八九十]+.{0,60}))$/iu.exec(line);
        if (m) out.push([at, (m[1] || m[2] || m[3]).trim().slice(0, 60)]);
        at += line.length + 1;
    }
    return out;
}
// How much of a text may go in whole, by the model's context (0: not known).
const wholeFor = maxContext => (maxContext ? Math.max(WHOLE[0], Math.min(WHOLE[1], Math.floor(maxContext * 0.8))) : 16000);
// About how many tokens a character is, as English has it (1: four characters a
// token): Chinese, Japanese and Korean need about one token for each.
function weight(text) {
    const some = text.slice(0, 20000), n = (some.match(/[\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uffef]/g) || []).length;
    return some.length ? 1 + 3 * (n / some.length) : 1;
}
// To the end of a paragraph, a sentence or at least a word.
function cut(text, from, room) {
    if (from + room >= text.length) return text.length;
    const part = text.slice(from, from + room);
    for (const at of [part.lastIndexOf('\n\n'), part.lastIndexOf('\n'), Math.max(part.lastIndexOf('. '), part.lastIndexOf('。')) + 1, part.lastIndexOf(' ')]) if (at > room * 0.6) return from + at;
    return from + room;
}

// What goes into a request for a text. many: how many texts share the room.
function shown(name, text, maxContext = 0, many = 1) {
    const heavy = weight(text);
    if (text.length * heavy <= wholeFor(maxContext) / Math.max(1, many)) return text;
    const end = cut(text, 0, Math.floor(START / Math.min(heavy, 3))), all = headings(text), step = Math.max(1, Math.ceil(all.length / HEADINGS)), list = all.filter((h, i) => i % step === 0), n = JSON.stringify(name);
    return [`(A long text, ${fmt(text.length)} characters. Only its beginning is here. To read on, look it up: {"tool": "read_text", "args": {"name": ${n}, "from": ${end}}}. To find something in it: {"tool": "read_text", "args": {"name": ${n}, "search": "<a word or a name>"}}.)`,
        ...(list.length ? [`(Its headings, with the "from" where they begin: ${list.map(([at, t]) => `${at} ${t}`).join('; ')})`] : []), text.slice(0, end), '(… it goes on.)'].join('\n');
}

// For the lookup: a part from a place on, or the places with a word.
function part(text, from, room) {
    if (from >= text.length) throw new Error(`The text has ${fmt(text.length)} characters: "from" must be below that.`);
    const end = cut(text, Math.max(0, from), Math.max(500, room));
    return `${text.slice(Math.max(0, from), end)}\n${end < text.length ? `(It goes on: "from": ${end}. ${fmt(text.length - end)} characters are left.)` : '(That is the end of the text.)'}`;
}
function search(text, word) {
    // (one letter, İ, gets longer in lower case: the places would move)
    const low = text.replace(/İ/g, 'i').toLowerCase(), q = String(word).toLowerCase().trim(), hits = [];
    if (!q) throw new Error('"search" is empty.');
    let n = 0;
    for (let at = low.indexOf(q), last = -1; at >= 0; at = low.indexOf(q, at + q.length)) {
        n++;
        if (hits.length < HITS && (last < 0 || at > last)) { const a = Math.max(0, at - AROUND), b = Math.min(text.length, at + q.length + AROUND); hits.push(`${a}: ${a ? '…' : ''}${text.slice(a, b).replace(/\s+/g, ' ')}${b < text.length ? '…' : ''}`); last = b; }
    }
    return n ? `"${word}" is in it ${fmt(n)} time${n === 1 ? '' : 's'}${hits.length < n ? `; ${hits.length} places (the ones close together as one)` : ''}. Each with the "from" where it begins:\n${hits.join('\n')}` : 'It isn\'t in the text. Try a shorter word, or one in the language of the text.';
}

module.exports = { open, clean, decode, headings, wholeFor, shown, part, search, MAX_CHARS };
