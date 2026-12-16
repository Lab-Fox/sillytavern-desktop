// The co-pilot's turn (addons/copilot/main.cjs send) with a scripted model and
// a stand-in SillyTavern page: no app, no SillyTavern, no AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const main = require('../../addons/copilot/main.cjs');

const W = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'copilot-loop-'));
process.on('exit', () => fs.rmSync(W, { recursive: true, force: true }));
const ST = path.join(W, 'st');
fs.mkdirSync(path.join(ST, 'data', 'default-user', 'OpenAI Settings'), { recursive: true });
const HARBOR = { prompts: [{ identifier: 'main', name: 'Main', content: 'Write long.' }], prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }] };
fs.writeFileSync(path.join(ST, 'data', 'default-user', 'OpenAI Settings', 'Harbor.json'), JSON.stringify(HARBOR));

const world = { context: 64000, messages: 2, long: 0, cardFails: false };
const H = {}, store = {};
let replies = [], requests = [], finished = null;
const msg = i => ({ index: i, name: i % 2 ? 'Me' : 'Kit', isUser: i % 2 === 1, isSystem: false, text: `Message ${i}. ${'word '.repeat(world.long)}` });
async function page(n, a = {}) {
    switch (n) {
        case 'context': return { chatId: 'c', characterAvatar: 'kit.png', characterName: 'Kit', groupId: null, messageCount: world.messages, userName: 'Me' };
        case 'profiles': return { available: true, profiles: [], currentMaxContext: world.context, current: { mode: 'cc', url: '', api: 'openai', model: 'm', maxContext: world.context } };
        case 'personaState': return { current: 'me.png', exists: true, avatar: 'me.png', descriptor: { description: '' } };
        case 'presetState': return { ready: true, exists: a.name === 'Harbor', selected: 'Harbor', isSelected: false, names: ['Harbor'], characters: [], groups: [], controls: {} };
        case 'version': return { version: '1.19.0' };
        case 'overview': return { characters: { count: 1, recent: [] }, groups: 0, lorebooks: { count: 1, list: [] }, presets: { count: 1, list: [] }, personas: { count: 1, list: [] } };
        case 'now': return { chatId: 'c', characterName: 'Kit', characterAvatar: 'kit.png', messageCount: world.messages, mainApi: 'openai' };
        case 'lists': return { characters: [{ avatar: 'kit.png', name: 'Kit' }], personas: [], presets: ['Harbor'], lorebooks: ['Harbor'] };
        case 'tokenCounts': return { counts: a.texts.map(t => Math.ceil(t.length / 4)) };
        case 'character': return { avatar: 'kit.png', name: 'Kit', description: 'Kit is tall.' };
        case 'persona': return { avatar: null, name: 'Me', description: '' };
        case 'chatMessages': return { chatId: 'c', total: world.messages, messages: Array.from({ length: a.to - a.from + 1 }, (_, i) => msg(a.from + i)) };
        case 'chatState': return { chatId: 'c', length: 2, messages: (a.indexes || []).filter(i => i < 2).map(i => ({ index: i, message: { name: 'Kit', mes: `Message ${i}.` } })) };
        case 'generate': {
            requests.push(a.messages);
            const r = replies.shift();
            if (r === undefined) throw new Error('no reply scripted');
            return { text: typeof r === 'string' ? r : JSON.stringify(r) };
        }
        default: throw new Error(`page ${n}`);
    }
}
const api = {
    dir: W, appVersion: '1.9.0', changes: { prune() {} }, on() {},
    storage: { get: (k, d) => store[k] ?? d, set: (k, v) => { store[k] = v; } },
    sidepanel: { handle: (n, f) => { H[n] = f; }, send: m => { if (m.type === 'turn' && m.done) finished?.(); } },
    sillytavern: {
        folder: () => ST, info: () => ({ running: true }), page,
        request: async (m, u, b) => {
            if (u.includes('users/me')) return { handle: 'default-user' };
            if (u.includes('characters/get')) { if (world.cardFails) throw new Error('User accounts are on.'); if (b.avatar_url !== 'kit.png') throw new Error('404'); return { name: 'Kit', data: { description: 'Kit is tall.', scenario: 'A dock.' } }; }
            // (an entry without "constant" or "comment", as some imports leave it)
            return { entries: { 0: { uid: 0, key: ['mill'], content: 'The mill.' } } };
        },
    },
};
main.activate(api);
const tab = { kind: 'main', folder: ST };
async function turn(text, script) {
    await H.sessionNew(tab);
    replies = [...script]; requests = [];
    const p = new Promise(r => { finished = r; });
    await H.send(text);
    await p;
    const s = (await H.state(tab)).current;
    const msgs = s.messages.slice(1);
    return { s, msgs, proposals: msgs.flatMap(m => m.proposals || []), dropped: msgs.flatMap(m => m.dropped || []).map(d => d.error) };
}
const bad = { op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'nope', replace: 'x' };
const good = { ...bad, find: 'tall', replace: 'short' };
const entry = { op: 'add_lorebook_entry', book: 'Harbor', comment: 'Mill', keys: ['mill'], content: 'The old mill.' };

test('a copy of a preset and a change to it in one reply: both stay', async () => {
    const r = await turn('Duplicate my Harbor preset, with a shorter main prompt', [{ say: 'A copy.', proposals: [{ op: 'create_preset', name: 'Harbor short', from: 'Harbor' }, { op: 'edit_preset_prompt', name: 'Harbor short', identifier: 'main', set: 'Short.' }] }]);
    assert.equal(requests.length, 1);
    assert.equal(r.proposals.length, 2);
});

