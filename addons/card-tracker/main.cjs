'use strict';

const fs = require('fs');
const path = require('path');
const png = require('./png.cjs');
const scanner = require('./scanner.cjs');
const diff = require('./diff.cjs');
const chub = require('./chub.cjs');
const snapshots = require('./snapshots.cjs');
const { createPageJobs } = require('./jobs.cjs');

let activeCleanup = null;

function isSafeAvatarFile(file) {
    if (typeof file !== 'string' || !file) return false;
    if (file.includes('\0') || file.includes('/') || file.includes('\\') || file.includes('..')) return false;
    if (path.basename(file) !== file) return false;
    return /\.png$/i.test(file);
}

function resolveCharsDir(stFolder) {
    if (!stFolder) return null;
    const primary = path.join(stFolder, 'data', 'default-user', 'characters');
    if (fs.existsSync(primary)) return primary;
    const legacy = path.join(stFolder, 'public', 'characters');
    if (fs.existsSync(legacy)) return legacy;
    return primary;
}

function getMockOptions() {
    const raw = String(process.env.ST_CARD_TRACKER_MOCK_BASE || '').trim();
    if (/^http:\/\/127\.0\.0\.1:\d+$/i.test(raw)) {
        return {
            apiBase: raw,
            searchBase: raw,
            allowLocalhost: true,
            rateLimiter: async () => {},
        };
    }
    return {};
}

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const jobs = createPageJobs(api, '__stCardTracker');
    const fileCache = new Map(); // avatar -> what is in the file (scanner.cjs)
    let scanning = null;
    const remoteCache = new Map(); // avatar -> { fullPath, fields, remoteMeta, fetchedAt, error, reason }
    const snapshotStore = snapshots.createSnapshotStore(path.join(__dirname, 'user', 'snapshots'), { maxSnapshots: 30 });
    let lastScan = { cards: [], summary: { total: 0, linked: 0, unlinked: 0, ignored: 0, errors: 0 } };
    let activeAbort = null;

    const getManualLinks = () => {
        const raw = api.storage.get('manualLinks', {});
        return raw && typeof raw === 'object' ? raw : {};
    };
    const getIgnored = () => {
        const raw = api.storage.get('ignored', {});
        return raw && typeof raw === 'object' ? raw : {};
    };
    const getPinnedMap = () => {
        const raw = api.storage.get('pinnedFields', {});
        return raw && typeof raw === 'object' ? raw : {};
    };
    // avatar -> { path, stamp }: the picture on Chub that the card's own one stands for.
    const getPictures = () => {
        const raw = api.storage.get('pictures', {});
        return raw && typeof raw === 'object' ? raw : {};
    };
    const DAY = 24 * 60 * 60 * 1000;
    const pictureChanged = (card, cached, pictures) => {
        const { pictureStamp: stamp, pictureAt } = cached.remoteMeta || {};
        if (!stamp) return false; // Chub didn't say
        const known = pictures[card.avatar];
        if (known?.path === cached.fullPath) return known.stamp !== stamp;
        // Never seen: new only if it was put there after the card came to this PC.
        const cameAt = Date.parse(card.fields?.create_date || '');
        return Boolean(cameAt && pictureAt > cameAt + DAY);
    };
    // Every picture that isn't new is remembered, so the next one is noticed.
    const rememberPictures = cards => {
        const pictures = { ...getPictures() };
        let changed = false;
        for (const card of cards) {
            const cached = remoteCache.get(card?.avatar);
            if (!cached?.ok || !cached.remoteMeta?.pictureStamp || pictures[card.avatar]?.path === cached.fullPath) continue;
            if (pictureChanged(card, cached, pictures)) continue;
            pictures[card.avatar] = { path: cached.fullPath, stamp: cached.remoteMeta.pictureStamp };
            changed = true;
        }
        if (changed) api.storage.set('pictures', pictures);
    };

    // The World Info a card is tied to: SillyTavern uses that one in chats, and
    // writes it into the card at every save.
    const worldOf = card => {
        const name = String(card?.fields?.extensions?.world || '').trim();
        const st = api.sillytavern.folder() || '';
        if (!name || !st || path.basename(name) !== name || !fs.existsSync(path.join(st, 'data', 'default-user', 'worlds', `${name}.json`))) return null;
        const sharedWith = lastScan.cards.filter(c => c.avatar !== card.avatar && String(c.fields?.extensions?.world || '').trim() === name).length;
        return { name, sharedWith };
    };
    const getSettings = () => ({
        nsfwSearch: Boolean(api.storage.get('nsfwSearch', false)),
        hasToken: Boolean(String(api.storage.get('chubToken', '') || '').trim()),
    });

    const getChubOpts = (extra = {}) => {
        const token = String(api.storage.get('chubToken', '') || '').trim();
        const mock = getMockOptions();
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        return {
            ...mock,
            ...extra,
            headers: {
                ...headers,
                ...(extra.headers || {}),
            },
        };
    };

    const getCharsDir = () => resolveCharsDir(api.sillytavern.folder() || '');

    const buildClientCard = (card, snapCounts) => {
        const cached = remoteCache.get(card.avatar);
        const sameSource = cached && card.source && cached.fullPath === card.source.fullPath;

        let diffResult = null;
        let checkState = null;
        if (sameSource) {
            if (cached.ok && card.fields) {
                diffResult = diff.diffCard(card.fields, cached.fields, {
                    pinnedFields: card.pinnedFields,
                    avatarChanged: pictureChanged(card, cached, getPictures()),
                    world: cached.fields?.character_book || card.fields.character_book ? worldOf(card) : null,
                });
                checkState = {
                    ok: true,
                    fetchedAt: cached.fetchedAt,
                    remoteMeta: cached.remoteMeta,
                    hasUpdates: diffResult.hasUpdates,
                    changedCount: diffResult.stats.changedCount,
                    pinnedChangedCount: diffResult.stats.pinnedChangedCount,
                };
            } else if (!cached.ok) {
                checkState = {
                    ok: false,
                    fetchedAt: cached.fetchedAt,
                    reason: cached.reason || 'network-error',
                    error: cached.error || 'Check failed.',
                };
            }
        }

        return {
            avatar: card.avatar,
            name: card.name,
            spec: card.spec,
            parseError: card.parseError,
            source: card.source,
            ignored: card.ignored,
            pinnedFields: card.pinnedFields,
            snapshotCount: snapCounts.get(card.avatar) || 0,
            check: checkState,
            diff: diffResult,
        };
    };

    // Those of the SillyTavern in use now: another install can have a card with the same name.
    const mySnapshots = () => {
        const here = api.sillytavern.folder() || '';
        return snapshotStore.listSnapshots().filter(s => !s.folder || path.resolve(s.folder).toLowerCase() === path.resolve(here).toLowerCase());
    };
    const countSnapshotsByAvatar = () => {
        const map = new Map();
        for (const s of mySnapshots()) {
            map.set(s.avatar, (map.get(s.avatar) || 0) + 1);
        }
        return map;
    };

    const dressing = () => ({ manualLinks: getManualLinks(), ignored: getIgnored(), pinnedFields: getPinnedMap() });

    const answerAll = () => {
        const snapCounts = countSnapshotsByAvatar();
        return {
            summary: lastScan.summary,
            cards: lastScan.cards.map(c => buildClientCard(c, snapCounts)),
            snapshots: mySnapshots(),
        };
    };

    const scanAll = async () => {
        scanning ||= scanner.scanCharactersDir(getCharsDir(), dressing(), fileCache).finally(() => { scanning = null; });
        lastScan = await scanning;
        return answerAll();
    };

    // Links, ignored cards and pins are the add-on's own: no file has to be read.
    const dressAgain = () => {
        const how = dressing();
        const cards = lastScan.cards.map(c => scanner.dress(c, how));
        lastScan = { cards, summary: scanner.summarize(cards) };
        return answerAll();
    };

    const rescanSingle = avatar => {
        const charsDir = getCharsDir();
        if (!charsDir || !isSafeAvatarFile(avatar) || !fs.existsSync(path.join(charsDir, avatar))) return null;
        const base = scanner.readOne(charsDir, avatar);
        fileCache.set(avatar, base);
        const updated = scanner.dress(base, dressing());
        const idx = lastScan.cards.findIndex(c => c.avatar === avatar);
        if (idx >= 0) lastScan.cards[idx] = updated;
        else lastScan.cards.push(updated);
        lastScan.summary = scanner.summarize(lastScan.cards);
        return updated;
    };

    // Inject page script
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    // Sidepanel IPC handlers
    api.sidepanel.handle('init', async () => ({ ok: true, ...await scanAll(), settings: getSettings() }));
    api.sidepanel.handle('scan', async () => ({ ok: true, ...await scanAll(), settings: getSettings() }));

    api.sidepanel.handle('check-one', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const card = rescanSingle(avatar); // as it is now, not as it was when the panel opened
        if (!card) return { ok: false, error: 'Card not found.' };
        if (!card.source?.fullPath) return { ok: false, error: 'Card is not linked to Chub.' };

        const res = await chub.fetchCharacterByPath(card.source.fullPath, getChubOpts({ withPicture: true }));
        remoteCache.set(avatar, {
            fullPath: card.source.fullPath,
            ok: Boolean(res.ok),
            fields: res.fields || null,
            remoteMeta: res.remoteMeta || null,
            fetchedAt: res.fetchedAt || Date.now(),
            reason: res.reason || null,
            error: res.error || null,
        });
        rememberPictures([card]);
        const snapCounts = countSnapshotsByAvatar();
        return {
            ok: Boolean(res.ok),
            reason: res.reason || null,
            error: res.error || null,
            card: buildClientCard(card, snapCounts),
        };
    });

    api.sidepanel.handle('check-all', async () => {
        if (activeAbort) activeAbort.abort();
        const ac = new AbortController();
        activeAbort = ac;

        await scanAll();
        if (ac.signal.aborted) return { ok: true, summary: { total: 0, ok: 0, failed: 0, cancelled: 0 }, cards: answerAll().cards };
        const targets = lastScan.cards
            .filter(c => !c.parseError && !c.ignored && c.source?.fullPath)
            .map(c => ({ avatar: c.avatar, fullPath: c.source.fullPath }));

        if (targets.length === 0) {
            if (activeAbort === ac) activeAbort = null;
            return { ok: true, summary: { total: 0, ok: 0, failed: 0, cancelled: 0 }, cards: answerAll().cards };
        }

        const out = await chub.checkManyCharacters(targets, getChubOpts({
            concurrency: 2,
            withPicture: true,
            signal: ac.signal,
            onProgress: prog => {
                api.sidepanel.send({ type: 'check-progress', ...prog });
            },
        }));

        for (const r of out.results) {
            if (!r || r.reason === 'cancelled') continue;
            remoteCache.set(r.avatar, {
                fullPath: r.fullPath,
                ok: Boolean(r.ok),
                fields: r.fields || null,
                remoteMeta: r.remoteMeta || null,
                fetchedAt: r.fetchedAt || Date.now(),
                reason: r.reason || null,
                error: r.error || null,
            });
        }

        if (activeAbort === ac) activeAbort = null;
        await scanAll(); // it took a while: cards may have been edited meanwhile
        rememberPictures(lastScan.cards);
        const snapCounts = countSnapshotsByAvatar();
        return {
            ok: true,
            summary: out.summary,
            cards: lastScan.cards.map(c => buildClientCard(c, snapCounts)),
        };
    });

    api.sidepanel.handle('cancel-check', () => {
        if (activeAbort) {
            activeAbort.abort();
            activeAbort = null;
            return { ok: true, cancelled: true };
        }
        return { ok: true, cancelled: false };
    });

    api.sidepanel.handle('apply-update', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        if (!isSafeAvatarFile(avatar)) return { ok: false, error: 'Invalid avatar filename.' };
        const selected = Array.isArray(opts?.selectedFields) ? opts.selectedFields.map(String) : [];
        if (selected.length === 0) return { ok: false, error: 'Select at least one field to apply.' };

        const cached = remoteCache.get(avatar);
        if (!cached || !cached.ok || !cached.fields) {
            return { ok: false, error: 'Check for updates first before applying.' };
        }

        const charsDir = getCharsDir();
        const filePath = path.join(charsDir, avatar);
        if (!fs.existsSync(filePath)) return { ok: false, error: 'Character PNG not found on disk.' };

        const parsed = png.readCardFromPngFile(filePath);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        const localFields = png.extractCardFields(parsed.card);

        const wantsAvatar = selected.includes('avatar');
        const textKeys = selected.filter(k => k !== 'avatar');

        let avatarBackupBuf = null;
        let newAvatarBuf = null;
        let newAvatarCt = 'image/png';
        if (wantsAvatar) {
            const avUrl = cached.remoteMeta?.avatarUrl || '';
            if (!avUrl) return { ok: false, error: 'Remote card has no avatar URL.' };
            const avRes = await chub.fetchAvatarBuffer(avUrl, getChubOpts());
            if (!avRes.ok) return { ok: false, error: avRes.error || 'Failed to download remote avatar.' };
            newAvatarBuf = avRes.buffer;
            newAvatarCt = avRes.contentType || 'image/png';
            avatarBackupBuf = fs.readFileSync(filePath);
        }

        // The lorebook the chats use is the World Info the card is tied to.
        const card = scanner.dress(scanner.readOne(charsDir, avatar), dressing());
        const world = textKeys.includes('character_book') && cached.fields.character_book ? worldOf(card) : null;
        let worldBefore = null;
        if (world) {
            const res = await jobs.run({ kind: 'read-world', name: world.name });
            if (!res.ok || !res.data) return { ok: false, error: res.error || `SillyTavern couldn't read the lorebook "${world.name}".` };
            worldBefore = { name: world.name, data: res.data };
        }

        // Saved BEFORE anything is changed.
        const savedLocalSubset = {};
        for (const k of textKeys) savedLocalSubset[k] = localFields[k];
        const snap = snapshotStore.saveSnapshot({
            avatar,
            cardName: localFields.name || avatar,
            sourcePath: cached.fullPath,
            folder: api.sillytavern.folder() || '',
            appliedFields: selected,
            localFields: savedLocalSubset,
            avatarBuffer: avatarBackupBuf,
            world: worldBefore,
        });
        const done = []; // what is changed by now
        const answer = (extra = {}) => {
            const updatedCard = rescanSingle(avatar);
            if (done.length) snapshotStore.updateSnapshot(snap.id, { appliedFields: done, after: stateNow(avatar, done, worldAfter) });
            else snapshotStore.deleteSnapshot(snap.id);
            return {
                ok: true,
                snapshotId: snap.id,
                applied: done,
                card: updatedCard ? buildClientCard(updatedCard, countSnapshotsByAvatar()) : null,
                summary: lastScan.summary,
                snapshots: mySnapshots(),
                ...extra,
            };
        };
        let worldAfter = null;
        const LATE = ' It may still have happened: look at the card. Undo is in History.';

        if (textKeys.length > 0) {
            const payload = diff.buildMergePayload(avatar, cached.fields, textKeys, localFields);
            const mergeRes = await merge(payload, parsed.card);
            if (mergeRes.ok || mergeRes.timedOut) done.push(...textKeys);
            if (!mergeRes.ok) return answer({ ok: false, error: (mergeRes.error || 'SillyTavern rejected the update.') + (mergeRes.timedOut ? LATE : '') });
            const now = png.readCardFromPngFile(filePath);
            const wrong = now.ok ? textKeys.filter(k => !diff.sameValue(k, png.extractCardFields(now.card)[k], cached.fields[k])) : textKeys;
            if (wrong.length) return answer({ ok: false, error: `SillyTavern didn't save: ${wrong.map(diff.labelOf).join(', ')}.` });
            if (world) {
                const res = await jobs.run({ kind: 'save-world', name: world.name, book: cached.fields.character_book }, 30000);
                if (!res.ok) return answer({ ok: false, error: `The card is updated, but not its lorebook "${world.name}" in World Info: ${res.error}` });
                worldAfter = (await jobs.run({ kind: 'read-world', name: world.name })).data || null;
            }
        }

        if (wantsAvatar && newAvatarBuf) {
            const avJob = await jobs.run({
                kind: 'edit-avatar',
                avatarKey: avatar,
                imageBase64: newAvatarBuf.toString('base64'),
                contentType: newAvatarCt,
            }, 40000);
            if (avJob.ok || avJob.timedOut) done.push('avatar');
            if (!avJob.ok) return answer({ ok: false, error: `${textKeys.length ? 'The text is updated, but the picture isn\'t: ' : ''}${avJob.error}${avJob.timedOut ? LATE : ''}` });
            if (cached.remoteMeta?.pictureStamp) {
                api.storage.set('pictures', { ...getPictures(), [avatar]: { path: cached.fullPath, stamp: cached.remoteMeta.pictureStamp } });
            }
        }
        return answer();
    });

    // SillyTavern turns "character_book: null" and a book into an empty object: the
    // null (cards from Chub without a lorebook have it) goes first.
    const merge = async (payload, card) => {
        const book = card?.data?.character_book;
        if (book !== undefined && (book === null || typeof book !== 'object' || Array.isArray(book)) && payload.data?.character_book && typeof payload.data.character_book === 'object') {
            const res = await jobs.run({ kind: 'merge-attributes', payload: { avatar: payload.avatar, data: { character_book: diff.UNSET } } }, 30000);
            if (!res.ok) return res;
        }
        return await jobs.run({ kind: 'merge-attributes', payload }, 30000);
    };

    // What an update left behind, to see at Undo what was written after it.
    const stateNow = (avatar, keys, worldData) => {
        const out = { fields: {}, picture: '', world: worldData ? JSON.stringify(worldData.entries) : '' };
        try {
            const buf = fs.readFileSync(path.join(getCharsDir(), avatar));
            const parsed = png.readCardFromPngBuffer(buf);
            const fields = parsed.ok ? png.extractCardFields(parsed.card) : {};
            for (const k of keys) if (k !== 'avatar') out.fields[k] = fields[k] ?? null;
            if (keys.includes('avatar')) out.picture = png.pictureHash(buf);
        } catch { /* gone */ }
        return out;
    };

    api.sidepanel.handle('undo-snapshot', async (opts = {}) => {
        const id = String(opts?.snapshotId || '');
        const snap = mySnapshots().some(s => s.id === id) ? snapshotStore.getSnapshot(id) : null;
        if (!snap) return { ok: false, error: 'Snapshot not found.' };
        if (!isSafeAvatarFile(snap.avatar)) return { ok: false, error: 'Invalid avatar in snapshot.' };
        const parsed = png.readCardFromPngFile(path.join(getCharsDir(), snap.avatar));
        if (!parsed.ok) return { ok: false, error: `This card can't be read any more: ${parsed.error}` };
        const local = png.extractCardFields(parsed.card);

        const textKeys = (snap.appliedFields || []).filter(k => k !== 'avatar' && Object.hasOwn(snap.localFields || {}, k));
        const withPicture = snap.hasAvatarBackup && (snap.appliedFields || []).includes('avatar');
        const withWorld = Boolean(snap.world?.data) && textKeys.includes('character_book');
        let worldNow = null;
        if (withWorld) {
            const res = await jobs.run({ kind: 'read-world', name: snap.world.name });
            if (!res.ok) return { ok: false, error: res.error };
            worldNow = res.data;
        }

        if (!opts?.force && snap.after) {
            const now = stateNow(snap.avatar, snap.appliedFields || [], worldNow);
            const later = textKeys.filter(k => !diff.sameValue(k, now.fields[k], snap.after.fields?.[k]));
            if (withPicture && now.picture !== snap.after.picture) later.push('avatar');
            if (withWorld && snap.after.world && now.world !== snap.after.world && !later.includes('character_book')) later.push('character_book');
            if (later.length) return { ok: false, changedLater: later.map(diff.labelOf) };
        }

        if (textKeys.length > 0) {
            const payload = diff.buildUndoPayload(snap.avatar, snap.localFields, textKeys, local);
            const mergeRes = await merge(payload, parsed.card);
            if (!mergeRes.ok) return { ok: false, error: mergeRes.error || 'Could not restore previous fields.' };
        }
        if (withWorld) {
            const res = await jobs.run({ kind: 'save-world', name: snap.world.name, data: snap.world.data }, 30000);
            if (!res.ok) return { ok: false, error: `The card is back as it was, but not its lorebook "${snap.world.name}": ${res.error}` };
        }
        if (withPicture) {
            const avBuf = snapshotStore.readAvatarBackup(snap.id);
            if (!avBuf) return { ok: false, error: 'The text is back as it was, but the old picture isn\'t there any more.' };
            const avJob = await jobs.run({ kind: 'edit-avatar', avatarKey: snap.avatar, imageBase64: avBuf.toString('base64'), contentType: 'image/png' }, 40000);
            if (!avJob.ok) return { ok: false, error: avJob.error || 'Fields restored, but avatar restore failed.' };
            // The one on Chub is new again.
            const pictures = { ...getPictures() };
            if (pictures[snap.avatar]) api.storage.set('pictures', { ...pictures, [snap.avatar]: { ...pictures[snap.avatar], stamp: 'before the update' } });
        }

        snapshotStore.deleteSnapshot(snap.id);
        const updatedCard = rescanSingle(snap.avatar);
        return {
            ok: true,
            avatar: snap.avatar,
            card: updatedCard ? buildClientCard(updatedCard, countSnapshotsByAvatar()) : null,
            summary: lastScan.summary,
            snapshots: mySnapshots(),
        };
    });

    api.sidepanel.handle('link-card', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        if (!isSafeAvatarFile(avatar)) return { ok: false, error: 'Invalid avatar filename.' };
        const parsed = scanner.parseChubPath(String(opts?.input || ''));
        if (!parsed) return { ok: false, error: 'Enter a valid Chub URL or creator/slug.' };

        const links = getManualLinks();
        links[avatar] = { fullPath: parsed, linkedAt: Date.now() };
        api.storage.set('manualLinks', links);
        remoteCache.delete(avatar);
        return { ok: true, fullPath: parsed, ...dressAgain() };
    });

    api.sidepanel.handle('unlink-card', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const links = getManualLinks();
        delete links[avatar];
        api.storage.set('manualLinks', links);
        remoteCache.delete(avatar);
        return { ok: true, ...dressAgain() };
    });

    api.sidepanel.handle('toggle-ignore', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        if (!isSafeAvatarFile(avatar)) return { ok: false, error: 'Invalid avatar filename.' };
        const ignored = getIgnored();
        if (opts?.ignored) ignored[avatar] = true;
        else delete ignored[avatar];
        api.storage.set('ignored', ignored);
        return { ok: true, ...dressAgain() };
    });

    api.sidepanel.handle('toggle-pin-field', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const field = String(opts?.field || '');
        if (!isSafeAvatarFile(avatar) || !field) return { ok: false, error: 'Invalid pin target.' };
        const map = getPinnedMap();
        const cur = new Set(Array.isArray(map[avatar]) ? map[avatar] : []);
        if (cur.has(field)) cur.delete(field);
        else cur.add(field);
        if (cur.size > 0) map[avatar] = [...cur];
        else delete map[avatar];
        api.storage.set('pinnedFields', map);

        const card = lastScan.cards.find(c => c.avatar === avatar);
        if (card) card.pinnedFields = [...cur];
        const snapCounts = countSnapshotsByAvatar();
        return {
            ok: true,
            pinnedFields: [...cur],
            card: card ? buildClientCard(card, snapCounts) : null,
        };
    });

    api.sidepanel.handle('search-chub', async (opts = {}) => {
        const query = String(opts?.query || '').trim();
        if (!query) return { ok: true, items: [] };
        const nsfw = opts?.nsfw !== undefined ? Boolean(opts.nsfw) : getSettings().nsfwSearch;
        return await chub.searchChubCharacters(query, getChubOpts({ nsfw, limit: 12 }));
    });

    api.sidepanel.handle('save-settings', (patch = {}) => {
        if (typeof patch.nsfwSearch === 'boolean') api.storage.set('nsfwSearch', patch.nsfwSearch);
        if (typeof patch.chubToken === 'string') api.storage.set('chubToken', patch.chubToken.trim());
        return { ok: true, settings: getSettings() };
    });

    api.sidepanel.handle('open-external', (opts = {}) => {
        const clean = scanner.parseChubPath(String(opts?.fullPath || ''));
        if (!clean) return { ok: false, error: 'Invalid Chub path.' };
        try {
            const { shell } = require('electron');
            shell.openExternal(`https://chub.ai/characters/${clean}`);
            return { ok: true };
        } catch (err) {
            return { ok: false, error: err?.message || String(err) };
        }
    });

    activeCleanup = () => {
        if (activeAbort) {
            activeAbort.abort();
            activeAbort = null;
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
