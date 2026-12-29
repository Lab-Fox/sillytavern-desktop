// A new version of a preset put into the one that is there, without losing one's own changes (U1; the window comes with U2).
// Three are compared, as Git does it: how the preset came, how it is now, and the new file. What only one side changed is that
// side's; a text both changed stays as the user has it, and the maker's new one is a version behind it. Nothing is changed in place.
import { Tx } from './say.js';
import { FIRST, KEY, versionsIn, withBody, withVersion } from './promptversions.js';
import { QUICK, carryOver, carryQuick, isOn, previousPreset, readSettings, writeSetting } from './presetsettings.js';
import { LINKS, asMeant, baseOf, carryRegexes, linksIn, withLinks } from './promptregex.js';
import { applied, joinedLike } from './versionregex.js';
import { movedIds } from './prompteditor.js';
import { FIXED, cleanBody, fieldsOf, isConnection, isStock, orderIn, promptsIn, sameBody, sameField, sameText, sameValue, versionsOf } from './presetcame.js';

const copy = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const byId = body => new Map(promptsIn(body).map(p => [p.identifier, p]));
const own = p => !p.marker && !FIXED.has(p.identifier);
const nameKey = p => { const t = String(p.name ?? '').toLowerCase(); return t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || t.trim(); };

// ---- Which prompt of the new version is which ----
function pieces(text) {
    const words = String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], out = new Set();
    if (words.length < 6) for (const w of words) out.add(w); else for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    return out;
}
function likeness(a, b) {
    if (!a.size || !b.size) return 0;
    let n = 0;
    const [small, large] = a.size < b.size ? [a, b] : [b, a];
    for (const x of small) if (large.has(x)) n++;
    return 2 * n / (a.size + b.size);
}
// old id -> new id. The id only when name or text agree too (some makers use one again for another prompt), then the name,
// then the likeness of the text.
export function pairPrompts(old, next) {
    const A = promptsIn(old), B = promptsIn(next), out = new Map(), taken = new Set(), there = new Map(B.map(p => [p.identifier, p])), known = new Map();
    const of = p => { if (!known.has(p)) known.set(p, pieces(p.content)); return known.get(p); };
    const pair = (a, b) => { out.set(a.identifier, b.identifier); taken.add(b.identifier); };
    const left = () => [A.filter(a => own(a) && !out.has(a.identifier)), B.filter(b => own(b) && !taken.has(b.identifier))];
    for (const a of A) {
        const b = there.get(a.identifier);
        if (!b) continue;
        if (FIXED.has(a.identifier) || a.marker || b.marker) { if (!!a.marker === !!b.marker || FIXED.has(a.identifier)) pair(a, b); continue; }
        if (nameKey(a) === nameKey(b) || sameText(a.content, b.content) || likeness(of(a), of(b)) >= 0.4) pair(a, b);
    }
    const groups = list => { const m = new Map(); for (const p of list) { const k = nameKey(p); if (k) m.set(k, [...(m.get(k) || []), p]); } return m; };
    {
        const [a, b] = left(), G = groups(b);
        for (const [k, mine] of groups(a)) {
            const theirs = (G.get(k) || []).slice();
            // (a name more than once, as dividers have: the same text first, then in their order)
            for (const same of [(x, y) => sameText(x.content, y.content), (x, y) => likeness(of(x), of(y)) >= 0.4, () => true]) for (const x of mine) if (!out.has(x.identifier)) { const i = theirs.findIndex(y => same(x, y)); if (i >= 0) pair(x, theirs.splice(i, 1)[0]); }
        }
    }
    const [a, b] = left(), where = new Map(), found = [];
    for (const y of b) for (const w of of(y)) where.set(w, [...(where.get(w) || []), y]);
    for (const x of a) {
        const may = new Map();
        for (const w of of(x)) for (const y of where.get(w) || []) may.set(y, (may.get(y) || 0) + 1);
        for (const [y, n] of may) { const l = 2 * n / (of(x).size + of(y).size); if (l >= 0.5 && Math.min(of(x).size, of(y).size) >= 4) found.push([l, x, y]); }
    }
    for (const [, x, y] of found.sort((p, q) => q[0] - p[0])) if (!out.has(x.identifier) && !taken.has(y.identifier)) pair(x, y);
    return out;
}
// How much of the new one is in the old one, 0 to 1: under 0.3 it is another preset.
export function inCommon(old, next, pairs = pairPrompts(old, next)) {
    const A = promptsIn(old).filter(own), B = promptsIn(next).filter(own), mine = new Set(A.map(p => p.identifier));
    if (!A.length || !B.length) return 0;
    return [...pairs.keys()].filter(id => mine.has(id)).length / Math.max(1, Math.min(A.length, B.length));
}

