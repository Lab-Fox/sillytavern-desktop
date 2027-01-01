// Chat: a plain chat with an AI in the launcher. The answers are made here, not in the page: they go on when another page of the
// launcher is shown. The page (page/) gets texts and names, never a key.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const services = require('./services.cjs');
const makeKeys = require('./keys.cjs');
const talk = require('./talk.cjs');
const chatFiles = require('./chats.cjs');

const UNDO_MS = 60000, SAVE_MS = 3000, PIECE_MS = 40;
let quitNow = () => {};

function activate(api, { electron = require('electron'), fetch = (...a) => electron.net.fetch(...a) } = {}) {
    const userDir = path.join(api.dir, 'user');
    fs.mkdirSync(userDir, { recursive: true });
    // (the app shows this before it removes the add-on)
    fs.writeFileSync(path.join(userDir, 'before-removal.txt'), 'All chats you wrote in it are deleted too.');
    const keys = makeKeys(electron.safeStorage);
    const conns = services.open({ get: () => api.storage.get('connections', []), set: l => api.storage.set('connections', l) });
    const chats = chatFiles.open(userDir, { broken: f => api.log(`A chat file can't be read and was left as it is: ${f}`) });
    const running = new Map(); // chat id → { ctl, chat, message, ... }
    const undo = new Map();    // deleted chat id → timer
    const send = m => api.launcherPage.send(m);
    const id = () => crypto.randomBytes(5).toString('hex');
    const S = c => services.SERVICES[c.source];

    // ---- connections ----
    const shown = c => ({ id: c.id, source: c.source, service: S(c).name, name: c.name, url: c.url, region: c.region, model: c.model || '', stars: c.stars || [], recent: c.recent || [], facts: c.facts || {}, key: c.key?.st ? { st: c.key.st.id } : c.key ? { end: c.key.end || '' } : null });
    const current = () => conns.find(api.storage.get('connection')) || conns.all()[0] || null;
    const connState = () => ({ list: conns.all().map(shown), id: current()?.id || null });
    const ready = () => { const c = current(); if (!c) throw new Error('Make a connection first.'); if (!c.model) throw new Error('Pick a model first.'); return c; };
    const way = c => ({ fetch, base: services.baseOf(c), key: keys.open(c.key, S(c).st), service: S(c) });

    // ---- answers ----
    // (only what was sent: the next piece goes on from there)
    const state = r => ({ id: r.message.id, text: r.message.text.slice(0, r.sent.text), think: (r.message.think || '').slice(0, r.sent.think), started: r.started, thinkMs: r.message.thinkMs || 0, model: r.message.model });
    function store(r) { r.saved = Date.now(); if (chats.has(r.chat.id)) chats.save(r.chat); }
    async function run(chat, c) {
        const ctl = new AbortController(), w = way(c); // (a key that can't be read says so before anything is changed)
        const messages = chat.messages.filter(m => m.text).map(m => ({ role: m.role, content: m.text }));
        const message = { id: id(), role: 'assistant', text: '', think: '', model: c.model, at: Date.now() };
        const r = { ctl, chat, message, started: Date.now(), saved: Date.now(), timer: null, sent: { text: 0, think: 0 } };
        running.set(chat.id, r);
        send({ type: 'start', chat: chat.id, answer: state(r) });
        const flush = () => {
            r.timer = null;
            const m = { type: 'piece', chat: chat.id, at: r.sent, text: message.text.slice(r.sent.text), think: message.think.slice(r.sent.think), thinkMs: message.thinkMs || 0 };
            r.sent = { text: message.text.length, think: message.think.length };
            if (m.text || m.think) send(m);
        };
        const put = p => { message.think = p.think; message.text = p.text; if (p.text && p.think && !message.thinkMs) message.thinkMs = Date.now() - r.started; };
        r.end = extra => { // (once: what is there is kept)
            if (running.get(chat.id) !== r) return;
            clearTimeout(r.timer); running.delete(chat.id);
            Object.assign(message, extra);
            if (!message.think) delete message.think;
            if (message.text || message.think || message.error) { if (!chat.messages.includes(message)) chat.messages.push(message); }
            else chat.messages = chat.messages.filter(m => m !== message);
            chat.changed = Date.now();
            try { store(r); } catch (e) { api.log(`ERROR: a chat could not be saved: ${e.message}`); message.error = `The chat could not be saved: ${e.message}`; }
            send({ type: 'end', chat: chat.id, message: chat.messages.includes(message) ? message : null, chats: chats.list() });
        };
        try {
            const out = await talk.answer({ ...w, model: c.model, messages, signal: ctl.signal, onPiece: p => {
                if (running.get(chat.id) !== r) return;
                put(p);
                if (!chat.messages.includes(message) && p.text) chat.messages.push(message);
                if (!r.timer) r.timer = setTimeout(flush, PIECE_MS);
                // (a PC that goes down in between loses a few seconds, not the answer)
                if (Date.now() - r.saved > SAVE_MS && p.text) try { store(r); } catch { /* at the end again */ }
            } });
            put(out); r.end(out.cut ? { cut: true } : {});
        } catch (e) { r.end(ctl.signal.aborted ? { stopped: true } : { error: e.message }); }
    }
    const go = (chat, c) => { run(chat, c).catch(e => api.log(`ERROR: ${e.message}`)); return chat; };

    const H = {
        state: () => ({ connections: connState(), chats: chats.list(), running: [...running.keys()], draft: drafts().new || '' }),
        chat: i => { const r = running.get(i), c = r ? r.chat : chats.get(i); return { ...c, messages: c.messages.filter(m => m !== r?.message), answer: r ? state(r) : null, draft: drafts()[i] || '' }; },
        // chat: its id, or null for a new one
        send: (i, text) => {
            const c = ready(); way(c);
            const t = String(text || '').trim(); if (!t) throw new Error('Write something first.');
            if (i && running.has(i)) throw new Error('Wait for the answer, or stop it.');
            const chat = i ? chats.get(i) : chats.create(t);
            chat.messages = chat.messages.filter(m => m.role === 'user' || m.text); // (what failed before its first word; a part of an answer stays)
            chat.messages.push({ id: id(), role: 'user', text: t, at: Date.now() }); chat.changed = Date.now();
            chats.save(chat); draft(i || 'new', '');
            go(chat, c);
            return { id: chat.id, message: chat.messages.at(-1), chats: chats.list() };
        },
        // The last message again, after an answer that failed or was stopped before its first word.
        again: i => {
            const c = ready(); way(c);
            if (running.has(i)) throw new Error('Wait for the answer, or stop it.');
            const chat = chats.get(i);
            while (chat.messages.length && chat.messages.at(-1).role === 'assistant' && (chat.messages.at(-1).error || !chat.messages.at(-1).text)) chat.messages.pop();
            if (chat.messages.at(-1)?.role !== 'user') throw new Error('There is nothing to answer.');
            go(chat, c); return true;
        },
        stop: i => { const r = running.get(i); if (r) { r.ctl.abort(); r.end({ stopped: true }); } return true; },
        rename: (i, title) => { const r = running.get(i); if (r) { const t = chats.rename(i, title).title; r.chat.title = t; } else chats.rename(i, title); return chats.list(); },
        remove: i => {
            H.stop(i); chats.remove(i);
            undo.set(i, setTimeout(() => { undo.delete(i); try { chats.forget(i); } catch { /* at the next start */ } }, UNDO_MS));
            undo.get(i).unref?.();
            return chats.list();
        },
        bringBack: i => { if (!undo.has(i)) throw new Error('It is gone for good.'); clearTimeout(undo.get(i)); undo.delete(i); chats.bringBack(i); return chats.list(); },
        draft: (i, text) => { draft(i || 'new', text); return true; },

        // For the form: the services, and which of them have a key in SillyTavern.
        form: () => { const folder = api.sillytavern.folder(); return Object.entries(services.SERVICES).map(([k, s]) => ({ id: k, name: s.name, address: !!s.address, regions: s.regions?.map(r => [r[0], r[1]]) || null, saved: keys.saved(folder, s.st) })); },
        // key: { text } pasted, { st: id } saved in SillyTavern, { none } or nothing (keep)
        connect: x => {
            const s = services.SERVICES[x?.source], k = x?.key;
            const key = !k ? undefined : k.text !== undefined ? keys.seal(k.text) : k.st !== undefined && s?.st ? { st: { folder: api.sillytavern.folder(), id: String(k.st) } } : null;
            const c = conns.save({ id: x?.id || null, source: x?.source, url: x?.url, region: x?.region, name: x?.name, key });
            api.storage.set('connection', c.id);
            return connState();
        },
        disconnect: i => { conns.remove(i); return connState(); },
        use: i => { if (conns.find(i)) api.storage.set('connection', i); return connState(); },
        models: async i => { const c = conns.find(i); if (!c) throw new Error('That connection isn\'t there any more.'); return talk.models({ ...way(c), signal: AbortSignal.timeout(30000) }).catch(e => { throw /abort|timeout/i.test(e.name) ? new Error('The service didn\'t answer in time.') : e; }); },
        pick: (i, model, facts) => { conns.pick(i, model, facts); return connState(); },
        star: (i, model, on) => { conns.star(i, model, !!on); return connState(); },

        copy: text => { electron.clipboard.writeText(String(text ?? '')); return true; },
        link: url => { if (/^(https?|mailto):/i.test(String(url))) electron.shell.openExternal(String(url)); return true; },
    };
    // What is being written, by chat: still there after another page, another chat or a restart.
    const drafts = () => api.storage.get('drafts', {});
    const draft = (i, text) => { const d = { ...drafts() }, t = String(text || '').slice(0, 100000); if ((d[i] || '') === t) return; if (t) d[i] = t; else delete d[i]; api.storage.set('drafts', d); };
    for (const [k, fn] of Object.entries(H)) api.launcherPage.handle(k, fn);
    quitNow = () => { for (const r of [...running.values()]) { r.ctl.abort(); r.end({ stopped: true }); } for (const t of undo.values()) clearTimeout(t); undo.clear(); };
    api.on('quit', () => quitNow());
    return H;
}
module.exports = { activate, deactivate: () => quitNow() };
