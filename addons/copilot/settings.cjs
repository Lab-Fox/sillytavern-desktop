// Co-pilot: SillyTavern's own settings and those of its extensions (Batch 77). They are found and set through the controls in
// SillyTavern's panels (the app's page function "settings", stsettings.js), so one way serves User Settings, samplers of Text
// Completion, connection options such as Prompt Post-Processing, World Info and every extension that has a panel. The app's guide
// (api.app.guide) adds what a setting does, in everyday words. Values of a chat completion preset go through edit_preset_setting.
'use strict';
const fs = require('fs');
const path = require('path');
const { fail, same, handleOf, written, CHANGED, MAX_TEXT } = require('./apply-util.cjs');
const { SETTINGS: PRESET } = require('./apply-preset.cjs');

const OPS = new Set(['change_setting']);
const MOST = 25, OPTIONS = 25;
const fold = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\-\s]+/g, ' ').trim();
const OLD = 'this app is too old for that: tell the user that they need a newer SillyTavern Desktop';
// Pictures and pages from outside, and how the AI is reached: these never go along with "Apply all"
const ALONE = /^(forbid_external_media|allow_name\w*_|.*(external|remote|auto_?update|allow_?js|function_calling).*)$/i;

async function call(api, args) {
    let r;
    try { r = await api.sillytavern.page('settings', args); } catch (e) { throw new Error(/No page function/.test(e.message) ? OLD : e.message); }
    if (r?.refused) throw new Error(r.refused);
    return r;
}
// What the app's guide says about a control: { '<id>': { name, text, words } }
let guide = null;
function guideOf(api) {
    if (guide) return guide;
    guide = new Map();
    let list = []; try { list = api.app?.guide?.() || []; } catch { /* without it */ }
    for (const g of list) for (const s of g.sel || []) { const id = /^#([\w-]+)$/.exec(s)?.[1]; if (id && !guide.has(id)) guide.set(id, g); }
    return guide;
}
const about = (api, r) => { const g = guideOf(api).get(r.key); return { ...r, name: g?.name || r.en || r.label || r.key, ...(g?.text ? { text: g.text } : r.help ? { text: r.help } : {}), words: (g?.words || []).join(' ') }; };
async function rows(api) { return (await call(api, { op: 'list' })).rows.map(r => about(api, r)); }

// A value as one reads it: the name of a choice, not its number
const said = (r, v) => (r.kind === 'choice' ? r.options?.find(o => o.v === v)?.t || String(v ?? '(none)') : r.kind === 'choices' ? (v?.length ? v.join(', ') : '(none)') : r.kind === 'switch' ? (v ? 'on' : 'off') : v === null ? '(empty)' : String(v));
const short = (t, n) => (String(t).length > n ? `${String(t).slice(0, n)}…` : String(t));

// ---- finding them ----
// Every word must fit somewhere; where it fits best decides the order. Nothing has them all: the ones with most of them.
function search(list, text) {
    const want = [...new Set(fold(text).split(' ').filter(Boolean))], out = [];
    if (!want.length) return list;
    for (const r of list) {
        const key = fold(r.key), name = `${fold(r.name)} ${fold(r.label)} ${fold(r.en)}`, more = `${fold(r.words)} ${fold(r.place)}`, text2 = `${fold(r.text)} ${(r.options || []).slice(0, 60).map(o => fold(o.t)).join(' ')}`;
        let n = 0, hits = 0;
        for (const w of want) { const s = key === fold(text) ? 9 : name.includes(w) ? 5 : key.includes(w) ? 4 : more.includes(w) ? 3 : text2.includes(w) ? 1 : 0; n += s; if (s) hits++; }
        if (hits) out.push([hits, n - (r.off ? 2 : 0), r]);
    }
    const most = Math.max(0, ...out.map(x => x[0]));
    return out.filter(x => x[0] === most).sort((a, b) => b[1] - a[1]).map(x => x[2]);
}
function line(r, { whole = false } = {}) {
    const limits = r.kind === 'number' && (r.min !== null || r.max !== null) ? `, ${r.min ?? '…'} to ${r.max ?? '…'}` : '';
    const opts = r.options?.length ? `\n  choices: ${r.options.slice(0, whole ? 200 : OPTIONS).map(o => (o.v === o.t || r.kind === 'choices' ? o.t : `${JSON.stringify(o.v)} = ${o.t}`)).join('; ')}${r.options.length > (whole ? 200 : OPTIONS) ? `; and ${r.options.length - (whole ? 200 : OPTIONS)} more (give the id as "search" to see them)` : ''}` : '';
    const kind = { switch: 'on/off', number: `number${limits}`, choice: 'one of', choices: 'any of', text: 'text' }[r.kind];
    const held = r.preset && Object.hasOwn(PRESET, r.preset) ? `\n  (part of the chat completion preset: change it with edit_preset_setting, key ${r.preset})` : '';
    return `- ${r.key} [${r.place}] "${r.name}"${r.label && fold(r.label) !== fold(r.name) ? ` (on the page: "${short(r.label, 80)}")` : ''}: ${short(said(r, r.value), whole ? 20000 : 200) || '(empty)'} (${kind})${r.off ? ' (not shown with the connection in use: it may do nothing there)' : ''}${r.text ? `\n  ${short(r.text, whole ? 400 : 180)}` : ''}${opts}${held}`;
}
async function find(api, { search: text = '', place = '' } = {}) {
    const all = await rows(api), places = new Map();
    for (const r of all) places.set(r.place, (places.get(r.place) || 0) + 1);
    const where = [...places].map(([p, n]) => `${p} (${n})`).join('; ');
    if (!String(text).trim() && !String(place).trim()) return `SillyTavern's settings are in: ${where}.\nGive words of the setting's name as "search", or one of these as "place". (Keys, addresses, and the choice of preset, connection, service and theme are left out: the user changes those.)`;
    const inPlace = String(place).trim() ? all.filter(r => fold(r.place).includes(fold(place))) : all;
    if (!inPlace.length) throw new Error(`There is no place "${String(place).slice(0, 60)}". There are: ${where}.`);
    const one = inPlace.find(r => r.key === String(text).trim());
    if (one) return line(about(api, (await call(api, { op: 'get', key: one.key })).row), { whole: true });
    // (what the connection in use doesn't show counts for nothing: named in one line, unless nothing else fits)
    const hits = search(inPlace, text), used = hits.filter(r => !r.off), found = used.length && String(text).trim() ? used : hits.length > 8 && !used.length ? hits.filter(r => r.preset).concat(hits.filter(r => !r.preset)).slice(0, 8) : hits, gone = hits.filter(r => !found.includes(r));
    if (!found.length) return `No setting fits "${String(text).slice(0, 80)}"${place ? ` in ${place}` : ''}. Try another word for it, or look through a place: ${where}.`;
    const parts = found.slice(0, String(text).trim() ? MOST : 80).map(r => [r.key, line(r)]), rest = found.slice(parts.length).map(r => r.key);
    return { head: `${found.length} setting${found.length === 1 ? '' : 's'} (id [place] "name": value now)${gone.length ? `. ${gone.length} more belong to connections that aren't in use: ${gone.slice(0, 12).map(r => r.key).join(', ')}${gone.length > 12 ? ', …' : ''}` : ''}:`, parts, rest, more: left => `(${left.length} more: use more exact words.)` };
}

// ---- the change ----
// What the model wrote → the value the control takes: { value } or { problem }
function valueFor(r, v) {
    const bad = problem => ({ problem: `"${r.name}" ${problem}` });
    if (r.kind === 'switch') {
        const b = typeof v === 'boolean' ? v : { true: true, on: true, 1: true, false: false, off: false, 0: false }[String(v).trim().toLowerCase()];
        return b === undefined ? bad('is a switch: give true or false') : { value: b };
    }
    if (r.kind === 'number') {
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
        if (!Number.isFinite(n)) return bad('must be a number');
        if ((r.min !== null && n < r.min) || (r.max !== null && n > r.max)) return bad(`must be from ${r.min ?? '…'} to ${r.max ?? '…'}`);
        const at = r.step > 0 ? (n - (r.min ?? 0)) / r.step : 0;
        return Math.abs(at - Math.round(at)) > 1e-6 ? bad(`goes in steps of ${r.step}${r.min ? ` from ${r.min}` : ''}`) : { value: n };
    }
    const options = r.options || [], pick = x => options.find(o => o.v === String(x)) || (f => { const same = options.filter(o => fold(o.t) === f); return same.length === 1 ? same[0] : null; })(fold(x));
    const names = () => options.slice(0, 40).map(o => o.t).join('; ');
    if (r.kind === 'choice') { const o = typeof v === 'string' || typeof v === 'number' ? pick(v) : null; return o ? { value: o.v } : bad(`has no choice ${JSON.stringify(v)?.slice(0, 80)}. It has: ${names()}`); }
    if (r.kind === 'choices') {
        const list = Array.isArray(v) ? v : typeof v === 'string' ? (v.trim() ? [v] : []) : null;
        if (!list) return bad('takes a list of its choices');
        // (by their names: the numbers behind them change when one is added)
        const got = list.map(x => options.find(o => fold(o.t) === fold(x))), no = got.findIndex(o => !o);
        return no >= 0 ? bad(`has no choice ${JSON.stringify(list[no])?.slice(0, 80)}. It has: ${names()}`) : { value: options.filter(o => got.includes(o)).map(o => o.t) };
    }
    return typeof v !== 'string' && typeof v !== 'number' ? bad('must be text') : r.line && /[\r\n]/.test(String(v).trim()) ? bad('takes one line, without line breaks') : String(v).length > MAX_TEXT ? bad('is too long') : { value: String(v) };
}
// What else one should know about it, on the card
function noteOf(r) {
    if (r.key === 'custom_prompt_post_processing') return 'It belongs to the connection. With a Connection Profile in use, update the profile to keep it there.';
    if (r.place === 'AI Response Configuration') return 'It counts at once. To keep it in the preset, save the preset.';
    if (r.place === 'API Connections') return 'With a Connection Profile in use, update the profile to keep it there.';
    return '';
}
const get = async (api, id) => { const r = await call(api, { op: 'get', key: String(id) }); return r.missing ? null : about(api, r.row); };

async function currentOf(api, p) {
    let r; try { r = await get(api, p.setting); } catch (e) { return { problem: e.message }; }
    if (!r) return { problem: `there is no setting with the id "${String(p.setting).slice(0, 60)}" that you can change: look it up with find_settings` };
    if (r.preset && Object.hasOwn(PRESET, r.preset)) return { problem: `"${r.name}" is part of the chat completion preset: use edit_preset_setting with the key ${r.preset}` };
    if (r.disabled) return { problem: `"${r.name}" is locked in SillyTavern at the moment` };
    const got = valueFor(r, p.value);
    if (got.problem) return { problem: got.problem };
    if (same(got.value, r.value)) return { problem: `"${r.name}" is ${said(r, r.value).slice(0, 80)} already` };
    const note = noteOf(r);
    return { name: r.name, place: r.place, raw: r.value, to: got.value, current: said(r, r.value), will: said(r, got.value), words: [r.label, r.en, r.words].filter(Boolean).join(' ').slice(0, 400), ...(note ? { note } : {}), ...(r.off ? { off: true } : {}), ...(r.place === 'API Connections' || ALONE.test(r.key) ? { alone: true } : {}) };
}

const relOf = async api => `data/${await handleOf(api)}/settings.json`;
async function put(api, id, value, expect) {
    const r = await call(api, { op: 'set', key: id, value, expect });
    return r;
}
async function apply(api, p) {
    if (!p.shown || !('to' in p.shown)) return fail('This change wasn\'t checked when it was made: ask the co-pilot again.');
    const now = await get(api, p.setting);
    if (!now) return fail('That setting isn\'t there any more (its extension may be switched off).');
    if (!same(now.value, p.shown.raw)) return fail(CHANGED);
    const folder = api.sillytavern.folder(), rel = await relOf(api);
    if (!fs.existsSync(path.join(folder, rel))) return fail('This SillyTavern\'s settings aren\'t in its data folder, so no copy could be kept: nothing was written.');
    const target = { id: p.setting, name: p.shown.name }, journal = await api.changes.record({ folder, kind: 'setting', target, before: { value: p.shown.raw }, after: { value: p.shown.to }, files: [rel] });
    let r = null;
    const done = await written(api, journal, { journal, op: p.op, target, file: rel }, async () => {
        r = await put(api, p.setting, p.shown.to, p.shown.raw);
        if (r.changed) throw new Error(CHANGED);
    }, () => (r.gone || same(r.value, p.shown.to) ? null : `SillyTavern made ${JSON.stringify(r.value)?.slice(0, 80)} of it. Undo puts the old value back.`));
    return !done.ok && r?.changed ? fail(done.error) : done;
}
async function undo(api, change, e, { choice } = {}) {
    if (choice === 'file') return fail('Put back just this setting: settings.json holds every other one too.');
    const id = e.target?.id || change.target.id, now = await get(api, id);
    if (!now) return fail('That setting isn\'t there any more (its extension may be switched off), so it can\'t be put back.');
    if (same(now.value, e.before.value)) return { ok: true, how: 'gone already' };
    if (!same(now.value, e.after.value) && choice !== 'mine') return { conflict: { current: said(now, now.value), before: said(now, e.before.value), after: said(now, e.after.value) } };
    const r = await put(api, id, e.before.value, now.value);
    return r.gone || same(r.value, e.before.value) ? { ok: true, how: 'item' } : fail('SillyTavern didn\'t take the old value.');
}

// ---- extensions ----
async function extensions(api) {
    let r; try { r = await api.sillytavern.page('extensions'); } catch (e) { throw new Error(/No page function/.test(e.message) ? OLD : e.message); }
    if (r.refused) throw new Error(r.refused);
    return r.list.sort((a, b) => a.name.localeCompare(b.name));
}
const isOwn = x => !x.id.startsWith('third-party/');
const row = x => `- "${x.name}" (folder ${x.id.replace(/^third-party\//, '')}${x.version ? `, version ${x.version}` : ''}): ${x.on ? 'on' : 'off'}`;
async function list(api) {
    const all = await extensions(api), added = all.filter(x => !isOwn(x)), own = all.filter(isOwn);
    return [`Extensions the user installed (${added.length}):`, ...(added.length ? added.map(row) : ['- none']), `SillyTavern's own (${own.length}):`, ...own.map(row), '(read_extension_guide: what one does and how it is used. find_settings with its name as "place": its settings.)'].join('\n');
}
// Its README, from the user's disk
async function guideText(api, name) {
    const all = await extensions(api), f = fold(name).replace(/^third party\//, ''), by = k => all.filter(x => fold(k(x)) === f), hit = [by(x => x.id.replace(/^third-party\//, '')), by(x => x.name)].find(l => l.length === 1)?.[0];
    const two = all.filter(x => fold(x.name) === f); if (!hit && two.length > 1) throw new Error(`${two.length} extensions are called that: use the folder (${two.map(x => x.id.replace(/^third-party\//, '')).join(', ')}).`);
    if (!hit) throw new Error(`There is no extension "${String(name).slice(0, 60)}": list_extensions has their names.`);
    const root = api.sillytavern.folder(), folder = hit.id.replace(/^third-party\//, '');
    if (!/^[^\\/:*?"<>|]+$/.test(folder) || /^\.+$/.test(folder)) throw new Error('That extension\'s folder can\'t be read.');
    const dirs = isOwn(hit) ? [path.join(root, 'public', 'scripts', 'extensions', folder)] : [path.join(root, 'data', await handleOf(api).catch(() => 'default-user'), 'extensions', folder), path.join(root, 'public', 'scripts', 'extensions', 'third-party', folder)];
    for (const d of dirs) {
        let files = []; try { files = fs.readdirSync(d); } catch { continue; }
        const readme = files.find(x => /^readme\.(md|txt)$/i.test(x)) || files.find(x => /^readme/i.test(x));
        if (readme && fs.statSync(path.join(d, readme)).isFile()) return { name: hit.name, text: fs.readFileSync(path.join(d, readme), 'utf8').slice(0, 300000) };
    }
    throw new Error(`"${hit.name}" has no guide in its folder. find_settings with "place": "${hit.name}" shows its settings.`);
}

module.exports = { OPS, find, currentOf, apply, undo, extensions, list, guideText, valueFor, search, line, said };
