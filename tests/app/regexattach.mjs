// A regex attached to a prompt in the prompt editor (R2a): it moves, copies and gets deleted with its prompt.
//   node tests/app/regexattach.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'RA test', OTHER = 'RA other';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^RA /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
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
const drag = async (from, to) => { await P.ev(`${from}.scrollIntoView({ block: 'center' }); 'ok'`); const rowEl = from.replace(/\.querySelector\('\.grip'\)$/, ''); await P.ev(`${rowEl}.querySelector('.name').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 'ok'`); const rb = await box(rowEl); await mouse('mouseMoved', rb[0], rb[1], { buttons: 0 }); await sleep(80); const f = await box(from), t = await box(to); await mouse('mouseMoved', f[0], f[1], { buttons: 0 }); await mouse('mousePressed', f[0], f[1]); await mouse('mouseMoved', f[0], f[1] - 12); await mouse('mouseMoved', t[0], t[1] - t[3] / 2 + 3); await sleep(120); await mouse('mouseReleased', t[0], t[1] - t[3] / 2 + 3); await sleep(250); };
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
    a = await launch({ name: 'regexattach', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 8); await sleep(500);
    await P.ev(`await (async () => {
        const p = ${pm}, G = ${G}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false }); o.push({ identifier: id, enabled: true }); };
        const re = (id, scriptName, findRegex, replaceString, more = {}) => ({ id, scriptName, findRegex, replaceString, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
        add('rx-status', 'Status', 'End every reply with <status>mood</status>.'); add('rx-weather', 'Weather', 'Start with [Weather: sunny].'); add('rx-plain', 'Style', 'Keep it short.');
        const none = structuredClone(b);
        b.extensions = { regex_scripts: [re('r-weather', 'Weather line', '/\\\\[Weather: (.*?)\\\\]/g', 'The sky: $1.'), re('r-box', 'Status box', '/<status>([\\\\s\\\\S]*?)<\\\\/status>/g', '<b>Mood: $1</b>'), re('r-hide', 'Hide status', '/<status>[\\\\s\\\\S]*?<\\\\/status>/g', '', { markdownOnly: false, promptOnly: true }), re('r-dash', 'No dashes', '/—/g', ', ')] };
        // (SillyTavern chooses a new preset at once, and asks about its regexes: answered before)
        G.allowPresetScripts('openai', ${JSON.stringify(NAME)}); G.disallowPresetScripts('openai', ${JSON.stringify(OTHER)});
        await p.savePreset(${JSON.stringify(OTHER)}, none); await p.savePreset(${JSON.stringify(NAME)}, b);
        p.selectPreset(p.findPreset(${JSON.stringify(NAME)}));
        const c = ${C}; c.chat.push({ name: 'Seraphina', is_user: false, is_system: false, mes: '[Weather: rain] She waits — a while. <status>calm</status>', extra: {}, send_date: Date.now() }); await c.saveChat(); await (await import('/script.js')).reloadCurrentChat();
    })(); 'ok'`); await sleep(1500);
    const start = await exact();
    check('(the test preset works in SillyTavern)', (await lastMes()).includes('Mood: calm') && (await lastMes()).includes('The sky: rain.'), await lastMes());

    const links = () => P.ev(`(l => Object.keys(l).sort().map(k => k + ':' + l[k].join('+')).join(' '))(${S}.extensions?.st_desktop_regex?.links || {})`), whole = () => P.ev(`JSON.stringify([${S}.extensions, ${S}.prompts, ${PM}.getPromptOrderForCharacter(${PM}.activeCharacter)])`);
    const button = (where, words) => `[...${where}.querySelectorAll('button')].find(b => b.textContent === '${words}')`, T = `${E}.querySelector('.toast')`, settle = async () => { await until(`!${K}.prompteditor.getState().regex.following`, 5000); await sleep(150); };
    const pick = id => P.ev(`${K}.prompteditor.select('${id}'); 'ok'`), menu = async re => { await on(`${E}.querySelector('.own')`); await item(re); }, up = async id => { await P.ev(`${row(id)}.querySelector('.name').focus(); 'ok'`); await key('ArrowUp', 1); await settle(); }, down = async id => { await P.ev(`${row(id)}.querySelector('.name').focus(); 'ok'`); await key('ArrowDown', 1); await settle(); };
    const ids = await P.ev(`${PM}.getPromptOrderForCharacter(${PM}.activeCharacter).map(o => o.identifier).slice(-3).join()`); check('(the prompts: Status, Weather, Style)', ids === 'rx-status,rx-weather,rx-plain', ids);

    // ---- Attach at a prompt ----
    await open('rx-status'); const free = await whole();
    await on(button(AT, 'Attach'));
    check('"Attach" at a prompt ties them to it, and says what that means', await links() === 'r-box:rx-status r-hide:rx-status' && /^Attached\. They now move, copy and get deleted with “Status”\.Undo$/.test(await toast()), `${await links()} ${await toast()}`); await shot('a1-attached');
    check('the button is gone, a small sign says it', await text(AT) === '2 regexes + Regex' && await P.ev(`!!${AT}.querySelector('.fold .linked')`), await text(AT));
    check('the list of SillyTavern itself is the same', await exact() === start && await until(`!${E}.querySelector('.save').disabled`, 4000));
    await on(`${E}.querySelector('.head .more')`); await item(/^What changed/); check('"What changed" names it', /Regexes: Status box attached Hide status attached/.test((await P.ev(`${E}.querySelector('.changes').innerText`)).replace(/\s+/g, ' '))); await pick('rx-status');
    await key('z', 2); check('Ctrl+Z takes it back to the letter', await whole() === free, await links()); await key('y', 2); check('Ctrl+Y again', await links() === 'r-box:rx-status r-hide:rx-status');
    await on(`${AT}.querySelector('.fold')`); await on(`${rx(AT, 'r-hide')}.querySelector('.name')`); await on(button(rx(AT, 'r-hide'), 'Detach'));
    check('one of them let go', await links() === 'r-box:rx-status' && (await text(AT)).startsWith('2 regexes Attach'), `${await links()} ${await text(AT)}`); await on(button(rx(AT, 'r-hide'), 'Attach')); check('and attached again', await links() === 'r-box:rx-status r-hide:rx-status');
    await pick('rx-weather'); await on(button(AT, 'Attach')); check('another prompt', await links() === 'r-box:rx-status r-hide:rx-status r-weather:rx-weather', await links());

    // ---- Moved ----
    await down('rx-status'); check('moved, and the order fits already: nothing happens to them', await exact() === start && await toast() === '', await toast());
    const low = await whole(); await up('rx-status');
    check('moved up again: they move along', await live() === 'Status box|Hide status|Weather line|No dashes' && await toast() === 'Its 2 regexes moved along.', `${await live()} ${await toast()}`); await shot('a2-along');
    await key('z', 2); check('one step back takes both back', await whole() === low, await live()); await key('z', 2);
    await drag(`${row('rx-weather')}.querySelector('.grip')`, row('rx-status')); await settle(); await drag(`${row('rx-weather')}.querySelector('.grip')`, row('rx-plain')); await settle();
    check('dragged with the mouse, the same', await live() === 'Status box|Hide status|Weather line|No dashes', await live());
    await P.ev(`${row('rx-weather')}.querySelector('.name').focus(); 'ok'`); const steps = (await st()).undo; for (const [k, m] of [['ArrowUp', 1], ['ArrowDown', 1], ['ArrowUp', 1]]) for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: k === 'ArrowUp' ? 38 : 40, modifiers: m });
    await settle(); check('three quick moves in a row end right', await live() === 'Weather line|Status box|Hide status|No dashes' && (await st()).undo === steps + 3, `${await live()} ${(await st()).undo - steps}`);
    for (let i = 0; i < 3; i++) await key('z', 2); check('and three steps back too', await live() === 'Status box|Hide status|Weather line|No dashes', await live());

    // ---- Before the comparison is through ----
    const keys = (...list_) => P.ev(`(() => { const root = ${PL}, win = ${E}.querySelector('.win'); for (const [id, k] of ${JSON.stringify(list_)}) { const n = id ? root.querySelector('.row[data-id="' + id + '"] .name') : win; n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, altKey: !!id, ctrlKey: !id })); } return 'ok'; })()`);
    const orders = () => P.ev(`${PM}.getPromptOrderForCharacter(${PM}.activeCharacter).map(o => o.identifier).slice(-3).map(i => i.slice(3, 4)).join('')`), both = async () => `${await orders()} ${await live()}`;
    const SW = 'Status box|Hide status|Weather line|No dashes', WS = 'Weather line|Status box|Hide status|No dashes'; check('(Status, Weather, Style)', await both() === `swp ${SW}`, await both()); const zero = await whole();
    await keys(['rx-status', 'ArrowDown'], ['rx-status', 'ArrowDown']); await settle(); const q2 = await both(); await key('z', 2); const q1 = await both(); await key('z', 2); const q0 = await whole(); await key('y', 2); const r1 = await both(); await key('y', 2); const r2 = await both(); await key('z', 2); await key('z', 2);
    check('two quick moves, each step back and forth has both in one order', q2 === `wps ${WS}` && q1 === `wsp ${WS}` && q0 === zero && r1 === q1 && r2 === q2, [q2, q1, q0 === zero, r1, r2].join(' / '));
    await keys(['rx-status', 'ArrowDown'], ['rx-status', 'ArrowDown'], ['', 'z']); await settle(); check('one taken back meanwhile: the other is still followed', await both() === `wsp ${WS}`, await both());
    await key('y', 2); await settle(); check('and done again', await both() === `wps ${WS}`, await both()); await key('z', 2); await key('z', 2); check('(back)', await whole() === zero);
    await keys(['rx-status', 'ArrowDown'], ['', 'z']); await settle(); const n0 = await both(); await key('y', 2); await settle(); check('taken back at once, then done again: it follows', n0 === `swp ${SW}` && await both() === `wsp ${WS}`, `${n0} / ${await both()}`); await key('z', 2);
    await P.ev(`(() => { const r = ${PL}, n = r.querySelector('.row[data-id="rx-status"] .name'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true, composed: true })); r.querySelector('.row[data-id="rx-plain"] .sw').click(); return 'ok'; })()`); await settle(); const f1 = await both(); await key('z', 2);
    check('something else done meanwhile: taking that back leaves the move whole', f1 === `wsp ${WS}` && await both() === f1, `${f1} / ${await both()}`); await key('z', 2); check('(back)', await whole() === zero);
    await keys(['rx-status', 'ArrowDown']); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(700); const shut = await both(); await open('rx-status'); check('closed at once: it is finished, and Undo is still there', shut === `wsp ${WS}` && (await st()).undo > 0, `${shut} ${(await st()).undo}`); await key('z', 2); check('(back)', await whole() === zero, await both());
    await P.ev(`await (async () => { const S = ${S}, e = S.extensions; S.extensions = { ...e, st_desktop_regex: { links: { ...e.st_desktop_regex.links, 'r-dash': ['rx-plain'] } } }; })(); 'ok'`); const four = await whole(); await pick('rx-plain');
    // (all three prompts have one now: each step has its own order of the regexes)
    const WSD = 'Weather line|Status box|Hide status|No dashes', WDS = 'Weather line|No dashes|Status box|Hide status';
    await keys(['rx-status', 'ArrowDown'], ['rx-status', 'ArrowDown']); await settle(); const s2 = await both(); await key('z', 2); const s1 = await both(); await key('z', 2); const s0 = await whole(); await key('y', 2); const t1 = await both(); await key('y', 2); const t2 = await both(); await key('z', 2); await key('z', 2);
    check('two quick moves: one step back has the regexes of that step', s2 === `wps ${WDS}` && s1 === `wsp ${WSD}` && s0 === four && t1 === s1 && t2 === s2 && await whole() === four, [s2, s1, s0 === four, t1, t2].join(' / '));
    await pick('rx-plain'); await P.ev(`(r => { if (!r.querySelector('.regex .rx')) r.querySelector('.regex .fold').click(); return 'ok'; })(${E})`); await sleep(200);
    await P.ev(`(() => { const r = ${E}, l = ${PL}, n = l.querySelector('.row[data-id="rx-status"] .name'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true, composed: true })); r.querySelector('.regex .rx[data-id="r-dash"] .sw').click(); return 'ok'; })()`); await settle(); const w1 = await both(); await key('z', 2); const w0 = await both(); await key('z', 2);
    check('a regex switched off meanwhile: taking that back leaves the regexes moved', w1 === 'wsp Weather line|Status box|Hide status|-No dashes' && w0 === `wsp ${WSD}` && await whole() === four, `${w1} / ${w0} ${await whole() === four}`);
    await P.ev(`(r => { if (r.querySelector('.regex .rx')) r.querySelector('.regex .fold').click(); return 'ok'; })(${E})`); await sleep(150); await pick('rx-plain');
    await P.ev(`(() => { const r = ${E}, l = ${PL}, n = l.querySelector('.row[data-id="rx-status"] .name'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true, composed: true })); r.querySelector('.own').click(); [...r.querySelectorAll('.menu .item')].find(b => b.textContent.startsWith('Delete')).click(); return 'ok'; })()`); await settle();
    check('another one deleted meanwhile: its notice with "Keep regexes" stays, and the move is followed', /“Style” and its regex deleted\..*Keep regexes/.test(await toast()) && await live() === 'Weather line|Status box|Hide status', `${await toast()} ${await live()}`); await key('z', 2); await key('z', 2); check('(back)', await whole() === four, await both());
    await P.ev(`await (async () => { ${S}.extensions = ${zero}[0]; })(); 'ok'`);
    // a new section, its name being typed (Status and Style; Weather goes below them)
    await P.ev(`await (async () => { const S = ${S}, e = S.extensions; S.extensions = { ...e, regex_scripts: ${start}, st_desktop_regex: { links: { 'r-weather': ['rx-weather'], 'r-dash': ['rx-plain'] } } }; })(); 'ok'`); const five = await whole();
    await P.ev(`(l => { const c = (id, m) => l.querySelector('.row[data-id="' + id + '"] .name').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ctrlKey: m })); c('rx-status', false); c('rx-plain', true); return 'ok'; })(${PL})`); await sleep(150);
    const nameField = await P.ev(`await (() => { ${button(PL + ".querySelector('.many')", 'Section')}.click(); return new Promise(done => setTimeout(() => { window.__field = ${PL}.querySelector('.sec input'); if (window.__field) window.__field.value = 'Half'; done(!!window.__field); }, 25)); })()`); await settle(); await sleep(200);
    check('a section is named while the regexes follow: the field stays', nameField && await P.ev(`window.__field.isConnected && window.__field.value === 'Half'`) && await live() === 'No dashes|Weather line|Status box|Hide status', `${nameField} ${await P.ev('window.__field?.isConnected')} ${await live()}`); await key('Escape'); await sleep(250); for (let i = 0; i < 6 && await whole() !== five; i++) await key('z', 2);
    check('(back)', await whole() === five, await both()); await P.ev(`await (async () => { ${S}.extensions = ${zero}[0]; })(); 'ok'`);
    // the graph in the same window
    await P.ev(`await ${K}.prompteditor.setView('graph'); 'ok'`);
    await P.ev(`(l => { const i = l.findIndex(o => o.identifier === 'rx-status'), [x] = l.splice(i, 1); l.splice(i + 1, 0, x); })(${PM}.getPromptOrderForCharacter(${PM}.activeCharacter)); await ${K}.prompteditor.setView('list'); 'ok'`); await settle();
    check('moved in the graph: they follow when the list is back', await both() === `wsp ${WS}`, await both()); await key('z', 2); check('(back)', await whole() === zero, await both());

    // ---- It would look different ----
    await P.ev(`await (async () => { const S = ${S}, l = ${start}.map(r => (r.id === 'r-weather' ? { ...r, replaceString: 'The <status>sky</status>: $1.' } : r)); S.extensions = { ...S.extensions, regex_scripts: l }; })(); 'ok'`);
    await up('rx-weather'); const set = await exact(); await down('rx-weather');
    check('messages would look different: they stay, and it asks', await exact() === set && /^Its regex stays: messages would look different\.Move anyway$/.test(await toast()), `${await live()} ${await toast()}`); await shot('a3-stays');
    await on(button(T, 'Move anyway')); check('"Move anyway" does it, with Undo', await live() === 'Status box|Hide status|Weather line|No dashes' && /^Moved\.Undo$/.test(await toast()), `${await live()} ${await toast()}`); await on(button(T, 'Undo')); check('taken back', await exact() === set);
    await P.ev(`await (async () => { const S = ${S}; S.extensions = { ...S.extensions, regex_scripts: ${start}.map(r => (r.id === 'r-box' ? { ...r, findRegex: '/(a+)+b<status>/' } : r)) }; ${PM}.getPromptById('rx-plain').content = '${'a'.repeat(60)}!'; S.extensions = { ...S.extensions, st_desktop_regex: { links: { ...S.extensions.st_desktop_regex.links, 'r-dash': ['rx-plain'] } } }; })(); 'ok'`);
    await up('rx-weather'); const slow = await exact(), t0 = Date.now(); await down('rx-weather'); check('a pattern that hangs: after a moment they stay', await exact() === slow && /comparing took too long\.Move anyway/.test(await toast()) && Date.now() - t0 < 5000, `${Date.now() - t0} ms ${await toast()}`);
    await P.ev(`await (async () => { const S = ${S}, l = { ...S.extensions.st_desktop_regex.links }; delete l['r-dash']; S.extensions = { ...S.extensions, regex_scripts: ${start}, st_desktop_regex: { links: l } }; ${PM}.getPromptById('rx-plain').content = 'Keep it short.'; })(); 'ok'`);

    // ---- Off, taken out: nothing. Deleted: they go too ----
    await pick('rx-status'); await on(`${row('rx-status')}.querySelector('.sw')`); await settle(); check('switched off: they stay as they are', await exact() === start); await key('z', 2);
    await menu(/^Take out/); check('taken out of the list: they stay, still attached', await exact() === start && (await links()).includes('r-box:rx-status')); await key('z', 2);
    await pick('rx-status'); const all4 = await whole(); await menu(/^Delete/);
    check('deleted: they go with it, and it says so', await live() === 'Weather line|No dashes' && await links() === 'r-weather:rx-weather' && await toast() === '“Status” and its 2 regexes deleted.UndoKeep regexes', `${await live()} ${await links()} ${await toast()}`); await shot('a4-deleted');
    await on(button(T, 'Keep regexes')); check('"Keep regexes" brings them back to their places', await exact() === start && /^Its 2 regexes stay\.Undo$/.test(await toast()) && !(await P.ev(`!!${PM}.getPromptById('rx-status')`)), `${await live()} ${await toast()}`);
    await on(button(T, 'Undo')); check('Undo brings the prompt back, with everything', await whole() === all4);
    await pick('rx-status'); await menu(/^Delete/); await on(button(T, 'Undo')); check('Undo at once, the same', await whole() === all4);

    // ---- Duplicated ----
    await pick('rx-status'); await menu(/^Duplicate/); const copyId = (await st()).current;
    check('a duplicate: they belong to both', /^2 regexes(?! Attach)/.test(await text(AT)) && (await links()).includes(`r-box:rx-status+${copyId}`), `${await text(AT)} ${await links()}`);
    await pick(copyId); await menu(/^Delete/); check('one of the two deleted: they stay with the other', await exact() === start && (await links()).startsWith('r-box:rx-status r-hide:rx-status') && !/regex/.test(await toast()), `${await links()} ${await toast()}`);
    await key('z', 2); await key('z', 2); check('(back)', await whole() === all4);

    // ---- One that no prompt was found for; all at once ----
    await list(); await on(`${rx(ALL, 'r-dash')}.querySelector('.name')`); const sel = `${rx(ALL, 'r-dash')}.querySelector('select[aria-label="Attached to"]')`;
    check('any regex can be attached in the list of all', await P.ev(`${sel}.value`) === ''); await P.ev(`(s => { s.value = 'rx-plain'; s.dispatchEvent(new Event('change')); return 'ok'; })(${sel})`); await sleep(200); await shot('a5-list');
    check('by choosing its prompt', (await links()).includes('r-dash:rx-plain') && /Attached to “Style”/.test(await toast()) && /No dashes — → “,” Style/.test(await text(ALL)), `${await links()} ${await toast()}`);
    await pick('rx-plain'); check('now its prompt shows it', await text(AT) === '1 regex' || (await text(AT)).startsWith('1 regex '), await text(AT)); await menu(/^Delete/); check('and takes it along', await live() === 'Weather line|Status box|Hide status' && /“Style” and its regex deleted\./.test(await toast()), `${await live()} ${await toast()}`); await key('z', 2); await key('z', 2);
    await P.ev(`await (async () => { const S = ${S}, e = { ...S.extensions }; delete e.st_desktop_regex; S.extensions = e; })(); 'ok'`); await pick('rx-plain'); await list();
    await on(`${ALL}.querySelector('.rxtop .ico')`); await item(/^Attach to their prompts/); check('all that fit one prompt are shown first', /Attach to their prompts\?.*Leave it Attach 3.*Weather line Weather Status box Status Hide status Status$/.test(await text(ALL)) && await links() === '', await text(ALL)); await shot('a6-pick');
    await key('Escape'); check('Escape leaves it', await links() === '' && !(await st()).regex.picking && (await st()).side === 'regex');
    await on(`${ALL}.querySelector('.rxtop .ico')`); await item(/^Attach to their prompts/); await on(`${ALL}.querySelectorAll('.rxpick')[0]`); await on(button(ALL, 'Attach 2')); check('without the tick one stays free', await links() === 'r-box:rx-status r-hide:rx-status' && /Attached 2 regexes\./.test(await toast()), `${await links()} ${await toast()}`);
    await pick('rx-weather'); await on(button(AT, 'Attach'));

    // ---- Two regexes with one id; one that fits several prompts ----
    const before2 = await P.ev(`JSON.stringify([${S}.extensions, ${PM}.getPromptById('rx-plain').content])`);
    await P.ev(`await (async () => { const S = ${S}, l = ${start}, e = { ...S.extensions, regex_scripts: [...l.slice(0, 3), { ...l[1], id: 'twin', scriptName: 'Twin A' }, { ...l[0], id: 'twin', scriptName: 'Twin B' }] }; delete e.st_desktop_regex; S.extensions = e; ${PM}.getPromptById('rx-plain').content = 'Also <status>.'; })(); 'ok'`);
    await pick('rx-weather'); check('two with one id: each stands at its own prompt', /^2 regexes/.test(await text(AT)), await text(AT)); await on(button(AT, 'Attach')); await menu(/^Delete/);
    check('attached and deleted: only the right one of the two', await live() === 'Status box|Hide status|Twin A', await live()); await key('z', 2); await key('z', 2);
    await pick('rx-plain'); await on(button(AT, 'Attach')); check('they fit several prompts: it says when they go', /^Attached\. They fit several prompts and get deleted with the last one\./.test(await toast()), await toast());
    await menu(/^Delete/); check('and they do stay with the other prompt', (await live()).includes('Status box|Hide status'), await live()); await key('z', 2); await key('z', 2);
    await P.ev(`await (async () => { const [e, c] = ${before2}; ${S}.extensions = e; ${PM}.getPromptById('rx-plain').content = c; })(); 'ok'`);

    // ---- The tag is gone from the prompt ----
    await pick('rx-status'); await until(`!!${E}.querySelector('.text [data-stdesk-ide-editor]')?.shadowRoot?.querySelector('.cm-content')`);
    const D = `${E}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`, write = async t => { await P.ev(`${D}.querySelector('.cm-content').focus(); 'ok'`); await key('a', 2); await P.send('Input.insertText', { text: t }); await sleep(800); };
    await write('End every reply with <state>mood</state>.'); check('its tag renamed: attached ones are still there, and a line tells', /“Status box” looks for <status>, which is gone from this prompt\..*2 regexes/.test(await text(AT)), await text(AT));
    await write('End every reply with <status>mood</status>.'); check('(back again)', !/gone/.test(await text(AT)), await text(AT));

    // ---- Save, SillyTavern's own panel, choosing the preset again ----
    await down('rx-status'); await P.ev(`${row('rx-status')}.querySelector('.name').focus(); 'ok'`); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38, modifiers: 1 }); await key('s', 2);
    const onDisk = () => { const e = JSON.parse(fs.readFileSync(path.join(DIR, `${NAME}.json`), 'utf8')).extensions; return e.regex_scripts.map(r => r.id).join() + ' ' + Object.keys(e.st_desktop_regex?.links || {}).sort().join(); };
    await until(`${E}.querySelector('.save').disabled`, 6000); await sleep(400); check('moved and saved at once: the file has both, in the new order', onDisk() === 'r-box,r-hide,r-weather,r-dash r-box,r-hide,r-weather', onDisk());
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(600);
    await P.ev(`document.querySelector('#saved_preset_scripts [id="r-box"] .regex-toggle-on').click(); 'ok'`); await sleep(1200); check('a switch in SillyTavern\'s own panel keeps the links', await live() === '-Status box|Hide status|Weather line|No dashes' && await links() === 'r-box:rx-status r-hide:rx-status r-weather:rx-weather' && onDisk().endsWith(' r-box,r-hide,r-weather'), `${await live()} ${await links()} ${onDisk()}`);
    await P.ev(`document.querySelector('#saved_preset_scripts [id="r-box"] .regex-toggle-off').click(); 'ok'`); await sleep(1000);
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 700)); p.selectPreset(p.findPreset(${JSON.stringify(NAME)})); await new Promise(r => setTimeout(r, 900)); })(); 'ok'`); check('another preset and back: still attached', await links() === 'r-box:rx-status r-hide:rx-status r-weather:rx-weather', await links());

    // ---- Copied to another preset ----
    await open('rx-status'); const mig = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`, theirs = () => P.ev(`(o => JSON.stringify([(o.extensions?.regex_scripts || []).map(r => r.scriptName).join('|'), Object.values(o.extensions?.st_desktop_regex?.links || {}).map(l => l.map(i => o.prompts.find(p => p.identifier === i)?.name).join('+')).join('|')]))(${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}))`);
    const copy = async id => { await pick(id); await menu(/another preset/); await until(`${K}.promptmgr.getState().migrateOpen`, 3000); await sleep(300); await P.ev(`[...${mig}.querySelectorAll('.mig-item')].find(b => b.textContent.includes(${JSON.stringify(OTHER)})).click(); 'ok'`); await sleep(250); await P.ev(`(s => { s.value = 'rename'; s.dispatchEvent(new Event('change')); return 'ok'; })([...${mig}.querySelectorAll('select.mig-sel')].find(s => [...s.options].some(o => o.value === 'overwrite')))`); await P.ev(`${mig}.querySelector('.dialog.narrow .bbtn.primary').click(); 'ok'`); await until(`!${K}.promptmgr.getState().migrateOpen`, 6000); await sleep(400); };
    await copy('rx-status'); const once = await theirs(); check('copied to another preset: attached to the copy there', /^\["Status box\|Hide status","(Status[^|+"]*)\|\1"\]$/.test(once), once);
    await copy('rx-status'); const twice = await theirs(); check('a second copy: the regexes belong to both', /^\["Status box\|Hide status","Status[^|+"]*\+Status[^|+"]*\|Status[^|+"]*\+Status[^|+"]*"\]$/.test(twice), twice);
    await on(`${E}.querySelector('.toast button')`); check('Undo', await until(`JSON.stringify(${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}).extensions?.st_desktop_regex?.links || {}).split(',').length === 2`, 5000) && await theirs() === once, await theirs());

    // ---- Closed while a move is being looked at; ask mode ----
    await P.ev(`${row('rx-status')}.querySelector('.name').focus(); 'ok'`); const kept = (await live()).split('|').sort().join(); await key('ArrowDown', 1); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(900);
    check('closed right after a move: nothing lost, nothing hangs', (await live()).split('|').sort().join() === kept && !(await st()).open && !(await st()).regex.following, await live());
    await open('rx-status'); if (!/Chat Display/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`); await on(`${rx(AT, 'r-box')}.querySelector('.name')`);
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), guide = async () => (await P.ev(`[...${E}.querySelectorAll('button, input, select')].map(e => e.dataset.guide || e.closest('[data-guide]')?.dataset.guide || 'none: ' + e.className)`)).filter(i => !known.has(i));
    const g1 = await guide(); await list(); await on(`${rx(ALL, 'r-dash')}.querySelector('.name')`); const g2 = await guide(); check('ask mode knows every control', !g1.length && !g2.length, [...new Set([...g1, ...g2])].join('|'));
    // (the clone is used again: back to its own preset, and SillyTavern has saved that)
    await P.ev(`${K}.prompteditor.close(); ${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await sleep(1500); await P.ev(`await (await import('/script.js')).saveSettings(); 'ok'`); check('(back on the own preset)', await live() === '');
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); }
finish();
