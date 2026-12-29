// Versions of a prompt: one row in the list, one text sent, the others wait.
// The chosen version IS the prompt in SillyTavern's own list, so whoever edits it (SillyTavern's form, the co-pilot, a
// phone) edits that version, and without this app the preset works with it. The others are kept in the preset, next to
// its regexes: extensions.st_desktop_versions = { [prompt id]: { on, list: [{ id, name, body }] } }; the chosen one
// has no body there. Regexes that are only for one version (regexes, off): shared/versionregex.js. from: the prompt it was
// before several were put into one. star: they can be switched in the Quick settings; back: the version that was shown
// before all prompts were put to their original, to compare. SillyTavern keeps what it doesn't know: save, rename, export and import leave it as it is.
// Without a page, so the unit tests can ask it. Put into SillyTavern's page by pagekit.js as window.__stDesktopPromptVersions.

import { Tx } from './say.js';
export const KEY = 'st_desktop_versions', FIRST = 'original';
// (these belong to the row, whichever version is shown)
const ROW = ['identifier', 'name', 'system_prompt', 'marker', 'enabled'];

const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const copy = x => JSON.parse(JSON.stringify(x));

export const bodyOf = prompt => copy(without(prompt, ROW));
// The prompt with another body: the fields of the row keep their places (the file is the same after there and back).
export function withBody(prompt, body) {
    const left = Object.entries(copy(without(body, ROW)));
    return Object.fromEntries([...Object.entries(prompt).flatMap(([k, v]) => (ROW.includes(k) ? [[k, v]] : left.splice(0, 1))), ...left]);
}

// ---- Reading ----
// What fits of one entry of the preset, and what doesn't (it is kept as it is).
function sort(raw) {
    const list = [], rest = [], seen = new Set(), on = isObject(raw) && typeof raw.on === 'string' ? raw.on : '';
    for (const v of isObject(raw) && Array.isArray(raw.list) ? raw.list : []) {
        const fits = isObject(v) && typeof v.id === 'string' && v.id && !seen.has(v.id) && (v.id === on || (isObject(v.body) && typeof v.body.content === 'string'));
        if (!fits) { rest.push(v); continue; }
        seen.add(v.id);
        const { body, ...more } = v;
        list.push({ ...more, name: String(v.name ?? '').trim() || (v.id === FIRST ? 'Original' : `Version ${list.length + 1}`), ...(v.id === on ? {} : { body }) });
    }
    if (list.length && !seen.has(on)) list.push({ id: free('shown', seen), name: nextName(list) }); // (nobody knows which one is shown: it is one more)
    return { list, rest, on: seen.has(on) ? on : list.at(-1)?.id };
}
const free = (id, taken) => { let out = id; for (let i = 2; taken.has(out); i++) out = `${id}${i}`; return out; };
function nextName(list) {
    const names = new Set(list.map(v => v.name));
    let n = list.length + 1;
    while (names.has(`Version ${n}`)) n++;
    return `Version ${n}`;
}

export function versionsIn(extensions, prompts) {
    const raw = extensions?.[KEY], out = Object.create(null);
    if (!isObject(raw)) return out;
    for (const p of prompts || []) {
        const id = p?.identifier;
        if (!id || p.marker || !Object.hasOwn(raw, id)) continue;
        const { list, on } = sort(raw[id]);
        if (list.length < 2) continue;
        const { star, back } = raw[id];
        out[id] = { on, list, ...(star === true ? { star } : {}), ...(back !== on && list.some(v => v.id === back) ? { back } : {}) };
    }
    return out;
}

// New extensions with these versions of a prompt (null: it has none any more); the old object stays as it is (Undo has it).
export function withVersion(extensions, id, record) {
    const was = isObject(extensions?.[KEY]) ? extensions[KEY] : {}, mine = Object.hasOwn(was, id) ? was[id] : null, { rest } = sort(mine);
    const next = record || rest.length ? { ...(isObject(mine) ? mine : {}), ...(record || {}), list: [...(record?.list || []), ...rest] } : null;
    if (next) for (const k of ['star', 'back']) if (Object.hasOwn(next, k) && !next[k]) delete next[k];
    // (each keeps its place: another order would look like a change that isn't saved)
    const all = Object.entries(was).filter(([k]) => next || k !== id).map(([k, v]) => [k, k === id ? next : v]);
    if (next && !Object.hasOwn(was, id)) all.push([id, next]);
    return all.length ? { ...(extensions || {}), [KEY]: Object.fromEntries(all) } : without(extensions || {}, [KEY]);
}

// ---- Changing (new objects; the old ones stay as they are) ----
const shownIn = (record, id) => record?.list.find(v => v.id === id) || null;
const sameRegexes = v => (Array.isArray(v?.regexes) && v.regexes.length ? { regexes: [...v.regexes] } : {});

// (somebody chose for himself: there is no "back" for this prompt any more)
const noBack = record => (record?.back ? { back: '' } : {});

