'use strict';

const fs = require('fs');
const path = require('path');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif']);
const SAFE_SAVE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const RESERVED_WIN_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function findBackgroundsDir(stRoot, userHandle) {
    if (!stRoot) return null;
    if (userHandle) {
        return path.join(stRoot, 'data', userHandle, 'backgrounds');
    }
    const dataDir = path.join(stRoot, 'data');
    const defaultDir = path.join(dataDir, 'default-user', 'backgrounds');
    if (fs.existsSync(defaultDir)) return defaultDir;
    if (!fs.existsSync(dataDir)) return null;

    let entries;
    try {
        entries = fs.readdirSync(dataDir, { withFileTypes: true });
    } catch {
        return null;
    }
    for (const d of entries) {
        if (!d.isDirectory() || d.name.startsWith('_')) continue;
        const candidate = path.join(dataDir, d.name, 'backgrounds');
        if (fs.existsSync(candidate)) return candidate;
    }
    return null;
}

function tokenizePath(relPath) {
    const clean = String(relPath || '').replace(/\.[^./\\]+$/, '');
    const spaced = clean
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[\/\\_.\-]+/g, ' ')
        .replace(/[^a-zA-Z0-9\s]+/g, ' ');
    const out = [];
    const seen = new Set();
    for (const raw of spaced.split(/\s+/)) {
        const tok = raw.trim().toLowerCase();
        if (tok.length < 2 || seen.has(tok)) continue;
        seen.add(tok);
        out.push(tok);
    }
    return out;
}

function listLocalBackgrounds(bgDir, opts = {}) {
    const maxDepth = opts.maxDepth ?? 3;
    const maxFiles = opts.maxFiles ?? 2000;
    if (!bgDir || !fs.existsSync(bgDir)) return [];

    const out = [];
    const walk = (dir, relBase, depth) => {
        if (out.length >= maxFiles || depth > maxDepth) return;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const d of entries) {
            if (out.length >= maxFiles) return;
            if (d.name.startsWith('.') || d.isSymbolicLink()) continue;
            const fullPath = path.join(dir, d.name);
            const relPosix = relBase ? `${relBase}/${d.name}` : d.name;
            if (d.isDirectory()) {
                walk(fullPath, relPosix, depth + 1);
            } else if (d.isFile()) {
                const ext = path.extname(d.name).toLowerCase();
                if (!IMAGE_EXTS.has(ext)) continue;
                let st;
                try {
                    st = fs.statSync(fullPath);
                } catch {
                    continue;
                }
                out.push({
                    file: d.name,
                    relPath: relPosix,
                    fullPath,
                    ext,
                    size: st.size,
                    mtimeMs: st.mtimeMs,
                    tokens: tokenizePath(relPosix),
                });
            }
        }
    };

    walk(bgDir, '', 0);
    out.sort((a, b) => a.relPath.localeCompare(b.relPath));
    return out;
}

function extractQueryTerms(sceneOrChips) {
    const terms = new Set();
    const skip = new Set(['scenery', 'no_humans', 'no humans', 'indoors', 'outdoors']);
    const pushText = raw => {
        for (const t of tokenizePath(String(raw || ''))) {
            if (!skip.has(t)) terms.add(t);
        }
    };

    if (!sceneOrChips) return [];
    if (typeof sceneOrChips === 'string') {
        pushText(sceneOrChips);
    } else if (Array.isArray(sceneOrChips)) {
        for (const item of sceneOrChips) {
            if (typeof item === 'string') pushText(item);
            else if (item && item.active !== false) {
                pushText(item.webTerm || item.label || item.booruTag || '');
            }
        }
    } else if (typeof sceneOrChips === 'object') {
        if (sceneOrChips.era) pushText(sceneOrChips.era);
        if (sceneOrChips.location) pushText(sceneOrChips.location);
        if (Array.isArray(sceneOrChips.moods)) {
            for (const m of sceneOrChips.moods) pushText(m);
        }
        if (Array.isArray(sceneOrChips.matchedKeywords)) {
            for (const kw of sceneOrChips.matchedKeywords) pushText(kw);
        }
        if (Array.isArray(sceneOrChips.sceneryChips)) {
            for (const c of sceneOrChips.sceneryChips) {
                if (c && c.active) pushText(c.webTerm || c.label || c.booruTag || '');
            }
        }
    }
    return Array.from(terms);
}

function matchLocalBackgrounds(bgList, sceneOrChips, opts = {}) {
    const limit = Math.max(1, opts.limit ?? 24);
    const list = Array.isArray(bgList) ? bgList : [];
    const terms = extractQueryTerms(sceneOrChips);

    if (terms.length === 0) {
        return { matched: [], others: list.slice(0, limit) };
    }

    const scored = [];
    const others = [];
    for (const bg of list) {
        const toks = Array.isArray(bg.tokens) ? bg.tokens : tokenizePath(bg.relPath || bg.file);
        const tokSet = new Set(toks);
        let score = 0;
        for (const term of terms) {
            if (tokSet.has(term)) {
                score += 3;
            } else if (toks.some(t => t.includes(term) || (t.length >= 4 && term.includes(t)))) {
                score += 1.2;
            }
        }
        if (score > 0) {
            scored.push({ ...bg, score: Number(score.toFixed(1)) });
        } else {
            others.push(bg);
        }
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.relPath.localeCompare(b.relPath);
    });

    return {
        matched: scored.slice(0, limit),
        others: others.slice(0, limit),
    };
}

// mark: a few characters made from the picture itself, so another picture found
// with the same words gets another name (SillyTavern overwrites a file that has it).
function safeBackgroundFilename(label, ext = '.jpg', mark = '') {
    const normExt = String(ext || '.jpg').toLowerCase();
    const finalExt = SAFE_SAVE_EXTS.has(normExt) ? (normExt === '.jpeg' ? '.jpg' : normExt) : '.jpg';
    let base = String(label || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
    if (!base || RESERVED_WIN_NAMES.test(base)) {
        base = 'scene-background';
    }
    return `${base}${mark ? `-${mark}` : ''}${finalExt}`;
}

module.exports = {
    IMAGE_EXTS,
    findBackgroundsDir,
    tokenizePath,
    listLocalBackgrounds,
    matchLocalBackgrounds,
    safeBackgroundFilename,
};
