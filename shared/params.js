// Extra parameters by the model (Batch 31): sets with a name, { body, without, headers } as YAML, tied to models. SillyTavern keeps one text
// for each service, whatever the model. The page (page/params.js) puts the right set into SillyTavern's own field, so its window
// always shows what is sent. Without a page, for the unit tests; the YAML library comes from the page.
import { Tx } from './say.js';
export const KEY = 'st_desktop_params';
const FIELDS = ['include_body', 'exclude_body', 'include_headers'];
const str = v => (typeof v === 'string' ? v : '');
const low = v => str(v).trim().toLowerCase();
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

// ---- Texts ----
export const texts = v => Object.fromEntries(FIELDS.map(k => [k, str(v?.[k])]));
export const empty = v => !FIELDS.some(k => str(v?.[k]).trim());
// A short mark of three texts, to know them again. (cyrb53; it can't be turned back into the text)
export function print(v) {
    const s = FIELDS.map(k => str(v?.[k]).trim()).join('\u0000');
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// ---- What is kept ----
// sets: [{ id, name, source ('' = every service), ties: [{ is: 'glm-5.4' } | { from: 'glm-' }], include_body, exclude_body, include_headers, prints }]
// off: [{ source, is }] "None" for a model that would get one. wrote: { source: { id, print } } what we put into the field last.
// own: { source: { print, model, profile, field } } what stands there and isn't ours (field: its text, when it was typed)
const cleanTie = t => (low(t?.is) ? { is: str(t.is).trim().slice(0, 200) } : low(t?.from) ? { from: str(t.from).trim().slice(0, 200) } : null);
const sameTie = (a, b) => low(a.is) === low(b.is) && low(a.from) === low(b.from);
export function cleanSet(s) {
    if (!isMap(s) || !str(s.id)) return null;
    const ties = [];
    for (const t of Array.isArray(s.ties) ? s.ties : []) { const c = cleanTie(t); if (c && !ties.some(x => sameTie(x, c))) ties.push(c); }
    return { id: s.id, name: str(s.name).trim().slice(0, 80) || 'No name', source: str(s.source), ties, ...texts(s), prints: (Array.isArray(s.prints) ? s.prints : []).filter(p => typeof p === 'string').slice(-40) };
}
export function clean(raw) {
    const map = o => Object.fromEntries(Object.entries(isMap(o) ? o : {}).filter(([, v]) => isMap(v)));
    return { v: 1, sets: (Array.isArray(raw?.sets) ? raw.sets : []).map(cleanSet).filter(Boolean), off: (Array.isArray(raw?.off) ? raw.off : []).filter(o => low(o?.is)).map(o => ({ source: str(o.source), is: str(o.is) })), wrote: map(raw?.wrote), own: map(raw?.own) };
}
export const isUsed = d => !!(d.sets.length || d.off.length || Object.keys(d.wrote).length || Object.keys(d.own).length);

// ---- Which set belongs to a model ----
// "z-ai/glm-5.4" begins with "glm-" too: the maker in front doesn't count
export const begins = (model, from) => low(model).startsWith(low(from)) || low(model).split('/').pop().startsWith(low(from));
// The model itself wins over a beginning, the longer beginning over the shorter, a set for this service over one for all.
export function find(d, source, model, { off = true } = {}) {
    if (!low(model) || (off && d.off.some(o => o.source === source && low(o.is) === low(model)))) return null;
    let best = null;
    for (const set of d.sets) {
        if (set.source && set.source !== source) continue;
        for (const tie of set.ties) {
            if (tie.is ? low(tie.is) !== low(model) : !begins(model, tie.from)) continue;
            const rank = (tie.is ? 10000 : low(tie.from).length * 2) + (set.source ? 1 : 0);
            if (!best || rank > best.rank) best = { set, tie, rank };
        }
    }
    return best && { set: best.set, tie: best.tie };
}
// Whose text is it? A set, as it is now or as it once stood in a field or in a connection profile.
export function ownerOf(d, source, field) {
    if (empty(field)) return null;
    const p = print(field), last = d.wrote[source];
    return (last?.print === p && d.sets.find(s => s.id === last.id)) || d.sets.find(s => print(s) === p) || d.sets.find(s => s.prints.includes(p)) || null;
}
const known = (d, source, field) => !!ownerOf(d, source, field) || (!empty(field) && d.wrote[source]?.print === print(field)); // (or of a set that is deleted)

// What has to stand in SillyTavern's field now. Changes d. Gives { write: texts or null (leave it), by: 'set' | 'own' | 'profile' | '', set, tie }
// loaded: a connection was chosen just now: { name, own: its own parameters or null }
export function decide(d, { source, model, field, loaded = null, id = '' }) {
    if (!low(model)) return { write: null, by: '' };
    const has = d.own[source];
    // (typed, and a connection without parameters took it away)
    if (loaded && empty(field) && has && !has.profile && !empty(has.field)) keep(d, { source, model: has.model, field: has.field, id });
    const want = find(d, source, model);
    const put = () => {
        delete d.own[source];
        if (!want) { delete d.wrote[source]; return { write: empty(field) ? null : texts({}), by: '' }; }
        d.wrote[source] = { id: want.set.id, print: print(want.set) };
        return { write: FIELDS.every(k => str(field?.[k]) === want.set[k]) ? null : texts(want.set), by: 'set', ...want };
    };
    if (empty(field) || known(d, source, field)) return put();
    // Not ours: written in SillyTavern's window, or it came with a connection
    const p = print(field);
    if (loaded?.own && print(loaded.own) === p) { d.own[source] = { print: p, model, profile: loaded.name }; return { write: null, by: 'profile', profile: loaded.name }; }
    if (has?.print !== p) { d.own[source] = { print: p, model, field: texts(field) }; return { write: null, by: 'own' }; }
    // (left there by the connection before: it is kept in that one)
    if (loaded && has.profile && has.profile !== loaded.name) return put();
    if (low(has.model) === low(model) || !want) return { write: null, by: has.profile ? 'profile' : 'own', profile: has.profile };
    // Another model, with a set of its own. What was typed for the one before stays with that one.
    if (!has.profile) keep(d, { source, model: has.model, field, id });
    return put();
}
// The list: a set (or '' for none) for this model from now on.
export function pick(d, source, model, id) {
    const set = d.sets.find(s => s.id === id), here = o => o.source === source && low(o.is) === low(model);
    d.off = d.off.filter(o => !here(o));
    if (find(d, source, model)?.set.id === (set?.id ?? undefined)) return;
    // (a set for every service loses it only to another one for every service: find() takes this service's own first, and "off" counts here alone)
    for (const s of d.sets) if (s.source ? s.source === source : set && !set.source) s.ties = s.ties.filter(t => low(t.is) !== low(model));
    const now = find(d, source, model);
    if (set) { if (now?.set.id !== set.id) set.ties.push({ is: model }); } else if (now) d.off.push({ source, is: model });
}
export function freeName(d, name) {
    const taken = new Set(d.sets.map(s => low(s.name))); let n = name, i = 2;
    while (taken.has(low(n))) n = `${name} ${i++}`;
    return n;
}
// The models a search finds: every word of it stands somewhere in the name, whatever stands between ("glm 5.4" finds
// z-ai/glm-5.4). Names that begin with it first, else in the order of the list.
const plain = v => low(v).replace(/[^\p{L}\p{N}.]+/gu, ' ').trim();
export function search(models, text) {
    const words = plain(text).split(' ').filter(Boolean); if (!words.length) return [...models];
    const all = models.map(m => [m, plain(m)]).filter(([, p]) => words.every(w => p.includes(w))), first = words.join(' ');
    const rank = ([m, p]) => (plain(shortName(m)) === first || p === first ? 0 : plain(shortName(m)).startsWith(first) || p.startsWith(first) ? 1 : 2);
    return all.map(x => [rank(x), x[0]]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
export const shortName = model => str(model).split('/').pop();
// Written in SillyTavern's window: a set for that model. The same text is never kept twice.
export function keep(d, { source, model, field, id }) {
    const p = print(field), there = d.sets.find(s => print(s) === p && (!s.source || s.source === source));
    if (there) { if (low(model) && !find(d, source, model)) there.ties.push({ is: model }); return there; }
    const free = !d.sets.some(s => (!s.source || s.source === source) && s.ties.some(t => low(t.is) === low(model)));
    const set = { id, name: freeName(d, shortName(model) || 'Mine'), source, ties: free && low(model) ? [{ is: model }] : [], ...texts(field), prints: [] };
    d.sets.push(set);
    return set;
}
// A copy of a set stands in a connection profile now: it is known again after the set was changed.
export function remember(d, field) {
    if (empty(field)) return false;
    const p = print(field), s = d.sets.find(x => print(x) === p);
    if (!s || s.prints.includes(p)) return false;
    s.prints = [...s.prints, p].slice(-40);
    return true;
}
// Extensions can ask another model of the same service in the background. SillyTavern then sends what stands in the field, which is
// the set of the model in the chat. filled: the field as it is sent. Gives what to send, undefined: as it is
export function guard(d, { source, model, params, filled }) {
    if (!isMap(params) || empty(params) || print(params) !== print(filled)) return undefined;
    const id = d.wrote[source]?.id, right = find(d, source, model)?.set;
    if (!id || !low(model) || right?.id === id) return undefined;
    return right ? texts(right) : null;
}

// ---- YAML ----
// { value, error } error: { line, says }
export function read(yaml, text) {
    if (!str(text).trim()) return { value: undefined, error: null };
    try { return { value: yaml.parse(text), error: null }; } catch (e) { return { value: undefined, error: { line: Number(e?.linePos?.[0]?.line) || 0 } }; }
}
export function bodyError(yaml, text) {
    const { value, error } = read(yaml, text);
    if (error) return error;
    if (value === undefined || value === null || isMap(value) || (Array.isArray(value) && value.every(isMap))) return null;
    return { line: 0 };
}
// "true" in quotes is a word for YAML, and it is sent as a word.
const QUOTED = /^(\s*(?:- )?[\w."'-]+\s*:\s*)(["'])(true|false|-?\d+(?:\.\d+)?)\2(?=\s*(?:#.*)?$)/i;
export const quoted = text => str(text).split('\n').map((l, i) => { const m = QUOTED.exec(l); return m && { line: i + 1, value: m[3], word: /^[tf]/i.test(m[3]) }; }).filter(Boolean);
export const unquote = text => str(text).split('\n').map(l => l.replace(QUOTED, (_, a, q, v) => a + (/^[tf]/i.test(v) ? v.toLowerCase() : v))).join('\n');

// Taken out: names, one after the other
export function names(yaml, text) {
    const { value } = read(yaml, text);
    return (Array.isArray(value) ? value : isMap(value) ? Object.keys(value) : typeof value === 'string' ? [value] : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
}
export const nameList = line => { const l = [...new Set(str(line).split(/[,\n]/).map(x => x.trim().replace(/^-\s+/, '')).filter(Boolean))]; return l.map(x => `- ${/^[\w.-]+$/.test(x) && !/^[-.\d]|^(?:true|false|null|yes|no|on|off)$/i.test(x) ? x : JSON.stringify(x)}`).join('\n'); };

// The fields of a text: [{ path: ['thinking', 'type'], value, kind: 'switch' | 'number' | 'word' | 'other' }], null: it can't be shown as fields
export function fields(yaml, text) {
    const { value, error } = read(yaml, text), out = [];
    if (error || (value !== undefined && value !== null && !isMap(value))) return null;
    const walk = (o, path) => {
        for (const [k, v] of Object.entries(o)) {
            const p = [...path, k];
            if (isMap(v) && Object.keys(v).length) walk(v, p);
            else out.push({ path: p, value: v, kind: typeof v === 'boolean' ? 'switch' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'word' : 'other' });
        }
    };
    walk(value || {}, []);
    return out;
}
// One field changed (value undefined: taken away). Remarks and everything else in the text stay.
export function setField(yaml, text, path, value) {
    let doc = yaml.parseDocument(str(text));
    if (doc.errors?.length) return text;
    if (!isMap(doc.toJS())) doc = new yaml.Document({});
    if (value === undefined) {
        doc.deleteIn(path);
        for (let p = path.slice(0, -1); p.length && isMap(doc.getIn(p)?.toJSON?.()) && !Object.keys(doc.getIn(p).toJSON()).length; p = p.slice(0, -1)) doc.deleteIn(p);
    } else {
        // (something else stands where a group has to be)
        for (let i = 1; i < path.length; i++) { const at = path.slice(0, i); if (doc.hasIn(at) && !isMap(doc.getIn(at)?.toJSON?.())) doc.deleteIn(at); }
        if (doc.hasIn(path)) doc.deleteIn(path);
        doc.setIn(path, value);
    }
    const js = doc.toJS();
    return isMap(js) && Object.keys(js).length ? String(doc).trimEnd() : '';
}

// ---- The usual ones ----
// Names and values from the makers' documents, 2026-12-25: docs.z.ai (chat-completion, thinking-mode), docs.nano-gpt.com (chat-completion,
// extended-thinking), api-docs.deepseek.com, platform.kimi.ai (models-overview), openrouter.ai/docs (parameters, reasoning-tokens).
const ROUTERS = ['nanogpt', 'openrouter'], EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
export const USUAL = [
    { path: 'thinking.type', name: Tx('Thinking'), values: ['enabled', 'disabled'], first: 'enabled', model: /glm|deepseek|kimi|minimax/i },
    { path: 'thinking.clear_thinking', name: Tx('Forget earlier thoughts'), first: false, model: /glm/i },
    { path: 'reasoning_effort', name: Tx('Thinking effort'), values: EFFORTS, first: 'high' },
    { path: 'reasoning.exclude', name: Tx('Leave the thoughts out of the reply'), first: true, sources: ROUTERS },
    { path: 'chat_template_kwargs.enable_thinking', name: Tx('Thinking (own server)'), first: true, sources: ['custom'] },
    { path: 'do_sample', name: Tx('Sampling'), first: true, model: /glm/i },
    { path: 'top_k', name: Tx('Top K'), first: 40 }, { path: 'min_p', name: Tx('Min P'), first: 0.05 }, { path: 'top_a', name: Tx('Top A'), first: 0, sources: [...ROUTERS, 'custom'] },
    { path: 'repetition_penalty', name: Tx('Repetition penalty'), first: 1.05 }, { path: 'seed', name: Tx('Seed'), first: 1 },
];
export const usualFor = (source, model) => USUAL.filter(u => (!u.sources || u.sources.includes(source)) && (!u.model || u.model.test(str(model))));
export const usualOf = path => USUAL.find(u => u.path === path.join('.')) || null;
// What a maker says about a value. '' when nothing is known
export function note(model, path, value) {
    const at = path.join('.'), m = shortName(model);
    if (at === 'thinking.type' && value === 'disabled' && /^glm-5\.[34]/i.test(m)) return Tx('GLM-5.3 and 5.4 always think and refuse this.');
    if (at === 'reasoning_effort' && /^glm-5\.[34]/i.test(m) && !['low', 'high', 'max'].includes(value)) return Tx('GLM-5.3 and 5.4 know low, high and max.');
    return '';
}
// A value as somebody typed it, for a field without a known kind
export function typed(text) {
    const t = str(text).trim();
    if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
    return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}

// ---- What is sent ----
const SAMPLING = ['model', 'temperature', 'max_tokens', 'max_completion_tokens', 'presence_penalty', 'frequency_penalty', 'top_p', 'top_k', 'min_p', 'top_a', 'repetition_penalty', 'seed'];
const COMMON = ['nanogpt', 'openrouter', 'custom', 'openai', 'groq', 'fireworks']; // (their requests are put together from the same names)
const NANOGPT_EFFORT = { min: 'none', low: 'minimal', medium: 'low', high: 'medium', max: 'high' };
const ONLY_ROUTERS = ['min_p', 'top_a', 'repetition_penalty'];
// data: what SillyTavern's page hands to its server. null: this service has names of its own
export function baseOf(data) {
    const source = str(data?.chat_completion_source);
    if (!COMMON.includes(source)) return null;
    const out = {};
    for (const k of SAMPLING) if (data[k] !== undefined && data[k] !== null && (!ONLY_ROUTERS.includes(k) || ROUTERS.includes(source))) out[k] = data[k];
    const effort = data.reasoning_effort && (source === 'nanogpt' ? NANOGPT_EFFORT[data.reasoning_effort] : source === 'openrouter' ? data.reasoning_effort : '');
    if (effort) out.reasoning = { effort };
    return out;
}
// The way SillyTavern's server does it (src/additional-parameters.js): first what is added, then what is taken out.
// Gives [{ name, value, how: '' | 'added' | 'changed' | 'out', was }]
export function sent(yaml, base, set) {
    const flat = (o, at = '', out = new Map()) => { for (const [k, v] of Object.entries(o || {})) { const p = at ? `${at}.${k}` : k; if (isMap(v) && Object.keys(v).length) flat(v, p, out); else out.set(p, v); } return out; };
    const body = structuredClone(base || {}), before = flat(base), { value } = read(yaml, set.include_body);
    const merge = (to, from) => { for (const [k, v] of Object.entries(from)) { if (['__proto__', 'constructor', 'prototype'].includes(k)) continue; if (isMap(v) && isMap(to[k])) merge(to[k], v); else to[k] = isMap(v) || Array.isArray(v) ? structuredClone(v) : v; } };
    for (const v of (Array.isArray(value) ? value : [value]).filter(isMap)) merge(body, v);
    const full = flat(body), out = names(yaml, set.exclude_body);
    for (const n of out) { if (Object.hasOwn(body, n)) { delete body[n]; continue; } const p = n.split('.'), last = p.pop(); let o = body; for (const k of p) o = isMap(o) && Object.hasOwn(o, k) ? o[k] : null; if (isMap(o)) delete o[last]; }
    const after = flat(body), rows = [];
    for (const [k, v] of full) {
        const same = before.has(k) && JSON.stringify(before.get(k)) === JSON.stringify(v);
        rows.push({ name: k, value: v, how: !after.has(k) ? 'out' : same ? '' : before.has(k) ? 'changed' : 'added', ...(before.has(k) && !same ? { was: before.get(k) } : {}) });
    }
    return rows;
}

// ---- As a file ----
export const FILE_KIND = 'st-desktop-extra-parameters';
export const fileName = name => `${str(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '') || 'parameters'}.json`;
// (headers can hold keys: they never leave)
export const toFile = set => JSON.stringify({ kind: FILE_KIND, v: 1, sets: [{ name: set.name, source: set.source, ties: set.ties, include_body: set.include_body, exclude_body: set.exclude_body }] }, null, 2);
// Gives the new sets, null: not such a file. A model that has a set keeps it.
export function fromFile(d, text, newId) {
    let raw; try { raw = JSON.parse(text); } catch { return null; }
    if (raw?.kind !== FILE_KIND || !Array.isArray(raw.sets)) return null;
    const out = [];
    for (const r of raw.sets.slice(0, 50)) {
        const s = cleanSet({ ...r, include_headers: '', prints: [], id: newId() });
        if (!s || empty(s)) continue;
        s.ties = s.ties.filter(t => !d.sets.some(x => (!x.source || !s.source || x.source === s.source) && x.ties.some(y => sameTie(y, t))));
        s.name = freeName(d, s.name); d.sets.push(s); out.push(s);
    }
    return out.length ? out : null;
}
