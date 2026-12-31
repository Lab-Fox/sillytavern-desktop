// A model's own tool calls (addons/copilot/native.cjs): the tools, what comes back, and the conversation with calls in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const n = require('../../addons/copilot/native.cjs'), p = require('../../addons/copilot/protocol.cjs'), prompt = require('../../addons/copilot/prompt.cjs'), request = require('../../addons/copilot/request.cjs'), budget = require('../../addons/copilot/budget.cjs');
const names = l => l.map(t => t.function.name), call = (name, args, id = 'x') => ({ id, name, args: typeof args === 'string' ? args : JSON.stringify(args) }), reply = r => p.parse(n.toReply(r).text);

test('every look-up and change is a tool, the quiet ones only when they are told of', () => {
    const all = names(n.tools('', prompt.opNotes('full')));
    for (const k of Object.keys(p.TOOLS)) assert.equal(all.includes(k), !p.TOOLS[k].quiet, k);
    for (const k of Object.keys(p.OPS)) assert.equal(all.includes(k), !p.OPS[k].quiet, k);
    for (const k of ['ask_user', 'remember', 'plan']) assert.ok(all.includes(k));
    assert.equal(new Set(all).size, all.length);
    assert.ok(names(n.tools('call web_search first')).includes('web_search'));
    assert.ok(!names(n.tools('', {}, { askOnly: true })).includes('edit_card'));
    for (const t of n.tools(Object.keys(p.TOOLS).concat(Object.keys(p.OPS)).join(' '), prompt.opNotes('full'))) {
        assert.match(t.function.name, /^[a-z_]{2,40}$/); assert.ok(t.function.description, t.function.name);
        for (const [k, s] of Object.entries(t.function.parameters.properties)) assert.ok(typeof s.type === 'string', t.function.name + '.' + k); // (some providers want one on each)
        for (const k of t.function.parameters.required || []) assert.ok(k in t.function.parameters.properties);
    }
    const base = prompt.base('full', true);
    assert.ok(!/Reply format|exactly one JSON object/.test(base) && /Call remember once/.test(base));
});

test('calls become the reply the co-pilot knows', () => {
    let r = reply({ text: 'Two changes.', toolCalls: [call('edit_card', { avatar: 'kit.png', field: 'tags', set: '["a", "b"]', why: 'x' }), call('create_card', { name: 'Mo', description: 'A "baker".\nTall.' }), call('remember', { about: 'user', text: 'Likes it short.' })] });
    assert.equal(r.ok, true); assert.equal(r.reply.say, 'Two changes.');
    assert.deepEqual(r.reply.proposals[0].set, ['a', 'b']); assert.equal(r.reply.proposals[1].fields.description, 'A "baker".\nTall.'); assert.equal(r.reply.remember.length, 1);
    r = reply({ toolCalls: [call('read_card', { avatar: 'kit.png' }), call('read_persona', ''), call('list_presets', '{}')] });
    assert.deepEqual(r.reply.lookups, [{ tool: 'read_card', args: { avatar: 'kit.png' } }, { tool: 'read_persona', args: { avatar: null } }, { tool: 'list_presets', args: {} }]);
    assert.equal(reply({ text: 'Which?', toolCalls: [call('ask_user', { question: 'This one?', choices: ['Yes'] })] }).reply.ask.question, 'This one?');
    assert.equal(reply({ toolCalls: [call('plan', { steps: [{ text: 'One' }, { text: 'Two', state: 'doing' }] })] }).reply.steps[1].state, 'doing');
    assert.match(reply({ toolCalls: [call('make_coffee', {})] }).error, /unknown tool/);
});

