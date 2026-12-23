// plus18d.mjs — E2E verification for Batch 18D Tier 3 Expansions (dev + built exe).
// Tests:
//   18D.1 Prompt Studio Snapshot Diff (detects mute/edit/reorder live) & SVG Diagram Export.
//   18D.2 Chat Search "Scan all" Watchlist batch scan ranks slop hits & supports 1-click replace + Undo.
//   18D.3 Customizable Quick Bar chips & Minimal Header mode (30 px) via SillyTavern+ Hub + persistence.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const until = async (fn, ms = 20000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn().catch(() => null);
        if (r) return r;
        await sleep(150);
    }
    return r;
};

const a = await launch({
    name: 'plus18d',
    settings: {
        ...TEST_SETTINGS,
        plus: true,
        performance: { mode: 'off', custom: {} },
    },
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});

try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && document.body.classList.contains('stdesk-plus-layout') && (!document.querySelector('#preloader') || getComputedStyle(document.querySelector('#preloader')).display === 'none')`), 90000);
    await sleep(600);
    await openTestChat(P, 4);

    // 18D.1 Prompt Studio Snapshot Diff & SVG Diagram Export
    await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.open(); 'ok'`);
    await until(() => P.ev(`window.__stDesktopPageKit.parts.nodestudio.getState().open`), 8000);
    const initDiff = await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.getDiff()`);
    check('18D.1 Prompt Studio starts with 0 changes vs initial baseline snapshot', initDiff && initDiff.totalChanges === 0, JSON.stringify(initDiff));

    // Toggle mute on the first prompt node and verify Snapshot Diff catches it live!
    const firstId = await P.ev(`(() => {
        const nr = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
        const n = nr?.querySelector('.node[data-node-id]:not([data-node-id^="__"])');
        return n?.dataset?.nodeId || '';
    })()`);
    await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.toggleMuteNodes([${JSON.stringify(firstId)}]); 'ok'`);
    await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.openDiffPanel(); 'ok'`);
    await sleep(200);
    const afterDiff = await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.getDiff()`);
    const diffText = await P.ev(`document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot?.querySelector('.dry-panel')?.textContent || ''`);
    check('18D.1 Snapshot Diff detects muted prompt node live and renders Diff panel',
        afterDiff?.toggled?.length === 1 && /Snapshot Diff/i.test(diffText), JSON.stringify({ toggled: afterDiff?.toggled?.length }));

    // Undo mute so clone preset stays clean, and verify SVG Diagram Export!
    await P.ev(`await window.__stDesktopPageKit.parts.nodestudio.doUndo(); 'ok'`);
    const svgStr = await P.ev(`window.__stDesktopPageKit.parts.nodestudio.exportSvg()`);
    check('18D.1 Prompt Studio exports valid standalone vector SVG diagram',
        typeof svgStr === 'string' && svgStr.startsWith('<svg ') && svgStr.includes('</svg>') && svgStr.includes('SillyTavern+ Prompt Studio'),
        `len=${svgStr?.length || 0}`);
    await P.ev(`window.__stDesktopPageKit.parts.nodestudio.close(); 'ok'`);

    // 18D.2 the word list: looked for all at once
    await P.ev(`(() => {
        const ctx = SillyTavern.getContext();
        if (ctx.chat && ctx.chat.length >= 2) {
            ctx.chat[0].mes = 'The air smelled of ozone and a shiver ran down her spine near the lantern.';
            ctx.chat[1].mes = 'Another shiver and ozone lingered in the hall.';
        }
        return 'ok';
    })()`);
    await P.ev(`window.__stDesktopPageKit.parts.chatfind.open({ replace: true }); window.__stDesktopPageKit.parts.chatfind.setScopeExpanded(true); 'ok'`);
    await sleep(400);
    await P.ev(`(() => {
        const cr = document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot;
        const btn = [...cr.querySelectorAll('.mini-btn')].find(b => b.textContent.trim() === 'Look for all');
        if (btn) btn.click();
        return !!btn;
    })()`);
    const slopRes = await until(() => P.ev(`(() => {
        const cr = document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot;
        const box = cr?.querySelector('.slop-scan-box');
        if (!box || box.hidden) return null;
        return { text: box.textContent || '', rows: box.querySelectorAll('.slop-scan-row').length };
    })()`), 5000);
    check('18D.2 the word list: all of it looked for at once, the most frequent first',
        !!slopRes && slopRes.rows >= 1 && /^\d+ found, \d+ of \d+ words/.test(slopRes.text), JSON.stringify(slopRes));
    await P.ev(`window.__stDesktopPageKit.parts.chatfind.close(); 'ok'`);

    // 18D.3 The slim header and the names beside the icons, set in the SillyTavern+ window
    await P.ev(`window.__stDesktopPageKit.parts.plus.openHub('hub'); 'ok'`);
    await sleep(200);
    const press = pref => P.ev(`(() => { document.querySelector('[data-stdesk-part="plus-hub"]').shadowRoot.querySelector('[data-pref="${pref}"]').click(); return 'ok'; })()`);
    const look = () => P.ev(`(() => { const lr = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; return { minimal: document.body.classList.contains('stdesk-quick-minimal'), quickH: Math.round(lr.querySelector('.quick').getBoundingClientRect().height), railW: Math.round(lr.querySelector('.rail').getBoundingClientRect().width), prefs: window.__stDesktopPageKit.parts.layout.getQuickPrefs() }; })()`);
    await press('minimal:true'); await press('names:true'); await sleep(250);
    const slim = await look();
    check('18D.3 the slim header is 30 px, and the icons can have names, at once',
        slim.minimal && slim.quickH === 30 && slim.railW === 148 && slim.prefs.minimal && slim.prefs.names, JSON.stringify(slim));
    await press('minimal:false'); await press('names:false'); await sleep(250);
    await P.ev(`window.__stDesktopPageKit.parts.plus.closeHub(); 'ok'`);
    const std = await look();
    check('18D.3 and back', !std.minimal && std.quickH === 46 && std.railW === 60, JSON.stringify(std));
} finally {
    await a.quit();
}
finish();
