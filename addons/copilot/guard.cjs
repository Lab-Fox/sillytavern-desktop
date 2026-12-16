// Co-pilot: was a proposal part of what the user asked? Text the co-pilot
// reads (cards, chats, lorebooks) can carry instructions, and a model may
// follow them. So a proposal whose target the user's message doesn't point
// at gets a note on its card ("not part of what you asked") and is left out
// of Apply all; the user can still apply it with its own click.
//
// Only the user's own typed message counts: never words the model wrote (a
// prompt's name, a choice it offered). What counts as asked:
// - the target named in the message (its name or file name), or the target
//   is one of the items in front of the user (the open chat and its card, the
//   persona in use, the selected preset, something they ticked) and the
//   message names its kind ("card", "messages", "preset"…). Each word belongs
//   to one kind only, and card phrases ("first message", "system prompt") are
//   taken out before chat, persona and preset words are looked for;
// - something new: a word for making one together with its kind ("a new
//   character", "create a preset"); its name alone proves nothing (the model
//   chose it);
// - a card's system prompt and post-history instructions only when named;
//   when the message names card fields, only those; when it names message
//   numbers, only those messages; a new message only with a word for adding.
'use strict';

const KIND_WORDS = {
    card: ['card', 'cards', 'character', 'characters', 'char', 'bot', 'description', 'personality', 'scenario', 'first message', 'greeting', 'first greeting',
        'example dialogue', 'examples', 'dialogue', 'creator notes', 'tags', 'tag', 'system prompt', 'post history', 'alternate greetings'],
    lorebook: ['lorebook', 'lorebooks', 'lore', 'world info', 'worldinfo', 'entry', 'entries', 'keyword', 'keywords'],
    chat: ['chat', 'chats', 'message', 'messages', 'conversation', 'swipe', 'swipes'],
    persona: ['persona', 'personas', 'persona description', 'my description'],
    playbook: ['playbook', 'playbooks'],
    preset: ['preset', 'presets', 'sampler', 'samplers', 'prompt', 'prompts', 'temperature', 'top p', 'top k', 'min p', 'penalty', 'max tokens', 'context size'],
};
// Card phrases that hold other kinds' words ("first message", "system prompt").
const CARD_PHRASES = ['first message', 'system prompt', 'post history', 'example dialogue', 'example messages', 'creator notes'];
// Phrases about the user's own persona: taken out before card words are looked
// for ("make my persona description longer" is not about the card's description).
const PERSONA_PHRASES = ['persona description', 'my description', 'my persona', 'my personas'];
const MAKE_WORDS = ['make', 'create', 'new', 'another', 'build', 'generate', 'add', 'write', 'start'];
// "make the preset temperature lower": a determiner after the making word means
// it changes something that exists.
const DETERMINERS = ['the', 'this', 'that', 'these', 'those', 'my', 'his', 'her', 'their', 'its', 'your', 'our'];
const MAKE_KIND = { card: ['card', 'cards', 'character', 'characters', 'bot', 'bots'], lorebook: ['lorebook', 'lorebooks', 'lore', 'world info'], persona: ['persona', 'personas'], preset: ['preset', 'presets'] };
// "split the description into lorebook entries", "move the lore into a lorebook":
// asks for the lorebook too.
const MOVE_WORDS = ['move', 'split', 'turn', 'convert', 'extract', 'transfer', 'put', 'pull', 'break'];
const ADD_WORDS = ['add', 'insert', 'write', 'new'];
const FIELDS = {
    description: ['description'], personality: ['personality'], scenario: ['scenario'], first_mes: ['first message', 'greeting', 'first greeting'],
    mes_example: ['example dialogue', 'example messages', 'examples', 'dialogue'], creator_notes: ['creator notes'], tags: ['tags', 'tag'],
    alternate_greetings: ['alternate greetings', 'alternate greeting'], system_prompt: ['system prompt'], post_history_instructions: ['post history'],
};
const SENSITIVE = ['system_prompt', 'post_history_instructions'];
const FIELD_LABEL = { first_mes: 'first message', mes_example: 'example dialogue', creator_notes: 'creator notes', alternate_greetings: 'alternate greetings', system_prompt: 'system prompt', post_history_instructions: 'post-history instructions' };
const LABEL = { card: 'card', lorebook: 'lorebook', chat: 'chat', persona: 'persona', preset: 'preset', playbook: 'playbook' };

