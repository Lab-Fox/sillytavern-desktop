// What the AI really gets (Batch 40), without a page: used by page/sent.js (put into the page by pagekit.js), which
// listens while SillyTavern puts a prompt together, and by the unit tests.
//
//   take()     SillyTavern's own messages, before anything is joined, each made of pieces that know where they come from
//   squash()   "Squash system messages", as ChatCompletion.squashSystemMessages() does it
//   process()  Prompt Post-Processing, as src/prompt-converters.js does it on the server
//   meter()    what fills the context
//
// A message: { role, name, parts: [{ piece, text, pre, sep, was }], tools }. Its text is sep + pre + text of all parts.
// A piece:   { id, kind, name, tokens, mes, from: messages from the end, depth and order of what was put into the chat }. kind: prompt, card, persona, lore, chat, note, ext, help
// Tests compare the result with SillyTavern's own code and with what a stand-in service receives.

import { Tx } from './say.js';
export const PLACEHOLDER = '[Start a new chat]';
// The kinds of post-processing: [value, value with tools, name, what it does in a line]
export const KINDS = [
    ['', '', Tx('None'), Tx('Everything goes out as it is.')],
    ['merge', 'merge_tools', Tx('Merge'), Tx('Neighbours with the same speaker become one message.')],
    ['semi', 'semi_tools', Tx('Semi-strict'), Tx('Only the beginning stays System. Later System texts go out as User.')],
    ['strict', 'strict_tools', Tx('Strict'), Tx('Like Semi-strict, and after System you always speak first.')],
    ['single', 'single', Tx('Single message'), Tx('Everything becomes one message from you.')],
];
export const kindOf = value => KINDS.find(k => k[0] === value || k[1] === value || (value === 'claude' && k[0] === 'merge')) || KINDS[0];

const CARD = { charDescription: Tx('Character'), charPersonality: Tx('Personality'), scenario: Tx('Scenario') };
const HELP = { newMainChat: Tx('Start of the chat'), newChat: Tx('Start of an example'), groupNudge: Tx('Whose turn it is'), continueNudge: Tx('Continue'), impersonate: Tx('Write for me'), quietPrompt: Tx('Question of an extension'), bias: Tx('Start of the reply'), emptyUserMessageReplacement: Tx('Instead of an empty message'), continuePrefill: Tx('Start of the reply'), enhanceDefinitions: Tx('More detail') };
// SillyTavern's names for what extensions put in
const KEYS = [[/^customDepthWI/i, 'lore', Tx('Lorebook')], [/^2_floating_prompt$|^authorsNote$/, 'note', Tx("Author's note")], [/^PERSONA_DESCRIPTION$/, 'persona', Tx('You')], [/^DEPTH_PROMPT/, 'card', Tx("Character's note")], [/^1_memory$|^summary$/, 'note', Tx('Summary')], [/^3_vectors$|^vectorsMemory$|^4_vectors_data_bank$|^vectorsDataBank$|^chromadb$|^smartContext$/, 'ext', Tx('Vector Storage')]];
export function namedKey(key) {
    const s = String(key || ''), hit = KEYS.find(k => k[0].test(s));
    return hit ? { kind: hit[1], name: hit[2] } : { kind: 'ext', name: s.replace(/^[\d_]+/, '').replace(/[_-]+/g, ' ').trim() || Tx('Extension') };
}
const ROLES = ['system', 'user', 'assistant'];
const words = c => (Array.isArray(c) ? c.map(x => (x?.type === 'text' ? String(x.text ?? '') : `[${String(x?.type || 'file').replace(/_url$/, '')}]`)).join('\n\n') : String(c ?? ''));
export const textOf = m => m.parts.map((p, i) => (i ? p.sep || '' : '') + (p.pre || '') + p.text).join('');
const part = (piece, text, was, sep = '') => ({ piece, text, pre: '', sep, was });

