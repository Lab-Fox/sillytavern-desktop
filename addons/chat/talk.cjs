// Talking to a service in OpenAI's form: its list of models, and an answer that comes in pieces.
'use strict';
const { tr } = require('./words.cjs');

// A service that refuses: in plain words, with what it said itself.
function refusal(status, said, key) {
    const what = status === 401 || status === 403 ? tr('The service refused the key.') : status === 402 ? tr('There is no credit left on this account.') : status === 404 ? tr('The service doesn\'t know this model or address.')
        : status === 413 ? tr('The chat is too long for this model.') : status === 429 ? tr('Too many requests, or a limit is used up. Wait a little, then try again.') : status >= 500 ? tr('The service has a problem right now.') : tr('The service refused the request.');
    const t = clean(said, key);
    return new Error(`${what}${t ? ` ${tr('It said: {text}', { text: t })}` : ''} (${status})`);
}
// (some services repeat the key in what they say)
const clean = (s, key) => { let t = String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); if (key) t = t.split(key).join('…'); return t.slice(0, 400); };
const saidIn = text => { try { const j = JSON.parse(text), e = Array.isArray(j) ? j[0]?.error : j.error; return e?.message || (typeof e === 'string' ? e : '') || j.message || j.detail || ''; } catch { return String(text || '').slice(0, 300); } };
function unreachable(e, base) {
    if (e?.name === 'AbortError') return e;
    const local = /^https?:\/\/(127\.|localhost|\[::1\]|192\.168\.|10\.)/i.test(base);
    return new Error(local ? tr('Nothing answers at that address. Is the program running?') : tr('The service can\'t be reached. Is the internet connection working?'));
}
const auth = key => (key ? { authorization: `Bearer ${key}` } : {});
// redirect 'error': a key is never carried on to another address.
const OPTIONS = { redirect: 'error', credentials: 'omit', cache: 'no-store' };

// Dollars for a million tokens, in and out. (OpenRouter's way: text, for one token. NanoGPT's: numbers, with the unit.)
function priceOf(p) {
    const x = p?.unit === 'per_million_tokens' ? 1 : p && typeof p.prompt === 'string' ? 1e6 : 0, a = Number(p?.prompt) * x, b = Number(p?.completion) * x;
    return x && a >= 0 && b >= 0 && (!p.currency || p.currency === 'USD') ? { price: [Number(a.toFixed(6)), Number(b.toFixed(6))] } : {};
}
// What an answer took: { in, out, cost? } (cost: dollars, when the service says it)
const usageOf = u => { const a = Number(u?.prompt_tokens), b = Number(u?.completion_tokens); return a >= 0 && b >= 0 ? { in: a, out: b, ...(typeof u.cost === 'number' && u.cost >= 0 ? { cost: u.cost } : {}) } : null; };
const noUsage = new Set(); // addresses that refuse to be asked for it

