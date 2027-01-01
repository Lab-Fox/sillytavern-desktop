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
//   numbers, only those messages; a new message only with a word for adding;
// - a rename the user typed both words of ("rename Elara to Sarah"): exactly
//   that, in everything that is open or ticked.
'use strict';

// The words per language: guard-words.cjs.
const W = require('./guard-words.cjs');
const R = require('./replace.cjs');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const { KIND_WORDS, FIELDS, MAKE_KIND, MOVE_WORDS, ADD_WORDS } = W;
const SENSITIVE = ['system_prompt', 'post_history_instructions'];
const FIELD_LABEL = { first_mes: 'first message', mes_example: 'example dialogue', creator_notes: 'creator notes', alternate_greetings: 'alternate greetings', system_prompt: 'system prompt', post_history_instructions: 'post-history instructions', character_note: 'Character\'s Note', character_note_depth: 'Character\'s Note', character_note_role: 'Character\'s Note', lorebook: 'linked lorebook' };
const LABEL = { card: 'card', lorebook: 'lorebook', chat: 'chat', persona: 'persona', preset: 'preset', playbook: 'skill' };

// Ranges ("3-10") are kept as "3 to 10" before hyphens become spaces. Full-width
// letters and digits become plain ones, accents go.
// "Make a skill for my cards" means a playbook (the user's name for one); "make her skills stronger" is about a character.
const SKILL = /\b((?:make|write|create|save|keep|update|change|improve|turn)\b(?:(?!\b(?:her|his|their|its|the character|character|card's)\b)[^.?!\n]){0,60}?)\bskill(s?)\b(?! (?:tree|level|check|points))/giu;
const fold = s => String(s ?? '').replace(SKILL, '$1playbook$2').normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/(\d)\s*-\s*(?=\d)/g, '$1 to ').replace(/[-_]+/g, ' ');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
const OTHER = '[^\\p{L}\\p{N}]|[\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Hangul}]'; // what may stand next to a word ("Elaraを")
const made = new Map(); // the words' patterns, made once
function wordRe(word) {
    let re = made.get(word);
    if (!re) {
        const ends = word.endsWith('~'), w = escape(fold(ends ? word.slice(0, -1) : word).trim()).replace(/\s+/g, '\\s+');
        // A word on its own ("card" is not in "cardinal"); inside the text where words have no spaces.
        re = CJK.test(word) ? new RegExp(w, 'u') : new RegExp(`(^|${OTHER})${w}${ends ? '(?:nya|ku|mu)?' : ''}($|${OTHER})`, 'u');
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
// Ranges in everyday words ("message 10 to message 80", "everything before message
// 100") become "messages 10 to 80".
const MESSAGE = ['messages?', 'msgs?', 'pesan', 'メッセージ', '메시지', '消息', '訊息', '讯息'].map(fold).join('|');
const CJK_MESSAGE = ['メッセージ', '메시지', '消息', '訊息', '讯息'].map(fold).join('|');
const N = '(?:第|#)?\\s*(\\d+)\\s*(?:条|條|则|則|个|個|件|通|番目|番|つ目|번째|번)?';
const TO = '(?:to|through|thru|until|till|up to|sampai(?: dengan)?|hingga|s/d|sd|から|부터|到|至|–|~|〜)';
const ON = '(?:on(?:wards?)?|and (?:later|after|up)|to the (?:end|last(?: one)?)|until the end|ke atas|dan seterusnya|sampai akhir|以降|之后|之後|以后|以後|이후)(?![a-z])';
const SPANS = [
    [`(?:${MESSAGE})\\s*(?:(?:ke|from|dari|nomor|number)\\s*)?${N}\\s*(?:${MESSAGE})?\\s*${TO}\\s*(?:${MESSAGE})?\\s*(?:ke\\s*)?${N}`, (a, b) => [a, b]],
    [`(?:${MESSAGE})\\s*(?:between|antara)\\s*${N}\\s*(?:and|dan)\\s*${N}`, (a, b) => [a, b]],
    [`(?:between|antara)\\s*(?:${MESSAGE})\\s*${N}\\s*(?:and|dan)\\s*(?:${MESSAGE})?\\s*${N}`, (a, b) => [a, b]],
    [`${N}\\s*(?:${CJK_MESSAGE})?\\s*${TO}\\s*${N}\\s*(?:の|까지)?\\s*(?:${CJK_MESSAGE})`, (a, b) => [a, b]],
    [`(?:${MESSAGE})\\s*(?:(?:from|dari)\\s*)?${N}\\s*${ON}`, (a, b, end) => [a, end]],
    [`(?<![a-z])(?:before|sebelum)\\s*(?:${MESSAGE})\\s*(?:ke\\s*)?${N}`, a => [0, Math.max(0, a - 1)]],
    [`(?<![a-z])(?:after|setelah|sesudah)\\s*(?:${MESSAGE})\\s*(?:ke\\s*)?${N}`, (a, b, end) => [Math.min(a + 1, end), end]],
    [`(?:(?:up to|until|till|through|sampai|hingga)\\s*(?:${MESSAGE})|(?:${MESSAGE})\\s*(?:up to|until|till|through|sampai|hingga))\\s*(?:ke\\s*)?${N}`, a => [0, a]],
].map(([re, to]) => [new RegExp(re, 'gu'), to]);
function spans(text, count = 0) {
    let t = text;
    for (const [re, to] of SPANS) t = t.replace(re, (m, ...x) => { const n = x.slice(0, -2).map(Number), [a, b] = to(n[0], n[1], count ? count - 1 : 999999); return ` messages ${a} to ${b} `; });
    return t;
}
function plain(text, count = 0) {
    let t = text.replace(/(?<![\d.,])([1-9]\d{0,2})[.,](\d{3})(?![\d.,]*\d)/g, '$1$2'); // (1,200)
    for (const [re, to] of renames) t = t.replace(re, to);
    for (const re of rules.verbs) t = t.replace(re, ' ');
    t = spans(t, count);
    for (const re of rules.first) t = t.replace(re, (m, n) => ` messages 0 to ${n} `);
    for (const re of rules.last) t = t.replace(re, (m, n) => (count ? ` messages ${Math.max(0, count - Number(n))} to ${count - 1} ` : ' messages '));
    for (const re of rules.nth) t = t.replace(re, (m, n) => ` messages ${Math.max(0, Number(n) - 1)} and ${n} `);
    return t;
}

// Message numbers the text names: "message 5", "messages 3-4", "#12", "messages 2, 3 and 7".
// → [[first, last], …]
// (the text is folded, so these words are too)
function numbersIn(text) {
    const out = [];
    const span = new RegExp(`(?:${MESSAGE})\\s*(?:ke\\s*)?#?\\s*(\\d+(?:\\s*(?:,|、|and|to|dan|sampai|hingga|と|から|과|와|부터|和|到|至|-|–|~|〜)\\s*#?\\s*\\d+)*)|#\\s*(\\d+)|(\\d+)\\s*(?:번|番)\\s*(?:の\\s*)?(?:${MESSAGE})`, 'gu');
    text = spans(text);
    for (const m of text.matchAll(span)) {
        const part = m[1] ?? m[2] ?? m[3];
        for (const piece of part.split(/\s*(?:,|、|and|dan|と|과|와|和)\s*/)) {
            const r = piece.match(/(\d+)\s*(?:to|sampai|hingga|から|부터|到|至|-|–|~|〜)\s*#?\s*(\d+)/);
            if (r) out.push([Number(r[1]), Number(r[2])]); else if (/\d/.test(piece)) { const n = Number(piece.replace(/\D/g, '')); out.push([n, n]); }
        }
    }
    return out;
}
// The messages a change in the chat is about, as [[first, last], …].
function messagesOf(p, count) {
    if (p.op === 'edit_message') return [[p.index, p.index]];
    // (hidden and empty messages aren't in it)
    if (p.op === 'update_story') return p.shown?.need?.length ? p.shown.need.map(i => [i, i]) : [[p.to, p.to]];
    if (p.op === 'replace_in_chat' && p.shown?.hits) return p.shown.hits.map(h => [h.index, h.index]);
    if (p.indexes?.length) return p.indexes.map(i => [i, i]);
    return [[p.from ?? 0, p.to ?? Math.max(p.from ?? 0, (count || 1) - 1)]];
}
// Those of them outside the named ones, side by side ones joined: ["3-5", "160"].
function beyond(list, named) {
    const out = [];
    const add = (a, b) => { const last = out.at(-1); if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else out.push([a, b]); };
    const inOrder = [...named].sort((x, y) => x[0] - y[0]);
    for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
        let at = a;
        for (const [c, d] of inOrder) { if (d < at || c > b) continue; if (c > at) add(at, c - 1); at = d + 1; }
        if (at <= b) add(at, b);
    }
    return out.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`));
}

// The numbers a text names, less those it leaves out ("all except the last 20").
const leaves = new RegExp(`(?:${W.EXCEPT.map(x => `(?<![\\p{L}])${fold(x)}`).join('|')})(?!\\s*(?:that|this|these|those|it|itu|ini)(?![a-z]))`, 'u');
const leavesBefore = new RegExp(W.EXCEPT_BEFORE.map(fold).join('|'), 'u');
function namedIn(text, count) {
    const m = text.match(leaves), b = m ? null : text.match(leavesBefore), hit = m || b;
    if (!hit) return numbersIn(text);
    let [all, not] = [text.slice(0, hit.index), text.slice(hit.index + hit[0].length)];
    if (b) [all, not] = [not, all];
    // ("Except for the last 20, hide all messages": what is left out ends at the comma)
    else if (hit[0] === '除了' || !/[\p{L}\p{N}]/u.test(all)) { const end = not.search(/[,，](?!\s*\d)/u); if (end >= 0) [all, not] = [`${all} ${not.slice(end + 1)}`, not.slice(0, end)]; }
    // ("… except 7": the number alone)
    const bare = !b && not.match(/^\s*#?\s*(\d+(?:\s*(?:,|and|to|dan|sampai|、|和|到)\s*#?\d+)*)/u);
    const out = bare ? numbersIn(`messages ${bare[1]}`) : numbersIn(not), named = numbersIn(all);
    if (!out.length || (!named.length && !count)) return numbersIn(text);
    return beyond(named.length ? named : [[0, count - 1]], out).map(x => x.split('-').map(Number)).map(([a, z]) => [a, z ?? a]);
}

// A change that only puts one word in the place of another → [old, new].
const WORD = /[\p{L}\p{M}\p{N}_'\u2019]+/gu;
function swapOf(p) {
    if (p.op === 'replace_in_chat' || p.every) return [p.find, p.replace];
    const was = 'find' in p ? p.find : p.shown?.current, now = 'find' in p ? p.replace : p.set;
    // A list (a lorebook's keys, a card's tags): only that word in its items; the old item may stay.
    if (Array.isArray(was) && Array.isArray(now)) {
        const gone = was.filter(x => !now.includes(x)), come = now.filter(x => !was.includes(x));
        const pairs = come.map(y => was.map(x => ({ x, pair: swapOf({ find: x, replace: y }) })).find(p => p.pair));
        if (!come.length || pairs.some(p => !p || !same(p.pair, pairs[0].pair)) || gone.some(x => !pairs.some(p => p.x === x))) return null;
        return pairs[0].pair;
    }
    if (typeof was !== 'string' || typeof now !== 'string' || !was || was === now) return null;
    // the part that differs, cut back to whole words
    let a = 0, z = 0;
    while (a < was.length && was[a] === now[a]) a++;
    while (z < was.length - a && z < now.length - a && was.at(-1 - z) === now.at(-1 - z)) z++;
    const letter = c => /[\p{L}\p{M}\p{N}_]/u.test(c || '');
    while (a > 0 && letter(was[a - 1])) a--;
    while (z > 0 && letter(was[was.length - z])) z--;
    const middle = [was.slice(a, was.length - z), now.slice(a, now.length - z)];
    // (more than one place: the first word that differs, everywhere)
    const x = was.match(WORD) || [], y = now.match(WORD) || [], i = x.findIndex((w, k) => w !== y[k]);
    for (const [find, replace] of [middle, [x[i], y[i]]]) if (find && replace && R.swap(was, { find, replace, whole: false, case: true }).text === now) return [find, replace];
    return null;
}
// Both words typed by the user, with a word for changing one into the other.
function renameAsked(p, text) {
    if (!W.SWAP_WORDS.some(w => has(text, w))) return false;
    const pair = swapOf(p);
    // (a whole text is no word the user typed, and no pattern to look for)
    return !!pair && pair.every(w => String(w).trim() && String(w).length <= 200 && has(text, w));
}
// Where the user said it ("in this chat"); [] when no place is named.
const PLACES = { ...KIND_WORDS, card: KIND_WORDS.card.filter(w => !W.WHO.includes(w)) };
const placesIn = text => kindsIn(text, PLACES);
const anyOf = (text, words) => words.some(w => has(text, w));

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
        case 'edit_message': case 'add_message': case 'delete_messages': case 'hide_messages': case 'unhide_messages': case 'replace_in_chat': case 'update_story': {
            const chat = p.shown?.chatId ?? current.chatId;
            return { kind: 'chat', names: [], words: [], label: 'the chat', near: !!chat && (chat === current.chatId || isTicked('messages', chat)) };
        }
        case 'edit_persona': {
            const a = p.avatar ?? p.shown?.avatar ?? current.persona;
            return { kind: 'persona', names: [personaName(a), stem(a)], label: personaName(a) || a, near: a === current.persona || isTicked('persona', a) };
        }
        default:
            // Preset settings and prompts. A setting's own name counts like the
            // kind (only allow-listed settings can be applied); prompt names
            // and identifiers are the model's words and don't.
            return { kind: 'preset', names: [p.name], label: p.name, near: p.name === current.preset || isTicked('preset', p.name) || !!made.preset?.includes(p.name), words: p.op === 'edit_preset_setting' && p.key ? [p.key] : /_preset_regex$/.test(p.op) ? W.REGEX_WORDS : [] };
    }
}

// null when the proposal is part of what the user asked, else a short reason.
function outside(p, c) {
    if (p.op === 'switch_extension') return null; // (SillyTavern's own switch, and it never goes with "Apply all")
    if (['switch_to', 'save_connection_profile', 'edit_authors_note'].includes(p.op)) {
        const raw = fold(c.text), name = fold(p.shown?.will || '').slice(0, 80), about = p.op === 'edit_authors_note' ? W.NOTE_WORDS : p.op === 'switch_to' && p.shown?.what !== 'connection_profile' ? KIND_WORDS[p.shown?.what] || [] : W.PROFILE_WORDS;
        return anyOf(raw, about) || (p.op === 'switch_to' && name && has(raw, name)) ? null : 'That wasn\'t part of what you asked.';
    }
    // (a setting: one the message names, by a word of its name, or "settings" in general)
    if (p.op === 'change_setting') {
        const raw = fold(c.text), mine = fold(`${p.shown?.name || ''} ${p.shown?.words || ''} ${p.setting || ''}`).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 || CJK.test(w));
        return anyOf(raw, W.SETTING_WORDS) || mine.some(w => has(raw, w)) ? null : `The setting "${p.shown?.name || p.setting}" wasn't named in what you asked.`;
    }
    if (p.op === 'install_extension' || p.op === 'install_plugin') return null; // (its card shows all of it, and it never goes with "Apply all")
    if (p.op === 'change_look') return null; // (it is only seen until the user keeps it, and its CSS can't reach outside)
    const raw = plain(fold(c.text), c.current?.messageCount);
    const t = targetOf(p, c);
    const text = t.kind === 'card' ? withoutPersonaPhrases(raw) : withoutCardPhrases(raw);
    const moved = t.kind === 'lorebook' && MOVE_WORDS.some(w => has(raw, w)) && [...MAKE_KIND.lorebook, ...FIELDS.lorebook].some(w => has(raw, w));
    if (t.make) return moved || makesA(text, t.kind) ? null : `A new ${LABEL[t.kind]} wasn't part of what you asked.`;
    const named = t.names.some(n => n && has(text, n));
    const kindNamed = KIND_WORDS[t.kind].some(w => has(text, w)) || (t.words || []).some(w => has(text, w));
    // ("rename Elara to Sarah": wherever it is; "… in this chat": only there)
    const said = fold(c.text), places = placesIn(c.text);
    const story = p.op === 'update_story' && t.near && (anyOf(raw, W.STORY_WORDS) || W.STORY_DO.some(re => re.test(raw)) || (anyOf(raw, W.STORY_KEEP) && anyOf(raw, W.STORY_WHAT)));
    const rename = (named || t.near) && renameAsked(p, said) && (!places.length || places.includes(t.kind) || (anyOf(said, W.EVERYWHERE) && anyOf(said, [...W.ALSO, ...W.NOT_ONLY])));
    if (p.op === 'update_story' && !story) return 'The story so far wasn\'t part of what you asked.';
    if (!story && !rename && !named && !(t.near && kindNamed)) {
        if (t.kind === 'chat') return 'The chat\'s messages weren\'t part of what you asked.';
        return `The ${LABEL[t.kind]} "${t.label}" wasn't part of what you asked.`;
    }
    if (p.op === 'edit_card' && !rename) {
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
        if (p.op === 'replace_in_chat' && p.who !== 'user' && W.MINE.some(w => has(raw, w)) && !W.NOT_ONLY.some(w => has(raw, w))) return 'It changes all messages, not only yours.';
        // (the chat being named isn't enough for a change to all of it)
        if (p.op === 'replace_in_chat' && !rename && !anyOf(raw, [...W.SWAP_WORDS, ...W.FIX_WORDS])) return 'Replacing a word wasn\'t part of what you asked.';
        if (/^(un)?hide_messages$/.test(p.op) && !anyOf(raw, W.HIDE_WORDS)) return `${p.op === 'hide_messages' ? 'Hiding' : 'Showing'} messages wasn't part of what you asked.`;
        const nums = namedIn(text, c.current?.messageCount);
        const rest = nums.length ? beyond(messagesOf(p, c.current?.messageCount), nums) : [];
        const one = rest.length === 1 && !rest[0].includes('-');
        if (rest.length) return `Message${one ? '' : 's'} ${rest.slice(0, 12).join(', ')}${rest.length > 12 ? ', …' : ''} ${one ? 'wasn\'t' : 'weren\'t'} part of what you asked.`;
    }
    return null;
}

// Does a text speak of settings or extensions?
const aboutSettings = text => anyOf(fold(text), [...W.SETTING_WORDS, 'extension', 'extensions', 'ekstensi~', '拡張機能', '확장', '扩展', '擴充']);
// The kinds of things a text is about (no target needed): which details the
// small instructions bring.
function kindsIn(text, words = KIND_WORDS) {
    const raw = plain(fold(text)), card = withoutPersonaPhrases(raw), rest = withoutCardPhrases(raw);
    const fields = Object.entries(FIELDS).some(([f, words]) => f !== 'lorebook' && words.some(w => has(card, w)));
    return Object.keys(words).filter(k => (k === 'card' ? fields || words.card.some(w => has(card, w)) : words[k].some(w => has(rest, w))));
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

module.exports = { goesOn, aboutSettings, kindsIn, outside, madeHere, asks, askedText, numbersIn, makes, makesA, fold, MAKE_KIND, KIND_WORDS };
