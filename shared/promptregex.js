// The rules for the regexes of a preset (page/promptregex.js, page/promptmgr.js): which prompt they go with,
// their order, copying them, what changed. Without a page, so the unit tests can ask them.
// Put into SillyTavern's page by pagekit.js as window.__stDesktopPromptRegex.
//
// SillyTavern keeps them in the preset (extensions.regex_scripts) and runs them from top to bottom, each on
// the result of the one before. It has no link to prompts: which one a regex goes with is a guess from what
// it looks for. So a guess is only used to show, to hint and to copy along; nothing is moved, switched or
// deleted because of it.

// Tags of the page itself say nothing about a prompt.
const PAGE_TAGS = new Set('a abbr b big blockquote body br button center code dd del details div dl dt em font footer h1 h2 h3 h4 h5 h6 head header hr html i img input ins kbd label li main mark ol option p pre q s samp script section select small span strike strong style sub summary sup svg table tbody td textarea tfoot th thead tr tt u ul'.split(' '));

// The find field of SillyTavern: /pattern/flags, or a bare pattern.
export function patternOf(find) {
    const s = String(find ?? ''), m = s.match(/^\/([\s\S]+)\/([a-z]*)$/i);
    return m ? { source: m[1], flags: m[2] } : { source: s, flags: '' };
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
const named = s => String(s?.scriptName ?? '').trim() || 'No name';
const DOES = { findRegex: '', replaceString: '', trimStrings: [], placement: [], markdownOnly: false, promptOnly: false, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null };
const does = s => JSON.stringify(Object.entries(DOES).map(([k, none]) => s?.[k] ?? none));
export const sameRegex = (a, b) => does(a) === does(b);

// Regexes of one preset into another. target: { prompts, order, scripts }; promptIds: the prompts there they come with.
// replace: these were copied over older ones; an older version of the same regex would run first and win, so it goes too.
export function copyRegexes(from, target, { newId, promptIds = [], replace = false } = {}) {
    const there = Array.isArray(target?.scripts) ? target.scripts.slice() : [], ids = new Set(there.map(s => s?.id)), known = new Set(there.map(does)), add = [];
    let replaced = 0;
    for (const s of from || []) {
        if (!s || known.has(does(s))) continue;
        known.add(does(s));
        const copy = structuredClone(s), old = replace ? there.findIndex(x => x && !from.some(y => y !== s && does(y) === does(x)) && (x.id === s.id || (named(x) === named(s) && x.findRegex === s.findRegex))) : -1;
        if (old >= 0) { copy.id = there[old].id ?? copy.id; there[old] = copy; replaced++; continue; }
        if (!copy.id || ids.has(copy.id)) copy.id = newId();
        ids.add(copy.id); add.push(copy);
    }
    const at = add.length ? placeFor(there, ties(there, target?.prompts), promptIds, target?.order) : there.length;
    return { scripts: [...there.slice(0, at), ...add, ...there.slice(at)], added: add.length + replaced };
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
export function regexChanges(before, now) {
    before = (before || []).filter(Boolean); now = (now || []).filter(Boolean);
    const [olds, news] = keys(before, now), was = new Map(before.map((s, i) => [olds[i], s])), is = new Set(news), moved = movedAmong(olds, news), out = [];
    for (const [i, s] of now.entries()) {
        const old = was.get(news[i]), what = !old ? ['added'] : [!!old.disabled !== !!s.disabled && (s.disabled ? 'off' : 'on'), (!sameRegex(old, s) || named(old) !== named(s)) && 'changed', moved.has(news[i]) && 'moved'].filter(Boolean);
        if (what.length) out.push({ id: s.id, name: named(s), what: what.join(', ') });
    }
    for (const [i, s] of before.entries()) if (!is.has(olds[i])) out.push({ id: s.id, name: named(s), what: 'removed' });
    return out;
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
// renamed. Only formats (<status>, [weather:): ordinary words come and go.
export function lostTies(scripts, last, now, prompts) {
    const there = new Set((prompts || []).map(p => p?.identifier)), out = [];
    let texts = null;
    for (const s of scripts || []) {
        if (!s || s.disabled || now?.get(s.id)?.length) continue;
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
            const before = all(x, t.text), after = all(y, t.text);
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
