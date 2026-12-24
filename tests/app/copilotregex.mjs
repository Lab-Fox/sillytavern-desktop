// The co-pilot proposes a regex for the preset in use (R3): the card, what SillyTavern does with it, Undo, and what never gets a card.
//   node tests/app/copilotregex.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'copilotregex'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const NAME = 'RC story', FILE = path.join(DIR, `${NAME}.json`);
fs.rmSync(FILE, { force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const until = (e, ms) => waitFor(() => P.ev(e), ms);
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const S = `(await import('/scripts/openai.js')).oai_settings`, last = `[...document.querySelectorAll('#chat .mes')].at(-1).querySelector('.mes_text')`;
const re = (id, scriptName, findRegex, replaceString) => ({ id, scriptName, findRegex, replaceString, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
const PRESET = { temperature: 1, stream_openai: false, openai_max_context: 32000, prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Write on.', system_prompt: true }, { identifier: 'rc-status', name: 'Status', role: 'system', content: 'End every reply with <status>mood</status>.' }, { identifier: 'rc-dash', name: 'Dashes', role: 'system', content: 'Write <aside>…</aside> for thoughts.' }, { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true }],
    prompt_order: [{ character_id: 100001, order: ['main', 'rc-status', 'rc-dash', 'chatHistory'].map(identifier => ({ identifier, enabled: true })) }],
    extensions: { regex_scripts: [re('rc-1', 'Status: tidy', '/<status>\\s+/g', '<status>'), re('rc-2', 'Aside', '/<aside>[\\s\\S]*?<\\/aside>/g', '')] } };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const send = async text => { await Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`); await sleep(400); await waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`), 20000); await sleep(300); };
const card = () => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1); return c ? { n: document.querySelectorAll('#log .proposal').length, title: c.querySelector('.target').textContent, del: c.querySelector('.del')?.textContent, add: c.querySelector('.add')?.textContent.trim(), box: [...c.querySelectorAll('.drawn *')].map(x => x.localName + (x.style.borderTopWidth ? ' box' : '')).join(), lines: [...c.querySelectorAll('.msgline')].map(x => x.textContent), code: c.querySelector('pre')?.textContent, out: [...c.querySelectorAll('.outside')].map(x => x.textContent), state: c.querySelector('.state')?.textContent, err: c.querySelector('.err')?.textContent } : { n: 0 }; })()`);
const press = async label => { await Q.ev(`(() => { [...[...document.querySelectorAll('#log .proposal')].at(-1).querySelectorAll('button')].find(b => b.textContent === '${label}').click(); return 'ok'; })()`); };
const onDisk = () => JSON.parse(fs.readFileSync(FILE, 'utf8')), names = l => (l || []).map(s => s.scriptName).join('|');

try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'copilotregex', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!window.__stDesktopPromptRegex && SillyTavern.getContext().characters.length > 0`, 90000);
    await addProfile(P, fake.url);
    // (its preset is Default, with 4,095 tokens: too small. In the page's memory only)
    await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 32000; return 'ok'; })()`);
    await openTestChat(P, 4); await sleep(500);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.push({ name: 'Seraphina', is_user: false, is_system: false, mes: 'She waits.\\n\\n<status>calm</status>', extra: {}, send_date: Date.now() }); await c.saveChat(); await (await import('/script.js')).reloadCurrentChat(); })(); 'ok'`);
    await P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(JSON.stringify(PRESET))}], '${NAME}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok')?.click(); 'ok'`); await sleep(1200);
    check('(the test preset is in use)', await until(`${S}.preset_settings_openai === '${NAME}'`), await P.ev(`${S}.preset_settings_openai`));
    const bar = await a.page('stbar.html');
    await bar.ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(500);
    const file0 = fs.readFileSync(FILE, 'utf8'), plain = await P.ev(`${last}.innerHTML`);

    // ---- It looks the regexes up, then proposes one ----
    const BOX = { op: 'add_preset_regex', name: NAME, title: 'Status: box', pattern: '/<status>([\\s\\S]*?)<\\/status>/g', replacement: '\n\n<div class="rc-box" style="border:1px solid currentColor;padding:8px">$1</div>\n\n', where: 'screen', identifier: 'rc-status', why: 'The status stands apart from the story.' };
    fake.reply(J('Looking.', { lookups: [{ tool: 'read_preset', args: { name: NAME, regexes: 'status' } }] }));
    fake.reply(J('I suggest a box around the status.', { proposals: [BOX] }));
    await send('Put the status block in a box.');
    const read = JSON.stringify(fake.requests.at(-1).body.messages);
    check('it reads the regexes of the preset, only those with the word', /Status: tidy/.test(read) && /<preset_regex>/.test(read) && !/Aside\\*" on/.test(read) && /<playbook name=\\*"make-regex/.test(read), read.slice(-300));
    let c = await card();
    check('the card: for which prompt, what it changes, a bit of a reply before and after, no code in sight', c.title === `Preset ${NAME}: new regex "Status: box" for the prompt "Status"` && c.del === '<status>calm</status>' && c.add === 'calm' && c.box === 'div box' && /only what you see/.test(c.lines[0]) && /Found in 1 of the last/.test(c.lines[1]) && !c.out.length && !await Q.ev(`!!document.querySelector('#log .proposal details[open]')`), JSON.stringify(c));
    check('nothing is changed before the click', fs.readFileSync(FILE, 'utf8') === file0);
    await shot('cp1-card');
    await press('Apply'); await waitFor(async () => /Applied|Not applied/.test((await card()).state || ''));
    const live = await P.ev(`JSON.parse(JSON.stringify(${S}.extensions))`), disk = onDisk().extensions;
    check('applied: behind the one of the same prompt, attached to it, in the file and in SillyTavern', (await card()).state === 'Applied.' && names(disk.regex_scripts) === 'Status: tidy|Status: box|Aside' && names(live.regex_scripts) === names(disk.regex_scripts) && Object.values(live.st_desktop_regex.links).join() === 'rc-status', JSON.stringify([await card(), names(disk.regex_scripts), names(live.regex_scripts), live.st_desktop_regex]));
    check('the chat shows it at once, the message itself is as it was', await until(`!!${last}.querySelector('div[style*="border"]') && SillyTavern.getContext().chat.at(-1).mes.includes('<status>calm</status>')`, 4000), await P.ev(`${last}.innerHTML`));
    check('SillyTavern+ says the preset has nothing unsaved', await P.ev(`!/Not saved/.test(document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot.textContent || '')`));

    // ---- A change to it ----
    const id = disk.regex_scripts[1].id;
    fake.reply(J('Folded instead.', { proposals: [{ op: 'edit_preset_regex', name: NAME, regex: id, replacement: '\n\n<details><summary>Mood</summary>\n\n$1\n\n</details>\n\n', title: 'Status: folded', why: 'So it takes less room.' }] }));
    await send('Make that regex fold the status instead.');
    c = await card();
    check('an edit says the new name and what it was until now', c.title === `Preset ${NAME}, regex "Status: box"` && c.lines[0] === 'New name: Status: folded' && c.lines.some(l => l === 'Until now it became: calm') && /^Mood\s+calm$/.test(c.add) && c.box === 'details,summary', JSON.stringify(c));
    await shot('cp2-edit');
    await press('Apply'); await waitFor(async () => /Applied|Not applied/.test((await card()).state || ''));
    check('applied: folded in the chat', names(onDisk().extensions.regex_scripts) === 'Status: tidy|Status: folded|Aside' && await until(`!!${last}.querySelector('details')`, 4000), JSON.stringify(await card()));
    await press('Undo'); await waitFor(async () => (await card()).state === 'Undone.');
    check('Undo: the box is back', names(onDisk().extensions.regex_scripts) === 'Status: tidy|Status: box|Aside' && await until(`!${last}.querySelector('details') && !!${last}.querySelector('div[style*="border"]')`, 4000), await P.ev(`${last}.innerHTML`));

    // ---- Never on a card ----
    const n = (await card()).n;
    for (const [what, bad, says] of [['finds nothing', { pattern: '/<mood>([\\s\\S]*?)<\\/mood>/g' }, /finds nothing/], ['hangs', { pattern: '/((?:[\\s\\S]+)+)<\\/status>!/g', replacement: '' }, /too long/], ['loads from outside', { replacement: '<img src="https://example.invalid/$1">' }, /internet/]]) {
        fake.reply(J('Here.', { proposals: [{ ...BOX, ...bad }] })); fake.reply(J('Then not.'));
        const t = Date.now(); await send('Make another regex for the status block.');
        check(`one that ${what}: the model hears why, the user sees no card`, (await card()).n === n && says.test(JSON.stringify(fake.requests.at(-1).body.messages.slice(-2))) && Date.now() - t < 8000, `${(await card()).n} ${Date.now() - t} ms ${JSON.stringify(fake.requests.at(-1).body.messages.at(-1)).slice(-400)}`);
    }

    // ---- Undo of the first one: the file byte for byte ----
    await Q.ev(`(() => { [...document.querySelectorAll('#log .proposal')][0].querySelectorAll('button').forEach(b => b.textContent === 'Undo' && b.click()); return 'ok'; })()`);
    check('Undo: the preset is as it came, and so is the chat', await waitFor(async () => fs.readFileSync(FILE, 'utf8') === file0) && await until(`${last}.innerHTML === ${JSON.stringify(plain)}`, 4000) && await P.ev(`names => (${S}.extensions.regex_scripts || []).length === 2 && !${S}.extensions.st_desktop_regex`.replace('names => ', '')), JSON.stringify([names(onDisk().extensions.regex_scripts), await P.ev(`${last}.innerHTML`)]));
    check('test ran to the end', true);
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