// ---- Which prompts and texts of extensions stand in the chat, by depth, the newest first ----
// prompts: as SillyTavern prepared them { identifier, content, role, injection_position, injection_depth, injection_order }
// ext: { key: { value, position, depth, role } }, own: fills in macros. The same steps as populationInjectionPrompts().
export function inChat(prompts, ext, own = s => s) {
    const at = new Map(), add = (d, x) => { if (!at.has(d)) at.set(d, []); at.get(d).push(x); };
    for (const p of prompts) if (Number(p.injection_position) === 1 && p.content) add(Number(p.injection_depth ?? 4), { p });
    const keys = Object.keys(ext || {}).sort().filter(k => Number(ext[k]?.position) === 1 && String(ext[k]?.value || '').trim());
    for (const k of keys) add(Number(ext[k].depth ?? 0), { k });
    const out = new Map();
    for (const [depth, list] of at) {
        const orders = new Map([[100, []]]);
        for (const x of list) if (x.p) { const o = Number(x.p.injection_order ?? 100); if (!orders.has(o)) orders.set(o, []); orders.get(o).push(x.p); }
        const messages = [];
        for (const o of [...orders.keys()].sort((a, b) => b - a)) for (const [n, role] of ROLES.entries()) {
            const mine = orders.get(o).filter(p => p.role === role).map(p => ({ id: p.identifier, prompt: true, text: String(p.content) }));
            if (o === 100) for (const x of list) if (x.k && Number(ext[x.k].role ?? 0) === n) mine.push({ id: x.k, prompt: false, text: own(String(ext[x.k].value).trim()) });
            if (mine.length) messages.push({ role, order: o, depth, texts: mine });
        }
        if (messages.length) out.set(depth, messages);
    }
    return out;
}
// The parts of one message SillyTavern joined with line breaks. What can't be told apart stays together.
function apart(content, texts, make, was) {
    const out = [];
    let rest = content;
    for (const t of texts) {
        // (SillyTavern puts one line break between them; empty lines at the end of one or the start of the next stay)
        const s = t.text.trim(), sep = out.length ? /^\s*/.exec(rest)[0] : '';
        if (!s) continue;
        if (rest.startsWith(sep + s) && (sep.includes('\n') || !out.length)) { out.push(part(make(t), s, was, sep)); rest = rest.slice(sep.length + s.length); continue; }
        // (an extension's text that asked not to be there this time)
        if (!t.prompt) continue;
        return [part(texts.length === 1 ? make(texts[0]) : { id: '', kind: 'prompt', name: Tx('In the chat'), several: texts.map(x => make(x).name) }, content, was)];
    }
    if (rest.trim() || (rest && !out.length)) { if (!out.length) return [part({ id: '', kind: 'ext', name: Tx('In the chat') }, content, was)]; out.push(part({ id: '', kind: 'ext', name: Tx('An extension') }, rest.replace(/^\n/, ''), was, rest.startsWith('\n') ? '\n' : '')); } else if (rest) out.at(-1).text += rest;
    return out;
}

