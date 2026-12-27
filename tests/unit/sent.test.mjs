// What the AI really gets (shared/sent.js, Batch 40). tests/app/sent40.mjs compares it with SillyTavern's own code and with a stand-in service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, kindOf, namedKey, textOf, inChat, take, squash, process as processed, finish, turned, asReal, meter, round, sample, example, groupOf, renamed } from '../../shared/sent.js';

const m = (role, text, more = {}) => ({ role, name: '', id: '', tokens: text.length, tools: false, parts: [{ piece: { id: text, kind: 'prompt', name: text, tokens: text.length }, text, pre: '', sep: '', was: role }], ...more });
const line = l => l.map(x => `${x.role[0]}:${textOf(x).replace(/\n+/g, '+')}`).join(' ');
const PROMPT = () => [m('system', 'Main'), m('system', 'Card'), m('assistant', 'Hello'), m('user', 'Hi'), m('system', 'Note'), m('assistant', 'Reply'), m('user', 'New'), m('system', 'End')];

test('the kinds of post-processing, by SillyTavern\'s values', () => {
    assert.equal(kindOf('semi_tools')[2], 'Semi-strict'); assert.equal(kindOf('claude')[2], 'Merge'); assert.equal(kindOf('what')[2], 'None'); assert.equal(kindOf(undefined)[2], 'None'); assert.equal(KINDS.length, 5);
    assert.equal(line(processed(PROMPT(), '')), 's:Main s:Card a:Hello u:Hi s:Note a:Reply u:New s:End');
    assert.equal(line(processed(PROMPT(), 'merge')), 's:Main+Card a:Hello u:Hi s:Note a:Reply u:New s:End');
    assert.equal(line(processed(PROMPT(), 'semi_tools')), 's:Main+Card a:Hello u:Hi+Note a:Reply u:New+End');
    assert.equal(line(processed(PROMPT(), 'strict')), 's:Main+Card u:[Start a new chat] a:Hello u:Hi+Note a:Reply u:New+End');
    assert.equal(line(processed(PROMPT(), 'single', { charName: 'Mira', userName: 'Fox' })), 'u:Main+Card+Mira: Hello+Fox: Hi+Note+Mira: Reply+Fox: New+End');
});
test('joined pieces keep their name, and who said them at first', () => {
    const out = processed(PROMPT(), 'semi'), last = out.at(-1); assert.deepEqual(last.parts.map(p => p.piece.name), ['New', 'End']); assert.equal(turned(last, last.parts[1]), true); assert.equal(turned(last, last.parts[0]), false); assert.equal(textOf(last), 'New\n\nEnd');
    const mine = PROMPT(), before = JSON.stringify(mine); processed(mine, 'strict'); squash(mine); assert.equal(JSON.stringify(mine), before, 'what is given in stays as it was');
});
test('squashing: only System without a name, one line break, not the start of the chat', () => {
    assert.equal(line(squash(PROMPT())), 's:Main+Card a:Hello u:Hi s:Note a:Reply u:New s:End'); assert.equal(textOf(squash(PROMPT())[0]), 'Main\nCard');
    assert.equal(line(squash([m('system', 'A'), m('system', 'Start', { id: 'newMainChat' }), m('system', 'B'), m('system', 'C', { name: 'example_user' }), m('system', 'D')])), 's:A s:Start s:B s:C s:D');
    assert.equal(line(finish(PROMPT(), { squashed: true, type: 'semi' })), 's:Main+Card a:Hello u:Hi+Note a:Reply u:New+End');
});
test('in the chat: by depth, then the order, then who says it, then the list; extensions at 100 behind them', () => {
    const p = (identifier, role, injection_order, injection_depth = 1) => ({ identifier, role, content: identifier, injection_position: 1, injection_depth, injection_order });
    const at = inChat([p('A', 'system', 100), p('B', 'assistant', 100), p('C', 'user', 100), p('D', 'system', 100), p('E', 'system', 50), p('F', 'assistant', 200), p('G', 'system', 100, 0), { identifier: 'list', role: 'system', content: 'x', injection_position: 0 }], { customDepthWI_1_0: { value: ' Lore ', position: 1, depth: 1, role: 0 }, other: { value: 'x', position: 0, depth: 1, role: 0 } });
    // (the newest first: turned round it is the order the AI reads)
    assert.deepEqual([...at.get(1)].reverse().map(x => x.texts.map(t => t.text).join('+')), ['E', 'B', 'C', 'A+D+Lore', 'F']); assert.deepEqual(at.get(0).map(x => x.texts[0].id), ['G']);
});
test('SillyTavern\'s messages become pieces that know where they come from', () => {
    const flat = [{ top: 'main', id: 'main', role: 'system', content: 'Write.', tokens: 5 }, { top: 'main', id: 'authorsNote', role: 'system', content: 'Note.', tokens: 4 }, { top: 'worldInfoBefore', id: 'worldInfoBefore', role: 'system', content: 'The pier.', tokens: 6 }, { top: 'charDescription', id: 'charDescription', role: 'system', content: '', tokens: 0 },
        { top: 'chatHistory', id: 'newMainChat', role: 'system', content: '[Start]', tokens: 3 }, { top: 'chatHistory', id: 'chatHistory-2', role: 'assistant', content: 'Hello', tokens: 3 }, { top: 'chatHistory', id: 'chatHistory-3', role: 'system', content: 'Rain.\nLore of the pier.', tokens: 10 }, { top: 'chatHistory', id: 'chatHistory-4', role: 'user', content: 'Hi', tokens: 2 }];
    const run = { prompts: [{ identifier: 'rules', content: 'Rain.', role: 'system', injection_position: 1, injection_depth: 1, injection_order: 100 }], chat: new Map([[4, { inserted: false }], [3, { inserted: true }], [2, { inserted: false }], [1, { inserted: false }]]) };
    const out = take({ flat, run, ext: { customDepthWI_1_0: { value: 'Lore of the pier.', position: 1, depth: 1, role: 0 } }, chat: [{ name: 'Mira' }, { name: 'x', is_system: true }, { name: 'Mira' }, { name: 'Fox' }], names: new Map([['rules', { name: 'Rules' }], ['main', { name: 'Main prompt' }]]), lore: { worldInfoBefore: [{ name: 'Pier' }] } });
    assert.deepEqual(out.map(x => x.parts.map(p => [p.piece.kind, p.piece.name, p.piece.mes ?? null])), [[['prompt', 'Main prompt', null]], [['note', "Author's note", null]], [['lore', 'Lorebooks', null]], [['help', 'Start of the chat', null]], [['chat', 'Mira', 2]], [['prompt', 'Rules', null], ['lore', 'Lorebook', null]], [['chat', 'Fox', 3]]]);
    const spot = out[5]; assert.equal(textOf(spot), 'Rain.\nLore of the pier.'); assert.equal(spot.parts[0].piece.depth, 1); assert.equal(spot.parts.reduce((s, p) => s + p.piece.tokens, 0), 10); assert.deepEqual(out[2].parts[0].piece.entries, [{ name: 'Pier' }]);
    // (a text that is not what we thought: it stays whole, nothing is made up)
    const odd = take({ flat: [{ ...flat[6], content: 'Something else' }], run }); assert.equal(textOf(odd[0]), 'Something else'); assert.equal(odd[0].parts.length, 1);
});
test('joined prompts are told apart, also with empty lines between them', () => {
    const p = (identifier, content) => ({ identifier, role: 'user', content, injection_position: 1, injection_depth: 0, injection_order: 100 });
    for (const [a, b] of [['One.', 'Two.'], ['One.\n\n', 'Two.'], ['One.', '\n  Two.\n'], ['One.  \n', '\n\nTwo.']]) {
        const prompts = [p('a', a), p('b', b)], content = `${a}\n${b}`.trim(), out = take({ flat: [{ top: 'chatHistory', id: 'chatHistory-1', role: 'assistant', name: 'Mira', content: 'Hi', tokens: 3 }, { top: 'chatHistory', id: 'chatHistory-2', role: 'user', content, tokens: 9 }], run: { prompts, chat: new Map([[1, { inserted: false }], [2, { inserted: true }]]) }, own: s => s, chat: [{ name: 'Mira' }], names: new Map([['a', { name: 'A' }], ['b', { name: 'B' }]]) });
        assert.deepEqual(out[1].parts.map(x => x.piece.id), ['a', 'b'], JSON.stringify([a, b])); assert.equal(textOf(out[1]), content);
    }
});
test('names of extensions\' texts', () => {
    assert.deepEqual(['customDepthWI_4_0', '2_floating_prompt', 'PERSONA_DESCRIPTION', 'DEPTH_PROMPT', '1_memory', '3_vectors', 'my_ext'].map(k => namedKey(k).name), ['Lorebook', "Author's note", 'You', "Character's note", 'Summary', 'Vector Storage', 'my ext']); assert.equal(namedKey('').name, 'Extension');
});
test('what an extension changed at the last moment is taken as it went out', () => {
    const r = asReal(PROMPT(), [{ role: 'system', content: 'Main' }, { role: 'system', content: 'Other' }, { role: 'user', content: 'New' }]); assert.equal(line(r.messages), 's:Main s:Other u:New'); assert.equal(r.changed, 1); assert.equal(r.messages[1].parts[0].piece.name, 'From an extension'); assert.ok(r.gone > 0);
    const one = asReal(PROMPT(), PROMPT().map((x, i) => ({ role: x.role, content: i === 3 ? 'Hi, longer' : textOf(x) }))); assert.equal(textOf(one.messages[3]), 'Hi, longer'); assert.deepEqual([one.messages[3].parts[0].piece.name, one.messages[3].parts[0].piece.changed, one.changed, one.gone], ['Hi', true, 1, 0]);
    const neat = asReal([m('user', 'a  b ')], [{ role: 'user', content: 'a b' }]); assert.equal(textOf(neat.messages[0]), 'a b'); assert.deepEqual([neat.changed, neat.messages[0].parts[0].piece.changed], [0, undefined]);
    const all = asReal(PROMPT(), PROMPT().map(x => ({ role: x.role, content: textOf(x) }))); assert.equal(all.changed + all.gone, 0);
});
test('the meter: what fills it, what is cut off, how much still fits', () => {
    const chat = Array.from({ length: 12 }, (_, i) => ({ is_system: i === 3 })), say = i => m(i % 2 ? 'user' : 'assistant', 'x'.repeat(100), { parts: [{ piece: { kind: 'chat', mes: i, tokens: 100 }, text: 'x', pre: '', sep: '', was: 'user' }] });
    const r = meter([m('system', 'x'.repeat(300)), ...[5, 6, 7, 8, 9, 10, 11].map(say)], { max: 2000, reply: 200, chat }); assert.deepEqual([r.used, r.pct, r.first, r.last, r.count, r.cut, r.hidden, r.free, r.more], [1000, 60, 5, 11, 7, 4, 1, 800, 8]); assert.equal(r.sums.chat, 700); assert.equal(r.biggest[0].tokens, 300);
    assert.equal(meter([], {}).pct, 0); assert.equal(meter([m('system', 'x'.repeat(5000))], { max: 100 }).pct, 100); assert.deepEqual([999, 1500, 12345].map(round), ['999', '1.5k', '12k']); assert.equal(groupOf({ kind: 'persona' }), 'card');
});
test('the names a service gets instead of SillyTavern\'s', () => {
    const roles = ['system', 'user', 'system', 'assistant'];
    assert.equal(renamed('nanogpt', true, roles), ''); assert.equal(renamed('makersuite', true, roles), 'Gemini calls the Assistant "model". Gemini gets System messages after the first ones as User.');
    assert.equal(renamed('claude', false, ['system', 'user']), 'Claude gets System messages as User.'); assert.equal(renamed('claude', true, ['system', 'user', 'assistant']), '');
});
test('a small picture of it: beginning, what was put into the chat, the end', () => {
    const chat = i => m(i % 2 ? 'user' : 'assistant', `c${i}`, { parts: [{ piece: { kind: 'chat', mes: i }, text: `c${i}`, pre: '', sep: '', was: '' }] }), l = [m('system', 'A'), m('system', 'B'), m('system', 'C'), ...Array.from({ length: 30 }, (_, i) => chat(i)), m('system', 'Late'), chat(31)], s = sample(l);
    assert.ok(s.length <= 7); assert.equal(textOf(s[0]), 'A'); assert.ok(s.some(x => textOf(x) === 'Late')); assert.equal(textOf(s.at(-1)), 'c31'); assert.ok(sample(example()).length >= 5); assert.equal(sample(PROMPT().slice(0, 3)).length, 3);
});
