// The rules for the regexes of a preset (page/promptregex.js, page/promptmgr.js): which prompt they go with,
// their order, copying them, what changed. Without a page, so the unit tests can ask them.
// Put into SillyTavern's page by pagekit.js as window.__stDesktopPromptRegex.
//
// SillyTavern keeps them in the preset (extensions.regex_scripts) and runs them from top to bottom, each on
// the result of the one before. It has no link to prompts: which one a regex goes with is a guess from what
// it looks for. So a guess is only used to show, to hint and to copy along; nothing is moved, switched or
// deleted because of it. Only a regex the user attached to a prompt (linksIn) follows it.

// Tags of the page itself say nothing about a prompt.
import { Tx } from './say.js';
export const PAGE_TAGS = new Set('a abbr b big blockquote body br button center code dd del details div dl dt em font footer h1 h2 h3 h4 h5 h6 head header hr html i img input ins kbd label li main mark ol option p pre q s samp script section select small span strike strong style sub summary sup svg table tbody td textarea tfoot th thead tr tt u ul'.split(' '));

// The find field of SillyTavern: /pattern/flags, or a bare pattern.
export function patternOf(find) {
    const s = String(find ?? ''), m = s.match(/^\/([\s\S]+)\/([a-z]*)$/i);
    return m ? { source: m[1], flags: m[2] } : { source: s, flags: '' };
}

