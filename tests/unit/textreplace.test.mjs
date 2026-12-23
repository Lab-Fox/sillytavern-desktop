import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
    compileQuery,
    preserveCase,
    findMatches,
    replaceAt,
    replaceAllInText,
    revertText,
    fingerprint,
    scanChat,
    scanWatchlist,
} from '../../shared/textreplace.js';
import * as pluschatfind from '../../pluschatfind.js';

test('compileQuery handles literal, wholeWord (Unicode/CJK/apostrophe), matchCase, regex, and ReDoS guard', () => {
    assert.equal(compileQuery({ query: '' }).empty, true);
    assert.equal(compileQuery({ query: 'a'.repeat(501) }).ok, false);

    // Whole word literal: "Ann" does not match "Anna", does match "Ann!" and "Ann's" vs curly apostrophe
    const w = compileQuery({ query: 'Ann', wholeWord: true, matchCase: true });
    assert.equal(w.ok, true);
    assert.equal(findMatches('Ann met Anna and ann.', w).length, 1);

    // Curly vs straight apostrophe equivalence
    const ap = compileQuery({ query: "don't", wholeWord: true });
    assert.equal(ap.ok, true);
    assert.equal(findMatches("I don\u2019t know, don't ask.", ap).length, 2);

    // CJK inside whole-word still matches
    const cjk = compileQuery({ query: '魔法', wholeWord: true });
    assert.equal(cjk.ok, true);
    assert.equal(findMatches('これは魔法の剣です', cjk).length, 1);

    // Regex syntax error
    const bad = compileQuery({ query: '(unclosed', regex: true });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /unterminated|invalid/i);

    // ReDoS nested quantifier rejection
    const redos = compileQuery({ query: '(a+)+b', regex: true });
    assert.equal(redos.ok, false);
    assert.match(redos.error, /nested quantifiers/i);
});

test('preserveCase keeps ALL CAPS, lower, and Title Case cleanly', () => {
    assert.equal(preserveCase('OZONE', 'rain'), 'RAIN');
    assert.equal(preserveCase('ozone', 'Rain'), 'rain');
    assert.equal(preserveCase('Ozone', 'fresh rain'), 'Fresh rain');
    assert.equal(preserveCase('oZoNe', 'rain'), 'rain');
});

test('replaceAt, replaceAllInText, and revertText round-trip byte-identically (literal & regex)', () => {
    const src = 'Ozone filled the air. OZONE! Smelled like ozone again.';
    const c = compileQuery({ query: 'ozone', wholeWord: true, matchCase: false });
    const all = replaceAllInText(src, c, 'rain', { preserve: true });
    assert.equal(all.text, 'Rain filled the air. RAIN! Smelled like rain again.');
    assert.equal(all.hits.length, 3);
    assert.equal(revertText(all.text, all.hits), src);

    // Single replacement with regex capture group
    const r = compileQuery({ query: 'shiver down (my|his) spine', regex: true, matchCase: false });
    const matches = findMatches('A shiver down his spine ran cold.', r);
    assert.equal(matches.length, 1);
    const one = replaceAt('A shiver down his spine ran cold.', matches[0].start, matches[0].end, 'chill in $1 bones', { compiled: r });
    assert.equal(one.text, 'A chill in his bones ran cold.');
    assert.equal(revertText(one.text, [one.hit]), 'A shiver down his spine ran cold.');

    // Zero-length regex does not infinite-loop
    const z = compileQuery({ query: 'a*', regex: true });
    assert.equal(z.ok, true);
    assert.deepEqual(findMatches('bbb', z), []);
});

