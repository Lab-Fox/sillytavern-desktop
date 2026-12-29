// Regexes that are only for one version of a prompt, and several prompts put into one with versions (page/promptversions.js,
// page/promptregex.js, page/promptmgr.js, shared/presetupdate.js).
// A version has "regexes": ids of SillyTavern's own list that are only for it (one can be in several versions), and while it
// waits "off": those of them the user had switched off. A regex that is in no version is for all of them.
// A switch is written as SillyTavern's own on and off, so the preset is right without this app too.
// Without a page, so the unit tests can ask it. Put into SillyTavern's page by pagekit.js as window.__stDesktopVersionRegex.
import { Tx } from './say.js';
import { asMeant, kindOf, linksIn, marksOf, sameRegex, withLinks } from './promptregex.js';
import { FIRST, KEY, asPrompt, bodyOf, removeVersion, versionsIn, withBody, withVersion } from './promptversions.js';

const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const copy = x => JSON.parse(JSON.stringify(x));
const ids = x => (Array.isArray(x) ? [...new Set(x.filter(i => typeof i === 'string' && i))] : []);
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const listIn = ext => (Array.isArray(ext?.regex_scripts) ? ext.regex_scripts : []);
// (some presets have numbers for ids: a version names them as text)
const named = list => (list.some(s => typeof s?.id === 'number') ? list.map(s => (typeof s?.id === 'number' ? { ...s, id: String(s.id) } : s)) : list);
const withList = (ext, list) => (list === ext?.regex_scripts || !Array.isArray(ext?.regex_scripts) ? ext : { ...ext, regex_scripts: list });
const set = (s, off) => (!!s.disabled === off ? s : { ...s, disabled: off });

export const regexesOf = v => ids(v?.regexes);
const offOf = v => ids(v?.off);
// (always in this order: another one would look like a change that isn't saved)
function lists(v, regexes, off) {
    const { body, ...rest } = without(v, ['regexes', 'off']);
    off = off.filter(id => regexes.includes(id));
    return { ...rest, ...(regexes.length ? { regexes } : {}), ...(off.length ? { off } : {}), ...(body ? { body } : {}) };
}
const any = record => !!record?.list.some(v => v.regexes || v.off);

