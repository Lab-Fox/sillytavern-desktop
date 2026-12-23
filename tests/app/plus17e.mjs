// SillyTavern+ Batch 17E — Prompt Manager Pro (dev + built exe):
//   17E.1 Overhauled Prompt Selector popup (intercepts #completion_prompt_manager_footer_append_prompt,
//         leaves native <select> intact, searches/filters/groups, attaches unattached prompt & jumps).
//   17E.2 Multi-select (Ctrl+Click + left checkboxes), Floating Bulk Action Bar, bulk Disable/Enable,
//         and contiguous multi-move to landmark.
//   17E.3 Right-click Prompt Context Menu (data-stdesk-no-wheel prevents Radial Wheel clash) +
//         Cross-Preset Migration dialog (copies directly to target preset WITHOUT switching active preset,
//         creates changes.js backup, and 1-click Undo restores target preset).
//   17E.4 Sticky Prompt Toolbar (body/macro filter, Compact density, Checkboxes toggle, Quick-Jump pills)
//         and Virtual Collapsible Sections (persisted in plus/prompt-groups.json, never modifying preset JSON)
//         + live toggle off/on without reload.
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const USER = path.join(CLONE, 'data', 'default-user');
const OPENAI_DIR = path.join(USER, 'OpenAI Settings');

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

// Seed a clean target preset for cross-preset migration test & clean up in finally.
const TARGET_NAME = 'Batch17E Migration Target';
const TARGET_FILE = path.join(OPENAI_DIR, `${TARGET_NAME}.json`);
const targetSeed = {
    temperature: 1,
    openai_max_context: 8192,
    openai_max_tokens: 512,
    prompts: [
        { identifier: 'main', name: 'Main Prompt', role: 'system', content: 'Target main', system_prompt: true, marker: false },
        { identifier: 'chatHistory', name: 'Chat History', role: 'system', content: '', system_prompt: true, marker: true },
    ],
    prompt_order: [
        { character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'chatHistory', enabled: true }] },
    ],
};
fs.mkdirSync(OPENAI_DIR, { recursive: true });
fs.writeFileSync(TARGET_FILE, JSON.stringify(targetSeed, null, 2));

