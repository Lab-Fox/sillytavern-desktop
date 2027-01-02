import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const H = require('../../addons/youtube-studio/helpers.cjs');
const L = require('../../addons/youtube-studio/library.cjs');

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
