// Renaming cards with absurd names (shared/cardname.js, Batch 42).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileName, problem, tidy, leftover, sameFolder, TOO_LONG } from '../../shared/cardname.js';

test('a tidier name', () => {
    for (const [was, now] of [
        ['Luna', 'Luna'], ['Dr. Who?', 'Dr. Who'], ['Mary-Jane O\'Neil', 'Mary-Jane O\'Neil'], ['Zoë', 'Zoë'], ['Re:Zero', 'Re Zero'],
        ['🔥💋 Luna 💋🔥', 'Luna'], ['★彡 Luna 彡★ [NSFW] (v2.1)', 'Luna'], ['𝓛𝓾𝓷𝓪 | your cold roommate who hates you', 'Luna'],
        ['【RPG】 Kingdom of Ash // open world', 'Kingdom of Ash'], ['Ｌｕｎａ', 'Luna'], ['~*~ Emily ~*~', 'Emily'], ['L̷̢̛u̸̡n̵̨a̶̛', 'Luna'],
        ['Emily - the girl next door who always wanted to say something to you', 'Emily'], ['Nurse - Emily', 'Nurse - Emily'],
        ['(Emily)', 'Emily'], ['ルナ', 'ルナ'], ['7', '7'], ['C-3PO', 'C-3PO'], ['  spaced   out  ', 'spaced out'],
    ]) assert.equal(tidy(was), now, was);
    const long = tidy('The Extremely Long And Absurd Card Name '.repeat(9));
    assert.ok(long.length <= 60 && long.startsWith('The Extremely Long') && !/ $/.test(long));
    assert.equal(tidy('💋💋💋'), '💋💋💋'); assert.equal(tidy('CON'), ''); assert.equal(tidy('...'), ''); assert.equal(tidy(''), '');
});

test('what is no name for a file', () => {
    assert.equal(fileName('a/b:c?. '), 'abc');
    assert.equal(fileName('ガ'.repeat(100)), 'ガ'.repeat(85));
    for (const n of ['???', '...', 'CON', 'nul.txt', ' ']) assert.equal(problem(n), 'empty', n);
    assert.equal(problem('x'.repeat(TOO_LONG)), ''); assert.equal(problem('x'.repeat(TOO_LONG + 1)), 'long'); assert.equal(problem('ガ'.repeat(TOO_LONG + 1)), 'long');
    assert.equal(problem('💋'), '');
    assert.equal(problem('ガ'.repeat(73)), ''); assert.equal(problem('ガ'.repeat(74)), 'long'); // (SillyTavern cuts at 255 bytes: the 74th takes the end off ".jsonl")
});

test('the second card of a rename that failed', () => {
    const old = { avatar: 'a.png', name: 'A', create_date: 'd1' }, now = Date.parse('2026-12-27T10:00:00Z'), c = (avatar, more) => ({ avatar, name: 'New', create_date: 'd1', ...more });
    assert.equal(leftover(['a.png'], [old, c('New.png')], 'a.png', 'New?', now).avatar, 'New.png');
    assert.equal(leftover(['a.png'], [old, c('New.png', { create_date: '2026-12-27T10:00:01Z' })], 'a.png', 'New', now).avatar, 'New.png');
    assert.equal(leftover(['a.png'], [old, c('New.png', { create_date: '2026-12-26T10:00:00Z' })], 'a.png', 'New', now), null); // came some other way
    assert.equal(leftover(['a.png', 'New.png'], [old, c('New.png')], 'a.png', 'New'), null);        // it was there before
    assert.equal(leftover(['a.png'], [old, c('New.png', { create_date: 'd2' })], 'a.png', 'New'), null); // another card
    assert.equal(leftover(['a.png'], [old, c('New.png', { name: 'Else' })], 'a.png', 'New'), null);
    assert.equal(leftover(['a.png'], [c('New.png', { create_date: '2026-12-27T10:00:01Z' })], 'a.png', 'New', now).avatar, 'New.png');              // the old one is gone already
});

test('two cards with one chat folder', () => {
    assert.ok(sameFolder('Foo .png', 'Foo.png')); assert.ok(sameFolder('Foo..png', 'foo.png')); assert.ok(!sameFolder('Foo1.png', 'Foo.png'));
});