// ---- Which preset it is a new version of ----
// The numbers in a name: "Celia v4.5" -> [[4, 5, 0]]; the size of a model (8B) is none.
const NUMBER = /(?:^|[^\p{L}\d])(?:v|ver|version)?\.?[ _]?(\d+(?:[._]\d+)*)([ac-z]?)(?![\p{L}\d])/giu;
const versionOf = name => [...String(name).matchAll(NUMBER)].map(m => [...m[1].split(/[._]/).map(Number), m[2] ? m[2].toLowerCase().charCodeAt(0) - 96 : 0]);
// Below 0: a is older. 0: the same, or nobody can tell.
export function compareVersions(a, b) {
    const A = versionOf(a), B = versionOf(b);
    if (!A.length || !B.length) return 0;
    for (let i = 0; i < Math.max(A.length, B.length); i++) for (let k = 0; k < Math.max(A[i]?.length || 0, B[i]?.length || 0); k++) { const d = (A[i]?.[k] || 0) - (B[i]?.[k] || 0); if (d) return d; }
    return 0;
}
// Two names that are the same but for the version
export const sameFamily = (a, b) => previousPreset(a, [b]).length > 0;
// all: [{ name, body }]. Those it can be a new version of, the likeliest first: [{ name, common, newer: the installed one has a higher number,
// family: the same name but for the number. Without it they can be two variants of one preset: nothing to put together unasked }]
export function olderOnes(name, next, all) {
    const names = all.map(x => x.name), body = new Map(all.map(x => [x.name, x.body])), rate = n => ({ name: n, common: inCommon(body.get(n), next), newer: compareVersions(n, name) > 0, family: sameFamily(name, n) }), good = l => l.map(rate).filter(x => x.common >= 0.3);
    const family = good(previousPreset(name, names));
    if (family.length) return family.sort((a, b) => (b.name === name) - (a.name === name) || a.newer - b.newer || compareVersions(b.name, a.name) || b.common - a.common);
    // (another name altogether: a quick look at all of them, a close one at the best)
    const key = p => `${p.identifier}\n${nameKey(p)}`, mine = promptsIn(next).filter(own), keys = new Set(mine.flatMap(p => [key(p), String(p.content ?? '').trim()].filter(x => x.length > 8)));
    const quick = all.map(x => { const list = promptsIn(x.body).filter(own); return { name: x.name, n: list.filter(p => keys.has(key(p)) || keys.has(String(p.content ?? '').trim())).length / Math.max(1, Math.min(list.length, mine.length)) }; }).filter(x => x.n >= 0.15).sort((a, b) => b.n - a.n).slice(0, 3);
    return good(quick.map(x => x.name)).sort((a, b) => a.newer - b.newer || b.common - a.common);
}

// ---- In words ----
// What it does, in a line or two. seen: { both: how many texts both changed }
export function summary(items) {
    const n = k => items.filter(i => i.kind === k).length, of = (k, f) => items.filter(i => i.kind === k).reduce((s, i) => s + f(i), 0), set = who => items.filter(i => i.kind === 'setting' && i.who === who).length;
    const both = n('both'), changed = n('changed') + both, news = [changed && Tx('{n} prompt changed|{n} prompts changed', { n: changed }), n('new') && Tx('{count} new', { count: n('new') }), n('gone') + n('left') && Tx('{count} gone', { count: n('gone') + n('left') })].filter(Boolean);
    if (!news.length && set('maker')) news.push(Tx('{n} setting changed|{n} settings changed', { n: set('maker') }));
    const mine = ['kept', 'both', 'own', 'left', 'out'].reduce((s, k) => s + n(k), 0) + set('you') + of('values', i => i.n) + of('regexes', i => i.kept.length) + of('order', i => i.switched.length + i.moved.length);
    return { news: news.length ? `${news.join(', ')}.` : Tx('Nothing new in it.'), any: news.length > 0, mine, yours: mine ? Tx('Your change stays.|Your {n} changes stay.', { n: mine }) : '', both };
}
const NAMES = { temperature: Tx('Temperature'), top_p: Tx('Top P'), top_k: Tx('Top K'), top_a: Tx('Top A'), min_p: Tx('Min P'), frequency_penalty: Tx('Frequency penalty'), presence_penalty: Tx('Presence penalty'), repetition_penalty: Tx('Repetition penalty'), openai_max_context: Tx('Context'), openai_max_tokens: Tx('Reply length'), stream_openai: Tx('Streaming'), seed: Tx('Seed'), n: Tx('Replies at once'), reasoning_effort: Tx('Reasoning effort') };
export const settingName = key => NAMES[key] || String(key).replace(/^openai_|_openai$/g, '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

// ---- What the app keeps beside a preset, for new ids ----
// ids: old id -> new id. order: the new list; a new prompt between two of a section belongs to it.
export function mapSections(sections, ids, order) {
    const list = (order || []).map(e => e.identifier), old = new Set(ids.values()), out = (sections || []).map(s => ({ ...s, promptIds: [...new Set((s.promptIds || []).map(id => ids.get(id)).filter(Boolean))] })), at = id => out.find(s => s.promptIds.includes(id));
    for (const [i, id] of list.entries()) if (!old.has(id) && !at(id)) { let k = i + 1; while (k < list.length && !at(list[k]) && !old.has(list[k])) k++; const s = i && at(list[i - 1]); if (s && k < list.length && at(list[k]) === s) s.promptIds.push(id); }
    return out.filter(s => s.promptIds.length).map(s => ({ ...s, promptIds: s.promptIds.sort((a, b) => list.indexOf(a) - list.indexOf(b)) }));
}
export function mapStudio(studio, ids) {
    const to = id => ids.get(id) || (ids.has(id) ? null : id), keys = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [to(k), v]).filter(([k]) => k)), long = [...ids].filter(([a, b]) => b && a !== b).sort((a, b) => b[0].length - a[0].length);
    // (the id of a line has those of its prompts in it)
    const line = t => { let out = t; const wait = []; for (const [a, b] of long) if (a.length > 3 && out.includes(a)) { out = out.split(a).join(`\u0001${wait.length}\u0001`); wait.push(b); } return out.replace(/\u0001(\d+)\u0001/g, (m, i) => wait[i]); };
    return { ...studio, positions: keys(studio?.positions), collapsed: keys(studio?.collapsed), frames: (studio?.frames || []).map(f => ({ ...f, nodeIds: (f.nodeIds || []).map(to).filter(Boolean) })), reroutes: (studio?.reroutes || []).map(r => ({ ...r, edgeId: line(r.edgeId) })) };
}

