// Card Image Fixer on damaged cards, undo out of order or after an edit, the text
// around a removed picture, and the right-click entry. Needs ST_CLONE (a
// throwaway SillyTavern) and ST_RUNS. Asks no other site for anything.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const require = createRequire(import.meta.url);
const png = require('../../addons/card-image-fixer/png.cjs');

const NAME = 'card-image-fixer-edge';
const DATA = path.join(RUNS, NAME);
const ID = 'card-image-fixer';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/card-image-fixer');
const SHOT_DIR = path.join(RUNS, 'card-image-fixer');

const CHARS_DIR = path.join(CLONE, 'data', 'default-user', 'characters');
const THUMB_DIR = path.join(CLONE, 'data', 'default-user', 'thumbnails', 'avatar');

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

const FILES = ['cifx_nodata.png', 'cifx_badpixels.png', 'cifx_jpeg.png', 'cifx_text.png'];
const F = n => path.join(CHARS_DIR, n);
for (const f of FILES) if (fs.existsSync(F(f))) throw new Error(`Already there: ${f}`);
const card = (name, o = {}) => ({ spec: 'chara_card_v2', spec_version: '2.0', data: { name, description: 'A knight.', personality: '', scenario: '', first_mes: 'Hello.', mes_example: '', creator_notes: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: '', character_version: '', extensions: {}, ...o } });
const U = 'https://example.invalid/';
const TEXT = `First line  \nSecond line\n\n\n\nThird\n![one](${U}one.png)\n![two](${U}one.png?v=2)\nEnd  `;
const pic = png.makeTestPng(128, 192, noisyPixel);
const good = wrapChara(pic, card('Cifx Text', { first_mes: TEXT }));
const whole = wrapChara(pic, card('Cifx Bad'));
const at = whole.indexOf('IDAT'), len = whole.readUInt32BE(at - 4);
const badPixels = Buffer.concat([whole.subarray(0, at - 4), makeChunk('IDAT', whole.subarray(at + 4, at + 4 + Math.floor(len / 3))), whole.subarray(at + 8 + len)]);
const b64 = png.makeTestPng(400, 600, noisyPixel).toString('base64');
const greeting = () => png.extractCardJson(fs.readFileSync(F(FILES[3]))).first_mes;

