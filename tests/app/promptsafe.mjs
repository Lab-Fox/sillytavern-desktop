// What must not go wrong in the prompt editor, the large editor and Undo of a message (review of Batch 25):
// nothing typed is lost, Undo takes back what it says and nothing else, a press isn't a drag.
//   node tests/app/promptsafe.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { keepClone, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'PS test', OTHER = 'PS other';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^PS (test|other)/.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean(); const keep = keepClone(CLONE);

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, T = `${E}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, PM = `(await import('/scripts/openai.js')).promptManager`;
const until = async (e, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const st = () => P.ev(`${K}.prompteditor.getState()`);
const order = () => P.ev(`(m => m.getPromptOrderForCharacter(m.activeCharacter).map(o => (o.enabled ? '' : '-') + o.identifier).join(' '))(${PM})`);
const prompt = id => P.ev(`(p => p && ({ ...p }))(${PM}.getPromptById(${JSON.stringify(id)}))`);
const names = () => P.ev(`[...${E}.querySelectorAll('.list .row')].map(r => r.querySelector('.name').textContent).join('|')`);
const box = e => P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })(${e})`);
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const on = async (e, more) => { await until(`!!(${e})`, 4000); await P.ev(`${e}.scrollIntoView({ block: 'nearest' }); 'ok'`); const [x, y] = await box(e); await mouse('mouseMoved', x, y, { buttons: 0 }); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await sleep(200); };
const row = id => `${E}.querySelector('.list .row[data-id="${id}"]')`;
const key = async (k, modifiers = 0, code) => { const c = { Tab: 9, Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40 }[k] || k.toUpperCase().charCodeAt(0); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: code || (k.length === 1 ? `Key${k.toUpperCase()}` : k), windowsVirtualKeyCode: c, modifiers }); await sleep(200); };
const type = async t => { await P.send('Input.insertText', { text: t }); await sleep(150); };
const item = async re => { const e = `[...${E}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`; if (!await P.ev(`!!${e}`)) { check(`the menu has ${re}`, false, await P.ev(`[...${E}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); return false; } await on(e); return true; };
const toast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${E}.querySelector('.toast'))`);
const view = v => on(`${E}.querySelector('.seg [data-view="${v}"]')`);

try {
    a = await launch({ name: 'promptsafe', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 8); await sleep(600);
    await P.ev(`await (async () => { const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content, more = {}, enabled = true) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more }); if (enabled !== null) o.push({ identifier: id, enabled }); };
        add('pe-style', 'Style', 'Write like {{char}} and {{user}} would.\\nKeep it short.'); add('pe-humor', 'Humor', 'Be funny.', {}, false); add('pe-norep', 'No repeats', 'Never repeat yourself.'); add('pe-depth', 'Reminder', 'Stay in character.', { injection_position: 1, injection_depth: 2, injection_order: 100 }); add('pe-spare', 'Spare', 'Not in the list.', {}, null);
        await p.savePreset(${JSON.stringify(OTHER)}, structuredClone(b)); await p.savePreset(${JSON.stringify(NAME)}, b); p.selectPreset(p.findPreset(${JSON.stringify(NAME)})); })(); 'ok'`); await sleep(1800);


    const S = `document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot`, sitem = t => `[...${S}.querySelectorAll('.item')].find(e => e.textContent.trim() === '${t}')`;
    const openAt = async (id, v = 'list') => { await P.ev(`await ${K}.prompteditor.open({ id: '${id}', view: '${v}' }); 'ok'`); await sleep(600); };
    const nameBtn = id => `${row(id)}.querySelector('.name')`, title = `${E}.querySelector('.title')`;
    const retitle = async t => { await on(title); await P.ev(`${title}.select(); 'ok'`); await type(t); };
    const savedOf = id => P.ev(`(p => p && ({ ...p }))(${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).prompts.find(p => p.identifier === '${id}'))`);
    const text = async (id, t) => { await on(nameBtn(id)); await on(`${T}.querySelector('.cm-line')`); await key('End', 2, 'End'); await type(t); await sleep(500); };

    // ---- "Only for": every tick counts, also after Ctrl+Z ----
    await openAt('pe-style'); await on(`${E}.querySelector('.how')`);
    const ticks = `[...${E}.querySelectorAll('.where .kinds input')]`, trig = async () => ((await prompt('pe-style')).injection_trigger || []).join();
    await on(`${ticks}[0]`); await on(`${ticks}[1]`); const both = await trig(); await on(`${ticks}[0]`); const one = await trig();
    check('two ticks under "Only for" are both kept, one taken away again', both.split(',').length === 2 && one.split(',').length === 1 && both.includes(one), JSON.stringify([both, one]));
    await key('z', 2); const back = await trig(); await on(`${ticks}[2]`); const more = await trig();
    check('after Ctrl+Z the form is the prompt\'s again', back === both && more.split(',').length === 3, JSON.stringify([back, more]));
    await on(`${ticks}[2]`); await on(`${ticks}[1]`); await on(`${ticks}[0]`); await on(`${E}.querySelector('.how')`);

    // ---- Undo: what the notice names, nothing that was done elsewhere, and there is a way forward ----
    await on(nameBtn('pe-humor')); await on(`${E}.querySelector('.own')`); await item(/^Delete/); const t1 = await toast(); await text('pe-norep', ' Typed.');
    check('the notice goes when something else is changed', /Undo/.test(t1) && await toast() === '', JSON.stringify([t1, await toast()]));
    await on(`${E}.querySelector('.head .preset')`); await key('z', 2); await key('z', 2); const u2 = [!!(await prompt('pe-humor')), (await prompt('pe-norep')).content];
    await key('y', 2); await key('y', 2); const r2 = [!!(await prompt('pe-humor')), (await prompt('pe-norep')).content];
    check('Ctrl+Z twice, and Ctrl+Y brings both back', u2[0] && u2[1] === 'Never repeat yourself.' && !r2[0] && r2[1].endsWith('Typed.'), JSON.stringify([u2, r2]));
    await key('z', 2); await key('z', 2); await on(`${row('pe-humor')}.querySelector('.sw')`); await key('Escape'); await sleep(300);
    await P.ev(`(m => { m.getPromptById('pe-style').content = 'Changed elsewhere.'; m.saveServiceSettings(); })(${PM}); 'ok'`); await openAt('pe-norep'); await on(`${E}.querySelector('.head .preset')`); await key('z', 2);
    check('Ctrl+Z after opening it again doesn\'t undo what was changed elsewhere', (await prompt('pe-style')).content === 'Changed elsewhere.', (await prompt('pe-style')).content);

    // ---- Saving while a name is typed; the click after it ----
    await retitle('Saved name'); await key('s', 2); await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).prompts.find(p => p.identifier === 'pe-norep').name === 'Saved name'`, 5000);
    check('Ctrl+S keeps the name that is being typed', (await savedOf('pe-norep')).name === 'Saved name', (await savedOf('pe-norep')).name);
    await retitle('Then a click'); await on(nameBtn('pe-style')); await sleep(200); const cur = (await st()).current;
    check('the click after typing a name does what it should', cur === 'pe-style' && (await prompt('pe-norep')).name === 'Then a click', cur);
    await retitle('By the button'); await on(`${E}.querySelector('.save')`); await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).prompts.find(p => p.identifier === 'pe-style').name === 'By the button'`, 5000); check('and Save too', (await savedOf('pe-style')).name === 'By the button', (await savedOf('pe-style')).name);

    const over = await P.ev(`(() => { toastr.success('Made up'); const t = document.querySelector('#toast-container').getBoundingClientRect(), s = ${E}.querySelector('.head').getBoundingClientRect(); return [Math.round(t.top), Math.round(s.bottom)]; })()`); check('SillyTavern\'s notes don\'t lie on the head of the window', over[0] > over[1], over.join());

    // ---- Something else is opened while a section's name is typed ----
    await P.ev(`${K}.prompteditor.select('pe-style'); 'ok'`); await on(`${E}.querySelector('.own')`); await item(/^New section/); await until(`!!${E}.querySelector('.sec input')`, 3000); await sleep(200);
    const crash = await P.ev(`await ${K}.prompteditor.open({ id: 'main' }).then(() => '', e => String(e))`); await sleep(400);
    check('another prompt is asked for while a section is named', crash === '' && (await st()).current === 'main' && !await P.ev(`!!${E}.querySelector('.sec input')`), crash); await on(`${E}.querySelector('.head .preset')`); await key('z', 2); await sleep(300);

    // ---- A press that leaves the list isn't a drag ----
    const was = await order(), n1 = await box(nameBtn('pe-norep')), n2 = await box(nameBtn('main'));
    await mouse('mouseMoved', n1[0], n1[1], { buttons: 0 }); await mouse('mousePressed', n1[0], n1[1]); await mouse('mouseMoved', 900, n1[1] + 2); await mouse('mouseReleased', 900, n1[1] + 2);
    await mouse('mouseMoved', n1[0], n1[1], { buttons: 0 }); await mouse('mouseMoved', n2[0], n2[1], { buttons: 0 }); const drop = await P.ev(`!!${E}.querySelector('.drop')`); await mouse('mousePressed', n2[0], n2[1]); await mouse('mouseReleased', n2[0], n2[1]); await sleep(300);
    check('released beside the list: nothing is dragged later', !drop && await order() === was, String(drop));

    // ---- What is sent follows a text of the same length ----
    await P.ev(`(m => { m.getPromptById('pe-style').content = 'Write 200 words.'; })(${PM}); 'ok'`); await openAt('pe-style', 'sent'); await until(`${E}.querySelector('.sent').textContent.includes('Write 200 words.')`, 6000);
    await view('list'); await P.ev(`(m => { m.getPromptById('pe-style').content = 'Write 900 words.'; })(${PM}); 'ok'`); await view('sent');
    check('what is sent is the text of now', await until(`${E}.querySelector('.sent').textContent.includes('Write 900 words.')`, 6000), JSON.stringify([(await prompt('pe-style')).content, await order(), await P.ev(`[...${E}.querySelectorAll('.sent [data-id="pe-style"]')].map(e => e.textContent).join()`), await st()]));
    await view('list');

    // ---- Graph: Escape on the suggestions, and what was typed there ----
    await view('graph'); await until(`${K}.nodestudio.getState().open`, 5000); await sleep(500); await P.ev(`await ${K}.nodestudio.openInspector('pe-norep'); 'ok'`);
    const N = `document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot`, NT = `${N}.querySelector('[data-stdesk-ide-editor]').shadowRoot`;
    await until(`!!${NT}.querySelector('.cm-content')`, 6000); await P.ev(`${NT}.querySelector('.cm-content').focus(); 'ok'`); await key('End', 2, 'End'); await type(' {{'); await type('ch');
    const sugg = await until(`!!${NT}.querySelector('.cm-tooltip-autocomplete')`, 3000); await key('Escape'); await sleep(200);
    check('Escape on the suggestions in the graph closes only them', sugg && (await st()).open && (await st()).view === 'graph' && !await P.ev(`!!${NT}.querySelector('.cm-tooltip-autocomplete')`), JSON.stringify({ sugg, st: await st() }));
    await type('ar}}'); await P.ev(`${K}.prompteditor.close(); 'ok'`); check('what was typed in the graph is kept on closing', /\{\{char\}\}$/.test((await prompt('pe-norep')).content), (await prompt('pe-norep')).content);

    // ---- Moved to another preset: the list shows it ----
    await openAt('pe-depth'); await on(`${E}.querySelector('.own')`); await item(/another preset/); const mig = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`;
    await until(`${K}.promptmgr.getState().migrateOpen`, 3000); await P.ev(`[...${mig}.querySelectorAll('.mig-item')].find(b => b.textContent.includes(${JSON.stringify(OTHER)})).click(); ${mig}.querySelector('input[value="move"]').click(); 'ok'`); await sleep(200);
    await P.ev(`[...${mig}.querySelectorAll('.bbtn.primary')].find(b => b.textContent === 'Move').click(); 'ok'`);
    check('moved away: gone from the list here, the notice says it', await until(`!${row('pe-depth')} && /Moved/.test(${E}.querySelector('.toast').textContent)`, 5000), await P.ev(`${E}.querySelector('.toast').textContent`));
    await on(`${E}.querySelector('.toast button')`); check('its Undo puts it back', await until(`!!${row('pe-depth')}`, 5000));

    // ---- The keyboard stays in the window ----
    await P.ev(`${E}.querySelector('.x').focus(); 'ok'`); const inside = []; for (let i = 0; i < 3; i++) { await key('Tab', 8, 'Tab'); inside.push(await P.ev(`document.activeElement?.dataset?.stdeskPart || document.activeElement?.id || ''`)); }
    await P.ev(`${E}.querySelector('.seg button').focus(); 'ok'`); await key('Tab', 8, 'Tab'); inside.push(await P.ev(`document.activeElement?.dataset?.stdeskPart || document.activeElement?.id || document.activeElement?.tagName`));
    check('Tab stays in the window', inside.every(x => x === 'prompteditor'), inside.join()); await key('Escape'); if ((await st()).open) await P.ev(`${K}.prompteditor.close(); 'ok'`);

    // ---- ⛶ on a field SillyTavern keeps when it is left; a field that is drawn anew ----
    const IDE = `document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot`, I = `${IDE}.querySelector('[data-stdesk-ide-editor]').shadowRoot`;
    const large = async sel => { await P.ev(`document.querySelector('${sel}').click(); 'ok'`); await until(`${K}.ide.getState().modalOpen && !!${I}.querySelector('.cm-content')`, 6000); await P.ev(`${I}.querySelector('.cm-content').focus(); 'ok'`); await key('End', 2, 'End'); };
    await large('.editor_maximize[data-for="main_prompt_quick_edit_textarea"]'); await type(' Quick.'); await key('Escape'); await sleep(300);
    check('⛶ at "Quick Prompts Edit": the prompt has it', (await prompt('main')).content.endsWith(' Quick.'), (await prompt('main')).content);
    await P.ev(`(() => { const b = document.createElement('div'); b.id = 'ps-box'; b.innerHTML = '<textarea id="ps_field">one</textarea><i class="editor_maximize" data-for="ps_field"></i>'; document.body.append(b); })(); 'ok'`);
    await large('#ps-box .editor_maximize'); await type(' two'); await sleep(400); await P.ev(`(b => { b.innerHTML = b.innerHTML; b.querySelector('textarea').value = 'one two'; })(document.querySelector('#ps-box')); 'ok'`); await type(' three'); await sleep(400);
    check('a field that was drawn anew still gets what is typed', await P.ev(`document.querySelector('#ps_field').value`) === 'one two three', await P.ev(`document.querySelector('#ps_field').value`));
    await P.ev(`document.querySelector('#ps-box').remove(); 'ok'`); await type(' four'); await sleep(400); await key('Escape'); const kept = await P.ev(`${K}.ide.getState().modalOpen`); const said = await P.ev(`${IDE}.querySelector('.modal-title').textContent`); await key('Escape');
    check('a field that is gone: the text isn\'t closed away without a word', kept && /copy/i.test(said) && !await P.ev(`${K}.ide.getState().modalOpen`), JSON.stringify([kept, said]));

    // ---- Undo of a deleted message ----
    const ctx = C, ip = `(await import('/scripts/itemized-prompts.js')).itemizedPrompts`;
    await P.ev(`await (async () => { const c = ${ctx}, l = c.chat.at(-1); l.is_user = false; l.swipes = ['a', 'b', l.mes]; l.swipe_id = 2; l.swipe_info = l.swipes.map(() => ({ send_date: l.send_date, extra: {} })); const p = ${ip}; p.length = 0; p.push({ mesId: 3, rawPrompt: 'three' }, { mesId: 5, rawPrompt: 'five' }, { mesId: 7, rawPrompt: 'seven' }); await c.saveChat(); await c.reloadCurrentChat(); })(); 'ok'`); await sleep(900);
    const ids = () => P.ev(`${ip}.map(x => x.mesId + x.rawPrompt).sort().join()`), del = async (n, name = 'Delete') => { for (let i = 0; i < 12 && !await P.ev(`!!${sitem(name)}?.getBoundingClientRect().height`); i++) { await P.ev(`window.__stDesktopPageKit.chatscreen.openMessage(${n}); 'ok'`); await sleep(350); } await on(sitem(name)); await sleep(500); }, undoB = `${S}.querySelector('.undo button')`;
    const i0 = await ids(); await del(5); await until(`!!${undoB}`, 6000); const i1 = await ids(); await on(undoB); await until(`${ctx}.chat.length === 8`); await sleep(1200); const i2 = await ids();
    check('the prompts SillyTavern keeps for messages are right again after Undo', i0 === '3three,5five,7seven' && i1 === '3three,6seven' && i2 === i0, JSON.stringify([i0, i1, i2]));
    await del(7, 'Delete this swipe'); await until(`!!${undoB}`, 6000); await P.ev(`(m => { m.mes = 'Edited since'; m.swipes[m.swipe_id] = m.mes; })(${ctx}.chat.at(-1)); 'ok'`); await on(undoB); await sleep(900);
    check('Undo of a swipe leaves alone what was changed since', await P.ev(`${ctx}.chat.at(-1).mes`) === 'Edited since', await P.ev(`${ctx}.chat.at(-1).mes`));
    await del(2); await until(`!!${undoB} && ${ctx}.chat.length === 7`, 6000); await P.ev(`document.querySelector('#chat .last_mes .mes_edit').click(); 'ok'`); await until(`!!document.querySelector('#curEditTextarea')`, 3000); await on(undoB); await sleep(800);
    check('Undo waits while a message is edited', await P.ev(`!!document.querySelector('#curEditTextarea') && ${ctx}.chat.length === 7`));
    await P.ev(`[...document.querySelectorAll('.mes_edit_cancel')].find(e => e.getBoundingClientRect().height)?.click(); 'ok'`); await sleep(400); if (await P.ev(`!!${undoB}`)) await on(undoB);
    check('and works after that', await until(`${ctx}.chat.length === 8`, 5000), JSON.stringify(await P.ev(`[${ctx}.chat.length, !!document.querySelector('#curEditTextarea'), ${S}.querySelector('.undo')?.textContent || '', document.body.dataset.generating || '']`)));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); keep(); }
finish();
