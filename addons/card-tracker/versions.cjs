'use strict';

// Two-version storage & 3-way merge engine for Card Tracker (Batch 46).
// Keeps the creator's original byte-for-byte beside the user's own version ("Yours"),
// merges updates field-by-field like Git/shared/presetupdate.js so user edits are
// never silently overwritten, and tracks own edits (e.g. Batch 45 greeting cleanup).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const diff = require('./diff.cjs');
const { cardDate } = require('./checks.cjs');

const CONTENT_FIELDS = diff.TRACKED_FIELDS.filter(f => f.kind !== 'avatar');
const CONTENT_KEYS = CONTENT_FIELDS.map(f => f.key);
const hash = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 20);

function cloneValue(v) {
    if (v === undefined) return undefined;
    if (v === null || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
}

function cloneFields(fields) {
    const src = fields && typeof fields === 'object' ? fields : {};
    const out = {};
    for (const f of CONTENT_FIELDS) {
        const v = src[f.key];
        if (v === undefined) {
            out[f.key] = f.kind === 'tags' || f.kind === 'greetings' ? [] : (f.kind === 'lorebook' ? null : '');
        } else {
            out[f.key] = cloneValue(v);
        }
    }
    return out;
}

function isRemoteBlank(key, value) {
    if (key === 'tags' || key === 'alternate_greetings') {
        return !Array.isArray(value) || value.length === 0;
    }
    if (key === 'character_book') {
        return !hasLorebookEntries(value);
    }
    return String(value ?? '') === '';
}

function hasLorebookEntries(book) {
    if (!book || typeof book !== 'object') return false;
    const entries = book.entries;
    if (Array.isArray(entries)) return entries.length > 0;
    if (entries && typeof entries === 'object') return Object.keys(entries).length > 0;
    return false;
}

// One JSON file per (folder, avatar), atomic write (.tmp + renameSync), same pattern as remotes.cjs.
function createVersionStore(dir) {
    const home = folder => path.join(dir, hash(path.resolve(folder || '.').toLowerCase()));
    const fileOf = (folder, avatar) => path.join(home(folder), `${hash(avatar)}.json`);
    return {
        save(folder, avatar, record) {
            const file = fileOf(folder, avatar);
            const tmp = `${file}.tmp`;
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(tmp, JSON.stringify({ ...record, version: 1, avatar }));
            fs.renameSync(tmp, file);
        },
        get(folder, avatar) {
            try {
                const rec = JSON.parse(fs.readFileSync(fileOf(folder, avatar), 'utf8'));
                return rec && rec.avatar === avatar ? rec : null;
            } catch {
                return null;
            }
        },
        async load(folder, avatars) {
            const out = new Map();
            const list = Array.isArray(avatars) ? avatars : [];
            await Promise.all(list.map(async avatar => {
                try {
                    const rec = JSON.parse(await fs.promises.readFile(fileOf(folder, avatar), 'utf8'));
                    if (rec && rec.avatar === avatar) out.set(avatar, rec);
                } catch { /* no record yet */ }
            }));
            // Prune records for cards that were deleted.
            if (list.length) {
                const wanted = new Set(list.map(a => `${hash(a)}.json`));
                for (const f of await fs.promises.readdir(home(folder)).catch(() => [])) {
                    if (/^[0-9a-f]{20}\.json$/.test(f) && !wanted.has(f)) {
                        await fs.promises.rm(path.join(home(folder), f), { force: true }).catch(() => {});
                    }
                }
            }
            return out;
        },
        remove(folder, avatar) {
            try { fs.rmSync(fileOf(folder, avatar), { force: true }); } catch { /* ignore */ }
        },
    };
}

// 46.3: For cards that are here already, establish the creator's original automatically
// when every content field matches Chub OR when Chub's lastActivityAt is older than create_date.
function canAutoEstablishBaseline({ localFields, remoteFields, remoteMeta, createDate, existingRecord }) {
    if (existingRecord?.original?.fields) return { establish: false, source: null };
    if (!localFields || !remoteFields) return { establish: false, source: null };

    const allMatch = CONTENT_KEYS.every(k => {
        if (k === 'character_book' && !hasLorebookEntries(remoteFields.character_book)) return true;
        return diff.sameValue(k, localFields[k], remoteFields[k]);
    });
    if (allMatch) return { establish: true, source: 'matched' };

    const remoteAt = Date.parse(remoteMeta?.lastActivityAt || '');
    const cameAt = cardDate(createDate);
    if (Number.isFinite(remoteAt) && Number.isFinite(cameAt) && remoteAt < cameAt) {
        return { establish: true, source: 'inferred-date' };
    }
    return { establish: false, source: null };
}

function makeInitialRecord({ avatar, sourcePath, remoteFields, remoteMeta, localFields, source, fetchedAt = Date.now() }) {
    return {
        version: 1,
        avatar,
        sourcePath: sourcePath || '',
        active: 'yours',
        original: {
            fields: cloneFields(remoteFields),
            fetchedAt,
            lastActivityAt: String(remoteMeta?.lastActivityAt || ''),
            pictureStamp: String(remoteMeta?.pictureStamp || ''),
        },
        yours: localFields ? { fields: cloneFields(localFields), world: null, savedAt: fetchedAt } : null,
        base: {
            fields: cloneFields(remoteFields),
            establishedAt: fetchedAt,
            source,
        },
        ownEdits: {},
    };
}

// 46.2: Pure 3-way merge planner.
// Classifies each tracked field as:
//   'only-creator' | 'only-yours' | 'conflict' | 'ask'
function planCardUpdate({ record, localFields, remoteFields, remoteMeta, pinnedFields = [], avatarChanged = false, mine = false, world = null }) {
    const pinnedSet = new Set(Array.isArray(pinnedFields) ? pinnedFields : []);
    const yoursFields = record?.active === 'original' && record?.yours?.fields
        ? record.yours.fields
        : (localFields || {});
    const ownEdits = record?.ownEdits && typeof record.ownEdits === 'object' ? record.ownEdits : {};

    let hasBase = Boolean(record?.base?.fields);
    let baseFields = hasBase ? record.base.fields : null;

    // Compatibility: if baseline was only inferred from an older timestamp and Chub's timestamp
    // later became newer without changing any field content, don't hide unconfirmed differences.
    if (hasBase && record.base.source === 'inferred-date' && !mine && record.original?.fields) {
        const remoteSameAsOrig = CONTENT_KEYS.every(k => diff.sameValue(k, record.original.fields[k], remoteFields?.[k]));
        const stampMoved = String(remoteMeta?.lastActivityAt || '') !== String(record.original.lastActivityAt || '');
        if (remoteSameAsOrig && stampMoved) {
            hasBase = false;
            baseFields = null;
        }
    }

    const byKey = {};
    const keptYours = [];
    let hasUpdates = false;
    let firstUnknownOriginal = false;

    for (const meta of diff.TRACKED_FIELDS) {
        const k = meta.key;
        const pinned = pinnedSet.has(k);
        const ownEdit = ownEdits[k] || null;
        const remoteEmptyBook = k === 'character_book' && !hasLorebookEntries(remoteFields?.character_book);

        let status = 'same';
        let defaultSelected = false;
        let defaultChoice = 'keep';

        if (hasBase) {
            // Batch 42.3: if Chub omits a lorebook (empty/null), it is never shown as an update or 1->0 diff.
            if (k === 'character_book' && remoteEmptyBook && !ownEdit) continue;
            const userChanged = Boolean(ownEdit) || (k !== 'avatar' && !diff.sameValue(k, baseFields[k], yoursFields[k]));
            const creatorChanged = k === 'avatar'
                ? Boolean(avatarChanged)
                : (!remoteEmptyBook && !diff.sameValue(k, baseFields[k], remoteFields?.[k]));

            if (!creatorChanged && !userChanged) {
                status = 'same';
            } else if (!creatorChanged && userChanged) {
                // Only user changed (and creator didn't): kept automatically, never an update.
                status = 'only-yours';
                defaultSelected = false;
                defaultChoice = 'keep';
                keptYours.push({ key: k, label: meta.label, ownEditBy: ownEdit?.by || null });
            } else if (creatorChanged && !userChanged) {
                status = 'only-creator';
                const blank = k !== 'avatar' && isRemoteBlank(k, remoteFields?.[k]);
                const skipWorld = k === 'character_book' && Boolean(world);
                defaultSelected = !pinned && k !== 'avatar' && !blank && !skipWorld;
                defaultChoice = defaultSelected ? 'take' : 'keep';
            } else {
                // Both changed the same part.
                if (k !== 'avatar' && diff.sameValue(k, yoursFields[k], remoteFields?.[k])) {
                    status = 'same';
                } else {
                    status = 'conflict';
                    defaultSelected = false;
                    defaultChoice = 'keep';
                }
            }
        } else {
            // No confirmed baseline yet (existing card imported before Batch 46).
            if (k === 'avatar') {
                if (avatarChanged) {
                    status = 'only-creator';
                    defaultSelected = false;
                    defaultChoice = 'keep';
                }
            } else if (diff.sameValue(k, yoursFields[k], remoteFields?.[k])) {
                status = 'same';
            } else if (remoteEmptyBook) {
                status = 'same';
            } else if (ownEdit) {
                // 46.4: e.g. greeting cleaned up in Batch 45 — never silently undone!
                status = 'conflict';
                defaultSelected = false;
                defaultChoice = 'keep';
            } else if (mine) {
                status = 'only-yours';
                defaultSelected = false;
                defaultChoice = 'keep';
                keptYours.push({ key: k, label: meta.label, ownEditBy: null });
            } else {
                status = 'ask';
                firstUnknownOriginal = true;
                const blank = isRemoteBlank(k, remoteFields?.[k]);
                const skipWorld = k === 'character_book' && Boolean(world);
                defaultSelected = !pinned && !blank && !skipWorld;
                defaultChoice = defaultSelected ? 'take' : 'keep';
            }
        }

        if (status === 'same') continue;

        if (!pinned && status !== 'only-yours') {
            hasUpdates = true;
        }

        byKey[k] = {
            key: k,
            status,
            pinned,
            defaultSelected,
            defaultChoice,
            ownEditBy: ownEdit?.by || null,
            baseValue: hasBase && k !== 'avatar' ? cloneValue(baseFields[k]) : (ownEdit?.beforeValue !== undefined ? cloneValue(ownEdit.beforeValue) : undefined),
            yoursValue: k !== 'avatar' ? cloneValue(yoursFields[k]) : undefined,
            theirsValue: k !== 'avatar' ? cloneValue(remoteFields?.[k]) : undefined,
        };
    }

    const originalChanged = !record?.original?.fields
        || CONTENT_KEYS.some(k => !diff.sameValue(k, record.original.fields[k], remoteFields?.[k]))
        || (Boolean(avatarChanged) && String(remoteMeta?.pictureStamp || '') !== String(record.original.pictureStamp || ''));

    return {
        hasBase,
        hasUpdates,
        firstUnknownOriginal,
        originalChanged,
        byKey,
        keptYours,
        yoursFields,
    };
}

// Applies user choices to produce updated two-version record & target "Yours" fields.
// Does NOT mutate inputs; record.original.fields is always an exact byte-for-byte clone of remoteFields.
function applyCardPlan({ record, localFields, remoteFields, remoteMeta, choices = null, selectedFields = null, avatar, sourcePath, fetchedAt = Date.now(), now = Date.now() }) {
    const yoursFields = record?.active === 'original' && record?.yours?.fields
        ? record.yours.fields
        : (localFields || {});
    const taken = new Set();

    if (choices && typeof choices === 'object') {
        for (const [k, v] of Object.entries(choices)) {
            if (v === 'take') taken.add(k);
        }
    } else if (Array.isArray(selectedFields)) {
        for (const k of selectedFields) taken.add(String(k));
    }

    const nextYoursFields = cloneFields(yoursFields);
    const takenContentKeys = [];
    for (const k of CONTENT_KEYS) {
        if (taken.has(k)) {
            nextYoursFields[k] = cloneValue(remoteFields?.[k] !== undefined ? remoteFields[k] : nextYoursFields[k]);
            if (!diff.sameValue(k, yoursFields[k], nextYoursFields[k])) {
                takenContentKeys.push(k);
            }
        }
    }

    const nextOwnEdits = {};
    const prevOwn = record?.ownEdits && typeof record.ownEdits === 'object' ? record.ownEdits : {};
    for (const [k, v] of Object.entries(prevOwn)) {
        if (!taken.has(k)) nextOwnEdits[k] = cloneValue(v);
    }

    const nextRecord = {
        version: 1,
        avatar: avatar || record?.avatar || '',
        sourcePath: sourcePath || record?.sourcePath || '',
        active: record?.active || 'yours',
        original: {
            fields: cloneFields(remoteFields),
            fetchedAt,
            lastActivityAt: String(remoteMeta?.lastActivityAt || ''),
            pictureStamp: String(remoteMeta?.pictureStamp || ''),
        },
        yours: {
            fields: cloneFields(nextYoursFields),
            world: record?.yours?.world ? cloneValue(record.yours.world) : null,
            savedAt: now,
        },
        base: {
            fields: cloneFields(remoteFields),
            establishedAt: now,
            source: 'reconciled',
        },
        ownEdits: nextOwnEdits,
    };

    return {
        nextRecord,
        nextYoursFields,
        changedYoursKeys: takenContentKeys,
        takeAvatar: taken.has('avatar'),
    };
}

module.exports = {
    CONTENT_FIELDS,
    CONTENT_KEYS,
    cloneValue,
    cloneFields,
    hasLorebookEntries,
    createVersionStore,
    canAutoEstablishBaseline,
    makeInitialRecord,
    planCardUpdate,
    applyCardPlan,
};
