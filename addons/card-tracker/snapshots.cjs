'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VALID_ID_RE = /^[a-z0-9_-]{4,64}$/i;

function isSafeId(id) {
    return typeof id === 'string' && VALID_ID_RE.test(id);
}

function insideDir(baseDir, targetPath) {
    const base = path.resolve(baseDir);
    const full = path.resolve(targetPath);
    const prefix = base.endsWith(path.sep) ? base : base + path.sep;
    return full.toLowerCase().startsWith(prefix.toLowerCase()) ? full : null;
}

function createSnapshotStore(baseDir, opts = {}) {
    const root = path.resolve(String(baseDir || ''));
    if (!root) throw new Error('Snapshot store baseDir is required.');
    const maxSnapshots = Math.max(1, Math.min(200, Number(opts.maxSnapshots) || 30));
    const indexPath = path.join(root, 'index.json');
    const avatarsDir = path.join(root, 'avatars');

    function ensureDirs() {
        fs.mkdirSync(avatarsDir, { recursive: true });
    }

    let cached = null; // (nobody else writes it)
    function loadAll() {
        if (cached) return cached;
        if (!fs.existsSync(indexPath)) return [];
        const text = fs.readFileSync(indexPath, 'utf8'); // (held by another program: an error, not an empty history)
        try {
            const parsed = JSON.parse(text);
            cached = Array.isArray(parsed) ? parsed : [];
        } catch {
            try { fs.renameSync(indexPath, `${indexPath}.${Date.now()}.bad`); } catch { /* held */ }
            cached = [];
        }
        return cached;
    }

    // The card's two versions as they were (large): a file of its own, so the list stays quick.
    const versionFileFor = id => (isSafeId(id) ? path.join(root, 'versions', `${id}.json`) : null);
    const putVersion = (id, record) => { const f = versionFileFor(id); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(record)); };
    // undefined: the snapshot is from before there were two versions; null: the card had none then
    const readVersion = id => { try { return JSON.parse(fs.readFileSync(versionFileFor(id), 'utf8')); } catch { return undefined; } };

    function saveAll(items) {
        ensureDirs();
        cached = items;
        const tmp = `${indexPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8');
        fs.renameSync(tmp, indexPath);
    }

    function avatarFileFor(id) {
        if (!isSafeId(id)) return null;
        return insideDir(avatarsDir, path.join(avatarsDir, `${id}.png`));
    }

    function removeAvatarFile(id) {
        try { fs.rmSync(versionFileFor(id), { force: true }); } catch {}
        const p = avatarFileFor(id);
        if (p && fs.existsSync(p)) {
            try { fs.rmSync(p, { force: true }); } catch {}
        }
    }

    function saveSnapshot(input = {}) {
        ensureDirs();
        const items = loadAll();
        const id = `snap_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const hasAvatarBackup = Buffer.isBuffer(input.avatarBuffer) && input.avatarBuffer.length > 0;

        if (hasAvatarBackup) {
            const avPath = avatarFileFor(id);
            if (avPath) fs.writeFileSync(avPath, input.avatarBuffer);
        }

        const entry = {
            id,
            createdAt: Date.now(),
            avatar: String(input.avatar || ''),
            cardName: String(input.cardName || ''),
            sourcePath: String(input.sourcePath || ''),
            folder: String(input.folder || ''), // the SillyTavern the card is in
            appliedFields: Array.isArray(input.appliedFields) ? input.appliedFields.map(String) : [],
            localFields: input.localFields ? JSON.parse(JSON.stringify(input.localFields)) : {},
            hasAvatarBackup,
            world: input.world ? JSON.parse(JSON.stringify(input.world)) : null, // { name, data }: the World Info before
            why: String(input.why || ''),
            activeAfter: '', // the version that was in use when it was done: Undo belongs to that one
            after: null, // what the update left behind: anything else at Undo was written later
        };

        if (input.prevVersion !== undefined) putVersion(id, input.prevVersion);
        items.unshift(entry);
        while (items.length > maxSnapshots) {
            const dropped = items.pop();
            if (dropped && dropped.id) removeAvatarFile(dropped.id);
        }
        saveAll(items);
        return entry;
    }

    function updateSnapshot(id, patch) {
        const items = loadAll();
        const entry = items.find(x => x.id === id);
        if (!entry) return null;
        Object.assign(entry, JSON.parse(JSON.stringify(patch)));
        saveAll(items);
        return entry;
    }

    function listSnapshots(avatarFilter = '') {
        const items = loadAll();
        const filter = String(avatarFilter || '').trim();
        const filtered = filter ? items.filter(x => x.avatar === filter) : items;
        return filtered.map(({ localFields, world, after, ...meta }) => ({
            ...meta,
            fieldCount: localFields && typeof localFields === 'object' ? Object.keys(localFields).length : 0,
        }));
    }

    function getSnapshot(id) {
        if (!isSafeId(id)) return null;
        return loadAll().find(x => x.id === id) || null;
    }

    function readAvatarBackup(id) {
        const p = avatarFileFor(id);
        if (!p || !fs.existsSync(p)) return null;
        try {
            return fs.readFileSync(p);
        } catch {
            return null;
        }
    }

    function deleteSnapshot(id) {
        if (!isSafeId(id)) return false;
        const items = loadAll();
        const next = items.filter(x => x.id !== id);
        if (next.length === items.length) return false;
        removeAvatarFile(id);
        saveAll(next);
        return true;
    }

    return {
        readVersion,
        saveSnapshot,
        updateSnapshot,
        listSnapshots,
        getSnapshot,
        readAvatarBackup,
        deleteSnapshot,
    };
}

module.exports = {
    createSnapshotStore,
    isSafeId,
};
