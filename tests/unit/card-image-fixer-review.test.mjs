// Card Image Fixer: what the review of 2026-12-26 found. Removing or replacing
// a link touches nothing else, and only a link that is really gone is "dead".
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DIR = process.env.CIF_DIR || path.resolve(import.meta.dirname, '../../addons/card-image-fixer'); // (another folder: check that these fail on an older version)
const links = require(path.join(DIR, 'links.cjs'));
const scanner = require(path.join(DIR, 'scanner.cjs'));
const sources = require(path.join(DIR, 'sources.cjs'));

const U = 'https://h.example/a.png';
const cut = (text, url = U) => links.removeImageTagInText(text, url).text;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const res = (status, type = 'image/png', { body = PNG, headers = {} } = {}) => new Response([204, 304].includes(status) ? null : body, { status, headers: { 'content-type': type, ...headers } });
const FAST = { retryDelayMs: 1, hostDelayMs: 0 };

describe('removing a picture', () => {
    test('leaves every other character alone', () => {
        const before = '  Line one  \nLine two\n\n\n\n\tThree   words  \n';
        assert.equal(cut(`${before}![a](${U})\nEnd  \n\n`), `${before}End  \n\n`);
        assert.equal(cut(`${before}End ![a](${U})`), `${before}End`);
        assert.equal(cut(`One\r\n![a](${U})\r\nTwo  \r\n\r\n\r\nThree`), 'One\r\nTwo  \r\n\r\n\r\nThree');
    });
    test('takes its own line, and one of two empty lines around it', () => {
        assert.equal(cut(`Hello\n\n![a](${U})\n\nWorld`), 'Hello\n\nWorld');
        assert.equal(cut(`Hello\r\n\r\n![a](${U})\r\n\r\nWorld`), 'Hello\r\n\r\nWorld');
        assert.equal(cut(`![a](${U})\n\nHello`), 'Hello');
        assert.equal(cut(`Hello\n\n![a](${U})`), 'Hello');
        assert.equal(cut(`Hello\n![a](${U})\nWorld`), 'Hello\nWorld');
        assert.equal(cut(`![a](${U})`), '');
    });
    test('inside a line: one space stays, a line break stays one, none appears', () => {
        assert.equal(cut(`one ![a](${U}) two`), 'one two');
        assert.equal(cut(`one ![a](${U})  \ntwo`), 'one  \ntwo');
        assert.equal(cut(`one  ![a](${U})\ntwo`), 'one\ntwo');
        assert.equal(cut(`> ![a](${U})\n> two`), '>\n> two');
        assert.equal(cut(`![a](${U})![b](${U}) x ![c](${U})`), 'x');
    });
    test('knows sizes, titles, brackets in the address, and HTML in capitals', () => {
        assert.equal(cut(`x\n![a](${U} =100x*)\ny`), 'x\ny');
        assert.equal(cut(`x\n![a](${U} "it's (me)")\ny`), 'x\ny');
        assert.equal(cut('x\n![a](https://h.example/a_(1).png)\ny', 'https://h.example/a_(1).png'), 'x\ny');
        assert.equal(cut(`x <IMG alt="q" SRC='${U}' width=3> y`), 'x y');
        assert.equal(cut(`x <img src=${U}> y`), 'x y');
        assert.equal(cut(`x <img src=${U} /> y`), 'x y');
    });
    test('links around it: gone with the same address, readable with another', () => {
        assert.equal(cut(`x\n[![a](${U})](${U})\ny`), 'x\ny');
        assert.equal(cut(`x\n<a href="${U}" target="_blank"><img src="${U}"></a>\ny`), 'x\ny');
        assert.equal(cut(`[the picture](${U}) x`), 'the picture x');
        assert.equal(cut(`<a href="${U}">the picture</a> x`), 'the picture x');
        assert.equal(cut(`[![My page](${U})](https://me.example/x)`), '[My page](https://me.example/x)');
        assert.equal(cut(`[![](${U})](https://me.example/x)`), '[me.example](https://me.example/x)');
        assert.equal(cut(`<a href="https://me.example/x"><img src="${U}"></a>`), '<a href="https://me.example/x">me.example</a>');
        assert.equal(cut(`<a href="https://me.example/x"><b>Hi</b> <img src="${U}"></a>`), '<a href="https://me.example/x"><b>Hi</b> </a>');
    });
    test('a tag is read as a browser does', () => {
        assert.equal(cut(`x <img src="${U}" alt="a -> b"> y`), 'x y');
        assert.equal(cut(`x <img alt="a -> b" src="${U}"> y`), 'x y');
        assert.equal(cut(`x <a href="${U}" title="a > b">pic</a> y`), 'x pic y');
        assert.equal(cut(`HP <half now ![x](${U}) ok\n\n> quote`), 'HP <half now ok\n\n> quote');
        assert.equal(cut(`<img data-src="${U}" src="https://h.example/b.png">`), '<img data-src="" src="https://h.example/b.png">');
        assert.equal(cut(`<img srcset="${U} 1x, https://h.example/b.png 2x">`), '<img srcset="https://h.example/b.png 2x">');
    });
    test('nothing is left that shows: list signs, stars, table cells', () => {
        assert.equal(cut(`My pictures:\n- ![a](${U})\n- ![b](https://h.example/b.png)\n\nend`), 'My pictures:\n- ![b](https://h.example/b.png)\n\nend');
        assert.equal(cut(`x\n\n**![a](${U})**\n\ny`), 'x\n\ny');
        assert.equal(cut(`x\n\n*![a](${U})*\n\ny`), 'x\n\ny');
        assert.equal(cut(`*one*![a](${U})*two*`), '*one**two*');
        assert.equal(cut(`![a](${U}) | text\n---|---\n1 | 2`), '&nbsp; | text\n---|---\n1 | 2');
        assert.equal(cut(`| ![a](${U}) | b |`), '| | b |');
        assert.equal(cut(`![a \\] b](${U}) x`), 'x');
    });
    test('lists of addresses: each on its own', () => {
        const [A, B] = [U, 'https://h.example/b.png'];
        const t = `<img src="{{random::${A}::${B}}}">`;
        assert.equal(cut(t), `<img src="{{random::${B}}}">`);
        assert.equal(cut(t, B), `<img src="{{random::${A}}}">`);
        assert.equal(cut(`![x]({{random:${A},${B}}})`), `![x]({{random:${B}}})`);
        assert.equal(cut(`{{random::![x](${A})::![y](${B})}}`), `{{random::![y](${B})}}`);
        assert.equal(links.replaceUrlInText(t, B, 'https://n.example/n.png').text, `<img src="{{random::${A}::https://n.example/n.png}}">`);
    });
    test('CSS stays valid', () => {
        assert.equal(cut(`<div style="background: #000 url('${U}') no-repeat">x</div>`), '<div style="background: #000 none no-repeat">x</div>');
    });
    test('never touches a longer or differently written address', () => {
        for (const other of [`${U}?v=2`, `${U}.bak`, `${U}/revision/latest`, `${U}#x`, `${U}&x=1`, U.replace('a.png', 'A.png')]) {
            const t = `![a](${other}) <img src="${other}"> url(${other}) see ${other}`;
            assert.deepEqual(links.removeImageTagInText(t, U), { changed: false, text: t, count: 0 }, other);
            assert.deepEqual(links.replaceUrlInText(t, U, 'https://n.example/n.png'), { changed: false, text: t, count: 0 }, other);
            assert.equal(cut(`![a](${U})\n${t}`), t, other);
        }
    });
    test('nor one that goes on with a bracket or another alphabet', () => {
        const t = '![a](https://h.example/pic) ![b](https://h.example/pic(2).png)';
        assert.equal(cut(t, 'https://h.example/pic'), '![b](https://h.example/pic(2).png)');
        const c = '![a](https://h.example/角色) ![b](https://h.example/角色图.png)';
        assert.equal(cut(c, 'https://h.example/角色'), '![b](https://h.example/角色图.png)');
        assert.equal(cut(`![b](${U},w_200)`), `![b](${U},w_200)`);
    });
    test('is quick on hostile text', () => {
        const t0 = Date.now();
        cut(`${'<a '.repeat(20000)}${'[![a]('.repeat(20000)}${'<img '.repeat(20000)} ${U}`);
        cut(`${`<a href="${U}">`.repeat(1500)}`);
        cut(`![${'['.repeat(20000)} ${U} ${' '.repeat(20000)}x`);
        assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
    });
});

