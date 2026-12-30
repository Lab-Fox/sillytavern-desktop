// Chat completion presets (addons/copilot/apply-preset.cjs through apply.cjs)
// against a stand-in SillyTavern: preset files saved as its route saves them,
// the page's copies of every preset, and a working copy of the selected one.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { openJournal } from '../../changes.js';

const require = createRequire(import.meta.url);
const apply = require('../../addons/copilot/apply.cjs');

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'apr-')); made.push(d); return d; };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const J = JSON.stringify;
const copy = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
// Preset key → working copy key, as SillyTavern's settingsToUpdate maps a few of them.
const MAP = { temperature: 'temp_openai', top_p: 'top_p_openai', openai_max_tokens: 'openai_max_tokens', stream_openai: 'stream_openai', reasoning_effort: 'reasoning_effort', impersonation_prompt: 'impersonation_prompt' };

function preset(extra = {}) {
    return { temperature: 1, top_p: 1, openai_max_tokens: 300, stream_openai: true, impersonation_prompt: 'Write as {{user}}.', reverse_proxy: '', custom_url: '',
        prompts: [
            { identifier: 'main', name: 'Main Prompt', system_prompt: true, role: 'system', content: 'Write the next reply.' },
            { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true },
            { identifier: 'tone', name: 'Tone', system_prompt: false, role: 'system', content: 'Keep it light.', injection_position: 0, injection_depth: 4 },
        ],
        prompt_order: [{ character_id: 100000, order: [{ identifier: 'main', enabled: true }] }, { character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'tone', enabled: true }, { identifier: 'chatHistory', enabled: true }] }],
        extensions: {}, ...extra };
}

function fakePresets() {
    const root = tmp(), addon = tmp();
    fs.writeFileSync(path.join(root, 'server.js'), '');
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'sillytavern' }));
    const dir = path.join(root, 'data', 'default-user', 'OpenAI Settings');
    fs.mkdirSync(dir, { recursive: true });
    const file = n => path.join(dir, `${n}.json`);
    const write = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v, null, 4));
    write('Default', preset());
    write('Story', preset({ temperature: 0.8 }));
    const st = { selected: 'Default', memory: { Default: preset(), Story: preset({ temperature: 0.8 }) }, working: null, characters: ['Kit'], groups: ['Harbour'], chat: [{ text: 'She nods. <status>calm</status>' }, { text: 'Hello', isUser: true }] };
    // The working copy of the selected preset (keys as SillyTavern names them).
    const select = n => { st.selected = n; const p = copy(st.memory[n]); st.working = { prompts: p.prompts, prompt_order: p.prompt_order, extensions: p.extensions }; for (const [k, w] of Object.entries(MAP)) st.working[w] = p[k]; };
    select('Default');
    const api = {
        dir: addon, changes: openJournal(addon),
        sillytavern: {
            folder: () => root,
            async request(m, p, body) {
                if (p === '/api/users/me') return { handle: 'default-user' };
                if (p === '/api/presets/save') { write(body.name, body.preset); return { name: body.name }; }
                throw new Error(`unexpected request ${p}`);
            },
            async page(n, a = {}) {
                if (n === 'presetState') {
                    const exists = Object.hasOwn(st.memory, a.name);
                    const out = { ready: true, names: Object.keys(st.memory), selected: st.selected, exists, isSelected: exists && st.selected === a.name, saved: exists ? copy(st.memory[a.name]) : null, characters: st.characters, groups: st.groups, ...(st.fits === undefined ? {} : { fits: st.fits }), controls: { temperature: { tag: 'input', type: 'range', min: 0, max: 2, options: null } } };
                    if (a.regex && !st.oldApp) out.regex = { place: st.place ?? (st.working.extensions.regex_scripts || []).length, extensions: out.isSelected ? copy(st.working.extensions) : null };
                    if (out.isSelected) {
                        out.working = {}; for (const k of a.keys || []) if (MAP[k]) out.working[k] = copy(st.working[MAP[k]]);
                        out.workingPrompts = copy(st.working.prompts); if (!st.oldApp) { out.versions = copy(st.working.extensions?.st_desktop_versions || {}); out.samplers = copy(st.working.extensions?.st_desktop_samplers || {}); } out.workingOrder = copy(st.working.prompt_order.find(e => String(e.character_id) === '100001'));
                    }
                    return out;
                }
                if (n === 'chatMessages') { const to = Math.min(a.to ?? Infinity, st.chat.length - 1); return { chatId: 'c', total: st.chat.length, messages: st.chat.map((m, index) => ({ index, name: 'x', isUser: false, isSystem: false, ...m })).filter(m => m.index >= (a.from || 0) && m.index <= to) }; }
                if (n === 'profiles') return { available: true, profiles: st.profiles || [] };
                if (n === 'presetPut') {
                    if (a.remove) { if (st.selected === a.name) return { refused: 'selected' }; delete st.memory[a.name]; fs.rmSync(file(a.name)); return { ok: true }; }
                    if (a.add) { st.memory[a.name] = copy(a.preset); return { ok: true }; }
                    st.memory[a.name] = copy(a.preset);
                    const out = { ok: true };
                    if (a.working && st.selected === a.name) {
                        for (const [k, v] of Object.entries(a.working.settings || {})) st.working[MAP[k]] = v;
                        for (const id of a.working.prompts || []) { const p = a.preset.prompts.find(x => x.identifier === id); const i = st.working.prompts.findIndex(x => x.identifier === id); if (p && i >= 0) st.working.prompts[i] = copy(p); else if (p) st.working.prompts.push(copy(p)); else if (i >= 0) st.working.prompts.splice(i, 1); }
                        if (a.working.order) { const i = st.working.prompt_order.findIndex(e => String(e.character_id) === '100001'); st.working.prompt_order[i] = copy(a.preset.prompt_order.find(e => String(e.character_id) === '100001')); }
                        if (a.working.versions) { const { st_desktop_versions: _was, ...ext } = st.working.extensions || {}, v = a.preset.extensions?.st_desktop_versions; st.working.extensions = { ...ext, ...(v ? { st_desktop_versions: copy(v) } : {}) }; }
                        if (a.working.samplers) {
                            const { st_desktop_samplers: was = {}, ...ext } = st.working.extensions || {}, want = a.preset.extensions?.st_desktop_samplers || {}, its = k => a.working.samplers.includes(k), off = [...(was.off || []).filter(k => !its(k)), ...(want.off || []).filter(its)], effort = its('reasoning_effort') ? want.effort : was.effort;
                            st.working.extensions = off.length || effort ? { ...ext, st_desktop_samplers: { ...(off.length ? { off } : {}), ...(effort ? { effort } : {}) } } : ext;
                        }
                        if (a.working.regex) { st.working.extensions = copy(a.preset.extensions); st.redrawn = (st.redrawn || 0) + 1; out.regex = { allowed: st.allowed ?? true }; }
                        out.working = {}; for (const k of Object.keys(a.working.settings || {})) out.working[k] = copy(st.working[MAP[k]]);
                    }
                    return out;
                }
                throw new Error(`unexpected page ${n}`);
            },
        },
    };
    const read = n => JSON.parse(fs.readFileSync(file(n), 'utf8'));
    return { st, api, file, read, write, select };
}
const stamped = async (s, p) => ({ ...p, shown: await apply.currentOf(s.api, p) });

