// shared/textreplace.js — zero-dependency search & replace engine (Batch 17D).
// Used by Node unit tests directly (ESM) and injected into SillyTavern pages
// by pagekit.js (stripped of `export ` into window.__stDesktopTextReplace).
// Generalized from addons/copilot/replace.cjs with Regex, Match Case, Whole Word,
// Preserve Case, ReDoS safety guards, chat scanning, and compact reversible undo.

import { Tx } from './say.js';
const MAX_QUERY_LEN = 500;
const MAX_MATCHES_PER_TEXT = 5000;
const SCRIPTS = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Hangul}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}';
const LETTER = `(?:(?![${SCRIPTS}])[\\p{L}\\p{M}\\p{N}])`;
const IS_LETTER = /[\p{L}\p{M}\p{N}]/u;
const INSIDE_SCRIPT = new RegExp(`[${SCRIPTS}]`, 'u');

// Heuristic guard against obvious catastrophic backtracking regexes.
function hasNestedQuantifier(pattern) {
    let depth = 0;
    const groupHasQuant = [];
    let inClass = false;
    for (let i = 0; i < pattern.length; i++) {
        const ch = pattern[i];
        if (ch === '\\') { i++; continue; }
        if (inClass) { if (ch === ']') inClass = false; continue; }
        if (ch === '[') { inClass = true; continue; }
        if (ch === '(') {
            depth++;
            groupHasQuant.push(false);
            continue;
        }
        if (ch === ')') {
            const inner = groupHasQuant.pop() || false;
            depth = Math.max(0, depth - 1);
            const next = pattern[i + 1];
            const outerQuant = next === '+' || next === '*' || next === '{';
            if (inner && outerQuant) return true;
            if (inner && groupHasQuant.length) groupHasQuant[groupHasQuant.length - 1] = true;
            continue;
        }
        if ((ch === '+' || ch === '*' || ch === '{') && groupHasQuant.length) {
            // Ignore lazy ? immediately following a quantifier.
            groupHasQuant[groupHasQuant.length - 1] = true;
        }
    }
    return false;
}

function escapeLiteralSource(str) {
    return [...str].map(c => {
        if (c === '\'' || c === '\u2019') return '[\'\u2019]';
        if (c.normalize('NFD') !== c && !INSIDE_SCRIPT.test(c)) {
            return `(?:${c}|${c.normalize('NFD')})`;
        }
        return c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }).join('');
}

export function compileQuery({ query = '', matchCase = false, wholeWord = false, regex = false } = {}) {
    const raw = String(query ?? '');
    if (!raw.length) return { ok: false, empty: true, error: '' };
    if (raw.length > MAX_QUERY_LEN) {
        return { ok: false, empty: false, error: Tx('Query too long (max {max} chars)', { max: MAX_QUERY_LEN }) };
    }
    const flags = matchCase ? 'gu' : 'giu';
    if (regex) {
        if (hasNestedQuantifier(raw)) {
            return { ok: false, empty: false, error: Tx('Regex rejected: nested quantifiers can freeze the page') };
        }
        try {
            const body = wholeWord ? `(?<!${LETTER})(?:${raw})(?!${LETTER})` : raw;
            const re = new RegExp(body, flags);
            return { ok: true, re, regex: true, matchCase: !!matchCase, wholeWord: !!wholeWord, query: raw };
        } catch (err) {
            const msg = String(err && err.message || Tx('Invalid regular expression'));
            return { ok: false, empty: false, error: msg.replace(/^Invalid regular expression:\s*/i, '') };
        }
    }
    const norm = raw.normalize('NFC');
    const chars = [...norm];
    const edge = c => wholeWord && IS_LETTER.test(c) && !INSIDE_SCRIPT.test(c);
    const body = `${edge(chars[0]) ? `(?<!${LETTER})` : ''}${escapeLiteralSource(norm)}${edge(chars[chars.length - 1]) ? `(?!${LETTER})` : ''}`;
    try {
        const re = new RegExp(body, flags);
        return { ok: true, re, regex: false, matchCase: !!matchCase, wholeWord: !!wholeWord, query: raw };
    } catch (err) {
        return { ok: false, empty: false, error: String(err && err.message || Tx('Invalid query')) };
    }
}

