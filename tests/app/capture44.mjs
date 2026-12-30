// Batch 44 app test: F8 screen capture everywhere (SillyTavern, side panel, dialogs, launcher),
// draw tools (Pen, Arrow, Box, Text, Hide, Undo), irreversible Hide redaction pixel proof,
// multi-area notes (+ area), Copy picture, Note it, 150% scale, and recorder-report.mjs.
//   node tests/app/capture44.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE); // (settings and chats as they were: other suites run on this copy)

const NAME = 'capture44-app';
const DATA = path.join(RUNS, NAME);
const REC_DIR = path.join(DATA, 'recorder');
const PIC_DIR = path.join(REC_DIR, 'pictures');
const SHOT_DIR = path.join(RUNS, 'b44');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
const PANEL_ID = 'cap44-panel';

function makeDummyPanelAddon() {
    const dir = path.join(DATA, 'extensions', PANEL_ID);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
        name: 'Capture Test Panel',
        version: '1.0.0',
        main: 'main.cjs',
        sidepanel: 'panel.html',
        icon: 'fa-solid fa-camera',
    }));
    fs.writeFileSync(path.join(dir, 'main.cjs'), 'module.exports = { activate() {}, deactivate() {} };');
    fs.writeFileSync(path.join(dir, 'panel.html'), '<!doctype html><html><body style="margin:0;padding:16px;background:#1e2330;color:#eef;font:14px sans-serif"><h3>Side Panel Open</h3><p>Capture me too!</p></body></html>');
}

const until = async (fn, ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try { const v = await fn(); if (v) return v; } catch { /* retry */ }
        await sleep(100);
    }
    return false;
};

// Send real Electron keyboard events so shell.js / sidepanel.js / launcherWin before-input-event hooks run identically to a Windows keypress.
const pressF8Main = async (match) => a.main.ev(`(() => {
    const { webContents } = require('electron');
    const wc = webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().includes(${JSON.stringify(match)}));
    if (!wc) return false;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'F8' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'F8' });
    return true;
})()`);
const pressF8 = () => pressF8Main('localhost:8123');
const pressKey = async (page, key, code, vk) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
        await page.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
    }
};
const dragOn = async (page, x0, y0, x1, y1, steps = 5) => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0, button: 'none' });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
        await page.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: x0 + ((x1 - x0) * i) / steps,
            y: y0 + ((y1 - y0) * i) / steps,
            button: 'left',
            buttons: 1,
        });
    }
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(180);
};

const notesOf = () => {
    if (!fs.existsSync(REC_DIR)) return [];
    return fs.readdirSync(REC_DIR)
        .filter(f => f.endsWith('.jsonl'))
        .flatMap(f => fs.readFileSync(path.join(REC_DIR, f), 'utf8').split('\n').filter(Boolean))
        .map(l => JSON.parse(l))
        .filter(n => n.k === 'mark');
};

// Count bright magenta (#ff00ff) secret pixels in a PNG data URL using a browser canvas inside page C.
const countSecretMagenta = async (page, pngDataUrl) => page.ev(`await (async () => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = ${JSON.stringify(pngDataUrl)}; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let count = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] < 25 && d[i + 2] > 235) count++;
    return { width: c.width, height: c.height, magenta: count };
})()`);

let a, P, bar;
const waitCap = async () => {
    const ok = await until(async () => (await a.list()).find(t => t.url.endsWith('capture.html')), 12000);
    if (!ok) return null;
    const C = await a.page('capture.html', 20);
    const ready = await until(() => C.ev(`typeof window.__stCaptureState === 'function' && window.__stCaptureState().size?.[0] > 0`), 8000);
    if (!ready) {
        const diag = await C.ev(`({ href: location.href, hasApi: !!window.desktopCapture, ready: document.readyState, bodyLen: document.body.innerHTML.length })`).catch(e => String(e));
        console.log('DIAG capture.html not ready:', JSON.stringify(diag));
    }
    return C;
};

