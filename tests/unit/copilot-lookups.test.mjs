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
    assert.match(r.content, /ask for less/);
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
