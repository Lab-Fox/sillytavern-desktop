// Kept ready (Batch 13.3): High starts the server and loads SillyTavern in a
// hidden window once the launcher is idle; Open only shows it (under a second),
// the page is quiet while hidden (no sounds, pop-ups or questions), and memory
// below 4 GB free stops it. Also the 13.2 table rows that depend on the mode.
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
// Chat files are never written by the hidden page (nothing gets marked read).
const chatSnapshot = () => {
    const dir = path.join(CLONE, 'data', 'default-user', 'chats');
    const out = {};
    const walk = d => {
        let entries = [];
        try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
            const f = path.join(d, e.name);
            if (e.isDirectory()) walk(f);
            else if (e.isFile()) { const b = fs.readFileSync(f); out[path.relative(dir, f)] = b.length + ':' + createHash('sha256').update(b).digest('hex'); }
        }
    };
    walk(dir);
    return JSON.stringify(out);
};
const chatsBefore = chatSnapshot();
const NAME = 'keptready';
const PORT = 8123;
const ST_URL = `http://localhost:${PORT}/`;
const until = async (fn, ms = 20000, step = 200) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(step); }
    return r;
};
const ps = cmd => execFileSync('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', windowsHide: true }).trim();
const serverPids = port => ps(`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server.js --port ${port}*' } | ForEach-Object { $_.ProcessId }`).split(/\s+/).filter(Boolean).map(Number);
const serverMemoryMB = pid => {
    const kb = Number(ps(`(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).WorkingSet64`) || 0);
    return kb ? Math.round(kb / (1024 * 1024)) : 0;
};

// BaseWindows of SillyTavern (the launcher's title is its own).
const stWindows = a => a.main.ev(`JSON.stringify(require('electron').BaseWindow.getAllWindows()
    .filter(w => !w.isDestroyed() && w.getTitle() !== 'SillyTavern Desktop')
    .map(w => ({ title: w.getTitle(), visible: w.isVisible(), focused: w.isFocused() })))`).then(JSON.parse);
// SillyTavern pages in any window.
const stPages = a => a.main.ev(`JSON.stringify(require('electron').webContents.getAllWebContents()
    .filter(w => !w.isDestroyed() && w.getURL().startsWith(${JSON.stringify(ST_URL)}))
    .map(w => ({ id: w.id, url: w.getURL(), muted: w.isAudioMuted(), painting: w.isPainting ? w.isPainting() : null })))`).then(JSON.parse);
// Runs code in the (only) SillyTavern page and returns its value.
const pageEval = (a, code) => a.main.ev(`JSON.stringify(await (async () => {
    const wc = require('electron').webContents.getAllWebContents().find(w => !w.isDestroyed() && w.getURL().startsWith(${JSON.stringify(ST_URL)}));
    if (!wc) return { __nopage: true };
    return await wc.executeJavaScript(${JSON.stringify(code)});
})())`).then(JSON.parse);
const pageReady = a => until(async () => {
    const r = await pageEval(a, `({ loaded: document.readyState === 'complete' && !!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (SillyTavern.getContext().characters?.length ?? 0) > 0, ready: document.readyState, chars: SillyTavern?.getContext?.()?.characters?.length ?? 0 })`);
    return r?.loaded ? r : null;
}, 60000, 400);
const hiddenState = async a => {
    const wins = await stWindows(a);
    const pages = await stPages(a);
    return { wins, pages, hidden: wins.filter(w => !w.visible), visible: wins.filter(w => w.visible) };
};
const appMemoryMB = a => a.main.ev(`Math.round(require('electron').app.getAppMetrics().reduce((s, m) => s + m.memory.workingSetSize, 0) / 1024)`);
// Patch / restore os.freemem in the app's main process (the 4 GB floor).
const setFreeGB = (a, gb) => a.main.ev(`(() => {
    const os = require('os');
    if (!globalThis.__krRealFree) globalThis.__krRealFree = os.freemem;
    os.freemem = ${gb == null ? 'globalThis.__krRealFree' : `() => ${gb} * 1024 ** 3`};
    return os === require('os');
})()`);
const perfSet = (a, choice) => a.launcher.ev(`await D.perfSet(${JSON.stringify(choice)}); 'ok'`);

