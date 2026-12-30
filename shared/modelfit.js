// The settings of the preset panel that fit the model in use (Batches 62 to 64), without a page: which sliders stay out of the
// request because one switched them to Default, which the model doesn't take at all, how far one goes, and the model's own levels
// for Reasoning Effort. page/modelfit.js draws it and puts it into the requests.
//
// What a model takes: first the list its service sends (OpenRouter, NanoGPT, Chutes, Pollinations, Electron Hub), else what its
// maker writes (the table below). Nothing known: nothing is hidden, and SillyTavern sends what it always did.
import { Tx } from './say.js';

const str = v => (typeof v === 'string' ? v : ''), isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), num = v => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

// id: the name in the request and in a preset. input: SillyTavern's slider, says: how services call it in an error
export const FIELDS = [
    { id: 'temperature', input: 'temp_openai', name: Tx('Temperature'), says: /\btemperature\b/i },
    { id: 'frequency_penalty', input: 'freq_pen_openai', name: Tx('Frequency penalty'), says: /frequency[_ -]?penalty/i },
    { id: 'presence_penalty', input: 'pres_pen_openai', name: Tx('Presence penalty'), says: /presence[_ -]?penalty/i },
    { id: 'top_k', input: 'top_k_openai', name: Tx('Top K'), says: /\btop[_ -]?k\b/i },
    { id: 'top_p', input: 'top_p_openai', name: Tx('Top P'), says: /\btop[_ -]?p\b/i },
    { id: 'repetition_penalty', input: 'repetition_penalty_openai', name: Tx('Repetition penalty'), says: /repetition[_ -]?penalty/i },
    { id: 'min_p', input: 'min_p_openai', name: Tx('Min P'), says: /\bmin[_ -]?p\b/i },
    { id: 'top_a', input: 'top_a_openai', name: Tx('Top A'), says: /\btop[_ -]?a\b/i },
];
export const EFFORT = { id: 'effort', input: 'openai_reasoning_effort', name: Tx('Reasoning effort'), says: /reasoning[_. -]?effort|\beffort\b|thinking[_ -]?level/i };
const IDS = FIELDS.map(f => f.id);

// ---- What the preset keeps ----
// { off: ['top_k'], effort: 'xhigh' } in the preset's extensions. effort: only a level SillyTavern has no word for.
export const KEY = 'st_desktop_samplers';
export const ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
export function read(extensions) {
    const v = isMap(extensions) && isMap(extensions[KEY]) ? extensions[KEY] : {};
    return { off: IDS.filter(id => Array.isArray(v.off) && v.off.includes(id)), effort: ORDER.includes(v.effort) ? v.effort : '' };
}
// The same extensions with this in them, as a new object (SillyTavern shares them with the saved preset)
export function write(extensions, { off = [], effort = '' }) {
    const { [KEY]: _was, ...rest } = isMap(extensions) ? extensions : {}, v = { ...(off.length ? { off: IDS.filter(id => off.includes(id)) } : {}), ...(effort ? { effort } : {}) };
    return Object.keys(v).length ? { ...rest, [KEY]: v } : rest;
}
// A setting of a whole preset as it counts: '' on Default, the exact level of Reasoning Effort, undefined: as it stands there
export function valueIn(preset, key) {
    const { off, effort } = read(preset?.extensions);
    return off.includes(key) ? '' : key === 'reasoning_effort' && effort && chosen(effort).wish === preset[key] ? effort : undefined;
}

