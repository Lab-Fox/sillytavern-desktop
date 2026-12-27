import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const png = require('../../addons/card-image-fixer/png.cjs');
const scanner = require('../../addons/card-image-fixer/scanner.cjs');
const query = require('../../addons/card-image-fixer/query.cjs');
const mainAddon = require('../../addons/card-image-fixer/main.cjs');

const REAL_ST_ROOT = process.env.ST_CLONE || ''; // SillyTavern's own pictures; without it that test is skipped
const REAL_AI4_PATH = path.join(REAL_ST_ROOT, 'public', 'img', 'ai4.png');

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
}

function makeCustomPng({ width, height, bitDepth = 8, colorType = 6, plte = null, trns = null, rawScanlines, extraChunks = [] }) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = bitDepth;
    ihdr[9] = colorType;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    const chunks = [png.PNG_SIG, makeChunk('IHDR', ihdr)];
    if (plte) chunks.push(makeChunk('PLTE', plte));
    if (trns) chunks.push(makeChunk('tRNS', trns));
    chunks.push(makeChunk('IDAT', zlib.deflateSync(rawScanlines)));
    for (const ec of extraChunks) chunks.push(makeChunk(ec.type, ec.data));
    chunks.push(makeChunk('IEND', Buffer.alloc(0)));
    return Buffer.concat(chunks);
}

test('a picture of 8 random pixels over and over is found, drawn patterns are not', () => {
    const noise = [[201, 14, 90], [3, 250, 77], [140, 60, 222], [9, 9, 130], [255, 180, 2], [66, 201, 199], [120, 0, 31], [30, 99, 240]];
    const status = (w, h, fn) => scanner.classifyImageStatus(png.makeTestPng(w, h, fn)).reason;
    for (const w of [400, 403, 512]) assert.equal(status(w, 600, (x, y) => [...noise[(y * w + x) % 8], 255]), 'pattern');
    assert.equal(status(400, 600, (x, y) => (y > 300 ? [x & 255, y & 255, 3, 255] : [...noise[x % 8], 255])), 'ok');
    assert.equal(status(400, 600, x => (x % 8 < 4 ? [0, 0, 0, 255] : [255, 255, 255, 255])), 'ok'); // stripes
    assert.equal(status(400, 600, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? [20, 20, 20, 255] : [240, 240, 240, 255]), 'ok');
    assert.equal(status(400, 600, x => [100 + (x % 8), 100, 100, 255]), 'ok'); // a faint weave
});

test('results kept by an earlier version are looked at anew', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cif-rules-'));
    fs.writeFileSync(path.join(dir, 'a.png'), png.makeTestPng(64, 64, (x, y) => [x * 4, y * 4, 9, 255]));
    const first = scanner.scanDirectory(dir, { placeholders: [] });
    assert.equal(scanner.scanDirectory(dir, { placeholders: [], cache: first.nextCache }).cacheHits, 1);
    first.nextCache['a.png'].placeholderKey = '';
    assert.equal(scanner.scanDirectory(dir, { placeholders: [], cache: first.nextCache }).cacheMisses, 1);
    fs.rmSync(dir, { recursive: true });
});

function makeITXtData(keyword, text, compressed = false) {
    const textBuf = compressed ? zlib.deflateSync(Buffer.from(text, 'utf8')) : Buffer.from(text, 'utf8');
    return Buffer.concat([
        Buffer.from(keyword, 'latin1'),
        Buffer.from([0, compressed ? 1 : 0, 0, 0, 0]),
        textBuf,
    ]);
}

function makeTextChunkObj(keyword, obj) {
    return {
        type: 'tEXt',
        data: Buffer.concat([
            Buffer.from(keyword, 'latin1'),
            Buffer.from([0]),
            Buffer.from(Buffer.from(JSON.stringify(obj), 'utf8').toString('base64'), 'latin1'),
        ]),
    };
}

function noisyPixel(x, y, w, h) {
    // Rich gradient + deterministic pseudo-noise so it is definitely not blank
    const n = ((x * 37 + y * 91 + ((x * y) % 53)) * 17) & 0xff;
    return [
        Math.round((x / w) * 200 + (n % 55)),
        Math.round((y / h) * 180 + ((n >> 2) % 60)),
        Math.round((((x + y) / (w + h)) * 160) + ((n >> 3) % 80)),
        255,
    ];
}

function makeTempDir() {
    const base = process.env.ST_TEST_DATA || process.env.ST_RUNS || os.tmpdir();
    return fs.mkdtempSync(path.join(base, 'cif-unit-'));
}

