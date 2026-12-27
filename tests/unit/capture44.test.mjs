import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeRect, scaleRect, drawAnnotation, translateStroke, HIDE_BG, HIDE_TILE } from '../../shared/capture.js';
import * as recorder from '../../recorder.js';
import { read, sumUp } from '../../tools/recorder-report.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const fakePng = tag => Buffer.concat([PNG_SIG, Buffer.from(tag)]);

function hexToRgba(hex) {
    const clean = hex.replace('#', '');
    return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
        255,
    ];
}

// Tiny software 2D context supporting fillRect/save/restore for proving irreversible Hide redaction.
function makePixelBuffer(width, height, fillRgba) {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
        data[i] = fillRgba[0]; data[i + 1] = fillRgba[1]; data[i + 2] = fillRgba[2]; data[i + 3] = fillRgba[3];
    }
    const ctx = {
        globalCompositeOperation: 'source-over',
        globalAlpha: 1,
        fillStyle: '#000000',
        save() {},
        restore() {},
        fillRect(x, y, w, h) {
            const [r, g, b, a] = hexToRgba(this.fillStyle);
            const alpha = this.globalAlpha;
            const x0 = Math.max(0, Math.floor(x));
            const y0 = Math.max(0, Math.floor(y));
            const x1 = Math.min(width, Math.ceil(x + w));
            const y1 = Math.min(height, Math.ceil(y + h));
            for (let py = y0; py < y1; py++) {
                for (let px = x0; px < x1; px++) {
                    const idx = (py * width + px) * 4;
                    if (alpha >= 1) {
                        data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = a;
                    }
                }
            }
        },
    };
    return { data, ctx };
}

test('normalizeRect sorts, clamps, and rejects tiny areas', () => {
    assert.deepEqual(normalizeRect(200, 150, 100, 50, 400, 300), { x: 100, y: 50, width: 100, height: 100 });
    assert.deepEqual(normalizeRect(-20, -10, 500, 400, 400, 300), { x: 0, y: 0, width: 400, height: 300 });
    assert.equal(normalizeRect(10, 10, 20, 25, 400, 300), null); // width = 10 < MIN_AREA
    assert.equal(normalizeRect(10, 10, 30, 20, 400, 300), null); // height = 10 < MIN_AREA
});

test('scaleRect scales accurately at 100% and 150% DPI without exceeding image bounds', () => {
    assert.deepEqual(scaleRect({ x: 10, y: 20, width: 100, height: 80 }, 1, 1, 1280, 720), { x: 10, y: 20, width: 100, height: 80 });
    assert.deepEqual(scaleRect({ x: 10, y: 20, width: 100, height: 80 }, 1.5, 1.5, 1920, 1080), { x: 15, y: 30, width: 150, height: 120 });
    assert.deepEqual(scaleRect({ x: 900, y: 500, width: 200, height: 200 }, 1.5, 1.5, 1367, 768), { x: 1350, y: 750, width: 17, height: 18 });
});

test('Hide redaction is irreversible and byte-for-byte identical regardless of secret pixels underneath', () => {
    const a = makePixelBuffer(80, 60, [255, 0, 255, 255]); // bright magenta secret
    const b = makePixelBuffer(80, 60, [0, 255, 128, 255]); // bright green secret
    const hideItem = { tool: 'hide', x: 10, y: 12, width: 40, height: 24 };
    drawAnnotation(a.ctx, hideItem, 1);
    drawAnnotation(b.ctx, hideItem, 1);

    const bg = hexToRgba(HIDE_BG);
    const tile = hexToRgba(HIDE_TILE);
    for (let y = 12; y < 36; y++) {
        for (let x = 10; x < 50; x++) {
            const idx = (y * 80 + x) * 4;
            // Identical between both secrets.
            assert.deepEqual([...a.data.subarray(idx, idx + 4)], [...b.data.subarray(idx, idx + 4)]);
            // Fully opaque and strictly HIDE_BG or HIDE_TILE.
            assert.equal(a.data[idx + 3], 255);
            const px = [...a.data.subarray(idx, idx + 4)];
            assert.ok(
                (px[0] === bg[0] && px[1] === bg[1] && px[2] === bg[2])
                || (px[0] === tile[0] && px[1] === tile[1] && px[2] === tile[2]),
                `unexpected pixel inside hide box: ${px}`,
            );
        }
    }
    // Outside pixels stay untouched.
    assert.deepEqual([...a.data.subarray(0, 4)], [255, 0, 255, 255]);
    assert.deepEqual([...b.data.subarray(0, 4)], [0, 255, 128, 255]);
});

