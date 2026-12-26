'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const chats = require('./chats.cjs');
const search = require('./search.cjs');
const formatter = require('./formatter.cjs');
const exporter = require('./exporter.cjs');
const bookmarks = require('./bookmarks.cjs');

const DEFAULT_PREFS = {
    paper: 'dark',
    font: 'serif',
    fontSize: 14,
    stripThinking: true,
    stripOoc: false,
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

    const pendingJobs = new Map();
    const bookmarkStore = bookmarks.createBookmarkStore(api.storage, { maxBookmarks: 500 });
    let searchAbort = null;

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
        return { fullPath: safePath, relPath: normRel, kind, charDir, chatFile, chatName };
    };

    const runPageJob = (payload, timeoutMs = 20000) => {
        if (api.pages.count() <= 0) {
            return Promise.resolve({ ok: false, error: 'Open SillyTavern first.' });
        }
        const jobId = crypto.randomBytes(8).toString('hex');
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                if (pendingJobs.has(jobId)) {
                    pendingJobs.delete(jobId);
                    resolve({ ok: false, error: 'Timed out waiting for SillyTavern page.' });
                }
            }, timeoutMs);
            pendingJobs.set(jobId, { payload, claimed: false, owner: null, resolve, timer });
            try {
                api.pages.run(`window.__stStoryReader?.runJob(${JSON.stringify(jobId)})`);
            } catch (err) {
                clearTimeout(timer);
                pendingJobs.delete(jobId);
                resolve({ ok: false, error: err?.message || String(err) });
            }
        });
    };

    // Page RPC handlers
    api.pages.handle('job-pull', (_page, jobId, pageToken) => {
        const job = pendingJobs.get(String(jobId || ''));
        if (!job || job.claimed) return { claimed: false };
        job.claimed = true;
        job.owner = String(pageToken || '');
        return { claimed: true, ...job.payload };
    });

    api.pages.handle('job-done', (_page, jobId, result, pageToken) => {
        const key = String(jobId || '');
        const job = pendingJobs.get(key);
        if (!job || (job.owner && job.owner !== String(pageToken || ''))) return { ok: false };
        clearTimeout(job.timer);
        pendingJobs.delete(key);
        job.resolve(result && typeof result === 'object' ? result : { ok: false, error: 'Invalid page response.' });
        return { ok: true };
    });

    // Inject page script
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    // Sidepanel IPC handlers
    api.sidepanel.handle('init', () => {
        const list = chats.listAllChatFiles(getStFolder());
        return {
            ok: true,
            chatCount: list.length,
            chats: list.slice(0, 200).map(({ kind, charDir, chatName, relPath, size, mtimeMs }) => ({
                kind, charDir, chatName, relPath, size, mtimeMs,
            })),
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
        const readRes = await chats.readChatJsonl(info.fullPath);
        if (!readRes.ok) return { ok: false, error: readRes.error };

        const charName = String(readRes.header?.character_name || info.charDir || 'Group Chat');
        const formatted = formatter.formatStoryMessages(readRes.messages, {
            stripThinking: prefs.stripThinking,
            stripOoc: prefs.stripOoc,
            includeSystem: false,
        });
        const bmInfo = bookmarkStore.findForChat(info.relPath);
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
            bookmarks: bmInfo.bookmarks,
            focusMesId: opts?.focusMesId !== undefined && opts?.focusMesId !== null ? Number(opts.focusMesId) : null,
            prefs,
        };
    });

    api.sidepanel.handle('jump-message', async (opts = {}) => {
        return await runPageJob({
            kind: 'jump-to-message',
            chatKind: opts?.chatKind || 'character',
            charDir: opts?.charDir || '',
            chatName: opts?.chatName || '',
            mesId: Number(opts?.mesId) || 0,
        }, 25000);
    });

    api.sidepanel.handle('save-bookmark', (opts = {}) => {
        return bookmarkStore.upsert(opts || {});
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
        const format = opts?.format === 'epub' || opts?.format === 'html' || opts?.format === 'md' ? opts.format : 'epub';
        const prefs = getPrefs();

        const readRes = await chats.readChatJsonl(info.fullPath);
        if (!readRes.ok) return { ok: false, error: readRes.error };

        const charName = String(readRes.header?.character_name || info.charDir || 'Group Chat');
        const formatted = formatter.formatStoryMessages(readRes.messages, {
            stripThinking: prefs.stripThinking,
            stripOoc: prefs.stripOoc,
            includeSystem: false,
        });
        const bmInfo = bookmarkStore.findForChat(info.relPath);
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
            const picked = await dialog.showSaveDialog({
                title: `Export Story as ${format.toUpperCase()}`,
                defaultPath: result.filename,
                filters,
            });
            if (picked.canceled || !picked.filePath) {
                return { ok: false, cancelled: true };
            }
            targetPath = picked.filePath;
        }

        fs.writeFileSync(targetPath, dataBuf);
        return {
            ok: true,
            savedPath: targetPath,
            filename: path.basename(targetPath),
            bytes: dataBuf.length,
            chapterCount: result.chapterCount,
            messageCount: result.messageCount,
        };
    });

    activeCleanup = () => {
        if (searchAbort) {
            searchAbort.abort();
            searchAbort = null;
        }
        for (const job of pendingJobs.values()) {
            clearTimeout(job.timer);
            job.resolve({ ok: false, error: 'Add-on deactivated.' });
        }
        pendingJobs.clear();
    };
}

function deactivate() {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }
}

module.exports = { activate, deactivate };
