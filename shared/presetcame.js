// A preset as it came: what its maker made, so that one's own changes can be told from the maker's (page/presetcame.js keeps
// it in the app's data, never in the preset). SillyTavern completes presets by itself: a field with its usual value is no change.
import { mark } from './promptregex.js';
import { FIRST, bodyOf, versionsIn, withBody, withVersion } from './promptversions.js';

const ROW = ['identifier', 'name', 'system_prompt', 'marker', 'enabled'];
const HINT = 'nemoPromptBody';                          // (NemoPresetExt: where it keeps the text)
const USUAL = { role: 'system', injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: [], forbid_overrides: false };
export const FIXED = new Set(['main', 'nsfw', 'jailbreak', 'enhanceDefinitions', 'worldInfoBefore', 'worldInfoAfter', 'charDescription', 'charPersonality', 'scenario', 'personaDescription', 'dialogueExamples', 'chatHistory']);
// What SillyTavern itself puts into a preset that lacks them.
const STOCK = { main: "Write {{char}}'s next reply in a fictional chat between {{charIfNotGroup}} and {{user}}.", enhanceDefinitions: "If you have more knowledge of {{char}}, add to the character's lore and personality to enhance them but keep the Character Sheet's definitions absolute." };
export const isStock = p => FIXED.has(p?.identifier) && [String(STOCK[p.identifier] ?? ''), ''].includes(String(p.content ?? '').trim());
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);

// ---- Same or not ----
const textOf = v => String(v ?? '').replace(/\r\n?/g, '\n');
export const sameText = (a, b) => textOf(a) === textOf(b);
function plain(v) {
    if (Array.isArray(v)) return `[${v.map(plain).join()}]`;
    if (isObject(v)) return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${plain(v[k])}`).join()}}`;
    return typeof v === 'string' ? JSON.stringify(textOf(v)) : String(v ?? null);
}
// (a number typed into a field of SillyTavern can come back as text)
export const sameValue = (a, b) => a === b || (!isObject(a) && !Array.isArray(a) && !isObject(b) && !Array.isArray(b) && textOf(a) === textOf(b)) || plain(a) === plain(b);
export const fieldsOf = (...prompts) => [...new Set(prompts.flatMap(p => Object.keys(p || {})))].filter(k => k !== 'content' && k !== HINT && !ROW.includes(k));
const usual = (p, k) => { const v = p?.[k]; return v === undefined || v === null || (v === '' && k in USUAL) ? USUAL[k] : v; };
export const sameField = (a, b, k) => sameValue(usual(a, k), usual(b, k));
// The text and how it is sent; not its name, not whether it is on.
export const sameBody = (a, b) => sameText(a?.content, b?.content) && fieldsOf(a, b).every(k => sameField(a, b, k));

// How it came, with every field the other one has: SillyTavern left out what is as usual.
export function fullBody(came, like) {
    const out = { ...came };
    for (const k of fieldsOf(like)) if (out[k] === undefined && k in USUAL) out[k] = Array.isArray(USUAL[k]) ? [...USUAL[k]] : USUAL[k];
    return out;
}

// ---- Reading ----
export function promptsIn(body) {
    const seen = new Set();
    return (Array.isArray(body?.prompts) ? body.prompts : []).filter(p => isObject(p) && p.identifier && !seen.has(p.identifier) && seen.add(p.identifier));
}
// The list as SillyTavern sends it: [{ identifier, enabled }], or null when the preset has none.
export function orderIn(body) {
    const all = (Array.isArray(body?.prompt_order) ? body.prompt_order : []).filter(o => isObject(o) && Array.isArray(o.order)), list = (all.find(o => String(o.character_id) === '100001') || all[0])?.order, seen = new Set();
    return list ? list.filter(e => isObject(e) && e.identifier && !seen.has(e.identifier) && seen.add(e.identifier)) : null;
}

// ---- What belongs to the connection: an update never touches it, and it isn't kept ----
const LINE = new Set(['chat_completion_source', 'group_models', 'sort_models', 'openai_token_limit_parameter', 'show_external_models', 'bypass_status_check', 'reverse_proxy', 'proxy_password']);
export const isConnection = key => LINE.has(key) || /_models?$|_endpoint$|_url$|_password$|_secret(_|$)|_api_key$|_account_id$|proxy|^(custom|azure|vertexai|openrouter|nanogpt)_/.test(key);

// The preset without its connection and without what this app puts into an exported file.
export function cleanBody(body) {
    const out = {};
    for (const [k, v] of Object.entries(isObject(body) ? body : {})) if (!isConnection(k)) out[k] = v;
    if (isObject(out.extensions) && 'st_desktop_preset' in out.extensions) { out.extensions = { ...out.extensions }; delete out.extensions.st_desktop_preset; }
    return JSON.parse(JSON.stringify(out));
}

// ---- Seen last ----
// { prompt id: short mark of its text }
export const marksIn = body => Object.fromEntries(promptsIn(body).filter(p => !p.marker && !isStock(p) && String(p.content ?? '').trim()).map(p => [p.identifier, mark(textOf(p.content))]));
export const alike = (a, b) => { const k = Object.keys(a || {}); return !!b && k.length === Object.keys(b).length && k.every(x => a[x] === b[x]); };
// Another version was put there while nobody looked (another device): so many texts are gone that nobody did it by hand.
export function putAnew(seen, now) {
    const there = new Set(Object.values(now || {})), all = Object.values(seen || {}), gone = all.filter(m => !there.has(m)).length;
    return (gone > 5 && gone > all.length * 0.2) || (gone > 1 && gone === all.length);
}

