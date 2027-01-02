(() => {
    'use strict';
    if (window.__stYtStudioPage) return;

    const EXT_ID = 'youtube-studio';
    const PILL_ID = 'st-yt-studio-pill';
    const invoke = (ch, ...args) => window.SillyTavernDesktop?.invoke?.(EXT_ID, ch, ...args);

    let pillEl = null;
    let state = null;
    let scrubbing = false;
    let pollTimer = null;
    let drag = null;

    function fmt(sec) {
        const n = Number(sec);
        if (!Number.isFinite(n) || n < 0) return '0:00';
        const total = Math.floor(n);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = String(total % 60).padStart(2, '0');
        return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
    }

    function applyBackgroundMode(s) {
        const active = s?.mode === 'background';
        document.documentElement.classList.toggle('st-yt-bg-active', active);
        if (active) {
            const dim = Number.isFinite(Number(s?.bg?.dim)) ? Number(s.bg.dim) : 0.45;
            const blur = Number.isFinite(Number(s?.bg?.blur)) ? Number(s.bg.blur) : 0;
            document.documentElement.style.setProperty('--st-yt-bg-dim', String(dim));
            document.documentElement.style.setProperty('--st-yt-bg-blur', `${blur}px`);
        } else {
            document.documentElement.style.removeProperty('--st-yt-bg-dim');
            document.documentElement.style.removeProperty('--st-yt-bg-blur');
        }
    }

    function applyPosition(el, pillCfg) {
        if (!el || !pillCfg) return;
        if (Number.isFinite(pillCfg.x) && Number.isFinite(pillCfg.y)) {
            const w = el.offsetWidth || 344;
            const h = el.offsetHeight || 120;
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
                    <input type="range" class="ytp-scrub" min="0" max="1000" value="0" aria-label="Seek">
                    <span class="ytp-dur">0:00</span>
                </div>
                <div class="ytp-row">
                    <button type="button" data-act="prev" title="Previous">&#9198;</button>
                    <button type="button" data-act="playMain" title="Play / Pause">&#9654;</button>
                    <button type="button" data-act="next" title="Next">&#9197;</button>
                    <button type="button" data-act="loop" title="Loop">&#128257;</button>
                    <button type="button" data-act="mute" title="Mute">&#128266;</button>
                    <input type="range" class="ytp-vol" min="0" max="100" value="100" aria-label="Volume">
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
        `;

        const head = el.querySelector('.ytp-head');
        head.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.target.closest('button')) return;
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
            } else if (act === 'mute') {
                invoke('cmd', 'toggleMute').then(render).catch(() => {});
            } else if (act === 'site') {
                const nextSite = state?.site === 'music' ? 'youtube' : 'music';
                invoke('switchSite', nextSite).then(render).catch(() => {});
            } else if (act === 'panel') {
                invoke('openPanel').catch(() => {});
            }
        });

        const scrub = el.querySelector('.ytp-scrub');
        scrub.addEventListener('pointerdown', () => { scrubbing = true; });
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

    function render(nextState) {
        if (!nextState || typeof nextState !== 'object') return;
        state = nextState;
        applyBackgroundMode(state);
        const el = ensurePill();
        el.hidden = state.pill?.visible === false;
        el.classList.toggle('collapsed', Boolean(state.pill?.collapsed));
        if (!drag) applyPosition(el, state.pill);

        const p = state.playback || {};
        const titleEl = el.querySelector('.ytp-title');
        const subEl = el.querySelector('.ytp-sub');
        const thumbEl = el.querySelector('.ytp-thumb');
        titleEl.textContent = p.title || (state.site === 'music' ? 'YouTube Music' : 'YouTube Studio');
        subEl.textContent = p.author || (state.loaded ? (state.mode === 'hidden' ? 'Audio mode' : `Mode: ${state.mode}`) : 'Click PiP, Full, or BG to open');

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
        el.querySelector('[data-act="mute"]').innerHTML = p.muted ? '&#128263;' : '&#128266;';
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
    }

    async function refresh() {
        try {
            const s = await invoke('state');
            if (s) render(s);
        } catch { /* add-on turned off */ }
    }

    function destroy() {
        clearInterval(pollTimer);
        pollTimer = null;
        document.documentElement.classList.remove('st-yt-bg-active');
        document.documentElement.style.removeProperty('--st-yt-bg-dim');
        document.documentElement.style.removeProperty('--st-yt-bg-blur');
        if (pillEl) pillEl.remove();
        pillEl = null;
        delete window.__stYtStudioPage;
    }

    window.__stYtStudioPage = { render, refresh, destroy };
    refresh();
    pollTimer = setInterval(refresh, 1000);
})();
