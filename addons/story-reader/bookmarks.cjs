'use strict';

const crypto = require('crypto');

const EXPORT_FORMAT = 'st-story-reader-bookmarks-v1';

function createBookmarkStore(storage, opts = {}) {
    const maxBookmarks = Math.max(10, Math.min(2000, Number(opts.maxBookmarks) || 500));

    function loadAll() {
        const raw = storage.get('bookmarks', []);
        return Array.isArray(raw) ? raw : [];
    }

    function saveAll(items) {
        storage.set('bookmarks', items.slice(0, maxBookmarks));
    }

    function upsert(input = {}) {
        const chatRelPath = String(input.chatRelPath || '').trim();
        const mesId = Number(input.mesId);
        if (!chatRelPath || !Number.isInteger(mesId) || mesId < 0) {
            return { ok: false, error: 'Invalid bookmark target.' };
        }

        const items = loadAll();
        const idx = items.findIndex(b => b.chatRelPath === chatRelPath && Number(b.mesId) === mesId);
        const now = Date.now();
        const entry = {
            id: idx >= 0 ? items[idx].id : `bm_${now}_${crypto.randomBytes(3).toString('hex')}`,
            chatRelPath,
            chatKind: input.chatKind === 'group' ? 'group' : 'character',
            charDir: String(input.charDir || ''),
            characterName: String(input.characterName || ''),
            chatName: String(input.chatName || ''),
            mesId,
            speakerName: String(input.speakerName || ''),
            excerpt: String(input.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 240),
            note: String(input.note || '').trim().slice(0, 200),
            chapterBreak: input.chapterBreak !== undefined ? Boolean(input.chapterBreak) : true,
            createdAt: idx >= 0 ? items[idx].createdAt : now,
            updatedAt: now,
        };

        if (idx >= 0) items.splice(idx, 1);
        items.unshift(entry);
        saveAll(items);
        return { ok: true, bookmark: entry, bookmarks: loadAll() };
    }

    function list(filter = {}) {
        const items = loadAll();
        const rel = String(filter?.chatRelPath || '').trim();
        const q = String(filter?.query || '').trim().toLowerCase();
        return items.filter(b => {
            if (rel && b.chatRelPath !== rel) return false;
            if (q) {
                const hay = `${b.characterName} ${b.chatName} ${b.speakerName} ${b.note} ${b.excerpt}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function findForChat(chatRelPath) {
        const listFor = list({ chatRelPath }).slice().sort((a, b) => a.mesId - b.mesId);
        const bookmarkMesIds = [];
        const bookmarkTitles = {};
        for (const b of listFor) {
            if (!b.chapterBreak) continue;
            bookmarkMesIds.push(b.mesId);
            if (b.note) bookmarkTitles[b.mesId] = b.note;
        }
        return { bookmarks: listFor, bookmarkMesIds, bookmarkTitles };
    }

    function remove(id) {
        const key = String(id || '');
        const items = loadAll();
        const next = items.filter(b => b.id !== key);
        if (next.length === items.length) return { ok: false, removed: false, bookmarks: items };
        saveAll(next);
        return { ok: true, removed: true, bookmarks: loadAll() };
    }

    function exportJson() {
        return JSON.stringify({
            format: EXPORT_FORMAT,
            exportedAt: new Date().toISOString(),
            bookmarks: loadAll(),
        }, null, 2);
    }

    function importJson(jsonText, merge = true) {
        let parsed;
        try {
            parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
        } catch {
            return { ok: false, error: 'Invalid JSON.' };
        }
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.bookmarks)) {
            return { ok: false, error: 'Invalid bookmarks JSON payload.' };
        }
        if (!merge) saveAll([]);
        let count = 0;
        for (const bm of parsed.bookmarks) {
            const res = upsert(bm);
            if (res.ok) count++;
        }
        return { ok: true, importedCount: count, bookmarks: loadAll() };
    }

    return {
        upsert,
        list,
        findForChat,
        remove,
        exportJson,
        importJson,
    };
}

module.exports = {
    EXPORT_FORMAT,
    createBookmarkStore,
};
