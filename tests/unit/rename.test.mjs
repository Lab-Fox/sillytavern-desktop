// When SillyTavern's renaming of a card fails halfway (page/rename.js, Batch 42): whatever is left, no chat may be lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as N from '../../shared/cardname.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const CODE = fs.readFileSync(new URL('../../page/rename.js', import.meta.url), 'utf8').replace("await import('/script.js')", 'window.__S');
const J = JSON.stringify, folder = a => N.fileName(a.replace('.png', '')), chat = (...mes) => J([{ chat_metadata: {} }, ...mes.map(m => ({ mes: m }))]);

// cards: avatar -> { name, create_date }; chats: folder -> { file: text }; halfway(cards, chats): what the server did before it failed
function world({ cards, chats, halfway, fail = () => 0 }) {
    const toasts = [], log = [], menu = { selectedIndex: 3 }; let listen = null, dialogs = [];
    const list = () => Object.entries(cards).map(([avatar, c]) => ({ avatar, ...c, data: { name: c.name } }));
    const S = { characters: list(), this_chid: 0, getRequestHeaders: () => ({}), getCharacters: async () => { S.characters = list(); }, reloadCurrentChat: async () => log.push('reload') };
    const say = (v, status = 200) => new Response(typeof v === 'string' ? v : J(v), { status });
    const fetch = async (path, init) => {
        const b = JSON.parse(init?.body || '{}'), status = fail(path, b, log); if (status) return say('x', status);
        const f = b.avatar_url && folder(b.avatar_url);
        if (path === '/api/characters/rename') { halfway(cards, chats, b.new_name); return say('x', 500); }
        if (path === '/api/characters/all') return say(list());
        if (path === '/api/characters/chats') return say(chats[f] ? Object.keys(chats[f]).map(file_name => ({ file_name })) : { error: true });
        if (path === '/api/chats/get') { if (!chats[f]) { chats[f] = {}; return say({}); } return say(b.file_name ? chats[f][`${b.file_name}.jsonl`] ?? [] : {}); }
        if (path === '/api/characters/delete') { delete cards[b.avatar_url]; if (b.delete_chats) delete chats[f]; log.push(`delete ${b.avatar_url}${b.delete_chats ? ' and chats' : ''}`); return say('OK'); }
        if (path === '/api/characters/merge-attributes') { cards[b.avatar].name = b.name; return say('OK'); }
        return say('other');
    };
    const plainEl = () => ({ setAttribute() {}, dataset: {}, append() {}, addEventListener() {}, attachShadow: () => ({ append() {} }), remove() {} });
    const document = { addEventListener: (_t, fn) => { listen = fn; }, removeEventListener() {}, querySelector: () => menu, querySelectorAll: s => (s === 'dialog[open]' ? dialogs : []), body: { dataset: {} }, createElement: plainEl };
    const window = { __stDesktopPageKit: {}, __stDesktopCardName: N, fetch, __S: S, toastr: new Proxy({}, { get: (_t, kind) => text => toasts.push(`${kind}: ${text}`) }), SillyTavern: { getContext: () => S } };
    vm.runInContext(CODE, vm.createContext({ Tx, Nx, window, document, Response, setTimeout, clearTimeout, setInterval, clearInterval, console: { warn() {} }, JSON, Date }));
    const part = window.__stDesktopPageKit.rename();
    return {
        window, part, toasts, log, cards, chats, menu,
        async rename(avatar_url, new_name) {
            part.enable();
            listen({ target: { matches: () => true, selectedOptions: [{ id: 'renameCharButton' }] } });
            dialogs = [{ querySelector: () => ({ getClientRects: () => [1], value: 'x', after() {}, addEventListener() {} }), addEventListener() {} }];
            await new Promise(r => setTimeout(r, 60));
            const done = window.fetch('/api/characters/rename', { method: 'POST', body: J({ avatar_url, new_name }) }).then(async r => (await r.json()).avatar);
            const end = Date.now() + 3000; let got;
            done.then(a => { got = a; });
            while (!got && !toasts.some(t => /^(success|error)/.test(t)) && Date.now() < end) await new Promise(r => setTimeout(r, 10));
            await new Promise(r => setTimeout(r, 30));
            return got || 'mended';
        },
    };
}
const NOW = () => new Date().toISOString(), old = { name: 'Old', create_date: '2026-01-01T00:00:00Z' };
const copy = (cards, avatar, name) => { cards[avatar] = { name, create_date: NOW() }; };

