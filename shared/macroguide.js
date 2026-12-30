// shared/macroguide.js — what the guide "Macros" says (page/macroguide.js, Batch 61): short examples to put into a text, and the
// list of every macro SillyTavern has right now. Unit test: tests/unit/macroguide.test.mjs. tests/app/macroguide61.mjs runs every
// example through SillyTavern's own engine: "gets" has to be exactly what comes out.

import { Tx } from './say.js';

// gets: what the AI gets, word for word ({char}: the name of the character). live: SillyTavern fills it in while one looks (only for
// examples that change nothing). about: what comes of it, in words. engine: needs the "Experimental Macro Engine".
// own: a setting of ours, in its parts (placeExample in shared/presetsettings.js puts them where they belong)
const setting = (name, line, value, body) => { const head = `{{// @setting ${line} }}\n${value}`; return { code: `${head}\n{{trim}}\n${body}`, own: { name, label: line.split(' | ')[0], head, body } }; };
export const pages = () => [
    { id: 'basics', label: Tx('Basics'), items: [
        { id: 'names', title: Tx('Names'), code: '{{char}} talks to {{user}}.', live: true },
        { id: 'time', title: Tx('Day and time'), code: 'It is {{weekday}}, {{time}}.', live: true },
        { id: 'last', title: Tx('What was said last'), code: '{{lastUserMessage}}', about: Tx('Your last message. {{lastCharMessage}} is the last one of the character.') },
        { id: 'note', title: Tx('A note only for you'), code: '{{// Try this one with less text }}', about: Tx('Nothing. A note is never sent.') },
        { id: 'trim', title: Tx('No empty lines'), code: '{{trim}}', about: Tx('Nothing, and the empty lines around it go too.') },
    ] },
    { id: 'chance', label: Tx('Chance'), items: [
        { id: 'random', title: Tx('Another one each time'), code: 'Mood: {{random::calm::tense::funny}}', live: true },
        { id: 'pick', title: Tx('One for the whole chat'), code: 'Her eyes are {{pick::green::grey::brown}}.', live: true, note: Tx('It stays until you change this text. /reroll-pick in the chat picks anew.') },
        { id: 'roll', title: Tx('Dice'), code: 'The dice say {{roll::1d20}}.', live: true, note: Tx('{{roll::2d6+3}} works too.') },
    ] },
    { id: 'remember', label: Tx('Remember'), items: [
        { id: 'setvar', title: Tx('Keep a value and use it'), code: '{{setvar::mood::happy}}{{char}} is {{getvar::mood}}.', gets: '{char} is happy.', note: Tx('Set it first, use it after that: further down, or in a prompt below. Each chat has its own.') },
        { id: 'short', title: Tx('The same, shorter'), code: '{{.mood = happy}}{{char}} is {{.mood}}.', gets: '{char} is happy.', engine: true, note: Tx('With $ instead of the dot it is the same in all chats.') },
        { id: 'default', title: Tx('When nothing is set yet'), code: 'Weather: {{.weather ?? sunny}}', gets: 'Weather: sunny', engine: true },
        { id: 'add', title: Tx('Calculate'), code: '{{.gold = 10}}{{.gold += 5}}{{user}} has {{.gold}} coins.', gets: '{user} has 15 coins.', engine: true, note: Tx("Don't count replies this way: SillyTavern reads the prompts more than once for each reply.") },
    ] },
    { id: 'when', label: Tx('Only when'), presetLead: Tx('Or select the text and click “Only when...” below it.'), items: [
        { id: 'filled', title: Tx('Only when there is something'), code: '{{if scenario}}The scenario: {{scenario}}{{/if}}', about: Tx('Nothing when the card has no scenario.'), engine: true },
        { id: 'else', title: Tx('One or the other'), code: '{{.theme = dark}}{{if {{.theme == dark}}}}Hope is rare.{{else}}Keep it warm.{{/if}}', gets: 'Hope is rare.', engine: true, note: Tx('The comparison needs its own {{ }}. Without them it is always true.') },
        { id: 'more', title: Tx('More or less than'), code: '{{.trust = 7}}{{if {{.trust > 5}}}}{{char}} tells the truth.{{/if}}', gets: '{char} tells the truth.', engine: true, note: Tx('There are ==, !=, >, <, >= and <=.') },
        { id: 'not', title: Tx('Only when not'), code: '{{if !.secret_known}}Nobody knows the secret.{{/if}}', gets: 'Nobody knows the secret.', engine: true },
    ] },
    // (ours: shared/presetsettings.js. Only where it works: in the prompts of a preset)
    { id: 'settings', label: Tx('Quick settings'), preset: true, lead: Tx('A value with such a line above it can be changed in the Quick settings of the preset. Or select the value in your text and click “Make a setting” below it.'), items: [
        { id: 'number', title: Tx('Number'), ...setting('length', 'Response length | number 50-2000 | words | default 300', '{{setvar::length::300}}', 'Write about {{getvar::length}} words.'), gets: 'Write about 300 words.' },
        { id: 'choice', title: Tx('List'), ...setting('theme', 'Theme | choice Cozy, Dark, Slow burn', '{{setvar::theme::Dark}}', 'Theme: {{getvar::theme}}'), gets: 'Theme: Dark' },
        { id: 'switch', title: Tx('On / off'), ...setting('thoughts', 'Show thoughts | switch', '{{setvar::thoughts::on}}', '{{#if .thoughts}}Show what {{char}} thinks.{{/if}}'), gets: 'Show what {char} thinks.', engine: true },
        { id: 'text', title: Tx('Text'), ...setting('writer', 'Writer | text', '{{setvar::writer::a dry novelist}}', 'Write like {{getvar::writer}}.'), gets: 'Write like a dry novelist.' },
        { id: 'prompts', title: Tx('One of several prompts'), code: '{{// @setting Tense | prompts }}{{setvar::tense::}}', own: { name: 'tense', label: 'Tense', head: '{{// @setting Tense | prompts }}{{setvar::tense::}}' }, about: Tx('Nothing by itself. The prompts below that have {{setvar::tense::...}} become a list, and choosing one switches the others off.') },
    ] },
    { id: 'all', label: Tx('All') },
];

