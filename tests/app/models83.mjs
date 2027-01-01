// The models in Extra parameters (F8 of 2027-01-01): a long list that scrolls with the wheel, is searched by typing, and takes several.
//   node tests/app/models83.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. NanoGPT is played by the page: nothing goes there.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const SET = path.join(CLONE, 'data', 'default-user', 'settings.json'), saved = fs.readFileSync(SET), SEC = path.join(CLONE, 'data', 'default-user', 'secrets.json'), hadSec = fs.existsSync(SEC) ? fs.readFileSync(SEC) : null;
{ const s = JSON.parse(saved), e = s.extension_settings; e.disabledExtensions = [...new Set([...(e.disabledExtensions || []), 'third-party/NemoPresetExt', 'third-party/preset-cards'])]; delete e.st_desktop_params; delete s.oai_settings?.additional_parameters; fs.writeFileSync(SET, JSON.stringify(s, null, 4)); }

let a, P;
const K = 'window.__stDesktopPageKit.parts', C = 'SillyTavern.getContext()', R = `document.querySelector('[data-stdesk-part="params"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="params-editor"]')`, WR = `${W}.shadowRoot`, J = JSON.stringify;
const GLM = 'z-ai/glm-5.4', G52 = 'z-ai/glm-5.2', DS = 'deepseek/deepseek-v4-pro', KIMI = 'moonshotai/kimi-k3.1-pro';
const until = async (e, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && ${C}.characters.length > 0`, 90000);
const STUB = `(() => { const f = window.fetch; window.__caught = []; const say = o => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } })); window.fetch = function (u, o) { const s = String(u?.url || u); if (/chat-completions\\/(status|generate)/.test(s) && /"chat_completion_source":"nanogpt"/.test(String(o?.body))) { if (/status/.test(s)) return say({ data: ${J([GLM, G52, DS, KIMI].map(id => ({ id, name: id })))} }); window.__caught.push(JSON.parse(o.body)); return say({ choices: [{ message: { content: 'Caught.' } }] }); } return f.apply(this, arguments); }; })()`;
const service = async () => { await P.ev(`(async () => { await (await import('/scripts/secrets.js')).writeSecret('api_key_nanogpt', 'not-a-key', 'test'); await ${C}.executeSlashCommandsWithOptions('/api nanogpt'); })(); 'ok'`); await until(`document.querySelectorAll('#model_nanogpt_select option').length >= 4 && ${C}.onlineStatus !== 'no_connection'`, 12000); await sleep(400); };
const kept = () => P.ev(`JSON.parse(JSON.stringify(${C}.extensionSettings.st_desktop_params || { sets: [] }))`);
const MANY = Array.from({ length: 600 }, (_, i) => `${['maker', 'lab', 'house'][i % 3]}${i % 7}/model-${String(i).padStart(3, '0')}`).concat(['z-ai/glm-5.4:thinking', 'z-ai/glm-4.7-flash', 'deep/a-glm-mix']);
const key = async (k, code = k, vk = 0) => { for (const t of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type: t, key: k, code, windowsVirtualKeyCode: vk }); await sleep(60); };
const keys = { down: () => key('ArrowDown', 'ArrowDown', 40), enter: () => key('Enter', 'Enter', 13), esc: () => key('Escape', 'Escape', 27), back: () => key('Backspace', 'Backspace', 8) };
const typeKeys = async text => { for (const c of text) { await P.send('Input.dispatchKeyEvent', { type: 'keyDown', text: c, key: c, unmodifiedText: c }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } await sleep(120); };
const box = s => P.ev(`(e => { const r = e?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height }; })(${WR}.querySelector(${J(s)}))`);
const click = async r => { const x = r.x + r.w / 2, y = r.y + r.h / 2; for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); await sleep(200); };
const shot = async n => { if (!SHOTS) return; const r = await box('.win'), l = await box('.models'), y = Math.min(r.y, l?.y ?? r.y), h = Math.max(r.y + r.h, l ? l.y + l.h : 0) - y; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y, width: r.w, height: h, scale: 2 } })).result.data, 'base64')); };
const list = () => P.ev(`(m => m && { rows: m.querySelectorAll('.hit').length, first: m.querySelector('.hit span')?.textContent, at: m.querySelector('.hit.at span')?.textContent || '', ticked: [...m.querySelectorAll('.hit[aria-selected="true"] span')].map(e => e.textContent), count: m.querySelector('.count').textContent, top: m.querySelector('.hits').scrollTop, more: m.querySelector('.hits').scrollHeight > m.querySelector('.hits').clientHeight + 20 })(${WR}.querySelector('.models'))`);
const ties = async () => (await kept()).sets[0].ties, field = () => P.ev(`${WR}.querySelector('.chips input').value`);

try {
    a = await launch({ name: 'models83', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready(); await P.send('Page.enable'); await P.ev(`${STUB}; 'ok'`);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await openTestChat(P, 4); await service();
    await P.ev(`(s => { for (const m of ${J(MANY)}) s.append(new Option(m, m)); $(s).val(${J(GLM)}).trigger('change'); return 'ok'; })(document.querySelector('#model_nanogpt_select'))`); await sleep(400);
    await P.ev(`${K}.layout.openDrawer('#rm_api_block'); 'ok'`); await until(`!!document.querySelector('[data-stdesk-part="params"]')?.offsetParent`); await sleep(400);
    await P.ev(`(s => { s.value = 'new'; s.dispatchEvent(new Event('change')); return 'ok'; })(${R}.querySelector('select'))`); await until(`!!${W}`); await sleep(300);

    await click(await box('.chips input')); await typeKeys('glm'); check('the keys reach the field', await field() === 'glm', await field());
    let l = await list(); check('typing shows what fits, the closest first', l && l.rows >= 4 && l.rows < 20 && /^glm/.test(l.first) && l.at === l.first, J(l)); await shot('search');
    if (l) {
    for (let i = 0; i < 3; i++) await keys.back(); l = await list(); check('nothing typed: all of them', l.rows > 600 && /^\d+ models$/.test(l.count) && l.more, J(l));
    const b = await box('.models .hits'), chat = await P.ev(`document.querySelector('#chat').scrollTop`);
    for (let i = 0; i < 6; i++) { await P.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: b.x + 60, y: b.y + 60, deltaX: 0, deltaY: 400 }); await sleep(60); } await sleep(300);
    l = await list(); check('the wheel scrolls the list, and only that', l.top > 1000 && await P.ev(`document.querySelector('#chat').scrollTop`) === chat, J([l.top])); await shot('scrolled');
    const seen = await P.ev(`(m => { const b = m.getBoundingClientRect(), i = [...m.querySelectorAll('.hit')].findIndex(e => e.getBoundingClientRect().top > b.top + 40); return [i, i + 2].map(n => { const e = m.querySelectorAll('.hit')[n], r = e.getBoundingClientRect(); return { id: e.title, x: r.x, y: r.y, w: r.width, h: r.height }; }); })(${WR}.querySelector('.models .hits'))`), top = l.top;
    for (const s of seen) await click(s); l = await list(); check('two clicks: two models, the list stays open and where it was', J((await ties()).slice(1)) === J(seen.map(s => ({ is: s.id }))) && l && Math.abs(l.top - top) < 3 && l.ticked.length === 3, J([await ties(), l]));
    await click(seen[0]); check('clicked again: taken away', J((await ties()).slice(1)) === J([{ is: seen[1].id }]));
    await click(await box('.chips .chip:nth-of-type(2) button')); check('the × of a chip too', (await ties()).length === 1, J(await ties()));

    // ---- keys ----
    if (!await list()) await click(await box('.chips input')); await typeKeys('model 59'); l = await list(); check('words in any order, and how many of how many', l.rows === 16, J(l)); await keys.down(); await keys.down(); const want = (await list()).at; await keys.enter();
    check('arrows and Enter take one, what is typed stays', (await ties()).some(t => t.is?.endsWith('/' + want)) && await field() === 'model 59', J([want, await ties()]));
    for (let i = 0; i < 8; i++) await keys.back(); await typeKeys('zzz'); l = await list(); check('nothing fits: it says so', l.rows === 0 && l.count === 'No model with “zzz”', J(l)); await keys.enter(); check('and Enter adds nothing', (await ties()).length === 2);
    for (let i = 0; i < 3; i++) await keys.back(); await typeKeys('glm-'); l = await list(); check('all that begin like this can be chosen', await P.ev(`/^all that begin with glm-/.test(${WR}.querySelector('.hit.from')?.textContent)`)); await keys.enter(); check('Enter after "glm-": just that', J((await ties()).at(-1)) === J({ from: 'glm-' }) && await field() === '', J(await ties()));
    await keys.back(); check('Backspace in the empty field: the last one goes', (await ties()).length === 2, J(await ties()));
    await typeKeys('glm'); await keys.esc(); check('Esc closes the list, not the window', !await list() && await P.ev(`!!${W}`)); await click(await box('.out')); await sleep(400); check('a search that was left is no choice', (await ties()).length === 2 && await field() === '', J(await ties()));
    // ---- small windows ----
    await P.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 520, deviceScaleFactor: 1, mobile: false }); await sleep(300); await click(await box('.chips input')); const m = await box('.models'); check('a small window: the list stays inside', m && m.x >= 0 && m.x + m.w <= 420 && m.y >= 0 && m.y + m.h <= 520 && m.h >= 120, J(m)); await shot('small');
    }
} catch (e) { check('test ran to the end without an exception', false, String(e.stack || e).slice(0, 600)); } finally { try { await a?.quit(); } catch { /* closed */ } fs.writeFileSync(SET, saved); if (hadSec) fs.writeFileSync(SEC, hadSec); else fs.rmSync(SEC, { force: true }); }
finish();
