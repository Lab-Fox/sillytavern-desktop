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

// The words per language: guard-words.cjs.
const W = require('./guard-words.cjs');
const { KIND_WORDS, FIELDS, MAKE_KIND, MOVE_WORDS, ADD_WORDS } = W;
const SENSITIVE = ['system_prompt', 'post_history_instructions'];
const FIELD_LABEL = { first_mes: 'first message', mes_example: 'example dialogue', creator_notes: 'creator notes', alternate_greetings: 'alternate greetings', system_prompt: 'system prompt', post_history_instructions: 'post-history instructions', character_note: 'Character\'s Note', character_note_depth: 'Character\'s Note', character_note_role: 'Character\'s Note', lorebook: 'linked lorebook' };
const LABEL = { card: 'card', lorebook: 'lorebook', chat: 'chat', persona: 'persona', preset: 'preset', playbook: 'playbook' };

// Ranges ("3-10") are kept as "3 to 10" before hyphens become spaces. Full-width
// letters and digits become plain ones, accents go.
const fold = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/(\d)\s*-\s*(?=\d)/g, '$1 to ').replace(/[-_]+/g, ' ');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
const made = new Map(); // the words' patterns, made once
function wordRe(word) {
    let re = made.get(word);
    if (!re) {
        const ends = word.endsWith('~'), w = escape(fold(ends ? word.slice(0, -1) : word).trim()).replace(/\s+/g, '\\s+');
        // A word on its own ("card" is not in "cardinal"); inside the text where words have no spaces.
        re = CJK.test(word) ? new RegExp(w, 'u') : new RegExp(`(^|[^\\p{L}\\p{N}])${w}${ends ? '(?:nya|ku|mu)?' : ''}($|[^\\p{L}\\p{N}])`, 'u');
        if (made.size > 2000) made.clear();
        made.set(word, re);
    }
    return re;
}
const has = (text, word) => fold(word).trim().length >= (CJK.test(word) ? 1 : 2) && wordRe(word).test(text);
const stem = file => String(file ?? '').replace(/\.[a-z0-9]+$/i, '');
const without = phrases => text => phrases.reduce((t, ph) => t.replace(new RegExp(wordRe(ph).source, 'gu'), ' '), text);
const withoutCardPhrases = without(W.CARD_PHRASES);
const withoutPersonaPhrases = without(W.PERSONA_PHRASES);
// A making word that governs one of the kind's words: the kind word comes at
// most 3 words after it, with no determiner or preposition in between, and
// isn't possessive ("make a new character" yes; "make this character's
// greeting nicer", "add an entry to lorebook X" no).
function makes(text, kindWords) {
    const words = text.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
    const kinds = kindWords.map(fold);
    for (let i = 0; i < words.length; i++) {
        if (!W.MAKE_WORDS.includes(words[i])) continue;
        if (words[i] === 'buat' && i > 0 && !W.LEAD.includes(words[i - 1])) continue;
        for (let j = i + 1; j <= i + 4 && j < words.length; j++) {
            if (W.STOPS.includes(words[j])) break;
            const rest = words.slice(j, j + 4).join(' '); // (a kind is at most two words)
            const hit = kinds.find(k => rest === k || rest.startsWith(`${k} `) || rest.startsWith(`${k}'s`));
            if (!hit || rest.startsWith(`${hit}'s`)) continue;
            // ("buat kartu ini …": this card)
            if (W.AFTER.includes(words[j + hit.split(' ').length])) break;
            return true;
        }
    }
    return false;
}
const cjkMakes = Object.fromEntries(Object.entries(W.CJK_KIND).map(([kind, by]) => [kind, Object.entries(by).flatMap(([lang, k]) => W.CJK_MAKE[lang](k.replace(/ /g, ' ?')).map(re => new RegExp(fold(re), 'u')))]));
// Does the (folded) text ask to make a card, a lorebook, a persona or a preset?
const makesA = (text, kind) => Object.hasOwn(MAKE_KIND, kind) && (makes(text, MAKE_KIND[kind]) || (CJK.test(text) && cjkMakes[kind].some(re => re.test(text))));