test('a field the file doesn\'t have is not "no such entry"', async () => {
    const r = await turn('Make the mill entry in lorebook Harbor constant', [{ say: 'ok', proposals: [{ op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'constant', set: true }] }]);
    assert.equal(requests.length, 1);
    assert.equal(r.proposals.length, 1);
});

test('something that couldn\'t be read keeps its card (Apply says why)', async () => {
    world.cardFails = true;
    const r = await turn('Make the card description shorter', [{ say: 'ok', proposals: [{ op: 'edit_card', avatar: 'kit.png', field: 'description', set: 'Short.' }] }]);
    world.cardFails = false;
    assert.equal(requests.length, 1);
    assert.equal(r.proposals.length, 1);
});

test('what isn\'t there goes back once, then is left out', async () => {
    const none = [{ op: 'edit_lorebook_entry', book: 'Harbor', uid: 9, field: 'content', set: 'x' }, { op: 'edit_card', avatar: 'nobody.png', field: 'scenario', set: 'x' }, { op: 'add_lorebook_entry', book: 'Nowhere', keys: ['a'], content: 'x' }, { op: 'edit_preset_setting', name: 'Gone', key: 'temperature', value: 1 }, { op: 'edit_preset_prompt', name: 'Harbor', identifier: 'zzz', set: 'x' }, { op: 'edit_message', index: 40, set: 'x' }];
    const r = await turn('Fix it', [{ say: 'ok', proposals: none }, { say: 'ok', proposals: none }]);
    assert.equal(requests.length, 2);
    assert.equal(r.proposals.length, 0);
    const told = requests[1].at(-1).content;
    for (const re of [/proposals\[0\].*no entry 9/, /proposals\[1\].*no character nobody\.png/, /proposals\[2\].*no lorebook "Nowhere"/, /proposals\[3\].*no preset "Gone"/, /proposals\[4\].*no prompt "zzz"/, /proposals\[5\].*no message 40/]) assert.match(told, re);
});

test('a "new" lorebook that exists already doesn\'t make its entries asked for', async () => {
    const r = await turn('Make a new lorebook for this world', [{ say: 'ok', proposals: [{ op: 'create_lorebook', name: 'Harbor' }, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 0, field: 'content', set: 'changed' }, entry] }]);
    assert.deepEqual(r.proposals.map(p => !!p.outside), [false, true, true]);
    const n = await turn('Make a new lorebook for this world', [{ say: 'ok', proposals: [{ op: 'create_lorebook', name: 'Saltmarsh' }, { ...entry, book: 'Saltmarsh' }] }]);
    assert.deepEqual(n.proposals.map(p => !!p.outside), [false, false]);
});

test('the model sends everything again: nothing is shown twice', async () => {
    const r = await turn('Fix the card and add an entry to lorebook Harbor', [{ say: 'Two.', proposals: [entry, bad] }, { say: 'Two.', proposals: [{ ...entry, content: 'The old mill, again.' }, good] }]);
    assert.deepEqual(r.proposals.map(p => p.op), ['add_lorebook_entry', 'edit_card']);
    assert.equal(r.proposals[1].find, 'tall');
});

test('a reply without words whose change was misquoted: the second request says what was wrong', async () => {
    const r = await turn('Fix the card description', [{ proposals: [bad] }, { proposals: [good] }]);
    assert.notDeepEqual(requests[0], requests[1]);
    assert.match(requests[1].at(-1).content, /isn't in the text/);
    assert.equal(r.proposals.length, 1);
});

test('the simpler instructions come after a wrong format, not after an empty reply or a wrong key', async () => {
    assert.ok(!(await turn('Hi', ['', { say: 'Hello.' }])).s.guided);
    assert.ok(!(await turn('Hi', [{ say: '', proposals: [{ op: 'edit_preset_setting', name: 'Harbor', key: 'proxy', value: 1 }] }, { say: 'Hello.' }])).s.guided);
    assert.equal((await turn('Hi', ['just prose', { say: 'Hello.' }])).s.guided, true);
});

test('the start of the request stays the same from turn to turn', async () => {
    await turn('One', [{ say: 'a' }]);
    const first = requests[0][0].content;
    replies = [{ say: 'b' }];
    const p = new Promise(r => { finished = r; });
    await H.send('Two');
    await p;
    assert.equal(requests[1][0].content, first);
});

test('a small context: the oldest of the last 20 messages are left out, not the whole request', async () => {
    Object.assign(world, { context: 8192, messages: 40, long: 130 });
    const r = await turn('What happened so far?', [{ say: 'A lot.' }]);
    const last = requests[0].at(-1).content;
    const view = await H.context();
    Object.assign(world, { context: 64000, messages: 2, long: 0 });
    assert.equal(r.msgs[0].content, 'A lot.', JSON.stringify(r.msgs));
    assert.ok(last.includes('#39 Me (user): Message 39.') && !last.includes('#20 Kit: Message 20.'), last.slice(0, 300));
    assert.match(last, /messages \d+–39 \(older ones left out/);
    const size = requests[0].reduce((n, m) => n + Math.ceil(m.content.length / 4), 0);
    assert.ok(size + 2048 <= 8192, String(size));
    assert.equal(view.over, false);
    assert.equal(view.shortened, true);
});

test('nothing to shorten: the request is refused as before', async () => {
    Object.assign(world, { context: 8192, messages: 5, long: 6000 });
    const r = await turn('What happened?', []);
    Object.assign(world, { context: 64000, messages: 2, long: 0 });
    assert.equal(requests.length, 0);
    assert.match(r.msgs.at(-1).error, /too big/);
});
