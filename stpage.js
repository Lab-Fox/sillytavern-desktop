// Named functions add-ons can run in a SillyTavern page (api.sillytavern.page).
// Only the functions below run: an add-on picks one by name and passes plain
// data, never code. They run in the page's own world, where SillyTavern's
// getContext() lives, and report back through a small call table the main
// process reads from (so the page gets no new bridge to the app).
import crypto from 'crypto';
import { settingsPage, extensionsPage, switchesPage } from './stsettings.js';
import { ownPage } from './stown.js';

// The book shown in the World Info editor, before another save goes out. What the
// user typed there is saved by SillyTavern itself within a second: waited for.
// Nothing is written from here: when the page's copy still differs from the
// file, the file is the newer one (edited on the phone, in another tab), and
// the page shows it again; a save of the old copy would undo those edits. (Its
// editor also fills in fields an entry doesn't have: that is no difference.)
const FLUSH_EDITOR = `const flushed = await (async () => {
            const sel = document.querySelector('#world_editor_select');
            const name = sel && sel.value !== '' ? (wi.world_names || [])[Number(sel.value)] : null;
            if (!name || !wi.worldInfoCache.has(name)) return null;
            const file = async () => { const r = await fetch('/api/worldinfo/get', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ name }), cache: 'no-cache' }); return r.ok ? r.json() : null; };
            const mine = () => JSON.stringify(wi.worldInfoCache.get(name));
            let disk = await file();
            if (!disk || JSON.stringify(disk) === mine()) return null;
            const known = window.__stDesktopBooks || (window.__stDesktopBooks = {});
            for (let k = 0; k < 9 && known[name] !== mine(); k++) {
                await new Promise(r => setTimeout(r, 150));
                disk = await file();
                if (!disk || JSON.stringify(disk) === mine()) return name;
            }
            const copy = wi.worldInfoCache.get(name), a = disk.entries || {}, b = copy.entries || {}, eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
            const filled = Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => b[k] && Object.keys(a[k]).every(f => eq(a[k][f], b[k][f])));
            if (filled) { known[name] = mine(); return null; }
            wi.worldInfoCache.set(name, disk);
            wi.reloadEditor(name);
            return null;
        })();`;

// One wrapper around the page's fetch: it hands a request that carries one of our signals to the one who asked (generate), and
// notes which provider a router names with an answer to the chat (window.__stDesktopUp: only the name, the model and the time).
// Everything else passes through as it is.
const TAPS = `(window.__stDesktopTaps ??= (() => {
            const map = new WeakMap(), own = window.fetch, seen = window.__stDesktopUp = [];
            const note = async (r, model, at) => {
                const from = r.clone().body.pipeThrough(new TextDecoderStream()).getReader(); let t = '';
                try {
                    while (t.length < 12000) { const { done, value } = await from.read(); t += value || ''; const m = /"provider":"([^"\\\\]{1,60})"/.exec(t); if (m) { seen.push({ model, by: m[1], at, end: Date.now() }); seen.splice(0, seen.length - 60); break; } if (done) break; }
                } finally { from.cancel().catch(() => {}); }
            };
            window.fetch = function (url, init) {
                const tap = init?.signal && map.get(init.signal), at = Date.now(), res = own.apply(this, arguments);
                if (!tap) {
                    if (typeof init?.body === 'string' && /chat-completions\\/generate$/.test(String(url?.url || url)) && /"chat_completion_source":"(openrouter|nanogpt|electronhub|aimlapi)"/.test(init.body)) res.then(r => { if (r.ok && r.body) return note(r, /"model":"([^"]+)"/.exec(init.body)?.[1] || '', at); }).catch(() => {});
                    return res;
                }
                return res.then(r => {
                    if (!r.ok) return r.clone().text().then(t => { tap(null, '', { status: r.status, says: r.statusText, text: t }); return r; }, () => r);
                    if (!r.body) return r;
                    const [a, b] = r.body.tee();
                    tap(b, String(r.headers.get('content-type') || ''));
                    return new Response(a, { status: r.status, statusText: r.statusText, headers: r.headers });
                });
            };
            return map;
        })())`;
// Which provider a router is asked for. s: SillyTavern's settings, over: those of a preset or profile that win.
const VIA = `((source, s, over = {}) => {
            const list = v => { try { return (Array.isArray(v) ? v : JSON.parse(v || '[]')).map(String); } catch { return []; } };
            if (source === 'openrouter') return { asks: list(over.openrouter_providers ?? s.openrouter_providers), others: (over.openrouter_allow_fallbacks ?? s.openrouter_allow_fallbacks) !== false };
            if (source === 'nanogpt') return { asks: [over.nanogpt_provider ?? s.nanogpt_provider].filter(Boolean).map(String), others: false };
            return null;
        })`;