// ---- What the makers write, 2026-12-30 ----
// docs.z.ai (chat-completion), platform.kimi.ai (models-overview), platform.minimax.io (text-models-matrix), api-docs.deepseek.com,
// platform.claude.com (effort), ai.google.dev (thinking), docs.x.ai (reasoning), developers.openai.com (reasoning), models.dev
const all = v => Object.fromEntries(IDS.map(id => [id, v])), NO = { use: false }, FIVE = ['low', 'medium', 'high', 'xhigh', 'max'], LMH = ['low', 'medium', 'high'], LHM = ['low', 'high', 'max'];
const fixed = def => ({ use: false, def, refuses: true }); // (any other value is an error)
const first = (m, rows) => rows.find(([re]) => re.test(m))?.[1];
const openai = m => ({ effort: first(m, [
    // (Chat Completions: "max" is for the Responses API with 5.6 and 6.3)
    [/chat-latest|codex|-pro\b|cyber|audio|image|search/, undefined], [/^gpt-6\.3/, ['low', 'medium', 'high', 'xhigh']], [/^gpt-6(\.1-sol|\.2|-astra)/, FIVE], [/^gpt-6(-luna|-sol|\.1-terra)/, ['none', ...FIVE]], [/^gpt-5\.[2-6]/, ['none', 'low', 'medium', 'high', 'xhigh']],
    [/^gpt-5\.1/, ['none', ...LMH]], [/^gpt-5(-mini|-nano)?(-\d{4}|$)/, ['minimal', ...LMH]], [/^o[134](-mini)?(-\d{4}|$)/, LMH], [/^(gpt-[34]|chatgpt-4o)/, []],
]) });
const google = m => ({
    fields: /^gemini-(4|helium)(-|$)|gemini-3\.[678]-flash|gemini-3\.5-flash-lite/.test(m) ? all(NO) : {},
    effort: first(m, [
        [/-image|-tts|-live|latest|robotics|customtools/, undefined], [/^gemini-4-(neon|hydrogen)/, ['low', 'medium', 'high', 'xhigh']], [/^gemini-4/, LMH], [/^gemini-helium/, ['minimal', 'low', 'medium', 'high', 'xhigh']],
        [/^gemini-3\.[78]-flash|^gemini-3\.1-pro/, LMH], [/^gemini-3-pro/, ['low', 'high']], [/^gemini-3(\.\d)?-flash|^gemini-3\.1-flash/, ['minimal', ...LMH]], [/^(gemini-2\.0|gemma|learnlm)/, []],
    ]),
});
const MAKERS = {
    openai, azure_openai: openai, makersuite: google, vertexai: google,
    zai: m => ({
        fields: /^glm-/.test(m) ? { temperature: { min: 0, max: 1, ...(/^glm-(5|4\.[67])/.test(m) ? { def: 1 } : {}) }, top_p: { min: 0.01, max: 1, ...(/^glm-(5|4\.)/.test(m) ? { def: 0.95 } : {}) } } : {},
        effort: first(m, [[/^glm-5\.[34]/, LHM], [/^glm-5\.2/, ['high', 'max']], [/^glm-(5(-|v|\.1|$)|4)/, []]]),
    }),
    moonshot: m => ({
        fields: /^kimi-k(3|2\.[67])/.test(m) ? { temperature: fixed(1), top_p: fixed(0.95), frequency_penalty: fixed(0), presence_penalty: fixed(0) } : {},
        effort: first(m, [[/^kimi-k3\.2-flash/, FIVE], [/^kimi-k3(\.1|-|$)/, LHM], [/^(kimi-k2|moonshot-v1)/, []]]),
    }),
    minimax: m => ({ fields: /^minimax-m[34]/.test(m) ? { temperature: { use: false, def: 1 }, top_p: { use: false, def: 0.95 } } : {}, effort: first(m, [[/^minimax-(m4|m3\.1)/, FIVE], [/^(minimax-m[23]|m2-her)/, []]]) }),
    // (what counts depends on whether it thinks: "Request model reasoning")
    deepseek: (m, { thoughts }) => (/^deepseek-(flash|v4)/.test(m) ? {
        fields: { frequency_penalty: NO, presence_penalty: NO, temperature: thoughts ? NO : { min: 0, max: 2, def: 1 }, top_p: /flash/.test(m) === !!thoughts ? (thoughts ? { min: 0.95, max: 1 } : { min: 0, max: 1 }) : NO },
        effort: LHM,
    } : {}),
    claude: (m, { effort }) => {
        const none = /claude-(opus-4-[78]|fable|mythos|opus-5|sonnet-5|haiku-5)/.test(m), adaptive = none || /claude-(opus|sonnet)-4-6/.test(m), thinks = adaptive || /claude-(3-7|opus-4|sonnet-4|haiku-4)/.test(m), asked = !!effort && effort !== 'auto' && thinks, limits = { min: 0, max: 1 };
        // (older ones: with a number of tokens for thinking SillyTavern leaves all three out)
        return { fields: none || (asked && !adaptive) ? all(NO) : { temperature: { ...limits, def: 1 }, top_p: limits, ...(asked ? { top_k: NO } : {}) }, effort: none ? FIVE : adaptive ? ['low', 'medium', 'high', 'max'] : thinks ? undefined : /claude-(3|2)/.test(m) ? [] : undefined };
    },
    xai: m => ({ effort: first(m, [[/^grok-4\.[67]/, ['low', 'medium', 'high', 'xhigh']], [/^grok-4\.5/, LMH], [/^grok-4\.3/, ['none', ...LMH]], [/^grok-3-mini/, ['low', 'high']], [/^grok-([23]|4(-|$)|4\.20-\d+|code)/, []]]) }),
    mistralai: m => ({ effort: first(m, [[/^(mistral-(medium|small)-(latest|260\d)|magistral-medium-latest)/, ['none', 'high']], [/^mistral-5-|^zai-glm-5-/, LHM], [/^mistral-large-(4|latest)/, LMH]]) }),
    groq: m => ({ effort: first(m, [[/gpt-oss/, LMH], [/qwen3\.8/, ['none', ...LMH]]]) }),
    perplexity: m => ({ effort: first(m, [[/^sonar(-pro)?$/, []], [/^sonar-(deep-research|reasoning-pro)/, ['minimal', ...LMH]]]) }),
    fireworks: m => ({ effort: first(m, [[/glm-(5p[34]|latest|fast|flash)/, LHM], [/kimi-(k3|latest|fast)/, ['low', 'medium', 'high', 'max']], [/deepseek-(v4p1|flash)/, LHM], [/minimax-(m4|m3p1)/, FIVE], [/minimax-m3/, LMH], [/qwen4-max/, ['none', 'low', 'high', 'xhigh']], [/qwen3p8/, ['none', 'low', 'medium', 'xhigh']]]) }),
};

