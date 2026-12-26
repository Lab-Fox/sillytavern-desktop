// Electron app test for the Card Image Fixer add-on (Batch 3).
// Runs against a throwaway SillyTavern clone (ST_CLONE) and isolated user data (ST_RUNS).
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const require = createRequire(import.meta.url);
const png = require('../../addons/card-image-fixer/png.cjs');
const scanner = require('../../addons/card-image-fixer/scanner.cjs');
const mainAddon = require('../../addons/card-image-fixer/main.cjs');

const NAME = 'card-image-fixer-app';
const DATA = path.join(RUNS, NAME);
const ID = 'card-image-fixer';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/card-image-fixer');
const SHOT_DIR = path.join(RUNS, 'card-image-fixer');
const SHOT_PATH = path.join(SHOT_DIR, 'panel-shot.png');
const LINKS_SHOT_PATH = path.join(SHOT_DIR, 'links-shot.png');

const CHARS_DIR = path.join(CLONE, 'data', 'default-user', 'characters');
const THUMB_DIR = path.join(CLONE, 'data', 'default-user', 'thumbnails', 'avatar');
const TEST_BROKEN_FILE = 'cif_test_broken.png';
const TEST_OK_FILE = 'cif_test_ok.png';
const TEST_BROKEN_PATH = path.join(CHARS_DIR, TEST_BROKEN_FILE);
const TEST_OK_PATH = path.join(CHARS_DIR, TEST_OK_FILE);

if (fs.existsSync(TEST_BROKEN_PATH) || fs.existsSync(TEST_OK_PATH)) {
    throw new Error('Refusing to overwrite existing test card files in ST_CLONE.');
}

function sha256(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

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

function wrapChara(pngBuf, cardObj) {
    const iendIdx = pngBuf.length - 12;
    const b64 = Buffer.from(JSON.stringify(cardObj), 'utf8').toString('base64');
    const data = Buffer.concat([Buffer.from('chara', 'latin1'), Buffer.from([0]), Buffer.from(b64, 'latin1')]);
    return Buffer.concat([pngBuf.subarray(0, iendIdx), makeChunk('tEXt', data), pngBuf.subarray(iendIdx)]);
}

function noisyPixel(x, y, w, h) {
    const n = ((x * 41 + y * 83 + ((x * y) % 59)) * 13) & 0xff;
    return [
        Math.round((x / w) * 180 + (n % 70)),
        Math.round((y / h) * 180 + ((n >> 2) % 70)),
        Math.round((((x + y) / (w + h)) * 160) + ((n >> 3) % 80)),
        255,
    ];
}

function copyAddonToData() {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dest = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(ADDON_SRC, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(ADDON_SRC, d.name), path.join(dest, d.name));
    }
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        desktopExtensions: { [ID]: true },
    }));
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(300);
    }
    return r;
};

const cleanupClone = () => {
    for (const p of [
        TEST_BROKEN_PATH,
        TEST_OK_PATH,
        path.join(THUMB_DIR, TEST_BROKEN_FILE),
        path.join(THUMB_DIR, TEST_OK_FILE),
    ]) {
        try { if (fs.existsSync(p)) fs.rmSync(p, { force: true }); } catch {}
    }
};

// Seed 2 synthetic cards into the throwaway clone
const ai4Buf = fs.readFileSync(path.join(CLONE, 'public', 'img', 'ai4.png'));
const brokenCardBuf = wrapChara(ai4Buf, {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
        name: 'Lyra Test',
        tags: [],
        description: 'Gender: Female\nAppearance: She has long silver hair and red eyes. She wears a witch hat.',
        personality: '',
        scenario: '',
        first_mes: 'Hello from Lyra Test.',
        mes_example: '',
        creator_notes: '',
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: [],
        creator: '',
        character_version: '',
        extensions: {},
    },
});
const DEAD_LINK_URL = 'https://example.invalid/dead-castle.png';
const FIXED_LINK_URL = 'https://safebooru.org/sample-fixed.png';
const okCardBuf = wrapChara(png.makeTestPng(128, 192, noisyPixel), {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
        name: 'Kael Test',
        description: 'A knight in shining armor.',
        personality: '',
        scenario: '',
        first_mes: `Ready for adventure.\n\n![Moonlit Castle](${DEAD_LINK_URL})`,
        mes_example: '',
        creator_notes: '',
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: [],
        tags: [],
        creator: '',
        character_version: '',
        extensions: {},
    },
});
const origBrokenSha = sha256(brokenCardBuf);
const origOkSha = sha256(okCardBuf);
fs.mkdirSync(CHARS_DIR, { recursive: true });
fs.writeFileSync(TEST_BROKEN_PATH, brokenCardBuf);
fs.writeFileSync(TEST_OK_PATH, okCardBuf);
fs.mkdirSync(SHOT_DIR, { recursive: true });

