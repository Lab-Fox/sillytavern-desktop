// The recorder of the Developer app (Batch D1): what may stand in its files. Everything private goes in here, nothing may come out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clean, errorText, fileOf, place, stackOf, vocabulary } from '../../shared/recorder.js';
import { ST_DEFAULTS } from '../../shared/stdefaults.js';
import { KNOWN } from '../../shared/notices.js';

const MAP = JSON.parse(fs.readFileSync(new URL('../../guide/map.json', import.meta.url), 'utf8')), VOC = { ...vocabulary(MAP, ST_DEFAULTS), notices: new Set(Object.keys(KNOWN)) };
const KINDS = ['start', 'click', 'block', 'sum', 'error', 'console', 'notice', 'gone', 'cut', 'stuck', 'crash', 'mark'];

test('places: our own names and SillyTavern\'s ids, the innermost that is known; nothing else', () => {
    assert.equal(place(['g:layout-open-ai'], VOC), 'layout-open-ai'); assert.equal(place(['#openai_function_calling', '#left-nav-panel'], VOC), VOC.by.get('#openai_function_calling'));
    assert.equal(place(['#Ilse-secret', '.Ilse', '#WorldInfo'], VOC), VOC.by.get('#WorldInfo')); assert.equal(place(['#Ilse', 'g:Ilse', 'Ilse', 7, null], VOC), ''); assert.equal(place('x', VOC), '');
    assert.ok(VOC.names.size > 900);
    // (the list of models: select2 puts its own box before it)
    assert.equal(place(['.select2-selection__rendered', '#select2-model_nanogpt_select-container', '#rm_api_block'], VOC), 'model_nanogpt_select'); assert.equal(place(['#select2-Ilse-container', '#rm_api_block'], VOC), VOC.by.get('#rm_api_block'));
});
test('files: SillyTavern\'s, its extensions\' and ours; the rest is "other"', () => {
    const f = u => fileOf(u);
    assert.deepEqual([f('http://localhost:8000/script.js?v=1'), f('http://127.0.0.1:8000/scripts/extensions/third-party/ST-Copilot/index.js'), f('stdesk/layout.js'), f('node:fs')], ['script.js', 'scripts/extensions/third-party/ST-Copilot/index.js', 'stdesk/layout.js', 'node']);
    assert.deepEqual([f('C:\\Users\\Ilse\\app\\resources\\app.asar\\main.js'), f('file:///F:/x/resources/app.asar/shared/ai.js')], ['app/main.js', 'app/shared/ai.js']);
    for (const u of ['http://localhost:8000/characters/Ilse.png', 'http://localhost:8000/scripts/Ilse%20und%20Tom.js', 'blob:http://localhost/123', 'https://evil.example/scripts/../../Ilse.js', 'VM123', '', null, 'C:\\Users\\Ilse\\Ilse.js', 'http://localhost:8000/user/files/Ilse.js']) assert.equal(f(u), 'other', String(u));
});
test('errors: a sentence of the browser without what it names, never the text itself', () => {
    assert.equal(errorText("Cannot read properties of undefined (reading 'Ilse')"), 'Cannot read properties of undefined'); assert.equal(errorText('Ilse is not defined'), '… is not defined'); assert.equal(errorText('Unexpected token \'I\', "Ilse says" is not valid JSON'), 'not valid JSON');
    assert.equal(errorText("Failed to execute 'querySelector' on 'Document': '#Ilse!' is not a valid selector."), 'Failed to execute querySelector on Document'); assert.equal(errorText('Request failed with status 429 for Ilse'), 'status 429');
    assert.equal(errorText('Ilse went to the harbour'), 'other, 24 letters'); assert.equal(errorText(''), '');
    const s = stackOf('TypeError: Ilse\n    at openChat (http://localhost:8000/script.js:12:34)\n    at async Ilse.run (http://localhost:8000/characters/Ilse.js:1:2)\n    at http://localhost:8000/scripts/x.js:5:6\n  Ilse');
    assert.deepEqual(s, [{ file: 'script.js', line: 12, col: 34 }, { file: 'other', line: 1, col: 2 }, { file: 'scripts/x.js', line: 5, col: 6 }]);
    assert.deepEqual(stackOf('at openPanel (stdesk/layout.js:9:8)\nat Object.Ilse (http://localhost:8000/script.js:1:2)'), [{ fn: 'openPanel', file: 'stdesk/layout.js', line: 9, col: 8 }, { file: 'script.js', line: 1, col: 2 }]);
});
test('a note that isn\'t one is dropped, and what a note doesn\'t know as well', () => {
    for (const n of [null, 7, 'Ilse', {}, { k: 'Ilse' }, { k: '__proto__' }, { k: 'constructor' }]) assert.equal(clean(n, VOC), null);
    assert.deepEqual(clean({ k: 'click', tokens: ['g:layout-open-ai'], ms: 123.4, late: -5, chat: 'Ilse', key: 'q', by: 'q' }, VOC), { k: 'click', at: 'layout-open-ai', ms: 123, late: 0, counts: {} });
});

