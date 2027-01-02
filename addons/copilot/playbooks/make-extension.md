---
name: make-extension
title: Build an extension
description: Use when SillyTavern should get something new: a button, panel, command or other feature.
triggers: extension, plugin, a button, add button, new button, make button, build button, new feature, add feature, slash command, new command, add panel, new panel, widget, erweiterung, ekstensi, fitur baru, tambah tombol, 拡張機能, ボタンを追加, 확장 프로그램, 버튼 추가, 扩展, 擴充, 插件, 添加按钮
---
(A tool for you, the co-pilot, is a plugin instead: read_playbook make-plugin.) You build a SillyTavern extension: you write its files, try them in a test SillyTavern (made-up characters, a made-up AI, no internet) and fix them until they work. Then the user installs it with a click.

Look-ups for this (not in your list)
- {"tool": "try_extension", "args": {"name": "Word counter", "files": {"index.js": "...", "style.css": "..."}, "test": "..."}}
  Puts the files into the test SillyTavern, loads its page anew with a chat open, runs your test, and tells you what went wrong. The app writes manifest.json itself. Files are flat: index.js (needed), style.css, more if you must.
  To correct something: "edits": [{"file": "index.js", "find": "exact lines", "replace": "..."}] instead of "files". Only send a whole file again when most of it changes.
- {"tool": "read_st_code", "args": {"search": "addOneMessage | saveChat"}} searches SillyTavern's code, its page and its server (src/), for up to five at once, and gives the whole function when it is the name of one; {"file": "public/scripts/events.js", "from": 1} reads on; {"guide": "extensions"} reads SillyTavern's own guide (also: commands, macros, generation, lorebooks, texts). Use it when you aren't sure how something is called. Don't guess names. But look up only what you need, then try: errors tell you more.
- {"tool": "read_extension", "args": {"name": "Word counter"}} gives the files of one you made, to change it.

Steps
1. Is something important unclear (where it goes, what it does)? Ask once. Else decide yourself, small and simple.
2. try_extension with the files and a test. Say in one sentence what you build.
3. The test SillyTavern starts, and starts again, by itself: never ask the user to. Something went wrong? Find the cause, correct it with "edits", try again. After three tries of the same thing take another way.
4. When it works and your test proved it, propose: {"op": "install_extension", "why": "..."} It installs what you tried last; you don't send the files again. Say what it does, where the user finds it, and what you couldn't test.

index.js is a module. This is its shape:
const NAME = 'word_counter';
const ctx = () => SillyTavern.getContext();
function settings() { const s = ctx().extensionSettings; s[NAME] ??= {}; for (const [k, v] of Object.entries({ enabled: true })) s[NAME][k] ??= v; return s[NAME]; } // always the same object: never put a new one in its place
export function onActivate() { // called once, when SillyTavern has loaded it; the page is there
    const { eventSource, eventTypes } = ctx();
    eventSource.on(eventTypes.CHAT_CHANGED, draw);
    draw();
}
export function onClean() { delete ctx().extensionSettings[NAME]; ctx().saveSettingsDebounced(); }