describe('replacing a link', () => {
    test('only the exact address, and $ is no code', () => {
        assert.equal(links.replaceUrlInText(`![a](${U}) ![b](${U}?v=2), ${U}.`, U, 'https://n.example/$&.png').text,
            `![a](https://n.example/$&.png) ![b](${U}?v=2), https://n.example/$&.png.`);
    });
});

describe('finding links', () => {
    const urls = text => scanner.extractImageUrls({ first_mes: text }).map(u => u.url);
    test('whole addresses: brackets, wiki endings, sizes', () => {
        assert.deepEqual(urls('![x](https://h.example/a_(1).png)'), ['https://h.example/a_(1).png']);
        assert.deepEqual(urls('see https://w.example/x.png/revision/latest?cb=12 now'), ['https://w.example/x.png/revision/latest?cb=12']);
        assert.deepEqual(urls(`![x](${U} =100x200)`), [U]);
        assert.equal(scanner.extractImageUrls({ first_mes: `![castle](${U} =100x*)` })[0].alt, 'castle');
        assert.deepEqual(urls(`see ${U}, or ${U}?x=1.`), [U, `${U}?x=1`]);
    });
    test('an address ends where the sentence goes on', () => {
        assert.deepEqual(urls(`see ${U},and more`), [U]);
        assert.deepEqual(urls(`${U}.Then`), [U]);
        assert.deepEqual(urls(`${U}:3`), [U]);
        assert.deepEqual(urls(`<div style="background:url(&quot;${U}?x=1&quot;)">`), [`${U}?x=1`]);
        assert.deepEqual(urls('https://pbs.example/x.jpg:large ok'), ['https://pbs.example/x.jpg:large']);
        assert.deepEqual(urls(`{{random::${U}::https://h.example/b.png::none}}`), [U, 'https://h.example/b.png']);
        assert.deepEqual(urls(`<img src="{{random::${U}::https://h.example/b.png}}">`), [U, 'https://h.example/b.png']);
        assert.deepEqual(urls(`<img data-src="https://h.example/b.png" src="${U}">`).sort(), [U, 'https://h.example/b.png']);
    });
    test('is quick on odd cards', () => {
        for (const t of ['![', '<img ', '<img a="', '![a](', `${U},`, `${U}(`, 'https://h.example/a', '<a href="x" ', 'url(']) {
            const long = t.repeat(Math.ceil(200000 / t.length)) + ` ![x](${U})`;
            const t0 = Date.now();
            urls(long);
            links.removeImageTagInText(long.slice(0, 100000) + ` ![x](${U}?z)`, `${U}?z`);
            assert.ok(Date.now() - t0 < 2000, `${t}: ${Date.now() - t0} ms`);
        }
    });
    test('each link found can be removed and replaced', () => {
        for (const t of ['![x](https://h.example/a_(1).png)', 'see https://w.example/x.png/revision/latest?cb=12 now', `*${U}*`, `|${U}|`, `\`${U}\``, `**${U}**`, `{${U}}`, `${U}\\`, `"${U}"`, `![x](${U}?ex=1&amp;is=2)`, `![x](${U}.)`, `<img src="${U}.">`, `![x](${U}!)`, `see ${U}... and`, `"${U}"—she`, `${U}…`, `<${U}>`, `see ${U},and`, `(${U},and more)`, `"${U},and more"`, `${U}.Then`, `${U}:3`, `<a href="${U},w_2">x</a>`, `<img onerror="this.src='${U}'" src="https://h.example/b.png">`, `{{random::${U}::https://h.example/b.png}}`, `<img srcset="${U} 1x, https://h.example/b.png 2x">`]) {
            const found = urls(t);
            if (!t.includes(',w_2')) assert.ok(found.length > 0, `found in ${t}`);
            for (const u of found) {
                assert.equal(links.removeImageTagInText(t, u).changed, true, `remove ${u} from ${t}`);
                assert.equal(links.replaceUrlInText(t, u, 'https://n.example/n.png').changed, true, `replace ${u} in ${t}`);
            }
        }
    });
});

