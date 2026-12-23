// Panels pinned in SillyTavern itself (its own pins, saved in its account storage)
// with SillyTavern+: the pins rest while the strip is on and are back when it is off.
//   node tests/app/nativepins.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const FILE = path.join(CLONE, 'data', 'default-user', 'settings.json'), KEYS = ['NavLockOn', 'NavOpened', 'LNavLockOn', 'LNavOpened'];
const store = on => { const s = JSON.parse(fs.readFileSync(FILE, 'utf8')); s.accountStorage ||= {}; for (const k of KEYS) { if (on) s.accountStorage[k] = 'true'; else delete s.accountStorage[k]; } fs.writeFileSync(FILE, JSON.stringify(s, null, 4)); };
store(true);
let a;
try {
    a = await launch({ name: 'nativepins', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    for (let i = 0; i < 300; i++) { if (await P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('#chat .welcomePanel')`).catch(() => 0)) break; await sleep(200); }
    await sleep(3000);
    const pins = () => P.ev(`({ on: !!document.querySelector('[data-stdesk-part="chatscreen"]'), pinned: document.querySelectorAll('.drawer-content.pinnedOpen').length, icons: document.querySelectorAll('.drawerPinnedOpen').length, open: document.querySelectorAll('.drawer-content.openDrawer').length, saved: ['NavLockOn', 'LNavLockOn'].map(k => SillyTavern.getContext().accountStorage.getItem(k)).join() })`);
    const layout = 'window.__stDesktopPageKit.parts.layout';
    const p1 = await pins();
    check('SillyTavern+ is on, its panels open one at a time', p1.on && !p1.pinned && !p1.icons && p1.open <= 1, JSON.stringify(p1));
    await P.ev(`${layout}.disable(); 'ok'`); await sleep(400);
    const p2 = await pins();
    check('off brings the pins back', !p2.on && p2.pinned === 2 && p2.icons === 2, JSON.stringify(p2));
    const again = await P.ev(`String(${layout}.enable({ strip: true, quickBar: true }))`); await sleep(600);
    const p3 = await pins();
    check('on works again, and SillyTavern\'s own setting is untouched', again === 'on' && p3.on && !p3.pinned && !p3.icons && p3.saved === 'true,true', JSON.stringify({ again, p3 }));
    const quick = await P.ev(`String(${layout}.enable({ strip: false, quickBar: true }))`); await sleep(400);
    const p4 = await pins();
    check('the header without the strip still leaves pinned panels alone', /^not possible/.test(quick) && p4.pinned === 2, JSON.stringify({ quick, p4 }));
} finally { if (a) await a.quit(); await sleep(800); store(false); }
finish();