// ---- SillyTavern's messages as pieces ----
// flat: [{ top, id, role, name, content, tokens, tools }] in SillyTavern's order; top: the entry of the prompt list it belongs to
// run: { prompts, chat: Map of number -> { inserted } }, chat: SillyTavern's chat, names: entry -> { name, marker }
export function take({ flat, run, ext = {}, own, chat = [], names = new Map(), lore = null }) {
    const spots = inChat(run?.prompts || [], ext, own), known = id => names.get(id)?.name || '';
    const makeText = t => (t.prompt ? { id: t.id, kind: HELP[t.id] ? 'help' : CARD[t.id] ? 'card' : /^worldInfo/.test(t.id) ? 'lore' : t.id === 'personaDescription' ? 'persona' : 'prompt', name: known(t.id) || CARD[t.id] || Tx('Prompt'), at: 'chat' } : { id: t.id, ...namedKey(t.id), at: 'chat' });
    // The chat from its end: which messages are SillyTavern's own, which were put in, and how deep
    const inside = flat.filter(m => m.top === 'chatHistory' && /^(toolCall-)?chatHistory-\d+$/.test(m.id)), visible = [];
    for (let i = chat.length - 1; i >= 0; i--) if (chat[i] && !chat[i].is_system) visible.push(i);
    const place = new Map(); let depth = 0, left = null;
    for (const n of [...(run?.chat?.keys() || [])].sort((a, b) => b - a)) {
        if (run.chat.get(n).inserted) { if (!left) left = [...(spots.get(depth) || [])]; place.set(n, { depth, spot: left.shift() || null }); }
        else { place.set(n, { mes: visible[depth] ?? -1, depth }); depth++; left = null; }
    }
    // (deeper than the chat is long: all at its beginning)
    const deeper = [...spots.keys()].filter(d => d > depth).sort((a, b) => a - b).flatMap(d => spots.get(d));
    for (const n of [...place.keys()].sort((a, b) => b - a)) { const p = place.get(n); if (!('mes' in p) && !p.spot) p.spot = deeper.shift() || null; }
    const out = [];
    for (const m of flat) {
        if (!m.content && !m.tools) continue;
        const text = words(m.content), role = m.role || 'system', tokens = Number(m.tokens) || 0;
        let parts;
        const n = inside.includes(m) ? Number(/\d+$/.exec(m.id)[0]) : 0, p = n ? place.get(n) : null;
        if (p && !('mes' in p)) parts = p.spot && p.spot.role === role ? apart(text, p.spot.texts, makeText, role) : [part({ id: '', kind: 'ext', name: Tx('In the chat') }, text, role)];
        else {
            const top = m.top, id = m.id, ofMain = top === 'main' && id !== 'main' ? namedKey(id) : null;
            const piece = p ? { id, kind: 'chat', name: chat[p.mes]?.name || (role === 'user' ? Tx('You') : 'AI'), mes: p.mes, from: p.depth }
                : HELP[id] ? { id, kind: 'help', name: HELP[id] } : top === 'chatHistory' ? { id, kind: 'chat', name: role === 'tool' ? Tx('Tool') : Tx('Chat'), mes: -1 }
                : top === 'dialogueExamples' ? { id: top, kind: 'card', name: Tx('Example chats') } : /^worldInfo/.test(top) ? { id: top, kind: 'lore', name: known(top) || Tx('Lorebooks'), entries: lore?.[top] || [] }
                : CARD[top] ? { id: top, kind: 'card', name: known(top) || CARD[top] } : top === 'personaDescription' ? { id: top, kind: 'persona', name: known(top) || Tx('You') }
                : ofMain ? { id, ...ofMain } : HELP[top] ? { id: top, kind: 'help', name: HELP[top] } : { id: top, kind: 'prompt', name: known(top) || Tx('Prompt') };
            parts = [part(piece, text, role)];
        }
        // (one count for several pieces: shared out by their length)
        const all = parts.reduce((s, x) => s + x.text.length, 0) || 1;
        for (const x of parts) x.piece = { ...x.piece, role, tokens: Math.round(tokens * x.text.length / all), ...(p && !('mes' in p) ? { depth: p.depth, order: p.spot?.order ?? 100 } : {}) };
        out.push({ role, name: m.name || '', id: m.id, parts, tools: !!m.tools, tokens });
    }
    return out;
}

// ---- Squash system messages (the setting of the preset) ----
export function squash(messages) {
    const can = m => !['newMainChat', 'newChat', 'groupNudge'].includes(m.id) && m.role === 'system' && !m.name, out = [];
    let last = null;
    for (const m of messages) {
        if (m.role === 'system' && !textOf(m)) continue;
        if (can(m) && last && can(last)) { last.parts.push(...m.parts.map((p, i) => (i ? p : { ...p, sep: '\n' }))); last.tokens += m.tokens; continue; }
        last = { ...m, parts: m.parts.map(p => ({ ...p })) }; out.push(last);
    }
    return out;
}

