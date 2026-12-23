// SillyTavern+ Batch 17B — Intuitive UI (Edge-Reveal Sliding Panels, dev + built exe):
//   17B.1 Smart edge-trigger engine: Left/Right/Top hot-zones, corner deadzones,
//         drag/button-held guard, Ask mode guard, open-modal guard, dwell & leave grace,
//         active-interaction lock (typing), Pin & Esc close.
//   17B.2 Default edge assignments (Left=Presets, Right=Characters, Top=Quick Settings HUD),
//         zero chat reflow while peeking, zero native drawer reparenting.
//   17B.3 Customizer modal (accessible via HUD & Find), custom edge assignments (Chats & Strip
//         slide-overs), autoHideChrome clean workspace mode, atomic persistence in plus/intuitive.json,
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
        name: 'plus17b',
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

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.intuitive?.isOn?.()`), 90000, 250);
    await sleep(1200);
    await openTestChat(P, 6);
    await sleep(800);
    await evA(`window.__b17bStay = 'stay'; 'ok'`);

    // With the strip and the header on the screen the edges are quiet; in Zen they come back; set up by the user they stay on.
    const quiet = await evA(`(async () => {
        const I = window.__stDesktopPageKit.parts.intuitive, L = window.__stDesktopPageKit.parts.layout, h = Math.round(innerHeight / 2);
        const hints = () => [...document.querySelector('[data-stdesk-part="intuitive"]').shadowRoot.querySelectorAll('.edge-hint')].filter(x => !x.hidden).length;
        const touch = async () => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: 2, clientY: h, buttons: 0 })); await new Promise(x => setTimeout(x, 260)); const on = I.getState().activeEdge; I.hideEdge(true); window.dispatchEvent(new PointerEvent('pointermove', { clientX: 600, clientY: h, buttons: 0 })); await new Promise(x => setTimeout(x, 60)); return on; };
        const out = { hints: hints(), edge: await touch() };
        L.setZen(true); out.zenHints = hints(); out.zenEdge = await touch(); L.setZen(false); out.after = hints();
        await window.__stDesktopPlus.intuitive('save', { dwellMs: 90 });
        I.disable(); I.enable({ strip: true, quickBar: true, basic: false, completionMode: 'auto' });
        for (let k = 0; k < 40 && !I.getConfig().own; k++) await new Promise(x => setTimeout(x, 50));
        out.own = hints();
        return out;
    })()`);
    check('the edges are quiet beside the strip and the header, alive in Zen, and stay as somebody set them up', quiet.hints === 0 && quiet.edge === null && quiet.zenHints === 3 && quiet.zenEdge === 'left' && quiet.after === 0 && quiet.own === 3, JSON.stringify(quiet));

    // ---- 17B.1 + 17B.2: Left edge reveals Presets overlay without reflowing #sheld, then glides closed ----
    const leftTest = await evA(`(async () => {
        const sheld = document.querySelector('#sheld');
        const beforeLeft = Math.round(sheld.getBoundingClientRect().left);
        const drawer = document.querySelector('#left-nav-panel');
        const parentBefore = drawer.parentElement;
        const vh = window.innerHeight;
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 2, clientY: Math.round(vh / 2), buttons: 0 }));
        await new Promise(x => setTimeout(x, 220));
        const stOpen = window.__stDesktopPageKit.parts.intuitive.getState();
        const peekClass = drawer.classList.contains('stdesk-int-peek') && drawer.classList.contains('stdesk-int-open');
        const sameParent = drawer.parentElement === parentBefore;
        const duringLeft = Math.round(sheld.getBoundingClientRect().left);
        // Verify peeking drawer sits ABOVE the layout rail (x=40, y=200 hits #left-nav-panel, not rail).
        // (it slides in: on a busy PC a little later)
        let paintedAboveRail = false;
        for (let k = 0; k < 30 && !paintedAboveRail; k++) { const hitTop = document.elementFromPoint(40, 200); paintedAboveRail = !!hitTop && (hitTop === drawer || drawer.contains(hitTop)); if (!paintedAboveRail) await new Promise(x => setTimeout(x, 50)); }
        // Move cursor back to chat center -> hides after graceMs (280ms + 170ms anim)
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: Math.round(window.innerWidth / 2), clientY: Math.round(vh / 2), buttons: 0 }));
        await new Promise(x => setTimeout(x, 580));
        const stClosed = window.__stDesktopPageKit.parts.intuitive.getState();
        const cleaned = !drawer.classList.contains('stdesk-int-peek') && !drawer.classList.contains('openDrawer') && !document.body.classList.contains('stdesk-int-peeking');
        return { beforeLeft, duringLeft, stOpen, peekClass, sameParent, paintedAboveRail, stClosed, cleaned };
    })()`);
    check('17B.2 left edge slides Presets in above rail without reflowing chat or reparenting drawer, and glides out on leave',
        leftTest.stOpen.activeEdge === 'left' && leftTest.stOpen.activeTarget === 'presets'
        && leftTest.peekClass && leftTest.sameParent && leftTest.paintedAboveRail && leftTest.beforeLeft === leftTest.duringLeft
        && leftTest.stClosed.activeEdge === null && leftTest.cleaned,
        JSON.stringify(leftTest));

    // ---- 17B.2: Right edge reveals Characters, Top edge reveals Quick Settings HUD ----
    const rightTopTest = await evA(`(async () => {
        const vw = window.innerWidth, vh = window.innerHeight;
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: vw - 2, clientY: Math.round(vh / 2), buttons: 0 }));
        await new Promise(x => setTimeout(x, 220));
        const rightSt = window.__stDesktopPageKit.parts.intuitive.getState();
        const rightDrawerOpen = document.querySelector('#right-nav-panel').classList.contains('stdesk-int-open');
        window.__stDesktopPageKit.parts.intuitive.hideEdge(true);

        window.dispatchEvent(new PointerEvent('pointermove', { clientX: Math.round(vw / 2), clientY: 2, buttons: 0 }));
        await new Promise(x => setTimeout(x, 220));
        const topSt = window.__stDesktopPageKit.parts.intuitive.getState();
        const ir = document.querySelector('[data-stdesk-part="intuitive"]').shadowRoot;
        const hudOpen = !ir.querySelector('.slide-panel').hidden && ir.querySelector('.slide-panel').classList.contains('open');
        const hudChips = ir.querySelectorAll('.hud-chip').length;
        window.__stDesktopPageKit.parts.intuitive.hideEdge(true);
        return { rightSt, rightDrawerOpen, topSt, hudOpen, hudChips };
    })()`);
    check('17B.2 right edge slides Characters in and top edge slides Quick Settings HUD down',
        rightTopTest.rightSt.activeEdge === 'right' && rightTopTest.rightSt.activeTarget === 'characters'
        && rightTopTest.rightDrawerOpen && rightTopTest.topSt.activeEdge === 'top'
        && rightTopTest.topSt.activeTarget === 'quickhud' && rightTopTest.hudOpen && rightTopTest.hudChips >= 8,
        JSON.stringify(rightTopTest));

    // ---- 17B.1: Anti-accidental guards (corners, button-held drag, Ask mode, open modal) ----
    const guardsTest = await evA(`(async () => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const st = () => window.__stDesktopPageKit.parts.intuitive.getState().activeEdge;
        // 1. All 4 corners must never open
        const corners = [[2, 2], [vw - 2, 2], [2, vh - 2], [vw - 2, vh - 2]];
        let cornerFired = false;
        for (const [x, y] of corners) {
            window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, buttons: 0 }));
            await new Promise(r => setTimeout(r, 180));
            if (st()) cornerFired = true;
        }
        // 2. Dragging with mouse button held must never open
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 2, clientY: Math.round(vh / 2), buttons: 1 }));
        await new Promise(r => setTimeout(r, 180));
        const dragFired = !!st();
        // 3. Ask mode active must never open
        document.documentElement.classList.add('stdesk-guide-ask');
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 2, clientY: Math.round(vh / 2), buttons: 0 }));
        await new Promise(r => setTimeout(r, 180));
        const askFired = !!st();
        document.documentElement.classList.remove('stdesk-guide-ask');
        // 4. Open modal (Find) must never open
        window.__stDesktopPageKit.parts.plus.openFind();
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 2, clientY: Math.round(vh / 2), buttons: 0 }));
        await new Promise(r => setTimeout(r, 180));
        const modalFired = !!st();
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { cornerFired, dragFired, askFired, modalFired };
    })()`);
    check('17B.1 corner deadzones, mouse-drag, Ask mode, and open modals never misfire edge reveal',
        !guardsTest.cornerFired && !guardsTest.dragFired && !guardsTest.askFired && !guardsTest.modalFired,
        JSON.stringify(guardsTest));

    // ---- 17B.1: Pin lock & typing lock + Esc close ----
    const lockTest = await evA(`(async () => {
        const ir = document.querySelector('[data-stdesk-part="intuitive"]').shadowRoot;
        window.__stDesktopPageKit.parts.intuitive.revealEdge('top');
        await new Promise(r => setTimeout(r, 80));
        ir.querySelector('[data-guide="ui-plus-int-pin"]').click();
        const pinnedOn = window.__stDesktopPageKit.parts.intuitive.getState().activePinned;
        // Move cursor to center -> stays open because pinned!
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: Math.round(window.innerWidth / 2), clientY: Math.round(window.innerHeight / 2), buttons: 0 }));
        await new Promise(r => setTimeout(r, 420));
        const stayedOpenWhenPinned = window.__stDesktopPageKit.parts.intuitive.getState().activeEdge === 'top';
        // Press Escape -> closes cleanly
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await new Promise(r => setTimeout(r, 240));
        const closedOnEsc = window.__stDesktopPageKit.parts.intuitive.getState().activeEdge === null;
        return { pinnedOn, stayedOpenWhenPinned, closedOnEsc };
    })()`);
    check('17B.1 Pin locks an edge-revealed panel open across cursor leave and Escape closes it',
        lockTest.pinnedOn && lockTest.stayedOpenWhenPinned && lockTest.closedOnEsc,
        JSON.stringify(lockTest));

    // ---- 17B.3: Customizer via Find, custom edges (Chats + Strip), autoHideChrome, persistence & Reset ----
    const customTest = await evA(`(async () => {
        // Open Customizer via Find anything ("Configure Intuitive UI")
        window.__stDesktopPageKit.parts.plus.openFind();
        await new Promise(r => setTimeout(r, 120));
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = 'Configure Intuitive UI';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        pr.querySelector('.row')?.click();
        await new Promise(r => setTimeout(r, 120));

        const ir = document.querySelector('[data-stdesk-part="intuitive"]').shadowRoot;
        const custOpen = !ir.querySelector('.cust-backdrop').hidden;
        const sels = ir.querySelectorAll('.cust-select');
        sels[0].value = 'chats';
        sels[2].value = 'strip';
        const chks = ir.querySelectorAll('.cust-chk input');
        chks[2].checked = true; // autoHideChrome
        ir.querySelector('.cust-btn.primary').click();
        for (let k = 0; k < 50 && window.__stDesktopPageKit.parts.intuitive.getConfig().edges.left !== 'chats'; k++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 180));

        const cfgAfter = window.__stDesktopPageKit.parts.intuitive.getConfig();
        const cleanBody = document.body.classList.contains('stdesk-intuitive-clean');
        const cleanSheldLeft = Math.round(document.querySelector('#sheld').getBoundingClientRect().left);

        // Reveal left -> Chats slide-over with filter input (also test typing lock!)
        window.__stDesktopPageKit.parts.intuitive.revealEdge('left');
        await new Promise(r => setTimeout(r, 180));
        const chatsSlideOk = !!ir.querySelector('.chat-filter');
        ir.querySelector('.chat-filter')?.focus();
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: Math.round(window.innerWidth / 2), clientY: Math.round(window.innerHeight / 2), buttons: 0 }));
        await new Promise(r => setTimeout(r, 420));
        const keptWhileTyping = window.__stDesktopPageKit.parts.intuitive.getState().activeTarget === 'chats';
        window.__stDesktopPageKit.parts.intuitive.hideEdge(true);

        // Reveal top -> Panel Strip slide-over
        window.__stDesktopPageKit.parts.intuitive.revealEdge('top');
        await new Promise(r => setTimeout(r, 120));
        const stripBtns = ir.querySelectorAll('.strip-btn').length;
        window.__stDesktopPageKit.parts.intuitive.hideEdge(true);

        // Reset defaults via Customizer
        window.__stDesktopPageKit.parts.intuitive.openCustomizer();
        await new Promise(r => setTimeout(r, 80));
        ir.querySelector('.cust-foot .cust-btn').click(); // Reset defaults
        for (let k = 0; k < 50 && window.__stDesktopPageKit.parts.intuitive.getConfig().edges.left !== 'presets'; k++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 180));
        window.__stDesktopPageKit.parts.intuitive.closeCustomizer();
        const cfgReset = window.__stDesktopPageKit.parts.intuitive.getConfig();
        const cleanOff = !document.body.classList.contains('stdesk-intuitive-clean');

        return { custOpen, cfgAfter, cleanBody, cleanSheldLeft, chatsSlideOk, keptWhileTyping, stripBtns, cfgReset, cleanOff };
    })()`);
    const userDataDir = await a.main.ev(`require('electron').app.getPath('userData')`);
    const cfgFile = path.join(userDataDir, 'plus', 'intuitive.json');
    const diskExists = fs.existsSync(cfgFile);
    check('17B.3 Customizer opens from Find, persists custom edges (Chats/Strip) + autoHideChrome, keeps open while typing, and resets cleanly',
        customTest.custOpen && customTest.cfgAfter.edges.left === 'chats' && customTest.cfgAfter.edges.top === 'strip'
        && customTest.cleanBody && customTest.cleanSheldLeft === 0 && customTest.chatsSlideOk
        && customTest.keptWhileTyping && customTest.stripBtns === 9
        && customTest.cfgReset.edges.left === 'presets' && customTest.cfgReset.edges.top === 'quickhud'
        && customTest.cleanOff && diskExists,
        JSON.stringify({ ...customTest, diskExists }));

    // ---- 17B.1: Turning Intuitive UI piece off & back on live without reload ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { intuitive: false } }); 'ok'`);
    const offState = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="intuitive"]'), cls: document.body.classList.contains('stdesk-intuitive'), stay: window.__b17bStay === 'stay' })`);
        return st?.intuitive === 'off' && !p.host && !p.cls && p.stay ? { st, p } : null;
    }, 10000, 120);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { intuitive: true } }); 'ok'`);
    const onAgain = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="intuitive"]'), cls: document.body.classList.contains('stdesk-intuitive'), stay: window.__b17bStay === 'stay' })`);
        return st?.intuitive === 'on' && p.host && p.cls && p.stay ? { st, p } : null;
    }, 10000, 120);
    check('17B.1 toggling Intuitive UI off and back on tears down and restores cleanly with zero reload',
        !!offState && !!onAgain, JSON.stringify({ offState, onAgain }));
} finally {
    try { if (a) await a.quit(); } catch { /* gone */ }
}
finish();
