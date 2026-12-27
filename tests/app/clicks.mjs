// How many clicks do the everyday jobs take? Real clicks with the mouse, counted; each job
// must be done after them. The numbers only ever go down.
//   node tests/app/clicks.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, addProfile, addPeople, removePeople } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
for (const d of ['characters', 'chats']) for (const f of fs.readdirSync(path.join(CLONE, 'data', 'default-user', d))) if (/^CK (One|Two)/.test(f)) fs.rmSync(path.join(CLONE, 'data', 'default-user', d, f), { recursive: true });
const PORT = 20146, PRESET = 'CK clicks preset', START = 'CK clicks start', DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null; // (the made-up address must not stay for the next suite)
const clean = () => { for (const n of [PRESET, START]) fs.rmSync(path.join(DIR, `${n}.json`), { force: true }); };
clean();
let a, P, fake, made = [], clicks = 0;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const part = id => `document.querySelector('[data-stdesk-part="${id}"]').shadowRoot`, C = 'SillyTavern.getContext()';
const L = part('layout'), R = part('people'), S = part('chatscreen'), W = part('presets'), g = id => `${L}.querySelector('[data-guide="${id}"]')`;
const click = async e => {
    if (!await until(`(e => !!e && e.getBoundingClientRect().width > 3)(${e})`)) throw new Error(`Not there: ${e.slice(-90)}`);
    const [x, y] = await P.ev(`(() => { const e = (${e}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    clicks++; await sleep(350);
};
const job = async (name, most, done, ...steps) => {
    clicks = 0; let why = '';
    try { for (const s of steps) await (typeof s === 'string' ? click(s) : s()); } catch (e) { why = e.message; }
    const ok = !why && await until(done);
    check(`${name}: ${most} click${most === 1 ? '' : 's'}`, ok && clicks <= most, `${clicks} clicks, ${ok ? 'done' : `not done ${why}`}`);
    await sleep(400);
};
const person = n => `[...${R}.querySelectorAll('.person')].find(e => e.querySelector('.name').textContent === '${n}')?.querySelector('.open')`;
const item = t => `[...${S}.querySelectorAll('.item')].find(e => e.textContent.trim() === '${t}')`;
const strip = g('layout-open-characters'), listOpen = `document.querySelector('#right-nav-panel').classList.contains('openDrawer')`, who = n => `${C}.characters[${C}.characterId]?.name === '${n}'`;

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'clicks', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${L} && !!${R} && !!${W}`, 60000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 800, deviceScaleFactor: 1, mobile: false });
    await P.ev(`localStorage.setItem('stdesk-people.mode', 'list'); 'ok'`); await P.send('Page.reload'); await sleep(2500); // (our list of characters: SillyTavern's own is the usual one since Batch 43)
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${L} && !!${R} && !!${W}`, 60000);
    made = await addPeople(P, CLONE, [{ name: 'CK One', chats: [{ file: 'First', ago: 5, say: ['Hello.', 'Hi.', 'A lantern hangs there.'] }] }, { name: 'CK Two', chats: [{ file: 'Second', ago: 9, say: ['Good evening.'] }] }]);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    await P.ev(`await (async () => { const p = ${C}.getPresetManager('openai'); for (const n of ['${PRESET}', '${START}']) await p.savePreset(n, { ...structuredClone(p.getCompletionPresetByName('Default')), openai_max_tokens: 400, stream_openai: false, chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:${PORT}/v1', custom_model: 'fake-model' }); p.selectPreset(p.findPreset('${START}')); })(); 'ok'`);
    await sleep(1200);
    if (await P.ev(listOpen)) { await click(strip); await until(`!${listOpen}`); }

    await job('Open a character', 2, who('CK One'), strip, person('CK One'));
    if (!await P.ev(listOpen)) await click(strip);
    await job('another one with the list open', 1, who('CK Two'), person('CK Two'));
    await job('back', 1, who('CK One'), person('CK One'));
    await until(`${C}.chat.length === 3`);
    fake.reply({ text: 'Another made-up answer.' });
    if (await P.ev(listOpen)) { await click(strip); await until(`!${listOpen}`); }
    await job('Write the last reply again', 1, `/Another made-up/.test(${C}.chat.at(-1).mes) && document.body.dataset.generating !== 'true'`, `document.querySelector('#chat .last_mes .swipe_right')`);
    await job('Delete a message', 2, `${C}.chat.length === 2 && !!${S}.querySelector('.undo button')`, `document.querySelector('#chat .last_mes .extraMesButtonsHint')`, item('Delete'));
    await job('and undo it', 1, `${C}.chat.length === 3 && document.querySelectorAll('#chat .mes').length === 3`, `${S}.querySelector('.undo button')`);
    const row = `[...${W}.querySelectorAll('.list [data-name]')].find(e => e.dataset.name === '${PRESET}')`;
    await job('Another preset', 2, `${C}.getPresetManager('openai').getSelectedPresetName() === '${PRESET}'`, `${g('layout-chip-preset')}.querySelector('.chip-text')`, row);
    await P.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 'ok'`); await sleep(400);
    await job('The models', 1, `!${L}.querySelector('.menu').hidden && !!${L}.querySelector('.menu .menu-item')`, g('layout-chip-model'));
    await P.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 'ok'`); await sleep(400);
    // (Batch 51: one click to the preset, SillyTavern's own field and list are right there)
    await job('Longer replies (and a number)', 2, `Number(${C}.chatCompletionSettings.openai_max_tokens) === 900`, g('layout-chip-ai'), `document.querySelector('#openai_max_tokens')`, async () => { await P.ev(`document.querySelector('#openai_max_tokens').select(); 'ok'`); await P.send('Input.insertText', { text: '900' }); await sleep(200); });
    await job('Edit the prompts', 1, `window.__stDesktopPageKit.parts.prompteditor.getState().open`, `document.querySelector('[data-stdesk-part="promptmgr-bar"]').shadowRoot.querySelector('button:has(.fa-pen)')`);
    await P.ev(`window.__stDesktopPageKit.parts.prompteditor.close(); ${g('layout-chip-ai')}.click(); 'ok'`); await sleep(500);
    await job('Find something', 1, `(s => /^(INPUT)$/.test(s?.activeElement?.tagName || ''))(${part('plus')})`, g('layout-find'));
    await P.ev(`window.__stDesktopPageKit.parts.plus.closeFind(); 'ok'`); await sleep(300);
    const old = await P.ev(`${C}.getCurrentChatId()`);
    await job('A new chat', 2, `${C}.getCurrentChatId() !== ${JSON.stringify(old)} && ${C}.chat.length === 1`, strip, `${R}.querySelector('.new .open')`);
} catch (e) { check('(no crash)', false, e.stack); } finally {
    if (made.length) await removePeople(P, made).catch(() => {});
    P?.close(); if (a) await a.quit(); await fake?.close(); clean(); if (own) fs.writeFileSync(OWN, own);
}
finish();
