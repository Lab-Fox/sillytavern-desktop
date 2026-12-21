// Batch 17: Find anything (17.1), Basic / Everything (17.2), Chats at hand
// (17.3), and per-piece toggles under "SillyTavern+ …" (17.4).
// Runs in dev or built exe (ST_EXE). Needs ST_CLONE (throwaway) and ST_RUNS.
// Never presses Enter in SillyTavern's chat box or calls any AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const NAME = 'plusbatch17';
const USER = path.join(CLONE, 'data', 'default-user');
const CLONE_SETTINGS = path.join(USER, 'settings.json');
const OPENAI_DIR = path.join(USER, 'OpenAI Settings');
const WORLDS_DIR = path.join(USER, 'worlds');
const TEST_PRESET = 'Batch17 Find Preset';
const hadSettings = fs.existsSync(CLONE_SETTINGS) ? fs.readFileSync(CLONE_SETTINGS) : null;
skipWelcome(CLONE);

const snapDir = dir => {
    const m = new Map();
    try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) m.set(f, fs.readFileSync(p)); } } catch { /* none */ }
    return m;
};
const restoreDir = (dir, before) => {
    try {
        for (const f of fs.readdirSync(dir)) if (!before.has(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* gone */ } }
        for (const [f, buf] of before) fs.writeFileSync(path.join(dir, f), buf);
    } catch { /* none */ }
};
const openaiBefore = snapDir(OPENAI_DIR);
const worldsBefore = snapDir(WORLDS_DIR);

// Remove any leftover second chat from an interrupted run before starting.
try {
    const chatsDir = path.join(USER, 'chats');
    for (const sub of fs.readdirSync(chatsDir)) {
        const p = path.join(chatsDir, sub, 'Batch17 Second Chat.jsonl');
        if (fs.existsSync(p)) fs.unlinkSync(p);
    }
} catch { /* none */ }

const defaultPreset = path.join(OPENAI_DIR, 'Default.json');
if (fs.existsSync(defaultPreset)) fs.copyFileSync(defaultPreset, path.join(OPENAI_DIR, TEST_PRESET + '.json'));
try {
    const s = JSON.parse(fs.readFileSync(CLONE_SETTINGS, 'utf8'));
    s.power_user = s.power_user || {};
    Object.assign(s.power_user, { custom_css: '', custom_css_enabled: true, movingUI: false, waifuMode: false, auto_swipe: false, fast_ui_mode: true });
    if (s.accountStorage && typeof s.accountStorage === 'object') {
        delete s.accountStorage.NavLockOn;
        delete s.accountStorage.LNavLockOn;
        delete s.accountStorage.WINavLockOn;
        delete s.accountStorage.pinnedChats;
    }
    if (s.oai_settings && typeof s.oai_settings === 'object') {
        s.oai_settings.freq_pen_openai = 0;
        s.oai_settings.pres_pen_openai = 0;
    }
    fs.writeFileSync(CLONE_SETTINGS, JSON.stringify(s, null, 4));
} catch (e) { console.log('Clone settings setup failed:', e.message); }

const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
const until = async (fn, ms = 15000, step = 100) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return r;
};

