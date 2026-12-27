'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dns = require('dns').promises;
const png = require('./png.cjs');
const scanner = require('./scanner.cjs');
const query = require('./query.cjs');
const sources = require('./sources.cjs');
const links = require('./links.cjs');

const ADDON_ID = 'card-image-fixer';
const MAX_IMAGE_CACHE = 60;
const MAX_UNDO_ITEMS = 30;
const MAX_APPLY_BYTES = 15 * 1024 * 1024;
const VALID_STYLES = new Set(['anime', 'fantasy', 'realistic']);
const VALID_RATINGS = new Set(['safe', 'nsfw']);

// SillyTavern keeps a card's text inside its picture file: with both damaged
// there is nothing left to put a new picture on.
const NO_CARD_TEXT = "This card's text is damaged too, so SillyTavern can't open it. A new picture can't fix that: import the card again.";

let activeCleanup = null;

// Asked only when no link's site could be found at all.
async function isOnline() {
    try { if (!require('electron').net.isOnline()) return false; } catch { /* outside the app */ }
    const known = ['example.com', 'wikipedia.org'];
    return (await Promise.all(known.map(h => dns.lookup(h).then(() => true, () => false)))).some(Boolean);
}

// An address as it can stand in Markdown and in HTML.
const writable = url => url.href.replace(/[()']/g, c => `%${c.charCodeAt(0).toString(16)}`);

function parseAvatarFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
        const u = new URL(rawUrl, 'http://127.0.0.1');
        if (u.pathname.endsWith('/thumbnail') && u.searchParams.get('type') === 'avatar') {
            const file = u.searchParams.get('file') || '';
            if (isSafeAvatarFile(file)) return file;
        }
        const m = /\/characters\/([^/?#]+)$/i.exec(u.pathname);
        if (m) {
            const file = decodeURIComponent(m[1]);
            if (isSafeAvatarFile(file)) return file;
        }
    } catch {
        return null;
    }
    return null;
}

function isSafeAvatarFile(file) {
    if (typeof file !== 'string' || !file) return false;
    if (file.includes('\0') || file.includes('/') || file.includes('\\') || file.includes('..')) return false;
    if (path.basename(file) !== file) return false;
    return /\.png$/i.test(file);
}

function toClientItem(item) {
    const status = item.status || {};
    const card = item.card;
    const links = Array.isArray(item.imageUrls) ? item.imageUrls : [];
    const srcList = card ? query.extractOriginalSources(card) : [];
    return {
        file: item.file,
        name: card?.name || item.file.replace(/\.png$/i, ''),
        hasCard: Boolean(card),
        tagsCount: Array.isArray(card?.tags) ? card.tags.length : 0,
        broken: Boolean(status.broken),
        reason: status.reason || 'ok',
        detail: status.detail || '',
        width: status.width || 0,
        height: status.height || 0,
        linkCount: links.length,
        hasSource: srcList.length > 0,
        size: item.size || 0,
    };
}

function buildPayloadFromScan(scanResult, ignoreSet) {
    const items = Array.isArray(scanResult?.items) ? scanResult.items : [];
    const brokenItems = [];
    const allCards = [];
    let ok = 0;
    let ignored = 0;
    let withLinks = 0;
    let totalLinks = 0;

    for (const item of items) {
        const dto = toClientItem(item);
        allCards.push(dto);
        if (dto.linkCount > 0) {
            withLinks++;
            totalLinks += dto.linkCount;
        }
        if (dto.broken) {
            if (ignoreSet.has(item.file)) {
                ignored++;
            } else {
                brokenItems.push(dto);
            }
        } else {
            ok++;
        }
    }

    // Sort "Any card" picker with broken items first, then alphabetically by name
    allCards.sort((a, b) => {
        if (a.broken !== b.broken) return a.broken ? -1 : 1;
        return a.name.localeCompare(b.name);
    });

    const summary = {
        total: items.length,
        broken: brokenItems.length,
        ok,
        ignored,
        withLinks,
        totalLinks,
        durationMs: scanResult?.durationMs || 0,
        cacheHits: scanResult?.cacheHits || 0,
        cacheMisses: scanResult?.cacheMisses || 0,
    };
    return { summary, brokenItems, allCards };
}

function providerMetaList() {
    return Object.values(sources.PROVIDERS).map(p => ({
        id: p.id,
        label: p.label,
        kind: p.kind,
        defaultEnabled: p.defaultEnabled,
        supportsNsfw: p.supportsNsfw,
    }));
}

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const scanCache = new Map(); // charsDir -> { nextCache, lastResult }
    const imageCache = new Map(); // url -> { dataUrl, contentType, bytes }
    const linkProbeCache = new Map(); // url -> probe result with checkedAt
    const pendingJobs = new Map(); // jobId -> { payload, claimed, resolve, timer }
    let linkProbeAbort = null;
    let pending = null; // { file, until }: a card from the right-click menu for a panel that isn't there yet
    const takePending = () => {
        const p = pending;
        pending = null;
        return p && p.until > Date.now() ? p.file : null;
    };
    let lastItem = null; // { charsDir, item }: a card chosen before any scan
    let isScanning = false;
    const stopScan = new AbortController();
    let alive = true;

    // What was found out about each picture, for the next start of the app: { folder: { file: { mtimeMs, size, placeholderKey, status } } }
    const KNOWN_FILE = path.join(__dirname, 'user', 'scan.json');
    const readKnown = async charsDir => { try { return JSON.parse(await fs.promises.readFile(KNOWN_FILE, 'utf8'))[path.resolve(charsDir).toLowerCase()] || {}; } catch { return {}; } };
    const writeKnown = async (charsDir, nextCache) => {
        if (!process.versions.electron) return; // (a unit test)
        try {
            const mine = Object.fromEntries(Object.entries(nextCache).map(([f, c]) => [f, { mtimeMs: c.mtimeMs, size: c.size, placeholderKey: c.placeholderKey, status: c.item.status }]));
            await fs.promises.mkdir(path.dirname(KNOWN_FILE), { recursive: true });
            await fs.promises.writeFile(`${KNOWN_FILE}.tmp`, JSON.stringify({ [path.resolve(charsDir).toLowerCase()]: mine }));
            await fs.promises.rename(`${KNOWN_FILE}.tmp`, KNOWN_FILE);
        } catch { /* the next start looks at them again */ }
    };

    const buildLinkList = scanResult => {
        const items = Array.isArray(scanResult?.items) ? scanResult.items : [];
        const out = [];
        for (const item of items) {
            const urls = Array.isArray(item.imageUrls) ? item.imageUrls : [];
            if (urls.length === 0) continue;
            out.push({
                file: item.file,
                name: item.card?.name || item.file.replace(/\.png$/i, ''),
                links: urls.map(l => ({
                    ...l,
                    editable: links.EDITABLE_FIELDS.has(l.field),
                    probe: linkProbeCache.get(l.url) || null,
                })),
            });
        }
        out.sort((a, b) => a.name.localeCompare(b.name));
        return out;
    };

    const getSettings = () => {
        const rawSources = api.storage.get('sources', sources.DEFAULT_SOURCES);
        const validSources = Array.isArray(rawSources)
            ? rawSources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id))
            : sources.DEFAULT_SOURCES.slice();
        const rating = api.storage.get('rating', 'safe');
        const style = api.storage.get('style', 'anime');
        return {
            sources: validSources.length > 0 ? validSources : sources.DEFAULT_SOURCES.slice(),
            rating: VALID_RATINGS.has(rating) ? rating : 'safe',
            style: VALID_STYLES.has(style) ? style : 'anime',
        };
    };

    const getIgnoredList = () => {
        const raw = api.storage.get('ignored', []);
        return Array.isArray(raw) ? raw.filter(f => typeof f === 'string') : [];
    };

    const sameFolder = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
    const allUndo = () => {
        const raw = api.storage.get('undoList', []);
        return Array.isArray(raw) ? raw : [];
    };
    // Those of the SillyTavern in use now.
    const getUndoList = () => {
        const here = api.sillytavern.folder() || '';
        return allUndo().filter(u => !u.folder || (here && sameFolder(u.folder, here)));
    };
    const addUndo = entry => {
        const list = [{ ...entry, folder: api.sillytavern.folder() || '', at: Date.now() }, ...allUndo()];
        api.storage.set('undoList', list.slice(0, MAX_UNDO_ITEMS));
    };

    // Pages of another SillyTavern (a second install, a remote one) are open in
    // the same app: they must never get this one's work.
    const isMainServer = url => {
        try { return new URL(url).origin === new URL(api.sillytavern.url()).origin; } catch { return false; }
    };

    const cacheImage = (url, value) => {
        if (imageCache.has(url)) imageCache.delete(url);
        imageCache.set(url, value);
        while (imageCache.size > MAX_IMAGE_CACHE) {
            const oldestKey = imageCache.keys().next().value;
            imageCache.delete(oldestKey);
        }
    };

    const getContext = () => {
        const stFolder = api.sillytavern.folder() || '';
        const info = api.sillytavern.info() || {};
        const charsDir = stFolder ? scanner.findCharactersDir(stFolder) : null;
        return { stFolder, stRunning: Boolean(info.running), charsDir };
    };

    const findItem = (charsDir, file) => scanCache.get(charsDir)?.lastResult?.items?.find(x => x.file === file)
        || (lastItem?.charsDir === charsDir && lastItem.item.file === file ? lastItem.item : null);

    const syncBadge = () => {
        if (typeof api.sidepanel?.badge !== 'function') return;
        const { charsDir } = getContext();
        const cached = charsDir ? scanCache.get(charsDir)?.lastResult : null;
        if (!cached) { api.sidepanel.badge(0); return; }
        const ignoreSet = new Set(getIgnoredList());
        const count = (cached.items || []).filter(item => item.status?.broken && !ignoreSet.has(item.file)).length;
        api.sidepanel.badge(count);
    };

    const updateCachedItem = (charsDir, updatedItem) => {
        if (lastItem?.item.file === updatedItem.file) lastItem = { charsDir, item: updatedItem };
        const entry = scanCache.get(charsDir);
        if (!entry || !entry.lastResult) { syncBadge(); return null; }
        const items = entry.lastResult.items.slice();
        const idx = items.findIndex(x => x.file === updatedItem.file);
        if (idx >= 0) items[idx] = updatedItem;
        else items.push(updatedItem);
        const placeholderKey = Object.values(entry.nextCache || {})[0]?.placeholderKey || '';
        entry.nextCache[updatedItem.file] = {
            mtimeMs: updatedItem.mtimeMs,
            size: updatedItem.size,
            placeholderKey,
            item: updatedItem,
        };
        entry.lastResult = { ...entry.lastResult, items };
        syncBadge();
        return entry.lastResult;
    };

    const runScan = async (force = false) => {
        if (isScanning) {
            return { ok: false, error: 'A scan is already running.' };
        }
        const { stFolder, charsDir } = getContext();
        if (!stFolder || !charsDir || !fs.existsSync(charsDir)) {
            return { ok: false, error: 'SillyTavern characters folder not found.' };
        }
        isScanning = true;
        try {
            const prev = scanCache.get(charsDir);
            const ignoreSet = new Set(getIgnoredList());
            const result = await scanner.scanDirectoryAsync(
                charsDir,
                {
                    stRoot: stFolder,
                    cache: force ? {} : (prev?.nextCache || {}),
                    known: force || prev ? {} : await readKnown(charsDir),
                    signal: stopScan.signal,
                    ignoreSet,
                },
                prog => {
                    api.sidepanel.send({ type: 'scan-progress', ...prog });
                },
            );
            scanCache.set(charsDir, { nextCache: result.nextCache, lastResult: result });
            if (result.cacheMisses) writeKnown(charsDir, result.nextCache);
            syncBadge();
            const payload = buildPayloadFromScan(result, ignoreSet);
            return { ok: true, charsDir, cards: buildLinkList(result), ...payload };
        } catch (err) {
            return { ok: false, error: err?.message || String(err) };
        } finally {
            isScanning = false;
        }
    };

    // `done()`: whether the work is really on the disk. A read-only copy of
    // SillyTavern answers "OK" and saves nothing: then the next page gets it.
    const NO_PAGE = 'Open your SillyTavern tab first (a read-only copy can\'t save), then try again.';
    const runPageJob = (payload, { timeoutMs = 20000, done = null } = {}) => {
        if (api.pages.count() <= 0) {
            return Promise.resolve({ ok: false, error: 'Open SillyTavern first to apply changes.' });
        }
        const jobId = crypto.randomBytes(8).toString('hex');
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                if (pendingJobs.has(jobId)) {
                    pendingJobs.delete(jobId);
                    resolve({ ok: false, error: 'Timed out waiting for SillyTavern page.' });
                }
            }, timeoutMs);
            const job = { payload, claimed: false, resolve, timer, tried: new Set(), done };
            const fail = error => {
                if (!pendingJobs.delete(jobId)) return;
                clearTimeout(timer);
                clearTimeout(job.waiting);
                resolve({ ok: false, error });
            };
            job.offer = () => {
                job.claimed = false;
                clearTimeout(job.waiting);
                job.waiting = setTimeout(() => { if (!job.claimed) fail(NO_PAGE); }, 5000);
                Promise.resolve().then(() => api.pages.run(`window.__stCardImageFixer?.runJob(${JSON.stringify(jobId)})`)).catch(err => fail(err?.message || String(err)));
            };
            pendingJobs.set(jobId, job);
            job.offer();
        });
    };

    // Page RPC handlers
    api.pages.handle('job-pull', (page, jobId, pageId) => {
        const job = pendingJobs.get(String(jobId || ''));
        if (!job || job.claimed || !isMainServer(page?.url) || job.tried.has(String(pageId))) return { claimed: false };
        job.claimed = true;
        clearTimeout(job.waiting);
        job.by = String(pageId);
        job.tried.add(job.by);
        return { claimed: true, ...job.payload };
    });

    api.pages.handle('job-done', (page, jobId, res, pageId) => {
        const key = String(jobId || '');
        const job = pendingJobs.get(key);
        // Only from the page that took it.
        if (!job || !job.claimed || job.by !== String(pageId) || !isMainServer(page?.url)) return { ok: false };
        if (job.done && res?.ok && !job.done()) { job.offer(); return { ok: false }; }
        clearTimeout(job.timer);
        clearTimeout(job.waiting);
        pendingJobs.delete(key);
        job.resolve(res && typeof res === 'object' ? res : { ok: false, error: 'Invalid response from page' });
        return { ok: true };
    });

    // Inject page script into SillyTavern tabs
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    // Right-click menu on any character avatar image
    api.contextMenu.add({
        label: 'Find image for this card…',
        contexts: ['image'],
        when: info => Boolean(parseAvatarFromUrl(info.srcURL)) && isMainServer(info.srcURL),
        click: info => {
            const file = parseAvatarFromUrl(info.srcURL);
            if (!file) return;
            // A panel that opens now asks for it; one that is open is told.
            const opened = Boolean(api.sidepanel.open?.());
            pending = { file, until: Date.now() + (opened ? 5000 : 120000) };
            api.sidepanel.send({ type: 'select-card', file });
            if (opened) return;
            const label = file.replace(/\.png$/i, '');
            info.page.run(`window.__stCardImageFixer?.toast(${JSON.stringify(`Selected "${label}" in Card Image Fixer (open the side panel in the top bar if closed).`)})`);
        },
    });

    // Window Extensions menu
    api.menu.add({
        label: 'Card Image Fixer: rescan cards',
        click: async () => {
            const res = await runScan(true);
            if (res.ok) {
                api.sidepanel.send({ type: 'scan-complete', ...res });
            } else {
                api.log(`Rescan failed: ${res.error}`);
                api.sidepanel.send({ type: 'scan-failed', error: res.error });
            }
        },
    });

    // Sidepanel IPC handlers
    api.sidepanel.handle('init', () => {
        const { stFolder, stRunning, charsDir } = getContext();
        const ignoreSet = new Set(getIgnoredList());
        const cached = charsDir ? scanCache.get(charsDir)?.lastResult : null;
        const payload = cached ? buildPayloadFromScan(cached, ignoreSet) : {
            summary: null,
            brokenItems: [],
            allCards: [],
        };
        const deliveredSelect = takePending();
        return {
            ok: true,
            stFolder,
            stRunning,
            charsDir,
            settings: getSettings(),
            providers: providerMetaList(),
            ignored: getIgnoredList(),
            undoList: getUndoList(),
            pendingSelectFile: deliveredSelect,
            cards: cached ? buildLinkList(cached) : [],
            ...payload,
        };
    });

    api.sidepanel.handle('scan', async (opts = {}) => {
        return runScan(Boolean(opts?.force));
    });

    api.sidepanel.handle('select-card', (opts = {}) => {
        const file = String(opts?.file || '');
        if (!isSafeAvatarFile(file)) {
            return { ok: false, error: 'Invalid card filename.' };
        }
        const { stFolder, charsDir } = getContext();
        if (!charsDir) {
            return { ok: false, error: 'SillyTavern characters folder not found.' };
        }
        const filePath = path.join(charsDir, file);
        if (!fs.existsSync(filePath)) {
            return { ok: false, error: 'Card file no longer exists.' };
        }

        const entry = scanCache.get(charsDir);
        let item = entry?.lastResult?.items?.find(x => x.file === file) || null;
        const now = fs.statSync(filePath);
        if (!item || item.mtimeMs !== now.mtimeMs || item.size !== now.size) {
            const placeholders = scanner.loadPlaceholders(stFolder);
            item = scanner.scanCardFile(filePath, placeholders);
            if (entry) updateCachedItem(charsDir, item);
        }
        lastItem = { charsDir, item };

        const settings = getSettings();
        const mode = opts.mode || 'auto';
        const style = VALID_STYLES.has(opts.style) ? opts.style : settings.style;
        const rating = VALID_RATINGS.has(opts.rating) ? opts.rating : settings.rating;
        const cardData = item.card || { name: file.replace(/\.png$/i, '') };
        const plan = query.buildQueryPlan(cardData, { mode, style, rating });

        let avatarDataUrl = null;
        const reason = item.status?.reason || 'ok';
        if (!item.status?.broken || reason === 'placeholder' || reason === 'tiny' || reason === 'blank') {
            try {
                const buf = fs.readFileSync(filePath);
                if (buf.length > 0 && buf.length <= 5 * 1024 * 1024) {
                    avatarDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
                }
            } catch {
                avatarDataUrl = null;
            }
        }

        return {
            ok: true,
            item: toClientItem(item),
            problem: item.card ? '' : NO_CARD_TEXT,
            plan,
            avatarDataUrl,
        };
    });

    api.sidepanel.handle('search', async (opts = {}) => {
        const settings = getSettings();
        const style = VALID_STYLES.has(opts.style) ? opts.style : settings.style;
        const rating = VALID_RATINGS.has(opts.rating) ? opts.rating : settings.rating;
        const cardType = opts.cardType === 'scenario' ? 'scenario' : 'character';
        const selectedSources = Array.isArray(opts.sources) && opts.sources.length > 0
            ? opts.sources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id))
            : settings.sources;
        const chips = Array.isArray(opts.chips) ? opts.chips : [];
        const customQuery = String(opts.customQuery || '').trim();

        const { charsDir } = getContext();
        let originalSources = [];
        let cleanedName = null;
        if (opts.file && isSafeAvatarFile(opts.file) && charsDir) {
            const item = findItem(charsDir, opts.file);
            if (item?.card) {
                cleanedName = query.cleanCardName(item.card.name || '');
                if (!customQuery) {
                    originalSources = query.extractOriginalSources(item.card);
                }
            }
        }

        const { booruQueries, webQueries } = query.rebuildQueriesFromChips(chips, {
            cardType,
            style,
            cleanedName,
            customQuery,
        });

        const searchPlan = {
            cardType,
            style,
            rating,
            sources: originalSources,
            cleanedName,
            chips,
            booruQueries,
            webQueries,
        };

        const out = await sources.searchAll(searchPlan, {
            sources: selectedSources,
            rating,
            limitPerSource: 12,
            customQuery,
        });

        return {
            ok: true,
            results: out.results,
            bySource: out.bySource,
            totalMs: out.totalMs,
            queriesUsed: { booruQueries, webQueries },
        };
    });

    api.sidepanel.handle('fetch-image', async (opts = {}) => {
        const url = String(opts?.url || '').trim();
        const kind = opts?.kind === 'full' ? 'full' : 'thumb';
        if (!url) return { ok: false, error: 'Missing URL.' };

        const hit = imageCache.get(url);
        if (hit) {
            // Refresh LRU position
            imageCache.delete(url);
            imageCache.set(url, hit);
            return { ok: true, ...hit };
        }

        const maxBytes = kind === 'thumb' ? 4 * 1024 * 1024 : 20 * 1024 * 1024;
        const res = await sources.fetchImageBuffer(url, { maxBytes });
        if (!res.ok) {
            return { ok: false, error: res.error || 'Failed to download image.' };
        }
        const entry = {
            dataUrl: `data:${res.contentType};base64,${res.buffer.toString('base64')}`,
            contentType: res.contentType,
            bytes: res.bytes,
        };
        cacheImage(url, entry);
        return { ok: true, ...entry };
    });

    api.sidepanel.handle('apply-avatar', async (opts = {}) => {
        const file = String(opts?.file || '');
        if (!isSafeAvatarFile(file)) {
            return { ok: false, error: 'Invalid character filename.' };
        }
        const { stFolder, charsDir } = getContext();
        if (!stFolder || !charsDir) {
            return { ok: false, error: 'SillyTavern folder not found.' };
        }
        const filePath = path.join(charsDir, file);
        if (!fs.existsSync(filePath)) {
            return { ok: false, error: 'Character file does not exist.' };
        }

        const rawB64 = String(opts?.pngBase64 || '').replace(/^data:image\/png;base64,/i, '').replace(/\s+/g, '');
        if (!rawB64) {
            return { ok: false, error: 'Missing cropped PNG data.' };
        }
        const pngBuf = Buffer.from(rawB64, 'base64');
        if (pngBuf.length > MAX_APPLY_BYTES) {
            return { ok: false, error: 'Image is too large (max 15 MB).' };
        }
        if (pngBuf.length < 33 || !pngBuf.subarray(0, 8).equals(png.PNG_SIG)) {
            return { ok: false, error: 'Cropped image is not a valid PNG.' };
        }

        if (!png.extractCardJson(fs.readFileSync(filePath)).ok) return { ok: false, error: NO_CARD_TEXT };

        let changeId;
        try {
            changeId = await api.changes.record({
                folder: stFolder,
                kind: 'avatar',
                target: file,
                before: { file },
                after: { file, source: opts?.meta?.source || 'manual', url: String(opts?.meta?.url || '').slice(0, 300) },
                files: [filePath],
            });
        } catch (err) {
            return { ok: false, error: `Could not create safety backup: ${err.message}` };
        }

        const stamp = () => { try { const s = fs.statSync(filePath); return `${s.mtimeMs} ${s.size}`; } catch { return ''; } };
        const was = stamp();
        const jobRes = await runPageJob({
            kind: 'upload-avatar',
            avatarKey: file,
            pngBase64: rawB64,
        }, { done: () => stamp() !== was });
        // (No answer in time, but the picture is there: it counts, and can be undone.)
        if (!jobRes.ok && stamp() === was) {
            // SillyTavern says no more than this when it can't read the card.
            const unreadable = /internal server error|failed to read character data|^HTTP 500/i.test(jobRes.error || '');
            return { ok: false, error: unreadable ? `SillyTavern couldn't change this card. ${NO_CARD_TEXT}` : jobRes.error || 'Failed to upload avatar to SillyTavern.' };
        }

        try {
            await api.changes.finish(changeId);
        } catch (err) {
            api.log(`changes.finish warning: ${err.message}`);
        }

        const placeholders = scanner.loadPlaceholders(stFolder);
        const updatedItem = scanner.scanCardFile(filePath, placeholders);
        const lastResult = updateCachedItem(charsDir, updatedItem);

        addUndo({
            changeId,
            file,
            name: updatedItem.card?.name || file.replace(/\.png$/i, ''),
            source: String(opts?.meta?.source || 'manual'),
        });
        const undoList = getUndoList();

        const ignoreSet = new Set(getIgnoredList());
        const payload = lastResult ? buildPayloadFromScan(lastResult, ignoreSet) : { summary: null, brokenItems: [], allCards: [] };

        return {
            ok: true,
            changeId,
            item: toClientItem(updatedItem),
            undoList,
            ...payload,
        };
    });

    api.sidepanel.handle('undo-avatar', async (opts = {}) => {
        const changeId = String(opts?.changeId || '');
        const undoList = getUndoList().slice();
        const idx = undoList.findIndex(u => u.changeId === changeId);
        if (idx < 0) {
            return { ok: false, error: 'Undo entry not found.' };
        }
        const entry = undoList[idx];
        const { stFolder, charsDir } = getContext();
        if (!stFolder || !charsDir) {
            return { ok: false, error: 'SillyTavern folder not found.' };
        }
        const filePath = path.join(charsDir, entry.file);

        try {
            await api.changes.restoreFile(changeId, filePath);
        } catch (err) {
            if (!/changed since/.test(err.message)) return { ok: false, error: `Could not restore the card: ${err.message}` };
            const name = entry.name || entry.file;
            const newer = undoList.slice(0, idx).some(u => u.file === entry.file);
            return {
                ok: false,
                error: newer
                    ? `"${name}" has a newer change in this list. Undo that one first.`
                    : `"${name}" was edited after this change. Undoing would lose that edit, so nothing was changed.`,
            };
        }

        if (entry.kind === 'link') {
            await api.sillytavern.page('characterRefresh', { avatar: entry.file }).catch(() => {});
            await api.sillytavern.page('characterListRefresh').catch(() => {});
        } else {
            // Remove stale avatar thumbnail so SillyTavern regenerates it cleanly
            try {
                const thumbPath = path.join(path.dirname(charsDir), 'thumbnails', 'avatar', entry.file);
                if (fs.existsSync(thumbPath)) fs.rmSync(thumbPath, { force: true });
            } catch {
                // Non-fatal
            }
            await runPageJob({ kind: 'refresh-avatar', avatarKey: entry.file }).catch(() => {});
        }

        const placeholders = scanner.loadPlaceholders(stFolder);
        const updatedItem = scanner.scanCardFile(filePath, placeholders);
        const lastResult = updateCachedItem(charsDir, updatedItem);

        undoList.splice(idx, 1);
        api.storage.set('undoList', allUndo().filter(u => u.changeId !== changeId));

        const ignoreSet = new Set(getIgnoredList());
        const payload = lastResult ? buildPayloadFromScan(lastResult, ignoreSet) : { summary: null, brokenItems: [], allCards: [] };

        return {
            ok: true,
            item: toClientItem(updatedItem),
            undoList,
            cards: buildLinkList(lastResult),
            ...payload,
        };
    });

    api.sidepanel.handle('list-links', () => {
        const { charsDir } = getContext();
        const lastResult = charsDir ? scanCache.get(charsDir)?.lastResult : null;
        return { ok: true, cards: buildLinkList(lastResult) };
    });

    api.sidepanel.handle('check-links', async (opts = {}) => {
        const { charsDir } = getContext();
        const lastResult = charsDir ? scanCache.get(charsDir)?.lastResult : null;
        if (!lastResult) return { ok: false, error: 'Run Scan first.' };

        if (linkProbeAbort) {
            try { linkProbeAbort.abort(); } catch {}
        }
        linkProbeAbort = new AbortController();
        const signal = linkProbeAbort.signal;

        const targetFile = opts?.file && isSafeAvatarFile(opts.file) ? opts.file : null;
        const urls = [];
        for (const item of lastResult.items) {
            if (targetFile && item.file !== targetFile) continue;
            for (const l of item.imageUrls || []) urls.push(l.url);
        }

        const summary = await links.probeMany(urls, {
            cache: linkProbeCache,
            force: Boolean(opts?.force),
            signal,
            isOnline,
            onProgress: p => api.sidepanel.send({ type: 'links-progress', ...p }),
        });

        if (linkProbeAbort && linkProbeAbort.signal === signal) linkProbeAbort = null;
        return {
            ok: true,
            total: summary.total,
            dead: summary.dead,
            live: summary.ok,
            unsure: summary.unsure,
            offline: summary.offline,
            aborted: summary.aborted,
            // (cards may have been fixed while the check ran)
            cards: buildLinkList(scanCache.get(charsDir)?.lastResult),
        };
    });

    api.sidepanel.handle('cancel-links', () => {
        if (linkProbeAbort) {
            try { linkProbeAbort.abort(); } catch {}
            linkProbeAbort = null;
        }
        return { ok: true };
    });

    api.sidepanel.handle('link-query', (opts = {}) => {
        const { charsDir } = getContext();
        const settings = getSettings();
        const style = VALID_STYLES.has(opts?.style) ? opts.style : settings.style;
        const file = opts?.file && isSafeAvatarFile(opts.file) ? opts.file : null;
        const item = file && charsDir ? scanCache.get(charsDir)?.lastResult?.items?.find(x => x.file === file) : null;
        const plan = query.buildLinkQuery(
            { alt: String(opts?.alt || ''), snippet: String(opts?.snippet || '') },
            item?.card || null,
            { style },
        );
        return { ok: true, plan };
    });

    api.sidepanel.handle('fix-link', async (opts = {}) => {
        const file = String(opts?.file || '');
        const field = String(opts?.field || '');
        const greetingIndex = Number.isInteger(opts?.greetingIndex) ? opts.greetingIndex : -1;
        const oldUrl = String(opts?.oldUrl || '').trim();
        const action = String(opts?.action || '');
        let newUrl = String(opts?.newUrl || '').trim();

        if (!isSafeAvatarFile(file)) return { ok: false, error: 'Invalid character filename.' };
        if (!links.EDITABLE_FIELDS.has(field)) return { ok: false, error: `Field "${field}" is not editable.` };
        if (action !== 'replace' && action !== 'remove') return { ok: false, error: 'Invalid action.' };
        if (!oldUrl) return { ok: false, error: 'Missing old URL.' };

        if (action === 'replace') {
            let parsed;
            try {
                parsed = new URL(newUrl);
            } catch {
                return { ok: false, error: 'Replacement must be a valid http(s) URL.' };
            }
            if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || sources.isBlockedHost(parsed.hostname)) {
                return { ok: false, error: 'Replacement URL host or protocol is not allowed.' };
            }
            newUrl = writable(parsed);
        }

        const { stFolder, charsDir } = getContext();
        if (!stFolder || !charsDir) return { ok: false, error: 'SillyTavern folder not found.' };
        const filePath = path.join(charsDir, file);
        if (!fs.existsSync(filePath)) return { ok: false, error: 'Character file does not exist.' };

        await api.sillytavern.page('characterFlush', { avatar: file }).catch(() => {});

        let card;
        try {
            card = await api.sillytavern.request('POST', '/api/characters/get', { avatar_url: file });
        } catch (err) {
            return { ok: false, error: `Could not read card from SillyTavern: ${err.message}` };
        }

        let currentText;
        let greetingsCopy = null;
        if (field === 'alternate_greetings') {
            const arr = Array.isArray(card?.data?.alternate_greetings) ? card.data.alternate_greetings : null;
            if (!arr || greetingIndex < 0 || greetingIndex >= arr.length) {
                return { ok: false, error: 'Alternate greeting index is out of range.' };
            }
            greetingsCopy = arr.slice();
            currentText = String(greetingsCopy[greetingIndex] ?? '');
        } else {
            currentText = String(card?.data?.[field] ?? card?.[field] ?? '');
        }

        const editRes = action === 'replace'
            ? links.replaceUrlInText(currentText, oldUrl, newUrl)
            : links.removeImageTagInText(currentText, oldUrl);
        if (!editRes.changed) {
            return { ok: false, error: 'That URL was no longer found in this field.' };
        }

        let nextFieldValue = editRes.text;
        if (field === 'alternate_greetings') {
            greetingsCopy[greetingIndex] = editRes.text;
            nextFieldValue = greetingsCopy;
        }
        const patch = links.buildCardFieldPatch(file, field, nextFieldValue);

        let changeId;
        try {
            changeId = await api.changes.record({
                folder: stFolder,
                kind: 'card-link',
                target: { file, field, greetingIndex },
                before: { oldUrl },
                after: { action, newUrl },
                files: [filePath],
            });
        } catch (err) {
            return { ok: false, error: `Could not create safety backup: ${err.message}` };
        }

        try {
            await api.sillytavern.request('POST', '/api/characters/merge-attributes', patch);
        } catch (err) {
            return { ok: false, error: `Failed to update card: ${err.message}` };
        }

        try {
            await api.changes.finish(changeId);
        } catch (err) {
            api.log(`changes.finish warning: ${err.message}`);
        }

        await api.sillytavern.page('characterRefresh', { avatar: file, field }).catch(() => {});

        const placeholders = scanner.loadPlaceholders(stFolder);
        const updatedItem = scanner.scanCardFile(filePath, placeholders);
        const lastResult = updateCachedItem(charsDir, updatedItem);

        addUndo({
            changeId,
            kind: 'link',
            file,
            name: updatedItem.card?.name || file.replace(/\.png$/i, ''),
            source: action === 'replace' ? 'link replaced' : 'link removed',
        });
        const undoList = getUndoList();

        const ignoreSet = new Set(getIgnoredList());
        const payload = lastResult ? buildPayloadFromScan(lastResult, ignoreSet) : { summary: null, brokenItems: [], allCards: [] };

        return {
            ok: true,
            changeId,
            cards: buildLinkList(lastResult),
            undoList,
            ...payload,
        };
    });

    api.sidepanel.handle('ignore-card', (opts = {}) => {
        const file = String(opts?.file || '');
        if (!isSafeAvatarFile(file)) {
            return { ok: false, error: 'Invalid filename.' };
        }
        const ignore = Boolean(opts?.ignore);
        const set = new Set(getIgnoredList());
        if (ignore) set.add(file);
        else set.delete(file);
        const nextIgnored = Array.from(set);
        api.storage.set('ignored', nextIgnored);
        syncBadge();

        const { charsDir } = getContext();
        const lastResult = charsDir ? scanCache.get(charsDir)?.lastResult : null;
        const payload = lastResult ? buildPayloadFromScan(lastResult, set) : { summary: null, brokenItems: [], allCards: [] };
        return { ok: true, ignored: nextIgnored, ...payload };
    });

    api.sidepanel.handle('save-settings', (patch = {}) => {
        const cur = getSettings();
        if (Array.isArray(patch.sources)) {
            const valid = patch.sources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id));
            if (valid.length > 0) api.storage.set('sources', valid);
        }
        if (patch.rating && VALID_RATINGS.has(patch.rating)) {
            api.storage.set('rating', patch.rating);
        }
        if (patch.style && VALID_STYLES.has(patch.style)) {
            api.storage.set('style', patch.style);
        }
        void cur;
        return { ok: true, settings: getSettings() };
    });

    // Open this card in the side panel (shared by context menu and character-form button).
    const openOnCard = file => {
        const opened = Boolean(api.sidepanel.open?.());
        pending = { file, until: Date.now() + (opened ? 5000 : 120000) };
        api.sidepanel.send({ type: 'select-card', file });
        return opened;
    };

    // One card anew, soon; the form asks again when something about it is different.
    const looking = new Map(); // avatar -> timer
    const lookAgain = (charsDir, stRoot, avatar) => {
        clearTimeout(looking.get(avatar));
        looking.set(avatar, setTimeout(async () => {
            looking.delete(avatar);
            const before = findItem(charsDir, avatar);
            let item = null;
            await scanner.scanInWorker(charsDir, [{ file: avatar }], { stRoot, signal: stopScan.signal }, x => { item = x; }).catch(() => {});
            if (!alive || !item) return;
            updateCachedItem(charsDir, item);
            syncBadge();
            const says = i => JSON.stringify([i?.status?.broken, (i?.imageUrls?.length || 0) > 0]);
            if (says(before) !== says(item)) api.character?.changed?.();
        }, 1200));
    };
    const unsubCharBtn = api.character?.button?.({
        id: 'fix-image',
        icon: 'fa-solid fa-image',
        label: 'Card Image Fixer',
        title: 'Open in Card Image Fixer',
        state: avatar => {
            if (!isSafeAvatarFile(avatar)) return null;
            const { stFolder, charsDir } = getContext();
            if (!charsDir) return null;
            const filePath = path.join(charsDir, avatar);
            if (!fs.existsSync(filePath)) return null;
            // What is known already; a card that was changed (SillyTavern saves while one types) is looked at beside the app.
            const item = findItem(charsDir, avatar);
            try { if (item && item.mtimeMs !== fs.statSync(filePath).mtimeMs) lookAgain(charsDir, stFolder, avatar); else if (!item && !isScanning && scanCache.has(charsDir)) lookAgain(charsDir, stFolder, avatar); } catch { return null; }
            if (!item) return null;
            const ignoreSet = new Set(getIgnoredList());
            if (item?.status?.broken && !ignoreSet.has(avatar)) {
                return {
                    show: true,
                    highlight: true,
                    title: 'Fix damaged picture (Card Image Fixer)',
                    notice: 'This picture is damaged.',
                    noticeAction: 'Find a new one',
                };
            }
            if ((item?.imageUrls?.length || 0) > 0) {
                return {
                    show: true,
                    highlight: false,
                    title: 'Check image links in card (Card Image Fixer)',
                };
            }
            return null;
        },
        click: ({ avatar }) => {
            if (isSafeAvatarFile(avatar)) openOnCard(avatar);
        },
    });

    const bootScanTimer = setTimeout(() => {
        if (!alive || isScanning) return;
        runScan(false).then(res => {
            if (alive && res?.ok) { api.sidepanel.send({ type: 'scan-complete', ...res }); api.character?.changed?.(); }
        }).catch(() => {});
    }, 6000); // (the app and SillyTavern start first)
    bootScanTimer.unref?.();

    const unsubOpen = api.sidepanel?.onOpen?.(() => {
        const f = takePending();
        if (f) api.sidepanel.send({ type: 'select-card', file: f });
    });

    const unsubProfile = api.on('profile-switched', () => {
        if (linkProbeAbort) { try { linkProbeAbort.abort(); } catch {} linkProbeAbort = null; }
        linkProbeCache.clear();
        scanCache.clear();
        lastItem = null;
        pending = null;
        syncBadge();
        api.sidepanel.send({ type: 'profile-switched', undoList: getUndoList() });
        setTimeout(() => {
            if (!alive || isScanning) return;
            runScan(false).catch(() => {});
        }, 300);
    });

    const unsubMoved = api.on('install-moved', ({ from, to }) => {
        scanCache.clear();
        lastItem = null;
        if (api.changes?.moved) api.changes.moved(from, to);
        api.storage.set('undoList', allUndo().map(u => (u.folder && sameFolder(u.folder, from) ? { ...u, folder: to } : u)));
    });

    activeCleanup = () => {
        alive = false;
        clearTimeout(bootScanTimer);
        for (const t of looking.values()) clearTimeout(t);
        stopScan.abort();
        unsubCharBtn?.remove?.();
        if (linkProbeAbort) { try { linkProbeAbort.abort(); } catch {} linkProbeAbort = null; }
        for (const job of pendingJobs.values()) {
            clearTimeout(job.timer);
            clearTimeout(job.waiting);
            job.resolve({ ok: false, error: 'Add-on deactivated.' });
        }
        pendingJobs.clear();
        unsubOpen?.();
        unsubProfile?.();
        unsubMoved?.();
    };
}

function deactivate() {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }
}

module.exports = {
    activate,
    deactivate,
    parseAvatarFromUrl,
    isSafeAvatarFile,
};
