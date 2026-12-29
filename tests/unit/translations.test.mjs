// The app's languages: English as the fallback, plural forms, Ask mode's map, and the files in locales/page and locales/guide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fill, pickForm, sayer, Tx } from '../../shared/say.js';
import * as i18n from '../../i18n.js';
import { guideKeys, plusKeys, problems } from '../../tools/i18n-keys.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = kind => fs.readdirSync(path.join(APP, 'locales', kind)).filter(f => f.endsWith('.json'));
const strings = (kind, f) => JSON.parse(fs.readFileSync(path.join(APP, 'locales', kind, f), 'utf8')).strings;

test('what has no translation is shown in English', () => {
    const say = sayer({ lang: 'id', dict: { Save: 'Simpan', Empty: '' } });
    assert.equal(say('Save'), 'Simpan');
    assert.equal(say('Empty'), 'Empty');
    assert.equal(say('Not there, {name}', { name: 'Mira' }), 'Not there, Mira');
    assert.equal(say('toString'), 'toString');
    assert.equal(Tx('Save'), 'Save');
});

test('plural forms: one in Indonesian, two in English, also when only the translation is missing', () => {
    const key = '{n} prompt|{n} prompts', say = sayer({ lang: 'id', dict: { [key]: '{n} prompt-nya' } });
    assert.deepEqual([1, 2].map(n => say(key, { n })), ['1 prompt-nya', '2 prompt-nya']);
    assert.deepEqual([1, 2].map(n => sayer({ lang: 'id' })(key, { n })), ['1 prompt', '2 prompts']);
    assert.deepEqual([1, 2, 5].map(n => pickForm('a|b|c', n, new Intl.PluralRules('ru'))), ['a', 'b', 'c']);
});

test('only the count {n} is written as the language does; a value that is missing stays visible', () => {
    const say = sayer({ lang: 'id' });
    assert.equal(say('{n} of {max}', { n: 1200, max: 8192 }), '1.200 of 8192');
    assert.equal(fill('{a} {b}', { a: 1 }), '1 {b}');
    assert.equal(say.locale, 'id');
    assert.equal(sayer().locale, undefined);
});

test("Ask mode's map: translated where there is a text, with the English name for the search", () => {
    const map = { v: 1, page: [{ id: 'a', name: 'Save', text: 'Saves it.' }, { id: 'b', name: 'Load', text: 'Loads it.' }], bar: [{ id: 'c', name: 'Bar', text: 'The bar.' }] };
    const out = i18n.translateMap(map, { Save: 'Simpan', 'Loads it.': 'Memuatnya.' });
    assert.deepEqual(out.page[0], { id: 'a', name: 'Simpan', text: 'Saves it.', en: 'Save' });
    assert.deepEqual(out.page[1], { id: 'b', name: 'Load', text: 'Memuatnya.' });
    assert.equal(out.bar[0], map.bar[0]);
    assert.equal(map.page[0].name, 'Save');
    assert.deepEqual(i18n.translateMap(map, {}), map);
});

test('English and a language without files have nothing to add', () => {
    assert.deepEqual(i18n.readMore('page', 'en'), {});
    assert.deepEqual(i18n.readMore('page', '../../package'), {});
    assert.ok(Object.keys(i18n.readMore('page', 'id')).length > 1000);
});

test('the files of SillyTavern+ and Ask mode: known languages, known texts, nothing broken', () => {
    const guide = guideKeys(), known = { page: new Set(plusKeys().keys()), guide: new Set([...guide.keys.keys(), ...guide.may]) };
    for (const kind of ['page', 'guide']) for (const f of files(kind)) {
        const id = f.slice(0, -5);
        assert.ok(i18n.byId(id), `${kind}/${f}: no such language in locales/`);
        for (const [key, value] of Object.entries(strings(kind, f))) {
            assert.ok(known[kind].has(key), `${kind}/${f}: the app has no text "${key}"`);
            if (value) assert.deepEqual(problems(key, value, id, { plain: kind === 'guide' }), [], `${kind}/${f}: ${key}`);
        }
    }
});

test('Indonesian is complete in both', () => {
    const page = strings('page', 'id.json'), guide = strings('guide', 'id.json');
    assert.deepEqual([...plusKeys().keys()].filter(k => !page[k]), []);
    assert.deepEqual([...guideKeys().keys.keys()].filter(k => !guide[k]), []);
});
