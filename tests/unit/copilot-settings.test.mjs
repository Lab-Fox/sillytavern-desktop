// Settings of SillyTavern and its extensions (addons/copilot/settings.cjs, Batch 77), with a made-up page: what is found, which values
// are taken, that a change is checked, kept in the journal and taken back, and what the model is told of the setup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), S = require('../../addons/copilot/settings.cjs'), guard = require('../../addons/copilot/guard.cjs'), prompt = require('../../addons/copilot/prompt.cjs'), protocol = require('../../addons/copilot/protocol.cjs');

const ROWS = () => [
    { key: 'custom_prompt_post_processing', kind: 'choice', label: 'Prompt Post-Processing', place: 'API Connections', value: '', options: [{ v: '', t: 'None' }, { v: 'semi_tools', t: 'Semi-strict (alternating roles; with tools)' }, { v: 'strict', t: 'Strict (user first, alternating roles; no tools)' }] },
    { key: 'temp_openai', kind: 'number', label: 'Temperature', place: 'AI Response Configuration', value: 1, min: 0, max: 2, step: 0.01, preset: 'temperature' },
    { key: 'temp_textgenerationwebui', kind: 'number', label: 'Temperature', place: 'AI Response Configuration', value: 1, min: 0, max: 5, step: 0.01, off: true },
    { key: 'auto_scroll_chat_to_bottom', kind: 'switch', label: 'チャットを自動スクロール', en: 'Auto-scroll Chat', place: 'User Settings', value: true },
    { key: 'world_info', kind: 'choices', label: 'Active World(s) for all chats', place: 'World Info', value: ['Harbor'], options: [{ v: '0', t: 'Harbor' }, { v: '1', t: 'Marsh' }] },
    { key: 'forbid_external_media', kind: 'switch', label: 'Forbid External Media', place: 'User Settings', value: true },
    { key: 'my_ext_size', kind: 'number', label: 'Size', place: 'Extensions > My Ext', value: 4, min: 1, max: 9, step: 1 },
];
function world() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-')), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); }, rows = ROWS(), journal = new Map(), w = { root, rows, journal, takes: null };
    put('data/default-user/settings.json', '{}'); put('data/default-user/extensions/My-Ext/README.md', '# My Ext\n\nClick the anchor to start.\n'); put('public/scripts/extensions/quick-reply/manifest.json', '{"display_name":"Quick Reply"}');
    w.api = { app: { guide: () => [{ sel: ['#auto_scroll_chat_to_bottom'], name: 'Follow the reply', text: 'Scrolls down while a reply is written.', words: ['scroll follow bottom'] }] },
        changes: { record: async x => { const id = `j${journal.size}`; journal.set(id, x); return id; }, finish: async () => {}, get: id => journal.get(id) },
        sillytavern: { folder: () => root, request: async () => ({ handle: 'default-user' }), page: async (n, a) => {
            if (n === 'extensions') return { list: [{ id: 'third-party/My-Ext', name: 'My Ext', version: '1.2', on: true }, { id: 'quick-reply', name: 'Quick Reply', version: '', on: false }] };
            const r = rows.find(x => x.key === a.key);
            if (a.op === 'list') return { rows: structuredClone(rows) };
            if (!r) return { missing: true };
            if (a.op === 'get') return { row: structuredClone(r) };
            if (JSON.stringify(r.value) !== JSON.stringify(a.expect)) return { changed: true, value: r.value };
            const before = r.value; r.value = w.takes ? w.takes(a.value) : a.value; return { ok: true, before, value: r.value };
        } } };
    w.done = () => fs.rmSync(root, { recursive: true, force: true }); return w;
}
const on = f => async () => { const w = world(); try { await f(w, w.api); } finally { w.done(); } };
const propose = async (w, id, value) => { const p = { op: 'change_setting', setting: id, value }; p.shown = await S.currentOf(w.api, p); return p; };

