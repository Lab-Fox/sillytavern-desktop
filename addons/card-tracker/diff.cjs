'use strict';

const TRACKED_FIELDS = [
    { key: 'name', label: 'Name', kind: 'text', topLevel: true },
    { key: 'description', label: 'Description', kind: 'text', topLevel: true },
    { key: 'personality', label: 'Personality', kind: 'text', topLevel: true },
    { key: 'scenario', label: 'Scenario', kind: 'text', topLevel: true },
    { key: 'first_mes', label: 'First Message', kind: 'text', topLevel: true },
    { key: 'mes_example', label: 'Example Dialogue', kind: 'text', topLevel: true },
    { key: 'creator_notes', label: 'Creator Notes', kind: 'text', topLevel: false },
    { key: 'system_prompt', label: 'System Prompt', kind: 'text', topLevel: false },
    { key: 'post_history_instructions', label: 'Post-History Instructions', kind: 'text', topLevel: false },
    { key: 'alternate_greetings', label: 'Alternate Greetings', kind: 'greetings', topLevel: false },
    { key: 'tags', label: 'Tags', kind: 'tags', topLevel: true },
    { key: 'character_book', label: 'Embedded Lorebook', kind: 'lorebook', topLevel: false },
    { key: 'avatar', label: 'Avatar Image', kind: 'avatar', topLevel: false },
];

const TRACKED_FIELD_MAP = new Map(TRACKED_FIELDS.map(f => [f.key, f]));

function asString(v) {
    return typeof v === 'string' ? v : (v == null ? '' : String(v));
}

function asStringArray(v) {
    if (!Array.isArray(v)) return [];
    return v.map(x => asString(x));
}

function normText(v) {
    return asString(v)
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .map(line => line.replace(/[ \t]+$/g, ''))
        .join('\n')
        .trimEnd();
}

function normTags(arr) {
    const seen = new Set();
    const out = [];
    for (const raw of asStringArray(arr)) {
        const clean = raw.trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        out.push(clean);
    }
    return out;
}

function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    const keys = Object.keys(value).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function normalizeChubNode(payload) {
    const node = payload && typeof payload === 'object' && payload.node && typeof payload.node === 'object'
        ? payload.node
        : (payload && typeof payload === 'object' ? payload : null);
    if (!node || typeof node !== 'object') {
        return { ok: false, error: 'Invalid Chub character payload.' };
    }

    const def = node.definition && typeof node.definition === 'object' ? node.definition : {};
    const fullPath = asString(node.fullPath || node.full_path || '').trim();
    const creatorFromPath = fullPath.includes('/') ? fullPath.split('/')[0] : '';

    // Exact Chub -> Tavern V2 mapping matching SillyTavern's content-manager.js
    const fields = {
        name: asString(def.name ?? node.name),
        description: asString(def.personality),
        personality: asString(def.tavern_personality),
        scenario: asString(def.scenario),
        first_mes: asString(def.first_message),
        mes_example: asString(def.example_dialogs),
        creator_notes: asString(def.description),
        system_prompt: asString(def.system_prompt),
        post_history_instructions: asString(def.post_history_instructions),
        alternate_greetings: asStringArray(def.alternate_greetings),
        tags: asStringArray(node.topics),
        creator: asString(creatorFromPath || node.creator || ''),
        character_version: asString(node.version || ''),
        character_book: def.embedded_lorebook && typeof def.embedded_lorebook === 'object'
            ? JSON.parse(JSON.stringify(def.embedded_lorebook))
            : null,
        extensions: def.extensions && typeof def.extensions === 'object'
            ? JSON.parse(JSON.stringify(def.extensions))
            : {},
    };

    const avatarUrl = asString(node.max_res_url || node.avatar_url || node.primaryFormatUrl || '').trim();
    const remoteMeta = {
        id: node.id ?? null,
        fullPath,
        lastActivityAt: asString(node.lastActivityAt || node.last_activity_at || ''),
        createdAt: asString(node.createdAt || node.created_at || ''),
        starCount: Number.isFinite(Number(node.starCount)) ? Number(node.starCount) : 0,
        nTokens: Number.isFinite(Number(node.nTokens)) ? Number(node.nTokens) : 0,
        avatarUrl,
        tagline: asString(node.tagline || ''),
    };

    return { ok: true, fields, remoteMeta };
}

