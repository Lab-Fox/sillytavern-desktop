// Tray and phone access with performance modes (Batch 13.7).
// High keeps SillyTavern ready hidden; the tray menu opens, minimizes,
// restores, stops and starts it without bypassing kept ready. With phone
// access on the server listens for the LAN and a plain request (as from a
// phone) gets unmodified SillyTavern while the app's own page keeps its parts.
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import { execFileSync } from 'child_process';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const NAME = 'perftray';
const PORT = 8123;
const ST_URL = `http://localhost:${PORT}/`;
const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
const until = async (fn, ms = 20000, step = 200) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(step); }
    return r;
};
const ps = cmd => execFileSync('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', windowsHide: true }).trim();
const serverPids = port => ps(`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server.js --port ${port}*' } | ForEach-Object { $_.ProcessId }`).split(/\s+/).filter(Boolean).map(Number);
const stWindows = a => a.main.ev(`JSON.stringify(require('electron').BaseWindow.getAllWindows()
    .filter(w => !w.isDestroyed() && w.getTitle() !== 'SillyTavern Desktop')
    .map(w => ({ title: w.getTitle(), visible: w.isVisible(), focused: w.isFocused(), minimized: w.isMinimized() })))`).then(JSON.parse);
const stPages = a => a.main.ev(`JSON.stringify(require('electron').webContents.getAllWebContents()
    .filter(w => !w.isDestroyed() && w.getURL().startsWith(${JSON.stringify(ST_URL)}))
    .map(w => ({ id: w.id, url: w.getURL(), muted: w.isAudioMuted() })))`).then(JSON.parse);
const pageEval = (a, code) => a.main.ev(`JSON.stringify(await (async () => {
    const wc = require('electron').webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().startsWith(${JSON.stringify(ST_URL)}));
    if (!wc) return { __nopage: true };
    return await wc.executeJavaScript(${JSON.stringify(code)});
})())`).then(JSON.parse);
const pageReady = a => until(async () => {
    const r = await pageEval(a, `({ loaded: document.readyState === 'complete' && !!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (SillyTavern.getContext().characters?.length ?? 0) > 0, chars: SillyTavern?.getContext?.()?.characters?.length ?? 0 })`);
    return r?.loaded ? r : null;
}, 60000, 400);
const hiddenState = async a => {
    const wins = await stWindows(a);
    const pages = await stPages(a);
    return { wins, pages, hidden: wins.filter(w => !w.visible), visible: wins.filter(w => w.visible) };
};
const smoothStatus = a => a.main.ev(`(() => {
    const kit = require(${KIT});
    const wc = require('electron').webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().startsWith(${JSON.stringify(ST_URL)}));
    return wc ? kit.status(wc).smooth : null;
})()`);

