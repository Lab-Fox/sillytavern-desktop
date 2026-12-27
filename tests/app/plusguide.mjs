// Ask mode (Batch 16.3-16.6): the top bar's Ask button, Shift+F1 and the
// window menu; capture-phase explanations that press nothing (page, top bar,
// SillyTavern+, the side panel button, SillyTavern's popups, extension
// frames); controls not in the map (own tooltip and label, heading, extension,
// docs search); docs and co-pilot links; keyboard, screen reader, 150% zoom,
// small window and tabs. Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const NAME = 'plusguide';
const DATA = path.join(RUNS, NAME);
const ID = 'copilot';
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8'));
const entry = id => [...MAP.page, ...MAP.bar].find(e => e.id === id);
const until = async (fn, ms = 20000, step = 100) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        try { r = await fn(); } catch { r = null; }
        if (r) return r;
        await sleep(step);
    }
    return r;
};
const eqRect = (a, b, tol = 2) => !!(a && b) && Math.abs(a.left - b.left) <= tol && Math.abs(a.top - b.top) <= tol && Math.abs(a.width - b.width) <= tol && Math.abs(a.height - b.height) <= tol;
const inside = (b, vw, vh, margin = 8) => !!b && b.left >= margin - 1 && b.top >= margin - 1 && b.right <= vw - margin + 1 && b.bottom <= vh - margin + 1;
skipWelcome(CLONE);
// SillyTavern's world info list can still be loading just after the page is
// up: selecting a character then throws inside SillyTavern. Try again.
const openChat = async (page, count) => {
    for (let i = 0; ; i++) {
        try { return await openTestChat(page, count); } catch (e) { if (i >= 7) throw e; await sleep(1200); }
    }
};

// Test data: the co-pilot add-on, SillyTavern+ on, performance Off.
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'extensions', ID), { recursive: true });
fs.cpSync(path.join(ROOT, 'addons', ID), path.join(DATA, 'extensions', ID), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
    ...TEST_SETTINGS, sillytavernPath: CLONE, plus: true, performance: { mode: 'off', custom: {} }, desktopExtensions: { [ID]: true },
}));

const ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'];
const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";

const PAGE_GUIDE = `(() => {
    const host = document.querySelector('#stdesk-guide-host');
    const root = host && host.shadowRoot;
    const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    const b = root && root.querySelector('.bubble');
    const f = root && root.querySelector('.frame');
    const live = document.querySelector('#stdesk-guide-live');
    const shown = b && !b.hidden ? b : null;
    return {
        on: document.documentElement.classList.contains('stdesk-guide-ask'),
        host: !!host, shadow: !!root,
        cursorBody: getComputedStyle(document.body).cursor,
        cursorBtn: getComputedStyle(document.querySelector('#options_button') || document.body).cursor,
        note: root && root.querySelector('.note') ? root.querySelector('.note').textContent : null,
        frame: f && !f.hidden ? r(f) : null,
        bubble: shown ? {
            title: shown.querySelector('.title')?.textContent ?? '',
            text: shown.querySelector('.text')?.textContent ?? '',
            role: shown.getAttribute('role'),
            ariaLabel: shown.getAttribute('aria-label'),
            links: [...shown.querySelectorAll('.link')].map(a => ({ text: a.textContent, tag: a.tagName, href: a.getAttribute('href') || '' })),
            rect: r(shown),
            focused: root.activeElement === shown,
            activeLink: root.activeElement && root.activeElement.classList && root.activeElement.classList.contains('link') ? root.activeElement.textContent : null,
        } : null,
        live: live ? { text: live.textContent, role: live.getAttribute('role'), ariaLive: live.getAttribute('aria-live'), ariaAtomic: live.getAttribute('aria-atomic') } : null,
        shields: root ? [...root.querySelectorAll('.shield')].filter(s => !s.hidden).map(r) : [],
        probe: Array.isArray(window.__probe16) ? window.__probe16.slice() : null,
        hits: window.__probeHits ? { ...window.__probeHits } : null,
    };
})()`;

const BAR_GUIDE = `(() => {
    const f = document.querySelector('#stdesk-bar-guide-frame');
    const live = document.querySelector('#stdesk-bar-guide-live');
    const btn = document.querySelector('#btnAsk');
    const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    return {
        askClass: document.documentElement.classList.contains('stdesk-guide-ask'),
        cursor: getComputedStyle(document.body).cursor,
        btn: btn ? {
            on: btn.classList.contains('on'), pressed: btn.getAttribute('aria-pressed'), title: btn.title,
            aria: btn.getAttribute('aria-label'), text: btn.textContent.trim(), svg: !!btn.querySelector('svg circle') && !!btn.querySelector('svg path'),
            guide: btn.getAttribute('data-guide'), cursor: getComputedStyle(btn).cursor,
        } : null,
        frame: f && !f.hidden ? r(f) : null,
        live: live ? { text: live.textContent, role: live.getAttribute('role'), ariaLive: live.getAttribute('aria-live'), ariaAtomic: live.getAttribute('aria-atomic') } : null,
    };
})()`;

let a, P, bar, Q;
let passCount = 0;
const ok = (name, cond, info = '') => { if (cond) passCount++; check(name, cond, info); };