function computeLineDiff(oldText, newText, opts = {}) {
    const maxLines = Math.max(10, Number(opts.maxLines) || 400);
    const context = Math.max(0, Number.isFinite(Number(opts.context)) ? Number(opts.context) : 2);
    const aNorm = normText(oldText);
    const bNorm = normText(newText);
    const charDelta = bNorm.length - aNorm.length;

    if (aNorm === bNorm) {
        return { added: 0, removed: 0, charDelta: 0, truncated: false, hunks: [] };
    }

    const aAll = aNorm === '' ? [] : aNorm.split('\n');
    const bAll = bNorm === '' ? [] : bNorm.split('\n');
    const truncated = aAll.length > maxLines || bAll.length > maxLines;
    const a = truncated ? aAll.slice(0, maxLines) : aAll;
    const b = truncated ? bAll.slice(0, maxLines) : bAll;

    // Classic LCS table (bounded by maxLines^2 so always fast)
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j]
                ? dp[i + 1][j + 1] + 1
                : (dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]);
        }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    let added = 0;
    let removed = 0;
    while (i < m && j < n) {
        if (a[i] === b[j]) {
            ops.push({ type: 'eq', line: a[i], oldLine: i + 1, newLine: j + 1 });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: 'del', line: a[i], oldLine: i + 1, newLine: null });
            removed++;
            i++;
        } else {
            ops.push({ type: 'add', line: b[j], oldLine: null, newLine: j + 1 });
            added++;
            j++;
        }
    }
    while (i < m) {
        ops.push({ type: 'del', line: a[i], oldLine: i + 1, newLine: null });
        removed++;
        i++;
    }
    while (j < n) {
        ops.push({ type: 'add', line: b[j], oldLine: null, newLine: j + 1 });
        added++;
        j++;
    }

    // Build compact hunks with surrounding context lines
    const changedIdx = [];
    for (let k = 0; k < ops.length; k++) {
        if (ops[k].type !== 'eq') changedIdx.push(k);
    }

    const hunks = [];
    if (changedIdx.length > 0) {
        let start = Math.max(0, changedIdx[0] - context);
        let end = Math.min(ops.length - 1, changedIdx[0] + context);
        for (let c = 1; c < changedIdx.length; c++) {
            const nextStart = Math.max(0, changedIdx[c] - context);
            const nextEnd = Math.min(ops.length - 1, changedIdx[c] + context);
            if (nextStart <= end + 1) {
                end = Math.max(end, nextEnd);
            } else {
                hunks.push(ops.slice(start, end + 1));
                start = nextStart;
                end = nextEnd;
            }
        }
        hunks.push(ops.slice(start, end + 1));
    }

    return { added, removed, charDelta, truncated, hunks };
}

function summarizeLorebook(book) {
    if (!book || typeof book !== 'object') {
        return { present: false, entryCount: 0, hash: 'none' };
    }
    const entries = Array.isArray(book.entries)
        ? book.entries
        : (book.entries && typeof book.entries === 'object' ? Object.values(book.entries) : []);
    return {
        present: true,
        entryCount: entries.length,
        hash: stableStringify(book),
    };
}

