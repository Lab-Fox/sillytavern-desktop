// shared/promptrivals.js — prompts that don't go together (Batch 56). Pure rules; the page side is in page/promptrivals.js.
// Kept in the preset beside its regexes, so it goes along when it is shared:
//   extensions.st_desktop_apart = { groups: [{ ids, auto? }], auto: [name], fine: [[id, id]] }
// groups: of each only one should be on. auto: the other one goes off without a question. fine: pairs that may be on together after all.
// Makers write the same into the text of a prompt, for NemoPresetExt: {{// @mutual-exclusive-group length }} or
// {{// @exclusive-with id, other id }}. Those are read too; their text is never changed.
import { APART } from './presetsettings.js';
export { APART };

const strings = l => (Array.isArray(l) ? [...new Set(l.filter(x => typeof x === 'string' && x))] : []);
const pairKey = (a, b) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);
export function apartIn(ext) {
    const e = ext?.[APART], ok = e && typeof e === 'object';
    return {
        groups: (ok && Array.isArray(e.groups) ? e.groups : []).map(g => ({ ids: strings(g?.ids), ...(g?.auto === true ? { auto: true } : {}) })).filter(g => g.ids.length > 1),
        auto: ok ? strings(e.auto) : [], fine: (ok && Array.isArray(e.fine) ? e.fine : []).filter(p => strings(p).length === 2),
    };
}
function withApart(ext, a) {
    const { [APART]: _, ...rest } = ext || {}, out = {};
    if (a.groups.length) out.groups = a.groups;
    if (a.auto.length) out.auto = a.auto;
    if (a.fine.length) out.fine = a.fine;
    return Object.keys(out).length ? { ...rest, [APART]: out } : rest;
}

// ---- what the maker wrote into the text ----
const plain = s => String(s ?? '').replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
const read = new Map(); // (text → rules: the same texts come at every drawing)
function rulesIn(text) {
    if (typeof text !== 'string' || !text.includes('@') || !text.includes('{{//')) return null;
    if (read.has(text)) return read.get(text);
    let r = null;
    for (const m of text.matchAll(/\{\{\/\/([\s\S]*?)\}\}/g)) for (const raw of m[1].split(/\r?\n/)) {
        const line = raw.trim().match(/^@(mutual-exclusive-group|exclusive-with-category|exclusive-with-message|exclusive-with|conflicts-with|conflicts-message)\s+(.+)$/i);
        if (!line) continue;
        r ??= { group: '', not: [], message: '' };
        const word = line[1].toLowerCase(), rest = line[2].trim();
        if (word === 'mutual-exclusive-group' || word === 'exclusive-with-category') r.group = rest; else if (word.endsWith('message')) r.message ||= rest; else r.not.push(...rest.split(',').map(x => x.trim()).filter(Boolean));
    }
    if (read.size > 2000) read.clear();
    read.set(text, r);
    return r;
}

// → [{ key, ids, name, by: 'you' | 'text', auto, message }], each with two or more prompts of this preset
export function rivalGroups(ext, prompts) {
    const mine = apartIn(ext), list = (prompts || []).filter(p => p?.identifier), there = new Set(list.map(p => p.identifier)), out = [];
    mine.groups.forEach((g, i) => { const ids = g.ids.filter(id => there.has(id)); if (ids.length > 1) out.push({ key: `you:${i}`, ids, name: '', by: 'you', auto: !!g.auto, message: '' }); });
    const named = new Map(), pairs = [];
    let byName = null;
    for (const p of list) {
        const r = p.marker ? null : rulesIn(p.content);
        if (!r) continue;
        if (r.group) { const g = named.get(r.group) || named.set(r.group, { ids: [], message: '' }).get(r.group); g.ids.push(p.identifier); g.message ||= r.message; }
        for (const ref of r.not) {
            byName ??= new Map(list.map(x => [plain(x.name), x.identifier]));
            const id = there.has(ref) ? ref : byName.get(plain(ref));
            if (id && id !== p.identifier) pairs.push({ ids: [p.identifier, id], message: r.message });
        }
    }
    for (const [name, g] of named) if (g.ids.length > 1) out.push({ key: `text:${name}`, ids: g.ids, name, by: 'text', auto: mine.auto.includes(name), message: g.message });
    const seen = new Set();
    for (const g of pairs) { const k = pairKey(...g.ids); if (!seen.has(k)) { seen.add(k); out.push({ key: `pair:${k}`, ids: g.ids, name: '', by: 'text', auto: false, message: g.message }); } }
    return out;
}
const fineSet = ext => new Set(apartIn(ext).fine.map(p => pairKey(...p)));