// Each one: async (args, { chunk(data), signal }) => result. Page code: keep
// it to what SillyTavern's getContext() offers.
export const FUNCTIONS = {
    version: `async () => {
        const r = await fetch('/version', { cache: 'no-store' });
        const j = await r.json();
        // filterList: lorebook entries keep their character filter as a list of rules (1.20)
        const wi = await import('/scripts/world-info.js').catch(() => null);
        return { version: String(j.pkgVersion || ''), branch: String(j.gitBranch || ''), filterList: !!wi?.CHARACTER_FILTER_STATES };
    }`,
    profiles: `async ({ own = null } = {}) => {
        // Before its settings are loaded the list is empty: that isn't an answer.
        if ((await import('/script.js')).settingsReady === false) throw new Error('SillyTavern is still loading (or its welcome screen is open).');
        const c = SillyTavern.getContext();
        const cm = c.extensionSettings.connectionManager;
        const s = c.chatCompletionSettings || {};
        // Whether tool calls get through: the connections SillyTavern itself uses them with, and no
        // prompt post-processing that takes them out of the messages.
        const takes = (source, post) => ['openai', 'custom', 'mistralai', 'claude', 'openrouter', 'aimlapi', 'groq', 'cohere', 'deepseek', 'makersuite', 'vertexai', 'ai21', 'xai', 'pollinations', 'moonshot', 'fireworks', 'cometapi', 'chutes', 'electronhub', 'azure_openai', 'zai', 'siliconflow', 'nanogpt', 'workers_ai', 'minimax'].includes(source) && ['', 'none', 'merge_tools', 'semi_tools', 'strict_tools'].includes(String(post || ''));
        // (those that are held to a JSON schema by response_format)
        const holds = source => ['openai', 'azure_openai', 'custom', 'openrouter', 'nanogpt', 'mistralai', 'groq', 'fireworks', 'xai'].includes(source);
        const currentMaxContext = Number(s.openai_max_context) || 0, currentMaxReply = Number(s.openai_max_tokens) || 0;
        // The connection used when no profile is chosen.
        const api = String(s.chat_completion_source || '');
        const via = ${VIA};
        const current = { mode: 'cc', via: via(api, s), url: String((api === 'custom' ? s.custom_url : s.reverse_proxy) || ''), api, model: String(c.getChatCompletionModel?.() || ''), maxContext: currentMaxContext, maxReply: currentMaxReply, tools: takes(api, s.custom_prompt_post_processing), schema: holds(api) };
        // (what a connection of an add-on's own can do: stown.js)
        const ownCan = own ? { own: { tools: takes(own.source, own.post), schema: holds(own.source) } } : {};
        if (c.extensionSettings.disabledExtensions.includes('connection-manager') || !cm) return { available: false, profiles: [], selected: null, mainApi: c.mainApi, currentMaxContext, current, ...ownCan };
        let list = [];
        try { list = c.ConnectionManagerRequestService.getSupportedProfiles(); } catch { list = []; }
        // A profile's context size: text completion uses SillyTavern's text
        // context size; chat completion its preset's, else the current one.
        const sizeOf = p => {
            if (c.CONNECT_API_MAP?.[p.api]?.selected === 'textgenerationwebui') return Number(c.maxContext) || 0;
            const preset = p.preset ? c.getPresetManager('openai')?.getCompletionPresetByName(p.preset) : null;
            return Number(preset?.openai_max_context) || currentMaxContext;
        };
        // How long its replies may be, from the same places.
        const amount = Number((await import('/script.js')).amount_gen) || 0;
        const replyOf = p => (c.CONNECT_API_MAP?.[p.api]?.selected === 'textgenerationwebui' ? amount
            : Number((p.preset ? c.getPresetManager('openai')?.getCompletionPresetByName(p.preset) : null)?.openai_max_tokens) || currentMaxReply);
        return {
            available: true,
            profiles: list.map(p => ({ id: String(p.id), name: String(p.name || ''), api: String(p.api || ''), model: String(p.model || ''), preset: String(p.preset || ''), maxContext: sizeOf(p), maxReply: replyOf(p),
                tools: p.mode !== 'tc' && takes(c.CONNECT_API_MAP?.[p.api]?.source, p['prompt-post-processing'] ?? s.custom_prompt_post_processing), schema: p.mode !== 'tc' && holds(c.CONNECT_API_MAP?.[p.api]?.source),
                mode: p.mode === 'tc' ? 'tc' : 'cc', url: String(p['api-url'] || ''),
                via: p.mode === 'tc' ? null : via(c.CONNECT_API_MAP?.[p.api]?.source, s, { ...(p.preset ? c.getPresetManager('openai')?.getCompletionPresetByName(p.preset) : {}), ...(p['openrouter-providers'] ? { openrouter_providers: p['openrouter-providers'] } : {}) }), source: String(c.CONNECT_API_MAP?.[p.api]?.source || p.api || '') })),
            selected: cm.selectedProfile || null, mainApi: c.mainApi,
            others: Math.max(0, (cm.profiles || []).length - list.length), // (for APIs the co-pilot can't use)
            currentMaxContext, current, ...ownCan,
        };
    }`,
    tokenCount: `async ({ text } = {}) => ({ count: await SillyTavern.getContext().getTokenCountAsync(String(text ?? '')) })`,
    tokenCounts: `async ({ texts = [] } = {}) => {
        const c = SillyTavern.getContext();
        const counts = [];
        for (const t of Array.isArray(texts) ? texts.slice(0, 200) : []) counts.push(t ? await c.getTokenCountAsync(String(t)) : 0);
        return { counts };
    }`,
    // What is open: the chat, its character, the user's name.
    context: `async () => {
        const c = SillyTavern.getContext(), up = Math.round(performance.now());
        const ch = c.characterId !== undefined ? c.characters[c.characterId] : null;
        return {
            chatId: c.getCurrentChatId?.() || null,
            characterAvatar: ch?.avatar || null, characterName: ch?.name || null,
            groupId: c.groupId || null, messageCount: Array.isArray(c.chat) ? c.chat.length : 0,
            userName: String(c.name1 || ''), up,
        };
    }`,
    // What is open and in use right now, in a few words (names only, no texts).
    // The look of SillyTavern (its theme's colors and sizes, Custom CSS), and one that is being tried.
    look: `async () => {
        const S = await import('/script.js'), pu = (await import('/scripts/power-user.js')).power_user, t = document.getElementById('stdesk-look-try');
        const keys = ['main_text_color', 'italics_text_color', 'underline_text_color', 'quote_text_color', 'blur_tint_color', 'chat_tint_color', 'user_mes_blur_tint_color', 'bot_mes_blur_tint_color', 'shadow_color', 'border_color', 'blur_strength', 'shadow_width', 'font_scale', 'chat_width'];
        return { ready: !!S.settingsReady, theme: String(pu.theme || ''), themes: [...document.querySelectorAll('#themes option')].map(o => o.value), values: Object.fromEntries(keys.map(k => [k, pu[k] ?? null])),
            css: String(pu.custom_css || ''), cssOn: pu.custom_css_enabled !== false, trying: t ? JSON.parse(t.dataset.look) : null };
    }`,
    // Shows a look without saving anything (a reload takes it away); without an id: takes it back.
    lookTry: `async ({ id = null, values = {}, css = '' } = {}) => {
        document.getElementById('stdesk-look-try')?.remove();
        if (!id) return { trying: null };
        const NAMES = { main_text_color: ['--SmartThemeBodyColor'], italics_text_color: ['--SmartThemeEmColor'], underline_text_color: ['--SmartThemeUnderlineColor'], quote_text_color: ['--SmartThemeQuoteColor'], blur_tint_color: ['--SmartThemeBlurTintColor'], chat_tint_color: ['--SmartThemeChatTintColor'],
            user_mes_blur_tint_color: ['--SmartThemeUserMesBlurTintColor'], bot_mes_blur_tint_color: ['--SmartThemeBotMesBlurTintColor'], shadow_color: ['--SmartThemeShadowColor'], border_color: ['--SmartThemeBorderColor'], blur_strength: ['--blurStrength'], shadow_width: ['--shadowWidth'], font_scale: ['--fontScale'], chat_width: ['--sheldWidth', 'vw'] };
        const vars = Object.entries(values).filter(([k]) => NAMES[k]).map(([k, v]) => NAMES[k][0] + ': ' + v + (NAMES[k][1] || '') + ' !important;').join(' ');
        const s = document.createElement('style'), own = document.getElementById('custom-style');
        s.id = 'stdesk-look-try'; s.dataset.look = JSON.stringify({ id, values, css }); s.textContent = ':root:root { ' + vars + ' }\\n' + css;
        if (own) own.after(s); else document.head.append(s); // (where the CSS will stand when it is kept)
        await new Promise(r => setTimeout(r, 60));
        const seen = q => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return !e || (r.width > 4 && r.height > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })); };
        return { trying: id, lost: [['#send_textarea', 'the message box'], ['#chat', 'the chat']].filter(([q]) => !seen(q)).map(x => x[1]) };
    }`,
    // Sets a look through SillyTavern's own controls and saves it; saveAs: also as a theme of that name.
    // The page anew (a new extension starts only then). Not in the middle of a reply or an unsaved edit.
    reloadPage: `async () => {
        const s = await import('/script.js');
        if (s.isGenerating?.() || document.body.dataset.generating) return { refused: 'The AI is still answering. Try again when it has finished.' };
        if (document.querySelector('#curEditTextarea')) return { refused: 'A message is being edited. Save it first.' };
        if (s.settingsReady) await s.saveSettings(); setTimeout(() => location.reload(), 60);
        return { ok: true };
    }`,
    // Every setting in SillyTavern's panels, one of them, or one set as by hand; and its extensions (stsettings.js).
    settings: String(settingsPage),
    extensions: String(extensionsPage),
    switches: String(switchesPage),
    ownConnection: String(ownPage),
    // SillyTavern's own switch for an extension; the page is loaded anew by the user. A page that isn't ready says nothing.
    extensionSwitch: `async ({ name, on }) => {
        const s = await import('/script.js'), e = await import('/scripts/extensions.js');
        if (!s.settingsReady) return { ok: false };
        if (!e.extensionNames.includes(name)) return { refused: 'SillyTavern doesn\\'t know that extension: reload its page first.' };
        const off = e.extension_settings.disabledExtensions.includes(name);
        if (off === !!on) await (on ? e.enableExtension : e.disableExtension)(name, false);
        return { ok: true };
    }`,
    lookSet: `async ({ values = {}, css = null, theme = null, saveAs = null } = {}) => {
        const S = await import('/script.js'), P = await import('/scripts/power-user.js'), pu = P.power_user, $ = window.jQuery;
        if (!S.settingsReady) return { refused: 'SillyTavern is still starting.' };
        const PICK = { main_text_color: 'main-text', italics_text_color: 'italics', underline_text_color: 'underline', quote_text_color: 'quote', blur_tint_color: 'blur-tint', chat_tint_color: 'chat-tint', user_mes_blur_tint_color: 'user-mes-blur-tint', bot_mes_blur_tint_color: 'bot-mes-blur-tint', shadow_color: 'shadow', border_color: 'border' };
        const SLIDE = { blur_strength: '#blur_strength', shadow_width: '#shadow_width', font_scale: '#font_scale', chat_width: '#chat_width_slider' };
        for (const [k, v] of Object.entries(values)) {
            const pick = PICK[k] && document.getElementById(PICK[k] + '-color-picker');
            if (pick) { pick.setAttribute('color', v); pick.dispatchEvent(new CustomEvent('change', { detail: { rgba: v } })); if (pu[k] !== v) return { refused: 'SillyTavern did not take the color ' + k + '.' }; }
            else if (SLIDE[k]) { $(SLIDE[k]).val(v).trigger('input', { forced: true }).trigger('mouseup'); pu[k] = Number(v); }
        }
        for (const [k, name] of [['blur_strength', '--blurStrength'], ['shadow_width', '--shadowWidth'], ['font_scale', '--fontScale']]) if (k in values) document.documentElement.style.setProperty(name, String(values[k]));
        if (css !== null) $('#customCSS').val(css).trigger('input');
        document.getElementById('stdesk-look-try')?.remove();
        if (saveAs) {
            const input = document.querySelector('#ui_preset_import_file');
            if (!input) return { refused: 'This SillyTavern has no place to import a theme.' };
            const d = new DataTransfer(); d.items.add(new File([JSON.stringify(P.getThemeObject(saveAs))], saveAs + '.json', { type: 'application/json' })); input.files = d.files; $(input).trigger('change');
            const has = () => [...document.querySelectorAll('#themes option')].some(o => o.value === saveAs);
            for (let i = 0; i < 100 && !has(); i++) await new Promise(r => setTimeout(r, 50));
            if (has()) theme = saveAs;
        }
        if (theme !== null) { $('#themes').val(theme); pu.theme = theme; }
        await S.saveSettings();
        return { ok: true, theme: pu.theme };
    }`,
    // The colors of SillyTavern's theme as [r, g, b, a], for a panel beside it.
    theme: `() => {
        const s = getComputedStyle(document.documentElement), x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
        const of = name => {
            const v = s.getPropertyValue(name).trim();
            if (!v || !CSS.supports('color', v)) return null;
            x.clearRect(0, 0, 1, 1); x.fillStyle = v; x.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data;
            return [r, g, b, a / 255];
        };
        return { text: of('--SmartThemeBodyColor'), back: of('--SmartThemeBlurTintColor'), accent: of('--SmartThemeQuoteColor'), line: of('--SmartThemeBorderColor') };
    }`,
    now: `async () => {
        const s = await import('/script.js'), P = await import('/scripts/personas.js'), wi = await import('/scripts/world-info.js');
        const c = SillyTavern.getContext(), pu = c.powerUserSettings;
        const group = c.groupId ? c.groups.find(g => g.id === c.groupId) : null;
        const ch = !group && c.characterId !== undefined ? c.characters[c.characterId] : null;
        const g = window.__stDesktopGen, taps = ${TAPS}, cs = c.chatCompletionSettings || {}, src = String(cs.chat_completion_source || ''), via = ${VIA};
        const persona = P.user_avatar || null;
        // The lorebooks SillyTavern looks in for this chat: global, the character's, the chat's, the persona's.
        // (in a group: those of every member, each is used while that one speaks)
        const who = group ? (group.members || []).map(a => c.characters.find(x => x.avatar === a)).filter(Boolean) : ch ? [ch] : [];
        const own = who.flatMap(x => [x.data?.extensions?.world, ...(wi.world_info?.charLore?.find(l => l.name === x.avatar.replace(/[.][^.]+$/, ''))?.extraBooks || [])]);
        const books = [...(wi.selected_world_info || []), ...own, c.chatMetadata?.world_info, pu.persona_description_lorebook].filter(x => x && c.getWorldInfoNames().includes(x)).map(String);
        return {
            chatId: c.getCurrentChatId?.() || null, messageCount: Array.isArray(c.chat) ? c.chat.length : 0,
            characterName: ch?.name || null, characterAvatar: ch?.avatar || null,
            groupName: group ? String(group.name || '') : null, members: group ? (group.members || []).map(a => c.characters.find(x => x.avatar === a)?.name).filter(Boolean) : [],
            personaName: String(c.name1 || ''), personaAvatar: persona,
            preset: c.getPresetManager('openai')?.getSelectedPresetName?.() || null, mainApi: String(c.mainApi || ''),
            // How the chat reaches its AI (names only), and what happens to the prompt on the way
            connection: c.mainApi === 'openai' ? { source: String(c.chatCompletionSettings?.chat_completion_source || ''), model: String(c.getChatCompletionModel?.() || ''), post: String(c.chatCompletionSettings?.custom_prompt_post_processing ?? ''), squash: !!c.chatCompletionSettings?.squash_system_messages,
                // (where it goes, and who answered last behind a router, as far as it was named)
                url: String((src === 'custom' ? cs.custom_url : cs.reverse_proxy) || ''), via: via(src, cs), by: (window.__stDesktopUp || []).findLast(x => x.model === String(c.getChatCompletionModel?.() || ''))?.by || '',
                profile: String((c.extensionSettings?.disabledExtensions || []).includes('connection-manager') ? '' : (c.extensionSettings?.connectionManager?.profiles || []).find(p => p.id === c.extensionSettings.connectionManager.selectedProfile)?.name || ''),
                // (what this model takes, as far as SillyTavern+ knows it: page/modelfit.js)
                fit: (() => { const f = window.__stDesktopPageKit?.parts?.modelfit?.state?.(), n = f?.on ? f.now : null; return n?.model ? { no: Object.entries(n.fields || {}).filter(([, x]) => x.use === false).map(([k]) => k), effort: Array.isArray(n.effort) ? n.effort : null } : null; })() } : null,
            textApi: c.mainApi === 'openai' ? null : { type: String(c.mainApi === 'textgenerationwebui' ? c.textCompletionSettings?.type || '' : c.mainApi || ''), model: String(c.onlineStatus && c.onlineStatus !== 'no_connection' ? c.onlineStatus : ''), context: String(c.powerUserSettings?.context?.preset || ''), instruct: c.powerUserSettings?.instruct?.enabled ? String(c.powerUserSettings.instruct.preset || '') : '', sysprompt: c.powerUserSettings?.sysprompt?.enabled ? String(c.powerUserSettings.sysprompt.name || '') : '' },
            lorebooks: [...new Set(books)],
            generating: !!(s.isGenerating?.() || (g && g.on && Date.now() - g.at < 30000)),
        };
    }`,
    // What the user has, for the start of a co-pilot session: counts and the
    // names worth knowing (last used first), never any text.
    overview: `async ({ characters = 10, lorebooks = 15, presets = 15, personas = 10 } = {}) => {
        const c = SillyTavern.getContext(), pu = c.powerUserSettings, wi = await import('/scripts/world-info.js');
        const when = x => Number(x.date_last_chat) || 0;
        const recent = c.characters.filter(x => when(x) > 0).sort((a, b) => when(b) - when(a)).slice(0, characters).map(x => ({ avatar: x.avatar, name: String(x.name || '') }));
        const books = c.getWorldInfoNames(), on = new Set(wi.selected_world_info || []);
        const pm = c.getPresetManager('openai');
        const names = pm?.getAllPresets?.() || [], selected = pm?.getSelectedPresetName?.() || null;
        // The selected preset, the ones the Connection Profiles use, then the rest.
        const E = await import('/scripts/extensions.js').catch(() => null), offExt = new Set(c.extensionSettings.disabledExtensions || []);
        const inUse = new Set((c.extensionSettings.connectionManager?.profiles || []).filter(p => p.mode !== 'tc').map(p => p.preset));
        const rank = n => (n === selected ? 0 : inUse.has(n) ? 1 : 2);
        const all = Object.entries(pu.personas || {});
        return {
            characters: { count: c.characters.length, recent }, groups: (c.groups || []).length,
            lorebooks: { count: books.length, list: books.slice().sort((a, b) => on.has(b) - on.has(a)).slice(0, lorebooks).map(name => ({ name: String(name), active: on.has(name) })) },
            presets: { count: names.length, list: names.slice().sort((a, b) => rank(a) - rank(b)).slice(0, presets).map(name => ({ name: String(name), selected: name === selected })) },
            extensions: (E?.extensionNames || []).filter(x => x.startsWith('third-party/') && !offExt.has(x)).map(x => String(E.getExtensionManifest?.(x)?.display_name || x.slice(12)).slice(0, 60)),
            profiles: offExt.has('connection-manager') ? [] : (c.extensionSettings.connectionManager?.profiles || []).map(p => ({ name: String(p.name || ''), model: String(p.model || '') })),
            personas: { count: all.length, list: all.slice(0, personas).map(([avatar, name]) => ({ avatar, name: String(name || '') })) },
        };
    }`,
    // Messages of the open chat by index, at most 500 per call.
    chatMessages: `async ({ from = 0, to, full = false, thinking = '' } = {}) => {
        const c = SillyTavern.getContext();
        const chat = Array.isArray(c.chat) ? c.chat : [];
        const a = Math.max(0, Math.floor(Number(from)) || 0);
        const b = Math.min(chat.length - 1, to == null ? chat.length - 1 : Math.floor(Number(to)), a + 499);
        const messages = [];
        for (let i = a; i <= b; i++) {
            const m = chat[i] || {};
            // (full: also what tells two messages apart, and a translation shown instead of the text; thinking: 'size' or 'text' of what the AI thought before it)
            const thought = thinking && !m.is_user && typeof m.extra?.reasoning === 'string' ? m.extra.reasoning.trim() : '';
            messages.push({ index: i, name: String(m.name || ''), isUser: !!m.is_user, isSystem: !!m.is_system, text: String(m.mes ?? ''), ...(thinking ? { thinks: thought.length, ...(thinking === 'text' ? { thinking: thought } : {}) } : {}), ...(full ? { date: m.send_date ?? null, shownAs: m.extra?.display_text ?? null, type: m.extra?.type ?? null,
                // (the shown swipe, when it says something else than the message)
                swipe: typeof m.swipes?.[m.swipe_id] === 'string' && m.swipes[m.swipe_id] !== m.mes ? m.swipes[m.swipe_id] : null } : {}) });
        }
        // (how thinking is written there: User Settings → Reasoning, the marks as they are sent)
        const f = thinking === 'text' ? c.powerUserSettings?.reasoning : null, mark = v => { try { return String(c.substituteParams(String(v ?? ''))); } catch { return String(v ?? ''); } };
        return { chatId: c.getCurrentChatId?.() || null, total: chat.length, messages, ...(f ? { thinkFormat: { prefix: mark(f.prefix), suffix: mark(f.suffix) } } : {}) };
    }`,
    // A character's card fields as stored (no macros replaced).
    character: `async ({ avatar } = {}) => {
        const c = SillyTavern.getContext();
        const i = c.characters.findIndex(x => x.avatar === avatar);
        if (i < 0) throw new Error('No such character.');
        await c.unshallowCharacter?.(i);
        const ch = c.characters[i], d = ch.data || {};
        const s = v => String(v ?? '');
        return {
            avatar: ch.avatar, name: s(ch.name),
            description: s(d.description ?? ch.description), personality: s(d.personality ?? ch.personality),
            scenario: s(d.scenario ?? ch.scenario), first_mes: s(d.first_mes ?? ch.first_mes), mes_example: s(d.mes_example ?? ch.mes_example),
            alternate_greetings: Array.isArray(d.alternate_greetings) ? d.alternate_greetings.map(s) : [],
            creator_notes: s(d.creator_notes ?? ch.creatorcomment), system_prompt: s(d.system_prompt), post_history_instructions: s(d.post_history_instructions),
            tags: Array.isArray(d.tags) ? d.tags.map(s) : [],
            // The Character's Note (a text put into the chat at a depth), and the linked lorebook.
            character_note: s(d.extensions?.depth_prompt?.prompt), character_note_depth: Number(d.extensions?.depth_prompt?.depth ?? 4), character_note_role: s(d.extensions?.depth_prompt?.role || 'system'),
            lorebook: s(d.extensions?.world), embeddedEntries: Array.isArray(d.character_book?.entries) ? d.character_book.entries.length : 0,
        };
    }`,
    // A persona: avatar null = the one in use now.
    persona: `async ({ avatar = null } = {}) => {
        const c = SillyTavern.getContext();
        const pu = c.powerUserSettings;
        if (avatar == null) return { avatar: null, name: String(c.name1 || ''), description: String(pu.persona_description || '') };
        if (!Object.hasOwn(pu.personas || {}, avatar)) throw new Error('No such persona.');
        return { avatar, name: String(pu.personas[avatar] || ''), description: String(pu.persona_descriptions?.[avatar]?.description || '') };
    }`,
    // A chat completion preset: its settings, prompts and their order. name null = the selected one.
    preset: `async ({ name = null } = {}) => {
        const c = SillyTavern.getContext();
        const pm = c.getPresetManager('openai');
        const n = name ?? pm?.getSelectedPresetName?.();
        const p = n ? pm?.getCompletionPresetByName(n) : null;
        if (!p) throw new Error('No such preset.');
        return { name: n, preset: JSON.parse(JSON.stringify(p)) };
    }`,
    lorebook: `async ({ name } = {}) => {
        const c = SillyTavern.getContext();
        if (!c.getWorldInfoNames().includes(name)) throw new Error('No such lorebook.');
        const data = await c.loadWorldInfo(name);
        const entries = Object.values(data?.entries || {}).map(e => ({
            uid: e.uid, keys: Array.isArray(e.key) ? e.key.map(String) : [], secondaryKeys: Array.isArray(e.keysecondary) ? e.keysecondary.map(String) : [],
            comment: String(e.comment || ''), content: String(e.content || ''), constant: !!e.constant, disabled: !!e.disable,
            order: Number(e.order) || 0, position: Number(e.position) || 0,
            // the rest as SillyTavern keeps it (the co-pilot shows what isn't as usual)
            raw: Object.fromEntries(['position', 'depth', 'role', 'outletName', 'keysecondary', 'selective', 'selectiveLogic', 'probability', 'useProbability', 'scanDepth', 'caseSensitive', 'matchWholeWords',
                'group', 'groupWeight', 'sticky', 'cooldown', 'delay', 'excludeRecursion', 'preventRecursion', 'characterFilter'].filter(k => e[k] !== undefined).map(k => [k, e[k]])),
        }));
        return { name, entries };
    }`,
    // What else goes into the open chat's prompt: where its lorebooks come
    // from, World Info's settings, the Author's Note, the Character's Note and
    // the persona's place. Read only.
    chatDetails: `async () => {
        const wi = await import('/scripts/world-info.js'), P = await import('/scripts/personas.js');
        const c = SillyTavern.getContext(), pu = c.powerUserSettings, md = c.chatMetadata || {};
        const group = c.groupId ? c.groups.find(g => g.id === c.groupId) : null;
        const ch = !group && c.characterId !== undefined ? c.characters[c.characterId] : null;
        const who = group ? (group.members || []).map(a => c.characters.find(x => x.avatar === a)).filter(Boolean) : ch ? [ch] : [];
        const names = c.getWorldInfoNames();
        const books = [];
        const add = (name, from) => { if (name) books.push({ name: String(name), from, exists: names.includes(name) }); };
        for (const n of wi.selected_world_info || []) add(n, 'World Info (every chat)');
        for (const x of who) {
            add(x.data?.extensions?.world, 'linked to the character ' + x.name);
            for (const n of wi.world_info?.charLore?.find(l => l.name === x.avatar.replace(/[.][^.]+$/, ''))?.extraBooks || []) add(n, 'extra lorebook of ' + x.name);
        }
        add(md.world_info, 'linked to this chat');
        add(pu.persona_description_lorebook, 'linked to the persona in use');
        const depthOf = v => (v === undefined || v === null ? null : Number(v));
        const note = ch?.data?.extensions?.depth_prompt;
        // (the Author's Note panel keeps one per character too; groups don't use it)
        const own = ch ? (c.extensionSettings?.note?.chara || []).find(x => x.name === ch.avatar.replace(/[.][^.]+$/, '')) : null;
        return {
            chatId: c.getCurrentChatId?.() || null, books,
            settings: { scanDepth: wi.world_info_depth, budgetPercent: wi.world_info_budget, budgetCap: wi.world_info_budget_cap, recursive: !!wi.world_info_recursive, maxRecursionSteps: wi.world_info_max_recursion_steps,
                minActivations: wi.world_info_min_activations, caseSensitive: !!wi.world_info_case_sensitive, matchWholeWords: !!wi.world_info_match_whole_words, includeNames: !!wi.world_info_include_names },
            authorsNote: { text: String(md.note_prompt || ''), everyMessages: depthOf(md.note_interval), position: depthOf(md.note_position), depth: depthOf(md.note_depth), role: depthOf(md.note_role), ...(own?.useChara && own.prompt ? { character: { text: String(own.prompt), how: Number(own.position) || 0 } } : {}) },
            characterNote: note?.prompt ? { text: String(note.prompt), depth: Number(note.depth ?? 4), role: String(note.role || 'system') } : null,
            persona: { name: String(c.name1 || ''), avatar: P.user_avatar || null, position: Number(pu.persona_description_position ?? 0), depth: Number(pu.persona_description_depth ?? 4) },
        };
    }`,
    // SillyTavern's own lorebook scan for the next reply, as a dry run: which
    // entries would fire now. With book and uid: that entry, and what keeps
    // it from firing. Nothing is sent or saved.
    // text: this message instead of the chat's; keys: only whether these would be found.
    loreScan: `async ({ book = null, uid = null, text: given = null, keys = null } = {}) => {
        const wi = await import('/scripts/world-info.js'), S = await import('/script.js'), an = await import('/scripts/authors-note.js');
        for (const f of ['checkWorldInfo', 'getSortedEntries', 'loadWorldInfo']) if (typeof wi[f] !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const c = SillyTavern.getContext();
        if (!c.getCurrentChatId?.()) throw new Error('No chat is open.');
        const pu = c.powerUserSettings, ch = !c.groupId && c.characterId !== undefined ? c.characters[c.characterId] : null, d = ch?.data || {};
        // (nothing that writes a variable: a look must not change the chat)
        const tame = t => String(t ?? '').replace(/{{\\s*(?:(?:set|add|inc|dec|delete|flush)(?:global)?var|[.$])/gi, '{{//');
        const sub = t => { try { return c.substituteParams(tame(t)); } catch { return String(t ?? ''); } };
        // The messages as SillyTavern scans them: newest first, hidden ones left out.
        const seen = given ? [{ i: -1, m: { name: c.name1, mes: given } }] : (c.chat || []).map((m, i) => ({ i, m })).filter(x => x.m && !x.m.is_system);
        const lines = seen.map(x => (wi.world_info_include_names ? x.m.name + ': ' + x.m.mes : String(x.m.mes ?? ''))).reverse();
        const scanData = { personaDescription: sub(pu.persona_description), characterDescription: sub(d.description), characterPersonality: sub(d.personality), characterDepthPrompt: sub(d.extensions?.depth_prompt?.prompt),
            scenario: sub(d.scenario), creatorNotes: sub(d.creator_notes), trigger: 'normal' };
        // (even a dry run writes what fired for the Author's Note into the note: put back)
        const NOTE = an.NOTE_MODULE_NAME || '2_floating_prompt';
        const kept = c.extensionPrompts?.[NOTE] ? { ...c.extensionPrompts[NOTE] } : null;
        let r;
        try { r = await wi.checkWorldInfo(lines, S.getMaxPromptTokens?.() || S.getMaxContextSize?.() || 4096, true, scanData); } finally { if (kept) c.extensionPrompts[NOTE] = kept; }
        const all = await wi.getSortedEntries();
        const depth = e => Number(e.scanDepth ?? wi.world_info_depth);
        // Where a key stands (for the reason): the same rules as SillyTavern's, on the messages it scans.
        const hit = (key, e) => {
            const text = sub(key).trim();
            if (!text) return null;
            const re = wi.parseRegexFromString?.(text);
            const cs = e.caseSensitive ?? wi.world_info_case_sensitive, whole = e.matchWholeWords ?? wi.world_info_match_whole_words;
            const esc = s => s.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
            const test = s => {
                if (re) return new RegExp(re.source, re.flags.replace('g', '')).test(s);
                const a = cs ? s : s.toLowerCase(), b = cs ? text : text.toLowerCase();
                return whole && b.split(/\\s+/).length === 1 ? new RegExp('(?:^|\\\\W)' + esc(b) + '(?:$|\\\\W)').test(a) : a.includes(b);
            };
            const n = Math.min(depth(e), lines.length);
            for (let k = 0; k < n; k++) if (test(lines[k])) return { message: seen[seen.length - 1 - k].i };
            for (let k = n; k < lines.length; k++) if (test(lines[k])) return { message: seen[seen.length - 1 - k].i, tooFar: true };
            return null;
        };
        if (keys) { const e = (uid !== null && all.find(x => x.world === book && x.uid === uid)) || {}; return { chatId: c.getCurrentChatId(), ...(given ? { text: true } : {}), keys: keys.map(k => { const h = hit(k, e); return { key: String(k), hit: h && !h.tooFar ? h : null, far: h?.tooFar ? h.message : null }; }) }; }
        // Sticky and cooldown: SillyTavern's dry run doesn't look at them, so they are
        // read here from what the chat keeps (book.uid: from which message to which).
        const timed = (kind, e) => {
            const x = c.chatMetadata?.timedWorldInfo?.[kind]?.[e.world + '.' + e.uid];
            if (!x || !e[kind] || (e.hash !== undefined && String(x.hash) !== String(e.hash)) || (lines.length <= Number(x.start) && !x.protected)) return null;
            return Number(x.end) - lines.length;
        };
        const sticks = e => Math.max(0, timed('sticky', e) ?? 0);
        // (a sticky entry whose time is over starts its cooldown right then)
        const cools = e => { const s = timed('sticky', e); return s > 0 ? 0 : s !== null && e.cooldown ? Number(e.cooldown) : Math.max(0, timed('cooldown', e) ?? 0); };
        const waits = e => Number(e.delay) > 0 && lines.length < Number(e.delay);
        const why = e => {
            if (String(e.content || '').startsWith('@@activate') || (e.decorators || []).includes('@@activate')) return 'its text starts with @@activate';
            if (e.constant) return 'constant';
            if (sticks(e)) return 'it is sticky: it fired a short while ago and stays for ' + sticks(e) + ' more messages';
            for (const key of e.key || []) { const h = hit(key, e); if (h && !h.tooFar) return 'the key "' + key + '" is in message ' + h.message; }
            if (Number(wi.world_info_min_activations) > 0) for (const key of e.key || []) { const h = hit(key, e); if (h) return 'the key "' + key + '" is in message ' + h.message + ' (SillyTavern looks further back here until ' + wi.world_info_min_activations + ' entries fire)'; }
            return 'a key is in another entry that fired, or in the card or persona';
        };
        const short = e => ({ book: String(e.world), uid: e.uid, comment: String(e.comment || '') });
        const fired = [...(r.allActivatedEntries || [])].filter(e => !cools(e));
        for (const e of all) if (sticks(e) && !e.disable && !waits(e) && !fired.some(x => x.world === e.world && x.uid === e.uid)) fired.push(e);
        // In a group the lorebooks linked to a member are used only while that one speaks.
        const group = c.groupId ? c.groups.find(g => g.id === c.groupId) : null;
        const common = new Set([...(wi.selected_world_info || []), c.chatMetadata?.world_info, pu.persona_description_lorebook].filter(Boolean));
        const members = (group?.members || []).map(a => c.characters.find(x => x.avatar === a)).filter(Boolean).map(x => ({ name: String(x.name || ''),
            books: [...new Set([x.data?.extensions?.world, ...(wi.world_info?.charLore?.find(l => l.name === x.avatar.replace(/[.][^.]+$/, ''))?.extraBooks || [])])].filter(b => b && !common.has(b)).map(String) }));
        const out = { ...(group ? { members } : {}), ...(given ? { text: true } : {}), chatId: c.getCurrentChatId(), scanned: Math.min(wi.world_info_depth, lines.length), entries: all.length, fired: fired.map(e => ({ ...short(e), position: Number(e.position) || 0, why: why(e) })) };
        if (book !== null && uid !== null) {
            if (!c.getWorldInfoNames().includes(book)) throw new Error('No such lorebook.');
            const e = Object.values((await wi.loadWorldInfo(book))?.entries || {}).find(x => x && x.uid === uid);
            if (!e) throw new Error('The lorebook ' + book + ' has no entry ' + uid + '.');
            const speaker = members.filter(m => m.books.includes(book)).map(m => m.name).join(' or ');
            const active = all.some(x => x.world === book) || !!speaker;
            const own = all.find(x => x.world === book && x.uid === uid) || { ...e, world: book };
            // reasons: what keeps it from firing; notes: what else to know about it
            const reasons = [], notes = [];
            if (!active) reasons.push('its lorebook is not active in this chat');
            if (e.disable) reasons.push('it is disabled');
            if (!String(e.content || '').trim()) reasons.push('it has no content');
            if (String(e.content || '').startsWith('@@dont_activate') || (own.decorators || []).includes('@@dont_activate')) reasons.push('its text starts with @@dont_activate');
            if (cools(own)) reasons.push('it is cooling down: it fired a short while ago and can fire again in ' + cools(own) + ' more messages');
            if (waits(e)) reasons.push('it waits until the chat has ' + e.delay + ' messages');
            if (e.delayUntilRecursion) reasons.push('it can only be fired by another entry');
            if (!e.constant && !sticks(own) && !String(e.content || '').startsWith('@@activate')) {
                const hits = (e.key || []).map(k => [k, hit(k, e)]);
                if (!hits.length) reasons.push('it has no keys');
                else if (!hits.some(([, h]) => h && !h.tooFar)) {
                    const far = hits.find(([, h]) => h?.tooFar);
                    reasons.push('none of its keys is in the last ' + depth(e) + ' messages that are searched' + (far ? ' (the key "' + far[0] + '" was last in message ' + far[1].message + ')' : ''));
                } else if (e.selective !== false && (e.keysecondary || []).length) {
                    const got = e.keysecondary.map(k => { const h = hit(k, e); return !!h && !h.tooFar; }), logic = Number(e.selectiveLogic) || 0;
                    const ok = logic === 0 ? got.some(Boolean) : logic === 1 ? got.some(x => !x) : logic === 2 ? !got.some(Boolean) : got.every(Boolean);
                    if (!ok) reasons.push('its secondary keys do not fit (' + ['and_any: one of them must be there', 'not_all: at least one must be missing', 'not_any: none may be there', 'and_all: all must be there'][logic] + ')');
                }
            }
            if (e.useProbability !== false && Number(e.probability ?? 100) < 100) notes.push('it fires only ' + Number(e.probability) + '% of the time');
            if (Number(e.cooldown) > 0 && !cools(own)) notes.push('it has a cooldown of ' + e.cooldown + ' messages after it fired');
            // The character filter: a list of rules from 1.20 on, before that { isExclude, names, tags }.
            const cf = Array.isArray(e.characterFilter) ? null : e.characterFilter;
            let speaks = '';
            if (Array.isArray(e.characterFilter) && e.characterFilter.length) {
                const stem = a => String(a || '').replace(/[.][^.]+$/, ''), nameOf = n => c.characters.find(x => stem(x.avatar) === n)?.name || n;
                const me = (await import('/scripts/personas.js').catch(() => null))?.user_avatar || '';
                const rules = e.characterFilter.map(x => ({ type: x.type, name: String(x.name || ''), state: x.state || (x.exclude ? 'excluded' : 'oneOf') }));
                const say = x => x.type === 'character' ? nameOf(x.name) : x.type === 'persona' ? 'your persona ' + (pu.personas?.[x.name] || x.name) : 'characters with the tag ' + ((c.tags || []).find(t => t.id === x.name)?.name || x.name);
                const fits = (x, a) => x.type === 'character' ? stem(a) === x.name : x.type === 'tag' ? (c.tagMap?.[a] || []).includes(x.name) : x.type === 'persona' ? x.name === me : false;
                const of = s => rules.filter(x => x.state === s), one = of('oneOf'), must = of('required'), no = of('excluded');
                const pass = a => !no.some(x => fits(x, a)) && must.every(x => fits(x, a)) && (!one.length || one.some(x => fits(x, a)));
                const text = [one.length ? one.map(say).join(', ') : '', must.length ? (one.length ? 'and must be ' : '') + must.map(say).join(' and ') : '', no.length ? (one.length || must.length ? 'but not ' : 'all characters but ') + no.map(say).join(', ') : ''].filter(Boolean).join(' ');
                const speak = (group ? (group.members || []) : ch ? [ch.avatar] : []).filter(pass);
                // (a persona rule keeps it out whoever speaks: that is the reason then)
                const mine = 'you are ' + (pu.personas?.[me] || c.name1) + ' now', wrong = [...must, ...(one.length && one.every(x => x.type === 'persona') ? one : [])].filter(x => x.type === 'persona' && !fits(x)), off = no.find(x => x.type === 'persona' && fits(x));
                if (off) reasons.push('it is not for ' + say(off) + ', and ' + mine);
                else if (wrong.length) reasons.push('it needs ' + wrong.map(say).join(' or ') + ', and ' + mine);
                else if (!speak.length) reasons.push('it is only for ' + text + (group ? ', and nobody of them is in this group' : ''));
                else if (group) speaks = speak.map(a => nameOf(stem(a))).join(' or ');
            }
            if (cf?.names?.length) {
                // (SillyTavern compares with the one who speaks: in a group, whoever it is then)
                const stem = a => String(a || '').replace(/[.][^.]+$/, ''), called = n => c.characters.find(x => stem(x.avatar) === n)?.name || n;
                const speak = (group ? (group.members || []) : ch ? [ch.avatar] : []).map(stem).filter(a => cf.names.includes(a) !== !!cf.isExclude);
                const text = (cf.isExclude ? 'all characters but ' : '') + cf.names.map(called).join(', ');
                if (!speak.length) reasons.push('it is only for ' + text + (group ? ', and nobody of them is in this group' : ''));
                else if (group) speaks = speak.map(called).join(' or ');
            }
            if (cf && (cf.tags || []).length) notes.push('it is ' + (cf.isExclude ? 'not for' : 'only for') + ' characters with certain tags');
            if ((e.triggers || []).length) notes.push('it fires only for these kinds of replies: ' + e.triggers.join(', '));
            if (e.group) notes.push('only one entry of its group "' + e.group + '" fires at a time');
            if (e.position === 7) notes.push('it goes to the outlet "' + (e.outletName || '') + '": its text is only where {{outlet::' + (e.outletName || 'name') + '}} stands');
            // (the scan knows best; a member's lorebook isn't in it: there the reasons decide)
            // (a member's lorebook and a filter: only who fits both)
            const both = speaker && speaks ? speaks.split(' or ').filter(n => speaker.split(' or ').includes(n)).join(' or ') : speaker || speaks;
            if (speaker && speaks && !both) reasons.push('its lorebook belongs to ' + speaker + ', and it is only for ' + speaks);
            const turn = both || speaker, fires = turn ? !reasons.length : fired.some(x => x.world === book && x.uid === uid);
            out.entry = { ...short(own), fires, why: fires ? why(own) : null, reasons: [...(fires ? [] : reasons), ...notes], ...(turn ? { speaker: turn } : {}) };
        }
        return out;
    }`,
    // The entries of the lorebooks active in this chat, as SillyTavern would scan
    // them (macros filled in), with its settings. content: their texts too.
    loreEntries: `async ({ content = false } = {}) => {
        const wi = await import('/scripts/world-info.js'), c = SillyTavern.getContext();
        if (typeof wi.getSortedEntries !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        if (!c.getCurrentChatId?.()) throw new Error('No chat is open.');
        // Only the names are filled in. (SillyTavern's own macros can write: {{setvar}} in an
        // entry that never fired would change the chat's variables just by being looked at.)
        const sub = t => String(t ?? '').replace(/{{user}}|<USER>/gi, () => c.name1).replace(/{{char}}|<BOT>|<CHAR>/gi, () => c.name2);
        // (a text may begin with decorator lines, @@activate: they are never sent)
        const body = t => String(t ?? '').replace(/^(?:@@[^\\n]*\\n)+/, '');
        const all = [...await wi.getSortedEntries()], had = new Set(all.map(e => e.world)), group = c.groupId ? c.groups.find(g => g.id === c.groupId) : null;
        // (in a group, a member's lorebooks count while that one speaks)
        for (const a of group?.members || []) {
            const x = c.characters.find(y => y.avatar === a);
            for (const b of [x?.data?.extensions?.world, ...(wi.world_info?.charLore?.find(l => l.name === String(a).replace(/[.][^.]+$/, ''))?.extraBooks || [])]) {
                if (!b || had.has(b)) continue;
                had.add(b);
                for (const e of Object.values((await wi.loadWorldInfo(b))?.entries || {})) all.push({ ...e, world: b });
            }
        }
        // (what else makes an entry fire, besides its keys in the messages)
        const LOOKS = ['matchPersonaDescription', 'matchCharacterDescription', 'matchCharacterPersonality', 'matchCharacterDepthPrompt', 'matchScenario', 'matchCreatorNotes'];
        const ways = e => [e.vectorized && 'Vector Storage', ((e.decorators || []).includes('@@activate') || String(e.content || '').startsWith('@@activate')) && 'its @@activate line', LOOKS.some(k => e[k]) && 'the card or the persona', e.delayUntilRecursion && 'another entry that fires first'].filter(Boolean);
        return { chatId: c.getCurrentChatId(), entries: all.map(e => ({ book: String(e.world), uid: e.uid, comment: String(e.comment || ''), ...(e.desktopStory ? { story: e.desktopStory } : {}), keys: (e.key || []).map(sub), secondary: (e.keysecondary || []).map(sub),
            constant: !!e.constant, disabled: !!e.disable || (e.decorators || []).includes('@@dont_activate'), ways: ways(e), noRecurse: !!e.preventRecursion, alone: !!e.excludeRecursion, position: Number(e.position) || 0, caseSensitive: e.caseSensitive ?? null, wholeWords: e.matchWholeWords ?? null, scanDepth: e.scanDepth ?? null, ...(content ? { text: body(e.content) } : {}) })),
            settings: { depth: Number(wi.world_info_depth) || 0, includeNames: !!wi.world_info_include_names, caseSensitive: !!wi.world_info_case_sensitive, wholeWords: !!wi.world_info_match_whole_words, recursive: !!wi.world_info_recursive } };
    }`,
    // The prompt SillyTavern sent for a reply of the open chat, from its own
    // record (what the Prompt button on a message shows). No index: the newest
    // reply that has one. records: the replies that have one; record null: none.
    // brief: only which replies have one.
    sentPrompt: `async ({ index = null, brief = false } = {}) => {
        const ip = await import('/scripts/itemized-prompts.js').catch(() => null) || await import('/script.js'), c = SillyTavern.getContext(), chat = c.chat || [];
        if (!c.getCurrentChatId?.()) throw new Error('No chat is open.');
        // (a quiet request, or one for the user's own message, leaves a record at a place where no reply is)
        const all = (Array.isArray(ip.itemizedPrompts) ? ip.itemizedPrompts : []).filter(r => { const m = chat[Number(r?.mesId)]; return r?.rawPrompt && m && !m.is_user && !m.is_system; });
        const records = [...new Set(all.map(r => Number(r.mesId)))].sort((a, b) => a - b), at = index ?? records.at(-1) ?? null;
        const out = { chatId: c.getCurrentChatId(), total: chat.length, records, index: at, record: null }, r = all.find(x => Number(x.mesId) === at);
        if (!r || brief) return out;
        const m = chat[at], s = v => String(v ?? ''), ch = c.characters[c.characterId], names = t => s(t).replace(/{{user}}|<USER>/gi, () => c.name1).replace(/{{char}}|<BOT>|<CHAR>/gi, () => c.name2);
        let pictures = 0;
        const text = v => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(p => (p?.type === 'text' ? s(p.text) : (pictures++, ''))).filter(Boolean).join('\\n') : s(v?.content));
        const messages = Array.isArray(r.rawPrompt) ? r.rawPrompt.map(x => ({ role: x?.role ?? null, ...(x?.name ? { name: s(x.name) } : {}), text: text(x?.content) })) : [{ role: null, text: text(r.rawPrompt) }];
        out.record = { index: at, name: s(m.name), api: s(m.extra?.api), model: s(m.extra?.model),
            by: (() => { const a = +new Date(m.gen_started), b = +new Date(m.gen_finished); return s((window.__stDesktopUp || []).findLast(x => x.model === m.extra?.model && x.at >= a - 1000 && x.at <= b)?.by); })(), preset: s(r.presetName), mainApi: s(r.main_api), maxContext: Number(r.this_max_context) || 0, pictures, messages, messagesCount: Number(r.messagesCount) || 0, injected: !!r.chatInjects,
            // (SillyTavern's record leaves these out when they stand at a depth: as they are now)
            now: { persona: names(c.powerUserSettings?.persona_description), characterNote: names(ch?.data?.extensions?.depth_prompt?.prompt) },
            swipes: { count: Array.isArray(m.swipes) ? m.swipes.length : 1, shown: Number(m.swipe_id) || 0 },
            strings: { description: s(r.charDescription), personality: s(r.charPersonality), scenario: s(r.scenarioText), persona: s(r.userPersona), examples: s(r.examplesString), authorsNote: s(r.authorsNoteString), summary: s(r.summarizeString), vectors: s(r.chatVectorsString), dataBank: s(r.dataBankVectorsString) } };
        return out;
    }`,
    // What there is to pick from.
    lists: `async () => {
        const c = SillyTavern.getContext();
        const pu = c.powerUserSettings;
        return {
            characters: c.characters.map(x => ({ avatar: x.avatar, name: String(x.name || '') })),
            personas: Object.entries(pu.personas || {}).map(([avatar, name]) => ({ avatar, name: String(name || '') })),
            presets: c.getPresetManager('openai')?.getAllPresets?.() || [],
            lorebooks: c.getWorldInfoNames(),
        };
    }`,
    // ---- Writing safely: the page keeps its own copies and saves whole
    // objects from them, so a change made through the server has to be
    // shown to the page, and the user's pending typing saved first. These
    // reach SillyTavern's own modules; a version without them is refused.
    // When the character form shows this card: cancel its pending save and,
    // if the form differs from the stored card, save the user's typing now.
    characterFlush: `async ({ avatar } = {}) => {
        const st = await import('/script.js'), ut = await import('/scripts/utils.js');
        if (typeof st.createOrEditCharacter !== 'function' || typeof ut.cancelDebounce !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const ch = st.this_chid !== undefined ? st.characters[st.this_chid] : null;
        if (!ch || ch.avatar !== avatar || st.menu_type === 'create') return { flushed: false };
        // Before its settings are ready (welcome screen open) SillyTavern's save does nothing.
        if (!st.settingsReady) throw new Error('SillyTavern is still starting (is its welcome screen open?). Try again in a moment.');
        ut.cancelDebounce(st.saveCharacterDebounced);
        const d = ch.data || {};
        const form = { description_textarea: d.description ?? ch.description, personality_textarea: d.personality ?? ch.personality, scenario_pole: d.scenario ?? ch.scenario,
            firstmessage_textarea: d.first_mes ?? ch.first_mes, mes_example_textarea: d.mes_example ?? ch.mes_example, creator_notes_textarea: d.creator_notes ?? ch.creatorcomment,
            system_prompt_textarea: d.system_prompt, post_history_instructions_textarea: d.post_history_instructions,
            depth_prompt_prompt: d.extensions?.depth_prompt?.prompt, depth_prompt_depth: d.extensions?.depth_prompt?.depth ?? st.depth_prompt_depth_default ?? 4, depth_prompt_role: d.extensions?.depth_prompt?.role ?? st.depth_prompt_role_default ?? 'system',
            talkativeness_slider: (d.extensions?.talkativeness ?? ch.talkativeness) || (st.talkativeness_default ?? 0.5), creator_textarea: d.creator ?? ch.creator, character_version_textarea: d.character_version ?? ch.character_version, character_world: d.extensions?.world };
        // (a slider rounds what the card says, a list shows nothing for a role it doesn't have: compared with what it would show)
        const NUMBERS = new Set(['depth_prompt_depth', 'talkativeness_slider']);
        const asShown = (el, v) => { const p = el.cloneNode(true); p.value = String(v); return p.value; };
        // (a text box turns CR LF into LF: compare without that difference)
        const norm = v => String(v ?? '').replace(/\\r\\n?/g, '\\n');
        const boxes = Object.entries(form).filter(([id, v]) => { const el = document.getElementById(id); return el && (NUMBERS.has(id) ? Number(el.value) !== Number(asShown(el, v)) : norm(el.value) !== norm(el.tagName === 'SELECT' ? asShown(el, v) : v)); }).map(x => x[0]);
        if (!boxes.length) return { flushed: false };
        await st.createOrEditCharacter();
        return { flushed: true, boxes };
    }`,
    // After a change through the server: the page's copy of the card, and
    // the form when it shows this card. With a field that has its own text
    // box, only that box is set, so typing in the rest of the form stays (and
    // a save SillyTavern has pending carries the new value with it).
    characterRefresh: `async ({ avatar, field } = {}) => {
        const st = await import('/script.js');
        if (typeof st.getOneCharacter !== 'function' || typeof st.selectCharacterById !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        await st.getOneCharacter(avatar);
        const i = st.characters.findIndex(c => c.avatar === avatar);
        if (i < 0 || String(st.this_chid) !== String(i) || st.menu_type === 'create') return { ok: i >= 0 };
        const BOX = { description: 'description_textarea', personality: 'personality_textarea', scenario: 'scenario_pole', first_mes: 'firstmessage_textarea',
            mes_example: 'mes_example_textarea', creator_notes: 'creator_notes_textarea', system_prompt: 'system_prompt_textarea', post_history_instructions: 'post_history_instructions_textarea',
            character_note: 'depth_prompt_prompt', character_note_depth: 'depth_prompt_depth', character_note_role: 'depth_prompt_role', lorebook: 'character_world' };
        const el = field && Object.hasOwn(BOX, field) ? document.getElementById(BOX[field]) : null;
        if (el) {
            const ch = st.characters[i], d = ch.data || {};
            const note = d.extensions?.depth_prompt || {};
            const nested = { character_note: note.prompt ?? '', character_note_depth: note.depth ?? 4, character_note_role: note.role ?? 'system', lorebook: d.extensions?.world ?? '' };
            el.value = String(Object.hasOwn(nested, field) ? nested[field] : d[field] ?? (field === 'creator_notes' ? ch.creatorcomment : ch[field]) ?? '');
            // the globe button shows whether a lorebook is linked
            if (field === 'lorebook') (await import('/scripts/world-info.js')).setWorldInfoButtonClass?.(undefined, !!el.value);
            return { ok: true, box: true };
        }
        await st.selectCharacterById(i, { switchMenu: false });
        return { ok: true };
    }`,
    // After a card was made or deleted through the server.
    characterListRefresh: `async () => { await SillyTavern.getContext().getCharacters(); return { ok: true }; }`,
    // Deletes a card, and its chats unless keepChats. SillyTavern's own
    // delete closes whatever chat is open, so it's used only when this card
    // is the open one; otherwise the server route, then the list.
    characterDelete: `async ({ avatar, keepChats = false } = {}) => {
        const st = await import('/script.js');
        if (typeof st.deleteCharacter !== 'function' || typeof st.getCharacters !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const i = st.characters.findIndex(c => c.avatar === avatar);
        if (i < 0) throw new Error('No such character.');
        if (String(st.this_chid) === String(i)) {
            if (await st.deleteCharacter(avatar, { deleteChats: !keepChats }) === false) throw new Error('SillyTavern did not delete the character.');
            return { ok: true };
        }
        const r = await fetch('/api/characters/delete', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar, delete_chats: !keepChats }) });
        if (!r.ok) throw new Error('SillyTavern did not delete the character.');
        await st.getCharacters();
        return { ok: true };
    }`,
    // The book open in the World Info editor: what was typed there is saved first (see FLUSH_EDITOR).
    lorebookFlush: `async () => {
        const wi = await import('/scripts/world-info.js');
        if (typeof wi.saveWorldInfo !== 'function' || !wi.worldInfoCache) throw new Error('Reload SillyTavern and try again (this version is not supported).');
        ${FLUSH_EDITOR}
        return { flushed };
    }`,
    // Saves a whole book through the page (its cache and the file together), then shows it.
    lorebookSave: `async ({ name, data } = {}) => {
        const wi = await import('/scripts/world-info.js');
        if (typeof wi.saveWorldInfo !== 'function' || typeof wi.updateWorldInfoList !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        if (!name || !data || typeof data !== 'object' || !data.entries || typeof data.entries !== 'object') throw new Error('Not a lorebook.');
        const isNew = !(wi.world_names || []).includes(name);
        // An immediate save cancels SillyTavern's pending one, whatever book it was for.
        ${FLUSH_EDITOR}
        await wi.saveWorldInfo(name, data, true);
        if (isNew) await wi.updateWorldInfoList();
        wi.reloadEditor(name);
        return { ok: true };
    }`,
    // After a book changed outside the page: forget the page's copy and show the file.
    lorebookReload: `async ({ name } = {}) => {
        const wi = await import('/scripts/world-info.js');
        if (!wi.worldInfoCache || typeof wi.updateWorldInfoList !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        if (wi.worldInfoCache.has(name)) wi.worldInfoCache.delete(name);
        await wi.updateWorldInfoList();
        wi.reloadEditor(name);
        return { ok: true };
    }`,
    // One lorebook entry changed inside the page, read fresh from the file,
    // with SillyTavern's own helpers (a book imported from a card keeps its
    // card copy in step). op: 'set' (values), 'add' (values → the new uid),
    // 'delete', 'put' (an entry back under its old uid). expect: the entry as
    // last read; anything else there now and nothing is written.
    lorebookEntry: `async ({ name, op, uid, values = {}, drop = [], entry = null, expect = null, original = null } = {}) => {
        const wi = await import('/scripts/world-info.js');
        for (const f of ['saveWorldInfo', 'loadWorldInfo', 'createWorldInfoEntry', 'setWIOriginalDataValue', 'deleteWIOriginalDataValue', 'reloadEditor']) {
            if (typeof wi[f] !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        }
        if (!(wi.world_names || []).includes(name)) throw new Error('No such lorebook.');
        // An immediate save cancels SillyTavern's pending one, whatever book it was for.
        ${FLUSH_EDITOR}
        // The file as it is now. SillyTavern's copy in memory is never taken away for that: a scan of the
        // chat at that moment would load the old text again and keep it after the change is written.
        const stored = async () => {
            const r = await fetch('/api/worldinfo/get', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ name }), cache: 'no-cache' });
            if (!r.ok) throw new Error('SillyTavern could not read the lorebook.');
            return r.json();
        };
        const data = await stored();
        wi.worldInfoCache.set(name, structuredClone(data));
        if (!data || typeof data.entries !== 'object') throw new Error('Not a lorebook.');
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const keyOf = u => {
            const ks = Object.keys(data.entries).filter(k => data.entries[k] && data.entries[k].uid === u);
            if (ks.length !== 1) throw new Error(ks.length ? 'That lorebook has more than one entry ' + u + '.' : 'That lorebook has no entry ' + u + '.');
            return ks[0];
        };
        const map = wi.originalWIDataKeyMap || {};
        // (an Undo may bring a character filter from before 1.20: in the form of today, or it would be passed over)
        const migrate = wi.CHARACTER_FILTER_STATES ? (await import('/scripts/world-info-character-filter.js').catch(() => null))?.migrateCharacterFilter : null;
        const today = v => { if (!migrate || !v || typeof v !== 'object' || Array.isArray(v)) return v; const x = { characterFilter: structuredClone(v) }; migrate(x); return x.characterFilter; };
        const put = (u, e, key, v) => {
            if (key === 'characterFilter') v = today(v);
            e[key] = v;
            if (key === 'disable') wi.setWIOriginalDataValue(data, u, 'enabled', !v);
            else if (key === 'characterFilter') wi.setWIOriginalDataValue(data, u, 'character_filter', v);
            else if (map[key]) wi.setWIOriginalDataValue(data, u, map[key], v);
        };
        const out = { ok: true };
        if (op === 'set') {
            const k = keyOf(uid);
            if (expect && !same(data.entries[k], expect)) throw new Error('The entry changed meanwhile: nothing was written.');
            for (const [key, v] of Object.entries(values)) put(uid, data.entries[k], key, v);
            // (a field an Undo takes out goes from the imported copy of the entry too)
            const copyOf = (data.originalData && Array.isArray(data.originalData.entries) ? data.originalData.entries : []).find(x => x && x.uid == uid);
            for (const key of drop) {
                delete data.entries[k][key];
                const at = String(map[key] || '').split('.'), last = at.pop();
                const o = copyOf && last ? at.reduce((x, p) => (x && typeof x === 'object' ? x[p] : null), copyOf) : null;
                if (o && typeof o === 'object') delete o[last];
            }
        } else if (op === 'add') {
            const e = wi.createWorldInfoEntry(name, data);
            if (!e) throw new Error('SillyTavern could not make a new entry.');
            for (const [key, v] of Object.entries(values)) e[key] = v;
            out.uid = e.uid;
        } else if (op === 'delete') {
            const k = keyOf(uid);
            if (expect && !same(data.entries[k], expect)) throw new Error('The entry changed meanwhile: nothing was written.');
            delete data.entries[k];
            // A book made from a card keeps the card's copy of each entry too: given back for Undo.
            const os = data.originalData && Array.isArray(data.originalData.entries) ? data.originalData.entries : [];
            const at = os.findIndex(x => x && x.uid == uid);
            if (at >= 0) out.original = { at, entry: structuredClone(os[at]) };
            wi.deleteWIOriginalDataValue(data, uid);
        } else if (op === 'put') {
            if (!entry || typeof entry !== 'object' || !Number.isInteger(uid) || uid < 0) throw new Error('Nothing to put back.');
            if (String(uid) in data.entries || Object.values(data.entries).some(e => e && e.uid === uid)) throw new Error('The lorebook has an entry ' + uid + ' again: nothing was written.');
            data.entries[String(uid)] = { ...entry, uid, ...(entry.characterFilter ? { characterFilter: today(entry.characterFilter) } : {}) };
            const os = data.originalData && Array.isArray(data.originalData.entries) ? data.originalData.entries : null;
            if (os && original && original.entry && !os.some(x => x && x.uid == uid)) os.splice(Math.min(Math.max(0, Number(original.at) || 0), os.length), 0, original.entry);
        } else throw new Error('Unknown change.');
        // SillyTavern doesn't look whether its save worked (a virus scanner can hold the file for a moment).
        let saved = false;
        for (let k = 0; k < 3 && !saved; k++) {
            if (k) await new Promise(r => setTimeout(r, 200));
            await wi.saveWorldInfo(name, data, true);
            saved = same(await stored(), data);
        }
        if (!saved) {
            wi.worldInfoCache.delete(name);
            throw new Error('SillyTavern could not save the lorebook (is its file open in another program?). Try again in a moment.');
        }
        if (!same(wi.worldInfoCache.get(name), data)) wi.worldInfoCache.set(name, data);
        wi.reloadEditor(name);
        return out;
    }`,
    // SillyTavern's own delete (links from characters and settings cleaned up).
    lorebookDelete: `async ({ name } = {}) => {
        const wi = await import('/scripts/world-info.js');
        if (typeof wi.deleteWorldInfo !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const ok = await wi.deleteWorldInfo(name);
        if (!ok) throw new Error('SillyTavern did not delete the lorebook.');
        return { ok: true };
    }`,
    // The lorebook linked to the open chat: read, or (with chatId and name)
    // linked; name null takes the link away. expect: the link as last read.
    // back: an Undo, which puts back what was there, also a link to nothing.
    chatLorebook: `async ({ chatId, name, expect = null, back = false } = {}) => {
        const s = await import('/script.js'), wi = await import('/scripts/world-info.js'), KEY = wi.METADATA_KEY || 'world_info', open = s.getCurrentChatId() || null, now = open ? s.chat_metadata?.[KEY] || null : null;
        if (name === undefined) return { chatId: open, name: now, exists: !!now && (wi.world_names || []).includes(now) };
        if (!open || open !== chatId) return { refused: 'another chat is open now' };
        if (now !== expect) return { refused: 'the chat is linked to another lorebook by now' };
        if (name !== null && !back && !(wi.world_names || []).includes(name)) return { refused: 'there is no such lorebook' };
        if (name === null) delete s.chat_metadata[KEY]; else s.chat_metadata[KEY] = name;
        for (const b of document.querySelectorAll('.chat_lorebook_button')) b.classList.toggle('world_set', !!name);
        await SillyTavern.getContext().saveMetadata();
        return { ok: true };
    }`,
    // ---- The open chat. Messages have no id: a change names the message it
    // expects (a copy as last read) and is refused if the chat moved on.
    // Why SillyTavern would refuse or lose a change now (null: none). A
    // regenerate changes the chat before isGenerating() says so, so the
    // generation events count too (for at most 30 s: an error can end a
    // generation without an event).
    chatState: `async ({ indexes = [] } = {}) => {
        const s = await import('/script.js'), gc = await import('/scripts/group-chats.js');
        if (typeof s.getCurrentChatId !== 'function' || !Array.isArray(s.chat)) throw new Error('Reload SillyTavern and try again (this version is not supported).');
        if (!window.__stDesktopGen) {
            const g = window.__stDesktopGen = { on: false, at: 0 };
            // (a dry run only builds a prompt, e.g. to count tokens, and ends without an event)
            s.eventSource.on(s.event_types.GENERATION_STARTED, (type, params, dryRun) => { if (dryRun) return; g.on = true; g.at = Date.now(); });
            for (const e of [s.event_types.GENERATION_ENDED, s.event_types.GENERATION_STOPPED]) s.eventSource.on(e, () => { g.on = false; });
        }
        const g = window.__stDesktopGen;
        const del = document.querySelector('#dialogue_del_mes');
        const busy = s.isGenerating?.() || (g.on && Date.now() - g.at < 30000) ? 'SillyTavern is writing a reply: wait until it is done.'
            : s.swipeState && s.swipeState !== 'none' ? 'A swipe is in progress in SillyTavern: wait until it is done.'
            : s.isChatSaving ? 'SillyTavern is saving the chat: try again in a moment.'
            : s.reloadChatMutex?.isBusy ? 'SillyTavern is loading the chat: try again in a moment.'
            : document.querySelector('#chat .edit_textarea, #chat .reasoning_edit_textarea') ? 'A message is being edited in SillyTavern: finish or cancel that edit first.'
            : del && del.offsetParent !== null ? 'SillyTavern is choosing messages to delete: finish or cancel that first.' : null;
        const chatId = s.getCurrentChatId() || null;
        const group = gc.selected_group || null;
        const ch = !group && s.this_chid !== undefined ? s.characters[s.this_chid] : null;
        // Where SillyTavern keeps it (inside the user's data folder).
        const file = !chatId ? null : group ? 'group chats/' + chatId + '.jsonl' : ch ? 'chats/' + ch.avatar.replace('.png', '') + '/' + chatId + '.jsonl' : null;
        const members = group ? (gc.groups.find(x => x.id === group)?.members || []).map(a => s.characters.find(c => c.avatar === a)?.name).filter(Boolean) : [];
        const copy = v => JSON.parse(JSON.stringify(v));
        const messages = [...new Set(indexes)].filter(i => Number.isInteger(i) && i >= 0 && i < s.chat.length).map(i => ({ index: i, message: copy(s.chat[i]) }));
        return { chatId, groupId: group, avatar: ch?.avatar ?? null, characterName: ch?.name ?? null, members, userName: String(s.name1 || ''), file, busy, length: s.chat.length, messages };
    }`,
    // Changes the open chat. ops, in order, on the chat as it is now:
    // { kind: 'text', index, identity, was, text, shownAs?, swipeWas?, swipe? } sets a message's text
    //   (and its shown swipe, and the translation shown instead) when it still is
    //   "was"; { kind: 'flag', index, identity, was?, hidden } hides or shows one;
    // { kind: 'set', index, expect | identity, patch: { fields, extra }, search? }
    //   changes fields of a message (extra: its extra fields, null = remove);
    //   { kind: 'insert', index, prev?, message | make } adds one (prev: the
    //   message expected just before it, null at the start; make: { isUser,
    //   name, text } builds it here); { kind: 'remove', index, expect |
    //   identity, search? }. expect = the message as last read, compared by
    //   what the user sees (name, sender, hidden, date, text, swipes: SillyTavern
    //   adds things of its own to messages, like token counts); identity =
    //   { send_date, name, is_user } (the same message, whatever its text now);
    //   search = look for it elsewhere when it moved.
    // Every op is checked before anything changes; then the chat is changed
    // in one step, saved, and reloaded when messages were added or removed.
    // A refusal because the chat moved on starts with "CHANGED:".
    chatApply: `async ({ chatId, ops = [] } = {}) => {
        const s = await import('/script.js'), ex = await import('/scripts/extensions.js'), ip = await import('/scripts/itemized-prompts.js'), gc = await import('/scripts/group-chats.js');
        for (const f of ['saveChatConditional', 'cancelDebouncedChatSave', 'updateMessageBlock', 'reloadCurrentChat', 'getCurrentChatId', 'isGenerating']) {
            if (typeof s[f] !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        }
        const g = window.__stDesktopGen || { on: false, at: 0 };
        const guard = () => {
            const del = document.querySelector('#dialogue_del_mes');
            const busy = s.isGenerating() || (g.on && Date.now() - g.at < 30000) ? 'SillyTavern is writing a reply: wait until it is done.'
                : s.swipeState && s.swipeState !== 'none' ? 'A swipe is in progress in SillyTavern: wait until it is done.'
                : s.isChatSaving ? 'SillyTavern is saving the chat: try again in a moment.'
                : s.reloadChatMutex?.isBusy ? 'SillyTavern is loading the chat: try again in a moment.'
                : document.querySelector('#chat .edit_textarea, #chat .reasoning_edit_textarea') ? 'A message is being edited in SillyTavern: finish or cancel that edit first.'
                : del && del.offsetParent !== null ? 'SillyTavern is choosing messages to delete: finish or cancel that first.' : null;
            if (busy) throw new Error(busy);
            if ((s.getCurrentChatId() || null) !== chatId) throw new Error('The chat the co-pilot worked on isn\\'t open in SillyTavern now: open it, then try again.');
        };
        let sim = [];
        const removed = [], sets = [], inserted = [];
        let first = Infinity;
        let touched = false, structure = false;
        // Until the change itself, a refusal is an answer (nothing was written), not an error.
        try {
        guard();
        // SillyTavern's pending save goes out first, so what is checked is what is on disk.
        s.cancelDebouncedChatSave();
        ex.cancelDebouncedMetadataSave?.();
        await s.saveChatConditional();
        guard();
        sim = s.chat.slice();
        const fp = m => JSON.stringify([m?.name ?? '', !!m?.is_user, !!m?.is_system, m?.send_date ?? null, m?.mes ?? '', m?.swipe_id ?? null, Array.isArray(m?.swipes) ? m.swipes : null]);
        const same = (m, op) => m !== undefined && (op.identity
            ? m.send_date === op.identity.send_date && m.name === op.identity.name && !!m.is_user === !!op.identity.is_user
            : fp(m) === fp(op.expect));
        const locate = op => {
            // The same message whatever its text: only when exactly one message in the chat fits.
            if (op.identity) {
                const found = sim.map((m, i) => (same(m, op) ? i : -1)).filter(i => i >= 0);
                if (found.length === 1) return found[0];
                throw new Error('CHANGED: that message cannot be found for sure.');
            }
            if (Number.isInteger(op.index) && same(sim[op.index], op)) return op.index;
            if (op.search) {
                const found = sim.map((m, i) => (same(m, op) ? i : -1)).filter(i => i >= 0);
                if (found.length === 1) return found[0];
            }
            throw new Error('CHANGED: that message changed or moved since the co-pilot read it.');
        };
        for (const op of ops) {
            if (op.kind === 'set') {
                const i = locate(op);
                // Only the named fields change; what SillyTavern added to the message stays.
                const n = structuredClone(sim[i]);
                Object.assign(n, op.patch?.fields || {});
                for (const [k, v] of Object.entries(op.patch?.extra || {})) {
                    if (v === null) { if (n.extra) delete n.extra[k]; } else (n.extra || (n.extra = {}))[k] = v;
                }
                sim[i] = n;
                sets.push(i);
                first = Math.min(first, i);
                if (i === 0) touched = true;
            } else if (op.kind === 'text' || op.kind === 'flag') {
                const mine = m => m && (m.send_date ?? null) === (op.identity.send_date ?? null) && String(m.name || '') === op.identity.name && !!m.is_user === !!op.identity.is_user && (op.was === undefined || String(m.mes ?? '') === op.was);
                let i = op.index;
                if (!mine(sim[i])) {
                    const found = sim.map((m, k) => (mine(m) ? k : -1)).filter(k => k >= 0);
                    if (found.length !== 1) throw new Error('CHANGED: that message changed or moved since the co-pilot read it.');
                    i = found[0];
                }
                const n = structuredClone(sim[i]);
                if (op.kind === 'flag') n.is_system = !!op.hidden;
                else {
                    n.mes = op.text;
                    // The shown swipe is the message's text too; one with words of its own ({{user}} in
                    // a greeting) gets its own new text, or stays.
                    const shown = Array.isArray(n.swipes) && Number.isInteger(n.swipe_id) ? n.swipes[n.swipe_id] : undefined;
                    if (typeof shown === 'string') { if (op.swipe !== undefined) { if (shown === op.swipeWas) n.swipes[n.swipe_id] = op.swipe; } else if (shown === op.was) n.swipes[n.swipe_id] = op.text; }
                    if (op.shownAs !== undefined) (n.extra || (n.extra = {})).display_text = op.shownAs;
                }
                sim[i] = n;
                sets.push(i);
                first = Math.min(first, i);
                if (i === 0 && op.kind === 'text') touched = true;
            } else if (op.kind === 'remove') {
                const i = locate(op);
                sim.splice(i, 1);
                removed.push(i);
                first = Math.min(first, i);
                structure = true;
            } else if (op.kind === 'insert') {
                if (!Number.isInteger(op.index) || op.index < 0 || op.index > sim.length) throw new Error('CHANGED: the chat is shorter than the co-pilot read it.');
                if (op.prev !== undefined && (op.prev === null ? op.index !== 0 : fp(sim[op.index - 1]) !== fp(op.prev))) throw new Error('CHANGED: the message before that place changed since the co-pilot read it.');
                let m = op.message;
                if (!m) {
                    const k = op.make || {};
                    const text = String(k.text ?? '');
                    const now = new Date().toISOString();
                    // Avatar fields as the nearest message by the same speaker has them.
                    const like = pick => { for (let j = op.index - 1; j >= 0; j--) if (pick(sim[j])) return sim[j]; for (let j = op.index; j < sim.length; j++) if (pick(sim[j])) return sim[j]; return null; };
                    if (k.isUser) {
                        m = { name: String(s.name1 || ''), is_user: true, is_system: false, send_date: now, mes: text, extra: {} };
                        const near = like(x => x && x.is_user && !x.is_system);
                        if (near?.force_avatar) m.force_avatar = near.force_avatar;
                    } else {
                        m = { name: String(k.name || ''), is_user: false, is_system: false, send_date: now, mes: text, extra: {}, swipe_id: 0, swipes: [text], swipe_info: [{ send_date: now, gen_started: null, gen_finished: null, extra: {} }] };
                        const near = like(x => x && !x.is_user && x.name === m.name);
                        if (near?.force_avatar) m.force_avatar = near.force_avatar;
                        if (near?.original_avatar) m.original_avatar = near.original_avatar;
                    }
                }
                sim.splice(op.index, 0, m);
                op.made = m;
                inserted.push(op.index);
                first = Math.min(first, op.index);
                structure = true;
                if (op.index === 0) touched = true;
            } else throw new Error('Unknown change.');
        }
        // All checked: one step, no wait between the checks and the change.
        guard();
        } catch (e) {
            const msg = String(e?.message || e);
            return { refused: msg.replace(/^CHANGED: /, ''), changed: msg.startsWith('CHANGED:') };
        }
        s.chat.splice(0, s.chat.length, ...sim);
        // A one-message chat that is not marked as edited gets its greeting
        // rebuilt from the card when the persona changes: mark it.
        if ((touched || s.chat.length <= 1) && !s.chat_metadata.tainted) s.chat_metadata.tainted = true;
        // SillyTavern's per-message prompt records follow their messages.
        for (const i of removed.sort((a, b) => b - a)) ip.deleteItemizedPromptForMessage?.(i);
        for (const i of inserted) for (const r of Array.isArray(ip.itemizedPrompts) ? ip.itemizedPrompts : []) if (r.mesId >= i) r.mesId += 1;
        if (!structure) {
            // (only the messages on screen: the others are drawn when they come up)
            const changed = new Set(sets);
            for (const el of document.querySelectorAll('#chat .mes[mesid]')) {
                const i = Number(el.getAttribute('mesid'));
                if (!changed.has(i) || !s.chat[i]) continue;
                s.updateMessageBlock(i, s.chat[i]);
                el.setAttribute('is_system', String(!!s.chat[i].is_system));
            }
        }
        await s.saveChatConditional();
        // Messages moved: redraw from the first change on (or the first message
        // on screen), from memory. A reload from disk could drop a message the
        // user sends meanwhile, and makes SillyTavern switch presets named after
        // the character.
        if (structure) {
            const shownFirst = Number(document.querySelector('#chat .mes')?.getAttribute('mesid'));
            const start = Math.min(Math.max(first, Number.isFinite(shownFirst) ? shownFirst : 0), s.chat.length);
            if (typeof s.redisplayChat === 'function') await s.redisplayChat({ startIndex: start, fade: false }); else await s.reloadCurrentChat();
        }
        const copy = v => JSON.parse(JSON.stringify(v));
        return { length: s.chat.length, made: ops.filter(o => o.made).map(o => copy(o.made)), sets };
    }`,
    // ---- Personas: kept in the page's settings (power_user), which the page
    // saves whole to settings.json. avatar null = the persona in use.
    personaState: `async ({ avatar = null } = {}) => {
        const S = await import('/script.js'), P = await import('/scripts/personas.js'), pu = (await import('/scripts/power-user.js')).power_user;
        const id = avatar ?? P.user_avatar ?? null;
        const exists = !!id && Object.hasOwn(pu.personas || {}, id);
        const copy = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
        return { ready: !!S.settingsReady, current: P.user_avatar || null, avatar: id, exists, name: exists ? String(pu.personas[id]) : null,
            descriptor: exists ? copy(pu.persona_descriptions?.[id]) : null, isDefault: !!id && pu.default_persona === id,
            names: Object.values(pu.personas || {}).map(String) };
    }`,
    // op 'create' { avatar, name, description }: the default picture first,
    //   then the persona (not selected). 'set' { avatar, description,
    //   expect }: its description (and the live copy when it is in use).
    //   'remove' { avatar, expect: { name, descriptor } }: a persona the
    //   co-pilot made (not the one in use). expect: as last read; anything else
    //   there now and nothing is written ({ refused, changed }).
    // The page's pending settings save goes out first and the result is saved
    // at once (settings.json then matches what the page holds).
    personaApply: `async ({ op, avatar, name, description, expect } = {}) => {
        const S = await import('/script.js'), P = await import('/scripts/personas.js'), U = await import('/scripts/utils.js'), pu = (await import('/scripts/power-user.js')).power_user;
        for (const f of ['saveSettings', 'getRequestHeaders']) if (typeof S[f] !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        for (const f of ['initPersona', 'getUserAvatars', 'setPersonaDescription']) if (typeof P[f] !== 'function') throw new Error('Reload SillyTavern and try again (this version is not supported).');
        if (!S.settingsReady) return { refused: 'SillyTavern is still starting (is its welcome screen open?). Try again in a moment.' };
        const flush = async () => { U.cancelDebounce(S.saveSettingsDebounced); await S.saveSettings(); };
        await flush();
        const J = v => JSON.stringify(v ?? null);
        if (op === 'create') {
            if (!/^[0-9]+-[A-Za-z0-9]*[.]png$/.test(String(avatar))) throw new Error('Not a persona picture name.');
            if (Object.hasOwn(pu.personas, avatar) || (await P.getUserAvatars(false)).includes(avatar)) return { refused: 'That persona picture name is taken: try again.', changed: true };
            const blob = await (await fetch(S.default_user_avatar)).blob();
            const form = new FormData();
            form.append('avatar', new File([blob], 'avatar.png', { type: 'image/png' }));
            form.append('overwrite_name', avatar);
            const r = await fetch('/api/avatars/upload', { method: 'POST', headers: S.getRequestHeaders({ omitContentType: true }), body: form, cache: 'no-cache' });
            if (!r.ok) throw new Error('SillyTavern did not save the persona picture (' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 120) + ').');
            if ((await r.json()).path !== avatar) throw new Error('SillyTavern saved the persona picture under another name.');
            const dropPicture = () => fetch('/api/avatars/delete', { method: 'POST', headers: S.getRequestHeaders(), body: JSON.stringify({ avatar }) }).catch(() => null);
            // A picture without a persona would come back as "[Unnamed Persona]": it goes if the rest fails.
            try { await P.initPersona(avatar, String(name), String(description ?? ''), ''); } catch (e) { await dropPicture(); throw e; }
            await flush();
            await P.getUserAvatars(true, avatar);
            return { ok: true, descriptor: J(pu.persona_descriptions[avatar]) === 'null' ? null : JSON.parse(J(pu.persona_descriptions[avatar])) };
        }
        if (!Object.hasOwn(pu.personas || {}, avatar)) {
            // Undo of a make that stopped halfway: only its picture is left (never one a persona uses).
            if (op === 'remove' && /^[0-9]+-[A-Za-z0-9]*[.]png$/.test(String(avatar)) && (await P.getUserAvatars(false)).includes(avatar)) {
                const r = await fetch('/api/avatars/delete', { method: 'POST', headers: S.getRequestHeaders(), body: JSON.stringify({ avatar }) });
                if (!r.ok && r.status !== 404) throw new Error('SillyTavern did not delete the persona picture.');
                await P.getUserAvatars(true);
                return { ok: true, picture: true };
            }
            return { refused: 'That persona isn\\'t there any more.', changed: true };
        }
        if (op === 'set') {
            const d = pu.persona_descriptions?.[avatar];
            if (!d) return { refused: 'This persona has no description settings yet: open it once in SillyTavern\\'s Persona Management, then try again.' };
            if (expect !== undefined && String(d.description ?? '') !== String(expect)) return { refused: 'The description changed since the co-pilot read it.', changed: true };
            d.description = String(description ?? '');
            // The persona in use has a live copy the description box writes to.
            if (P.user_avatar === avatar) { pu.persona_description = d.description; P.setPersonaDescription(); }
            await S.eventSource.emit(S.event_types.PERSONA_UPDATED, avatar);
            await flush();
            await P.getUserAvatars(true, avatar);
            return { ok: true };
        }
        if (op === 'remove') {
            if (P.user_avatar === avatar) return { refused: 'That persona is in use in SillyTavern: switch to another persona first.' };
            if (expect && (String(pu.personas[avatar]) !== String(expect.name) || J(pu.persona_descriptions?.[avatar]) !== J(expect.descriptor))) return { refused: 'The persona changed since the co-pilot made it.', changed: true };
            const r = await fetch('/api/avatars/delete', { method: 'POST', headers: S.getRequestHeaders(), body: JSON.stringify({ avatar }) });
            if (!r.ok && r.status !== 404) throw new Error('SillyTavern did not delete the persona picture.');
            const was = String(pu.personas[avatar]);
            delete pu.personas[avatar];
            delete pu.persona_descriptions[avatar];
            if (pu.default_persona === avatar) pu.default_persona = null;
            await S.eventSource.emit(S.event_types.PERSONA_DELETED, { avatarId: avatar, name: was });
            await flush();
            await P.getUserAvatars(true);
            return { ok: true };
        }
        throw new Error('Unknown change.');
    }`,
    // ---- Chat completion presets: the page keeps every preset in memory
    // (openai_settings) and works on a copy of the selected one (oai_settings,
    // which may hold unsaved edits). keys: preset setting names to report.
    // regex: { prompt }: also its regexes, and where one for that prompt goes.
    presetState: `async ({ name, keys = [], regex = null } = {}) => {
        const O = await import('/scripts/openai.js'), S = await import('/script.js'), gc = await import('/scripts/group-chats.js');
        if (!O.openai_setting_names || !Array.isArray(O.openai_settings) || !O.settingsToUpdate || !O.oai_settings) throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const copy = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
        const selected = O.oai_settings.preset_settings_openai ?? null;
        const exists = typeof name === 'string' && Object.hasOwn(O.openai_setting_names, name);
        const out = { ready: !!S.settingsReady, names: Object.keys(O.openai_setting_names), selected, exists, isSelected: exists && selected === name,
            saved: exists ? copy(O.openai_settings[O.openai_setting_names[name]]) : null,
            characters: S.characters.map(c => String(c.name)), groups: (gc.groups || []).map(g => String(g.name)), controls: {}, fits: !!window.__stDesktopPageKit?.fit };
        for (const k of keys) {
            const m = O.settingsToUpdate[k];
            const el = m && m[0] ? document.querySelector(m[0]) : null;
            if (!el) continue;
            const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
            out.controls[k] = { tag: el.tagName.toLowerCase(), type: String(el.type || ''), min: num(el.getAttribute('min')), max: num(el.getAttribute('max')),
                options: el.tagName === 'SELECT' ? [...el.options].map(o => o.value) : null };
        }
        if (out.isSelected) {
            out.working = {};
            for (const k of keys) { const m = O.settingsToUpdate[k]; if (m) out.working[k] = copy(O.oai_settings[m[1]]); }
            out.workingPrompts = copy(O.oai_settings.prompts || []);
            out.versions = copy(O.oai_settings.extensions?.st_desktop_versions || {});
            out.samplers = copy(O.oai_settings.extensions?.st_desktop_samplers || {});
            out.workingOrder = copy((O.oai_settings.prompt_order || []).find(e => String(e.character_id) === '100001') || null);
        }
        if (regex) {
            const ext = (out.isSelected && O.oai_settings.extensions) || {}, scripts = Array.isArray(ext.regex_scripts) ? ext.regex_scripts : [], X = window.__stDesktopPromptRegex;
            out.regex = { place: scripts.length, extensions: out.isSelected ? copy({ regex_scripts: scripts, st_desktop_regex: ext.st_desktop_regex }) : null };
            // (behind those of the same prompt, as the prompt editor of SillyTavern+ does it)
            if (regex.prompt && scripts.length && X?.placeFor) try { out.regex.place = X.placeFor(scripts, X.ties(scripts, out.workingPrompts, { links: X.linksIn(ext, scripts, out.workingPrompts) }), [regex.prompt], out.workingOrder?.order); } catch { /* at the end */ }
        }
        return out;
    }`,
    // After the server saved a preset: the page's copy of it. add: a new
    // preset (listed, not selected); remove: deleted (refused while
    // selected). working (the selected preset only): { settings: { key:
    // value }, prompts: [identifiers], order: true, regex: true, versions: true, samplers: [keys] } also go into the working
    // copy, through SillyTavern's own controls, then settings are saved.
    presetPut: `async ({ name, preset, add = false, remove = false, working = null } = {}) => {
        const O = await import('/scripts/openai.js'), S = await import('/script.js'), U = await import('/scripts/utils.js');
        if (!O.openai_setting_names || !Array.isArray(O.openai_settings) || !O.settingsToUpdate) throw new Error('Reload SillyTavern and try again (this version is not supported).');
        const names = O.openai_setting_names;
        if (remove) {
            if (O.oai_settings.preset_settings_openai === name) return { refused: 'That preset is selected in SillyTavern: pick another preset first.' };
            if (!Object.hasOwn(names, name)) return { ok: true, gone: true };
            const pm = SillyTavern.getContext().getPresetManager('openai');
            if (!pm || !(await pm.deletePreset(name))) throw new Error('SillyTavern did not delete the preset.');
            return { ok: true };
        }
        if (!preset || typeof preset !== 'object') throw new Error('Not a preset.');
        if (add) {
            if (Object.hasOwn(names, name)) return { refused: 'There is a preset with that name already.', changed: true };
            O.openai_settings.push(structuredClone(preset));
            names[name] = O.openai_settings.length - 1;
            const opt = document.createElement('option');
            opt.value = String(names[name]);
            opt.textContent = name;
            document.querySelector('#settings_preset_openai')?.append(opt);
            return { ok: true };
        }
        if (!Object.hasOwn(names, name)) return { refused: 'That preset isn\\'t there any more.', changed: true };
        O.openai_settings[names[name]] = structuredClone(preset);
        const out = { ok: true };
        if (working && O.oai_settings.preset_settings_openai === name) {
            for (const [k, v] of Object.entries(working.settings || {})) {
                const m = O.settingsToUpdate[k];
                if (!m || m[3]) continue;
                if (m[0] && window.$) { const el = window.$(m[0]); if (m[2]) el.prop('checked', !!v).trigger('input'); else el.val(v).trigger('input'); }
                O.oai_settings[m[1]] = v;
                // Two settings show as radio buttons (their own inputs are hidden).
                const radios = { names_behavior: ['character_names', [-1, 0, 1, 2], '#character_names_display'], continue_postfix: ['continue_postfix', ['', ' ', String.fromCharCode(10), String.fromCharCode(10, 10)], '#continue_postfix_display'] }[k];
                if (radios && window.$) {
                    const i = radios[1].indexOf(v);
                    const input = document.querySelectorAll('input[name="' + radios[0] + '"]')[i];
                    if (input) { input.checked = true; window.$(radios[2]).text(window.$('input[name="' + radios[0] + '"]:checked ~ span').text().trim()); }
                }
            }
            const list = O.oai_settings.prompts || (O.oai_settings.prompts = []);
            for (const id of working.prompts || []) {
                const p = (preset.prompts || []).find(x => x.identifier === id);
                const i = list.findIndex(x => x.identifier === id);
                if (p && i >= 0) list[i] = structuredClone(p); else if (p) list.push(structuredClone(p)); else if (i >= 0) list.splice(i, 1);
            }
            if (working.order) {
                const want = (preset.prompt_order || []).find(e => String(e.character_id) === '100001');
                const po = O.oai_settings.prompt_order || (O.oai_settings.prompt_order = []);
                const i = po.findIndex(e => String(e.character_id) === '100001');
                if (want) { if (i >= 0) po[i] = structuredClone(want); else po.push(structuredClone(want)); }
            }
            // (the versions of a prompt that wait, beside its regexes)
            if (working.versions) { const ext = { ...(O.oai_settings.extensions || {}) }, v = preset.extensions?.st_desktop_versions; if (v === undefined) delete ext.st_desktop_versions; else ext.st_desktop_versions = structuredClone(v); O.oai_settings.extensions = ext; }
            // (which settings stay out of the requests: "Default" at the sliders of SillyTavern+)
            if (working.samplers) {
                const { st_desktop_samplers: was = {}, ...ext } = O.oai_settings.extensions || {}, want = preset.extensions?.st_desktop_samplers || {}, its = k => working.samplers.includes(k);
                const off = [...(was.off || []).filter(k => !its(k)), ...(want.off || []).filter(its)], effort = its('reasoning_effort') ? want.effort : was.effort;
                O.oai_settings.extensions = off.length || effort ? { ...ext, st_desktop_samplers: { ...(off.length ? { off } : {}), ...(effort ? { effort } : {}) } } : ext;
                window.__stDesktopPageKit?.fit?.drawn();
            }
            let redraw = null;
            if (working.regex) {
                const ext = { ...(O.oai_settings.extensions || {}) }, had = ext.regex_scripts?.length, E = await import('/scripts/extensions/regex/engine.js');
                for (const k of ['regex_scripts', 'st_desktop_regex']) if (preset.extensions?.[k] === undefined) delete ext[k]; else ext[k] = structuredClone(preset.extensions[k]);
                O.oai_settings.extensions = ext;
                // SillyTavern asks once per preset whether its regexes may run. Without any it never asked, and this one the user just applied.
                const has = ext.regex_scripts?.length;
                if (!had && has) E.allowPresetScripts('openai', name); else if (had && !has) E.disallowPresetScripts('openai', name);
                out.regex = { allowed: !has || E.isPresetScriptsAllowed('openai', name) };
                redraw = async () => {
                    const box = document.querySelector('#chat'), chat = SillyTavern.getContext().chat || [], busy = S.is_send_press || !!document.body.dataset.generating;
                    // (SillyTavern's own list of regexes saves by its place in it: it must be drawn again)
                    const fn = S.eventSource.events?.[S.event_types.CHAT_CHANGED]?.find?.(f => f?.name === 'checkCharEmbeddedRegexScripts');
                    if (fn) await fn();
                    if (!box || !chat.length || box.querySelector('.edit_textarea, .reasoning_edit_textarea')) return;
                    if (!busy && box.querySelector('.mes_text iframe')) return S.reloadCurrentChat(); // (an extension drew into them: it hears only this)
                    const all = [...box.querySelectorAll('.mes')], end = box.scrollHeight - box.clientHeight - box.scrollTop < 4;
                    all.forEach((m, i) => { const n = Number(m.getAttribute('mesid')); if (chat[n] && !(busy && i === all.length - 1)) S.updateMessageBlock(n, chat[n]); });
                    if (end) box.scrollTop = box.scrollHeight;
                };
            }
            if ((working.prompts || []).length || working.order || working.regex) { O.promptManager?.sanitizeServiceSettings?.(); O.promptManager?.render?.(false); }
            U.cancelDebounce(S.saveSettingsDebounced);
            await S.saveSettings();
            if (redraw) try { await redraw(); } catch { /* it is drawn with the next chat */ }
            const copy = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
            out.working = {};
            for (const k of Object.keys(working.settings || {})) { const m = O.settingsToUpdate[k]; if (m) out.working[k] = copy(O.oai_settings[m[1]]); }
            out.workingPrompts = copy(O.oai_settings.prompts || []);
            out.workingOrder = copy((O.oai_settings.prompt_order || []).find(e => String(e.character_id) === '100001') || null);
        }
        return out;
    }`,
    // A Connection Profile's connection with its preset's sampler settings;
    // the preset's prompts are not added (SillyTavern builds the request from
    // our messages only). A text completion profile's instruct template only
    // marks the roles (and gives the stop strings), so it is used. No profile, or Connection Manager off: the current
    // Chat Completion connection, said by fallback: true.
    // steady: settings for structured answers (temperature at most 0.6, the
    // preset's when lower; for text completion also no repetition penalty, DRY,
    // XTC or Mirostat). overridePayload: request fields that win over the
    // preset's (and over steady's). The answer says the profile's mode and
    // SillyTavern's reasoning template (prefix/suffix), so callers can strip it.
    // tools: function tools the model may call (chat completion only). SillyTavern's own answer leaves
    // the calls out, so the response of just this request is read a second time beside it:
    // schema: a JSON schema for the answer (loose: strict is off), where the connection can do that.
    // own: a connection that is no profile and not the chat's (stown.js): { source, model, secretId, url, post, temperature, effort,
    // set }. Nothing of the chat's settings goes along with it.
    // toolCalls [{ id, name, args (JSON text or an object) }], finish ("length": cut off), usage.
    // A reply of the chat's AI with everything as it is set, that goes nowhere: SillyTavern builds the prompt (a dry run), and it is sent
    // the way SillyTavern sends its own. After a reply of the AI: as another version of it.
    // only: what would be sent, and nothing is.
    tryReply: `async ({ only = false } = {}, { signal } = {}) => {
        const S = await import('/script.js'), O = await import('/scripts/openai.js'), R = await import('/scripts/reasoning.js'), c = SillyTavern.getContext();
        if (c.mainApi !== 'openai') throw new Error('A test reply works only with a Chat Completion connection.');
        if (!c.getCurrentChatId?.() || !c.chat.length) throw new Error('No chat is open.');
        if (c.groupId) throw new Error('A test reply does not work in a group chat.');
        if (!only && c.onlineStatus === 'no_connection') throw new Error('The chat has no connection to its AI.');
        if (S.isGenerating?.()) throw new Error('SillyTavern is writing a reply: wait until it is done.');
        if (typeof O.sendOpenAIRequest !== 'function') throw new Error('This version of SillyTavern is not supported.');
        const last = c.chat.at(-1), again = !last.is_user && c.chat.length > 1, name = S.event_types.CHAT_COMPLETION_PROMPT_READY;
        let got = null; const on = d => { if (d?.dryRun) got = d.chat; };
        S.eventSource.on(name, on);
        try { await S.Generate(again ? 'swipe' : 'normal', {}, true); } finally { S.eventSource.removeListener(name, on); }
        if (!Array.isArray(got) || !got.length) throw new Error('SillyTavern built no prompt.');
        // (which of them are the chat's own: by their text)
        const plain = t => String(typeof t === 'string' ? t : Array.isArray(t) ? t.map(x => x?.text || '').join('\\n') : ''), said = new Set(c.chat.filter(m => !m.is_system).map(m => c.substituteParams(String(m.mes)).trim().slice(0, 200)));
        if (only) return { again, sent: got.map(m => { const t = plain(m.content); return { role: String(m.role), text: t, chat: m.role !== 'system' && [...said].some(x => x && t.includes(x)) }; }) };
        const stop = new AbortController(); signal?.addEventListener('abort', () => stop.abort(), { once: true });
        const data = await O.sendOpenAIRequest('quiet', structuredClone(got), stop.signal), choice = data?.choices?.[0];
        return { text: String(S.extractMessageFromData(data, 'openai') ?? ''), thinking: String(R.extractReasoningFromData?.(data, { mainApi: 'openai' }) || '').length, model: String(c.getChatCompletionModel?.() || ''), messages: got.length, again, finish: /length|max_tokens/i.test(choice?.finish_reason || data?.stop_reason || '') ? 'length' : '' };
    }`,
    generate: `async ({ profileId = null, own = null, messages = [], tools = null, schema = null, maxTokens = 1024, stream = true, steady = false, overridePayload = {} } = {}, { chunk, signal }) => {
        const c = SillyTavern.getContext();
        if (!Array.isArray(messages) || !messages.length) throw new Error('No messages to send.');
        const msgs = messages.map(m => ({ role: String(m.role), content: String(m.content ?? ''), ...(Array.isArray(m.tool_calls) ? { tool_calls: m.tool_calls, ...(m.reasoning_content ? { reasoning_content: String(m.reasoning_content) } : {}) } : {}), ...(m.tool_call_id ? { tool_call_id: String(m.tool_call_id) } : {}) }));
        const max = Math.max(1, Math.min(Math.floor(Number(maxTokens)) || 1024, 131072));
        const cmOff = c.extensionSettings.disabledExtensions.includes('connection-manager');
        const given = overridePayload && typeof overridePayload === 'object' && !Array.isArray(overridePayload) ? overridePayload : {};
        const profile = profileId && !own && !cmOff ? c.extensionSettings.connectionManager?.profiles?.find(p => p.id === String(profileId)) : null;
        const mode = profile ? (profile.mode === 'tc' ? 'tc' : 'cc') : 'cc';
        const calls = [], more = { finish: '', usage: null, by: '' };
        const read = d => {
            const at = i => (calls[i] ??= { id: '', name: '', args: '' });
            const put = (i, id, name, args) => { const x = at(i); if (id) x.id = String(id); if (name && !x.name) x.name = String(name); if (args && typeof args === 'object') x.args = args; else if (typeof args === 'string') x.args = (typeof x.args === 'string' ? x.args : '') + args; };
            const ch = d?.choices?.[0], m = ch?.delta?.tool_calls ? ch.delta : ch?.message;
            (Array.isArray(m?.tool_calls) ? m.tool_calls : []).forEach((t, i) => put(Number.isInteger(t.index) ? t.index : i, t.id, t.function?.name, t.function?.arguments));
            // Claude, Cohere and Google have their own shapes.
            if (d?.content_block?.type === 'tool_use') put(d.index ?? 0, d.content_block.id, d.content_block.name, '');
            if (d?.delta?.type === 'input_json_delta') put(d.index ?? 0, '', '', d.delta.partial_json || '');
            if (Array.isArray(d?.content)) d.content.forEach((t, i) => { if (t?.type === 'tool_use') put(i, t.id, t.name, t.input || {}); });
            const co = d?.delta?.message?.tool_calls || (Array.isArray(d?.message?.tool_calls) ? null : d?.message?.tool_calls);
            if (co && !Array.isArray(co)) put(d.index ?? 0, co.id, co.function?.name, co.function?.arguments); else if (Array.isArray(d?.message?.tool_calls)) d.message.tool_calls.forEach((t, i) => put(i, t.id, t.function?.name, t.function?.arguments));
            for (const p of d?.candidates?.[0]?.content?.parts || d?.responseContent?.parts || []) if (p?.functionCall) put(calls.length, '', p.functionCall.name, p.functionCall.args || {});
            if (typeof d?.provider === 'string' && d.provider) more.by = d.provider.slice(0, 60);
            const end = ch?.finish_reason || d?.delta?.stop_reason || d?.stop_reason || d?.delta?.finish_reason || d?.candidates?.[0]?.finishReason;
            if (end) more.finish = /^(length|max_tokens)$/i.test(end) ? 'length' : String(end);
            if (d?.usage || d?.usageMetadata) more.usage = { ...more.usage, ...(d.usage || d.usageMetadata) };
        };
        const taps = ${TAPS};
        let reading = null, refused = '';
        // What the provider said when it refused: SillyTavern keeps only the number (and makes a 400 of a 401).
        const why = no => {
            let t = String(no.text || ''); try { const j = JSON.parse(t), e = j.error ?? j; t = String(e?.message || (typeof e === 'string' ? e : '') || j.message || j.detail || ''); } catch { if (/<html|<!doctype/i.test(t)) t = ''; }
            return 'Got response status ' + (no.status === 400 && /unauthorized/i.test(no.says) ? 401 : no.status) + (t && t !== '[object Object]' ? ': ' + t.slice(0, 400) : '');
        };
        if (mode === 'cc' && signal) taps.set(signal, (body, type, no) => {
            if (no) { refused = why(no); return; }
            reading = (async () => {
                const from = body.pipeThrough(new TextDecoderStream()).getReader(), lines = !/json/.test(type) || stream;
                let rest = '';
                for (;;) {
                    const { done, value } = await from.read();
                    rest += value || '';
                    if (lines) { const all = rest.split(/\\r?\\n/); rest = done ? '' : all.pop(); for (const l of all) if (l.startsWith('data:')) { try { read(JSON.parse(l.slice(5))); } catch { /* [DONE], or not for us */ } } }
                    if (done) break;
                }
                if (!lines) try { read(JSON.parse(rest)); } catch { /* not JSON */ }
            })().catch(() => {});
        });
        const answer = async x => { await reading; const list = calls.filter(k => k?.name); return { ...x, ...(list.length ? { toolCalls: list } : {}), ...(more.finish ? { finish: more.finish } : {}), ...(more.by ? { by: more.by } : {}), ...(more.usage ? { usage: JSON.parse(JSON.stringify(more.usage)) } : {}) }; };
        let overrides = { ...given, ...(mode === 'cc' && Array.isArray(tools) && tools.length ? { tools, tool_choice: 'auto' } : {}), ...(mode === 'cc' && schema ? { json_schema: { name: 'reply', description: 'The reply', strict: false, value: schema } } : {}) };
        if (steady && !own) {
            const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);
            if (mode === 'tc') {
                const p = (profile?.preset && c.getPresetManager('textgenerationwebui')?.getCompletionPresetByName?.(profile.preset)) || c.textCompletionSettings || {};
                const t = num(p.temp);
                overrides = { temperature: t === null ? 0.6 : Math.min(t, 0.6), repetition_penalty: 1, rep_pen: 1, repeat_penalty: 1, dry_multiplier: 0, xtc_probability: 0, mirostat_mode: 0, mirostat: 0, ...given };
            } else {
                const name = profile ? profile.preset : c.getPresetManager('openai')?.getSelectedPresetName?.();
                const p = (name && c.getPresetManager('openai')?.getCompletionPresetByName?.(name)) || {};
                const t = num(p.temperature ?? c.chatCompletionSettings?.temp_openai);
                overrides = { temperature: t === null ? 0.6 : Math.min(t, 0.6), ...overrides };
            }
        }
        const r = c.powerUserSettings?.reasoning || {};
        const reasoningTemplate = { prefix: String(r.prefix ?? ''), suffix: String(r.suffix ?? '') };
        let res, fallback = false;
        if (own) {
            const C = c.ChatCompletionService, custom = own.source === 'custom', bearer = { mode: 'bearer', required: false }, credential = { mode: 'legacy-custom', id: own.secretId || null };
            const t = own.temperature ?? (steady ? 0.6 : undefined), post = String(own.post || '');
            // Left out on purpose: what the chat has set for itself. (Before the service's own fields: those count.)
            const out = Object.fromEntries(['frequency_penalty', 'presence_penalty', 'top_p', 'top_k', 'top_a', 'min_p', 'repetition_penalty', 'seed', 'n', 'stop', 'logprobs', 'logit_bias', 'verbosity', 'request_image_resolution', 'request_image_aspect_ratio', 'provider', 'quantizations', 'allow_fallbacks',
                'use_fallback', 'middleout', 'nanogpt_provider', 'nanogpt_payg_override', 'additional_parameters', 'reverse_proxy', 'proxy_password'].map(k => [k, undefined]));
            const snapshot = custom ? { version: 1, settings: { custom_url: own.url, custom_model: own.model, custom_include_headers: '', 
                // (SillyTavern sends the effort there only for models of OpenAI)
                custom_include_body: own.effort && own.effort !== 'auto' ? 'reasoning_effort: ' + (own.effort === 'min' ? 'minimal' : own.effort) : '', custom_exclude_body: '', custom_prompt_post_processing: post }, provider: null, models: { mode: 'discover', suggestions: [] }, auth: bearer, credential } : undefined;
            const body = await C.presetToGeneratePayload({ show_thoughts: true, reasoning_effort: own.effort || 'auto', enable_web_search: false, function_calling: false, reverse_proxy: '', proxy_password: '', bias_preset_selected: '', seed: -1, n: 1, openai_max_tokens: max }, {}, {
                ...out, stream: !!stream, messages: msgs, max_tokens: max, model: own.model, chat_completion_source: own.source, temperature: t, request_images: false,
                ...(custom ? {} : { secret_id: own.secretId || undefined, custom_prompt_post_processing: post }), ...(own.set || {}), ...overrides,
            }, snapshot);
            try { res = await C.sendRequest(body, true, signal); } catch (e) { throw refused ? new Error(refused, { cause: e }) : e; }
        } else if (profileId && !cmOff) {
            try {
                res = await c.ConnectionManagerRequestService.sendRequest(String(profileId), msgs, max, { stream: !!stream, signal, includePreset: true, includeInstruct: true }, overrides);
            } catch (e) {
                // SillyTavern says only "API request failed": the provider's own reason is in cause.
                const said = refused || e?.cause?.message;
                throw new Error(said && !String(e.message).includes(said) ? e.message + ': ' + said : e.message, { cause: e });
            }
        } else {
            if (c.mainApi !== 'openai') throw new Error('Pick a Connection Profile: without one, only a Chat Completion connection can be used.');
            fallback = true;
            const s = c.chatCompletionSettings;
            res = await c.ChatCompletionService.processRequest({
                stream: !!stream, messages: msgs, max_tokens: max,
                model: c.getChatCompletionModel(), chat_completion_source: s.chat_completion_source,
                custom_url: s.custom_url, reverse_proxy: s.reverse_proxy, proxy_password: s.proxy_password, ...overrides,
            }, { presetName: c.getPresetManager('openai')?.getSelectedPresetName?.() }, true, signal);
        }
        if (typeof res === 'function') {
            let last = { text: '' };
            let sent = '', thought = 0, called = '';
            // Pieces that add nothing (a provider's closing piece) aren't passed on.
            // Thinking can be very long: only its end goes along, and how long it is.
            for await (const part of res()) {
                last = part;
                const text = String(part.text ?? ''), r = String(part.state?.reasoning || ''), calling = calls.findLast(x => x?.name)?.name || '';
                if (text === sent && r.length === thought && calling === called) continue;
                sent = text; thought = r.length; called = calling;
                chunk({ text, ...(thought ? { reasoning: r.slice(-2000), reasoningLength: thought } : {}), ...(calling ? { calling } : {}) });
            }
            return answer({ text: String(last.text ?? ''), reasoning: String(last.state?.reasoning || ''), fallback, mode, reasoningTemplate });
        }
        return answer({ text: res?.content && typeof res.content === 'object' ? JSON.stringify(res.content) : String(res?.content ?? ''), reasoning: String(res?.reasoning || ''), fallback, mode, reasoningTemplate });
    }`,
};