test('translateStroke shifts and scales every tool type', () => {
    assert.deepEqual(translateStroke({ tool: 'pen', points: [{ x: 10, y: 20 }] }, 5, 10, 2, 2).points, [{ x: 10, y: 20 }]);
    assert.deepEqual(translateStroke({ tool: 'arrow', x0: 10, y0: 20, x1: 30, y1: 40 }, 5, 10, 1.5, 1.5), { tool: 'arrow', x0: 7.5, y0: 15, x1: 37.5, y1: 45 });
    assert.deepEqual(translateStroke({ tool: 'box', x: 10, y: 20, width: 30, height: 40 }, 10, 20, 2, 2), { tool: 'box', x: 0, y: 0, width: 60, height: 80 });
    assert.deepEqual(translateStroke({ tool: 'text', x: 12, y: 24, text: 'hi' }, 2, 4, 2, 2), { tool: 'text', x: 20, y: 40, text: 'hi' });
});

test('recorder stores multi-area marks, rejects non-PNG buffers, prunes old area files, and report formats them', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cap44-rec-'));
    const now = new Date(2026, 11, 27, 14, 5, 6).getTime();
    try {
        recorder.init({ userData: tmp, version: '1.10.0-dev.20261227', clock: () => now });
        const recDir = path.join(tmp, 'recorder');
        const picDir = path.join(recDir, 'pictures');
        fs.mkdirSync(picDir, { recursive: true });
        // Old multi-area picture should be pruned on setOn(true).
        fs.writeFileSync(path.join(picDir, '2026-12-01-120000-1.png'), fakePng('old'));
        fs.writeFileSync(path.join(picDir, '2026-12-26-120000-1.png'), fakePng('keep'));
        recorder.setOn(true);
        assert.equal(fs.existsSync(path.join(picDir, '2026-12-01-120000-1.png')), false);
        assert.equal(fs.existsSync(path.join(picDir, '2026-12-26-120000-1.png')), true);

        const res = await recorder.mark({
            word: 'Two broken spots',
            from: 'sidepanel',
            open: [['#WorldInfo']],
            before: [{ tokens: ['g:layout-open-ai'], ms: 120, ago: 2000 }],
            pictures: [
                { png: fakePng('area1'), rect: [10, 20, 300, 200] },
                { png: Buffer.from('not-a-png'), rect: [0, 0, 50, 50] },
                { png: fakePng('area2'), rect: [400, 50, 250, 180] },
            ],
        }, null);
        assert.equal(res.ok, true);
        assert.equal(res.areas, 2);

        const { notes } = read(recDir);
        const s = sumUp(notes);
        assert.equal(s.marks.length, 1);
        assert.equal(s.marks[0].from, 'sidepanel');
        assert.equal(s.marks[0].areas.length, 2);
        assert.equal(s.marks[0].areas[0].picture, '2026-12-27-140506-1.png');
        assert.equal(s.marks[0].areas[1].picture, '2026-12-27-140506-2.png');
        assert.ok(fs.existsSync(path.join(picDir, '2026-12-27-140506-1.png')));
        assert.ok(fs.existsSync(path.join(picDir, '2026-12-27-140506-2.png')));

        const reportOut = execFileSync(process.execPath, [
            path.resolve(new URL('../../tools/recorder-report.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
            recDir,
            '--marks',
        ], { encoding: 'utf8' });
        assert.match(reportOut, /Two broken spots/);
        assert.match(reportOut, /from: sidepanel/);
        assert.match(reportOut, /2026-12-27-140506-1\.png \[10,20 300x200\]/);
        assert.match(reportOut, /2026-12-27-140506-2\.png \[400,50 250x180\]/);
        assert.match(reportOut, /layout-open-ai/);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('capture.html enforces connect-src none so nothing leaves the PC', () => {
    const html = fs.readFileSync(new URL('../../capture.html', import.meta.url), 'utf8');
    assert.match(html, /connect-src 'none'/);
});