// ---- What the service says about the model ----
// entry: the model in SillyTavern's list. route: OpenRouter, [{ name, params }] of the chosen providers; NanoGPT, the chosen one's name
const inOrder = l => ORDER.filter(x => l.includes(x));
const limitsOf = c => { const min = num(c?.minimum), max = num(c?.maximum); return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }; };
const listed = (names, more = () => ({})) => Object.fromEntries(IDS.map(id => [id, { use: names.includes(id), ...more(id) }]));
const LISTS = {
    openrouter(e, route) {
        const ends = Array.isArray(route) && route.length ? route : null, own = e.supported_parameters;
        if (!ends && !Array.isArray(own)) return null;
        const names = ends ? ends.flatMap(x => x.params) : own, def = isMap(e.default_parameters) ? e.default_parameters : {}, levels = e.reasoning?.supported_efforts;
        return { fields: listed(names, id => ({ ...(ends && names.includes(id) && !ends.every(x => x.params.includes(id)) ? { some: true } : {}), ...(num(def[id]) !== undefined ? { def: num(def[id]) } : {}) })), effort: !names.includes('reasoning') && !e.reasoning ? [] : Array.isArray(levels) && levels.length ? inOrder(levels) : undefined };
    },
    nanogpt(e, route) {
        const s = e.sampling_parameters, levels = e.reasoning?.supported_efforts || e.reasoning_efforts, out = { fields: {}, effort: Array.isArray(levels) && levels.length ? inOrder(levels) : Array.isArray(e.supported_parameters) && !e.supported_parameters.some(p => /reasoning/.test(p)) ? [] : undefined };
        if (!isMap(s)) return levels ? out : null;
        let rows = (Array.isArray(s.providers) ? s.providers : []).filter(isMap);
        if (route) { rows = rows.filter(p => p.provider === route); if (!rows.length) return out; }
        // (the list for the model itself is what all of them take: a setting is only out when none of them takes it)
        if (!rows.length && s.status === 'declared') rows = [s];
        const known = rows.filter(p => p.status === 'declared' && Array.isArray(p.supported_parameters));
        if (!known.length) return out;
        for (const id of IDS) {
            const take = known.filter(p => p.supported_parameters.includes(id));
            if (!take.length) { if (known.length === rows.length) out.fields[id] = NO; continue; }
            const l = take.map(p => limitsOf(p.constraints?.[id])), tops = l.map(x => x.max), lows = l.map(x => x.min), every = a => a.every(x => x !== undefined);
            out.fields[id] = { use: true, ...(take.length < known.length ? { some: true } : {}), ...(every(tops) ? { max: Math.max(...tops), ...(Math.min(...tops) < Math.max(...tops) ? { someMax: Math.min(...tops) } : {}) } : {}), ...(every(lows) ? { min: Math.min(...lows) } : {}) };
        }
        return out;
    },
    chutes: e => (Array.isArray(e.supported_sampling_parameters) ? { fields: listed(e.supported_sampling_parameters), effort: Array.isArray(e.supported_features) && !e.supported_features.includes('reasoning') ? [] : undefined } : null),
    pollinations: e => (Array.isArray(e.supported_parameters) ? { fields: listed(e.supported_parameters), effort: e.supported_parameters.includes('reasoning_effort') ? undefined : [] } : null),
    electronhub: e => { const l = e.metadata?.supported_reasoning_efforts; return Array.isArray(l) && l.length ? { fields: {}, effort: inOrder(l) } : e.metadata?.reasoning === false ? { fields: {}, effort: [] } : null; },
};

