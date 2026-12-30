// Making a regex without knowing regex (R2; page/promptregex.js): the formats a prompt tells the AI to write, what
// finds them, and what to do with them on screen and for the AI. Without a page, so the unit tests can ask it.
// Goes into the page in one bundle with shared/promptregex.js (pagekit.js), as window.__stDesktopRegexMaker.
import { Tx } from './say.js';
import { PAGE_TAGS } from './promptregex.js';

// Tags that name somebody or are read by SillyTavern itself: no format of a reply.
const NO_FORMAT = new Set('user char bot name names start system assistant human ai model persona scenario think thinking'.split(' '));
const TAG = '[\\p{L}_][\\p{L}\\p{N}_:.-]*';
const esc = s => String(s).replace(/[.^$*+?{}[\]\\/|()]/g, '\\$&'), spaced = s => esc(s).replace(/\s+/g, '\\s+');

// ---- Which formats ----
// A format: { kind, name, shown, attrs: what must stand in a tag of the page }. tag: <status>…</status>; bb: [ooc]…[/ooc]; label: [Weather: …]; fence: ```status;
// text: words with … for anything; raw: a pattern somebody wrote.
const format = (kind, name) => ({ kind, name, shown: kind === 'tag' ? `<${name}>` : kind === 'bb' ? `[${name}]` : kind === 'label' ? `[${name}: …]` : kind === 'fence' ? `\`\`\`${name}` : name });

// What the AI may be told to write, the surest first. replies: the last ones of the AI, what stands there is sure.
// Otherwise (measured on 60 presets, their own regexes as the answer) a tag inside the text that is named again is one
// in 2 of 3 cases (likely); a tag around the whole prompt hardly ever, the others now and then: only offered.
export function formatsIn(text, replies = [], most = 5) {
    const t = String(text ?? ''), low = t.toLowerCase(), said = (replies || []).map(r => String(r ?? '').toLowerCase()), out = new Map();
    const add = (f, points, is) => { const k = `${f.kind} ${f.name.toLowerCase()}`; if (out.has(k)) return; const sure = said.some(is); if (points || sure) out.set(k, { ...f, likely: sure || points > 2, points: points + (sure ? 9 : 0) }); };
    const from = t.length - t.trimStart().length, to = t.trimEnd().length, seen = new Set();
    const closed = n => new RegExp(`</${spaced(n)}\\s*>`, 'gu'), opened = n => new RegExp(`<${spaced(n)}[\\s>]`, 'u');
    for (const m of t.matchAll(new RegExp(`<(${TAG})((?:\\s+[\\p{L}\\p{N}_-]+)*)(?:\\s[^<>]*)?>`, 'gu'))) {
        let name = m[1].replace(/[.:-]+$/, '');
        if (PAGE_TAGS.has(name.toLowerCase())) continue;
        if (m[2] && closed((m[1] + m[2]).toLowerCase()).test(low)) name = (m[1] + m[2]).replace(/\s+/g, ' '); // <Status Bar>
        const n = name.toLowerCase();
        if (seen.has(n) || NO_FORMAT.has(n)) continue;
        seen.add(n);
        const end = [...low.matchAll(closed(n))].at(-1)?.index ?? -1, size = end - m.index, around = m.index - from < 3 && end + n.length + 5 >= to;
        const again = end >= 0 && !around && size < (to - from) * 0.6 && opened(n).test(low.slice(m.index + m[0].length));
        if (n.length < 2 && end < 0) continue;
        add(format('tag', name), end < 0 ? 1 : around ? 0 : again ? 3 : 2, r => opened(n).test(r) && closed(n).test(r));
    }
    for (const m of t.matchAll(/\[([\p{L}_][\p{L}\p{N}_-]*)\]/gu)) if (low.includes(`[/${m[1].toLowerCase()}]`)) add(format('bb', m[1]), 2, r => r.includes(`[${m[1].toLowerCase()}]`) && r.includes(`[/${m[1].toLowerCase()}]`));
    for (const m of t.matchAll(/\[([\p{L}][\p{L}\p{N} _-]{1,24}):[^\]\n]*\]/gu)) add(format('label', m[1].trim()), 2, r => r.includes(`[${m[1].trim().toLowerCase()}:`));
    for (const m of t.matchAll(/```([\p{L}][\p{L}\p{N}_-]*)/gu)) add(format('fence', m[1]), 0, r => r.includes(`\`\`\`${m[1].toLowerCase()}`));
    return [...out.values()].sort((a, b) => b.points - a.points).slice(0, most).map(({ points, ...f }) => f);
}

