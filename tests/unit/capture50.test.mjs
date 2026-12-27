// F8 (Batch 50): what was drawn can be taken, moved and pulled; the user's own notes can be read, changed and deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boundsOf, handlesOf, hits, movedBy, pulled, straight } from '../../shared/capture.js';
import * as recorder from '../../recorder.js';

const box = { tool: 'box', x: 100, y: 100, width: 200, height: 100 }, arrow = { tool: 'arrow', x0: 10, y0: 10, x1: 110, y1: 10 }, pen = { tool: 'pen', points: [{ x: 0, y: 0 }, { x: 50, y: 50 }] };
test('a box is taken at its frame, so that what stands inside can be taken too; the others where they are', () => {
    assert.ok(hits(box, { x: 100, y: 150 })); assert.ok(!hits(box, { x: 200, y: 150 })); assert.ok(hits({ ...box, tool: 'hide' }, { x: 200, y: 150 })); assert.ok(hits(arrow, { x: 60, y: 14 })); assert.ok(!hits(arrow, { x: 60, y: 40 })); assert.ok(hits(pen, { x: 25, y: 27 }));
    assert.ok(hits({ tool: 'number', x: 50, y: 50 }, { x: 58, y: 55 })); assert.ok(hits({ tool: 'text', text: 'small', x: 0, y: 0 }, { x: 30, y: 10 }, 7, () => 40)); assert.deepEqual(boundsOf(arrow), { x: 10, y: 10, width: 100, height: 0 });
});
test('moved, pulled at a corner (also over the other side), and straight with Shift', () => {
    assert.deepEqual(movedBy(box, 5, -5), { ...box, x: 105, y: 95 }); assert.deepEqual(movedBy(arrow, 1, 2), { ...arrow, x0: 11, y0: 12, x1: 111, y1: 12 }); assert.deepEqual(movedBy(pen, 1, 1).points[1], { x: 51, y: 51 });
    assert.deepEqual(pulled(box, 'se', { x: 350, y: 250 }), { ...box, width: 250, height: 150 }); assert.deepEqual(pulled(box, 'nw', { x: 320, y: 220 }), { ...box, x: 300, y: 200, width: 20, height: 20 }); assert.equal(pulled(arrow, 'end', { x: 1, y: 2 }).x1, 1); assert.equal(handlesOf(pen).length, 0);
    assert.deepEqual(straight('box', { x: 0, y: 0 }, { x: 30, y: -10 }), { x: 30, y: -30 }); const s = straight('arrow', { x: 0, y: 0 }, { x: 100, y: 8 }); assert.ok(Math.abs(s.y) < 0.001 && s.x > 100);
});
test('own notes: the newest first; a changed text and a deleted one leave every other line as it was', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-f8-')); recorder.init({ userData: dir, version: '1.0.0-dev.1', env: {}, on: true, logLine() {} });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('x')]), wait = () => new Promise(r => setTimeout(r, 5));
    const one = await recorder.mark({ word: 'First\n\n1. here', kind: 'wish', pictures: [{ png, rect: [0, 0, 9, 9], marks: [{ tool: 'number', n: 1, tokens: ['#WorldInfo'] }, { tool: 'evil', n: 1 }] }] }); await wait(); recorder.note({ k: 'console', file: 'x', line: 3 }); const two = await recorder.mark({ word: 'Second', follows: one.t }); await wait();
    let list = recorder.marks(); assert.deepEqual(list.map(n => n.word), ['Second', 'First\n\n1. here']); assert.equal(list[0].follows, one.t); assert.equal(list[1].t, one.t); assert.equal(list[1].kind, 'wish'); assert.deepEqual(list[1].areas[0].marks, [{ tool: 'number', n: 1, at: recorder.placeOf(['#WorldInfo']) }]);
    assert.ok(fs.existsSync(recorder.pictureFile(list[1].picture))); assert.equal(recorder.pictureFile('../settings.json'), '');
    assert.deepEqual(await recorder.changeMark(two.t, 'Second, better'), { ok: true }); assert.equal(recorder.marks()[0].word, 'Second, better');
    const file = path.join(recorder.folder(), fs.readdirSync(recorder.folder()).find(f => f.endsWith('.jsonl'))), before = fs.readFileSync(file, 'utf8').split('\n').filter(l => l.includes('"console"'));
    assert.deepEqual(await recorder.changeMark(one.t, null), { ok: true }); list = recorder.marks(); assert.equal(list.length, 1); assert.equal(fs.readdirSync(path.join(recorder.folder(), 'pictures')).length, 0); assert.deepEqual(fs.readFileSync(file, 'utf8').split('\n').filter(l => l.includes('"console"')), before); assert.equal(before.length, 1);
    assert.equal((await recorder.changeMark(one.t, 'x')).error, 'gone'); fs.rmSync(dir, { recursive: true, force: true });
});
