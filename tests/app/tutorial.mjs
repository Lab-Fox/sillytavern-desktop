// tutorial.mjs — E2E verification for Batch 18 Interactive Tutorial (dev & built exe).
// Tests: welcome question once (with Try SillyTavern+ preview & live toggle), waiting on ST
// welcome dialogs, 8-step newcomer track (with ST+ ON and OFF, live done badge, offline note,
// pause & resume at exact step, Skip tour), 4-step "A little" track, "Yes, I know my way" Ask
// button hint, reopening from launcher Settings (D.showTutorial), and zero auto-prompt on
// read-only tabs.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, openTestChat } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const until = async (fn, ms = 20000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn().catch(() => null);
        if (r) return r;
        await sleep(200);
    }
    return r;
};

const a = await launch({
    name: 'tutorial',
    settings: {
        ...TEST_SETTINGS,
        plus: false,
        tutorial: { answered: false, track: null, step: 0, done: false },
    },
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});

try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!window.__stDesktopPageKit?.parts?.tutorial`), 90000);

    // 1. Auto-prompt opens welcome question once ST is settled.
    const qState = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        return st && st.mode === 'question' ? st : null;
    })()`), 60000); // (it waits for SillyTavern's own start, which takes long on a busy disk)
    check('first launch auto-opens the one-time welcome question', !!qState && qState.domMounted === true, JSON.stringify(qState));

    const welcomeInfo = await P.ev(`(() => {
        const host = document.querySelector('[data-stdesk-part="tutorial"]');
        const r = host?.shadowRoot;
        if (!r) return null;
        const choices = [...r.querySelectorAll('.choice')].map(b => b.dataset.track);
        const hasSvg = !!r.querySelector('.plus-pic svg');
        const hasChk = !!r.querySelector('.plus-lbl input[type="checkbox"]');
        return { choices, hasSvg, hasChk };
    })()`);
    check('welcome card has 3 experience choices, SVG preview & Try SillyTavern+ switch',
        JSON.stringify(welcomeInfo?.choices) === JSON.stringify(['experienced', 'some', 'new']) && welcomeInfo?.hasSvg && welcomeInfo?.hasChk,
        JSON.stringify(welcomeInfo));

    // 2. Toggle Try SillyTavern+ live inside welcome question.
    await P.ev(`(() => {
        const chk = document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.plus-lbl input');
        chk.click();
        return 'ok';
    })()`);
    const plusLive = await until(() => P.ev(`document.body.classList.contains('stdesk-plus-layout')`), 6000);
    check('Try SillyTavern+ switch turns SillyTavern+ on live without reload', !!plusLive);

    // 3. Choose "No, I'm new" -> starts 8-step tour & turns Basic settings on.
    await P.ev(`(() => {
        const btn = document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.choice[data-track="new"]');
        btn.click();
        return 'ok';
    })()`);
    const step1 = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        if (!st || st.mode !== 'tour') return null;
        return { step: st.state.step, label: r?.querySelector('.tour-step')?.textContent, title: r?.querySelector('.tour-title')?.textContent, basicOn: document.body.classList.contains('stdesk-plus-basic') };
    })()`), 6000);
    check('choosing "No, I\'m new" starts 8-step tour and enables Basic settings with ST+',
        step1?.step === 0 && step1?.label === 'Step 1 of 8' && step1?.basicOn === true, JSON.stringify(step1));

    // Step 2 (Connect an AI): opens #rm_api_block and lights up a real target with ST+ ON.
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.btn.primary').click(); 'ok'`);
    const step2 = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const sf = r?.querySelector('.spot-frame');
        const lbl = r?.querySelector('.tour-step')?.textContent;
        const open = !!document.querySelector('#rm_api_block.openDrawer');
        if (lbl !== 'Step 2 of 8' || !sf || sf.hidden || !open) return null;
        return { lbl, spotW: parseInt(sf.style.width, 10), drawerOpen: open };
    })()`), 6000);
    check('step 2 spotlights Connect an AI (ST+ ON) and opens Connection drawer',
        step2?.lbl === 'Step 2 of 8' && step2?.spotW > 16 && step2?.drawerOpen, JSON.stringify(step2));

    // Open a character so Step 3 shows the live "Character open ✓" badge.
    await openTestChat(P, 2);
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.btn.primary').click(); 'ok'`);
    const step3 = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const lbl = r?.querySelector('.tour-step')?.textContent;
        if (lbl !== 'Step 3 of 8') return null;
        return { lbl, doneBadge: r?.querySelector('.tour-done')?.textContent || '' };
    })()`), 5000);
    check('step 3 detects already-open character and shows Done badge',
        step3?.lbl === 'Step 3 of 8' && /Character open/.test(step3?.doneBadge || ''), JSON.stringify(step3));

    // Jump to Step 5 (Write and send): check offline note & zero AI call.
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.goStep(4); 'ok'`);
    const step5 = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const lbl = r?.querySelector('.tour-step')?.textContent;
        if (lbl !== 'Step 5 of 8') return null;
        return { lbl, note: r?.querySelector('.tour-note')?.textContent || '', spotVis: !r?.querySelector('.spot-frame')?.hidden };
    })()`), 5000);
    check('step 5 shows offline note without AI connection and spotlights chat box',
        step5?.lbl === 'Step 5 of 8' && /No AI connected/.test(step5?.note || '') && step5?.spotVis, JSON.stringify(step5));

    // 4. Pause (×) at Step 5 -> closes cleanly & persists step 4, done: false.
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.tour-card .w-close').click(); 'ok'`);
    const paused = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        return st && !st.domMounted && st.mode === 'idle' ? st : null;
    })()`), 5000);
    check('pausing closes DOM cleanly and saves current step for resume',
        !!paused && paused.state.step === 4 && paused.state.done === false, JSON.stringify(paused));

    // 5. Turn SillyTavern+ OFF live and resume via manual open() -> resumes at Step 5 & works with ST+ OFF!
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    await until(() => P.ev(`!document.body.classList.contains('stdesk-plus-layout')`), 6000);
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.open(); 'ok'`);
    const resumed = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const lbl = r?.querySelector('.tour-step')?.textContent;
        return lbl ? { lbl } : null;
    })()`), 5000);
    check('reopening resumes right at Step 5 of 8', resumed?.lbl === 'Step 5 of 8', JSON.stringify(resumed));

    // Go to Step 7 (Presets) with SillyTavern+ OFF -> still resolves native ST target!
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.goStep(6); 'ok'`);
    const step7Off = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const sf = r?.querySelector('.spot-frame');
        const lbl = r?.querySelector('.tour-step')?.textContent;
        const open = !!document.querySelector('#left-nav-panel.openDrawer');
        if (lbl !== 'Step 7 of 8' || !sf || sf.hidden || !open) return null;
        return { lbl, spotW: parseInt(sf.style.width, 10), drawerOpen: open };
    })()`), 6000);
    check('tour spotlights native SillyTavern controls cleanly when SillyTavern+ is OFF',
        step7Off?.lbl === 'Step 7 of 8' && step7Off?.spotW > 16 && step7Off?.drawerOpen, JSON.stringify(step7Off));

    // 6. Skip tour -> marks done and leaves zero tutorial DOM.
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.btn.link').click(); 'ok'`);
    const skipped = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        return st && !st.domMounted && st.state.done === true ? st : null;
    })()`), 5000);
    check('Skip tour ends tour, marks done, and removes DOM', !!skipped, JSON.stringify(skipped));

    // 7. Reload page -> must NOT reappear once answered & done (zero startup DOM).
    await P.ev(`location.reload(); 'ok'`);
    await sleep(800);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!window.__stDesktopPageKit?.parts?.tutorial`), 60000);
    await sleep(2200);
    const afterReload = await P.ev(`window.__stDesktopPageKit.parts.tutorial.getState()`);
    check('after reload, finished tutorial stays silent with zero DOM',
        afterReload?.mode === 'idle' && afterReload?.domMounted === false && afterReload?.state?.done === true,
        JSON.stringify(afterReload));

    // (the next steps need SillyTavern's own loading screen gone: on a busy PC that takes a while after a reload)
    const t0 = Date.now(), loaded = await until(() => P.ev(`(await import('/script.js')).settingsReady === true && !document.querySelector('dialog[open]')`), 60000);
    check('after reload, SillyTavern finishes loading', !!loaded, `${Date.now() - t0} ms`);
    if (!process.exitCode) console.log(`(loaded ${Date.now() - t0} ms later)`);

    // 8. Reopen from Launcher Settings ("Show the tutorial" IPC) -> welcome question appears; choose "A little" (4 steps).
    await a.launcher.ev(`await D.showTutorial(); 'ok'`);
    const reopened = await until(() => P.ev(`window.__stDesktopPageKit?.parts?.tutorial?.getState?.()?.mode === 'question'`), 6000);
    check('Settings "Show the tutorial" reopens welcome question cleanly', !!reopened);

    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.choice[data-track="some"]').click(); 'ok'`);
    const some1 = await until(() => P.ev(`document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot?.querySelector('.tour-step')?.textContent`), 5000);
    check('"A little" starts 4-step desktop track', some1 === 'Step 1 of 4', String(some1));
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.btn.link').click(); 'ok'`);
    await until(() => P.ev(`!window.__stDesktopPageKit.parts.tutorial.getState().domMounted`), 5000);

    // 9. "Yes, I know my way" shows the Ask-mode pointer hint and closes cleanly.
    await a.launcher.ev(`await D.showTutorial(); 'ok'`);
    await until(() => P.ev(`window.__stDesktopPageKit?.parts?.tutorial?.getState?.()?.mode === 'question'`), 6000);
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.choice[data-track="experienced"]').click(); 'ok'`);
    const hintMode = await until(() => P.ev(`window.__stDesktopPageKit?.parts?.tutorial?.getState?.()?.mode === 'ask-hint'`), 5000);
    check('"Yes, I know my way" shows Ask-button pointer hint', !!hintMode);
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.ask-hint .btn').click(); 'ok'`);
    await until(() => P.ev(`!window.__stDesktopPageKit.parts.tutorial.getState().domMounted`), 5000);

    // 10. ST welcome dialog guard: tutorial waits while ST's own onboarding dialog is open,
    // then appears automatically as soon as it closes.
    await a.launcher.ev(`await D.saveSettings({ tutorial: { answered: false, track: null, step: 0, done: false } }); 'ok'`);
    await P.ev(`(() => {
        const d = document.createElement('dialog');
        d.id = 'onboarding_popup';
        d.setAttribute('open', '');
        document.body.append(d);
        const t = window.__stDesktopPageKit.parts.tutorial;
        t.disable();
        t.enable({ readOnly: false, remote: false });
        return 'ok';
    })()`);
    await sleep(1700);
    const whileOnboarding = await P.ev(`window.__stDesktopPageKit.parts.tutorial.getState()`);
    check('tutorial waits while SillyTavern onboarding/welcome dialog is open',
        whileOnboarding?.mode === 'idle' && whileOnboarding?.domMounted === false, JSON.stringify(whileOnboarding));

    await P.ev(`document.querySelector('#onboarding_popup')?.remove(); 'ok'`);
    const afterOnboarding = await until(() => P.ev(`window.__stDesktopPageKit?.parts?.tutorial?.getState?.()?.mode === 'question'`), 8000);
    const diagAfter = afterOnboarding ? '' : JSON.stringify(await P.ev(`({
        st: window.__stDesktopPageKit?.parts?.tutorial?.getState?.(),
        vis: document.visibilityState,
        dlg: [...document.querySelectorAll('dialog[open], .popup[open]')].map(x => x.id || x.className),
        sh: !!document.querySelector('#shadow_popup') && getComputedStyle(document.querySelector('#shadow_popup')).display,
        lo: !!document.querySelector('#loading_overlay') && getComputedStyle(document.querySelector('#loading_overlay')).display,
        ask: document.documentElement.classList.contains('stdesk-guide-ask'),
        load: await window.__stDesktopTutorial?.load?.(),
    })`));
    check('tutorial appears automatically once SillyTavern welcome dialog closes', !!afterOnboarding, diagAfter);
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.close(); 'ok'`);

    // 11. Read-only copy tab never auto-prompts even when tutorial is unanswered!
    const evalOnWs = async (wsUrl, expr) => {
        const s = new WebSocket(wsUrl);
        await new Promise(r => { s.onopen = r; });
        const res = await new Promise((resolve, reject) => {
            s.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) resolve(d.result?.result?.value); };
            s.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
            setTimeout(() => reject(new Error('timeout')), 10000);
        });
        s.close();
        return res;
    };
    const readRoState = async () => {
        const targets = (await a.list()).filter(x => x.url?.includes('localhost:8123') && x.webSocketDebuggerUrl);
        for (const t of targets) {
            const st = await evalOnWs(t.webSocketDebuggerUrl, 'window.__stDesktopPageKit?.parts?.tutorial?.getState?.()').catch(() => null);
            if (st && st.readOnly) return st;
        }
        return null;
    };
    await a.main.ev(`(() => { const { Menu } = require('electron'); globalThis.__realBuild = Menu.buildFromTemplate; Menu.buildFromTemplate = t => { globalThis.__menu = t; return { popup() {} }; }; return 'ok'; })()`);
    const bar = await a.page('stbar.html');
    await bar.ev(`bar.action('new-menu'); 'ok'`);
    await sleep(500);
    await a.main.ev(`(() => { const it = globalThis.__menu.find(i => /^Read-only copy/.test(i.label || '')); require('electron').Menu.buildFromTemplate = globalThis.__realBuild; it.click(); return 'ok'; })()`);
    const roReady = await until(() => readRoState(), 25000);
    await sleep(2200);
    const roAfter = await readRoState();
    check('read-only tab never auto-prompts even when tutorial is unanswered',
        !!roReady && roAfter?.readOnly === true && roAfter?.mode === 'idle' && roAfter?.domMounted === false,
        JSON.stringify(roAfter));
} finally {
    await a.quit();
}
finish();
