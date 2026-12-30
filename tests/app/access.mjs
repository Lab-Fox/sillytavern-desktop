// Batch 27.6: every window of SillyTavern+ in a dark and a light theme, at 1600, at 1024 pixels and at 150% zoom of a small screen:
// each control has a name, text can be read (WCAG AA), nothing is off the screen, and nothing moves when Windows asks for that.
//   node tests/app/access.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { addLorebook, keepClone, LORE, openTestChat, plainClone, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE); const putBack = keepClone(CLONE); plainClone(CLONE);
const argAt = process.argv.indexOf('--shots'), SHOTS = argAt > 0 ? process.argv[argAt + 1] : '';
let a, P;
const K = 'window.__stDesktopPageKit.parts', part = p => `document.querySelector('[data-stdesk-part="${p}"]').shadowRoot`;
const until = async (e, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const esc = async (n = 1) => { for (let i = 0; i < n; i++) { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(150); } };
const size = (w, h, f = 1) => P.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: f, mobile: false });

// In the page: looks at everything of ours that is in sight. only: a part, or '' for all of them.
const LOOK = `(only => {
    const cv = window.__cv ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), g = cv.getContext('2d', { willReadFrequently: true });
    const up = e => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? (e.assignedSlot || e.getRootNode().host) : null);
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const chain = e => { const l = []; for (let x = e; x; x = up(x)) l.push(x); return l; };
    const contrast = e => { const l = chain(e), cs = l.map(x => getComputedStyle(x)); if (cs.some(c => c.backgroundImage !== 'none' && !/gradient/.test(c.backgroundImage))) return null; g.globalAlpha = 1; g.fillStyle = matchMedia('(prefers-color-scheme: dark)').matches ? '#111' : '#fff'; g.fillRect(0, 0, 1, 1);
        const op = l.map((x, i) => cs.slice(i).reduce((n, c) => n * +c.opacity, 1)); for (let i = l.length - 1; i >= 0; i--) { g.globalAlpha = op[i]; g.fillStyle = cs[i].backgroundColor; g.fillRect(0, 0, 1, 1); } const bg = [...g.getImageData(0, 0, 1, 1).data]; g.globalAlpha = op[0]; g.fillStyle = cs[0].color; g.fillRect(0, 0, 1, 1); const fg = [...g.getImageData(0, 0, 1, 1).data], x = lum(bg), y = lum(fg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const inSight = e => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return false; for (const x of chain(e)) { const c = getComputedStyle(x); if (c.visibility === 'hidden' && x === e || c.display === 'none' || +c.opacity < 0.05) return false; } return true; };
    // cut off by a box that scrolls: that is no fault
    const clipped = e => { const r = e.getBoundingClientRect(); for (const x of chain(e).slice(1)) { const c = getComputedStyle(x); if (/(auto|scroll|hidden|clip)/.test(c.overflowX + c.overflowY)) { const b = x.getBoundingClientRect(); if (r.right <= b.left + 2 || r.left >= b.right - 2 || r.bottom <= b.top + 2 || r.top >= b.bottom - 2) return true; } } return false; };
    const scrolls = e => chain(e).slice(1).some(x => { const c = getComputedStyle(x); return (/(auto|scroll)/.test(c.overflowX) && x.scrollWidth > x.clientWidth) || (/(auto|scroll)/.test(c.overflowY) && x.scrollHeight > x.clientHeight); });
    const nameOf = e => { const t = (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') && e.getRootNode().getElementById(e.getAttribute('aria-labelledby'))?.textContent) || [...(e.labels || [])].map(l => l.textContent).join(' ') || e.textContent || e.title || e.placeholder || e.querySelector?.('img')?.alt || '').trim(); return t; };
    const id = e => (e.getRootNode().host?.dataset.stdeskPart || 'page') + ' ' + e.tagName.toLowerCase() + '.' + String(e.className?.baseVal ?? e.className).split(' ').slice(0, 2).join('.') + ' "' + nameOf(e).replace(/\\s+/g, ' ').slice(0, 24) + '"';
    const out = { seen: 0, noName: new Set(), pale: new Map(), away: new Set() }, roots = [...document.querySelectorAll('[data-stdesk-part]')].filter(h => h.shadowRoot && (!only || only.split(',').includes(h.dataset.stdeskPart))).map(h => h.shadowRoot);
    for (const h of [...roots]) for (const x of h.querySelectorAll('*')) if (x.shadowRoot) roots.push(x.shadowRoot);
    if (!only || only.includes('page')) roots.push(...document.querySelectorAll('.toast.stdesk-plain, .toast.stdesk-line'));
    for (const r of roots) for (const e of r.querySelectorAll('*')) {
        if (/^(STYLE|SCRIPT|LINK|svg|path|OPTION)$/i.test(e.tagName) || e.closest('svg, .cm-editor') || !inSight(e) || clipped(e)) continue;
        const act = e.matches('button, a[href], input, select, textarea, [role=button], [role=menuitem], [role=option], [role=tab], [tabindex="0"]');
        if (act) { out.seen++; if (!nameOf(e) && !e.matches('[aria-hidden=true]')) out.noName.add(id(e)); const b = e.getBoundingClientRect(); if ((b.right > innerWidth + 1 || b.left < -1 || b.bottom > innerHeight + 1 || b.top < -1) && !scrolls(e) && !e.closest('.node')) out.away.add(id(e) + ' ' + [b.left, b.top, b.right, b.bottom].map(Math.round)); }
        if ([...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.closest(':disabled, [aria-disabled=true]') && !e.matches('i[class*=fa-]')) { const c = getComputedStyle(e), px = parseFloat(c.fontSize), big = px >= 24 || (px >= 18.6 && +c.fontWeight >= 700), k = contrast(e); if (k !== null && k < (big ? 3 : 4.5) - 0.05) out.pale.set(id(e), Math.round(k * 10) / 10); }
    }
    return { seen: out.seen, noName: [...out.noName], pale: [...out.pale].sort((x, y) => x[1] - y[1]).map(([k, v]) => v + ' ' + k), away: [...out.away] };
})`;

