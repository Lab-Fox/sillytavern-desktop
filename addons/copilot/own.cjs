// Co-pilot: connections of its own (Batch 82): a service, a key and a model chosen here, without a Connection Profile and without
// changing what the chat uses. The key lies in SillyTavern's own key store (the app's page function "ownConnection", stown.js) and is
// only known here by its id. Kept per SillyTavern folder, in the add-on's settings.
'use strict';
const crypto = require('crypto');

// key: its name in SillyTavern's key store. select: SillyTavern's own list of models, for services that have none to ask for
// (fixed: that list is all there is). usual: the context when nobody says how large it is. region: services with more than one address.
const S = (name, key, select, more = {}) => ({ name, key: `api_key_${key}`, select: `model_${select}_select`, usual: 128000, ...more });
const SERVICES = {
    openrouter: S('OpenRouter', 'openrouter', 'openrouter'),
    nanogpt: S('NanoGPT', 'nanogpt', 'nanogpt'),
    openai: S('OpenAI', 'openai', 'openai'),
    claude: S('Claude', 'claude', 'claude', { fixed: true, usual: 200000 }),
    makersuite: S('Google AI Studio', 'makersuite', 'google'),
    deepseek: S('DeepSeek', 'deepseek', 'deepseek'),
    zai: S('Z.AI (GLM)', 'zai', 'zai', { fixed: true, region: 'zai_endpoint', regions: [['common', 'Common API'], ['coding', 'Coding API']] }),
    moonshot: S('Moonshot AI', 'moonshot', 'moonshot'),
    minimax: S('MiniMax', 'minimax', 'minimax', { fixed: true, region: 'minimax_endpoint', regions: [['global', 'Global (minimax.io)'], ['cn', 'China (minimaxi.com)']] }),
    mistralai: S('MistralAI', 'mistralai', 'mistralai'),
    xai: S('xAI (Grok)', 'xai', 'xai'),
    groq: S('Groq', 'groq', 'groq'),
    fireworks: S('Fireworks AI', 'fireworks', 'fireworks'),
    chutes: S('Chutes', 'chutes', 'chutes'),
    electronhub: S('Electron Hub', 'electronhub', 'electronhub'),
    siliconflow: S('SiliconFlow', 'siliconflow', 'siliconflow', { region: 'siliconflow_endpoint', regions: [['global', 'Global (siliconflow.com)'], ['cn', 'China (siliconflow.cn)']] }),
    aimlapi: S('AI/ML API', 'aimlapi', 'aimlapi'),
    cohere: S('Cohere', 'cohere', 'cohere'),
    perplexity: S('Perplexity', 'perplexity', 'perplexity', { fixed: true }),
    ai21: S('AI21', 'ai21', 'ai21', { fixed: true }),
    pollinations: S('Pollinations', 'pollinations', 'pollinations', { set: { pollinations_endpoint: 'authenticated' } }),
    custom: S('Another address (OpenAI-compatible)', 'custom', 'custom', { usual: 32000, address: true }),
};
const POST = ['', 'merge', 'merge_tools', 'semi', 'semi_tools', 'strict', 'strict_tools', 'single'];
const EFFORTS = ['auto', 'min', 'low', 'medium', 'high', 'max'];
// Every message costs what goes along: with the largest models it stops here by itself.
const MOST_CONTEXT = 200000, USUAL_REPLY = 16000, RECENT = 8;
const isOwn = id => /^own:/.test(String(id || ''));
const PAGE_OLD = 'A connection of its own needs a newer SillyTavern Desktop.';

const whole = (v, lo, hi) => { const n = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(n) ? null : Math.max(lo, Math.min(hi, n)); };
// An address as people copy it: without the last part, which SillyTavern adds.
function address(v) {
    let u; try { u = new URL(String(v || '').trim()); } catch { throw new Error('The address must look like https://api.example.com/v1 or http://127.0.0.1:5001/v1.'); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('The address must begin with http:// or https://.');
    if (u.username || u.password || u.search || u.hash) throw new Error('The address can\'t have a password, a "?" or a "#" in it. The key goes into its own field.');
    return u.toString().replace(/\/+$/, '').replace(/\/(chat\/completions|completions|models)$/i, '').replace(/\/+$/, '');
}
// What was typed for one model; what is empty stays automatic.
function settingsOf(x = {}) {
    const t = x.temperature === '' || x.temperature == null || !Number.isFinite(Number(x.temperature)) ? null : Math.max(0, Math.min(2, Number(x.temperature)));
    const out = { context: whole(x.context, 2000, 10000000), reply: whole(x.reply, 256, 131072), temperature: t, effort: EFFORTS.includes(x.effort) && x.effort !== 'auto' ? x.effort : null, post: POST.includes(x.post) && x.post ? x.post : null };
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== null));
}
const factsOf = m => Object.fromEntries(['context', 'reply', 'efforts', 'tools', 'sub'].filter(k => m?.[k] !== undefined).map(k => [k, m[k]]));

