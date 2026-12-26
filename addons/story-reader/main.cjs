'use strict';

const fs = require('fs');
const path = require('path');
const chats = require('./chats.cjs');
const search = require('./search.cjs');
const formatter = require('./formatter.cjs');
const exporter = require('./exporter.cjs');
const bookmarks = require('./bookmarks.cjs');
const { createPageJobs } = require('./jobs.cjs');

const DEFAULT_PREFS = {
    paper: 'dark',
    font: 'serif',
    fontSize: 14,
    stripThinking: true,
    stripOoc: false,
    showHidden: true,
    showSpeakers: true,
    showDates: false,
    splitByBookmarks: false,
    chapterSize: 40,
};

const VALID_PAPERS = new Set(['dark', 'sepia', 'light']);
const VALID_FONTS = new Set(['serif', 'sans']);

let activeCleanup = null;

function isInsideDir(baseDir, targetPath) {
    if (!baseDir || !targetPath) return false;
    const base = path.resolve(baseDir);
    const full = path.resolve(targetPath);
    const prefix = base.endsWith(path.sep) ? base : base + path.sep;
    return full.toLowerCase().startsWith(prefix.toLowerCase());
}

function normalizePrefs(raw, prev = DEFAULT_PREFS) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const base = { ...DEFAULT_PREFS, ...(prev || {}) };
    return {
        paper: VALID_PAPERS.has(src.paper) ? src.paper : base.paper,
        font: VALID_FONTS.has(src.font) ? src.font : base.font,
        fontSize: Math.max(11, Math.min(24, Number.isFinite(Number(src.fontSize)) ? Math.round(Number(src.fontSize)) : base.fontSize)),
        stripThinking: typeof src.stripThinking === 'boolean' ? src.stripThinking : base.stripThinking,
        stripOoc: typeof src.stripOoc === 'boolean' ? src.stripOoc : base.stripOoc,
        showHidden: typeof src.showHidden === 'boolean' ? src.showHidden : base.showHidden,
        showSpeakers: typeof src.showSpeakers === 'boolean' ? src.showSpeakers : base.showSpeakers,
        showDates: typeof src.showDates === 'boolean' ? src.showDates : base.showDates,
        splitByBookmarks: typeof src.splitByBookmarks === 'boolean' ? src.splitByBookmarks : base.splitByBookmarks,
        chapterSize: Math.max(5, Math.min(500, Number.isFinite(Number(src.chapterSize)) ? Math.round(Number(src.chapterSize)) : base.chapterSize)),
    };
}

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const jobs = createPageJobs(api, '__stStoryReader');
    const bookmarkStore = bookmarks.createBookmarkStore(api.storage, { maxBookmarks: 500 });
    let searchAbort = null;
    let exporting = false;

    const getStFolder = () => api.sillytavern.folder() || '';
    const getPrefs = () => normalizePrefs(api.storage.get('readerPrefs', DEFAULT_PREFS), DEFAULT_PREFS);
    const setPrefs = patch => {
        const next = normalizePrefs(patch, getPrefs());
        api.storage.set('readerPrefs', next);
        return next;
    };

    const resolveAllowedChat = chatRelPath => {
        const stFolder = getStFolder();
        if (!stFolder || !chatRelPath || typeof chatRelPath !== 'string') return null;
        const dirs = chats.resolveChatDirs(stFolder);
        if (!dirs.userDir || dirs.allowed.length === 0) return null;
        const candidate = path.resolve(dirs.userDir, chatRelPath);
        const safePath = chats.isPathInsideDirs(candidate, dirs.allowed);
        if (!safePath || !fs.existsSync(safePath)) return null;
        const normRel = chatRelPath.replace(/\\/g, '/');
        const parts = normRel.split('/');
        const kind = parts[0] === 'group chats' ? 'group' : 'character';
        const charDir = kind === 'character' ? (parts[1] || '') : '';
        const chatFile = path.basename(safePath);
        const chatName = chatFile.replace(/\.jsonl$/i, '');
        const groupName = kind === 'group' ? chats.groupNames(stFolder).get(chatName) || '' : '';
        return { groupName, fullPath: safePath, relPath: normRel, kind, charDir, chatFile, chatName };
    };

    // Inject page script
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    const chatList = () => chats.listAllChatFiles(getStFolder()).map(({ kind, charDir, groupName, chatName, relPath }) => ({ kind, charDir, groupName, chatName, relPath }));

    // Where the bookmarks of a chat are now.
    const bookmarksIn = (relPath, messages) => bookmarkStore.findForChat(relPath, b => chats.locate(messages, b.mesId, b.mark)?.mesId ?? null);
    const readMarked = async file => {
        const res = await chats.readChatJsonl(file);
        for (const m of res.messages) m.mark = chats.markOf(m);
        return res;
    };

    // Sidepanel IPC handlers
    api.sidepanel.handle('list-chats', () => ({ ok: true, chats: chatList() }));
    api.sidepanel.handle('init', () => {
        const list = chatList();
        return {
            ok: true,
            chats: list,
            bookmarks: bookmarkStore.list(),
            prefs: getPrefs(),
        };
    });

    api.sidepanel.handle('search', async (opts = {}) => {
        if (searchAbort) searchAbort.abort();
        const ac = new AbortController();
        searchAbort = ac;

        const res = await search.searchAllChats(getStFolder(), {
            query: opts?.query || '',
            regex: Boolean(opts?.regex),
            caseSensitive: Boolean(opts?.caseSensitive),
            speaker: opts?.speaker || 'all',
            characterFilter: opts?.characterFilter || '',
            includeSwipes: Boolean(opts?.includeSwipes),
            includeSystem: Boolean(opts?.includeSystem),
            maxResults: opts?.maxResults || 120,
            signal: ac.signal,
            onProgress: prog => {
                api.sidepanel.send({ type: 'search-progress', ...prog });
            },
        });
        if (searchAbort === ac) searchAbort = null;
        return res;
    });

    api.sidepanel.handle('cancel-search', () => {
        if (searchAbort) {
            searchAbort.abort();
            searchAbort = null;
            return { ok: true, cancelled: true };
        }
        return { ok: true, cancelled: false };
    });

    api.sidepanel.handle('open-reader', async (opts = {}) => {
        const info = resolveAllowedChat(opts?.chatRelPath);
        if (!info) return { ok: false, error: 'Chat file not found.' };
        const prefs = getPrefs();
        const readRes = await readMarked(info.fullPath);
        if (!readRes.ok) return { ok: false, error: readRes.error };

        const charName = chats.nameOf(readRes.header, info.charDir, info.groupName);
        const formatted = formatter.formatStoryMessages(readRes.messages, {
            stripThinking: prefs.stripThinking,
            stripOoc: prefs.stripOoc,
            includeHidden: prefs.showHidden,
            includeSystem: false,
        });
        const bmInfo = bookmarksIn(info.relPath, readRes.messages);
        const wants = opts?.focusMesId !== undefined && opts?.focusMesId !== null;
        const focus = wants ? chats.locate(readRes.messages, Number(opts.focusMesId), opts.mark) : null;
        return {
            ok: true,
            meta: {
                relPath: info.relPath,
                kind: info.kind,
                charDir: info.charDir,
                characterName: charName,
                chatName: info.chatName,
                skippedLines: readRes.skippedLines,
            },
            messages: formatted,
            totalRawMessages: readRes.messages.length,
            hiddenCount: readRes.messages.filter(m => m.isHidden).length,
            bookmarks: bmInfo.bookmarks,
            focusMesId: focus?.mesId ?? null,
            focusLost: wants && !focus ? 'This message isn\'t in the chat any more.' : focus && !focus.sure ? 'This message was changed since. This is the one with its number.' : '',
            prefs,
        };
    });

    api.sidepanel.handle('jump-message', async (opts = {}) => {
        const group = opts?.chatKind === 'group';
        const chatName = String(opts?.chatName || '');
        const charDir = group ? '' : String(opts?.charDir || '');
        const relPath = group ? `group chats/${chatName}.jsonl` : `chats/${charDir}/${chatName}.jsonl`;
        // SillyTavern makes a new chat when it is told to open one that isn't there.
        const info = chatName && (group || charDir) ? resolveAllowedChat(relPath) : null;
        if (!info) return { ok: false, error: 'This chat isn\'t there any more (deleted or renamed).' };
        const { messages, skippedLines } = await readMarked(info.fullPath);
        // It answers with an error and loads the whole page again then.
        if (skippedLines) return { ok: false, error: `SillyTavern can't open this chat: ${skippedLines} line${skippedLines === 1 ? ' of its file is' : 's of its file are'} damaged.` };
        const at = chats.locate(messages, Number(opts?.mesId) || 0, opts?.mark);
        if (!at) return { ok: false, error: 'This message isn\'t in the chat any more.' };
        const res = await jobs.run({ kind: 'jump-to-message', chatKind: group ? 'group' : 'character', charDir, chatName, mesId: at.mesId }, 60000);
        return { ...res, mesId: at.mesId, changed: !at.sure };
    });

    api.sidepanel.handle('save-bookmark', (opts = {}) => {
        return bookmarkStore.upsert(opts || {});
    });

    api.sidepanel.handle('note-bookmark', (opts = {}) => {
        return bookmarkStore.setNote(opts?.id, opts?.note);
    });

    api.sidepanel.handle('delete-bookmark', (opts = {}) => {
        return bookmarkStore.remove(opts?.id);
    });

    api.sidepanel.handle('list-bookmarks', (opts = {}) => {
        return { ok: true, bookmarks: bookmarkStore.list(opts || {}) };
    });

    api.sidepanel.handle('save-prefs', (patch = {}) => {
        return { ok: true, prefs: setPrefs(patch) };
    });

    api.sidepanel.handle('export-chat', async (opts = {}) => {
        const info = resolveAllowedChat(opts?.chatRelPath);
        if (!info) return { ok: false, error: 'Chat file not found.' };
        if (exporting) return { ok: false, error: 'An export is still open.' };
        const format = opts?.format === 'epub' || opts?.format === 'html' || opts?.format === 'md' ? opts.format : 'epub';
        const prefs = getPrefs();

        const readRes = await readMarked(info.fullPath);
        if (!readRes.ok) return { ok: false, error: readRes.error };

        const charName = chats.nameOf(readRes.header, info.charDir, info.groupName);
        const formatted = formatter.formatStoryMessages(readRes.messages, {
            stripThinking: prefs.stripThinking,
            stripOoc: prefs.stripOoc,
            includeHidden: prefs.showHidden,
            includeSystem: false,
        });
        const bmInfo = bookmarksIn(info.relPath, readRes.messages);
        if (!formatted.length) return { ok: false, error: 'Nothing to export: no readable messages with these settings.' };
        const exportOpts = {
            showSpeakers: prefs.showSpeakers,
            showDates: prefs.showDates,
            splitByBookmarks: prefs.splitByBookmarks,
            chapterSize: prefs.chapterSize,
            bookmarkMesIds: bmInfo.bookmarkMesIds,
            bookmarkTitles: bmInfo.bookmarkTitles,
        };
        const meta = { title: info.chatName, author: charName, characterName: charName };

        let result;
        if (format === 'epub') result = exporter.exportEpub(meta, formatted, exportOpts);
        else if (format === 'html') result = exporter.exportHtml(meta, formatted, exportOpts);
        else result = exporter.exportMarkdown(meta, formatted, exportOpts);

        const dataBuf = format === 'epub' ? result.buffer : Buffer.from(result.content, 'utf8');

        // Test-only non-interactive save path (strictly confined to ST_STORY_READER_TEST_EXPORT_DIR)
        const testExportDir = String(process.env.ST_STORY_READER_TEST_EXPORT_DIR || '').trim();
        let targetPath = null;
        if (testExportDir && opts?.outputPath) {
            const candidate = path.resolve(testExportDir, path.basename(String(opts.outputPath)));
            if (!isInsideDir(testExportDir, candidate)) {
                return { ok: false, error: 'Invalid test export path.' };
            }
            fs.mkdirSync(testExportDir, { recursive: true });
            targetPath = candidate;
        } else {
            const { dialog } = require('electron');
            const filters = format === 'epub'
                ? [{ name: 'EPUB eBook', extensions: ['epub'] }]
                : (format === 'html'
                    ? [{ name: 'HTML Page', extensions: ['html'] }]
                    : [{ name: 'Markdown', extensions: ['md'] }]);
            exporting = true;
            const picked = await dialog.showSaveDialog({
                title: `Export Story as ${format.toUpperCase()}`,
                defaultPath: result.filename,
                filters,
            }).finally(() => { exporting = false; });
            if (picked.canceled || !picked.filePath) {
                return { ok: false, cancelled: true };
            }
            targetPath = picked.filePath;
        }

        try {
            fs.writeFileSync(targetPath, dataBuf);
        } catch (err) {
            const why = ['EBUSY', 'EPERM', 'EACCES'].includes(err.code) ? 'It may be open in another program, or the folder is protected.' : err.code === 'ENOSPC' ? 'The disk is full.' : err.message;
            return { ok: false, error: `"${path.basename(targetPath)}" could not be written. ${why}` };
        }
        return {
            ok: true,
            savedPath: targetPath,
            filename: path.basename(targetPath),
            bytes: dataBuf.length,
            chapterCount: result.chapterCount,
            messageCount: result.messageCount,
            skippedLines: readRes.skippedLines,
        };
    });

    activeCleanup = () => {
        if (searchAbort) {
            searchAbort.abort();
            searchAbort = null;
        }
        jobs.stop();
    };
}

function deactivate() {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }
}

module.exports = { activate, deactivate };