// Typed by somebody who knows no regex: <status>, [Weather: …], (OOC: …), plain words; … or ... is anything.
export function formatOf(typed) {
    const s = String(typed ?? '').trim();
    if (!s) return null;
    let m = s.match(new RegExp(`^<\\/?(${TAG})(\\s[^<>]*)?>(?:[\\s\\S]*<\\/\\1(?:\\s[^<>]*)?>)?$`, 'iu'));
    if (m) {
        const more = (m[2] || '').replace(/\/$/, '').replace(/\s+/g, ' ').trim();
        // (<div class="status">: not every div; <Status Bar>: its name; <status mood="x">: any mood)
        if (more && PAGE_TAGS.has(m[1].toLowerCase())) return { ...format('tag', m[1]), shown: `<${m[1]} ${more}>`, attrs: more };
        return format('tag', /^[\p{L}\p{N}_-]+(?: [\p{L}\p{N}_-]+)*$/u.test(more) ? `${m[1]} ${more}` : m[1]);
    }
    if ((m = s.match(/^\[([\p{L}_][\p{L}\p{N}_-]*)\](?:[\s\S]*\[\/\1\])?$/iu))) return format('bb', m[1]);
    if ((m = s.match(/^\[([\p{L}][\p{L}\p{N} _-]*):\s*(?:…|\.\.\.)?\s*\]?$/u))) return format('label', m[1].trim());
    if ((m = s.match(/^```([\p{L}][\p{L}\p{N}_-]*)$/u))) return format('fence', m[1]);
    if (/^\/.+\/[a-z]*$/i.test(s)) return format('raw', s);
    const text = s.replace(/\s*\n\s*/g, ' ').replace(/(?:…|\.{3,})(?:\s*(?:…|\.{3,}))*/g, '…');
    return text.replace(/[…\s<>[\]]/g, '') ? format('text', text) : null;
}

// ---- What finds it, what it does ----
// gone: nothing is put there, so the empty lines before it go too. The end must be there and no other may begin before it:
// one that was never closed would take the story with it.
export function findOf(f, gone = false) {
    if (f.kind === 'raw') return f.name;
    const n = spaced(f.name), any = '([\\s\\S]*?)', until = start => `((?:(?!${start})[\\s\\S])*?)`;
    const p = f.kind === 'tag' ? `<${n}${f.attrs ? `\\s+${spaced(f.attrs)}[^>]*` : '(?:\\s[^>]*)?'}>${until(`<${n}[\\s>]`)}<\\/${n}\\s*>`
        : f.kind === 'bb' ? `\\[${n}\\]${until(`\\[${n}\\]`)}\\[\\/${n}\\]`
        : f.kind === 'label' ? `\\[${n}:\\s*((?:[^\\]\\n]|\\n(?!\\s*\\n))*)\\]`
        : f.kind === 'fence' ? `\`\`\`${n}\\s*\\n${any}\\n?\`\`\``
        : f.name.split('…').map(esc).reduce((a, b, i, all) => a + (a && !(i === all.length - 1 && !b) ? any : '([^\\n]*)') + b);
    return `/${gone ? '\\s*' : ''}${p}/gi`;
}
// What of it is shown: what stands between its ends; for words all of it.
const insideOf = f => (f.kind === 'text' || f.kind === 'raw' ? '{{match}}' : f.kind === 'label' ? `**${f.name}:** $1` : '$1');
export function titleOf(f) {
    if (f.kind === 'raw') return 'Regex';
    const t = (f.name.match(/[\p{L}\p{N}][\p{L}\p{N} _-]*/u)?.[0] || 'Text').replace(/[_-]+/g, ' ').trim().slice(0, 40);
    return t[0].toUpperCase() + t.slice(1);
}
// (drawn by SillyTavern: markdown in a div only with markdown="1", in details only between empty lines)
// (the line in the colour of the text: the theme's own border colour can't be seen on dark ones)
const BOX = 'border:1px solid color-mix(in srgb,currentColor 28%,transparent);border-radius:8px;padding:8px 12px;margin:8px 0';
export function putOf(f, screen) {
    if (screen === 'box') return `\n\n<div markdown="1" style="${BOX}">\n${insideOf(f)}\n</div>\n\n`;
    if (screen === 'fold') return `\n\n<details><summary>${f.kind === 'raw' ? 'More' : titleOf(f)}</summary>\n\n${insideOf(f)}\n\n</details>\n\n`;
    return '';
}

export const LAST = 3;
const count = n => { const x = Math.round(Number(n)); return Number.isFinite(x) ? Math.min(1000, Math.max(1, x)) : LAST; };
// screen: as | hide | fold | box; ai: all | last (only the last so many replies) | never. None changes the chat itself.
export function makeRegexes(f, { screen = 'as', ai = 'all', last = LAST } = {}, newId) {
    if (!f) return [];
    const n = count(last), title = titleOf(f), one = (words, find, put, more) => ({
        id: newId(), scriptName: `${title}: ${words}`, findRegex: find, replaceString: put, trimStrings: [], placement: [2],
        disabled: false, markdownOnly: false, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more,
    });
    if (screen === 'hide' && ai === 'never') return [one('hidden, not sent', findOf(f, true), '', { markdownOnly: true, promptOnly: true })];
    const out = [];
    if (screen !== 'as') out.push(one({ hide: 'hidden', fold: 'folded', box: 'box' }[screen], findOf(f, screen === 'hide'), putOf(f, screen), { markdownOnly: true }));
    // (SillyTavern counts messages, yours too: a reply and what you wrote before it are two)
    if (ai !== 'all') out.push(one(ai === 'never' ? 'not sent' : n === 1 ? 'only the last one sent' : `only the last ${n} sent`, findOf(f, true), '', { promptOnly: true, minDepth: ai === 'last' ? n * 2 : null }));
    return out;
}

// A made-up reply with it, when none has it yet (tryOut takes what the prompt shows, if it finds it there).
export function exampleOf(f) {
    const it = f.kind === 'tag' ? `${f.shown}…</${f.name}>` : f.kind === 'bb' ? `[${f.name}]…[/${f.name}]` : f.kind === 'fence' ? `\`\`\`${f.name}\n…\n\`\`\`` : f.kind === 'raw' ? '' : f.shown;
    return `She looks up and smiles.${it ? `\n\n${it}` : ''}`;
}

// ---- Trying it ----
// '' | empty | broken | nothing (it also fits between any two letters, so its text comes everywhere)
export function findsWhat(find) {
    const s = String(find ?? '');
    if (!s.trim()) return 'empty';
    try {
        const m = s.match(/(\/?)(.+)\1([a-z]*)/i), re = m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3]) ? new RegExp(s) : new RegExp(m[2], m[3]);
        return re.global && [...'\u0001\u0002'.matchAll(re)].some(x => !x[0] && x.index === 1) ? 'nothing' : '';
    } catch { return 'broken'; }
}