// All versions of a prompt with their texts, the shown one too; without versions: one, the original.
export function versionsOf(body, p) {
    const rec = p && versionsIn(body?.extensions, [p])[p.identifier];
    if (!rec) return { on: FIRST, list: p ? [{ id: FIRST, name: 'Original', body: bodyOf(p) }] : [] };
    return { on: rec.on, list: rec.list.map(v => ({ ...v, body: v.id === rec.on ? bodyOf(p) : copy(v.body) })) };
}
const copy = x => JSON.parse(JSON.stringify(x));
// { mark: '1' } of every text in a preset, waiting versions too, but not of those in another one: what somebody wrote into it.
export function textMarks(body, but = null) {
    const all = b => new Set(promptsIn(b).filter(p => !p.marker && !isStock(p)).flatMap(p => versionsOf(b, p).list.map(v => textOf(v.body.content))).filter(x => x.trim()).map(mark)), not = but ? all(but) : new Set();
    return Object.fromEntries([...all(body)].filter(m => !not.has(m)).map(m => [m, '1']));
}

// How the preset came, after a file was imported over it. Usually that file. But it can be one's own copy of the preset, also an
// older one: what is one's own in it stays known as one's own. own: marks of the texts the user had in it (textMarks).
export function cameAfter(came, now, next, own = {}) {
    const out = cleanBody(next);
    if (!came || !now || !Array.isArray(out.prompts)) return out;
    const by = b => new Map(promptsIn(b).map(p => [p.identifier, p])), C = by(came), W = by(now), wrote = b => !!String(b?.content ?? '').trim() && Object.hasOwn(own || {}, mark(textOf(b.content)));
    const mine = (n, w, c) => (c && sameBody(n, c) ? false : wrote(n) || (!!w && sameBody(n, w)));
    const done = new Map(), made = new Set(), recs = [];
    let any = false, others = 0, unknown = 0;
    for (const n of promptsIn(out)) {
        const id = n.identifier, c = C.get(id), w = W.get(id);
        if (n.marker) { if (c && w && !sameBody(n, c) && sameBody(n, w)) { done.set(id, copy(c)); any = true; } continue; }
        if (!c && isStock(n)) continue;
        const vN = versionsOf(out, n), vW = versionsOf(now, w), vC = versionsOf(came, c), at = (v, x) => v.list.find(y => y.id === x), list = [];
        let changed = false;
        for (const v of vN.list) {
            const cv = at(vC, v.id), wv = at(vW, v.id);
            // (a version the maker doesn't have: made here, or a second one of the same text)
            if (mine(v.body, wv?.body, cv?.body) || (c && !cv && (wv || vC.list.some(x => sameBody(x.body, v.body))))) { changed = true; if (cv) list.push(copy(cv)); } else list.push(v);
        }
        const named = !!c && !!w && textOf(n.name) !== textOf(c.name) && textOf(n.name) === textOf(w.name);
        if (!changed && !named) { if (!c) unknown++; else if (!sameBody(n, c)) others++; continue; }
        any = true;
        if (!c && !list.length) { made.add(id); recs.push([id, null]); continue; }
        if (!list.length) list.push(...vC.list);
        const on = [vN.on === vW.on && vN.on !== vC.on ? '' : vN.on, vC.on, list[0].id].find(x => list.some(v => v.id === x)), shown = list.find(v => v.id === on).body;
        done.set(id, { ...withBody(n, shown), name: named ? c.name : n.name });
        recs.push([id, list.length > 1 ? { on, list: list.map(v => { const { body, ...more } = v; return v.id === on ? more : v; }) } : null]);
    }
    if (!any && !alike(marksIn(cleanBody(next)), marksIn(now))) return out;
    out.prompts = out.prompts.filter(p => !made.has(p?.identifier)).map(p => done.get(p?.identifier) || p);
    let ext = isObject(out.extensions) ? out.extensions : {};
    for (const [id, rec] of recs) if (rec || versionsIn(ext, promptsIn(next))[id]) ext = withVersion(ext, id, rec);
    // The same release, changed by the user only: also what is missing in it, its order and its switches are as they came
    if (!unknown && others <= C.size * 0.2) {
        const there = new Set(out.prompts.map(p => p?.identifier));
        for (const p of promptsIn(came)) if (!there.has(p.identifier)) { out.prompts.push(copy(p)); const rec = versionsIn(came.extensions, [p])[p.identifier]; if (rec) ext = withVersion(ext, p.identifier, copy(rec)); }
        if (came.prompt_order) out.prompt_order = copy(came.prompt_order);
    } else {
        const list = orderIn(out), on = l => new Map((l || []).map(e => [e.identifier, !!e.enabled])), c = on(orderIn(came)), w = on(orderIn(now));
        for (const e of list || []) if (c.has(e.identifier) && w.has(e.identifier) && c.get(e.identifier) !== w.get(e.identifier) && !!e.enabled === w.get(e.identifier)) e.enabled = c.get(e.identifier);
        for (const o of Array.isArray(out.prompt_order) ? out.prompt_order : []) if (Array.isArray(o?.order)) o.order = o.order.filter(e => !made.has(e?.identifier));
    }
    if (isObject(out.extensions) || Object.keys(ext).length) out.extensions = ext;
    for (const k of Object.keys(came)) if (!['prompts', 'prompt_order', 'extensions'].includes(k) && k in out && k in now && sameValue(out[k], now[k]) && !sameValue(out[k], came[k])) out[k] = came[k];
    return out;
}
