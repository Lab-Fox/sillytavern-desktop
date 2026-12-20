// Unit tests for page/plus.js pure logic (Batch 17):
//   - everyday-word search & scoring against the real guide/map.json
//   - chat sorting (pinned first, then newest, dedup)
//   - changed-from-default detection against verified SillyTavern defaults
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const map = JSON.parse(fs.readFileSync(path.join(APP, 'guide', 'map.json'), 'utf8'));
const plusSrc = fs.readFileSync(path.join(APP, 'page', 'plus.js'), 'utf8');

function loadHelpers() {
    const kit = { parts: {} };
    const ctx = vm.createContext({
        window: { __stDesktopPageKit: kit, __stDesktopGuideMap: map },
        document: { body: null },
        setTimeout,
        clearTimeout,
    });
    vm.runInContext(plusSrc, ctx, { timeout: 1000 });
    return kit.parts.plus._helpers;
}

const H = loadHelpers();

test('stemWord and tokenize normalize plurals and everyday comparatives', () => {
    assert.equal(H.stemWord('replies'), 'reply');
    assert.equal(H.stemWord('shorter'), 'short');
    assert.equal(H.stemWord('longer'), 'long');
    assert.equal(H.stemWord('bigger'), 'big');
    assert.equal(H.stemWord('repeating'), 'repeat');
    assert.equal(H.stemWord('colours'), 'color');
    assert.equal(H.stemWord('entries'), 'entry');
    assert.equal(H.stemWord('presets'), 'preset');
    assert.equal(H.stripHtml('<b>Hello</b> <i>world</i>'), 'Hello world');
});

test('everyday words find the expected SillyTavern settings from guide/map.json', () => {
    const items = map.page
        .filter(e => e.sel && e.sel.length > 0)
        .map(e => ({
            id: e.id,
            title: e.name,
            sub: '',
            words: Array.isArray(e.words) ? e.words.join(' ') : '',
            text: e.text || '',
            boost: e.basic ? 15 : 0,
        }));
    const topIds = q => items
        .map(item => ({ item, s: H.scoreItem(item, q) }))
        .filter(x => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 5)
        .map(x => x.item.id);

    assert.equal(topIds('shorter replies')[0], 'pr-max-tokens');
    assert.equal(topIds('longer replies')[0], 'pr-max-tokens');
    assert.equal(topIds('bigger text')[0], 'set-font-scale');
    assert.equal(topIds('dark mode')[0], 'set-theme');
    assert.ok(topIds('repeating words').includes('pr-freq') || topIds('repeating words').includes('pr-rep-pen'));
    assert.equal(topIds('forget memory')[0], 'pr-max-context');
    assert.equal(topIds('lag blur')[0], 'set-no-blur');
    // Unrelated multi-word query returns no match.
    assert.deepEqual(topIds('zzzyyyxxx nonexistent'), []);
});

test('scoreItem and tokenize support CJK, accented letters and emoji queries', () => {
    const items = [
        { id: 'jp', title: 'アリス', sub: 'Character', words: 'character', text: '' },
        { id: 'acc', title: 'Café Lumière', sub: 'Lorebook', words: 'lorebook', text: '' },
        { id: 'emo', title: '🦊 Kitsune', sub: 'Character', words: 'character', text: '' },
        { id: 'en', title: 'Plain English', sub: 'Setting', words: 'setting', text: '' },
    ];
    const hits = q => items.filter(it => H.scoreItem(it, q) > 0).map(it => it.id);
    assert.deepEqual(hits('アリス'), ['jp']);
    assert.deepEqual(hits('リス'), ['jp']);
    assert.deepEqual(hits('café'), ['acc']);
    assert.deepEqual(hits('🦊'), ['emo']);
    assert.deepEqual(hits('🐻'), []);
});

test('sortChats puts pinned chats first, then newest, deduplicates and strips .jsonl', () => {
    const pinned = {
        'char_alice.png_old-chat.jsonl': { avatar: 'alice.png', file_name: 'old-chat.jsonl' },
    };
    const chats = [
        { avatar: 'alice.png', file_name: 'mid-chat.jsonl', last_mes: '2026-12-18 10:00:00' },
        { avatar: 'alice.png', file_name: 'old-chat.jsonl', last_mes: '2026-11-01 09:00:00' },
        { avatar: 'alice.png', file_name: 'new-chat.jsonl', last_mes: '2026-12-20 12:00:00' },
        { avatar: 'alice.png', file_name: 'new-chat.jsonl', last_mes: '2026-12-20 12:00:00' }, // duplicate
    ];
    const sorted = H.sortChats(chats, pinned);
    assert.equal(sorted.length, 3);
    assert.deepEqual(Array.from(sorted, c => c.chat_name), ['old-chat', 'new-chat', 'mid-chat']);
    assert.equal(sorted[0].pinned, true);
    assert.equal(sorted[1].pinned, false);
});

