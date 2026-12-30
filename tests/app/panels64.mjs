// Batch 64: the pin of "All settings" covers nothing, ⓘ and restore arrows stand in line, settings that belong to a switch stand
// under it, and the bar of the lorebooks has no box around it (F8 notes of 2026-12-30, 23:38 to 23:47).
//   node tests/app/panels64.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const USER = path.join(CLONE, 'data', 'default-user'), WORLDS = path.join(USER, 'worlds'), SET = path.join(USER, 'settings.json'), saved = fs.readFileSync(SET), BOOKS = Array.from({ length: 40 }, (_, i) => `Panels64 book ${String(i + 1).padStart(2, '0')}`);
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
    a = await launch({ name: 'panels64', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && SillyTavern.getContext().characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(800);
    await P.ev(`$('#main_api').val('openai').trigger('change'); $('#chat_completion_source').val('openrouter').trigger('change'); 'ok'`); await sleep(1200);

    // ---- The pin, at every setting of every panel ----
    for (const p of ['#left-nav-panel', '#AdvancedFormatting', '#user-settings-block', '#rm_api_block', '#PersonaManagement', '#WorldInfo', '#Backgrounds']) {
        await P.ev(`${K}.layout.openDrawer('${p}'); 'ok'`); await sleep(600); await all(p);
        if (p === '#left-nav-panel') await P.ev(`for (const d of document.querySelectorAll('#left-nav-panel .inline-drawer')) if (d.checkVisibility() && !d.querySelector('.inline-drawer-content')?.checkVisibility()) d.querySelector('.inline-drawer-toggle')?.click(); 'ok'`);
        await sleep(700);
        const ids = await P.ev(`[...document.querySelectorAll('${p} :is(input:not([type=hidden]):not([type=file]), select, textarea)')].filter(e => e.id && !/_counter/.test(e.id) && e.checkVisibility() && !e.closest('.select2, #completion_prompt_manager_list')).map(e => e.id)`);
        const bad = [], beside = []; let n = 0;
        for (const id of ids) {
            await mouse(1200, 990); await P.ev(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({ block: 'center' }); 'ok'`); await sleep(30);
            const s = await P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + Math.min(r.width / 2, 30), r.top + Math.min(r.height / 2, 14)]; })(document.getElementById(${JSON.stringify(id)}))`); await mouse(...s); await sleep(30);
            const u = await under(p); if (!u) continue; n++; if (u.beside) beside.push(id); if (u.hits.length || !u.in) bad.push(`${id}: ${u.in ? u.hits.join(', ') : 'outside'}`);
        }
        if (beside.length) console.log('  beside the panel:', p, beside.join(', '));
        check(`${p}: the pin covers nothing at ${n} settings`, (n > 0 || p === '#Backgrounds' || p === '#WorldInfo') && !bad.length, `${bad.length}: ${bad.slice(0, 12).join(' | ')}`);
    }

    // ---- Names, ⓘ and restore arrows ----
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); await sleep(500);
    const rows = await P.ev(`[...document.querySelectorAll('#left-nav-panel .openai_restorable')].filter(e => e.checkVisibility() && e.querySelector(":scope > span")).map(e => { const box = e.getBoundingClientRect(), g = document.createRange(), name = e.querySelector(":scope > span") || e.querySelector("span, small, label") || e; g.selectNodeContents(name); const i = e.querySelector('.stdesk-info')?.getBoundingClientRect(), r = e.querySelector('.right_menu_button')?.getBoundingClientRect(); return { name: name.textContent, info: i ? Math.round(i.left - g.getBoundingClientRect().right) : null, back: r ? Math.round(box.right - r.right) : null }; })`);
    check('the ⓘ stands right behind the name', rows.length > 5 && rows.every(r => r.info === null || (r.info >= 0 && r.info <= 14)), JSON.stringify(rows));
    check('the restore arrows stand in one column at the end', new Set(rows.filter(r => r.back !== null).map(r => r.back)).size === 1, JSON.stringify(rows.map(r => r.back)));
    await P.ev(`document.querySelector('#personality_format_textarea').scrollIntoView({ block: 'center' }); 'ok'`); { const s = await P.ev(`(r => [r.left + 30, r.top + 10])(document.querySelector('#personality_format_textarea').getBoundingClientRect())`); await mouse(...s); } await sleep(200); await shot('utility');

    // ---- What belongs to a switch stands under it ----
    const pairs = [['#openai_function_calling', '#tool_call_recurse_limit_block'], ['#openai_media_inlining', '#openai_inline_image_quality']];
    for (const [sw, sub] of pairs) {
        const set = on => P.ev(`$('${sw}').prop('checked', ${on}).trigger('input').trigger('change'); 'ok'`), look = () => P.ev(`(() => { const s = document.querySelector('${sw}').getBoundingClientRect(), box = document.querySelector('${sub}').closest('.stdesk-sub'), q = box?.getBoundingClientRect(); return box ? { in: Math.round(q.left - s.left), end: Math.round(document.querySelector('${sw}').closest('.range-block').getBoundingClientRect().right - q.right), off: Number(getComputedStyle(box).opacity) < 0.8, line: parseFloat(getComputedStyle(box).borderInlineStartWidth) } : null; })()`);
        await P.ev(`$('#chat_completion_source').val('${sw.includes('media') ? 'openai' : 'openrouter'}').trigger('change'); 'ok'`); await sleep(600); await set(true); await sleep(400); const on = await look(); await set(false); await sleep(400); const off = await look(); await P.ev(`document.querySelector('${sw}').scrollIntoView({ block: 'center' }); 'ok'`); await sleep(200); await shot(`sub-${sw.slice(8)}`); await set(true);
        check(`${sub} stands under ${sw}, set in, with a line`, on?.in >= 6 && on?.line > 0 && Math.abs(on?.end) <= 2 && on.off === false, JSON.stringify(on)); check('and is pale while the switch is off', off?.off === true, JSON.stringify(off));
    }

    // ---- The bar of the lorebooks ----
    await P.ev(`${K}.layout.openDrawer('#WorldInfo'); 'ok'`); if (!await until(`document.querySelector('[data-stdesk-part="lore"]')?.shadowRoot.querySelectorAll('.list .e').length > 30`)) console.log('  lorebooks: on disk', fs.readdirSync(WORLDS).length, 'in the page', await P.ev(`(await import('/scripts/world-info.js')).world_names.length`), await P.ev(`JSON.stringify(${K}.plus.lore().now()).slice(0, 300)`));
    const bar = () => P.ev(`(t => { const c = getComputedStyle(t), b = getComputedStyle(t, '::before'), solid = x => !/^rgba\\(.*, 0\\)$|^transparent$/.test(x); return { own: solid(c.backgroundColor), behind: b.content !== 'none' && solid(b.backgroundColor) && Number(b.opacity) === 1, round: parseFloat(b.borderBottomLeftRadius) || 0 }; })(document.querySelector('[data-stdesk-part="lore"]').shadowRoot.querySelector('.top'))`);
    await P.ev(`document.querySelector('#WorldInfo').scrollTop = 0; 'ok'`); await sleep(400); const top = await bar(); await shot('lore-top', 760); check('at rest no box stands behind the bar', !top.own && !top.behind, JSON.stringify(top));
    await P.ev(`document.querySelector('[data-stdesk-part="lore"]').shadowRoot.querySelectorAll('.list .e')[25].scrollIntoView({ block: 'center' }); 'ok'`); await sleep(500); const stuck = await bar(); await shot('lore-scrolled', 760); check('over the scrolled list it is solid, with round corners', stuck.behind && stuck.round >= 8, JSON.stringify(stuck));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); for (const n of BOOKS) fs.rmSync(path.join(WORLDS, `${n}.json`), { force: true }); }
finish();
