// Settings inside a preset: a preset maker marks a value in the text of a prompt, and the small AI
// panel shows it as a number, a list, a switch or a text. Everything is SillyTavern's own macros, so
// the preset works the same without this app:
//
//   {{// @setting Response length | number 50-2000 | words }}
//   {{setvar::length::300}}
//
// Used by page/aipanel.js (put into the page by pagekit.js) and by the unit tests. For preset makers:
// docs/PRESET-SETTINGS.md. What isn't understood is left out, never guessed.

import { Tx } from './say.js';
const MOST = 100;
const NOTE = /\{\{\s*\/\/\s*@setting\b([^{}]*)\}\}\s*/g;
const SET = /\{\{#?\s*setvar\s*::\s*([^:{}\s](?:[^:{}]*[^:{}\s])?)\s*(::|\}\})/y;
const END = '{{/setvar}}';
const RANGE = /^number(?:\s+(-?\d+(?:\.\d+)?)\s*(?:-|–|to|\.\.)\s*(-?\d+(?:\.\d+)?))?$/i;
const isNumber = t => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t) && Number.isFinite(Number(t));
const isSwitchWord = t => /^(?:on|off|true|false)$/i.test(t);
// What {{if}} calls no: nothing, "off", "false", "0".
export const isOn = value => !['', 'off', 'false', '0'].includes(String(value ?? '').trim().toLowerCase());

function describe(text, value) {
    const [label, kind = '', ...rest] = text.split('|').map(s => s.trim());
    if (!label) return null;
    const out = { label, named: !!kind };
    for (const r of rest) {
        const d = /^default(?:\s+([\s\S]*))?$/i.exec(r);
        if (d) out.initial = (d[1] || '').trim(); else if (r && !out.unit) out.unit = r;
    }
    const range = RANGE.exec(kind), list = /^choice\s*:?\s+([\s\S]+)$/i.exec(kind);
    if (range || (!kind && isNumber(value))) {
        if (!isNumber(value)) return null;
        out.kind = 'number';
        if (range?.[1] !== undefined) [out.min, out.max] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
    } else if (list) {
        out.kind = 'choice';
        out.choices = [...new Set(list[1].split(',').map(s => s.trim()).filter(Boolean))];
        if (!out.choices.length) return null;
    } else if (/^prompts$/i.test(kind)) {
        if (value) return null;
        out.kind = 'prompts';
    } else if (/^switch$/i.test(kind) || (!kind && isSwitchWord(value))) out.kind = 'switch';
    else if (/^text$/i.test(kind) || !kind) out.kind = 'text';
    else return null;
    return out;
}

// The value of {{setvar::name::value}} from here on: where it ends. -1: not before "limit", or a second "::" SillyTavern doesn't take.
function shortEnd(text, from, limit) {
    let depth = 0;
    for (let i = from; i < limit; i++) {
        const two = text.slice(i, i + 2);
        if (two === '{{') { depth++; i++; } else if (two === '}}') { if (!depth) return i; depth--; i++; } else if (two === '::' && !depth) return -1;
    }
    return -1;
}

// note: the text of the comment and where it stands. at: where the value stands in the text, without the spaces around it. whole: the macro.
function find(text) {
    const found = [];
    if (typeof text !== 'string' || !text.includes('@setting')) return found;
    const notes = [...text.matchAll(NOTE)];
    for (const [i, note] of notes.entries()) {
        if (found.length >= MOST) break;
        const limit = notes[i + 1]?.index ?? text.length; // (a value never goes past the next setting)
        SET.lastIndex = note.index + note[0].length;
        const set = SET.exec(text);
        if (!set) continue;
        const long = set[2] === '}}', from = SET.lastIndex;
        let to = -1;
        if (!long) to = shortEnd(text, from, limit); else { const k = text.slice(from, limit).indexOf(END); to = k < 0 ? -1 : from + k; }
        if (to < 0) continue;
        const raw = text.slice(from, to);
        if (/\{\{\s*[#/]?\s*setvar/i.test(raw)) continue;
        const value = raw.trim(), start = value ? from + raw.indexOf(value) : from;
        const about = describe(note[1], value);
        if (about) found.push({ name: set[1], ...about, value, note: [note[1], text.indexOf(note[1], note.index + 2 + note[0].slice(2).indexOf('@setting'))], at: [start, value ? start + value.length : to], whole: [set.index, long ? to + END.length : to + 2], long });
    }
    return found;
}

// prompts, order: as SillyTavern keeps them. The settings of the prompts that are on, in the order they are sent.
export function readSettings(prompts, order) {
    const byName = new Map();
    if (!Array.isArray(prompts) || !Array.isArray(order)) return [];
    for (const entry of order) {
        if (!entry?.enabled) continue;
        const prompt = prompts.find(p => p && p.identifier === entry.identifier);
        // (a name twice: the later one is what counts in SillyTavern, too; but not one that is only sent now and then)
        const when = prompt?.injection_trigger, usual = !Array.isArray(when) || !when.length || when.includes('normal');
        for (const s of find(prompt?.content)) {
            const first = byName.get(s.name);
            if (first ? usual || !first.usual : byName.size < MOST) byName.set(s.name, { ...s, usual, prompt: entry.identifier });
        }
    }
    // The choices of "prompts" are the prompts further down that fill the variable; the one that is on is chosen.
    return [...byName.values()].flatMap(s => {
        if (s.kind !== 'prompts') return [s];
        const list = fillers(s.name, s.prompt, prompts, order), on = list.filter(f => f.on);
        return list.length ? [{ ...s, choices: list.map(f => f.id), names: list.map(f => f.title), value: on.at(-1)?.id || '', several: on.length > 1 }] : [];
    });
}

function clean(setting, value) {
    if (setting.kind === 'switch') {
        const was = setting.value.toLowerCase(), [no, yes] = /^(?:true|false)$/.test(was) ? ['false', 'true'] : /^[01]$/.test(was) ? ['0', '1'] : ['off', 'on'];
        return { value: value === true || (typeof value === 'string' && isOn(value)) ? yes : no };
    }
    const text = String(value ?? '').trim();
    if (setting.kind === 'number') {
        if (!isNumber(text)) return { error: setting.min === undefined ? Tx('This needs a number.') : Tx('A number from {min} to {max}.', { min: setting.min, max: setting.max }) };
        return { value: String(Math.min(setting.max ?? Infinity, Math.max(setting.min ?? -Infinity, Number(text)))) };
    }
    if (setting.kind === 'choice') return setting.choices.includes(text) ? { value: text } : { error: Tx('This is not one of the choices.') };
    if (/\{\{\s*[#/]?\s*setvar/i.test(text)) return { error: Tx("A value can't hold {{setvar}}.") };
    let depth = 0;
    for (const m of text.matchAll(/\{\{|\}\}/g)) { depth += m[0] === '{{' ? 1 : -1; if (depth < 0) break; }
    return depth ? { error: Tx('A {{ or }} has no partner.') } : { value: text };
}

// The text of the prompt with another value for this setting: { content }, or { error } and nothing is changed.
// longForm: SillyTavern's newer macro engine is on, which knows {{setvar::name}}...{{/setvar}}.
export function writeSetting(text, name, value, { longForm = true } = {}) {
    const setting = find(text).filter(s => s.name === name).pop();
    if (!setting) return { error: Tx('This setting is not in the preset any more.') };
    if (setting.kind === 'prompts') return { error: Tx('This one is chosen by switching prompts.') };
    const next = clean(setting, value);
    if (next.error) return next;
    const [from, to] = setting.at;
    let content;
    // (the short form ends at "::" and at the first "}")
    if (!setting.long && /::|\{\{|\}/.test(next.value)) {
        if (!longForm) return { error: Tx('SillyTavern needs its "Experimental Macro Engine" for {{ }} or :: in here.') };
        content = `${text.slice(0, setting.whole[0])}{{setvar::${name}}}${next.value}${END}${text.slice(setting.whole[1])}`;
    } else content = text.slice(0, from) + next.value + text.slice(to);
    // A kind nobody named follows the value: named now, before a text "7" turns into a number for good.
    if (!setting.named && describe(setting.note[0], next.value)?.kind !== setting.kind) {
        const [said, start] = setting.note, parts = said.split('|');
        if (parts.length > 1) parts[1] = ` ${setting.kind} `; else parts.splice(0, 1, `${said.trimEnd()} `, ` ${setting.kind} `);
        content = content.slice(0, start) + parts.join('|') + content.slice(start + said.length);
    }
    return { content, value: next.value };
}

// ---- presets that use {{setvar}} without our lines ----
const usualPrompt = p => !Array.isArray(p?.injection_trigger) || !p.injection_trigger.length || p.injection_trigger.includes('normal');
const OPEN = /\{\{#?\s*setvar\s*::([^:{}]+)(::|\}\})/y;
const parsed = new Map(); // text -> what it sets (the same texts are asked for again and again)
// Every {{setvar}} that isn't inside of another macro: [{ name, value, from }]
function setvars(text) {
    if (typeof text !== 'string' || !/setvar/i.test(text)) return [];
    if (parsed.has(text)) return parsed.get(text);
    const out = [];
    let open = null;
    for (const m of macros(text)) {
        if (m.open) break;
        OPEN.lastIndex = m.from;
        const set = OPEN.exec(text);
        if (set) {
            open = null;
            const name = set[1].trim();
            if (!name) continue;
            if (set[2] === '}}') { open = { name, from: m.from, at: m.to }; continue; }
            const end = shortEnd(text, OPEN.lastIndex, m.to);
            if (end >= 0) out.push({ name, value: text.slice(OPEN.lastIndex, end).trim(), from: m.from });
        } else if (open && text.startsWith(END, m.from)) { out.push({ name: open.name, value: text.slice(open.at, m.from).trim(), from: open.from }); open = null; }
    }
    if (parsed.size > 3000) parsed.clear();
    parsed.set(text, out);
    return out;
}
// The prompts after this one that give the variable a value: [{ id, title, on }]
function fillers(name, after, prompts, order) {
    const out = [], from = order.findIndex(e => e?.identifier === after);
    if (from < 0) return out;
    const byId = new Map(prompts.map(p => [p?.identifier, p]));
    for (const e of order.slice(from + 1)) {
        const p = byId.get(e?.identifier);
        if (usualPrompt(p) && typeof p?.content === 'string' && p.content.includes(name) && setvars(p.content).some(s => s.name === name && s.value)) out.push({ id: e.identifier, title: String(p.name || e.identifier).trim(), on: !!e.enabled });
    }
    return out;
}
// What has to be switched to choose this one (''. none): [[identifier, on]]
export function promptChanges(setting, id) {
    if (id && !setting.choices.includes(id)) return { error: Tx('This is not one of the choices.') };
    return setting.choices.map(c => [c, c === id]);
}

const labelOf = name => { const t = name.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/[_\-{}|\s]+/g, ' ').trim() || name; return t[0].toUpperCase() + t.slice(1); };
const noteFor = (name, kind) => `{{// @setting ${labelOf(name)} | ${kind} }}`;
// Is the line in front of this setting one that showSetting wrote? Where it begins, or -1.
function ownNote(text, s) {
    const note = noteFor(s.name, s.kind), at = s.whole[0] - note.length;
    return at >= 0 && text.startsWith(note, at) ? at : -1;
}
const always = p => !Array.isArray(p?.injection_trigger) || !p.injection_trigger.length;
// What could be a setting: a variable that one prompt empties and others fill (one chooses the prompt), and short values
// that are set once. [{ name, label, kind, value, names, prompt, shown, reset }]; shown: showSetting did it already;
// reset: the emptying line is missing and comes with it.
export function offers(prompts, order) {
    if (!Array.isArray(prompts) || !Array.isArray(order)) return [];
    const byId = new Map(prompts.map(p => [p?.identifier, p])), vars = new Map(), reads = new Map(), marked = new Map(), touched = new Set(), sets = new Map(), out = [];
    let host = null; // the first prompt that is always sent and has a text: a missing {{setvar::name::}} goes there
    order.forEach((e, i) => {
        const p = byId.get(e?.identifier), text = p?.content;
        if (typeof text !== 'string') return;
        if (/var|\./i.test(text)) {
            for (const m of text.matchAll(TOUCHES)) touched.add((m[1] || m[2]).trim());
            for (const m of text.matchAll(EVERY_SET)) sets.set(m[1].trim(), (sets.get(m[1].trim()) || 0) + 1);
        }
        if (!usualPrompt(p)) return;
        if (!host && e.enabled && always(p) && text.trim()) host = { id: e.identifier, i };
        for (const s of setvars(text)) { if (!vars.has(s.name)) vars.set(s.name, []); vars.get(s.name).push({ ...s, id: e.identifier, title: String(p.name || e.identifier).trim(), i, on: !!e.enabled, whole: !!p.system_prompt }); }
        if (e.enabled) for (const s of find(text)) marked.set(s.name, { own: ownNote(text, s) >= 0, prompt: e.identifier, kind: s.kind, value: s.value });
        if (/var|\./i.test(text)) for (const m of text.matchAll(USES)) { const n = (m[1] || m[2]).trim(); if (!m[5] && !reads.has(n)) reads.set(n, { i, at: m.index }); }
    });
    const groups = [];
    for (const [name, list] of vars) {
        const mark = marked.get(name);
        if (mark || !reads.has(name)) continue;
        const base = { name, label: labelOf(name), shown: false }, empty = list.find(x => x.on && !x.value), fills = list.filter(x => x.value), first = fills[0], read = reads.get(name);
        // (never emptied: the chat would keep the value of the last reply when all of them are off. Not where that is wanted.)
        const free = !empty && host && first && list.every(x => x.value || !x.on) && (fills.length > 1 || !first.on)
            && !touched.has(name) && sets.get(name) === list.length && (read.i > first.i || (read.i === first.i && read.at > first.from));
        const reset = empty || (free ? host : null);
        if (reset) {
            const ids = [...new Set(fills.map(x => x.id))];
            if (!fills.length || fills.some(x => x.i <= reset.i || variableNames([x.value]).has(name))) continue;
            if (ids.length === 1 && (fills.length > 1 || first.whole)) continue; // (nothing to choose, or it would switch the main prompt)
            groups.push({ ids, offer: { ...base, kind: 'prompts', value: fills.filter(x => x.on).at(-1)?.id || '', names: ids.map(id => fills.find(x => x.id === id).title), prompt: reset.id, reset: !empty } });
        } else if (list.length === 1 && first?.on && first.value.length <= 60 && !/\{\{|\n/.test(first.value.replace(/\{\{(?:char|user)\}\}/gi, ''))) {
            const { value, id } = first;
            out.push({ ...base, kind: isNumber(value) ? 'number' : isSwitchWord(value) ? 'switch' : 'text', value, prompt: id });
        }
    }
    // Two lists with a prompt in common: choosing in one would change the other. Only the one that has all of them stays.
    const having = new Map();
    groups.forEach((g, i) => { for (const id of g.ids) { if (!having.has(id)) having.set(id, []); having.get(id).push(i); } });
    groups.forEach((g, i) => {
        const near = new Set(g.ids.flatMap(id => having.get(id))), mine = new Set(g.ids);
        for (const j of near) if (j !== i && !(groups[j].ids.every(id => mine.has(id)) && (groups[j].ids.length < g.ids.length || i < j))) return;
        out.push(g.offer);
    });
    // What is shown already can be taken out again, whatever became of it.
    for (const [name, m] of marked) if (m.own) {
        const list = m.kind === 'prompts' ? fillers(name, m.prompt, prompts, order) : null;
        out.push({ name, label: labelOf(name), kind: m.kind, value: list ? list.filter(f => f.on).at(-1)?.id || '' : m.value, names: list?.map(f => f.title), prompt: m.prompt, shown: true });
    }
    // (lists first, then as they stand in the preset: the same order whatever is ticked)
    const place = new Map([...vars.keys(), ...marked.keys()].reverse().map((n, i) => [n, -i]));
    return out.sort((a, b) => (b.names?.length > 1) - (a.names?.length > 1) || place.get(a.name) - place.get(b.name));
}
// The text of the prompt with our line in front of that {{setvar}}, or without it. SillyTavern sends the same either way.
export function showSetting(text, { name, kind, reset }) {
    if (reset && !setvars(text).some(s => s.name === name)) return `${noteFor(name, kind)}{{setvar::${name}::}}${text}`;
    const set = setvars(text).find(s => s.name === name && !s.value === (kind === 'prompts'));
    if (!set || find(text).some(s => s.name === name)) return text;
    const next = text.slice(0, set.from) + noteFor(name, kind) + text.slice(set.from);
    return find(next).some(s => s.name === name && s.kind === kind) ? next : text;
}
export function hideSetting(text, name) {
    const s = find(text).find(x => x.name === name), at = s ? ownNote(text, s) : -1;
    return at < 0 ? text : text.slice(0, at) + text.slice(s.whole[0]);
}

// ---- switches of prompts in the Quick settings (Batch 51) ----
// The user's own choice, kept in the preset beside its regexes: extensions.st_desktop_quick = [{ p: prompt id } | { s: name, ids, was }].
// s: several prompts with one switch (a section); was: those that were on when it was switched off.
export const QUICK = 'st_desktop_quick';
const quickList = ext => (Array.isArray(ext?.[QUICK]) ? ext[QUICK] : []).filter(e => e && (typeof e.p === 'string' || (typeof e.s === 'string' && e.s && Array.isArray(e.ids))));
const quickKey = e => (e.p !== undefined ? `p:${e.p}` : `s:${e.s}`);
const withList = (ext, list) => { const { [QUICK]: _, ...rest } = ext || {}; return list.length ? { ...rest, [QUICK]: list } : rest; };
// → [{ key, label, on, ids }], those whose prompts are in the list
export function quickRows(ext, prompts, order) {
    if (!Array.isArray(prompts) || !Array.isArray(order)) return [];
    const on = new Map(order.map(o => [o?.identifier, !!o?.enabled])), names = new Map(prompts.map(p => [p?.identifier, String(p?.name || p?.identifier || '')])), seen = new Set();
    return quickList(ext).flatMap(e => {
        const key = quickKey(e), ids = (e.p !== undefined ? [e.p] : e.ids).filter(id => on.has(id) && names.has(id)); if (!ids.length || seen.has(key)) return []; seen.add(key);
        return [{ key, label: e.p !== undefined ? names.get(e.p) : e.s, on: ids.some(id => on.get(id)), ids }];
    });
}
export const inQuick = (ext, what) => quickList(ext).some(e => quickKey(e) === quickKey(what));
// what: { p } or { s, ids }
export function withQuick(ext, what, yes) {
    const list = quickList(ext).filter(e => quickKey(e) !== quickKey(what));
    return withList(ext, yes ? [...list, what] : list);
}
// → { changes: [[id, on]], extensions }. A section that is switched on again has the prompts on that were on before.
export function quickSwitch(ext, key, yes, order) {
    const e = quickList(ext).find(x => quickKey(x) === key), on = new Map((order || []).map(o => [o?.identifier, !!o?.enabled])); if (!e) return { changes: [], extensions: ext };
    if (e.p !== undefined) return { changes: [[e.p, yes]], extensions: ext };
    const ids = e.ids.filter(id => on.has(id)), was = (e.was || []).filter(id => ids.includes(id)), now = ids.filter(id => on.get(id));
    if (!yes) return { changes: now.map(id => [id, false]), extensions: withList(ext, quickList(ext).map(x => (x === e ? { ...e, was: now } : x))) };
    return { changes: (was.length ? was : ids).map(id => [id, true]), extensions: ext };
}
// The user's switches for a new version of the preset. to: old id → new id, where they differ
export function carryQuick(old, next, prompts, to = id => id) { return carryApart(old, carrySwitches(old, next, prompts, to), prompts, to); }
// Which prompts don't go together, as the user marked them (shared/promptrivals.js): theirs beside the maker's
export const APART = 'st_desktop_apart';
export function carryApart(old, next, prompts, to = id => id) {
    const was = old?.[APART]; if (!was || typeof was !== 'object') return next;
    const there = new Set((prompts || []).map(p => p?.identifier)), have = next?.[APART] && typeof next[APART] === 'object' ? next[APART] : {}, list = l => (Array.isArray(l) ? l : []);
    const move = ids => [...new Set(list(ids).map(to).filter(id => id && there.has(id)))], add = (mine, theirs) => { const out = [...theirs], seen = new Set(theirs.map(x => JSON.stringify(x))); for (const x of mine) if (!seen.has(JSON.stringify(x))) out.push(x); return out; };
    const out = {
        groups: add(list(was.groups).map(g => ({ ...g, ids: move(g?.ids) })).filter(g => g.ids.length > 1), list(have.groups)),
        auto: add(list(was.auto).filter(x => typeof x === 'string'), list(have.auto)), fine: add(list(was.fine).map(move).filter(p => p.length === 2), list(have.fine)),
    };
    for (const k of Object.keys(out)) if (!out[k].length) delete out[k];
    return Object.keys(out).length && JSON.stringify(out) !== JSON.stringify(have) ? { ...(next || {}), [APART]: out } : next;
}
function carrySwitches(old, next, prompts, to) {
    const there = new Set((prompts || []).map(p => p?.identifier)), had = quickList(next);
    const mine = quickList(old).flatMap(e => { if (e.p !== undefined) { const p = to(e.p); return p && there.has(p) ? [{ p }] : []; } const ids = e.ids.map(to).filter(id => id && there.has(id)); return ids.length ? [{ s: e.s, ids }] : []; }).filter(e => !had.some(x => quickKey(x) === quickKey(e)));
    return mine.length ? withList(next, [...had, ...mine]) : next;
}

// ---- a new version of a preset ----
// old, next: { prompts, order }. What to write into next so that one's own values stay: contents and enabled by identifier.
// kept: [{ name, raw, label, value }]; lost: [{ label, value }], what the new version doesn't take.
// mine(name, value): did the user choose this value? Given when nobody was asked: only such values stay then, and those that
// differ from the maker's "default". Without it every value that differs does.
export function carryOver(old, next, { mine = null } = {}) {
    const out = { contents: new Map(), enabled: new Map(), kept: [], lost: [] };
    const was = readSettings(old?.prompts, old?.order);
    if (!was.length || !Array.isArray(next?.prompts) || !Array.isArray(next?.order)) return out;
    const textOf = id => out.contents.get(id) ?? next.prompts.find(p => p?.identifier === id)?.content;
    const now = () => readSettings(next.prompts.map(p => (out.contents.has(p?.identifier) ? { ...p, content: out.contents.get(p.identifier) } : p)), next.order);
    const contentOf = s => old.prompts.find(p => p?.identifier === s.prompt)?.content || '';
    const there = new Set(now().map(s => s.name));
    // Lines the user had added come along, when the variable is still there.
    const added = was.filter(s => !there.has(s.name) && ownNote(contentOf(s), s) >= 0);
    if (added.length) for (const o of offers(next.prompts, next.order)) if (!o.shown && added.some(s => s.name === o.name && s.kind === o.kind)) { const t = textOf(o.prompt), n = showSetting(t, o); if (n !== t) out.contents.set(o.prompt, n); }
    const byName = new Map(now().map(s => [s.name, s])), words = ['number', 'text', 'choice'];
    for (const s of was) {
        const to = byName.get(s.name), same = (a, b) => a === b || (s.kind === 'switch' && isOn(a) === isOn(b));
        if (!to || s.several) continue;
        const list = s.kind === 'prompts', start = s.initial !== undefined;
        if ((start && same(s.value, s.initial)) || (mine && !start && !mine(s.name, s.value))) continue;
        const shown = list ? s.names[s.choices.indexOf(s.value)] || Tx('None') : s.kind === 'switch' ? (isOn(s.value) ? Tx('On') : Tx('Off')) : s.value;
        const lost = () => out.lost.push({ label: to.label, value: shown }), kept = (raw, value = shown) => out.kept.push({ name: s.name, raw, label: to.label, value });
        if (s.kind !== to.kind && !(words.includes(s.kind) && words.includes(to.kind))) { lost(); continue; }
        if (list) {
            const id = !s.value ? '' : to.choices.includes(s.value) ? s.value : to.choices[to.names.indexOf(shown)];
            if (id === undefined) lost();
            else if (id !== to.value || to.several) { for (const [c, on] of promptChanges(to, id)) out.enabled.set(c, on); kept(id, to.names[to.choices.indexOf(id)] || Tx('None')); }
            continue;
        }
        if (to.kind === s.kind && same(s.value, to.value)) continue;
        const outside = to.kind === 'number' && to.min !== undefined && isNumber(s.value) && (Number(s.value) < to.min || Number(s.value) > to.max);
        const text = textOf(to.prompt), done = outside ? { error: 'range' } : writeSetting(text, s.name, s.value);
        if (done.error) lost();
        else if (done.content !== text) { out.contents.set(to.prompt, done.content); kept(done.value, s.kind === 'switch' ? shown : done.value); }
    }
    return out;
}
// Presets with the same name but for the version, the newest first: "Celia 4.5" -> "Celia v4.4", "Celia 4.3". (8B is the size of a model)
export function previousPreset(name, names) {
    const base = t => String(t).toLowerCase().replace(/(^|[^\p{L}\d])(?:v|ver|version)?\.?[ _]?\d+(?:[._]\d+)*[ac-z]?(?![\p{L}\d])/gu, '$1 ').replace(/[^\p{L}\d]+/gu, ' ').trim();
    const mine = base(name);
    return mine ? names.filter(n => base(n) === mine).sort((a, b) => (b === name) - (a === name) || b.replace(/\bv(?=\d)/gi, '').localeCompare(a.replace(/\bv(?=\d)/gi, ''), undefined, { numeric: true })) : [];
}

// ---- making settings (page/ide.js): from what is selected in the text of a prompt ----
// Every change comes back as edits [{ from, to, insert }] of the old text, so that one Undo takes it back.
export function applyEdits(text, edits) {
    let out = '', at = 0;
    for (const e of edits) { out += text.slice(at, e.from) + e.insert; at = e.to; }
    return out + text.slice(at);
}

// (no two \s* next to each other in these: a long run of spaces would take minutes)
const FLAGS = String.raw`\{\{\s*(?:[#!?~>]\s*)*`, IF = String.raw`if\s*(?:(?:::|!)\s*)*`;
const SHORT_NAME = /^[A-Za-z](?:[\w-]*\w)?$/;
const ENGINE_OFF = Tx('This needs SillyTavern\'s "Experimental Macro Engine", which is off (User Settings).');
// SillyTavern's getvar makes a number of every text that is one: 1.50 becomes 1.5, 007 becomes 7.
const asWritten = v => (!v.trim() || Number.isNaN(Number(v)) ? v : String(Number(v)));
const PICK = Tx('Select what should be changeable first, for example the 300 in "Response length: 300 words".');

// The outermost {{...}} of a text. open: its }} is missing.
function macros(text) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < text.length - 1; i++) {
        if (text[i] === '{' && text[i + 1] === '{') { if (!depth++) from = i; i++; }
        else if (depth && text[i] === '}' && text[i + 1] === '}') { i++; if (!--depth) out.push({ from, to: i + 1 }); }
    }
    if (depth) out.push({ from, to: text.length, open: true });
    return out;
}
// Can text[from..to] be taken out or put between {{if}} and {{/if}}? What is wrong, or ''.
function notWhole(text, from, to) {
    const all = macros(text), HALF = Tx('Select whole words, not a part of something in {{ }}.'), MINE = Tx('This belongs to a setting already.');
    for (const s of find(text)) if (from < s.whole[1] && to >= s.whole[0]) return MINE;
    for (const m of all) if (from < m.to && to >= m.from && /^\{\{\s*\/\/\s*@setting\b/.test(text.slice(m.from, m.from + 40)) && (from > m.from || to > m.from)) return MINE;
    if (/^(?:\s*\{\{trim\}\})+\s*$/i.test(text.slice(from, to))) return HALF;
    // Pairs like {{trim}}...{{/trim}} or {{//}}...{{///}}: both of them or none.
    const opened = new Map();
    for (const m of all) {
        const inner = text.slice(m.from + 2, m.to - 2).trim(), close = /^\/(?!\/(?!\/?$))\s*(\/\/|[\w-]+)$/.exec(inner)?.[1]?.toLowerCase(), name = close || (inner === '//' ? '//' : /^(?:[#!?~>]\s*)*([\w-]+)/.exec(inner)?.[1]?.toLowerCase());
        if (!name || /^(?:if|else|setvar)$/.test(name)) continue;
        if (!close) { if (!opened.has(name)) opened.set(name, []); opened.get(name).push(m); continue; }
        const o = opened.get(name)?.pop(), has = x => x.from >= from && x.to <= to;
        if (o && has(o) !== has(m)) return HALF;
    }
    const open = [];
    let outside = 0, low = 0;
    for (const m of all) {
        if (m.from >= to && to > from) break;
        if ((m.open && to > m.from) || (m.from < from && from < m.to) || (m.from < to && to < m.to)) return HALF;
        const inner = text.slice(m.from + 2, m.to - 2), tag = /^\s*(?:[#!?~>]\s*)*(\/?)\s*(if|else|setvar)\b/i.exec(inner);
        if (!tag) continue;
        const name = tag[2].toLowerCase();
        // {{if::a::b}} and {{setvar::a::b}} have everything in one: no {{/if}} follows ({{if a::b}} is only a condition)
        if (!tag[1] && name !== 'else') { let flat = '', d = 0; for (let i = tag[0].length; i < inner.length; i++) { if (inner[i] === '{') d++; else if (inner[i] === '}') d--; else if (!d) flat += inner[i]; } if (/^\s*::/.test(flat) && flat.replace(/^\s*::/, '').includes('::')) continue; }
        if (m.from < from) { if (name === 'setvar') outside += tag[1] ? -1 : 1; continue; }
        if (name === 'else') { if (!open.length) low = -1; } else if (!tag[1]) open.push(name); else if (open.pop() !== name) low = -1;
    }
    if (outside > 0) return MINE;
    return low < 0 || open.length ? HALF : '';
}

const cleanLabel = t => t.replace(/[{}|]+/g, ' ').replace(/\s+/g, ' ').trim();
const LABELLED = /^([^:：{}|\n]{1,60})[:：][ \t*_]+(\S.*)$/;

// What a setting made from this selection would be. value, block: [from, to] of what becomes changeable, and of all that was selected.
export function guessSetting(text, from, to) {
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    const start = text.lastIndexOf('\n', from - 1) + 1, nl = text.indexOf('\n', from), end = nl < 0 ? text.length : nl;
    let block = null;
    if (from === to) {
        const line = text.slice(start, end), inMacro = macros(line), cursor = from - start;
        if (line.length > 2000) return { error: PICK };
        const numbers = [...line.matchAll(/(?<![\w.,])\d+(?:\.\d+)?(?![\w]|[.,]\d)/g)].map(m => [m.index, m.index + m[0].length]).filter(([a, b]) => !inMacro.some(m => a < m.to && b > m.from));
        const one = numbers.find(([a, b]) => cursor >= a && cursor <= b) || (numbers.length === 1 ? numbers[0] : null);
        const said = one ? null : LABELLED.exec(line.trimEnd());
        if (!one && !said) return { error: PICK };
        [from, to] = one ? [start + one[0], start + one[1]] : [start + said[0].length - said[2].length, start + said[0].length];
        block = [from, to];
    }
    block ||= [from, to];
    const wrong = notWhole(text, ...block);
    if (wrong) return { error: wrong };
    let label = '', unit = '';
    const before = /([^:：{}|\n]{1,60})[:：][\s*_"'“]*$/.exec(text.slice(Math.max(start, from - 80), from));
    if (before) label = before[1];
    let value = text.slice(from, to);
    if (!value.includes('\n')) {
        const said = LABELLED.exec(value);
        if (said) { label = said[1]; from = to - said[2].length; value = said[2]; }
        const counted = /^(\d+(?:\.\d+)?)(?:\s*(%)|\s+(\p{L}+))$/u.exec(value);
        if (counted) { to = from + counted[1].length; value = counted[1]; }
    }
    if (/^\d+\.$/.test(value)) { value = value.slice(0, -1); to--; } // ("about 300.": the full stop stays)
    const number = isNumber(value);
    if (number) { const u = /^(?:[ \t]*(%)|[ \t]+(\p{L}{1,20})(?![\p{L}\d]))/u.exec(text.slice(to, to + 40)); unit = u ? u[1] || u[2] : ''; }
    label = cleanLabel(label.replace(/[*_#>`]+/g, ' ').replace(/^\s*(?:[-•]|\d+[.)])\s+/, '')); // ("- **Length**", "2. Length")
    const line = !/[\n]/.test(value) && value.length <= 60;
    return {
        value: [from, to], block, unit, label: label && label[0].toUpperCase() + label.slice(1),
        kind: number ? 'number' : !line || /[.!?…]["'”*]*$/.test(value) ? 'switch' : 'text',
        kinds: { number, choice: line && !/[,{}|]/.test(value), text: !/setvar/i.test(value), switch: true },
    };
}

// Every variable that is set or read in these texts.
const VARIABLES = new RegExp(`var(?:key)?(?:\\s*::?|\\s)([^:{}|]+)|(?:${FLAGS}|\\b${IF})\\.([A-Za-z](?:[\\w-]*\\w)?)`, 'gi');
export function variableNames(texts) {
    const out = new Set();
    for (const t of texts) for (const m of String(t ?? '').matchAll(VARIABLES)) out.add((m[1] || m[2]).trim());
    return out;
}
function nameFor(label, taken) {
    let base = label.toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/[^a-z0-9]+/g, (_, i, all) => (/^\p{M}+$/u.test(_) ? '' : '_')).replace(/^_+|_+$/g, '').slice(0, 40).replace(/_+$/, '');
    if (!/^[a-z]/.test(base)) base = base ? `setting_${base}` : 'setting';
    let name = base;
    for (let n = 2; taken?.has(name); n++) name = `${base}_${n}`;
    return name;
}
// ("#" keeps every space and line break in it as it is; a {{trim}} at the edge works on the text around it, so it stays outside)
function wrap(text, [from, to], condition) {
    const at = text.slice(from, to), before = /^(?:\s*\{\{trim\}\})+\s*/i.exec(at)?.[0].length || 0;
    let end = at.length;
    for (;;) { const t = at.slice(before, end).trimEnd(); if (!/\{\{trim\}\}$/i.test(t)) break; end = before + t.length - 8; while (end > before && /\s/.test(at[end - 1])) end--; }
    if (end > before) { to = from + end; from += before; }
    return { from, to, insert: `{{#if ${condition}}}${text.slice(from, to)}{{/if}}` };
}

// Settings that are at the top already get one more; else a new block, with {{trim}} so that no empty line is sent.
function topOf(text) {
    let at = 0;
    for (const s of find(text)) { if (text.slice(at, text.lastIndexOf('{{', s.note[1])).trim()) break; at = s.whole[1]; }
    return { at, joins: !!at && /^\s*\{\{\s*trim\s*\}\}/i.test(text.slice(at)) };
}
function headEdit(text, lines) {
    const { at, joins } = topOf(text);
    return !joins && /^[ \t]*\r?\n/.test(text) ? { from: 0, to: 0, insert: lines.replace('\n', '') } : joins ? { from: at, to: at, insert: `\n${lines}` } : { from: 0, to: 0, insert: `${lines}
{{trim}}
` };
}
// An example of the guide "Macros" (shared/macroguide.js) put into a prompt: its two lines go to the top, what uses the value on a line of
// its own where the cursor is (cursor: there). A name that is taken gets a number. Gives the edits.
export function placeExample(text, cursor, { name, label, head, body = '' }, { taken = null, labels = null } = {}) {
    let n = 1;
    while (taken?.has(n > 1 ? `${name}_${n}` : name) || labels?.has((n > 1 ? `${label} ${n}` : label).toLowerCase())) n++;
    const own = t => (n < 2 ? t : t.replace(`@setting ${label}`, () => `@setting ${label} ${n}`).replace(new RegExp(`((?:[sg]etvar::|if \\.))${name}\\b`, 'g'), (_, a) => `${a}${name}_${n}`));
    const top = headEdit(text, own(head));
    if (!body) return [top];
    // (never into the lines at the top)
    const { at, joins } = topOf(text), least = joins ? at + /^\s*\{\{\s*trim\s*\}\}(?:\r?\n)?/i.exec(text.slice(at))[0].length : 0, to = Math.max(least, cursor);
    const before = to > least && !/\n[ \t]*$/.test(text.slice(0, to)) ? '\n' : '', behind = text.slice(to).replace(/^[ \t]+/, ''), use = { from: to, to, insert: `${before}${own(body)}${behind && !/^\r?\n/.test(behind) ? '\n' : ''}` };
    return to === top.from ? [{ ...top, insert: top.insert + use.insert }] : [top, use];
}

// spec: { label, kind, min, max, unit, choices: 'a, b' }. taken: names of variables there are; labels: of settings, in lower case.
// { name, edits }, or { error }.
export function makeSetting(text, from, to, spec, { taken = null, labels = null, engineOff = false } = {}) {
    const g = guessSetting(text, from, to);
    if (g.error) return g;
    const label = cleanLabel(String(spec.label ?? '')).slice(0, 60).trim(), value = text.slice(...g.value), kind = spec.kind;
    if (!label) return { error: Tx('Give it a name.') };
    if (labels?.has(label.toLowerCase())) return { error: Tx('There is a setting with this name already.') };
    const parts = [label];
    let start = value;
    if (kind === 'number') {
        if (!isNumber(value)) return { error: Tx('Select only a number for this.') };
        const [min, max] = [spec.min, spec.max].map(x => String(x ?? '').trim());
        if (min || max) {
            if (!min || !max) return { error: Tx('Fill in both "from" and "to", or none of them.') };
            if (!RANGE.test(`number ${min}-${max}`)) return { error: Tx('"From" and "to" need a number.') };
            const [a, b] = [Number(min), Number(max)].sort((x, y) => x - y);
            if (Number(value) < a || Number(value) > b) return { error: Tx('{value} is not between {a} and {b}.', { value, a, b }) };
            parts.push(`number ${a}-${b}`);
        } else parts.push('number');
        const unit = String(spec.unit ?? '').replace(/[{}|]/g, '').trim().slice(0, 20);
        if (unit && !/^default\b/i.test(unit)) parts.push(unit);
    } else if (kind === 'choice') {
        const list = [...new Set([value, ...String(spec.choices ?? '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)])];
        if (!g.kinds.choice) return { error: Tx('Select one short word or name for a list, without a comma.') };
        if (list.some(c => /[{}|]/.test(c))) return { error: Tx("A choice can't have {signs} in it.", { signs: '{ } |' }) };
        if (list.length < 2) return { error: Tx('A list needs at least two choices.') };
        parts.push(`choice ${list.join(', ')}`);
    } else if (kind === 'switch') { parts.push('switch'); start = 'on'; }
    else if (kind === 'text') { const c = clean({ kind }, value); if (c.error) return c; parts.push('text'); start = c.value; }
    else return { error: Tx('Choose what it is.') };
    if (kind !== 'switch') for (const v of kind === 'choice' ? parts[1].slice(7).split(', ') : [start]) if (asWritten(v) !== v) return { error: Tx('SillyTavern writes "{v}" as {written}. Change it to that first.', { v, written: asWritten(v) }) };
    if (start.length <= 80 && !/[{}|\n]/.test(start)) parts.push(`default ${start}`);
    const name = nameFor(label, taken), long = /::|\{\{|\}/.test(start);
    if (engineOff && (long || kind === 'switch')) return { error: ENGINE_OFF };
    const lines = `{{// @setting ${parts.join(' | ')} }}\n{{setvar::${name}${long ? `}}${start}${END}` : `::${start}}}`}`;
    if (find(lines)[0]?.value !== start) return { error: Tx("This can't be made a setting.") };
    const { at, joins } = topOf(text);
    // A text that reads or changes a value which is set below that place would come out empty there.
    if (kind === 'text') {
        const uses = variableNames([start]);
        if (uses.size) for (const m of text.matchAll(SETS)) if (m.index >= at && uses.has((m[1] || m[2]).trim())) return { error: Tx('This text uses the value "{m}", which is set in this prompt. Select the words without it.', { m: (m[1] || m[2]).trim() }) };
    }
    const head = headEdit(text, lines);
    const body = kind === 'switch' ? wrap(text, g.block, `.${name}`) : { from: g.value[0], to: g.value[1], insert: `{{getvar::${name}}}` };
    return { name, edits: head.to === body.from ? [{ from: head.from, to: body.to, insert: head.insert + body.insert }] : [head, body] };
}

// The questions a kind of setting can be asked: [is, words, with a value]
export function conditions(kind) {
    if (kind === 'choice') return [['==', 'is', true], ['!=', Tx('is not'), true]];
    if (kind === 'number') return [['>', Tx('is more than'), true], ['<', Tx('is less than'), true], ['==', Tx('is exactly'), true]];
    return kind === 'switch' ? [['on', Tx('is on'), false], ['off', Tx('is off'), false]] : [['on', Tx('is filled in'), false], ['off', Tx('is empty'), false]];
}
// spec: { name, kind, is, value }. The selected text is only sent when that is so: { edits }, or { error }.
export function onlyWhen(text, from, to, { name, kind = '', is, value = '', engineOff = false }) {
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (from === to) return { error: Tx('Select the text first that is only sent sometimes.') };
    const wrong = notWhole(text, from, to), v = String(value).trim();
    if (wrong) return { error: wrong };
    if (engineOff) return { error: ENGINE_OFF };
    if (!SHORT_NAME.test(name)) return { error: Tx('The name "{name}" doesn\'t work in {{if}}.', { name }) };
    if (is === 'on' || is === 'off') return { edits: [wrap(text, [from, to], `${is === 'off' ? '!' : ''}.${name}`)] };
    if (!/^(?:[=!]=|[<>])$/.test(is)) return { error: Tx('Choose when.') };
    if (kind === 'number' && !isNumber(v)) return { error: Tx('This needs a number.') };
    if (!v || /[{}|]/.test(v)) return { error: Tx('Choose a value.') };
    return { edits: [wrap(text, [from, to], `{{.${name} ${is} ${asWritten(v)}}}`)] };
}

const SETS = new RegExp(`${FLAGS}(?:(?:set|add|inc|dec)var\\s*::([^:{}]+)|\\.([\\w-]+)\\s*(?:=(?!=)|[+-]=|\\?\\?=|\\|\\|=|\\+\\+|--))`, 'gi');
const USES = new RegExp(`${FLAGS}(?:(?:getvar|hasvar)\\s*::([^:{}|]+)|(?:${IF})?\\.([A-Za-z](?:[\\w-]*\\w)?)\\s*(?:(==|!=)([^{}]*)|(=(?!=)|[+-]=|\\?\\?=|\\|\\|=|\\+\\+|--))?)`, 'gi');

// Everything about a variable that an emptying line above it would change: counting, asking whether it is there, a value
// for "not there", another way to set it. (all setvars are counted: one inside of another macro isn't in setvars())
const TOUCHES = new RegExp(`${FLAGS}(?:(?:addvar|incvar|decvar|hasvar|varexists|deletevar|flushvar|setvarkey|setvarindex)\\s*::([^:{}|]+)|(?:${IF})?\\.([A-Za-z](?:[\\w-]*\\w)?)\\s*(?:=(?!=)|[+-]=|\\?\\?|\\|\\||\\+\\+|--))`, 'gi');
const EVERY_SET = /\{\{[\s#!?~>]*setvar\s*::([^:{}|]+)/gi;

// What can't work in the text of one prompt: [{ from, to, kind, message }].
// id: of this prompt; prompts, order: as SillyTavern keeps them (the text there may be older than this one).
export function checkSettings(text, { id, prompts = [], order = [], engineOff = false } = {}) {
    const out = [], say = (from, to, kind, message) => out.push({ from, to, kind, message });
    const mine = find(text), rank = new Map((Array.isArray(order) ? order : []).map((e, i) => [e?.identifier, { i, on: !!e?.enabled }]));
    const usual = p => !Array.isArray(p?.injection_trigger) || !p.injection_trigger.length || p.injection_trigger.includes('normal');
    const me = rank.get(id), all = Array.isArray(prompts) ? prompts : [], others = all.filter(p => p && p.identifier !== id && typeof p.content === 'string');
    const meUsual = usual(all.find(p => p?.identifier === id));
    const defs = new Map(), add = (s, more) => { if (!defs.has(s.name)) defs.set(s.name, []); defs.get(s.name).push({ ...s, ...more }); };
    for (const p of others) for (const s of find(p.content)) add(s, { title: p.name || p.identifier, i: rank.get(p.identifier)?.i, on: !!rank.get(p.identifier)?.on, usual: usual(p) });
    for (const s of mine) add(s, { own: true, on: true });
    const title = s => `"${s.label}"`;

    // Twice
    const seen = new Set();
    for (const s of mine) {
        const other = defs.get(s.name).find(d => !d.own && d.on && d.usual && meUsual && me?.on !== false);
        if (seen.has(s.name)) say(...s.whole, 'twice', Tx('{title} is set twice in this text. Only the later one counts.', { title: title(s) }));
        else if (other) say(...s.whole, 'twice', Tx('{title} is set twice, also in "{other}". Only the later one counts.', { title: title(s), other: other.title }));
        seen.add(s.name);
        if (s.kind === 'choice' && !s.choices.includes(s.value)) say(...s.whole, 'choice', Tx('"{s}" is not in the list of {title}.', { s: s.value, title: title(s) }));
        if (s.kind === 'prompts' && me && !fillers(s.name, id, prompts, order).length) say(...s.whole, 'choice', Tx('No prompt below this one sets "{name}", so {title} has nothing to choose.', { name: s.name, title: title(s) }));
    }
    // Lines that make no setting
    if (mine.length < MOST) {
        const good = new Set(mine.map(s => s.whole[0]));
        for (const m of text.matchAll(/\{\{\s*\/\/\s*@setting\b[^{}]*(\}\})?\s*/g)) {
            const at = m.index + m[0].length;
            if (good.has(at)) continue;
            SET.lastIndex = at;
            const why = !m[1] ? Tx("it needs its }} and can't have other { or } in it") : !SET.test(text) ? Tx('{{setvar::name::value}} has to follow right behind it') : Tx('is it a number, choice, switch, text or prompts, and does the value fit?');
            say(m.index, m.index + m[0].trimEnd().length, 'unknown', Tx("The panel doesn't show this setting: {why}", { why }));
        }
    }
    // Used where it isn't set yet
    const setIn = (t, name, before = Infinity) => { for (const m of t.matchAll(SETS)) { if (m.index >= before) return false; if ((m[1] || m[2]).trim() === name) return true; } return false; };
    const elsewhere = new Map();
    const firstSet = new Map();
    for (const m of text.matchAll(SETS)) { const n = (m[1] || m[2]).trim(); if (!firstSet.has(n)) firstSet.set(n, m.index); }
    for (const m of text.matchAll(USES)) {
        const name = (m[1] || m[2]).trim(), from = m.index, end = from + m[0].length, to = text.startsWith('}}', end) ? end + 2 : end, value = m[4]?.trim(), all = defs.get(name);
        if (!all || m[5]) continue;
        const last = all.at(-1);
        if (m[3] && last.kind === 'choice' && !all.some(d => d.choices?.some(c => asWritten(c) === value))) say(from, to, 'choice', Tx('"{value}" is not one of the choices of {title}.', { value, title: title(last) }));
        if (firstSet.get(name) < from) continue;
        if (!elsewhere.has(name)) elsewhere.set(name, me ? others.some(p => { const r = rank.get(p.identifier); return r?.on && r.i < me.i && setIn(p.content, name); }) : all.some(d => !d.own));
        if (elsewhere.get(name)) continue;
        const later = all.find(d => !d.own && d.on), off = all.find(d => !d.own && !d.on);
        if (all.some(d => d.own)) say(from, to, 'order', Tx('{title} is set further down in this text. Move its two lines above this place.', { title: title(last) }));
        else if (later) say(from, to, 'order', Tx('{title} is set in "{later}", which comes later. Move "{later}" above this prompt.', { title: title(later), later: later.title }));
        else if (off) say(from, to, 'off', Tx('{title} is set in "{off}", which is switched off.', { title: title(off), off: off.title }));
    }
    if (engineOff) { const m = new RegExp(`${FLAGS}(?:if\\b|\\.[A-Za-z])|\\{\\{/setvar`, 'i').exec(text); if (m) say(m.index, m.index + m[0].length, 'engine', Tx('This does nothing while SillyTavern\'s "Experimental Macro Engine" is off (User Settings).')); }
    return out;
}
