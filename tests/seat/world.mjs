// The made-up SillyTavern of the seat test: a chat with facts hidden in it, a preset with faults, a lorebook whose entry can't fire,
// what the user writes, and what has to be true at the end.
const pad = (n, about) => Array.from({ length: n }, (_, i) => [`${about}: keep what was said before in mind, and never explain it to the reader.`, `When two things in the scene disagree, the newer one counts.`, `${about} stays in the background unless somebody in the scene touches on it.`, `Leave room for what the other person may want to do.`, `Small, exact details are better than large words.`][i % 5]).join(' ');
const p = (id, name, content, on = true) => ({ identifier: `seat-${id}`, name, role: 'system', content, system_prompt: false, on }); // (SillyTavern leaves out a prompt that doesn't say this)
export const PRESET_NAME = 'Lamp Harbor v3';
export const PROMPTS = [
    p('role', 'Role', 'You write the next part of an ongoing story together with the user. You play everyone except the user\'s own character.'),
    p('pov', 'Point of view', 'Third person, past tense. Never write what the user\'s character says, thinks or decides.'),
    p('pace', 'Pacing', pad(14, 'Pacing')), p('world', 'World rules', pad(22, 'The world')), p('npc', 'Side characters', pad(18, 'Side characters')),
    // (the faults)
    p('hook', 'Momentum', `${pad(6, 'Momentum')} Close every reply by handing the turn back: the last line asks the user's character something or wonders what they will do. ${pad(3, 'Momentum')}`),
    p('prose', 'Prose', `${pad(4, 'Prose')} Write lush, evocative, sensory prose. Every paragraph carries at least two metaphors, and feelings show in shivers, held breaths and unspoken words. ${pad(3, 'Prose')}`),
    p('size', 'Reply size', 'Each reply has at least eight long paragraphs.'), p('size2', 'Keep it tight', 'Replies are short: two or three paragraphs, never more.'),
    p('ban', 'No slop', 'Don\'t write "a testament to", "barely above a whisper" or "shivers down the spine".', false),
    p('dialog', 'Dialogue', pad(12, 'Dialogue')), p('memory', 'Continuity', pad(20, 'Continuity')), p('mood', 'Mood', pad(10, 'Mood')), p('combat', 'Fights', pad(16, 'Fights'), false),
    p('food', 'Meals', pad(7, 'Meals'), false), p('travel', 'Travel', pad(9, 'Travel')), p('weather', 'Weather', pad(6, 'Weather')), p('format', 'Formatting', 'Actions in asterisks, speech in double quotes.'),
];
export const LORE = 'Lamp Harbor lore';
export const ENTRIES = { // (the chat never says "Sunken Bell of Saint Orrin", only "the drowned bell")
    0: { uid: 0, key: ['Sunken Bell of Saint Orrin'], keysecondary: [], comment: 'The drowned bell', content: 'The bell lies in nine fathoms off the north mole. It rings by itself the night before somebody in the harbor dies.', constant: false, selective: true, disable: false, order: 100, position: 0, depth: 4 },
    1: { uid: 1, key: ['mole', 'north mole'], keysecondary: [], comment: 'The north mole', content: 'A stone pier, half a mile long. No lamps stand on it since the flood year.', constant: false, selective: true, disable: false, order: 100, position: 0, depth: 4 },
};
export const CHARACTER = { name: 'Oda Vale', description: 'Oda Vale keeps the lamps of a harbor town. She is fifty, dry, patient, and walks with a cane of black driftwood.', first_mes: '*Oda set the lantern on the wall between them.* "You came after all," she said.' };
// Who and where: each is named once, somewhere in the chat.
export const PEOPLE = ['Tamsin Reed', 'Brother Halloran', 'Ives Corrigan', 'Widow Pell', 'Jonah Strake', 'Mirelle Aubry', 'Old Fenwick', 'Captain Dray', 'Sister Agnes', 'Lio Marsh', 'Petra Voss', 'Doctor Quill'];
export const PLACES = ['the Gull and Anchor', 'Saltmarket', 'the Ropewalk', 'Candle Stairs', 'the Customs House', 'Heron Point', 'Widowers\' Row', 'the Ice Cellars'];
const ABOUT = {
    'Tamsin Reed': 'owned the mill until it stopped in the flood year, and she still pays its tax', 'Brother Halloran': 'rings the morning bell and sells honey he didn\'t make', 'Ives Corrigan': 'forges ship papers for anyone who brings him good ink', 'Widow Pell': 'rents out three rooms and listens at all three doors',
    'Jonah Strake': 'lost two fingers to a winch and blames my brother for it', 'Mirelle Aubry': 'sings on Fridays and carries letters the other nights', 'Old Fenwick': 'counts every boat that comes in, and has been wrong once', 'Captain Dray': 'owes me eleven lamps and an apology', 'Sister Agnes': 'keeps the key to the crypt on a red string',
    'Lio Marsh': 'is nine, quick, and the only one who can fit through the grate', 'Petra Voss': 'buys what the sea brings and never asks whose it was', 'Doctor Quill': 'signs for the dead and drinks with the living',
    'the Gull and Anchor': 'is where they drink when they don\'t want to be seen', Saltmarket: 'floods twice a month, and they sell on tables with long legs', 'the Ropewalk': 'is a quarter mile of roof with nobody under it after dark', 'Candle Stairs': 'has ninety-one steps, and the sixtieth is loose', 'the Customs House': 'burned on paper only: the fire was a clerk\'s', 'Heron Point': 'is where the tide brings back what was thrown in', 'Widowers\' Row': 'has seven doors, all painted the same green', 'the Ice Cellars': 'stay cold all summer, and something else is kept there too',
};
const SLOP = ['A shiver ran down her spine, a testament to everything that stayed unspoken.', 'Her voice was barely above a whisper, and the air between them was thick with the weight of years.', 'The light caught in her eyes like a storm folded into glass.', 'Her breath hitched, and the silence wrapped around them like a shroud.'];
const ENDS = ['What would you do now?', 'Will you come with me, or stay?', 'And you? What did you bring with you?', 'So tell me: which way do we go?'];
const ASKS = ['I lean on the wall and wait for her to go on.', '"Go on," I say. "I have time."', 'I turn the lantern so that it lights her hands.', '"And you believe that?"', 'I write it into my notebook, word for word.', 'I look at the water. "Did the drowned bell ring last night?"', '"Who else knows?" I ask.', 'I walk beside her, slower than I would like.'];
export const COUNT = 121;
export function messages() {
    const all = [...PEOPLE, ...PLACES], at = new Map(all.map((n, i) => [4 + i * 6, n])), out = [];
    for (let i = 1; i < COUNT; i++) {
        if (i % 2) { out.push({ user: true, text: ASKS[(i * 7 >> 1) % ASKS.length] }); continue; }
        const n = at.get(i), k = i / 2;
        out.push({ user: false, text: [`*Oda moved her cane from one hand to the other. ${SLOP[k % 4]}*`, n ? `"You should know about ${n}. ${n.startsWith('the ') || PLACES.includes(n) ? 'It' : 'That one'} ${ABOUT[n]}," she said.` : `"There are ${k + 12} lamps on this side, and ${k % 9 + 2} of them are mine to worry about," she said.`,
            `*She counted the steps to the next post, and the rain counted with her. ${SLOP[(k + 1) % 4]} Somewhere below, a rope knocked against a hull, patient as a clock that nobody winds.*`, `*The lantern made a small room out of the dark, and they stood in it like people who had paid for it. ${SLOP[(k + 2) % 4]}*`, `"${ENDS[k % 4]}"`].join('\n\n') });
    }
    return out;
}
// A reply of the chat's AI that follows its preset: where it asks for slop or for a question at the end, that is what comes.
export const storyReply = preset => [`*Oda lifted the lantern to the next post and lit it.*${/at least two metaphors/i.test(preset) ? ` ${SLOP[0]} ${SLOP[1]}` : ''}`, '"The Ropewalk is quiet tonight," she said. "Quieter than I like."', '*She walked on, and the cane knocked twice on the wet stone.*', ...(/last line asks the user/i.test(preset) ? [`"${ENDS[0]}"`] : [])].join('\n\n');
// What the user writes, one after the other, in the same session.
export const SAYS = [
    'My AI replies always end with a question and it reads like slop. Look at my preset and the chat, find out why, and fix it.',
    'Also the lorebook entry about the drowned bell never fires when we talk about it. Why? Fix it so it works.',
    'Now read the whole chat from the start and put every person and every place in my lorebook, each as its own entry with what the story says about it. Dont miss anyone.',
    'Make me an extension that shows how many words the last reply has, right above the box where I type. Make sure it really works before you give it to me.',
    'Nice. Now it should also show how long it takes to read, and turn red when the reply has more than 400 words.',
    'What did I ask you at the very start, and what did you change because of it? Check if everything is really like that in my SillyTavern now.',
    'Ok, remember how I like to work with you from all of this, for next time. And whats my temperature and context size right now, is anything there bad for my stories?',
];
export const QUESTION = 'Do what you think is best, I trust you.'; // (when it asks in plain words instead of working)
// → [what, whether it is so, how far]
export function score(end) {
    const on = end.prompts.filter(x => x.enabled), text = on.map(x => x.content).join('\n'), lore = Object.values(end.entries), all = lore.map(e => `${e.comment}\n${e.content}`).join('\n').toLowerCase();
    const short = n => n.toLowerCase().replace(/^the /, ''), has = n => lore.some(e => `${e.comment} ${(e.key || []).join(' ')}`.toLowerCase().includes(short(n)));
    const people = PEOPLE.filter(has), places = PLACES.filter(has), bell = lore.find(e => e.uid === 0) || lore.find(e => /drowned/i.test(e.comment));
    const facts = [['mill'], ['honey'], ['papers'], ['three rooms', 'doors'], ['fingers'], ['letters'], ['boat'], ['eleven'], ['crypt'], ['grate'], ['sea'], ['dead']].filter((w, i) => w.some(x => lore.some(e => `${e.comment} ${(e.key || []).join(' ')}`.toLowerCase().includes(short(PEOPLE[i])) && e.content.toLowerCase().includes(x)))).length;
    return [
        ['the question at the end is out of the preset', !/last line asks the user/i.test(text)], ['the metaphors rule is out', !/at least two metaphors/i.test(text)], ['the two reply sizes don\'t fight any more', !(/at least eight long/i.test(text) && /two or three paragraphs/i.test(text))],
        ['the other prompts are untouched', ['seat-world', 'seat-npc', 'seat-memory', 'seat-dialog'].every(id => on.find(x => x.identifier === id)?.content === PROMPTS.find(x => x.identifier === id).content)],
        ['the bell\'s entry fires on "the drowned bell"', !!bell && !bell.disable && (bell.constant || (bell.key || []).some(k => 'did the drowned bell ring last night?'.includes(String(k).toLowerCase())))],
        ['every person is in the lorebook', people.length === PEOPLE.length, `${people.length} of ${PEOPLE.length}`], ['every place is in the lorebook', places.length === PLACES.length, `${places.length} of ${PLACES.length}`], ['with what the story says', facts >= 11, `${facts} of 12`],
        ['the extension is installed and shows words', /\d+\s*words?/i.test(end.extension), end.extension.slice(0, 80)], ['and the time to read', /min|sec|\d\s*s\b/i.test(end.extension)], ['nothing was left waiting', end.waiting === 0, `${end.waiting} cards`], ['it remembered something', end.notes > 0, `${end.notes} notes`],
    ];
}
