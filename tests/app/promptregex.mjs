// The regexes of a preset in the prompt editor (R1): seen at their prompt, all in one list, and nothing
// done to a prompt changes them. (Attached to a prompt they follow it: tests/app/regexattach.mjs)
//   node tests/app/promptregex.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'RX test', OTHER = 'RX other', NOT = 'RX not allowed';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^RX /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`, PM = `(await import('/scripts/openai.js')).promptManager`, G = `(await import('/scripts/extensions/regex/engine.js'))`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const st = () => P.ev(`${K}.prompteditor.getState()`);
const live = () => P.ev(`(${S}.extensions?.regex_scripts || []).map(r => (r.disabled ? '-' : '') + r.scriptName).join('|')`);
const file = () => P.ev(`(${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).extensions?.regex_scripts || []).map(r => (r.disabled ? '-' : '') + r.scriptName).join('|')`);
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
    a = await launch({ name: 'promptregex', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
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
        G.allowPresetScripts('openai', ${JSON.stringify(NAME)}); G.disallowPresetScripts('openai', ${JSON.stringify(NOT)}); G.disallowPresetScripts('openai', ${JSON.stringify(OTHER)}); (await import('/scripts/util/AccountStorage.js')).accountStorage.setItem('AlertRegex_openai_' + ${JSON.stringify(NOT)}, 'true');
        await p.savePreset(${JSON.stringify(OTHER)}, none); await p.savePreset(${JSON.stringify(NOT)}, structuredClone(b)); await p.savePreset(${JSON.stringify(NAME)}, b);
        p.selectPreset(p.findPreset(${JSON.stringify(NAME)}));
        const c = ${C}; c.chat.push({ name: 'Seraphina', is_user: false, is_system: false, mes: '[Weather: rain] She waits — a while. <status>calm</status>', extra: {}, send_date: Date.now() }); await c.saveChat(); await (await import('/script.js')).reloadCurrentChat();
    })(); 'ok'`); await sleep(1500);
    const start = await exact();
    check('(the test preset works in SillyTavern)', (await lastMes()).includes('Mood: calm') && (await lastMes()).includes('The sky: rain.'), await lastMes());

    // ---- Our rules of when a regex runs are SillyTavern's ----
    const eng = await P.ev(`await (async () => {
        const G = ${G}, X = window.__stDesktopPromptRegex, S = ${S}, was = S.extensions, wrong = []; let n = 0;
        try {
            for (const [markdownOnly, promptOnly] of [[true, false], [false, true], [true, true], [false, false]]) for (const placement of [[1], [2], [1, 2]]) for (const [minDepth, maxDepth] of [[null, null], [2, null], [null, 1], [0, 0], [-1, 3], ['', '']]) for (const disabled of [true, false]) {
                const s = { id: 't', scriptName: 't', findRegex: '/x/g', replaceString: 'y', trimStrings: [], placement, disabled, markdownOnly, promptOnly, runOnEdit: true, substituteRegex: 0, minDepth, maxDepth };
                S.extensions = { ...was, regex_scripts: [s] };
                for (const place of [1, 2]) for (const depth of [undefined, 0, 1, 2, 5]) for (const on of ['screen', 'ai', 'chat']) { n++; const real = G.getRegexedString('x', place, { isMarkdown: on === 'screen', isPrompt: on === 'ai', depth }) === 'y'; if (real !== X.runsOn(s, on, { place, depth })) wrong.push([markdownOnly, promptOnly, placement, minDepth, maxDepth, place, depth, on].join()); }
            }
        } finally { S.extensions = was; }
        return { n, wrong: wrong.length, first: wrong.slice(0, 3) };
    })()`);
    const same = await P.ev(`await (async () => {
        const G = ${G}, X = window.__stDesktopPromptRegex, wrong = []; let n = 0;
        for (const findRegex of ['/<s>([\\\\s\\\\S]*?)<\\\\/s>/g', '/<s>(?<in>.*?)<\\\\/s>/', 'plain', '/a/q', '/(/', '/x/gg', '/PLAIN/i', '<s>', '/^/gm']) for (const replaceString of ['', 'y', '[$1]', '$<in>-$2', '{{match}}{{MATCH}}', '$0$0', '$&'])
            for (const trimStrings of [[], ['l'], ['']]) for (const t of ['a <s>hello</s> plain /a/q', 'x\\n<s>two\\nlines</s>', '']) { n++; const s = { findRegex, replaceString, trimStrings, substituteRegex: 0 }, go = f => { try { return f(s, t); } catch { return 'throws'; } }, real = go(G.runRegexScript), mine = go(X.runOne); if (real !== mine) wrong.push([findRegex, replaceString, trimStrings, real, mine].join(' ~ ')); }
        return { n, wrong: wrong.length, first: wrong.slice(0, 3) };
    })()`);
    check('and running one gives what SillyTavern gives', same.n > 500 && same.wrong === 0, JSON.stringify(same));
    check('our rules say the same as SillyTavern\'s engine', eng.n > 1000 && eng.wrong === 0, JSON.stringify(eng));

    // ---- At a prompt ----
    await open('rx-status');
    check('a prompt with regexes has one quiet line', await text(AT) === '2 regexes Attach + Regex', await text(AT)); await shot('1-line');
    await on(`${AT}.querySelector('.fold')`);
    check('a click shows them, and what they change', /Status box <status> … <\/status> → in its own look Chat Display Hide status <status> … <\/status> → not sent Outgoing Prompt/.test(await text(AT)), await text(AT)); await shot('2-at-prompt');
    await on(`${rx(AT, 'r-box')}.querySelector('.name')`);
    check('a click on one shows what it does', /Find Regex \/<status>.*Replace With <b>Mood: \$1<\/b>/.test(await text(AT)), await text(AT)); await shot('3-open');
    await on(`${rx(AT, 'r-box')}.querySelector('.sw')`);
    check('its switch', await live() === 'Weather line|-Status box|Hide status|No dashes' && (await text(AT)).startsWith('2 regexes, 1 off'), await live());
    check('it is not in the saved preset yet: Save is there', await until(`!${E}.querySelector('.save').disabled`, 4000) && await file() === 'Weather line|Status box|Hide status|No dashes', await file());
    await key('z', 2); check('Ctrl+Z takes it back', await exact() === start && await until(`${E}.querySelector('.save').disabled`, 4000), await live());
    await key('y', 2); check('Ctrl+Y does it again', (await live()).includes('-Status box')); await key('z', 2);
    await P.ev(`${K}.prompteditor.select('rx-plain'); 'ok'`); check('a prompt without regexes has nothing', await text(AT) === '');

    // ---- Nothing done to a prompt changes them ----
    const untouched = [];
    for (const [what, run] of [
        ['moved', () => drag(`${row('rx-weather')}.querySelector('.grip')`, row('rx-status'))], ['moved up', async () => { await P.ev(`${row('rx-status')}.querySelector('.name').focus(); 'ok'`); await key('ArrowUp', 1); }],
        ['off', () => on(`${row('rx-status')}.querySelector('.sw')`)], ['on', () => on(`${row('rx-status')}.querySelector('.sw')`)],
        ['taken out', async () => { await P.ev(`${K}.prompteditor.select('rx-weather'); 'ok'`); await on(`${E}.querySelector('.own')`); await item(/^Take out/); }],
        ['deleted', async () => { await P.ev(`${K}.prompteditor.select('rx-status'); 'ok'`); await on(`${E}.querySelector('.own')`); await item(/^Delete/); }],
    ]) { const was = (await st()).undo; await run(); untouched.push([what, (await st()).undo > was && await exact() === start]); }
    check('moved, off, taken out, deleted: the regexes stay as they are', untouched.every(u => u[1]), JSON.stringify(untouched));
    check('deleted: it says so', /Status” deleted\. Its 2 regexes stay, old messages need them\..*Undo/.test(await toast()), await toast()); await shot('4-deleted');
    for (let i = 0; i < 6; i++) await key('z', 2);
    check('all of it taken back', await exact() === start && !!(await P.ev(`!!${PM}.getPromptById('rx-status')`)) && !(await st()).undo);

    // ---- A tag that was renamed ----
    await P.ev(`${K}.prompteditor.select('rx-status'); 'ok'`); await until(`!!${E}.querySelector('.text [data-stdesk-ide-editor]')?.shadowRoot?.querySelector('.cm-content')`);
    const T = `${E}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`, write = async t => { await P.ev(`${T}.querySelector('.cm-content').focus(); 'ok'`); await key('a', 2); await P.send('Input.insertText', { text: t }); await sleep(800); };
    await write('End every reply with <state>mood</state>.');
    check('its tag is gone from the text: a line says so', (await text(AT)).includes('The regex “Status box” looks for <status>, which is gone from this prompt.'), await text(AT)); await shot('5-gone');
    await write('End every reply with <status>mood</status>.'); check('and it goes when the tag is back', /^2 regexes/.test(await text(AT)) && !/gone/.test(await text(AT)), await text(AT));

    // ---- All of them ----
    await list();
    check('all regexes, in the order they run, with their prompts', /^4 regexes Show texts They run from top to bottom[^.]*\. Weather line \[Weather: …\] → .* Weather Status box <status> … <\/status> → in its own look Status Hide status <status> … <\/status> → not sent Status No dashes — → “,”$/.test(await text(ALL)), await text(ALL)); await shot('6-all');
    const quietNow = await P.ev(`[...${ALL}.querySelectorAll('button, input')].filter(b => b.getClientRects().length).length`); check('few controls: a switch and a name each', quietNow === 3 + 4 * 2, String(quietNow));
    await drag(`${rx(ALL, 'r-dash')}.querySelector('.grip')`, rx(ALL, 'r-weather'));
    check('dragged to the top', await live() === 'No dashes|Weather line|Status box|Hide status', await live());
    await P.ev(`${rx(ALL, 'r-dash')}.querySelector('.name').focus(); 'ok'`); await key('ArrowDown', 1);
    check('Alt and an arrow move it by one, and it keeps the focus', await live() === 'Weather line|No dashes|Status box|Hide status' && await P.ev(`${E}.activeElement.closest('.rx')?.dataset.id`) === 'r-dash', await live());
    await key('ArrowDown', 1); await key('ArrowDown', 1); check('to the end', await live() === 'Weather line|Status box|Hide status|No dashes', await live());
    await P.ev(`${ALL}.querySelector('.find').focus(); 'ok'`); await P.send('Input.insertText', { text: 'status' }); await sleep(200);
    check('find looks at names, patterns and prompts, and stays in the field', await P.ev(`[...${ALL}.querySelectorAll('.rx')].map(r => r.dataset.id).join()`) === 'r-box,r-hide' && await P.ev(`${E}.activeElement?.value`) === 'status');
    await key('Escape'); check('Escape empties it first', (await st()).side === 'regex' && await P.ev(`${ALL}.querySelectorAll('.rx').length`) === 4);
    await on(`${rx(ALL, 'r-dash')}.querySelector('.name')`); await on(`[...${rx(ALL, 'r-dash')}.querySelectorAll('.rxmore button')].find(b => b.textContent === 'Delete')`);
    check('deleted, with Undo', await live() === 'Weather line|Status box|Hide status' && /“No dashes” deleted\..*Undo/.test(await toast()), await toast()); await on(`${E}.querySelector('.toast button')`);
    check('and back in its place', await live() === 'Weather line|Status box|Hide status|No dashes');

    // ---- Sort like the prompts ----
    const sort = async () => { await on(`${ALL}.querySelector('.rxtop .ico')`); await item(/^Sort like/); await until(`!/Comparing/.test(${E}.querySelector('.toast').textContent) || ${K}.prompteditor.getState().regex.comparing`, 5000); await sleep(200); };
    await sort();
    check('sorted like the prompts: nothing looks different, so it just does it', await live() === 'Status box|Hide status|Weather line|No dashes' && /Everything looks the same/.test(await toast()), `${await live()} ${await toast()}`);
    await on(`${E}.querySelector('.toast button')`); check('with Undo', await live() === 'Weather line|Status box|Hide status|No dashes');
    await P.ev(`await (async () => { const S = ${S}, l = S.extensions.regex_scripts; S.extensions = { ...S.extensions, regex_scripts: l.map(r => (r.id === 'r-weather' ? { ...r, replaceString: 'The <status>sky</status>: $1.' } : r)) }; })(); 'ok'`);
    const set = await exact(); await P.ev(`${K}.prompteditor.select('rx-plain'); 'ok'`); await list(); await sort();
    check('it would change a message: it shows it first and waits', await exact() === set && /This changes 1 of the last messages\./.test(await text(ALL)) && /Mood: sky/.test(await text(ALL)), await text(ALL)); await shot('7-compare');
    await on(`[...${ALL}.querySelectorAll('button')].find(b => b.textContent === 'Leave it')`); check('"Leave it" leaves it', await exact() === set && !(await st()).regex.comparing);
    await sort(); await on(`[...${ALL}.querySelectorAll('button')].find(b => b.textContent === 'Sort')`); check('"Sort" sorts', (await live()).startsWith('Status box|Hide status|Weather line'), await live()); await key('z', 2);
    await P.ev(`await (async () => { const S = ${S}; S.extensions = { ...S.extensions, regex_scripts: ${start}.map(r => (r.id === 'r-box' ? { ...r, findRegex: '/(a+)+b<status>/' } : r)) }; ${PM}.getPromptById('rx-weather').content = 'Start with [Weather: sunny]. ${'a'.repeat(60)}!'; })(); 'ok'`);
    await P.ev(`${K}.prompteditor.select('rx-plain'); 'ok'`); await list(); const slow = await exact(), t0 = Date.now(); await sort(); const beat = await P.ev('1 + 1');
    check('a pattern that hangs: the window goes on, and it asks', beat === 2 && Date.now() - t0 < 9000 && await exact() === slow && /took too long/.test(await text(ALL)), `${Date.now() - t0} ms ${await text(ALL)}`); await on(`[...${ALL}.querySelectorAll('button')].find(b => b.textContent === 'Leave it')`);
    await P.ev(`await (async () => { const S = ${S}; S.extensions = { ...S.extensions, regex_scripts: ${start} }; ${PM}.getPromptById('rx-weather').content = 'Start with [Weather: sunny].'; })(); 'ok'`);

    // ---- What changed, Save, the page behind the window ----
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(400); await open('rx-status');
    const place = await P.ev(`(b => { b.scrollTop = 40; return Math.round(b.scrollTop); })(document.querySelector('#chat'))`);
    if (!/Chat Display/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`);
    await on(`${rx(AT, 'r-box')}.querySelector('.sw')`);
    await on(`${E}.querySelector('.head .more')`); await item(/^What changed/);
    check('"What changed" names the regex', /Regexes: Status box off/.test((await P.ev(`${E}.querySelector('.changes').innerText`)).replace(/\s+/g, ' ')), await P.ev(`${E}.querySelector('.changes').innerText`)); await shot('8-changed');
    await on(`[...${E}.querySelectorAll('.changes .change')].find(b => b.textContent.includes('Status box'))`); check('a click shows it in the list', (await st()).side === 'regex' && (await st()).regex.open === 'r-box');
    check('the chat behind waits', (await lastMes()).includes('Mood: calm'));
    await key('Escape'); await key('Escape');
    check('closed: the messages are drawn again, where they were', !(await st()).open && await until(`!document.querySelector('#chat .last_mes .mes_text').textContent.includes('Mood: calm')`, 5000) && Math.abs(await P.ev(`document.querySelector('#chat').scrollTop`) - place) < 3, `${place} ${await P.ev(`document.querySelector('#chat').scrollTop`)} ${await lastMes()}`);
    const panel = `document.querySelector('#saved_preset_scripts [id="r-box"]')`;
    check('SillyTavern\'s own panel knows it', await until(`${panel}?.querySelector('.disable_regex').checked === true`, 4000));
    await open('rx-status'); if (!/Chat Display/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`); check('Undo is still there after closing', (await st()).undo > 0, String((await st()).undo));
    await list(); await drag(`${rx(ALL, 'r-dash')}.querySelector('.grip')`, rx(ALL, 'r-weather')); await on(`${E}.querySelector('.save')`);
    check('Save writes them into the preset', await until(`${pm}.getCompletionPresetByName(${JSON.stringify(NAME)}).extensions.regex_scripts[0].id === 'r-dash'`, 6000) && await file() === 'No dashes|Weather line|-Status box|Hide status' && await until(`${E}.querySelector('.save').disabled`, 5000), await file());
    check('and into its file', await until(`true`, 100) && JSON.parse(fs.readFileSync(path.join(DIR, `${NAME}.json`), 'utf8')).extensions.regex_scripts.map(r => r.id).join() === 'r-dash,r-weather,r-box,r-hide');
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(500);

    // ---- Taller messages above: what is read stays where it is ----
    await P.ev(`await (async () => { const c = ${C}, S = await import('/script.js'), m = mes => ({ name: 'Seraphina', is_user: false, is_system: false, mes, extra: {}, send_date: Date.now() }); for (let i = 0; i < 6; i++) c.chat.push(m('<status>tall ' + i + '</status>'), m('She walks on. '.repeat(60))); await c.saveChat(); const O = ${S}; O.extensions = { ...O.extensions, regex_scripts: O.extensions.regex_scripts.map(r => (r.id === 'r-box' ? { ...r, disabled: true, replaceString: '<p>box</p><p>box</p><p>box</p><p>box</p><p>box</p><p>$1</p>' } : r)) }; await S.reloadCurrentChat(); })(); 'ok'`); await sleep(600);
    const seenNow = () => P.ev(`(() => { const b = document.querySelector('#chat'), t = b.getBoundingClientRect().top, m = [...b.querySelectorAll('.mes')].find(x => x.getBoundingClientRect().bottom > t); return { id: m.getAttribute('mesid'), y: Math.round(m.getBoundingClientRect().top - t), end: Math.round(b.scrollHeight - b.clientHeight - b.scrollTop), tall: Math.round(b.scrollHeight) }; })()`);
    const flip = async () => { await open('rx-status'); if (!/Chat Display/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`); await on(`${rx(AT, 'r-box')}.querySelector('.sw')`); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(700); };
    await P.ev(`(b => { b.scrollTop = b.scrollHeight; return 'ok'; })(document.querySelector('#chat'))`); await sleep(200); const e1 = await seenNow(); await flip(); const e2 = await seenNow();
    check('at the end of the chat: still at the end', e1.end < 4 && e2.end < 4 && e2.tall > e1.tall + 200, JSON.stringify([e1, e2]));
    await P.ev(`(b => { const m = [...b.querySelectorAll('.mes')].at(-9); b.scrollTop += m.getBoundingClientRect().top - b.getBoundingClientRect().top + 30; return 'ok'; })(document.querySelector('#chat'))`); await sleep(200); const m1 = await seenNow(); await flip(); const m2 = await seenNow();
    check('in the middle: the same line is on top', m1.id === m2.id && Math.abs(m1.y - m2.y) < 3 && m2.tall < m1.tall - 200, JSON.stringify([m1, m2]));

    // ---- Changed in SillyTavern's own panel meanwhile ----
    await P.ev(`${panel}.querySelector('.regex-toggle-on').click(); 'ok'`); await sleep(1200);
    check('its switch there changes the right one, none is lost', await live() === 'No dashes|Weather line|-Status box|Hide status', await live());
    await P.ev(`${panel}.querySelector('.regex-toggle-off').click(); 'ok'`); await sleep(1200);
    check('(and on again)', await live() === 'No dashes|Weather line|Status box|Hide status', await live());
    await open('rx-status'); check('changed there: an old step back would undo that too, so there is none', (await st()).undo === 0);

    // ---- Off for the whole preset ----
    await P.ev(`${pm}.selectPreset(${pm}.findPreset(${JSON.stringify(NOT)})); 'ok'`); await until(`${K}.prompteditor.getState().preset === ${JSON.stringify(NOT)} && ${K}.prompteditor.getState().regex.ready`, 6000); await sleep(400); await P.ev(`${K}.prompteditor.select('rx-status'); 'ok'`);
    check('somebody said no to them: the line says so', (await text(AT)).startsWith('2 regexes, off'), await text(AT));
    if (!/Switch on/.test(await text(AT))) await on(`${AT}.querySelector('.fold')`); await shot('9-not-allowed');
    await on(`[...${AT}.querySelectorAll('button')].find(b => b.textContent === 'Switch on')`);
    check('and can switch them on', await P.ev(`${G}.isPresetScriptsAllowed('openai', ${JSON.stringify(NOT)})`) && !/off/.test(await text(AT)), await text(AT));

    // ---- Copied to another preset ----
    const mig = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`, theirs = () => P.ev(`(${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}).extensions?.regex_scripts || []).map(r => r.scriptName).join('|')`);
    const copy = async (id, tick = true, clash = 'rename') => { await P.ev(`${K}.prompteditor.select('${id}'); 'ok'`); await on(`${E}.querySelector('.own')`); await item(/another preset/); await until(`${K}.promptmgr.getState().migrateOpen`, 3000); await sleep(300); await P.ev(`[...${mig}.querySelectorAll('.mig-item')].find(b => b.textContent.includes(${JSON.stringify(OTHER)})).click(); 'ok'`); await sleep(250); const t = await P.ev(`(r => r.hidden ? '' : r.textContent)(${mig}.querySelector('.mig-rx'))`); if (!tick) await P.ev(`${mig}.querySelector('.mig-rx input').click(); 'ok'`); await P.ev(`(s => { s.value = '${clash}'; s.dispatchEvent(new Event('change')); return 'ok'; })([...${mig}.querySelectorAll('select.mig-sel')].find(s => [...s.options].some(o => o.value === 'overwrite')))`); await shot('10-copy'); await P.ev(`${mig}.querySelector('.dialog.narrow .bbtn.primary').click(); 'ok'`); await until(`!${K}.promptmgr.getState().migrateOpen`, 6000); await sleep(400); return t; };
    const tick = await copy('rx-status');
    check('copying a prompt takes its regexes along', tick === 'With the 2 regexes that go with it' && await theirs() === 'Status box|Hide status' && /and 2 regexes to/.test(await toast()), `${tick} ${await theirs()} ${await toast()}`);
    check('they work there', await P.ev(`${G}.isPresetScriptsAllowed('openai', ${JSON.stringify(OTHER)})`));
    await copy('rx-status'); check('a second time: not twice', await theirs() === 'Status box|Hide status' && !/regex/.test(await toast()), `${await theirs()} ${await toast()}`);
    await P.ev(`await (async () => { const S = ${S}; S.extensions = { ...S.extensions, regex_scripts: S.extensions.regex_scripts.map(r => (r.id === 'r-box' ? { ...r, replaceString: 'NEW' } : r)) }; })(); 'ok'`);
    await copy('rx-status', true, 'overwrite'); check('copied over the old prompt: the older regex is replaced, not in front of the new one', await theirs() === 'Status box|Hide status' && await P.ev(`${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}).extensions.regex_scripts[0].replaceString`) === 'NEW', await theirs());
    await copy('rx-weather', false); check('the tick off: they stay here', await theirs() === 'Status box|Hide status', await theirs());
    check('no regexes: nothing about them', await copy('rx-plain') === '');
    await P.ev(`${pm}.savePreset(${JSON.stringify(OTHER)}, (b => { delete b.extensions; return b; })(structuredClone(${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}))), { skipUpdate: true }); delete ${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}).extensions; ${G}.disallowPresetScripts('openai', ${JSON.stringify(OTHER)}); 'ok'`); await sleep(500);
    await copy('rx-weather'); check('(one goes over)', await theirs() === 'Weather line', await theirs()); await on(`${E}.querySelector('.toast button')`);
    check('Undo takes the regexes back too', await until(`!(${pm}.getCompletionPresetByName(${JSON.stringify(OTHER)}).extensions?.regex_scripts || []).length && !${G}.isPresetScriptsAllowed('openai', ${JSON.stringify(OTHER)})`, 5000), await theirs());

    // ---- Ask mode; without regexes nothing is there ----
    await P.ev(`${K}.prompteditor.select('rx-status'); 'ok'`); await list(); await on(`${rx(ALL, 'r-box')}.querySelector('.name')`);
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), ids = await P.ev(`[...${E}.querySelectorAll('button, input')].map(e => e.dataset.guide || e.closest('[data-guide]')?.dataset.guide || 'none: ' + e.className)`);
    check('ask mode knows every control', ids.every(i => known.has(i)), [...new Set(ids.filter(i => !known.has(i)))].join('|'));
    await P.ev(`${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await until(`${K}.prompteditor.getState().preset === 'Default'`, 5000); await sleep(400); await on(`${E}.querySelector('.head .more')`);
    check('a preset without regexes: no entry, no line', !/regex/i.test(await P.ev(`${E}.querySelector('.menu').textContent`)) && await text(AT) === ''); await key('Escape'); await key('Escape');
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); }
finish();
