// The graph of the prompt editor (page/nodestudio.js) on a small stand-in page: what is typed, dragged, repaired and undone is in the
// preset, and nothing of one preset gets into another. The page: small-dom.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './small-dom.mjs';
import * as PG from '../../shared/promptgraph.js';
import * as PE from '../../shared/prompteditor.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const sleep = ms => new Promise(r => setTimeout(r, ms)), groups = {}, studio = {}, editors = [], heard = {};
Object.assign(globalThis, { __stDesktopPromptGraph: PG, __stDesktopPromptEditor: PE });
globalThis.SillyTavern = { getContext: () => ({ eventTypes: { OAI_PRESET_CHANGED_AFTER: 'changed' }, eventSource: { on: (e, f) => { (heard[e] ||= []).push(f); }, removeListener: (e, f) => { heard[e] = heard[e].filter(x => x !== f); } }, chatMetadata: { variables: globalThis.VARS || {} }, name1: 'Me', name2: 'Mira' }) };
globalThis.__stDesktopPlus = {
    studio: async (op, n, s) => (op === 'loadStudio' ? { state: structuredClone(studio[n] || { positions: {}, frames: [] }) } : (studio[n] = structuredClone(s))),
    promptmgr: async (op, n, s) => (op === 'loadGroups' ? { state: structuredClone(groups[n] || { sections: [] }) } : (groups[n] = structuredClone(s))),
};
const kit = globalThis.__stDesktopPageKit = { parts: { ide: { createEditor: async o => { await sleep(5); const e = { v: o.initialText.replace(/\r\n?/g, '\n'), getValue: () => e.v, destroy() { e.dead = true; }, type(t) { e.v = t; o.onChange(t); } }; editors.push(e); return e; } } }, esc: { register() {}, unregister() {} } };
let saves = 0;
const pm = globalThis.__stDesktopPM = { activeCharacter: { id: 100001 }, serviceSettings: {}, getPromptOrderForCharacter() { return this.serviceSettings.prompt_order[0].order; }, saveServiceSettings() { saves++; return new Promise(() => {}); }, render() {}, isPromptDeletionAllowed: p => p.system_prompt === false, isPromptToggleAllowed: p => p.identifier !== 'main' };
const load = (name, prompts) => { globalThis.PRESET = name; pm.serviceSettings = { prompts: prompts.map(([identifier, content, more]) => ({ identifier, name: identifier, role: 'system', content, system_prompt: ['main', 'nsfw', 'jailbreak'].includes(identifier), ...more })), prompt_order: [{ character_id: 100001, order: prompts.map(p => ({ identifier: p[0], enabled: p[3] !== false })) }] }; };
Object.assign(globalThis, { Tx, Nx });
(0, eval)(fs.readFileSync(new URL('../../page/nodestudio.js', import.meta.url), 'utf8'));
const ns = kit.parts.nodestudio; ns.enable({});
const text = id => pm.serviceSettings.prompts.find(p => p.identifier === id)?.content, order = () => pm.getPromptOrderForCharacter().map(o => o.identifier).join(' ');
const sr = () => document.body.childNodes[0].shadowRoot, row = id => sr().querySelector(`.node[data-node-id="${id}"]`), live = () => editors.filter(e => !e.dead).at(-1), button = t => sr().querySelectorAll('.tbtn').find(b => b.textContent === t);
const shown = () => sr().querySelectorAll('.node').map(n => n.dataset.nodeId).join(' '), box = () => sr().querySelector('.frame-box')?.querySelectorAll('.node').map(n => n.dataset.nodeId).join(' ');
const drag = async (id, to, low) => { await row(id).fire('dragstart'); await row(to).fire('drop', { clientY: low ? 90 : 10 }); await sleep(20); };
const base = [['main', 'Main text'], ['a', 'Text A'], ['b', 'Text B'], ['c', 'Text C'], ['chatHistory', '', { marker: true }], ['last', 'Last text']];
const start = async (prompts = base, at, name = 'One') => { ns.close(); await sleep(20); load(name, prompts); await ns.open(at ? { find: at } : {}); await sleep(30); };

