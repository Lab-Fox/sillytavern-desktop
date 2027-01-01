// Co-pilot: which extension breaks or slows SillyTavern (Batch 70). Copies of the user's extensions run in the test SillyTavern
// (api.bench): first none, then all of them, and when all break it, halves of them until the guilty one is found. Times come from one
// start and a made-up chat: how long each took to load, and who used the processor (a profile). The user's SillyTavern isn't touched;
// "Turn off" uses SillyTavern's own switch for extensions, or its settings file when the page doesn't come up.
'use strict';
const fs = require('fs');
const path = require('path');
const { fail, handleOf } = require('./apply-util.cjs');

const OPS = new Set(['switch_extension']);

const SLOW_START = 500, SLOW_USE = 250, SLOW_STYLE = 300, MOST = 3; // (ms; how many that break it are looked for)
const SECRET = /key|token|secret|passw|auth|cookie|bearer/i;
const TP = 'third-party/';
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// ---- what is there ----
// own: SillyTavern's own ones too
async function installed(api, { own = false } = {}) {
    const root = api.sillytavern.folder(), h = await handleOf(api).catch(() => 'default-user'), file = path.join(root, 'data', h, 'settings.json'), ext = readJson(file)?.extension_settings || {}, off = new Set(ext.disabledExtensions || []);
    const list = [];
    // (the user's own folder comes first: SillyTavern takes that one when both have it)
    for (const [dir, all, st] of [[path.join(root, 'data', h, 'extensions'), false], [path.join(root, 'public', 'scripts', 'extensions', 'third-party'), true], ...(own ? [[path.join(root, 'public', 'scripts', 'extensions'), true, true]] : [])]) {
        let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() || (e.isSymbolicLink() && fs.statSync(path.join(dir, e.name), { throwIfNoEntry: false })?.isDirectory())).map(e => e.name); } catch { /* none */ } // (a linked folder too, as SillyTavern does)
        for (const folder of names) {
            const from = path.join(dir, folder), m = readJson(path.join(from, 'manifest.json'));
            if (!m || list.some(x => x.folder === folder)) continue;
            list.push({ folder, name: String(m.display_name || folder).slice(0, 60), version: String(m.version || '').slice(0, 20), from, id: st ? folder : TP + folder, on: !off.has(st ? folder : TP + folder), needs: (Array.isArray(m.dependencies) ? m.dependencies : []).map(String), css: !!m.css, ours: m.author === 'SillyTavern Desktop Co-pilot', all });
        }
    }
    return { list: list.sort((a, b) => a.name.localeCompare(b.name)), settings: ext, file, rel: `data/${h}/settings.json` };
}
// The user's settings of their extensions, for the copies: without keys and passwords, and nothing of SillyTavern's own parts.
const OWN_PARTS = /^(apiUrl|apiKey|autoConnect|notifyUpdates|disabledExtensions|expressionOverrides|memory|note|caption|expressions|connectionManager|dice|regex|regex_presets|character_allowed_regex|preset_allowed_regex|tts|sd|chromadb|translate|objective|quickReply|quickReplyV2|randomizer|speech_recognition|rvc|hypebot|vectors|variables|attachments|character_attachments|disabled_attachments|gallery)$/;
function without(v, depth = 0) {
    if (depth > 12) return null;
    if (Array.isArray(v)) return v.map(x => without(x, depth + 1));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) && typeof x === 'string' ? '' : without(x, depth + 1)]));
    return v;
}
const settingsFor = ext => Object.fromEntries(Object.entries(ext).filter(([k]) => !OWN_PARTS.test(k)).map(([k, v]) => [k, without(v)]));

