(() => {
    'use strict';
    if (window.__ytStudio) return;

    const BG_STYLE_ID = 'yt-studio-bg-mode-css';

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
        return { title, author, thumbnail, videoId, site: isMusic ? 'music' : 'youtube' };
    }

    function readState() {
        const v = getVideo();
        const meta = readTitleAndAuthor();
        const duration = v && Number.isFinite(v.duration) ? v.duration : 0;
        const currentTime = v && Number.isFinite(v.currentTime) ? v.currentTime : 0;
        return {
            ok: true,
            url: location.href,
            ...meta,
            hasVideo: Boolean(v),
            paused: v ? v.paused : true,
            playing: Boolean(v && !v.paused && !v.ended && v.readyState >= 2),
            muted: v ? v.muted : false,
            volume: v ? Math.round(v.volume * 100) / 100 : 1,
            playbackRate: v ? v.playbackRate : 1,
            loop: v ? Boolean(v.loop) : false,
            currentTime,
            duration,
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
                if (v && v.currentTime > 4) {
                    v.currentTime = 0;
                    return true;
                }
                if (clickAny(isMusic
                    ? ['ytmusic-player-bar .previous-button', '.previous-button']
                    : ['.ytp-prev-button'])) {
                    return true;
                }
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
                v.volume = vol;
                if (vol > 0 && v.muted) v.muted = false;
                return true;
            }
            case 'toggleMute':
                if (!v) return false;
                v.muted = !v.muted;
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
            default:
                return false;
        }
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

    window.__ytStudio = {
        readState,
        cmd,
        setBackgroundChrome,
    };
})();
