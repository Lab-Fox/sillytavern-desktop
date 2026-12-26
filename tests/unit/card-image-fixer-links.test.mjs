import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const links = require('../../addons/card-image-fixer/links.cjs');

function makeRes(status, contentType = 'image/png') {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: new Map([['content-type', contentType]]),
        body: { async cancel() {} },
    };
}

describe('links.cjs', () => {
    test('probeImageUrl handles ok, dead, not-image, HEAD->GET fallback, SSRF block, and timeout', async () => {
        const calls = [];
        const fetchImpl = async (url, init) => {
            calls.push({ url, method: init.method, range: init.headers?.Range });
            if (url.includes('ok.png')) return makeRes(200, 'image/png');
            if (url.includes('missing.png')) return makeRes(404, 'text/html');
            if (url.includes('html.png')) return makeRes(200, 'text/html; charset=utf-8');
            if (url.includes('nohead.png')) {
                if (init.method === 'HEAD') return makeRes(405, 'text/plain');
                return makeRes(206, 'image/jpeg');
            }
            if (url.includes('slow.png')) {
                const err = new Error('The operation was aborted');
                err.name = 'AbortError';
                throw err;
            }
            return makeRes(500, 'text/plain');
        };

        const rOk = await links.probeImageUrl('https://cdn.example.org/ok.png', { fetchImpl });
        assert.equal(rOk.ok, true);
        assert.equal(rOk.reason, 'ok');

        const rDead = await links.probeImageUrl('https://cdn.example.org/missing.png', { fetchImpl });
        assert.equal(rDead.ok, false);
        assert.equal(rDead.reason, 'dead');
        assert.equal(rDead.status, 404);

        const rHtml = await links.probeImageUrl('https://cdn.example.org/html.png', { fetchImpl });
        assert.equal(rHtml.ok, false);
        assert.equal(rHtml.reason, 'not-image');

        const rFallback = await links.probeImageUrl('https://cdn.example.org/nohead.png', { fetchImpl });
        assert.equal(rFallback.ok, true);
        assert.equal(rFallback.status, 206);
        assert.ok(calls.some(c => c.url.includes('nohead.png') && c.method === 'GET' && c.range === 'bytes=0-64'));

        const rBlock = await links.probeImageUrl('http://192.168.1.50/img.png', { fetchImpl });
        assert.equal(rBlock.ok, false);
        assert.equal(rBlock.reason, 'blocked');
        assert.equal(calls.some(c => c.url.includes('192.168.1.50')), false);

        const rTimeout = await links.probeImageUrl('https://cdn.example.org/slow.png', { fetchImpl });
        assert.equal(rTimeout.ok, false);
        assert.equal(rTimeout.reason, 'timeout');
    });

    test('probeMany deduplicates, caches, honors force, and reports progress', async () => {
        let hits = 0;
        const fetchImpl = async url => {
            hits++;
            return url.includes('bad') ? makeRes(404, 'text/plain') : makeRes(200, 'image/webp');
        };
        const cache = new Map();
        const prog = [];
        const r1 = await links.probeMany(
            ['https://a.example/1.png', 'https://a.example/1.png', 'https://a.example/bad.png'],
            { fetchImpl, cache, onProgress: p => prog.push(p) },
        );
        assert.equal(hits, 3, 'a link that seems gone is asked for twice (HEAD, then the picture)');
        assert.equal(r1.total, 2);
        assert.equal(r1.ok, 1);
        assert.equal(r1.dead, 1);
        assert.equal(prog.length, 2);

        await links.probeMany(['https://a.example/1.png', 'https://a.example/bad.png'], { fetchImpl, cache });
        assert.equal(hits, 3, 'cached results should be reused');

        await links.probeMany(['https://a.example/1.png'], { fetchImpl, cache, force: true });
        assert.equal(hits, 4, 'force should re-probe');
    });

    test('replaceUrlInText replaces exact occurrences cleanly', () => {
        const src = '![a](https://ex.com/old.png?v=1) and <img src="https://ex.com/old.png?v=1">';
        const res = links.replaceUrlInText(src, 'https://ex.com/old.png?v=1', 'https://new.com/fixed.png');
        assert.equal(res.changed, true);
        assert.equal(res.count, 2);
        assert.equal(res.text, '![a](https://new.com/fixed.png) and <img src="https://new.com/fixed.png">');
    });

    test('removeImageTagInText removes Markdown, HTML, CSS, and bare image URLs cleanly', () => {
        const md = 'Hello!\n\n![Castle](https://ex.com/c.png)\n\nWelcome.';
        const rMd = links.removeImageTagInText(md, 'https://ex.com/c.png');
        assert.equal(rMd.changed, true);
        assert.equal(rMd.text, 'Hello!\n\nWelcome.');

        const html = 'Line 1 <img alt="pic" src="https://ex.com/h.webp" /> Line 2';
        const rHtml = links.removeImageTagInText(html, 'https://ex.com/h.webp');
        assert.equal(rHtml.changed, true);
        assert.ok(!rHtml.text.includes('img') && !rHtml.text.includes('ex.com/h.webp'));

        const css = 'bg: url("https://ex.com/bg.png") done';
        const rCss = links.removeImageTagInText(css, 'https://ex.com/bg.png');
        assert.equal(rCss.changed, true);
        assert.ok(!rCss.text.includes('url(') && rCss.text.includes('done'));

        const bare = 'Check https://ex.com/b.jpg today';
        const rBare = links.removeImageTagInText(bare, 'https://ex.com/b.jpg');
        assert.equal(rBare.changed, true);
        assert.ok(!rBare.text.includes('https://ex.com/b.jpg'));
    });

    test('buildCardFieldPatch builds exact SillyTavern merge-attributes payloads', () => {
        assert.deepEqual(
            links.buildCardFieldPatch('a.png', 'description', 'hello'),
            { avatar: 'a.png', description: 'hello', data: { description: 'hello' } },
        );
        assert.deepEqual(
            links.buildCardFieldPatch('a.png', 'creator_notes', 'note'),
            { avatar: 'a.png', creatorcomment: 'note', data: { creator_notes: 'note' } },
        );
        assert.deepEqual(
            links.buildCardFieldPatch('a.png', 'alternate_greetings', ['g1', 'g2']),
            { avatar: 'a.png', data: { alternate_greetings: ['g1', 'g2'] } },
        );
        assert.throws(() => links.buildCardFieldPatch('a.png', 'unknown_field', 'x'));
    });
});
