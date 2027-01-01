// Extra parameters by the model (shared/params.js, Batch 31). YAML itself is tried in tests/app/params31.mjs with SillyTavern's own
// library; JSON is YAML too, so a small stand-in is enough here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseOf, bodyError, clean, cleanSet, decide, empty, fields, fileName, find, fromFile, guard, isUsed, keep, nameList, names, note, ownerOf, pick, print, quoted, remember, search, sent, texts, toFile, typed, unquote, usualFor } from '../../shared/params.js';

const yaml = { parse: t => { try { return JSON.parse(t); } catch (e) { e.linePos = [{ line: 3 }]; throw e; } } };
const T = (body = '', out = '', headers = '') => ({ include_body: body, exclude_body: out, include_headers: headers });
const S = (id, ties, body = `{"${id}":1}`, more = {}) => ({ id, name: id, source: '', ties, ...T(body), prints: [], ...more });
const D = (sets = [], more = {}) => clean({ sets, ...more });
const N = 'nanogpt', GLM = 'z-ai/glm-5.4', DS = 'deepseek/deepseek-v4-pro';
// One step as the page does it: the field is what SillyTavern holds
const step = (d, f, model, more = {}) => { const r = decide(d, { source: N, model, field: f.now, id: `new${Math.random()}`, ...more }); if (r.write) f.now = r.write; return r; };

test('a search finds models by any words of their names', () => {
    const M = ['z-ai/glm-4.7', 'moonshotai/kimi-k3.2-flash', 'z-ai/glm-5.4', 'z-ai/glm-5.4:thinking', 'lab/my-glm-5.4-mix', 'glm-5.4'];
    assert.deepEqual(search(M, ''), M); assert.deepEqual(search(M, ' - '), M); assert.deepEqual(search(M, 'nope'), []);
    assert.deepEqual(search(M, 'GLM 5.4'), ['z-ai/glm-5.4', 'glm-5.4', 'z-ai/glm-5.4:thinking', 'lab/my-glm-5.4-mix']);
    assert.deepEqual(search(M, 'flash kimi'), ['moonshotai/kimi-k3.2-flash']); assert.deepEqual(search(M, 'z-ai/glm-5.4')[0], 'z-ai/glm-5.4'); assert.equal(search(M, 'z-ai').length, 3);
});