test('scanChat respects speaker, hidden messages, and active vs all swipes', () => {
    const chat = [
        { name: 'Bot', is_user: false, is_system: false, mes: 'Ozone lingers.', swipe_id: 0, swipes: ['Ozone lingers.', 'Another ozone swipe.'] },
        { name: 'Fox', is_user: true, is_system: false, mes: 'Smells like ozone.' },
        { name: 'Sys', is_user: false, is_system: true, mes: 'Hidden ozone note.' },
    ];
    const c = compileQuery({ query: 'ozone', wholeWord: true });

    const def = scanChat(chat, c);
    assert.equal(def.totalMatches, 2);
    assert.equal(def.messageCount, 2);

    const aiOnly = scanChat(chat, c, { speaker: 'ai' });
    assert.equal(aiOnly.totalMatches, 1);
    assert.equal(aiOnly.matches[0].msgIndex, 0);

    const userOnly = scanChat(chat, c, { speaker: 'user' });
    assert.equal(userOnly.totalMatches, 1);
    assert.equal(userOnly.matches[0].msgIndex, 1);

    const withHidden = scanChat(chat, c, { includeHidden: true });
    assert.equal(withHidden.totalMatches, 3);

    const allSwipes = scanChat(chat, c, { swipeScope: 'all' });
    assert.equal(allSwipes.totalMatches, 3);
    assert.equal(allSwipes.matches.some(m => m.msgIndex === 0 && m.swipeIndex === 1 && !m.isActiveSwipe), true);
    assert.notEqual(fingerprint('hello'), fingerprint('world'));

    const wRes = scanWatchlist(chat, [
        { id: '1', find: 'ozone', replace: 'rain', wholeWord: true },
        { id: '2', find: 'nonexistent', replace: 'x', wholeWord: true },
    ], { speaker: 'all', swipeScope: 'active', includeHidden: false });
    assert.equal(wRes.matchedWords, 1);
    assert.equal(wRes.totalHits, 2);
    assert.equal(wRes.rows[0].item.find, 'ozone');
});

test('pluschatfind persists slop watchlist and records durable chat .jsonl backups via changes.js', async () => {
    const root = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'stdesk-17d-'));
    try {
        const userData = path.join(root, 'ud');
        const stDir = path.join(root, 'st');
        fs.mkdirSync(path.join(stDir, 'data', 'default-user', 'chats', 'Hero'), { recursive: true });
        fs.writeFileSync(path.join(stDir, 'server.js'), '// st');
        fs.writeFileSync(path.join(stDir, 'package.json'), JSON.stringify({ name: 'sillytavern' }));
        const chatPath = path.join(stDir, 'data', 'default-user', 'chats', 'Hero', 'TestChat.jsonl');
        fs.writeFileSync(chatPath, '{"user_name":"Fox"}\n{"mes":"ozone"}\n');

        pluschatfind.init({ userData });
        const initLoad = pluschatfind.loadSlop();
        assert.ok(initLoad.items.length >= 8);

        const saved = pluschatfind.saveSlop([
            { label: 'Custom', find: 'crimson orbs', replace: 'red eyes', wholeWord: false, regex: false, matchCase: false },
            { label: 'Dup', find: 'crimson orbs', replace: 'other', wholeWord: false, regex: false, matchCase: false },
        ]);
        assert.equal(saved.items.length, 1);
        assert.equal(pluschatfind.loadSlop().items[0].find, 'crimson orbs');

        const reset = pluschatfind.resetSlop();
        assert.equal(reset.items.length, pluschatfind.DEFAULT_SLOP.length);

        const rel = pluschatfind.resolveChatFile(stDir, 'chats/Hero/TestChat.jsonl');
        assert.equal(rel, 'data/default-user/chats/Hero/TestChat.jsonl');
        assert.equal(pluschatfind.resolveChatFile(stDir, '../secrets.json'), null);

        const b = await pluschatfind.backupBegin({ folder: stDir, chatRel: 'chats/Hero/TestChat.jsonl', meta: { chatId: 'TestChat', find: 'ozone', replace: 'rain', count: 1 } });
        assert.ok(b.id);
        fs.writeFileSync(chatPath, '{"user_name":"Fox"}\n{"mes":"rain"}\n');
        const fin = await pluschatfind.backupFinish(b.id);
        assert.equal(fin.ok, true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('scanChat with too many hits keeps the newest ones, whole messages, in the order of the chat', () => {
    const chat = Array.from({ length: 10 }, () => ({ mes: 'the the the', is_user: false }));
    const r = scanChat(chat, compileQuery({ query: 'the' }), { maxTotal: 10, newest: true });
    assert.equal(r.capped, true);
    assert.deepEqual(r.matches.map(m => m.msgIndex), [7, 7, 7, 8, 8, 8, 9, 9, 9]);
    assert.deepEqual(r.matches.slice(0, 3).map(m => m.occInMsg), [0, 1, 2]);
    const all = scanChat(chat, compileQuery({ query: 'the' }), { newest: true });
    assert.deepEqual(all, scanChat(chat, compileQuery({ query: 'the' })));
});
