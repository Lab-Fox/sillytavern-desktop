// The thinking format of a preset (shared/thinkformat.js, Batch 30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { begins, clean, foundIn, isThinkTag, same, split, words } from '../../shared/thinkformat.js';

const COT = { prefix: '<cot>', suffix: '</cot>' };
test('only a whole format counts', () => {
    assert.deepEqual(clean({ prefix: ' <cot> ', suffix: '</cot>\n', more: 1 }), COT);
    for (const bad of [null, undefined, 5, 'x', {}, { prefix: '<a>' }, { prefix: '', suffix: '</a>' }, { prefix: 'x'.repeat(61), suffix: 'y' }]) assert.equal(clean(bad), null);
    assert.ok(same(COT, { prefix: '<COT>', suffix: '</cot> ' })); assert.ok(!same(COT, null)); assert.ok(!same(null, null)); assert.equal(words(COT), '<cot> … </cot>'); assert.equal(words(null), '');
});
test('names of tags for thoughts, not of rules about them', () => {
    for (const n of ['think', 'Thinking', 'cot', 'thoughts', 'scene_reasoning', 'ent_think', 'chain_of_thought', 'inner_monologue']) assert.ok(isThinkTag(n), n);
    for (const n of ['thinking_rules', 'scene_analysis', 'prose', 'summary', 'plan', 'cotton', 'reasonable', 'rethink']) assert.ok(!isThinkTag(n), n);
});
test('what a preset names, the likeliest first', () => {
    const p = (name, content, role = 'system') => ({ name, content, role });
    assert.deepEqual(foundIn([p('Main', 'Write well.'), p('Steps', 'Plan between <cot> and </cot>, then the reply.')]), [{ ...COT, in: 'Steps' }]);
    // (named in passing and never closed: nothing; the one the reply begins with comes before the one named first)
    assert.deepEqual(foundIn([p('A', 'Never write <think>.')]), []);
    assert.deepEqual(foundIn([p('A', 'Not <think></think>.'), p('B', 'Use <thought> … </thought>.'), p('Prefill', 'Fine.\n<thought>\n', 'assistant')]).map(f => f.prefix), ['<thought>', '<think>']);
    assert.deepEqual(foundIn([p('Prefill', '<think>\nLet me see', 'assistant')]).map(f => f.suffix), ['</think>']);
    assert.deepEqual(foundIn([p('A', '<think></think> <cot></cot>')], ['/<cot>[\\s\\S]*?<\\/cot>/g']).map(f => f.prefix), ['<cot>', '<think>']);
    assert.deepEqual(foundIn(null), []); assert.deepEqual(foundIn([null, { name: 'x' }]), []);
});
test('one reply, as SillyTavern takes it apart', () => {
    assert.deepEqual(split('\n<COT>\nShe is tired.\n</cot>\n\nHello.', COT), { state: 'apart', reasoning: 'She is tired.', content: 'Hello.' });
    assert.deepEqual(split('She is tired.\n</cot>\nHello.', COT), { state: 'unopened', reasoning: 'She is tired.', content: 'Hello.' });
    assert.equal(split('Well: <cot>x</cot> Hello.', COT).state, 'late'); assert.equal(split('<cot>still thinking', COT).state, 'open'); assert.equal(split('Hello.', COT).state, 'none'); assert.equal(split('', COT).state, 'none'); assert.equal(split('x', null).state, 'none');
    // marks that mean something in a pattern
    assert.equal(split('[[think]] a (b) [[/think]] c', { prefix: '[[think]]', suffix: '[[/think]]' }).content, 'c');
});
test('marks a reply brings itself', () => {
    assert.deepEqual(begins('<thought>a</thought>b'), { prefix: '<thought>', suffix: '</thought>' });
    for (const t of ['<b>a</b>', 'x <think>a</think>', '<think>a', '', null, '<status>a</status>']) assert.equal(begins(t), null);
});
