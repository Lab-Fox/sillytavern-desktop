// Card Image Fixer: what one does in the panel, with slow answers and other
// cards chosen in between. The real panel.js and main.cjs, no app, no network.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { world, makeRoot, sleep, net, FAKE_RESULTS, hashes } from './card-image-fixer-panel-kit.mjs';

const CARDS = { 'A.png': { broken: 1 }, 'B.png': { broken: 1 }, 'C.png': {}, 'D.png': { broken: 1 } };
const LINKS = { 'A.png': { broken: 1 }, 'K.png': { text: 'x ![a](https://dead.example/a.png) y ![b](https://dead.example/b.png)' } };
let n = 0;
const start = async (cards = CARDS, o = {}) => {
    const { root, chars } = makeRoot(`t${++n}`, cards);
    const w = world({ root, ...o });
    const p = o.closed ? null : w.openPanel();
    await sleep(120);
    net.length = 0;
    return { w, p, chars, root };
};
const until = async (fn, ms = 3000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (fn()) return true; await sleep(10); } return false; };
const shows = (p, name) => until(() => p.show().name === name && p.show().bar);
const pick = async p => { p.ids.fileInput.files = [{ name: 'x' }]; p.ids.fileInput.fire('change'); assert.ok(await until(() => p.show().crop), 'the crop window opens'); };

