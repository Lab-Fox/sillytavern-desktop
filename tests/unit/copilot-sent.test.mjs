// What a reply was made from (addons/copilot/sent.cjs), and a chat's lorebook
// keys (addons/copilot/keys.cjs): made-up chats, no SillyTavern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const sent = require('../../addons/copilot/sent.cjs');
const keys = require('../../addons/copilot/keys.cjs');

const SET = { depth: 2, includeNames: true, caseSensitive: false, wholeWords: false, recursive: true };
const E = (uid, ks, text, more = {}) => ({ book: 'Harbor', uid, comment: `Entry ${uid}`, keys: ks, secondary: [], constant: false, disabled: false, position: 0, text, ...more });
const CHAT = Array.from({ length: 60 }, (_, i) => ({ index: i, name: i % 2 ? 'Wren' : 'Brindle', isUser: i % 2 === 1, isSystem: false, text: i === 12 ? 'She puts the sealed letter into the blue tin.' : `The tide turns again at the old harbor, hour ${i}.` }));
const ENTRIES = [E(0, ['ferry'], 'The ferry Marigold is older than the harbour wall.'), E(1, ['tide'], 'Spring tides flood the lower street.'), E(2, [], 'It is always autumn in Saltmarsh.', { constant: true })];
const DESC = 'Brindle is a weathered ferry pilot with a tin of peppermints.', NOTE = '[Write in the past tense.]';
// a record as SillyTavern keeps it, with messages from .. 57 for the reply 58
const REC = (from, more = {}) => ({ index: 58, name: 'Brindle', api: 'custom', model: 'some-model', preset: 'House', maxContext: 8192, swipes: { count: 1, shown: 0 }, mainApi: 'openai',
    strings: { description: DESC, personality: '', scenario: 'A pier at night that is not in the prompt.', persona: 'Wren is a courier in a hurry.', examples: '', authorsNote: NOTE, summary: '', vectors: '' },
    messages: [{ role: 'system', text: 'Write the next reply.' }, { role: 'system', text: ENTRIES[1].text }, { role: 'system', text: DESC }, { role: 'system', text: 'Wren is a courier in a hurry.' }, { role: 'system', text: ENTRIES[2].text },
        ...CHAT.slice(from, 56).map(m => ({ role: m.isUser ? 'user' : 'assistant', text: m.text })), { role: 'system', text: NOTE }, ...CHAT.slice(56, 58).map(m => ({ role: m.isUser ? 'user' : 'assistant', text: m.text })), { role: 'system', text: 'Keep it short.' }], ...more });
const go = (rec, more = {}) => sent.analyze(rec, { chat: CHAT.slice(0, 58), entries: ENTRIES, settings: SET, ...more });

const said = a => [a.chat.sent, a.chat.notSent, a.chat.hidden, a.chat.altered, a.chat.hiddenSince];
test('which messages were sent, and which the AI never got', () => {
    assert.deepEqual(said(go(REC(30))), ['30 to 57', '0 to 29', '', '', '']);
    assert.deepEqual(said(go(REC(0))), ['0 to 57', '', '', '', '']);
    assert.match(sent.sentLine(go(REC(0))), /^All 58 messages before reply 58 were sent\.$/);
    // hidden ones: not sent, and said so; or sent then and hidden since
    const hide = n => CHAT.slice(0, 58).map(m => (m.index < n ? { ...m, isSystem: true } : m));
    const h = go(REC(40), { chat: hide(40) });
    assert.deepEqual(said(h), ['40 to 57', '0 to 39', '0 to 39', '', '']);
    assert.match(sent.sentLine(h), /40 to 57[\s\S]*NOT sent: 0 to 39[\s\S]*hidden: 0 to 39/i);
    assert.deepEqual(said(go(REC(0), { chat: hide(40) })), ['0 to 57', '', '', '', '0 to 39']);
});

test('review: short messages, also at the start, and chats of nothing else', () => {
    const chat = CHAT.slice(0, 58).map(m => (m.index === 0 ? { ...m, text: 'Hi there.' } : m.index === 1 ? { ...m, text: '你好，你是谁？' } : m));
    const rec = REC(0); rec.messages.forEach(m => { if (m.text === CHAT[0].text) m.text = 'Hi there.'; if (m.text === CHAT[1].text) m.text = '你好，你是谁？'; });
    assert.equal(go(rec, { chat }).chat.notSent, '');
    const brief = Array.from({ length: 100 }, (_, i) => ({ index: i, name: i % 2 ? 'Wren' : 'Brindle', isUser: i % 2 === 1, isSystem: false, text: ['Yes.', 'No.', 'Ha!', 'Ok.'][i % 4] }));
    const r = REC(58); r.index = 100; r.messages = [{ role: 'system', text: 'Yes. No. Ha! Ok.' }, ...brief.slice(90).map(m => ({ role: m.isUser ? 'user' : 'assistant', text: m.text }))];
    assert.deepEqual(said(go(r, { chat: brief })).slice(0, 2), ['90 to 99', '0 to 89']);
});

