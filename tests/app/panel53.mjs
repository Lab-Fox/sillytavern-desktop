// Batch 53: only the text opens — non-modal docked text pane beside the Presets panel.
//   node tests/app/panel53.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up preset; clone restored on exit.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const J = JSON.stringify;
const NAME = 'P53 test';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const clean = () => fs.rmSync(path.join(DIR, `${NAME}.json`), { force: true });
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', C = 'SillyTavern.getContext()', PM = `(await import('/scripts/openai.js')).promptManager`;
const pm = `${C}.getPresetManager('openai')`;
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`;
const PE = `document.querySelector('[data-stdesk-part="prompteditor"]')?.shadowRoot`;
const PEH = `document.querySelector('[data-stdesk-part="prompteditor"]')`;
const row = id => `${PL}.querySelector('.row[data-id="${id}"]')`;
const until = async (e, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(70)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async (name, clip = null) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const opts = clip ? { format: 'png', clip } : { format: 'png' };
    const { result } = await P.send('Page.captureScreenshot', opts);
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
};
const clickEl = async sel => {
    await until(`!!(${sel})`, 4000);
    const pt = await P.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + Math.min(40, r.width / 2), r.top + r.height / 2]; })(${sel})`); // (the icons of the chosen row lie over the end of its name)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await P.send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    }
    await sleep(200);
};
const key = async (k, modifiers = 0, code = k) => {
    const CODES = { Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35 };
    const vk = CODES[k] || k.toUpperCase().charCodeAt(0);
    await P.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers });
    await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
    await sleep(160);
};