export function preserveCase(matched, replacement) {
    const rep = String(replacement ?? '');
    if (!rep) return rep;
    const was = String(matched ?? '');
    const letters = [...was].filter(c => IS_LETTER.test(c));
    if (!letters.length) return rep;
    const allUpper = was !== was.toLowerCase() && was === was.toUpperCase() && letters.length > 1;
    if (allUpper) return rep.toUpperCase();
    if (was === was.toLowerCase()) return rep.toLowerCase();
    // Title / Capitalized: first letter upper, rest lower.
    const first = letters[0];
    const rest = letters.slice(1).join('');
    if (first === first.toUpperCase() && first !== first.toLowerCase() && rest === rest.toLowerCase()) {
        return rep.replace(/\p{L}/u, c => c.toUpperCase());
    }
    return rep;
}

export function findMatches(text, compiled, { maxMatches = MAX_MATCHES_PER_TEXT } = {}) {
    if (!compiled || !compiled.ok || !compiled.re) return [];
    const str = String(text ?? '');
    if (!str.length) return [];
    const re = new RegExp(compiled.re.source, compiled.re.flags);
    const out = [];
    let m;
    while ((m = re.exec(str)) !== null) {
        const len = m[0].length;
        if (len === 0) {
            if (re.lastIndex >= str.length) break;
            re.lastIndex += 1;
            continue;
        }
        out.push({ start: m.index, end: m.index + len, text: m[0] });
        if (out.length >= maxMatches) break;
    }
    return out;
}

