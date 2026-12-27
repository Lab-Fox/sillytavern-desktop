// One button for the AI (page/aipanel.js, page/presets.js): the small panel with model, preset,
// temperature, what really goes to the AI, changes that aren't saved, the preset window.
//   node tests/app/aipanel.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK, PRESETS_OPEN } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const PORT = 20130, DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
let a, P, fake;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`, K = 'window.__stDesktopPageKit';
const g = id => `${id.startsWith('ai-') ? QUICK : L}.querySelector('[data-guide="${id}"]')`, menu = `${L}.querySelector('.menu')`;
const mid = e => P.ev(`(() => { const e = (${e}); if (e.closest('.ai-panel, .ai-temp, .ai-unsaved')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const click = async ([x, y], button = 'left') => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(160); };
const on = async (e, button) => click(await mid(e), button);
const esc = async () => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(160); };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const panel = () => P.ev(PRESETS_OPEN);
const openPanel = async () => { if (!await panel()) { await on(g('layout-chip-ai')); await until(PRESETS_OPEN); await sleep(450); } }, closePanel = async () => { if (await panel()) { await on(g('layout-chip-ai')); await until(`!${PRESETS_OPEN}`); await sleep(200); } };
const dot = () => P.ev(`(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`);
const oai = k => P.ev(`SillyTavern.getContext().chatCompletionSettings.${k}`);
// What the made-up AI was sent.
const send = async (what, text = 'Fine.') => { const n = fake.requests.length; fake.reply({ text }); await P.ev(`await (async () => { ${what}; })(); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(100); await sleep(400); return fake.requests[n]?.body || {}; };
const said = b => JSON.stringify((b.messages || []).map(m => m.content));
const ready = async () => { await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${K}?.parts?.presets`, 90000); await until(`!!document.querySelector('#chat .welcomePanel')`, 15000); };
const size = () => P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 800, deviceScaleFactor: 1, mobile: false });
const connect = async () => { await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`); return until(`!document.querySelector('#send_form.no-connection')`); };
const PRESET = 'AP test preset', FILE = path.join(DIR, `${PRESET}.json`), OTHER = 'AP other preset';
for (const n of [PRESET, OTHER]) fs.rmSync(path.join(DIR, `${n}.json`), { force: true });

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'aipanel', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await ready(); await size(); await openTestChat(P, 6); await sleep(500);

    // Nothing connected: AI in the strip goes straight to the connection.
    await until(`!!document.querySelector('#send_form.no-connection')`, 4000);
    await on(g('layout-open-ai')); await sleep(500);
    check('nothing connected: AI opens the Connection tab', await P.ev(`document.querySelector('#rm_api_block').classList.contains('openDrawer')`));
    await on(g('layout-open-ai')); await sleep(500);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    check('(connected to the made-up AI)', await connect());
    await P.ev(`await (async () => { const pm = SillyTavern.getContext().getPresetManager('openai'), b = structuredClone(pm.getCompletionPresetByName('Default')); Object.assign(b, { temperature: 1, openai_max_tokens: 400, stream_openai: false, chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:${PORT}/v1', custom_model: 'fake-model' }); await pm.savePreset('${OTHER}', b); await pm.savePreset('${PRESET}', b); await pm.selectPreset(pm.findPreset('${PRESET}')); })(); 'ok'`);
    await sleep(900); check('(still connected)', await until(`!document.querySelector('#send_form.no-connection')`));

    // Three places in one button
    await on(g('layout-chip-ai')); await sleep(500); check('a click on the icon opens the presets', await panel()); await shot('1-panel');
    check('with Connection and Formatting beside them', await P.ev(`[...${L}.querySelectorAll('.ptitle.left .ptab')].map(b => b.textContent.trim()).join()`) === 'Presets,Connection,Formatting');
    await on(g('layout-chip-ai')); await sleep(400); check('a second click closes it', !await panel());
    await on(`${g('layout-chip-preset')}.querySelector('.chip-text')`); await sleep(300);
    check('a click on the preset\'s name opens the list of presets', !await panel() && await P.ev(`!${W}.querySelector('.overlay').hidden`));
    await esc();
    await on(`${g('layout-chip-model')}`);
    check('a click on the model\'s name opens the models', !await panel() && await P.ev(`!${menu}.hidden && !!${menu}.querySelector('.menu-item')`));
    await esc();
    await on(g('layout-open-ai')); await sleep(500); check('AI in the strip opens the same panel', await panel()); await on(g('layout-open-ai')); await sleep(400); check('and closes it', !await panel());

    // What goes to the AI
    const b0 = await send(`SillyTavern.getContext().generate('normal')`);
    check('the preset\'s temperature goes to the AI', !!b0.messages && b0.temperature === 1, JSON.stringify([b0.temperature, b0.max_tokens]));
    // Not saved
    const limit = async v => { await openPanel(); await P.ev(`(() => { const i = document.querySelector('#openai_max_tokens'); i.value = '${v}'; jQuery(i).trigger('input'); return 'ok'; })()`); };
    check('(no dot before anything is changed)', !await dot() && !await P.ev(`!!${g('ai-save')}?.getBoundingClientRect().width`));
    await limit(555);
    check('a dot on the button, and Save in the panel', await until(`(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`, 5000) && await until(`!!${g('ai-save')}?.getBoundingClientRect().width`, 2000)); await shot('5-unsaved');
    await closePanel();
    await P.ev(`(() => { const c = SillyTavern.getContext(), i = document.querySelector('#custom_model_id'); i.value = 'fake-model-2'; jQuery(i).trigger('input'); c.eventSource.emit(c.eventTypes.CHATCOMPLETION_MODEL_CHANGED, 'fake-model-2'); return 'ok'; })()`); await sleep(1800);
    check('another model doesn\'t make it forget', await dot());
    await limit(400); await sleep(1600);
    check('the old value by hand: nothing to save, whatever the model', !await dot()); await closePanel();
    await limit(777); await until(`!!${L}.querySelector('.ai-dot')?.getBoundingClientRect().width`, 5000); await sleep(1500); await closePanel();
    await closePanel(); check('(the dot is there before the restart)', await dot());
    await P.send('Page.reload'); await sleep(2500); await ready(); await size(); await sleep(1500);
    check('after a restart: still not saved', await until(`(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`, 6000), JSON.stringify([await dot(), await oai('openai_max_tokens')]));
    await openPanel(); await on(g('ai-save')); await sleep(300);
    const saved = await (async () => { for (let i = 0; i < 50; i++) { try { if (JSON.parse(fs.readFileSync(FILE, 'utf8')).openai_max_tokens === 777) return true; } catch { /* being written */ } await sleep(100); } return false; })();
    check('Save writes it into the preset, the dot goes', saved && await until(`!${L}.querySelector('.ai-dot')?.getBoundingClientRect().width`, 5000)); await closePanel();

    // The preset window
    await on(`${g('layout-chip-preset')}.querySelector('.chip-text')`); await sleep(500);
    const w = await P.ev(`(() => { const r = ${W}, p = r.querySelector('.panel').getBoundingClientRect(), s = e => !!e && e.getBoundingClientRect().width > 3, chip = ${g('layout-chip-preset')}.getBoundingClientRect(); const all = [...r.querySelectorAll('.row .rname')].map(x => x.textContent.trim()); return { twice: all.length - new Set(all).size, rows: all.length, width: Math.round(p.width), details: s(r.querySelector('.details')), tabs: s(r.querySelector('.kind-tab')), under: p.top >= chip.bottom && p.left < chip.right && p.right > chip.left, right: Math.round(p.right), row: r.querySelector('.row.current')?.dataset.name }; })()`); await shot('6-presets');
    check('one narrow list under the button, each name once, no details, no other kinds', w.rows === 3 && !w.twice && w.width <= 420 && !w.details && !w.tabs && w.under && w.right <= 1340 && w.row === PRESET, JSON.stringify(w));
    const items = () => P.ev(`${W}.querySelector('.menu').hidden ? [] : [...${W}.querySelectorAll('.menu-item')].map(b => b.textContent.trim())`);
    const rowOf = n => `[...${W}.querySelectorAll('.row')].find(r => r.dataset.name === '${n}')`;
    await on(rowOf(OTHER)).catch(() => {}); // (a click switches, as before)
    check('a click on a preset switches to it and closes', await until(`SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName() === '${OTHER}'`, 5000) && await P.ev(`${W}.querySelector('.overlay').hidden`));
    await on(`${g('layout-chip-preset')}.querySelector('.chip-text')`); await sleep(500);
    await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (await mid(rowOf(PRESET)))[0], y: (await mid(rowOf(PRESET)))[1] }); await sleep(150);
    await on(`${rowOf(PRESET)}.querySelector('.more')`); const m1 = await items(); await shot('7-row-menu');
    check('⋯ on a row: details, compare, picture, rename, export, delete', ['Details', 'Compare with current…', 'Set picture…', 'Rename…', 'Duplicate', 'Export…', 'Delete'].every(t => m1.includes(t)), m1.join(' | '));
    await on(`[...${W}.querySelectorAll('.menu-item')].find(b => b.textContent.trim() === 'Details')`); await sleep(300); await shot('8-details');
    const d = await P.ev(`(() => { const r = ${W}, e = r.querySelector('.details').getBoundingClientRect(), p = r.querySelector('.panel').getBoundingClientRect(); return { on: e.width > 200, title: r.querySelector('.d-title').textContent, right: Math.round(p.right) }; })()`);
    check('Details stand beside the list, inside the window', d.on && d.title === PRESET && d.right <= 1340, JSON.stringify(d));
    await on(`${W}.querySelector('.top .more')`); const m3 = await items();
    check('⋯ beside the search: import, sort, new folder, hide details', ['Import…', 'Sort for me', 'New folder…', 'Hide details'].every(t => m3.includes(t)), m3.join(' | '));
    await on(`[...${W}.querySelectorAll('.menu-item')].find(b => b.textContent.trim() === 'Hide details')`); await sleep(200);
    check('and hides them again', await P.ev(`${W}.querySelector('.details').getBoundingClientRect().width`) === 0);
    await esc();

    // Off means off
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); check('SillyTavern+ off: nothing of it is left', await until(`!document.querySelector('[data-stdesk-part="layout"], [data-stdesk-part="quick"]')`));
    await P.ev(`await (async () => { const pm = SillyTavern.getContext().getPresetManager('openai'); await pm.selectPreset(pm.findPreset('Default')); for (const n of ['${PRESET}', '${OTHER}']) await pm.deletePreset(n); })().catch(() => {}); 'ok'`); await sleep(1500);
    P.close();
} finally { if (a) await a.quit(); await fake?.close(); for (const n of [PRESET, OTHER]) fs.rmSync(path.join(DIR, `${n}.json`), { force: true }); }
finish();
