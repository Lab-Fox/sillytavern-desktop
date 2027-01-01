// The services this chat can talk to, and the connections the user made: service + key + model. All of them take requests
// in OpenAI's form. The list follows the co-pilot's (addons/copilot/own.cjs); here the add-on asks the service itself.
'use strict';
const { tr } = require('./words.cjs');
const crypto = require('crypto');

// url: where its API is. st: the name of its key in SillyTavern's key store. regions: services with more than one address.
const S = (name, url, st, more = {}) => ({ name, url, st: `api_key_${st}`, ...more });
const SERVICES = {
    openrouter: S('OpenRouter', 'https://openrouter.ai/api/v1', 'openrouter'),
    nanogpt: S('NanoGPT', 'https://nano-gpt.com/api/v1', 'nanogpt', { list: '/models?detailed=true' }),
    openai: S('OpenAI', 'https://api.openai.com/v1', 'openai'),
    claude: S('Claude', 'https://api.anthropic.com/v1', 'claude', { most: 16000, listHeaders: key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }), list: '/models?limit=1000' }),
    makersuite: S('Google AI Studio', 'https://generativelanguage.googleapis.com/v1beta/openai', 'makersuite'),
    deepseek: S('DeepSeek', 'https://api.deepseek.com', 'deepseek'),
    zai: S('Z.AI (GLM)', 'https://api.z.ai/api/paas/v4', 'zai', { regions: [['common', 'Common API', 'https://api.z.ai/api/paas/v4'], ['coding', 'Coding API', 'https://api.z.ai/api/coding/paas/v4']] }),
    moonshot: S('Moonshot AI', 'https://api.moonshot.ai/v1', 'moonshot'),
    minimax: S('MiniMax', 'https://api.minimax.io/v1', 'minimax', { regions: [['global', 'Global (minimax.io)', 'https://api.minimax.io/v1'], ['cn', 'China (minimaxi.com)', 'https://api.minimaxi.com/v1']] }),
    mistralai: S('MistralAI', 'https://api.mistral.ai/v1', 'mistralai'),
    xai: S('xAI (Grok)', 'https://api.x.ai/v1', 'xai'),
    groq: S('Groq', 'https://api.groq.com/openai/v1', 'groq'),
    fireworks: S('Fireworks AI', 'https://api.fireworks.ai/inference/v1', 'fireworks'),
    chutes: S('Chutes', 'https://llm.chutes.ai/v1', 'chutes'),
    electronhub: S('Electron Hub', 'https://api.electronhub.ai/v1', 'electronhub'),
    siliconflow: S('SiliconFlow', 'https://api.siliconflow.com/v1', 'siliconflow', { regions: [['global', 'Global (siliconflow.com)', 'https://api.siliconflow.com/v1'], ['cn', 'China (siliconflow.cn)', 'https://api.siliconflow.cn/v1']] }),
    aimlapi: S('AI/ML API', 'https://api.aimlapi.com/v1', 'aimlapi'),
    cohere: S('Cohere', 'https://api.cohere.ai/compatibility/v1', 'cohere'),
    perplexity: S('Perplexity', 'https://api.perplexity.ai', 'perplexity'),
    pollinations: S('Pollinations', 'https://gen.pollinations.ai/v1', 'pollinations'),
    // (a saved "custom" key of SillyTavern belongs to some other address: it isn't offered)
    // (an AI app that runs on this PC: its address is asked for anew every time, see main.cjs)
    app: { name: 'On this PC', url: '', st: null, address: true, app: true },
    custom: { name: 'Another address (OpenAI-compatible)', url: '', st: null, address: true },
};
const RECENT = 8;

// An address as people copy it: without the last part, which is added here.
function address(v) {
    let u; try { u = new URL(String(v || '').trim()); } catch { throw new Error(tr('The address must look like https://api.example.com/v1 or http://127.0.0.1:5001/v1.')); }
    if (!/^https?:$/.test(u.protocol)) throw new Error(tr('The address must begin with http:// or https://.'));
    if (u.username || u.password || u.search || u.hash) throw new Error(tr('The address can\'t have a password, a "?" or a "#" in it. The key goes into its own field.'));
    return u.toString().replace(/\/+$/, '').replace(/\/(chat\/completions|completions|models)$/i, '').replace(/\/+$/, '');
}
const baseOf = c => { const s = SERVICES[c.source]; return s.address ? c.url : (s.regions?.find(r => r[0] === c.region) || [])[2] || s.url; };
const factsOf = m => Object.fromEntries(['context', 'sub', 'pictures', 'price'].filter(k => m?.[k] !== undefined).map(k => [k, m[k]]));

// get()/set(list): where they are kept. A key is { enc } (encrypted by Windows), { st: { folder, id } } (stays in SillyTavern) or null.
function open({ get, set }) {
    const all = () => (Array.isArray(get()) ? get() : []).filter(c => SERVICES[c?.source]);
    const find = id => all().find(c => c.id === id) || null;
    const change = (id, fn) => { let out = null; set(all().map(c => (c.id === id ? (out = fn({ ...c })) : c))); if (!out) throw new Error(tr('That connection isn\'t there any more.')); return out; };
    const freeName = (source, id) => { const base = source === 'custom' ? tr('My address') : SERVICES[source].name, taken = new Set(all().filter(c => c.id !== id).map(c => c.name)); let n = base; for (let i = 2; taken.has(n); i++) n = `${base} ${i}`; return n; };
    return {
        all, find,
        // key: undefined keeps the one it has (only for the same service and address: a key never goes anywhere else).
        save({ id, source, url, region, name, key }) {
            const s = SERVICES[source]; if (!s) throw new Error(tr('Pick a service.'));
            const was = id ? find(id) : null; if (id && !was) throw new Error(tr('That connection isn\'t there any more.'));
            const to = s.address ? address(url) : '', moved = !!was && (was.source !== source || was.url !== to);
            const k = key !== undefined ? key : moved ? null : was?.key || null;
            if (!k && !s.address) throw new Error(tr('It needs a key: paste one, or pick one saved in SillyTavern.'));
            const c = { ...(moved ? {} : was), id: was?.id || crypto.randomBytes(6).toString('hex'), source, url: to, region: s.regions?.some(r => r[0] === region) ? region : '', key: k };
            c.name = String(name || '').trim().slice(0, 60) || freeName(source, c.id);
            set(was ? all().map(o => (o.id === c.id ? c : o)) : [...all(), c]);
            return c;
        },
        // The entry of an AI app, made when it is seen for the first time.
        ofApp(app, name) { const was = all().find(c => c.app === app); if (was) return was; const c = { id: crypto.randomBytes(6).toString('hex'), source: 'app', app, name, url: '', region: '', key: null }; set([...all(), c]); return c; },
        remove: id => set(all().filter(c => c.id !== id)),
        pick: (id, model, facts) => change(id, c => {
            const m = String(model || '').trim().slice(0, 300); if (!m) throw new Error(tr('Pick a model.'));
            const recent = [m, ...(c.recent || []).filter(x => x !== m)].slice(0, RECENT), keep = new Set([...recent, ...(c.stars || [])]);
            return { ...c, model: m, recent, facts: Object.fromEntries(Object.entries({ ...c.facts, ...(facts ? { [m]: factsOf(facts) } : {}) }).filter(([k]) => keep.has(k))) };
        }),
        star: (id, model, on) => change(id, c => ({ ...c, stars: [...(c.stars || []).filter(x => x !== model), ...(on ? [String(model)] : [])].slice(-100) })),
    };
}
module.exports = { SERVICES, address, baseOf, open };
