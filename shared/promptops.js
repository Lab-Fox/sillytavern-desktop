// shared/promptops.js — pure Prompt Manager Pro helpers (Batch 17E).
// Used directly by Node unit tests (ESM) and injected into SillyTavern pages
// by pagekit.js as window.__stDesktopPromptOps.

const BUILTIN_MARKERS = new Set([
    'worldInfoBefore', 'worldInfoAfter', 'personaDescription',
    'charDescription', 'charPersonality', 'scenario',
    'dialogueExamples', 'chatHistory',
]);

const DIVIDER_RE = /^(?:={2,}|-{3,}|━{2,}|─{2,}|⭐─+|\[SECTION\b|###\s*---)/i;
const MACRO_RE = /\{\{[^{}]+\}\}/;

export function hasMacros(text) {
    return MACRO_RE.test(String(text ?? ''));
}

export function classifyPromptCategory(prompt) {
    if (!prompt || typeof prompt !== 'object') return 'Custom Prompts';
    if (prompt.marker || prompt.system_prompt) return 'System / Markers';
    const name = String(prompt.name || '').trim();
    if (Number(prompt.injection_position) === 1) return 'In-Chat @Depth';
    if (name.startsWith('[')) return '[Bracketed]';
    if (name.startsWith('<')) return '<XML Tags>';
    return 'Custom Prompts';
}

export function isDividerPrompt(prompt) {
    if (!prompt || typeof prompt !== 'object') return false;
    if (prompt.marker || prompt.system_prompt) return false;
    const name = String(prompt.name || '').trim();
    if (!name) return false;
    if (!DIVIDER_RE.test(name)) return false;
    const content = String(prompt.content ?? '').trim();
    return content.length === 0 || /^\{\{\/\/[\s\S]*\}\}$/.test(content);
}

// Builds auto-detected visual sections from divider-like prompts in order.
export function detectAutoSections(prompts, order) {
    const byId = new Map((prompts || []).filter(Boolean).map(p => [p.identifier, p]));
    const sections = [];
    let current = null;
    for (const entry of order || []) {
        if (!entry || !entry.identifier) continue;
        const p = byId.get(entry.identifier);
        if (!p) continue;
        if (isDividerPrompt(p)) {
            const cleanName = String(p.name || '')
                .replace(/^[=\-━─⭐\s]+/, '')
                .replace(/[=\-━─⭐\s]+$/, '')
                .trim() || String(p.name || 'Section').trim();
            current = {
                id: `auto:${p.identifier}`,
                name: cleanName.slice(0, 48),
                color: '#e18a24',
                collapsed: false,
                auto: true,
                dividerId: p.identifier,
                promptIds: [p.identifier],
            };
            sections.push(current);
        } else if (current) {
            current.promptIds.push(p.identifier);
        }
    }
    return sections.filter(s => s.promptIds.length >= 2);
}

// Moves all selectedIds contiguously to where draggedId currently sits in domOrderIds.
// Preserves the relative order of selectedIds from prevOrder.
export function reorderMultiMove(prevOrder, selectedIds, domOrderIds, draggedId) {
    if (!Array.isArray(prevOrder) || !prevOrder.length) return [];
    const selSet = new Set(selectedIds || []);
    if (selSet.size < 2 || !selSet.has(draggedId)) {
        // Single-item move: follow domOrderIds directly.
        const map = new Map(prevOrder.map(e => [e.identifier, e]));
        const out = [];
        for (const id of domOrderIds || []) {
            if (map.has(id)) { out.push(map.get(id)); map.delete(id); }
        }
        for (const rest of map.values()) out.push(rest);
        return out;
    }

    const byId = new Map(prevOrder.map(e => [e.identifier, e]));
    // Selected entries in their original relative order
    const block = prevOrder.filter(e => selSet.has(e.identifier));
    // Non-selected entries in the post-drag DOM order, finding insertion index of draggedId
    const domNonSel = [];
    let insertAt = -1;
    for (const id of domOrderIds || []) {
        if (id === draggedId) {
            insertAt = domNonSel.length;
            continue;
        }
        if (selSet.has(id)) continue;
        if (byId.has(id)) domNonSel.push(byId.get(id));
    }
    // Include any non-selected entries that were hidden/filtered out of DOM
    const seenNonSel = new Set(domNonSel.map(e => e.identifier));
    for (const e of prevOrder) {
        if (!selSet.has(e.identifier) && !seenNonSel.has(e.identifier)) domNonSel.push(e);
    }
    if (insertAt < 0) insertAt = domNonSel.length;
    return [
        ...domNonSel.slice(0, insertAt),
        ...block,
        ...domNonSel.slice(insertAt),
    ];
}

// Moves selectedIds as a contiguous block to a landmark in order.
export function movePromptsToLandmark(order, selectedIds, landmark) {
    if (!Array.isArray(order) || !order.length) return [];
    const selSet = new Set(selectedIds || []);
    const block = order.filter(e => selSet.has(e.identifier));
    if (!block.length) return order.slice();
    const rest = order.filter(e => !selSet.has(e.identifier));

    if (landmark === 'top') return [...block, ...rest];
    if (landmark === 'bottom') return [...rest, ...block];
    if (landmark === 'before:chatHistory') {
        const idx = rest.findIndex(e => e.identifier === 'chatHistory');
        if (idx < 0) return [...rest, ...block];
        return [...rest.slice(0, idx), ...block, ...rest.slice(idx)];
    }
    if (landmark === 'after:chatHistory') {
        const idx = rest.findIndex(e => e.identifier === 'chatHistory');
        if (idx < 0) return [...rest, ...block];
        return [...rest.slice(0, idx + 1), ...block, ...rest.slice(idx + 1)];
    }
    if (typeof landmark === 'string' && landmark.startsWith('after:')) {
        const targetId = landmark.slice(6);
        const idx = rest.findIndex(e => e.identifier === targetId);
        if (idx < 0) return [...rest, ...block];
        return [...rest.slice(0, idx + 1), ...block, ...rest.slice(idx + 1)];
    }
    return [...rest, ...block];
}

// Finds active global prompt_order array inside a preset object (character_id 100001).
export function getPresetOrderList(preset, dummyId = 100001) {
    if (!preset || typeof preset !== 'object') return [];
    if (!Array.isArray(preset.prompt_order)) preset.prompt_order = [];
    let bucket = preset.prompt_order.find(x => x && String(x.character_id) === String(dummyId));
    if (!bucket && preset.prompt_order.length) bucket = preset.prompt_order[0];
    if (!bucket) {
        bucket = { character_id: dummyId, order: [] };
        preset.prompt_order.push(bucket);
    }
    if (!Array.isArray(bucket.order)) bucket.order = [];
    return bucket.order;
}

function defaultMakeId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'pm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function uniquePromptName(baseName, existingNamesLower) {
    const clean = String(baseName || 'Migrated Prompt').trim() || 'Migrated Prompt';
    if (!existingNamesLower.has(clean.toLowerCase())) return clean;
    for (let n = 2; n < 500; n++) {
        const cand = `${clean} (${n})`;
        if (!existingNamesLower.has(cand.toLowerCase())) return cand;
    }
    return `${clean} (${Date.now().toString(36)})`;
}

// Pure cross-preset migration: copies sourcePrompts into a cloned targetPreset
// without mutating the input objects. Handles collisions cleanly.
export function migratePromptsToPreset(targetPreset, sourcePrompts, sourceOrderMap, opts = {}) {
    const position = opts.position || 'end'; // 'end' | 'start' | 'beforeChatHistory' | 'afterChatHistory' | 'afterId'
    const afterId = opts.afterId || null;
    const conflict = opts.conflict || 'rename'; // 'rename' | 'overwrite' | 'skip'
    const makeId = typeof opts.makeId === 'function' ? opts.makeId : defaultMakeId;

    const next = JSON.parse(JSON.stringify(targetPreset || {}));
    if (!Array.isArray(next.prompts)) next.prompts = [];
    const orderList = getPresetOrderList(next);

    const existingIds = new Set(next.prompts.map(p => p && p.identifier).filter(Boolean));
    const existingNames = new Set(next.prompts.map(p => String(p?.name || '').trim().toLowerCase()).filter(Boolean));

    const added = [];
    const overwritten = [];
    const skipped = [];
    const toInsertOrder = [];

    for (const raw of sourcePrompts || []) {
        if (!raw || typeof raw !== 'object') continue;
        const clone = JSON.parse(JSON.stringify(raw));
        const srcId = String(clone.identifier || '');
        const srcName = String(clone.name || '').trim();
        const enabled = sourceOrderMap && typeof sourceOrderMap === 'object'
            ? (sourceOrderMap instanceof Map ? sourceOrderMap.get(srcId) : sourceOrderMap[srcId]) !== false
            : clone.enabled !== false;

        const idMatch = next.prompts.find(p => p && p.identifier === srcId);
        const nameMatch = srcName ? next.prompts.find(p => p && String(p.name || '').trim().toLowerCase() === srcName.toLowerCase()) : null;
        const colliding = idMatch || nameMatch;

        if (colliding) {
            if (conflict === 'skip') {
                skipped.push({ identifier: srcId, name: srcName });
                continue;
            }
            if (conflict === 'overwrite' && !colliding.marker && !BUILTIN_MARKERS.has(colliding.identifier)) {
                const keepId = colliding.identifier;
                Object.assign(colliding, clone, { identifier: keepId, system_prompt: !!colliding.system_prompt, marker: false });
                const oe = orderList.find(o => o && o.identifier === keepId);
                if (oe) oe.enabled = enabled;
                else toInsertOrder.push({ identifier: keepId, enabled });
                overwritten.push({ identifier: keepId, name: colliding.name, from: srcId });
                continue;
            }
            // Rename / keep both (also used if user asked to overwrite a built-in marker)
            let newId = makeId();
            while (existingIds.has(newId)) newId = makeId();
            const newName = uniquePromptName(srcName, existingNames);
            clone.identifier = newId;
            clone.name = newName;
            clone.system_prompt = false;
            clone.marker = false;
            existingIds.add(newId);
            existingNames.add(newName.toLowerCase());
            next.prompts.push(clone);
            toInsertOrder.push({ identifier: newId, enabled });
            added.push({ identifier: newId, name: newName, renamedFrom: srcName, from: srcId });
            continue;
        }

        // No collision
        let finalId = srcId || makeId();
        while (existingIds.has(finalId)) finalId = makeId();
        clone.identifier = finalId;
        if (BUILTIN_MARKERS.has(finalId)) {
            clone.system_prompt = false;
            clone.marker = false;
            finalId = makeId();
            clone.identifier = finalId;
        }
        existingIds.add(finalId);
        if (srcName) existingNames.add(srcName.toLowerCase());
        next.prompts.push(clone);
        toInsertOrder.push({ identifier: finalId, enabled });
        added.push({ identifier: finalId, name: clone.name, from: srcId });
    }

    if (toInsertOrder.length) {
        let idx = orderList.length;
        if (position === 'start') idx = 0;
        else if (position === 'beforeChatHistory') {
            const ch = orderList.findIndex(o => o && o.identifier === 'chatHistory');
            idx = ch >= 0 ? ch : orderList.length;
        } else if (position === 'afterChatHistory') {
            const ch = orderList.findIndex(o => o && o.identifier === 'chatHistory');
            idx = ch >= 0 ? ch + 1 : orderList.length;
        } else if (position === 'afterId' && afterId) {
            const a = orderList.findIndex(o => o && o.identifier === afterId);
            idx = a >= 0 ? a + 1 : orderList.length;
        }
        orderList.splice(idx, 0, ...toInsertOrder);
    }

    return { preset: next, added, overwritten, skipped };
}

export function detectCollisions(targetPreset, sourcePrompts) {
    if (!targetPreset || !Array.isArray(targetPreset.prompts)) return [];
    const ids = new Set(targetPreset.prompts.map(p => p && p.identifier).filter(Boolean));
    const names = new Set(targetPreset.prompts.map(p => String(p?.name || '').trim().toLowerCase()).filter(Boolean));
    const out = [];
    for (const p of sourcePrompts || []) {
        if (!p) continue;
        const nm = String(p.name || '').trim();
        if (ids.has(p.identifier) || (nm && names.has(nm.toLowerCase()))) {
            out.push({ identifier: p.identifier, name: nm });
        }
    }
    return out;
}
