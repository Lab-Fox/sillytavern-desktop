import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sources = require('../../addons/card-image-fixer/sources.cjs');

function jsonRes(body, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: new Map([['content-type', 'application/json']]),
        async text() {
            return JSON.stringify(body);
        },
    };
}

function makeMockFetch(handler) {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url: String(url), init });
        return handler(String(url), init);
    };
    fetchImpl.calls = calls;
    return fetchImpl;
}

function noDelayLimiter() {
    return { wait: async () => {} };
}

describe('sources.cjs — helpers & security', () => {
    test('mapTagsForProvider applies Danbooru, Moebooru, and Safebooru aliases', () => {
        assert.deepEqual(
            sources.mapTagsForProvider(['1girl', 'silver_hair', 'cat_girl', 'dark_fantasy'], 'danbooru'),
            ['1girl', 'grey_hair', 'cat_ears', 'fantasy'],
        );
        assert.deepEqual(
            sources.mapTagsForProvider(['1girl', 'no_humans', 'silver_hair', 'scenery', 'dark_fantasy'], 'konachan'),
            ['gray_hair', 'landscape'],
        );
        assert.deepEqual(
            sources.mapTagsForProvider(['1boy', 'silver_hair', 'scenery'], 'yandere'),
            ['gray_hair', 'landscape'],
        );
        assert.deepEqual(
            sources.mapTagsForProvider(['dark_fantasy', 'science_fiction', 'castle'], 'safebooru'),
            ['fantasy', 'sci-fi', 'castle'],
        );
    });

    test('isBlockedHost rejects localhost, RFC1918, link-local, CGNAT, and IPv6 local/mapped', () => {
        const blocked = [
            'localhost', 'sub.localhost', 'printer.local', 'api.internal',
            '0.0.0.0', '127.0.0.1', '127.5.6.7', '10.0.0.1', '192.168.1.50',
            '172.16.0.1', '172.31.255.255', '169.254.169.254', '100.64.0.1',
            '[::1]', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1',
            '::ffff:127.0.0.1', '::ffff:7f00:1',
        ];
        for (const h of blocked) {
            assert.equal(sources.isBlockedHost(h), true, `expected blocked: ${h}`);
        }

        const allowed = ['safebooru.org', 'cdn.donmai.us', 'avatars.charhub.io', 'w.wallhaven.cc', '8.8.8.8'];
        for (const h of allowed) {
            assert.equal(sources.isBlockedHost(h), false, `expected allowed: ${h}`);
        }
    });

    test('fetchImageBuffer validates MIME/magic, enforces maxBytes, and blocks SSRF', async () => {
        const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('ok.png')) {
                return {
                    ok: true,
                    status: 200,
                    headers: new Map([['content-type', 'image/png']]),
                    async arrayBuffer() { return pngHeader; },
                };
            }
            if (url.includes('magic.bin')) {
                return {
                    ok: true,
                    status: 200,
                    headers: new Map([['content-type', 'application/octet-stream']]),
                    async arrayBuffer() { return pngHeader; },
                };
            }
            if (url.includes('html.png')) {
                return {
                    ok: true,
                    status: 200,
                    headers: new Map([['content-type', 'text/html']]),
                    async arrayBuffer() { return Buffer.from('<html>nope</html>'); },
                };
            }
            if (url.includes('big.png')) {
                return {
                    ok: true,
                    status: 200,
                    headers: new Map([['content-type', 'image/png']]),
                    async arrayBuffer() { return Buffer.alloc(1024); },
                };
            }
            return jsonRes({}, 404);
        });

        const ok = await sources.fetchImageBuffer('https://safebooru.org/ok.png', { fetchImpl });
        assert.equal(ok.ok, true);
        assert.equal(ok.contentType, 'image/png');
        assert.equal(ok.bytes, pngHeader.length);

        const magic = await sources.fetchImageBuffer('https://safebooru.org/magic.bin', { fetchImpl });
        assert.equal(magic.ok, true);
        assert.equal(magic.contentType, 'image/png');

        const html = await sources.fetchImageBuffer('https://safebooru.org/html.png', { fetchImpl });
        assert.equal(html.ok, false);

        const big = await sources.fetchImageBuffer('https://safebooru.org/big.png', { fetchImpl, maxBytes: 128 });
        assert.equal(big.ok, false);

        const ssrf = await sources.fetchImageBuffer('http://127.0.0.1:8000/secret.png', { fetchImpl });
        assert.equal(ssrf.ok, false);
        assert.equal(fetchImpl.calls.some(c => c.url.includes('127.0.0.1')), false);
    });
});

