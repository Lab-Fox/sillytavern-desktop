// SillyTavern's factory values: what each control of its panels says in a fresh one. shared/stdefaults.js has them, so that the
// panels know what somebody changed (page/panels.js).
//   ST_CLONE=<throwaway SillyTavern in a folder "clones"> ST_RUNS=<folder> node tools/st-defaults.mjs
// Run it after an update of SillyTavern that brings new settings. The clone's user is put aside for that and comes back after.
import fs from 'fs';
import path from 'path';
import { launch, sleep, CLONE, TEST_SETTINGS } from '../tests/app/lib.mjs';

if (!CLONE || !/[\\/]clones[\\/]/.test(CLONE)) { console.log('Set ST_CLONE to a throwaway SillyTavern inside a folder "clones".'); process.exit(1); }
const USER = path.join(CLONE, 'data', 'default-user'), KEPT = path.join(CLONE, 'data', 'default-user.kept'), OUT = path.join(import.meta.dirname, '..', 'shared', 'stdefaults.js');
if (fs.existsSync(KEPT)) { console.log(`STOP: ${KEPT} is there from a run that broke off. Put it back first.`); process.exit(1); }
if (fs.existsSync(USER)) fs.renameSync(USER, KEPT);
let a;
try {
    a = await launch({ name: 'st-defaults', settings: { ...TEST_SETTINGS, plus: false, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    for (let i = 0; i < 400; i++) { if (await P.ev(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && (await import('/script.js')).settingsReady === true && SillyTavern.getContext().characters.length > 0`).catch(() => false)) break; await sleep(250); }
    await sleep(3000);
    const all = await P.ev(`Object.fromEntries([...document.querySelectorAll('#PersonaManagement, #rm_api_block, #left-nav-panel, #AdvancedFormatting, #WorldInfo, #Backgrounds, #user-settings-block')].flatMap(p => [...p.querySelectorAll('input, select, textarea, button, .menu_button')]).filter(e => e.id && !['hidden', 'file'].includes(e.type)).map(e => [e.id, !e.matches('input, select, textarea') ? null : e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.multiple ? [...e.selectedOptions].map(o => o.value).join() : e.value]))`);
    const version = JSON.parse(fs.readFileSync(path.join(CLONE, 'package.json'), 'utf8')).version, names = Object.keys(all).sort();
    if (names.length < 400) throw new Error(`only ${names.length} controls: the page was not ready`);
    fs.writeFileSync(OUT, `// Made by tools/st-defaults.mjs from a fresh SillyTavern ${version}: what its controls say before anybody changed something.\n// null: a button. A control that isn't here is somebody else's (an extension's).\nexport const ST_DEFAULTS = {\n${names.map(n => `    ${JSON.stringify(n)}: ${JSON.stringify(all[n])},`).join('\n')}\n};\n`);
    console.log(`${names.length} controls of SillyTavern ${version}: ${path.relative(process.cwd(), OUT)}`);
} finally {
    if (a) await a.quit();
    await sleep(1500);
    if (fs.existsSync(KEPT)) { fs.rmSync(USER, { recursive: true, force: true }); fs.renameSync(KEPT, USER); }
}
