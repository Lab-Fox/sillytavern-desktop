// Test data in the throwaway SillyTavern, set up through its open page.
// P: a CDP connection to the SillyTavern page (tests/app/lib.mjs).
export const PROFILE_ID = 'desktop-test';
export const LORE = 'Desktop test lore';
export const MESSAGES = 25; // greeting + 24 made-up messages

// A Connection Profile pointing at the fake model.
export const addProfile = (P, url) => P.ev(`(() => { const c = SillyTavern.getContext(); const cm = c.extensionSettings.connectionManager;
    cm.profiles = cm.profiles.filter(p => p.id !== '${PROFILE_ID}');
    cm.profiles.push({ id: '${PROFILE_ID}', name: 'Desktop test (fake model)', mode: 'cc', api: 'custom', model: 'fake-model', 'api-url': '${url}', preset: 'Default' });
    c.saveSettingsDebounced(); return 'ok'; })()`);

// A small lorebook, listed in SillyTavern.
export const addLorebook = P => P.ev(`await (async () => {
    const c = SillyTavern.getContext();
    const data = { entries: {
        0: { uid: 0, key: ['lantern'], keysecondary: [], comment: 'The lantern', content: 'An old brass lantern hangs above the bar.', constant: false, disable: false, order: 100, position: 0 },
        1: { uid: 1, key: ['cellar'], keysecondary: ['door'], comment: 'The cellar', content: 'The cellar door is always locked.', constant: true, disable: false, order: 90, position: 1 },
    } };
    await fetch('/api/worldinfo/edit', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: '${LORE}', data }) });
    const wi = await import('/scripts/world-info.js');
    // Third-party preset-cards intercepts /api/settings/get via WASM and returns a JS Map,
    // which makes world-info.js see data.world_names === undefined; unwrap it during setup only.
    const refreshWi = async () => {
        const prevFetch = window.fetch;
        window.fetch = async (...args) => {
            const res = await prevFetch(...args);
            if (args[0] === '/api/settings/get' && res && typeof res.json === 'function') {
                return {
                    ok: res.ok, status: res.status, headers: res.headers,
                    text: () => res.text(),
                    json: async () => {
                        const d = await res.json();
                        return d instanceof Map ? Object.fromEntries(d) : d;
                    },
                };
            }
            return res;
        };
        try { await wi.updateWorldInfoList?.(); }
        finally { window.fetch = prevFetch; }
    };
    // (an answer from SillyTavern's own start may come later and drop it again: looked at until it stays)
    for (let same = 0, k = 0; same < 3 && k < 20; k++) { if (c.getWorldInfoNames().includes('${LORE}')) same++; else { same = 0; await refreshWi(); } await new Promise(r => setTimeout(r, 300)); }
    return 'ok';
})()`);