// The text as it is goes on as the new version; the one before waits.
export function addVersion(prompt, record, { id, name = '' }) {
    const list = (record?.list || [{ id: FIRST, name: 'Original' }]).map(v => (!record || v.id === record.on ? { ...v, body: bodyOf(prompt) } : v));
    return { on: id, ...noBack(record), list: [...list, { id, name: name.trim() || nextName(list), ...sameRegexes(shownIn(record, record?.on)) }] };
}

export function switchTo(prompt, record, id) {
    const to = shownIn(record, id);
    if (!to || id === record.on) return null;
    return {
        prompt: withBody(prompt, to.body),
        record: { ...record, on: id, ...noBack(record), list: record.list.map(v => (v.id === id ? without(v, ['body']) : v.id === record.on ? { ...v, body: bodyOf(prompt) } : v)) },
    };
}

// To compare: the original, and back to the one that was shown. Null: nothing to do.
export function toOriginal(prompt, record) {
    const r = record && switchTo(prompt, record, FIRST);
    return r && { ...r, record: { ...r.record, back: record.on } };
}
export const toMine = (prompt, record) => (record?.back ? switchTo(prompt, record, record.back) : null);
export const withStar = (record, on) => ({ ...record, star: !!on });

export function stepTo(record, by) {
    if (!record) return null;
    const n = record.list.length, i = record.list.findIndex(v => v.id === record.on);
    return record.list[(i + by + n) % n].id;
}

export function renameVersion(record, id, name) {
    name = String(name ?? '').trim();
    return { ...record, list: record.list.map(v => (v.id === id && name ? { ...v, name } : v)) };
}

export function removeVersion(prompt, record, id) {
    const i = record?.list.findIndex(v => v.id === id) ?? -1;
    if (i < 0) return null;
    if (id === record.on) { const r = switchTo(prompt, record, record.list[i > 0 ? i - 1 : 1].id); prompt = r.prompt; record = r.record; } // (the one before it is shown)
    const list = record.list.filter(v => v.id !== id);
    // (one is left of several prompts that were put into one: it has its own name again, unless the user gave the row another one)
    const from = list.length === 1 ? list[0].from : null;
    if (from && typeof from.name === 'string' && from.as !== undefined && from.as === prompt.name) prompt = { ...prompt, name: from.name };
    return { prompt, record: list.length > 1 ? { ...record, list } : null };
}

// The prompt as it came is shown, the one there was waits as a version: nothing is lost. came: the prompt then;
// same(a, b): the same text and settings? Null: it is that already.
export function asItCame(prompt, record, came, { id, same }) {
    if (same(prompt, came)) return null;
    const there = record?.list.find(v => v.id !== record.on && same(v.body, came));
    if (there) return switchTo(prompt, record, there.id);
    if (!record) return { prompt: withBody(prompt, came), record: { on: FIRST, list: [{ id: FIRST, name: 'Original' }, { id, name: 'Version 2', body: bodyOf(prompt) }] } };
    const names = new Set(record.list.map(v => v.name));
    return { prompt: withBody(prompt, came), record: { on: id, list: [...record.list.map(v => (v.id === record.on ? { ...v, body: bodyOf(prompt) } : v)), { id, name: names.has('As it came') ? nextName(record.list) : 'As it came', ...sameRegexes(shownIn(record, FIRST) || shownIn(record, record.on)) }] } };
}

// ---- Looking ----
export const versionText = (prompt, record, id) => String((id === record?.on ? prompt?.content : shownIn(record, id)?.body?.content) ?? '');

export function asPrompt(prompt, record, id, identifier) {
    const v = shownIn(record, id), body = id === record.on ? bodyOf(prompt) : copy(without(v.body, ROW));
    return { identifier, name: `${String(prompt.name ?? '').trim() || 'No name'} (${v.name})`, system_prompt: false, marker: false, ...body };
}

// Variables the text set until now, the new one doesn't, and another prompt reads. analyze: of shared/promptgraph.js
export function lostVariables(was, now, others, analyze) {
    const names = (text, what) => analyze(text)[what].filter(x => x.kind !== 'context').map(x => `${x.kind} ${x.name}`);
    const still = new Set(names(now, 'outputs')), reads = new Set();
    for (const p of others || []) { const text = String(p?.content ?? ''); names(text, 'outputs').forEach(x => still.add(x)); names(text, 'inputs').forEach(x => reads.add(x)); }
    return [...new Set(names(was, 'outputs'))].filter(x => !still.has(x) && reads.has(x)).map(x => x.slice(x.indexOf(' ') + 1));
}

export function versionChange(before, now) {
    const a = before?.list || [], b = now?.list || [], had = new Set(a.map(v => v.id)), has = new Set(b.map(v => v.id));
    if (b.some(v => !had.has(v.id))) return Tx('new version');
    if (a.some(v => !has.has(v.id))) return Tx('version deleted');
    if (before?.on !== now?.on) return Tx('now {name}', { name: shownIn(now, now.on).name });
    if (b.some((v, i) => v.name !== a[i].name)) return Tx('version renamed');
    if (!!before?.star !== !!now?.star) return now.star ? Tx('in the Quick settings') : Tx('not in the Quick settings');
    return JSON.stringify(a) === JSON.stringify(b) ? '' : Tx('other version changed');
}
