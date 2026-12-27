'use strict';

const fs = require('fs');
const path = require('path');

// Asking Chub about many cards without being a burden. Chub closes its door for
// about a day (Cloudflare, "1015") when somebody asks too fast: 235 cards at three
// a second were too many. So: one card every few seconds, a limit per hour, a stop
// at the first "too many", and it goes on by itself later.

const GAP_MS = 6000;
const PER_HOUR = 100;
const HOUR = 60 * 60 * 1000;
const FRESH_MS = 7 * 24 * HOUR;
const PAUSES = [60000, 5 * 60000, 15 * 60000]; // no internet, or Chub is out of order: tried again after these
const ANSWERS = new Set(['not-found', 'unauthorized']); // they count as an answer, not as a failure to try again

// A small file of its own (it is written at every request; the links and pins are
// in another one). What counts is in the memory: a write that fails changes nothing.
function createPaceFile(file) {
    let data = {};
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* the first time */ }
    return {
        get: (key, fallback) => data[key] ?? fallback,
        set(key, value) { data[key] = value; try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } catch { /* held by another program: the next one */ } },
    };
}

// What was asked lately, and until when Chub doesn't want to hear more. Kept on
// the disk: a new start of the app changes nothing about it.
function createPace(storage, { gapMs = GAP_MS, perHour = PER_HOUR, now = Date.now } = {}) {
    const read = () => { const s = storage.get('chubPace', {}); return { closedUntil: Number(s?.closedUntil) || 0, asked: (Array.isArray(s?.asked) ? s.asked : []).filter(t => t > now() - HOUR && t <= now()) }; };
    return {
        closedUntil: () => { const t = read().closedUntil; return t > now() ? t : 0; },
        close(ms) { storage.set('chubPace', { ...read(), closedUntil: now() + Math.max(60000, Number(ms) || HOUR) }); },
        used() { const s = read(); storage.set('chubPace', { ...s, asked: [...s.asked, now()] }); },
        // How long to wait before the next card of a long list.
        wait() {
            const { closedUntil, asked } = read();
            if (closedUntil > now()) return closedUntil - now();
            const gap = asked.length ? asked[asked.length - 1] + gapMs - now() : 0;
            const full = asked.length >= perHour ? asked[asked.length - perHour] + HOUR - now() : 0;
            return Math.max(0, gap, full);
        },
        // About how long a list takes from here.
        estimate(count) { return Math.max(count * gapMs, (count / perHour - 1) * HOUR) + (read().closedUntil > now() ? read().closedUntil - now() : 0); },
    };
}

// fetchOne({ avatar, fullPath }, signal) -> chub.cjs' answer. onResult(target, answer), onChange(state).
function createChecks({ pace, fetchOne, onResult, onChange, onError = () => {}, pauses = PAUSES, now = Date.now }) {
    let run = null, shut = false;
    const IDLE = { running: false, done: 0, total: 0, ok: 0, failed: 0 };
    let state = IDLE;
    const tell = patch => { state = { ...state, ...patch }; onChange(state); };

    const sleep = (ms, signal) => new Promise(resolve => {
        const end = now() + ms;
        let timer = null;
        const stop = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); resolve(); };
        // In short steps: the PC may sleep meanwhile.
        const step = () => { const left = end - now(); if (left <= 0) stop(); else timer = setTimeout(step, Math.min(left, 30000)); };
        signal.addEventListener('abort', stop);
        step();
    });

    async function work(queue, signal) {
        let noAnswer = 0, pause = 0;
        const rest = async () => {
            const ms = pauses[Math.min(pause++, pauses.length - 1)];
            noAnswer = 0;
            tell({ offline: true, againAt: now() + ms, leftMs: pace.estimate(queue.length) + ms });
            await sleep(ms, signal);
        };
        while (queue.length && !signal.aborted) {
            const wait = pace.wait();
            const closedUntil = pace.closedUntil();
            if (wait > 0) {
                tell({ closedUntil, leftMs: pace.estimate(queue.length) });
                await sleep(wait, signal);
                continue;
            }
            const target = queue[0];
            pace.used();
            const res = await fetchOne(target, signal);
            if (signal.aborted) return;
            if (res.reason === 'rate-limited') { pace.close(res.retryAfterMs); continue; }
            if (res.pictureClosedMs !== undefined) pace.close(res.pictureClosedMs); // (the card came, its picture's server has had enough)
            if (res.reason === 'network-error' || res.reason === 'timeout') {
                if (++noAnswer >= 3) await rest();
                continue;
            }
            // (Chub itself is out of order: not hundreds of tries)
            if (res.reason === 'server-error') noAnswer++; else noAnswer = pause = 0;
            queue.shift();
            onResult(target, res);
            tell({ done: state.done + 1, ok: state.ok + (res.ok ? 1 : 0), failed: state.failed + (res.ok ? 0 : 1), closedUntil: pace.closedUntil(), offline: false, leftMs: pace.estimate(queue.length) });
            if (noAnswer >= 5 && queue.length) await rest();
        }
        if (!signal.aborted) tell({ running: false, finished: true, leftMs: 0 });
    }

    return {
        state: () => state,
        start(targets) {
            if (shut) return Promise.resolve();
            this.stop();
            const ac = new AbortController();
            run = ac;
            state = { ...IDLE, running: targets.length > 0, total: targets.length, finished: targets.length === 0, closedUntil: pace.closedUntil(), leftMs: pace.estimate(targets.length) };
            onChange(state);
            return work([...targets], ac.signal)
                .catch(err => { onError(err); if (run === ac) tell({ running: false, broken: true }); })
                .finally(() => { if (run === ac) run = null; });
        },
        stop() {
            if (!run) return false;
            run.abort();
            run = null;
            state = { ...state, running: false, stopped: true };
            onChange(state);
            return true;
        },
        shut() { shut = true; this.stop(); },
    };
}

// Which cards a click on "Check Updates" asks about: the longest not looked at
// first, none that was answered within a week.
function dueCards(cards, known, now = Date.now()) {
    return cards
        .filter(c => !c.parseError && !c.ignored && c.source?.fullPath)
        .map(c => {
            const k = known.get(c.avatar);
            const same = k && k.fullPath === c.source.fullPath;
            return { avatar: c.avatar, fullPath: c.source.fullPath, at: same && (k.ok || ANSWERS.has(k.reason)) ? k.fetchedAt || 0 : 0 };
        })
        .filter(t => now - t.at > FRESH_MS)
        .sort((a, b) => a.at - b.at)
        .map(({ avatar, fullPath }) => ({ avatar, fullPath }));
}

// SillyTavern writes a card's date in two ways: 2026-08-11T10:00:00.000Z and (long ago) 2023-5-12 @21h 32m 29s 228ms
function cardDate(text) {
    const m = /^(\d+)-(\d+)-(\d+)\s*@\s*(\d+)h\s*(\d+)m\s*(\d+)s/.exec(String(text || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : Date.parse(text || '');
}

module.exports = { createPaceFile, cardDate, GAP_MS, PER_HOUR, FRESH_MS, createPace, createChecks, dueCards };
