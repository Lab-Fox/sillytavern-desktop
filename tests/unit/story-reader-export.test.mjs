import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const zip = require('../../addons/story-reader/zip.cjs');
const formatter = require('../../addons/story-reader/formatter.cjs');
const exporter = require('../../addons/story-reader/exporter.cjs');
const bookmarks = require('../../addons/story-reader/bookmarks.cjs');

test('zip.cjs builds valid STORE and DEFLATE entries', () => {
    const buf = zip.buildZipBuffer([
        { name: 'mimetype', data: 'application/epub+zip', store: true },
        { name: 'hello.txt', data: 'Hello Story Reader!'.repeat(20) },
    ]);
    assert.equal(buf.readUInt32LE(0), 0x04034b50);
    assert.equal(buf.readUInt16LE(8), 0); // STORE method
    assert.equal(buf.readUInt16LE(28), 0); // zero extra field
    const nameLen = buf.readUInt16LE(26);
    assert.equal(buf.subarray(30, 30 + nameLen).toString('utf8'), 'mimetype');
    const dataStart = 30 + nameLen;
    const dataLen = buf.readUInt32LE(18);
    assert.equal(buf.subarray(dataStart, dataStart + dataLen).toString('utf8'), 'application/epub+zip');

    // Second entry is DEFLATE
    const lh2 = dataStart + dataLen;
    assert.equal(buf.readUInt32LE(lh2), 0x04034b50);
    assert.equal(buf.readUInt16LE(lh2 + 8), 8);
    const name2Len = buf.readUInt16LE(lh2 + 26);
    const comp2Len = buf.readUInt32LE(lh2 + 18);
    const comp2Start = lh2 + 30 + name2Len;
    const inflated = zlib.inflateRawSync(buf.subarray(comp2Start, comp2Start + comp2Len)).toString('utf8');
    assert.equal(inflated, 'Hello Story Reader!'.repeat(20));
});

test('exporter.cjs produces safe Markdown, HTML, and .NET-validated EPUB 3 archives', () => {
    const msgs = formatter.formatStoryMessages([
        { mesId: 0, name: 'Aria', isUser: false, sendDate: '2026-12-27', text: '<think>hidden</think>The **lantern** burned bright. <script>alert(1)</script>' },
        { mesId: 1, name: 'Fox', isUser: true, sendDate: '2026-12-27', text: 'I said "hello" & *stepped inside*.' },
        { mesId: 2, name: 'Aria', isUser: false, sendDate: '2026-12-27', text: 'Chapter two begins here.' },
    ]);
    const meta = { title: 'Lantern: Night/Story?', author: 'Aria & Fox' };

    const md = exporter.exportMarkdown(meta, msgs, { chapterSize: 5, splitByBookmarks: true, bookmarkMesIds: [2], bookmarkTitles: { 2: 'Inside' } });
    assert.equal(md.ok, true);
    assert.equal(md.filename, 'Lantern Night Story.md');
    assert.equal(md.chapterCount, 2);
    assert.match(md.content, /## Inside/);
    assert.doesNotMatch(md.content, /hidden/);

    const html = exporter.exportHtml(meta, msgs, { showSpeakers: false, chapterSize: 5, splitByBookmarks: true, bookmarkMesIds: [2], bookmarkTitles: { 2: 'Inside' } });
    assert.equal(html.ok, true);
    assert.doesNotMatch(html.content, /alert\(1\)/);
    assert.doesNotMatch(html.content, /class="speaker"/);
    assert.match(html.content, /data-theme="sepia"/);

    const epub = exporter.exportEpub(meta, msgs, { chapterSize: 5, splitByBookmarks: true, bookmarkMesIds: [2], bookmarkTitles: { 2: 'Inside' } });
    assert.equal(epub.ok, true);
    assert.equal(epub.chapterCount, 2);
    assert.equal(epub.filename, 'Lantern Night Story.epub');

    // Verify EPUB opens cleanly with .NET ZipFile and has exact required entries
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-epub-'));
    const epubPath = path.join(tmpDir, epub.filename);
    try {
        fs.writeFileSync(epubPath, epub.buffer);
        const raw = execSync(
            `pwsh -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${epubPath.replace(/'/g, "''")}'); $z.Entries | ForEach-Object { $_.FullName }; $sr=New-Object System.IO.StreamReader($z.GetEntry('OEBPS/chapter-001.xhtml').Open()); Write-Output '---CH1---'; Write-Output $sr.ReadToEnd(); $sr.Close(); $z.Dispose()"`,
            { encoding: 'utf8' }
        );
        for (const expected of [
            'mimetype',
            'META-INF/container.xml',
            'OEBPS/content.opf',
            'OEBPS/nav.xhtml',
            'OEBPS/toc.ncx',
            'OEBPS/style.css',
            'OEBPS/chapter-001.xhtml',
            'OEBPS/chapter-002.xhtml',
        ]) {
            assert.equal(raw.includes(expected), true, `missing EPUB entry: ${expected}`);
        }
        assert.equal(raw.includes('alert(1)'), false);
        assert.equal(raw.includes('<strong>lantern</strong>'), true);
        assert.equal(raw.includes('<em>stepped inside</em>'), true);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('bookmarks.cjs deduplicates upserts, finds chapter breaks sorted, removes, and round-trips JSON', () => {
    const map = new Map();
    const store = bookmarks.createBookmarkStore({
        get: (k, d) => (map.has(k) ? map.get(k) : d),
        set: (k, v) => map.set(k, v),
    });

    const b1 = store.upsert({ chatRelPath: 'chats/Aria/c1.jsonl', characterName: 'Aria', mesId: 12, note: 'Tavern Fight', excerpt: 'Steel clashed.' });
    const b2 = store.upsert({ chatRelPath: 'chats/Aria/c1.jsonl', characterName: 'Aria', mesId: 3, note: 'Arrival', excerpt: 'Rain fell.' });
    // Update existing (same chatRelPath + mesId)
    store.upsert({ chatRelPath: 'chats/Aria/c1.jsonl', characterName: 'Aria', mesId: 12, note: 'Bridge Duel', excerpt: 'Steel clashed.' });

    assert.equal(store.list().length, 2);
    const forChat = store.findForChat('chats/Aria/c1.jsonl');
    assert.deepEqual(forChat.bookmarkMesIds, [3, 12]);
    assert.equal(forChat.bookmarkTitles[12], 'Bridge Duel');

    // Saved again from the Reader, which has no note: the note stays. An empty one takes it away.
    store.upsert({ chatRelPath: 'chats/Aria/c1.jsonl', mesId: 12, excerpt: 'Steel clashed.' });
    assert.equal(store.findForChat('chats/Aria/c1.jsonl').bookmarkTitles[12], 'Bridge Duel');
    assert.equal(store.setNote(b2.bookmark.id, 'Rainy arrival').bookmark.note, 'Rainy arrival');
    assert.equal(store.setNote('nope', 'x').ok, false);

    const json = store.exportJson();
    store.remove(b1.bookmark.id);
    store.remove(b2.bookmark.id);
    assert.equal(store.list().length, 0);

    const imp = store.importJson(json, false);
    assert.equal(imp.ok, true);
    assert.equal(imp.importedCount, 2);
});
