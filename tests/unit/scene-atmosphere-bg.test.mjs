import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const backgrounds = require('../../addons/scene-atmosphere/backgrounds.cjs');
const sources = require('../../addons/scene-atmosphere/sources.cjs');

function makeTempDir() {
    const base = process.env.ST_TEST_DATA
        || (fs.existsSync('F:\\Claude\\sillytavern-desktop\\runs') ? 'F:\\Claude\\sillytavern-desktop\\runs' : os.tmpdir());
    return fs.mkdtempSync(path.join(base, 'sa-bg-unit-'));
}

function jsonRes(body, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: new Map([['content-type', 'application/json']]),
        body: { async cancel() {} },
        async text() { return JSON.stringify(body); },
    };
}

function redirectRes(status, location) {
    return {
        ok: false,
        status,
        headers: new Map([['location', location]]),
        body: { async cancel() {} },
        async text() { return ''; },
    };
}

function noDelayLimiter() {
    return { waitForUrl: async () => {} };
}

describe('backgrounds.cjs', () => {
    test('lists nested local backgrounds, ignores non-images, and matches by scene', () => {
        const tmp = makeTempDir();
        try {
            fs.mkdirSync(path.join(tmp, 'medieval'), { recursive: true });
            fs.mkdirSync(path.join(tmp, 'cyberpunk'), { recursive: true });
            fs.writeFileSync(path.join(tmp, 'medieval', 'hearth_tavern.jpg'), Buffer.alloc(16));
            fs.writeFileSync(path.join(tmp, 'cyberpunk', 'neon_alley.png'), Buffer.alloc(16));
            fs.writeFileSync(path.join(tmp, 'notes.txt'), 'not an image');

            const list = backgrounds.listLocalBackgrounds(tmp);
            assert.equal(list.length, 2);

            const med = backgrounds.matchLocalBackgrounds(list, {
                era: 'medieval',
                location: 'tavern',
                moods: ['night'],
                matchedKeywords: ['hearth'],
            });
            assert.equal(med.matched.length, 1);
            assert.equal(med.matched[0].file, 'hearth_tavern.jpg');
            assert.equal(med.others[0].file, 'neon_alley.png');

            const cyb = backgrounds.matchLocalBackgrounds(list, 'cyberpunk neon');
            assert.equal(cyb.matched[0].file, 'neon_alley.png');
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });

    test('safeBackgroundFilename strips traversal, invalid chars, and reserved names', () => {
        assert.equal(backgrounds.safeBackgroundFilename('../../evil:name?.png', '.png'), 'evil-name-png.png');
        assert.equal(backgrounds.safeBackgroundFilename('CON', '.jpg'), 'scene-background.jpg');
        assert.equal(backgrounds.safeBackgroundFilename('Medieval Tavern!', '.jpeg'), 'medieval-tavern.jpg');
        assert.equal(backgrounds.safeBackgroundFilename('', '.exe'), 'scene-background.jpg');
    });
});

describe('sources.cjs — security & rate limiting', () => {
    test('safeFetch blocks redirects to private/loopback hosts before sending hop 2', async () => {
        const calls = [];
        const fetchImpl = async url => {
            calls.push(url);
            if (url === 'https://public.example/img') {
                return redirectRes(302, 'http://127.0.0.1:8000/secret.png');
            }
            return jsonRes({ leaked: true });
        };

        const out = await sources.safeFetch('https://public.example/img', { fetchImpl });
        assert.equal(out.ok, false);
        assert.equal(out.reason, 'blocked');
        assert.equal(calls.length, 1, 'must NOT fetch blocked redirect target');
    });

    test('safeFetch follows safe public redirect and stops redirect loops', async () => {
        const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
        const fetchImpl = async url => {
            if (url === 'https://a.example/start') return redirectRes(302, 'https://cdn.example/final.png');
            if (url === 'https://cdn.example/final.png') {
                return {
                    ok: true,
                    status: 200,
                    headers: new Map([['content-type', 'image/png']]),
                    async arrayBuffer() { return pngHeader; },
                };
            }
            if (url.includes('loop')) return redirectRes(302, `https://loop.example/loop?r=${Math.random()}`);
            return jsonRes({});
        };

        const img = await sources.fetchImageBuffer('https://a.example/start', { fetchImpl });
        assert.equal(img.ok, true);
        assert.equal(img.contentType, 'image/png');

        const loop = await sources.safeFetch('https://loop.example/loop', { fetchImpl, maxRedirects: 3 });
        assert.equal(loop.ok, false);
        assert.equal(loop.reason, 'redirect-loop');
    });

    test('fetchJson reports honest error reasons (429, 503, timeout)', async () => {
        const fetchImpl = async url => {
            if (url.includes('429')) return jsonRes({}, 429);
            if (url.includes('503')) return jsonRes({}, 503);
            const e = new Error('aborted');
            e.name = 'AbortError';
            throw e;
        };

        assert.equal((await sources.fetchJson('https://api.example/429', { fetchImpl })).reason, 'rate-limited');
        assert.equal((await sources.fetchJson('https://api.example/503', { fetchImpl })).reason, 'server-error');
        assert.equal((await sources.fetchJson('https://api.example/slow', { fetchImpl })).reason, 'timeout');
    });

    test('createHostRateLimiter spaces same-host requests while allowing different hosts concurrently', async () => {
        const limiter = sources.createHostRateLimiter();
        const t0 = Date.now();
        await limiter.waitForUrl('https://host-a.example/1', 60);
        // Different host returns immediately
        const tOther0 = Date.now();
        await limiter.waitForUrl('https://host-b.example/1', 60);
        assert.ok(Date.now() - tOther0 < 40);
        // Same host waits
        await limiter.waitForUrl('https://host-a.example/2', 60);
        assert.ok(Date.now() - t0 >= 45);
    });
});

describe('sources.cjs — 16:9 scenery providers', () => {
    test('wallhaven requests 16:9+ ratios and retries shorter query on empty', async () => {
        const calls = [];
        const fetchImpl = async url => {
            calls.push(url);
            const q = new URL(url).searchParams.get('q');
            if (q.split(' ').length > 2) return jsonRes({ data: [] });
            return jsonRes({
                data: [{
                    id: 'wh1',
                    path: 'https://w.wallhaven.cc/full/wh1.jpg',
                    thumbs: { large: 'https://th.wallhaven.cc/lg/wh1.jpg' },
                    dimension_x: 1920,
                    dimension_y: 1080,
                    favorites: 10,
                    url: 'https://wallhaven.cc/w/wh1',
                }],
            });
        };

        const qBundle = { wallhavenQuery: 'medieval castle forest night' };
        const res = await sources.PROVIDERS.wallhaven.search(qBundle, { fetchImpl, rateLimiter: noDelayLimiter(), style: 'anime' });
        assert.equal(res.ok, true);
        assert.equal(calls.length, 2);
        const u1 = new URL(calls[0]);
        assert.equal(u1.searchParams.get('ratios'), '16x9,16x10,21x9');
        assert.equal(u1.searchParams.get('atleast'), '1280x720');
        assert.equal(res.results.length, 1);
    });

    test('safebooru, konachan, and wikimedia filter out portraits, videos, and SVGs', async () => {
        const fetchImpl = async url => {
            if (url.includes('safebooru.org')) {
                return jsonRes([
                    { id: 1, width: 600, height: 900, file_url: 'https://safebooru.org/portrait.png', preview_url: 'https://safebooru.org/p.jpg' },
                    { id: 2, width: 1920, height: 1080, file_url: 'https://safebooru.org/vid.webm', preview_url: 'https://safebooru.org/v.jpg' },
                    { id: 3, width: 1920, height: 1080, file_url: 'https://safebooru.org/wide.png', sample_url: 'https://safebooru.org/wide-s.jpg', preview_url: 'https://safebooru.org/wide-t.jpg', score: 5 },
                ]);
            }
            if (url.includes('konachan.net')) {
                return jsonRes([
                    { id: 10, width: 800, height: 1200, file_url: 'https://konachan.net/tall.jpg' },
                    { id: 11, width: 2560, height: 1440, file_url: 'https://konachan.net/bg.jpg', preview_url: 'https://konachan.net/bg-t.jpg', score: 7 },
                ]);
            }
            return jsonRes({
                query: {
                    pages: {
                        1: { pageid: 1, title: 'File:Map.svg', imageinfo: [{ mime: 'image/svg+xml', width: 1600, height: 900, url: 'https://upload.wikimedia.org/m.svg' }] },
                        2: { pageid: 2, title: 'File:Tower.jpg', imageinfo: [{ mime: 'image/jpeg', width: 800, height: 1200, url: 'https://upload.wikimedia.org/t.jpg' }] },
                        3: { pageid: 3, title: 'File:Castle.jpg', imageinfo: [{ mime: 'image/jpeg', width: 1920, height: 1080, url: 'https://upload.wikimedia.org/c.jpg', thumburl: 'https://thumb.wikimedia.org/c.jpg' }] },
                    },
                },
            });
        };

        const qBundle = { booruQueries: [['scenery', 'no_humans', 'castle']], generalQuery: 'castle' };
        const sb = await sources.PROVIDERS.safebooru.search(qBundle, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(sb.results.length, 1);
        assert.equal(sb.results[0].fullUrl, 'https://safebooru.org/wide.png');

        const kc = await sources.PROVIDERS.konachan.search(qBundle, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(kc.results.length, 1);
        assert.equal(kc.results[0].fullUrl, 'https://konachan.net/bg.jpg');

        const wm = await sources.PROVIDERS.wikimedia.search(qBundle, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(wm.results.length, 1);
        assert.equal(wm.results[0].title, 'Castle.jpg');
    });

    test('searchBackgrounds interleaves providers, deduplicates URLs, and tolerates 503', async () => {
        const fetchImpl = async url => {
            if (url.includes('wallhaven.cc')) return jsonRes({}, 503);
            if (url.includes('safebooru.org')) {
                return jsonRes([
                    { id: 1, width: 1920, height: 1080, file_url: 'https://cdn/dup.jpg', preview_url: 'https://cdn/dup-t.jpg', score: 9 },
                    { id: 2, width: 1920, height: 1080, file_url: 'https://cdn/sb2.jpg', preview_url: 'https://cdn/sb2-t.jpg', score: 5 },
                ]);
            }
            return jsonRes([
                { id: 9, width: 1920, height: 1080, file_url: 'https://cdn/dup.jpg', preview_url: 'https://cdn/dup-t.jpg', score: 8 },
                { id: 10, width: 1920, height: 1080, file_url: 'https://cdn/kc2.jpg', preview_url: 'https://cdn/kc2-t.jpg', score: 6 },
            ]);
        };

        const out = await sources.searchBackgrounds(
            { sceneryChips: [{ booruTag: 'scenery', active: true }, { booruTag: 'castle', webTerm: 'castle', active: true }] },
            { sources: ['wallhaven', 'safebooru', 'konachan'], fetchImpl, rateLimiter: noDelayLimiter() },
        );
        assert.equal(out.bySource.wallhaven.ok, false);
        assert.equal(out.bySource.wallhaven.reason, 'server-error');
        assert.deepEqual(out.results.map(r => r.imageUrl), [
            'https://cdn/dup.jpg',
            'https://cdn/kc2.jpg',
            'https://cdn/sb2.jpg',
        ]);
    });
});
