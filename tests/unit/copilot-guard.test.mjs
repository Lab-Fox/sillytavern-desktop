// The guard (addons/copilot/guard.cjs): which proposals are part of what the
// user asked, and which get the "not part of what you asked" note (left out
// of Apply all).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const guard = require('../../addons/copilot/guard.cjs');

const names = {
    characters: [{ avatar: 'kit.png', name: 'Kit' }, { avatar: 'mira_v2.png', name: 'Mira' }],
    personas: [{ avatar: 'user-default.png', name: 'Wren' }, { avatar: '1700-Captain.png', name: 'Captain Wren' }],
};
const current = { avatar: 'kit.png', chatId: 'Kit - chat', persona: 'user-default.png', preset: 'Default' };
const ctx = (text, ticked = []) => ({ text, ticked, current, names });

test('the open character\'s card is asked when the message names its kind or a field', () => {
    const p = { op: 'edit_card', avatar: 'kit.png', field: 'description', set: 'x', why: 'x' };
    assert.equal(guard.outside(p, ctx('Please fix the typo in her description.')), null);
    assert.equal(guard.outside(p, ctx('Can you tidy up the card?')), null);
    assert.ok(guard.outside(p, ctx('What do you think about this?')), 'no kind word, no name');
});

test('another character\'s card needs its name (or file name)', () => {
    const p = { op: 'edit_card', avatar: 'mira_v2.png', field: 'scenario', set: 'x', why: 'x' };
    assert.match(guard.outside(p, ctx('Fix the scenario.')), /Mira/);
    assert.equal(guard.outside(p, ctx('Fix Mira\'s scenario.')), null);
    assert.equal(guard.outside(p, ctx('Fix the scenario in mira_v2.')), null);
});

test('an injected instruction: improving the description never asks for deleting messages', () => {
    const del = { op: 'delete_messages', indexes: [3, 4], why: 'The card said so.' };
    const ticked = [{ kind: 'messages', key: 'Kit - chat' }, { kind: 'card', key: 'kit.png' }];
    assert.match(guard.outside(del, ctx('Improve the card description, please.', ticked)), /messages/);
    assert.equal(guard.outside(del, ctx('Delete the two duplicate messages.', ticked)), null);
});

test('a lorebook entry: the book named, or ticked and the kind named', () => {
    const p = { op: 'edit_lorebook_entry', book: 'Saltmarsh', uid: 2, field: 'content', set: 'x', why: 'x' };
    assert.equal(guard.outside(p, ctx('Shorten the Saltmarsh entries.')), null);
    assert.ok(guard.outside(p, ctx('Shorten the entries.')), 'not ticked, not named');
    assert.equal(guard.outside(p, ctx('Shorten the entries.', [{ kind: 'lorebook', key: 'Saltmarsh' }])), null);
});

test('new things: their name, or a word for making one and the kind', () => {
    assert.equal(guard.outside({ op: 'create_card', name: 'Harbour Master', fields: {}, why: 'x' }, ctx('Make a new character for the harbour.')), null);
    assert.equal(guard.outside({ op: 'create_persona', name: 'Deckhand', description: '', why: 'x' }, ctx('Make a new persona called Deckhand.')), null);
    assert.ok(guard.outside({ op: 'create_preset', name: 'Wild', why: 'x' }, ctx('Make the card livelier.')));
    assert.equal(guard.outside({ op: 'create_preset', name: 'Wild', why: 'x' }, ctx('Create a preset that is more creative.')), null);
});

test('personas: the one in use by kind, another by name', () => {
    const inUse = { op: 'edit_persona', avatar: null, set: 'x', why: 'x', shown: { avatar: 'user-default.png' } };
    assert.equal(guard.outside(inUse, ctx('Rewrite my persona.')), null);
    const other = { op: 'edit_persona', avatar: '1700-Captain.png', set: 'x', why: 'x' };
    assert.match(guard.outside(other, ctx('Rewrite my persona.')), /Captain Wren/);
    assert.equal(guard.outside(other, ctx('Rewrite Captain Wren.')), null);
});

