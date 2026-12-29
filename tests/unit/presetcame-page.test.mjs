// page/presetcame.js with the app's own store and a stand-in for SillyTavern: in which order things happen, and what fails.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as R from '../../shared/presetcame.js';
import * as X from '../../shared/promptregex.js';
import * as O from '../../presetorigins.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const HERE = path.join(import.meta.dirname, '..', '..'), code = fs.readFileSync(path.join(HERE, 'page', 'presetcame.js'), 'utf8').replace("import('/scripts/openai.js')", 'window.oai'), copy = o => JSON.parse(JSON.stringify(o));
const dirs = [], FOLDER = 'F:/x'; after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const T = { OAI_PRESET_IMPORT_READY: 'import', PRESET_RENAMED: 'renamed', PRESET_DELETED: 'deleted', OAI_PRESET_CHANGED_BEFORE: 'before', OAI_PRESET_CHANGED_AFTER: 'after' };
// A page of SillyTavern: choose, save, saveAs, rename, import as it does them
function stand({ old = {}, presets = {}, fail = 0 } = {}) {
    if (!old.dir) { old.dir = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'came-')); dirs.push(old.dir); O.init({ userData: old.dir }); }
    const s = { dir: old.dir, presets: old.presets || copy(presets), sel: '', live: { prompts: [], prompt_order: [], extensions: {} }, fail, ops: [], heard: {} };
    const es = { on: (t, f) => (s.heard[t] ??= []).push(f), removeListener: (t, f) => { s.heard[t] = s.heard[t].filter(x => x !== f); } }, emit = async (t, ...a) => { for (const f of [...(s.heard[t] || [])]) await f(...a); };
    const pm = { getSelectedPresetName: () => s.sel, getCompletionPresetByName: n => s.presets[n], getPresetList: () => ({ preset_names: Object.keys(s.presets) }) };
    const w = { SillyTavern: { getContext: () => ({ mainApi: 'openai', eventSource: es, eventTypes: T, uuidv4: () => crypto.randomUUID(), getPresetManager: () => pm }) }, __stDesktopPageKit: {}, __stDesktopPresetCame: R, __stDesktopPromptRegex: X, setTimeout, clearTimeout, console, crypto, localStorage: { getItem: () => null, removeItem() {} }, requestIdleCallback: f => setTimeout(f, 5),
        __stDesktopPlus: { came: async (op, ...a) => { s.ops.push(op); if (s.fail > 0) { s.fail--; return { error: 'busy' }; } return O[op](FOLDER, ...copy(a)); } } };
    w.window = w; const body = () => copy(s.live); w.oai = Promise.resolve({ oai_settings: s.live, getChatCompletionPreset: body, promptManager: { activeCharacter: { id: 1 }, serviceSettings: s.live, getPromptOrderForCharacter: () => s.live.prompt_order?.[0]?.order || [] } });
    vm.runInContext(code, vm.createContext(Object.assign(w, { Tx, Nx }))); s.kit = w.__stDesktopPageKit; s.came = s.kit.came; s.w = w;
    s.choose = async n => { const before = s.sel; s.sel = n; await emit('before', { presetNameBefore: before }); const b = copy(s.presets[n]); Object.assign(s.live, { prompts: b.prompts, prompt_order: b.prompt_order, extensions: b.extensions || {} }); await emit('after'); };
    s.save = async (n = s.sel) => { s.presets[n] = body(); await s.choose(n); }; s.rename = async n => { const was = s.sel; await s.save(n); delete s.presets[was]; await emit('renamed', { apiId: 'openai', oldName: was, newName: n }); await emit('deleted', { apiId: 'openai', name: was }); };
    s.import = async (n, b) => { const data = copy(b); await emit('import', { data, presetName: n }); s.presets[n] = data; await s.choose(n); };
    s.done = () => s.came.settled(); s.record = n => O.all(FOLDER).presets[n]; s.text = async n => JSON.parse((await O.body(FOLDER, n)).text || 'null')?.prompts.map(p => p.content).join('|');
    s.came.use('test', true); return s;
}
const P = (t, n = 8, ext = {}) => ({ temperature: 1, prompts: Array.from({ length: n }, (_, i) => ({ identifier: `p${i}`, name: `P${i}`, role: 'system', content: `${t}${i}` })), prompt_order: [{ character_id: 100001, order: Array.from({ length: n }, (_, i) => ({ identifier: `p${i}`, enabled: true })) }], extensions: ext });
const all = (t, n = 8) => P(t, n).prompts.map(p => p.content).join('|'), rx = (id, find = id) => ({ id, scriptName: id, findRegex: `/${find}/`, replaceString: '', placement: [2], markdownOnly: true });

