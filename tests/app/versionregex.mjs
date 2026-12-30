// V2: regexes only for one version of a prompt, versions copied and exported, several prompts put into one and out again.
//   node tests/app/versionregex.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), NAME = 'VR test', OTHER = 'VR other';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^VR /.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, M = `document.querySelector('[data-stdesk-part="promptmgr"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`;
const C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`, S = `(await import('/scripts/openai.js')).oai_settings`, PM = `(await import('/scripts/openai.js')).promptManager`, G = `(await import('/scripts/extensions/regex/engine.js'))`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const on = async (e, more = {}) => { await until(`!!(${e})`, 4000); await P.ev(`${e}.scrollIntoView({ block: 'center' }); 'ok'`); const [x, y] = await P.ev(`(el => { const r = el.getBoundingClientRect(), left = el.matches('.row .name'); return [left ? r.left + Math.min(20, r.width / 2) : r.left + r.width / 2, r.top + r.height / 2]; })(${e})`); await mouse('mouseMoved', x, y, { buttons: 0 }); await sleep(100); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await sleep(200); };
const CODES = { Escape: 27, Enter: 13, ArrowLeft: 37, ArrowRight: 39 };
const key = async (k, modifiers = 0) => { for (const type of [k === 'Enter' ? 'keyDown' : 'rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, ...(k === 'Enter' ? { text: '\r' } : {}), key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: CODES[k] || k.toUpperCase().charCodeAt(0), modifiers }); await sleep(200); };
const type = async t => { await P.send('Input.insertText', { text: t }); await sleep(250); };
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`, PO = `document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot`;
const row = id => `${PL}.querySelector('.row[data-id="${id}"]')`, li = id => `document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="${id}"]')`;
const item = re => `[...${E}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`, moreOf = re => `${item(re)}.parentElement.querySelector('.imore')`, items = () => P.ev(`${E}.querySelector('.menu').hidden ? '' : [...${E}.querySelectorAll('.menu .item')].map(b => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent).join('|')`);
const pitem = re => `[...${PO}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`, pmoreOf = re => `${pitem(re)}.parentElement.querySelector('.imore')`, pitems = () => P.ev(`${PO}.querySelector('.menu').hidden ? '' : [...${PO}.querySelectorAll('.menu .item')].map(b => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent).join('|')`);
const toast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${E}.querySelector('.toast'))`);
const open = async id => { await P.ev(`await ${K}.prompteditor.open(${JSON.stringify({ id })}); 'ok'`); await until(`${K}.prompteditor.getState().regex?.ready`, 4000); await sleep(300); };
const textOf = id => P.ev(`${S}.prompts.find(p => p.identifier === '${id}')?.content`), nameOf = id => P.ev(`${S}.prompts.find(p => p.identifier === '${id}')?.name`);
const rec = id => P.ev(`(r => r ? r.list.map(v => (v.id === r.on ? '*' : '') + v.name + (v.regexes ? ':' + v.regexes.length : '') + (v.off ? '-off' : '')).join('|') : '')(${S}.extensions?.st_desktop_versions?.['${id}'])`);
const regexes = () => P.ev(`(${S}.extensions?.regex_scripts || []).map(s => (s.disabled ? '-' : '') + s.replaceString).join(' ')`), orderNow = () => P.ev(`${PM}.getPromptOrderForCharacter(${PM}.activeCharacter).map(o => (o.enabled ? '' : '-') + o.identifier).filter(x => /vr-/.test(x)).join(' ')`);
const whole = () => P.ev(`JSON.stringify([${S}.extensions, ${S}.prompts, ${PM}.getPromptOrderForCharacter(${PM}.activeCharacter)])`);
const nav = () => P.ev(`(v => v.hidden ? '' : v.querySelector('.vname').value + ' ' + v.querySelector('.vof').innerText.trim())(${E}.querySelector('.vers'))`);
const at_ = () => P.ev(`[...${E}.querySelectorAll('.regex .rxrow')].map(r => (r.querySelector('.sw').getAttribute('aria-checked') === 'true' ? '' : '-') + r.innerText.replace(/\\s+/g, ' ').trim()).join('|')`), openAt = async () => { if (!await P.ev(`!!${E}.querySelector('.regex .rxrow')`)) await on(`${E}.querySelector('.regex .fold')`); };
const pickFor = (where, v) => P.ev(`(s => { s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })(${E}.querySelector('${where} select[data-guide="ui-plus-pe-regex-version"]'))`), choices = where => P.ev(`(s => s ? [...s.options].map(o => (o.selected ? '*' : '') + o.textContent).join('|') : '')(${E}.querySelector('${where} select[data-guide="ui-plus-pe-regex-version"]'))`);
const chatHas = () => P.ev(`[...document.querySelectorAll('#chat .mes_text')].map(m => m.innerHTML).join().match(/data-vr="(\\w+)"/)?.[1] || ''`);

try {
    a = await launch({ name: 'versionregex', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.prompteditor?.isOn?.() && ${C}.characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(500);
    await P.ev(`await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        const add = (id, name, content, enabled = true, more = {}) => { b.prompts.push({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more }); o.push({ identifier: id, enabled }); };
        add('vr-think', 'Thoughts', 'Start with <thoughts>…</thoughts>.'); add('vr-short', 'Style: Short', 'Write short. {{setvar::len::100}}'); add('vr-long', 'Style: Long', 'Write long. <thoughts>deep</thoughts>', false); add('vr-dark', 'Style: Dark', 'Write dark.', true); add('vr-reads', 'Reads', '{{getvar::len}} words'); add('vr-x', 'Something', 'x'); add('vr-y', 'Another', 'y', false);
        const re = (id, scriptName, tag, how) => ({ id, scriptName, findRegex: '/<' + tag + '>([\\\\s\\\\S]*?)<\\\\/' + tag + '>/g', replaceString: how, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        b.extensions = { regex_scripts: [re('vr-1', 'Thought box', 'thoughts', '<b data-vr="old">$1</b>'), re('vr-2', 'Dark look', 'dark', 'DARK')], st_desktop_regex: { links: { 'vr-1': ['vr-think'], 'vr-2': ['vr-dark'] } } };
        for (const n of [${JSON.stringify(NAME)}, ${JSON.stringify(OTHER)}]) { ${G}.allowPresetScripts('openai', n); const c = structuredClone(b); if (n === ${JSON.stringify(OTHER)}) { c.prompts = c.prompts.filter(x => !/^vr-/.test(x.identifier)); for (const l of c.prompt_order) l.order = l.order.filter(x => !/^vr-/.test(x.identifier)); delete c.extensions; } await p.savePreset(n, c); }
        p.selectPreset(p.findPreset(${JSON.stringify(NAME)}));
        const chat = ${C}.chat; chat.at(-1).is_user = false; chat.at(-1).mes = 'Hm. <thoughts>I wonder.</thoughts> Yes.'; (await import('/script.js')).updateMessageBlock(chat.length - 1, chat.at(-1));
    })(); 'ok'`); await sleep(1500);

    // ---- For all versions, only for this one ----
    await open('vr-think'); const start = await whole(); await openAt(); await on(`${E}.querySelector('.regex .rxrow .name')`);
    check('without versions there is nothing to choose', await choices('.regex') === '', await choices('.regex'));
    await on(`${E}.querySelector('.own')`); await on(item(/^New version/)); await openAt(); check('with versions: for all of them, unless one says otherwise', await choices('.regex') === '*All versions|Only “Version 2”', await choices('.regex')); await shot('r1-for');
    await pickFor('.regex', 'one'); await sleep(300); check('"Only": this version has its own copy, the other one keeps the old', await rec('vr-think') === 'Original:1|*Version 2:1' && await regexes() === '-<b data-vr="old">$1</b> <b data-vr="old">$1</b> DARK', `${await rec('vr-think')} / ${await regexes()}`);
    check('one row at the prompt, with the name of the version; the notice says it', await at_() === 'Thought box <thoughts> … </thoughts> → in its own look Chat Display · Version 2' && /only for “Version 2”/.test(await toast()), `${await at_()} / ${await toast()}`); check('it is open, "Only" is chosen', await choices('.regex') === 'All versions|*Only “Version 2”', await choices('.regex'));
    await on(`[...${E}.querySelectorAll('.regex .rxmore button')].find(b => b.textContent === 'Edit')`); check('the form has the same line', await choices('.rxform') === 'All versions|*Only “Version 2”', await choices('.rxform')); await shot('r2-form');
    await on(`${E}.querySelector('.rxform [data-f="replaceString"]')`); await key('a', 2); await type('<i data-vr="new">$1</i>'); await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); await sleep(400); check('changed for this version only', await regexes() === '-<b data-vr="old">$1</b> <i data-vr="new">$1</i> DARK', await regexes());
    check('"All regexes" names the version of each', /Thoughts · Original/.test(await P.ev(`${E}.querySelector('.rxlist').innerText`)) && /Thoughts · Version 2/.test(await P.ev(`${E}.querySelector('.rxlist').innerText`)), await P.ev(`${E}.querySelector('.rxlist').innerText`)); await shot('r3-all');
    await P.ev(`${K}.prompteditor.select('vr-think'); 'ok'`); const two = await whole();
    await key('ArrowLeft', 1); check('Alt+←: the regexes change with the text', await nav() === 'Original 1/2' && await regexes() === '<b data-vr="old">$1</b> -<i data-vr="new">$1</i> DARK' && await at_() === 'Thought box <thoughts> … </thoughts> → in its own look Chat Display · Original', `${await nav()} ${await regexes()} ${await at_()}`);
    await key('ArrowRight', 1); check('and back to the letter', await whole() === two); await key('z', 2); check('one step back takes text and regexes', await nav() === 'Original 1/2' && /^<b/.test(await regexes()), await regexes()); await key('y', 2); check('(again)', await whole() === two);
    await P.ev(`${K}.prompteditor.close(); 'ok'`); check('the chat shows it as this version wants it', await until(`!!document.querySelector('#chat [data-vr="new"]')`, 4000), await chatHas());

    // ---- A version without one: old messages keep their look ----
    await open('vr-think'); await on(`${E}.querySelector('.own')`); await on(item(/^New version/)); check('a new version has what the one before has', await rec('vr-think') === 'Original:1|Version 2:1|*Version 3:1', await rec('vr-think'));
    await openAt(); await P.ev(`(b => b && b.click())(${E}.querySelector('.regex .rx:not(.open) .name')); 'ok'`); await sleep(200); check('for two of them: it says for which', await choices('.regex') === 'All versions|*Only “Version 2”, “Version 3”|Only “Version 3”', await choices('.regex'));
    await on(`[...${E}.querySelectorAll('.regex .rxmore button')].find(b => b.textContent === 'Detach')`); check('let go: it is no longer for a version', await rec('vr-think') === 'Original:1|Version 2|*Version 3', await rec('vr-think')); await key('z', 2); await key('z', 2); check('(back)', await whole() === two);

    // ---- Back to all ----
    await openAt(); await P.ev(`(b => b && b.click())(${E}.querySelector('.regex .rx:not(.open) .name')); 'ok'`); await sleep(200); await pickFor('.regex', 'all'); await sleep(300); check('"All versions": the other one for the same tag is off, none runs twice', await rec('vr-think') === 'Original:1-off|*Version 2' && await regexes() === '-<b data-vr="old">$1</b> <i data-vr="new">$1</i> DARK' && /for all versions now/.test(await toast()), `${await rec('vr-think')} ${await regexes()} ${await toast()}`); await key('z', 2);
    await on(`${row('vr-think')}.querySelector('.act-ver')`); await on(pmoreOf(/^Original/)); check('the menu of a version', await pitems() === 'Rename|Make it its own prompt|Delete', await pitems()); await shot('r4-version-menu'); await on(pitem(/^Delete/)); check('deleted with its regex', /“Original” deleted, with its regex\./.test(await toast()) && await regexes() === '<i data-vr="new">$1</i> DARK' && await rec('vr-think') === '', `${await toast()} ${await regexes()} ${await rec('vr-think')}`); await key('z', 2); check('Undo', await whole() === two);
    await on(`${row('vr-think')}.querySelector('.act-ver')`); await on(pmoreOf(/^Original/)); await on(pitem(/^Make it/)); { const own = (await orderNow()).match(/vr-think -(\S+)/)?.[1] || await P.ev(`${S}.prompts.at(-1).identifier`); check('a version becomes a prompt of its own, below, off, with its regex', await nameOf(own) === 'Thoughts (Original)' && await rec('vr-think') === '' && await P.ev(`${S}.extensions.st_desktop_regex.links['vr-1']?.join()`) === own && (await P.ev(`${K}.prompteditor.getState().current`)) === own, `${own} ${await nameOf(own)} ${await rec('vr-think')}`); } await key('z', 2); check('(back)', await whole() === two);
    await on(`${row('vr-think')}.querySelector('.name')`); await on(`${E}.querySelector('.own')`); await on(item(/^Duplicate/)); check('Duplicate: a regex of this version is copied, not shared', await P.ev(`Object.values(${S}.extensions.st_desktop_regex.links).every(l => l.length === 1) && ${S}.extensions.regex_scripts.length`) === 4, await regexes()); await key('z', 2);

    // ---- Several prompts into one ----
    const before = await whole(), choose = async (...ids) => { await on(`${row(ids[0])}.querySelector('.name')`); for (const id of ids.slice(1)) await on(`${row(id)}.querySelector('.name')`, { modifiers: 2 }); await P.ev(`${row(ids[0])}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 300, clientY: 300 })); 'ok'`); await sleep(200); };
    await choose('vr-short', 'vr-long', 'vr-dark'); check('several chosen: the menu offers it', /Make one with versions\|/.test(await pitems()), await pitems()); await shot('j1-menu'); await on(pitem(/^Make one/));
    check('one row is left, called what they have in common', await orderNow() === 'vr-think vr-short vr-reads vr-x -vr-y' && await nameOf('vr-short') === 'Style' && await rec('vr-short') === '*Short|Long|Dark:1', `${await orderNow()} ${await nameOf('vr-short')} ${await rec('vr-short')}`); check('the notice: which one is sent now', /Only “Short” is sent now\./.test(await toast()), await toast()); check('it is chosen, no longer several', await nav() === 'Short 1/3' && await P.ev(`${PL}.querySelector('.many').hidden`), await nav()); await shot('j2-one');
    await key('ArrowRight', 1); check('a variable the next version doesn\'t set is told', await textOf('vr-short') === 'Write long. <thoughts>deep</thoughts>' && /“len”/.test(await toast()), await toast()); await key('ArrowLeft', 1);
    await on(`${row('vr-short')}.querySelector('.act-ver')`); await on(pmoreOf(/^Long/)); await on(pitem(/^Make it/)); check('one taken out again has its old id and name', await orderNow() === 'vr-think vr-short -vr-long vr-reads vr-x -vr-y' && await nameOf('vr-long') === 'Style: Long' && await textOf('vr-long') === 'Write long. <thoughts>deep</thoughts>', `${await orderNow()} ${await nameOf('vr-long')}`);
    for (let i = 0; i < 4 && await whole() !== before; i++) await key('z', 2); check('Undo to the start', await whole() === before);
    await choose('vr-x', 'vr-y'); await on(pitem(/^Make one/)); check('nothing in common: its name can be typed at once', await P.ev(`${E}.activeElement?.matches('.title') && ${E}.querySelector('.title').value`) === 'Something', await nameOf('vr-x')); await type('Mine'); await key('Enter'); check('typed', await nameOf('vr-x') === 'Mine' && await rec('vr-x') === '*Something|Another', await rec('vr-x')); for (let i = 0; i < 4 && await whole() !== before; i++) { await P.ev(`${E}.querySelector('.win').focus(); 'ok'`); await key('z', 2); } check('(back)', await whole() === before);
    await choose('vr-x', 'chatHistory'); await on(pitem(/^Make one/)); check('an entry SillyTavern fills in: it says why not', /SillyTavern fills in/.test(await toast()) && await whole() === before, await toast()); await key('Escape');
    await choose('main', 'nsfw'); await on(pitem(/^Make one/)); check('two of SillyTavern\'s own: why not', /SillyTavern needs/.test(await toast()) && await whole() === before, await toast()); await key('Escape');

    // ---- Copied to another preset ----
    await on(`${row('vr-think')}.querySelector('.name')`); await P.ev(`await ${K}.promptmgr.openMigrateDialog(['vr-think']); 'ok'`); await sleep(400); check('both its regexes would go along', /2 regexes/.test(await P.ev(`${M}.querySelector('.mig-modal, .mig-back, .mig-backdrop')?.innerText || ${M}.textContent`)));
    await on(`[...${M}.querySelectorAll('.mig-item')].find(b => b.textContent.includes(${JSON.stringify(OTHER)}))`); await on(`[...${M}.querySelectorAll('button')].find(b => b.textContent === 'Copy' && b.getClientRects().length)`); await sleep(800);
    const there = JSON.parse(fs.readFileSync(path.join(DIR, `${OTHER}.json`), 'utf8')), tr = Object.values(there.extensions?.st_desktop_versions || {})[0]; check('copied: all versions, each with its regex, one of them on', tr?.list.length === 2 && tr.list.every(v => v.regexes?.length === 1 && there.extensions.regex_scripts.some(s => s.id === v.regexes[0])) && there.extensions.regex_scripts.filter(s => !s.disabled).length === 1, JSON.stringify(there.extensions)?.slice(0, 900));

    // ---- Export, Compare ----
    await on(`${E}.querySelector('.save')`); await until(`${E}.querySelector('.save').disabled`, 6000); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(400);
    const all = await P.ev(`JSON.parse((await ${K}.presets.exportPresetPackage(${JSON.stringify(NAME)}, 'openai', { format: 'json', include: {} })).jsonText).extensions`), one = await P.ev(`JSON.parse((await ${K}.presets.exportPresetPackage(${JSON.stringify(NAME)}, 'openai', { format: 'json', include: { versions: false } })).jsonText).extensions`);
    check('an export has them, or not', Object.keys(all.st_desktop_versions).length === 1 && all.regex_scripts.length === 3 && !one.st_desktop_versions && one.regex_scripts.length === 2, JSON.stringify(one).slice(0, 400));
    check('exported from the prompt editor, with the window of presets closed: it is all there', all.st_desktop_regex && await P.ev(`JSON.parse((await ${K}.presets.exportPresetPackage(${JSON.stringify(NAME)}, 'openai', { format: 'json', include: {} })).jsonText).prompts.length`) > 12);
    P.ev(`${K}.presets.openExportDialog(${JSON.stringify(NAME)}); 'ok'`); await until(`!!${W}.querySelector('[data-exp-key="versions"]')`, 5000); check('the tick says how many', /Other versions of prompts\s*1/.test(await P.ev(`${W}.querySelector('[data-exp-key="versions"]').parentElement.textContent`)) && await P.ev(`${W}.querySelector('[data-exp-key="versions"]').checked`), await P.ev(`${W}.querySelector('[data-exp-key="versions"]')?.parentElement.textContent`)); check('and the line below says there is something SillyTavern doesn\'t know', !/zero extra/.test(await P.ev(`${W}.querySelector('.pkg-note').textContent`)), await P.ev(`${W}.querySelector('.pkg-note').textContent`)); await shot('e1-export'); await key('Escape'); await sleep(300);

    // Compare names the version, or how many there are
    const tags = async () => { const t = await P.ev(`[...${W}.querySelectorAll('.cmp-prow')].find(r => r.textContent.startsWith('Thoughts'))?.innerText.replace(/\\s+/g, ' ') || ''`); await key('Escape'); await sleep(300); return t; }, compare = async () => { await P.ev(`(async () => { const sel = document.querySelector('#settings_preset_openai'); await ${K}.presets.openFor(sel); await new Promise(r => setTimeout(r, 500)); const r = [...${W}.querySelectorAll('[data-name]')].find(n => n.dataset.name === ${JSON.stringify(NAME)}); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 300, clientY: 300 })); await new Promise(r => setTimeout(r, 200)); [...${W}.querySelectorAll('button')].find(b => /^Compare with/.test(b.textContent) && b.getClientRects().length).click(); })(); 'ok'`); await until(`!!${W}.querySelector('.cmp-select')`, 5000); await P.ev(`(s => { s.value = ${JSON.stringify(OTHER)}; s.dispatchEvent(new Event('change')); })(${W}.querySelector('.cmp-select')); 'ok'`); await sleep(200); };
    await P.ev(`await ${K}.prompteditor.open({ id: 'vr-think' }); 'ok'`); await sleep(300); await key('ArrowLeft', 1); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300); await compare(); await shot('e2-compare'); const t1 = await tags(); check('Compare: which version each preset uses', /“Original” → “Version 2”/.test(t1), t1); await key('Escape'); await sleep(200);
    await P.ev(`await ${K}.prompteditor.open({ id: 'vr-think' }); 'ok'`); await sleep(300); await key('ArrowRight', 1); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300);

    // ---- SillyTavern's own list (our panel list since Batch 52) ----
    await P.ev(`document.querySelector('#left-nav-panel').classList.contains('openDrawer') || document.querySelector('#leftNavDrawerIcon').click(); 'ok'`); await until(`!!${PL}?.querySelector('.row[data-id="vr-short"]')`, 5000); await sleep(300); const ls = await whole();
    const litem = re => `[...${PO}.querySelectorAll('.menu .item')].find(b => ${re}.test(b.textContent))`, ltoast = () => P.ev(`(t => t.hidden ? '' : t.textContent)(${PO}.querySelector('.toast'))`);
    await on(`${PL}.querySelector('.tb .more')`);
    await on(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Choose several/.test(b.textContent))`);
    await P.ev(`${PL}.querySelector('.row[data-id="vr-short"] .name')?.scrollIntoView({ block: 'center' }); 'ok'`);
    await on(`${PL}.querySelector('.row[data-id="vr-short"] .name')`);
    await P.ev(`${PL}.querySelector('.row[data-id="vr-dark"] .name')?.scrollIntoView({ block: 'center' }); 'ok'`);
    await on(`${PL}.querySelector('.row[data-id="vr-dark"] .name')`);
    await until(`/2 /.test(${PL}.querySelector('.many')?.textContent || '')`, 3000);
    await sleep(200);
    await P.ev(`await ${K}.promptmgr.openContextMenu('vr-short', 500, 200); 'ok'`); await sleep(400);
    check('the same in SillyTavern\'s list', await P.ev(`!!${litem(/^Make one with versions/)}`), await P.ev(`[...${PO}.querySelectorAll('.menu .item')].map(b => b.textContent).join('|')`)); await on(litem(/^Make one/)); await sleep(500); check('made there', await rec('vr-short') === '*Short|Dark:1' && /Only “Short”/.test(await ltoast()), `${await rec('vr-short')} ${await ltoast()}`); await on(`[...${PO}.querySelectorAll('.toast button')].find(b => b.textContent === 'Undo' && !b.hidden)`); await sleep(500); check('Undo there', await whole() === ls);

    // ---- Ask mode ----
    await open('vr-think'); await openAt(); const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), unknown = (await P.ev(`[...${E}.querySelectorAll('.win :is(button, input, select), .menu button')].filter(b => b.getClientRects().length).map(b => b.dataset.guide || b.className)`)).filter(g => !known.has(g)); check('ask mode knows every control', !unknown.length, [...new Set(unknown)].join());
    await P.ev(`${K}.prompteditor.close(); ${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`); await sleep(1500); await P.ev(`await (await import('/script.js')).saveSettings(); 'ok'`); void start;
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); clean(); }
finish();
