// SillyTavern+ Batch 17F — Universal Prompt & Macro IDE + Embedded Find & Replace (dev + built exe):
//   17F.1 Lazy CodeMirror 6 loading: window.__stDesktopCM6 stays unloaded at startup (0 ms cost),
//         loads cleanly via IPC on first IDE open.
//   17F.2 & 17F.3 Embedded Prompt Edit IDE (#completion_prompt_manager_popup_edit):
//         always-on Find & Replace bar, live CodeMirror 6 highlighting & replace syncing back to textarea,
//         data-macros-autocomplete="hide", live linting on unclosed macros/XML, read-only Dry-Run Preview
//         that NEVER runs setvar or mutates chat state, and real ST macro registry autocomplete.
//   17F.4 Universal IDE launch buttons on Persona, Character, Formatting, Author's Note, etc.,
//         Universal IDE modal applying edits back to #persona_description cleanly,
//         and live off/on without reload.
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

let a;
let P;
try {
    a = await launch({
        name: 'plus17f',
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

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.ide?.isOn?.()`), 90000, 250);
    await sleep(1000);
    await openTestChat(P, 2);
    await sleep(500);
    await evA(`window.__b17fStay = 'stay'; 'ok'`);

    // ---- 17F.1: CodeMirror 6 MUST NOT be loaded before first IDE open! ----
    const beforeOpen = await evA(`window.__stDesktopPageKit.parts.ide.getState()`);
    check('17F.1 CodeMirror 6 stays unloaded until first IDE open (zero startup cost) and universal IDE buttons attach',
        beforeOpen.on === true && beforeOpen.cm6Loaded === false && beforeOpen.launchButtons >= 3,
        JSON.stringify(beforeOpen));

    // ---- 17F.2 & 17F.3: Embedded Prompt Edit IDE + Always-On Find & Replace + Linting + Safe Dry-Run Preview ----
    const promptEditTest = await evA(`(async () => {
        const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const left = document.querySelector('#left-nav-panel');
        if (!left.classList.contains('openDrawer')) document.querySelector('#ai-config-button .drawer-toggle').click();
        for (let i = 0; i < 30 && !left.classList.contains('openDrawer'); i++) await new Promise(x => setTimeout(x, 60));

        const { promptManager } = await import('/scripts/openai.js');
        const mainP = promptManager.getPromptById('main');
        const origContent = mainP.content;
        // Open ST's native Prompt Edit popup on Main Prompt
        promptManager.clearEditForm();
        promptManager.loadPromptIntoEditForm(mainP);
        promptManager.showPopup('edit');
        await new Promise(x => setTimeout(x, 500));
        await window.__stDesktopPageKit.parts.ide.mountPromptEditIde();
        await new Promise(x => setTimeout(x, 350));

        const st = window.__stDesktopPageKit.parts.ide.getState();
        const ta = document.querySelector('#completion_prompt_manager_popup_entry_form_prompt');
        const hideAutoAttr = ta.getAttribute('data-macros-autocomplete');
        const taReplaced = ta.classList.contains('stdesk-ide-replaced');
        const ideHost = document.querySelector('[data-stdesk-part="ide-prompt"] [data-stdesk-ide-editor]');
        const sr = ideHost?.shadowRoot;
        const hasCm = !!sr?.querySelector('.cm-editor');
        const findAlwaysVisible = !!sr?.querySelector('.ef-bar') && !sr.querySelector('.ef-bar').hidden;

        // Test embedded Find & Replace inside Prompt Edit IDE
        const [findInp, repInp] = sr.querySelectorAll('.ef-inp');
        // Put known text with a read macro, a write macro, and a repeatable word via CM6
        const cmContent = sr.querySelector('.cm-content');
        // Update via textarea + poll or directly via embedded find/replace on existing text:
        // Let's write a test string into textarea and sync, then use embedded Replace All!
        ta.value = '<rules>\\nHello {{char}}, ozone and ozone! {{setvar::b17f_probe::mutated}}\\n</rules>';
        await new Promise(x => setTimeout(x, 320));

        findInp.value = 'ozone';
        findInp.dispatchEvent(new Event('input', { bubbles: true }));
        repInp.value = 'breeze';
        await new Promise(x => setTimeout(x, 120));
        const matchStatBefore = sr.querySelector('.ef-stat')?.textContent || '';
        sr.querySelectorAll('.ef-btn')[3]?.click(); // Replace all
        await new Promise(x => setTimeout(x, 150));
        const taSyncedAfterReplace = ta.value;

        // Test Dry-Run Preview: resolves {{char}}, SKIPS {{setvar}}, NEVER mutates chatMetadata.variables!
        const varsBefore = JSON.stringify(SillyTavern.getContext().chatMetadata?.variables || {});
        const prevBtn = [...sr.querySelectorAll('.tbtn')].find(b => b.textContent.includes('Dry-Run'));
        prevBtn?.click();
        await new Promise(x => setTimeout(x, 120));
        const previewText = sr.querySelector('.preview-body')?.textContent || '';
        const varsAfter = JSON.stringify(SillyTavern.getContext().chatMetadata?.variables || {});

        // Test Live Linting catches unclosed macro {{char
        ta.value = 'Broken {{char macro';
        await new Promise(x => setTimeout(x, 650));
        const diagText = sr.querySelector('.diag-badge')?.textContent || '';

        // Restore original text and close popup without saving changes
        ta.value = origContent;
        promptManager.hidePopup();
        await new Promise(x => setTimeout(x, 250));

        return {
            cm6Loaded: st.cm6Loaded,
            promptEditActive: st.promptEditActive,
            hideAutoAttr,
            taReplaced,
            hasCm,
            findAlwaysVisible,
            matchStatBefore,
            replacedOk: taSyncedAfterReplace.includes('breeze and breeze!'),
            previewResolved: previewText.includes('Seraphina') && previewText.includes('dry-run skipped: setvar'),
            chatVarsUntouched: varsBefore === varsAfter && !varsAfter.includes('b17f_probe'),
            diagText,
        };
    })()`);
    check('17F.2/17F.3 Prompt Edit mounts lazy CM6 IDE with always-on Find & Replace, live textarea sync, linting, and zero-mutation Dry-Run Preview',
        promptEditTest.cm6Loaded && promptEditTest.promptEditActive && promptEditTest.hideAutoAttr === 'hide'
        && promptEditTest.taReplaced && promptEditTest.hasCm && promptEditTest.findAlwaysVisible
        && promptEditTest.matchStatBefore === '1 of 2' && promptEditTest.replacedOk
        && promptEditTest.previewResolved && promptEditTest.chatVarsUntouched
        && /error/i.test(promptEditTest.diagText),
        JSON.stringify(promptEditTest));

    // ---- 17F.4: Universal IDE Modal on Persona Description ----
    const univTest = await evA(`(async () => {
        const ta = document.querySelector('#persona_description');
        const orig = ta.value;
        let inputFired = false;
        const onInp = () => { inputFired = true; };
        ta.addEventListener('input', onInp);

        await window.__stDesktopPageKit.parts.ide.openModalForTextarea(ta, 'Persona Description');
        await new Promise(x => setTimeout(x, 220));
        const stOpen = window.__stDesktopPageKit.parts.ide.getState().modalOpen;
        const modalSr = document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot;
        const edSr = modalSr.querySelector('[data-stdesk-ide-editor]').shadowRoot;
        // Replace empty/existing via embedded find or set via CM view dispatch:
        // Use Find & Replace if text exists, or verify modal renders & Apply & Close syncs
        const [fInp, rInp] = edSr.querySelectorAll('.ef-inp');
        const hasCm = !!edSr.querySelector('.cm-editor');
        // Insert via typing event or regex match ^
        edSr.querySelectorAll('.ef-opt')[2].click(); // Regex ON
        fInp.value = '[\\\\s\\\\S]*';
        fInp.dispatchEvent(new Event('input', { bubbles: true }));
        rInp.value = '<persona>Sharp and observant.</persona>';
        await new Promise(x => setTimeout(x, 120));
        // If orig was empty, test with non-empty seed
        ta.removeEventListener('input', onInp);
        window.__stDesktopPageKit.parts.ide.closeModalIde();

        ta.value = 'Draft persona word.';
        let fired2 = false;
        ta.addEventListener('input', () => { fired2 = true; }, { once: true });
        await window.__stDesktopPageKit.parts.ide.openModalForTextarea(ta, 'Persona Description');
        await new Promise(x => setTimeout(x, 180));
        const edSr2 = document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot.querySelector('[data-stdesk-ide-editor]').shadowRoot;
        const [f2, r2] = edSr2.querySelectorAll('.ef-inp');
        f2.value = 'word';
        f2.dispatchEvent(new Event('input', { bubbles: true }));
        r2.value = '{{user}} bio';
        await new Promise(x => setTimeout(x, 100));
        edSr2.querySelectorAll('.ef-btn')[3].click(); // Replace all
        await new Promise(x => setTimeout(x, 100));
        // What is typed is in the field at once (Batch 25)
        await new Promise(x => setTimeout(x, 400));
        const appliedVal = ta.value, noApply = ![...edSr2.querySelectorAll('.tbtn')].some(b => /Apply|Cancel/.test(b.textContent));
        window.__stDesktopPageKit.parts.ide.closeModalIde();
        const closedAfter = !window.__stDesktopPageKit.parts.ide.getState().modalOpen;
        ta.value = orig;
        return { stOpen, hasCm, fired2, appliedVal, closedAfter, noApply };
    })()`);
    check('17F.4 Universal IDE modal opens for Persona, replaces via embedded Find & Replace, and writes into the field at once, without Apply',
        univTest.stOpen && univTest.hasCm && univTest.fired2
        && univTest.appliedVal === 'Draft persona {{user}} bio.' && univTest.closedAfter && univTest.noApply,
        JSON.stringify(univTest));

    // ---- Live toggle promptPro off and back on without reload ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    const offSt = await until(async () => {
        const st = await status();
        const p = await evA(`({
            ownBtns: document.querySelectorAll('[data-stdesk-ide-own]').length,
            modalHost: !!document.querySelector('[data-stdesk-part="ide-modal"]'),
            stay: window.__b17fStay === 'stay',
        })`);
        return st?.ide === 'off' && p.ownBtns === 0 && !p.modalHost && p.stay ? { st, p } : null;
    }, 10000, 100);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: true } }); 'ok'`);
    const onSt = await until(async () => {
        const st = await status();
        const p = await evA(`({
            ownBtns: document.querySelectorAll('button.stdesk-ide-launch').length,
            stay: window.__b17fStay === 'stay',
        })`);
        return st?.ide === 'on' && p.ownBtns >= 3 && p.stay ? { st, p } : null;
    }, 10000, 100);
    check('17F toggling Prompt Manager Pro / IDE off and back on tears down and restores all IDE UI with zero reload',
        !!offSt && !!onSt, JSON.stringify({ offSt, onSt }));

} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { P?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    finish();
}
