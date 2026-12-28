// Batch 56: prompts that don't go together. Made-up prompts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APART, apartIn, rivalGroups, rivalsOf, clash, together, setApart, setTogether, setFine, setAuto, alike, hintFor } from '../../shared/promptrivals.js';
import { carryQuick } from '../../shared/presetsettings.js';

const mk = (identifier, name = identifier, content = `Text of ${name}`, more = {}) => ({ identifier, name, content, role: 'system', ...more });
const P = [mk('a', 'Short'), mk('b', 'Middle'), mk('c', 'Long'), mk('d', 'Other'), mk('m1', 'One', '{{// @mutual-exclusive-group tone }}{{// @exclusive-with-message Only one tone! }}One.'), mk('m2', 'Two', '{{// @mutual-exclusive-group tone }}Two.'), mk('m3', 'Three', '{{//\n@category X\n@mutual-exclusive-group tone\n}}Three.'), mk('x1', 'Ex', '{{// @exclusive-with d, 🌙 Long }}')];
const order = on => P.map(p => ({ identifier: p.identifier, enabled: on.includes(p.identifier) }));

test('marked by the user: a group, one more, one out of it again', () => {
    let e = setApart({ regex_scripts: [1] }, ['a', 'b']); assert.deepEqual(e, { regex_scripts: [1], [APART]: { groups: [{ ids: ['a', 'b'] }] } });
    e = setApart(e, ['a', 'b', 'c']); assert.deepEqual(apartIn(e).groups, [{ ids: ['a', 'b', 'c'] }]);
    assert.equal(apartIn(setApart(e, ['a', 'c'])).groups.length, 1); // (known already)
    const F = P.slice(0, 4); e = setTogether(e, 'a', 'c', rivalGroups(e, F)); assert.deepEqual(apartIn(e), { groups: [{ ids: ['b', 'c'] }, { ids: ['a', 'b'] }], auto: [], fine: [] });
    const g = rivalGroups(e, F); assert.deepEqual([rivalsOf('a', g, e), rivalsOf('b', g, e).sort(), rivalsOf('c', g, e)], [['b'], ['a', 'c'], ['b']]);
    e = setTogether(setTogether(e, 'a', 'b', g), 'b', 'c', g); assert.deepEqual(e, { regex_scripts: [1] });
    assert.equal(setApart(e, ['a']), e);
});
test('written into the text: groups and pairs, by id and by name', () => {
    const g = rivalGroups({}, P); assert.deepEqual(rivalsOf('m1', g, {}), ['m2', 'm3']); assert.deepEqual(rivalsOf('x1', g, {}), ['d', 'c']); assert.deepEqual(rivalsOf('d', g, {}), ['x1']);
    const c = clash(['m2'], order(['m1', 'a']), g, {}); assert.deepEqual([c.off, c.extra, c.auto, c.group.name, c.message], [['m1'], [], false, 'tone', 'Only one tone!']);
    let e = setTogether({}, 'm1', 'm2', g); assert.deepEqual(e, { [APART]: { fine: [['m1', 'm2']] } }); assert.equal(clash(['m2'], order(['m1']), g, e), null); assert.ok(clash(['m3'], order(['m1']), g, e));
    e = setApart(e, ['m1', 'm2']); assert.deepEqual(apartIn(e).fine, []);
    assert.equal(rivalGroups({}, [mk('z', 'Z', 'mail me @mutual-exclusive-group x'), mk('y', 'Y', '{{// @mutual-exclusive-group x }}')]).length, 0);
});
test('switched on: what is on and doesn\'t go with it; several at once leave one of each', () => {
    const e = setApart({}, ['a', 'b', 'c']), g = rivalGroups(e, P);
    assert.equal(clash(['a'], order(['d']), g, e), null); assert.deepEqual(clash(['c'], order(['a', 'd']), g, e).off, ['a']);
    const all = clash(['c', 'b', 'a', 'd'], order([]), g, e); assert.deepEqual([all.off, all.extra], [[], ['b', 'c']]);
    const some = clash(['b', 'a'], order(['c']), g, e, ['a', 'b', 'c']); assert.deepEqual([some.off, some.extra], [[], ['a', 'b']]); // (one of the chosen is on already: that one stays)
    assert.deepEqual([...together(order(['a', 'c', 'd']), g, e)], [['a', ['c']], ['c', ['a']]]);
});
test('without a question', () => {
    let e = setApart({}, ['a', 'b']); e = setAuto(e, rivalGroups(e, P)[0], true); assert.equal(clash(['b'], order(['a']), rivalGroups(e, P), e).auto, true); assert.equal(apartIn(setApart(e, ['a', 'b', 'c'])).groups[0].auto, true);
    e = setAuto(e, rivalGroups(e, P)[0], false); assert.equal(clash(['b'], order(['a']), rivalGroups(e, P), e).auto, false);
    const t = rivalGroups({}, P).find(x => x.name === 'tone'); e = setAuto({}, t, true); assert.deepEqual(e, { [APART]: { auto: ['tone'] } }); assert.equal(clash(['m2'], order(['m1']), rivalGroups(e, P), e).auto, true); assert.deepEqual(setAuto(e, t, false), {});
});
test('what looks alike', () => {
    assert.equal(alike(mk('1', 'Style v1', 'Be brief.'), mk('2', '✦ Style v2 (copy)', 'Be long and rich.')), 'name');
    assert.equal(alike(mk('1', 'Brief', '{{setvar::len::50}}'), mk('2', 'Rich', '{{setvar::len::400}}')), 'variable');
    assert.equal(alike(mk('1', 'Start', '{{setvar::len::}}'), mk('2', 'Rich', '{{setvar::len::400}}')), '');
    assert.equal(alike(mk('1', 'Brief', 'Write about 100 words in each of your replies, never more.'), mk('2', 'Rich', 'Write about 600 words in each of your replies, never more.')), 'text');
    for (const [a, b] of [['Rules: speech', 'Rules: format'], ['Main', 'Main'], ['1', '2']]) assert.equal(alike(mk('1', a, 'She speaks plainly and with care for the reader.'), mk('2', b, 'Use asterisks around every action, quotes around words said aloud.')), '');
    assert.equal(alike(mk('1', 'Style 1', 'x', { role: 'user' }), mk('2', 'Style 2', 'x')), ''); assert.equal(alike(mk('1', 'Style 1', '', { marker: true }), mk('2', 'Style 2')), '');
    const Q = [mk('s1', 'Style 1'), mk('s2', 'Style 2')], o = [{ identifier: 's1', enabled: true }, { identifier: 's2', enabled: true }];
    assert.deepEqual(hintFor('s2', Q, o, [], {}), { id: 's1', why: 'name' }); assert.equal(hintFor('s2', Q, o, [], setFine({}, 's1', 's2')), null); const e = setApart({}, ['s1', 's2']); assert.equal(hintFor('s2', Q, o, rivalGroups(e, Q), e), null);
});
test('a broken entry does no harm, and a new version of the preset takes the marks along', () => {
    for (const bad of [null, 5, 'x', { groups: 'x', auto: 5, fine: [1, ['a']] }, { groups: [null, { ids: ['a'] }, { ids: [1, 2] }] }]) assert.deepEqual(rivalGroups({ [APART]: bad }, P.slice(0, 4)), []);
    const old = { [APART]: { groups: [{ ids: ['a', 'b', 'gone'], auto: true }], auto: ['tone'], fine: [['a', 'd'], ['a', 'gone']] } }, to = id => ({ a: 'A2' })[id] || id, next = { [APART]: { groups: [{ ids: ['c', 'd'] }] }, z: 1 };
    assert.deepEqual(carryQuick(old, next, [mk('A2'), mk('b'), mk('c'), mk('d')], to), { z: 1, [APART]: { groups: [{ ids: ['c', 'd'] }, { ids: ['A2', 'b'], auto: true }], auto: ['tone'], fine: [['A2', 'd']] } });
    assert.equal(carryQuick({}, next, P), next); assert.equal(carryQuick(next, next, P), next);
});
