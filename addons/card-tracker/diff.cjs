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

// SillyTavern takes characters out of a name that a file name can't have
// ("Re:Zero" is stored as "ReZero"; the package sanitize-filename).
const storedName = name => {
    const s = asString(name).replace(/[\/?<>\\:*|"]/g, '').replace(/[\x00-\x1f\x80-\x9f]/g, '').replace(/^\.+$/, '');
    return s.replace(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i, '').replace(/[. ]+$/, '');
};

const labelOf = key => TRACKED_FIELD_MAP.get(key)?.label || key;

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

    // The small picture gets a new date only with a new picture; the big one, a
    // card with its text in it, with every change of the text.
    const pictureUrl = asString(node.avatar_url || node.max_res_url || '').trim();
    const avatarUrl = asString(node.max_res_url || node.avatar_url || node.primaryFormatUrl || '').trim();
    const remoteMeta = {
        id: node.id ?? null,
        fullPath,
        lastActivityAt: asString(node.lastActivityAt || node.last_activity_at || ''),
        createdAt: asString(node.createdAt || node.created_at || ''),
        starCount: Number.isFinite(Number(node.starCount)) ? Number(node.starCount) : 0,
        nTokens: Number.isFinite(Number(node.nTokens)) ? Number(node.nTokens) : 0,
        avatarUrl,
        pictureUrl,
        pictureStamp: '',
        pictureAt: 0,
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
    // The same lines at the start and the end needn't be compared (a few stay, to show where it is).
    let head = 0, tail = 0;
    const shorter = Math.min(aAll.length, bAll.length);
    while (head < shorter && aAll[head] === bAll[head]) head++;
    while (tail < shorter - head && aAll[aAll.length - 1 - tail] === bAll[bAll.length - 1 - tail]) tail++;
    head = Math.max(0, head - context);
    tail = Math.max(0, tail - context);
    const aMid = aAll.slice(head, aAll.length - tail), bMid = bAll.slice(head, bAll.length - tail);
    const truncated = aMid.length > maxLines || bMid.length > maxLines;
    const a = truncated ? aMid.slice(0, maxLines) : aMid;
    const b = truncated ? bMid.slice(0, maxLines) : bMid;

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
            ops.push({ type: 'eq', line: a[i], oldLine: head + i + 1, newLine: head + j + 1 });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: 'del', line: a[i], oldLine: head + i + 1, newLine: null });
            removed++;
            i++;
        } else {
            ops.push({ type: 'add', line: b[j], oldLine: null, newLine: head + j + 1 });
            added++;
            j++;
        }
    }
    while (i < m) {
        ops.push({ type: 'del', line: a[i], oldLine: head + i + 1, newLine: null });
        removed++;
        i++;
    }
    while (j < n) {
        ops.push({ type: 'add', line: b[j], oldLine: null, newLine: head + j + 1 });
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

// SillyTavern writes a card's lorebook in its own way when it saves the card
// (more fields, ids, the World Info's name). Only what the AI gets is compared.
function bookEntries(book) {
    const entries = Array.isArray(book?.entries)
        ? book.entries
        : (book?.entries && typeof book.entries === 'object' ? Object.values(book.entries) : []);
    const list = v => asStringArray(typeof v === 'string' ? v.split(',') : v).map(s => s.trim()).filter(Boolean);
    return entries.filter(e => e && typeof e === 'object').map(e => {
        const keys = list(e.keys), second = list(e.secondary_keys), selective = Boolean(e.selective) && second.length > 0;
        const x = e.extensions && typeof e.extensions === 'object' ? e.extensions : {};
        const at = x.position ?? (e.position === 'before_char' ? 0 : 1);
        const chance = x.useProbability ?? true ? x.probability ?? 100 : 100;
        return stableStringify({
            keys,
            second: selective ? second : [],
            content: normText(e.content),
            on: Boolean(e.enabled), // as SillyTavern reads it
            always: Boolean(e.constant),
            order: Number(e.insertion_order ?? 100) || 0,
            at,
            // With the defaults of SillyTavern's convertCharacterBook().
            depth: at === 4 ? [x.depth ?? 4, x.role ?? 0] : null,
            outlet: x.outlet_name || '',
            chance: Number(chance),
            logic: selective ? x.selectiveLogic ?? 0 : 0,
            group: x.group ? [x.group, Boolean(x.group_override), x.group_weight ?? 100] : null,
            scan: [x.scan_depth ?? null, x.case_sensitive ?? null, x.match_whole_words ?? null, Boolean(x.use_group_scoring)],
            recursion: [Boolean(x.exclude_recursion), Boolean(x.prevent_recursion), x.delay_until_recursion || false],
            time: [x.sticky || 0, x.cooldown || 0, x.delay || 0],
            vectorized: Boolean(x.vectorized),
            also: ['persona_description', 'character_description', 'character_personality', 'character_depth_prompt', 'scenario', 'creator_notes'].filter(k => x[`match_${k}`]),
            triggers: asStringArray(x.triggers).slice().sort(),
            budget: Boolean(x.ignore_budget),
        });
    });
}

function diffBooks(oldBook, newBook) {
    const before = bookEntries(oldBook), after = bookEntries(newBook);
    const left = new Map();
    for (const e of before) left.set(e, (left.get(e) || 0) + 1);
    let same = 0;
    for (const e of after) if (left.get(e)) { left.set(e, left.get(e) - 1); same++; }
    return { oldCount: before.length, newCount: after.length, added: after.length - same, removed: before.length - same };
}

// Whether two values of a field are the same for the reader.
function sameValue(key, a, b) {
    if (key === 'character_book') { const d = diffBooks(a, b); return !d.added && !d.removed; }
    if (key === 'tags') return stableStringify(normTags(a).map(t => t.toLowerCase()).sort()) === stableStringify(normTags(b).map(t => t.toLowerCase()).sort());
    if (key === 'alternate_greetings') return stableStringify(asStringArray(a).map(normText)) === stableStringify(asStringArray(b).map(normText));
    if (normText(a) === normText(b)) return true;
    return key === 'name' && storedName(a) !== '' && storedName(a).trim() === storedName(b).trim();
}

function diffCard(localFields, remoteFields, opts = {}) {
    const pinnedSet = new Set(Array.isArray(opts.pinnedFields) ? opts.pinnedFields : []);
    const avatarChanged = Boolean(opts.avatarChanged);
    // The creator hasn't touched the card since it came here: what differs is the user's own.
    const mine = Boolean(opts.mine);
    const local = localFields && typeof localFields === 'object' ? localFields : {};
    const remote = remoteFields && typeof remoteFields === 'object' ? remoteFields : {};

    const changedFields = [];
    const unchangedFields = [];
    let pinnedChangedCount = 0;
    const world = opts.world || null; // { name, sharedWith }: the World Info this card's lorebook lives in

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
                    defaultSelected: false, // only when asked for
                    summary: 'New picture on Chub',
                });
            } else {
                unchangedFields.push(meta.key);
            }
            continue;
        }

        if (meta.kind === 'text') {
            const oldVal = normText(local[meta.key]);
            const newVal = normText(remote[meta.key]);
            if (!sameValue(meta.key, local[meta.key], remote[meta.key])) {
                const diff = computeLineDiff(oldVal, newVal, opts);
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned && newVal !== '', // text that is only here isn't thrown away unasked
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
                    defaultSelected: !pinned && newTags.length > 0,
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
                    defaultSelected: !pinned && newG.length > 0,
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
            const d = diffBooks(local.character_book, remote.character_book);
            // Chub doesn't give a lorebook: it is the user's own, or the creator only links to it. No update.
            if ((d.added || d.removed) && d.newCount > 0) {
                if (pinned) pinnedChangedCount++;
                changedFields.push({
                    key: meta.key,
                    label: meta.label,
                    kind: meta.kind,
                    pinned,
                    defaultSelected: !pinned && !world,
                    ...d,
                    summary: `${d.oldCount} → ${d.newCount} entr${d.newCount === 1 ? 'y' : 'ies'} (+${d.added} / -${d.removed})`,
                    note: world
                        ? `Replaces the lorebook "${world.name}" in World Info, with your own changes in it${world.sharedWith ? `. ${world.sharedWith} other card${world.sharedWith === 1 ? ' uses' : 's use'} it too` : ''}.`
                        : '',
                });
            } else {
                unchangedFields.push(meta.key);
            }
        }
    }

    const mergePlan = opts.mergePlan && typeof opts.mergePlan === 'object' ? opts.mergePlan : null;
    if (mergePlan && mergePlan.byKey) {
        // Attach 3-way merge classification and comparison values onto changedFields.
        const present = new Set(changedFields.map(f => f.key));
        for (const f of changedFields) {
            const p = mergePlan.byKey[f.key];
            if (!p) continue;
            f.status = p.status;
            f.defaultSelected = p.defaultSelected;
            f.defaultChoice = p.defaultChoice;
            f.ownEditBy = p.ownEditBy || null;
            if (p.baseValue !== undefined) f.baseValue = p.baseValue;
            if (p.yoursValue !== undefined) f.yoursValue = p.yoursValue;
            if (p.theirsValue !== undefined) f.theirsValue = p.theirsValue;
        }
        // Include any 'only-yours' or 'conflict' fields where local matched remote after a switch.
        for (const [k, p] of Object.entries(mergePlan.byKey)) {
            if (present.has(k)) continue;
            const meta = TRACKED_FIELD_MAP.get(k);
            if (!meta) continue;
            if (p.pinned) pinnedChangedCount++;
            const entry = {
                key: k,
                label: meta.label,
                kind: meta.kind,
                pinned: p.pinned,
                status: p.status,
                defaultSelected: p.defaultSelected,
                defaultChoice: p.defaultChoice,
                ownEditBy: p.ownEditBy || null,
            };
            if (p.baseValue !== undefined) entry.baseValue = p.baseValue;
            if (p.yoursValue !== undefined) entry.yoursValue = p.yoursValue;
            if (p.theirsValue !== undefined) entry.theirsValue = p.theirsValue;
            if (meta.kind === 'text') {
                const d = computeLineDiff(normText(p.yoursValue), normText(p.theirsValue), opts);
                entry.added = d.added;
                entry.removed = d.removed;
                entry.charDelta = d.charDelta;
                entry.truncated = d.truncated;
                entry.hunks = d.hunks;
            } else if (meta.kind === 'greetings') {
                const og = asStringArray(p.yoursValue).map(normText);
                const ng = asStringArray(p.theirsValue).map(normText);
                entry.oldCount = og.length;
                entry.newCount = ng.length;
                entry.added = Math.max(0, ng.length - og.length);
                entry.removed = Math.max(0, og.length - ng.length);
                entry.summary = `${og.length} → ${ng.length} alternate greeting${ng.length === 1 ? '' : 's'}`;
            } else if (meta.kind === 'tags') {
                const ot = normTags(p.yoursValue);
                const nt = normTags(p.theirsValue);
                const os = new Set(ot.map(t => t.toLowerCase()));
                const ns = new Set(nt.map(t => t.toLowerCase()));
                entry.addedTags = nt.filter(t => !os.has(t.toLowerCase()));
                entry.removedTags = ot.filter(t => !ns.has(t.toLowerCase()));
                entry.added = entry.addedTags.length;
                entry.removed = entry.removedTags.length;
            } else if (meta.kind === 'lorebook') {
                const db = diffBooks(p.yoursValue, p.theirsValue);
                Object.assign(entry, db);
                entry.summary = `${db.oldCount} → ${db.newCount} entr${db.newCount === 1 ? 'y' : 'ies'} (+${db.added} / -${db.removed})`;
            }
            changedFields.push(entry);
            const uIdx = unchangedFields.indexOf(k);
            if (uIdx >= 0) unchangedFields.splice(uIdx, 1);
        }
        return {
            mine,
            hasUpdates: Boolean(mergePlan.hasUpdates),
            changedFields,
            unchangedFields,
            stats: {
                changedCount: changedFields.length,
                pinnedChangedCount,
            },
        };
    }

    if (mine) for (const f of changedFields) if (f.kind !== 'avatar') f.defaultSelected = false;
    const own = mine ? changedFields.filter(f => f.kind !== 'avatar' && !f.pinned).length : 0;

    return {
        mine,
        hasUpdates: changedFields.length > pinnedChangedCount + own, // pinned: meant to be different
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

// SillyTavern merges what it gets into the card. This word deletes a key.
const UNSET = '__@@UNSET@@__';
const isMap = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// The value so that nothing of the current one stays behind after the merge.
function replacing(current, value) {
    if (!isMap(current) || !isMap(value)) return cloneValue(value);
    const out = {};
    for (const k of Object.keys(value)) out[k] = replacing(current[k], value[k]);
    for (const k of Object.keys(current)) if (!Object.hasOwn(value, k)) out[k] = UNSET;
    return out;
}

function buildMergePayload(avatar, sourceFields, selectedFieldKeys, currentFields = {}) {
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
            val = fields.character_book ? replacing(currentFields?.character_book, fields.character_book) : UNSET;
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

function buildUndoPayload(avatar, localFields, selectedFieldKeys, currentFields = {}) {
    return buildMergePayload(avatar, localFields, selectedFieldKeys, currentFields);
}

module.exports = {
    TRACKED_FIELDS,
    UNSET,
    normalizeChubNode,
    computeLineDiff,
    diffCard,
    sameValue,
    labelOf,
    buildMergePayload,
    buildUndoPayload,
};
