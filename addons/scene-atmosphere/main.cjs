'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const themes = require('./themes.cjs');
const detector = require('./detector.cjs');
const cssengine = require('./cssengine.cjs');
const backgrounds = require('./backgrounds.cjs');
const sources = require('./sources.cjs');
const { createPageJobs } = require('./jobs.cjs');

const MAX_IMAGE_CACHE = 50;
const MAX_BG_UNDO = 20;
const MAX_LOCAL_READ_BYTES = 15 * 1024 * 1024;
const VALID_MODES = new Set(['manual', 'suggest', 'auto']);
const VALID_STYLES = new Set(['anime', 'fantasy', 'realistic']);
const VALID_RATINGS = new Set(['safe', 'nsfw']);

let activeCleanup = null;

function extFromContentType(ct) {
    const low = String(ct || '').toLowerCase();
    if (low.includes('png')) return '.png';
    if (low.includes('webp')) return '.webp';
    if (low.includes('gif')) return '.gif';
    return '.jpg';
}

function contentTypeFromExt(ext) {
    const low = String(ext || '').toLowerCase();
    if (low === '.png') return 'image/png';
    if (low === '.webp') return 'image/webp';
    if (low === '.gif') return 'image/gif';
    if (low === '.avif') return 'image/avif';
    return 'image/jpeg';
}

function isPathInsideDir(baseDir, relPath) {
    if (!baseDir || !relPath || typeof relPath !== 'string') return null;
    if (relPath.includes('\0')) return null;
    const baseResolved = path.resolve(baseDir);
    const fullResolved = path.resolve(baseResolved, relPath);
    const basePrefix = baseResolved.endsWith(path.sep) ? baseResolved : baseResolved + path.sep;
    if (!fullResolved.toLowerCase().startsWith(basePrefix.toLowerCase())) return null;
    return fullResolved;
}