let a;
let P;
try {
    a = await launch({
        name: 'plus17e',
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);

    const evA = async e => {
        const r = await P.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
    const status = () => a.main.ev(`(() => {
        const pk = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? pk.status(wc) : null;
    })()`);

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.promptmgr?.isOn?.()`), 90000, 250);
    await sleep(1000);
    // (another suite may have left a deleted preset as the chosen one: SillyTavern then takes the first, our target)
    await evA(`(async () => { const m = SillyTavern.getContext().getPresetManager('openai'); if (m.getSelectedPresetName() !== 'Default') { m.selectPreset(m.findPreset('Default')); await new Promise(x => setTimeout(x, 1500)); } return 'ok'; })()`);
    await openTestChat(P, 2);
    await sleep(600);
    await evA(`window.__b17eStay = 'stay'; 'ok'`);

    // Open Presets drawer and seed 3 custom prompts (2 attached, 1 unattached) in active promptManager
    const setupRes = await evA(`(async () => {
        const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const left = document.querySelector('#left-nav-panel');
        if (!left.classList.contains('openDrawer')) document.querySelector('#ai-config-button .drawer-toggle').click();
        for (let i = 0; i < 30 && !left.classList.contains('openDrawer'); i++) await new Promise(x => setTimeout(x, 60));

        const { promptManager } = await import('/scripts/openai.js');
        const custom = [
            { identifier: 'b17e-p1', name: '[STYLE RULES]', role: 'system', content: 'Write vividly for {{char}}.', system_prompt: false, marker: false, injection_position: 0 },
            { identifier: 'b17e-p2', name: '<lore_wrapper>', role: 'system', content: '<lore>Keep pacing tight.</lore>', system_prompt: false, marker: false, injection_position: 0 },
            { identifier: 'b17e-unattached', name: '[BONUS UNATTACHED]', role: 'user', content: 'Hidden unattached prompt with {{user}}.', system_prompt: false, marker: false, injection_position: 0 },
        ];
        for (const c of custom) {
            if (!promptManager.getPromptById(c.identifier)) promptManager.serviceSettings.prompts.push(c);
        }
        const order = promptManager.getPromptOrderForCharacter(promptManager.activeCharacter);
        // Ensure b17e-unattached starts detached even across repeated runs on the same clone
        for (let i = order.length - 1; i >= 0; i--) {
            if (order[i]?.identifier === 'b17e-unattached') order.splice(i, 1);
        }
        for (const id of ['b17e-p1', 'b17e-p2']) {
            if (!order.some(o => o.identifier === id)) order.push({ identifier: id, enabled: true });
        }
        await promptManager.saveServiceSettings();
        promptManager.render(false);
        await new Promise(x => setTimeout(x, 450));
        await window.__stDesktopPageKit.parts.promptmgr.sync();
        await new Promise(x => setTimeout(x, 150));
        return {
            hasBar: !!document.querySelector('[data-stdesk-part="promptmgr-bar"]'),
            listRows: document.querySelectorAll('#completion_prompt_manager_list li.completion_prompt_manager_prompt').length,
            chks: document.querySelectorAll('#completion_prompt_manager_list .stdesk-pm-chk').length,
            activePreset: SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName(),
        };
    })()`);
    check('setup opened Presets drawer and injected sticky toolbar + checkboxes onto prompt rows',
        setupRes.hasBar && setupRes.listRows >= 4 && setupRes.chks === setupRes.listRows,
        JSON.stringify(setupRes));

    // ---- 17E.1: Overhauled Prompt Selector Popup ----
    const selTest = await evA(`(async () => {
        const nativeSel = document.querySelector('#completion_prompt_manager_footer_append_prompt');
        const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });
        nativeSel.dispatchEvent(ev);
        await new Promise(x => setTimeout(x, 200));
        const r = document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot;
        const stOpen = window.__stDesktopPageKit.parts.promptmgr.getState().selectorOpen;
        // Filter to Unattached
        r.querySelector('.dpill[data-f="unattached"]')?.click();
        await new Promise(x => setTimeout(x, 120));
        const unattachedNames = [...r.querySelectorAll('.sel-name')].map(n => n.textContent);
        // Attach [BONUS UNATTACHED]
        const bonusRow = [...r.querySelectorAll('.sel-row')].find(row => row.querySelector('.sel-name')?.textContent === '[BONUS UNATTACHED]');
        bonusRow?.querySelector('.bbtn.primary')?.click();
        await new Promise(x => setTimeout(x, 450));
        const { promptManager } = await import('/scripts/openai.js');
        const nowAttached = promptManager.getPromptOrderForCharacter(promptManager.activeCharacter).some(o => o.identifier === 'b17e-unattached');
        window.__stDesktopPageKit.parts.promptmgr.closeSelector();
        return { intercepted: ev.defaultPrevented, stOpen, nativeStillInDom: !!document.querySelector('#completion_prompt_manager_footer_append_prompt'), foundUnattached: unattachedNames.includes('[BONUS UNATTACHED]'), nowAttached };
    })()`);
    check('17E.1 Prompt Selector intercepts native select without removing it, filters unattached prompts, and attaches cleanly',
        selTest.intercepted && selTest.stOpen && selTest.nativeStillInDom && selTest.foundUnattached && selTest.nowAttached,
        JSON.stringify(selTest));

    // ---- 17E.2: Multi-Select (Ctrl+Click + checkbox) + Bulk Toggle + Contiguous Move ----
    const bulkTest = await evA(`(async () => {
        await window.__stDesktopPageKit.parts.promptmgr.sync();
        const li1 = document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="b17e-p1"]');
        const li2 = document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="b17e-p2"]');
        li1.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
        li2.querySelector('.stdesk-pm-chk').click();
        await new Promise(x => setTimeout(x, 100));
        const r = document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot;
        const bulkVisible = !r.querySelector('.bulk-bar').hidden;
        const selectedCount = window.__stDesktopPageKit.parts.promptmgr.getState().selectedCount;

        // Bulk Disable both
        const btns = [...r.querySelectorAll('.bulk-bar .bbtn')];
        btns.find(b => b.textContent === 'Disable')?.click();
        await new Promise(x => setTimeout(x, 450));
        const { promptManager } = await import('/scripts/openai.js');
        const o1 = promptManager.getPromptOrderEntry(promptManager.activeCharacter, 'b17e-p1')?.enabled;
        const o2 = promptManager.getPromptOrderEntry(promptManager.activeCharacter, 'b17e-p2')?.enabled;

        // Bulk Enable both
        btns.find(b => b.textContent === 'Enable')?.click();
        await new Promise(x => setTimeout(x, 450));
        const e1 = promptManager.getPromptOrderEntry(promptManager.activeCharacter, 'b17e-p1')?.enabled;
        const e2 = promptManager.getPromptOrderEntry(promptManager.activeCharacter, 'b17e-p2')?.enabled;

        // Move selected block to Top
        const moveSel = r.querySelector('.bulk-bar .bsel');
        moveSel.value = 'top';
        moveSel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(x => setTimeout(x, 450));
        const topTwo = promptManager.getPromptOrderForCharacter(promptManager.activeCharacter).slice(0, 2).map(x => x.identifier);

        return { bulkVisible, selectedCount, disabledBoth: o1 === false && o2 === false, enabledBoth: e1 === true && e2 === true, topTwo };
    })()`);
    check('17E.2 Ctrl+Click and checkboxes select prompts, Floating Bulk Bar disables/enables and moves block contiguously',
        bulkTest.bulkVisible && bulkTest.selectedCount === 2 && bulkTest.disabledBoth && bulkTest.enabledBoth
        && bulkTest.topTwo.includes('b17e-p1') && bulkTest.topTwo.includes('b17e-p2'),
        JSON.stringify(bulkTest));

    // ---- 17E.3: Right-Click Context Menu (no Radial Wheel clash) + Cross-Preset Migration + Undo ----
    const migTest = await evA(`(async () => {
        const till = async (f, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (f()) return; } catch { /* not there yet */ } await new Promise(x => setTimeout(x, 50)); } }; // (saving takes its time on a busy disk)
        const beforePreset = SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName();
        // (SillyTavern may be drawing the list again right now: then once more)
        let cm, ctxOpen = false;
        for (let k = 0; k < 8 && !ctxOpen; k++) {
            const li1 = document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="b17e-p1"]');
            cm = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 360, clientY: 280 });
            li1?.dispatchEvent(cm);
            await new Promise(x => setTimeout(x, 120));
            ctxOpen = window.__stDesktopPageKit.parts.promptmgr.getState().ctxOpen;
        }
        const wheelOpen = window.__stDesktopPageKit.parts.wheel?.getState?.().wheelOpen || false;

        const r = document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot;
        const migItem = [...r.querySelectorAll('.ctx-item')].find(b => /Migrate .* Another Preset/i.test(b.textContent));
        migItem?.click();
        await new Promise(x => setTimeout(x, 200));
        const migOpen = window.__stDesktopPageKit.parts.promptmgr.getState().migrateOpen;

        // Pick Batch17E Migration Target
        const target = () => [...r.querySelectorAll('.mig-item')].find(b => b.textContent.includes(${JSON.stringify(TARGET_NAME)}));
        await till(() => target());
        target()?.click();
        await till(() => target()?.classList.contains('on'));
        const picked = !!target()?.classList.contains('on');
        // Click Migrate
        const runBtn = [...r.querySelectorAll('.d-foot-r .bbtn.primary')].find(b => b.textContent === 'Migrate');
        runBtn?.click();
        await till(() => { const b = r.querySelector('.toast .bbtn.primary'); return b && !b.hidden && SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName(${JSON.stringify(TARGET_NAME)}).prompts.some(p => p.name === '<lore_wrapper>'); });
        await new Promise(x => setTimeout(x, 300));

        const afterPreset = SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName();
        const targetObj = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName(${JSON.stringify(TARGET_NAME)});
        const migratedFound = Array.isArray(targetObj?.prompts) && targetObj.prompts.some(p => p.name === '[STYLE RULES]') && targetObj.prompts.some(p => p.name === '<lore_wrapper>');

        // Click Undo on Toast!
        const undoBtn = r.querySelector('.toast .bbtn.primary');
        const hasUndo = !!undoBtn && !undoBtn.hidden;
        undoBtn?.click();
        await till(() => SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName(${JSON.stringify(TARGET_NAME)}).prompts.length === 2);
        const targetAfterUndo = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName(${JSON.stringify(TARGET_NAME)});
        const undoClean = Array.isArray(targetAfterUndo?.prompts) && targetAfterUndo.prompts.length === 2;

        return { cmPrevented: cm.defaultPrevented, ctxOpen, wheelOpen, migOpen, stayedOnActivePreset: beforePreset === afterPreset, migratedFound, hasUndo, undoClean, picked };
    })()`);
    const userDataPath = await a.main.ev(`require('electron').app.getPath('userData')`);
    const migBlobs = fs.existsSync(path.join(userDataPath, 'plus', 'promptmgr-journal', 'user', 'changes', 'blobs'))
        ? fs.readdirSync(path.join(userDataPath, 'plus', 'promptmgr-journal', 'user', 'changes', 'blobs')).length : 0;
    check('17E.3 right-click menu opens without wheel clash, migrates to another preset with zero switch, backs up & undoes cleanly',
        migTest.cmPrevented && migTest.ctxOpen && !migTest.wheelOpen && migTest.migOpen
        && migTest.stayedOnActivePreset && migTest.migratedFound && migTest.hasUndo && migTest.undoClean && migBlobs >= 1,
        JSON.stringify({ ...migTest, migBlobs }));

    // ---- 17E.4: Sticky Toolbar Filter, Compact Density & Virtual Collapsible Section Persistence ----
    const secTest = await evA(`(async () => {
        const br = document.querySelector('[data-stdesk-part="promptmgr-bar"]').shadowRoot;
        const pr = document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot;
        const till = async (f, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (f()) return; } catch { /* not there yet */ } await new Promise(x => setTimeout(x, 50)); } }; // (saving takes its time on a busy disk)
        // Group currently selected 2 prompts into "Core Visual Group"
        br.querySelectorAll('.tbtn')[3].click(); // + Section
        await new Promise(x => setTimeout(x, 120));
        const grpInp = pr.querySelector('.dialog.mini .d-inp');
        grpInp.value = 'Core Visual Group';
        pr.querySelector('.dialog.mini .bbtn.primary').click();
        await till(() => document.querySelector('#completion_prompt_manager_list li.stdesk-pm-section-hdr'));

        const secHdr = document.querySelector('#completion_prompt_manager_list li.stdesk-pm-section-hdr');
        const secName = secHdr?.querySelector('.sec-name')?.textContent || '';
        // Click section header to collapse -> both member rows get .stdesk-pm-sec-hide
        secHdr?.click();
        await till(() => document.querySelectorAll('#completion_prompt_manager_list li.stdesk-pm-sec-hide').length === 2);
        const hiddenWhenCollapsed = document.querySelectorAll('#completion_prompt_manager_list li.stdesk-pm-sec-hide').length;

        // Toggle Compact density
        br.querySelectorAll('.tbtn')[1].click();
        await till(() => document.querySelector('#completion_prompt_manager_list').classList.contains('stdesk-pm-compact'));
        const compactOn = document.querySelector('#completion_prompt_manager_list').classList.contains('stdesk-pm-compact');

        // Filter by Macros pill
        br.querySelector('.pill[data-mode="macros"]').click();
        await new Promise(x => setTimeout(x, 150));
        const macroVisible = document.querySelectorAll('#completion_prompt_manager_list li.completion_prompt_manager_prompt:not(.stdesk-pm-filter-hide)').length;
        br.querySelector('.pill[data-mode="all"]').click();
        await new Promise(x => setTimeout(x, 120));

        // Verify preset JSON prompts did NOT gain any fake divider prompt!
        const { promptManager } = await import('/scripts/openai.js');
        const fakeDivider = promptManager.serviceSettings.prompts.some(p => p.name === 'Core Visual Group');
        return { secName, hiddenWhenCollapsed, compactOn, macroVisible, fakeDivider };
    })()`);
    const groupsDisk = fs.existsSync(path.join(userDataPath, 'plus', 'prompt-groups.json'));
    check('17E.4 Virtual collapsible sections, compact mode, and macro filter work and persist to plus/prompt-groups.json without touching preset JSON',
        secTest.secName === 'Core Visual Group' && secTest.hiddenWhenCollapsed === 2
        && secTest.compactOn && secTest.macroVisible >= 1 && !secTest.fakeDivider && groupsDisk,
        JSON.stringify({ ...secTest, groupsDisk }));

    // ---- Live toggle promptPro off and back on without reload ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    const offSt = await until(async () => {
        const st = await status();
        const p = await evA(`({
            bar: !!document.querySelector('[data-stdesk-part="promptmgr-bar"]'),
            ov: !!document.querySelector('[data-stdesk-part="promptmgr"]'),
            ownNodes: document.querySelectorAll('[data-stdesk-pm-own]').length,
            stay: window.__b17eStay === 'stay',
        })`);
        return st?.promptmgr === 'off' && !p.bar && !p.ov && p.ownNodes === 0 && p.stay ? { st, p } : null;
    }, 10000, 100);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: true } }); 'ok'`);
    const onSt = await until(async () => {
        const st = await status();
        const p = await evA(`({
            bar: !!document.querySelector('[data-stdesk-part="promptmgr-bar"]'),
            ov: !!document.querySelector('[data-stdesk-part="promptmgr"]'),
            stay: window.__b17eStay === 'stay',
        })`);
        return st?.promptmgr === 'on' && p.bar && p.ov && p.stay ? { st, p } : null;
    }, 10000, 100);
    check('17E toggling Prompt Manager Pro off and back on cleans up and restores all injected UI with zero reload',
        !!offSt && !!onSt, JSON.stringify({ offSt, onSt }));

} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { P?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    try { if (fs.existsSync(TARGET_FILE)) fs.unlinkSync(TARGET_FILE); } catch { /* cleanup */ }
    finish();
}
