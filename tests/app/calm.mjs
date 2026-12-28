// Is SillyTavern+ calm? Counts what stands on each screen: buttons and other
// controls, and words (without the messages). The limits are a budget: a change
// that needs more has to take something away. They only ever go down.
// (plans: chat screen 16 buttons and 20 words; see tests/README.md)
//   node tests/app/calm.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
// (the budget is for what SillyTavern and SillyTavern+ show, not for the extensions that happen to be in this clone)
const SET = path.join(CLONE, 'data', 'default-user', 'settings.json'), saved = fs.readFileSync(SET), without = JSON.parse(saved), more = without.extension_settings ??= {};
more.disabledExtensions = [...new Set([...(more.disabledExtensions || []), ...fs.readdirSync(path.join(CLONE, 'public', 'scripts', 'extensions', 'third-party')).map(n => `third-party/${n}`)])]; fs.writeFileSync(SET, JSON.stringify(without, null, 4));
process.on('exit', () => fs.writeFileSync(SET, saved));
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';

// [controls, words]; messages: their own buttons are counted for one message.
const LIMITS = {
    chat: [10, 20], // (the header hides since Batch 30: with it 15)
    message: [6, 0], characters: [32, 60], presets: [50, 105], settings: [72, 118], 'quick settings': [6, 8], 'preset window': [12, 16], find: [9, 40], 'find, typed': [12, 60], bar: [6, 5], keys: [2, 260], 'SillyTavern+': [11, 34], // presets: Batch 52 (+2 for 5-control toolbar vs old 3, +2 for accessible switch+name on row 1; words 44/105); Batch 55: +1, the role of row 1 is a button
    'prompt editor': [17, 60], 'large editor': [6, 30], 'import window': [8, 40], // (a row of the list or a word of the text isn't counted)
};

const COUNT = `(only, skipMessages) => {
    const out = { controls: 0, words: 0, names: [] };
    const seen = (e, r) => { if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false; const c = getComputedStyle(e); if (c.visibility === 'hidden' || +c.opacity < 0.05) return false;
        const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); let t = document.elementFromPoint(x, y); while (t && t.shadowRoot) { const q = t.shadowRoot.elementFromPoint(x, y); if (!q || q === t) break; t = q; } return !!t && (e === t || e.contains(t) || t.contains(e)); };
    const CONTROL = 'button,a[href],input,select,textarea,summary,[role=button],[role=option],.menu_button,.interactable,.mes_button,.swipe_left,.swipe_right';
    const walk = root => { for (const e of root.querySelectorAll('*')) {
        if (e.shadowRoot && !only) walk(e.shadowRoot);
        if (skipMessages && e.closest('#chat .mes')) continue;
        if (e.matches('.seg button[aria-pressed="false"]')) continue; // (a row of buttons where one is always pressed is one choice)
        if (only && root === document && !e.closest(only)) continue;
        if (e.matches(CONTROL) && !e.parentElement?.closest(CONTROL) && seen(e, e.getBoundingClientRect())) { out.controls++; out.names.push((e.title || e.getAttribute('aria-label') || e.textContent.trim() || e.id || e.className).toString().slice(0, 24)); }
        if (['STYLE', 'SCRIPT', 'OPTION', 'TEXTAREA'].includes(e.tagName) || e.closest('.mes_text')) continue;
        for (const c of e.childNodes) if (c.nodeType === 3 && c.data.trim() && seen(e, e.getBoundingClientRect())) out.words += c.data.trim().split(/\\s+/).length;
    } };
    const [part, inside] = String(only).split(' >> '); // (a part of ours >> what to count in it)
    walk(inside ? document.querySelector(part).shadowRoot.querySelector(inside) : document); return out;
}`;

