// Batch 62: opening or closing a section of the prompt list leaves the panel where it is (Fox, F8 of 2026-12-30 14:32), for the
// app's own sections and those made of divider prompts, by mouse and by key.
//   node tests/app/sections62.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up preset and chat; the test copy is put back.
import fs from 'fs'; import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';
if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '', J = JSON.stringify, NAME = 'S62 test', FILE = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings', `${NAME}.json`);
skipWelcome(CLONE); const keep = keepClone(CLONE), clean = () => fs.rmSync(FILE, { force: true }); clean(); let a, P;
const E = 'window.__stDesktopPageKit.parts.prompteditor', C = 'SillyTavern.getContext()', sh = p => `document.querySelector('[data-stdesk-part="${p}"]')?.shadowRoot`, PL = sh('promptlist'), L = sh('layout');
const until = async (e, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await P.ev(e).catch(() => 0)) return true; return false; };
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });
// Everything that scrolls around the list, and where the section's line stands on the screen
const SEC = i => `${PL}.querySelectorAll('.sec')[${i}]`;
const look = i => P.ev(`(() => { const s = ${SEC(i)}, boxes = []; for (let e = s; e; e = e.assignedSlot || e.parentElement || e.getRootNode().host) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll|hidden/.test(getComputedStyle(e).overflowY)) boxes.push(Math.round(e.scrollTop)); return { y: Math.round(s.getBoundingClientRect().top), boxes, open: s.querySelector('.fold').getAttribute('aria-expanded'), rows: ${PL}.querySelectorAll('.row').length }; })()`);
try {
    a = await launch({ name: 'sections62', settings: { ...TEST_SETTINGS, plus: true } }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    await until(`!!${E}?.isOn?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000); await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false }); await P.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await openTestChat(P, 6); await P.ev(`document.body.classList.add('reduced-motion'); 'ok'`); await sleep(500);
    await P.ev(`await (async () => { const pm = ${C}.getPresetManager('openai'), b = structuredClone(pm.getCompletionPresetByName('Default')), mk = (identifier, name) => ({ identifier, name, content: identifier.startsWith('d') ? '' : 'Text of ' + name, role: 'system', system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 });
        const add = [...Array.from({ length: 8 }, (_, i) => mk('a' + i, 'First ' + i)), mk('d1', '=== Divided ==='), ...Array.from({ length: 6 }, (_, i) => mk('b' + i, 'Second ' + i)), mk('d2', '=== Rest ==='), ...Array.from({ length: 14 }, (_, i) => mk('c' + i, 'Third ' + i))];
        b.prompts.push(...add); for (const o of b.prompt_order) o.order.push(...add.map(p => ({ identifier: p.identifier, enabled: true }))); b.extensions = {}; await pm.savePreset(${J(NAME)}, b); pm.selectPreset(pm.findPreset(${J(NAME)})); })(); 'ok'`); await sleep(1500);
    await P.ev(`${L}.querySelector('[data-guide="layout-chip-ai"]').click(); 'ok'`); await until(`!!${PL}.querySelector('.row[data-id="c9"]')`); await sleep(900);
    // An own section of four prompts
    for (const [i, id] of ['a2', 'a3', 'a4', 'a5'].entries()) await P.ev(`${PL}.querySelector('.row[data-id="${id}"] .name').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ctrlKey: true })); 'ok'`).then(() => sleep(i ? 80 : 160));
    await P.ev(`[...${PL}.querySelectorAll('[data-guide="ui-plus-pe-many"]')].find(b => b.textContent.trim() === 'Section').click(); 'ok'`); await sleep(500); await P.ev(`${PL}.activeElement?.blur(); 'ok'`); await sleep(500);
    const names = await P.ev(`[...${PL}.querySelectorAll('.sec')].map(s => s.textContent.trim())`); check('an own section and two of divider prompts', names.length === 3, J(names));
    for (const [i, what] of [[0, 'own section'], [1, 'section of a divider prompt']]) for (const how of ['mouse', 'key']) {
        await P.ev(`${SEC(i)}.scrollIntoView({ block: 'center' }); 'ok'`); await sleep(300); 
        for (const step of ['closed', 'opened', 'closed again', 'opened again']) {
            const was = await look(i);
            if (how === 'mouse') { const [x, y] = await P.ev(`(r => [r.left + 60, r.top + r.height / 2])(${SEC(i)}.querySelector('.fold').getBoundingClientRect())`); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); }
            else { await P.ev(`${SEC(i)}.querySelector('.fold').focus({ preventScroll: true }); 'ok'`); await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); }
            await sleep(500); const now = await look(i);
            check(`${what}, ${how}: ${step}, and its line stays where it is`, now.open !== was.open && Math.abs(now.y - was.y) <= 2, J([was, now]));
            if (SHOTS && step === 'opened') { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${i}-${how}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: 60, y: 0, width: 420, height: 900, scale: 1 } })).result.data, 'base64')); }
        }
        check(`${what}, ${how}: the focus stays on it`, how !== 'key' || await P.ev(`${PL}.activeElement?.closest('.sec') === ${SEC(i)}`));
    }
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { clean(); keep?.(); if (a) await a.quit().catch(() => {}); }
finish();
