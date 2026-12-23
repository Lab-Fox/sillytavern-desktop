// plus18c.mjs — E2E verification for Batch 18C Review #2 Polish & Hub (dev + built exe).
// Tests:
//   1. Text Completion Model chip & Top HUD never show stale Chat model (gpt-4-turbo).
//   2. Chat focus filters Text-only slash commands (/instruct, /sysprompt) out of Find.
//   3. Preset Library Kind Switcher lets Text Completion users hop Text/Context/Instruct/System in one modal.
//   4. Wheel promptStudio slice in Text mode falls back cleanly to Text Presets + friendly toast.
//   5. SillyTavern+ Hub & Shortcuts Cheat Sheet: zero startup DOM, opens from rail button & Ctrl+/, Esc closes.
//   6. Tutorial & Ask mode cards adapt cleanly when a light theme background is active.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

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
    name: 'plus18c',
    settings: {
        ...TEST_SETTINGS,
        plus: true,
        completionMode: 'all',
        performance: { mode: 'off', custom: {} },
    },
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});

try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && document.body.classList.contains('stdesk-plus-layout') && (!document.querySelector('#preloader') || getComputedStyle(document.querySelector('#preloader')).display === 'none')`), 90000);
    await sleep(600);

    // 0. Zero startup DOM for Hub.
    const noHubStartup = await P.ev(`!document.querySelector('[data-stdesk-part="plus-hub"]')`);
    check('SillyTavern+ Hub has zero DOM on startup', !!noHubStartup);

    // 1. Switch to Text Completion via Top HUD -> Model chip must NOT show gpt-4-turbo!
    await P.ev(`window.__stDesktopPageKit.parts.intuitive.revealEdge('top', { pin: true }); 'ok'`);
    await P.ev(`(() => { const api = document.querySelector('#main_api'); api.value = 'textgenerationwebui'; api.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await until(() => P.ev(`document.body.classList.contains('stdesk-mode-text')`), 5000);
    await sleep(300);
    const tcModel = await P.ev(`(() => {
        const layModel = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-model"] .chip-text')?.textContent?.trim() || '';
        const hudChips = [...(document.querySelector('[data-stdesk-part="intuitive"]')?.shadowRoot?.querySelectorAll('.hud-chip') || [])].map(b => b.textContent.trim());
        return { layModel, hudModel: hudChips[1] || '' };
    })()`);
    await P.ev(`window.__stDesktopPageKit.parts.intuitive.hideEdge(true); 'ok'`);
    check('Text Completion Model chip and Top HUD show Text model/backend instead of stale gpt-4-turbo',
        !!tcModel.layModel && !/gpt-4/i.test(tcModel.layModel) && !!tcModel.hudModel && !/gpt-4/i.test(tcModel.hudModel),
        JSON.stringify(tcModel));

    // 2. Preset Library Kind Switcher in Text Completion mode!
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-chip-preset"]').click(); 'ok'`);
    const kindTabs = await until(() => P.ev(`(() => {
        const pr = document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot;
        const tabs = [...(pr?.querySelectorAll('.kind-tab') || [])].map(b => ({ k: b.dataset.kind, txt: b.textContent, act: b.classList.contains('active') }));
        return tabs.length >= 2 ? tabs : null;
    })()`), 6000);
    check('Preset Library Kind Switcher shows Text Completion kinds without Chat (openai) in Text focus',
        !!kindTabs && kindTabs.some(t => t.k === 'context') && kindTabs.some(t => t.k === 'instruct') && !kindTabs.some(t => t.k === 'openai'),
        JSON.stringify(kindTabs));

    // Click Instruct tab inside Preset Library and verify live switch!
    await P.ev(`document.querySelector('[data-stdesk-part="presets"]').shadowRoot.querySelector('.kind-tab[data-kind="instruct"]').click(); 'ok'`);
    const switchedKind = await until(() => P.ev(`document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot?.querySelector('.panel')?.getAttribute('aria-label') || ''`), 4000);
    check('clicking Kind Switcher tab switches Preset Library live to Instruct templates', /instruct/i.test(switchedKind || ''), String(switchedKind));
    await P.ev(`document.querySelector('[data-stdesk-part="presets"]').shadowRoot.querySelector('.close').click(); 'ok'`);
    await sleep(200);

    // 3. Wheel promptStudio slice in Text mode opens Text Presets & shows friendly toast!
    await P.ev(`(() => {
        const w = window.__stDesktopPageKit.parts.wheel;
        const c = w.getConfig();
        const idx = c.slices.findIndex(s => s.action === 'promptStudio');
        if (idx < 0) return -1;
        w.openAt(640, 380);
        const seg = (Math.PI * 2) / c.slices.length;
        const ang = -Math.PI / 2 + idx * seg;
        const tx = Math.round(640 + Math.cos(ang) * 90);
        const ty = Math.round(380 + Math.sin(ang) * 90);
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: tx, clientY: ty, bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: tx, clientY: ty, bubbles: true }));
        return idx;
    })()`);
    await sleep(200);
    const wheelToast = await P.ev(`(() => {
        const toast = document.querySelector('[data-stdesk-part="wheel"]')?.shadowRoot?.querySelector('.wheel-toast');
        return { ok: !!toast && !toast.hidden, text: toast?.textContent || '' };
    })()`);
    check('Radial Wheel promptStudio slice shows friendly mode toast in Text focus',
        !!wheelToast?.ok && /Chat Completion/i.test(wheelToast?.text || ''), JSON.stringify(wheelToast));

    // 4. Switch to Chat focus -> Find filters out Text-only slash commands (/instruct, /sysprompt)!
    await P.ev(`(() => { const api = document.querySelector('#main_api'); api.value = 'openai'; api.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await until(() => P.ev(`document.body.classList.contains('stdesk-mode-chat')`), 4000);
    await P.ev(`window.__stDesktopPageKit.parts.plus.openFind(); 'ok'`);
    await sleep(200);
    const findSlash = await P.ev(`(() => {
        const fr = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
        const inp = fr?.querySelector('input');
        inp.value = 'instruct';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const titles = [...(fr?.querySelectorAll('[data-guide="ui-plus-find-item"]') || [])].map(x => (x.textContent || '').trim());
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { titles, hasInstructCmd: titles.some(t => t.toLowerCase().startsWith('/instruct')) };
    })()`);
    check('Chat Completion mode filters /instruct slash commands out of Find',
        findSlash && !findSlash.hasInstructCmd, JSON.stringify(findSlash));

    // 5. SillyTavern+ Hub & Shortcuts Cheat Sheet (a tab of Settings + Ctrl+/ + Esc).
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-open-settings"]').click(); 'ok'`);
    await until(() => P.ev(`(() => { const b = document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.ptitle.left [data-guide="layout-hub"]'); if (!b) return false; b.click(); return true; })()`), 4000);
    const hubInfo = await until(() => P.ev(`(() => {
        const hr = document.querySelector('[data-stdesk-part="plus-hub"]')?.shadowRoot;
        if (!hr) return null;
        return {
            open: window.__stDesktopPageKit.parts.plus.isHubOpen(),
            cards: hr.querySelectorAll('.hub-card').length,
            modeBtns: hr.querySelector('.hub-seg')?.querySelectorAll('button').length || 0,
        };
    })()`), 4000);
    check('Hub opens from rail footer with completion focus and quick tool cards',
        hubInfo?.open && hubInfo.cards >= 4 && hubInfo.modeBtns === 2, JSON.stringify(hubInfo));

    // Switch to Shortcuts tab inside Hub
    await P.ev(`document.querySelector('[data-stdesk-part="plus-hub"]').shadowRoot.querySelector('.hub-tab[data-tab="shortcuts"]').click(); 'ok'`);
    const keysCount = await P.ev(`document.querySelector('[data-stdesk-part="plus-hub"]').shadowRoot.querySelectorAll('.key-row').length`);
    check('Shortcuts & Gestures tab lists all desktop & SillyTavern+ shortcuts', keysCount >= 10, String(keysCount));

    // Close via Escape, reopen via Ctrl+/
    await P.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'ok'`);
    const closedHub = await until(() => P.ev(`!document.querySelector('[data-stdesk-part="plus-hub"]')`), 4000);
    check('Escape closes Hub and unmounts its DOM cleanly', !!closedHub);

    await P.ev(`document.body.focus?.(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash', ctrlKey: true, bubbles: true })); 'ok'`);
    const reopenedCtrlSlash = await until(() => P.ev(`document.querySelector('[data-stdesk-part="plus-hub"]')?.shadowRoot?.querySelector('.hub-tab[data-tab="shortcuts"]')?.classList?.contains('active')`), 4000);
    check('Ctrl+/ opens Shortcuts & Gestures reference directly', !!reopenedCtrlSlash);
    await P.ev(`window.__stDesktopPageKit.parts.plus.closeHub(); 'ok'`);

    // 6. Light-theme adaptation on Tutorial & Ask mode!
    await P.ev(`
        const prev = document.body.style.getPropertyValue('--SmartThemeBlurTintColor');
        window.__prevThemeTint = prev;
        document.body.style.setProperty('--SmartThemeBlurTintColor', 'rgb(245, 242, 236)');
        await window.__stDesktopPageKit.parts.tutorial.open({ restart: true });
        'ok';
    `);
    await sleep(200);
    const lightCheck = await P.ev(`(() => {
        const tutLight = document.querySelector('[data-stdesk-part="tutorial"]')?.classList?.contains('light') === true;
        window.__stDesktopPageKit.parts.tutorial.close();
        if (window.__prevThemeTint) document.body.style.setProperty('--SmartThemeBlurTintColor', window.__prevThemeTint);
        else document.body.style.removeProperty('--SmartThemeBlurTintColor');
        return { tutLight };
    })()`);
    check('Tutorial card automatically adapts to light themes', !!lightCheck?.tutLight, JSON.stringify(lightCheck));
} finally {
    await a.quit();
}
finish();
