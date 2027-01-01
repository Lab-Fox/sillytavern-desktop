// Chat: a plain chat with an AI in the launcher. The answers are made here, not in the page: they go on when another page of the
// launcher is shown. The page (page/) gets texts and names, never a key.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tr, use } = require('./words.cjs');
const services = require('./services.cjs');
const makeKeys = require('./keys.cjs');
const talk = require('./talk.cjs');
const chatFiles = require('./chats.cjs');
const tree = require('./tree.cjs');
const { compose, joiner } = require('./send.cjs');
const webSearch = require('./web.cjs');
const asText = require('./astext.cjs');

const UNDO_MS = 60000, SAVE_MS = 3000, PIECE_MS = 40, MOST_FILES = 20;
let quitNow = () => {};

function activate(api, { electron = require('electron'), fetch = (...a) => electron.net.fetch(...a) } = {}) {
    const userDir = path.join(api.dir, 'user');
    fs.mkdirSync(userDir, { recursive: true });
    // (the app shows this before it removes the add-on)
    fs.writeFileSync(path.join(userDir, 'before-removal.txt'), tr('All chats you wrote in it are deleted too.'));
    const keys = makeKeys(electron.safeStorage);
    const conns = services.open({ get: () => api.storage.get('connections', []), set: l => api.storage.set('connections', l) });
    const chats = chatFiles.open(userDir, { broken: f => api.log(`A chat file can't be read and was left as it is: ${f}`) });
    const files = require('./files.cjs').open(userDir);
    const running = new Map(); // chat id → { ctl, chat, message, ... }
    const undo = new Map();    // deleted chat id → timer
    const send = m => api.launcherPage.send(m);
    const id = () => crypto.randomBytes(5).toString('hex');
    const S = c => services.SERVICES[c.source];

    // ---- AI apps on this PC ----
    // The launcher's own, and two that many people have beside it, when they answer at their usual address.
    const BESIDE = [['ollama', 'Ollama', 'http://127.0.0.1:11434/v1'], ['lmstudio', 'LM Studio', 'http://127.0.0.1:1234/v1']];
    let apps = new Map(), beside = [];
    function seeApps() {
        apps = new Map([...beside, ...(api.aiApps?.running() || [])].map(a => [a.id, a]));
        for (const a of apps.values()) conns.ofApp(a.id, a.name);
    }
    async function lookBeside() {
        beside = (await Promise.all(BESIDE.map(async ([i, name, url]) => { try { const r = await fetch(`${url}/models`, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(600) }), j = await r.json(); return r.ok && Array.isArray(j?.data) ? { id: i, name, url, key: '', context: 0 } : null; } catch { return null; } }))).filter(Boolean);
    }
    const off = c => !!c.app && !apps.has(c.app);

    // ---- connections ----
    const shown = c => ({ id: c.id, source: c.source, service: S(c).name, name: c.name, url: c.url, region: c.region, model: c.model || '', stars: c.stars || [], recent: c.recent || [], facts: c.facts || {}, app: !!c.app, off: off(c), key: c.key?.st ? { st: c.key.st.id } : c.key ? { end: c.key.end || '' } : null });
    const current = () => conns.find(api.storage.get('connection')) || conns.all().find(c => !off(c)) || null;
    const connState = () => ({ list: conns.all().filter(c => !off(c) || c.id === current()?.id).map(shown), id: current()?.id || null });
    const ready = () => { const c = current(); if (!c) throw new Error(tr('Make a connection first.')); if (!c.model) throw new Error(tr('Pick a model first.')); return c; };
    const way = c => {
        if (c.app) { const a = apps.get(c.app); if (!a) throw new Error(tr('{name} isn\'t running. Start it, or pick another model.', { name: c.name })); return { fetch, base: a.url, key: a.key, service: S(c) }; }
        return { fetch, base: services.baseOf(c), key: keys.open(c.key, S(c).st), service: S(c) };
    };

    // ---- answers ----
    // (only what was sent: the next piece goes on from there)
    const state = r => ({ id: r.message.id, text: r.message.text.slice(0, r.sent.text), think: (r.message.think || '').slice(0, r.sent.think), started: r.started, step: r.step || '', thinkMs: r.message.thinkMs || 0, model: r.message.model, from: r.message.from || null });
    const free = i => { if (running.has(i)) throw new Error(tr('Wait for the answer, or stop it.')); };
    const shownMessage = (chat, m) => { const v = tree.versions(chat, m); return v ? { ...m, v } : m; };
    // What is sent for the messages up to this one. It says what doesn't work before anything is changed.
    const roomOf = c => apps.get(c.app)?.context || c.facts?.[c.model]?.context || 0;
    const webRoom = c => { const n = roomOf(c); return n ? Math.min(8000, Math.floor(n / 4)) : 8000; }; // tokens
    function prepare(chat, list, c, more) {
        const facts = c.facts?.[c.model] || {}, web = !more && list.findLast(m => m.role === 'user')?.web, one = chat ? chat.instructions : api.storage.get('newInstructions', '');
        const was = [...list, ...(more ? [more] : [])].filter(m => m.role === 'assistant').at(-1)?.from;
        way(c); if (web && !api.web) throw new Error(tr('This version of the app can\'t search the web.'));
        return compose({ reserve: web ? webRoom(c) : 0, list: more ? [...list, more] : list, instructions: [api.storage.get('instructions', ''), one], context: roomOf(c), most: S(c).most, pictures: facts.pictures, was, more, read: f => files.read(f.fresh ? 'new' : chat.id, f) });
    }
    function store(r) { r.saved = Date.now(); if (chats.has(r.chat.id)) chats.save(r.chat); }
    // plan: from prepare(). more: the answer that is gone on with.
    async function run(chat, c, plan, more = null) {
        const ctl = new AbortController(), w = way(c);
        const message = more || { id: id(), role: 'assistant', text: '', think: '', model: c.model, at: tree.stamp(chat), up: chat.messages.at(-1)?.id ?? null };
        const old = { text: message.text, think: message.think ? `${message.think}\n\n` : '' }, join = more && joiner(old.text);
        message.think ||= ''; for (const k of ['cut', 'stopped', 'error', 'from', ...(more ? [] : ['sources'])]) delete message[k];
        if (plan.from) message.from = plan.from;
        const r = { ctl, chat, message, started: Date.now(), saved: Date.now(), timer: null, sent: { text: message.text.length, think: message.think.length } };
        running.set(chat.id, r);
        send({ type: 'start', chat: chat.id, answer: state(r), after: message.up });
        const flush = () => {
            r.timer = null;
            const m = { type: 'piece', chat: chat.id, at: r.sent, text: message.text.slice(r.sent.text), think: message.think.slice(r.sent.think), thinkMs: message.thinkMs || 0 };
            r.sent = { text: message.text.length, think: message.think.length };
            if (m.text || m.think) send(m);
        };
        const put = (p, done) => {
            if (p.think) message.think = old.think + p.think;
            const t = join ? join(p.text, done) : p.text; if (t !== null) message.text = old.text + t;
            if (p.text && p.think && !message.thinkMs) message.thinkMs = Date.now() - r.started;
        };
        r.end = extra => { // (once: what is there is kept)
            if (running.get(chat.id) !== r) return;
            clearTimeout(r.timer); if (r.got) put(r.got, true); running.delete(chat.id);
            Object.assign(message, extra);
            if (!message.think) delete message.think;
            if (message.text || message.think || message.error) { if (!chat.messages.includes(message)) chat.messages.push(message); }
            else if (message.up && tree.all(chat).some(m => m.id === message.up)) tree.show(chat, message.up); // (the version that was there before is shown again)
            chat.changed = Date.now();
            try { store(r); } catch (e) { api.log(`ERROR: a chat could not be saved: ${e.message}`); message.error = tr('The chat could not be saved: {reason}', { reason: e.message }); }
            send({ type: 'end', chat: chat.id, message: chat.messages.includes(message) ? shownMessage(chat, message) : null, used: used(chat), chats: chats.list() });
        };
        const step = t => { if (running.get(chat.id) !== r) return; r.step = t; send({ type: 'step', chat: chat.id, text: t }); };
        const spent = u => { if (!u) return; const p = c.facts?.[c.model]?.price, cost = u.cost ?? (p && !c.facts[c.model].sub ? (u.in * p[0] + u.out * p[1]) / 1e6 : undefined), o = message.usage || { in: 0, out: 0 }; message.usage = { in: o.in + u.in, out: o.out + u.out, ...(cost !== undefined || o.cost !== undefined ? { cost: (o.cost || 0) + (cost || 0) } : {}) }; };
        try {
            const asked = more ? null : chat.messages.findLast(m => m.role === 'user');
            if (asked?.web) {
                const before = chat.messages.slice(0, chat.messages.indexOf(asked)).slice(-4).map(m => `${m.role === 'user' ? 'They' : 'You'}: ${m.text.slice(0, 600)}`).join('\n');
                const found = await webSearch.look({
                    web: api.web, history: before, question: asked.text.slice(0, 4000), room: webRoom(c) * 3, signal: ctl.signal, onStep: step,
                    ask: async (m, signal) => { const o = await talk.answer({ ...w, model: c.model, messages: m, signal }); spent(o.usage); return o.text; },
                });
                if (running.get(chat.id) !== r) return;
                if (found.sources.length) message.sources = found.sources;
                const last = plan.messages.at(-1); last.content = typeof last.content === 'string' ? `${found.text}\n\n${last.content}` : [{ type: 'text', text: found.text }, ...last.content];
                step(tr('Waiting for the answer…'));
            }
            const out = await talk.answer({ ...w, model: c.model, messages: plan.messages, signal: ctl.signal, onPiece: p => {
                if (running.get(chat.id) !== r) return;
                r.got = p; put(p);
                if (!chat.messages.includes(message) && p.text) chat.messages.push(message);
                if (!r.timer) r.timer = setTimeout(flush, PIECE_MS);
                // (a PC that goes down in between loses a few seconds, not the answer)
                if (Date.now() - r.saved > SAVE_MS && p.text) try { store(r); } catch { /* at the end again */ }
            } });
            r.got = out; spent(out.usage); r.end(out.cut ? { cut: true } : {});
        } catch (e) { r.end(ctl.signal.aborted ? { stopped: true } : { error: e.message }); }
    }
    // All answers of a chat together, other versions too: they were paid for as well.
    const used = chat => tree.all(chat).reduce((n, m) => (m.usage ? { in: n.in + m.usage.in, out: n.out + m.usage.out, cost: n.cost + (m.usage.cost || 0) } : n), { in: 0, out: 0, cost: 0 });
    const go = (chat, c, plan, more) => { run(chat, c, plan, more).catch(e => api.log(`ERROR: ${e.message}`)); return chat; };

    const H = {
        // The page says which language the launcher has, and gets the texts.
        words: lang => { const d = use(lang); fs.writeFileSync(path.join(userDir, 'before-removal.txt'), tr('All chats you wrote in it are deleted too.')); return d; },
        state: () => ({ connections: connState(), chats: chats.list(), running: [...running.keys()], web: { there: !!api.web, ok: !!api.storage.get('webOk', false) }, canSave: !!api.files?.save, draft: drafts().new || '', files: pending('new'), instructions: { all: api.storage.get('instructions', ''), fresh: api.storage.get('newInstructions', '') } }),
        chat: i => { const r = running.get(i), c = r ? r.chat : chats.get(i); return { id: c.id, title: c.title, messages: tree.view(c).filter(m => m.id !== r?.message.id), answer: r ? state(r) : null, draft: drafts()[i] || '', files: pending(i), instructions: c.instructions || '', used: used(c) }; },
        // chat: its id, or null for a new one
        // web: search the web for it first
        send: (i, text, { web = false } = {}) => {
            const c = ready(), key = i || 'new', t = String(text || '').trim(), list = pending(key);
            if (!t && !list.length) throw new Error(tr('Write something first.'));
            if (i) free(i);
            const chat = i ? chats.get(i) : chats.create(t || list[0].name), last = chat.messages.at(-1);
            if (!i) { const own = api.storage.get('newInstructions', ''); if (own) chat.instructions = own; }
            if (last?.role === 'assistant' && !last.text) tree.drop(chat, last.id); // (what failed before its first word; a part of an answer stays)
            const m = { id: id(), role: 'user', text: t, at: tree.stamp(chat), up: chat.messages.at(-1)?.id ?? null, ...(list.length ? { files: list } : {}), ...(web && t ? { web: true } : {}) };
            const plan = prepare(chat, [...chat.messages, i ? m : { ...m, files: list.map(f => ({ ...f, fresh: true })) }], c);
            if (!i) files.take(chat.id, list);
            chat.messages.push(m); chat.changed = Date.now();
            chats.save(chat); draft(key, ''); setPending(key, []); if (!i) api.storage.set('newInstructions', '');
            go(chat, c, plan);
            return { id: chat.id, chats: chats.list() };
        },
        // Another answer to the same message: in place of this one, which stays as a version (one without a word doesn't).
        again: (i, mid = null) => {
            const c = ready(); free(i);
            const chat = chats.get(i), at = mid ? chat.messages.findIndex(m => m.id === mid) : chat.messages.length - 1, m = chat.messages[at];
            const ask = m?.role === 'assistant' ? chat.messages[at - 1] : m;
            if (ask?.role !== 'user') throw new Error(tr('There is nothing to answer.'));
            const plan = prepare(chat, chat.messages.slice(0, chat.messages.indexOf(ask) + 1), c);
            if (m !== ask && !m.text) tree.drop(chat, m.id);
            tree.cutAfter(chat, ask.id); chats.save(chat); go(chat, c, plan); return true;
        },
        // The last answer stopped too early: it is written on.
        more: i => {
            const c = ready(); free(i);
            const chat = chats.get(i), m = chat.messages.at(-1);
            if (m?.role !== 'assistant' || !m.text) throw new Error(tr('There is nothing to go on with.'));
            go(chat, c, prepare(chat, chat.messages.slice(0, -1), c, m), m); return true;
        },
        // My message in other words: the old one and what came after it stay as a version. Its files go along.
        edit: (i, mid, text) => {
            const c = ready(); free(i);
            const chat = chats.get(i), at = chat.messages.findIndex(m => m.id === mid && m.role === 'user'), was = chat.messages[at], t = String(text || '').trim();
            if (!was) throw new Error(tr('That message isn\'t there any more.'));
            if (!t && !was.files?.length) throw new Error(tr('Write something first.'));
            const m = { id: id(), role: 'user', text: t, at: tree.stamp(chat), up: was.up, ...(was.files ? { files: was.files } : {}), ...(was.web && t ? { web: true } : {}) };
            const plan = prepare(chat, [...chat.messages.slice(0, at), m], c);
            tree.cutAfter(chat, was.up); chat.messages.push(m); chat.changed = Date.now();
            chats.save(chat); go(chat, c, plan); return true;
        },
        version: (i, mid) => { free(i); const chat = tree.show(chats.get(i), mid); chats.save(chat); return true; },
        search: q => chats.search(q),
        webOk: () => { api.storage.set('webOk', true); return true; },
        // The shown version as Markdown, where the user wants it. → the file's name, or null
        save: async i => { const r = running.get(i), c = r ? r.chat : chats.get(i), f = await api.files.save({ name: asText.nameOf(c.title), text: asText.markdown(c) }); return f ? path.basename(f) : null; },
        // all: for every chat; one: only for this one (i null: for the chat that is begun next)
        instructions: (i, x) => {
            const fine = t => String(t || '').slice(0, 100000);
            if (x?.all !== undefined) api.storage.set('instructions', fine(x.all));
            if (x?.one !== undefined) { if (!i) api.storage.set('newInstructions', fine(x.one)); else { const r = running.get(i), c = r ? r.chat : chats.get(i); c.instructions = fine(x.one); chats.save(c); } }
            return true;
        },

        // Files for the next message: kept here until it is sent.
        attach: (i, x) => { const key = i || 'new', l = pending(key); if (l.length >= MOST_FILES) throw new Error(tr('Not more than {n} files in one message.', { n: MOST_FILES })); if (i) chats.get(i); const f = files.add(key, x); setPending(key, [...l, f]); return pending(key); },
        detach: (i, fid) => { const key = i || 'new'; files.drop(key, fid); setPending(key, pending(key).filter(f => f.id !== fid)); return pending(key); },
        picture: (i, f) => files.read(i || 'new', { ...f, kind: 'picture', type: String(f?.type).match(/^image\/[a-z]+$/)?.[0] || 'image/png' }),
        stop: i => { const r = running.get(i); if (r) { r.ctl.abort(); r.end({ stopped: true }); } return true; },
        rename: (i, title) => { const r = running.get(i); if (r) { const t = chats.rename(i, title).title; r.chat.title = t; } else chats.rename(i, title); return chats.list(); },
        remove: i => {
            H.stop(i); chats.remove(i); try { files.park(i); } catch (e) { api.log(`The files of a deleted chat could not be moved: ${e.message}`); }
            undo.set(i, setTimeout(() => { undo.delete(i); try { chats.forget(i); files.forget(i); draft(i, ''); setPending(i, []); } catch { /* at the next start */ } }, UNDO_MS));
            undo.get(i).unref?.();
            return chats.list();
        },
        bringBack: i => { if (!undo.has(i)) throw new Error(tr('It is gone for good.')); clearTimeout(undo.get(i)); undo.delete(i); chats.bringBack(i); files.bringBack(i); return chats.list(); },
        draft: (i, text) => { draft(i || 'new', text); return true; },

        // For the form: the services, and which of them have a key in SillyTavern.
        form: () => { const folder = api.sillytavern.folder(); return Object.entries(services.SERVICES).filter(([, s]) => !s.app).map(([k, s]) => ({ id: k, name: s.address ? tr(s.name) : s.name, address: !!s.address, regions: s.regions?.map(r => [r[0], r[1]]) || null, saved: keys.saved(folder, s.st) })); },
        // key: { text } pasted, { st: id } saved in SillyTavern, { none } or nothing (keep)
        connect: x => {
            const s = services.SERVICES[x?.source], k = x?.key;
            const key = !k ? undefined : k.text !== undefined ? keys.seal(k.text) : k.st !== undefined && s?.st ? { st: { folder: api.sillytavern.folder(), id: String(k.st) } } : null;
            const c = conns.save({ id: x?.id || null, source: x?.source, url: x?.url, region: x?.region, name: x?.name, key });
            api.storage.set('connection', c.id);
            return connState();
        },
        disconnect: i => { conns.remove(i); return connState(); },
        // Asked for when the page opens, and with the list of models: who runs now?
        connections: async () => { await lookBeside(); seeApps(); const c = current(); if (c?.app && !c.model && !off(c)) await H.models(c.id).catch(() => {}); return connState(); },
        use: i => { if (conns.find(i)) api.storage.set('connection', i); return connState(); },
        models: async i => {
            const c = conns.find(i); if (!c) throw new Error(tr('That connection isn\'t there any more.'));
            let l; try { l = await talk.models({ ...way(c), signal: AbortSignal.timeout(30000) }); } catch (e) { throw /abort|timeout/i.test(e.name) ? new Error(tr('The service didn\'t answer in time.')) : e; }
            // (an app on this PC has one model loaded: there is nothing to pick)
            if (c.app && l.length === 1 && c.model !== l[0].id) conns.pick(i, l[0].id, l[0]);
            return l;
        },
        pick: (i, model, facts) => { conns.pick(i, model, facts); return connState(); },
        star: (i, model, on) => { conns.star(i, model, !!on); return connState(); },

        copy: text => { electron.clipboard.writeText(String(text ?? '')); return true; },
        link: url => { if (/^(https?|mailto):/i.test(String(url))) electron.shell.openExternal(String(url)); return true; },
    };
    // What is being written, by chat: still there after another page, another chat or a restart.
    const drafts = () => api.storage.get('drafts', {});
    const draft = (i, text) => { const d = { ...drafts() }, t = String(text || '').slice(0, 100000); if ((d[i] || '') === t) return; if (t) d[i] = t; else delete d[i]; api.storage.set('drafts', d); };
    const pending = key => (api.storage.get('files', {})[key] || []).filter(f => files.has(key, f));
    const setPending = (key, list) => { const d = { ...api.storage.get('files', {}) }; if (list.length) d[key] = list; else if (d[key]) delete d[key]; else return; api.storage.set('files', d); };
    for (const [k, fn] of Object.entries(H)) api.launcherPage.handle(k, fn);
    quitNow = () => { for (const r of [...running.values()]) { r.ctl.abort(); r.end({ stopped: true }); } for (const t of undo.values()) clearTimeout(t); undo.clear(); };
    api.on('quit', () => quitNow());
    seeApps();
    api.on('ai-apps-changed', () => { seeApps(); H.connections().then(x => send({ type: 'connections', connections: x })).catch(() => {}); });
    return H;
}
module.exports = { activate, deactivate: () => quitNow() };
