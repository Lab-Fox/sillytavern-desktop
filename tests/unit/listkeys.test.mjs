// The keys Windows users know, in all our lists (shared/listkeys.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, listKey, jump, makeTyper, keyHint, menuKey, latin } from '../../shared/listkeys.js';

const k = (key, more = {}) => listKey({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...more }), ctrl = (key, more) => k(key, { ctrlKey: true, ...more });

test('what a key means', () => {
    assert.deepEqual(['F2', 'Delete', ' ', 'Enter', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ContextMenu', 'w', '7', 'é', 'Tab', 'Escape', 'F5', 'Backspace'].map(x => k(x)), ['rename', 'delete', 'toggle', 'open', 'first', 'last', 'pageup', 'pagedown', 'up', 'down', '', 'letter', 'letter', 'letter', '', '', '', '']);
    assert.deepEqual(['a', 'A', 'd', 'D', 'c', 'x', 'v', 'z', 's', 'Delete'].map(x => ctrl(x)), ['all', 'all', 'duplicate', 'duplicate', '', '', '', '', '', '']);
});
test('a Cyrillic or Greek keyboard: Ctrl with the same keys', () => {
    assert.equal(ctrl('в', { keyCode: 68 }), 'duplicate'); assert.equal(ctrl('ф', { keyCode: 65 }), 'all'); assert.equal(ctrl('ф'), ''); assert.equal(k('в', { keyCode: 68 }), 'letter'); assert.equal(latin({ key: 'я', keyCode: 90 }), 'z'); assert.equal(latin({ key: 'z', keyCode: 89 }), 'z'); assert.equal(latin({ key: 'ö', keyCode: 192 }), 'ö');
});
test('nothing with Alt, AltGr or Win, nothing while a word is put together', () => {
    for (const more of [{ altKey: true }, { ctrlKey: true, altKey: true }, { metaKey: true }]) for (const x of ['F2', 'Delete', 'd', 'a', ' ', 'q']) assert.equal(k(x, more), '', `${x} ${JSON.stringify(more)}`);
    assert.equal(k('a', { isComposing: true }), ''); assert.equal(k('Process'), ''); assert.equal(k('Dead'), '');
});
test('a key held down deletes, copies and renames once; it goes on moving', () => {
    for (const x of ['F2', 'Delete', ' ', 'Enter']) assert.equal(k(x, { repeat: true }), 'held'); assert.equal(ctrl('d', { repeat: true }), 'held'); assert.equal(k('PageDown', { repeat: true }), 'pagedown'); assert.equal(k('Delete', { shiftKey: true }), '');
    assert.deepEqual(['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp'].map(x => k(x, { shiftKey: true })), ['first', 'last', 'pageup', 'pagedown', 'up']); assert.equal(k('W', { shiftKey: true }), 'letter'); assert.equal(ctrl('d', { shiftKey: true }), '');
});
test('the keys for the menu', () => { assert.deepEqual([{ key: 'ContextMenu' }, { key: 'F10', shiftKey: true }, { key: 'F10' }, { key: 'F10', shiftKey: true, ctrlKey: true }, { key: 'Shift' }].map(menuKey), [true, true, false, false, false]); });
test('where it goes', () => {
    assert.deepEqual([jump('first', 5, 9, 4), jump('last', 5, 9, 4), jump('pageup', 5, 9, 4), jump('pagedown', 5, 9, 4), jump('pagedown', 7, 9, 4), jump('pageup', 1, 9, 4), jump('up', 0, 9, 4), jump('down', 8, 9, 4), jump('down', -1, 9, 4), jump('last', 0, 0, 4), jump('pagedown', 0, 9, 0), jump('rename', 3, 9, 4)], [0, 8, 1, 8, 8, 0, 0, 8, 0, -1, 1, 3]);
});
test('typing a name goes to it: emojis and signs before it don\'t count', () => {
    const names = ['Main prompt', '✍ Writing style', '━━ World ━━', 'After the chat', 'Übung', '「Weather」', 'Very wrong'], t = makeTyper(), go = (s, at, now = 0) => [...s].reduce((i, c, n) => { const j = t.type(c, names, i, now + n * 100); return j < 0 ? i : j; }, at);
    assert.equal(go('wri', 0), 1); assert.equal(go('wor', 0, 5000), 2); assert.equal(go('u', 0, 9000), 4); assert.equal(go('we', 0, 12000), 5); assert.equal(go('q', 3, 15000), 3);
    // the same letter again: the next one, round and round
    assert.equal(t.type('w', names, 0, 20000), 1); assert.equal(t.type('w', names, 1, 20200), 2); assert.equal(t.type('w', names, 2, 20400), 5); assert.equal(t.type('w', names, 5, 20600), 1);
    // after a pause a new word starts; a space belongs to a word that is being typed
    assert.equal(go('after t', 0, 30000), 3); assert.equal(t.busy(30700), true); assert.equal(t.busy(33000), false); assert.equal(t.type('m', names, 3, 40000), 0);
    // nothing starts with it: a word inside does
    assert.equal(go('wrong', 0, 50000), 6);
});
test('the table: every key once, words for the menus', () => {
    assert.equal(new Set(KEYS.map(x => x.id)).size, KEYS.length); for (const x of KEYS) assert.ok(x.keys && x.says && x.says.length < 90, x.id); assert.equal(keyHint('rename'), 'F2'); assert.equal(keyHint('delete'), 'Del'); assert.equal(keyHint('nobody'), '');
});
