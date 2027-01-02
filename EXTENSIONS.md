# Desktop extensions

Desktop extensions are add-ons for **SillyTavern Desktop itself**, not for SillyTavern. Use them to add your own buttons, tweaks and tools to the app without changing its code.

> Looking for SillyTavern extensions (the ones you install from SillyTavern's Extensions menu)? Those are different and keep working as usual.

## Try one first

Ready-made ones are under **Extensions → Desktop add-ons → Get add-ons** in the launcher: click **Install**, then turn it on.

To look at how one is made:

1. In the launcher, open **Extensions → Desktop add-ons**.
2. Click **Add example**. The *Break reminder* extension appears in the list.
3. Turn it on. Its settings panel shows up below the list, and the SillyTavern window's menu gets **Extensions → Break reminder: remind me now**.

Its source is in [`examples/break-reminder`](examples/break-reminder) and uses every part of the API below. Copy it to start your own.

## Safety

An extension's main module runs inside the app with **full access to your PC**, like any program you install. That's why every extension stays **off** until you turn it on, and the app asks first. Only turn on extensions you trust, and read the code if you can.

## Where extensions live

```
%APPDATA%\SillyTavern Desktop\extensions\
└── my-extension\          ← folder name = extension id (letters, numbers, . _ -)
    ├── manifest.json
    ├── main.cjs           ← optional: runs in the app (main process)
    ├── panel.js           ← optional: a panel on the launcher's Extensions page
    ├── data.json          ← created by api.storage
    ├── downloads/         ← files from api.download
    └── user/              ← anything else you save for the user
```

`data.json`, `downloads/` and `user/` are kept when the extension is updated from **Get add-ons**. Everything else is replaced by the new version.

**Open folder** on the Desktop add-ons tab opens it. After you edit an extension, click **Reload**.

## manifest.json

```json
{
    "name": "My extension",
    "version": "1.0.0",
    "author": "You",
    "description": "One or two sentences shown in the launcher.",
    "minAppVersion": "1.1.0",
    "main": "main.cjs",
    "panel": "panel.js",
    "sidepanel": "sidepanel.html",
    "uses": ["contextMenu", "pages"]
}
```

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Shown in the launcher and in log lines |
| `version`, `author`, `description` | no | Shown in the launcher |
| `minAppVersion` | no | The extension won't start on older versions of the app |
| `main` | no | Main module, a path inside the extension folder |
| `panel` | no | Launcher panel script, a path inside the extension folder |
| `sidepanel` | no | An HTML page docked on the right of the SillyTavern window, a path inside the extension folder (needs app 1.9.0; see below) |
| `translations` | no | The name and description in the app's other languages: `{ "ja": { "name": "…", "description": "…" } }`, by the names of the files in `locales/` (needs app 1.9.3) |
| `page`, `pageIcon` | no | An HTML page of its own in the launcher, with a button in its sidebar, and the name of one of the launcher's icons for it, such as `chat` (needs app 1.9.3; see below) |
| `uses` | no | What it does, shown to users before they install it: `pages`, `contextMenu`, `menu`, `panel`, `page`, `download`, `spellcheck`, `files` (reads SillyTavern's files). Only a description: the main module can do anything either way |

## The main module

Use `.cjs` (CommonJS) or `.mjs` (ES module) so Node always knows which it is.

```js
// main.cjs
exports.activate = function (api) {
    api.log('Hello!');
};
exports.deactivate = function () {
    // stop your own timers here
};
```

```js
// main.mjs
export function activate(api) { api.log('Hello!'); }
export function deactivate() {}
```

`activate(api)` runs when the extension is turned on (and when the app starts, if it is on). `deactivate()` runs when it is turned off or reloaded. **Everything you add through `api` is removed for you** when the extension turns off. Only clean up what you created yourself, such as timers or files.

### api

| | |
|---|---|
| `api.id`, `api.dir`, `api.appVersion` | The extension's id, its folder, and the app's version |
| `api.log(text)` | A line in the launcher's Console, prefixed with your extension's name |
| `api.storage.get(key, fallback)` / `.set(key, value)` / `.all()` | Your own settings, saved as JSON in `data.json` |
| `api.on(event, fn)` | `'server-started'` or `'server-stopped'` (the main SillyTavern server), `'profile-switched'` (`fn({ folder })`: the app now uses another SillyTavern), `'install-moved'` (`fn({ from, to, at })`: the app moved the SillyTavern folder; if you keep things per folder, take them along, and call `api.changes.moved(from, to)`), `'quit'` (the app is quitting; servers still run; `fn` may return a promise, and all quit handlers get 2 seconds together). Returns an unsubscribe function |
| `api.sillytavern.folder()` / `.url()` / `.info()` | The SillyTavern folder, its address, and `{ version, branch, port, running }` |
| `api.sillytavern.moves()` | Where the app moved SillyTavern before: `[{ from, to, at }]`, the latest last. For moves made while your add-on was off |
| `api.sillytavern.openTab(path)` | Opens a page of the running SillyTavern, like `'/'`, in a tab or window |
| `api.sillytavern.request(method, path, body)` | A `GET` or `POST` to SillyTavern's own API (`/api/…` or `/version`) on this PC's server of the active profile, with a session of the app's own (its CSRF token, and the phone-access login when that is on). JSON in; returns a promise of the parsed JSON (or text). Waits up to a minute for a server that is still starting. Refuses with a clear message when SillyTavern's user accounts are on (needs app 1.9.0) |
| `api.sillytavern.page(name, args, { onChunk, signal })` | Runs one of the app's named functions in this PC's open SillyTavern page (see below). Returns a promise of its answer; `onChunk(data)` gets streamed pieces; an `AbortSignal` stops it. Rejects with `SillyTavern reloaded during the request.` if the page reloads first, and `Open SillyTavern first.` when no SillyTavern page is open (needs app 1.9.0) |
| `api.sillytavern.restartPage()` | SillyTavern's page anew, even when it hangs. What wasn't saved is lost: try `page('reloadPage')` first (needs app 1.9.3) |
| `api.pages.addStyle(css)` | Adds CSS to every SillyTavern page, open now or opened later. Returns `{ remove() }` |
| `api.pages.addScript(code)` | Runs JavaScript in every SillyTavern page when it loads (and once in pages already open). Returns `{ remove() }` |
| `api.pages.run(code)` | Runs JavaScript once in every open SillyTavern page |
| `api.pages.count()` | How many SillyTavern pages are open |
| `api.pages.handle(channel, fn)` | Lets page code call `fn` with `SillyTavernDesktop.invoke('<your id>', channel, ...args)`. `fn(page, ...args)` gets the calling page first (see below). Return a value (or a promise) to answer |
| `api.menu.add({ label, click })` | An item under **Extensions** in the SillyTavern window's menu. Returns `{ remove() }` |
| `api.contextMenu.add({ label, contexts, when, click })` | An entry in the right-click menu of SillyTavern pages. See below. Returns `{ remove() }` |
| `api.bench` | The test SillyTavern: a second one, with made-up characters and a made-up AI, in a hidden window that reaches nothing outside. `info()` → `{ state: 'stopped' \| 'starting' \| 'running' \| 'broken', step, problem, made, version, port, visible, errors }`; promises: `start()` (also when it ended by itself; damaged data is made anew once), `stop()`, `reload()`, `reset()` (its data as on the first day), `remove()`, `run(code, ms)` (in its page; one that gives no answer in `ms`, 60000 unless given, is ended and the next `trial` loads it anew), `trial(folder, files, { also, look })` (its page anew with an extension of these files, `also`: more of them, `look`: theme values; `{ 'manifest.json': '...', 'index.js': '...' }`, on data as at the start and with the test chat open; it waits while a check with `borrow` runs; `null`: without), `picture({ width })` (a `data:` PNG); `errors()` → `[{ from: 'page' \| 'server', level, text, where, count }]`, `sent()` → what its made-up AI was asked, as texts, `borrow([{ folder, from }])` (copies of extensions into it), `round({ off, settings, limit })` (its page anew with some of them off → `{ ready, ms, times }`), `measure(code)` (runs code and says how long each extension used the processor; `hung: true` when the page stopped answering), `clearErrors()`, `show()`, `hide()`. The event `'bench-changed'` tells when its state changes (needs app 1.9.3) |
| `api.aiApps.running()` | The AI apps for text that the launcher runs right now: `[{ id, name, url, key, context }]`, `url` being their OpenAI-style address (`http://127.0.0.1:5001/v1`). The event `ai-apps-changed` comes when one starts, is ready or stops (needs app 1.9.3) |
| `api.web.search(query, { signal })`, `api.web.read(url, { signal })` | The internet, in a hidden browser of the app without the user's logins, and without a key. `search` → `{ source, results: [{ title, url, text }] }`, up to ten. `read` → `{ url, title, text, links: [{ text, url }] }`, the text as Markdown. Both are promises that fail with a reason in plain words. Never an address on this PC or in the home network; no files, no pages behind a login or a check for robots. What is searched for leaves the PC: ask the user before the first time (needs app 1.9.3) |
| `api.sandbox.run(code, tool, args, { can, ask, ms, signal })`, `.names(code)` | Code nobody vouches for, in a closed page of its own: no Node, no files, no internet, nothing of SillyTavern. The code sets `tools.<name> = async (args, api) => …`; `run` calls one and returns its answer as JSON. `can` names what its `api` has, and `ask(name, args)` does it for the code, or throws. Stopped after `ms` (30 seconds). `names` lists its tools (needs app 1.9.3) |
| `api.css.check(text)` | CSS that somebody else wrote (an AI, a download), checked as the app's themes are: `{ css, errors: [{ line, message }] }` (promise). Nothing in it can load from outside; with errors `css` is empty (needs app 1.9.3) |
| `api.changes.record({ folder, kind, target, before, after, files })` | Before changing SillyTavern's files: copies each file you will touch into your `user/changes/` folder (each content once) and writes an entry. Returns a promise of its id, resolved once everything is flushed to disk (a 100 MB chat takes about 1.5 s). `folder` is a SillyTavern folder, `files` are absolute or relative to it and must be inside its `data` folder (which may itself be a junction to another drive) or a third-party extension (`public/scripts/extensions/third-party/…`): never SillyTavern's own code, no links or junctions below those, no names Windows treats specially. A file that doesn't exist yet is recorded as new. `kind`, `target`, `before` and `after` are yours (plain data, up to 5 MB): keep what your own item-level Undo needs (needs app 1.9.0) |
| `api.changes.finish(id)` | After your write (promise): records the files' new hashes, so `restoreFile` can tell whether something changed them since |
| `api.changes.get(id)` / `.list({ folder })` | One entry with its files (`path`, `rel`, `existed`, `sha256`, `afterSha256`) and your `before`/`after`, or all entries, newest first (without `before`/`after`) |
| `api.changes.safetyCopy(id, file)` / `.restoreFile(id, file, { force })` | The path of a file's copy (null for a new file), or put the whole file back as it was (promise; a new file is removed). `restoreFile` refuses when the file changed since: after `finish`, against its new hash; before `finish` (your write failed), against the hash it had when recorded (unchanged: nothing to do). `force` skips that check. A copy that no longer matches its hash is never restored |
| `api.changes.prune({ days, keep })` / `.size()` | Removes entries older than `days` (30) that aren't among the newest `keep` (200), and copies nothing uses any more; `size()` is the bytes the copies take |
| `api.download(url, { file, sha256, maxBytes })` | Downloads an `https` file into your `downloads/` folder (`file` is its name there, folders allowed). Checks `sha256` if given; refuses files over `maxBytes` (default 200 MiB). Returns a promise of `{ path, bytes, sha256 }` |
| `api.spellcheck.add(words)` / `.remove(words)` / `.list()` | Words the spellchecker (the red underline) accepts, in every SillyTavern page. They stay after your extension turns off: remove them yourself if needed |
| `api.spellcheck.engine()` / `.setEngine()` | Deprecated: the app always uses Windows' spellchecker now. `engine()` returns `{ engine: 'windows', chosen: 'windows' }`, and `setEngine()` changes nothing and returns `{ engine: 'windows', restart: false }` |
| `api.files.save({ name, text })`, `api.files.saveFolder({ name, files })` | A file, or a folder of files `{ 'a/b.txt': text }`, where the user wants it (a dialog asks). Returns the path, or `null` when they cancel (needs app 1.9.3) |
| `api.app.relaunch()` | Restarts the app (ask the user first) |
| `api.app.info()` | `{ plus, parts }`: whether SillyTavern+ is on, and its switches (needs app 1.9.3) |
| `api.app.guide()` | What Ask mode says about SillyTavern's controls, in English: `[{ sel: ['#temp_openai'], name, text, words }]` (needs app 1.9.3) |
| `api.sidepanel.handle(channel, fn)` | Lets your side panel call `fn` with `desktopPanel.invoke(channel, ...args)`. Return a value (or a promise) to answer; a thrown error's message reaches the panel |
| `api.sidepanel.send(message)` | Sends plain data to every open side panel of your extension, in order |
| `api.sidepanel.open()` | Shows your side panel in the SillyTavern window in front, in place of another add-on's. For your own right-click and menu entries: call it only when the user asked for it. Returns `false` when there is no window to show it in (needs app 1.9.2: `api.sidepanel.open?.()`) |
| `api.sidepanel.onOpen(fn)` | `fn()` runs when a side panel of yours has loaded (opened, or its page reloaded): send it what it should show. Returns an unsubscribe function |
| `api.launcherPage.handle(channel, fn)` / `.send(message)` | For your own page in the launcher: answers its `desktopPage.invoke(channel, ...args)`, and sends it plain data (needs app 1.9.3) |
| `api.bar.button({ id, icon, title, label, active, playing, badge, click })` | Adds a compact icon button to the SillyTavern window's top bar (`stbar.html`). Returns `{ update(patch), remove() }` and is removed automatically when the add-on turns off (needs app 1.9.3) |
| `api.webview.create({ partition, url, chromeExtensions, allowedHosts, pip, split })` | Creates a persistent layered `WebContentsView` (`mediaview.js`) in its own isolated session (optionally mirroring Chrome Web Store extensions) that morphs cleanly across `hidden`, `background` (z-index 0 behind transparent SillyTavern), `pip`, `split`, and `full` modes with zero reloads. Exposes `setMode`, `loadURL`, `executeJavaScript`, `handle(channel, fn)` (for `window.__stAddonWebview.invoke`), `onBeforeRequest`, and `'window-minimize'` events. Destroyed automatically when the add-on turns off (needs app 1.9.3) |
| `api.chromeExtensions.list()` / `.openStore()` | Lists Chrome Web Store extensions installed in the desktop app (`[{ id, name, version, enabled }]`) or opens the Chrome Web Store tab in the SillyTavern window (needs app 1.9.3) |
| `api.handle(channel, fn)` | Lets your launcher panel call `fn` with `ext.invoke(channel, ...args)`. Return a value (or a promise) to answer |

### Right-click menu entries

```js
api.contextMenu.add({
    label: 'Look up "%s"',           // %s = the selected text (shortened)
    contexts: ['selection'],          // when to show it (default: ['all'])
    when: info => info.selectionText.length < 40,   // optional extra check
    click: info => api.log(`Looking up ${info.selectionText}`),
});
```

`contexts` can be `all`, `page` (empty space), `selection`, `editable` (a text box), `link`, `image` and `misspelled` (a word the spellchecker underlined). The entry shows when any of them matches.

`label` can also be a function: `label: info => \`Add "${info.misspelledWord}"\`` (an empty string hides the entry). `group: 'spelling'` puts the entry next to the spellchecker's suggestions; the app then leaves out its own "Add to dictionary", so the menu doesn't show two.

`info` has `contexts`, `selectionText`, `linkURL`, `srcURL` (images), `pageURL`, `frameURL`, `isEditable`, `misspelledWord`, `suggestions` (the spellchecker's), and `page`:

- `page.url`: the page's address
- `page.run(code)`: runs JavaScript in that page
- `page.insertText(text)`: types text at the cursor of the focused text box (replacing what is selected)

Entries from all extensions appear together near the end of the menu. An extension with more than two matching entries gets a submenu with its name.

### Page code calling your extension

Page code (from `api.pages.addScript`) can ask your main module for things it can't do itself, such as reading a file:

```js
// main.cjs
api.pages.handle('word-count', (page, text) => text.split(/\s+/).filter(Boolean).length);

// page code
const n = await SillyTavernDesktop.invoke('my-extension', 'word-count', 'some text here');
```

Only channels you registered with `api.pages.handle` answer, and only SillyTavern pages shown by this app can call them. Arguments and answers are copied (plain data, no functions). Treat what a page sends like any input from the web: SillyTavern's own extensions run in the same page.

"SillyTavern pages" means every SillyTavern tab and window the app shows: the main one, read-only copies, second servers and other installs. Page code runs in the page itself, like a userscript, so it can use SillyTavern's globals such as `SillyTavern.getContext()`. **It never changes SillyTavern's files.** Use SillyTavern's own CSS variables, for example `var(--SmartThemeBodyColor)`, so your additions follow the user's SillyTavern theme.

### Named page functions

`api.sillytavern.page` only runs these, shipped with the app; an add-on passes plain data, never code:

| Name | Arguments | Answer |
|---|---|---|
| `version` | none | `{ version, branch }` of the SillyTavern in the page |
| `profiles` | none | `{ available, profiles: [{ id, name, api, model, preset, maxContext, maxReply, tools, schema }], others, mainApi, selected, currentMaxContext }`: the Connection Manager's profiles SillyTavern can send requests through (`available: false` when Connection Manager is off); `maxContext` and `maxReply`: the context size and "Max Response Length" of the profile's preset; `tools` and `schema`: whether tool calls and a JSON schema get through on that connection (the model behind it may still refuse them); `others`: how many profiles are for APIs it can't use here. An error while SillyTavern still loads its settings: ask again, don't take it for "no profiles" |
| `tokenCount` | `{ text }` | `{ count }` with SillyTavern's current tokenizer |
| `tokenCounts` | `{ texts }` | `{ counts }`, in the same order (up to 200 texts) |
| `context` | none | What is open: `{ chatId, characterAvatar, characterName, groupId, messageCount, userName }` |
| `chatMessages` | `{ from, to, full, thinking }` | Messages of the open chat by index (up to 500 per call): `{ chatId, total, messages: [{ index, name, isUser, isSystem, text }] }`. With `full`, each also has `date` (its send date), `shownAs` (a translation shown instead of the text, or null) and `type`. With `thinking: 'size'`, each also has `thinks`, the length of what the AI thought before it (0: nothing kept); with `'text'` also `thinking`, the text (needs app 1.9.3) |
| `character` | `{ avatar }` | A character's card fields as stored, without macros replaced: `name`, `description`, `personality`, `scenario`, `first_mes`, `mes_example`, `alternate_greetings`, `creator_notes`, `system_prompt`, `post_history_instructions`, `tags`, the Character's Note (`character_note`, `character_note_depth`, `character_note_role`), the linked `lorebook` and `embeddedEntries` (how many the card carries itself) |
| `persona` | `{ avatar }` | `{ avatar, name, description }`; `avatar: null` is the persona in use |
| `preset` | `{ name }` | A chat completion preset (`null`: the selected one): `{ name, preset }` with its settings, `prompts` and `prompt_order` |
| `lorebook` | `{ name }` | `{ name, entries: [{ uid, keys, secondaryKeys, comment, content, constant, disabled, order, position, raw }] }`; `raw` holds the rest under SillyTavern's own names (`depth`, `role`, `outletName`, `selectiveLogic`, `probability`, …) |
| `look` / `lookTry` / `lookSet` | see `addons/copilot/looks.cjs` | The look of SillyTavern (theme colors, sizes, Custom CSS); shows one without saving it (a reload takes it away); sets and saves one (needs app 1.9.3) |
| `ownConnection` | `{ op: 'keys' \| 'keySave' \| 'keyDelete' \| 'models', … }`, see `stown.js` | For a connection of the add-on's own: which keys SillyTavern has (label and last characters, never the key), one saved without making it the active one, and the models of a service (needs app 1.9.3) |
| `extensionSwitch` | `{ name: 'third-party/<folder>', on }` | Switches an extension on or off with SillyTavern's own switch; it counts after the page is loaded anew |
| `settings` | `{ op: 'list' }`, `{ op: 'get', key }` or `{ op: 'set', key, value, expect }` | The settings in SillyTavern's panels, those of extensions too: `{ rows: [{ key, kind, label, place, value, options?, min?, max? }] }`; one `{ row }` or `{ missing }`; or sets one as by hand, unless its value isn't `expect` any more (`{ changed, value }`). Keys, passwords, addresses, and the choice of preset, connection or theme aren't among them (needs app 1.9.3) |
| `extensions` | none | SillyTavern's extensions, its own too: `{ list: [{ id, name, version, on }] }` (needs app 1.9.3) |
| `switches` | see `addons/copilot/switches.cjs` | The preset, persona or Connection Profile in use, and another one; the Connection Profile saved; the Author's Note of the open chat (needs app 1.9.3) |
| `reloadPage` | none | Saves the settings and loads the page anew. `{ refused }` while the AI answers or a message is edited |
| `theme` | none | The colors of SillyTavern's theme, for a panel beside it: `{ text, back, accent, line }`, each `[r, g, b, a]` (0 to 255, a from 0 to 1) or null (needs app 1.9.3) |
| `now` | none | What is open and in use, names only: `{ chatId, messageCount, characterName, characterAvatar, groupName, members, personaName, personaAvatar, preset, mainApi, connection (the chat's: `{ profile, source, model, post, squash }`, chat completion only; needs app 1.9.3), lorebooks (active in this chat), generating }` |
| `overview` | `{ characters?, lorebooks?, presets?, personas? }` (how many names of each) | What the user has: counts, and the names worth knowing (last used first) |
| `chatDetails` | none | What else goes into the open chat's prompt: `{ books: [{ name, from, exists }], settings (World Info's), authorsNote, characterNote, persona }` |
| `loreScan` | `{ book?, uid? }` | A dry run of SillyTavern's lorebook scan for the next reply (nothing is sent or saved): `{ scanned, entries, fired: [{ book, uid, comment, position, why }] }`; with `book` and `uid` also `entry: { fires, why, reasons }`. Entries that are sticky or cooling down in this chat count too. In a group: `members: [{ name, books }]`, lorebooks used only while that member speaks (an entry of one has `speaker`) |
| `loreEntries` | `{ content }` | The entries of the lorebooks active in the open chat, macros filled in, with SillyTavern's matching settings: `{ chatId, entries: [{ book, uid, comment, keys, secondary, constant, disabled, position, caseSensitive, wholeWords, scanDepth, text? }], settings: { depth, includeNames, caseSensitive, wholeWords, recursive } }` (`text` with `content: true`) |
| `sentPrompt` | `{ index, brief }` | The prompt SillyTavern sent for a reply of the open chat, from its own record (what the Prompt button on a message shows); without `index` the newest reply that has one: `{ chatId, total, records, index, record }`. `records`: the replies that have one. `record` is null when there is none (or with `brief: true`), else `{ index, name, api, model, preset, mainApi, maxContext, pictures, messages: [{ role, name?, text }], swipes, strings }` |
| `lists` | none | `{ characters: [{ avatar, name }], personas: [{ avatar, name }], presets, lorebooks }` |
| `characterFlush` | `{ avatar }` | When SillyTavern's character form shows that card and its text boxes differ from the card: saves the user's typing now (`{ flushed }`). Call it before changing a card through the server |
| `characterRefresh` | `{ avatar, field? }` | After changing a card through the server: the page's copy, and the form when it shows that card (otherwise SillyTavern's next save would bring the old text back). With a `field` that has its own text box (`description`, `scenario`, …) only that box is set, so typing in the rest of the form stays |
| `characterListRefresh` | none | After a card was made or deleted through the server |
| `characterDelete` | `{ avatar, keepChats? }` | Deletes a card, and its chats unless `keepChats` (SillyTavern's own delete, which closes the open chat, only when that card is open) |
| `lorebookFlush` | none | Waits until what was typed in the World Info editor is saved (SillyTavern does that within a second). Writes nothing itself: a book that was changed in another tab or on another device is read again instead |
| `lorebookSave` | `{ name, data }` | Saves a whole book through the page, so its in-memory copy and the file agree, and shows it (the book open in the World Info editor is saved first: SillyTavern's immediate save cancels its pending one) |
| `lorebookReload` | `{ name }` | After a book changed outside the page: forgets the page's copy and shows the file |
| `lorebookEntry` | `{ name, op, uid, values, drop, entry, original, expect }` | One entry changed inside the page with SillyTavern's own helpers (a book from a card keeps its card copy in step): `op` `set` / `add` (answers the new `uid`) / `delete` (answers the card copy's entry as `original`) / `put` (back under its old uid; pass `original` to bring the card copy back too). `drop`: fields to remove again with `set`. With `expect`, nothing is written if the entry changed since |
| `chatLorebook` | `{}` or `{ chatId, name, expect, back }` | The lorebook linked to the open chat: `{ chatId, name, exists }`. With `name` it is linked (`null`: the link is taken away), when the chat is still `chatId` and its link still `expect`; else `{ refused }`. `back: true` (for an Undo) also puts back a link to a lorebook that is gone |
| `lorebookDelete` | `{ name }` | SillyTavern's own delete (links from characters and settings cleaned up) |
| `chatState` | `{ indexes? }` | The open chat: `{ chatId, groupId, avatar, characterName, members, userName, file (inside the user's data folder), busy (why a change would be refused now, or null), length, messages: [{ index, message }] }` |
| `chatApply` | `{ chatId, ops }` | Changes the open chat after saving SillyTavern's pending save: ops `set` / `insert` / `remove` name the message they expect (`expect`, or `identity` = send date, name, is_user; `search` finds it when it moved). For many messages at once: `{ kind: 'text', index, identity, was, text, shownAs }` sets a message's text with its shown swipe (and translation) while it still reads `was`, `{ kind: 'flag', index, identity, hidden }` hides or shows one. Every op is checked first, then the chat changes in one step, is saved, and is reloaded when messages were added or removed. Refusals before the change are answers: `{ refused, changed }` |
| `personaState` | `{ avatar? }` | A persona (null = the one in use): `{ ready, current, avatar, exists, name, descriptor, names }` |
| `personaApply` | `{ op: 'create', 'set' or 'remove', avatar, name?, description?, expect? }` | Through the page, settings saved at once: create (SillyTavern's default picture, not selected), set the description (and the live copy of the persona in use), remove (never the one in use) |
| `presetState` | `{ name, keys? }` | A chat completion preset as the page holds it: `{ ready, names, selected, exists, isSelected, saved, controls (min/max/options of the keys' controls), working… (the selected preset's working copy) }` |
| `presetPut` | `{ name, preset, add?, remove?, working? }` | After the server saved a preset: the page's copy (add = listed, not selected; remove = deleted, refused while selected). For the selected preset, `working` (`{ settings, prompts, order }`) also goes into the working copy through SillyTavern's own controls |
| `generate` | `{ profileId, messages: [{ role, content }], maxTokens, stream, tools, schema }`; `own: { source, model, secretId, url, post, temperature, effort, set }` instead of `profileId` for a connection of the add-on's own (app 1.9.3) | `{ text, reasoning, fallback }`. Sends exactly `messages` through the profile's connection, with its preset's sampler settings but **not** the preset's prompts (a text completion profile's instruct template is used: it only marks the roles and gives the stop strings). `onChunk({ text, reasoning, reasoningLength })` gets the text so far while it streams; of a model that thinks also the last 2,000 characters of its thinking and how long that is by now. `tools` (a list of function tools, chat completion only): the answer then also has `toolCalls: [{ id, name, args }]` (`args` as JSON text or an object), and `messages` may hold `tool_calls` and `role: "tool"` messages with a `tool_call_id`. `schema`: a JSON schema the answer should follow. The answer says `finish` (`"length"`: cut off) and `usage` when the provider tells. Without a profile (or with Connection Manager off) it uses SillyTavern's current Chat Completion connection and says `fallback: true` |

The request goes out from the user's SillyTavern, to the provider they set up there: tell your users what you send.

## The launcher panel

If the manifest has `panel`, the launcher shows a card with your extension's name on the Desktop add-ons tab and runs the script with two names in scope:

- `panel`: the card's body element. Fill it with your UI.
- `ext`: `{ id, invoke(channel, ...args) }`. `invoke` calls a handler registered with `api.handle` and returns a promise of its answer.

```js
// panel.js
panel.innerHTML = '<button class="btn sm">Say hello</button>';
panel.querySelector('button').onclick = () => ext.invoke('hello');
```

The launcher's classes make a panel look native: `btn` (`sm`, `primary`, `ghost`), `row`, `stack`, `field` with a `label` and `input`, `muted`, `small`. Colors come from the launcher theme through CSS variables like `var(--accent)` and `var(--text)`.

The panel only appears while the extension is on.

## A page in the launcher

If the manifest has `page`, the launcher's sidebar gets a button with your add-on's name while it is on. The page is loaded at the first click and stays loaded while other pages are shown.

Put it in a folder of its own, such as `page/index.html`: it can only load files from the folder it is in (and folders below), and nothing from the internet. It runs in a sealed frame, without Node and without the rest of the launcher. Scripts must be files; `style` attributes work. Start with the app's two files:

```html
<link rel="stylesheet" href="_app/page.css">   <!-- the launcher's look: btn, card, field, inputs -->
<script src="_app/page.js"></script>           <!-- window.desktopPage -->
<script src="page.js"></script>
```

- `desktopPage.invoke(channel, ...args)`: calls a handler registered with `api.launcherPage.handle`, returns a promise of its answer.
- `desktopPage.onMessage(fn)`: `fn(message)` for every `api.launcherPage.send`.

The launcher's theme is there as the same CSS variables it uses itself (`var(--bg)`, `var(--accent)`, …), also when the theme changes. Nothing is kept in the page (no `localStorage`): save through your main module. Links don't open by themselves; let your main module open them. [`addons/chat`](addons/chat) is a complete example.

## The side panel

If the manifest has `sidepanel`, the SillyTavern window's top bar and left bar (when SillyTavern+ is on) show an Add-ons button while your extension is on. With one add-on on, clicking opens its panel directly; with several, it opens a menu showing each add-on's icon, name, optional amber count badge, and **Turn add-ons on or off…**. The page opens docked on the right of the window, beside every tab: it stays when tabs switch or SillyTavern reloads, and its width (300 px up to half the window, dragged at its left edge) is remembered. One panel shows per window at a time.

You can set an optional Font Awesome icon class in `manifest.json`, for example `"icon": "fa-solid fa-image"` (`fa-solid`, `fa-regular`, or `fa-brands` plus one `fa-*` class; defaults to `fa-solid fa-puzzle-piece`).

The page is your own HTML, loaded from your folder, without Node access and with its own memory-only browser session. It reaches your main module through `window.desktopPanel`:

- `desktopPanel.invoke(channel, ...args)`: calls a handler registered with `api.sidepanel.handle`, returns a promise of its answer. Only your own extension's handlers answer (`No handler for <channel>` otherwise).
- `desktopPanel.onMessage(fn)`: `fn(message)` for every `api.sidepanel.send`. Messages sent before the page listens wait for its first listener.
- `desktopPanel.tab()`: the SillyTavern tab beside the panel, `{ kind, url, folder }`. `kind` is `'main'`, `'readonly'`, `'port'` (a second server, same folder), `'other'` (another install), `'remote'` or `'web'`; `folder` is null for the last two.
- `desktopPanel.onTab(fn)`: `fn()` when the window shows another tab; call `tab()` again.

**The X that closes the panel** (app 1.9.3): put `<button data-desktop-close hidden></button>` last in the first row of your page. The app gives it its look, its text and its click; an older app leaves it hidden. A page without it gets a thin row with the X above it.

In your main module, `api.sidepanel.badge(count)` shows an amber count (0–9999; 0 hides it) on the top-bar and left-bar Add-ons buttons and in the menu (needs app 1.9.2).

## Character form buttons

An add-on can add an action button (and an optional notice banner below the buttons with a `!` badge on the avatar) to SillyTavern's character edit form using `api.character.button(...)` (needs app 1.9.2; `api.character?.button?.(...)` is safe on older ones). Everything it adds is removed automatically when the add-on turns off:

```js
const btn = api.character.button({
    id: 'fix-image',
    icon: 'fa-solid fa-image',
    label: 'Card Image Fixer',
    state: avatar => ({
        show: true,
        highlight: true,
        title: 'Fix damaged picture',
        notice: 'This picture is damaged.',
        noticeAction: 'Find a new one',
    }),
    click: ({ avatar, page }) => {
        api.sidepanel.open();
    },
});
// Call btn.remove() if you want to unregister it early.
```

`state(avatar)` runs in the app's main process whenever a card is opened or saved: answer from what you know already. When something about a card is different later (a scan is through), call `api.character.changed()` and it is asked again. The buttons are only there for cards of the SillyTavern in use, not in tabs of another one.

`state(avatar)` is optional and may return `false`/`null` to hide the button for that card, `true` to show it as registered, or an object with `{ show, highlight, icon, label, title, badge, notice, noticeAction }`.

- `desktopPanel.invoke(channel, ...args)`: calls a handler registered with `api.sidepanel.handle`, returns a promise of its answer. Only your own extension's handlers answer (`No handler for <channel>` otherwise).
- `desktopPanel.onMessage(fn)`: `fn(message)` for every `api.sidepanel.send`. Messages sent before the page listens wait for its first listener.
- `desktopPanel.tab()`: the SillyTavern tab beside the panel, `{ kind, url, folder }`. `kind` is `'main'`, `'readonly'`, `'port'` (a second server, same folder), `'other'` (another install), `'remote'` or `'web'`; `folder` is null for the last two.
- `desktopPanel.onTab(fn)`: `fn()` when the window shows another tab; call `tab()` again.

```html
<!-- sidepanel.html -->
<button id="hi">Ask</button> <span id="out"></span>
<script>
  hi.onclick = async () => { out.textContent = await desktopPanel.invoke('answer', 21); };
  desktopPanel.onMessage(m => console.log('from main:', m));
</script>
```

```js
// main.cjs
module.exports = { activate(api) {
    api.sidepanel.handle('answer', n => n * 2);
    api.sidepanel.onOpen(() => api.sidepanel.send({ hello: 'panel' }));
} };
```

Links to `http`/`https` pages open in the browser; the page itself can't navigate away. Use SillyTavern-like colours of your own: the panel doesn't see SillyTavern's theme.

## Tips

- Something went wrong? The launcher's Console shows `[extension <name>]` lines, including errors from `activate`, menu items and event handlers. A broken `manifest.json` shows its error in the extension list.
- Keep page code small and defensive: SillyTavern changes between versions. Prefer `?.` and checks over assumptions.
- Share an extension by zipping its folder. Others unzip it into their extensions folder and turn it on.
- Turn on **Settings → SillyTavern window → Show "Inspect element" in the right-click menu** to open Chromium's developer tools on a SillyTavern page while you work on page code.

## Sharing it in "Get add-ons"

The launcher's **Get add-ons** list comes from [`catalog.json`](https://github.com/Lab-Fox/sillytavern-desktop-extensions) in the sillytavern-desktop-extensions repository. To add yours, open a pull request there with an entry like this:

```json
{
    "id": "my-extension",
    "name": "My extension",
    "version": "1.0.0",
    "author": "You",
    "description": "One or two sentences.",
    "homepage": "https://github.com/you/my-extension",
    "minAppVersion": "1.7.0",
    "uses": ["contextMenu", "pages"],
    "download": "https://github.com/you/my-extension/releases/download/v1.0.0/my-extension-1.0.0.zip",
    "sha256": "<the zip's SHA256, 64 hex characters>",
    "size": 12345
}
```

- `node addons/build.cjs <folder>` (in this repository) zips an add-on from `addons/` and prints this entry with its `sha256` and `size`. The same files always give the same zip.
- `id` becomes the folder name (letters, numbers, `.` `_` `-`).
- The zip holds the extension's files, either at its root or in one folder. It must have a `manifest.json` with a `name`.
- `download` must be `https`. The app refuses a file whose SHA256 doesn't match, so publish a new version (new zip, new `sha256`) instead of replacing a file.
- Raising `version` in the catalog shows **Update** to everyone who has an older version installed.