// The call table in the page (made once per page load).
const TABLE = `(() => {
    if (window.__stDesktopCalls) return;
    const calls = new Map();
    const wake = c => { const w = c.wake; c.wake = null; w?.(); };
    window.__stDesktopCalls = Object.freeze({
        start(id, fn, args) {
            const add = (q, d) => { const t = x => x && typeof x === 'object' && typeof x.text === 'string' && Object.keys(x).every(k => ['text', 'reasoning', 'reasoningLength', 'calling'].includes(k)); if (q.length && t(d) && t(q[q.length - 1])) q[q.length - 1] = d; else q.push(d); };
            const c = { q: [], done: false, result: undefined, error: null, aborted: false, wake: null, ctl: new AbortController() };
            calls.set(id, c);
            Promise.resolve().then(() => fn(args, { chunk: d => { add(c.q, d); wake(c); }, signal: c.ctl.signal })).then(
                r => { c.result = r; c.done = true; wake(c); },
                e => { c.error = String(e?.message || e); c.aborted = c.ctl.signal.aborted || e?.name === 'AbortError'; c.done = true; wake(c); });
        },
        async take(id) {
            const c = calls.get(id);
            if (!c) return { gone: true };
            if (!c.q.length && !c.done) await new Promise(r => { c.wake = r; setTimeout(r, 15000); });
            const out = { chunks: c.q.splice(0), done: c.done, result: c.result, error: c.error, aborted: c.aborted };
            if (c.done) calls.delete(id);
            return out;
        },
        abort(id) { calls.get(id)?.ctl.abort(); },
    });
})();`;

