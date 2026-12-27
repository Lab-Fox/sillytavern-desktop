'use strict';

(function () {
    const $ = id => document.getElementById(id);

    const state = {
        tab: 'broken',
        settings: { sources: [], rating: 'safe', style: 'anime' },
        providers: [],
        summary: null,
        brokenItems: [],
        allCards: [],
        ignored: [],
        undoList: [],
        queueIndex: 0,
        selectedFile: null,
        selectedItem: null,
        plan: null,
        cardType: 'character',
        chips: [],
        searchSeq: 0,
        selectSeq: 0,
        epoch: 0, // counts switches to another SillyTavern
        searched: false, // for the chosen card: changing a keyword searches again
        problem: '',
        thumbQueue: [],
        thumbActive: 0,
        results: [],
        linkCards: [],
        linkChecking: false,
        linkSearchSeq: 0,
        linkSearchTarget: null,
        linkThumbQueue: [],
        linkThumbActive: 0,
        crop: {
            img: null,
            meta: null,
            file: null, // the card this picture was picked for
            zoom: 1,
            panX: 0,
            panY: 0,
            dragging: false,
            lastX: 0,
            lastY: 0,
        },
    };

    const el = {
        btnScan: $('btnScan'),
        statusLine: $('statusLine'),
        btnUndo: $('btnUndo'),
        undoCount: $('undoCount'),
        undoBox: $('undoBox'),
        undoItems: $('undoItems'),
        btnUndoClose: $('btnUndoClose'),
        scanProg: $('scanProg'),
        scanProgBar: $('scanProgBar'),
        scanProgText: $('scanProgText'),
        tabBroken: $('tabBroken'),
        tabAll: $('tabAll'),
        tabLinks: $('tabLinks'),
        brokenCount: $('brokenCount'),
        linksCount: $('linksCount'),
        noticeBar: $('noticeBar'),
        linksView: $('linksView'),
        btnCheckLinks: $('btnCheckLinks'),
        btnCancelLinks: $('btnCancelLinks'),
        chkDeadOnly: $('chkDeadOnly'),
        linksProg: $('linksProg'),
        linksProgBar: $('linksProgBar'),
        linksProgText: $('linksProgText'),
        linksSummaryText: $('linksSummaryText'),
        linksList: $('linksList'),
        linkSearchModal: $('linkSearchModal'),
        linkSearchTitle: $('linkSearchTitle'),
        btnLinkSearchClose: $('btnLinkSearchClose'),
        linkSearchOld: $('linkSearchOld'),
        linkSearchInput: $('linkSearchInput'),
        btnLinkSearchGo: $('btnLinkSearchGo'),
        linkSearchStatus: $('linkSearchStatus'),
        linkSearchGrid: $('linkSearchGrid'),
        emptyState: $('emptyState'),
        emptyTitle: $('emptyTitle'),
        emptySub: $('emptySub'),
        cardBar: $('cardBar'),
        queueRow: $('queueRow'),
        btnPrev: $('btnPrev'),
        queuePos: $('queuePos'),
        btnSkip: $('btnSkip'),
        btnIgnore: $('btnIgnore'),
        pickerRow: $('pickerRow'),
        cardSearch: $('cardSearch'),
        cardPicker: $('cardPicker'),
        curAvatarImg: $('curAvatarImg'),
        curAvatarBroken: $('curAvatarBroken'),
        curCardName: $('curCardName'),
        curReasonBadge: $('curReasonBadge'),
        curDimBadge: $('curDimBadge'),
        curSrcBadge: $('curSrcBadge'),
        curDetail: $('curDetail'),
        btnModeChar: $('btnModeChar'),
        btnModeScen: $('btnModeScen'),
        queryBox: $('queryBox'),
        chipList: $('chipList'),
        customQuery: $('customQuery'),
        btnSearch: $('btnSearch'),
        styleSel: $('styleSel'),
        ratingSel: $('ratingSel'),
        btnSources: $('btnSources'),
        sourcesPop: $('sourcesPop'),
        btnPaste: $('btnPaste'),
        btnUrl: $('btnUrl'),
        btnFile: $('btnFile'),
        fileInput: $('fileInput'),
        urlBox: $('urlBox'),
        urlInput: $('urlInput'),
        btnUrlLoad: $('btnUrlLoad'),
        btnUrlCancel: $('btnUrlCancel'),
        resultsArea: $('resultsArea'),
        searchStatus: $('searchStatus'),
        grid: $('grid'),
        sourceStatus: $('sourceStatus'),
        dropOverlay: $('dropOverlay'),
        cropModal: $('cropModal'),
        cropTitle: $('cropTitle'),
        btnCropCancel: $('btnCropCancel'),
        btnCropBack: $('btnCropBack'),
        cropCanvas: $('cropCanvas'),
        cropZoom: $('cropZoom'),
        btnCropCenter: $('btnCropCenter'),
        prevCircle: $('prevCircle'),
        prevCard: $('prevCard'),
        cropMeta: $('cropMeta'),
        cropErr: $('cropErr'),
        btnApply: $('btnApply'),
        btnApplyNext: $('btnApplyNext'),
    };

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

    // The chosen card, to compare with when an answer arrives.
    const stillOn = file => Boolean(file) && state.selectedFile === file;

    // On the Broken tab a card of the list is always the one shown.
    async function showQueued(opts) {
        if (state.tab !== 'broken' || state.brokenItems.length === 0) return;
        if (state.selectedItem && state.brokenItems.some(b => b.file === state.selectedFile)) return;
        state.queueIndex = Math.min(state.queueIndex, state.brokenItems.length - 1);
        await selectCard(state.brokenItems[state.queueIndex].file, opts);
    }

    function reasonLabel(reason) {
        if (reason === 'placeholder') return 'Placeholder';
        if (reason === 'blank') return 'Blank';
        if (reason === 'pattern') return 'Pattern';
        if (reason === 'tiny') return 'Tiny';
        if (reason === 'corrupt') return 'Corrupt';
        if (reason === 'empty') return 'Empty';
        return 'OK';
    }

    function fmtTime(ts) {
        try {
            return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch {
            return '';
        }
    }

    function applyScanPayload(res) {
        if (res.summary !== undefined) state.summary = res.summary;
        if (Array.isArray(res.brokenItems)) state.brokenItems = res.brokenItems;
        if (Array.isArray(res.allCards)) state.allCards = res.allCards;
        if (Array.isArray(res.ignored)) state.ignored = res.ignored;
        if (Array.isArray(res.undoList)) state.undoList = res.undoList;
        if (Array.isArray(res.cards)) state.linkCards = res.cards;
        updateHeader();
        renderCardPicker();
        renderUndoList();
        if (state.tab === 'links') renderLinks();
    }

    function updateHeader() {
        const s = state.summary;
        el.brokenCount.textContent = String(state.brokenItems.length);
        el.linksCount.textContent = String(s ? s.withLinks : 0);
        el.undoCount.textContent = String(state.undoList.length);
        el.btnUndo.disabled = state.undoList.length === 0;

        if (!s) {
            el.statusLine.textContent = 'Not scanned yet';
            el.linksSummaryText.textContent = 'Scan your cards to list external image links inside card text.';
        } else {
            const ign = s.ignored > 0 ? ` (${s.ignored} ignored)` : '';
            el.statusLine.textContent = `${s.broken} broken / ${s.total}${ign}`;
            let deadCount = 0;
            let unsureCount = 0;
            let checkedCount = 0;
            for (const c of state.linkCards) {
                for (const l of c.links || []) {
                    if (l.probe) {
                        checkedCount++;
                        if (l.probe.dead) deadCount++;
                        else if (!l.probe.ok) unsureCount++;
                    }
                }
            }
            const extra = checkedCount > 0 ? ` · ${deadCount} dead${unsureCount ? ` · ${unsureCount} not sure` : ''} (${checkedCount} checked)` : '';
            const cWord = s.withLinks === 1 ? 'card' : 'cards';
            const lWord = s.totalLinks === 1 ? 'link' : 'links';
            el.linksSummaryText.textContent = `${s.withLinks} ${cWord} · ${s.totalLinks} ${lWord}${extra}`;
        }
    }

    function renderUndoList() {
        el.undoItems.textContent = '';
        if (state.undoList.length === 0) {
            const p = document.createElement('div');
            p.className = 'muted small';
            p.textContent = 'No recent replacements.';
            el.undoItems.appendChild(p);
            return;
        }
        for (const u of state.undoList) {
            const row = document.createElement('div');
            row.className = 'undo-item';
            const info = document.createElement('div');
            info.className = 'undo-info';
            const name = document.createElement('div');
            name.className = 'undo-name';
            name.textContent = u.name || u.file;
            const meta = document.createElement('div');
            meta.className = 'undo-meta';
            meta.textContent = `${u.source || 'manual'} · ${fmtTime(u.at)}`;
            info.appendChild(name);
            info.appendChild(meta);

            const btn = document.createElement('button');
            btn.className = 'sm';
            btn.textContent = 'Undo';
            btn.addEventListener('click', () => undoChange(u.changeId));

            row.appendChild(info);
            row.appendChild(btn);
            el.undoItems.appendChild(row);
        }
    }

    function renderSourcesPop() {
        el.sourcesPop.textContent = '';
        const selected = new Set(state.settings.sources || []);
        for (const p of state.providers) {
            const label = document.createElement('label');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = selected.has(p.id);
            cb.addEventListener('change', () => {
                const next = [];
                for (const box of el.sourcesPop.querySelectorAll('input[type="checkbox"]')) {
                    if (box.checked && box.dataset.id) next.push(box.dataset.id);
                }
                if (next.length === 0) {
                    cb.checked = true;
                    return;
                }
                state.settings.sources = next;
                window.desktopPanel.invoke('save-settings', { sources: next });
            });
            cb.dataset.id = p.id;
            const span = document.createElement('span');
            span.textContent = p.label;
            label.appendChild(cb);
            label.appendChild(span);
            el.sourcesPop.appendChild(label);
        }
    }

    function renderCardPicker() {
        const filter = el.cardSearch.value.trim().toLowerCase();
        const prev = state.selectedFile || el.cardPicker.value;
        el.cardPicker.textContent = '';
        const filtered = state.allCards.filter(c => {
            if (!filter) return true;
            return c.name.toLowerCase().includes(filter) || c.file.toLowerCase().includes(filter);
        });
        for (const c of filtered) {
            const opt = document.createElement('option');
            opt.value = c.file;
            const prefix = c.broken ? '[!] ' : '';
            const ign = state.ignored.includes(c.file) ? ' (ignored)' : '';
            opt.textContent = `${prefix}${c.name}${ign}`;
            el.cardPicker.appendChild(opt);
        }
        if (prev && filtered.some(c => c.file === prev)) {
            el.cardPicker.value = prev;
        }
    }

    function updateVisibility() {
        el.tabBroken.classList.toggle('active', state.tab === 'broken');
        el.tabAll.classList.toggle('active', state.tab === 'all');
        el.tabLinks.classList.toggle('active', state.tab === 'links');

        el.linksView.hidden = state.tab !== 'links';
        if (state.tab === 'links') {
            el.emptyState.hidden = true;
            el.cardBar.hidden = true;
            el.queryBox.hidden = true;
            el.resultsArea.hidden = true;
            renderLinks();
            return;
        }

        if (!state.summary && !(state.tab === 'all' && state.selectedItem)) {
            el.emptyState.hidden = false;
            el.emptyTitle.textContent = 'Ready to scan';
            el.emptySub.textContent = 'Click Scan to check your character folder for missing, placeholder, blank, tiny, or corrupt avatars.';
            el.cardBar.hidden = true;
            el.queryBox.hidden = true;
            el.resultsArea.hidden = true;
            return;
        }

        if (state.tab === 'broken' && state.brokenItems.length === 0) {
            el.emptyState.hidden = false;
            el.emptyTitle.textContent = 'All cards look good';
            el.emptySub.textContent = state.summary.ignored > 0
                ? `No broken cards left (${state.summary.ignored} ignored). Use "Any card" to replace any portrait manually.`
                : 'No missing, placeholder, blank, tiny, or corrupt avatars found. Use "Any card" to replace any portrait manually.';
            el.cardBar.hidden = true;
            el.queryBox.hidden = true;
            el.resultsArea.hidden = true;
            return;
        }

        el.emptyState.hidden = true;
        el.cardBar.hidden = false;
        el.queueRow.hidden = state.tab !== 'broken';
        el.pickerRow.hidden = state.tab !== 'all' || !state.summary;
        el.queryBox.hidden = !state.selectedItem || Boolean(state.problem);
        el.resultsArea.hidden = !state.selectedItem || Boolean(state.problem);
    }

    function renderSelectedCard() {
        const item = state.selectedItem;
        if (!item) {
            updateVisibility();
            return;
        }
        if (state.tab === 'broken' && state.brokenItems.length > 0) {
            const total = state.brokenItems.length;
            const idx = Math.max(0, Math.min(total - 1, state.queueIndex));
            state.queueIndex = idx;
            const listed = state.brokenItems.some(b => b.file === item.file); // (a fixed card has left the list)
            el.queuePos.textContent = listed ? `${idx + 1} / ${total}` : `${total} left`;
            const only = total === 1 && state.brokenItems[0].file === item.file;
            el.btnPrev.disabled = only;
            el.btnSkip.disabled = only;
            el.btnIgnore.hidden = false;
            el.btnIgnore.textContent = state.ignored.includes(item.file) ? 'Unignore' : 'Ignore';
        } else {
            el.btnIgnore.hidden = !item.broken;
            el.btnIgnore.textContent = state.ignored.includes(item.file) ? 'Unignore' : 'Ignore';
        }

        el.curCardName.textContent = item.name || item.file;
        el.curReasonBadge.textContent = reasonLabel(item.reason);
        el.curReasonBadge.className = 'badge ' + (item.broken ? 'bad' : 'good');
        if (item.width > 0 && item.height > 0) {
            el.curDimBadge.hidden = false;
            el.curDimBadge.textContent = `${item.width}×${item.height}`;
        } else {
            el.curDimBadge.hidden = true;
        }
        el.curSrcBadge.hidden = !item.hasSource;
        el.curDetail.textContent = state.problem || item.detail || (item.tagsCount === 0 ? 'No tags — keywords extracted from description.' : '');

        el.btnModeChar.classList.toggle('active', state.cardType === 'character');
        el.btnModeScen.classList.toggle('active', state.cardType === 'scenario');
        el.grid.classList.toggle('scenario', state.cardType === 'scenario');
        updateVisibility();
    }

    function renderChips() {
        el.chipList.textContent = '';
        for (const chip of state.chips) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'chip' + (chip.active ? ' active' : '');
            b.textContent = chip.label;
            b.title = chip.active ? 'Click to exclude this keyword' : 'Click to include this keyword';
            b.addEventListener('click', () => {
                chip.active = !chip.active;
                b.classList.toggle('active', chip.active);
                searchAgain();
            });
            el.chipList.appendChild(b);
        }
    }

    async function selectCard(file, opts = {}) {
        if (!file) return;
        const mode = opts.mode || 'auto';
        const again = state.searched && file === state.selectedFile;
        const pick = ++state.selectSeq;
        const res = await window.desktopPanel.invoke('select-card', {
            file,
            mode,
            style: state.settings.style,
            rating: state.settings.rating,
        });
        if (pick !== state.selectSeq) return; // another card was chosen meanwhile
        if (!res || !res.ok) {
            showNotice(res?.error || 'Could not open card.', 'bad');
            return;
        }
        if (!opts.keepNotice) showNotice('');
        state.selectedFile = file;
        state.selectedItem = res.item;
        state.plan = res.plan;
        state.problem = res.problem || '';
        state.cardType = res.plan?.cardType || 'character';
        state.chips = Array.isArray(res.plan?.chips) ? res.plan.chips.map(c => ({ ...c })) : [];
        el.customQuery.value = '';

        if (res.avatarDataUrl) {
            el.curAvatarImg.src = res.avatarDataUrl;
            el.curAvatarImg.hidden = false;
            el.curAvatarBroken.hidden = true;
        } else {
            el.curAvatarImg.hidden = true;
            el.curAvatarImg.removeAttribute('src');
            el.curAvatarBroken.hidden = false;
        }

        const qIdx = state.brokenItems.findIndex(x => x.file === file);
        if (qIdx >= 0) state.queueIndex = qIdx;
        if (el.cardPicker.value !== file && state.allCards.some(c => c.file === file)) {
            el.cardPicker.value = file;
        }

        renderSelectedCard();
        renderChips();
        clearSearch();
        if (again && opts.autoSearch !== false) await runSearch();
    }

    // Searching sends the card's name and keywords to other sites: only when asked.
    function clearSearch() {
        state.searchSeq++;
        state.searched = false;
        state.thumbQueue = [];
        el.grid.textContent = '';
        el.sourceStatus.textContent = '';
        el.searchStatus.textContent = 'Press Search to look online. Nothing is sent before that.';
    }

    function searchAgain() {
        if (state.searched) runSearch();
    }

    function enqueueThumb(url, imgEl, phEl, seq) {
        state.thumbQueue.push({ url, imgEl, phEl, seq });
        pumpThumbs();
    }

    function pumpThumbs() {
        while (state.thumbActive < 4 && state.thumbQueue.length > 0) {
            const task = state.thumbQueue.shift();
            if (task.seq !== state.searchSeq) continue;
            state.thumbActive++;
            window.desktopPanel.invoke('fetch-image', { url: task.url, kind: 'thumb' })
                .then(res => {
                    if (task.seq !== state.searchSeq) return;
                    if (res && res.ok && res.dataUrl) {
                        task.imgEl.src = res.dataUrl;
                        task.imgEl.hidden = false;
                        task.phEl.hidden = true;
                    } else {
                        task.phEl.textContent = 'Preview unavailable';
                    }
                })
                .catch(() => {
                    if (task.seq === state.searchSeq) task.phEl.textContent = 'Preview unavailable';
                })
                .finally(() => {
                    state.thumbActive--;
                    pumpThumbs();
                });
        }
    }

    async function runSearch() {
        if (!state.selectedFile || state.problem) return;
        const seq = ++state.searchSeq;
        state.searched = true;
        state.thumbQueue = [];
        el.grid.textContent = '';
        el.sourceStatus.textContent = '';
        el.searchStatus.textContent = 'Searching online sources…';

        const res = await window.desktopPanel.invoke('search', {
            file: state.selectedFile,
            chips: state.chips,
            customQuery: el.customQuery.value.trim(),
            cardType: state.cardType,
            style: state.settings.style,
            rating: state.settings.rating,
            sources: state.settings.sources,
        });
        if (seq !== state.searchSeq) return;
        if (!res || !res.ok) {
            el.searchStatus.textContent = res?.error || 'Search failed.';
            return;
        }

        state.results = Array.isArray(res.results) ? res.results : [];
        if (state.results.length === 0) {
            el.searchStatus.textContent = `No results (${res.totalMs} ms). Try toggling keywords off or typing a custom search.`;
        } else {
            el.searchStatus.textContent = `${state.results.length} results (${res.totalMs} ms) — click any image to crop & apply`;
        }

        for (const item of state.results) {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'tile';
            tile.title = item.title || item.sourceLabel;

            const media = document.createElement('div');
            media.className = 'tile-media';

            const img = document.createElement('img');
            img.alt = item.title || '';
            img.hidden = true;

            const ph = document.createElement('div');
            ph.className = 'tile-ph';
            ph.textContent = 'Loading…';

            const badge = document.createElement('span');
            badge.className = 'tile-badge' + (item.exactMatch ? ' exact' : '');
            badge.textContent = item.exactMatch ? `★ This card on ${item.sourceLabel}` : item.sourceLabel;

            media.appendChild(img);
            media.appendChild(ph);
            media.appendChild(badge);

            if (item.width > 0 && item.height > 0) {
                const resTag = document.createElement('span');
                resTag.className = 'tile-res';
                resTag.textContent = `${item.width}×${item.height}`;
                media.appendChild(resTag);
            }

            tile.appendChild(media);
            tile.addEventListener('click', () => openResultInCrop(item));
            el.grid.appendChild(tile);

            if (item.thumbUrl) {
                enqueueThumb(item.thumbUrl, img, ph, seq);
            } else {
                ph.textContent = 'No preview';
            }
        }

        const parts = [];
        for (const [id, info] of Object.entries(res.bySource || {})) {
            const label = state.providers.find(p => p.id === id)?.label || id;
            parts.push(info.ok ? `${label}: ${info.count}` : /HTTP 429/.test(info.error) ? `${label}: too many questions, try later` : `${label}: no answer`);
            if (info.originalHidden) parts.push('This card\'s own picture is marked NSFW: allow NSFW to see it');
        }
        el.sourceStatus.textContent = parts.join(' · ');
    }

    async function doScan(force = false) {
        const epoch = state.epoch;
        el.btnScan.disabled = true;
        el.scanProg.hidden = false;
        el.scanProgBar.style.width = '5%';
        el.scanProgText.textContent = 'Scanning cards…';
        showNotice('');

        try {
            const res = await window.desktopPanel.invoke('scan', { force });
            if (epoch !== state.epoch) return; // (of the SillyTavern used before)
            if (!res || !res.ok) {
                showNotice(res?.error || 'Scan failed.', 'bad');
                return;
            }
            applyScanPayload(res);
            if (state.tab === 'broken' && state.brokenItems.length > 0) {
                const keep = state.brokenItems.findIndex(x => x.file === state.selectedFile);
                state.queueIndex = keep >= 0 ? keep : 0;
                await selectCard(state.brokenItems[state.queueIndex].file);
            } else if (state.selectedFile && state.allCards.some(c => c.file === state.selectedFile)) {
                updateVisibility();
            } else if (state.tab === 'all' && state.allCards.length > 0) {
                await selectCard(state.allCards[0].file);
            } else {
                state.selectedItem = null;
                state.selectedFile = null;
                updateVisibility();
            }
        } finally {
            el.btnScan.disabled = false;
            el.scanProg.hidden = true;
        }
    }

    async function openResultInCrop(item) {
        const file = state.selectedFile;
        if (!file) return;
        showNotice(`Downloading image from ${item.sourceLabel}…`);
        const url = item.imageUrl || item.fullUrl || item.thumbUrl;
        let res = await window.desktopPanel.invoke('fetch-image', { url, kind: 'full' });
        if ((!res || !res.ok) && item.thumbUrl && item.thumbUrl !== url) {
            res = await window.desktopPanel.invoke('fetch-image', { url: item.thumbUrl, kind: 'full' });
        }
        if (!stillOn(file)) return;
        if (!res || !res.ok || !res.dataUrl) {
            showNotice(res?.error || 'Could not download image.', 'bad');
            return;
        }
        showNotice('');
        openCropWithDataUrl(file, res.dataUrl, {
            source: item.sourceLabel || item.source || 'online',
            url: item.pageUrl || item.imageUrl || '',
        });
    }

    function openCropWithDataUrl(file, dataUrl, meta = {}) {
        const img = new Image();
        img.onload = () => {
            if (!stillOn(file)) return;
            state.crop.img = img;
            state.crop.file = file;
            state.crop.meta = meta;
            state.crop.zoom = 1;
            state.crop.panX = 0;
            state.crop.panY = 0;
            el.cropZoom.value = '1';
            el.cropErr.hidden = true;
            el.cropErr.textContent = '';
            el.cropTitle.textContent = `Crop for ${state.selectedItem?.name || 'card'}`;
            el.cropMeta.textContent = `${img.naturalWidth}×${img.naturalHeight} · ${meta.source || 'manual'}`;
            el.btnApplyNext.hidden = !(state.tab === 'broken' && state.brokenItems.length > 1);
            el.cropModal.hidden = false;
            drawCrop();
        };
        img.onerror = () => {
            showNotice('That image could not be decoded.', 'bad');
        };
        img.src = dataUrl;
    }

    function computeCropRect(img, zoom, panX, panY) {
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const targetAspect = 2 / 3;
        const imgAspect = iw / ih;

        let baseW;
        let baseH;
        if (imgAspect > targetAspect) {
            baseH = ih;
            baseW = ih * targetAspect;
        } else {
            baseW = iw;
            baseH = iw / targetAspect;
        }
        const sw = baseW / zoom;
        const sh = baseH / zoom;
        const maxPanX = Math.max(0, (iw - sw) / 2);
        const maxPanY = Math.max(0, (ih - sh) / 2);
        const clampedX = Math.max(-maxPanX, Math.min(maxPanX, panX));
        const clampedY = Math.max(-maxPanY, Math.min(maxPanY, panY));
        state.crop.panX = clampedX;
        state.crop.panY = clampedY;
        const sx = (iw - sw) / 2 + clampedX;
        const sy = (ih - sh) / 2 + clampedY;
        return { sx, sy, sw, sh };
    }

    function drawCrop() {
        const img = state.crop.img;
        if (!img) return;
        const { sx, sy, sw, sh } = computeCropRect(img, state.crop.zoom, state.crop.panX, state.crop.panY);

        const c = el.cropCanvas;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);

        // Rule-of-thirds subtle guides
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(c.width / 3, 0); ctx.lineTo(c.width / 3, c.height);
        ctx.moveTo((c.width * 2) / 3, 0); ctx.lineTo((c.width * 2) / 3, c.height);
        ctx.moveTo(0, c.height / 3); ctx.lineTo(c.width, c.height / 3);
        ctx.moveTo(0, (c.height * 2) / 3); ctx.lineTo(c.width, (c.height * 2) / 3);
        ctx.stroke();

        // Live mini previews
        const pCard = el.prevCard.getContext('2d');
        pCard.clearRect(0, 0, el.prevCard.width, el.prevCard.height);
        pCard.drawImage(img, sx, sy, sw, sh, 0, 0, el.prevCard.width, el.prevCard.height);

        const pCirc = el.prevCircle.getContext('2d');
        pCirc.clearRect(0, 0, el.prevCircle.width, el.prevCircle.height);
        // Center-top square inside the 2:3 crop (matches SillyTavern chat avatar framing)
        const sq = Math.min(sw, sh);
        pCirc.drawImage(img, sx + (sw - sq) / 2, sy, sq, sq, 0, 0, el.prevCircle.width, el.prevCircle.height);
    }

    function exportCroppedPngDataUrl() {
        const img = state.crop.img;
        if (!img) return null;
        const { sx, sy, sw, sh } = computeCropRect(img, state.crop.zoom, state.crop.panX, state.crop.panY);
        const out = document.createElement('canvas');
        out.width = 400;
        out.height = 600;
        const ctx = out.getContext('2d');
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
        return out.toDataURL('image/png');
    }

    async function applyCropped(advanceNext) {
        const targetFile = state.crop.file;
        if (!targetFile || !state.crop.img) return;
        const pngDataUrl = exportCroppedPngDataUrl();
        if (!pngDataUrl) return;

        el.btnApply.disabled = true;
        el.btnApplyNext.disabled = true;
        el.cropErr.hidden = true;

        try {
            const epoch = state.epoch;
            const res = await window.desktopPanel.invoke('apply-avatar', {
                file: targetFile,
                pngBase64: pngDataUrl,
                meta: state.crop.meta || {},
            });
            if (epoch !== state.epoch) return;
            const here = stillOn(targetFile); // (another card may have been chosen meanwhile)
            if (!res || !res.ok) {
                const why = res?.error || 'Failed to apply avatar.';
                if (!here) { showNotice(why, 'bad'); return; }
                el.cropErr.textContent = why;
                el.cropErr.hidden = false;
                return;
            }

            if (here) closeCrop();
            applyScanPayload(res);
            showNotice(`Updated "${res.item?.name || targetFile}". Click ↺ to undo.`, 'good');

            if (!here) {
                renderSelectedCard();
            } else if (advanceNext && state.tab === 'broken' && state.brokenItems.length > 0) {
                state.queueIndex = Math.min(state.queueIndex, state.brokenItems.length - 1);
                await selectCard(state.brokenItems[state.queueIndex].file, { keepNotice: true });
            } else if (state.tab === 'broken' && state.brokenItems.length === 0) {
                state.selectedItem = null;
                state.selectedFile = null;
                updateVisibility();
            } else {
                // Refresh current preview
                state.selectedItem = res.item;
                el.curAvatarImg.src = pngDataUrl;
                el.curAvatarImg.hidden = false;
                el.curAvatarBroken.hidden = true;
                renderSelectedCard();
            }
        } finally {
            el.btnApply.disabled = false;
            el.btnApplyNext.disabled = false;
        }
    }

    async function undoChange(changeId) {
        const res = await window.desktopPanel.invoke('undo-avatar', { changeId });
        if (!res || !res.ok) {
            showNotice(res?.error || 'Undo failed.', 'bad');
            return;
        }
        applyScanPayload(res);
        showNotice(`"${res.item?.name || 'Card'}" is back as it was.`, 'good');
        if (state.selectedFile === res.item?.file) {
            await selectCard(res.item.file, { autoSearch: false, keepNotice: true });
        } else {
            updateVisibility();
        }
        await showQueued({ keepNotice: true });
    }

    function readFileAsCrop(file) {
        const card = state.selectedFile;
        if (!file || !card || state.problem) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                openCropWithDataUrl(card, reader.result, { source: 'local file', url: file.name || '' });
            }
        };
        reader.readAsDataURL(file);
    }

    function formatFieldLabel(field, greetingIndex) {
        if (field === 'alternate_greetings') return `alt greeting #${greetingIndex + 1}`;
        return String(field || '').replace(/_/g, ' ');
    }

    function probeBadgeInfo(probe) {
        if (!probe) return { text: 'Unchecked', cls: 'muted-badge' };
        if (probe.ok) return { text: `OK ${probe.status || ''}`.trim(), cls: 'good' };
        if (probe.dead) {
            const text = { 'not-image': 'Dead: not a picture', 'no-site': 'Dead: site is gone' }[probe.reason];
            return { text: text || `Dead ${probe.status || ''}`.trim(), cls: 'bad' };
        }
        const why = { busy: 'busy', refused: 'refused', timeout: 'no answer', offline: 'offline', blocked: 'not checked' }[probe.reason] || 'no answer';
        return { text: `Not sure: ${why}`, cls: 'accent-badge' };
    }

    function renderLinks() {
        el.linksList.textContent = '';
        updateHeader();
        if (!state.summary) {
            const d = document.createElement('div');
            d.className = 'empty-card muted small';
            d.textContent = 'Click Scan first to find external image links inside your cards.';
            el.linksList.appendChild(d);
            return;
        }
        const deadOnly = el.chkDeadOnly.checked;
        let shownCards = 0;
        let shownLinks = 0;

        for (const card of state.linkCards) {
            const filtered = (card.links || []).filter(l => !deadOnly || l.probe?.dead);
            if (filtered.length === 0) continue;
            shownCards++;
            shownLinks += filtered.length;

            const box = document.createElement('div');
            box.className = 'link-card';
            box.dataset.file = card.file;

            const head = document.createElement('div');
            head.className = 'link-card-head';
            const title = document.createElement('div');
            title.className = 'link-card-name';
            title.textContent = card.name || card.file;
            const cnt = document.createElement('span');
            cnt.className = 'badge muted-badge';
            cnt.textContent = String(filtered.length);
            head.appendChild(title);
            head.appendChild(cnt);
            box.appendChild(head);

            for (const link of filtered) {
                const row = document.createElement('div');
                row.className = 'link-row';
                row.dataset.url = link.url;

                const meta = document.createElement('div');
                meta.className = 'link-row-meta';
                const fBadge = document.createElement('span');
                fBadge.className = 'badge muted-badge';
                fBadge.textContent = formatFieldLabel(link.field, link.greetingIndex);
                const pInfo = probeBadgeInfo(link.probe);
                const sBadge = document.createElement('span');
                sBadge.className = 'badge ' + pInfo.cls;
                sBadge.textContent = pInfo.text;
                if (link.probe?.error) sBadge.title = link.probe.error;
                meta.appendChild(fBadge);
                meta.appendChild(sBadge);
                row.appendChild(meta);

                const urlEl = document.createElement('div');
                urlEl.className = 'link-url';
                urlEl.textContent = link.url;
                urlEl.title = link.url;
                row.appendChild(urlEl);

                if (link.editable) {
                    const actions = document.createElement('div');
                    actions.className = 'link-actions';

                    const btnFind = document.createElement('button');
                    btnFind.className = 'sm';
                    btnFind.textContent = 'Find';
                    btnFind.addEventListener('click', () => openLinkSearch(card, link));

                    const btnRep = document.createElement('button');
                    btnRep.className = 'sm';
                    btnRep.textContent = 'Replace…';

                    const btnRm = document.createElement('button');
                    btnRm.className = 'sm ghost';
                    btnRm.textContent = 'Remove';
                    btnRm.addEventListener('click', async () => {
                        btnRm.disabled = true;
                        await applyLinkFix(card.file, link, 'remove', '');
                        btnRm.disabled = false;
                    });

                    actions.appendChild(btnFind);
                    actions.appendChild(btnRep);
                    actions.appendChild(btnRm);
                    row.appendChild(actions);

                    const repBox = document.createElement('div');
                    repBox.className = 'link-replace-box';
                    repBox.hidden = true;
                    const inp = document.createElement('input');
                    inp.type = 'url';
                    inp.placeholder = 'https://new-image-url.png';
                    const btnSave = document.createElement('button');
                    btnSave.className = 'sm primary';
                    btnSave.textContent = 'Save';
                    btnSave.addEventListener('click', async () => {
                        const nextUrl = inp.value.trim();
                        if (!nextUrl) return;
                        btnSave.disabled = true;
                        const ok = await applyLinkFix(card.file, link, 'replace', nextUrl);
                        btnSave.disabled = false;
                        if (ok) repBox.hidden = true;
                    });
                    const btnCancel = document.createElement('button');
                    btnCancel.className = 'sm icon';
                    btnCancel.textContent = '×';
                    btnCancel.addEventListener('click', () => { repBox.hidden = true; });
                    repBox.appendChild(inp);
                    repBox.appendChild(btnSave);
                    repBox.appendChild(btnCancel);
                    row.appendChild(repBox);

                    btnRep.addEventListener('click', () => {
                        repBox.hidden = !repBox.hidden;
                        if (!repBox.hidden) inp.focus();
                    });
                } else {
                    const note = document.createElement('div');
                    note.className = 'small muted';
                    note.textContent = 'Read-only asset link';
                    row.appendChild(note);
                }

                box.appendChild(row);
            }
            el.linksList.appendChild(box);
        }

        if (shownLinks === 0) {
            const d = document.createElement('div');
            d.className = 'empty-card muted small';
            d.textContent = deadOnly
                ? (state.linkCards.length === 0
                    ? 'No external image links found in your cards.'
                    : 'No dead links found yet. Click "Check all links" or uncheck "Dead only".')
                : 'No external image links found in your cards.';
            el.linksList.appendChild(d);
        }
        void shownCards;
    }

    async function applyLinkFix(file, link, action, newUrl) {
        const res = await window.desktopPanel.invoke('fix-link', {
            file,
            field: link.field,
            greetingIndex: link.greetingIndex ?? -1,
            oldUrl: link.url,
            action,
            newUrl,
        });
        if (!res || !res.ok) {
            const why = res?.error || 'Could not update link.';
            showNotice(why, 'bad');
            if (!el.linkSearchModal.hidden) el.linkSearchStatus.textContent = why; // (it covers the notice)
            return false;
        }
        applyScanPayload(res);
        showNotice(action === 'replace' ? 'Link replaced. Click ↺ to undo.' : 'Picture removed from the text. Click ↺ to undo.', 'good');
        return true;
    }

    function pumpLinkThumbs() {
        while (state.linkThumbActive < 4 && state.linkThumbQueue.length > 0) {
            const task = state.linkThumbQueue.shift();
            if (task.seq !== state.linkSearchSeq) continue;
            state.linkThumbActive++;
            window.desktopPanel.invoke('fetch-image', { url: task.url, kind: 'thumb' })
                .then(res => {
                    if (task.seq !== state.linkSearchSeq) return;
                    if (res && res.ok && res.dataUrl) {
                        task.imgEl.src = res.dataUrl;
                        task.imgEl.hidden = false;
                        task.phEl.hidden = true;
                    } else {
                        task.phEl.textContent = 'Preview unavailable';
                    }
                })
                .catch(() => {
                    if (task.seq === state.linkSearchSeq) task.phEl.textContent = 'Preview unavailable';
                })
                .finally(() => {
                    state.linkThumbActive--;
                    pumpLinkThumbs();
                });
        }
    }

    async function runLinkSearch() {
        const target = state.linkSearchTarget;
        if (!target) return;
        const seq = ++state.linkSearchSeq;
        state.linkThumbQueue = [];
        el.linkSearchGrid.textContent = '';
        el.linkSearchStatus.textContent = 'Searching online sources…';

        const q = el.linkSearchInput.value.trim();
        const res = await window.desktopPanel.invoke('search', {
            file: target.file,
            chips: [],
            customQuery: q,
            cardType: 'scenario',
            style: state.settings.style,
            rating: state.settings.rating,
            sources: state.settings.sources,
        });
        if (seq !== state.linkSearchSeq) return;
        if (!res || !res.ok) {
            el.linkSearchStatus.textContent = res?.error || 'Search failed.';
            return;
        }
        const items = Array.isArray(res.results) ? res.results : [];
        el.linkSearchStatus.textContent = items.length === 0
            ? 'No results. Try a shorter search term.'
            : `${items.length} results — click an image to replace the dead URL`;

        for (const item of items) {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'tile';
            const media = document.createElement('div');
            media.className = 'tile-media';
            const img = document.createElement('img');
            img.alt = '';
            img.hidden = true;
            const ph = document.createElement('div');
            ph.className = 'tile-ph';
            ph.textContent = 'Loading…';
            const badge = document.createElement('span');
            badge.className = 'tile-badge';
            badge.textContent = item.sourceLabel;
            media.appendChild(img);
            media.appendChild(ph);
            media.appendChild(badge);
            tile.appendChild(media);
            tile.addEventListener('click', async () => {
                if (state.linkFixing) return;
                state.linkFixing = true;
                const ok = await applyLinkFix(target.file, target.link, 'replace', item.imageUrl).finally(() => { state.linkFixing = false; });
                if (ok && state.linkSearchTarget === target) closeLinkSearch();
            });
            el.linkSearchGrid.appendChild(tile);
            if (item.thumbUrl) {
                state.linkThumbQueue.push({ url: item.thumbUrl, imgEl: img, phEl: ph, seq });
            } else {
                ph.textContent = 'No preview';
            }
        }
        pumpLinkThumbs();
    }

    function closeLinkSearch() {
        el.linkSearchModal.hidden = true;
        state.linkSearchTarget = null;
        state.linkSearchSeq++;
    }

    function closeCrop() {
        el.cropModal.hidden = true;
        state.crop.img = null;
        state.crop.file = null;
    }

    async function openLinkSearch(card, link) {
        const target = { file: card.file, link };
        state.linkSearchTarget = target;
        el.linkSearchTitle.textContent = `Replace link in ${card.name || card.file}`;
        el.linkSearchOld.textContent = link.url;
        el.linkSearchOld.title = link.url;
        el.linkSearchGrid.textContent = '';
        el.linkSearchStatus.textContent = '';
        el.linkSearchModal.hidden = false;

        const qRes = await window.desktopPanel.invoke('link-query', {
            file: card.file,
            alt: link.alt || '',
            snippet: link.snippet || '',
            style: state.settings.style,
            rating: state.settings.rating,
        });
        if (state.linkSearchTarget !== target) return;
        el.linkSearchInput.value = qRes?.plan?.webQueries?.[0] || link.alt || card.name || '';
        await runLinkSearch();
    }

    async function doCheckLinks() {
        if (state.linkChecking) return;
        state.linkChecking = true;
        const epoch = state.epoch;
        el.btnCheckLinks.disabled = true;
        el.btnCancelLinks.hidden = false;
        el.linksProg.hidden = false;
        el.linksProgBar.style.width = '5%';
        el.linksProgText.textContent = 'Checking links…';
        showNotice('');
        try {
            const res = await window.desktopPanel.invoke('check-links', { force: false });
            if (epoch !== state.epoch) return;
            if (!res || !res.ok) {
                showNotice(res?.error || 'Link check failed.', 'bad');
                return;
            }
            if (Array.isArray(res.cards)) state.linkCards = res.cards;
            renderLinks();
            if (res.offline) {
                showNotice('No internet connection: the links could not be checked.', 'bad');
            } else if (res.aborted) {
                showNotice(`Stopped check (${res.dead} dead so far).`);
            } else {
                const left = res.unsure > 0 ? ` ${res.unsure} not sure: those sites were busy or didn't answer. Check again later.` : '';
                showNotice(`Checked ${res.total} unique links: ${res.dead} dead, ${res.live} OK.${left}`, res.dead > 0 ? 'bad' : left ? '' : 'good');
            }
        } finally {
            state.linkChecking = false;
            el.btnCheckLinks.disabled = false;
            el.btnCancelLinks.hidden = true;
            el.linksProg.hidden = true;
        }
    }

    function wireEvents() {
        el.btnScan.addEventListener('click', () => doScan(false));
        el.btnCheckLinks.addEventListener('click', doCheckLinks);
        el.btnCancelLinks.addEventListener('click', () => window.desktopPanel.invoke('cancel-links'));
        el.chkDeadOnly.addEventListener('change', renderLinks);
        el.btnLinkSearchClose.addEventListener('click', closeLinkSearch);
        el.btnLinkSearchGo.addEventListener('click', runLinkSearch);
        el.linkSearchInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') runLinkSearch();
        });
        el.btnUndo.addEventListener('click', () => {
            el.undoBox.hidden = !el.undoBox.hidden;
            if (!el.undoBox.hidden) renderUndoList();
        });
        el.btnUndoClose.addEventListener('click', () => { el.undoBox.hidden = true; });

        for (const [btn, tab] of [[el.tabBroken, 'broken'], [el.tabAll, 'all'], [el.tabLinks, 'links']]) {
            btn.addEventListener('click', async () => {
                state.tab = tab;
                updateVisibility();
                if (tab === 'broken' && state.brokenItems.length > 0 && (!state.selectedFile || !state.brokenItems.some(b => b.file === state.selectedFile))) {
                    state.queueIndex = 0;
                    await selectCard(state.brokenItems[0].file);
                } else if (tab === 'all' && state.allCards.length > 0 && !state.selectedFile) {
                    await selectCard(state.allCards[0].file);
                } else if (state.selectedItem) {
                    renderSelectedCard();
                }
            });
        }

        el.btnPrev.addEventListener('click', () => {
            if (state.brokenItems.length === 0) return;
            state.queueIndex = (state.queueIndex - 1 + state.brokenItems.length) % state.brokenItems.length;
            selectCard(state.brokenItems[state.queueIndex].file);
        });
        el.btnSkip.addEventListener('click', () => {
            if (state.brokenItems.length === 0) return;
            const listed = state.brokenItems.some(b => b.file === state.selectedFile);
            state.queueIndex = (state.queueIndex + (listed ? 1 : 0)) % state.brokenItems.length;
            selectCard(state.brokenItems[state.queueIndex].file);
        });
        el.btnIgnore.addEventListener('click', async () => {
            if (!state.selectedFile) return;
            const currentlyIgnored = state.ignored.includes(state.selectedFile);
            const res = await window.desktopPanel.invoke('ignore-card', {
                file: state.selectedFile,
                ignore: !currentlyIgnored,
            });
            if (!res || !res.ok) return;
            applyScanPayload(res);
            if (!currentlyIgnored && state.tab === 'broken') {
                if (state.brokenItems.length > 0) {
                    state.queueIndex = Math.min(state.queueIndex, state.brokenItems.length - 1);
                    await selectCard(state.brokenItems[state.queueIndex].file);
                } else {
                    state.selectedItem = null;
                    state.selectedFile = null;
                    updateVisibility();
                }
            } else {
                renderSelectedCard();
            }
        });

        el.cardSearch.addEventListener('input', renderCardPicker);
        el.cardPicker.addEventListener('change', () => {
            if (el.cardPicker.value) selectCard(el.cardPicker.value);
        });

        el.btnModeChar.addEventListener('click', () => {
            if (state.selectedFile && state.cardType !== 'character') {
                selectCard(state.selectedFile, { mode: 'character' });
            }
        });
        el.btnModeScen.addEventListener('click', () => {
            if (state.selectedFile && state.cardType !== 'scenario') {
                selectCard(state.selectedFile, { mode: 'scenario' });
            }
        });

        el.btnSearch.addEventListener('click', runSearch);
        el.customQuery.addEventListener('keydown', e => {
            if (e.key === 'Enter') runSearch();
        });

        el.styleSel.addEventListener('change', () => {
            state.settings.style = el.styleSel.value;
            window.desktopPanel.invoke('save-settings', { style: el.styleSel.value });
            searchAgain();
        });
        el.ratingSel.addEventListener('change', () => {
            state.settings.rating = el.ratingSel.value;
            window.desktopPanel.invoke('save-settings', { rating: el.ratingSel.value });
            searchAgain();
        });
        el.btnSources.addEventListener('click', () => {
            el.sourcesPop.hidden = !el.sourcesPop.hidden;
        });

        // Manual inputs
        el.btnFile.addEventListener('click', () => el.fileInput.click());
        el.fileInput.addEventListener('change', () => {
            const f = el.fileInput.files?.[0];
            el.fileInput.value = '';
            if (f) readFileAsCrop(f);
        });

        el.btnUrl.addEventListener('click', () => {
            el.urlBox.hidden = !el.urlBox.hidden;
            if (!el.urlBox.hidden) el.urlInput.focus();
        });
        el.btnUrlCancel.addEventListener('click', () => {
            el.urlBox.hidden = true;
            el.urlInput.value = '';
        });
        el.btnUrlLoad.addEventListener('click', async () => {
            const url = el.urlInput.value.trim();
            const file = state.selectedFile;
            if (!url || !file) return;
            showNotice('Downloading image from URL…');
            const res = await window.desktopPanel.invoke('fetch-image', { url, kind: 'full' });
            if (!stillOn(file)) return;
            if (!res || !res.ok || !res.dataUrl) {
                showNotice(res?.error || 'Could not load image from URL.', 'bad');
                return;
            }
            showNotice('');
            el.urlBox.hidden = true;
            openCropWithDataUrl(file, res.dataUrl, { source: 'URL', url });
        });

        el.btnPaste.addEventListener('click', () => {
            showNotice('Press Ctrl+V to paste an image from your clipboard.');
        });
        window.addEventListener('paste', e => {
            if (!state.selectedFile) return;
            const items = e.clipboardData?.items || [];
            for (const item of items) {
                if (item.type && item.type.startsWith('image/')) {
                    const f = item.getAsFile();
                    if (f) {
                        e.preventDefault();
                        readFileAsCrop(f);
                        return;
                    }
                }
            }
        });

        // Drag and drop anywhere on panel
        let dragDepth = 0;
        window.addEventListener('dragenter', e => {
            if (!state.selectedFile) return;
            e.preventDefault();
            dragDepth++;
            el.dropOverlay.hidden = false;
        });
        window.addEventListener('dragover', e => {
            if (!state.selectedFile) return;
            e.preventDefault();
        });
        window.addEventListener('dragleave', () => {
            dragDepth = Math.max(0, dragDepth - 1);
            if (dragDepth === 0) el.dropOverlay.hidden = true;
        });
        window.addEventListener('drop', e => {
            dragDepth = 0;
            el.dropOverlay.hidden = true;
            if (!state.selectedFile) return;
            e.preventDefault();
            const f = e.dataTransfer?.files?.[0];
            if (f && f.type.startsWith('image/')) readFileAsCrop(f);
        });

        // Crop controls
        el.btnCropCancel.addEventListener('click', closeCrop);
        el.btnCropBack.addEventListener('click', closeCrop);
        el.cropZoom.addEventListener('input', () => {
            state.crop.zoom = Number(el.cropZoom.value) || 1;
            drawCrop();
        });
        el.btnCropCenter.addEventListener('click', () => {
            state.crop.zoom = 1;
            state.crop.panX = 0;
            state.crop.panY = 0;
            el.cropZoom.value = '1';
            drawCrop();
        });
        el.cropCanvas.addEventListener('wheel', e => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.1 : -0.1;
            state.crop.zoom = Math.max(1, Math.min(3, Number((state.crop.zoom + delta).toFixed(2))));
            el.cropZoom.value = String(state.crop.zoom);
            drawCrop();
        }, { passive: false });
        el.cropCanvas.addEventListener('pointerdown', e => {
            state.crop.dragging = true;
            state.crop.lastX = e.clientX;
            state.crop.lastY = e.clientY;
            el.cropCanvas.setPointerCapture(e.pointerId);
        });
        el.cropCanvas.addEventListener('pointermove', e => {
            if (!state.crop.dragging || !state.crop.img) return;
            const dx = e.clientX - state.crop.lastX;
            const dy = e.clientY - state.crop.lastY;
            state.crop.lastX = e.clientX;
            state.crop.lastY = e.clientY;
            const rect = computeCropRect(state.crop.img, state.crop.zoom, state.crop.panX, state.crop.panY);
            const scaleX = rect.sw / el.cropCanvas.width;
            const scaleY = rect.sh / el.cropCanvas.height;
            state.crop.panX -= dx * scaleX;
            state.crop.panY -= dy * scaleY;
            drawCrop();
        });
        const stopDrag = e => {
            if (!state.crop.dragging) return;
            state.crop.dragging = false;
            try { el.cropCanvas.releasePointerCapture(e.pointerId); } catch {}
        };
        el.cropCanvas.addEventListener('pointerup', stopDrag);
        el.cropCanvas.addEventListener('pointercancel', stopDrag);

        el.btnApply.addEventListener('click', () => applyCropped(false));
        el.btnApplyNext.addEventListener('click', () => applyCropped(true));
    }

    async function handleIncomingMessage(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'scan-progress') {
            const pct = msg.total > 0 ? Math.min(100, Math.round((msg.done / msg.total) * 100)) : 0;
            el.scanProg.hidden = false;
            el.scanProgBar.style.width = `${pct}%`;
            el.scanProgText.textContent = `Scanning ${msg.done} / ${msg.total} (${msg.broken} broken)`;
        } else if (msg.type === 'links-progress') {
            const pct = msg.total > 0 ? Math.min(100, Math.round((msg.done / msg.total) * 100)) : 0;
            el.linksProg.hidden = false;
            el.linksProgBar.style.width = `${pct}%`;
            el.linksProgText.textContent = `Checking ${msg.done} / ${msg.total} (${msg.dead} dead)`;
        } else if (msg.type === 'scan-complete') {
            el.scanProg.hidden = true;
            applyScanPayload(msg);
            updateVisibility();
            await showQueued();
        } else if (msg.type === 'scan-failed') {
            el.scanProg.hidden = true;
            showNotice(msg.error || 'Scan failed.', 'bad');
        } else if (msg.type === 'select-card' && msg.file) {
            await showCard(msg.file);
        } else if (msg.type === 'profile-switched') {
            state.summary = null;
            state.brokenItems = [];
            state.allCards = [];
            state.selectedFile = null;
            state.selectedItem = null;
            state.linkCards = [];
            state.problem = '';
            state.epoch++;
            state.selectSeq++;
            state.undoList = Array.isArray(msg.undoList) ? msg.undoList : [];
            closeCrop();
            closeLinkSearch();
            showNotice('');
            clearSearch();
            renderUndoList();
            updateHeader();
            renderCardPicker();
            updateVisibility();
        }
    }

    async function boot() {
        wireEvents();
        window.desktopPanel.onMessage(handleIncomingMessage);
        const init = await window.desktopPanel.invoke('init');
        if (!init || !init.ok) {
            showNotice(init?.error || 'Could not initialize Card Image Fixer.', 'bad');
            return;
        }
        state.settings = init.settings || state.settings;
        state.providers = Array.isArray(init.providers) ? init.providers : [];
        el.styleSel.value = state.settings.style || 'anime';
        el.ratingSel.value = state.settings.rating || 'safe';
        renderSourcesPop();
        applyScanPayload(init);
        updateVisibility();

        if (init.pendingSelectFile) {
            await showCard(init.pendingSelectFile);
        } else {
            await showQueued();
        }
    }

    // From the right-click menu. No scan first: with many cards it takes long.
    async function showCard(file) {
        state.tab = 'all';
        closeCrop();
        closeLinkSearch();
        await selectCard(file);
        if (state.selectedFile === file) el.cardPicker.value = file;
        updateVisibility();
    }

    boot();
})();