// What the hidden page is allowed to do while hidden.
const guardProbe = `(async () => {
    const guard = !!window.__stDesktopKeptReady;
    const stateGet = typeof window.__stDesktopKeptReadyHiddenGet === 'function' ? window.__stDesktopKeptReadyHiddenGet() : null;
    const audio = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=');
    let playOk = false, playErr = null;
    try { await audio.play(); playOk = true; } catch (e) { playErr = String(e && e.name || e); }
    const dlg = document.createElement('dialog');
    document.body.append(dlg);
    let dlgOpen = null;
    try { dlg.showModal(); dlgOpen = dlg.open; } catch (e) { dlgOpen = 'err:' + e.name; }
    try { if (dlg.open) dlg.close(); } catch {}
    dlg.remove();
    let opened = 'not called';
    if (guard) {
        try { const w = window.open('about:blank'); opened = w ? 'window' : null; try { w && w.close(); } catch {} } catch { opened = 'err'; }
    }
    let confirmed = 'not called';
    if (stateGet === true) {
        try { confirmed = window.confirm('kept ready probe'); } catch { confirmed = 'err'; }
    }
    let permission = null;
    try { permission = Notification.permission; } catch { permission = 'err'; }
    return { guard, stateGet, paused: audio.paused, playOk, playErr, dlgOpen, opened, confirmed, permission };
})()`;