test('a setting of a preset that is not selected: the file and the page copy change; Undo byte for byte', async () => {
    const s = fakePresets();
    const h0 = sha(s.file('Story'));
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_setting', name: 'Story', key: 'temperature', value: 1.2, why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.read('Story').temperature, 1.2);
    assert.equal(s.st.memory.Story.temperature, 1.2);
    assert.equal(s.read('Story').top_p, 1);
    assert.equal(s.st.working.temp_openai, 1, 'the selected preset is untouched');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(sha(s.file('Story')), h0);
    assert.equal(s.st.memory.Story.temperature, 0.8);
});

test('connection, address, tool and extension settings are never changed; values outside the control are refused', async () => {
    const s = fakePresets();
    for (const key of ['custom_url', 'reverse_proxy', 'chat_completion_source', 'extensions', 'function_calling', 'proxy_password']) {
        const r = await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key, value: 'x', why: 'x' });
        assert.equal(r.ok, false, key); assert.match(r.error, /can change/, key);
    }
    const r = await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key: 'temperature', value: 5, why: 'x' });
    assert.equal(r.ok, false); assert.match(r.error, /at most 2/);
    assert.equal(s.api.changes.list({}).length, 0);
});

test('the selected preset: its working copy changes too; an unsaved edit in that setting is refused, one in another stays', async () => {
    const s = fakePresets();
    s.st.working.temp_openai = 1.5; // unsaved in SillyTavern
    let r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 0.7, why: 'x' }));
    assert.equal(r.ok, false); assert.match(r.error, /unsaved/); assert.equal(r.change, undefined);
    s.st.working.temp_openai = 1;
    s.st.working.top_p_openai = 0.5; // unsaved, in another setting
    r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 0.7, why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.read('Default').temperature, 0.7);
    assert.equal(s.st.working.temp_openai, 0.7);
    assert.equal(s.st.working.top_p_openai, 0.5, 'the other unsaved edit stays');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(s.st.working.temp_openai, 1);
    assert.equal(s.read('Default').temperature, 1);
});

test('a prompt with versions: the shown one is changed, the others wait as they were', async () => {
    const s = fakePresets(), versions = { tone: { on: 'b', list: [{ id: 'original', name: 'Original', body: { role: 'system', content: 'Keep it "as is".' } }, { id: 'b', name: 'Mine' }] } };
    s.write('Story', preset({ extensions: { st_desktop_versions: versions } })); const h0 = sha(s.file('Story'));
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_prompt', name: 'Story', identifier: 'tone', find: 'light', replace: 'dark', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.read('Story').prompts.find(x => x.identifier === 'tone').content, 'Keep it dark.');
    assert.equal(JSON.stringify(s.read('Story').extensions.st_desktop_versions), JSON.stringify(versions));
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true); assert.equal(sha(s.file('Story')), h0);
});

