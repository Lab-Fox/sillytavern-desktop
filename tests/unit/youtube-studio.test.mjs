import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const H = require('../../addons/youtube-studio/helpers.cjs');
const L = require('../../addons/youtube-studio/library.cjs');
const P = require('../../addons/youtube-studio/powerpack.cjs');
const A = require('../../addons/youtube-studio/audio-lyrics.cjs');
const U = require('../../addons/youtube-studio/userscripts.cjs');

describe('youtube-studio helpers', () => {
    it('extracts video IDs from all YouTube URL shapes and bare IDs', () => {
        assert.equal(H.extractVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD123'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
        assert.equal(H.extractVideoId('not a video id'), '');
        assert.equal(H.extractVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), '');
    });

    it('normalizes URLs, video IDs, search queries, and rejects disallowed hosts', () => {
        assert.equal(H.normalizeTargetUrl('', 'youtube'), 'https://www.youtube.com/');
        assert.equal(H.normalizeTargetUrl('', 'music'), 'https://music.youtube.com/');
        assert.equal(H.normalizeTargetUrl('dQw4w9WgXcQ', 'youtube'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        assert.equal(H.normalizeTargetUrl('dQw4w9WgXcQ', 'music'), 'https://music.youtube.com/watch?v=dQw4w9WgXcQ');
        assert.equal(H.normalizeTargetUrl('lofi rain study', 'youtube'), 'https://www.youtube.com/results?search_query=lofi%20rain%20study');
        assert.equal(H.normalizeTargetUrl('lofi rain study', 'music'), 'https://music.youtube.com/search?q=lofi%20rain%20study');
        assert.equal(H.normalizeTargetUrl('youtube.com/watch?v=dQw4w9WgXcQ'), 'https://youtube.com/watch?v=dQw4w9WgXcQ');
        assert.equal(H.normalizeTargetUrl('https://evil.example.com/phish'), null);
        assert.equal(H.normalizeTargetUrl('http://127.0.0.1:9999/mock'), null);
        assert.equal(
            H.normalizeTargetUrl('http://127.0.0.1:9999/mock', 'youtube', { extraHosts: ['127.0.0.1'] }),
            'http://127.0.0.1:9999/mock',
        );
    });

    it('detects youtube vs youtube music site', () => {
        assert.equal(H.detectSite('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), 'music');
        assert.equal(H.detectSite('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube');
        assert.equal(H.detectSite('invalid'), 'youtube');
    });

    it('formats durations cleanly', () => {
        assert.equal(H.formatTime(0), '0:00');
        assert.equal(H.formatTime(65), '1:05');
        assert.equal(H.formatTime(3661), '1:01:01');
        assert.equal(H.formatTime(-5), '0:00');
        assert.equal(H.formatTime(NaN), '0:00');
    });

    it('clamps and sanitizes persisted settings', () => {
        const s = H.mergeSettings({
            site: 'music',
            mode: 'bogus',
            lastVisibleMode: 'background',
            pip: { corner: 'tl', width: 9999, height: 10 },
            split: { side: 'top', size: 50 },
            bg: { dim: 5, blur: 99, fit: 'contain' },
            pill: { visible: false, collapsed: true, x: 120.6, y: 80.2 },
        });
        assert.equal(s.site, 'music');
        assert.equal(s.mode, 'hidden');
        assert.equal(s.lastVisibleMode, 'background');
        assert.deepEqual(s.pip, { corner: 'tl', width: 800, height: 124 });
        assert.deepEqual(s.split, { side: 'top', size: 180 });
        assert.deepEqual(s.bg, {
            dim: 0.9,
            blur: 24,
            fit: 'contain',
            clarity: 'full',
            chatOpacity: 0.78,
            autoMute: false,
            ambientVolume: null,
        });
        assert.deepEqual(s.pill, { visible: false, collapsed: true, x: 121, y: 80 });
    });

    it('clamps Batch 2 bg clarity, chatOpacity, ambientVolume, minimizeAction, pinBehavior', () => {
        const s = H.mergeSettings({
            bg: { clarity: 'sides', chatOpacity: 0.05, autoMute: true, ambientVolume: 0.3 },
            minimizeAction: 'audio',
            pinBehavior: 'auto',
        });
        assert.equal(s.bg.clarity, 'sides');
        assert.equal(s.bg.chatOpacity, 0.15);
        assert.equal(s.bg.autoMute, true);
        assert.equal(s.bg.ambientVolume, 0.3);
        assert.equal(s.minimizeAction, 'audio');
        assert.equal(s.pinBehavior, 'auto');
    });
});

describe('youtube-studio library, pins & resume', () => {
    it('upserts, deduplicates, filters, and removes favorites', () => {
        let r = L.upsertFavorite([], { url: 'dQw4w9WgXcQ', title: 'Rain Loop', tag: 'ambience', preferredMode: 'background' });
        assert.equal(r.ok, true);
        assert.equal(r.list.length, 1);
        assert.equal(r.list[0].videoId, 'dQw4w9WgXcQ');

        // Duplicate same videoId updates title instead of adding a second row
        r = L.upsertFavorite(r.list, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Heavy Rain Loop', tag: 'lofi' });
        assert.equal(r.list.length, 1);
        assert.equal(r.list[0].title, 'Heavy Rain Loop');
        assert.equal(r.list[0].tag, 'lofi');

        r = L.upsertFavorite(r.list, { url: 'https://music.youtube.com/watch?v=abcdefghijk', title: 'Jazz Mix', tag: 'music' });
        assert.equal(r.list.length, 2);
        assert.equal(L.filterFavorites(r.list, { tag: 'music' }).length, 1);
        assert.equal(L.filterFavorites(r.list, { query: 'heavy' }).length, 1);

        const bad = L.upsertFavorite(r.list, { url: 'https://evil.example.com/nope' });
        assert.equal(bad.ok, false);

        const rm = L.removeFavorite(r.list, r.list[0].id);
        assert.equal(rm.removed, true);
        assert.equal(rm.list.length, 1);
    });

    it('resolves chat pins over character pins and unpins cleanly', () => {
        let p = L.defaultPins();
        let r = L.setPin(p, { scope: 'character', avatar: 'Fox.png', title: 'Forest Rain', url: 'dQw4w9WgXcQ', mode: 'background' });
        assert.equal(r.ok, true);
        p = r.pins;

        let match = L.resolvePin(p, { avatar: 'Fox.png', chatId: 'chat1' });
        assert.equal(match?.scope, 'character');
        assert.equal(match?.pin.title, 'Forest Rain');

        // Pin specific chat -> overrides character pin
        r = L.setPin(p, { scope: 'chat', avatar: 'Fox.png', chatId: 'chat1.jsonl', title: 'Boss Fight', url: 'abcdefghijk', mode: 'hidden' });
        assert.equal(r.ok, true);
        p = r.pins;

        match = L.resolvePin(p, { avatar: 'Fox.png', chatId: 'chat1' });
        assert.equal(match?.scope, 'chat');
        assert.equal(match?.pin.title, 'Boss Fight');
        assert.equal(L.listPins(p).length, 2);

        // Other chat on same character still falls back to character pin
        const fallback = L.resolvePin(p, { avatar: 'Fox.png', chatId: 'chat2' });
        assert.equal(fallback?.scope, 'character');

        const rm = L.removePin(p, { scope: 'chat', key: match.key });
        assert.equal(rm.removed, true);
        assert.equal(L.resolvePin(rm.pins, { avatar: 'Fox.png', chatId: 'chat1' })?.scope, 'character');
    });

    it('normalizes Continue Watching resume state safely', () => {
        const res = L.normalizeResume({
            enabled: true,
            autoStart: true,
            url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
            currentTime: 93.7,
            mode: 'background',
        });
        assert.equal(res.enabled, true);
        assert.equal(res.autoStart, true);
        assert.equal(res.site, 'music');
        assert.equal(res.videoId, 'dQw4w9WgXcQ');
        assert.equal(res.currentTime, 93);
        assert.equal(res.mode, 'background');
    });
});

describe('youtube-studio powerpack (Batch 3)', () => {
    it('blocks ad and ghost-play history URLs without touching normal video streams', () => {
        assert.equal(P.shouldBlockAdRequest('https://googleads.g.doubleclick.net/pagead/id'), true);
        assert.equal(P.shouldBlockAdRequest('https://www.youtube.com/pagead/interaction/'), true);
        assert.equal(P.shouldBlockAdRequest('https://www.youtube.com/youtubei/v1/player/ad_break'), true);
        assert.equal(P.shouldBlockAdRequest('https://rr1---sn.googlevideo.com/videoplayback?adformat=15_2_1'), true);
        assert.equal(P.shouldBlockAdRequest('https://rr1---sn.googlevideo.com/videoplayback?itag=251&mime=audio/webm'), false);
        assert.equal(P.shouldBlockAdRequest('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);

        assert.equal(P.shouldBlockHistoryRequest('https://www.youtube.com/api/stats/watchtime?docid=abc'), true);
        assert.equal(P.shouldBlockHistoryRequest('https://www.youtube.com/api/stats/playback?docid=abc'), true);
        assert.equal(P.shouldBlockHistoryRequest('https://www.youtube.com/ptracking?video_id=abc'), true);
        assert.equal(P.shouldBlockHistoryRequest('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);
    });

    it('normalizes A-B loop, bookmarks, start pages, and compact counts', () => {
        assert.deepEqual(P.normalizeABLoop({ a: 12.34, b: 45.67 }), { a: 12.3, b: 45.7, active: true });
        assert.deepEqual(P.normalizeABLoop({ a: 20, b: 10 }), { a: 20, b: null, active: false });
        assert.equal(P.normalizeABLoop(null), null);

        let r = P.addBookmark({}, 'dQw4w9WgXcQ', { time: 42.5, label: 'Chorus' });
        assert.equal(r.ok, true);
        r = P.addBookmark(r.map, 'dQw4w9WgXcQ', { time: 10, label: 'Intro' });
        assert.equal(r.map.dQw4w9WgXcQ[0].label, 'Intro'); // sorted by time
        const rm = P.removeBookmark(r.map, 'dQw4w9WgXcQ', r.map.dQw4w9WgXcQ[0].id);
        assert.equal(rm.removed, true);
        assert.equal(rm.map.dQw4w9WgXcQ.length, 1);

        assert.equal(P.startPageUrl('subscriptions'), 'https://www.youtube.com/feed/subscriptions');
        assert.equal(P.startPageUrl('music_library'), 'https://music.youtube.com/library');
        assert.equal(P.formatCompactCount(4200), '4.2K');
        assert.equal(P.formatCompactCount(1500000), '1.5M');
        assert.equal(P.formatCompactCount(95), '95');
    });

    it('fetches SponsorBlock, Return YouTube Dislike, and DeArrow from mock endpoints using SHA-256 prefix', async () => {
        const vid = 'dQw4w9WgXcQ';
        const prefix = P.sha256Prefix(vid, 4);
        const srv = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            if (req.url.startsWith(`/api/skipSegments/${prefix}`)) {
                return res.end(JSON.stringify([{ videoID: vid, segments: [{ UUID: 'u1', category: 'sponsor', segment: [30, 55] }] }]));
            }
            if (req.url.startsWith(`/votes?videoId=${vid}`)) {
                return res.end(JSON.stringify({ likes: 99000, dislikes: 4200, rating: 4.8 }));
            }
            if (req.url.startsWith(`/api/branding/${prefix}`)) {
                return res.end(JSON.stringify({ [vid]: { titles: [{ title: 'Clean Non-Clickbait Title', original: false }] } }));
            }
            res.end('{}');
        });
        await new Promise(r => srv.listen(0, '127.0.0.1', r));
        const base = `http://127.0.0.1:${srv.address().port}`;
        try {
            const segs = await P.fetchSponsorBlockSegments(vid, ['sponsor'], { apiBase: base });
            assert.equal(segs.length, 1);
            assert.equal(segs[0].start, 30);
            assert.equal(segs[0].end, 55);

            const ryd = await P.fetchReturnDislike(vid, { apiBase: base });
            assert.equal(ryd.dislikes, 4200);

            const da = await P.fetchDeArrowBranding(vid, { apiBase: base });
            assert.equal(da.title, 'Clean Non-Clickbait Title');
        } finally {
            srv.close();
        }
    });
});

describe('youtube-studio audio, glass & synced lyrics (Batch 4)', () => {
    it('merges audio EQ presets, custom bands, duckLevel, and visual settings safely', () => {
        const bass = A.mergeAudio({ eqPreset: 'bass', normalize: true, autoDuck: true, duckLevel: 0.01 });
        assert.deepEqual(bass.eqBands, [6, 4, 0, 0, 1]);
        assert.equal(bass.normalize, true);
        assert.equal(bass.duckLevel, 0.05);

        const custom = A.mergeAudio({ eqPreset: 'custom', eqBands: [-20, 5, 0, 25, 2] });
        assert.deepEqual(custom.eqBands, [-12, 5, 0, 12, 2]);

        const vis = A.mergeVisual({ adaptiveColor: false, pillHoverOpacity: 0.1, pillLocked: true });
        assert.equal(vis.adaptiveColor, false);
        assert.equal(vis.pillHoverOpacity, 0.25);
        assert.equal(vis.pillLocked, true);

        assert.equal(A.sleepFadeFactor(20000), 1);
        assert.equal(A.sleepFadeFactor(7500), 0.5);
        assert.equal(A.sleepFadeFactor(0), 0);
    });

    it('parses LRC timestamps, finds active lyric line, cleans YouTube titles, and fetches LRCLIB', async () => {
        const lines = A.parseLrc('[00:30.00] Third line\n[00:10.50] First line\n[00:15.00] Second line\n');
        assert.equal(lines.length, 3);
        assert.equal(lines[0].text, 'First line');
        assert.equal(A.activeLyricIndex(lines, 5), -1);
        assert.equal(A.activeLyricIndex(lines, 16), 1);
        assert.equal(A.activeLyricIndex(lines, 35), 2);

        const q = A.cleanTrackQuery('Nujabes - Luv(sic) (Official Music Video) [HD]', 'Nujabes - Topic');
        assert.equal(q.artist, 'Nujabes');
        assert.equal(q.title, 'Luv(sic)');

        const srv = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            if (req.url.startsWith('/api/get')) {
                return res.end(JSON.stringify({
                    trackName: 'Rainy Tavern',
                    artistName: 'Ambient Studio',
                    syncedLyrics: '[00:10.00] Rain taps\n[00:15.00] Firelight warms',
                }));
            }
            res.end('[]');
        });
        await new Promise(r => srv.listen(0, '127.0.0.1', r));
        try {
            const lyr = await A.fetchSyncedLyrics('Rainy Tavern', 'Ambient Studio', 240, { apiBase: `http://127.0.0.1:${srv.address().port}` });
            assert.equal(lyr?.synced, true);
            assert.equal(lyr?.lines.length, 2);
            assert.equal(lyr?.lines[1].text, 'Firelight warms');
        } finally {
            srv.close();
        }
    });
});

describe('youtube-studio userscripts manager (Batch 5)', () => {
    it('parses Tampermonkey metadata headers accurately', () => {
        const sample = `// ==UserScript==
// @name         Return YT Classic UI
// @version      2.3.1
// @description  Tweaks YouTube layout cleanly
// @author       Fox
// @match        https://www.youtube.com/*
// @include      *://music.youtube.com/*
// @exclude      https://www.youtube.com/embed/*
// @run-at       document-end
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// ==/UserScript==
console.log('hi');`;
        const meta = U.parseMetadata(sample);
        assert.equal(meta.name, 'Return YT Classic UI');
        assert.equal(meta.version, '2.3.1');
        assert.equal(meta.description, 'Tweaks YouTube layout cleanly');
        assert.equal(meta.author, 'Fox');
        assert.deepEqual(meta.match, ['https://www.youtube.com/*']);
        assert.deepEqual(meta.include, ['*://music.youtube.com/*']);
        assert.deepEqual(meta.exclude, ['https://www.youtube.com/embed/*']);
        assert.equal(meta.runAt, 'document-end');
        assert.deepEqual(meta.grant, ['GM_addStyle', 'GM_setValue', 'GM_getValue', 'GM_xmlhttpRequest']);
    });

    it('evaluates @match, @include, @exclude, regex, ports, and default YouTube matching', () => {
        assert.equal(U.matchPattern('*://*.youtube.com/*', 'https://www.youtube.com/watch?v=123'), true);
        assert.equal(U.matchPattern('*://*.youtube.com/*', 'https://music.youtube.com/watch?v=123'), true);
        assert.equal(U.matchPattern('*://*.youtube.com/*', 'https://example.com/watch?v=123'), false);
        assert.equal(U.matchPattern('http://127.0.0.1:*/*', 'http://127.0.0.1:54321/watch?v=abc'), true);
        assert.equal(U.matchPattern('/watch\\?v=abc/i', 'https://www.youtube.com/watch?v=ABC'), true);

        const s = U.normalizeScript({
            code: `// ==UserScript==\n// @name Test\n// @match *://*.youtube.com/*\n// @exclude *://*.youtube.com/embed/*\n// ==/UserScript==\n1;`,
        });
        assert.equal(U.matchesUrl(s, 'https://www.youtube.com/watch?v=abc'), true);
        assert.equal(U.matchesUrl(s, 'https://www.youtube.com/embed/abc'), false);
        assert.equal(U.matchesUrl({ ...s, enabled: false }, 'https://www.youtube.com/watch?v=abc'), false);

        // No @match/@include defaults to YouTube + YouTube Music
        const noHeader = U.normalizeScript({ code: 'console.log(1);' });
        assert.equal(U.matchesUrl(noHeader, 'https://music.youtube.com/'), true);
        assert.equal(U.matchesUrl(noHeader, 'https://example.com/'), false);
    });

    it('upserts, toggles, removes scripts and builds isolated GM_* runner code', () => {
        let r = U.upsertScript([], { code: '// ==UserScript==\n// @name A\n// ==/UserScript==\n1;', sourceUrl: 'https://example.com/a.user.js' });
        assert.equal(r.ok, true);
        assert.equal(r.list.length, 1);
        const id = r.script.id;

        // Deduplicates by sourceUrl on update
        r = U.upsertScript(r.list, { code: '// ==UserScript==\n// @name A v2\n// ==/UserScript==\n2;', sourceUrl: 'https://example.com/a.user.js' });
        assert.equal(r.list.length, 1);
        assert.equal(r.list[0].id, id);
        assert.equal(r.list[0].meta.name, 'A v2');

        // Editing by id without passing sourceUrl preserves existing sourceUrl
        r = U.upsertScript(r.list, { id, code: '// ==UserScript==\n// @name A v3\n// ==/UserScript==\n3;' });
        assert.equal(r.list[0].sourceUrl, 'https://example.com/a.user.js');
        assert.equal(r.list[0].meta.name, 'A v3');

        const toggled = U.toggleScript(r.list, id, false);
        assert.equal(toggled.list[0].enabled, false);

        const runner = U.buildRunnerCode(r.list[0], { theme: 'dark' }, 'secret-tok');
        assert.ok(runner.includes('GM_addStyle'));
        assert.ok(runner.includes('GM_xmlhttpRequest'));
        assert.ok(runner.includes('window.__ytStudioScriptErrors'));
        assert.ok(runner.includes('"theme":"dark"'));
        assert.ok(runner.includes('"secret-tok"'));

        const rm = U.removeScript(toggled.list, id);
        assert.equal(rm.removed, true);
        assert.equal(rm.list.length, 0);
    });

    it('fetches .user.js over mock HTTP when allowLocal is true and rejects plain HTTP otherwise', async () => {
        const scriptBody = '// ==UserScript==\n// @name Mock Script\n// @version 1.2\n// ==/UserScript==\nwindow.__ok = true;';
        const srv = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/javascript' });
            res.end(scriptBody);
        });
        await new Promise(r => srv.listen(0, '127.0.0.1', r));
        const url = `http://127.0.0.1:${srv.address().port}/mock.user.js`;
        try {
            await assert.rejects(() => U.fetchScriptFromUrl(url), /https:\/\//);
            const fetched = await U.fetchScriptFromUrl(url, { allowLocal: true });
            assert.equal(fetched.meta.name, 'Mock Script');
            assert.equal(fetched.meta.version, '1.2');
            assert.ok(fetched.code.includes('window.__ok = true'));
        } finally {
            srv.close();
        }
    });
});