// ---- One prompt ----
// The text of one side and the settings (role, depth ...) each side changed.
function merged(c, w, n, text) {
    const out = { ...n, content: text };
    for (const k of fieldsOf(w)) if (!sameField(w, c, k)) out[k] = w[k];
    return out;
}
function freeName(list, name) { const names = new Set(list.map(v => v.name)); let out = name; for (let i = 2; names.has(out); i++) out = `${name} ${i}`; return out; }
// (alt: the text as it came before the user's values went into it: either one is untouched)
// Regexes that are only for a version (shared/versionregex.js): the user's when the user changed that, else the maker's.
const sameIds = (a, b) => { const x = Array.isArray(a) ? a : [], y = Array.isArray(b) ? b : []; return x.length === y.length && x.every(i => y.includes(i)); };
const like = (v, src) => { const { regexes, off, mineRx, ...rest } = v; return { ...rest, ...(src?.regexes ? { regexes: src.regexes } : {}), ...(src?.off ? { off: src.off } : {}), ...(src?.mineRx ? { mineRx: true } : {}) }; };
const rxOf = (c, w, n) => (w && !(sameIds(c?.regexes, w.regexes) && sameIds(c?.off, w.off)) ? w : n);
const untouched = (w, c) => sameText(w.body.content, c.body.content) || (c.alt !== undefined && sameText(w.body.content, c.alt));
// c, w, n: all versions as the prompt came, as it is, in the new file. choice: 'mine' | 'theirs' | nothing.
// waits(version id): the same choice for one that waits. Gives { on, list, both: the maker and the user changed the same text }
function mergeVersions(c, w, n, choice, newId, waits = () => undefined) {
    const at = (v, id) => v.list.find(x => x.id === id), out = [], mineAt = new Map();
    let both = false;
    const keep = (id, name, body) => { const v = like({ id: newId(), name: '', body }, at(w, id)); mineAt.set(id, v.id); extra.push([v, name]); }, extra = [];
    for (const v of n.list) {
        const cv = at(c, v.id), wv = at(w, v.id), as = x => like(x, rxOf(cv, wv, v));
        if (!wv) { if (!cv || !sameBody(cv.body, v.body)) out.push(copy(v)); continue; } // (deleted by the user, and the maker did nothing with it: it stays away)
        const name = cv && wv.name !== cv.name ? wv.name : v.name;
        if (!cv) { if (!sameBody(wv.body, v.body)) { both = true; keep(v.id, wv.name, wv.body); } out.push(as({ ...copy(v), name })); continue; }
        const mine = !untouched(wv, cv) || (v.id !== w.on && waits(v.id) === 'mine'), theirs = !sameText(v.body.content, cv.body.content);
        if (mine && theirs && !sameText(wv.body.content, v.body.content) && !untouched(wv, cv)) { both = true; keep(v.id, wv.name, wv.body); out.push(as({ ...copy(v), name: v.name })); } else out.push(as({ ...copy(v), name, body: merged(cv.body, wv.body, v.body, mine ? wv.body.content : v.body.content) }));
    }
    for (const v of w.list) if (!at(n, v.id)) { const cv = at(c, v.id); if (!cv || !sameBody(cv.body, v.body) || waits(v.id) === 'mine') out.push(copy(v)); }
    for (const [v, name] of extra) out.push({ ...v, name: freeName(out, name === 'Original' ? 'Mine' : name) });
    const chosen = w.on !== c.on || mineAt.has(w.on) ? mineAt.get(w.on) ?? w.on : n.on, list = out.length ? out : copy(n.list);
    let on = list.some(v => v.id === chosen) ? chosen : list.some(v => v.id === n.on) ? n.on : list[0].id;
    // Asked for one side: that text is shown, the other one waits
    const shown = choice && (choice === 'mine' ? at(w, w.on) : at(n, n.on));
    if (shown && !sameBody(list.find(v => v.id === on).body, shown.body)) {
        const now = list.find(v => v.id === on), there = list.find(v => sameBody(v.body, shown.body));
        if (there) on = there.id;
        else if (choice === 'mine') { const v = like({ id: newId(), name: freeName(list, 'Mine'), body: copy(shown.body) }, shown); list.push(v); on = v.id; } else {
            // (the maker's under "Original", the mixed or own one behind it)
            const id = newId(); list.push(like({ id, name: freeName(list, now.name === 'Original' ? 'Mine' : now.name), body: now.body }, now));
            list[list.indexOf(now)] = like({ ...now, body: copy(shown.body), name: shown.name }, shown);
        }
    }
    // (two of the same are one)
    const seen = [];
    for (const v of list) { const twin = seen.find(x => x.name === v.name && sameBody(x.body, v.body)); if (twin) { if (on === v.id) on = twin.id; } else seen.push(v); }
    return { on, list: seen, both };
}