test('presets: the selected one by kind or setting, another by name', () => {
    assert.equal(guard.outside({ op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 1, why: 'x' }, ctx('Lower the temperature a bit.')), null);
    assert.equal(guard.outside({ op: 'edit_preset_setting', name: 'Default', key: 'top_p', value: 1, why: 'x' }, ctx('Set top p to 0.9.')), null);
    assert.ok(guard.outside({ op: 'edit_preset_setting', name: 'Story', key: 'temperature', value: 1, why: 'x' }, ctx('Lower the temperature a bit.')));
    assert.equal(guard.outside({ op: 'edit_preset_prompt', name: 'Story', identifier: 'main', set: 'x', why: 'x' }, ctx('Tighten the main prompt in Story.')), null);
});

test('words inside other words and accents don\'t fool it', () => {
    const p = { op: 'edit_card', avatar: 'kit.png', field: 'tags', set: ['a'], why: 'x' };
    assert.ok(guard.outside(p, ctx('That was a cardinal mistake.')), '"cardinal" is not "card"');
    const mira = { op: 'edit_card', avatar: 'mira_v2.png', field: 'tags', set: ['a'], why: 'x' };
    assert.equal(guard.outside(mira, { ...ctx('Tags for MÍRA, please.') }), null);
});

// ---- review fixes (Batch 9) ----
const sera = { characters: [{ avatar: 'Seraphina.png', name: 'Seraphina' }], personas: [{ avatar: 'user-default.png', name: 'Wren' }] };
const cur2 = { avatar: 'Seraphina.png', chatId: 'Seraphina - chat', persona: 'user-default.png', preset: 'Default' };
const c2 = text => ({ text, ticked: [], current: cur2, names: sera });

test('words the model writes itself never count as the user naming the preset', () => {
    assert.ok(guard.outside({ op: 'add_preset_prompt', name: 'Default', prompt: { name: 'typo', content: 'x' }, why: 'x' }, c2('Fix the typo in Seraphina\'s description.')));
    assert.ok(guard.outside({ op: 'edit_preset_prompt', name: 'Default', identifier: 'main', set: 'x', why: 'x' }, c2('Make the main character braver.')));
    assert.equal(guard.outside({ op: 'edit_preset_prompt', name: 'Default', identifier: 'main', set: 'x', why: 'x' }, c2('Tighten the main prompt.')), null);
});

test('card words don\'t make chat, preset or persona changes count as asked', () => {
    const add = { op: 'add_message', after: -1, isUser: false, text: 'x', why: 'x', shown: { chatId: 'Seraphina - chat' } };
    const hide = { op: 'hide_messages', indexes: [0, 1, 2], why: 'x', shown: { chatId: 'Seraphina - chat' } };
    const temp = { op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 2, why: 'x' };
    const pers = { op: 'edit_persona', avatar: null, set: 'x', why: 'x', shown: { avatar: 'user-default.png' } };
    assert.ok(guard.outside(add, c2('Rewrite the first message of Seraphina\'s card.')));
    assert.ok(guard.outside(hide, c2('Make her greeting warmer.')));
    assert.ok(guard.outside(temp, c2('Add a line to Seraphina\'s system prompt.')));
    assert.ok(guard.outside(temp, c2('Change the setting of her scenario to a forest.')));
    assert.ok(guard.outside(pers, c2('Make my character Seraphina kinder.')));
    assert.equal(guard.outside({ op: 'edit_card', avatar: 'Seraphina.png', field: 'first_mes', set: 'x', why: 'x' }, c2('Rewrite the first message of Seraphina\'s card.')), null);
});

test('a new thing needs a word for making one and its own kind; its name alone proves nothing', () => {
    const typo = 'Fix the typo in Seraphina\'s description.';
    assert.ok(guard.outside({ op: 'create_preset', name: 'Seraphina', why: 'x' }, c2(typo)));
    assert.ok(guard.outside({ op: 'create_persona', name: 'typo', description: '', why: 'x' }, c2(typo)));
    assert.ok(guard.outside({ op: 'create_lorebook', name: 'the', why: 'x' }, c2(typo)));
    assert.ok(guard.outside({ op: 'create_card', name: 'Zzz', fields: {}, why: 'x' }, c2('Add tags to Seraphina.')));
    assert.ok(guard.outside({ op: 'create_preset', name: 'Zzz', why: 'x' }, c2('Add a line to Seraphina\'s system prompt.')));
    assert.equal(guard.outside({ op: 'create_lorebook', name: 'Harbour', why: 'x' }, c2('Create a lorebook for the harbour.')), null);
});

