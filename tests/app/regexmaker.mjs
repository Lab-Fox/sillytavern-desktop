// Making a regex without knowing regex (R2): "+ Regex" at a prompt, the fields of a regex, trying it on a reply.
//   node tests/app/regexmaker.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'RM test', EMPTY = 'RM empty';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^RM /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`, PM = `(await import('/scripts/openai.js')).promptManager`, G = `(await import('/scripts/extensions/regex/engine.js'))`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const st = () => P.ev(`${K}.prompteditor.getState()`);
const live = () => P.ev(`(${S}.extensions?.regex_scripts || []).map(r => (r.disabled ? '-' : '') + r.scriptName).join('|')`);
const exact = () => P.ev(`JSON.stringify(${S}.extensions?.regex_scripts)`);
const box = e => P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })(${e})`);
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const on = async e => { await until(`!!(${e})`, 4000); await P.ev(`${e}.scrollIntoView({ block: 'nearest' }); 'ok'`); const [x, y] = await box(e); await mouse('mouseMoved', x, y, { buttons: 0 }); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await sleep(150); };
const drag = async (from, to) => { const f = await box(from), t = await box(to); await mouse('mouseMoved', f[0], f[1], { buttons: 0 }); await mouse('mousePressed', f[0], f[1]); await mouse('mouseMoved', f[0], f[1] - 12); await mouse('mouseMoved', t[0], t[1] - t[3] / 2 + 3); await sleep(120); await mouse('mouseReleased', t[0], t[1] - t[3] / 2 + 3); await sleep(250); };
const key = async (k, modifiers = 0) => { const c = { Escape: 27, ArrowUp: 38, ArrowDown: 40 }[k] || k.toUpperCase().charCodeAt(0); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: c, modifiers }); await sleep(180); };
const item = async re => { const e = `[...${E}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`; if (!await P.ev(`!!${e}`)) { check(`the menu has ${re}`, false, await P.ev(`[...${E}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); return; } await on(e); };
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`;
const row = id => `${PL}.querySelector('.row[data-id="${id}"]')`, AT = `${E}.querySelector('.regex')`, ALL = `${E}.querySelector('.rxall')`;
const rx = (where, id) => `${where}.querySelector('.rx[data-id="${id}"]')`;
const text = async e => (await P.ev(`${e}.hidden ? '' : ${e}.innerText.replace(/\\s+/g, ' ').trim()`));
const open = async id => { await P.ev(`await ${K}.prompteditor.open(${JSON.stringify({ id })}); 'ok'`); await until(`${K}.prompteditor.getState().regex?.ready`, 4000); await sleep(150); };
const list = async () => { await on(`${E}.querySelector('.head .more')`); await item(/^All regexes/); };
const toast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${E}.querySelector('.toast'))`);
const lastMes = () => P.ev(`document.querySelector('#chat .last_mes .mes_text').textContent`);

