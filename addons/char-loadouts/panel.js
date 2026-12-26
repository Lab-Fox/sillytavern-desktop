(function () {
    'use strict';

    const SLOT_META = [
        { key: 'profile', label: 'Connection Profile' },
        { key: 'preset', label: 'Preset' },
        { key: 'persona', label: 'Persona' },
        { key: 'lorebooks', label: 'Lorebooks' },
        { key: 'theme', label: 'ST Theme' },
    ];

    const $ = id => document.getElementById(id);
    const el = {
        btnPause: $('btnPause'),
        btnRefresh: $('btnRefresh'),
        noticeBar: $('noticeBar'),
        tabActive: $('tabActive'),
        tabRules: $('tabRules'),
        tabActivity: $('tabActivity'),
        cntRules: $('cntRules'),
        cntActivity: $('cntActivity'),
        viewActive: $('viewActive'),
        viewRules: $('viewRules'),
        viewActivity: $('viewActivity'),
        activeCard: $('activeCard'),
        slotList: $('slotList'),
        btnApplyNow: $('btnApplyNow'),
        btnCaptureChar: $('btnCaptureChar'),
        btnCaptureDefault: $('btnCaptureDefault'),
        chkAutoApply: $('chkAutoApply'),
        btnNewRule: $('btnNewRule'),
        btnExport: $('btnExport'),
        btnImport: $('btnImport'),
        ruleFilter: $('ruleFilter'),
        ruleList: $('ruleList'),
        activityList: $('activityList'),
        ruleModal: $('ruleModal'),
        ruleModalTitle: $('ruleModalTitle'),
        btnRuleClose: $('btnRuleClose'),
        btnRuleCancel: $('btnRuleCancel'),
        btnRuleSave: $('btnRuleSave'),
        edName: $('edName'),
        edScope: $('edScope'),
        edOffset: $('edOffset'),
        matchCharGroup: $('matchCharGroup'),
        matchChatGroup: $('matchChatGroup'),
        matchTagGroup: $('matchTagGroup'),
        edAvatar: $('edAvatar'),
        edChatId: $('edChatId'),
        edTags: $('edTags'),
        edMatchAll: $('edMatchAll'),
        edProfile: $('edProfile'),
        edPreset: $('edPreset'),
        edPersona: $('edPersona'),
        edTheme: $('edTheme'),
        edLbMode: $('edLbMode'),
        edLbNames: $('edLbNames'),
        dlChars: $('dlChars'),
        dlTags: $('dlTags'),
        dlProfiles: $('dlProfiles'),
        dlPresets: $('dlPresets'),
        dlPersonas: $('dlPersonas'),
        dlThemes: $('dlThemes'),
        dlBooks: $('dlBooks'),
        jsonModal: $('jsonModal'),
        jsonModalTitle: $('jsonModalTitle'),
        btnJsonClose: $('btnJsonClose'),
        jsonArea: $('jsonArea'),
        jsonImportOpts: $('jsonImportOpts'),
        btnImportReplace: $('btnImportReplace'),
        btnImportMerge: $('btnImportMerge'),
    };

    const state = {
        tab: 'active',
        snapshot: null,
        resolved: null,
        plan: null,
        back: [], // slots no rule wants: they go back to what was there before
        rules: [],
        settings: { autoApply: true, paused: false },
        activity: [],
        editingId: null,
    };

    function makeEl(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function showNotice(text, kind = '') {
        if (!text) {
            el.noticeBar.hidden = true;
            el.noticeBar.textContent = '';
            return;
        }
        el.noticeBar.hidden = false;
        el.noticeBar.className = 'notice' + (kind ? ' ' + kind : '');
        el.noticeBar.textContent = text;
    }

    function applyState(res) {
        if (!res) return;
        state.snapshot = res.snapshot || null;
        state.resolved = res.resolved || null;
        state.plan = res.plan || null;
        state.back = res.back || [];
        state.rules = Array.isArray(res.rules) ? res.rules : state.rules;
        if (res.settings) state.settings = res.settings;
        state.activity = Array.isArray(res.activity) ? res.activity : state.activity;
        populateDatalists();
        render();
    }

    function fillDatalist(listEl, values) {
        listEl.textContent = '';
        for (const v of values || []) {
            const opt = document.createElement('option');
            opt.value = v;
            listEl.appendChild(opt);
        }
    }

    function populateDatalists() {
        const opts = state.snapshot?.options || {};
        fillDatalist(el.dlChars, (opts.characters || []).map(c => c.avatar));
        fillDatalist(el.dlTags, opts.allTags || []);
        fillDatalist(el.dlProfiles, opts.profiles || []);
        fillDatalist(el.dlPresets, opts.presets || []);
        fillDatalist(el.dlPersonas, opts.personas || []);
        fillDatalist(el.dlThemes, opts.themes || []);
        fillDatalist(el.dlBooks, opts.lorebooks || []);
    }

    function renderActiveTab() {
        el.activeCard.textContent = '';
        el.slotList.textContent = '';

        const snap = state.snapshot;
        if (!snap || (!snap.avatar && !snap.groupId && !snap.chatId)) {
            el.activeCard.appendChild(makeEl('div', 'char-name', 'No character chat open'));
            el.activeCard.appendChild(makeEl('div', 'sub', 'Open any character in SillyTavern to preview and apply loadouts.'));
            el.btnApplyNow.disabled = true;
            el.btnCaptureChar.disabled = true;
            el.btnCaptureDefault.disabled = !snap;
            return;
        }

        el.activeCard.appendChild(makeEl('div', 'char-name', snap.characterName || snap.avatar));
        el.activeCard.appendChild(makeEl('div', 'sub', [snap.avatar || 'Group', snap.chatId].filter(Boolean).join(' · ')));
        const allTags = [...(snap.stTags || []), ...(snap.cardTags || [])];
        if (allTags.length > 0) {
            const row = makeEl('div', 'tag-row');
            for (const t of allTags.slice(0, 12)) row.appendChild(makeEl('span', 'pill tag', t));
            el.activeCard.appendChild(row);
        }

        const cur = snap.current || {};
        const lo = state.resolved?.loadout || {};
        const sources = state.resolved?.sources || {};
        const pendingBySlot = new Map((state.plan?.actions || []).map(a => [a.slot, a]));

        for (const meta of SLOT_META) {
            const act = pendingBySlot.get(meta.key);
            const row = makeEl('div', 'slot-row' + (act ? ' pending' : ''));
            const top = makeEl('div', 'slot-top');
            top.appendChild(makeEl('span', 'slot-label', meta.label));

            if (meta.key === 'lorebooks') {
                const srcs = Array.isArray(sources.lorebooks) ? sources.lorebooks : [];
                if (srcs.length > 0) {
                    const last = srcs[srcs.length - 1];
                    top.appendChild(makeEl('span', `pill ${last.scope}`, `${last.scope}: ${last.ruleName}`));
                } else {
                    top.appendChild(makeEl('span', 'pill', act && state.back.includes('lorebooks') ? 'Back to before' : 'Keep'));
                }
            } else {
                const prov = sources[meta.key];
                if (prov) {
                    top.appendChild(makeEl('span', `pill ${prov.scope}`, `${prov.scope}: ${prov.ruleName}`));
                } else {
                    top.appendChild(makeEl('span', 'pill', act && state.back.includes(meta.key) ? 'Back to before' : 'Keep'));
                }
            }
            row.appendChild(top);

            if (meta.key === 'lorebooks') {
                const curText = (cur.lorebooks || []).length > 0 ? cur.lorebooks.join(', ') : '(none)';
                if (act) {
                    const parts = [];
                    if (act.add?.length) parts.push(`+${act.add.join(', ')}`);
                    if (act.remove?.length) parts.push(`-${act.remove.join(', ')}`);
                    row.appendChild(makeEl('div', 'slot-val', `${curText} → ${parts.join(' ')}`));
                } else if (lo.lorebooks?.mode && lo.lorebooks.mode !== 'keep') {
                    row.appendChild(makeEl('div', 'slot-val', `${curText} (matches)`));
                } else {
                    row.appendChild(makeEl('div', 'slot-val', curText));
                }
            } else {
                const curVal = cur[meta.key] || '(none)';
                if (act) {
                    row.appendChild(makeEl('div', 'slot-val', `${curVal} → ${act.to}`));
                } else if (lo[meta.key]) {
                    row.appendChild(makeEl('div', 'slot-val', `${curVal} (matches)`));
                } else {
                    row.appendChild(makeEl('div', 'slot-val', curVal));
                }
            }
            el.slotList.appendChild(row);
        }

        const pendingCount = state.plan?.changedCount || 0;
        el.btnApplyNow.disabled = pendingCount === 0;
        el.btnApplyNow.textContent = pendingCount > 0 ? `Apply Now (${pendingCount})` : 'Apply Now';
        el.btnCaptureChar.disabled = !snap.avatar;
        el.btnCaptureDefault.disabled = false;
    }

    function summarizeMatch(rule) {
        if (rule.scope === 'default') return 'All character chats';
        if (rule.scope === 'character') return rule.match?.avatar || '';
        if (rule.scope === 'chat') return `${rule.match?.avatar || ''} · ${rule.match?.chatId || ''}`;
        if (rule.scope === 'tag') {
            const tags = (rule.match?.tags || []).join(', ');
            return rule.match?.matchAll ? `ALL: ${tags}` : `ANY: ${tags}`;
        }
        return '';
    }

    function renderRulesTab() {
        el.chkAutoApply.checked = Boolean(state.settings.autoApply);
        el.ruleList.textContent = '';
        const q = el.ruleFilter.value.trim().toLowerCase();
        const list = state.rules.filter(r => {
            if (!q) return true;
            const hay = `${r.name} ${r.scope} ${summarizeMatch(r)}`.toLowerCase();
            return hay.includes(q);
        });

        if (list.length === 0) {
            el.ruleList.appendChild(makeEl('div', 'empty', 'No rules yet. Click "+ New Rule" or capture the active chat setup.'));
            return;
        }

        for (const r of list) {
            const item = makeEl('div', 'item');
            item.dataset.ruleId = r.id;
            const top = makeEl('div', 'item-top');
            const title = makeEl('div', 'item-title');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = Boolean(r.enabled);
            cb.addEventListener('change', async () => {
                const res = await window.desktopPanel.invoke('toggle-rule', { id: r.id, enabled: cb.checked });
                applyState(res);
            });
            title.appendChild(cb);
            title.appendChild(makeEl('span', '', r.name));
            top.appendChild(title);
            top.appendChild(makeEl('span', `pill ${r.scope}`, r.scope));
            item.appendChild(top);

            item.appendChild(makeEl('div', 'sub', summarizeMatch(r)));

            const slots = makeEl('div', 'tag-row');
            const lo = r.loadout || {};
            if (lo.profile) slots.appendChild(makeEl('span', 'pill', `Profile: ${lo.profile}`));
            if (lo.preset) slots.appendChild(makeEl('span', 'pill', `Preset: ${lo.preset}`));
            if (lo.persona) slots.appendChild(makeEl('span', 'pill', `Persona: ${lo.persona}`));
            if (lo.theme) slots.appendChild(makeEl('span', 'pill', `Theme: ${lo.theme}`));
            if (lo.lorebooks && lo.lorebooks.mode !== 'keep') {
                slots.appendChild(makeEl('span', 'pill', `Books (${lo.lorebooks.mode}): ${(lo.lorebooks.names || []).length}`));
            }
            item.appendChild(slots);

            const actions = makeEl('div', 'item-actions');
            const btnEdit = makeEl('button', 'sm', 'Edit');
            btnEdit.type = 'button';
            btnEdit.addEventListener('click', () => openRuleModal(r));
            const btnDel = makeEl('button', 'sm danger', 'Delete');
            btnDel.type = 'button';
            btnDel.addEventListener('click', async () => {
                const res = await window.desktopPanel.invoke('delete-rule', { id: r.id });
                applyState(res);
                showNotice(`Deleted rule "${r.name}".`, '');
            });
            actions.appendChild(btnEdit);
            actions.appendChild(btnDel);
            item.appendChild(actions);

            el.ruleList.appendChild(item);
        }
    }

    function renderActivityTab() {
        el.activityList.textContent = '';
        if (state.activity.length === 0) {
            el.activityList.appendChild(makeEl('div', 'empty', 'No loadout switches recorded yet.'));
            return;
        }

        for (const a of state.activity) {
            const item = makeEl('div', 'item');
            item.dataset.activityId = a.id;
            const top = makeEl('div', 'item-top');
            const title = makeEl('div', 'item-title');
            title.appendChild(makeEl('span', '', a.characterName || a.avatar || 'Chat'));
            top.appendChild(title);
            const trigCls = a.trigger === 'auto' ? 'character' : (a.trigger === 'revert' ? 'default' : 'tag');
            top.appendChild(makeEl('span', `pill ${trigCls}`, a.trigger));
            item.appendChild(top);

            const dt = new Date(a.at).toLocaleTimeString();
            const summary = (a.applied || []).join(' · ') || 'No changes';
            item.appendChild(makeEl('div', 'sub', `${summary} (${dt})`));
            if (a.hint) item.appendChild(makeEl('div', 'sub', a.hint));
            if (Array.isArray(a.errors) && a.errors.length > 0) {
                item.appendChild(makeEl('div', 'sub', `Errors: ${a.errors.join('; ')}`));
            }

            if ((a.applied || []).length > 0 && a.trigger !== 'revert') {
                const actions = makeEl('div', 'item-actions');
                const btnRev = makeEl('button', 'sm', 'Revert');
                btnRev.type = 'button';
                btnRev.addEventListener('click', async () => {
                    btnRev.disabled = true;
                    btnRev.textContent = 'Reverting...';
                    const res = await window.desktopPanel.invoke('revert-activity', { activityId: a.id });
                    applyState(res);
                    if (res?.ok) showNotice(res.message || 'Reverted previous loadout changes.', 'good');
                    else showNotice((res?.errors || []).join('; ') || res?.error || 'Revert failed.', 'bad');
                });
                actions.appendChild(btnRev);
                item.appendChild(actions);
            }
            el.activityList.appendChild(item);
        }
    }

    function render() {
        el.btnPause.textContent = state.settings.paused ? 'Resume' : 'Pause';
        el.btnPause.classList.toggle('paused', Boolean(state.settings.paused));
        el.cntRules.textContent = String(state.rules.length);
        el.cntActivity.textContent = String(state.activity.length);

        for (const [btn, view, tab] of [
            [el.tabActive, el.viewActive, 'active'],
            [el.tabRules, el.viewRules, 'rules'],
            [el.tabActivity, el.viewActivity, 'activity'],
        ]) {
            btn.classList.toggle('active', state.tab === tab);
            view.hidden = state.tab !== tab;
        }

        if (state.tab === 'active') renderActiveTab();
        else if (state.tab === 'rules') renderRulesTab();
        else renderActivityTab();
    }

    function syncScopeFields() {
        const s = el.edScope.value;
        el.matchCharGroup.hidden = !(s === 'character' || s === 'chat');
        el.matchChatGroup.hidden = s !== 'chat';
        el.matchTagGroup.hidden = s !== 'tag';
    }

    function openRuleModal(existing = null) {
        state.editingId = existing ? existing.id : null;
        el.ruleModalTitle.textContent = existing ? 'Edit Rule' : 'New Rule';
        el.edName.value = existing ? existing.name : '';
        el.edScope.value = existing ? existing.scope : 'character';
        el.edOffset.value = String(existing ? (existing.priorityOffset || 0) : 0);
        el.edAvatar.value = existing?.match?.avatar || state.snapshot?.avatar || '';
        el.edChatId.value = existing?.match?.chatId || state.snapshot?.chatId || '';
        el.edTags.value = (existing?.match?.tags || []).join(', ');
        el.edMatchAll.checked = Boolean(existing?.match?.matchAll);
        const lo = existing?.loadout || {};
        el.edProfile.value = lo.profile || '';
        el.edPreset.value = lo.preset || '';
        el.edPersona.value = lo.persona || '';
        el.edTheme.value = lo.theme || '';
        el.edLbMode.value = lo.lorebooks?.mode || 'keep';
        el.edLbNames.value = (lo.lorebooks?.names || []).join(', ');
        syncScopeFields();
        el.ruleModal.hidden = false;
        el.edName.focus();
    }

    function closeRuleModal() {
        el.ruleModal.hidden = true;
        state.editingId = null;
    }

    async function saveRuleFromModal() {
        const scope = el.edScope.value;
        let match = {};
        if (scope === 'character') match = { avatar: el.edAvatar.value.trim() };
        else if (scope === 'chat') match = { avatar: el.edAvatar.value.trim(), chatId: el.edChatId.value.trim() };
        else if (scope === 'tag') {
            match = {
                tags: el.edTags.value,
                matchAll: el.edMatchAll.checked,
            };
        }
        const lbMode = el.edLbMode.value;
        const rule = {
            ...(state.editingId ? { id: state.editingId } : {}),
            name: el.edName.value.trim(),
            scope,
            priorityOffset: Number(el.edOffset.value) || 0,
            match,
            loadout: {
                profile: el.edProfile.value.trim() || null,
                preset: el.edPreset.value.trim() || null,
                persona: el.edPersona.value.trim() || null,
                theme: el.edTheme.value.trim() || null,
                lorebooks: {
                    mode: lbMode,
                    names: lbMode === 'keep' ? [] : el.edLbNames.value,
                },
            },
        };
        const res = await window.desktopPanel.invoke('save-rule', { rule });
        if (!res?.ok) {
            showNotice(res?.error || 'Could not save rule.', 'bad');
            return;
        }
        closeRuleModal();
        applyState(res);
        showNotice(`Saved rule "${res.savedRule?.name || 'Rule'}".`, 'good');
    }

    // Bind events
    el.btnPause.addEventListener('click', async () => {
        const res = await window.desktopPanel.invoke('save-settings', { paused: !state.settings.paused });
        applyState(res);
        showNotice(res.settings.paused ? 'Auto-apply paused.' : 'Auto-apply resumed.', '');
    });
    el.btnRefresh.addEventListener('click', async () => {
        const res = await window.desktopPanel.invoke('refresh');
        applyState(res);
    });
    el.tabActive.addEventListener('click', () => { state.tab = 'active'; render(); });
    el.tabRules.addEventListener('click', () => { state.tab = 'rules'; render(); });
    el.tabActivity.addEventListener('click', () => { state.tab = 'activity'; render(); });

    el.btnApplyNow.addEventListener('click', async () => {
        el.btnApplyNow.disabled = true;
        const res = await window.desktopPanel.invoke('apply-now');
        applyState(res);
        if (res?.ok && (res.applied || []).length > 0) showNotice(`Applied ${res.applied.length} change(s).${res.message ? ` ${res.message}` : ''}`, 'good');
        else if (res?.message) showNotice(res.message, '');
        else showNotice((res?.errors || []).join('; ') || res?.error || 'Apply failed.', 'bad');
    });
    el.btnCaptureChar.addEventListener('click', async () => {
        const res = await window.desktopPanel.invoke('capture-rule', { scope: 'character' });
        if (!res?.ok) { showNotice(res?.error || 'Capture failed.', 'bad'); return; }
        applyState(res);
        showNotice(`Captured rule "${res.savedRule?.name}".`, 'good');
    });
    el.btnCaptureDefault.addEventListener('click', async () => {
        const res = await window.desktopPanel.invoke('capture-rule', { scope: 'default', name: 'Global Default' });
        if (!res?.ok) { showNotice(res?.error || 'Capture failed.', 'bad'); return; }
        applyState(res);
        showNotice('Captured Global Default rule.', 'good');
    });

    el.chkAutoApply.addEventListener('change', async () => {
        const res = await window.desktopPanel.invoke('save-settings', { autoApply: el.chkAutoApply.checked });
        applyState(res);
    });
    el.ruleFilter.addEventListener('input', renderRulesTab);
    el.btnNewRule.addEventListener('click', () => openRuleModal(null));
    el.edScope.addEventListener('change', syncScopeFields);
    el.btnRuleClose.addEventListener('click', closeRuleModal);
    el.btnRuleCancel.addEventListener('click', closeRuleModal);
    el.btnRuleSave.addEventListener('click', saveRuleFromModal);

    el.btnExport.addEventListener('click', async () => {
        const res = await window.desktopPanel.invoke('export-rules');
        el.jsonModalTitle.textContent = 'Export Rules JSON';
        el.jsonArea.value = res?.json || '';
        el.jsonImportOpts.hidden = true;
        el.jsonModal.hidden = false;
        el.jsonArea.select();
    });
    el.btnImport.addEventListener('click', () => {
        el.jsonModalTitle.textContent = 'Import Rules JSON';
        el.jsonArea.value = '';
        el.jsonImportOpts.hidden = false;
        el.jsonModal.hidden = false;
        el.jsonArea.focus();
    });
    el.btnJsonClose.addEventListener('click', () => { el.jsonModal.hidden = true; });

    async function doImport(merge) {
        const res = await window.desktopPanel.invoke('import-rules', { jsonText: el.jsonArea.value, merge });
        if (!res?.ok) { showNotice(res?.error || 'Import failed.', 'bad'); return; }
        el.jsonModal.hidden = true;
        applyState(res);
        showNotice(`Imported ${res.importedCount} rule(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`, 'good');
    }
    el.btnImportMerge.addEventListener('click', () => doImport(true));
    el.btnImportReplace.addEventListener('click', () => doImport(false));

    if (window.desktopPanel && typeof window.desktopPanel.onMessage === 'function') {
        window.desktopPanel.onMessage(msg => {
            if (msg && msg.type === 'state-updated') applyState(msg);
        });
    }

    window.desktopPanel.invoke('init').then(applyState);
})();
