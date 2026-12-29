// The prompt list, the prompt editor and the graph go into the page when they are used, not with every page (page/later.js).
//   node tests/app/later.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. 150 made-up prompts; clone restored on exit.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE), J = JSON.stringify, NAME = 'Later test', FILE = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings', `${NAME}.json`);
fs.rmSync(FILE, { force: true });

let a, P;
const K = 'window.__stDesktopPageKit', pm = `SillyTavern.getContext().getPresetManager('openai')`;
const until = async (e, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const waiting = () => P.ev(`['promptmgr', 'nodestudio', 'prompteditor'].map(id => { const p = ${K}.parts[id]; return p ? (p.later ? 'waits' : 'there') : 'none'; }).join()`);
const ready = () => until(`!!${K}?.parts?.prompteditor?.isOn?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000);
const ROWS = `(document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot?.querySelectorAll('.row').length || 0)`, OPEN = `document.querySelector('#left-nav-panel').classList.contains('openDrawer')`;
const click = async sel => {
    const [x, y] = await P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2])((${sel}).getBoundingClientRect())`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
};
const reload = async () => { await P.ev(`window.__old = 1; setTimeout(() => location.reload(), 10); 'ok'`); await until('!window.__old', 20000); await ready(); await sleep(1500); };

try {
    a = await launch({ name: 'later', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await P.ev(`await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        for (let i = 0; i < 150; i++) { b.prompts.push({ identifier: 'later-' + i, name: 'Prompt ' + i, role: 'system', content: 'Text ' + i + ' for {{char}}.', system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 }); o.push({ identifier: 'later-' + i, enabled: true }); }
        await p.savePreset(${J(NAME)}, b); p.selectPreset(p.findPreset(${J(NAME)}));
    })(); 'ok'`);
    await until(`${pm}.getSelectedPresetName() === ${J(NAME)}`);
    await sleep(1500); await reload();

    // ---- a page nobody used them in ----
    check('after a start none of the three is in the page', await waiting() === 'waits,waits,waits', await waiting());
    check('and the page has nothing of them', await P.ev(`${ROWS} === 0 && !document.querySelector('[data-stdesk-part="prompteditor"], [data-stdesk-part="nodestudio"], .stdesk-pm-chk') && !document.body.classList.contains('stdesk-pe-soon')`));

    // ---- the panel "Presets" opens ----
    // (SillyTavern's own list must not be seen on the way there: looked at in every frame)
    await P.ev(`window.__seen = 0; window.__took = 0; { const from = performance.now(), look = () => { const l = document.querySelector('#completion_prompt_manager'), open = ${OPEN}; if (open && l?.getClientRects().length && getComputedStyle(l).visibility === 'visible') window.__seen++; if (open && !window.__at) window.__at = performance.now(); if (${ROWS} > 100) window.__took = performance.now() - window.__at; else if (performance.now() - from < 9000) requestAnimationFrame(look); }; look(); } 'ok'`);
const RAIL = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
    await click(`${RAIL}.querySelector('.rail [data-panel="ai"]')`); await sleep(500); // (without a connection that is the tab "Connection")
    if (!await P.ev(OPEN)) await click(`${RAIL}.querySelector('[data-guide="layout-tab-presets"]')`);
    check('the panel opens and our list is there', await until(`${OPEN} && window.__took > 0`), `${Math.round(await P.ev('window.__took'))} ms after the panel opened`);
    check('SillyTavern\'s own list is never seen on the way', await P.ev('window.__seen') === 0, String(await P.ev('window.__seen')));
    check('the graph still waits', await waiting() === 'there,waits,there', await waiting());
    check('the panel is no longer watched, nothing is hidden by the stand-in', await P.ev(`${K}.later.state().held.join() === 'nodestudio' && !document.body.classList.contains('stdesk-pe-soon')`));

    // ---- the text, the graph ----
    check('a prompt opens', await P.ev(`await ${K}.parts.prompteditor.open({ id: 'later-3' })`) === true && await P.ev(`${K}.parts.prompteditor.getState().current`) === 'later-3');
    await P.ev(`${K}.parts.prompteditor.setView('graph'); 'ok'`);
    check('"Graph" brings the graph', await until(`${K}.parts.nodestudio.getState().open === true && ${K}.parts.nodestudio.getState().domMounted === true`) && await waiting() === 'there,there,there', await waiting());
    await P.ev(`${K}.parts.prompteditor.close(); 'ok'`);

    // ---- one step from anywhere else ----
    await P.ev(`if (${OPEN}) document.querySelector('#leftNavDrawerIcon').click(); 'ok'`); await until(`!${OPEN}`); await reload();
    check('after a reload they wait again', await waiting() === 'waits,waits,waits', await waiting());
    check('straight to the graph from a closed panel', await P.ev(`await ${K}.parts.prompteditor.open({ view: 'graph' })`) === true && await until(`${K}.parts.nodestudio.getState().open === true`), await waiting());
    await P.ev(`${K}.parts.prompteditor.close(); 'ok'`);
    await reload();
    check('the search box finds "Edit prompts" while they wait', await P.ev(`${K}.parts.prompteditor.isOn() && ${K}.parts.prompteditor.canOpen() && !!${K}.parts.prompteditor.later`));

    // ---- the switch ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    check('switched off while they wait: nothing of them stays', await until(`['promptmgr', 'nodestudio', 'prompteditor'].every(id => !${K}.parts[id]) && ${K}.later.state().held.length === 0`), await waiting());
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: true } }); 'ok'`);
    check('on again: they wait again', await until(`!!${K}.parts.prompteditor?.later`) && await waiting() === 'waits,waits,waits', await waiting());
    await P.ev(`document.querySelector('#leftNavDrawerIcon').click(); 'ok'`);
    check('and come when the panel opens', await until(`${ROWS} > 100`), await waiting());

    // ---- pinned open ----
    await P.ev(`const lock = document.querySelector('#lm_button_panel_pin'); if (!lock.checked) lock.click(); 'ok'`); await sleep(1500);
    await reload();
    check('the panel is pinned open: the list is there by itself', await P.ev(OPEN) && await until(`${ROWS} > 100`), await waiting());
    check('and the graph waits all the same', await waiting() === 'there,waits,there', await waiting());
} catch (e) {
    check('no error', false, String(e.stack || e));
} finally {
    try { P?.close(); await a?.quit(); } catch { /* gone */ }
    fs.rmSync(FILE, { force: true });
    keep();
}
finish();
