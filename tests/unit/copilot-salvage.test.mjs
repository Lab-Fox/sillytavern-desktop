// A reply whose JSON never ends (addons/copilot/protocol.cjs salvage): what is whole in it is used, not asked for again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { salvage, parse } = createRequire(import.meta.url)('../../addons/copilot/protocol.cjs');
const A = '{"op":"create_lorebook","name":"A","why":"x"}';
const of = t => { const s = salvage(t); if (!s) return null; const p = parse(s.text); assert.ok(p.ok, `${s.text}: ${p.error}`); return [p.reply.say, p.reply.proposals.length, p.reply.lookups.length, s.lost, s.n]; };
test('only brackets are missing', () => {
    assert.deepEqual(of('{"say": "Hi."'), ['Hi.', 0, 0, '', 0]); assert.deepEqual(of('{"say": "Hi.", '), ['Hi.', 0, 0, '', 0]); assert.deepEqual(of(`{"say": "Hi.", "proposals": [${A}`), ['Hi.', 1, 0, '', 1]); assert.deepEqual(of(`{"say": "Hi.", "proposals": [${A}]`), ['Hi.', 1, 0, '', 0]); assert.deepEqual(of('```json\n{"say": "A {brace} and \\"quotes\\" [x"'), ['A {brace} and "quotes" [x', 0, 0, '', 0]);
});
test('a part isn\'t whole: which one', () => {
    assert.deepEqual(of('{"say": "Hi.", "proposals":\n\n'), ['Hi.', 0, 0, 'proposals', 0]); assert.deepEqual(of('{"say": "Hi.", "proposals": ['), ['Hi.', 0, 0, 'proposals', 0]); assert.deepEqual(of(`{"say": "Hi.", "proposals": [${A}, {"op":"create_lo`), ['Hi.', 1, 0, 'proposals', 1]); assert.deepEqual(of(`{"say": "Hi.", "proposals": [${A}, {"op":"x","entry":{"a":[1,2`), ['Hi.', 1, 0, 'proposals', 1]);
    assert.deepEqual(of('{"say": "I look.", "lookups":'), ['I look.', 0, 0, 'lookups', 0]); assert.deepEqual(of('{"say": "I look.", "lookups": [{"tool":"list_presets","args":{}}, {"to'), ['I look.', 0, 1, 'lookups', 1]); assert.deepEqual(of('{"say": "Hi.", "ask": {"question": "Wh'), ['Hi.', 0, 0, 'ask', 0]);
});
test('nothing whole in it, or nothing of ours: nothing', () => { for (const t of ['{"say": "never en', '', 'words', '{"other": 1', '{"say": "whole"}']) assert.equal(salvage(t), null, t); assert.equal(parse(salvage('{"think": "x", "say": "Hal').text).ok, false); });