try {
    a = await launch({ name: NAME, keep: true, args: ARGS });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    bar = await a.page('stbar.html');

    // getContext + default extension settings exist before SillyTavern builds
    // its start-up splash, so also wait for the characters it loads last.
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && SillyTavern.getContext().characters.length > 0 && !document.querySelector('.splash-screen') && document.readyState === 'complete'`), 90000, 250);
    await sleep(600);
    await openChat(P, 25);
    const pageReady = await until(() => P.ev(`!!window.__stDesktopPageKit?.parts?.guide && !!window.__stDesktopPageKit?.parts?.layout && Array.isArray(window.__stDesktopGuideMap?.page) && window.__stDesktopGuideMap.page.length > 500 && !!window.__stDesktopGuideMap?.bar && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && document.querySelectorAll('#chat > .mes').length >= 25`), 30000, 150);
    const status = await a.main.ev(`(() => { const kit = require(${KIT}); const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123')); return wc ? kit.status(wc) : null; })()`);
    ok('guide and layout parts are on for SillyTavern+', !!pageReady && status?.guide === 'on' && status?.layout === 'on', JSON.stringify(status));
    await until(() => bar.ev(`!!window.bar && !!document.querySelector('#btnAsk') && document.querySelector('#btnPanel')?.hidden === false`), 15000);

    const pageGuide = () => P.ev(PAGE_GUIDE);
    const barGuide = () => bar.ev(BAR_GUIDE);
    const mouse = (sock, type, x, y, extra = {}) => sock.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
    const move = (sock, x, y) => mouse(sock, 'mouseMoved', x, y, { button: 'none', buttons: 0 });
    const click = async (sock, x, y, button = 'left') => {
        const buttons = button === 'left' ? 1 : button === 'right' ? 2 : 4;
        await mouse(sock, 'mousePressed', x, y, { button, buttons, clickCount: 1 });
        await mouse(sock, 'mouseReleased', x, y, { button, buttons: 0, clickCount: 1 });
    };
    const keyEvent = (sock, type, key, code, vk, modifiers = 0) => sock.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
    const press = async (sock, key, code, vk, modifiers = 0) => {
        await keyEvent(sock, 'rawKeyDown', key, code, vk, modifiers);
        await keyEvent(sock, 'keyUp', key, code, vk, modifiers);
    };
    const tabKey = (sock, shift = false) => press(sock, 'Tab', 'Tab', 9, shift ? 8 : 0);
    const enterKey = sock => press(sock, 'Enter', 'Enter', 13, 0);
    const escKey = sock => press(sock, 'Escape', 'Escape', 27, 0);
    const f1Shift = sock => press(sock, 'F1', 'F1', 112, 8);
    const rectIn = (sock, expr) => sock.ev(`(() => { const el = ${expr}; if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; })()`);
    const railRect = (id = 'layout-open-characters') => P.ev(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot; const el = root && root.querySelector('[data-guide="${id}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; })()`);
    const linkRect = label => P.ev(`(() => { const root = document.querySelector('#stdesk-guide-host')?.shadowRoot; const a = root && [...root.querySelectorAll('.bubble .link')].find(x => x.textContent === ${JSON.stringify(label)}); if (!a) return null; const b = a.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; })()`);
    const tabs = () => bar.ev(`[...document.querySelectorAll('.tab')].map(t => +t.dataset.id)`);
    const asked = async (want = true, ms = 6000) => until(async () => {
        const [g, b] = [await pageGuide(), await barGuide()];
        return g.on === want && b.askClass === want && b.btn?.on === want && g.host === want && !!g.shadow === want && (g.live != null) === want && (b.live != null) === want;
    }, ms, 60);
    const opened = () => a.main.ev(`globalThis.__opened16 || []`);

    // ---- 16.3: the Ask button in the top bar ----
    const b0 = await barGuide();
    const g0 = await pageGuide();
    ok('top bar has the magnifier-with-question-mark Ask button, off at start', !!b0.btn && b0.btn.svg && b0.btn.text === '?' && b0.btn.title === 'Ask mode (Shift+F1)' && b0.btn.aria === 'Ask mode' && b0.btn.guide === 'bar-ask' && b0.btn.on === false && b0.btn.pressed === 'false' && b0.cursor !== 'help', JSON.stringify(b0));
    ok('Ask off: page has no overlay, cursor unchanged, no live region', g0.on === false && g0.host === false && g0.shadow === false && g0.cursorBody !== 'help' && g0.live === null && g0.frame === null && g0.bubble === null, JSON.stringify(g0));

    // A working control first: the probes do see clicks, submits and drags with Ask off.
    await P.ev(`(() => {
        const d = document.createElement('div');
        d.id = 'guide-test-block';
        d.style.cssText = 'position:fixed;left:220px;top:90px;z-index:60;width:270px;padding:10px;background:#20242c;color:#eee;font:13px system-ui;border:1px solid #666;border-radius:6px;';
        d.innerHTML = '<h3 style="margin:0 0 6px">Guide test heading</h3>'
            + '<div data-extension="Guide Test Extension"><button id="guide-unmapped-btn" title="Guide test tooltip" aria-label="Guide test label" style="padding:4px 8px">Guide test label</button></div>'
            + '<form id="guide-test-form" action="#guided"><button id="guide-form-btn" type="submit" title="Form test button" style="padding:4px 8px;margin-top:6px">Form test button</button></form>'
            + '<input id="guide-test-input" style="display:block;margin-top:6px;width:140px" value="">'
            + '<div id="guide-test-drag" draggable="true" title="Drag test handle" style="margin-top:6px;padding:4px 8px;background:#444;border-radius:3px;cursor:grab">Drag test handle</div>';
        document.body.appendChild(d);
        window.__probe16 = [];
        window.__probeHits = { click: 0, form: 0, drag: 0 };
        const list = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'drag', 'submit', 'selectstart', 'keydown', 'keyup', 'keypress'];
        for (const t of list) document.addEventListener(t, e => { if (window.__probeOn !== false) window.__probe16.push(t + ':' + (e.target?.id || e.target?.tagName || '?')); });
        document.getElementById('guide-unmapped-btn').addEventListener('click', () => { if (window.__probeOn !== false) window.__probeHits.click++; });
        document.getElementById('guide-test-form').addEventListener('submit', e => { e.preventDefault(); if (window.__probeOn !== false) window.__probeHits.form++; });
        document.getElementById('guide-test-drag').addEventListener('dragstart', () => { if (window.__probeOn !== false) window.__probeHits.drag++; });
        return 'ok';
    })()`);
    const unmapped = await rectIn(P, `document.querySelector('#guide-unmapped-btn')`);
    // Nothing (splash popup, notice) may be covering it: only the probe button is hit.
    await until(() => P.ev(`(() => { const b = document.querySelector('#guide-unmapped-btn'); if (!b) return false; const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b; })()`), 30000, 150);
    await move(P, unmapped.x, unmapped.y);
    await click(P, unmapped.x, unmapped.y);
    await sleep(150);
    const formBtn = await rectIn(P, `document.querySelector('#guide-form-btn')`);
    await move(P, formBtn.x, formBtn.y);
    await click(P, formBtn.x, formBtn.y);
    await P.ev(`document.getElementById('guide-test-drag').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true })); 'ok'`);
    await sleep(120);
    const ctl = await pageGuide();
    ok('control: with Ask off the probe button, submit and drag work and are seen', ctl.hits?.click === 1 && ctl.hits?.form === 1 && ctl.hits?.drag === 1 && (ctl.probe || []).some(x => x.startsWith('click:')) && (ctl.probe || []).some(x => x.startsWith('submit:')), JSON.stringify({ hits: ctl.hits, probe: ctl.probe?.slice(0, 12) }));
    await P.ev(`window.__probe16.length = 0; window.__probeHits = { click: 0, form: 0, drag: 0 }; 'ok'`);

    // The window menu item: label, checkbox, Shift+F1 hint, click.
    await a.main.ev(`(() => { const { Menu } = require('electron'); globalThis.__realBuild16 = Menu.buildFromTemplate; globalThis.__lastMenu16 = null; Menu.buildFromTemplate = t => { globalThis.__lastMenu16 = t; return { popup() {} }; }; return 'ok'; })()`);
    await bar.ev(`bar.action('menu'); 'ok'`);
    await sleep(200);
    const item = await a.main.ev(`(() => { const it = (globalThis.__lastMenu16 || []).find(i => /^Ask mode/.test(i.label || '')); return it ? { label: it.label, type: it.type, accelerator: it.accelerator, registerAccelerator: it.registerAccelerator, checked: it.checked } : null; })()`);
    ok('window menu has the Ask mode checkbox with Shift+F1, unchecked', !!item && item.label === 'Ask mode (click a control to explain it)' && item.type === 'checkbox' && item.accelerator === 'Shift+F1' && item.registerAccelerator === false && item.checked === false, JSON.stringify(item));
    await a.main.ev(`(() => { const it = globalThis.__lastMenu16.find(i => /^Ask mode/.test(i.label || '')); it.click(); return 'ok'; })()`);
    const onByMenu = await asked(true);
    let g = await pageGuide();
    ok('window menu item turns Ask mode on in bar and page', !!onByMenu, JSON.stringify({ on: g.on, host: g.host }));
    ok('Ask on: cursor becomes help, hint notes what to do', g.cursorBody === 'help' && g.cursorBtn === 'help' && g.note === 'Click what you want to know about. Esc ends it.', JSON.stringify({ body: g.cursorBody, btn: g.cursorBtn, note: g.note }));
    ok('Ask on: live region is polite status', !!g.live && g.live.role === 'status' && g.live.ariaLive === 'polite' && g.live.ariaAtomic === 'true', JSON.stringify(g.live));
    await bar.ev(`bar.action('menu'); 'ok'`);
    await sleep(200);
    const itemOn = await a.main.ev(`(() => { const it = globalThis.__lastMenu16.find(i => /^Ask mode/.test(i.label || '')); return { checked: it.checked }; })()`);
    ok('window menu shows Ask mode checked while on', itemOn.checked === true, JSON.stringify(itemOn));
    await a.main.ev(`(() => { const it = globalThis.__lastMenu16.find(i => /^Ask mode/.test(i.label || '')); it.click(); return 'ok'; })()`);
    await asked(false);
    await sleep(150);
    g = await pageGuide();
    ok('window menu item turns Ask mode off again', g.on === false && !g.host && g.frame === null && g.bubble === null, JSON.stringify({ on: g.on, host: g.host }));
    await a.main.ev(`(() => { require('electron').Menu.buildFromTemplate = globalThis.__realBuild16; return 'ok'; })()`);

    // Shift+F1 toggles, Escape ends.
    await f1Shift(P);
    const onByKey = await asked(true);
    ok('Shift+F1 turns Ask mode on', !!onByKey);
    await f1Shift(P);
    await asked(false);
    await sleep(150);
    ok('Shift+F1 turns Ask mode off again', !(await pageGuide()).on && !(await barGuide()).askClass);
    await f1Shift(P);
    await asked(true);

    // ---- 16.3: hovering and clicking explain and do nothing else ----
    const rail = await railRect();
    await move(P, rail.x, rail.y);
    await sleep(160);
    g = await pageGuide();
    ok('hovering a SillyTavern+ control frames it and announces its name', !!g.frame && eqRect(g.frame, rail) && g.live?.text === 'Characters', JSON.stringify({ frame: g.frame, live: g.live, rail }));

    await click(P, rail.x, rail.y);
    await sleep(200);
    g = await pageGuide();
    const oc = entry('layout-open-characters');
    ok('clicking a mapped control explains it in a bubble, naming it and what it does', g.bubble?.title === oc.name && g.bubble?.text === oc.text && g.bubble?.role === 'dialog' && g.bubble?.ariaLabel === 'Control explanation', JSON.stringify(g.bubble));
    ok('the explained control is not pressed: Characters drawer stays closed and no probe event got through', !(await P.ev(`document.querySelector('#right-nav-panel')?.classList.contains('openDrawer')`)) && (g.probe || []).length === 0 && g.hits?.click === 0, JSON.stringify({ probe: g.probe, hits: g.hits }));
    const ocSearch = g.bubble?.links?.find(l => l.text === 'Search the documentation');
    ok('map entry without a doc page gets a docs search link (and the co-pilot link here)', !!ocSearch && ocSearch.tag === 'A' && ocSearch.href === 'https://docs.sillytavern.app/?q=Characters' && g.bubble.links.length === 2 && g.bubble.links[1].text === 'Ask the co-pilot', JSON.stringify(g.bubble?.links));

    // Hover and click in the top bar: frame in the bar, explanation bubble in the page.
    const reloadBtn = await rectIn(bar, `document.querySelector('#btnReload')`);
    await move(bar, reloadBtn.x, reloadBtn.y);
    await sleep(160);
    const bg = await barGuide();
    ok('hovering a top bar button frames it in the bar and announces its name', !!bg.frame && eqRect(bg.frame, reloadBtn) && bg.live?.text === 'Reload' && bg.live?.role === 'status' && bg.live?.ariaLive === 'polite', JSON.stringify(bg));
    ok('top bar cursor becomes help while Ask is on', bg.cursor === 'help' && bg.btn?.cursor === 'help', JSON.stringify({ body: bg.cursor, btn: bg.btn?.cursor }));

    await a.main.ev(`(() => { const { shell } = require('electron'); globalThis.__opened16 = []; shell.openExternal = url => { globalThis.__opened16.push(String(url)); return Promise.resolve(); }; return 'ok'; })()`);
    await P.ev(`window.__mark16 = 'alive'; 'ok'`);
    const tabsBefore = await tabs();
    await click(bar, reloadBtn.x, reloadBtn.y);
    await sleep(300);
    g = await pageGuide();
    const reload = entry('bar-reload');
    ok('clicking Reload in the bar explains it in the page and does not reload', g.bubble?.title === reload.name && g.bubble?.text === reload.text && (await P.ev(`window.__mark16`)) === 'alive' && JSON.stringify(await tabs()) === JSON.stringify(tabsBefore), JSON.stringify({ title: g.bubble?.title, mark: await P.ev(`window.__mark16`), tabs: await tabs() }));
    const more = g.bubble?.links?.find(l => l.text === 'More in the documentation');
    ok('entry with a docs page gets "More in the documentation" with its URL', !!more && more.href === reload.doc && g.bubble.links.some(l => l.text === 'Ask the co-pilot'), JSON.stringify(g.bubble?.links));
    // 16.5: clicking the docs link opens the documentation in the browser, not in an app tab.
    const moreRect = await linkRect('More in the documentation');
    await move(P, moreRect.x, moreRect.y);
    await click(P, moreRect.x, moreRect.y);
    await until(async () => (await opened()).length >= 1, 4000, 80);
    await sleep(300);
    ok('"More in the documentation" opens the docs page outside the app', JSON.stringify(await opened()) === JSON.stringify([reload.doc]) && (await tabs()).length === tabsBefore.length && (await a.list()).filter(t => /localhost:8123/.test(t.url)).length === 1, JSON.stringify({ opened: await opened(), tabs: await tabs() }));
    ok('clicks inside the explanation bubble do not reach the page', (await pageGuide()).probe?.length === 0);

    // The side panel button in the bar is explained, not pressed.
    const panelBtn = await rectIn(bar, `document.querySelector('#btnPanel')`);
    await move(bar, panelBtn.x, panelBtn.y);
    await sleep(140);
    ok('hovering the side panel button announces "Add-ons"', (await barGuide()).live?.text === 'Add-ons', JSON.stringify((await barGuide()).live));
    await click(bar, panelBtn.x, panelBtn.y);
    await sleep(600);
    g = await pageGuide();
    const bp = entry('bar-panel');
    ok('clicking the side panel button explains it and does not open the panel', g.bubble?.title === bp.name && g.bubble?.text === bp.text && !(await bar.ev(`document.querySelector('#btnPanel').classList.contains('on')`)) && !(await a.list()).some(t => /panel\.html/.test(t.url)), JSON.stringify({ bubble: g.bubble?.title, open: await bar.ev(`document.querySelector('#btnPanel').classList.contains('on')`) }));

    // Right click, double click and middle click explain too; left click on Ask itself turns Ask off.
    await click(bar, reloadBtn.x, reloadBtn.y, 'right');
    await sleep(300);
    g = await pageGuide();
    ok('right-clicking a control explains it instead of opening a menu', g.bubble?.title === 'Reload' && (await barGuide()).btn?.on === true, JSON.stringify({ title: g.bubble?.title, cursor: g.cursorBody }));
    const askBtn = await rectIn(bar, `document.querySelector('#btnAsk')`);
    await click(bar, askBtn.x, askBtn.y, 'right');
    await sleep(300);
    g = await pageGuide();
    ok('right-clicking the Ask button explains it and leaves Ask on', g.bubble?.title === 'Ask mode' && (await barGuide()).btn?.on === true, JSON.stringify({ title: g.bubble?.title, on: (await barGuide()).btn?.on }));
    await mouse(bar, 'mousePressed', reloadBtn.x, reloadBtn.y, { button: 'left', buttons: 1, clickCount: 2 });
    await mouse(bar, 'mouseReleased', reloadBtn.x, reloadBtn.y, { button: 'left', buttons: 0, clickCount: 2 });
    await sleep(250);
    g = await pageGuide();
    ok('double-clicking is caught too (no reload, explanation stays)', g.bubble?.title === 'Reload' && (await P.ev(`window.__mark16`)) === 'alive', JSON.stringify(g.bubble?.title));
    await click(bar, reloadBtn.x, reloadBtn.y, 'left');
    await sleep(200);
    await mouse(bar, 'mousePressed', reloadBtn.x, reloadBtn.y, { button: 'middle', buttons: 4, clickCount: 1 });
    await mouse(bar, 'mouseReleased', reloadBtn.x, reloadBtn.y, { button: 'middle', buttons: 0, clickCount: 1 });
    await sleep(250);
    ok('middle click is caught too and Ask stays on', (await barGuide()).btn?.on === true && (await pageGuide()).bubble?.title === 'Reload');

    // Left click on the Ask button goes through: it turns Ask off, and on again.
    await click(bar, askBtn.x, askBtn.y);
    const offByBtn = await asked(false);
    await sleep(150);
    g = await pageGuide();
    ok('left-clicking the Ask button ends Ask mode and removes the overlay', !!offByBtn && !g.host && !g.on && g.bubble === null && (await barGuide()).frame === null, JSON.stringify({ on: g.on, host: g.host }));
    await click(bar, askBtn.x, askBtn.y);
    await asked(true);
    ok('left-clicking the Ask button again starts Ask mode', await bar.ev(`document.querySelector('#btnAsk').classList.contains('on')`));

    // Shift+F1 / Escape with the overlay gone or present, then off by Escape.
    await escKey(P);
    const offByEsc = await asked(false);
    await sleep(150);
    ok('Escape ends Ask mode (bar and page overlay gone)', !!offByEsc);
    // 16.4: control not in the map. (Probe counters started at zero after the control run.)
    await f1Shift(P);
    await asked(true);

    const unmapped2 = await rectIn(P, `document.querySelector('#guide-unmapped-btn')`);
    await move(P, unmapped2.x, unmapped2.y);
    await sleep(160);
    g = await pageGuide();
    ok('unmapped control: hovering frames it and announces its own tooltip', !!g.frame && eqRect(g.frame, unmapped2) && g.live?.text === 'Guide test tooltip', JSON.stringify({ frame: g.frame, live: g.live }));
    await click(P, unmapped2.x, unmapped2.y);
    await sleep(250);
    g = await pageGuide();
    ok('unmapped control: bubble says it is not in the map and lists tooltip, label, heading and extension',
        g.bubble?.title === 'Not in the map yet' && g.bubble?.text === 'This control is not in the map yet.\nTooltip: Guide test tooltip\nLabel: Guide test label\nUnder: Guide test heading\nExtension: Guide Test Extension', JSON.stringify(g.bubble));
    ok('unmapped control: only the docs search link (plus co-pilot here), no made-up explanation, and the button was not pressed',
        g.bubble?.links?.[0]?.text === 'Search the documentation' && g.bubble.links[0].href === 'https://docs.sillytavern.app/?q=Guide%20test%20label' && !g.bubble.links.some(l => l.text === 'More in the documentation') && g.hits?.click === 0 && (g.probe || []).length === 0,
        JSON.stringify({ links: g.bubble?.links, hits: g.hits, probe: g.probe }));
    const searchLink = await linkRect('Search the documentation');
    await move(P, searchLink.x, searchLink.y);
    await click(P, searchLink.x, searchLink.y);
    await until(async () => (await opened()).includes('https://docs.sillytavern.app/?q=Guide%20test%20label'), 4000, 80);
    ok('"Search the documentation" opens a docs search for the control in the browser', (await opened()).includes('https://docs.sillytavern.app/?q=Guide%20test%20label') && (await tabs()).length === tabsBefore.length, JSON.stringify(await opened()));

    // Leave and enter Ask mode again to clear the open bubble (it can sit
    // over the controls below the test button), then the form, input and drag.
    await escKey(P);
    await asked(false);
    await f1Shift(P);
    await asked(true);
    await move(P, formBtn.x, formBtn.y);
    await click(P, formBtn.x, formBtn.y);
    await sleep(200);
    g = await pageGuide();
    ok('form button: click explains the form button instead of submitting it', g.bubble?.title === 'Not in the map yet' && /Tooltip: Form test button/.test(g.bubble?.text || '') && g.hits?.form === 0 && !(await P.ev(`location.hash`)).includes('guided') && (g.probe || []).length === 0, JSON.stringify({ bubble: g.bubble, hits: g.hits, hash: await P.ev(`location.hash`) }));
    await P.ev(`document.getElementById('guide-test-input').focus(); 'ok'`);
    await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', text: 'a', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 });
    await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 });
    await sleep(120);
    ok('typing keys is caught: the focused input stays empty', (await P.ev(`document.getElementById('guide-test-input').value`)) === '', JSON.stringify(await P.ev(`document.getElementById('guide-test-input').value`)));
    await P.ev(`document.getElementById('guide-test-drag').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true })); 'ok'`);
    await sleep(120);
    g = await pageGuide();
    ok('drag events are caught and never reach the page', g.hits?.drag === 0 && (g.probe || []).length === 0, JSON.stringify({ hits: g.hits, probe: g.probe }));
    // App shortcuts are held while Ask is on.
    const tabsNow = await tabs();
    await press(P, 'F5', 'F5', 116, 0);
    await press(P, 't', 'KeyT', 84, 2);
    await sleep(500);
    ok('F5 and Ctrl+T do nothing while Ask is on', (await P.ev(`window.__mark16`)) === 'alive' && JSON.stringify(await tabs()) === JSON.stringify(tabsNow), JSON.stringify({ mark: await P.ev(`window.__mark16`), tabs: await tabs() }));

    // ---- 16.5: Ask the co-pilot (panel closed first, then open) ----
    await click(bar, reloadBtn.x, reloadBtn.y);
    await sleep(350);
    g = await pageGuide();
    const reloadQ = `What does "${reload.name}" do in SillyTavern? ${reload.text}`;
    ok('bar Reload explains in the page again, with "Ask the co-pilot"', g.bubble?.title === 'Reload' && g.bubble?.links?.some(l => l.text === 'Ask the co-pilot'), JSON.stringify(g.bubble?.links));
    const copLi = await linkRect('Ask the co-pilot');
    await move(P, copLi.x, copLi.y);
    await click(P, copLi.x, copLi.y);
    Q = await a.page(`${ID}/panel.html`, 200);
    const qReady = await until(() => Q.ev(`document.readyState === 'complete' && !!document.querySelector('#input')`), 15000, 100);
    const qFilled = await until(() => Q.ev(`document.querySelector('#input')?.value === ${JSON.stringify(reloadQ)}`), 8000, 100);
    const qState = qReady ? await Q.ev(`(() => { const i = document.querySelector('#input'); return { value: i.value, focused: document.activeElement === i, msgs: document.querySelectorAll('#log .msg').length, mode: document.querySelector('#btnSend')?.dataset.mode }; })()`) : null;
    await sleep(900);
    const qLater = qReady ? await Q.ev(`({ value: document.querySelector('#input').value, msgs: document.querySelectorAll('#log .msg').length, mode: document.querySelector('#btnSend')?.dataset.mode })`) : null;
    ok('"Ask the co-pilot" opens the panel (it was closed) and fills the question, focused but not sent',
        !!qFilled && qState?.value === reloadQ && qState?.focused === true && qState?.msgs === 0 && qState?.mode === 'send' && qLater?.msgs === 0 && qLater?.value === reloadQ,
        JSON.stringify({ filled: !!qFilled, qState, qLater }));
    // Close the panel again.
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    await until(async () => !(await a.list()).some(t => /copilot\/panel\.html/.test(t.url)), 10000, 150);
    if (Q) { Q.close(); Q = null; }
    await sleep(400);
    // Panel already open: the question fills at once too.
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    Q = await a.page(`${ID}/panel.html`, 200);
    await until(() => Q.ev(`document.readyState === 'complete' && !!document.querySelector('#input')`), 15000, 100);
    await sleep(400);
    await click(bar, reloadBtn.x, reloadBtn.y);
    await sleep(300);
    g = await pageGuide();
    ok('bar Reload explains again while the panel is open', g.bubble?.title === 'Reload');
    const copLi2 = await linkRect('Ask the co-pilot');
    await move(P, copLi2.x, copLi2.y);
    await click(P, copLi2.x, copLi2.y);
    const filled2 = await until(() => Q.ev(`document.querySelector('#input')?.value === ${JSON.stringify(reloadQ)}`), 6000, 80);
    ok('with the panel open "Ask the co-pilot" fills it at once without sending', !!filled2 && (await Q.ev(`document.querySelectorAll('#log .msg').length`)) === 0 && (await Q.ev(`document.querySelector('#btnSend')?.dataset.mode`)) === 'send', JSON.stringify({ filled: !!filled2, value: await Q.ev(`document.querySelector('#input')?.value`), msgs: await Q.ev(`document.querySelectorAll('#log .msg').length`) }));
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    await until(async () => !(await a.list()).some(t => /copilot\/panel\.html/.test(t.url)), 10000, 150);
    if (Q) { Q.close(); Q = null; }
    await sleep(400);

    // ---- 16.6: keyboard and screen reader ----
    await escKey(P);
    await asked(false);
    await f1Shift(P);
    await asked(true);
    await move(P, 640, 420); // away from controls
    await sleep(100);
    await tabKey(P);
    await sleep(150);
    const kb1 = await pageGuide();
    await tabKey(P);
    await sleep(150);
    const kb2 = await pageGuide();
    ok('Tab walks through the controls: frame follows and the live region names each', !!kb1.frame && !!kb1.live?.text && !!kb2.frame && kb2.live?.text !== kb1.live?.text, JSON.stringify({ a: kb1.live?.text, b: kb2.live?.text, fa: kb1.frame, fb: kb2.frame }));
    await tabKey(P, true);
    await sleep(150);
    const kbBack = await pageGuide();
    ok('Shift+Tab walks back to the previous control', kbBack.live?.text === kb1.live?.text && eqRect(kbBack.frame, kb1.frame, 3), JSON.stringify({ back: kbBack.live?.text, was: kb1.live?.text }));
    const chatCount = await P.ev(`SillyTavern.getContext().chat.length`);
    await enterKey(P);
    await sleep(250);
    g = await pageGuide();
    ok('Enter explains the control under Tab and puts focus in the bubble', !!g.bubble && g.bubble.title.length > 0 && g.bubble.text.length > 0 && g.bubble.focused === true && (await P.ev(`SillyTavern.getContext().chat.length`)) === chatCount && !(await P.ev(`document.querySelector('#right-nav-panel')?.classList.contains('openDrawer')`)), JSON.stringify({ title: g.bubble?.title, focused: g.bubble?.focused }));
    await tabKey(P);
    await sleep(120);
    const f1 = await pageGuide();
    await tabKey(P);
    await sleep(120);
    const f2 = await pageGuide();
    await tabKey(P);
    await sleep(120);
    const f3 = await pageGuide();
    await tabKey(P, true);
    await sleep(120);
    const f4 = await pageGuide();
    const linkNames = g.bubble?.links?.map(l => l.text) || [];
    ok('inside the bubble Tab and Shift+Tab cycle the links only', linkNames.length >= 1 && f1.bubble?.activeLink === linkNames[0] && (linkNames.length < 2 || f2.bubble?.activeLink === linkNames[1]) && f3.bubble?.activeLink === linkNames[0] && f4.bubble?.activeLink === linkNames.at(-1), JSON.stringify({ linkNames, a: f1.bubble?.activeLink, b: f2.bubble?.activeLink, c: f3.bubble?.activeLink, d: f4.bubble?.activeLink }));
    await escKey(P);
    await asked(false);
    await f1Shift(P);
    await asked(true);

    // Keyboard on the bar itself.
    await move(bar, 2, 32);
    await tabKey(bar);
    await sleep(160);
    const bk1 = await barGuide();
    await enterKey(bar);
    await sleep(300);
    g = await pageGuide();
    ok('Tab and Enter work on the top bar: frame there, explanation in the page', !!bk1.frame && !!bk1.live?.text && !!g.bubble && g.bubble.title.length > 0, JSON.stringify({ barLive: bk1.live?.text, title: g.bubble?.title }));
    await escKey(bar);
    await asked(false);

    // ---- 16.6: 150% zoom ----
    // (in the main process's REPL, top-level await resolves the promise)
    const wcCall = expr => a.main.ev(`await (async () => { const { webContents } = require('electron'); const wc = webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123')); ${expr} })()`);
    await wcCall(`wc.setZoomFactor(1.5); return 'ok';`);
    const zoomed = await until(() => P.ev(`Math.abs(window.devicePixelRatio - 1.5) < 0.01`), 5000, 80);
    const zRail = await railRect();
    await f1Shift(P);
    await asked(true);
    await move(P, zRail.x, zRail.y);
    await sleep(200);
    let zg = await pageGuide();
    let zoomHit = zg.live?.text === 'Characters';
    if (!zoomHit) { // CDP mouse units at page zoom: try the scaled point.
        await move(P, Math.round(zRail.x * 1.5), Math.round(zRail.y * 1.5));
        await sleep(200);
        zg = await pageGuide();
        zoomHit = zg.live?.text === 'Characters';
    }
    const zView = await P.ev(`({ w: innerWidth, h: innerHeight })`);
    await click(P, zoomHit && zg.frame ? (zg.frame.left + zg.frame.width / 2) : zRail.x, zoomHit && zg.frame ? (zg.frame.top + zg.frame.height / 2) : zRail.y);
    await sleep(250);
    zg = await pageGuide();
    ok('at 150% zoom hover and click still frame and explain a control', !!zoomed && zoomHit && zg.bubble?.title === 'Characters', JSON.stringify({ dpr: await P.ev(`devicePixelRatio`), zoomHit, live: zg.live?.text, bubble: zg.bubble?.title, zView }));
    ok('at 150% zoom the bubble stays inside the viewport', inside(zg.bubble?.rect, zView.w, zView.h) && zg.bubble.rect.width <= zView.w - 16, JSON.stringify({ rect: zg.bubble?.rect, zView }));
    await wcCall(`wc.setZoomFactor(1); return 'ok';`);
    await until(() => P.ev(`Math.abs(window.devicePixelRatio - 1) < 0.01`), 5000, 80);
    await escKey(P);
    await asked(false);

    // ---- 16.6: small window ----
    const winInfo = `(() => { const { BaseWindow, BrowserWindow } = require('electron'); const w = BaseWindow.getAllWindows().find(x => !(x instanceof BrowserWindow) && x.contentView.children.length > 1); return w ? { id: w.id, size: w.getSize() } : null; })()`;
    const size0 = await a.main.ev(winInfo);
    await a.main.ev(`(() => { const { BaseWindow } = require('electron'); BaseWindow.fromId(${size0?.id})?.setSize(760, 520); return 'ok'; })()`);
    const smallView = await until(() => P.ev(`innerWidth <= 760 && innerWidth >= 700 ? ({ w: innerWidth, h: innerHeight }) : null`), 6000, 100);
    ok('the test window shrank to a small window', !!smallView, JSON.stringify(smallView));
    await P.ev(`(() => {
        const el = document.createElement('button');
        el.id = 'guide-edge-btn';
        el.title = 'Edge test button';
        el.textContent = 'Edge';
        // (SillyTavern transforms html, so fixed: bottom/right would sit against a zero-high box.)
        el.style.cssText = 'position:absolute;left:' + (innerWidth - 96 + scrollX) + 'px;top:' + (innerHeight - 36 + scrollY) + 'px;width:90px;height:30px;z-index:70';
        document.documentElement.appendChild(el);
        return 'ok';
    })()`);
    await f1Shift(P);
    await asked(true);
    const edge = await rectIn(P, `document.querySelector('#guide-edge-btn')`);
    await move(P, edge.x, edge.y);
    await sleep(160);
    const eg = await pageGuide();
    ok('small window: hovering a control at the bottom-right corner frames it', !!eg.frame && eqRect(eg.frame, edge), JSON.stringify({ frame: eg.frame, edge }));
    await click(P, edge.x, edge.y);
    await sleep(250);
    const eb = await pageGuide();
    const sv = smallView || { w: 760, h: 486 };
    ok('small window: the bubble is clamped inside the viewport and flips above the control', inside(eb.bubble?.rect, sv.w, sv.h) && eb.bubble?.title === 'Not in the map yet' && eb.bubble.rect.bottom <= edge.top + 1, JSON.stringify({ bubble: eb.bubble?.rect, edge, sv }));
    // A bar bubble at the small width is clamped too.
    const reloadSmall = await rectIn(bar, `document.querySelector('#btnReload')`);
    await click(bar, reloadSmall.x, reloadSmall.y);
    await sleep(250);
    const sb = await pageGuide();
    ok('small window: explanations for top bar buttons stay inside the viewport', sb.bubble?.title === 'Reload' && inside(sb.bubble?.rect, sv.w, sv.h) && sb.bubble.rect.top >= 8, JSON.stringify({ bubble: sb.bubble?.rect, sv }));
    await a.main.ev(`(() => { const { BaseWindow } = require('electron'); BaseWindow.fromId(${size0?.id})?.setSize(${size0.size[0]}, ${size0.size[1]}); return 'ok'; })()`);
    await until(() => P.ev(`innerWidth >= 1000`), 6000, 100);
    await P.ev(`document.querySelector('#guide-edge-btn')?.remove(); 'ok'`);
    await escKey(P);
    await asked(false);

    // ---- 16.6: SillyTavern's own dialogs / popups ----
    await P.ev(`await (async () => {
        const { Popup, POPUP_TYPE } = await import('/scripts/popup.js');
        const content = '<div><p>Guide test popup text</p><button id="guide-popup-btn" title="Popup test button" class="menu_button">Popup test button</button></div>';
        window.__popup = new Popup(content, POPUP_TYPE.TEXT, '', { okButton: 'OK', cancelButton: false });
        window.__popup.show();
        window.__popupBtnClicks = 0;
        for (let i = 0; i < 80; i++) { const b = document.querySelector('#guide-popup-btn'); if (b) { b.addEventListener('click', () => { window.__popupBtnClicks++; }); break; } await new Promise(r => setTimeout(r, 50)); }
        return 'ok';
    })()`);
    const popupReady = await until(() => P.ev(`(() => { const d = document.querySelector('.popup[open]'); const b = document.querySelector('#guide-popup-btn'); if (!d || d.hasAttribute('opening') || !b) return null; const r = b.getBoundingClientRect(); return r.width > 8 && r.height > 8 ? { dlg: d.tagName, open: d.open } : null; })()`), 8000, 100);
    // The dialog fades and scales in (pop-in): wait until the button's box is still.
    await until(async () => {
        const h1 = await P.ev(`document.querySelector('#guide-popup-btn')?.getBoundingClientRect().height ?? 0`);
        await sleep(150);
        const h2 = await P.ev(`document.querySelector('#guide-popup-btn')?.getBoundingClientRect().height ?? 0`);
        return h1 > 8 && Math.abs(h1 - h2) < 0.05 ? h2 : null;
    }, 8000, 60);
    await P.ev(`(() => { const b = document.querySelector('#guide-popup-btn'); if (b && !window.__popupClickBound) { window.__popupClickBound = true; b.addEventListener('click', () => { window.__popupBtnClicks++; }); } return 'ok'; })()`);
    await f1Shift(P);
    await asked(true);
    const popBtn = await rectIn(P, `document.querySelector('#guide-popup-btn')`);
    await move(P, popBtn.x, popBtn.y);
    await sleep(250);
    g = await pageGuide();
    ok('SillyTavern popup control: hover frames it and announces its tooltip', !!popupReady && !!g.frame && eqRect(g.frame, popBtn) && g.live?.text === 'Popup test button', JSON.stringify({ popupReady, frame: g.frame, live: g.live, popBtn }));
    // Paint check: the frame is drawn above the dialog's top layer, not behind its backdrop.
    const orange = px => (px[0] > 170 && px[1] > 85 && px[1] < 205 && px[2] < 150) || (px[2] > 170 && px[1] > 85 && px[1] < 205 && px[0] < 150);
    const sample = (x, y) => a.main.ev(`JSON.stringify(await (async () => { const { webContents } = require('electron'); const wc = webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123')); const img = await wc.capturePage({ x: Math.round(${x}), y: Math.round(${y}), width: 6, height: 6 }); const b = img.toBitmap(); const first = []; let orange = 0; for (let i = 0; i + 3 < b.length; i += 4) { const r = b[i], g = b[i + 1], bl = b[i + 2]; if (first.length < 4) first.push([r, g, bl]); if ((r > 170 && g > 85 && g < 205 && bl < 150) || (bl > 170 && g > 85 && g < 205 && r < 150)) orange++; } return { orange, bytes: b.length, first }; })())`).then(JSON.parse);
    const framePx = await sample(g.frame.left + g.frame.width / 2 - 3, g.frame.top);
    const awayPx = await sample(g.frame.left - 24, g.frame.top + 3);
    ok('the explanation frame is painted above SillyTavern\'s dialog/backdrop', framePx.orange > 0 && awayPx.orange === 0, JSON.stringify({ framePx, awayPx, frame: g.frame }));
    await click(P, popBtn.x, popBtn.y);
    await sleep(300);
    g = await pageGuide();
    ok('clicking a control in SillyTavern\'s popup explains it, presses nothing and keeps the popup open',
        g.bubble?.title === 'Not in the map yet' && /Tooltip: Popup test button/.test(g.bubble?.text || '') && (await P.ev(`window.__popupBtnClicks`)) === 0 && (await P.ev(`document.querySelector('.popup[open]')?.open === true`)),
        JSON.stringify({ title: g.bubble?.title, text: g.bubble?.text, clicks: await P.ev(`window.__popupBtnClicks`) }));
    await escKey(P);
    await asked(false);
    ok('Escape ends Ask mode without closing SillyTavern\'s popup', (await P.ev(`document.querySelector('.popup[open]')?.open === true`)) === true);
    await P.ev(`window.__popup?.complete(1); 'ok'`);
    await until(() => P.ev(`!document.querySelector('.popup[open]')`), 5000, 100);
    await P.ev(`window.__popup = null; 'ok'`);

    // ---- 16.6: frames of extensions (explained as a whole, shielded) ----
    await f1Shift(P);
    await asked(true);
    await P.ev(`(() => {
        const f = document.createElement('iframe');
        f.id = 'guide-test-frame';
        f.title = 'Guide test frame';
        f.style.cssText = 'position:fixed;left:300px;top:180px;width:240px;height:120px;border:1px solid #888;z-index:55;background:#eef;';
        document.body.appendChild(f);
        const doc = f.contentDocument;
        doc.open(); doc.write('<!doctype html><body style="margin:0;background:#eef"></body>'); doc.close();
        const btn = doc.createElement('button');
        btn.id = 'frame-btn'; btn.textContent = 'Frame button'; btn.style.cssText = 'margin:30px;padding:8px 14px';
        doc.body.appendChild(btn);
        f.contentWindow.__clicks = 0;
        btn.addEventListener('click', () => { f.contentWindow.__clicks++; });
        return 'ok';
    })()`);
    const frameEl = await rectIn(P, `document.querySelector('#guide-test-frame')`);
    const shielded = await until(async () => { const s = await pageGuide(); const sh = s.shields.find(x => eqRect(x, frameEl, 3)); return sh ? { sh, shields: s.shields } : null; }, 5000, 100);
    ok('an extension frame gets an invisible shield over it', !!shielded, JSON.stringify({ frameEl, shielded }));
    await move(P, frameEl.x, frameEl.y);
    await sleep(200);
    g = await pageGuide();
    ok('hovering the shielded frame frames the whole frame and names it', !!g.frame && eqRect(g.frame, frameEl, 3) && g.live?.text === 'Guide test frame', JSON.stringify({ frame: g.frame, live: g.live }));
    await click(P, frameEl.x, frameEl.y);
    await sleep(300);
    g = await pageGuide();
    ok('clicking the frame explains it as a whole and the page inside gets no click',
        g.bubble?.title === 'Guide test frame' && /embedded frame inside SillyTavern/.test(g.bubble?.text || '') && /explained here as a whole/.test(g.bubble?.text || '') && (await P.ev(`document.querySelector('#guide-test-frame').contentWindow.__clicks`)) === 0,
        JSON.stringify({ title: g.bubble?.title, text: g.bubble?.text }));
    await P.ev(`document.querySelector('#guide-test-frame').remove(); 'ok'`);
    const unshielded = await until(async () => (await pageGuide()).shields.length === 0, 5000, 100);
    ok('removing the frame takes its shield away', !!unshielded);

    // ---- 16.4/16.6: tab switch moves Ask mode to the active tab only ----
    await escKey(P);
    await asked(false);
    await f1Shift(P);
    await asked(true);
    const oldWc = await wcCall(`return wc ? wc.id : null`);
    const idsBefore = await tabs();
    await bar.ev(`bar.action('tab-new'); 'ok'`);
    const idsAfter = await until(async () => { const ids = await tabs(); return ids.length === 2 ? ids : null; }, 15000, 150);
    const newTab = idsAfter?.find(id => !idsBefore.includes(id));
    const tabAsk = () => a.main.ev(`JSON.stringify(await (async () => { const { webContents } = require('electron'); const out = []; for (const wc of webContents.getAllWebContents()) { if (wc.isDestroyed() || !/localhost:8123/.test(wc.getURL())) continue; try { out.push({ id: wc.id, on: await wc.executeJavaScript("document.documentElement.classList.contains('stdesk-guide-ask')") }); } catch { /* loading */ } } return out; })())`).then(JSON.parse);
    const moved = await until(async () => { const s = await tabAsk(); const old = s.find(x => x.id === oldWc); const fresh = s.find(x => x.id !== oldWc); return old && fresh && old.on === false && fresh.on === true ? s : null; }, 45000, 250);
    ok('a new tab gets Ask mode and the old tab stops explaining', !!moved && !!newTab, JSON.stringify(moved));
    await escKey(bar);
    const bothOff = await until(async () => { const s = await tabAsk(); return s.length >= 2 && s.every(x => x.on === false) ? s : null; }, 8000, 150);
    await bar.ev(`bar.action('tab-select', { id: ${idsBefore[0]} }); 'ok'`);
    await until(async () => await P.ev(`document.documentElement.classList.contains('stdesk-guide-ask') === false`), 6000, 100);
    if (newTab != null) await bar.ev(`bar.action('tab-close', { id: ${newTab} }); 'ok'`);
    const closed = await until(async () => (await tabs()).length === 1, 8000, 150);
    ok('Escape on the new tab ends Ask mode everywhere; closing it leaves the first tab', !!bothOff && !!closed, JSON.stringify({ bothOff, closed }));

    // Clean up the test block from the page.
    await P.ev(`document.querySelector('#guide-test-block')?.remove(); 'ok'`);
    P.close(); bar.close();
    await a.quit();

    // ---- 16.5 negative: without the co-pilot add-on there is no "Ask the co-pilot" ----
    const a2 = await launch({ name: NAME + '-bare', settings: { ...TEST_SETTINGS, plus: false, performance: { mode: 'off', custom: {} } }, args: ARGS });
    try {
        await a2.launcher.ev(`await D.startServer(); 'ok'`);
        const P2 = await a2.page('localhost:8123/', 240);
        const bar2 = await a2.page('stbar.html');
        // As in the run above, wait for SillyTavern's settings too: on a warm
        // second launch `getContext` exists before the splash is even made, and
        // an early Ask mode would explain the splash instead of the page.
        await until(() => P2.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.guide && Array.isArray(window.__stDesktopGuideMap?.page)`), 90000, 250);
        await sleep(600);
        await openChat(P2, 5);
        await until(() => bar2.ev(`!!window.bar && !!document.querySelector('#btnAsk')`), 10000);
        const panelHidden = await bar2.ev(`document.querySelector('#btnPanel')?.hidden === true`);
        // The button must be what a click would hit: no splash or popup over it.
        await until(() => P2.ev(`(() => { const b = document.querySelector('#options_button')?.getBoundingClientRect(); return !!b && b.width > 4 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.id === 'options_button'; })()`), 30000, 150);
        await press(P2, 'F1', 'F1', 112, 8);
        const on2 = await until(() => P2.ev(`document.documentElement.classList.contains('stdesk-guide-ask') === true`), 6000, 100);
        const opt = await rectIn(P2, `document.querySelector('#options_button')`);
        await move(P2, opt.x, opt.y);
        await until(async () => (await P2.ev(PAGE_GUIDE)).live?.text === 'More', 3000, 100);
        const g2h = await P2.ev(PAGE_GUIDE);
        await click(P2, opt.x, opt.y);
        await sleep(600);
        const g2 = await P2.ev(PAGE_GUIDE);
        const optE = entry('send-options');
        ok('without the co-pilot add-on: no side panel button, Ask works, hover names the + menu', panelHidden && !!on2 && !!g2h.frame && eqRect(g2h.frame, opt) && g2h.live?.text === 'More', JSON.stringify({ panelHidden, on2, live: g2h.live?.text }));
        ok('without the co-pilot add-on: mapped explanation has only the docs link, never "Ask the co-pilot"',
            g2.bubble?.title === optE.name && g2.bubble?.text === optE.text && g2.bubble?.links?.length === 1 && g2.bubble.links[0].text === 'More in the documentation' && g2.bubble.links[0].href === optE.doc && !(await P2.ev(`document.querySelector('#options') && getComputedStyle(document.querySelector('#options')).display !== 'none'`)),
            JSON.stringify({ bubble: g2.bubble?.title, links: g2.bubble?.links }));
        await escKey(P2);
        await until(() => P2.ev(`document.documentElement.classList.contains('stdesk-guide-ask') === false`), 5000, 100);
        P2.close(); bar2.close();
    } finally {
        await a2.quit();
    }
} finally {
    try { if (Q) Q.close(); } catch { /* gone */ }
    try { P?.close(); } catch { /* gone */ }
    try { bar?.close(); } catch { /* gone */ }
    try { if (a) await a.quit(); } catch { /* gone */ }
}
finish();
