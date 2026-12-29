// shared/ai.js: what of a preset was changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fingerprint, changedKeys, settled, moved } from '../../shared/ai.js';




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
    const lists = [...kit.matchAll(/readShared\('((?!say\.)[\w-]+\.js)'\)[\s\S]{0,900}?return \{ ([\w\s,]+) \};/g)];
    assert.ok(lists.length >= 5, `lists found: ${lists.length}`);
    for (const [, file, names] of lists) {
        const has = await import(new URL(`../../shared/${file}`, import.meta.url).href);
        for (const n of names.split(',').map(s => s.trim()).filter(Boolean)) assert.ok(n in has, `${file}: ${n}`);
    }
});