// Opens the first character and gives it a made-up chat of count messages.
// greeting: message 0 is the card's own again (another suite may have left a very long one there).
export const openTestChat = (P, count = MESSAGES, { greeting = false } = {}) => P.ev(`await (async () => {
    const wait = async (ok, ms = 30000) => { for (let t = 0; t < ms / 100 && !ok(); t++) await new Promise(r => setTimeout(r, 100)); return ok(); };
    // A fresh SillyTavern waits on its welcome dialog before it loads the characters.
    if (!SillyTavern.getContext().characters.length) await SillyTavern.getContext().getCharacters();
    if (!await wait(() => SillyTavern.getContext().characters.length > 0, 10000)) throw new Error('no characters loaded');
    const c = SillyTavern.getContext();
    // As on a heavy user's install: SillyTavern writes token counts into messages in the background.
    c.powerUserSettings.message_token_count_enabled = true;
    const i = c.characters.findIndex(x => x.name === 'Seraphina');
    await c.selectCharacterById(i >= 0 ? i : 0);
    if (!await wait(() => !!SillyTavern.getContext().getCurrentChatId() && SillyTavern.getContext().chat.length > 0, 10000)) throw new Error('the chat did not open');
    const ctx = SillyTavern.getContext();
    ctx.chat.splice(1);
    if (${greeting}) {
        const mes = ctx.substituteParams(ctx.characters[ctx.characterId].data.first_mes), send_date = ctx.chat[0].send_date;
        Object.assign(ctx.chat[0], { mes, extra: {}, swipes: [mes], swipe_id: 0, swipe_info: [{ send_date, extra: {} }] });
    }
    // As SillyTavern writes them: distinct dates, and a character message's text also as its first swipe.
    const t0 = Date.now() - ${count} * 60000;
    for (let n = 1; n < ${count}; n++) {
        const send_date = new Date(t0 + n * 60000).toISOString(), mes = 'Test message ' + n + ' about the lantern.';
        const m = { name: n % 2 ? ctx.name1 : ctx.name2, is_user: n % 2 === 1, is_system: false, send_date, mes, extra: {} };
        if (!m.is_user) Object.assign(m, { swipes: [mes], swipe_id: 0, swipe_info: [{ send_date, extra: {} }] });
        ctx.chat.push(m);
    }
    await ctx.saveChat();
    await ctx.printMessages();
    return SillyTavern.getContext().chat.length;
})()`);

// A fresh SillyTavern waits on its welcome screen before its settings count
// as ready (saving a card does nothing until then): mark the throwaway clone
// as past its first run, as Tools → "Show the welcome tour" off does.
import fs from 'fs';
import path from 'path';
export function skipWelcome(clone) {
    const file = path.join(clone, 'data', 'default-user', 'settings.json');
    try {
        const s = JSON.parse(fs.readFileSync(file, 'utf8'));
        // Connection Manager on (a test that turns it off may not have saved turning it back on).
        const off = s.extension_settings?.disabledExtensions || [];
        if (s.firstRun === false && !off.includes('connection-manager')) return;
        s.firstRun = false;
        if (s.extension_settings) s.extension_settings.disabledExtensions = off.filter(x => x !== 'connection-manager');
        fs.writeFileSync(file, JSON.stringify(s, null, 4));
    } catch { /* no settings yet: SillyTavern makes them */ }
}

// For a test of what SillyTavern itself does: no third-party extensions (preset-cards turns the
// answer of /api/settings/get into a Map: SillyTavern's list of lorebooks is empty from its next
// refresh on), and a selected preset that exists (another suite may have left the name of one it
// deleted). Before the app starts. Gives the way back: settings.json byte for byte.
export function plainClone(clone) {
    const user = path.join(clone, 'data', 'default-user'), file = path.join(user, 'settings.json');
    if (!fs.existsSync(file)) return () => {}; // (SillyTavern makes them, with its own preset)
    const saved = fs.readFileSync(file), s = JSON.parse(saved);
    const names = [path.join(clone, 'public', 'scripts', 'extensions', 'third-party'), path.join(user, 'extensions')].flatMap(d => (fs.existsSync(d) ? fs.readdirSync(d) : [])).filter(n => !n.startsWith('.'));
    s.extension_settings ??= {};
    s.extension_settings.disabledExtensions = [...new Set([...(s.extension_settings.disabledExtensions || []), ...names.map(n => `third-party/${n}`)])];
    const oai = s.oai_settings;
    if (oai && !fs.existsSync(path.join(user, 'OpenAI Settings', `${oai.preset_settings_openai}.json`))) oai.preset_settings_openai = 'Default';
    fs.writeFileSync(file, JSON.stringify(s, null, 4));
    return () => fs.writeFileSync(file, saved);
}