let app;
try {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    fs.writeFileSync(F(FILES[0]), whole.subarray(0, Math.floor(whole.length / 2)));
    fs.writeFileSync(F(FILES[1]), badPixels);
    fs.writeFileSync(F(FILES[2]), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]));
    fs.writeFileSync(F(FILES[3]), good);
    copyAddonToData();
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);
    const st = await app.page(':8123/');
    await until(() => st.ev(`Boolean(window.SillyTavern?.getContext?.()?.getRequestHeaders && window.__stCardImageFixer)`).catch(() => false), 25000);

    // 1. Right-click on a card's picture, with no panel open and nothing scanned.
    await app.main.ev(`(() => { const { Menu, BaseWindow } = require('electron'); Menu.buildFromTemplate = items => ({ items, popup() { globalThis.__cifMenu = items; }, closePopup() {} }); BaseWindow.getAllWindows().forEach(w => { if (w.contentView?.children?.length) { w.show(); w.focus(); } }); return 1; })()`);
    const rightClick = async file => {
        await st.ev(`(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.querySelector('#cifx-pic')?.remove(); const i = document.createElement('img'); i.id = 'cifx-pic'; i.src = '/thumbnail?type=avatar&file=${file}'; i.style.cssText = 'position:fixed;left:300px;top:300px;width:90px;height:90px;z-index:2147483647'; document.body.append(i); return 1; })()`);
        await sleep(500);
        for (const type of ['mousePressed', 'mouseReleased']) await st.send('Input.dispatchMouseEvent', { type, x: 340, y: 340, button: 'right', clickCount: 1 });
        const there = await until(() => app.main.ev(`Boolean(globalThis.__cifMenu?.find(i => i.label?.startsWith('Find image for this card')))`), 5000);
        if (!there) console.log('  menu:', await app.main.ev(`(globalThis.__cifMenu || []).map(i => i.label || i.type || i.role)`), await st.ev(`(() => { const e = document.elementFromPoint(340, 340); return [e?.tagName, e?.id, innerWidth, innerHeight]; })()`));
        if (there) await app.main.ev(`(() => { const m = globalThis.__cifMenu; globalThis.__cifMenu = null; m.find(i => i.label?.startsWith('Find image for this card')).click(); return 1; })()`);
        await st.ev(`(() => { document.querySelector('#cifx-pic')?.remove(); return 1; })()`);
        return there;
    };
    check('the right-click menu has the entry', await rightClick(FILES[3]));
    const P = await app.page(`${ID}/panel.html`);
    const shows = name => until(() => P.ev(`document.querySelector('#curCardName')?.textContent === '${name}' && !document.querySelector('#cardBar').hidden`).catch(() => false), 10000);
    check('it opens the panel at that card, without a scan', await shows('Cifx Text') && await P.ev(`document.querySelector('#statusLine').textContent === 'Not scanned yet'`));
    check('nothing is searched by itself', await P.ev(`document.querySelector('#searchStatus').textContent.startsWith('Press Search')`));
    await rightClick(FILES[1]);
    check('with the panel open it goes to the next card', await shows('Cifx Bad'));

    // 2. Damaged cards
    const call = (n, a) => P.ev(`await window.desktopPanel.invoke(${JSON.stringify(n)}, ${JSON.stringify(a || {})})`);
    const s = await call('scan', { force: true });
    const seen = f => s.allCards.find(c => c.file === f);
    check('damaged cards are found', FILES.slice(0, 3).every(f => seen(f)?.broken) && !seen(FILES[3]).broken);
    for (const f of [FILES[0], FILES[2]]) {
        const r = await call('apply-avatar', { file: f, pngBase64: b64, meta: {} });
        check(`${f}: says why a picture can't help`, !r.ok && /import the card again/.test(r.error), r.error);
    }
    await P.ev(`document.querySelector('#btnScan').click(); 'ok'`);
    await until(() => P.ev(`!document.querySelector('#btnScan').disabled && document.querySelector('#cardPicker').options.length >= 4`), 15000);
    await P.ev(`(() => { document.querySelector('#tabAll').click(); const e = document.querySelector('#cardPicker'); e.value = '${FILES[0]}'; e.dispatchEvent(new Event('change')); return 1; })()`);
    check('the panel says it too, and offers no search', await until(() => P.ev(`/import the card again/.test(document.querySelector('#curDetail').textContent) && document.querySelector('#queryBox').hidden`), 5000));
    const shot = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, 'edge-nodata.png'), Buffer.from(shot.result.data, 'base64'));
    const fixed = await call('apply-avatar', { file: FILES[1], pngBase64: b64, meta: {} });
    check('damaged pixels with readable text get a new picture', fixed.ok && fixed.item.reason === 'ok', fixed.error);

    // 3. Only the picture leaves the text
    const a = await call('fix-link', { file: FILES[3], field: 'first_mes', oldUrl: `${U}one.png`, action: 'remove' });
    check('removing a picture leaves the other text alone', a.ok && greeting() === TEXT.replace(`![one](${U}one.png)\n`, ''), JSON.stringify(greeting()));
    const b = await call('fix-link', { file: FILES[3], field: 'first_mes', oldUrl: `${U}one.png?v=2`, action: 'replace', newUrl: 'https://example.org/a (1).png' });
    check('a new address is written so that it works in Markdown', b.ok && greeting().includes('![two](https://example.org/a%20%281%29.png)'), JSON.stringify(greeting()));

    // 4. Undo
    const older = await call('undo-avatar', { changeId: a.changeId });
    check('undoing the older one first says what to do', !older.ok && /newer change.*first/.test(older.error), older.error);
    const u2 = await call('undo-avatar', { changeId: b.changeId }), u1 = await call('undo-avatar', { changeId: a.changeId });
    check('newest first brings the card back, byte for byte', u2.ok && u1.ok && fs.readFileSync(F(FILES[3])).equals(good), JSON.stringify([u2.error, u1.error]));
    const n = await call('apply-avatar', { file: FILES[3], pngBase64: b64, meta: {} });
    const status = await st.ev(`await (async () => (await fetch('/api/characters/merge-attributes', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar: '${FILES[3]}', data: { creator_notes: 'edited later' } }) })).status)()`);
    const late = await call('undo-avatar', { changeId: n.changeId });
    check('undo after a later edit keeps the edit and says so', status === 200 && !late.ok && /edited after/.test(late.error) && png.extractCardJson(fs.readFileSync(F(FILES[3]))).creator_notes === 'edited later', late.error);
    check('the panel fits its width', await P.ev(`document.documentElement.scrollWidth <= innerWidth`));
    bar.close(); P.close(); st.close();
} finally {
    if (app) await app.quit().catch(() => {});
    await sleep(600);
    for (const f of FILES) for (const d of [CHARS_DIR, THUMB_DIR]) fs.rmSync(path.join(d, f), { force: true });
}

finish();