export const RELOADED = 'SillyTavern reloaded during the request.';
const ABORTED = 'The request was stopped (aborted).';

// Runs FUNCTIONS[name] in wc's page. onChunk(data) for each piece a function
// streams; signal stops it. Rejects when the page navigates, reloads,
// crashes or closes before the answer.
const LOADING = 'SillyTavern is still loading (or it asks for a login). Try again in a moment.';
const NOT_ANSWERING = "SillyTavern's page stopped answering.";
const TAKE_LIMIT = 30000; // the page answers a take within 15 s

// Runs FUNCTIONS[name] in wc's page. onChunk(data) for each piece a function
// streams; signal stops it (the add-on hears at once, even when the page is
// busy). Rejects when the page loads a new document, crashes or closes
// before the answer; a call given up on is stopped in the page too.
export async function run(wc, name, args = {}, { onChunk, signal } = {}) {
    if (!Object.hasOwn(FUNCTIONS, name)) throw new Error(`No page function "${name}".`);
    if (signal?.aborted) throw new Error(ABORTED);
    const id = crypto.randomBytes(12).toString('hex');
    const data = JSON.parse(JSON.stringify(args ?? {})); // plain data only
    let fail = null;
    const failP = new Promise((_, reject) => { fail = msg => reject(new Error(msg)); });
    failP.catch(() => {});
    // Only a committed new document counts: a navigation that starts but is
    // cancelled (a link that opens in the browser) or turns into a download
    // leaves the page and the call alive.
    const onNav = () => fail(RELOADED);
    const onGone = () => fail(RELOADED);
    wc.on('did-navigate', onNav);
    wc.on('render-process-gone', onGone);
    wc.once('destroyed', onGone);
    const stopInPage = () => { if (!wc.isDestroyed()) wc.executeJavaScript(`window.__stDesktopCalls?.abort(${JSON.stringify(id)})`).catch(() => {}); };
    const onAbort = () => { stopInPage(); fail(ABORTED); };
    signal?.addEventListener('abort', onAbort, { once: true });
    const inPage = (code, limit = 0) => {
        let timer;
        const parts = [wc.executeJavaScript(code), failP];
        if (limit) parts.push(new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(NOT_ANSWERING)), limit); }));
        return Promise.race(parts).finally(() => clearTimeout(timer));
    };
    let finished = false;
    try {
        await inPage(`${TABLE}
window.__stDesktopCalls.start(${JSON.stringify(id)}, ${FUNCTIONS[name]}, ${JSON.stringify(data)});`);
        for (;;) {
            const r = await inPage(`window.__stDesktopCalls ? window.__stDesktopCalls.take(${JSON.stringify(id)}) : { gone: true }`, TAKE_LIMIT);
            if (r?.gone) { finished = true; throw new Error(RELOADED); }
            for (const c of r.chunks || []) { try { onChunk?.(c); } catch { /* the add-on's own error */ } }
            if (!r.done) continue;
            finished = true;
            if (r.error) throw new Error(r.aborted || signal?.aborted ? ABORTED : /SillyTavern is not defined/.test(r.error) ? LOADING : r.error);
            return r.result;
        }
    } finally {
        wc.removeListener('did-navigate', onNav);
        wc.removeListener('render-process-gone', onGone);
        wc.removeListener('destroyed', onGone);
        signal?.removeEventListener('abort', onAbort);
        if (!finished) stopInPage();
    }
}
