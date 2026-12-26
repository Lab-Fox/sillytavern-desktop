'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const png = require('./png.cjs');
const scanner = require('./scanner.cjs');
const diff = require('./diff.cjs');
const chub = require('./chub.cjs');
const snapshots = require('./snapshots.cjs');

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

    const pendingJobs = new Map();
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
    const getLastAvatarUrls = () => {
        const raw = api.storage.get('lastAvatarUrls', {});
        return raw && typeof raw === 'object' ? raw : {};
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
        const lastAvUrls = getLastAvatarUrls();
        const sameSource = cached && card.source && cached.fullPath === card.source.fullPath;

        let diffResult = null;
        let checkState = null;
        if (sameSource) {
            if (cached.ok && card.fields) {
                const remoteAvUrl = cached.remoteMeta?.avatarUrl || '';
                const avatarChanged = Boolean(remoteAvUrl && lastAvUrls[card.avatar] !== remoteAvUrl);
                diffResult = diff.diffCard(card.fields, cached.fields, {
                    pinnedFields: card.pinnedFields,
                    avatarChanged,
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

    const countSnapshotsByAvatar = () => {
        const map = new Map();
        for (const s of snapshotStore.listSnapshots()) {
            map.set(s.avatar, (map.get(s.avatar) || 0) + 1);
        }
        return map;
    };

    const scanAll = () => {
        const charsDir = getCharsDir();
        lastScan = scanner.scanCharactersDir(charsDir, {
            manualLinks: getManualLinks(),
            ignored: getIgnored(),
            pinnedFields: getPinnedMap(),
        });
        const snapCounts = countSnapshotsByAvatar();
        return {
            summary: lastScan.summary,
            cards: lastScan.cards.map(c => buildClientCard(c, snapCounts)),
            snapshots: snapshotStore.listSnapshots(),
        };
    };

    const rescanSingle = avatar => {
        const charsDir = getCharsDir();
        if (!charsDir || !isSafeAvatarFile(avatar)) return null;
        const fullPath = path.join(charsDir, avatar);
        if (!fs.existsSync(fullPath)) return null;
        const parsed = png.readCardFromPngFile(fullPath);
        const manualLinks = getManualLinks();
        const ignored = getIgnored();
        const pinnedMap = getPinnedMap();
        let stat = null;
        try { stat = fs.statSync(fullPath); } catch {}
        const updated = !parsed.ok
            ? {
                avatar,
                name: path.basename(avatar, path.extname(avatar)),
                spec: null,
                parseError: parsed.error,
                source: scanner.detectCardSource(null, manualLinks, avatar),
                ignored: Boolean(ignored[avatar]),
                pinnedFields: Array.isArray(pinnedMap[avatar]) ? pinnedMap[avatar].slice() : [],
                mtimeMs: stat ? stat.mtimeMs : 0,
                size: stat ? stat.size : 0,
                fields: null,
            }
            : (() => {
                const fields = png.extractCardFields(parsed.card);
                return {
                    avatar,
                    name: fields.name || path.basename(avatar, path.extname(avatar)),
                    spec: parsed.spec,
                    parseError: null,
                    source: scanner.detectCardSource(fields, manualLinks, avatar),
                    ignored: Boolean(ignored[avatar]),
                    pinnedFields: Array.isArray(pinnedMap[avatar]) ? pinnedMap[avatar].slice() : [],
                    mtimeMs: stat ? stat.mtimeMs : 0,
                    size: stat ? stat.size : 0,
                    fields,
                };
            })();

        const idx = lastScan.cards.findIndex(c => c.avatar === avatar);
        if (idx >= 0) lastScan.cards[idx] = updated;
        else lastScan.cards.push(updated);

        // Recompute summary
        const summary = { total: 0, linked: 0, unlinked: 0, ignored: 0, errors: 0 };
        for (const c of lastScan.cards) {
            summary.total++;
            if (c.parseError) summary.errors++;
            else if (c.ignored) summary.ignored++;
            else if (c.source) summary.linked++;
            else summary.unlinked++;
        }
        lastScan.summary = summary;
        return updated;
    };

    const runPageJob = (payload, timeoutMs = 25000) => {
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
                api.pages.run(`window.__stCardTracker?.runJob(${JSON.stringify(jobId)})`);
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
        const data = scanAll();
        return { ok: true, ...data, settings: getSettings() };
    });

    api.sidepanel.handle('scan', () => {
        const data = scanAll();
        return { ok: true, ...data, settings: getSettings() };
    });

    api.sidepanel.handle('check-one', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const card = lastScan.cards.find(c => c.avatar === avatar) || rescanSingle(avatar);
        if (!card) return { ok: false, error: 'Card not found.' };
        if (!card.source?.fullPath) return { ok: false, error: 'Card is not linked to Chub.' };

        const res = await chub.fetchCharacterByPath(card.source.fullPath, getChubOpts());
        remoteCache.set(avatar, {
            fullPath: card.source.fullPath,
            ok: Boolean(res.ok),
            fields: res.fields || null,
            remoteMeta: res.remoteMeta || null,
            fetchedAt: res.fetchedAt || Date.now(),
            reason: res.reason || null,
            error: res.error || null,
        });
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

        const targets = lastScan.cards
            .filter(c => !c.parseError && !c.ignored && c.source?.fullPath)
            .map(c => ({ avatar: c.avatar, fullPath: c.source.fullPath }));

        if (targets.length === 0) {
            if (activeAbort === ac) activeAbort = null;
            return { ok: true, summary: { total: 0, ok: 0, failed: 0, cancelled: 0 }, cards: scanAll().cards };
        }

        const out = await chub.checkManyCharacters(targets, getChubOpts({
            concurrency: 2,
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

        // Save pre-update snapshot BEFORE mutating SillyTavern
        const savedLocalSubset = {};
        for (const k of textKeys) savedLocalSubset[k] = localFields[k];
        const snap = snapshotStore.saveSnapshot({
            avatar,
            cardName: localFields.name || avatar,
            sourcePath: cached.fullPath,
            appliedFields: selected,
            localFields: savedLocalSubset,
            avatarBuffer: avatarBackupBuf,
        });

        if (textKeys.length > 0) {
            const payload = diff.buildMergePayload(avatar, cached.fields, textKeys);
            const mergeRes = await runPageJob({ kind: 'merge-attributes', payload });
            if (!mergeRes?.ok) {
                snapshotStore.deleteSnapshot(snap.id);
                return { ok: false, error: mergeRes?.error || 'SillyTavern rejected the field update.' };
            }
        }

        if (wantsAvatar && newAvatarBuf) {
            const avJob = await runPageJob({
                kind: 'edit-avatar',
                avatarKey: avatar,
                imageBase64: newAvatarBuf.toString('base64'),
                contentType: newAvatarCt,
            }, 30000);
            if (!avJob?.ok) {
                return { ok: false, error: avJob?.error || 'Fields updated, but avatar update failed.' };
            }
            const lastAvUrls = getLastAvatarUrls();
            if (cached.remoteMeta?.avatarUrl) {
                lastAvUrls[avatar] = cached.remoteMeta.avatarUrl;
                api.storage.set('lastAvatarUrls', lastAvUrls);
            }
        }

        const updatedCard = rescanSingle(avatar);
        const snapCounts = countSnapshotsByAvatar();
        return {
            ok: true,
            snapshotId: snap.id,
            card: updatedCard ? buildClientCard(updatedCard, snapCounts) : null,
            summary: lastScan.summary,
            snapshots: snapshotStore.listSnapshots(),
        };
    });

    api.sidepanel.handle('undo-snapshot', async (opts = {}) => {
        const snapshotId = String(opts?.snapshotId || '');
        const snap = snapshotStore.getSnapshot(snapshotId);
        if (!snap) return { ok: false, error: 'Snapshot not found.' };
        if (!isSafeAvatarFile(snap.avatar)) return { ok: false, error: 'Invalid avatar in snapshot.' };

        const textKeys = (snap.appliedFields || []).filter(k => k !== 'avatar' && Object.prototype.hasOwnProperty.call(snap.localFields || {}, k));
        if (textKeys.length > 0) {
            const payload = diff.buildUndoPayload(snap.avatar, snap.localFields, textKeys);
            const mergeRes = await runPageJob({ kind: 'merge-attributes', payload });
            if (!mergeRes?.ok) {
                return { ok: false, error: mergeRes?.error || 'Could not restore previous fields.' };
            }
        }

        if (snap.hasAvatarBackup) {
            const avBuf = snapshotStore.readAvatarBackup(snap.id);
            if (avBuf) {
                const avJob = await runPageJob({
                    kind: 'edit-avatar',
                    avatarKey: snap.avatar,
                    imageBase64: avBuf.toString('base64'),
                    contentType: 'image/png',
                }, 30000);
                if (!avJob?.ok) {
                    return { ok: false, error: avJob?.error || 'Fields restored, but avatar restore failed.' };
                }
            }
        }

        snapshotStore.deleteSnapshot(snap.id);
        const updatedCard = rescanSingle(snap.avatar);
        const snapCounts = countSnapshotsByAvatar();
        return {
            ok: true,
            avatar: snap.avatar,
            card: updatedCard ? buildClientCard(updatedCard, snapCounts) : null,
            summary: lastScan.summary,
            snapshots: snapshotStore.listSnapshots(),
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
        const data = scanAll();
        return { ok: true, fullPath: parsed, ...data };
    });

    api.sidepanel.handle('unlink-card', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const links = getManualLinks();
        delete links[avatar];
        api.storage.set('manualLinks', links);
        remoteCache.delete(avatar);
        const data = scanAll();
        return { ok: true, ...data };
    });

    api.sidepanel.handle('toggle-ignore', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        if (!isSafeAvatarFile(avatar)) return { ok: false, error: 'Invalid avatar filename.' };
        const ignored = getIgnored();
        if (opts?.ignored) ignored[avatar] = true;
        else delete ignored[avatar];
        api.storage.set('ignored', ignored);
        const data = scanAll();
        return { ok: true, ...data };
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
