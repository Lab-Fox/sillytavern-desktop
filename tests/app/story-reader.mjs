// Electron app test for Story Reader add-on (Batch 3).
// Runs against a throwaway SillyTavern clone (ST_CLONE) and isolated user data (ST_RUNS).
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { keepClone } from '../copilot/clone-setup.mjs';

const keep = keepClone(CLONE), CARD = path.join(CLONE, 'data', 'default-user', 'characters', 'default_Seraphina.png'), card = fs.readFileSync(CARD); // (the card holds the name of its open chat)

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const NAME = 'story-reader-app';
const DATA = path.join(RUNS, NAME);
const ID = 'story-reader';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/story-reader');
const SHOT_DIR = path.join(RUNS, 'story-reader');
const EXPORT_DIR = path.join(SHOT_DIR, 'exports');
const SHOT_SEARCH = path.join(SHOT_DIR, 'panel-search.png');
const SHOT_READER = path.join(SHOT_DIR, 'panel-reader.png');

const CHAT_DIR = path.join(CLONE, 'data', 'default-user', 'chats', 'default_Seraphina');
const CHAT_NAME = 'sr_test_lantern';
const CHAT_PATH = path.join(CHAT_DIR, `${CHAT_NAME}.jsonl`);

if (fs.existsSync(CHAT_PATH)) {
    throw new Error('Refusing to overwrite existing test chat in ST_CLONE.');
}

function copyAddon() {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dest = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(ADDON_SRC, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(ADDON_SRC, d.name), path.join(dest, d.name));
    }
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: { [ID]: true },
    }));
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(250);
    }
    return r;
};

fs.mkdirSync(CHAT_DIR, { recursive: true });
fs.mkdirSync(EXPORT_DIR, { recursive: true });

const syntheticLines = [
    JSON.stringify({ user_name: 'Fox', character_name: 'Seraphina', create_date: '2026-12-27' }),
    JSON.stringify({ name: 'Seraphina', is_user: false, is_system: false, send_date: '2026-12-27 12:00', mes: 'The rain tapped softly against the observatory glass.' }),
    JSON.stringify({ name: 'Fox', is_user: true, is_system: false, send_date: '2026-12-27 12:01', mes: 'I set a **brass lantern** beside the star chart.' }),
    JSON.stringify({ name: 'Seraphina', is_user: false, is_system: false, send_date: '2026-12-27 12:02', mes: '<think>secret internal note</think>Look! The *Golden Astrolabe* is aligned with the northern ridge.' }),
    JSON.stringify({ name: 'System', is_user: false, is_system: true, extra: { type: 'generic' }, send_date: '2026-12-27 12:03', mes: 'HIDDEN_SYSTEM_MARKER' }),
    JSON.stringify({ name: 'Fox', is_user: true, is_system: false, send_date: '2026-12-27 12:04', mes: 'We should follow its bearing before dawn.' }),
];
fs.writeFileSync(CHAT_PATH, syntheticLines.join('\n') + '\n', 'utf8');

process.env.ST_STORY_READER_TEST_EXPORT_DIR = EXPORT_DIR;
copyAddon();

