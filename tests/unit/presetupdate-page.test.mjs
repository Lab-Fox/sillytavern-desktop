// page/presetupdate.js: writing an update and going back, with the app's own store, against a stand-in for SillyTavern whose disk
// is like Windows with SillyTavern's server: capitals don't count, dots at the end of a name are dropped.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as C from '../../shared/presetcame.js';
import * as X from '../../shared/promptregex.js';
import * as U from '../../shared/presetupdate.js';
import * as O from '../../presetorigins.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const HERE = path.join(import.meta.dirname, '..', '..'), code = ['presetcame', 'presetupdate'].map(f => fs.readFileSync(path.join(HERE, 'page', `${f}.js`), 'utf8').replace("import('/scripts/openai.js')", 'window.oai')), copy = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), dirs = [], FOLDER = 'F:/x';
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const T = { OAI_PRESET_IMPORT_READY: 'import', PRESET_RENAMED: 'renamed', PRESET_DELETED: 'deleted', OAI_PRESET_CHANGED_BEFORE: 'before', OAI_PRESET_CHANGED_AFTER: 'after' };
const P = (v, n = 8, id = 'p') => ({ temperature: 1, prompts: Array.from({ length: n }, (_, i) => ({ identifier: `${id}${i}`, name: `P${i}`, role: 'system', content: `${v} text number ${i}`, system_prompt: false, marker: false })), prompt_order: [{ character_id: 100001, order: Array.from({ length: n }, (_, i) => ({ identifier: `${id}${i}`, enabled: true })) }], extensions: {} });
const sanitize = n => String(n || '').replace(/[<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200), server = n => String(n || '').replace(/[<>:"/\\|?*]/g, '').replace(/[. ]+$/, ''), key = n => server(n).toLowerCase();

function stand() {
    const dir = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'upd-')); dirs.push(dir); O.init({ userData: dir });
    const s = { dir, list: {}, sel: '', disk: {}, api: 'openai', live: { prompts: [], prompt_order: [], extensions: {} }, fail: {}, heard: {}, said: [], beside: { groups: {}, studio: {}, meta: {}, icon: {} }, profiles: [], events: [], drawn: 0 };
    const es = { on: (t, f) => (s.heard[t] ??= []).push(f), removeListener() {} }, emit = async (t, ...a) => { s.events.push([t, a[0]?.oldName, a[0]?.newName].filter(Boolean).join(' ')); for (const f of [...(s.heard[T[t] || t] || [])]) await f(...a); };
    const pm = { getSelectedPresetName: () => s.sel, getCompletionPresetByName: n => s.list[n], getPresetList: () => ({ preset_names: Object.keys(s.list) }) };
    const w = { SillyTavern: { getContext: () => ({ mainApi: s.api, eventSource: es, eventTypes: T, uuidv4: () => crypto.randomUUID(), getPresetManager: () => pm }) }, __stDesktopPageKit: {}, __stDesktopPresetCame: C, __stDesktopPromptRegex: X, __stDesktopPresetUpdate: U, setTimeout, clearTimeout, console: { ...console, warn() {} }, crypto, structuredClone, TextEncoder, localStorage: { getItem: () => null, removeItem() {} }, requestIdleCallback: f => setTimeout(f, 2),
        __stDesktopPlus: { came: async (op, ...a) => (s.fail[op] ? { error: 'busy' } : O[op](FOLDER, ...copy(a))) } };
    w.window = w; w.oai = Promise.resolve({ oai_settings: s.live, getChatCompletionPreset: () => copy(s.live), promptManager: { activeCharacter: { id: 1 }, serviceSettings: s.live, getPromptOrderForCharacter: () => s.live.prompt_order?.[0]?.order || [] } });
    vm.createContext(Object.assign(w, { Tx, Nx })); for (const c of code) vm.runInContext(c, w);
    const kit = w.__stDesktopPageKit, choose = async n => { const before = s.sel; s.sel = n; await emit('OAI_PRESET_CHANGED_BEFORE', { presetNameBefore: before }); for (const k of Object.keys(s.live)) delete s.live[k]; Object.assign(s.live, { extensions: {} }, copy(s.list[n])); await emit('OAI_PRESET_CHANGED_AFTER'); };
    const store = { loadGroups: n => ({ state: { sections: s.beside.groups[n] || [] } }), saveGroups: (n, x) => { s.beside.groups[n] = x.sections; return {}; }, loadStudio: n => ({ state: { positions: s.beside.studio[n] || {} } }), saveStudio: (n, x) => { s.beside.studio[n] = x.positions; return {}; } };
    const api = {
        sanitize, same: (a, b) => key(a) === key(b), realName: async n => server(n), names: () => Object.keys(s.list), body: n => s.list[n], selected: () => s.sel, internal: f => f(), settle: async () => {}, saved() {}, refresh() {}, drawn: async () => { s.drawn++; }, tell: (text, undo) => s.said.push({ text, undo }),
        async save(name, body, inUse) { if (s.fail.save) throw new Error('Preset could not be saved'); const n = server(name); for (const k of Object.keys(s.disk)) if (key(k) === key(n)) delete s.disk[k]; s.disk[n] = copy(body); s.list[name] = copy(body); if (inUse) await choose(name); },
        async erase(name) { for (const k of Object.keys(s.disk)) if (key(k) === key(name)) delete s.disk[k]; delete s.list[name]; if (s.sel === name) await choose(Object.keys(s.list)[0]); },
        emit: (type, oldName, newName) => emit(type, { apiId: 'openai', oldName, newName }), select: choose, async remove(n) { await api.erase(n); await emit('PRESET_DELETED', { apiId: 'openai', name: n }); delete s.beside.meta[n]; },
        async renamed(a, b) { for (const k of Object.keys(s.beside)) if (a in s.beside[k]) { s.beside[k][b] = s.beside[k][a]; delete s.beside[k][a]; } else if (k === 'meta' || k === 'icon') delete s.beside[k][b]; for (const p of s.profiles) if (p.preset === a) p.preset = b; },
        store: async (part, op, ...a) => store[op](...copy(a)), ready: async () => { if (!s.fail.load) s.loaded = true; return !!s.loaded; }, meta: n => (s.loaded && s.beside.meta[n]) || null, setMeta: async (n, m) => { s.beside.meta[n] = { ...(s.beside.meta[n] || {}), ...m }; }, icon: n => s.beside.icon[n] || null, setIcon: async (n, u) => { if (u) s.beside.icon[n] = u; else delete s.beside.icon[n]; },
        profiles: n => s.profiles.filter(p => p.preset === n).map(p => p.id), setProfiles: (ids, n) => { for (const p of s.profiles) if (ids.includes(p.id)) p.preset = n; },
    };
    kit.came.use('test', true); s.up = kit.presetUpdate(api); s.came = kit.came;
    s.import = async (n, b) => { const data = copy(b); await emit('OAI_PRESET_IMPORT_READY', { data, presetName: n }); s.disk[n] = copy(data); s.list[n] = data; await choose(n); await s.came.settled(); };
    s.choose = async n => { await choose(n); await s.came.settled(); }; s.save = async () => { await api.save(s.sel, s.live, true); await s.came.settled(); };
    s.update = async (target, from, o = {}) => { const p = await s.up.plan(target, from); return s.up.run(p, { to: from.name, choices: p.pre, source: from.source || '', gone: !!from.source, ...o }); };
    s.files = () => Object.keys(s.disk).sort().join('|'); s.names = () => Object.keys(s.list).sort().join('|'); s.last = () => s.said.at(-1); s.undo = async () => { await s.last().undo(); await s.came.settled(); }; s.text = (n, i = 0) => s.disk[n]?.prompts[i]?.content; s.record = n => O.all(FOLDER).presets[n]; s.source = n => ({ name: n, body: s.came.bodyNow(n), source: n });
    return s;
}
// 4.5 with a change of mine, saved
async function mine(s, n = 'Celia 4.5') { await s.import('First', P('first')); await s.import(n, P('old')); s.live.prompts[0].content = 'Mine'; await s.save(); }

test('a file: one preset with the new name, Undo, and forward again; the next update still knows what is mine', async () => {
    const s = stand(); await mine(s); await s.update('Celia 4.5', { name: 'Celia 4.6', body: P('new') }); assert.equal(s.files(), 'Celia 4.6|First'); assert.equal(s.text('Celia 4.6'), 'Mine'); assert.equal(s.text('Celia 4.6', 1), 'new text number 1'); assert.equal(s.sel, 'Celia 4.6');
    const after = copy(s.disk['Celia 4.6']); await s.undo(); assert.equal(s.files(), 'Celia 4.5|First'); assert.equal(s.text('Celia 4.5', 1), 'old text number 1'); await s.undo(); assert.equal(s.files(), 'Celia 4.6|First'); assert.deepEqual(s.disk['Celia 4.6'], after);
    s.live.prompts[1].content = 'Mine too'; await s.save(); await s.update('Celia 4.6', { name: 'Celia 4.7', body: P('third') }); assert.deepEqual([0, 1, 2].map(i => s.text('Celia 4.7', i)), ['Mine', 'Mine too', 'third text number 2']);
});

test('names that are one file on Windows: never deleted', async () => {
    let s = stand(); await mine(s); s.list['celia 4.5'] = P('new'); assert.equal(s.up.imported('celia 4.5'), null, 'the same file is no version before'); await assert.rejects(s.update('Celia 4.5', s.source('celia 4.5'), { to: 'Celia 4.5' }), /two different/); assert.ok(s.disk['Celia 4.5']);
    // the source's name in other capitals
    s = stand(); await mine(s); await s.import('Celia 4.6', P('new')); await s.update('Celia 4.5', s.source('Celia 4.6'), { to: 'celia 4.6' }); assert.equal(s.files(), 'Celia 4.6|First'); assert.equal(s.names(), 'Celia 4.6|First'); assert.equal(s.text('Celia 4.6'), 'Mine');
    // a dot at the end, in use and not
    for (const use of ['Celia 4.5', 'First']) { s = stand(); await mine(s); await s.choose(use); await s.update('Celia 4.5', { name: 'x', body: P('new') }, { to: 'Celia 4.5.' }); assert.equal(s.files(), 'Celia 4.5|First'); assert.equal(s.sel, use); await s.undo(); assert.equal(s.text('Celia 4.5', 1), 'old text number 1'); }
    // only the capitals: the name stays, and so does everything known about it
    s = stand(); await mine(s); await s.update('Celia 4.5', { name: 'x', body: P('new') }, { to: 'CELIA 4.5' }); assert.equal(s.names(), 'Celia 4.5|First'); assert.equal(s.record('Celia 4.5').how, 'import'); assert.equal(s.record('CELIA 4.5'), undefined); await s.undo(); assert.equal(s.text('Celia 4.5', 1), 'old text number 1');
});

test('a name that belongs to another one, is impossible or too long: refused before anything is written', async () => {
    const s = stand(); await mine(s); await s.import('Celia 4.6', P('other')); const was = JSON.stringify(s.disk); for (const [to, why] of [['Celia 4.6.', /already exists/], ['celia 4.6', /already exists/], ['...', /not possible/], ['日'.repeat(100), /too long/]]) await assert.rejects(s.update('Celia 4.5', { name: 'x', body: P('new') }, { to }), why); assert.equal(JSON.stringify(s.disk), was); assert.equal(s.came.beforeName('Celia 4.5'), '');
});

test('it can\'t be saved: nothing is lost, the way back there was is there, the permission for regexes comes back', async () => {
    const s = stand(); await mine(s, 'Celia 4.4'); await s.update('Celia 4.4', { name: 'Celia 4.5', body: P('new') }); const was = JSON.stringify(s.disk); s.fail.save = true; s.events.length = 0; await assert.rejects(s.update('Celia 4.5', { name: 'Celia 4.6', body: P('newer') }), /could not be saved/); s.fail.save = false; assert.equal(JSON.stringify(s.disk), was); assert.equal(s.came.beforeName('Celia 4.5'), 'Celia 4.4');
    assert.deepEqual(s.events.filter(e => /RENAMED/.test(e)), ['PRESET_RENAMED_BEFORE Celia 4.5 Celia 4.6', 'PRESET_RENAMED_BEFORE Celia 4.6 Celia 4.5']);
    await s.up.back('Celia 4.5'); assert.equal(s.text('Celia 4.4', 1), 'old text number 1');
});

test('the app can\'t keep it: nothing is written, not at the update and not on the way back', async () => {
    const s = stand(); await mine(s); s.fail.before = true; await assert.rejects(s.update('Celia 4.5', { name: 'Celia 4.6', body: P('new') }), /could not be kept/); assert.equal(s.files(), 'Celia 4.5|First'); s.fail.before = false; await s.update('Celia 4.5', { name: 'Celia 4.6', body: P('new') });
    s.live.prompts[2].content = 'Written after the update'; await s.save(); s.fail.hold = true; await s.undo(); assert.equal(s.files(), 'Celia 4.6|First'); assert.equal(s.text('Celia 4.6', 2), 'Written after the update'); assert.match(s.last().text, /could not be kept/); s.fail.hold = false; s.fail.save = true; await s.up.back('Celia 4.6'); assert.match(s.last().text, /did not work/); s.fail.save = false; assert.equal(s.text('Celia 4.6', 2), 'Written after the update');
    await s.up.back('Celia 4.6'); assert.equal(s.text('Celia 4.5', 2), 'old text number 2'); await s.undo(); assert.equal(s.text('Celia 4.6', 2), 'Written after the update');
});

test('what was not saved counts, also while text completion is in use', async () => {
    const s = stand(); await mine(s); s.live.prompts[3].content = 'Not saved'; s.api = 'textgenerationwebui'; await s.update('Celia 4.5', { name: 'Celia 4.6', body: P('new') }); assert.equal(s.text('Celia 4.6', 3), 'Not saved'); await s.undo(); assert.equal(s.text('Celia 4.5', 3), 'Not saved');
});

test('two installed ones: what each has beside it comes along, and Undo gives both back as they were', async () => {
    const s = stand(); await mine(s); await s.import('Celia 4.6', P('new')); s.live.prompts[4].content = 'Mine in the new one'; await s.save();
    Object.assign(s.beside, { groups: { 'Celia 4.6': [{ id: 's', name: 'S', promptIds: ['p1'] }] }, studio: { 'Celia 4.6': { p1: { x: 1 } } }, meta: { 'Celia 4.6': { star: true, note: 'N', folder: 'f1' } }, icon: { 'Celia 4.6': 'data:x' } }); s.profiles = [{ id: 'one', preset: 'Celia 4.5' }, { id: 'two', preset: 'Celia 4.6' }]; const was = copy(s.beside), disk = copy(s.disk);
    await s.update('Celia 4.5', s.source('Celia 4.6')); assert.equal(s.files(), 'Celia 4.6|First'); assert.equal(s.text('Celia 4.6'), 'Mine'); assert.equal(s.text('Celia 4.6', 4), 'Mine in the new one'); assert.equal(s.beside.groups['Celia 4.6'][0].name, 'S'); assert.deepEqual(s.beside.studio['Celia 4.6'], { p1: { x: 1 } }); assert.deepEqual([s.beside.meta['Celia 4.6'].star, s.beside.meta['Celia 4.6'].note, s.beside.icon['Celia 4.6']], [true, 'N', 'data:x']); assert.deepEqual(s.profiles.map(p => p.preset), ['Celia 4.6', 'Celia 4.6']); assert.ok(s.drawn > 0);
    await s.undo(); assert.deepEqual(s.disk, disk); assert.deepEqual(s.profiles.map(p => p.preset), ['Celia 4.5', 'Celia 4.6']); assert.equal(s.beside.groups['Celia 4.6'][0].name, 'S'); assert.deepEqual({ ...s.beside.meta['Celia 4.6'] }, was.meta['Celia 4.6']); assert.equal(s.beside.meta['Celia 4.5'].star, false); assert.equal(s.beside.icon['Celia 4.5'], undefined); assert.equal(s.beside.icon['Celia 4.6'], 'data:x');
    // what I wrote in the new one is still mine at the next update
    await s.update('Celia 4.5', s.source('Celia 4.6')); await s.update('Celia 4.6', { name: 'Celia 4.7', body: P('third') }); assert.equal(s.text('Celia 4.7', 4), 'Mine in the new one'); assert.equal(s.text('Celia 4.7', 5), 'third text number 5');
});

test('star, note and folder nobody has read yet: they stay, also when they can\'t be read', async () => {
    for (const fail of [false, true]) { const s = stand(); s.fail.load = fail; await mine(s); s.beside.meta['Celia 4.5'] = { star: true, note: 'Mine', folder: 'f' }; await s.update('Celia 4.5', { name: 'Celia 4.6', body: P('new') }); assert.deepEqual({ ...s.beside.meta['Celia 4.6'] }, { star: true, note: 'Mine', folder: 'f' }); await s.undo(); assert.deepEqual({ ...s.beside.meta['Celia 4.5'] }, { star: true, note: 'Mine', folder: 'f' }); }
});

test('the one in use goes into another one: that one is in use then', async () => {
    const s = stand(); await mine(s, 'Celia'); await s.import('Celia new', P('new')); await s.update('Celia', s.source('Celia new'), { to: 'Celia' }); assert.equal(s.files(), 'Celia|First'); assert.equal(s.sel, 'Celia'); assert.equal(s.live.prompts[0].content, 'Mine');
});

test('a prompt I took out of the old one but wrote into in the new one comes along', async () => {
    const s = stand(); await s.import('First', P('first')); await s.import('Celia 4.5', P('old')); s.live.prompts.splice(5, 1); s.live.prompt_order[0].order.splice(5, 1); await s.save(); await s.import('Celia 4.6', P('new')); s.live.prompts[5].content = 'My text in the new one'; await s.save(); await s.update('Celia 4.5', s.source('Celia 4.6')); assert.ok(s.disk['Celia 4.6'].prompts.some(p => p.content === 'My text in the new one'));
});

test('changed since the window was opened: said, nothing is written; two at once: the second one waits its turn', async () => {
    const s = stand(); await mine(s); const p = await s.up.plan('Celia 4.5', { name: 'Celia 4.6', body: P('new') }); s.live.prompts[1].content = 'Later'; await assert.rejects(s.up.run(p, { to: 'Celia 4.6' }), /changed since/); assert.equal(s.files(), 'Celia 4.5|First');
    const q = await s.up.plan('Celia 4.5', { name: 'Celia 4.6', body: P('new') }), r = await Promise.allSettled([s.up.run(q, { to: 'Celia 4.6' }), s.up.run(q, { to: 'Celia 4.6' })]); assert.deepEqual(r.map(x => x.status), ['fulfilled', 'rejected']); assert.equal(s.text('Celia 4.6', 1), 'Later');
});

test('a name with two spaces stays as it is', async () => {
    const s = stand(); await mine(s, 'My  preset'); await s.update('My  preset', { name: 'x', body: P('new') }, { to: 'My preset' }); assert.equal(s.files(), 'First|My  preset');
});