// at: where the match begins in str. Matched there again, so that what stands around it counts ("foo(?=bar)")
function expandReplacement(str, at, matchText, replacement, compiled, preserve) {
    const rep = String(replacement ?? '');
    let expanded = rep;
    if (compiled && compiled.regex) {
        let m = null;
        try { const re = new RegExp(compiled.re.source, compiled.re.flags.replace('g', '') + 'y'); re.lastIndex = at; m = re.exec(str); } catch { /* as it stands */ }
        if (m && m[0] === matchText) expanded = fillIn(rep, m, str);
    }
    return preserve ? preserveCase(matchText, expanded) : expanded;
}
// $&, $1, $<name>, $$, $` and $' as in JavaScript's own replace()
function fillIn(rep, m, str) {
    const n = m.length - 1, of = i => m[i] ?? '';
    return rep.replace(/\$(?:([$&`'])|(\d\d?)|<([^>]*)>)/g, (all, sign, num, name) => {
        if (sign) return sign === '$' ? '$' : sign === '&' ? m[0] : sign === '`' ? str.slice(0, m.index) : str.slice(m.index + m[0].length);
        if (num) { const two = Number(num), one = Number(num[0]); return two >= 1 && two <= n ? of(two) : num.length === 2 && one >= 1 && one <= n ? of(one) + num[1] : all; }
        return m.groups ? m.groups[name] ?? '' : all;
    });
}

export function replaceAt(text, start, end, replacement, { preserve = false, compiled = null } = {}) {
    const str = String(text ?? '');
    if (start < 0 || end < start || end > str.length) {
        return { text: str, hit: null };
    }
    const was = str.slice(start, end);
    const now = expandReplacement(str, start, was, replacement, compiled, preserve);
    const next = str.slice(0, start) + now + str.slice(end);
    return { text: next, hit: [start, now.length, was] };
}

export function replaceAllInText(text, compiled, replacement, { preserve = false, maxMatches = MAX_MATCHES_PER_TEXT } = {}) {
    const str = String(text ?? '');
    const matches = findMatches(str, compiled, { maxMatches });
    if (!matches.length) return { text: str, hits: [] };
    const hits = [];
    let out = '';
    let at = 0;
    for (const m of matches) {
        out += str.slice(at, m.start);
        const now = expandReplacement(str, m.start, m.text, replacement, compiled, preserve);
        hits.push([out.length, now.length, m.text]);
        out += now;
        at = m.end;
    }
    out += str.slice(at);
    return { text: out, hits };
}

export function revertText(text, hits) {
    const str = String(text ?? '');
    if (!Array.isArray(hits) || !hits.length) return str;
    let out = '';
    let at = 0;
    for (const [from, len, was] of hits) {
        if (from < at || from + len > str.length) return null;
        out += str.slice(at, from) + was;
        at = from + len;
    }
    return out + str.slice(at);
}

// Fast non-crypto 64-bit-ish fingerprint usable in both Node & browser without WebCrypto async.
export function fingerprint(text) {
    const str = String(text ?? '');
    let h1 = 0x811c9dc5;
    let h2 = 0xdeadbeef;
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    return `${str.length.toString(36)}-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function scanChat(chat, compiled, { speaker = 'all', swipeScope = 'active', includeHidden = false, maxTotal = 20000, newest = false } = {}) {
    if (newest) return scanNewest(chat, compiled, { speaker, swipeScope, includeHidden, maxTotal });
    const matches = [];
    const messageSet = new Set();
    if (!Array.isArray(chat) || !compiled || !compiled.ok) {
        return { matches, totalMatches: 0, messageCount: 0, capped: false };
    }
    let capped = false;
    for (let i = 0; i < chat.length; i++) {
        const m = chat[i];
        if (!m || typeof m !== 'object') continue;
        if (!includeHidden && m.is_system) continue;
        if (speaker === 'ai' && m.is_user) continue;
        if (speaker === 'user' && !m.is_user) continue;

        const activeSwipe = Number.isInteger(m.swipe_id) ? m.swipe_id : 0;
        const mesText = String(m.mes ?? '');
        const mesHits = findMatches(mesText, compiled);
        for (let k = 0; k < mesHits.length; k++) {
            if (matches.length >= maxTotal) { capped = true; break; }
            const h = mesHits[k];
            matches.push({
                msgIndex: i,
                swipeIndex: activeSwipe,
                isActiveSwipe: true,
                occInMsg: k,
                start: h.start,
                end: h.end,
                text: h.text,
            });
            messageSet.add(i);
        }
        if (capped) break;

        if (swipeScope === 'all' && Array.isArray(m.swipes) && m.swipes.length > 1) {
            for (let s = 0; s < m.swipes.length; s++) {
                if (s === activeSwipe) continue;
                const swText = typeof m.swipes[s] === 'string' ? m.swipes[s] : '';
                if (!swText) continue;
                const swHits = findMatches(swText, compiled);
                for (let k = 0; k < swHits.length; k++) {
                    if (matches.length >= maxTotal) { capped = true; break; }
                    const h = swHits[k];
                    matches.push({
                        msgIndex: i,
                        swipeIndex: s,
                        isActiveSwipe: false,
                        occInMsg: k,
                        start: h.start,
                        end: h.end,
                        text: h.text,
                    });
                    messageSet.add(i);
                }
                if (capped) break;
            }
            if (capped) break;
        }
    }
    return {
        matches,
        totalMatches: matches.length,
        messageCount: messageSet.size,
        capped,
    };
}

// The same, but when there are too many the oldest are left out: whole messages from the end back.
function scanNewest(chat, compiled, opts) {
    const parts = [];
    let total = 0, capped = false;
    for (let i = (Array.isArray(chat) ? chat.length : 0) - 1; i >= 0; i--) {
        const r = scanChat([chat[i]], compiled, { ...opts, maxTotal: Infinity });
        if (!r.totalMatches) continue;
        if (total && total + r.totalMatches > opts.maxTotal) { capped = true; break; }
        for (const m of r.matches) m.msgIndex = i;
        parts.push(r.matches);
        total += r.totalMatches;
    }
    return { matches: parts.reverse().flat(), totalMatches: total, messageCount: parts.length, capped };
}

// Batch-scans the open chat against every item in the AI Slop Watchlist (Batch 18D.2).
// Pure read-only: returns rows ranked by hit count descending.
export function scanWatchlist(chat, items, scope = {}) {
    const rows = [];
    let totalHits = 0;
    for (const item of Array.isArray(items) ? items : []) {
        if (!item || !item.find) continue;
        const comp = compileQuery({
            query: item.find,
            matchCase: !!item.matchCase,
            wholeWord: !!item.wholeWord,
            regex: !!item.regex,
        });
        if (!comp.ok) continue;
        const res = scanChat(chat, comp, scope);
        if (res.totalMatches > 0) {
            rows.push({
                item,
                totalMatches: res.totalMatches,
                messageCount: res.messageCount,
                capped: res.capped,
            });
            totalHits += res.totalMatches;
        }
    }
    rows.sort((a, b) => b.totalMatches - a.totalMatches || String(a.item.find).localeCompare(String(b.item.find)));
    return { rows, totalHits, matchedWords: rows.length };
}
