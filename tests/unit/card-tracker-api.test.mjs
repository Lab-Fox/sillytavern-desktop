import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const chub = require('../../addons/card-tracker/chub.cjs');
const snapshots = require('../../addons/card-tracker/snapshots.cjs');

const noopLimiter = async () => {};

function makeRes(status, body, headers = {}) {
    const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    return {
        status,
        statusText: status === 200 ? 'OK' : `Status ${status}`,
        ok: status >= 200 && status < 300,
        headers: { get: k => h.get(String(k).toLowerCase()) ?? null },
        json: async () => JSON.parse(buf.toString('utf8')),
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
}

const TINY_PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

test('chub.cjs isBlockedHost blocks loopback, private, link-local, CGNAT, and IPv6 local hosts', () => {
    for (const h of [
        'localhost', 'sub.localhost', '127.0.0.1', '127.5.6.7',
        '10.0.0.1', '172.16.0.1', '172.31.255.254', '192.168.1.50',
        '169.254.169.254', '100.64.0.1', '0.0.0.0',
        '::1', '[::1]', 'fc00::1', 'fd12:3456::1', 'fe80::1',
        '::ffff:127.0.0.1', '::ffff:192.168.0.1',
    ]) {
        assert.equal(chub.isBlockedHost(h), true, `expected blocked: ${h}`);
    }
    for (const h of ['api.chub.ai', 'gateway.chub.ai', 'avatars.charhub.io', '1.1.1.1']) {
        assert.equal(chub.isBlockedHost(h), false, `expected allowed: ${h}`);
    }
});

test('chub.cjs safeFetch blocks SSRF/disallowed redirects, strips auth on cross-host redirect, and stops loops', async () => {
    // 1. Redirect to 127.0.0.1 blocked before sending hop 2
    const seen1 = [];
    const r1 = await chub.safeFetch('https://api.chub.ai/api/characters/a/b?full=true', {
        rateLimiter: noopLimiter,
        fetchImpl: async url => {
            seen1.push(url);
            return makeRes(302, '', { location: 'http://127.0.0.1:9999/secret' });
        },
    });
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'blocked');
    assert.equal(seen1.length, 1);

    // 2. Redirect to disallowed external host blocked before hop 2
    const seen2 = [];
    const r2 = await chub.safeFetch('https://api.chub.ai/api/characters/a/b', {
        rateLimiter: noopLimiter,
        fetchImpl: async url => {
            seen2.push(url);
            return makeRes(302, '', { location: 'https://evil.example.org/payload' });
        },
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'blocked');
    assert.equal(seen2.length, 1);

    // 3. Auth header stripped when redirecting from api.chub.ai to avatars.charhub.io
    let hop2Headers = null;
    const r3 = await chub.safeFetch('https://api.chub.ai/api/characters/a/b', {
        rateLimiter: noopLimiter,
        headers: { Authorization: 'Bearer secret', 'CH-API-KEY': 'key123', Accept: 'application/json' },
        fetchImpl: async (url, init) => {
            if (url.includes('api.chub.ai')) {
                return makeRes(302, '', { location: 'https://avatars.charhub.io/card.png' });
            }
            hop2Headers = init.headers;
            return makeRes(200, TINY_PNG);
        },
    });
    assert.equal(r3.ok, true);
    assert.equal('Authorization' in hop2Headers, false);
    assert.equal('CH-API-KEY' in hop2Headers, false);
    assert.equal(hop2Headers.Accept, 'application/json');

    // 4. Redirect loop capped
    let hops = 0;
    const r4 = await chub.safeFetch('https://api.chub.ai/loop', {
        rateLimiter: noopLimiter,
        maxRedirects: 3,
        fetchImpl: async () => {
            hops++;
            return makeRes(302, '', { location: 'https://api.chub.ai/loop' });
        },
    });
    assert.equal(r4.ok, false);
    assert.equal(r4.reason, 'redirect-loop');
    assert.equal(hops, 4);
});

test('chub.cjs reports honest error reasons (404, 403, 429, 503, timeout, cancel)', async () => {
    const cases = [
        [404, 'not-found'],
        [403, 'unauthorized'],
        [429, 'rate-limited'],
        [503, 'server-error'],
    ];
    for (const [status, reason] of cases) {
        const res = await chub.fetchJson('https://api.chub.ai/test', {
            rateLimiter: noopLimiter,
            fetchImpl: async () => makeRes(status, { error: 'boom' }),
        });
        assert.equal(res.ok, false);
        assert.equal(res.reason, reason);
    }

    const timed = await chub.fetchJson('https://api.chub.ai/slow', {
        rateLimiter: noopLimiter,
        timeoutMs: 500,
        fetchImpl: async (_url, init) => new Promise((_res, rej) => {
            init.signal.addEventListener('abort', () => {
                const e = new Error('aborted');
                e.name = 'AbortError';
                rej(e);
            });
        }),
    });
    assert.equal(timed.ok, false);
    assert.equal(timed.reason, 'timeout');

    const ac = new AbortController();
    ac.abort();
    const cancelled = await chub.fetchJson('https://api.chub.ai/cancel', {
        rateLimiter: noopLimiter,
        signal: ac.signal,
        fetchImpl: async () => makeRes(200, {}),
    });
    assert.equal(cancelled.ok, false);
    assert.equal(cancelled.reason, 'cancelled');
});

test('chub.cjs rate limiter, character fetch, search, avatar fetch, and checkManyCharacters', async () => {
    // Rate limiter spaces same-host calls
    const limiter = chub.createHostRateLimiter({ minIntervalMs: 40 });
    const t0 = Date.now();
    await Promise.all([limiter('api.chub.ai'), limiter('api.chub.ai')]);
    assert.equal(Date.now() - t0 >= 30, true);

    // fetchCharacterByPath
    const charRes = await chub.fetchCharacterByPath('maker/hero-1', {
        rateLimiter: noopLimiter,
        fetchImpl: async () => makeRes(200, {
            node: {
                id: 7,
                fullPath: 'maker/hero-1',
                topics: ['fantasy'],
                definition: { name: 'Hero', personality: 'Brave knight', description: 'Notes' },
            },
        }),
    });
    assert.equal(charRes.ok, true);
    assert.equal(charRes.fields.name, 'Hero');
    assert.equal(charRes.fields.description, 'Brave knight');
    assert.equal(charRes.fields.creator_notes, 'Notes');

    // searchChubCharacters
    const searchRes = await chub.searchChubCharacters('tavern', {
        rateLimiter: noopLimiter,
        fetchImpl: async () => makeRes(200, {
            data: { nodes: [{ id: 1, fullPath: 'a/b', name: 'Tavern Keeper', starCount: 55, nTokens: 320 }] },
        }),
    });
    assert.equal(searchRes.ok, true);
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0].fullPath, 'a/b');

    // fetchAvatarBuffer valid PNG + rejects HTML + rejects too-large
    const avOk = await chub.fetchAvatarBuffer('https://avatars.charhub.io/ok.png', {
        rateLimiter: noopLimiter,
        fetchImpl: async () => makeRes(200, TINY_PNG, { 'content-type': 'image/png' }),
    });
    assert.equal(avOk.ok, true);
    assert.equal(avOk.contentType, 'image/png');
    assert.equal(avOk.sha256.length, 64);

    const avHtml = await chub.fetchAvatarBuffer('https://avatars.charhub.io/bad.png', {
        rateLimiter: noopLimiter,
        fetchImpl: async () => makeRes(200, '<html>nope</html>'),
    });
    assert.equal(avHtml.ok, false);
    assert.equal(avHtml.reason, 'invalid-image');

    const avBig = await chub.fetchAvatarBuffer('https://avatars.charhub.io/big.png', {
        rateLimiter: noopLimiter,
        maxBytes: 2048,
        fetchImpl: async () => makeRes(200, TINY_PNG, { 'content-length': '50000' }),
    });
    assert.equal(avBig.ok, false);
    assert.equal(avBig.reason, 'too-large');

    // checkManyCharacters respects concurrency cap & cancels cleanly
    let active = 0;
    let peak = 0;
    const progress = [];
    const many = await chub.checkManyCharacters(
        [
            { avatar: 'a.png', fullPath: 'x/a' },
            { avatar: 'b.png', fullPath: 'x/b' },
            { avatar: 'c.png', fullPath: 'x/c' },
            { avatar: 'd.png', fullPath: 'x/d' },
        ],
        {
            concurrency: 2,
            rateLimiter: noopLimiter,
            onProgress: p => progress.push(p),
            fetchImpl: async url => {
                active++;
                peak = Math.max(peak, active);
                await new Promise(r => setTimeout(r, 20));
                active--;
                return makeRes(200, { node: { fullPath: url.split('/characters/')[1].split('?')[0], definition: { name: 'Ok' } } });
            },
        }
    );
    assert.equal(many.summary.ok, 4);
    assert.equal(peak <= 2, true);
    assert.equal(progress.length, 4);
});