test('typed, another prompt at once, and back: nothing old comes over it', async () => {
    await start(base, 'a'); live().type('Text A and a new sentence.'); await row('b').click(); await sleep(30);
    assert.equal(text('a'), 'Text A and a new sentence.'); await row('a').click(); await sleep(30); assert.equal(live().v, 'Text A and a new sentence.');
    await row('b').click(); await sleep(300); assert.equal(text('a'), 'Text A and a new sentence.');
    await row('a').click(); await sleep(30); live().v = 'the last keys'; ns.close(); assert.equal(text('a'), 'the last keys'); // (the editor hadn't told them yet)
});
test('another preset while the graph is open: nothing of the first gets into it', async () => {
    const two = [['main', 'Main of TWO'], ['x', 'X']];
    await start(base, 'main'); live().type('typed in One'); load('Two', two); ns.close(); await sleep(20); assert.equal(text('main'), 'Main of TWO');
    await start(base, 'main'); await ns.toggleMuteNodes(['b']); load('Two', two); for (const f of heard.changed) await f(); await sleep(30);
    assert.equal(await ns.doUndo(), false); assert.deepEqual([shown(), order(), text('main')], ['main x', 'main x', 'Main of TWO']);
    ns.close(); assert.equal(heard.changed.length, 0);
});
test('looked at, or changed elsewhere meanwhile: nothing is written', async () => {
    await start(base, 'a'); pm.serviceSettings.prompts[1].content = 'By the co-pilot'; ns.close(); assert.equal(text('a'), 'By the co-pilot');
    await start([['a', 'line 1\r\nline 2']], 'a'); ns.close(); assert.equal(text('a'), 'line 1\r\nline 2');
});
test('a variable dropped on the open prompt, Undo, Redo: the preset and the editor say the same; typing is one step', async () => {
    const both = () => [text('a'), live().v];
    await start(base, 'a'); await ns.insertVarReference('a', 'local', 'mood'); await sleep(30); assert.deepEqual(both(), Array(2).fill('Text A\n{{getvar::mood}}'));
    await ns.doUndo(); await sleep(30); assert.deepEqual(both(), ['Text A', 'Text A']); await ns.doRedo(); await sleep(30); assert.deepEqual(both(), Array(2).fill('Text A\n{{getvar::mood}}')); await ns.doUndo(); await sleep(30);
    saves = 0; for (let i = 0; i < 50; i++) live().type('x'.repeat(i + 1)); assert.equal(ns.getState().undoLen, 1); assert.equal(saves, 0); await sleep(420); assert.equal(saves, 1);
    await ns.toggleMuteNodes(['b']); await ns.doUndo(); await sleep(30); assert.equal(text('a'), 'x'.repeat(50)); await ns.doUndo(); await sleep(30); assert.deepEqual(both(), ['Text A', 'Text A']);
});
test('the dry run has the texts', async () => {
    await start([...base, ['off', 'NOT THIS', {}, false]]); ns.openDryRunPreview(); const t = sr().querySelector('.dry-body').textContent;
    assert.match(t, /Text A/); assert.match(t, /Last text/); assert.doesNotMatch(t, /NOT THIS/);
});
test('what SillyTavern needs can\'t be taken out; the rest stays in the preset and comes back', async () => {
    await start(base, 'main'); assert.equal(button('Take out'), undefined); assert.equal(await ns.deletePrompt('main'), false); assert.ok(button('On').disabled);
    await row('a').click(); await sleep(20); await button('Take out').click(); await sleep(20); assert.deepEqual([order(), text('a')], ['main b c chatHistory last', 'Text A']);
    await button('+ Prompt').click(); await sr().querySelector('.add-menu').querySelectorAll('.link-item').find(b => b.textContent === 'a').click(); await sleep(20); assert.equal(order(), 'main b c chatHistory last a');
});
test('sections: shown as they are sent, left and joined by dragging, never doubled, gone when the list has none', async () => {
    const S = () => groups.One.sections.map(s => [s.name, s.promptIds.join('')]);
    groups.One = { sections: [{ id: 's1', name: 'Mine', promptIds: ['a', 'b', 'c'] }] }; const six = [['main', 'm'], ['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['e', 'E'], ['chatHistory', '', { marker: true }]];
    await start(six); await drag('b', 'e'); assert.deepEqual([order(), shown(), box(), S()], ['main a c d b e chatHistory', 'main a c d b e chatHistory', 'a c', [['Mine', 'ac']]]);
    await drag('b', 'c'); assert.deepEqual([box(), S()], ['a b c', [['Mine', 'abc']]]); await drag('main', 'chatHistory', true); assert.equal(order(), 'a b c d e chatHistory main');
    await ns.openInspector('a'); for (let i = 0; i < 2; i++) await ns.createFrameFromSelection('New'); await sleep(20); assert.deepEqual(S(), [['Mine', 'bc'], ['New', 'a']]);
    ns.closeInspector(); await row('d').fire('click'); await ns.closeInspector(); await sr().querySelector('.stage').fire('click'); await sleep(10); assert.equal(await ns.createFrameFromSelection('x'), null);
    ns.close(); await sleep(300); groups.One.sections = []; await ns.open(); assert.equal(sr().querySelectorAll('.frame-box').length, 0); await ns.nudgePromptOrder('d', 1); await sleep(300); assert.deepEqual(S(), []);
});
test('a missing part goes where it belongs', async () => {
    await start([...base, ['scenario', '', { marker: true }]]); pm.serviceSettings.prompt_order[0].order.pop(); ns.close(); await ns.open(); await ns.applyProblemRepair('missing:scenario'); assert.equal(order(), 'main a b c scenario chatHistory last');
});
test('no false alarms, and each depth is said', () => {
    const full = [['charDescription', '', { marker: true }], ['scenario', '', { marker: true }], ['personaDescription', '', { marker: true }], ['chatHistory', '', { marker: true }]];
    const model = (ps, vars) => { const g = PG.buildPromptGraph({ prompts: ps.map(([identifier, content, more]) => ({ identifier, name: identifier, content, ...more })), order: ps.map(p => ({ identifier: p[0], enabled: true })), chatVars: vars }), m = PG.buildCalmGraphModel(g, [], { chatVars: vars }); return [PG.analyzeGraphProblems(g, m).map(p => p.id), m]; };
    const mood = [['status', '{{getvar::mood}}'], ...full, ['set', '{{setvar::mood::calm}}']];
    assert.deepEqual(model(mood, { mood: 'x' })[0], []); assert.deepEqual(model(mood)[0], ['rbw:local:mood']);
    assert.deepEqual(model([...full, ['a', 'Continue the scene, no repeats.', { injection_trigger: ['continue'] }], ['b', 'Continue the scene, no repeats.', { injection_trigger: ['swipe'] }]])[0], []);
    assert.deepEqual(model([...full, ['a', '{{description}}', { injection_trigger: ['impersonate'] }]])[0], []); assert.deepEqual(model([...full, ['a', '{{// put {{description}} here}} hi']])[0], []);
    const chat = model([...full, ...[1, 9, 0].map(d => [`d${d}`, 'x', { injection_position: 1, injection_depth: d }])])[1].stages[1].blocks.at(-1);
    assert.deepEqual(chat.items.map(i => [i.node.id, i.badges[0].text]), [['d9', 'at depth 9'], ['d1', 'before your last message'], ['d0', 'at end of chat']]);
});
test('closed and off leave nothing', () => { ns.close(); ns.disable(); assert.deepEqual(Object.entries(winOn).filter(([, v]) => v.length), []); assert.equal(document.body.childNodes.length, 0); });
