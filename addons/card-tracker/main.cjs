'use strict';

const fs = require('fs');
const path = require('path');
const png = require('./png.cjs');
const scanner = require('./scanner.cjs');
const diff = require('./diff.cjs');
const chub = require('./chub.cjs');
const snapshots = require('./snapshots.cjs');
const { createPageJobs } = require('./jobs.cjs');
const { createPaceFile, createPace, createChecks, dueCards, cardDate } = require('./checks.cjs');
const { createRemoteStore } = require('./remotes.cjs');
const versions = require('./versions.cjs');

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
    // (Tests with a Chub of their own on this PC set the pace themselves.)
    const testPace = getMockOptions().allowLocalhost ? JSON.parse(process.env.ST_CARD_TRACKER_PACE || '{"gapMs":0,"perHour":100000,"pauses":[200]}') : {};
    const pace = createPace(createPaceFile(path.join(__dirname, 'user', 'pace.json')), testPace);
    const want = on => { try { api.storage.set('checkWanted', on); } catch (err) { api.log(`Couldn't note that a check goes on: ${err.message}`); } };
    const remotes = createRemoteStore(path.join(__dirname, 'user', 'chub'));
    const versionStore = versions.createVersionStore(path.join(__dirname, 'user', 'versions'));
    const versionCache = new Map(); // avatar -> two-version record (versions.cjs)
    let remotesLoaded = null; // the folder they were read for
    let loading = null;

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

    const computeCardView = (card, cached) => {
        const rec = versionCache.get(card.avatar) || null;
        const avatarChanged = cached?.ok ? pictureChanged(card, cached, getPictures()) : false;
        const mine = cached?.ok ? Date.parse(cached.remoteMeta?.lastActivityAt || '') < cardDate(card.fields?.create_date) : false;
        const world = cached?.ok && (cached.fields?.character_book || card.fields?.character_book) ? worldOf(card) : null;
        const mergePlan = cached?.ok && card.fields
            ? versions.planCardUpdate({
                record: rec && (!card.source || !rec.sourcePath || rec.sourcePath === card.source.fullPath) ? rec : null,
                localFields: card.fields,
                remoteFields: cached.fields,
                remoteMeta: cached.remoteMeta,
                pinnedFields: card.pinnedFields,
                avatarChanged,
                mine,
                world,
            })
            : null;
        const diffResult = cached?.ok && card.fields
            ? diff.diffCard(
                mergePlan ? mergePlan.yoursFields : card.fields,
                cached.fields,
                { pinnedFields: card.pinnedFields, avatarChanged, mine, world, mergePlan }
            )
            : null;
        return { rec, mergePlan, diffResult };
    };

    const maybeAutoBaseline = (card, cached) => {
        if (!card?.source?.fullPath || !cached?.ok || !cached.fields || !card.fields) return;
        const existing = versionCache.get(card.avatar) || null;
        const check = versions.canAutoEstablishBaseline({
            localFields: card.fields,
            remoteFields: cached.fields,
            remoteMeta: cached.remoteMeta,
            createDate: card.fields.create_date,
            existingRecord: existing && existing.sourcePath === card.source.fullPath ? existing : null,
        });
        if (!check.establish) return;
        const rec = versions.makeInitialRecord({
            avatar: card.avatar,
            sourcePath: card.source.fullPath,
            remoteFields: cached.fields,
            remoteMeta: cached.remoteMeta,
            localFields: card.fields,
            source: check.source,
            fetchedAt: cached.fetchedAt || Date.now(),
        });
        versionCache.set(card.avatar, rec);
        try { versionStore.save(remotesLoaded || api.sillytavern.folder() || '', card.avatar, rec); } catch (err) { api.log(`Couldn't save original card version: ${err.message}`); }
    };

    const buildClientCard = (card, snapCounts) => {
        const cached = remoteCache.get(card.avatar);
        const sameSource = cached && card.source && cached.fullPath === card.source.fullPath;

        let diffResult = null;
        let checkState = null;
        let mergePlan = null;
        let rec = versionCache.get(card.avatar) || null;
        if (sameSource && cached.ok && card.fields) {
            maybeAutoBaseline(card, cached);
            ({ rec, mergePlan, diffResult } = computeCardView(card, cached));
            checkState = {
                ok: true,
                fetchedAt: cached.fetchedAt,
                remoteMeta: cached.remoteMeta,
                hasUpdates: diffResult.hasUpdates,
                changedCount: diffResult.stats.changedCount,
                pinnedChangedCount: diffResult.stats.pinnedChangedCount,
                mine: diffResult.mine,
            };
        } else if (sameSource && !cached.ok) {
            checkState = {
                ok: false,
                fetchedAt: cached.fetchedAt,
                reason: cached.reason || 'network-error',
                error: cached.error || 'Check failed.',
            };
        }

        const versionInfo = {
            hasOriginal: Boolean(rec?.original?.fields),
            active: rec?.active === 'original' ? 'original' : 'yours',
            originalAt: rec?.original?.fetchedAt || 0,
            baseSource: rec?.base?.source || null,
            firstUnknownOriginal: Boolean(mergePlan?.firstUnknownOriginal),
            ownEdits: Object.keys(rec?.ownEdits || {}),
            keptYours: mergePlan?.keptYours || [],
            canUpdateOriginalOnly: Boolean(mergePlan?.originalChanged),
        };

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
            versions: versionInfo,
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

    let pendingSelect = null; // { avatar, until }
    const takePendingSelect = () => {
        const p = pendingSelect;
        pendingSelect = null;
        return p && p.until > Date.now() ? p.avatar : null;
    };

    const hasCardUpdate = card => {
        if (!card || card.parseError || card.ignored || !card.source || !card.fields) return false;
        const cached = remoteCache.get(card.avatar);
        if (!cached?.ok || !cached.fields || cached.fullPath !== card.source.fullPath) return false;
        maybeAutoBaseline(card, cached);
        const { diffResult } = computeCardView(card, cached);
        return Boolean(diffResult?.hasUpdates);
    };

    const syncBadge = () => {
        if (typeof api.sidepanel?.badge !== 'function') return;
        let updates = 0;
        for (const card of lastScan.cards) {
            if (hasCardUpdate(card)) updates++;
        }
        api.sidepanel.badge(updates);
    };

    const answerAll = () => {
        const snapCounts = countSnapshotsByAvatar();
        syncBadge();
        return {
            summary: lastScan.summary,
            cards: lastScan.cards.map(c => buildClientCard(c, snapCounts)),
            snapshots: mySnapshots(),
        };
    };

    const scanAll = async () => {
        scanning ||= scanner.scanCharactersDir(getCharsDir(), dressing(), fileCache).finally(() => { scanning = null; });
        lastScan = await scanning;
        const here = api.sillytavern.folder() || '';
        if (remotesLoaded !== here) {
            checks.stop(); // (another SillyTavern: other cards)
            remotesLoaded = here;
            remoteCache.clear();
            versionCache.clear();
            const avatars = lastScan.cards.map(c => c.avatar);
            loading = Promise.all([
                remotes.load(here, avatars),
                versionStore.load(here, avatars),
            ]).then(([allRemotes, allVersions]) => {
                if (remotesLoaded !== here) return;
                for (const [avatar, e] of allRemotes) if (!remoteCache.has(avatar)) remoteCache.set(avatar, e);
                for (const [avatar, r] of allVersions) if (!versionCache.has(avatar)) versionCache.set(avatar, r);
            });
        }
        await loading; // (also when another scan began it)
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
        syncBadge();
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
    api.sidepanel.handle('init', async () => ({ ok: true, ...await scanAll(), selectAvatar: takePendingSelect(), settings: getSettings() }));
    api.sidepanel.handle('scan', async () => ({ ok: true, ...await scanAll(), settings: getSettings() }));

    api.sidepanel.handle('check-one', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const card = rescanSingle(avatar); // as it is now, not as it was when the panel opened
        if (!card) return { ok: false, error: 'Card not found.' };
        if (!card.source?.fullPath) return { ok: false, error: 'Card is not linked to Chub.' };

        if (pace.closedUntil()) return { ok: false, reason: 'rate-limited', closedUntil: pace.closedUntil(), error: CLOSED };
        pace.used();
        const res = await chub.fetchCharacterByPath(card.source.fullPath, getChubOpts({ withPicture: true }));
        if (res.reason === 'rate-limited') {
            pace.close(res.retryAfterMs);
            return { ok: false, reason: res.reason, closedUntil: pace.closedUntil(), error: CLOSED };
        }
        if (res.pictureClosedMs !== undefined) pace.close(res.pictureClosedMs);
        remember({ avatar, fullPath: card.source.fullPath }, res);
        return {
            ok: Boolean(res.ok),
            reason: res.reason || null,
            error: res.error || null,
            card: buildClientCard(card, countSnapshotsByAvatar()),
        };
    });

    const CLOSED = 'Chub has had too many questions from this PC and doesn\'t answer for now.';
    let closing = false;

    // An answer of Chub, kept for the next start too. Without internet the old one stays.
    const remember = ({ avatar, fullPath }, res) => {
        if (!res.ok && remoteCache.get(avatar)?.ok && !['not-found', 'unauthorized'].includes(res.reason)) return;
        const before = remoteCache.get(avatar);
        // The picture's server didn't answer: what is known about it stays.
        if (res.ok && res.remoteMeta && !res.remoteMeta.pictureStamp && before?.ok && before.fullPath === fullPath && before.remoteMeta?.pictureStamp) {
            res.remoteMeta.pictureStamp = before.remoteMeta.pictureStamp;
            res.remoteMeta.pictureAt = before.remoteMeta.pictureAt;
        }
        const entry = {
            fullPath,
            ok: Boolean(res.ok),
            fields: res.fields || null,
            remoteMeta: res.remoteMeta || null,
            fetchedAt: res.fetchedAt || Date.now(),
            reason: res.reason || null,
            error: res.error || null,
        };
        remoteCache.set(avatar, entry);
        try { remotes.save(remotesLoaded || '', avatar, entry); } catch (err) { api.log(`Couldn't keep an answer of Chub: ${err.message}`); }
        const card = lastScan.cards.find(c => c.avatar === avatar);
        if (card) maybeAutoBaseline(card, entry);
        rememberPictures(lastScan.cards.filter(c => c.avatar === avatar));
        syncBadge();
    };
    const forget = avatar => { remoteCache.delete(avatar); remotes.remove(remotesLoaded || '', avatar); versionCache.delete(avatar); versionStore.remove(remotesLoaded || '', avatar); syncBadge(); };

    const checks = createChecks({
        pace,
        fetchOne: (target, signal) => chub.fetchCharacterByPath(target.fullPath, getChubOpts({ withPicture: true, signal })),
        onResult: (target, res) => {
            try { remember(target, res); } catch (err) { api.log(`Couldn't keep an answer of Chub: ${err.message}`); }
            const card = rescanSingle(target.avatar);
            if (card) api.sidepanel.send({ type: 'card-checked', card: buildClientCard(card, countSnapshotsByAvatar()) });
        },
        onChange: state => {
            if (closing) return;
            if (!state.running) want(false);
            api.sidepanel.send({ type: 'check-state', state });
        },
        onError: err => api.log(`The check stopped: ${err.stack || err}`),
        pauses: testPace.pauses,
    });
    const startChecks = async () => {
        await scanAll();
        if (closing) return { ok: false, error: 'Card Tracker was turned off.' };
        const due = dueCards(lastScan.cards, remoteCache);
        checks.start(due); // (takes its time: the panel is told)
        want(checks.state().running);
        return { ok: true, state: checks.state(), fresh: lastScan.summary.linked - due.length, ...answerAll() };
    };
    api.sidepanel.handle('check-all', startChecks);
    api.sidepanel.handle('check-state', () => ({ ok: true, state: checks.state(), closedUntil: pace.closedUntil() }));
    api.sidepanel.handle('cancel-check', () => ({ ok: true, cancelled: checks.stop() }));

    api.sidepanel.handle('apply-update', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        if (!isSafeAvatarFile(avatar)) return { ok: false, error: 'Invalid avatar filename.' };
        const choices = opts?.choices && typeof opts.choices === 'object' ? opts.choices : null;
        const selected = choices
            ? Object.entries(choices).filter(([, v]) => v === 'take').map(([k]) => String(k))
            : (Array.isArray(opts?.selectedFields) ? opts.selectedFields.map(String) : []);
        const updateOriginal = Boolean(opts?.updateOriginal) || Boolean(choices);
        if (selected.length === 0 && !updateOriginal) return { ok: false, error: 'Select at least one field to apply.' };

        let cached = remoteCache.get(avatar);
        // Kept answers can be old: then Chub is asked once more, so nothing old is written into the card.
        if (cached?.ok && Date.now() - (cached.fetchedAt || 0) > 24 * 60 * 60 * 1000) {
            if (pace.closedUntil()) return { ok: false, closedUntil: pace.closedUntil(), error: CLOSED };
            const was = cached;
            pace.used();
            const res = await chub.fetchCharacterByPath(was.fullPath, getChubOpts({ withPicture: true }));
            if (res.reason === 'rate-limited') { pace.close(res.retryAfterMs); return { ok: false, closedUntil: pace.closedUntil(), error: CLOSED }; }
            if (!res.ok) return { ok: false, reason: res.reason, error: `What is shown is from ${new Date(was.fetchedAt).toLocaleDateString()}, and Chub doesn't give the card now: ${res.error}` };
            remember({ avatar, fullPath: was.fullPath }, res);
            cached = remoteCache.get(avatar);
            if (JSON.stringify(cached.fields) !== JSON.stringify(was.fields) || (selected.includes('avatar') && cached.remoteMeta?.pictureStamp !== was.remoteMeta?.pictureStamp)) {
                const fresh = rescanSingle(avatar);
                return { ok: false, error: 'Chub has a newer version than the one that was shown. Look at the differences again, then apply.', card: fresh ? buildClientCard(fresh, countSnapshotsByAvatar()) : null };
            }
        }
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
            if (pace.closedUntil()) return { ok: false, closedUntil: pace.closedUntil(), error: CLOSED };
            const avRes = await chub.fetchAvatarBuffer(avUrl, getChubOpts());
            if (avRes.reason === 'rate-limited') { pace.close(avRes.retryAfterMs); return { ok: false, closedUntil: pace.closedUntil(), error: CLOSED }; }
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
        const prevVersion = versionCache.get(avatar) ? JSON.parse(JSON.stringify(versionCache.get(avatar))) : null;
        const plan = versions.applyCardPlan({
            record: prevVersion,
            localFields,
            remoteFields: cached.fields,
            remoteMeta: cached.remoteMeta,
            choices,
            selectedFields: selected,
            avatar,
            sourcePath: cached.fullPath,
            fetchedAt: cached.fetchedAt || Date.now(),
        });
        const isViewingOriginal = prevVersion?.active === 'original';
        const writeKeys = isViewingOriginal ? versions.CONTENT_KEYS : textKeys;
        const writeSource = isViewingOriginal ? cached.fields : cached.fields;

        const savedLocalSubset = {};
        for (const k of writeKeys) savedLocalSubset[k] = localFields[k];
        const snap = snapshotStore.saveSnapshot({
            avatar,
            cardName: localFields.name || avatar,
            sourcePath: cached.fullPath,
            folder: api.sillytavern.folder() || '',
            appliedFields: isViewingOriginal ? [...writeKeys, ...(wantsAvatar ? ['avatar'] : [])] : selected,
            localFields: savedLocalSubset,
            avatarBuffer: avatarBackupBuf,
            world: worldBefore,
            prevVersion,
        });
        const done = []; // what is changed by now
        const answer = (extra = {}) => {
            const updatedCard = rescanSingle(avatar);
            if (done.length || (extra.ok !== false && updateOriginal)) {
                snapshotStore.updateSnapshot(snap.id, { appliedFields: done, after: stateNow(avatar, done, worldAfter) });
            } else {
                snapshotStore.deleteSnapshot(snap.id);
            }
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

        if (writeKeys.length > 0) {
            const payload = diff.buildMergePayload(avatar, writeSource, writeKeys, localFields);
            const mergeRes = await merge(payload, parsed.card);
            if (mergeRes.ok || mergeRes.timedOut) done.push(...writeKeys);
            if (!mergeRes.ok) return answer({ ok: false, error: (mergeRes.error || 'SillyTavern rejected the update.') + (mergeRes.timedOut ? LATE : '') });
            const now = png.readCardFromPngFile(filePath);
            const wrong = now.ok ? writeKeys.filter(k => !diff.sameValue(k, png.extractCardFields(now.card)[k], writeSource[k])) : writeKeys;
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
            if (!avJob.ok) return answer({ ok: false, error: `${writeKeys.length ? 'The text is updated, but the picture isn\'t: ' : ''}${avJob.error}${avJob.timedOut ? LATE : ''}` });
            if (cached.remoteMeta?.pictureStamp) {
                api.storage.set('pictures', { ...getPictures(), [avatar]: { path: cached.fullPath, stamp: cached.remoteMeta.pictureStamp } });
            }
        }

        // Persist updated two-version record (original is always byte-for-byte what Chub gave).
        versionCache.set(avatar, plan.nextRecord);
        try {
            versionStore.save(remotesLoaded || api.sillytavern.folder() || '', avatar, plan.nextRecord);
        } catch (err) {
            api.log(`Couldn't save card versions: ${err.message}`);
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

    // 46.1: Switch active version between "Yours" and "Creator's original".
    api.sidepanel.handle('switch-version', async (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const target = opts?.target === 'original' ? 'original' : (opts?.target === 'yours' ? 'yours' : '');
        if (!isSafeAvatarFile(avatar) || !target) return { ok: false, error: 'Invalid version switch target.' };

        const rec = versionCache.get(avatar);
        if (!rec?.original?.fields) return { ok: false, error: 'No creator original is saved for this card yet.' };
        const current = rec.active === 'original' ? 'original' : 'yours';
        if (current === target) {
            const card = rescanSingle(avatar);
            return { ok: true, active: target, card: card ? buildClientCard(card, countSnapshotsByAvatar()) : null };
        }

        const charsDir = getCharsDir();
        const filePath = path.join(charsDir, avatar);
        if (!fs.existsSync(filePath)) return { ok: false, error: 'Character PNG not found on disk.' };
        const parsed = png.readCardFromPngFile(filePath);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        const localFields = png.extractCardFields(parsed.card);
        const cardMeta = scanner.dress(scanner.readOne(charsDir, avatar), dressing());
        const world = worldOf(cardMeta);

        const nextRec = JSON.parse(JSON.stringify(rec));
        let targetFields = null;
        let worldToSave = null;

        if (target === 'original') {
            let worldBefore = null;
            if (world) {
                const wr = await jobs.run({ kind: 'read-world', name: world.name });
                if (wr.ok && wr.data) worldBefore = { name: world.name, data: wr.data };
            }
            // Save live "Yours" state before swapping in the creator's original.
            nextRec.yours = {
                fields: versions.cloneFields(localFields),
                world: worldBefore,
                savedAt: Date.now(),
            };
            targetFields = nextRec.original.fields;
            if (world && nextRec.original.fields.character_book && versions.hasLorebookEntries(nextRec.original.fields.character_book)) {
                worldToSave = { name: world.name, book: nextRec.original.fields.character_book };
            }
        } else {
            if (!nextRec.yours?.fields) return { ok: false, error: 'No saved user version exists for this card.' };
            targetFields = nextRec.yours.fields;
            if (nextRec.yours.world?.name && nextRec.yours.world?.data) {
                worldToSave = { name: nextRec.yours.world.name, data: nextRec.yours.world.data };
            }
        }

        const payload = diff.buildMergePayload(avatar, targetFields, versions.CONTENT_KEYS, localFields);
        const mergeRes = await merge(payload, parsed.card);
        if (!mergeRes.ok) return { ok: false, error: mergeRes.error || 'SillyTavern rejected the version switch.' };

        if (worldToSave) {
            const wr = await jobs.run({ kind: 'save-world', ...worldToSave }, 30000);
            if (!wr.ok) return { ok: false, error: `Switched card text, but could not update lorebook "${worldToSave.name}": ${wr.error}` };
        }

        nextRec.active = target;
        versionCache.set(avatar, nextRec);
        try {
            versionStore.save(remotesLoaded || api.sillytavern.folder() || '', avatar, nextRec);
        } catch (err) {
            api.log(`Couldn't save switched version: ${err.message}`);
        }
        const updatedCard = rescanSingle(avatar);
        return {
            ok: true,
            active: target,
            card: updatedCard ? buildClientCard(updatedCard, countSnapshotsByAvatar()) : null,
            summary: lastScan.summary,
        };
    });

    // 46.4: Track user edits from SillyTavern+ tools (e.g. Batch 45 greeting cleanup).
    api.pages.handle('note-user-edit', (_page, detail = {}) => {
        const avatar = String(detail?.avatar || '');
        const source = String(detail?.source || 'user-edit').slice(0, 48);
        const fields = Array.isArray(detail?.fields) ? detail.fields.map(String).filter(k => versions.CONTENT_KEYS.includes(k)) : [];
        if (!isSafeAvatarFile(avatar) || !fields.length) return { ok: false };
        const here = remotesLoaded || api.sillytavern.folder() || '';
        const existing = versionCache.get(avatar);
        const card = lastScan.cards.find(c => c.avatar === avatar);
        const rec = existing ? JSON.parse(JSON.stringify(existing)) : {
            version: 1,
            avatar,
            sourcePath: card?.source?.fullPath || '',
            active: 'yours',
            original: null,
            yours: null,
            base: null,
            ownEdits: {},
        };
        if (!rec.ownEdits || typeof rec.ownEdits !== 'object') rec.ownEdits = {};
        if (detail?.undo) {
            for (const k of fields) {
                if (rec.ownEdits[k]?.by === source) delete rec.ownEdits[k];
            }
        } else {
            const before = detail?.before && typeof detail.before === 'object' ? detail.before : {};
            for (const k of fields) {
                rec.ownEdits[k] = {
                    at: Date.now(),
                    by: source,
                    ...(Object.hasOwn(before, k) && !rec.ownEdits[k]?.beforeValue ? { beforeValue: versions.cloneValue(before[k]) } : {}),
                };
            }
        }
        versionCache.set(avatar, rec);
        try { versionStore.save(here, avatar, rec); } catch (err) { api.log(`Couldn't note user edit: ${err.message}`); }
        syncBadge();
        return { ok: true, ownEdits: Object.keys(rec.ownEdits) };
    });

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

        // Restore previous two-version record (Batch 46) if snapshot recorded it.
        if (Object.hasOwn(snap, 'prevVersion')) {
            const here = remotesLoaded || api.sillytavern.folder() || '';
            if (snap.prevVersion) {
                versionCache.set(snap.avatar, JSON.parse(JSON.stringify(snap.prevVersion)));
                try { versionStore.save(here, snap.avatar, snap.prevVersion); } catch (err) { api.log(`Couldn't restore card versions: ${err.message}`); }
            } else {
                versionCache.delete(snap.avatar);
                versionStore.remove(here, snap.avatar);
            }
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
        forget(avatar);
        return { ok: true, fullPath: parsed, ...dressAgain() };
    });

    api.sidepanel.handle('unlink-card', (opts = {}) => {
        const avatar = String(opts?.avatar || '');
        const links = getManualLinks();
        delete links[avatar];
        api.storage.set('manualLinks', links);
        forget(avatar);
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
        if (pace.closedUntil()) return { ok: false, reason: 'rate-limited', closedUntil: pace.closedUntil(), error: CLOSED };
        pace.used();
        const res = await chub.searchChubCharacters(query, getChubOpts({ nsfw, limit: 12 }));
        if (res.reason === 'rate-limited') pace.close(res.retryAfterMs);
        return res.reason === 'rate-limited' ? { ...res, closedUntil: pace.closedUntil(), error: CLOSED } : res;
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

    const unsubCharBtn = api.character?.button?.({
        id: 'card-updates',
        icon: 'fa-solid fa-arrows-rotate',
        label: 'Card Tracker',
        title: 'View in Card Tracker',
        state: avatar => {
            if (!isSafeAvatarFile(avatar)) return null;
            let card = lastScan.cards.find(c => c.avatar === avatar) || null;
            if (!card) {
                const charsDir = getCharsDir();
                if (!charsDir || !fs.existsSync(path.join(charsDir, avatar))) return null;
                card = rescanSingle(avatar);
            }
            if (!card || card.parseError || card.ignored || !card.source) return null;
            const rec = versionCache.get(avatar);
            const isOriginal = rec?.active === 'original';
            const hasUpdates = hasCardUpdate(card);
            return {
                show: true,
                label: isOriginal ? 'Card Tracker (Original)' : 'Card Tracker',
                highlight: hasUpdates || isOriginal,
                title: isOriginal
                    ? 'Viewing Creator\'s original (Card Tracker)'
                    : (hasUpdates ? 'Update available (Card Tracker)' : 'Tracked in Card Tracker'),
            };
        },
        click: ({ avatar }) => {
            if (!isSafeAvatarFile(avatar)) return;
            const opened = Boolean(api.sidepanel.open?.());
            pendingSelect = { avatar, until: Date.now() + (opened ? 5000 : 120000) };
            api.sidepanel.send({ type: 'select-card', avatar });
        },
    });

    const unsubOpen = api.sidepanel?.onOpen?.(() => {
        const av = takePendingSelect();
        if (av) api.sidepanel.send({ type: 'select-card', avatar: av });
    });

    // Local-only scan on startup so badge count & character-form button work without opening the panel (zero network calls).
    let alive = true;
    const bootScanTimer = setTimeout(() => {
        if (!alive) return;
        scanAll().catch(() => {});
    }, 500);
    bootScanTimer.unref?.();

    // A check that was going on when the app closed goes on (Stop ends it for good).
    const later = setTimeout(() => { if (api.storage.get('checkWanted', false)) startChecks().catch(() => { /* next time */ }); }, 20000);

    activeCleanup = () => {
        alive = false;
        clearTimeout(bootScanTimer);
        clearTimeout(later);
        unsubCharBtn?.remove?.();
        unsubOpen?.();
        closing = true;
        checks.shut();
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