function b64Json(obj) {
    return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
}

describe('png.cjs', () => {
    test('parses RGBA, RGB, grayscale, indexed PLTE+tRNS, and filtered scanlines', () => {
        // RGBA via makeTestPng
        const rgbaBuf = png.makeTestPng(64, 64, noisyPixel);
        const pRgba = png.parseChunks(rgbaBuf);
        assert.equal(pRgba.ok, true);
        const dRgba = png.decodePixels(pRgba);
        assert.equal(dRgba.ok, true);
        assert.equal(dRgba.width, 64);
        assert.equal(dRgba.height, 64);
        assert.equal(dRgba.rgba.length, 64 * 64 * 4);

        // RGB (colorType 2) with Sub filter (1)
        const rgbRaw = Buffer.alloc((2 * 3 + 1) * 2);
        rgbRaw[0] = 1; // Sub
        rgbRaw[1] = 10; rgbRaw[2] = 20; rgbRaw[3] = 30;
        rgbRaw[4] = 5; rgbRaw[5] = 10; rgbRaw[6] = 15; // -> (15,30,45)
        rgbRaw[7] = 2; // Up
        rgbRaw[8] = 1; rgbRaw[9] = 2; rgbRaw[10] = 3; // -> (11,22,33)
        rgbRaw[11] = 4; rgbRaw[12] = 5; rgbRaw[13] = 6; // -> (19,35,51)
        const rgbPng = makeCustomPng({ width: 2, height: 2, colorType: 2, rawScanlines: rgbRaw });
        const dRgb = png.decodePixels(rgbPng);
        assert.equal(dRgb.ok, true);
        assert.deepEqual(Array.from(dRgb.rgba.subarray(0, 8)), [10, 20, 30, 255, 15, 30, 45, 255]);
        assert.deepEqual(Array.from(dRgb.rgba.subarray(8, 16)), [11, 22, 33, 255, 19, 35, 51, 255]);

        // Grayscale (colorType 0) 4-bit
        const grayRaw = Buffer.from([0, 0x0f, 0, 0x5a]); // row0: 0,15; row1: 5,10
        const grayPng = makeCustomPng({ width: 2, height: 2, bitDepth: 4, colorType: 0, rawScanlines: grayRaw });
        const dGray = png.decodePixels(grayPng);
        assert.equal(dGray.ok, true);
        assert.equal(dGray.rgba[0], 0);
        assert.equal(dGray.rgba[4], 255);
        assert.equal(dGray.rgba[8], 85);
        assert.equal(dGray.rgba[12], 170);

        // Indexed PLTE + tRNS (colorType 3)
        const plte = Buffer.from([255, 0, 0, 0, 255, 0]);
        const trns = Buffer.from([128, 255]);
        const idxRaw = Buffer.from([0, 0, 1]); // 2x1 pixels: idx 0, idx 1
        const idxPng = makeCustomPng({ width: 2, height: 1, bitDepth: 8, colorType: 3, plte, trns, rawScanlines: idxRaw });
        const dIdx = png.decodePixels(idxPng);
        assert.equal(dIdx.ok, true);
        assert.deepEqual(Array.from(dIdx.rgba), [255, 0, 0, 128, 0, 255, 0, 255]);
    });

    test('extractCardJson prefers ccv3 over chara, falls back to chara, and supports iTXt', () => {
        const v2Card = { spec: 'chara_card_v2', data: { name: 'OldV2', description: 'from chara', tags: ['v2tag'] } };
        const v3Card = { spec: 'chara_card_v3', data: { name: 'NewV3', nickname: 'V3', description: 'from ccv3', source: ['https://chub.ai/characters/a/b'], tags: ['  elf ', ''] } };

        const bothBuf = png.makeTestPng(64, 64, noisyPixel, {
            chara: b64Json(v2Card),
            ccv3: b64Json(v3Card),
        });
        const cardBoth = png.extractCardJson(bothBuf);
        assert.equal(cardBoth.ok, true);
        assert.equal(cardBoth.spec, 'chara_card_v3');
        assert.equal(cardBoth.name, 'NewV3');
        assert.equal(cardBoth.nickname, 'V3');
        assert.deepEqual(cardBoth.tags, ['elf']);
        assert.deepEqual(cardBoth.source, ['https://chub.ai/characters/a/b']);

        // V1 fallback via chara
        const v1Buf = png.makeTestPng(64, 64, noisyPixel, {
            chara: b64Json({ name: 'ClassicV1', description: 'old format', personality: 'kind' }),
        });
        const cardV1 = png.extractCardJson(v1Buf);
        assert.equal(cardV1.ok, true);
        assert.equal(cardV1.spec, 'chara_card_v1');
        assert.equal(cardV1.name, 'ClassicV1');

        // Uncompressed & compressed iTXt
        const raw2x2 = Buffer.alloc((2 * 4 + 1) * 2, 100);
        raw2x2[0] = 0;
        raw2x2[9] = 0;
        const itxtUncomp = makeCustomPng({
            width: 2, height: 2, rawScanlines: raw2x2,
            extraChunks: [{ type: 'iTXt', data: makeITXtData('chara', b64Json({ name: 'ITXtPlain' }), false) }],
        });
        assert.equal(png.extractCardJson(itxtUncomp).name, 'ITXtPlain');

        const itxtComp = makeCustomPng({
            width: 2, height: 2, rawScanlines: raw2x2,
            extraChunks: [{ type: 'iTXt', data: makeITXtData('ccv3', b64Json({ spec: 'chara_card_v3', data: { name: 'ITXtZip' } }), true) }],
        });
        assert.equal(png.extractCardJson(itxtComp).name, 'ITXtZip');
    });

    test('idatHash ignores tEXt metadata changes and detects pixel changes', () => {
        const a = png.makeTestPng(64, 64, noisyPixel, { chara: b64Json({ name: 'Card A' }) });
        const b = png.makeTestPng(64, 64, noisyPixel, { chara: b64Json({ name: 'Card B', description: 'totally different metadata' }) });
        const c = png.makeTestPng(64, 64, (x, y, w, h) => [x & 255, y & 255, 255 - (x & 255), 255], { chara: b64Json({ name: 'Card A' }) });
        assert.equal(png.idatHash(a), png.idatHash(b));
        assert.notEqual(png.idatHash(a), png.idatHash(c));
    });

    test('visual stats detect blank transparent, solid color, tiny, and corrupt buffers', () => {
        const trans = png.fingerprintBuffer(png.makeTestPng(64, 64, () => [0, 0, 0, 0]));
        assert.equal(trans.ok, true);
        assert.equal(trans.transparentRatio, 1);

        const solid = png.fingerprintBuffer(png.makeTestPng(64, 64, () => [20, 40, 60, 255]));
        assert.equal(solid.ok, true);
        assert.equal(solid.dominantRatio, 1);
        assert.equal(solid.stdDev, 0);

        const corrupt = png.fingerprintBuffer(Buffer.from('not a png at all'));
        assert.equal(corrupt.ok, false);

        const truncated = png.fingerprintBuffer(png.makeTestPng(64, 64, noisyPixel).subarray(0, 45));
        assert.equal(truncated.ok, false);
    });

    test('matches real SillyTavern ai4.png exactly and perceptually without false positives', { skip: !fs.existsSync(REAL_AI4_PATH) }, () => {
        const placeholders = scanner.loadPlaceholders(REAL_ST_ROOT);
        assert.ok(placeholders.length >= 1, 'Expected at least ai4.png placeholder');
        const ai4Buf = fs.readFileSync(REAL_AI4_PATH);

        // Exact match on ai4.png with injected metadata chunk
        const parsed = png.parseChunks(ai4Buf);
        const iendIdx = ai4Buf.length - 12; // IEND chunk is 12 bytes
        const extra = makeTextChunkObj('chara', { spec: 'chara_card_v2', data: { name: 'WrappedAI4' } });
        const wrappedAi4 = Buffer.concat([ai4Buf.subarray(0, iendIdx), makeChunk(extra.type, extra.data), ai4Buf.subarray(iendIdx)]);
        const exactRes = scanner.classifyImageStatus(wrappedAi4, placeholders);
        assert.equal(exactRes.broken, true);
        assert.equal(exactRes.reason, 'placeholder');
        assert.equal(exactRes.idatHash, placeholders.find(p => p.label === 'ai4.png').idatHash);

        // Simulated re-encoded copy (slightly altered pixel brightness so idatHash differs)
        const decoded = png.decodePixels(parsed);
        assert.equal(decoded.ok, true);
        const reencoded = png.makeTestPng(decoded.width, decoded.height, (x, y) => {
            const p = (y * decoded.width + x) * 4;
            return [
                Math.min(255, decoded.rgba[p] + 2),
                Math.min(255, decoded.rgba[p + 1] + 2),
                Math.min(255, decoded.rgba[p + 2] + 2),
                decoded.rgba[p + 3],
            ];
        });
        assert.notEqual(png.idatHash(reencoded), png.idatHash(ai4Buf));
        const percRes = scanner.classifyImageStatus(reencoded, placeholders);
        assert.equal(percRes.broken, true);
        assert.equal(percRes.reason, 'placeholder');

        // Distinct noisy image must NOT match ai4.png
        const distinct = png.makeTestPng(256, 384, noisyPixel);
        const okRes = scanner.classifyImageStatus(distinct, placeholders);
        assert.equal(okRes.broken, false);
        assert.equal(okRes.reason, 'ok');
    });
});

