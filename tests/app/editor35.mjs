// The prompt editor with more room (Batch 35): the whole page, lines to drag, who and where in one click, On and Changed,
// letters to read, regexes in plain words, versions with a star in the AI's panel, all to their original and back, thoughts.
//   node tests/app/editor35.mjs [--shots <folder>] [--part 1|2]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK } from './lib.mjs';
import { openTestChat, skipWelcome, plainClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const part = Number(process.argv[process.argv.indexOf('--part') + 1]) || 0;
if (!part) process.exit([1, 2].map(n => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--part', n, ...process.argv.slice(2)], { stdio: 'inherit' }).status).some(Boolean) ? 1 : 0);
skipWelcome(CLONE); process.on('exit', plainClone(CLONE));
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '', J = JSON.stringify;
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'E35 test';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^E35 /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, PL = `document.querySelector('[data-stdesk-part="promptlist"]').shadowRoot`, T = `${E}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`, L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, PM = `(await import('/scripts/openai.js')).promptManager`;
const READY = `!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const box = e => P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })(${e})`);
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !more.buttons ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const on = async (e, times = 1) => { if (!await until(`!!(${e})`, 3000)) { check(`there: ${e.slice(-70)}`, false); return; } await P.ev(`${e}.scrollIntoView({ block: 'nearest' }); 'ok'`); const [x, y] = await box(e); await mouse('mouseMoved', x, y, { buttons: 0 }); for (let i = 1; i <= times; i++) { await mouse('mousePressed', x, y, { clickCount: i }); await mouse('mouseReleased', x, y, { clickCount: i }); } await sleep(220); };
const drag = async (e, dx, dy) => { const [x, y] = await box(e); await mouse('mouseMoved', x, y, { buttons: 0 }); await mouse('mousePressed', x, y); for (let i = 1; i <= 5; i++) { await mouse('mouseMoved', x + dx * i / 5, y + dy * i / 5, { buttons: 1 }); await sleep(20); } await mouse('mouseReleased', x + dx, y + dy); await sleep(220); };
const key = async (k, modifiers = 0) => { const c = { Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35 }[k] || k.toUpperCase().charCodeAt(0); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: c, modifiers }); await sleep(180); };
const q = s => `${E}.querySelector(${J(s)})`, wide = s => P.ev(`Math.round(${q(s)}?.getBoundingClientRect().width || 0)`), high = s => P.ev(`Math.round(${q(s)}?.getBoundingClientRect().height || 0)`);
const words = (root, s, t) => `[...${root}.querySelectorAll(${J(s)})].find(b => b.textContent.trim().startsWith(${J(t)}))`;
const item = async t => { const e = words(E, '.menu .item', t); if (!await until(`!!${e}`, 1500)) { check(`the menu has “${t}”`, false, await P.ev(`[...${E}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); return; } await on(e); };
const prompt = id => P.ev(`(p => p && ({ ...p }))(${PM}.getPromptById(${J(id)}))`), rows = () => P.ev(`[...${PL}.querySelectorAll('.row .name')].map(r => r.textContent).join('|')`);
const open = async (id, more = '') => { await P.ev(`await ${K}.prompteditor.open({ id: ${J(id)}${more} }); 'ok'`); await until(`${T}.querySelector('.cm-content') && ${K}.prompteditor.getState().current === ${J(id)}`); await sleep(350); };
const close = async () => { await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(250); };
const size = (w, h = 900) => P.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
const toast = () => P.ev(`(t => (t.hidden ? '' : t.textContent))(${q('.toast')})`), vers = id => P.ev(`(v => v && ({ on: v.on, star: v.star, back: v.back, n: v.list.length }))(${C}.chatCompletionSettings.extensions?.st_desktop_versions?.[${J(id)}])`);

try {
    a = await launch({ name: `editor35-${part}`, settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(READY, 90000); await size(1500); await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await openTestChat(P, 6); await sleep(500);
    await P.ev(`for (const k of ['stdesk-pe', 'stdesk-ide-type']) localStorage.removeItem(k); await (async () => { const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content, more = {}, enabled = true) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more }); o.push({ identifier: id, enabled }); };
        add('e-style', 'Writing style', 'Write {{setvar::mood::dark}}short.'); add('e-status', 'Status block', 'End with <status>mood</status>. ' + 'A long rule about the block, so there is something to read. '.repeat(60)); add('e-off', 'Not now', 'Off.', {}, false); add('e-think', 'Thinking', 'First think in <cot> your plan </cot>.'); add('e-reads', 'Reader', 'The mood is {{getvar::mood}}.');
        const rx = (id, find, put, more = {}) => ({ id, scriptName: id, findRegex: find, replaceString: put, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
        b.extensions = { regex_scripts: [rx('Fold status', '/<status>([\\\\s\\\\S]*?)<\\\\/status>/gi', '<details><summary>S</summary>$1</details>'), rx('Drop status', '/<status>[\\\\s\\\\S]*?<\\\\/status>/gi', '', { markdownOnly: false, promptOnly: true }), ...Array.from({ length: 10 }, (_, i) => rx('Status ' + i, '/<status>\\\\s*key' + i + ':([^<]*)<\\\\/status>/g', 'Line ' + i + ' $1'))] };
        (await import('/scripts/extensions/regex/engine.js')).allowPresetScripts('openai', ${J(NAME)}); await p.savePreset(${J(NAME)}, b); p.selectPreset(p.findPreset(${J(NAME)})); })(); 'ok'`); await until(`${pm}.getSelectedPresetName() === ${J(NAME)}`); await sleep(1500);
    await P.ev(`window.__err = []; addEventListener('error', e => __err.push(e.message)); addEventListener('unhandledrejection', e => __err.push(String(e.reason?.stack || e.reason))); 'ok'`);
    await open('e-status');
    if (!await P.ev(`${K}.prompteditor.getState().open`)) check('the editor opens', false, await P.ev(`JSON.stringify([${C}.mainApi, [...document.querySelectorAll('dialog[open]')].map(d => d.innerText.slice(0, 160)), ${pm}.getSelectedPresetName(), !!${PM}?.serviceSettings, __err])`));

    if (part === 1) {
        // ---- Room ----
        const w0 = await wide('.win'); await on(q('.full')); const most = await wide('.win'); check('as wide as it gets, beside the list', most > w0 + 200 && most <= 1500 - await P.ev(`Math.round(document.querySelector('#left-nav-panel').getBoundingClientRect().right)`) + 1 && await high('.win') >= 870, `${w0} -> ${await wide('.win')} x ${await high('.win')}`); await shot('1-whole-page');
        await close(); await open('e-status'); check('and it stays that way', await wide('.win') === most); await on(q('.full')); check('small again', await wide('.win') === w0, `${await wide('.win')}`);
        const p0 = await wide('.win'); await drag(q('.split.edge'), 120, 0); const p1 = await wide('.win'); check('the text pane is as wide as it was dragged', Math.abs(p1 - p0 - 120) < 6, `${p0} -> ${p1}`);
        await close(); await open('e-status'); check('and stays as wide', Math.abs(await wide('.win') - p1) < 4, `${await wide('.win')}`);
        await drag(q('.split.edge'), -900, 0); check('the text keeps its room', await wide('.win') >= 340, `${await wide('.win')}`);
        await on(q('.split.edge'), 2); check('clicked twice: as it came', Math.abs(await wide('.win') - p0) < 4, `${await wide('.win')}`);
        await P.ev(`${q('.split.edge')}.focus(); 'ok'`); await key('ArrowRight'); await key('ArrowRight'); check('with the arrow keys', Math.abs(await wide('.win') - p0 - 40) < 4, `${await wide('.win')}`); check('and it says so', await P.ev(`(n => n.getAttribute('role') === 'separator' && Number(n.getAttribute('aria-valuenow')) >= 340)(${q('.split.edge')})`)); await on(q('.split.edge'), 2);

        // ---- Who and where ----
        const seg = t => words(E, '.who button', t); await on(seg('User')); await on(seg('In the chat')); let p = await prompt('e-status'); check('who and where, one click each', p.role === 'user' && p.injection_position === 1 && p.injection_depth === 4, J(p).slice(0, 200));
        await P.ev(`(i => { i.focus(); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })(${q('.who input')})`); await sleep(250); check('how far from the end', (await prompt('e-status')).injection_depth === 2 && await P.ev(`${E}.activeElement?.matches('.who input')`)); await shot('2-who');
        check('the rare ones stand behind More', await P.ev(`${q('.how')}.textContent`) === 'More'); await on(q('.how')); await on(`${E}.querySelector('.where .kinds input')`); check('and it says what is set there', /^Only for /.test(await P.ev(`${q('.how')}.textContent`)), await P.ev(`${q('.how')}.textContent`)); await on(q('.how'));
        await P.ev(`${q('.win')}.focus(); 'ok'`); for (let i = 0; i < 4; i++) await key('z', 2); p = await prompt('e-status'); check('Undo, step by step', p.role === 'system' && Number(p.injection_position || 0) === 0 && !p.injection_trigger?.length, J(p).slice(0, 220)); check('the buttons follow', await P.ev(`[...${E}.querySelectorAll('.who button.on')].map(b => b.textContent).join('|')`) === 'System|In this order', await P.ev(`[...${E}.querySelectorAll('.who button.on')].map(b => b.textContent).join('|')`));

        // ---- On, Changed ----
        const only = t => words(PL, '.only', t), all = await rows(); await on(only('On')); const ons = await rows(); check('only those that are on', !ons.includes('Not now') && ons.includes('Writing style') && all.includes('Not now'), ons);
        await on(`${PL}.querySelector('.row[data-id="e-think"] .sw')`); check('switched off it stays where it is', (await rows()) === ons); await on(only('Changed')); check('only what changed', (await rows()) === 'Thinking', await rows()); await shot('3-changed');
        await key('Escape'); check('Esc: all of them again', (await rows()) === all && await P.ev(`${K}.prompteditor.getState().open`)); await on(`${PL}.querySelector('.row[data-id="e-think"] .sw')`); await on(only('Changed')); check('nothing changed: it says so', (await P.ev(`${PL}.querySelector('.list').textContent`)).includes('Nothing changed'), await rows()); await on(only('Changed'));

        // ---- Letters to read ----
        const font = () => P.ev(`getComputedStyle(${T}.querySelector('.cm-content')).fontFamily`); check('the text has the letters of the page', !/mono|Consolas/i.test(await font()), await font()); await on(q('.own')); await item('Fixed width letters'); check('or fixed width', /mono|Consolas/i.test(await font()), await font()); await on(q('.own')); await item('Larger text');
        await close(); await open('e-status'); check('kept', /mono|Consolas/i.test(await font()) && await P.ev(`getComputedStyle(${T}.querySelector('.cm-content')).fontSize`) === '15px', `${await font()} ${await P.ev(`getComputedStyle(${T}.querySelector('.cm-content')).fontSize`)}`); await on(q('.own')); await item('Fixed width letters');

        // ---- A small window ----
        await size(900, 700); await sleep(300); const out = await P.ev(`[...${E}.querySelectorAll('.win button, .win input, .win .split')].filter(b => b.getClientRects().length).filter(b => { const r = b.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1; }).map(b => b.className)`); check('900 wide: everything has its place', out.length === 0 && await high('.text') > 90, `${out.join('|')} ${await high('.text')}`); await shot('4-small');
        await size(640, 700); await sleep(300); check('640 wide: over the chat, no edge splitter', !await wide('.split.edge') && await high('.text') > 60 && await wide('.win') >= 575, `${await wide('.split.edge')} ${await high('.text')} ${await wide('.win')}`); await size(1500);
    }

    if (part === 2) {
        // ---- Regexes ----
        await on(q('.rxline .fold')); await until(`${E}.querySelectorAll('.regex .rx').length === 12`); const say = n => P.ev(`(r => r?.textContent)([...${E}.querySelectorAll('.regex .rx')].find(r => r.querySelector('.name').textContent === ${J(n)})?.querySelector('.rxsays'))`);
        check('a regex says what it does', await say('Fold status') === '<status> … </status> → folded' && await say('Drop status') === '<status> … </status> → not sent' && /“Line 3 …”$/.test(await say('Status 3')), `${await say('Fold status')} | ${await say('Drop status')} | ${await say('Status 3')}`); await shot('5-regexes');
        const h0 = await high('.regex'); await drag(q('.split.level'), 0, -150); const h1 = await high('.regex'); check('their part is as high as it was dragged', Math.abs(h0 - h1 - 150) < 5, `${h0} -> ${h1}`); await drag(q('.split.level'), 0, 600); if (!await high('.regex')) { await shot('x'); console.log(await P.ev(`JSON.stringify([${K}.prompteditor.getState(), ${q('.backdrop')}.hidden, ${q('.regex')}.outerHTML.slice(0, 200), localStorage.getItem('stdesk-pe')])`)); } check('never higher than what there is, and the text stays', await P.ev(`(r => r.scrollHeight - r.clientHeight < 2 || r.clientHeight > 300)(${q('.regex')})`) && await high('.text') > 90, `${await high('.regex')} ${await high('.text')}`); await on(q('.split.level'), 2); check('clicked twice: as it came', Math.abs(await high('.regex') - h0) < 3);
        await on(q('.rxline .rxtexts')); check('their texts, without opening one', (await P.ev(`${E}.querySelectorAll('.regex .rxread').length`)) === 12 && (await P.ev(`${q('.regex .rxread')}.innerText`)).includes('<details>')); await shot('6-texts'); await on(q('.rxline .rxtexts')); check('and away again', !await P.ev(`!!${q('.regex .rxread')}`));
        await on(q('.more')); await item('All regexes'); const more = await P.ev(`(r => [r.length, r[0].querySelector('.rxsays').textContent])([...${E}.querySelectorAll('.rxall .rx')])`); check('in the list of all of them too', more[0] === 12 && /folded$/.test(more[1]), J(more)); await shot('7-all');
        const many = await P.ev(`await (async () => { const s = ${C}.chatCompletionSettings, was = s.extensions, l = was.regex_scripts; s.extensions = { ...was, regex_scripts: Array.from({ length: 490 }, (_, i) => ({ ...l[i % 12], id: 'm' + i })) }; const b = ${words(E, '.rxall .rxtexts', 'Show')}, t = performance.now(); b.click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); const a = performance.now() - t, n = ${E}.querySelectorAll('.rxall .rxread').length; ${words(E, '.rxall .rxtexts', 'Hide')}.click(); s.extensions = was; return [n, Math.round(a)]; })()`); check('490 of them with their texts: quick', many[0] === 490 && many[1] < 700, J(many));
        await key('Escape'); await key('Escape');

        // ---- Thoughts ----
        await open('e-think'); const note = () => P.ev(`(n => (n.hidden ? '' : n.textContent))(${q('.note')})`); check('the prompt that names the thoughts says so', (await note()).includes('<cot> … </cot>') && (await note()).includes('stand in the reply'), await note()); await shot('8-thoughts'); await on(words(E, '.note button', 'Keep them apart')); check('kept apart, in the preset', await until(`${C}.chatCompletionSettings.extensions.st_desktop_thinking?.prefix === '<cot>'`) && await until(`${q('.note')}.textContent.includes('kept apart')`), await note()); await open('e-reads'); check('not at another prompt', !await note());

        // ---- A star ----
        await open('e-style'); await on(q('.own')); await item('New version'); await sleep(200); await P.send('Input.insertText', { text: 'Mine: ' }); await sleep(500); await on(q('.vstar')); check('the star', (await vers('e-style'))?.star === true && await P.ev(`${q('.vstar')}.getAttribute('aria-pressed')`) === 'true', J(await vers('e-style'))); await shot('9-star'); await close();
        const panel = () => on(`${L}.querySelector('[data-guide="layout-chip-ai"]')`); if (!await P.ev(`(p => !!p?.getClientRects().length)(${QUICK}.querySelector('.ai-panel'))`)) await panel();
        const sel = `${QUICK}.querySelector('.ai-panel select[data-id="e-style"]')`; check('the AI\'s panel has it', await until(`!!${sel}`, 4000), await P.ev(`${QUICK}.querySelector('.ai-panel')?.innerText.slice(0, 200)`)); await shot('10-panel');
        const pick = v => P.ev(`(s => { s.value = [...s.options].find(o => o.textContent === ${J(v)}).value; s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })(${sel})`); await pick('Original'); check('switched there', await until(`${PM}.getPromptById('e-style').content === 'Write {{setvar::mood::dark}}short.'`)); await pick('Version 2'); check('and back', await until(`${PM}.getPromptById('e-style').content.includes('Mine: ')`)); check('the star is still there', (await vers('e-style')).star === true);

        // ---- All to their original and back ----
        const mine = (await prompt('e-style')).content; await open('e-reads'); await on(q('.own')); await item('New version'); await P.send('Input.insertText', { text: 'Also mine. ' }); await sleep(500); await on(q('.more')); await item('All to their original'); check('all show their original', (await prompt('e-style')).content.startsWith('Write') && (await prompt('e-reads')).content.startsWith('The mood') && /2 prompts show their original now/.test(await toast()), await toast()); await shot('11-originals'); await close();
        if (!await P.ev(`(p => !!p?.getClientRects().length)(${QUICK}.querySelector('.ai-panel'))`)) await panel(); const back = words(QUICK, '.ai-panel .ai-more', 'Back to my'); check('the way back stands in the panel too', await until(`!!${back}`, 4000)); await open('e-style'); await on(q('.more')); await item('Back to mine'); check('and back to mine', (await prompt('e-style')).content === mine && (await prompt('e-reads')).content.includes('Also mine') && !(await vers('e-style')).back, J(await vers('e-style'))); await on(q('.more')); check('then there is nothing to go back to', !await P.ev(`!!${words(E, '.menu .item', 'Back to mine')}`)); await key('Escape');
        await on(q('.save')); check('saved with the preset', await until(`${pm}.getCompletionPresetByName(${J(NAME)}).extensions.st_desktop_versions['e-style'].star === true`));
    }
    check('no errors on the page', (await P.ev(`__err.length`)) === 0, (await P.ev(`__err.join(' | ')`)).slice(0, 400));
} catch (e) { check('the test ran to its end', false, e.stack?.slice(0, 600)); } finally { try { await a?.quit(); } catch { /* gone */ } clean(); }
finish();