test('the change as a new version: the text there was waits beside it; Undo takes both back', async () => {
    const s = fakePresets(), h0 = sha(s.file('Default')), card = () => stamped(s, { op: 'edit_preset_prompt', name: 'Default', identifier: 'tone', set: 'Keep it dark.', why: 'x' }), rec = () => s.read('Default').extensions.st_desktop_versions?.tone;
    let r = await apply.applyProposal(s.api, { ...await card(), asVersion: true }); assert.equal(r.ok, true, r.error);
    const p = s.read('Default').prompts.find(x => x.identifier === 'tone'), v = rec(); assert.equal(p.content, 'Keep it dark.'); assert.equal(p.name, 'Tone');
    assert.deepEqual(v.list.map(x => [x.name, x.body?.content]), [['Original', 'Keep it light.'], ['Co-pilot', undefined]]); assert.equal(v.on, v.list[1].id); assert.ok(!('name' in v.list[0].body));
    assert.deepEqual(s.st.working.extensions.st_desktop_versions.tone, v, 'the working copy has it too'); assert.equal(s.st.working.prompts.find(x => x.identifier === 'tone').content, 'Keep it dark.');
    // (the app reads it as its own)
    const { versionsIn, switchTo } = await import('../../shared/promptversions.js'); assert.equal(switchTo(p, versionsIn(s.read('Default').extensions, [p]).tone, 'original').prompt.content, 'Keep it light.');
    let u = await apply.undoChange(s.api, r.change); assert.equal(u.ok, true, u.error || J(u)); assert.equal(sha(s.file('Default')), h0); assert.equal(s.st.working.extensions.st_desktop_versions, undefined);

    // a second one, on a prompt that has versions, with a regex of the shown one; something else is changed before Undo
    r = await apply.applyProposal(s.api, { ...await card(), asVersion: true }); const one = rec(); one.star = true; one.list[1].regexes = ['r1']; const d = s.read('Default'); d.extensions.st_desktop_versions.tone = one; s.write('Default', d); s.st.memory.Default = copy(d); s.select('Default');
    const r2 = await apply.applyProposal(s.api, { ...await stamped(s, { op: 'edit_preset_prompt', name: 'Default', identifier: 'tone', set: 'Keep it odd.', why: 'x' }), asVersion: true }); assert.equal(r2.ok, true, r2.error);
    assert.deepEqual(rec().list.map(x => x.name), ['Original', 'Co-pilot', 'Co-pilot 2']); assert.deepEqual(rec().list[2].regexes, ['r1']); assert.equal(rec().star, true); assert.equal(rec().list[1].body.content, 'Keep it dark.');
    s.write('Default', { ...s.read('Default'), temperature: 0.3 }); u = await apply.undoChange(s.api, r2.change); assert.equal(u.ok, true, u.error || J(u)); assert.deepEqual(rec(), one); assert.equal(s.read('Default').temperature, 0.3); assert.equal(s.read('Default').prompts.find(x => x.identifier === 'tone').content, 'Keep it dark.');

    // another version was chosen since: Undo asks first
    const r3 = await apply.applyProposal(s.api, { ...await stamped(s, { op: 'edit_preset_prompt', name: 'Default', identifier: 'tone', set: 'Keep it calm.', why: 'x' }), asVersion: true }); const e = s.read('Default'); e.extensions.st_desktop_versions.tone.list[0].name = 'First'; s.write('Default', e); s.st.memory.Default = copy(e); s.select('Default');
    u = await apply.undoChange(s.api, r3.change); assert.match(u.conflict.current, /versions of this prompt were changed/); u = await apply.undoChange(s.api, r3.change, { choice: 'mine' }); assert.equal(u.ok, true, u.error || J(u)); assert.deepEqual(rec(), one);
});
test('a new version is refused with unsaved versions, and with an app that knows none; plain Apply still works there', async () => {
    const s = fakePresets(), card = { op: 'edit_preset_prompt', name: 'Default', identifier: 'tone', set: 'Keep it dark.', why: 'x' };
    s.st.working.extensions = { st_desktop_versions: { tone: { on: 'b', list: [{ id: 'original', body: { content: 'x' } }, { id: 'b' }] } } };
    let r = await apply.applyProposal(s.api, { ...card, asVersion: true }); assert.equal(r.ok, false); assert.match(r.error, /unsaved changes to the versions/); assert.equal(s.api.changes.list({}).length, 0);
    s.select('Default'); s.st.oldApp = true; r = await apply.applyProposal(s.api, { ...card, asVersion: true }); assert.equal(r.ok, false); assert.match(r.error, /newer version of SillyTavern Desktop/); r = await apply.applyProposal(s.api, card); assert.equal(r.ok, true, r.error); assert.equal(s.read('Default').extensions.st_desktop_versions, undefined);
});

