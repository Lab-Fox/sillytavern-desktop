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

    // ---- 17A.1: Collapsible desktop rail ----
    const railTest = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const rail = r.querySelector('.rail');
        const btn = r.querySelector('[data-guide="layout-rail-collapse"]');
        const beforeW = Math.round(rail.getBoundingClientRect().width);
        const beforeBody = document.body.classList.contains('stdesk-rail-collapsed');
        btn.click();
        await new Promise(x => setTimeout(x, 80));
        const collapsedW = Math.round(rail.getBoundingClientRect().width);
        const collapsedBody = document.body.classList.contains('stdesk-rail-collapsed');
        const stored1 = localStorage.getItem('stdesk-layout.railCollapsed');
        btn.click();
        await new Promise(x => setTimeout(x, 80));
        const restoredW = Math.round(rail.getBoundingClientRect().width);
        const restoredBody = document.body.classList.contains('stdesk-rail-collapsed');
        const stored0 = localStorage.getItem('stdesk-layout.railCollapsed');
        return { beforeW, beforeBody, collapsedW, collapsedBody, stored1, restoredW, restoredBody, stored0 };
    })()`);
    check('17A.1 collapsible desktop rail folds to compact icon strip, persists, and expands back',
        railTest.beforeW >= 120 && !railTest.beforeBody && railTest.collapsedW <= 60 && railTest.collapsedBody
        && railTest.stored1 === '1' && railTest.restoredW >= 120 && !railTest.restoredBody && railTest.stored0 === '0',
        JSON.stringify(railTest));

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
        r.querySelector('[data-guide="layout-zen"]').click();
        await new Promise(x => setTimeout(x, 60));
        const inByBtn = document.body.classList.contains('stdesk-plus-zen');
        r.querySelector('.zen-exit').click();
        await new Promise(x => setTimeout(x, 60));
        const outByExit = !document.body.classList.contains('stdesk-plus-zen') && r.querySelector('.zen-exit').hidden;
        return { beforeLeft, inZen, railHidden, quickHidden, exitVis, zenLeft, outByEsc, inByBtn, outByExit };
    })()`);
    check('17A.1 Zen reading mode hides chrome on Alt+Z, expands chat, and exits on Esc or Exit pill',
        zenTest.beforeLeft >= 100 && zenTest.inZen && zenTest.railHidden && zenTest.quickHidden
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
    // Hover the message first so extraMesButtons / mes_button are visible, then hover a titled mes_button via CDP.
    let polishTest = { formH: btnPos.formH, foundBtn: false };
    if (btnPos.foundBtn) {
        await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: btnPos.mx, y: btnPos.my });
        await sleep(80);
        const btnInfo = await evA(`(() => {
            const mes = document.querySelector('#chat .mes:last-child');
            const btn = [...(mes?.querySelectorAll('.mes_button[title]') || [])].find(b => {
                const r = b.getBoundingClientRect();
                return r.width > 4 && r.height > 4;
            });
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), origTitle: btn.getAttribute('title') };
        })()`);
        if (btnInfo) {
            await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: btnInfo.x, y: btnInfo.y });
            await sleep(80);
            const whileHover = await evA(`(() => {
                const btn = document.querySelector('#chat .mes:last-child .mes_button[data-stdesk-tip]');
                return {
                    found: !!btn,
                    whileTitle: btn ? btn.getAttribute('title') : 'missing',
                    whileData: btn ? btn.getAttribute('data-stdesk-tip') : '',
                    afterContent: btn ? getComputedStyle(btn, '::after').content : 'none',
                };
            })()`);
            await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
            await sleep(80);
            const afterHover = await evA(`(() => {
                const leftover = document.querySelector('#chat .mes:last-child .mes_button[data-stdesk-tip]');
                const restored = [...document.querySelectorAll('#chat .mes:last-child .mes_button[title]')].some(b => b.getAttribute('title') === ${JSON.stringify(btnInfo.origTitle)});
                return { leftover: !!leftover, restored };
            })()`);
            polishTest = { formH: btnPos.formH, foundBtn: true, origTitle: btnInfo.origTitle, ...whileHover, ...afterHover };
        }
    }
    check('17A.1 dynamic --stdesk-form-h tracks send form and message button hover avoids double native tooltip',
        polishTest.formH > 20 && polishTest.foundBtn && polishTest.found && polishTest.whileTitle === null
        && polishTest.whileData === polishTest.origTitle && polishTest.afterContent.includes(polishTest.origTitle)
        && !polishTest.leftover && polishTest.restored,
        JSON.stringify(polishTest));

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
        const afterTexts = [...r.querySelectorAll('.menu-item')].map(b => b.textContent);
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

    // ---- 17A.3: Responsive Quick Bar overflow (•••) ----
    const origSize = await a.main.ev(`(() => {
        const { BrowserWindow } = require('electron');
        const w = BrowserWindow.getAllWindows().find(x => x.getTitle() !== 'SillyTavern Desktop');
        if (!w) return null;
        const sz = w.getContentSize();
        w.setContentSize(760, Math.max(640, sz[1]));
        return sz;
    })()`);
    await sleep(300);
    const overflowTest = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const panel = document.querySelector('#left-nav-panel');
        if (panel && !panel.classList.contains('openDrawer')) r.querySelector('[data-guide="layout-open-presets"]').click();
        await new Promise(x => setTimeout(x, 300));
        window.dispatchEvent(new Event('resize'));
        await new Promise(x => setTimeout(x, 200));
        const moreBtn = r.querySelector('.quick-more');
        const moreVis = !!moreBtn && !moreBtn.hidden;
        const overflowed = [...r.querySelectorAll('.chip.chip-overflowed')].map(b => b.dataset.chip);
        let menuItems = [];
        if (moreVis) {
            moreBtn.click();
            await new Promise(x => setTimeout(x, 80));
            menuItems = [...r.querySelectorAll('.menu .menu-item')].map(b => b.dataset.value);
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
        if (panel && panel.classList.contains('openDrawer')) r.querySelector('[data-guide="layout-open-presets"]').click();
        return { moreVis, overflowed, menuItems };
    })()`);
    if (origSize) {
        await a.main.ev(`(() => {
            const { BrowserWindow } = require('electron');
            const w = BrowserWindow.getAllWindows().find(x => x.getTitle() !== 'SillyTavern Desktop');
            if (w) w.setContentSize(${origSize[0]}, ${origSize[1]});
            return 'ok';
        })()`);
        await sleep(250);
    }
    check('17A.3 narrow quick bar folds overflowing chips into the ••• overflow menu without horizontal clipping',
        overflowTest.moreVis && overflowTest.overflowed.length > 0
        && overflowTest.overflowed.every(k => overflowTest.menuItems.includes(k)),
        JSON.stringify(overflowTest));

    // ---- 17A.3: Context Token Meter chip + Dry-Run Prompt Inspector (0 API calls) ----
    const inspectorTest = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const chip = r.querySelector('[data-guide="layout-chip-context"]');
        const chipText = chip?.querySelector('.chip-text')?.textContent?.trim() || '';
        let apiCalls = 0;
        const origFetch = window.fetch;
        window.fetch = function(u, ...rest) {
            if (String(u).includes('/generate')) apiCalls++;
            return origFetch.apply(this, [u, ...rest]);
        };
        try {
            chip.click();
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
            if (presetsOpen) r.querySelector('[data-guide="layout-open-presets"]').click();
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

    // ---- 17A.4: Upgraded Chats panel (+ New Chat, Filter, Pin/Unpin, Inline Rename, Recent in Find) ----
    const chatsTest = await evA(`(async () => {
        const lay = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const panel = document.querySelector('#right-nav-panel');
        if (!panel.classList.contains('openDrawer')) lay.querySelector('[data-guide="layout-open-characters"]').click();
        for (let i = 0; i < 30 && !panel.classList.contains('openDrawer'); i++) await new Promise(x => setTimeout(x, 50));
        await window.__stDesktopPageKit.parts.plus.refreshChats();
        await new Promise(x => setTimeout(x, 250));
        const cr = document.querySelector('[data-stdesk-part="chats"]').shadowRoot;
        const beforeCount = cr.querySelectorAll('.sec:first-child .item').length;
        // Start a new chat via + button so we have a fresh throwaway chat to test Filter, Pin, and Rename.
        cr.querySelector('[data-guide="ui-plus-chats-new"]').click();
        for (let i = 0; i < 40; i++) {
            await new Promise(x => setTimeout(x, 120));
            if (cr.querySelectorAll('.sec:first-child .item').length > beforeCount) break;
        }
        const afterNewList = [...cr.querySelectorAll('.sec:first-child .item')].map(b => b.dataset.chat);
        const createdOk = afterNewList.length > beforeCount;

        // Filter chats
        const targetChat = afterNewList[afterNewList.length - 1];
        const filterInp = cr.querySelector('[data-guide="ui-plus-chats-search"]');
        filterInp.value = targetChat;
        filterInp.dispatchEvent(new Event('input', { bubbles: true }));
        const filteredList = [...cr.querySelectorAll('.sec:first-child .item')].map(b => b.dataset.chat);
        filterInp.value = '';
        filterInp.dispatchEvent(new Event('input', { bubbles: true }));
        const unfilteredLen = cr.querySelectorAll('.sec:first-child .item').length;

        // Pin last chat -> moves to index 0, then unpin
        const lastRow = [...cr.querySelectorAll('.sec:first-child .item-row')].at(-1);
        const pinTarget = lastRow?.querySelector('.item')?.dataset?.chat || '';
        lastRow?.querySelector('.act-pin')?.click();
        await new Promise(x => setTimeout(x, 120));
        const firstAfterPin = cr.querySelector('.sec:first-child .item')?.dataset?.chat || '';
        const firstHasPinOn = !!cr.querySelector('.sec:first-child .act-pin.on');
        // Unpin again
        cr.querySelector('.sec:first-child .act-pin.on')?.click();
        await new Promise(x => setTimeout(x, 120));
        const stillPinned = !!cr.querySelector('.sec:first-child .act-pin.on');

        // Inline rename the first chat in the list to a unique throwaway name
        const origRenameName = cr.querySelector('.sec:first-child .item')?.dataset?.chat || '';
        const newName = 'Batch17A Renamed ' + Date.now();
        cr.querySelector('.sec:first-child .act-ren')?.click();
        await new Promise(x => setTimeout(x, 80));
        const renInp = cr.querySelector('.rename-inp');
        let renamedOk = false;
        if (renInp) {
            renInp.value = newName;
            cr.querySelector('.rename-btn.ok')?.click();
            for (let i = 0; i < 40; i++) {
                await new Promise(x => setTimeout(x, 150));
                const list = [...cr.querySelectorAll('.sec:first-child .item')].map(b => b.dataset.chat);
                if (list.includes(newName)) { renamedOk = true; break; }
            }
        }

        // Verify Find palette includes recent/character chats
        window.__stDesktopPageKit.parts.plus.openFind();
        await new Promise(x => setTimeout(x, 300));
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const finp = pr.querySelector('.find-input');
        finp.value = newName;
        finp.dispatchEvent(new Event('input', { bubbles: true }));
        const findHasRenamed = [...pr.querySelectorAll('.row')].some(r => r.dataset.kind === 'chat' && r.textContent.includes(newName));
        window.__stDesktopPageKit.parts.plus.closeFind();

        if (panel.classList.contains('openDrawer')) lay.querySelector('[data-guide="layout-open-characters"]').click();
        return { beforeCount, createdOk, filteredList, unfilteredLen, pinTarget, firstAfterPin, firstHasPinOn, stillPinned, origRenameName, renamedOk, findHasRenamed };
    })()`);
    check('17A.4 Chats card supports + New Chat, live filter, Pin/Unpin, inline Rename, and Find integration',
        chatsTest.createdOk && chatsTest.filteredList.length === 1 && chatsTest.unfilteredLen >= 2
        && chatsTest.pinTarget && chatsTest.firstAfterPin === chatsTest.pinTarget && chatsTest.firstHasPinOn
        && !chatsTest.stillPinned && chatsTest.renamedOk && chatsTest.findHasRenamed,
        JSON.stringify(chatsTest));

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
            const undoBtn = sr.querySelector('[data-guide="ui-preset-undo"]');
            if (undoBtn && !undoBtn.hidden) {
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
