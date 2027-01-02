// Co-pilot: the main part. Keeps the sessions (one list per SillyTavern
// folder), sends the conversation through the Connection Profile the user
// picked (api.sillytavern.page('generate')) and streams the reply to the
// side panel. What a reply proposes is only applied with the user's click.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ctx = require('./context.cjs');
const protocol = require('./protocol.cjs');
const prompt = require('./prompt.cjs');
const lookups = require('./lookups.cjs');
const applier = require('./apply.cjs');
const looks = require('./looks.cjs');
const build = require('./build.cjs');
const repair = require('./repair.cjs');
const conversation = require('./talk.cjs');
const pack = require('./pack.cjs');
const web = require('./web.cjs');
const applyChat = require('./apply-chat.cjs');
const R = require('./replace.cjs');
const textFiles = require('./texts.cjs');
const oneMore = require('./version.cjs');
const sent = require('./sent.cjs');
const story = require('./apply-story.cjs');
const fieldsOf = require('./fields.cjs');
const guard = require('./guard.cjs');
const request = require('./request.cjs');
const budget = require('./budget.cjs');
const native = require('./native.cjs');
const owned = require('./own.cjs'); // (connections of the co-pilot's own)
const textCalls = require('./calls.cjs');
const { fitFind, missingTarget, sameChange, inOrder } = require('./apply-util.cjs');
const playbooks = require('./playbooks.cjs');
const skills = require('./skills.cjs');
const plugged = require('./plugins.cjs');
const memory = require('./memory.cjs');
const steps = require('./steps.cjs');
const summary = require('./summary.cjs');

const MAX_STEPS = 10;        // (when it doesn't keep working by itself)
const WEB_STEPS = 14;        // with the internet: a search, a few pages, then the work
const LONG_STEPS = 60;       // while it keeps working by itself: what ends a turn is the answer, what may be read, or Stop
const BUILD_STEPS = 14;      // while an extension is built: writing it, looking things up, and five rounds of correcting
const BUILDERS = ['make-extension', 'make-overhaul']; // their playbooks
const RUN = crypto.randomBytes(4).toString('hex'); // this run of the app
const IDLE = 60 * 60 * 1000;                       // providers have forgotten a request's start by then

let api = null;
let plugins = null; // plugins (user/plugins), see plugins.cjs
let books = null; // the playbooks (the user's own are in user/playbooks, for every SillyTavern folder)
const MAX_BOOKS = 2;
const mostBooks = list => (list.some(p => p.name === 'make-overhaul') ? 3 : MAX_BOOKS); // (it needs the one for looks and the one for extensions)
const SOURCE = 'card-from-text';
const MAKERS = { card: 'make-card', lorebook: 'make-lorebook', persona: 'make-persona' };
const MAKE = /\b(make|create|write|turn|build|generate|buat|buatkan|bikin|jadikan)\b|作|做|写|寫|创建|創建|生成|만들/i;
let mem = null; // memory and house rules (user/memory.json, for every SillyTavern folder)
const page = (name, args) => api.sillytavern.page(name, args);
let busy = null; // { sessionId, text, ctl }

const hashOf = folder => crypto.createHash('sha1').update(path.resolve(folder).toLowerCase()).digest('hex').slice(0, 12);
const folder = () => api.sillytavern.folder();
const sessionsDir = () => path.join(api.dir, 'user', 'sessions', hashOf(folder()));
const SESSION_ID = /^[a-z0-9]+-[a-f0-9]{6}$/;

// dir: a session's folder (a reply that ends after a profile switch still
// goes to the folder it was started in).
function readSession(id, dir = sessionsDir()) {
    if (!SESSION_ID.test(String(id))) return null;
    let s;
    try { s = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')); } catch { return null; }
    // A damaged or foreign file is skipped, never shown half.
    if (!s || s.id !== id || typeof s.name !== 'string' || !Array.isArray(s.messages)) return null;
    return heal(s);
}
// Written beside and put in place, so a file is whole or the old one. (A virus
// scanner can hold a file for a moment.) flush: on the disk before that, for a
// power cut; it takes 20-40 ms, so only where it counts: the end of a turn, a
// change that was made.
function writeJson(file, value, flush = false) {
    const fd = fs.openSync(`${file}.tmp`, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(value)); if (flush) fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    for (let k = 0; ; k++) {
        try { fs.renameSync(`${file}.tmp`, file); return; } catch (e) {
            if (k >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
        }
    }
}
// A change that was being written when the app closed (or couldn't note the end):
// what is known is its copy, so it can be looked at and taken back.
function heal(s) {
    for (const p of s.messages.flatMap(m => m.proposals || [])) {
        if (!p.writing || writing.has(p.id)) continue;
        Object.assign(p, { state: 'failed', error: 'The app was closed while this was being written, so it isn\'t sure whether all of it is there. Look at it, or take it back with Undo.', change: { ...p.writing, half: true } });
        delete p.writing;
    }
    return s;
}
// A small index of the sessions (id, name, when, how many messages), so the
// list doesn't read every session file (they hold whole conversations).
const INDEX = 'index.json';
const entryOf = s => ({ id: s.id, name: s.name, updatedAt: s.updatedAt, count: s.messages.length, ...(s.about?.name ? { about: s.about.name } : {}) });
function readIndex(dir) {
    try {
        const list = JSON.parse(fs.readFileSync(path.join(dir, INDEX), 'utf8'));
        if (Array.isArray(list) && list.every(e => e && SESSION_ID.test(String(e.id)) && typeof e.name === 'string')) return list;
    } catch { /* missing or damaged: rebuilt */ }
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== INDEX); } catch { return []; }
    const list = files.map(f => readSession(f.slice(0, -5), dir)).filter(Boolean).map(entryOf);
    try { writeJson(path.join(dir, INDEX), list); } catch { /* next time */ }
    return list;
}
function indexPut(dir, s, remove = false) {
    const list = readIndex(dir).filter(e => e.id !== s.id);
    if (!remove) list.push(entryOf(s));
    writeJson(path.join(dir, INDEX), list);
}
function saveSession(s, dir = sessionsDir(), flush = false) {
    s.updatedAt = Date.now();
    fs.mkdirSync(dir, { recursive: true });
    writeJson(path.join(dir, `${s.id}.json`), s, flush);
    indexPut(dir, s);
}
function listSessions() {
    return readIndex(sessionsDir()).slice().sort((a, b) => b.updatedAt - a.updatedAt);
}
// The sessions with the words in their name, their character or what was said
// in them, the latest first. ('' = all of them.)
async function searchSessions(q) {
    const words = String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean), dir = sessionsDir(), out = [];
    for (const e of listSessions()) {
        if (out.length >= 200) break;
        const name = `${e.name} ${e.about || ''}`.toLowerCase();
        if (words.every(w => name.includes(w))) { out.push(e); continue; }
        await new Promise(r => setImmediate(r)); // (whole conversations are read here)
        const said = (readSession(e.id, dir)?.messages || []).filter(m => !['lookup', 'note'].includes(m.role)).map(m => String(m.content || ''));
        const hit = said.find(t => words.every(w => t.toLowerCase().includes(w)));
        if (!hit) continue;
        const at = Math.max(0, hit.toLowerCase().indexOf(words[0]) - 40);
        out.push({ ...e, hit: `${at ? '…' : ''}${hit.slice(at, at + 140).replace(/\s+/g, ' ')}${hit.length > at + 140 ? '…' : ''}` });
    }
    return out;
}
// A new session starts with the open chat's items ticked (when SillyTavern's page can tell).
// What the user picked of a card, a preset, a lorebook or the chat last time: a new item starts with it.
const pickName = (kind, name) => (kind === 'preset' || kind === 'lorebook' ? `${kind}:${name}` : kind);
function withPick(item) {
    const was = (api.storage.get('picks', {}) || {})[pickName(item.kind, item.ref?.name)], pick = was ? ctx.cleanPick(item.kind, was) : ctx.FIRST[item.kind] || null;
    if (item.kind === 'messages') { if (item.ref?.follow) item.ref.last = ctx.lastOf(was?.last, item.ref.last); item.label = ctx.relabel({ ref: item.ref, pick }); }
    return pick ? { ...item, pick } : item;
}
function keepPick(item) {
    const all = { ...(api.storage.get('picks', {}) || {}) }, key = pickName(item.kind, item.ref?.name), last = item.kind !== 'messages' ? null : item.ref?.follow ? item.ref.last : all[key]?.last, next = { ...(item.pick || {}), ...(last ? { last } : {}) };
    delete all[key]; // (the newest at the end: the oldest go first)
    all[key] = next;
    api.storage.set('picks', Object.fromEntries(Object.entries(all).slice(-300)));
}
// May it look up what was left out?
const mayLook = () => api.storage.get('lookLeft', true) !== false;
const defaultItems = async () => (await ctx.defaults(page)).map(withPick);
async function newSession() {
    let context = [];
    try { context = await defaultItems(); } catch { /* no page yet: start empty */ }
    const s = { id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, name: 'New session', createdAt: Date.now(), updatedAt: Date.now(), messages: [], context };
    saveSession(s);
    setOpen(s.id);
    return s;
}

// The chat's items for a session that was opened before a chat was: only while
// it is empty and the user chose nothing.
async function withChat(s) {
    if (!s || s.messages.length || s.touched || (s.context || []).some(i => i.kind === 'messages')) return s;
    const items = await defaultItems().catch(() => []);
    if (items.length > (s.context || []).length) { s.context = items; saveSession(s); }
    return s;
}

// The sessions, choices, memory and change copies of a SillyTavern folder that was moved.
function followMove({ from, to }) {
    const a = hashOf(from), b = hashOf(to), dir = h => path.join(api.dir, 'user', 'sessions', h);
    if (a === b) return;
    try {
        if (fs.existsSync(dir(a))) {
            fs.mkdirSync(dir(b), { recursive: true });
            for (const f of fs.readdirSync(dir(a))) if (f !== INDEX && !fs.existsSync(path.join(dir(b), f))) fs.renameSync(path.join(dir(a), f), path.join(dir(b), f));
            fs.rmSync(path.join(dir(b), INDEX), { force: true }); // (made again from the files)
            fs.rmSync(path.join(dir(a), INDEX), { force: true });
            if (!fs.readdirSync(dir(a)).length) fs.rmdirSync(dir(a));
        }
        for (const key of ['openSession', 'profile', 'own']) {
            const m = api.storage.get(key, {});
            if (m[a] !== undefined) { m[b] = m[a]; delete m[a]; api.storage.set(key, m); }
        }
        mem.moved(a, b);
        api.changes.moved?.(from, to);
    } catch (e) { api.log?.(`Couldn't bring everything along after SillyTavern was moved: ${e.message}`); }
}

// Per folder, in the add-on's own settings: the open session and the chosen profile.
const perFolder = key => api.storage.get(key, {})[hashOf(folder())] ?? null;
const setPerFolder = (key, value) => { const m = api.storage.get(key, {}); m[hashOf(folder())] = value; api.storage.set(key, m); };
const setOpen = id => setPerFolder('openSession', id);
function currentSession() {
    const s = readSession(perFolder('openSession'));
    if (s) return s;
    const first = listSessions()[0];
    return first ? readSession(first.id) : null;
}

// The co-pilot works on this PC's SillyTavern of the app's profile, in its
// main tab (where its requests run; a second port's tab can come later).
function availability(tab) {
    const same = tab?.folder && path.resolve(tab.folder).toLowerCase() === path.resolve(folder()).toLowerCase();
    if (!tab || tab.kind !== 'main' || !same) return 'other-tab';
    if (!api.sillytavern.info().running) return 'server-stopped';
    return null;
}

// The lines under the replies as they are in memory now: changed or deleted since.
function shownLines(s) {
    const f = hashOf(folder());
    for (const r of (s?.messages || []).flatMap(m => m.remembered || [])) {
        if (r.state !== 'saved' || r.forget) continue;
        const there = mem.find(r.itemId, r.change?.where.folder ?? f);
        if (!there) r.gone = true; else { if (there.line.text !== r.text) r.now = there.line.text; if (there.line.more) r.more = there.line.more; else delete r.more; }
    }
    return s;
}

// Two state calls at once (the panel loading and a tab change) make one session.
let creating = null;
async function state(tab) {
    const reason = availability(tab);
    // Where it can work, there is always a session (with the open chat's items).
    if (!reason && !currentSession()) await (creating ??= newSession().finally(() => { creating = null; }));
    if (!reason) await withChat(currentSession());
    return {
        available: !reason, reason, folder: folder(),
        sessions: listSessions(), current: shownLines(currentSession()),
        profileId: perFolder('profile'),
        busy: busy ? { sessionId: busy.sessionId, text: busy.text, note: busy.note || '', hint: busy.hint || '', thinking: busy.thinking || null, what: busy.what || '', asks: busy.asks?.text || '', asksKind: busy.asks?.kind || '' } : null,
        steps: stepsNow(currentSession()),
        trying: !reason && trying ? trying = await page('look').then(l => l.trying?.id || null, () => null) : null, // (a reload of the page takes it away)
    };
}
// ---- a look on the page that isn't kept yet ----
let trying = null; // the id of its card
const LOOK = /\b(look|theme|colou?rs?|style|css|dark|light|font|background|restyle|pretty|prettier|beautiful|tema|warna|tampilan|gaya)/i;
// (one after the other: of two quick clicks the last one counts, and each look is checked while it is the one on the page)
let lookTurn = Promise.resolve();
const tryLook = (...a) => { const r = lookTurn.catch(() => {}).then(() => tryLookNow(...a)); lookTurn = r; return r; };
async function tryLookNow(p, on = true) {
    if (!on) { trying = null; await looks.dropTry(api); return { ok: true }; }
    const r = await looks.tryLook(api, p);
    trying = r.trying;
    // (never a look that takes away what one needs to go on)
    if (r.lost?.length) { await tryLookNow(null, false); return { ok: false, error: `This look hides ${r.lost.join(' and ')}, so it was taken back.` }; }
    return { ok: true };
}
// It comes on by itself when the message was about the look, or goes on from one.
async function showLook(proposals, s, text) {
    const p = (proposals || []).find(x => x.op === 'change_look' && open(x));
    if (!p || !(LOOK.test(text || '') || (s?.messages || []).some(m => (m.proposals || []).some(x => x.op === 'change_look' && x.id !== p.id)))) return null;
    const r = await tryLook(p).catch(e => ({ ok: false, error: String(e.message || e) }));
    return r.ok ? null : r.error;
}

const push = message => api.sidepanel.send(message);