let app;
try {
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);

    const stPage = await app.page(':8123/');
    await until(() => stPage.ev(`Boolean(window.SillyTavern?.getContext?.()?.openCharacterChat && window.__stStoryReader)`).catch(() => false), 25000);

    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    const P = await app.page(`${ID}/panel.html`);
    await until(() => P.ev(`document.readyState === 'complete' && Boolean(document.querySelector('#searchInput')) && /^(?:[1-9]\\d*)\\s+chat/.test(document.querySelector('#chatCountBadge')?.textContent || '')`).catch(() => false), 15000);

    // 1. Global search for unique phrase
    await P.ev(`(() => {
        document.querySelector('#searchInput').value = 'Golden Astrolabe';
        document.querySelector('#btnSearch').click();
        return 'ok';
    })()`);
    const foundHit = await until(() => P.ev(`Boolean(document.querySelector('#searchList .item[data-mes-id="2"] mark'))`).catch(() => false), 10000);
    check('Global search finds "Golden Astrolabe" at mesId 2 with highlight', Boolean(foundHit));

    const s1 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_SEARCH, Buffer.from(s1.result.data, 'base64'));
    check('panel-search.png saved', fs.existsSync(SHOT_SEARCH) && fs.statSync(SHOT_SEARCH).size > 2000);

    // 2. Open in Reader -> strips <think> & system message, renders <strong>/<em>, switches to Sepia
    await P.ev(`document.querySelector('#searchList .item[data-mes-id="2"] button.primary').click(); 'ok'`);
    const readerReady = await until(() => P.ev(`document.querySelectorAll('#readerBody .r-msg').length === 4`).catch(() => false), 10000);
    const readerText = await P.ev(`document.querySelector('#readerBody').innerHTML`);
    check('Reader renders 4 non-system messages, strips <think>, and formats bold/italic',
        Boolean(readerReady) && !readerText.includes('secret internal note') && !readerText.includes('HIDDEN_SYSTEM_MARKER') && readerText.includes('<strong>brass lantern</strong>') && readerText.includes('<em>Golden Astrolabe</em>'));

    await P.ev(`document.querySelector('.paper-btn[data-paper="sepia"]').click(); 'ok'`);
    const sepiaOk = await until(() => P.ev(`document.querySelector('#readerBody').dataset.paper === 'sepia'`).catch(() => false), 5000);
    check('Reader switches cleanly to Sepia paper theme', Boolean(sepiaOk));

    const s2 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_READER, Buffer.from(s2.result.data, 'base64'));
    check('panel-reader.png saved', fs.existsSync(SHOT_READER) && fs.statSync(SHOT_READER).size > 2000);

    // 3. Bookmark message #2
    await P.ev(`document.querySelector('#readerBody .r-msg[data-mes-id="2"] button').click(); 'ok'`);
    const bmAdded = await until(() => P.ev(`Number(document.querySelector('#cntBookmarks').textContent) === 1`).catch(() => false), 8000);
    check('Bookmarking message #2 updates Bookmarks count', Boolean(bmAdded));

    // 4. Jump to message #2 in SillyTavern
    await until(() => stPage.ev(`(window.SillyTavern?.getContext?.()?.characters?.length || 0) > 0`).catch(() => false), 15000);
    await P.ev(`[...document.querySelectorAll('#readerBody .r-msg[data-mes-id="2"] button')].find(b => b.textContent === 'Jump').click(); 'ok'`);
    const jumped = await until(() => stPage.ev(`Boolean(document.querySelector('.mes[mesid="2"]'))`).catch(() => false), 15000);
    const jumpDiag = await stPage.ev(`({ charId: window.SillyTavern?.getContext?.()?.characterId ?? null, chatId: window.SillyTavern?.getContext?.()?.getCurrentChatId?.() || '', mesCount: document.querySelectorAll('.mes').length })`).catch(() => ({}));
    const jumpNotice = await P.ev(`document.querySelector('#noticeBar')?.textContent || ''`).catch(() => '');
    check('Jump opens sr_test_lantern in SillyTavern with .mes[mesid="2"]', Boolean(jumped), JSON.stringify({ ...jumpDiag, notice: jumpNotice }));

    // 5. Export .epub, .html, and .md via test export dir
    const relPath = `chats/default_Seraphina/${CHAT_NAME}.jsonl`;
    const expEpub = await P.ev(`await desktopPanel.invoke('export-chat', { chatRelPath: ${JSON.stringify(relPath)}, format: 'epub', outputPath: 'sr_test.epub' })`);
    const expHtml = await P.ev(`await desktopPanel.invoke('export-chat', { chatRelPath: ${JSON.stringify(relPath)}, format: 'html', outputPath: 'sr_test.html' })`);
    const expMd = await P.ev(`await desktopPanel.invoke('export-chat', { chatRelPath: ${JSON.stringify(relPath)}, format: 'md', outputPath: 'sr_test.md' })`);
    check('Exports valid .epub, .html, and .md files',
        Boolean(expEpub?.ok && expHtml?.ok && expMd?.ok && fs.existsSync(expEpub.savedPath) && fs.existsSync(expHtml.savedPath) && fs.existsSync(expMd.savedPath)),
        JSON.stringify({ epub: expEpub?.bytes, html: expHtml?.bytes, md: expMd?.bytes }));

    const epubEntries = execSync(
        `pwsh -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${expEpub.savedPath.replace(/'/g, "''")}'); ($z.Entries | ForEach-Object { $_.FullName }) -join ','; $z.Dispose()"`,
        { encoding: 'utf8' }
    ).trim();
    check('Exported .epub passes .NET ZipFile check with mimetype & chapter-001.xhtml',
        epubEntries.includes('mimetype') && epubEntries.includes('OEBPS/chapter-001.xhtml'),
        epubEntries);

    // 6. Bookmarks tab -> Delete bookmark
    await P.ev(`document.querySelector('#tabBookmarks').click(); 'ok'`);
    const bmVis = await until(() => P.ev(`document.querySelectorAll('#bmList .item').length === 1`).catch(() => false), 8000);
    check('Bookmarks tab displays saved bookmark', Boolean(bmVis));
    await P.ev(`document.querySelector('#bmList .item button.danger').click(); 'ok'`);
    const bmDel = await until(() => P.ev(`Number(document.querySelector('#cntBookmarks').textContent) === 0`).catch(() => false), 8000);
    check('Deleting bookmark removes it cleanly', Boolean(bmDel));

    bar.close();
    P.close();
    stPage.close();
} finally {
    if (app) await app.quit().catch(() => {});
    await sleep(600);
    try { if (fs.existsSync(CHAT_PATH)) fs.rmSync(CHAT_PATH, { force: true }); } catch {}
    try { if (fs.existsSync(EXPORT_DIR)) fs.rmSync(EXPORT_DIR, { recursive: true, force: true }); } catch {}
    fs.writeFileSync(CARD, card);
    keep(); // (the chat too, when SillyTavern wrote it again)
}

finish();
