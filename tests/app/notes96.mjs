// Batch 96 (Fox's F8 notes of 2027-01-02): the chat width as one smooth scale, an X in every add-on panel, and Scene Atmosphere with an
// edit button for every theme and a start that explains itself.
//   node tests/app/notes96.mjs [--shots]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up chat, no AI; the test copy is put back.
import fs from 'fs'; import path from 'path';
import { launch, check, finish, sleep, CLONE, RUNS, ROOT, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, addPeople, removePeople } from '../copilot/clone-setup.mjs';
if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const J = JSON.stringify, K = 'window.__stDesktopPageKit', NAME = 'notes96', DATA = path.join(RUNS, NAME), SHOTS = process.argv.includes('--shots');
const IDS = fs.readdirSync(path.join(ROOT, 'addons')).filter(d => { try { return !!JSON.parse(fs.readFileSync(path.join(ROOT, 'addons', d, 'manifest.json'), 'utf8')).sidepanel; } catch { return false; } });
skipWelcome(CLONE); const keep = keepClone(CLONE); let a, P, made = [];
const until = async (p, e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await p.ev(e).catch(() => 0)) return true; return false; };
const shot = async (p, n) => { if (!SHOTS) return; const r = await p.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DATA, `${n}.png`), Buffer.from(r.result?.data || r.data, 'base64')); };
try {
    fs.rmSync(DATA, { recursive: true, force: true });
    for (const id of IDS) fs.cpSync(path.join(ROOT, 'addons', id), path.join(DATA, 'extensions', id), { recursive: true });
    // (an add-on of somebody else that knows nothing of the X)
    fs.mkdirSync(path.join(DATA, 'extensions', 'plain'), { recursive: true });
    fs.writeFileSync(path.join(DATA, 'extensions', 'plain', 'manifest.json'), J({ name: 'Plain', version: '1.0.0', main: 'main.cjs', sidepanel: 'p.html' })); fs.writeFileSync(path.join(DATA, 'extensions', 'plain', 'main.cjs'), 'module.exports = { activate() {} };');
    fs.writeFileSync(path.join(DATA, 'extensions', 'plain', 'p.html'), `<!doctype html><meta http-equiv="Content-Security-Policy" content="style-src 'self'"><body><button id="mine">Mine</button>`);
    fs.writeFileSync(path.join(DATA, 'settings.json'), J({ ...TEST_SETTINGS, sillytavernPath: CLONE, plus: true, performance: { mode: 'auto', custom: {} }, desktopExtensions: Object.fromEntries([...IDS, 'plain'].map(i => [i, true])) }));
    a = await launch({ name: NAME, keep: true }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    const ready = () => until(P, `!!${K}?.parts?.layout && !!${K}.chatwidth && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000); await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1046, deviceScaleFactor: 1, mobile: false });
    made = await addPeople(P, CLONE, [{ name: 'N96 Mira', avatar: 'hsl(200 45% 40%)', chats: [{ file: 'one', ago: 5, say: Array.from({ length: 6 }, (_, i) => `The tide moves along the pier (${i}). `.repeat(30)) }] }]);
    await P.ev(`await ${K}.people.bar.person('char:${made[0]}'); 'ok'`); await until(P, `document.querySelectorAll('#chat .mes').length === 6`); await sleep(900);

    // ---- The chat width ----
    const S = `document.querySelector('#chat_width_slider')`, mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });
    const state = () => P.ev(`(() => { const c = document.querySelector('#chat'), s = getComputedStyle(c); return { shown: Number(${S}.value), typed: Number(document.querySelector('#chat_width_slider_counter').value), kept: SillyTavern.getContext().powerUserSettings.chat_width, room: Math.round(c.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)), auto: document.querySelector('.stdesk-width-auto')?.getAttribute('aria-pressed') }; })()`);
    await P.ev(`document.querySelector('#user-settings-button .drawer-toggle').click(); 'ok'`); await sleep(700); await P.ev(`${S}.scrollIntoView({ block: 'center' }); 'ok'`); await sleep(300);
    const first = await state(); check('never set: a page to read, the slider shows its real width, SillyTavern keeps its 50', first.auto === 'true' && first.kept === 50 && first.shown === 33 && first.typed === 33 && Math.abs(first.room - 640) < 12, J(first)); await shot(P, 'width');
    const box = await P.ev(`(r => [r.left, r.top + r.height / 2, r.width])(${S}.getBoundingClientRect())`), xOf = v => box[0] + 8 + (box[2] - 16) * (v - 25) / 75;
    await mouse('mouseMoved', xOf(33), box[1]); await mouse('mousePressed', xOf(33), box[1], { button: 'left', buttons: 1, clickCount: 1 }); const seen = [];
    for (let v = 33; v <= 60; v++) { await mouse('mouseMoved', xOf(v), box[1], { button: 'left', buttons: 1 }); await sleep(60); const s = await state(); if (seen.at(-1)?.shown !== s.shown) seen.push(s); }
    const steps = seen.slice(1).map((s, i) => (s.room - seen[i].room) / (s.shown - seen[i].shown)); await mouse('mouseReleased', xOf(60), box[1], { button: 'left', clickCount: 1 }); await sleep(300);
    check('the chat follows while the slider moves, every step alike (about 19 pixels of 1920), no jump at 50', seen.length > 15 && seen.some(s => s.shown === 50) && steps.every(d => d > 8 && d < 31), J([seen.length, steps.map(Math.round), seen.map(s => s.shown)]));
    const typed = async v => { await P.ev(`(c => { c.focus(); c.select(); })(document.querySelector('#chat_width_slider_counter')); 'ok'`); await P.send('Input.insertText', { text: String(v) }); await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await P.ev(`document.activeElement.blur(); 'ok'`); await sleep(400); return state(); };
    const fifty = await typed(50), one = await typed(51); check('50 is 50: half the window, and 51 a little more', fifty.kept === 50 && fifty.auto === 'false' && Math.abs(fifty.room - 960) < 12 && one.room - fifty.room > 8 && one.room - fifty.room < 31, J([fifty, one]));
    const small = await typed(27); check('narrow widths count too', Math.abs(small.room - 518) < 12, J(small));
    await typed(50); await sleep(1600); await P.ev(`setTimeout(() => location.reload(), 50); 'ok'`); await sleep(2500); await ready(); await P.ev(`await ${K}.people.bar.person('char:${made[0]}'); 'ok'`); await until(P, `document.querySelectorAll('#chat .mes').length === 6`); await sleep(900);
    const again = await state(); check('after a new start 50 is still 50', again.auto === 'false' && Math.abs(again.room - 960) < 12, J(again));
    await P.ev(`document.querySelector('.stdesk-width-auto').click(); 'ok'`); await sleep(400); const back = await state(); check('"Automatic" goes back to the page to read', back.auto === 'true' && back.kept === 50 && back.shown === 33 && Math.abs(back.room - 640) < 12, J(back));
    await P.ev(`document.querySelector('#chat').scrollTop = 1e6; 'ok'`); await typed(70); const left = await P.ev(`(c => c.scrollHeight - c.clientHeight - c.scrollTop)(document.querySelector('#chat'))`); check('at the end of the chat it stays at the end', left < 3, String(left)); await P.ev(`document.querySelector('.stdesk-width-auto').click(); 'ok'`);

    // ---- An X in every add-on panel ----
    const bar = await a.page('stbar.html'), press = id => bar.ev(`bar.action('side-panel', { id: '${id}' }); 'ok'`), open = () => a.launcher.ev(`'ok'`).then(() => bar.ev(`document.querySelector('#btnPanel').classList.contains('on')`)), bad = [];
    for (const id of [...IDS, 'plain']) {
        await press(id); const W = await a.page(id === 'plain' ? 'plain/p.html' : `${id}/panel.html`); await until(W, `document.readyState === 'complete' && !!document.querySelector('[data-desktop-close] svg')`); await sleep(700); await shot(W, `panel-${id}`);
        const r = await W.ev(`(() => { const b = document.querySelector('[data-desktop-close]'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, all = [...document.querySelectorAll('button')].filter(o => o !== b && o.offsetParent).map(o => o.getBoundingClientRect()); return { x, y, w: r.width, h: r.height, right: innerWidth - r.right, top: b.contains(document.elementFromPoint(x, y)), word: b.getAttribute('aria-label'), over: all.some(o => o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top), side: document.documentElement.scrollWidth > innerWidth }; })()`);
        const was = await open(); await W.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 }).catch(() => {}); await W.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 }).catch(() => {}); await sleep(500);
        const now = await open(); if (!(was && !now && r.top && r.w >= 24 && r.right < 24 && r.y < 44 && !r.over && !r.side && r.word === 'Close')) bad.push([id, was, now, r]);
    }
    check(`${IDS.length + 1} panels: an X at the top right, over nothing else, and a click closes the panel`, !bad.length, J(bad));

    // ---- Scene Atmosphere ----
    await press('scene-atmosphere'); let W = await a.page('scene-atmosphere/panel.html'); await until(W, `document.querySelectorAll('.theme-row').length === 12`); await sleep(300);
    const click = s => W.ev(`document.querySelector(${J(s)}).click(); 'ok'`), vis = s => W.ev(`(e => !!e && e.offsetParent !== null)(document.querySelector(${J(s)}))`), text = s => W.ev(`document.querySelector(${J(s)}).textContent.trim()`);
    check('the first time it says how it works', await vis('#helpBox') && !await vis('#btnPin') && !await vis('#btnEditNow') && await text('#activeThemeLabel') === 'No theme on'); await click('#btnHelpOk'); await sleep(200);
    check('"Got it" puts it away, "How it works" brings it back', !await vis('#helpBox') && (await click('#btnHelp'), await vis('#helpBox')) && (await click('#btnHelp'), !await vis('#helpBox')));
    await click('#tabThemes'); const row = `.theme-row[data-theme-id="medieval-hearth"]`, button = (w, s = row) => W.ev(`[...document.querySelector(${J(s)}).querySelectorAll('button')].find(b => b.textContent === ${J(w)})?.click(); 'ok'`);
    const edits = await W.ev(`[...document.querySelectorAll('.theme-row')].filter(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Edit')).length`); check('every theme has "Edit"', edits === 12, String(edits)); await shot(W, 'scene-themes');
    await button('Edit'); await sleep(300); await shot(W, 'scene-edit'); const over = await W.ev(`document.querySelector('#edTitle').textContent`); await W.ev(`(e => { e.value = '#33aaff'; e.dispatchEvent(new Event('input')); })(document.querySelector('#edQuote')); document.querySelector('#btnEdSave').click(); 'ok'`); await sleep(900);
    const look = () => P.ev(`({ theme: document.documentElement.dataset.sceneTheme || '', quote: getComputedStyle(document.documentElement).getPropertyValue('--SmartThemeQuoteColor').trim() })`), list = () => W.ev(`({ n: document.querySelectorAll('.theme-row').length, badge: document.querySelector(${J(row)}).querySelector('.badge').textContent, buttons: [...document.querySelector(${J(row)}).querySelectorAll('button')].map(b => b.textContent) })`);
    const l1 = await list(), v1 = await look(); check('a built-in theme edited: in its own place, marked, and on', over === 'Edit Medieval Cottage & Tavern' && l1.n === 12 && l1.badge === 'Changed by you' && l1.buttons.includes('Undo my changes') && v1.theme === 'medieval-hearth' && /33aaff|51, 170, 255/i.test(v1.quote), J([over, l1, v1]));
    check('what is on stands at the top, with Edit and Turn off', await text('#activeThemeLabel') === 'Medieval Cottage & Tavern' && await vis('#btnEditNow') && await vis('#btnReset')); await click('#tabScene'); await sleep(200); await shot(W, 'scene-on');
    await click('#modeAuto'); await sleep(200); check('Suggest and Auto say what they do, and "Keep it" appears', /by itself/.test(await text('#modeSays')) && await vis('#btnPin')); await click('#modeManual'); await click('#tabThemes');
    await button('Undo my changes'); await sleep(900); const l2 = await list(), v2 = await look(); check('"Undo my changes": as it was made, and still on', l2.n === 12 && l2.badge === 'Built-in' && v2.theme === 'medieval-hearth' && !/33aaff|51, 170, 255/i.test(v2.quote), J([l2, v2]));
    await click('#btnReset'); await sleep(600); check('"Turn off": SillyTavern\'s own colours', (await look()).theme === '');
    // The list of add-ons marks the open one
    await P.ev(`document.querySelector('#stdesk-layout')?.shadowRoot; 'ok'`); const pop = await P.ev(`(() => { const r = [...document.querySelectorAll('*')].map(e => e.shadowRoot).find(s => s?.querySelector('[data-guide="layout-addons"]')); if (!r) return null; r.querySelector('[data-guide="layout-addons"]').click(); return new Promise(d => setTimeout(() => d([...r.querySelectorAll('.addons-item')].map(b => [b.dataset.addonId || '', !!b.querySelector('.addons-x')])), 700)); })()`.replace(/^/, 'await ')); check('the list of add-ons shows an X at the open one', !!pop && pop.filter(x => x[1]).length === 1 && pop.find(x => x[1])[0] === 'scene-atmosphere', J(pop)); await shot(P, 'list');
} catch (e) { check('no error', false, String(e.stack || e).slice(0, 900)); } finally { if (P && made.length) await removePeople(P, made).catch(() => {}); if (a) await a.quit().catch(() => {}); keep(); }
finish();
