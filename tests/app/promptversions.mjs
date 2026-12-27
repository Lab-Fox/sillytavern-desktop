// Versions of a prompt (V1): the branch on its row, looking before switching, new, rename, delete, Undo; the same in SillyTavern's own list.
//   node tests/app/promptversions.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'PV test';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^PV /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, M = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`;
const T = `[...${E}.querySelectorAll('.text > *')].find(n => n.shadowRoot)?.shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`, PM = `(await import('/scripts/openai.js')).promptManager`, G = `(await import('/scripts/extensions/regex/engine.js'))`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const st = () => P.ev(`${K}.prompteditor.getState()`);
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const over = async e => { await until(`!!(${e})`, 4000); await P.ev(`${e}.scrollIntoView({ block: 'nearest' }); 'ok'`); const [x, y] = await P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2])(${e}.getBoundingClientRect())`); await mouse('mouseMoved', x, y, { buttons: 0 }); await sleep(120); return [x, y]; };
const on = async (e, more = {}) => { const [x, y] = await over(e); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await sleep(200); };
const CODES = { Escape: 27, Enter: 13, Tab: 9, F2: 113, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
const key = async (k, modifiers = 0) => { for (const type of [k === 'Enter' ? 'keyDown' : 'rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, ...(k === 'Enter' ? { text: '\r' } : {}), key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: CODES[k] || k.toUpperCase().charCodeAt(0), modifiers }); await sleep(200); };
const type = async t => { await P.send('Input.insertText', { text: t }); await sleep(250); };
const row = id => `${E}.querySelector('.list .row[data-id="${id}"]')`, li = id => `document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="${id}"]')`;
const item = re => `[...${E}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`, moreOf = re => `${item(re)}.parentElement.querySelector('.imore')`, items = () => P.ev(`${E}.querySelector('.menu').hidden ? '' : [...${E}.querySelectorAll('.menu .item')].map(b => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent).join('|')`);
const toast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${E}.querySelector('.toast'))`), toastButton = words => on(`[...${E}.querySelectorAll('.toast button')].find(b => b.textContent === '${words}')`);
const open = async id => { await P.ev(`await ${K}.prompteditor.open(${JSON.stringify({ id })}); 'ok'`); await until(`${K}.prompteditor.getState().regex?.ready`, 4000); await until(`!!${T}?.querySelector('.cm-content')`, 6000); await sleep(200); };
const textOf = id => P.ev(`${S}.prompts.find(p => p.identifier === '${id}')?.content`), shown = () => P.ev(`${T}?.querySelector('.cm-content')?.innerText.trim()`);
const rec = id => P.ev(`(r => r ? r.list.map(v => (v.id === r.on ? '*' : '') + v.name + (v.body ? '=' + v.body.content : '')).join('|') : '')(${S}.extensions?.st_desktop_versions?.['${id}'])`);
const branch = id => P.ev(`(b => b ? b.innerText.trim() : '')(${row(id)}?.querySelector('.branch'))`), nav = () => P.ev(`(v => v.hidden ? '' : v.querySelector('.vname').value + ' ' + v.querySelector('.vof').innerText.trim())(${E}.querySelector('.vers'))`);
const whole = () => P.ev(`JSON.stringify([${S}.extensions, ${S}.prompts, ${PM}.getPromptOrderForCharacter(${PM}.activeCharacter)])`), orderNow = () => P.ev(`${PM}.getPromptOrderForCharacter(${PM}.activeCharacter).map(o => (o.enabled ? '' : '-') + o.identifier).join(' ')`);

// (where two states differ, for the log)
const differs = async was => { const now = await whole(); if (now === was) return ''; let i = 0; while (now[i] === was[i]) i++; return `was …${was.slice(Math.max(0, i - 60), i + 80)}… now …${now.slice(Math.max(0, i - 60), i + 80)}…`; };

try {
    a = await launch({ name: 'promptversions', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(500);
    await P.ev(`await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content, more = {}) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more }); o.push({ identifier: id, enabled: true }); };
        add('pv-style', 'Writing style', '{{setvar::len::300}}Write long, rich replies.', { injection_position: 1, injection_depth: 2 }); add('pv-length', 'Length', 'About {{getvar::len}} words.'); add('pv-status', 'Status', 'End with <status>mood</status>.');
        const re = (id, scriptName) => ({ id, scriptName, findRegex: '/<status>([\\\\s\\\\S]*?)<\\\\/status>/g', replaceString: '<b>$1</b>', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        b.extensions = { regex_scripts: [re('pv-r', 'Status box')], st_desktop_regex: { links: { 'pv-r': ['pv-status'] } }, someone_else: { keep: 1 } };
        ${G}.allowPresetScripts('openai', ${JSON.stringify(NAME)}); await p.savePreset(${JSON.stringify(NAME)}, b); p.selectPreset(p.findPreset(${JSON.stringify(NAME)}));
    })(); 'ok'`); await sleep(1500);

    // ---- A new version, from the ⋯ on the row ----
    await open('pv-style'); const start = await whole(), LONG = '{{setvar::len::300}}Write long, rich replies.', order0 = await orderNow();
    check('no prompt has a branch, nothing above the text', await P.ev(`${E}.querySelectorAll('.list .branch').length`) === 0 && await nav() === '');
    const size = `getComputedStyle(${row('pv-length')}.querySelector('.tok')).visibility`, dots = `getComputedStyle(${row('pv-length')}.querySelector('.rowmore')).visibility`;
    await over(`${E}.querySelector('.title')`); const away = [await P.ev(size), await P.ev(dots)].join(); await over(`${row('pv-length')}.querySelector('.name')`); const near = [await P.ev(size), await P.ev(dots)].join();
    check('pointing at a row shows ⋯ where its size stands', away === 'visible,hidden' && near === 'hidden,visible', `${away} / ${near}`);
    await over(`${row('pv-style')}.querySelector('.name')`); await on(`${row('pv-style')}.querySelector('.rowmore')`);
    check('it opens the menu of the prompt', /^New version\|Duplicate/.test(await items()), await items()); await shot('v1-row-menu'); await on(item(/^New version/));
    check('New version: the same text goes on, the first one waits as "Original"', await rec('pv-style') === `Original=${LONG}|*Version 2` && await textOf('pv-style') === LONG, await rec('pv-style'));
    check('the row has a branch, the text its name', await branch('pv-style') === '2/2' && await nav() === 'Version 2 2/2' && await P.ev(`${E}.querySelectorAll('.list .branch').length`) === 1, `${await branch('pv-style')} ${await nav()}`);
    check('the list is as long as before', await orderNow() === order0, await orderNow());
    check('the cursor is in the text', await P.ev(`${T}?.activeElement?.className.includes('cm-content')`) === true);
    await key('Home', 2); await type('Short! '); check('typing changes this one', await textOf('pv-style') === `Short! ${LONG}` && await rec('pv-style') === `Original=${LONG}|*Version 2` && await toast() === '', `${await textOf('pv-style')} / ${await toast()}`);

    // ---- Looking, switching ----
    const before = await whole();
    await on(`${row('pv-style')}.querySelector('.branch')`); check('the branch opens its versions', await items() === 'Original|*Version 2|New version|Show versions in Quick settings', await items());
    await over(item(/^Original/)); check('pointing at one shows its text', await P.ev(`(p => !p.hidden && p.innerText.trim())(${E}.querySelector('.peek'))`) === LONG && await P.ev(`${E}.querySelector('.text').hidden`), await P.ev(`${E}.querySelector('.peek').innerText`)); await shot('v2-looking');
    await key('Escape'); check('Esc: nothing has changed', await whole() === before && (await st()).open && await P.ev(`${E}.querySelector('.peek').hidden`) && (await shown()).startsWith('Short!'), await shown());
    await on(`${row('pv-style')}.querySelector('.branch')`); await key('ArrowUp'); check('arrow keys look too', await P.ev(`!${E}.querySelector('.peek').hidden`)); await key('Enter');
    check('switched: the text, the row, the name', await textOf('pv-style') === LONG && await shown() === LONG && await branch('pv-style') === '1/2' && await nav() === 'Original 1/2', `${await shown()} ${await branch('pv-style')} ${await nav()}`);
    check('the other one waits as it was', await rec('pv-style') === `*Original|Version 2=Short! ${LONG}`, await rec('pv-style')); check('place, switch and the rest of the list stay', await orderNow() === order0);
    check('its place in the chat came along', await P.ev(`(p => p.injection_position + ' ' + p.injection_depth)(${S}.prompts.find(p => p.identifier === 'pv-style'))`) === '1 2');
    const here = await whole(); await key('z', 2); check('Ctrl+Z takes the switch back to the letter', await whole() === before, await rec('pv-style')); await key('y', 2); check('Ctrl+Y again', await whole() === here);
    await P.ev(`${T}?.querySelector('.cm-content').focus(); 'ok'`); await key('ArrowRight', 1); const right = await nav(); await key('ArrowRight', 1); const round = await nav(); await key('ArrowLeft', 1);
    check('Alt+→ and Alt+← go through them, round and round', right === 'Version 2 2/2' && round === 'Original 1/2' && await nav() === 'Version 2 2/2', `${right} ${round} ${await nav()}`);
    await on(`${E}.querySelector('.vprev')`); const prev = await nav(); await on(`${E}.querySelector('.vnext')`); check('so do the arrows above the text', prev === 'Original 1/2' && await nav() === 'Version 2 2/2', `${prev} ${await nav()}`); await shot('v3-above');

    // ---- A setting others read ----
    await on(`${T}?.querySelector('.cm-content')`); await key('a', 2); await type('Short and dry.'); await key('ArrowLeft', 1); await key('ArrowRight', 1);
    check('the notice names a variable that is no longer set', /len/.test(await toast()) && /no longer set/.test(await toast()), await toast()); await shot('v4-variable');

    // ---- Names ----
    await on(`${E}.querySelector('.vname')`); await key('a', 2); await type('My taste'); await key('Enter'); check('its name is changed above the text', await nav() === 'My taste 2/2' && /\*My taste$/.test(await rec('pv-style')), await rec('pv-style'));
    await on(`${E}.querySelector('.vname')`); await key('a', 2); await type('Half typed'); await key('ArrowLeft', 1); const halfway = await rec('pv-style'); await key('z', 2); await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); await key('z', 2); if (!/\*My taste$/.test(await rec('pv-style'))) await key('z', 2);
    check('a name being typed is kept when one goes on with Alt+←', /Half typed=/.test(halfway) && /\*My taste$/.test(await rec('pv-style')), `${halfway} / ${await rec('pv-style')}`);
    await on(`${E}.querySelector('.vname')`); await key('a', 2); await type('Closing'); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300); const shut = await rec('pv-style'); await open('pv-style'); await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); await key('z', 2); check('and when the window is closed', /\*Closing$/.test(shut) && /\*My taste$/.test(await rec('pv-style')), `${shut} / ${await rec('pv-style')}`);
    await on(`${E}.querySelector('.vof')`); check('the number opens the same menu', await items() === 'Original|*My taste|New version|Show versions in Quick settings', await items());
    await on(moreOf(/^Original/)); check('each has its ⋯', await items() === 'Rename|Make it its own prompt|Delete', await items()); await on(item(/^Rename/));
    check('Rename: a field in the menu', await P.ev(`${E}.activeElement?.matches('.menu input')`) === true); await key('a', 2); await type('As it came'); await key('Enter');
    check('named', await rec('pv-style') === `As it came=${LONG}|*My taste` && await items() === 'As it came|*My taste|New version|Show versions in Quick settings', `${await rec('pv-style')} ${await items()}`); await key('Escape');

    // ---- One of its own, delete ----
    await on(`${row('pv-style')}.querySelector('.branch')`); await on(moreOf(/^As it came/)); await on(item(/^Make it/));
    const own = await P.ev(`${S}.prompts.find(p => p.name === 'Writing style (As it came)')?.identifier`); check('a version as a prompt of its own: below it, switched off', !!own && await textOf(own) === LONG && (await orderNow()).includes(`pv-style -${own}`) && await branch(own) === '' && await branch('pv-style') === '' && (await st()).current === own, await orderNow()); await key('z', 2);
    await on(`${row('pv-style')}.querySelector('.branch')`); await on(item(/^New version/)); check('a third one', await nav() === 'Version 3 3/3', await nav()); const third = await whole();
    await on(`${E}.querySelector('.vof')`); await on(moreOf(/^Version 3/)); await on(item(/^Delete/)); check('the shown one deleted: the one before it is there', await nav() === 'My taste 2/2' && /“Version 3” deleted/.test(await toast()), `${await nav()} ${await toast()}`);
    await toastButton('Undo'); check('Undo', await whole() === third); await on(`${E}.querySelector('.vof')`); await on(moreOf(/^Version 3/)); await on(item(/^Delete/)); await on(`${E}.querySelector('.vof')`); await on(moreOf(/^As it came/)); await on(item(/^Delete/));
    check('one is left: no branch, its text', await branch('pv-style') === '' && await nav() === '' && await rec('pv-style') === '' && await textOf('pv-style') === 'Short and dry.', await rec('pv-style')); for (let i = 0; i < 2; i++) await key('z', 2);

    // ---- The original ----
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await open('pv-length'); await on(`${E}.querySelector('.own')`); await on(item(/^New version/)); await key('ArrowLeft', 1); await key('Home', 2); await type('X');
    check('typing into the original says so', /^You are changing the original\.Put it in a new version$/.test(await toast()), await toast()); await shot('v5-original'); await type('Y');
    await toastButton('Put it in a new version'); check('put in a new version: the original is as it was', await rec('pv-length') === 'Original=About {{getvar::len}} words.|Version 2=About {{getvar::len}} words.|*Version 3' && await textOf('pv-length') === 'XYAbout {{getvar::len}} words.', `${await rec('pv-length')} / ${await textOf('pv-length')}`);
    await key('ArrowRight', 1); await key('Home', 2); await type('Z'); check('said once', await toast() === '' && await nav() === 'Original 1/3', `${await toast()} ${await nav()}`); await key('z', 2);

    { const was = await whole(); await type('Q'); await P.ev(`${K}.prompteditor.close(); 'ok'`); await open('pv-length'); await on(`${T}.querySelector('.cm-content')`); await key('Home', 2); const then = await textOf('pv-length'); await type('W'); await toastButton('Put it in a new version');
    check('opened again: the original goes back to how it was then, not further', then.includes('Q') && (await rec('pv-length')).startsWith(`Original=${then}|`), await rec('pv-length')); await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); for (let i = 0; i < 6 && await whole() !== was; i++) await key('z', 2); check('(back)', await whole() === was, await differs(was)); }

    // ---- "Who and where" follows the version ----
    await open('pv-style'); await on(`${E}.querySelector('.how')`); { const order_ = `[...${E}.querySelectorAll('.where label')].find(l => l.innerText.trim() === 'Order').querySelector('input')`, was = await whole(), id = await P.ev(`${order_}.value`);
    await on(order_); await key('a', 2); await type('7'); await key('Enter'); await on(order_); await key('ArrowLeft', 1); const there = await P.ev(`${S}.prompts.find(p => p.identifier === 'pv-style').injection_order ?? 100`); check('Alt+← out of a field: the fields are those of the version shown', String(there) !== '7' && await P.ev(`${order_}.value`) === String(there), `${id} -> ${await P.ev(`${order_}.value`)} / ${there}`);
    await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); for (let i = 0; i < 4 && await whole() !== was; i++) await key('z', 2); check('(back)', await whole() === was, await differs(was)); await on(`${E}.querySelector('.how')`); }

    // ---- Several, SillyTavern's own, entries it fills in ----
    await on(`${row('pv-status')}.querySelector('.name')`); await on(`${row('main')}.querySelector('.name')`, { modifiers: 2 }); await on(`${row('pv-status')}.querySelector('.name')`, { button: 'right', buttons: 2 }); if (!await items()) await P.ev(`${row('pv-status')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 300, clientY: 300 })); 'ok'`);
    check('several chosen: a new version of each', /^New versions\|/.test(await items()), await items()); await on(item(/^New versions/)); check('each has one, also SillyTavern\'s own', await branch('main') === '2/2' && await branch('pv-status') === '2/2', `${await branch('main')} ${await branch('pv-status')}`); await key('Escape');
    await on(`${row('chatHistory')}.querySelector('.name')`); await on(`${E}.querySelector('.own')`); check('an entry SillyTavern fills in has none', !/version/i.test(await items()), await items()); await key('Escape');

    // ---- What changed, Save, chosen again ----
    await on(`${E}.querySelector('.head .more')`); await on(item(/^What changed/)); const changes = (await P.ev(`${E}.querySelector('.changes').innerText`)).replace(/\s+/g, ' '); check('"What changed" tells it in words', /Writing style changed, new version/.test(changes) && /Status new version/.test(changes), changes);
    await on(`${E}.querySelector('.save')`); await until(`${E}.querySelector('.save').disabled`, 6000); await sleep(400); const disk = () => JSON.parse(fs.readFileSync(path.join(DIR, `${NAME}.json`), 'utf8')), live = await P.ev(`JSON.stringify(${S}.extensions)`);
    check('Save writes them into the preset, next to what others keep there', JSON.stringify(disk().extensions) === live && disk().extensions.someone_else.keep === 1 && Object.keys(disk().extensions.st_desktop_versions).length === 4);
    await P.ev(`${E}.querySelector('.win').focus(); await ${K}.prompteditor.select('pv-status'); 'ok'`); await key('ArrowLeft', 1); await on(`${E}.querySelector('.head .more')`); await on(item(/^What changed/)); check('only switched: "now Original"', /Status now Original/.test((await P.ev(`${E}.querySelector('.changes').innerText`)).replace(/\s+/g, ' ')), await P.ev(`${E}.querySelector('.changes').innerText`)); check('Save has something to save', await until(`!${E}.querySelector('.save').disabled`, 4000));
    await P.ev(`${K}.prompteditor.close(); await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 700)); p.selectPreset(p.findPreset(${JSON.stringify(NAME)})); await new Promise(r => setTimeout(r, 900)); })(); 'ok'`); await until(`!!${S}.extensions?.st_desktop_versions`, 5000); check('the preset chosen again brings them back', await P.ev(`JSON.stringify(${S}.extensions)`) === live);

    // ---- Deleting a prompt with versions ----
    await open('pv-status'); const all = await whole(); await on(`${E}.querySelector('.own')`); await on(item(/^Delete/)); check('its versions go with it, and the notice says so', await rec('pv-status') === '' && /Its 2 versions/.test(await toast()), await toast()); await shot('v6-deleted'); await toastButton('Undo'); check('Undo brings all back', await whole() === all);

    // ---- SillyTavern's own list ----
    await P.ev(`${K}.prompteditor.close(); document.querySelector('#left-nav-panel').classList.contains('openDrawer') || document.querySelector('#leftNavDrawerIcon').click(); 'ok'`); await sleep(900); await P.ev(`await ${K}.promptmgr.sync(); 'ok'`); await sleep(300);
    const lbranch = id => P.ev(`(b => b ? b.innerText.trim() : '')(${li(id)}?.querySelector('.stdesk-pm-ver'))`), litems = () => P.ev(`(m => m.hidden ? '' : [...m.querySelectorAll('.ctx-item')].map(b => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent).join('|'))(${M}.querySelector('.ctx-menu'))`), litem = re => `[...${M}.querySelectorAll('.ctx-item')].find(b => ${re}.test(b.textContent))`, ltoast = () => P.ev(`(t => t.hidden ? '' : t.querySelector('.toast-msg').textContent)(${M}.querySelector('.toast'))`), lundo = () => on(`[...${M}.querySelectorAll('.toast button')].find(b => b.textContent === 'Undo' && !b.hidden)`);
    const right_ = async id => { await P.ev(`await ${K}.promptmgr.openContextMenu('${id}', 500, 200); 'ok'`); await sleep(150); };
    check('the same branch in SillyTavern\'s list', await lbranch('pv-style') === '2/3' || await lbranch('pv-style') === '3/3', await lbranch('pv-style')); check('none where there are no versions', await lbranch('chatHistory') === '' && await lbranch('nsfw') === '');
    const ls = await whole(); await on(`${li('pv-status')}.querySelector('.stdesk-pm-ver')`); check('it opens the same menu', await litems() === 'Original|*Version 2|New version|Show versions in Quick settings', await litems()); await shot('v7-list');
    await on(litem(/^Original/)); check('switched there', await rec('pv-status') === '*Original|Version 2=End with <status>mood</status>.' && await until(`${li('pv-status')}?.querySelector('.stdesk-pm-ver')?.innerText.trim() === '1/2'`, 4000) && !(await st()).open, `${await rec('pv-status')} ${await lbranch('pv-status')}`);
    check('with a notice and Undo', /^“Status” is now “Original”\.$/.test(await ltoast()), await ltoast()); await lundo(); await sleep(400); check('Undo there', await whole() === ls, await rec('pv-status')); check('SillyTavern\'s panel stays open under our menu and notice', await P.ev(`document.querySelector('#left-nav-panel').classList.contains('openDrawer')`));
    await on(`${li('pv-status')}.querySelector('.stdesk-pm-ver')`); await on(`${litem(/^Original/)}.parentElement.querySelector('.ctx-more')`); await on(litem(/^Rename/)); await key('a', 2); await type('First'); await key('Enter'); await sleep(200); check('renamed there, with Undo', /^First=/.test(await rec('pv-status')) && await litems() === 'First|*Version 2|New version|Show versions in Quick settings', `${await rec('pv-status')} ${await litems()}`); await key('Escape'); await lundo(); await sleep(400); check('(back)', await whole() === ls, await differs(ls));
    await right_('pv-length'); check('its right-click menu makes new ones too', /\|New version\|Duplicate/.test(await litems()), await litems()); await on(litem(/^New version/)); check('made', /\*Version 4$/.test(await rec('pv-length')), await rec('pv-length')); await lundo(); await sleep(300);
    await P.ev(`window.__asked = 0; window.confirm = () => { window.__asked++; return true; }; 'ok'`); const ld = await whole(); await right_('pv-status'); await on(litem(/^Duplicate/)); await sleep(400);
    check('Duplicate there is the same as in the editor: switched on, with its regexes', /duplicated/.test(await ltoast()) && /pv-status \S{20,}/.test(await orderNow()) && await P.ev(`Object.values(${S}.extensions.st_desktop_regex.links)[0].length`) === 2, `${await orderNow()} ${await P.ev(`JSON.stringify(${S}.extensions.st_desktop_regex)`)}`); await lundo(); await sleep(400); check('and has Undo', await whole() === ld, await differs(ld));
    { const flip = on => P.ev(`${PM}.getPromptOrderEntry(${PM}.activeCharacter, 'pv-status').enabled = ${on}; 'ok'`); await flip(false); await right_('pv-status'); await on(litem(/^Duplicate/)); await sleep(400); check('a copy of one that is off is off', /-pv-status -\S{20,}/.test(await orderNow()), await orderNow()); await lundo(); await sleep(400); await flip(true); check('(back)', await whole() === ld, await differs(ld)); }
    const theirs = () => P.ev(`document.querySelectorAll('#saved_preset_scripts .regex-script-label').length`), panel0 = await theirs();
    await right_('pv-status'); await on(litem(/^Delete/)); await until(`document.querySelectorAll('#saved_preset_scripts .regex-script-label').length < ${panel0}`, 3000); check('SillyTavern\'s own list of regexes is drawn anew (a switch there writes by place)', panel0 > 0 && await theirs() === await P.ev(`${S}.extensions.regex_scripts.length`), `${panel0} -> ${await theirs()}`); await lundo(); await until(`document.querySelectorAll('#saved_preset_scripts .regex-script-label').length === ${panel0}`, 3000); check('after Undo too', await theirs() === panel0, String(await theirs()));
    await right_('pv-status'); await on(litem(/^Delete/)); await sleep(400); check('Delete there: gone at once, no box that asks', await P.ev(`!${S}.prompts.some(p => p.identifier === 'pv-status') && window.__asked === 0`) && /deleted/.test(await ltoast()), await ltoast()); await lundo(); await sleep(400); check('and Undo brings prompt, versions and regexes back', await whole() === ld, await differs(ld));
    await right_('pv-style'); await on(litem(/^New version/)); await sleep(300); await P.ev(`${PM}.serviceSettings.prompts.find(p => p.identifier === 'pv-length').content += '!'; 'ok'`); await lundo(); await sleep(300); check('something else changed since: Undo leaves it, and says so', /changed since/.test(await ltoast()) && (await textOf('pv-length')).endsWith('!'), await ltoast());

    // A notice from here while the window is opened; the keyboard; the editor switched off and on
    await right_('pv-style'); await on(litem(/^New version/)); await sleep(300); const shown2 = await ltoast(); await open('pv-style'); check('the window opened: the notice here is gone (its Undo would mean something else soon)', /new version/.test(shown2) && await ltoast() === '', `${shown2} / ${await ltoast()}`); await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); await key('z', 2); await P.ev(`${K}.prompteditor.close(); await ${K}.promptmgr.sync(); 'ok'`); await sleep(300);
    const focused = () => P.ev(`(${M}.activeElement?.textContent || document.activeElement?.className || '')`); await P.ev(`${li('pv-status')}.querySelector('.stdesk-pm-ver').focus(); 'ok'`); await key('Enter'); const f1 = await focused(); await key('ArrowUp'); await key('ArrowUp'); const f2 = await focused(); await key('Escape'); check('the menu here with the keyboard: the shown one first, arrows, Escape', f1 === 'Version 2' && f2 === 'Original' && await litems() === '' && /stdesk-pm-ver/.test(await focused()), `${f1} ${f2} ${await focused()}`);
    await P.ev(`${K}.prompteditor.disable(); 'ok'`); check('the editor switched off: no branches', await until(`!document.querySelector('.stdesk-pm-ver')`, 2000)); await P.ev(`${K}.prompteditor.enable({}); 'ok'`); check('switched on: they are back', await until(`!!document.querySelector('.stdesk-pm-ver')`, 3000));

    // ---- A text NemoPresetExt keeps in a file of its own (it gives it when asked, a moment later) ----
    await open('nsfw'); await P.ev(`await (async () => { window.__nemo = window.NemoColdPrompts; const p = ${S}.prompts.find(p => p.identifier === 'nsfw'); p.content = ''; p.nemoPromptBody = { schema: 2 }; window.NemoColdPrompts = { isCold: p => !!p.nemoPromptBody, readBody: async p => { await new Promise(r => setTimeout(r, 200)); return p.nemoPromptBody ? 'Kept elsewhere.' : p.content; } }; })(); 'ok'`);
    await on(`${E}.querySelector('.own')`); await on(item(/^New version/)); await until(`!!${S}.extensions.st_desktop_versions.nsfw`, 4000); check('it is fetched first: both versions have the text, none a mere hint', await rec('nsfw') === 'Original=Kept elsewhere.|*Version 2' && await textOf('nsfw') === 'Kept elsewhere.' && !/nemoPromptBody/.test(await P.ev(`JSON.stringify([${S}.extensions, ${S}.prompts])`)), `${await rec('nsfw')} / ${await textOf('nsfw')}`);
    await P.ev(`await (async () => { const p = ${S}.prompts.find(p => p.identifier === 'main'); p.content = ''; p.nemoPromptBody = { schema: 2 }; window.NemoColdPrompts.readBody = async () => { await new Promise(r => setTimeout(r, 2500)); return 'Late.'; }; })(); 'ok'`);
    await open('main'); await on(`${E}.querySelector('.own')`); await on(item(/^New version/)); await P.ev(`${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await sleep(4000); check('another preset chosen before the text came: that one is left alone', await P.ev(`!${S}.extensions?.st_desktop_versions && ${S}.preset_settings_openai === 'Default' && ${S}.prompts.find(p => p.identifier === 'main').content !== 'Late.'`)); await P.ev(`${pm}.selectPreset(${pm}.findPreset(${JSON.stringify(NAME)})); 'ok'`); await sleep(1500);
    await P.ev(`window.NemoColdPrompts = window.__nemo; 'ok'`);

    // ---- Ask mode ----
    await open('pv-style'); await on(`${row('pv-style')}.querySelector('.branch')`);
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), unknown = (await P.ev(`[...${E}.querySelectorAll('.win :is(button, input, select), .menu button')].filter(b => b.getClientRects().length).map(b => b.dataset.guide || b.className)`)).filter(g => !known.has(g));
    check('ask mode knows every control', !unknown.length, [...new Set(unknown)].join()); await key('Escape');
    await P.ev(`${K}.prompteditor.close(); ${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await sleep(1500); await P.ev(`await (await import('/script.js')).saveSettings(); 'ok'`);
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); }
finish();
