// One's own regexes and a new version of the preset (R3): page/aipanel.js, page/presets.js, rules in shared/promptregex.js.
//   node tests/app/regexkeep.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK, PRESETS_OPEN } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^RK /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();
const V1 = 'RK mood 1.0', V2 = 'RK mood 2.0', V3 = 'RK mood 3.0', COPY = 'RK my copy', LAST = 'RK mood final';

let a, P;
const READY = `!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.ai && !!window.__stDesktopPageKit?.parts?.prompteditor?.isOn?.() && !!window.__stDesktopPageKit?.parts?.presets && SillyTavern.getContext().characters.length > 0`;
const K = 'window.__stDesktopPageKit', C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`, G = `(await import('/scripts/extensions/regex/engine.js'))`;
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const on = async e => { await until(`!!(${e})`, 4000); const [x, y] = await P.ev(`(e => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${e})`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(180); };
const escape = async () => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(180); };
const g = id => `${id.startsWith('ai-') ? QUICK : L}.querySelector('[data-guide="${id}"]')`, isPanel = () => P.ev(PRESETS_OPEN);
const openPanel = async () => { if (!await isPanel()) await on(g('layout-chip-ai')); await sleep(700); }, closePanel = async () => { if (await isPanel()) await on(g('layout-chip-ai')); await sleep(400); };
const line = id => P.ev(`(b => b && b.getBoundingClientRect().height > 5 ? b.textContent : '')(${g(id)})`);
const live = () => P.ev(`(${S}.extensions?.regex_scripts || []).map(r => (r.disabled ? '-' : '') + r.scriptName).join('|')`), links = () => P.ev(`JSON.parse(JSON.stringify(${S}.extensions?.st_desktop_regex?.links || {}))`);
const file = name => JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8')), inFile = name => (file(name).extensions?.regex_scripts || []).map(r => (r.disabled ? '-' : '') + r.scriptName).join('|');
const chosen = () => P.ev(`${pm}.getSelectedPresetName()`), base = name => P.ev(`Object.keys((await window.__stDesktopPlus.came('all')).presets[${JSON.stringify(name)}]?.rx || {}).length`);
// SillyTavern asks whether a new preset's regexes may run
const allowIt = async () => { if (await until(`!!document.querySelector('dialog[open] .popup-button-ok')`, 2500)) await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); await sleep(900); };
const use = async n => { await P.ev(`(() => { const p = ${pm}; p.selectPreset(p.findPreset('${n}')); return 'ok'; })()`); await allowIt(); await sleep(600); };
// SillyTavern's own button for the preset in use, and its question
const press = async (what, words) => { await P.ev(`document.querySelector('${what === 'delete' ? '#delete_oai_preset' : '[data-preset-manager-rename="openai"]'}').click(); 'ok'`); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); if (words) await P.ev(`(i => { i.value = ${JSON.stringify(words)}; })(document.querySelector('dialog[open] .popup-input')); 'ok'`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); };
const re = (id, scriptName, findRegex, replaceString, more = {}) => ({ id, scriptName, findRegex, replaceString, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
const body = v => ({ temperature: v === 9 ? 0.3 : 1, stream_openai: false, prompts: [['rk-status', 'Status', `Version ${v}. End every reply with <status>mood</status>. Keep the <status> short.`], ['rk-mood', 'Mood', 'Add <mood>…</mood> to it.']].map(([identifier, name, content]) => ({ identifier, name, role: 'system', content, system_prompt: false, marker: false })).concat([{ identifier: 'main', name: 'Main Prompt', role: 'system', content: 'You are {{char}}.', system_prompt: true }, { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true }]),
    prompt_order: [{ character_id: 100001, order: ['main', 'rk-status', 'rk-mood', 'chatHistory'].map(identifier => ({ identifier, enabled: true })) }],
    extensions: { regex_scripts: [re('rk-a', 'Dashes', '/—/g', v === 1 ? ', ' : `, ${v}`), re('rk-b', 'Mood line', '/<mood>[\\s\\S]*?<\\/mood>/g', ''), ...(v === 1 ? [re('rk-c', 'Old one', '/zzzzzz/g', '')] : [re(`rk-n${v}`, `New in ${v}`, `/yyyyyy${v}/g`, '')])] } });
const raw = (name, v) => P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(JSON.stringify(body(v)))}], '${name}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);

try {
    a = await launch({ name: 'regexkeep', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.ai && !!${K}?.parts?.prompteditor?.isOn?.() && !!${K}?.parts?.presets && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.ev(`${K}.parts.presets.updates = () => ''; 'ok'`); /* as with the preset window switched off: it would offer the update instead (tests/app/presetupdate.mjs) */
    await openTestChat(P, 4); await sleep(500);
    await P.ev(`await (async () => { const c = ${C}; c.chat.push({ name: 'Seraphina', is_user: false, is_system: false, mes: 'She waits.\\n\\n<status>calm</status>', extra: {}, send_date: Date.now() }); await c.saveChat(); await (await import('/script.js')).reloadCurrentChat(); })(); 'ok'`);
    await P.ev(`toastr.options = { ...toastr.options, timeOut: 60000 }; 'ok'`);

    // ---- The maker's version, and what I do to it ----
    await raw(V1, 1); await until(`${pm}.getSelectedPresetName() === '${V1}'`); await allowIt();
    check('imported: how its regexes came is remembered', await base(V1) === 3 && await live() === 'Dashes|Mood line|Old one', `${await base(V1)} ${await live()}`);
    await openPanel(); check('nothing to take over: no line', await line('ai-setting-before') === ''); await closePanel();
    await P.ev(`await ${K}.parts.prompteditor.open({ id: 'rk-status' }); 'ok'`); await until(`${K}.parts.prompteditor.getState().regex?.ready`, 4000); await sleep(200);
    await on(`[...${E}.querySelectorAll('.regex button')].find(b => b.textContent === '+ Regex')`); await sleep(400); await on(`[...${E}.querySelectorAll('.rxall button')].find(b => b.textContent === 'Add')`);
    check('(made one with the editor)', await until(`(${S}.extensions.regex_scripts || []).length === 4`, 5000), await live()); await escape(); await sleep(500);
    // (as SillyTavern's own regex panel does it: one more, and one switched off)
    await P.ev(`await (async () => { const G = ${G}, l = structuredClone(G.getScriptsByType(G.SCRIPT_TYPES.PRESET)); l.find(s => s.id === 'rk-b').disabled = true; l.push(${JSON.stringify(re('rk-mine', 'From the panel', '/wwwwww/g', 'w'))}); await G.saveScriptsByType(l, G.SCRIPT_TYPES.PRESET); })(); 'ok'`); await sleep(600);
    const mine = 'Dashes|-Mood line|Old one|Status: box|From the panel', sorted = t => t.split('|').sort().join('|'); check('(and with SillyTavern\'s own tools)', sorted(await live()) === sorted(mine), await live());
    await P.ev(`await ${K}.parts.presets.save(); 'ok'`); await sleep(600); check('(saved)', sorted(inFile(V1)) === sorted(mine), inFile(V1));

    // ---- Another name: the panel offers mine, and only mine ----
    await raw(V2, 2); await until(`${pm}.getSelectedPresetName() === '${V2}'`); await allowIt();
    check('a new version comes as its maker made it', await live() === 'Dashes|Mood line|New in 2', await live());
    await openPanel(); check('the panel offers my regexes', await line('ai-setting-before') === `Use my regexes from ${V1}`, await line('ai-setting-before'));
    const told = await P.ev(`${g('ai-setting-before')}.title`); check('and says which', /^3 regexes: /.test(told) && ['Mood line', 'Status: box', 'From the panel'].every(n => told.includes(n)) && !/Dashes|Old one/.test(told), told); await shot('k1-offer');
    await on(g('ai-setting-before')); await sleep(900); const got = await live();
    check('one click: they are there, the maker\'s stay', sorted(got) === sorted('Dashes|-Mood line|New in 2|Status: box|From the panel'), got);
    check('still attached to its prompt', await P.ev(`Object.values(${S}.extensions.st_desktop_regex?.links || {}).join()`) === 'rk-status', JSON.stringify(await links()));
    check('the line is gone, the preset is not saved yet', await line('ai-setting-before') === '' && await until(`(b => b && b.getBoundingClientRect().height > 5)(${g('ai-save')})`, 4000));
    check('the chat shows it', await until(`!!document.querySelector('#chat .last_mes .mes_text div[style*="border"]')`, 5000), await P.ev(`document.querySelector('#chat .last_mes .mes_text').innerHTML.slice(0, 300)`)); await shot('k2-taken');
    check('SillyTavern\'s own panel has them too', await P.ev(`[...document.querySelectorAll('#saved_preset_scripts .regex_script_name')].some(n => n.textContent === 'From the panel')`));
    await on(g('ai-save')); await until(`!(${g('ai-save')}.getBoundingClientRect().height > 5)`, 6000); await closePanel(); check('saved with the preset', sorted(inFile(V2)) === sorted(got), inFile(V2));

    // ---- Over the same name: they stay, and it says so ----
    await raw(V2, 4); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`);
    check('over the same name: it says what stays', await until(`/3 regexes: /.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join())`, 6000), await P.ev(`[...document.querySelectorAll('.toast')].map(t => t.textContent).join()`)); await sleep(1500); await shot('k3-over');
    const want4 = sorted('Dashes|-Mood line|New in 4|Status: box|From the panel'); check('the new version with mine, on screen and in the file', sorted(await live()) === want4 && sorted(inFile(V2)) === want4 && /Version 4/.test(JSON.stringify(file(V2).prompts)), `${await live()} / ${inFile(V2)}`);

    // ---- One I changed, and the maker too ----
    await P.ev(`await (async () => { const G = ${G}, l = structuredClone(G.getScriptsByType(G.SCRIPT_TYPES.PRESET)); l.find(s => s.id === 'rk-a').replaceString = ' - '; await G.saveScriptsByType(l, G.SCRIPT_TYPES.PRESET); })(); 'ok'`); await sleep(500); await P.ev(`await ${K}.parts.presets.save(); toastr.clear(); document.querySelectorAll('.toast').forEach(t => t.remove()); 'ok'`); await sleep(500);
    await raw(V2, 5); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`);
    check('both changed it: the maker\'s stays, and it says so', await until(`/The new version has its own: Dashes|the new version has its own: Dashes/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join())`, 6000) && await until(`${S}.extensions.regex_scripts.find(s => s.id === 'rk-a').replaceString === ', 5'`, 4000), await P.ev(`[...document.querySelectorAll('.toast')].map(t => t.textContent).join()`)); await sleep(1200);

    // ---- SillyTavern+'s import window ----
    const dialog = async (name, v, { keep, only } = {}) => {
        await P.ev(`(() => { window.rkDone = false; ${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); setTimeout(() => ${K}.parts.presets.openImportDialog(new File([${JSON.stringify(JSON.stringify(body(v)))}], '${name}.json', { type: 'application/json' })).finally(() => { window.rkDone = true; }), 400); return 'ok'; })()`);
        const R = re_ => `[...${W}.querySelectorAll('.pkg-chk')].find(r => ${re_}.test(r.textContent))`, KEEP = R('/Keep my settings/'); await until(`!!${KEEP}`); await P.ev(`(() => { const r = ${W}.querySelector('.up-one input[value=new]'), i = ${W}.querySelector('.pkg-meta input'); r?.click(); i.value = '${name}'; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`); await sleep(300);
        const said = await P.ev(`(r => r.hidden ? '' : r.title)(${KEEP})`), byItself = await P.ev(`${KEEP}.querySelector('input').checked`);
        if (keep !== undefined && byItself !== keep) await P.ev(`${KEEP}.querySelector('input').click(); 'ok'`);
        if (only) await P.ev(`${R(only)}.querySelector('input').click(); 'ok'`);
        await P.ev(`${W}.querySelector('.dlg-btn.primary').click(); 'ok'`); await until('window.rkDone === true', 12000); await sleep(700); await allowIt();
        return { said, byItself };
    };
    const d1 = await dialog(V3, 6, { keep: false }); check('import window, another name: said, not ticked by itself', d1.byItself === false && d1.said.startsWith(`from ${V2}: `) && /3 regexes: /.test(d1.said), JSON.stringify(d1));
    check('not ticked: as its maker made it', inFile(V3) === 'Dashes|Mood line|New in 6', inFile(V3)); check('and that is remembered', await base(V3) === 3);
    await use(V3); await press('delete'); await sleep(3800); check('deleted: no marks are left', await base(V3) === 0);
    await dialog(V3, 6, { keep: true }); check('ticked: with mine', sorted(inFile(V3)) === sorted('Dashes|-Mood line|New in 6|Status: box|From the panel'), inFile(V3));
    const d3 = await dialog(V3, 7); check('again over it: ticked by itself, and they stay', d3.byItself === true && sorted(inFile(V3)) === sorted('Dashes|-Mood line|New in 7|Status: box|From the panel'), `${JSON.stringify(d3)} ${inFile(V3)}`);
    await dialog(V3, 9, { keep: false, only: '/Sampler/' }); check('only the prompts: their regexes come with them', inFile(V3) === 'Dashes|Mood line|New in 9' && file(V3).temperature === 1, `${inFile(V3)} ${file(V3).temperature}`);
    await escape(); await escape();

    // ---- What the app must not forget, or take for mine ----
    const names = async () => sorted(await live()), over = async (name, v, text) => { await (text ? P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(text)}], '${name}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`) : raw(name, v)); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); await sleep(1500); await allowIt(); };
    await use(V2); const v2 = await names(); await over(V2, 0, fs.readFileSync(path.join(DIR, `${V2}.json`), 'utf8')); check('my own copy, imported again: the same', await names() === v2, await live());
    await over(V2, 11); check('and mine are still known at the next version', await names() === sorted('Dashes|-Mood line|New in 11|Status: box|From the panel'), await live());
    await P.ev(`document.querySelector('#new_oai_preset').click(); 'ok'`); await until(`!!document.querySelector('dialog[open] .popup-input')`); await P.ev(`(i => { i.value = '${COPY}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog[open] .popup-button-ok').click(); return 'ok'; })(document.querySelector('dialog[open] .popup-input'))`); await until(`${pm}.getSelectedPresetName() === '${COPY}'`); await sleep(1500);
    await over(COPY, 12); check('saved under another name: mine are known there too', await names() === sorted('Dashes|-Mood line|New in 12|Status: box|From the panel'), await live());
    // (another version put there by another device: nothing of that is mine)
    const theirs = body(13); theirs.extensions.regex_scripts = [1, 2, 3, 4, 5].map(i => re(`rk-t${i}`, `Theirs ${i}`, `/tttt${i}/g`, '')); await use('Default'); fs.writeFileSync(path.join(DIR, `${COPY}.json`), JSON.stringify(theirs)); await P.send('Page.reload'); await sleep(2500);
    await until(READY, 90000); await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false }); await P.ev(`${K}.parts.presets.updates = () => ''; 'ok'`); /* as with the preset window switched off: it would offer the update instead (tests/app/presetupdate.mjs) */ await use(COPY); await sleep(800);
    await over(COPY, 14); check('replaced on another device: nothing of that counts as mine', await names() === 'Dashes|Mood line|New in 14', await live());

    // ---- A new name for the preset ----
    await use(V2); const had = await base(V2); await press('rename', LAST); await sleep(3800);
    check('renamed: the marks go with it', await chosen() === LAST && had > 0 && await base(LAST) === had && await base(V2) === 0, `${await chosen()} ${await base(LAST)} ${await base(V2)}`);
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1200)); for (const n of ['${V1}', '${LAST}', '${V3}', '${COPY}']) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1000)); })().catch(() => {}); 'ok'`);
    P.close();
} catch (e) {
    await shot('stopped').catch(() => {});
    const open = await P?.ev(`JSON.stringify([...document.querySelectorAll('dialog[open], .toast')].map(e => e.innerText.slice(0, 160)))`).catch(() => '');
    check('test ran to the end without an exception', false, `${open} ${String(e.stack || e).slice(0, 700)}`);
} finally { if (a) await a.quit(); clean(); if (own) fs.writeFileSync(OWN, own); }
finish();