// id → the ones it doesn't go with
export function rivalsOf(id, groups, ext) {
    const fine = fineSet(ext), out = new Set();
    for (const g of groups) if (g.ids.includes(id)) for (const x of g.ids) if (x !== id && !fine.has(pairKey(id, x))) out.add(x);
    return [...out];
}
// These are to be switched on. → null, or { off: those that are on and don't go with them; extra: those of them that would have to
// stay off, so that one of each group is left (chosen: all that were meant, also those that are on already: these stay); auto; group: the one it is about, when it is one; message }
export function clash(ids, order, groups, ext, chosen = ids) {
    const fine = fineSet(ext), on = new Set((order || []).filter(o => o?.enabled).map(o => o.identifier)), asked = new Set([...ids, ...chosen]), off = new Set(), extra = new Set(), about = new Set();
    const place = new Map((order || []).map((o, i) => [o.identifier, i])), kept = chosen.filter(id => on.has(id) && !ids.includes(id));
    for (const id of [...ids].sort((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0))) {
        const mine = groups.filter(g => g.ids.includes(id)); let stays = true;
        for (const g of mine) for (const x of g.ids) {
            if (x === id || fine.has(pairKey(id, x))) continue;
            if (on.has(x) && !asked.has(x)) { off.add(x); about.add(g); }
            if (kept.includes(x)) { stays = false; about.add(g); }
        }
        if (stays) kept.push(id); else extra.add(id);
    }
    if (!off.size && !extra.size) return null;
    const list = [...about];
    return { off: [...off], extra: [...extra], auto: list.every(g => g.auto), group: list.length === 1 ? list[0] : null, message: list.find(g => g.message)?.message || '' };
}
// id → those that are on with it although they don't go together
export function together(order, groups, ext) {
    const fine = fineSet(ext), on = new Set((order || []).filter(o => o?.enabled).map(o => o.identifier)), out = new Map();
    for (const g of groups) {
        const l = g.ids.filter(id => on.has(id));
        for (const a of l) for (const b of l) if (a !== b && !fine.has(pairKey(a, b))) (out.get(a) || out.set(a, new Set()).get(a)).add(b);
    }
    return new Map([...out].map(([k, v]) => [k, [...v]]));
}

