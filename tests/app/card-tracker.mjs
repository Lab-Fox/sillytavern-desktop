// Electron app test for Card Tracker add-on (Batch 3).
// Runs against a throwaway SillyTavern clone (ST_CLONE), isolated user data (ST_RUNS),
// and a local mock Chub.ai HTTP server on 127.0.0.1.
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const require = createRequire(import.meta.url);
const pngReader = require('../../addons/card-tracker/png.cjs');

const NAME = 'card-tracker-app';
const DATA = path.join(RUNS, NAME);
const ID = 'card-tracker';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/card-tracker');
const SHOT_DIR = path.join(RUNS, 'card-tracker');
const SHOT_DIFF = path.join(SHOT_DIR, 'panel-diff.png');
const SHOT_HIST = path.join(SHOT_DIR, 'panel-history.png');

const CHARS_DIR = path.join(CLONE, 'data', 'default-user', 'characters');
const HERO_FILE = 'ct_test_hero.png';
const UNLINKED_FILE = 'ct_test_unlinked.png';
const HERO_PATH = path.join(CHARS_DIR, HERO_FILE);
const UNLINKED_PATH = path.join(CHARS_DIR, UNLINKED_FILE);

if (fs.existsSync(HERO_PATH) || fs.existsSync(UNLINKED_PATH)) {
    throw new Error('Refusing to overwrite existing test card(s) in ST_CLONE.');
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
function makeCardPng(cardObj, rgb = [80, 120, 180]) {
    const w = 64, h = 64;
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 6;
    const stride = w * 4;
    const raw = Buffer.alloc((stride + 1) * h);
    for (let y = 0; y < h; y++) {
        const rs = y * (stride + 1);
        for (let x = 0; x < w; x++) {
            const p = rs + 1 + x * 4;
            raw[p] = rgb[0];
            raw[p + 1] = rgb[1];
            raw[p + 2] = rgb[2];
            raw[p + 3] = 255;
        }
    }
    const b64 = Buffer.from(JSON.stringify(cardObj), 'utf8').toString('base64');
    const textData = Buffer.concat([Buffer.from('chara\0', 'latin1'), Buffer.from(b64, 'latin1')]);
    return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('tEXt', textData), makeChunk('IEND', Buffer.alloc(0))]);
}

function readLocalFields(filePath) {
    const parsed = pngReader.readCardFromPngFile(filePath);
    if (!parsed.ok) throw new Error(parsed.error);
    return pngReader.extractCardFields(parsed.card);
}

function copyAddon() {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dest = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(ADDON_SRC, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(ADDON_SRC, d.name), path.join(dest, d.name));
    }
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: { [ID]: true },
    }));
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(250);
    }
    return r;
};

// Local mock Chub server
const NEW_AVATAR_PNG = makeCardPng({ spec: 'chara_card_v2', data: { name: 'Ignored' } }, [200, 90, 60]);
const mockServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/characters/testmaker/ct-hero') {
        const port = mockServer.address().port;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            node: {
                id: 9001,
                fullPath: 'testmaker/ct-hero',
                lastActivityAt: '2026-12-26T10:00:00Z',
                starCount: 120,
                nTokens: 450,
                max_res_url: `http://127.0.0.1:${port}/avatars/ct-hero-new.png`,
                topics: ['fantasy', 'knight', 'updated'],
                definition: {
                    name: 'CT Test Hero',
                    personality: 'Line 1: brave knight.\nLine 2: guards the northern pass.\nLine 3: updated lore sentence.',
                    tavern_personality: 'Loyal, calm',
                    scenario: 'Rainy mountain outpost.',
                    first_message: 'REMOTE greeting should stay blocked when pinned!',
                    example_dialogs: '',
                    description: 'Changelog v2: added northern pass lore.',
                    system_prompt: '',
                    post_history_instructions: '',
                    alternate_greetings: [],
                    extensions: { chub: { full_path: 'testmaker/ct-hero' } },
                },
            },
        }));
        return;
    }
    if (u.pathname === '/search') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            data: {
                nodes: [
                    { id: 9002, fullPath: 'testmaker/ct-manual-bot', name: 'CT Manual Bot', starCount: 77, nTokens: 300 },
                ],
            },
        }));
        return;
    }
    if (u.pathname === '/avatars/ct-hero-new.png') {
        // Newer than the card, so the add-on offers it.
        res.writeHead(200, { 'Content-Type': 'image/png', ETag: '"new"', 'Last-Modified': 'Sat, 26 Dec 2026 10:00:00 GMT' });
        res.end(req.method === 'HEAD' ? undefined : NEW_AVATAR_PNG);
        return;
    }
    res.writeHead(404);
    res.end('Not found');
});