test('renamed with many changes that were never saved: the origin goes along, also after a restart', async () => {
    let s = stand(); await s.import('A', P('m')); await s.done(); for (const p of s.live.prompts) p.content = `mine ${p.identifier}`; await s.rename('B'); await s.done();
    assert.equal(await s.text('B'), all('m')); assert.equal(s.record('B').how, 'import'); assert.equal(s.record('A'), undefined);
    s = stand({ old: s, presets: s.presets }); await s.choose('B'); await s.done(); assert.equal(await s.text('B'), all('m')); assert.equal(s.record('B').how, 'import');
});

test('saved under another name after a text and a regex were changed: known there', async () => {
    const s = stand(); await s.import('A', P('m', 8, { regex_scripts: [rx('r1')] })); await s.done(); s.live.prompts[0].content = 'Mine'; s.live.extensions = { ...s.live.extensions, regex_scripts: [rx('r1'), rx('own')] }; await s.save('C'); await s.done();
    assert.equal(s.record('C').how, 'import'); assert.equal(await s.text('C'), all('m')); assert.equal(Object.keys(s.record('C').rx).length, 1);
});

test('no answer from the app: nothing is kept over a good original; later it works', async () => {
    let s = stand(); await s.import('A', P('m')); await s.done(); s.live.prompts[0].content = 'Mine'; await s.save(); await s.done();
    s = stand({ old: s, fail: 1 }); await s.choose('A'); await s.done(); await s.save(); await s.done(); assert.equal(await s.text('A'), all('m')); assert.equal(s.record('A').how, 'import');
    s.fail = 1000; await s.import('A', P('n')); assert.equal(s.presets.A.prompts[0].content, 'n0', 'the import itself goes on'); s.fail = 0;
});

test('a damaged original: kept anew, and it is called what it is', async () => {
    let s = stand(); await s.import('A', P('m')); await s.done(); const d = path.join(s.dir, 'plus', 'origins'); for (const f of fs.readdirSync(d)) fs.writeFileSync(path.join(d, f), '');
    s = stand({ old: s }); await s.choose('A'); await s.done(); assert.equal(await s.came.load('A'), null); s.came.look(); await s.done(); assert.equal(await s.text('A'), all('m')); assert.equal(s.record('A').how, 'seen');
});

test('an older copy of mine imported again: what I wrote then is still mine', async () => {
    const s = stand(); await s.import('A', P('m')); await s.done(); s.live.prompts[0].content = 'Edit one'; await s.save(); await s.done(); const backup = copy(s.presets.A); s.live.prompts[0].content = 'Edit two'; await s.save(); await s.done();
    await s.import('A', backup); await s.done(); assert.equal(await s.text('A'), all('m')); await s.import('A', P('n')); await s.done(); assert.equal(await s.text('A'), all('n'));
});

test('texts NemoPresetExt moves away after us, or never gives: not another version, and the import goes on', async () => {
    const s = stand(), away = new Map(); s.w.NemoColdPrompts = { readBody: async p => away.get(p.nemoPromptBody) }; await s.import('Other', P('x')); await s.done();
    const data = P('m'); (s.heard.import ||= []).push(e => { for (const p of e.data.prompts) { away.set(p.identifier, p.content); p.nemoPromptBody = p.identifier; p.content = ''; } }); await s.import('A', data); await s.done(); await s.choose('Other'); await s.done(); await s.choose('A'); await s.done();
    assert.equal(s.record('A').how, 'import'); assert.equal(await s.text('A'), all('m'));
    s.heard.import.pop(); s.w.NemoColdPrompts = { readBody: () => new Promise(() => {}) }; const cold = P('q'); cold.prompts[0] = { ...cold.prompts[0], content: '', nemoPromptBody: 'z' }; const t = Date.now(); await s.import('Late', cold); assert.ok(Date.now() - t < 20000); assert.ok(s.presets.Late);
});

test('quick: chosen, imported twice, chosen again; off: nothing listens, nothing is asked', async () => {
    const s = stand({ presets: { X: P('x'), Y: P('y') } }); s.choose('X'); s.choose('Y'); await Promise.all([s.import('A', P('a')), s.import('B', P('b'))]); await s.choose('X'); await s.done();
    for (const [n, t] of [['A', 'a'], ['B', 'b'], ['X', 'x']]) assert.equal(await s.text(n), all(t), n);
    s.came.use('test', false); await s.done().catch(() => {}); const n = s.ops.length; assert.equal(Object.values(s.heard).flat().length, 0); await s.choose('Y'); await s.import('C', P('c')); await new Promise(r => setTimeout(r, 40)); assert.equal(s.ops.length, n);
});