test('words alone, the other format, half a reply and broken arguments', () => {
    assert.equal(reply({ text: 'It has {{char}} and {"a": 1} in it.' }).reply.say, 'It has {{char}} and {"a": 1} in it.');
    assert.equal(reply({ text: '{"say": "Hi", "lookups": [{"tool": "list_presets"}]}' }).reply.lookups.length, 1);
    assert.equal(reply({ text: '<think>hm</think>Hello.' }).reply.say, 'Hello.');
    assert.equal(n.toReply({ text: '', reasoning: 'hm' }).text, '');
    assert.equal(reply({ text: 'And so', finish: 'length' }).cut, true);
    assert.equal(reply({ toolCalls: [call('edit_card', '{"avatar": "k')], finish: 'length' }).cut, true);
    assert.match(n.toReply({ toolCalls: [call('edit_card', '{"avatar": "k')] }).fault, /edit_card weren't valid JSON/);
    assert.equal(reply({ text: 'ok', toolCalls: [call('__proto__', {}), call('constructor', {})] }).ok, false);
});

test('the conversation: each call has its result, in order', () => {
    const L = '<lookup_results>\nAAA\n\nBB\n</lookup_results>', at = 1000;
    const talk = [{ role: 'user', content: 'Look' }, { role: 'assistant', content: 'Reading.', at, lookups: [{ tool: 'list_presets', args: {} }, { tool: 'read_card', args: { avatar: 'k' } }] }, { role: 'lookup', content: L, sizes: [3, 2], summary: ['a', 'b'] }];
    const h = n.history(talk, { thoughts: new Map([[at, 'hm']]) });
    assert.deepEqual(h.map(m => m.role), ['user', 'assistant', 'tool', 'tool']);
    assert.deepEqual(h[1].tool_calls.map(c => c.id), h.slice(2).map(m => m.tool_call_id));
    assert.equal(h[1].reasoning_content, 'hm');
    assert.match(h[2].content, /^<lookup_results>\nAAA\n<\/lookup_results>$/); assert.match(h[3].content, /\nBB\n/);
    // (an odd one goes whole with the first call)
    assert.match(n.history([talk[0], talk[1], { ...talk[2], sizes: [9, 9] }])[2].content, /AAA[\s\S]*BB/);
    // later: gone, unless it is kept
    const later = [...talk, { role: 'assistant', content: 'Here.', at: 2000, proposals: [{ op: 'edit_card', avatar: 'k', field: 'scenario', set: 'x'.repeat(900), why: '', id: 'z', state: 'applied', shown: { current: 'secret' } }], dropped: [{ index: 1, error: 'no such field' }] }, { role: 'user', content: 'Next' }];
    const g = n.history(later, { current: true }), kept = n.history(later, { current: true, whole: 5000 });
    assert.match(g[2].content, /no longer shown/); assert.ok(!g[1].reasoning_content); assert.match(kept[2].content, /AAA[\s\S]*Read for an earlier message/);
    const [c] = g[4].tool_calls, args = JSON.parse(c.function.arguments);
    assert.equal(c.function.name, 'edit_card'); assert.ok(args.set.length < 200 && !('id' in args) && !('shown' in args));
    assert.match(g[5].content, /applied\.\n\(Not shown: no such field\)/);
    // the end of the request goes on the last result, and nothing with calls is put together
    const m = request.build({ base: 'B', history: h, tail: 'T' });
    assert.equal(m.length, 5); assert.ok(m.at(-1).content.endsWith('\n\nT') && m.at(-1).tool_call_id);
});

test('older replies are shortened with their calls', async () => {
    const count = async t => t.map(x => Math.ceil(String(x).length / 4)), big = 'x'.repeat(4000);
    const older = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'Said.', tool_calls: [{ id: '1', type: 'function', function: { name: 'read_card', arguments: '{}' } }] }, { role: 'tool', tool_call_id: '1', content: big }];
    const r = await budget.fit({ system: 'S', older, running: [{ role: 'user', content: 'now' }], tail: '', maxContext: 1000, room: 200, count });
    assert.deepEqual(r.history, [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'Said.' }, { role: 'user', content: 'now' }]);
});
