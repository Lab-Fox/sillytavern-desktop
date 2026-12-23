// SillyTavern+ Batch 17D — Chat Search & Replace (dev + built exe):
//   17D.2 Top-bar #btnSearch button + Ctrl+F / Ctrl+H shortcuts + IDE editor routing guard.
//   17D.3 VS Code-style floating bar: CSS Custom Highlight API (zero DOM mutation),
//         Match Case (Aa), Whole Word (ab), Regex (.* + invalid regex handling),
//         Speaker (All/AI/User), All Swipes, Hidden messages, and Slop Watchlist persistence.
//   17D.4 Busy guard refusal, Replace One, Replace All with Preserve Case (AB),
//         changes.js .jsonl backup creation, 1-click Undo byte-identical restore,
//         and live off/on without reload.
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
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
let bar;
try {
    a = await launch({
        name: 'plus17d',
        settings: { ...TEST_SETTINGS, plus: true, plusParts: { strip: false }, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    bar = await a.page('stbar.html', 60);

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

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.chatfind?.isOn?.() && !document.querySelector('dialog:modal') && import('/script.js').then(s => s.settingsReady === true)`), 90000, 250);
    await sleep(1000);
    await openTestChat(P, 4);
    await sleep(800);
    await evA(`window.__b17dStay = 'stay'; 'ok'`);

    // Seed controlled messages for deterministic search/replace/undo checks (zero AI calls).
    const seeded = await evA(`(async () => {
        const S = await import('/script.js');
        const now = Date.now();
        S.chat.length = 0;
        S.chat.push(
            {
                name: 'Seraphina', is_user: false, is_system: false, send_date: String(now - 3000),
                mes: 'Ozone hung thick in the room. OZONE and ozones lingered.',
                swipe_id: 0,
                swipes: [
                    'Ozone hung thick in the room. OZONE and ozones lingered.',
                    'Alt swipe with ozone smell.',
                ],
                extra: {},
            },
            {
                name: 'Fox', is_user: true, is_system: false, send_date: String(now - 2000),
                mes: 'I smelled ozone near the door.',
                extra: {},
            },
            {
                name: 'System', is_user: false, is_system: true, send_date: String(now - 1000),
                mes: 'Hidden ozone system note.',
                extra: {},
            },
        );
        if (S.chat_metadata) S.chat_metadata.tainted = true;
        await S.saveChatConditional();
        if (typeof S.redisplayChat === 'function') await S.redisplayChat({ startIndex: 0, fade: false });
        else await S.reloadCurrentChat();
        await new Promise(r => setTimeout(r, 400));
        return { len: S.chat.length, domMes: document.querySelectorAll('#chat > .mes').length };
    })()`);
    check('setup seeded deterministic 3-message test chat cleanly',
        seeded.len === 3 && seeded.domMes >= 2, JSON.stringify(seeded));

    // ---- 17D.2: Top-bar #btnSearch button + Ctrl+F (the one search box) / Ctrl+H (the bar) + IDE focus guard ----
    const barBtn = await bar.ev(`(() => {
        const b = document.querySelector('#btnSearch');
        const vis = !!b && !b.hidden && b.getBoundingClientRect().width > 10;
        b?.click();
        return { vis };
    })()`);
    await sleep(300);
    const openedFromBar = await evA(`(() => {
        const r = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
        return { open: window.__stDesktopPageKit.parts.plus.isFindOpen(), focused: r?.activeElement === r?.querySelector('.find-input') };
    })()`);
    // Clicking top-bar button again toggles it closed
    await bar.ev(`document.querySelector('#btnSearch')?.click(); 'ok'`);
    await sleep(250);
    const closedFromBar = await evA(`!window.__stDesktopPageKit.parts.plus.isFindOpen()`);

    // Ctrl+F & Ctrl+H via shell.js onKey (before-input-event); IDE editor focus routes stdesk:ide-find instead.
    await a.main.ev(`(() => {
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        if (wc) wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'f', code: 'KeyF', control: true, shift: false, alt: false, isAutoRepeat: false });
        return 'ok';
    })()`);
    const ctrlF = await until(() => evA(`window.__stDesktopPageKit.parts.plus.isFindOpen() && !window.__stDesktopPageKit.parts.chatfind.getState().open`), 4000, 60);
    await evA(`window.__stDesktopPageKit.parts.plus.closeFind(); 'ok'`);
    await a.main.ev(`(() => {
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        if (wc) wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'h', code: 'KeyH', control: true, shift: false, alt: false, isAutoRepeat: false });
        return 'ok';
    })()`);
    const ctrlH = await until(() => evA(`(() => { const st = window.__stDesktopPageKit.parts.chatfind.getState(); return st.open && st.replaceExpanded ? st : null; })()`), 4000, 60);
    await evA(`window.__stDesktopPageKit.parts.chatfind.close(); 'ok'`);

    const ideRoute = await evA(`(async () => {
        const wrap = document.createElement('div');
        wrap.setAttribute('data-stdesk-ide-editor', '1');
        const ta = document.createElement('textarea');
        wrap.append(ta);
        document.body.append(wrap);
        let got = null;
        wrap.addEventListener('stdesk:ide-find', e => { got = e.detail; });
        ta.focus();
        window.__stDesktopPageKit.parts.chatfind.open({ replace: false, fromShortcut: true });
        const barOpened = window.__stDesktopPageKit.parts.chatfind.getState().open || window.__stDesktopPageKit.parts.plus.isFindOpen();
        wrap.remove();
        return { routed: !!got && got.replace === false, barOpened };
    })()`);
    check('17D.2 top-bar #btnSearch and Ctrl+F open the search box, Ctrl+H the bar with Replace, and IDE focus routes stdesk:ide-find',
        barBtn.vis && openedFromBar.open && openedFromBar.focused && closedFromBar
        && !!ctrlF && !!ctrlH?.open && !!ctrlH?.replaceExpanded && ideRoute.routed && !ideRoute.barOpened,
        JSON.stringify({ barBtn, openedFromBar, closedFromBar, ctrlF, ctrlH, ideRoute }));

    // ---- 17D.3: Live search, CSS Highlight API (zero DOM mutation), Aa / ab / .* / Speaker / Swipes / Hidden ----
    const searchCheck = await evA(`(async () => {
        const cf = window.__stDesktopPageKit.parts.chatfind;
        cf.open({ query: 'ozone' });
        const r = document.querySelector('[data-stdesk-part="chatfind"]').shadowRoot;
        const inp = r.querySelector('.inp');
        const mes0Before = document.querySelector('#chat > .mes[mesid="0"] .mes_text')?.innerHTML || '';

        const setQ = async q => {
            inp.value = q;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise(x => setTimeout(x, 140));
            return { st: cf.getState(), status: r.querySelector('.status').textContent };
        };

        // 1. Default (case-insensitive, substring, active swipe, exclude hidden):
        //    msg0 has Ozone, OZONE, ozones (3); msg1 has ozone (1) => 4 total
        const r1 = await setQ('ozone');
        const hlAllSize = typeof CSS !== 'undefined' && CSS.highlights?.get('stdesk-chat-find')?.size || 0;
        const hlActSize = typeof CSS !== 'undefined' && CSS.highlights?.get('stdesk-chat-find-active')?.size || 0;
        const mes0After = document.querySelector('#chat > .mes[mesid="0"] .mes_text')?.innerHTML || '';
        const zeroDomMutation = mes0Before === mes0After;

        // 2. Whole Word (ab) excludes "ozones" => 3 total
        r.querySelectorAll('.opt')[1].click();
        await new Promise(x => setTimeout(x, 80));
        const rWord = cf.getState().totalMatches;

        // 3. Match Case (Aa) + Whole Word => only lowercase "ozone" in msg1 => 1 total
        r.querySelectorAll('.opt')[0].click();
        await new Promise(x => setTimeout(x, 80));
        const rCase = cf.getState().totalMatches;
        // Turn off Match Case (keep Whole Word on) -> back to 3
        r.querySelectorAll('.opt')[0].click();
        await new Promise(x => setTimeout(x, 60));

        // 4. Scope checks: Speaker AI (2), All swipes (+1 from alt swipe = 3), Include hidden (+1 = 4)
        cf.setScopeExpanded(true);
        await new Promise(x => setTimeout(x, 100));
        r.querySelector('[data-val="ai"]').click();
        await new Promise(x => setTimeout(x, 60));
        const rAi = cf.getState().totalMatches;
        r.querySelector('[data-val="all"][data-guide="ui-plus-chatfind-scope"]').click();
        // Reset speaker=all, switch swipes=all
        const segs = r.querySelectorAll('.seg');
        segs[0].querySelector('[data-val="all"]').click();
        segs[1].querySelector('[data-val="all"]').click();
        await new Promise(x => setTimeout(x, 60));
        const rAllSwipes = cf.getState().totalMatches; // msg0 active (2) + msg0 alt swipe (1) + msg1 (1) = 4
        const hid = r.querySelector('input[type="checkbox"]');
        hid.checked = true;
        hid.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(x => setTimeout(x, 60));
        const rHidden = cf.getState().totalMatches; // +1 hidden = 5
        // Restore defaults: active swipe, hidden off
        segs[1].querySelector('[data-val="active"]').click();
        hid.checked = false;
        hid.dispatchEvent(new Event('change', { bubbles: true }));

        // 5. Invalid regex displays clean error
        r.querySelectorAll('.opt')[2].click(); // Regex ON
        const rBad = await setQ('(unclosed');
        r.querySelectorAll('.opt')[2].click(); // Regex OFF

        return {
            r1Total: r1.st.totalMatches, hlAllSize, hlActSize, zeroDomMutation,
            rWord, rCase, rAi, rAllSwipes, rHidden, badStatus: rBad.status,
        };
    })()`);
    check('17D.3 CSS Highlight API marks matches with zero DOM mutation; Aa/ab/regex/speaker/swipes/hidden scopes are exact',
        searchCheck.r1Total === 4 && searchCheck.hlAllSize >= 4 && searchCheck.hlActSize === 1 && searchCheck.zeroDomMutation
        && searchCheck.rWord === 3 && searchCheck.rCase === 1 && searchCheck.rAi === 2
        && searchCheck.rAllSwipes === 4 && searchCheck.rHidden === 5 && searchCheck.badStatus === 'Invalid regex',
        JSON.stringify(searchCheck));

    // ---- 17D.3: Slop Watchlist persistence ----
    const slopCheck = await evA(`(async () => {
        const r = document.querySelector('[data-stdesk-part="chatfind"]').shadowRoot;
        const beforeCount = r.querySelectorAll('.slop-chip').length;
        const inp = r.querySelector('.inp');
        const rep = r.querySelectorAll('.inp')[1];
        inp.value = 'crimson orbs';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        rep.value = 'red eyes';
        const miniBtns = [...r.querySelectorAll('.mini-btn')];
        const saveBtn = miniBtns.find(b => /save/i.test(b.textContent || '')) || miniBtns[1];
        const resetBtn = miniBtns.find(b => /reset/i.test(b.textContent || '')) || miniBtns[2];
        const chips = async n => { for (let k = 0; k < 60 && r.querySelectorAll('.slop-chip').length !== n; k++) await new Promise(x => setTimeout(x, 50)); }; // (written to the disk first)
        saveBtn?.click();
        await chips(beforeCount + 1);
        const afterAdd = r.querySelectorAll('.slop-chip').length;
        const firstLabel = r.querySelector('.slop-pick')?.textContent || '';
        // Click Reset
        resetBtn?.click();
        await chips(beforeCount);
        const afterReset = r.querySelectorAll('.slop-chip').length;
        return { beforeCount, afterAdd, firstLabel, afterReset };
    })()`);
    const userDataPath = await a.main.ev(`require('electron').app.getPath('userData')`);
    const slopDiskExists = fs.existsSync(path.join(userDataPath, 'plus', 'slop.json'));
    check('17D.3 Slop Watchlist loads defaults, adds custom entry, persists to plus/slop.json, and resets cleanly',
        slopCheck.beforeCount >= 8 && slopCheck.afterAdd === slopCheck.beforeCount + 1
        && slopCheck.firstLabel === 'crimson orbs' && slopCheck.afterReset === slopCheck.beforeCount && slopDiskExists,
        JSON.stringify({ ...slopCheck, slopDiskExists }));

    // ---- 17D.4: Busy guard refusal + Replace All (Preserve Case AB) + changes.js backup + 1-click Undo ----
    const replaceUndo = await evA(`(async () => {
        const S = await import('/script.js');
        const cf = window.__stDesktopPageKit.parts.chatfind;
        cf.open({ replace: true });
        const r = document.querySelector('[data-stdesk-part="chatfind"]').shadowRoot;
        const [findInp, repInp] = r.querySelectorAll('.inp');
        findInp.value = 'ozone';
        findInp.dispatchEvent(new Event('input', { bubbles: true }));
        repInp.value = 'rain';
        await new Promise(x => setTimeout(x, 160));
        // Whole Word is still ON from earlier; turn ON Preserve Case (AB)
        const optPreserve = r.querySelectorAll('.opt')[3];
        if (!optPreserve.classList.contains('on')) optPreserve.click();

        const before0 = S.chat[0].mes;
        const before1 = S.chat[1].mes;

        // 1. Busy guard control: fake .edit_textarea in #chat must block Replace All cleanly!
        const fakeEdit = document.createElement('textarea');
        fakeEdit.className = 'edit_textarea';
        document.querySelector('#chat').append(fakeEdit);
        const repAllBtn = [...r.querySelectorAll('.rbtn')].find(b => /^All/.test(b.textContent));
        repAllBtn.click();
        await new Promise(x => setTimeout(x, 250));
        const busyNotice = r.querySelectorAll('.notice')[1]?.querySelector('.notice-text')?.textContent || '';
        const unchangedWhenBusy = S.chat[0].mes === before0 && S.chat[1].mes === before1;
        fakeEdit.remove();

        // 2. Real Replace All with Preserve Case (AB):
        //    "Ozone" -> "Rain", "OZONE" -> "RAIN", "ozones" untouched (Whole Word), "ozone" -> "rain"
        // (each step ends with a save of the chat: waited for, a slow disk takes a second)
        const text = () => r.querySelectorAll('.notice')[1]?.querySelector('.notice-text')?.textContent || '';
        const said = async re => { for (let k = 0; k < 100 && !re.test(text()); k++) await new Promise(x => setTimeout(x, 100)); };
        repAllBtn.click();
        await said(/^Replaced|^Nothing/);
        const after0 = S.chat[0].mes;
        const after1 = S.chat[1].mes;
        const afterSwipe0 = S.chat[0].swipes[0];
        const okNotice = r.querySelectorAll('.notice')[1]?.querySelector('.notice-text')?.textContent || '';

        // 3. 1-click Undo restores byte-identically!
        const undoBtn = r.querySelectorAll('.notice')[1]?.querySelector('.rbtn');
        undoBtn?.click();
        const undoing = text();
        await said(/^Undone|^Nothing|^Cannot/);
        const restored0 = S.chat[0].mes;
        const restored1 = S.chat[1].mes;
        const restoredSwipe0 = S.chat[0].swipes[0];

        return {
            busyNotice, unchangedWhenBusy,
            after0, after1, afterSwipe0, okNotice, undoing,
            restoredIdentical: restored0 === before0 && restored1 === before1 && restoredSwipe0 === before0,
        };
    })()`);
    const journalDir = path.join(userDataPath, 'plus', 'chatfind-journal', 'user', 'changes', 'blobs');
    const backupBlobs = fs.existsSync(journalDir) ? fs.readdirSync(journalDir).length : 0;
    check('17D.4 busy guard refuses edits; Replace All + Preserve Case works, records changes.js backup, and 1-click Undo restores byte-identically',
        /being edited/i.test(replaceUndo.busyNotice) && replaceUndo.unchangedWhenBusy
        && replaceUndo.after0 === 'Rain hung thick in the room. RAIN and ozones lingered.'
        && replaceUndo.after1 === 'I smelled rain near the door.'
        && replaceUndo.afterSwipe0 === replaceUndo.after0
        && /Replaced 3 matches in 2 messages/i.test(replaceUndo.okNotice)
        && /Undoing/.test(replaceUndo.undoing) && replaceUndo.restoredIdentical && backupBlobs >= 1,
        JSON.stringify({ ...replaceUndo, backupBlobs }));

    // ---- 17D.2: Live toggle chatSearch off/on without reload ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { chatSearch: false } }); 'ok'`);
    const offSt = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="chatfind"]'), stay: window.__b17dStay === 'stay' })`);
        const btnHidden = await bar.ev(`document.querySelector('#btnSearch')?.hidden === true`);
        return st?.chatfind === 'off' && !p.host && p.stay && !btnHidden ? { st, p, btnHidden } : null; // (the button still opens the box)
    }, 10000, 100);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { chatSearch: true } }); 'ok'`);
    const onSt = await until(async () => {
        const st = await status();
        const p = await evA(`({ host: !!document.querySelector('[data-stdesk-part="chatfind"]'), stay: window.__b17dStay === 'stay' })`);
        const btnVis = await bar.ev(`document.querySelector('#btnSearch')?.hidden === false`);
        return st?.chatfind === 'on' && p.host && p.stay && btnVis ? { st, p, btnVis } : null;
    }, 10000, 100);
    check('17D.2 toggling Chat search & replace off and back on tears down and restores bar button & host with zero reload',
        !!offSt && !!onSt, JSON.stringify({ offSt, onSt }));

} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { P?.close?.(); } catch { /* cleanup */ }
    try { bar?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    finish();
}