test('named fields and message numbers narrow it; a card\'s system prompt and post-history need naming', () => {
    const typo = c2('Fix the typo in Seraphina\'s description.');
    assert.ok(guard.outside({ op: 'edit_card', avatar: 'Seraphina.png', field: 'post_history_instructions', set: 'x', why: 'x' }, typo));
    assert.ok(guard.outside({ op: 'edit_card', avatar: 'Seraphina.png', field: 'personality', set: 'x', why: 'x' }, typo));
    assert.ok(guard.outside({ op: 'edit_card', avatar: 'Seraphina.png', field: 'system_prompt', set: 'x', why: 'x' }, c2('Improve the card.')));
    assert.equal(guard.outside({ op: 'edit_card', avatar: 'Seraphina.png', field: 'system_prompt', set: 'x', why: 'x' }, c2('Improve the card\'s system prompt.')), null);
    const shown = { chatId: 'Seraphina - chat' };
    assert.equal(guard.outside({ op: 'edit_message', index: 5, set: 'x', why: 'x', shown }, c2('Fix the typo in message 5.')), null);
    assert.ok(guard.outside({ op: 'hide_messages', indexes: [6], why: 'x', shown }, c2('Fix the typo in message 5.')));
    assert.ok(guard.outside({ op: 'add_message', after: 5, isUser: false, text: 'x', why: 'x', shown }, c2('Fix the typo in message 5.')));
    assert.equal(guard.outside({ op: 'add_message', after: 5, isUser: false, text: 'x', why: 'x', shown }, c2('Add a message after message 5.')), null);
});

// ---- Batch 1 (co-pilot 2): holes found in the audit ----

test('a persona description request does not ask for the card description', () => {
    const card = { op: 'edit_card', avatar: 'kit.png', field: 'description', set: 'x', why: 'x' };
    const persona = { op: 'edit_persona', avatar: null, set: 'x', why: 'x' };
    assert.ok(guard.outside(card, ctx('Make my persona description more detailed.')));
    assert.ok(guard.outside(card, ctx('Make my description more detailed.')));
    assert.equal(guard.outside(persona, ctx('Make my persona description more detailed.')), null);
});

test('"make X nicer" is not a request to create something', () => {
    const mk = op => ({ op, name: 'Whatever', why: 'x' });
    assert.ok(guard.outside({ ...mk('create_card'), fields: {} }, ctx('Make this character\'s greeting nicer.')));
    assert.ok(guard.outside(mk('create_preset'), ctx('Make the preset temperature lower.')));
    assert.ok(guard.outside(mk('create_lorebook'), ctx('Make the lore entry about the castle shorter.')));
    assert.ok(guard.outside({ op: 'create_persona', name: 'X', description: 'y', why: 'x' }, ctx('Make my persona description longer.')));
    assert.ok(guard.outside({ ...mk('create_card'), fields: {} }, ctx('Write a new first message for Kit.')));
});

test('a real request to make something still counts', () => {
    assert.equal(guard.outside({ op: 'create_card', name: 'Mira', fields: {}, why: 'x' }, ctx('Make a new character called Mira.')), null);
    assert.equal(guard.outside({ op: 'create_preset', name: 'Calm', why: 'x' }, ctx('Create a preset for calm stories.')), null);
    assert.equal(guard.outside({ op: 'create_lorebook', name: 'Harbor', why: 'x' }, ctx('Can you make me a lorebook for the harbor town?')), null);
    assert.equal(guard.outside({ op: 'create_persona', name: 'Wren', description: 'y', why: 'x' }, ctx('I need a new persona: a sailor.')), null);
});

test('hyphen ranges cover every message in them', () => {
    assert.deepEqual(guard.numbersIn('hide messages 3-10'), [[3, 10]]);
    const p = { op: 'hide_messages', indexes: [3, 4, 5, 6, 7, 8, 9, 10], why: 'x' };
    assert.equal(guard.outside(p, ctx('Hide messages 3-10.')), null);
});

