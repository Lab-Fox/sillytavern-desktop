// The internet for add-ons (web.js): which addresses may be opened, and what the search sources answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import { createRequire } from 'module';
import { addressOf, isPrivate, cleanHits, fits, SOURCES } from '../../web.js';
const require = createRequire(import.meta.url), W = require('../../addons/copilot/web.cjs');

test('nothing on this PC or in the home network is ever opened', () => {
    for (const ip of ['127.0.0.1', '127.9.9.9', '0.0.0.0', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.25', '169.254.1.1', '100.64.0.1', '224.0.0.1', '::1', '::', '[::1]', 'fe80::1%5', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:c0a8:119', '64:ff9b::10.0.0.1']) assert.equal(isPrivate(ip), true, ip);
    for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8', 'example.com', '']) assert.equal(isPrivate(ip), false, ip);
    for (const i of Object.values(os.networkInterfaces()).flat()) assert.equal(isPrivate(i.address), true, 'an address of this PC itself');
    for (const u of ['http://localhost:8000/', 'localhost:8000', 'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://0177.0.0.1/', 'http://[::1]:8000/', 'http://192.168.1.25:8000/api/characters/all', 'http://router/', 'http://nas.local/', 'http://x.localhost/', 'http://localhost./', 'http://127.0.0.1./']) assert.throws(() => addressOf(u), /this PC or in the home network|not a web address/, u);
    for (const u of ['file:///C:/x', 'javascript:alert(1)', 'data:text/html,x', 'steam://run/1', 'about:blank']) assert.throws(() => addressOf(u), /Only http/, u);
    assert.throws(() => addressOf('https://me:pw@example.com/'), /name or password/); assert.throws(() => addressOf(`https://example.com/${'a'.repeat(2000)}`), /too long/); assert.throws(() => addressOf(''), /not a web address/);
    assert.equal(addressOf('example.com/a b'), 'https://example.com/a%20b'); assert.equal(addressOf(' http://Example.com '), 'http://example.com/'); assert.equal(addressOf('example.com:8080/x'), 'https://example.com:8080/x');
});

test('what the sources answer becomes a list; advertisements, doubles and what can\'t be opened go', () => {
    const [duck, parallel, exa] = SOURCES, a = (u, t) => `<tr><td><a rel="nofollow" href="${u}" class='result-link'>${t}</a></td></tr><tr><td class='result-snippet'>\n<b>Holo</b> &amp; the wolf&#x27;s wheat </td></tr>`;
    const hits = cleanHits(duck.read(`<table>${a('//duckduckgo.com/y.js?ad_domain=shop.com', 'Buy')}${a('//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.org%2Fwiki%2FHolo_(x)&amp;rut=1', 'Holo &lt;3')}${a('https://a.org/wiki/Holo_(x)', 'Again')}${a('//duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1%3A8000%2F', 'Home')}</table>`));
    assert.deepEqual(hits, [{ title: 'Holo <3', url: 'https://a.org/wiki/Holo_(x)', text: 'Holo & the wolf\'s wheat' }]); assert.deepEqual(duck.read('<html>no results</html>'), []);
    const say = text => `event: message\ndata: ${JSON.stringify({ result: { content: [{ type: 'text', text }] }, jsonrpc: '2.0', id: 1 })}\n\n`;
    assert.deepEqual(parallel.read(say(JSON.stringify({ results: [{ url: 'https://b.org/', title: 'B', excerpts: ['one', 'two\n three'] }] }))), [{ title: 'B', url: 'https://b.org/', text: 'one two three' }]);
    assert.deepEqual(cleanHits(exa.read(say('Title: C\nURL: https://c.org/x\nPublished: N/A\nHighlights:\nfirst\nsecond\n---\nTitle: D\nURL: https://d.org/\nText: words'))), [{ title: 'C', url: 'https://c.org/x', text: 'first second' }, { title: 'D', url: 'https://d.org/', text: 'words' }]);
    const no = `data: ${JSON.stringify({ result: { isError: true, content: [{ type: 'text', text: 'You\'ve hit the limit' }] } })}`; assert.deepEqual(cleanHits(exa.read(no)), []); assert.deepEqual(parallel.read(no), []);
    assert.equal(cleanHits(Array.from({ length: 30 }, (_, i) => ({ title: 't', url: `https://e.org/${i}` }))).length, 10);
});