test('a prompt\'s text, and Undo after another change to the file puts back only that prompt', async () => {
    const s = fakePresets();
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_prompt', name: 'Story', identifier: 'tone', find: 'light', replace: 'dark', why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(s.read('Story').prompts.find(x => x.identifier === 'tone').content, 'Keep it dark.');
    const later = s.read('Story'); later.top_p = 0.9; s.write('Story', later); // saved by the user later
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(s.read('Story').prompts.find(x => x.identifier === 'tone').content, 'Keep it light.');
    assert.equal(s.read('Story').top_p, 0.9);
    const marker = await apply.applyProposal(s.api, { op: 'edit_preset_prompt', name: 'Story', identifier: 'chatHistory', set: 'x', why: 'x' });
    assert.equal(marker.ok, false); assert.match(marker.error, /placeholder/);
});

test('adding a prompt puts it in the order Chat Completion uses; removing one of SillyTavern\'s own is refused; Undo of a removal puts it back in place', async () => {
    const s = fakePresets();
    const h0 = sha(s.file('Story'));
    const add = await apply.applyProposal(s.api, { op: 'add_preset_prompt', name: 'Story', prompt: { identifier: 'weather', name: 'Weather', content: 'It is raining.' }, why: 'x' });
    assert.equal(add.ok, true, add.error);
    const f = s.read('Story');
    assert.ok(f.prompts.some(x => x.identifier === 'weather'));
    assert.deepEqual(f.prompt_order.find(e => e.character_id === 100001).order.at(-1), { identifier: 'weather', enabled: true });
    assert.equal(f.prompt_order.find(e => e.character_id === 100000).order.length, 1);
    assert.equal((await apply.undoChange(s.api, add.change)).ok, true);
    assert.equal(sha(s.file('Story')), h0);
    const own = await apply.applyProposal(s.api, { op: 'remove_preset_prompt', name: 'Story', identifier: 'main', why: 'x' });
    assert.equal(own.ok, false); assert.match(own.error, /SillyTavern's own/);
    const rm = await apply.applyProposal(s.api, { op: 'remove_preset_prompt', name: 'Story', identifier: 'tone', why: 'x' });
    assert.equal(rm.ok, true, rm.error);
    assert.equal(s.read('Story').prompts.some(x => x.identifier === 'tone'), false);
    const later = s.read('Story'); later.seed = 3; s.write('Story', later);
    assert.equal((await apply.undoChange(s.api, rm.change)).ok, true);
    const back = s.read('Story');
    assert.equal(back.prompts[2].identifier, 'tone');
    assert.deepEqual(back.prompt_order.find(e => e.character_id === 100001).order.map(x => x.identifier), ['main', 'tone', 'chatHistory']);
    assert.equal(back.seed, 3);
});

test('reordering takes each prompt once', async () => {
    const s = fakePresets();
    const bad = await apply.applyProposal(s.api, { op: 'reorder_preset_prompts', name: 'Story', order: ['tone', 'main'], why: 'x' });
    assert.equal(bad.ok, false); assert.match(bad.error, /each of/);
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'reorder_preset_prompts', name: 'Story', order: ['tone', 'main', 'chatHistory'], why: 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(s.read('Story').prompt_order.find(e => e.character_id === 100001).order.map(x => x.identifier), ['tone', 'main', 'chatHistory']);
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    assert.deepEqual(s.read('Story').prompt_order.find(e => e.character_id === 100001).order.map(x => x.identifier), ['main', 'tone', 'chatHistory']);
});

test('a new preset is a copy, never named like another preset or a character; Undo deletes it unless it is selected', async () => {
    const s = fakePresets();
    for (const name of ['story', 'Kit', 'harbour', 'Bad‎Name']) {
        const r = await apply.applyProposal(s.api, { op: 'create_preset', name, from: 'Story', why: 'x' });
        assert.equal(r.ok, false, name);
    }
    const r = await apply.applyProposal(s.api, { op: 'create_preset', name: 'Story copy', from: 'Story', why: 'x' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(s.read('Story copy'), s.read('Story'));
    assert.ok(s.st.memory['Story copy']);
    s.select('Story copy');
    let u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, false); assert.match(u.error, /selected/);
    s.select('Default');
    u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(fs.existsSync(s.file('Story copy')), false);
});

// ---- review fixes (Batch 8) ----
test('settings shown as radio buttons take only their own values; whole numbers stay whole', async () => {
    const s = fakePresets();
    for (const [key, value] of [['names_behavior', 7], ['continue_postfix', 'x'], ['seed', 1.5], ['openai_max_tokens', -3]]) {
        const r = await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key, value, why: 'x' });
        assert.equal(r.ok, false, key);
    }
    assert.equal((await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key: 'names_behavior', value: 2, why: 'x' })).ok, true);
    assert.equal((await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key: 'continue_postfix', value: '\n', why: 'x' })).ok, true);
});

