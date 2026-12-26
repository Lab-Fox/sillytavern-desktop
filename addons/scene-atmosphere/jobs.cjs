'use strict';

// Work for a SillyTavern page: one page takes it, does it and answers.
// The same file is in card-tracker, char-loadouts, story-reader and
// scene-atmosphere (an add-on can't use files of another one): change all four.
//
// Pages of another SillyTavern (a second install, a remote one) are open in the
// same app and hear every call too, so they are turned away here. Read-only and
// kept-ready pages stay away by themselves (mayWork() in page.js).

const crypto = require('crypto');

const NO_PAGE = 'Open your SillyTavern tab first (a read-only copy can\'t do this), then try again.';
const CLAIM_MS = 5000;

function createPageJobs(api, globalName, { claimMs = CLAIM_MS } = {}) {
    const pending = new Map();

    const isMainServer = url => {
        try { return new URL(url).origin === new URL(api.sillytavern.url()).origin; } catch { return false; }
    };

    const finish = (jobId, result) => {
        const job = pending.get(jobId);
        if (!job) return false;
        clearTimeout(job.timer);
        clearTimeout(job.waiting);
        pending.delete(jobId);
        job.resolve(result);
        return true;
    };

    // Answers { ok: false, error, timedOut } when nobody does the work; timedOut
    // means a page has it, so it may still happen.
    // to: only this page (its token), when the work is about what is open in it.
    // The answer says which page it was (page).
    const run = (payload, timeoutMs = 20000, to = '') => {
        if (api.pages.count() <= 0) return Promise.resolve({ ok: false, error: NO_PAGE });
        const jobId = crypto.randomBytes(8).toString('hex');
        return new Promise(resolve => {
            pending.set(jobId, {
                payload,
                resolve,
                owner: null,
                to,
                waiting: setTimeout(() => finish(jobId, { ok: false, error: NO_PAGE }), claimMs),
                timer: setTimeout(() => finish(jobId, { ok: false, timedOut: true, error: 'SillyTavern didn\'t answer in time.' }), timeoutMs),
            });
            Promise.resolve()
                .then(() => api.pages.run(`window.${globalName}?.runJob(${JSON.stringify(jobId)})`))
                .catch(err => finish(jobId, { ok: false, error: err?.message || String(err) }));
        });
    };

    api.pages.handle('job-pull', (page, jobId, pageToken) => {
        const job = pending.get(String(jobId || ''));
        if (!job || job.owner || !pageToken || (job.to && job.to !== String(pageToken)) || !isMainServer(page?.url)) return { claimed: false };
        job.owner = String(pageToken);
        clearTimeout(job.waiting);
        return { claimed: true, ...job.payload };
    });

    api.pages.handle('job-done', (page, jobId, result, pageToken) => {
        const key = String(jobId || '');
        const job = pending.get(key);
        if (!job || !job.owner || job.owner !== String(pageToken || '') || !isMainServer(page?.url)) return { ok: false };
        finish(key, result && typeof result === 'object' ? { ...result, page: job.owner } : { ok: false, error: 'Invalid page response.' });
        return { ok: true };
    });

    return {
        run,
        isMainServer,
        stop: () => { for (const id of [...pending.keys()]) finish(id, { ok: false, error: 'The add-on was turned off.' }); },
    };
}

module.exports = { createPageJobs, NO_PAGE };
