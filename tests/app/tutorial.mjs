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
    check('welcome card has two answers, SVG preview & Try SillyTavern+ switch',
        JSON.stringify(welcomeInfo?.choices) === JSON.stringify(['new', 'experienced']) && welcomeInfo?.hasSvg && welcomeInfo?.hasChk,
        JSON.stringify(welcomeInfo));

    // 2. Toggle Try SillyTavern+ live inside welcome question.
    await P.ev(`(() => {
        const chk = document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.plus-lbl input');
        chk.click();
        return 'ok';
    })()`);
    const plusLive = await until(() => P.ev(`document.body.classList.contains('stdesk-plus-layout')`), 6000);
    check('Try SillyTavern+ switch turns SillyTavern+ on live without reload', !!plusLive);

    // 3. Choose "No, I'm new" -> starts the tour (the usual settings come first for everybody: panels.mjs).
    await P.ev(`(() => {
        const btn = document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.choice[data-track="new"]');
        btn.click();
        return 'ok';
    })()`);
    const step1 = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        if (!st || st.mode !== 'tour') return null;
        return { step: st.state.step, label: r?.querySelector('.tour-step')?.textContent, title: r?.querySelector('.tour-title')?.textContent };
    })()`), 6000);
    check('choosing "No, I\'m new" starts the tour of 4 steps',
        step1?.step === 0 && step1?.label === 'Step 1 of 4', JSON.stringify(step1));

    // Step 1 (Connect an AI): opens its panel and lights up a real target with SillyTavern+ on.
    const T = `document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot`, spot = (n, extra = '') => until(() => P.ev(`(() => { const r = ${T}, sf = r?.querySelector('.spot-frame'), lbl = r?.querySelector('.tour-step')?.textContent; if (lbl !== 'Step ${n} of 4' || !sf || sf.hidden) return null; return { w: parseInt(sf.style.width, 10), note: r.querySelector('.tour-note')?.textContent || '', badge: r.querySelector('.tour-done')?.textContent || '' ${extra} }; })()`), 6000), next = () => P.ev(`${T}.querySelector('.btn.primary').click(); 'ok'`);
    const s1 = await spot(1, `, open: !!document.querySelector('#rm_api_block.openDrawer')`);
    check('step 1 shows the connection and opens its panel', s1?.w > 16 && s1.open, JSON.stringify(s1));
    await openTestChat(P, 2); await next();
    const s2 = await spot(2); check('step 2 sees that a character is open', /Character open/.test(s2?.badge || ''), JSON.stringify(s2));
    await next(); const s3 = await spot(3); check('step 3 shows the text box and says that nothing is sent', s3?.w > 100 && /nothing is sent/.test(s3.note), JSON.stringify(s3));

    // 4. Pause (×) at step 3 -> closes cleanly & persists step 2, done: false.
    await P.ev(`document.querySelector('[data-stdesk-part="tutorial"]').shadowRoot.querySelector('.tour-card .w-close').click(); 'ok'`);
    const paused = await until(() => P.ev(`(() => {
        const st = window.__stDesktopPageKit?.parts?.tutorial?.getState?.();
        return st && !st.domMounted && st.mode === 'idle' ? st : null;
    })()`), 5000);
    check('pausing closes DOM cleanly and saves current step for resume',
        !!paused && paused.state.step === 2 && paused.state.done === false, JSON.stringify(paused));

    // 5. Turn SillyTavern+ OFF live and resume via manual open() -> resumes at step 3 & works with ST+ OFF!
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    await until(() => P.ev(`!document.body.classList.contains('stdesk-plus-layout')`), 6000);
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.open(); 'ok'`);
    const resumed = await until(() => P.ev(`(() => {
        const r = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
        const lbl = r?.querySelector('.tour-step')?.textContent;
        return lbl ? { lbl } : null;
    })()`), 5000);
    check('reopening resumes right at step 3 of 4', resumed?.lbl === 'Step 3 of 4', JSON.stringify(resumed));

    // The connection with SillyTavern+ off -> finds SillyTavern's own button.
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.goStep(0); 'ok'`); const off1 = await spot(1, `, open: !!document.querySelector('#rm_api_block.openDrawer')`); check('the tour finds SillyTavern\'s own controls with SillyTavern+ off', off1?.w > 16 && off1.open, JSON.stringify(off1));
    await P.ev(`window.__stDesktopPageKit.parts.tutorial.goStep(3); 'ok'`); await spot(4); check('and the last step speaks of what is there then', await P.ev(`/^Shift\\+F1, or the \\?/.test(${T}.querySelector('.tour-body').textContent)`));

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

    // 8. Reopen from Launcher Settings ("Show the tutorial" IPC) -> welcome question appears.
    await a.launcher.ev(`await D.showTutorial(); 'ok'`);
    const reopened = await until(() => P.ev(`window.__stDesktopPageKit?.parts?.tutorial?.getState?.()?.mode === 'question'`), 6000);
    check('Settings "Show the tutorial" reopens welcome question cleanly', !!reopened);

    await P.ev(`window.__stDesktopPageKit.parts.tutorial.close(); 'ok'`);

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