test('parseTimeMs, formatChatDate and sortChats handle SillyTavern date formats and numeric mtimeMs', () => {
    const tCompact = H.parseTimeMs('2024-07-12@01h31m37s123ms');
    const tSpaced = H.parseTimeMs('2026-12-20 @12h 00m 01s');
    const tAmPm = H.parseTimeMs('June 19, 2023 2:20pm');
    const tEpoch = H.parseTimeMs(1766232000000);
    assert.ok(tAmPm > 0);
    assert.ok(tCompact > tAmPm);
    assert.ok(tSpaced > tCompact);
    assert.equal(tEpoch, 1766232000000);

    const chats = [
        { avatar: 'a.png', file_name: 'oldest.jsonl', last_mes: 'June 19, 2023 2:20pm' },
        { avatar: 'a.png', file_name: 'newest.jsonl', last_mes: '2026-12-20 @12h 00m 01s' },
        { avatar: 'a.png', file_name: 'middle.jsonl', last_mes: '2024-07-12@01h31m37s123ms' },
    ];
    const sorted = H.sortChats(chats, {});
    assert.deepEqual(Array.from(sorted, c => c.chat_name), ['newest', 'middle', 'oldest']);

    // Group chats without timestamps sort newest (_ord) first, pinned still above all.
    const groupChats = [
        { group: 'g1', file_name: 'first.jsonl', _ord: 0 },
        { group: 'g1', file_name: 'second.jsonl', _ord: 1 },
        { group: 'g1', file_name: 'third.jsonl', _ord: 2 },
    ];
    const gSorted = H.sortChats(groupChats, { 'group_g1_first.jsonl': { group: 'g1', file_name: 'first.jsonl' } });
    assert.deepEqual(Array.from(gSorted, c => c.chat_name), ['first', 'third', 'second']);

    // formatChatDate renders numeric mtimeMs, ISO strings and ST @-format cleanly.
    assert.match(H.formatChatDate(1766232000000), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    assert.match(H.formatChatDate('2026-12-20T15:37:24.891Z'), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    assert.equal(H.formatChatDate('2026-12-20 @12h 05m 01s'), '2026-12-20 12:05');
    assert.equal(H.formatChatDate('June 19, 2023 2:20pm'), 'June 19, 2023 2:20pm');
});

test('isControlChanged detects changed vs default SillyTavern settings accurately', () => {
    const cb = (id, checked, defaultChecked = false) => ({ nodeType: 1, tagName: 'INPUT', type: 'checkbox', id, checked, defaultChecked });
    const num = (id, value, attrVal = null) => ({
        nodeType: 1, tagName: 'INPUT', type: 'number', id, value: String(value),
        getAttribute: k => (k === 'value' ? attrVal : null),
    });
    const sel = (id, value, options = []) => ({ nodeType: 1, tagName: 'SELECT', id, value: String(value), options });
    const ta = (id, value, defaultValue = '') => ({ nodeType: 1, tagName: 'TEXTAREA', id, value, defaultValue });

    // Checkboxes: true-default vs false-default.
    assert.equal(H.isControlChanged(cb('fast_ui_mode', true)), false);
    assert.equal(H.isControlChanged(cb('fast_ui_mode', false)), true);
    assert.equal(H.isControlChanged(cb('auto_swipe', false)), false);
    assert.equal(H.isControlChanged(cb('auto_swipe', true)), true);
    assert.equal(H.isControlChanged(cb('world_info_include_names', true)), false);
    assert.equal(H.isControlChanged(cb('world_info_include_names', false)), true);

    // Numeric sliders & counters.
    assert.equal(H.isControlChanged(num('freq_pen_openai', 0)), false);
    assert.equal(H.isControlChanged(num('freq_pen_openai', 0.45)), true);
    assert.equal(H.isControlChanged(num('top_p_openai', 1.0)), false);
    assert.equal(H.isControlChanged(num('top_p_openai', 0.9)), true);
    assert.equal(H.isControlChanged(num('seed_openai', -1)), false);
    assert.equal(H.isControlChanged(num('seed_openai', 42)), true);
    assert.equal(H.isControlChanged(num('chat_width_slider', 50)), false);
    assert.equal(H.isControlChanged(num('chat_width_slider', 75)), true);
    assert.equal(H.isControlChanged(num('unknown_num', 10, '10')), false);
    assert.equal(H.isControlChanged(num('unknown_num', 12, '10')), true);

    // Selects.
    assert.equal(H.isControlChanged(sel('world_info_character_strategy', '1')), false);
    assert.equal(H.isControlChanged(sel('world_info_character_strategy', '2')), true);
    assert.equal(H.isControlChanged(sel('avatar_style', '0')), false);
    assert.equal(H.isControlChanged(sel('avatar_style', '2')), true);
    assert.equal(H.isControlChanged(sel('unknown_sel', 'a', [{ value: 'a' }, { value: 'b' }])), false);
    assert.equal(H.isControlChanged(sel('unknown_sel', 'b', [{ value: 'a' }, { value: 'b' }])), true);

    // Textareas.
    assert.equal(H.isControlChanged(ta('customCSS', '')), false);
    assert.equal(H.isControlChanged(ta('customCSS', 'body { color: red; }')), true);
});