const a = await launch({ name: NAME, settings: { ...TEST_SETTINGS, autoStart: false, performance: { mode: 'high', custom: {} } } });
try {
    // ---------- High: hidden ready after the launcher is idle ----------
    const waitStart = Date.now();
    const ready = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        const st = await pageReady(a);
        if (!st) return null;
        return { ...h, st };
    }, 60000, 500);
    const readyMs = Date.now() - waitStart;
    const pids0 = serverPids(PORT);
    check('High: after idle, the server and a hidden SillyTavern window are ready', !!ready && pids0.length === 1
        && ready.hidden.length === 1 && ready.pages.length === 1, JSON.stringify({ readyMs, pids: pids0, wins: ready?.wins }));
    if (!ready) throw new Error('kept ready never became ready');
    const hiddenFacts = await pageEval(a, `(() => {
        const c = SillyTavern.getContext();
        return { ready: document.readyState, visibility: document.visibilityState, hidden: document.hidden,
            characters: c.characters?.length ?? -1, guard: !!window.__stDesktopKeptReady,
            hiddenGet: typeof window.__stDesktopKeptReadyHiddenGet === 'function' ? window.__stDesktopKeptReadyHiddenGet() : null };
    })()`);
    const memory = { appMB: await appMemoryMB(a), serverMB: serverMemoryMB(pids0[0]) };
    check('hidden page finished loading; hidden window is unseen, page is muted and guarded, draws nothing',
        hiddenFacts?.ready === 'complete' && hiddenFacts.characters > 0 && hiddenFacts.visibility === 'hidden'
        && ready.hidden[0].visible === false && ready.pages[0].muted === true && ready.pages[0].painting === false
        && hiddenFacts.guard === true && hiddenFacts.hiddenGet === true,
        JSON.stringify({ hiddenFacts, memory, readyMs, pages: ready.pages }));
    const gui0 = await a.launcher.ev(`(() => {
        const b = document.getElementById('btnOpen');
        return { open: b?.lastElementChild?.textContent, perf: document.getElementById('perfModeLabel')?.textContent };
    })()`);
    const st0 = JSON.parse(await a.launcher.ev(`JSON.stringify(await D.getState())`));
    check('Home says Open SillyTavern while the page waits hidden (no visible window)',
        gui0.open === 'Open SillyTavern' && gui0.perf === 'High' && st0?.windows?.open === 0, JSON.stringify({ gui0, windows: st0?.windows }));

    // Quiet while hidden: no sounds, pop-ups or questions; the <dialog> stays closed.
    const probeHidden = await pageEval(a, guardProbe);
    check('hidden page stays quiet: no sound, dialog, window.open or confirm; notifications denied',
        probeHidden?.guard === true && probeHidden.stateGet === true && probeHidden.paused === true && probeHidden.playOk === true
        && probeHidden.dlgOpen === false && probeHidden.opened === null && probeHidden.confirmed === false && probeHidden.permission === 'denied',
        JSON.stringify(probeHidden));
    const afterProbe = await stWindows(a);
    check('hidden page probes opened no window', afterProbe.length === 1 && afterProbe[0].visible === false, JSON.stringify(afterProbe));
    const chatsHidden = chatSnapshot();
    check('hidden page leaves chat files untouched (nothing marked read)', chatsHidden === chatsBefore,
        `${Object.keys(JSON.parse(chatsBefore)).length} chat files, ${chatsHidden === chatsBefore ? 'same' : 'changed'}`);

    // ---------- memory floor: below 4 GB free stops it (watch) and does not start it ----------
    await setFreeGB(a, 1);
    const low = await until(async () => {
        const pids = serverPids(PORT);
        const h = await hiddenState(a);
        return pids.length === 0 && h.hidden.length === 0 && h.pages.length === 0 ? { pids, h } : null;
    }, 15000, 500);
    const lowLog = await a.launcher.ev(`(await D.getState()).logs.some(l => /kept ready stopped/i.test(l.text))`);
    check('free memory below 4 GB: hidden window closed and kept-ready server stopped', !!low && lowLog, JSON.stringify({ low: !!low, lowLog }));
    await setFreeGB(a, null);

    // Back to High (the menu choice again): starts all over.
    await perfSet(a, { mode: 'high', custom: {} });
    const again = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return serverPids(PORT).length === 1 ? h : null;
    }, 45000, 500);
    check('High again: kept ready comes back by itself', !!again && (await pageReady(a)) != null, JSON.stringify(again?.wins));

    // Off: hidden window and the server kept only for it stop; nothing starts after idle.
    await perfSet(a, { mode: 'off', custom: {} });
    const offGone = await until(async () => {
        const pids = serverPids(PORT);
        const h = await hiddenState(a);
        return pids.length === 0 && h.hidden.length === 0 && h.pages.length === 0 && h.visible.length === 0 ? h : null;
    }, 15000, 300);
    check('Off while kept ready: hidden window and its server stop', !!offGone);
    await sleep(3500);
    const offStill = await hiddenState(a);
    check('Off stays off: no server or hidden window after idle', serverPids(PORT).length === 0 && offStill.hidden.length === 0 && offStill.pages.length === 0,
        JSON.stringify(offStill.wins));

    // ---------- reveal: Open only shows the hidden window, under a second, no reload ----------
    await perfSet(a, { mode: 'high', custom: {} });
    const ready2 = await until(async () => {
        const h = await hiddenState(a);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return (await pageReady(a)) ? h : null;
    }, 45000, 500);
    check('High again after Off: hidden page ready', !!ready2);
    await pageEval(a, `window.__krMarker = 4242; 'ok'`);
    const pageIdBefore = (await stPages(a))[0]?.id;
    const t0 = Date.now();
    await a.launcher.ev(`document.getElementById('btnOpen').click(); 'ok'`);
    let shown = null;
    while (Date.now() - t0 < 4000) {
        const wins = await stWindows(a);
        shown = wins.find(w => w.visible);
        if (shown) break;
        await sleep(15);
    }
    const openMs = Date.now() - t0;
    const pagesAfter = await stPages(a);
    const marker = await pageEval(a, `window.__krMarker`);
    const st1 = JSON.parse(await a.launcher.ev(`JSON.stringify(await D.getState())`));
    const gui1 = await until(() => a.launcher.ev(`document.getElementById('btnOpen').lastElementChild.textContent === 'Show SillyTavern' ? 'Show SillyTavern' : null`), 3000, 100);
    check('High kept ready: Open shows the existing window in under a second', openMs < 1000 && !!shown && shown.focused === true,
        `${openMs} ms ${JSON.stringify(shown)}`);
    check('Open does not reload: same page, marker kept, page now visible and state says open',
        pagesAfter.length === 1 && pagesAfter[0].id === pageIdBefore && marker === 4242 && st1.windows.open === 1 && gui1 === 'Show SillyTavern',
        JSON.stringify({ pagesBefore: pageIdBefore, pagesAfter, marker, windows: st1.windows, gui1, openMs }));
    const afterReveal = await pageEval(a, `(() => {
        const dlg = document.createElement('dialog');
        document.body.append(dlg);
        dlg.showModal();
        const open = dlg.open;
        if (open) dlg.close();
        dlg.remove();
        return { guard: !!window.__stDesktopKeptReady, hiddenGet: typeof window.__stDesktopKeptReadyHiddenGet === 'function' ? window.__stDesktopKeptReadyHiddenGet() : null,
            muted: null, dlgOpens: open, readyState: document.readyState };
    })()`);
    const wcAfter = (await stPages(a))[0];
    check('after reveal the same page works normally again (dialog opens, sound unmuted)',
        afterReveal?.dlgOpens === true && afterReveal.hiddenGet === false && wcAfter?.muted === false, JSON.stringify({ afterReveal, wcAfter }));

    // ---------- close the visible window: kept ready comes back hidden ----------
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
    const guiClosed = await until(() => a.launcher.ev(`document.getElementById('btnOpen').lastElementChild.textContent === 'Open SillyTavern' ? 'Open SillyTavern' : null`), 5000, 100);
    check('closing the SillyTavern window: page is kept ready hidden again, Home says Open',
        !!backHidden && guiClosed === 'Open SillyTavern' && serverPids(PORT).length === 1, JSON.stringify(backHidden?.wins));

    // ---------- Stop server blocks kept ready until the user starts it again ----------
    await a.launcher.ev(`await D.stopServer(); 'ok'`);
    const stopped = await until(async () => {
        const h = await hiddenState(a);
        return serverPids(PORT).length === 0 && h.hidden.length === 0 && h.pages.length === 0 ? h : null;
    }, 15000, 300);
    check('Stop server: hidden window and server stop', !!stopped);
    await sleep(4000);
    const stayOff = await hiddenState(a);
    check('after Stop server it does not restart by itself', serverPids(PORT).length === 0 && stayOff.hidden.length === 0 && stayOff.pages.length === 0);

    // Open after Stop: explicit start opens the visible page again (and unblocks kept ready).
    await a.launcher.ev(`document.getElementById('btnOpen').click(); 'ok'`);
    const opened = await until(async () => {
        const h = await hiddenState(a);
        return h.visible.length === 1 && h.pages.length === 1 && (await pageReady(a)) ? h : null;
    }, 90000, 500);
    check('Open after Stop starts the server and shows SillyTavern', !!opened && serverPids(PORT).length === 1, JSON.stringify(opened?.wins));
} finally {
    await a.quit();
}