What you need most
- Call SillyTavern.getContext() each time: chat, chatMetadata, characters, characterId, groupId, name1, name2 change with the chat. chat is a list of { name, is_user, is_system, mes, extra, send_date }; a message's number is its index.
- Events (eventTypes.X): CHAT_CHANGED, USER_MESSAGE_RENDERED, CHARACTER_MESSAGE_RENDERED, MESSAGE_SENT, MESSAGE_RECEIVED, MESSAGE_UPDATED, MESSAGE_EDITED, MESSAGE_SWIPED, MESSAGE_DELETED, MORE_MESSAGES_LOADED, GENERATION_STARTED, GENERATION_ENDED. Most get the message's index.
- Messages on the page: #chat .mes[mesid="3"], in it .mes_text, .mes_block, .name_text, and buttons in .mes_buttons (class "mes_button fa-solid fa-star interactable"). They are drawn again and again: listen for clicks on #chat (delegation), and add what is missing after CHAT_CHANGED, the RENDERED events and MORE_MESSAGES_LOADED. Never add the same thing twice.
- Message box: #send_textarea in #send_form; buttons beside it: #leftSendForm, #rightSendForm (made for icons: a text there needs width: auto and white-space: nowrap). The wand menu: #extensionsMenu, with <div class="list-group-item flex-container flexGap5 interactable"><div class="fa-solid fa-star extensionsMenuExtensionButton"></div><span>Name</span></div>.
- Settings go to #extensions_settings2: <div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>Name</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content">...</div></div>. Fields: class "text_pole", buttons: "menu_button", ticks: <label class="checkbox_label"><input type="checkbox"><span>...</span></label>.
- To keep: settings in extensionSettings[NAME] + saveSettingsDebounced(); for one chat chatMetadata[NAME] + await saveMetadata() at once, not after a delay (the chat may change before), and read it anew on CHAT_CHANGED; for one message message.extra[NAME] + await saveChat().
- Tell the AI something with each message: setExtensionPrompt(NAME, text, 1, depth, false, 0) (1 = in the chat, depth counted from its end, 0 = as system; '' takes it away). Do it when the value changes and on CHAT_CHANGED.
- Ask the AI: await generateQuietPrompt({ quietPrompt: '...' }) with the chat, await generateRaw({ prompt: '...', systemPrompt: '...' }) without it. Only after a click: it can cost money.
- Command: SlashCommandParser.addCommandObject(SlashCommand.fromProps({ name: 'my-dice', callback: async (named, text) => 'a string', returns: '...', unnamedArgumentList: [SlashCommandArgument.fromProps({ description: '...', typeList: ['string'] })], helpString: '...' })), all from the context. It always returns a string.
- Macro: macros.register('myMacro', { category: macros.category.UTILITY, description: '...', handler: () => 'a string' }).
- Notices: toastr.success('...'). Dialogs: await Popup.show.confirm('Title', 'text'), Popup.show.input('Title', 'text', 'default').
- jQuery ($) is there.

Your test is the body of an async function with a helper t. It uses the extension like a user would and returns what it saw:
t.click(selector), t.type(selector, value) (a tick: true or false), t.text(selector), t.seen(selector), t.until(() => condition), t.sleep(ms), t.send('Hello') (sends a message and waits for the made-up answer), t.slash('/my-dice 2d6') (gives its result), t.openChat('Ferry Captain'), t.swipe() (another answer), t.edit(-1, 'New text') and t.remove() (the last message), t.log(...), t.ctx(). The made-up AI answers with a piece of a story, whatever it is asked. Need another answer? await t.answer('1. Go\n2. Stay') before what asks it; with thinking: t.answer({ text: '...', thinking: '...' }); a fault: t.answer({ error: 429, text: 'Too many requests' }) (then t.send gives null). What the AI got: t.sent() (the whole request after t.send: model, messages with every field). To be like the user's setup: await t.like({ model: 'kimi-k3', postProcessing: 'semi' }) (also 'merge', 'strict', 'single', ''). Never switch the source or connection: only the made-up AI can be reached. The settings are in a closed panel: t.click and t.type work there, t.seen says false. There are Lantern Keeper (open, 7 messages), Ferry Captain and Seraphina.
Example: "await t.type('#send_textarea', 'one two three'); if (t.text('#word_counter') !== '3 words') throw new Error('It shows ' + t.text('#word_counter')); return 'It counts';"
Throw when something is wrong. Test what the user asked for, in more than one way.

Rules
- Do only what was asked. No extra features, no addresses outside, no other libraries.
- Texts on the page in the user's language. What comes from chats, cards or the AI goes in as text (textContent, .text()), never as HTML.
- Colors: var(--SmartThemeBodyColor), var(--SmartThemeBlurTintColor), var(--SmartThemeBorderColor), var(--SmartThemeQuoteColor), so it fits every theme. Own classes and ids start with your NAME.
- Clean up timers and what you added; don't replace functions of SillyTavern.
- Never say it works when your test didn't show it.
