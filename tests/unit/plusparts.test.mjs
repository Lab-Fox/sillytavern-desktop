// The switches of SillyTavern+ (pagekit.js): what a saved settings file becomes in Batch 26.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as pagekit from '../../pagekit.js';

const { cleanPlusParts, movePlusParts, DEFAULT_PLUS_PARTS, wanted } = pagekit;
test('the wheel is off for new users and stays with those who use SillyTavern+', () => {
    assert.equal(DEFAULT_PLUS_PARTS.wheel, false); assert.equal(cleanPlusParts({}).wheel, false); assert.equal(cleanPlusParts({ wheel: true }).wheel, true);
    assert.equal(movePlusParts({ plus: true, plusParts: { wheel: true } }).plusParts.wheel, true);
    assert.equal(movePlusParts({ plus: true, plusParts: {} }).plusParts.wheel, true); // (from before there was a switch for it)
    assert.equal(movePlusParts({ plus: true, plusParts: { wheel: false } }).plusParts.wheel, false);
    assert.equal(movePlusParts({ plus: false, plusParts: { wheel: true } }).plusParts.wheel, false); // (never switched on: the default of then)
    assert.equal(movePlusParts({ plus: { on: true } }).plusParts.wheel, true);
    assert.equal(movePlusParts({}).plusParts.wheel, false);
});
test('once only: afterwards the switch is what the user made of it', () => {
    const one = movePlusParts({ plus: true, plusParts: { wheel: true } }); assert.equal(one.plusMoved, 26);
    assert.equal(movePlusParts({ ...one, plusParts: { ...one.plusParts, wheel: false } }).plusParts.wheel, false);
    assert.equal(movePlusParts({ ...one, plus: false }).plusParts.wheel, true);
    assert.equal(movePlusParts({ plus: true, plusMoved: 26, plusParts: {} }).plusParts.wheel, false);
});
test('"basic" and the edge panels are gone, what somebody switched off stays off', () => {
    const p = movePlusParts({ plus: true, plusParts: { basic: true, intuitive: true, picker: false, resume: false } }).plusParts;
    assert.deepEqual(p, { strip: true, quickBar: true, picker: false, allowCustomCss: false, resume: false, wheel: true, chatSearch: true, promptPro: true });
});
test('"Things moved" is for those who had it on before, once', () => {
    assert.equal(movePlusParts({ plus: true, plusParts: {} }).plusNews, true); assert.equal(movePlusParts({ plus: false, plusParts: {} }).plusNews, false); assert.equal(movePlusParts({}).plusNews, false);
    assert.equal(movePlusParts({ plus: true, plusMoved: 26, plusParts: {} }).plusNews, false); assert.equal(movePlusParts({ plus: true, plusMoved: 26, plusNews: true }).plusNews, true, 'not shown yet');
});
test('the page "SillyTavern+" can always be reached while it is on', () => {
    const none = { strip: false, quickBar: false, picker: false, wheel: false, chatSearch: false, promptPro: false };
    assert.equal(wanted('plus', { plus: true, plusParts: none }), true); assert.equal(wanted('layout', { plus: true, plusParts: none }), false); assert.equal(wanted('plus', { plus: false, plusParts: none }), false);
});