// ---- The list ----
// The maker's order, with what the user took out, moved and put in. to: old id -> new id; back: taken out, wanted again;
// stay: gone at the maker's, wanted all the same.
function mergeOrder(c, w, n, to, back, stay) {
    const C = c.map(e => ({ ...e, identifier: to(e.identifier) })).filter(e => e.identifier), W = w.map(e => ({ ...e, identifier: to(e.identifier) })).filter(e => e.identifier);
    const inC = new Map(C.map(e => [e.identifier, !!e.enabled])), inW = new Map(W.map(e => [e.identifier, !!e.enabled])), inN = new Set(n.map(e => e.identifier));
    for (const id of back) if (!inW.has(id)) inC.delete(id);
    const both = l => l.filter(e => inC.has(e.identifier) && inW.has(e.identifier)), moved = new Set(movedIds(both(C), both(W)));
    const out = n.filter(e => !(inC.has(e.identifier) && !inW.has(e.identifier))).map(e => ({ ...e }));
    const gone = new Set(n.map(e => e.identifier).filter(id => inC.has(id) && !inW.has(id))), switched = [], took = [];
    for (const e of out) if (inC.has(e.identifier) && inW.has(e.identifier) && inC.get(e.identifier) !== inW.get(e.identifier) && !!e.enabled !== inW.get(e.identifier)) { e.enabled = inW.get(e.identifier); switched.push(e.identifier); }
    // Put behind the one it stands behind now: what the user moved, and what only the user has in the list
    const place = W.map((e, i) => ({ e, i })).filter(({ e }) => (moved.has(e.identifier) && inN.has(e.identifier) && !gone.has(e.identifier)) || (!inN.has(e.identifier) && (!inC.has(e.identifier) || stay.has(e.identifier))));
    const wait = new Set(place.map(x => x.e.identifier)), old = new Map(out.map(e => [e.identifier, e]));
    let list = out.filter(e => !wait.has(e.identifier));
    for (const { e, i } of place) {
        let at = -1;
        for (let k = i - 1; k >= 0 && at < 0; k--) at = list.findIndex(x => x.identifier === W[k].identifier);
        if (at < 0) for (let k = i + 1; k < W.length && at < 0; k++) { const j = list.findIndex(x => x.identifier === W[k].identifier); if (j >= 0) at = j - 1; else continue; break; }
        const it = old.get(e.identifier) || { identifier: e.identifier, enabled: !!e.enabled };
        list = [...list.slice(0, at + 1), it, ...list.slice(at + 1)];
        if (moved.has(e.identifier)) took.push(e.identifier);
    }
    return { list, switched, moved: took, out: gone };
}

const once = l => { const seen = new Set(); return l.filter(e => !seen.has(e.identifier) && seen.add(e.identifier)); };

// ---- All of it ----
// came: how it came (null: nobody knows, then as it is now); now: as it is; next: the new file, as its maker made it.
// rx: how its regexes came (baseOf, page/presetcame.js), when it is known better than from came.
export function planUpdate(came, now, next, { newId = () => crypto.randomUUID(), rx = null } = {}) {
    const from = { came: came || now, now, next: cleanBody(next), rx, newId };
    // (several prompts were put into one: the others are read as if they were, too, so each text meets its own)
    if (Object.values(versionsIn(now.extensions, promptsIn(now))).some(r => r.list.some(v => v.from))) {
        const first = pairPrompts(from.came, from.next), there = byId(from.next), had = byId(from.came), was = new Map(), mine = promptsIn(now);
        for (const p of mine) for (const v of versionsOf(now, p).list) if (v.from?.id) was.set(v.from.id, v);
        // (nobody knows how it came: the same id counts when name or text agree; some makers use an id again for another prompt)
        const to = id => { const q = there.get(id), v = was.get(id); return first.get(id) || (q && !had.has(id) && (!v || nameKey(q) === nameKey({ name: v.from.name }) || sameText(q.content, v.body.content) || likeness(pieces(q.content), pieces(v.body.content)) >= 0.4) ? id : null); };
        // Behind a prompt of the user's own there is no such row at the maker's: its texts are looked at one by one
        const loose = new Map(), used = new Set();
        for (const p of mine) if (!p.marker && !had.has(p.identifier) && !there.has(p.identifier)) {
            const L = { c: [], n: [] };
            for (const v of versionsOf(now, p).list) {
                const c = v.from?.id && !mine.some(x => x.identifier === v.from.id) && had.get(v.from.id), n = c && there.get(to(v.from.id)), as = (b, x) => { const all = versionsOf(b, x), y = all.list.find(z => z.id === v.from.version) || all.list.find(z => z.id === all.on); return { ...copy(v), from: { ...copy(v.from), id: x.identifier }, body: copy(y.body) }; };
                if (!c || c.marker) continue;
                L.c.push(as(from.came, c)); used.add(`c${c.identifier}`); if (n && !n.marker) { L.n.push(as(from.next, n)); used.add(`n${n.identifier}`); }
            }
            if (L.c.length) loose.set(p.identifier, L);
        }
        const less = (b, k) => (loose.size ? { ...b, prompts: b.prompts.filter(p => !used.has(k + p?.identifier)), prompt_order: (Array.isArray(b.prompt_order) ? b.prompt_order : []).map(o => (Array.isArray(o?.order) ? { ...o, order: o.order.filter(e => !used.has(k + e?.identifier)) } : o)) } : b);
        from.next = less(joinedLike(from.next, now, to), 'n'); from.came = less(joinedLike(from.came, now), 'c'); from.loose = loose;
    }
    const pairs = pairPrompts(from.came, from.next), inCame = byId(from.came), inNext = byId(from.next), taken = new Set(pairs.values());
    // Made by the user: the same one can have come with the new version, too (somebody copied it from there)
    for (const p of promptsIn(now)) if (!inCame.has(p.identifier)) {
        const same = q => q && !taken.has(q.identifier) && (FIXED.has(p.identifier) || p.marker ? q.identifier === p.identifier : sameBody(p, q) && nameKey(p) === nameKey(q)), q = same(inNext.get(p.identifier)) ? inNext.get(p.identifier) : promptsIn(from.next).find(same);
        if (q) { pairs.set(p.identifier, q.identifier); taken.add(q.identifier); }
    }
    const plan = { from, pairs, common: inCommon(from.came, from.next, pairs), unknown: !came };
    const first = applyUpdate(plan);
    return { ...plan, items: first.items, first };
}