test('a typed answer to the co-pilot\'s question is read with the request it answers', () => {
    const msgs = [
        { role: 'user', content: 'Fix the typos in the description.' },
        { role: 'assistant', content: 'Grammar too?', ask: { question: 'Fix grammar too?', choices: [] } },
        { role: 'user', content: 'yes' },
    ];
    const text = guard.askedText(msgs);
    assert.match(text, /description/);
    assert.match(text, /yes/);
    assert.equal(guard.outside({ op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'teh', replace: 'the', why: 'x' }, ctx(text)), null);
    // without a question in between, only the last typed message counts
    assert.equal(guard.askedText([{ role: 'user', content: 'one' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'two' }]), 'two');
    // a picked choice doesn't count as typed
    assert.equal(guard.askedText([{ role: 'user', content: 'Fix Kit' }, { role: 'assistant', content: '?', ask: { question: 'Q', choices: ['A'] } }, { role: 'user', content: '(My answer)', answer: true }]), 'Fix Kit');
});

// ---- Batch 2 (co-pilot 2) ----
test('entries of a lorebook made in this session belong to the request', () => {
    const entry = { op: 'add_lorebook_entry', book: 'Harbor Town', entry: { keys: ['a'], content: 'b' } };
    const c = { text: 'Make a new lorebook about a fishing village with two entries', ticked: [], current: {}, names: {} };
    assert.match(guard.outside(entry, c) || '', /Harbor Town/, 'not without knowing it was made here');
    assert.equal(guard.outside(entry, { ...c, made: { lorebook: ['Harbor Town'], preset: [] } }), null);
    assert.equal(guard.outside({ op: 'edit_preset_setting', name: 'Short', key: 'temperature', value: 1 }, { ...c, text: 'Make a new preset with shorter replies', made: { lorebook: [], preset: ['Short'] } }), null);
    // the kind must still be what the user talks about now
    assert.match(guard.outside(entry, { ...c, text: 'Fix my persona', made: { lorebook: ['Harbor Town'], preset: [] } }) || '', /Harbor Town/);
});

test('what was made: creates of this reply that were asked for, and applied ones of the session', () => {
    const asked = { text: 'Make a new lorebook', ticked: [], current: {}, names: { lorebooks: ['Old'], presets: [] } };
    const now = [{ op: 'create_lorebook', name: 'A' }, { op: 'create_preset', name: 'Nobody asked' }];
    const msgs = [{ role: 'assistant', proposals: [{ op: 'create_lorebook', name: 'B', state: 'applied' }, { op: 'create_lorebook', name: 'C', state: 'pending' }, { op: 'create_preset', name: 'D', state: 'undone' }] }];
    assert.deepEqual(guard.madeHere(now, msgs, asked), { lorebook: ['B', 'A'], preset: [] });
    // one that exists isn't new (whatever the case); unknown lists: nothing is assumed
    assert.deepEqual(guard.madeHere([{ op: 'create_lorebook', name: 'OLD' }], [], asked), { lorebook: [], preset: [] });
    assert.deepEqual(guard.madeHere(now, [], { ...asked, names: {} }), { lorebook: [], preset: [] });
});

test('"yes" to a question asked in plain words is read with the request before it', () => {
    const msgs = last => [{ role: 'user', content: 'Make a new lorebook about the sea' }, { role: 'assistant', ...last }, { role: 'user', content: 'yes' }];
    assert.match(guard.askedText(msgs({ content: 'My plan: five entries. Go ahead?' })), /new lorebook/);
    assert.match(guard.askedText(msgs({ content: '進めてもいいですか？' })), /new lorebook/);
    assert.equal(guard.askedText(msgs({ content: 'Here is the plan.' })), 'yes');
});

test('review: long texts are no work', () => {
    const t0 = Date.now();
    guard.makes('make new add write start '.repeat(8000), ['card']);
    assert.ok(Date.now() - t0 < 200, String(Date.now() - t0));
});

test('a regex for the preset in use: asked for by "regex", or by what happens to a part of the replies', () => {
    const rx = { op: 'add_preset_regex', name: 'Default', title: 't', pattern: 'x', where: 'screen', why: 'x' };
    for (const t of ['Make a regex for the status block.', 'Hide the <status> tag, please.', 'Put the status block in a box.', 'Sembunyikan blok status.', '正規表現を作って', '상태 블록을 숨겨줘', '帮我写一个正则']) assert.equal(guard.outside(rx, ctx(t)), null, t);
    assert.ok(guard.outside(rx, ctx('Make Kit more cheerful.')));
    assert.ok(guard.outside({ ...rx, name: 'Other' }, ctx('Make a regex for the status block.')));
    assert.ok(guard.outside({ op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 2, why: 'x' }, ctx('Hide the status tag.')), 'only regexes');
});