test('the copying failed: the second card goes, the name changes in the first', async () => {
    const w = world({ cards: { 'Old.png': { ...old } }, chats: { Old: { 'a.jsonl': chat('1'), 'b.jsonl': chat('2') } }, halfway: (c, h, n) => { copy(c, 'New.png', n); h.New = { 'a.jsonl': chat('1') }; } });
    assert.equal(await w.rename('Old.png', 'New'), 'mended');
    assert.deepEqual([Object.keys(w.cards), w.cards['Old.png'].name, Object.keys(w.chats), Object.keys(w.chats.Old)], [['Old.png'], 'New', ['Old'], ['a.jsonl', 'b.jsonl']]);
    assert.match(w.toasts.join(), /Its chats are all there/);
    assert.equal(w.menu.selectedIndex, 0); // the same entry can be chosen again
});

test('written on meanwhile: the chat in use is never touched', async () => {
    const w = world({ cards: { 'Old.png': { ...old } }, chats: { Old: { 'a.jsonl': chat('1', 'edited') } }, halfway: (c, h, n) => { copy(c, 'New.png', n); h.New = { 'a.jsonl': chat('1', 'before') }; } });
    await w.rename('Old.png', 'New');
    assert.equal(w.chats.Old['a.jsonl'], chat('1', 'edited')); assert.equal(w.chats.New['a.jsonl'], chat('1', 'before')); // both stay, and it is said
    assert.match(w.toasts.join(), /second card, New\.png, was left behind/); assert.doesNotMatch(w.toasts.join(), /all there/);
    assert.ok(!w.log.some(l => l.startsWith('delete')));
});

test('the copy is whole, but the old folder lost some already: the new card is the one', async () => {
    const w = world({ cards: { 'Old.png': { ...old } }, chats: { Old: { 'a.jsonl': chat('1'), 'b.jsonl': chat('2') } }, halfway: (c, h, n) => { copy(c, 'New.png', n); h.New = { ...h.Old }; delete h.Old['a.jsonl']; } });
    assert.equal(await w.rename('Old.png', 'New'), 'New.png');
    assert.deepEqual([Object.keys(w.chats.New), Object.keys(w.chats.Old), w.log], [['a.jsonl', 'b.jsonl'], ['b.jsonl'], []]);
    assert.match(w.toasts.join(), /old card \(Old\.png\) is still in the list/);
});

test('only the old picture was held: its chats are in the new card, which is the one', async () => {
    const w = world({ cards: { 'Old.png': { ...old } }, chats: { Old: { 'a.jsonl': chat('1') } }, halfway: (c, h, n) => { copy(c, 'New.png', n); h.New = h.Old; delete h.Old; } });
    assert.equal(await w.rename('Old.png', 'New'), 'New.png');
    assert.deepEqual([Object.keys(w.cards), w.chats.New], [['New.png'], { 'a.jsonl': chat('1') }]);
});

test('a list that can\'t be read is no empty list', async () => {
    for (const which of ['New.png', 'Old.png']) {
        const w = world({ cards: { 'Old.png': { ...old } }, chats: { Old: { 'b.jsonl': chat('2') } }, halfway: (c, h, n) => { copy(c, 'New.png', n); h.New = { 'a.jsonl': chat('1'), 'b.jsonl': chat('2') }; }, fail: (path, b) => (path === '/api/characters/chats' && b.avatar_url === which ? 502 : 0) });
        await w.rename('Old.png', 'New');
        assert.deepEqual([w.log.filter(l => l.startsWith('delete')), Object.keys(w.chats.New), Object.keys(w.chats.Old)], [[], ['a.jsonl', 'b.jsonl'], ['b.jsonl']]);
        assert.match(w.toasts.join(), /left behind/);
    }
});

test('two card files that use one chat folder', async () => {
    const w = world({ cards: { 'Foo .png': { ...old } }, chats: { Foo: { 'a.jsonl': chat('1') } }, halfway: (c, _h, n) => copy(c, 'Foo.png', n) });
    await w.rename('Foo .png', 'Foo');
    assert.deepEqual([w.chats.Foo, Object.keys(w.cards), w.log.filter(l => l.startsWith('delete'))], [{ 'a.jsonl': chat('1') }, ['Foo .png'], ['delete Foo.png']]);
});

test('off and on again with another extension\'s wrapper in between', async () => {
    const w = world({ cards: { 'Old.png': { ...old } }, chats: {}, halfway: () => {} });
    w.part.enable();
    const ours = w.window.fetch; w.window.fetch = (...a) => ours(...a);
    w.part.disable(); w.part.enable(); w.part.disable(); w.part.enable();
    assert.equal(await (await w.window.fetch('/api/x', {})).text(), 'other');
});