// ---- Every macro there is: as SillyTavern (and its extensions) registered them ----
const GROUPS = () => [['names', Tx('Names')], ['character', Tx('Character')], ['chat', Tx('Chat')], ['time', Tx('Time')], ['random', Tx('Chance')], ['variable', Tx('Variables')], ['utility', Tx('Text')], ['state', Tx('SillyTavern now')], ['', Tx('More')], ['prompts', Tx('Templates for Text Completion')]];
const needed = m => (m.unnamedArgDefs || []).filter(a => !a?.optional);
// {{name::what it needs}}; what is not needed is left out
export const signature = m => `{{${[m.name, ...needed(m).map(a => a?.sampleValue || a?.name || '...'), ...(m.list ? ['a', 'b'] : [])].join('::')}}}`;
export const example = m => (typeof m.exampleUsage?.[0] === 'string' ? m.exampleUsage[0] : signature(m));
export function groups(all, query = '') {
    const words = String(query).toLowerCase().replace(/[{}]/g, ' ').split(/\s+/).filter(Boolean), names = GROUPS(), known = new Set(names.map(g => g[0])), by = new Map(names.map(([id]) => [id, []]));
    for (const m of Array.isArray(all) ? all : []) {
        if (!m || typeof m.name !== 'string' || m.aliasOf) continue; // (another name of one that is there already)
        const text = [m.name, ...(m.aliases || []).map(a => a?.alias), m.description].join(' ').toLowerCase();
        if (words.every(w => text.includes(w))) by.get(known.has(m.category) ? m.category : '').push(m);
    }
    const first = words[0] || '', rank = m => (!first ? 0 : m.name.toLowerCase() === first ? 0 : m.name.toLowerCase().startsWith(first) ? 1 : m.name.toLowerCase().includes(first) ? 2 : 3);
    return names.map(([id, label]) => ({ id, label, macros: by.get(id).sort((a, b) => rank(a) - rank(b)) })).filter(g => g.macros.length);
}

// The page for the macro the cursor stands in: { page, name } (name: which one in the list of all). inner: between its {{ and }}
export function placeOf(inner) {
    const t = String(inner ?? '').trim();
    if (/^\/\/\s*@setting\b/.test(t)) return { page: 'settings' };
    if (/^\/\//.test(t)) return { page: 'basics' };
    const s = t.replace(/^[\s#!?~>/]+/, '');
    if (/^[.$]/.test(s) || /^(?:set|get|add)(?:global)?var\b/i.test(s)) return { page: 'remember' };
    if (/^(?:if|else)\b/i.test(s)) return { page: 'when' };
    const name = /^[A-Za-z][\w-]*/.exec(s)?.[0];
    return name ? { page: 'all', name } : null;
}
