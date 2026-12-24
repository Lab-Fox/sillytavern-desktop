// The co-pilot's lookups (addons/copilot/lookups.cjs) against a stand-in api.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const lookups = require('../../addons/copilot/lookups.cjs');

const apiWith = chats => ({ sillytavern: { page: async () => ({}), request: async () => chats } });

test('list_chats copes with old date formats and no chats folder', async () => {
    const r = await lookups.run(apiWith([
        { file_name: 'a.jsonl', chat_items: 4, file_size: '1 KB', last_mes: 'November 23, 2026 3:45pm' },
        { file_name: 'b.jsonl', chat_items: 9, file_size: '2 KB', last_mes: '2023-5-13 @14h 22m 31s 123ms' },
        { file_name: 'c.jsonl', chat_items: 1, file_size: '1 KB', last_mes: 1795431012781 },
    ]), [{ tool: 'list_chats', args: { avatar: 'kit.png' } }]);
    assert.ok(!/ERROR/.test(r.content), r.content);
    assert.match(r.content, /"count": 3/);
    const none = await lookups.run(apiWith({ error: true }), [{ tool: 'list_chats', args: { avatar: 'kit.png' } }]);
    assert.match(none.content, /"count": 0/);
});

test('review #5: one step reads no more than the turn has left', async () => {
    const big = { sillytavern: { page: async () => ({ description: 'x'.repeat(30000) }), request: async () => [] } };
    const two = [{ tool: 'read_card', args: { avatar: 'a.png' } }, { tool: 'read_card', args: { avatar: 'b.png' } }];
    const r = await lookups.run(big, two, null, { limit: 6000 });
    assert.ok(r.content.length < 7000, String(r.content.length));
    assert.match(r.content, /cut: \d+ more characters/);
    // without a limit each result keeps up to MAX_RESULT
    const full = await lookups.run(big, two);
    assert.ok(full.content.length > 2 * lookups.MAX_RESULT - 100);
});

test('messages that aren\'t there: says how many the chat has', async () => {
    const api = { sillytavern: { page: async () => ({ chatId: 'c', total: 10, messages: [] }), request: async () => [] } };
    const r = await lookups.run(api, [{ tool: 'read_messages', args: { from: 10, to: 11 } }]);
    assert.match(r.content, /ERROR: The open chat has 10 messages \(0 to 9\)/);
});

