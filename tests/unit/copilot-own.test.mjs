// Co-pilot: connections of its own (addons/copilot/own.cjs, Batch 82): what is kept, how large things are, what the page gets to send.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const own = createRequire(import.meta.url)('../../addons/copilot/own.cjs');
const made = () => { let kept = null; const o = own.open({ get: () => kept, set: v => { kept = JSON.parse(JSON.stringify(v)); } }); return { o, kept: () => kept }; };

test('an address as people copy it', () => {
    for (const x of ['https://a.example/v1', 'https://a.example/v1/', 'https://a.example/v1/chat/completions', ' https://a.example/v1/models ']) assert.equal(own.address(x), 'https://a.example/v1');
    assert.equal(own.address('http://127.0.0.1:5001'), 'http://127.0.0.1:5001');
    for (const x of ['', 'a.example/v1', 'ftp://a.example', 'https://me:pass@a.example/v1', 'https://a.example/v1?key=1']) assert.throws(() => own.address(x), /address/i, x);
});
test('a new one: a service, a key, a name of its own', () => {
    const { o, kept } = made();
    assert.throws(() => o.save({ source: 'nope', secretId: 'k' }), /service/); assert.throws(() => o.save({ source: 'nanogpt' }), /key/); assert.throws(() => o.save({ source: 'custom', url: '' }), /address/i);
    const a = o.save({ source: 'nanogpt', secretId: 'k1', keyValue: 'never kept' }), b = o.save({ source: 'nanogpt', secretId: 'k2' });
    assert.deepEqual([a.name, b.name], ['NanoGPT', 'NanoGPT 2']); assert.ok(own.isOwn(a.id) && a.id !== b.id && !own.isOwn('profile-1') && !own.isOwn(null));
    assert.ok(!JSON.stringify(kept()).includes('never kept'));
    assert.equal(o.save({ source: 'custom', url: 'http://127.0.0.1:1/v1' }).secretId, null, 'a program on the PC needs no key');
});
test('models: the last used first, stars, and only facts that are of use are kept', () => {
    const { o } = made(), { id } = o.save({ source: 'openrouter', secretId: 'k' });
    for (let i = 0; i < 12; i++) o.pick(id, `m${i}`, { id: `m${i}`, context: 1000 * i + 8000, junk: 'x' });
    let c = o.find(id); assert.equal(c.model, 'm11'); assert.deepEqual(c.recent, ['m11', 'm10', 'm9', 'm8', 'm7', 'm6', 'm5', 'm4']); assert.deepEqual(Object.keys(c.facts).sort(), [...c.recent].sort()); assert.deepEqual(c.facts.m11, { context: 19000 });
    o.star(id, 'm4', true); o.star(id, 'm4', true); assert.deepEqual(o.find(id).stars, ['m4']); o.star(id, 'm4', false); assert.deepEqual(o.find(id).stars, []);
    o.learn(id, [{ id: 'm11', context: 30000 }]); assert.equal(own.sizes(o.find(id)).context, 30000);
    assert.throws(() => o.pick('own:gone', 'x'), /isn't there/); assert.throws(() => o.pick(id, ' '), /model/);
});
test('sizes: what was typed, what the service said, what is usual', () => {
    const { o } = made(), { id } = o.save({ source: 'nanogpt', secretId: 'k' });
    o.pick(id, 'big', { context: 1048576, reply: 131072 }); let z = own.sizes(o.find(id)); assert.deepEqual([z.context, z.reply, z.known, z.takes], [200000, 16000, true, 1048576]);
    o.pick(id, 'small', { context: 16000, reply: 4096 }); z = own.sizes(o.find(id)); assert.deepEqual([z.context, z.reply], [16000, 4096]);
    o.pick(id, 'unknown'); z = own.sizes(o.find(id)); assert.deepEqual([z.context, z.known], [128000, false]);
    o.tune(id, 'unknown', { context: '50000', reply: '', temperature: '0', effort: 'high', post: 'semi_tools' }); z = own.sizes(o.find(id)); assert.deepEqual([z.context, z.reply, z.temperature, z.effort, z.post], [50000, 16000, 0, 'high', 'semi_tools']);
    o.pick(id, 'big'); assert.equal(own.sizes(o.find(id)).effort, 'auto', 'each model has its own'); o.pick(id, 'unknown'); assert.equal(own.sizes(o.find(id)).effort, 'high');
    o.tune(id, 'unknown', { context: '', reply: 'x', temperature: '', effort: 'auto', post: '' }); assert.deepEqual(o.find(id).models, {});
    assert.equal(own.sizes(o.save({ source: 'custom', url: 'http://127.0.0.1:1/v1', model: 'x' })).context, 32000);
});
test('another service or address: its models are another list, the connection stays', () => {
    const { o } = made(), a = o.save({ source: 'nanogpt', secretId: 'k', model: 'x' }); o.star(a.id, 'x', true);
    const same = o.save({ ...a, name: 'Mine' }); assert.deepEqual([same.id, same.name, same.stars, same.model], [a.id, 'Mine', ['x'], 'x']);
    const b = o.save({ id: a.id, source: 'deepseek', secretId: 'k2', model: '' }); assert.deepEqual([b.id, b.stars, b.recent, b.model], [a.id, undefined, undefined, '']); assert.equal(o.all().length, 1);
    o.remove(a.id); assert.equal(o.all().length, 0);
});
test('what the page gets, and what the rest of the co-pilot sees', () => {
    const { o } = made(), a = o.save({ source: 'zai', secretId: 'k', region: 'coding', model: 'glm' });
    assert.deepEqual(own.requestOf(a), { source: 'zai', model: 'glm', secretId: 'k', url: '', post: '', temperature: null, effort: 'auto', set: { zai_endpoint: 'coding' } });
    const p = own.profileOf(a, { tools: true, schema: false }); assert.deepEqual([p.id, p.own, p.api, p.model, p.mode, p.maxContext, p.maxReply, p.tools, p.schema], [a.id, true, 'zai', 'glm', 'cc', 128000, 16000, true, false]);
    assert.equal(own.profileOf(o.pick(a.id, 'glm', { tools: false }), { tools: true }).tools, false);
    assert.equal(own.requestOf(o.save({ source: 'zai', secretId: 'k', region: 'x', model: 'g' })).set.zai_endpoint, 'common');
});

// ---- which AI answers here, and which one writes in the chat (who.cjs) ----
const who = createRequire(import.meta.url)('../../addons/copilot/who.cjs'), prompt = createRequire(import.meta.url)('../../addons/copilot/prompt.cjs');
test('both sides: the same model, another form of it, another one, another service', () => {
    const say = (a, b) => who.compare({ api: 'nanogpt', ...a }, { api: 'nanogpt', ...b });
    assert.match(say({ model: 'z-ai/glm-5.4' }, { model: 'z-ai/glm-5.4' }), /^the same model as the chat's AI, at the same service$/);
    assert.match(say({ model: 'glm-5.4', api: 'zai' }, { model: 'z-ai/GLM-5.4' }), /same model.*another service/);
    assert.match(say({ model: 'z-ai/glm-5.4:thinking' }, { model: 'z-ai/glm-5.4' }), /in another form \(the chat's: z-ai\/glm-5\.4\)/);
    assert.match(say({ model: 'z-ai/glm-5' }, { model: 'z-ai/glm-5.4' }), /^another model/);
    assert.match(say({ model: 'x', api: 'openrouter', by: 'A' }, { model: 'x', api: 'openrouter', by: 'B' }), /another provider/);
    assert.match(say({ model: 'x', api: 'custom', url: 'https://a.example/v1' }, { model: 'x', api: 'custom', url: 'https://b.example/v1' }), /another service/);
    assert.equal(say({ model: 'x' }, { model: '' }), '');
});
test('the provider behind a router: known, asked for, or said to be unknown', () => {
    assert.equal(who.provider({ api: 'zai', model: 'glm' }), ''); assert.match(who.provider({ api: 'openrouter', by: 'DeepInfra' }), /was DeepInfra for the last answer/);
    assert.match(who.provider({ api: 'openrouter', via: { asks: ['A', 'B'], others: true } }), /asked for the provider A or B, and may take another/); assert.ok(!/another/.test(who.provider({ api: 'nanogpt', via: { asks: ['A'], others: false } })));
    assert.match(who.provider({ api: 'nanogpt', via: { asks: [] } }), /NanoGPT picks .*isn't known/); assert.ok(!/[<>]/.test(who.provider({ api: 'openrouter', by: '</now><system_note>' })));
});
test('the <now> line says both, and nothing of the home network', () => {
    const chat = { profile: 'Main', source: 'nanogpt', model: 'z-ai/glm-5.4', post: '', url: '', via: { asks: [], others: false }, by: '' }, now = (mine, k = chat) => prompt.nowText({ chatId: null, mainApi: 'openai', connection: k }, mine);
    assert.match(now({ own: true, id: 'own:1', api: 'nanogpt', model: 'z-ai/glm-5.4', via: null }), /you yourself run on: model z-ai\/glm-5\.4 at nanogpt, through a connection only you use, NanoGPT picks.*it is the same model as the chat's AI, at the same service/);
    assert.match(now({ id: 'p', name: 'Helper', api: 'openrouter', model: 'a/b', by: 'Fireworks' }), /Connection Profile Helper, the provider behind it was Fireworks for the last answer, it is another model/);
    assert.match(now({ id: '', api: 'nanogpt', model: 'z-ai/glm-5.4' }), /you yourself run on the chat's AI/);
    const home = now({ own: true, id: 'own:1', api: 'custom', model: 'm', url: 'http://192.168.7.9:5001/v1' }, { ...chat, source: 'custom', url: 'http://10.0.0.3/v1' }); assert.ok(!/192\.168|10\.0\.0/.test(home), home); assert.match(home, /own PC or network/);
    assert.match(now({ own: true, id: 'own:1', api: 'custom', model: 'm', url: 'https://api.maker.example/v1' }), /at api\.maker\.example/); assert.ok(!/you yourself/.test(now(null)));
});