await new Promise(r => mockServer.listen(0, '127.0.0.1', r));
const mockBase = `http://127.0.0.1:${mockServer.address().port}`;
process.env.ST_CARD_TRACKER_MOCK_BASE = mockBase;

fs.mkdirSync(CHARS_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

const ORIG_DESC = 'Line 1: brave knight.\nLine 2: guards the old bridge.';
const ORIG_FIRST_MES = 'LOCAL custom greeting — must stay pinned!';
const ORIG_NOTES = 'Changelog v1: initial release.';
const ORIG_TAGS = ['fantasy', 'legacy'];

fs.writeFileSync(HERO_PATH, makeCardPng({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    create_date: '2026-01-01T00:00:00.000Z',
    data: {
        name: 'CT Test Hero',
        description: ORIG_DESC,
        personality: 'Loyal, calm',
        scenario: 'Rainy mountain outpost.',
        first_mes: ORIG_FIRST_MES,
        mes_example: '',
        creator_notes: ORIG_NOTES,
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: [],
        tags: ORIG_TAGS,
        creator: 'testmaker',
        character_version: '1.0',
        extensions: { chub: { full_path: 'testmaker/ct-hero' } },
    },
}));

fs.writeFileSync(UNLINKED_PATH, makeCardPng({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
        name: 'CT Unlinked Bot',
        description: 'No source metadata.',
        tags: [],
        extensions: {},
    },
}, [120, 140, 100]));

copyAddon();