describe('sources.cjs — providers', () => {
    test('chub does direct exact lookup first and filters NSFW on search fallback', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('api.chub.ai/api/characters/')) {
                return jsonRes({
                    node: {
                        id: 42,
                        name: 'Lyra',
                        fullPath: 'maker/lyra',
                        avatar_url: 'https://avatars.charhub.io/lyra/avatar.webp',
                        max_res_url: 'https://avatars.charhub.io/lyra/full.png',
                        topics: ['Fantasy'],
                        starCount: 15,
                    },
                });
            }
            return jsonRes({
                data: {
                    nodes: [
                        { id: 42, name: 'Lyra', fullPath: 'maker/lyra', avatar_url: 'https://avatars.charhub.io/lyra/avatar.webp', topics: [] },
                        { id: 99, name: 'Lyra NSFW', fullPath: 'other/lyra-nsfw', avatar_url: 'https://avatars.charhub.io/nsfw/avatar.webp', topics: ['NSFW'] },
                        { id: 100, name: 'Lyra Alt', fullPath: 'other/lyra-alt', avatar_url: 'https://avatars.charhub.io/alt/avatar.webp', topics: ['Witch'] },
                    ],
                },
            });
        });

        const plan = {
            sources: [{ site: 'chub', id: 'maker/lyra' }],
            cleanedName: { cleaned: 'Lyra', looksGeneric: false },
            rating: 'safe',
        };
        const res = await sources.PROVIDERS.chub.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'safe' });
        assert.equal(res.ok, true);
        assert.equal(res.results.length, 2);
        assert.equal(res.results[0].exactMatch, true);
        assert.equal(res.results[0].fullUrl, 'https://avatars.charhub.io/lyra/full.png');
        assert.equal(res.results[1].title, 'Lyra Alt');
    });

    test('safebooru falls back to broader query, skips webm, and builds directory URLs', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('silver_hair%20red_eyes%20witch')) return jsonRes([]);
            return jsonRes([
                { id: 1, directory: 10, image: 'anim.webm', width: 500, height: 500, score: 5, tags: '1girl' },
                { id: 2, directory: 12, image: 'pic.png', width: 800, height: 1200, score: 10, tags: '1girl silver_hair' },
            ]);
        });
        const plan = {
            booruQueries: [['1girl', 'silver_hair', 'red_eyes', 'witch'], ['1girl', 'silver_hair']],
        };
        const res = await sources.PROVIDERS.safebooru.search(plan, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(res.ok, true);
        assert.equal(fetchImpl.calls.length, 2);
        assert.equal(res.results.length, 1);
        assert.equal(res.results[0].fullUrl, 'https://safebooru.org/images/12/pic.png');
        assert.equal(res.results[0].thumbUrl, 'https://safebooru.org/thumbnails/12/thumbnail_pic.jpg');
    });

    test('danbooru enforces max 2 tags, aliases silver_hair->grey_hair, and filters ratings', async () => {
        const fetchImpl = makeMockFetch(async () => jsonRes([
            { id: 1, rating: 'e', image_width: 800, image_height: 1200, large_file_url: 'https://cdn.donmai.us/e.jpg', preview_file_url: 'https://cdn.donmai.us/pe.jpg', file_ext: 'jpg' },
            { id: 2, rating: 'q', image_width: 800, image_height: 1200, large_file_url: 'https://cdn.donmai.us/q.jpg', preview_file_url: 'https://cdn.donmai.us/pq.jpg', file_ext: 'jpg' },
            { id: 3, rating: 'g', is_deleted: true, large_file_url: 'https://cdn.donmai.us/del.jpg', file_ext: 'jpg' },
            { id: 4, rating: 'g', image_width: 800, image_height: 1200, large_file_url: 'https://cdn.donmai.us/v.mp4', file_ext: 'mp4' },
            { id: 5, rating: 'g', image_width: 800, image_height: 1200, large_file_url: 'https://cdn.donmai.us/ok.jpg', preview_file_url: 'https://cdn.donmai.us/pok.jpg', file_ext: 'jpg' },
        ]));

        const plan = { booruQueries: [['1girl', 'silver_hair', 'red_eyes', 'witch']] };
        const safeRes = await sources.PROVIDERS.danbooru.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'safe' });
        assert.equal(safeRes.ok, true);
        const sentTags = new URL(fetchImpl.calls[0].url).searchParams.get('tags').split(' ');
        assert.equal(sentTags.length, 2);
        assert.deepEqual(sentTags, ['1girl', 'grey_hair']);
        assert.equal(safeRes.results.length, 1);
        assert.equal(safeRes.results[0].imageUrl, 'https://cdn.donmai.us/ok.jpg');

        const nsfwRes = await sources.PROVIDERS.danbooru.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'nsfw' });
        assert.equal(nsfwRes.results.length, 3);
    });

    test('wallhaven uses anime category 010, purity toggle, and retries shorter query', async () => {
        const fetchImpl = makeMockFetch(async url => {
            const q = new URL(url).searchParams.get('q');
            if (q.split(' ').length > 2) return jsonRes({ data: [] });
            return jsonRes({
                data: [{
                    id: 'abc123',
                    path: 'https://w.wallhaven.cc/full/ab/wallhaven-abc123.png',
                    thumbs: { large: 'https://th.wallhaven.cc/lg/ab/abc123.jpg' },
                    dimension_x: 1920,
                    dimension_y: 1080,
                    purity: 'sfw',
                    favorites: 12,
                    url: 'https://wallhaven.cc/w/abc123',
                }],
            });
        });

        const plan = {
            style: 'anime',
            cardType: 'scenario',
            chips: [
                { webTerm: 'castle', active: true },
                { webTerm: 'forest', active: true },
                { webTerm: 'night', active: true },
            ],
        };
        const res = await sources.PROVIDERS.wallhaven.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'safe' });
        assert.equal(res.ok, true);
        assert.equal(fetchImpl.calls.length, 2);
        const u1 = new URL(fetchImpl.calls[0].url);
        assert.equal(u1.searchParams.get('categories'), '010');
        assert.equal(u1.searchParams.get('purity'), '100');
        assert.equal(new URL(fetchImpl.calls[1].url).searchParams.get('q'), 'castle forest');
        assert.equal(res.results.length, 1);

        await sources.PROVIDERS.wallhaven.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'nsfw' });
        assert.equal(new URL(fetchImpl.calls[2].url).searchParams.get('purity'), '110');
    });

    test('konachan and yandere use Moebooru aliases and filter ratings', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('konachan.net')) {
                return jsonRes([{ id: 10, width: 1920, height: 1080, score: 4, file_url: 'https://konachan.net/f.png', sample_url: 'https://konachan.net/s.jpg', preview_url: 'https://konachan.net/p.jpg', tags: 'landscape' }]);
            }
            return jsonRes([
                { id: 20, rating: 'e', width: 1000, height: 1500, file_url: 'https://files.yande.re/e.jpg', preview_url: 'https://assets.yande.re/pe.jpg', tags: 'gray_hair' },
                { id: 21, rating: 's', width: 1000, height: 1500, file_url: 'https://files.yande.re/s.jpg', preview_url: 'https://assets.yande.re/ps.jpg', tags: 'gray_hair' },
            ]);
        });
        const plan = { booruQueries: [['1girl', 'silver_hair', 'scenery']] };

        const kRes = await sources.PROVIDERS.konachan.search(plan, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(kRes.ok, true);
        assert.equal(new URL(fetchImpl.calls[0].url).searchParams.get('tags'), 'gray_hair landscape');
        assert.equal(kRes.results.length, 1);

        const ySafe = await sources.PROVIDERS.yandere.search(plan, { fetchImpl, rateLimiter: noDelayLimiter(), rating: 'safe' });
        assert.equal(ySafe.results.length, 1);
        assert.equal(ySafe.results[0].imageUrl, 'https://files.yande.re/s.jpg');
    });

    test('openverse and wikimedia parse results and wikimedia skips non-raster MIME types', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('api.openverse.org')) {
                return jsonRes({
                    results: [{
                        id: 'ov-1', title: 'Castle', url: 'https://img.example/c.jpg',
                        thumbnail: 'https://img.example/c-t.jpg', foreign_landing_url: 'https://example/c',
                        width: 1200, height: 800, tags: [{ name: 'castle' }],
                    }],
                });
            }
            return jsonRes({
                query: {
                    pages: {
                        1: { pageid: 1, title: 'File:Castle.svg', imageinfo: [{ mime: 'image/svg+xml', url: 'https://upload.wikimedia.org/c.svg' }] },
                        2: { pageid: 2, title: 'File:Doc.pdf', imageinfo: [{ mime: 'application/pdf', url: 'https://upload.wikimedia.org/c.pdf' }] },
                        3: { pageid: 3, title: 'File:Castle.jpg', imageinfo: [{ mime: 'image/jpeg', url: 'https://upload.wikimedia.org/c.jpg', thumburl: 'https://thumb.wikimedia.org/c.jpg', width: 2000, height: 1200, descriptionurl: 'https://commons.wikimedia.org/wiki/File:Castle.jpg' }] },
                    },
                },
            });
        });

        const plan = { webQueries: ['medieval castle'] };
        const ov = await sources.PROVIDERS.openverse.search(plan, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(ov.ok, true);
        assert.equal(ov.results.length, 1);
        assert.equal(ov.results[0].source, 'openverse');

        const wm = await sources.PROVIDERS.wikimedia.search(plan, { fetchImpl, rateLimiter: noDelayLimiter() });
        assert.equal(wm.ok, true);
        assert.equal(wm.results.length, 1);
        assert.equal(wm.results[0].title, 'Castle.jpg');

        assert.equal(
            sources.buildGeneralQuery({ webQueries: ['dark fantasy fantasy castle anime scenery background landscape'] }),
            'dark fantasy castle',
        );
    });

    test('searchAll pins exactMatch, interleaves providers, deduplicates, and tolerates failures', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('api.chub.ai')) {
                return jsonRes({ node: { id: 1, name: 'Exact', fullPath: 'a/b', avatar_url: 'https://cdn/exact-t.webp', max_res_url: 'https://cdn/exact.png' } });
            }
            if (url.includes('gateway.chub.ai')) {
                return jsonRes({ data: { nodes: [] } });
            }
            if (url.includes('safebooru.org')) {
                return jsonRes([
                    { id: 1, file_url: 'https://cdn/dup.png', preview_url: 'https://cdn/dup-t.jpg', width: 800, height: 1200, score: 5 },
                    { id: 2, file_url: 'https://cdn/sb2.png', preview_url: 'https://cdn/sb2-t.jpg', width: 800, height: 1200, score: 4 },
                ]);
            }
            if (url.includes('wallhaven.cc')) {
                return jsonRes({}, 503);
            }
            if (url.includes('danbooru.donmai.us')) {
                return jsonRes([
                    { id: 9, rating: 'g', image_width: 800, image_height: 1200, large_file_url: 'https://cdn/dup.png', preview_file_url: 'https://cdn/dup-t.jpg', file_ext: 'png', score: 9 },
                    { id: 10, rating: 'g', image_width: 800, image_height: 1200, large_file_url: 'https://cdn/db2.png', preview_file_url: 'https://cdn/db2-t.jpg', file_ext: 'png', score: 8 },
                ]);
            }
            return jsonRes([]);
        });

        const plan = {
            cardType: 'character',
            style: 'anime',
            sources: [{ site: 'chub', id: 'a/b' }],
            cleanedName: { cleaned: 'Lyra', looksGeneric: false },
            booruQueries: [['1girl', 'silver_hair']],
            chips: [{ webTerm: 'silver hair', active: true }],
        };
        const out = await sources.searchAll(plan, {
            sources: ['chub', 'safebooru', 'wallhaven', 'danbooru'],
            fetchImpl,
            rating: 'safe',
        });

        assert.equal(out.bySource.wallhaven.ok, false);
        assert.equal(out.bySource.safebooru.ok, true);
        assert.equal(out.results[0].exactMatch, true);
        assert.equal(out.results[0].source, 'chub');
        // Interleaved safebooru/danbooru with duplicate URL removed
        assert.equal(out.results.length, 4);
        assert.deepEqual(out.results.map(r => r.imageUrl), [
            'https://cdn/exact.png',
            'https://cdn/dup.png',
            'https://cdn/db2.png',
            'https://cdn/sb2.png',
        ]);
    });

    test('searchAll ranks non-exact name-only Chub matches after visual sources', async () => {
        const fetchImpl = makeMockFetch(async url => {
            if (url.includes('gateway.chub.ai')) {
                return jsonRes({
                    data: {
                        nodes: [
                            { id: 50, name: 'Lyra Wrong Hair', fullPath: 'x/lyra', avatar_url: 'https://cdn/chub-t.webp', max_res_url: 'https://cdn/chub.png', starCount: 999 },
                        ],
                    },
                });
            }
            if (url.includes('safebooru.org')) {
                return jsonRes([
                    { id: 1, file_url: 'https://cdn/sb.png', preview_url: 'https://cdn/sb-t.jpg', width: 800, height: 1200, score: 1 },
                ]);
            }
            return jsonRes([]);
        });

        const plan = {
            cardType: 'character',
            style: 'anime',
            sources: [],
            cleanedName: { cleaned: 'Lyra', looksGeneric: false },
            booruQueries: [['1girl', 'silver_hair']],
            chips: [{ webTerm: 'silver hair', active: true }],
        };
        const out = await sources.searchAll(plan, {
            sources: ['chub', 'safebooru'],
            fetchImpl,
            rating: 'safe',
        });
        assert.deepEqual(out.results.map(r => r.source), ['safebooru', 'chub']);
    });
});