function diffCard(localFields, remoteFields, opts = {}) {
    const pinnedSet = new Set(Array.isArray(opts.pinnedFields) ? opts.pinnedFields : []);
    const avatarChanged = Boolean(opts.avatarChanged);
    const local = localFields && typeof localFields === 'object' ? localFields : {};
    const remote = remoteFields && typeof remoteFields === 'object' ? remoteFields : {};

    const changedFields = [];
    const unchangedFields = [];
    let pinnedChangedCount = 0;

    for (const meta of TRACKED_FIELDS) {
        const pinned = pinnedSet.has(meta.key);

        if (meta.kind === 'avatar') {
            if (avatarChanged) {
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned && false, // Avatar update is always explicit opt-in
                    summary: 'Remote avatar image differs',
                });
            } else {
                unchangedFields.push(meta.key);
            }
            continue;
        }

        if (meta.kind === 'text') {
            const oldVal = normText(local[meta.key]);
            const newVal = normText(remote[meta.key]);
            if (oldVal !== newVal) {
                const diff = computeLineDiff(oldVal, newVal, opts);
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned,
                    added: diff.added,
                    removed: diff.removed,
                    charDelta: diff.charDelta,
                    truncated: diff.truncated,
                    hunks: diff.hunks,
                    oldPreview: oldVal.slice(0, 240),
                    newPreview: newVal.slice(0, 240),
                });
            } else {
                unchangedFields.push(meta.key);
            }
            continue;
        }

        if (meta.kind === 'tags') {
            const oldTags = normTags(local.tags);
            const newTags = normTags(remote.tags);
            const oldSet = new Set(oldTags.map(t => t.toLowerCase()));
            const newSet = new Set(newTags.map(t => t.toLowerCase()));
            const addedTags = newTags.filter(t => !oldSet.has(t.toLowerCase()));
            const removedTags = oldTags.filter(t => !newSet.has(t.toLowerCase()));
            if (addedTags.length > 0 || removedTags.length > 0) {
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned,
                    added: addedTags.length,
                    removed: removedTags.length,
                    addedTags,
                    removedTags,
                    oldCount: oldTags.length,
                    newCount: newTags.length,
                });
            } else {
                unchangedFields.push(meta.key);
            }
            continue;
        }

        if (meta.kind === 'greetings') {
            const oldG = asStringArray(local.alternate_greetings).map(normText);
            const newG = asStringArray(remote.alternate_greetings).map(normText);
            const same = oldG.length === newG.length && oldG.every((g, idx) => g === newG[idx]);
            if (!same) {
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned,
                    oldCount: oldG.length,
                    newCount: newG.length,
                    added: Math.max(0, newG.length - oldG.length),
                    removed: Math.max(0, oldG.length - newG.length),
                    summary: `${oldG.length} → ${newG.length} alternate greeting${newG.length === 1 ? '' : 's'}`,
                });
            } else {
                unchangedFields.push(meta.key);
            }
            continue;
        }

        if (meta.kind === 'lorebook') {
            const oldBook = summarizeLorebook(local.character_book);
            const newBook = summarizeLorebook(remote.character_book);
            if (oldBook.hash !== newBook.hash) {
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned,
                    oldCount: oldBook.entryCount,
                    newCount: newBook.entryCount,
                    summary: `${oldBook.entryCount} → ${newBook.entryCount} lorebook entr${newBook.entryCount === 1 ? 'y' : 'ies'}`,
                });
            } else {
                unchangedFields.push(meta.key);
            }
        }
    }

    return {
        hasUpdates: changedFields.length > 0,
        changedFields,
        unchangedFields,
        stats: {
            changedCount: changedFields.length,
            pinnedChangedCount,
        },
    };
}

function cloneValue(v) {
    if (v === undefined) return '';
    if (v === null || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
}

function buildMergePayload(avatar, sourceFields, selectedFieldKeys) {
    const payload = { avatar: String(avatar || ''), data: {} };
    const fields = sourceFields && typeof sourceFields === 'object' ? sourceFields : {};
    const keys = Array.isArray(selectedFieldKeys) ? selectedFieldKeys : [];

    for (const key of keys) {
        const meta = TRACKED_FIELD_MAP.get(key);
        if (!meta || meta.kind === 'avatar') continue;

        let val;
        if (key === 'tags') {
            val = normTags(fields.tags);
        } else if (key === 'alternate_greetings') {
            val = asStringArray(fields.alternate_greetings);
        } else if (key === 'character_book') {
            val = fields.character_book ? cloneValue(fields.character_book) : null;
        } else {
            val = asString(fields[key]);
        }

        if (meta.topLevel) {
            payload[key] = cloneValue(val);
        }
        payload.data[key] = cloneValue(val);
    }

    return payload;
}

function buildUndoPayload(avatar, localFields, selectedFieldKeys) {
    return buildMergePayload(avatar, localFields, selectedFieldKeys);
}

module.exports = {
    TRACKED_FIELDS,
    normalizeChubNode,
    computeLineDiff,
    diffCard,
    buildMergePayload,
    buildUndoPayload,
};
