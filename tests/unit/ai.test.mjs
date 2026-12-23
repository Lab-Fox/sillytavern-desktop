// The rules of the small AI panel (shared/ai.js): style, what of a preset was changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { styleTemp, pickedWords, fingerprint, changedKeys, settled, moved, cleanLimit } from '../../shared/ai.js';

test('style moves the temperature around the preset, within what the service takes', () => {
    assert.equal(styleTemp(1, 'steady', 2), 0.7);
    assert.equal(styleTemp(1, 'wild', 2), 1.3);
    assert.equal(styleTemp(0.95, 'wild', 1), 1);
    assert.equal(styleTemp(1, '', 2), 1);
    assert.equal(styleTemp(1, 'nonsense', 2), 1);
    assert.equal(styleTemp(1.1, 'wild'), 1.4); // no limit known
    assert.equal(styleTemp(1.5, 'wild', 1), 1.5); // above the limit already: left alone
    assert.equal(styleTemp(undefined, 'wild', 2), undefined);
    assert.equal(styleTemp('1', 'wild', 2), 1.3);
    assert.equal(styleTemp(NaN, 'wild', 2), undefined);
});

test('what was picked stands in the button', () => {
    assert.equal(pickedWords({}), '');
    assert.equal(pickedWords({ style: 'wild' }), 'Wild');
    assert.equal(pickedWords({ length: 'long', style: 'steady' }), 'Steady'); // (length: from an older test build)
    assert.equal(pickedWords({ style: 'wild' }, { noTemp: true }), '');
    assert.equal(pickedWords(null), '');
});

test('a typed limit: whole, within the bounds, or nothing', () => {
    assert.equal(cleanLimit('800', { min: 1, max: 128000 }), 800);
    assert.equal(cleanLimit('12.6', { min: 1, max: 100 }), 13);
    assert.equal(cleanLimit('0', { min: 16, max: 2048 }), 16);
    assert.equal(cleanLimit('99999', { min: 16, max: 2048 }), 2048);
    assert.equal(cleanLimit('99999', {}), 99999);
    for (const x of ['', '  ', 'abc', null, undefined, '-']) assert.equal(cleanLimit(x, { min: 1, max: 10 }), null, String(x));
});

test('changed: per setting, against the start and the saved preset', () => {
    const base = fingerprint({ temperature: 1, prompts: [{ a: 1 }], openai_model: 'x' });
    const live = { temperature: 1.2, prompts: [{ a: 1 }], openai_model: 'y' };
    assert.deepEqual(changedKeys(base, live, {}), ['temperature', 'openai_model']);
    assert.deepEqual(changedKeys(base, live, {}, k => /_model$/.test(k)), ['temperature']);
    assert.deepEqual(changedKeys(base, live, { temperature: 1.2, openai_model: 'y' }), []);
    assert.deepEqual(changedKeys(base, { ...live, temperature: 1, openai_model: 'x' }, {}), []);
});

test('changed: a setting a newer SillyTavern adds or drops is no change', () => {
    const base = fingerprint({ temperature: 1, gone: 3 });
    assert.deepEqual(changedKeys(base, { temperature: 1, brand_new: true }, {}), []);
    assert.deepEqual(changedKeys(null, { temperature: 1 }, {}), []);
    assert.deepEqual(changedKeys(base, null, {}), []);
});

test('changed: the order of the names inside a setting does not count against the saved one', () => {
    const base = fingerprint({ prompts: [{ a: 1, b: 1 }] });
    assert.deepEqual(changedKeys(base, { prompts: [{ b: 2, a: 1 }] }, { prompts: [{ a: 1, b: 2 }] }), []);
    assert.deepEqual(changedKeys(base, { prompts: [{ b: 2, a: 1 }] }, { prompts: [{ a: 1, b: 1 }] }), ['prompts']);
});

test('saved by SillyTavern itself: that is the new start', () => {
    const base = fingerprint({ limit: 400, temperature: 1 });
    const next = settled(base, { limit: 555, temperature: 1.2 }, { limit: 555, temperature: 1 });
    assert.deepEqual(changedKeys(next, { limit: 555, temperature: 1.2 }, {}), ['temperature']);
    assert.deepEqual(changedKeys(next, { limit: 400, temperature: 1 }, { limit: 555, temperature: 1 }), ['limit']);
    assert.equal(settled(base, { limit: 400, temperature: 1 }, { limit: 400, temperature: 1 }), base); // nothing new: the same object
    assert.equal(settled(base, { limit: 5 }, null), base);
});

test('changed: "1" and 1 are the same, SillyTavern writes both', () => {
    assert.deepEqual(changedKeys(fingerprint({ t: 1 }), { t: '1' }, {}), []);
    assert.deepEqual(changedKeys(fingerprint({ t: undefined }), { t: undefined }, {}), []);
});

test('Steady never goes to zero where the preset did not: some services refuse it', () => {
    assert.equal(styleTemp(0.2, 'steady', 2), 0.05);
    assert.equal(styleTemp(0.2, 'steady', 2, 0.1), 0.1);
    assert.equal(styleTemp(0, 'steady', 2), 0);
    assert.equal(styleTemp(0.05, 'steady', 2, 0.1), 0.05);
});

test('a list that SillyTavern shares between the preset and the settings still counts as changed', () => {
    const list = [], live = { logit_bias: list, temp: 1 }, saved = { logit_bias: list, temp: 1 }, base = fingerprint(live);
    list.push({ id: 1, text: 'a', value: 5 });
    assert.deepEqual(changedKeys(settled(base, live, saved), live, saved), ['logit_bias']);
});

test('moved: a new start for these settings only', () => {
    const base = fingerprint({ context: 200000, temperature: 1.2, top_p: 1 }), live = { context: 128000, temperature: 1, top_p: 0.5 };
    assert.deepEqual(changedKeys(moved(base, live, ['context', 'temperature', 'none']), live, null), ['top_p']);
    assert.equal(moved(base, live, []), base);
});

// pagekit.js puts shared/*.js into the page by hand: a name in its list that the file no longer has stops the whole part.
test('what the page gets from shared/ exists there', async () => {
    const kit = fs.readFileSync(new URL('../../pagekit.js', import.meta.url), 'utf8');
    const lists = [...kit.matchAll(/'shared', '([\w-]+\.js)'[\s\S]{0,900}?return \{ ([\w\s,]+) \};/g)];
    assert.ok(lists.length >= 5, `lists found: ${lists.length}`);
    for (const [, file, names] of lists) {
        const has = await import(new URL(`../../shared/${file}`, import.meta.url).href);
        for (const n of names.split(',').map(s => s.trim()).filter(Boolean)) assert.ok(n in has, `${file}: ${n}`);
    }
});
