'use strict';

(function () {
    const $ = id => document.getElementById(id);
    // A call that fails is an answer too, so no button stays as it was.
    const call = (channel, args) => window.desktopPanel.invoke(channel, args).catch(err => ({ ok: false, error: String(err?.message || err).replace(/^.*?Error: /, '') }));
    const LOCKED = ' This chat has a background of its own (locked in SillyTavern), so you will see it in other chats.';

    const ALL_ERAS = ['modern', 'medieval', 'fantasy', 'cyberpunk', 'scifi', 'traditional_jp', 'gothic'];
    const ALL_LOCS = ['home', 'tavern', 'castle', 'dungeon', 'forest', 'city', 'cafe', 'school', 'spaceship', 'shrine', 'beach', 'winter_cabin'];

    const state = {
        tab: 'scene',
        settings: { mode: 'manual', ambientEnabled: true, autoApplyLinkedBg: false, pinned: false, style: 'anime', rating: 'safe', sources: [] },
        builtinThemes: [],
        customThemes: [],
        providers: [],
        activeThemeId: null,
        lastDetection: null,
        suggestedDetection: null,
        bgUndoStack: [],
        bgChips: [],
        localBgMatched: [],
        localBgOthers: [],
        localBgTotal: 0,
        onlineSeq: 0,
        thumbQueue: [],
        thumbActive: 0,
        editingId: null,
        edBase: {}, // the theme as it was opened: what the editor has no control for stays
        edStart: {}, // the controls as they were then
        edEras: new Set(),
        edLocs: new Set(),
        previewTimer: null,
        lastExportedJson: '',
    };

    const el = {
        modeManual: $('modeManual'),
        modeSuggest: $('modeSuggest'),
        modeAuto: $('modeAuto'),
        btnPin: $('btnPin'),
        btnReset: $('btnReset'),
        suggestBar: $('suggestBar'),
        suggestText: $('suggestText'),
        btnHelp: $('btnHelp'),
        helpBox: $('helpBox'),
        btnHelpOk: $('btnHelpOk'),
        modeSays: $('modeSays'),
        nowDots: $('nowDots'),
        btnEditNow: $('btnEditNow'),
        btnSuggestApply: $('btnSuggestApply'),
        btnSuggestDismiss: $('btnSuggestDismiss'),
        tabScene: $('tabScene'),
        tabBg: $('tabBg'),
        tabThemes: $('tabThemes'),
        noticeBar: $('noticeBar'),
        viewScene: $('viewScene'),
        viewBg: $('viewBg'),
        viewThemes: $('viewThemes'),
        btnDetect: $('btnDetect'),
        detEmpty: $('detEmpty'),
        detInfo: $('detInfo'),
        detBadges: $('detBadges'),
        detMatchText: $('detMatchText'),
        btnApplyDetected: $('btnApplyDetected'),
        chkAmbient: $('chkAmbient'),
        chkAutoBg: $('chkAutoBg'),
        activeThemeLabel: $('activeThemeLabel'),
        quickThemeGrid: $('quickThemeGrid'),
        currentBgLabel: $('currentBgLabel'),
        btnUndoBg: $('btnUndoBg'),
        bgChipList: $('bgChipList'),
        bgQuery: $('bgQuery'),
        btnBgSearch: $('btnBgSearch'),
        styleSel: $('styleSel'),
        ratingSel: $('ratingSel'),
        btnBgSources: $('btnBgSources'),
        bgSourcesPop: $('bgSourcesPop'),
        localBgCount: $('localBgCount'),
        localBgGrid: $('localBgGrid'),
        onlineBgStatus: $('onlineBgStatus'),
        onlineBgGrid: $('onlineBgGrid'),
        onlineSourceStatus: $('onlineSourceStatus'),
        btnNewTheme: $('btnNewTheme'),
        btnImportTheme: $('btnImportTheme'),
        importFileInput: $('importFileInput'),
        themesList: $('themesList'),
        themeEditorModal: $('themeEditorModal'),
        edTitle: $('edTitle'),
        btnEdClose: $('btnEdClose'),
        btnEdCancel: $('btnEdCancel'),
        btnEdSave: $('btnEdSave'),
        edName: $('edName'),
        edBadge: $('edBadge'),
        edDesc: $('edDesc'),
        edEras: $('edEras'),
        edLocations: $('edLocations'),
        edKeywords: $('edKeywords'),
        edPriority: $('edPriority'),
        edPriorityVal: $('edPriorityVal'),
        edLinkedBg: $('edLinkedBg'),
        edBody: $('edBody'),
        edQuote: $('edQuote'),
        edChatHex: $('edChatHex'),
        edBlurHex: $('edBlurHex'),
        edBorderHex: $('edBorderHex'),
        edChatAlpha: $('edChatAlpha'),
        edChatAlphaVal: $('edChatAlphaVal'),
        edBlurPx: $('edBlurPx'),
        edBlurVal: $('edBlurVal'),
        edRadiusPx: $('edRadiusPx'),
        edRadiusVal: $('edRadiusVal'),
        edFont: $('edFont'),
        edFrame: $('edFrame'),
        edAmbient: $('edAmbient'),
        edCustomCss: $('edCustomCss'),
        edCssWarn: $('edCssWarn'),
        edContrast: $('edContrast'),
        edErr: $('edErr'),
    };

    // (a built-in theme somebody edited is there once: as they left it)
    function allThemes() {
        return [...state.customThemes, ...state.builtinThemes.filter(b => !state.customThemes.some(c => c.id === b.id))];
    }
    const isChanged = t => !t.builtin && state.builtinThemes.some(b => b.id === t.id);
    const originOf = t => (t.builtin ? 'Built-in' : isChanged(t) ? 'Changed by you' : 'Yours');
    const words = list => list.map(s => s.replace(/_/g, ' ')).join(', ');
    const MODE_SAYS = {
        manual: 'The theme stays until you pick another one.',
        suggest: 'When the story goes to another place, this panel offers the theme that fits.',
        auto: 'When the story goes to another place, the theme changes by itself.',
    };
    function dotsInto(box, t) {
        box.textContent = '';
        for (const c of t ? [t.palette?.chatTint, t.palette?.quote, t.palette?.body] : []) {
            const d = document.createElement('span');
            d.className = 'dot';
            d.style.background = c || '#333';
            box.appendChild(d);
        }
    }
    function showHelp(yes) {
        el.helpBox.hidden = !yes;
        el.btnHelp.setAttribute('aria-expanded', String(yes));
    }

    function findTheme(id) {
        return allThemes().find(t => t.id === id) || null;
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

    function colorToHexAndAlpha(str, fallbackHex = '#16161c', fallbackAlpha = 0.85) {
        const s = String(str || '').trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(s)) return { hex: s, alpha: 1 };
        const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/.exec(s);
        if (!m) return { hex: fallbackHex, alpha: fallbackAlpha };
        const hx = v => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, '0');
        return {
            hex: `#${hx(m[1])}${hx(m[2])}${hx(m[3])}`,
            alpha: m[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(m[4]))),
        };
    }

    function hexToRgba(hex, alpha) {
        const s = String(hex || '#16161c').replace('#', '');
        const r = parseInt(s.slice(0, 2), 16) || 0;
        const g = parseInt(s.slice(2, 4), 16) || 0;
        const b = parseInt(s.slice(4, 6), 16) || 0;
        const a = Math.round(Math.max(0, Math.min(1, Number(alpha))) * 100) / 100;
        return `rgba(${r}, ${g}, ${b}, ${a})`;
    }

    function updateHeader() {
        const mode = state.settings.mode || 'manual';
        for (const btn of [el.modeManual, el.modeSuggest, el.modeAuto]) {
            btn.classList.toggle('active', btn.dataset.mode === mode);
            btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
        }
        el.modeSays.textContent = state.settings.pinned && mode !== 'manual' ? 'You keep the theme that is on: it stays until you let it go.' : MODE_SAYS[mode] || '';
        el.btnPin.classList.toggle('pinned', Boolean(state.settings.pinned));
        el.btnPin.setAttribute('aria-pressed', String(Boolean(state.settings.pinned)));
        el.btnPin.textContent = state.settings.pinned ? 'Kept' : 'Keep it';
        el.chkAmbient.checked = Boolean(state.settings.ambientEnabled);
        el.chkAutoBg.checked = Boolean(state.settings.autoApplyLinkedBg);
        el.btnUndoBg.disabled = state.bgUndoStack.length === 0;

        const cur = state.activeThemeId ? findTheme(state.activeThemeId) : null;
        el.activeThemeLabel.textContent = cur ? cur.name : 'No theme on';
        el.activeThemeLabel.title = cur ? cur.description || '' : '';
        dotsInto(el.nowDots, cur);
        el.btnEditNow.hidden = el.btnReset.hidden = !cur;
        el.btnPin.hidden = mode === 'manual' || (!cur && !state.settings.pinned);
    }

    function updateTabs() {
        el.tabScene.classList.toggle('active', state.tab === 'scene');
        el.tabBg.classList.toggle('active', state.tab === 'bg');
        el.tabThemes.classList.toggle('active', state.tab === 'themes');
        el.viewScene.hidden = state.tab !== 'scene';
        el.viewBg.hidden = state.tab !== 'bg';
        el.viewThemes.hidden = state.tab !== 'themes';
    }

    function renderDetection() {
        const det = state.lastDetection;
        if (!det) {
            el.detEmpty.hidden = false;
            el.detInfo.hidden = true;
            return;
        }
        el.detEmpty.hidden = true;
        el.detInfo.hidden = false;
        el.detBadges.textContent = '';

        const addBadge = (text, cls = '') => {
            const sp = document.createElement('span');
            sp.className = 'badge' + (cls ? ' ' + cls : '');
            sp.textContent = text;
            el.detBadges.appendChild(sp);
        };
        if (det.era) addBadge(det.era.replace(/_/g, ' '), 'accent');
        if (det.location) addBadge(det.location.replace(/_/g, ' '));
        for (const m of det.moods || []) addBadge(m, 'muted');
        if (det.confidence > 0) addBadge(`${Math.round(det.confidence * 100)}%`, 'muted');

        el.detMatchText.textContent = det.themeName ? `Match: ${det.themeName}` : 'No strong match';
        el.btnApplyDetected.disabled = !det.themeId;
    }

    function renderQuickThemes() {
        el.quickThemeGrid.textContent = '';
        for (const t of allThemes()) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'swatch-card' + (state.activeThemeId === t.id ? ' active' : '');
            btn.dataset.themeId = t.id;

            const dots = document.createElement('div');
            dots.className = 'swatch-dots';
            for (const c of [t.palette?.chatTint, t.palette?.quote, t.palette?.body]) {
                const d = document.createElement('span');
                d.className = 'dot';
                d.style.background = c || '#333';
                dots.appendChild(d);
            }
            const name = document.createElement('div');
            name.className = 'swatch-name';
            name.textContent = t.name;

            const sub = document.createElement('div');
            sub.className = 'swatch-sub';
            sub.textContent = isChanged(t) ? 'Changed by you' : t.builtin ? t.badge || '' : 'Yours';
            if (t.description) btn.title = t.description;

            btn.appendChild(dots);
            btn.appendChild(name);
            btn.appendChild(sub);
            btn.addEventListener('click', () => applyTheme(t.id));
            el.quickThemeGrid.appendChild(btn);
        }
    }

    function renderBgChips() {
        el.bgChipList.textContent = '';
        for (const chip of state.bgChips) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'chip' + (chip.active ? ' active' : '');
            b.textContent = chip.label;
            b.addEventListener('click', () => {
                chip.active = !chip.active;
                b.classList.toggle('active', chip.active);
            });
            el.bgChipList.appendChild(b);
        }
    }

    function renderBgSourcesPop() {
        el.bgSourcesPop.textContent = '';
        const sel = new Set(state.settings.sources || []);
        for (const p of state.providers) {
            const label = document.createElement('label');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = sel.has(p.id);
            cb.dataset.id = p.id;
            cb.addEventListener('change', () => {
                const next = [];
                for (const box of el.bgSourcesPop.querySelectorAll('input[type="checkbox"]')) {
                    if (box.checked && box.dataset.id) next.push(box.dataset.id);
                }
                if (next.length === 0) { cb.checked = true; return; }
                state.settings.sources = next;
                call('save-settings', { sources: next });
            });
            const sp = document.createElement('span');
            sp.textContent = p.label;
            label.appendChild(cb);
            label.appendChild(sp);
            el.bgSourcesPop.appendChild(label);
        }
    }

    async function matchColorsFromDataUrl(dataUrl, labelName) {
        return new Promise(resolve => {
            const img = new Image();
            img.onload = async () => {
                const c = document.createElement('canvas');
                c.width = 32;
                c.height = 32;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, 32, 32);
                const data = ctx.getImageData(0, 0, 32, 32).data;
                const samples = [];
                for (let i = 0; i < data.length; i += 16) {
                    if (data[i + 3] < 128) continue;
                    samples.push([data[i], data[i + 1], data[i + 2]]);
                }
                const res = await call('palette-from-samples', {
                    samples,
                    name: labelName || 'Matched Scene',
                });
                if (res && res.ok && res.theme) {
                    openEditor(res.theme, { isNew: true, previewNow: true });
                    showNotice(`Matched colors from "${labelName}". Click Save & Apply to keep it.`, 'good');
                } else {
                    showNotice(res?.error || 'Could not match colors.', 'bad');
                }
                resolve(res);
            };
            img.onerror = () => {
                showNotice('Could not read image pixels.', 'bad');
                resolve(null);
            };
            img.src = dataUrl;
        });
    }

    function renderLocalBackgrounds() {
        el.localBgGrid.textContent = '';
        const list = [...state.localBgMatched, ...state.localBgOthers].slice(0, 60);
        el.localBgCount.textContent = String(state.localBgTotal);
        if (list.length === 0) {
            const d = document.createElement('div');
            d.className = 'muted small';
            d.textContent = 'No saved backgrounds found yet.';
            el.localBgGrid.appendChild(d);
            return;
        }
        for (const bg of list) {
            const tile = document.createElement('div');
            tile.className = 'bg-tile';
            tile.dataset.file = bg.file;

            const media = document.createElement('div');
            media.className = 'bg-media';
            const img = document.createElement('img');
            img.alt = bg.file;
            img.hidden = true;
            const ph = document.createElement('div');
            ph.className = 'bg-ph';
            ph.textContent = '…';
            media.appendChild(img);
            media.appendChild(ph);
            if (bg.score) {
                const b = document.createElement('span');
                b.className = 'bg-badge';
                b.textContent = 'Match';
                media.appendChild(b);
            }

            let loadedDataUrl = '';
            call('local-bg-data', { relPath: bg.relPath })
                .then(res => {
                    if (res && res.ok && res.dataUrl) {
                        loadedDataUrl = res.dataUrl;
                        img.src = res.dataUrl;
                        img.hidden = false;
                        ph.hidden = true;
                    } else {
                        ph.textContent = 'No preview';
                    }
                })
                .catch(() => { ph.textContent = 'No preview'; });

            const foot = document.createElement('div');
            foot.className = 'bg-foot';
            const title = document.createElement('div');
            title.className = 'bg-title';
            title.textContent = bg.file;
            title.title = bg.relPath;
            const actions = document.createElement('div');
            actions.className = 'bg-actions';

            const btnApply = document.createElement('button');
            btnApply.className = 'sm primary';
            btnApply.textContent = 'Apply';
            btnApply.addEventListener('click', async () => {
                btnApply.disabled = true;
                const res = await call('apply-local-bg', { file: bg.relPath });
                btnApply.disabled = false;
                if (!res || !res.ok) {
                    showNotice(res?.error || 'Failed to apply background.', 'bad');
                    return;
                }
                state.bgUndoStack = res.bgUndoStack || [];
                el.currentBgLabel.textContent = `BG: ${res.bg}`;
                updateHeader();
                showNotice(`Applied global background "${res.bg}".${res.chatLocked ? LOCKED : ''}`, res.chatLocked ? '' : 'good');
            });

            const btnMatch = document.createElement('button');
            btnMatch.className = 'sm';
            btnMatch.textContent = 'Match UI';
            btnMatch.addEventListener('click', async () => {
                let dataUrl = loadedDataUrl;
                if (!dataUrl) {
                    const r = await call('local-bg-data', { relPath: bg.relPath });
                    dataUrl = r?.dataUrl || '';
                }
                if (dataUrl) {
                    await matchColorsFromDataUrl(dataUrl, bg.file.replace(/\.[^.]+$/, ''));
                }
            });

            actions.appendChild(btnApply);
            actions.appendChild(btnMatch);
            foot.appendChild(title);
            foot.appendChild(actions);
            tile.appendChild(media);
            tile.appendChild(foot);
            el.localBgGrid.appendChild(tile);
        }
    }

    function pumpThumbs() {
        while (state.thumbActive < 4 && state.thumbQueue.length > 0) {
            const task = state.thumbQueue.shift();
            if (task.seq !== state.onlineSeq) continue;
            state.thumbActive++;
            call('fetch-image', { url: task.url, kind: 'thumb' })
                .then(res => {
                    if (task.seq !== state.onlineSeq) return;
                    if (res && res.ok && res.dataUrl) {
                        task.onData(res.dataUrl);
                        task.imgEl.src = res.dataUrl;
                        task.imgEl.hidden = false;
                        task.phEl.hidden = true;
                    } else {
                        task.phEl.textContent = 'Preview unavailable';
                    }
                })
                .catch(() => {
                    if (task.seq === state.onlineSeq) task.phEl.textContent = 'Preview unavailable';
                })
                .finally(() => {
                    state.thumbActive--;
                    pumpThumbs();
                });
        }
    }

    async function runOnlineBgSearch() {
        const seq = ++state.onlineSeq;
        state.thumbQueue = [];
        el.onlineBgGrid.textContent = '';
        el.onlineSourceStatus.textContent = '';
        el.onlineBgStatus.textContent = 'Searching…';

        const res = await call('search-backgrounds', {
            chips: state.bgChips,
            customQuery: el.bgQuery.value.trim(),
            style: state.settings.style,
            rating: state.settings.rating,
            sources: state.settings.sources,
        });
        if (seq !== state.onlineSeq) return;
        if (!res || !res.ok) {
            el.onlineBgStatus.textContent = res?.error || 'Search failed.';
            return;
        }
        const items = Array.isArray(res.results) ? res.results : [];
        el.onlineBgStatus.textContent = items.length === 0
            ? `No results (${res.totalMs} ms)`
            : `${items.length} wallpapers (${res.totalMs} ms)`;

        const labelHint = el.bgQuery.value.trim() || state.lastDetection?.location || 'scene';
        for (const item of items) {
            const tile = document.createElement('div');
            tile.className = 'bg-tile';

            const media = document.createElement('div');
            media.className = 'bg-media';
            const img = document.createElement('img');
            img.alt = '';
            img.hidden = true;
            const ph = document.createElement('div');
            ph.className = 'bg-ph';
            ph.textContent = 'Loading…';
            const badge = document.createElement('span');
            badge.className = 'bg-badge';
            badge.textContent = item.sourceLabel;
            media.appendChild(img);
            media.appendChild(ph);
            media.appendChild(badge);
            if (item.width > 0 && item.height > 0) {
                const resTag = document.createElement('span');
                resTag.className = 'bg-res';
                resTag.textContent = `${item.width}×${item.height}`;
                media.appendChild(resTag);
            }

            let thumbDataUrl = '';
            const foot = document.createElement('div');
            foot.className = 'bg-foot';
            const actions = document.createElement('div');
            actions.className = 'bg-actions';

            const btnApply = document.createElement('button');
            btnApply.className = 'sm primary';
            btnApply.textContent = 'Apply BG';
            btnApply.addEventListener('click', async () => {
                btnApply.disabled = true;
                showNotice(`Saving wallpaper from ${item.sourceLabel}…`);
                const r = await call('apply-online-bg', {
                    url: item.imageUrl || item.fullUrl,
                    label: `${labelHint}-${item.source}`,
                });
                btnApply.disabled = false;
                if (!r || !r.ok) {
                    showNotice(r?.error || 'Could not apply wallpaper.', 'bad');
                    return;
                }
                state.bgUndoStack = r.bgUndoStack || [];
                el.currentBgLabel.textContent = `BG: ${r.bg}`;
                updateHeader();
                showNotice(`Saved & applied global background "${r.bg}".${r.chatLocked ? LOCKED : ''}`, r.chatLocked ? '' : 'good');
                loadLocalBackgrounds();
            });

            const btnMatch = document.createElement('button');
            btnMatch.className = 'sm';
            btnMatch.textContent = 'Match UI';
            btnMatch.addEventListener('click', async () => {
                let dUrl = thumbDataUrl;
                if (!dUrl && item.thumbUrl) {
                    const r = await call('fetch-image', { url: item.thumbUrl, kind: 'thumb' });
                    dUrl = r?.dataUrl || '';
                }
                if (dUrl) await matchColorsFromDataUrl(dUrl, labelHint);
            });

            actions.appendChild(btnApply);
            actions.appendChild(btnMatch);
            foot.appendChild(actions);
            tile.appendChild(media);
            tile.appendChild(foot);
            el.onlineBgGrid.appendChild(tile);

            if (item.thumbUrl) {
                state.thumbQueue.push({
                    url: item.thumbUrl,
                    imgEl: img,
                    phEl: ph,
                    seq,
                    onData: d => { thumbDataUrl = d; },
                });
            } else {
                ph.textContent = 'No preview';
            }
        }
        pumpThumbs();

        const parts = [];
        for (const [id, info] of Object.entries(res.bySource || {})) {
            const label = state.providers.find(p => p.id === id)?.label || id;
            parts.push(info.ok ? `${label}: ${info.count}` : `${label}: ${info.reason || 'err'}`);
        }
        el.onlineSourceStatus.textContent = parts.join(' · ');
    }

    function renderThemesList() {
        el.themesList.textContent = '';
        for (const t of allThemes()) {
            const row = document.createElement('div');
            row.className = 'theme-row' + (state.activeThemeId === t.id ? ' active' : '');
            row.dataset.themeId = t.id;

            const head = document.createElement('div');
            head.className = 'theme-row-head';
            const dots = document.createElement('div');
            dots.className = 'swatch-dots';
            for (const c of [t.palette?.chatTint, t.palette?.quote, t.palette?.body]) {
                const d = document.createElement('span');
                d.className = 'dot';
                d.style.background = c || '#333';
                dots.appendChild(d);
            }
            const name = document.createElement('div');
            name.className = 'theme-row-name';
            name.textContent = t.name;
            const badge = document.createElement('span');
            badge.className = 'badge ' + (t.builtin ? 'muted' : 'accent');
            badge.textContent = originOf(t);
            head.appendChild(dots);
            head.appendChild(name);
            head.appendChild(badge);

            const meta = document.createElement('div');
            meta.className = 'theme-row-meta';
            const trigParts = [];
            if (t.triggers?.eras?.length) trigParts.push(words(t.triggers.eras));
            if (t.triggers?.locations?.length) trigParts.push(words(t.triggers.locations));
            if (t.triggers?.keywords?.length) trigParts.push(t.triggers.keywords.slice(0, 4).join(', '));
            meta.textContent = trigParts.length ? `Fits: ${trigParts.join('; ')}` : t.description || '';

            const actions = document.createElement('div');
            actions.className = 'theme-row-actions';

            const btnUse = document.createElement('button');
            btnUse.className = 'sm primary';
            btnUse.textContent = 'Use';
            btnUse.addEventListener('click', () => applyTheme(t.id));
            actions.appendChild(btnUse);

            const btnEdit = document.createElement('button');
            btnEdit.className = 'sm';
            btnEdit.textContent = 'Edit';
            btnEdit.addEventListener('click', () => openEditor(t, { isNew: false }));
            actions.appendChild(btnEdit);

            const btnDup = document.createElement('button');
            btnDup.className = 'sm';
            btnDup.textContent = 'Copy';
            btnDup.title = 'A new theme that begins like this one';
            btnDup.addEventListener('click', () => {
                const copy = JSON.parse(JSON.stringify(t));
                copy.id = '';
                copy.builtin = false;
                copy.name = `${t.name} Copy`;
                openEditor(copy, { isNew: true });
            });
            actions.appendChild(btnDup);

            const btnExp = document.createElement('button');
            btnExp.className = 'sm ghost';
            btnExp.textContent = 'Export';
            btnExp.addEventListener('click', async () => {
                const r = await call('export-theme', { id: t.id });
                if (!r || !r.ok) {
                    showNotice(r?.error || 'Export failed.', 'bad');
                    return;
                }
                state.lastExportedJson = r.json;
                const blob = new Blob([r.json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = r.filename || `${t.id}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                showNotice(`Exported "${t.name}".`, 'good');
            });
            actions.appendChild(btnExp);

            if (!t.builtin) {
                const btnDel = document.createElement('button');
                btnDel.className = 'sm ghost';
                btnDel.textContent = isChanged(t) ? 'Undo my changes' : 'Delete';
                btnDel.addEventListener('click', async () => {
                    const r = await call('delete-custom-theme', { id: t.id });
                    if (r && r.ok) {
                        state.customThemes = r.customThemes || [];
                        state.activeThemeId = r.activeThemeId || null;
                        updateHeader();
                        renderQuickThemes();
                        renderThemesList();
                        showNotice(r.restored ? `"${findTheme(t.id)?.name || t.name}" is as it was made again.` : `Deleted "${t.name}".`, 'good');
                    }
                });
                actions.appendChild(btnDel);
            }

            row.appendChild(head);
            if (meta.textContent) row.appendChild(meta);
            row.appendChild(actions);
            el.themesList.appendChild(row);
        }
    }

    function renderEditorPills(container, items, selectedSet) {
        container.textContent = '';
        for (const item of items) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'pill' + (selectedSet.has(item) ? ' active' : '');
            b.textContent = item.replace(/_/g, ' ');
            b.addEventListener('click', () => {
                if (selectedSet.has(item)) selectedSet.delete(item);
                else selectedSet.add(item);
                b.classList.toggle('active', selectedSet.has(item));
            });
            container.appendChild(b);
        }
    }

    function populateLinkedBgSelect(selectedFile) {
        el.edLinkedBg.textContent = '';
        const none = document.createElement('option');
        none.value = '';
        none.textContent = 'None';
        el.edLinkedBg.appendChild(none);
        const add = (file, label = file) => {
            const opt = document.createElement('option');
            opt.value = file;
            opt.textContent = label;
            el.edLinkedBg.appendChild(opt);
        };
        // The one that is linked is always in the list, or saving would drop it.
        if (selectedFile) add(selectedFile);
        el.edLinkedBg.value = selectedFile || '';
        call('all-backgrounds').then(res => {
            if (!res?.ok) return;
            const chosen = el.edLinkedBg.value;
            for (const file of res.files) if (file !== selectedFile) add(file);
            if (selectedFile && !res.files.includes(selectedFile)) el.edLinkedBg.options[1].textContent = `${selectedFile} (isn't there any more)`;
            el.edLinkedBg.value = chosen;
        });
    }

    const colorControls = () => ({ body: el.edBody.value, quote: el.edQuote.value, chat: el.edChatHex.value, alpha: el.edChatAlpha.value, blur: el.edBlurHex.value, border: el.edBorderHex.value });

    function buildEditorThemeObject() {
        const base = state.edBase || {}, old = base.palette || {}, was = state.edStart || {}, now = colorControls();
        const chatAlpha = Number(now.alpha) || 0.84;
        const alphaOf = (color, fallback) => colorToHexAndAlpha(color, '#000000', fallback).alpha;
        // A colour is made anew only when one of its controls was moved.
        const keep = (key, controls, make) => (old[key] && controls.every(c => now[c] === was[c]) ? old[key] : make());
        return {
            ...base,
            id: state.editingId || '',
            name: el.edName.value.trim(),
            badge: el.edBadge.value.trim() || 'Custom',
            description: el.edDesc.value.trim(),
            builtin: false,
            triggers: {
                ...(base.triggers || {}),
                eras: Array.from(state.edEras),
                locations: Array.from(state.edLocs),
                keywords: el.edKeywords.value.split(',').map(s => s.trim()).filter(Boolean),
                priority: Number(el.edPriority.value),
            },
            palette: {
                em: '#b4b4c0',
                shadow: 'rgba(0, 0, 0, 0.55)',
                ...old,
                body: now.body,
                quote: now.quote,
                underline: keep('underline', ['quote'], () => now.quote),
                chatTint: keep('chatTint', ['chat', 'alpha'], () => hexToRgba(now.chat, chatAlpha)),
                blurTint: keep('blurTint', ['blur', 'alpha'], () => hexToRgba(now.blur, Math.min(0.98, chatAlpha + 0.04))),
                userMes: keep('userMes', ['blur'], () => hexToRgba(now.blur, alphaOf(old.userMes, 0.56))),
                botMes: keep('botMes', ['chat'], () => hexToRgba(now.chat, alphaOf(old.botMes, 0.54))),
                border: keep('border', ['border'], () => hexToRgba(now.border, alphaOf(old.border, 0.35))),
                accentGlow: keep('accentGlow', ['quote'], () => hexToRgba(now.quote, 0.16)),
                blurPx: Number(el.edBlurPx.value) || 0,
            },
            style: {
                font: el.edFont.value,
                frame: el.edFrame.value,
                ambient: el.edAmbient.value,
                radiusPx: Number(el.edRadiusPx.value) || 0,
            },
            linkedBackground: el.edLinkedBg.value,
            customCss: el.edCustomCss.value,
        };
    }

    function schedulePreview() {
        if (state.previewTimer) clearTimeout(state.previewTimer);
        state.previewTimer = setTimeout(async () => {
            state.previewTimer = null;
            if (el.themeEditorModal.hidden) return;
            const draft = buildEditorThemeObject();
            if (!draft.name) draft.name = 'Preview';
            const res = await call('preview-theme', { theme: draft });
            if (res && res.ok) {
                state.previewed = true;
                el.edContrast.textContent = res.bodyContrast ? `Text contrast: ${res.bodyContrast}:1` : '';
                if (Array.isArray(res.warnings) && res.warnings.length > 0) {
                    el.edCssWarn.hidden = false;
                    el.edCssWarn.textContent = `Sanitized: ${res.warnings.join('; ')}`;
                } else {
                    el.edCssWarn.hidden = true;
                    el.edCssWarn.textContent = '';
                }
            }
        }, 120);
    }

    function openEditor(themeObj, opts = {}) {
        const t = themeObj || {
            id: '',
            name: '',
            badge: 'Custom',
            description: '',
            triggers: { eras: [], locations: [], keywords: [], priority: 75 },
            palette: {
                body: '#e8e8ee', quote: '#d8a24a', chatTint: 'rgba(18, 18, 24, 0.84)',
                blurTint: 'rgba(22, 22, 28, 0.88)', border: 'rgba(216, 162, 74, 0.35)', blurPx: 10,
            },
            style: { font: 'sans', frame: 'soft', ambient: 'none', radiusPx: 12 },
            linkedBackground: '',
            customCss: '',
        };
        state.editingId = opts.isNew ? '' : (t.id || '');
        state.edBase = JSON.parse(JSON.stringify(t));
        el.edTitle.textContent = opts.isNew ? 'New theme' : `Edit ${t.name}`;
        el.edName.value = t.name || '';
        el.edBadge.value = t.badge || 'Custom';
        el.edDesc.value = t.description || '';
        state.edEras = new Set(t.triggers?.eras || []);
        state.edLocs = new Set(t.triggers?.locations || []);
        renderEditorPills(el.edEras, ALL_ERAS, state.edEras);
        renderEditorPills(el.edLocations, ALL_LOCS, state.edLocs);
        el.edKeywords.value = (t.triggers?.keywords || []).join(', ');
        el.edPriority.value = String(t.triggers?.priority ?? 75);
        el.edPriorityVal.textContent = el.edPriority.value;
        populateLinkedBgSelect(t.linkedBackground || '');

        el.edBody.value = colorToHexAndAlpha(t.palette?.body, '#e8e8ee', 1).hex;
        el.edQuote.value = colorToHexAndAlpha(t.palette?.quote, '#d8a24a', 1).hex;
        const chatC = colorToHexAndAlpha(t.palette?.chatTint, '#121218', 0.84);
        el.edChatHex.value = chatC.hex;
        el.edChatAlpha.value = String(Math.max(0.45, Math.min(0.98, chatC.alpha)));
        el.edChatAlphaVal.textContent = Number(el.edChatAlpha.value).toFixed(2);
        el.edBlurHex.value = colorToHexAndAlpha(t.palette?.blurTint, '#16161c', 0.88).hex;
        el.edBorderHex.value = colorToHexAndAlpha(t.palette?.border, '#d8a24a', 0.35).hex;
        el.edBlurPx.value = String(t.palette?.blurPx ?? 10);
        el.edBlurVal.textContent = el.edBlurPx.value;
        el.edRadiusPx.value = String(t.style?.radiusPx ?? 10);
        el.edRadiusVal.textContent = el.edRadiusPx.value;
        el.edFont.value = t.style?.font || 'sans';
        el.edFrame.value = t.style?.frame || 'soft';
        el.edAmbient.value = t.style?.ambient || 'none';
        el.edCustomCss.value = t.customCss || '';
        el.edCssWarn.hidden = true;
        el.edErr.hidden = true;
        el.edContrast.textContent = '';

        state.edStart = colorControls();
        el.themeEditorModal.hidden = false;
        if (opts.previewNow) schedulePreview();
    }

    async function closeEditor() {
        if (state.previewTimer) { clearTimeout(state.previewTimer); state.previewTimer = null; }
        el.themeEditorModal.hidden = true;
        state.previewed = false;
        await call('preview-theme', { theme: null });
    }

    async function applyTheme(themeId) {
        const res = await call('apply-theme', {
            themeId,
            applyLinkedBg: Boolean(state.settings.autoApplyLinkedBg),
        });
        if (!res || !res.ok) {
            showNotice(res?.error || 'Could not apply theme.', 'bad');
            return;
        }
        state.activeThemeId = res.themeId;
        state.bgUndoStack = res.bgUndoStack || state.bgUndoStack;
        el.suggestBar.hidden = true;
        updateHeader();
        renderQuickThemes();
        renderThemesList();
        const t = findTheme(res.themeId);
        const warnNote = res.warnings?.length ? ` (${res.warnings.length} CSS rules sanitized)` : '';
        showNotice(`Applied "${t?.name || res.themeId}"${warnNote}.`, 'good');
    }

    async function detectNow() {
        el.btnDetect.disabled = true;
        try {
            const res = await call('detect-now');
            if (!res || !res.ok) {
                showNotice(res?.error || 'Detection failed.', 'bad');
                return;
            }
            state.lastDetection = res.detection;
            state.bgChips = Array.isArray(res.detection?.sceneryChips) ? res.detection.sceneryChips.map(c => ({ ...c })) : [];
            if (res.currentBg) el.currentBgLabel.textContent = `BG: ${res.currentBg}`;
            if (res.localBackgrounds) {
                state.localBgMatched = res.localBackgrounds.matched || [];
                state.localBgOthers = res.localBackgrounds.others || [];
                state.localBgTotal = res.localBackgrounds.total || 0;
            }
            renderDetection();
            renderBgChips();
            renderLocalBackgrounds();
        } finally {
            el.btnDetect.disabled = false;
        }
    }

    async function loadLocalBackgrounds() {
        const res = await call('list-local-backgrounds', { chips: state.bgChips });
        if (!res || !res.ok) return;
        state.localBgMatched = res.matched || [];
        state.localBgOthers = res.others || [];
        state.localBgTotal = res.total || 0;
        renderLocalBackgrounds();
    }

    function wireEvents() {
        for (const btn of [el.modeManual, el.modeSuggest, el.modeAuto]) {
            btn.addEventListener('click', () => {
                state.settings.mode = btn.dataset.mode;
                call('save-settings', { mode: state.settings.mode });
                updateHeader();
            });
        }
        el.btnHelp.addEventListener('click', () => showHelp(el.helpBox.hidden));
        el.btnHelpOk.addEventListener('click', () => { showHelp(false); call('save-settings', { helpSeen: true }); });
        el.btnEditNow.addEventListener('click', () => { const t = state.activeThemeId && findTheme(state.activeThemeId); if (t) openEditor(t, { isNew: false }); });
        el.btnPin.addEventListener('click', () => {
            state.settings.pinned = !state.settings.pinned;
            call('save-settings', { pinned: state.settings.pinned });
            updateHeader();
        });
        el.btnReset.addEventListener('click', async () => {
            const res = await call('clear-theme');
            const wasAuto = state.settings.mode === 'auto';
            if (res?.mode) state.settings.mode = res.mode;
            state.activeThemeId = null;
            updateHeader();
            renderQuickThemes();
            renderThemesList();
            showNotice(wasAuto ? 'Theme turned off, and Auto too.' : 'Theme turned off.', 'good');
        });
        el.btnSuggestApply.addEventListener('click', () => {
            if (state.suggestedDetection?.themeId) applyTheme(state.suggestedDetection.themeId);
        });
        el.btnSuggestDismiss.addEventListener('click', () => { el.suggestBar.hidden = true; });

        for (const [btn, tab] of [[el.tabScene, 'scene'], [el.tabBg, 'bg'], [el.tabThemes, 'themes']]) {
            btn.addEventListener('click', () => {
                state.tab = tab;
                updateTabs();
                if (tab === 'bg') loadLocalBackgrounds();
                if (tab === 'themes') renderThemesList();
            });
        }

        el.btnDetect.addEventListener('click', detectNow);
        el.btnApplyDetected.addEventListener('click', () => {
            if (state.lastDetection?.themeId) applyTheme(state.lastDetection.themeId);
        });
        el.chkAmbient.addEventListener('change', () => {
            state.settings.ambientEnabled = el.chkAmbient.checked;
            call('save-settings', { ambientEnabled: el.chkAmbient.checked });
        });
        el.chkAutoBg.addEventListener('change', () => {
            state.settings.autoApplyLinkedBg = el.chkAutoBg.checked;
            call('save-settings', { autoApplyLinkedBg: el.chkAutoBg.checked });
        });

        el.btnUndoBg.addEventListener('click', async () => {
            const res = await call('undo-bg');
            if (!res || !res.ok) {
                if (Array.isArray(res?.bgUndoStack)) state.bgUndoStack = res.bgUndoStack;
                updateHeader();
                showNotice(res?.error || 'Could not restore background.', 'bad');
                return;
            }
            state.bgUndoStack = res.bgUndoStack || [];
            el.currentBgLabel.textContent = `BG: ${res.bg}`;
            updateHeader();
            showNotice(`Restored background "${res.bg}".${res.chatLocked ? LOCKED : ''}`, res.chatLocked ? '' : 'good');
        });

        el.btnBgSearch.addEventListener('click', runOnlineBgSearch);
        el.bgQuery.addEventListener('keydown', e => {
            if (e.key === 'Enter') runOnlineBgSearch();
        });
        el.styleSel.addEventListener('change', () => {
            state.settings.style = el.styleSel.value;
            call('save-settings', { style: el.styleSel.value });
        });
        el.ratingSel.addEventListener('change', () => {
            state.settings.rating = el.ratingSel.value;
            call('save-settings', { rating: el.ratingSel.value });
        });
        el.btnBgSources.addEventListener('click', () => {
            el.bgSourcesPop.hidden = !el.bgSourcesPop.hidden;
        });

        el.btnNewTheme.addEventListener('click', () => openEditor(null, { isNew: true }));
        el.btnImportTheme.addEventListener('click', () => el.importFileInput.click());
        el.importFileInput.addEventListener('change', () => {
            const f = el.importFileInput.files?.[0];
            el.importFileInput.value = '';
            if (!f) return;
            const reader = new FileReader();
            reader.onload = async () => {
                const res = await call('import-theme', { json: String(reader.result || '') });
                if (!res || !res.ok) {
                    showNotice(res?.error || 'Could not import theme JSON.', 'bad');
                    return;
                }
                state.customThemes = res.customThemes || [];
                renderQuickThemes();
                renderThemesList();
                showNotice(`Imported "${res.theme?.name}".`, 'good');
            };
            reader.readAsText(f);
        });

        el.btnEdClose.addEventListener('click', closeEditor);
        el.btnEdCancel.addEventListener('click', closeEditor);
        for (const inp of [el.edBody, el.edQuote, el.edChatHex, el.edBlurHex, el.edBorderHex, el.edFont, el.edFrame, el.edAmbient, el.edCustomCss]) {
            inp.addEventListener('input', schedulePreview);
            inp.addEventListener('change', schedulePreview);
        }
        el.edPriority.addEventListener('input', () => { el.edPriorityVal.textContent = el.edPriority.value; });
        el.edChatAlpha.addEventListener('input', () => {
            el.edChatAlphaVal.textContent = Number(el.edChatAlpha.value).toFixed(2);
            schedulePreview();
        });
        el.edBlurPx.addEventListener('input', () => {
            el.edBlurVal.textContent = el.edBlurPx.value;
            schedulePreview();
        });
        el.edRadiusPx.addEventListener('input', () => {
            el.edRadiusVal.textContent = el.edRadiusPx.value;
            schedulePreview();
        });

        el.btnEdSave.addEventListener('click', async () => {
            const draft = buildEditorThemeObject();
            if (!draft.name) {
                el.edErr.hidden = false;
                el.edErr.textContent = 'Please enter a theme name.';
                return;
            }
            el.edErr.hidden = true;
            const res = await call('save-custom-theme', { theme: draft, applyNow: true });
            if (!res || !res.ok) {
                el.edErr.hidden = false;
                el.edErr.textContent = res?.error || 'Could not save theme.';
                return;
            }
            state.customThemes = res.customThemes || [];
            state.activeThemeId = res.activeThemeId || res.theme?.id || null;
            el.themeEditorModal.hidden = true;
            state.previewed = false;
            updateHeader();
            renderQuickThemes();
            renderThemesList();
            const warnNote = res.warnings?.length ? ` (${res.warnings.length} unsafe CSS rules stripped)` : '';
            showNotice(`Saved & applied "${res.theme?.name}"${warnNote}.`, 'good');
        });
    }

    function handleMessage(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'scene-suggest' && msg.detection) {
            state.suggestedDetection = msg.detection;
            el.suggestText.textContent = `Scene looks like ${msg.detection.themeName}`;
            el.suggestBar.hidden = false;
        } else if (msg.type === 'theme-auto-applied' && msg.detection) {
            state.lastDetection = msg.detection;
            state.activeThemeId = msg.themeId;
            renderDetection();
            updateHeader();
            renderQuickThemes();
            showNotice(`Auto-switched vibe to "${msg.detection.themeName}".`, 'good');
        } else if (msg.type === 'theme-cleared') {
            state.activeThemeId = null;
            if (msg.mode) state.settings.mode = msg.mode;
            updateHeader();
            renderQuickThemes();
            renderThemesList();
        } else if (msg.type === 'bg-changed') {
            if (Array.isArray(msg.bgUndoStack)) state.bgUndoStack = msg.bgUndoStack;
            if (msg.bg) el.currentBgLabel.textContent = `BG: ${msg.bg}`;
            updateHeader();
        } else if (msg.type === 'profile-switched') {
            state.lastDetection = null;
            renderDetection();
            loadLocalBackgrounds();
        }
    }

    async function boot() {
        wireEvents();
        setInterval(() => {
            if (el.themeEditorModal.hidden) return;
            call('preview-open').then(res => { if (!res?.ok && state.previewed) schedulePreview(); }, () => { /* turned off */ });
        }, 2000);
        window.desktopPanel.onMessage(handleMessage);
        const init = await call('init');
        if (!init || !init.ok) {
            showNotice(init?.error || 'Could not initialize Scene Atmosphere.', 'bad');
            return;
        }
        state.settings = init.settings || state.settings;
        state.builtinThemes = Array.isArray(init.builtinThemes) ? init.builtinThemes : [];
        state.customThemes = Array.isArray(init.customThemes) ? init.customThemes : [];
        state.providers = Array.isArray(init.providers) ? init.providers : [];
        state.activeThemeId = init.activeThemeId || null;
        state.lastDetection = init.lastDetection || null;
        state.bgUndoStack = Array.isArray(init.bgUndoStack) ? init.bgUndoStack : [];
        state.localBgTotal = init.localBgCount || 0;

        el.styleSel.value = state.settings.style || 'anime';
        el.ratingSel.value = state.settings.rating || 'safe';
        renderBgSourcesPop();
        updateHeader();
        updateTabs();
        renderDetection();
        renderQuickThemes();
        renderThemesList();
        showHelp(!state.settings.helpSeen);
    }

    boot();
})();
