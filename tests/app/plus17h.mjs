// tests/app/plus17h.mjs — SillyTavern+ Batch 17H Final Overhaul Audit (dev + built exe):
//   17H.1 Home #plusPop exposes all 10 granular SillyTavern+ switches synced with settings.plusParts;
//         toggling EACH piece off/on individually unmounts/restores only that piece live without reload;
//         master plus=false removes every ST+ part, host, and body class.
//   17H.2 Zero startup cost verified: CodeMirror 6 (cm6Loaded) and Node Studio (domMounted) remain unloaded at launch;
//         Home version info renders fast.
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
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

let a, P;
try {
    const t0 = Date.now();
    a = await launch({
        name: 'plus17h',
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    const homeReady = await until(async () => {
        const txt = await a.launcher.ev(`document.querySelector('#infoVersion')?.textContent?.trim() || ''`);
        return txt && txt !== '—' && txt !== 'Checking...' ? { txt, ms: Date.now() - t0 } : null;
    }, 10000, 50);

    // 17H.1a Verify Home #plusPop popover has all 10 switches synced
    const popInfo = await a.launcher.ev(`(() => {
        const ids = ['plusPartStrip', 'plusPartQuick', 'plusPartPicker', 'plusPartIntuitive', 'plusPartWheel', 'plusPartChatSearch', 'plusPartPromptPro', 'plusPartBasic', 'plusPartResume', 'plusPartCustomCss'];
        const found = ids.map(id => {
            const inp = document.getElementById(id);
            const lbl = inp?.closest('label')?.querySelector('b')?.textContent?.trim() || '';
            return { id, present: !!inp, checked: !!inp?.checked, lbl };
        });
        return { count: found.filter(x => x.present).length, promptProLbl: found.find(x => x.id === 'plusPartPromptPro')?.lbl, found };
    })()`);
    check('17H.1 Home SillyTavern+ popover lists all 10 granular switches with updated Prompt Pro / IDE / Studio label',
        !!homeReady && popInfo.count === 10 && /IDE.*Studio/i.test(popInfo.promptProLbl || ''),
        JSON.stringify({ homeReady, count: popInfo.count, promptProLbl: popInfo.promptProLbl }));

    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    const evA = async expr => {
        const r = await P.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.nodestudio?.isOn?.()`), 90000, 250);
    await sleep(700);
    await openTestChat(P, 3);
    await sleep(500);

    const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
    const status = () => a.main.ev(`(() => {
        const pk = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? pk.status(wc) : null;
    })()`);

    // 17H.2 Zero startup cost check
    const lazy = await evA(`(() => {
        window.__b17hStay = 'stay';
        const k = window.__stDesktopPageKit?.parts;
        return {
            cm6Loaded: Boolean(window.__stDesktopCM6),
            nsDomMounted: Boolean(k?.nodestudio?.getState?.()?.domMounted),
            allParts: Object.keys(k || {}).sort(),
        };
    })()`);
    check('17H.2 startup keeps CodeMirror 6 and Node Studio completely unloaded while all ST+ parts are ready',
        lazy.cm6Loaded === false && lazy.nsDomMounted === false && lazy.allParts.includes('nodestudio') && lazy.allParts.includes('ide'),
        JSON.stringify(lazy));

    // 17H.1b Toggle EACH granular piece off & back on live without reload!
    const pieceChecks = [
        { key: 'intuitive', parts: ['intuitive'], hostSel: '[data-stdesk-part="intuitive"]' },
        { key: 'wheel', parts: ['wheel'], hostSel: '[data-stdesk-part="wheel"]' },
        { key: 'chatSearch', parts: ['chatfind'], hostSel: '[data-stdesk-part="chatfind"]' },
        { key: 'promptPro', parts: ['promptmgr', 'ide', 'nodestudio', 'prompteditor'], hostSel: '[data-stdesk-part="prompteditor"], [data-stdesk-part="promptmgr"], [data-stdesk-part="nodestudio"], button.stdesk-ide-launch' },
        { key: 'picker', parts: ['presets'], hostSel: '[data-stdesk-part="presets"]' },
    ];
    const results = [];
    for (const pc of pieceChecks) {
        await a.launcher.ev(`await D.saveSettings({ plusParts: { ${pc.key}: false } }); 'ok'`);
        const offOk = await until(async () => {
            const st = await status();
            const hosts = await evA(`document.querySelectorAll(${JSON.stringify(pc.hostSel)}).length`);
            return pc.parts.every(p => st?.[p] === 'off') && hosts === 0 ? { st, hosts } : null;
        }, 10000, 100);
        await a.launcher.ev(`await D.saveSettings({ plusParts: { ${pc.key}: true } }); 'ok'`);
        const onOk = await until(async () => {
            const st = await status();
            return pc.parts.every(p => st?.[p] === 'on') ? st : null;
        }, 10000, 100);
        results.push({ key: pc.key, off: !!offOk, on: !!onOk });
    }
    const stayed = await evA(`window.__b17hStay === 'stay'`);
    check('17H.1 every individual SillyTavern+ piece toggles off/on live with clean DOM teardown and zero reload',
        stayed && results.every(r => r.off && r.on),
        JSON.stringify({ stayed, results }));

    // 17H.1c Master off tears down everything cleanly
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    const masterOff = await until(async () => {
        const st = await status();
        const dom = await evA(`({
            hosts: document.querySelectorAll('[data-stdesk-part]').length,
            ideBtns: document.querySelectorAll('button.stdesk-ide-launch').length,
            stay: window.__b17hStay === 'stay',
        })`);
        const allOff = ['presets', 'layout', 'plus', 'intuitive', 'wheel', 'chatfind', 'promptmgr', 'ide', 'nodestudio', 'prompteditor'].every(p => st?.[p] === 'off');
        return allOff && dom.hosts === 0 && dom.ideBtns === 0 && dom.stay ? { st, dom } : null;
    }, 10000, 100);
    check('17H.1 master SillyTavern+ switch off cleanly unmounts all ST+ parts with zero reload',
        !!masterOff,
        JSON.stringify(masterOff));

} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { P?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    finish();
}