test('snapshots.cjs saves, filters, reads/deletes avatar backups, prunes oldest, and rejects bad IDs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-snap-'));
    try {
        const store = snapshots.createSnapshotStore(dir, { maxSnapshots: 2 });
        const s1 = store.saveSnapshot({
            avatar: 'a.png',
            cardName: 'Alpha',
            sourcePath: 'u/alpha',
            appliedFields: ['description'],
            localFields: { description: 'old alpha' },
            avatarBuffer: TINY_PNG,
        });
        const s2 = store.saveSnapshot({
            avatar: 'b.png',
            cardName: 'Beta',
            sourcePath: 'u/beta',
            appliedFields: ['tags'],
            localFields: { tags: ['x'] },
        });
        assert.equal(store.listSnapshots().length, 2);
        assert.equal(store.listSnapshots('a.png').length, 1);
        assert.deepEqual(store.readAvatarBackup(s1.id), TINY_PNG);
        assert.equal(store.readAvatarBackup(s2.id), null);

        // Save 3rd snapshot -> s1 pruned and its avatar backup deleted
        const s3 = store.saveSnapshot({
            avatar: 'c.png',
            cardName: 'Gamma',
            sourcePath: 'u/gamma',
            appliedFields: ['first_mes'],
            localFields: { first_mes: 'old gamma' },
        });
        assert.equal(store.listSnapshots().length, 2);
        assert.equal(store.getSnapshot(s1.id), null);
        assert.equal(store.readAvatarBackup(s1.id), null);
        assert.equal(store.getSnapshot(s3.id).cardName, 'Gamma');

        // Reject traversal IDs
        assert.equal(store.getSnapshot('../index'), null);
        assert.equal(store.deleteSnapshot('../../evil'), false);

        assert.equal(store.deleteSnapshot(s2.id), true);
        assert.equal(store.listSnapshots().length, 1);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
