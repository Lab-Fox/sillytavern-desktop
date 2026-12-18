// Shared bits of the speed tests (tests/perf): where test data goes, the
// throwaway-clone check, and the Batch 12 limits.
import path from 'path';
import { fileURLToPath } from 'url';

export const APP_ROOT = fileURLToPath(new URL('../..', import.meta.url));
// Speed tests default to the SSD (.test-runs, ignored by git) even when
// ST_RUNS points somewhere else: loading times on the S: hard disk are wrong.
export const RUNS = process.env.ST_PERF_RUNS || path.join(APP_ROOT, '.test-runs');
export const RESULTS = path.join(RUNS, 'perf');
export const CLONE = process.env.ST_CLONE || '';

export const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
export const has = k => process.argv.includes(`--${k}`);

// Never a real SillyTavern install: only throwaway clones (clones\st, clones\st-latest).
export function requireClone() {
    if (!/clones[\\/]st/.test(CLONE)) {
        console.log('Set ST_CLONE to a throwaway clone (a path containing clones\\st).');
        process.exit(1);
    }
}

// The "Done when" lines of Batch 12, in milliseconds.
export const LIMITS = {
    typingP95: 60,       // a typing step with 1,000 messages shown (95th percentile frame)
    scrollingAll: 1500,  // 120 scroll steps with 1,000 messages shown
    showAllBlock: 200,   // longest blocked stretch while "Show all" loads 1,000 messages
};

// Checks a bench result against the limits; returns [{ name, ok, info }].
export function judge(r) {
    const n = v => (typeof v === 'number' ? v : NaN);
    const row = (name, value, limit, unit = 'ms') => ({
        name, ok: n(value) < limit, info: Number.isFinite(value) ? `${value} ${unit} (limit ${limit} ${unit})` : 'not measured',
    });
    return [
        row('typing step (p95)', r?.typingAll?.p95, LIMITS.typingP95),
        row('scrolling with all messages shown', r?.scrollingAll?.ms, LIMITS.scrollingAll),
        row('show all: no block longer than', r?.showAll?.longest, LIMITS.showAllBlock),
    ];
}