// ---------- Auto without autoStart, Custom switch, 4 GB floor before starting ----------
const b = await launch({ name: NAME + '-modes', settings: { ...TEST_SETTINGS, autoStart: false, performance: { mode: 'auto', custom: {} } } });
try {
    await b.launcher.ev(`await new Promise(r => { if (document.readyState === 'complete') r(); else addEventListener('load', r, { once: true }); }); 'ok'`);
    const infoAuto = JSON.parse(await b.launcher.ev(`JSON.stringify(await D.perfInfo())`));
    check('Auto without "start the server with the app": no kept ready', infoAuto.profiles.auto.keepReady === false && infoAuto.profiles.high.keepReady === true);
    await sleep(4000);
    const hAuto = await hiddenState(b);
    check('Auto (autoStart off) does not start a server or hidden window', serverPids(PORT).length === 0 && hAuto.hidden.length === 0 && hAuto.pages.length === 0 && hAuto.visible.length === 0);

    // Auto with autoStart on would keep ready (table row); Custom follows its switch.
    await b.launcher.ev(`await D.saveSettings({ autoStart: true }); 'ok'`);
    const infoAuto2 = JSON.parse(await b.launcher.ev(`JSON.stringify(await D.perfInfo())`));
    check('Auto with "start the server with the app" on: kept ready allowed', infoAuto2.profiles.auto.keepReady === true && infoAuto2.autoStart === true);
    await b.launcher.ev(`await D.saveSettings({ autoStart: false }); 'ok'`);

    // 4 GB floor before starting: High does not even start the server.
    await setFreeGB(b, 1);
    await perfSet(b, { mode: 'high', custom: {} });
    await sleep(4000);
    const hLowStart = await hiddenState(b);
    check('High with less than 4 GB free: server not started, no hidden window',
        serverPids(PORT).length === 0 && hLowStart.hidden.length === 0 && hLowStart.pages.length === 0, JSON.stringify(hLowStart.wins));
    await setFreeGB(b, null);

    await perfSet(b, { mode: 'custom', custom: { keepReady: false, smooth: true, nozip: true } });
    await sleep(2500);
    const hC0 = await hiddenState(b);
    check('Custom with kept ready off: nothing starts', serverPids(PORT).length === 0 && hC0.hidden.length === 0 && hC0.pages.length === 0);

    await perfSet(b, { mode: 'custom', custom: { keepReady: true, smooth: true, nozip: true } });
    const cReady = await until(async () => {
        const h = await hiddenState(b);
        if (h.visible.length || h.hidden.length !== 1 || h.pages.length !== 1) return null;
        return (await pageReady(b)) ? h : null;
    }, 60000, 500);
    check('Custom with kept ready on: hidden page ready after idle', !!cReady && serverPids(PORT).length === 1, JSON.stringify(cReady?.wins));
} finally {
    await b.quit();
}
finish();
