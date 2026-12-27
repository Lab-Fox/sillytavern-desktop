// The second hunt (Batch 36), with a preset of 150 prompts: the prompt list in the panel (headings, filter bar, long names),
// the graph opens where one can read it, the + menu leaves the chats to the header, Ask mode answers only real clicks.
//   node tests/app/found36.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, plainClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE); process.on('exit', plainClone(CLONE));
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '', J = JSON.stringify, NAME = 'F36 test';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), clean = () => { try { fs.rmSync(path.join(DIR, `${NAME}.json`), { force: true }); } catch { /* none */ } };
clean();
let a, P;
const K = 'window.__stDesktopPageKit.parts', G = 'window.__stDesktopPageKit', C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, LIST = '#completion_prompt_manager_list';
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };

try {
    a = await launch({ name: 'found36', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false }); await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await openTestChat(P, 6); await sleep(500);
    await P.ev(`await (async () => { const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false }); o.push({ identifier: id, enabled: true }); };
        for (let k = 0; k < 9; k++) { add('h' + k, '━━ Section ' + k + ' ━━', ''); for (let i = 0; i < 16; i++) add('p' + k + '-' + i, i === 2 ? 'A long name that says exactly what this prompt does, and more' : 'Prompt ' + k + '-' + i, 'Text ' + i); }
        await p.savePreset(${J(NAME)}, b); p.selectPreset(p.findPreset(${J(NAME)})); })(); 'ok'`); await until(`${pm}.getSelectedPresetName() === ${J(NAME)}`); await sleep(1500);

    // ---- The list in the panel ----
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); check('the headings are there', await until(`document.querySelectorAll('${LIST} .stdesk-pm-section-hdr').length === 9`)); await sleep(1500); await until(`document.querySelectorAll('${LIST} .stdesk-pm-section-hdr').length === 9`); // (SillyTavern counts, and draws its list once more)
    const h = await P.ev(`(h => { const r = h.getBoundingClientRect(), kids = [...h.children].map(c => c.getBoundingClientRect()); return { high: Math.round(r.height), out: kids.filter(k => k.right > r.right + 1 || k.left < r.left - 1).length, lines: new Set(kids.map(k => Math.round((k.top + k.height / 2) / 8))).size }; })(document.querySelector('${LIST} .stdesk-pm-section-hdr'))`);
    check('a heading is one line, and everything in it', h.high < 40 && h.out === 0 && h.lines === 1, J(h));
    check('it is not said twice', await P.ev(`getComputedStyle(document.querySelector('${LIST} [data-pm-identifier="h0"]')).display`) === 'none');
    const long = await P.ev(`(e => ({ cut: e.scrollWidth > e.clientWidth, dots: getComputedStyle(e).textOverflow }))(document.querySelector('${LIST} [data-pm-identifier="p0-2"] .completion_prompt_manager_prompt_name a, ${LIST} [data-pm-identifier="p0-2"] .completion_prompt_manager_prompt_name'))`); check('a long name ends in …', long.dots === 'ellipsis', J(long));
    await P.ev(`document.querySelector('${LIST} [data-pm-identifier="p3-4"]').scrollIntoView({ block: 'center' }); 'ok'`); await sleep(400);
    const gap = await P.ev(`(() => { const b = document.querySelector('[data-stdesk-part="promptmgr-bar"], [data-stdesk-part*="promptmgr"]'), tb = [...document.querySelectorAll('[data-stdesk-part]')].map(x => x.shadowRoot?.querySelector('.tb')).find(Boolean); return tb ? getComputedStyle(tb).boxShadow : ''; })()`); check('nothing shines through above the filter', /-16px/.test(gap), gap); await shot('1-list');
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); [...document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelectorAll('.ptitle .close')].forEach(b => b.click()); 'ok'`); await sleep(400);

    // ---- The graph ----
    await P.ev(`await ${K}.prompteditor.open({ id: 'p4-5' }); await ${K}.prompteditor.setView('graph'); 'ok'`); await sleep(1500);
    const g = await P.ev(`(s => { const n = s.querySelector('[data-id="p4-5"], [data-node-id="p4-5"]')?.getBoundingClientRect(); return { px: n ? parseFloat(getComputedStyle(s.querySelector('[data-node-id="p4-5"] .node-name')).fontSize) : 0, seen: !!n && n.left > 0 && n.right < innerWidth && n.top > 0 && n.bottom < innerHeight }; })(document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot)`); check('the graph of a large preset can be read, at the prompt one came from', g.px >= 12 && g.seen, J(g)); await shot('2-graph');
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(400);

    // ---- + ----
    await P.ev(`await ${G}.chatscreen.openPlus(); 'ok'`); await sleep(400); const plus = await P.ev(`[...document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot.querySelectorAll('.pop .item')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())`); check('+: the chats are in the header, here only under More', !plus.some(t => /Start new chat|Manage chat/.test(t)) && plus.includes('More'), plus.join('|')); await shot('3-plus'); await P.ev(`${G}.chatscreen.close(); 'ok'`);

    // ---- Ask mode ----
    await P.ev(`${G}.guide.setAsk(true); window.__went = 0; document.querySelector('#send_textarea').addEventListener('click', () => { window.__went++; }, { once: true }); document.querySelector('#send_textarea').click(); 'ok'`); await sleep(200);
    const ask = await P.ev(`({ went: window.__went, bubble: !document.querySelector('#stdesk-guide-host').shadowRoot.querySelector('.bubble').hidden })`); check('Ask mode: a script\'s click goes through and asks nothing', ask.went === 1 && !ask.bubble, J(ask));
    const [x, y] = await P.ev(`(r => [r.left + 40, r.top + r.height / 2])(document.querySelector('#send_textarea').getBoundingClientRect())`); for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(300);
    check('a real one does', await P.ev(`!document.querySelector('#stdesk-guide-host').shadowRoot.querySelector('.bubble').hidden`)); await P.ev(`${G}.guide.setAsk(false); 'ok'`);
} catch (e) { check('the test ran to its end', false, e.stack?.slice(0, 600)); } finally { try { await a?.quit(); } catch { /* gone */ } clean(); }
finish();