// Something private in every place of every kind of note, whatever its shape.
const SECRET = ['Ilse Vandermeer', 'sk-or-v1-abcdef0123456789', 'C:\\Users\\Ilse\\cards\\Ilse.png', 'http://192.168.1.77:5001/v1?key=hunter2', 'She closed the shop. "Until the storm," she said.', 'Ilse', '#Ilse', 'g:Ilse', '.Ilse', '__proto__'];
const FIELDS = ['app', 'st', 'plus', 'motion', 'size', 'zoom', 'extensions', 'counts', 'tokens', 'by', 'ms', 'late', 'ago', 'style', 'scripts', 'clicks', 'minutes', 'from', 'name', 'message', 'stack', 'times', 'file', 'line', 'type', 'id', 'what', 'how', 'why', 'picture', 'areas', 'open', 'before', 'at', 'in', 'says', 'chat', 'text', 'value', 'title', 'detail'];
const shapes = s => [s, [s], [[s]], { [s]: s }, [{ tokens: [s], file: s, fn: s, how: s, at: s, name: s, ms: s, px: s, by: s, n: s, mid: s, worst: s, k: s }], { messages: s, shown: s, [s]: 5 }, `at ${s} (${s}:1:2)\n    at ${s} (http://localhost:8000/script.js:1:2)`];
test('nothing private comes out, wherever it is put in', () => {
    let tried = 0;
    for (const k of KINDS) for (const f of FIELDS) for (const s of SECRET) for (const v of shapes(s)) {
        // (names of extensions are kept: folders of public extensions. A name without signs could stand there.)
        if (k === 'start' && f === 'extensions') continue;
        const out = JSON.stringify(clean({ k, [f]: v }, VOC)); tried++;
        assert.ok(!/ilse|vandermeer|hunter2|abcdef|192\.168|storm|shop/i.test(out), `${k}.${f}: ${out}`);
    }
    assert.ok(tried > 20000, String(tried));
    const all = Object.fromEntries(FIELDS.filter(f => f !== 'extensions').map((f, i) => [f, shapes(SECRET[i % SECRET.length])[i % 7]])); for (const k of KINDS) assert.ok(!/ilse|hunter2|storm/i.test(JSON.stringify(clean({ k, ...all }, VOC))), k);
});
test('the one text that stays is what the user writes themselves; an extension with odd signs in its name is "other"', () => {
    assert.equal(clean({ k: 'mark', word: ' the  list\n jumped ' }, VOC).word, 'the list\njumped'); assert.equal(clean({ k: 'mark', word: 'x'.repeat(5000) }, VOC).word.length, 4000);
    assert.deepEqual(clean({ k: 'start', extensions: ['ST-Copilot', 'C:\\Users\\Ilse', 'a/b'] }, VOC).extensions, ['ST-Copilot', 'other', 'other']);
});