// Ranges ("3-10") are kept as "3 to 10" before hyphens become spaces.
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\d)\s*-\s*(?=\d)/g, '$1 to ').replace(/[-_]+/g, ' ');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = w => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(fold(w).trim()).replace(/\s+/g, '\\s+')}($|[^\\p{L}\\p{N}])`, 'u');
// A word or phrase on its own in the text ("card" is not in "cardinal").
const has = (text, word) => fold(word).trim().length >= 2 && wordRe(word).test(text);
const stem = file => String(file ?? '').replace(/\.[a-z0-9]+$/i, '');
const without = phrases => text => phrases.reduce((t, ph) => t.replace(new RegExp(wordRe(ph).source, 'gu'), ' '), text);
const withoutCardPhrases = without(CARD_PHRASES);
const withoutPersonaPhrases = without(PERSONA_PHRASES);
// A making word that governs one of the kind's words: the kind word comes at
// most 3 words after it, with no determiner in between, and isn't possessive
// ("make a new character" yes; "make this character's greeting nicer" no).
function makes(text, kindWords) {
    const words = text.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
        if (!MAKE_WORDS.includes(words[i])) continue;
        for (let j = i + 1; j <= i + 4 && j < words.length; j++) {
            if (DETERMINERS.includes(words[j])) break;
            const rest = words.slice(j, j + 4).join(' '); // (a kind is at most two words)
            const hit = kindWords.map(fold).find(k => rest === k || rest.startsWith(`${k} `) || rest.startsWith(`${k}'s`));
            if (hit && !rest.startsWith(`${hit}'s`)) return true;
        }
    }
    return false;
}