test('found by its name, by everyday words, in English beside another language, and by its id', on(async (w, api) => {
    const keys = async (search, place) => (await S.find(api, { search, place })).parts.map(x => x[0]);
    assert.deepEqual(await keys('post processing'), ['custom_prompt_post_processing']); assert.deepEqual(await keys('auto-scroll chat'), ['auto_scroll_chat_to_bottom']); assert.deepEqual(await keys('follow'), ['auto_scroll_chat_to_bottom']); assert.deepEqual(await keys('自動スクロール'), ['auto_scroll_chat_to_bottom']);
    assert.deepEqual(await keys('temperature'), ['temp_openai'], 'only the one that counts'); assert.match((await S.find(api, { search: 'temperature' })).head, /1 more belong to connections that aren't in use: temp_textgenerationwebui/); assert.deepEqual(await keys('', 'my ext'), ['my_ext_size']);
    assert.match(await S.find(api, { search: 'custom_prompt_post_processing' }), /"semi_tools" = Semi-strict/); assert.match(await S.find(api, {}), /User Settings \(2\)/); assert.match(await S.find(api, { search: 'zeppelin' }), /No setting fits/); await assert.rejects(S.find(api, { search: 'a', place: 'Nowhere' }), /no place/);
}));
test('a preset\'s own value is sent to the preset, not changed twice', on(async w => assert.match((await propose(w, 'temp_openai', 0.8)).shown.problem, /edit_preset_setting with the key temperature/)));
test('values: what fits is taken, what doesn\'t is told with the reason', on(async w => {
    const to = async (id, v) => { const { shown: s } = await propose(w, id, v); return s.problem || s.to; };
    assert.equal(await to('custom_prompt_post_processing', 'semi_tools'), 'semi_tools'); assert.equal(await to('custom_prompt_post_processing', 'Strict (user first, alternating roles; no tools)'), 'strict'); assert.match(await to('custom_prompt_post_processing', 'loose'), /has no choice "loose".*It has: None/); assert.match(await to('custom_prompt_post_processing', 'None'), /None already/);
    assert.equal(await to('temp_textgenerationwebui', '0.7'), 0.7); assert.match(await to('temp_textgenerationwebui', 9), /from 0 to 5/); assert.match(await to('my_ext_size', 2.5), /steps of 1/); assert.match(await to('my_ext_size', 'big'), /number/);
    assert.equal(await to('auto_scroll_chat_to_bottom', 'off'), false); assert.match(await to('auto_scroll_chat_to_bottom', 'perhaps'), /switch/); assert.deepEqual(await to('world_info', ['marsh', 'Harbor']), ['Harbor', 'Marsh']); assert.deepEqual(await to('world_info', []), []); assert.match(await to('world_info', ['Moon']), /no choice "Moon"/);
    assert.match(await to('api_key_openai', 'x'), /no setting with the id/);
}));
test('applied with a copy kept, and taken back', on(async (w, api) => {
    const p = await propose(w, 'custom_prompt_post_processing', 'semi_tools'); assert.equal(p.shown.current, 'None'); assert.match(p.shown.will, /^Semi-strict/); assert.match(p.shown.note, /Connection Profile/);
    const r = await S.apply(api, p); assert.ok(r.ok, r.error); assert.equal(w.rows[0].value, 'semi_tools'); const e = w.journal.get(r.change.journal); assert.deepEqual(e.files, ['data/default-user/settings.json']);
    assert.deepEqual(await S.undo(api, r.change, e), { ok: true, how: 'item' }); assert.equal(w.rows[0].value, '');
}));
test('changed by the user meanwhile: nothing is written over it, in either direction', on(async (w, api) => {
    const p = await propose(w, 'my_ext_size', 6); w.rows[6].value = 5; assert.match((await S.apply(api, p)).error, /changed since/); assert.equal(w.rows[6].value, 5); assert.equal(w.journal.size, 0);
    const q = await propose(w, 'my_ext_size', 6), r = await S.apply(api, q), e = w.journal.get(r.change.journal); w.rows[6].value = 8;
    assert.deepEqual((await S.undo(api, r.change, e)).conflict, { current: '8', before: '5', after: '6' }); assert.equal(w.rows[6].value, 8); assert.ok((await S.undo(api, r.change, e, { choice: 'mine' })).ok); assert.equal(w.rows[6].value, 5);
}));
test('SillyTavern makes something else of it: said, and it can be undone', on(async (w, api) => { w.takes = () => 9; const r = await S.apply(api, await propose(w, 'my_ext_size', 6)); assert.equal(r.ok, false); assert.match(r.error, /made 9 of it/); assert.ok(r.change); }));
test('connection and outside media: never with "Apply all"', on(async w => { assert.ok((await propose(w, 'custom_prompt_post_processing', 'strict')).shown.alone); assert.ok((await propose(w, 'forbid_external_media', false)).shown.alone); assert.ok(!(await propose(w, 'my_ext_size', 6)).shown.alone); }));
test('a setting nobody named gets a warning', on(async w => {
    const p = await propose(w, 'forbid_external_media', false), out = text => guard.outside(p, { text, current: {}, names: {} });
    assert.match(out('Describe the harbor in more detail'), /wasn't named/); assert.equal(out('Please allow external media'), null); assert.equal(out('Tolong ubah pengaturannya'), null); assert.equal(out('設定を変えて'), null);
}));
test('extensions: the user\'s and SillyTavern\'s own, and a guide from the disk', on(async (w, api) => {
    const t = await S.list(api); assert.match(t, /installed \(1\):\n- "My Ext" \(folder My-Ext, version 1\.2\): on/); assert.match(t, /own \(1\):\n- "Quick Reply" \(folder quick-reply\): off/);
    assert.match((await S.guideText(api, 'my ext')).text, /Click the anchor/); await assert.rejects(S.guideText(api, 'Quick Reply'), /no guide/); await assert.rejects(S.guideText(api, '../../secrets'), /no extension/);
}));
test('the setup: what it runs in, and whether SillyTavern+ is on', () => {
    const say = plus => prompt.setupText({ st: { version: '1.20.1' }, app: '1.9.3', plus });
    assert.match(say({ plus: true, parts: { strip: true, wheel: false } }), /SillyTavern\+ is on\. Icons at the left.*off: right-click wheel\./s); assert.doesNotMatch(say({ plus: true, parts: { strip: false } }), /Icons at the left/); assert.match(say({ plus: false }), /SillyTavern\+ is off/); assert.doesNotMatch(say({}), /SillyTavern\+/);
});
test('what is open: the connection and Prompt Post-Processing, and what that does', () => {
    const say = (post, more) => prompt.nowText({ chatId: null, mainApi: 'openai', connection: { profile: 'Main', source: 'nanogpt', model: 'glm', post, ...more } });
    assert.match(say('semi_tools'), /Connection Profile Main, nanogpt, model glm, NanoGPT picks the provider behind it[^;]*; Prompt Post-Processing: semi-strict \(.*as User.*\), tool calls are kept/); assert.match(say(''), /Post-Processing: none/); assert.match(say('claude'), /: merge \(neighbours/); assert.match(say('single', { squash: true }), /one User message.*"Squash system messages" is on/); assert.match(say('<now>x'), /Post-Processing: nowx/); assert.doesNotMatch(prompt.nowText({ mainApi: 'textgenerationwebui', connection: null }), /Post-Processing/);
});
test('the reply format takes it', () => { const r = protocol.parse('{"say":"Ok.","proposals":[{"op":"change_setting","setting":"world_info","value":["Harbor"],"why":"x"},{"op":"switch_extension","folder":"My-Ext","on":false,"why":"y"}]}'); assert.ok(r.ok, r.error); assert.equal(r.proposals?.length ?? r.reply?.proposals?.length, 2); });

// ---- Batch 79: another preset, persona or profile; the profile saved; the Author's Note ----
const W2 = require('../../addons/copilot/switches.cjs');
function switchWorld() {
    const journal = new Map(), s = { preset: 'House', persona: 'me.png', connection_profile: 'p1', unsaved: false, chat: 'c1', note: { text: 'Calm.', position: 'chat', depth: 4, every: 1, role: 'system' }, profile: { id: 'p1', name: 'Main', model: 'a', 'api-url': 'http://secret.example' }, live: 'b' };
    const names = { preset: ['House', 'Quiet'].map(v => ({ v, t: v })), persona: [{ v: 'me.png', t: 'Wren' }, { v: 'x.png', t: 'Twin' }, { v: 'y.png', t: 'Twin' }], connection_profile: [{ v: 'p1', t: 'Main', about: 'custom, a' }, { v: 'p2', t: 'Fast', about: 'nanogpt, b' }] };
    const page = async (n, a) => { if (n !== 'switches') throw new Error(n); const E = JSON.stringify;
        if (a.op === 'get') return { now: s[a.what], names: names[a.what], ...(a.what === 'preset' && s.unsaved ? { unsaved: true } : {}) };
        if (a.op === 'set') { if (E(s[a.what]) !== E(a.expect)) return { changed: true }; s[a.what] = a.value; return { ok: true, now: a.value }; }
        if (a.op === 'profile') return s.connection_profile ? { profile: { ...s.profile } } : { missing: true };
        if (a.op === 'profileSave') { const before = { ...s.profile }; s.profile.model = s.live; return { ok: true, before, after: { ...s.profile } }; }
        if (a.op === 'profilePut') { if (E(s.profile) !== E(a.expect)) return { changed: true }; s.profile = { ...a.value }; return { ok: true }; }
        if (a.op === 'note') return { chatId: s.chat, note: { ...s.note } };
        if (a.op === 'noteSet') { if (E(s.note) !== E(a.expect)) return { changed: true }; Object.assign(s.note, a.value); return { ok: true, note: { ...s.note } }; } };
    return { s, journal, api: { sillytavern: { folder: () => '.', request: async () => ({ handle: 'default-user' }), page }, changes: { record: async x => { journal.set('j', x); return 'j'; }, finish: async () => {}, get: () => journal.get('j') } } };
}
const make = async (w, p) => ({ ...p, shown: await W2.currentOf(w.api, p) });
test('switching: by name, never a guess, and back again', async () => {
    const w = switchWorld(), p = await make(w, { op: 'switch_to', what: 'preset', name: 'quiet' }), r = await W2.apply(w.api, p); assert.ok(r.ok, r.error); assert.equal(w.s.preset, 'Quiet'); assert.ok((await W2.undo(w.api, r.change, w.journal.get('j'))).ok); assert.equal(w.s.preset, 'House');
    assert.match((await make(w, { op: 'switch_to', what: 'persona', name: 'Twin' })).shown.problem, /2 personas.*ask the user/); assert.match((await make(w, { op: 'switch_to', what: 'theme', name: 'x' })).shown.problem, /must be one of/); assert.match((await make(w, { op: 'switch_to', what: 'preset', name: 'House' })).shown.problem, /already/); assert.ok((await make(w, { op: 'switch_to', what: 'profile', name: 'Fast' })).shown.alone);
});
test('a preset with unsaved changes: warned, and never lost behind the user\'s back', async () => {
    const w = switchWorld(), p = await make(w, { op: 'switch_to', what: 'preset', name: 'Quiet' }); w.s.unsaved = true; assert.match((await W2.apply(w.api, p)).error, /aren't saved/); assert.equal(w.s.preset, 'House');
    const q = await make(w, { op: 'switch_to', what: 'preset', name: 'Quiet' }); assert.ok(q.shown.unsaved && q.shown.alone); const r = await W2.apply(w.api, q); assert.ok(r.ok); assert.match((await W2.undo(w.api, r.change, w.journal.get('j'))).error, /aren't saved/); assert.equal(w.s.preset, 'Quiet');
});
test('the Connection Profile: saved, put back, not over a later change', async () => {
    const w = switchWorld(), p = await make(w, { op: 'save_connection_profile' }), r = await W2.apply(w.api, p); assert.ok(r.ok, r.error); assert.equal(w.s.profile.model, 'b'); w.s.profile.model = 'c'; assert.ok((await W2.undo(w.api, r.change, w.journal.get('j'))).conflict); w.s.profile.model = 'b'; assert.ok((await W2.undo(w.api, r.change, w.journal.get('j'))).ok); assert.equal(w.s.profile.model, 'a');
});
test('the Author\'s Note: only what was given changes, in its own chat', async () => {
    const w = switchWorld(), p = await make(w, { op: 'edit_authors_note', text: 'Tense.', depth: 2 }), r = await W2.apply(w.api, p); assert.ok(r.ok, r.error); assert.deepEqual(w.s.note, { text: 'Tense.', position: 'chat', depth: 2, every: 1, role: 'system' }); w.s.chat = 'c2'; assert.match((await W2.undo(w.api, r.change, w.journal.get('j'))).error, /another chat/); w.s.chat = 'c1'; w.s.note.text = 'Mine.'; assert.ok((await W2.undo(w.api, r.change, w.journal.get('j'))).conflict); assert.ok((await W2.undo(w.api, r.change, w.journal.get('j'), { choice: 'mine' })).ok); assert.equal(w.s.note.text, 'Calm.');
    assert.match((await make(w, { op: 'edit_authors_note', role: 'boss' })).shown.problem, /one of/); assert.match((await make(w, { op: 'edit_authors_note' })).shown.problem, /changes nothing/);
});
test('the setup tells extensions, what the model takes, and Text Completion', () => {
    assert.match(prompt.setupText({ overview: { characters: { count: 0, recent: [] }, lorebooks: { count: 0, list: [] }, presets: { count: 0, list: [] }, personas: { count: 0, list: [] }, extensions: ['My Ext'], profiles: [{ name: 'Fast', model: 'glm' }] } }), /Connection Profiles: Fast \(glm\)\..*that are on: My Ext\./s);
    assert.match(prompt.nowText({ mainApi: 'openai', connection: { post: '', fit: { no: ['top_k'], effort: ['low', 'max'] } } }), /doesn't take: top_k \(not sent\).*reasoning effort: low, max/); assert.match(prompt.nowText({ mainApi: 'textgenerationwebui', textApi: { type: 'koboldcpp', model: 'x', context: 'ChatML', instruct: '', sysprompt: '' } }), /Text Completion, koboldcpp, model x; context template ChatML, instruct mode off/);
});
