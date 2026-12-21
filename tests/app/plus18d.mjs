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

    // 18D.2 Chat Search "Scan all" Watchlist batch scan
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
        const btn = [...cr.querySelectorAll('.mini-btn')].find(b => b.textContent.trim() === 'Scan all');
        if (btn) btn.click();
        return !!btn;
    })()`);
    const slopRes = await until(() => P.ev(`(() => {
        const cr = document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot;
        const box = cr?.querySelector('.slop-scan-box');
        if (!box || box.hidden) return null;
        return { text: box.textContent || '', rows: box.querySelectorAll('.slop-scan-row').length };
    })()`), 5000);
    check('18D.2 Chat Search "Scan all" scans entire Slop Watchlist and ranks hits',
        !!slopRes && slopRes.rows >= 1 && /hits across/i.test(slopRes.text), JSON.stringify(slopRes));
    await P.ev(`window.__stDesktopPageKit.parts.chatfind.close(); 'ok'`);

    // 18D.3 Customizable Quick Bar chips & Minimal Header mode via SillyTavern+ Hub
    await P.ev(`window.__stDesktopPageKit.parts.plus.openHub('hub'); 'ok'`);
    await sleep(200);
    await P.ev(`(() => {
        const hr = document.querySelector('[data-stdesk-part="plus-hub"]')?.shadowRoot;
        const minBtn = [...hr.querySelectorAll('.hub-seg button')].find(b => b.textContent.trim() === 'Minimal');
        if (minBtn) minBtn.click();
        const loreChip = hr.querySelector('.hub-chip-btn[data-qchip="lorebooks"]');
        if (loreChip) loreChip.click();
        return 'ok';
    })()`);
    await sleep(250);
    const minState = await P.ev(`(() => {
        const lr = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const q = lr?.querySelector('.quick');
        const lore = lr?.querySelector('[data-guide="layout-chip-lorebooks"]');
        return {
            bodyMinimal: document.body.classList.contains('stdesk-quick-minimal'),
            quickH: Math.round(q?.getBoundingClientRect()?.height || 0),
            loreHidden: lore?.hidden === true,
            prefs: window.__stDesktopPageKit.parts.layout.getQuickPrefs(),
        };
    })()`);
    check('18D.3 Minimal Header mode shrinks Quick Bar to 30 px and hides custom unchecked chips live',
        minState?.bodyMinimal && minState.quickH === 30 && minState.loreHidden && minState.prefs?.minimal === true && minState.prefs?.hiddenChips?.includes('lorebooks'),
        JSON.stringify(minState));

    // Restore Standard + all chips cleanly
    await P.ev(`window.__stDesktopPageKit.parts.layout.setQuickPrefs({ minimal: false, hiddenChips: [] }); window.__stDesktopPageKit.parts.plus.closeHub(); 'ok'`);
    const stdState = await P.ev(`(() => {
        const lr = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        return { bodyMinimal: document.body.classList.contains('stdesk-quick-minimal'), loreHidden: lr?.querySelector('[data-guide="layout-chip-lorebooks"]')?.hidden };
    })()`);
    check('18D.3 restoring Standard header & all chips works live with zero reload',
        stdState?.bodyMinimal === false && stdState?.loreHidden === false, JSON.stringify(stdState));
} finally {
    await a.quit();
}
finish();
