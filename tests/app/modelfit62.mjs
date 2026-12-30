// Batches 62 to 64: Default for each slider, settings that fit the model, its own levels for Reasoning Effort.
//   node tests/app/modelfit62.mjs [--shots <folder>] [--dump <file>]   (--dump: the requests, for a look at what SillyTavern's server makes of them)
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. All services are made up in the page: requests are caught there, nothing goes out.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; }, SHOTS = arg('--shots'), DUMP = arg('--dump');
const SET = path.join(CLONE, 'data', 'default-user', 'settings.json'), saved = fs.readFileSync(SET), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), PRE = path.join(DIR, 'Fit test.json');
{ const s = JSON.parse(saved), e = s.extension_settings; e.disabledExtensions = [...new Set([...(e.disabledExtensions || []), 'third-party/NemoPresetExt', 'third-party/preset-cards'])]; delete e.st_desktop_params; delete e.st_desktop_modelfit; delete s.oai_settings?.additional_parameters; fs.writeFileSync(SET, JSON.stringify(s, null, 4)); }

let a, P;
const K = 'window.__stDesktopPageKit.parts', C = 'SillyTavern.getContext()', J = JSON.stringify, IDS = ['temperature', 'frequency_penalty', 'presence_penalty', 'top_k', 'top_p', 'repetition_penalty', 'min_p', 'top_a'];
const IN = { temperature: 'temp_openai', frequency_penalty: 'freq_pen_openai', presence_penalty: 'pres_pen_openai', top_k: 'top_k_openai', top_p: 'top_p_openai', repetition_penalty: 'repetition_penalty_openai', min_p: 'min_p_openai', top_a: 'top_a_openai' };
const decl = (provider, supported_parameters, maximum = 2) => ({ provider, status: 'declared', supported_parameters, constraints: { temperature: { minimum: 0, maximum } } });
// As the services list them on 2026-12-30, shortened
const LISTS = {
    openrouter: [
        { id: 'z-ai/glm-5.3', name: 'GLM 5.3', supported_parameters: ['temperature', 'top_p', 'top_k', 'min_p', 'frequency_penalty', 'presence_penalty', 'repetition_penalty', 'reasoning', 'include_reasoning'], default_parameters: { temperature: 1, top_p: 0.95 }, reasoning: { supported_efforts: ['max', 'high', 'low'] } },
        { id: 'anthropic/claude-opus-5.6', name: 'Claude Opus 5.6', supported_parameters: ['reasoning', 'include_reasoning', 'verbosity', 'max_tokens'], default_parameters: {}, reasoning: { mandatory: true, supported_efforts: ['max', 'xhigh', 'high', 'medium', 'low'] } },
        { id: 'moonshotai/kimi-k3.2-flash', name: 'Kimi K3.2 Flash', supported_parameters: ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'reasoning'], default_parameters: { top_p: 0.95 }, reasoning: { supported_efforts: ['max', 'xhigh', 'high', 'medium', 'low'] } },
        { id: 'meta/llama-plain', name: 'Llama', supported_parameters: IDS, default_parameters: {} }, { id: 'new/unknown-1', name: 'Unknown' },
    ],
    nanogpt: [
        { id: 'z-ai/glm-5.3', name: 'GLM 5.3', reasoning: { supported_efforts: ['low', 'high', 'max'] }, sampling_parameters: { status: 'partial', providers: [decl('zai', ['temperature', 'top_p', 'top_k'], 1), decl('relace', ['temperature', 'top_p', 'top_k', 'frequency_penalty', 'presence_penalty', 'repetition_penalty'])] } },
        { id: 'plain/unknown', name: 'Unknown', sampling_parameters: { status: 'unknown' } },
    ],
    chutes: [{ id: 'zai-org/GLM-5.3', supported_features: ['reasoning'], supported_sampling_parameters: ['temperature', 'top_p', 'top_k', 'repetition_penalty', 'frequency_penalty', 'presence_penalty'] }],
    pollinations: [{ id: 'openai', name: 'openai', supported_parameters: ['temperature', 'top_p', 'reasoning_effort'] }],
    ...Object.fromEntries(Object.entries({ mistralai: ['mistral-large-2512', 'mistral-large-4'], groq: ['llama-3.3-70b'], moonshot: ['moonshot-v1-8k', 'kimi-k3'], fireworks: ['plain/model', 'accounts/fireworks/models/glm-5p4'], aimlapi: ['plain/model'], minimax: ['MiniMax-M2.5', 'MiniMax-M4'] }).map(([k, l]) => [k, l.map(id => ({ id, name: id, type: 'chat-completion', capabilities: { completion_chat: true } }))])),
    electronhub: [{ id: 'gpt-5.4-mini', name: 'GPT', endpoints: ['/v1/chat/completions'], metadata: { reasoning: true, supported_reasoning_efforts: ['low', 'medium', 'high'] } }],
};
const STUB = `(() => { if (window.__caught) return; const f = window.fetch, L = ${J(LISTS)}; window.__caught = []; window.__asked = []; window.__fail = '';
    const say = (o, status = 200) => Promise.resolve(new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } }));
    window.fetch = function (u, o) { const s = String(u?.url || u);
        if (s.startsWith('https://')) { window.__asked.push([s, o?.credentials]); return /glm-5.3\\/endpoints/.test(s) ? say({ data: { endpoints: [{ provider_name: 'Z.AI', supported_parameters: ['temperature', 'top_p', 'reasoning'] }, { provider_name: 'Wafer', supported_parameters: ['temperature', 'min_p', 'reasoning'] }] } }) : say({}, 404); }
        if (/chat-completions\\/status/.test(s)) return say({ data: L[JSON.parse(o.body).chat_completion_source] || [] });
        if (/chat-completions\\/generate/.test(s)) { const b = JSON.parse(o.body); window.__caught.push(b); if (window.__fail) { const m = window.__fail; window.__fail = ''; return say({ error: { message: m } }, 400); } return say({ choices: [{ message: { content: 'Caught.' } }] }); }
        return f.apply(this, arguments); }; })()`;