// ---- what the user says ----
const covers = (a, b) => b.ids.every(id => a.ids.includes(id));
const tidy = groups => groups.filter((g, i) => g.ids.length > 1 && !groups.some((h, j) => j !== i && covers(h, g) && (h.ids.length > g.ids.length || j < i)));
// Of these only one should be on
export function setApart(ext, ids) {
    const a = apartIn(ext), g = { ids: strings(ids) };
    if (g.ids.length < 2) return ext;
    // (they get a group of their own only where the pairs aren't known yet)
    const old = a.groups.filter(h => covers(g, h)); if (old.length && old.every(h => h.auto)) g.auto = true;
    return withApart(ext, { ...a, groups: tidy([...a.groups.filter(h => !covers(g, h)), g]), fine: a.fine.filter(p => !(g.ids.includes(p[0]) && g.ids.includes(p[1]))) });
}
// These two may be on together. (A group of the user's falls into the two that are left without one of them; what the text says is kept
// there, and the pair is noted as fine.)
export function setTogether(ext, x, y, groups = []) {
    const a = apartIn(ext), split = a.groups.flatMap(g => (g.ids.includes(x) && g.ids.includes(y) ? [{ ...g, ids: g.ids.filter(i => i !== x) }, { ...g, ids: g.ids.filter(i => i !== y) }] : [g]));
    const written = groups.some(g => g.by === 'text' && g.ids.includes(x) && g.ids.includes(y)), known = a.fine.some(p => pairKey(...p) === pairKey(x, y));
    return withApart(ext, { ...a, groups: tidy(split), fine: written && !known ? [...a.fine, [x, y]] : a.fine });
}
// A hint was answered with "they go together"
export function setFine(ext, x, y) {
    const a = apartIn(ext);
    return x === y || a.fine.some(p => pairKey(...p) === pairKey(x, y)) ? ext : withApart(ext, { ...a, fine: [...a.fine, [x, y]] });
}
export function setAuto(ext, group, yes) {
    const a = apartIn(ext);
    if (group.by === 'text') return group.name ? withApart(ext, { ...a, auto: yes ? [...new Set([...a.auto, group.name])] : a.auto.filter(n => n !== group.name) }) : ext;
    return withApart(ext, { ...a, groups: a.groups.map(g => { if (!covers(g, group)) return g; const { auto: _, ...rest } = g; return yes ? { ...rest, auto: true } : rest; }) });
}

// ---- found by itself, only for a hint ----
const COPY = /\s*(?:\((?:copy|\d+)\)|[-–_]?\s*copy|v?\d+(?:\.\d+)*)\s*$/i;
const root = name => { let s = plain(name), was; do { was = s; s = s.replace(COPY, '').trim(); } while (s && s !== was); return s; };
const wordsIn = text => new Set(String(text ?? '').slice(0, 6000).replace(/\{\{[^{}]*\}\}/g, ' ').toLowerCase().match(/[\p{L}\p{N}']+/gu) || []);
const setsIn = text => { const out = new Map(); for (const m of String(text ?? '').matchAll(/\{\{\s*set(?:global)?var\s*::\s*([^:{}]+?)\s*::([^{}]*)\}\}/gi)) if (m[2].trim()) out.set(m[1].toLowerCase(), m[2].trim()); return out; };
// Why two prompts look like two of the same kind: 'name', 'variable', 'text', or ''
export function alike(a, b) {
    if (!a || !b || a.marker || b.marker || a.identifier === b.identifier || (a.role || 'system') !== (b.role || 'system')) return '';
    const na = root(a.name), nb = root(b.name);
    if (na.length > 2 && na === nb && plain(a.name) !== plain(b.name)) return 'name';
    const sa = setsIn(a.content), sb = setsIn(b.content);
    // (one that sets many is where all of them start)
    if (sa.size && sb.size && sa.size < 4 && sb.size < 4) for (const [k, v] of sa) if (sb.has(k) && sb.get(k) !== v) return 'variable';
    const wa = wordsIn(a.content), wb = wordsIn(b.content);
    if (Math.min(wa.size, wb.size) < 5 || Math.min(wa.size, wb.size) / Math.max(wa.size, wb.size) < 0.6) return '';
    let n = 0; for (const w of wa) if (wb.has(w)) n++;
    return n / (wa.size + wb.size - n) >= 0.65 ? 'text' : '';
}
// The first that is on and looks like the one that was just switched on, when nothing is known about the two
export function hintFor(id, prompts, order, groups, ext) {
    const by = new Map((prompts || []).map(p => [p?.identifier, p])), me = by.get(id), fine = fineSet(ext), rivals = new Set(rivalsOf(id, groups, ext));
    if (!me || me.marker) return null;
    for (const o of order || []) {
        if (!o?.enabled || o.identifier === id || rivals.has(o.identifier) || fine.has(pairKey(id, o.identifier))) continue;
        const why = alike(me, by.get(o.identifier));
        if (why) return { id: o.identifier, why };
    }
    return null;
}
