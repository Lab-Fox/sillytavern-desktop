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
const press = async (key, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk }); await sleep(250); };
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

    // ---- F8 ----
    await P.ev(`document.querySelector('#send_textarea').focus(); 'ok'`); await P.send('Input.insertText', { text: 'periwinkle' }); await press('q', 'KeyQ', 81); await press('F8', 'F8', 119);
    check('F8 opens the box, the text is ready to be typed', await P.ev(`${B}?.querySelector('.box:not([hidden]) textarea') === ${B}?.activeElement`)); if (process.argv.includes('--shot')) fs.writeFileSync(process.argv[process.argv.indexOf('--shot') + 1], Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: 500, y: 700, width: 700, height: 300, scale: 1 } })).result.data, 'base64')); await P.send('Input.insertText', { text: 'The list jumped' });
    const pic = await P.ev(`${B}.querySelector('input').checked`); await press('Enter', 'Enter', 13); check('no picture unless it is asked for', pic === false && await wrote(() => notes('mark').length === 1) && !notes('mark')[0].picture && !fs.existsSync(path.join(DIR, 'pictures')), JSON.stringify(notes('mark')[0])?.slice(0, 400));
    const m = notes('mark')[0]; check('the moment: the words, the panel and the last clicks', m?.word === 'The list jumped' && m.open.includes('WorldInfo') | m.open.length > 0 && m.before.length >= 2 && m.before.some(b => b.at === 'layout-open-settings' || b.ms > 0) && m.before.some(b => b.by === 'key'));
    check('the box is gone, what was typed is still there', await P.ev(`${B}.querySelector('.box').hidden && document.querySelector('#send_textarea').value.includes('periwinkle')`));
    await press('F8', 'F8', 119); await P.ev(`${B}.querySelector('input').click(); 'ok'`); await click(`${B}.querySelector('.main')`); check('with the tick there is a picture', await wrote(() => notes('mark').length === 2) && /^[\d-]+\.png$/.test(notes('mark')[1].picture) && fs.statSync(path.join(DIR, 'pictures', notes('mark')[1].picture)).size > 5000, JSON.stringify(notes('mark').slice(1)).slice(0, 300) + await P.ev(`JSON.stringify([${B}.querySelector('.box').hidden, ${B}.querySelector('.said').textContent])`));
    await press('F8', 'F8', 119); await press('Escape', 'Escape', 27); check('Escape: nothing is kept', await P.ev(`${B}.querySelector('.box').hidden`) && (await sleep(2500), notes('mark').length === 2));

    // ---- The switch ----
    await P.ev(`${K}.plus.openPage(); 'ok'`); check('the page SillyTavern+ has the switch, on', await until(`${PG}?.querySelector('[data-id="recorder"]')?.checked === true`));
    await click(`${PG}.querySelector('[data-id="recorder"]')`); await until(`!${K}.recorder.isOn()`); await sleep(2500); const n0 = notes().length;
    await P.ev(`setTimeout(() => { null.zebrafish; }, 0); 'ok'`); await press('F8', 'F8', 119); await sleep(3000); check('off: nothing is noted, F8 does nothing', notes().length === n0 && !await P.ev(`!!document.querySelector('[data-stdesk-part="recorder"]')`) && JSON.parse(fs.readFileSync(path.join(RUNS, 'recorder', 'settings.json'), 'utf8')).recorder === false, `${notes().length - n0} more`);
    check('the clicks as a sum', notes('sum').length >= 1 && Object.values(notes('sum')[0].clicks).every(c => c.length === 3), JSON.stringify(notes('sum')[0])?.slice(0, 200));
    await click(`${PG}.querySelector('[data-id="recorder"]')`); check('on again', await until(`${K}.recorder.isOn()`));

    // ---- Nothing private ----
    const all = text(); check(`nothing private in ${notes().length} notes`, all.length > 1500 && !SECRETS.test(all), SECRETS.exec(all)?.[0] || ''); check('nor the key that was pressed', !/"key(Code)?":|KeyQ/.test(all));
    const log = fs.readFileSync(path.join(RUNS, 'recorder', 'desktop-debug.log'), 'utf8'); check('and no line of it in the app\'s log', !/Recorder:/.test(log));
    await P.ev(`await (await import('/script.js')).closeCurrentChat(); 'ok'`); await sleep(500); await removePeople(P, made); made = null; P.close(); await a.quit(); a = null;

    // ---- A released version ----
    if (!DEV) {
    delete process.env.ST_DESKTOP_RECORDER; a = await launch({ name: 'recorder-not', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready(); await P.ev(`${K}.plus.openPage(); 'ok'`); await sleep(1500); await press('F8', 'F8', 119); await sleep(2500);
    check('without "-dev" in its version there is no recorder', await P.ev(`!${K}.recorder && !${PG}.querySelector('[data-id="recorder"]') && !document.querySelector('[data-stdesk-part="recorder"]')`) && JSON.stringify(await P.ev(`await __stDesktopPlus.recorder('note', { k: 'crash', why: 'hang' })`)) === '{"there":false}' && !fs.existsSync(path.join(RUNS, 'recorder-not', 'recorder')));
    P.close(); }
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (made && P) await removePeople(P, made).catch(() => {}); if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); fs.rmSync(WORLD, { force: true }); }
finish();