// For a test that changes settings or the chat for itself: remembers settings.json and the chats.
// Before the app starts; gives the way back, for after it quit: other suites run on the same clone.
export function keepClone(clone) {
    const user = path.join(clone, 'data', 'default-user'), folders = ['chats', 'OpenAI Settings', 'reasoning'].map(n => path.join(user, n)), set = path.join(user, 'settings.json');
    const files = () => [set, ...folders.flatMap(d => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(f => path.join(d, f)) : []))].filter(f => fs.existsSync(f) && fs.statSync(f).isFile());
    const saved = new Map(files().map(f => [f, fs.readFileSync(f)]));
    return () => {
        for (const f of files()) if (!saved.has(f)) fs.rmSync(f, { force: true });
        for (const [f, was] of saved) if (!fs.existsSync(f) || !was.equals(fs.readFileSync(f))) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, was); }
    };
}

// Made-up characters with chats: [{ name, avatar?: css color, chats: [{ file, ago: minutes, say: [texts] }] }].
// Their pictures are drawn in the page. Gives the avatar file of each; the chats' times are set on disk.
export async function addPeople(P, clone, people) {
    const files = await P.ev(`await (async () => {
        const c = SillyTavern.getContext(), h = c.getRequestHeaders({ omitContentType: true }), out = [];
        for (const p of ${JSON.stringify(people)}) {
            const f = new FormData();
            for (const [k, v] of Object.entries({ ch_name: p.name, description: p.name + ' is made up.', first_mes: 'Hello.', creator: 'Test', tags: '', talkativeness: '0.5', extensions: '{}', fav: 'false' })) f.append(k, v);
            if (p.avatar) {
                const cv = Object.assign(document.createElement('canvas'), { width: 400, height: 600 }), g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 400, 600);
                gr.addColorStop(0, p.avatar); gr.addColorStop(1, '#141420'); g.fillStyle = gr; g.fillRect(0, 0, 400, 600);
                g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(200, 210, 80, 0, 7); g.fill(); g.beginPath(); g.ellipse(200, 480, 150, 170, 0, 0, 7); g.fill();
                f.append('avatar', new File([await new Promise(r => cv.toBlob(r, 'image/png'))], 'a.png', { type: 'image/png' }));
            }
            const r = await fetch('/api/characters/create', { method: 'POST', headers: h, body: f }), avatar = await r.text();
            if (!r.ok) throw new Error('create ' + r.status);
            for (const ch of p.chats || []) {
                const at = Date.now() - ch.ago * 60000;
                const chat = [{ user_name: c.name1, character_name: p.name, create_date: new Date(at).toISOString(), chat_metadata: {} }, ...ch.say.map((mes, i) => ({ name: i % 2 ? c.name1 : p.name, is_user: i % 2 === 1, is_system: false, send_date: new Date(at - (ch.say.length - 1 - i) * 60000).toISOString(), mes, extra: {} }))];
                const s = await fetch('/api/chats/save', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar, ch_name: p.name, file_name: ch.file, chat, force: true }) });
                if (!s.ok) throw new Error('chat ' + s.status);
            }
            if (p.chats?.length) await fetch('/api/characters/edit-attribute', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar, ch_name: p.name, field: 'chat', value: p.chats[0].file }) });
            out.push(avatar);
        }
        return out;
    })()`);
    people.forEach((p, i) => { for (const ch of p.chats || []) { const at = new Date(Date.now() - ch.ago * 60000); fs.utimesSync(path.join(clone, 'data', 'default-user', 'chats', files[i].replace(/\.png$/, ''), `${ch.file}.jsonl`), at, at); } });
    await P.ev(`await SillyTavern.getContext().getCharacters(); 'ok'`);
    return files;
}
export const removePeople = (P, files) => P.ev(`await (async () => { const c = SillyTavern.getContext(); await (await import('/script.js')).closeCurrentChat?.(); /* (an open one that is gone makes SillyTavern ask, and wait) */ for (const f of ${JSON.stringify(files)}) await fetch('/api/characters/delete', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: f, delete_chats: true }) }); await c.getCharacters(); return 'ok'; })()`);