// What one of them comes to for the model that is picked: its own numbers, else what the service said, else what is usual.
function sizes(c, model = c.model) {
    const s = c.models?.[model] || {}, f = c.facts?.[model] || {}, usual = SERVICES[c.source]?.usual || 32000;
    const context = s.context || Math.min(f.context || usual, MOST_CONTEXT);
    return { context, reply: s.reply || Math.min(f.reply || USUAL_REPLY, USUAL_REPLY), known: !!f.context, takes: f.context || 0, temperature: s.temperature ?? null, effort: s.effort || 'auto', post: s.post || '' };
}
// As a profile looks to the rest of the co-pilot.
function profileOf(c, can = {}) {
    const z = sizes(c), f = c.facts?.[c.model] || {};
    return { id: c.id, own: true, name: c.name, api: c.source, model: c.model || '', preset: '', mode: 'cc', url: c.url || '', maxContext: z.context, maxReply: z.reply, tools: !!can.tools && f.tools !== false, schema: !!can.schema };
}
// What the page needs to send with it.
function requestOf(c) {
    const s = SERVICES[c.source], z = sizes(c);
    return { source: c.source, model: c.model, secretId: c.secretId || null, url: c.url || '', post: z.post, temperature: z.temperature, effort: z.effort, set: { ...(s.set || {}), ...(s.region ? { [s.region]: c.region || s.regions[0][0] } : {}) } };
}

// get()/set(list): where they are kept.
function open({ get, set }) {
    const all = () => (Array.isArray(get()) ? get() : []).filter(c => SERVICES[c?.source]);
    const find = id => all().find(c => c.id === id) || null;
    const change = (id, fn) => { let out = null; set(all().map(c => (c.id === id ? (out = fn({ ...c })) : c))); if (!out) throw new Error('That connection isn\'t there any more.'); return out; };
    const freeName = (source, id) => { const base = source === 'custom' ? 'My address' : SERVICES[source].name, taken = new Set(all().filter(c => c.id !== id).map(c => c.name)); let n = base; for (let i = 2; taken.has(n); i++) n = `${base} ${i}`; return n; };
    return {
        all, find,
        // A new one (without an id), or one changed in the form. Another service starts with an empty list of models.
        save(x) {
            const source = String(x.source || ''), s = SERVICES[source];
            if (!s) throw new Error('Pick a service.');
            const was = x.id ? find(x.id) : null;
            if (x.id && !was) throw new Error('That connection isn\'t there any more.');
            const url = s.address ? address(x.url) : '', secretId = x.secretId ? String(x.secretId) : null;
            if (!secretId && !s.address) throw new Error('It needs a key: pick a saved one or paste one.');
            const moved = was && (was.source !== source || (was.url || '') !== url), model = String(x.model || '').trim().slice(0, 300);
            const c = { ...(moved ? {} : was), id: was?.id || `own:${crypto.randomBytes(6).toString('hex')}`, source, url, secretId, region: s.region && s.regions.some(r => r[0] === x.region) ? x.region : '', model,
                made: [...(was?.made || []), ...(x.madeKey ? [{ key: s.key, id: x.madeKey }] : [])] };
            c.name = String(x.name || '').trim().slice(0, 60) || freeName(source, c.id);
            set(was ? all().map(o => (o.id === c.id ? c : o)) : [...all(), c]);
            return model ? this.pick(c.id, model, x.facts) : c;
        },
        remove(id) { const c = find(id); set(all().filter(o => o.id !== id)); return c; },
        pick(id, model, facts = null) {
            const m = String(model || '').trim().slice(0, 300); if (!m) throw new Error('Pick a model.');
            return change(id, c => {
                c.model = m; c.recent = [m, ...(c.recent || []).filter(x => x !== m)].slice(0, RECENT);
                if (facts) c.facts = { ...c.facts, [m]: factsOf(facts) };
                // (only of models that are still of use)
                const keep = new Set([...c.recent, ...(c.stars || []), ...Object.keys(c.models || {})]);
                c.facts = Object.fromEntries(Object.entries(c.facts || {}).filter(([k]) => keep.has(k)));
                return c;
            });
        },
        star: (id, model, on) => change(id, c => ({ ...c, stars: [...(c.stars || []).filter(x => x !== model), ...(on ? [String(model)] : [])].slice(-100) })),
        tune: (id, model, x) => change(id, c => { const s = settingsOf(x), models = { ...c.models }; if (Object.keys(s).length) models[model] = s; else delete models[model]; return { ...c, models }; }),
        // (what the service says about the picked one may have changed)
        learn(id, list) { const c = find(id), m = c && list.find(x => x.id === c.model); if (m && JSON.stringify(factsOf(m)) !== JSON.stringify(c.facts?.[c.model])) change(id, o => ({ ...o, facts: { ...o.facts, [m.id]: factsOf(m) } })); },
    };
}

module.exports = { SERVICES, POST, EFFORTS, PAGE_OLD, MOST_CONTEXT, isOwn, address, settingsOf, sizes, profileOf, requestOf, open };