// $2 where the pattern has one ( ) only: the number that is missing, else 0. (SillyTavern puts something odd there, or stops
// drawing the message when the regex also cuts something out.)
export function missesGroup(s) {
    const most = Math.max(0, ...[...String(s.replaceString ?? '').matchAll(/\$(\d+)/g)].map(m => Number(m[1])));
    if (!most || findsWhat(s.findRegex)) return 0;
    const m = String(s.findRegex).match(/(\/?)(.+)\1([a-z]*)/i);
    try { return new RegExp(`${m[2]}|`, m[3].replace(/[^imsu]/g, '')).exec('').length - 1 < most ? most : 0; } catch { return 0; }
}

// In a worker: a pattern can hang. list: all that run, in their order; mine: the ids it is about; replies: the newest first;
// text: what somebody typed instead; prompts: where to look when no reply has it. Gives the text, what becomes of it (later:
// only when newer messages stand behind it), and in how many replies it is found.
export function tryOut({ list, mine, text, replies, example, prompts = [], depth = 0, place = 2 }, { runsOn, runOne }) {
    const own = list.filter(s => mine.includes(s?.id)), hit = (s, t) => runOne({ ...s, replaceString: '\u0001', trimStrings: [] }, t) !== t;
    const has = (replies || []).map(r => own.some(s => hit(s, r))), first = has.indexOf(true);
    const from = () => { for (const p of prompts) for (const s of own) { const it = runOne({ ...s, trimStrings: [], replaceString: '\u0001{{match}}\u0002' }, p).match(/\u0001([^\u0002]+)\u0002/)?.[1].trim(); if (it && it.length < 1500) return `${String(example ?? '').split('\n\n')[0]}\n\n${it}`; } return example; };
    const now = text ?? (first >= 0 ? replies[first] : from()) ?? '';
    const out = { text: now, from: text != null ? -2 : first, found: has.filter(Boolean).length, of: has.length, blocked: '', blockedAt: -1, wide: false, later: {} };
    out.wide = first >= 0 && replies.some((r, i) => has[i] && r.length > 80 && own.some(s => runOne({ ...s, replaceString: '', trimStrings: [] }, r).trim().length < r.length * 0.1));
    for (const on of ['screen', 'ai', 'chat']) {
        let t = now, by = '', byAt = -1;
        const deep = Math.max(depth, ...own.filter(s => (on === 'screen' ? s.markdownOnly : on === 'ai' ? s.promptOnly : !s.markdownOnly && !s.promptOnly)).map(s => Number(s.minDepth) || 0)), waits = own.filter(s => runsOn(s, on, { place, depth: deep }) && hit(s, now));
        out.later[on] = deep > depth;
        for (const [i, s] of list.entries()) {
            if (!runsOn(s, on, { place, depth: deep })) continue;
            if (waits.includes(s) && !hit(s, t) && by && !out.blocked) { out.blocked = by; out.blockedAt = byAt; }
            let next = t;
            try { next = runOne(s, t); } catch { /* SillyTavern stops here too */ }
            if (!by && !mine.includes(s.id) && waits.some(w => hit(w, t) && !hit(w, next))) { by = String(s.scriptName || Tx('No name')); byAt = i; }
            t = next;
        }
        out[on] = t;
    }
    return out;
}
