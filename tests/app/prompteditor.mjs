// The one prompt editor (Batch 25): list, graph and what is sent in one window; the ways into it;
// SillyTavern's ⛶ opens the large editor.
//   node tests/app/prompteditor.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { keepClone, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'PE test', OTHER = 'PE other';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^PE /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean(); const keep = keepClone(CLONE);

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, T = `${E}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, PM = `(await import('/scripts/openai.js')).promptManager`;
const until = async (e, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const st = () => P.ev(`${K}.prompteditor.getState()`);
const order = () => P.ev(`(m => m.getPromptOrderForCharacter(m.activeCharacter).map(o => (o.enabled ? '' : '-') + o.identifier).join(' '))(${PM})`);
const prompt = id => P.ev(`(p => p && ({ ...p }))(${PM}.getPromptById(${JSON.stringify(id)}))`);
const names = () => P.ev(`[...${PL}.querySelectorAll('.row')].map(r => r.querySelector('.name').textContent).join('|')`);
const box = e => P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })(${e})`);
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const on = async (e, more) => { await until(`!!(${e})`, 4000); await P.ev(`${e}.scrollIntoView({ block: 'nearest' }); 'ok'`); const [x, y] = await box(e); await mouse('mouseMoved', x, y, { buttons: 0 }); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await sleep(200); };
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`, PO = `document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot`;
const row = id => `${PL}.querySelector('.row[data-id="${id}"]')`;
const key = async (k, modifiers = 0, code) => { const c = { Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40 }[k] || k.toUpperCase().charCodeAt(0); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: code || (k.length === 1 ? `Key${k.toUpperCase()}` : k), windowsVirtualKeyCode: c, modifiers }); await sleep(200); };
const type = async t => { await P.send('Input.insertText', { text: t }); await sleep(150); };
const item = async re => { const e = `[...${E}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`; if (!await P.ev(`!!${e}`)) { check(`the menu has ${re}`, false, await P.ev(`[...${E}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); return false; } await on(e); return true; };
const toast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${E}.querySelector('.toast'))`);
const view = v => on(`${E}.querySelector('.seg [data-view="${v}"]')`);

try {
    a = await launch({ name: 'prompteditor', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 8); await sleep(600);
    await P.ev(`await (async () => { const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content, more = {}, enabled = true) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more }); if (enabled !== null) o.push({ identifier: id, enabled }); };
        add('pe-style', 'Style', 'Write like {{char}} and {{user}} would.\\nKeep it short.'); add('pe-humor', 'Humor', 'Be funny.', {}, false); add('pe-norep', 'No repeats', 'Never repeat yourself.'); add('pe-depth', 'Reminder', 'Stay in character.', { injection_position: 1, injection_depth: 2, injection_order: 100 }); add('pe-spare', 'Spare', 'Not in the list.', {}, null);
        await p.savePreset(${JSON.stringify(OTHER)}, structuredClone(b)); await p.savePreset(${JSON.stringify(NAME)}, b); p.selectPreset(p.findPreset(${JSON.stringify(NAME)})); })(); 'ok'`); await sleep(1800);
    const start = await order();

    // ---- The way in: SillyTavern's own pencil ----
    check('nothing is built before it is opened', !(await st()).built && !await P.ev(`!!document.querySelector('[data-stdesk-part="prompteditor"]')`));
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`);
    const pencil = `document.querySelector('#completion_prompt_manager_list [data-pm-identifier="pe-style"] .prompt-manager-edit-action')`;
    await until(`!!${pencil} && ${pencil}.getBoundingClientRect().height > 0`); await P.ev(`${pencil}.scrollIntoView({ block: 'center' }); 'ok'`); await sleep(500);
    const t0 = Date.now(); await P.ev(`${pencil}.click(); 'ok'`);
    check('the pencil in SillyTavern\'s list opens that prompt here', await until(`(s => s.open && s.view === 'list' && s.current === 'pe-style')(${K}.prompteditor.getState()) && !!${T}.querySelector('.cm-content')`, 6000), `${Date.now() - t0} ms`);
    check('and not SillyTavern\'s form', await P.ev(`!document.querySelector('#completion_prompt_manager_popup').classList.contains('openDrawer')`));
    await until(`${E}.querySelector('.size').textContent.includes('of')`, 6000); await sleep(500); await shot('1-list');
    const seen = await names();
    check('plain names, in SillyTavern\'s order', /^Main prompt\|/.test(seen) && /\|Chat\|/.test(seen) && /\|You\|/.test(seen) && /Style\|Humor\|No repeats\|Reminder$/.test(seen), seen);
    check('macros are in colour', await P.ev(`(e => { const n = [...e.querySelectorAll('.cm-line span')].find(s => s.textContent.includes('char')); return !!n && getComputedStyle(n).color !== getComputedStyle(e.querySelector('.cm-line')).color; })(${T})`));
    const sizes = await P.ev(`Object.fromEntries([...${PL}.querySelectorAll('.row')].map(r => [r.dataset.id, r.querySelector('.tok').textContent]))`);
    check('each row has its size, off prompt shows —', /^\d/.test(sizes['pe-style']) && /^\d/.test(sizes.chatHistory) && /^~/.test(sizes['pe-depth']) && sizes['pe-humor'] === '—', JSON.stringify(sizes));
    check('the head says how full it is', /^\d[\d.]*k? of \d[\d.]*k$/.test(await P.ev(`${E}.querySelector('.size').textContent.trim()`)), await P.ev(`${E}.querySelector('.size').textContent`));
    const quiet = await P.ev(`(e => [...e.querySelectorAll('button, input, select')].filter(b => b.getBoundingClientRect().height > 0).map(b => b.textContent || b.title))(${T})`);
    check('the text has no toolbar', quiet.length === 0, quiet.join('|'));

    // ---- Switch, name, text ----
    await on(`${row('pe-humor')}.querySelector('.sw')`);
    check('the switch of a row', (await order()).includes(' pe-humor') && (await st()).current === 'pe-style', await order());
    check('Save is there now', await until(`!${E}.querySelector('.save').disabled`, 4000));
    await on(`${row('pe-norep')}.querySelector('.name')`);
    check('a click on a name shows its text', (await st()).current === 'pe-norep' && await P.ev(`${T}.querySelector('.cm-content').textContent`) === 'Never repeat yourself.');
    await on(`${T}.querySelector('.cm-line')`); await type(' Really.');
    await until(`${PM}.getPromptById('pe-norep').content.includes('Really.')`, 2000);
    check('what is typed is in the prompt at once', (await prompt('pe-norep')).content.includes(' Really.'), (await prompt('pe-norep')).content);
    await P.ev(`(i => { i.value = 'No parrots'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })(${E}.querySelector('.title'))`); await sleep(300);
    check('the name too, in the list as well', (await prompt('pe-norep')).name === 'No parrots' && (await names()).includes('No parrots'));
    await on(`${E}.querySelector('.save')`);
    check('Save writes the preset', await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).prompts.find(p => p.identifier === 'pe-norep').name === 'No parrots'`, 6000) && await until(`${E}.querySelector('.save').disabled`, 6000));

    // ---- Where and how ----
    await on(`${E}.querySelector('.how')`);
    const set = (label, value) => P.ev(`(e => { e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })([...${E}.querySelectorAll('.who label, .where label')].find(l => l.textContent.trim().startsWith(${JSON.stringify(label)})).querySelector('select, input'))`), one = t => on(`[...${E}.querySelectorAll('.who button')].find(b => b.textContent === ${JSON.stringify(t)})`);
    await one('User'); await one('In the chat'); await set('messages from the end', '3'); await sleep(300);
    const p1 = await prompt('pe-norep'); check('who says it, and where', p1.role === 'user' && p1.injection_position === 1 && p1.injection_depth === 3, JSON.stringify(p1)); await shot('2-where');
    await one('In this order'); await one('System'); await on(`${E}.querySelector('.how')`);

    // ---- Moving, with the mouse and the keys, and undo ----
    await P.ev(`${row('pe-norep')}.scrollIntoView({ block: 'nearest' }); 'ok'`);
    const before = await order(), from = await box(`${row('pe-norep')}.querySelector('.grip')`), to = await box(row('pe-style'));
    await mouse('mouseMoved', from[0], from[1], { buttons: 0 }); await mouse('mousePressed', from[0], from[1]); await mouse('mouseMoved', from[0], from[1] - 20); await mouse('mouseMoved', to[0], to[1] - to[3] / 2 + 3); await sleep(150); await shot('3-drag'); await mouse('mouseReleased', to[0], to[1] - to[3] / 2 + 3); await sleep(300);
    check('dragged above another one', (await order()).endsWith('pe-norep pe-style pe-humor pe-depth'), await order());
    await P.ev(`${row('pe-norep')}.querySelector('.name').focus(); 'ok'`); await key('ArrowDown', 1);
    check('Alt and an arrow move it by one', (await order()).endsWith('pe-style pe-norep pe-humor pe-depth'), await order());
    await key('z', 2); await key('z', 2);
    check('Ctrl+Z takes both back', await order() === before, await order());

    // ---- Add, duplicate, remove, delete ----
    await on(`${PL}.querySelector('.add')`);
    check('Add: a new one, and those not in the list', await P.ev(`[...${PO}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`).then(t => /^New prompt/.test(t) && t.includes('Spare')), await P.ev(`[...${PO}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); await shot('4-add');
    await on(`[...${PO}.querySelectorAll('.menu .item')].find(b => /^Spare/.test(b.textContent))`); check('added after the chosen one, and on', /pe-norep pe-spare/.test(await order()) && (await st()).current === 'pe-spare', await order());
    await on(`${PL}.querySelector('.add')`); await on(`[...${PO}.querySelectorAll('.menu .item')].find(b => /^New prompt/.test(b.textContent))`);
    const fresh = (await st()).current; check('a new one: chosen, the name is asked for', !!(await prompt(fresh)) && await P.ev(`${E}.activeElement === ${E}.querySelector('.title')`), JSON.stringify(await prompt(fresh)));
    await on(`${E}.querySelector('.own')`); await item(/^Delete/);
    check('deleted without a question, with Undo', !(await prompt(fresh)) && /Undo/.test(await toast()), await toast());
    await on(`${E}.querySelector('.toast button')`); check('and back', !!(await prompt(fresh))); await P.ev(`${K}.prompteditor.select(${JSON.stringify(fresh)}); 'ok'`);
    await on(`${E}.querySelector('.own')`); await item(/^Delete/);
    await P.ev(`${K}.prompteditor.select('pe-spare'); 'ok'`); await on(`${E}.querySelector('.own')`); await item(/^Take out/);
    check('taken out of the list: the prompt stays in the preset', !(await order()).includes('pe-spare') && !!(await prompt('pe-spare')));
    await P.ev(`${K}.prompteditor.select('main'); 'ok'`); await on(`${E}.querySelector('.own')`);
    check('SillyTavern\'s own can\'t be deleted', !/Delete|Take out/.test(await P.ev(`${E}.querySelector('.menu').textContent`))); await key('Escape');
    check('Escape closes only the menu', (await st()).open);

    // ---- Several, sections ----
    await P.ev(`${K}.prompteditor.select('pe-style'); 'ok'`);
    await on(`${row('pe-style')}.querySelector('.name')`); await on(`${row('pe-humor')}.querySelector('.name')`, { modifiers: 2 });
    check('Ctrl+click chooses several', /^2 /.test(await P.ev(`${PL}.querySelector('.many').textContent`)), await P.ev(`${PL}.querySelector('.many').textContent`)); await shot('5-several');
    const many = async re => on(`[...${PL}.querySelectorAll('.many button')].find(b => ${re}.test(b.textContent))`);
    await many(/^Off/); check('off, all of them', /-pe-style -pe-humor/.test(await order()), await order()); await many(/^On/); check('and on', / pe-style pe-humor/.test(await order()));
    await many(/^Section/); await type('My tone'); await key('Enter');
    check('a section with a name', await until(`[...${PL}.querySelectorAll('.sec')].some(s => s.textContent.includes('My tone'))`, 3000));
    check('SillyTavern\'s own list has it too', await until(`[...document.querySelector('[data-stdesk-part="promptlist"]').shadowRoot.querySelectorAll('.sec .fold span')].some(s => s.textContent === 'My tone')`, 5000));
    await on(`${PL}.querySelector('.sec .fold')`); check('it folds', await P.ev(`!${row('pe-style')} && !${row('pe-humor')}`)); await shot('6-section');
    await on(`${PL}.querySelector('.sec .fold')`); check('and unfolds', await P.ev(`!!${row('pe-style')} && !!${row('pe-humor')}`));
    await P.ev(`(i => { i.value = 'repeat yourself'; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })(${PL}.querySelector('.find'))`); await sleep(200);
    check('the search looks into the texts', await names() === 'No parrots', await names());
    await P.ev(`(i => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })(${PL}.querySelector('.find'))`); await sleep(200);

    // ---- What changed ----
    await on(`${E}.querySelector('.more')`); await item(/^What changed/);
    check('what changed since saving', await until(`(t => /No parrots/.test(t) && !/Humor/.test(t))([...${E}.querySelectorAll('.change')].map(e => e.textContent).join())`, 3000), await P.ev(`${E}.querySelector('.pane').textContent`)); await shot('7-changed');

    // ---- What is sent ----
    await view('sent');
    check('what is sent: SillyTavern\'s own text, macros filled in', await until(`(t => /Write like Seraphina and /.test(t) && !/\\{\\{char/.test(t))(${E}.querySelector('.sent').textContent)`, 8000), (await P.ev(`${E}.querySelector('.sent').textContent`)).slice(0, 200)); await shot('8-sent');
    check('the list stays beside it, the chat is folded', await P.ev(`${PL}.querySelectorAll('.row').length > 5 && !!${E}.querySelector('.sent [data-id="chatHistory"] details:not([open])')`));
    await on(`${row('pe-norep')}.querySelector('.name')`);
    check('a click in the list goes to that part', await until(`(e => { const r = e.querySelector('.sent [data-id="pe-norep"]').getBoundingClientRect(), b = e.querySelector('.sent').getBoundingClientRect(); return r.top >= b.top - 2 && r.bottom <= b.bottom + 2; })(${E})`, 3000));

    // ---- Graph ----
    await view('graph');
    check('the graph, in the same window', await until(`${K}.nodestudio.getState().open && document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot.querySelectorAll('.node').length > 5`, 6000));
    const fit = await P.ev(`(() => { const g = document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot.querySelector('.studio').getBoundingClientRect(), w = ${E}.querySelector('.win').getBoundingClientRect(), h = ${E}.querySelector('.head').getBoundingClientRect(); return g.left >= w.left && g.right <= w.right + 1 && g.bottom <= w.bottom + 1 && Math.abs(g.top - h.bottom) < 3 && g.width > w.width - 6; })()`); await sleep(400); await shot('9-graph');
    const bar = await P.ev(`[...document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot.querySelectorAll('.topbar button, .topbar input')].filter(b => b.getBoundingClientRect().height > 0).map(b => b.textContent || b.placeholder)`);
    check('it fills the window under the head, with few buttons', fit && bar.length <= 7, bar.join('|'));
    await P.ev(`await ${K}.nodestudio.toggleMuteNodes(['pe-style']); 'ok'`); await view('list');
    check('changed there: the list has it', !(await P.ev(`${K}.nodestudio.getState().open`)) && await P.ev(`${row('pe-style')}.querySelector('.sw').getAttribute('aria-checked')`) === 'false');
    await on(`${E}.querySelector('.head .preset')`); await key('z', 2); check('and Ctrl+Z in the list takes it back', / pe-style/.test(await order()), await order());
    await view('graph'); await until(`${K}.nodestudio.getState().open`, 4000); await key('Escape');
    check('Escape closes the window, also from the graph', !(await st()).open && !(await P.ev(`${K}.nodestudio.getState().open`)));

    // ---- From an entry SillyTavern fills in to where it comes from ----
    const went = [];
    for (const [id, panel, icon] of [['charDescription', '#right-nav-panel', '#rightNavHolder'], ['personaDescription', '#PersonaManagement', '#persona-management-button'], ['worldInfoBefore', '#WorldInfo', '#WI-SP-button']]) {
        await P.ev(`await ${K}.prompteditor.open({ id: '${id}' }); 'ok'`); await sleep(400);
        await on(`${E}.querySelector('.read .note button')`); went.push(await until(`document.querySelector('${panel}').classList.contains('openDrawer') && !${K}.prompteditor.getState().open`, 4000));
        await P.ev(`document.querySelector('${icon} .drawer-toggle').click(); 'ok'`); await until(`!document.querySelector('${panel}').classList.contains('openDrawer')`, 4000); await sleep(400);
    }
    check('"Open the character", "your persona", "the lorebooks" go there', went.every(Boolean), went.join());

    // ---- To another preset ----
    await P.ev(`await ${K}.prompteditor.open({ id: 'pe-norep' }); 'ok'`); await sleep(400);
    await on(`${E}.querySelector('.own')`); await item(/another preset/);
    const mig = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`;
    check('copy to another preset: its dialog is on top', await until(`${K}.promptmgr.getState().migrateOpen`, 3000) && await P.ev(`(d => { const r = d.getBoundingClientRect(); return document.elementFromPoint(r.left + 30, r.top + 12)?.dataset.stdeskPart === 'promptmgr'; })(${mig}.querySelector('.dialog.narrow'))`)); await shot('10-copy');
    await key('Escape'); check('Escape closes the dialog, not the window', !(await P.ev(`${K}.promptmgr.getState().migrateOpen`)) && (await st()).open);

    // ---- One window at a time, click beside, other ways in ----
    await P.ev(`${K}.plus.openFind(); 'ok'`); await sleep(300); check('the search opens: this one goes', !(await st()).open); await key('Escape');
    await P.ev(`${K}.layout.openInspector(); 'ok'`); check('"What is sent" leads here', await until(`(s => s.open && s.view === 'sent')(${K}.prompteditor.getState())`, 3000));
    await mouse('mousePressed', 1480, 450); await mouse('mouseReleased', 1480, 450); await sleep(200); check('a click beside the non-modal docked pane keeps it open', (await st()).open); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(150);
    const info = `document.querySelector('#completion_prompt_manager_list [data-pm-identifier="chatHistory"] .prompt-manager-inspect-action')`;
    await until(`!!${info}`); await P.ev(`${info}.click(); 'ok'`); check('a name in SillyTavern\'s list: what is sent for it', await until(`(s => s.open && s.view === 'sent' && s.current === 'chatHistory')(${K}.prompteditor.getState())`, 3000));
    await view('list'); check('an entry SillyTavern fills in shows what it became', await until(`${E}.querySelector('.pane').textContent.length > 80 && !${E}.querySelector('.text .cm-content')?.getClientRects().length`, 4000), (await P.ev(`${E}.querySelector('.pane').textContent`)).slice(0, 160)); await shot('11-filled');
    await P.ev(`${pm}.selectPreset(${pm}.findPreset(${JSON.stringify(OTHER)})); 'ok'`);
    check('another preset meanwhile: the window follows', await until(`${E}.querySelector('.preset').textContent.includes(${JSON.stringify(OTHER)}) && !!${row('pe-style')}`, 5000) && !(await st()).undo); await key('Escape');
    const add = `document.querySelector('#completion_prompt_manager .completion_prompt_manager_footer .fa-plus-square')`;
    await until(`!!${add}`); const n = (await order()).split(' ').length; await P.ev(`${add}.click(); 'ok'`);
    check('"New prompt" in SillyTavern\'s list too', await until(`${K}.prompteditor.getState().open`, 3000) && (await order()).split(' ').length === n + 1); await key('Escape');

    // ---- 25.2: SillyTavern's ⛶ ----
    const IDE = `document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot`, I = `${IDE}.querySelector('[data-stdesk-ide-editor]').shadowRoot`;
    const old = await P.ev(`document.querySelector('#persona_description').value`);
    await P.ev(`document.querySelector('.editor_maximize[data-for="persona_description"]').click(); 'ok'`);
    check('⛶ opens the large editor instead of SillyTavern\'s pop-up', await until(`${K}.ide.getState().modalOpen && !!${I}.querySelector('.cm-content')`, 6000) && await P.ev(`!document.querySelector('dialog[open]')`)); await shot('12-large');
    await P.ev(`(v => { v.focus(); return 'ok'; })(${I}.querySelector('.cm-content'))`); await key('End', 2, 'End'); await type('Likes rain.'); await sleep(500);
    check('what is typed is in the field at once', (await P.ev(`document.querySelector('#persona_description').value`)).includes('Likes rain.'));
    await key('f', 2); check('Ctrl+F brings the find bar', await P.ev(`${I}.querySelector('.ef-bar').getBoundingClientRect().height > 0`)); await key('Escape');
    check('Escape closes it, then the window', await P.ev(`${K}.ide.getState().modalOpen && ${I}.querySelector('.ef-bar').getBoundingClientRect().height === 0`)); await key('Escape'); check('closed, no question', !(await P.ev(`${K}.ide.getState().modalOpen`)));
    await P.ev(`(t => { t.value = ${JSON.stringify(old)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })(document.querySelector('#persona_description'))`);
    const twice = await P.ev(`[...document.querySelectorAll('button.stdesk-ide-launch')].filter(b => { const f = b.parentElement.querySelector('.editor_maximize'); return f && f !== b; }).map(b => b.getAttribute('aria-label'))`);
    check('no field has two of them', twice.length === 0, twice.join('|'));

    // ---- Ask mode knows everything; off means off ----
    await P.ev(`await ${K}.prompteditor.open({ id: 'pe-style' }); 'ok'`); await sleep(500); await on(`${E}.querySelector('.how')`);
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id));
    const ids = await P.ev(`[...${E}.querySelectorAll('button, input, select, [role=switch]')].map(e => e.dataset.guide || e.closest('[data-guide]')?.dataset.guide || 'none: ' + (e.className || e.tagName))`);
    check('ask mode knows every control', ids.every(i => known.has(i)), [...new Set(ids.filter(i => !known.has(i)))].join('|'));
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    check('switched off: gone, SillyTavern\'s own pencil and ⛶ again', await until(`!document.querySelector('[data-stdesk-part="prompteditor"]') && !document.querySelector('[data-stdesk-part="nodestudio"]')`, 8000));
    await P.ev(`${pencil}.click(); 'ok'`); check('(its form opens)', await until(`document.querySelector('#completion_prompt_manager_popup').classList.contains('openDrawer')`, 4000));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); keep(); }
finish();