// ---- Together ----
// sends: the fields SillyTavern itself puts into a request for this model (its own rules leave some out). refused: what it refused before.
// Gives { fields: { id: { use: true | false | undefined, min, max, someMax, def, some, refused, refuses } }, effort: levels | [] | undefined }
export function fit({ source = '', model = '', entry = null, route = null, thoughts = true, effort = 'auto', sends = null, refused = [] } = {}) {
    let known = null;
    try { known = isMap(entry) ? LISTS[source]?.(entry, route) || null : null; } catch { known = null; }
    known ??= MAKERS[source]?.(str(model).toLowerCase(), { thoughts, effort }) || {};
    const fields = {};
    for (const id of IDS) {
        const f = { ...(known.fields?.[id] || {}) };
        if (f.use === undefined && known.fields?.[id]) f.use = true;
        if (sends && !sends.includes(id)) f.use = false;
        if (refused.includes(id)) { f.use = false; f.refused = true; }
        fields[id] = f;
    }
    return { fields, effort: refused.includes(EFFORT.id) ? [] : known.effort, ...(refused.includes(EFFORT.id) ? { effortRefused: true } : {}) };
}
// What stands under a slider about its number. '' when it is fine
export function limit(f, value) {
    const v = num(value);
    if (v === undefined || !f || f.use === false) return '';
    if (f.max !== undefined && v > f.max) return Tx('This model takes at most {max}.', { max: f.max });
    if (f.min !== undefined && v < f.min) return Tx('This model takes at least {min}.', { min: f.min });
    return f.someMax !== undefined && v > f.someMax ? Tx('Some providers of this model take at most {max}.', { max: f.someMax }) : '';
}

