// Usual settings first (shared/usual.js): what stands in a panel of SillyTavern before "All settings".
import test from 'node:test';
import assert from 'node:assert/strict';
import { PANELS, stateOf, changed, hidden } from '../../shared/usual.js';
import { ST_DEFAULTS } from '../../shared/stdefaults.js';

// c: a control ('show' | 'hide' | '' nobody knows); t: text; h: heading; d: description; [ ... ]: a box
const c = (state, ref) => ({ ref, state }), t = ref => ({ ref, text: true }), h = (ref, kids) => ({ ref, text: true, kind: 'head', ...(kids ? { kids } : {}) }), d = ref => ({ ref, text: true, kind: 'hint' }), box = (ref, ...kids) => ({ ref, kids }), out = (...kids) => hidden(box('root', ...kids)).join(' ');

test('a box goes with its label when nothing in it is left, the outermost at once', () => {
    assert.equal(out(box('a', t('label'), box('row', c('hide', 1), c('hide', 2))), box('b', c('show', 3))), 'a'); assert.equal(out(box('a', c('show', 1), c('hide', 2)), c('hide', 3)), '2 3');
    assert.equal(out(box('a', box('b', c('hide', 1)), box('c', c('hide', 2)))), 'a');
});
test('a label goes with its control, a description with the one before', () => {
    assert.equal(out(t('l1'), c('hide', 1), t('l2'), c('show', 2)), 'l1 1'); assert.equal(out(c('show', 1), d('about 1'), c('hide', 2), d('about 2')), '2 about 2'); assert.equal(out(c('show', 1), t('end')), '');
    assert.equal(out(c('hide', 1), t('(0 = all)'), c('show', 2)), '1'); // (unsure: it stays with the next)
});
test('a name that says whose it is goes with that one', () => {
    assert.equal(out({ ...h('H'), own: 'hide' }, c('hide', 1), c('show', 2)), 'H 1'); assert.equal(out(c('hide', 1), { ...t('l'), own: 'show' }, c('hide', 9), box('b', c('show', 2))), '1 9');
});
test('a list that was empty and has something now is changed; one that is not filled yet is not', () => {
    const d = { list: '', pick: 'a', words: 'hello', count: '', button: null, a_counter_b: '' };
    const c = (id, v, more = {}) => changed(id, v, d, more);
    assert.deepEqual([c('list', 'strict'), c('list', ''), c('pick', '', { list: true }), c('pick', 'b', { list: true }), c('button', 'x')], [true, false, false, true, false]);
    assert.equal(c('words', ''), true, 'a text somebody emptied'); assert.equal(c('count', '5'), true);
    assert.equal(c('a_counter_b', '0.5'), false, 'the number of a slider goes with its slider');
});
test('SillyTavern\'s first number for the reasoning blocks: one, whether it wrote it down or not', () => {
    const d = { reasoning_max_additions: '' }; assert.deepEqual(['', '1', '5'].map(v => changed('reasoning_max_additions', v, d)), [false, false, true]);
});
test('a text of the chosen template is changed when it is not the template\'s', () => {
    const d = { instruct_input_sequence: '### Input:' };
    assert.equal(changed('instruct_input_sequence', '<|user|>', d, { own: '<|user|>' }), false); assert.equal(changed('instruct_input_sequence', '### Input:', d, { own: '<|user|>' }), true);
    assert.equal(changed('instruct_wrap', true, { instruct_wrap: false }, { own: true }), false); assert.equal(changed('instruct_input_sequence', '<|user|>', d), true);
});
test('a heading goes when all under it goes, and stays for one', () => {
    assert.equal(out(h('A'), c('hide', 1), c('hide', 2), h('B'), c('hide', 3), c('show', 4)), 'A 1 2 3'); assert.equal(out(h('A'), t('only words'), h('B'), c('hide', 1), c('show', 2)), '1');
    // its own buttons go, its name stays
    assert.equal(out(h('A', [t('name'), box('buttons', c('hide', 1), c('hide', 2))]), box('x', c('show', 3))), 'buttons'); assert.equal(out(h('A', [t('name'), c('hide', 1)]), box('x', c('hide', 3)), c('show', 9)), '1 x');
});
test('what nobody knows stays, unless it stands with something that goes', () => {
    assert.equal(out(box('ext', t('x'), c('', 1))), ''); assert.equal(out(box('a', c('hide', 1), c('', 'save')), c('show', 2)), 'a'); assert.equal(out(box('a', c('show', 1), c('', 'save'))), '');
    assert.equal(hidden(box('root', c('hide', 1))).join(), '1'); // (never the panel itself)
});
test('changed: against SillyTavern\'s own values', () => {
    const D = { box: true, off: false, num: '50', text: '', pick: 'a', button: null };
    for (const [id, value, yes] of [['box', true, false], ['box', false, true], ['off', true, true], ['num', '50.0', false], ['num', '51', true], ['text', 'x', true], ['text', '', false], ['pick', 'b', true], ['button', 'x', false], ['nobody', 'x', false], ['toString', 'x', false]]) assert.equal(changed(id, value, D), yes, `${id} ${value}`);
});
test('a control: usual, changed, one of the others, somebody else\'s', () => {
    const D = { a: false, b: '1', c: null }, s = (id, value, more) => stateOf({ id, value, usual: false, more: false, keep: false, ...more }, D);
    assert.equal(s('a', false, { mode: 'usual' }), 'hide'); assert.equal(s('a', true, { mode: 'usual' }), 'show'); assert.equal(s('a', false, { mode: 'usual', usual: true }), 'show'); assert.equal(s('c', undefined, { mode: 'usual' }), 'hide'); assert.equal(s('ext-thing', 'x', { mode: 'usual' }), 'show'); assert.equal(s('', 'x', { mode: 'usual' }), ''); assert.equal(s('', 'x', { mode: 'usual', keep: true }), 'show');
    assert.equal(s('a', false, { mode: 'more' }), 'show'); assert.equal(s('a', false, { mode: 'more', more: true }), 'hide'); assert.equal(s('b', '2', { mode: 'more', more: true }), 'show'); assert.equal(s('', '', { mode: 'more', more: true }), 'hide');
});
test('what the user decided wins: touched or put in it stands there, taken out it doesn\'t', () => {
    const D = { a: false, b: '1' }, s = (id, value, more) => stateOf({ id, value, mode: 'usual', ...more }, D);
    assert.deepEqual([s('a', false), s('a', false, { mine: true }), s('a', true), s('a', true, { mine: false })], ['hide', 'show', 'show', 'hide']);
    assert.deepEqual([s('b', '1', { usual: true, mine: false }), s('b', '1', { keep: true, mine: false })], ['hide', 'show']);
    assert.equal(stateOf({ id: 'a', value: false, mode: 'more', more: true, mine: true }, D), 'show'); assert.equal(stateOf({ id: 'a', value: false, mode: 'more', mine: false }, D), 'hide');
});
test('the lists name controls SillyTavern has', () => {
    const ids = l => (l || []).filter(s => /^#[\w-]+$/.test(s)).map(s => s.slice(1)); let n = 0;
    for (const [panel, p] of Object.entries(PANELS)) { assert.ok(!!p.usual !== !!p.more, panel); for (const id of [...ids(p.usual), ...ids(p.more)]) { n++; assert.ok(Object.hasOwn(ST_DEFAULTS, id), `${panel}: ${id}`); } }
    assert.ok(n > 80, String(n)); assert.ok(Object.keys(ST_DEFAULTS).length > 600);
});