describe('dead, or only not checked', () => {
    const probe = (fetchImpl, url = U, o = {}) => links.probeImageUrl(url, { fetchImpl, ...FAST, ...o });
    test('busy, refused, broken for now: not dead', async () => {
        for (const s of [401, 403, 408, 425, 429, 500, 502, 503, 504, 521]) {
            const r = await probe(async () => res(s));
            assert.equal(r.ok, false, String(s));
            assert.equal(r.dead, false, String(s));
        }
        assert.equal((await probe(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); })).dead, false);
        assert.equal((await probe(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); })).dead, false);
    });
    test('gone is dead, but only when asked for the picture itself', async () => {
        for (const s of [404, 410]) assert.equal((await probe(async () => res(s, 'text/html'))).dead, true, String(s));
        const r = await probe(async (u, o) => (o.method === 'HEAD' ? res(404) : res(200)));
        assert.equal(r.ok, true);
        const nx = await probe(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); });
        assert.equal(nx.dead, true);
    });
    test('a web page is not a picture; a picture with the wrong label is one', async () => {
        assert.equal((await probe(async () => res(200, 'text/html', { body: '<html>' }))).dead, true);
        assert.equal((await probe(async () => res(200, 'text/plain'))).ok, true);
        assert.equal((await probe(async (u, o) => (o.method === 'HEAD' ? res(200, 'text/html') : res(200)))).ok, true);
    });
    test('rare pictures, slow pieces and empty answers', async () => {
        const plain = body => probe(async () => res(200, 'text/plain', { body }));
        assert.equal((await plain(Buffer.from('\0\0\0\x20ftypavif\0\0\0\0', 'latin1'))).ok, true);
        assert.equal((await plain(Buffer.from([0x42, 0x4d, 9, 9, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0]))).ok, true);
        assert.equal((await plain(Buffer.from([1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7]))).dead, false);
        assert.equal((await plain('Not found, sorry')).dead, true);
        const pieces = () => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(PNG.subarray(0, 2))); c.enqueue(new Uint8Array(PNG.subarray(2))); c.close(); } });
        assert.equal((await probe(async (u, o) => res(200, 'text/plain', { body: o.method === 'HEAD' ? null : pieces() }))).ok, true);
        assert.equal((await probe(async () => res(204))).dead, true);
        assert.equal((await probe(async () => res(200, 'image/png', { body: '', headers: { 'content-length': '0' } }))).dead, true);
    });
    test('asks for the address a browser would: &amp; is &', async () => {
        const seen = [];
        await probe(async u => { seen.push(String(u)); return res(200); }, `${U}?ex=1&amp;is=2`);
        assert.deepEqual(seen, [`${U}?ex=1&is=2`]);
    });
    test('a redirect is followed, never into the home network', async () => {
        const seen = [];
        const hop = to => async u => { seen.push(String(u)); return String(u) === U ? res(302, 'text/html', { headers: { location: to } }) : res(200); };
        assert.equal((await probe(hop('/b.png'))).ok, true);
        assert.deepEqual(seen, [U, 'https://h.example/b.png']);
        seen.length = 0;
        const r = await probe(hop('http://192.168.1.1/x.png'));
        assert.equal(r.ok, false);
        assert.deepEqual(seen, [U]);
        seen.length = 0;
        const f = await sources.fetchImageBuffer(U, { fetchImpl: hop('http://127.0.0.1/x.png') });
        assert.equal(f.ok, false);
        assert.deepEqual(seen, [U]);
        for (const h of ['http://localhost./x.png', 'http://printer.local./x.png']) assert.equal((await probe(hop(h))).ok, false, h);
        seen.length = 0;
        await probe(hop(Buffer.from('/ü.png', 'utf8').toString('latin1')));
        assert.equal(seen[1], 'https://h.example/%C3%BC.png');
        const loop = await probe(async () => res(302, 'text/html', { headers: { location: U } }));
        assert.equal(loop.ok, false);
    });
});

