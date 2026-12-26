// The rules of translating marked words (shared/translate.js, Batch 39).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CODES, langName, codeOf, guess, cleanPrefs, chose, trimmed, isShort, sentenceAt, pieces, serviceOf, serviceName, requestFor, whyNot, placeAt } from '../../shared/translate.js';

test('languages: the services\' codes, with the browser\'s names', () => {
    assert.equal(new Set(CODES).size, CODES.length); assert.equal(langName('id'), 'Indonesian'); assert.equal(langName('iw'), 'Hebrew'); assert.equal(langName('jw'), 'Javanese');
    for (const c of CODES) assert.ok(/[A-Z]/.test(langName(c)), `${c} has a name`);
    assert.deepEqual(['id-ID', 'zh-Hant-TW', 'zh', 'pt', 'pt-PT', 'he', 'nb-NO', 'fil', 'xx', ''].map(codeOf), ['id', 'zh-TW', 'zh-CN', 'pt-BR', 'pt-PT', 'iw', 'no', 'tl', '', '']);
});
test('the first guess: reading in one\'s own language, writing English', () => {
    assert.equal(guess('read', { tags: ['en-US', 'id-ID'], target: 'en' }), 'id'); assert.equal(guess('read', { tags: ['en-US'], target: 'ja' }), 'ja'); assert.equal(guess('read', { tags: ['en-US'], target: 'en' }), 'en'); assert.equal(guess('read'), 'en');
    assert.equal(guess('write', { tags: ['id'], internal: 'en' }), 'en'); assert.equal(guess('write', { internal: '' }), 'en');
});
test('what is kept: only what there is, two languages apart, the last four', () => {
    assert.deepEqual(cleanPrefs(null), { read: '', write: '', recent: [], button: true }); assert.deepEqual(cleanPrefs({ read: 'xx', write: 'en', recent: ['id', 'zz', 7], button: false, more: 1 }), { read: '', write: 'en', recent: ['id'], button: false });
    let p = cleanPrefs(null); for (const c of ['id', 'ja', 'id', 'ko', 'de', 'fr']) p = chose(p, 'read', c); assert.equal(p.read, 'fr'); assert.equal(p.write, ''); assert.deepEqual(p.recent, ['fr', 'de', 'ko', 'id']); assert.equal(chose(p, 'read', 'xx'), p);
});
test('the room around marked words stays apart', () => {
    assert.deepEqual(trimmed('  word \n'), { before: '  ', body: 'word', after: ' \n' }); assert.deepEqual(trimmed(' '), { before: ' ', body: '', after: '' });
});
test('a word or two is short, a sentence is not', () => {
    for (const s of ['pier', 'the old pier', ' dusk ', '\u6e2f\u753a']) assert.ok(isShort(s), s); for (const s of ['', 'She left. He stayed', 'one two three four', 'a\nb', '\u5f7c\u5973\u306f\u6e2f\u3067\u5f85\u3063\u3066\u3044\u305f']) assert.ok(!isShort(s), s);
});
test('the sentence a word stands in', () => {
    const t = 'The tide is early. She waits at the pier, alone. He nods.\nAnother line with a pier.', at = t.indexOf('pier');
    assert.equal(sentenceAt(t, at, at + 4, 'en'), 'She waits at the pier, alone.'); assert.equal(sentenceAt(t, t.lastIndexOf('pier'), t.lastIndexOf('pier') + 4, 'en'), 'Another line with a pier.');
    assert.equal(sentenceAt('pier', 0, 4), '', 'nothing around it'); assert.equal(sentenceAt('pier.', 0, 4), ''); assert.equal(sentenceAt(t, -1, 3), ''); assert.equal(sentenceAt('x '.repeat(400), 4, 5), '', 'too long to help');
});
test('long texts go in pieces that are the text again', () => {
    const t = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} is here. And one more!${i % 7 ? ' ' : '\n\n'}`).join('');
    for (const most of [50, 333, 1000]) { const p = pieces(t, most); assert.equal(p.join(''), t); assert.ok(p.every(x => x.length <= most && x.length)); }
    assert.equal(pieces('x'.repeat(2500), 1000).length, 3); assert.deepEqual(pieces('', 10), []);
});
test('asked the same way as SillyTavern\'s own extension does', () => {
    assert.equal(serviceOf({}), 'google'); assert.equal(serviceOf({ provider: 'constructor' }), 'google'); assert.equal(serviceOf({ provider: 'deepl' }), 'deepl'); assert.equal(serviceName('libre'), 'LibreTranslate');
    assert.deepEqual(requestFor('google', 'a', 'id'), { path: '/api/translate/google', body: { text: 'a', lang: 'id' } }); assert.deepEqual(requestFor('yandex', 'a', 'id').body, { chunks: ['a'], lang: 'id' }); assert.equal(requestFor('deepl', 'a', 'id', { deepl_endpoint: 'pro' }).body.endpoint, 'pro');
    assert.deepEqual(requestFor('oneringtranslator', 'a', 'en', { internal_language: 'en', target_language: 'id' }), { path: '/api/translate/onering', body: { text: 'a', from_lang: 'id', to_lang: 'en' } });
    for (const s of ['time', 0, 400, 403, 500]) assert.ok(whyNot('google', s).length > 20);
});
test('button and box: below the words, above when there is no room, never outside', () => {
    const view = { w: 1000, h: 700 }, size = { w: 300, h: 200 };
    assert.deepEqual(placeAt({ left: 100, right: 150, top: 100, bottom: 120 }, size, view), { x: 100, y: 127 }); assert.deepEqual(placeAt({ left: 900, right: 950, top: 600, bottom: 620 }, size, view), { x: 692, y: 393 });
    for (const at of [{ left: -50, top: -20, bottom: -5 }, { left: 5000, top: 5000, bottom: 5010 }, { left: 10, top: 100, bottom: 650 }]) { const p = placeAt(at, size, view); assert.ok(p.x >= 8 && p.y >= 8 && p.x + 300 <= 992 && p.y + 200 <= 700, JSON.stringify([at, p])); }
});
