// Co-pilot: running the read-only lookups a reply asks for. Every result goes
// back to the model as data (fenced in <lookup_results>), never acted on; an
// error is reported to the model as text, not thrown.
'use strict';
const show = require('./material.cjs');
const sent = require('./sent.cjs');
const R = require('./replace.cjs');
const keys = require('./keys.cjs');
const build = require('./build.cjs');
const texts = require('./texts.cjs');
const web = require('./web.cjs');
const settings = require('./settings.cjs');
const story = require('./apply-story.cjs');
// None of the request's own blocks can be opened or closed by what was read.
const { fence } = require('./context.cjs');
const { CARD } = require('./fields.cjs');

const MAX_RESULT = 20000; // characters of one result
const MAX_LIST = 100;
const SEARCH_SCAN = 5000; // newest messages a search looks at
const MAX_FOUND = 30;     // lorebook entries a search gives back

// What one lookup shows in the panel's step line.
const SUMMARY = {
    list_characters: a => (a.search ? `Searched characters for "${a.search}"` : 'Listed characters'),
    read_card: a => `Read the card ${a.avatar}${a.fields?.length ? ` (${a.fields.join(', ')})` : ''}`,
    list_chats: a => `Listed the chats of ${a.avatar}`,
    read_messages: a => `Read messages ${a.from}–${a.to}${a.thinking ? ', with the AI\'s thinking' : ''}`,
    search_messages: a => `Searched the chat for "${a.text}"`,
    list_presets: () => 'Listed presets',
    read_preset: a => `Read the preset ${a.name}${a.prompts?.length ? ` (${a.prompts.join(', ')})` : a.regexes !== undefined ? ' (its regexes)' : ''}`,
    list_personas: () => 'Listed personas',
    read_persona: a => `Read the persona ${a.avatar ?? 'in use'}`,
    list_lorebooks: () => 'Listed lorebooks',
    read_lorebook: a => `Read the lorebook ${a.name}${a.from ? ` from entry ${a.from + 1} on` : ''}`,
    search_lorebook: a => `Searched ${a.name ? `the lorebook ${a.name}` : 'the active lorebooks'} for "${a.text}"`,
    read_story: () => 'Read the story so far',
    read_sent_prompt: a => `Looked at what ${a.index != null ? `reply ${a.index}` : 'the last reply'} was made from${a.part ? ` (${a.part})` : ''}`,
    check_lorebook_keys: a => `Checked the lorebook keys against the whole chat${a.name ? ` (${a.name})` : ''}`,
    read_next_prompt: () => 'Looked at what the chat\'s AI would get now',
    chat_stats: () => 'Counted how the replies of the chat look',
    try_reply: () => 'Let the chat\'s AI write a test reply',
    test_lorebooks: a => (a.keys?.length ? `Tested keys: ${a.keys.slice(0, 5).join(', ')}` : a.uid != null ? `Tested entry ${a.uid} of ${a.name}` : 'Tested which lorebook entries fire'),
    chat_details: () => 'Looked at what else shapes this chat',
    read_lorebook_entry: a => `Read entry ${a.uid} of ${a.name}`,
    count_tokens: () => 'Counted tokens',
    find_settings: a => (a.search ? `Looked for the setting "${a.search}"${a.place ? ` in ${a.place}` : ''}` : a.place ? `Looked through the settings of ${a.place}` : 'Looked at where the settings are'),
    list_extensions: () => 'Listed the extensions',
    read_extension_guide: a => `Read the guide of ${a.name}${a.search ? ` ("${a.search}")` : ''}`,
    read_test: () => 'Looked at the test SillyTavern',
    read_look: () => 'Looked at how SillyTavern looks now',
    try_extension: a => `Tried ${a.name ? `"${a.name}"` : 'the extension'} in the test SillyTavern`,
    try_together: () => 'Tried all parts together in the test SillyTavern',
    check_extensions: () => 'Checked the extensions in the test SillyTavern',
    read_extension: a => `Read the code of ${a.name || 'the extension'}`,
    read_st_code: a => (a.guide ? `Read SillyTavern's guide (${a.guide})` : a.search ? `Searched SillyTavern's code for "${a.search}"` : `Read SillyTavern's ${a.file}`),
    read_text: a => (a.search ? `Searched ${a.name} for "${a.search}"` : `Read on in ${a.name}`),
    web_search: a => web.says('web_search', a),
    read_page: a => web.says('read_page', a),
    read_memory: a => `Read its notes${a.search ? ` for "${a.search}"` : ''}`,
    search_sessions: a => `Searched earlier sessions for "${a.search}"`,
    read_session: () => 'Read an earlier session',
    read_playbook: a => `Read the skill ${a.name}`,
    use_plugin: a => `Used ${a.tool} of the plugin ${a.plugin}`,
    try_plugin: () => 'Tried the plugin in its closed page',
    read_plugin: a => `Read the files of the plugin${a.name ? ` ${a.name}` : ''}`,
    read_playbook_file: a => `Read ${a.file} of the skill ${a.name}${a.search ? ` for "${a.search}"` : ''}`,
};

