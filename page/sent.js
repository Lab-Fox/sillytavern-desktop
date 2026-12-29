// page/sent.js — what the AI really gets (Batch 40), for the meter, for "What is sent" and for the pictures of settings, so the
// three can't say different things. Goes into the page with every part that needs it (pagekit.js partFiles); the first one
// that uses it turns it on, the last one off. The rules are in shared/sent.js.
//
// It listens while SillyTavern puts a prompt together (three functions of its prompt manager are wrapped on the object, and
// put back afterwards): each piece is noted before SillyTavern joins them. Nothing is changed, nothing is sent.
//   kit.sent.use(who, on)   who needs it
//   kit.sent.now()          { messages, final, meter, at, … } of the last time, null without a chat
//   kit.sent.real()         the same for what was last sent to the AI in this chat
//   kit.sent.fresh()        asks SillyTavern to put it together now (its own dry run)
//   event stdesk:sent       there is a new one
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.sent) return;
    const S = window.__stDesktopSent;
    if (!S) return;

    const users = new Set(), offs = [];
    let openai = null, script = null, mgr = null, run = null, last = null, real = null, waiting = 0, lore = null, loreNext = null, tries = 0;
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const chatId = () => { const c = ctxOf(); return c && (c.groupId || c.characterId != null) ? String(c.getCurrentChatId?.() ?? '') : ''; };
    const settings = () => openai?.oai_settings || ctxOf()?.chatCompletionSettings || {};
    const NAMES = p => window.__stDesktopPromptEditor?.plainName?.(p) || p?.name || '';

    // ---- Listening ----
    // (own functions on the object: SillyTavern's stay on its class)
    function wrap(name, make) { const had = Object.hasOwn(mgr, name), was = mgr[name], mine = make(was); mgr[name] = mine; offs.push(() => { if (mgr[name] !== mine) return; if (had) mgr[name] = was; else delete mgr[name]; }); }
    function listenIn() {
        wrap('getPromptCollection', was => function (type) { run = { type: String(type || 'normal').toLowerCase(), prompts: [], chat: new Map() }; return was.apply(this, arguments); });
        wrap('preparePrompt', was => function (prompt) {
            const out = was.apply(this, arguments);
            try {
                const n = /^chatHistory-(\d+)$/.exec(prompt?.identifier || '')?.[1];
                // (what was put into the chat has no name, a message always has one)
                if (run && n) run.chat.set(Number(n), { inserted: !prompt.name });
                else if (run && out?.identifier) { const i = run.prompts.findIndex(p => p.identifier === out.identifier), p = { identifier: out.identifier, content: String(out.content ?? ''), role: out.role, injection_position: out.injection_position, injection_depth: out.injection_depth, injection_order: out.injection_order }; if (i < 0) run.prompts.push(p); else run.prompts[i] = p; }
            } catch { /* SillyTavern's work goes on */ }
            return out;
        });
        wrap('setChatCompletion', was => function () { const out = was.apply(this, arguments); try { keep(this.messages); } catch (e) { console.warn('[SillyTavern+] what is sent:', e); } return out; });
    }
    // SillyTavern joins texts in its own objects later: what they hold now is copied, the work with it is done when it is asked for
    function keep(messages) {
        // (a dry run and a real one can go on at the same time: what was noted stays for the second one)
        if (!run || /^(quiet|impersonate)$/.test(run.type)) return;
        const flat = [], inside = (m, top) => { if (typeof m?.getCollection === 'function') { for (const x of m.getCollection() || []) inside(x, top || String(x?.identifier ?? '')); return; } if (m) flat.push({ top, id: String(m.identifier ?? ''), role: m.role, name: m.name, content: m.content, tokens: Number(m.getTokens?.()) || 0, tools: m.tool_calls }); };
        for (const m of messages?.getCollection?.() || []) inside(m, String(m?.identifier ?? ''));
        const c = ctxOf(), ext = {};
        for (const [k, p] of Object.entries(c?.extensionPrompts || {})) if (Number(p?.position) === 1 && p.value) ext[k] = { value: p.value, position: p.position, depth: p.depth, role: p.role };
        last = { flat, run, ext, chat: chatId(), type: run.type, at: Date.now(), lore: loreNext || lore,
            // (who spoke, as it was then: the reply comes into the chat before anybody asks)
            said: (c?.chat || []).slice(0, run.type === 'swipe' ? -1 : undefined).map(m => ({ name: m?.name, is_system: !!m?.is_system })), sent: null, done: null };
        clearTimeout(waiting); waiting = setTimeout(() => window.dispatchEvent(new CustomEvent('stdesk:sent')), 0);
    }
    // The finished request, also with what extensions did to it
    function onRequest(data) {
        if (!last || !Array.isArray(data?.messages) || /^(quiet|impersonate)$/.test(String(data.type))) return;
        real = { ...last, done: null, sent: data.messages.map(m => ({ role: m.role, name: m.name, content: m.content, tool_calls: m.tool_calls })), kind: String(data.custom_prompt_post_processing ?? ''), squashed: !!settings().squash_system_messages, max: Number(settings().openai_max_context) || 0, reply: Number(settings().openai_max_tokens) || 0 };
    }

    // ---- Working it out ----
    const names = () => { const c = ctxOf(); return { charName: String(c?.name2 || ''), userName: String(c?.name1 || ''), groupNames: groupNames() }; };
    function groupNames() { const c = ctxOf(), g = c?.groupId && c.groups?.find(x => x.id === c.groupId); return g ? (g.members || []).map(a => c.characters.find(x => x.avatar === a)?.name).filter(Boolean) : []; }
    function work(x) {
        if (!x || x.chat !== chatId() || !x.chat) return null;
        if (x.done) return x.done;
        const c = ctxOf(), own = s => { try { return c.substituteParams(s); } catch { return s; } }, list = new Map((settings().prompts || []).filter(p => p?.identifier).map(p => [p.identifier, { name: NAMES(p), marker: !!p.marker }]));
        const messages = S.take({ flat: x.flat, run: x.run, ext: x.ext, own, chat: x.said, names: list, lore: x.lore });
        const o = { squashed: x.sent ? x.squashed : !!settings().squash_system_messages, type: x.sent ? x.kind : String(settings().custom_prompt_post_processing ?? ''), names: names() };
        const asked = x.sent ? S.asReal(o.squashed ? S.squash(messages) : messages, x.sent) : null, before = asked ? asked.messages : messages;
        const final = S.finish(before, asked ? { ...o, squashed: false } : o);
        const meter = S.meter(before, { max: x.sent ? x.max : Number(settings().openai_max_context) || 0, reply: x.sent ? x.reply : Number(settings().openai_max_tokens) || 0, chat: x.said });
        // (what isn't a prompt but stands in the chat: shared/sendorder.js)
        const others = Object.keys(x.ext).sort().filter(k => String(x.ext[k].value).trim()).map(k => ({ id: k, depth: Number(x.ext[k].depth ?? 0), role: Number(x.ext[k].role ?? 0) }));
        return x.done = { ext: others, messages: before, final, meter, at: x.at, type: x.type, ...o, changed: asked?.changed || 0, gone: asked?.gone || 0 };
    }
    // (another setting: the same prompt, worked out anew)
    const stale = () => { if (last) last.done = null; window.dispatchEvent(new CustomEvent('stdesk:sent')); };

    async function start() {
        const c = ctxOf(), src = c?.eventSource, T = c?.eventTypes || c?.event_types;
        try { openai ||= await import('/scripts/openai.js'); script ||= await import('/script.js'); } catch { return; }
        if (!users.size || mgr) return;
        if (!src || !openai.promptManager?.setChatCompletion) { if (tries++ < 120) setTimeout(start, 500); return; }
        mgr = openai.promptManager; listenIn();
        const listen = (name, fn) => { if (!name) return; src.on(name, fn); offs.push(() => src.removeListener(name, fn)); };
        listen(T.CHAT_COMPLETION_SETTINGS_READY, onRequest);
        // Which entries of lorebooks came up, by where they stand
        listen(T.WORLDINFO_SCAN_DONE, e => { try { const at = { worldInfoBefore: [], worldInfoAfter: [] }; for (const x of e?.activated?.entries?.values?.() || []) { const k = Number(x.position) === 0 ? 'worldInfoBefore' : Number(x.position) === 1 ? 'worldInfoAfter' : ''; if (k) at[k].push({ name: String(x.comment || x.key?.[0] || Tx('Without a title')), order: Number(x.order) || 0 }); } for (const l of Object.values(at)) l.sort((a, b) => a.order - b.order); loreNext = at; } catch { loreNext = null; } });
        listen(T.CHAT_CHANGED, () => { last = real = null; window.dispatchEvent(new CustomEvent('stdesk:sent')); });
        const change = e => { if (e.target?.matches?.('#custom_prompt_post_processing, #squash_system_messages, #openai_max_context, #openai_max_context_counter, #openai_max_tokens')) setTimeout(stale, 0); };
        document.addEventListener('change', change, true); document.addEventListener('input', change, true); offs.push(() => { document.removeEventListener('change', change, true); document.removeEventListener('input', change, true); });
        for (const k of ['OAI_PRESET_CHANGED_AFTER', 'CONNECTION_PROFILE_LOADED']) listen(T[k], () => setTimeout(stale, 0));
        if (chatId()) fresh();
    }
    function stop() { for (const off of offs.splice(0)) off(); mgr = null; run = last = real = null; lore = loreNext = null; tries = 0; }
    // SillyTavern's own dry run, as its prompt list does it: no AI is asked
    let asking = null;
    function fresh() {
        const c = ctxOf(), busy = () => document.body.dataset.generating === 'true';
        if (!mgr || c?.mainApi !== 'openai' || !chatId() || c.groupId || busy()) return Promise.resolve(false);
        return asking ||= (async () => { try { await mgr.tryGenerate(); return true; } catch { return false; } finally { asking = null; } })();
    }

    kit.sent = {
        use(who, on) { if (on) { const first = !users.size; users.add(who); if (first) { tries = 0; start(); } } else if (users.delete(who) && !users.size) stop(); },
        now: () => work(last), real: () => work(real), fresh, settings, names,
        // for the pictures: the prompt before anything is joined, a made-up one without a chat
        source() { const w = work(last); return w?.messages.length > 2 ? { messages: w.messages, own: true } : { messages: S.example(), own: false }; },
        isOn: () => !!mgr,
    };
})();