function providerMetaList() {
    return Object.values(sources.PROVIDERS).map(p => ({
        id: p.id,
        label: p.label,
        defaultEnabled: p.defaultEnabled,
    }));
}

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const imageCache = new Map();
    const jobs = createPageJobs(api, '__stSceneAtmosphere');
    let lastDetection = null;
    let lastBgList = [];
    let previewTheme = null; // the editor's, for as long as it says it is open
    let previewTimer = null;
    const endPreview = () => {
        clearTimeout(previewTimer);
        const had = Boolean(previewTheme);
        previewTheme = null;
        return had;
    };

    const getCustomThemes = () => {
        const raw = api.storage.get('customThemes', []);
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (const item of raw) {
            const norm = themes.normalizeTheme(item, { forceCustom: true });
            if (norm.ok) out.push(norm.theme);
        }
        return out;
    };

    const getSettings = () => {
        const mode = api.storage.get('mode', 'manual');
        const style = api.storage.get('style', 'anime');
        const rating = api.storage.get('rating', 'safe');
        const rawSources = api.storage.get('sources', sources.DEFAULT_SOURCES);
        const validSources = Array.isArray(rawSources)
            ? rawSources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id))
            : sources.DEFAULT_SOURCES.slice();
        return {
            mode: VALID_MODES.has(mode) ? mode : 'manual',
            ambientEnabled: Boolean(api.storage.get('ambientEnabled', true)),
            autoApplyLinkedBg: Boolean(api.storage.get('autoApplyLinkedBg', false)),
            activeThemeId: api.storage.get('activeThemeId', null) || null,
            pinned: Boolean(api.storage.get('pinned', false)),
            helpSeen: Boolean(api.storage.get('helpSeen', false)),
            style: VALID_STYLES.has(style) ? style : 'anime',
            rating: VALID_RATINGS.has(rating) ? rating : 'safe',
            sources: validSources.length > 0 ? validSources : sources.DEFAULT_SOURCES.slice(),
        };
    };

    const getBgUndoStack = () => {
        const raw = api.storage.get('bgUndoStack', []);
        return Array.isArray(raw) ? raw : [];
    };

    const pushBgUndo = entry => {
        const stack = getBgUndoStack().slice();
        stack.unshift(entry);
        if (stack.length > MAX_BG_UNDO) stack.length = MAX_BG_UNDO;
        api.storage.set('bgUndoStack', stack);
        return stack;
    };

    const cacheImage = (url, value) => {
        if (imageCache.has(url)) imageCache.delete(url);
        imageCache.set(url, value);
        while (imageCache.size > MAX_IMAGE_CACHE) {
            imageCache.delete(imageCache.keys().next().value);
        }
    };

    const getBgDir = () => {
        const stFolder = api.sillytavern.folder() || '';
        return stFolder ? backgrounds.findBackgroundsDir(stFolder) : null;
    };

    const refreshLocalBgList = () => {
        const bgDir = getBgDir();
        lastBgList = bgDir ? backgrounds.listLocalBackgrounds(bgDir, { maxDepth: 0 }) : []; // SillyTavern doesn't use folders in it
        return lastBgList;
    };

    const compileActivePayload = () => {
        const settings = getSettings();
        const themeObj = previewTheme
            || (settings.activeThemeId ? themes.findThemeById(settings.activeThemeId, getCustomThemes()) : null);
        if (!themeObj) return { active: false };
        const compiled = cssengine.compileThemeCss(themeObj, { ambient: settings.ambientEnabled });
        if (!compiled.ok) return { active: false };
        return {
            active: true,
            id: compiled.id,
            css: compiled.css,
            ambient: settings.ambientEnabled && themeObj.style?.ambient !== 'none',
            warnings: compiled.warnings,
            bodyContrast: compiled.bodyContrast,
        };
    };

    const syncPages = () => {
        if (api.pages.count() <= 0) return;
        try {
            api.pages.run('window.__stSceneAtmosphere?.syncTheme()');
        } catch {
            // Non-fatal
        }
    };

    // Off means off: Auto would bring a theme back with the next message.
    const clearActiveTheme = () => {
        endPreview();
        api.storage.set('activeThemeId', null);
        if (getSettings().mode === 'auto') api.storage.set('mode', 'manual');
        syncPages();
    };

    // Page RPC handlers
    // (Another SillyTavern in the same app keeps its own look.)
    api.pages.handle('current-theme', page => (jobs.isMainServer(page?.url) ? compileActivePayload() : { active: false }));

    api.pages.handle('scene-ping', async (page, sceneInput) => {
        if (!jobs.isMainServer(page?.url)) return { ok: true, skipped: true };
        const settings = getSettings();
        if (settings.mode === 'manual' || settings.pinned) return { ok: true, skipped: true };
        const customThemes = getCustomThemes();
        const det = detector.detectScene(sceneInput || {}, customThemes);
        lastDetection = det;
        if (det.confidence < 0.55 || !det.themeId || det.themeId === settings.activeThemeId) {
            return { ok: true, detection: det };
        }
        if (settings.mode === 'suggest') {
            api.sidepanel.send({ type: 'scene-suggest', detection: det });
        } else if (settings.mode === 'auto') {
            api.storage.set('activeThemeId', det.themeId);
            syncPages();
            api.sidepanel.send({ type: 'theme-auto-applied', detection: det, themeId: det.themeId });
            if (settings.autoApplyLinkedBg) {
                const themeObj = themes.findThemeById(det.themeId, customThemes);
                if (themeObj?.linkedBackground) {
                    const bgRes = await jobs.run({ kind: 'set-local-bg', file: themeObj.linkedBackground });
                    if (bgRes?.ok && bgRes.prevBg !== bgRes.bg) {
                        const stack = pushBgUndo({ prevBg: bgRes.prevBg || '', appliedBg: bgRes.bg, at: Date.now(), source: 'linked' });
                        api.sidepanel.send({ type: 'bg-changed', bg: bgRes.bg, bgUndoStack: stack });
                    }
                }
            }
        }
        return { ok: true, detection: det };
    });

    // Inject page script
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    syncPages(); // turned on again, or updated, with SillyTavern open

    // Window Extensions menu quick reset
    api.menu.add({
        label: 'Scene Atmosphere: reset to normal theme',
        click: () => {
            clearActiveTheme();
            api.sidepanel.send({ type: 'theme-cleared', mode: getSettings().mode });
        },
    });

    // Sidepanel IPC handlers
    api.sidepanel.handle('init', () => {
        refreshLocalBgList();
        const settings = getSettings();
        return {
            ok: true,
            settings,
            builtinThemes: themes.BUILTIN_THEMES,
            customThemes: getCustomThemes(),
            providers: providerMetaList(),
            activeThemeId: settings.activeThemeId,
            lastDetection,
            bgUndoStack: getBgUndoStack(),
            localBgCount: lastBgList.length,
        };
    });

    api.sidepanel.handle('detect-now', async () => {
        const jobRes = await jobs.run({ kind: 'read-scene' }, 10000);
        if (!jobRes?.ok) return { ok: false, error: jobRes?.error || 'SillyTavern didn\'t answer.' };
        const sceneInput = jobRes.scene || {};
        const currentBg = jobRes.currentBg || '';
        const customThemes = getCustomThemes();
        const det = detector.detectScene(sceneInput, customThemes);
        lastDetection = det;
        const list = refreshLocalBgList();
        const matched = backgrounds.matchLocalBackgrounds(list, det, { limit: 16 });
        return {
            ok: true,
            detection: det,
            currentBg,
            localBackgrounds: {
                matched: matched.matched.map(({ file, relPath, score }) => ({ file, relPath, score })),
                others: matched.others.map(({ file, relPath }) => ({ file, relPath })),
                total: list.length,
            },
        };
    });

    api.sidepanel.handle('apply-theme', async (opts = {}) => {
        const themeId = String(opts?.themeId || '').trim();
        const customThemes = getCustomThemes();
        const themeObj = themes.findThemeById(themeId, customThemes);
        if (!themeObj) return { ok: false, error: 'Theme not found.' };

        endPreview();
        api.storage.set('activeThemeId', themeObj.id);
        const compiled = cssengine.compileThemeCss(themeObj, { ambient: getSettings().ambientEnabled });
        syncPages();

        let linkedBgApplied = null;
        if (opts?.applyLinkedBg && themeObj.linkedBackground) {
            const bgRes = await jobs.run({ kind: 'set-local-bg', file: themeObj.linkedBackground });
            if (bgRes?.ok) {
                linkedBgApplied = bgRes.bg;
                if (bgRes.prevBg !== bgRes.bg) {
                    pushBgUndo({ prevBg: bgRes.prevBg || '', appliedBg: bgRes.bg, at: Date.now(), source: 'linked' });
                }
            }
        }

        return {
            ok: true,
            themeId: themeObj.id,
            warnings: compiled.warnings || [],
            bodyContrast: compiled.bodyContrast || 0,
            linkedBgApplied,
            bgUndoStack: getBgUndoStack(),
        };
    });

    api.sidepanel.handle('preview-theme', (opts = {}) => {
        if (!opts || !opts.theme) {
            if (endPreview()) syncPages();
            return { ok: true, previewing: false, warnings: [] };
        }
        const norm = themes.normalizeTheme(opts.theme, { forceCustom: true });
        if (!norm.ok) return { ok: false, error: norm.error };
        previewTheme = norm.theme;
        keepPreview();
        const compiled = cssengine.compileThemeCss(previewTheme, { ambient: getSettings().ambientEnabled });
        syncPages();
        return {
            ok: true,
            previewing: true,
            warnings: compiled.warnings || [],
            bodyContrast: compiled.bodyContrast || 0,
        };
    });

    // The open editor says so every two seconds; a panel that is closed says nothing.
    const keepPreview = () => {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => { if (endPreview()) syncPages(); }, 7000);
    };
    api.sidepanel.handle('preview-open', () => {
        if (previewTheme) keepPreview();
        return { ok: Boolean(previewTheme) };
    });

    api.sidepanel.handle('clear-theme', () => {
        clearActiveTheme();
        return { ok: true, mode: getSettings().mode };
    });

    api.sidepanel.handle('save-custom-theme', (opts = {}) => {
        const norm = themes.normalizeTheme(opts?.theme, { forceCustom: true });
        if (!norm.ok) return { ok: false, error: norm.error };

        const customThemes = getCustomThemes();
        const idx = opts?.theme?.id ? customThemes.findIndex(c => c.id === norm.theme.id) : -1;
        // (a built-in theme that is edited keeps its id: it is used in its place, and deleting it brings the made one back)
        const edited = idx < 0 && themes.BUILTIN_THEMES.some(b => b.id === opts?.theme?.id);
        const t = idx >= 0 || edited ? norm.theme : themes.asNewTheme(norm.theme, customThemes);
        if (idx >= 0) customThemes[idx] = t;
        else customThemes.push(t);
        api.storage.set('customThemes', customThemes);

        endPreview();
        if (opts?.applyNow) {
            api.storage.set('activeThemeId', t.id);
        }
        const compiled = cssengine.compileThemeCss(t, { ambient: getSettings().ambientEnabled });
        syncPages();

        return {
            ok: true,
            theme: t,
            customThemes,
            activeThemeId: getSettings().activeThemeId,
            warnings: compiled.warnings || [],
            bodyContrast: compiled.bodyContrast || 0,
        };
    });

    api.sidepanel.handle('delete-custom-theme', (opts = {}) => {
        const id = String(opts?.id || '').trim();
        const customThemes = getCustomThemes().filter(c => c.id !== id);
        api.storage.set('customThemes', customThemes);
        const restored = themes.BUILTIN_THEMES.some(b => b.id === id);
        let activeThemeId = getSettings().activeThemeId;
        if (activeThemeId === id && restored) {
            endPreview();
            syncPages();
        } else if (activeThemeId === id) {
            activeThemeId = null;
            api.storage.set('activeThemeId', null);
            endPreview();
            syncPages();
        }
        return { ok: true, customThemes, activeThemeId, restored };
    });

    api.sidepanel.handle('export-theme', (opts = {}) => {
        const id = String(opts?.id || '').trim();
        const themeObj = themes.findThemeById(id, getCustomThemes());
        if (!themeObj) return { ok: false, error: 'Theme not found.' };
        return {
            ok: true,
            filename: `${themeObj.id}.json`,
            json: themes.exportThemeJson(themeObj),
        };
    });

    api.sidepanel.handle('import-theme', (opts = {}) => {
        const res = themes.importThemeJson(opts?.json || '');
        if (!res.ok) return { ok: false, error: res.error };

        const customThemes = getCustomThemes();
        const same = customThemes.find(c => JSON.stringify({ ...c, id: '' }) === JSON.stringify({ ...res.theme, id: '' }));
        const t = same || themes.asNewTheme(res.theme, customThemes);
        if (!same) {
            customThemes.push(t);
            api.storage.set('customThemes', customThemes);
        }
        return { ok: true, theme: t, customThemes };
    });

    api.sidepanel.handle('search-backgrounds', async (opts = {}) => {
        const settings = getSettings();
        const style = VALID_STYLES.has(opts.style) ? opts.style : settings.style;
        const rating = VALID_RATINGS.has(opts.rating) ? opts.rating : settings.rating;
        const selectedSources = Array.isArray(opts.sources) && opts.sources.length > 0
            ? opts.sources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id))
            : settings.sources;

        const out = await sources.searchBackgrounds(
            Array.isArray(opts.chips) ? opts.chips : (lastDetection || []),
            {
                customQuery: String(opts.customQuery || '').trim(),
                sources: selectedSources,
                style,
                rating,
                limitPerSource: 10,
            },
        );
        return { ok: true, ...out };
    });

    api.sidepanel.handle('fetch-image', async (opts = {}) => {
        const url = String(opts?.url || '').trim();
        const kind = opts?.kind === 'full' ? 'full' : 'thumb';
        if (!url) return { ok: false, error: 'Missing URL.' };

        const hit = imageCache.get(url);
        if (hit) {
            imageCache.delete(url);
            imageCache.set(url, hit);
            return { ok: true, ...hit };
        }
        const maxBytes = kind === 'thumb' ? 4 * 1024 * 1024 : 20 * 1024 * 1024;
        const res = await sources.fetchImageBuffer(url, { maxBytes });
        if (!res.ok) return { ok: false, error: res.error || 'Failed to download image.', reason: res.reason };
        const entry = {
            dataUrl: `data:${res.contentType};base64,${res.buffer.toString('base64')}`,
            contentType: res.contentType,
            bytes: res.bytes,
        };
        cacheImage(url, entry);
        return { ok: true, ...entry };
    });

    api.sidepanel.handle('all-backgrounds', () => ({ ok: true, files: refreshLocalBgList().map(b => b.file) }));

    api.sidepanel.handle('list-local-backgrounds', (opts = {}) => {
        const list = refreshLocalBgList();
        const target = (Array.isArray(opts?.chips) && opts.chips.length > 0) ? opts.chips : lastDetection;
        const res = backgrounds.matchLocalBackgrounds(list, target, { limit: 60 });
        return {
            ok: true,
            matched: res.matched.map(({ file, relPath, score }) => ({ file, relPath, score })),
            others: res.others.map(({ file, relPath }) => ({ file, relPath })),
            total: list.length,
        };
    });

    api.sidepanel.handle('local-bg-data', (opts = {}) => {
        const bgDir = getBgDir();
        let full = isPathInsideDir(bgDir, opts?.relPath || '');
        if (!full || !fs.existsSync(full)) return { ok: false, error: 'Background file not found.' };
        // SillyTavern's own small copy, when it has one.
        const small = path.join(bgDir, '..', 'thumbnails', 'bg', path.basename(full));
        try { if (fs.statSync(small).size > 0) full = small; } catch { /* the picture itself */ }
        try {
            const st = fs.statSync(full);
            if (st.size > MAX_LOCAL_READ_BYTES) return { ok: false, error: 'Background file is too large.' };
            const buf = fs.readFileSync(full);
            const ct = contentTypeFromExt(path.extname(full));
            return { ok: true, dataUrl: `data:${ct};base64,${buf.toString('base64')}`, contentType: ct };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    });

    api.sidepanel.handle('apply-local-bg', async (opts = {}) => {
        const file = String(opts?.file || '').trim();
        const bgDir = getBgDir();
        const full = isPathInsideDir(bgDir, file);
        if (!full || !fs.existsSync(full)) return { ok: false, error: 'Background file not found.' };

        const jobRes = await jobs.run({ kind: 'set-local-bg', file: path.basename(full) });
        if (!jobRes?.ok) return { ok: false, error: jobRes?.error || 'Could not apply background.' };
        const stack = jobRes.prevBg !== jobRes.bg
            ? pushBgUndo({ prevBg: jobRes.prevBg || '', appliedBg: jobRes.bg, at: Date.now(), source: 'local' })
            : getBgUndoStack();
        return { ok: true, bg: jobRes.bg, prevBg: jobRes.prevBg, chatLocked: Boolean(jobRes.chatLocked), bgUndoStack: stack };
    });

    api.sidepanel.handle('apply-online-bg', async (opts = {}) => {
        const url = String(opts?.url || '').trim();
        if (!url) return { ok: false, error: 'Missing image URL.' };

        const imgRes = await sources.fetchImageBuffer(url, { maxBytes: 20 * 1024 * 1024 });
        if (!imgRes.ok) return { ok: false, error: imgRes.error || 'Could not download wallpaper.' };

        const ext = extFromContentType(imgRes.contentType);
        const mark = crypto.createHash('sha1').update(imgRes.buffer).digest('hex').slice(0, 8);
        const filename = backgrounds.safeBackgroundFilename(opts?.label || 'scene', ext, mark);
        const jobRes = await jobs.run({
            kind: 'upload-global-bg',
            imageBase64: imgRes.buffer.toString('base64'),
            contentType: imgRes.contentType,
            filename,
        }, 30000);
        if (!jobRes?.ok) return { ok: false, error: jobRes?.error || 'Could not upload background to SillyTavern.' };

        refreshLocalBgList();
        const stack = jobRes.prevBg !== jobRes.bg
            ? pushBgUndo({ prevBg: jobRes.prevBg || '', appliedBg: jobRes.bg, at: Date.now(), source: 'online' })
            : getBgUndoStack();
        return { ok: true, bg: jobRes.bg, prevBg: jobRes.prevBg, chatLocked: Boolean(jobRes.chatLocked), bgUndoStack: stack };
    });

    api.sidepanel.handle('undo-bg', async () => {
        const stack = getBgUndoStack().slice();
        if (stack.length === 0) return { ok: false, error: 'Nothing to undo.' };
        const top = stack[0];
        // One that is gone must not block the ones before it.
        const file = top.prevBg ? isPathInsideDir(getBgDir(), top.prevBg) : null;
        if (!top.prevBg || (top.prevBg !== '__transparent.png' && !(file && fs.existsSync(file)))) {
            stack.shift();
            api.storage.set('bgUndoStack', stack);
            return { ok: false, error: `The background before${top.prevBg ? ` ("${top.prevBg}")` : ''} isn't there any more.`, bgUndoStack: stack };
        }
        const jobRes = await jobs.run({ kind: 'set-local-bg', file: top.prevBg });
        if (!jobRes?.ok) return { ok: false, error: jobRes?.error || 'Could not restore previous background.' };
        stack.shift();
        api.storage.set('bgUndoStack', stack);
        return { ok: true, bg: top.prevBg, chatLocked: Boolean(jobRes.chatLocked), bgUndoStack: stack };
    });

    api.sidepanel.handle('palette-from-samples', (opts = {}) => {
        const palette = themes.paletteFromRgbSamples(opts?.samples || []);
        const name = String(opts?.name || 'Matched Scene').trim().slice(0, 50) || 'Matched Scene';
        const norm = themes.normalizeTheme({
            name,
            badge: 'Matched',
            description: 'Colors matched automatically from a background image.',
            palette,
            style: { font: 'sans', frame: 'soft', ambient: 'none', radiusPx: 12 },
            triggers: { eras: [], locations: [], moods: [], keywords: [] },
        }, { forceCustom: true });
        if (!norm.ok) return { ok: false, error: norm.error };
        return { ok: true, palette: norm.theme.palette, theme: norm.theme };
    });

    api.sidepanel.handle('save-settings', (patch = {}) => {
        let needSync = false;
        if (patch.mode && VALID_MODES.has(patch.mode)) api.storage.set('mode', patch.mode);
        if (typeof patch.ambientEnabled === 'boolean') {
            api.storage.set('ambientEnabled', patch.ambientEnabled);
            needSync = true;
        }
        if (typeof patch.helpSeen === 'boolean') api.storage.set('helpSeen', patch.helpSeen);
        if (typeof patch.autoApplyLinkedBg === 'boolean') api.storage.set('autoApplyLinkedBg', patch.autoApplyLinkedBg);
        if (typeof patch.pinned === 'boolean') api.storage.set('pinned', patch.pinned);
        if (patch.style && VALID_STYLES.has(patch.style)) api.storage.set('style', patch.style);
        if (patch.rating && VALID_RATINGS.has(patch.rating)) api.storage.set('rating', patch.rating);
        if (Array.isArray(patch.sources)) {
            const valid = patch.sources.filter(id => Object.prototype.hasOwnProperty.call(sources.PROVIDERS, id));
            if (valid.length > 0) api.storage.set('sources', valid);
        }
        if (needSync) syncPages();
        return { ok: true, settings: getSettings() };
    });

    const unsubProfile = api.on('profile-switched', () => {
        lastDetection = null;
        lastBgList = [];
        api.sidepanel.send({ type: 'profile-switched' });
    });

    activeCleanup = () => {
        endPreview();
        if (api.pages.count() > 0) {
            try { api.pages.run('window.__stSceneAtmosphere?.stop?.()'); } catch {}
        }
        jobs.stop();
        unsubProfile?.();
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
    isPathInsideDir,
};
