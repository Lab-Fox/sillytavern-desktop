// jobs.cjs: how an add-on gets work done in the SillyTavern page, and only in the right one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const IDS = ['card-tracker', 'char-loadouts', 'story-reader', 'scene-atmosphere'];
const file = id => new URL(`../../addons/${id}/jobs.cjs`, import.meta.url);
const { createPageJobs } = require('../../addons/story-reader/jobs.cjs');

const HERE = 'http://localhost:8000/', OTHER = 'http://other-pc:8000/';
function setup(opts) {
    const handlers = new Map();
    let jobId = null;
    const api = {
        sillytavern: { url: () => HERE },
        pages: { count: () => 1, handle: (c, fn) => handlers.set(c, fn), run: code => { jobId = /runJob\("([0-9a-f]+)"\)/.exec(code)[1]; } },
    };
    const jobs = createPageJobs(api, '__x', opts);
    return { jobs, api, id: async () => { await null; return jobId; }, pull: (url, ...a) => handlers.get('job-pull')({ url }, ...a), done: (url, ...a) => handlers.get('job-done')({ url }, ...a) };
}

test('the four add-ons have the same jobs.cjs', () => {
    const [first, ...rest] = IDS.map(id => fs.readFileSync(file(id), 'utf8'));
    for (const other of rest) assert.equal(other, first);
});

test('one page of the SillyTavern in use gets the work, never one of another', async () => {
    const t = setup();
    const p = t.jobs.run({ kind: 'k' });
    const id = await t.id();
    assert.equal(t.pull(OTHER, id, 'a').claimed, false);
    assert.equal(t.pull(HERE, id, '').claimed, false);
    assert.deepEqual(t.pull(HERE, id, 'b'), { claimed: true, kind: 'k' });
    assert.equal(t.pull(HERE, id, 'c').claimed, false);
    assert.equal(t.done(HERE, id, { ok: true, from: 'c' }, 'c').ok, false);
    assert.equal(t.done(OTHER, id, { ok: true, from: 'b' }, 'b').ok, false);
    assert.equal(t.done(HERE, id, { ok: true, from: 'b' }, 'b').ok, true);
    assert.deepEqual(await p, { ok: true, from: 'b', page: 'b' });

    const only = t.jobs.run({}, 1000, 'b'); // what is open in one tab is done in that tab
    const next = await t.id();
    assert.equal(t.pull(HERE, next, 'a').claimed, false);
    assert.equal(t.pull(HERE, next, 'b').claimed, true);
    t.done(HERE, next, { ok: true }, 'b');
    assert.equal((await only).page, 'b');
});

test('nobody takes it, nobody finishes it, the add-on is turned off', async () => {
    const t = setup({ claimMs: 20 });
    const nobody = await t.jobs.run({}, 1000);
    assert.equal(nobody.ok, false);
    assert.equal(nobody.timedOut, undefined);

    const late = t.jobs.run({}, 60);
    t.pull(HERE, await t.id(), 'a');
    assert.equal((await late).timedOut, true); // a page has it: it may still happen

    const off = t.jobs.run({}, 1000);
    t.jobs.stop();
    assert.equal((await off).ok, false);

    t.api.pages.count = () => 0;
    assert.equal((await t.jobs.run({})).ok, false);
});