try {
    a = await launch({ name: 'regexmaker', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 8); await sleep(500);
    await P.ev(`await (async () => {
        const p = ${pm}, G = ${G}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false }); o.push({ identifier: id, enabled: true }); };
        const re = (id, scriptName, findRegex, replaceString, more = {}) => ({ id, scriptName, findRegex, replaceString, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
        add('rm-status', 'Status', 'End every reply with <status>mood</status>. Keep the <status> short.'); add('rm-mood', 'Mood', 'Write (Mood: …) now and then.'); add('rm-plain', 'Style', 'Keep it short.');
        const none = structuredClone(b); b.extensions = { regex_scripts: [re('r-dash', 'No dashes', '/—/g', ', ')] };
        G.allowPresetScripts('openai', ${JSON.stringify(NAME)}); G.disallowPresetScripts('openai', ${JSON.stringify(EMPTY)});
        await p.savePreset(${JSON.stringify(EMPTY)}, none); await p.savePreset(${JSON.stringify(NAME)}, b); p.selectPreset(p.findPreset(${JSON.stringify(NAME)}));
        const c = ${C}, say = (mes, is_user = false) => c.chat.push({ name: is_user ? c.name1 : 'Seraphina', is_user, is_system: false, mes, extra: {}, send_date: Date.now() });
        say('Hello there.', true); say('She waits — a while.\\n\\n<status>**calm**, tired</status>'); await c.saveChat(); await (await import('/script.js')).reloadCurrentChat();
    })(); 'ok'`); await sleep(1500);
    await P.ev(`toastr.options = { ...toastr.options, timeOut: 1 }; toastr.clear(); document.querySelector('#toast-container')?.remove(); 'ok'`); // (SillyTavern's notes lie over our buttons)
    const TOP = `${ALL}.querySelector('.rxmake')`, button = (where, words) => `[...${where}.querySelectorAll('button')].find(b => b.textContent === '${words}')`, f = name => `${ALL}.querySelector('[data-f="${name}"]')`, making = async () => (await st()).regex.making;
    const pick = id => P.ev(`${K}.prompteditor.select('${id}'); 'ok'`), all = () => P.ev(`JSON.parse(JSON.stringify(${S}.extensions?.regex_scripts || []))`), last = async n => (await all()).find(r => r.scriptName === n);
    const links = () => P.ev(`JSON.parse(JSON.stringify(${S}.extensions?.st_desktop_regex?.links || {}))`), shown = () => P.ev(`[...${ALL}.querySelectorAll('.rxtry .shown')].map(n => n.innerHTML).join(' ## ')`), told = () => P.ev(`${ALL}.querySelector('.rxfound')?.textContent || ''`);
    const type = async (e, words) => { await on(e); await P.ev(`(n => { n.focus(); n.select?.(); })(${e}); 'ok'`); await P.send('Input.insertText', { text: words }); if (!words) await key('Delete'); await sleep(350); };
    const tried = async (re, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (re.test(await shown())) return true; return false; }, says = async (re, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (re.test(await told())) return true; return false; };

    // ---- Where the button is ----
    await open('rm-plain'); check('a prompt that names no format: nothing there', await text(AT) === '', await text(AT));
    await pick('rm-mood'); check('a format that is not sure: nothing there', await text(AT) === '', await text(AT)); await on(`${E}.querySelector('.own')`); await item(/^Quick Regex/); check('but its menu has it', (await making())?.id === 'rm-mood'); await key('Escape');
    check('Escape: back at the text', !(await making()) && await P.ev(`${ALL}.hidden && !${E}.querySelector('.text').hidden`) && (await st()).open);
    await pick('rm-status'); check('a format of the replies: "+ Regex"', await text(AT) === '+ Regex', await text(AT)); await shot('m1-button');

    // ---- The two questions ----
    const before = await exact(); await on(button(AT, '+ Regex')); check('it found the format', (await making())?.f === '<status>' && (await text(ALL)).startsWith('Quick Regex for “Status” Full editor'), JSON.stringify(await making()));
    check('a box, as SillyTavern draws it: bold is bold', await tried(/<div[^>]*border[^>]*>[\s\S]*<strong>calm<\/strong>, tired/), await shown()); check('the other regexes run too', /She waits\s*, {1,2}a while/.test(await shown()), await shown());
    check('it says where it is found', await says(/^Found in 1 of the last \d+ replies\.$/), await told()); check('nothing is changed yet', await exact() === before); await shot('m2-box');
    check('its border can be seen', await P.ev(`(c => { const n = c.match(/[\\d.]+/g).map(Number); return n.length === 4 && n[3] > 0.2 && Math.max(...n.slice(0, 3)) > 0.5; })(getComputedStyle(${ALL}.querySelector('.rxtry .shown div[style]')).borderTopColor)`), await P.ev(`getComputedStyle(${ALL}.querySelector('.rxtry .shown div[style]')).borderTopColor`));
    check('the text can be read', await P.ev(`getComputedStyle(${f('try')}).color === getComputedStyle(${E}.querySelector('.rxmake')).color`));
    await on(button(TOP, 'Hidden')); check('hidden', await tried(/^(?![\s\S]*calm)[\s\S]*a while/), await shown()); await on(button(TOP, 'Folded')); check('folded', await tried(/<details><summary>Status<\/summary>[\s\S]*<strong>calm/), await shown());
    await on(button(TOP, 'Only the last')); check('what the AI gets later: without it', await tried(/## (?![\s\S]*calm)[\s\S]*a while/) && /Outgoing Prompt, later/.test(await text(TOP)), await shown()); await shot('m3-fold-last');
    await type(f('last'), '2'); await on(button(TOP, 'Unchanged')); check('as it is: only for the AI', await tried(/^(?![\s\S]*##)[\s\S]*a while/), await shown()); await on(button(TOP, 'Kept')); check('nothing chosen: nothing to add', await P.ev(`${button(ALL, 'Add')}.disabled`));
    await on(button(TOP, 'Folded')); await on(button(TOP, 'Only the last')); await on(button(ALL, 'Add'));
    const a1 = await all(), l1 = await links(), fold = a1.find(r => r.scriptName === 'Status: folded'), sent = a1.find(r => r.scriptName === 'Status: only the last 2 sent');
    check('two regexes, both attached to the prompt', a1.length === 3 && !!fold && !!sent && fold.markdownOnly && !fold.promptOnly && sent.promptOnly && !sent.markdownOnly && sent.minDepth === 4 && [fold, sent].every(r => l1[r.id]?.join() === 'rm-status'), JSON.stringify([a1.map(r => r.scriptName), l1]));
    check('back at the prompt, with a way back', /^2 regexes/.test(await text(AT)) && await toast() === 'Added, 2 regexes.Undo' && /Status: folded/.test(await text(AT)), `${await text(AT)} ${await toast()}`); await shot('m4-added');
    await key('z', 2); check('one step back takes both', await exact() === before && !Object.keys(await links()).length); await key('y', 2); check('and forward', (await all()).length === 3 && Object.keys(await links()).length === 2);

    // (before anybody clicked "More": it opens by itself only where something in it is set)
    const named_ = n => `[...${ALL}.querySelectorAll('.rx .name')].find(b => b.textContent === '${n}')`; await list(); await on(named_('Status: only the last 2 sent')); const deep = await P.ev(`${f('minDepth')}?.value`); await on(named_('Status: folded')); check('"More" is open by itself where a depth is set, and closed where nothing is', deep === '4' && !await P.ev(`!!${f('minDepth')}`), String(deep)); await on(named_('Status: folded'));

    // ---- Typed in plain words, on a text of one's own ----
    await pick('rm-mood'); await on(`${E}.querySelector('.own')`); await item(/^Quick Regex/); await type(f('typed'), '(Mood: …)'); check('typed: understood', (await making())?.f === '(Mood: …)', JSON.stringify(await making()));
    check('no reply has it: an example', await tried(/Mood: /) && /An example/.test(await text(TOP)) && await says(/^Not in the last \d+ replies\.$/), `${await text(TOP)} ${await told()}`);
    await type(f('try'), 'One (Mood: glad) two'); check('a text of one\'s own', await tried(/One[\s\S]*glad[\s\S]*two/) && /Your text/.test(await text(TOP)), await shown());
    await on(button(TOP, 'Hidden')); check('another choice keeps the text', await tried(/One\s*two/) && await P.ev(`${f('try')}.value`) === 'One (Mood: glad) two', await shown());
    await type(f('typed'), '/(a+)+$/'); await type(f('try'), 'a'.repeat(40) + 'b'); check('a pattern that hangs is stopped', await says(/takes too long/), await told()); check('and can\'t be added', await P.ev(`${button(ALL, 'Add')}.disabled && ${button(ALL, 'Full editor')}.disabled`));
    await type(f('typed'), ''); await P.send('Input.imeSetComposition', { text: 'むー', selectionStart: 2, selectionEnd: 2 }); await P.send('Input.insertText', { text: 'ムード' }); await sleep(300); check('a word put together from several keys counts', await P.ev(`${f('typed')}.value`) === 'ムード' && !(await P.ev(`${button(ALL, 'Add')}.disabled`))); await type(f('typed'), '/(/'); check('a broken one: said, and not to be added', await says(/broken/) && await P.ev(`${button(ALL, 'Add')}.disabled`), await told()); await shot('m5-broken');
    await type(f('typed'), '(Mood: …)'); await type(f('try'), 'One (Mood: glad) two'); await on(button(ALL, 'Full editor'));
    const mood = await last('Mood: hidden'); check('"Full editor": added, attached and open in the list', !!mood && (await links())[mood.id]?.join() === 'rm-mood' && (await st()).regex.open === mood.id && await P.ev(`!!${f('findRegex')}`), JSON.stringify((await st()).regex)); await shot('m6-form');

    // ---- The fields ----
    await type(f('replaceString'), '[$1]'); check('the text on the right follows while typing', await tried(/\[/), await shown()); check('not kept before the field is left', (await last('Mood: hidden')).replaceString === '');
    await on(f('scriptName')); check('left: kept', (await last('Mood: hidden')).replaceString === '[$1]'); check('and the next field has the focus', await until(`${E}.activeElement === ${f('scriptName')}`, 2000));
    await type(f('scriptName'), 'My mood'); await on(f('promptOnly')); await sleep(200);
    const m2 = await last('My mood'); check('name and Ephemerality', !!m2 && m2.markdownOnly && m2.promptOnly && m2.id === mood.id && (await links())[mood.id]?.join() === 'rm-mood', JSON.stringify(m2));
    await type(f('replaceString'), '[$1$2]'); check('$2 without a second ( ): said', await says(/^“\$2” needs its own/), await told()); await on(button(ALL, 'More')); check('a button clicked right out of a field works at once, and the field counts', await until(`!!${f('minDepth')}`, 2000) && (await last('My mood')).replaceString === '[$1$2]');
    check('SillyTavern\'s own names, each with a "?" that explains it', await P.ev(`[...${ALL}.querySelectorAll('.rx.open .rxform > span')].map(n => n.textContent + (n.title && n.querySelector('.fa-circle-question') ? '?' : '')).join('|')`) === 'Script Name?|Find Regex?|Replace With?|Affects?|Ephemerality?|Attached to?||Trim Out?|Min Depth?|Max Depth?|Macros in Find Regex?|', await P.ev(`[...${ALL}.querySelectorAll('.rx.open .rxform > span')].map(n => n.textContent + (n.title && n.querySelector('.fa-circle-question') ? '?' : '')).join('|')`));
    await type(f('replaceString'), '[$1]'); await type(f('minDepth'), '4'); await on(f('scriptName')); await type(f('maxDepth'), '6'); await on(f('scriptName')); await type(f('trimStrings'), 'x\ny'); await on(f('scriptName')); await on(f('place1')); await sleep(200);
    const m3 = await last('My mood'); check('the rest behind "More"', m3.minDepth === 4 && m3.maxDepth === 6 && m3.trimStrings.join() === 'x,y' && m3.placement.join() === '1,2', JSON.stringify(m3)); await shot('m7-more');
    await type(f('minDepth'), ''); await on(f('scriptName')); check('emptied: no limit', (await last('My mood')).minDepth === null);
    await on(`${ALL}.querySelector('.rxsay')`); await key('z', 2); check('each is one step back', (await last('My mood')).minDepth === 4);
    await type(f('findRegex'), '/x*/g'); check('a pattern that fits nothing', await says(/where nothing stands/), await told()); await key('s', 2); check('Ctrl+S keeps what stands in a field', await until(`(${S}.extensions.regex_scripts.find(r => r.scriptName === 'My mood')).findRegex === '/x*/g'`, 4000) && await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).extensions.regex_scripts.some(r => r.findRegex === '/x*/g')`, 6000));
    await type(f('minDepth'), ''); await type(f('replaceString'), 'x'); await type(f('try'), ''); await sleep(700); check('its text emptied: it stays empty while somebody is in it', await P.ev(`${f('try')}.value`) === ''); await on(f('scriptName')); check('then a message again', await until(`/She waits|Hello/.test(${f('try')}.value)`, 4000)); await type(f('findRegex'), '/<status>[^]*?<\\/status>/g'); check('another regex was faster: named, with a way to it', await says(/^“Status: folded” changes it before.*Show it$/), await told());
    await type(f('findRegex'), '/[\\s\\S]+/g'); check('takes everything: said', await says(/almost all of it/), await told()); await type(f('findRegex'), '/ok/g'); await on(f('scriptName'));
    await pick('rm-status'); if (!/Status: folded/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`); await on(`[...${AT}.querySelectorAll('.rx .name')].find(b => b.textContent === 'Status: folded')`); await on(button(AT, 'Edit')); check('"Edit" at a prompt leads there', (await st()).regex.open === fold.id && await P.ev(`${f('scriptName')}?.value`) === 'Status: folded'); check('its text is SillyTavern\'s own again', (await last('Status: folded')).replaceString === fold.replaceString);

    // ---- Found by the review ----
    const R1 = `${ALL}.querySelector('.rx.open')`, openOne = async n => { await on(`[...${ALL}.querySelectorAll('.rx .name')].find(b => b.textContent === '${n}')`); await sleep(150); };
    await list(); await openOne('No dashes'); await type(f('replaceString'), 'q1'); await on(`${R1}.querySelector('.sw')`); let d = await last('No dashes'); check('the switch, straight out of a field: both count', d.disabled && d.replaceString === 'q1', JSON.stringify(d)); await on(`${R1}.querySelector('.sw')`);
    await type(f('replaceString'), 'q2'); await on(f('place6')); d = await last('No dashes'); check('a tick, straight out of a field', !d.disabled && d.replaceString === 'q2' && d.placement.join() === '2,6', JSON.stringify(d));
    await type(f('replaceString'), 'q3'); await on(`[...${R1}.querySelectorAll('.rxmore p button')].find(b => b.textContent === 'Delete')`); check('Delete, straight out of a field: it is gone', !(await last('No dashes')) && /deleted/.test(await toast()), await toast()); await key('z', 2); check('and back, with what was typed', (await last('No dashes'))?.replaceString === 'q3');
    await key('s', 2); await until(`${E}.querySelector('.save').disabled`, 6000); await sleep(300); if (!await P.ev(`!!${R1}`)) await openOne('No dashes'); await type(f('replaceString'), 'q4'); await key('s', 2); check('Ctrl+S right out of a field on a preset without changes: saved', await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).extensions.regex_scripts.some(r => r.replaceString === 'q4')`, 6000));
    await type(f('try'), 'a'.repeat(40) + 'b'); await type(f('findRegex'), '/(a+)+$/'); await on(f('scriptName')); check('a hanging pattern in the form is switched off, and it says so', await until(`${S}.extensions.regex_scripts.find(r => r.scriptName === 'No dashes').disabled`, 4000) && /takes too long, so it is off/.test(await toast()), await toast()); await type(f('findRegex'), '/—/g'); await type(f('try'), ''); await on(f('scriptName')); await on(`${R1}.querySelector('.sw')`); await sleep(700); check('mended: it can be on again', !(await last('No dashes')).disabled);
    await P.ev(`await (async () => { const S = ${S}; S.extensions = { ...S.extensions, regex_scripts: S.extensions.regex_scripts.map(r => (r.scriptName === 'No dashes' ? { ...r, replaceString: 'a\\r\\nb' } : r)) }; })(); 'ok'`); await pick('rm-plain'); await list(); if (!await P.ev(`!!${R1}`)) await openOne('No dashes'); const crlf = await exact(); await on(f('replaceString')); await on(f('scriptName')); await sleep(200); check('Windows line ends: looked at is not changed', await exact() === crlf);
    await on(`${ALL}.querySelector('.rxtop .ico')`); await item(/^Quick Regex/); await type(f('typed'), '<own>'); await type(f('try'), 'my <own>text</own>'); await on(button(ALL, 'Full editor')); check('its text comes along, also when another one was open', await until(`${f('try')}?.value === 'my <own>text</own>'`, 3000), await P.ev(`${f('try')}?.value`)); await key('z', 2);

    // ---- The full editor (Batch 58) ----
    const ALLRX = `${ALL}.querySelector('.rx.open')`, ticks = () => P.ev(`['markdownOnly', 'promptOnly'].map(n => ${ALLRX}.querySelector('[data-f="' + n + '"]').checked).join()`), warns = () => P.ev(`${ALLRX}.querySelector('.rxwarn')?.textContent || ''`), folds = () => P.ev(`[...${ALLRX}.querySelectorAll('button')].find(b => b.getAttribute('aria-expanded') && /^(More|Less)$/.test(b.textContent))?.textContent`);
    await key('Escape'); await pick('rm-status'); const n0 = (await all()).length; await on(`${E}.querySelector('.own')`); await item(/^Quick Regex/); const topAt = await P.ev(`(b => { const r = b.getBoundingClientRect(), p = ${E}.querySelector('.rxall').getBoundingClientRect(); return [r.top - p.top, p.right - r.right]; })(${button(ALL, 'Full editor')})`);
    check('"Full editor" stands at the top right', topAt[0] < 60 && topAt[1] < 60, topAt.join()); check('the form shows the pattern it makes', /<status/.test(await P.ev(`${ALL}.querySelector('.rxform code').textContent`)), await P.ev(`${ALL}.querySelector('.rxform code').textContent`)); await shot('m8-quick');
    check('every choice says what it does', await P.ev(`[...${TOP}.querySelectorAll('.set button')].slice(-7).every(b => b.title) && [...${TOP}.querySelectorAll('.rxform > span')].every(s => s.title)`)); await key('Escape');
    await on(`${E}.querySelector('.own')`); await item(/^New regex/); await sleep(300); const empty = (await all()).find(r => !r.findRegex);
    check('"New regex": an empty one in the full editor, attached, only for the eye', (await all()).length === n0 + 1 && !!empty && empty.markdownOnly && !empty.promptOnly && (await links())[empty.id]?.join() === 'rm-status' && (await st()).regex.open === empty.id, JSON.stringify(empty)); check('and one can type at once', await until(`${E}.activeElement === ${f('findRegex')}`, 2000)); check('it looks for nothing yet: said', await says(/looks for nothing yet/), await told());
    check('Ephemerality: what you see only', await ticks() === 'true,false' && await warns() === '', `${await ticks()} ${await warns()}`); await on(f('markdownOnly')); await sleep(200); check('none ticked: it says that messages are changed for good', await ticks() === 'false,false' && /for good/.test(await warns()), `${await ticks()} ${await warns()}`); await shot('m9-full'); await on(f('promptOnly')); await sleep(200); check('ticked again: no warning', await ticks() === 'false,true' && await warns() === '');
    if (await folds() === 'More') await on(button(ALLRX, 'More')); await type(f('maxDepth'), '0'); await on(f('scriptName')); check('0 is the last message, as in SillyTavern', (await all()).find(r => r.id === empty.id).maxDepth === 0, JSON.stringify((await all()).find(r => r.id === empty.id))); check('and it is shown as 0', await P.ev(`${f('maxDepth')}.value`) === '0');
    for (let i = 0; i < 12 && (await all()).some(r => r.id === empty.id); i++) await key('z', 2); await on(`${ALL}.querySelector('.rxsay')`); for (let i = 0; i < 12 && (await all()).some(r => r.id === empty.id); i++) await key('z', 2); check('Undo takes it back to nothing', (await all()).length === n0, String((await all()).length));

    // ---- One that belongs to no prompt ----
    await list(); await on(`${ALL}.querySelector('.rxtop .ico')`); await item(/^Quick Regex/); check('from the list: nothing to choose from, type it', (await making())?.id === '' && await P.ev(`${button(ALL, 'Add')}.disabled`)); await type(f('typed'), '<status>'); await key('Enter');
    const free = await last('Status: box'); check('Enter adds it, attached to nothing', !!free && !(await links())[free.id] && !(await making()), JSON.stringify(await links()));

    // ---- A preset without any ----
    await P.ev(`await ${K}.prompteditor.close(); 'ok'`); check('closed: SillyTavern shows it in the chat', await until(`!!document.querySelector('#chat .last_mes .mes_text details')`, 6000), await P.ev(`document.querySelector('#chat .last_mes .mes_text').innerHTML.slice(0, 300)`));
    await P.ev(`${pm}.selectPreset(${pm}.findPreset(${JSON.stringify(EMPTY)})); 'ok'`); await sleep(1500); await open('rm-status'); check('a preset without regexes: the button too', await text(AT) === '+ Regex', await text(AT)); await on(button(AT, '+ Regex')); await on(button(ALL, 'Add'));
    check('its first one runs at once', (await all()).length === 1 && await P.ev(`${G}.isPresetScriptsAllowed('openai', ${JSON.stringify(EMPTY)})`) && await toast() === 'Added.Undo', await toast());
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), guide = async () => (await P.ev(`[...${E}.querySelectorAll('button, input, select, textarea')].map(e => e.dataset.guide || e.closest('[data-guide]')?.dataset.guide || 'none: ' + e.className)`)).filter(i => !known.has(i));
    await on(button(AT, '+ Regex')); const g1 = await guide(); await list(); await on(`${ALL}.querySelector('.rx .name')`); const g2 = await guide(); check('ask mode knows every control', !g1.length && !g2.length, [...new Set([...g1, ...g2])].join('|'));
    // (the clone is used again: back to its own preset, and SillyTavern has saved that)
    await P.ev(`${K}.prompteditor.close(); ${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await sleep(1500); await P.ev(`await (await import('/script.js')).saveSettings(); 'ok'`); check('(back on the own preset)', await live() === '');
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); }
finish();
