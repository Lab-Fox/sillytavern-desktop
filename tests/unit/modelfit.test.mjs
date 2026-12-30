// The settings that fit the model (shared/modelfit.js, Batches 62 to 64): Default, what a model doesn't take, its levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../shared/modelfit.js';
const { FIELDS, KEY, apply, chosen, fit, levelFor, limit, named, read, refuse, refusedOf, way, withBody, write } = F;
import { explain } from '../../shared/notices.js';

const yaml = { parse: t => JSON.parse(t) }, IDS = FIELDS.map(f => f.id);
const out = r => IDS.filter(id => r.fields[id].use === false), body = more => ({ chat_completion_source: 'openrouter', model: 'm', ...Object.fromEntries(IDS.map(id => [id, 1])), max_tokens: 300, ...more });

test('what the preset keeps', () => {
    assert.deepEqual(read(undefined), { off: [], effort: '' }); assert.deepEqual(read({ [KEY]: { off: 'top_k', effort: 'huge' } }), { off: [], effort: '' });
    const was = { regex_scripts: [1], [KEY]: { off: ['top_p'] } }, e = write(was, { off: ['top_k', 'temperature'], effort: 'xhigh' });
    assert.notEqual(e, was); assert.deepEqual(was[KEY], { off: ['top_p'] }); assert.equal(e.regex_scripts, was.regex_scripts);
    assert.deepEqual(read(e), { off: ['temperature', 'top_k'], effort: 'xhigh' });
    assert.deepEqual(write(e, {}), { regex_scripts: [1] }); assert.deepEqual(write(undefined, {}), {});
});
test('Default leaves a field out, nothing else changes', () => {
    const d = body(), r = apply(d, { off: ['top_k', 'temperature'] });
    assert.deepEqual(r.left, { temperature: 1, top_k: 1 }); assert.ok(!('top_k' in d) && !('temperature' in d)); assert.equal(d.top_p, 1); assert.equal(d.max_tokens, 300); assert.equal(r.body, null);
    const same = body({ reasoning_effort: 'high' }), copy = structuredClone(same); apply(same, { fields: fit({ source: 'custom', model: 'x' }).fields }); assert.deepEqual(same, copy);
});
test('given by hand stays, unless it is an error for the model', () => {
    const d = body(); apply(d, { off: ['temperature'], kept: ['temperature'] }); assert.equal(d.temperature, 1);
    const k = body(), f = fit({ source: 'moonshot', model: 'kimi-k3' }); apply(k, { fields: f.fields, kept: ['temperature', 'top_k'] }); assert.ok(!('temperature' in k) && k.top_k === 1);
});
test('nothing known: nothing is hidden, no levels', () => {
    for (const source of ['custom', 'openrouter', 'nanogpt', 'zai', 'moonshot', 'claude', 'openai', 'google', 'fireworks', 'siliconflow', 'x']) { const r = fit({ source, model: 'something-new-1' }); if (source !== 'claude') assert.deepEqual(out(r), [], source); assert.equal(r.effort, undefined, source); }
    assert.deepEqual(out(fit({ source: 'openrouter', model: 'a/b', entry: { id: 'a/b' } })), []);
    assert.deepEqual(out(fit({ source: 'custom', model: 'x', sends: IDS.filter(i => i !== 'top_a') })), ['top_a']); // (SillyTavern doesn't send it)
});
test('OpenRouter: the list, and the chosen providers', () => {
    const entry = { supported_parameters: ['temperature', 'top_p', 'top_k', 'reasoning'], default_parameters: { temperature: 1, top_p: null }, reasoning: { supported_efforts: ['max', 'high', 'low'] } }, ask = more => fit({ source: 'openrouter', model: 'z-ai/glm-5.3', entry, ...more });
    let r = ask(); assert.deepEqual(out(r), ['frequency_penalty', 'presence_penalty', 'repetition_penalty', 'min_p', 'top_a']); assert.equal(r.fields.temperature.def, 1); assert.equal(r.fields.top_p.def, undefined); assert.deepEqual(r.effort, ['low', 'high', 'max']);
    r = ask({ route: [{ name: 'A', params: ['temperature', 'min_p', 'reasoning'] }, { name: 'B', params: ['temperature'] }] }); assert.ok(r.fields.min_p.use && r.fields.min_p.some && !r.fields.temperature.some); assert.ok(out(r).includes('top_k')); assert.deepEqual(ask({ route: [] }).fields.top_k.use, true);
    assert.deepEqual(fit({ source: 'openrouter', model: 'm', entry: { supported_parameters: ['temperature'] } }).effort, []); assert.equal(fit({ source: 'openrouter', model: 'm', entry: { supported_parameters: ['reasoning'], reasoning: { mandatory: true } } }).effort, undefined);
});
test('NanoGPT: only what no provider takes is out', () => {
    const p = (provider, supported_parameters, maximum) => ({ provider, status: 'declared', supported_parameters, constraints: { temperature: { minimum: 0, maximum } } });
    const entry = { reasoning: { supported_efforts: ['low', 'high', 'max'] }, sampling_parameters: { status: 'partial', supported_parameters: ['temperature'], providers: [p('zai', ['temperature', 'top_k'], 1), p('b', ['temperature', 'min_p'], 2)] } }, ask = (e = entry, route) => fit({ source: 'nanogpt', model: 'm', entry: e, route });
    let r = ask(); assert.deepEqual(out(r), ['frequency_penalty', 'presence_penalty', 'top_p', 'repetition_penalty', 'top_a']); assert.ok(r.fields.top_k.some && r.fields.min_p.some); assert.equal(r.fields.temperature.max, 2); assert.equal(r.fields.temperature.someMax, 1);
    assert.match(limit(r.fields.temperature, 1.2), /Some providers.*1\./); assert.match(limit(r.fields.temperature, 2.1), /at most 2\./); assert.equal(limit(r.fields.temperature, 1), '');
    r = ask(entry, 'zai'); assert.ok(out(r).includes('min_p')); assert.equal(r.fields.temperature.max, 1);
    const unsure = structuredClone(entry); unsure.sampling_parameters.providers.push({ provider: 'c', status: 'unknown' }); assert.deepEqual(out(ask(unsure)), []);
    assert.deepEqual(out(ask({ sampling_parameters: { status: 'unknown' }, supported_parameters: [] })), []); assert.deepEqual(ask({ sampling_parameters: { status: 'unknown' }, supported_parameters: ['tools'] }).effort, []);
});
test('what the makers write', () => {
    const f = (source, model, more) => fit({ source, model, ...more });
    assert.equal(f('zai', 'glm-5.3').fields.temperature.max, 1); assert.equal(f('zai', 'glm-5.3').fields.top_p.def, 0.95); assert.deepEqual(f('zai', 'glm-5.3-flash').effort, ['low', 'high', 'max']); assert.deepEqual(f('zai', 'glm-5.2').effort, ['high', 'max']);
    for (const m of ['glm-5', 'glm-5.1', 'glm-5-turbo', 'glm-5v-turbo', 'glm-4.7', 'glm-4.5-air']) assert.deepEqual(f('zai', m).effort, [], m);
    assert.deepEqual(out(f('moonshot', 'kimi-k3')), ['temperature', 'frequency_penalty', 'presence_penalty', 'top_p']); assert.equal(f('moonshot', 'kimi-k3').fields.temperature.def, 1); assert.deepEqual(f('moonshot', 'kimi-k3.2-flash').effort.length, 5); assert.deepEqual(f('moonshot', 'kimi-k2.6').effort, []);
    assert.deepEqual(out(f('claude', 'claude-opus-5-5')), IDS); assert.deepEqual(out(f('claude', 'claude-sonnet-4-6')), []); assert.deepEqual(out(f('claude', 'claude-sonnet-4-6', { effort: 'high' })), ['top_k']); assert.deepEqual(out(f('claude', 'claude-haiku-4-5', { effort: 'high' })), IDS);
    assert.equal(f('claude', 'claude-haiku-4-5').effort, undefined); assert.deepEqual(f('claude', 'claude-opus-4-6').effort, ['low', 'medium', 'high', 'max']);
    assert.ok(out(f('deepseek', 'deepseek-flash', { thoughts: true })).includes('temperature')); assert.equal(f('deepseek', 'deepseek-flash', { thoughts: true }).fields.top_p.use, true); assert.equal(f('deepseek', 'deepseek-v4-pro', { thoughts: true }).fields.top_p.use, false); assert.equal(f('deepseek', 'deepseek-v4-pro', { thoughts: false }).fields.temperature.use, true);
    for (const [m, n] of [['gpt-5', 4], ['gpt-5-chat-latest', undefined], ['gpt-5.4-mini', 5], ['gpt-4.1', 0], ['gpt-4o', 0], ['gpt-6-astra', 5], ['gpt-6.1-terra', 6], ['gpt-6.3-astra', 4], ['o3-mini', 3]]) assert.equal(f('openai', m).effort?.length, n, m);
    for (const [m, n] of [['gemini-4-neon', 4], ['gemini-4-carbon', 3], ['gemini-3.1-pro-preview', 3], ['gemini-3.6-flash', 4], ['gemini-3.1-flash-lite', 4], ['gemini-2.5-pro', undefined], ['gemini-3.1-flash-image', undefined], ['gemma-3-4b-it', 0]]) assert.equal(f('makersuite', m).effort?.length, n, m);
    assert.deepEqual(out(f('makersuite', 'gemini-3.8-flash')), IDS); assert.deepEqual(out(f('makersuite', 'gemini-3.1-pro-preview')), []);
});
test('a level is the one that is there, or the next one up', () => {
    const GLM = ['low', 'high', 'max'], C46 = ['low', 'medium', 'high', 'max'];
    assert.equal(levelFor(GLM, 'auto'), ''); assert.equal(levelFor(GLM, 'max'), 'max'); assert.equal(levelFor(GLM, 'min'), 'low'); assert.equal(levelFor(GLM, 'medium'), 'high'); assert.equal(levelFor(C46, 'high', 'xhigh'), 'max'); assert.equal(levelFor(['low', 'high'], 'high', 'xhigh'), 'high');
    assert.equal(levelFor(['none', 'low', 'high'], 'min'), 'low'); assert.equal(levelFor(['none', 'low', 'high'], 'min', '', { off: true }), 'none'); assert.equal(levelFor(['none', 'low'], 'min', 'none'), 'none'); assert.equal(levelFor(GLM, 'min', 'none'), 'low'); assert.equal(levelFor([], 'max'), ''); assert.equal(levelFor(undefined, 'max'), '');
    for (const l of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) { const c = chosen(l); assert.equal(levelFor(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], c.wish, c.exact), l); assert.ok(['min', 'low', 'medium', 'high', 'max'].includes(c.wish)); }
});
test('the way to each service', () => {
    const send = (source, model, levels, level, more = {}) => { const d = { chat_completion_source: source, model, reasoning_effort: 'high', include_reasoning: true, ...more }, r = apply(d, { levels, level }); return [d.reasoning_effort, r.body]; }, L = ['low', 'high', 'xhigh', 'max'];
    assert.deepEqual(send('openrouter', 'm', L, 'max'), ['max', null]); assert.deepEqual(send('nanogpt', 'm', L, 'max'), ['max', { reasoning: { effort: 'max' } }]); assert.deepEqual(send('nanogpt', 'm', L, 'high'), ['max', null]); assert.deepEqual(send('nanogpt', 'm', L, 'low'), ['medium', null]);
    assert.deepEqual(send('zai', 'glm-5.3', L, 'max'), [undefined, { reasoning_effort: 'max' }]); assert.deepEqual(send('zai', 'glm-5.2', L, 'max', { include_reasoning: false }), [undefined, null]); assert.deepEqual(send('claude', 'c', L, 'xhigh'), ['high', { output_config: { effort: 'xhigh' } }]);
    assert.deepEqual(send('makersuite', 'gemini-4-neon', L, 'xhigh')[1], { generationConfig: { thinkingConfig: { thinkingLevel: 'XHIGH' } } }); assert.deepEqual(send('openrouter', 'm', [], ''), [undefined, null]); assert.deepEqual(send('openrouter', 'm', undefined, ''), ['high', null]); assert.deepEqual(send('openrouter', 'm', L, ''), ['high', null]);
    assert.equal(way('openrouter', 'm', 'low').effort, 'low');
});
test('what the user added wins', () => {
    assert.deepEqual(JSON.parse(withBody(yaml, '', { a: 1 })), [{ a: 1 }]); assert.deepEqual(JSON.parse(withBody(yaml, '{"a":2}', { a: 1 })), [{ a: 1 }, { a: 2 }]); assert.deepEqual(JSON.parse(withBody(yaml, '[{"a":2},{"b":1}]', { a: 1 })), [{ a: 1 }, { a: 2 }, { b: 1 }]); assert.deepEqual(JSON.parse(withBody(yaml, 'broken: [', { a: 1 })), [{ a: 1 }]);
});
test('a refusal is remembered for that model only', () => {
    let d = refuse(undefined, 'openrouter', 'a/b', 'top_k'); d = refuse(d, 'openrouter', 'a/b', 'effort'); assert.deepEqual(refusedOf(d, 'openrouter', 'a/b'), ['top_k', 'effort']); assert.deepEqual(refusedOf(d, 'nanogpt', 'a/b'), []); assert.deepEqual(refusedOf(d, 'openrouter', 'constructor'), []);
    const r = fit({ source: 'openrouter', model: 'a/b', refused: refusedOf(d, 'openrouter', 'a/b') }); assert.deepEqual(out(r), ['top_k']); assert.ok(r.fields.top_k.refused && r.effortRefused); assert.deepEqual(r.effort, []);
    d = refuse(d, 'openrouter', 'a/b', 'top_k', false); d = refuse(d, 'openrouter', 'a/b', 'effort', false); assert.deepEqual(d, { no: {} });
});
test('an error that names a setting', () => {
    assert.equal(named('Unsupported parameter: top_k', ['top_k'])?.id, 'top_k'); assert.equal(named('Unsupported parameter: top_k', ['top_p']), null); assert.equal(named('invalid temperature: only 1 is allowed', IDS)?.id, 'temperature'); assert.equal(named("reasoning_effort 'max' is not supported", ['effort'])?.id, 'effort'); assert.equal(named('stop_pattern', IDS), null);
    const e = explain({ title: 'Chat Completion API', message: 'Bad request: top_k' }, s => s, { extras: true, about: { id: 'top_k', name: 'Top K' } }); assert.equal(e.step.act, 'leave'); assert.equal(e.about, 'top_k'); assert.match(e.hint, /Top K/);
    assert.equal(explain({ title: 'Chat Completion API', message: 'Rate limit: temperature' }, s => s, { about: { id: 'temperature', name: 'T' } }).step.act, 'again');
});

test('an exact level counts only while SillyTavern\'s own setting still says the same', () => {
    const l = ['low', 'high', 'xhigh', 'max'];
    assert.equal(F.levelFor(l, 'high', 'xhigh'), 'xhigh'); assert.equal(F.levelFor(l, 'low', 'xhigh'), 'low'); assert.equal(F.levelFor(l, 'auto', 'xhigh'), '');
});

test('a setting of a whole preset, for Compare', () => {
    const p = { temperature: 1, top_k: 0, reasoning_effort: 'high', extensions: { [F.KEY]: { off: ['top_k'], effort: 'xhigh' } } };
    assert.deepEqual(['temperature', 'top_k', 'reasoning_effort'].map(k => F.valueIn(p, k)), [undefined, '', 'xhigh']);
    assert.equal(F.valueIn({ ...p, reasoning_effort: 'low' }, 'reasoning_effort'), undefined); assert.equal(F.valueIn({}, 'top_k'), undefined);
});