// ---- In plain words: what it finds and what becomes of it. Only to be read ----
const tidy = t => t.replace(/\s+/g, ' ').replace(/(?:\s*…\s*)+/g, ' … ').replace(/<(\/?[^<>\s…]+) … >/g, '<$1>').replace(/… ([\])])/g, '…$1').replace(/ ?… ?(?=$)|^ ?… ?/g, '').trim();
const short = (t, most) => (t.length > most ? `${t.slice(0, most - 1).trimEnd()}…` : t);
// /<status>([\s\S]*?)<\/status>/gi: <status> … </status>. '' when nothing of it can be said.
export function readable(find, most = 64) {
    const s = patternOf(find).source.slice(0, 1500), ANY = '…';
    let i = 0;
    const groups = [];
    const either = deep => {
        const all = [run(deep)];
        while (s[i] === '|') { i++; all.push(run(deep)); }
        if (all.length < 2) return all[0];
        const words = [...new Set(all.map(tidy).filter(Boolean))], or = deep ? '/' : ' or ';
        return !words.length ? (all.some(a => a.includes(ANY)) ? ANY : '') : words.length < 4 && words.join('').length < 44 ? words.join(or) : deep ? words[0] : Tx('{words} or others', { words: words[0] });
    };
    function set() { // [abc]
        let j = i + 1;
        if (s[j] === '^') j++;
        if (s[j] === ']') j++;
        while (j < s.length && s[j] !== ']') j += s[j] === '\\' ? 2 : 1;
        const inside = s.slice(i + 1, j); i = j + 1;
        if (/^(?:\\s| )+$/.test(inside)) return ' ';
        if (/^[a-z]{2}$/i.test(inside) && inside[0].toLowerCase() === inside[1].toLowerCase()) return inside[0];
        const one = /^\\?([^\w^\\])$/.exec(inside);
        return one ? one[1] : ANY;
    }
    function atom(deep) {
        const c = s[i];
        if (c === '[') return set();
        if (c === '(') {
            const look = /^\(\?<?[=!]/.exec(s.slice(i, i + 4)), head = /^\((?:\?(?:<[^>]*>|[a-z-]*:))?/i.exec(s.slice(i, i + 80));
            i += (look || head)[0].length;
            const at = !look && (head[0] === '(' || head[0].includes('<')) ? groups.push('') : 0, t = either(deep + 1);
            if (at) groups[at - 1] = tidy(t);
            if (s[i] === ')') i++;
            return look ? '' : t;
        }
        if (c !== '\\') { i++; return c === '.' ? ANY : c === '^' || c === '$' ? '' : c; }
        const n = s[i + 1] ?? ''; i += 2;
        if ((n === 'p' || n === 'P' || n === 'u') && s[i] === '{') i = (s.indexOf('}', i) + 1) || s.length; else if (n === 'u') i += 4; else if (n === 'x') i += 2;
        if (/[1-9]/.test(n)) return groups[n - 1] || ANY;
        return n === 's' || n === 'n' || n === 'r' || n === 't' ? ' ' : n === 'b' || n === 'B' ? '' : /[a-z0-9]/i.test(n) ? ANY : n;
    }
    function run(deep) {
        let out = '';
        while (i < s.length && s[i] !== '|' && (s[i] !== ')' || !deep)) {
            if (s[i] === ')') { i++; continue; }
            const t = atom(deep), many = /^(?:[*+?]|\{\d*,?\d*\})/.exec(s.slice(i, i + 14))?.[0];
            if (!many || many === '{}') { out += t; continue; }
            i += many.length; if (s[i] === '?' || s[i] === '+') i++;
            const times = /^\{([2-5])\}$/.exec(many); if (times && !t.includes(ANY)) { out += t.repeat(times[1]); continue; }
            out += many === '+' || /^\{[1-9]/.test(many) || t.includes(ANY) ? t : ''; // (what may be missing isn't said)
        }
        return out;
    }
    try { return short(tidy(either(0)), most); } catch { return ''; }
}
export function inWords(s) {
    const kind = kindOf(s), put = String(s?.replaceString ?? ''), find = readable(s?.findRegex);
    if (!String(s?.findRegex ?? '').trim()) return { find: '', does: Tx('looks for nothing yet') };
    if (!put.trim()) return { find, does: { screen: Tx('hidden'), ai: Tx('not sent'), both: Tx('hidden, not sent'), chat: Tx('deleted') }[kind] };
    if (/<details[\s>]/i.test(put)) return { find, does: Tx('folded') };
    if (/```html|<!doctype|<html[\s>]|<script[\s>]|<iframe[\s>]/i.test(put)) return { find, does: Tx('a page of its own') };
    if (/<[a-z][\w-]*(?:\s[^<>]*)?\/?>/i.test(put)) return { find, does: Tx('in its own look') };
    const t = put.slice(0, 400).replace(/\$<[^>]*>|\$\d+|\{\{match\}\}/gi, '…').replace(/\s+/g, ' ').trim();
    return { find, does: /^[…\s]+$/.test(t) ? Tx('only what is inside') : `“${short(t, 40)}”` };
}

// What must stand there word for word: runs of plain characters of a pattern. '\0' where something else can stand.
function plainRuns(source) {
    let out = '', depth = 0;
    for (let i = 0; i < source.length; i++) {
        const c = source[i], next = source[i + 1];
        if (c === '\\') {
            i++;
            if (next === undefined) break;
            if (/[a-z0-9]/i.test(next)) { if (next === 'n') out += '\n'; else if ((next === 'p' || next === 'P' || next === 'u') && source[i + 1] === '{') { i = source.indexOf('}', i); if (i < 0) break; out += '\0'; } else out += '\0'; } else out += next;
        } else if (c === '[') {
            let j = i + 1;
            if (source[j] === '^') j++;
            if (source[j] === ']') j++;
            while (j < source.length && source[j] !== ']') j += source[j] === '\\' ? 2 : 1;
            i = j; out += '\0';
        } else if (c === '(') {
            // (?=...), (?!...), (?<=...), (?<!...), (?<name>...), (?:...): what a look-around names isn't matched
            const g = /^\(\?(?:<?[!])/.test(source.slice(i, i + 4));
            if (g) { let d = 1, j = i + 1; while (j < source.length && d) { if (source[j] === '\\') j++; else if (source[j] === '(') d++; else if (source[j] === ')') d--; j++; } i = j - 1; out += '\0'; continue; }
            const m = source.slice(i).match(/^\(\?(?:<?=|:|<[^>]*>|[a-z-]*:)/i);
            if (m) i += m[0].length - 1;
            depth++; out += '\0';
        } else if (c === ')') { depth--; out += '\0'; } else if (c === '|' || c === '.' || c === '^' || c === '$') out += '\0';
        else if (c === '*' || c === '?' || c === '+' || (c === '{' && /^\{\d*,?\d*\}/.test(source.slice(i)))) {
            if (c !== '+') out = out.replace(/[^\0]$/, '\0'); // (the last character may be missing)
            if (c === '{') i = source.indexOf('}', i);
            out += '\0';
        } else out += c;
    }
    return out.split('\0');
}

// (?!...) and (?<!...) name what must not stand there.
function withoutNot(source) {
    let out = '';
    for (let i = 0; i < source.length; i++) {
        if (source[i] === '\\') { out += source.slice(i, i + 2); i++; continue; }
        if (!/^\(\?<?!/.test(source.slice(i, i + 4))) { out += source[i]; continue; }
        let depth = 1, j = i + 1;
        for (; j < source.length && depth; j++) { if (source[j] === '\\') j++; else if (source[j] === '(') depth++; else if (source[j] === ')') depth--; }
        i = j - 1;
    }
    return out;
}

// The tag names a pattern can stand for behind its "<": characters?, think(?:ing)?, (status|mood).
const NAME = /[\p{L}\p{N}_:.-]/u;
function tagNames(rest) {
    let i = rest.match(/^(?:\\s[*+]?)?(?:\\?\/\??|\((?:\?:)?\\?\/\)\??|\[\\?\/\]\??)?(?:\\s[*+]?)?/)[0].length, names = [''];
    const add = parts => { names = names.flatMap(n => parts.map(p => n + p)).slice(0, 16); };
    for (;;) {
        const group = rest.slice(i).match(/^\((?:\?:|\?<[^<>=!]+>)?([^()[\]\\]*)\)(\?)?/), c = rest[i] === '\\' && /[-:.]/.test(rest[i + 1] || '') ? rest[++i] : rest[i];
        if (group) {
            const parts = group[1].split('|').map(p => p.trim());
            if (!parts.every(p => [...p].every(x => NAME.test(x)))) break;
            add(group[2] ? ['', ...parts] : parts); i += group[0].length;
        } else if (c && NAME.test(c) && !(c === '.' && rest[i - 1] !== '\\')) { i++; if (rest[i] === '?') { add(['', c]); i++; } else add([c]); } else break;
    }
    return names;
}

// What a regex can be recognised by in the text of a prompt, in small letters: its tags (<status>), or else
// other plain text it looks for. Empty: it can't be told.
export function marksOf(find) {
    const source = withoutNot(patternOf(find).source).replace(/\\k<[^>]*>/g, ''), tags = new Set();
    for (let i = source.indexOf('<'); i >= 0; i = source.indexOf('<', i + 1)) {
        if (source[i - 1] === '?' && source[i - 2] === '(') continue; // (?<name> and (?<=
        for (const n of tagNames(source.slice(i + 1))) { const t = n.toLowerCase().replace(/[.:-]+$/, ''); if (t.length > 1 && /^[\p{L}_]/u.test(t) && !PAGE_TAGS.has(t)) tags.add(t); }
    }
    if (tags.size) return [...tags].map(t => `<${t}`);
    const runs = plainRuns(source).flatMap(r => r.split('\n')).map(r => r.trim().replace(/^</, '').toLowerCase()).filter(r => {
        const letters = (r.match(/[\p{L}\p{N}]/gu) || []).length, wide = /[^\x00-\u024f]/.test(r);
        return !(PAGE_TAGS.has(r.replace(/[^a-z0-9]/g, ''))) && (wide ? letters >= 2 : letters >= 4 && r.length >= 5);
    });
    return [...new Set(runs)].sort((a, b) => b.length - a.length).slice(0, 4);
}

const has = (text, mark) => {
    if (mark[0] !== '<') return text.includes(mark);
    for (const lead of ['<', '</']) for (let i = text.indexOf(lead + mark.slice(1)); i >= 0; i = text.indexOf(lead + mark.slice(1), i + 1)) if (!/[\p{L}\p{N}_]/u.test(text[i + lead.length + mark.length - 1] || ' ')) return true;
    return false;
};

// More prompts than this name it: it is about the whole preset (a <think> block), not about one of them.
export const MANY = 6;

// regex id -> the prompts it goes with. links: { id: [prompt ids] } set by hand; they win.
export function ties(scripts, prompts, { links = {}, text = p => p.content } = {}) {
    const all = (prompts || []).filter(p => p?.identifier && !p.marker).map(p => [p.identifier, String(text(p) ?? '').toLowerCase()]), known = new Set(all.map(p => p[0])), out = new Map(), seen = new Map();
    for (const s of scripts || []) {
        if (!s?.id) continue;
        const own = Object.hasOwn(links || {}, s.id) && Array.isArray(links[s.id]) ? links[s.id].filter(id => known.has(id)) : null;
        if (own?.length) { out.set(s.id, own); continue; }
        const key = String(s.findRegex ?? '');
        if (!seen.has(key)) { const marks = marksOf(key); seen.set(key, marks.length ? all.filter(([, t]) => marks.some(m => has(t, m))).map(p => p[0]) : []); }
        out.set(s.id, seen.get(key).length > MANY ? [] : seen.get(key));
    }
    return out;
}

// ---- Attached by hand ----
// Kept next to SillyTavern's own list (extensions.st_desktop_regex.links = { regex id: [prompt ids] }), so they stay
// in the preset when it is shared; SillyTavern keeps what it doesn't know. (Not in st_desktop_preset: exporting strips that.)
export const LINKS = 'st_desktop_regex';

// The links that fit, whoever made the preset. An id two regexes share says nothing: the wrong one could be deleted.
export function linksIn(extensions, scripts, prompts) {
    const raw = extensions?.[LINKS]?.links, out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const known = new Set((prompts || []).filter(p => p?.identifier && !p.marker).map(p => p.identifier)), seen = new Map();
    for (const s of scripts || []) if (s?.id) seen.set(s.id, (seen.get(s.id) || 0) + 1);
    for (const [id, n] of seen) {
        if (n > 1 || !Object.hasOwn(raw, id) || !Array.isArray(raw[id])) continue;
        const to = [...new Set(raw[id])].filter(p => known.has(p));
        if (to.length) out[id] = to;
    }
    return out;
}

// The list as the user wants it: a regex that is only for versions that wait (shared/versionregex.js) is off because another
// one is shown, and that is no wish of anybody. Those the user had off are named there.
export function asMeant(list, extensions) {
    const raw = extensions?.st_desktop_versions, of = new Map(), live = new Set(), has = (x, id) => Array.isArray(x) && x.includes(id);
    if (!raw || typeof raw !== 'object' || !Array.isArray(list)) return list;
    for (const r of Object.values(raw)) for (const v of Array.isArray(r?.list) ? r.list : []) if (Array.isArray(v?.regexes)) for (const id of v.regexes) { if (v.id === r.on) live.add(id); else of.set(id, (of.get(id) ?? true) && has(v.off, id)); }
    if (!of.size) return list;
    const out = list.map(s => (s && of.has(s.id) && !live.has(s.id) && !!s.disabled !== of.get(s.id) ? { ...s, disabled: of.get(s.id) } : s));
    return out.some((s, i) => s !== list[i]) ? out : list;
}

// New extensions with these links; the old object stays as it is (Undo has it).
export function withLinks(extensions, links) {
    const out = { ...(extensions || {}) }, ours = { ...(out[LINKS] && typeof out[LINKS] === 'object' ? out[LINKS] : {}) }, full = Object.entries(links || {}).filter(([, to]) => to?.length);
    delete ours.links;
    if (full.length) ours.links = Object.fromEntries(full);
    if (Object.keys(ours).length) out[LINKS] = ours; else delete out[LINKS];
    return out;
}

// These prompts are deleted: the regexes that go with them (attached to no other), and the links that are left.
export function deletedWith(scripts, links, ids) {
    const gone = (scripts || []).filter(s => links[s?.id]?.every(id => ids.includes(id))), left = {};
    for (const [id, to] of Object.entries(links)) { const rest = to.filter(p => !ids.includes(p)); if (rest.length) left[id] = rest; }
    return { gone, links: left };
}

// Prompts were moved (ids; the order before and after): their attached regexes follow, by the smallest move that
// does it. Only regexes of prompts that were passed count; what the user sorted by hand otherwise stays.
export function follow(scripts, links, was, now, ids) {
    const a = inOrder(was), b = inOrder(now), first = (at, to) => Math.min(...to.map(id => at.get(id) ?? Infinity)), out = (scripts || []).slice(), moved = new Set(), groups = new Map(), others = [];
    for (const s of out) {
        const to = links[s?.id];
        if (!to) continue;
        const x = { s, was: first(a, to), now: first(b, to) }, n = to.filter(id => ids.includes(id)).length;
        if (!Number.isFinite(x.was) || !Number.isFinite(x.now)) continue;
        if (n === to.length) { const k = `${x.was} ${x.now}`, g = groups.get(k) || { ...x, list: [] }; g.list.push(s); groups.set(k, g); } else if (!n) others.push(x);
    }
    const mine = [...groups.values()].flatMap(g => g.list.map(s => ({ ...g, s }))).sort((x, y) => out.indexOf(x.s) - out.indexOf(y.s)), passed = (g, down) => others.filter(o => (down ? g.was < o.was && g.now > o.now : g.was > o.was && g.now < o.now)).map(o => o.s);
    const put = (s, i) => { out.splice(out.indexOf(s), 1); out.splice(i(), 0, s); moved.add(s); };
    // (from the last to the first, and from the first to the last: those that move together keep their order)
    for (const g of mine.slice().reverse()) { // down: behind the last it passed
        const last = passed(g, true).reduce((l, s) => (l && out.indexOf(l) > out.indexOf(s) ? l : s), null);
        if (last && out.indexOf(g.s) < out.indexOf(last)) put(g.s, () => out.indexOf(last) + 1);
    }
    for (const g of mine) { // up: before the first it passed
        const top = passed(g, false).reduce((l, s) => (l && out.indexOf(l) < out.indexOf(s) ? l : s), null);
        if (top && out.indexOf(g.s) > out.indexOf(top)) put(g.s, () => out.indexOf(top));
    }
    return { scripts: out, moved: [...moved] };
}

// Several moves, one after the other. moves: { ids, was, now }[]
export function followAll(scripts, links, moves) {
    let out = (scripts || []).slice();
    const moved = new Set();
    for (const m of moves) { const r = follow(out, links, m.was, m.now, m.ids); out = r.scripts; for (const s of r.moved) moved.add(s); }
    return { scripts: out, moved: out.some((s, i) => s !== scripts[i]) ? [...moved] : [] };
}

// regex itself -> its prompts. Presets can have two regexes with one id: then each is looked at by itself.
export function tiesOfEach(scripts, tied, prompts, more) {
    const n = new Map(), out = new Map();
    for (const s of scripts || []) if (s?.id) n.set(s.id, (n.get(s.id) || 0) + 1);
    for (const s of scripts || []) if (s?.id) out.set(s, (n.get(s.id) > 1 ? ties([s], prompts, more) : tied)?.get(s.id) || []);
    return out;
}

// Those a click can attach: they go with one prompt only.
export function clearOnes(scripts, tied, links = {}) {
    const n = new Map();
    for (const s of scripts || []) n.set(s?.id, (n.get(s?.id) || 0) + 1);
    return (scripts || []).filter(s => s?.id && n.get(s.id) === 1 && !links[s.id] && tied?.get(s.id)?.length === 1);
}

// After copyRegexes (its result: r): what was attached here is attached there. map: prompt id here -> there.
export function copyLinks(from, links, r, map, target, there = {}) {
    const out = { ...there }, guess = r.over.size ? ties(target.scripts, target.prompts) : null;
    for (const s of from || []) {
        const id = r.at.get(s), to = (links[s?.id] || []).map(p => map.get(p)).filter(Boolean);
        if (!id || !to.length || !(r.fresh.has(id) || r.over.has(id) || out[id])) continue; // (it was there and free: others may need it)
        out[id] = [...new Set([...(out[id] || (r.over.has(id) ? guess.get(id) : null) || []), ...to])];
    }
    return out;
}

// The same, remembering what each prompt said: after typing only that prompt is looked at again.
export function tieKeeper() {
    let marks = new Map(), texts = new Map();                       // find -> marks; prompt id -> { raw, low, hits: find -> yes/no }
    return (scripts, prompts, { links = {}, text = p => p.content } = {}) => {
        const list = (prompts || []).filter(p => p?.identifier && !p.marker), out = new Map(), nextTexts = new Map(), nextMarks = new Map();
        for (const p of list) {
            const raw = String(text(p) ?? ''), old = texts.get(p.identifier);
            nextTexts.set(p.identifier, old && old.raw === raw ? old : { raw, low: raw.toLowerCase(), hits: new Map() });
        }
        for (const s of scripts || []) {
            if (!s?.id) continue;
            const own = Object.hasOwn(links || {}, s.id) && Array.isArray(links[s.id]) ? links[s.id].filter(id => nextTexts.has(id)) : null;
            if (own?.length) { out.set(s.id, own); continue; }
            const key = String(s.findRegex ?? '');
            if (!nextMarks.has(key)) nextMarks.set(key, marks.get(key) || marksOf(key));
            const m = nextMarks.get(key), found = [];
            if (m.length) for (const [id, t] of nextTexts) {
                if (!t.hits.has(key)) t.hits.set(key, m.some(x => has(t.low, x)));
                if (t.hits.get(key)) found.push(id);
            }
            out.set(s.id, found.length > MANY ? [] : found);
        }
        marks = nextMarks; texts = nextTexts;
        return out;
    };
}

// ---- Order ----
const inOrder = order => new Map((order || []).map((o, i) => [o?.identifier, i]));

// Where a new regex for these prompts goes: behind the last of the same prompts, else behind the last of the
// nearest prompt above, else to the end. After that its place is its own: moving a prompt moves no regex.
export function placeFor(scripts, tied, promptIds, order) {
    const at = inOrder(order), of = s => tied?.get(s?.id) || [], last = yes => { for (let i = scripts.length - 1; i >= 0; i--) if (yes(of(scripts[i]))) return i + 1; return -1; };
    const same = last(l => l.some(id => promptIds.includes(id)));
    if (same >= 0) return same;
    const here = Math.min(...promptIds.map(id => at.get(id) ?? Infinity));
    if (!Number.isFinite(here)) return scripts.length;
    const above = Math.max(-1, ...scripts.flatMap(of).map(id => at.get(id) ?? -1).filter(i => i < here));
    return above < 0 ? scripts.length : last(l => l.some(id => at.get(id) === above));
}

// Those that go with a prompt in the order of the prompts; the others stay where they are.
export function sortLike(scripts, tied, order) {
    const at = inOrder(order), on = new Set((order || []).filter(o => o?.enabled !== false).map(o => o.identifier));
    const key = s => { const l = (tied?.get(s?.id) || []).filter(id => at.has(id)), live = l.filter(id => on.has(id)); return Math.min(...(live.length ? live : l).map(id => at.get(id))); };
    const slots = [], mine = [];
    scripts.forEach((s, i) => { const k = key(s); if (Number.isFinite(k)) { slots.push(i); mine.push([k, i, s]); } });
    mine.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = scripts.slice();
    slots.forEach((slot, n) => { out[slot] = mine[n][2]; });
    return out;
}

// One before another (null: to the end). Both: the regex itself or its id.
export function moveScripts(scripts, id, before) {
    const is = x => s => s === x || (typeof x === 'string' && s?.id === x), it = scripts.find(is(id));
    if (!it || id === before) return scripts.slice();
    const rest = scripts.filter(s => s !== it), at = before == null ? rest.length : rest.findIndex(is(before));
    if (at < 0) return scripts.slice();
    return [...rest.slice(0, at), it, ...rest.slice(at)];
}

// ---- The same, copying, what changed ----
const named = s => String(s?.scriptName ?? '').trim() || Tx('No name');
const DOES = { findRegex: '', replaceString: '', trimStrings: [], placement: [], markdownOnly: false, promptOnly: false, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null };
const does = s => JSON.stringify(Object.entries(DOES).map(([k, none]) => s?.[k] ?? none));
export const sameRegex = (a, b) => does(a) === does(b);

// Regexes of one preset into another. target: { prompts, order, scripts }; promptIds: the prompts there they come with.
// replace: these were copied over older ones; an older version of the same regex would run first and win, so it goes too.
export function copyRegexes(from, target, { newId, promptIds = [], replace = false } = {}) {
    const there = Array.isArray(target?.scripts) ? target.scripts.slice() : [], ids = new Set(there.map(s => s?.id)), known = new Set(there.map(does)), add = [];
    let replaced = 0;
    const at = new Map(), fresh = new Set(), over = new Set(); // the id there of each; the new ones; those put in the place of an older one
    for (const s of from || []) {
        if (!s) continue;
        if (known.has(does(s))) { at.set(s, [...there, ...add].find(x => sameRegex(x, s))?.id); continue; }
        known.add(does(s));
        const copy = structuredClone(s), old = replace ? there.findIndex(x => x && !from.some(y => y !== s && does(y) === does(x)) && (x.id === s.id || (named(x) === named(s) && x.findRegex === s.findRegex))) : -1;
        if (old >= 0) { copy.id = there[old].id || copy.id || newId(); there[old] = copy; replaced++; at.set(s, copy.id); over.add(copy.id); continue; }
        if (!copy.id || ids.has(copy.id)) copy.id = newId();
        ids.add(copy.id); add.push(copy); at.set(s, copy.id); fresh.add(copy.id);
    }
    const place = add.length ? placeFor(there, ties(there, target?.prompts), promptIds, target?.order) : there.length;
    return { scripts: [...there.slice(0, place), ...add, ...there.slice(place)], added: add.length + replaced, at, fresh, over };
}

// The ids that left the longest run that kept its order.
function movedAmong(was, now) {
    const at = new Map(was.map((id, i) => [id, i])), seq = now.filter(id => at.has(id)), ends = [], from = new Map();
    for (const id of seq) { // (patience sorting: there can be hundreds)
        let lo = 0, hi = ends.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (at.get(ends[mid]) < at.get(id)) lo = mid + 1; else hi = mid; }
        from.set(id, lo ? ends[lo - 1] : null); ends[lo] = id;
    }
    const stay = new Set();
    for (let id = ends.at(-1); id != null; id = from.get(id)) stay.add(id);
    return new Set(seq.filter(id => !stay.has(id)));
}
// A key for each: its id; the second with that id is itself; one without (SillyTavern gives ids to the list in use
// only) has the id of the one that does the same.
export function keysOf(list) { const seen = new Map(); return list.map(s => { const id = String(s?.id ?? ''), n = (seen.get(id) || 0) + 1; seen.set(id, n); return n > 1 ? `${id}#${n}` : id; }); }
function keys(before, now) {
    const news = keysOf(now), taken = new Set(before.map(s => s.id).filter(Boolean)), olds = keysOf(before);
    before.forEach((s, i) => { if (s.id) return; const j = now.findIndex((x, k) => !taken.has(news[k]) && named(x) === named(s) && sameRegex(x, s)); if (j >= 0) { olds[i] = news[j]; taken.add(news[j]); } });
    return [olds, news];
}
// links: { was, is } what they were and are attached to (linksIn)
export function regexChanges(before, now, links = {}) {
    before = (before || []).filter(Boolean); now = (now || []).filter(Boolean);
    const [olds, news] = keys(before, now), was = new Map(before.map((s, i) => [olds[i], s])), is = new Set(news), moved = movedAmong(olds, news), out = [];
    for (const [i, s] of now.entries()) {
        const old = was.get(news[i]), what = !old ? ['added'] : [!!old.disabled !== !!s.disabled && (s.disabled ? 'off' : 'on'), (!sameRegex(old, s) || named(old) !== named(s)) && 'changed', moved.has(news[i]) && 'moved'].filter(Boolean);
        const a = [...(links.was?.[s.id] || [])].sort().join('\n'), b = [...(links.is?.[s.id] || [])].sort().join('\n');
        if (old && a !== b) what.push(b ? 'attached' : 'detached');
        if (what.length) out.push({ id: s.id, name: named(s), what: what.join(', ') });
    }
    for (const [i, s] of before.entries()) if (!is.has(olds[i])) out.push({ id: s.id, name: named(s), what: 'removed' });
    return out;
}

// ---- One's own, and a new version of the preset ----
// Makers rewrite most of their regexes from one version to the next, so what differs doesn't tell whose it is. The base does:
// how the regexes of a preset came. { key: 'what it does|on or off|attached to' }, short marks only (page/aipanel.js keeps it).
export const mark = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return ((a ^ (b >>> 15)) >>> 0).toString(36) + ((b ^ (a >>> 13)) >>> 0).toString(36); };
const listOf = preset => { const l = preset?.extensions?.regex_scripts; return Array.isArray(l) ? asMeant(l.filter(s => s && typeof s === 'object'), preset.extensions) : []; };
const promptsOf = preset => (Array.isArray(preset?.prompts) ? preset.prompts : []);
const linkMark = to => (to?.length ? mark([...to].sort().join('\n')) : '');
const partsOf = (s, to) => [mark(`${named(s)}\n${does(s)}`), s.disabled ? '0' : '1', linkMark(to)];

// preset: { prompts, order, extensions }
export function baseOf(preset) {
    const list = listOf(preset), links = linksIn(preset?.extensions, list, promptsOf(preset)), k = keysOf(list);
    return Object.fromEntries(list.map((s, i) => [mark(k[i]), partsOf(s, links[s.id]).join('|')]));
}

// Another version was put there while nobody looked (on the phone, in another browser, without SillyTavern+): many of
// the regexes seen last are gone or do something else. Nobody changes that many by hand. seen, now: baseOf
export function replacedSince(seen, now) {
    const does_ = v => String(v).split('|')[0], there = new Set(Object.values(now || {}).map(does_)), all = Object.values(seen || {}).map(does_), gone = all.filter(d => !there.has(d)).length;
    return gone > 3 || (gone > 1 && gone === all.length);
}
// How the new version came (came), with what carryRegexes noted (noted) when it was run on the version as it was then (at).
export function baseWith(came, at, noted) {
    const out = { ...came };
    for (const k of new Set([...Object.keys(at), ...Object.keys(noted)])) if (at[k] !== noted[k]) { if (Object.hasOwn(noted, k)) out[k] = noted[k]; else delete out[k]; }
    return out;
}

// The new version with what is one's own in the old one: regexes made, changed, switched and attached since the base.
// A changed one only when the maker left it as it was, else the maker's stays (lost). Nothing is changed in place.
// Gives { scripts (as the user wants them: applied() in shared/versionregex.js switches them for the versions shown), links,
// base (for the new version), kept, lost: names, any: something is different now, ids: old id -> new id }, or null without a base.
// to(id): the prompt of the new version for one of the old, or null (without it: the same id, else the same name).
export function carryRegexes(old, next, base, { newId, to: known = null }) {
    if (!base || typeof base !== 'object') return null;
    const was = listOf(old), wasKeys = keysOf(was), wasLinks = linksIn(old?.extensions, was, promptsOf(old)), order = Array.isArray(next?.order) ? next.order : [];
    let scripts = listOf(next).slice();
    const theirs = scripts.slice(), keys = keysOf(theirs), links = { ...linksIn(next?.extensions, theirs, promptsOf(next)) }, out = baseOf(next), kept = [], lost = [];
    const marks = theirs.map(s => partsOf(s)[0]), came = new Set(Object.values(base).map(v => v.split('|')[0]));
    let any = false;
    // (a copy for one version of a prompt is one's own, also when it does the same as the one it was made from)
    const ids = new Map(), held = new Set(Object.values(old?.extensions?.st_desktop_versions || {}).flatMap(r => (Array.isArray(r?.list) ? r.list : []).flatMap(v => (Array.isArray(v?.regexes) ? v.regexes : [])))), copyOf = s => held.has(s.id) && was.some(x => x !== s && sameRegex(x, s));
    const there = new Set(promptsOf(next).filter(p => p?.identifier && !p.marker).map(p => p.identifier));
    const promptThere = id => {
        if (known) { const x = known(id); return there.has(x) ? x : null; }
        if (there.has(id)) return id;
        const name = String(promptsOf(old).find(p => p?.identifier === id)?.name ?? '').trim(), same = name ? promptsOf(next).filter(p => there.has(p?.identifier) && String(p.name ?? '').trim() === name) : [];
        return same.length === 1 ? same[0].identifier : null;
    };
    const mapped = to => [...new Set((to || []).map(promptThere).filter(Boolean))];
    let guess = null;
    for (const [i, s] of was.entries()) {
        const key = mark(wasKeys[i]), [does_, on, link] = partsOf(s, wasLinks[s.id]), first = Object.hasOwn(base, key) ? base[key].split('|') : null;
        { const same = [keys.indexOf(wasKeys[i]), first ? marks.indexOf(first[0]) : -1, marks.indexOf(does_)].find(k => k >= 0); if (same !== undefined && s.id && theirs[same].id) ids.set(s.id, theirs[same].id); }
        if (!first && came.has(does_) && !copyOf(s)) continue; // (the same under another id: SillyTavern gave it one)
        if (!first) {
            let at = copyOf(s) ? -1 : theirs.findIndex(x => sameRegex(x, s)), id = theirs[at]?.id;
            if (at >= 0) delete out[mark(keys[at])]; // (one's own copy of the preset: it stays one's own)
            else {
                const to = mapped((guess ??= ties(was, promptsOf(old), { links: wasLinks })).get(s.id)), copy = structuredClone(s);
                if (!copy.id || scripts.some(x => x.id === copy.id)) copy.id = newId();
                at = placeFor(scripts, ties(scripts, next?.prompts, { links }), to, order);
                scripts = [...scripts.slice(0, at), copy, ...scripts.slice(at)]; id = copy.id; any = true; kept.push(named(s));
            }
            const to = mapped(wasLinks[s.id]);
            if (s.id && id) ids.set(s.id, id);
            if (id && to.length && !links[id]) { links[id] = to; any = true; }
            continue;
        }
        const changed = first[0] !== does_, switched = first[1] !== on, moved = first[2] !== link;
        if (!changed && !switched && !moved) continue;
        let at = keys.indexOf(wasKeys[i]);
        if (at < 0) at = marks.indexOf(first[0]);
        if (at < 0) at = marks.indexOf(does_);
        if (at < 0) { if (changed) lost.push(named(s)); continue; }
        const t = theirs[at], known = mark(keys[at]), mine = out[known].split('|');
        let now = t, yes = false, no = false;
        if (changed) {
            if (marks[at] === does_) mine[0] = first[0];
            else if (marks[at] === first[0]) { now = { ...structuredClone(s), id: t.id, disabled: t.disabled }; yes = true; } else no = true;
        }
        if (switched) { if ((t.disabled ? '0' : '1') === on) mine[1] = first[1]; else { now = { ...now, disabled: !!s.disabled }; yes = true; } }
        if (moved && t.id) {
            const has = linkMark(links[t.id]);
            if (has === link) mine[2] = first[2];
            else if (has === first[2]) { const to = mapped(wasLinks[s.id]); if (to.length) links[t.id] = to; else delete links[t.id]; yes ||= to.length > 0 || !link; }
        }
        out[known] = mine.join('|');
        if (now !== t) scripts[scripts.indexOf(t)] = now;
        if (yes) any = true;
        if (no) lost.push(named(s)); else if (yes) kept.push(named(s));
    }
    return { scripts, links, base: out, kept, lost, any, ids };
}

// What each regex went with last, by which of its marks: last is changed and given back. A regex that looks for
// something else now starts anew.
export function rememberTies(last, scripts, tied, prompts) {
    let texts = null;
    for (const s of scripts || []) {
        const now = tied?.get(s?.id) || [], old = last.get(s?.id), find = String(s?.findRegex ?? '');
        if (!now.length) { if (old && old.find !== find) last.delete(s.id); continue; }
        if (old && old.find === find && old.prompts.join() === now.join()) continue;
        texts ??= new Map((prompts || []).map(p => [p?.identifier, String(p?.content ?? '').toLowerCase()]));
        last.set(s.id, { find, prompts: now, marks: marksOf(find).filter(m => now.some(id => has(texts.get(id) || '', m))) });
    }
    return last;
}

// Regexes that are on and went with a prompt that is still there, but whose tag no prompt has any more: it was
// renamed. Only formats (<status>, [weather:): ordinary words come and go. links: attached ones keep their prompt.
export function lostTies(scripts, last, now, prompts, links = {}) {
    const there = new Set((prompts || []).map(p => p?.identifier)), out = [];
    let texts = null;
    for (const s of scripts || []) {
        if (!s || s.disabled || (now?.get(s.id)?.length && !links[s.id])) continue;
        const was = last?.get(s.id), before = (was?.prompts || []).filter(id => there.has(id)), mark = was?.marks.find(m => /[<>[\]{}【】「」『』|=#*~]/.test(m));
        if (!mark || !before.length || was.find !== String(s.findRegex ?? '')) continue;
        texts ??= (prompts || []).filter(p => p && !p.marker).map(p => String(p.content ?? '').toLowerCase());
        if (marksOf(s.findRegex).some(m => texts.some(x => has(x, m)))) continue; // (many prompts name it now)
        out.push({ id: s.id, name: named(s), mark: mark[0] === '<' ? `${mark}>` : mark, prompts: before });
    }
    return out;
}

// ---- Running ----
// screen: only what is shown; ai: only what is sent; both; chat: the message itself, for good.
export const kindOf = s => (s?.markdownOnly ? (s.promptOnly ? 'both' : 'screen') : s?.promptOnly ? 'ai' : 'chat');

// As SillyTavern decides it (extensions/regex/engine.js). on: screen | ai | chat; place: 1 what the user writes, 2 what the AI writes.
export function runsOn(s, on, { place = 2, depth } = {}) {
    if (!s || s.disabled || !s.findRegex) return false;
    if (!(on === 'screen' ? s.markdownOnly : on === 'ai' ? s.promptOnly : !s.markdownOnly && !s.promptOnly)) return false;
    const limit = (v, least) => v !== null && v !== undefined && !Number.isNaN(Number(v)) && Number(v) >= least;
    if (typeof depth === 'number' && ((limit(s.minDepth, -1) && depth < Number(s.minDepth)) || (limit(s.maxDepth, 0) && depth > Number(s.maxDepth)))) return false;
    return Array.isArray(s.placement) && s.placement.includes(place);
}

// Does another order give the same? texts: [{ text, place, depth }]; run(regex, text): runOne.
export function compareOrders(a, b, texts, run, { budget = 1500, now = () => Date.now(), most = 20 } = {}) {
    const start = now(), out = { checked: 0, stopped: false, differ: [] };
    const all = (list, text) => { for (const s of list) { try { text = run(s, text); } catch { /* a broken one changes nothing */ } } return text; };
    for (const t of texts || []) {
        if (now() - start > budget) { out.stopped = true; break; }
        for (const on of ['chat', 'screen', 'ai']) {
            const pick = list => list.filter(s => runsOn(s, on, t)), x = pick(a), y = pick(b);
            if (x.every((s, i) => s === y[i])) continue;
            // (what stands before the changed part runs once; what stands behind it only when that part gives something else)
            let from = 0, end = x.length;
            while (x[from] === y[from]) from++;
            while (end > from && x[end - 1] === y[end - 1]) end--;
            const start_ = all(x.slice(0, from), t.text), one = all(x.slice(from, end), start_), two = all(y.slice(from, end), start_);
            if (one === two) continue;
            const before = all(x.slice(end), one), after = all(y.slice(end), two);
            if (before === after || all(x, t.text) !== before || all(y, t.text) !== after) continue; // (the last two: it comes out differently every time)
            if (out.differ.length < most) out.differ.push({ ...t, on, before, after });
        }
        out.checked++;
    }
    return out;
}

// One regex on a text, as SillyTavern's runRegexScript does it, without filling in macros. For the worker that compares
// two orders: a pattern can take minutes on the wrong text, and only a worker can be stopped.
export function runOne(s, text) {
    if (!text) return text;
    let find;
    try {
        const m = String(s.findRegex).match(/(\/?)(.+)\1([a-z]*)/i);
        find = m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3]) ? new RegExp(s.findRegex) : new RegExp(m[2], m[3]);
    } catch { return text; }
    return text.replace(find, (...args) => String(s.replaceString ?? '').replace(/{{match}}/gi, '$0').replace(/\$(\d+)|\$<([^>]+)>/g, (_, num, name) => {
        const groups = args[args.length - 1];
        let got = num ? args[Number(num)] : groups && typeof groups === 'object' && groups[name];
        if (!got) return '';
        for (const t of s.trimStrings || []) got = got.replaceAll(t, '');
        return got;
    }));
}
