'use strict';

const { SCOPE_RANK, SCALAR_SLOTS, dedupeStrings, hasAnyLoadoutEffect } = require('./schema.cjs');

function collectContextTags(ctx) {
    const combined = [];
    if (Array.isArray(ctx?.stTags)) combined.push(...ctx.stTags);
    if (Array.isArray(ctx?.cardTags)) combined.push(...ctx.cardTags);
    if (Array.isArray(ctx?.tags)) combined.push(...ctx.tags);
    return dedupeStrings(combined);
}

function sameText(a, b) {
    return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
}

function ruleMatchesContext(rule, ctx) {
    if (!rule || !rule.enabled || !ctx || typeof ctx !== 'object') return false;
    const hasActiveContext = Boolean(ctx.avatar || ctx.chatId || collectContextTags(ctx).length > 0);
    if (rule.scope === 'default') {
        return hasActiveContext;
    }
    if (rule.scope === 'character') {
        if (!ctx.avatar || !rule.match?.avatar) return false;
        return sameText(rule.match.avatar, ctx.avatar);
    }
    if (rule.scope === 'chat') {
        if (!ctx.avatar || !ctx.chatId || !rule.match?.avatar || !rule.match?.chatId) return false;
        return sameText(rule.match.avatar, ctx.avatar) && String(rule.match.chatId) === String(ctx.chatId);
    }
    if (rule.scope === 'tag') {
        const ruleTags = Array.isArray(rule.match?.tags) ? rule.match.tags : [];
        if (ruleTags.length === 0) return false;
        const ctxTags = new Set(collectContextTags(ctx).map(t => t.toLowerCase()));
        if (ctxTags.size === 0) return false;
        return rule.match.matchAll
            ? ruleTags.every(t => ctxTags.has(t.toLowerCase()))
            : ruleTags.some(t => ctxTags.has(t.toLowerCase()));
    }
    return false;
}

function resolveLoadout(ctx, rules) {
    const indexed = (Array.isArray(rules) ? rules : [])
        .map((rule, idx) => ({ rule, idx }))
        .filter(({ rule }) => ruleMatchesContext(rule, ctx));

    indexed.sort((a, b) => {
        const rankDiff = (SCOPE_RANK[a.rule.scope] || 0) - (SCOPE_RANK[b.rule.scope] || 0);
        if (rankDiff !== 0) return rankDiff;
        const offDiff = (Number(a.rule.priorityOffset) || 0) - (Number(b.rule.priorityOffset) || 0);
        if (offDiff !== 0) return offDiff;
        return a.idx - b.idx;
    });

    const loadout = {
        profile: null,
        preset: null,
        persona: null,
        theme: null,
        lorebooks: { mode: 'keep', names: [] },
    };
    const sources = {
        profile: null,
        preset: null,
        persona: null,
        theme: null,
        lorebooks: [],
    };

    for (const { rule } of indexed) {
        const prov = { ruleId: rule.id, ruleName: rule.name, scope: rule.scope };
        const lo = rule.loadout || {};
        for (const slot of SCALAR_SLOTS) {
            if (lo[slot] !== null && lo[slot] !== undefined && String(lo[slot]).trim() !== '') {
                loadout[slot] = String(lo[slot]).trim();
                sources[slot] = prov;
            }
        }
        const lb = lo.lorebooks;
        if (lb && lb.mode === 'replace') {
            loadout.lorebooks = { mode: 'replace', names: dedupeStrings(lb.names) };
            sources.lorebooks = [{ ...prov, mode: 'replace' }];
        } else if (lb && lb.mode === 'add') {
            const nextNames = dedupeStrings([...loadout.lorebooks.names, ...(lb.names || [])]);
            const nextMode = loadout.lorebooks.mode === 'replace' ? 'replace' : 'add';
            loadout.lorebooks = { mode: nextMode, names: nextNames };
            sources.lorebooks.push({ ...prov, mode: 'add' });
        }
    }

    return {
        matchedRules: indexed.map(({ rule }) => ({
            id: rule.id,
            name: rule.name,
            scope: rule.scope,
            priorityOffset: rule.priorityOffset || 0,
        })),
        loadout,
        sources,
        hasEffect: hasAnyLoadoutEffect(loadout),
    };
}

function computeApplyPlan(currentState, resolvedLoadout) {
    const cur = currentState && typeof currentState === 'object' ? currentState : {};
    const target = resolvedLoadout && typeof resolvedLoadout === 'object' ? resolvedLoadout : {};
    const actions = [];
    const skippedSlots = [];

    for (const slot of SCALAR_SLOTS) {
        const to = target[slot] !== null && target[slot] !== undefined && String(target[slot]).trim() !== ''
            ? String(target[slot]).trim()
            : null;
        if (to === null) continue;
        const from = cur[slot] !== null && cur[slot] !== undefined ? String(cur[slot]).trim() : '';
        if (from === to) {
            skippedSlots.push(slot);
        } else {
            actions.push({ slot, from, to });
        }
    }

    const lb = target.lorebooks;
    if (lb && (lb.mode === 'replace' || lb.mode === 'add')) {
        const curBooks = dedupeStrings(cur.lorebooks);
        const targetBooks = dedupeStrings(lb.names);
        const curSet = new Set(curBooks.map(b => b.toLowerCase()));
        const targetSet = new Set(targetBooks.map(b => b.toLowerCase()));
        const add = targetBooks.filter(b => !curSet.has(b.toLowerCase()));
        const remove = lb.mode === 'replace' ? curBooks.filter(b => !targetSet.has(b.toLowerCase())) : [];
        if (add.length > 0 || remove.length > 0) {
            actions.push({
                slot: 'lorebooks',
                mode: lb.mode,
                from: curBooks,
                to: lb.mode === 'replace' ? targetBooks : dedupeStrings([...curBooks, ...add]),
                add,
                remove,
            });
        } else {
            skippedSlots.push('lorebooks');
        }
    }

    return {
        actions,
        changedCount: actions.length,
        skippedSlots,
    };
}

// Back to what was there before one entry of the list, only for what it changed.
function buildRevertLoadout(previousState, afterState, currentState) {
    const prev = previousState || {}, after = afterState || {};
    const revert = { profile: null, preset: null, persona: null, theme: null, lorebooks: { mode: 'keep', names: [] } };
    const noWayBack = [];
    for (const slot of SCALAR_SLOTS) {
        const was = String(prev[slot] ?? '').trim();
        // A profile that goes back brings its own preset.
        if (was === String(after[slot] ?? '').trim() && !(slot === 'preset' && revert.profile && was)) continue;
        if (was) {
            revert[slot] = was;
            if (slot === 'persona' && prev.personaId) revert.personaId = prev.personaId;
        }
        else noWayBack.push(slot);
    }
    const lower = list => new Set(dedupeStrings(list).map(b => b.toLowerCase()));
    const before = lower(prev.lorebooks), then = lower(after.lorebooks);
    const on = dedupeStrings(after.lorebooks).filter(b => !before.has(b.toLowerCase()));
    const off = dedupeStrings(prev.lorebooks).filter(b => !then.has(b.toLowerCase()));
    if (on.length || off.length) {
        const drop = lower(on);
        revert.lorebooks = { mode: 'replace', names: dedupeStrings([...dedupeStrings(currentState?.lorebooks).filter(b => !drop.has(b.toLowerCase())), ...off]) };
    }
    return { loadout: revert, noWayBack };
}

module.exports = {
    collectContextTags,
    ruleMatchesContext,
    resolveLoadout,
    computeApplyPlan,
    buildRevertLoadout,
};