// api: the add-on's api (api.sillytavern.page / request).
// playbook(name): attaches one to the running message and says so. Its text
// doesn't come back here: what is in lookup results is material, a playbook isn't.
// held(kind, name): what the user left out and doesn't want looked up, as (key, off) => true; null: nothing.
const LEFT = 'left out by the user, who doesn\'t want it looked up: ask them to tick it if you need it';
async function runOne(api, tool, a, { playbook = null, signal = null, textOf = null, noteOf = null, past = null, bookFile = null, plugin = null, room = MAX_RESULT, pageRoom = undefined, held = () => null, store = null, checkUp = null, together = null, online = null, tests = null } = {}) {
    const page = (n, x) => api.sillytavern.page(n, x);
    switch (tool) {
        case 'list_characters': {
            const q = String(a.search || '').toLowerCase();
            const all = (await page('lists')).characters.filter(c => !q || c.name.toLowerCase().includes(q));
            return { count: all.length, characters: all.slice(0, MAX_LIST) };
        }
        // (a string is passed on as it is: the thing's plain text; { head, parts,
        // more }: whole parts as long as there is room, then more(those left out))
        case 'read_card': {
            const c = await page('character', { avatar: a.avatar });
            const no = (a.fields || []).find(f => !Object.hasOwn(CARD, f));
            if (no !== undefined) throw new Error(`A card has no field "${no.slice(0, 40)}". Its fields: ${Object.keys(CARD).join(', ')}.`);
            const no2 = held('card', a.avatar), key = k => (k.startsWith('alternate_greetings#') ? `${k}@${a.avatar}` : /^character_note_/.test(k) ? 'character_note' : k), gone = k => !!no2?.(key(k), false);
            const { head, parts, empty } = show.cardParts(c, a.fields?.length ? a.fields : null, gone), stay = parts.filter(([k, text]) => !gone(k) && text), left = parts.filter(x => !stay.includes(x)).map(x => x[0]);
            const some = parts.some(x => x[0] === 'alternate_greetings') && c.alternate_greetings.some((g, i) => gone(`alternate_greetings#${i + 1}`)) && !left.includes('alternate_greetings') ? ['some of the alternate greetings'] : [];
            if (left.length && !stay.length) throw new Error(`${left.join(', ')}: ${LEFT}.`);
            return { head: [head, ...(empty.length ? [`empty: ${empty.join(', ')}`] : []), ...(left.length + some.length ? [`(${[...left, ...some].join(', ')}: ${LEFT}.)`] : [])].join('\n'), parts: stay, skip: true, more: left => `(No room for: ${left.join(', ')}. Read them with "fields".)` };
        }
        case 'list_chats': {
            const r = await api.sillytavern.request('POST', '/api/characters/chats', { avatar_url: a.avatar });
            // No chats folder: SillyTavern answers { error: true }.
            const list = (Array.isArray(r) ? r : []).filter(c => c && c.file_name);
            // Older chats keep dates as text ("2023-5-13 @14h 22m"): passed on as they are.
            const when = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v ?? '') : d.toISOString(); };
            return { count: list.length, chats: list.slice(0, MAX_LIST).map(c => ({ file_name: c.file_name, messages: c.chat_items ?? null, size: c.file_size ?? null, last_used: c.last_mes ? when(c.last_mes) : null })) };
        }
        case 'read_messages': {
            const from = Math.max(0, a.from), to = Math.min(a.to, from + 199);
            if (a.thinking && held('thinking')) throw new Error(`The AI's thinking is ${LEFT}.`);
            const got = await page('chatMessages', { from, to, full: true, ...(a.thinking ? { thinking: 'text' } : {}) }), noHidden = !!held('messages');
            if (!got.messages?.length) throw new Error(`The open chat has ${got.total ?? 0} messages${got.total ? ` (0 to ${got.total - 1})` : ''}: there are none from ${from} to ${to}.`);
            const end = Math.min(a.to, got.total - 1);
            return { head: `The open chat has ${got.total} messages (0 to ${got.total - 1}).`, parts: got.messages.map(m => [m.index, noHidden && m.isSystem ? `#${m.index} (hidden from the AI: ${LEFT})` : show.message(m, got.thinkFormat)]), marks: new Map(got.messages.filter(m => !(noHidden && m.isSystem)).map(m => [m.index, R.markOf(m)])),
                more: left => `(More: read_messages with "from": ${left[0]}, "to": ${end}.)`, rest: end > to ? [to + 1] : [] };
        }
        case 'search_messages': {
            const c = await page('context');
            if (!c.chatId) throw new Error('No chat is open.');
            const q = String(a.text).toLowerCase(), limit = Math.max(1, Math.min(50, a.limit || 20));
            const found = [];
            for (let to = c.messageCount - 1; to >= 0 && to >= c.messageCount - SEARCH_SCAN && found.length < limit; to -= 500) {
                const got = await page('chatMessages', { from: Math.max(0, to - 499), to });
                for (const m of got.messages.reverse()) {
                    const at = m.text.toLowerCase().indexOf(q);
                    // (the part around the match: it may stand deep inside a long message)
                    const a0 = Math.max(0, at - 200), text = `${a0 ? '…' : ''}${m.text.slice(a0, at + q.length + 200)}${at + q.length + 200 < m.text.length ? '…' : ''}`;
                    if (at >= 0 && !(m.isSystem && held('messages'))) found.push({ ...m, text });
                    if (found.length >= limit) break;
                }
            }
            if (!found.length) return `No message holds that text${c.messageCount > SEARCH_SCAN ? ` (the newest ${SEARCH_SCAN} were searched)` : ''}. Try a shorter word, or one in the language of the chat.`;
            return { head: `${found.length} message${found.length === 1 ? '' : 's'} with that text (only the part around it; read_messages gives the whole message):`, parts: found.sort((x, y) => x.index - y.index).map(m => [m.index, show.message(m)]), more: left => `(${left.length} more.)` };
        }
        case 'list_presets': return { presets: (await page('lists')).presets };
        case 'read_preset': {
            const p = await page('preset', { name: a.name });
            if (a.regexes !== undefined) {
                const parts = show.regexParts(p.preset, a.regexes), n = p.preset.extensions?.regex_scripts?.length || 0;
                if (!parts.length) return `${n ? `No regex of the preset "${p.name}" has "${a.regexes.slice(0, 60)}" in it; it has ${n} ("all": their names).` : `The preset "${p.name}" has no regexes.`}`;
                return { head: `name: ${p.name}\nregexes, in the order they run:`, parts, more: left => `(No room for ${left.length} more. Look for a word instead, like a part of the name.)` };
            }
            const all = show.presetParts(p.name, p.preset), no2 = held('preset', p.name) || held('preset', a.name), gone = id => !!no2?.(id, all.states.get(id) !== 'on'), { parts } = all, left = no2 ? parts.filter(x => gone(x[0]) && !/ text="filled in by SillyTavern">$/.test(x[1])).map(x => x[0]) : [];
            const head = no2?.('#settings', false) ? `name: ${p.name.replace(/[\r\n]/g, ' ')}\n(its settings: ${LEFT}.)` : all.head;
            if (left.length && a.prompts?.length && a.prompts.every(id => left.includes(id))) throw new Error(`${a.prompts.join(', ')}: ${LEFT}.`);
            if (left.length) return { head: `${head}\n(${left.join(', ')}: ${LEFT}.)`, parts: parts.filter(x => !left.includes(x[0]) && (!a.prompts?.length || a.prompts.includes(x[0]))), skip: true, more: rest => `(No room for the prompts: ${rest.join(', ')}. Read them with "prompts".)` };
            if (!a.prompts?.length) return { head, parts, skip: true, more: left => `(No room for the prompts: ${left.join(', ')}. Read them with "prompts".)` };
            const no = a.prompts.find(id => !parts.some(x => x[0] === id));
            if (no !== undefined) throw new Error(`The preset "${p.name}" has no prompt "${no.slice(0, 60)}". Its prompts: ${parts.map(x => x[0]).join(', ')}.`);
            return { head, parts: parts.filter(x => a.prompts.includes(x[0])), skip: true, more: left => `(No room for the prompts: ${left.join(', ')}. Read fewer at once.)` };
        }
        case 'list_personas': return { personas: (await page('lists')).personas };
        case 'read_persona': return show.persona(await page('persona', { avatar: a.avatar ?? null }));
        case 'list_lorebooks': return { lorebooks: (await page('lists')).lorebooks };
        case 'read_lorebook': {
            const b = await page('lorebook', { name: a.name }), n = b.entries.length, from = Math.max(0, a.from || 0);
            if (from && from >= n) throw new Error(`The lorebook ${a.name} has ${n} entries: "from" must be below ${n}.`);
            return { head: `name: ${b.name.replace(/[\r\n]/g, ' ')}\n${n} entr${n === 1 ? 'y' : 'ies'}${from ? `, from number ${from + 1} on` : ''}`, parts: b.entries.slice(from).map((e, i) => [from + i, heldEntry(held, a.name, e) ? `(entry ${e.uid}: ${LEFT})` : show.entry(e)]),
                more: left => `(${left.length} more entries: read_lorebook with "from": ${left[0]}. Or look for one with search_lorebook.)` };
        }
        case 'search_lorebook': {
            const q = String(a.text).toLowerCase().trim();
            if (!q) throw new Error('"text" is empty: say what to look for.');
            const books = a.name ? [a.name] : (await page('now')).lorebooks || [];
            if (!books.length) throw new Error('No lorebook is active in this chat: give the lorebook\'s "name" (see list_lorebooks).');
            const found = [];
            for (const name of books) {
                const b = await page('lorebook', { name });
                for (const e of b.entries) if (!heldEntry(held, name, e) && [e.comment, e.content, ...(e.keys || []), ...(e.secondaryKeys || [])].some(t => String(t).toLowerCase().includes(q))) found.push([e.uid, `lorebook: ${name.replace(/[\r\n]/g, ' ')}\n${show.entry(e)}`]);
            }
            return { head: `${found.length} entr${found.length === 1 ? 'y' : 'ies'} with that text in ${books.map(b => `"${b}"`).join(', ')}.`, parts: found.slice(0, MAX_FOUND), more: left => `(${left.length} more: search for something more exact.)`, rest: found.slice(MAX_FOUND).map(x => x[0]) };
        }
        case 'chat_details': return show.details(await page('chatDetails'));
        case 'chat_stats': {
            const all = []; for (let from = 0; ;) { const r = await page('chatMessages', { from, to: from + 499 }); all.push(...r.messages); from += 500; if (!r.messages.length || from >= r.total) break; }
            return require('./stats.cjs').text(all, a);
        }
        case 'read_next_prompt': {
            if (held('card') || held('preset') || held('lorebook') || held('persona')) throw new Error(`The whole prompt: ${LEFT}.`);
            const r = await api.sillytavern.page('tryReply', { only: true }, { signal }), sizes = (await page('tokenCounts', { texts: r.sent.map(m => m.text) })).counts, n = r.sent.length;
            // (the chat itself can be read elsewhere: each of its messages only as a line)
            const t = r.sent.map((m, i) => `[${i + 1}] ${m.role}, ${sizes[i]} tokens${m.chat ? ' (the chat)' : ''}: ${m.chat && m.text.length > 160 ? `${m.text.slice(0, 160).replace(/\s+/g, ' ')}…` : m.text}`).join('\n\n');
            const head = `What SillyTavern would send now, ${r.again ? 'for another version of the last reply' : 'for the next reply'}: ${n} messages, ${sizes.reduce((a, b) => a + b, 0).toLocaleString('en-US')} tokens (nothing was sent).`;
            return `${head}\n${a.search != null && String(a.search).trim() ? texts.search(t, a.search) : texts.part(t, a.from || 0, Math.max(500, room - 300))}`;
        }
        case 'try_reply': {
            if (!await tests?.()) throw new Error('The user doesn\'t want a test reply now. Go on without it, and say that it is untested.');
            const r = await api.sillytavern.page('tryReply', {}, { signal });
            return `A test reply by ${r.model || 'the chat\'s AI'}, ${r.again ? 'as another version of the last reply' : 'as the next reply'} (${r.messages} messages were sent${r.thinking ? `, and it thought for ${r.thinking.toLocaleString('en-US')} characters first` : ''}${r.finish === 'length' ? '; it was cut off at the longest reply the preset allows' : ''}). The chat is as it was:\n${r.text || '(nothing came)'}`;
        }
        case 'check_lorebook_keys': {
            const lore = await page('loreEntries', { content: true }), list = a.name == null ? lore.entries : lore.entries.filter(e => e.book === a.name);
            if (!list.length) throw new Error(a.name == null ? 'No lorebook is active in this chat.' : `The lorebook ${a.name} isn't active in this chat. Active: ${[...new Set(lore.entries.map(e => e.book))].join(', ') || 'none'}.`);
            const chat = [];
            for (let from = 0; ;) { const r = await page('chatMessages', { from, to: from + 499 }); chat.push(...r.messages); from += 500; if (!r.messages.length || from >= r.total) break; }
            return keys.text(await keys.wholeChat(chat, list, lore.settings, signal));
        }
        case 'test_lorebooks': {
            if (a.name == null && a.uid != null) throw new Error('Give the lorebook\'s "name" with the "uid".');
            const r = await page('loreScan', { ...(a.uid == null ? {} : { book: a.name, uid: a.uid }), ...(String(a.text ?? '').trim() ? { text: String(a.text).slice(0, 20000) } : {}), ...(a.keys?.length ? { keys: a.keys.slice(0, 40) } : {}) });
            return show.scan(r, a.uid == null ? a.name : null);
        }
        case 'read_story': {
            const s = await story.storyOf(api), k = await sent.known(page).catch(() => null);
            return story.tell(s, k?.chatId === s.chatId ? k.lost : null);
        }
        case 'read_sent_prompt': {
            const said = String(a.part ?? '').trim().toLowerCase(), part = ({ '': null, all: null, full: null, everything: null, table: null, preset: 'other', rest: 'other', system: 'other', messages: 'chat', character: 'card', lorebook: 'lorebooks', world_info: 'lorebooks', note: 'notes' })[said] ?? (['', 'all', 'full', 'everything', 'table'].includes(said) ? null : said);
            if (part !== null && !sent.PARTS.includes(part)) throw new Error(`There is no part "${part.slice(0, 40)}". The parts: ${sent.PARTS.join(', ')}.`);
            // (the whole text of a card, preset or lorebook stands in there, too)
            if ({ card: held('card'), other: held('preset'), lorebooks: held('lorebook') }[part]) throw new Error(`The text of this part: ${LEFT}.`);
            const g = await sent.gather(page, a.index ?? null, { compare: part === null }).catch(e => { throw /no record/i.test(e.message) ? new Error(`${e.message} read_next_prompt shows what the AI would get now.`) : e; });
            if (part === null) return `${sent.text(g.analysis, g.tokens, g.before)}\n(The text of a part: read_sent_prompt with "index": ${g.index} and "part": ${g.analysis.parts.map(p => p.key).join(', ')}. Prompts of replies it can read: ${g.records.slice(-12).join(', ')}.)`;
            const p = g.analysis.parts.find(x => x.key === part), head = `${sent.sentLine(g.analysis)}\n${sent.LABEL[part]}, as sent for reply ${g.index}:`;
            if (!p) return `${head} not found in it as a part of its own (it may be empty, or stand inside another part: look at "other").`;
            if (part === 'chat') return { head, parts: g.analysis.chatText, more: left => `(More messages of it: ${left[0]} to ${left.at(-1)}. Read them with read_messages.)` };
            if (part === 'lorebooks') return { head, parts: g.analysis.entries.map((e, i) => [i, `${keys.name(e)} (${e.why}):\n${e.text}`]), more: left => `(${left.length} more entries: read_lorebook_entry.)` };
            return `${head}\n${p.text}`;
        }
        case 'read_lorebook_entry': {
            const b = await page('lorebook', { name: a.name });
            const e = b.entries.find(x => x.uid === a.uid);
            if (!e) throw new Error(`The lorebook ${a.name} has no entry ${a.uid}.`);
            if (heldEntry(held, a.name, e)) throw new Error(`Entry ${a.uid}: ${LEFT}.`);
            return show.entry(e);
        }
        case 'read_test': return require('./bench.cjs').shown(api);
        case 'read_look': return require('./looks.cjs').shownLook(api);
        case 'try_extension': return build.tryIt(api, a, store);
        case 'try_together': return together(a.test || '');
        case 'check_extensions': return checkUp(!!a.again);
        case 'read_extension': return build.readOwn(api, a, store);
        case 'read_st_code': return build.nudge(store, build.readCode(api.sillytavern.folder(), a, Math.min(room, 9000)));
        case 'count_tokens': return { count: (await page('tokenCounts', { texts: [a.text] })).counts[0] };
        case 'find_settings': return settings.find(api, a);
        case 'list_extensions': return settings.list(api);
        case 'read_extension_guide': {
            const g = await settings.guideText(api, a.name), text = texts.clean(g.text);
            return `The guide of "${g.name}":\n${a.search != null && String(a.search).trim() ? texts.search(text, a.search) : texts.part(text, a.from || 0, Math.min(room, 12000))}`;
        }
        case 'read_text': {
            const { text, note = '' } = textOf?.(a.name) || {};
            if (text == null) throw new Error(`There is no text "${String(a.name).slice(0, 60)}" among the ticked material.`);
            return note + (a.search != null && String(a.search).trim() ? texts.search(text, a.search) : texts.part(text, a.from || 0, room));
        }
        case 'read_memory': {
            const id = String(a.id ?? '').replace(/[[\]\s]/g, '');
            if (!id) {
                if (!String(a.search ?? '').trim()) throw new Error('Give the "id" of a line, or words to "search" for.');
                const l = past?.notes(a.search) || [];
                return l.length ? l.slice(0, 40).map(y => `- [${y.id}] (${y.about}) ${y.text}${y.more ? ` (details: ${y.more.length.toLocaleString('en-US')} characters)` : ''}`).join('\n') : 'No line in your memory has these words. Try fewer or others.';
            }
            const x = noteOf?.(id);
            if (!x) throw new Error(`There is no line ${id.slice(0, 12)} in your memory.`);
            if (!x.more) return `[${id}] ${x.text}\n(It has no details.)`;
            return `[${id}] ${x.text}\n${a.search != null && String(a.search).trim() ? texts.search(x.more, a.search) : texts.part(x.more, a.from || 0, Math.max(500, room - 400))}`;
        }
        case 'search_sessions': {
            if (!String(a.search ?? '').trim()) throw new Error('"search" is empty.');
            const l = (await past?.search(String(a.search))) || [];
            return l.length ? `Sessions with these words, the latest first (read one with read_session):\n${l.slice(0, 15).map(x => `- ${x.id} "${x.name}", ${new Date(x.updatedAt).toISOString().slice(0, 10)}${x.about ? `, with ${x.about}` : ''}${x.found ? `: ${x.found}` : ''}`).join('\n')}` : 'No earlier session has all these words. Try fewer or others.';
        }
        case 'read_session': { const t = past?.read(String(a.id ?? '').trim()); if (!t) throw new Error('There is no such session, or it is private. search_sessions has the ids.'); return texts.part(t, a.from || 0, Math.min(room, 12000)); }
        case 'web_search': case 'read_page': {
            const messages = await online?.(tool, a); // (the user's yes)
            if (!messages) throw new Error('The user doesn\'t want you to use the internet. Go on with what you have, and say what you couldn\'t check.');
            return tool === 'web_search' ? web.search(api, a, { signal }) : build.hereToo(api.sillytavern.folder(), a.url, await web.read(api, a, { signal, messages, room, page: pageRoom }));
        }
        case 'use_plugin': case 'try_plugin': case 'read_plugin': { if (!plugin) throw new Error('There are no plugins.'); return plugin(tool, a, signal, room); }
        case 'read_playbook_file': {
            const t = bookFile?.(String(a.name ?? '').toLowerCase(), String(a.file ?? '').replace(/^\.?\//, ''));
            if (t == null) throw new Error(`The playbook ${String(a.name).slice(0, 64)} has no file "${String(a.file).slice(0, 80)}".`);
            return a.search != null && String(a.search).trim() ? texts.search(t, a.search) : texts.part(t, a.from || 0, room);
        }
        case 'read_playbook': if (!playbook) throw new Error('There are no playbooks.'); return playbook(a.name);
        default: throw new Error(`Unknown tool ${tool}.`);
    }
}

