// Two F8 wishes of 2026-12-30: tabs one can see (23:52), and the text of the persona beside the list (23:50).
//   node tests/app/persona67.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const USER = path.join(CLONE, 'data', 'default-user'), WORLDS = path.join(USER, 'worlds'), SET = path.join(USER, 'settings.json'), saved = fs.readFileSync(SET), BOOKS = Array.from({ length: 0 }, (_, i) => `Panels64 book ${String(i + 1).padStart(2, '0')}`);
for (const n of BOOKS) fs.writeFileSync(path.join(WORLDS, `${n}.json`), JSON.stringify({ entries: {} }));
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
let a, P;
const K = 'window.__stDesktopPageKit.parts', PIN = `document.querySelector('[data-stdesk-part="panel-pin"]')?.shadowRoot.querySelector('button:not([hidden])')`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async (n, w = 560) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: 1000, scale: 1 } })).result.data, 'base64')); } };
const mouse = (x, y) => P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const more = p => `document.querySelector('${p} [data-stdesk-part="panel-more"]')?.shadowRoot.querySelector('button')`;
const all = async p => { if (await P.ev(`${more(p)}?.getAttribute('aria-expanded')`) !== 'true') await P.ev(`${more(p)}.click(); 'ok'`); await sleep(400); };

// What the pin lies on: words, controls and icons of the panel under it
const under = p => P.ev(`(() => {
    const b = ${PIN}; if (!b) return null; const r = b.getBoundingClientRect(), panel = document.querySelector('${p}'), hits = [];
    const lies = q => Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 3;
    const seen = e => e.checkVisibility({ opacityProperty: false, visibilityProperty: true });
    for (const e of panel.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea, button, .menu_button, .right_menu_button, i, .fa-solid, [data-stdesk-part]')) { const q = e.shadowRoot ? [...e.shadowRoot.querySelectorAll('button, input')].map(x => x.getBoundingClientRect()) : [e.getBoundingClientRect()]; if (seen(e) && q.some(x => x.width && lies(x))) hits.push(e.id || e.className || e.tagName); }
    const w = document.createTreeWalker(panel, 4), g = document.createRange(); for (let n; (n = w.nextNode());) { if (!n.data.trim() || !seen(n.parentElement) || n.parentElement.closest('option, style, script, textarea')) continue; g.selectNodeContents(n); if ([...g.getClientRects()].some(lies)) hits.push(n.data.trim().slice(0, 30)); }
    return { hits, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0, beside: r.left >= panel.getBoundingClientRect().right || r.right <= panel.getBoundingClientRect().left };
})()`);

try {
    a = await launch({ name: 'persona67', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && SillyTavern.getContext().characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(800);
    await P.ev(`$('#main_api').val('openai').trigger('change'); $('#chat_completion_source').val('openrouter').trigger('change'); 'ok'`); await sleep(1200);

    // ---- The tabs ----
    const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, open = async s => { await P.ev(`${K}.layout.openDrawer('${s}'); 'ok'`); await sleep(600); };
    await open('#left-nav-panel'); const tabs = () => P.ev(`(w => { const t = [...w.querySelectorAll('.ptab')], c = e => getComputedStyle(e).backgroundColor, clear = x => /, 0\\)$|^transparent$|\\/ 0\\)$/.test(x); return { many: w.classList.contains('many'), names: t.map(x => x.textContent), box: !clear(c(w)), chosen: t.filter(x => !clear(c(x))).map(x => x.textContent), cut: t.some(x => x.scrollWidth > x.clientWidth), seen: t.every(x => getComputedStyle(x).opacity === '1') }; })(${L}.querySelector('.ptitle.left .ptabs'))`);
    let t = await tabs(); check('Presets, Connection and Formatting stand in a box, the open one filled', t.many && t.box && t.seen && t.names.length === 3 && t.chosen.join() === t.names[0], JSON.stringify(t)); check('none is cut off', !t.cut); await shot('tabs', 900);
    await P.ev(`${L}.querySelectorAll('.ptitle.left .ptab')[1].click(); 'ok'`); await sleep(600); t = await tabs(); check('a click goes to the next, and it is filled', t.chosen.join() === t.names[1], JSON.stringify(t)); await open('#rm_extensions_block'); t = await tabs(); check('a panel without tabs has no box', !t.many && !t.box, JSON.stringify(t));

    // ---- The personas ----
    await open('#PersonaManagement'); const at = () => P.ev(`(() => { const p = document.querySelector('#PersonaManagement'), l = p.querySelector('.persona_management_left_column').getBoundingClientRect(), r = p.querySelector('.persona_management_right_column').getBoundingClientRect(), d = p.querySelector('#persona_description').getBoundingClientRect(), q = p.getBoundingClientRect(); return { wide: Math.round(q.width), beside: r.left >= l.right - 1, inSight: d.top >= q.top && d.bottom <= Math.min(q.bottom, innerHeight) + 1, tall: Math.round(d.height), out: p.scrollWidth > p.clientWidth + 1 }; })()`);
    let a1 = await at(); check('the text of the persona stands beside the list, in sight without scrolling', a1.beside && a1.inSight && a1.tall > 300 && !a1.out, JSON.stringify(a1)); await shot('persona', 1000);
    await P.ev(`(() => { const b = document.querySelector('#user_avatar_block'); for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.className = 'pt67'; d.style.cssText = 'height:80px;width:100%;flex:none'; b.append(d); } document.querySelector('#PersonaManagement').scrollTop = 1500; })(); 'ok'`); await sleep(200); a1 = await at(); const far = await P.ev(`document.querySelector('#PersonaManagement').scrollTop`); check('and stays there while a long list scrolls', far > 1000 && a1.inSight, JSON.stringify([far, a1]));
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(500); await P.ev(`document.querySelector('#PersonaManagement').scrollTop = 0; 'ok'`); a1 = await at(); check('a small window: the list in its own box, the text below it in sight', !a1.beside && a1.inSight && !a1.out, JSON.stringify(a1)); await shot('persona-narrow', 800);
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); for (const n of BOOKS) fs.rmSync(path.join(WORLDS, `${n}.json`), { force: true }); }
finish();
