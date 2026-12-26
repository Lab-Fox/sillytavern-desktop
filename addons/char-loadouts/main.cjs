'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const schema = require('./schema.cjs');
const resolver = require('./resolver.cjs');
const { buildSteps } = require('./steps.cjs');
const carry = require('./carry.cjs');
const { createPageJobs, NO_PAGE } = require('./jobs.cjs');

const MAX_ACTIVITY = 25;
let activeCleanup = null;

function activate(api) {
    if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
    }

    const jobs = createPageJobs(api, '__stCharLoadouts');
    let lastSnapshot = null;
    const handled = new Map(); // page -> the chat its rules were applied to
    const carriedOf = new Map(); // page -> what its rules changed (each tab has a theme, a persona and lorebooks of its own)
    const limit = map => { while (map.size > 20) map.delete(map.keys().next().value); };
    let queue = Promise.resolve(); // one loadout at a time
    const inTurn = fn => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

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

    // The last one is kept for a new start, per SillyTavern folder: another install
    // has other presets and themes. A tab that is new begins with it, as far as it
    // still is what the rules had set.
    const getCarried = snapshot => {
        const token = snapshot?.page || '';
        if (carriedOf.has(token)) return carriedOf.get(token);
        const saved = api.storage.get('carried', null);
        const slots = saved && saved.folder === (api.sillytavern.folder() || '') ? saved.slots || {} : {};
        const cur = snapshot?.current || {}, on = new Set((cur.lorebooks || []).map(b => b.toLowerCase()));
        const still = Object.entries(slots).filter(([slot, c]) => (slot === 'lorebooks'
            ? (c.on || []).every(b => on.has(b.toLowerCase())) && !(c.off || []).some(b => on.has(b.toLowerCase()))
            : c.set === cur[slot]));
        return Object.fromEntries(still);
    };
    const setCarried = (snapshot, slots) => {
        const token = snapshot?.page || '';
        carriedOf.delete(token);
        carriedOf.set(token, slots);
        limit(carriedOf);
        if (JSON.stringify(slots) !== JSON.stringify(api.storage.get('carried', null)?.slots)) api.storage.set('carried', { folder: api.sillytavern.folder() || '', slots });
    };

    const hasChat = s => Boolean(s?.avatar || s?.groupId || s?.chatId);
    const chatKey = s => `${s?.avatar || ''}|${s?.groupId || ''}|${s?.chatId || ''}`;

    const lookUp = (snapshot, rules = getRules()) => {
        const resolved = resolver.resolveLoadout(snapshot, rules);
        const { loadout, back, again } = hasChat(snapshot)
            ? carry.wantedLoadout(snapshot.current || {}, resolved.loadout, getCarried(snapshot))
            : { loadout: resolved.loadout, back: [], again: false };
        return { resolved, loadout, back, again };
    };

    // again: the profile is in use, but is to be loaded once more.
    const planFor = (current, loadout, again) => {
        const plan = resolver.computeApplyPlan(current || {}, loadout);
        if (again && !plan.actions.some(a => a.slot === 'profile')) {
            plan.actions.unshift({ slot: 'profile', from: current?.profile || '', to: loadout.profile });
            plan.changedCount++;
        }
        return plan;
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
        const { resolved, loadout, back, again } = lookUp(snapshot, rules);
        const plan = planFor(snapshot.current, loadout, again);
        return {
            ok: true,
            pageReady: true,
            snapshot,
            resolved,
            back,
            plan,
            rules,
            settings,
            activity,
        };
    };

    const refreshSnapshot = async () => {
        const res = await jobs.run({ kind: 'read-snapshot' });
        lastSnapshot = res?.ok && res.snapshot ? { ...res.snapshot, page: res.page } : null;
        return lastSnapshot;
    };

    const BUSY = 'SillyTavern is writing an answer.';
    // The profile first: it brings a preset of its own, so what is still to do
    // can only be said after it. All in the page the snapshot is from.
    const applyLoadout = async (snapshot, loadout, { quiet = [], again = false, later = false } = {}) => {
        const key = chatKey(snapshot);
        let state = snapshot;
        const applied = [], errors = [], gone = [];
        let stopped = '', css, held = false;
        for (const first of [true, false]) {
            const part = first ? { profile: loadout.profile } : { ...loadout, profile: null, ...(held ? { preset: null } : {}) };
            const steps = buildSteps(planFor(state.current, part, first && again).actions, quiet, loadout);
            if (!steps.length) continue;
            const res = await jobs.run({ kind: 'apply-steps', steps, key, first: !applied.length }, 60000, snapshot.page);
            applied.push(...(res.applied || []));
            errors.push(...(res.errors || [res.error || 'Failed to apply the loadout.']));
            gone.push(...(res.gone || []));
            css ??= res.css;
            held ||= Boolean(res.held);
            if (res.afterState) state = { ...res.afterState, page: snapshot.page };
            stopped = res.stopped || (res.errors ? '' : 'failed');
            if (stopped) break;
        }
        if (stopped === 'busy') errors.push(later ? `${BUSY} The rest is applied when it is done.` : `${BUSY} Try again when it is done.`);
        lastSnapshot = state;
        return { state, applied, errors, stopped, gone, css };
    };

    const note = (snapshot, res, trigger, matchedRuleNames = []) => {
        const entry = {
            id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            at: Date.now(),
            trigger,
            avatar: String(snapshot.avatar || ''),
            characterName: String(snapshot.characterName || snapshot.avatar || ''),
            chatId: String(snapshot.chatId || ''),
            previousState: snapshot.current || {},
            afterState: res.state.current || {},
            matchedRuleNames,
            applied: res.applied,
            errors: res.errors,
            hint: res.hint || '',
        };
        // The same rule with a name that is gone would fill the list, chat by chat.
        const top = getActivity()[0];
        const again = trigger === 'auto' && !res.applied.length && top && !top.applied?.length && JSON.stringify(top.errors) === JSON.stringify(res.errors);
        if (!again && (res.applied.length || res.errors.length)) pushActivity(entry);
    };

    // What the rules want in this chat, and what was there before where they want nothing.
    const applyRules = async (snapshot, trigger) => {
        const { resolved, loadout, back, again } = lookUp(snapshot);
        const before = getCarried(snapshot);
        const res = await applyLoadout(snapshot, loadout, { quiet: back, again, later: trigger === 'auto' });
        setCarried(snapshot, carry.settle(before, snapshot.current, res.state.current, resolved.loadout, res));
        // Nothing to go back to: said once, when it happens.
        if (!snapshot.current?.profile && res.state.current?.profile && resolved.loadout.profile) {
            res.hint = 'There was no connection profile before, so this connection stays on in other chats too. Save yours as a profile, then it can come back.';
        }
        note(snapshot, res, trigger, resolved.matchedRules.map(r => r.name));
        return res;
    };

    const tellPanel = snapshot => api.sidepanel.send({ type: 'state-updated', ...buildStatePayload(snapshot) });

    api.pages.handle('context-changed', async (page, snapshot, pageToken) => {
        if (!snapshot || typeof snapshot !== 'object' || !jobs.isMainServer(page?.url)) return { ok: false };
        const token = String(pageToken || '');
        const key = chatKey(snapshot);
        return await inTurn(async () => {
            snapshot.page = token;
            lastSnapshot = snapshot;
            const settings = getSettings();
            // Once per opened chat: a chat that only loads again keeps what was chosen by hand.
            const again = handled.get(token) === key;
            const waits = snapshot.isGenerating && !again;
            if (!waits) {
                handled.delete(token);
                handled.set(token, key);
                limit(handled);
            }
            if (again || waits || !settings.autoApply || settings.paused || !hasChat(snapshot)) {
                tellPanel(snapshot);
                return { ok: true, applied: false, skipped: true };
            }
            const res = await applyRules(snapshot, 'auto');
            if (res.stopped) handled.delete(token); // the page tells again: when the answer is done, or for the chat that is open now
            tellPanel(res.state);
            return { ok: res.errors.length === 0, applied: res.applied.length > 0, errors: res.errors };
        });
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

    const answer = res => ({ ...buildStatePayload(res.state), ok: res.errors.length === 0, applied: res.applied, errors: res.errors, message: res.hint || '' });

    api.sidepanel.handle('apply-now', () => inTurn(async () => {
        const snap = await refreshSnapshot();
        if (!snap) return { ok: false, error: NO_PAGE };
        const { loadout, again } = lookUp(snap);
        if (planFor(snap.current, loadout, again).changedCount === 0) {
            return { ...buildStatePayload(snap), applied: [], errors: [], message: 'Already matches active loadout.' };
        }
        return answer(await applyRules(snap, 'manual'));
    }));

    api.sidepanel.handle('revert-activity', (opts = {}) => inTurn(async () => {
        const entry = getActivity().find(a => a.id === String(opts?.activityId || ''));
        if (!entry) return { ok: false, error: 'Activity entry not found.' };
        const snap = await refreshSnapshot();
        if (!snap) return { ok: false, error: NO_PAGE };
        const { loadout, noWayBack } = resolver.buildRevertLoadout(entry.previousState, entry.afterState, snap.current);
        const hint = noWayBack.includes('profile') ? 'There was no connection profile before, so the connection stays as it is.' : '';
        if (resolver.computeApplyPlan(snap.current || {}, loadout).changedCount === 0) {
            return { ...buildStatePayload(snap), applied: [], errors: [], message: hint || 'Already at previous values.' };
        }
        const left = { ...getCarried(snap) };
        if (loadout.theme && left.theme?.before === loadout.theme && left.theme.css !== undefined) loadout.css = left.theme.css;
        const res = await applyLoadout(snap, loadout);
        // What is back is no longer a rule's: nothing to bring back later.
        const now = res.state.current || {};
        for (const slot of schema.SCALAR_SLOTS) if (loadout[slot] && now[slot] === loadout[slot]) delete left[slot];
        if (loadout.lorebooks.mode !== 'keep' && resolver.computeApplyPlan(now, { lorebooks: loadout.lorebooks }).changedCount === 0) delete left.lorebooks;
        setCarried(snap, left);
        res.hint = hint;
        note(snap, res, 'revert', [`Revert: ${entry.characterName}`]);
        return answer(res);
    }));

    api.sidepanel.handle('save-rule', (opts = {}) => {
        const rules = getRules();
        const raw = opts?.rule && typeof opts.rule === 'object' ? { ...opts.rule } : opts?.rule;
        // The editor sends its two lists as they were typed.
        const old = rules.find(r => r.id === raw?.id);
        if (typeof raw?.match?.tags === 'string') {
            raw.match = { ...raw.match, tags: schema.splitNames(raw.match.tags, [...(old?.match?.tags || []), ...(lastSnapshot?.options?.allTags || [])]) };
        }
        if (typeof raw?.loadout?.lorebooks?.names === 'string') {
            const names = schema.splitNames(raw.loadout.lorebooks.names, [...(old?.loadout.lorebooks.names || []), ...(lastSnapshot?.options?.lorebooks || [])]);
            raw.loadout = { ...raw.loadout, lorebooks: { ...raw.loadout.lorebooks, names } };
        }
        const norm = schema.normalizeRule(raw);
        if (!norm.ok) return { ok: false, error: norm.error };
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
        if (!snap) return { ok: false, error: NO_PAGE };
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