try {
    a = await launch({ name: 'panel53', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!${K}?.prompteditor?.isOn?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await openTestChat(P, 4);
    await sleep(400);

    // Seed synthetic preset
    await P.ev(`localStorage.removeItem('stdesk-pe'); await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default'));
        b.prompts.push(
            { identifier: 'p53-a', name: 'Scene tone', role: 'system', content: 'Keep the scene calm and grounded for {{char}}.', system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 },
            { identifier: 'p53-b', name: 'Dialogue pace', role: 'system', content: 'Write crisp dialogue with {{user}}.', system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 },
            { identifier: 'p53-c', name: 'Ending note', role: 'user', content: 'Stop on a quiet beat.', system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 },
        );
        const o = b.prompt_order.find(x => x.character_id === 100001).order;
        o.push({ identifier: 'p53-a', enabled: true }, { identifier: 'p53-b', enabled: true }, { identifier: 'p53-c', enabled: true });
        await p.savePreset(${J(NAME)}, b);
        p.selectPreset(p.findPreset(${J(NAME)}));
    })(); 'ok'`);
    await until(`${pm}.getSelectedPresetName() === ${J(NAME)}`, 5000);
    await sleep(400);

    // Open Presets panel
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`);
    await until(`!!${row('p53-a')}`, 8000);
    await sleep(300);

    // 1. Click a prompt row -> docked text pane opens beside #left-nav-panel (no second list, non-modal)
    await clickEl(`${row('p53-a')}.querySelector('.name')`);
    await until(`${K}.prompteditor.getState().open && !${PE}.querySelector('.win').hidden`, 6000);
    await sleep(350);
    const docked = await P.ev(`(() => {
        const panel = document.querySelector('#left-nav-panel').getBoundingClientRect();
        const win = ${PE}.querySelector('.win').getBoundingClientRect();
        const views = [...${PE}.querySelectorAll('.head .seg button')].map(b => b.textContent.trim());
        const chatBox = document.querySelector('#sheld').getBoundingClientRect();
        return {
            hasOldList: !!${PE}.querySelector('.left, .list, .tools, .find'),
            hasBackdrop: !!${PE}.querySelector('.backdrop'),
            role: ${PE}.querySelector('.win').getAttribute('role'),
            modal: ${PE}.querySelector('.win').getAttribute('aria-modal'),
            panelRight: Math.round(panel.right),
            winLeft: Math.round(win.left),
            winW: Math.round(win.width),
            winH: Math.round(win.height),
            chatRight: Math.round(chatBox.right),
            hasEdgeSplit: !!${PE}.querySelector('.split.edge') && !${PE}.querySelector('.split.edge').hidden,
            title: ${PE}.querySelector('.title').value,
            views,
            hasSize: !!${PE}.querySelector('.size')?.textContent?.trim(),
            hasFull: !!${PE}.querySelector('.full'),
            hasClose: !!${PE}.querySelector('.x'),
            focusedRow: ${PL}.activeElement?.closest?.('.row')?.dataset?.id || '',
        };
    })()`);
    check('docked pane sits right beside #left-nav-panel with no second list and non-modal role',
        !docked.hasOldList && !docked.hasBackdrop && docked.role === 'region' && !docked.modal &&
        Math.abs(docked.winLeft - docked.panelRight) <= 2 && docked.winW >= 340 && docked.chatRight > docked.winLeft + docked.winW &&
        docked.hasEdgeSplit && docked.title === 'Scene tone' &&
        docked.views.join('|') === 'Text|Graph|What is sent' && docked.hasSize && docked.hasFull && docked.hasClose,
        JSON.stringify(docked));
    await shot('b53-docked', { x: 0, y: 0, width: Math.min(1500, docked.winLeft + docked.winW + 120), height: 860, scale: 1 });

    // 2. Clicking next prompt switches text pane without reopening
    await clickEl(`${row('p53-b')}.querySelector('.name')`);
    await until(`${PE}.querySelector('.title').value === 'Dialogue pace'`, 4000);
    check('next click switches text pane cleanly', await P.ev(`${K}.prompteditor.getState().current`) === 'p53-b');

    // 3. Arrow keys move in the list and text follows while focus stays in the list
    await P.ev(`${row('p53-b')}.querySelector('.name').focus(); 'ok'`);
    await key('ArrowDown');
    await until(`${PE}.querySelector('.title').value === 'Ending note'`, 4000);
    const arrowState = await P.ev(`({ cur: ${K}.prompteditor.getState().current, focusRow: ${PL}.activeElement?.closest?.('.row')?.dataset?.id || '' })`);
    check('ArrowDown moves list selection and text pane follows with focus in list', arrowState.cur === 'p53-c' && arrowState.focusRow === 'p53-c', JSON.stringify(arrowState));
    await key('ArrowUp');
    await until(`${PE}.querySelector('.title').value === 'Dialogue pace'`, 4000);
    check('ArrowUp switches back to previous prompt', await P.ev(`${K}.prompteditor.getState().current`) === 'p53-b');

    // 4. Enter moves focus into editor; Esc returns to list; second Esc closes pane
    await key('Enter');
    await until(`!!${PE}.querySelector('.text cm-editor, .text .cm-editor') || ${PE}.activeElement?.matches?.('.cm-content')`, 6000);
    await sleep(250);
    const inEd = await P.ev(`!!${PE}.querySelector('.text')?.contains(${PE}.activeElement) || ${PE}.activeElement?.closest?.('.pane') === ${PE}.querySelector('.pane')`);
    check('Enter moves focus into the text editor', inEd);
    await key('Escape');
    await sleep(180);
    const afterEsc1 = await P.ev(`({ open: ${K}.prompteditor.getState().open, focusRow: ${PL}.activeElement?.closest?.('.row')?.dataset?.id || '' })`);
    check('first Escape returns focus to the list row without closing pane', afterEsc1.open && afterEsc1.focusRow === 'p53-b', JSON.stringify(afterEsc1));
    await key('Escape');
    await sleep(180);
    check('second Escape closes the text pane', await P.ev(`!${K}.prompteditor.getState().open`));

    // 5. Reopen and test width resize via right-edge splitter + persistence + double-click reset
    await clickEl(`${row('p53-a')}.querySelector('.name')`);
    await until(`${K}.prompteditor.getState().open`, 4000);
    const w0 = await P.ev(`Math.round(${PE}.querySelector('.win').getBoundingClientRect().width)`);
    await P.ev(`${PE}.querySelector('.split.edge').focus(); 'ok'`);
    await key('ArrowRight', 8); // Shift+Right = +80px
    await sleep(150);
    const w1 = await P.ev(`Math.round(${PE}.querySelector('.win').getBoundingClientRect().width)`);
    check('right-edge splitter resizes pane width with Shift+ArrowRight', w1 > w0 + 40, `${w0} -> ${w1}`);
    await clickEl(`${PE}.querySelector('.x')`);
    await sleep(180);
    await clickEl(`${row('p53-a')}.querySelector('.name')`);
    await until(`${K}.prompteditor.getState().open`, 4000);
    const w2 = await P.ev(`Math.round(${PE}.querySelector('.win').getBoundingClientRect().width)`);
    check('resized width is remembered across close and reopen', Math.abs(w2 - w1) <= 2, `${w1} -> ${w2}`);
    // Double-click resets
    const sp = await P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2])(${PE}.querySelector('.split.edge').getBoundingClientRect())`);
    for (const count of [1, 2]) {
        await P.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sp[0], y: sp[1], button: 'left', clickCount: count });
        await P.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sp[0], y: sp[1], button: 'left', clickCount: count });
    }
    await sleep(150);
    const wReset = await P.ev(`Math.round(${PE}.querySelector('.win').getBoundingClientRect().width)`);
    check('double-click on splitter resets pane width', Math.abs(wReset - w0) <= 2, `${w0} -> ${wReset}`);

    // 6. What is sent view beside the list
    await clickEl(`${PE}.querySelector('.seg [data-view="sent"]')`);
    await until(`${K}.prompteditor.getState().view === 'sent' && !${PE}.querySelector('.sent').hidden`, 6000);
    await sleep(300);
    check('What is sent renders beside the Presets panel', await P.ev(`!${PE}.querySelector('.sent').hidden && ${PEH}.classList.contains('over') === false`));
    await shot('b53-sent', { x: 0, y: 0, width: Math.min(1500, docked.winLeft + w0 + 120), height: 860, scale: 1 });

    // 7. Whole page (⛶) fills viewport and restores
    await clickEl(`${PE}.querySelector('.seg [data-view="list"]')`);
    await until(`${K}.prompteditor.getState().view === 'list'`, 4000);
    await clickEl(`${PE}.querySelector('.full')`);
    await sleep(200);
    const bigInfo = await P.ev(`({ over: ${PEH}.classList.contains('over'), w: Math.round(${PE}.querySelector('.win').getBoundingClientRect().width), role: ${PE}.querySelector('.win').getAttribute('role') })`);
    check('As wide as it gets: up to the edge, and the list stays beside it', !bigInfo.over && bigInfo.w >= 1000 && bigInfo.w <= 1500 - docked.winLeft + 1 && bigInfo.role === 'region', JSON.stringify(bigInfo));
    await shot('b53-big', { x: 0, y: 0, width: 1200, height: 700, scale: 1 });
    await clickEl(`${PE}.querySelector('.full')`);
    await sleep(200);
    check('clicking Whole page again restores docked mode', await P.ev(`!${PEH}.classList.contains('over') && ${PE}.querySelector('.win').getAttribute('role') === 'region'`));

    // 8. Graph fills viewport and Open in the list returns to docked Text beside list
    await clickEl(`${PE}.querySelector('.seg [data-view="graph"]')`);
    check('Graph view expands to whole viewport', await until(`${K}.prompteditor.getState().view === 'graph' && ${PEH}.classList.contains('over')`, 6000));
    await clickEl(`${PE}.querySelector('.seg [data-view="list"]')`);
    check('switching back to Text restores docked pane beside list', await until(`${K}.prompteditor.getState().view === 'list' && !${PEH}.classList.contains('over')`, 6000));

    // 9. Narrow windows (820px and 640px) open over the chat
    await P.send('Emulation.setDeviceMetricsOverride', { width: 820, height: 700, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    const n820 = await P.ev(`({ narrow: ${PEH}.classList.contains('narrow'), left: Math.round(${PE}.querySelector('.win').getBoundingClientRect().left), right: Math.round(${PE}.querySelector('.win').getBoundingClientRect().right), splitHidden: ${PE}.querySelector('.split.edge').hidden })`);
    check('narrow 820px opens over chat with no overflow', n820.narrow && n820.right <= 821 && n820.splitHidden, JSON.stringify(n820));
    await shot('b53-narrow', { x: 0, y: 0, width: 820, height: 700, scale: 1 });
    await P.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 700, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    const n640 = await P.ev(`({ left: Math.round(${PE}.querySelector('.win').getBoundingClientRect().left), right: Math.round(${PE}.querySelector('.win').getBoundingClientRect().right) })`);
    check('narrow 640px beside the strip, with no overflow', n640.left === 60 && n640.right <= 641, JSON.stringify(n640));
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
    await sleep(250);

    // 10. Closing #left-nav-panel closes docked pane; open() reopens both
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.ptitle.left .close').click(); 'ok'`);
    check('closing Presets panel closes the docked pane', await until(`!${K}.prompteditor.getState().open`, 4000));
    await P.ev(`await ${K}.prompteditor.open({ id: 'p53-a', side: 'changes' }); 'ok'`);
    check('open({ side: changes }) auto-opens Presets panel and docked changes view', await until(`${K}.prompteditor.getState().open && document.querySelector('#left-nav-panel').classList.contains('openDrawer') && !${PE}.querySelector('.changes').hidden`, 6000));
    await clickEl(`${PE}.querySelector('.x')`);
    await sleep(150);

    // Clean up preset
    await P.ev(`${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`);
    await sleep(400);
} catch (e) {
    check('ran to the end', false, e?.stack || String(e));
} finally {
    try { P?.close(); } catch {}
    if (a) await a.quit().catch(() => {});
    clean();
    keep.restore?.();
    finish();
}
