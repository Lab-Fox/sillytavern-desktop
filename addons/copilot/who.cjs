// Co-pilot: which AI answers here and which one writes in the chat (Batch 82), so it can compare them when the user asks why a reply
// of the chat is bad. A router (OpenRouter, NanoGPT) hands each request on to a provider of its own choice: that one is named when it
// is known (the router said so with an answer, or the user fixed it), and else it is said that it isn't known.
'use strict';
const ROUTERS = { openrouter: 'OpenRouter', nanogpt: 'NanoGPT', electronhub: 'Electron Hub', aimlapi: 'AI/ML API', pollinations: 'Pollinations' };
const clean = (v, most = 80) => String(v ?? '').replace(/[<>\s]+/g, ' ').trim().slice(0, most);

// x: { api, model, url, via: { asks: [names], others } , by }
function provider(x) {
    const router = ROUTERS[x.api]; if (!router) return '';
    const asks = (x.via?.asks || []).map(a => clean(a, 40)).filter(Boolean).slice(0, 8);
    if (x.by) return `the provider behind it was ${clean(x.by, 40)} for the last answer`;
    if (asks.length) return `${router} is asked for the provider ${asks.join(' or ')}${x.via.others ? ', and may take another one' : ''}`;
    return `${router} picks the provider behind it, and which one it was isn't known`;
}
// Where a custom address leads, without telling anything about the user's home network.
function place(x, isLocal) {
    if (!x.url) return clean(x.api, 40);
    if (isLocal(x.url)) return 'a program on the user\'s own PC or network';
    let host = ''; try { host = new URL(x.url).host; } catch { /* not an address */ }
    return host ? `${x.api === 'custom' ? '' : `${clean(x.api, 40)} through `}${clean(host)}` : clean(x.api, 40);
}
// "z-ai/glm-5.4:thinking" and "GLM-5.4" are one model in two forms.
const parts = m => { const [id, ...form] = String(m || '').toLowerCase().split('/').at(-1).split(':'); return { id: id.replace(/[\s_]+/g, '-'), form: form.join(':') }; };
function compare(mine, chat) {
    if (!mine.model || !chat.model) return '';
    const a = parts(mine.model), b = parts(chat.model), here = mine.api === chat.api && (mine.url || '') === (chat.url || '');
    if (a.id !== b.id) return 'another model than the chat\'s AI';
    if (a.form !== b.form) return `the same model as the chat's AI in another form (the chat's: ${clean(chat.model)})`;
    const apart = mine.by && chat.by && mine.by !== chat.by;
    return `the same model as the chat's AI${here ? apart ? ', at the same service but from another provider' : ', at the same service' : ', but at another service'}`;
}
// One part of the <now> line. mine: the connection that answers here; chat: the chat's ({ api, model, url, via, by } or null).
function tell(mine, chat, isLocal) {
    if (!mine?.model) return '';
    if (!mine.own && !mine.id) return 'you yourself run on the chat\'s AI';
    const how = mine.own ? 'a connection only you use' : `Connection Profile ${clean(mine.name)}`, same = chat ? compare(mine, chat) : '';
    return [`you yourself run on: model ${clean(mine.model)} at ${place(mine, isLocal)}, through ${how}`, provider(mine), same && `it is ${same}`].filter(Boolean).join(', ');
}
module.exports = { ROUTERS, provider, place, compare, tell };