let a;
try {
    a = await launch({ name: 'calm', keepHead: false, settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    for (let i = 0; i < 300; i++) { if (await P.ev(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!window.__stDesktopPageKit?.parts?.plus`).catch(() => 0)) break; await sleep(200); }
    // (SillyTavern draws its welcome page when it is ready: a chat opened before that gets it on top)
    for (let i = 0; i < 60; i++) { if (await P.ev(`!!document.querySelector('#chat .welcomePanel')`)) break; await sleep(250); }
    await openTestChat(P, 6);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, PE = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`;
    const count = async (name, { open = '', close = '', only = '', message = false } = {}) => {
        if (open) await P.ev(`${open}; 'ok'`);
        await sleep(700);
        const n = await P.ev(`(${COUNT})(${JSON.stringify(only)}, ${!message})`), [c, w] = LIMITS[name]; if (process.argv.includes('--names')) console.log(`      ${name}: ${n.names.join(' | ').replace(/\s+/g, ' ')}`);
        if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${name.replace(/ /g, '-')}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
        check(`${name}: at most ${c} controls${message ? '' : ` and ${w} words`}`, n.controls <= c && (message || n.words <= w), `${n.controls} controls, ${n.words} words${n.controls > c ? `: ${n.names.join(' | ')}` : ''}`);
        if (close) await P.ev(`${close}; 'ok'`);
        await sleep(300);
    };
    const drawer = key => ({ open: `${L}.querySelector('[data-guide="layout-open-${key}"]').click()`, close: `${L}.querySelector('[data-guide="layout-open-${key}"]').click()` });
    await count('chat');
    const box = await P.ev(`(() => { const r = document.querySelector('#chat .last_mes').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 12]; })()`);
    await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0], y: box[1] });
    await count('message', { only: '#chat .last_mes', message: true });
    await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 5 });
    await P.ev(`${K.replace('.parts', '')}.people.setMode('list'); 'ok'`); // (our list; without a choice it is SillyTavern's own)
    await count('characters', drawer('characters'));
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); await sleep(700);
    await P.ev(`[...(document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot?.querySelectorAll('.row') || [])].slice(1).forEach(e => { e.style.visibility = 'hidden'; }); 'ok'`);
    await count('presets', { close: drawer('ai').close });
    await count('quick settings', { open: `${L}.querySelector('[data-guide="layout-chip-ai"]').click()`, close: `${L}.querySelector('[data-guide="layout-chip-ai"]').click()`, only: '[data-stdesk-part="quick"] >> .ai-panel' });
    await count('settings', drawer('settings'));
    await count('SillyTavern+', { open: `${K}.plus.openPage()`, only: '[data-stdesk-part="plus-page"] >> .page', close: drawer('settings').close });
    await count('preset window', { open: `${K}.presets.openFor(document.querySelector('#settings_preset_openai'))`, close: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))` });
    // The prompt editor (what every prompt has, a switch and its name, is counted once), and the large editor for a card's field.
    await P.ev(`await ${K}.prompteditor.open({ id: 'main' }); 'ok'`); await sleep(1500);
    await count('prompt editor', { only: '[data-stdesk-part="prompteditor"] >> .win', close: `${K}.prompteditor.close()` });
    await P.ev(`await ${K}.ide.openModalForTextarea(document.querySelector('#description_textarea'), 'Description'); 'ok'`);
    await count('large editor', { only: '[data-stdesk-part="ide-modal"] >> .modal-card', close: `${K}.ide.closeModalIde()` });
    // (a new version of a preset that is there)
    await P.ev(`await (async () => { const p = SillyTavern.getContext().getPresetManager('openai'), b = structuredClone(p.getCompletionPresetByName('Default')); b.prompts.push(...[1, 2, 3].map(i => ({ identifier: 'calm-' + i, name: 'Prompt ' + i, role: 'system', content: 'Text of prompt number ' + i, system_prompt: false, marker: false }))); await p.savePreset('Calm 1.0', b, { skipUpdate: true }); const l = p.getPresetList(); l.presets.push(b); l.preset_names['Calm 1.0'] = l.presets.length - 1; const o = document.createElement('option'); o.value = String(l.presets.length - 1); o.textContent = 'Calm 1.0'; document.querySelector('#settings_preset_openai').append(o); const n = structuredClone(b); n.prompts.at(-1).content = 'Another text of prompt number 3'; ${K}.presets.openImportDialog(new File([JSON.stringify(n)], 'Calm 1.1.json', { type: 'application/json' })); })(); 'ok'`); await sleep(1500);
    await count('import window', { only: '[data-stdesk-part="presets"] >> .dlg', close: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))` }); await P.ev(`await SillyTavern.getContext().getPresetManager('openai').deletePreset('Calm 1.0'); 'ok'`);
    await count('find', { open: `${K}.plus.openFind()`, only: '[data-stdesk-part="plus"] >> .dialog' });
    await count('find, typed', { open: `(() => { const i = document.querySelector('[data-stdesk-part="plus"]').shadowRoot.querySelector('.find-input'); i.value = 'lantern'; i.dispatchEvent(new Event('input')); })()`, only: '[data-stdesk-part="plus"] >> .dialog', close: `${K}.plus.closeFind()` });
    await count('bar', { open: `${K}.chatfind.open({ query: 'lantern' })`, only: '[data-stdesk-part="chatfind"] >> .bar', close: `${K}.chatfind.close()` });
    await P.ev(`${K}.plus.openFind(); 'ok'`); await sleep(200);

    // One window at a time, and one Escape for each.
    const open = () => P.ev(`(() => { const vis = (p, s) => { const e = document.querySelector('[data-stdesk-part="' + p + '"]')?.shadowRoot?.querySelector(s); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; }; return { find: !!${K}.plus.isFindOpen?.(), keys: !!${K}.plus.isKeysOpen(), chatfind: ${K}.chatfind.getState().open, wheel: vis('wheel', '.wheel-wrap') }; })()`);
    await P.ev(`${K}.plus.openKeys(); 'ok'`); await sleep(200);
    const one = await open();
    await P.ev(`${K}.chatfind.open({ replace: true }); 'ok'`); await sleep(200);
    const two = await open();
    await P.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 'ok'`); await sleep(200);
    const none = await open();
    check('a window that opens closes the one before; Escape closes the last', one.keys && !one.find && two.chatfind && !two.keys && !Object.values(none).some(Boolean), JSON.stringify({ one, two, none }));
    // On top of the prompt studio: Escape closes Find, then the studio. A half-typed name isn't thrown away.
    const esc = async () => { await P.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 'ok'`); await sleep(250); };
    const st = () => P.ev(`({ find: !!${K}.plus.isFindOpen(), studio: document.body.classList.contains('stdesk-nodestudio-open') })`);
    await P.ev(`${K}.nodestudio.open(); 'ok'`); await sleep(1200);
    await P.ev(`${K}.plus.openFind(); 'ok'`); await sleep(250);
    const s0 = await st(); await esc(); const s1 = await st(); await esc(); const s2 = await st();
    check('Escape closes what is on top: Find first, then the studio under it', s0.find && s0.studio && !s1.find && s1.studio && !s2.studio, JSON.stringify({ s0, s1, s2 }));
    await P.ev(`${K}.presets.openFor(document.querySelector('#settings_preset_openai')); 'ok'`); await sleep(700);
    const form = await P.ev(`await (async () => { const r = document.querySelector('[data-stdesk-part="presets"]').shadowRoot, wait = ms => new Promise(x => setTimeout(x, ms));
        r.querySelector('.list').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 500, clientY: 500 })); await wait(200);
        const b = [...r.querySelectorAll('.menu-item')].find(x => /new folder/i.test(x.textContent)); if (!b) return { noButton: true };
        b.click(); await wait(300); const i = r.querySelector('.modal input'); if (!i) return { noInput: true }; i.value = 'half a na'; ${K}.plus.openFind(); ${K}.plus.openKeys(); await wait(200);
        return { kept: r.querySelector('.modal input')?.value, find: !!${K}.plus.isFindOpen(), keys: !!${K}.plus.isKeysOpen() }; })()`);
    check('a name being typed stays when another window is asked for', form.kept === 'half a na' && !form.find && !form.keys, JSON.stringify(form));
    await esc(); await esc(); await esc();
    const ring = await P.ev(`await (async () => { ${K}.plus.openFind(); await new Promise(x => setTimeout(x, 250)); const i = document.querySelector('[data-stdesk-part="plus"]').shadowRoot.querySelector('input'); i.focus(); const o = getComputedStyle(i).outlineStyle; ${K}.plus.closeFind(); return o; })()`);
    check('a text box has no second ring around it', ring === 'none', ring);
    await count('keys', { open: `${K}.plus.openKeys()`, close: `${K}.plus.closeKeys()` });

    // The same look everywhere, and a page one can read.
    const look = await P.ev(`(() => { const out = []; for (const h of document.querySelectorAll('[data-stdesk-part]')) if (h.shadowRoot) { const f = getComputedStyle(h).fontFamily; if (!/noto sans/i.test(f)) out.push(h.dataset.stdeskPart + ' ' + f); }
        const m = document.querySelector('#chat .last_mes').getBoundingClientRect(), c = document.querySelector('#chat').getBoundingClientRect(), f = document.querySelector('#form_sheld').getBoundingClientRect(), want = Math.max(640, parseFloat(getComputedStyle(document.querySelector('#chat .mes_text')).fontSize) * 42);
        return { fonts: out, mes: Math.round(m.width), want: Math.round(want), middle: Math.abs((m.left + m.right) / 2 - (c.left + c.right) / 2) < 12, form: Math.abs(f.width - want) < 4, chat: Math.round(c.width) }; })()`);
    check('every part has SillyTavern\'s font', look.fonts.length === 0, look.fonts.join(' | '));
    check('the chat is a page of about 75 letters a line, in the middle, the text box too', Math.abs(look.mes - look.want) < 30 && look.middle && look.form && look.chat > look.mes, JSON.stringify(look));

    // SillyTavern 1.20 makes its side panels full screen from a chat width of 75% on. Ours stand beside the chat.
    const wide = await P.ev(`await (async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), out = {}, was = document.documentElement.style.getPropertyValue('--sheldWidth'), b = ${L}.querySelector('[data-guide="layout-open-characters"]'), box = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right].map(Math.round); };
        for (const w of [50, 90]) { document.documentElement.style.setProperty('--sheldWidth', w + 'vw'); b.click(); await wait(900); out['panel' + w] = box('#right-nav-panel'); out['chat' + w] = box('#sheld'); b.click(); await wait(600); }
        document.documentElement.style.setProperty('--sheldWidth', was); return out; })()`);
    check('a panel stands beside the chat, also when the chat is set very wide', JSON.stringify(wide.panel90) === JSON.stringify(wide.panel50) && wide.panel90[2] <= wide.chat90[0] + 2 && wide.panel90[2] - wide.panel90[0] > 200, JSON.stringify(wide));

    // A pinned panel that is closed leaves no hole on the right.
    const hole = await P.ev(`await (async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), right = () => Math.round(innerWidth - document.querySelector('#sheld').getBoundingClientRect().right), out = {};
        ${L}.querySelector('[data-guide="layout-open-persona"]').click(); await wait(700); ${L}.querySelector('.ptitle.left .pin').click(); await wait(900); out.pinned = right();
        document.querySelector('#persona-management-button .drawer-toggle').click(); await wait(900); out.closed = right(); return out; })()`);
    check('a pinned panel makes room, and gives it back when it is closed', hole.pinned > 200 && hole.closed === 0, JSON.stringify(hole));
    P.close();
} finally { if (a) await a.quit(); }
finish();
