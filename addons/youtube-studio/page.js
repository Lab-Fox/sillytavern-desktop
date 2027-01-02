(() => {
    'use strict';
    if (window.__stYtStudioPage) return;

    const EXT_ID = 'youtube-studio';
    const PILL_ID = 'st-yt-studio-pill';
    const invoke = (ch, ...args) => window.SillyTavernDesktop?.invoke?.(EXT_ID, ch, ...args);

    let pillEl = null;
    let state = null;
    let scrubbing = false;
    let favOpen = false;
    let lyricsOpen = false;
    let lastTtsSpeaking = false;
    let pollTimer = null;
    let drag = null;
    let lastCtxKey = '';
    let ctxHooked = false;
    let offChatChanged = null;
    let markersSig = '';
    let favSig = '';
    let lyricsSig = '';
    let lastScrolledLyricKey = '';

    function fmt(sec) {
        const n = Number(sec);
        if (!Number.isFinite(n) || n < 0) return '0:00';
        const total = Math.floor(n);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = String(total % 60).padStart(2, '0');
        return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
    }

    function readStContext() {
        try {
            const ctx = window.SillyTavern?.getContext?.();
            if (!ctx) return { avatar: '', charName: '', chatId: '' };
            const ch = ctx.characters?.[ctx.characterId];
            return {
                avatar: String(ch?.avatar || '').trim(),
                charName: String(ch?.name || '').trim(),
                chatId: String(ctx.getCurrentChatId?.() || '').trim(),
            };
        } catch {
            return { avatar: '', charName: '', chatId: '' };
        }
    }

    function syncStContext(force = false) {
        const c = readStContext();
        const key = `${c.avatar}|${c.chatId}|${c.charName}`;
        if (!force && key === lastCtxKey) return;
        lastCtxKey = key;
        invoke('contextChanged', c).then(render).catch(() => {});
    }

    function hookStContext() {
        if (ctxHooked) return;
        try {
            const ctx = window.SillyTavern?.getContext?.();
            const src = ctx?.eventSource;
            const T = ctx?.eventTypes || ctx?.event_types;
            if (src && T?.CHAT_CHANGED) {
                ctxHooked = true;
                const fn = () => setTimeout(() => syncStContext(true), 120);
                src.on(T.CHAT_CHANGED, fn);
                offChatChanged = () => { try { src.removeListener(T.CHAT_CHANGED, fn); } catch { /* ignore */ } };
            }
        } catch { /* ignore */ }
    }

    function applyBackgroundMode(s) {
        const active = s?.mode === 'background';
        const sides = active && s?.bg?.clarity === 'sides';
        document.documentElement.classList.toggle('st-yt-bg-active', active);
        document.documentElement.classList.toggle('st-yt-bg-sides', sides);
        if (active) {
            const dim = Number.isFinite(Number(s?.bg?.dim)) ? Number(s.bg.dim) : 0.45;
            const blur = Number.isFinite(Number(s?.bg?.blur)) ? Number(s.bg.blur) : 0;
            const chatOp = Number.isFinite(Number(s?.bg?.chatOpacity)) ? Number(s.bg.chatOpacity) : 0.78;
            document.documentElement.style.setProperty('--st-yt-bg-dim', String(dim));
            document.documentElement.style.setProperty('--st-yt-bg-blur', `${blur}px`);
            document.documentElement.style.setProperty('--st-yt-chat-opacity', String(chatOp));
        } else {
            document.documentElement.style.removeProperty('--st-yt-bg-dim');
            document.documentElement.style.removeProperty('--st-yt-bg-blur');
            document.documentElement.style.removeProperty('--st-yt-chat-opacity');
        }
    }

    function applyPosition(el, pillCfg) {
        if (!el || !pillCfg) return;
        if (Number.isFinite(pillCfg.x) && Number.isFinite(pillCfg.y)) {
            const w = el.offsetWidth || 356;
            const h = el.offsetHeight || 126;
            const x = Math.max(8, Math.min(pillCfg.x, Math.max(8, window.innerWidth - w - 8)));
            const y = Math.max(8, Math.min(pillCfg.y, Math.max(8, window.innerHeight - h - 8)));
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        }
    }

    function ensurePill() {
        if (pillEl && pillEl.isConnected) return pillEl;
        const existing = document.getElementById(PILL_ID);
        if (existing) existing.remove();

        const el = document.createElement('div');
        el.id = PILL_ID;
        el.dataset.stYtStudio = '1';
        el.innerHTML = `
            <div class="ytp-banner" hidden>
                <span class="ytp-banner-text"></span>
                <button type="button" data-act="bannerAccept">Play</button>
                <button type="button" data-act="bannerDismiss" title="Dismiss">&times;</button>
            </div>
            <div class="ytp-head" title="Drag to move">
                <img class="ytp-thumb" alt="" hidden>
                <div class="ytp-meta">
                    <div class="ytp-title">YouTube Studio</div>
                    <div class="ytp-sub">Ready — click Play or pick a mode</div>
                </div>
                <button type="button" data-act="togglePlay" title="Play / Pause">&#9654;</button>
                <button type="button" data-act="collapse" title="Collapse / Expand">&#9662;</button>
            </div>
            <div class="ytp-body">
                <div class="ytp-scrub-row">
                    <span class="ytp-cur">0:00</span>
                    <div class="ytp-scrub-wrap">
                        <div class="ytp-markers"></div>
                        <input type="range" class="ytp-scrub" min="0" max="1000" value="0" aria-label="Seek">
                    </div>
                    <span class="ytp-dur">0:00</span>
                </div>
                <div class="ytp-row">
                    <button type="button" data-act="prev" title="Previous">&#9198;</button>
                    <button type="button" data-act="playMain" title="Play / Pause">&#9654;</button>
                    <button type="button" data-act="next" title="Next">&#9197;</button>
                    <button type="button" data-act="loop" title="Loop">&#8635;</button>
                    <button type="button" data-act="speed" title="Cycle Playback Speed">1x</button>
                    <button type="button" data-act="mute" title="Mute">&#9834;</button>
                    <input type="range" class="ytp-vol" min="0" max="100" value="100" aria-label="Volume">
                    <button type="button" data-act="lyricsDrawer" title="Synced Lyrics (Alt+Shift+L)">Lyr</button>
                    <button type="button" data-act="favDrawer" title="Favorites &amp; Ambience">&#9733;</button>
                    <button type="button" class="ytp-site" data-act="site" title="Switch YouTube / YouTube Music">YT</button>
                    <button type="button" data-act="panel" title="Open YouTube Studio Panel">&#9881;</button>
                </div>
                <div class="ytp-modes">
                    <button type="button" data-mode="background" title="Video Background behind chat">BG</button>
                    <button type="button" data-mode="pip" title="Floating Mini-Player">PiP</button>
                    <button type="button" data-mode="split" title="Split View">Split</button>
                    <button type="button" data-mode="full" title="Full Browse">Full</button>
                    <button type="button" data-mode="hidden" title="Audio Only (hide video)">Audio</button>
                </div>
            </div>
            <div class="ytp-fav-drawer" hidden>
                <div class="ytp-fav-head">
                    <span>Favorites &amp; Ambience</span>
                    <button type="button" data-act="saveCur">+ Save Current</button>
                </div>
                <div class="ytp-fav-list"></div>
            </div>
            <div class="ytp-lyrics-drawer" hidden></div>
        `;

        const head = el.querySelector('.ytp-head');
        head.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.target.closest('button') || state?.visual?.pillLocked) return;
            const r = el.getBoundingClientRect();
            drag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
            head.setPointerCapture(e.pointerId);
        });
        head.addEventListener('pointermove', e => {
            if (!drag) return;
            const dx = e.clientX - drag.sx;
            const dy = e.clientY - drag.sy;
            if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
            drag.moved = true;
            const x = Math.max(8, Math.min(drag.ox + dx, Math.max(8, window.innerWidth - el.offsetWidth - 8)));
            const y = Math.max(8, Math.min(drag.oy + dy, Math.max(8, window.innerHeight - el.offsetHeight - 8)));
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        });
        const endDrag = () => {
            if (!drag) return;
            const d = drag;
            drag = null;
            if (d.moved) {
                const r = el.getBoundingClientRect();
                invoke('setPill', { x: Math.round(r.left), y: Math.round(r.top) }).catch(() => {});
            }
        };
        head.addEventListener('pointerup', endDrag);
        head.addEventListener('pointercancel', endDrag);

        el.addEventListener('click', e => {
            const lyricEl = e.target.closest('[data-lyric-time]');
            if (lyricEl) {
                const sec = Number(lyricEl.dataset.lyricTime);
                if (Number.isFinite(sec) && sec >= 0) invoke('cmd', 'seek', { seconds: sec }).then(render).catch(() => {});
                return;
            }
            const favRow = e.target.closest('[data-fav-play]');
            if (favRow) {
                invoke('favPlay', favRow.dataset.favPlay).then(render).catch(() => {});
                return;
            }
            const btn = e.target.closest('button');
            if (!btn) return;
            const mode = btn.dataset.mode;
            if (mode) {
                invoke('setMode', mode).then(render).catch(() => {});
                return;
            }
            const act = btn.dataset.act;
            if (act === 'collapse') {
                invoke('setPill', { collapsed: !state?.pill?.collapsed }).then(render).catch(() => {});
            } else if (act === 'togglePlay' || act === 'playMain') {
                invoke('cmd', 'togglePlay').then(render).catch(() => {});
            } else if (act === 'prev') {
                invoke('cmd', 'prev').then(render).catch(() => {});
            } else if (act === 'next') {
                invoke('cmd', 'next').then(render).catch(() => {});
            } else if (act === 'loop') {
                invoke('cmd', 'toggleLoop').then(render).catch(() => {});
            } else if (act === 'speed') {
                const steps = [1, 1.25, 1.5, 2, 0.75];
                const cur = Number(state?.playback?.playbackRate || 1);
                const idx = steps.findIndex(x => Math.abs(x - cur) < 0.05);
                const next = steps[(idx + 1) % steps.length];
                invoke('cmd', 'setSpeed', { speed: next }).then(render).catch(() => {});
            } else if (act === 'mute') {
                invoke('cmd', 'toggleMute').then(render).catch(() => {});
            } else if (act === 'favDrawer') {
                favOpen = !favOpen;
                if (favOpen) lyricsOpen = false;
                render(state);
            } else if (act === 'lyricsDrawer') {
                lyricsOpen = !lyricsOpen;
                if (lyricsOpen) favOpen = false;
                render(state);
            } else if (act === 'saveCur') {
                invoke('favSaveCurrent', {}).then(render).catch(() => {});
            } else if (act === 'site') {
                const nextSite = state?.site === 'music' ? 'youtube' : 'music';
                invoke('switchSite', nextSite).then(render).catch(() => {});
            } else if (act === 'panel') {
                invoke('openPanel').catch(() => {});
            } else if (act === 'bannerAccept') {
                if (state?.sbToast) invoke('sbUnskip', state.sbToast.uuid).then(render).catch(() => {});
                else if (state?.pinSuggestion) invoke('pinApply').then(render).catch(() => {});
                else if (state?.resumeOffer) invoke('resumeNow').then(render).catch(() => {});
            } else if (act === 'bannerDismiss') {
                if (state?.sbToast) invoke('sbDismissToast').then(render).catch(() => {});
                else if (state?.pinSuggestion) invoke('pinDismiss').then(render).catch(() => {});
                else if (state?.resumeOffer) invoke('resumeDismiss').then(render).catch(() => {});
            }
        });

        const scrub = el.querySelector('.ytp-scrub');
        const endScrub = () => { scrubbing = false; };
        scrub.addEventListener('pointerdown', () => { scrubbing = true; });
        scrub.addEventListener('pointerup', endScrub);
        scrub.addEventListener('pointercancel', endScrub);
        scrub.addEventListener('blur', endScrub);
        scrub.addEventListener('change', () => {
            scrubbing = false;
            invoke('cmd', 'seek', { fraction: Number(scrub.value) / 1000 }).then(render).catch(() => {});
        });

        const vol = el.querySelector('.ytp-vol');
        vol.addEventListener('input', () => {
            invoke('cmd', 'setVolume', { volume: Number(vol.value) / 100 }).catch(() => {});
        });

        document.body.appendChild(el);
        pillEl = el;
        return el;
    }

    const SB_COLORS = {
        sponsor: '#00d400',
        selfpromo: '#ffff00',
        intro: '#00ffff',
        outro: '#0202ed',
        interaction: '#cc00ff',
        music_offtopic: '#ff9900',
    };

    function renderMarkers(el, s) {
        const box = el.querySelector('.ytp-markers');
        if (!box) return;
        const dur = Number(s?.playback?.duration) || 0;
        const sig = `${Math.round(dur)}|${JSON.stringify(s.segments || [])}|${JSON.stringify(s.abLoop || null)}`;
        if (sig === markersSig) return;
        markersSig = sig;
        box.replaceChildren();
        if (dur <= 0) return;
        for (const seg of (s.segments || [])) {
            const left = Math.max(0, Math.min(100, (seg.start / dur) * 100));
            const width = Math.max(0.8, Math.min(100 - left, ((seg.end - seg.start) / dur) * 100));
            const m = document.createElement('div');
            m.className = 'ytp-seg';
            m.style.left = `${left}%`;
            m.style.width = `${width}%`;
            m.style.background = SB_COLORS[seg.category] || '#00d400';
            box.appendChild(m);
        }
        const ab = s.abLoop;
        if (ab && ab.active && Number.isFinite(ab.a) && Number.isFinite(ab.b)) {
            const left = Math.max(0, Math.min(100, (ab.a / dur) * 100));
            const width = Math.max(1, Math.min(100 - left, ((ab.b - ab.a) / dur) * 100));
            const m = document.createElement('div');
            m.className = 'ytp-seg ab';
            m.style.left = `${left}%`;
            m.style.width = `${width}%`;
            box.appendChild(m);
        }
    }

    function renderBanner(el, s) {
        const banner = el.querySelector('.ytp-banner');
        const text = el.querySelector('.ytp-banner-text');
        const accept = el.querySelector('[data-act="bannerAccept"]');
        if (s.sbToast) {
            text.textContent = `SponsorBlock skipped ${s.sbToast.category}`;
            accept.textContent = 'Unskip';
            banner.hidden = false;
        } else if (s.pinSuggestion) {
            text.textContent = `Pinned (${s.pinSuggestion.scope}): ${s.pinSuggestion.title}`;
            accept.textContent = 'Switch';
            banner.hidden = false;
        } else if (s.resumeOffer) {
            const ts = s.resumeOffer.currentTime > 0 ? ` (${fmt(s.resumeOffer.currentTime)})` : '';
            text.textContent = `Resume: ${s.resumeOffer.title}${ts}`;
            accept.textContent = 'Resume';
            banner.hidden = false;
        } else {
            banner.hidden = true;
        }
    }

    function renderFavDrawer(el, s) {
        const drawer = el.querySelector('.ytp-fav-drawer');
        el.querySelector('[data-act="favDrawer"]').classList.toggle('on', favOpen);
        drawer.hidden = !favOpen;
        if (!favOpen) return;
        const list = el.querySelector('.ytp-fav-list');
        const favs = Array.isArray(s.favorites) ? s.favorites : [];
        const sig = JSON.stringify(favs.slice(0, 12).map(x => [x.id, x.title, x.tag]));
        if (sig === favSig) return;
        favSig = sig;
        list.replaceChildren();
        if (!favs.length) {
            const empty = document.createElement('div');
            empty.style.cssText = 'opacity:.65;font-size:11px;padding:4px 2px;';
            empty.textContent = 'No saved videos yet. Open a video and click "+ Save Current".';
            list.appendChild(empty);
            return;
        }
        for (const item of favs.slice(0, 12)) {
            const row = document.createElement('div');
            row.className = 'ytp-fav-item';
            row.dataset.favPlay = item.id;
            const name = document.createElement('span');
            name.className = 'ytp-fav-name';
            name.textContent = item.title;
            const tag = document.createElement('span');
            tag.className = 'ytp-fav-tag';
            tag.textContent = item.tag;
            row.append(name, tag);
            list.appendChild(row);
        }
    }

    function renderLyricsDrawer(el, s) {
        const drawer = el.querySelector('.ytp-lyrics-drawer');
        const btn = el.querySelector('[data-act="lyricsDrawer"]');
        if (btn) btn.classList.toggle('on', lyricsOpen);
        if (!drawer) return;
        drawer.hidden = !lyricsOpen;
        if (!lyricsOpen) return;
        const lyr = s.lyrics;
        const sig = lyr ? `${lyr.trackName}|${lyr.activeIndex}|${lyr.lines?.length || 0}|${lyr.lines?.[0]?.text || ''}` : 'none';
        if (sig === lyricsSig) return;
        lyricsSig = sig;
        drawer.replaceChildren();
        if (!lyr || !Array.isArray(lyr.lines) || !lyr.lines.length) {
            const empty = document.createElement('div');
            empty.style.cssText = 'opacity:.68;font-size:11.5px;padding:4px 2px;';
            empty.textContent = 'No synced lyrics found for this track yet.';
            drawer.appendChild(empty);
            return;
        }
        let activeNode = null;
        lyr.lines.forEach((line, idx) => {
            const row = document.createElement('div');
            row.className = 'ytp-lyric-line' + (idx === lyr.activeIndex ? ' active' : '');
            if (line.time >= 0) row.dataset.lyricTime = String(line.time);
            row.textContent = line.text;
            drawer.appendChild(row);
            if (idx === lyr.activeIndex) activeNode = row;
        });
        const scrollKey = `${lyr.trackName}|${lyr.activeIndex}`;
        if (activeNode && scrollKey !== lastScrolledLyricKey) {
            lastScrolledLyricKey = scrollKey;
            drawer.scrollTop = Math.max(0, activeNode.offsetTop - drawer.clientHeight / 2 + activeNode.offsetHeight / 2);
        }
    }

    function render(nextState) {
        if (!nextState || typeof nextState !== 'object') return;
        state = nextState;
        applyBackgroundMode(state);
        const el = ensurePill();
        el.hidden = state.pill?.visible === false;
        el.classList.toggle('collapsed', Boolean(state.pill?.collapsed));
        el.classList.toggle('locked', Boolean(state.visual?.pillLocked));
        const idleOp = Number.isFinite(Number(state.visual?.pillHoverOpacity)) ? Number(state.visual.pillHoverOpacity) : 1;
        el.style.setProperty('--yt-idle-opacity', String(idleOp));
        if (state.visual?.adaptiveColor && state.playback?.accentColor) {
            el.style.setProperty('--yt-accent', state.playback.accentColor);
        } else {
            el.style.removeProperty('--yt-accent');
        }
        if (!drag) applyPosition(el, state.pill);

        renderBanner(el, state);

        const p = state.playback || {};
        const titleEl = el.querySelector('.ytp-title');
        const subEl = el.querySelector('.ytp-sub');
        const thumbEl = el.querySelector('.ytp-thumb');
        titleEl.textContent = p.title || (state.site === 'music' ? 'YouTube Music' : 'YouTube Studio');
        const subParts = [p.author || (state.loaded ? (state.mode === 'hidden' ? 'Audio mode' : `Mode: ${state.mode}`) : 'Click PiP, Full, or BG to open')];
        if (state.dislike?.formatted) subParts.push(`Dislikes: ${state.dislike.formatted}`);
        if (state.power?.ghostPlay) subParts.push('Ghost');
        if (state.abLoop?.active) subParts.push(`A-B ${fmt(state.abLoop.a)}-${fmt(state.abLoop.b)}`);
        if (state.sleepRemainingSec > 0) subParts.push(`Sleep ${fmt(state.sleepRemainingSec)}`);
        if (state.ttsDucked) subParts.push('Ducked');
        subEl.textContent = subParts.join(' • ');

        if (p.thumbnail) {
            if (thumbEl.getAttribute('src') !== p.thumbnail) thumbEl.src = p.thumbnail;
            thumbEl.hidden = false;
        } else {
            thumbEl.hidden = true;
        }

        const playGlyph = p.playing ? '&#9208;' : '&#9654;';
        el.querySelector('[data-act="togglePlay"]').innerHTML = playGlyph;
        el.querySelector('[data-act="playMain"]').innerHTML = playGlyph;
        el.querySelector('[data-act="collapse"]').innerHTML = state.pill?.collapsed ? '&#9652;' : '&#9662;';
        el.querySelector('[data-act="loop"]').classList.toggle('on', Boolean(p.loop));
        const speedBtn = el.querySelector('[data-act="speed"]');
        if (speedBtn) {
            const spd = Number(p.playbackRate || 1);
            speedBtn.textContent = `${spd}x`;
            speedBtn.classList.toggle('on', Math.abs(spd - 1) > 0.01);
        }
        renderMarkers(el, state);
        const muteBtn = el.querySelector('[data-act="mute"]');
        muteBtn.classList.toggle('on', Boolean(p.muted));
        muteBtn.title = p.muted ? 'Unmute' : 'Mute';
        el.querySelector('[data-act="site"]').textContent = state.site === 'music' ? 'YTM' : 'YT';

        const dur = Number(p.duration) || 0;
        const cur = Number(p.currentTime) || 0;
        el.querySelector('.ytp-cur').textContent = fmt(cur);
        el.querySelector('.ytp-dur').textContent = fmt(dur);
        if (!scrubbing) {
            el.querySelector('.ytp-scrub').value = dur > 0 ? String(Math.round((cur / dur) * 1000)) : '0';
        }
        const volEl = el.querySelector('.ytp-vol');
        if (document.activeElement !== volEl && Number.isFinite(Number(p.volume))) {
            volEl.value = String(Math.round(Number(p.volume) * 100));
        }

        for (const btn of el.querySelectorAll('[data-mode]')) {
            btn.classList.toggle('on', btn.dataset.mode === state.mode);
        }

        renderFavDrawer(el, state);
        renderLyricsDrawer(el, state);
    }

    function checkTtsSpeaking() {
        if (!state?.audio?.autoDuck) {
            if (lastTtsSpeaking) { lastTtsSpeaking = false; invoke('ttsSpeaking', false).catch(() => {}); }
            return;
        }
        const synthBusy = Boolean(window.speechSynthesis?.speaking);
        const audioBusy = [...document.querySelectorAll('audio')].some(a => !a.paused && !a.ended && a.readyState >= 2);
        const speaking = synthBusy || audioBusy;
        if (speaking !== lastTtsSpeaking) {
            lastTtsSpeaking = speaking;
            invoke('ttsSpeaking', speaking).then(render).catch(() => {});
        }
    }

    function onHotkey(e) {
        if (!state?.visual?.hotkeysEnabled) return;
        if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
        const tgt = e.target;
        if (tgt && typeof tgt.closest === 'function' && tgt.closest('input, textarea, select, [contenteditable="true"]')) return;
        const k = String(e.key || '').toLowerCase();
        if (k === 'p') { e.preventDefault(); invoke('cmd', 'togglePlay').then(render).catch(() => {}); }
        else if (k === 'b') { e.preventDefault(); invoke('setMode', state.mode === 'background' ? 'hidden' : 'background').then(render).catch(() => {}); }
        else if (k === 'm') { e.preventDefault(); invoke('setMode', state.mode === 'pip' ? 'hidden' : 'pip').then(render).catch(() => {}); }
        else if (k === 'f') { e.preventDefault(); invoke('setMode', state.mode === 'full' ? 'pip' : 'full').then(render).catch(() => {}); }
        else if (k === 'u') { e.preventDefault(); invoke('cmd', 'toggleMute').then(render).catch(() => {}); }
        else if (k === 'l') { e.preventDefault(); lyricsOpen = !lyricsOpen; if (lyricsOpen) favOpen = false; render(state); }
    }
    function onResize() {
        if (pillEl && state?.pill) applyPosition(pillEl, state.pill);
    }
    window.addEventListener('keydown', onHotkey);
    window.addEventListener('resize', onResize);

    async function refresh() {
        hookStContext();
        syncStContext(false);
        checkTtsSpeaking();
        try {
            const s = await invoke('state');
            if (s) render(s);
        } catch { /* add-on turned off */ }
    }

    function destroy() {
        clearInterval(pollTimer);
        pollTimer = null;
        window.removeEventListener('keydown', onHotkey);
        window.removeEventListener('resize', onResize);
        if (offChatChanged) { offChatChanged(); offChatChanged = null; }
        document.documentElement.classList.remove('st-yt-bg-active', 'st-yt-bg-sides');
        document.documentElement.style.removeProperty('--st-yt-bg-dim');
        document.documentElement.style.removeProperty('--st-yt-bg-blur');
        document.documentElement.style.removeProperty('--st-yt-chat-opacity');
        if (pillEl) pillEl.remove();
        pillEl = null;
        delete window.__stYtStudioPage;
    }

    window.__stYtStudioPage = { render, refresh, syncStContext, destroy };
    refresh();
    pollTimer = setInterval(refresh, 1000);
})();
