(() => {
    'use strict';
    if (window.__ytStudio) return;

    const BG_STYLE_ID = 'yt-studio-bg-mode-css';
    const POWER_STYLE_ID = 'yt-studio-power-css';
    const EQ_FREQS = [60, 230, 910, 3600, 14000];

    let cfg = {
        power: {
            adBlock: true,
            sponsorBlock: true,
            neverNag: true,
            rememberQuality: 'auto',
            rememberSpeed: 1,
            rememberRepeat: false,
            forceOriginalAudio: true,
            declutter: { hideShorts: false, hideEndScreens: true, hideInfoCards: true, hideHoverPreviews: false, hideAmbientGlow: false },
        },
        audio: {
            normalize: false,
            eqPreset: 'flat',
            eqBands: [0, 0, 0, 0, 0],
            pauseWhenMuted: false,
        },
        segments: [],
        abLoop: null,
        deArrowTitle: '',
    };

    let lastAppliedVid = '';
    let preAdState = null;
    let skippedUuids = new Set();
    let unskippedUuids = new Set();
    let lastSkipped = null;
    let nagDismissedCount = 0;

    // Web Audio Engine state (lazily attached per <video>)
    const audioGraphs = new WeakMap();
    let gainFactor = 1;
    let preGainVolume = null;
    let bgAutoMuted = false;
    let accentCache = { key: '', color: '' };

    function getVideo() {
        const list = [...document.querySelectorAll('video')];
        if (!list.length) return null;
        return list.find(v => v.readyState > 0 && (v.currentSrc || v.src)) || list[0];
    }

    function getVideoId() {
        try {
            const u = new URL(location.href);
            const v = u.searchParams.get('v');
            if (v) return v;
            const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})/);
            if (m) return m[1];
        } catch { /* ignore */ }
        return '';
    }

    function canUseWebAudio(v) {
        if (!v) return false;
        if (v.srcObject) return true;
        const src = String(v.currentSrc || v.src || '');
        if (!src || src.startsWith('blob:') || src.startsWith(location.origin)) return true;
        return v.crossOrigin === 'anonymous' || v.crossOrigin === 'use-credentials';
    }

    function ensureAudioGraph(v) {
        if (!v) return null;
        const existing = audioGraphs.get(v);
        if (existing) return existing;
        if (!canUseWebAudio(v)) return null;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        try {
            const ctx = new Ctx();
            const src = ctx.createMediaElementSource(v);
            const filters = EQ_FREQS.map((freq, idx) => {
                const f = ctx.createBiquadFilter();
                f.type = idx === 0 ? 'lowshelf' : (idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking');
                f.frequency.value = freq;
                f.Q.value = 1.0;
                f.gain.value = 0;
                return f;
            });
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = 0;
            comp.knee.value = 0;
            comp.ratio.value = 1;
            comp.attack.value = 0.005;
            comp.release.value = 0.25;

            const gain = ctx.createGain();
            gain.gain.value = gainFactor;

            let node = src;
            for (const f of filters) { node.connect(f); node = f; }
            node.connect(comp);
            comp.connect(gain);
            gain.connect(ctx.destination);

            v.addEventListener('play', () => {
                if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            });

            const graph = { ctx, src, filters, comp, gain };
            audioGraphs.set(v, graph);
            return graph;
        } catch {
            return null;
        }
    }

    function applyAudioConfig(v) {
        if (!v) return;
        const a = cfg.audio || {};
        const bands = Array.isArray(a.eqBands) && a.eqBands.length === EQ_FREQS.length ? a.eqBands : [0, 0, 0, 0, 0];
        const needsGraph = Boolean(a.normalize || bands.some(g => Math.abs(Number(g) || 0) > 0.05));
        const g = needsGraph ? ensureAudioGraph(v) : audioGraphs.get(v);
        if (!g) return;
        if (g.ctx.state === 'suspended' && !v.paused) {
            g.ctx.resume().catch(() => {});
        }
        bands.forEach((db, i) => {
            if (g.filters[i]) g.filters[i].gain.value = Math.max(-12, Math.min(12, Number(db) || 0));
        });
        if (a.normalize) {
            g.comp.threshold.value = -20;
            g.comp.knee.value = 18;
            g.comp.ratio.value = 4;
        } else {
            g.comp.threshold.value = 0;
            g.comp.knee.value = 0;
            g.comp.ratio.value = 1;
        }
        g.gain.gain.value = gainFactor;
    }

    function setGainFactor(nextFactor) {
        const f = Math.max(0, Math.min(1, Number(nextFactor)));
        gainFactor = Number.isFinite(f) ? f : 1;
        const v = getVideo();
        if (!v) return true;
        const g = audioGraphs.get(v);
        if (g) {
            try {
                g.gain.gain.setTargetAtTime(gainFactor, g.ctx.currentTime, 0.08);
                return true;
            } catch {
                g.gain.gain.value = gainFactor;
                return true;
            }
        }
        // Fallback when Web Audio graph isn't active: scale v.volume cleanly
        if (gainFactor < 0.999) {
            if (preGainVolume === null) preGainVolume = v.volume;
            v.volume = Math.max(0, Math.min(1, preGainVolume * gainFactor));
        } else if (preGainVolume !== null) {
            v.volume = Math.max(0, Math.min(1, preGainVolume));
            preGainVolume = null;
        }
        return true;
    }

    function sampleAccentColor(v, vid) {
        const key = vid || location.href;
        if (accentCache.key === key && accentCache.color) return accentCache.color;
        if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return accentCache.color || '';
        try {
            const c = document.createElement('canvas');
            c.width = 12; c.height = 12;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (!ctx) return '';
            ctx.drawImage(v, 0, 0, 12, 12);
            const data = ctx.getImageData(0, 0, 12, 12).data;
            let bestR = 0, bestG = 0, bestB = 0, bestScore = -1;
            for (let i = 0; i < data.length; i += 4) {
                const r = data[i], g = data[i + 1], b = data[i + 2];
                const max = Math.max(r, g, b), min = Math.min(r, g, b);
                const sat = max > 0 ? (max - min) / max : 0;
                const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                if (lum < 0.14 || lum > 0.92) continue;
                const score = sat * 2 + (1 - Math.abs(lum - 0.55));
                if (score > bestScore) { bestScore = score; bestR = r; bestG = g; bestB = b; }
            }
            if (bestScore > 0) {
                const hex = '#' + [bestR, bestG, bestB].map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
                accentCache = { key, color: hex };
                return hex;
            }
        } catch { /* cross-origin video frame */ }
        return accentCache.color || '';
    }

    function applyPowerCss() {
        const p = cfg.power || {};
        const d = p.declutter || {};
        const rules = [];
        if (p.adBlock) {
            rules.push(`
                .video-ads, .ytp-ad-module, ytd-ad-slot-renderer, #player-ads,
                ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer,
                yt-banner-promo-renderer, ytmusic-mealbar-promo-renderer,
                ytd-companion-slot-renderer, #masthead-ad {
                    display: none !important;
                }
            `);
        }
        if (d.hideShorts) {
            rules.push(`
                ytd-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts],
                ytd-mini-guide-entry-renderer[aria-label="Shorts"],
                ytd-guide-entry-renderer a[title="Shorts"] {
                    display: none !important;
                }
            `);
        }
        if (d.hideEndScreens) {
            rules.push(`.ytp-ce-element, .ytp-endscreen-content, .ytp-autonav-endscreen-countdown-overlay { display: none !important; }`);
        }
        if (d.hideInfoCards) {
            rules.push(`.ytp-cards-teaser, .ytp-cards-button, .iv-branding { display: none !important; }`);
        }
        if (d.hideHoverPreviews) {
            rules.push(`#video-preview, ytd-video-preview { display: none !important; }`);
        }
        if (d.hideAmbientGlow) {
            rules.push(`#cinematics, #cinematics-container { display: none !important; }`);
        }
        let el = document.getElementById(POWER_STYLE_ID);
        if (!rules.length) {
            if (el) el.remove();
            return;
        }
        if (!el) {
            el = document.createElement('style');
            el.id = POWER_STYLE_ID;
            (document.head || document.documentElement).appendChild(el);
        }
        el.textContent = rules.join('\n');
    }

    function applyPerVideoDefaults(v, vid) {
        if (!v || !vid || vid === lastAppliedVid) return;
        lastAppliedVid = vid;
        skippedUuids.clear();
        unskippedUuids.clear();
        lastSkipped = null;
        accentCache = { key: '', color: '' };
        const p = cfg.power || {};
        if (p.rememberSpeed && p.rememberSpeed !== 1 && !preAdState) {
            try { v.playbackRate = Math.max(0.25, Math.min(3, Number(p.rememberSpeed))); } catch { /* ignore */ }
        }
        if (p.rememberRepeat) {
            try { v.loop = true; } catch { /* ignore */ }
        }
        const player = document.getElementById('movie_player');
        if (player && p.rememberQuality && p.rememberQuality !== 'auto' && typeof player.setPlaybackQualityRange === 'function') {
            try { player.setPlaybackQualityRange(p.rememberQuality, p.rememberQuality); } catch { /* ignore */ }
        }
        if (player && p.forceOriginalAudio && typeof player.getAvailableAudioTracks === 'function' && typeof player.setAudioTrack === 'function') {
            try {
                const tracks = player.getAvailableAudioTracks() || [];
                const orig = tracks.find(t => {
                    const s = JSON.stringify(t || {}).toLowerCase();
                    return s.includes('original') || (t?.isDefault && !s.includes('dubbed') && !s.includes('auto'));
                });
                if (orig) player.setAudioTrack(orig);
            } catch { /* ignore */ }
        }
    }

    function tick() {
        const v = getVideo();
        const vid = getVideoId();
        const p = cfg.power || {};

        if (v && vid) applyPerVideoDefaults(v, vid);
        if (v) applyAudioConfig(v);

        // 0) Pause When Muted (skip when muted intentionally by Video Background auto-mute)
        if (cfg.audio?.pauseWhenMuted && v && v.muted && !v.paused && !preAdState && !bgAutoMuted) {
            try { v.pause(); } catch { /* ignore */ }
        }

        // 1) Instant Ad Skipper fallback
        if (p.adBlock && v) {
            const player = document.getElementById('movie_player');
            const isAd = Boolean(
                player?.classList?.contains('ad-showing')
                || player?.classList?.contains('ad-interrupting')
                || document.querySelector('.ad-showing, .ytp-ad-player-overlay'),
            );
            if (isAd) {
                if (!preAdState) preAdState = { rate: v.playbackRate || 1, muted: v.muted };
                try {
                    v.muted = true;
                    v.playbackRate = 16;
                    if (Number.isFinite(v.duration) && v.duration > 0 && v.duration < 600) {
                        v.currentTime = Math.max(0, v.duration - 0.1);
                    }
                } catch { /* ignore */ }
                const skipBtn = document.querySelector('.ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern');
                if (skipBtn && typeof skipBtn.click === 'function') skipBtn.click();
            } else if (preAdState) {
                try {
                    v.playbackRate = preAdState.rate;
                    v.muted = preAdState.muted;
                } catch { /* ignore */ }
                preAdState = null;
            }
        }

        // 2) Never Nag ("Are you still watching?")
        if (p.neverNag) {
            const dlg = document.querySelector('yt-confirm-dialog-renderer, ytmusic-you-there-renderer');
            if (dlg) {
                const st = getComputedStyle(dlg);
                const visible = st.display !== 'none' && st.visibility !== 'hidden' && dlg.getBoundingClientRect().width > 0;
                if (visible) {
                    const txt = (dlg.textContent || '').toLowerCase();
                    if (txt.includes('watching') || txt.includes('listening') || txt.includes('paused') || txt.includes('still there')) {
                        const okBtn = dlg.querySelector('#confirm-button button, #confirm-button, tp-yt-paper-button, button');
                        if (okBtn && typeof okBtn.click === 'function') {
                            okBtn.click();
                            nagDismissedCount += 1;
                            if (v && v.paused) v.play().catch(() => {});
                        }
                    }
                }
            }
        }

        // 3) SponsorBlock segment skip
        if (p.sponsorBlock && v && !preAdState && Array.isArray(cfg.segments) && cfg.segments.length) {
            const t = Number(v.currentTime);
            if (Number.isFinite(t)) {
                for (const seg of cfg.segments) {
                    if (unskippedUuids.has(seg.uuid) || skippedUuids.has(seg.uuid)) continue;
                    if (t >= seg.start && t < seg.end - 0.25) {
                        skippedUuids.add(seg.uuid);
                        v.currentTime = seg.end;
                        lastSkipped = { uuid: seg.uuid, category: seg.category, start: seg.start, end: seg.end, ts: Date.now() };
                        break;
                    }
                }
            }
        }

        // 4) A-B Section Loop
        if (v && !preAdState && cfg.abLoop?.active) {
            const { a, b } = cfg.abLoop;
            if (Number.isFinite(a) && Number.isFinite(b) && b > a + 0.3) {
                const t = Number(v.currentTime);
                if (Number.isFinite(t) && (t >= b || t < a - 0.5)) {
                    v.currentTime = a;
                }
            }
        }
    }

    function readTitleAndAuthor() {
        const ms = navigator.mediaSession?.metadata;
        let title = (ms?.title || '').trim();
        let author = (ms?.artist || '').trim();
        let thumbnail = '';
        if (ms?.artwork && ms.artwork.length) {
            thumbnail = ms.artwork[ms.artwork.length - 1]?.src || ms.artwork[0]?.src || '';
        }

        const isMusic = location.hostname === 'music.youtube.com';
        if (!title) {
            const el = isMusic
                ? document.querySelector('ytmusic-player-bar .title.ytmusic-player-bar')
                : document.querySelector('ytd-watch-metadata h1 yt-formatted-string, h1.title yt-formatted-string, #video-title');
            title = (el?.textContent || document.title || '').replace(/\s*-\s*YouTube(?:\s+Music)?\s*$/i, '').trim();
        }
        if (!author) {
            const el = isMusic
                ? document.querySelector('ytmusic-player-bar .byline.ytmusic-player-bar')
                : document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner #channel-name a');
            author = (el?.textContent || '').trim();
        }
        const videoId = getVideoId();
        if (!thumbnail && videoId) {
            thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        }
        const originalTitle = title;
        if (cfg.power?.deArrow && cfg.deArrowTitle) {
            title = cfg.deArrowTitle;
        }
        return { title, originalTitle, author, thumbnail, videoId, site: isMusic ? 'music' : 'youtube' };
    }

    function readDomLyrics() {
        if (location.hostname !== 'music.youtube.com') return '';
        const el = document.querySelector('ytmusic-description-shelf-renderer .non-expandable.description');
        return el ? (el.textContent || '').trim() : '';
    }

    function readState() {
        const v = getVideo();
        const meta = readTitleAndAuthor();
        const duration = v && Number.isFinite(v.duration) ? v.duration : 0;
        const currentTime = v && Number.isFinite(v.currentTime) ? v.currentTime : 0;
        const accentColor = sampleAccentColor(v, meta.videoId);
        return {
            ok: true,
            url: location.href,
            ...meta,
            accentColor,
            hasVideo: Boolean(v),
            paused: v ? v.paused : true,
            playing: Boolean(v && !v.paused && !v.ended && v.readyState >= 2),
            muted: v ? v.muted : false,
            volume: v ? Math.round((preGainVolume ?? v.volume) * 100) / 100 : 1,
            effectiveVolume: v ? Math.round(v.volume * 100) / 100 : 1,
            gainFactor,
            audioEngineActive: Boolean(v && audioGraphs.has(v)),
            playbackRate: v ? v.playbackRate : 1,
            loop: v ? Boolean(v.loop) : false,
            currentTime,
            duration,
            domLyrics: readDomLyrics(),
            lastSkipped: lastSkipped ? { ...lastSkipped } : null,
            nagDismissedCount,
        };
    }

    function clickAny(selectors) {
        for (const s of selectors) {
            const el = document.querySelector(s);
            if (el && typeof el.click === 'function') {
                el.click();
                return true;
            }
        }
        return false;
    }

    function cmd(action, payload = {}) {
        const v = getVideo();
        const isMusic = location.hostname === 'music.youtube.com';
        switch (action) {
            case 'play':
                if (v) v.play().catch(() => {});
                return true;
            case 'pause':
                if (v) v.pause();
                return true;
            case 'togglePlay':
                if (v) {
                    if (v.paused) v.play().catch(() => {});
                    else v.pause();
                    return true;
                }
                return clickAny(isMusic
                    ? ['ytmusic-player-bar #play-pause-button', '.play-pause-button']
                    : ['.ytp-play-button']);
            case 'next':
                return clickAny(isMusic
                    ? ['ytmusic-player-bar .next-button', '.next-button']
                    : ['.ytp-next-button']);
            case 'prev':
                if (v && v.currentTime > 4) { v.currentTime = 0; return true; }
                if (clickAny(isMusic ? ['ytmusic-player-bar .previous-button', '.previous-button'] : ['.ytp-prev-button'])) return true;
                if (v) { v.currentTime = 0; return true; }
                return false;
            case 'seek': {
                if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return false;
                const target = payload.fraction != null
                    ? Math.max(0, Math.min(1, Number(payload.fraction))) * v.duration
                    : Math.max(0, Math.min(v.duration, Number(payload.seconds) || 0));
                v.currentTime = target;
                return true;
            }
            case 'seekBy': {
                if (!v) return false;
                const delta = Number(payload.seconds) || 0;
                const max = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Infinity;
                v.currentTime = Math.max(0, Math.min(max, v.currentTime + delta));
                return true;
            }
            case 'setVolume': {
                if (!v) return false;
                const vol = Math.max(0, Math.min(1, Number(payload.volume)));
                preGainVolume = gainFactor < 0.999 ? vol : null;
                v.volume = audioGraphs.has(v) ? vol : Math.max(0, Math.min(1, vol * gainFactor));
                if (vol > 0 && v.muted) v.muted = false;
                return true;
            }
            case 'toggleMute':
                if (!v) return false;
                bgAutoMuted = false;
                v.muted = !v.muted;
                if (v.muted && cfg.audio?.pauseWhenMuted && !v.paused) v.pause();
                return true;
            case 'setMuted':
                if (!v) return false;
                bgAutoMuted = Boolean(payload.muted && payload.silentBg);
                v.muted = Boolean(payload.muted);
                if (v.muted && !bgAutoMuted && cfg.audio?.pauseWhenMuted && !v.paused) v.pause();
                return true;
            case 'setSpeed': {
                if (!v) return false;
                const rate = Math.max(0.25, Math.min(3, Number(payload.speed) || 1));
                v.playbackRate = rate;
                return true;
            }
            case 'toggleLoop':
                if (!v) return false;
                v.loop = !v.loop;
                return true;
            case 'unskip': {
                const uuid = String(payload.uuid || lastSkipped?.uuid || '');
                if (!uuid) return false;
                unskippedUuids.add(uuid);
                const seg = (cfg.segments || []).find(s => s.uuid === uuid) || lastSkipped;
                if (v && seg && Number.isFinite(seg.start)) v.currentTime = seg.start;
                lastSkipped = null;
                return true;
            }
            default:
                return false;
        }
    }

    function configure(next = {}) {
        if (next.power) cfg.power = next.power;
        if (next.audio) cfg.audio = next.audio;
        if (Array.isArray(next.segments)) cfg.segments = next.segments;
        if ('abLoop' in next) cfg.abLoop = next.abLoop;
        if ('deArrowTitle' in next) cfg.deArrowTitle = String(next.deArrowTitle || '');
        applyPowerCss();
        tick();
        return true;
    }

    function setBackgroundChrome(on, fit = 'cover') {
        let el = document.getElementById(BG_STYLE_ID);
        if (!on) {
            if (el) el.remove();
            return true;
        }
        const safeFit = fit === 'contain' ? 'contain' : 'cover';
        const css = `
            html, body { overflow: hidden !important; background: #000 !important; }
            #masthead-container, #secondary, #below, #comments, #guide, ytd-mini-guide-renderer,
            ytmusic-nav-bar, ytmusic-player-bar, .ytp-chrome-top, .ytp-chrome-bottom,
            .ytp-gradient-top, .ytp-gradient-bottom, .ytp-ce-element, .ytp-cards-teaser,
            .ytp-endscreen-content, .ytp-pause-overlay, .ytp-watermark, .iv-branding {
                opacity: 0 !important; pointer-events: none !important; visibility: hidden !important;
            }
            video.html5-main-video, video {
                position: fixed !important; inset: 0 !important;
                width: 100vw !important; height: 100vh !important;
                left: 0 !important; top: 0 !important;
                object-fit: ${safeFit} !important;
                z-index: 2147483640 !important;
                background: #000 !important;
            }
        `;
        if (!el) {
            el = document.createElement('style');
            el.id = BG_STYLE_ID;
            (document.head || document.documentElement).appendChild(el);
        }
        el.textContent = css;
        return true;
    }

    applyPowerCss();
    setInterval(tick, 250);

    window.__ytStudio = {
        readState,
        cmd,
        configure,
        setGainFactor,
        setBackgroundChrome,
    };
})();