describe('scanner.cjs', () => {
    test('classifies directory, extracts image URLs, caches, invalidates, and ignores', async () => {
        const tmp = makeTempDir();
        try {
            const phImg = png.makeTestPng(96, 128, (x, y) => [((x >> 3) + (y >> 3)) % 2 === 0 ? 40 : 200, 120, 180, 255]);
            const phPath = path.join(tmp, 'ph.png');
            fs.writeFileSync(phPath, phImg);
            const placeholders = scanner.loadPlaceholders(null, [phPath]);

            const charsDir = path.join(tmp, 'characters');
            fs.mkdirSync(charsDir);

            // 1. Valid V2
            fs.writeFileSync(path.join(charsDir, '01_ok.png'), png.makeTestPng(128, 192, noisyPixel, {
                chara: b64Json({ spec: 'chara_card_v2', data: { name: 'Aria', description: 'Silver hair mage.' } }),
            }));

            // 2. Valid V3 with markdown + HTML + CSS + bare URLs + ignored macro/relative
            fs.writeFileSync(path.join(charsDir, '02_links.png'), png.makeTestPng(128, 192, noisyPixel, {
                ccv3: b64Json({
                    spec: 'chara_card_v3',
                    data: {
                        name: 'Luna',
                        description: 'Check ![castle hall](https://example.com/castle.png) and local ![x](/img/local.png)',
                        first_mes: 'Hello <img src="https://cdn.example.org/smile.webp" alt="smiling girl"> and {{user}} ![bad](https://example.com/{{img}}.png).',
                        creator_notes: 'See https://art.example.net/banner.jpg?v=2 for details.',
                        alternate_greetings: ['bg: url("https://bg.example.com/tavern.png")'],
                    },
                }),
            }));

            // 3. Placeholder match
            fs.writeFileSync(path.join(charsDir, '03_placeholder.png'), phImg);

            // 4. Solid black
            fs.writeFileSync(path.join(charsDir, '04_black.png'), png.makeTestPng(96, 96, () => [0, 0, 0, 255]));

            // 5. Transparent
            fs.writeFileSync(path.join(charsDir, '05_trans.png'), png.makeTestPng(96, 96, () => [255, 255, 255, 0]));

            // 6. Tiny 16x16
            fs.writeFileSync(path.join(charsDir, '06_tiny.png'), png.makeTestPng(16, 16, noisyPixel));

            // 7. Empty 0-byte
            fs.writeFileSync(path.join(charsDir, '07_empty.png'), Buffer.alloc(0));

            // 8. Corrupt PNG
            fs.writeFileSync(path.join(charsDir, '08_corrupt.png'), Buffer.from('broken-bytes'));

            const r1 = scanner.scanDirectory(charsDir, { placeholders });
            assert.equal(r1.total, 8);
            assert.equal(r1.ok, 2);
            assert.equal(r1.broken, 6);
            assert.equal(r1.cacheMisses, 8);
            assert.equal(r1.cacheHits, 0);

            const byFile = Object.fromEntries(r1.items.map(i => [i.file, i]));
            assert.equal(byFile['01_ok.png'].status.reason, 'ok');
            assert.equal(byFile['02_links.png'].status.reason, 'ok');
            assert.equal(byFile['03_placeholder.png'].status.reason, 'placeholder');
            assert.equal(byFile['04_black.png'].status.reason, 'blank');
            assert.equal(byFile['05_trans.png'].status.reason, 'blank');
            assert.equal(byFile['06_tiny.png'].status.reason, 'tiny');
            assert.equal(byFile['07_empty.png'].status.reason, 'empty');
            assert.equal(byFile['08_corrupt.png'].status.reason, 'corrupt');

            const urls = byFile['02_links.png'].imageUrls;
            assert.equal(urls.length, 4);
            assert.deepEqual(urls.map(u => u.url), [
                'https://example.com/castle.png',
                'https://cdn.example.org/smile.webp',
                'https://art.example.net/banner.jpg?v=2',
                'https://bg.example.com/tavern.png',
            ]);
            assert.equal(urls[0].alt, 'castle hall');
            assert.equal(urls[1].alt, 'smiling girl');
            assert.equal(urls[3].field, 'alternate_greetings');
            assert.equal(urls[3].greetingIndex, 0);

            // Second scan: 100% cache hit
            const r2 = scanner.scanDirectory(charsDir, { placeholders, cache: r1.nextCache });
            assert.equal(r2.cacheHits, 8);
            assert.equal(r2.cacheMisses, 0);

            // Modify one file size -> exactly 1 cache miss
            fs.writeFileSync(path.join(charsDir, '08_corrupt.png'), Buffer.from('broken-bytes-longer'));
            const r3 = scanner.scanDirectory(charsDir, { placeholders, cache: r2.nextCache });
            assert.equal(r3.cacheHits, 7);
            assert.equal(r3.cacheMisses, 1);

            // ignoreSet separates ignored broken items
            const r4 = scanner.scanDirectory(charsDir, { placeholders, cache: r3.nextCache, ignoreSet: new Set(['04_black.png']) });
            assert.equal(r4.ignored, 1);
            assert.equal(r4.broken, 5);

            // Async scan matches sync counts and invokes onProgress
            const progress = [];
            const rAsync = await scanner.scanDirectoryAsync(charsDir, { placeholders }, p => progress.push(p));
            assert.equal(rAsync.total, 8);
            assert.equal(rAsync.broken, 6);
            assert.ok(progress.length >= 1);
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });

    test('classifyImageStatus detects JPEG, WebP, and GIF saved as .png', () => {
        const fakeJpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
        assert.match(scanner.classifyImageStatus(fakeJpg).detail, /JPEG/i);

        const fakeWebp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32)]);
        assert.match(scanner.classifyImageStatus(fakeWebp).detail, /WebP/i);

        const fakeGif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40)]);
        assert.match(scanner.classifyImageStatus(fakeGif).detail, /GIF/i);
    });

    test('main.cjs parseAvatarFromUrl and isSafeAvatarFile guard paths safely', () => {
        assert.equal(mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/thumbnail?type=avatar&file=Lyra%20Test.png'), 'Lyra Test.png');
        assert.equal(mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/characters/Kael%20V2.png'), 'Kael V2.png');
        assert.equal(mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/thumbnail?type=persona&file=me.png'), null);
        assert.equal(mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/thumbnail?type=avatar&file=..%2Fsecret.png'), null);
        assert.equal(mainAddon.isSafeAvatarFile('../evil.png'), false);
        assert.equal(mainAddon.isSafeAvatarFile('a/b.png'), false);
        assert.equal(mainAddon.isSafeAvatarFile('ok.jpg'), false);
        assert.equal(mainAddon.isSafeAvatarFile('ok.png'), true);
    });
});

describe('query.cjs', () => {
    test('extractOriginalSources finds Chub, Character Tavern, Janitor, Risu, and Pygmalion', () => {
        const sources = query.extractOriginalSources({
            extensions: { chub: { full_path: 'maker/silver-witch' } },
            source: ['https://character-tavern.com/character/maker/my-hero'],
            creator_notes: 'Mirror: https://janitorai.com/characters/abc-123 and https://realm.risuai.net/character/xyz-999 and https://pygmalion.chat/character/pyg-1',
            description: 'Also on https://chub.ai/characters/maker/silver-witch',
        });
        const sites = sources.map(s => `${s.site}:${s.id}`);
        assert.deepEqual(sites, [
            'chub:maker/silver-witch',
            'character-tavern:maker/my-hero',
            'janitor:abc-123',
            'risu:xyz-999',
            'pygmalion:pyg-1',
        ]);
    });

    test('anime OC with empty tags extracts visual traits, guards user/negation, and builds 2-tag Danbooru fallback', () => {
        const card = {
            name: '[OC] Lyra (v2) by @maker',
            tags: ['anypov', 'slowburn', 'NSFW'],
            description: [
                'Gender: Female',
                'Appearance: She has long silver hair and glowing red eyes. She wears a witch hat and cloak. She has no glasses and is not a demon.',
                '{{user}} is a tall boy with short black hair and green eyes.',
            ].join('\n'),
            personality: 'Mischievous and wise.',
            scenario: 'A quiet tower at night.',
            first_mes: 'She smiles at you.',
        };
        const plan = query.buildQueryPlan(card, { style: 'anime' });
        assert.equal(plan.cardType, 'character');
        assert.equal(plan.cleanedName.cleaned, 'Lyra');
        assert.equal(plan.cleanedName.looksGeneric, false);

        const activeTags = plan.chips.filter(c => c.active).map(c => c.booruTag);
        assert.ok(activeTags.includes('1girl'), `expected 1girl in ${activeTags}`);
        assert.ok(activeTags.includes('silver_hair'), `expected silver_hair in ${activeTags}`);
        assert.ok(activeTags.includes('red_eyes'), `expected red_eyes in ${activeTags}`);
        assert.ok(activeTags.includes('witch'), `expected witch in ${activeTags}`);

        // Negation & {{user}} guards
        const allTags = plan.chips.map(c => c.booruTag);
        assert.ok(!allTags.includes('glasses'), 'negated glasses must be excluded');
        assert.ok(!allTags.includes('horns'), 'negated demon must be excluded');
        assert.ok(!allTags.includes('black_hair'), '{{user}} black hair must be excluded');
        assert.ok(!allTags.includes('green_eyes'), '{{user}} green eyes must be excluded');
        assert.ok(!allTags.includes('anypov'), 'meta-tag anypov must be excluded');
        assert.ok(!allTags.includes('slowburn'), 'meta-tag slowburn must be excluded');

        // Always has a 2-tag booru query for Danbooru anonymous search
        assert.ok(plan.booruQueries.some(q => q.length === 2), 'expected at least one 2-tag booru query');
        assert.ok(plan.webQueries.length >= 1);
    });

    test('scenario/world RPG card classifies as scenario and emits scenery + no_humans', () => {
        const card = {
            name: 'Dark Fantasy Kingdom RPG',
            tags: ['rpg', 'worldbuilding', 'sandbox'],
            description: 'Welcome to the world of Valoria, a ruined medieval kingdom. In this open world you explore an ancient castle, a dark forest, and forgotten dungeons under the moonlight.',
            personality: '',
            scenario: 'Medieval dark fantasy realm at night.',
            first_mes: 'Rain falls across the crumbling castle courtyard.',
        };
        const plan = query.buildQueryPlan(card, { style: 'anime' });
        assert.equal(plan.cardType, 'scenario');
        const activeTags = plan.chips.filter(c => c.active).map(c => c.booruTag);
        assert.ok(activeTags.includes('scenery'));
        assert.ok(activeTags.includes('no_humans'));
        assert.ok(!activeTags.includes('1girl') && !activeTags.includes('1boy'));
        assert.ok(activeTags.some(t => ['castle', 'forest', 'dungeon', 'ruins'].includes(t)));
        assert.ok(plan.booruQueries.some(q => q.length === 2));
        assert.ok(plan.webQueries[0].includes('anime scenery'));
    });

    test('rebuildQueriesFromChips and buildLinkQuery work cleanly', () => {
        const rebuilt = query.rebuildQueriesFromChips([
            { label: '1girl', booruTag: '1girl', webTerm: 'girl', kind: 'subject', active: true },
            { label: 'blue hair', booruTag: 'blue_hair', webTerm: 'blue hair', kind: 'hair_color', active: true },
            { label: 'kimono', booruTag: 'kimono', webTerm: 'kimono', kind: 'outfit', active: false },
        ], { cardType: 'character', style: 'anime', customQuery: 'kitsune shrine' });

        assert.deepEqual(rebuilt.booruQueries[0], ['kitsune', 'shrine']);
        assert.ok(rebuilt.booruQueries.some(q => q.join(' ') === '1girl blue_hair'));
        assert.ok(!rebuilt.booruQueries.some(q => q.includes('kimono')));
        assert.equal(rebuilt.webQueries[0], 'kitsune shrine');

        const linkQ = query.buildLinkQuery(
            { alt: 'Moonlit Castle Gate', snippet: 'Before you stands the ancient stone castle under the moonlight.' },
            { name: 'Valoria', scenario: 'Fantasy world' },
            { style: 'anime' },
        );
        assert.ok(linkQ.webQueries[0].toLowerCase().includes('moonlit castle gate'));
        assert.ok(linkQ.booruQueries.length >= 1);
    });
});