describe('checking many', () => {
    const many = (n, host) => Array.from({ length: n }, (_, i) => `https://${host}/${i}.png`);
    test('at most three at once per site, and all get checked', async () => {
        const now = {}, max = {};
        const fetchImpl = async u => {
            const h = new URL(u).host;
            now[h] = (now[h] || 0) + 1; max[h] = Math.max(max[h] || 0, now[h]);
            await new Promise(r => setTimeout(r, 2));
            now[h]--;
            return res(200);
        };
        const r = await links.probeMany([...many(30, 'big.example'), ...many(5, 'small.example')], { fetchImpl, ...FAST });
        assert.equal(r.ok, 35);
        assert.ok(max['big.example'] <= 3, `${max['big.example']} at once`);
        assert.equal(r.unsure, 0);
    });
    test('a busy site is asked again, then left alone; the others go on', async () => {
        let busy = 0;
        const fetchImpl = async u => { if (u.includes('busy')) { busy++; return res(429, 'text/plain', { headers: { 'retry-after': '0' } }); } return res(200); };
        const r = await links.probeMany([...many(100, 'busy.example'), ...many(10, 'fine.example')], { fetchImpl, ...FAST });
        assert.deepEqual([r.total, r.ok, r.dead, r.unsure], [110, 10, 0, 100]);
        assert.ok(busy < 30, `asked ${busy} times`);
    });
    test('a quick busy answer counts too, with the real pauses between questions', async () => {
        let n = 0;
        const fetchImpl = async () => { n++; await new Promise(r => setTimeout(r, 5)); return res(429); };
        const r = await links.probeMany(many(40, 'h.example'), { fetchImpl, retryDelayMs: 20 });
        assert.equal(r.unsure, 40);
        assert.ok(n < 20, `asked ${n} times`);
    });
    test('one link that leads to a vanished site says nothing about the others', async () => {
        const fetchImpl = async u => {
            if (u.includes('gone.example')) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
            return u.endsWith('/0.png') ? res(302, 'text/html', { headers: { location: 'https://gone.example/x.png' } }) : res(200);
        };
        const r = await links.probeMany(many(10, 'short.example'), { fetchImpl, ...FAST });
        assert.deepEqual([r.ok, r.dead, r.unsure], [9, 1, 0]);
    });
    test('busy once, fine later', async () => {
        const seen = new Set();
        const r = await links.probeMany(many(8, 'h.example'), { ...FAST, fetchImpl: async u => { if (seen.has(u) || seen.size > 1) return res(200); seen.add(u); return res(429); } });
        assert.deepEqual([r.ok, r.dead, r.unsure], [8, 0, 0]);
    });
    test('unsure ones are asked again next time, the others not', async () => {
        const cache = new Map();
        let n = 0, up = false;
        const fetchImpl = async u => { n++; return u.includes('/0') && !up ? res(503) : res(200); };
        await links.probeMany(many(3, 'h.example'), { fetchImpl, cache, ...FAST });
        n = 0; up = true;
        const r = await links.probeMany(many(3, 'h.example'), { fetchImpl, cache, ...FAST });
        assert.equal(n, 1);
        assert.deepEqual([r.ok, r.unsure], [3, 0]);
    });
    test('no internet: nothing is called dead', async () => {
        const fetchImpl = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
        const cache = new Map();
        const r = await links.probeMany([...many(3, 'a.example'), ...many(3, 'b.example')], { fetchImpl, cache, isOnline: async () => false, ...FAST });
        assert.deepEqual([r.dead, r.unsure, r.offline], [0, 6, true]);
        assert.ok([...cache.values()].every(v => v.dead === false));
        const one = await links.probeMany(many(1, 'a.example'), { fetchImpl, isOnline: () => false, ...FAST });
        assert.deepEqual([one.dead, one.unsure], [0, 1]);
        const two = await links.probeMany([...many(2, 'a.example'), ...many(2, 'b.example')], { fetchImpl, isOnline: async () => true, ...FAST });
        assert.deepEqual([two.dead, two.unsure, two.offline], [4, 0, false], 'really gone');
    });
    test('stops at once', async () => {
        const c = new AbortController();
        const fetchImpl = (u, o) => new Promise((_, no) => { o.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))); });
        setTimeout(() => c.abort(), 20);
        const t0 = Date.now();
        const r = await links.probeMany(many(50, 'h.example'), { fetchImpl, signal: c.signal, ...FAST });
        assert.equal(r.aborted, true);
        assert.ok(Date.now() - t0 < 1000);
        assert.equal(r.dead, 0);
    });
});
