// Co-pilot (Batch 82): a connection of its own. Made in the panel with a pasted key, models picked and switched, its numbers, what is
// really sent (and what of the chat's settings is not), and that the chat, its key and the profiles stay as they were.
// A fake model answers: nothing reaches a real provider.
//   node tests/app/own82.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'own82'), USER = path.join(CLONE, 'data', 'default-user'), keep = ['settings.json', 'secrets.json'].map(f => path.join(USER, f)).map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));
fs.writeFileSync(path.join(USER, 'secrets.json'), JSON.stringify({ _migrated: [] })); // (only this test's keys)
const KEY = 'made-up-copilot-key-7Qz', CHAT = 'made-up-chat-key-4Kd', NANO = 'made-up-nano-key-9Wb';

let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = say => ({ text: JSON.stringify({ say }) });
const set = (sel, v, ev = 'change') => Q.ev(`(() => { const e = document.querySelector('${sel}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('${ev}', { bubbles: true })); return 'ok'; })()`);
const click = sel => Q.ev(`document.querySelector('${sel}').click(); 'ok'`);
const text = sel => Q.ev(`document.querySelector('${sel}')?.textContent || ''`);
const seen = sel => Q.ev(`!!document.querySelector('${sel}')?.checkVisibility()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending:not(.proposal)')`), 40000);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1)?.innerText || ''`);
const say = async t => { await set('#input', t, 'input'); await click('#btnSend'); await sleep(500); await idle(); await sleep(200); };
const secrets = () => JSON.parse(fs.readFileSync(path.join(USER, 'secrets.json'), 'utf8'));
const chatSide = () => P.ev(`await (async () => { const s = (await import('/scripts/openai.js')).oai_settings, c = SillyTavern.getContext(); return JSON.stringify([c.mainApi, s.chat_completion_source, s.custom_url, s.custom_model, s.nanogpt_model, s.openai_max_context, s.openai_max_tokens, s.temp_openai, s.top_p_openai, s.reasoning_effort, c.extensionSettings.connectionManager.profiles.length, c.extensionSettings.connectionManager.selectedProfile || null]); })()`);
const holds = (dir, what) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name)).filter(f => { try { return fs.readFileSync(f).includes(what); } catch { return false; } });
const names = () => Q.ev(`[...document.querySelectorAll('#ownList .model .id')].map(x => x.textContent)`);

try {
    fake = await fakeModel({ port: 20130 });
    fake.models.list = [{ id: 'small-one', context_length: 16000 }, { id: 'large-one', context_length: 1048576, max_output_tokens: 8000 }, { id: 'text-embedding-9' }, ...Array.from({ length: 150 }, (_, i) => ({ id: `maker/model-${i}`, context_length: 64000 }))];
    a = await launch({ name: 'own82', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000);
    await addProfile(P, fake.url);
    // The chat's own side: a key for another address, samplers, extra fields, pay-as-you-go. None of it may go along.
    await P.ev(`(async () => { const s = (await import('/scripts/openai.js')).oai_settings, S = await import('/scripts/secrets.js'); await S.writeSecret('api_key_custom', '${CHAT}', 'Chat'); await S.writeSecret('api_key_nanogpt', '${NANO}', 'Nano');
        Object.assign(s, { top_p_openai: 0.31, freq_pen_openai: 0.77, seed: 4711, custom_include_body: 'from_the_chat: 1', nanogpt_payg_override: true, nanogpt_provider: 'somebody', reasoning_effort: 'high', additional_parameters: { nanogpt: { include_body: 'from_the_chat: 1' } } });
        window.__sent = []; const own = window.fetch; window.fetch = async function (u, i) { if (/chat-completions\\/(status|generate)/.test(String(u)) && JSON.parse(i.body).chat_completion_source !== 'custom') { const b = JSON.parse(i.body); window.__sent.push({ u: String(u), b });
            if (/status/.test(u)) return new Response(JSON.stringify(window.__nano || { data: [{ id: 'lab/free', name: 'Free One', context_length: 262144, max_output_tokens: 65536, subscription: { included: true } }, { id: 'lab/paid', context_length: 128000, subscription: { included: false } }, { id: 'lab/painter', architecture: { output_modalities: ['image'] } }] }), { headers: { 'content-type': 'application/json' } });
            return new Response('data: ' + JSON.stringify({ ...(window.__by && b.chat_completion_source === 'openrouter' ? { provider: window.__by } : {}), choices: [{ index: 0, delta: { content: '{"say": "From Nano."}' } }] }) + '\\n\\ndata: [DONE]\\n\\n', { headers: { 'content-type': 'text/event-stream' } }); } return own.apply(this, arguments); }; return 'ok'; })()`);
    await openTestChat(P, 4, { greeting: true }); await sleep(500);
    const chatWas = await chatSide(), activeWas = JSON.stringify(Object.fromEntries(Object.entries(secrets()).map(([k, l]) => [k, l.filter?.(x => x.active).map(x => x.id)])));
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await click('#btnSees');
    check('the picker has both kinds', await Q.ev(`[...document.querySelectorAll('#profileSel optgroup')].map(g => g.label).join('|')`) === "Co-pilot's own|Connection Profiles" && !await seen('#ownRow'));

    // ---- one made with a pasted key ----
    await set('#profileSel', '+'); await waitFor(() => seen('#ownForm'));
    check('New connection… opens the form and picks nothing yet', await Q.ev(`document.querySelector('#profileSel').value`) === '' && await Q.ev(`document.querySelector('#ownSource').value`) === 'nanogpt', await Q.ev(`document.querySelector('#ownSource').value`));
    await set('#ownSource', 'custom'); check('another address: no key is picked by itself', await Q.ev(`document.querySelector('#ownKey').value`) === '' && await seen('#ownUrlRow') && !await seen('#ownKeyRow'));
    await set('#ownKey', '+'); await set('#ownKeyNew', KEY); await set('#ownUrl', 'not an address'); await click('#btnOwnSave'); await waitFor(async () => /address/.test(await text('#ownErr')));
    check('a wrong address says so, and no key was saved for it', /must look like/.test(await text('#ownErr')) && !JSON.stringify(secrets()).includes(KEY));
    await set('#ownUrl', `${fake.url}/chat/completions`); await set('#ownName', 'My tests'); await shot('1-form'); await click('#btnOwnSave');
    await waitFor(async () => (await names()).length > 1); const first = await names();
    check('saved: its models are listed, without those that write no text', first.includes('small-one') && first.includes('large-one') && !first.includes('text-embedding-9') && first.length === 80 && /72 more/.test(await text('#ownList')), `${first.length} ${(await text('#ownList')).slice(-60)}`);
    check('asked with the pasted key', fake.models.asked.at(-1).authorization === `Bearer ${KEY}`, fake.models.asked.at(-1)?.authorization ? 'another key' : 'none');
    await say('Hello before a model'); check('no model yet: nothing is sent', fake.requests.length === 0 && /no model yet/.test(await last()), await last()); await Q.ev(`document.querySelector('#input').value = ''; 'ok'`);
    await click('#btnSees'); if (!await seen('#ownModels')) await click('#btnOwnModel');
    await set('#ownSearch', 'large', 'input'); await shot('2-models'); await Q.ev(`document.querySelector('#ownSearch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); 'ok'`); await waitFor(async () => await text('#btnOwnModel') === 'large-one');
    fake.reply(J('Here I am.')); await say('Hello'); let r = fake.requests.at(-1);
    check('a message goes there, with its key and model', /Here I am\./.test(await last()) && r?.headers.authorization === `Bearer ${KEY}` && r.body.model === 'large-one', await last());
    check('nothing of the chat\'s settings goes along', r && !['top_p', 'frequency_penalty', 'presence_penalty', 'seed', 'from_the_chat', 'stop', 'logit_bias'].some(k => k in r.body) && r.body.reasoning_effort !== 'high', r && Object.keys(r.body).join(' '));
    check('steady answers and the model\'s reply limit count', r?.body.temperature === 0.6 && r.body.max_tokens <= 8000, `${r?.body.temperature} ${r?.body.max_tokens}`);
    check('the line below names the model and its context', /large-one/.test(await text('#btnWhere')) && /200k/.test(await text('#btnWhere')), await text('#btnWhere'));

    // ---- switching ----
    await click('#btnSees'); await click('#btnOwnModel'); await waitFor(async () => (await names()).length > 1);
    await Q.ev(`[...document.querySelectorAll('#ownList .model')].find(x => x.querySelector('.id').textContent === 'maker/model-7').querySelector('.star').click(); 'ok'`); await waitFor(async () => (await names())[0] === 'maker/model-7');
    check('a star puts one at the top, then the last used', (await names()).slice(0, 2).join() === 'maker/model-7,large-one', (await names()).slice(0, 3).join());
    await Q.ev(`document.querySelector('#ownList .pick').click(); 'ok'`); await waitFor(async () => await text('#btnOwnModel') === 'maker/model-7');
    await Q.ev(`document.querySelector('#ownTune').open = true; 'ok'`); check('automatic says what it is', await Q.ev(`document.querySelector('#tuneContext').placeholder`) === 'Automatic (64,000)', await Q.ev(`document.querySelector('#tuneContext').placeholder`));
    await set('#tuneContext', '90000'); await sleep(400); check('more than the model takes: said', /takes 64,000/.test(await text('#tuneSays')), await text('#tuneSays'));
    await set('#tuneContext', '40000'); await sleep(300); await set('#tuneTemp', '0.15'); await sleep(300); await set('#tuneEffort', 'low'); await sleep(400); await shot('3-settings');
    fake.reply(J('Second.')); await say('And now?'); r = fake.requests.at(-1); check('the numbers of this model are sent', r.body.model === 'maker/model-7' && r.body.temperature === 0.15 && r.body.reasoning_effort === 'low' && /40k/.test(await text('#btnWhere')), JSON.stringify([r.body.model, r.body.temperature, r.body.reasoning_effort, await text('#btnWhere')]));
    await click('#btnSees'); await click('#btnOwnModel'); await set('#ownSearch', 'typed-by-hand', 'input'); await click('#ownList .typed'); await waitFor(async () => await text('#btnOwnModel') === 'typed-by-hand');
    check('a name that isn\'t in the list, and its numbers are its own', await Q.ev(`document.querySelector('#tuneTemp').value`) === '' && /isn't known/.test(await text('#tuneSays')));

    // ---- where the key is ----
    const mine = secrets().api_key_custom.find(x => x.value === KEY);
    check('the key is in SillyTavern\'s key store, not active, and nowhere in the app\'s data', mine && !mine.active && !holds(DATA, KEY).length, holds(DATA, KEY).map(f => path.relative(DATA, f)).join(', '));
    check('the chat, its keys and the profiles are as before', await chatSide() === chatWas && activeWas === JSON.stringify(Object.fromEntries(Object.entries(secrets()).map(([k, l]) => [k, l.filter?.(x => x.active).map(x => x.id)]))), await chatSide());
    check('the panel never gets a key back', !(await Q.ev(`JSON.stringify(await desktopPanel.invoke('ownForm')) + JSON.stringify(await desktopPanel.invoke('profiles'))`)).includes(KEY.slice(0, 12)));

    // ---- without a key: the chat's key for another address doesn't go there ----
    await set('#profileSel', '+'); await waitFor(() => seen('#ownForm')); await set('#ownSource', 'custom'); await set('#ownUrl', fake.url); await click('#btnOwnSave'); await waitFor(async () => (await names()).length > 1);
    await set('#ownSearch', 'small', 'input'); await Q.ev(`document.querySelector('#ownList .pick').click(); 'ok'`); await waitFor(async () => await text('#btnOwnModel') === 'small-one');
    fake.reply(J('No key needed.')); await say('Hello'); r = fake.requests.at(-1); const sentKey = [fake.models.asked.at(-1), r.headers].map(h => String(h.authorization || ''));
    check('no key picked: none of SillyTavern\'s goes there', /No key needed/.test(await last()) && !sentKey.some(x => x.includes(CHAT) || x.includes(KEY)), sentKey.map(x => x.replace(/made-up.*/, '(a key)')).join('|'));
    fake.reply({ status: 401, error: 'bad key' }); await say('Hello'); check('a refused key says so, and where to change it', /didn't accept the key/.test(await last()) && /What it sees/.test(await last()), await last());
    fake.reply({ status: 400, error: 'This model takes no pictures of cats.' }); await say('Hello'); check('what the provider says is shown', /no pictures of cats/.test(await last()), await last());

    // ---- a service with a key SillyTavern has ----
    await click('#btnSees'); await set('#profileSel', '+'); await waitFor(() => seen('#ownForm')); await click('#btnOwnSave'); await waitFor(async () => (await names()).length === 2);
    check('a saved key: two clicks to its models, paid ones are marked', (await names()).join() === 'lab/free,lab/paid' && /paid/.test(await text('#ownList .model:last-child .facts')) && await seen('#ownSubRow'), await text('#ownList')); await shot('4-nanogpt');
    await click('#ownSub'); await sleep(200); check('only the subscription\'s', (await names()).join() === 'lab/free'); await click('#ownSub');
    await Q.ev(`document.querySelector('#ownList .pick').click(); 'ok'`); await waitFor(async () => await text('#btnOwnModel') === 'lab/free'); await say('Hello Nano');
    const g = (await P.ev(`window.__sent.filter(x => /generate/.test(x.u))`)).at(-1)?.b, nano = secrets().api_key_nanogpt[0].id;
    check('its request: this key by its id, no pay-as-you-go, no provider, no extras of the chat', /From Nano/.test(await last()) && g?.secret_id === nano && g.model === 'lab/free' && !g.nanogpt_payg_override && !g.nanogpt_provider && !g.additional_parameters && g.top_p === undefined && g.seed === undefined, JSON.stringify({ ...g, messages: undefined }));

    // ---- it needs neither Chat Completion nor the Connection Manager ----
    await P.ev(`(async () => { const c = SillyTavern.getContext(); c.extensionSettings.disabledExtensions.push('connection-manager'); return 'ok'; })()`); await say('Still there?'); check('Connection Manager off: it still answers', /From Nano/.test(await last()), await last());
    await P.ev(`SillyTavern.getContext().extensionSettings.disabledExtensions.pop(); 'ok'`);

    // ---- it knows both AIs, its own and the chat's, and the provider behind a router when it is named ----
    const router = (by, say) => P.ev(`(async () => { const s = (await import('/scripts/openai.js')).oai_settings; Object.assign(s, { chat_completion_source: 'openrouter', openrouter_model: 'lab/free', openrouter_providers: ${JSON.stringify(by ? [] : ['Alpha'])}, openrouter_allow_fallbacks: false });
        const before = window.fetch; const r = await fetch('/api/backends/chat-completions/generate', { method: 'POST', body: JSON.stringify({ chat_completion_source: 'openrouter', model: 'lab/free', stream: true }) }); window.__chatGot = await r.text(); return 'ok'; })()`);
    const was = await P.ev(`await (async () => { const s = (await import('/scripts/openai.js')).oai_settings; return JSON.stringify(Object.fromEntries(['chat_completion_source', 'openrouter_model', 'openrouter_providers', 'openrouter_allow_fallbacks'].map(k => [k, s[k]]))); })()`);
    const told = async () => JSON.stringify((await P.ev(`window.__sent.filter(x => /generate/.test(x.u) && x.b.messages)`)).at(-1).b.messages).match(/<now>.*?<\/now>/s)?.[0] || '';
    await router(false); await say('Which AI are you?'); let now = await told();
    check('told: its own model and the chat\'s, that they are the same, and the provider that is asked for', /you yourself run on: model lab\/free at nanogpt, through a connection only you use, NanoGPT picks the provider/.test(now) && /openrouter, model lab\/free, OpenRouter is asked for the provider Alpha/.test(now) && /the same model as the chat's AI, but at another service/.test(now), now);
    await P.ev(`window.__by = 'Beta Cloud'; 'ok'`); await router(true); await sleep(300); await say('And now?'); now = await told();
    check('the provider a router named for the chat is known, and the chat got its whole answer', /the provider behind it was Beta Cloud for the last answer/.test(now) && /\[DONE\]/.test(await P.ev('window.__chatGot')), now);
    await P.ev(`(async () => { Object.assign((await import('/scripts/openai.js')).oai_settings, JSON.parse(${JSON.stringify(was)})); return 'ok'; })()`);

    // ---- a key that is gone, and taking one away ----
    await click('#btnSees'); await Q.ev(`(async () => { const s = document.querySelector('#profileSel'); s.value = [...s.options].find(o => o.textContent === 'My tests').value; s.dispatchEvent(new Event('change')); return 'ok'; })()`); await sleep(600);
    await click('#btnOwnEdit'); await waitFor(() => seen('#ownForm')); check('Edit shows what it has, the key only by its end', /…7Qz/.test(await Q.ev(`document.querySelector('#ownKey').selectedOptions[0].textContent`)) && await Q.ev(`document.querySelector('#ownKeyNew').value`) === '', await Q.ev(`document.querySelector('#ownKey').selectedOptions[0].textContent`)); await shot('5-edit');
    await click('#btnOwnRemove'); await sleep(200); check('Remove asks first', /sure/.test(await text('#btnOwnRemove'))); await click('#btnOwnRemove'); await waitFor(async () => !await seen('#ownForm')); await sleep(300);
    check('removed: with the key pasted for it, and only that one', !JSON.stringify(secrets()).includes(KEY) && JSON.stringify(secrets()).includes(CHAT) && JSON.stringify(secrets()).includes(NANO) && await Q.ev(`document.querySelector('#profileSel').value`) === '' && !await Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.textContent === 'My tests')`));
    await P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = 64000; return 'ok'; })()`); await set('#profileSel', 'desktop-test'); await sleep(600); fake.reply(J('By profile.')); await say('Hello'); check('a Connection Profile works as before', /By profile/.test(await last()) && fake.requests.at(-1).body.model === 'fake-model', await last());
    check('and the chat is still as it was', await chatSide() === chatWas);
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    for (const [f, b] of keep) if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true });
}
finish();
