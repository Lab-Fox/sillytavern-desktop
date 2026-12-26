'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const schema = require('./schema.cjs');
const resolver = require('./resolver.cjs');
const commands = require('./commands.cjs');

const MAX_ACTIVITY = 25;
let activeCleanup = null;

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const pendingJobs = new Map();
    let lastSnapshot = null;
    let lastAutoKey = '';
    let lastAutoAt = 0;

    const getRules = () => {
        const raw = api.storage.get('rules', []);
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (const r of raw) {
            const norm = schema.normalizeRule(r);
            if (norm.ok) out.push(norm.rule);
        }
        return out;
    };

    const setRules = rules => {
        api.storage.set('rules', rules);
        lastAutoKey = '';
    };

    const getSettings = () => ({
        autoApply: Boolean(api.storage.get('autoApply', true)),
        paused: Boolean(api.storage.get('paused', false)),
    });

    const getActivity = () => {
        const raw = api.storage.get('activity', []);
        return Array.isArray(raw) ? raw : [];
    };

    const pushActivity = entry => {
        const list = getActivity().slice();
        list.unshift(entry);
        if (list.length > MAX_ACTIVITY) list.length = MAX_ACTIVITY;
        api.storage.set('activity', list);
        return list;
    };

    const runPageJob = (payload, timeoutMs = 20000) => {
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
                api.pages.run(`window.__stCharLoadouts?.runJob(${JSON.stringify(jobId)})`);
            } catch (err) {
                clearTimeout(timer);
                pendingJobs.delete(jobId);
                resolve({ ok: false, error: err?.message || String(err) });
            }
        });
    };

    const buildStatePayload = snapshot => {
        const rules = getRules();
        const settings = getSettings();
        const activity = getActivity();
        if (!snapshot) {
            return {
                ok: true,
                pageReady: false,
                snapshot: null,
                resolved: null,
                plan: null,
                rules,
                settings,
                activity,
            };
        }
        const resolved = resolver.resolveLoadout(snapshot, rules);
        const plan = resolver.computeApplyPlan(snapshot.current || {}, resolved.loadout);
        return {
            ok: true,
            pageReady: true,
            snapshot,
            resolved,
            plan,
            rules,
            settings,
            activity,
        };
    };

    const refreshSnapshot = async () => {
        const res = await runPageJob({ kind: 'read-snapshot' });
        if (res?.ok && res.snapshot) {
            lastSnapshot = res.snapshot;
            return res.snapshot;
        }
        return lastSnapshot;
    };

    const executePlan = async (snapshot, actions, trigger, matchedRuleNames = []) => {
        const cmds = commands.buildSlashCommands(actions);
        if (cmds.length === 0) {
            return { ok: true, applied: [], errors: [], entry: null, afterState: snapshot };
        }
        const previousState = snapshot?.current ? JSON.parse(JSON.stringify(snapshot.current)) : {};
        const execRes = await runPageJob({ kind: 'execute-commands', commands: cmds }, 30000);
        const afterState = execRes?.afterState || snapshot;
        if (afterState) lastSnapshot = afterState;

        const entry = {
            id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            at: Date.now(),
            trigger,
            avatar: String(snapshot?.avatar || ''),
            characterName: String(snapshot?.characterName || snapshot?.avatar || ''),
            chatId: String(snapshot?.chatId || ''),
            appliedActions: JSON.parse(JSON.stringify(actions)),
            previousState,
            matchedRuleNames,
            applied: Array.isArray(execRes?.applied) ? execRes.applied : [],
            errors: Array.isArray(execRes?.errors) ? execRes.errors : (execRes?.ok ? [] : [execRes?.error || 'Failed to apply loadout.']),
        };
        const activity = pushActivity(entry);
        return {
            ok: Boolean(execRes?.ok),
            applied: entry.applied,
            errors: entry.errors,
            entry,
            activity,
            afterState,
        };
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

    api.pages.handle('context-changed', async (_page, snapshot) => {
        if (!snapshot || typeof snapshot !== 'object') return { ok: false };
        lastSnapshot = snapshot;
        const settings = getSettings();
        const rules = getRules();
        const resolved = resolver.resolveLoadout(snapshot, rules);
        const plan = resolver.computeApplyPlan(snapshot.current || {}, resolved.loadout);

        const autoKey = `${snapshot.avatar || ''}|${snapshot.chatId || ''}`;
        const now = Date.now();
        const deduped = autoKey === lastAutoKey && (now - lastAutoAt) < 1500;

        if (!settings.autoApply || settings.paused || snapshot.isGenerating || deduped || plan.changedCount === 0) {
            api.sidepanel.send({ type: 'state-updated', ...buildStatePayload(snapshot) });
            return { ok: true, applied: false, skipped: true };
        }

        lastAutoKey = autoKey;
        lastAutoAt = now;
        const ruleNames = resolved.matchedRules.map(r => r.name);
        const execRes = await executePlan(snapshot, plan.actions, 'auto', ruleNames);
        api.sidepanel.send({ type: 'state-updated', ...buildStatePayload(execRes.afterState) });
        return { ok: execRes.ok, applied: execRes.applied.length > 0, errors: execRes.errors };
    });

    // Inject page script
    try {
        const pageCode = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
        api.pages.addScript(pageCode);
    } catch (err) {
        api.log(`Failed to load page.js: ${err.message}`);
    }

    // Window Extensions menu quick pause/resume toggle
    api.menu.add({
        label: 'Auto-Loadouts: pause / resume auto-apply',
        click: () => {
            const next = !getSettings().paused;
            api.storage.set('paused', next);
            api.sidepanel.send({ type: 'state-updated', ...buildStatePayload(lastSnapshot) });
        },
    });

    // Sidepanel IPC handlers
    api.sidepanel.handle('init', async () => {
        const snap = await refreshSnapshot();
        return buildStatePayload(snap);
    });

    api.sidepanel.handle('refresh', async () => {
        const snap = await refreshSnapshot();
        return buildStatePayload(snap);
    });

    api.sidepanel.handle('apply-now', async () => {
        const snap = await refreshSnapshot();
        if (!snap) return { ok: false, error: 'Open SillyTavern first.' };
        const rules = getRules();
        const resolved = resolver.resolveLoadout(snap, rules);
        const plan = resolver.computeApplyPlan(snap.current || {}, resolved.loadout);
        if (plan.changedCount === 0) {
            return { ...buildStatePayload(snap), applied: [], errors: [], message: 'Already matches active loadout.' };
        }
        const execRes = await executePlan(snap, plan.actions, 'manual', resolved.matchedRules.map(r => r.name));
        return {
            ...buildStatePayload(execRes.afterState),
            ok: execRes.ok,
            applied: execRes.applied,
            errors: execRes.errors,
        };
    });

    api.sidepanel.handle('revert-activity', async (opts = {}) => {
        const id = String(opts?.activityId || '');
        const entry = getActivity().find(a => a.id === id);
        if (!entry) return { ok: false, error: 'Activity entry not found.' };
        const snap = await refreshSnapshot();
        if (!snap) return { ok: false, error: 'Open SillyTavern first.' };
        const revertLoadout = resolver.buildRevertLoadout(entry.previousState || {}, entry.appliedActions || []);
        const plan = resolver.computeApplyPlan(snap.current || {}, revertLoadout);
        if (plan.changedCount === 0) {
            return { ...buildStatePayload(snap), applied: [], errors: [], message: 'Already at previous values.' };
        }
        const execRes = await executePlan(snap, plan.actions, 'revert', [`Revert: ${entry.characterName}`]);
        return {
            ...buildStatePayload(execRes.afterState),
            ok: execRes.ok,
            applied: execRes.applied,
            errors: execRes.errors,
        };
    });

    api.sidepanel.handle('save-rule', (opts = {}) => {
        const norm = schema.normalizeRule(opts?.rule);
        if (!norm.ok) return { ok: false, error: norm.error };
        const rules = getRules();
        const idx = rules.findIndex(r => r.id === norm.rule.id);
        norm.rule.updatedAt = Date.now();
        if (idx >= 0) {
            norm.rule.createdAt = rules[idx].createdAt;
            rules[idx] = norm.rule;
        } else {
            rules.push(norm.rule);
        }
        setRules(rules);
        return { ...buildStatePayload(lastSnapshot), savedRule: norm.rule };
    });

    api.sidepanel.handle('delete-rule', (opts = {}) => {
        const id = String(opts?.id || '');
        const rules = getRules().filter(r => r.id !== id);
        setRules(rules);
        return buildStatePayload(lastSnapshot);
    });

    api.sidepanel.handle('toggle-rule', (opts = {}) => {
        const id = String(opts?.id || '');
        const rules = getRules().map(r => r.id === id ? { ...r, enabled: Boolean(opts?.enabled), updatedAt: Date.now() } : r);
        setRules(rules);
        return buildStatePayload(lastSnapshot);
    });

    api.sidepanel.handle('capture-rule', async (opts = {}) => {
        const snap = await refreshSnapshot();
        if (!snap) return { ok: false, error: 'Open SillyTavern first.' };
        const scope = String(opts?.scope || 'character').toLowerCase();
        let match = {};
        if (scope === 'character') match = { avatar: snap.avatar };
        else if (scope === 'chat') match = { avatar: snap.avatar, chatId: snap.chatId };
        else if (scope === 'tag') {
            const tags = Array.isArray(opts?.tags) && opts.tags.length > 0
                ? opts.tags
                : [...(snap.stTags || []), ...(snap.cardTags || [])].slice(0, 1);
            match = { tags, matchAll: Boolean(opts?.matchAll) };
        }
        const slots = Array.isArray(opts?.slots) && opts.slots.length > 0
            ? new Set(opts.slots)
            : new Set(schema.SLOTS);
        const cur = snap.current || {};
        const loadout = {
            profile: slots.has('profile') ? (cur.profile || null) : null,
            preset: slots.has('preset') ? (cur.preset || null) : null,
            persona: slots.has('persona') ? (cur.persona || null) : null,
            theme: slots.has('theme') ? (cur.theme || null) : null,
            lorebooks: slots.has('lorebooks')
                ? { mode: 'replace', names: Array.isArray(cur.lorebooks) ? cur.lorebooks : [] }
                : { mode: 'keep', names: [] },
        };

        const norm = schema.normalizeRule({
            name: opts?.name || undefined,
            scope,
            match,
            loadout,
        });
        if (!norm.ok) return { ok: false, error: norm.error };

        const rules = getRules();
        rules.push(norm.rule);
        setRules(rules);
        return { ...buildStatePayload(snap), savedRule: norm.rule };
    });

    api.sidepanel.handle('export-rules', () => ({
        ok: true,
        json: schema.exportRulesJson(getRules()),
    }));

    api.sidepanel.handle('import-rules', (opts = {}) => {
        const res = schema.importRulesJson(opts?.jsonText);
        if (!res.ok) return res;
        const next = opts?.merge ? [...getRules(), ...res.rules] : res.rules;
        setRules(next);
        return { ...buildStatePayload(lastSnapshot), importedCount: res.rules.length, skipped: res.skipped };
    });

    api.sidepanel.handle('save-settings', (patch = {}) => {
        if (typeof patch.autoApply === 'boolean') api.storage.set('autoApply', patch.autoApply);
        if (typeof patch.paused === 'boolean') api.storage.set('paused', patch.paused);
        return buildStatePayload(lastSnapshot);
    });

    activeCleanup = () => {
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
