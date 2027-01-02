(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const inv = (ch, ...args) => window.desktopPanel.invoke(ch, ...args);
    let state = null;
    let activeTab = 'player';
    let favFilter = 'all';
    let editingScriptId = '';
    let pendingPreview = null;
    const listSigs = {};
    const changedSig = (key, data) => {
        const sig = JSON.stringify(data);
        if (listSigs[key] === sig) return false;
        listSigs[key] = sig;
        return true;
    };

    function showErr(e) {
        $('errText').textContent = e ? String(e.message || e) : '';
    }

    function setTab(tab) {
        activeTab = tab;
        for (const b of $('panelTabs').querySelectorAll('[data-tab]')) {
            b.classList.toggle('on', b.dataset.tab === tab);
        }
        for (const p of document.querySelectorAll('.tab-pane')) {
            p.hidden = p.id !== `tab-${tab}`;
        }
        if (tab === 'ext') inv('refreshChromeExtensions').then(render).catch(() => {});
    }

    function fmt(sec) {
        const n = Number(sec);
        if (!Number.isFinite(n) || n < 0) return '0:00';
        const total = Math.floor(n);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = String(total % 60).padStart(2, '0');
        return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
    }

    function renderPower(s) {
        const pw = s.power || {};
        const dec = pw.declutter || {};
        $('chkAdBlock').checked = pw.adBlock !== false;
        $('chkGhost').checked = Boolean(pw.ghostPlay);
        $('chkNeverNag').checked = pw.neverNag !== false;
        $('statAds').textContent = s.stats?.blockedAds ? `(${s.stats.blockedAds} blocked)` : '';
        $('statHist').textContent = s.stats?.blockedHistory ? `(${s.stats.blockedHistory} blocked)` : '';

        $('chkSB').checked = pw.sponsorBlock !== false;
        const cats = new Set(pw.sbCategories || []);
        for (const b of $('sbCatBtns').querySelectorAll('[data-sb]')) {
            b.classList.toggle('on', cats.has(b.dataset.sb));
        }
        $('chkRYD').checked = pw.returnDislike !== false;
        $('rydInfo').textContent = s.dislike?.formatted ? `(${s.dislike.formatted} dislikes)` : '';
        $('chkDeArrow').checked = Boolean(pw.deArrow);

        $('selQuality').value = pw.rememberQuality || 'auto';
        $('selSpeed').value = String(pw.rememberSpeed || 1);
        $('chkRemRepeat').checked = Boolean(pw.rememberRepeat);
        $('chkOrigAudio').checked = pw.forceOriginalAudio !== false;
        $('selStartPage').value = pw.startPage || 'home';

        $('chkHideShorts').checked = Boolean(dec.hideShorts);
        $('chkHideEnd').checked = dec.hideEndScreens !== false;
        $('chkHideInfo').checked = dec.hideInfoCards !== false;
        $('chkHideHover').checked = Boolean(dec.hideHoverPreviews);
        $('chkHideGlow').checked = Boolean(dec.hideAmbientGlow);

        const ab = s.abLoop;
        if (ab && (ab.a != null || ab.b != null)) {
            $('abStatus').textContent = ab.active
                ? `Looping ${fmt(ab.a)} -> ${fmt(ab.b)}`
                : `A: ${ab.a != null ? fmt(ab.a) : '-'}  B: ${ab.b != null ? fmt(ab.b) : '-'}`;
        } else {
            $('abStatus').textContent = 'No A-B loop set for current video.';
        }

        const box = $('bmList');
        const bms = Array.isArray(s.bookmarks) ? s.bookmarks : [];
        if (!changedSig('bm', bms)) return;
        box.replaceChildren();
        if (!bms.length) {
            const empty = document.createElement('div');
            empty.className = 'status';
            empty.textContent = 'No bookmarks on this video yet.';
            box.appendChild(empty);
            return;
        }
        for (const bm of bms) {
            const row = document.createElement('div');
            row.className = 'item';
            const meta = document.createElement('div');
            meta.className = 'item-meta';
            const t = document.createElement('div');
            t.className = 'item-title';
            t.textContent = bm.label;
            const sub = document.createElement('div');
            sub.className = 'item-sub';
            sub.textContent = fmt(bm.time);
            meta.append(t, sub);
            const bJump = document.createElement('button');
            bJump.type = 'button';
            bJump.className = 'sm';
            bJump.textContent = 'Jump';
            bJump.onclick = () => inv('bmJump', bm.time).then(render, showErr);
            const bDel = document.createElement('button');
            bDel.type = 'button';
            bDel.className = 'sm';
            bDel.textContent = '×';
            bDel.onclick = () => inv('bmRemove', bm.id).then(render, showErr);
            row.append(meta, bJump, bDel);
            box.appendChild(row);
        }
    }

    function renderAudio(s) {
        const a = s.audio || {};
        const v = s.visual || {};
        $('chkNorm').checked = Boolean(a.normalize);
        for (const b of $('eqPresetBtns').querySelectorAll('[data-eq]')) {
            b.classList.toggle('on', b.dataset.eq === a.eqPreset);
        }
        const bands = Array.isArray(a.eqBands) ? a.eqBands : [0, 0, 0, 0, 0];
        for (const sl of document.querySelectorAll('.eq-band')) {
            const i = Number(sl.dataset.band);
            const db = Math.round(Number(bands[i]) || 0);
            if (document.activeElement !== sl) sl.value = String(db);
            $(`eqVal${i}`).textContent = `${db > 0 ? '+' : ''}${db}dB`;
        }
        $('chkPauseMute').checked = Boolean(a.pauseWhenMuted);
        $('chkAutoDuck').checked = Boolean(a.autoDuck);
        const dl = Math.round((Number(a.duckLevel) || 0.2) * 100);
        if (document.activeElement !== $('duckLevel')) $('duckLevel').value = String(dl);
        $('duckLevelVal').textContent = `${dl}%`;

        $('sleepStatus').textContent = s.sleepRemainingSec > 0
            ? `Fading out in ${fmt(s.sleepRemainingSec)}`
            : 'Sleep timer off.';

        $('chkAdaptColor').checked = v.adaptiveColor !== false;
        const iop = Math.round((Number(v.pillHoverOpacity) || 1) * 100);
        if (document.activeElement !== $('pillIdleOp')) $('pillIdleOp').value = String(iop);
        $('pillIdleOpVal').textContent = `${iop}%`;
        $('chkPillLock').checked = Boolean(v.pillLocked);
        $('chkHotkeys').checked = v.hotkeysEnabled !== false;
        $('chkMediaKeys').checked = Boolean(v.mediaKeysEnabled);

        const box = $('panelLyricsList');
        const lyr = s.lyrics;
        if (!changedSig('lyrics', lyr ? [lyr.trackName, lyr.activeIndex, lyr.lines?.length || 0, lyr.lines?.[0]?.text || ''] : null)) return;
        box.replaceChildren();
        if (!lyr || !Array.isArray(lyr.lines) || !lyr.lines.length) {
            const empty = document.createElement('div');
            empty.className = 'status';
            empty.textContent = 'No synced lyrics loaded for this track.';
            box.appendChild(empty);
            return;
        }
        lyr.lines.forEach((line, idx) => {
            const row = document.createElement('div');
            row.className = 'item';
            if (idx === lyr.activeIndex) row.style.borderColor = 'var(--accent)';
            row.style.cursor = line.time >= 0 ? 'pointer' : 'default';
            const t = document.createElement('div');
            t.className = 'item-title';
            t.style.fontWeight = idx === lyr.activeIndex ? '700' : '400';
            t.textContent = line.text;
            row.appendChild(t);
            if (line.time >= 0) {
                row.onclick = () => inv('cmd', 'seek', { seconds: line.time }).then(render, showErr);
            }
            box.appendChild(row);
        });
    }

    function renderExtensions(s) {
        const crxBox = $('crxList');
        const exts = Array.isArray(s.chromeExtensions) ? s.chromeExtensions : [];
        if (changedSig('crx', exts)) {
            crxBox.replaceChildren();
            if (!exts.length) {
                const empty = document.createElement('div');
                empty.className = 'status';
                empty.textContent = 'No Chrome Web Store extensions installed yet.';
                crxBox.appendChild(empty);
            } else {
                for (const ext of exts) {
                    const row = document.createElement('div');
                    row.className = 'item';
                    const meta = document.createElement('div');
                    meta.className = 'item-meta';
                    const t = document.createElement('div');
                    t.className = 'item-title';
                    t.textContent = ext.name || ext.id;
                    const sub = document.createElement('div');
                    sub.className = 'item-sub';
                    sub.textContent = `v${ext.version || '?'} • ${ext.enabled ? 'Mirrored to YouTube' : 'Turned off'}`;
                    meta.append(t, sub);
                    const chip = document.createElement('span');
                    chip.className = 'chip';
                    chip.textContent = ext.enabled ? 'On' : 'Off';
                    row.append(meta, chip);
                    crxBox.appendChild(row);
                }
            }
        }

        const usBox = $('usList');
        const scripts = Array.isArray(s.userscripts) ? s.userscripts : [];
        if (!changedSig('us', scripts.map(x => [x.id, x.enabled, x.meta?.name, x.meta?.version, x.status, x.error]))) return;
        usBox.replaceChildren();
        if (!scripts.length) {
            const empty = document.createElement('div');
            empty.className = 'status';
            empty.textContent = 'No userscripts installed yet. Paste, import, or fetch a .user.js above.';
            usBox.appendChild(empty);
            return;
        }
        for (const sc of scripts) {
            const row = document.createElement('div');
            row.className = 'item';
            const meta = document.createElement('div');
            meta.className = 'item-meta';
            const t = document.createElement('div');
            t.className = 'item-title';
            t.textContent = `${sc.meta?.name || sc.id} (v${sc.meta?.version || '1.0'})`;
            const sub = document.createElement('div');
            sub.className = 'item-sub';
            sub.textContent = sc.error
                ? `Error: ${sc.error}`
                : (sc.status === 'ran' ? 'Active on current page' : (sc.enabled ? 'Ready (waiting for match)' : 'Disabled'));
            meta.append(t, sub);
            const bTog = document.createElement('button');
            bTog.type = 'button';
            bTog.className = 'sm' + (sc.enabled ? ' on' : '');
            bTog.textContent = sc.enabled ? 'On' : 'Off';
            bTog.onclick = () => inv('usToggle', sc.id, !sc.enabled).then(render, showErr);
            const bEdit = document.createElement('button');
            bEdit.type = 'button';
            bEdit.className = 'sm';
            bEdit.textContent = 'Edit';
            bEdit.onclick = () => {
                const fresh = state?.userscripts?.find(u => u.id === sc.id) || sc;
                editingScriptId = fresh.id;
                $('usCodeIn').value = fresh.code || '';
                $('usEditorWrap').hidden = false;
            };
            const bDel = document.createElement('button');
            bDel.type = 'button';
            bDel.className = 'sm';
            bDel.textContent = '×';
            bDel.onclick = () => inv('usRemove', sc.id).then(render, showErr);
            row.append(meta, bTog, bEdit, bDel);
            usBox.appendChild(row);
        }
    }

    function renderPins(s) {
        const ctx = s.context || {};
        if (ctx.avatar) {
            const parts = [`Character: ${ctx.charName || ctx.avatar}`];
            if (ctx.chatId) parts.push(`Chat: ${ctx.chatId}`);
            $('ctxInfo').textContent = parts.join(' • ');
        } else {
            $('ctxInfo').textContent = 'Open a SillyTavern character/chat to pin media to it.';
        }
        $('btnPinChar').disabled = !ctx.avatar;
        $('btnPinChat').disabled = !(ctx.avatar && ctx.chatId);

        for (const b of $('pinBehBtns').querySelectorAll('[data-pbeh]')) {
            b.classList.toggle('on', b.dataset.pbeh === s.pinBehavior);
        }

        const box = $('pinList');
        const items = Array.isArray(s.pins) ? s.pins : [];
        if (!changedSig('pins', items)) return;
        box.replaceChildren();
        if (!items.length) {
            const empty = document.createElement('div');
            empty.className = 'status';
            empty.textContent = 'No pinned characters or chats yet.';
            box.appendChild(empty);
            return;
        }
        for (const p of items) {
            const row = document.createElement('div');
            row.className = 'item';
            const meta = document.createElement('div');
            meta.className = 'item-meta';
            const t = document.createElement('div');
            t.className = 'item-title';
            t.textContent = p.title;
            const sub = document.createElement('div');
            sub.className = 'item-sub';
            sub.textContent = `${p.scope === 'chat' ? 'Chat' : 'Char'}: ${p.label || p.key} (${p.mode})`;
            meta.append(t, sub);
            const bPlay = document.createElement('button');
            bPlay.type = 'button';
            bPlay.className = 'sm';
            bPlay.textContent = 'Play';
            bPlay.onclick = () => inv('pinApply', p).then(render, showErr);
            const bDel = document.createElement('button');
            bDel.type = 'button';
            bDel.className = 'sm';
            bDel.textContent = '×';
            bDel.title = 'Unpin';
            bDel.onclick = () => inv('pinRemove', { scope: p.scope, key: p.key }).then(render, showErr);
            row.append(meta, bPlay, bDel);
            box.appendChild(row);
        }
    }

    function renderFavorites(s) {
        const box = $('favList');
        const all = Array.isArray(s.favorites) ? s.favorites : [];
        const items = favFilter === 'all' ? all : all.filter(x => x.tag === favFilter);
        if (!changedSig('favs', [favFilter, items.map(x => [x.id, x.title, x.site, x.tag, x.preferredMode])])) return;
        box.replaceChildren();
        if (!items.length) {
            const empty = document.createElement('div');
            empty.className = 'status';
            empty.textContent = all.length ? 'No favorites match this filter.' : 'No favorites saved yet.';
            box.appendChild(empty);
            return;
        }
        for (const item of items) {
            const row = document.createElement('div');
            row.className = 'item';
            const meta = document.createElement('div');
            meta.className = 'item-meta';
            const t = document.createElement('div');
            t.className = 'item-title';
            t.textContent = item.title;
            const sub = document.createElement('div');
            sub.className = 'item-sub';
            sub.textContent = `${item.site === 'music' ? 'YT Music' : 'YouTube'} • ${item.preferredMode}`;
            meta.append(t, sub);
            const chip = document.createElement('span');
            chip.className = 'chip';
            chip.textContent = item.tag;
            const bPlay = document.createElement('button');
            bPlay.type = 'button';
            bPlay.className = 'sm';
            bPlay.textContent = 'Play';
            bPlay.onclick = () => inv('favPlay', item.id).then(render, showErr);
            const bDel = document.createElement('button');
            bDel.type = 'button';
            bDel.className = 'sm';
            bDel.textContent = '×';
            bDel.title = 'Remove';
            bDel.onclick = () => inv('favRemove', item.id).then(render, showErr);
            row.append(meta, chip, bPlay, bDel);
            box.appendChild(row);
        }
    }

    function render(s) {
        if (!s || typeof s !== 'object') return;
        state = s;
        $('siteBadge').textContent = s.site === 'music' ? 'YouTube Music' : 'YouTube';
        $('btnYT').classList.toggle('on', s.site !== 'music');
        $('btnYTM').classList.toggle('on', s.site === 'music');

        const p = s.playback || {};
        $('nowTitle').textContent = p.title || (s.loaded ? (s.url || 'Loaded') : 'Not loaded yet');
        $('nowSub').textContent = p.author || (s.loaded ? `Mode: ${s.mode}` : 'Pick a mode or enter a URL above');
        if (p.thumbnail) {
            if ($('nowThumb').getAttribute('src') !== p.thumbnail) $('nowThumb').src = p.thumbnail;
            $('nowThumb').hidden = false;
        } else {
            $('nowThumb').hidden = true;
        }
        $('btnPlay').textContent = p.playing ? 'Pause' : 'Play';
        $('btnMute').classList.toggle('on', Boolean(p.muted));

        for (const b of $('modeBtns').querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === s.mode);
        for (const b of $('cornerBtns').querySelectorAll('[data-corner]')) b.classList.toggle('on', b.dataset.corner === s.pip?.corner);
        for (const b of $('splitBtns').querySelectorAll('[data-split]')) b.classList.toggle('on', b.dataset.split === s.split?.side);
        for (const b of $('clarityBtns').querySelectorAll('[data-clarity]')) b.classList.toggle('on', b.dataset.clarity === s.bg?.clarity);
        for (const b of $('fitBtns').querySelectorAll('[data-fit]')) b.classList.toggle('on', b.dataset.fit === s.bg?.fit);

        const dimPct = Math.round((Number(s.bg?.dim) || 0) * 100);
        if (document.activeElement !== $('bgDim')) $('bgDim').value = String(dimPct);
        $('bgDimVal').textContent = `${dimPct}%`;

        const blurPx = Math.round(Number(s.bg?.blur) || 0);
        if (document.activeElement !== $('bgBlur')) $('bgBlur').value = String(blurPx);
        $('bgBlurVal').textContent = `${blurPx}px`;

        const chatOp = Math.round((Number(s.bg?.chatOpacity) || 0.78) * 100);
        if (document.activeElement !== $('bgChatOp')) $('bgChatOp').value = String(chatOp);
        $('bgChatOpVal').textContent = `${chatOp}%`;

        $('chkBgMute').checked = Boolean(s.bg?.autoMute);
        const hasAmb = s.bg?.ambientVolume !== null && s.bg?.ambientVolume !== undefined;
        $('chkAmbVol').checked = hasAmb;
        const ambPct = Math.round((hasAmb ? Number(s.bg.ambientVolume) : 0.25) * 100);
        if (document.activeElement !== $('bgAmbVol')) $('bgAmbVol').value = String(ambPct);
        $('bgAmbVolVal').textContent = `${ambPct}%`;
        $('bgAmbVol').disabled = !hasAmb;

        $('chkResume').checked = s.resume?.enabled !== false;
        $('chkAutoStart').checked = Boolean(s.resume?.autoStart);
        $('selMinimize').value = s.minimizeAction || 'keep';
        $('btnResumeNow').hidden = !s.resumeOffer;
        if (s.resumeOffer) $('btnResumeNow').textContent = `Resume: ${s.resumeOffer.title.slice(0, 22)}`;

        $('btnPillToggle').textContent = `Floating Pill: ${s.pill?.visible === false ? 'Off' : 'On'}`;

        renderPower(s);
        renderAudio(s);
        renderPins(s);
        renderFavorites(s);
        renderExtensions(s);
    }

    $('panelTabs').addEventListener('click', e => {
        const b = e.target.closest('[data-tab]');
        if (b) setTab(b.dataset.tab);
    });

    $('urlForm').addEventListener('submit', async e => {
        e.preventDefault();
        showErr('');
        try { render(await inv('load', $('urlInput').value)); } catch (err) { showErr(err); }
    });
    $('btnYT').onclick = () => inv('switchSite', 'youtube').then(render, showErr);
    $('btnYTM').onclick = () => inv('switchSite', 'music').then(render, showErr);
    $('btnBack').onclick = () => inv('nav', 'back').catch(showErr);
    $('btnFwd').onclick = () => inv('nav', 'forward').catch(showErr);
    $('btnReload').onclick = () => inv('nav', 'reload').catch(showErr);
    $('btnPrev').onclick = () => inv('cmd', 'prev').then(render, showErr);
    $('btnPlay').onclick = () => inv('cmd', 'togglePlay').then(render, showErr);
    $('btnNext').onclick = () => inv('cmd', 'next').then(render, showErr);
    $('btnMute').onclick = () => inv('cmd', 'toggleMute').then(render, showErr);

    $('modeBtns').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) inv('setMode', b.dataset.mode).then(render, showErr); });
    $('cornerBtns').addEventListener('click', e => { const b = e.target.closest('[data-corner]'); if (b) inv('setPip', { corner: b.dataset.corner }).then(render, showErr); });
    $('sizeBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-size]');
        if (!b) return;
        const [w, h] = b.dataset.size.split('x').map(Number);
        inv('setPip', { width: w, height: h }).then(render, showErr);
    });
    $('splitBtns').addEventListener('click', e => { const b = e.target.closest('[data-split]'); if (b) inv('setSplit', { side: b.dataset.split }).then(render, showErr); });

    $('bgDim').addEventListener('input', () => { $('bgDimVal').textContent = `${$('bgDim').value}%`; inv('setBg', { dim: Number($('bgDim').value) / 100 }).then(render, showErr); });
    $('bgBlur').addEventListener('input', () => { $('bgBlurVal').textContent = `${$('bgBlur').value}px`; inv('setBg', { blur: Number($('bgBlur').value) }).then(render, showErr); });
    $('bgChatOp').addEventListener('input', () => { $('bgChatOpVal').textContent = `${$('bgChatOp').value}%`; inv('setBg', { chatOpacity: Number($('bgChatOp').value) / 100 }).then(render, showErr); });
    $('clarityBtns').addEventListener('click', e => { const b = e.target.closest('[data-clarity]'); if (b) inv('setBg', { clarity: b.dataset.clarity }).then(render, showErr); });
    $('fitBtns').addEventListener('click', e => { const b = e.target.closest('[data-fit]'); if (b) inv('setBg', { fit: b.dataset.fit }).then(render, showErr); });
    $('chkBgMute').addEventListener('change', () => inv('setBg', { autoMute: $('chkBgMute').checked }).then(render, showErr));
    $('chkAmbVol').addEventListener('change', () => inv('setBg', { ambientVolume: $('chkAmbVol').checked ? Number($('bgAmbVol').value) / 100 : null }).then(render, showErr));
    $('bgAmbVol').addEventListener('input', () => { $('bgAmbVolVal').textContent = `${$('bgAmbVol').value}%`; if ($('chkAmbVol').checked) inv('setBg', { ambientVolume: Number($('bgAmbVol').value) / 100 }).then(render, showErr); });

    $('chkResume').addEventListener('change', () => inv('setResume', { enabled: $('chkResume').checked }).then(render, showErr));
    $('chkAutoStart').addEventListener('change', () => inv('setResume', { autoStart: $('chkAutoStart').checked }).then(render, showErr));
    $('selMinimize').addEventListener('change', () => inv('setMinimizeAction', $('selMinimize').value).then(render, showErr));
    $('btnResumeNow').onclick = () => inv('resumeNow').then(render, showErr);
    $('btnPillToggle').onclick = () => inv('setPill', { visible: state?.pill?.visible === false }).then(render, showErr);

    // Power tab handlers
    $('chkAdBlock').addEventListener('change', () => inv('setPower', { adBlock: $('chkAdBlock').checked }).then(render, showErr));
    $('chkGhost').addEventListener('change', () => inv('setPower', { ghostPlay: $('chkGhost').checked }).then(render, showErr));
    $('chkNeverNag').addEventListener('change', () => inv('setPower', { neverNag: $('chkNeverNag').checked }).then(render, showErr));
    $('chkSB').addEventListener('change', () => inv('setPower', { sponsorBlock: $('chkSB').checked }).then(render, showErr));
    $('sbCatBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-sb]');
        if (!b || !state) return;
        const set = new Set(state.power?.sbCategories || []);
        if (set.has(b.dataset.sb)) set.delete(b.dataset.sb); else set.add(b.dataset.sb);
        inv('setPower', { sbCategories: [...set] }).then(render, showErr);
    });
    $('chkRYD').addEventListener('change', () => inv('setPower', { returnDislike: $('chkRYD').checked }).then(render, showErr));
    $('chkDeArrow').addEventListener('change', () => inv('setPower', { deArrow: $('chkDeArrow').checked }).then(render, showErr));
    $('selQuality').addEventListener('change', () => inv('setPower', { rememberQuality: $('selQuality').value }).then(render, showErr));
    $('selSpeed').addEventListener('change', () => inv('setPower', { rememberSpeed: Number($('selSpeed').value) }).then(render, showErr));
    $('chkRemRepeat').addEventListener('change', () => inv('setPower', { rememberRepeat: $('chkRemRepeat').checked }).then(render, showErr));
    $('chkOrigAudio').addEventListener('change', () => inv('setPower', { forceOriginalAudio: $('chkOrigAudio').checked }).then(render, showErr));
    $('selStartPage').addEventListener('change', () => inv('setPower', { startPage: $('selStartPage').value }).then(render, showErr));
    $('btnGoStart').onclick = () => inv('openStartPage').then(render, showErr);
    $('chkHideShorts').addEventListener('change', () => inv('setPower', { declutter: { hideShorts: $('chkHideShorts').checked } }).then(render, showErr));
    $('chkHideEnd').addEventListener('change', () => inv('setPower', { declutter: { hideEndScreens: $('chkHideEnd').checked } }).then(render, showErr));
    $('chkHideInfo').addEventListener('change', () => inv('setPower', { declutter: { hideInfoCards: $('chkHideInfo').checked } }).then(render, showErr));
    $('chkHideHover').addEventListener('change', () => inv('setPower', { declutter: { hideHoverPreviews: $('chkHideHover').checked } }).then(render, showErr));
    $('chkHideGlow').addEventListener('change', () => inv('setPower', { declutter: { hideAmbientGlow: $('chkHideGlow').checked } }).then(render, showErr));
    $('btnSetA').onclick = () => { showErr(''); inv('abSetA').then(render, showErr); };
    $('btnSetB').onclick = () => { showErr(''); inv('abSetB').then(render, showErr); };
    $('btnClearAB').onclick = () => { showErr(''); inv('abClear').then(render, showErr); };
    $('bmForm').addEventListener('submit', e => {
        e.preventDefault();
        showErr('');
        inv('bmAdd', { label: $('bmLabelIn').value }).then(s => { $('bmLabelIn').value = ''; render(s); }, showErr);
    });

    // Audio, Sleep, Glass & Lyrics handlers
    $('chkNorm').addEventListener('change', () => inv('setAudio', { normalize: $('chkNorm').checked }).then(render, showErr));
    $('eqPresetBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-eq]');
        if (b) inv('setAudio', { eqPreset: b.dataset.eq }).then(render, showErr);
    });
    for (const sl of document.querySelectorAll('.eq-band')) {
        sl.addEventListener('input', () => {
            const bands = [...document.querySelectorAll('.eq-band')].map(x => Number(x.value));
            bands.forEach((db, i) => { $(`eqVal${i}`).textContent = `${db > 0 ? '+' : ''}${db}dB`; });
            inv('setAudio', { eqPreset: 'custom', eqBands: bands }).then(render, showErr);
        });
    }
    $('chkPauseMute').addEventListener('change', () => inv('setAudio', { pauseWhenMuted: $('chkPauseMute').checked }).then(render, showErr));
    $('chkAutoDuck').addEventListener('change', () => inv('setAudio', { autoDuck: $('chkAutoDuck').checked }).then(render, showErr));
    $('duckLevel').addEventListener('input', () => {
        $('duckLevelVal').textContent = `${$('duckLevel').value}%`;
        inv('setAudio', { duckLevel: Number($('duckLevel').value) / 100 }).then(render, showErr);
    });
    $('sleepBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-sleep]');
        if (b) inv('sleepStart', Number(b.dataset.sleep)).then(render, showErr);
    });
    $('btnSleepCancel').onclick = () => inv('sleepCancel').then(render, showErr);
    $('chkAdaptColor').addEventListener('change', () => inv('setVisual', { adaptiveColor: $('chkAdaptColor').checked }).then(render, showErr));
    $('pillIdleOp').addEventListener('input', () => {
        $('pillIdleOpVal').textContent = `${$('pillIdleOp').value}%`;
        inv('setVisual', { pillHoverOpacity: Number($('pillIdleOp').value) / 100 }).then(render, showErr);
    });
    $('chkPillLock').addEventListener('change', () => inv('setVisual', { pillLocked: $('chkPillLock').checked }).then(render, showErr));
    $('chkHotkeys').addEventListener('change', () => inv('setVisual', { hotkeysEnabled: $('chkHotkeys').checked }).then(render, showErr));
    $('chkMediaKeys').addEventListener('change', () => inv('setVisual', { mediaKeysEnabled: $('chkMediaKeys').checked }).then(render, showErr));
    $('btnLyricsRefresh').onclick = () => inv('lyricsRefresh').then(render, showErr);

    // Chrome Web Store & Userscript Manager handlers
    $('btnRefreshCrx').onclick = () => inv('refreshChromeExtensions').then(render, showErr);
    $('btnOpenStore').onclick = () => inv('openChromeStore').catch(showErr);
    $('usUrlForm').addEventListener('submit', async e => {
        e.preventDefault();
        showErr('');
        try {
            const prev = await inv('usFetchPreview', $('usUrlIn').value);
            pendingPreview = prev;
            const m = prev.meta || {};
            $('usPreviewMeta').textContent = `${m.name} v${m.version} • Matches: ${(m.match || []).concat(m.include || []).join(', ') || 'YouTube'} • Grants: ${(m.grant || []).join(', ') || 'none'}`;
            $('usPreviewBox').hidden = false;
        } catch (err) { showErr(err); }
    });
    $('btnUsConfirm').onclick = async () => {
        if (!pendingPreview) return;
        showErr('');
        try {
            render(await inv('usSave', { code: pendingPreview.code, sourceUrl: pendingPreview.sourceUrl, enabled: true }));
            pendingPreview = null;
            $('usPreviewBox').hidden = true;
            $('usUrlIn').value = '';
        } catch (err) { showErr(err); }
    };
    $('btnUsCancel').onclick = () => { pendingPreview = null; $('usPreviewBox').hidden = true; };
    $('btnUsImport').onclick = async () => {
        showErr('');
        try {
            const picked = await inv('usImportFile');
            if (!picked) return;
            editingScriptId = '';
            $('usCodeIn').value = picked.code;
            $('usEditorWrap').hidden = false;
        } catch (err) { showErr(err); }
    };
    $('btnUsNew').onclick = () => {
        editingScriptId = '';
        $('usCodeIn').value = `// ==UserScript==\n// @name         My YouTube Tweak\n// @version      1.0\n// @match        *://*.youtube.com/*\n// @grant        GM_addStyle\n// ==/UserScript==\n\nGM_addStyle('/* your CSS here */');\n`;
        $('usEditorWrap').hidden = false;
    };
    $('btnUsSave').onclick = async () => {
        showErr('');
        try {
            render(await inv('usSave', { id: editingScriptId || undefined, code: $('usCodeIn').value, enabled: true }));
            editingScriptId = '';
            $('usEditorWrap').hidden = true;
        } catch (err) { showErr(err); }
    };
    $('btnUsCloseEdit').onclick = () => { editingScriptId = ''; $('usEditorWrap').hidden = true; };

    $('pinBehBtns').addEventListener('click', e => { const b = e.target.closest('[data-pbeh]'); if (b) inv('setPinBehavior', b.dataset.pbeh).then(render, showErr); });
    $('btnPinChar').onclick = () => { showErr(''); inv('pinCurrent', { scope: 'character', mode: $('selPinMode').value }).then(render, showErr); };
    $('btnPinChat').onclick = () => { showErr(''); inv('pinCurrent', { scope: 'chat', mode: $('selPinMode').value }).then(render, showErr); };

    $('btnSaveFav').onclick = () => { showErr(''); inv('favSaveCurrent', { tag: $('selFavTag').value }).then(render, showErr); };
    $('addFavForm').addEventListener('submit', async e => {
        e.preventDefault();
        showErr('');
        try {
            render(await inv('favAdd', { url: $('favUrlIn').value, title: $('favTitleIn').value, tag: $('selFavTag').value }));
            $('favUrlIn').value = '';
            $('favTitleIn').value = '';
        } catch (err) { showErr(err); }
    });
    $('favFilterBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-ftag]');
        if (!b) return;
        favFilter = b.dataset.ftag;
        for (const x of $('favFilterBtns').querySelectorAll('[data-ftag]')) x.classList.toggle('on', x === b);
        if (state) renderFavorites(state);
    });

    window.desktopPanel.onMessage(msg => {
        if (msg?.type === 'state') render(msg.state);
    });
    inv('state').then(render, showErr);
})();