// ---- Prompt Post-Processing ----
function merge(list, names, { strict = false, placeholders = false, single = false, tools = false } = {}) {
    const messages = list.map(m => ({ ...m, parts: m.parts.map(p => ({ ...p })) })), out = [], say = (m, who) => { m.parts[0].pre = `${who}: ${m.parts[0].pre || ''}`; };
    const begins = (m, who) => textOf(m).startsWith(`${who}: `), groupName = m => (names.groupNames || []).some(n => begins(m, n));
    for (const m of messages) {
        if (!m.parts.length) m.parts.push(part({ id: '', kind: 'help', name: '', tokens: 0 }, '', m.role));
        if (m.role === 'system' && m.name === 'example_assistant' && names.charName && !begins(m, names.charName) && !groupName(m)) say(m, names.charName);
        if (m.role === 'system' && m.name === 'example_user' && names.userName && !begins(m, names.userName)) say(m, names.userName);
        if (m.name && m.role !== 'system' && !begins(m, m.name)) say(m, m.name);
        if (m.role === 'tool' && !tools) m.role = 'user';
        if (single) {
            if (m.role === 'assistant' && names.charName && !begins(m, names.charName) && !groupName(m)) say(m, names.charName);
            if (m.role === 'user' && names.userName && !begins(m, names.userName)) say(m, names.userName);
            m.role = 'user';
        }
        m.name = ''; if (!tools) m.tools = false;
    }
    for (const m of messages) {
        const last = out.at(-1);
        if (last && last.role === m.role && textOf(m) && m.role !== 'tool') { last.parts.push(...m.parts.map((p, i) => (i ? p : { ...p, sep: '\n\n' }))); last.tokens += m.tokens; } else out.push(m);
    }
    const helper = () => ({ role: 'user', name: '', id: 'placeholder', tokens: 6, tools: false, parts: [part({ id: 'placeholder', kind: 'help', name: Tx('Added by SillyTavern'), role: 'user', tokens: 6 }, PLACEHOLDER, 'user')] });
    if (!out.length) out.unshift(helper());
    if (!strict) return out;
    out.forEach((m, i) => { if (i > 0 && m.role === 'system') m.role = 'user'; });
    if (placeholders) {
        if (out[0].role === 'system' && (out.length === 1 || out[1].role !== 'user')) out.splice(1, 0, helper());
        else if (out[0].role !== 'system' && out[0].role !== 'user') out.unshift(helper());
    }
    return merge(out, names, { tools });
}
export function process(messages, type, names = {}) {
    const [value, withTools] = kindOf(type), tools = value !== 'single' && value !== '' && type === withTools;
    if (!value) return messages;
    if (value === 'single') return merge(messages, names, { strict: true, single: true });
    return merge(messages, names, { strict: value !== 'merge', placeholders: value === 'strict', tools });
}
// Both steps, for the settings as they are or as somebody only looks at them
export const finish = (messages, { squashed = false, type = '', names = {} } = {}) => process(squashed ? squash(messages) : messages, type, names);
// A piece that goes out as somebody else's words
// The names SillyTavern's server changes on the way (convertGooglePrompt, convertClaudeMessages); every other service gets them as they are.
// roles: of the messages in order. '' when nothing changes.
export function renamed(source, useSystem, roles) {
    const google = source === 'makersuite' || source === 'vertexai';
    if (!google && source !== 'claude') return '';
    const first = roles.findIndex(r => r !== 'system'), late = roles.some((r, i) => r === 'system' && (!useSystem || (first >= 0 && i > first)));
    return [google && roles.includes('assistant') && Tx('Gemini calls the Assistant "model".'), late && (google ? (useSystem ? Tx('Gemini gets System messages after the first ones as User.') : Tx('Gemini gets System messages as User.')) : (useSystem ? Tx('Claude gets System messages after the first ones as User.') : Tx('Claude gets System messages as User.')))].filter(Boolean).join(' ');
}
export const turned = (message, p) => p.was !== message.role && !(p.was === 'tool');

// ---- What an extension changed at the very end ----
// messages: ours, real: [{ role, content }] as SillyTavern sent them. The same text: ours. Between two that are the same, what
// was changed is taken for what stood there, with its new text; what is only in one of them came new, or was taken out.
export function asReal(messages, real) {
    const ours = messages.map(textOf), sent = real.map(r => words(r.content)), out = [];
    let at = 0, from = 0, changed = 0, gone = 0;
    const size = s => Math.round(s.length / 3.35), role = r => r.role || 'system', tidy = s => s.replace(/\s+/g, ' ').trim();
    const between = (to, upto) => {
        const mine = messages.slice(at, to), fits = mine.length === upto - from;
        for (let k = from; k < upto; k++) {
            const r = real[k], text = sent[k], m = fits && mine[k - from].role === role(r) ? mine[k - from] : null, same = m && tidy(textOf(m)) === tidy(text);
            // (only double spaces and the like were put right: nothing to tell anybody)
            if (!same) changed++;
            const piece = m?.parts.length === 1 ? { ...m.parts[0].piece, ...(!same && { tokens: size(text), changed: true }) } : { id: '', kind: 'ext', name: m ? Tx('Changed by an extension') : Tx('From an extension'), role: role(r), tokens: size(text) };
            out.push({ role: role(r), name: r.name || '', id: '', tokens: size(text), tools: !!r.tool_calls, parts: [part(piece, text, role(r))] });
        }
        if (!fits) gone += mine.length;
    };
    for (let k = 0; k < real.length; k++) {
        let i = at; while (i < messages.length && !(messages[i].role === role(real[k]) && ours[i] === sent[k])) i++;
        if (i === messages.length) continue;
        between(i, k); out.push(messages[i]); at = i + 1; from = k + 1;
    }
    between(messages.length, real.length);
    return { messages: out, changed, gone };
}