test('preset names every object already has, or too long for a file, are refused', async () => {
    const s = fakePresets();
    for (const name of ['__proto__', 'constructor', 'toString', 'é'.repeat(120)]) {
        const r = await apply.applyProposal(s.api, { op: 'create_preset', name, from: 'Story', why: 'x' });
        assert.equal(r.ok, false, name.slice(0, 12));
    }
});

test('Undo of a new preset waits while a Connection Profile uses it', async () => {
    const s = fakePresets();
    const r = await apply.applyProposal(s.api, { op: 'create_preset', name: 'Story two', from: 'Story', why: 'x' });
    s.st.profiles = [{ id: 'p1', name: 'Night writing', preset: 'Story two' }];
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, false); assert.match(u.error, /Night writing/);
    assert.ok(fs.existsSync(s.file('Story two')));
});

test('an unsaved edit to the order number of a prompt in the selected preset is kept', async () => {
    const s = fakePresets();
    s.st.working.prompts.find(x => x.identifier === 'tone').injection_order = 50; // unsaved in SillyTavern
    const r = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_prompt', name: 'Default', identifier: 'tone', set: 'Keep it calm.', why: 'x' }));
    assert.equal(r.ok, false); assert.match(r.error, /unsaved/);
});

test('"Put back" of a removed prompt never makes a second copy; of an edit whose prompt is gone, says so', async () => {
    const s = fakePresets();
    const rm = await apply.applyProposal(s.api, { op: 'remove_preset_prompt', name: 'Story', identifier: 'tone', why: 'x' });
    const f = s.read('Story'); f.prompts.push({ identifier: 'tone', name: 'Tone', role: 'system', content: 'Made again by the user.' }); f.prompt_order.find(e => e.character_id === 100001).order.push({ identifier: 'tone', enabled: true }); s.write('Story', f);
    const u = await apply.undoChange(s.api, rm.change);
    if (u.conflict) assert.equal((await apply.undoChange(s.api, rm.change, { choice: 'mine' })).ok, true);
    assert.equal(s.read('Story').prompts.filter(x => x.identifier === 'tone').length, 1);
    assert.equal(s.read('Story').prompt_order.find(e => e.character_id === 100001).order.filter(x => x.identifier === 'tone').length, 1);
    const ed = await apply.applyProposal(s.api, await stamped(s, { op: 'edit_preset_prompt', name: 'Story', identifier: 'tone', set: 'Edited.', why: 'x' }));
    const g = s.read('Story'); g.prompts = g.prompts.filter(x => x.identifier !== 'tone'); s.write('Story', g);
    const m = await apply.undoChange(s.api, ed.change, { choice: 'mine' });
    assert.equal(m.ok, false); assert.match(m.error, /isn't in the preset/);
});

// ---- Batch 5: an existing prompt on or off, its role and place ----
test('a preset prompt can be turned off, moved into the chat and given a role; Undo is byte for byte', async () => {
    const s = fakePresets();
    const f = s.file('Default'), h = sha(f);
    const o = (key, value, identifier = 'tone') => ({ op: 'set_preset_prompt_option', name: 'Default', identifier, key, value, why: 'x' });
    const now = () => JSON.parse(fs.readFileSync(f, 'utf8'));
    const order = () => now().prompt_order[1].order.find(x => x.identifier === 'tone').enabled;
    for (const [key, value, read] of [['enabled', false, order], ['role', 'user', () => now().prompts[2].role], ['injection_position', 1, () => now().prompts[2].injection_position], ['injection_depth', 2, () => now().prompts[2].injection_depth]]) {
        const p = o(key, value);
        p.shown = await apply.currentOf(s.api, p);
        assert.ok('current' in p.shown, key);
        const r = await apply.applyProposal(s.api, p);
        assert.equal(r.ok, true, `${key}: ${r.error}`);
        assert.equal(read(), value, key);
        const u = await apply.undoChange(s.api, r.change);
        assert.equal(u.ok, true, u.error);
        assert.equal(sha(f), h, key);
    }
    assert.match((await apply.applyProposal(s.api, o('enabled', true))).error, /already/);
    assert.match((await apply.applyProposal(s.api, o('role', 'user', 'chatHistory'))).error, /placeholder/);
    assert.equal((await apply.applyProposal(s.api, o('enabled', false, 'chatHistory'))).ok, true);
    assert.match((await apply.applyProposal(s.api, o('enabled', false, 'nope'))).error, /no prompt "nope"/);
    assert.deepEqual(await apply.currentOf(s.api, o('enabled', false, 'nope')), { absent: true });
});

test('turning on a prompt that isn\'t in the order yet puts it at the end', async () => {
    const s = fakePresets();
    const p = JSON.parse(fs.readFileSync(s.file('Story'), 'utf8'));
    p.prompts.push({ identifier: 'extra', name: 'Extra', content: 'x', role: 'system' });
    fs.writeFileSync(s.file('Story'), JSON.stringify(p, null, 4));
    const r = await apply.applyProposal(s.api, { op: 'set_preset_prompt_option', name: 'Story', identifier: 'extra', key: 'enabled', value: true, why: 'x' });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(JSON.parse(fs.readFileSync(s.file('Story'), 'utf8')).prompt_order[1].order.at(-1), { identifier: 'extra', enabled: true });
});

test('review: one switch undone out of order leaves the others, and a conflict can be read', async () => {
    const s = fakePresets();
    const o = (key, value, identifier) => ({ op: 'set_preset_prompt_option', name: 'Default', identifier, key, value, why: 'x' });
    const now = () => JSON.parse(fs.readFileSync(s.file('Default'), 'utf8'));
    const on = id => now().prompt_order[1].order.find(x => x.identifier === id).enabled;
    const a = await apply.applyProposal(s.api, o('enabled', false, 'tone')), b = await apply.applyProposal(s.api, o('enabled', false, 'main'));
    assert.ok(a.ok && b.ok);
    const u = await apply.undoChange(s.api, a.change);
    assert.equal(u.ok, true, JSON.stringify(u));
    assert.deepEqual([on('tone'), on('main')], [true, false]);
    // place and depth of one prompt
    const p = await apply.applyProposal(s.api, o('injection_position', 1, 'tone')), d = await apply.applyProposal(s.api, o('injection_depth', 2, 'tone'));
    assert.ok(p.ok && d.ok);
    assert.equal((await apply.undoChange(s.api, p.change)).ok, true);
    assert.deepEqual([now().prompts[2].injection_position, now().prompts[2].injection_depth], [0, 2]);
    // changed by hand since: readable, and only this one goes back
    const r = await apply.applyProposal(s.api, o('role', 'user', 'tone'));
    const f = now(); f.prompts[2].role = 'assistant'; f.prompts[2].content = 'By hand.'; s.write('Default', f); s.st.memory.Default = f; s.select('Default');
    const c = await apply.undoChange(s.api, r.change);
    assert.deepEqual(c.conflict, { current: 'assistant', before: 'system', after: 'user' });
    assert.equal((await apply.undoChange(s.api, r.change, { choice: 'mine' })).ok, true);
    assert.deepEqual([now().prompts[2].role, now().prompts[2].content], ['system', 'By hand.']);
});

test('review: a prompt that was in no order is taken out of it again', async () => {
    const s = fakePresets();
    const p = JSON.parse(fs.readFileSync(s.file('Story'), 'utf8'));
    p.prompts.push({ identifier: 'extra', name: 'Extra', content: 'x', role: 'system' });
    s.write('Story', p); s.st.memory.Story = p;
    const r = await apply.applyProposal(s.api, { op: 'set_preset_prompt_option', name: 'Story', identifier: 'extra', key: 'enabled', value: true, why: 'x' });
    await apply.applyProposal(s.api, { op: 'edit_preset_setting', name: 'Story', key: 'temperature', value: 0.5, why: 'x' });
    assert.equal((await apply.undoChange(s.api, r.change)).ok, true);
    const n = JSON.parse(fs.readFileSync(s.file('Story'), 'utf8'));
    assert.deepEqual([n.prompt_order[1].order.some(x => x.identifier === 'extra'), n.temperature], [false, 0.5]);
});

// ---- Regexes of the preset in use ----
const RX = { op: 'add_preset_regex', name: 'Default', title: 'Status: box', pattern: '/<status>([\\s\\S]*?)<\\/status>/g', replacement: '<div>$1</div>', where: 'screen', why: 'x' };
const rxOf = p => p.extensions.regex_scripts || [];

test('a regex for the preset in use: tried on the chat for the card, saved in its place, attached; Undo byte for byte', async () => {
    const s = fakePresets();
    const scripts = [{ id: 'a', scriptName: 'A', findRegex: 'a' }, { id: 'b', scriptName: 'B', findRegex: 'b' }];
    s.write('Default', preset({ extensions: { regex_scripts: scripts, other: 1 } }));
    s.st.memory.Default = s.read('Default'); s.select('Default'); s.st.place = 1;
    const h0 = sha(s.file('Default'));
    const p = await stamped(s, { ...RX, identifier: 'tone' });
    assert.deepEqual([p.shown.before, p.shown.after, p.shown.found, p.shown.label, p.shown.problem], ['<status>calm</status>', '<div>calm</div>', 1, 'Tone', undefined]);
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    const now = s.read('Default');
    assert.deepEqual(rxOf(now).map(x => x.scriptName), ['A', 'Status: box', 'B']);
    assert.deepEqual(now.extensions.st_desktop_regex.links, { [rxOf(now)[1].id]: ['tone'] });
    assert.equal(now.extensions.other, 1);
    assert.deepEqual(s.st.working.extensions, now.extensions, 'SillyTavern works with it at once');
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.equal(sha(s.file('Default')), h0);
    assert.deepEqual(rxOf(s.st.working).length, 2);
});

test('a new regex without a prompt named finds its prompt by the format; the card says which', async () => {
    const s = fakePresets(), f = preset({ extensions: { regex_scripts: [] } }); f.prompts.find(x => x.identifier === 'tone').content = 'End with <status>mood</status>.';
    s.write('Default', f); s.st.memory.Default = s.read('Default'); s.select('Default');
    const p = await stamped(s, { ...RX, identifier: undefined });
    assert.equal(p.shown.label, 'Tone');
    const r = await apply.applyProposal(s.api, p), now = s.read('Default');
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(now.extensions.st_desktop_regex.links, { [rxOf(now)[0].id]: ['tone'] });
});

test('Undo of a regex after another change to the preset takes out only that one, with its link', async () => {
    const s = fakePresets();
    const r = await apply.applyProposal(s.api, await stamped(s, { ...RX, identifier: 'tone' }));
    assert.equal(r.ok, true, r.error);
    const later = s.read('Default'); later.top_p = 0.9; later.extensions.regex_scripts.push({ id: 'mine', scriptName: 'Mine' }); later.extensions.st_desktop_regex.links.mine = ['main'];
    s.write('Default', later); s.st.memory.Default = later; s.st.working.extensions = copy(later.extensions); s.st.working.top_p_openai = 0.9;
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    const now = s.read('Default');
    assert.deepEqual([rxOf(now).map(x => x.id), now.extensions.st_desktop_regex.links, now.top_p], [['mine'], { mine: ['main'] }, 0.9]);
});

test('an edit of a regex: only what is named; changed meanwhile it is refused; Undo puts it back', async () => {
    const s = fakePresets();
    const old = { id: 'a', scriptName: 'Status', findRegex: RX.pattern, replaceString: '', placement: [2], markdownOnly: true, promptOnly: false, extra: 1 };
    s.write('Default', preset({ extensions: { regex_scripts: [old] } })); s.st.memory.Default = s.read('Default'); s.select('Default');
    const p = await stamped(s, { op: 'edit_preset_regex', name: 'Default', regex: 'a', replacement: '<b>$1</b>', why: 'x' });
    assert.deepEqual([p.shown.before, p.shown.was, p.shown.after, p.shown.current.scriptName], ['<status>calm</status>', '', '<b>calm</b>', 'Status']);
    const r = await apply.applyProposal(s.api, p);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(rxOf(s.read('Default')), [{ ...old, replaceString: '<b>$1</b>' }]);
    const again = await apply.applyProposal(s.api, { ...p, replacement: '<i>$1</i>' });
    assert.match(again.error, /changed since/);
    const u = await apply.undoChange(s.api, r.change);
    assert.equal(u.ok, true, u.error || JSON.stringify(u));
    assert.deepEqual(rxOf(s.read('Default')), [old]);
    assert.equal((await stamped(s, { op: 'edit_preset_regex', name: 'Default', regex: 'zz', title: 'x' })).shown.absent, true);
});

test('a regex that changes messages for good: the card says so when what it does changes', async () => {
    const s = fakePresets(), old = { id: 'a', scriptName: 'Status', findRegex: RX.pattern, replaceString: '', placement: [2], markdownOnly: false, promptOnly: false, disabled: true };
    s.write('Default', preset({ extensions: { regex_scripts: [old] } })); s.st.memory.Default = s.read('Default'); s.select('Default');
    const lasting = async more => (await stamped(s, { op: 'edit_preset_regex', name: 'Default', regex: 'a', why: 'x', ...more })).shown.lasting;
    assert.deepEqual([await lasting({ replacement: '<b>$1</b>' }), await lasting({ enabled: true }), await lasting({ title: 'New' }), await lasting({ where: 'screen' })], [true, true, undefined, undefined]);
});

test('regexes: only in the preset in use, not over unsaved changes, not on an app that can\'t, and nothing bad gets through Apply', async () => {
    const s = fakePresets();
    const says = async (p, re) => { const c = await stamped(s, p); assert.match(c.shown.problem, re); const r = await apply.applyProposal(s.api, c); assert.equal(r.ok, false); assert.match(r.error, re); };
    await says({ ...RX, name: 'Story' }, /in use/);
    await says({ ...RX, replacement: '<img src="https://x.example/$1">' }, /internet/);
    assert.match((await stamped(s, { ...RX, pattern: '/<mood>(.*)/g' })).shown.problem, /finds nothing/);
    assert.equal((await stamped(s, { ...RX, identifier: 'soon' })).shown.noPrompt, 'soon');
    assert.match((await apply.applyProposal(s.api, { ...RX, identifier: 'soon' })).error, /no prompt "soon"/);
    s.st.working.extensions = { regex_scripts: [{ id: 'unsaved' }] };
    assert.match((await apply.applyProposal(s.api, { ...RX })).error, /unsaved/);
    s.select('Default'); s.st.oldApp = true;
    await says({ ...RX }, /newer version of SillyTavern Desktop/);
    assert.equal(s.api.changes.list({}).length, 0);
    s.st.oldApp = false; s.st.allowed = false;
    const r = await apply.applyProposal(s.api, { ...RX });
    assert.equal(r.ok, true, r.error);
    assert.match(r.note, /switched off/);
});

// ---- "Default": left out of the request, the number stays (shared/modelfit.js of the app) ----
const FIT = 'st_desktop_samplers', put = (s, p) => stamped(s, { op: 'edit_preset_setting', name: 'Default', why: 'x', ...p }).then(x => apply.applyProposal(s.api, x));
test('a sampler on "default": its number stays, a number sends it again, Undo goes back', async () => {
    const s = fakePresets(), h0 = sha(s.file('Default'));
    const a = await put(s, { key: 'temperature', value: 'default' });
    assert.equal(a.ok, true, a.error);
    assert.equal(s.read('Default').temperature, 1); assert.deepEqual(s.read('Default').extensions, { [FIT]: { off: ['temperature'] } }); assert.deepEqual(s.st.working.extensions, { [FIT]: { off: ['temperature'] } });
    assert.deepEqual(await apply.currentOf(s.api, { op: 'edit_preset_setting', name: 'Default', key: 'temperature' }), { current: 'default' });
    assert.match((await put(s, { key: 'temperature', value: 'default' })).error, /already/);
    // (the same number as before: it is sent again)
    const b = await put(s, { key: 'temperature', value: 1 });
    assert.equal(b.ok, true, b.error); assert.deepEqual(s.read('Default').extensions, {}); assert.deepEqual(s.st.working.extensions, {});
    const u = await apply.undoChange(s.api, b.change); assert.equal(u.ok, true, J(u));
    assert.deepEqual(s.read('Default').extensions, { [FIT]: { off: ['temperature'] } }); assert.deepEqual(s.st.working.extensions, { [FIT]: { off: ['temperature'] } });
    // (another setting was changed since: only this one goes back)
    s.write('Default', { ...s.read('Default'), top_p: 0.9, extensions: { [FIT]: { off: ['temperature', 'top_k'] } } }); s.st.memory.Default = s.read('Default'); s.select('Default');
    const w = await apply.undoChange(s.api, a.change); assert.equal(w.ok, true, J(w));
    assert.deepEqual([s.read('Default').temperature, s.read('Default').top_p, s.read('Default').extensions], [1, 0.9, { [FIT]: { off: ['top_k'] } }]);
    assert.notEqual(sha(s.file('Default')), h0);
});

test('"default" is only for samplers, an unsaved switch is refused, and an older app is told apart', async () => {
    const s = fakePresets();
    assert.equal((await put(s, { key: 'openai_max_tokens', value: 'default' })).ok, false);
    s.st.working.extensions = { [FIT]: { off: ['temperature'] } };
    assert.match((await put(s, { key: 'temperature', value: 0.5 })).error, /unsaved/);
    // (an unsaved switch at another slider stays)
    s.st.working.extensions = { [FIT]: { off: ['top_p'] } }; assert.equal((await put(s, { key: 'temperature', value: 'default' })).ok, true);
    assert.deepEqual([s.st.working.extensions[FIT].off, s.read('Default').extensions[FIT].off], [['top_p', 'temperature'], ['temperature']]);
    assert.equal((await put(s, { key: 'temperature', value: 1 })).ok, true);
    s.st.fits = false; assert.match((await put(s, { key: 'temperature', value: 'default' })).error, /SillyTavern\+ switched on/); delete s.st.fits;
    s.select('Default'); s.st.oldApp = true;
    assert.match((await put(s, { key: 'temperature', value: 'default' })).error, /newer version/);
    assert.equal((await put(s, { key: 'temperature', value: 0.5 })).ok, true);
});

test('Reasoning effort: a level SillyTavern has no word for is kept beside the nearest one', async () => {
    const s = fakePresets();
    const a = await put(s, { key: 'reasoning_effort', value: 'xhigh' });
    assert.equal(a.ok, true, a.error); assert.equal(s.read('Default').reasoning_effort, 'high'); assert.deepEqual(s.read('Default').extensions, { [FIT]: { effort: 'xhigh' } });
    const b = await put(s, { key: 'reasoning_effort', value: 'high' });
    assert.equal(b.ok, true, b.error); assert.equal(s.read('Default').reasoning_effort, 'high'); assert.deepEqual(s.read('Default').extensions, {});
    const u = await apply.undoChange(s.api, b.change); assert.equal(u.ok, true, J(u)); assert.deepEqual(s.st.working.extensions, { [FIT]: { effort: 'xhigh' } });
});