test('review: edited, renamed, or shortened by a script: "in another form", never "not sent"', () => {
    const edited = CHAT.slice(0, 58).map(m => (m.index < 3 ? { ...m, text: 'Rewritten afterwards, with other words.' } : m));
    assert.deepEqual(said(go(REC(0), { chat: edited })), ['0 to 57', '', '', '0 to 2', '']);
    const renamed = CHAT.slice(0, 58).map(m => ({ ...m, text: m.index < 45 ? m.text.replace('harbor', 'quay') : m.text }));
    assert.deepEqual(said(go(REC(0), { chat: renamed })).slice(0, 2), ['0 to 57', '']);
    const summed = REC(0); summed.messages.forEach((m, i) => { if (m.role !== 'system' && i < 50) m.text = '<sum>tide</sum>'; });
    assert.equal(go(summed).chat.notSent, '');
    // and some really weren't sent
    const both = go(REC(30), { chat: CHAT.slice(0, 58).map(m => (m.index > 29 && m.index < 33 ? { ...m, text: 'Rewritten afterwards, with other words.' } : m)) });
    assert.deepEqual(said(both).slice(0, 4), ['30 to 57', '0 to 29', '', '30 to 32']);
    assert.match(sent.sentLine(both), /another form[^\n]*30 to 32/);
});

test('review: a sentence that also stands in an example or a header proves nothing', () => {
    const rec = REC(20);
    rec.messages.splice(1, 0, { role: 'system', text: `Example: ${CHAT[13].text} And then she leaves.` }, { role: 'system', name: 'example_user', text: CHAT[7].text });
    assert.deepEqual(said(go(rec)).slice(0, 2), ['20 to 57', '0 to 19']);
    const head = 'STATUS | place: the old harbor | weather: rain | mood: calm | time: night | ';
    const chat = CHAT.slice(0, 58).map(m => ({ ...m, text: `${head}${m.text} ${'She looks out over the water. '.repeat(4)}${m.index}` }));
    const r = REC(0); r.messages = [{ role: 'system', text: `Begin with: ${head}` }, ...chat.map((m, i) => ({ role: m.isUser ? 'user' : 'assistant', text: i < 40 ? m.text.replace(head, '') : m.text }))];
    assert.equal(go(r, { chat }).chat.notSent, '');
});

test('one text for all (text completion), names in front, the same words again and again', () => {
    const one = (from, more = {}) => { const r = REC(from, more); r.messages = [{ role: null, text: r.messages.map(m => `### ${m.role}:\n${m.text}`).join('\n') }]; r.mainApi = 'textgenerationwebui'; r.messagesCount = 58 - from; return r; };
    assert.deepEqual(said(go(one(30))).slice(0, 2), ['30 to 57', '0 to 29']);
    const chat = CHAT.slice(0, 58).map(m => (m.index === 0 ? { ...m, text: 'Hi.' } : m.index < 4 ? { ...m, text: 'Rewritten afterwards, with other words.' } : m));
    assert.equal(go(one(0), { chat }).chat.notSent, '', 'SillyTavern\'s own count says they were in');
    const named = REC(30);
    named.messages = named.messages.map(m => (m.role === 'user' ? { ...m, text: `Wren: ${m.text}` } : m));
    assert.deepEqual(said(go(named)).slice(0, 4), ['30 to 57', '0 to 29', '', '']);
    const same = CHAT.slice(0, 58).map(m => ({ ...m, text: 'The very same words as always, every time.' }));
    const r = REC(58); r.messages = same.slice(38).map(m => ({ role: m.isUser ? 'user' : 'assistant', text: m.text }));
    assert.deepEqual(said(go(r, { chat: same })).slice(0, 2), ['38 to 57', '0 to 37']);
});

