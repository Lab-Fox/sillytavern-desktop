// What held an agent back that sat in Co-pilot's seat (Batch 95): results that said nonsense, guides in another format, old results that
// looked like new ones, and numbers about a chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), D = '../../addons/copilot/', protocol = require(`${D}protocol.cjs`), native = require(`${D}native.cjs`), stats = require(`${D}stats.cjs`), books = require(`${D}playbooks.cjs`), show = require(`${D}material.cjs`);

test('every kind of change is called by its name', () => {
    assert.equal(protocol.targetText({ op: 'install_extension', shown: { name: 'Word count', folder: 'word-count' } }), 'the extension "Word count"');
    for (const op of Object.keys(protocol.OPS)) assert.doesNotMatch(protocol.targetText({ op, name: 'N', avatar: 'a.png', book: 'B', uid: 1, index: 1, indexes: [1], identifier: 'i', key: 'k', field: 'f', setting: 's', folder: 'f', what: 'preset', find: 'a', replace: 'b', after: 1, to: 2, regex: 'r', title: 't', entry: {}, prompt: {}, shown: { name: 'x', plugin: { name: 'x' } } }), /undefined/, op);
});
test('a guide becomes calls for a model with tools', () => {
    assert.equal(native.asCalls('Send {"tool": "try_extension", "args": {"name": "A", "files": {"index.js": "if (a) { b(\\"}\\"); }"}}} now.'), 'Send try_extension({"name": "A", "files": {"index.js": "if (a) { b(\\"}\\"); }"}}) now.');
    assert.equal(native.asCalls('{"op": "install_extension", "why": "..."} and {"tool": "read_look", "args": {}}'), 'install_extension({"why": "..."}) and read_look()');
    assert.equal(native.asCalls('{"tool": "count_words"} {"op": "nothing_of_ours"} {"tool": "read_look"'), '{"tool": "count_words"} {"op": "nothing_of_ours"} {"tool": "read_look"', 'what isn\'t ours, or never ends, stays');
    for (const p of books.builtIns()) { const t = native.asCalls(books.block(p)); for (const m of t.matchAll(/\{"(?:tool|op)": ?"([a-z_]+)"/g)) assert.ok(!Object.hasOwn(protocol.TOOLS, m[1]) && !Object.hasOwn(protocol.OPS, m[1]), `${p.name}: ${m[0]}`); assert.doesNotMatch(t, /not in your list/, p.name); }
});
test('a look has its colors beside its name, as the guide shows it', () => {
    const t = native.tools('change_look').find(x => x.function.name === 'change_look'); assert.ok(t.function.parameters.properties.text && !t.function.parameters.properties.values);
    const r = protocol.parse(native.toReply({ text: 'A look.', toolCalls: [{ name: 'change_look', args: { name: 'Old', text: '#ffffff' } }] }).text); assert.equal(r.reply.proposals[0].values.text, '#ffffff');
});
const look = { role: 'lookup', content: '<lookup_results>\nread_preset {"name":"Harbor"}:\nOld text.\n</lookup_results>', sizes: [41], summary: ['Read preset Harbor'] }, ask = { role: 'assistant', content: '', lookups: [{ tool: 'read_preset', args: { name: 'Harbor' } }] };
const change = (x, state = 'applied') => ({ role: 'assistant', content: 'I change it.', proposals: [{ op: 'edit_preset_prompt', name: 'Harbor', identifier: 'hook', find: 'a', replace: 'b', state, ...x }] });
test('a result says what was changed since', () => {
    const S = (...l) => protocol.staleText([ask, look, ...l], 1);
    assert.match(S(change()), /Changed since then.*preset "Harbor" hook/); assert.equal(S(change({}, 'pending')), ''); assert.equal(S(change({}, 'rejected')), ''); assert.equal(S(change({ name: 'Other' })), '');
    const m = [{ role: 'user', content: 'x' }, ask, { ...look, stale: S(change()) }, change(), { role: 'user', content: 'y' }];
    for (const h of [protocol.history(m, { current: false, whole: Infinity }), native.history(m, { current: false, whole: Infinity }), protocol.history(m.slice(0, 4)), native.history(m.slice(0, 4))]) assert.match(JSON.stringify(h), /Changed since then/);
});
test('the code it wrote stays with a big context, and goes with a small one', () => {
    const m = [{ role: 'user', content: 'x' }, { role: 'assistant', content: '', lookups: [{ tool: 'try_extension', args: { name: 'A', files: { 'index.js': 'MY CODE' }, test: 'MY TEST' } }] }, look, { role: 'user', content: 'y' }];
    for (const H of [protocol.history, native.history]) { assert.match(JSON.stringify(H(m, { current: false, whole: Infinity, code: true })), /MY CODE.*MY TEST/); assert.doesNotMatch(JSON.stringify(H(m, { current: false, whole: Infinity })), /MY CODE/); }
});
test('the chat in numbers: endings, beginnings, phrases', () => {
    const msg = (i, isUser, text) => ({ index: i, isUser, isSystem: false, text }), chat = Array.from({ length: 40 }, (_, i) => msg(i, i % 2 === 1, i % 2 ? `I do thing ${i}.` : `*Oda looked up at row ${i}. A shiver ran down her spine ${i % 4 ? 'again' : 'slowly'}.* "${i < 30 ? 'What now?' : 'Go.'}"`));
    const t = stats.text(chat); assert.match(t, /Messages of the AI: 20/); assert.match(t, /end with a question: 15 of 20 \(75%\)/); assert.match(t, /"oda looked up" 20 times/); assert.match(t, /"a shiver ran down her spine": in 20 replies/);
    assert.equal((t.match(/shiver ran down/g) || []).length, 1, 'parts of a phrase aren\'t listed again'); assert.match(stats.text(chat, { from: 30, to: 39 }), /end with a question: 0 of 5/); assert.match(stats.text([]), /no messages/); assert.match(stats.text(chat.slice(0, 4)), /Too few/);
    const long = Array.from({ length: 3000 }, (_, i) => msg(i, i % 2 === 1, Array.from({ length: 150 }, (_, k) => `w${(i * 31 + k * 7) % 997}`).join(' '))), t0 = Date.now(); stats.text(long); assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
});
test('keys that are only tried', () => assert.match(show.scan({ chatId: 'c', text: true, keys: [{ key: 'drowned bell', hit: { message: -1 }, far: null }, { key: 'mole', hit: null, far: null }] }), /message you gave[\s\S]*"drowned bell": fits\n- "mole": fits nowhere/));
test('a refused change stays in what is replayed, with the reason', () => {
    const m = [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'I change it.', dropped: [{ index: 0, error: 'proposals[0] (edit_card): no such card.', was: { op: 'edit_card', avatar: 'a.png', field: 'scenario', set: 'New.' } }] }];
    assert.match(JSON.stringify(native.history(m)), /"name":"edit_card".*Refused, the user never saw it: proposals\[0\]/); assert.match(protocol.history(m)[1].content, /refused, the user never saw it/);
});
test('tools say what they do, and what they need', () => {
    const all = Object.fromEntries(native.tools('change_look install_extension install_plugin').map(t => [t.function.name, t.function]));
    for (const n of ['edit_message', 'delete_lorebook_entry', 'install_extension', 'change_look', 'edit_card']) assert.ok(all[n].description.length > 25 && /[a-z]/.test(all[n].description), `${n}: ${all[n].description}`);
    assert.ok(all.add_lorebook_entry.parameters.required.includes('content') && all.add_preset_prompt.parameters.required.includes('prompt_name') && !/^Also/.test(all.add_lorebook_entry.description));
});
test('a sentence taken out everywhere leaves nothing of itself, and comes back exactly', () => {
    const R = require(`${D}replace.cjs`), out = (text, find) => { const r = R.swap(text, { find, replace: '' }); assert.equal(R.back(r.text, r.hits), text, `back: ${text}`); return r.text; };
    assert.equal(out('*Oda moved. A shiver ran.*', 'Oda moved.'), '*A shiver ran.*'); assert.equal(out('*Oda moved. A shiver ran.*', 'A shiver ran.'), '*Oda moved.*');
    assert.equal(out('*A shiver ran.*\n\n"Go," she said.', 'A shiver ran.'), '"Go," she said.'); assert.equal(out('"Go," she said.\n\n* A shiver ran. *', 'A shiver ran.'), '"Go," she said.'); assert.equal(out('One.\n\n*Gone.*\n\nTwo.', 'Gone.'), 'One.\n\nTwo.');
    assert.equal(out('"What now?" "Go."', 'What now?'), '"Go."'); assert.equal(out('A very big, very old door', 'very'), 'A big, old door'); assert.equal(out('Hello, Ann!', 'Ann'), 'Hello,!'); assert.equal(out('Gone. Gone. Stay.', 'Gone.'), 'Stay.');
    assert.equal(out('**Gone.** Stay', 'Gone.'), 'Stay'); assert.equal(out('a\r\n\r\n*Gone.*\r\n\r\nb', 'Gone.'), 'a\r\n\r\nb'); assert.equal(out('Gone.', 'Gone.'), ''); assert.equal(out('x = f(a) * (b)', 'zz'), 'x = f(a) * (b)'); assert.equal(R.swap('the mill', { find: 'mill', replace: 'quay' }).text, 'the quay');
    const marks = ['*', '"', ' ', '\n', '.', 'Gone.', 'word', '“', '”', '(', ')', '_', '\r\n']; let seed = 7; const next = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 5000; i++) out(Array.from({ length: 1 + next(14) }, () => marks[next(marks.length)]).join(''), 'Gone.');
});