// Replacement colorful image for crop/apply test
const replacementPngBuf = png.makeTestPng(200, 300, (x, y, w, h) => [
    Math.round(50 + (x / w) * 190),
    Math.round(220 - (y / h) * 150),
    Math.round(120 + ((x + y) / (w + h)) * 120),
    255,
]);
const replacementB64 = replacementPngBuf.toString('base64');

copyAddonToData();

let app;
try {
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);

    // Wait for ST page to finish loading (matches http://127.0.0.1:8123/ or http://localhost:8123/)
    const stPage = await app.page(':8123/');
    await until(() => stPage.ev(`Boolean(window.SillyTavern?.getContext?.()?.getRequestHeaders && window.__stCardImageFixer)`).catch(() => false), 25000);

    // Open Card Image Fixer side panel
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    const P = await app.page(`${ID}/panel.html`);
    const panelErrors = [];
    P.on?.('Runtime.exceptionThrown', ev => panelErrors.push(ev.exceptionDetails?.text || 'exception'));
    await until(() => P.ev(`document.readyState === 'complete' && Boolean(window.desktopPanel) && Boolean(document.querySelector('#btnScan'))`).catch(() => false), 15000);

    // 1. Verify context menu URL helper
    check('parseAvatarFromUrl parses thumbnail & character URLs',
        mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/thumbnail?type=avatar&file=Lyra%20Test.png') === 'Lyra Test.png'
        && mainAddon.parseAvatarFromUrl('http://127.0.0.1:8123/characters/Lyra%20Test.png') === 'Lyra Test.png');

    // 2. Click Scan and wait for broken card detection
    await P.ev(`document.querySelector('#btnScan').click(); 'ok'`);
    const scanDone = await until(() => P.ev(`!document.querySelector('#btnScan').disabled && document.querySelector('#statusLine').textContent.includes('/')`).catch(() => false), 30000);
    check('scan completes', Boolean(scanDone));

    // Switch to Broken queue and make sure our test card is visible / selected
    const statusText = await P.ev(`document.querySelector('#statusLine').textContent`);
    check('scan finds at least 1 broken card', /[1-9]\d*\s+broken/.test(statusText), statusText);

    // Select our specific synthetic broken card via the Any card picker so extra clone cards don't interfere
    await P.ev(`document.querySelector('#tabAll').click(); 'ok'`);
    await sleep(200);
    await P.ev(`(() => {
        const sel = document.querySelector('#cardPicker');
        sel.value = ${JSON.stringify(TEST_BROKEN_FILE)};
        sel.dispatchEvent(new Event('change'));
        return sel.value;
    })()`);
    const chipsReady = await until(() => P.ev(`document.querySelectorAll('#chipList .chip.active').length >= 3 && document.querySelector('#curCardName').textContent === 'Lyra Test'`).catch(() => false), 10000);
    check('Lyra Test selected with placeholder badge', Boolean(chipsReady));

    const chipLabels = await P.ev(`[...document.querySelectorAll('#chipList .chip.active')].map(b => b.textContent)`);
    check('anime OC chips extracted with empty tags',
        chipLabels.includes('1girl') && chipLabels.includes('silver hair') && chipLabels.includes('red eyes') && chipLabels.includes('witch'),
        JSON.stringify(chipLabels));

    const reasonText = await P.ev(`document.querySelector('#curReasonBadge').textContent`);
    check('reason badge reports Placeholder', reasonText === 'Placeholder', reasonText);

    // Nothing goes to other sites before Search is pressed
    await sleep(1200);
    check('choosing a card sends nothing', await P.ev(`document.querySelector('#searchStatus').textContent.startsWith('Press Search') && document.querySelectorAll('#grid .tile').length === 0`));
    await P.ev(`document.querySelector('#btnSearch').click(); 'ok'`);

    // Wait briefly for online search results or status to render cleanly before screenshot
    await until(() => P.ev(`!document.querySelector('#searchStatus').textContent.startsWith('Searching')`).catch(() => false), 15000);
    await sleep(800);

    // Save cropped side-panel screenshot (synthetic test card only!)
    const shotRes = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_PATH, Buffer.from(shotRes.result.data, 'base64'));
    check('panel screenshot saved', fs.existsSync(SHOT_PATH) && fs.statSync(SHOT_PATH).size > 2000);

    // 3. Load synthetic replacement image through the real #fileInput change handler
    await P.ev(`(() => {
        const b64 = ${JSON.stringify(replacementB64)};
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'replacement.png', { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const inp = document.querySelector('#fileInput');
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change'));
        return 'ok';
    })()`);
    const cropOpen = await until(() => P.ev(`!document.querySelector('#cropModal').hidden`).catch(() => false), 8000);
    check('crop modal opens from file input', Boolean(cropOpen));

    // Apply cropped image
    await P.ev(`document.querySelector('#btnApply').click(); 'ok'`);
    const applied = await until(() => P.ev(`document.querySelector('#cropModal').hidden && Number(document.querySelector('#undoCount').textContent) >= 1`).catch(() => false), 20000);
    const cropErr = await P.ev(`document.querySelector('#cropErr').textContent || document.querySelector('#noticeBar').textContent`);
    check('apply avatar succeeds & populates Undo', Boolean(applied), cropErr);

    const newBuf = fs.readFileSync(TEST_BROKEN_PATH);
    check('avatar PNG bytes changed on disk', sha256(newBuf) !== origBrokenSha);
    const placeholders = scanner.loadPlaceholders(CLONE);
    const newStatus = scanner.classifyImageStatus(newBuf, placeholders);
    check('replaced avatar now classifies as ok', newStatus.broken === false && newStatus.reason === 'ok', JSON.stringify(newStatus));
    const newCard = png.extractCardJson(newBuf);
    check('card metadata preserved after edit-avatar',
        newCard.ok && newCard.name === 'Lyra Test' && newCard.first_mes === 'Hello from Lyra Test.' && newCard.description.includes('silver hair'),
        JSON.stringify({ ok: newCard.ok, name: newCard.name, first_mes: newCard.first_mes }));

    // 4. Undo restores byte-identical original file
    await P.ev(`document.querySelector('#btnUndo').click(); 'ok'`);
    await until(() => P.ev(`document.querySelectorAll('#undoItems .undo-item button').length >= 1`).catch(() => false), 5000);
    await P.ev(`document.querySelector('#undoItems .undo-item button').click(); 'ok'`);
    const undone = await until(() => P.ev(`Number(document.querySelector('#undoCount').textContent) === 0`).catch(() => false), 15000);
    check('undo completes in UI', Boolean(undone));
    const restoredBuf = fs.readFileSync(TEST_BROKEN_PATH);
    check('undo restored byte-identical SHA-256', sha256(restoredBuf) === origBrokenSha);

    // 5. Ignore & Unignore
    await P.ev(`document.querySelector('#btnUndoClose').click(); 'ok'`);
    await P.ev(`document.querySelector('#btnIgnore').click(); 'ok'`);
    const ignoredDone = await until(() => P.ev(`document.querySelector('#btnIgnore').textContent === 'Unignore' && document.querySelector('#statusLine').textContent.includes('ignored')`).catch(() => false), 8000);
    check('ignore removes card from broken queue', Boolean(ignoredDone));
    await P.ev(`document.querySelector('#btnIgnore').click(); 'ok'`);
    const unignoredDone = await until(() => P.ev(`document.querySelector('#btnIgnore').textContent === 'Ignore'`).catch(() => false), 8000);
    check('unignore restores card to broken queue', Boolean(unignoredDone));

    // 6. Links tab: probe dead link, Replace + Undo, Remove + Undo
    const linksBadge = Number(await P.ev(`document.querySelector('#linksCount').textContent`));
    check('links badge counts Kael Test card', linksBadge >= 1, String(linksBadge));
    await P.ev(`document.querySelector('#tabLinks').click(); 'ok'`);
    await P.ev(`document.querySelector('#btnCheckLinks').click(); 'ok'`);
    const probed = await until(() => P.ev(`!document.querySelector('#btnCheckLinks').disabled && document.querySelector('.link-row') !== null`).catch(() => false), 20000);
    check('links check detects dead example.invalid URL', Boolean(probed));

    const linksText = await P.ev(`document.querySelector('#linksList').textContent`);
    check('links list displays Kael Test dead link', linksText.includes('Kael Test') && linksText.includes('dead-castle.png'), linksText.slice(0, 120));

    // Capture links tab screenshot (synthetic card only!)
    const linksShot = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(LINKS_SHOT_PATH, Buffer.from(linksShot.result.data, 'base64'));
    check('links screenshot saved', fs.existsSync(LINKS_SHOT_PATH) && fs.statSync(LINKS_SHOT_PATH).size > 2000);

    // Replace dead link URL
    await P.ev(`(() => {
        const card = [...document.querySelectorAll('.link-card')].find(c => c.dataset.file === ${JSON.stringify(TEST_OK_FILE)});
        const row = [...card.querySelectorAll('.link-row')].find(r => r.dataset.url === ${JSON.stringify(DEAD_LINK_URL)});
        [...row.querySelectorAll('.link-actions button')].find(b => b.textContent.startsWith('Replace')).click();
        const inp = row.querySelector('.link-replace-box input');
        inp.value = ${JSON.stringify(FIXED_LINK_URL)};
        row.querySelector('.link-replace-box button.primary').click();
        return 'ok';
    })()`);
    const replacedLink = await until(() => P.ev(`Number(document.querySelector('#undoCount').textContent) >= 1`).catch(() => false), 15000);
    const repNotice = await P.ev(`document.querySelector('#noticeBar').textContent`);
    check('replace link completes & populates Undo', Boolean(replacedLink), repNotice);
    const okAfterReplace = png.extractCardJson(fs.readFileSync(TEST_OK_PATH));
    check('card on disk has replaced URL and dropped dead URL',
        okAfterReplace.ok && okAfterReplace.first_mes.includes(FIXED_LINK_URL) && !okAfterReplace.first_mes.includes(DEAD_LINK_URL),
        okAfterReplace.first_mes);

    // Undo link replacement -> byte-identical restore
    if (replacedLink) {
        await P.ev(`document.querySelector('#btnUndo').click(); 'ok'`);
        await until(() => P.ev(`document.querySelectorAll('#undoItems .undo-item button').length >= 1`).catch(() => false), 5000);
        await P.ev(`document.querySelector('#undoItems .undo-item button').click(); 'ok'`);
        await until(() => P.ev(`Number(document.querySelector('#undoCount').textContent) === 0`).catch(() => false), 15000);
        check('undo link replace restores byte-identical SHA-256', sha256(fs.readFileSync(TEST_OK_PATH)) === origOkSha);
        await P.ev(`document.querySelector('#btnUndoClose').click(); 'ok'`);
    }

    // Remove dead link tag cleanly
    await P.ev(`document.querySelector('#chkDeadOnly').checked = false; document.querySelector('#chkDeadOnly').dispatchEvent(new Event('change')); 'ok'`);
    await until(() => P.ev(`[...document.querySelectorAll('.link-card')].some(c => c.dataset.file === ${JSON.stringify(TEST_OK_FILE)})`).catch(() => false), 5000);
    await P.ev(`(() => {
        const card = [...document.querySelectorAll('.link-card')].find(c => c.dataset.file === ${JSON.stringify(TEST_OK_FILE)});
        const row = [...card.querySelectorAll('.link-row')].find(r => r.dataset.url === ${JSON.stringify(DEAD_LINK_URL)});
        [...row.querySelectorAll('.link-actions button')].find(b => b.textContent === 'Remove').click();
        return 'ok';
    })()`);
    const removedLink = await until(() => P.ev(`Number(document.querySelector('#undoCount').textContent) >= 1`).catch(() => false), 15000);
    const rmNotice = await P.ev(`document.querySelector('#noticeBar').textContent`);
    check('remove link completes & populates Undo', Boolean(removedLink), rmNotice);
    const okAfterRemove = png.extractCardJson(fs.readFileSync(TEST_OK_PATH));
    check('dead markdown image tag removed while preserving greeting text',
        okAfterRemove.ok && okAfterRemove.first_mes.includes('Ready for adventure.') && !okAfterRemove.first_mes.includes('Moonlit Castle') && !okAfterRemove.first_mes.includes(DEAD_LINK_URL),
        okAfterRemove.first_mes);

    // Undo link removal -> byte-identical restore
    if (removedLink) {
        await P.ev(`document.querySelector('#btnUndo').click(); 'ok'`);
        await until(() => P.ev(`document.querySelectorAll('#undoItems .undo-item button').length >= 1`).catch(() => false), 5000);
        await P.ev(`document.querySelector('#undoItems .undo-item button').click(); 'ok'`);
        await until(() => P.ev(`Number(document.querySelector('#undoCount').textContent) === 0`).catch(() => false), 15000);
        check('undo link remove restores byte-identical SHA-256', sha256(fs.readFileSync(TEST_OK_PATH)) === origOkSha);
    }

    check('zero panel runtime exceptions', panelErrors.length === 0, JSON.stringify(panelErrors));

    bar.close();
    P.close();
    stPage.close();
} finally {
    if (app) await app.quit().catch(() => {});
    await sleep(600);
    cleanupClone();
}

finish();
