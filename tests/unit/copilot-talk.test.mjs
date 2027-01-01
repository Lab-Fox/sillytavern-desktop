// One message out, a branch, back to a message (addons/copilot/talk.cjs, Batch 79): only the session's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../../addons/copilot/talk.cjs');
const card = (id, state = 'pending', more = {}) => ({ id, op: 'edit_card', state, ...(['applied', 'failed', 'undone'].includes(state) ? { change: { journal: id } } : {}), ...more });
const S = (more = {}) => ({ id: 's', name: 'Harbor', context: [], steps: [{ text: 'now' }], messages: [
    { role: 'user', content: 'one', at: 10 }, { role: 'assistant', content: 'looks', at: 11, lookups: [{}] }, { role: 'lookup', content: 'found', at: 12 }, { role: 'assistant', content: 'A', at: 13, proposals: [card('a', 'applied')] },
    { role: 'user', content: 'two', at: 20, plan: [{ text: 'before two' }] }, { role: 'assistant', content: 'B', at: 21, proposals: [card('b', 'applied'), card('c')] },
    { role: 'user', content: 'three', at: 30, plan: [{ text: 'before three' }] }, { role: 'assistant', content: 'C', at: 31, proposals: [card('d', 'undone')] }], ...more });
const said = s => s.messages.map(m => m.content).join();

test('a unit: a message of the user, or a whole answer with its look-ups', () => { const m = S().messages; assert.deepEqual([0, 1, 2, 3, 4, 5, 7].map(i => T.unitOf(m, i)), [[0, 1], [1, 4], [1, 4], [1, 4], [4, 5], [5, 6], [7, 8]]); assert.throws(() => T.unitOf(m, 9), /isn't there/);
    const two = T.without(S(), 4, 5).messages; assert.deepEqual([T.unitOf(two, 3), T.unitOf(two, 4)], [[1, 4], [4, 5]], 'two answers in a row stay two'); });
test('taken out: gone, but what is applied keeps its Undo and the AI doesn\'t hear of it', () => {
    const s = S({ summary: { upTo: 4 } }), x = T.without(s, 1, 4); assert.equal(said(x), 'one,,two,B,three,C'); const k = x.messages[1]; assert.ok(k.invalid && k.gone); assert.deepEqual(k.proposals.map(p => p.id), ['a']); assert.equal(x.summary, undefined);
    assert.equal(said(T.without(s, 4, 5)), 'one,looks,found,A,B,three,C'); assert.ok(T.without(s, 4, 5).summary, 'the record told nothing of it'); assert.equal(said(T.without(s, 7, 8)), 'one,looks,found,A,two,B,three'); assert.equal(said(s), 'one,looks,found,A,two,B,three,C', 'the one before is as it was');
});
test('a branch: up to there, with the plan of then; its cards are copies without an Undo', () => {
    const s = S({ askOnly: true, private: true, build: { x: 1 } }), b = T.branch(s, 6, { id: 'n', name: 'N' }); assert.equal(said(b), 'one,looks,found,A,two,B'); assert.deepEqual(b.steps, [{ text: 'before three' }]); assert.ok(b.askOnly && b.private && !b.build);
    const [a, ...bc] = b.messages.flatMap(m => m.proposals || []); assert.equal(a.state, 'kept'); assert.equal(a.change, undefined); assert.notEqual(a.id, 'a'); assert.deepEqual(bc.map(p => p.state), ['kept', 'pending']); assert.equal(s.messages[3].proposals[0].state, 'applied');
    assert.ok(T.branch(s, 8, { id: 'n', name: 'N' }).build, 'from the newest: what is being built goes along');
    const chain = S(); chain.messages[5].proposals = [card('x'), card('y', 'pending', { chainTo: 'x' })]; const [x, y] = T.branch(chain, 6, { id: 'n', name: 'N' }).messages[5].proposals; assert.equal(y.chainTo, x.id);
});
test('names of branches', () => { assert.equal(T.nameFor('Harbor', []), 'Harbor (branch)'); assert.equal(T.nameFor('Harbor (branch)', ['Harbor (branch)']), 'Harbor (branch 2)'); });
test('since then: what comes after, and an earlier card that was applied later; the newest first', () => {
    const at = { a: 25, b: 22, d: 31 }, r = T.since(S(), 4, p => at[p.id]); assert.equal(r.messages, 4); assert.deepEqual(r.changes.map(p => p.id), ['a', 'b']); assert.deepEqual(T.since(S(), 4, p => ({ ...at, a: 14 })[p.id]).changes.map(p => p.id), ['b']); assert.deepEqual(T.since(S(), 8, () => 99), { messages: 0, changes: [] });
});
test('back to a message, and the messages brought back with their cards as they are by now', () => {
    const s = S(), b = T.backTo(s, 4); assert.equal(said(b), 'one,looks,found,A,', 'the applied one keeps a place'); assert.deepEqual(b.steps, [{ text: 'before two' }]); assert.ok(b.messages.at(-1).gone);
    s.messages[5].proposals[0].state = 'undone'; const c = T.backTo(s, 4); assert.equal(said(c), 'one,looks,found,A'); c.messages[3].proposals[0].state = 'undone'; const r = T.bringBack(s, c); assert.equal(said(r), said(s)); assert.equal(r.messages[3].proposals[0].state, 'undone'); assert.deepEqual(r.steps, [{ text: 'now' }]);
});
test('brought back with the record of the older part; counted right when an answer was stopped while it looked things up', () => {
    const s = S({ summary: { upTo: 4, notes: 'x' } }), x = T.without(s, 1, 4); assert.equal(x.summary, undefined); assert.deepEqual(T.bringBack(s, x).summary, { upTo: 4, notes: 'x' });
    const stopped = { messages: [...S().messages, { role: 'user', content: 'four', at: 40 }, { role: 'assistant', content: 'looks', at: 41, lookups: [{}] }, { role: 'lookup', content: 'f', at: 42 }] }; assert.equal(T.since(stopped, 8, () => 0).messages, 2); assert.equal(T.answersAfter(stopped.messages, 8), 0);
    const same = S(); same.messages[5].proposals = [card('b', 'applied'), card('b2', 'applied')]; assert.deepEqual(T.since(same, 4, () => 50).changes.map(p => p.id), ['b2', 'b', 'a'], 'made in the same moment: the later card first');
});