const until = async (e, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async (n, what = `document.querySelector('#left-nav-panel')`) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); const r = await P.ev(`(r => ({ x: r.x, y: r.y, width: r.width, height: r.height }))(${what}.getBoundingClientRect())`); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 } })).result.data, 'base64')); } };
const top = id => P.ev(`document.getElementById(${J(id)}).closest('.range-block, [data-source]').scrollIntoView({ block: 'start' }); 'ok'`);
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && ${C}.characters.length > 0`, 90000);
// The service and its model, as SillyTavern takes them. A model no list has is put in.
const to = async (source, model) => {
    const had = await P.ev(`${C}.chatCompletionSettings.chat_completion_source`);
    if (had !== source) { await P.ev(`(async () => { await ${C}.executeSlashCommandsWithOptions('/api ${source}'); })(); 'ok'`); await until(`${C}.chatCompletionSettings.chat_completion_source === ${J(source)}`); if (LISTS[source]) await until(`(await import('/scripts/openai.js')).model_list.some(m => m.id === ${J(LISTS[source][0].id)})`, 9000); await sleep(300); }
    // (its list can come a moment later and choose another one)
    for (let i = 0; i < 5 && (!i || await P.ev(`${C}.getChatCompletionModel()`) !== model); i++) { if (i) await sleep(300); await P.ev(`(async () => { const s = $(document.querySelector('#model_' + ({ makersuite: 'google' }[${J(source)}] || ${J(source)}) + '_select')); if (s.is('select') && !s.find('option').filter((i, o) => o.value === ${J(model)}).length) s.append(new Option(${J(model)}, ${J(model)})); s.val(${J(model)}).trigger('change'); })(); 'ok'`); await sleep(260); }
    const now = await P.ev(`[${C}.chatCompletionSettings.chat_completion_source, ${C}.getChatCompletionModel()].join()`); if (now !== `${source},${model}`) check(`SillyTavern took ${source} ${model}`, false, now);
};
const send = async () => { await P.ev(`window.__caught.length = 0; 'ok'`); await P.ev(`${C}.generateRaw({ prompt: 'Hi' }).catch(() => {}); 'ok'`); await until(`window.__caught.length > 0`); return P.ev(`window.__caught[0] || {}`); };
const plain = async () => P.ev(`(d => Object.fromEntries(Object.entries(d).filter(([k]) => ${J(IDS)}.includes(k) || ['reasoning_effort', 'additional_parameters'].includes(k))))((await (await import('/scripts/openai.js')).createGenerationParameters(${C}.chatCompletionSettings, ${C}.getChatCompletionModel(), 'quiet', [])).generate_data)`);
const has = d => IDS.filter(i => i in d), added = d => JSON.parse(d.additional_parameters?.include_body || 'null');
const block = id => `document.getElementById(${J(IN[id] || id)}).closest('.range-block, [data-source]')`, part = (id, n) => `${block(id)}.querySelector(':scope > [data-stdesk-part="${n}"]')?.shadowRoot`;
const press = async id => { await P.ev(`${part(id, 'fit-default')}.querySelector('button').click(); 'ok'`); await sleep(220); };
const note = id => P.ev(`${part(id, 'fit-note')}?.querySelector('.note:not([hidden]) span')?.textContent || ''`), seen = id => P.ev(`(b => !!b && b.getClientRects().length > 0)(${block(id)})`);
const fold = () => P.ev(`document.querySelector('[data-stdesk-part="fit-fold"]')?.shadowRoot.querySelector('.fold').textContent || ''`), unfold = async () => { await P.ev(`document.querySelector('[data-stdesk-part="fit-fold"]').shadowRoot.querySelector('button').click(); 'ok'`); await sleep(250); };
const allTo = async () => { await P.ev(`document.querySelector('[data-stdesk-part="fit-all"]').shadowRoot.querySelector('button').click(); 'ok'`); await sleep(250); };
const slide = async (id, v) => { await P.ev(`(i => { i.value = ${v}; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })(document.getElementById(${J(IN[id])}))`); await sleep(220); };
const levels = () => P.ev(`(s => s.getClientRects().length ? [...s.options].filter(o => !o.hidden).map(o => o.value) : null)(document.querySelector('#openai_reasoning_effort'))`), level = () => P.ev(`document.querySelector('#openai_reasoning_effort').value`);
const pick = async v => { await P.ev(`(s => { s.value = ${J(v)}; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true })); return 'ok'; })(document.querySelector('#openai_reasoning_effort'))`); await sleep(260); };
const ext = () => P.ev(`JSON.parse(JSON.stringify(${C}.chatCompletionSettings.extensions || {}))`), wish = () => P.ev(`${C}.chatCompletionSettings.reasoning_effort`);

try {
    a = await launch({ name: 'modelfit62', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready(); await P.send('Page.enable'); await P.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB }); await P.ev(`${STUB}; 'ok'`);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 2, mobile: false }); await openTestChat(P, 4);
    await P.ev(`(async () => { const s = await import('/scripts/secrets.js'); for (const k of ['openrouter', 'nanogpt', 'zai', 'claude', 'makersuite', 'moonshot', 'openai', 'chutes', 'electronhub', 'pollinations', 'minimax', 'deepseek', 'mistralai', 'cohere', 'perplexity', 'groq', 'xai', 'ai21', 'aimlapi', 'fireworks', 'siliconflow']) await s.writeSecret('api_key_' + k, 'not-a-key', 'test'); })(); 'ok'`); await sleep(900);
    let d, r; const dumped = [];
    await to('openrouter', 'meta/llama-plain'); await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); await until(`!!document.querySelector('#temp_openai').offsetParent`); await sleep(500);
    await P.ev(`(async () => { for (const [k, v] of Object.entries({ temp_openai: 0.9, top_p_openai: 0.97, top_k_openai: 40, min_p_openai: 0.05, top_a_openai: 0.1, freq_pen_openai: 0.2, pres_pen_openai: 0.3, repetition_penalty_openai: 1.1 })) $('#' + k).val(v).trigger('input'); })(); 'ok'`); await sleep(300);

    // ---- 62: Default ----
    check('usual settings: only what stands there anyway', await seen('temperature') && !await seen('top_a')); await top(IN.temperature); await shot('1-usual');
    await P.ev(`${K}.plus.panels(); document.querySelector('[data-stdesk-part="panel-more"]').shadowRoot.querySelector('button').click(); 'ok'`); await sleep(500);
    d = await send(); check('nothing switched: all eight go out', J(has(d)) === J(IDS) && d.top_k === 40 && !d.additional_parameters, J(d)); check('nothing is written for it', !('st_desktop_samplers' in await ext()) && !await P.ev(`'st_desktop_modelfit' in ${C}.extensionSettings`));
    await press('top_k'); d = await send(); check('Top K at Default: not in the request, the rest is', !('top_k' in d) && has(d).length === 7); check('its number stays in SillyTavern', await P.ev(`${C}.chatCompletionSettings.top_k_openai === 40 && document.querySelector('#top_k_openai').value === '40'`)); check('it is grey, its button lit', await P.ev(`${block('top_k')}.querySelector('.stdesk-fit-grey') !== null && ${part('top_k', 'fit-default')}.querySelector('button').getAttribute('aria-pressed') === 'true'`)); check('kept in the preset', J((await ext()).st_desktop_samplers) === '{"off":["top_k"]}');
    await slide('top_k', 25); d = await send(); check('moving the slider: sent again', d.top_k === 25 && !('st_desktop_samplers' in await ext()));
    await allTo(); d = await send(); check('All to Default: none goes out', !has(d).length, J(has(d))); await top(IN.temperature); await shot('2-all-default');
    await P.ev(`document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot.querySelector('.undo button').click(); 'ok'`); await sleep(300); check('Undo', has(await send()).length === 8); await allTo(); await allTo(); check('"Use my numbers"', has(await send()).length === 8);
    // The preset keeps it, an old one has none
    await press('temperature'); await P.ev(`(async () => { await ${C}.getPresetManager('openai').savePreset('Fit test', (await import('/scripts/openai.js')).getChatCompletionPreset()); })(); 'ok'`); await until(`(await fetch('/api/settings/get', { method: 'POST', headers: ${C}.getRequestHeaders(), body: '{}' }).then(r => r.json())).openai_setting_names.includes('Fit test')`);
    check('saved with the preset', fs.existsSync(PRE) && J(JSON.parse(fs.readFileSync(PRE)).extensions?.st_desktop_samplers) === '{"off":["temperature"]}' && JSON.parse(fs.readFileSync(PRE)).temperature === 0.9);
    const usePreset = async n => { await P.ev(`(async () => { const m = ${C}.getPresetManager('openai'); m.selectPreset(m.findPreset(${J(n)})); })(); 'ok'`); await sleep(900); };
    await usePreset('Default'); await to('openrouter', 'meta/llama-plain'); d = await send(); check('another preset: all of it goes out', has(d).length === 8, J(has(d))); await usePreset('Fit test'); await to('openrouter', 'meta/llama-plain'); d = await send(); check('back: left out again', !('temperature' in d) && has(d).length === 7);

    // ---- In the background ----
    const back = async (preset, more = {}) => { await P.ev(`window.__caught.length = 0; (async () => { const { ChatCompletionService: S } = await import('/scripts/custom-request.js'); await S.processRequest({ stream: false, messages: [{ role: 'user', content: 'x' }], max_tokens: 50, chat_completion_source: 'openrouter', model: 'meta/llama-plain', ...${J(more)} }, { presetName: ${J(preset)} }).catch(() => {}); })(); 'ok'`); await until(`window.__caught.length > 0`); return P.ev(`window.__caught[0] || {}`); };
    d = await back('Fit test'); check('a request in the background: its preset counts', !('temperature' in d) && 'top_p' in d); d = await back('Default'); check('another preset there', 'temperature' in d); d = await back('Fit test', { temperature: 0.4 }); check('given by hand stays', d.temperature === 0.4);
    d = await back('Default', { model: 'z-ai/glm-5.3', reasoning_effort: undefined }); check('and what its model takes', !('top_a' in d) && 'top_k' in d, J(has(d)));
    await press('temperature');

    // ---- Every service: Default leaves it out, else it is as SillyTavern makes it ----
    const EVERY = { openai: 'gpt-4o', claude: 'claude-sonnet-4-5', openrouter: 'meta/llama-plain', ai21: 'jamba-large', makersuite: 'gemini-3.1-pro-preview', mistralai: 'mistral-large-2512', cohere: 'command-r-plus-08-2024', perplexity: 'sonar-pro', groq: 'llama-3.3-70b', siliconflow: 'plain/model', minimax: 'MiniMax-M2.5', electronhub: 'gpt-5.4-mini', chutes: 'other/model', nanogpt: 'plain/unknown', deepseek: 'other-model', xai: 'grok-2', pollinations: 'other', moonshot: 'moonshot-v1-8k', fireworks: 'plain/model', zai: 'glm-4.7', aimlapi: 'plain/model' };
    for (const [source, model] of Object.entries(EVERY)) {
        await to(source, model); const was = await plain(); d = await send(); check(`${source}: as SillyTavern makes it`, J(has(d)) === J(has(was)) && has(d).every(i => d[i] === was[i]), J([has(d), has(was)])); dumped.push(d);
        const ids = has(was); await P.ev(`(async () => { const c = ${C}, s = c.chatCompletionSettings; s.extensions = { ...s.extensions, st_desktop_samplers: { off: ${J(IDS)} } }; })(); 'ok'`); d = await send(); check(`${source}: at Default none of ${ids.length} goes out`, ids.length > 0 && !has(d).length, J(has(d)));
        await P.ev(`delete ${C}.chatCompletionSettings.extensions.st_desktop_samplers; 'ok'`);
    }

    // ---- 63: what the model doesn't take ----
    await to('openrouter', 'anthropic/claude-opus-5.6'); await until(`!!document.querySelector('[data-stdesk-part="fit-fold"]')`); check('Claude: all eight are folded, one line stays', /^8 settings claude-opus-5\.6 doesn't use are hidden/.test(await fold()) && !await seen('temperature'), await fold()); d = await send(); check('none of them goes out', !has(d).length, J(has(d))); await top('stream_toggle'); await shot('3-claude');
    await unfold(); check('Show: they stand there, grey, without a button', await seen('top_k') && /doesn't use these 8/.test(await fold()) && await P.ev(`${part('top_k', 'fit-default')}.host.hidden && !!${block('top_k')}.querySelector('.stdesk-fit-grey')`), await fold()); await top(IN.temperature); await shot('4-claude-open');
    await to('openrouter', 'z-ai/glm-5.3'); check('GLM: only Top A is folded', /^glm-5\.3 doesn't use Top A/.test(await fold()) && await seen('temperature') && await seen('min_p'), await fold()); d = await send(); check('and not sent', J(has(d)) === J(IDS.filter(i => i !== 'top_a'))); await press('temperature'); check("the model's own value is said", /own value: 1$/.test(await note('temperature')), await note('temperature')); await press('temperature'); await top(IN.temperature); await shot('5-glm');
    await to('openrouter', 'moonshotai/kimi-k3.2-flash'); check('Kimi: four', /^4 settings/.test(await fold()), await fold()); await to('openrouter', 'new/unknown-1'); check('nobody knows this one: nothing is hidden', !await fold() && await seen('top_a') && has(await send()).length === 8);
    // Chosen providers
    await to('openrouter', 'z-ai/glm-5.3'); await P.ev(`(s => { for (const n of ['Z.AI', 'Wafer']) if (![...s[0].options].some(o => o.value === n)) s.append(new Option(n, n)); s.val(['Z.AI', 'Wafer']).trigger('change'); })($('#openrouter_providers_chat')); 'ok'`); await until(`window.__asked.length > 0`); await sleep(400);
    r = await P.ev(`window.__asked`); check('chosen providers: asked once, only the model is named', r.length === 1 && r[0][0] === 'https://openrouter.ai/api/v1/models/z-ai/glm-5.3/endpoints' && r[0][1] === 'omit', J(r)); check('what only one of them takes says so, what none takes is folded', /Only some providers/.test(await note('min_p')) && !await seen('top_k'), `${await note('min_p')} ${await fold()}`); await P.ev(`$('#openrouter_providers_chat').val([]).trigger('change'); 'ok'`); await sleep(400); check('no provider chosen: the list of the model', await seen('top_k'));
    // Limits
    await to('nanogpt', 'z-ai/glm-5.3'); await P.ev(`${C}.chatCompletionSettings.nanogpt_provider = 'zai'; 'ok'`); await slide('temperature', 1.2); for (let i = 0; i < 60 && !/takes at most 1\./.test(await note('temperature')); i++) await sleep(50); /* (drawn a moment later under load) */ check('one provider chosen: more than it takes', /takes at most 1\./.test(await note('temperature')) && /^5 settings/.test(await fold()), `${await note('temperature')} ${await fold()}`); await top(IN.temperature); await shot('6-limit'); await slide('temperature', 0.9); check('fine again', !await note('temperature')); await P.ev(`${C}.chatCompletionSettings.nanogpt_provider = ''; 'ok'`);
    await slide('temperature', 1.2); check('NanoGPT: a limit some have', /Some providers.*1\./.test(await note('temperature')) && /Only some/.test(await note('frequency_penalty')), await note('temperature')); await slide('temperature', 0.9);
    await to('moonshot', 'kimi-k3'); check('Kimi at Moonshot: fixed values are never sent', !has(await send()).length && /^4 settings/.test(await fold()), await fold()); await unfold(); check('its own value is said', /always uses 0\.95/.test(await note('top_p')), await note('top_p')); await unfold();

    // ---- 64: Reasoning Effort ----
    await to('openrouter', 'z-ai/glm-5.3'); await P.ev(`${block('openai_reasoning_effort')}.scrollIntoView({ block: 'center' }); 'ok'`); check('GLM: its three levels', J(await levels()) === J(['auto', 'low', 'high', 'max']), J(await levels())); check('Auto sends none', !('reasoning_effort' in await send())); await pick('max'); d = await send(); check('OpenRouter: max is max', d.reasoning_effort === 'max'); dumped.push(d); await shot('7-effort-glm');
    await to('openrouter', 'anthropic/claude-opus-5.6'); check('Claude: five', J(await levels()) === J(['auto', 'low', 'medium', 'high', 'xhigh', 'max']) && await level() === 'max', J(await levels())); await pick('xhigh'); d = await send(); check('Extra high', d.reasoning_effort === 'xhigh', d.reasoning_effort); dumped.push(d); check("SillyTavern's own setting keeps a word it knows", await wish() === 'high' && (await ext()).st_desktop_samplers.effort === 'xhigh'); await shot('8-effort-claude');
    await to('openrouter', 'z-ai/glm-5.3'); check('GLM has none: the next one up', await level() === 'max' && (await send()).reasoning_effort === 'max'); await to('openrouter', 'anthropic/claude-opus-5.6'); check('back on Claude: Extra high again', await level() === 'xhigh');
    await to('openrouter', 'meta/llama-plain'); check('no thinking: no list, nothing sent', await levels() === null && !('reasoning_effort' in await send()) && /Reasoning effort/.test(await fold()), await fold());
    await to('openrouter', 'new/unknown-1'); check("nobody knows it: SillyTavern's own list and value", J(await levels()) === J(['auto', 'min', 'low', 'medium', 'high', 'max']) && await level() === 'high' && (await send()).reasoning_effort === 'high'); await pick('max'); check('its own conversion', (await send()).reasoning_effort === 'high' && !('st_desktop_samplers' in await ext()));
    await to('nanogpt', 'z-ai/glm-5.3'); d = await send(); check('NanoGPT: max is max', J(added(d)) === '[{"reasoning":{"effort":"max"}}]', J(d.additional_parameters)); dumped.push(d); await pick('high'); d = await send(); check('NanoGPT: high is high', d.reasoning_effort === 'max' && !d.additional_parameters); dumped.push(d);
    await to('zai', 'glm-5.3'); check('Z.ai: the list is there too', J(await levels()) === J(['auto', 'low', 'high', 'max'])); await pick('max'); d = await send(); check('Z.ai: max is max', J(added(d)) === '[{"reasoning_effort":"max"}]' && !('reasoning_effort' in d), J(d.additional_parameters)); dumped.push(d); await to('zai', 'glm-4.7'); check('an older GLM: none', await levels() === null);
    await P.ev(`(async () => (await import('/scripts/openai.js')).setAdditionalParameters({ include_body: 'reasoning_effort: low\\ndo_sample: true' }))(); 'ok'`); await to('zai', 'glm-5.3'); d = await send(); check("the user's own extra parameters come after it", J(added(d)) === '[{"reasoning_effort":"max"},{"reasoning_effort":"low","do_sample":true}]', J(d.additional_parameters)); dumped.push(d); await P.ev(`(async () => (await import('/scripts/openai.js')).setAdditionalParameters({ include_body: '' }))(); 'ok'`);
    for (const [source, model, want, word] of [['claude', 'claude-opus-5-5', 'xhigh', 'high'], ['makersuite', 'gemini-4-neon', 'xhigh', 'high'], ['moonshot', 'kimi-k3', 'max'], ['minimax', 'MiniMax-M4', 'xhigh'], ['openai', 'gpt-5.4', 'none', 'none'], ['deepseek', 'deepseek-flash', 'low', 'low'], ['mistralai', 'mistral-large-4', 'medium'], ['xai', 'grok-4.7', 'xhigh'], ['chutes', 'zai-org/GLM-5.3', 'high', 'high'], ['fireworks', 'accounts/fireworks/models/glm-5p4', 'max', 'max']]) {
        await to(source, model); await pick(want); d = await send(); check(`${source} ${model}: ${want}`, (word ? d.reasoning_effort === word : !('reasoning_effort' in d)), J([d.reasoning_effort, d.additional_parameters?.include_body])); dumped.push({ ...d, __want: want });
    }

    // ---- The co-pilot, and Compare ----
    const { FUNCTIONS } = await import('../../stpage.js'), page = (n, x) => P.ev(`await (${FUNCTIONS[n]})(${J(x)})`), pressed = id => P.ev(`${part(id, 'fit-default')}.querySelector('button').getAttribute('aria-pressed')`);
    await usePreset('Fit test'); await to('openrouter', 'meta/llama-plain'); r = await page('presetState', { name: 'Fit test', keys: ['temperature'] }); check('the co-pilot reads what is on Default', J(r.samplers) === '{"off":["temperature"]}' && r.working.temperature === 0.9, J(r.samplers));
    const told = async (settings, fit) => { const next = { ...r.saved, ...settings, extensions: { ...r.saved.extensions } }; if (fit) next.extensions.st_desktop_samplers = fit; else delete next.extensions.st_desktop_samplers; const o = await page('presetPut', { name: 'Fit test', preset: next, working: { settings, samplers: ['temperature', 'top_k'] } }); await sleep(500); return o; };
    await told({ temperature: 0.6 }, null); d = await send(); check('it gives a number: sent, and the button shows it', d.temperature === 0.6 && await pressed('temperature') === 'false', J(d.temperature));
    await told({ temperature: 0.6 }, { off: ['temperature', 'top_k'] }); d = await send(); check('it switches two to Default', !('temperature' in d) && !('top_k' in d) && 'top_p' in d && await pressed('top_k') === 'true');
    await P.ev(`localStorage.setItem('stdesk-presets.details', '1'); document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-chip-preset"]').click(); 'ok'`);
    const SR = `document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot`; await until(`!!${SR}?.querySelector('[data-section="all"] .row[data-name="Fit test"]')`, 8000); await P.ev(`${SR}.querySelector('[data-section="all"] .row[data-name="Fit test"]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); 'ok'`); await sleep(500);
    r = await P.ev(`${SR}.querySelector('.overlay').textContent`); check('the details of a preset say it', /TemperatureDefault \(not sent\)/.test(r), r.slice(-300));
    await P.ev(`${SR}.querySelector('[data-guide="ui-preset-compare"]').click(); 'ok'`); await sleep(500); await P.ev(`(s => { s.value = 'Default'; s.dispatchEvent(new Event('change', { bubbles: true })); })(${SR}.querySelector('.cmp-select')); 'ok'`); await sleep(300);
    r = await P.ev(`[...${SR}.querySelectorAll('.cmp-tbl tbody tr')].map(t => [...t.children].map(c => c.textContent).join('|'))`); check('Compare says what is not sent', r.includes('Temperature|Default (not sent)|1') && r.some(x => /^Top K\|Default \(not sent\)\|/.test(x)), J(r)); await shot('10-compare', `${SR}.querySelector('.dlg')`);
    await P.ev(`${SR}.querySelector('.dlg-btn')?.click(); setTimeout(() => ${SR}.querySelector('[data-guide="ui-preset-close"]')?.click(), 150); 'ok'`); await sleep(500);

    await usePreset('Default');

    // ---- A light theme ----
    if (SHOTS) {
        await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); const st = document.documentElement.style; for (const [k, v] of Object.entries({ BodyColor: '#24262b', EmColor: '#4a4d55', QuoteColor: '#a34a05', BlurTintColor: '#f6f4ef', ChatTintColor: '#ffffff', ShadowColor: '#00000033', BorderColor: '#c9c5bb' })) st.setProperty('--SmartTheme' + k, v); 'ok'`);
        await to('nanogpt', 'z-ai/glm-5.3'); await top(IN.temperature); await shot('11-light'); await P.ev(`for (const k of ['BodyColor', 'EmColor', 'QuoteColor', 'BlurTintColor', 'ChatTintColor', 'ShadowColor', 'BorderColor']) document.documentElement.style.removeProperty('--SmartTheme' + k); 'ok'`);
    }

    // ---- A refusal ----
    await to('openrouter', 'z-ai/glm-5.3'); await pick('auto'); await P.ev(`${K}.layout.closeDrawers?.(); window.__caught.length = 0; window.__fail = 'Bad request: top_k is not supported by this model'; document.querySelector('#option_regenerate').click(); 'ok'`);
    const L = `[...document.querySelectorAll('.stdesk-plain button')].find(b => b.dataset.act === 'leave')`; check('the error offers to leave it out', await until(`!!${L}`, 9000), await P.ev(`document.querySelector('#toast-container')?.textContent || ''`)); if (SHOTS) fs.writeFileSync(path.join(SHOTS, '9-refused.png'), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { ...await P.ev(`(r => ({ x: r.x - 16, y: r.y - 16, width: r.width + 32, height: r.height + 32 }))(document.querySelector('.stdesk-plain').getBoundingClientRect())`), scale: 1 } })).result.data, 'base64'));
    await P.ev(`window.__caught.length = 0; ${L}.click(); 'ok'`); check('sent again without it', await until(`window.__caught.length > 0 && !('top_k' in window.__caught[0]) && 'top_p' in window.__caught[0]`, 9000)); await sleep(500);
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); await sleep(500); check('remembered for this model', !('top_k' in await send()) && /^2 settings/.test(await fold()), await fold()); await to('openrouter', 'meta/llama-plain'); check('not for another one', 'top_k' in await send());
    await to('openrouter', 'z-ai/glm-5.3'); await unfold(); check('it says why, and lets go again', /refused this once/.test(await note('top_k'))); await P.ev(`${part('top_k', 'fit-note')}.querySelector('button').click(); 'ok'`); await sleep(300); check('sent again', 'top_k' in await send());

    // ---- Off ----
    await to('openrouter', 'anthropic/claude-opus-5.6'); await P.ev(`${C}.chatCompletionSettings.extensions = { st_desktop_samplers: { off: ['top_a'], effort: 'xhigh' } }; 'ok'`); await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`).catch(() => {}); await until(`!window.__stDesktopPageKit?.fit`, 8000); await sleep(500);
    check('SillyTavern+ off: nothing of ours is left', await P.ev(`!document.querySelector('[data-stdesk-part^="fit-"], .stdesk-fit-hide, .stdesk-fit-grey, .stdesk-fit-show, option[data-stdesk-fit]')`) && J(await P.ev(`[...document.querySelector('#openai_reasoning_effort').options].filter(o => !o.hidden && !o.disabled).map(o => o.value)`)) === J(['auto', 'min', 'low', 'medium', 'high', 'max'])); d = await send(); check('and the request is SillyTavern\'s', 'top_a' in d, J(has(d)));
    if (DUMP) fs.writeFileSync(DUMP, J(dumped));
} catch (e) { check('the test ran to its end', false, e.stack); } finally {
    await a?.quit?.().catch?.(() => {}); fs.writeFileSync(SET, saved); fs.rmSync(PRE, { force: true });
}
finish();