let app;
try {
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);

    const stPage = await app.page(':8123/');
    await until(() => stPage.ev(`Boolean(window.SillyTavern?.getContext?.()?.getRequestHeaders && window.__stCardTracker)`).catch(() => false), 25000);

    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    const P = await app.page(`${ID}/panel.html`);
    await until(() => P.ev(`document.readyState === 'complete' && Number(document.querySelector('#cntTracked')?.textContent) >= 1 && Number(document.querySelector('#cntUnlinked')?.textContent) >= 1`).catch(() => false), 15000);

    const counts1 = await P.ev(`({ tracked: Number(document.querySelector('#cntTracked').textContent), unlinked: Number(document.querySelector('#cntUnlinked').textContent) })`);
    check('Scan finds seeded linked and unlinked cards', counts1.tracked >= 1 && counts1.unlinked >= 1, JSON.stringify(counts1));

    // Check Updates against mock Chub server
    await P.ev(`document.querySelector('#btnCheckAll').click(); 'ok'`);
    const diffShown = await until(() => P.ev(`Boolean(document.querySelector('.card-row[data-avatar="${HERO_FILE}"] .diff-panel'))`).catch(() => false), 15000);
    check('Check Updates detects changes and opens diff panel', Boolean(diffShown));

    const hasFirstMes = await P.ev(`Boolean(document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="first_mes"]'))`);
    check('Diff shows first_mes change', Boolean(hasFirstMes));

    // The original isn't known: nothing is chosen by itself, "Take all of theirs" is one click
    check('nothing of the user is chosen away by itself', await P.ev(`!document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field]:checked')`));
    await P.ev(`document.querySelector('.card-row[data-avatar="${HERO_FILE}"] .btn-take-all').click(); 'ok'`);
    // Pin first_mes -> should uncheck it while leaving description, creator_notes, tags checked
    await P.ev(`(() => {
        const cb = document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="first_mes"]');
        const fieldBox = cb.closest('.diff-field');
        fieldBox.querySelector('button.pin').click();
        return 'ok';
    })()`);
    const pinnedOk = await until(() => P.ev(`(() => {
        const cb = document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="first_mes"]');
        const dcb = document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="description"]');
        return Boolean(cb && !cb.checked && dcb && dcb.checked);
    })()`).catch(() => false), 8000);
    check('Pinning first_mes unchecks it while keeping description checked', Boolean(pinnedOk));

    // Uncheck avatar if shown (already unchecked by default; verify)
    const avChecked = await P.ev(`Boolean(document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="avatar"]')?.checked)`);
    check('Avatar update stays unchecked by default', !avChecked);

    // Screenshot Diff Panel
    const s1 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_DIFF, Buffer.from(s1.result.data, 'base64'));
    check('panel-diff.png saved', fs.existsSync(SHOT_DIFF) && fs.statSync(SHOT_DIFF).size > 2000);

    // Apply Selected
    await P.ev(`document.querySelector('.card-row[data-avatar="${HERO_FILE}"] button.btn-apply').click(); 'ok'`);
    const histReady = await until(() => P.ev(`Number(document.querySelector('#cntHistory').textContent) === 1`).catch(() => false), 15000);
    check('Apply Selected saves pre-update snapshot in History', Boolean(histReady));

    const afterApply = readLocalFields(HERO_PATH);
    check('On-disk card updated description, creator_notes, and tags',
        afterApply.description.includes('northern pass') &&
        afterApply.creator_notes.includes('Changelog v2') &&
        afterApply.tags.includes('updated') &&
        !afterApply.tags.includes('legacy'),
        JSON.stringify({ descLen: afterApply.description.length, tags: afterApply.tags }));
    check('Pinned first_mes stayed 100% untouched on disk', afterApply.first_mes === ORIG_FIRST_MES, afterApply.first_mes);

    // Switch to History tab & capture screenshot
    await P.ev(`document.querySelector('#tabHistory').click(); 'ok'`);
    const histItemVisible = await until(() => P.ev(`document.querySelectorAll('#historyList .hist-item').length === 1`).catch(() => false), 8000);
    check('History tab displays saved snapshot', Boolean(histItemVisible));

    const s2 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_HIST, Buffer.from(s2.result.data, 'base64'));
    check('panel-history.png saved', fs.existsSync(SHOT_HIST) && fs.statSync(SHOT_HIST).size > 2000);

    // Click Undo -> verify exact restoration on disk
    await P.ev(`document.querySelector('#historyList .hist-item button').click(); 'ok'`);
    const undone = await until(() => P.ev(`Number(document.querySelector('#cntHistory').textContent) === 0`).catch(() => false), 15000);
    check('Undo consumes snapshot cleanly', Boolean(undone));

    const afterUndo = readLocalFields(HERO_PATH);
    check('Undo restored description, creator_notes, and tags to exact originals',
        afterUndo.description === ORIG_DESC &&
        afterUndo.creator_notes === ORIG_NOTES &&
        JSON.stringify(afterUndo.tags) === JSON.stringify(ORIG_TAGS) &&
        afterUndo.first_mes === ORIG_FIRST_MES,
        JSON.stringify({ desc: afterUndo.description, tags: afterUndo.tags }));

    // Optional Avatar Image update + Undo round-trip
    await P.ev(`document.querySelector('#tabUpdates').click(); 'ok'`);
    const avReady = await until(() => P.ev(`Boolean(document.querySelector('.card-row[data-avatar="${HERO_FILE}"] input[data-field="avatar"]'))`).catch(() => false), 8000);
    check('Avatar field available in diff after undo', Boolean(avReady));
    const cryptoMod = await import('crypto');
    const hashPng = p => cryptoMod.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    const hashBeforeAv = hashPng(HERO_PATH);
    await P.ev(`(() => {
        const row = document.querySelector('.card-row[data-avatar="${HERO_FILE}"]');
        for (const cb of row.querySelectorAll('input[type="checkbox"][data-field]')) {
            const want = cb.dataset.field === 'avatar';
            if (cb.checked !== want) cb.click();
        }
        row.querySelector('button.btn-apply').click();
        return 'ok';
    })()`);
    const avSnapReady = await until(() => P.ev(`Number(document.querySelector('#cntHistory').textContent) === 1`).catch(() => false), 15000);
    const hashAfterAv = hashPng(HERO_PATH);
    const fieldsAfterAv = readLocalFields(HERO_PATH);
    check('Avatar update changes PNG on disk while preserving card fields',
        Boolean(avSnapReady) && hashAfterAv !== hashBeforeAv && fieldsAfterAv.description === ORIG_DESC && fieldsAfterAv.first_mes === ORIG_FIRST_MES,
        JSON.stringify({ changed: hashAfterAv !== hashBeforeAv }));
    await P.ev(`document.querySelector('#tabHistory').click(); 'ok'`);
    const filterHiddenInHist = await P.ev(`document.querySelector('#filterInput').getClientRects().length === 0`);
    check('History tab hides card filter bar', Boolean(filterHiddenInHist));
    await until(() => P.ev(`document.querySelectorAll('#historyList .hist-item').length === 1`).catch(() => false), 8000);
    await P.ev(`document.querySelector('#historyList .hist-item button').click(); 'ok'`);
    const avUndone = await until(() => P.ev(`Number(document.querySelector('#cntHistory').textContent) === 0`).catch(() => false), 15000);
    const fieldsAfterAvUndo = readLocalFields(HERO_PATH);
    check('Avatar Undo consumes snapshot and keeps card fields intact',
        Boolean(avUndone) && fieldsAfterAvUndo.description === ORIG_DESC && fieldsAfterAvUndo.first_mes === ORIG_FIRST_MES, await P.ev(`document.querySelector('#noticeBar').textContent`));

    // Link unlinked card via mock Chub search
    await P.ev(`document.querySelector('#tabUnlinked').click(); 'ok'`);
    const unlinkedRowReady = await until(() => P.ev(`Boolean(document.querySelector('.card-row[data-avatar="${UNLINKED_FILE}"]'))`).catch(() => false), 8000);
    check('Unlinked tab shows ct_test_unlinked.png', Boolean(unlinkedRowReady));

    await P.ev(`[...document.querySelectorAll('.card-row[data-avatar="${UNLINKED_FILE}"] button')].find(b => b.textContent === 'Link').click(); 'ok'`);
    await until(() => P.ev(`!document.querySelector('#linkModal').hidden`).catch(() => false), 5000);
    await P.ev(`document.querySelector('#btnSearchChub').click(); 'ok'`);
    const srReady = await until(() => P.ev(`Boolean(document.querySelector('#searchResults button[data-full-path="testmaker/ct-manual-bot"]'))`).catch(() => false), 10000);
    check('Search Chub returns mock result', Boolean(srReady));

    await P.ev(`document.querySelector('#searchResults button[data-full-path="testmaker/ct-manual-bot"]').click(); 'ok'`);
    const movedToTracked = await until(() => P.ev(`document.querySelector('#linkModal').hidden && Number(document.querySelector('#cntTracked').textContent) >= ${counts1.tracked + 1}`).catch(() => false), 10000);
    check('Linking unlinked card moves it into Tracked', Boolean(movedToTracked));

    bar.close();
    P.close();
    stPage.close();
} finally {
    if (app) await app.quit().catch(() => {});
    mockServer.close();
    await sleep(600);
    for (const p of [HERO_PATH, UNLINKED_PATH]) {
        try { if (fs.existsSync(p)) fs.rmSync(p, { force: true }); } catch {}
    }
}

finish();