test('only what is whole is taken over', () => {
    assert.equal(cleanSet(null), null); assert.equal(cleanSet({ name: 'x' }), null);
    assert.deepEqual(cleanSet({ id: 'a', ties: [{ is: ' m ' }, { is: 'M' }, { from: '' }, 5, { from: 'glm-' }], include_body: 7 }), { id: 'a', name: 'No name', source: '', ties: [{ is: 'm' }, { from: 'glm-' }], ...T(), prints: [] });
    for (const bad of [null, 5, 'x', { sets: 5, off: 'a', wrote: [], own: { x: 1 } }]) assert.ok(!isUsed(clean(bad)));
    assert.ok(empty(T(' \n'))); assert.ok(!empty(T('', '', 'A: b'))); assert.equal(print(T('a ')), print(T('a'))); assert.notEqual(print(T('a')), print(T('', 'a')));
});
test('the model itself, then the longest beginning, then the service', () => {
    const d = D([S('all', [{ from: 'glm-' }]), S('five', [{ from: 'glm-5' }]), S('one', [{ is: GLM }]), S('here', [{ from: 'glm-5' }], undefined, { source: N }), S('there', [{ is: GLM }], undefined, { source: 'zai' })]);
    assert.equal(find(d, N, GLM).set.id, 'one'); assert.equal(find(d, 'zai', GLM).set.id, 'there'); assert.equal(find(d, N, 'Z-AI/GLM-5.3').set.id, 'here');
    assert.equal(find(d, 'openrouter', 'glm-5.3').set.id, 'five'); assert.equal(find(d, N, 'z-ai/glm-4.7').set.id, 'all'); assert.equal(find(d, N, 'my-glm-5'), null); assert.equal(find(d, N, ''), null);
    d.off.push({ source: N, is: GLM }); assert.equal(find(d, N, GLM), null); assert.equal(find(d, 'openrouter', GLM).set.id, 'one');
});
test('comes with the model and goes with it', () => {
    const d = D([S('g', [{ from: 'glm-' }])]), f = { now: T() };
    assert.equal(step(d, f, GLM).by, 'set'); assert.equal(f.now.include_body, '{"g":1}'); assert.equal(step(d, f, GLM).write, null);
    assert.equal(step(d, f, DS).by, ''); assert.ok(empty(f.now)); step(d, f, 'glm-5.2'); assert.ok(!empty(f.now));
    // the set was changed, then deleted: what we wrote is still known
    d.sets[0].include_body = '{"g":2}'; step(d, f, GLM); assert.equal(f.now.include_body, '{"g":2}'); d.sets = []; step(d, f, GLM); assert.ok(empty(f.now));
    f.now = T('{"x":1}'); assert.equal(decide(d, { source: N, model: '', field: f.now }).write, null);
});
test('what was typed in SillyTavern stays, and moves to its model before another set comes', () => {
    const d = D([S('ds', [{ is: DS }])]), f = { now: T('{"mine":1}') };
    assert.equal(step(d, f, GLM).by, 'own'); assert.equal(step(d, f, 'other').by, 'own'); assert.equal(f.now.include_body, '{"mine":1}');
    assert.equal(step(d, f, DS).set.id, 'ds'); const kept = d.sets.find(s => s.name === 'glm-5.4'); assert.deepEqual(kept.ties, [{ is: GLM }]); assert.equal(kept.source, N);
    step(d, f, GLM); assert.equal(f.now.include_body, '{"mine":1}'); assert.equal(d.sets.length, 2);
    // a connection that says "none" takes it away: it isn't lost either
    const e = D(), g = { now: T('{"x":1}') }; step(e, g, GLM); g.now = T(); step(e, g, DS, { loaded: { name: 'B', own: null } }); assert.ok(empty(g.now)); step(e, g, GLM); assert.equal(g.now.include_body, '{"x":1}');
    // (emptied by hand it is gone)
    const h = D(), i = { now: T('{"x":1}') }; step(h, i, GLM); i.now = T(); step(h, i, GLM); step(h, i, DS, { loaded: { name: 'B', own: null } }); assert.equal(h.sets.length, 0);
});
test('a connection with parameters of its own wins, one without them leaves nothing behind', () => {
    const d = D([S('g', [{ is: GLM }])]), own = T('{"own":1}'), f = { now: own };
    assert.equal(step(d, f, GLM, { loaded: { name: 'A', own } }).by, 'profile'); assert.equal(step(d, f, GLM).profile, 'A'); assert.equal(f.now, own);
    assert.equal(step(d, f, DS, { loaded: { name: 'B', own: null } }).by, ''); assert.ok(empty(f.now)); assert.equal(d.sets.length, 1);
    // by hand to a model with a set: the set; the connection still has its own
    f.now = own; step(d, f, DS, { loaded: { name: 'A', own } }); assert.equal(step(d, f, GLM).set.id, 'g'); assert.equal(d.sets.length, 1);
    // a copy of a set in a connection is the set, also after a change
    const old = texts(d.sets[0]); assert.ok(remember(d, old)); assert.ok(!remember(d, old)); assert.ok(!remember(d, T('{"foreign":1}'))); d.sets[0].include_body = '{"g":9}'; f.now = old;
    assert.equal(ownerOf(d, N, old).id, 'g'); assert.equal(step(d, f, GLM, { loaded: { name: 'C', own: old } }).set.id, 'g'); assert.equal(f.now.include_body, '{"g":9}');
});
test('chosen in the list: for this model from now on', () => {
    const d = D([S('g', [{ from: 'glm-' }]), S('h', [])]); pick(d, N, GLM, 'h'); assert.equal(find(d, N, GLM).set.id, 'h'); assert.equal(find(d, N, 'glm-4').set.id, 'g');
    pick(d, N, GLM, ''); assert.equal(find(d, N, GLM), null); assert.equal(find(d, 'openrouter', GLM).set.id, 'h', 'none here says nothing about the other services'); pick(d, N, GLM, 'g'); assert.equal(find(d, N, GLM).set.id, 'g'); assert.deepEqual([d.off, d.sets[0].ties], [[], [{ from: 'glm-' }]]);
    pick(d, N, DS, ''); assert.deepEqual(d.off, []);
    const a = keep(d, { source: N, model: DS, field: T('{"n":1}'), id: 'n' }), b = keep(d, { source: N, model: DS, field: T('{"n":1}'), id: 'm' }), c = keep(d, { source: N, model: DS, field: T('{"n":2}'), id: 'o' });
    assert.equal(a, b); assert.deepEqual([a.name, a.ties, c.name, c.ties], ['deepseek-v4-pro', [{ is: DS }], 'deepseek-v4-pro 2', []]);
});
test('another model in the background never gets the set of the chat', () => {
    const d = D([S('g', [{ is: GLM }]), S('k', [{ from: 'kimi' }])]), f = { now: T() }; step(d, f, GLM); const p = { ...f.now };
    assert.equal(guard(d, { source: N, model: GLM, params: p, filled: p }), undefined); assert.equal(guard(d, { source: N, model: DS, params: p, filled: p }), null);
    assert.deepEqual(guard(d, { source: N, model: 'moonshotai/kimi-k3.1-pro', params: p, filled: p }), texts(d.sets[1])); assert.equal(guard(d, { source: N, model: DS, params: T('{"z":1}'), filled: p }), undefined); assert.equal(guard(d, { source: N, model: DS, params: undefined, filled: p }), undefined);
});
test('true and false in quotes are words', () => {
    const t = 'thinking:\n  type: enabled\n  clear_thinking: "false"\ndo_sample: \'True\' # on\ntop_k: "40"\nname: "true story"\nx: true';
    assert.deepEqual(quoted(t), [{ line: 3, value: 'false', word: true }, { line: 4, value: 'True', word: true }, { line: 5, value: '40', word: false }]);
    assert.equal(unquote(t), 'thinking:\n  type: enabled\n  clear_thinking: false\ndo_sample: true # on\ntop_k: 40\nname: "true story"\nx: true'); assert.deepEqual(quoted(unquote(t)), []); assert.deepEqual(quoted(undefined), []);
    assert.deepEqual([typed('TRUE'), typed('0.5'), typed(' max '), typed('1.2.3')], [true, 0.5, 'max', '1.2.3']);
});
test('fields, names and mistakes', () => {
    assert.deepEqual(fields(yaml, '{"a":{"b":false,"c":{}},"n":1,"w":"x","l":[1]}').map(f => [f.path.join('.'), f.kind]), [['a.b', 'switch'], ['a.c', 'other'], ['n', 'number'], ['w', 'word'], ['l', 'other']]);
    assert.deepEqual(fields(yaml, ''), []); assert.equal(fields(yaml, '[{"a":1}]'), null); assert.equal(fields(yaml, '{'), null);
    assert.deepEqual(bodyError(yaml, '{'), { line: 3 }); assert.deepEqual(bodyError(yaml, '"word"'), { line: 0 }); for (const ok of ['', '{"a":1}', '[{"a":1}]', 'null']) assert.equal(bodyError(yaml, ok), null);
    assert.deepEqual(names(yaml, '["a"," b ",5,""]'), ['a', 'b']); assert.deepEqual(names(yaml, '{"a":1}'), ['a']); assert.deepEqual(names(yaml, '"a"'), ['a']);
    assert.equal(nameList('top_p, - top_k,,top_p\ngenerationConfig.x, no, "q'), '- top_p\n- top_k\n- generationConfig.x\n- "no"\n- "\\"q"');
    assert.match(note(GLM, ['thinking', 'type'], 'disabled'), /always think/); assert.equal(note(GLM, ['reasoning_effort'], 'max'), ''); assert.equal(note('glm-5.2', ['thinking', 'type'], 'disabled'), '');
    assert.ok(usualFor(N, GLM).some(u => u.path === 'do_sample')); assert.ok(!usualFor(N, DS).some(u => u.path === 'do_sample')); assert.ok(!usualFor('zai', GLM).some(u => u.path === 'reasoning.exclude'));
});
test('what is sent: added, changed, taken out', () => {
    const base = baseOf({ chat_completion_source: N, model: GLM, temperature: 1, top_p: 0.9, min_p: 0, reasoning_effort: 'max', custom_url: 'x', messages: [1], proxy_password: 'no', seed: undefined });
    assert.deepEqual(base, { model: GLM, temperature: 1, top_p: 0.9, min_p: 0, reasoning: { effort: 'high' } }); assert.equal(baseOf({ chat_completion_source: 'claude' }), null); assert.equal(baseOf({ chat_completion_source: 'custom', min_p: 1 }).min_p, undefined);
    const rows = Object.fromEntries(sent(yaml, base, T('{"temperature":0.5,"thinking":{"type":"enabled"},"reasoning":{"exclude":true},"top_p":0.9,"__proto__":{"x":1}}', '["min_p","reasoning.effort","none.at.all"]')).map(r => [r.name, r]));
    assert.deepEqual([rows.temperature.how, rows.temperature.was, rows['thinking.type'].how, rows['reasoning.effort'].how, rows['reasoning.exclude'].how, rows.top_p.how, rows.min_p.how, rows.model.how], ['changed', 1, 'added', 'out', 'added', '', 'out', '']); assert.equal({}.x, undefined);
    assert.deepEqual(base.reasoning, { effort: 'high' });
});
test('a file never holds headers, and a model that has a set keeps it', () => {
    const file = toFile(S('g', [{ is: GLM }, { from: 'glm-' }], '{"a":1}', { include_headers: 'X-Key: secret', prints: ['p'] })); assert.ok(!/secret|headers|prints/.test(file));
    const d = D([S('mine', [{ is: GLM }], '{"m":1}', { name: 'g' })]); let i = 0; const [s] = fromFile(d, file, () => `i${++i}`); assert.deepEqual([s.id, s.name, s.ties, s.include_headers, d.sets.length], ['i1', 'g 2', [{ from: 'glm-' }], '', 2]);
    const foreign = JSON.parse(file); foreign.sets[0].include_headers = 'Authorization: x'; assert.equal(fromFile(d, JSON.stringify(foreign), () => 'z')[0].include_headers, '');
    for (const bad of ['', '{', '{}', '[]', '{"kind":"st-desktop-extra-parameters","sets":[{}]}']) assert.equal(fromFile(d, bad, () => 'z'), null);
    assert.equal(fileName('GLM: keeps/thinking. '), 'GLM keeps thinking.json'); assert.equal(fileName('???'), 'parameters.json');
});