let a, P, bar;
try {
    a = await launch({
        name: NAME,
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    bar = await a.page('stbar.html');
    const evA = async e => {
        const r = await P.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    const status = () => a.main.ev(`(() => {
        const kit = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? kit.status(wc) : null;
    })()`);

    await until(() => evA(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (SillyTavern.getContext().getWorldInfoNames?.()?.length || 0) > 0 && !document.querySelector('.splash-screen')`), 90000, 250);
    await sleep(800);
    await openTestChat(P, 8);
    // Dismiss any startup/import modal <dialog> that makes the page inert to focus.
    await evA(`document.querySelectorAll('dialog[open]').forEach(d => d.close()); 'ok'`);
    // Create a second saved chat for the open test character so chat switching + pinned order have 2+ real chats.
    const chatPair = await evA(`(async () => {
        const ctx = SillyTavern.getContext();
        const first = ctx.getCurrentChatId();
        const ch = ctx.characters[ctx.characterId];
        const secondName = 'Batch17 Second Chat';
        const lines = [
            JSON.stringify({ user_name: ctx.name1 || 'User', character_name: ch.name, create_date: '2026-12-20 @12h 00m 00s' }),
            JSON.stringify({ name: ch.name, is_user: false, is_system: false, send_date: '2026-12-20 @12h 00m 01s', mes: 'Second test chat line.' }),
        ];
        const saveRes = await fetch('/api/chats/save', {
            method: 'POST',
            headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ ch_name: ch.name, file_name: secondName, chat: lines.map(l => JSON.parse(l)), avatar_url: ch.avatar }),
        });
        return { first, secondName, avatar: ch.avatar, ok: saveRes.ok };
    })()`);
    await sleep(600);

    const ready = await until(() => evA(`!!document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot`), 15000);
    const st0 = await status();
    check('plus and layout parts start on with SillyTavern+', !!ready && st0?.plus === 'on' && st0?.layout === 'on', JSON.stringify(st0));

    // ---- 17.1: Find anything (strip button, Ctrl+Shift+K, Ctrl+K untouched, all 6 categories) ----
    const stripFind = await evA(`(() => {
        const r = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const btn = r?.querySelector('[data-guide="layout-find"]');
        if (!btn) return null;
        btn.click();
        const pr = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
        const bd = pr?.querySelector('.backdrop');
        const inp = pr?.querySelector('.find-input');
        const open = !!bd && !bd.hidden;
        const focused = pr?.activeElement === inp;
        pr?.querySelector('.find-close')?.click();
        return { open, focused, closedAfter: !!bd?.hidden };
    })()`);
    check('17.1 strip Find button opens finder, focuses input and closes cleanly',
        stripFind?.open && stripFind?.focused && stripFind?.closedAfter, JSON.stringify(stripFind));

    // Control: Ctrl+K (without Shift) must NOT open Find.
    const ctrlK = await evA(`(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, shiftKey: false, bubbles: true, cancelable: true }));
        const bd = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot?.querySelector('.backdrop');
        return { openedOnCtrlK: !!bd && !bd.hidden };
    })()`);
    check('17.1 control: Ctrl+K without Shift does not open Find', ctrlK.openedOnCtrlK === false, JSON.stringify(ctrlK));

    // Ctrl+Shift+K via main before-input-event opens Find, and pressing it again toggles Find closed & restores focus.
    await evA(`document.querySelector('#send_textarea')?.focus(); 'ok'`);
    await a.main.ev(`(() => {
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        if (wc) wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'K', code: 'KeyK', control: true, shift: true, alt: false, isAutoRepeat: false });
        return 'ok';
    })()`);
    const ctrlShiftKOpen = await until(() => evA(`(() => {
        const bd = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot?.querySelector('.backdrop');
        return !!bd && !bd.hidden;
    })()`), 6000, 80);
    await a.main.ev(`(() => {
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        if (wc) wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'K', code: 'KeyK', control: true, shift: true, alt: false, isAutoRepeat: false });
        return 'ok';
    })()`);
    const ctrlShiftKClosed = await until(() => evA(`(() => {
        const bd = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot?.querySelector('.backdrop');
        return !!bd && bd.hidden && document.activeElement === document.querySelector('#send_textarea');
    })()`), 6000, 80);
    check('17.1 Ctrl+Shift+K toggles Find open and closed and restores focus',
        ctrlShiftKOpen === true && ctrlShiftKClosed === true, JSON.stringify({ ctrlShiftKOpen, ctrlShiftKClosed }));

    // Reopen Find via Ctrl+Shift+K for everyday-word search.
    await a.main.ev(`(() => {
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        if (wc) wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'K', code: 'KeyK', control: true, shift: true, alt: false, isAutoRepeat: false });
        return 'ok';
    })()`);
    await until(() => evA(`!document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot?.querySelector('.backdrop')?.hidden`), 6000, 80);

    // Everyday words: "shorter replies" -> Max reply tokens, opens Presets drawer, scrolls & flashes.
    const everyday = await evA(`(async () => {
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = 'shorter replies';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const first = pr.querySelector('.row');
        const title = first?.querySelector('.row-title')?.textContent || '';
        const badge = first?.querySelector('.row-badge')?.textContent || '';
        first?.click();
        for (let i = 0; i < 30; i++) {
            if (document.querySelector('#left-nav-panel')?.classList.contains('openDrawer') && document.querySelector('.stdesk-plus-flash')) break;
            await new Promise(r => setTimeout(r, 50));
        }
        const drawerOpen = !!document.querySelector('#left-nav-panel')?.classList.contains('openDrawer');
        const flashed = !!document.querySelector('.stdesk-plus-flash');
        const target = document.querySelector('#openai_max_tokens');
        const rect = target?.getBoundingClientRect();
        const inView = !!rect && rect.top >= -20 && rect.bottom <= window.innerHeight + 20;
        return { title, badge, drawerOpen, flashed, inView };
    })()`);
    check('17.1 everyday words ("shorter replies") finds Max reply tokens, opens drawer, scrolls and lights up',
        everyday.title === 'Max reply tokens' && everyday.badge === 'Setting' && everyday.drawerOpen && everyday.flashed && everyday.inView,
        JSON.stringify(everyday));

    // Setting inside a collapsed inline-drawer ("Recursive Scan" in World Info) auto-expands inline-drawer.
    const nestedSetting = await evA(`(async () => {
        window.__stDesktopPageKit.parts.plus.openFind();
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = 'Recursive Scan';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const row = [...pr.querySelectorAll('.row')].find(r => r.dataset.kind === 'setting' && /recursive/i.test(r.textContent));
        row?.click();
        for (let i = 0; i < 35; i++) {
            const wi = document.querySelector('#WorldInfo');
            const cb = document.querySelector('#world_info_recursive');
            if (wi?.classList.contains('openDrawer') && cb && cb.getBoundingClientRect().height > 0) break;
            await new Promise(r => setTimeout(r, 60));
        }
        const cb = document.querySelector('#world_info_recursive');
        const r = cb?.getBoundingClientRect();
        return { drawerOpen: !!document.querySelector('#WorldInfo')?.classList.contains('openDrawer'), visible: !!r && r.width > 0 && r.height > 0, flashed: !!document.querySelector('.stdesk-plus-flash') };
    })()`);
    check('17.1 Find opens a setting inside a collapsed inline-drawer and lights it up',
        nestedSetting.drawerOpen && nestedSetting.visible && nestedSetting.flashed, JSON.stringify(nestedSetting));

    // Presets category: switch to seeded preset through Find.
    const findPreset = await evA(`(async () => {
        window.__stDesktopPageKit.parts.plus.openFind();
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = ${JSON.stringify(TEST_PRESET)};
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const row = [...pr.querySelectorAll('.row')].find(r => r.dataset.kind === 'preset');
        const found = row?.querySelector('.row-title')?.textContent || '';
        row?.click();
        await new Promise(r => setTimeout(r, 350));
        const active = SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName();
        return { found, active };
    })()`);
    check('17.1 Find locates and switches a preset through SillyTavern',
        findPreset.found === TEST_PRESET && findPreset.active === TEST_PRESET, JSON.stringify(findPreset));

    // Characters, Chats of open character, Lorebooks, Commands in Find.
    const findOtherCats = await evA(`(async () => {
        window.__stDesktopPageKit.parts.plus.openFind();
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        const queryCat = (cat, q) => {
            pr.querySelector('[data-cat="' + cat + '"]')?.click();
            inp.value = q;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            return [...pr.querySelectorAll('.row')].map(r => ({ kind: r.dataset.kind, title: r.querySelector('.row-title')?.textContent || '' }));
        };
        // Wait for async chat list to populate in Find.
        for (let i = 0; i < 30; i++) {
            if (queryCat('chat', '').length > 0) break;
            await new Promise(r => setTimeout(r, 100));
        }
        const chars = queryCat('character', '');
        const chats = queryCat('chat', 'Batch17 Second Chat');
        const allChats = queryCat('chat', '');
        const lores = queryCat('lorebook', '');
        const cmds = queryCat('command', 'echo');
        // Click /echo command -> inserts "/echo " in #send_textarea without sending!
        const echoRow = [...pr.querySelectorAll('.row')].find(r => r.querySelector('.row-title')?.textContent === '/echo');
        echoRow?.click();
        const box = document.querySelector('#send_textarea');
        const boxVal = box?.value || '';
        const boxFocused = document.activeElement === box;
        // Control: non-empty draft in #send_textarea must be preserved (not wiped) when inserting a command.
        let draftVal = '';
        if (box) {
            box.value = 'keep my draft';
            box.setSelectionRange(box.value.length, box.value.length);
            window.__stDesktopPageKit.parts.plus.openFind();
            queryCat('command', 'echo');
            const echoRow2 = [...pr.querySelectorAll('.row')].find(r => r.querySelector('.row-title')?.textContent === '/echo');
            echoRow2?.click();
            draftVal = box.value;
            box.value = '';
        }
        // Also test clicking a lorebook in Find opens World Info and selects it in the editor.
        window.__stDesktopPageKit.parts.plus.openFind();
        const loreRows = queryCat('lorebook', lores[0]?.title || '');
        const loreRow = pr.querySelector('.row');
        loreRow?.click();
        await new Promise(r => setTimeout(r, 350));
        const edSel = document.querySelector('#world_editor_select');
        const edSelected = edSel?.selectedOptions?.[0]?.textContent?.trim() || '';
        return {
            charCount: chars.length,
            chatHit: chats[0]?.title || '',
            allChats: allChats.map(x => x.title),
            loreCount: lores.length,
            loreSelected: edSelected,
            loreExpected: lores[0]?.title || '',
            cmdHit: cmds.some(x => x.title === '/echo'),
            boxVal,
            draftVal,
            boxFocused,
        };
    })()`);
    check('17.1 Find searches characters, chats of open character, lorebooks and commands (preserving drafts)',
        findOtherCats.charCount >= 1 && findOtherCats.chatHit === 'Batch17 Second Chat' && findOtherCats.loreCount >= 1
        && findOtherCats.loreSelected === findOtherCats.loreExpected
        && findOtherCats.cmdHit && findOtherCats.boxVal === '/echo '
        && findOtherCats.draftVal === 'keep my draft\n/echo ' && findOtherCats.boxFocused,
        JSON.stringify(findOtherCats));

    // ---- 17.2: Basic / Everything ----
    const startsEverything = await evA(`({
        bodyBasic: document.body.classList.contains('stdesk-plus-basic'),
        hiddenCount: document.querySelectorAll('.stdesk-basic-hide').length,
        footers: document.querySelectorAll('[data-stdesk-part="basic-more"]').length,
    })`);
    check('17.2 starts with Everything (nothing hidden by Basic)',
        !startsEverything.bodyBasic && startsEverything.hiddenCount === 0 && startsEverything.footers === 0,
        JSON.stringify(startsEverything));

    // Turn Basic on via settings.plusParts.basic = true.
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true, quickBar: true, picker: true, basic: true } }); 'ok'`);
    const basicOn = await until(() => evA(`document.body.classList.contains('stdesk-plus-basic') && document.querySelectorAll('[data-stdesk-part="basic-more"]').length > 0`), 8000, 80);
    const basicState = await evA(`(() => {
        const left = document.querySelector('#left-nav-panel');
        const freq = document.querySelector('#freq_pen_openai');
        const temp = document.querySelector('#temp_openai');
        const extDrawer = document.querySelector('#rm_extensions_block');
        const leftFooter = left?.querySelector('[data-stdesk-part="basic-more"]')?.shadowRoot?.querySelector('button');
        const settingsFooter = document.querySelector('#user-settings-block [data-stdesk-part="basic-more"]')?.shadowRoot?.querySelector('button');
        const extHidden = extDrawer ? extDrawer.querySelectorAll('.stdesk-basic-hide').length : -1;
        const nemoHidden = document.querySelectorAll('[id*="nemo"].stdesk-basic-hide, [class*="nemo"].stdesk-basic-hide').length;
        // Quick Prompts Edit header must remain visible because it contains basic #main_prompt_quick_edit_textarea.
        const pmMain = document.querySelector('#main_prompt_quick_edit_textarea');
        const pmToggle = pmMain?.closest?.('.inline-drawer')?.querySelector?.(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
        const pmToggleHidden = !!(pmToggle && (pmToggle.classList.contains('stdesk-basic-hide') || pmToggle.closest('.stdesk-basic-hide')));
        return {
            freqHidden: !!(freq && (freq.classList.contains('stdesk-basic-hide') || freq.closest('.stdesk-basic-hide'))),
            tempHidden: !!(temp && (temp.classList.contains('stdesk-basic-hide') || temp.closest('.stdesk-basic-hide'))),
            pmToggleHidden,
            leftMoreText: leftFooter?.textContent || '',
            settingsMoreText: settingsFooter?.textContent || '',
            extHidden,
            nemoHidden,
        };
    })()`);
    check('17.2 Basic hides unchanged non-basic settings, keeps basic settings, headers and extensions, and shows "N more settings"',
        !!basicOn && basicState.freqHidden && !basicState.tempHidden && !basicState.pmToggleHidden
        && /^\d+ more settings?$/.test(basicState.leftMoreText) && /^\d+ more settings?$/.test(basicState.settingsMoreText)
        && basicState.extHidden === 0 && basicState.nemoHidden === 0,
        JSON.stringify(basicState));

    // Changed from default MUST stay visible in Basic mode!
    const changedStays = await evA(`(async () => {
        const freq = document.querySelector('#freq_pen_openai');
        freq.value = '0.5';
        freq.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 220));
        const visibleWhileChanged = !(freq.classList.contains('stdesk-basic-hide') || freq.closest('.stdesk-basic-hide'));
        // Reset back to default 0 -> hidden again.
        freq.value = '0';
        freq.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 220));
        const hiddenWhenDefault = !!(freq.classList.contains('stdesk-basic-hide') || freq.closest('.stdesk-basic-hide'));
        return { visibleWhileChanged, hiddenWhenDefault };
    })()`);
    check('17.2 a setting changed from its default stays visible in Basic mode and hides again when reset',
        changedStays.visibleWhileChanged && changedStays.hiddenWhenDefault, JSON.stringify(changedStays));

    // Clicking "N more settings" expands that drawer and toggles back; Find jumping to a hidden setting expands it too.
    const moreToggle = await evA(`(async () => {
        const btn = document.querySelector('#left-nav-panel [data-stdesk-part="basic-more"]')?.shadowRoot?.querySelector('button');
        const beforeText = btn?.textContent || '';
        btn?.click();
        const expandedText = btn?.textContent || '';
        const hiddenWhileExpanded = document.querySelectorAll('#left-nav-panel .stdesk-basic-hide').length;
        btn?.click();
        const collapsedText = btn?.textContent || '';
        const hiddenAfterCollapse = document.querySelectorAll('#left-nav-panel .stdesk-basic-hide').length;
        // Now use Find to jump to Frequency penalty (currently hidden in Basic) -> must expand drawer so it is visible!
        window.__stDesktopPageKit.parts.plus.openFind();
        const pr = document.querySelector('[data-stdesk-part="plus"]').shadowRoot;
        const inp = pr.querySelector('.find-input');
        inp.value = 'Frequency penalty';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        pr.querySelector('.row')?.click();
        await new Promise(r => setTimeout(r, 300));
        const freq = document.querySelector('#freq_pen_openai');
        const revealedByFind = !(freq.classList.contains('stdesk-basic-hide') || freq.closest('.stdesk-basic-hide'));
        return { beforeText, expandedText, hiddenWhileExpanded, collapsedText, hiddenAfterCollapse, revealedByFind };
    })()`);
    check('17.2 "N more settings" expands/collapses the drawer and Find reveals hidden settings',
        /^\d+ more/.test(moreToggle.beforeText) && moreToggle.expandedText === 'Show basic settings only'
        && moreToggle.hiddenWhileExpanded === 0 && /^\d+ more/.test(moreToggle.collapsedText)
        && moreToggle.hiddenAfterCollapse > 0 && moreToggle.revealedByFind,
        JSON.stringify(moreToggle));

    // Return Basic back to off (Everything) cleanly.
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true, quickBar: true, picker: true, basic: false } }); 'ok'`);
    await until(() => evA(`!document.body.classList.contains('stdesk-plus-basic') && document.querySelectorAll('[data-stdesk-part="basic-more"]').length === 0`), 8000, 80);

    // ---- 17.3: Chats at hand in Characters panel ----
    const chatsOpen = await evA(`(async () => {
        const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const panel = document.querySelector('#right-nav-panel');
        if (!panel.classList.contains('openDrawer')) lay?.querySelector('[data-guide="layout-open-characters"]')?.click();
        for (let i = 0; i < 30 && !panel.classList.contains('openDrawer'); i++) await new Promise(r => setTimeout(r, 50));
        await window.__stDesktopPageKit.parts.plus.refreshChats();
        await new Promise(r => setTimeout(r, 250));
        const cr = document.querySelector('[data-stdesk-part="chats"]')?.shadowRoot;
        const charRows = [...(cr?.querySelectorAll('.sec:first-child .item') || [])].map(b => b.dataset.chat);
        const recentRows = [...(cr?.querySelectorAll('.sec:last-child .item') || [])].map(b => b.dataset.chat);
        return { mounted: !!cr, charRows, recentRows };
    })()`);
    check('17.3 Characters panel shows the open character chats and last <=10 recent chats',
        chatsOpen.mounted && chatsOpen.charRows.includes('Batch17 Second Chat') && chatsOpen.charRows.length >= 2 && chatsOpen.recentRows.length <= 10,
        JSON.stringify(chatsOpen));

    // Pinned chats sort first (control: pin the LAST/non-first chat and prove it moves to index 0) + clicking a DIFFERENT chat switches to it!
    const chatsPinAndOpen = await evA(`(async () => {
        const ctx = SillyTavern.getContext();
        const ch = ctx.characters[ctx.characterId];
        const curBefore = ctx.getCurrentChatId();
        const cr = document.querySelector('[data-stdesk-part="chats"]').shadowRoot;
        const beforeOrder = [...cr.querySelectorAll('.sec:first-child .item')].map(b => b.dataset.chat);
        const pinTarget = beforeOrder[beforeOrder.length - 1];
        const pinKey = 'char_' + ch.avatar + '_' + pinTarget + '.jsonl';
        ctx.accountStorage.setItem('pinnedChats', JSON.stringify({ [pinKey]: { avatar: ch.avatar, file_name: pinTarget + '.jsonl' } }));
        await window.__stDesktopPageKit.parts.plus.refreshChats();
        await new Promise(r => setTimeout(r, 250));
        const firstBtn = cr.querySelector('.sec:first-child .item');
        const firstPinned = !!firstBtn?.querySelector('.item-pin');
        const firstName = firstBtn?.dataset.chat || '';
        const otherTarget = beforeOrder.find(n => n !== curBefore);
        const targetBtn = [...cr.querySelectorAll('.sec:first-child .item')].find(b => b.dataset.chat === otherTarget);
        targetBtn?.click();
        for (let i = 0; i < 40 && ctx.getCurrentChatId() !== otherTarget; i++) await new Promise(r => setTimeout(r, 100));
        const switchedTo = ctx.getCurrentChatId();
        ctx.accountStorage.removeItem('pinnedChats');
        return { curBefore, beforeOrder, pinTarget, firstName, firstPinned, otherTarget, switchedTo };
    })()`);
    check('17.3 pinning an older chat moves it to first with a pin marker and clicking another chat switches to it',
        chatsPinAndOpen.beforeOrder.length >= 2 && chatsPinAndOpen.pinTarget !== chatsPinAndOpen.beforeOrder[0]
        && chatsPinAndOpen.firstName === chatsPinAndOpen.pinTarget && chatsPinAndOpen.firstPinned
        && chatsPinAndOpen.otherTarget && chatsPinAndOpen.otherTarget !== chatsPinAndOpen.curBefore
        && chatsPinAndOpen.switchedTo === chatsPinAndOpen.otherTarget,
        JSON.stringify(chatsPinAndOpen));

    // ---- 17.4: Per-piece toggles under "SillyTavern+ …" (Home popover & window menu) ----
    const homePop = await a.launcher.ev(`(() => {
        const btn = document.querySelector('#btnPlusParts');
        btn.click();
        const pop = document.querySelector('#plusPop');
        const open = pop.classList.contains('show');
        const ids = ['plusPartStrip', 'plusPartQuick', 'plusPartPicker', 'plusPartIntuitive', 'plusPartWheel', 'plusPartChatSearch', 'plusPartPromptPro', 'plusPartBasic', 'plusPartCustomCss'];
        const vals = Object.fromEntries(ids.map(id => [id, document.querySelector('#' + id)?.checked]));
        btn.click();
        return { open, closed: !pop.classList.contains('show'), vals };
    })()`);
    check('17.4 Home has "SillyTavern+ …" popover with strip, quick bar, picker, Intuitive UI, Wheel, Chat search, Prompt Pro, Basic and custom-CSS switches',
        homePop.open && homePop.closed && homePop.vals.plusPartStrip === true && homePop.vals.plusPartQuick === true
        && homePop.vals.plusPartPicker === true && homePop.vals.plusPartIntuitive === true && homePop.vals.plusPartWheel === true
        && homePop.vals.plusPartChatSearch === true && homePop.vals.plusPartPromptPro === true && homePop.vals.plusPartBasic === false && homePop.vals.plusPartCustomCss === false,
        JSON.stringify(homePop));

    // Window menu has "SillyTavern+ …" submenu with the 4 checkboxes.
    await a.main.ev(`(() => {
        const { Menu } = require('electron');
        globalThis.__realBuild17 = Menu.buildFromTemplate;
        Menu.buildFromTemplate = t => { globalThis.__menu17 = t; return { popup() {} }; };
        return 'ok';
    })()`);
    await bar.ev(`bar.action('menu'); 'ok'`);
    await sleep(400);
    const winMenuSub = await a.main.ev(`(() => {
        const { Menu } = require('electron');
        if (globalThis.__realBuild17) Menu.buildFromTemplate = globalThis.__realBuild17;
        const t = globalThis.__menu17 || [];
        const sub = t.find(x => x && x.label === 'SillyTavern+ …' && Array.isArray(x.submenu));
        return sub ? sub.submenu.filter(x => x.type === 'checkbox').map(x => ({ label: x.label, checked: x.checked })) : null;
    })()`);
    check('17.4 SillyTavern window menu has "SillyTavern+ …" submenu with the 9 pieces',
        Array.isArray(winMenuSub) && winMenuSub.length === 9
        && winMenuSub.some(x => x.label === 'Panel strip' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Quick bar' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Preset library' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Intuitive UI (edge reveal)' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Radial pie wheel (hold right-click)' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Chat search & replace (Ctrl+F)' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Prompt Manager Pro, IDE & Node Studio' && x.checked === true)
        && winMenuSub.some(x => x.label === 'Basic settings only' && x.checked === false)
        && winMenuSub.some(x => x.label === 'Allow layout with custom CSS' && x.checked === false),
        JSON.stringify(winMenuSub));

    // Partial saveSettings({ plusParts: { basic: true } }) merges without clobbering other plusParts flags.
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false, quickBar: true, picker: true, basic: false } }); 'ok'`);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { basic: true } }); 'ok'`);
    const mergedParts = await a.launcher.ev(`(await D.getState()).settings.plusParts`);
    check('17.4 partial plusParts update preserves untouched switches',
        mergedParts?.strip === false && mergedParts?.quickBar === true && mergedParts?.picker === true && mergedParts?.basic === true,
        JSON.stringify(mergedParts));
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true, quickBar: true, picker: true, basic: false } }); 'ok'`);

    // Picker-only mode: strip=false, quickBar=false, picker=true, basic=false -> layout off, plus off, chats gone, picker STILL opens!
    await evA(`window.__b17NoReload = 'stay'; 'ok'`);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false, quickBar: false, picker: true, intuitive: false, wheel: false, basic: false } }); 'ok'`);
    const pickerOnly = await until(async () => {
        const st = await status();
        const p = await evA(`({
            layoutHost: !!document.querySelector('[data-stdesk-part="layout"]'),
            plusHost: !!document.querySelector('[data-stdesk-part="plus"]'),
            chatsHost: !!document.querySelector('[data-stdesk-part="chats"]'),
            presetsHost: !!document.querySelector('[data-stdesk-part="presets"]'),
            bodyLayout: document.body.classList.contains('stdesk-plus-layout'),
            noReload: window.__b17NoReload === 'stay',
        })`);
        return st?.layout === 'off' && st?.plus === 'off' && st?.presets === 'on'
            && !p.layoutHost && !p.plusHost && !p.chatsHost && p.presetsHost && !p.bodyLayout && p.noReload ? { st, p } : null;
    }, 10000, 120);
    const pickerWorksAlone = await evA(`(() => {
        const s = document.querySelector('#settings_preset_openai');
        s.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        const ov = document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot?.querySelector('.overlay');
        const open = !!ov && !ov.hidden;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return open;
    })()`);
    check('17.4 picker-only mode turns off layout and plus while preset picker keeps working with no reload',
        !!pickerOnly && pickerWorksAlone === true, JSON.stringify({ pickerOnly, pickerWorksAlone }));

    // Quick-bar-only mode: strip=false, quickBar=true, picker=false -> quick bar sits below ST top bar, open drawer clears quick bar, rail hidden, preset chip opens fallback menu.
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false, quickBar: true, picker: false, intuitive: false, wheel: false, basic: false } }); 'ok'`);
    const quickOnly = await until(async () => {
        const st = await status();
        const p = await evA(`(() => {
            const r = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
            const rail = r?.querySelector('.rail');
            const quick = r?.querySelector('.quick');
            return {
                railHidden: !!rail?.hidden,
                quickShown: !!quick && !quick.hidden && quick.classList.contains('quick-standalone'),
                quickTop: quick ? Math.round(quick.getBoundingClientRect().top) : -1,
                quickBottom: quick ? Math.round(quick.getBoundingClientRect().bottom) : -1,
                topBarVis: getComputedStyle(document.querySelector('#top-bar')).display !== 'none',
            };
        })()`);
        return st?.layout === 'on' && st?.presets === 'off' && st?.plus === 'off' && p.railHidden && p.quickShown && p.quickTop >= 20 && p.topBarVis ? { st, p } : null;
    }, 10000, 120);
    const quickDrawerClear = await evA(`(async () => {
        const panel = document.querySelector('#left-nav-panel');
        const ic = document.querySelector('#leftNavDrawerIcon');
        if (panel && !panel.classList.contains('openDrawer') && ic) ic.click();
        for (let i = 0; i < 20 && !panel?.classList.contains('openDrawer'); i++) await new Promise(r => setTimeout(r, 50));
        const quick = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('.quick');
        const qBottom = quick ? Math.round(quick.getBoundingClientRect().bottom) : -1;
        const dTop = panel ? Math.round(panel.getBoundingClientRect().top) : -1;
        if (panel?.classList.contains('openDrawer') && ic) ic.click();
        return { qBottom, dTop, clears: qBottom > 0 && dTop >= qBottom - 2 };
    })()`);
    const presetFallback = await evA(`(() => {
        const r = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        r?.querySelector('[data-guide="layout-chip-preset"]')?.click();
        const menu = r?.querySelector('.menu');
        const items = menu ? menu.querySelectorAll('.menu-item').length : 0;
        const open = !!menu && !menu.hidden && items > 0;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return { open, items };
    })()`);
    check('17.4 quick-bar-only mode keeps ST top bar, clears open drawers, hides strip, and Preset chip falls back cleanly',
        !!quickOnly && quickDrawerClear.clears && presetFallback.open, JSON.stringify({ quickOnly, quickDrawerClear, presetFallback }));

    // Strip-only mode: strip=true, quickBar=false, picker=false, basic=false -> strip + Find work, quick bar hidden.
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true, quickBar: false, picker: false, basic: false } }); 'ok'`);
    const stripOnly = await until(async () => {
        const st = await status();
        const p = await evA(`(() => {
            const r = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
            const rail = r?.querySelector('.rail');
            const quick = r?.querySelector('.quick');
            return { railShown: !!rail && !rail.hidden, quickHidden: !!quick?.hidden };
        })()`);
        return st?.layout === 'on' && st?.plus === 'on' && st?.presets === 'off' && p.railShown && p.quickHidden ? { st, p } : null;
    }, 10000, 120);
    check('17.4 strip-only mode keeps the panel strip and finder while hiding the quick bar',
        !!stripOnly, JSON.stringify(stripOnly));

    // Master SillyTavern+ off removes everything with no reload and disables Ctrl+Shift+K.
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    const allOff = await until(async () => {
        const st = await status();
        const p = await evA(`({
            hosts: document.querySelectorAll('[data-stdesk-part]').length,
            classes: [...document.body.classList].filter(c => c.startsWith('stdesk-plus')),
            noReload: window.__b17NoReload === 'stay',
        })`);
        return st?.plus === 'off' && st?.layout === 'off' && st?.presets === 'off' && p.hosts === 0 && p.classes.length === 0 && p.noReload ? { st, p } : null;
    }, 10000, 120);
    await evA(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); 'ok'`);
    const noFindWhenOff = await evA(`!document.querySelector('[data-stdesk-part="plus"]')`);
    check('17.4 turning SillyTavern+ off removes all parts, hosts and classes with no reload and stops Ctrl+Shift+K',
        !!allOff && noFindWhenOff === true, JSON.stringify({ allOff, noFindWhenOff }));
} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { P?.close?.(); } catch { /* cleanup */ }
    try { bar?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    try { restoreDir(OPENAI_DIR, openaiBefore); } catch { /* cleanup */ }
    try { restoreDir(WORLDS_DIR, worldsBefore); } catch { /* cleanup */ }
    try { if (hadSettings) fs.writeFileSync(CLONE_SETTINGS, hadSettings); } catch { /* cleanup */ }
    // Remove the extra chat file we created on the clone.
    try {
        const chatsDir = path.join(USER, 'chats');
        for (const sub of fs.readdirSync(chatsDir)) {
            const p = path.join(chatsDir, sub, 'Batch17 Second Chat.jsonl');
            if (fs.existsSync(p)) fs.unlinkSync(p);
        }
    } catch { /* cleanup */ }
    finish();
}
