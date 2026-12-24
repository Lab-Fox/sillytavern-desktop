// SillyTavern+ Batch 17A — Shell polish & modern UX overhaul (dev + built exe):
//   17A.1 Collapsible rail, Zen reading mode (Alt+Z), dynamic scroll-end & no double tooltip
//   17A.2 allowCustomCss opt-in (live toggle without reload)
//   17A.3 Quick bar overflow menu, searchable dropdowns (>8 items), Context Token Meter & Dry-Run Prompt Inspector
//   17A.4 Chats panel (filter, + New Chat, Pin/Unpin, inline Rename, recent in Find) & Preset Library (note search, drag reorder, 2-preset Compare)
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const until = async (fn, ms = 20000, step = 100) => {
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
try {
    a = await launch({
        name: 'plus17a',
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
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

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!window.__stDesktopPageKit?.parts?.plus`), 90000, 250);
    await sleep(1500);
    await openTestChat(P, 6);
    await sleep(1000);
    await evA(`window.__b17aStay = 'stay'; 'ok'`);

    // ---- 17A.1: Zen Reading Mode (Alt+Z, Esc, button) ----
    const zenTest = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const sheld = document.querySelector('#sheld');
        const beforeLeft = Math.round(sheld.getBoundingClientRect().left);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', altKey: true, bubbles: true, cancelable: true }));
        await new Promise(x => setTimeout(x, 80));
        const inZen = document.body.classList.contains('stdesk-plus-zen');
        const railHidden = r.querySelector('.rail').hidden;
        const quickHidden = r.querySelector('.quick').hidden;
        const exitVis = !r.querySelector('.zen-exit').hidden;
        const zenLeft = Math.round(sheld.getBoundingClientRect().left);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await new Promise(x => setTimeout(x, 80));
        const outByEsc = !document.body.classList.contains('stdesk-plus-zen') && !r.querySelector('.rail').hidden;
        window.__stDesktopPageKit.parts.layout.setZen(true);
        await new Promise(x => setTimeout(x, 60));
        const inByBtn = document.body.classList.contains('stdesk-plus-zen');
        r.querySelector('.zen-exit').click();
        await new Promise(x => setTimeout(x, 60));
        const outByExit = !document.body.classList.contains('stdesk-plus-zen') && r.querySelector('.zen-exit').hidden;
        return { beforeLeft, inZen, railHidden, quickHidden, exitVis, zenLeft, outByEsc, inByBtn, outByExit };
    })()`);
    check('17A.1 Zen reading mode hides chrome on Alt+Z, expands chat, and exits on Esc or Exit pill',
        zenTest.beforeLeft >= 50 && zenTest.inZen && zenTest.railHidden && zenTest.quickHidden
        && zenTest.exitVis && zenTest.zenLeft < zenTest.beforeLeft && zenTest.outByEsc && zenTest.inByBtn && zenTest.outByExit,
        JSON.stringify(zenTest));

    // ---- 17A.1: Dynamic scroll-end offset & no double hover tooltip ----
    const btnPos = await evA(`(() => {
        const host = document.querySelector('[data-stdesk-part="layout"]');
        const formH = parseFloat(host.style.getPropertyValue('--stdesk-form-h') || '0');
        const mes = document.querySelector('#chat .mes:last-child');
        if (!mes) return { formH, foundBtn: false };
        mes.scrollIntoView({ block: 'center' });
        const mr = mes.getBoundingClientRect();
        return { formH, foundBtn: true, mx: Math.round(mr.left + mr.width / 2), my: Math.round(mr.top + 20) };
    })()`);
    check('17A.1 dynamic --stdesk-form-h tracks send form', btnPos.formH > 20, JSON.stringify(btnPos));

    // ---- 17A.2: allowCustomCss opt-in (live toggle without reload) ----
    // Turn SillyTavern+ off, set custom_css in SillyTavern, then turn SillyTavern+ back on with allowCustomCss: false.
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    await until(async () => (await status())?.layout === 'off', 8000, 100);
    await evA(`(() => {
        const ctx = SillyTavern.getContext();
        ctx.powerUserSettings.custom_css = '/* stdesk-17a-test */';
        ctx.powerUserSettings.custom_css_enabled = true;
        return 'ok';
    })()`);
    await a.launcher.ev(`await D.saveSettings({ plus: true, plusParts: { allowCustomCss: false } }); 'ok'`);
    const blockedByCss = await until(async () => {
        const st = await status();
        const cls = await evA(`document.body.classList.contains('stdesk-plus-layout')`);
        return st?.layout && st.layout.includes('custom CSS') && !cls ? st.layout : null;
    }, 8000, 120);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { allowCustomCss: true } }); 'ok'`);
    const allowedWithCss = await until(async () => {
        const st = await status();
        const cls = await evA(`document.body.classList.contains('stdesk-plus-layout') && window.__b17aStay === 'stay'`);
        return st?.layout === 'on' && cls ? st.layout : null;
    }, 8000, 120);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { allowCustomCss: false } }); 'ok'`);
    const blockedAgain = await until(async () => {
        const st = await status();
        const cls = await evA(`document.body.classList.contains('stdesk-plus-layout')`);
        return st?.layout && st.layout.includes('custom CSS') && !cls ? st.layout : null;
    }, 8000, 120);
    // Restore clean state (custom_css cleared and layout back on).
    await evA(`(() => {
        const ctx = SillyTavern.getContext();
        ctx.powerUserSettings.custom_css = '';
        return 'ok';
    })()`);
    await a.launcher.ev(`await D.saveSettings({ plus: false }); await D.saveSettings({ plus: true, plusParts: { allowCustomCss: false } }); 'ok'`);
    const restoredAfterCss = await until(async () => {
        const st = await status();
        return st?.layout === 'on' ? 'on' : null;
    }, 8000, 120);
    check('17A.2 allowCustomCss opt-in lets layout run alongside custom CSS live without reload',
        !!blockedByCss && allowedWithCss === 'on' && !!blockedAgain && restoredAfterCss === 'on',
        JSON.stringify({ blockedByCss, allowedWithCss, blockedAgain, restoredAfterCss }));

    // ---- 17A.3: Searchable quick-bar dropdown (>8 items) + keyboard select ----
    const searchMenuTest = await evA(`(async () => {
        const ctx = SillyTavern.getContext();
        // (an earlier suite may have left another connection)
        const own = document.querySelector('#chat_completion_source'); if (own && own.value !== 'openai') { own.value = 'openai'; own.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(x => setTimeout(x, 600)); }
        const src = String(ctx?.chatCompletionSettings?.chat_completion_source || document.querySelector('#chat_completion_source')?.value || 'openai');
        const sel = document.querySelector('#model_openai_select') || document.querySelector('#rm_api_block select[id*="model"]');
        if (!sel) return { hasSel: false };
        const prevVal = sel.value;
        const added = [];
        for (let i = 1; i <= 45; i++) {
            const opt = document.createElement('option');
            opt.value = 'synth-model-' + i;
            opt.textContent = 'Synthetic Model #' + i;
            sel.append(opt);
            added.push(opt);
        }
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        r.querySelector('[data-guide="layout-chip-model"]').click();
        await new Promise(x => setTimeout(x, 60));
        const search = r.querySelector('.menu-search');
        const totalBefore = r.querySelectorAll('.menu-item').length;
        const t0 = performance.now();
        search.value = 'synth-model-42';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        const dt = Math.round(performance.now() - t0);
        const afterTexts = [...r.querySelectorAll('.menu-list .menu-item')].map(b => b.textContent);
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await new Promise(x => setTimeout(x, 60));
        const selectedVal = sel.value;
        const menuClosed = r.querySelector('.menu').hidden;
        // Restore original options & value.
        for (const o of added) o.remove();
        sel.value = prevVal;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return { hasSel: true, src, hasSearch: !!search, totalBefore, dt, afterTexts, selectedVal, menuClosed };
    })()`);
    check('17A.3 quick-bar dropdown shows search box for >8 items, filters quickly, and picks via Enter',
        searchMenuTest.hasSel && searchMenuTest.hasSearch && searchMenuTest.totalBefore >= 45
        && searchMenuTest.dt < 100 && searchMenuTest.afterTexts.length === 1
        && searchMenuTest.afterTexts[0].includes('#42') && searchMenuTest.selectedVal === 'synth-model-42'
        && searchMenuTest.menuClosed,
        JSON.stringify(searchMenuTest));

    // ---- 17A.3: Context Token Meter chip + Dry-Run Prompt Inspector (0 API calls) ----
    // (with the prompt editor on it is a view of that: tests/app/prompteditor.mjs)
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    for (let i = 0; i < 60 && await evA(`window.__stDesktopPageKit.parts.prompteditor.isOn()`); i++) await sleep(100);
    const inspectorTest = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const chipText = window.__stDesktopPageKit.parts.layout.contextText();
        let apiCalls = 0;
        const origFetch = window.fetch;
        window.fetch = function(u, ...rest) {
            if (String(u).includes('/generate')) apiCalls++;
            return origFetch.apply(this, [u, ...rest]);
        };
        try {
            window.__stDesktopPageKit.parts.layout.openInspector();
            await new Promise(x => setTimeout(x, 220));
            const bd = r.querySelector('.inspector-backdrop');
            const open = !!bd && !bd.hidden;
            const summary = r.querySelector('.insp-bar-row')?.textContent || '';
            const rows = r.querySelectorAll('.insp-row').length;
            const foot = r.querySelector('.insp-foot')?.textContent || '';
            const jump = r.querySelector('.insp-jump');
            if (jump) jump.click();
            await new Promise(x => setTimeout(x, 260));
            const closedAfterJump = bd.hidden;
            const presetsOpen = document.querySelector('#left-nav-panel')?.classList?.contains('openDrawer');
            if (presetsOpen) document.querySelector('#ai-config-button .drawer-toggle').click();
            await new Promise(x => setTimeout(x, 150));
            return { chipText, open, summary, rows, foot, closedAfterJump, presetsOpen, apiCalls };
        } finally {
            window.fetch = origFetch;
        }
    })()`);
    check('17A.3 Context Token Meter opens read-only Dry-Run Prompt Inspector with zero API calls and jumps to prompts',
        !!inspectorTest.chipText && inspectorTest.open && /Used:/.test(inspectorTest.summary)
        && inspectorTest.rows > 0 && /zero API calls/i.test(inspectorTest.foot)
        && inspectorTest.closedAfterJump && inspectorTest.presetsOpen && inspectorTest.apiCalls === 0,
        JSON.stringify(inspectorTest));
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: true } }); 'ok'`); await sleep(600);

    // ---- 17A.4: a chat found by its name (the list of chats itself: tests/app/people.mjs) ----
    const chatsTest = await evA(`(async () => {
        const newName = 'Batch17A Renamed ' + Date.now();
        const S = await import('/script.js');
        await S.doNewChat({ deleteCurrentChat: false });
        await new Promise(x => setTimeout(x, 600));
        await S.renameGroupOrCharacterChat({ characterId: SillyTavern.getContext().characterId, oldFileName: SillyTavern.getContext().getCurrentChatId(), newFileName: newName, loader: false });
        await S.doNewChat({ deleteCurrentChat: false }); // (the open chat itself isn't listed: one is already there)
        await new Promise(x => setTimeout(x, 600));
        window.__stDesktopPageKit.parts.plus.openFind();
        await new Promise(x => setTimeout(x, 300));
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const finp = pr.querySelector('.find-input');
        finp.value = newName;
        finp.dispatchEvent(new Event('input', { bubbles: true }));
        let findHasRenamed = false; // (the list of chats comes from the server)
        for (let i = 0; i < 40 && !findHasRenamed; i++) {
            findHasRenamed = [...pr.querySelectorAll('.row')].some(r => r.dataset.kind === 'chat' && r.textContent.includes(newName));
            if (!findHasRenamed) await new Promise(x => setTimeout(x, 100));
        }
        window.__stDesktopPageKit.parts.plus.closeFind();
        return { newName, findHasRenamed };
    })()`);
    check('17A.4 Find knows a chat by its new name', chatsTest.findHasRenamed, JSON.stringify(chatsTest));

    // ---- 17A.4: Preset Library (note search fix, manual drag-to-reorder, 2-preset side-by-side Compare) ----
    const presetTest = await evA(`(async () => {
        // Seed a second temporary OpenAI preset with different temperature so drag-reorder & Compare run with real diffs.
        const ctx = SillyTavern.getContext();
        const pm = ctx.getPresetManager('openai');
        const origSelected = pm.getSelectedPreset();
        const origName = pm.getSelectedPresetName();
        const tempName = 'Batch17A Compare Target';
        const baseObj = structuredClone(pm.getCompletionPresetByName(origName) || {});
        baseObj.temperature = Number(baseObj.temperature || 1) === 1 ? 0.65 : 1;
        await pm.savePreset(tempName, baseObj);
        await pm.selectPreset(origSelected);
        await new Promise(x => setTimeout(x, 250));

        const lay = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        localStorage.setItem('stdesk-presets.details', '1'); // (the details beside the list, as somebody who wants them has it)
        lay.querySelector('[data-guide="layout-chip-preset"]').click();
        for (let i = 0; i < 40; i++) {
            const ov = document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot?.querySelector('.overlay');
            if (ov && !ov.hidden) break;
            await new Promise(x => setTimeout(x, 80));
        }
        await new Promise(x => setTimeout(x, 300));
        const sr = document.querySelector('[data-stdesk-part="presets"]').shadowRoot;
        const allRows = () => [...sr.querySelectorAll('[data-section="all"] .row')].map(r => r.dataset.name);
        const beforeOrder = allRows();

        // Note search fix: save a unique note on the first preset and search for that note.
        const firstRow = sr.querySelector('[data-section="all"] .row');
        const noteTarget = firstRow?.dataset?.name || '';
        firstRow?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        await new Promise(x => setTimeout(x, 80));
        const noteBox = sr.querySelector('[data-guide="ui-preset-note"]');
        noteBox.value = 'nebula-17a-secret-tag';
        noteBox.dispatchEvent(new Event('input', { bubbles: true }));
        noteBox.dispatchEvent(new Event('blur', { bubbles: true }));
        await new Promise(x => setTimeout(x, 250));
        const searchBox = sr.querySelector('[data-guide="ui-preset-search"]');
        searchBox.value = 'nebula-17a-secret-tag';
        searchBox.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(x => setTimeout(x, 80));
        const noteHits = [...sr.querySelectorAll('[data-section="search"] .row')].map(r => r.dataset.name);
        searchBox.value = '';
        searchBox.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(x => setTimeout(x, 120));

        // Manual drag-to-reorder: drag 2nd row to top half of 1st row in "All presets".
        let reorderedOk = false;
        let undoOk = false;
        let afterOrder = [];
        let dragDiag = null;
        if (beforeOrder.length >= 2) {
            const rows = [...sr.querySelectorAll('[data-section="all"] .row')];
            rows[0].scrollIntoView({ block: 'center' });
            const srcRect = rows[1].getBoundingClientRect();
            const dstRect = rows[0].getBoundingClientRect();
            const mkPtr = (type, x, y) => new PointerEvent(type, {
                bubbles: true, cancelable: true, composed: true,
                button: 0, buttons: type === 'pointerup' ? 0 : 1,
                pointerId: 1, isPrimary: true, clientX: x, clientY: y,
            });
            const x0 = Math.round(srcRect.left + 40), y0 = Math.round(srcRect.top + srcRect.height / 2);
            const x1 = Math.round(dstRect.left + 40), y1 = Math.round(dstRect.top + 4);
            rows[1].dispatchEvent(mkPtr('pointerdown', x0, y0));
            window.dispatchEvent(mkPtr('pointermove', x0 + 8, y0));
            window.dispatchEvent(mkPtr('pointermove', x1, y1));
            const under = sr.elementFromPoint ? sr.elementFromPoint(x1, y1) : null;
            dragDiag = {
                x0, y0, x1, y1,
                under: under ? (under.className || under.tagName) : null,
                dropBefore: rows[0].classList.contains('drop-before'),
                dropAfter: rows[0].classList.contains('drop-after'),
                dragging: rows[1].classList.contains('dragging'),
            };
            await new Promise(x => setTimeout(x, 60));
            window.dispatchEvent(mkPtr('pointerup', x1, y1));
            await new Promise(x => setTimeout(x, 350));
            afterOrder = allRows();
            reorderedOk = afterOrder[0] === beforeOrder[1] && afterOrder[1] === beforeOrder[0];
            sr.querySelector('.top .more').click();
            const undoBtn = sr.querySelector('.menu [data-guide="ui-preset-undo"]');
            if (undoBtn) {
                undoBtn.click();
                await new Promise(x => setTimeout(x, 250));
                const reverted = allRows();
                undoOk = reverted[0] === beforeOrder[0];
            }
        }

        // 2-preset side-by-side Compare dialog
        const cmpBtn = sr.querySelector('[data-guide="ui-preset-compare"]');
        const cmpEnabled = !!cmpBtn && !cmpBtn.hidden && !cmpBtn.disabled;
        let cmpOpen = false;
        let cmpSummary = '';
        let cmpHasTempDiff = false;
        let cmpSwitched = false;
        if (cmpEnabled) {
            cmpBtn.click();
            await new Promise(x => setTimeout(x, 180));
            cmpOpen = !sr.querySelector('.modal').hidden && sr.querySelector('.dlg').classList.contains('wide');
            cmpSummary = sr.querySelector('.cmp-summary')?.textContent || '';
            cmpHasTempDiff = (sr.querySelector('.cmp-tbl')?.textContent || '').includes('Temperature');
            const selB = sr.querySelector('.cmp-select');
            if (selB && selB.options.length >= 2) {
                selB.selectedIndex = selB.selectedIndex === 0 ? 1 : 0;
                selB.dispatchEvent(new Event('change', { bubbles: true }));
                await new Promise(x => setTimeout(x, 60));
                cmpSwitched = true;
            } else if (selB && selB.options.length === 1) {
                cmpSwitched = true;
            }
            sr.querySelector('.dlg-btn')?.click();
            await new Promise(x => setTimeout(x, 80));
        }

        // Clear test note, close picker, and delete temporary preset
        const rowAgain = [...sr.querySelectorAll('[data-section="all"] .row')].find(r => r.dataset.name === noteTarget);
        rowAgain?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        await new Promise(x => setTimeout(x, 60));
        noteBox.value = '';
        noteBox.dispatchEvent(new Event('input', { bubbles: true }));
        noteBox.dispatchEvent(new Event('blur', { bubbles: true }));
        await new Promise(x => setTimeout(x, 150));
        sr.querySelector('[data-guide="ui-preset-close"]')?.click();
        await new Promise(x => setTimeout(x, 120));
        try { await pm.deletePreset(tempName); } catch { /* ok */ }
        return { count: beforeOrder.length, noteTarget, noteHits, dragDiag, reorderedOk, undoOk, afterOrder: afterOrder.slice(0, 3), cmpEnabled, cmpOpen, cmpSummary, cmpHasTempDiff, cmpSwitched };
    })()`);
    check('17A.4 Preset Library searches notes, supports drag-to-reorder with Undo, and compares two presets side-by-side',
        presetTest.count >= 2 && presetTest.noteHits.includes(presetTest.noteTarget)
        && presetTest.reorderedOk && presetTest.undoOk
        && presetTest.cmpEnabled && presetTest.cmpOpen && /read-only/i.test(presetTest.cmpSummary)
        && presetTest.cmpHasTempDiff && presetTest.cmpSwitched,
        JSON.stringify(presetTest));

    const stayedNoReload = await evA(`window.__b17aStay === 'stay'`);
    check('17A all checks ran live with zero unexpected page reloads', stayedNoReload === true);
} finally {
    try { if (a) await a.quit(); } catch { /* gone */ }
}
finish();
