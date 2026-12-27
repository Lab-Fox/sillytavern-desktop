// F8 (shared/capture.js, capture.js): what is covered with "Hide" is covered in every area; a picture that wasn't written is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderAreaToCanvas } from '../../shared/capture.js';

// A canvas of numbers: 1 = secret, 0 = anything else
const canvas = (w, h) => {
    const px = new Uint8Array(w * h), c = { width: w, height: h, px };
    const fill = (x, y, a, b) => { for (let j = Math.max(0, Math.round(y)); j < Math.min(h, y + b); j++) for (let i = Math.max(0, Math.round(x)); i < Math.min(w, x + a); i++) px[j * w + i] = 0; };
    c.getContext = () => new Proxy({ drawImage: (s, sx, sy, sw, sh) => { for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) px[j * w + i] = s.px[(sy + j) * s.width + sx + i]; }, fillRect: fill }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
    return c;
};
test('covered in one area is covered in all of them, at 100 and 150 %', () => {
    for (const k of [1, 1.5]) {
        const base = canvas(400 * k, 300 * k); for (let y = 100 * k; y < 120 * k; y++) for (let x = 100 * k; x < 200 * k; x++) base.px[y * base.width + x] = 1;
        const hides = [{ tool: 'hide', x: 98, y: 98, width: 105, height: 25 }], secret = (area, h) => renderAreaToCanvas(base, area, k, k, canvas, h).px.reduce((a, b) => a + b, 0);
        const areas = [{ rect: { x: 90, y: 90, width: 150, height: 60 }, strokes: [] }, { rect: { x: 0, y: 0, width: 400, height: 300 }, strokes: [] }];
        assert.ok(areas.every(a => secret(a, []) > 0)); assert.deepEqual(areas.map(a => secret(a, hides)), [0, 0]);
    }
});
test('every place in the F8 page that draws an area covers it', () => {
    const html = fs.readFileSync(new URL('../../capture.html', import.meta.url), 'utf8'), calls = html.split('renderAreaToCanvas(').slice(1).map(x => x.slice(0, 420));
    assert.equal(calls.length, 3); for (const c of calls) assert.match(c, /state\.hides/);
});