test('a cut result may be asked for again only when there is more room', async () => {
    const api = { sillytavern: { page: async () => ({ avatar: 'a.png', name: 'A', description: 'x'.repeat(3000) }) } };
    const look = { tool: 'read_card', args: { avatar: 'a.png' } }, seen = new Map();
    const go = async limit => (await lookups.run(api, [look], null, { limit, seen })).content;
    assert.match(await go(1000), /\(cut: /);
    assert.match(await go(1000), /already in this turn/, 'no more room: the same text again');
    assert.ok((await go(9000)).includes('x'.repeat(3000)), 'more room: the whole text');
    assert.match(await go(20000), /already in this turn/, 'it was whole');
});

test('a lookup that failed may be tried again', async () => {
    let n = 0;
    const api = { sillytavern: { page: async () => { if (!n++) throw new Error('SillyTavern is still starting.'); return { avatar: 'a.png', name: 'A', description: 'Tall.' }; } } };
    const look = { tool: 'read_card', args: { avatar: 'a.png' } }, seen = new Map();
    assert.match((await lookups.run(api, [look], null, { seen })).content, /still starting/);
    assert.match((await lookups.run(api, [look], null, { seen })).content, /Tall/);
});

// ---- Batch 5: long things in whole parts ----
const bookOf = n => ({ name: 'Big', entries: Array.from({ length: n }, (_, i) => ({ uid: i, comment: `Entry ${i}`, keys: [`key${i}`], secondaryKeys: [], content: `Text ${i}. ${'word '.repeat(40)}${i === 33 ? 'The old mill.' : ''}`, constant: false, disabled: false, order: 100, position: 0, raw: { position: 0 } })) });
const apiOf = over => ({ sillytavern: { request: async () => [], page: async (n, a) => { if (!over[n]) throw new Error('page ' + n); return over[n](a || {}); } } });
const ask = (api, tool, args, opts) => lookups.run(api, [{ tool, args }], null, opts).then(r => r.content);

test('a long lorebook comes in whole entries, and says where to go on', async () => {
    const api = apiOf({ lorebook: () => bookOf(60) });
    const a = await ask(api, 'read_lorebook', { name: 'Big' }, { limit: 5000 });
    assert.match(a, /60 entries/);
    assert.ok(a.length < 6000);
    const shown = [...a.matchAll(/uid="(\d+)"/g)].map(m => Number(m[1]));
    assert.equal((a.match(/<\/lore_entry>/g) || []).length, shown.length, 'no entry is cut in the middle');
    const next = Number(a.match(/"from": (\d+)/)[1]);
    assert.equal(next, shown.length);
    const b = await ask(api, 'read_lorebook', { name: 'Big', from: next }, { limit: 5000 });
    assert.equal(Number(b.match(/uid="(\d+)"/)[1]), next);
    const end = await ask(api, 'read_lorebook', { name: 'Big', from: 59 }, { limit: 5000 });
    assert.ok(!/"from"/.test(end.replace(/read_lorebook \{.*\n/, '')) && /uid="59"/.test(end));
    assert.match(await ask(api, 'read_lorebook', { name: 'Big', from: 99 }), /60 entries/);
    const all = await ask(apiOf({ lorebook: () => bookOf(3) }), 'read_lorebook', { name: 'Big' });
    assert.ok(!/more/.test(all.split('\n').at(-2)), 'a short one says nothing about more');
});

test('one entry bigger than the room is still shown, cut', async () => {
    const b = bookOf(2); b.entries[0].content = 'x'.repeat(9000);
    const r = await ask(apiOf({ lorebook: () => b }), 'read_lorebook', { name: 'Big' }, { limit: 3000 });
    assert.match(r, /uid="0"/);
    assert.match(r, /cut/);
    assert.match(r, /"from": 1/);
});

test('search_lorebook: title, keys and content; in the active books without a name', async () => {
    const api = apiOf({ lorebook: ({ name }) => ({ ...bookOf(60), name }), now: () => ({ lorebooks: ['Big', 'Two'] }) });
    const r = await ask(api, 'search_lorebook', { text: 'OLD MILL', name: 'Big' });
    assert.match(r, /1 entry/);
    assert.match(r, /uid="33"/);
    const both = await ask(api, 'search_lorebook', { text: 'key7' });
    assert.ok(/Big/.test(both) && /Two/.test(both));
    assert.match(await ask(apiOf({ lorebook: () => bookOf(2), now: () => ({ lorebooks: [] }) }), 'search_lorebook', { text: 'x' }), /No lorebook is active/);
    assert.match(await ask(api, 'search_lorebook', { text: 'zzz', name: 'Big' }), /0 entries|No entry/);
});

test('read_messages: as in the material, whole messages, and where to go on', async () => {
    const chat = Array.from({ length: 50 }, (_, i) => ({ index: i, name: i % 2 ? 'Me' : 'Kit', isUser: i % 2 === 1, isSystem: false, text: `Line "one" ${i}.\nLine two. ${'word '.repeat(30)}` }));
    const api = apiOf({ chatMessages: ({ from, to }) => ({ chatId: 'c', total: 50, messages: chat.slice(from, to + 1) }) });
    const r = await ask(api, 'read_messages', { from: 0, to: 49 }, { limit: 3000 });
    assert.ok(r.includes('#0 Kit: Line "one" 0.\n  Line two.'), 'plain text, no JSON escapes');
    const last = Number([...r.matchAll(/^#(\d+) /gm)].at(-1)[1]);
    assert.ok(last < 49 && r.includes(`"from": ${last + 1}`));
    assert.match(await ask(api, 'read_messages', { from: 60, to: 70 }), /has 50 messages/);
});

test('search_messages shows the place that fits, also deep inside a long message', async () => {
    const api = apiOf({ context: () => ({ chatId: 'c', messageCount: 1 }), chatMessages: () => ({ chatId: 'c', messages: [{ index: 0, name: 'Kit', isUser: false, text: `${'a '.repeat(900)}the golden key is here ${'b '.repeat(900)}` }] }) });
    const r = await ask(api, 'search_messages', { text: 'Golden Key' });
    assert.match(r, /the golden key is here/);
    assert.ok(r.length < 900);
});

test('read_card: only the fields asked for; a long card says what is missing', async () => {
    const c = { avatar: 'k.png', name: 'Kit', description: 'D'.repeat(3000), personality: 'P', first_mes: 'Hello.', mes_example: 'E'.repeat(3000), character_note: 'Hums.', character_note_depth: 2, character_note_role: 'user', lorebook: 'Harbor' };
    const api = apiOf({ character: () => c });
    const one = await ask(api, 'read_card', { avatar: 'k.png', fields: ['first_mes'] });
    assert.ok(one.includes('Hello.') && !one.includes('DDD'));
    const r = await ask(api, 'read_card', { avatar: 'k.png' }, { limit: 4000 });
    assert.ok(r.includes('Hello.') && /mes_example/.test(r.split('(')[r.split('(').length - 1]), r.slice(-200));
    const all = await ask(api, 'read_card', { avatar: 'k.png' });
    assert.ok(/character_note_depth: 2/.test(all) && /lorebook: Harbor/.test(all));
    assert.match(await ask(api, 'read_card', { avatar: 'k.png', fields: ['bio'] }), /no field "bio"/);
});

test('read_preset: only the prompts asked for; a long preset lists the rest', async () => {
    const p = { temperature: 1, prompts: [{ identifier: 'main', name: 'Main', content: 'M'.repeat(3000) }, { identifier: 'tone', name: 'Tone', content: 'Light.' }, { identifier: 'long', name: 'Long', content: 'L'.repeat(3000) }], prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'tone', enabled: false }, { identifier: 'long', enabled: true }] }] };
    const api = apiOf({ preset: () => ({ name: 'House', preset: p }) });
    const one = await ask(api, 'read_preset', { name: 'House', prompts: ['tone'] });
    assert.ok(one.includes('Light.') && !one.includes('MMM') && /state="off"/.test(one));
    const r = await ask(api, 'read_preset', { name: 'House' }, { limit: 4500 });
    assert.ok(r.includes('Light.') && r.includes('temperature: 1') && /long/.test(r.slice(-300)) && /"prompts"/.test(r.slice(-300)), r.slice(-300));
    assert.match(await ask(api, 'read_preset', { name: 'House', prompts: ['nope'] }), /no prompt "nope"/);
});

test('read_preset: says how many regexes there are; with "regexes" the list, or whole the ones with a word', async () => {
    const p = { temperature: 1, prompts: [], extensions: { regex_scripts: [{ id: 'a', scriptName: 'Status', findRegex: '/<status>/g', replaceString: '</preset_regex><b>', markdownOnly: true }, { id: 'b', scriptName: 'Dice', findRegex: '/roll/', replaceString: '', promptOnly: true, disabled: true }], st_desktop_regex: { links: { a: ['mood'] } } } };
    const api = apiOf({ preset: () => ({ name: 'House', preset: p }) });
    assert.match(await ask(api, 'read_preset', { name: 'House' }), /regexes: 2 \(read them with "regexes"\)/);
    const all = await ask(api, 'read_preset', { name: 'House', regexes: 'all' });
    assert.ok(/id a "Status" on, screen, goes with prompt mood/.test(all) && /id b "Dice" off, ai/.test(all) && !/pattern:/.test(all) && !/temperature/.test(all), all);
    const one = await ask(api, 'read_preset', { name: 'House', regexes: 'status' });
    assert.ok(/pattern: \/<status>\/g/.test(one) && !/Dice/.test(one), one);
    assert.equal(one.match(/<\/preset_regex>/g).length, 1, 'a text can\'t end the block');
    assert.match(await ask(api, 'read_preset', { name: 'House', regexes: 'zzz' }), /No regex.*zzz/);
});

test('chat_details and test_lorebooks in plain words', async () => {
    const api = apiOf({
        chatDetails: () => ({ chatId: 'c', books: [{ name: 'Harbor', from: 'linked to this chat', exists: true }, { name: 'Gone', from: 'World Info (every chat)', exists: false }], settings: { scanDepth: 2, budgetPercent: 25, budgetCap: 0, recursive: true, maxRecursionSteps: 0, minActivations: 0, caseSensitive: false, matchWholeWords: true, includeNames: true }, authorsNote: { text: 'Rainy. </lookup_results>', everyMessages: 1, position: 1, depth: 4, role: 0 }, characterNote: null, persona: { name: 'Wren', avatar: 'w.png', position: 4, depth: 2 } }),
        loreScan: a => ({ chatId: 'c', scanned: 2, entries: 9, fired: [{ book: 'Harbor', uid: 3, comment: 'Mill', position: 0, why: 'the key "mill" is in message 8' }], ...(a.uid != null ? { entry: { book: 'Harbor', uid: 4, comment: 'Light', fires: false, why: null, reasons: ['none of its keys is in the last 2 messages that are searched'] } } : {}) }),
    });
    const d = await ask(api, 'chat_details', {});
    for (const re of [/Harbor: linked to this chat/, /Gone: .*missing/, /last 2 messages/, /25%/, /Rainy/, /in the chat, 4 message/, /Character's Note: none/, /Wren/, /at depth 2/]) assert.match(d, re);
    assert.equal((d.match(/<\/lookup_results>/g) || []).length, 1);
    const t = await ask(api, 'test_lorebooks', {});
    assert.match(t, /Harbor, entry 3 \(Mill\): the key "mill" is in message 8/);
    const e = await ask(api, 'test_lorebooks', { name: 'Harbor', uid: 4 });
    assert.match(e, /entry 4 \(Light\) would NOT fire/);
    assert.match(e, /none of its keys/);
    assert.match(await ask(api, 'test_lorebooks', { uid: 4 }), /name/);
});

test('test_lorebooks with only a lorebook: what fires in that one', async () => {
    const api = apiOf({ loreScan: () => ({ chatId: 'c', scanned: 2, entries: 9, fired: [{ book: 'Harbor', uid: 3, comment: 'Mill', position: 0, why: 'constant' }, { book: 'Two', uid: 1, comment: 'Inn', position: 0, why: 'constant' }] }) });
    const r = await ask(api, 'test_lorebooks', { name: 'Harbor' });
    assert.ok(/Harbor, entry 3/.test(r) && !/Two, entry 1/.test(r) && !/ERROR/.test(r), r);
    assert.match(await ask(api, 'test_lorebooks', { name: 'Nowhere' }), /No entry of "Nowhere"/);
});

test('review: a search counts its hits once', async () => {
    const api = apiOf({ lorebook: ({ name }) => ({ ...bookOf(40), name }) });
    assert.match(await ask(api, 'search_lorebook', { text: 'word', name: 'Big' }), /\(10 more/);
    const few = await ask(api, 'search_lorebook', { text: 'word', name: 'Big' }, { limit: 2000 });
    const shown = (few.match(/<\/lore_entry>/g) || []).length;
    assert.match(few, new RegExp(`\\(${40 - shown} more`));
});

test('review: test_lorebooks in a group, and with sticky and cooldown', async () => {
    const api = over => apiOf({ loreScan: () => ({ chatId: 'c', scanned: 2, entries: 3, fired: [], ...over }) });
    const g = await ask(api({ members: [{ name: 'Mira', books: ['Harbor'] }], entry: { book: 'Harbor', uid: 4, comment: 'Light', fires: true, speaker: 'Mira', why: 'the key "light" is in message 8', reasons: [] } }), 'test_lorebooks', { name: 'Harbor', uid: 4 });
    assert.match(g, /only while Mira speaks/);
    assert.match(await ask(api({ members: [{ name: 'Mira', books: ['Harbor'] }] }), 'test_lorebooks', {}), /Mira.*Harbor/);
});

test('review: a card says when it carries a lorebook of its own', async () => {
    const r = await ask(apiOf({ character: () => ({ avatar: 'k.png', name: 'Kit', description: 'x', lorebook: '', embeddedEntries: 12 }) }), 'read_card', { avatar: 'k.png' });
    assert.match(r, /12 entries.*not imported/);
});

test('review: the character\'s own Author\'s Note is told', async () => {
    const api = apiOf({ chatDetails: () => ({ chatId: 'c', books: [], settings: { scanDepth: 2, budgetPercent: 25 }, authorsNote: { text: '', position: 1, depth: 4, role: 0, everyMessages: 1, character: { text: 'Speak in rhyme.', how: 0 } }, characterNote: null, persona: { name: 'W', position: 0, depth: 4 } }) });
    const r = await ask(api, 'chat_details', {});
    assert.ok(/Speak in rhyme/.test(r) && /instead of/.test(r), r);
});

// ---- co-pilot 3, Batch 9 ----
const CHAT9 = Array.from({ length: 600 }, (_, i) => ({ index: i, name: i % 2 ? 'Wren' : 'Kit', isUser: i % 2 === 1, isSystem: false, text: i === 12 ? 'She hides the sealed letter in the tin.' : `The tide turns at the harbor, hour ${i}.` }));
const RECORD9 = (index, from) => ({ index, name: 'Kit', api: 'custom', model: 'm', preset: 'House', mainApi: 'openai', maxContext: 8000, pictures: 0, swipes: { count: 1, shown: 0 }, strings: { description: 'Kit is a courier.' },
    messages: [{ role: 'system', text: 'Write.' }, { role: 'system', text: 'Kit is a courier.' }, ...CHAT9.slice(from, index).map(m => ({ role: 'user', text: m.text }))] });
const world9 = (more = {}) => apiOf({
    sentPrompt: ({ index }) => ({ chatId: 'c', total: 600, records: [596, 598], index: index ?? 598, record: index === 596 ? RECORD9(596, 395) : index == null || index === 598 ? RECORD9(598, 400) : null }),
    loreEntries: () => ({ entries: [{ book: 'Harbor', uid: 3, comment: 'Ferry', keys: ['ferry'], secondary: [], text: 'A ferry.' }, { book: 'Harbor', uid: 4, comment: 'Tide', keys: ['tide'], secondary: [], text: 'High water.' }], settings: { depth: 2 } }),
    chatMessages: ({ from, to }) => ({ chatId: 'c', total: 600, messages: CHAT9.slice(from, Math.min(to, from + 499) + 1) }),
    tokenCounts: ({ texts }) => ({ counts: texts.map(t => Math.ceil(t.length / 4)) }), ...more });
const ask9 = async (tool, args, api = world9()) => (await lookups.run(api, [{ tool, args }])).content;
test('read_sent_prompt: a table first, one part on request, plain words when there is no record', async () => {
    const t = await ask9('read_sent_prompt', {});
    assert.match(t, /Reply 598 \(Kit\)[\s\S]*NOT sent: 0 to 399[\s\S]*Against the reply before \(596\)/);
    assert.ok(t.length < 2500, 'no texts in the table');
    assert.match(await ask9('read_sent_prompt', { part: 'card' }), /Kit is a courier\./);
    const chat = await ask9('read_sent_prompt', { index: 598, part: 'chat' });
    assert.ok(chat.includes('#400 Kit: The tide') && chat.includes('#597 Wren') && !chat.includes('#399 '));
    assert.match(await ask9('read_sent_prompt', { part: 'notes' }), /not found/);
    assert.match(await ask9('read_sent_prompt', { part: 'preset' }), /NOT sent: 0 to 399[\s\S]*system: Write\./);
    assert.match(await ask9('read_sent_prompt', { part: 'all' }), /Against the reply before/, 'the table');
    assert.match(await ask9('read_sent_prompt', { part: 'soup' }), /ERROR: There is no part "soup".*chat, card/);
    assert.match(await ask9('read_sent_prompt', { index: 10 }), /ERROR: SillyTavern has no record of message 10.*596, 598/);
    assert.match(await ask9('read_sent_prompt', {}, world9({ sentPrompt: () => ({ total: 3, records: [], index: null, record: null }) })), /ERROR: SillyTavern has no record of a reply in this chat/);
});
test('check_lorebook_keys: the whole chat', async () => {
    const t = await ask9('check_lorebook_keys', {});
    assert.match(t, /600 messages[\s\S]*NEVER[\s\S]*Harbor 3 "Ferry"[\s\S]*OFTEN[\s\S]*"tide"[^\n]*599 of 600/);
    assert.match(await ask9('check_lorebook_keys', { name: 'Other' }), /ERROR: The lorebook Other isn't active in this chat\. Active: Harbor/);
});