const a = await launch({
    name: NAME,
    settings: { ...TEST_SETTINGS, autoStart: false, closeToTray: false, lanAccess: true, lanUser: 'user', lanPassword: '', performance: { mode: 'high', custom: {} } },
});
try {
    // ---------- High with phone access on: hidden kept-ready page was made by the server ----------
    const ready = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return (await pageReady(a)) ? h : null;
    }, 60000, 500);
    check('phone access on: High still keeps a hidden SillyTavern page ready', !!ready && serverPids(PORT).length === 1, JSON.stringify(ready?.wins));
    if (!ready) throw new Error('kept ready never became ready');

    // Phone access on: the server listens for the local network and logs it.
    const listen = await ps(`(Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalAddress) -join ','`);
    const logs0 = await a.launcher.ev(`(await D.getState()).logs.map(l => l.text).join('\\n')`);
    check('phone access on: server listens on all addresses and says phone access is on', /(^|,)(0\.0\.0\.0|::)(,|$)/.test(listen) && /Phone access is on/.test(logs0), listen);
    // A phone opens SillyTavern straight from the server: plain page, none of the app's parts in it.
    const phone = await fetch(ST_URL);
    const phoneHtml = await phone.text();
    check('phone request gets plain SillyTavern (no app page parts or quiet guard in the page)',
        phone.status === 200 && /SillyTavern/i.test(phoneHtml) && !/stdesk-smooth|__stDesktopKeptReady|__stDesktopPageKit|data-stdesk-part/i.test(phoneHtml),
        `status ${phone.status}, ${phoneHtml.length} bytes`);
    // In the app's own hidden page the smooth part is on (only the app's window gets it).
    check('the app\'s own hidden page still has the smooth part on (phone access does not disable modes)', (await smoothStatus(a)) === 'on', String(await smoothStatus(a)));

    // ---------- Tray: capture the Tray created when "Keep running in the tray" is turned on ----------
    await a.main.ev(`(() => {
        const { Tray } = require('electron');
        const proto = Tray.prototype;
        if (!globalThis.__ptRealOn) {
            globalThis.__ptRealOn = proto.on;
            proto.on = function (ev, fn) {
                if (ev === 'right-click') globalThis.__ptTray = this;
                return globalThis.__ptRealOn.call(this, ev, fn);
            };
        }
        return 'ok';
    })()`);
    await a.launcher.ev(`await D.saveSettings({ closeToTray: true }); 'ok'`);
    const trayReady = await until(() => a.main.ev(`!!globalThis.__ptTray`), 5000, 100);
    check('tray: turning "Keep running in the tray" on makes the tray icon', !!trayReady);

    const trayMenu = async () => JSON.parse(await a.main.ev(`JSON.stringify((() => {
        const { Menu } = require('electron');
        const tray = globalThis.__ptTray;
        if (!tray) return [];
        const realBuild = Menu.buildFromTemplate, realPop = tray.popUpContextMenu;
        let raw = null;
        Menu.buildFromTemplate = t => { raw = t; return { items: t }; };
        tray.popUpContextMenu = menu => { globalThis.__ptTemplate = menu?.items || menu; };
        try { tray.emit('right-click'); } catch { /* menu error */ }
        finally { Menu.buildFromTemplate = realBuild; tray.popUpContextMenu = realPop; }
        return (raw || []).map(i => ({ label: i.label || '', enabled: i.enabled !== false, type: i.type || 'normal' }));
    })())`));
    const clickTray = async label => a.main.ev(`(() => {
        const items = globalThis.__ptTemplate;
        const it = items?.find(i => (i.label || '') === ${JSON.stringify(label)});
        if (!it) return 'not found: ' + (items || []).map(i => i.label).join(', ');
        if (typeof it.click !== 'function') return 'no click';
        it.click();
        return 'clicked';
    })()`);

    // ---------- Tray with the page waiting hidden ----------
    const hiddenMenu = await trayMenu();
    const hiddenLabels = hiddenMenu.map(i => i.label);
    check('tray while kept ready hidden: Open SillyTavern and Stop server, no Minimize',
        hiddenLabels.includes('Open SillyTavern') && hiddenLabels.includes('Stop server') && hiddenLabels.includes('Show launcher')
        && !hiddenLabels.includes('Minimize SillyTavern'), JSON.stringify(hiddenLabels));
    await pageEval(a, `window.__ptMarker = 1313; 'ok'`);
    const pageId = (await stPages(a))[0]?.id;
    const t0 = Date.now();
    const openClicked = await clickTray('Open SillyTavern');
    let shown = null;
    while (Date.now() - t0 < 4000) {
        shown = (await stWindows(a)).find(w => w.visible);
        if (shown) break;
        await sleep(15);
    }
    const openMs = Date.now() - t0;
    const pagesAfter = await stPages(a);
    const marker = await pageEval(a, `window.__ptMarker`);
    check('tray Open SillyTavern shows the kept-ready window at once without reloading the page',
        openClicked === 'clicked' && openMs < 1000 && !!shown && pagesAfter.length === 1 && pagesAfter[0].id === pageId && marker === 1313 && pagesAfter[0].muted === false,
        `${openMs} ms ${JSON.stringify({ shown, pagesAfter, marker })}`);

    // ---------- Tray with the window visible: Show / Minimize / Restore ----------
    const visibleMenu = await trayMenu();
    const visibleLabels = visibleMenu.map(i => i.label);
    check('tray while SillyTavern is shown: Show SillyTavern and Minimize SillyTavern',
        visibleLabels.includes('Show SillyTavern') && visibleLabels.includes('Minimize SillyTavern') && visibleLabels.includes('Stop server'), JSON.stringify(visibleLabels));
    await clickTray('Minimize SillyTavern');
    const minimized = await until(async () => {
        const h = await hiddenState(a);
        return h.wins.length === 1 && h.wins[0].minimized ? h.wins[0] : null;
    }, 5000, 150);
    const minMenu = await trayMenu();
    check('tray Minimize SillyTavern minimizes it; the tray then says Restore SillyTavern',
        !!minimized && minMenu.some(i => i.label === 'Restore SillyTavern'), JSON.stringify({ minimized, labels: minMenu.map(i => i.label) }));
    await clickTray('Restore SillyTavern');
    const restored = await until(async () => {
        const h = await hiddenState(a);
        return h.wins.length === 1 && h.wins[0].visible && !h.wins[0].minimized ? h.wins[0] : null;
    }, 5000, 150);
    check('tray Restore SillyTavern brings the same window back', !!restored && (await pageEval(a, `window.__ptMarker`)) === 1313, JSON.stringify(restored));

    // Close the visible window from its own window: kept ready becomes hidden again.
    await a.main.ev(`(() => {
        const w = require('electron').BaseWindow.getAllWindows().find(w => !w.isDestroyed() && w.getTitle() !== 'SillyTavern Desktop');
        if (w) w.close();
        return !!w;
    })()`);
    const backHidden = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return (await pageReady(a)) ? h : null;
    }, 45000, 500);
    check('after closing the visible window: kept ready hidden again', !!backHidden, JSON.stringify(backHidden?.wins));

    // ---------- Tray Stop server / Start server while kept ready ----------
    const menuBeforeStop = await trayMenu();
    check('tray before Stop server: Open SillyTavern again (hidden)', menuBeforeStop.some(i => i.label === 'Open SillyTavern'), JSON.stringify(menuBeforeStop.map(i => i.label)));
    await clickTray('Stop server');
    const stopped = await until(async () => {
        const h = await hiddenState(a);
        return serverPids(PORT).length === 0 && h.hidden.length === 0 && h.pages.length === 0 && h.visible.length === 0 ? h : null;
    }, 15000, 300);
    check('tray Stop server: hidden window and server stop', !!stopped);
    await sleep(4000);
    const stayOff = await hiddenState(a);
    check('after tray Stop server: kept ready does not start again by itself', serverPids(PORT).length === 0 && stayOff.wins.length === 0 && stayOff.pages.length === 0);
    const menuStopped = await trayMenu();
    check('tray after Stop server: Start server is offered', menuStopped.some(i => i.label === 'Start server') && !menuStopped.some(i => i.label === 'Stop server'), JSON.stringify(menuStopped.map(i => i.label)));

    await clickTray('Start server');
    const startedAgain = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return (await pageReady(a)) ? h : null;
    }, 90000, 500);
    check('tray Start server: starts the server and kept ready comes back hidden', !!startedAgain && (await smoothStatus(a)) === 'on' && serverPids(PORT).length === 1, JSON.stringify(startedAgain?.wins));

    // Losing the tray setting while hidden must not leave a hidden window behind.
    await a.launcher.ev(`await D.saveSettings({ closeToTray: false }); 'ok'`);
    const trayGone = await until(() => a.main.ev(`!globalThis.__ptTray || globalThis.__ptTray.isDestroyed?.()`), 3000, 100);
    const hEnd = await hiddenState(a);
    check('tray off again: tray removed, SillyTavern still running for Open', !!trayGone && hEnd.hidden.length === 1 && serverPids(PORT).length === 1, JSON.stringify({ hEnd: hEnd.wins }));
} finally {
    await a.quit();
}
finish();
