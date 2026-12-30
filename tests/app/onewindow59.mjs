// One window (Batch 59) and the console inside it (Batches 59 and 60): the launcher gets out of the way while SillyTavern is
// open and comes back; the console below the page, its keys, its height, its dot; colours reach it at once.
//   node tests/app/onewindow59.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
let a;
try {
    a = await launch({ name: 'onewindow59', settings: { ...TEST_SETTINGS, plus: true } });
    const M = e => a.main.ev(`(() => { const { app, BaseWindow, BrowserWindow, webContents } = require('electron'); const L = BrowserWindow.getAllWindows().find(w => /launcher\\.html/.test(w.webContents.getURL())), S = BaseWindow.getAllWindows().filter(w => w !== L), of = re => webContents.getAllWebContents().find(w => re.test(w.getURL())); return (${e}); })()`);
    const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await M(e).catch(() => false)) return true; return false; };
    const seen = () => M(`JSON.stringify({ launcher: !!L && L.isVisible() && !L.isMinimized(), st: S.filter(w => w.isVisible()).length })`);
    // (setSkipTaskbar can't be asked: what was said last is written down)
    await M(`(L.setSkipTaskbar = (f => v => { global.skip = v; return f.call(L, v); })(L.setSkipTaskbar), 1)`);
    const key = async (re, keyCode, modifiers) => { await M(`(w => { w.focus(); for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode: ${JSON.stringify(keyCode)}, modifiers: ${JSON.stringify(modifiers)} }); return 1; })(of(${re}))`); await sleep(500); };
    const PAGE = '/localhost:8123/', CON = '/console\\.html/', bounds = () => M(`JSON.stringify(S[0].contentView.children.map(v => ({ url: v.webContents.getURL().replace(/.*\\//, ''), ...v.getBounds() })))`).then(JSON.parse);
    const settings = () => JSON.parse(fs.readFileSync(path.join(a.data, 'settings.json'), 'utf8'));

    check('before: only the launcher', await seen() === '{"launcher":true,"st":0}', await seen());
    await a.launcher.ev(`await D.startServer(); 'ok'`); check('SillyTavern opens and the launcher is out of the way', await until(`S.some(w => w.isVisible()) && !L.isVisible()`, 90000), await seen());
    const P = await a.page('localhost:8123/', 240); for (let i = 0; i < 240 && !await P.ev(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen')`).catch(() => false); i++) await sleep(250);

    // ---- The console below the page ----
    const before = await bounds(); await key(PAGE, '`', ['control']); check('Ctrl+` opens the console', await until(`!!of(${CON})`)); const C = await a.page('console.html'); await sleep(700);
    const now = await bounds(), con = now.find(v => /console/.test(v.url)), page = now.find(v => /^$|8123/.test(v.url) || !/bar|console/.test(v.url)), was = before.find(v => !/bar/.test(v.url));
    check('below the page, which gets shorter by as much', !!con && con.height === 300 && page.height === was.height - 300 && con.y === page.y + page.height, JSON.stringify(now)); check('nothing but our window: the launcher stayed away', await seen() === '{"launcher":false,"st":1}', await seen());
    const rows = () => C.ev(`document.querySelectorAll('.log-row').length`), text = () => C.ev(`document.querySelector('#console').textContent`); check('the server\'s lines are there', await rows() > 5 && /listening/.test(await text()), String(await rows()));
    check('nothing twice', await C.ev(`(l => l.length - new Set(l).size)([...document.querySelectorAll('.log-row .text')].map(n => n.textContent).filter(t => /listening on/.test(t)))`) === 0);
    await a.launcher.ev(`await D.saveSettings({ consoleColors: { app: '#12ab34', nothing: 'x' }, consoleFontSize: 15 }); 'ok'`); await sleep(400);
    check('colours and size reach it at once', await C.ev(`getComputedStyle(document.querySelector('.l-app')).color`) === 'rgb(18, 171, 52)' && await C.ev(`getComputedStyle(document.querySelector('#console')).fontSize`) === '15px'); check('only real colours are kept', JSON.stringify(settings().consoleColors) === '{"app":"#12ab34"}', JSON.stringify(settings().consoleColors));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'console.png'), Buffer.from((await C.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
    await C.ev(`stConsole.act('drag-start'); stConsole.act('drag', 120); stConsole.act('drag-end'); 'ok'`); await sleep(300); check('its edge dragged: taller, and kept', (await bounds()).find(v => /console/.test(v.url))?.height === 420 && settings().stConsoleHeight === 420, JSON.stringify(await bounds())); await C.ev(`stConsole.act('drag-start'); stConsole.act('drag', 5000); 'ok'`); await sleep(200); check('the page keeps its share', (await bounds()).find(v => /console/.test(v.url)).height <= was.height * 0.72); await C.ev(`stConsole.act('reset'); 'ok'`);
    // The arrows (Batch 62): two made-up requests between other lines
    await M(`((wc, at) => { const L = (s, src = 'out') => s.split('\\n').map(text => ({ at, src, text })), R = n => L("Chat Completion request: {\\n  model: 'glm-5',\\n  messages: [\\n    { role: 'user', content: 'Test " + n + "' }\\n  ]\\n}"), F = n => Array.from({ length: 30 }, (_, i) => L('Test line ' + n + '.' + i)).flat(); wc.send('server-log', [...R(1), ...F(1), ...R(2), ...F(2)]); return 1; })(of(${CON}), Date.now())`); await sleep(400);
    const reqAt = () => C.ev(`(b => [...b.querySelectorAll('.log-row')].filter(n => /^Request to the AI/.test(n.querySelector('.text').textContent)).slice(-2).map(n => Math.round(n.getBoundingClientRect().top - b.getBoundingClientRect().top)))(document.querySelector('#console'))`), press = async k => { await key(CON, k, ['control']); await sleep(300); return reqAt(); };
    await press('End'); let r = await press('Up'); check('Ctrl+Up: the newest request at the top', Math.abs(r[1]) <= 4, JSON.stringify(r)); r = await press('Up'); check('again: the one before', Math.abs(r[0]) <= 4, JSON.stringify(r)); await C.ev(`document.querySelector('.log-rail .down').click(); 'ok'`); await sleep(300); r = await reqAt(); check('the arrow down: the next one', Math.abs(r[1]) <= 4, JSON.stringify(r)); await C.ev(`document.querySelector('.log-rail .end').click(); 'ok'`); await sleep(300); check('and to the newest line', await C.ev(`(b => b.scrollHeight - b.clientHeight - b.scrollTop < 3)(document.querySelector('#console'))`));
    await key(CON, 'f', ['control']); check('Ctrl+F there searches the console, not the chat', await C.ev(`document.activeElement?.id`) === 'logSearch'); await key(CON, '`', ['control']); check('Ctrl+` closes it again, the page is as before', await until(`!of(${CON})`) && JSON.stringify((await bounds()).find(v => !/bar/.test(v.url))) === JSON.stringify(was)); C.close();

    // ---- An error nobody saw ----
    const bar = await a.page('stbar.html'), dot = () => bar.ev(`!document.querySelector('#consoleDot').hidden`); check('no dot yet, or one from the start', typeof await dot() === 'boolean');
    await bar.ev(`document.querySelector('#btnConsole').click(); 'ok'`); check('the button in the top bar opens it too', await until(`!!of(${CON})`)); await sleep(300); check('pressed', await bar.ev(`document.querySelector('#btnConsole').getAttribute('aria-pressed')`) === 'true'); await bar.ev(`document.querySelector('#btnConsole').click(); 'ok'`); await until(`!of(${CON})`); check('seen: no dot', !await dot());
    await a.launcher.ev(`await D.repair('no-such-tool').catch(() => {}); 'ok'`); await P.ev(`fetch('/api/backends/chat-completions/generate', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:9', model: 'none', messages: [] }) }).catch(() => {}); 'ok'`); let dotted = false; for (let i = 0; i < 40 && !dotted; i++) { dotted = await dot(); await sleep(250); } check('an error: a dot', dotted);
    await bar.ev(`document.querySelector('#btnConsole').click(); 'ok'`); await until(`!!of(${CON})`); const C2 = await a.page('console.html'); await sleep(600); check('the error says what it means', /start it first|broke off|Nothing answers/.test(await C2.ev(`[...document.querySelectorAll('.means')].map(n => n.textContent).join('|')`)), await C2.ev(`[...document.querySelectorAll('.l-err')].map(n => n.textContent).join('|').slice(0, 300)`)); C2.close(); await key(CON, '`', ['control']); check('and the dot is gone', !await dot());

    // ---- Back to the launcher, and away again ----
    await key(PAGE, '`', ['control', 'shift']); check('Ctrl+Shift+` brings the launcher', await until(`L.isVisible()`)); check('without a button in the taskbar', await M(`global.skip`) === true); await M(`(L.minimize(), 1)`); check('minimized: it hides', await until(`!L.isVisible() || L.isMinimized()`) && await until(`!L.isVisible()`), await seen());
    await bar.ev(`document.querySelector('#barLogo').click(); 'ok'`); check('the logo brings it, not minimized', await until(`L.isVisible() && !L.isMinimized()`), await seen()); await a.launcher.ev(`document.querySelector('#btnOpen').click(); 'ok'`); check('"Show SillyTavern": away again', await until(`!L.isVisible()`), await seen());
    await M(`(app.emit('second-instance', {}, ['x.exe']), 1)`); await sleep(400); check('the app\'s icon clicked again: SillyTavern, not the launcher', await seen() === '{"launcher":false,"st":1}', await seen());
    await a.launcher.ev(`await D.saveSettings({ oneWindow: false }); 'ok'`); check('switched off: both, with a button', await until(`L.isVisible()`) && await M(`global.skip`) === false, await seen()); await a.launcher.ev(`await D.saveSettings({ oneWindow: true }); 'ok'`); await a.launcher.ev(`await D.openST(); 'ok'`); check('and on again', await until(`!L.isVisible()`));
    bar.close(); P.close(); await M(`(S[0].close(), 1)`); check('SillyTavern closed: the launcher is back, with its button', await until(`L.isVisible() && !S.length`) && await M(`global.skip`) === false, await seen());
    check('its console has the lines too', await a.launcher.ev(`document.querySelectorAll('#console .log-row').length`) > 5); if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'launcher.png'), Buffer.from((await a.launcher.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); }
finish();