try {
    process.env.ST_DESKTOP_RECORDER = '1';
    fs.rmSync(DATA, { recursive: true, force: true });
    fs.mkdirSync(DATA, { recursive: true });
    makeDummyPanelAddon();
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        recorder: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: { [PANEL_ID]: true },
    }));

    a = await launch({ name: NAME, keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    bar = await a.page('stbar.html', 60);
    const ready = await until(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.recorder?.isOn?.()`), 60000);
    check('page and recorder ready', !!ready);

    // Open side panel beside SillyTavern so capture covers BOTH views.
    await bar.ev(`document.querySelector('#btnPanel').click(); 'ok'`);
    const panelOpen = await until(async () => (await a.list()).find(t => t.url.includes(PANEL_ID)), 12000);
    check('side panel opened', !!panelOpen);
    await sleep(300);

    // Paint a bright magenta secret rectangle on the SillyTavern page to verify irreversible Hide redaction!
    await P.ev(`(() => {
        const s = document.createElement('div');
        s.id = 'b44-secret';
        s.style.cssText = 'position:fixed;left:220px;top:160px;width:200px;height:70px;background:#ff00ff;z-index:999999;';
        document.body.append(s);
        return 'ok';
    })()`);
    await sleep(250);

    // 1. F8 on SillyTavern window -> drag area -> draw Pen, Arrow, Box, Text, Hide -> Undo -> re-Hide -> + area -> Copy picture -> Note it
    await pressF8Main('localhost:8123');
    let C = await waitCap();
    check('F8 opens capture overlay over SillyTavern + side panel', !!C && (await C.ev(`window.__stCaptureState().phase`)) === 'select');

    // Drag area covering the secret magenta box
    await dragOn(C, 120, 80, 620, 400);
    const editSt = await C.ev(`window.__stCaptureState()`);
    check('dragging selects area and enters edit phase', editSt.phase === 'edit' && editSt.areas === 1 && editSt.canNote === true, JSON.stringify(editSt));

    const canvasRect = await C.ev(`(() => { const r = document.querySelector('#editCanvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    // Pen stroke (top-left)
    await dragOn(C, canvasRect.x + 25, canvasRect.y + 25, canvasRect.x + 115, canvasRect.y + 45, 4);
    // Arrow (bottom-right pointing up toward the Search/card row)
    await C.ev(`document.querySelector('[data-tool="arrow"]').click(); 'ok'`);
    await dragOn(C, canvasRect.x + 390, canvasRect.y + 250, canvasRect.x + 315, canvasRect.y + 185, 3);
    // Box (upper right, clear of Hide rect)
    await C.ev(`document.querySelector('[data-tool="box"]').click(); 'ok'`);
    await dragOn(C, canvasRect.x + 290, canvasRect.y + 18, canvasRect.x + 470, canvasRect.y + 62, 3);
    // Text (below arrow)
    await C.ev(`document.querySelector('[data-tool="text"]').click(); 'ok'`);
    await C.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: canvasRect.x + 345, y: canvasRect.y + 255, button: 'none' });
    await C.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: canvasRect.x + 345, y: canvasRect.y + 255, button: 'left', buttons: 1, clickCount: 1 });
    await C.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: canvasRect.x + 345, y: canvasRect.y + 255, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(120);
    await C.ev(`const i = document.querySelector('#inlineText'); i.focus(); i.value = 'why so small?'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 'ok'`);
    await sleep(120);
    const beforeUndo = await C.ev(`window.__stCaptureState().strokes`);
    // Undo removes text, then re-add text + Hide over the whole magenta rectangle (relative to cropped area!).
    await C.ev(`document.querySelector('#btnUndo').click(); 'ok'`);
    const afterUndo = await C.ev(`window.__stCaptureState().strokes`);
    check('Pen, Arrow, Box, Text and Undo work', beforeUndo === 4 && afterUndo === 3, `${beforeUndo} -> ${afterUndo}`);

    // Re-add Text & cover the secret magenta rect (page coords 220..420, 160..230 -> offset by view y=34 and area 120,80!)
    await C.ev(`document.querySelector('[data-tool="text"]').click(); 'ok'`);
    await C.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: canvasRect.x + 345, y: canvasRect.y + 255, button: 'left', buttons: 1, clickCount: 1 });
    await C.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: canvasRect.x + 345, y: canvasRect.y + 255, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(100);
    await C.ev(`const i = document.querySelector('#inlineText'); i.focus(); i.value = 'why so small?'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 'ok'`);
    await sleep(100);
    // Compute exact Hide drag coords over the magenta rect inside editCanvas
    const magBox = await C.ev(`(() => {
        const s = window.__stCaptureState();
        const r = document.querySelector('#editCanvas').getBoundingClientRect();
        // Area was (120, 80, 500x320); magenta is at page (220, 160, 200x70) + top bar 34px = window (220, 194, 200x70).
        const fx0 = (210 - 120) / 500, fy0 = (184 - 80) / 320, fx1 = (430 - 120) / 500, fy1 = (274 - 80) / 320;
        return { x0: r.left + fx0 * r.width, y0: r.top + fy0 * r.height, x1: r.left + fx1 * r.width, y1: r.top + fy1 * r.height, size: s.size };
    })()`);
    await C.ev(`document.querySelector('[data-tool="hide"]').click(); 'ok'`);
    await dragOn(C, magBox.x0, magBox.y0, magBox.x1, magBox.y1, 4);

    // Screenshot of the Batch 44 editor UI!
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const shot = await C.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, 'f8-editor.png'), Buffer.from(shot.result.data, 'base64'));

    // Add 2nd area (+ area)
    await C.ev(`document.querySelector('#btnAddArea').click(); 'ok'`);
    await sleep(180);
    await dragOn(C, 650, 50, 960, 220);
    check('+ area adds a second area to the same note', (await C.ev(`window.__stCaptureState().areas`)) === 2);

    // Copy picture -> verify clipboard image has valid dimensions AND ZERO magenta secret pixels!
    await C.ev(`document.querySelector('#btnCopy').click(); 'ok'`);
    await sleep(250);
    const clipData = await a.main.ev(`(() => { const { clipboard } = require('electron'); const img = clipboard.readImage(); return img.isEmpty() ? '' : img.toDataURL(); })()`);
    const clipCheck = clipData ? await countSecretMagenta(C, clipData) : { width: 0, height: 0, magenta: -1 };
    check('Copy picture writes redacted PNG with ZERO secret pixels', clipCheck.width > 100 && clipCheck.magenta === 0, JSON.stringify(clipCheck));

    // Type note and click Note it (schedule click so Runtime.evaluate resolves before overlay closes)
    await C.ev(`document.querySelector('#noteText').focus(); 'ok'`);
    await C.send('Input.insertText', { text: 'Two areas with secret hidden' });
    await C.ev(`setTimeout(() => document.querySelector('#btnNote')?.click(), 0); 'ok'`);
    C.close();

    const savedOk = await until(() => notesOf().length === 1, 8000);
    await sleep(1200); // ("Noted." stands there for a moment)
    const m1 = notesOf()[0];
    const p1Path = m1?.areas?.[0]?.picture ? path.join(PIC_DIR, m1.areas[0].picture) : '';
    const p1Url = p1Path && fs.existsSync(p1Path) ? `data:image/png;base64,${fs.readFileSync(p1Path).toString('base64')}` : '';
    const p1Check = p1Url ? await countSecretMagenta(P, p1Url) : { magenta: -1 };
    check('Note it saves 2 areas and ZERO secret pixels exist in the saved PNG',
        savedOk && m1.areas?.length === 2 && m1.word === 'Two areas with secret hidden' && p1Check.magenta === 0,
        JSON.stringify({ areas: m1?.areas, p1Check }));

    // 2. Open HTML dialog -> F8 appears above dialog and accepts typing
    await P.ev(`(() => { document.querySelector('#b44-secret')?.remove(); const d = document.createElement('dialog'); d.id = 'b44-dlg'; d.textContent = 'Dialog content'; document.body.append(d); d.showModal(); return 'ok'; })()`);
    await sleep(150);
    await pressF8(P);
    C = await waitCap();
    check('F8 works above an open modal dialog', !!C && (await C.ev(`window.__stCaptureState().phase`)) === 'select');
    await pressKey(C, 'Enter', 'Enter', 13);
    await sleep(200);
    await C.send('Input.insertText', { text: 'Above dialog note' });
    await C.ev(`setTimeout(() => document.querySelector('#btnNote')?.click(), 0); 'ok'`);
    C.close();
    check('Note above dialog saved', await until(() => notesOf().length === 2, 8000));
    await sleep(1200);
    await P.ev(`document.querySelector('#b44-dlg')?.remove(); 'ok'`);

    // 3. F8 while focused in the side panel -> from === 'sidepanel' -> Esc cancels cleanly
    await pressF8Main(PANEL_ID);
    C = await waitCap();
    check('F8 works from inside an add-on side panel', !!C && (await C.ev(`window.__stCaptureState().phase`)) === 'select');
    await C.ev(`setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 0); 'ok'`);
    C.close();
    await sleep(400);
    check('Esc from side panel F8 saves nothing', notesOf().length === 2);

    // 4. F8 at 150% scale (narrow viewport 911x512, DPR 1.5)
    await P.send('Emulation.setDeviceMetricsOverride', { width: 911, height: 512, deviceScaleFactor: 1.5, mobile: false });
    await sleep(250);
    await pressF8(P);
    C = await waitCap();
    await dragOn(C, 60, 40, 420, 280);
    const barOk = await C.ev(`(() => { const r = document.querySelector('.toolbar').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`);
    await C.ev(`window.desktopCapture.close(); 'ok'`);
    C.close();
    check('150% scale narrow window keeps annotation toolbar inside viewport', barOk);

    // 5. F8 from launcher window -> from === 'launcher'
    // (it is out of the way while SillyTavern is open, Batch 59: brought back first, as with the logo in the top bar)
    await a.main.ev(`(() => { const w = require('electron').BrowserWindow.getAllWindows().find(x => /launcher/.test(x.webContents.getURL())); w.show(); return 1; })()`); await sleep(500);
    await pressF8Main('launcher.html');
    C = await waitCap();
    check('F8 works from launcher window', !!C && (await C.ev(`window.__stCaptureState().phase`)) === 'select');
    await pressKey(C, 'Enter', 'Enter', 13);
    await sleep(200);
    await C.send('Input.insertText', { text: 'Launcher note' });
    await C.ev(`setTimeout(() => document.querySelector('#btnNote')?.click(), 0); 'ok'`);
    C.close();
    const lOk = await until(() => notesOf().some(n => n.from === 'launcher' && n.word === 'Launcher note'), 8000);
    check('Launcher note saved with from=launcher', !!lOk);

    // 6. recorder-report.mjs --marks shows all saved notes, areas, and pictures
    const report = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'recorder-report.mjs'), REC_DIR, '--marks'], { encoding: 'utf8' });
    check('recorder-report.mjs --marks lists multi-area notes and pictures',
        /Two areas with secret hidden/.test(report)
        && /Launcher note/.test(report)
        && /from: launcher/.test(report)
        && /\.png \[/.test(report),
        report.slice(0, 400));

    P.close();
    bar.close();
} catch (e) {
    check('ran to the end', false, e?.stack || String(e));
} finally {
    if (a) await a.quit().catch(() => {});
}
keep();
finish();
