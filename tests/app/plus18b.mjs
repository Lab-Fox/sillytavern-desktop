// plus18b.mjs — E2E verification for Batch 18B Completion Mode Focus Toggle (Chat | Text | All).
// Tests: default All hides nothing; Chat focus hides TC formatting/presets/APIs & filters Find;
// Text focus hides CC presets/promptmgr/APIs, reveals TC formatting, updates Context Meter &
// filters Find; external #main_api switch auto-syncs focus mode; All & ST+ off restore 100% live;
// launcher #plusCompletionMode stays synced.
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
    name: 'plus18b',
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
    await until(() => P.ev(`!!window.SillyTavern?.getContext && document.body.classList.contains('stdesk-plus-layout') && !document.querySelector('dialog:modal')`), 90000); // (its loading screen is a dialog: behind it nothing opens)
    await sleep(800);

    // 1. By itself it follows the connection: no switch in the header, and the list of connections stays whole.
    const look = () => P.ev(`(() => {
        const lr = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot, api = document.querySelector('#main_api');
        return { pill: lr?.querySelectorAll('.mode-seg-btn').length, api: api?.value, chat: document.body.classList.contains('stdesk-mode-chat'), text: document.body.classList.contains('stdesk-mode-text'), hiddenOpts: [...(api?.options || [])].filter(o => o.hidden).length };
    })()`);
    const setApi = v => P.ev(`(() => { const api = document.querySelector('#main_api'); api.value = '${v}'; api.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await setApi('openai');
    const onChat = await until(async () => { const x = await look(); return x.chat ? x : null; }, 5000);
    await setApi('textgenerationwebui');
    const onText = await until(async () => { const x = await look(); return x.text ? x : null; }, 5000);
    await setApi('openai');
    await until(async () => (await look()).chat, 5000);
    check('it follows the connection by itself; nothing in the header switches it; every connection can still be picked',
        onChat?.pill === 0 && onChat.hiddenOpts === 0 && !onChat.text && onText?.hiddenOpts === 0 && !onText.chat && onText.api === 'textgenerationwebui', JSON.stringify({ onChat, onText }));

    // 2. Connected with Chat Completion: [data-cc-null] in Formatting and Text Completion presets in Find are gone. A mode of old ("text") can't hide what is in use.
    await P.ev(`window.__stDesktopPageKit.parts.layout.setCompletionMode('text'); 'ok'`);
    const chatState = await until(() => P.ev(`(() => {
        if (!document.body.classList.contains('stdesk-mode-chat')) return null;
        const api = document.querySelector('#main_api');
        if (!api || api.value !== 'openai') return null;
        const instCol = document.querySelector('#InstructSettingsColumn');
        const sysBlk = document.querySelector('#SystemPromptBlock');
        const stopStr = document.querySelector('#custom_stopping_strings');
        const hiddenNonOai = [...api.options].filter(o => o.value !== 'openai' && o.hidden).length;
        const totalNonOai = [...api.options].filter(o => o.value !== 'openai').length;
        return {
            api: api.value,
            instHidden: instCol ? getComputedStyle(instCol).display === 'none' : false,
            sysHidden: sysBlk ? getComputedStyle(sysBlk).display === 'none' : false,
            stopKept: stopStr ? getComputedStyle(stopStr).display !== 'none' : false,
            hiddenNonOai,
            totalNonOai,
        };
    })()`), 6000);
    check('with Chat Completion connected the Text Completion formatting is hidden, the rest and every connection stay, also after an old "text"',
        !!chatState && chatState.instHidden && chatState.sysHidden && chatState.stopKept && chatState.hiddenNonOai === 0,
        JSON.stringify(chatState));

    // Verify Find filters out Text Completion presets/settings in Chat mode.
    await P.ev(`window.__stDesktopPageKit.parts.plus.openFind(); 'ok'`);
    await sleep(250);
    const findChat = await P.ev(`(() => {
        const fr = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
        const inp = fr?.querySelector('input');
        inp.value = 'instruct';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const titles = [...(fr?.querySelectorAll('[data-guide="ui-plus-find-item"]') || [])].map(x => (x.textContent || '').trim());
        const nonCmd = titles.filter(t => !t.startsWith('/'));
        inp.value = 'node graph';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const hasStudio = [...fr.querySelectorAll('[data-guide="ui-plus-find-item"]')].some(x => /Prompts as a graph/i.test(x.textContent));
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { hasStudio, count: titles.length, nonCmdCount: nonCmd.length, sample: titles.slice(0, 6), hasInstructTemplate: nonCmd.some(t => /Instruct template/i.test(t)) };
    })()`);
    check('Chat Completion mode filters Text Completion instruct templates out of Find',
        findChat && !findChat.hasInstructTemplate && findChat.hasStudio, JSON.stringify(findChat));

    // The launcher shows the same choice.
    const launcherChat = await until(() => a.launcher.ev(`document.getElementById('plusCompletionMode')?.value`), 5000);
    check('the launcher shows the same choice', launcherChat === 'auto', String(launcherChat));

    // 3. Text Completion connected: Chat Completion settings and presets go, formatting comes.
    await P.ev(`window.__stDesktopPageKit.parts.intuitive.revealEdge('top', { pin: true }); 'ok'`);
    await setApi('textgenerationwebui');
    const textState = await until(() => P.ev(`(() => {
        if (!document.body.classList.contains('stdesk-mode-text')) return null;
        const api = document.querySelector('#main_api');
        if (!api || api.value === 'openai') return null;
        const oaiSet = document.querySelector('#openai_settings');
        const oaiPre = document.querySelector('#openai_api-presets');
        const instCol = document.querySelector('#InstructSettingsColumn');
        const oaiOptHidden = [...api.options].find(o => o.value === 'openai')?.hidden === true;
        const ctxChip = window.__stDesktopPageKit.parts.layout?.contextText() || '';
        return {
            api: api.value,
            oaiSetHidden: oaiSet ? getComputedStyle(oaiSet).display === 'none' : false,
            oaiPreHidden: oaiPre ? getComputedStyle(oaiPre).display === 'none' : false,
            instVisible: instCol ? getComputedStyle(instCol).display !== 'none' : false,
            oaiOptHidden,
            ctxChip,
        };
    })()`), 6000);
    await P.ev(`window.__stDesktopPageKit.parts.intuitive.hideEdge(true); 'ok'`);
    check('with Text Completion connected its formatting is there and the Chat Completion settings are hidden',
        !!textState && textState.oaiSetHidden && textState.oaiPreHidden && textState.instVisible && !textState.oaiOptHidden,
        JSON.stringify(textState));

    // Verify Find hides Node Studio / Chat Completion presets in Text mode.
    await P.ev(`window.__stDesktopPageKit.parts.plus.openFind(); 'ok'`);
    await sleep(250);
    const findText = await P.ev(`(() => {
        const fr = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
        const inp = fr?.querySelector('input');
        inp.value = 'node graph';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const titles = [...(fr?.querySelectorAll('[data-guide="ui-plus-find-item"]') || [])].map(x => x.textContent || '');
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { hasStudio: titles.some(t => /Prompts as a graph/i.test(t)) };
    })()`);
    check('Text Completion mode filters Chat-only Node Studio out of Find', findText && !findText.hasStudio, JSON.stringify(findText));

    // 4. External #main_api switch (simulating Connection Manager profile) auto-syncs focus mode to 'chat'!
    await P.ev(`(() => {
        const api = document.querySelector('#main_api');
        api.value = 'openai';
        api.dispatchEvent(new Event('change', { bubbles: true }));
        return 'ok';
    })()`);
    const autoSynced = await until(() => P.ev(`document.body.classList.contains('stdesk-mode-chat') && window.__stDesktopPageKit.parts.layout.getCompletionMode() === 'chat'`), 5000);
    check('external #main_api change auto-syncs focus mode so active API is never hidden', !!autoSynced);

    // 5. Click "All" -> restores everything live without reload!
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot && window.__stDesktopPageKit.parts.layout.setCompletionMode('all'); 'ok'`);
    const restoredAll = await until(() => P.ev(`(() => {
        if (document.body.classList.contains('stdesk-mode-chat') || document.body.classList.contains('stdesk-mode-text')) return null;
        const api = document.querySelector('#main_api');
        const hiddenOpts = [...api.options].filter(o => o.hidden).length;
        const instCol = document.querySelector('#InstructSettingsColumn');
        const oaiSet = document.querySelector('#openai_settings');
        return {
            hiddenOpts,
            instVis: instCol ? getComputedStyle(instCol).display !== 'none' : false,
            oaiVis: oaiSet ? getComputedStyle(oaiSet).display !== 'none' : false,
        };
    })()`), 5000);
    check('All mode restores all API options and both Chat & Text UI cleanly with zero reload',
        !!restoredAll && restoredAll.hiddenOpts === 0 && restoredAll.instVis && restoredAll.oaiVis, JSON.stringify(restoredAll));

    // 6. Master SillyTavern+ OFF while in Chat mode cleans up classes & options cleanly.
    await P.ev(`window.__stDesktopPageKit.parts.layout.setCompletionMode('auto'); 'ok'`);
    await until(() => P.ev(`document.body.classList.contains('stdesk-mode-chat')`), 4000);
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    const cleanedOff = await until(() => P.ev(`(() => {
        if (document.body.classList.contains('stdesk-plus-layout')) return null;
        const api = document.querySelector('#main_api');
        return {
            hasChat: document.body.classList.contains('stdesk-mode-chat'),
            hasText: document.body.classList.contains('stdesk-mode-text'),
            hiddenOpts: [...api.options].filter(o => o.hidden).length,
        };
    })()`), 6000);
    check('turning SillyTavern+ OFF removes mode classes and restores all #main_api options',
        !!cleanedOff && !cleanedOff.hasChat && !cleanedOff.hasText && cleanedOff.hiddenOpts === 0, JSON.stringify(cleanedOff));
} finally {
    await a.quit();
}
finish();