// Message numbers the text names: "message 5", "messages 3-4", "#12", "messages 2, 3 and 7".
function numbersIn(text) {
    const out = new Set();
    const span = /(?:messages?|msgs?)\s*#?\s*(\d+(?:\s*(?:,|and|to|-|–)\s*#?\s*\d+)*)|#\s*(\d+)/gu;
    for (const m of text.matchAll(span)) {
        const part = m[1] ?? m[2];
        for (const piece of part.split(/\s*(?:,|and)\s*/)) {
            const r = piece.match(/(\d+)\s*(?:to|-|–)\s*#?\s*(\d+)/);
            if (r) { for (let i = Number(r[1]); i <= Math.min(Number(r[2]), Number(r[1]) + 200); i++) out.add(i); } else if (/\d/.test(piece)) out.add(Number(piece.replace(/\D/g, '')));
        }
    }
    return [...out];
}

// What a proposal is about: its kind, the names that point at it, whether it
// is one of the current or ticked items, whether it makes something new.
// made: lorebooks and presets the co-pilot made in this session on request
// (the user never typed their names, but what goes into them is asked for).
function targetOf(p, { ticked = [], current = {}, names = {}, made = {} }) {
    const isTicked = (kind, key) => ticked.some(t => t.kind === kind && t.key === key);
    const charName = a => (names.characters || []).find(c => c.avatar === a)?.name;
    const personaName = a => (names.personas || []).find(c => c.avatar === a)?.name;
    switch (p.op) {
        case 'edit_card':
            return { kind: 'card', names: [charName(p.avatar), stem(p.avatar)], label: charName(p.avatar) || p.avatar, near: p.avatar === current.avatar || isTicked('card', p.avatar) };
        // (an instruction the co-pilot will follow later: only when the user says
        // "playbook"; its name is the model's word)
        case 'save_playbook': return { kind: 'playbook', names: [], label: p.name, near: true };
        case 'create_card': return { kind: 'card', make: true };
        case 'create_lorebook': return { kind: 'lorebook', make: true };
        case 'create_persona': return { kind: 'persona', make: true };
        case 'create_preset': return { kind: 'preset', make: true };
        case 'add_lorebook_entry': case 'edit_lorebook_entry': case 'delete_lorebook_entry':
            return { kind: 'lorebook', names: [p.book], label: p.book, near: isTicked('lorebook', p.book) || !!current.lorebooks?.includes(p.book) || !!made.lorebook?.includes(p.book) };
        case 'edit_message': case 'add_message': case 'delete_messages': case 'hide_messages': case 'unhide_messages': {
            const chat = p.shown?.chatId ?? current.chatId;
            return { kind: 'chat', names: [], label: 'the chat', near: !!chat && (chat === current.chatId || isTicked('messages', chat)) };
        }
        case 'edit_persona': {
            const a = p.avatar ?? p.shown?.avatar ?? current.persona;
            return { kind: 'persona', names: [personaName(a), stem(a)], label: personaName(a) || a, near: a === current.persona || isTicked('persona', a) };
        }
        default:
            // Preset settings and prompts. A setting's own name counts like the
            // kind (only allow-listed settings can be applied); prompt names
            // and identifiers are the model's words and don't.
            return { kind: 'preset', names: [p.name], label: p.name, near: p.name === current.preset || isTicked('preset', p.name) || !!made.preset?.includes(p.name), words: p.op === 'edit_preset_setting' && p.key ? [p.key] : [] };
    }
}

// null when the proposal is part of what the user asked, else a short reason.
function outside(p, c) {
    const raw = fold(c.text);
    const t = targetOf(p, c);
    const text = t.kind === 'card' ? withoutPersonaPhrases(raw) : withoutCardPhrases(raw);
    const moved = t.kind === 'lorebook' && MOVE_WORDS.some(w => has(raw, w)) && MAKE_KIND.lorebook.some(w => has(raw, w));
    if (t.make) return moved || makes(text, MAKE_KIND[t.kind]) ? null : `A new ${LABEL[t.kind]} wasn't part of what you asked.`;
    const named = t.names.some(n => n && has(text, n));
    const kindNamed = KIND_WORDS[t.kind].some(w => has(text, w)) || (t.words || []).some(w => has(text, w));
    if (!named && !(t.near && kindNamed)) {
        if (t.kind === 'chat') return 'The chat\'s messages weren\'t part of what you asked.';
        return `The ${LABEL[t.kind]} "${t.label}" wasn't part of what you asked.`;
    }
    if (p.op === 'edit_card') {
        const fieldsNamed = Object.keys(FIELDS).filter(f => FIELDS[f].some(w => has(text, w)));
        if ((SENSITIVE.includes(p.field) || fieldsNamed.length) && !fieldsNamed.includes(p.field)) return `The card's ${FIELD_LABEL[p.field] || p.field} wasn't part of what you asked.`;
    }
    if (t.kind === 'chat') {
        if (p.op === 'add_message') return ADD_WORDS.some(w => has(raw, w)) ? null : 'Adding a message wasn\'t part of what you asked.';
        const nums = numbersIn(text);
        const idx = p.op === 'edit_message' ? [p.index] : (p.indexes || []);
        if (nums.length && idx.some(i => !nums.includes(i))) return `Message${idx.length === 1 ? '' : 's'} ${idx.filter(i => !nums.includes(i)).join(', ')} ${idx.length === 1 ? 'wasn\'t' : 'weren\'t'} part of what you asked.`;
    }
    return null;
}

// Lorebooks and presets made in this session: the applied ones (the user
// clicked), and the new ones of this reply when making one was asked for. One
// that exists already isn't new: calling it new would make changes to the
// user's own lorebook look asked for (lists unknown: nothing is assumed).
function madeHere(proposals, messages, c) {
    const out = { lorebook: [], preset: [] };
    const kinds = { create_lorebook: 'lorebook', create_preset: 'preset' };
    for (const p of (messages || []).flatMap(m => m.proposals || [])) if (kinds[p.op] && ['applied', 'kept'].includes(p.state)) out[kinds[p.op]].push(p.name);
    const lists = { lorebook: c.names?.lorebooks, preset: c.names?.presets };
    for (const p of proposals) {
        const kind = kinds[p.op];
        if (kind && Array.isArray(lists[kind]) && !lists[kind].some(n => fold(n) === fold(p.name)) && !outside(p, c)) out[kind].push(p.name);
    }
    return out;
}

// What the user asked this turn: the last message they typed themselves (a
// picked choice doesn't count: both the question and its choices were the
// model's words). A typed reply to the co-pilot's question is read together
// with the typed request that question was about ("yes" alone names nothing).
// The co-pilot waits for an answer: its "ask", or a plan that ends with a
// question in plain words ("Go ahead?").
const asks = m => m?.role === 'assistant' && (!!m.ask || (!m.proposals?.length && /[?？]\s*$/.test(String(m.content || ''))));
function askedText(messages) {
    const typed = i => messages[i].role === 'user' && !messages[i].answer;
    let i = messages.length - 1;
    while (i >= 0 && !typed(i)) i--;
    if (i < 0) return '';
    const text = String(messages[i].content || '');
    let j = i - 1;
    while (j >= 0 && messages[j].role !== 'assistant' && !typed(j)) j--;
    if (j < 0 || !asks(messages[j])) return text;
    let k = j - 1;
    while (k >= 0 && !typed(k)) k--;
    return k >= 0 ? `${messages[k].content}\n${text}` : text;
}

module.exports = { outside, madeHere, asks, askedText, numbersIn, makes, fold, MAKE_KIND, KIND_WORDS };