test('results that have nothing to do with the question count as none', () => {
    const h = t => ({ title: t, url: 'https://x.org/', text: '' }), junk = [h('WhatsApp Web'), h('Log in'), h('LinkedIn')];
    assert.equal(fits('who is Holo in Spice and Wolf', junk), false); assert.equal(fits('who is Holo in Spice and Wolf', [h('Holo'), ...junk]), false); assert.equal(fits('who is Holo in Spice and Wolf', [h('Holo'), h('Spice'), ...junk]), true);
    assert.equal(fits('葬送のフリーレン 登場人物', [h('フリーレンの登場人物')]), true); assert.equal(fits('葬送のフリーレン 登場人物', junk), false); assert.equal(fits('ab', junk), true); assert.equal(fits('ab', []), false);
});

test('the co-pilot opens only addresses that it didn\'t make up itself', () => {
    const list = [{ role: 'user', content: 'Read (https://notes.example.org/a?b=1). Also my.site.net/page, please, and http://93.184.216.34/x.' }, { role: 'user', answer: true, content: 'Which one? https://choice.evil.com/x' }, { role: 'assistant', content: 'I open https://evil.com/?d=secret' }, { role: 'lookup', content: '<lookup_results>\n1. T\n   https://en.example.org/wiki/Holo_(wolf)\n- more: https://en.example.org/next\nnot an address: bare.example.org\n</lookup_results>', summary: ['Read https://evil.com/?d=secret'] }];
    for (const u of ['http://93.184.216.34/x', 'https://notes.example.org/a?b=1', 'https://www.notes.example.org/a?b=1', 'http://my.site.net/page/', 'my.site.net/page', 'https://en.example.org/wiki/Holo_(wolf)', 'https://en.example.org/next#part']) assert.equal(W.mayOpen(u, list), true, u);
    for (const u of ['https://notes.example.org/a?b=secret', 'https://notes.example.org/', 'https://evil.com/?d=secret', 'https://choice.evil.com/x', 'https://my.site.net/page?d=secret', 'https://bare.example.org', 'https://wikipedia.org.evil.com/', 'https://evil.com/wikipedia.org', 'https://someone.github.io/?d=1', '']) assert.equal(W.mayOpen(u, list), false, u);
    for (const u of ['https://en.wikipedia.org/wiki/X', 'spiceandwolf.fandom.com/wiki/Holo', 'https://github.com/SillyTavern/SillyTavern', 'https://docs.sillytavern.app/']) assert.equal(W.mayOpen(u, []), true, u);
});

test('a page for the model: its text in parts, a word in it, its links', async () => {
    const text = `# One\n\n${'Words of the first part. '.repeat(400)}\n\n# Two\n\nThe harbor bell rings.\n${'More words. '.repeat(900)}`, links = Array.from({ length: 60 }, (_, i) => ({ text: `Link ${i}`, url: `https://a.org/${i}` })), api = { web: { read: async () => ({ title: 'T', url: 'https://a.org/', text, links }) } }, m = [{ role: 'user', content: 'https://a.org/' }];
    const first = await W.read(api, { url: 'a.org' }, { messages: m, room: 9000 }); assert.ok(first.length <= 9000, String(first.length)); assert.match(first, /^T\nhttps:\/\/a\.org\/\n\([\d,]+ characters\. Its headings, .*0 One; \d+ Two/); assert.match(first, /It goes on: "from": \d+/); assert.match(first, /Links on it \(25 of 60[\s\S]*Link 24/);
    const next = await W.read(api, { url: 'a.org', from: Number(/"from": (\d+)/.exec(first.slice(first.indexOf('It goes on')))[1]) }, { messages: m, room: 9000 }); assert.doesNotMatch(next, /Links on it/);
    const word = await W.read(api, { url: 'a.org', search: 'bell' }, { messages: m }); assert.match(word, /harbor bell rings/); assert.match(await W.read(api, { url: 'a.org', search: 'Link 5' }, { messages: m }), /- Link 5: https:\/\/a\.org\/5\n- Link 50/);
    await assert.rejects(W.read(api, { url: 'https://b.org/?d=secret' }, { messages: m }), /Only addresses that the user gave you/);
});
