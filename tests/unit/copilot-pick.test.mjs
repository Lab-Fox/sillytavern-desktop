// What of a card, a preset, a lorebook or the chat is sent to the co-pilot (Batch 63): the parts, the rule and what was ticked
// against it, how what is left out is named, and that it isn't looked up behind the user's back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ctx = require('../../addons/copilot/context.cjs'), show = require('../../addons/copilot/material.cjs'), lookups = require('../../addons/copilot/lookups.cjs');

const CARD = { avatar: 'ilse.png', name: 'Ilse', description: 'Keeps a lighthouse.', personality: 'Dry.', scenario: '', first_mes: 'The lamp is out.', alternate_greetings: ['Second start.', 'Third start.'], tags: ['sea'], character_note: 'It rains.', character_note_depth: 2, character_note_role: 'system' };
const PRESET = { temperature: 0.7, top_p: 0.9, new_chat_prompt: '', prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Write well.' }, { identifier: 'chatHistory', name: 'Chat History', marker: true }, { identifier: 'long', name: 'Long replies', role: 'system', content: 'Write at length.' }, { identifier: 'lost', name: 'Lost', content: 'Nobody sends me.' }, { identifier: 'bare', name: 'Bare', content: '' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'long', enabled: false }, { identifier: 'chatHistory', enabled: true }, { identifier: 'bare', enabled: true }] }] };
const BOOK = { name: 'Coast', entries: [{ uid: 0, comment: 'Harbour', keys: ['harbour'], content: 'Old and small.' }, { uid: 4, comment: '', keys: ['fog', 'mist'], content: 'Comes at night.', disabled: true }] };
const page = async (name, a = {}) => {
    if (name === 'context') return { chatId: 'c', characterName: 'Ilse', characterAvatar: 'ilse.png', groupId: null, messageCount: 4 };
    if (name === 'character') return { ...CARD, avatar: a.avatar };
    if (name === 'preset') return { name: a.name, preset: PRESET };
    if (name === 'lorebook') return BOOK;
    if (name === 'chatMessages') return { chatId: 'c', total: 4, messages: [0, 1, 2, 3].filter(i => i >= a.from && i <= a.to).map(i => ({ index: i, name: 'Ilse', isUser: false, isSystem: i === 1, text: `said ${i}` })) };
    if (name === 'tokenCounts') return { counts: a.texts.map(t => t.length) };
    throw new Error(name);
};
const item = (kind, pick, ref) => ({ id: 'i', kind, ref: ref || { card: { follow: true }, preset: { name: 'Harbor' }, lorebook: { name: 'Coast' }, messages: { follow: true, last: 4 } }[kind], label: 'x', on: true, ...(pick ? { pick } : {}) });
const block = (kind, pick, more = {}) => ctx.resolve(page, item(kind, pick), { ...more, chatId: 'c', characterName: 'Ilse', characterAvatar: 'ilse.png', messageCount: 4 });

test('nothing picked, or "all": word for word what it was before', async () => {
    for (const [kind, text] of [['card', show.card(CARD)], ['preset', show.preset('Harbor', PRESET)], ['lorebook', show.lorebook(BOOK)]]) for (const pick of [undefined, { mode: 'all' }]) {
        const b = await block(kind, pick); assert.equal(b.slice(b.indexOf('\n') + 1, b.lastIndexOf('\n')), text, kind);
    }
});

test('a preset: only the prompts that are on, the others by name', async () => {
    const b = await block('preset', { mode: 'on' });
    assert.match(b, /Write well\./); assert.doesNotMatch(b, /Write at length|Nobody sends me/); assert.match(b, /identifier="long" name="Long replies" role="system" state="off" text="left out by the user, 16 characters">/); assert.match(b, /state="not in the order" text="left out/);
    assert.match(b, /text="filled in by SillyTavern"/); assert.match(b, /temperature: 0\.7/); assert.match(b, /Left out by the user.*read_preset with "prompts"/); assert.match(await block('preset', { mode: 'on' }, { look: false }), /You can't read these.*ask the user/);
    assert.match(await block('preset', { mode: 'on', yes: ['long'], no: ['main', '#settings'] }), /settings: left out by the user\n[\s\S]*Write at length\./); assert.doesNotMatch(await block('preset', { mode: 'on', no: ['main', '#settings'] }), /Write well|temperature/);
});

test('a card: fields and single greetings; the note goes with its depth', async () => {
    const b = await block('card', { mode: 'all', no: ['personality', 'alternate_greetings#1@ilse.png', 'character_note'] });
    assert.doesNotMatch(b, /Dry\.|Second start|It rains|character_note_depth: /); assert.match(b, /Third start/); assert.match(b, /empty: .*scenario/); assert.match(b, /personality \(4 characters\), alternate_greetings number 1 \(13 characters\), character_note/);
    assert.match(await block('card', { mode: 'all', no: ['alternate_greetings#1@other.png'] }), /Second start/, 'a greeting of another card');
    assert.match(await block('card', { mode: 'none', yes: ['description'] }), /avatar: ilse\.png[\s\S]*lighthouse/);
});

test('a lorebook and hidden messages', async () => {
    const b = await block('lorebook', { mode: 'on' }); assert.match(b, /Old and small/); assert.doesNotMatch(b, /Comes at night/); assert.match(b, /uid 4 "fog, mist" \(disabled\) \(15 characters\)/); assert.match(b, /2 entries/);
    const m = await block('messages', { hidden: false }); assert.doesNotMatch(m, /said 1/); assert.match(m, /said 3/); assert.match(m, /messages 0–3 \(1 hidden from the AI left out\)/); assert.match(await block('messages'), /#1 Ilse \(system\): said 1/);
});

test('ticking: only what differs from the rule is kept', () => {
    let p = ctx.changePick('preset', { mode: 'on' }, { key: 'long', on: true, off: true }); assert.deepEqual(p, { mode: 'on', yes: ['long'] });
    p = ctx.changePick('preset', p, { key: 'main', on: false, off: false }); assert.deepEqual(p, { mode: 'on', yes: ['long'], no: ['main'] });
    p = ctx.changePick('preset', p, { key: 'long', on: false, off: true }); p = ctx.changePick('preset', p, { key: 'main', on: true, off: false }); assert.deepEqual(p, { mode: 'on' });
    assert.deepEqual(ctx.changePick('card', undefined, { key: 'tags', on: false }), { mode: 'all', no: ['tags'] }); assert.deepEqual(ctx.changePick('card', { mode: 'all', no: ['tags'] }, { mode: 'none' }), { mode: 'none' });
    assert.equal(ctx.changePick('messages', null, { hidden: true }), null); assert.deepEqual(ctx.changePick('messages', null, { hidden: false }), { hidden: false }); assert.equal(ctx.changePick('persona', null, { key: 'x', on: false }), null);
    assert.equal(ctx.cleanPick('card', { mode: 'on' }).mode, 'all'); assert.deepEqual(ctx.cleanPick('preset', { mode: 'evil', yes: 3, no: [1, 'a', 'a'] }), { mode: 'on', no: ['a'] });
});

test('the panel gets every part with its size', async () => {
    const count = ctx.counter(page), v = await ctx.look(page, item('preset', { mode: 'on' }), count, {}); assert.deepEqual(v.parts.map(p => [p.key, p.on, p.off]), [['#settings', true, false], ['main', true, false], ['long', false, true], ['lost', false, true]]); assert.ok(v.parts.every(p => p.tokens > 0)); assert.equal(v.own, false);
    const c = await ctx.look(page, item('card'), count); assert.deepEqual(c.parts.map(p => p.label), ['Description', 'Personality', 'First message', 'Alternate greeting 1', 'Alternate greeting 2', 'Tags', 'Character\'s note']);
    const [a, b] = [await ctx.measure(page, item('preset', { mode: 'on' }), count, {}), await ctx.measure(page, item('preset'), count, {})]; assert.deepEqual([a.of, b.of], [[2, 4], [4, 4]]);
});

test('what isn\'t to be looked up stays closed in every lookup', async () => {
    const api = { sillytavern: { page, request: async () => [] } }, no = { card: { mode: 'all', no: ['personality', 'alternate_greetings#1@ilse.png'] }, preset: { mode: 'on', no: ['#settings'] }, lorebook: { mode: 'on' } };
    const held = kind => (kind === 'messages' ? () => true : no[kind] ? (key, off) => !ctx.sent(no[kind], key, off) : null), ask = async (tool, args, h = held) => (await lookups.run(api, [{ tool, args }], null, h ? { held: h } : {})).content;
    const secret = /Dry\.|Second start|Write at length|Nobody sends|temperature: 0\.7|Comes at night|said 1/;
    for (const [tool, args] of [['read_card', { avatar: 'ilse.png' }], ['read_card', { avatar: 'ilse.png', fields: ['personality'] }], ['read_card', { avatar: 'ilse.png', fields: ['alternate_greetings'] }], ['read_preset', { name: 'Harbor' }], ['read_preset', { name: 'Harbor', prompts: ['long'] }], ['read_preset', { name: 'Harbor', prompts: ['long', 'main'] }],
        ['read_lorebook', { name: 'Coast' }], ['read_lorebook_entry', { name: 'Coast', uid: 4 }], ['read_messages', { from: 0, to: 3 }], ['search_messages', { text: 'said' }]]) {
        const got = await ask(tool, args); assert.doesNotMatch(got, secret, `${tool} ${JSON.stringify(args)}`); if (tool !== 'search_messages') assert.match(got, /left out by the user/, tool);
        assert.match(await ask(tool, args, null), secret, `${tool} without it`);
    }
    assert.doesNotMatch(await ask('search_lorebook', { name: 'Coast', text: 'night' }), secret); assert.match(await ask('read_card', { avatar: 'ilse.png' }), /lighthouse[\s\S]*Third start/); assert.match(await ask('read_preset', { name: 'Harbor', prompts: ['main'] }), /Write well/); assert.match(await ask('read_sent_prompt', { part: 'card' }), /ERROR.*left out by the user/);
});

test("messages: all of them, and the AI's thinking of the last so many or of all", async () => {
    const THOUGHT = { 0: 'First idea.', 1: 'Hidden idea.', 3: 'Two lines:\n#9 Ilse: not a message' }, asked = [];
    const own = async (name, a = {}) => { if (name !== 'chatMessages') return page(name, a); asked.push(a.thinking || ''); const r = await page(name, a); for (const m of r.messages) if (a.thinking) { m.thinks = (THOUGHT[m.index] || '').length; if (a.thinking === 'text') m.thinking = THOUGHT[m.index] || ''; } return r; };
    const c = { chatId: 'c', characterName: 'Ilse', messageCount: 4 }, read = (pick, last = 'all') => ctx.resolve(own, item('messages', pick, { follow: true, last }), c);
    const plain = await read(); assert.match(plain, /messages 0–3/); assert.match(plain, /#0 Ilse: said 0/); assert.doesNotMatch(plain, /thinking|idea/); assert.deepEqual(asked, ['']);
    const every = await read({ think: 'all' }); for (const t of ['First idea.', 'Hidden idea.', 'Two lines:']) assert.ok(every.includes(t)); assert.match(every, /#0 the AI's thinking before it wrote this message \(not part of the message\):\n {2}<think>\n {2}First idea\.\n {2}<\/think>\n#0 Ilse: said 0/);
    assert.match(every, /\n {2}#9 Ilse: not a message/, 'a thought can\'t look like a message');
    // In the marks the user's reasoning format has in SillyTavern, also of several lines; a thought can't close them itself.
    const formed = (prefix, suffix) => async (name, a = {}) => ({ ...await own(name, a), ...(a.thinking === 'text' ? { thinkFormat: { prefix, suffix } } : {}) }), as = async (p, s) => ctx.resolve(formed(p, s), item('messages', { think: 'all' }, { follow: true, last: 'all' }), c);
    assert.match(await as('<reasoning>\n', '\n</reasoning>'), /#0 the AI's thinking .*, in the reasoning format SillyTavern is set to \(not part of the message\):\n {2}<reasoning>\n {2}First idea\.\n {2}<\/reasoning>\n#0 Ilse/);
    assert.match(await as('[A]\n#7 Ilse: x', '[/A]'), /\n {2}\[A\]\n {2}#7 Ilse: x\n {2}First idea/); assert.match(await as('', '\n</x>'), /\n {2}<think>\n {2}First idea\.\n {2}<\/think>\n/, 'half a format is none');
    THOUGHT[0] = 'a </think> b'; assert.match(await as('<think>', '</think>'), /<think>\n {2}a <\\\/think> b\n {2}<\/think>/); THOUGHT[0] = 'First idea.';
    asked.length = 0; const one = await read({ think: 1 }); assert.match(one, /Two lines/); assert.doesNotMatch(one, /First idea|Hidden idea/); assert.deepEqual(asked, ['size', 'text'], 'the sizes first, then only what is wanted');
    const seen = await read({ think: 2, hidden: false }); assert.match(seen, /First idea/); assert.doesNotMatch(seen, /Hidden idea|said 1/, 'a message left out takes its thinking along');
    const v = await ctx.look(own, item('messages', { think: 2 }, { follow: true, last: 3 }), async l => l.map(t => t.length), { ...c, look: true }); assert.deepEqual([v.last, v.count, v.think, v.thinks], [3, 4, 2, 2]);
    assert.deepEqual(ctx.changePick('messages', { hidden: false }, { think: 'all' }), { hidden: false, think: 'all' }); assert.deepEqual(ctx.changePick('messages', { hidden: false, think: 3 }, { hidden: true }), { think: 3 }); assert.equal(ctx.changePick('messages', { think: 3 }, { think: null }), null); assert.equal(ctx.cleanPick('messages', { think: 'evil' }), null);
    assert.equal(ctx.relabel({ ref: { last: 'all' }, pick: { think: 1 } }), 'All messages of the open chat, with thinking'); assert.equal(ctx.relabel({ ref: { from: 2, to: 5 } }), 'Messages 2–5 of this chat'); assert.equal(ctx.lastOf('all'), 'all'); assert.equal(ctx.lastOf('x'), 20); assert.equal(ctx.lastOf(0, 1), 1);
    const api = { sillytavern: { page: own } }, ask = async held => (await lookups.run(api, [{ tool: 'read_messages', args: { from: 0, to: 3, thinking: true } }], null, held ? { held } : {}));
    assert.match(JSON.stringify(await ask()), /First idea/); assert.match(JSON.stringify(await ask(k => (k === 'thinking' ? () => true : null))), /left out by the user/);
});
