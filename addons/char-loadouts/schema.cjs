'use strict';

const crypto = require('crypto');

const EXPORT_FORMAT = 'st-char-loadouts-v1';
const SCOPES = ['default', 'tag', 'character', 'chat'];
const SCOPE_RANK = {
    default: 10,
    tag: 20,
    character: 30,
    chat: 40,
};
const LOREBOOK_MODES = ['keep', 'replace', 'add'];
const SLOTS = ['profile', 'preset', 'persona', 'lorebooks', 'theme'];
const SCALAR_SLOTS = ['profile', 'preset', 'persona', 'theme'];
const VALID_ID_RE = /^[a-z0-9_-]{3,64}$/i;

function cleanString(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    return s ? s : null;
}

function dedupeStrings(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of arr) {
        const clean = String(raw ?? '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
    }
    return out;
}

// "A, B" as names. A name with a comma in it stays whole when it is known.
function splitNames(text, known = []) {
    const whole = dedupeStrings(known).filter(n => n.includes(',')).sort((a, b) => b.length - a.length);
    const out = [];
    let rest = String(text ?? '').replace(/[\r\n]+/g, ',');
    while (rest) {
        rest = rest.replace(/^[\s,]+/, '');
        const hit = whole.find(n => rest.toLowerCase().startsWith(n.toLowerCase()) && /^\s*(?:,|$)/.test(rest.slice(n.length)));
        const end = hit ? hit.length : (rest.indexOf(',') + 1 || rest.length + 1) - 1;
        out.push(hit || rest.slice(0, end));
        rest = rest.slice(end);
    }
    return dedupeStrings(out);
}

function slugId(name) {
    const base = String(name || 'rule')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'rule';
    return `${base}_${crypto.randomBytes(3).toString('hex')}`;
}

function normalizeLoadout(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const lbRaw = src.lorebooks && typeof src.lorebooks === 'object' ? src.lorebooks : {};
    const modeRaw = String(lbRaw.mode || 'keep').toLowerCase();
    const mode = LOREBOOK_MODES.includes(modeRaw) ? modeRaw : 'keep';
    const names = mode === 'keep' ? [] : dedupeStrings(lbRaw.names);

    return {
        profile: cleanString(src.profile),
        preset: cleanString(src.preset),
        persona: cleanString(src.persona),
        theme: cleanString(src.theme),
        lorebooks: {
            mode,
            names,
        },
    };
}

function hasAnyLoadoutEffect(loadout) {
    if (!loadout || typeof loadout !== 'object') return false;
    for (const slot of SCALAR_SLOTS) {
        if (cleanString(loadout[slot])) return true;
    }
    if (loadout.lorebooks && loadout.lorebooks.mode && loadout.lorebooks.mode !== 'keep') {
        return true;
    }
    return false;
}

function normalizeMatch(scope, rawMatch) {
    const m = rawMatch && typeof rawMatch === 'object' ? rawMatch : {};
    if (scope === 'default') {
        return { ok: true, match: {} };
    }
    if (scope === 'character') {
        const avatar = cleanString(m.avatar);
        if (!avatar) return { ok: false, error: 'Character rule requires an avatar filename.' };
        return { ok: true, match: { avatar } };
    }
    if (scope === 'chat') {
        const avatar = cleanString(m.avatar);
        const chatId = cleanString(m.chatId);
        if (!avatar || !chatId) return { ok: false, error: 'Chat rule requires both avatar and chatId.' };
        return { ok: true, match: { avatar, chatId } };
    }
    if (scope === 'tag') {
        const tags = dedupeStrings(Array.isArray(m.tags) ? m.tags : (m.tag ? [m.tag] : []));
        if (tags.length === 0) return { ok: false, error: 'Tag rule requires at least one tag.' };
        return {
            ok: true,
            match: {
                tags,
                matchAll: Boolean(m.matchAll),
            },
        };
    }
    return { ok: false, error: `Unknown rule scope "${scope}".` };
}

function clampPriorityOffset(v) {
    const n = Math.trunc(Number(v));
    if (!Number.isFinite(n)) return 0;
    return Math.max(-50, Math.min(50, n));
}

function normalizeRule(raw, opts = {}) {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Rule must be an object.' };
    }
    const scope = String(raw.scope || '').trim().toLowerCase();
    if (!SCOPES.includes(scope)) {
        return { ok: false, error: `Invalid scope "${scope}". Expected one of: ${SCOPES.join(', ')}.` };
    }

    const matchRes = normalizeMatch(scope, raw.match);
    if (!matchRes.ok) return matchRes;

    const nameRaw = cleanString(raw.name);
    const defaultName = scope === 'default'
        ? 'Default Loadout'
        : (scope === 'tag'
            ? `Tag: ${matchRes.match.tags.join(', ')}`
            : (scope === 'character'
                ? matchRes.match.avatar.replace(/\.png$/i, '')
                : `${matchRes.match.avatar.replace(/\.png$/i, '')} (${matchRes.match.chatId})`));

    const name = (nameRaw || defaultName).slice(0, 80);
    const rawId = cleanString(raw.id);
    const id = rawId && VALID_ID_RE.test(rawId) && !opts.regenerateId ? rawId : slugId(name);
    const now = Date.now();
    const loadout = normalizeLoadout(raw.loadout);

    return {
        ok: true,
        rule: {
            id,
            name,
            enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
            scope,
            match: matchRes.match,
            priorityOffset: clampPriorityOffset(raw.priorityOffset),
            loadout,
            createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
            updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now,
        },
    };
}

function exportRulesJson(rules) {
    const clean = [];
    for (const r of Array.isArray(rules) ? rules : []) {
        const norm = normalizeRule(r);
        if (norm.ok) clean.push(norm.rule);
    }
    return JSON.stringify({
        format: EXPORT_FORMAT,
        exportedAt: new Date().toISOString(),
        rules: clean,
    }, null, 2);
}

function importRulesJson(jsonText) {
    let parsed;
    try {
        parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    } catch {
        return { ok: false, error: 'Invalid JSON.' };
    }
    if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Import payload must be an object.' };
    }
    if (parsed.format && parsed.format !== EXPORT_FORMAT) {
        return { ok: false, error: `Unsupported format "${parsed.format}".` };
    }
    const rawRules = Array.isArray(parsed.rules) ? parsed.rules : null;
    if (!rawRules) {
        return { ok: false, error: 'Import payload is missing a "rules" array.' };
    }

    const seenIds = new Set();
    const rules = [];
    let skipped = 0;
    for (const item of rawRules) {
        let norm = normalizeRule(item);
        if (!norm.ok) {
            skipped++;
            continue;
        }
        if (seenIds.has(norm.rule.id)) {
            norm = normalizeRule(item, { regenerateId: true });
        }
        seenIds.add(norm.rule.id);
        rules.push(norm.rule);
    }
    return { ok: true, rules, skipped };
}

module.exports = {
    EXPORT_FORMAT,
    SCOPES,
    SCOPE_RANK,
    LOREBOOK_MODES,
    SLOTS,
    SCALAR_SLOTS,
    cleanString,
    dedupeStrings,
    splitNames,
    normalizeLoadout,
    hasAnyLoadoutEffect,
    normalizeRule,
    exportRulesJson,
    importRulesJson,
};