const heldEntry = (held, book, e) => !!held('lorebook', book)?.(String(e.uid), !!e.disabled);

// Whole parts as long as they fit; what didn't is named at the end. skip: a
// part that is too big is passed over, the ones after it may fit (fields of a
// card), else it ends there (entries, messages: the next call goes on).
function assemble({ head, parts, more, skip = false, rest = [] }, room) {
    const out = [head], left = [], put = [];
    let size = head.length;
    for (const [id, text] of parts) {
        if ((left.length && !skip) || size + text.length + 1 > room) { left.push([id, text]); continue; }
        out.push(text);
        put.push(id);
        size += text.length + 1;
    }
    let cut = left.length > 0 || rest.length > 0;
    // Nothing fits: the first one, cut (else the model would never get on).
    if (out.length === 1 && left.length) {
        const [, text] = left.shift(), n = Math.max(200, room - head.length);
        out.push(`${text.slice(0, n)}\n…(cut: ${text.length - n} more characters of this one)`);
        cut = true;
    }
    const names = [...left.map(x => x[0]), ...rest];
    if (names.length) out.push(more(names));
    return { text: out.join('\n'), cut, put };
}

// Runs them in order. Returns { content (the message for the model), summary (lines for the panel) }.
// limit: characters this step may read (what the turn has left); each result
// gets an equal share, at most max. seen: what was looked up in this
// turn already (kept by the caller between steps).
async function run(api, lookups, signal, { limit = Infinity, max = MAX_RESULT, page = undefined, playbook = null, seen = new Map(), textOf = null, noteOf = null, past = null, bookFile = null, plugin = null, held = undefined, store = null, checkUp = null, together = null, online = null, tests = null } = {}) {
    const results = [], summary = [], read = []; // (read: marks of the messages that are whole in it)
    const each = Math.max(500, Math.min(max, Math.floor(limit / Math.max(1, lookups.length))));
    for (const { tool, args } of lookups) {
        if (signal?.aborted) break;
        const label = (SUMMARY[tool] || (() => tool))(args);
        // (some models ask for the same thing again and again; one that failed may
        // be tried again, one that was cut when there is more room now)
        const same = JSON.stringify([tool, args]), named = /^try_/.test(tool) || web.TOOLS.includes(tool) ? tool : `${tool} ${JSON.stringify(args)}`; // (not its whole code once more; and an address the model wrote isn't one that was read)
        if (seen.get(same) >= each) { results.push(`${named}:\nERROR: you asked for this already in this turn: the result is above. Go on with what you have.`); summary.push(`${label}: asked twice`); continue; }
        try {
            const got = await runOne(api, tool, args, { playbook, signal, textOf, noteOf, past, bookFile, plugin, room: each - 200, pageRoom: page, held, store, checkUp, together, online, tests });
            const made = got?.parts ? assemble(got, each) : null;
            if (got?.marks) read.push(...made.put.map(i => got.marks.get(i)).filter(Boolean));
            let text = made ? made.text : typeof got === 'string' ? got : JSON.stringify(got, null, 1);
            seen.set(same, (made ? !made.cut : text.length <= each) ? Infinity : each);
            if (!made && text.length > each) text = `${text.slice(0, each)}\n…(cut: ${text.length - each} more characters; ask for less)`;
            results.push(`${named}:\n${text}`);
            summary.push(label);
        } catch (e) {
            const msg = String(e.message || e).slice(0, 300);
            results.push(`${named}:\nERROR: ${msg}`);
            summary.push(`${label}: ${msg}`);
        }
    }
    const safe = results.map(fence);
    return { content: `<lookup_results>\n${safe.join('\n\n')}\n</lookup_results>`, sizes: safe.map(x => x.length), summary, ...(read.length ? { read } : {}) };
}

module.exports = { run, MAX_RESULT };
