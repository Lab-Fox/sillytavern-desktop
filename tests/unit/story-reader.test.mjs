import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const chats = require('../../addons/story-reader/chats.cjs');
const search = require('../../addons/story-reader/search.cjs');
const formatter = require('../../addons/story-reader/formatter.cjs');

function makeTempSt() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-unit-'));
    const ariaDir = path.join(root, 'data', 'default-user', 'chats', 'Aria');
    const groupDir = path.join(root, 'data', 'default-user', 'group chats');
    fs.mkdirSync(ariaDir, { recursive: true });
    fs.mkdirSync(groupDir, { recursive: true });

    const lines1 = [
        JSON.stringify({ user_name: 'Fox', character_name: 'Aria', create_date: '2026-12-27' }),
        JSON.stringify({ name: 'Aria', is_user: false, is_system: false, send_date: '2026-12-27 10:00', mes: '<think>planning</think>Welcome to the lantern tavern, traveler.', swipes: ['Welcome to the lantern tavern, traveler.', 'Secret alternate lantern swipe.'] }),
        '{not valid json line',
        JSON.stringify({ name: 'Fox', is_user: true, is_system: false, send_date: '2026-12-27 10:01', mes: 'I ask about the Crimson Key.' }),
        JSON.stringify({ name: 'SillyTavern System', is_user: false, is_system: true, extra: { type: 'generic' }, mes: 'System note: key.' }),
        JSON.stringify({ name: 'Aria', is_user: false, is_system: true, mes: 'An old line taken out of sight with /hide.' }),
    ];
    fs.writeFileSync(path.join(ariaDir, 'aria-chat-1.jsonl'), lines1.join('\n'));

    const lines2 = [
        JSON.stringify({ user_name: 'Fox', character_name: 'Tavern Group' }),
        JSON.stringify({ name: 'Rowen', is_user: false, mes: 'The **northern** gate opens with a *creak*. <script>alert(1)</script>' }),
    ];
    fs.writeFileSync(path.join(groupDir, 'group-1.jsonl'), lines2.join('\n'));

    return root;
}