async function models({ fetch, base, key, service, signal }) {
    let r, text;
    try { r = await fetch(base + (service.list || '/models'), { ...OPTIONS, headers: { accept: 'application/json', ...(service.listHeaders && key ? service.listHeaders(key) : auth(key)) }, signal }); text = await r.text(); } catch (e) { throw unreachable(e, base); }
    if (!r.ok) throw refusal(r.status, saidIn(text), key);
    let j = null; try { j = JSON.parse(text); } catch { /* said below */ }
    const list = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : [], seen = new Set(), out = [];
    const num = (...l) => l.map(Number).find(n => Number.isFinite(n) && n > 0);
    for (const m of list) {
        const id = String(m?.id ?? m?.name ?? (typeof m === 'string' ? m : '')).replace(/^models\//, ''), to = m?.architecture?.output_modalities, from = m?.architecture?.input_modalities;
        if (!id || seen.has(id) || (Array.isArray(to) && !to.includes('text')) || /(^|[-/_])(embed|embedding|whisper|tts|dall-e|moderation|rerank|transcribe)/i.test(id)) continue;
        seen.add(id);
        const context = num(m.top_provider?.context_length, m.context_length, m.max_context_length, m.context_window, m.max_model_len, m.meta?.n_ctx), pictures = typeof m.capabilities?.vision === 'boolean' ? m.capabilities.vision : Array.isArray(from) ? from.includes('image') : undefined;
        out.push({ id, name: String(m.name || m.display_name || id).slice(0, 200), ...(context ? { context } : {}), ...(pictures !== undefined ? { pictures } : {}), ...priceOf(m.pricing), ...(typeof m.subscription?.included === 'boolean' ? { sub: m.subscription.included } : {}) });
    }
    if (!out.length) throw new Error(tr('The service sent no list of models. You can type the model\'s name.'));
    return out;
}

// Models that write their thinking into the answer: <think>…</think> in front. done: nothing more comes.
function split(raw, done = false) {
    const s = raw.trimStart(), OPEN = '<think>', CLOSE = '</think>';
    if (!s.startsWith(OPEN)) return !done && OPEN.startsWith(s) ? { think: '', text: '' } : { think: '', text: raw };
    const body = s.slice(OPEN.length), at = body.indexOf(CLOSE);
    if (at >= 0) return { think: body.slice(0, at), text: body.slice(at + CLOSE.length).trimStart() };
    let cut = body.length;
    if (!done) for (let i = Math.min(CLOSE.length - 1, body.length); i > 0; i--) if (CLOSE.startsWith(body.slice(-i))) { cut -= i; break; }
    return { think: body.slice(0, cut), text: '' };
}

// One answer. onPiece({ think, text }) gets all there is so far. Returns { think, text, cut, usage }; cut: the service stopped at its limit.
async function answer({ fetch, base, key, service, model, messages, signal, onPiece = () => {} }) {
    let r;
    for (;;) {
        const count = !noUsage.has(base);
        try {
            r = await fetch(`${base}/chat/completions`, { ...OPTIONS, method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...auth(key) }, body: JSON.stringify({ model, messages, stream: true, ...(count ? { stream_options: { include_usage: true } } : {}), ...(service.most ? { max_tokens: service.most } : {}) }), signal });
        } catch (e) { throw unreachable(e, base); }
        if (r.ok) break;
        const said = await r.text().catch(() => '');
        if (count && /stream_options|include_usage/.test(said)) { noUsage.add(base); continue; }
        throw refusal(r.status, saidIn(said), key);
    }
    let raw = '', apart = '', finish = '', ended = false, usage = null;
    const now = done => { const s = split(raw, done); return { think: apart + s.think, text: s.text }; };
    const take = j => {
        if (j?.error) throw Object.assign(new Error(tr('The service broke off: {reason}', { reason: clean(j.error.message || j.error, key) || tr('no reason given') })), { said: true });
        usage = usageOf(j?.usage) || usage;
        const c = j?.choices?.[0], d = c?.delta || c?.message; if (c?.finish_reason) finish = c.finish_reason;
        if (!d) return;
        // (the same thinking under two names: one is taken)
        const t = d.reasoning_content ?? d.reasoning; if (typeof t === 'string') apart += t;
        // (Mistral sends a list of parts)
        if (typeof d.content === 'string') raw += d.content;
        else if (Array.isArray(d.content)) for (const p of d.content) { if (p?.type === 'text') raw += p.text || ''; else if (p?.type === 'thinking') apart += (Array.isArray(p.thinking) ? p.thinking.map(x => x?.text || '').join('') : p.thinking) || ''; }
        onPiece(now(false));
    };
    const event = lines => { const data = lines.join('\n').trim(); if (!data) return; if (data === '[DONE]') { ended = true; return; } let j; try { j = JSON.parse(data); } catch { return; } take(j); };
    try {
        if (/application\/json/i.test(r.headers.get('content-type') || '')) take(JSON.parse(await r.text())); // (one that can't stream)
        else {
            const dec = new TextDecoder(); let rest = '', lines = [];
            const line = l => { if (!l) { event(lines); lines = []; } else if (l.startsWith('data:')) { const d = l.slice(5).replace(/^ /, ''); lines.push(d); if (d === '[DONE]' || /^\{.*\}$/.test(d)) { event(lines); lines = []; } } }; // (some leave the empty line out)
            for await (const chunk of r.body) { rest += dec.decode(chunk, { stream: true }); const l = rest.split(/\r\n|\n|\r(?!$)/); rest = l.pop(); l.forEach(line); if (ended) break; }
            if (!ended) { line((rest + dec.decode()).replace(/\r$/, '')); line(''); }
        }
    } catch (e) {
        if (e?.name === 'AbortError' || signal?.aborted || e.said) throw e;
        throw new Error(tr('The connection broke off in the middle of the answer.'));
    }
    const out = now(true);
    if (!out.text.trim()) throw new Error(finish === 'length' ? tr('The model used up its room with thinking and wrote no answer.') : finish === 'content_filter' ? tr('The service\'s filter held the answer back.') : tr('The model sent an empty answer.'));
    return { ...out, cut: finish === 'length', ...(usage ? { usage } : {}) };
}
module.exports = { models, answer, split, refusal };