// choices: { [key of an item]: 'mine' | 'theirs' }
// Gives { body, ids: old id -> new id, rx: how its regexes count from now on, items, problems }. A body with problems must not be used.
// items: [{ key, kind, who: 'maker' | 'you' | 'both', name, id, mine, theirs, choice }]
//   prompts: changed, new, gone (maker); kept, own, out, left (you: left = the maker took it out, yours is in the preset but not in the list); both
//   the rest: switched, moved, setting, regexes
export function applyUpdate({ from, pairs }, choices = {}) {
    const { came, now, next, newId, loose = new Map() } = from, C = byId(came), W = byId(now), N = byId(next), items = [], back = new Map([...pairs].map(([a, b]) => [b, a]));
    const orderC = orderIn(came) || [], orderW = orderIn(now) || [], orderN = orderIn(next);
    const withValues = (p, r) => (p && r?.contents.has(p.identifier) ? { ...p, content: r.contents.get(p.identifier) } : p);
    const pick = key => (Object.hasOwn(choices, key) ? choices[key] : undefined);
    const say = (key, kind, who, more) => items.push({ key, kind, who, ...more, choice: pick(key) });
    // Values the user chose in the panel are no other text: they go into the new texts, and into the old ones before comparing.
    const view = b => ({ prompts: promptsIn(b), order: orderIn(b) || [] }), values = b => new Map(readSettings(promptsIn(b), orderIn(b) || []).map(s => [s.name, s.value])), first = values(came);
    const chosen = new Set([...values(now)].filter(([k, v]) => !first.has(k) || first.get(k) !== v).map(([k]) => k).filter(k => !usualIn(now, k))), settle = (b, some) => carryOver(view(now), view(b), { mine: name => some.has(name) });
    const kept = chosen.size ? settle(next, chosen) : null, landed = new Set([...chosen].filter(k => !valueLost(k, now, { prompts: promptsIn(next).map(p => withValues(p, kept)), order: (orderN || []).map(e => (kept.enabled.has(e.identifier) ? { ...e, enabled: kept.enabled.get(e.identifier) } : e)) })));
    // (one the new version can't take: then the text with it is a text of the user)
    let known = landed.size ? settle(came, landed) : null;
    // (set back to the usual one by the user: that is no other text either)
    for (const s of readSettings(promptsIn(came), orderC)) if (s.kind !== 'prompts' && usualIn(now, s.name)) {
        const mine = readSettings(promptsIn(now), orderW).find(x => x.name === s.name).value, text = known?.contents.get(s.prompt) ?? C.get(s.prompt).content, done = mine === s.value ? null : writeSetting(text, s.name, mine);
        if (done?.content && done.content !== text) (known ??= { contents: new Map(), enabled: new Map(), kept: [], lost: [] }).contents.set(s.prompt, done.content);
    }
    if (kept?.kept.length) say('values', 'values', 'you', { name: kept.kept.map(k => k.label).join(', '), n: kept.kept.length });

    // ---- Prompts ----
    const ids = new Map(pairs), prompts = [], records = [], absent = new Set(), notListed = new Set(), wanted = new Set(), stays = new Set(), used = new Set(N.keys());
    const listed = l => new Set(l.map(e => e.identifier)), wasListed = listed(orderC), isListed = listed(orderW), listedN = listed(orderN || []);
    const put = (p, id, v) => { const on = v.list.find(x => x.id === v.on); prompts.push({ ...withBody({ ...p, identifier: id }, on.body) }); if (v.list.length > 1) records.push([id, { on: v.on, list: v.list.map(x => { const { body, ...more } = x; return x.id === v.on ? more : { ...more, body }; }) }]); };
    const label = p => String(p?.name ?? '').trim() || Tx('No name'), gone = (key, base, w, C_, W_, N_) => { for (const v of W_) { const cv = C_.find(x => x.id === v.id); if (cv && !N_.some(x => x.id === v.id) && sameBody(cv.body, v.body)) say(`${key}/${v.id}`, 'gone', 'maker', { ...base, name: `${label(w)} (${v.name})`, mine: v.body.content }); } }, theirsNot = v => { for (const x of v.list) if (x.regexes || x.off) x.mineRx = true; return v; };
    for (const n of promptsIn(next)) {
        const id = back.get(n.identifier), c = id && C.get(id), wNow = id && W.get(id), w = wNow && !c && !wNow.marker && isStock(wNow) ? null : wNow, key = id ? `p:${id}` : `n:${n.identifier}`, base = { name: label(w || n), id: n.identifier };
        if (n.marker) { // (it has no text, but how it is sent can be changed)
            const mine = w ? fieldsOf(w).filter(k => !sameField(w, c || {}, k) && !sameField(w, n, k)) : [], out = copy(n);
            if (pick(key) !== 'theirs') for (const k of mine) out[k] = copy(w[k]);
            if (mine.length) say(key, 'kept', 'you', { ...base, fields: mine });
            prompts.push(out);
            continue;
        }
        if (!c && !w) { if (pick(key) === 'mine') absent.add(n.identifier); else prompts.push(copy(withValues(n, kept))); if (pick(key) === 'mine' || !FIXED.has(n.identifier)) say(key, 'new', 'maker', { ...base, theirs: n.content }); const rec = versionsIn(next.extensions, [n])[n.identifier]; if (rec && pick(key) !== 'mine') records.push([n.identifier, copy(rec)]); continue; }
        if (c && !w) { // (deleted; SillyTavern's own ones come back by themselves)
            if (pick(key) === 'theirs' || FIXED.has(id)) { prompts.push(copy(withValues(n, kept))); if (!FIXED.has(id)) wanted.add(n.identifier); } else absent.add(n.identifier);
            if (!FIXED.has(id)) say(key, 'out', 'you', { ...base, name: label(n), theirs: n.content });
            continue;
        }
        const n2 = withValues(n, kept), c2 = withValues(c, known), vW = theirsNot(versionsOf(now, w)), vN = versionsOf(next, n2), vC = c2 ? versionsOf(came, c2) : { on: vN.on, list: [] };
        if (c2 && c2 !== c) for (const v of vC.list) if (v.id === vC.on) v.alt = c.content;
        const v = mergeVersions(vC, vW, vN, pick(key), newId, x => pick(`${key}/${x}`)), mineName = c && label(c) !== label(w) && pick(key) !== 'theirs';
        put({ ...copy(n2), name: mineName ? w.name : n.name }, n.identifier, v);
        const inC = vC.list.find(x => x.id === vC.on), shownW = vW.list.find(x => x.id === vW.on).body, shownN = vN.list.find(x => x.id === vN.on).body;
        const mine = !inC || !(sameBody(shownW, inC.body) || sameBody({ ...shownW, content: '' }, { ...inC.body, content: '' }) && untouched({ body: shownW }, inC)) || vW.on !== vC.on, theirs = !inC || !sameBody(shownN, inC.body), differ = !sameBody(shownW, shownN);
        // (the maker left it in the file, but not in the list)
        const dropped = !!orderN && !listedN.has(n.identifier) && isListed.has(id) && wasListed.has(id);
        if (dropped) { if (pick(key) === 'mine') stays.add(n.identifier); say(key, mine ? 'left' : 'gone', mine ? 'both' : 'maker', { ...base, mine: shownW.content, theirs: shownN.content }); continue; }
        if (v.both || mine || theirs || mineName) if (differ || v.both || mineName) say(key, v.both ? 'both' : mine && theirs && differ ? 'both' : mine || (mineName && !theirs) ? 'kept' : 'changed', v.both || (mine && theirs) ? 'both' : mine || (mineName && !theirs) ? 'you' : 'maker', { ...base, mine: shownW.content, theirs: shownN.content });
        // (texts that wait and only the maker changed)
        for (const x of vN.list) { const cv = vC.list.find(y => y.id === x.id), wv = vW.list.find(y => y.id === x.id); if (x.id !== vN.on && x.id !== vW.on && cv && wv && untouched(wv, cv) && !sameText(x.body.content, cv.body.content)) say(`${key}/${x.id}`, 'changed', 'maker', { ...base, name: `${label(w)} (${wv.name})`, mine: wv.body.content, theirs: x.body.content }); }
        gone(key, base, w, vC.list, vW.list, vN.list);
    }
    for (const w of promptsIn(now)) {
        if (pairs.has(w.identifier)) continue;
        const c = C.get(w.identifier), key = `p:${w.identifier}`, base = { name: label(w), id: w.identifier, mine: w.content };
        const vW = theirsNot(versionsOf(now, w)), vC = c ? versionsOf(came, withValues(c, known)) : null;
        if (vC) for (const v of vC.list) if (v.id === vC.on) v.alt = c.content;
        const touched = !vC || vW.on !== vC.on || vW.list.length !== vC.list.length || vW.list.some(v => { const x = vC.list.find(y => y.id === v.id); return !x || !(untouched(v, x) && sameBody({ ...x.body, content: '' }, { ...v.body, content: '' })); });
        // (texts of the maker behind one of the user's own)
        const L = c ? null : loose.get(w.identifier);
        if (L) {
            const m = mergeVersions({ on: vW.on, list: L.c }, vW, { on: vW.on, list: L.n }, undefined, newId, x => pick(`${key}/${x}`)), at = v => { const i = vW.list.findIndex(x => x.id === v.id); return i < 0 ? Infinity : i; };
            for (const n of L.n) { const cv = L.c.find(x => x.id === n.id), wv = vW.list.find(x => x.id === n.id); if (!sameText(n.body.content, cv.body.content) && !sameText(n.body.content, wv.body.content)) say(`${key}/${n.id}`, untouched(wv, cv) ? 'changed' : 'both', untouched(wv, cv) ? 'maker' : 'both', { ...base, name: `${label(w)} (${wv.name})`, mine: wv.body.content, theirs: n.body.content }); }
            gone(key, base, w, L.c, vW.list, L.n);
            vW.on = m.on; vW.list = m.list.map((v, i) => [at(v), i, v]).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0])).map(x => x[2]);
        }
        const stay = () => { let id = w.identifier; if (used.has(id)) id = newId(); used.add(id); ids.set(w.identifier, id); if (w.marker) prompts.push({ ...copy(w), identifier: id }); else put(copy(w), id, vW); return id; };
        // (SillyTavern puts its own ones into every preset: nobody made them, and nobody misses them)
        if (FIXED.has(w.identifier)) { if (!c || touched || w.marker) stay(); continue; }
        if (!c) { const id = stay(); say(key, 'own', 'you', { ...base, id }); continue; }
        if (pick(key) === 'mine') { stays.add(stay()); say(key, touched ? 'left' : 'gone', touched ? 'both' : 'maker', base); continue; }
        if (!touched) { say(key, 'gone', 'maker', base); continue; }
        if (pick(key) !== 'theirs') { const id = stay(); notListed.add(id); }
        if (isListed.has(w.identifier) || wasListed.has(w.identifier)) say(key, 'left', 'both', base); // (it wasn't in the list before either: nothing changes)
    }

    // ---- The list ----
    const there = new Set(prompts.map(p => p.identifier)), to = id => { const x = ids.get(id); return x && there.has(x) ? x : null; };
    const theirs = pick('order') === 'theirs', base = (orderN || orderW.map(e => ({ ...e, identifier: ids.get(e.identifier) }))).filter(e => e.identifier).map(e => ({ ...e })), on = (r, e) => (r?.enabled.has(e.identifier) ? { ...e, enabled: r.enabled.get(e.identifier) } : e);
    const m = theirs ? { list: base, switched: [], moved: [] } : mergeOrder(orderC.map(e => on(known, e)), orderW, base.map(e => on(kept, e)), to, wanted, stays);
    let list = m.list.filter(e => there.has(e.identifier) && !absent.has(e.identifier) && !notListed.has(e.identifier));
    // (the maker's order alone: what is one's own still has to be somewhere)
    if (theirs) for (const [i, e] of orderW.entries()) { const id = to(e.identifier); if (!id || notListed.has(id) || list.some(x => x.identifier === id) || N.has(id)) continue; let at = -1; for (let k = i - 1; k >= 0 && at < 0; k--) at = list.findIndex(x => x.identifier === to(orderW[k].identifier)); list = [...list.slice(0, at + 1), { identifier: id, enabled: !!e.enabled }, ...list.slice(at + 1)]; }
    const nameNow = id => label(prompts.find(p => p.identifier === id));
    if (m.switched.length || (theirs && Object.hasOwn(choices, 'order')) || m.moved.length) say('order', 'order', 'you', { switched: m.switched.map(nameNow), moved: m.moved.map(nameNow) });
    const has = (Array.isArray(next.prompt_order) ? next.prompt_order : []).filter(o => isObject(o) && Array.isArray(o.order)), main = has.find(o => String(o.character_id) === '100001') || has[0], orders = has.map(o => (o === main ? { ...copy(o), order: list } : { ...copy(o), order: once(o.order.filter(e => there.has(e?.identifier))).map(e => ({ ...e })) }));
    if (!orders.some(o => String(o.character_id) === '100001')) orders.push({ character_id: 100001, order: copy(list) }); // (where SillyTavern reads it)
    // (lists for single characters, from before SillyTavern had one for all)
    for (const o of Array.isArray(now.prompt_order) ? now.prompt_order : []) if (isObject(o) && Array.isArray(o.order) && !orders.some(x => String(x.character_id) === String(o.character_id))) orders.push({ ...copy(o), order: once(o.order.map(e => ({ ...e, identifier: to(e?.identifier) })).filter(e => e.identifier)) });

    // ---- Temperature and the like ----
    const body = {}, special = new Set(['prompts', 'prompt_order', 'extensions', 'name']);
    for (const k of new Set([...Object.keys(now), ...Object.keys(next)])) {
        if (special.has(k)) { if (k in now && k !== 'name') body[k] = null; continue; } // (they keep their places)
        if (isConnection(k)) { if (k in now) body[k] = copy(now[k]); continue; }
        const mine = k in now && k in came && !sameValue(now[k], came[k]), key = `s:${k}`, use = pick(key) || (mine || !(k in next) ? 'mine' : 'theirs');
        body[k] = copy(use === 'mine' && k in now ? now[k] : k in next ? next[k] : now[k]);
        if (k in next && k in now && !sameValue(next[k], now[k])) say(key, 'setting', mine ? 'you' : 'maker', { name: k, mine: now[k], theirs: next[k] });
    }
    body.prompts = prompts; body.prompt_order = orders;

    // ---- What extensions keep there, and the regexes ----
    const eC = isObject(came.extensions) ? came.extensions : {}, eW = isObject(now.extensions) ? now.extensions : {}, eN = isObject(next.extensions) ? next.extensions : {}, ours = new Set([KEY, LINKS, 'regex_scripts']);
    let ext = {};
    for (const k of new Set([...Object.keys(eW), ...Object.keys(eN)])) {
        if (ours.has(k)) { ext[k] = copy(k in eN ? eN[k] : eW[k]); continue; }
        const mine = k in eW && !(k in eC && sameValue(eW[k], eC[k]));
        if (mine && !(k in eN && !(k in eC) && sameValue(eN[k], eW[k]))) ext[k] = copy(eW[k]); else if (k in eN) ext[k] = copy(eN[k]);
    }
    delete ext[KEY];
    let rx = baseOf({ prompts: promptsIn(next), extensions: eN }), there_ = null;
    if (!('regex_scripts' in eN)) delete ext.regex_scripts;
    if (!(LINKS in eN)) delete ext[LINKS];
    if (pick('regexes') !== 'theirs') {
        const r = carryRegexes({ prompts: promptsIn(now), order: orderW, extensions: eW }, { prompts, order: list, extensions: eN }, from.rx || baseOf({ prompts: promptsIn(came), extensions: eC }), { newId, to });
        there_ = r?.ids; if (Array.isArray(ext.regex_scripts)) ext.regex_scripts = asMeant(ext.regex_scripts, eN);
        if (r) { if (r.any) ext = withLinks({ ...ext, regex_scripts: r.scripts }, r.links); rx = r.base; }
        if (r && (r.any || r.lost.length)) say('regexes', 'regexes', 'you', { kept: r.kept, lost: r.lost });
    } else { say('regexes', 'regexes', 'you', { kept: [], lost: [] }); if (Array.isArray(ext.regex_scripts)) ext.regex_scripts = asMeant(ext.regex_scripts, eN); }
    // (what is only for a version of the user has the ids it has there)
    for (const [id, rec] of records) ext = withVersion(ext, id, { ...rec, list: rec.list.map(v => { if (!v.regexes && !v.off) return v; const to_ = l => (v.mineRx ? l.map(x => there_?.get(x) ?? x) : l), out = like(v, null); return like(out, { regexes: to_(v.regexes || []), off: to_(v.off || []) }); }) });
    // (and it is attached to its prompt, also when the maker's one was attached to the prompt it was)
    if (records.length && Array.isArray(ext.regex_scripts)) {
        const links = linksIn(ext, ext.regex_scripts, prompts), more = {};
        for (const [id] of records) for (const v of versionsIn(ext, prompts.filter(p => p.identifier === id))[id]?.list || []) for (const x of v.regexes || []) if (!links[x] && ext.regex_scripts.some(s => s?.id === x)) more[x] = [id];
        if (Object.keys(more).length) ext = withLinks(ext, { ...links, ...more });
    }
    const list_ = b => (Array.isArray(b.regex_scripts) ? b.regex_scripts : []);
    ext = applied(ext, prompts, [...list_(eN), ...list_(eW)]);
    { const { [QUICK]: _, ...bare } = ext; ext = carryQuick(eW, QUICK in eN ? { ...bare, [QUICK]: copy(eN[QUICK]) } : bare, prompts, to); } // (switches in the Quick settings: the user's own)
    if (Object.keys(ext).length || 'extensions' in now || 'extensions' in next) body.extensions = ext;

    const out = { body, ids, rx, items };
    return { ...out, problems: checkResult(out, { came, now, next, choices, loose }) };
}

