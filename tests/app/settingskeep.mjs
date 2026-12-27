// Presets that use {{setvar}} without our lines ("Add settings from this preset"), and a new version of a preset that
// keeps one's own values: page/aipanel.js, page/presets.js, shared/presetsettings.js.
//   node tests/app/settingskeep.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK, PRESETS_OPEN } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const PORT = 20135, DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
let a, P, fake;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, K = 'window.__stDesktopPageKit', C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`;
const g = id => `${id.startsWith('ai-') ? QUICK : L}.querySelector('[data-guide="${id}"]')`, menu = `${L}.querySelector('.menu')`;
const click = async ([x, y]) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(180); };
const on = async e => click(await P.ev(`(() => { const e = (${e}); if (e.closest('.ai-panel, [data-stdesk-part]') && !e.closest('.menu')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], ArrowDown: [40] };
const key = async k => { await P.send('Input.dispatchKeyEvent', { type: KEYS[k][1] ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: KEYS[k][0], ...(KEYS[k][1] ? { text: KEYS[k][1] } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k][0] }); await sleep(180); };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const isPanel = () => P.ev(PRESETS_OPEN);
const openPanel = async () => { if (!await isPanel()) { await on(g('layout-chip-ai')); await until(PRESETS_OPEN); await sleep(450); } };
const closePanel = async () => { if (await isPanel()) { await on(g('layout-chip-ai')); await until(`!${PRESETS_OPEN}`); await sleep(200); } };
const rowOf = label => `[...${QUICK}.querySelectorAll('.ai-settings .ai-setting')].find(r => r.firstChild.textContent === ${JSON.stringify(label)})`, ctl = label => `${rowOf(label)}.querySelector('[data-guide="ai-setting"]')`;
const rows = () => P.ev(`[...${QUICK}.querySelectorAll('.ai-settings .ai-setting')].map(r => { const c = r.control; return [r.firstChild.textContent, c.tagName.toLowerCase(), c.getAttribute('role') === 'switch' ? c.getAttribute('aria-checked') : c.value].join('|'); })`);
const DOT = `(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`;
const text = id => P.ev(`${C}.chatCompletionSettings.prompts.find(p => p.identifier === '${id}')?.content`);
const type = async (label, v) => { await openPanel(); await on(ctl(label)); await P.ev(`${ctl(label)}.select(); 'ok'`); await P.send('Input.insertText', { text: v }); await sleep(60); };
const send = async () => { const n = fake.requests.length; fake.reply({ text: 'Fine.' }); await P.ev(`await ${C}.generate('regenerate'); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(100); await sleep(400); return (fake.requests[n]?.body?.messages || []).map(m => m.content); };
const use = async n => { await P.ev(`(() => { const p = ${pm}; p.selectPreset(p.findPreset('${n}')); return 'ok'; })()`); await sleep(1300); };
const size = () => P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 800, deviceScaleFactor: 1, mobile: false });
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !!${K}?.ai && !!${K}.parts?.presets && ${C}.characters.length > 0 && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('.menu') && !document.querySelector('.splash-screen')`, 60000);

const val = label => P.ev(`${ctl(label)}.value`);
const V1 = 'SK test 1.0', V2 = 'SK test 2.0', V3 = 'SK test 3.0', PLAIN = 'SK plain';
const OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^SK (test|plain)/.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();
// A preset as many are: a prompt that empties variables, others that fill them. No line of ours.
const PROMPTS = v => [['sk-init', 'Init', '{{setvar::tense::}}{{setvar::cot::}}{{setvar::len::' + (v === 1 ? 300 : 350) + '}}{{trim}}', true], ['sk-past', '<b>Past</b>', '{{setvar::tense::past tense}}', true], ['sk-now', 'Present', '{{setvar::tense::present tense}}', false], ['sk-think', 'Think', '{{setvar::cot::Think first.}}', false],
    ['sk-pov1', 'First person', '{{setvar::pov::I}}', false], ['sk-pov3', 'Third person', '{{setvar::pov::they}}', false],
    ['sk-use', 'Rules v' + v, 'Write in {{getvar::tense}}, {{getvar::len}} words. {{getvar::cot}} POV:{{getvar::pov}}.', true]];
const body = v => ({ temperature: 1, openai_max_tokens: 400, stream_openai: false, chat_completion_source: 'custom', custom_model: 'fake-model', prompts: [...PROMPTS(v).map(([identifier, name, content]) => ({ identifier, name, role: 'system', content, system_prompt: false, marker: false })), { identifier: 'main', name: 'Main Prompt', role: 'system', content: 'Main.', system_prompt: true }, { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true }],
    prompt_order: [{ character_id: 100001, order: [...PROMPTS(v).map(([identifier, , , enabled]) => ({ identifier, enabled })), { identifier: 'main', enabled: true }, { identifier: 'chatHistory', enabled: true }] }] });
const offered = () => P.ev(`[...${QUICK}.querySelectorAll('.ai-offer')].filter(l => !l.hidden && !l.flips).map(l => [l.querySelector('span').textContent, l.querySelector('small').textContent, l.querySelector('input').checked].join('|'))`);
const tick = label => on(`[...${QUICK}.querySelectorAll('.ai-offer')].filter(l => !l.flips).find(l => l.querySelector('span').textContent === '${label}')`);
const line = id => P.ev(`(b => b && b.getBoundingClientRect().height > 5 ? b.textContent : '')(${g(id)})`);
const rule = async () => (await send()).find(c => /POV:/.test(c))?.replace(/\s+/g, ' ');
const inOrder = () => P.ev(`(await import('/scripts/openai.js')).promptManager.getPromptOrderForCharacter({ id: 100001 }).filter(e => e.enabled && /^sk-/.test(e.identifier)).map(e => e.identifier).join()`);
const raw = (name, v) => P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(JSON.stringify(body(v)))}], '${name}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);
const chosen = () => P.ev(`${pm}.getSelectedPresetName()`);
const connect = async () => { await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`); await until(`!document.querySelector('#send_form.no-connection')`); };
const back = async n => { await use(n); await P.ev(`(() => { const c = ${C}.chatCompletionSettings; c.custom_url = 'http://127.0.0.1:${PORT}/v1'; c.chat_completion_source = 'custom'; c.custom_model = 'fake-model'; return 'ok'; })()`); };

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'settingskeep', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await ready(); await size(); await P.ev(`${K}.parts.presets.updates = () => ''; 'ok'`); /* as with the preset window switched off: it would offer the update instead (tests/app/presetupdate.mjs) */ await openTestChat(P, 4); await sleep(500);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    check('(connected to the made-up AI)', await until(`!document.querySelector('#send_form.no-connection')`));
    await P.ev(`await (async () => { const p = ${pm}; await p.savePreset('${PLAIN}', structuredClone(p.getCompletionPresetByName('Default'))); await p.savePreset('${V1}', ${JSON.stringify(body(1))}); })(); 'ok'`);
    await use(PLAIN); await openPanel(); await sleep(300);
    check('a preset without variables: nothing there', await P.ev(`!${QUICK}.querySelector('.ai-settings .ai-setting')`)); await closePanel();

    // Settings out of a preset that has none
    await back(V1); await openPanel(); await sleep(300); await shot('1-line');
    check('a preset with variables: one quiet line, nothing else', await line('ai-setting-add') === '+ Add' && (await rows()).length === 0 && await P.ev(`${g('ai-quick-fold')}.getAttribute('aria-expanded')`) === 'false');
    // (a test chat may still remember variables of the last run)
    await P.ev(`(() => { const v = ${C}.chatMetadata.variables || {}; for (const k in v) delete v[k]; return 'ok'; })()`);
    const before = await rule(); await openPanel(); await sleep(200); await on(g('ai-setting-add')); await shot('2-list');
    check('the list: choices first, nothing ticked', JSON.stringify(await offered()) === JSON.stringify(['Tense|2 choices|false', 'Pov|2 choices|false', 'Cot|On / off|false', 'Len|300|false']), JSON.stringify(await offered()));
    check('it fits, and names are text', await P.ev(`(() => { const m = ${QUICK}.querySelector('.ai-add'), r = m.getBoundingClientRect(); return r.right <= innerWidth && m.scrollWidth <= m.clientWidth + 1 && !m.querySelector('b'); })()`));
    for (const l of ['Tense', 'Pov', 'Cot', 'Len']) await tick(l);
    // (SillyTavern says a second later that it saved: the list has to live through that)
    await sleep(2500); check('a while after ticking the list is still there', (await offered()).every(o => o.endsWith('true')) && (await offered()).length === 4);
    await on(g('ai-offer-done')); await sleep(300); await shot('3-panel');
    const now = await rows();
    check('they are in the panel, with what is on now', JSON.stringify(now) === JSON.stringify(['Pov|select|', 'Tense|select|sk-past', 'Cot|button|false', 'Len|input|300']) || JSON.stringify([...now].sort()) === JSON.stringify(['Cot|button|false', 'Len|input|300', 'Pov|select|', 'Tense|select|sk-past']), JSON.stringify(now));
    check('the names of the prompts are the choices', await P.ev(`[...${ctl('Tense')}.options].map(o => o.textContent).join()`) === 'None,<b>Past</b>,Present');
    check('and the preset is not saved', await until(DOT, 4000));
    await closePanel(); const same = await rule();
    check('the AI gets exactly what it got before', !!before && same === before, JSON.stringify([before, same]));

    // Choosing switches prompts
    const pick = (label, v) => P.ev(`(() => { const s = ${ctl(label)}; s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await openPanel(); await pick('Tense', 'sk-now'); await pick('Pov', 'sk-pov3'); await on(ctl('Cot')); await type('Len', '700'); await key('Enter'); await sleep(300);
    check('a choice switches its prompts, the others off', await inOrder() === 'sk-init,sk-now,sk-think,sk-pov3,sk-use', await inOrder());
    check('SillyTavern\'s own list shows it', await until(`!!document.querySelector('[data-pm-identifier="sk-now"]:not(.completion_prompt_manager_prompt_disabled)') && !!document.querySelector('[data-pm-identifier="sk-past"].completion_prompt_manager_prompt_disabled')`, 5000));
    await closePanel(); const r2 = await rule(); check('and the AI gets it', r2 === 'Write in present tense, 700 words. Think first. POV:they.', r2);
    await openPanel(); await pick('Pov', ''); await closePanel(); const r3 = await rule();
    check('None: nothing of the last reply stays (the line that empties it was missing)', r3 === 'Write in present tense, 700 words. Think first. POV:.', r3);
    await P.ev(`(async () => { const m = (await import('/scripts/openai.js')).promptManager; m.getPromptOrderForCharacter(m.activeCharacter).find(e => e.identifier === 'sk-past').enabled = true; await m.saveServiceSettings(); return 'ok'; })()`); await sleep(300); await openPanel();
    check('two are on: it says so', await val('Tense') === '\n' && await P.ev(`${ctl('Tense')}.selectedOptions[0].textContent`) === 'Several'); await pick('Tense', 'sk-now'); await sleep(200); check('and one choice puts it right', await val('Tense') === 'sk-now' && !/sk-past/.test(await inOrder()));
    await pick('Pov', 'sk-pov3'); await on(g('ai-save')); check('saved with the preset', await until(`!(${DOT})`, 9000) && /@setting Tense \| prompts/.test(fs.readFileSync(path.join(DIR, V1 + '.json'), 'utf8'))); await closePanel();

    // A new version under a new name, through SillyTavern's own import
    await raw(V2, 2); await until(`${pm}.getSelectedPresetName() === '${V2}'`); await sleep(1500); await back(V2); await openPanel(); await sleep(300); await shot('4-new-version');
    check('a new version: the panel offers my settings', await line('ai-setting-before') === 'Use my settings from ' + V1 && (await rows()).length === 0, await line('ai-setting-before'));
    await on(g('ai-setting-before')); await sleep(500); await shot('5-taken-over');
    check('one click: all of them are there', JSON.stringify((await rows()).sort()) === JSON.stringify(['Cot|button|true', 'Len|input|700', 'Pov|select|sk-pov3', 'Tense|select|sk-now']) && await line('ai-setting-before') === '', JSON.stringify(await rows()));
    await closePanel(); const r4 = await rule(); check('and the AI gets them', r4 === 'Write in present tense, 700 words. Think first. POV:they.', r4);
    await openPanel(); await on(g('ai-save')); await until(`!(${DOT})`, 9000); await closePanel();

    // Over the same name, through SillyTavern's own import
    await raw(V2, 3); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`);
    check('over the same name: it says what stays', await until(`/Tense: Present/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join())`, 6000)); await sleep(1500); await openPanel(); await sleep(200);
    const kept = await rows(), v3 = fs.readFileSync(path.join(DIR, V2 + '.json'), 'utf8');
    check('and it is the new version with my values, saved', JSON.stringify([...kept].sort()) === JSON.stringify(['Cot|button|true', 'Len|input|700', 'Pov|select|sk-pov3', 'Tense|select|sk-now']) && /Rules v3/.test(v3) && /setvar::len::700/.test(v3), JSON.stringify(kept)); await closePanel();

    // SillyTavern+'s import window
    const dialog = async (v, ticked) => {
        await P.ev(`(() => { window.skDone = false; ${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); setTimeout(() => ${K}.parts.presets.openImportDialog(new File([${JSON.stringify(JSON.stringify(body(v)))}], '${V3}.json', { type: 'application/json' })).finally(() => { window.skDone = true; }), 400); return 'ok'; })()`);
        const W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`, R = `[...${W}.querySelectorAll('.pkg-chk')].find(r => /Keep my settings/.test(r.textContent))`;
        await until(`!!${R}`); await P.ev(`(() => { const r = ${W}.querySelector('.up-one input[value=new]'), i = ${W}.querySelector('.pkg-meta input'); r?.click(); i.value = '${V3}'; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`); await sleep(300); const said = await P.ev(`(r => r.hidden ? '' : r.title)(${R})`); if (ticked) await shot('6-import');
        const byItself = await P.ev(`${R}.querySelector('input').checked`); if (byItself !== ticked) await P.ev(`${R}.querySelector('input').click(); 'ok'`);
        await P.ev(`${W}.querySelector('.dlg-btn.primary').click(); 'ok'`); await until('window.skDone === true', 12000); await sleep(600);
        return { said, byItself, text: fs.readFileSync(path.join(DIR, V3 + '.json'), 'utf8') };
    };
    const d1 = await dialog(4, false);
    check('another name: not ticked by itself', d1.byItself === false);
    check('the import window says what would stay', d1.said.startsWith('from ' + V2 + ': ') && /Len: 700/.test(d1.said), d1.said);
    check('not ticked: the new version as it is', /setvar::len::350/.test(d1.text) && !/@setting/.test(d1.text));
    const plain = await P.ev(`${K}.ai.keep('${V3}', ${JSON.stringify(body(5))})`); check('the same name without any of my settings: nothing is taken from an older one', plain === null, JSON.stringify(plain));
    await P.ev(`await ${pm}.deletePreset('${V3}'); 'ok'`); await sleep(800);
    const d2 = await dialog(4, true); check('ticked: with my values', /setvar::len::700/.test(d2.text) && /@setting Tense \| prompts/.test(d2.text) && JSON.parse(d2.text).prompt_order[0].order.find(e => e.identifier === 'sk-now').enabled === true);
    const d3 = await dialog(6, true); check('again over the same name: ticked by itself, and they stay', d3.byItself === true && /setvar::len::700/.test(d3.text) && /Rules v6/.test(d3.text), JSON.stringify([d3.byItself, d3.said]));
    await key('Escape'); await key('Escape');

    // Taken out again
    await back(V2); await openPanel(); await sleep(300); await on(g('ai-setting-add')); await sleep(200);
    check('the list knows what is shown', (await offered()).every(o => o.endsWith('true')) && (await offered()).length === 4, JSON.stringify(await offered()));
    await tick('Len'); await key('Escape'); await sleep(300);
    check('Escape closes it, and what was unticked is out', !await isPanel() && !/@setting Len/.test(await text('sk-init')) && /\{\{setvar::len::700\}\}/.test(await text('sk-init')) && /@setting Tense/.test(await text('sk-init')));
    await openPanel(); check('the panel is itself again', (await rows()).length === 3); await closePanel();
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1200)); for (const n of ['${V1}', '${V2}', '${V3}', '${PLAIN}']) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1500)); })().catch(() => {}); 'ok'`);
    P.close();
} catch (e) {
    await shot('stopped').catch(() => {});
    const on = await P?.ev(`JSON.stringify([...document.querySelectorAll('dialog[open], .toast')].map(e => e.innerText.slice(0, 160)))`).catch(() => '');
    check('test ran to the end without an exception', false, `${on} ${String(e.stack || e).slice(0, 700)}`);
} finally { if (a) await a.quit(); await fake?.close(); clean(); if (own) fs.writeFileSync(OWN, own); }
finish();
