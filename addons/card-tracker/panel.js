(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    // A call that fails is an answer too, so no button stays on "Applying...".
    const call = (channel, args) => window.desktopPanel.invoke(channel, args).catch(err => ({ ok: false, error: String(err?.message || err).replace(/^.*?Error: /, '') }));
    const el = {
        btnScan: $('btnScan'),
        btnCheckAll: $('btnCheckAll'),
        btnCancel: $('btnCancel'),
        progressWrap: $('progressWrap'),
        progressBar: $('progressBar'),
        progressText: $('progressText'),
        noticeBar: $('noticeBar'),
        tabUpdates: $('tabUpdates'),
        tabTracked: $('tabTracked'),
        tabUnlinked: $('tabUnlinked'),
        tabHistory: $('tabHistory'),
        cntUpdates: $('cntUpdates'),
        cntTracked: $('cntTracked'),
        cntUnlinked: $('cntUnlinked'),
        cntHistory: $('cntHistory'),
        filterInput: $('filterInput'),
        statusSel: $('statusSel'),
        cardList: $('cardList'),
        historyList: $('historyList'),
        emptyState: $('emptyState'),
        linkModal: $('linkModal'),
        linkModalTitle: $('linkModalTitle'),
        btnLinkClose: $('btnLinkClose'),
        linkDirectInput: $('linkDirectInput'),
        btnLinkSave: $('btnLinkSave'),
        searchChubInput: $('searchChubInput'),
        btnSearchChub: $('btnSearchChub'),
        searchResults: $('searchResults'),
    };

    const state = {
        tab: 'updates',
        cards: [],
        snapshots: [],
        filter: '',
        applying: new Set(), // cards that are being updated: their button stays off, also when the list is drawn anew
        status: '', // which of the tracked cards
        run: null, // the check that is going on (checks.cjs)
        expanded: new Set(),
        comparing: new Map(), // `${avatar}:${fieldKey}` open 3-way compare panes
        switching: new Set(), // avatars currently switching Yours <-> Creator's original
        selectedFieldsByAvatar: new Map(), // avatar -> Set(fieldKey)
        linkTargetAvatar: null,
        noticeTimer: null,
        confirmUndo: null, // the snapshot whose Undo waits for a second click
    };

    function showNotice(text, kind = '') {
        if (state.noticeTimer) {
            clearTimeout(state.noticeTimer);
            state.noticeTimer = null;
        }
        if (!text) {
            el.noticeBar.hidden = true;
            el.noticeBar.textContent = '';
            return;
        }
        el.noticeBar.hidden = false;
        el.noticeBar.className = 'notice' + (kind ? ' ' + kind : '');
        el.noticeBar.textContent = text;
    }

    const REASONS = { 'not-found': 'Gone from Chub', unauthorized: 'Private on Chub', 'server-error': 'Chub has a fault', 'invalid-json': 'Odd answer', blocked: 'Bad link' };
    const inWords = ms => (ms < 90000 ? 'about a minute' : ms < 5400000 ? `about ${Math.round(ms / 60000)} minutes` : `about ${Math.round(ms / 3600000)} hours`);
    const when = at => new Date(at).toLocaleString([], { weekday: 'long', hour: '2-digit', minute: '2-digit' });
    const closedText = at => `Chub has had too many questions from this PC. It answers again ${when(at)}.`;

    function setProgress(done, total) {
        if (!total || total <= 0) {
            el.progressWrap.hidden = true;
            return;
        }
        el.progressWrap.hidden = false;
        const pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
        el.progressBar.style.setProperty('--pct', pct + '%');
        el.progressText.textContent = `${done} / ${total}`;
    }

    function ensureSelectedSet(card) {
        if (!card.diff || !Array.isArray(card.diff.changedFields)) return new Set();
        let set = state.selectedFieldsByAvatar.get(card.avatar);
        if (!set) {
            set = new Set();
            for (const f of card.diff.changedFields) {
                if (f.defaultSelected) set.add(f.key);
            }
            state.selectedFieldsByAvatar.set(card.avatar, set);
        } else {
            // Keep only fields still present & uncheck pinned ones
            const valid = new Map(card.diff.changedFields.map(f => [f.key, f]));
            for (const k of [...set]) {
                const meta = valid.get(k);
                if (!meta || meta.pinned) set.delete(k);
            }
        }
        return set;
    }

    function resetSelectedToUnpinned(card) {
        const set = new Set();
        if (card.diff && Array.isArray(card.diff.changedFields)) {
            for (const f of card.diff.changedFields) {
                if (f.defaultSelected) set.add(f.key);
            }
        }
        state.selectedFieldsByAvatar.set(card.avatar, set);
    }

    function updateCardInState(updated) {
        if (!updated) return;
        const idx = state.cards.findIndex(c => c.avatar === updated.avatar);
        if (idx >= 0) state.cards[idx] = updated;
        else state.cards.push(updated);
    }

    function getCounts() {
        let updates = 0;
        let tracked = 0;
        let unlinked = 0;
        for (const c of state.cards) {
            if (c.parseError) continue;
            if (!c.ignored && c.source) {
                tracked++;
                if (c.check?.ok && c.check.hasUpdates) updates++;
            } else if (!c.ignored && !c.source) {
                unlinked++;
            }
        }
        return { updates, tracked, unlinked, history: state.snapshots.length };
    }

    function filteredCards() {
        const q = state.filter.trim().toLowerCase();
        return state.cards.filter(c => {
            if (state.tab === 'updates') {
                if (c.ignored || !c.source || !(c.check?.ok && c.check.hasUpdates)) return false;
            } else if (state.tab === 'tracked') {
                if (!c.source) return false;
                if (state.status === 'failed' && !(c.check && !c.check.ok)) return false;
                if (state.status === 'mine' && !(c.check?.ok && c.check.mine && c.check.changedCount > c.check.pinnedChangedCount)) return false;
                if (state.status === 'never' && c.check) return false;
            } else if (state.tab === 'unlinked') {
                if (c.source) return false;
            }
            if (q) {
                const hay = `${c.name || ''} ${c.avatar || ''} ${c.source?.fullPath || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function makeEl(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function formatCompareValue(kind, val) {
        if (val === undefined) return '(not saved)';
        if (kind === 'tags') return Array.isArray(val) && val.length ? val.join(', ') : '(no tags)';
        if (kind === 'greetings') {
            const arr = Array.isArray(val) ? val : [];
            return arr.length ? arr.map((g, i) => `--- Alt #${i + 1} ---\n${String(g ?? '')}`).join('\n\n') : '(no alternate greetings)';
        }
        if (kind === 'lorebook') {
            const entries = val?.entries ? (Array.isArray(val.entries) ? val.entries : Object.values(val.entries)) : [];
            return entries.length ? entries.map((e, i) => `#${i + 1} [${(e.keys || e.key || []).join(', ')}]\n${String(e.content ?? '')}`).join('\n\n') : '(no lorebook entries)';
        }
        const s = String(val ?? '');
        return s === '' ? '(empty)' : s;
    }

    function renderVersionSwitch(card) {
        if (!card.versions?.hasOriginal) return null;
        const active = card.versions.active === 'original' ? 'original' : 'yours';
        const busy = state.switching.has(card.avatar);
        const wrap = makeEl('div', 'ver-switch');
        wrap.setAttribute('role', 'group');
        wrap.setAttribute('aria-label', 'Active version');
        const makeBtn = (target, label) => {
            const b = makeEl('button', 'ver-btn' + (active === target ? ' active' : ''), label);
            b.type = 'button';
            b.disabled = busy;
            b.setAttribute('aria-pressed', String(active === target));
            b.dataset.version = target;
            b.addEventListener('click', async () => {
                if (active === target || state.switching.has(card.avatar)) return;
                state.switching.add(card.avatar);
                render();
                const res = await call('switch-version', { avatar: card.avatar, target });
                state.switching.delete(card.avatar);
                if (res?.card) updateCardInState(res.card);
                if (!res?.ok) {
                    showNotice(res?.error || 'Could not switch version.', 'bad');
                } else {
                    if (Array.isArray(res.snapshots)) state.snapshots = res.snapshots;
                    const list = a => a.join(', '), said = target === 'original'
                        ? [`"${card.name}" is now using Creator's original. Your version is saved.`, res.warn || '']
                        : [`"${card.name}" is back on Yours.`,
                            res.carried?.length || res.loreAdded ? `Came along from the original, because you wrote it there: ${list([...(res.carried || []), ...(res.loreAdded ? [`${res.loreAdded} lorebook entr${res.loreAdded === 1 ? 'y' : 'ies'}`] : [])])}.` : '',
                            res.left?.length ? `${list(res.left)}: yours stays; what you wrote into the original is in History.` : ''];
                    showNotice(said.filter(Boolean).join(' '), 'good');
                }
                render();
            });
            return b;
        };
        wrap.appendChild(makeBtn('yours', 'Yours'));
        wrap.appendChild(makeBtn('original', "Creator's original"));
        return wrap;
    }

    function renderDiffPanel(card) {
        const panel = makeEl('div', 'diff-panel');
        const sel = ensureSelectedSet(card);
        const changed = card.diff?.changedFields || [];

        if (card.versions?.firstUnknownOriginal) {
            panel.appendChild(makeEl('div', 'ver-banner', "Original wasn't saved yet — pick per part once, and both versions will be tracked from now on."));
        }
        if (Array.isArray(card.versions?.keptYours) && card.versions.keptYours.length > 0) {
            const names = card.versions.keptYours.map(k => k.ownEditBy === 'greetings-cleanup' ? `${k.label} (cleaned up)` : k.label).join(', ');
            panel.appendChild(makeEl('div', 'ver-kept', `Your edits kept automatically: ${names}`));
        }

        if (changed.length === 0) {
            panel.appendChild(makeEl('div', 'card-sub', 'Up to date with Chub.ai.'));
            return panel;
        }

        const STATUS_PILLS = {
            'only-creator': ['accent', 'Creator updated'],
            conflict: ['warn', 'Both changed'],
            ask: ['accent', 'First update'],
            'only-yours': ['', 'Your edit'],
        };

        for (const f of changed) {
            const box = makeEl('div', 'diff-field');
            const hdr = makeEl('div', 'diff-field-hdr');

            const lbl = document.createElement('label');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.dataset.field = f.key;
            cb.checked = sel.has(f.key);
            const syncChoiceBtns = () => {
                const takeBtn = box.querySelector('.choice-btn[data-choice="take"]');
                const keepBtn = box.querySelector('.choice-btn[data-choice="keep"]');
                if (keepBtn && takeBtn) {
                    const isTake = sel.has(f.key);
                    keepBtn.classList.toggle('active', !isTake);
                    keepBtn.setAttribute('aria-pressed', String(!isTake));
                    takeBtn.classList.toggle('active', isTake);
                    takeBtn.setAttribute('aria-pressed', String(isTake));
                }
            };
            cb.addEventListener('change', () => {
                if (cb.checked) sel.add(f.key);
                else sel.delete(f.key);
                syncChoiceBtns();
                updateApplyBtnState();
            });
            lbl.appendChild(cb);
            lbl.appendChild(document.createTextNode(f.label));
            hdr.appendChild(lbl);

            const meta = makeEl('div', 'diff-meta');
            if (f.status && STATUS_PILLS[f.status]) {
                const [cls, text] = STATUS_PILLS[f.status];
                meta.appendChild(makeEl('span', cls ? `pill ${cls}` : 'pill', text));
            }
            if (f.kind === 'text') {
                meta.appendChild(makeEl('span', 'pill accent', `+${f.added} / -${f.removed}`));
            } else if (f.kind === 'tags') {
                meta.appendChild(makeEl('span', 'pill accent', `+${f.addedTags?.length || 0} / -${f.removedTags?.length || 0}`));
            } else if (f.summary) {
                meta.appendChild(makeEl('span', 'pill warn', f.summary));
            }
            if (f.pinned) {
                meta.appendChild(makeEl('span', 'pill warn', 'Pinned'));
            }

            const btnPin = makeEl('button', 'sm pin' + (f.pinned ? ' active' : ''), f.pinned ? 'Unpin' : 'Pin');
            btnPin.type = 'button';
            btnPin.addEventListener('click', async () => {
                btnPin.disabled = true;
                const res = await call('toggle-pin-field', { avatar: card.avatar, field: f.key });
                btnPin.disabled = false;
                if (!res?.ok) {
                    showNotice(res?.error || 'Failed to update pin.', 'bad');
                    return;
                }
                if (res.card) {
                    updateCardInState(res.card);
                    if (res.pinnedFields.includes(f.key)) sel.delete(f.key);
                }
                render();
            });
            meta.appendChild(btnPin);
            hdr.appendChild(meta);
            box.appendChild(hdr);

            // 46.2: Inline Keep mine / Take theirs / Compare controls for conflicts & first updates
            if (f.kind !== 'avatar' && (f.status === 'conflict' || f.status === 'ask')) {
                const bar = makeEl('div', 'choice-bar');
                const seg = makeEl('div', 'choice-seg');
                seg.setAttribute('role', 'group');
                seg.setAttribute('aria-label', `${f.label} choice`);
                const btnKeep = makeEl('button', 'choice-btn' + (!sel.has(f.key) ? ' active' : ''), 'Keep mine');
                btnKeep.type = 'button';
                btnKeep.dataset.choice = 'keep';
                btnKeep.setAttribute('aria-pressed', String(!sel.has(f.key)));
                btnKeep.addEventListener('click', () => {
                    sel.delete(f.key);
                    cb.checked = false;
                    syncChoiceBtns();
                    updateApplyBtnState();
                });
                const btnTake = makeEl('button', 'choice-btn' + (sel.has(f.key) ? ' active' : ''), 'Take theirs');
                btnTake.type = 'button';
                btnTake.dataset.choice = 'take';
                btnTake.setAttribute('aria-pressed', String(sel.has(f.key)));
                btnTake.addEventListener('click', () => {
                    sel.add(f.key);
                    cb.checked = true;
                    syncChoiceBtns();
                    updateApplyBtnState();
                });
                seg.appendChild(btnKeep);
                seg.appendChild(btnTake);
                bar.appendChild(seg);

                const cmpKey = `${card.avatar}:${f.key}`;
                const isCmp = state.comparing.has(cmpKey);
                const btnCmp = makeEl('button', 'sm' + (isCmp ? ' primary' : ''), isCmp ? 'Hide Compare' : 'Compare');
                btnCmp.type = 'button';
                btnCmp.addEventListener('click', async () => {
                    if (state.comparing.has(cmpKey)) { state.comparing.delete(cmpKey); render(); return; }
                    btnCmp.disabled = true;
                    const texts = await call('compare', { avatar: card.avatar, field: f.key });
                    if (!texts?.ok) { btnCmp.disabled = false; showNotice(texts?.error || 'Could not compare.', 'bad'); return; }
                    state.comparing.set(cmpKey, texts);
                    render();
                });
                bar.appendChild(btnCmp);
                if (f.ownEditBy === 'greetings-cleanup') {
                    bar.appendChild(makeEl('span', 'pill good', 'Cleaned up'));
                }
                box.appendChild(bar);

                if (isCmp) {
                    const texts = state.comparing.get(cmpKey);
                    const cmp = makeEl('div', 'cmp-grid');
                    const makeCol = (title, text) => {
                        const col = makeEl('div', 'cmp-col');
                        col.appendChild(makeEl('div', 'cmp-title', title));
                        col.appendChild(makeEl('pre', 'cmp-body', text));
                        return col;
                    };
                    if (texts.base !== undefined) {
                        cmp.appendChild(makeCol('Original before', formatCompareValue(f.kind, texts.base)));
                    }
                    cmp.appendChild(makeCol('Yours', formatCompareValue(f.kind, texts.yours)));
                    cmp.appendChild(makeCol("Creator's new", formatCompareValue(f.kind, texts.theirs)));
                    box.appendChild(cmp);
                }
            }

            if (f.note) box.appendChild(makeEl('div', 'card-sub field-note', f.note));
            if (f.kind === 'text' && Array.isArray(f.hunks) && f.hunks.length > 0 && !state.comparing.has(`${card.avatar}:${f.key}`)) {
                const hunksWrap = makeEl('div', 'diff-hunks');
                f.hunks.forEach((hunk, hi) => {
                    if (hi > 0) hunksWrap.appendChild(makeEl('div', 'dline sep', '···'));
                    for (const op of hunk) {
                        const prefix = op.type === 'add' ? '+ ' : (op.type === 'del' ? '- ' : '  ');
                        hunksWrap.appendChild(makeEl('div', `dline ${op.type}`, prefix + op.line));
                    }
                });
                if (f.truncated) hunksWrap.appendChild(makeEl('div', 'dline sep', '··· more changes follow, too many to show'));
                box.appendChild(hunksWrap);
            } else if (f.kind === 'tags') {
                const tr = makeEl('div', 'tag-row');
                for (const t of f.addedTags || []) tr.appendChild(makeEl('span', 'pill good', `+ ${t}`));
                for (const t of f.removedTags || []) tr.appendChild(makeEl('span', 'pill bad', `- ${t}`));
                box.appendChild(tr);
            }

            panel.appendChild(box);
        }

        if (card.check?.fetchedAt) panel.appendChild(makeEl('div', 'card-sub', `Chub's version as of ${new Date(card.check.fetchedAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}`));
        const foot = makeEl('div', 'diff-foot');
        const btnSelUnpinned = makeEl('button', 'sm', 'Select Suggested');
        btnSelUnpinned.type = 'button';
        btnSelUnpinned.addEventListener('click', () => {
            resetSelectedToUnpinned(card);
            render();
        });

        // The first time nobody knows whose text is whose: nothing is chosen by itself, and all of it is one click.
        const btnAll = makeEl('button', 'sm btn-take-all', 'Take all of theirs');
        btnAll.type = 'button';
        btnAll.hidden = !card.versions?.firstUnknownOriginal;
        btnAll.addEventListener('click', () => {
            state.selectedFieldsByAvatar.set(card.avatar, new Set(changed.filter(f => !f.pinned && f.kind !== 'avatar' && f.newCount !== 0).map(f => f.key)));
            render();
        });

        const latestSnap = state.snapshots.find(s => s.avatar === card.avatar);
        const btnUndo = makeEl('button', 'sm' + (latestSnap && state.confirmUndo === latestSnap.id ? ' danger' : ''), latestSnap && state.confirmUndo === latestSnap.id ? 'Undo anyway' : 'Undo Last');
        btnUndo.type = 'button';
        btnUndo.hidden = !latestSnap;
        btnUndo.addEventListener('click', () => latestSnap && undoSnapshot(latestSnap.id));

        const canOrigOnly = Boolean(card.versions?.canUpdateOriginalOnly);
        const busy = () => state.applying.has(card.avatar);
        const applyLabel = () => (busy() ? 'Applying...' : (sel.size === 0 && canOrigOnly ? 'Update original (keep mine)' : `Apply Selected (${sel.size})`));
        const btnApply = makeEl('button', 'sm primary btn-apply', applyLabel());
        btnApply.type = 'button';
        btnApply.disabled = busy() || (sel.size === 0 && !canOrigOnly);
        function updateApplyBtnState() {
            if (busy()) return;
            btnApply.textContent = applyLabel();
            btnApply.disabled = sel.size === 0 && !canOrigOnly;
        }
        btnApply.addEventListener('click', async () => {
            const fields = [...sel];
            if ((fields.length === 0 && !canOrigOnly) || busy()) return;
            state.applying.add(card.avatar);
            btnApply.disabled = true;
            btnApply.textContent = 'Applying...';
            const res = await call('apply-update', {
                avatar: card.avatar,
                selectedFields: fields,
                updateOriginal: canOrigOnly,
            });
            state.applying.delete(card.avatar);
            if (res?.card) updateCardInState(res.card);
            if (Array.isArray(res?.snapshots)) state.snapshots = res.snapshots;
            if (!res?.ok) {
                showNotice(res?.closedUntil ? closedText(res.closedUntil) : res?.error || 'Update failed.', 'bad');
                render();
                return;
            }
            state.selectedFieldsByAvatar.delete(card.avatar);
            showNotice(fields.length === 0
                ? `Updated Creator's original for "${card.name}". Your edits stay untouched.`
                : `Updated ${fields.length} field${fields.length === 1 ? '' : 's'} on "${card.name}". Undo available in History.`, 'good');
            render();
        });

        foot.appendChild(btnSelUnpinned);
        foot.appendChild(btnAll);
        if (latestSnap) foot.appendChild(btnUndo);
        foot.appendChild(btnApply);
        panel.appendChild(foot);
        return panel;
    }

    async function undoSnapshot(snapshotId) {
        // The second click on the same one means it.
        const force = state.confirmUndo === snapshotId;
        state.confirmUndo = null;
        const res = await call('undo-snapshot', { snapshotId, force });
        if (res?.changedLater?.length) {
            state.confirmUndo = snapshotId;
            showNotice(`Changed since the update: ${res.changedLater.join(', ')}. Undo replaces that too. Click Undo again to do it.`, 'bad');
            render();
            return;
        }
        if (!res?.ok) {
            showNotice(res?.error || 'Undo failed.', 'bad');
            render();
            return;
        }
        if (res.card) updateCardInState(res.card);
        if (Array.isArray(res.snapshots)) state.snapshots = res.snapshots;
        state.selectedFieldsByAvatar.delete(res.avatar);
        showNotice('Restored previous card state.', 'good');
        render();
    }

    function openLinkModal(card) {
        state.linkTargetAvatar = card.avatar;
        el.linkModalTitle.textContent = `Link "${card.name}" to Chub.ai`;
        el.linkDirectInput.value = card.source?.fullPath || '';
        el.searchChubInput.value = card.name || '';
        el.searchResults.textContent = '';
        el.linkModal.hidden = false;
        el.linkDirectInput.focus();
    }

    function closeLinkModal() {
        el.linkModal.hidden = true;
        state.linkTargetAvatar = null;
    }

    function renderCardRow(card) {
        const row = makeEl('div', 'card-row');
        row.dataset.avatar = card.avatar;

        const head = makeEl('div', 'card-head');
        const titleRow = makeEl('div', 'card-title-row');
        titleRow.appendChild(makeEl('div', 'card-name', card.name || card.avatar));

        const pills = makeEl('div', 'diff-meta');
        if (card.parseError) {
            pills.appendChild(makeEl('span', 'pill bad', 'Corrupt PNG'));
        } else if (card.ignored) {
            pills.appendChild(makeEl('span', 'pill', 'Ignored'));
        } else if (card.check?.ok && card.check.hasUpdates) {
            pills.appendChild(makeEl('span', 'pill good', `${card.check.changedCount - card.check.pinnedChangedCount} changed`));
        } else if (card.check?.ok && card.check.changedCount > 0) {
            pills.appendChild(makeEl('span', 'pill', card.check.mine ? 'Probably your changes' : 'Only pinned differ'));
        } else if (card.check?.ok) {
            pills.appendChild(makeEl('span', 'pill', 'Up to date'));
        } else if (card.check && !card.check.ok) {
            pills.appendChild(makeEl('span', 'pill bad', REASONS[card.check.reason] || 'Failed'));
        } else if (card.source) {
            pills.appendChild(makeEl('span', 'pill accent', card.source.via === 'manual' ? 'Manual' : 'Chub'));
        } else {
            pills.appendChild(makeEl('span', 'pill', 'Unlinked'));
        }
        if (card.versions?.active === 'original') {
            pills.appendChild(makeEl('span', 'pill accent', 'Using original'));
        }
        if (card.versions?.unfinished) pills.appendChild(makeEl('span', 'pill warn', 'Switch not finished'));
        titleRow.appendChild(pills);
        head.appendChild(titleRow);

        const subText = card.parseError
            ? card.parseError
            : (card.source ? card.source.fullPath : card.avatar);
        head.appendChild(makeEl('div', 'card-sub', subText));

        const verSwitch = !card.parseError ? renderVersionSwitch(card) : null;
        if (verSwitch) head.appendChild(verSwitch);

        const actions = makeEl('div', 'card-actions');
        if (!card.parseError && card.source) {
            const btnCheck = makeEl('button', 'sm', 'Check');
            btnCheck.type = 'button';
            btnCheck.addEventListener('click', async () => {
                btnCheck.disabled = true;
                btnCheck.textContent = 'Checking...';
                const res = await call('check-one', { avatar: card.avatar });
                btnCheck.disabled = false;
                if (res?.card) {
                    updateCardInState(res.card);
                    state.selectedFieldsByAvatar.delete(card.avatar);
                    if (res.card.check?.hasUpdates) state.expanded.add(card.avatar);
                }
                if (res?.closedUntil) showNotice(closedText(res.closedUntil), 'bad');
                else if (!res?.ok) showNotice(REASONS[res?.reason] ? `"${card.name}": ${REASONS[res.reason].toLowerCase()}.` : res?.error || 'Check failed.', 'bad');
                else if (res.card?.check?.hasUpdates) showNotice(`Found ${res.card.check.changedCount - res.card.check.pinnedChangedCount} updated field(s) for "${card.name}".`, 'good');
                else showNotice(res.card?.check?.mine && res.card.check.changedCount ? `"${card.name}": the creator hasn't changed it since the card came here, so what differs is probably yours. (Or the card came from an older file: open it to see.)` : `"${card.name}" is up to date.`, '');
                render();
            });
            actions.appendChild(btnCheck);

            if (card.check?.ok && card.check.changedCount > 0) {
                const isOpen = state.expanded.has(card.avatar);
                const btnDiff = makeEl('button', 'sm primary', isOpen ? 'Hide Diff' : 'View Diff');
                btnDiff.type = 'button';
                btnDiff.addEventListener('click', () => {
                    if (state.expanded.has(card.avatar)) state.expanded.delete(card.avatar);
                    else state.expanded.add(card.avatar);
                    render();
                });
                actions.appendChild(btnDiff);
            }

            const btnOpen = makeEl('button', 'sm', 'Open');
            btnOpen.type = 'button';
            btnOpen.addEventListener('click', () => {
                call('open-external', { fullPath: card.source.fullPath });
            });
            actions.appendChild(btnOpen);
        }

        if (!card.parseError) {
            const btnLink = makeEl('button', 'sm', card.source ? 'Relink' : 'Link');
            btnLink.type = 'button';
            btnLink.addEventListener('click', () => openLinkModal(card));
            actions.appendChild(btnLink);

            const btnIgnore = makeEl('button', 'sm', card.ignored ? 'Unignore' : 'Ignore');
            btnIgnore.type = 'button';
            btnIgnore.addEventListener('click', async () => {
                const res = await call('toggle-ignore', { avatar: card.avatar, ignored: !card.ignored });
                if (res?.ok) {
                    state.cards = res.cards || [];
                    state.snapshots = res.snapshots || state.snapshots;
                    render();
                }
            });
            actions.appendChild(btnIgnore);
        }

        head.appendChild(actions);
        row.appendChild(head);

        if (state.expanded.has(card.avatar) && card.check?.ok && card.check.changedCount > 0) {
            row.appendChild(renderDiffPanel(card));
        }

        return row;
    }

    function renderHistory() {
        el.historyList.textContent = '';
        if (state.snapshots.length === 0) {
            el.emptyState.hidden = false;
            el.emptyState.textContent = 'No saved update snapshots yet.';
            return;
        }
        el.emptyState.hidden = true;
        for (const s of state.snapshots) {
            const item = makeEl('div', 'hist-item');
            item.dataset.snapshotId = s.id;
            const info = makeEl('div', 'hist-info');
            info.appendChild(makeEl('div', 'hist-title', s.cardName || s.avatar));
            const dt = new Date(s.createdAt).toLocaleString();
            const fields = Array.isArray(s.appliedFields) ? s.appliedFields.join(', ') : '';
            info.appendChild(makeEl('div', 'hist-sub', `${fields} · ${dt}`));
            item.appendChild(info);

            const btnUndo = makeEl('button', 'sm' + (state.confirmUndo === s.id ? ' danger' : ''), state.confirmUndo === s.id ? 'Undo anyway' : 'Undo');
            btnUndo.type = 'button';
            btnUndo.addEventListener('click', async () => {
                btnUndo.disabled = true;
                btnUndo.textContent = 'Restoring...';
                await undoSnapshot(s.id);
            });
            item.appendChild(btnUndo);
            el.historyList.appendChild(item);
        }
    }

    function showButtons() {
        el.btnCheckAll.hidden = Boolean(state.run?.running);
        el.btnCancel.hidden = !state.run?.running;
    }

    function render() {
        const counts = getCounts();
        el.cntUpdates.textContent = String(counts.updates);
        el.cntTracked.textContent = String(counts.tracked);
        el.cntUnlinked.textContent = String(counts.unlinked);
        el.cntHistory.textContent = String(counts.history);

        for (const [btn, tab] of [
            [el.tabUpdates, 'updates'],
            [el.tabTracked, 'tracked'],
            [el.tabUnlinked, 'unlinked'],
            [el.tabHistory, 'history'],
        ]) {
            btn.classList.toggle('active', state.tab === tab);
        }

        showButtons();
        el.statusSel.hidden = state.tab !== 'tracked';

        if (state.tab === 'history') {
            if (el.filterInput.parentElement) el.filterInput.parentElement.hidden = true;
            el.cardList.hidden = true;
            el.historyList.hidden = false;
            renderHistory();
            return;
        }

        if (el.filterInput.parentElement) el.filterInput.parentElement.hidden = false;
        el.cardList.hidden = false;
        el.historyList.hidden = true;
        el.cardList.textContent = '';

        const list = filteredCards();
        if (list.length === 0) {
            el.emptyState.hidden = false;
            if (state.tab === 'updates') el.emptyState.textContent = 'No pending updates. Click Check Updates to query linked Chub cards.';
            else if (state.tab === 'tracked') el.emptyState.textContent = 'No linked Chub cards found. Link cards from the Unlinked tab.';
            else el.emptyState.textContent = 'No unlinked cards found.';
            return;
        }
        el.emptyState.hidden = true;
        for (const card of list) {
            el.cardList.appendChild(renderCardRow(card));
        }
    }

    async function doScan() {
        el.btnScan.disabled = true;
        const res = await call('scan');
        el.btnScan.disabled = false;
        if (res?.ok) {
            state.cards = res.cards || [];
            state.snapshots = res.snapshots || [];
            render();
        } else {
            showNotice(res?.error || 'Scan failed.', 'bad');
        }
    }

    // Answers come every few seconds: the list is drawn anew when nobody is working in it.
    let soon = null;
    function renderSoon() {
        clearTimeout(soon);
        soon = setTimeout(() => {
            if (state.expanded.size && el.cardList.contains(document.activeElement) && document.activeElement !== document.body) { renderSoon(); return; }
            const top = el.cardList.parentElement.scrollTop;
            render();
            el.cardList.parentElement.scrollTop = top;
        }, 400);
    }

    function showRun(run) {
        const was = state.run;
        state.run = run;
        if (run.running) {
            setProgress(run.done, run.total);
            el.progressText.textContent = run.closedUntil ? `${run.done} / ${run.total}` : `${run.done} / ${run.total}, ${inWords(run.leftMs)}`;
            if (run.closedUntil) showNotice(`${closedText(run.closedUntil)} What was found is kept, and it goes on by itself then.`, 'bad');
            else if (run.offline) showNotice(`No answer from Chub. It is tried again at ${new Date(run.againAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}; ${run.done} of ${run.total} are done and kept.`, 'bad');
            else if (!was?.running || was.offline || was.closedUntil) showNotice('Asking Chub slowly, so it doesn\'t mind. You can close this panel; it goes on.', '');
        } else {
            setProgress(0, 0);
            const { updates } = getCounts();
            if (run.broken) showNotice(`The check stopped because of a fault. ${run.done} of ${run.total} are done and kept. The launcher's console says more.`, 'bad');
            else if (run.stopped) showNotice(`Stopped. ${run.done} of ${run.total} are done and kept.`, '');
            else if (run.finished && (was?.running || run.total)) {
                const mine = state.cards.filter(c => c.check?.ok && c.check.mine && c.check.changedCount > c.check.pinnedChangedCount).length;
                showNotice(`Checked ${run.done} card(s) — ${updates} with updates${run.failed ? `, ${run.failed} not found or failed` : ''}${mine ? `, ${mine} probably changed only by you` : ''}.`, updates > 0 ? 'good' : '');
                showFound();
            }
            render();
        }
        showButtons(); // (the list itself is drawn when a card came: somebody may be reading in it)
    }

    // A few are opened at once; a long list stays a list.
    function showFound() {
        const { updates } = getCounts();
        if (updates > 0) state.tab = 'updates';
        if (updates <= 3) for (const c of state.cards) if (c.check?.ok && c.check.hasUpdates) state.expanded.add(c.avatar);
    }

    async function doCheckAll() {
        el.btnCheckAll.disabled = true;
        const res = await call('check-all');
        el.btnCheckAll.disabled = false;
        if (!res?.ok) { showNotice(res?.error || 'Check failed.', 'bad'); return; }
        state.cards = res.cards || state.cards;
        if (res.state.total) showRun((await call('check-state')).state || res.state);
        else { showNotice(`All ${res.fresh} cards were checked within the last week. "Check" on a card asks again.`, ''); showFound(); render(); }
    }

    // Bind events
    el.btnScan.addEventListener('click', doScan);
    el.btnCheckAll.addEventListener('click', doCheckAll);
    el.btnCancel.addEventListener('click', () => call('cancel-check'));
    el.statusSel.addEventListener('change', () => { state.status = el.statusSel.value; render(); });
    el.filterInput.addEventListener('input', () => {
        state.filter = el.filterInput.value;
        render();
    });

    for (const [btn, tab] of [
        [el.tabUpdates, 'updates'],
        [el.tabTracked, 'tracked'],
        [el.tabUnlinked, 'unlinked'],
        [el.tabHistory, 'history'],
    ]) {
        btn.addEventListener('click', () => {
            state.tab = tab;
            render();
        });
    }

    el.btnLinkClose.addEventListener('click', closeLinkModal);
    el.btnLinkSave.addEventListener('click', async () => {
        if (!state.linkTargetAvatar) return;
        const input = el.linkDirectInput.value.trim();
        const res = await call('link-card', { avatar: state.linkTargetAvatar, input });
        if (!res?.ok) {
            showNotice(res?.error || 'Invalid Chub link.', 'bad');
            return;
        }
        state.cards = res.cards || [];
        state.snapshots = res.snapshots || state.snapshots;
        closeLinkModal();
        showNotice(`Linked to ${res.fullPath}.`, 'good');
        render();
    });

    el.btnSearchChub.addEventListener('click', async () => {
        const query = el.searchChubInput.value.trim();
        if (!query) return;
        el.btnSearchChub.disabled = true;
        el.searchResults.textContent = '';
        el.searchResults.appendChild(makeEl('div', 'card-sub', 'Searching...'));
        const res = await call('search-chub', { query });
        el.btnSearchChub.disabled = false;
        el.searchResults.textContent = '';
        if (!res?.ok) {
            el.searchResults.appendChild(makeEl('div', 'card-sub', res?.closedUntil ? closedText(res.closedUntil) : res?.error || 'Search failed.'));
            return;
        }
        if (!res.items || res.items.length === 0) {
            el.searchResults.appendChild(makeEl('div', 'card-sub', 'No matching characters found.'));
            return;
        }
        for (const item of res.items) {
            const row = makeEl('div', 'sr-item');
            const meta = makeEl('div', 'sr-meta');
            meta.appendChild(makeEl('div', 'sr-name', item.name));
            meta.appendChild(makeEl('div', 'sr-sub', `${item.fullPath} · ★ ${item.starCount}`));
            const btnPick = makeEl('button', 'sm primary', 'Link');
            btnPick.type = 'button';
            btnPick.dataset.fullPath = item.fullPath;
            btnPick.addEventListener('click', async () => {
                if (!state.linkTargetAvatar) return;
                const lr = await call('link-card', {
                    avatar: state.linkTargetAvatar,
                    input: item.fullPath,
                });
                if (!lr?.ok) {
                    showNotice(lr?.error || 'Failed to link card.', 'bad');
                    return;
                }
                state.cards = lr.cards || [];
                state.snapshots = lr.snapshots || state.snapshots;
                closeLinkModal();
                showNotice(`Linked to ${lr.fullPath}.`, 'good');
                render();
            });
            row.appendChild(meta);
            row.appendChild(btnPick);
            el.searchResults.appendChild(row);
        }
    });

    function selectCard(avatar) {
        if (!avatar) return;
        const card = state.cards.find(c => c.avatar === avatar);
        if (!card) return;
        state.filter = '';
        if (el.filterInput) el.filterInput.value = '';
        if (card.ignored) state.tab = 'tracked';
        else if (!card.source) state.tab = 'unlinked';
        else if (card.check?.ok && card.check.hasUpdates) state.tab = 'updates';
        else state.tab = 'tracked';
        state.expanded.add(avatar);
        render();
        const row = el.cardList.querySelector(`.card-row[data-avatar="${CSS.escape(avatar)}"]`)
            || [...el.cardList.querySelectorAll('[data-avatar]')].find(n => n.dataset.avatar === avatar);
        row?.scrollIntoView({ block: 'nearest' });
    }

    if (window.desktopPanel && typeof window.desktopPanel.onMessage === 'function') {
        window.desktopPanel.onMessage(msg => {
            if (msg?.type === 'check-state') showRun(msg.state);
            else if (msg?.type === 'card-checked') { updateCardInState(msg.card); renderSoon(); }
            else if (msg?.type === 'select-card') selectCard(msg.avatar);
        });
    }

    // Initial load
    call('init').then(res => {
        if (res?.ok) {
            state.cards = res.cards || [];
            state.snapshots = res.snapshots || [];
            if (res.selectAvatar) {
                selectCard(res.selectAvatar);
            } else {
                if (getCounts().updates === 0 && getCounts().tracked > 0) state.tab = 'tracked';
                render();
            }
            call('check-state').then(r => { if (r?.state?.running) showRun(r.state); else if (r?.closedUntil) showNotice(closedText(r.closedUntil), 'bad'); });
        } else {
            showNotice(res?.error || 'Failed to load Card Tracker.', 'bad');
        }
    });
})();
