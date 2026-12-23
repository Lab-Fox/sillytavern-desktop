// Page parts (pagekit.js, Batch 12.2): the smooth part is put into the
// SillyTavern page when on, taken out live when off, and status says so.
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const NAME = 'pagekit';
// Ask the app's own main process (dev or built): app.getAppPath() is the source folder or app.asar.
const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await new Promise(x => setTimeout(x, 200)); } return r; };

// Starts off, so the page as SillyTavern makes it can be saved for comparison.
const a = await launch({ name: NAME, settings: { ...TEST_SETTINGS, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager`), 90000);
    await sleep(3000);
    await openTestChat(P, 60);
    await until(() => P.ev(`document.querySelectorAll('#chat > .mes').length >= 60`), 15000);
    await sleep(1000);
    // SillyTavern fills token counters some time after a chat opens, and on a busy PC the style of its last
    // extension comes late; wait for the page to settle.
    await until(() => P.ev(`!!document.querySelector('#assets-css')`), 10000);
    await (async () => {
        const hash = () => P.ev(`(() => { const s = document.documentElement.outerHTML; let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return s.length + ':' + (h >>> 0); })()`);
        let prev = '', same = 0; const end = Date.now() + 15000;
        while (Date.now() < end) {
            const h = await hash();
            if (h === prev) { if (++same >= 3) return; } else { same = 0; prev = h; }
            await sleep(400);
        }
    })();

    const cv = () => P.ev(`getComputedStyle(document.querySelector('#chat > .mes')).contentVisibility`);
    const statusOf = () => a.main.ev(`(() => {
        const kit = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? kit.status(wc) : null;
    })()`);
    const set = perf => a.launcher.ev(`await D.saveSettings({ performance: ${JSON.stringify(perf)} }); 'ok'`);
    const isOn = () => P.ev(`document.body.classList.contains('stdesk-smooth-many') && getComputedStyle(document.querySelector('#chat > .mes')).contentVisibility === 'auto'`);
    const isOff = () => P.ev(`!document.body.className.includes('stdesk-') && getComputedStyle(document.querySelector('#chat > .mes')).contentVisibility !== 'auto'`);

    // Off from the start: nothing is put into the page.
    check('off from the start: no class, no CSS, status off', await isOff() && (await statusOf())?.smooth === 'off', JSON.stringify(await statusOf()));
    const plainHtml = await P.ev(`document.documentElement.outerHTML`);
    await P.ev(`window.__pagekitMarker = 7; 'ok'`);

    // On: 60 shown messages get the part, without a reload.
    await set({ mode: 'auto', custom: {} });
    check('auto: smooth part on, no reload', !!await until(() => isOn(), 5000) && await P.ev(`window.__pagekitMarker === 7`));
    check('far messages are not laid out (content-visibility: auto)', await cv() === 'auto', String(await cv()));
    check('status says on', (await statusOf())?.smooth === 'on', JSON.stringify(await statusOf()));

    // Off again: class and CSS gone live, the DOM is exactly SillyTavern's again.
    await set({ mode: 'off', custom: {} });
    check('off from settings: class and CSS gone right away, no reload', !!await until(() => isOff(), 5000) && await P.ev(`window.__pagekitMarker === 7`));
    check('status says off', (await statusOf())?.smooth === 'off', JSON.stringify(await statusOf()));
    const offHtml = await P.ev(`document.documentElement.outerHTML`);
    let at = 0; while (at < plainHtml.length && plainHtml[at] === offHtml[at]) at++;
    check('off means off: DOM the same as with the part never there', offHtml === plainHtml, offHtml === plainHtml ? '' : `first difference: ${JSON.stringify([plainHtml, offHtml].map(h => h.slice(Math.max(0, at - 120), at + 160)))}`);

    // Custom follows its own switch.
    await set({ mode: 'custom', custom: { smooth: true } });
    check('custom smooth on: on', !!await until(() => isOn(), 5000) && (await statusOf())?.smooth === 'on');
    await set({ mode: 'custom', custom: { smooth: false } });
    check('custom smooth off: off', !!await until(() => isOff(), 5000) && (await statusOf())?.smooth === 'off');

    // A read-only copy is a SillyTavern page too: it gets the part.
    await set({ mode: 'auto', custom: {} });
    await until(() => isOn(), 5000);
    await a.main.ev(`(() => { const { Menu } = require('electron'); globalThis.__realBuild = Menu.buildFromTemplate; Menu.buildFromTemplate = t => { globalThis.__menu = t; return { popup() {} }; }; return 'ok'; })()`);
    const bar = await a.page('stbar.html');
    await bar.ev(`bar.action('new-menu'); 'ok'`);
    await sleep(500);
    await a.main.ev(`(() => { const it = globalThis.__menu.find(i => /^Read-only copy/.test(i.label || '')); require('electron').Menu.buildFromTemplate = globalThis.__realBuild; it.click(); return 'ok'; })()`);
    const two = await until(() => a.main.ev(`(() => {
        const kit = require(${KIT});
        const list = require('electron').webContents.getAllWebContents().filter(w => w.getURL().includes('localhost:8123'));
        return list.length === 2 && list.every(w => kit.status(w).smooth === 'on') ? list.length : 0;
    })()`), 30000);
    check('a read-only tab gets the part too', two === 2, String(two));

    // The launcher and other app pages are not SillyTavern pages.
    const otherStatus = await a.main.ev(`(() => {
        const kit = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('launcher.html'));
        const bar = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('stbar.html'));
        return { launcher: kit.status(wc), bar: kit.status(bar) };
    })()`);
    check('other pages say not possible', /^not possible:/.test(otherStatus?.launcher?.smooth || '') && /^not possible:/.test(otherStatus?.bar?.smooth || ''), JSON.stringify(otherStatus));
} finally {
    await a.quit();
}
finish();