test('review: a record that doesn\'t fit the chat says so', () => {
    const a = go(REC(30), { chat: CHAT.slice(0, 58).map(m => ({ ...m, text: `Quite another story, part ${m.index}.` })) });
    assert.equal(a.fits, false);
    assert.match(sent.text(a, { total: 1, parts: {} }), /doesn't fit the messages/);
    assert.equal(go(REC(30)).fits, true);
});

test('review: the text of the chat is the one that was sent', () => {
    const rec = REC(30); rec.messages.find(m => m.text === CHAT[40].text).text = 'The tide turns (shortened).';
    const a = go(rec);
    assert.ok(a.chatText.some(x => x[1] === '#40 Brindle: The tide turns (shortened).'));
});

test('review: entries: not by a word of the chat, macros don\'t hide them, unknown is said', () => {
    const list = [...ENTRIES, E(10, ['x'], 'the old harbor'), E(11, ['y'], 'It is {{time}} and the gulls of Saltmarsh are awake.', { constant: true }), E(12, ['z'], '{{random::a::b}}')];
    const rec = REC(30); rec.messages.splice(2, 0, { role: 'system', text: 'It is 9:41 PM and the gulls of Saltmarsh are awake.' });
    assert.deepEqual(go(rec, { entries: list }).entries.map(e => e.uid), [1, 2, 11]);
    assert.match(sent.text(go(REC(30), { entries: [] }), { total: 1, parts: {} }), /No entry[^\n]*recognised/);
});

test('review: the persona and the Character\'s Note wherever they stand', () => {
    const rec = REC(30); rec.strings.persona = ''; rec.now = { persona: 'Wren is a courier in a hurry.', characterNote: 'It rains.' };
    rec.messages.push({ role: 'system', text: 'It rains.' });
    const a = go(rec);
    assert.ok(a.parts.some(p => p.key === 'persona'));
    assert.deepEqual(a.parts.find(p => p.key === 'notes').of, ['Author\'s Note', 'Character\'s Note']);
});

test('parts: only what is really in the prompt; entries with their reason', () => {
    const a = go(REC(30));
    const part = k => a.parts.find(p => p.key === k);
    assert.deepEqual(a.parts.map(p => p.key), ['chat', 'card', 'persona', 'lorebooks', 'notes', 'other']);
    assert.equal(part('card').text, DESC);
    assert.deepEqual(part('card').of, ['description'], 'the scenario isn\'t in it');
    assert.deepEqual(part('notes').of, ['Author\'s Note']);
    assert.deepEqual(a.entries.map(e => [e.uid, e.why]), [[1, 'the key "tide" is in message 57'], [2, 'constant']]);
    assert.match(part('other').text, /Write the next reply\.[\s\S]*Keep it short\./);
    assert.doesNotMatch(part('other').text, /peppermints|Spring tides|The tide turns|past tense/);
});

test('in words: shares, what wasn\'t sent, against the reply before', () => {
    const before = go(REC(28, { index: 56, messages: REC(28).messages.filter(m => m.text !== ENTRIES[1].text).concat([{ role: 'system', text: ENTRIES[0].text }]) }));
    const t = sent.text(go(REC(30)), { total: 2000, parts: { chat: 1400, card: 200, persona: 50, lorebooks: 100, notes: 20, other: 230 } }, before);
    assert.match(t, /Reply 58 \(Brindle\)[^\n]*some-model[^\n]*House/);
    assert.match(t, /2,000 tokens[^\n]*8,192/);
    assert.match(t, /Chat: 1,400 tokens \(70 %\)/);
    assert.match(t, /NOT sent: 0 to 29/);
    assert.match(t, /Harbor 1 "Entry 1": the key "tide" is in message 57/);
    assert.match(t, /Against the reply before \(56\)[^\n]*new[^\n]*Harbor 1 "Entry 1"[^\n]*gone[^\n]*Harbor 0 "Entry 0"/);
});

test('a swipe, an unknown record, pictures', () => {
    assert.match(sent.text(go(REC(30, { swipes: { count: 3, shown: 0 } })), { total: 1, parts: {} }), /newest of its 3 swipes/);
    assert.match(sent.text(go(REC(30, { pictures: 2 })), { total: 1, parts: {} }), /2 pictures/);
});

test('a long chat and a long prompt are quick', () => {
    const chat = Array.from({ length: 6000 }, (_, i) => ({ index: i, name: 'x', isUser: i % 2 === 1, isSystem: false, text: `Line ${i}: ${'the rain fell on the harbor and nobody spoke '.repeat(12)}` }));
    const rec = REC(58); rec.index = 6000; rec.messages = chat.slice(5000).map(m => ({ role: 'user', text: m.text }));
    const t0 = Date.now();
    assert.equal(go(rec, { chat }).chat.sent, '5000 to 5999');
    assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
});

test('a whole chat: keys that never come up, and those that always do', async () => {
    const list = [...ENTRIES, E(3, ['lighthouse', 'beacon'], 'The lighthouse is dark.'), E(4, ['The'], 'Everything.'), E(5, ['/blue\\s+tin/i'], 'The tin.'), E(6, ['marigold'], 'A flower.'), E(7, ['letter'], 'x', { disabled: true }), E(8, ['tin'], 'y', { wholeWords: true, caseSensitive: true })];
    const r = await keys.wholeChat(CHAT, list, SET);
    const of = uid => r.entries.find(e => e.uid === uid);
    assert.equal(r.messages, 60);
    assert.equal(of(3).n, 0);
    assert.equal(of(1).keys[0].n, 59);
    assert.deepEqual([of(5).n, of(5).keys[0].last], [1, 12]);
    assert.equal(of(8).n, 1);
    assert.match(of(6).via || '', /Entry 0/, 'its key stands in another entry');
    const t = keys.text(r);
    const all = [t.head, ...t.parts.map(p => p[1])].join('\n');
    assert.match(all, /60 messages/);
    assert.match(all, /NEVER[\s\S]*Harbor 3 "Entry 3"[^\n]*lighthouse, beacon/);
    assert.match(all, /Harbor 6 "Entry 6"[^\n]*through/);
    assert.match(all, /OFTEN[\s\S]*"tide" \(Harbor 1 "Entry 1"\): 59 of 60/);
    assert.match(all, /1 constant[^\n]*1 disabled/);
});

test('a key that would take forever is given up, the rest goes on', async () => {
    const chat = [{ index: 0, name: 'a', text: `${'a'.repeat(40)}!` }];
    const t0 = Date.now();
    const r = await keys.wholeChat(chat, [E(0, ['/(a+)+$/'], 'x'), E(1, ['!'], 'y')], { ...SET, includeNames: false });
    assert.ok(r.entries[0].keys[0].slow, 'given up');
    assert.equal(r.entries[1].n, 1);
    assert.ok(Date.now() - t0 < 3000);
    // and 5,000 messages with 1,500 keys don't block: pieces of at most a moment
    const big = Array.from({ length: 5000 }, (_, i) => ({ index: i, name: 'x', text: `Line ${i} ${'the rain fell on the harbor '.repeat(30)}` }));
    let longest = 0, last = Date.now();
    const beat = setInterval(() => { longest = Math.max(longest, Date.now() - last); last = Date.now(); }, 5);
    await keys.wholeChat(big, Array.from({ length: 500 }, (_, i) => E(i, [`word${i}`, `other${i}`, `line ${i}`], 'z')), SET);
    clearInterval(beat);
    assert.ok(longest < 250, `${longest} ms at once`);
    assert.ok(Date.now() - t0 < 15000, `${Date.now() - t0} ms`);
});

test('review: keys as SillyTavern scans them: \\x01 before a message, depth 0, other ways to fire', async () => {
    const chat = CHAT.slice(0, 20);
    const list = [E(0, ['/\\x01Wren:[^\\x01]*?tide/i'], 'a'), E(1, ['/^Brindle/'], 'b'), E(2, [], 'c', { ways: ['Vector Storage'] }), E(3, ['stone'], 'd', { ways: ['the card or the persona'] }), E(4, ['ferry'], 'e'), E(5, ['zzz'], 'The ferry.', { noRecurse: true }), E(6, ['{{roll::1d6}}'], 'f')];
    const r = await keys.wholeChat(chat, list, SET), of = uid => r.entries.find(e => e.uid === uid);
    assert.equal(of(0).n, 10);
    assert.equal(of(1).n, 0, 'the line begins with \\x01');
    assert.equal(of(4).via, undefined, 'the other entry lets nobody through');
    const all = keys.text(r).parts.map(p => p[1]).join('\n');
    assert.match(all, /OTHER WAYS[\s\S]*Harbor 2[^\n]*Vector Storage[\s\S]*Harbor 3[^\n]*card or the persona/);
    assert.doesNotMatch(all.split('OTHER WAYS')[0], /Harbor 2|Harbor 3|Harbor 6/);
    assert.match(all, /Not checked[^\n]*Harbor 6/);
    assert.doesNotMatch(keys.reason(E(9, ['tide'], 'x', { scanDepth: 0 }), chat, SET), /is in message/);
    assert.match(keys.reason(E(9, ['nope'], 'x'), chat, SET), /not through a key in the last 2 messages/);
});

test('review: many regex keys don\'t hold the app; Stop stops', async () => {
    const chat = Array.from({ length: 1000 }, (_, i) => ({ index: i, name: 'a', text: `${'a'.repeat(40)}! ${i}` }));
    const bad = Array.from({ length: 30 }, (_, i) => E(i, [`/(a+)+${i}$x/`], 'x'));
    let t0 = Date.now();
    const budget = { left: 300 };
    for (const e of bad) keys.reason({ ...e, scanDepth: 1000 }, chat, SET, budget);
    assert.ok(Date.now() - t0 < 900, `${Date.now() - t0} ms`);
    // (a job of seconds, so that it can't be done before the stop)
    const long = Array.from({ length: 4000 }, (_, i) => ({ index: i, name: 'a', text: `${'the rain fell on the harbor '.repeat(30)} ${i}` })), ctl = new AbortController();
    setTimeout(() => ctl.abort(), 30);
    t0 = Date.now();
    await assert.rejects(() => keys.wholeChat(long, Array.from({ length: 5000 }, (_, i) => E(i, [`w${i}`, `v${i}`, `u${i}`], 'x')), SET, ctl.signal), /stopped/i);
    assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
});