const SCREENS = {
    chat: { only: 'layout,chatscreen,chat-connect' },
    '+': { open: `document.querySelector('#options_button').click()`, only: 'chatscreen', esc: 1 },
    'message menu': { open: `document.querySelector('.last_mes .extraMesButtonsHint').click()`, only: 'chatscreen', esc: 1 },
    characters: { open: `${K}.layout.openDrawer('#right-nav-panel')`, only: 'people,layout' },
    'quick settings': { open: `${part('layout')}.querySelector('[data-guide="layout-chip-ai"]').click()`, only: 'quick', wait: 900, close: `${part('layout')}.querySelector('[data-guide="layout-chip-ai"]').click()` },
    presets: { open: `${K}.layout.openDrawer('#left-nav-panel')`, only: 'promptlist,quick,panel-more,layout' },
    'SillyTavern+': { open: `${K}.plus.openPage()`, only: 'plus-page' },
    keys: { open: `${K}.plus.openKeys()`, only: 'plus-keys', close: `${K}.plus.closeKeys()` },
    search: { open: `${K}.plus.openFind(); (i => { i.value = 'lantern'; i.dispatchEvent(new Event('input', { bubbles: true })); })(${part('plus')}.querySelector('input'))`, only: 'plus', close: `${K}.plus.closeFind()` },
    'words in the chat': { open: `${K}.chatfind.open({ query: 'lantern', replace: true })`, only: 'chatfind', close: `${K}.chatfind.close()` },
    'preset window': { open: `${K}.presets.openFor(document.querySelector('#settings_preset_openai'))`, only: 'presets', esc: 2 },
    'prompt editor': { open: `${K}.prompteditor.open({})`, only: 'prompteditor', wait: 900 },
    graph: { open: `${K}.prompteditor.setView('graph')`, only: 'prompteditor,nodestudio', wait: 1500 },
    'what is sent': { open: `${K}.prompteditor.setView('sent')`, only: 'prompteditor', wait: 1500, close: `${K}.prompteditor.close()` },
    // (Batches 38 to 40)
    'picture beside the chat': { open: `document.querySelector('#chat .mes .avatar img').click(); setTimeout(() => ${part('picture')}.querySelector('.keep').focus(), 500)`, only: 'picture', wait: 700, close: `window.__stDesktopPageKit.picture.close()` },
    background: { open: `document.querySelector('#bg1').style.backgroundImage = 'url("backgrounds/bedroom%20clean.jpg")'; window.__stDesktopPageKit.backdrop.refresh(); ${K}.layout.openDrawer('#Backgrounds')`, only: 'backdrop', wait: 700, close: `document.querySelector('#bg1').style.backgroundImage = 'url("backgrounds/__transparent.png")'; window.__stDesktopPageKit.backdrop.refresh()` },
    translation: { open: `(p => { const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 300 })); ${K}.plus.translate().fromMenu('lantern'); })(document.querySelector('#chat .mes .mes_text'))`, only: 'translate', close: `${K}.plus.translate().close(); getSelection().removeAllRanges()` },
    'the meter': { open: `window.__stDesktopPageKit.sent.fresh().then(() => setTimeout(() => ${part('layout')}.querySelector('.meter').click(), 200))`, only: 'layout', wait: 1100, esc: 1 },
    'pictures for settings': { open: `${K}.plus.showSetting('#rm_api_block', ['#custom_prompt_post_processing']).then(() => setTimeout(() => document.querySelector('#custom_prompt_post_processing').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })), 500))`, only: 'setting-pics', wait: 1700, esc: 1 },
    // (Batches 30 to 34)
    chats: { open: `${part('layout')}.querySelector('.quick-chat').click()`, only: 'layout', wait: 700, esc: 1 },
    'chat menu': { open: `${part('layout')}.querySelector('.quick .more').click()`, only: 'layout', esc: 1 },
    lorebooks: { open: `${K}.layout.openDrawer('#WorldInfo')`, only: 'lore,layout', wait: 900 },
    'a lorebook': { open: `(s => { s.value = [...s.options].find(o => o.textContent === '${LORE}').value; $(s).trigger('change'); })(document.querySelector('#world_editor_select'))`, only: 'lore', wait: 1000 },
    'the order of a lorebook': { open: `${part('lore')}.querySelector('.list .t').click(); setTimeout(() => ${part('lore')}.querySelector('.stand .btn').click(), 500)`, only: 'lore', wait: 1100, close: `[1, 2].forEach(() => ${part('lore')}.querySelector('.back')?.click())` },
    'a lorebook entry': { open: `${part('lore')}.querySelector('.list .t').click()`, only: 'lore', close: `${part('lore')}.querySelector('.back')?.click()` },
    'thinking format': { open: `${K}.layout.openDrawer('#left-nav-panel'); setTimeout(() => document.querySelector('[data-stdesk-part="think-format"]')?.scrollIntoView({ block: 'center' }), 500)`, only: 'think-format', wait: 900 },
    'what the model takes': { open: `${K}.layout.openDrawer('#left-nav-panel'); setTimeout(() => document.querySelector('[data-stdesk-part="fit-all"]')?.scrollIntoView({ block: 'start' }), 500)`, only: 'fit-default,fit-note,fit-all,fit-fold', wait: 900 },
    'extra parameters': { open: `${K}.layout.openDrawer('#rm_api_block'); setTimeout(() => (s => { s.value = [...s.options].find(o => /^New/.test(o.textContent)).value; s.dispatchEvent(new Event('change')); })(${part('params')}.querySelector('select')), 700)`, only: 'params,params-editor', wait: 1400, close: `${part('params-editor')}.querySelector('.x').click()` },
    'wheel editor': { open: `${K}.wheel.openCustomizer()`, only: 'wheel', close: `${K}.wheel.closeCustomizer()` },
    tutorial: { open: `${K}.tutorial.open({ restart: true })`, only: 'tutorial', wait: 500 },
    tour: { open: `${K}.tutorial.chooseTrack('new')`, only: 'tutorial', wait: 700, close: `${K}.tutorial.finishTour()` },
    error: { open: `toastr.error('Unauthorized', 'Chat Completion API')`, only: 'page', close: `toastr.remove()` },
};
try {
    a = await launch({ name: 'access', settings: { ...TEST_SETTINGS, plus: true, plusParts: { wheel: true }, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && !!${K}?.wheel?.isOn?.() && SillyTavern.getContext().characters.length > 0`, 90000);
    await size(1600, 1000); await openTestChat(P, 6); await addLorebook(P); await P.ev(`await (await import('/scripts/world-info.js')).updateWorldInfoList(); 'ok'`); await sleep(600);
    const themeWas = await P.ev(`document.querySelector('#themes').value`), bad = { noName: new Map(), pale: new Map(), away: new Map() }; let seen = 0;
    const note = (kind, where, l) => { for (const x of l) { const m = bad[kind], k = kind === 'away' ? `${where}: ${x}` : x; m.set(k, `${m.has(k) ? '' : where}${m.get(k) || ''}`); } };
    for (const [look, theme, w, h, f] of [['dark', 'Dark Lite', 1600, 1000, 1], ['blue', 'Celestial Macaron', 1600, 1000, 1], ['light', 'LIGHT', 1600, 1000, 1], ['1024', 'Dark Lite', 1024, 700, 1], ['150%', 'Dark Lite', 911, 512, 1.5]]) {
        await P.ev(`(() => { const r = document.documentElement.style; for (const [k, v] of Object.entries({ BodyColor: '#24262b', EmColor: '#4a4d55', QuoteColor: '#a34a05', BlurTintColor: '#f6f4ef', ChatTintColor: '#ffffff', UserMesBlurTintColor: '#eceae4', BotMesBlurTintColor: '#ffffff', ShadowColor: '#00000033', BorderColor: '#c9c5bb' })) { if (${theme === 'LIGHT'}) { (window.__themeWas ||= {})[k] ??= r.getPropertyValue('--SmartTheme' + k); r.setProperty('--SmartTheme' + k, v); } else if (window.__themeWas) r.setProperty('--SmartTheme' + k, window.__themeWas[k]); } if (${theme !== 'LIGHT'}) window.__themeWas = null; })(); 'ok'`);
        await P.ev(`(s => { if ([...s.options].some(o => o.value === '${theme}')) { s.value = '${theme}'; $(s).trigger('change'); } })(document.querySelector('#themes')); 'ok'`); await size(w, h, f); await sleep(700);
        for (const [name, s] of Object.entries(SCREENS)) {
            if (s.open) { await P.ev(`(() => { ${s.open}; })(); 'ok'`).catch(e => note('away', `${look}, ${name}`, [`does not open: ${String(e).slice(0, 90)}`])); await sleep(s.wait || 450); }
            const r = await P.ev(`${LOOK}('${s.only || ''}')`); seen += r.seen;
            if (!r.seen) note('away', `${look}, ${name}`, ['nothing in sight']);
            note('noName', `${look}, ${name}`, r.noName); note('pale', `${look}, ${name}`, r.pale); note('away', `${look}, ${name}`, r.away);
            await shot(`a-${look.replace('%', '')}-${name.replace(/\W+/g, '-')}`);
            if (s.close) await P.ev(`(() => { ${s.close}; })(); 'ok'`).catch(() => {}); if (s.esc) await esc(s.esc); await sleep(120);
        }
        await P.ev(`${part('layout')}.querySelector('.ptitle.left .close')?.click(); 'ok'`); await sleep(300);
    }
    await P.ev(`(s => { s.value = ${JSON.stringify(themeWas)}; $(s).trigger('change'); })(document.querySelector('#themes')); 'ok'`); await size(1600, 1000);
    const tell = (m, n = 60) => `\n${[...m].slice(0, n).map(([k, v]) => `        ${k}   [${v}]`).join('\n')}`;
    check(`every control has a name (${seen} looked at)`, seen > 600 && !bad.noName.size, tell(bad.noName));
    check('text can be read: contrast 4.5 to 1, large text 3 to 1', !bad.pale.size, tell(bad.pale, 90));
    check('nothing is off the screen, also at 1024 pixels and at 150%', !bad.away.size, tell(bad.away));

    // ---- Motion ----
    const LONG = `(() => { const out = new Set(), secs = s => Math.max(0, ...s.split(',').map(x => parseFloat(x) * (/ms/.test(x) ? 0.001 : 1) || 0)); for (const h of document.querySelectorAll('[data-stdesk-part]')) for (const e of h.shadowRoot?.querySelectorAll('*') || []) for (const p of ['', '::before', '::after']) { const c = getComputedStyle(e, p || null); const t = c.transitionProperty !== 'none' ? secs(c.transitionDuration) : 0, m = c.animationName !== 'none' ? secs(c.animationDuration) : 0; if (Math.max(t, m) > window.__most) out.add(h.dataset.stdeskPart + ' ' + e.tagName + '.' + e.className + p + ' ' + Math.max(t, m)); } return [...out].slice(0, 12); })()`;
    const all = async () => { const l = []; for (const o of [`document.querySelector('#options_button').click()`, `${K}.plus.openFind()`, `${K}.tutorial.open({ restart: true })`, `${K}.tutorial.chooseTrack('new')`]) { await P.ev(`(() => { ${o}; })(); 'ok'`); await sleep(300); l.push(...await P.ev(LONG)); } await P.ev(`${K}.tutorial.finishTour(); ${K}.plus.closeFind(); 'ok'`); return [...new Set(l)]; };
    await P.ev(`window.__most = 0.1505; 'ok'`); const long = await all(); check('nothing of ours takes longer than 150 ms', !long.length, long.join(' | '));
    await P.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await P.ev(`window.__most = 0.001; 'ok'`); const still = await all(); check('nothing moves when Windows asks for that', !still.length, still.join(' | ')); await P.send('Emulation.setEmulatedMedia', { features: [] });
    await P.ev(`document.body.classList.add('reduced-motion'); 'ok'`); const mine = await all(); check('nor with SillyTavern\'s own "Reduced Motion"', !mine.length, mine.join(' | ')); await P.ev(`document.body.classList.remove('reduced-motion'); 'ok'`);

    // ---- The keyboard alone ----
    const tab = async (n = 1) => { const l = []; for (let i = 0; i < n; i++) { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); l.push(await P.ev(`(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return (e?.getAttribute?.('aria-label') || e?.title || e?.textContent || e?.id || '').trim().slice(0, 20); })()`)); } return l; };
    await P.ev(`document.activeElement?.blur?.(); ${part('layout')}.querySelector('.row-btn').focus(); 'ok'`); const way = await tab(9); check('Tab goes through the strip and on to the header', ['You', 'Lorebooks', 'AI', 'Extensions', 'Settings'].every(x => way.includes(x)) && way.length === new Set(way).size, way.join(' > '));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); putBack(); }
finish();
