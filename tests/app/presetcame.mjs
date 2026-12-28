// Each preset as it came (U1): page/presetcame.js, presetorigins.js, rules in shared/presetcame.js; "As it came" in the menu of a prompt.
//   node tests/app/presetcame.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^PC /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();
const V1 = 'PC style 1.0', NEW = 'PC style new name', COPY = 'PC my copy', THERE = 'PC was there';

let a, P;
const K = 'window.__stDesktopPageKit', C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`;
const E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, M = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`;
const READY = `!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.came && !!${K}?.ai && !!${K}?.parts?.prompteditor?.isOn?.() && !!${K}?.parts?.presets && ${C}.characters.length > 0`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = async (e, ...types) => { await until(`!!(${e})`, 4000); const [x, y] = await P.ev(`(e => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${e})`); for (const type of types) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(250); };
const on = e => mouse(e, 'mouseMoved', 'mousePressed', 'mouseReleased'), over = e => mouse(e, 'mouseMoved');
const escape = async () => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(180); };
const allowIt = async () => { if (await until(`!!document.querySelector('dialog[open] .popup-button-ok')`, 1500)) await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); await sleep(900); };
const settled = async () => { await sleep(300); await P.ev(`await ${K}.came.look(); await ${K}.came.settled(); 'ok'`); };
const use = async n => { await P.ev(`(() => { const p = ${pm}; p.selectPreset(p.findPreset('${n}')); return 'ok'; })()`); await allowIt(); await settled(); };
const press = async (what, words) => { await P.ev(`document.querySelector('${what}').click(); 'ok'`); await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); if (words) await P.ev(`(i => { i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('dialog[open] .popup-input')); 'ok'`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); await sleep(1500); };
// (as the app keeps it: read through its own door)
const kept = async name => { const r = await P.ev(`(r => r.presets[${JSON.stringify(name)}] || null)(await window.__stDesktopPlus.came('all'))`), b = r?.body ? JSON.parse((await P.ev(`await window.__stDesktopPlus.came('body', ${JSON.stringify(name)})`)).text) : null; return { r, b, text: id => b?.prompts.find(p => p.identifier === id)?.content }; };
const re = (id, scriptName) => ({ id, scriptName, findRegex: `/${id}/g`, replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
// A maker's file, as plain as such files can be: no role, no depth, few of SillyTavern's own prompts
const body = v => ({ temperature: v === 1 ? 1 : 0.8, top_p: 0.9, stream_openai: false, prompts: [{ identifier: 'main', name: 'Main Prompt', system_prompt: true, content: `Main ${v}\r\nSecond line`, role: 'system' }, { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true }, { identifier: 'pc-style', name: 'Style', content: `Style ${v}` }, { identifier: 'pc-len', name: 'Length', content: `Length ${v}`, injection_position: 1, injection_depth: 2 }],
    prompt_order: [{ character_id: 100001, order: ['main', 'pc-style', 'pc-len', 'chatHistory'].map(identifier => ({ identifier, enabled: true })) }], extensions: { regex_scripts: [re('pc-a', 'One')], other: { keep: v } } });
const raw = async (name, b) => { await P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(typeof b === 'string' ? b : JSON.stringify(b))}], '${name}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`); await allowIt(); await until(`${pm}.getSelectedPresetName() === '${name}'`); await allowIt(); await settled(); };
const save = async () => { await P.ev(`await ${K}.parts.presets.save(); 'ok'`); await sleep(700); await settled(); };
// What counts as changed by the user: prompts that differ from how they came
const changed = name => P.ev(`await (async () => { const R = window.__stDesktopPresetCame, came = await ${K}.came.load(${JSON.stringify(name)}), now = ${pm}.getCompletionPresetByName(${JSON.stringify(name)}), by = new Map(R.promptsIn(came).map(p => [p.identifier, p])); return R.promptsIn(now).filter(p => !p.marker && by.has(p.identifier) && !R.sameBody(p, by.get(p.identifier))).map(p => p.identifier).join() || 'none'; })()`);
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`, PO = `document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot`;
const open = async id => { await P.ev(`await ${K}.parts.prompteditor.open(${JSON.stringify({ id })}); 'ok'`); await until(`!!${PL}?.querySelector('.row[data-id="${id}"]')`); await settled(); await sleep(400); }, close = () => P.ev(`${K}.parts.prompteditor.close(); 'ok'`);
const items = () => P.ev(`${PO}.querySelector('.menu').hidden ? '' : [...${PO}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`), item = re_ => `[...${PO}.querySelectorAll('.menu .item')].find(b => ${re_}.test(b.textContent))`, dots = id => `${PL}.querySelector('.row[data-id="${id}"] .act-more')`;
const textOf = id => P.ev(`${S}.prompts.find(p => p.identifier === '${id}')?.content`), rec = id => P.ev(`(r => r ? r.list.map(v => (v.id === r.on ? '*' : '') + v.name + (v.body ? '=' + v.body.content : '')).join('|') : '')(${S}.extensions?.st_desktop_versions?.['${id}'])`);
const write = (id, text) => P.ev(`await (async () => { ${S}.prompts.find(p => p.identifier === '${id}').content = ${JSON.stringify(text)}; })(); 'ok'`);

try {
    a = await launch({ name: 'presetcame', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    const big = () => P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
    await until(READY, 90000); await big(); await openTestChat(P, 4); await sleep(500); await settled();
    await P.ev(`toastr.options = { ...toastr.options, timeOut: 60000 }; 'ok'`);

    // ---- Already there when it is first used ----
    const first = await kept('Default'); check('the preset in use is kept when it is first seen', first.r?.how === 'seen' && first.b?.prompts.length > 5, JSON.stringify(first.r)?.slice(0, 200)); check('without the connection', !Object.keys(first.b || {}).some(k => /proxy|_model$|custom_/.test(k)), Object.keys(first.b || {}).join());

    // ---- What R3 kept in the page moves over ----
    fs.writeFileSync(path.join(DIR, `${THERE}.json`), JSON.stringify(body(1)));
    await P.ev(`localStorage.setItem('stdesk-rx-base', JSON.stringify({ '${THERE}': { abc: 'def|1|' } })); localStorage.setItem('stdesk-rx-seen', JSON.stringify({ '${THERE}': { abc: 'xyz|1|' } })); 'ok'`); await P.send('Page.reload'); await sleep(2500); await until(READY, 90000); await big(); await settled();
    const moved = await kept(THERE); check('marks from before are moved to the app, once', JSON.stringify([moved.r?.rx, moved.r?.rxSeen]) === '[{"abc":"def|1|"},{"abc":"xyz|1|"}]' && await P.ev(`localStorage.getItem('stdesk-rx-base') === null && localStorage.getItem('stdesk-rx-seen') === null`), JSON.stringify(moved.r));

    // ---- Imported: as the file was, and what SillyTavern completes is no change ----
    const file1 = JSON.stringify({ ...body(1), reverse_proxy: '', openai_model: 'some-model', proxy_password: '' }); await raw(V1, file1); const k1 = await kept(V1);
    check('imported: kept as the file was', k1.r?.how === 'import' && k1.text('pc-style') === 'Style 1' && k1.text('main') === 'Main 1\r\nSecond line' && k1.b.temperature === 1 && k1.b.extensions.other.keep === 1 && !('openai_model' in k1.b), JSON.stringify(k1.b)?.slice(0, 300));
    await save(); check('saved by SillyTavern: nothing counts as my change', await changed(V1) === 'none', await changed(V1));
    await open('pc-style'); await P.ev(`${E}.querySelector('.own').click(); 'ok'`); check('no "As it came" for a prompt that is as it came', !/came|seen/.test(await items()), await items()); await escape(); await close();
    await P.send('Page.reload'); await sleep(2500); await until(READY, 90000); await big(); await settled(); check('after a restart too', await changed(V1) === 'none' && (await kept(V1)).r?.how === 'import', await changed(V1));

    // ---- As it came, in the editor ----
    await write('pc-style', 'My style.'); await open('pc-style'); await on(dots('pc-style')); check('changed: the menu of the prompt has it', /New version\|As it came\|Duplicate/.test(await items()), await items());
    await over(item('/^As it came/')); await until(`!${E}.querySelector('.peek').hidden`, 2000); check('pointing at it shows the maker\'s text', await P.ev(`${E}.querySelector('.peek').textContent`) === 'Style 1' && await textOf('pc-style') === 'My style.'); await shot('u1-came');
    await on(item('/^As it came/')); check('a click: the maker\'s text is back, mine waits', await textOf('pc-style') === 'Style 1' && await rec('pc-style') === '*Original|Version 2=My style.', `${await textOf('pc-style')} ${await rec('pc-style')}`);
    check('and it says where mine is', /^It is as it came\. What you had is “Version 2”\.Undo$/.test(await P.ev(`${E}.querySelector('.toast').textContent`)), await P.ev(`${E}.querySelector('.toast').textContent`)); await shot('u1-back');
    await on(`${E}.querySelector('.toast button')`); check('Undo', await textOf('pc-style') === 'My style.' && await rec('pc-style') === '', await rec('pc-style')); await on(dots('pc-len')); check('others have none', !/As it came/.test(await items()), await items()); await escape(); await close();

    // ---- And in the panel prompt list (Batch 52) ----
    const PO = `document.querySelector('[data-stdesk-part="promptlist-ov"]').shadowRoot`;
    await P.ev(`document.querySelector('#left-nav-panel').classList.contains('openDrawer') || document.querySelector('#leftNavDrawerIcon').click(); 'ok'`); await sleep(900);
    const litems = () => P.ev(`(m => m.hidden ? '' : [...m.querySelectorAll('.item')].map(b => b.querySelector('span').textContent).join('|'))(${PO}.querySelector('.menu'))`); await P.ev(`await ${K}.parts.promptmgr.openContextMenu('pc-style', 500, 200); 'ok'`); check('panel list has it too', /New version\|As it came\|Duplicate/.test(await litems()), await litems());
    await on(`[...${PO}.querySelectorAll('.item')].find(b => b.textContent === 'As it came')`); check('it works there', await until(`(await import('/scripts/openai.js')).oai_settings.prompts.find(p => p.identifier === 'pc-style').content === 'Style 1'`, 3000) && /What you had is “Version 2”\./.test(await P.ev(`${PO}.querySelector('.toast span').textContent`)), await P.ev(`${PO}.querySelector('.toast').textContent`));
    await on(`[...${PO}.querySelectorAll('.toast button')].find(b => b.textContent === 'Undo' && !b.hidden)`); await sleep(400); check('with Undo', await textOf('pc-style') === 'My style.'); await P.ev(`document.querySelector('#leftNavDrawerIcon').click(); 'ok'`); await save();

    // ---- Other names ----
    await press('#new_oai_preset', COPY); await until(`${pm}.getSelectedPresetName() === '${COPY}'`); await settled(); check('saved under another name: still known how it came', (await kept(COPY)).r?.how === 'import' && (await kept(COPY)).text('pc-style') === 'Style 1' && await changed(COPY) === 'pc-style', `${JSON.stringify((await kept(COPY)).r)?.slice(0, 160)} ${await changed(COPY)}`);
    await use(V1); await press('[data-preset-manager-rename="openai"]', NEW); await sleep(3600); const k2 = await kept(NEW); check('renamed: it goes along', k2.r?.how === 'import' && k2.text('pc-style') === 'Style 1' && (await kept(V1)).r === null, `${JSON.stringify(k2.r)?.slice(0, 160)}`);
    await use(COPY); await press('#delete_oai_preset'); await sleep(3800); check('deleted: gone', (await kept(COPY)).r === null);
    await use(NEW); await P.ev(`${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); 'ok'`); await sleep(600);

    // ---- A new version over it, and my own copy ----
    await escape(); await write('pc-style', 'My style.'); await save(); const mine = fs.readFileSync(path.join(DIR, `${NEW}.json`), 'utf8');
    await raw(NEW, mine); check('my own copy imported again: what is mine is still known', (await kept(NEW)).text('pc-style') === 'Style 1' && await changed(NEW) === 'pc-style', `${(await kept(NEW)).text('pc-style')} ${await changed(NEW)}`);
    await raw(NEW, body(2)); check('a new version of the maker: that is how it came now', (await kept(NEW)).text('pc-style') === 'Style 2' && (await kept(NEW)).b.temperature === 0.8 && await changed(NEW) === 'none', `${(await kept(NEW)).text('pc-style')} ${await changed(NEW)}`);

    // ---- SillyTavern+'s import window, only a part of the file ----
    const dialog = async (v, off) => { await P.ev(`(() => { window.pcDone = false; ${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); setTimeout(() => ${K}.parts.presets.openImportDialog(new File([${JSON.stringify(JSON.stringify(body(v)))}], '${NEW}.json', { type: 'application/json' })).finally(() => { window.pcDone = true; }), 400); return 'ok'; })()`);
        const box = re_ => `[...${W}.querySelectorAll('.pkg-chk')].find(r => ${re_}.test(r.textContent))`; await until(`!!${box(off)}`); await P.ev(`(() => { ${W}.querySelector('.up-one input[value=new]')?.click(); const i = ${W}.querySelector('.pkg-meta input'); i.value = '${NEW}'; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`); await sleep(300); await P.ev(`${box(off)}.querySelector('input').click(); 'ok'`); await P.ev(`${W}.querySelector('.dlg-btn.primary').click(); 'ok'`); await until('window.pcDone === true', 12000); await sleep(700); await allowIt(); await settled(); };
    await P.ev(`await (async () => { ${S}.temp_openai = 1.5; })(); 'ok'`); await save(); await dialog(3, '/Sampler/'); const k3 = await kept(NEW); check('only the prompts: their originals are the new ones, my temperature isn\'t the maker\'s', k3.text('pc-style') === 'Style 3' && k3.b.temperature === 0.8, `${k3.text('pc-style')} ${k3.b?.temperature}`);
    await dialog(4, '/[Pp]rompts/'); const k4 = await kept(NEW); check('only the settings: the prompts stay as they came', k4.text('pc-style') === 'Style 3' && k4.r?.how === 'import', `${k4.text('pc-style')} ${k4.b?.temperature}`); await escape(); await escape();

    // ---- Duplicate, another device, a text NemoPresetExt keeps elsewhere ----
    await write('pc-len', 'My length.'); await save(); check('(mine is saved)', await changed(NEW) === 'pc-len', `${await changed(NEW)} ${await textOf('pc-len')} ${JSON.stringify(await P.ev(`${pm}.getCompletionPresetByName('${NEW}').prompts.map(p => p.identifier + '=' + (p.content || '').slice(0, 12))`))}`); await use('Default'); await P.ev(`${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); 'ok'`); await sleep(700);
    const line = `[...${W}.querySelectorAll('.row')].find(r => r.dataset.name === '${NEW}')`; await over(line); await on(`${line}.querySelector('.more')`); await on(`[...${W}.querySelectorAll('.menu-item')].find(b => b.textContent.trim() === 'Duplicate')`); const DUP = `[...document.querySelectorAll('#settings_preset_openai option')].map(o => o.textContent).find(n => n !== '${NEW}' && n.startsWith('${NEW}'))`; await until(`!!(${DUP})`); await sleep(900); const dup = await P.ev(DUP), kd = await kept(dup);
    check('duplicated without being in use: the copy is known too', kd.r?.how === 'import' && kd.text('pc-len') === (await kept(NEW)).text('pc-len') && await changed(dup) === await changed(NEW) && /pc-len/.test(await changed(dup)), `${dup} ${JSON.stringify(kd.r)?.slice(0, 100)} ${await changed(dup)}`); await escape(); await escape();
    await use('Default'); const theirs = body(9); theirs.prompts.push(...Array.from({ length: 8 }, (_, i) => ({ identifier: `pc-x${i}`, name: `X${i}`, content: `Other ${i}` }))); fs.writeFileSync(path.join(DIR, `${NEW}.json`), JSON.stringify(theirs)); await P.send('Page.reload'); await sleep(2500); await until(READY, 90000); await big(); await use(NEW);
    const k5 = await kept(NEW); check('put there by another device: that is how it came, as seen here', k5.r?.how === 'seen' && k5.text('pc-style') === 'Style 9', `${JSON.stringify(k5.r)?.slice(0, 120)} ${k5.text('pc-style')}`);
    await write('pc-style', 'Mine again.'); await open('pc-style'); await on(dots('pc-style')); check('then it is called "As first seen here"', /\|As first seen here\|/.test(await items()), await items()); await escape(); await close();
    await P.ev(`await (async () => { window.__nemo = window.NemoColdPrompts; window.NemoColdPrompts = { isCold: () => true, readBody: async p => { await new Promise(r => setTimeout(r, 150)); return p.nemoPromptBody ? 'Kept elsewhere.' : p.content; } }; })(); 'ok'`);
    const cold = body(5); cold.prompts[2] = { ...cold.prompts[2], content: '', nemoPromptBody: { schema: 2 } }; await raw(V1, cold); const k6 = await kept(V1); check('a text NemoPresetExt keeps elsewhere is kept as text', k6.text('pc-style') === 'Kept elsewhere.' && !/nemoPromptBody/.test(JSON.stringify(k6.b)), k6.text('pc-style')); await P.ev(`window.NemoColdPrompts = window.__nemo; 'ok'`);

    // ---- Off ----
    check('nothing of it stays in the page\'s storage', await P.ev(`Object.keys(localStorage).filter(k => /stdesk-rx/.test(k)).length`) === 0);
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1200)); for (const n of ['${V1}', '${NEW}', '${THERE}']) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1000)); })().catch(() => {}); 'ok'`);
    P.close();
} catch (e) { await shot('stopped').catch(() => {}); check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); if (own) fs.writeFileSync(OWN, own); }
finish();
