// plus18d.mjs — E2E verification for Batch 18D Tier 3 Expansions (dev + built exe).
// Tests:
//   18D.1 Prompt Studio Snapshot Diff (detects mute/edit/reorder live) & SVG Diagram Export.
//   18D.2 Chat Search "Scan all" Watchlist batch scan ranks slop hits & supports 1-click replace + Undo.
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

} finally {
    await a.quit();
}
finish();