// ---- The files (recorder.js) and the report ----
import os from 'node:os';
import path from 'node:path';
import * as recorder from '../../recorder.js';
import { read, sumUp } from '../../tools/recorder-report.mjs';
const DAY = 864e5, NOW = new Date(2026, 11, 25, 12).getTime();
const make = (opts = {}) => { const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-')); let t = NOW; recorder.init({ userData, version: '1.10.0-dev.202612251200', clock: () => t, ...opts }); return { dir: path.join(userData, 'recorder'), userData, later: ms => { t += ms; }, done: () => fs.rmSync(userData, { recursive: true, force: true }) }; };
test('a chat that stood still: numbers and places, no words', () => {
    const n = clean({ k: 'stuck', tokens: ['.Ilse', '#chat'], way: 'sideways', top: 700.4, max: 900, view: 983, turns: 3, bounced: 'yes', helped: true, last: 2, code: true, thoughts: 1, boxes: [{ tokens: ['#Ilse'], room: 0, holds: true, says: 'Ilse' }], reply: 1000, frame: 16.7, says: 'Ilse' }, VOC);
    assert.deepEqual(n, { k: 'stuck', at: VOC.by.get('#chat'), way: 'down', top: 700, max: 900, view: 983, turns: 3, helped: true, last: 2, code: true, thoughts: 1, boxes: [{ at: 'unknown', room: 0, holds: true }], reply: 1000, frame: 17, counts: n.counts });
});
test('a chat that went back: who did it, by file and line only', () => {
    const n = clean({ k: 'stuck', tokens: ['#chat'], way: 'down', top: 243, max: 1096, back: true, by: ['index.js:33427', 'C:/Users/Ilse/x.js:1', 'unknown', 'Ilse says hello'], own: true, held: false, resized: 4200, tops: [0, 79, 'Ilse'], seen: true, focus: false }, VOC);
    assert.deepEqual([n.back, n.by, n.own, n.held, n.resized, n.tops, n.seen, n.focus, n.helped], [true, ['index.js:33427', 'unknown'], true, false, 4200, [0, 79, 0], undefined, false, false]);
});
test('only a version with "-dev" has it, and only when it is on', () => {
    for (const [version, env, there] of [['1.10.0', {}, false], ['1.10.0-preview.1', {}, false], ['1.10.0-dev.5', {}, true], ['1.9.1', { ST_DESKTOP_RECORDER: '1' }, true]]) { const r = make({ version, env }); assert.equal(recorder.available(), there, version); assert.equal(!!recorder.note({ k: 'crash', why: 'hang' }), there); recorder.flush(true); assert.equal(fs.existsSync(r.dir), there); r.done(); }
    const r = make({ on: false }); assert.equal(recorder.note({ k: 'crash', why: 'hang' }), null); recorder.setOn(true); assert.ok(recorder.note({ k: 'crash', why: 'hang' })); recorder.setOn(false); assert.equal(read(r.dir).notes.length, 1); r.done();
});
test('one file a day, at most 5 MB, two weeks; pictures go too', () => {
    const r = make(), old = n => new Date(NOW - n * DAY).toLocaleDateString('sv-SE'); fs.mkdirSync(path.join(r.dir, 'pictures'), { recursive: true });
    for (const n of [1, 13, 15, 40]) { fs.writeFileSync(path.join(r.dir, `${old(n)}.jsonl`), '{"t":1,"k":"crash"}\n'); fs.writeFileSync(path.join(r.dir, 'pictures', `${old(n)}-120000.png`), 'x'); } fs.writeFileSync(path.join(r.dir, 'mine.txt'), 'x');
    recorder.setOn(true); assert.deepEqual(fs.readdirSync(r.dir).sort(), [`${old(13)}.jsonl`, `${old(1)}.jsonl`, 'mine.txt', 'pictures'].sort()); assert.equal(fs.readdirSync(path.join(r.dir, 'pictures')).length, 2);
    recorder.note({ k: 'crash', why: 'hang' }); recorder.flush(true); r.later(DAY); recorder.note({ k: 'crash', why: 'oom' }); recorder.flush(true); assert.ok(fs.existsSync(path.join(r.dir, '2026-12-25.jsonl')) && fs.existsSync(path.join(r.dir, '2026-12-26.jsonl')));
    for (let i = 0; i < 13000; i++) recorder.note({ k: 'mark', word: 'x'.repeat(500) }); recorder.flush(true); return new Promise(done => setTimeout(done, 300)).then(() => { assert.ok(fs.statSync(path.join(r.dir, '2026-12-26.jsonl')).size <= 5 * 1024 * 1024 + 1000); r.done(); });
});
test('the report: what is slow, how often, and what broke; a line that was cut off doesn\'t stop it', () => {
    const r = make(); for (const ms of [120, 200, 180]) recorder.note({ k: 'click', tokens: ['g:layout-open-persona'], ms, late: 50, scripts: [{ file: 'http://x/script.js', ms: 90, pos: 5 }] });
    for (let i = 0; i < 2; i++) recorder.note({ k: 'error', name: 'TypeError', message: "Cannot read properties of null (reading 'x')", stack: 'at a (http://x/script.js:1:2)' }); recorder.note({ k: 'sum', minutes: 3, clicks: [{ tokens: ['g:layout-open-ai'], n: 7, mid: 40, worst: 90 }] }); recorder.note({ k: 'mark', word: 'here' }); recorder.flush(true);
    fs.appendFileSync(path.join(r.dir, '2026-12-25.jsonl'), '{"t":1,"k":"cli'); const s = sumUp(read(r.dir).notes); r.done();
    assert.deepEqual(s.slow[0], { at: 'layout-open-persona', n: 3, ms: 180, late: 50, worst: 200, style: 0 }); assert.deepEqual(s.errors, [['TypeError: Cannot read properties of null  script.js:1', 2]]); assert.deepEqual(s.work[0], ['script.js @5', 270]); assert.equal(s.marks[0].word, 'here'); assert.deepEqual(s.clicks[0], { at: 'layout-open-ai', n: 7, ms: 40, worst: 90 });
});
