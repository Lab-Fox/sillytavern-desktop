// Batch 50: F8 again. Choose a part with one click, move and pull what was drawn, numbers with their line in the note, redo, long
// notes, a note that goes with the one before, words that stay after Esc, and the own notes to read, change and delete.
//   node tests/app/capture50.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The test copy is put back.
import fs from 'fs'; import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone } from '../copilot/clone-setup.mjs';
if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '', J = JSON.stringify, REC = path.join(RUNS, 'capture50', 'recorder');
skipWelcome(CLONE); const keep = keepClone(CLONE); let a, P, C;
const until = async (fn, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) try { const v = await fn(); if (v) return v; } catch { /* again */ } return false; };
const notes = () => fs.readdirSync(REC).filter(f => f.endsWith('.jsonl')).flatMap(f => fs.readFileSync(path.join(REC, f), 'utf8').split('\n').filter(Boolean)).map(l => JSON.parse(l)).filter(n => n.k === 'mark');
const S = () => C.ev('window.__stCaptureState()'), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await C.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const f8 = async () => { const t = Date.now(); await a.main.ev(`(() => { const wc = require('electron').webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().includes('localhost:8123')); wc.focus(); wc.sendInputEvent({ type: 'keyDown', keyCode: 'F8' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'F8' }); return 1; })()`); if (!await until(async () => (await a.list()).some(x => x.url.endsWith('capture.html')))) throw new Error('no F8 window'); C = await a.page('capture.html', 20); await until(async () => (await S()).size[0] > 1); return Date.now() - t; };
const gone = () => until(async () => !(await a.list()).some(x => x.url.endsWith('capture.html')));
const mouse = (type, x, y, more = {}) => C.send('Input.dispatchMouseEvent', { type, x, y, ...more });
const drag = async (x0, y0, x1, y1, modifiers = 0) => { await mouse('mouseMoved', x0, y0); await mouse('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1, modifiers }); for (let i = 1; i <= 4; i++) await mouse('mouseMoved', x0 + (x1 - x0) * i / 4, y0 + (y1 - y0) * i / 4, { button: 'left', buttons: 1, modifiers }); await mouse('mouseReleased', x1, y1, { button: 'left', clickCount: 1, modifiers }); await sleep(120); };
const click = async (x, y, n = 1) => { await mouse('mouseMoved', x, y); for (let i = 1; i <= n; i++) { await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: i }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: i }); } await sleep(120); };
const key = async (k, code, vk, modifiers = 0, text) => { await C.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await C.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }); await sleep(100); };
const press = c => key(c.toLowerCase(), `Key${c.toUpperCase()}`, c.toUpperCase().charCodeAt(0), 0, c.toLowerCase());
// a point of the window → where it is on the picture that is drawn on
const on = async (x, y) => { const r = await C.ev(`(r => [r.left, r.top, r.width, r.height])(document.querySelector('#editCanvas').getBoundingClientRect())`), q = (await S()).rect; return [r[0] + (x - q.x) / q.width * r[2], r[1] + (y - q.y) / q.height * r[3]]; };
const pull = async (x0, y0, x1, y1, m) => drag(...await on(x0, y0), ...await on(x1, y1), m);
try {
    process.env.ST_DESKTOP_RECORDER = '1';
    a = await launch({ name: 'capture50', settings: { ...TEST_SETTINGS, plus: true, tabs: true } }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.__stDesktopPageKit?.parts?.recorder?.isOn?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')`), 90000); await sleep(2500);

    // ---- One click takes a part ----
    const ms = await f8(); check('F8 is there quickly', ms < 2500, `${ms} ms`);
    const icon = await P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height])(document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-open-lorebooks"]').getBoundingClientRect())`), bar = await a.main.ev(`(() => { const { BaseWindow } = require('electron'); for (const w of BaseWindow.getAllWindows()) for (const v of w.contentView?.children || []) if (v.webContents?.getURL().includes('localhost:8123')) return v.getBounds().y; return 0; })()`);
    await mouse('mouseMoved', icon[0], icon[1] + bar); await until(async () => (await S()).found); const f = (await S()).found; check('the mouse over a control frames it and says what it is', Math.abs(f.rect.width - icon[2]) < 6 && f.name === 'Lorebooks' && /Lorebooks/.test(await C.ev(`document.querySelector('#selectSize').textContent`)), J([f.rect, f.name])); await shot('1-found');
    await mouse('mouseWheel', icon[0], icon[1] + bar, { deltaX: 0, deltaY: -100 }); await sleep(150); const wider = (await S()).found; check('the wheel takes what is around it', wider.rect.height > f.rect.height * 1.5, J(wider.rect)); await mouse('mouseWheel', icon[0], icon[1] + bar, { deltaX: 0, deltaY: 100 }); await sleep(120);
    await click(icon[0], icon[1] + bar); let s = await S(); check('a click takes it', s.phase === 'edit' && J(s.rect) === J(f.rect), J(s.rect));
    await C.ev(`document.querySelector('#btnWholeArea').click(); 'ok'`); check('and the whole window after all', (await S()).rect.width === s.size[0]);

    // ---- Drawing, and taking it again ----
    await click(...await on(500, 300)); await press('b'); check('letters choose the tool once the mouse is on the picture', (await S()).tool === 'box');
    await pull(300, 200, 500, 300); await press('a'); await pull(700, 500, 900, 520, 8); s = await S(); const ar = s.items.find(i => i.tool === 'arrow'); check('Shift makes the arrow straight', Math.abs(ar.y1 - ar.y0) < 1, J(ar));
    const n0 = s.strokes; await press('v'); await pull(300, 250, 340, 290); s = await S(); let b = s.items.find(i => i.tool === 'box'); check('a box is moved at its frame', Math.abs(b.x - 340) < 3 && Math.abs(b.y - 240) < 3 && Math.abs(b.width - 200) < 3 && s.strokes === n0, J(b));
    await pull(540, 340, 600, 400); b = (await S()).items.find(i => i.tool === 'box'); check('and pulled at its corner', Math.abs(b.width - 260) < 4 && Math.abs(b.height - 160) < 4, J(b)); await shot('2-taken');
    await key('ArrowRight', 'ArrowRight', 39, 8); const c = (await S()).items.find(i => i.tool === 'box'); await key('3', 'Digit3', 51, 0, '3'); const green = (await S()).items.find(i => i.tool === 'box'); check('arrow keys move it, a colour changes it', Math.round(c.x - b.x) === 10 && green.color !== c.color, J([c.x - b.x, green.color]));
    await key('Delete', 'Delete', 46); check('Delete removes it', !(await S()).items.some(i => i.tool === 'box')); await key('z', 'KeyZ', 90, 2); check('Undo brings it back', (await S()).items.some(i => i.tool === 'box')); await key('y', 'KeyY', 89, 2); check('Redo takes it away again', !(await S()).items.some(i => i.tool === 'box')); await key('z', 'KeyZ', 90, 2);
    await press('t'); await click(...await on(420, 600)); await C.send('Input.insertText', { text: 'too small' }); await key('Enter', 'Enter', 13); await press('v'); await click(...await on(440, 610), 2); await C.ev(`document.querySelector('#inlineText').select(); 'ok'`); await C.send('Input.insertText', { text: 'much too small' }); await key('Enter', 'Enter', 13); check('a double-click changes a text', J((await S()).items.filter(i => i.tool === 'text').map(i => i.text)) === '["much too small"]', J((await S()).items.filter(i => i.tool === 'text')));

    // ---- Numbers and the note ----
    await press('n'); await click(...await on(icon[0], icon[1] + bar)); await click(...await on(800, 300)); const word = () => C.ev(`document.querySelector('#noteText').value`); check('a number gets its line in the note', await word() === '1. \n2. ', J(await word()));
    await C.ev(`document.querySelector('#noteText').focus(); 'ok'`); await C.send('Input.insertText', { text: 'this icon' }); check('writing goes on at the first empty one', await word() === '1. this icon\n2. ', J(await word()));
    await press('b'); check('in the note a letter is a letter', (await S()).tool === 'number' && /b/.test(await word())); await C.ev(`(t => { t.value = '1. this icon\\n2. ' + 'long '.repeat(180) + 'END'; t.dispatchEvent(new Event('input')); })(document.querySelector('#noteText')); document.querySelector('[data-kind="wish"]').click(); 'ok'`); await shot('3-note');
    // Esc by mistake: the words stay
    await C.ev(`document.querySelector('#noteText').blur(); 'ok'`); await key('Escape', 'Escape', 27); check('the first Esc only says what goes', (await S()).phase === 'edit' && /Your words stay/.test(await C.ev(`document.querySelector('#status').textContent`))); await C.ev(`setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 0); 'ok'`); C.close(); check('the second closes it', await gone());
    await f8(); await key('Enter', 'Enter', 13); check('and at the next F8 the words are there', /END$/.test(await word())); check('tool and colour too', (await S()).tool === 'number' && await C.ev(`document.querySelector('.swatch.active').dataset.c`) === green.color);
    await C.ev(`document.querySelector('#noteText').blur(); 'ok'`); await click(...await on(icon[0], icon[1] + bar)); await C.ev(`document.querySelector('[data-kind="wish"]').click(); setTimeout(() => document.querySelector('#btnNote').click(), 0); 'ok'`);
    await until(() => notes().length === 1); let n = notes()[0]; check('a long note is kept to its end, with what it is and what the number stands on', /END$/.test(n.word) && n.word.length > 900 && n.kind === 'wish' && n.areas[0].marks.at(-1).at === 'layout-open-lorebooks', J([n.word.length, n.kind, n.areas[0].marks, n.areas[0].at]));
    // The next one at once, while "Noted." stands there
    C.close(); await f8(); await key('Enter', 'Enter', 13); check('F8 right after it begins the next one', (await S()).phase === 'edit' && await word() === ''); await C.ev(`document.querySelector('#follow').click(); (t => { t.value = 'And this'; t.dispatchEvent(new Event('input')); })(document.querySelector('#noteText')); 'ok'`); await shot('4-follow'); await C.ev(`setTimeout(() => document.querySelector('#btnNote').click(), 0); 'ok'`); C.close();
    await until(() => notes().length === 2); check('it can go with the one before', notes()[1].follows === notes()[0].t, J(notes().map(x => [x.t, x.follows]))); await gone();

    // ---- My notes ----
    await f8(); await key('Enter', 'Enter', 13); check('they are counted', await C.ev(`document.querySelector('#btnNotes').textContent`) === 'My notes (2)'); await C.ev(`document.querySelector('#btnNotes').click(); 'ok'`); await until(() => C.ev(`document.querySelectorAll('.note .pics img').length === 2`));
    const cards = await C.ev(`[...document.querySelectorAll('.note')].map(x => x.innerText.replace(/\\s+/g, ' ').slice(0, 60))`); check('the newest first, with picture and words', cards.length === 2 && /And this/.test(cards[0]) && /Wish/.test(cards[1]), J(cards)); await shot('5-notes');
    await C.ev(`document.querySelector('.note .pics button').click(); 'ok'`); check('a picture opens large', await until(() => C.ev(`!document.querySelector('#big').hidden && document.querySelector('#big img').naturalWidth > 600`))); await key('Escape', 'Escape', 27);
    const link = t => C.ev(`[...document.querySelector('.note').querySelectorAll('.link')].find(b => b.textContent.startsWith('${t}')).click(); 'ok'`); await link('Change'); await C.ev(`document.querySelector('.note textarea').value = 'And this too'; 'ok'`); await link('Save'); check('a text can be changed', await until(() => notes()[1]?.word === 'And this too'));
    await sleep(500); await link('Delete'); await sleep(200); check('one click on Delete only asks', notes().length === 2); await link('Delete'); check('the second deletes it, with its picture', await until(() => notes().length === 1 && fs.readdirSync(path.join(REC, 'pictures')).length === 1), J([notes().length, fs.readdirSync(path.join(REC, 'pictures'))]));
    await key('Escape', 'Escape', 27); check('Esc goes back to writing', await C.ev(`document.querySelector('#notesView').hidden && !document.querySelector('#writeView').hidden`)); await C.ev(`setTimeout(() => window.desktopCapture.close(), 0); 'ok'`); C.close(); await gone();
} catch (e) { check('ran to the end', false, String(e.stack || e).slice(0, 900)); } finally { if (a) await a.quit().catch(() => {}); keep(); }
finish();