// ---- Reasoning Effort ----
// wish: SillyTavern's own setting, exact: a level it has no word for. Gives the level that is sent, '': none is sent.
// off: SillyTavern itself would switch thinking off for "Minimum" here.
export function levelFor(levels, wish, exact = '', { off = false } = {}) {
    if (exact && chosen(exact).wish !== wish) exact = ''; // (SillyTavern's own setting was changed since, without us)
    if (!levels?.length || (!exact && (!wish || wish === 'auto'))) return '';
    const l = inOrder(levels);
    if (!exact && wish === 'min') return off && l.includes('none') ? 'none' : l.find(x => x !== 'none') || l[0];
    if (!exact && wish === 'max') return l.at(-1);
    const at = ORDER.indexOf(exact || wish);
    return at < 0 ? '' : l.find(x => ORDER.indexOf(x) >= at) || l.at(-1);
}
// A level somebody picked: { wish, exact }. Without the app the preset has the nearest word of SillyTavern.
export const chosen = level => (level === 'none' || level === 'minimal' ? { wish: 'min', exact: level } : level === 'xhigh' ? { wish: 'high', exact: level } : { wish: level || 'auto', exact: '' });
// The way the level goes: SillyTavern's server changes the word for some services. effort: SillyTavern's field ('' : left out),
// body: what is added to the request instead.
const NANO = { none: 'min', minimal: 'low', low: 'medium', medium: 'high', high: 'max' }, PLAIN = ['openrouter', 'deepseek', 'aimlapi', 'electronhub', 'chutes', 'pollinations', 'fireworks', 'perplexity', 'cometapi'];
export function way(source, model, level) {
    if (PLAIN.includes(source)) return { effort: level };
    if (source === 'nanogpt') return NANO[level] ? { effort: NANO[level] } : { effort: 'max', body: { reasoning: { effort: level } } };
    if (source === 'claude') return level === 'xhigh' ? { effort: 'high', body: { output_config: { effort: level } } } : { effort: level };
    if (source === 'makersuite' || source === 'vertexai') return { effort: chosen(level).wish, body: { generationConfig: { thinkingConfig: { thinkingLevel: /^gemini-(4|helium)(-|$)/.test(model) ? level.toUpperCase() : level } } } };
    if (source === 'openai' || source === 'azure_openai') return { effort: level, body: { reasoning_effort: level } };
    return { effort: '', body: { reasoning_effort: level } };
}

// ---- The request ----
// data: what SillyTavern hands to its server; it is changed in place. kept: fields somebody gave by hand, they stay.
// Gives { left: { id: value } what was left out, body: what has to be added (withBody), level }
export function apply(data, { off = [], fields = {}, levels, level = '', kept = [] } = {}) {
    const left = {};
    for (const id of IDS) {
        const f = fields[id] || {};
        if (!(id in data) || (kept.includes(id) ? !f.refuses && !f.refused : !off.includes(id) && f.use !== false)) continue;
        if (data[id] !== undefined) left[id] = data[id];
        delete data[id];
    }
    let body = null;
    if (levels && !kept.includes('reasoning_effort')) {
        const source = data.chat_completion_source, w = level ? way(source, str(data.model), level) : levels.length ? null : { effort: '' };
        if (w) {
            if (w.effort) data.reasoning_effort = w.effort; else delete data.reasoning_effort;
            // (told not to think: a level would be against that)
            if (w.body && !(data.include_reasoning === false && ['zai', 'moonshot'].includes(source))) body = w.body;
        }
    }
    return { left, body, level };
}
// Added to the text of the extra parameters. What the user wrote there comes after it and wins.
export function withBody(yaml, text, body) {
    let mine; try { mine = str(text).trim() ? yaml.parse(text) : null; } catch { mine = null; }
    return JSON.stringify([body, ...(Array.isArray(mine) ? mine : [mine]).filter(isMap)]);
}

// ---- What a model refused ----
// { no: { source: { model: ['top_k'] } } }, in SillyTavern's settings
export const REFUSED_KEY = 'st_desktop_modelfit';
export const refusedOf = (d, source, model) => { const l = isMap(d?.no?.[source]) && Object.hasOwn(d.no[source], model) ? d.no[source][model] : null; return Array.isArray(l) ? l.filter(id => IDS.includes(id) || id === EFFORT.id) : []; };
export function refuse(d, source, model, id, yes = true) {
    const no = isMap(d?.no) ? d.no : {}, was = refusedOf(d, source, model).filter(x => x !== id), list = yes ? [...was, id] : was, { [model]: _old, ...models } = isMap(no[source]) ? no[source] : {}, { [source]: _all, ...others } = no;
    const next = list.length ? { ...models, [model]: list } : models;
    return { no: Object.keys(next).length ? { ...others, [source]: next } : others };
}
// Which of the settings that were sent an error is about
export const named = (text, sent) => [...FIELDS, EFFORT].find(f => sent.includes(f.id) && f.says.test(str(text))) || null;