// ---- finding the guilty ones ----
// bad(list) → is it broken with exactly these on? One that breaks it alone, or (nobody alone) the smallest group that was found.
async function guilty(list, bad) {
    let now = list;
    while (now.length > 1) {
        const half = now.slice(0, Math.ceil(now.length / 2)), rest = now.slice(half.length);
        if (await bad(half)) now = half; else if (await bad(rest)) now = rest; else return now;
    }
    return now;
}
// (one that needs another one isn't loaded without it)
function withNeeds(some, all) {
    const out = new Set(some.map(x => x.folder)), more = [...some];
    while (more.length) for (const n of more.pop().needs) { const x = all.find(y => TP + y.folder === n || y.folder === n); if (x && !out.has(x.folder)) { out.add(x.folder); more.push(x); } }
    return out;
}

// Whose error it is: the first place of an extension in it
const ownerOf = e => { const m = /third-party\/([^/"'\s]+)\//.exec(`${e.where}\n${e.text}`) || /"third-party\/([^"]+)"/.exec(e.text); try { return m ? decodeURIComponent(m[1]) : ''; } catch { return m[1]; } };
// Only because the test has no internet, no server plugins and a made-up AI
const CUT_OFF = /no internet|ERR_BLOCKED_BY_CLIENT|Failed to fetch|NetworkError|net::ERR_|Load failed|\/api\/plugins\/|status(?: of)? 40[34]|WebSocket connection|not connected/i;
const clean = t => String(t).replace(/https?:\/\/127\.0\.0\.1:\d+/g, '').split('\n').filter((l, i) => i === 0 || /third-party\//.test(l)).slice(0, 4).join('\n').slice(0, 500);

// Like a person: writes, sends a message, reads the answer, opens another chat and comes back.
const USE = `const box = document.querySelector('#send_textarea'); box.focus();
for (let i = 1; i <= 40; i++) { box.value = 'The light on the water moves with the wind and'.slice(0, i); box.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })); box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true })); await t.sleep(16); }
await t.send('The light on the water moves.'); const chat = document.querySelector('#chat'); for (let i = 0; i < 20; i++) { chat.scrollTop = i % 2 ? 0 : 400; await t.sleep(16); }
await t.openChat('Ferry Captain'); await t.openChat('Lantern Keeper'); return 'ok';`;

// → { list: [{ folder, name, verdict: 'stops' | 'together' | 'errors' | 'slow' | 'cut' | 'fine' | 'off' | 'unknown', start, use, errors }], none, all, rounds, ms }
async function check(api, { mine = true, step = () => {}, signal = null } = {}) {
    if (!api.bench?.round) throw new Error('This needs a newer SillyTavern Desktop.');
    const t0 = Date.now(), got = await installed(api), on = got.list.filter(x => x.on), settings = mine ? settingsFor(got.settings) : null, { HARNESS } = require('./build.cjs'); let rounds = 0;
    if (!on.length) return { list: got.list.map(x => ({ ...pick(x), verdict: 'off', errors: [] })), none: null, all: null, rounds: 0, ms: 0, mine };
    const stop = () => { if (signal?.aborted) throw new Error('Stopped.'); };
    step({ what: 'start' }); await api.bench.start(); stop();
    try {
        step({ what: 'copy', n: on.length }); await api.bench.borrow(on); stop();
        const everyone = on.map(x => TP + x.folder);
        const go = async (some, { limit = 30000, use = false } = {}) => {
            stop(); rounds++; const keep = withNeeds(some, on), r = await api.bench.round({ off: everyone.filter(n => !keep.has(n.slice(TP.length))), settings, limit });
            if (r.ready && use) { const m = await api.bench.measure(`(${HARNESS})(${JSON.stringify(USE)}, 50000)`, 60000); Object.assign(r, { cpu: m.cpu, style: m.style, used: !m.error && m.value?.ok === true, error: r.error || m.error || (m.value?.ok === false ? m.value.error : '') }); }
            r.errors = api.bench.errors(); return r;
        };
        step({ what: 'none' }); const none = await go([], { limit: 60000, use: true });
        if (!none.ready) throw new Error('The test SillyTavern doesn\'t start without extensions either, so it can\'t tell which one is at fault.');
        const limit = Math.max(15000, none.ms * 4 + on.length * 1500);
        // Who stops the page from coming up
        let left = on; const stops = [], together = [];
        step({ what: 'all', n: on.length }); let all = await go(left, { limit, use: true });
        while (!all.ready && stops.length + together.length < MOST) {
            const bad = async some => { step({ what: 'halves', n: some.length }); return !(await go(some, { limit })).ready; }, who = await guilty(left, bad);
            if (who.length > 1) { together.push(...who); left = left.filter(x => !who.includes(x)); } else { stops.push(who[0]); left = left.filter(x => x !== who[0]); }
            step({ what: 'rest', n: left.length }); all = await go(left, { limit, use: true });
        }
        // It comes up, and then one can't write or read in it any more
        const broken = [];
        while (all.ready && !all.used && none.used && left.length && broken.length < MOST) { const who = await guilty(left, async some => { step({ what: 'halves', n: some.length }); const r = await go(some, { limit, use: true }); return r.ready && !r.used; }); broken.push(...who); left = left.filter(x => !who.includes(x)); step({ what: 'rest', n: left.length }); const again = await go(left, { limit, use: true }); again.errors = [...all.errors, ...again.errors]; all = again; }
        // Slower to draw, and a profile doesn't say by whom (CSS)
        let heavy = []; const more = all.ready ? (all.style || 0) - (none.style || 0) : 0;
        if (more > SLOW_STYLE && left.length) { heavy = await guilty(left, async some => { step({ what: 'halves', n: some.length }); const r = await go(some, { limit, use: true }); return r.ready && r.style - none.style > more / 2; }); if (heavy.length > 1) heavy = []; }
        const known = new Set(none.errors.map(e => clean(e.text))), list = got.list.map(x => {
            const o = { ...pick(x), start: 0, use: 0, errors: [] }; if (!x.on) return { ...o, verdict: 'off' };
            const mineOf = (all.errors || []).filter(e => e.level !== 'warning' && e.level !== 'blocked' && ownerOf(e) === x.folder && !known.has(clean(e.text)));
            o.start = all.times?.[TP + x.folder] || 0; o.use = all.cpu?.[x.folder] || 0; if (heavy.includes(x)) o.draw = Math.round(more);
            for (const e of mineOf) { const text = clean(e.text), same = o.errors.find(y => y.text === text); if (same) same.count += e.count; else if (o.errors.length < 5) o.errors.push({ text, count: e.count, cut: CUT_OFF.test(e.text) }); } const real = o.errors.filter(e => !e.cut);
            o.verdict = stops.includes(x) ? 'stops' : together.includes(x) ? 'together' : broken.includes(x) ? 'breaks' : !all.ready ? 'unknown' : real.length ? 'errors' : o.start >= SLOW_START || o.use >= SLOW_USE || o.draw ? 'slow' : o.errors.length ? 'cut' : 'fine';
            return o;
        });
        const ORDER = ['stops', 'breaks', 'together', 'errors', 'slow', 'unknown', 'cut', 'fine', 'off']; list.sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || (b.start + b.use) - (a.start + a.use));
        return { list, none: { ms: none.ms, style: none.style }, all: all.ready ? { ms: all.ms, style: all.style } : null, without: on.length - left.length, others: (all.errors || []).filter(e => e.level === 'error' && !ownerOf(e) && !known.has(clean(e.text))).slice(0, 5).map(e => clean(e.text)), rounds, ms: Date.now() - t0, mine, at: Date.now() };
    } finally { await api.bench.trial('', null).catch(() => {}); } // (the copies and the settings are gone again)
}
const pick = x => ({ folder: x.folder, name: x.name, version: x.version, on: x.on, ours: x.ours });

// In words, for the model
const SAYS = { stops: 'SillyTavern\'s page does not come up with it', breaks: 'one can\'t write or change chats with it', together: 'the page does not come up when these are on together', errors: 'has errors', slow: 'slow', unknown: 'could not be judged', cut: 'only errors that may come from the test (it has no internet and no server plugins)', fine: 'fine', off: 'switched off, not tested' };
function inWords(r) {
    if (!r.none) return 'The user has no extensions that are switched on.';
    const row = x => `- "${x.name}" (folder ${x.folder}${x.version ? `, version ${x.version}` : ''}${x.ours ? ', made by you: read_extension gives its files' : ''}): ${SAYS[x.verdict]}${x.verdict === 'off' ? '' : `. Loading ${x.start} ms, processor in use ${x.use} ms${x.draw ? `, drawing the page ${x.draw} ms more` : ''}`}${x.errors.map(e => `\n  ${e.cut ? '(perhaps only in the test) ' : ''}${e.text.replace(/\n/g, '\n  ')}${e.count > 1 ? ` (${e.count} times)` : ''}`).join('')}`;
    return [`Copies of the user's extensions were tested in the test SillyTavern (${r.rounds} starts, made-up chats${r.mine ? ', with their settings' : ', without their settings'}).`, `The page was ready after ${r.none.ms} ms without extensions${r.all ? `, ${r.all.ms} ms with ${r.without ? 'the others' : 'all'}` : ', and never with them'}.`, ...r.list.map(row), ...(r.others.length ? ['Errors nobody can be named for:', ...r.others.map(t => `- ${t}`)] : [])].join('\n');
}

// ---- switching one off or on in the user's SillyTavern ----
async function turn(api, folder, on, { kept = false } = {}) {
    const got = await installed(api, { own: true }), x = got.list.find(e => e.folder === folder); if (!x) throw new Error('That extension isn\'t there any more.');
    const asked = api.sillytavern.page('extensionSwitch', { name: x.id, on }), late = new Promise(r => { setTimeout(() => r(null), 8000).unref?.(); });
    const page = await Promise.race([asked.catch(() => null), late]);
    if (page?.ok) return { ok: true, name: x.name, how: 'page' };
    if (page?.refused) return { ok: false, error: page.refused };
    // The page doesn't come up: its settings file, with a copy kept
    const s = readJson(got.file); if (!s?.extension_settings) return { ok: false, error: 'SillyTavern\'s settings couldn\'t be read.' };
    const was = s.extension_settings.disabledExtensions || [], now = on ? was.filter(n => n !== x.id) : [...new Set([...was, x.id])];
    if (!kept) await api.changes.record({ folder: api.sillytavern.folder(), kind: 'extension-switch', target: { folder, on }, before: !on, after: on, files: [got.rel] });
    s.extension_settings.disabledExtensions = now; const tmp = `${got.file}.tmp-copilot`; fs.writeFileSync(tmp, JSON.stringify(s, null, 4)); fs.renameSync(tmp, got.file);
    return { ok: true, name: x.name, how: 'file' };
}

async function currentOf(api, p) {
    const x = (await installed(api, { own: true })).list.find(e => e.folder === p.folder);
    return !x ? { problem: `there is no extension with the folder "${String(p.folder).slice(0, 60)}": list_extensions has their folders` } : x.on === p.on ? { problem: `"${x.name}" is switched ${p.on ? 'on' : 'off'} already` } : { name: x.name, current: x.on };
}
async function apply(api, p) {
    const journal = await api.changes.record({ folder: api.sillytavern.folder(), kind: 'extension-switch', target: { folder: p.folder, name: p.shown?.name }, before: !p.on, after: p.on, files: [(await installed(api)).rel] });
    const r = await turn(api, p.folder, p.on, { kept: true }); if (!r.ok) return fail(r.error);
    return { ok: true, change: { journal, op: p.op, target: { folder: p.folder, name: p.shown?.name } }, reload: true };
}
async function undo(api, change, e) { const r = await turn(api, e.target?.folder || change.target.folder, e.before, { kept: true }); return r.ok ? { ok: true, how: 'item', reload: true } : fail(r.error); }

module.exports = { OPS, currentOf, apply, undo, installed, settingsFor, guilty, withNeeds, ownerOf, check, inWords, turn, USE, SAYS };
