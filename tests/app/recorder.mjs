// The recorder of the Developer app (Batch D1): it notes slow clicks, errors, controls that vanish and the moment of F8,
// and nothing private: the chat, the character, the persona, a preset and a lorebook are full of words that must not be in its files.
//   node tests/app/recorder.mjs      Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, RUNS, TEST_SETTINGS } from './lib.mjs';
import { addPeople, removePeople, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const SET = path.join(CLONE, 'data', 'default-user', 'settings.json'), saved = fs.readFileSync(SET), WORLD = path.join(CLONE, 'data', 'default-user', 'worlds', 'Zebrafish lore.json');
const DIR = path.join(RUNS, 'recorder', 'recorder'), SECRETS = /zebrafish|quokka|marzipan|wombat|narwhal|sk-secret|periwinkle/i;
fs.writeFileSync(WORLD, JSON.stringify({ entries: { 0: { uid: 0, key: ['narwhal'], keysecondary: [], comment: 'Narwhal entry', content: 'A narwhal in the harbour.', constant: false, disable: false, order: 100, position: 0 } } }));
const K = 'window.__stDesktopPageKit.parts', B = `document.querySelector('[data-stdesk-part="recorder"]')?.shadowRoot`, PG = `document.querySelector('[data-stdesk-part="plus-page"]')?.shadowRoot`;
let a, P, made = null;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const text = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => f.endsWith('.jsonl')).map(f => fs.readFileSync(path.join(DIR, f), 'utf8')).join('') : ''), notes = k => text().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(n => !k || n.k === k);
const wrote = async (test, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (test()) return true; return false; };
const press = async (key, code, vk) => {
    if (key === 'F8') {
        await a.main.ev(`(() => { const wc = require('electron').webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().includes('localhost:8123')); if (!wc) return false; wc.focus(); wc.sendInputEvent({ type: 'keyDown', keyCode: 'F8' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'F8' }); return true; })()`);
        await sleep(250);
        return;
    }
    for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
    await sleep(250);
};
const click = async e => { const p = await P.ev(`(e => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${e})`); for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', clickCount: 1 }); await sleep(200); };
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.openPage && SillyTavern.getContext().characters.length > 0`, 90000);

try {
    // --dev: a built app whose own version has "-dev" (ST_EXE)
    const DEV = process.argv.includes('--dev'); if (!DEV) process.env.ST_DESKTOP_RECORDER = '1'; fs.rmSync(path.join(RUNS, 'recorder'), { recursive: true, force: true });
    a = await launch({ name: 'recorder', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    made = await addPeople(P, CLONE, [{ name: 'Zebrafish Quokka', avatar: '#5a7ea8', chats: [{ file: 'Marzipan chat', ago: 3, say: ['The quokka ate marzipan.', 'A wombat?', 'Yes, a wombat.'] }] }]);
    await P.ev(`const c = SillyTavern.getContext(); await c.selectCharacterById(c.characters.findIndex(x => x.avatar === '${made[0]}')); 'ok'`); await until(`SillyTavern.getContext().chat.length === 3`);
    check('the recorder is on, and has a beginning', await P.ev(`${K}.recorder.isOn()`) && await wrote(() => notes('start').length === 1, 20000), JSON.stringify(notes('start')[0]));

    // ---- What it should see ----
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-open-settings"]').addEventListener('click', () => { const t = performance.now(); while (performance.now() - t < 260); }, { once: true }); 'ok'`);
    await click(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-open-settings"]')`);
    check('a slow click: where, and how long', await wrote(() => notes('click').some(n => n.at === 'layout-open-settings' && n.ms >= 250)), JSON.stringify(notes('click').at(-1)));
    check('the recorder itself never blocks the page', !notes().some(n => (n.scripts || []).some(s => s.file === 'stdesk/recorder.js' && s.ms > 30)), JSON.stringify(notes().flatMap(n => n.scripts || []).filter(s => s.file === 'stdesk/recorder.js')));
    await P.ev(`setTimeout(() => { null.zebrafish; }, 0); setTimeout(() => { throw new Error('The quokka is in the marzipan, key sk-secret-1234'); }, 0); Promise.reject(new TypeError("Cannot read properties of undefined (reading 'wombat')")); console.error('Zebrafish Quokka could not be loaded'); 'ok'`);
    check('errors: what kind and where, not what they say', await wrote(() => notes('error').length >= 3 && notes('console').length >= 1), JSON.stringify([notes('error').map(n => n.says), notes('console')[0]]));
    await P.ev(`toastr.error('Incorrect API key provided: sk-secret-1234', 'Chat Completion API'); toastr.warning('Zebrafish Quokka is not here'); 'ok'`);
    check('notices: their kind', await wrote(() => notes('notice').some(n => n.id === 'key') && notes('notice').some(n => n.id === 'other')), JSON.stringify(notes('notice')));
    // a switch that hides itself, as "Enable function calling" did
    await P.ev(`document.querySelector('#user-settings-block .stdesk-more-hide') && document.querySelector('#send_on_enter').scrollIntoView(); document.querySelector('#messageTimestampsEnabled').addEventListener('change', e => { setTimeout(() => { e.target.closest('label').style.display = 'none'; }, 120); }, { once: true }); 'ok'`);
    await click(`document.querySelector('#messageTimestampsEnabled')`); check('a control that goes away under the hand', await wrote(() => notes('gone').length === 1), JSON.stringify(notes('gone')));
    await P.ev(`document.querySelector('#messageTimestampsEnabled').closest('label').style.display = ''; const s = document.createElement('input'); s.type = 'text'; s.id = 'zebrafish-field'; s.style.cssText = 'width:30px !important;min-width:0 !important;max-width:30px !important'; const d = document.createElement('div'); d.append(s); document.querySelector('#WorldInfo #wiTopBlock').append(d); ${K}.layout.openDrawer('#WorldInfo'); 'ok'`);
    check('a field too narrow to read', await wrote(() => notes('cut').some(n => n.what.some(w => w.how === 'narrow'))), JSON.stringify(notes('cut').at(-1))?.slice(0, 300)); check('a check box is no field that is cut off', !notes('cut').some(n => n.what.some(w => w.px < 25)), JSON.stringify(notes('cut').map(n => n.what)).slice(0, 300));
    // An area of our own windows that is squeezed, noticed after a click; one with room is not
    await P.ev(`(() => { for (const [id, h] of [['rec-low', 11], ['rec-high', 120]]) { const e = document.createElement('div'); e.id = id; e.dataset.stdeskPart = 'test'; const r = e.attachShadow({ mode: 'open' }); r.innerHTML = '<div data-guide="ui-plus-pe-' + (h < 40 ? 'regexes' : 'row') + '" style="position:fixed;left:0;top:0;width:300px;height:' + h + 'px;overflow-y:auto;opacity:0.01"><p style="height:400px">x</p></div>'; document.body.append(e); } return 'ok'; })()`);
    await click(`document.querySelector('#top-settings-holder')`); check('an area of ours that is squeezed', await wrote(() => notes('cut').some(n => n.what.some(w => w.how === 'squeezed' && w.at === 'ui-plus-pe-regexes' && w.px === 11))), JSON.stringify(notes('cut').at(-1))?.slice(0, 300)); check('one with room is none', !notes('cut').some(n => n.what.some(w => w.at === 'ui-plus-pe-row')));
    await P.ev(`document.querySelectorAll('#rec-low, #rec-high').forEach(e => e.remove()); 'ok'`);

    // ---- The wheel turned and the chat stood still (Batch 49: page/chatwheel.js) ----
    await P.ev(`const s = document.createElement('style'); s.id = 'rec-still'; s.textContent = '#chat { height: 200px !important; flex: none !important; } #rec-box { flex: none; height: 600px; overflow: auto; overscroll-behavior: contain; }'; document.head.append(s); const b = document.createElement('div'); b.id = 'rec-box'; document.querySelector('#chat').prepend(b); document.querySelector('#chat').scrollTop = 0; 'ok'`); await sleep(900); await P.ev(`document.querySelector('#chat').scrollTop = 0; 'ok'`); await sleep(400); // (made smaller, its end stays its end)
    const over = await P.ev(`(r => [r.left + r.width / 2, r.top + 90])(document.querySelector('#chat').getBoundingClientRect())`); await P.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: over[0], y: over[1], deltaX: 0, deltaY: 40 });
    check('a chat that stands still under the wheel: where, how far, and what keeps it', await wrote(() => notes('stuck').some(n => n.way === 'down' && n.helped && n.top === 0 && n.max > 0 && n.boxes?.some(b => b.holds))), JSON.stringify(notes('stuck'))); await P.ev(`document.querySelectorAll('#rec-still, #rec-box').forEach(e => e.remove()); 'ok'`);

    // ---- F8 (Batch 44 capture overlay) ----
    const capPage = async () => { for (const end = Date.now() + 8000; Date.now() < end; await sleep(100)) { const t = (await a.list()).find(x => x.url.endsWith('capture.html')); if (t) { const c = await a.page('capture.html', 15); for (let i = 0; i < 40; i++) { if (await c.ev(`typeof window.__stCaptureState === 'function'`).catch(() => false)) return c; await sleep(100); } return c; } } return null; };
    await P.ev(`document.querySelector('#send_textarea').focus(); 'ok'`); await P.send('Input.insertText', { text: 'periwinkle' }); await press('q', 'KeyQ', 81); await press('F8', 'F8', 119);
    let C = await capPage();
    check('F8 opens the capture overlay', !!C && (await C.ev(`window.__stCaptureState().phase`)) === 'select');
    await C.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await C.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(300);
    check('Enter selects whole window and focuses the note box', (await C.ev(`window.__stCaptureState().phase`)) === 'edit' && (await C.ev(`document.activeElement?.id`)) === 'noteText');
    await C.send('Input.insertText', { text: 'The list jumped' });
    await C.ev(`setTimeout(() => document.querySelector('#btnNote')?.click(), 0); 'ok'`);
    C.close();
    check('Note it saves the moment, words, picture, panel and last clicks', await wrote(() => notes('mark').length === 1) && /^[\d-]+\.png$/.test(notes('mark')[0].picture || '') && notes('mark')[0].areas?.length === 1, JSON.stringify(notes('mark')[0])?.slice(0, 400));
    const m = notes('mark')[0]; check('the moment: the words, the panel and the last clicks', m?.word === 'The list jumped' && m.open.length > 0 && m.before.length >= 2 && m.before.some(b => b.at === 'layout-open-settings' || b.ms > 0) && m.before.some(b => b.by === 'key'));
    check('the overlay is gone, what was typed is still there', await until(`true`) && (await P.ev(`document.querySelector('#send_textarea').value.includes('periwinkle')`)));
    await sleep(1200); // ("Noted." stands there for a moment)
    await press('F8', 'F8', 119);
    C = await capPage();
    check('F8 opens again and Escape cancels without saving', !!C);
    await C.ev(`setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 0); 'ok'`);
    C.close();
    await sleep(1200);
    check('Escape: nothing is kept', notes('mark').length === 1);

    // ---- The switch ----
    await P.ev(`${K}.plus.openPage(); 'ok'`); check('the page SillyTavern+ has the switch, on', await until(`${PG}?.querySelector('[data-id="recorder"]')?.checked === true`));
    await click(`${PG}.querySelector('[data-id="recorder"]')`); await until(`!${K}.recorder.isOn()`); await sleep(2500); const n0 = notes().length;
    await P.ev(`setTimeout(() => { null.zebrafish; }, 0); 'ok'`); await press('F8', 'F8', 119);
    C = await capPage();
    const canNoteOff = C ? await C.ev(`window.__stCaptureState().canNote`) : null;
    if (C) { await C.ev(`window.desktopCapture.close(); 'ok'`); C.close(); }
    await sleep(1500);
    check('off: nothing is noted, Note it is hidden in capture overlay', notes().length === n0 && canNoteOff === false && !await P.ev(`!!document.querySelector('[data-stdesk-part="recorder"]')`) && JSON.parse(fs.readFileSync(path.join(RUNS, 'recorder', 'settings.json'), 'utf8')).recorder === false, `${notes().length - n0} more, canNote=${canNoteOff}`);
    check('the clicks as a sum', notes('sum').length >= 1 && Object.values(notes('sum')[0].clicks).every(c => c.length === 3), JSON.stringify(notes('sum')[0])?.slice(0, 200));
    await click(`${PG}.querySelector('[data-id="recorder"]')`); check('on again', await until(`${K}.recorder.isOn()`));

    // ---- Nothing private ----
    const all = text(); check(`nothing private in ${notes().length} notes`, all.length > 1500 && !SECRETS.test(all), SECRETS.exec(all)?.[0] || ''); check('nor the key that was pressed', !/"key(Code)?":|KeyQ/.test(all));
    const log = fs.readFileSync(path.join(RUNS, 'recorder', 'desktop-debug.log'), 'utf8'); check('and no line of it in the app\'s log', !/Recorder:/.test(log));
    await P.ev(`await (await import('/script.js')).closeCurrentChat(); 'ok'`); await sleep(500); await removePeople(P, made); made = null; P.close(); await a.quit(); a = null;

    // ---- A released version ----
    if (!DEV) {
    delete process.env.ST_DESKTOP_RECORDER; a = await launch({ name: 'recorder-not', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready(); await P.ev(`${K}.plus.openPage(); 'ok'`); await sleep(1500); await press('F8', 'F8', 119);
    C = await capPage();
    const canNoteRel = C ? await C.ev(`window.__stCaptureState().canNote`) : null;
    if (C) { await C.ev(`window.desktopCapture.close(); 'ok'`); C.close(); }
    await sleep(1000);
    check('without "-dev" in its version there is no recorder (Note it hidden)', canNoteRel === false && await P.ev(`!${K}.recorder && !${PG}.querySelector('[data-id="recorder"]') && !document.querySelector('[data-stdesk-part="recorder"]')`) && JSON.stringify(await P.ev(`await __stDesktopPlus.recorder('note', { k: 'crash', why: 'hang' })`)) === '{"there":false}' && !fs.existsSync(path.join(RUNS, 'recorder-not', 'recorder')));
    P.close(); }
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (made && P) await removePeople(P, made).catch(() => {}); if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); fs.rmSync(WORLD, { force: true }); }
finish();