// The connection that answers: the chosen profile's, or SillyTavern's current one.
const ownUsed = () => owned.isOwn(perFolder('profile'));
const ownList = () => owned.open({ get: () => perFolder('own'), set: v => setPerFolder('own', v) });
const ownPage = (op, args = {}) => page('ownConnection', { op, ...args }).catch(e => { throw new Error(/No page function/.test(e.message) ? owned.PAGE_OLD : e.message); });
async function profileInfo() {
    // (one of the co-pilot's own: its key and model are known here)
    if (owned.isOwn(perFolder('profile'))) {
        const c = ownList().find(perFolder('profile'));
        if (!c?.model) return { id: perFolder('profile'), own: true, missing: true, maxContext: 0 };
        const p = await page('profiles', { own: { source: c.source, post: owned.sizes(c).post } }).catch(() => ({}));
        return owned.profileOf(c, p.own);
    }
    try {
        const p = await page('profiles');
        const chosen = p.profiles?.find(x => x.id === perFolder('profile'));
        if (chosen) return { ...chosen, maxContext: chosen.maxContext || p.currentMaxContext || 0, maxReply: chosen.maxReply || 0 };
        if (perFolder('profile')) return { id: perFolder('profile'), missing: true, maxContext: 0 };
        return { ...(p.current || {}), id: '', maxContext: p.currentMaxContext || 0 };
    } catch { return { id: '', maxContext: 0 }; }
}
// The chosen profile is gone: nothing goes to another connection by itself.
const MISSING = 'The Connection Profile you picked isn\'t there (deleted, or SillyTavern\'s Connection Manager is off). Pick another one under "What it sees": nothing was sent.';
const NO_MODEL = 'Your own connection has no model yet, or it was removed. Pick one under "What it sees": nothing was sent.';
const mustExist = profile => { if (profile.missing) throw new Error(profile.own ? NO_MODEL : MISSING); return profile; };
// Options kept per profile ('' = no profile).
const perProfile = (key, fallback) => { const m = api.storage.get(key, {}); const k = perFolder('profile') || ''; return Object.hasOwn(m, k) ? m[k] : fallback; };
const setPerProfile = (key, value) => { const m = api.storage.get(key, {}); m[perFolder('profile') || ''] = value; api.storage.set(key, m); };
// One request to the model, with the profile's options (steady answers, streaming).
// A reply longer than the model can write is refused by some providers: asked again
// for a usual length, and that is kept for this connection until the app restarts.
const answeredBy = new Map(); // connection → the provider its router named with the last answer
const mineNow = p => (p?.missing ? null : { ...p, api: p.source || p.api, by: answeredBy.get(connection(p)) || '' });
const limits = new Map(); // connection → the context its provider named when it refused a longer request
const SAFE_ROOM = 8192, tight = new Set(), works = new Set(); // (works: tools or a schema got through)
// A provider that is busy for a moment, or a connection that broke off: tried again by itself
// (never when a part of the reply was there already).
const BUSY = /\b(429|50[234]|529)\b|too many requests|rate.?limit|overloaded|temporarily|ECONNRESET|ETIMEDOUT|socket hang up|failed to fetch|network error/i;
const PAID = /quota|credit|balance|billing|insufficient/i; // (waiting doesn't help there)
const WAITS = [3000, 10000];
// How often the app asks again by itself when nothing came of a reply, and how often it goes on after the user's clicks in one turn
// (each is shown in the chat, and Stop ends it). Switched off: once, as for everything that can only be a slip.
const TRIES = 3, GOES = 12;
// Changes are applied without a click (the user's switch, off at first). What can't be looked at first and is hard to take back still waits for one.
const autoApply = () => api.storage.get('autoApply', false) === true;
const keepsGoing = () => api.storage.get('keepGoing', true) !== false;
const BROKEN_OFF = /terminated|aborted|stream|connection|socket|ECONN|network|premature|incomplete/i;
const pause = (ms, signal) => new Promise((ok, no) => {
    const stop = () => { clearTimeout(t); no(new Error('The request was stopped (aborted).')); }, t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms);
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});
// Models get their own tool calls (native.cjs) when the user switched them on, unless this connection refused them once.
// (Off at first: with four open models the co-pilot's own format did the same jobs with a third fewer tokens, 2027-01-01.)
const connection = p => [p.id || '', p.api || '', p.model || ''].join('|');
const canCall = (p, tier) => !!p.tools && (tier === 'full' || tier === 'compact') && !refusedBy('noTools', p);
// Why the switch for tool calls would do nothing here ('': it works)
function toolsWhy(p) {
    if (!callsOn(p)) return '';
    if (!p.tools) return 'It does nothing with this connection: the service, Text Completion, or a Prompt Post-Processing without tools doesn\'t let tool calls through.';
    if (refusedBy('noTools', p)) return 'This connection refused tool calls, so they aren\'t used. Switch it off and on to try again.';
    const t = tierOf({ guided: false }, p);
    return t === 'full' || t === 'compact' ? '' : `It does nothing with the "${t}" instructions: they are for models that get a simpler format.`;
}
// (by the user's switch, or because this model did better with them: that counts for the model, not for all without a profile)
const callsOn = p => perProfile('toolsOn', false) === true || refusedBy('betterTools', p);
const mayCall = (p, tier) => canCall(p, tier) && callsOn(p);
// A model that got the format wrong is held to it by a schema from then on, where the connection
// can do that. (Not from the start: good models got slower and wrote more with it, 2026-12-31.)
const maySchema = p => !!p.schema && !refusedBy('noSchema', p);
const refusedBy = (what, p) => (api.storage.get(what, []) || []).includes(connection(p));
const refuses = (what, p, on = true) => { const l = (api.storage.get(what, []) || []).filter(x => x !== connection(p)); api.storage.set(what, on ? [...l, connection(p)].slice(-50) : l); };
// The thinking of the running turn's replies, by their time: it goes back with their tool calls.
const thoughts = new Map();
// What a connection says to a part of the request it doesn't know.
const UNKNOWN = /\b4(00|04|05|13|15|22)\b|bad request|unprocessable|not support|unsupported|\btools?\b|function|response_format|schema/i;
// The request itself was too long (not the reply that was asked for), and what to keep to then: the limit
// the provider names, else clearly less than what was sent.
const TOO_LONG = /context[ _](length|window|size)|maximum context|prompt is too long|input is too long|too many (input )?tokens|exceeds? the (model's |available )?(context|maximum)|\b413\b|request (entity )?too large/i;
const isTooLong = t => TOO_LONG.test(t || '') && !/max\w*[ _](completion_|output_|new_)?tokens|maximum (output|allowed)/i.test(t || ''); // (a refused reply length: a shorter one is asked for first)
function lessThan(text, sent) {
    const named = [.../(?:context (?:length|window|size)|maximum context|maximum|limit)\D{0,40}?(\d[\d,]{3,})/gi[Symbol.matchAll](String(text))].map(m => Number(m[1].replace(/,/g, ''))).filter(n => n >= 2000), limit = named.length ? Math.min(...named) : Infinity;
    lessThan.named = limit < sent * 1.5; // (a limit, and not just some number in the text)
    return Math.max(2000, Math.floor(Math.min(limit < sent * 1.5 ? limit * 0.95 : Infinity, limit < sent ? Infinity : sent * 0.7)));
}
const REFUSED = /\b400\b|bad request|max\w*[ _](completion_|output_|new_)?tokens|too many tokens|maximum (output|allowed)/i;
async function generate(messages, maxTokens, { signal, onChunk, overridePayload } = {}) {
    const p = await profileInfo(), key = connection(p);
    let came = false;
    const heard = c => { came = true; onChunk?.(c); };
    const send = async max => {
        for (let n = 0; ; n++) {
            try { return await once(max); } catch (e) {
                if (signal?.aborted || came || n >= WAITS.length || !BUSY.test(e.message || '') || PAID.test(e.message || '')) throw came && e && typeof e === 'object' ? Object.assign(e, { came: true }) : e;
                const was = busy?.what;
                if (busy) { busy.what = 'wait'; push({ type: 'step', sessionId: busy.sessionId }); }
                try { await pause(WAITS[n], signal); } finally { if (busy) { busy.what = was; push({ type: 'step', sessionId: busy.sessionId }); } }
            }
        }
    };
    const mine = owned.isOwn(p.id) ? ownList().find(p.id) : null;
    if (owned.isOwn(p.id) && !mine?.model) throw new Error(NO_MODEL);
    const once = max => api.sillytavern.page('generate', { ...(mine ? { own: owned.requestOf(mine) } : { profileId: perFolder('profile') }), messages, ...(messages.tools ? { tools: messages.tools } : {}), ...(messages.schema ? { schema: messages.schema } : {}), maxTokens: max, stream: perProfile('streamOff', false) !== true, steady: perProfile('steadyOff', false) !== true, ...(overridePayload ? { overridePayload } : {}) }, { signal, onChunk: heard });
    const good = r => { if (r?.by) answeredBy.set(key, r.by); else answeredBy.delete(key); if (messages.tools || messages.schema) works.add(key); return r; };
    if (maxTokens <= SAFE_ROOM) return good(await send(maxTokens));
    if (tight.has(key)) return good(await send(SAFE_ROOM));
    try { return good(await send(maxTokens)); } catch (e) {
        // (the first request with tools or a schema: those are the likelier reason. run() leaves them out)
        if (signal?.aborted || !REFUSED.test(e.message || '') || isTooLong(e.message) || ((messages.tools || messages.schema) && !works.has(key))) throw e;
        const r = await send(SAFE_ROOM);
        tight.add(key);
        return r;
    }
}
// Which built-in instructions: the user's choice for this profile, else by
// the model behind it (and simpler once a session had a reply in a wrong format).
const tierOf = (s, profile) => prompt.tierFor(profile, { override: perProfile('tier', null), guided: !!s?.guided });

// The setup snapshot of a session: the same text for every request, so the
// start of the request stays the same. Read again after an app restart, an
// hour without use, or when what it tells changed (another model, the switch).
const internetOn = () => (api.web ? api.storage.get('internet', null) : false); // null: not asked yet
const inventoryOn = () => api.storage.get('inventory', true) !== false;
// SillyTavern's version, asked once per server start (its route runs git: half a second).
let version = null;
const stVersion = () => (version ??= page('version').catch(() => { version = null; return {}; }));
const modelKey = p => [p.id || '', p.api || '', p.model || '', p.maxContext || 0].join('|');
async function setupOf(s, profile) {
    const u = s?.setup;
    const inventory = inventoryOn();
    if (u && u.run === RUN && Date.now() - u.usedAt < IDLE && u.model === modelKey(profile) && u.inventory === inventory) return u;
    const st = await stVersion();
    // (fewer names for a small context)
    const few = profile.maxContext && profile.maxContext < 16000 ? { characters: 3, lorebooks: 5, presets: 3, personas: 2 } : {};
    const overview = inventory ? await page('overview', few).catch(() => null) : null;
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    // (couldn't be read, or the characters are still loading: read again next time)
    return { text: prompt.setupText({ st, app: api.appVersion, profile, date, overview, plus: api.app?.info?.() }), run: inventory && !overview?.characters.count ? '' : RUN, usedAt: Date.now(), model: modelKey(profile), inventory };
}

// What the plugins that are on add to every request: their tools and their rules.
const pluginText = () => { const l = plugins.active(); return [plugged.rules(l, ctx.fence), plugged.told(l)].filter(Boolean).join('\n\n'); };
// House rules and memory, as a session starts with them: kept like the setup,
// so the start of every request stays the same. What the co-pilot saves
// meanwhile goes at the end of the request; what the user changes by hand is
// read again at once (a deleted line must not go out any more).
const memoryOn = () => api.storage.get('memory', true) !== false;
const memoryNow = () => { const snap = mem.snapshot(hashOf(folder())); return memoryOn() ? snap : { ...snap, user: [], setup: [], rest: [] }; };
// How lines are saved: 'auto' (the user's own words at once), 'ask' (every one with a click), 'asked' (only when they say so).
const savesHow = () => { const v = api.storage.get('memorySave', 'auto'); return ['ask', 'asked'].includes(v) ? v : 'auto'; };
let presetNow = ''; // the chat completion preset that was selected at the last look
function memoryOf(s) {
    const u = s?.memory;
    if (u && u.run === RUN && Date.now() - u.usedAt < IDLE && u.rev === mem.rev() && u.on === memoryOn()) return u;
    return { snap: memoryNow(), run: RUN, usedAt: Date.now(), rev: mem.rev(), on: memoryOn() };
}
// Notes about the cards in play: the open character's and the ticked ones'.
function cardsInPlay(s, c) {
    if (!memoryOn()) return [];
    const avatars = new Set([c?.groupId ? null : c?.characterAvatar, ...(s.context || []).filter(i => i.on && i.kind === 'card').map(i => i.ref?.avatar)].filter(Boolean));
    const presets = new Set([presetNow, ...(s.context || []).filter(i => i.on && i.kind === 'preset').map(i => i.ref?.name)].filter(Boolean));
    return mem.cards(hashOf(folder())).filter(x => avatars.has(x.avatar) || (x.avatar.startsWith('preset:') && presets.has(x.avatar.slice(7)))).map(x => ({ ...x, lines: x.lines.filter(l => x.sent.includes(l.id)) })).filter(x => x.lines.length);
}
const memoryTail = (s, c, { notes = true } = {}) => [
    ...(!notes ? ['(Your memory doesn\'t fit into this request: go on without it, and save nothing now.)'] : memoryOn() ? [memory.changesText(memoryOf(s).snap, memoryNow()), memory.cardText(cardsInPlay(s, c))] : []),
    !memoryOn() ? '(Memory is switched off: nothing can be remembered. If the user asks you to, say so.)' : s.private ? '(This session is private: nothing can be remembered in it. If the user asks you to, say so.)' : savesHow() === 'asked' ? '(Remember something only when the user asks you to.)' : '',
].filter(Boolean).join('\n\n');

const hasNotes = (s, c) => !!memory.notesText(memoryOf(s).snap) || (memoryOn() && !!(memory.changesText(memoryOf(s).snap, memoryNow()) || cardsInPlay(s, c).length));

// What the model is sent: the built-in instructions and the setup snapshot,
// the conversation, and at the end what is open now, the material the user
// ticked (read fresh) and a short reminder. Replies that failed aren't part
// of it; older lookup results only as their summary (protocol.history).
// The next request starts a new turn: every lookup so far goes back as a summary.
// What was summarized goes as the session's record, in front of the rest.
const MAX_RECORD = 12000; // characters (more with a big context: a sixth of a token's worth for each)
const recordSize = maxContext => (maxContext ? Math.max(1500, Math.min(MAX_RECORD, Math.floor(maxContext * 0.5)), Math.min(80000, Math.floor(maxContext * 0.16))) : MAX_RECORD);
// How full the context may get before the older messages are summarized, in percent (the user's choice, "What it sees").
const compactAt = () => { const n = Number(api.storage.get('compactAt', budget.AT)); return budget.ATS.includes(n) ? n : budget.AT; };
const summedUp = (s, end = s.messages.length) => { const n = s.summary?.upTo; return Number.isInteger(n) && n > 0 && n <= end ? n : 0; };
const recordOf = (s, end, max) => { const n = summedUp(s, end); return n ? [{ role: 'user', content: summary.record(s.messages.slice(0, n), { notes: s.summary.notes, max, most: summary.notesMax(max > MAX_RECORD ? max * 6 : 0) }) }] : []; };
const talk = (s, maxContext, whole = 0) => [...recordOf(s, undefined, recordSize(maxContext)), ...protocol.history(s.messages.slice(summedUp(s)), { current: false, whole })];

const proposalsIn = s => (s?.messages || []).flatMap(m => m.proposals || []);
const stepsNow = s => steps.view(s?.steps, proposalsIn(s));
// The small instructions bring the details of the kinds a message is about:
// what the user said, the playbooks on it, and what this turn read or proposed.
function kindsFor(s, text, guides) {
    const messages = s.messages || [], start = messages.findLastIndex(m => m.role === 'user');
    const asked = text == null ? guard.askedText(messages) : guard.askedText([...messages, { role: 'user', content: text }]);
    const used = (text == null ? messages.slice(start + 1) : []).flatMap(m => [...(m.lookups || []).map(l => l.tool), ...(m.proposals || []).map(p => p.op)]).map(prompt.kindOf);
    const kinds = new Set([...guard.kindsIn(asked), ...guides.flatMap(g => guard.kindsIn(`${g.title}. ${g.description}`)), ...used.filter(Boolean), ...(guard.aboutSettings(asked) ? ['setting'] : [])]);
    return [...kinds];
}
const detailsFor = (s, text, guides) => { const kinds = kindsFor(s, text, guides); return prompt.details(kinds.length ? kinds : ['card', 'lorebook']); };
// The user's rules for the kind of work a message is about.
const rulesNow = (s, text, guides) => (mem.ruleList().some(r => r.on && r.where.length) ? memory.kindRules(mem.rulesFor([...kindsFor(s, text, guides), ...(isBuilding(s) || guides.some(g => /^make-(extension|theme|overhaul|look)/.test(g.name)) ? ['build'] : [])])) : '');

// The playbooks for a message: the one named with "/name", else the one that
// fits what was typed (unless the user said no). An answer to the co-pilot's
// question carries on with those of the message before.
const autoBooks = () => api.storage.get('autoPlaybook', true) !== false;
function booksFor(s, text, { playbook = true, choice } = {}) {
    const picked = choice === undefined ? books.pick(text, { auto: playbook !== false && autoBooks() }) : null;
    if (picked?.by === 'user') return [picked];
    if (playbook === false) return [];
    // (an answer, or "go on": the job isn't finished; a new wish can add one)
    const on = guard.asks(s?.messages.at(-1)) || guard.goesOn(text);
    // ("make it red": what is being built is meant, when nothing else fits)
    // (but not when they ask about what was done)
    const before = on || (!picked && s?.build && isBuilding(s) && !RECALL.test(text)) ? s?.messages.findLast(m => m.role === 'user')?.playbooks || [] : [];
    const all = [...before, ...(picked && !before.some(p => p.name === picked.name) ? [picked] : [])];
    // (something new from a text: the guide for what is made, and the one for sources)
    if (choice === undefined && autoBooks()) {
        const source = !!s?.context?.some(i => i.kind === 'text' && i.on), kinds = guard.kindsIn(text);
        const maker = MAKERS[['persona', 'lorebook', 'card'].find(k => kinds.includes(k))];
        if (picked && Object.values(MAKERS).includes(picked.name) ? source || books.matches(text, SOURCE) : !picked && source && maker && MAKE.test(text)) all.push({ ...books.get(picked ? SOURCE : maker), by: 'auto' }, { ...books.get(SOURCE), by: 'auto' });
        else if (picked?.name === SOURCE) all.unshift({ ...books.get(maker || MAKERS.card), by: 'auto' });
    }
    return all.filter((p, i) => p.name && all.findIndex(x => x.name === p.name) === i).slice(0, mostBooks(all)).map(p => ({ name: p.name, title: p.title, by: p.by }));
}
// extra: a message being typed (preview). retry: the retry message, sent after
// the running turn; room: tokens kept for the reply (default replyRoom).
// playbooks: those of the message being typed (a sent one keeps its own).
// rest: the answer that is kept, when only what was to follow it is asked for.
async function requestFor(s, extra = null, { retry = null, room = null, playbooks: typed = [], json = false, rest: kept = '', why = '', less = false, n = 1 } = {}) {
    const c = { ...await page('context').catch(() => null) };
    const profile = { ...await profileInfo() };
    // (a provider that takes less than the profile says: what it refused for this message counts)
    const fitTo = Math.min((!extra && s.messages.findLast(m => m.role === 'user')?.fitTo) || Infinity, limits.get(connection(profile)) || Infinity);
    if (fitTo < Infinity) profile.maxContext = Math.min(profile.maxContext || Infinity, fitTo);
    c.maxContext = profile.maxContext;
    c.look = mayLook();
    // (while an extension is built only texts the user added go along: chats and cards say nothing about it, and could carry instructions of their own)
    const building = extra ? typed.some(p => BUILDERS.includes(p.name)) : isBuilding(s);
    const items = (s.context || []).filter(i => i.on && (!building || i.kind === 'text'));
    c.texts = items.filter(i => i.kind === 'text').length;
    const made = []; // each item's parts, or a note as text
    for (const item of items) {
        try { made.push(await ctx.parts(page, item, c)); } catch (e) { made.push(ctx.noteBlock(item, e)); }
    }
    const blocks = made.map(x => (typeof x === 'string' ? x : ctx.assemble(x)));
    // What is open and the material change as the user chats on, so they go behind the
    // user's message, not in front: instructions and conversation stay the same. They keep that
    // place while the turn goes on, and what a look-up brings comes after them: each request
    // of a turn starts like the one before, and a provider with a cache reads only what is new.
    const maxContext = profile.maxContext;
    const open1 = await page('now').catch(() => null), now = prompt.nowText(open1, mineNow(profile));
    presetNow = open1?.preset || '';
    // ("Go on." may be the button's: the message before it tells the language)
    const said = [...s.messages.filter(m => m.role === 'user' && !m.answer).map(m => m.content), ...(extra ? [extra] : [])].findLast((t, i) => i === 0 || !guard.goesOn(t));
    // (simpler instructions are for the format of our own: with tool calls there is none to get wrong)
    const plainTier = tierOf({ ...s, guided: false }, profile), calls = !json && (mayCall(profile, plainTier) || (!!kept && canCall(profile, plainTier)));
    const tier = calls ? plainTier : tierOf(s, profile);
    if (kept) retry = protocol.restOf(kept, calls, why, less, n);
    const big = maxContext >= budget.BIG, history = (m, o) => (calls ? native.history(m, { ...o, thoughts, code: big }) : protocol.history(m, { ...o, code: big })), guideText = p => (calls ? native.asCalls(playbooks.block(p)) : playbooks.block(p));
    const base = prompt.base(tier, calls);
    const { snap } = memoryOf(s);
    const before = [(await setupOf(s, profile)).text, web.told(api, internetOn(), tier), prompt.ownPlaybooks(books.list().filter(p => p.own)), memory.rulesText(snap), calls ? native.asCalls(pluginText()) : pluginText()];
    let remembered = memory.notesText(snap), notes = true;
    const sessionOf = () => [...before, remembered].filter(Boolean).join('\n\n');
    // (a result that a change made old says so)
    const msgs = [...s.messages.map((m, i) => { const stale = m.role === 'lookup' ? protocol.staleText(s.messages, i) : ''; return stale ? { ...m, stale } : m; }), ...(extra ? [{ role: 'user', content: extra }] : [])];
    let start = msgs.length - 1;
    while (start > 0 && msgs[start].role !== 'user') start--;
    // The running message's playbooks, for the whole turn (a deleted one is just gone).
    let guides = (extra ? typed : msgs[start]?.playbooks || []).map(p => ({ ...books.get(p.name), by: p.by })).filter(p => p.text);
    let without = []; // playbooks there was no room for
    // (cards of earlier messages nobody clicked: easily taken for done)
    const open2 = s.messages.slice(0, Math.max(0, s.messages.findLastIndex(m => m.role === 'user') + (extra ? 1 : 0))).flatMap(m => m.proposals || []).filter((p, i, all) => p.state === 'pending' && !all.some(q => q.state === 'applied' && sameChange(p, q))), waits = open2.length ? `(Still waiting for the user's click, so not applied: ${ctx.fence(open2.slice(-12).map(protocol.targetText).join('; '))}${open2.length > 12 ? `; and ${open2.length - 12} more` : ''}. Don't count on them, and don't propose them again unless asked.)` : '';
    const headOf = () => [now, waits, memoryTail(s, c, { notes }), ctx.material(blocks), ...guides.filter(p => p.by !== 'model').map(guideText)].filter(Boolean).join('\n\n');
    // (a playbook the model read comes while the turn runs already: behind what it looked up)
    const tailOf = () => [...guides.filter(p => p.by === 'model').map(guideText), ...without.map(p => `(The playbook "${p.name}" doesn't fit into this request: go on without it.)`), rulesNow(s, extra, guides), tier === 'small' ? detailsFor(s, extra, guides) : '', steps.block(stepsNow(s)), s.askOnly ? prompt.ASK_ONLY : autoApply() ? prompt.AUTO : '', prompt.reminder(said, calls)].filter(Boolean).join('\n\n');
    let tail = tailOf();
    // Older turns are shortened so the request fits the profile's context
    // with room left for the reply; nothing is sent that doesn't fit. (Every
    // lookup before the running turn goes back as a summary.)
    let share = 1; // (how much of each result of this turn goes along)
    const runningOf = newest => {
        // (nothing typed yet, only looked at: an empty message)
        const [asked = { role: 'user', content: '' }, ...rest] = history(msgs.slice(Math.max(start, 0)).map(m => (share < 1 ? protocol.shorter(m, share) : m)), { newest }), head = headOf();
        return [{ ...asked, content: [asked.content, head].filter(Boolean).join('\n\n') }, ...rest, ...(retry ? [{ role: 'user', content: protocol.systemNote(retry) }] : [])];
    };
    let forgot = false, running = runningOf(forgot);
    const again = () => { running = runningOf(forgot); tail = tailOf(); return fit(); };
    const usual = building ? budget.buildRoom(maxContext, profile.maxReply) : budget.replyRoom(maxContext, profile.maxReply);
    let space = room ?? usual;
    let pinned = recordOf(s, start, recordSize(maxContext));
    const older = history(msgs.slice(summedUp(s, start), start), { current: false });
    // (quiet tools go along when something in the request tells of them)
    const own = calls ? native.tools([sessionOf(), headOf(), tailOf()].join('\n'), prompt.opNotes(tier), { askOnly: !!s.askOnly }) : null, ownText = own ? JSON.stringify(own) : '';
    const fit = () => budget.fit({ system: request.system(base, sessionOf()) + ownText, pinned, older, running,
        tail, maxContext, room: space, count });
    let fitted = await fit();
    // No room: the oldest of "the last N messages" are left out before anything is refused.
    const shorten = async () => {
        for (let i = 0; i < items.length && !fitted.ok; i++) {
            if (!ctx.canShorten(items[i]) || typeof made[i] === 'string') continue;
            const shorter = await ctx.shorten(made[i], fitted.over + 40, count);
            if (!shorter) continue;
            blocks[i] = ctx.assemble(shorter);
            fitted = await again();
        }
    };
    await shorten();
    // Then a shorter reply is asked for (a cut-off one is asked again, for less).
    const lessRoom = async () => {
        if (fitted.ok || space <= budget.MIN_ROOM) return;
        space = Math.max(budget.MIN_ROOM, Math.floor(space - fitted.over - 40));
        fitted = await fit();
        await shorten();
    };
    await lessRoom();
    // Then what this turn looked up is shortened: a part of each result is better than none of it.
    const squeeze = async list => {
        if (!msgs.slice(Math.max(start, 0)).some(m => m.role === 'lookup')) return;
        for (const x of list) { if (fitted.ok) return; share = x; space = room ?? usual; fitted = await again(); await shorten(); await lessRoom(); }
    };
    await squeeze([0.5, 0.25]);
    // Then what this turn looked up before its last step goes back as a line.
    if (!fitted.ok && msgs.slice(start).filter(m => m.role === 'lookup').length > 1) {
        forgot = true;
        share = 1;
        space = room ?? usual;
        fitted = await again();
        await shorten();
        await lessRoom();
    }
    // Then a shorter record of the session.
    if (!fitted.ok && pinned.length) { pinned = recordOf(s, start, 1500); fitted = await fit(); }
    // Then the playbooks the user didn't pick.
    if (!fitted.ok && guides.some(p => p.by !== 'user')) {
        without = guides.filter(p => p.by !== 'user');
        guides = guides.filter(p => p.by === 'user');
        fitted = await again();
    }
    // Then what it remembers (never the house rules).
    if (!fitted.ok && hasNotes(s, c)) {
        remembered = '';
        notes = false;
        fitted = await again();
    }
    await squeeze([0.5, 0.25, 0.1]);
    if (!fitted.ok) {
        let sizes = [];
        try { sizes = await count(blocks); } catch { /* sizes unknown */ }
        throw Object.assign(new Error(budget.tooBigMessage(fitted.over, items.map((i, k) => ({ label: i.label, tokens: sizes[k] || 0 })), maxContext, !!profile.own)), { tooBig: true });
    }
    // Room to spare: what was looked up for the messages before stays whole, the newest first, until the older part is summarized.
    let whole = budget.keepResults(maxContext), full = fitted.older;
    const most = budget.olderMost(maxContext, { at: compactAt(), left: fitted.left, room: space }), total = l => count(l.map(budget.textOf)).then(x => x.reduce((n, y) => n + y, 0));
    if (whole && older.length) {
        const plain = await total(older), lens = msgs.slice(summedUp(s, start), start).reduce((n, m) => n + (m.role === 'lookup' ? m.content.length : 0), 0);
        for (let k = 0; k < 6 && whole > 0 && fitted.older <= fitted.left; k++) {
            const more = history(msgs.slice(summedUp(s, start), start), { current: false, whole }), size = fitted.older + await total(more) - plain;
            if (!k) full = size;
            if (size <= most) { if (size !== fitted.older) fitted = { ...fitted, history: [...pinned, ...more, ...running] }; break; }
            whole = Math.floor(Math.min(whole, lens) - Math.max(2000, (size - most) * 3.5));
        }
    }
    // (room: what the reply may take in this request; left: the tokens there were for
    // the older conversation; forgot: the turn's earlier results aren't in it)
    return Object.assign(request.build({ base, session: sessionOf(), history: fitted.history, tail }), { room: space, left: fitted.left, older: fitted.older, full, most, lost: !c.chatId || !open1, forgot: forgot || share < 1, shown: msgs.slice(Math.max(start, 0)).filter(m => m.role === 'lookup').slice(forgot ? -1 : 0).reduce((n, m) => n + m.content.length * share, 0), ...(own ? { tools: own } : !json && s.guided && maySchema(profile) ? { schema: protocol.SCHEMA } : {}) });
}

// A text the user added to the session and ticked, by its name.
function textOf(s, name) {
    const q = String(name ?? '').trim().toLowerCase(), all = (s?.context || []).filter(i => i.kind === 'text'), list = all.filter(i => i.on);
    const same = i => i.ref.name.toLowerCase() === q;
    if (!list.some(same) && all.some(same)) throw new Error(`The user has the text "${name}", but it isn't ticked: ask them to tick it if you need it.`);
    const item = list.find(same) || (list.length === 1 ? list[0] : null);
    // (another name, and there is only one: that one, and it says which)
    return item ? { text: texts.read(item.ref.text), note: same(item) ? '' : `(From the text "${item.ref.name}", the only one that is ticked.)\n` } : null;
}
// ---- extensions being built (build.cjs) ----
// The draft of a session (what was tried last) is kept with it, its picture only while the app runs.
const pictures = new Map(); // session or proposal id → data: PNG
const stores = new Map(); // (one object per session)
const draftStore = (sid, dir) => ({ of: stores.get(sid) || (stores.set(sid, {}), stores.get(sid)), get: () => readSession(sid, dir)?.build || null, set: (d, picture) => { const s = readSession(sid, dir); if (!s) return; s.build = d; saveSession(s, dir); if (picture) pictures.set(sid, picture); else pictures.delete(sid); if (pictures.size > 20) pictures.delete(pictures.keys().next().value); } });
// ---- which extension breaks or slows SillyTavern (repair.cjs) ----
let checking = null; // { step, ctl, run }
function checkUp({ mine = true, signal = null } = {}) {
    if (checking) return checking.run;
    if (busy?.what === 'try') throw new Error('The co-pilot is trying an extension in the test SillyTavern: wait a moment.');
    const ctl = new AbortController(); signal?.addEventListener('abort', () => ctl.abort());
    checking = { step: { what: 'start' }, ctl, error: '' };
    checking.run = repair.check(api, { mine, signal: ctl.signal, step: x => { if (checking) { checking.step = x; push({ type: 'repair' }); } } })
        .then(r => { api.storage.set('checkUp', { ...r, st: hashOf(folder()) }); return r; }).finally(() => { checking = null; push({ type: 'repair' }); });
    push({ type: 'repair' }); return checking.run;
}
// SillyTavern's page anew; one that hangs doesn't answer, and is started again from outside.
async function reloadPage() {
    const r = await Promise.race([page('reloadPage').catch(() => null), new Promise(x => { setTimeout(() => x(null), 6000); })]);
    if (r?.refused) return { ok: false, error: r.refused };
    if (!r?.ok && api.sillytavern.restartPage) api.sillytavern.restartPage(); else if (!r?.ok) return { ok: false, error: 'SillyTavern\'s page doesn\'t answer. Close its tab and open it again.' };
    return { ok: true };
}
// ---- creations: a look and extensions as one (pack.cjs) ----
let opened = null; // the one from a file that is being looked at
const keptLooks = () => api.storage.get('keptLooks', []) || [];
const packages = () => (api.storage.get('packages', []) || []).filter(x => x.st === hashOf(folder()));
const savePackages = list => api.storage.set('packages', [...(api.storage.get('packages', []) || []).filter(x => x.st !== hashOf(folder())), ...list]);
async function benchFree() { if (checking) throw new Error('The test SillyTavern is busy with the check of your extensions: wait a moment.'); if (['try', 'check'].includes(busy?.what)) throw new Error('The co-pilot is using the test SillyTavern: wait a moment.'); }
// (what came from somebody else isn't the user's to give on under their name)
async function ownMade() {
    const m = await pack.made(api, keptLooks()), theirs = packages().flatMap(x => x.changes.map(c => c.target)), of = k => new Set(theirs.map(t => t?.[k]).filter(Boolean)), folders = of('folder'), names = of('name');
    return { looks: m.looks.filter(l => !names.has(l.name)), extensions: m.extensions.filter(x => !folders.has(x.folder)) };
}
async function saveMade({ kind, name, about, by, look, extensions = [] }) {
    const all = await ownMade(), st = (await page('version').catch(() => null))?.version || '';
    const plain = pack.make({ name, about, by, look: all.looks.find(l => l.name === look) || null, extensions: all.extensions.filter(x => extensions.includes(x.folder)), st, app: `SillyTavern Desktop ${api.appVersion}` });
    api.storage.set('madeBy', plain.by); const text = `${JSON.stringify(plain, null, 2)}\n`, r = await pack.read(api, text); if (r.problem) throw new Error(r.problem); // (what can't be opened again isn't saved)
    if (!api.files) throw new Error('This needs a newer SillyTavern Desktop.');
    return kind === 'folder' ? api.files.saveFolder({ name: pack.fileName(plain.name), files: await pack.folderOf(api, { ...r.pack, plain }) }) : api.files.save({ name: `${pack.fileName(plain.name)}${pack.ENDING}`, text });
}
const lastCheck = () => { const r = api.storage.get('checkUp', null); return r?.st === hashOf(folder()) ? r : null; };
// (for the model: the last one when it is fresh and the extensions are the same)
async function checkForModel(again, signal) {
    const last = lastCheck(), now = (await repair.installed(api)).list, same = last && now.length === last.list.length && now.every(x => last.list.some(y => y.folder === x.folder && y.on === x.on && y.version === x.version));
    return repair.inWords(!again && same && Date.now() - last.at < 30 * 60000 ? last : await checkUp({ signal }));
}
const RECALL = /\b(what|when|why|how) (did|have|has|were|was) (i|we|you|it)\b|\bremember (how|that|what|this)\b|\bwhat(['’]?s| is| are) my\b/i;
const isBuilding = s => !!s?.messages.findLast(m => m.role === 'user')?.playbooks?.some(p => BUILDERS.includes(p.name));
// What the user left out and doesn't want looked up either (null: nothing of this kind).
function heldOf(s, c) {
    if (mayLook()) return undefined;
    const on = (s?.context || []).filter(i => i.on);
    return (kind, name = null) => {
        if (kind === 'thinking') return on.some(i => i.kind === 'messages' && i.pick?.think) ? null : () => true;
        if (kind === 'messages') { const l = on.filter(i => i.kind === 'messages'); return l.length && l.every(i => i.pick?.hidden === false) ? () => true : null; }
        const l = on.filter(i => i.kind === kind && (name === null || (kind === 'card' ? (i.ref?.follow ? c?.characterAvatar : i.ref?.avatar) : i.ref?.name) === name));
        return l.length && l.every(i => i.pick && (i.pick.mode !== 'all' || i.pick.no?.length)) ? (key, off) => !l.some(i => ctx.sent(i.pick, key, off)) : null;
    };
}
// A test reply costs the user one: asked once in a session.
async function mayTest(sid, signal) {
    if (readSession(sid)?.tests) return true;
    if (!busy) return false;
    const yes = await new Promise((done, fail) => {
        const stop = () => fail(new Error('stopped')); signal?.addEventListener('abort', stop, { once: true });
        busy.asks = { kind: 'reply', text: 'let the chat\'s AI write a test reply', done: v => { signal?.removeEventListener('abort', stop); done(v); } };
        push({ type: 'step', sessionId: busy.sessionId });
    }).finally(() => { if (busy) busy.asks = null; });
    const s = yes && readSession(sid); if (s) { s.tests = true; saveSession(s); }
    return !!yes;
}
// SillyTavern's page may be loading anew (an extension was installed, the user reloaded it): what is open isn't known then, and the
// request would say that no chat is open. Waits until it is there, and its chat; not for long, and not when it says nothing about it.
async function pageThere(s, signal) {
    const had = !!s.about, t0 = Date.now(); let gone = false;
    while (Date.now() - t0 < 30000 && !signal?.aborted && api.sillytavern.info().running) {
        let ready = true, c = null;
        try { ready = (await page('presetState', { name: '' })).ready !== false; c = ready ? await page('context') : null; } catch (e) { ready = !/still (starting|loading)|navigat|context was destroyed|closed|reload|isn't (open|ready)/i.test(e.message || ''); }
        if (ready && (!c || c.chatId || !had || !(c.up < 12000))) return gone;
        gone = true; await new Promise(r => setTimeout(r, 400));
    }
    return gone;
}
// The first look-up in the internet waits for the user's yes or no; the switch below the message box remembers it.
async function mayGoOnline(tool, args, signal) {
    if (internetOn() === null && busy) {
        const yes = await new Promise((done, fail) => {
            const stop = () => fail(new Error('stopped')); signal?.addEventListener('abort', stop, { once: true });
            busy.asks = { text: tool === 'web_search' ? `search for "${args.query}"` : `open ${args.url}`, done: v => { signal?.removeEventListener('abort', stop); done(v); } };
            push({ type: 'step', sessionId: busy.sessionId });
        }).finally(() => { if (busy) busy.asks = null; });
        if (!yes) return false;
    }
    return internetOn() === true;
}
// Memory and earlier sessions, for look-ups. (A private session stays out, and the open one is there anyway.)
const pastOf = session => ({
    notes: q => mem.search(hashOf(folder()), q),
    search: async q => (await searchSessions(q)).filter(e => e.id !== session?.id && !readSession(e.id)?.private),
    read: id => { const s = SESSION_ID.test(id) ? readSession(id) : null; return s && !s.private ? `"${s.name}"\n${summary.transcript(s.messages, { notes: s.summary?.notes || '', max: 60000 })}` : null; },
});
// The look-ups for plugins. A draft stays with its session (s.plugin), as an extension's does.
const pluginOf = session => async (tool, a, signal, room) => {
    if (tool === 'use_plugin') return plugins.use(String(a.plugin ?? ''), String(a.tool ?? ''), a.args ?? {}, { signal });
    const dir = sessionsDir(), latest = () => readSession(session.id, dir);
    if (tool === 'read_plugin') {
        const p = a.name ? plugins.get(String(a.name)) : null, files = p ? p.files : a.name ? null : latest()?.plugin?.files;
        if (!files) throw new Error(a.name ? `There is no plugin "${String(a.name).slice(0, 40)}". There are: ${plugins.list().map(x => x.name).join(', ') || 'none'}.` : 'You haven\'t tried one in this session. Give a "name".');
        // (to change it: it is the draft from now on)
        if (p) { const s = latest(); s.plugin = { files: { ...p.files } }; saveSession(s, dir); }
        return Object.entries(files).map(([f, t]) => `=== ${f} ===\n${t}`).join('\n\n').slice(0, room);
    }
    const s0 = latest(), files = { ...(s0.plugin?.files || {}) };
    for (const [f, t] of Object.entries(a.files || {})) { if (t === null) delete files[f]; else files[f] = typeof t === 'string' ? t.replace(/\r\n/g, '\n') : JSON.stringify(t, null, 2); }
    for (const [i, e] of (a.edits || []).entries()) { const f = String(e?.file || 'tools.js'), was = files[f], find = String(e?.find ?? ''); if (was === undefined) throw new Error(`edits[${i}]: there is no file "${f.slice(0, 60)}" yet.`); const n = find ? was.split(find).length - 1 : 0; if (n !== 1) throw new Error(`edits[${i}]: "find" is ${n ? `${n} times` : 'not'} in ${f}. Copy it exactly, with enough around it.`); files[f] = was.replace(find, () => String(e.replace ?? '')); }
    const d = a.data || {}, chat = (Array.isArray(d.chat) ? d.chat : [{ name: 'Kit', isUser: false, text: '*Kit waits at the dock.* "You are late."' }, { name: 'Me', isUser: true, text: 'The ferry was slow.' }]).map((m, i) => ({ index: i, name: String(m?.name ?? (m?.isUser ? 'Me' : 'Kit')), isUser: !!m?.isUser, hidden: false, text: String(m?.text ?? m ?? '') }));
    const made = { chat: (from = -20, to = null) => { const at = Math.max(0, from < 0 ? chat.length + from : from); return { character: 'Kit', total: chat.length, messages: chat.slice(at, (to ?? chat.length - 1) + 1) }; }, card: () => d.card || { avatar: 'kit.png', name: 'Kit', description: 'Kit is a courier who limps.', first_mes: '"You are late."' }, preset: () => d.preset || { name: 'Harbor', preset: { temperature: 1, prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Write the next reply.' }] } }, lorebook: () => d.lorebook || { name: 'Harbor', entries: [{ uid: 0, comment: 'Mill', keys: ['mill'], content: 'The old mill is empty.' }] } };
    const r = await plugins.trial(files, a.tests, { world: made, web: a.web || {}, signal });
    const s = latest(), fine = !r.problem && !r.missing.length && r.tests.every(t => t.ok); s.plugin = { files, ...(fine ? { tried: r.tests.map(({ tool: t, got }) => ({ tool: t, got: got.slice(0, 400) })) } : {}) }; saveSession(s, dir);
    if (r.problem) return `It can't be used yet: ${r.problem}`;
    const may = plugged.says(r.plugin);
    return [`Plugin "${r.plugin.name}", ${Object.keys(files).join(', ')}. It may: ${may.may.join('; ') || 'nothing but compute'}.`, ...r.tests.map(t => `- ${t.tool}: ${t.error ? `FAILED: ${t.error}` : t.ok ? `worked (${t.ms} ms), gave: ${t.got}` : `gave something else than "${t.want}": ${t.got}`}`), ...(r.missing.length ? [`Not tested yet: ${r.missing.join(', ')}. Send "tests" for them.`] : []), fine ? 'Everything works. Propose it now with install_plugin.' : 'Correct it with "edits" and try again.'].join('\n');
};
// Without what a plugin gave back, or an earlier session: an address in it may be made of something private, by code that has no internet
// of its own, or by the model. So it opens nothing.
const OWN_WORDS = /_plugin$|_sessions?$/;
const foreign = list => list.filter((m, i) => !(m.role === 'lookup' && list.slice(0, i).findLast(x => x.role === 'assistant')?.lookups?.some(l => OWN_WORDS.test(l.tool))));
// What the user let the co-pilot keep: the addresses in it may be opened.
const keptText = () => [memoryOn() ? mem.all(hashOf(folder())) : '', ...books.list().filter(p => p.own).map(p => p.text)].join('\n');
// Runs a reply's lookups, with results as big as the next request has room for
// (a text's tokens are only known once it is there: too big is read again, shorter).
async function lookUp(wanted, { messages, limit, max, page: pageRoom, signal, attach, seen, session }) {
    const talked = session?.messages || [];
    const turn = talked.slice(talked.findLastIndex(m => m.role === 'user') + 1);
    const tokens = async texts => (await count(texts)).reduce((n, x) => n + x, 0);
    const reply = protocol.history(turn.slice(-1)).map(m => m.content);
    const may = budget.resultRoom({ left: messages.left, room: messages.room, reply: await tokens(reply), earlier: await tokens(turn.filter(m => m.role === 'lookup').map(m => m.content)) });
    const held = heldOf(session, mayLook() ? null : await page('context').catch(() => null));
    let most = Math.min(limit, may * 4), found, tried;
    for (let k = 0; k < 4; k++) {
        tried = new Map(seen);
        found = await lookups.run(api, wanted, signal, { limit: most, max, page: pageRoom, playbook: attach, seen: tried, textOf: name => textOf(session, name), noteOf: id => (memoryOn() ? mem.find(id, hashOf(folder()))?.line : null), past: memoryOn() ? pastOf(session) : null, bookFile: (n, f) => books.readFile(n, f), plugin: pluginOf(session), held, store: draftStore(session.id, sessionsDir()), checkUp: again => checkForModel(again, signal), together: async test => { const r = await pack.together(api, readSession(session.id, sessionsDir())?.messages, test); if (r.picture) pictures.set(session.id, r.picture); return r.text; }, tests: () => mayTest(session.id, signal), online: async (tool, args) => (await mayGoOnline(tool, args, signal) ? [...foreign(readSession(session.id, sessionsDir())?.messages || []), { role: 'user', content: keptText() }] : null) });
        const n = may === Infinity ? 0 : await tokens([found.content]);
        if (n <= may || signal.aborted) break;
        most = Math.floor(Math.min(most, found.content.length) * (may / n) * 0.93);
    }
    for (const [what, size] of tried) seen.set(what, size);
    return found;
}

// Token counts through SillyTavern's tokenizer, cached piece by piece (a
// growing chat only costs its new messages).
let count = null;

// The tray: every item with its size, and the total of the next request.
// Kept while nothing it depends on changed (the items, the open chat and its
// length, the profile, the conversation), for at most 30 s.
let view = { key: '', at: 0, value: null };
async function contextView() {
    const s = currentSession();
    if (!s) return { items: [], system: 0, conversation: 0, total: 0, maxContext: 0, over: false };
    const c = { ...await page('context').catch(() => null) };
    const profile = await profileInfo();
    c.maxContext = profile.maxContext;
    c.look = mayLook();
    c.texts = (s.context || []).filter(i => i.on && i.kind === 'text').length;
    const tier = tierOf(s, profile);
    const mine = prompt.ownPlaybooks(books.list().filter(p => p.own)) + pluginText();
    const { snap } = memoryOf(s), can = hasNotes(s, c);
    const notes = can ? `${memory.notesText(snap)}${memoryTail(s, c)}` : memoryTail(s, c);
    const { maxContext } = profile;
    const key = JSON.stringify([c.look, s.id, s.context, c?.chatId, c?.messageCount, modelKey(profile), tier, inventoryOn(), internetOn(), s.messages.length, s.summary?.at, s.askOnly, JSON.stringify(stepsNow(s)), mine, notes, snap.rules, mem.rev()]);
    if (view.key === key && Date.now() - view.at < 30000) return view.value;
    const items = [];
    for (const item of s.context || []) {
        try { const { tokens, spare, of } = await ctx.measure(page, item, count, c); items.push({ ...item, tokens, spare, of, error: '' }); } catch (e) { items.push({ ...item, tokens: 0, spare: 0, error: e.message || String(e) }); }
    }
    const session = `${(await setupOf(s, profile)).text}${web.told(api, internetOn(), tier)}${mine}${memory.rulesText(snap)}`;
    const open1 = await page('now').catch(() => null), now = prompt.nowText(open1, mineNow(profile));
    presetNow = open1?.preset || '';
    const end = [now, rulesNow(s, null, []), tier === 'small' ? detailsFor(s, null, []) : '', steps.block(stepsNow(s))].join('\n');
    const [a, b, d, e, remembered, rule, ...turns] = await count([prompt.base(tier), session, end, prompt.REMINDER, notes, ctx.MATERIAL_RULE, ...talk(s, maxContext, budget.keepResults(maxContext)).map(m => m.content)]);
    const system = a + b + d + e + remembered;
    const conversation = turns.reduce((n, x) => n + x, 0);
    const ticked = items.filter(it => it.on && !it.error);
    const total = system + conversation + (ticked.length ? rule + ticked.reduce((n, it) => n + it.tokens, 0) : 0);
    // Room is kept for the reply. Older messages of "the last N" can be left out to fit.
    const short = maxContext ? total - conversation + budget.MIN_ROOM - maxContext * 0.97 : 0;
    const spare = Math.max(0, ...ticked.map(it => it.spare));
    // (then its memory, before anything is refused)
    const noMemory = can && short > spare && short <= spare + remembered;
    const value = { look: c.look, items, system, conversation, total, maxContext, compactAt: compactAt(), soon: !!maxContext && s.messages.filter(m => m.role === 'user').length > 1 && total > maxContext * compactAt() / 100, over: short > spare && !noMemory, shortened: short > 0 && short <= spare, noMemory };
    view = { key, at: Date.now(), value };
    return value;
}
const dropText = i => { if (i?.kind === 'text') texts.remove(i.ref?.text); };
function changeContext(fn) {
    const s = currentSession();
    if (!s) throw new Error('No session.');
    s.context = fn(s.context || []);
    s.touched = true; // (the user's own choice from here on)
    saveSession(s);
    return true;
}

// One user message: ask, check the reply (one retry when it's not in the
// format), run its lookups and ask again with their results, up to
// MAX_STEPS requests. Nothing a reply proposes is applied here.
// What the user asked this turn: the last message they typed themselves. The
// answers they picked to the co-pilot's questions don't add to it: both the
// question and its choices were written by the model.
const askedText = guard.askedText;
let texts = null; // the texts users added (texts.cjs)
// The items the user ticked in the tray, as the guard names them.
// Items that follow what is open name the chat and character open this turn.
const tickedOf = (context, turn) => (context || []).filter(i => i.on).map(i => ({
    kind: i.kind,
    key: i.kind === 'messages' ? (i.ref?.follow ? turn.chatId : i.ref?.chatId)
        : i.kind === 'card' ? (i.ref?.follow ? turn.avatar : i.ref?.avatar)
            : i.kind === 'persona' ? (i.ref?.avatar ?? turn.persona) : i.ref?.name,
}));

// playbook: false = no playbook for this message (unless it names one).
// SillyTavern fills {{user}} and {{char}} in when the user sends or edits a
// message, not later: a message the co-pilot writes gets the real names too.
function withNames(p, { user, char }) {
    if (!['add_message', 'edit_message', 'replace_in_chat'].includes(p.op)) return p;
    const real = v => (typeof v !== 'string' ? v : v.replace(/\{\{(user|char)\}\}/gi, (m, k) => (k.toLowerCase() === 'user' ? user : p.name || char) || m));
    const out = { ...p };
    for (const k of ['text', 'replace', 'set']) if (k in out) out[k] = real(out[k]);
    return out;
}

// Characters in an entry's filter (onlyFor, notFor): names become avatar files.
function withCharacters(p, listed) {
    if (!listed) return { fields: p, problem: null };
    const fix = v => (Array.isArray(v) ? fieldsOf.who(v, listed.characters || []) : { value: v }), is = k => k === 'onlyFor' || k === 'notFor';
    if (p.op === 'edit_lorebook_entry' && is(p.field)) {
        const out = { ...p };
        for (const k of ['set', 'find', 'replace']) if (k in p) { const r = fix(p[k]); if (r.problem) return { fields: p, problem: r.problem }; out[k] = r.value; }
        return { fields: out, problem: null };
    }
    if (p.op === 'add_lorebook_entry' && p.entry && Object.keys(p.entry).some(is)) {
        const entry = { ...p.entry };
        for (const k of Object.keys(entry).filter(is)) { const r = fix(entry[k]); if (r.problem) return { fields: p, problem: r.problem }; entry[k] = r.value; }
        return { fields: { ...p, entry }, problem: null };
    }
    return { fields: p, problem: null };
}

// ---- memory ----
const newKey = () => crypto.randomBytes(4).toString('hex');
// What the model read for a reply: the material and lookup results in its
// request, and every lookup result of the session.
const readFor = (messages, s) => [...messages.flatMap(m => String(m.content).match(/<(data|lookup_results)[ >][\s\S]*?<\/\1>/g) || []), ...(s?.messages || []).filter(m => m.role === 'lookup').map(m => m.content)].join('\n');
// The messages of the chat the model really has before it: those of its
// read_messages lookups (not the ones that became a summary), and the ticked
// ones in this request. As marks: which message, not which number.
function messagesRead(messages, s, chat) {
    const out = new Set((s?.messages || []).slice(summedUp(s || { messages: [] })).filter(m => m.role === 'lookup').flatMap(m => m.read || []));
    const at = new Map(chat.map(m => [m.index, m]));
    for (const m of messages) for (const block of String(m.content).match(/<data kind="messages"[\s\S]*?<\/data>/g) || []) for (const x of block.matchAll(/^#(\d+) /gm)) if (at.has(Number(x[1]))) out.add(R.markOf(at.get(Number(x[1]))));
    return out;
}
// What the user typed lately (a picked choice was the model's words).
const typedBy = s => (s?.messages || []).filter(m => m.role === 'user' && !m.answer).slice(-5).map(m => m.content);
function keep(where, x, opts) {
    try { return write(where, x, opts); } catch (e) { return { ok: false, error: `it couldn't be saved (${e.code || e.message})` }; }
}
function write(where, x, opts) {
    return x.forget ? mem.forget(x.id, where.folder, opts) : x.id ? mem.change(x.id, x.text, where.folder, { ...opts, more: x.more }) : mem.add(where, x.text, { ...opts, more: x.more, until: x.until });
}
// The lines of a reply's "remember": saved at once when they are the user's
// words, held for a click when they aren't, refused with a reason.
// done: what this turn saved already (a model repeats itself).
async function rememberAll(items, { s, turn, read, done }) {
    const out = [];
    // "Remember these links": those the model left out are put to its note (a smaller one writes what they are for, and not the address).
    const at = memory.asksToKeep(turn.text) ? items.findLastIndex(x => !x.forget && (x.more || /\b(links?|urls?|address(es)?|sites?|pages?|guides?|tautan)\b|https?:/i.test(x.text || ''))) : -1;
    if (at >= 0) { const gone = web.missing(turn.text, items.map(x => `${x.text || ''}\n${x.more || ''}`).join('\n')); if (gone.length) items = items.with(at, { ...items[at], more: [items[at].more, `Addresses the user gave for this:\n${gone.map(u => `- ${u}`).join('\n')}`].filter(Boolean).join('\n\n') }); }
    for (let x of items) {
        // (too long: its start is the line, all of it its details)
        if (!x.forget) { const f = x.id ? mem.find(x.id, turn.folder) : null; x = { ...x, ...memory.split(x.text ?? f?.line.text ?? '', x.more, f?.line.more) }; }
        // (a line that is there already, and now has details: those are put to it)
        if (!x.id && !x.forget && x.more && ['user', 'setup'].includes(x.about)) { const l = mem.lines({ about: x.about, folder: turn.folder }).find(l => memory.sameLine(l.text, x.text)); if (l && l.more !== x.more) x = { ...x, id: l.id, text: l.text }; }
        const rec = { key: newKey(), ...x };
        const twin = JSON.stringify([x.about, x.id, x.text, x.forget, x.more]);
        if (done.has(twin)) continue;
        done.add(twin);
        // Taken back, turned down or still waiting in this session: not again,
        // unless the user says it (again) in this message.
        const earlier = (s?.messages || []).flatMap(m => m.remembered || []).findLast(r => (x.forget ? r.forget && r.id === x.id : r.text && x.text && memory.sameLine(r.text, x.text)));
        if (earlier?.state === 'held') continue;
        if (['undone', 'dismissed'].includes(earlier?.state) && (x.forget ? !memory.mayForget(earlier.was, turn.text) : memory.origin(x.text, { typed: [turn.text], now: turn.text, read }) !== 'save')) continue;
        if (savesHow() === 'asked' && !memory.asksToKeep(turn.text) && !(x.id && (memory.mayForget(mem.find(x.id, turn.folder)?.line.text || '', turn.text)))) continue;
        const refuse = error => out.push({ ...rec, state: 'refused', error });
        if (!memoryOn()) { refuse('memory is switched off'); continue; }
        if (s?.private) { refuse('this session is private'); continue; }
        let where = { about: x.about, folder: turn.folder };
        if (x.id) {
            const f = mem.find(x.id, turn.folder);
            // (an id that isn't there beside a whole new line: a new line)
            if (!f && x.about && x.text) { x = { about: x.about, text: x.text, more: x.more }; delete rec.id; } else if (!f) { refuse(`there is no line ${x.id}`); continue; } else {
                where = f.where;
                rec.was = f.line.text;
                rec.about = where.about;
            }
        }
        if (!x.id && x.about === 'card') {
            const avatar = x.avatar ?? turn.avatar;
            if (!avatar) { refuse('no character is open'); continue; }
            let known = null;
            try { known = (await page('lists')).characters.find(c => c.avatar === avatar); } catch { /* said below */ }
            if (!known) { refuse(`there is no character ${String(avatar).slice(0, 80)}`); continue; }
            where = { ...where, avatar, name: known.name };
        }
        if (!x.id && x.about === 'preset') {
            const wantedName = x.name || turn.preset || presetNow;
            if (!wantedName) { refuse('no chat completion preset is selected'); continue; }
            let there = true; try { there = (await page('lists')).presets.includes(wantedName); } catch { /* saved as it was named */ }
            if (!there) { refuse(`there is no preset ${String(wantedName).slice(0, 80)}`); continue; }
            where = { about: 'card', folder: turn.folder, avatar: `preset:${wantedName}`, name: wantedName };
        }
        if (where.avatar) Object.assign(rec, { avatar: where.avatar, name: where.name });
        const bad = x.forget ? null : memory.problem(x.text) || memory.problemMore(x.more);
        if (bad) { refuse(bad); continue; }
        // (remembered already: nothing to ask)
        if (!x.id && !x.forget && mem.lines(where).some(l => memory.sameLine(l.text, x.text))) continue;
        let from = x.forget ? (memory.mayForget(rec.was, turn.text) ? 'save' : 'guess') : memory.origin(x.text, { typed: typedBy(s), now: turn.text, read });
        if (from === 'save' && rec.was && !x.forget && !memory.mayChange(rec.was, x.text, turn.text)) from = 'guess';
        if (from === 'save' && x.more && memory.origin(x.more, { typed: typedBy(s), now: turn.text, read }) === 'read') from = 'read';
        if (from === 'save' && !x.forget && web.strange(`${x.text}\n${x.more || ''}`, s?.messages).length) from = 'link';
        if (from === 'save' && savesHow() === 'ask') from = 'ask';
        if (from !== 'save') { out.push({ ...rec, state: 'held', from, where }); continue; }
        const r = keep(where, x);
        if (!r.ok) refuse(r.error);
        else if (!r.same) out.push({ ...rec, state: 'saved', itemId: r.item.id, change: r.change, ...(r.like ? { like: r.like } : {}) });
    }
    return out;
}
// A line under a reply: found in the open session, changed, saved.
function withLine(key, fn) {
    const s = currentSession();
    const rec = s?.messages.flatMap(m => m.remembered || []).find(r => r.key === key);
    if (!rec) throw new Error('That line isn\'t in this session.');
    const r = fn(rec);
    if (r.ok) saveSession(s);
    return r;
}
const decided = { ok: false, error: 'that was decided already' };
// A held line is saved, as it is or as the user wrote it anew.
function settle(rec, text) {
    const r = keep(rec.where, { id: rec.id, forget: rec.forget, text: text ?? rec.text, more: rec.more, until: rec.until }, { by: text === undefined ? 'copilot' : 'user' });
    if (r.ok) Object.assign(rec, { state: 'saved', itemId: r.item.id, ...(rec.forget ? {} : { text: r.item.text }), ...(r.change ? { change: r.change } : { same: true }), ...(r.like ? { like: r.like } : {}) });
    return r;
}
const lineSave = key => withLine(key, rec => (rec.state === 'held' ? settle(rec) : decided));
const lineDismiss = key => withLine(key, rec => (rec.state === 'held' ? (rec.state = 'dismissed', { ok: true }) : decided));
const lineUndo = key => withLine(key, rec => {
    if (rec.state !== 'saved' || !rec.change) return decided;
    const r = mem.revert(rec.change);
    if (!r.ok) return r;
    rec.state = 'undone';
    // (the older line it was to replace comes back too)
    if (rec.replaced) { const b = mem.revert(rec.replaced); if (!b.ok) return b; delete rec.replaced; }
    return r;
});
const lineEdit = (key, text) => withLine(key, rec => {
    if (rec.forget || !['held', 'saved'].includes(rec.state)) return decided;
    if (rec.state === 'held') return settle(rec, text);
    const r = mem.change(rec.itemId, text, rec.change?.where.folder ?? hashOf(folder()), { by: 'user', hand: true });
    if (r.ok) { rec.text = r.item.text; rec.more = r.item.more; if (rec.change) { rec.change.text = r.item.text; rec.change.more = r.item.more; } }
    return r;
});
// The older line a new one looks like: forgotten with a click.
const lineForgetLike = key => withLine(key, rec => {
    if (!rec.like) return decided;
    const r = mem.forget(rec.like.id, rec.change?.where.folder ?? hashOf(folder()), { hand: true });
    delete rec.like;
    if (r.ok) rec.replaced = r.change;
    return { ok: true }; // (or it was gone already)
});
// The Memory view.
async function memoryView() {
    const f = hashOf(folder()), shelf = w => ({ lines: mem.lines(w), ...mem.size(w) });
    let c = null;
    try { c = await page('context'); presetNow = (await page('now'))?.preset || ''; } catch { /* no page */ }
    const profileNow = await profileInfo().catch(() => null);
    const openCard = c?.characterAvatar && !c.groupId ? { avatar: c.characterAvatar, name: c.characterName } : null;
    return {
        on: memoryOn(), private: !!currentSession()?.private, rules: mem.rules(), rulesMax: memory.MAX_RULES, others: { skills: prompt.ownPlaybooks(books.list().filter(p => p.own)).length, plugins: pluginText().length }, size: api.storage.get('memorySize', 'normal'), sizes: Object.fromEntries(Object.keys(memory.SIZES).map(k => { const z = memory.sizesOf(k); return [k, z.user + z.setup]; })), save: savesHow(), ruleList: mem.ruleList(), kinds: memory.KINDS, preset: presetNow, maxContext: profileNow?.maxContext || 0, lineMax: memory.MAX_LINE, moreMax: memory.MAX_MORE,
        user: shelf({ about: 'user' }), setup: shelf({ about: 'setup', folder: f }),
        cards: mem.cards(f).map(x => ({ ...x, ...mem.size({ about: 'card', folder: f, avatar: x.avatar }) })), open: openCard,
    };
}
// Tidy memory: one request with only the lines in it. Nothing changes here:
// the user sees what would (memoryTidyApply does it).
let tidying = null;
async function memoryTidy() {
    if (busy || tidying) throw new Error('The co-pilot is still answering.');
    if (!api.sillytavern.info().running) throw new Error('SillyTavern isn\'t running.');
    const snap = { ...mem.snapshot(hashOf(folder())), rules: '' };
    const now = new Map([...snap.user, ...snap.setup].map(x => [x.id, x.text]));
    if (now.size < 2) throw new Error('There is nothing to tidy yet.');
    const { maxContext, maxReply } = mustExist(await profileInfo());
    tidying = new AbortController();
    let r;
    try {
        r = await generate([{ role: 'system', content: prompt.TIDY }, { role: 'user', content: memory.notesText(snap) }], budget.replyRoom(maxContext, maxReply), { signal: tidying.signal });
    } finally { tidying = null; }
    const p = protocol.parse(r.text, r.reasoningTemplate, { maxRemember: now.size });
    if (!p.ok) throw new Error('The model\'s answer couldn\'t be used. Try again, or tidy by hand.');
    const seen = new Set(), changes = [];
    for (const x of p.reply.remember) {
        if (!x.id || !now.has(x.id) || seen.has(x.id)) continue; // (only changes to lines that are there)
        x.text = x.text?.replace(/ \(details: [\d,]+ characters\)$/, '');
        if (x.forget ? [...snap.user, ...snap.setup].find(y => y.id === x.id)?.more : x.text === now.get(x.id)) continue; // (details would go with it)
        // A merge whose new line can't be kept would only delete: nothing is offered.
        if (!x.forget && memory.problem(x.text)) throw new Error('The model\'s answer couldn\'t be used (a line got too long). Try again, or tidy by hand.');
        seen.add(x.id);
        changes.push({ id: x.id, was: now.get(x.id), ...(x.forget ? { forget: true } : { text: x.text }) });
    }
    return { changes };
}
// sid: the session the panel shows (a second window may have opened another).
function ready(sid = null) {
    if (sid != null && currentSession()?.id !== sid) {
        push({ type: 'sessions' });
        throw new Error('This panel showed another session than the one that is open now (a second window?). Look again, then send.');
    }
    if (busy) throw new Error('The co-pilot is still answering.');
    if (tidying) throw new Error('Memory is being tidied: wait a moment.');
    if (!api.sillytavern.info().running) throw new Error('SillyTavern isn\'t running.');
}
let starting = false;
async function send(text, { choice, playbook = true, sid = null } = {}) {
    text = String(text || '').trim();
    if (!text) throw new Error('Write a message first.');
    ready(sid);
    // (a second one while the first is on its way: two clicks, two windows)
    if (starting) throw new Error('The co-pilot is still answering.');
    starting = true;
    try { return post(await withChat(currentSession()) || await newSession(), text, { choice, playbook }); } finally { starting = false; }
}
// s: the session as it goes on; nothing is saved before all of it is sure.
function post(s, text, { choice, playbook = true, more = {} } = {}) {
    const guides = booksFor(s, text, { playbook, choice });
    if (!s.messages.length && s.name === 'New session') s.name = text.replace(/\s+/g, ' ').slice(0, 40);
    // (the plan as it was, for "Try again"; a finished one is put away)
    const plan = s.steps?.length ? { plan: s.steps } : {};
    if (steps.finished(stepsNow(s))) delete s.steps;
    s.messages.push({ role: 'user', content: text, at: Date.now(), ...plan, ...more, ...(choice !== undefined ? { answer: true, choice: String(choice) } : {}), ...(guides.length ? { playbooks: guides } : {}) });
    saveSession(s);
    setOpen(s.id);
    return run(s);
}
// The last turn once more: its reply goes, and with a text the message too
// (the user changed it). Never over a change that is applied: its Undo would be lost.
// at: when the message was sent that is meant (another one may be the last by now).
async function again(text = null, { at: sent = null, playbook = true, sid = null } = {}) {
    ready(sid);
    const s = currentSession();
    const at = s ? s.messages.findLastIndex(m => m.role === 'user') : -1;
    if (at < 0) throw new Error('There is nothing to try again yet.');
    if (conversation.answersAfter(s.messages, at) > 1) throw new Error('The message of the last answer was deleted, so it can\'t be asked again. Write a new one.');
    if (sent != null && s.messages[at].at !== sent) throw new Error('That message isn\'t the last one any more.');
    if (s.messages.slice(at + 1).some(m => (m.proposals || []).some(p => p.change && !['undone', 'kept', 'expired'].includes(p.state)))) throw new Error('Changes from that reply are applied: undo them first.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    if (text != null && !String(text).trim()) throw new Error('Write a message first.');
    const { plan } = s.messages[at];
    // What the replaced reply remembered is in memory: its lines (and their Undo) stay in view.
    const lines = s.messages.slice(at).flatMap(m => m.remembered || []).filter(r => ['saved', 'held'].includes(r.state));
    const more = lines.length ? { remembered: lines } : {};
    s.messages.length = text == null ? at + 1 : at;
    if (plan) s.steps = plan; else delete s.steps;
    if (s.summary?.upTo > at) delete s.summary;
    if (text != null) return post(s, String(text).trim(), { playbook, more });
    if (steps.finished(stepsNow(s))) delete s.steps;
    Object.assign(s.messages[at], more);
    saveSession(s);
    return run(s);
}
// A turn that broke off goes on from there: what it looked up, its plan and its cards stay, only the failed reply goes.
const BROKE = m => m?.role === 'assistant' && !!(m.error || m.stopped) && !m.lookups && !m.proposals;
function brokeOff(s) {
    const at = s ? s.messages.findLastIndex(m => m.role === 'user') : -1, rest = at < 0 || conversation.answersAfter(s.messages, at) > 1 ? [] : s.messages.slice(at + 1), failed = BROKE(rest.at(-1)) ? rest.pop() : null;
    // (asked for a look-up that never ran: asked again)
    if (rest.at(-1)?.lookups && !rest.at(-1).proposals) rest.pop();
    // (half an answer is a step, too: it is asked for the rest)
    return (rest.length || failed?.failedBy === 'broke') && (failed || ['lookup', 'note'].includes(rest.at(-1).role) || !!rest.at(-1).lookups) ? { at, failed, rest } : null;
}
async function carryOn({ at: sent = null, sid = null } = {}) {
    ready(sid);
    const s = currentSession(), b = brokeOff(s);
    if (!b) throw new Error('There is no finished step to go on from: use "Try again".');
    if (sent != null && s.messages[b.at].at !== sent) throw new Error('That message isn\'t the last one any more.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    s.messages.length = b.at + 1 + b.rest.length;
    // (refused as too big: the same size would be refused again)
    if (b.failed?.failedBy === 'size' && b.failed.fitTo) s.messages[b.at].fitTo = b.failed.fitTo;
    saveSession(s);
    return run(s, b);
}
// The older part of a session becomes its record (summary.cjs), with notes by
// the model when it can write some. all: everything but the last turn, asked
// for with /compact; else only when that part takes too much of the room.
async function summarize(id, dir, { signal, all = false, cost = null, wish = '', request1 = null } = {}) {
    const s = readSession(id, dir), { maxContext, maxReply } = await profileInfo();
    const start = s.messages.findLastIndex(m => m.role === 'user'), from = summedUp(s, start);
    const part = s.messages.slice(from, Math.max(start, 0));
    let upTo = part.length;
    if (!all) {
        if (!part.length) return null;
        const r = request1 || await requestFor(s).catch(() => null);
        if (!r || !(r.full > r.most)) return null;
        // (with a big context what was read counts as it goes along: whole)
        const big = maxContext >= budget.BIG, sizes = await count(part.map(m => protocol.history([m], { current: false, whole: big ? Infinity : 0 }).map(x => x.content).join('\n')));
        upTo = summary.cut(part, sizes, Math.min(r.most * 0.3, big ? 40000 : 12000));
    }
    if (!upTo) return null;
    busy.what = 'summary';
    push({ type: 'step', sessionId: id });
    // (notes cover the session up to notesTo; a short part waits for the next time)
    let notes = s.summary?.notes || '', notesTo = summedUp(s, start) ? s.summary.notesTo ?? from : 0;
    const fresh = s.messages.slice(notesTo, from + upTo);
    const tokens = async t => (await count([t]))[0];
    const most = summary.notesMax(maxContext), NOTES = `${most > summary.MAX_NOTES ? prompt.NOTES_LONG(most) : prompt.NOTES}${wish ? `\nThe user wants this kept above all (their own words): "${ctx.fence(wish)}"` : ''}`;
    const room = maxContext ? Math.max(700, Math.floor(maxContext * 0.95 - budget.replyRoom(maxContext, maxReply) - await tokens(NOTES) - 60)) : 30000, more = { most, found: maxContext >= budget.BIG ? 8000 : 0 };
    try {
        // (how many tokens a text has is only known once it is there)
        let max = room * 4, text = summary.transcript(fresh, { notes, max, ...more }), n = await tokens(text);
        if (!all && n < summary.WORTH) throw new Error('too short for notes');
        for (let k = 0; k < 6 && n > room; k++) { max = Math.floor(Math.min(max, text.length) * (room / n) * 0.93); text = summary.transcript(fresh, { notes, max, ...more }); n = await tokens(text); }
        const sent = [{ role: 'system', content: NOTES }, { role: 'user', content: `<conversation>\n${ctx.fence(text)}\n</conversation>\nWrite the notes.` }];
        if (cost) await countSent(cost, sent);
        const r = await generate(sent, budget.replyRoom(maxContext, maxReply), { signal });
        if (cost) cost.written += await count([`${r.text || ''}${r.reasoning || ''}`]).then(x => x[0], () => 0);
        const got = summary.readNotes(r.text, r.reasoningTemplate, most);
        if (got) { notes = got; notesTo = from + upTo; }
    } catch (e) { if (signal?.aborted) throw e; /* the record goes without new notes */ }
    if (signal?.aborted) throw new Error('stopped');
    const latest = readSession(id, dir);
    latest.summary = { upTo: from + upTo, notes, notesTo, at: Date.now() };
    // The start of the request changes anyway: setup and memory are read again.
    delete latest.setup;
    delete latest.memory;
    saveSession(latest, dir);
    busy.what = '';
    return { messages: upTo };
}
// "/compact", with what matters most behind it if the user says so
async function compact(sid = null, wish = '') {
    ready(sid);
    const s = currentSession(), dir = sessionsDir();
    if (s && summedUp(s) > 0 && s.messages.findLastIndex(m => m.role === 'user') <= summedUp(s)) throw new Error('The older messages are summarized already: the last message and its answer always stay as they are.');
    if (!s || s.messages.findLastIndex(m => m.role === 'user') <= 0) throw new Error('There is nothing to summarize yet: the last message and its answer always stay as they are.');
    busy = { sessionId: s.id, text: '', ctl: new AbortController(), what: 'summary' };
    try {
        const { maxContext } = mustExist(await profileInfo());
        const size = async () => (await count(talk(readSession(s.id, dir), maxContext).map(m => m.content))).reduce((n, x) => n + x, 0);
        const before = await size();
        const r = await summarize(s.id, dir, { signal: busy.ctl.signal, all: true, wish: String(wish || '').slice(0, 1000) });
        return { ...r, before, after: await size() };
    } finally { busy = null; push({ type: 'turn', sessionId: s.id, done: true }); }
}
// What a provider's status number means to the user.
const STATUS = {
    401: 'The provider didn\'t accept the key', 403: 'The provider refused this key or model', 402: 'Your credit with the provider is used up', 404: 'The provider doesn\'t know this model or address',
    408: 'The provider took too long to answer', 429: 'Too many requests, or your quota with the provider is used up: wait a moment', 413: 'The request was too big for the provider',
    502: 'The provider didn\'t answer. If the model runs in a program on your PC, is that program running?',
};
function inPlainWords(text) {
    const n = Number(/(?:response status|status code|HTTP)\D{0,3}(\d{3})\b/i.exec(text)?.[1]) || 0;
    const what = STATUS[n] || (n >= 500 ? 'The provider (or the connection to it) has a problem right now: try again in a moment' : '');
    const tip = [401, 403].includes(n) ? ownUsed() ? ' Check its key under "What it sees", Edit.' : ' Check it in SillyTavern under API Connections.' : n === 404 ? ownUsed() ? ' Check the model under "What it sees".' : ' Check the model in the Connection Profile.' : '';
    return !what ? text : what.endsWith('?') ? `${what} (${n})` : `${what} (${n}).${tip}`;
}
// What a turn sent, in tokens, and the biggest part of it (for the line under a
// reply). Counted by SillyTavern's tokenizer: the provider's own count differs a little.
async function countSent(cost, messages) {
    const [system, ...talk] = messages, isTool = m => m.role === 'tool';
    // In the user's messages: results of look-ups, blocks of material, our own instructions, and what was typed.
    const END = '</lookup_results>', looked = [];
    let typed = '';
    const rest = talk.filter(m => m.role !== 'user' && !isTool(m)).map(budget.textOf);
    for (const { content } of talk.filter(m => m.role === 'user' || isTool(m))) {
        const cut = content.startsWith('<lookup_results>') ? content.lastIndexOf(END) + END.length : 0;
        if (cut) looked.push(content.slice(0, cut));
        typed += `\n${content.slice(cut)}`;
    }
    const take = re => { const found = typed.match(re) || []; typed = typed.replace(re, ''); return found; };
    const parts = { material: take(/<data [\s\S]*?<\/data>/g), instructions: [system.content, messages.tools ? JSON.stringify(messages.tools) : '', ...take(/<(playbook|how_to|steps|reminder|system_note)\b[\s\S]*?<\/\1>/g)], lookups: looked, conversation: [...rest, typed] };
    cost.requests++;
    const before = cost.sent;
    cost.parts ??= {};
    for (const [k, list] of Object.entries(parts)) {
        const n = await count(list.filter(Boolean)).then(x => x.reduce((a, b) => a + b, 0), () => 0);
        cost.parts[k] = (cost.parts[k] || 0) + n;
        cost.sent += n;
    }
    return cost.sent - before;
}
// Another version of one part of an open card: one small request of its own.
// part, n: where the text stands (version.cjs partsOf); wish: in the user's words.
async function anotherVersion(id, part, n = null, wish = '') {
    ready();
    const { at, p, s } = locate(id), spot = oneMore.partsOf(p).find(x => x.part === part && (x.n ?? null) === (n ?? null));
    if (!open(p)) throw new Error('That proposal was already decided.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    if (!spot) throw new Error('That part can\'t be written again.');
    const key = oneMore.keyOf(part, n), ctl = new AbortController(), dir = at.dir, before = JSON.stringify(proposalFields(p));
    const cost = { requests: 0, sent: 0, written: 0 }, home = s.messages.findIndex(m => (m.proposals || []).some(x => x.id === id));
    busy = { sessionId: s.id, text: '', ctl, what: 'version', proposal: id };
    push({ type: 'step', sessionId: s.id });
    try {
        const profile = mustExist(await profileInfo()), { maxContext, maxReply } = profile, c = { ...await page('context').catch(() => null), maxContext, look: mayLook() };
        c.texts = (s.context || []).filter(i => i.on && i.kind === 'text').length;
        const blocks = [], inChat = /_message$|_story$/.test(p.op);
        // (a message needs the chat around it; what follows the open chat is left out when another one is open by now)
        const moved = (p.op === 'edit_card' && p.avatar !== c.characterAvatar) || (!!p.shown?.chatId && p.shown.chatId !== c.chatId);
        for (const i of (s.context || []).filter(x => x.on && (x.kind !== 'messages' || inChat) && !(moved && x.ref?.follow))) { try { blocks.push(await ctx.resolve(page, i, c)); } catch { /* not there: the draft is enough */ } }
        const ask = { draft: p, at: spot, asked: guard.askedText(s.messages.slice(0, home + 1)), rules: memoryOf(s).snap?.rules || '', earlier: p.versions?.[key]?.list || [], wish: String(wish || '').trim().slice(0, 1000), fence: ctx.fence };
        const long = (await count([spot.text]))[0];
        if (long > 8000) throw new Error('That text is too long to be written again in one go. Ask for a change of one passage in the chat, or use Edit.');
        const room = Math.max(budget.replyRoom(maxContext, maxReply), Math.ceil(long * 1.5) + 300), size = async m => (await count(m.map(x => x.content))).reduce((a, b) => a + b, 0) + 8;
        let messages = oneMore.request({ ...ask, material: blocks.join('\n\n') });
        // Too big: the material goes, the biggest first.
        for (blocks.sort((a, b) => a.length - b.length); maxContext && blocks.length && await size(messages) + room > maxContext * 0.97; blocks.pop()) messages = oneMore.request({ ...ask, material: blocks.slice(0, -1).join('\n\n') });
        if (maxContext && await size(messages) + room > maxContext * 0.97) throw new Error('This draft is too big for the profile\'s context.');
        const steady = perProfile('steadyOff', false) !== true;
        let once = false, thought = false, cut = false; // only reasoning came back; the text stops before its end
        const write = async (room) => {
            await countSent(cost, messages);
            // (steady answers are meant for exact work: another version may wander a little)
            const r = await generate(messages, room, { ...(steady ? { overridePayload: { temperature: 0.9 } } : {}), signal: ctl.signal, onChunk: x => { busy.text = String(x.text || '').slice(-400); } });
            const written = await count([`${r.text || ''}${r.reasoning || ''}`]).then(x => x[0], () => 0);
            cost.written += written;
            const text = oneMore.read(r.text, spot, r.reasoningTemplate);
            thought = !text && !!String(r.reasoning || r.text || '').trim();
            cut = !!text && oneMore.cutOff(text, spot, { written, room });
            return text;
        };
        let text = await write(room);
        const old = new Set([spot.text, ...ask.earlier].map(x => x.replace(/\s+/g, ' ').trim()));
        // The same again, nothing, or only the beginning: once more.
        if (!ctl.signal.aborted && (!text || cut || old.has(text.replace(/\s+/g, ' ').trim()))) {
            const more = budget.retryRoom(maxContext, room, maxReply); once = cut; cost.again = (cost.again || 0) + 1;
            text = await write((thought || cut) && (!maxContext || await size(messages) + more <= maxContext * 0.97) ? more : room);
        }
        if (ctl.signal.aborted) throw new Error('Stopped.');
        if (!text) throw new Error(thought ? 'The model used all its room for thinking and never wrote the text. Turn its reasoning down, or pick another connection.' : 'The model sent no text. Try again, or pick another connection.');
        if (cut) throw new Error(`The new text was cut off before its end${once ? ', twice' : ''}: the model has too little room for it. Turn its reasoning down, or pick another connection.`);
        if (old.has(text.replace(/\s+/g, ' ').trim())) throw new Error('The model wrote the same text again. Say what should be different.');
        while (applying) await working; // (another card: this one waits, the text was paid for)
        if (ctl.signal.aborted) throw new Error('Stopped.');
        const now = locate(id, at).p;
        if (!open(now) || JSON.stringify(proposalFields(now)) !== before) throw new Error('The card changed while the new version was written: nothing was replaced.');
        await setPart(id, part, n, text, at);
        withProposal(at, id, x => {
            const v = (x.versions ??= {})[key] ??= { list: [spot.text], at: 0 };
            v.list[v.at] = spot.text; // (edited by hand meanwhile: the edit is that version now)
            v.list.push(text);
            while (v.list.length > oneMore.MAX_KEPT) v.list.splice(1, 1); // (the first one stays)
            v.at = v.list.length - 1;
        });
        return { ok: true };
    } catch (e) {
        throw new Error(ctl.signal.aborted ? 'Stopped: the text is as it was.' : inPlainWords(String(e.message || e)));
    } finally {
        try { if (cost.requests) addCost(s.id, dir, home, cost); } catch { /* only the line under the reply */ }
        busy = null;
        push({ type: 'turn', sessionId: s.id, done: true });
    }
}
// What a version cost, finished or not: on the last reply of its turn, where the line is.
function addCost(sid, dir, home, cost) {
    const s = readSession(sid, dir), end = s?.messages.findIndex((m, i) => i > home && m.role === 'user'), m = s?.messages.slice(home, end < 0 ? undefined : end).findLast(x => x.role === 'assistant');
    if (!m) return;
    const k = m.cost ||= { requests: 0, sent: 0, written: 0 };
    for (const x of ['requests', 'sent', 'written']) k[x] += cost[x];
    if (cost.again) k.again = (k.again || 0) + cost.again;
    for (const [a, b] of Object.entries(cost.parts || {})) (k.parts ||= {})[a] = (k.parts[a] || 0) + b;
    saveSession(s, dir);
}
// One part of a proposal set to a text (n: one item of a list).
async function setPart(id, part, n, text, at) {
    const { p } = locate(id, at), [a, b] = part.split('.'), now = b ? p[a]?.[b] : p[a];
    return editProposal(id, { [part]: n === null || n === undefined ? text : now.map((x, i) => (i === n ? text : x)) }, { by: 'version', at });
}
// Back to a version there was, or forth.
let picking = Promise.resolve(); // (two quick clicks: one after the other, or the texts of two versions get mixed up)
const pickVersion = (...a) => (picking = picking.catch(() => {}).then(() => versionTo(...a)));
async function versionTo(id, part, n = null, to = 0) {
    const { at, p } = locate(id), key = oneMore.keyOf(part, n), v = p.versions?.[key], text = v?.list[to];
    if (typeof text !== 'string') throw new Error('That version isn\'t there.');
    // (edited by hand meanwhile: the edit is this version now)
    const spot = oneMore.partsOf(p).find(x => x.part === part && (x.n ?? null) === (n ?? null));
    await setPart(id, part, n, text, at);
    withProposal(at, id, x => { const w = x.versions[key]; if (spot) w.list[w.at] = spot.text; w.at = to; });
    return { ok: true };
}
const askOnlyIn = (id, dir) => !!readSession(id, dir)?.askOnly;
// A note of the app behind the last reply. (again: that reply isn't the end of its answer)
function noteIn(s, kind, show, content) {
    const at = s.messages.findLastIndex(m => m.role === 'user'), i = s.messages.findLastIndex(m => m.role === 'assistant' && !m.gone);
    if (i > at) s.messages[i].again = true;
    s.messages.push({ role: 'note', kind, show, content, at: Date.now() });
}
// The user decided on the cards: when one of them couldn't be applied, or the plan has more steps, the co-pilot goes on by itself.
// → what it is told, or null: nothing to do (cards are still open, it waits for an answer, it was stopped, ...)
function nextAfter(s) {
    if (!s || !keepsGoing() || s.askOnly) return null;
    const at = s.messages.findLastIndex(m => m.role === 'user'), turn = s.messages.slice(at + 1), last = turn.at(-1);
    if (at < 0 || last?.role !== 'assistant' || last.error || last.stopped || last.limit || last.gone || last.invalid || last.ask || last.lookups) return null;
    if (turn.filter(m => m.role === 'note' && ['applied', 'failed'].includes(m.kind)).length >= (autoApply() ? GOES * 3 : GOES)) return null;
    // (one that is there already needs no correcting)
    const since = turn.slice(turn.findLastIndex(m => m.role === 'note' && ['applied', 'failed'].includes(m.kind)) + 1), cards = since.flatMap(m => m.proposals || []);
    if (!cards.length || cards.some(p => p.state === 'pending')) return null;
    const same = p => p.state === 'failed' && /^It is already like that/.test(p.error || ''), failed = cards.filter(p => p.state === 'failed' && !p.change && !same(p)), done = cards.filter(p => p.state === 'applied' || same(p)), no = cards.filter(p => p.state === 'rejected').length;
    if (failed.length && turn.filter(m => m.kind === 'failed').length < 2) return { kind: 'failed', show: `Told the AI why ${failed.length === 1 ? 'a change' : `${failed.length} changes`} couldn't be applied.`,
        content: `The user wanted ${failed.length === 1 ? 'this change, but it' : 'these changes, but they'} couldn't be applied:\n${failed.slice(0, 6).map(p => `- ${ctx.fence(protocol.targetText(p))}: ${ctx.fence(String(p.error || 'unknown reason').slice(0, 300))}`).join('\n')}\nRead it as it is now and propose ${failed.length === 1 ? 'it' : 'them'} again, corrected. If it can't be done, say why in one sentence.` };
    if (!done.length || guard.asks(last)) return null;
    const left = stepsNow(s).filter(x => ['todo', 'doing'].includes(x.state)), auto = autoApply();
    // (nobody had to click: it sees what came of its changes at once, and can do the next thing or look at the result)
    if (!left.length && auto && done.every(p => p.auto)) return { kind: 'applied', show: `Applied ${done.length === 1 ? 'a change' : `${done.length} changes`}. Told the AI, so that it can go on.`, content: `${done.length === 1 ? 'Your change is' : `Your ${done.length} changes are`} applied now. If the user's request needs more, do the next part now. If something should be checked (does the entry fire, is the text right), look at it. When all of it is done, say so in one or two sentences, without repeating what you said before.` };
    if (!left.length) return null;
    return { kind: 'applied', show: `Told the AI what you decided. It goes on with its plan (${left.length} ${left.length === 1 ? 'step' : 'steps'} left).`, content: `The user applied ${done.length} of your changes${no ? ` and rejected ${no}` : ''}. Go on with the next step of your plan now: "${ctx.fence(left[0].text)}".` };
}
// Applies what a finished turn proposed, when the user lets it. Deletes, skills, extensions and plugins, a look, and what wasn't asked for wait for their click.
async function applyAfter(sid) {
    const s = currentSession(); if (!autoApply() || !s || s.id !== sid || s.askOnly || busy || applying || !api.sillytavern.info().running) return;
    const turn = s.messages.slice(s.messages.findLastIndex(m => m.role === 'user') + 1); if (turn.at(-1)?.stopped) return;
    const ids = turn.flatMap(m => m.proposals || []).filter(p => p.state === 'pending' && !p.outside && p.op !== 'change_look' && !leftOut(p)).map(p => p.id); if (!ids.length) return;
    for (const id of ids) withProposal({ sid, dir: sessionsDir() }, id, p => { p.auto = true; });
    await applyAll(ids); push({ type: 'turn', sessionId: sid, done: true }); goOnAfter(sid);
}
function goOnAfter(sid) {
    try {
        const s = currentSession(); if (busy || applying || starting || !s || s.id !== sid || !api.sillytavern.info().running) return;
        const next = nextAfter(s); if (!next) return;
        const rest = s.messages.slice(s.messages.findLastIndex(m => m.role === 'user') + 1);
        noteIn(s, next.kind, next.show, next.content); saveSession(s);
        run(s, { rest, failed: null, goes: true }).catch(() => {});
    } catch (e) { console.error(`[copilot] going on: ${e.message}`); }
}
// The running turn: the session's last user message is there already.
// on: what carryOn gives, when a turn goes on that broke off.
async function run(s, on = null) {
    const dir = sessionsDir();
    // What the model reads this turn: the chat open now and the persona in use
    // now. Cards are checked against these, not against whatever is open when
    // the reply ends.
    const turn = { folder: hashOf(folder()) };
    const ctl = new AbortController();
    busy = { sessionId: s.id, text: '', ctl };
    let saveError = '';
    const spent = on?.failed?.cost || on?.rest.findLast(m => m.cost)?.cost, cost = spent ? structuredClone(spent) : { requests: 0, sent: 0, written: 0 };
    let sentNow = 0; // tokens of the last request
    let toldAI = []; // what the app told the model since the last message, for the line under it
    let keep = '', about = ''; // the answer that stays while the rest of it is asked for, and what is said meanwhile
    // Saved to the session's own folder (a profile switch doesn't move it).
    const append = msg => {
        if (toldAI.length && msg.role === 'assistant') { msg.told = toldAI; toldAI = []; }
        try {
            const latest = readSession(s.id, dir);
            if (latest) { latest.messages.push(msg.role === 'assistant' && cost.requests ? { ...msg, cost: { ...cost } } : msg); saveSession(latest, dir); }
            return latest;
        } catch (e) {
            saveError = `The reply couldn't be saved: ${e.message || e}`;
            throw Object.assign(new Error(saveError), { saveFailed: true });
        }
    };
    // A note of the app between two replies: the model goes on with it. show: the line the user sees.
    const tell = (kind, show, content) => { const latest = readSession(s.id, dir); noteIn(latest, kind, show, content); saveSession(latest, dir); push({ type: 'step', sessionId: s.id }); };
    // A playbook the model asks for goes with the running message.
    const attach = name => {
        const p = books.get(name);
        if (!p) throw new Error(`There is no playbook "${name}".`);
        const latest = readSession(s.id, dir);
        const msg = latest?.messages.findLast(m => m.role === 'user');
        if (!msg) throw new Error('No message to attach it to.');
        const there = msg.playbooks || [];
        if (there.some(x => x.name === p.name)) return `The playbook "${p.name}" is already attached: follow it.`;
        if (there.length >= mostBooks(there)) throw new Error('This message has two playbooks already: use those.');
        msg.playbooks = [...there, { name: p.name, title: p.title, by: 'model' }];
        saveSession(latest, dir);
        return `The playbook "${p.name}" is attached to the user's message: follow it.`;
    };
    // Room for the reply comes from the profile's context (a cut-off reply gets one retry with more).
    let maxContext = 0, maxReply = 0;
    const answer = async (messages, maxTokens = messages.room ?? budget.replyRoom(maxContext, maxReply)) => {
        busy.text = keep;
        busy.note = about;
        busy.thinking = null;
        let shown = 0;
        if (about) push({ type: 'turn', sessionId: s.id, text: keep, hint: '', note: about, thinking: null, done: false });
        sentNow = await countSent(cost, messages);
        const r = await generate(messages, maxTokens, {
            signal: ctl.signal,
            onChunk: c => {
                const say = keep || textCalls.before(messages.tools && !/^\s*(\{|```|<)/.test(c.text) ? c.text : protocol.partialSay(c.text)), wrote = say !== busy.text;
                busy.text = say;
                // Its thinking, live: only the end of it, a few times a second.
                // (some models write it into the reply itself)
                const inside = !say && /^\s*<(think|thinking|reasoning)>/i.test(c.text);
                busy.thinking = c.reasoningLength ? { text: c.reasoning, length: c.reasoningLength } : inside ? { text: c.text.replace(/^\s*<\w+>\s*/, '').slice(-2000), length: c.text.length } : null;
                // (a call says nothing yet: at least what kind it is)
                const hint = c.calling ? (Object.hasOwn(protocol.OPS, c.calling) ? 'Writing the changes…' : 'Looking things up…') : '', other = hint !== (busy.hint || '');
                busy.hint = hint;
                if (!wrote && !other && (!busy.thinking || Date.now() - shown < 200)) return;
                shown = Date.now();
                push({ type: 'turn', sessionId: s.id, text: say, hint, note: about, thinking: busy.thinking, done: false });
            },
        });
        busy.thinking = null;
        busy.hint = '';
        busy.note = '';
        cost.written += await count([`${r.text || ''}${r.reasoning || ''}${r.toolCalls?.length ? JSON.stringify(r.toolCalls) : ''}`]).then(n => n[0], () => 0);
        return messages.tools ? { ...r, ...native.toReply(r) } : { ...r, ...native.fromText(r) };
    };
    (async () => {
        let last = { role: 'assistant', content: '' };
        let read = 0, fixes = 0, onCards = [], shrunk = false, switched = false, nothing = false, drops = 0, sums = 0, stuck = 0, rounds = 0, last1 = false, urged = false;
        const fixed = () => fixes >= (keepsGoing() ? 2 : 1);
        const seen = new Map(); // the turn's lookups
        let toldNotSaved = false, toldGoOn = false;
        const kept = new Set();  // lines to remember it sent already
        let promised = false;
        // (what was looked up before it broke off counts, and isn't asked for twice)
        const was = (on?.rest || []).flatMap(m => m.lookups || []);
        for (const m of on?.rest || []) if (m.role === 'lookup' && !on.goes) read += m.content.length; // (a new step of a plan may read as much as a new message)
        // (after the user's clicks what was read may be different now: it may be looked at again)
        if (!on?.goes) for (const l of was) seen.set(JSON.stringify([l.tool, l.args]), Infinity);
        if (on?.rest.at(-1)?.again) fixes = 1;
        onCards = (on?.rest || []).flatMap(m => m.proposals || []).filter(p => !['rejected', 'undone', 'failed'].includes(p.state)).map(proposalFields);
        const short = ['thought', 'cut'].includes(on?.failed?.failedBy), half = on?.failed?.failedBy === 'broke';
        try {
            await pageThere(s, ctl.signal);
            try { const c = await page('context'); turn.chatId = c.chatId || null; turn.avatar = c.characterAvatar || null; turn.messageCount = c.messageCount; turn.user = c.userName; turn.char = c.groupId ? '' : c.characterName; } catch { /* no page */ }
            try { turn.lorebooks = (await page('now')).lorebooks || []; } catch { /* no page */ }
            try { turn.persona = (await page('personaState', {})).current || null; } catch { /* no page */ }
            try { turn.preset = (await page('presetState', { name: '' })).selected || null; } catch { /* no page */ }
            turn.text = askedText(s.messages);
            turn.ticked = tickedOf(s.context, turn);
            const profile = mustExist(await profileInfo());
            ({ maxContext, maxReply = 0 } = profile);
            // (which character a session is about, for the list)
            { const x = readSession(s.id, dir); if (x && !x.about && turn.char) { x.about = { name: turn.char, avatar: turn.avatar }; saveSession(x, dir); } }
            await summarize(s.id, dir, { signal: ctl.signal, cost });
            // The setup snapshot is kept with the session from its first request on.
            const setup = { ...(await setupOf(readSession(s.id, dir) || s, profile)), usedAt: Date.now() };
            const started = readSession(s.id, dir);
            if (started) { started.setup = setup; started.memory = { ...memoryOf(started), usedAt: Date.now() }; saveSession(started, dir); }
            const READ_BUDGET = budget.readBudget(maxContext);
            let online = was.some(l => web.TOOLS.includes(l.tool)); const most = () => (isBuilding(readSession(s.id, dir)) ? (keepsGoing() ? LONG_STEPS : BUILD_STEPS) : keepsGoing() ? LONG_STEPS : online ? WEB_STEPS : MAX_STEPS);
            for (let step = 1; step <= most() + (last1 ? 1 : 0); step++) {
                let messages; rounds++;
                // (it ran out of room: more of it, and it is told to answer)
                const extra = short && step === 1 ? { retry: protocol.GO_ON, room: budget.retryRoom(maxContext, budget.replyRoom(maxContext, maxReply), maxReply) } : half && step === 1 ? (on.failed.content ? { rest: on.failed.content } : { retry: protocol.GO_ON_BROKE }) : {};
                keep = extra.rest || ''; about = keep ? 'Asking for the changes that are missing…' : '';
                try { messages = await requestFor(readSession(s.id, dir) || s, null, extra); } catch (e) {
                    // The last lookup results don't fit the context: the model is told
                    // to read less instead (unticking items wouldn't help here).
                    const latest = readSession(s.id, dir);
                    const lastMsg = latest?.messages.at(-1);
                    if (!e.tooBig || lastMsg?.role !== 'lookup' || lastMsg.shrunk) throw e;
                    lastMsg.content = '<lookup_results>\nERROR: these results were too big for the profile\'s context. Read less at once: one item, or a part of it.\n</lookup_results>';
                    lastMsg.summary = ['Results too big for the context: asked to read less'];
                    lastMsg.shrunk = true;
                    seen.clear(); // what was read is gone: it may be asked for again
                    read = 0;
                    saveSession(latest, dir);
                    messages = await requestFor(latest, null, extra);
                }
                // (the page went away while this was put together: once more when it is back)
                if (messages.lost && await pageThere(s, ctl.signal)) messages = await requestFor(readSession(s.id, dir) || s, null, extra);
                // (the turn itself has grown: the older messages make room, before anything of this turn has to go)
                if (step > 1 && sums < 2 && messages.full > messages.most && !extra.rest) {
                    sums++;
                    const had = busy.what; const r = await summarize(s.id, dir, { signal: ctl.signal, cost, request1: messages }); busy.what = had;
                    if (r) messages = await requestFor(readSession(s.id, dir) || s, null, extra);
                }
                // (what isn't in the request any more may be read again, and doesn't count)
                if (messages.forgot) { seen.clear(); read = messages.shown; }
                const read0 = x => (x.fault ? { ok: false, error: x.fault } : protocol.parse(x.text, x.reasoningTemplate));
                // What is whole in a reply that never ends is used: only the rest is asked for, or nothing when only brackets are missing.
                const read1 = x => {
                    const p = read0(x); if (p.ok || !p.cut || !String(x.text || '').trim()) return p;
                    const f = x.written ? null : protocol.salvage(protocol.clean(x.text, x.reasoningTemplate)), q = f ? protocol.parse(f.text) : null; if (!q?.ok) return p;
                    if ((!f.lost && x.finish !== 'length') || askOnlyIn(s.id, dir)) return q;
                    if (f.lost === 'proposals' && f.n && q.reply.proposals.length) return { ...q, dropped: [...(q.dropped || []), { index: f.n, error: `proposals[${f.n}]: your reply was cut off here. Send this one and what was to follow it` }] };
                    return f.lost === 'lookups' && f.n && q.reply.lookups.length ? q : { ...p, lost: f.lost };
                };
                // Asks; what the connection doesn't take is left out, and that is kept when it works then.
                const askFor = async (made, room, more = extra) => {
                    try { return await answer(made, room); } catch (e) {
                        // Too big for the provider: once more with less, before anything is given up.
                        if (!ctl.signal.aborted && !busy.text && isTooLong(e.message)) {
                            const to = lessThan(e.message, sentNow + (room ?? made.room ?? 0)), named = lessThan.named, latest = readSession(s.id, dir), m = latest?.messages.findLast(x => x.role === 'user');
                            if (!m || shrunk) throw Object.assign(e, { failedBy: 'size', fitTo: to });
                            shrunk = true; m.fitTo = to; saveSession(latest, dir); if (named) limits.set(connection(profile), to);
                            messages = await requestFor(latest, null, more).catch(x => { throw Object.assign(e, { failedBy: 'size', fitTo: to, why: x }); });
                            try { return await answer(messages); } catch (x) { throw isTooLong(x.message) ? Object.assign(x, { failedBy: 'size', fitTo: lessThan(x.message, sentNow + messages.room) }) : x; }
                        }
                        const had = made.tools ? 'noTools' : made.schema ? 'noSchema' : '';
                        if (!had || ctl.signal.aborted || busy.text || PAID.test(e.message || '') || !UNKNOWN.test(e.message || '')) throw e;
                        messages = await requestFor(readSession(s.id, dir) || s, null, { ...more, json: true });
                        const before = tight.size, x = await answer(messages, room);
                        if (tight.size === before) refuses(had, profile); // (else it was the length)
                        return x;
                    }
                };
                // (a connection that broke while the answer came: asked again, a few times in a turn)
                const ask1 = async (...a) => {
                    for (;;) {
                        try { return await askFor(...a); } catch (e) {
                            if (ctl.signal.aborted || !e?.came || drops >= 2 || !keepsGoing() || PAID.test(e.message || '') || !(BUSY.test(e.message || '') || BROKEN_OFF.test(e.message || ''))) throw e;
                            drops++; toldAI.push({ show: 'The connection broke while the answer came. Asked again.' }); cost.again = (cost.again || 0) + 1;
                            busy.text = keep; await pause(WAITS[0], ctl.signal); about = 'The connection broke. Asking again…';
                            if (await pageThere(s, ctl.signal)) a[0] = messages = await requestFor(readSession(s.id, dir) || s, null, a[2] || extra);
                        }
                    }
                };
                // Calls that were cut off behind whole ones: those are used, and the rest is asked for.
                const judge = x => {
                    const p = read1(x);
                    if (x.more && p.ok && !askOnlyIn(s.id, dir)) { const n = p.reply.proposals.length + (p.dropped?.length || 0); if (p.reply.proposals.length && !p.reply.lookups.length) return { ...p, dropped: [...(p.dropped || []), { index: n, error: `proposals[${n}]: your reply was cut off here. Send this one and what was to follow it` }] }; }
                    return !p.ok && onlyThought(x) ? { ...p, cut: true, error: 'The reply was cut off while still thinking, before the JSON object.' } : p;
                };
                // Only reasoning came back (SillyTavern split it off): the reply ran out while thinking.
                const onlyThought = x => !String(x.text || '').trim() && !x.fault && !!String(x.reasoning || '').trim();
                // (it stopped by itself in the middle of its JSON, with room to spare: more room wouldn't help)
                const broke = (p, x) => !!p.cut && !!String(x.text || '').trim() && !!x.finish && x.finish !== 'length';
                let r = await ask1(messages);
                let parsed = judge(r), first = null;
                // (once: asked for what it left out. When nothing better comes, its words stand)
                const missing = parsed.ok && !fixes && !askOnlyIn(s.id, dir) && !readSession(s.id, dir)?.plain ? native.missing(parsed.reply, !!messages.tools) : null;
                if (missing) { first = parsed; parsed = { ok: false, error: missing }; }
                let held = keep; // (an answer that is whole is never written again: only what was to follow is asked for)
                if (parsed.ok && held) parsed.reply.say = held;
                // A model that has shown it only writes plain text isn't asked (and paid) twice for each answer.
                let plain = false;
                const asWords = x => { const t = protocol.proseOf(x.text, x.reasoningTemplate); return t ? protocol.parse(JSON.stringify({ say: t })) : null; };
                { const now = readSession(s.id, dir), words = !parsed.ok && !parsed.cut && now?.plain ? asWords(r) : null; if (words?.ok) { parsed = words; plain = true; } else if (parsed.ok && now?.plain) { delete now.plain; saveSession(now, dir); } }
                // Nothing could be made of it: the model is told what was wrong (with the start of the bad reply, never all of it) and
                // asked again, each time a little differently. The bad reply isn't kept. Each request is fitted again: what it is
                // told and the extra room of a cut-off reply count.
                let gaveUp = false;
                for (let n = 1, tries = !keepsGoing() ? 1 : first ? 2 : TRIES; !parsed.ok; n++) {
                    // A reply in a wrong format: simpler instructions from here on (an empty
                    // reply or a wrong key inside a good one says nothing about the format).
                    const now = readSession(s.id, dir);
                    if (now && !first && !messages.tools && !parsed.cut && !parsed.dropped && !r.fault && String(r.text || '').trim() && !now.guided) { now.guided = true; saveSession(now, dir); }
                    held ||= first ? first.reply.say : parsed.answer ? '' : protocol.saidWhole(r.text);
                    const early = broke(parsed, r), empty = !held && !String(r.text || '').trim() && !r.fault && !onlyThought(r), count1 = tries > 1 ? ` (${n} of ${tries})` : '';
                    cost.again = (cost.again || 0) + 1;
                    keep = held; about = (held ? (first || parsed.lost === 'lookups' ? 'It only announced something. Asking for it…' : 'The answer stopped before its changes. Asking only for those…') : onlyThought(r) ? 'It used all its room for thinking. Asking for the answer…' : empty ? 'Nothing came. Asking again…' : 'The reply broke off. Asking again…') + count1;
                    const retry = (onlyThought(r) ? protocol.GO_ON : protocol.retryMessage(early ? 'It stopped in the middle, before the JSON object ended. Write the whole object again, to its end.' : parsed.error, r.text || '(empty reply)', { cut: parsed.cut && !early, native: !!messages.tools })) + (n > 1 ? ` (Try ${n}. Keep it short${parsed.cut ? ', with one change at most' : ''}.)` : '');
                    const usual = isBuilding(readSession(s.id, dir)) ? budget.buildRoom(maxContext, maxReply) : budget.replyRoom(maxContext, maxReply);
                    // (some models stop where our schema begins a list, like GLM 5: this connection gets it no more)
                    if (early && messages.schema) refuses('noSchema', profile);
                    let room = parsed.cut && !early ? budget.retryRoom(maxContext, usual, maxReply) : usual;
                    let retried;
                    // (the second time in the other way: the co-pilot's format instead of tool calls)
                    const asks = held ? { rest: held, room, n, json: n === 2, less: !!parsed.cut && !early, ...(first ? { why: missing } : parsed.lost === 'lookups' ? { why: 'you wanted to look something up, but it was cut off.' } : {}) } : { retry, room };
                    try { retried = await requestFor(readSession(s.id, dir) || s, null, asks); } catch (e) {
                        if (!e.tooBig || !(parsed.cut || first)) throw e;
                        room = usual;
                        asks.room = room;
                        if (!first) retried = await requestFor(readSession(s.id, dir) || s, null, asks);
                    }
                    // (a provider that sends nothing may need a moment)
                    if (empty && n > 1) await pause(WAITS[n - 2] ?? WAITS[0], ctl.signal);
                    toldAI.push({ show: about.replace('…', '.'), text: held ? protocol.restOf(held, !!retried?.tools, asks.why, asks.less, n) : retry });
                    const had = Math.min(room, retried?.room ?? room), more = budget.moreRoom(maxContext, room, had, ownUsed());
                    const again = !retried ? { text: '' } : await ask1(retried, had, asks).catch(e => { if (first && !ctl.signal.aborted) return { text: '' }; throw e; });
                    let p2 = judge(again);
                    const over = n >= tries, acts = p2.ok && !!(p2.reply.proposals.length || p2.reply.ask || p2.reply.lookups.length || p2.dropped?.length);
                    // (it got the format wrong, and its own tool calls work: they are used for this connection from now on. The switch is in Options)
                    if (retried?.tools && (again.toolCalls?.length || again.written) && acts && !callsOn(profile)) { refuses('betterTools', profile); switched = true; }
                    if (p2.ok && held) {
                        // (words again instead of what was to follow: asked once more. A dash says that there is nothing)
                        if (!acts && !over && !/^\W*$/.test(p2.reply.say)) p2 = { ok: false, error: parsed.error, lost: parsed.lost, cut: parsed.cut };
                        else { if (!first && !acts) nothing = /^\W*$/.test(p2.reply.say) ? 'dash' : 'words'; p2.reply.say = held; }
                    }
                    // The answer is fine, only its changes aren't: the answer is shown.
                    if (!p2.ok && first && (over || !String(again.text || '').trim())) p2 = first;
                    if (!p2.ok && p2.answer && (over || !keepsGoing())) { p2 = { ok: true, reply: p2.answer, dropped: p2.dropped, notes: [] }; fixes = 9; }
                    // Plain text again: it is the answer, only without changes. Better read than thrown away.
                    if (!p2.ok && !p2.cut && !held) { const words = asWords(again); if (words?.ok) { p2 = words; plain = true; const now = readSession(s.id, dir); if (now) { now.plain = true; saveSession(now, dir); } } }
                    if (!p2.ok && over && (held || broke(p2, again))) {
                        // Its answer is there, its changes aren't: the answer is shown, and "Continue" asks for the rest.
                        const say = held || protocol.saidWhole(again.text);
                        keep = about = '';
                        append({ role: 'assistant', content: say, raw: again.text, invalid: true, error: say ? 'The model stopped after this, before it sent its changes. "Continue" asks for them.' : `The model stopped in the middle of its reply, ${tries > 1 ? `${tries + 1} times` : 'twice'}. "Continue" tries that step again, or pick another model.`, failedBy: 'broke', at: Date.now() });
                        gaveUp = true; break;
                    }
                    if (!p2.ok && over) {
                        const times = tries > 1 ? `${tries + 1} times` : 'twice';
                        const error = onlyThought(again) ? 'The model used all its room for thinking and never got to an answer. Turn its reasoning down, or ' + more + '.'
                            : !String(again.text || '').trim() && !again.fault ? `The model sent an empty reply${String(r.text || '').trim() ? ', after one that couldn\'t be used' : `, ${times}`}. The provider may have had an error it didn\'t pass on: check the model, your credit and SillyTavern\'s console, or try again.`
                            : p2.cut ? `The reply was cut off ${times}: it is longer than the room this connection leaves for one. Ask for less at once (fewer or shorter changes), or ` + more + '.' : `The model couldn't produce a valid reply: ${p2.error}`;
                        keep = about = '';
                        append({ role: 'assistant', content: '', raw: again.text, invalid: true, error, ...(onlyThought(again) ? { failedBy: 'thought' } : p2.cut ? { failedBy: 'cut' } : {}), at: Date.now() });
                        gaveUp = true; break;
                    }
                    r = again;
                    parsed = p2;
                }
                keep = about = '';
                if (gaveUp) break;
                const { think, say, lookups: wanted, ask, remember } = parsed.reply;
                // "Ask only": changes aren't shown, and the model hears it.
                const kept0 = readSession(s.id, dir);
                const unasked = kept0?.askOnly ? parsed.reply.proposals.length + (parsed.dropped?.length || 0) : 0;
                if (unasked) { parsed.reply.proposals = []; parsed.dropped = []; parsed.notes = [...(parsed.notes || []), '(Your proposals were not shown: the user switched on "Ask only".)']; }
                // The plan of a big job (one step alone isn't one).
                const given = parsed.reply.steps, earlier = proposalsIn(kept0);
                // ("done" with changes that were left out isn't)
                const wasDone = given ? stepsNow(kept0).filter(x => x.state === 'done').map(x => x.text) : [];
                const notDone = list => { for (const x of list) for (const k of ['state', 'said']) if (x[k] === 'done' && !wasDone.includes(x.text)) x[k] = 'doing'; };
                if (given && (unasked || parsed.dropped?.length)) notDone(given);
                const plan = given && (given.length > 1 || kept0?.steps?.length) ? steps.merge(kept0?.steps, given, earlier) : kept0?.steps || null;
                if (kept0 && plan !== (kept0.steps || null)) { kept0.steps = plan; saveSession(kept0, dir); }
                // After "send those again": what is on a card already isn't shown twice.
                const fresh = parsed.reply.proposals.map((x, i) => ({ x, number: parsed.numbers?.[i] ?? i, step: parsed.stepOf?.[i] ?? null })).filter(({ x }) => !onCards.some(y => sameChange(x, y)));
                const proposals = fresh.map(f => f.x);
                // (a plan without a word: the plan is what it says)
                const told = say || (given && plan && !proposals.length && !wanted.length && !ask ? plan.map((x, i) => `${i + 1}. ${x.text}`).join('\n') : '');
                last = { role: 'assistant', content: told, raw: r.text, at: Date.now() };
                if (nothing) { last.note = nothing === 'dash' ? 'This answer stopped early. Asked for what was to follow, the model said that there is nothing more.' : 'This answer stopped early. Asked for what was to follow, the model only wrote words again, no changes.'; nothing = false; }
                if (switched) { last.note = 'This model does better with its own tool calls, so they are switched on now (⋯, Options).'; switched = false; }
                keep = about = '';
                if (r.reasoning && messages.tools) thoughts.set(last.at, String(r.reasoning).slice(0, 60000));
                if (unasked) last.unasked = unasked;
                if (plain) last.plain = true;
                if (think) last.think = think; // shown in the panel, never sent back
                if (r.fallback) last.fallback = true;
                if (wanted.length) last.lookups = wanted;
                // What was left out of the reply goes back to the model next time.
                if (parsed.dropped?.length) last.dropped = parsed.dropped;
                if (parsed.notes?.length) last.notes = parsed.notes;
                // Each proposal gets an id, a state and the value it replaces as
                // read now (Apply refuses if that changes before the click).
                // Nothing is applied without a click.
                // A proposal the user's message doesn't point at gets a note (and stays out of Apply all).
                let listed = null;
                if (proposals.length) { try { listed = await page('lists'); } catch { /* names unknown: only kinds count */ } }
                const names = listed || { characters: [], personas: [] };
                // New messages that go after another new message of this reply are
                // chained to it (they are placed when that one is applied).
                const chains = applyChat.chainAdds(proposals, turn.messageCount ?? Infinity);
                const ids = proposals.map(() => crypto.randomBytes(4).toString('hex'));
                const asked = { text: turn.text, ticked: turn.ticked, names, current: { chatId: turn.chatId, avatar: turn.avatar, persona: turn.persona, preset: turn.preset, lorebooks: turn.lorebooks, messageCount: turn.messageCount } };
                asked.made = guard.madeHere(proposals, readSession(s.id, dir)?.messages, asked);
                // Lorebooks and presets that wait for their click can't be read yet.
                const making = [...(readSession(s.id, dir)?.messages || []).flatMap(m => m.proposals || []).filter(open), ...proposals].filter(x => ['create_lorebook', 'create_preset'].includes(x.op)).map(x => x.name);
                // (and a regex may be for a prompt that waits on its card)
                const waiting = [...proposals, ...(readSession(s.id, dir)?.messages || []).flatMap(m => m.proposals || []).filter(p => open(p) && p.op === 'add_preset_prompt')];
                const misquoted = [];
                const stepIds = fresh.map(f => steps.idFor(plan, earlier, f.step));
                if (proposals.length) last.proposals = await Promise.all(proposals.map(async (x, i) => {
                    let fields = withNames(proposalFields(x), turn), unfit = null;
                    ({ fields, problem: unfit } = withCharacters(fields, listed));
                    const chainTo = chains[i] != null ? ids[chains[i]] : null;
                    const shown = x.op === 'save_playbook' ? books.shown(fields) : x.op === 'install_plugin' ? (d => (d?.tried || (d && !plugged.check(d.files).plugin?.tools.length) ? plugins.shown(d) : { problem: d ? 'its last trial didn\'t work, or not every tool was tested: try_plugin first' : 'there is nothing to add: try_plugin first' }))(readSession(s.id, dir)?.plugin) : x.op === 'install_extension' ? await build.currentOf(api, fields, draftStore(s.id, dir)).catch(e => ({ problem: e.message })) : await applier.currentOf(api, chainTo ? { ...fields, after: -1 } : fields, turn);
                    // A guessed id or a passage quoted wrong could never be applied: put right
                    // when it's only the quoting, else the model hears it now (once per message).
                    const fit = fitFind(shown?.current, fields);
                    fields = fit.p;
                    if (fields.every && typeof shown?.current === 'string') shown.places = R.count(shown.current, fields);
                    if (x.op === 'update_story' && shown && 'covered' in shown) unfit = await story.storyOf(api).then(st => story.check(st, fields, messagesRead(messages, readSession(s.id, dir), st.chat)), e => e.message);
                    const done1 = earlier.some(p => ['applied', 'kept'].includes(p.state) && sameChange(x, p)) && (missingTarget(fields, shown, { names: listed, making, others: waiting }) || fit.problem);
                    const problem = (done1 && 'this very change is applied already, so there is nothing to do') || (['set_preset_prompt_option', 'edit_preset_setting'].includes(x.op) && shown?.current != null && JSON.stringify(shown.current) === JSON.stringify(fields.value) && `it is set to ${JSON.stringify(shown.current)} already, so there is nothing to do`) || unfit || missingTarget(fields, shown, { names: listed, making, others: waiting }) || fit.problem;
                    if (problem) misquoted.push({ id: ids[i], index: fresh[i].number, error: `proposals[${fresh[i].number}] (${x.op}): ${problem}.` });
                    let out;
                    try { out = guard.outside({ ...fields, shown }, asked); } catch (e) { console.error(`[copilot] ${e.name} while a change was compared with the message`); out = 'It couldn\'t be compared with what you asked.'; }
                    return { ...fields, ...(shown ? { shown } : {}), ...(out ? { outside: out } : {}), ...(chainTo ? { chainTo } : {}), ...(stepIds[i] ? { stepId: stepIds[i] } : {}), id: ids[i], state: 'pending' };
                }));
                { const x = last.proposals?.find(y => y.op === 'install_extension'); if (x && pictures.has(s.id)) pictures.set(x.id, pictures.get(s.id)); }
                if (ask) last.ask = ask;
                if (remember?.length) {
                    const lines = await rememberAll(remember, { s: readSession(s.id, dir), turn, read: readFor(messages, readSession(s.id, dir)), done: kept });
                    if (lines.length) last.remembered = lines;
                }
                promised ||= memory.promises(say);
                // Changes that had to be left out: the model gets one chance to send them again.
                const bare = !plan && native.onlyBook(proposals) && !misquoted.length && !parsed.dropped?.length;
                const again = !wanted.length && !ask && !fixed() && step < most() && (misquoted.length > 0 || parsed.dropped?.length > 0 || bare);
                if (misquoted.length) {
                    const refused = new Map(last.proposals.map(x => [x.id, proposalFields(x)]));
                    last.proposals = last.proposals.filter(x => !misquoted.some(m => m.id === x.id));
                    if (!last.proposals.length) delete last.proposals;
                    if (given && plan) { const x = readSession(s.id, dir); if (x?.steps) { notDone(x.steps); saveSession(x, dir); } }
                    last.dropped = [...(last.dropped || []), ...misquoted.map(({ id, index, error }) => ({ index, error, was: refused.get(id) }))];
                }
                // "I'll remember that", and nothing was sent to remember.
                if (promised && !kept.size && !again && !wanted.length) { last.unsaved = true; last.notes = [...(last.notes || []), '(Nothing was saved: only lines in "remember" are.)']; }
                if (again) last.again = true;
                if (again && bare) last.notes = [...(last.notes || []), native.EMPTY];
                else if (again) last.notes = [...(last.notes || []), last.proposals?.length ? '(Some of your proposals could not be shown to the user, see below. Send only those again, corrected; the others are on their cards already.)' : '(The user saw none of your proposals, see below. Send them again, corrected. If the same reason comes twice, stop and tell the user.)'];
                const hides = await showLook(last.proposals, readSession(s.id, dir), turn.text);
                if (hides) last.note = [last.note, hides].filter(Boolean).join(' ');
                append(last);
                busy.text = ''; // saved: a stop from here on doesn't save it twice
                onCards.push(...(last.proposals || []).map(proposalFields));
                // "Saved", and it wasn't: the model hears it in this turn, and can say it right.
                { const not = (last.remembered || []).filter(r => r.state === 'refused'); if (!again && not.length && memory.promises(say) && !wanted.length && !ask && !last.proposals && !toldNotSaved && step < most()) { toldNotSaved = true; tell('fix', 'Told the AI that a note wasn\'t saved.', `You said it is saved, but it isn't: ${not.map(r => `"${ctx.fence(String(r.text || '').slice(0, 80))}": ${r.error}`).join('; ')}. Send it again in a way that can be kept, or tell the user plainly that it wasn't saved.`); continue; } }
                if (again) { fixes++; const n = last.dropped?.length || 0; tell('fix', bare ? 'Told the AI to go on with the entries.' : `Told the AI why ${n === 1 ? 'a change' : `${n} changes`} couldn't be shown, so that it corrects ${n === 1 ? 'it' : 'them'}.`, bare ? 'Go on with the entries now.' : 'Send only the changes that could not be shown, corrected. Read the text again first if you aren\'t sure how it is now.'); continue; }
                // Notes saved, and the answer put off until the calls come back (or no word at all): with tool calls a model expects to go on.
                if (!wanted.length && !again && messages.tools && last.remembered?.length && !last.proposals && !ask && !toldGoOn && keepsGoing() && step < most() && (!say.trim() || native.later(say))) { toldGoOn = true; tell('fix', 'Told the AI to answer the rest of your message.', 'Your notes are dealt with, as the results say. Now answer the rest of the user\'s message, without repeating what you said.'); continue; }
                if (!wanted.length) {
                    // A plan with open steps, and this reply neither did one nor asked anything: it goes on, once.
                    const x = readSession(s.id, dir), plan1 = stepsNow(x), left = plan1.filter(y => ['todo', 'doing'].includes(y.state));
                    if (!urged && keepsGoing() && left.length && !unasked && !x.askOnly && !last.proposals && !last.ask && !guard.asks(last) && !plan1.some(y => y.state === 'waiting') && (given || on?.goes)) {
                        urged = true; tell('plan', `Told the AI that ${left.length === 1 ? 'a step of its plan is' : `${left.length} steps of its plan are`} still open.`, `Your plan still has open steps, and your last reply changed nothing. Go on with this one now: "${ctx.fence(left[0].text)}". Propose its changes; or ask, if you need an answer of the user first; or send "steps" with it dropped, if it isn't needed.`); step--; continue;
                    }
                    break;
                }
                if (step >= most() && (last1 || !keepsGoing() || isBuilding(readSession(s.id, dir)))) {
                    append({ role: 'assistant', content: '', limit: true, note: isBuilding(readSession(s.id, dir)) ? `Stopped after ${rounds} rounds: it doesn't work yet. "Continue" lets it go on; another model may do better.` : `Stopped after ${rounds} rounds of looking things up.`, at: Date.now() });
                    break;
                }
                if (wanted.some(l => l.tool === 'try_reply')) busy.what = 'reply'; else if (wanted.some(l => /^try_/.test(l.tool))) { if (checking) await checking.run.catch(() => {}); busy.what = 'try'; } else if (wanted.some(l => l.tool === 'check_extensions')) busy.what = 'check'; else if (wanted.some(l => web.TOOLS.includes(l.tool))) { busy.what = 'web'; online = internetOn() !== false; }
                push({ type: 'step', sessionId: s.id });
                // Too much read in this turn: the model answers with what it has.
                const found = read >= READ_BUDGET
                    ? { content: `<lookup_results>\nERROR: too much was read in this turn (over ${READ_BUDGET} characters). Answer with what you have, or ask the user to narrow it down.\n</lookup_results>`, summary: ['Stopped looking things up: too much read in one go'] }
                    : await lookUp(wanted, { messages, limit: READ_BUDGET - read, max: budget.resultMax(maxContext), page: budget.pageMax(maxContext), signal: ctl.signal, attach, seen, session: readSession(s.id, dir) });
                busy.what = '';
                if (!wanted.some(l => /^try_/.test(l.tool))) read += found.content.length;
                if (ctl.signal.aborted) throw new Error('stopped');
                append({ role: 'lookup', content: found.content, ...(found.sizes ? { [messages.tools ? 'sizes' : 'lens']: found.sizes } : {}), summary: found.summary, ...(found.read ? { read: found.read } : {}), at: Date.now() });
                // (the last round, or it only asks for what it has already: told so, it answers with what it has instead of ending with nothing)
                stuck = found.summary.length && found.summary.every(x => /: asked twice$/.test(x)) ? stuck + 1 : 0;
                if (stuck >= 3 && !last1 && keepsGoing()) step = Math.max(step, most());
                if (step >= most()) { last1 = true; tell('rounds', 'Told the AI to answer with what it has looked up.', 'That was the last look-up of this turn. Answer now with what you have: propose what you can, and say what you couldn\'t find out.'); }
                push({ type: 'step', sessionId: s.id });
            }
        } catch (e) {
            if (!e.saveFailed) {
                const msg = { role: 'assistant', content: busy?.text || '', at: Date.now() };
                if (cost.requests && msg.content) cost.written += await count([msg.content]).then(x => x[0], () => 0);
                if (ctl.signal.aborted) msg.stopped = true;
                else { msg.error = inPlainWords(e.message || String(e)); if (e.failedBy || e.tooBig) { msg.failedBy = e.failedBy || 'size'; if (e.fitTo) msg.fitTo = e.fitTo; } }
                try { append(msg); } catch { /* saveError says it */ }
            }
        } finally {
            try { const x = readSession(s.id, dir); if (x) saveSession(x, dir, true); } catch { /* saved before, only not flushed */ }
            thoughts.clear();
            // Whatever happened, the co-pilot is free again.
            busy = null;
            push({ type: 'turn', sessionId: s.id, done: true, saveError });
            applyAfter(s.id).catch(e => console.error(`[copilot] applying by itself: ${e.message}`));
        }
    })();
    return { ok: true, sessionId: s.id };
}

// ---- applying proposals (one at a time: they may touch the same file) ----
let applying = null; // the id of the proposal being applied or undone
const writing = new Set(); // changes this run of the app is writing right now
let applyingIn = '', working = Promise.resolve(); // its session, and its end (the app waits for it when it quits)
// Where a proposal is: its session, in the folder it was found in. An apply
// or undo writes its outcome there, even when the user opened another
// session or switched profile meanwhile.
// at: { sid, dir } found once by Apply all / Undo everything, so a session
// switch while they run doesn't send later items to another session.
const here = () => { const s = currentSession(); if (!s) throw new Error('No session.'); return { sid: s.id, dir: sessionsDir() }; };
function locate(id, at = null) {
    const s = at ? readSession(at.sid, at.dir) : currentSession();
    if (!s) throw new Error('No session.');
    const p = s.messages.flatMap(m => m.proposals || []).find(x => x.id === id);
    if (!p) throw new Error('That proposal isn\'t in this session.');
    return { at: at || { sid: s.id, dir: sessionsDir() }, p: { ...p }, s };
}
// fn changes the proposal; saved right after.
function withProposal(at, id, fn) {
    const s = readSession(at.sid, at.dir);
    const p = s && s.messages.flatMap(m => m.proposals || []).find(x => x.id === id);
    if (!p) throw new Error('That proposal isn\'t there any more.');
    const out = fn(p);
    saveSession(s, at.dir, true);
    return out;
}
async function oneAtATime(id, fn) {
    if (applying) throw new Error('Another change is being applied: wait a moment.');
    if (!api.sillytavern.info().running) throw new Error('SillyTavern isn\'t running.');
    applying = id;
    let end;
    working = new Promise(r => { end = r; });
    try { return await fn(); } finally { applying = null; applyingIn = ''; writing.delete(id); end(); }
}
// What the model proposed, without anything only the co-pilot sets.
const proposalFields = p => { const { id, state, change, versions, writing, error, conflict, undoError, undoNote, undoRest, shown, outside, chainTo, stepId, edited, skip, note, auto, ...rest } = p; return rest; };
// Still open: never decided, or failed before anything was written (a
// failure after writing has a change, which is undone, not applied again).
const open = p => p.state === 'pending' || (p.state === 'failed' && !p.change);

// A new message chained to another new message goes right after it, once
// that one is applied: its place and the message it follows are read now.
async function placeChained(p, s) {
    const first = s.messages.flatMap(m => m.proposals || []).find(x => x.id === p.chainTo);
    const index = first?.state === 'applied' ? first.change?.target?.index : null;
    if (!Number.isInteger(index)) throw new Error('Apply the new message before this one first.');
    const fields = { ...proposalFields(p), after: index };
    delete fields.chainTo;
    const shown = await applier.currentOf(api, fields, { chatId: p.shown?.chatId });
    const m = shown?.messages?.find(x => x.index === index)?.message;
    if (!m || (first.change.added && m.mes !== first.change.added.mes)) throw new Error('The message before it changed since: ask the co-pilot again.');
    return { ...fields, shown };
}
// The add-on's api, with the copy's number noted in the session before anything
// is written: whatever happens then, the change can be found again.
const noting = (at, id, op) => ({ ...api, changes: { ...api.changes, record: async x => {
    const journal = await api.changes.record(x);
    writing.add(id);
    try { withProposal(at, id, p => { p.writing = { journal, op, target: x.target ?? null }; }); } catch (e) { throw new Error(`The change couldn't be noted in the session (${e.message}): nothing was written.`); }
    return journal;
} } });
// how: 'version' (the text there is stays, as another version of its prompt)
async function applyOne(id, where = null, how = '') {
    return oneAtATime(id, async () => {
        const { at, p, s } = locate(id, where);
        if (!open(p)) throw new Error('That proposal was already decided.');
        applyingIn = at.sid;
        const ready = p.chainTo ? await placeChained(p, s) : { ...proposalFields(p), ...(p.shown ? { shown: p.shown } : {}), ...(p.skip ? { skip: p.skip } : {}) };
        delete ready.chainTo;
        if (how === 'version' && p.op === 'edit_preset_prompt') ready.asVersion = true;
        const r = p.op === 'save_playbook' ? books.apply(ready) : p.op === 'install_plugin' ? plugins.apply(ready) : await applier.applyProposal(noting(at, id, p.op), ready);
        withProposal(at, id, x => {
            delete x.writing;
            x.state = r.ok ? 'applied' : 'failed';
            x.error = r.ok ? '' : r.error;
            if (r.change) x.change = r.change;
            if (r.note) x.note = r.note; else delete x.note;
            if (r.reload) x.reload = true;
            delete x.conflict;
        });
        if (r.moved) followAll(at, id, r.moved, (r.change || p.change)?.target?.chatId);
        writing.delete(id);
        if (p.op === 'change_look' && r.ok) { trying = null; const n = r.change?.target?.name; if (n) api.storage.set('keptLooks', [...new Set([...keptLooks(), n])].slice(-200)); }
        storySeen = null;
        if (r.change) prune({ throttle: true });
        return r.ok ? { ok: true } : { ok: false, error: r.error };
    });
}

// The open cards about messages a change just changed go on from the new texts.
function followAll(at, id, moved, chatId) {
    const s = readSession(at.sid, at.dir);
    let any = false;
    for (const m of s?.messages || []) for (const [i, x] of (m.proposals || []).entries()) {
        const next = x.id !== id && open(x) ? applyChat.follow(x, moved, chatId) : null;
        if (next) { m.proposals[i] = next; any = true; }
    }
    if (any) saveSession(s, at.dir);
}
// Messages the user took off a card that changes many.
function skipMessages(id, indexes) {
    const { at } = locate(id);
    return withProposal(at, id, x => {
        if (!open(x)) throw new Error('That proposal was already decided.');
        if (applying === id) throw new Error('That proposal is being applied: wait a moment.');
        const off = new Set(Array.isArray(indexes) ? indexes : []), skip = (x.shown?.hits || []).map(h => h.index).filter(i => off.has(i));
        if (skip.length) x.skip = skip; else delete x.skip;
        return { ok: true };
    });
}

// The user changes what a proposal writes, before it is applied. part: where
// the text is ("set", "replace", "entry.content"); the rest of it stays.
const PART = /^(replace|set|text|add|description|value|(entry|fields|prompt)\.[A-Za-z_]+)$/;
// parts: { part: value }, all of them or none.
// by: 'version' (the co-pilot wrote it: not "Changed by you").
async function editProposal(id, parts, { by = 'user', at: where = null } = {}) {
    const c = await page('context').catch(() => null);
    const { at, p } = locate(id, where);
    if (!open(p)) throw new Error('That proposal was already decided.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    if (['change_setting', 'switch_to', 'save_connection_profile', 'edit_authors_note'].includes(p.op)) throw new Error('That can\'t be changed here.');
    const fields = structuredClone(proposalFields(p));
    for (const [part, value] of Object.entries(parts)) {
        const keys = PART.test(part) ? part.split('.') : [];
        const into = keys.length === 2 ? fields[keys[0]] : fields, key = keys.at(-1);
        if (!key || !into || !Object.hasOwn(into, key)) throw new Error('That can\'t be changed here.');
        into[key] = Array.isArray(into[key]) ? (Array.isArray(value) ? value.map(String) : []).filter(x => x.trim()) : String(value ?? '');
    }
    const named = withCharacters(withNames(fields, { user: c?.userName, char: c?.groupId ? '' : c?.characterName }), await page('lists').catch(() => null));
    if (named.problem) throw new Error(`That can't be applied: ${named.problem}`);
    const neat = protocol.tidy(named.fields), bad = protocol.problem(neat);
    if (bad) throw new Error(`That can't be applied: ${bad.replace(/^proposals\[\d+\]( \([a-z_]+\))?:? /, '')}`);
    withProposal(at, id, x => {
        // (decided while this was looked at)
        if (!open(x)) throw new Error('That proposal was already decided.');
        if (applying) throw new Error('A change is being applied: wait a moment.');
        // A list with other items now: the versions of its items would go to the wrong ones.
        for (const key of Object.keys(x.versions || {})) { const [part] = key.split('#'), [a, b] = part.split('.'), of = o => (b ? o[a]?.[b] : o[a]); if (key.includes('#') && of(neat)?.length !== of(x)?.length) delete x.versions[key]; }
        for (const k of Object.keys(neat)) x[k] = neat[k];
        if (by === 'user') x.edited = true;
        x.state = 'pending';
        x.error = '';
    });
    return { ok: true };
}

let storySeen = null; // the story as the quiet line last saw it (null: look again)
const STORY_FROM = 10;  // messages that fell out before the panel says something
const STORY_AGAIN = 30; // more of them after "Not now"
// ---- Apply all, Undo everything, how long backups are kept ----
// Deletes always need their own click, and so does anything the user's
// message didn't point at.
const DELETE_OPS = new Set(['delete_lorebook_entry', 'delete_messages', 'remove_preset_prompt']);
const leftOut = p => (!open(p) ? 'already decided' : DELETE_OPS.has(p.op) ? 'a delete needs its own click' : p.op === 'save_playbook' ? 'a skill needs its own click (read it first)' : p.op === 'install_plugin' ? 'a plugin needs its own click (look at it first)' : p.op === 'install_extension' ? 'an extension needs its own click (look at it first)' : p.op === 'switch_extension' ? 'switching an extension needs its own click' : p.shown?.alone ? 'this one needs its own click' : p.outside ? 'not part of what you asked' : p.shown?.lasting ? 'it changes messages for good, so it needs its own click' : null);
// What a change touches: two changes to the same thing can't both apply
// (the second would find it changed since its card was shown).
const passage = p => (typeof p.find === 'string' ? `:${p.find}` : '');
function targetKey(p) {
    switch (p.op) {
        // (find and replace: only its own passage)
        case 'edit_card': return `card:${p.avatar}:${p.field}${passage(p)}`;
        case 'edit_lorebook_entry': return `entry:${p.book}:${p.uid}:${p.field}${passage(p)}`;
        case 'delete_lorebook_entry': return `entry:${p.book}:${p.uid}`;
        case 'update_story': return 'story';
        case 'change_look': return 'look';
        case 'install_extension': return `extension:${p.shown?.folder}`;
        case 'install_plugin': return 'plugin';
        case 'switch_extension': return `extension:${p.folder}`;
        case 'change_setting': return `setting:${p.setting}`;
        case 'switch_to': return `switch:${p.shown?.what}`;
        case 'save_connection_profile': return 'profile';
        case 'edit_authors_note': return 'note';
        case 'edit_message': return `message:${p.index}${passage(p)}`;
        case 'edit_persona': return `persona:${p.avatar ?? p.shown?.avatar}${passage(p)}`;
        case 'edit_preset_setting': return `preset:${p.name}:${p.key}`;
        case 'edit_preset_prompt': return `prompt:${p.name}:${p.identifier}${passage(p)}`;
        // (on and off live in the order; each prompt's own switch)
        case 'set_preset_prompt_option': return `option:${p.name}:${p.identifier}:${p.key}`;
        case 'edit_preset_regex': return `regex:${p.name}:${p.regex}`;
        case 'add_preset_prompt': case 'remove_preset_prompt': case 'reorder_preset_prompts': return `order:${p.name}`;
        default: return null;
    }
}
// Applies the given proposals of the open session one at a time (new
// messages last: they move the ones after them); a failure doesn't stop the rest.
async function applyAll(ids) {
    const out = [], seen = new Set(), list = [];
    const where = here();
    for (const id of (Array.isArray(ids) ? ids : []).map(String)) {
        let p = null, why = null;
        try { p = locate(id, where).p; why = leftOut(p); } catch (e) { why = e.message; }
        const key = p && targetKey(p);
        if (!why && key && seen.has(key)) why = 'it changes the same thing as an earlier change: apply it on its own';
        if (key && !why) seen.add(key); // (one that is left out doesn't stand in the way of another)
        if (why) out.push({ id, ok: false, error: why, skipped: true }); else list.push(p);
    }
    // Words replaced everywhere: in an order in which none finds what another puts in.
    const turns = R.inTurn(list.filter(p => p.op === 'replace_in_chat'));
    for (const p of turns.held) { list.splice(list.indexOf(p), 1); out.push({ id: p.id, ok: false, error: `"${p.find}" is also what another change puts in, so this one waits: look at the chat, then apply it on its own.`, skipped: true }); }
    for (const p of turns.list) list.push(...list.splice(list.indexOf(p), 1));
    // New messages last (they move the ones after them), highest anchor first, chains in order.
    const order = [...inOrder(list.filter(p => p.op !== 'add_message')).map(p => p.id), ...applyChat.addOrder(list)];
    for (const id of order) {
        try { out.push({ id, ...(await applyOne(id, where)) }); } catch (e) { out.push({ id, ok: false, error: e.message || String(e) }); }
    }
    prune();
    return out;
}
// When a change was made (its journal entry), for newest-first order.
const madeAt = p => api.changes.get(p.change.journal)?.at || parseInt(String(p.change.journal).split('-')[0], 36) || 0;
// Undoes this session's changes, newest first by when they were made; stops
// at the first one that needs the user's choice (its card shows both
// versions). Changes already waiting for a choice are passed over and counted.
async function undoAll() {
    const where = here();
    const s = readSession(where.sid, where.dir);
    if (!s) throw new Error('No session.');
    const all = s.messages.flatMap(m => m.proposals || []).filter(x => x.change && ['applied', 'failed'].includes(x.state));
    const waiting = all.filter(x => x.conflict).length;
    const ids = all.filter(x => !x.conflict).map((x, i) => [madeAt(x), x.id, i]).sort((a, b) => b[0] - a[0] || b[2] - a[2]).map(x => x[1]);
    const done = [], failed = [];
    for (const id of ids) {
        let r;
        try { r = await undoOne(id, undefined, where); } catch (e) { r = { ok: false, error: e.message || String(e) }; }
        if (r?.conflict) return { undone: done.length, stopped: id, failed, waiting };
        if (r?.ok) done.push(id); else failed.push({ id, error: r?.error || 'Undo failed.' });
    }
    return { undone: done.length, stopped: null, failed, waiting };
}
// ---- one message out, a branch from it, back to it (talk.cjs) ----
let draftSoon = null, draft = null; // what is typed in the box and not sent
let taken = null; // what was taken out last, while the app runs: { sid, dir, before, left: the messages after it }
const marks = s => JSON.stringify(s.messages.map(m => [m.role, m.at]));
// The session and the message that are meant. i: its place in the list, sent: when it was written
function pickMessage(i, sent, sid) {
    const s = currentSession();
    if (!s || (sid != null && s.id !== sid)) throw new Error('This panel showed another session than the one that is open now (a second window?). Look again.');
    if (busy) throw new Error('The co-pilot is still answering.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    if (!Number.isInteger(i) || s.messages[i]?.at !== sent) throw new Error('That message isn\'t there any more.');
    return { s, unit: conversation.unitOf(s.messages, i) };
}
function takeOut(s, next, dir = sessionsDir()) {
    saveSession(next, dir, true);
    taken = { sid: s.id, dir, before: s, left: marks(next) };
    push({ type: 'sessions' });
}
function messageDelete(i, sent, sid = null) {
    const { s, unit: [a, b] } = pickMessage(i, sent, sid), kept = conversation.changesOf(s.messages.slice(a, b)).length;
    takeOut(s, conversation.without(s, a, b));
    return { ok: true, kept };
}
function messageBack(sid = null) {
    const now = currentSession();
    if (busy) throw new Error('The co-pilot is still answering.');
    if (applying) throw new Error('A change is being applied: wait a moment.');
    if (!taken) throw new Error('There is nothing to bring back any more (the app was restarted, or it is back already).');
    if (!now || now.id !== taken.sid || (sid != null && now.id !== sid) || sessionsDir() !== taken.dir) throw new Error('It was taken out of another session: open that one first.');
    if (marks(now) !== taken.left) { taken = null; throw new Error('The conversation went on since: it can\'t be brought back any more.'); }
    saveSession(conversation.bringBack(taken.before, now), taken.dir, true);
    taken = null;
    push({ type: 'sessions' });
    return { ok: true };
}
function messageBranch(i, sent, sid = null) {
    const { s, unit: [, b] } = pickMessage(i, sent, sid);
    // (a text belongs to its session and goes with it: the new one gets its own)
    const text = x => { if (x.kind !== 'text') return x; let t; try { t = texts.read(x.ref.text); } catch { return null; } return { ...x, ref: { ...x.ref, text: texts.save(x.ref.name, t).id } }; }; // (one whose file is gone is left out)
    const n = conversation.branch(s, b, { id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, name: conversation.nameFor(s.name, listSessions().map(x => x.name)), text });
    saveSession(n, sessionsDir(), true);
    setOpen(n.id);
    push({ type: 'sessions' });
    return { ok: true, name: n.name };
}
const sinceThen = (s, b) => conversation.since(s, b, madeAt);
function messageSince(i, sent, sid = null) {
    const { s, unit: [, b] } = pickMessage(i, sent, sid), r = sinceThen(s, b);
    return { messages: r.messages, changes: r.changes.map(p => p.id) };
}
// Changes since then are taken back, the newest first; then the messages go. One that the user changed since is never written
// over: it stays, its card shows both versions, and the messages stay until it is decided. anyway: they go all the same, and
// what stays keeps its Undo.
async function goBack(i, sent, { sid = null, anyway = false } = {}) {
    const { s, unit: [, b] } = pickMessage(i, sent, sid), where = here(), { changes } = sinceThen(s, b), stays = [];
    if (changes.length && !api.sillytavern.info().running) throw new Error('SillyTavern isn\'t running, so nothing can be taken back.');
    let undone = 0, reload = false;
    for (const p of anyway ? [] : changes) {
        let r = null;
        if (!p.conflict) { try { r = await undoOne(p.id, undefined, where); } catch (e) { r = { ok: false, error: e.message || String(e) }; } }
        if (r?.ok && !r.rest) { undone++; reload ||= !!r.reload; } else stays.push({ id: p.id, why: p.conflict || r?.conflict ? 'changed' : r?.error || (r?.rest ? 'Some of its messages were changed since.' : 'It couldn\'t be undone.') });
    }
    if (stays.length) return { ok: false, undone, reload, stays };
    const now = readSession(where.sid, where.dir);
    if (!now || marks(now) !== marks(s)) throw new Error('The conversation changed meanwhile: look again.');
    if (busy) throw new Error('The co-pilot has started to answer meanwhile: the messages stay.');
    takeOut(now, conversation.backTo(now, b), where.dir);
    return { ok: true, undone, reload, kept: anyway ? changes.length : 0 };
}
const RETENTION = { days: 30, keep: 200 };
const retention = () => {
    const r = api.storage.get('retention', {}) || {};
    const n = (v, d, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : d);
    return { days: n(r.days, RETENTION.days, 1, 3650), keep: n(r.keep, RETENTION.keep, 10, 100000) };
};
// Backups older than the days AND beyond the newest count go. Never while
// another change is being recorded; after an apply at most once a minute.
let lastPrune = 0;
function prune({ throttle = false } = {}) {
    if (throttle && Date.now() - lastPrune < 60000) return;
    lastPrune = Date.now();
    try { api.changes.prune(retention()); } catch { /* next time */ }
}
function rejectOne(id) {
    if (applying === id) throw new Error('That proposal is being applied: wait a moment.');
    const { at } = locate(id);
    return withProposal(at, id, x => {
        if (!open(x)) throw new Error('That proposal was already decided.');
        x.state = 'rejected';
        return { ok: true };
    });
}
async function undoOne(id, choice, where = null) {
    return oneAtATime(id, async () => {
        const { at, p } = locate(id, where);
        // (rest: an Undo before this one had to leave messages that had changed)
        if (!p.change || !(['applied', 'failed'].includes(p.state) || (p.state === 'undone' && p.undoRest))) throw new Error('There is nothing to undo for that proposal.');
        const how = { choice: ['mine', 'file', 'keep'].includes(choice) ? choice : undefined };
        storySeen = null;
        const r = p.change.op === 'save_playbook' ? books.undo(p.change, how) : p.change.op === 'install_plugin' ? plugins.undo(p.change, how) : await applier.undoChange(api, p.change, how);
        withProposal(at, id, x => {
            if (r.conflict) { x.conflict = { ...r.conflict, noMine: !!r.noMine }; return; }
            delete x.conflict;
            // Kept as it is now: decided, no Undo any more. Backup gone: it can't be undone.
            if (r.ok && r.how === 'kept') { x.state = 'kept'; x.undoError = ''; } else if (r.ok) { x.state = 'undone'; x.undoError = ''; x.undoNote = r.note || ''; if (r.rest) x.undoRest = r.rest; else delete x.undoRest; } else if (r.gone) { x.state = 'expired'; x.undoError = r.error; } else x.undoError = r.error;
        });
        if (r.moved) followAll(at, id, r.moved, (r.change || p.change)?.target?.chatId);
        if (r.ok && r.reload && r.how !== 'kept') withProposal(at, id, x => { x.reload = true; });
        return r;
    });
}

module.exports = {
    activate(a) {
        api = a;
        plugins = plugged.open(path.join(api.dir, 'user', 'plugins'), {
            state: { get: () => api.storage.get('pluginsOn', {}), set: v => api.storage.set('pluginsOn', v) }, sandbox: api.sandbox || null,
            world: {
                online: () => internetOn() !== false,
                // (from: negative counts from the end)
                chat: async (from = -20, to = null) => { const c = await page('context'), n = c.messageCount || 0, a = Math.max(0, from < 0 ? n + Number(from) : Number(from) || 0), r = n ? await page('chatMessages', { from: a, to: Math.min(n - 1, to ?? n - 1, a + 499) }) : { total: 0, messages: [] }; return { character: c.characterName || '', total: n, messages: r.messages.map(m => ({ index: m.index, name: m.name, isUser: m.isUser, hidden: !!m.isSystem, text: m.text })) }; },
                card: async avatar => { const a = avatar || (await page('context')).characterAvatar; if (!a) throw new Error('No character is open.'); return page('character', { avatar: String(a) }); },
                preset: async name => page('preset', { name: name ? String(name) : '' }), lorebook: async name => page('lorebook', { name: String(name ?? '') }),
            },
        });
        // Skills that came with a plugin that is on.
        const fromPlugins = () => plugins.active().flatMap(p => Object.keys(p.files).filter(f => /^skills\/[^/]+\/SKILL\.md$/.test(f)).map(f => { const x = playbooks.parse(p.files[f]), at = f.slice(0, -8); if (!x) return null; const files = Object.keys(p.files).filter(g => g.startsWith(at) && g !== f); return { ...x, text: ctx.fence(x.text), plugin: p.name, read: q => p.files[at + q], ...(files.length ? { files: files.map(g => ({ path: g.slice(at.length), chars: p.files[g].length })) } : {}) }; })).filter(Boolean);
        books = playbooks.open(path.join(api.dir, 'user', 'playbooks'), { more: fromPlugins });
        texts = textFiles.open(() => path.join(api.dir, 'user', 'texts'));
        ctx.useTexts(texts);
        mem = memory.open(path.join(api.dir, 'user', 'memory.json'), { sizes: () => memory.sizesOf(api.storage.get('memorySize', 'normal')) });
        count = ctx.counter(page);
        // SillyTavern was moved by the app: what belongs to its folder follows. (Moves
        // from when this add-on was off are done at the next start, each one once.)
        const done = api.storage.get('movesDone', 0);
        for (const m of api.sillytavern.moves?.() || []) if (m.at > done) followMove(m);
        api.storage.set('movesDone', Date.now());
        api.on('install-moved', m => { followMove(m); api.storage.set('movesDone', Date.now()); push({ type: 'state' }); });
        // The app waits a moment for a change that is being written.
        api.on('quit', () => { if (draft !== null) { clearTimeout(draftSoon); try { api.storage.set('draft', draft); } catch { /* not kept */ } } return working; });
        prune();
        const h = (name, fn) => api.sidepanel.handle(name, fn);
        h('state', tab => state(tab));
        // (the colors of SillyTavern's theme; an app before 1.9.3 doesn't know them)
        h('theme', () => page('theme').catch(() => null));
        h('profiles', async () => {
            let r;
            try { r = await api.sillytavern.page('profiles'); } catch (e) { return { available: false, profiles: [], selected: null, error: e.message, own: ownShown(), profileId: perFolder('profile') }; }
            // (a chosen one that isn't in the list stays chosen: SillyTavern may still be loading, and nothing may go elsewhere)
            const chosen = perFolder('profile');
            return { ...r, error: '', own: ownShown(), profileId: chosen, missing: !!chosen && !r.profiles.some(p => p.id === chosen) && !ownList().find(chosen) };
        });
        // Connections of its own. A pasted key goes straight to SillyTavern's key store: it is never kept or written down here.
        const ownShown = () => ownList().all().map(({ facts, made, ...c }) => ({ ...c, facts: facts?.[c.model] || {}, sizes: owned.sizes({ ...c, facts }), auto: owned.sizes({ ...c, facts, models: {} }) }));
        h('ownForm', async () => ({ services: Object.entries(owned.SERVICES).map(([id, s]) => ({ id, name: s.name, key: s.key, address: !!s.address, regions: s.regions || null })), keys: await ownPage('keys', { keys: Object.values(owned.SERVICES).map(s => s.key) }) }));
        h('ownModels', async id => {
            const c = ownList().find(id); if (!c) throw new Error('That connection isn\'t there any more.');
            const { select, fixed } = owned.SERVICES[c.source], r = await ownPage('models', { ...owned.requestOf(c), select, fixed: !!fixed });
            ownList().learn(id, r.models); return r;
        });
        h('ownSave', async x => {
            const s = owned.SERVICES[x?.source]; if (!s) throw new Error('Pick a service.');
            if (s.address) owned.address(x.url); // (before the key is saved)
            const typed = String(x.keyValue || '').trim(), spec = { ...x }; delete spec.keyValue;
            if (typed) spec.secretId = spec.madeKey = (await ownPage('keySave', { key: s.key, value: typed, label: `Co-pilot${x.name ? `: ${String(x.name).slice(0, 40)}` : ''}` })).id;
            const c = ownList().save(spec);
            setPerFolder('profile', c.id);
            return { id: c.id, own: ownShown() };
        });
        h('ownRemove', async id => {
            const list = ownList(), c = list.remove(id); let kept = '';
            if (perFolder('profile') === id) setPerFolder('profile', null);
            // (a key that was pasted here goes too, unless something else uses it)
            for (const k of c?.made || []) if (!list.all().some(o => o.secretId === k.id)) kept = (await ownPage('keyDelete', k).catch(e => ({ kept: e.message }))).kept || kept;
            return { own: ownShown(), kept };
        });
        h('ownPick', (id, model, facts) => { ownList().pick(id, model, facts); return ownShown(); });
        h('ownStar', (id, model, on) => { ownList().star(id, model, !!on); return ownShown(); });
        h('ownTune', (id, model, x) => { ownList().tune(id, model, x || {}); return ownShown(); });
        h('setProfile', id => { setPerFolder('profile', id ? String(id) : null); return true; });
        // Options: steady settings and the kind of instructions per profile, the
        // setup snapshot for all. auto: what "Automatic" picks now.
        const options = async () => {
            const profile = await profileInfo();
            return { steady: perProfile('steadyOff', false) !== true, stream: perProfile('streamOff', false) !== true, tools: callsOn(profile), toolsWhy: toolsWhy(profile), tier: perProfile('tier', null) || 'auto', auto: prompt.tierFor(profile, { guided: !!currentSession()?.guided }), inventory: inventoryOn(), internet: internetOn(), hasInternet: !!api.web, keepGoing: keepsGoing(), autoApply: autoApply(), compactAt: compactAt(), autoPlaybook: autoBooks(), memory: memoryOn(), storyLine: api.storage.get('storyLine', true) !== false };
        };
        h('options', options);
        h('draft', () => draft ?? api.storage.get('draft', ''));
        h('draftSet', t => { draft = String(t ?? '').slice(0, 200000); clearTimeout(draftSoon); draftSoon = setTimeout(() => { try { api.storage.set('draft', draft); } catch { /* kept while the app runs */ } }, 1000); draftSoon.unref?.(); return true; });
        h('setOption', async (key, value) => {
            if (key === 'steady') setPerProfile('steadyOff', !value);
            else if (key === 'stream') setPerProfile('streamOff', !value);
            // (switched on again: a connection that refused them is asked once more)
            else if (key === 'tools') { setPerProfile('toolsOn', !!value); refuses(value ? 'noTools' : 'betterTools', await profileInfo(), false); }
            else if (key === 'tier') setPerProfile('tier', prompt.TIERS.includes(value) ? value : null);
            else if (key === 'inventory') api.storage.set('inventory', !!value);
            else if (key === 'internet') { api.storage.set('internet', !!value); if (busy?.asks?.kind !== 'reply') busy?.asks?.done(!!value); }
            else if (key === 'keepGoing') api.storage.set('keepGoing', !!value);
            else if (key === 'compactAt') { if (!budget.ATS.includes(Number(value))) throw new Error('Unknown option.'); api.storage.set('compactAt', Number(value)); view.key = ''; }
            else if (key === 'autoApply') api.storage.set('autoApply', !!value);
            else if (key === 'autoPlaybook') api.storage.set('autoPlaybook', !!value);
            else if (key === 'memorySize') { api.storage.set('memorySize', memory.SIZES[value] ? value : Number(value) > 0 ? Number(value) : 'normal'); const s = currentSession(); if (s?.memory) { delete s.memory; saveSession(s); } view.key = ''; }
            else if (key === 'memorySave') api.storage.set('memorySave', String(value));
            else if (key === 'memory') api.storage.set('memory', !!value);
            else if (key === 'storyLine') api.storage.set('storyLine', !!value);
            else throw new Error('Unknown option.');
            return options();
        });
        // Read the setup again with the next message.
        h('setupRefresh', () => { const s = currentSession(); if (s?.setup) { delete s.setup; saveSession(s); } view.key = ''; return true; });
        h('sessionNew', async tab => { await newSession(); push({ type: 'sessions' }); return state(tab); });
        h('context', () => contextView());
        h('contextToggle', (id, on) => changeContext(list => list.map(i => (i.id === id ? { ...i, on: !!on } : i))));
        h('contextRemove', id => changeContext(list => { for (const i of list) if (i.id === id) dropText(i); return list.filter(i => i.id !== id); }));
        h('contextAdd', async spec => {
            let item = await ctx.itemFrom(page, { ...spec, taken: (currentSession()?.context || []).filter(i => i.kind === 'text').map(i => i.ref.name) });
            // (a number typed here counts, not the last one)
            const { ref, label } = item;
            item = { ...withPick({ ...item, ref: { ...ref } }), ref, label };
            if (item.kind === 'messages') item.label = ctx.relabel(item);
            // The same item twice would be sent twice.
            if ((currentSession()?.context || []).some(i => i.kind === item.kind && JSON.stringify(i.ref) === JSON.stringify(item.ref))) throw new Error('That is in the list already.');
            changeContext(list => [...list, item]);
            return item;
        });
        // The parts of one item, and what is picked of them.
        const itemOf = id => { const i = (currentSession()?.context || []).find(x => x.id === id); if (!i) throw new Error('That isn\'t in the list any more.'); return i; };
        h('contextParts', async id => ctx.look(page, itemOf(id), count, { ...await page('context').catch(() => null), look: mayLook() }));
        h('contextPick', (id, change) => {
            const i = itemOf(id), next = { ...i, ref: { ...i.ref } }, x = change && typeof change === 'object' ? change : {};
            if (i.kind === 'messages' && x.last != null) {
                if (i.ref?.last == null) throw new Error('These are messages from one number to another.');
                next.ref.last = ctx.lastOf(x.last, 1);
            } else { const pick = ctx.changePick(i.kind, i.pick, x); if (pick) next.pick = pick; else delete next.pick; }
            if (i.kind === 'messages') next.label = ctx.relabel(next);
            changeContext(list => list.map(y => (y.id === id ? next : y)));
            keepPick(next);
            return true;
        });
        h('contextLook', on => { api.storage.set('lookLeft', !!on); view.key = ''; return true; });
        h('contextChoices', kind => ctx.choices(page, String(kind)));
        // The exact messages the next request would send (with the text being written).
        // Messages that fell out of the context and stand in no story: the panel
        // asks now and then (nothing goes to an AI, and nothing is read twice
        // for the same reply).
        let lostSeen = null;
        storySeen = null;
        h('storyCheck', async () => {
            if (api.storage.get('storyLine', true) === false || busy || applying || !api.sillytavern.info().running) return null;
            lostSeen = await sent.known(page, lostSeen);
            if (!lostSeen || lostSeen.lost.length < STORY_FROM) return null;
            const quiet = (api.storage.get('storyQuiet', {}) || {})[lostSeen.chatId];
            if (Number.isInteger(quiet) && lostSeen.lost.at(-1) < quiet + STORY_AGAIN) return null;
            // (the whole chat and its lorebook are read: once per reply, and after a change)
            if (storySeen?.of !== lostSeen) { const st = await story.storyOf(api), b = story.base(st); storySeen = { of: lostSeen, chatId: st.chatId, covered: st.off ? -1 : b.covered, entry: !!st.entry }; }
            const st = storySeen;
            if (st.chatId !== lostSeen.chatId) return null;
            const open = lostSeen.lost.filter(i => i > st.covered);
            if (open.length < STORY_FROM) return null;
            return { chatId: st.chatId, from: open[0], to: open.at(-1), has: st.entry };
        });
        h('storyQuiet', (chatId, to) => {
            const all = Object.entries({ ...(api.storage.get('storyQuiet', {}) || {}), [String(chatId)]: Number(to) || 0 }).slice(-300);
            api.storage.set('storyQuiet', Object.fromEntries(all));
            return true;
        });
        h('sentView', async (index, chatId = null) => sent.view(await sent.gather(page, Number.isInteger(index) ? index : null, { chatId })));
        h('preview', async (text, opts = {}) => {
            const s = currentSession(), t = String(text || '').trim() || null;
            return s ? requestFor(s, t, { playbooks: t ? booksFor(s, t, { playbook: opts?.playbook !== false }) : [] }) : [];
        });
        // ---- playbooks ----
        h('playbooks', () => books.list());
        // The one a message being typed would get (null: none, or an unknown "/name").
        h('playbookFor', async text => {
            let list = [];
            try { list = booksFor(currentSession(), String(text || '')); } catch { /* an unknown one */ }
            if (!list.length) return null;
            const sizes = await count(list.map(p => (books.get(p.name) ? playbooks.block(books.get(p.name)) : ''))).catch(() => []);
            return { ...list[0], ...(list.length > 1 ? { title: list.map(p => p.title).join(', ') } : {}), tokens: sizes.reduce((n, x) => n + x, 0) };
        });
        h('playbooksBroken', () => books.broken());
        // was: the name it had before (renaming keeps one file).
        h('playbookSave', (p, was = null) => {
            const name = String(p?.name ?? '');
            const there = books.get(name);
            if (there?.own && name !== was) throw new Error(`There is a skill "${name}" already.`);
            const saved = books.save({ name, title: p?.title, description: p?.description, triggers: Array.isArray(p?.triggers) ? p.triggers.map(String) : [], text: p?.text, extra: was ? books.get(was)?.extra : undefined, files: was && was !== name ? Object.fromEntries((books.get(was)?.files || []).map(f => [f.path, books.readFile(was, f.path)])) : undefined });
            if (was && was !== name && books.get(was)?.own) books.remove(was);
            return saved;
        });
        h('playbookFile', (name, f) => books.readFile(String(name), String(f)));
        // Skills from elsewhere: looked at first (found), added with a second click. from: { github } | { zip: base64 } | { files: [{ path, text }] }
        let found = null;
        h('skillsFind', async from => {
            found = null;
            const got = from?.github ? await skills.download(String(from.github).trim()) : from?.zip ? skills.unzip(Buffer.from(String(from.zip), 'base64')) : skills.fromList(from?.files), list = [];
            // (a plugin's own skills go with it)
            const whole = plugged.find(got.files), inside = p => whole.some(w => (w.dir ? p.startsWith(`${w.dir}/`) : true));
            for (const w of whole) { const c = plugged.check(w.files), now = c.plugin && plugins.get(c.plugin.name); list.push({ plugin: c.problem ? null : w.files, show: { kind: 'plugin', dir: w.dir || '(top)', name: c.plugin?.name || '', title: c.plugin?.title || '', description: c.plugin?.description || '', text: '', files: Object.entries(w.files).map(([path, t]) => ({ path, chars: t.length, text: t.slice(0, 60000) })), problem: c.problem || '', there: now ? 'own' : '', ...(c.plugin ? plugged.says(c.plugin) : {}), tools: c.plugin?.tools || [], hash: plugged.hashOf(w.files) } }); }
            for (const x of skills.find(got.files).filter(x => !inside(x.dir ? `${x.dir}/` : ''))) {
                const p = playbooks.parse(x.source);
                // (our own block names in it would end its block: made harmless, as in a card)
                const item = p && { ...p, text: ctx.fence(p.text), description: ctx.fence(p.description).slice(0, 1024), files: x.files };
                const bad = item ? playbooks.problem(item) || playbooks.problemFiles(item.files) : 'Its SKILL.md has no lines between --- at the top with a name.', now = item && books.get(item.name);
                list.push({ dir: x.dir, item, show: { dir: x.dir || '(top)', name: item?.name || '', description: item?.description || '', text: item?.text || '', files: Object.entries(x.files).map(([path, t]) => ({ path, chars: t.length, text: t.slice(0, 20000) })), problem: bad || '', there: now ? (now.own ? 'own' : 'builtin') : '' } });
            }
            if (!list.length) throw new Error('There is no skill (SKILL.md) and no plugin (plugin.json) in it.');
            found = list;
            return { from: got.from || '', skipped: got.skipped, list: list.map(x => x.show) };
        });
        h('skillsAdd', names => {
            const wanted = new Set((Array.isArray(names) ? names : []).map(String)), done = [];
            for (const x of found || []) if (x.plugin && wanted.has(`plugin:${x.show.name}`)) { const p = plugins.write(x.plugin); plugins.turn(p.name, true, x.show.hash); done.push(p.name); }
            for (const x of found || []) if (x.item && !x.show.problem && wanted.has(x.item.name)) { books.save(x.item); done.push(x.item.name); }
            if (!done.length) throw new Error('Look for it again: there is nothing to add now.');
            return done;
        });
        // ---- all of it in one file, and back ----
        h('keepsSave', async () => {
            const own = books.list().filter(p => p.own && !p.plugin), day = new Date().toISOString().slice(0, 10);
            const all = { what: 'SillyTavern Desktop Co-pilot', v: 1, at: new Date().toISOString(), memory: mem.whole(), memorySize: api.storage.get('memorySize', 'normal'), memorySave: savesHow(), skills: own.map(({ name, title, description, triggers, text, extra, files }) => ({ name, title, description, triggers, text, extra, files: Object.fromEntries((files || []).map(f => [f.path, books.readFile(name, f.path)])) })), plugins: plugins.list().filter(p => !p.problem).map(p => p.files) };
            return api.files.save({ name: `copilot-memory-skills-plugins-${day}.json`, text: JSON.stringify(all, null, 1) });
        });
        const keepsIn = text => { let o; try { o = JSON.parse(String(text)); } catch { o = null; } if (o?.what !== 'SillyTavern Desktop Co-pilot' || !o.memory) throw new Error('That isn\'t a backup of the co-pilot.'); return { ...o, skills: Array.isArray(o.skills) ? o.skills : [], plugins: Array.isArray(o.plugins) ? o.plugins : [] }; };
        h('keepsLook', text => { const o = keepsIn(text), m = o.memory, n = l => (Array.isArray(l) ? l.length : 0); return { at: o.at || '', notes: n(m.user) + Object.values(m.setup || {}).reduce((k, l) => k + n(l), 0) + Object.values(m.cards || {}).flatMap(f => Object.values(f || {})).reduce((k, c) => k + n(c?.lines), 0), rules: n(m.ruleList) + (m.rules ? 1 : 0), skills: o.skills.length, plugins: o.plugins.length }; });
        // Memory and rules are replaced, skills and plugins of the same name too, others stay. Plugins come back switched off.
        h('keepsLoad', text => {
            const o = keepsIn(text), failed = []; mem.replace(o.memory);
            api.storage.set('memorySize', memory.SIZES[o.memorySize] || Number(o.memorySize) > 0 ? o.memorySize : 'normal'); api.storage.set('memorySave', ['ask', 'asked'].includes(o.memorySave) ? o.memorySave : 'auto');
            for (const x of o.skills) { try { books.save({ ...x, name: String(x?.name ?? '') }); } catch (e) { failed.push(`${x?.name}: ${e.message}`); } }
            for (const f of o.plugins) { try { const c = plugged.check(f); if (c.problem) throw new Error(c.problem); const there = plugins.get(c.plugin.name); if (there?.hash === plugged.hashOf(f)) continue; plugins.turn(plugins.write(f).name, false); } catch (e) { failed.push(e.message); } }
            view.key = ''; return { failed };
        });
        // ---- plugins ----
        const pluginShown = p => ({ name: p.name, title: p.title, description: p.description, version: p.version, author: p.author, tools: p.tools, on: p.on, changed: p.changed, problem: p.problem, hash: p.hash, ...plugged.says(p), skills: Object.keys(p.files).filter(f => /^skills\/[^/]+\/SKILL\.md$/.test(f)).map(f => f.split('/')[1]), rules: !!p.files['rules.md'], files: Object.entries(p.files).map(([path, t]) => ({ path, chars: t?.length || 0, text: (t || '').slice(0, 60000) })), log: plugins.log(p.name) });
        h('plugins', () => ({ can: !!api.sandbox, dir: plugins.dir, list: plugins.list().map(pluginShown) }));
        h('pluginTurn', (name, on, hash) => { plugins.turn(String(name), !!on, hash ? String(hash) : null); view.key = ''; return true; });
        h('pluginRemove', name => { plugins.remove(String(name)); view.key = ''; return true; });
        h('pluginSave', async name => { const p = plugins.get(String(name)); if (!p) throw new Error('There is no such plugin.'); return api.files.saveFolder({ name: p.name, files: p.files }); });
        h('playbookDelete', name => books.remove(String(name)));
        // ---- memory and house rules ----
        h('memory', () => memoryView());
        h('rulesSave', text => mem.setRules(text));
        h('ruleSave', r => mem.saveRule(r));
        h('ruleRemove', id => mem.removeRule(String(id)));
        h('memoryMark', (id, x) => mem.mark(String(id), hashOf(folder()), x || {}));
        h('memoryAdd', w => (!memoryOn() ? { ok: false, error: 'memory is switched off' } : mem.add({ about: ['setup', 'card'].includes(w?.about) ? w.about : 'user', folder: hashOf(folder()), avatar: String(w?.avatar ?? ''), name: String(w?.name ?? '') }, w?.text, { by: 'user', hand: true })));
        h('memoryEdit', (id, text, more) => mem.change(String(id), text, hashOf(folder()), { by: 'user', hand: true, more: more === undefined ? undefined : String(more ?? '') }));
        h('memoryForget', id => mem.forget(String(id), hashOf(folder()), { hand: true }));
        h('memoryTidy', () => memoryTidy());
        h('memoryTidyApply', changes => mem.tidy(changes, hashOf(folder())));
        h('memoryTidyUndo', () => mem.untidy());
        h('setPrivate', on => { const s = currentSession(); if (!s) throw new Error('No session.'); s.private = !!on; saveSession(s); return true; });
        // The lines under a reply.
        h('rememberSave', key => lineSave(String(key)));
        h('rememberDismiss', key => lineDismiss(String(key)));
        h('rememberUndo', key => lineUndo(String(key)));
        h('rememberForgetLike', key => lineForgetLike(String(key)));
        h('rememberEdit', (key, text) => lineEdit(String(key), String(text ?? '')));
        h('sessionOpen', (id, tab) => {
            if (readSession(id)) { setOpen(id); push({ type: 'sessions' }); return state(tab); }
            const file = path.join(sessionsDir(), `${id}.json`);
            if (!SESSION_ID.test(String(id)) || !fs.existsSync(file)) return state(tab);
            fs.renameSync(file, `${file}.damaged`);
            indexPut(sessionsDir(), { id }, true);
            push({ type: 'sessions' });
            throw new Error(`That session's file is damaged and can't be opened. It was taken off the list and kept as ${id}.json.damaged in the add-on's folder.`);
        });
        h('sessionRename', (id, name, tab) => {
            const s = readSession(id);
            const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
            if (s && n) { s.name = n; saveSession(s); push({ type: 'sessions' }); }
            return state(tab);
        });
        h('sessionDelete', (id, tab) => {
            if (busy?.sessionId === id) throw new Error('Stop the reply first.');
            if (applying && applyingIn === id) throw new Error('A change from this session is being applied: wait a moment.');
            if (SESSION_ID.test(String(id))) {
                for (const i of readSession(id)?.context || []) dropText(i);
                fs.rmSync(path.join(sessionsDir(), `${id}.json`), { force: true });
                indexPut(sessionsDir(), { id }, true);
            }
            if (perFolder('openSession') === id) setOpen(null);
            push({ type: 'sessions' });
            return state(tab);
        });
        h('send', (text, opts = {}) => send(text, { playbook: opts?.playbook !== false, sid: opts?.sid ?? null }));
        h('carryOn', (opts = {}) => carryOn({ at: opts?.at ?? null, sid: opts?.sid ?? null }));
        h('again', (text = null, opts = {}) => again(text, { at: opts?.at ?? null, playbook: opts?.playbook !== false, sid: opts?.sid ?? null }));
        h('goOn', (sid = null) => send('Go on.', { sid }));
        h('stepsDismiss', () => { const s = currentSession(); if (s?.steps) { delete s.steps; saveSession(s); } return true; });
        h('compact', (sid = null, wish = '') => compact(sid, wish));
        // What the older part of the session is sent as.
        h('record', async () => { const s = currentSession(); return s ? recordOf(s, undefined, recordSize((await profileInfo()).maxContext))[0]?.content || '' : ''; });
        h('setAskOnly', on => { const s = currentSession(); if (!s) throw new Error('No session.'); s.askOnly = !!on; saveSession(s); return true; });
        h('sessionSearch', q => searchSessions(q));
        h('proposalEdit', (id, part, value) => editProposal(String(id), part && typeof part === 'object' ? part : { [String(part)]: value }));
        h('proposalAgain', (id, part, n, wish) => anotherVersion(String(id), String(part), Number.isInteger(n) ? n : null, wish));
        h('proposalVersion', (id, part, n, to) => pickVersion(String(id), String(part), Number.isInteger(n) ? n : null, Number(to)));
        h('proposalParts', id => oneMore.partsOf(locate(String(id)).p).map(({ part, n, label }) => ({ part, n, label })));
        h('proposalSkip', (id, indexes) => skipMessages(String(id), indexes));
        // (what the user decides here may let the co-pilot go on)
        const then = fn => async (...a) => { const sid = currentSession()?.id, r = await fn(...a); goOnAfter(sid); return r; };
        h('apply', then((id, how) => applyOne(String(id), null, String(how || ''))));
        h('applyAll', then(ids => applyAll(ids)));
        h('undoAll', () => undoAll());
        h('messageDelete', (i, at, sid) => messageDelete(i, at, sid ?? null));
        h('messageBack', sid => messageBack(sid ?? null));
        h('messageBranch', (i, at, sid) => messageBranch(i, at, sid ?? null));
        h('messageSince', (i, at, sid) => messageSince(i, at, sid ?? null));
        h('goBack', (i, at, o = {}) => goBack(i, at, { sid: o?.sid ?? null, anyway: o?.anyway === true }));
        h('backups', () => ({ ...retention(), size: api.changes.size() }));
        h('retentionSet', (days, keep) => {
            if (applying) throw new Error('A change is being applied: try again in a moment.');
            const r = { days: Math.floor(Number(days)), keep: Math.floor(Number(keep)) };
            if (!(r.days >= 1 && r.days <= 3650) || !(r.keep >= 10 && r.keep <= 100000)) throw new Error('Keep backups 1 to 3650 days, and at least the last 10 changes.');
            api.storage.set('retention', r);
            prune();
            return { ...retention(), size: api.changes.size() };
        });
        h('reject', then(async id => { if (trying === String(id)) await tryLook(null, false).catch(() => {}); return rejectOne(String(id)); }));
        h('buildPicture', id => pictures.get(String(id)) || null);
        // The extension of a card in the test SillyTavern's own window, to try it by hand
        h('buildOpen', async id => { const { p } = locate(String(id)); if (p.op !== 'install_extension' || !p.shown?.files) throw new Error('That isn\'t an extension.'); if (busy?.what === 'try') throw new Error('The co-pilot is trying something in it: wait a moment.'); await api.bench.start(); await api.bench.trial(p.shown.folder, p.shown.files); api.bench.show(); return { ok: true }; });
        h('buildReload', async id => { const { at } = locate(String(id)); const r = await reloadPage(); if (!r.ok) return r; withProposal(at, String(id), x => { delete x.reload; }); return { ok: true }; });
        h('lookTry', async (id, on) => { const { p } = locate(String(id)); if (p.op !== 'change_look' || !p.shown?.values) throw new Error('That isn\'t a look.'); return tryLook(p, on !== false); });
        h('undo', (id, choice) => undoOne(String(id), choice));
        // A click on one of the co-pilot's choices: sent as the user's answer to that question.
        h('answer', (question, choice, sid = null) => send(protocol.answerText(question, choice), { choice, sid }));
        // Stop only the reply of the session it was pressed in.
        h('stop', sessionId => { if (busy && (sessionId == null || busy.sessionId === sessionId)) busy.ctl.abort(); return true; });
        // The test SillyTavern (the app's bench.js). An older app has none.
        // The page "My creations"
        h('allowTest', yes => { if (busy?.asks?.kind === 'reply') busy.asks.done(yes === true); return true; });
        h('made', async () => { const m = await ownMade().catch(() => ({ looks: [], extensions: [] })), s = pack.partsOf(currentSession()?.messages); return { old: !api.files, by: api.storage.get('madeBy', ''), looks: m.looks.map(l => l.name), extensions: m.extensions.map(x => ({ name: x.name, folder: x.folder })), session: { look: s.look?.name || '', extensions: s.extensions.map(x => x.folder) }, installed: packages().map(({ id, name, by, at, parts }) => ({ id, name, by, at, parts })) }; });
        h('madeSave', o => saveMade(o || {}));
        h('madeOpen', async text => { opened = null; const r = await pack.read(api, text); if (r.problem) throw new Error(r.problem); opened = r.pack; return pack.review(api, opened); });
        h('madeTry', async () => { if (!opened) throw new Error('Open a file first.'); await benchFree(); const r = await pack.tryAll(api, opened); return { ok: r.ok, errors: r.errors, text: r.text.split('\n\nThe page now:')[0], picture: r.picture }; });
        h('madeShow', async () => { api.bench.show(); return { ok: true }; });
        h('madeInstall', async () => {
            if (!opened) throw new Error('Open a file first.'); const r = await pack.install(api, opened); if (!r.ok) return r;
            if (r.entry.changes.length) savePackages([...packages(), { ...r.entry, id: crypto.randomBytes(5).toString('hex'), st: hashOf(folder()) }]);
            const look = r.entry.changes.find(c => c.op === 'change_look')?.target?.name; if (look) api.storage.set('keptLooks', [...new Set([...keptLooks(), look])]); opened = null; return { ok: true, reload: r.reload, nothing: !r.entry.changes.length };
        });
        h('madeTakeOut', async (id, sure) => {
            const list = packages(), x = list.find(y => y.id === id); if (!x) throw new Error('That isn\'t there any more.'); const r = await pack.takeOut(api, x, { sure: sure === true }); if (r.changed) return r;
            savePackages(r.ok ? list.filter(y => y !== x) : list.map(y => (y === x ? { ...x, changes: r.left } : y))); return r;
        });
        h('madeForget', id => { savePackages(packages().filter(y => y.id !== id)); return { ok: true }; });
        // The page "Check my extensions"
        h('repair', async () => { const r = lastCheck(), now = api.bench?.round ? (await repair.installed(api).catch(() => ({ list: [] }))).list : []; return { old: !api.bench?.round, running: checking?.step || null, count: now.filter(x => x.on).length, result: r && { ...r, list: r.list.filter(x => now.some(y => y.folder === x.folder)).map(x => ({ ...x, on: now.find(y => y.folder === x.folder).on })) } }; });
        h('repairRun', async o => { await checkUp({ mine: o?.mine !== false }); return { ok: true }; });
        h('repairStop', () => { checking?.ctl.abort(); return { ok: true }; });
        h('repairSwitch', async (f, on) => { const r = await repair.turn(api, String(f), on === true); push({ type: 'repair' }); return r; });
        h('repairReload', () => reloadPage());
        h('bench', () => (api.bench ? { info: api.bench.info(), errors: api.bench.errors().slice(-40).reverse() } : { info: { state: 'stopped', old: true }, errors: [] }));
        h('benchPicture', () => api.bench.picture({ width: 760 }));
        h('benchDo', what => { if (!['start', 'stop', 'show', 'reset', 'remove'].includes(what)) throw new Error('Unknown.'); return api.bench[what](); });
        if (api.bench) api.on('bench-changed', () => push({ type: 'bench' }));
        for (const ev of ['server-started', 'server-stopped', 'profile-switched']) api.on(ev, () => { version = null; push({ type: 'state' }); });
    },
    // (an update, or turning it off: a change that is being written is waited for)
    deactivate() { busy?.ctl.abort(); tidying?.abort(); return working; },
};