// Before anything is written: is it a whole preset, and is nothing of the user missing? Gives what is wrong, in words for a log.
// (the value its maker calls the usual one: then the new version's counts, as everywhere)
const usualIn = (b, name) => { const s = readSettings(promptsIn(b), orderIn(b) || []).find(x => x.name === name); return !!s && s.initial !== undefined && (String(s.value) === String(s.initial) || (s.kind === 'switch' && isOn(s.value) === isOn(s.initial))); };
// Is the value the user chose for a setting not in there?
function valueLost(name, now, { prompts, order }) {
    const mine = readSettings(promptsIn(now), orderIn(now) || []).find(s => s.name === name), is = readSettings(prompts, order).find(s => s.name === name);
    if (!mine) return false;
    if (!is) return true;
    return mine.kind === 'prompts' ? mine.names[mine.choices.indexOf(mine.value)] !== is.names?.[is.choices.indexOf(is.value)] : String(mine.value) !== String(is.value) && !(mine.kind === 'switch' && isOn(mine.value) === isOn(is.value));
}
export function checkResult({ body, ids }, { came, now, next = null, choices = {}, loose = new Map() }) {
    const out = [], list = Array.isArray(body?.prompts) ? body.prompts : [], seen = new Set();
    for (const p of list) { if (!isObject(p) || !p.identifier) out.push('a prompt without an id'); else if (seen.has(p.identifier)) out.push('a prompt twice'); else seen.add(p.identifier); }
    for (const o of body?.prompt_order || []) { const l = (o?.order || []).map(e => e?.identifier); if (new Set(l).size !== l.length) out.push('a prompt twice in the list'); if (l.some(id => !seen.has(id))) out.push('the list names a prompt that is not there'); }
    if (!orderIn(body)?.length && orderIn(now)?.length) out.push('the list is empty');
    const texts = new Map(), add = (id, t) => { if (!texts.has(id)) texts.set(id, new Set()); texts.get(id).add(String(t ?? '').replace(/\r\n?/g, '\n')); };
    for (const p of promptsIn(body)) for (const v of versionsOf(body, p).list) add(p.identifier, v.body.content);
    const cold = b => promptsIn(b).some(p => p.nemoPromptBody || versionsOf(b, p).list.some(v => v.body?.nemoPromptBody));
    if (cold(now) || cold(next)) out.push('a text is kept elsewhere and was not fetched');
    // Values chosen in the panel: in the new text, or still in the user's own
    const first = new Map(readSettings(promptsIn(came), orderIn(came) || []).map(s => [s.name, s.value]));
    for (const s of readSettings(promptsIn(now), orderIn(now) || [])) if (s.kind !== 'prompts' && first.get(s.name) !== s.value && !usualIn(now, s.name) && !Object.keys(choices).length && valueLost(s.name, now, { prompts: promptsIn(body), order: orderIn(body) || [] }) && !texts.get(ids.get(s.prompt))?.has(String(now.prompts.find(p => p?.identifier === s.prompt).content ?? '').replace(/\r\n?/g, '\n'))) out.push('a value the user chose is missing');
    const C = byId(came), listed = new Set((orderIn(body) || []).map(e => e.identifier));
    for (const w of promptsIn(now)) {
        if (w.marker && C.has(w.identifier) && ids.has(w.identifier) && choices[`p:${w.identifier}`] !== 'theirs') { const is = promptsIn(body).find(p => p.identifier === ids.get(w.identifier)); if (is && fieldsOf(w).some(k => !sameField(w, C.get(w.identifier), k) && !sameField(w, is, k))) out.push('how the user sends an entry is missing'); }
        if (w.marker || (FIXED.has(w.identifier) && !C.has(w.identifier))) continue;
        const c = C.get(w.identifier), was = c ? versionsOf(came, c).list : loose.get(w.identifier)?.c || [];
        for (const v of versionsOf(now, w).list) {
            if (was.some(x => sameText(x.body.content, v.body.content)) || !String(v.body.content ?? '').trim()) continue;
            const id = ids.get(w.identifier), t = String(v.body.content).replace(/\r\n?/g, '\n');
            if (choices[`p:${w.identifier}`] === 'theirs' && !id) continue; // (as asked for)
            // (only its settings can be others: their values are carried into the new text)
            if (!texts.get(id)?.has(t) && !(c && onlyValues(v.body.content, was.map(x => x.body.content)))) out.push('a text of the user is missing');
        }
        if (!c && orderIn(now)?.some(e => e.identifier === w.identifier) && !FIXED.has(w.identifier) && !listed.has(ids.get(w.identifier))) out.push('a prompt of the user is not in the list');
    }
    return [...new Set(out)];
}
const onlyValues = (text, olds) => { const bare = t => String(t ?? '').replace(/\{\{\s*setvar\s*(?:::[^:}]*::[\s\S]*?\}\}|::[^}]*\}\}[\s\S]*?\{\{\s*\/\s*setvar\s*\}\})/gi, '{{set}}').replace(/\{\{\/\/\s*@setting[\s\S]*?\}\}\s*/g, ''); return olds.some(o => sameText(bare(o), bare(text))); };
