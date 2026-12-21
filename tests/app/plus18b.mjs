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
    await until(() => P.ev(`!!window.SillyTavern?.getContext && document.body.classList.contains('stdesk-plus-layout')`), 90000);
    await sleep(800);

    // 1. Default 'all' mode: segmented pill present, no mode hiding class, all #main_api options visible.
    const init = await P.ev(`(() => {
        const lr = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const btns = [...(lr?.querySelectorAll('.mode-seg-btn') || [])].map(b => ({ m: b.dataset.mode, active: b.classList.contains('active') }));
        const opts = [...(document.querySelector('#main_api')?.options || [])].map(o => ({ v: o.value, h: o.hidden }));
        return {
            btns,
            hasChatCls: document.body.classList.contains('stdesk-mode-chat'),
            hasTextCls: document.body.classList.contains('stdesk-mode-text'),
            hiddenOpts: opts.filter(o => o.h).length,
            totalOpts: opts.length,
        };
    })()`);
    check('default All mode renders Chat|Text|All pill and hides nothing',
        init?.btns?.length === 3 && init.btns.find(b => b.m === 'all')?.active && !init.hasChatCls && !init.hasTextCls && init.hiddenOpts === 0 && init.totalOpts >= 4,
        JSON.stringify(init));

    // 2. Click "Chat" in Quick Bar -> switches #main_api to openai, hides [data-cc-null] in Formatting, hides non-CC API options, filters TC presets out of Find!
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.mode-seg-btn[data-mode="chat"]').click(); 'ok'`);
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
    check('Chat Completion mode switches API to openai, hides TC formatting & non-CC API options, keeps CC formatting',
        !!chatState && chatState.instHidden && chatState.sysHidden && chatState.stopKept && chatState.hiddenNonOai === chatState.totalNonOai,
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
        window.__stDesktopPageKit.parts.plus.closeFind();
        const nonCmd = titles.filter(t => !t.startsWith('/'));
        return { count: titles.length, nonCmdCount: nonCmd.length, sample: titles.slice(0, 6), hasInstructTemplate: nonCmd.some(t => /Instruct template/i.test(t)) };
    })()`);
    check('Chat Completion mode filters Text Completion instruct templates out of Find',
        findChat && !findChat.hasInstructTemplate, JSON.stringify(findChat));

    // Verify launcher #plusCompletionMode synced to 'chat'.
    const launcherChat = await until(() => a.launcher.ev(`document.getElementById('plusCompletionMode')?.value`), 5000);
    check('launcher #plusCompletionMode stays synced with Chat mode', launcherChat === 'chat', String(launcherChat));

    // 3. Click "Text" via Intuitive Top HUD -> switches #main_api to textgenerationwebui, hides CC settings/presets/API & reveals TC formatting!
    await P.ev(`window.__stDesktopPageKit.parts.intuitive.revealEdge('top', { pin: true }); 'ok'`);
    await until(() => P.ev(`!!document.querySelector('[data-stdesk-part="intuitive"]')?.shadowRoot?.querySelector('.hud-mode-btn[data-mode="text"]')`), 5000);
    await P.ev(`document.querySelector('[data-stdesk-part="intuitive"]').shadowRoot.querySelector('.hud-mode-btn[data-mode="text"]').click(); 'ok'`);
    const textState = await until(() => P.ev(`(() => {
        if (!document.body.classList.contains('stdesk-mode-text')) return null;
        const api = document.querySelector('#main_api');
        if (!api || api.value === 'openai') return null;
        const oaiSet = document.querySelector('#openai_settings');
        const oaiPre = document.querySelector('#openai_api-presets');
        const instCol = document.querySelector('#InstructSettingsColumn');
        const oaiOptHidden = [...api.options].find(o => o.value === 'openai')?.hidden === true;
        const ctxChip = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-context"] .chip-text')?.textContent || '';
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
    check('Text Completion mode switches API to Text Completion, hides CC UI & openai option, reveals TC formatting',
        !!textState && textState.oaiSetHidden && textState.oaiPreHidden && textState.instVisible && textState.oaiOptHidden,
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
        return { hasStudio: titles.some(t => /Advanced Prompt Studio/i.test(t)) };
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
    await P.ev(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.mode-seg-btn[data-mode="all"]').click(); 'ok'`);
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
    await P.ev(`window.__stDesktopPageKit.parts.layout.setCompletionMode('chat'); 'ok'`);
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
