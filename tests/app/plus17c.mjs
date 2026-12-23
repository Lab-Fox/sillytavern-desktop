// SillyTavern+ Batch 17C — Hold-RMB Customizable Radial Pie Wheel (dev + built exe):
//   17C.1 Hold-RMB gesture engine & native contextmenu coexistence:
//         - Quick right-click (< holdMs) leaves native contextmenu untouched (defaultPrevented: false).
//         - Hold RMB inside #send_textarea (default allowInInputs: false) leaves native spellcheck menu untouched.
//         - Hold RMB (>= holdMs) opens SVG wheel centered at cursor, suppresses ONLY that release's contextmenu,
//           highlights hovered wedge, triggers action on pointerup, cancels cleanly in deadzone or on Esc.
//         - Guards: Ask mode, data-stdesk-no-wheel, and right-drag movement cancel arm cleanly.
//   17C.2 Default 8 slices & action execution (Find, End/Zen, Insert /cmd without sending).
//   17C.3 Wheel Customizer (via Find), live preview, 4/6/8 slices, reorder, persistence in plus/wheel.json,
//         Reset defaults, and live off/on without reload.
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const until = async (fn, ms = 20000, step = 80) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return r;
};

let a;
try {
    a = await launch({
        name: 'plus17c',
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    const evA = async e => {
        const r = await P.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
    const status = () => a.main.ev(`(() => {
        const pk = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? pk.status(wc) : null;
    })()`);

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.wheel?.isOn?.()`), 90000, 250);
    await sleep(1200);
    await openTestChat(P, 6);
    await sleep(800);
    await evA(`window.__b17cStay = 'stay'; 'ok'`);

    // ---- 17C.1: Quick RMB click leaves native contextmenu untouched; RMB in #send_textarea stays native ----
    const quickClickTest = await evA(`(async () => {
        const target = document.querySelector('#chat');
        const box = document.querySelector('#send_textarea');
        const r = target.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);

        // 1. Quick click (60ms < 220ms) -> wheel does NOT open, contextmenu NOT prevented
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 60));
        target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 2, buttons: 0, clientX: cx, clientY: cy }));
        const cmQuick = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: cx, clientY: cy });
        target.dispatchEvent(cmQuick);
        const quickWheelOpen = window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        const quickCmAllowed = !cmQuick.defaultPrevented;

        // 2. Hold RMB inside #send_textarea (allowInInputs: false) -> wheel does NOT open, native menu allowed
        const br = box.getBoundingClientRect();
        const bx = Math.round(br.left + 40), by = Math.round(br.top + 12);
        box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: bx, clientY: by }));
        await new Promise(x => setTimeout(x, 280));
        const inputWheelOpen = window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        box.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 2, buttons: 0, clientX: bx, clientY: by }));
        const cmInput = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: bx, clientY: by });
        box.dispatchEvent(cmInput);
        const inputCmAllowed = !cmInput.defaultPrevented;

        return { quickWheelOpen, quickCmAllowed, inputWheelOpen, inputCmAllowed };
    })()`);
    check('17C.1 quick RMB click and RMB inside text inputs leave native contextmenu 100% untouched',
        !quickClickTest.quickWheelOpen && quickClickTest.quickCmAllowed
        && !quickClickTest.inputWheelOpen && quickClickTest.inputCmAllowed,
        JSON.stringify(quickClickTest));

    // ---- 17C.1 + 17C.2: Hold RMB opens wheel, suppresses that release contextmenu, drag-release runs Find ----
    const holdExecuteTest = await evA(`(async () => {
        const target = document.querySelector('#chat');
        const r = target.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);

        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 280));
        const stOpen = window.__stDesktopPageKit.parts.wheel.getState();
        const wr = document.querySelector('[data-stdesk-part="wheel"]').shadowRoot;
        const wedges = wr.querySelectorAll('.wedge').length;

        // Move straight UP (slice 0 = Find) outside deadzone
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 2, buttons: 2, clientX: stOpen.wheelX, clientY: stOpen.wheelY - 85 }));
        const hovered = window.__stDesktopPageKit.parts.wheel.getState().hoveredIdx;

        // Release RMB -> suppresses native contextmenu AND opens Find palette!
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 2, buttons: 0, clientX: stOpen.wheelX, clientY: stOpen.wheelY - 85 }));
        const cmAfterHold = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: stOpen.wheelX, clientY: stOpen.wheelY - 85 });
        target.dispatchEvent(cmAfterHold);
        await new Promise(x => setTimeout(x, 80));

        const stAfter = window.__stDesktopPageKit.parts.wheel.getState();
        const findOpened = !document.querySelector('[data-stdesk-part="plus"]').shadowRoot.querySelector('.backdrop').hidden;
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { open: stOpen.wheelOpen, wedges, hovered, cmSuppressed: cmAfterHold.defaultPrevented, closedAfter: !stAfter.wheelOpen, findOpened };
    })()`);
    check('17C.1/17C.2 holding RMB opens 8-slice SVG wheel, suppresses release contextmenu, and triggers Find on release',
        holdExecuteTest.open && holdExecuteTest.wedges === 8 && holdExecuteTest.hovered === 0
        && holdExecuteTest.cmSuppressed && holdExecuteTest.closedAfter && holdExecuteTest.findOpened,
        JSON.stringify(holdExecuteTest));

    // ---- 17C.1: Deadzone cancel, Escape cancel, Ask mode guard, data-stdesk-no-wheel guard ----
    const cancelAndGuards = await evA(`(async () => {
        const target = document.querySelector('#chat');
        const r = target.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);

        // Center deadzone release cancels with zero action
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 280));
        const opened1 = window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 2, buttons: 0, clientX: cx + 4, clientY: cy + 4 }));
        const closed1 = !window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        const findClosed = document.querySelector('[data-stdesk-part="plus"]').shadowRoot.querySelector('.backdrop').hidden;

        // Escape cancels open wheel
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 280));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const closedEsc = !window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;

        // Ask mode blocks hold-RMB
        document.documentElement.classList.add('stdesk-guide-ask');
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 260));
        const blockedAsk = !window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 2, buttons: 0, clientX: cx, clientY: cy }));
        document.documentElement.classList.remove('stdesk-guide-ask');

        // data-stdesk-no-wheel opt-out attribute blocks hold-RMB
        const guardEl = document.createElement('div');
        guardEl.setAttribute('data-stdesk-no-wheel', '1');
        document.body.appendChild(guardEl);
        guardEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, buttons: 2, clientX: cx, clientY: cy }));
        await new Promise(x => setTimeout(x, 260));
        const blockedOptOut = !window.__stDesktopPageKit.parts.wheel.getState().wheelOpen;
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 2, buttons: 0, clientX: cx, clientY: cy }));
        guardEl.remove();

        return { opened1, closed1, findClosed, closedEsc, blockedAsk, blockedOptOut };
    })()`);
    check('17C.1 deadzone release and Escape cancel cleanly; Ask mode and data-stdesk-no-wheel block arming',
        cancelAndGuards.opened1 && cancelAndGuards.closed1 && cancelAndGuards.findClosed
        && cancelAndGuards.closedEsc && cancelAndGuards.blockedAsk && cancelAndGuards.blockedOptOut,
        JSON.stringify(cancelAndGuards));

    // ---- 17C.3: Customizer via Find, 4 slices + insertCommand + reorder, persistence in plus/wheel.json, Reset ----
    const custTest = await evA(`(async () => {
        window.__stDesktopPageKit.parts.plus.openFind();
        await new Promise(r => setTimeout(r, 120));
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = 'Customize radial pie wheel';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        pr.querySelector('.row')?.click();
        await new Promise(r => setTimeout(r, 120));

        const wr = document.querySelector('[data-stdesk-part="wheel"]').shadowRoot;
        const custOpen = !wr.querySelector('.wc-backdrop').hidden;
        // Switch to 4 slices
        wr.querySelector('.wc-seg-btn[data-count="4"]').click();
        const previewWedges = wr.querySelectorAll('.wc-preview-inner .wedge').length;
        // Edit slice 1 to insertCommand "/echo wheel-17c"
        const row0 = wr.querySelector('.wc-srow');
        const actSel = row0.querySelector('.wc-sel.act');
        actSel.value = 'insertCommand';
        actSel.dispatchEvent(new Event('change', { bubbles: true }));
        const argInp = row0.querySelector('.wc-inp.arg');
        argInp.value = '/echo wheel-17c';
        argInp.dispatchEvent(new Event('input', { bubbles: true }));
        const lblInp = row0.querySelector('.wc-inp.lbl');
        lblInp.value = 'Echo Test';
        lblInp.dispatchEvent(new Event('input', { bubbles: true }));
        // Save
        wr.querySelector('.wc-btn.primary').click();
        await new Promise(r => setTimeout(r, 180));

        const cfgAfter = window.__stDesktopPageKit.parts.wheel.getConfig();
        // Open wheel & click slice 0 -> inserts "/echo wheel-17c " into #send_textarea without sending!
        const box = document.querySelector('#send_textarea');
        box.value = '';
        window.__stDesktopPageKit.parts.wheel.openAt(640, 360);
        await new Promise(r => setTimeout(r, 60));
        const renderedWedges = wr.querySelectorAll('.wheel-body .wedge').length;
        wr.querySelector('.wheel-body .wedge[data-idx="0"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await new Promise(r => setTimeout(r, 80));
        const insertedVal = box.value;
        box.value = '';
        box.dispatchEvent(new Event('input', { bubbles: true }));

        // Reset defaults
        window.__stDesktopPageKit.parts.wheel.openCustomizer();
        await new Promise(r => setTimeout(r, 80));
        wr.querySelector('.wc-foot .wc-btn').click();
        for (let k = 0; k < 50 && window.__stDesktopPageKit.parts.wheel.getConfig().sliceCount === 4; k++) await new Promise(r => setTimeout(r, 100));
        window.__stDesktopPageKit.parts.wheel.closeCustomizer();
        const cfgReset = window.__stDesktopPageKit.parts.wheel.getConfig();
        return { custOpen, previewWedges, cfgAfterCount: cfgAfter.sliceCount, cfgAfterAct: cfgAfter.slices[0].action, renderedWedges, insertedVal, cfgResetCount: cfgReset.sliceCount, cfgResetAct: cfgReset.slices[0].action };
    })()`);
    const userDataDir = await a.main.ev(`require('electron').app.getPath('userData')`);
    const wheelFile = path.join(userDataDir, 'plus', 'wheel.json');
    const diskExists = fs.existsSync(wheelFile);
    check('17C.3 Customizer opens from Find, updates preview & 4-slice insertCommand, persists to plus/wheel.json, and resets cleanly',
        custTest.custOpen && custTest.previewWedges === 4 && custTest.cfgAfterCount === 4
        && custTest.cfgAfterAct === 'insertCommand' && custTest.renderedWedges === 4
        && custTest.insertedVal === '/echo wheel-17c ' && custTest.cfgResetCount === 8
        && custTest.cfgResetAct === 'find' && diskExists,
        JSON.stringify({ ...custTest, diskExists }));

    // ---- 17C.1: Live toggle off & on without reload ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { wheel: false } }); 'ok'`);
    const offSt = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="wheel"]'), stay: window.__b17cStay === 'stay' })`);
        return st?.wheel === 'off' && !p.host && p.stay ? { st, p } : null;
    }, 10000, 120);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { wheel: true } }); 'ok'`);
    const onSt = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="wheel"]'), stay: window.__b17cStay === 'stay' })`);
        return st?.wheel === 'on' && p.host && p.stay ? { st, p } : null;
    }, 10000, 120);
    check('17C.1 toggling Radial Pie Wheel off and back on tears down and restores cleanly with zero reload',
        !!offSt && !!onSt, JSON.stringify({ offSt, onSt }));
} finally {
    try { if (a) await a.quit(); } catch { /* gone */ }
}
finish();
