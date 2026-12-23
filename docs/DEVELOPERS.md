# For developers

[README](../README.md) · [User guide](USER-GUIDE.md) · [Troubleshooting](TROUBLESHOOTING.md) · **Developers**

How the app works, how to build it, and how to help.

- [How it works](#how-it-works)
- [Build from source](#build-from-source)
- [Project layout](#project-layout)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Windows only (for now)](#windows-only-for-now)

---

## How it works

```
┌────────────────────────────────────────────────┐
│  SillyTavern Desktop (Electron)                │
│                                                │
│  ┌──────────────┐    ┌──────────────────────┐  │
│  │ Launcher     │    │  SillyTavern window  │  │
│  │ start/update │    │  (tabs, locked to    │  │
│  │ backup/logs  │    │   your local server) │  │
│  └──────┬───────┘    └──────────┬───────────┘  │
│         │ starts (hidden)       │ HTTP         │
│         ▼                       ▼              │
│  ┌──────────────────────────────────────────┐  │
│  │  node server.js --port <port>            │  │
│  │  (your SillyTavern install, untouched)   │  │
│  └──────────────────────────────────────────┘  │
└────────────────────────────────────────────────┘
```

SillyTavern runs as a hidden child process on `127.0.0.1`, and the app talks to it only over HTTP, so SillyTavern can change internally without breaking the app. Changes to SillyTavern's pages (userscripts, desktop extensions) happen at runtime; its files are never edited. The app reports a plain Chrome user agent, so Cloudflare-protected sites used by extensions treat it like a normal browser.

**Phone access** sets SillyTavern's `listen`, `whitelistMode`, `whitelist` (this PC plus its own private networks, e.g. `192.168.1.0/24`) and, with a password, `basicAuthMode` through `SILLYTAVERN_*` environment variables on the main server only. SillyTavern reads those before `config.yaml`, so the file is never edited. The app answers the login for its own windows (`app.on('login')`). An old `whitelist.txt` overrides the whitelist, so the app warns about it.

**Read-only copies** block every request that would change something (saves, deletes, uploads, generating, server plugins) before it leaves the app. Only the requests SillyTavern uses for reading are allowed (an allow-list, so routes SillyTavern adds later are blocked too). Each extra SillyTavern gets its own browser session, because SillyTavern's session cookie ignores the port.

## Build from source

```bash
git clone https://github.com/Lab-Fox/sillytavern-desktop.git
cd sillytavern-desktop
npm install
npm start
```

Like the exe, `npm start` finds your SillyTavern install by itself or shows the welcome screen.

| Command | Does |
|---|---|
| `npm start` | Run the app from source |
| `npm run dist` | Build the portable exe → `dist/SillyTavern-Desktop.exe` |
| `npm run dist:installer` | Build the installer → `dist/SillyTavern-Desktop-Setup.exe` |
| `npm run dist:all` | Build both |

## Project layout

| File | Role |
|---|---|
| `main.js` | Main process: server start/stop, maintenance tasks, windows, tray, IPC, startup |
| `shell.js` | The SillyTavern window: frameless window, tabs, top bar, full screen, shortcuts |
| `perfmode.js` | Performance modes (`Off`, `Auto`, `High`, `Custom`): PC facts, limits, server environment/args, priority/cores, GPU switch, PC line |
| `pagekit.js`, `page/smooth.js`, `page/smooth.css` | Page parts put into SillyTavern pages at runtime (never web tabs); Batch 12/13 smooth long chats and Show more in pieces |
| `pluspresets.js`, `page/presets.js`, `page/presets.css`, `page/layout.js`, `page/layout.css`, `page/plus.js`, `page/plus.css` | SillyTavern+ (Batches 14-15, 17): the preset library (`plus/presets.json` in app data, never in presets; shadow-root picker on SillyTavern's preset drop-downs), the layout (left strip, panel titles, header with standalone mode when the strip is off, "to the end"; docked ST drawers), the chat itself (`page/chatscreen.js`, `page/chatscreen.css`, `shared/chatscreen.js`), and the `plus` part (Find anything on **Ctrl+Shift+K** across settings/presets/characters/chats/lorebooks/commands with everyday words from `guide/map.json`, Basic/Everything drawer decluttering keeping changed settings and extensions visible, and the collapsible Chats card in Characters) |
| `page/guide.js`, `page/guide.css`, `guide/map.json` | Ask mode (Batch 16): the map of controls (`page` and `bar` entries with `id`, `sel`, `name`, `text`, `basic`, `words`, `doc`) and the popover host that explains a control instead of using it (hover frame, capture-phase blocking of clicks, keys, drags and submits, bubble with docs or co-pilot link, fallback for controls not in the map, embedded frames, keyboard and live region) |
| `nozip.js` | Leaves the app's own server answers unzipped (local only; live with the mode) |
| `keptready.js` | Quiet guard for the hidden kept-ready SillyTavern page (no sounds, pop-ups or questions while hidden) |
| `stbar.html`, `bar-preload.js`, `bar-guide.js` | The top bar's page, its bridge to `shell.js`, and Ask mode on the bar (hover frame, clicks do not press, live region, Ask button off) |
| `launcher.html`, `preload.js` | The launcher UI (one file, no external dependencies) and its bridge (`window.desktop.*`) |
| `i18n.js`, `i18n-dom.js`, `locales/` | Languages: `t()` for the main process, the page translator and `T()` for the launcher and top bar, one JSON file per language (English text is the key; see `locales/README.md`) |
| `serveropts.js` | SillyTavern options passed as `SILLYTAVERN_*` variables (reads `config.yaml` without writing it) and the HTTPS certificate (made with Node's crypto) |
| `tunnel.js` | Remote link (downloads and runs `cloudflared`, reads its address) and Tailscale (status, addresses) |
| `aiapps.js` | AI apps: the text apps (KoboldCpp, llama.cpp, Text generation web UI, TabbyAPI), install/update from GitHub releases (SHA256-checked) or git + uv, start/stop/logs, options, models (Hugging Face search, files, resumable checked downloads), picture models (shared folder, suggestions, Hugging Face and Civitai links) |
| `aiapps-media.js` | The picture and voice apps (ComfyUI, Forge Neo, Forge, AUTOMATIC1111, Fooocus, InvokeAI, SwarmUI, AllTalk v2, XTTS) and the helper tools installed with winget |
| `pccheck.js` | Graphics cards and memory, model-size advice, which program holds a port, VPN adapters, the system report |
| `tools/i18n-check.mjs` | `npm run i18n`: finds every translatable string and checks each language file (missing, broken placeholders or markup, plural forms); `--new` and `--fill` for translators |
| `setup.js` | Finding SillyTavern, installing Node.js and Git, moving an install |
| `runtime.js` | The app's own Node.js and Git: download from nodejs.org / Git for Windows, SHA256 check, unpack, put in front of `PATH` |
| `importer.js` | Import: telling cards, lorebooks and presets apart, and sending them to SillyTavern's own import endpoints |
| `remote.js` | SillyTavern on other computers: the list, address checks, encrypted logins, the Test probe |
| `backupsched.js` | Scheduled backups: when they are due, "did anything change", where they go, failures |
| `profiles.js` | Profiles: named SillyTavern folders (`settings.profiles`) |
| `stextensions.js` | SillyTavern extensions: the Tavernary catalog and ratings, update snapshots and undo, installing, Kits |
| `migrate.js` | Migrating data: scanning both folders into categories and items, copying with a conflict rule, journals and Undo |
| `history.js` | Change history per folder (`st-history.json`): what an update, download, branch switch or outside change brought |
| `downloader.js` | Downloading SillyTavern: the version list (GitHub releases, `git ls-remote` as fallback), partial clone + `npm install`, cancel |
| `maintenance.js` | Version info, safe update, repairs, branch switch, backups, extension updates, health check |
| `instances.js` | Extra SillyTavern servers, the read-only filter, a browser session per instance |
| `winlayer.js` | Always on top / stay in background (Windows' `SetWindowPos` through `koffi`) |
| `userscripts.js`, `st-preload.js` | Built-in userscript manager and the `GM_*` APIs in SillyTavern pages |
| `extensions.js` | Desktop extensions: loading, the `api` object, menu and right-click entries, page calls, downloads, panels |
| `addons.js` | "Get add-ons": the desktop extension catalog, SHA256-checked install and update, remove |
| `contextmenu.js` | The right-click menu of SillyTavern pages and the launcher's text fields |
| `addons/` | Add-ons for the "Get add-ons" list (`writing-helper`) and `build.cjs`, which zips one and prints its list entry |
| `chromeext.js` | Chrome extensions: the Chrome Web Store ([electron-chrome-web-store](https://github.com/samuelmaddock/electron-browser-shell/tree/master/packages/electron-chrome-web-store)), Chrome APIs ([electron-chrome-extensions](https://github.com/samuelmaddock/electron-browser-shell/tree/master/packages/electron-chrome-extensions)), loading them into every SillyTavern session, on/off, remove |
| `appupdate.js` | Self-update from GitHub releases (SHA256-checked) |
| `lan.js` | Phone access: local networks, the server's environment variables, QR codes (`qrcode-generator`) |
| `themes.js` | Built-in and custom themes, import/export, and what themes may rely on (`TOKENS`, `PARTS`, `CLASSES`, `STATES`, `THEME_API`) |
| `themepackage.js` | `.sttheme` files: checks, install, export, remove |
| `themecss.js` | The check all theme CSS goes through on every load (uses `css-tree`; plain Node) |
| `themestudio.js` | Theme Studio: the draft folder, generated CSS, saving a package |
| `themecheck.js` | "Check it" for theme authors |
| `examples/starter-theme/`, `examples/themes/` | The starter theme and the example themes (their pictures come from `tools/art/themes.mjs`) |
| `themeroute.js` | `st-theme://<package>/<path>`, the only way theme files reach a page (pictures, video and fonts only), and the block on `file:` addresses outside the app. `--safe-theme` starts with the default theme |
| `installer.nsh` | Installer steps: ask a running app to close itself (`--quit`) first; the **Open with** entries for cards, lorebooks and presets |
| `examples/`, `EXTENSIONS.md` | Example desktop extension and the extension guide |
| `fonts/`, `icon.*`, `splash.bmp` | Pixel fonts (OFL), app icon, portable splash screen |

<details>
<summary>Gotchas (read before changing things)</summary>

- **Portable exes unpack to a temp folder before running**, so `process.execPath` points to the wrong place. Use `PORTABLE_EXECUTABLE_DIR` (see `exeBases()` in `main.js`).
- **Packaged apps run from a read-only archive (asar).** Never write next to `__dirname`; use `app.getPath('userData')`.
- **Single-instance lock:** all startup wiring stays inside `if (gotLock)`. `--quit` (sent by the installer) closes a running copy and never starts one.
- **Self-update depends on release file names:** the installed app downloads `SillyTavern-Desktop-Setup.exe`, the portable one `SillyTavern-Desktop.exe`, from the latest release with a `vX.Y.Z` tag. Keep those names. `ST_DESKTOP_UPDATE_URL` points the check at a local copy of the releases API for testing, `ST_DESKTOP_RELEASES_URL` the preview check (which reads the release list, because GitHub's "latest" is never a pre-release). Preview versions are `X.Y.Z-preview.N` tags published with `--prerelease`; a regular `X.Y.Z` counts as newer than its previews.
- **Remote SillyTavern** (`remote.js`, `settings.remotes`) are not profiles: they never become `sillytavernPath`, they open as tabs with `persist:remote-<id>` sessions, and `lockToServer` keeps those tabs on their own origin. Basic-auth logins come from `app.on('login')` (two tries per 10 s); changing a login clears that session's auth cache. Passwords are stored with `safeStorage` (DPAPI), and `publicSettings()` leaves `remotes` out entirely.
- **GitHub allows 60 unauthenticated API requests per hour per connection.** The check's answer is kept for 6 hours in `app-update-check.json` (app data folder) and reused on launch; the app re-checks every 6 hours while open; a refused check (403/429 with the rate-limit headers) falls back to the remembered answer and is retried after GitHub's reset time. **Check for app updates** always asks GitHub.
- **The portable swap uses a batch file run by `cmd`:** a detached PowerShell (no console) exits without running anything.
- **The installer would otherwise kill the app** (electron-builder's default), and the server would never be stopped properly. `installer.nsh` overrides `customCheckAppRunning` and must include `getProcessInfo.nsh` and `Var pid` itself.
- **Stopping the server on Windows** needs `taskkill /PID <pid> /T /F` to also stop the processes SillyTavern starts.
- **The SillyTavern window is a `BaseWindow` with views**, not a `BrowserWindow`. Close the views' `webContents` when it closes (see `shell.js`).
- **Tabs take over the page Electron prepared for `window.open`** (`createWindow` in `lockToServer`, then `adoptTab`), so `window.opener` keeps working, and set `outlivesOpener: true` so they survive their opener.
- **Links leaving SillyTavern go through `openExternalSafe`:** only `http`, `https` and `mailto` reach Windows. Other protocols could start programs.
- **Server output is split into lines with `onLines`** (`maintenance.js`): chunks can end mid-line or mid-emoji.
- **Read-only is an allow-list** (`READ_POSTS` in `instances.js`). If a read breaks in read-only tabs after a SillyTavern update, add its route there.
- **Full screen:** `isFullScreen()` lags behind the `enter-full-screen` event, and Electron ignores `setAlwaysOnTop` in full screen, so `shell.js` tracks the events and `winlayer.js` also calls `SetWindowPos`.
- **A SillyTavern window that isn't seen must not draw.** SillyTavern pages use `backgroundThrottling: true` and Chromium's native occlusion stays on, so a minimized, covered or inactive tab stops rendering (an animated background behind other windows used to keep the GPU busy). Only the `GM_openInTab` helper windows keep `backgroundThrottling: false`.
- **Profiles are only a list** (`settings.profiles`); the folder in use is still `settings.sillytavernPath`. Every switch goes through `runTask` + `switchTo()` in `main.js`, which also stops an extra server already running from the new folder.
- **Extension ratings** come from `https://tavernary.org/catalog/tavernary-catalog-v8.json` (ODbL, credited on the Extensions page; keep the credit and the "not affiliated" note). `stextensions.js` keeps a slim copy in `ext-catalog.json` (app data) for 24 hours and revalidates with the ETag. Installed extensions are matched by their `origin` address (read from `.git/config`); "your version was scanned" compares the exact commit with the scan history. SillyTavern installs extensions as shallow clones (`--depth 1`), so ancestry can't be checked: newer/older is told by date. A new catalog schema version needs a code change (the app reports "unexpected catalog format").
- **Extension snapshots** (`backups/desktop/extension-snapshots/*.json` in the SillyTavern folder) record the commit before and after each update; undo uses `git reset --hard` on the extension's branch, only when it is still at the "after" commit and has no local changes.
- **Migration** works on items (a character card + its sprite folder, a chat folder, a group + its chats, an extension folder…), each a list of files with a state (new / same / different). `scan()` keeps the file lists in the main process; the launcher sends item keys. Small files are compared by content, big ones by size and time. Copies keep the source's modification time. Every run writes a journal to `backups/desktop/migrations/<stamp>/` in the target (added files, copies of replaced files) that `undo()` uses; the folder disappears after a complete Undo. Thumbnails, `content.log` and temp files are never copied.
- **Change history** records commits with `git log from..to` (short hashes from `getInfo()`); release notes aren't stored, the launcher reads them from the version list. Every task that changes SillyTavern's files should go through `tracked()` in `main.js`; `checkOutsideChanges()` compares the folder with the last commit the app saw (on launch and on every switch).
- **Security fixes per release** are lines of the release notes matching `SECURITY` in `downloader.js` (security, vulnerability, CVE, XSS, path traversal, SSRF, sanitization, injection), cleaned of Markdown. They drive the older-version warning, the "⚠ missing security fixes" marks and the profile tags (`olderStatus()` reads only the cached list; the app refreshes it in the background on launch).
- **Downloads are partial clones** (`git clone --filter=blob:none --branch <ref>`): ~100 MB instead of ~210 MB, and `git pull` and branch switches still work. A specific version is a tag, so the checkout is on no branch: `getInfo()` reports it as `pinned` and `update()` refuses with a clear message. The version list is cached for an hour in `st-versions.json` (app data folder).
- **The app's own Node.js and Git** live in `runtime\node` and `runtime\git` in the app data folder. `runtime.apply()` puts `runtime\node` and `runtime\git\cmd` in front of `process.env.Path`; every child process inherits it, so nothing else needs to know. `setup.refreshPath()` (after winget) replaces `Path`, so it calls `runtime.reapply()`. Replacing or removing a copy that a server runs on needs the servers stopped (`runTask` with `needsStopped`), so updating looks first and only stops them when something is newer.
- **Import goes through SillyTavern's endpoints** (`/api/characters/import`, `/api/worldinfo/import`, `/api/presets/save`) with a session of its own: `GET /csrf-token` gives the token and cookie. Multipart uploads use the field name `avatar` (SillyTavern's multer setup). Lorebook and preset imports overwrite a file of the same name, so `importer.js` picks a free name first (for the default user). With SillyTavern's user accounts on, these requests need a login, and the app says to import from SillyTavern itself.
- **Scheduled backups** compare a fingerprint of `data` (file count, total size, newest change; stats only) with the last one, kept in `backup-schedule.json` (app data folder). Their zips end in `-auto-scheduled.zip` and are pruned separately from the ones before updates.
- **Git calls run side by side where they can:** extension status runs 8 extensions at a time (6 while fetching), SillyTavern's version info asks its git questions at once, and the launcher only runs the full setup check (drive scan, node/git/winget) while the welcome screen is open (`setup-ready` is the cheap one). Keep new per-extension work inside `eachLimited` in `listExtensions`.
- **SillyTavern+ is a master switch** (`settings.plus`, off by default) on Home and in the SillyTavern window's menu, paired with per-piece switches in `settings.plusParts` (`{ strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: false, allowCustomCss: false }`) under **SillyTavern+ …**. Turning it on loads only the needed page parts (`presets` for `picker`, `layout` for `strip || quickBar`, `plus` for `strip || basic`, `intuitive` for `intuitive`, `wheel` for `wheel`, `chatfind` for `chatSearch`, `promptmgr`, `ide` & `nodestudio` for `promptPro`) through `pagekit` and reconfigures live via `configure(id, cfg)` without a reload; turning it off removes all of them. The preset library's bridge is `window.__stDesktopPlus.call(op, ...args)` (`st-preload.js`), which invokes `plus:store` in `main.js` (refused when `settings.plus` or `plusParts.picker` is off); the main process keeps it in `plus/presets.json` under app data. The picker listens on `select[data-preset-manager-for]` mousedowns and leaves the selects in place; search matches both preset names and `meta.note`, dragging onto another preset row reorders via `applySort` (undoable with **Undo sort**), and **Compare…** diffs sampler settings and prompts of two `openai` presets read-only. Save, import, export, rename, duplicate and delete call SillyTavern's own functions or buttons and never edit preset files themselves; unsaved changes are read from the live preset against the saved file.
- **What all page parts share** is `page/shell.js`, put into the page with the first part: one Escape (`kit.esc.register(id, priority, fn)`, `fn` closes its topmost thing), one window at a time (`kit.opening(id)` before a window opens; the list of windows is `WINDOWS` in that file), and one look (`kit.shadow(host)` instead of `attachShadow`: font, scrollbars, focus ring). `tests/unit/shell.test.mjs` fails when a part goes its own way.
- **SillyTavern+ has a budget.** `tests/app/calm.mjs` counts the controls and words on each screen. A feature that needs a new button takes the place of another; the limits only go down.
- **SillyTavern changes.** `node tools/st-watch.mjs <throwaway clone>` updates the clone and lists what changed in the controls, functions and file formats we use. From 1.20 on a lorebook entry's `characterFilter` is a list of rules; `addons/copilot/fields.cjs` and `stpage.js` read and write both forms.
- **Intuitive UI (edge reveal)** (`plusintuitive.js`, `page/intuitive.js`, `page/intuitive.css`, Batch 17B): persisted atomically in `<userData>/plus/intuitive.json` via `window.__stDesktopPlus.intuitive(op, ...args)` (`plus:intuitive` IPC, refused when `settings.plus` or `plusParts.intuitive` is off). Hovering Left/Right/Top viewport edges (respecting 4-corner deadzones, `dwellMs`, `graceMs`, `e.buttons === 0`, Ask mode, open modals, and typing lock) slides in any of SillyTavern's 9 drawers as fixed overlays (without reparenting; `layout.js` skips `.stdesk-int-peek` in `syncFromDom` so `#sheld` never reflows, and `body.stdesk-int-peeking` lifts `#top-settings-holder` to `z-index: 5040` above the `5000` layout host while staying below Find `5100` and Preset Library `30000`) or built-in **Quick Settings HUD**, **Chats**, and **Panel strip** slide-overs. Optional `autoHideChrome` applies `body.stdesk-intuitive-clean` cleanly without mutating `settings.plusParts`.
- **Radial pie wheel (hold right-click)** (`pluswheel.js`, `page/wheel.js`, `page/wheel.css`, Batch 17C): persisted atomically in `<userData>/plus/wheel.json` via `window.__stDesktopPlus.wheel(op, ...args)` (`plus:wheel` IPC, refused when `settings.plus` or `plusParts.wheel` is off). A quick right-click (`< holdMs`, default `220 ms`) never interferes with the native browser/spellcheck context menu; holding right-click `>= holdMs` (outside text inputs unless `allowInInputs` is on, and guarded against Ask mode, open dialogs, `data-stdesk-no-wheel`, Preset Picker, and Find) opens an SVG radial pie wheel (`z-index: 5080`, above Intuitive UI `5060` and below Find `5100`), suppresses only that single release's `contextmenu`, highlights the slice by angle outside the center cancel deadzone (`28 px`), and runs the slice action on `pointerup`. Supports `4`, `6`, or `8` customizable slices, a 27-action catalog (Find, Search Chat, Presets, Prompts, Scroll to End / Zen, Basic Mode, Ask Mode, all 9 drawers, switch preset/persona/connection, toggle lorebook, insert slash command, customizer, empty), and a live-preview Customizer modal (via the wheel's `Customize wheel` pill or Find `"Customize radial pie wheel"`).
- **Chat Search & Replace (`Ctrl+F` / `Ctrl+H` + top-bar `#btnSearch`)** (`shared/textreplace.js`, `pluschatfind.js`, `page/chatfind.js`, `page/chatfind.css`, Batch 17D): `shared/textreplace.js` is the single zero-dep search/replace engine (Match Case `Aa`, Unicode/CJK/apostrophe Whole Word `ab`, Regex `.*` with nested-quantifier ReDoS guard, Preserve Case `AB`, compact reversible undo records, speaker/swipe/hidden scanning), injected into `chatfind` by `pagekit.js` as `window.__stDesktopTextReplace`. `stbar.html` exposes `#btnSearch` (`bar-search`) and `shell.js` routes `Ctrl+F`/`Ctrl+H` through `pagekit.openChatFind` (forwarding `stdesk:ide-find` if a `.cm-editor`/`[data-stdesk-ide-editor]` has focus). Live highlights use the CSS Custom Highlight API (`::highlight(stdesk-chat-find)` / `stdesk-chat-find-active`) with zero DOM mutation inside `#chat`; matches above `chat_truncation` offer chunked `"Load earlier & jump"`. Before Replace / Replace All, all 6 `stpage.js` busy guards run, read-only tabs are refused, `pluschatfind.js` snapshots the `.jsonl` file through `changes.js` (`<userData>/plus/chatfind-journal`), and 1-click Undo restores modified messages/swipes by identity + fingerprint. Editable AI Slop Watchlist persists atomically in `<userData>/plus/slop.json`.
- **Prompt Manager Pro** (`shared/promptops.js`, `pluspromptmgr.js`, `page/promptmgr.js`, `page/promptmgr.css`, Batch 17E): `shared/promptops.js` (injected into `promptmgr` by `pagekit.js` as `window.__stDesktopPromptOps`) provides pure category classification, divider auto-section detection, contiguous multi-drag/landmark reordering, and cross-preset prompt migration with collision detection (`rename`/`overwrite`/`skip`). `pluspromptmgr.js` persists virtual collapsible sections & density/checkbox prefs per preset atomically in `<userData>/plus/prompt-groups.json` (never touching preset JSONs) and backs up target OpenAI preset JSONs via `changes.js` (`<userData>/plus/promptmgr-journal`) before migration so 1-click Undo restores byte-identically. `page/promptmgr.js` intercepts `#completion_prompt_manager_footer_append_prompt` with a searchable/grouped Prompt Selector popup (leaving the native `<select>` intact), injects inline left selection checkboxes + `Ctrl+Click`/`Shift+Click` multi-select + jQuery UI Sortable multi-drag + Floating Bulk Action Bar, adds a right-click context menu (`data-stdesk-no-wheel` prevents Radial Wheel clashes) + Cross-Preset Migration dialog (`savePreset(..., { skipUpdate: true })` + in-memory sync with zero preset switching), and renders a sticky filter/jump toolbar & non-draggable virtual section headers (coexisting cleanly with `NemoPresetExt`).
- **Universal Prompt & Macro IDE** (`tools/build-cm6.mjs` → `page/vendor/cm6.js`, `shared/ide-lang.js`, `page/ide.js`, `page/ide.css`, `THIRD-PARTY-LICENSES.md`, Batch 17F): CodeMirror 6 (`@codemirror/*` + `@lezer/highlight` in `devDependencies` only) is bundled once into a self-contained `page/vendor/cm6.js` IIFE (`window.__stDesktopCM6`) and lazy-loaded via `plus:ide` (`ensureCm6` → `e.sender.executeJavaScript`, 100% CSP-safe, 0 ms startup cost and 0 RAM until first IDE open). `shared/ide-lang.js` (injected into `ide` by `pagekit.js` alongside `shared/textreplace.js`) handles macro/variable scraping, static linting (unclosed macros, `{{if}}` scopes, XML tag balance, unknown macros with Levenshtein suggestions, undefined vars, regex validation), folding ranges, and strictly read-only Dry-Run Preview (never executes `setvar`/`addvar`/`incvar`/`decvar`). `page/ide.js` exposes reusable `createEditor(...)` (dark CM6 theme in an open shadow root, live `ctx.macros.registry.getAllMacros()` + variable + XML closing tag autocomplete, always-on two-row Find & Replace bar receiving `stdesk:ide-find`, debounced `ctx.getTokenCountAsync`, Fullscreen, Dry-Run Preview split), auto-upgrades `#completion_prompt_manager_popup_entry_form_prompt` inside `#completion_prompt_manager_popup_edit` (setting `data-macros-autocomplete="hide"` and syncing live to the underlying textarea), and attaches `button.stdesk-ide-launch` modal triggers across 23 writing surfaces (Lorebooks, Character Editor, Persona, Author's Note, Quick Replies, Regex Editor, Advanced Formatting, Maximize Editor).
- **Advanced Prompt Studio — Visual Node Graph** (`shared/promptgraph.js`, `plusstudio.js`, `page/nodestudio.js`, `page/nodestudio.css`, Batch 17G): `shared/promptgraph.js` (zero-dep ESM injected into `nodestudio` by `pagekit.js` as `window.__stDesktopPromptGraph`) extracts macro producers/consumers (`setvar`/`getvar`/global/outlet/experimental/context aliases), computes typed data-flow edges with 1-based `orderNum`/`stepNumber`, smart `computeContextCoverage` (tracking `marker` / `macro` takeover / `duplicate` 2× / `missing` for all 8 built-in ST context slots and suppressing cluttered wires to bypassed markers), read-before-write/undefined-var/dead-write diagnostics, deterministic layered auto-layout, cubic Bezier wire/midpoint/intersection math, and read-only Dry-Run stack compilation. `plusstudio.js` persists node positions, viewport pan/zoom, collapsed states, frames, reroutes, and layer toggles atomically in `<userData>/plus/prompt-studio.json` via `plus:studio` IPC (never modifying preset `.json` files). `page/nodestudio.js` creates zero DOM on startup and mounts a full-viewport open shadow-root overlay (`z-index: 5096`, `data-stdesk-no-wheel="1"`) on first `open()` (from Prompt Manager Pro, Preset Library, Find, or Radial Wheel) with Blender-style dot-grid pan/zoom, minimap, box-select, prominent header order badges (`1`, `2`, `3`…), SVG midpoint `--(1)--` flow bubbles, Context Health & 1-click duplicate/missing fixes, `▲`/`▼` (`Alt+↑`/`Alt+↓`) step reordering, drag-to-wire macro/context/order connections, `Alt+drag` wire slicing, `Shift+RMB` reroutes, Mute (`M`), Quick Add (`Shift+A`), Undo/Redo, labeled Frames (`Ctrl+J`, synced 1:1 with `pluspromptmgr` virtual sections), read-only Dry-Run Stack Preview, and a resizable right-hand Node Inspector Drawer embedding Batch 17F's `kit.parts.ide.createEditor(...)`.
- **Find, Basic / Everything and Chats** (`page/plus.js`, `page/plus.css`, Batches 17 & 17A): Find (`Ctrl+Shift+K` via `shell.js` -> `pagekit.togglePlusFind` when `plusParts.strip` is on; `Ctrl+K` stays untouched for ST code) searches settings from `window.__stDesktopGuideMap.page` (with everyday-word stemming and Unicode/CJK/emoji matching), presets (routing through `kit.parts.presets.selectPresetByName` when the picker is on so unsaved-change prompts still fire), characters/groups, open-character and recent chats (`/api/characters/chats` + `/api/chats/recent`), lorebooks and slash commands (inserting into `#send_textarea` without wiping existing drafts). Basic mode hides unchanged non-basic SillyTavern settings against verified SillyTavern defaults (treating radio groups atomically and never hiding `.inline-drawer-toggle` headers standalone or any extension controls, stopping ancestor checks at the drawer so `body` classes like `nemo-*` never match) and appends a shadow-root `"N more settings"` toggle per drawer. The collapsible Chats card (`[data-stdesk-part="chats"]`, skipped when `layout.hasConflict()` is true) lists the open character's chats and `/api/chats/recent` (max 10, pinned first from `accountStorage.getItem('pinnedChats')`), with live filter, **+** New Chat (`doNewChat` from `/script.js`), 1-click Pin/Unpin, and inline Rename (`renameGroupOrCharacterChat` from `/script.js`, migrating pin keys).
- **The layout part** (`page/layout.js`, `page/layout.css`, Batches 15 & 17A) adds one shadow host on `<body>` (`[data-stdesk-part="layout"]`, fixed and viewport-sized with `100vw`/`100dvh` rather than `inset: 0`: at 1000 px and below SillyTavern fixes `<body>`, so `<html>` is 0 px tall) and the body class `stdesk-plus-layout`. Its rail (60 px, six icons for the nine drawers: `STRIP`; `stdesk-rail-names` shows the names), the panel titles above the docked and the pinned drawer (tabs, pin, close; SillyTavern's own pins are hidden), Zen reading mode (`Alt+Z`, `stdesk-plus-zen`), header (character, chat, preset and model with searchable `>8`-item lists, search), the read-only prompt inspector (`openInspector`, zero API calls), menus, resize handles and dynamic `--stdesk-form-h` "to the end" button live in the shadow root with only `--SmartTheme` colours. Drawers are never moved to another parent: the strip and quick bar click SillyTavern's own `.drawer-toggle`, and the CSS positions `.drawer-content` beside the chat between `--stdesk-layout-strip`, `--stdesk-layout-dock` and `--stdesk-layout-right`. Look-changing conflicts (Moonlit Echoes, Guinevere UI, seeker, movable UI, visual novel mode, native pinned drawers only without the strip (with it they rest and come back: `restNativePins`), and custom CSS unless `allowCustomCss: true`) end with `not possible: <why>` before adding anything, and reconfigure live when toggled. The app's own co-pilot side panel is outside the page and keeps its place on the right.
- **The chat itself** (`page/chatscreen.js`, `page/chatscreen.css`, pure rules in `shared/chatscreen.js`, Batch 21) is loaded with the layout part (`partFiles` in `pagekit.js`) and is on while the strip is on. Its two menus live in `[data-stdesk-part="chatscreen"]`. **+** is SillyTavern's `#options_button` (click caught in the capture phase); its rows click the real `#options` entries, grouped by `groupOptions`, and the real `#extensionsMenu` is shown beside it by an attribute, so extensions need nothing new. The rows "Extensions" and "More" fold out (localStorage `stdesk-chat.plus`). **⋯** lists the message's own `.extraMesButtons` by `title` and clicks them; they are moved out of sight with `visibility`/`position`, never `display: none`, so `actions.list('message')` still has them. The star is one rule in an adopted style sheet, keyed by the button's class or `data-action-id` (`signatureOf`). Day names are an attribute on `.mes` (`data-stdesk-day`) drawn by `::before` inside the box (long chats use paint containment). "… is writing" is an attribute on `#chat` (`data-stdesk-writing`, drawn by `#chat::after`), set on `GENERATION_STARTED` and removed by the first token, message, end or stop; swipes, quiet and dry runs don't set it (`writingText`). The words at the memory line are a rule in the same adopted style sheet as the star, on SillyTavern's `.lastInContext`. The card behind your own messages is a `:where()` rule: any theme's own look wins. The placeholder is changed through `connected_text` / `no_connection_text` and put back when off. An extension that adds a button to a message or an entry to either menu should give it a `title` or text: that is its name there.
- **Ask mode** (Batch 16): the `guide` page part is always loaded and adds its host (`#stdesk-guide-host`, a manual popover with a shadow root) only while Ask is on, with the map in `window.__stDesktopGuideMap` (from `guide/map.json`) and own controls tagged `data-guide`. Events are caught on `window` in the capture phase and stopped, so a click explains without pressing or changing anything; the bubble's own events are kept from spreading to the page. Controls not in the map show tooltip, label, heading and extension from their DOM plus a docs search; iframes get a shield and are explained as a whole. `shell.js` owns the Ask state per window (`w.ask`), broadcasts `bar:state`, handles `Shift+F1`, Escape and the window menu, and sends bar explanations (`guide-show`) through `pagekit.guideShowFromBar` with a native dialog fallback. The co-pilot panel accepts `{ type: 'ask', text }` over its bridge: it fills the input and does not send.
- **SillyTavern opens a browser tab on start** when `browserLaunch.enabled` is on (the default in a fresh `config.yaml`). `instances.serverEnv()` turns that off for every server the app starts (`SILLYTAVERN_BROWSERLAUNCH_ENABLED`, and `SILLYTAVERN_AUTORUN` for older versions).

</details>

## Roadmap

- [x] Use SillyTavern from your phone on the same Wi-Fi
- [x] "Update on launch" option
- [x] Profiles and a SillyTavern downloader (any version, with a warning for older ones)
- [x] Migrate data between SillyTavern folders and users, with Undo
- [x] Extension safety ratings, update review and undo, Kits, finding extensions
- [x] What's new: release notes and changes before and after updates, history per install
- [x] Scheduled backups, import by drag & drop / Open with, the app's own Node.js and Git
- [x] Preview versions of the app, SillyTavern on another computer, a clearer pixel font and font/size settings
- [x] Right-click menu, dragging tabs (also into their own window), installing desktop extensions from a list
- [x] Chrome extensions from the Chrome Web Store
- [x] Writing helper add-on: dictionary, suggestions, autocorrect
- [x] Languages: English, Indonesian, Japanese, Korean, Chinese (Simplified and Traditional); more from contributors
- [x] Launcher.bat's SillyTavern tools: remote link, Tailscale, HTTPS, server options, start with SillyTavern, PC check, troubleshooting
- [x] AI apps for text: KoboldCpp, llama.cpp, Text generation web UI, TabbyAPI, with model downloads
- [x] AI apps for pictures and voices: ComfyUI, Forge Neo, Forge, AUTOMATIC1111, Fooocus, InvokeAI, SwarmUI, AllTalk v2, XTTS, with shared picture models
- [ ] Linux and macOS ([help wanted](#windows-only-for-now))
- [ ] Code signing (no more SmartScreen warning)

## Contributing

Pull requests are welcome, translations too ([how](../locales/README.md)). One rule: **wrap, never fork.** No SillyTavern files in this repo and no edits to the user's SillyTavern files (changing its pages at runtime is fine). Keep changes small and focused, and keep `launcher.html` free of external dependencies.

## Windows only (for now)

SillyTavern Desktop runs on **Windows 10 and 11 only**. There are no Linux or macOS builds, because there's no way to test them here, and an untested build would only hand bugs to the people trying it.

**Want it on Linux or macOS? Help is welcome.** These parts are Windows-specific today:

- `winlayer.js`: "always on top" and "stay in background" call Windows directly (`user32` through `koffi`).
- `setup.js`: installs Node.js and Git with winget.
- `main.js` / `instances.js`: stop the server with `taskkill`.
- `appupdate.js` and `installer.nsh`: self-update via the Windows installer, and a batch file that swaps the portable exe.
- `package.json`: builds the Windows installer and portable exe.

Everything else is plain Electron and Node.js. If you can build and test on Linux or macOS, please open an [issue](https://github.com/Lab-Fox/sillytavern-desktop/issues) or a pull request.