test('chats.cjs lists character & group jsonl files, guards traversal, and aligns mesId with corrupt-line tolerance', async () => {
    const root = makeTempSt();
    try {
        const list = chats.listAllChatFiles(root);
        assert.equal(list.length, 2);
        const dirs = chats.resolveChatDirs(root);
        assert.equal(chats.isPathInsideDirs(list[0].fullPath, dirs.allowed) !== null, true);
        assert.equal(chats.isPathInsideDirs(path.join(root, '..', 'secret.jsonl'), dirs.allowed), null);

        const ariaChat = list.find(c => c.kind === 'character');
        const parsed = await chats.readChatJsonl(ariaChat.fullPath);
        assert.equal(parsed.ok, true);
        assert.equal(parsed.skippedLines, 1);
        assert.equal(parsed.messages.length, 4);
        assert.deepEqual(parsed.messages.map(m => [m.isSystem, m.isHidden]), [[false, false], [false, false], [true, false], [false, true]]);
        assert.equal(parsed.messages[0].mesId, 0);
        assert.equal(parsed.messages[1].mesId, 1);
        assert.equal(parsed.messages[1].isUser, true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('search.cjs handles phrase, case, regex, speaker filter, swipes, truncation, and cancel', async () => {
    const root = makeTempSt();
    try {
        const r1 = await search.searchAllChats(root, { query: 'crimson key' });
        assert.equal(r1.ok, true);
        assert.equal(r1.matches.length, 1);
        assert.equal(r1.matches[0].mesId, 1);
        assert.equal(r1.matches[0].snippet.match, 'Crimson Key');

        const rCase = await search.searchAllChats(root, { query: 'crimson key', caseSensitive: true });
        assert.equal(rCase.matches.length, 0);

        const rBad = await search.searchAllChats(root, { query: '[unclosed', regex: true });
        assert.equal(rBad.ok, false);

        const rRegex = await search.searchAllChats(root, { query: 'northern\\*\\*\\s+gate', regex: true });
        assert.equal(rRegex.matches.length, 1);
        assert.equal(rRegex.matches[0].chatKind, 'group');

        const rSpeaker = await search.searchAllChats(root, { query: 'lantern', speaker: 'user' });
        assert.equal(rSpeaker.matches.length, 0);

        const rSwipes = await search.searchAllChats(root, { query: 'Secret alternate', includeSwipes: true });
        assert.equal(rSwipes.matches.length, 1);
        assert.equal(rSwipes.matches[0].swipeIndex, 1);

        const rHidden = await search.searchAllChats(root, { query: 'old line' });
        assert.deepEqual(rHidden.matches.map(m => [m.mesId, m.isHidden]), [[3, true]]);

        const rTrunc = await search.searchAllChats(root, { query: 'a', maxResults: 1 });
        assert.equal(rTrunc.matches.length, 1);
        assert.equal(rTrunc.stats.truncated, true);

        const ac = new AbortController();
        ac.abort();
        const rCancel = await search.searchAllChats(root, { query: 'lantern', signal: ac.signal });
        assert.equal(rCancel.stats.cancelled, true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('formatter.cjs strips think/OOC, escapes HTML/XML safely, renders bold/italic, and splits chapters', () => {
    const cleaned = formatter.cleanMessageText('<think>secret\nplan</think>\nHello.\n((ooc note))\n[OOC: hi]\n\n\n\nEnd.', { stripThinking: true, stripOoc: true });
    assert.equal(cleaned, 'Hello.\n\nEnd.');

    const html = formatter.textToHtmlParagraphs('A **bold** *italic* <script>&"x"</script>');
    assert.equal(html, '<p>A <strong>bold</strong> <em>italic</em> &lt;script&gt;&amp;&quot;x&quot;&lt;/script&gt;</p>');

    // Messages as cards and presets make them
    const show = t => formatter.textToHtmlParagraphs(formatter.cleanMessageText(t));
    assert.equal(show('<div style="color:red"><b>Hi</b> <3 you, <Aria>!</div><br>x &amp; y'), '<p><strong>Hi</strong> &lt;3 you, &lt;Aria&gt;!</p>\n<p>x &amp; y</p>');
    assert.equal(show('<style>.a{}</style><script>alert(1)</script>ok ![pic](https://x.example/a.png)[a link](https://x.example)'), '<p>ok a link</p>');
    assert.equal(show('# Title\n\n---\n\ntext'), '<p><strong>Title</strong></p>\n<hr />\n<p>text</p>');
    assert.equal(show('***both*** and **a *b* c**, 2 * 3 * 4'), '<p><strong><em>both</em></strong> and <strong>a <em>b</em> c</strong>, 2 * 3 * 4</p>');
    assert.equal(show('*a **b* c**'), '<p>*a <strong>b* c</strong></p>'); // never <em><strong></em></strong>
    assert.equal(show('bell\x07 and \ud800'), '<p>bell and \ufffd</p>');

    const msgs = Array.from({ length: 12 }, (_, i) => ({
        mesId: i,
        name: i % 2 === 0 ? 'Aria' : 'Fox',
        isUser: i % 2 === 1,
        isSystem: false,
        text: `Line ${i}`,
    }));
    const formatted = formatter.formatStoryMessages(msgs);
    const bySize = formatter.splitIntoChapters(formatted, { chapterSize: 5 });
    assert.equal(bySize.length, 3);
    assert.equal(bySize[0].messages.length, 5);
    assert.equal(bySize[2].messages.length, 2);

    const byBm = formatter.splitIntoChapters(formatted, {
        splitByBookmarks: true,
        bookmarkMesIds: [0, 6],
        bookmarkTitles: { 0: 'Opening Night', 6: 'The Crossing' },
    });
    assert.equal(byBm.length, 2);
    assert.equal(byBm[0].title, 'Opening Night');
    assert.equal(byBm[1].title, 'The Crossing');

    // A bookmark on a message that is left out: its chapter starts at the next one.
    const left = formatted.filter(m => m.mesId !== 6);
    const byGone = formatter.splitIntoChapters(left, { splitByBookmarks: true, bookmarkMesIds: [6], bookmarkTitles: { 6: 'The Crossing' } });
    assert.deepEqual(byGone.map(c => [c.title, c.messages[0].mesId]), [['Chapter 1', 0], ['The Crossing', 7]]);

    const two = [{ mesId: 0, text: 'a' }, { mesId: 1, text: 'b', isHidden: true }, { mesId: 2, text: 'c', isSystem: true }];
    assert.deepEqual(formatter.formatStoryMessages(two).map(m => m.mesId), [0, 1]);
    assert.deepEqual(formatter.formatStoryMessages(two, { includeHidden: false }).map(m => m.mesId), [0]);
});