// The (folded) text in plain words: names that hold another kind's word,
// verbs that look like a thing, and "the last 3 messages" as numbers.
// count: how many messages the open chat has (unknown: no limit from "last").
const rules = { verbs: W.VERBS, first: W.FIRST, last: W.LAST, nth: W.NTH };
for (const k of Object.keys(rules)) rules[k] = rules[k].map(re => new RegExp(fold(re), 'gu'));
const wholeCard = new RegExp(W.WHOLE_CARD, 'u');
const renames = W.RENAME.map(([re, to]) => [new RegExp(fold(re), 'gu'), to]);
function plain(text, count = 0) {
    let t = text;
    for (const [re, to] of renames) t = t.replace(re, to);
    for (const re of rules.verbs) t = t.replace(re, ' ');
    for (const re of rules.first) t = t.replace(re, (m, n) => ` messages 0 to ${n} `);
    for (const re of rules.last) t = t.replace(re, (m, n) => (count ? ` messages ${Math.max(0, count - Number(n))} to ${count - 1} ` : ' messages '));
    for (const re of rules.nth) t = t.replace(re, (m, n) => ` messages ${Math.max(0, Number(n) - 1)} and ${n} `);
    return t;
}

// Message numbers the text names: "message 5", "messages 3-4", "#12", "messages 2, 3 and 7".
// (the text is folded, so these words are too)
const MESSAGE = ['messages?', 'msgs?', 'pesan', 'メッセージ', '메시지', '消息', '訊息', '讯息'].map(fold).join('|');
function numbersIn(text) {
    const out = new Set();
    const span = new RegExp(`(?:${MESSAGE})\\s*(?:ke\\s*)?#?\\s*(\\d+(?:\\s*(?:,|、|and|to|dan|sampai|hingga|と|から|과|와|부터|和|到|至|-|–|~|〜)\\s*#?\\s*\\d+)*)|#\\s*(\\d+)|(\\d+)\\s*(?:번|番)\\s*(?:の\\s*)?(?:${MESSAGE})`, 'gu');
    for (const m of text.matchAll(span)) {
        const part = m[1] ?? m[2] ?? m[3];
        for (const piece of part.split(/\s*(?:,|、|and|dan|と|과|와|和)\s*/)) {
            const r = piece.match(/(\d+)\s*(?:to|sampai|hingga|から|부터|到|至|-|–|~|〜)\s*#?\s*(\d+)/);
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
    const raw = plain(fold(c.text), c.current?.messageCount);
    const t = targetOf(p, c);
    const text = t.kind === 'card' ? withoutPersonaPhrases(raw) : withoutCardPhrases(raw);
    const moved = t.kind === 'lorebook' && MOVE_WORDS.some(w => has(raw, w)) && [...MAKE_KIND.lorebook, ...FIELDS.lorebook].some(w => has(raw, w));
    if (t.make) return moved || makesA(text, t.kind) ? null : `A new ${LABEL[t.kind]} wasn't part of what you asked.`;
    const named = t.names.some(n => n && has(text, n));
    const kindNamed = KIND_WORDS[t.kind].some(w => has(text, w)) || (t.words || []).some(w => has(text, w));
    if (!named && !(t.near && kindNamed)) {
        if (t.kind === 'chat') return 'The chat\'s messages weren\'t part of what you asked.';
        return `The ${LABEL[t.kind]} "${t.label}" wasn't part of what you asked.`;
    }
    if (p.op === 'edit_card') {
        const named5 = f => FIELDS[f].some(w => has(text, w));
        // Linking a lorebook, or the Character's Note: only when named. (A lorebook in the
        // message doesn't narrow the rest: "move lore from this card into a lorebook".)
        if (p.field === 'lorebook') return named5('lorebook') ? null : 'The card\'s linked lorebook wasn\'t part of what you asked.';
        // (it steers as strongly as a system prompt)
        if (/^character_note/.test(p.field)) return named5('character_note') ? null : 'The card\'s Character\'s Note wasn\'t part of what you asked.';
        const fieldsNamed = Object.keys(FIELDS).filter(f => f !== 'lorebook' && named5(f));
        if (wholeCard.test(fold(c.text)) && !SENSITIVE.includes(p.field)) return null;
        // ("add a greeting": an alternate one)
        if (fieldsNamed.includes('first_mes') && W.MORE_WORDS.some(w => has(raw, w))) fieldsNamed.push('alternate_greetings');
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

// The kinds of things a text is about (no target needed): which details the
// small instructions bring.
function kindsIn(text) {
    const raw = plain(fold(text)), card = withoutPersonaPhrases(raw), rest = withoutCardPhrases(raw);
    const fields = Object.entries(FIELDS).some(([f, words]) => f !== 'lorebook' && words.some(w => has(card, w)));
    return Object.keys(KIND_WORDS).filter(k => (k === 'card' ? fields || KIND_WORDS.card.some(w => has(card, w)) : KIND_WORDS[k].some(w => has(rest, w))));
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
// "Go on" names nothing either: it stands for the request before it.
const GO_ON = new RegExp(`^(?:(?:ok|okay|oke|yes|sure|ya|はい|うん|네|응|好的?|嗯|是的)[\\s,.、，。!！]*)?(?:please\\s+)?(?:${[
    'go on', 'go ahead', 'continue', 'keep going', 'carry on', 'proceed', 'more', 'the rest', 'next(?: step| one| part)?', '(?:and|add|do|now) the (?:rest|others|next)(?: step| one| part)?',
    'lanjut(?:kan)?', 'teruskan', 'berikutnya', 'langkah (?:berikutnya|selanjutnya)',
    '続け(?:て|てください|て下さい|てくれ|てお願いします)', '続き(?:を|も)?(?:お願い(?:します|いたします)?|やって(?:ください)?)?', '次(?:の(?:ステップ|手順|項目))?(?:へ|に|を)?(?:進んで(?:ください)?|お願いします)?', '進めて(?:ください)?',
    '계속 ?(?:해|해 ?줘|해 ?주세요|하세요|진행 ?(?:해 ?줘|해 ?주세요)?)?', '다음(?: ?단계)?(?:로|으로)?(?: ?(?:넘어가|진행해) ?(?:줘|주세요)?)?', '이어서(?: ?해)? ?(?:줘|주세요)?',
    '(?:请|請)?(?:继续|繼續)(?:吧|下去|做|进行|進行)?', '(?:请|請)?(?:做)?下一(?:步|个|個)(?:吧)?', '(?:请|請)?接(?:着|著)(?:来|來|做)?(?:吧)?',
].join('|')})(?:\\s+(?:please|ya|dong|aja|saja|now))?[\\s\\p{P}]*$`, 'iu');
const goesOn = text => GO_ON.test(String(text ?? '').trim());
// Back along the user's own messages: past every "go on" and every answer to a
// question with choices ("ask"); past a question in plain words only once
// ("Go ahead?" belongs to a job, "Anything else?" after each one doesn't).
function askedText(messages) {
    const typed = i => messages[i].role === 'user' && !messages[i].answer;
    const before = (i, ok) => { let j = i - 1; while (j >= 0 && !ok(j)) j--; return j; };
    let i = before(messages.length, typed), plain = false;
    const out = [];
    while (i >= 0) {
        const text = String(messages[i].content || '');
        out.unshift(text);
        const m = messages[before(i, n => messages[n].role === 'assistant' || typed(n))];
        if (!m) break;
        if (!goesOn(text) && !m.ask) {
            if (plain || !asks(m)) break;
            plain = true;
        }
        i = before(i, typed);
    }
    return out.join('\n');
}

module.exports = { goesOn, kindsIn, outside, madeHere, asks, askedText, numbersIn, makes, makesA, fold, MAKE_KIND, KIND_WORDS };