// ---- The meter ----
export const GROUPS = [['chat', Tx('Chat')], ['prompt', Tx('Prompts of the preset')], ['card', Tx('Character and you')], ['lore', Tx('Lorebooks')], ['ext', Tx('Notes and extensions')]];
const GROUP = { chat: 'chat', prompt: 'prompt', help: 'prompt', card: 'card', persona: 'card', lore: 'lore', note: 'ext', ext: 'ext' };
export const groupOf = piece => GROUP[piece?.kind] || 'ext';
// max: the size of the context, reply: what is kept free for the reply, chat: SillyTavern's chat
export function meter(messages, { max = 0, reply = 0, chat = [] } = {}) {
    const sums = Object.fromEntries(GROUPS.map(g => [g[0], 0])), biggest = new Map(), sent = [], mine = [];
    for (const m of messages) for (const { piece } of m.parts) {
        sums[groupOf(piece)] += piece.tokens;
        if (piece.kind === 'chat') { if (piece.mes >= 0) sent.push(piece.mes); mine.push(piece.tokens); }
        else if (piece.kind === 'prompt') { const b = biggest.get(piece.id) || { id: piece.id, name: piece.name, tokens: 0 }; b.tokens += piece.tokens; biggest.set(piece.id, b); }
    }
    const used = Object.values(sums).reduce((a, b) => a + b, 0), full = used + reply, visible = chat.map((m, i) => (m && !m.is_system ? i : -1)).filter(i => i >= 0), first = sent.length ? Math.min(...sent) : -1;
    const recent = mine.slice(-20), one = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0, free = Math.max(0, max - full);
    return {
        used, max, reply, free, sums, pct: max > 0 ? Math.min(100, Math.round(full / max * 100)) : 0,
        first, last: sent.length ? Math.max(...sent) : -1, count: sent.length, hidden: chat.filter(m => m?.is_system).length,
        // (left out because there was no room for them)
        cut: first < 0 ? 0 : visible.filter(i => i < first).length,
        more: one > 0 ? Math.floor(free / one) : 0, biggest: [...biggest.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 3),
    };
}
export const round = n => (n < 1000 ? String(Math.round(n)) : n < 10000 ? `${(Math.round(n / 100) / 10).toFixed(1)}k` : `${Math.round(n / 1000)}k`);

// ---- A small part of it, for a picture: a few messages that show what a setting does ----
// The beginning, something of the chat, what was put into it, and the end. The same messages before and after.
export function sample(messages, most = 7) {
    if (messages.length <= most) return messages;
    const isChat = m => m.parts.some(p => p.piece.kind === 'chat'), from = messages.findIndex(isChat), pick = new Set(), last = messages.length - 1;
    if (from < 0) return messages.slice(0, most);
    for (let i = 0; i < Math.min(2, from); i++) pick.add(i);
    // (a System text or two that stand behind the beginning say most)
    const late = messages.map((m, i) => i).filter(i => i > from && messages[i].role === 'system').slice(-2);
    for (const i of late) { pick.add(i); if (i > from) pick.add(i - 1); }
    for (let i = last; i > from && pick.size < most; i--) pick.add(i);
    return [...pick].sort((a, b) => a - b).slice(-most).map(i => messages[i]);
}
// Made up, while no chat is open
export function example() {
    const m = (role, name, text, kind, more = {}) => ({ role, name: '', id: '', tokens: 20, tools: false, parts: [part({ id: '', kind, name, role, tokens: 20 }, text, role)], ...more });
    return [m('system', Tx('Main prompt'), Tx('Write the next reply.'), 'prompt'), m('system', Tx('Character'), Tx('She keeps the lighthouse.'), 'card'), m('assistant', Tx('First message'), Tx('"You came."'), 'chat'), m('user', Tx('Your message'), Tx('I nod.'), 'chat'), m('system', Tx('Note in the chat'), Tx('It is raining.'), 'note'), m('assistant', Tx('Last reply'), Tx('"Then let us go."'), 'chat'), m('user', Tx('Your message'), Tx('I take the lamp.'), 'chat'), m('system', Tx('After the chat'), Tx('Stay in character.'), 'prompt')];
}
