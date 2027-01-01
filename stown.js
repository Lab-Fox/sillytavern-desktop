// A connection of an add-on's own (Batch 82, the co-pilot): SillyTavern's keys and the models of a service, without a Connection
// Profile and without changing what the chat uses. Page code, run by stpage.js; the request itself is in its "generate".
// A key never comes back out: of a saved one only its label and its last three characters are told.
//   keys { keys: ['api_key_x'] }        -> { api_key_x: [{ id, label, end, active }] }
//   keySave { key, value, label }       -> { id }   kept beside the others, the chat's key stays the active one
//   keyDelete { key, id }               -> { ok } or { kept: why }
//   models { source, secretId, url, set, select, fixed } -> { models: [{ id, name, context, reply, tools, efforts, sub }], problem }
export async function ownPage({ op, ...a } = {}) {
    const c = SillyTavern.getContext(), S = await import('/scripts/secrets.js');
    const post = (url, body) => fetch(url, { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify(body), cache: 'no-store' });
    const state = async () => { const r = await post('/api/secrets/read', {}); if (!r.ok) throw new Error('SillyTavern didn\'t say which keys it has.'); return r.json(); };
    // (a server that may show keys sends them whole)
    const end = v => (String(v || '').replace(/\*/g, '').length > 2 && String(v).length >= 10 ? String(v).slice(-3) : '');
    const ours = k => { if (!/^api_key_[a-z0-9_]+$/.test(String(k))) throw new Error('That isn\'t a key of a service.'); return String(k); };
    if (op === 'keys') {
        const all = await state();
        return Object.fromEntries((a.keys || []).map(k => [k, (Array.isArray(all[ours(k)]) ? all[k] : []).map(x => ({ id: String(x.id), label: String(x.label || ''), end: end(x.value), active: !!x.active }))]));
    }
    if (op === 'keySave') {
        const value = String(a.value || '').trim();
        if (!value) throw new Error('The key is empty.');
        const before = ((await state())[ours(a.key)] || []).find(x => x.active)?.id || null;
        const r = await post('/api/secrets/write', { key: a.key, value, label: String(a.label || 'Co-pilot').slice(0, 80), activate: false });
        if (!r.ok) throw new Error('SillyTavern didn\'t save the key.');
        const { id } = await r.json(), now = ((await state())[a.key] || []).find(x => x.active)?.id || null;
        // (a SillyTavern that doesn't know "activate": the chat gets its key back)
        if (now !== before && before) await post('/api/secrets/rotate', { key: a.key, id: before });
        await S.readSecretState();
        return { id: String(id) };
    }
    if (op === 'keyDelete') {
        const x = ((await state())[ours(a.key)] || []).find(k => k.id === String(a.id));
        if (!x) return { ok: true };
        if (x.active) return { kept: 'SillyTavern\'s chat uses it' };
        if (JSON.stringify(c.extensionSettings.connectionManager?.profiles || []).includes(JSON.stringify(String(a.id)))) return { kept: 'a Connection Profile uses it' };
        const r = await post('/api/secrets/delete', { key: a.key, id: a.id }); if (!r.ok) throw new Error('SillyTavern didn\'t delete the key.');
        await S.readSecretState();
        return { ok: true };
    }
    if (op === 'models') {
        const shown = () => [...(document.getElementById(String(a.select))?.querySelectorAll('option') || [])].filter(o => o.value && !/^(custom|none)$/i.test(o.value)).map(o => ({ id: o.value, name: o.textContent.trim() }));
        if (a.fixed) return { models: shown(), problem: '' };
        const custom = a.source === 'custom', num = (...l) => l.map(Number).find(n => Number.isFinite(n) && n > 0);
        let r, j = null;
        try {
            r = await post('/api/backends/chat-completions/status', { chat_completion_source: a.source, ...(a.secretId ? { secret_id: a.secretId } : {}), ...(a.set || {}), ...(custom ? { custom_url: a.url, custom_include_headers: '',
                // (said outright: else the chat's key for another address would go there)
                custom_auth: { version: 1, auth: { mode: 'bearer', required: false }, credential: { mode: 'legacy-custom', id: a.secretId || null } } } : {}) });
            j = await r.json();
        } catch { /* said below */ }
        const list = Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : null;
        if (!list?.length || j.error) return { models: custom ? [] : shown(), problem: custom ? 'No list of models came from that address. Is it right, and does the program run? You can also type the model\'s name.' : 'The service sent no list of models. Is the key right? You can also type the model\'s name.' };
        const seen = new Set(), models = [];
        for (const m of list) {
            const id = String(m?.id ?? m?.name ?? m ?? '').replace(/^models\//, ''), out = m?.architecture?.output_modalities;
            if (!id || seen.has(id) || (Array.isArray(out) && !out.includes('text')) || /(^|[-/_])(embed|embedding|whisper|tts|dall-e|moderation|rerank|transcribe)/i.test(id)) continue;
            seen.add(id);
            const params = m.supported_parameters, context = num(m.top_provider?.context_length, m.context_length, m.max_context_length, m.context_window, m.inputTokenLimit, m.max_model_len, m.meta?.n_ctx, m.info?.contextLength);
            const reply = num(m.max_output_tokens, m.top_provider?.max_completion_tokens, m.max_completion_tokens, m.outputTokenLimit, m.info?.maxOutput);
            const tools = typeof m.capabilities?.tool_calling === 'boolean' ? m.capabilities.tool_calling : Array.isArray(params) && params.length ? params.includes('tools') : undefined;
            models.push({ id, name: String(m.name || m.displayName || m.display_name || id), ...(context ? { context } : {}), ...(reply ? { reply } : {}), ...(tools !== undefined ? { tools } : {}), ...(Array.isArray(m.reasoning_efforts) ? { efforts: m.reasoning_efforts.map(String).slice(0, 12) } : {}), ...(typeof m.subscription?.included === 'boolean' ? { sub: m.subscription.included } : {}) });
        }
        return { models, problem: '' };
    }
    throw new Error('Unknown.');
}
