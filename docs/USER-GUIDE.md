# User guide

[README](../README.md) · **User guide** · [Troubleshooting](TROUBLESHOOTING.md) · [Developers](DEVELOPERS.md)

Everything SillyTavern Desktop can do, and how to use it.

- [Get started](#get-started)
  - [1. Download](#1-download)
  - [2. Run it](#2-run-it)
  - [What it needs](#what-it-needs)
- [Everything it does](#everything-it-does)
- [Using the app](#using-the-app)
  - [The launcher](#the-launcher)
  - [Performance modes](#performance-modes)
  - [Profiles](#profiles)
  - [Migrate data](#migrate-data)
  - [What changed](#what-changed)
  - [The SillyTavern window](#the-sillytavern-window)
  - [Several SillyTavern at once](#several-sillytavern-at-once)
  - [On your phone or tablet](#on-your-phone-or-tablet)
  - [Away from home](#away-from-home)
  - [SillyTavern server options](#sillytavern-server-options)
  - [Start with SillyTavern](#start-with-sillytavern)
  - [AI apps](#ai-apps)
  - [What can my PC run? and troubleshooting](#what-can-my-pc-run-and-troubleshooting)
  - [Add-ons](#add-ons)
  - [SillyTavern extensions: safety, updates, Kits](#sillytavern-extensions-safety-updates-kits)
  - [Language](#language)
  - [Themes](#themes)
  - [Settings](#settings)

---

## Get started

### 1. Download

From the **[latest release](https://github.com/Lab-Fox/sillytavern-desktop/releases/latest)**, pick one:

| | |
|---|---|
| **`SillyTavern-Desktop-Setup.exe`** (recommended) | Asks where to install (it suggests a drive other than the Windows drive), never needs admin rights. Adds Start menu and desktop shortcuts, and opens in under a second. |
| **`SillyTavern-Desktop.exe`** (portable) | Nothing to install: run it from anywhere, even a USB stick. It unpacks itself on every launch, so it takes a few seconds to open. |

The app keeps its own data (settings, logs, logins, add-ons) in a **SillyTavern Desktop Data** folder next to it: next to the install folder, or next to the portable exe. It stays when you update or uninstall, and after a Windows reinstall the app finds it again. Copies from before 1.9 keep theirs in `%APPDATA%\SillyTavern Desktop` until you click **Settings → About → App data → Move beside the app**. On the Windows drive the app keeps using `%APPDATA%` instead. Your chats and characters are never in it: they stay in SillyTavern's folder.

SillyTavern's own advice applies here too: don't put SillyTavern in Program Files, Windows or ProgramData (the app refuses), and don't run it as administrator (the app warns).

> Windows may show a SmartScreen warning because the app isn't code-signed. Click **More info → Run anyway**.

### 2. Run it

- **Already have SillyTavern?** The app looks for it on your PC and uses it. If it finds more than one, it asks which.
- **New to SillyTavern?** The welcome screen takes two clicks: **Get them for this app only** (Node.js and Git as a private copy, no installing, no admin permission) or **Install for me**, then **Install SillyTavern** (choose a version and a folder; the latest release and the roomiest drive other than the Windows drive are preselected).
- **Not found?** Click **Find it myself…** and pick your SillyTavern folder.

SillyTavern then opens in its own window. The very first start can take a minute.

### What it needs

Only **Windows 10 or 11**. SillyTavern needs [Node.js](https://nodejs.org/) 20 or newer and [Git](https://git-scm.com/). The app gets them for you in one of two ways:

- **Get them for this app only** (recommended) downloads the official Node.js (LTS, from nodejs.org) and Git (MinGit, from Git for Windows) into the app's own folder, checks them against their published SHA256 checksums, and uses them for everything it runs. Nothing is installed in Windows and no admin permission is needed; about 70 MB to download, 210 MB on disk. Also under **Tools → Node.js and Git**, where you can switch between them and your PC's own, check for newer versions, or remove them.
- **Install for me** installs both in Windows with winget, Windows' built-in installer (Windows asks for admin permission).

## Everything it does

**Easy start**
- Finds an existing SillyTavern install on your PC by itself, or installs Node.js, Git and SillyTavern for you, or keeps **its own private copy of Node.js and Git** (nothing installed in Windows, no admin prompt).
- **Profiles:** give each SillyTavern folder a name and switch between them from the top bar, the tray or the SillyTavern window.
- **Download any SillyTavern version** into a folder you choose: the latest release (recommended), staging, or an older version (with a clear warning about the security fixes it misses).
- **Migrate data** between SillyTavern folders or users: characters, chats, presets, extensions and more, simple or item by item, never touching the source, always undoable.
- **What's new:** release notes and the list of changes before you update, after every update or download, and a history for each install, even for changes made outside the app.
- **Import by drag & drop:** drop character cards (`.png`, `.json`, `.charx`, `.byaf`, `.yaml`), lorebooks and presets onto the launcher, or right-click a file → **Open with → SillyTavern Desktop**.
- Opens SillyTavern in its own window. The server runs hidden in the background.

**A better SillyTavern window**
- Tabs for pages that SillyTavern or its extensions open: drag them into any order, or out into a window of their own. Plus full screen (**F11**), **always on top**, or **stay in background**.
- **Writing helper** (an add-on from **Get add-ons**): a dictionary with adult and roleplay words, your own words and your characters' names; word suggestions above the text box; autocorrect that Backspace undoes. Stays on your PC.
- **Co-pilot** (an add-on from **Get add-ons**): an assistant in a side panel that makes and fixes presets, cards, personas, lorebooks and chat messages for you, through your own AI connection. Every change waits for your click and can be undone.
- **Chrome extensions** from the Chrome Web Store, such as LanguageTool for spelling and grammar, with their buttons in the top bar.
- A **right-click menu** like a browser's: cut, copy, paste, paste as plain text, spelling suggestions, open links and images in a new tab, save or copy images, search the web for selected text.
- Several SillyTavern at once, including a **read-only copy** to browse chats and presets without changing anything, and other installs on your PC side by side.
- **SillyTavern on another computer** (another PC, a home server, a VPS) as a tab, with its login saved encrypted and a warning for unencrypted addresses.
- **Performance modes** next to **Open SillyTavern**: **Off**, **Auto** (default: smooth long chats), **High** (also keeps SillyTavern ready in the background, so it opens at once) and **Custom** (memory cache and limit, processor cores, priority, graphics card).
- **SillyTavern+** (off until switched on, on Home or in the SillyTavern window's menu): everything beside the chat instead of over it, one + menu, the usual settings first, **Focus** (**Alt+Z**: only the chat), one list of characters and chats, one search (**Ctrl+F**; **Ctrl+H** replaces words in the chat, with Undo), a better preset list and one window for all prompts. Its few settings are a tab in SillyTavern's **Settings**.
- **Ask mode** (the magnifier-with-question-mark button in the top bar, **Shift+F1**, or **Ask mode** in the window menu): click any control to see what it does and when to change it, without pressing or changing anything. Controls not in the map show their own tooltip and label, the heading they stand under, their extension and a documentation search.

**Keeps your SillyTavern healthy**
- Safe one-click updates for SillyTavern and all its extensions, and switching between the **release** and **staging** versions.
- **Extension safety:** each extension's security rating, a review before updating, **Undo** for extension updates, **Kits** (saved sets of extensions), and finding new extensions, all in the launcher.
- Backups that handle any filename (emoji included), **scheduled backups** (on start, daily or weekly, only when something changed, to a folder of your choice such as a second drive or OneDrive). Restoring never deletes anything.
- A health check and repair tools for the most common problems, plus **troubleshooting**: which program holds SillyTavern's port (and a free one to use instead), repairing an update that stopped halfway (your changes kept on a backup branch), clearing npm's cache, SillyTavern's welcome tour again, and a privacy-safe **system report** for bug reports.
- **What can my PC run?** Finds your graphics card and its memory and tells you which local model sizes fit (or that an online service is the better choice).

**Everything the classic Launcher.bat does, without a command window**
- **Remote link:** a temporary `https://….trycloudflare.com` address (Cloudflare's free tunnel) to reach your SillyTavern from anywhere, with a QR code; only with a password, and it stops with the server.
- **Tailscale:** shows your Tailscale addresses on Home and lets them in, or installs Tailscale for you.
- **HTTPS** with the app's own certificate, and **SillyTavern server options** (lazy-loading characters, user accounts, server plugins, a proxy for AI services…) set without editing `config.yaml`.
- **Start with SillyTavern:** start programs or scripts (KoboldCpp, a voice app…) with the server, and stop them with it.
- **Remove a SillyTavern** you no longer need (to the Recycle Bin, with a backup of its data first if you want).
- **AI apps:** install, start and update **KoboldCpp**, **llama.cpp**, Oobabooga's **Text generation web UI** and **TabbyAPI** in one click (the right build for your graphics card), download models picked for your PC from Hugging Face, and see exactly what to paste into SillyTavern.

**Comfort**
- **In your language:** English, Bahasa Indonesia, 日本語, 한국어, 简体中文 and 繁體中文. Click the globe in the top right to switch at once; SillyTavern's own language can follow along. [Add your language](../locales/README.md): it's one file.
- Use SillyTavern from your **phone or tablet** on the same Wi-Fi: scan a QR code, with an optional password.
- Keeps running in the tray if you want, and can update SillyTavern by itself when it starts.
- Updates itself when a new version is out, always after you click.
- Themes for the launcher (make and share your own), a clear pixel font (**Departure Mono**) or any font you like for the app, a size from 80 to 150 %, and your own font for the console.
- Built-in userscripts, and extensions for the app itself.

## Using the app

### The launcher

| Page | What it's for |
|---|---|
| **Home** | Open, show or minimize SillyTavern; pick a **performance mode** next to it. See your version and **Update now** when there's an update. Quick links to your characters, chats and data. |
| **Profiles** | Your SillyTavern folders by name: switch, add, rename, re-point, remove, run one next to another, or **Download SillyTavern**. |
| **Migrate data** | Copy characters, chats, presets, extensions and more from one SillyTavern (or user) to another, and undo earlier migrations. |
| **Backups** | Back up your data, scheduled or now; restore or delete a backup. |
| **Extensions** | SillyTavern's extensions with their safety ratings; review and **Update all**, undo updates, find new extensions, Kits. Also extensions for this app (**Desktop add-ons**). |
| **Tools** | Node.js and Git (your PC's or the app's own), the health check, repair tools, "What can my PC run?", troubleshooting, ways to run SillyTavern without the app, and the release/staging switch. |
| **Settings** | Themes, which SillyTavern to use, the port, the SillyTavern window, the console font, and how the app behaves. |

**The console** shows what SillyTavern's server and this app say. In a SillyTavern window it opens below the page (**Ctrl+`**, or the `>_` button in the top bar; a dot there means there was an error); in the launcher it sits under every page, where it can also show the output of an AI app (pick it next to "Console"). Drag its top edge to resize it.

- **One line for a request to the AI:** the model, how many messages, temperature, length and how long it took. Click it to see everything that was sent. A line that comes several times in a row is there once, with its number.
- **What an error means:** below the common ones stands in plain words what is wrong and what helps, for example a wrong API key, too many requests, or a port that is taken.
- **Find:** **Ctrl+F**. Every word counts, "in quotes" as it stands, also inside closed requests. **Enter** goes to an older place, **Shift+Enter** to a newer one. When you clear the search, the line you found stays in sight with everything around it.
- **All, Problems, AI, App:** only errors and warnings, only the requests to the AI and its replies, or only what this app says.
- **The arrows at the right:** the outer two jump to the very top and to the newest line, the two around **AI** stop at one request to the AI after the other, one per click (**Ctrl+↑**, **Ctrl+↓**, **Ctrl+Home**, **Ctrl+End**). Inside an opened request, up first goes to its beginning.
- **Reading further up:** new lines don't pull you away. A button says how many there are and leads to them.
- **Colours:** Settings → Appearance → Console: a ready-made set, or each colour by itself. They count for both consoles.

**Updates are safe:** **Update now** stops the server, can back up your data first, runs `git pull` and `npm install`, and starts SillyTavern again. If something blocks the update, the console says why and which repair tool fixes it.

**Backups** are saved in `backups\desktop\` inside your SillyTavern folder. Automatic ones (before updates) are trimmed to the number you choose; manual ones are kept. Restoring first moves your current `data` folder aside, so nothing is lost.

**Automatic backups** (Backups page): **On app start**, **Daily** or **Weekly**, for **this profile** or **all profiles**. A backup is only made when something in `data` changed since the last scheduled one. They can go to another folder, for example a second drive or a OneDrive/Dropbox folder (a folder per profile is made inside it), and the newest 7 per profile are kept (your choice; backups before updates and your own are counted apart). Before each one the app checks the free space. If one fails (say, the backup drive isn't connected), Home shows it with **Try again**. Backups in that other folder are listed and restored like the others.

**Import cards, lorebooks and presets:** drop the files anywhere on the launcher, or right-click them in Explorer → **Open with → SillyTavern Desktop** (added by the installer; it never becomes the default app for `.png` or `.json`). A list shows what each file is: a character card (`.png` with card data, `.json`, `.charx`, `.byaf`, `.yaml`), a lorebook, or a preset (Chat Completion, Text Completion, instruct, context, system prompt, reasoning). Pick the profile and click **Import**: SillyTavern imports them itself, the same way as its own Import buttons, and names that are already taken get a number instead of being overwritten. The server starts if needed; for a profile that isn't in use, a server runs just for the import. Dropping a card onto the SillyTavern window works too: that's SillyTavern's own import.

**If SillyTavern's server ends by itself**, the app starts it again, twice at most in ten minutes. The open pages stay, with what you typed in them. After that it stays off and the console says why.

### Performance modes

Next to **Open SillyTavern** on Home is the performance menu, labelled with the current mode: **Off**, **Auto** (the default), **High** or **Custom**. Each mode has one line saying what it is here, and the menu shows this PC's details (like "8 cores, 32 GB, RTX 3070").

| | Off | Auto | High | Custom |
|---|---|---|---|---|
| Smooth long chats: draws fewer messages at once, loads **Show all** / **Show more messages** in pieces, and asks this PC's server for unzipped pages | no | yes | yes | each its own switch |
| Keeps SillyTavern ready in a hidden window, so **Open** shows it at once | no | only when **Start automatically** is already on | yes | switch |
| Server memory cache (`SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY`) | 100 MB | by library size and free memory, up to 500 MB | 1 GB | 100 MB to 2 GB |
| Server priority in Windows (`os.setPriority`) | normal | normal | above normal | normal, above normal or high |
| Processor cores SillyTavern may use | all | all | all | 1 to all |
| Server memory limit (`--max-old-space-size`) | Node's own | Node's own; more when cards, presets and lorebooks reach 1 GB | 8 GB or half your memory, whichever is less | 1 GB to three quarters of your memory |
| Graphics card | yes | yes | yes | on or off; off frees graphics memory for a local AI model on this PC |

- **Off means off:** SillyTavern runs as it is without the app's changes: no page parts, no no-zip change, a 100 MB memory cache, Node's own memory limit and normal priority.
- **Auto** turns on only what changes when things are drawn and how this PC's own server answers this app: the smooth page parts and unzipped pages. The memory cache stays at 100 MB for a small library and grows with the library only up to 500 MB; the server keeps normal priority, all cores and Node's own memory limit. It makes no speed promise; see the measurements below for where it helps.
- **High** uses more memory and says so: about 1 GB for the server's memory cache (instead of 100 MB or up to 500 MB), a server memory limit of 8 GB or half your RAM (whichever is less), above-normal priority, and the hidden kept-ready SillyTavern window. In exchange, long chats stay smooth and SillyTavern opens at once when kept ready. Kept ready never starts or stays below 4 GB of free memory: if free memory drops below that, the hidden window closes and the server stops if it was running only for kept ready.
- **Kept ready:** after the launcher has been idle a few seconds, the app starts the server and loads SillyTavern in a hidden window. **Open SillyTavern** only shows that already loaded window, without reloading. While hidden it draws nothing, is muted and guarded: no sound, vibration, pop-ups, dialogs, questions, new windows or notifications; your chats are left alone. Closing the SillyTavern window keeps it ready hidden again; **Stop server** stops it and kept ready waits for you to start SillyTavern yourself. With phone access on, kept ready still runs in the app's hidden window; phones that connect get SillyTavern directly, without the app's page changes.
- **Custom** opens a small dialog: switches for **Smooth long chats**, **No zipping from this PC** (unzipped answers only between this app and this PC's SillyTavern), **Keep SillyTavern ready** and **Use the graphics card**; and numbers for **Server memory cache** (100 to 2048 MB), **Processor cores** (1 to all of this PC's processors), **Server memory limit** (1024 MB to three quarters of your RAM) and **Server priority**. The limits come from this PC. **Back to Auto** saves Auto and closes the dialog. A warning appears when the memory limit is under 2048 MB or the cache under 150 MB, where SillyTavern can get slow or run out of memory with big chats. Custom starts with smooth chats and unzipped pages on, kept ready off, the graphics card on, a 200 MB cache, a 2048 MB memory limit, all cores and normal priority.
- **When it counts:** page switches (smooth chats, unzipped pages, kept ready) apply at once, without reloading. Server values (cache, memory limit, priority, cores) apply at the next start of the server; the performance menu shows **Restart server** while a change is waiting. The graphics card choice takes effect after the app restarts: the app asks **Restart now** or **Later**, and the menu keeps **Restart app** until then.
- **Extra servers and other devices:** extra SillyTaverns opened from the window (another port or another install) get the same server values. The app's page parts and no-zip change belong to SillyTavern pages in this app's window on this PC only: a phone or tablet, another browser, an HTTPS address or a remote SillyTavern gets SillyTavern directly and never receives them. (The server settings, like its memory cache and limit, belong to the server itself.)
- **If a part doesn't work with your SillyTavern**, the menu names it under **Not working on this SillyTavern** with the reason, and that page is left as SillyTavern makes it.

**Measured on this PC** (8 cores, 32 GB RAM, RTX 3070; a 1,000-message, 4.3 MB test chat on a throwaway copy of SillyTavern; medians of six alternating **Off** / **Auto** runs of `tests/perf/bench.mjs`):

| In the test chat | Off | Auto | Change |
|---|---|---|---|
| Open the chat | 919 ms | 669 ms | -27% |
| Open the chat: longest pause | 695 ms | 549 ms | -21% |
| Show all messages | 3.60 s | 3.42 s | -5% |
| Show all messages: longest pause | 2.45 s | 64 ms | -97% |
| Scrolling with all messages shown | 1.69 s | 0.85 s | -50% |
| Typing with all messages shown (slowest 5% step) | 13.9 ms | 7.1 ms | -49% |
| Streamed reply with all messages shown | 7.45 s | 7.30 s | -2% |
| Page DOM loaded | 927 ms | 889 ms | -4% |
| Settings loaded | 1.68 s | 1.63 s | -3% |
| Edit a message | 86 ms | 83 ms | -4% |

SillyTavern's long-chat limits pass with **Auto** (typing step under 60 ms, scrolling under 1.5 s, Show all never blocking over 200 ms); with **Off**, Show all pauses for about 2.4 s and scrolling takes about 1.7 s. Startup, streaming, drawers, saving and prompt building stayed about the same within run-to-run noise: saving and prompts moved by up to about 10-20% either way between whole runs, and repeated in-place measurements found no difference (prompt build 37.4 → 37.0 ms, save chat 303 → 296 ms, save settings 44.3 → 43.6 ms).

**High, kept ready:** after the 2.5 s idle wait, the hidden page was ready in about 5.3 s and used about 0.7 GB for the app plus 0.3 GB for the server. **Open SillyTavern** showed that page in about 10 ms (well under a second). If free memory drops below 4 GB, the hidden window closes and a server started only for kept ready stops. These numbers are one PC and one test chat: other PCs and chats will differ, so take them as a guide, not a promise.

### SillyTavern+

**SillyTavern+** is off by default, so an update doesn't change how SillyTavern looks until you switch it on. The switch is on Home under **Open SillyTavern**, and in the SillyTavern window's menu. It takes effect at once, without reloading; switched off again, SillyTavern is as it was.

With it on, clicking a preset drop-down in SillyTavern (Chat Completion, Text Completion, KoboldAI, NovelAI, Context, Instruct, System Prompt and Reasoning templates) opens the preset library instead, while the drop-down stays in the page for extensions and scripts:

- **Find:** the search box is focused and matches both preset names and your own notes; Starred, Recent and your folders come first, then all presets. Arrow keys move, Enter switches, Escape clears the search first and then closes the picker.
- **See what's inside & compare:** **Details** (behind ⋯ on a preset; it stays as you leave it) shows beside the list: context size, reply length and temperature where the preset has them, a note of your own, and for Chat Completion presets the prompts with their on/off switches and token estimates. Click **Compare…** (or right-click → **Compare with…**) to inspect sampler settings and prompt differences between any two Chat Completion presets side by side, read-only. Other kinds show their template preview (system prompt text, story string, input and output sequences).
- **Organize:** drag presets into folders or directly between rows to reorder manually (Ctrl+click several, Shift+click a range), click ⋯ on a preset (or right-click it) for Details, Star, Move to folder, Compare, Set picture, Rename, Duplicate, Export or Delete (at once, with **Undo**), and make folders, one inside another. The ⋯ beside the search has **Import…**, **New folder…** and **Sort for me**, which groups presets by their names (same maker or family, versions together, newest first), shows the old and new order before you apply it and can be undone (along with manual reorders) with **Undo sort**; it uses no AI and sends nothing.
- **Picture icons & Portable Preset Cards (`.png` / `.json`):** give any preset a square picture with **Set picture…** behind its ⋯, or drop an image onto the slot in Details. Icons stay in app data (`plus\preset-icons\`), never modifying SillyTavern's preset files, and appear across the Preset Library rows, Details pane, the header, Compare, and the graph's header. Click **Export…** to save either a **`.png` Preset Card** (a PNG picture with the preset JSON embedded in a `stpreset` metadata chunk, just like SillyTavern Character Cards) or a **`.json` Standard Preset** (100% compatible with regular SillyTavern even with extras checked, stripping proxy/custom URL fields by default for safety) with checkboxes for Sampler settings, Prompts, Icon picture, Note/star/folder, the prompt list sections, and the graph layout. Click **Import…** — or drag-and-drop any `.json` or `.png` Preset Card directly onto the Preset Library — to preview the card and tick exactly what to import (SillyTavern+ strips its metadata before saving through SillyTavern's own `PresetManager.savePreset()` so your preset files stay clean).
- **Changes and files:** Duplicate, Rename, Delete and raw Import/Export call SillyTavern's own functions. If the preset in use was changed but not saved, there is a dot on the AI button and **Save** in its panel, also after a restart; another model or connection doesn't count as a change. Switching away asks **Save**, **Switch without saving** or **Cancel**.
- **Where it keeps things:** folders, stars, notes, icon references and last used are stored in the app's data folder (`plus\presets.json` and `plus\preset-icons\`), per SillyTavern folder and preset kind; nothing is written into the preset files. A preset renamed in SillyTavern keeps its place and icon; a deleted one keeps its place for 30 days.

The layout is part of SillyTavern+ too, and comes and goes with the switch without a reload:

- **Strip on the left:** Characters, You (your personas), Lorebooks and AI; at the bottom Extensions and Settings. Hover an icon for its name; the names can stay on (**Settings → SillyTavern+ → Names beside the icons**). An icon opens SillyTavern's own panel beside the chat, a second click closes it. **AI** opens the preset with its Quick settings (below); Connection and Formatting are tabs beside it. **Settings** has Background and SillyTavern+ as tabs.
- **Panels:** a panel stays beside the chat until you close it (its icon again, ✕, or Escape); below 900 px a click in the chat closes it too. The pin in its title keeps it open on the right while you use the others. Drag the inner edge to change the width, as far as the window allows; each panel remembers its own. **Enlarge** (⛶ in the title) gives a panel the whole page, a second click or **Escape** makes it small again.
- **The usual settings first:** SillyTavern has several hundred settings. Each panel shows those one needs from time to time; **All settings** at its end shows the rest, and is remembered for that panel. What you touched or changed, and everything your extensions add, always stands there. In **All settings** a small pin at the setting under the mouse puts it with the usual ones, or takes it out. Headings in Settings and Formatting fold with a click. SillyTavern's long explanations are behind a small ⓘ: click it, or hold the mouse over it.
- **Focus (Alt+Z,** or **+ → Focus):** only the chat. Move the mouse to the **left edge** and the icons come back over the chat, with the panels they open; at the **top edge** the header. A click in the chat puts them away again. A pinned panel opens like the others there and is pinned again afterwards. **Alt+Z** or **Escape** ends it.
- **Characters and chats** are one list, by last use, with picture, last words and time. A click opens the last chat; the chats of the open one stand below it. Another click on it folds them away.
  - A chat without a name of its own shows its day and length ("Yesterday, 38 messages"); its file keeps its name. **Double-click** a chat to rename it, use its pin to keep it on top. The folder beside **New chat** is SillyTavern's own window for searching and exporting chats.
  - **Delete a chat** with the bin beside it, or **Delete** on the keyboard. It goes at once; **Undo** stands above the text box for ten seconds, and **Deleted lately** below the chats puts it back for 30 days, exactly as it was. (The app copies the file before SillyTavern deletes it, into its own data folder. With a SillyTavern on another PC it can't, so there it asks first. What you delete in SillyTavern's own window is gone.) Deleting a character still asks.
  - **Typed but not sent:** the text stays with its chat. Open another one and come back, or restart: it is there again, and the list says **Draft**. (SillyTavern's switch **Restore User Input** decides whether it outlives a restart.)
  - **Renaming a card:** if its name is full of signs, brackets or slogans, a tidier one stands under SillyTavern's question: one click puts it in. A name Windows can't use for a file is said before. If SillyTavern can't rename the card's file (another program is using a chat, for example), only the name in the card changes: the chats stay where they are and the page isn't loaded anew.
  - The title bar has a switch between **SillyTavern's list** (default — sorting, the grid and selecting several) and **With chats** (recent chats, last words, pin, rename). Your choice is remembered. The **search** finds names, tags and creators, and Enter opens the first one. The **filter** shows only favorites, groups, a folder or a tag. **+** has new character, import from a file or a link, new group, a temporary chat, and the buttons extensions add.
  - The **pencil** opens SillyTavern's own form for the character beside the chat, with more room; the arrow with the name goes back. With SillyTavern's **Spoiler Free Mode**, a click on "Character details are hidden" shows them.
- **Start:** SillyTavern opens with the chat you had open last (switch: **Settings → SillyTavern+ → Open where I stopped**). Without one, the start page is the same list.
- **Icons of extensions** in SillyTavern's top bar, for example Character Library, stand in the strip below AI.
- **A page to read:** about 75 letters a line, in the middle of the window, also beside an open panel. **Settings → Chat Width** sets your own width: the slider starts at the width there is, and the chat follows while you move it. **Automatic** under it goes back to the page of 75 letters. "Today", "Yesterday" or the date stands where a new day starts; the time of a message shows when you hover it. Your own messages stand on a soft card. When a chat is longer than the AI can read at once, a line says **The AI remembers from here**.
- **Quotes keep their colour:** after a face like `>_<` SillyTavern takes the following text for a tag, and quotes in it lose their colour. With SillyTavern+ on they keep it. The message itself is not changed.
- **Header above the chat:** it hides by itself, so the chat has the whole height. Move the mouse near the **top edge** and it comes over the chat, without moving the text; on a touch screen tap the small line up there. The **pin** at its right end keeps it. It shows who you are chatting with, the chat's name if you gave it one, the preset and the model, and the search. A click on the character opens its card, a click on the chat's name all chats of that character, a click on the preset the preset library, a click on the model the list of models, with your saved connections at the top. Lists with more than 8 entries have a filter.
- **AI: the preset and its Quick settings.** **AI** in the strip, or the icon in front of the preset's name, opens SillyTavern's own panel with the tabs Presets, Connection and Formatting. Under the response length stand the **Quick settings**: what you change often in this preset. They are open while there is something in them, a click on the name folds them.
  - What the preset's maker marked, for example the response length or a theme; a change is written into the preset's prompt ([make your own by clicking](PRESET-SETTINGS.md), with an example preset). Versions of a prompt with a star stand here, too.
  - **Switches of prompts:** **+ Add** lists the values of the preset and all its prompts; tick what you want there. A right-click on a prompt in the list has it as well (**Show in Quick settings**), and ⋯ of a section gives the whole section one switch.
  - All of it belongs to the preset: **Not saved** appears above it, and **Save** keeps it. It comes along when you export or copy the preset, and with a new version of it. After importing one, a line offers **Use my settings from ...** when it can take over more.
  - A dot at the icon in the header means the same: something isn't saved.
- **The wheel always moves the chat:** when it gets stuck although there is more below, the app moves it.
- **The thoughts of the AI** open above a reply in an area of its own size and scroll inside, so a long chain of thought doesn't push the chat away. While the AI thinks the newest line stays in sight, unless you scroll up. Drag the lower edge to change the height (remembered), click it to see all.
- **Thinking format:** some presets tell the AI to write its thoughts between marks of their own, like `<cot>` instead of `<think>`. **AI → Thinking format** sets them for this preset alone. If a prompt of the preset names them, the panel says so and **Use it** is enough. **Try on the last reply** shows first what would be thoughts and what the reply. The format is saved in the preset and goes along when you share it; SillyTavern without the app ignores it. All other presets keep using what is set in Formatting, also when a connection profile changes that.
- **Default at a slider:** SillyTavern always sends its numbers, so even Top K 0 goes out as a 0. Click **Default** beside Temperature, Top P, Top K, Min P, Top A or one of the penalties, and that setting is left out of the request: the model's own value counts. Your number stays, grey, and is sent again when you click once more or move the slider. **All to Default** above the sliders does it for all of them, with **Undo**. It belongs to the preset, so save it as usual. SillyTavern without the app ignores it and sends the numbers.
- **Only settings the model uses:** sliders the chosen model doesn't take are hidden behind one line (**8 settings ... doesn't use are hidden. Show**) and aren't sent. If a number is more than the model takes, the slider says so, and also when only some providers of the model use it. With providers chosen at OpenRouter or NanoGPT, only theirs count (for that the app asks OpenRouter once per model, with nothing but the model's name). The app knows this from the model list of the service or from what the maker writes. If nothing is known about a model, everything stays as SillyTavern has it. If a service refuses a setting, the error offers **Leave it out for this model and try again**. That is remembered for this model only, and the line below the sliders takes it back.
- **Reasoning Effort with the model's levels:** SillyTavern's own list shows only the levels the model has, for example Low, High and Maximum for GLM 5.3, and what you choose is what the model gets. When you change to a model that doesn't have your level, the next one up is used, and your own comes back with the model that has it. Extra high and None are kept in the preset too; SillyTavern without the app uses the nearest one it has.
- **Extra parameters for a model:** some models need more than SillyTavern's own settings, for example whether GLM keeps its earlier thoughts. **AI → Connection → Extra parameters → New** makes a set for the model you use now. In **Fields** you pick from a list, in **As text** you write YAML as in SillyTavern's own window; if `"true"` or `"false"` stands in quotes, the app says so and puts it right with one click. The set comes by itself when you choose that model, by hand or with a connection profile, and goes with another one. Under **Used with** you can add more models, or the beginning of their names (`glm-`). **What is sent** shows the settings that would go out, without the chat. A connection profile with parameters of its own keeps those. What you type in SillyTavern's window isn't lost: the app offers to keep it for the model. If the service refuses a request, **Try without them** sends it once without. **Export** leaves the headers out, because they can hold keys.
- **Chats in the header:** click the chat's name. First the chats with this character, a branch or checkpoint below the chat it came from, then the last ones with others. Type to find one by its name or last message. At a chat: rename (**F2**) and delete (**Del**), with **Undo** above the text box. **New chat** stands beside the name. A chat you rename keeps its branches below it.
- **⋯ in the header:** the start of the chat, a message by its number, the checkpoints and branches of this chat, export, close. **Write as** gives this chat another persona; other chats keep theirs, and **The usual one again** takes it back.
- **Alt+X** goes to the chat before and back again, also to another character. A chat that was deleted is passed over.
- **Saved connections:** with saved connection profiles, a click on the model's name in the header shows the one in use first; a click on it lists them all. The list says which model, preset and extra parameters each one brings.
- **Lorebooks as a list:** each entry has a line with its switch, its whole name, its keywords and about how many tokens it takes. Blue is always there, green comes by keyword, purple by meaning. An entry without a title shows its keywords. A click opens it: title, when it comes, keywords, text, place, order and chance; **More for this entry** shows SillyTavern's own form with everything else, **‹ List** or Esc goes back. **Find** looks in titles, keywords and texts, the buttons below it show only what is on, what went out with the last reply, or what has no title. With **My order** entries can be dragged (or moved with Alt+↑ and Alt+↓). The keys are those of the other lists: Space, Enter, F2, Del, Ctrl+D, Ctrl+C, X and V (also into another lorebook); what is deleted can be undone. Click the name on top to choose another lorebook; the line below it says where this one is used: everywhere, with this character, in this chat or with you, and lets you change it. **Try** takes a sentence and shows which entries it would bring, and why the others stay away; nothing is sent. **⋯ → SillyTavern's own list** switches back.
- **A lorebook over the whole page:** with **⛶** in the panel's title (or dragged wide), the list stays on the left and the entry stands beside it; the arrow keys go through the entries. A click on a keyword changes it, Enter or a comma makes a new one.
- **Several entries at once:** Ctrl+click, Shift+click or Ctrl+A (without a keyboard: **⋯ → Choose several**). Then switch them on or off, change place, order or chance, duplicate, copy or move them to another lorebook, or delete them, each with **Undo**. **⋯ → Give titles to those without** makes titles from the first keyword and shows them before anything is written. When entries are moved, they leave the old lorebook only after the new one is safely on the disk.
- **Lorebooks** beside the chat: each entry shows its name in full, with place, order and chance below it. An entry without a title shows its keywords.
- **+ beside the text box:** SillyTavern's ☰ and wand menus in one place: **Write** (regenerate, continue, write for me), **Add** (file, author's note), **Chat** (new, manage). **Extensions** opens everything your extensions add, **More** the rarer entries (checkpoints, group, delete messages and so on). Both stay open or closed as you left them.
- **Messages:** under a message are edit, copy and **⋯**, and the arrows for other versions (on the last version the arrow becomes ↻: it writes a new one). The last message always shows them, the others when you hover. **⋯**, or a right-click on the message, lists everything else by name; the star beside an entry puts that button on every message. For the normal right-click menu hold **Shift**, or select text first. If you tick **Expand Message Actions** in SillyTavern's settings, all buttons stay visible. While you edit a message, **Confirm** and **Cancel** stand where the pencil was. **Delete** there takes a message away without a question, and **Undo** stands above the text box for ten seconds; when a last message has several versions, **Delete this swipe** takes only the one you see.
- **Quiet notices:** good news, like "Preset updated", is one small line above the text box that goes by itself. The same notice twice is one with ×2. When the AI service refuses, the notice says in plain words what is wrong and has the button that usually helps (**Open connection**, **Try again**, **Open presets**); its own text is behind **Details**.
- **Waiting for an answer:** "… is writing" stands at the end of the chat until the answer starts, and Send is Stop.
- **Text box:** **Connect an AI** stands there while nothing is connected. When the context is at least 85% full, a thin line appears above the box; click it for **What is sent**: the parts of the next prompt and their size (nothing is sent for that).
- **To the end:** when you scrolled up, a round arrow returns to the end of the chat.
- **What cannot work with it:** Moonlit Echoes, Guinevere UI, seeker mode, movable UI and visual novel mode change the page in ways the layout cannot follow. Custom CSS also turns the layout off by default, unless you switch on **Settings → SillyTavern+ → Keep this look with my own CSS**. When a conflict applies, the app says why once and leaves the page exactly as it is. The page is also reached from the window's menu (**SillyTavern+ settings**), when the layout can't be used. Panels you pinned in SillyTavern itself open one at a time here (use the pin in the panel's title); turn the layout off and your pins are back. The app's co-pilot panel on the right is unaffected.

SillyTavern+ also includes:

- **Search** (the magnifier in the header, **Ctrl+F** or **Ctrl+Shift+K**): one box for everything. Type a word, a name, or what you want in everyday words ("shorter replies" finds **Max reply tokens**), choose with the arrow keys, press Enter. It finds words in this chat and in all your other chats, characters, groups, presets, settings, lorebooks and the entries of those in use, and slash commands. The best of each kind comes first; Ctrl+F puts the words of this chat on top. Before you type it shows what you used last. A hit in a chat opens that chat at the word. A setting opens where it is and is highlighted. A command is only written into the message box, never sent. Small typing mistakes don't matter.
- **Right-click wheel** (off at first; **Settings → SillyTavern+ → Right-click wheel**): hold the right mouse button and a wheel of 4, 6 or 8 actions opens around the pointer; let go on one of them. A short right-click still opens the normal menu. **Edit** beside the switch changes the actions (search, words in the chat, presets, prompts, Focus, Ask mode, any panel, a certain preset, persona, connection or lorebook, a command), how long to hold, and the size.
- **Words in the chat:** choosing that line turns the box into a small bar. **Enter** or **↑** goes to the next older hit, **Shift+Enter** or **↓** to the next newer one; older messages are loaded by themselves. **Replace** (or **Ctrl+H** right away) puts another word in its place, this one or all of them, with **Undo**; a copy of the chat is kept first. Behind **⋯**: match case, whole word, regex, keep capitals, only the AI or only you, all swipes, hidden messages, and the **word list**: words the AI uses too often, to look for one by one or all at once. ⋯ stays lit while something in there is on.
- **The prompt list in the Presets panel (one list):** with SillyTavern+ on in Chat Completion, the finished prompt list sits directly inside SillyTavern's **Presets** panel (SillyTavern's own list stays hidden in the page so extensions keep working; turning SillyTavern+ off or switching to Text Completion brings it back untouched). One sticky toolbar holds **Find a prompt**, **On**, **Changed**, **+ Add** (new prompt, or one in the preset that isn't linked to the list), and **⋯** (**Choose several**, **Jump to…**, **Compact list**, **Fold/Unfold all sections**, **Graph**, **What is sent**, **What changed since saving**, **All regexes**, **All to their original**, **Undo/Redo**, **Export the preset…**). Beside the heading **Prompts** stands what all of them take together. Each row shows its switch, how it is sent, its full name, and its size (**—** when off). **How it is sent:** a gear is System, a person User, a robot Assistant, a pin is filled in by SillyTavern; click the icon to change it, also for several chosen prompts. **@4** behind a name: it stands in the chat, before the last 4 messages. **Not linked:** a prompt that is in the preset but not linked to the list is never sent. The end of the list says so (**2 prompts are not linked**); click it to **Link** or delete them. When an extension or SillyTavern makes one that isn't linked, a notice with **Link** comes up. Hovering a row, selecting it, or moving onto it with the keyboard reveals 4 icons (**versions**, **regexes**, **duplicate**, **⋯**; amber where present) and shortens the name only while they show. Clicking a row opens its text in the prompt editor; right-click or **⋯** opens one unified menu with **Edit**, **Enable/Disable**, **New version**, **Duplicate**, **Rename**, **Copy**, **Copy prompt as JSON**, **Paste**, **Up/Down**, **Move to…** (top, before the chat, after the chat, bottom), **Copy to another preset…**, **New section**, **Group into a section…**, **Show in Quick settings**, **Take out of the list**, and **Delete**. External changes from another preset or extensions (like `chat-toggle-groups`) show at once; extension-locked rows disable their switch and forward clicks to the hidden toggle.
- **The prompt editor (only the text opens):** click a row in the prompt list (or **Edit** in its menu). There is no second list: the text opens beside the **Presets** panel, and the chat moves over so that nothing of it is covered (when the window is wide enough for both). With the panel pinned on the right, the text stands on its left. Clicking another prompt switches the text at once, and the arrow keys move through the list while the text follows (**Enter** moves into the text, **Esc** steps back to the list and then closes the pane). What you type is in the preset at once, and **Save** (**Ctrl+S**) keeps it. The header holds the preset name, **Text | Graph | What is sent**, the size, **Save**, **⋯**, **⛶** (as wide as it gets, the list stays), and **✕**. Drag the edge towards the chat to change its width (double-click resets it; the width is remembered). On narrow windows (under 900 px, or when little room is left for the pane) it opens over the chat; the strip on the left can still be reached. **Undo** (**Ctrl+Z**) goes back one step at a time, also over the switches in the list and over **Quick settings**. When something else changed the preset in between (an extension, SillyTavern itself), that stays and Undo starts anew. Who says a prompt and where it stands are buttons under its name; **More** has the rare choices. For fixed-width letters or a larger text click **⋯** beside the name.
- **Prompts that don't go together:** two prompts for the same thing, for example short and long replies, should not both be on. Right-click one → **Not together with…** and tick the others, or choose several (Ctrl+click) → **Only one of these at a time**. When you switch on the second one, a small question names the other: **Switch over**, **Keep both on** or **Cancel**. **Always switch over** does it without a question from then on (the same tick is at the end of **Not together with…**). If two of them are on all the same, for example because an extension switched them, both have an orange sign: click it. The Quick settings and the graph ask as well. Many presets made for NemoPresetExt have such rules in their texts (`@mutual-exclusive-group`, `@exclusive-with`): they work here without that extension. When two prompts only look alike, or set the same variable, nothing stops you: a notice says so once. After **Duplicate**, **Only one at a time** is one click away. It is all kept in the preset (**Save**), also when you share it, copy the prompts to another preset or update to a new version. The texts are never changed.
- **Versions of a prompt:** change a prompt to your taste and keep the original, without a longer list. Right-click the prompt (or click **⋯** on its row) → **New version**. A small branch on the row, for example **2/3**, shows that there are others and which one is used: click it, point at one to see its text, click it to use it. **⋯** beside one renames it, deletes it, or makes it its own prompt. Above the text you can go through them with the arrows or **Alt+←** and **Alt+→**, and change the name. Only the one you see is sent. The prompt keeps its place and its switch whichever one you use; settings in the text belong to the version. They are kept in the preset (**Save**), so they come along when you share it (**Export** has a tick for them) or copy the prompt to another preset, and without this app the preset works with the one you chose. The same branch and menu are in SillyTavern's own prompt list. The **star** above the text puts the versions into the Quick settings, so you can switch them while you chat. **⋯ → All to their original** in the head of the window shows every prompt as it was, to compare; **Back to mine** (also in the small panel) brings yours back.
- **A regex for one version only:** the regexes of a prompt are for all its versions. To give one version its own look, open the regex at the prompt and choose **Only "…"** instead of **All versions**: this version gets a copy you can change, the others keep the old one. (The choice is there when the regex goes with this prompt alone; **Edit → Attached to** makes it so.) When you use another version, its regexes go on and those of the others off. One that old messages still need, because no other handles its format, stays on.
- **Read the regexes:** click "9 regexes" at a prompt. Each line says what the regex finds and what becomes of it, for example `<status> … </status> → folded`. **Show texts** shows the full texts below each. Drag the line under them for more room.
- **Thoughts:** a prompt that tells the AI how to write its thoughts, for example in `<cot>`, says so above its text. **Keep them apart** takes them out of the reply from then on.
- **Several prompts into one:** a preset with "Style: Short", "Style: Long" and "Style: Dark" needs only one row. Choose them (**Ctrl+Click**), right-click → **Make one with versions**. The one that was on is used, the others wait behind its branch, each with its own attached regexes. If more than one was on, a line tells you which is sent now. **Undo** takes it back, and **⋯ → Make it its own prompt** takes a single one out again later. It isn't possible for entries SillyTavern fills in, for two prompts SillyTavern needs, or when a setting of the preset switches between them; a line says why. When you update the preset, its maker's new texts still go into the right versions.
- **The keys you know from Windows** work in the list of prompts: **F2** renames in the row, **Delete** deletes (with **Undo**), **Ctrl+D** duplicates, **Ctrl+A** chooses all, **Shift** with the arrows, **Home** or **End** chooses several, **Space** switches on or off, **Enter** goes into the text and **Esc** comes back, letters go to a name, **Shift+F10** opens the right-click menu, which shows the keys in grey. Hold **Ctrl** while you drag to leave a copy.
- **Copy prompts** with **Ctrl+C** and paste them with **Ctrl+V**, in the same preset or in another one: settings, versions and regexes come along. In a text editor you get the names and texts. Text you copied somewhere else becomes a new prompt. Regexes only come from this SillyTavern: a website can't slip one in through the clipboard.
- **As it came:** the app remembers each preset as its maker made it: when you import it, or when you first use it with this version. In the menu of a prompt you changed (right-click, or **⋯**) point at **As it came** to see the maker's text, and click it to have it back. What you had stays as a version. If the app didn't see the import, it is called **As first seen here**.
- **Regexes of a preset** (they find a format in the replies, like `<status>`, and show it another way or leave it out of what the AI gets): a prompt whose format they handle has one line, for example **2 regexes**. Click it to see them, with a switch each. **⋯ → All regexes** shows all of the preset in the order they run: drag, find, switch, delete. A regex that isn't attached never changes when you move, switch off or delete a prompt, so old messages keep their look. If you rename a tag in a prompt and a regex still looks for the old one, a line tells you. **Sort like the prompts** compares first and asks if a message would look different. Copying a prompt to another preset takes its regexes along (there is a tick for it). Which prompt a regex goes with is worked out from the tags and words both have, so now and then one is missing or too many. Make your own with **+ Regex** (next point).
- **Quick Regex, without knowing regex:** click **+ Regex** at a prompt that tells the AI to write a format (or **⋯ → Quick Regex** at any prompt). It finds the format in the text, like `<status>`. If it doesn't, type it the way it looks: `<status>`, `[Weather: …]`, `(Mood: …)`; … stands for anything. Then answer two questions. **Chat Display:** unchanged, hidden, folded or in a box. **Outgoing Prompt** (what the AI gets back): kept, only the last few, or removed (that saves tokens). You see the last reply that has it, before and after; you can also type a text of your own there. **Find Regex** shows the regular expression it makes. **Add** attaches it to the prompt. Nothing in your messages is changed, so Undo or deleting it brings the old look back.
- **The full editor:** **Full editor** at the top of Quick Regex goes on with every field; with nothing chosen it starts an empty regex, and so does **⋯ → New regex**. For one you have: open it in **All regexes**, or click **Edit** at the prompt. The fields have the names and numbers of SillyTavern's own regex editor (Script Name, Find Regex, Replace With, Affects, Ephemerality; behind **More** Trim Out, Min Depth, Max Depth, Macros in Find Regex, Run On Edit), and the **?** beside each says what it does. **More** is open by itself when something in it is set. A field counts when you leave it. A line tells you when a pattern is broken, takes too long, isn't in the last replies, takes almost all of a reply, or when another regex is faster; **Show it** opens that one. Only with neither **Alter Chat Display** nor **Alter Outgoing Prompt** ticked are saved messages changed.
- **A new version of a preset you changed:** import it (⋯ → **Import…** in the window of presets, or drop the file there) and choose **Update**. When the name differs only in its number, that is chosen for you. A line says what changes and how much of yours stays: your texts, prompts, regexes, switches, order and settings. Where both of you changed the same text, yours is used and the new one waits behind the small branch. **Details** shows every change with both texts, and lets you decide otherwise. Folder, star, note, picture, sections, graph and SillyTavern's connection profiles follow the new name. **Undo** takes it back at once, **Back to …** in the menu of the preset later (one step, and you can go forward again). After SillyTavern's own import a notice and the Quick settings offer the same. Two versions that are both there: **Update from another preset…** in the menu. If the app didn't see how the preset came, it says so; with the maker's old file at hand (**I still have the old file**) it is exact again.
- **Your regexes and a new version of the preset:** what you made or changed yourself comes along, attached to the same prompts. Under the same name that happens by itself and a notice says so; under a new name, update the preset with it (above). If the maker changed the same regex, theirs stays and you are told. Regexes you deleted and your own order don't come along. The app knows what is yours from the moment a preset is imported or first used with this version; what you changed before that counts as the preset's own.
- **Attach a regex to its prompt:** click **Attach** beside "2 regexes". From then on they belong to the prompt (a small chain shows it). Move the prompt and they move along; if messages would look different they stay, and **Move anyway** is one click away. Delete the prompt and they are deleted too, with **Undo** and **Keep regexes** in the notice. A duplicate shares them, a copy in another preset brings them along. Switching the prompt off changes nothing. In **All regexes**, open one to choose what it is **attached to** (any regex, any prompt), or use **⋯ → Attach to their prompts** for all that fit exactly one: you see the list first. It is saved in the preset, so it is still there when you share it. A regex that fits several prompts is attached to all of them: it stays when one moves and is deleted with the last. This works in the prompt editor, in the list and the graph; in SillyTavern's own prompt list regexes stay as they are.
  - **Move:** drag a row, or **Alt+↑** / **Alt+↓**. **Ctrl+Z** takes back what you did, one step at a time, **Ctrl+Y** does it again.
  - **Several at once:** **Ctrl+Click**, or **Shift+Click** for a range. Then switch them on or off, make a **section**, copy them to another preset, take them out or delete them.
  - **Who says it and where:** the line under the name. A click opens it: System, User or Assistant (the names SillyTavern sends), in this order or inside the chat at a depth, and for which kinds of replies.
  - **+** adds a new prompt or one that is in the preset but not in the list. Deleting has **Undo**.
  - **Behind ⋯:** what changed since the preset was saved, sections, and in the graph its extra tools.
  - **What is sent:** the next prompt as the AI would get it, with macros filled in, part by part. Nothing is sent for that. With Gemini or Claude a line says which names SillyTavern changes for them. Drag a prompt to where it should stand, or move it with `Alt+↑` and `Alt+↓`; the app sets SillyTavern's Depth and Order for you. At one spot in the chat SillyTavern sorts by who says it, not by your list: a small sign in the list and a line in **What is sent** tell you, and **Send in my order** puts it right.
  - **Lorebook entries:** an entry says between which others it stands. **Arrange …** shows all entries that go to the same place, from every lorebook in use, to drag.
  - **Graph:** three fixed columns so nothing overlaps or drifts: **Comes from** on the left (Character, You/persona, Lorebooks, Chat, and Variables), your **prompts in send order** in the middle across three stages (*Before the chat*, *The chat* with *Put into the chat*, and *After the chat*), and **What is chosen** plus any **Problems** on the right. Lines show only for the prompt or source you hover over or click; turn on **Show all lines** to see every connection. A prompt is dragged above or below another one (Alt+↑/↓ too), or onto the title of a section; a double-click renames a section. **+ Prompt** also brings back prompts that are in the preset but not in the list. Typing is saved at once, and **Undo** takes it back in one step. Prompts that are off fold into one line (`+ N prompts that are off`). Sections appear as boxes you drag by their title to move all their prompts together in the send order. Search filters quickly, variables can be wired by drag, **Duplicate** copies a prompt, **Dry run** previews what is sent without calling the AI, and problems offer one-click repairs with Undo (such as moving a variable setter above a reader, adding an unused Scenario slot, or turning off a duplicate). Click empty space in the middle column to clear the selection.
- **SillyTavern's own prompt list** stays as it is, with a filter and **Edit** above it. Behind **⋯** there are checkboxes, a compact list, sections and jumping. A right-click on a prompt has everything for that one. Sections and the graph's layout are kept by the app and never change the preset's file.
- **Macros, explained where you write:** **{{ }} Macros** above the text of a prompt, and at the top of the large editor, opens a short guide: names, chance, values that are remembered, text that is only sent sometimes, and the **Quick settings** of a preset. Each example says what the AI gets, and **Insert** puts it where your cursor is (`Ctrl+Z` takes it back; the two lines of a Quick setting go to the top of the prompt). **All** has every macro SillyTavern and your extensions have, with a search. With the cursor inside a macro the guide opens at that one.
- **The large editor:** SillyTavern's **⛶** at a text field (character card, lorebook entry, persona, author's note and others) opens it. Fields without a ⛶ get one. Macros, tags and Markdown are in color, `{{` suggests macros, and what can't work is underlined. **Ctrl+F** finds and replaces. What you type is in the field at once; **Put the old text back** is behind **⋯**.
- **Only the settings you need:** SillyTavern has two kinds of connection, Chat Completion and Text Completion, each with settings, presets and templates of its own. SillyTavern+ shows those of the kind you are connected with and follows when you connect to the other.
- **The settings of SillyTavern+** are a tab in SillyTavern's **Settings** (also in the window's menu and from **Settings** on Home): names beside the icons, start in Focus, open where I stopped, the right-click wheel, your own CSS, the word list, the keys, the tutorial, and **Reset**, which puts this page and the panels back as on the first day. Chats, characters and presets stay.
- **Keys:** **Ctrl+/** shows the list of all keys.
- **Switched something off in an older version?** It stays off. The page SillyTavern+ says what it is and switches it on again with one click.

### Profiles

A profile is a name for a SillyTavern folder ("Main", "Testing staging", "SillyTavern 1.18.0"…). Each folder has its own chats, characters and settings. The app runs one profile at a time; pick it from the **profile list at the top of the launcher**, the **Profiles** page, the tray icon's menu or the SillyTavern window's menu (**Switch profile**).

- **Switching** while the server runs stops it, starts it on the new folder and reloads open SillyTavern tabs (the app asks first when a SillyTavern window is open).
- **Add profile** picks a folder (the SillyTavern folder or one that contains it). **Find on this PC** adds a profile for every SillyTavern the app finds. Editing a profile changes its name or folder.
- **Open next to it** runs another profile at the same time on its own port, as a tab.
- **SillyTavern on another computer** (card below the profiles): **Add** a name and its address (like `http://192.168.1.25:8000`), and its user name and password if it asks for one (SillyTavern's basic auth). **Test** says whether it answers, is SillyTavern, or wants a login. **Open** shows it as a tab in the SillyTavern window (also in the window's **▾** menu and the tray menu). Each one has its own browser session, so a login on SillyTavern's own login page stays too. The password is saved encrypted with Windows' own protection. A plain `http://` address outside your home network (not a home, `.local` or Tailscale address) is marked **not encrypted**, and the app warns before opening it. These aren't folders, so the SillyTavern on this PC keeps running as it is; updates, backups and migrating happen on that computer.
- **Removing** a profile never deletes its folder. The profile in use can't be removed.
- Your existing setup becomes your first profile automatically, and every folder the app uses gets one.

**Download SillyTavern** (Profiles page, or **Install SillyTavern** on the welcome screen) gets another SillyTavern into a new folder and makes a profile for it:

| Version | What you get |
|---|---|
| **Latest release** (recommended, on top) | The stable version. Gets updates like any install. |
| **Staging** | The newest changes, updated almost daily. Can break. |
| **A specific version** (1.12.0 and newer, newest first, with release dates and notes) | Exactly that version, kept as it is: Home shows **Fixed version** and Update does nothing. Switch it to release or staging under **Settings → Start & updates → SillyTavern channel** to get updates again. |

You choose the parent folder, the folder name and the profile name; the dialog shows where it goes and the free space there (about 600 MB is needed). Tick **Use it right away** to switch to it when it's done. Downloads take well under a minute on a fast connection (they skip old file versions), and **Cancel** removes the unfinished folder. Versions older than 1.13.2 ignore some of this app's settings: phone access doesn't work and a browser tab may open when the server starts.

**Older versions come with a warning.** In the version list, every version that newer releases fixed security problems after is marked **⚠ missing security fixes**. Picking an older version shows how many releases came since, lists the security fixes it doesn't have (taken from SillyTavern's release notes, e.g. "Fixed path traversal vulnerability in several server endpoints"), and gives advice: use it only when you need it, keep phone access off, only install extensions you trust, and don't open data from a newer SillyTavern with it. **Download** only unlocks after ticking **I understand**. Profiles that are behind show the same warning tag, and phone access warns (on Home and in the console) when it would expose an older SillyTavern to your network.

### Migrate data

Copy your things from one SillyTavern into another: from an old install into a fresh download, between a test copy and your main one, or between SillyTavern users. Open **Migrate data** in the sidebar (or the ⇄ button of a profile, or **Copy my data into it…** after a download).

1. **From and to.** Pick the source (any profile, or another SillyTavern folder) and the target (the profile in use by default). When SillyTavern has several users, pick the user on each side. **⇄** swaps them. The app warns when the source is a newer SillyTavern than the target.
2. **Look at what's there.** Both folders are compared file by file (about two seconds for 11,000 files). Nothing is changed yet.
3. **What to copy.**
   - **Simple:** tick categories: Characters (with their sprites), Chats, Groups and group chats, Lorebooks, Presets (all kinds), Persona avatars, Quick Replies, UI themes and layouts, Backgrounds, Extensions (per user and for all users), Images and files, Extension data. Off by default: Vector storage, SillyTavern's own backups, Settings, API keys, Usage stats. Each category shows how many items, their size, and how many are new, different or already there.
   - **Advanced:** every single item (each character, chat folder, preset, extension…) with its own checkbox. Search, filter by **New / Different / Already there**, and tick or untick whole categories. Anything not ticked is left out. Picking a character also picks its chats (can be turned off).
   - Quick picks: **Recommended**, **Everything**, **Only what's new**, **Nothing**. The app remembers which categories you picked last time.
   - **Warnings** where something wouldn't work: chats whose character won't be in the target, groups that need characters you aren't copying, and what Settings and API keys replace.
4. **Copy now.** The bar at the bottom always says what will happen ("Copies 1,234 files (2.3 GB), replacing 3…") and checks the free space. For files that exist in both places with different contents, choose **Keep the newer one** (default), **Keep the target's** or **Always take the source's**. Identical files are skipped. Progress is shown, and **Stop** stops cleanly; copying again continues where it stopped.

**Safe by design:** the source is only read. The target's server is stopped while copying (and started again afterwards). Every file that gets replaced is kept first, so **Undo** (right after copying, or later under **Earlier migrations into this folder**) removes what was added and puts back what was replaced, with its original date. A backup zip of the whole target is optional.

### What changed

The app keeps track of what changes in each SillyTavern folder:

- **Before updating:** when Home says an update is available, **What's in it?** shows the release notes of every new version and the list of changes (commits) waiting, with **Update now** right there.
- **After an update**, a **release/staging switch** or a **download**, Home shows a **What's new** card: open it for the release notes of every version in between (with a **security fixes** badge where they apply) and every change, or dismiss it.
- **Changes made outside the app** (a `git pull` by hand, SillyTavern's own updater, going back to an older version) are noticed on the next launch or profile switch and shown the same way.
- **History:** Home's **History** link, or the clock button on the Profiles page, lists every update, download and switch of that folder with its details.

The history lives in `st-history.json` in the app's data folder; release notes come from SillyTavern's GitHub releases (remembered for an hour).

### The SillyTavern window

| To | Do this |
|---|---|
| Go full screen | **F11**. Move the mouse to the top edge to show the bar. |
| Open and close the console | **Ctrl+`**, or `>_` in the top bar |
| In the console: previous and next request to the AI, very top, newest line | **Ctrl+↑**, **Ctrl+↓**, **Ctrl+Home**, **Ctrl+End** |
| Back to the launcher | **Ctrl+Shift+`**, or the logo at the left of the top bar. The same keys lead back |
| Keep it above or behind other apps | Right-click the top bar → **Always on top** or **Stay in background** (back with **Normal window**) |
| Open a tab | **+** or **Ctrl+T** |
| Switch tabs | **Ctrl+Tab**, **Ctrl+PgUp** / **Ctrl+PgDn**, or **Ctrl+1**…**Ctrl+9** |
| Reorder tabs | Drag a tab along the bar, or **Ctrl+Shift+PgUp** / **Ctrl+Shift+PgDn** |
| Give a tab its own window | Drag it down out of the bar, or right-click it → **Move to new window**. Drag it onto another SillyTavern window's tabs to move it there. The page moves as it is, nothing reloads |
| Close a tab | **×**, middle-click, or **Ctrl+W** (never closes the last tab) |
| Reload | **F5** or **Ctrl+R** |
| The last chat, and back | **Alt+X** |
| Search everything | **Ctrl+F**, or the magnifier in the header. **Ctrl+Shift+K** does the same with names first (**Ctrl+K** stays "code" in SillyTavern's text box) |
| Replace words in the chat | **Ctrl+H** (in the prompt editor, **Ctrl+F** and **Ctrl+H** search and replace there) |
| Versions of a prompt (in the prompt editor) | **Alt+←** and **Alt+→** |
| Rename, delete, duplicate in a list (prompts, regexes, presets; chats: rename and delete) | **F2**, **Delete**, **Ctrl+D** |
| Copy, cut and paste prompts, also into another preset | **Ctrl+C**, **Ctrl+X**, **Ctrl+V** |
| Go through a list | **↑ ↓**, **Home**, **End**, **Page Up**, **Page Down**, or type the first letters of a name |
| SillyTavern+ Shortcuts & Gestures reference | **Ctrl+/**, or **Settings → SillyTavern+** |
| Ask mode (explain any control) | **Shift+F1** or the magnifier-with-question-mark button in the top bar |

**Right-click** on a SillyTavern page for a menu like a browser's: on text boxes cut, copy, paste, **paste as plain text** and select all, with spelling suggestions and **Add to dictionary** on an underlined word; on selected text copy and **search the web** (Google, DuckDuckGo or Bing, in Settings); on links **open in a new tab**, open in your browser or copy; on images **open in a new tab**, **save**, **copy** the image or its address. Desktop extensions can add their own entries. (Pages that draw their own right-click menu keep it.)

**Ask mode:** click the magnifier-with-question-mark button in the top bar (or press **Shift+F1**, or tick **Ask mode** in the window menu) to explain controls instead of using them. Hover frames a control and says its name; a click opens a short explanation with **More in the documentation**, and does nothing else. Controls not in the map show their own tooltip and label, the heading they stand under, their extension and **Search the documentation**; extension frames are explained as a whole. **Ask the co-pilot** appears when the co-pilot add-on is on and puts the question in its panel without sending it. **Tab** and **Enter** go through controls and explain them; **Escape** or the button ends Ask mode. It also works on the SillyTavern+ strip and the top bar's own buttons.

**The tour:** the first time SillyTavern opens (after its own welcome screen), one question asks whether you are new to it. **Yes, show me around** takes about a minute, 4 steps: connect an AI, choose a character, write, find everything else. **No, I know my way** goes straight to it. It never sends anything to an AI, works with SillyTavern+ on or off, and remembers where you stopped. Later: **Show the tutorial** in the window's menu or in the launcher's Settings. Who had SillyTavern+ on before version 1.9.2 sees one small card once, **Things moved**, with the new places.

Links to other websites open in your normal browser. Pages that SillyTavern or an extension opens (Character Library, for example) become tabs; turn that off in Settings if you prefer separate windows.

### Several SillyTavern at once

Click **▾** next to **+**:

| Choice | What you get |
|---|---|
| **Another tab of this SillyTavern** | One more page of the same SillyTavern |
| **Read-only copy** | Everything visible, but **nothing is saved and nothing is sent**: browse or compare presets safely |
| **This SillyTavern on another port** | A second server on the same folder (the app warns you: both share the same data) |
| **Other installs** | Your other profiles (by name), then any other SillyTavern found on your PC, each with its own data |

Each tab shows which one it is (`:8000`, `read-only :8000`, `1.13.2 :8002`…). Extra servers stop when their last tab closes.

### On your phone or tablet

1. Turn on **Settings → Phone & remote → Use SillyTavern from your phone**. Setting a password is optional but recommended; this app signs in by itself.
2. **Home** shows the address (like `http://192.168.1.25:8000/`) and a QR code. Scan it, or type the address, on a phone or tablet on the same Wi-Fi.
3. The first time, Windows may ask whether Node.js may use the network. Choose **Allow**.

Only devices on your own home network can connect. Your `config.yaml` is never changed: the app passes these settings to SillyTavern only while the switch is on, and turning it off closes the door again.

### Away from home

**Settings → Phone & remote → Away from home** has two ways to reach SillyTavern from outside your home network:

- **Remote link:** click **Start remote link** and Home shows a temporary `https://….trycloudflare.com` address with a QR code, made by Cloudflare's free "quick tunnel" (the app downloads `cloudflared` from Cloudflare's GitHub release and checks it against the published SHA256). It works over mobile data or from another house. It only starts with the phone-access password set, since anyone who gets the address reaches the login; the address changes every time, and the link stops with the server or with **Stop**.
- **Tailscale:** a private network between your own devices. With Tailscale on this PC and your phone (same account) and phone access on, Home also lists the Tailscale addresses and the app lets them through SillyTavern's whitelist. **Install Tailscale** installs it with winget.

### SillyTavern server options

**Settings → Server → Advanced: config.yaml options** sets a few things SillyTavern normally reads from `config.yaml`: loading characters lazily (faster with many characters), user accounts, the discreet login page, server plugins, SillyTavern's own extension auto-update, thumbnails, and a proxy for AI services. Each stays **As in config.yaml** (the current value is shown) until you pick **On** or **Off**; the app passes the choice to the server as an environment variable when it starts and never edits `config.yaml`. The **config.yaml** button opens the file for anything else.

**HTTPS** serves SillyTavern with a certificate the app makes for this PC's addresses (in the app's data folder, renewed before it runs out). This app's window trusts it; phones and other browsers warn once that they don't know it, which is normal for a self-made certificate.

### Start with SillyTavern

**Settings → Start & updates → Start with SillyTavern → Add program…** picks an `.exe`, `.bat`, `.cmd`, `.ps1` or shortcut to start whenever the server starts, with optional arguments. Ticked **Stop it with SillyTavern**, it is closed (with everything it started) when the server stops or the app quits.

### AI apps

The **AI apps** page runs a model on this PC instead of an online service. Its tabs are **Text**, **Pictures**, **Voices** and **Helper tools**.

**Text:**

| App | What it is | In SillyTavern |
|---|---|---|
| **KoboldCpp** | One program for GGUF models, with its own chat page. The easiest start. | Text Completion → KoboldCpp, `http://127.0.0.1:5001/` |
| **llama.cpp** | The engine behind most local AI apps, as a small server with a chat page. | Text Completion → llama.cpp, `http://127.0.0.1:8080/` |
| **Text generation web UI** | Oobabooga's UI with many settings; the app installs its portable build. | Text Completion → Text Generation WebUI (ooba), `http://127.0.0.1:5000/` |
| **TabbyAPI** | A fast server for EXL3/EXL2 models, NVIDIA only (about 4 GB to install). | Text Completion → TabbyAPI, `http://127.0.0.1:5005/` + the API key it shows |

**Install** downloads the build for your graphics card (CUDA for NVIDIA, Vulkan for AMD and Intel, else the processor) from the project's GitHub release and checks it against the SHA256 GitHub publishes. TabbyAPI gets its own Python through [uv](https://github.com/astral-sh/uv) (no Miniconda). Then **Start**, **Open its page** (as a tab in the SillyTavern window), **Stop**, **Update** (keeps the web UI's `user_data`), the folder, and **Remove** (to the Recycle Bin; models stay). **Settings** per app: the model, context size, GPU layers, ports and extra command-line options. **Start with SillyTavern** starts an app with the server; every app stops when this app quits. Each app's output is in its **Log**, and the card shows what to choose and paste in SillyTavern's API Connections.

**Pictures and voices:**

| App | What it is | In SillyTavern |
|---|---|---|
| **ComfyUI** | The most flexible picture app (workflows of connected boxes), with ComfyUI-Manager. | Image Generation → ComfyUI, `http://127.0.0.1:8188` |
| **Forge Neo** | The maintained successor of Forge and AUTOMATIC1111, with newer models (Flux, Qwen-Image, Wan). NVIDIA only. | Image Generation → Stable Diffusion Web UI (AUTOMATIC1111), `http://127.0.0.1:7863` |
| **Forge** | AUTOMATIC1111 made faster and lighter on memory (no longer updated). | Image Generation → Stable Diffusion Web UI (AUTOMATIC1111), `http://127.0.0.1:7862` |
| **Stable Diffusion web UI (AUTOMATIC1111)** | The original web UI (no longer updated). | Image Generation → Stable Diffusion Web UI (AUTOMATIC1111), `http://127.0.0.1:7861` |
| **Fooocus** | Pictures from a prompt with almost no settings. NVIDIA only. | — (its own page) |
| **InvokeAI** | A polished studio with canvas, layers and a model manager. | — (its own page) |
| **SwarmUI** | A friendly page with ComfyUI underneath; installs its back end on first start. | — (its own page) |
| **AllTalk TTS v2** | Voices for replies: Piper, XTTS, VITS, F5-TTS, voice cloning, RVC voices. | TTS → AllTalk, `http://127.0.0.1:7851` |
| **XTTSv2 API server** | Coqui's XTTS v2 voice model (voice cloning, 17 languages). Asks you to accept the model's non-commercial license before its first start. | TTS → XTTSv2, `http://127.0.0.1:8020` |

The Python apps are set up the way their own instructions do it, with [uv](https://github.com/astral-sh/uv) instead of Miniconda: a git clone (or, for InvokeAI, its package from PyPI), its own Python environment in the app's folder, and PyTorch for your graphics card. AUTOMATIC1111 and Forge install their packages with their own `launch.py`; AUTOMATIC1111 gets the copy of Stability AI's removed repository that its own developers point to. SwarmUI is built with the .NET 8 SDK, which goes into the apps folder (checked against Microsoft's SHA512; no installer, no admin rights). An install that stops half way (closed app, lost connection) shows **Finish installing** and continues where it stopped.

**Picture models:** one folder (`image-models` in the apps folder, with `checkpoints`, `loras`, `vae`, `embeddings` and `upscale_models`) that ComfyUI, Forge Neo, Forge, AUTOMATIC1111 and Fooocus all read; InvokeAI can scan it from its Model Manager. **Suggested for this PC** lists SD 1.5 and SDXL checkpoints (general, photo and anime) marked for your graphics memory; **From a link** takes a Hugging Face file link or a Civitai model page, finds the file and its kind, and downloads it checked against the SHA256 that Hugging Face or Civitai publishes. A **Civitai API key** (for models that need a sign-in) is stored encrypted with Windows' data protection and never shown again.

**Helper tools** shows whether FFmpeg, 7-Zip, the NVIDIA CUDA Toolkit and Visual Studio's C++ Build Tools are installed and installs them with winget. None of them is needed for the apps on the page; some add-ons and custom nodes use them.

Apps go to an `ai-apps` folder next to your SillyTavern folder (**Change…** picks another one, for example a big second drive). Apps that SillyTavern-Launcher's `Launcher.bat` installed (in `text-completion\`, `image-generation\` and `voice-generation\`) are found and started where they are, with Launcher.bat's Miniconda environments; update those Python apps in Launcher.bat.

**Models:** one folder of GGUF models for KoboldCpp, llama.cpp and the web UI. **Suggested for this PC** lists well-known models (small to 24B, several made for roleplay) marked *fits*, *slow* or *too large* for your graphics memory; **Download** picks the best size of it for your card, **Choose file…** lists every file with its size. **Find on Hugging Face** searches all GGUF models. Downloads are checked against Hugging Face's SHA256, can be stopped, and continue where they stopped. TabbyAPI's card downloads EXL3/EXL2 models by name and lets you pick the size (bits per weight).

### What can my PC run? and troubleshooting

**Tools → What can my PC run?** lists your graphics cards and their own memory, and for model sizes from 3B to 70B (GGUF, about 8K of context) whether they fit on the card, run slowly partly on the processor, or are too large. Below 4 GB it suggests an online service instead.

**Tools → Troubleshooting:**
- **Port:** which program uses SillyTavern's port, and **Use port … instead** with a free one. The health check also warns about a taken port, a VPN that may block connections, and an update that stopped halfway.
- **Repair SillyTavern's files:** for "local changes" or a merge that stopped halfway. Changed files and own commits are kept on a `desktop-backup-…` branch, then the files are reset to the official version of the branch. The data folder is never touched.
- **Clear npm's cache**, **SillyTavern's welcome tour** (show it again, per user, with the server stopped and a copy of the old settings kept), **Copy system report** (versions, settings and this PC's details; no passwords, your user folder as `%USERPROFILE%`), and links to report a problem.

To remove a SillyTavern you no longer need, open its profile's edit form (Profiles → pencil) and click **Remove this SillyTavern from the PC…**: the folder goes to the Recycle Bin, optionally after a backup zip of its data to a folder you choose. The SillyTavern in use can't be removed.

### Add-ons

| Kind | Where it goes |
|---|---|
| **SillyTavern extensions** | **Extensions → Find extensions** in the launcher, or SillyTavern's own Extensions menu, as usual. The launcher rates, updates and undoes them (see below). |
| **Server plugins** | SillyTavern's `plugins` folder, as usual (needs `enableServerPlugins: true` in `config.yaml`) |
| **Userscripts** (`.user.js`) | **Extensions → Userscripts → Open folder**, then restart the app. Replaces Tampermonkey. |
| **Chrome extensions** | From the Chrome Web Store, such as spelling and grammar checkers: **Extensions → Chrome → Open Chrome Web Store** (or the window's **▾** menu), then **Add to Chrome**. They work in your SillyTavern pages, their buttons sit in the top bar ([details](#chrome-extensions)). |
| **Desktop extensions** | Extensions for this app: right-click and menu entries, features in SillyTavern pages, their own settings panel. Install them from **Extensions → Desktop add-ons → Get add-ons** (each download is checked against its published SHA256; updates keep their settings), or add your own. They stay off until you turn them on. |

#### Writing helper

An add-on made with this app's extension system: install it from **Extensions → Desktop add-ons → Get add-ons**, then turn it on. It downloads its English word lists once (about 1 MB, checked against their SHA256) and builds its dictionary in about two seconds.

- **Suggestions** above SillyTavern's text box while you type: endings of the word, the word that usually comes next, or corrections (✎). **Tab** / **Alt+1** takes the first, **Alt+2** / **Alt+3** the others, **Esc** hides them.
- **Autocorrect** when you finish a word, only when it's clear: "teh" → "the", "dont" → "don't", "i" → "I", "alot" → "a lot". **Backspace right after** undoes it. Macros, links, code and names are left alone.
- **Dictionary:** about 165,000 English words plus an adult pack (can be turned off) and a roleplay pack; your characters', personas' and groups' names and lorebook keywords count as words. Right-click a word → **Add to dictionary** (adds "word" and "Word"), **Add only "Name"**, **Ignore**. Search, import and export your words in its panel.
- **Learns** from what you send, and if you ask, from your own messages in saved chats. Only on this PC.
- Prefer Windows' own suggestions? Switch it to **Windows** in its panel.

Details: [addons/writing-helper](../addons/writing-helper/README.md).

#### Co-pilot

An assistant in a side panel of the SillyTavern window that helps with presets, cards, personas, lorebooks and chats: install it from **Extensions → Desktop add-ons → Get add-ons**, turn it on, then click the Add-ons button in the window's top bar or left bar (with several add-ons on, it shows a menu with amber counts and **Turn add-ons on or off…**).

### Screen capture & notes (F8)

Press **F8** anywhere in the app (SillyTavern, side panels, dialogs, or the launcher). The window freezes.

- **Choose:** move the mouse over a part and click to take exactly that (the wheel takes what is around it), or drag over an area. **Enter** takes the whole window, **Esc** cancels. **+ area** adds more areas to the same picture or note.
- **Draw:** **Pen**, **Arrow**, **Box**, **Number**, **Text** and **Hide**, in five colours. With **Move** you take something you drew: move it, pull its corners, change its colour, or press `Delete`. A double-click changes a text. `Shift` makes arrows straight and boxes square. **Undo** is `Ctrl+Z`, **Redo** `Ctrl+Y`.
- **Hide** covers private text for good, in every area: the covered pixels are not in the saved picture.
- **Keep it:** **Copy picture** (`Ctrl+C`) or **Save as…** (`Ctrl+S`). **Esc** asks once before it throws away what you drew.
- **Keys:** once you clicked on the picture, `P A B N T H V` choose the tool (the underlined letters) and `1` to `5` the colour.
- **Notes** (only in Developer builds with the recorder on): write what you mean and click **Note it** (`Ctrl+Enter`). A **Number** gets its own line in the note. **Fault** or **Wish** says what it is, and a note can go with the one before. Closed by mistake? Your words are there again at the next F8, until you close the app. **My notes** shows them all, to read, change or delete. The notes also say which button an area, arrow or number stands on.

Nothing leaves your PC.

### Clean up greetings (SillyTavern+)

Click **Clean up** beside **First message** (or beside any alternate greeting inside the **Alternate Greetings** popup) to tidy formatting without touching `2 * 3` math, bullet lists, fenced code blocks, or `**bold**` (unless you ask for it):

- Toggle `*narration* → plain` or the reverse `plain → *narration*` (leaves quoted dialogue unstarred), **Remove "quotes"** (paired straight and curly quotes only), **Remove \*\*bold\*\***, **Repair broken stars**, and a **Remove also:** field for your own signs (for example `` ~ ` ``).
- Preview **Before** and **After** side by side with changes highlighted. Apply to **This one** or **All greetings of this card**, and use **Undo** at any time to restore the exact original text.
- Your last choices are remembered; a one-click **My style** button appears beside **Clean up** once you have used it.
- If the open chat only has the greeting (no user replies yet), it updates there too.
- Click **For new AI replies → Make a regex** to preview and add matching SillyTavern Regex script(s) for future AI replies (for this character or globally), with Undo.
- Cleaned greetings are noted for **Card Tracker** so future creator updates treat them as your own change instead of undoing them.

HTML, styles, pictures, links, `{{macros}}`, tables and code are never touched. **Undo last cleanup** works for each card on its own, also after a restart, and leaves alone what you wrote since. The regex for new replies changes how all messages of the AI are shown, old ones too; the saved text stays.

### Card Tracker: two versions (Yours / Creator's original)

Tracked cards in **Card Tracker** keep the texts of the **Creator's original** beside **Yours**. Use the **Yours | Creator's original** switch on a card at any time (chats use the chosen one; the lorebook in World Info goes along, unless other cards use it too; the picture and the character's note stay as they are). What you write while the original is in use comes along to Yours; where you have a version of your own, yours stays and the other text is in **History**. Updates go into **Creator's original** first; your own edits stay automatically, and when both sides change the same part you get **Keep mine** (default), **Take theirs**, and a 3-way **Compare** view. Existing cards learn their original automatically when they match Chub or when Chub hasn't changed since import; otherwise the first update asks part by part once: nothing of yours is chosen away, **Take all of theirs** is one click.

- **It knows SillyTavern and your setup:** how cards, lorebooks, personas and presets work, what is open, and the names of what you have. Just say what you want, in your own language.
- **It knows how to do the common jobs well:** guides (**Skills**) for making and reviewing cards, first messages, lorebooks, presets, personas and chats are added by themselves when they fit. Type `/` to pick one, write your own for the way you like things done, or add ready-made ones in the open `SKILL.md` format from GitHub, a folder or a zip.
- **It can get new tools:** ask it to make a **plugin** for itself ("…that counts which phrases repeat"). Plugins run in a closed page without your files, keys or the internet, can only do what their card says, and only you turn one on.
- **It makes regexes for the preset you use:** "Put the status block in a box", "Hide the thoughts", "Why does this regex do nothing?". It tries the regex on your last replies first, and the card shows one before and after. A regex that finds nothing, takes too long or loads something from the internet never gets to you. Deleting and sorting regexes stays with you.
- **It can tell you why:** "Why does this lorebook entry never show up?" runs SillyTavern's own lorebook scan, without sending anything, and names the reason. It reads lorebooks, cards and chats of any length in parts, and can change nearly every setting of an entry (depth, probability, sticky, groups…), a card's Character's Note and linked lorebook, and turn preset prompts on or off.
- **Cards from your own texts:** add a wiki page, notes or a .txt file and ask for a card or lorebook entries. The card says what the AI made up.
- **Another version…** writes just the greeting (or any other part of a card) again, as often as you like, and you can go back to the one before.
- **The story so far:** when the oldest messages of a long chat no longer reach the AI, the panel says so and offers to keep them as a short story that is sent with every reply. You see and approve every word, and can undo each step. It belongs to that chat alone.
- **Why did it say that?** **⋯ → What the last reply was made from:** see what the AI really got for a reply: which messages it knew and which it didn't, the lorebook entries, the card and the preset prompts, each with its size. No AI is asked for that. Or ask the co-pilot: "Why did she forget the letter?"
- **It makes looks for SillyTavern:** "Make SillyTavern look like an old library", then "darker". You see it on your page at once; **Keep** saves it as a theme, **Take back** removes it.
- **Let it build an extension:** "Show the number of words beside the message box". It writes it, tries it in a second SillyTavern with made-up chats and corrects it. You see a picture and its files, then **Install**. **Undo** takes it out again.
- **Overhaul it and share it:** "Turn SillyTavern into a ship at night" makes a look and small extensions that fit together. **⋯ → My creations** saves them as one file or folder for others, and opens a file from somebody else: look at it, try it, install it, take it out again as one.
- **SillyTavern is slow or doesn't start?** **⋯ → Check my extensions** tries copies of them and shows which one is at fault. **Turn off** works even when SillyTavern's page is stuck.
- **It can use the internet, for free:** tick **Internet** below the message box. "Make a card of Holo from Spice and Wolf" or "What is new in the latest SillyTavern?" It searches and reads pages in a hidden browser without your logins, not through your AI provider's paid search. It asks before the first time, because what it searches for leaves your PC.
- **A SillyTavern for tests** (**⋯ → Test SillyTavern**): a second one with made-up characters and a made-up AI, to try things without touching your own chats. It can't reach the internet.
- **Rename in one go:** "Rename Elara to Sarah in this chat" is one change, however long the chat is. The card lists every message it touches; untick what should stay. One click, one Undo. Hiding a long stretch of messages works the same way.
- **Big jobs and long sessions:** for a job with many parts it shows its plan first, keeps the steps in view and goes on with the next one when you have decided on the changes (or with **Continue**, when **Keep working by itself** is off in its Options). When a reply fails or is cut off, it asks the AI again by itself, and a line in the chat shows what the AI was told. When the context gets as full as you allow (**What it sees → Summarize older messages at**, 30% to 90%), the AI gets a summary of the older messages (your own words stay word for word); you still see all of them. A click on the session's title finds old ones.
- **Fix it your way:** **Try again** for another reply, **Edit my message**, **Edit** on a change before you apply it, or **Ask only** when you want advice and no changes.
- **It remembers how you like things:** tell it once ("I hate greetings that end with a question") and it saves a short line, shown with Undo and Edit. Lines that come from a card or chat instead of you wait for your click. A long note, like a list of links, is kept whole and only read when needed, and you choose how much goes with each message. Write **house rules** it follows in every session or only for one kind of work, as many and as long as you like, see and delete everything it remembers, or keep a session private.
- **It uses your own AI connection:** pick one of SillyTavern's **Connection Profiles** on the page **What it sees**, or **New connection…** for one that only the co-pilot uses: a service, a key and a model from its list, without a profile and without touching your chat. The line under it says where your messages go. Your preset's prompts are only sent when you add that preset or it looks it up. **⋯ → Options** has steadier answers for small models, how much the co-pilot is told, and a switch for telling it the names of what you have.
- **You choose what it sees:** a session starts with the last 20 messages of the open chat, its character's card and your persona; **+ Add** puts in other cards, chats, presets, personas or lorebooks; each line shows its size in tokens. **Show request** shows exactly what the next message sends. It can look more up by itself; every lookup is a line in the conversation, and **Show what it read** shows what went back to the AI.
- **It can check its work:** it counts what repeats in the whole chat, tries lorebook keys on a message, and, if you allow it, lets the chat's AI write a test reply that is added nowhere.
- **Nothing changes without your click** (unless you tick **Apply changes by itself** in its Options; deletes and installs wait even then)**:** each change is a card with what goes and what comes, and **Apply** / **Reject**. **Apply all** takes a reply's changes at once after listing them; deletes and anything your message didn't ask for ("not part of what you asked", for example an instruction hidden in a card) always need their own click.
- **Everything can be undone:** before each change it keeps a copy, and **Undo** puts back just that item, even after you kept chatting. If you changed the item too, it shows both versions and lets you choose. The page **Changes** lists the session's changes, with **Undo everything from this session**. Copies are kept 30 days or for the last 200 changes (you can change that there).
- It works on this PC's SillyTavern, the one the launcher uses.

Details: [addons/copilot](../addons/copilot/README.md).

#### More add-ons

These come from the same list. Each has a side panel (the Add-ons button in the top bar, or in the left bar with SillyTavern+), stays off until you turn it on, and uses no AI. The **X** at the top right of a panel closes it, and so does a click on its name in the list of add-ons.

- **[Story Reader](../addons/story-reader/README.md):** searches all your chats, jumps to a message, and shows a chat like a book, with bookmarks. Exports as `.epub`, `.html` or `.md`. Only reads your chats, and never goes online.
- **[Card Tracker](../addons/card-tracker/README.md):** checks your cards from Chub.ai for new versions, shows what changed, and updates the parts you choose, with Undo ([two versions](#card-tracker-two-versions-yours--creators-original)). It asks Chub slowly, about one card every few seconds, so many cards take a while.
- **[Card Image Fixer](../addons/card-image-fixer/README.md):** finds cards with a missing or damaged picture and dead picture links, and helps you find a new one on Chub.ai and picture sites. Nothing is searched before you click.
- **[Auto-Loadouts](../addons/char-loadouts/README.md):** switches connection profile, preset, persona, lorebooks and theme by itself when you open a chat, by rules for a chat, a character, a tag or everything. What was there before comes back.
- **[Scene Atmosphere](../addons/scene-atmosphere/README.md):** fits SillyTavern's colors to the scene in the chat, by hand, as a suggestion or by itself, lets you edit every theme, and finds matching wallpapers when you search for them.

#### Chrome extensions

Open the Chrome Web Store from **Extensions → Chrome**, or from the SillyTavern window's **▾** menu. It opens as a tab; click **Add to SillyTavern Desktop** on an extension, and the app asks first, telling you what the extension can read and what it can't use here.

- They run in your SillyTavern pages, on this PC and on other computers, but not in the read-only copy. Each SillyTavern keeps its own extension settings.
- Their buttons and popups are in the top bar, their entries in the right-click menu. Pages they open (sign-in, options, welcome) open as tabs marked **web**.
- They update themselves from the Chrome Web Store (about every 5 hours, or **Check for updates**). Turn one off or remove it in **Extensions → Chrome**.
- **Not everything works:** this app gives Chrome extensions most of what they use (buttons and popups, right-click entries, tabs, storage, notifications, alarms), but not a side panel, Google sign-in, text to speech, history, bookmarks or request blocking. The list in the launcher says what each extension can't use here.

| Tested | Result |
|---|---|
| LanguageTool | **Works:** checks spelling and grammar in SillyTavern's text boxes; button, popup, options and right-click entry work |
| Grammarly | **Partly:** loads, but checks text only after you sign in to a Grammarly account (not tested with an account); no side panel |

The app adds one small script to each Chrome extension it installs, so the extension's settings storage also works inside web pages (Electron, which this app is built on, supports only part of it there).

Don't put `.user.js` files in SillyTavern's `plugins` folder: SillyTavern would try to run them as server code. The app warns you if it finds one.

<details>
<summary>Userscript support in detail</summary>

Supported: `@match`, `@include`, `@exclude`, `@run-at`, `@noframes`, `@connect` (enforced), and the common `GM_*` / `GM.*` APIs: `xmlhttpRequest` (cross-site, with the window's cookies), `openInTab` (background tabs stay hidden), `getValue` / `setValue` / `deleteValue` / `listValues`, `addStyle`, `info`. Menu commands are accepted but not shown. Only install userscripts you trust.

</details>

### SillyTavern extensions: safety, updates, Kits

**Safety ratings.** Every installed extension shows what the public [Tavernary](https://tavernary.org) catalog says about it: the result of its TavernKeeper security scan (**Low concern**, **Some concern**, **High concern**, **Not scanned yet**), a link to the full report, and whether *your* version is the one that was scanned (otherwise "older scan"). Extensions that aren't in the catalog say so; that alone means nothing good or bad. A rating is information about one version, not a guarantee. The catalog is downloaded at most once a day (about 13 MB the first time, then only when it changed).

**Update all…** first shows a review: each extension with an update, its rating, and whether the exact version the update brings was scanned ("update not scanned yet" is common and usually fine). Untick anything you'd rather not update; extensions rated high concern start unticked. Single extensions have their own **Update** button.

**Undo.** Before every update the app remembers the version of each extension. **Undo last update** puts them all back, and **Roll back** does it for one extension. An extension you changed yourself since is never touched. **Reload SillyTavern** (shown when a window is open) loads the changed code.

**Find extensions** searches the catalog by what you want ("memory", "image generation", "tracker"…) with ratings, stars, activity and the license, and installs with one click the same way SillyTavern does. The first time, the app explains that extensions run code inside SillyTavern.

**Kits** are saved lists of extensions (addresses and versions, not files): **Save my extensions as a Kit**, **Export** it as a file to share, **Import** someone's Kit, and **Install missing…** in any profile, with the newest versions or exactly the saved ones. You review the list (with ratings) before anything is installed; Kits only accept https addresses.

The ratings and catalog come from Tavernary's catalog database, available under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This app is not affiliated with or endorsed by Tavernary.

Want to make a desktop extension? See **[EXTENSIONS.md](../EXTENSIONS.md)** and the [example](../examples/break-reminder).

### Language

The app follows Windows' language the first time it starts (English when Windows uses a language the app doesn't have yet). To change it, click the **globe** in the top right of the launcher (also on the welcome screen), the **Language** entry in the SillyTavern window's ☰ menu or the tray menu, or **Settings → Appearance → Language**. The launcher and the SillyTavern window's top bar switch at once; menus and dialogs use the new language from then on.

**SillyTavern+ and Ask mode** follow the same choice. They are in Indonesian so far; the other languages show English there. Open SillyTavern pages change when they reload. The buttons and settings of SillyTavern itself keep SillyTavern's own language, and Ask mode names them the way you see them.

**Also switch SillyTavern's own language** (on by default) sets SillyTavern's language too, where SillyTavern has it (Chinese, Japanese and Korean do; Indonesian doesn't yet). It is set once for each SillyTavern after a change, so you can still pick another language inside SillyTavern afterwards. Open SillyTavern pages switch when they reload: the launcher offers **Reload SillyTavern now**.

The translations were made with the help of AI and are waiting for native speakers to polish them. The Console keeps its log lines in English (they're meant for bug reports), and add-ons such as the Writing helper have their own text. To translate the app into another language or fix a translation, see [locales/README.md](../locales/README.md).

### Themes

**If a theme makes the app hard to use:** press **Ctrl+Alt+Shift+T** in the launcher to go back to the default theme, or hold **Shift** while the app starts to use the default theme for that run only.

The launcher has a soft retro pixel look in **Departure Mono**, a pixel font where B and 8, I, l and 1, and O and 0 are easy to tell apart. **Settings → Appearance → App font** switches to DotGothic16, Pixelify Sans (the font before 1.6), VT323, Segoe UI or any font on your PC, and **Size** makes the launcher 80 to 150 % as large. The font also applies to the SillyTavern window's top bar; SillyTavern's own pages keep the font chosen in SillyTavern. Pick a theme, **SillyTavern** (default) or **Fox**, in **Settings → Appearance**, or click **New theme** to open Theme Studio: colors, a logo, the shape of buttons and cards, fonts, a wallpaper and pictures placed where you want them, with a live preview and no code. Switching themes also updates the app's window, taskbar, tray, SillyTavern top-bar icon, and boot splash live to match the active theme's logo. **Export** makes a `.sttheme` file anyone can install. **Get example themes** adds **Tavern Night**, **Soft Glass**, **Snowfall**, and **Midnight Study** to try.

Install a theme with **Import theme…**, by dropping it on the launcher, or with **Open with**. The app shows what it is first, checks its CSS every time it loads, and after you apply one for the first time asks **Keep this theme?**: if you do nothing, it goes back after 15 seconds. A theme's CSS can't reach your files or the internet, and it never runs scripts, but it can change what you see, so install themes from people you trust.

A theme can offer its own choices under **Theme options**. **Settings → Appearance → Theme animations** is **On**, **Only while this window is in use**, or **Off**; moving parts always stop while the window is hidden or the screen is off, and when Windows has animation effects turned off.

Want to go further, with your own CSS, animation and options? See [Making themes](THEMES.md).

### Settings

Settings has six tabs: **Appearance**, **Start & updates**, **Window**, **Server**, **Phone & remote** and **About**, plus a search box that finds any setting. Every change applies at once (there is no Save button). Changes the running server needs a restart for (phone access, HTTPS, config.yaml options) show a **Restart server** bar, so the server restarts when you choose. The port can be changed while the server is stopped. **About → Reset settings** puts look, start-up, updates and window options back to their defaults; your folders, profiles, phone access, server options and programs stay.

| Setting | Default | What it does |
|---|---|---|
| Start automatically | On | Start the server and open SillyTavern when the app opens |
| Check for updates on launch | On | Shows on Home when SillyTavern has an update |
| Update SillyTavern on launch | Off | When an update is out, installs it before the server starts |
| Check for app updates on launch | On | Shows on Home when this app has a new version. **Download update**, then **Restart and update** |
| Get preview versions of this app | Off | Also offers test versions (pre-releases, marked **preview**) before they become a regular release. Off again: you get the next regular release |
| Back up before updating | On | Back up your data before every update or channel switch |
| Scheduled backups | Off | On the **Backups** page: when, which profiles, where to, how many to keep |
| SillyTavern channel | as installed | **Release** (stable) or **Staging** (daily, can break) |
| Use this app's own Node.js and Git | Off | Under **Tools → Node.js and Git** |
| Confirm before quitting | On | Ask before quitting while the server runs |
| Keep running in the tray | Off | Closing the launcher hides it to the tray and the server keeps running. Right-click the tray icon for more, including **Quit** |
| Automatic backups to keep | 10 | Older automatic backups are removed; manual ones never are |
| Port | `8000` | The port SillyTavern runs on |
| Phone & tablet | Off | Let devices on your Wi-Fi open SillyTavern, with an optional password ([how](#on-your-phone-or-tablet)) |
| Only SillyTavern in the taskbar | On | While SillyTavern is open, the launcher hides, so one click in the taskbar leads back to SillyTavern. It comes back when you close SillyTavern, or with the logo in the top bar. Off: both windows stay |
| Window layer, tabs | Normal, on | The SillyTavern window's defaults (also in its right-click menu) |
| Right-click search, Inspect element | Google, off | Which site **Search for "…"** uses, and an **Inspect element** entry (developer tools) for making themes and extensions |
| App font, Size | Departure Mono, 100 % | The font of the launcher and the SillyTavern window's top bar, and the launcher's size |
| Console font, colours | Pixel, like the theme | Any font on your PC and its size; a set of colours, or each one by itself |

**Closing:** closing every window stops the server and quits (unless the tray is on). If SillyTavern is already running elsewhere on the same port, the app uses that server instead of starting another.