describe('Card Image Fixer: the panel', () => {
    test('right-click: panel closed, open, in another window, and on an older app', async () => {
        const a = await start(CARDS, { closed: true });
        a.w.rightClick('A.png');
        assert.ok(await until(() => a.w.panels.get(0)?.show().name === 'A'));
        assert.equal(a.w.panels.get(0).show().tab, 'tabAll');
        const b = await start();
        b.w.front = 1;
        b.w.rightClick('A.png');
        assert.ok(await until(() => b.w.panels.get(1)?.show().name === 'A'), 'the window in front shows it');
        const c = await start(CARDS, { closed: true, older: true });
        c.w.rightClick('A.png');
        assert.equal(c.w.toasts.length, 1);
        assert.ok(await shows(c.w.openPanel(), 'A'));
    });
    test('nothing is sent before Search', async () => {
        const { w, p } = await start();
        w.override.search = FAKE_RESULTS;
        const searches = () => p.sent.filter(([c]) => c === 'search').length;
        await p.ids.btnScan.click();
        w.rightClick('C.png');
        assert.ok(await shows(p, 'C'));
        p.ids.chipList.children[0]?.click();
        p.ids.styleSel.value = 'fantasy';
        p.ids.styleSel.fire('change');
        await sleep(40);
        assert.deepEqual([searches(), net.length], [0, 0]);
        await p.ids.btnSearch.click();
        assert.equal(searches(), 1);
        await p.ids.chipList.children[0].click();
        await sleep(20);
        assert.equal(searches(), 2, 'a keyword searches again');
        w.rightClick('A.png');
        assert.ok(await shows(p, 'A'));
        await sleep(30);
        assert.equal(searches(), 2, 'another card does not');
        assert.equal(p.show().tiles, 0);
    });
    test('a picture stays with the card it was picked for', async () => {
        const { w, p, chars } = await start();
        w.override.search = FAKE_RESULTS;
        await p.ids.btnScan.click();
        await p.ids.btnSearch.click();
        await sleep(60);
        w.delay['fetch-image'] = () => 80;
        p.ids.grid.children[0].click();
        await p.ids.btnSkip.click();
        assert.ok(await shows(p, 'B'));
        await sleep(200);
        assert.equal(p.show().crop, null, 'it does not open for the next card');
        assert.equal(w.uploads.length, 0);
        assert.ok(chars);
    });
    test('another card chosen while Apply runs', async () => {
        const { w, p, chars } = await start(CARDS, { pageMs: 100 });
        w.rightClick('A.png');
        assert.ok(await shows(p, 'A'));
        const before = hashes(chars);
        await pick(p);
        const applying = p.ids.btnApply.click();
        await sleep(30);
        w.rightClick('C.png');
        await applying;
        assert.ok(await shows(p, 'C'));
        await pick(p);
        assert.equal(p.show().crop, 'Crop for C');
        assert.notEqual(hashes(chars)['A.png'], before['A.png']);
        assert.equal(hashes(chars)['C.png'], before['C.png']);
    });
    test('a page of another SillyTavern never gets the picture', async () => {
        const { w, p, chars } = await start();
        w.rightClick('A.png');
        assert.ok(await shows(p, 'A'));
        const before = hashes(chars);
        const got = [];
        w.pageHook = async id => { const other = { url: 'http://127.0.0.1:8001/' }; got.push(await w.PH['job-pull'](other, id, 'x')); await w.PH['job-done'](other, id, { ok: true }, 'x'); };
        await pick(p);
        await p.ids.btnApply.click();
        await until(() => !p.ids.cropErr.hidden, 7000);
        assert.deepEqual(got, [{ claimed: false }]);
        assert.match(p.ids.cropErr.textContent, /Open your SillyTavern tab first/);
        assert.deepEqual(hashes(chars), before);
        assert.equal(p.show().undo, '0');
    });
    test('a read-only copy says OK and saves nothing: the next page gets the work', async () => {
        const { w, p, chars } = await start();
        w.rightClick('A.png');
        assert.ok(await shows(p, 'A'));
        const before = hashes(chars), real = w.runPage;
        let first = true;
        w.pageHook = async id => {
            if (!first) { w.pageHook = null; return real(`runJob("${id}")`); }
            first = false;
            const page = { url: 'http://127.0.0.1:8000/' };
            assert.equal((await w.PH['job-pull'](page, id, 'copy')).claimed, true);
            return w.PH['job-done'](page, id, { ok: true }, 'copy');
        };
        await pick(p);
        await p.ids.btnApply.click();
        assert.ok(await until(() => p.show().undo === '1'));
        assert.notEqual(hashes(chars)['A.png'], before['A.png']);
    });
    test('the list of broken cards: Apply, Skip, Undo, reopening, rescan', async () => {
        const { w, p } = await start();
        await p.ids.btnScan.click();
        assert.deepEqual([p.show().name, p.show().queue], ['A', '1 / 3']);
        await pick(p);
        await p.ids.btnApply.click();
        assert.equal(p.show().queue, '2 left');
        await p.ids.btnSkip.click();
        assert.ok(await shows(p, 'B'), 'the next one, not the one after it');
        await pick(p);
        await p.ids.btnApplyNext.click();
        assert.ok(await shows(p, 'D'));
        assert.match(p.show().notice || '', /^Updated "B"/, 'the message stays');
        w.panels.clear();
        const q = w.openPanel();
        assert.ok(await shows(q, 'D'), 'reopened: a card is chosen');
        assert.equal(q.show().search, true);
        await w.menu();
        await sleep(60);
        assert.equal(q.show().scanProg, null, 'no bar stays after a rescan');
        await pick(q);
        await q.ids.btnApply.click();
        assert.equal(q.show().empty, 'All cards look good');
        q.ids.btnUndo.click();
        await q.ids.undoItems.children[0].children[1].click();
        assert.ok(await shows(q, 'D'), 'undone: it is back in the list');
        assert.equal(q.show().search, true);
    });
    test('a card imported again is read again', async () => {
        const { w, p, chars } = await start();
        const good = fs.readFileSync(`${chars}/C.png`);
        fs.writeFileSync(`${chars}/N.png`, 'nothing useful');
        await p.ids.btnScan.click();
        w.rightClick('N.png');
        assert.ok(await until(() => /import the card again/.test(p.ids.curDetail.textContent)));
        assert.equal(p.show().search, false);
        fs.writeFileSync(`${chars}/N.png`, good);
        w.rightClick('N.png');
        assert.ok(await until(() => p.show().search));
        assert.doesNotMatch(p.ids.curDetail.textContent, /import the card again/);
    });
    test('a link fixed while the check runs does not come back', async () => {
        const { w, p } = await start(LINKS);
        await p.ids.btnScan.click();
        p.ids.tabLinks.click();
        p.ids.chkDeadOnly.checked = false;
        p.ids.chkDeadOnly.fire('change');
        const normal = globalThis.fetch;
        globalThis.fetch = async () => { await sleep(80); return new Response('x', { status: 404 }); };
        try {
            const checking = p.ids.btnCheckLinks.click();
            await sleep(20);
            const r = await w.H['fix-link']({ file: 'K.png', field: 'first_mes', oldUrl: 'https://dead.example/a.png', action: 'remove' });
            assert.equal(r.ok, true, r.error);
            await checking;
            const left = p.ids.linksList.textContent;
            assert.ok(left.includes('b.png') && !left.includes('a.png'), left);
        } finally { globalThis.fetch = normal; }
    });
    test('another SillyTavern: its own Undo list, and nothing of the old one stays', async () => {
        const { w, p, root } = await start();
        w.rightClick('A.png');
        assert.ok(await shows(p, 'A'));
        await pick(p);
        await p.ids.btnApply.click();
        assert.equal(p.show().undo, '1');
        const other = makeRoot(`t${++n}`, { 'A.png': {}, 'Z.png': {} });
        w.delay['select-card'] = () => 60;
        w.rightClick('B.png');
        await sleep(15);
        w.st.root = other.root;
        w.emit('profile-switched', {});
        await sleep(150);
        assert.deepEqual([p.show().undo, p.show().empty, p.show().search], ['0', 'Ready to scan', false]);
        w.st.root = root;
        w.emit('profile-switched', {});
        assert.ok(await until(() => p.show().undo === '1'), 'back again: it is still there');
    });
});