// ---- Which of them run ----
const PLACES = { screen: ['screen'], ai: ['ai'], both: ['screen', 'ai'], chat: ['screen', 'ai', 'chat'] };
const known = new Map();
// The formats a regex looks for (<thoughts>, [mood:); words of the text are none.
function formatsOf(s) {
    const find = String(s?.findRegex ?? '');
    if (!known.has(find)) { if (known.size > 2000) known.clear(); known.set(find, marksOf(find).filter(m => /[<>[\]{}【】「」『』|=#*~]/.test(m))); }
    return known.get(find);
}
// Does a do all that b does for its formats: each of them, on the same side, on the replies when b does, as far back?
// own: a belongs to the version that is shown, so how far back it goes is what that version wants
function covers(a, b, own = false) {
    const f = formatsOf(a), places = x => (Array.isArray(x.placement) ? x.placement : []), least = x => Math.max(0, Number(x.minDepth ?? 0) || 0), most = x => (x.maxDepth === null || x.maxDepth === undefined || x.maxDepth === '' || Number(x.maxDepth) < 0 ? Infinity : Number(x.maxDepth));
    return formatsOf(b).length > 0 && formatsOf(b).every(m => f.includes(m)) && PLACES[kindOf(b)].every(p => PLACES[kindOf(a)].includes(p)) && (places(b).includes(2) ? places(a).includes(2) : places(b).every(p => places(a).includes(p))) && (own || (least(a) <= least(b) && most(a) >= most(b)));
}

// Those of the versions that wait go off, except where nothing else handles their format: old messages need it.
// was: the list as it was, when that is another one (which of two that wait is on)
function settle(list, record, was = list) {
    const mine = new Set(regexesOf(record.list.find(v => v.id === record.on))), of = new Map(), here = new Map(was.map(s => [s?.id, !s?.disabled])), kept = [];
    for (const v of record.list) if (v.id !== record.on) for (const id of regexesOf(v)) if (!mine.has(id)) of.set(id, [...(of.get(id) || []), v.id]);
    if (!of.size) return list;
    const others = list.filter(s => s && !of.has(s.id)), needed = s => formatsOf(s).length > 0 && !others.some(o => (mine.has(o.id) ? covers(o, s, true) : !o.disabled && covers(o, s))) && !kept.some(o => covers(o, s) && !of.get(o.id).some(v => of.get(s.id).includes(v)));
    for (const first of [true, false]) for (const s of list) if (s && of.has(s.id) && !s.disabled && !!here.get(s.id) === first && needed(s)) kept.push(s);
    return list.map(s => (s && of.has(s.id) && !s.disabled && !kept.includes(s) ? set(s, true) : s));
}
// Another version is shown: { list, record } with its regexes on.
function switched(list, before, after) {
    const was = before.list.find(v => v.id === before.on), to = after.list.find(v => v.id === after.on), mine = regexesOf(was), T = regexesOf(to), off = offOf(to), disabled = new Set(list.filter(s => s?.disabled).map(s => s.id));
    const next = settle(list.map(s => (s && T.includes(s.id) && !mine.includes(s.id) ? set(s, off.includes(s.id)) : s)), after);
    return { list: next.some((s, i) => s !== list[i]) ? next : list, record: { ...after, list: after.list.map(v => (v.id === after.on ? lists(v, regexesOf(v), []) : v.id === before.on ? lists(v, regexesOf(v), regexesOf(v).filter(id => disabled.has(id))) : v)) } };
}
// New extensions with these versions of a prompt (as of shared/promptversions.js), and the regexes that go with the one shown.
export function follow(ext, id, before, after) {
    if (!before || !after || before.on === after.on || !(any(before) || any(after))) return withVersion(ext, id, after);
    const r = switched(listIn(ext), before, after);
    return withVersion(withList(ext, r.list), id, r.record);
}

// ---- For one version, for all of them ----
// rid: the regex itself or its id. Two can have one id (some presets): the one that is meant gets its own.
function theOne(ext, rid, newId) {
    let list = listIn(ext), i = list.findIndex(x => x === rid);
    if (i < 0) i = list.findIndex(x => x && String(x.id) === String(typeof rid === 'object' ? rid?.id : rid));
    if (i < 0) return { list, s: null };
    list = named(list);
    if (list.some((x, k) => k !== i && x?.id === list[i].id)) list = list.map((x, k) => (k === i ? { ...x, id: newId() } : x));
    return { list, s: list[i] };
}
// The version shown gets its own copy, the others keep the old one. { extensions, id: of the copy }, or null: it has that already.
export function only(ext, id, record, which, { newId, prompts }) {
    const { list, s } = theOne(ext, which, newId), rid = s?.id, has = v => regexesOf(v).includes(rid), shown = record.list.find(v => v.id === record.on), shared = !record.list.some(has), keep = record.list.filter(v => v !== shown && (shared || has(v)));
    if (!s || !keep.length) return null;
    const live = shared || has(shown), off = live ? !!s.disabled : keep.every(v => offOf(v).includes(rid)), own = { ...copy(s), id: newId(), disabled: off };
    const next = { ...record, list: record.list.map(v => (v === shown ? lists(v, [...regexesOf(v).filter(x => x !== rid), own.id], []) : keep.includes(v) ? lists(v, ids([...regexesOf(v), rid]), live && off ? ids([...offOf(v), rid]) : offOf(v)) : v)) };
    const all = list.flatMap(x => (x === s ? [set(s, true), own] : [x])), links = linksIn(ext, list, prompts);
    return { extensions: withVersion(withLinks({ ...ext, regex_scripts: all }, { ...links, [rid]: [id], [own.id]: [id] }), id, next), id: own.id };
}
// For all versions: a twin goes, another one for the same format is off in its version. Nothing runs twice, nothing is lost.
export function everyone(ext, id, record, which, { newId, prompts }) {
    const { list, s: it } = theOne(ext, which, newId), rid = it?.id, meant = new Map(asMeant(list, ext).map(x => [x?.id, x])), s = meant.get(rid);
    if (!it) return ext;
    const held = new Set(record.list.flatMap(regexesOf)), gone = new Set(), off = new Set();
    held.delete(rid);
    for (const t of list) if (t && held.has(t.id)) { if (sameRegex(t, s) && (!s.disabled || meant.get(t.id).disabled)) gone.add(t.id); else if (!s.disabled && covers(s, t)) off.add(t.id); }
    const next = { ...record, list: record.list.map(v => { const r = regexesOf(v).filter(x => x !== rid && !gone.has(x)); return lists(v, r, v.id === record.on ? [] : [...offOf(v), ...r.filter(x => off.has(x) && !offOf(v).includes(x))]); }) };
    const all = list.filter(t => !gone.has(t?.id)).map(t => (t?.id === rid ? set(t, !!s.disabled) : off.has(t?.id) ? set(t, true) : t)), links = linksIn(ext, list, prompts);
    return withVersion(withLinks({ ...ext, regex_scripts: all }, Object.fromEntries(Object.entries({ ...links, [rid]: [id] }).filter(([k]) => !gone.has(k)))), id, next);
}
// These are no longer only for a version (deleted, let go, attached to something else). but: the prompt where they stay.
export function release(ext, prompts, rids, but = '') {
    let out = ext;
    for (const [id, r] of Object.entries(versionsIn(ext, prompts))) if (id !== but && r.list.some(v => regexesOf(v).some(x => rids.includes(x)))) out = withVersion(out, id, { ...r, list: r.list.map(v => (v.regexes ? lists(v, regexesOf(v).filter(x => !rids.includes(x)), offOf(v)) : v)) });
    return out;
}

// Another one just like it, right behind it: attached to the same prompts, for the same versions. { extensions, id }
export function double(ext, prompts, which, { newId }) {
    const { list, s } = theOne(ext, which, newId);
    if (!s) return null;
    const twin = { ...copy(s), id: newId(), scriptName: `${String(s.scriptName ?? '').trim() || 'No name'} (copy)` }, links = linksIn(ext, list, prompts), all = list.flatMap(x => (x === s ? [x, twin] : [x]));
    let out = { ...ext, regex_scripts: all };
    if (links[s.id]) out = withLinks(out, { ...links, [twin.id]: links[s.id] });
    for (const [id, r] of Object.entries(versionsIn(ext, prompts))) if (r.list.some(v => regexesOf(v).includes(s.id))) out = withVersion(out, id, { ...r, list: r.list.map(v => (regexesOf(v).includes(s.id) ? lists(v, [...regexesOf(v), twin.id], offOf(v).includes(s.id) ? [...offOf(v), twin.id] : offOf(v)) : v)) });
    return { extensions: out, id: twin.id };
}

// ---- Deleting one, taking one out ----
const heldBy = (record, vid) => { const others = new Set(record.list.filter(v => v.id !== vid).flatMap(regexesOf)); return regexesOf(record.list.find(v => v.id === vid)).filter(x => !others.has(x)); };
// before, after: its versions with and without this one (after: null when one is left). Its regexes go too, but not one that
// is still needed for old messages. { extensions, gone: how many }
export function dropped(ext, id, before, after, vid, { prompts }) {
    let list = listIn(ext), record = before;
    const left = after?.on ?? (before.on === vid ? before.list.find(v => v.id !== vid).id : before.on);
    if (left !== before.on) ({ list, record } = switched(list, before, { ...before, on: left }));
    const solo = heldBy(before, vid), gone = new Set(list.filter(s => solo.includes(s?.id) && s.disabled).map(s => s.id));
    const next = after && { ...after, list: after.list.map(v => { const r = record.list.find(x => x.id === v.id); return lists(v, regexesOf(r), offOf(r)); }) };
    const links = linksIn(ext, listIn(ext), prompts), all = list.filter(s => !gone.has(s?.id));
    ext = gone.size ? withLinks({ ...ext, regex_scripts: all }, Object.fromEntries(Object.entries(links).filter(([k]) => !gone.has(k)))) : withList(ext, list);
    return { extensions: withVersion(ext, id, next), gone: gone.size };
}
// A version becomes a prompt of its own, below this one and off. { prompts, order, extensions, id, name }
export function apart({ prompts, order, extensions }, id, vid, { newId }) {
    const at = prompts.findIndex(p => p?.identifier === id), row = prompts[at], record = versionsIn(extensions, prompts)[id], v = record?.list.find(x => x.id === vid);
    if (!v) return null;
    const free = x => typeof x === 'string' && !!x && !prompts.some(p => p?.identifier === x), mineToo = x => (x.from?.id ?? id) === id, r = removeVersion(row, record, vid);
    const before = typeof v.from?.name === 'string' && v.from.name.trim() ? v.from.name : '', to = free(v.from?.id) ? v.from.id : newId(), own = asPrompt(row, record, vid, to);
    // (its old name; when a sister of it has that id already, the one with the name of the version)
    if (before && !mineToo(v)) own.name = to === v.from.id || !v.from.version ? before : v.name;
    const list = listIn(extensions), links = linksIn(extensions, list, prompts), solo = heldBy(record, vid), mine = regexesOf(v), held = new Set(record.list.flatMap(regexesOf)), meant = new Map(asMeant(list, extensions).map(s => [s?.id, s]));
    // (its regexes go with it: those another version has too are copied, those for all belong to both)
    const extra = new Map(), to_ = { ...links };
    for (const s of list) {
        if (!links[s?.id]?.includes(id)) continue;
        if (mine.includes(s.id)) { if (solo.includes(s.id)) to_[s.id] = [to]; else { const twin = { ...copy(meant.get(s.id)), id: newId() }; extra.set(s, twin); to_[twin.id] = [to]; } } else if (!held.has(s.id)) to_[s.id] = [...links[s.id], to];
    }
    const kept = { ...record, list: record.list.map(x => (x.id === vid ? lists(x, [], []) : x)) }, left = r.record?.on ?? record.list.find(x => x.id !== vid && (record.on !== vid || x.body))?.id;
    const go = left !== undefined && left !== record.on ? switched(list, kept, { ...kept, on: left }) : { list, record: kept };
    const next = r.record && { ...r.record, list: r.record.list.map(x => { const y = go.record.list.find(z => z.id === x.id); return lists(x, regexesOf(y), offOf(y)); }) };
    const all = go.list.flatMap((s, i) => [solo.includes(s?.id) ? set(s, !!meant.get(s.id).disabled) : s, ...(extra.has(list[i]) ? [extra.get(list[i])] : [])]), changed = all.length !== list.length || all.some((s, i) => s !== list[i]);
    const i = order.findIndex(o => o.identifier === id), out = prompts.slice(), shown = record.list.find(x => x.id === left);
    out[at] = r.prompt; out.push(own);
    const done = { prompts: out, order: i < 0 ? order : [...order.slice(0, i + 1), { identifier: to, enabled: false }, ...order.slice(i + 1)], extensions: withVersion(Object.keys(to_).length || changed ? withLinks(changed ? { ...extensions, regex_scripts: all } : extensions, to_) : extensions, id, next), id: to, name: own.name };
    // It was the prompt of this row: it is that one again, and what is left is the prompt it was
    return before && v.from.id === id && !record.list.some(x => x !== v && mineToo(x)) && free(shown?.from?.id) ? renamed(done, new Map([[id, shown.from.id], [to, id]]), id, before) : done;
}
function renamed({ prompts, order, extensions }, to, id, name) {
    const x = i => to.get(i) ?? i, links = linksIn(extensions, listIn(extensions), prompts), all = extensions?.[KEY];
    let ext = Object.keys(links).length ? withLinks(extensions, Object.fromEntries(Object.entries(links).map(([k, l]) => [k, l.map(x)]))) : extensions;
    if (isObject(all)) ext = { ...ext, [KEY]: Object.fromEntries(Object.entries(all).map(([k, v]) => [x(k), v])) };
    return { prompts: prompts.map(p => (to.has(p?.identifier) ? { ...p, identifier: x(p.identifier), ...(x(p.identifier) === id ? { name } : {}) } : p)), order: order.map(o => (to.has(o.identifier) ? { ...o, identifier: x(o.identifier) } : o)), extensions: ext, id, name };
}

// ---- Several prompts into one ----
const label = p => String(p?.name ?? '').trim() || Tx('No name');
const SEP = '[\\s:;–—|/•.,·~_-]', HEAD = new RegExp(`(?:${SEP}|[(\\[{【「])+$`, 'u'), TAIL = new RegExp(`^(?:${SEP}|[)\\]}】」])+`, 'u');
const bare = t => { t = t.replace(TAIL, '').replace(new RegExp(`${SEP}+$`, 'u'), ''); const m = t.match(/^[(\[{【「](.*)[)\]}】」]$/su) || t.match(/^[(\[{【「]([^)\]}】」]*)$/su) || t.match(/^([^(\[{【「]*)[)\]}】」]$/su); return (m ? m[1] : t).trim(); };
const lettersIn = t => (t.match(/\p{L}/gu) || []).length, enough = t => lettersIn(t) >= (/[^\x00-\u024f]/.test(t.replace(/[^\p{L}]/gu, '')) ? 2 : 3);
// "Style: Short" and "Style: Long": { common: 'Style', names: ['Short', 'Long'] }; nothing in common: whole names.
export function shortNames(all) {
    const full = all.map(n => String(n ?? '').trim() || Tx('No name')), chars = full.map(n => [...n]), word = c => c !== undefined && /[\p{L}\p{N}]/u.test(c), least = Math.min(...chars.map(c => c.length));
    const run = (from, step) => { let n = 0; while (n < least && chars.every(c => c[from(c, n)] === chars[0][from(chars[0], n)])) n++; while (n && chars.some(c => word(c[from(c, n - 1)]) && word(c[from(c, n)]))) n -= step; return n; };
    const head = run((c, i) => i, 1), start = chars[0].slice(0, head).join('').replace(HEAD, '').trim();
    let common = '', names = full;
    if (enough(start) && start !== 'No name') { common = start; names = chars.map(c => c.slice(head).join('')); } else {
        const tail = run((c, i) => c.length - 1 - i, 1), end = tail ? chars[0].slice(-tail).join('').replace(TAIL, '').trim() : '';
        if (enough(end) && end !== 'No name') { common = end; names = chars.map(c => c.slice(0, c.length - tail).join('')); }
    }
    names = names.map((n, i) => (common && lettersIn(bare(n)) ? bare(n) : full[i]));
    const seen = new Set();
    return { common, names: names.map(n => { let out = n; for (let i = 2; seen.has(out); i++) out = `${n} ${i}`; seen.add(out); return out; }) };
}
// In words for the user; nothing when it can be done. fixed(prompt): SillyTavern needs it; setting(id): the name of a setting that switches it
export function whyNotJoined(list, { fixed = () => false, setting = () => '', nameOf = label } = {}) {
    if (list.length < 2) return Tx('Choose two or more prompts.');
    const filled = list.find(p => p.marker), by = list.map(p => setting(p.identifier)).find(Boolean);
    if (filled) return Tx("SillyTavern fills in “{name}”, so it can't have versions.", { name: nameOf(filled) });
    if (list.filter(fixed).length > 1) return Tx('SillyTavern needs {list} as prompts of their own.', { list: list.filter(fixed).slice(0, 2).map(p => `“${nameOf(p)}”`).join(', ') });
    return by ? Tx('The setting “{by}” of this preset switches between them.', { by }) : '';
}
// Which regexes are only for some of these versions. of(prompt id): its versions here; whole: how many versions there are
function sharedOut(list, links, among, of, whole) {
    const out = new Map(); // version id -> [regex id, off]
    for (const s of list) {
        const to = links[s?.id];
        if (!to?.length || !to.every(id => among.has(id))) continue;
        const to_ = to.flatMap(id => { const l = of(id), mine = l.filter(x => regexesOf(x.v).includes(s.id)); return (mine.length ? mine : l).map(x => ({ ...x, off: x.shown || !mine.length ? !!s.disabled : offOf(x.v).includes(s.id) })); });
        if (to_.length < whole) for (const x of to_) out.set(x.id, [...(out.get(x.id) || []), [s.id, x.off]]);
    }
    return out;
}
const giveOut = (record, out) => ({ ...record, list: record.list.map(v => { const l = out.get(v.id) || []; return lists(v, l.map(x => x[0]), v.id === record.on ? [] : l.filter(x => x[1]).map(x => x[0])); }) });
const relink = (links, from, to) => Object.fromEntries(Object.entries(links).map(([k, l]) => [k, [...new Set(l.map(id => (from.has(id) ? to : id)))]]));

// The first one that is on is shown, and its row stays; one SillyTavern needs is always the row. Their attached regexes are only
// for their version then. { prompts, order, extensions, id: the row, gone: ids, sent: how many were on, shown: name, named: it got a new name }
export function joined({ prompts, order, extensions }, chosen, { newId, fixed = () => false, nameOf = label }) {
    const recs = versionsIn(extensions, prompts), seen = new Set(), all = order.filter(o => chosen.includes(o.identifier) && !seen.has(o.identifier) && seen.add(o.identifier)).map(o => ({ on: o.enabled !== false, p: prompts.find(p => p?.identifier === o.identifier) })).filter(x => x.p && !x.p.marker);
    if (all.length < 2) return null;
    const shown = all.find(x => x.on) || all[0], row = all.find(x => fixed(x.p)) || shown, { common, names } = shortNames(all.map(x => nameOf(x.p))), id = row.p.identifier, short = !fixed(row.p) && !!common, taken = new Set(), list = [];
    const name = n => { let out = n; for (let i = 2; taken.has(out); i++) out = `${n} ${i}`; taken.add(out); return out; };
    for (const [i, x] of all.entries()) {
        const rec = recs[x.p.identifier], mine = x === row, called = short ? names[i] : nameOf(x.p);
        x.versions = (rec ? rec.list : [{ id: FIRST, name: called }]).map(v => {
            const is = !rec || v.id === rec.on, vid = mine ? v.id : newId(), more = without(v, ['name', 'body']);
            // (what it was before, also when that is two steps back; as: what the row is called now)
            more.from = { ...(isObject(v.from) ? v.from : { id: x.p.identifier, name: String(x.p.name ?? ''), ...(rec ? { version: v.id } : {}) }), ...(short ? { as: common } : {}) };
            list.push({ ...more, id: vid, name: name(rec && !mine && !(short && v.from?.as === common) ? `${called} (${v.name})` : v.name), body: is ? bodyOf(x.p) : copy(v.body) });
            return { v, id: vid, shown: is };
        });
    }
    const on = shown.versions.find(v => v.shown).id, among = new Map(all.map(x => [x.p.identifier, x])), was = listIn(extensions), from = Object.keys(linksIn(extensions, was, prompts)).length ? named(was) : was, links = linksIn(extensions, from, prompts), top = list.find(v => v.id === on);
    const record = giveOut({ on, list: list.map(v => (v.id === on ? without(v, ['body']) : v)) }, sharedOut(from, links, among, x => among.get(x).versions, list.length));
    const gone = all.filter(x => x !== row).map(x => x.p.identifier), used = new Set(all.filter(x => x !== row).map(x => x.p)), scripts = settle(from, record);
    let ext = extensions;
    for (const g of gone) if (Object.hasOwn(ext?.[KEY] || {}, g)) ext = withVersion(ext, g, null);
    ext = withList(ext, scripts.some((s, i) => s !== from[i]) ? scripts : from);
    if (Object.keys(links).length) ext = withLinks(ext, relink(links, new Set(gone), id));
    return {
        prompts: prompts.filter(p => !used.has(p)).map(p => (p === row.p ? { ...withBody(p, top.body), ...(short ? { name: common } : {}) } : p)),
        order: order.filter(o => !gone.includes(o.identifier)).map(o => (o.identifier === id && all.some(x => x.on) && o.enabled === false ? { ...o, enabled: true } : o)),
        extensions: withVersion(ext, id, record), id, gone, sent: all.filter(x => x.on).length, shown: top.name, named: short,
    };
}
// Another state of the preset (how it came, or its maker's new one) as if its prompts were put together like those of now.
// to(id): the prompt there for one of now, or nothing
export function joinedLike(body, now, to = id => id) {
    const mine = Array.isArray(now?.prompts) ? now.prompts : [], recs = versionsIn(now?.extensions, mine), there = new Set(mine.map(p => p?.identifier));
    let out = body;
    for (const [id, rec] of Object.entries(recs)) {
        const list = Array.isArray(out?.prompts) ? out.prompts : [], find = x => (x && list.find(p => p?.identifier === x)) || null, row = find(to(id));
        if (!row || row.marker) continue;
        const parts = rec.list.filter(v => typeof v.from?.id === 'string' && !there.has(v.from.id)).map(v => ({ v, p: find(to(v.from.id)) })).filter(x => x.p && !x.p.marker && x.p !== row);
        if (!parts.length) continue;
        const old = versionsIn(out.extensions, list), own = old[row.identifier] || { on: FIRST, list: [{ id: FIRST, name: rec.list.find(v => v.id === FIRST)?.name || 'Original' }] }, asHere = (v, p) => (isObject(v.from) ? { from: { ...v.from, id: p.identifier } } : {}), more = [], among = new Map([[row.identifier, own.list.map(v => ({ v, id: v.id, shown: v.id === own.on }))]]);
        for (const { v, p } of parts) {
            const r = old[p.identifier], x = r && (r.list.find(y => y.id === v.from.version) || r.list.find(y => y.id === r.on)), is = !r || x.id === r.on;
            if (own.list.some(y => y.id === v.id)) continue;
            more.push({ ...v, ...asHere(v, p), body: is ? bodyOf(p) : copy(x.body) });
            among.set(p.identifier, [...(among.get(p.identifier) || []), { v: x || {}, id: v.id, shown: is }]);
        }
        const gone = new Set(parts.map(x => x.p.identifier)), from = named(listIn(out.extensions)), links = linksIn(out.extensions, from, list), place = v => { const i = rec.list.findIndex(y => y.id === v.id); return i < 0 ? Infinity : i; }, record = giveOut({ ...own, list: [...own.list.map(v => { const mine = rec.list.find(y => y.id === v.id); return mine?.from?.id === id ? { ...v, ...asHere(mine, row) } : v; }), ...more].map((v, i) => [place(v), i, v]).sort((x, y) => (x[0] === y[0] ? x[1] - y[1] : x[0] - y[0])).map(x => x[2]) }, sharedOut(from, links, among, x => among.get(x), own.list.length + more.length));
        let ext = withList(isObject(out.extensions) ? out.extensions : {}, from);
        for (const g of gone) if (Object.hasOwn(ext[KEY] || {}, g)) ext = withVersion(ext, g, null);
        if (Object.keys(links).length) ext = withLinks(ext, relink(links, gone, row.identifier));
        out = { ...out, prompts: list.filter(p => !gone.has(p?.identifier)), extensions: withVersion(ext, row.identifier, record) };
        if (Array.isArray(out.prompt_order)) out.prompt_order = out.prompt_order.map(o => (Array.isArray(o?.order) ? { ...o, order: o.order.filter(e => !gone.has(e?.identifier)) } : o));
    }
    return out;
}

// ---- Into another preset, out of this one ----
// The same versions with the regexes under their ids there; one that isn't there is for all.
export const carried = (record, to) => ({ ...record, list: record.list.map(v => (v.regexes || v.off ? lists(v, ids(regexesOf(v).map(id => to.get(id))), ids(offOf(v).map(id => to.get(id)))) : v)) });
// The regexes stand there as the user wants them (asMeant): switch them for the versions that are shown.
// was: the list as it was switched before
export function applied(ext, prompts, was = null) {
    let out = ext;
    for (const [id, r] of Object.entries(versionsIn(ext, prompts))) {
        if (!any(r)) continue;
        const list = listIn(out), off = new Set(list.filter(s => s?.disabled).map(s => s.id)), there = new Set(list.map(s => s?.id)), mine = new Set(regexesOf(r.list.find(v => v.id === r.on)));
        const next = { ...r, list: r.list.map(v => { const l = regexesOf(v).filter(x => there.has(x)); return lists(v, l, v.id === r.on ? [] : l.filter(x => off.has(x) && !mine.has(x) || mine.has(x) && offOf(v).includes(x))); }) }, l = settle(list, next, Array.isArray(was) ? was : list);
        out = withVersion(withList(out, l), id, next);
    }
    return out;
}
// Regexes that came into another preset (copied: of copyRegexes on the list as it is meant; was: the list there before), with the
// versions of the prompts that came: [prompt id there, record]
export function arrive(ext, prompts, { was = null, copied = null, records = [] }) {
    let out = copied ? { ...(ext || {}), regex_scripts: copied.scripts } : ext;
    const links = linksIn(out, listIn(out), prompts);
    for (const [id, rec] of records) out = withVersion(out, id, carried(rec, new Map([...(copied?.at || [])].filter(([, to]) => links[to]?.join() === id).map(([s, to]) => [s.id, to]))));
    return copied ? applied(out, prompts, [...(Array.isArray(was) ? was : []), ...copied.scripts.filter(s => copied.fresh.has(s?.id))]) : out;
}
// The user's regexes came along (ids: old id -> new id), but the versions they were for did not: they are off, or they would run
// for all of them. before: the list without them
export function orphaned(ext, prompts, old, to, before) {
    const held = e => new Set((isObject(e?.[KEY]) ? Object.values(e[KEY]) : []).flatMap(r => (Array.isArray(r?.list) ? r.list : []).flatMap(regexesOf))), now = held(ext), there = new Set((before || []).map(s => s?.id)), lost = new Set([...held(old)].map(x => to.get(x)).filter(x => x && !now.has(x) && !there.has(x)));
    return lost.size ? withList(ext, listIn(ext).map(s => (lost.has(s?.id) ? set(s, true) : s))) : ext;
}
export const countWaiting = (ext, prompts) => Object.values(versionsIn(ext, prompts)).reduce((n, r) => n + r.list.length - 1, 0);
export function pruned(ext, prompts) {
    const there = new Set((prompts || []).map(p => p?.identifier)), all = ext?.[KEY];
    if (!isObject(all) || Object.keys(all).every(id => there.has(id))) return ext;
    const left = Object.entries(all).filter(([id]) => there.has(id));
    return left.length ? { ...ext, [KEY]: Object.fromEntries(left) } : without(ext, [KEY]);
}
// Without the versions that wait, and without the regexes only they need.
export function onlyShown(ext, prompts) {
    let out = ext;
    for (const [id, rec] of Object.entries(versionsIn(ext, prompts))) {
        let r = rec;
        for (const v of rec.list) if (v.id !== rec.on) { const list = r.list.filter(x => x.id !== v.id), after = list.length > 1 ? { ...r, list } : null; out = dropped(out, id, r, after, v.id, { prompts }).extensions; r = after; }
    }
    return isObject(out) && KEY in out ? without(out, [KEY]) : out;
}
