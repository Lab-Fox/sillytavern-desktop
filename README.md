<p align="center">
  <img src="docs/images/banner.png" width="100%" alt="SillyTavern Desktop: a pixel nine-tailed fox peeks over a cozy tavern bar">
</p>
<!-- Closing time. The barkeep counts the bottles on the shelf, then looks at the fox. Same number, every night. -->

<p align="center">
  <a href="https://github.com/Lab-Fox/sillytavern-desktop/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Lab-Fox/sillytavern-desktop?style=flat-square&label=release&color=f28c38"></a>
  <a href="https://github.com/Lab-Fox/sillytavern-desktop/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Lab-Fox/sillytavern-desktop/total?style=flat-square&color=3b2619"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-3b2619?style=flat-square">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-3b2619?style=flat-square"></a>
</p>

<h3 align="center">SillyTavern as a real Windows app.</h3>

<p align="center">
  Double-click it and SillyTavern opens in its own window.<br>
  No command prompt to keep open, no browser tab to find, no scripts to run.
</p>

<p align="center">
  <a href="https://github.com/Lab-Fox/sillytavern-desktop/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="docs/USER-GUIDE.md">User guide</a>
  &nbsp;·&nbsp; <a href="docs/TROUBLESHOOTING.md">Troubleshooting</a>
  &nbsp;·&nbsp; <a href="docs/THEMES.md">Making themes</a>
  &nbsp;·&nbsp; <a href="docs/DEVELOPERS.md">For developers</a>
</p>

<p align="center">
  <img src="docs/images/screenshot-home.png" width="820" alt="The Home page with Open SillyTavern, the performance mode and the SillyTavern+ switch">
</p>

## What it is

[SillyTavern](https://github.com/SillyTavern/SillyTavern) is a free, open-source app for chatting and roleplaying with AI characters. **SillyTavern Desktop** runs *your own* SillyTavern for you: it installs it, starts it, updates it, backs it up, speeds up long chats, and opens it in a window of its own—whether you've used SillyTavern for years or are just trying it out.

It **wraps, never forks**: your SillyTavern stays the standard version, its files and `config.yaml` are never modified, and every desktop enhancement can be turned off cleanly without a reload. This app is a community project, not made by the SillyTavern team.

## Get started

1. **Download** from the [latest release](https://github.com/Lab-Fox/sillytavern-desktop/releases/latest). Pick one:
   - `SillyTavern-Desktop-Setup.exe`, the installer (recommended): suggests your best drive (stays off `C:` if you prefer), keeps app data neatly beside it, adds Start menu and desktop shortcuts, and opens in under a second. No admin rights needed.
   - `SillyTavern-Desktop.exe`, the portable version: nothing to install, just run it, even from a USB stick.
2. **Run it.** If you already have SillyTavern, the app finds it and uses it as it is. If not, the welcome screen installs it for you, along with Node.js and Git, which SillyTavern needs.

> Windows may show a SmartScreen warning because the app isn't code-signed. Click **More info → Run anyway**.

Needs **Windows 10 or 11 (64-bit)**.

## Why use it

| | Doing it by hand | With this app |
|---|---|---|
| **Setting up** | Install Node.js and Git, clone SillyTavern, run `npm install` | The welcome screen does it for you, off `C:` if you like |
| **Starting** | Run `Start.bat`, keep its black window open, find the browser tab | Double-click the app (or keep it ready in the background) |
| **Long chats** | 1,000-message chats freeze when scrolling or clicking "Show all" | Smooth chunked rendering (~7 ms typing p95) |
| **Finding settings** | Dig through 9 drawers and hundreds of controls | **The usual settings first**, **one search (`Ctrl+F`)** & **Ask mode (`Shift+F1`)** |
| **Presets & prompts** | Endless scrolling, plain text boxes, copy-pasting between presets | **Preset Library with picture icons** and **one prompt editor**: list, text, graph and what is sent in one window |
| **Updating** | `git pull` and `npm install`, and hope nothing breaks | One button: back up, update, restart |
| **Backups** | Copy the `data` folder by hand | One click, automatic before updates, scheduled backups, restore anytime |
| **Extensions** | Check each one yourself, and hope an update is safe | Safety ratings, a review before updating, one-click undo |
| **Problems** | Scroll through a terminal | A health check and one-click repairs |
| **On your phone** | Edit `config.yaml` and find your PC's address | One switch, then scan a QR code |

## Highlights

### SillyTavern+ *(a calmer SillyTavern, one switch)*
Turn it on from **Home** or the SillyTavern window menu. It comes and goes without reloading and never touches SillyTavern's own files:

<p align="center">
  <img src="docs/images/screenshot-chat.png" width="820" alt="SillyTavern+: a quiet chat with the list of characters and chats beside it">
</p>

- **A calm chat screen:** six icons instead of a row of drawers, panels beside the chat with tabs and a pin, a page of comfortable width, one **+** menu for everything SillyTavern and your extensions can do, and a **⋯** (or right-click) on each message with the rest by name. A small meter shows how full the context is; a click says what fills it, and how the messages really go out to the AI. The header hides by itself. A click on somebody's picture shows it large beside the chat, and your background stays visible left and right of the text. Long thoughts of the AI scroll in an area of their own, and any panel can fill the window. **Focus (`Alt+Z`)** leaves only the chat; the edges of the window bring the rest back for a moment.
- **Your characters and chats in one list:** by last use, with picture, last words and time. One click opens the last chat, its other chats stand right below, the pencil opens the card beside the chat. SillyTavern starts where you stopped, and stays quick with hundreds of characters.
- **The usual settings first:** of SillyTavern's hundreds of settings each panel shows the ones people use, "All settings" shows the rest. What you touched, and what your extensions add, always stands there. Settings of a kind of connection you don't use are hidden by themselves.
- **A right-click wheel, if you like:** hold the right mouse button for quick actions of your choice; a short click opens the normal menu.
- **Translate what you don't understand:** mark words in a message, or double-click one, and click **Translate**. You get the word and its sentence in your language. In your own text, right-click translates and replaces it. Uses the service set in SillyTavern, and nothing is sent before you click.
- **One search (`Ctrl+F`):** words in this chat and all others, characters, presets, settings in everyday words, lorebooks and commands, in one box. `Ctrl+H` replaces words in the chat, this one or all, with Undo and a safety copy; a word list finds what the AI says too often.
- **Preset Library, Picture Icons & Portable Preset Cards:** Instant searchable preset picker with folders, sorting, notes, 2-preset Compare, custom **preset picture icons**, and selective Export/Import checkboxes for both **`.png` Preset Cards** and 100% vanilla-SillyTavern-compatible **`.json`** presets.
- **Lorebooks you can read:** a list with search and filters that shows where each lorebook is used. **Try** says which entries would come up. Change, copy or move several at once.
- **One prompt editor:** all prompts of a preset in one window: the list on the left with switches and the size of each, its text on the right with `{{macros}}` in color. Drag to sort, choose several with `Ctrl+Click`, see the finished prompt in **What is sent** and drag a prompt to where the AI should read it, make sections, copy prompts to another preset, undo everything. A prompt can have **versions**: change it to your taste, the original waits behind a small branch, and several prompts that do the same can become one. **Copy and paste** prompts between presets, and use the keys you know from Windows (`F2`, `Delete`, `Ctrl+D`). A new release of the preset goes **into the one you have**, and your changes stay. **What is sent** shows the next prompt as the AI gets it, and nothing is sent for that.
- **Kind to you:** deleted chats, messages, prompts and presets come back with **Undo** (chats for 30 days). What you typed and didn't send waits in its chat. Errors say in plain words what is wrong and what to do next, and good news doesn't pop up in your face.
- **A large editor for every text:** SillyTavern's own ⛶ beside a card field, lorebook entry or persona opens it, with colors, suggestions for `{{macros}}`, find and replace, and hints when something can't work. What you type is in the field at once.
- **See what a setting does:** with the mouse over Prompt Post-Processing, Squash system messages, names, or the place of a prompt, note or lorebook entry, a picture shows before and after with your own prompt.
- **The same prompts as a graph:** which prompt uses which variable, in which order, and what is missing. Can be saved as a picture.

<table>
  <tr>
    <td><img src="docs/images/screenshot-prompts.png" alt="The prompt editor: the list of prompts, the text of one, and its regexes in plain words"></td>
    <td><img src="docs/images/screenshot-lorebook.png" alt="A lorebook as a list, with one entry open beside it"></td>
  </tr>
  <tr>
    <td align="center">The prompt editor</td>
    <td align="center">A lorebook, enlarged</td>
  </tr>
</table>

### Performance, Help & Add-ons
- **Performance modes** next to **Open SillyTavern**: **Off**, **Auto** (smooth 1,000+ message chats & fast local responses), **High** (keeps SillyTavern loaded and ready so Open is instant), or **Custom** (server cache, memory limit, CPU cores, priority, and GPU acceleration toggle to save VRAM for local models).
- **Ask Mode (`Shift+F1`) & Interactive Tutorial:** Click **?** in the top bar to hover and click any SillyTavern or SillyTavern+ control for a plain-English explanation (without pressing it), or take the tour: 4 steps, one minute.
- **Desktop Add-ons & Side Panels** (**Extensions → Desktop add-ons → Get add-ons**):
  - **Co-pilot (`1.0.0`):** An AI assistant in a docked side panel that inspects and proposes edits to your character cards, lorebooks, personas, presets, and chats using your own AI connection—every change waits for your click (**Apply / Edit / Reject**) and has 1-click **Undo**.
  - **Writing helper (`1.1.3`):** Local inline word suggestions, typo autocorrect, and roleplay-friendly dictionary right inside every SillyTavern text box.

### Everything Else
- **Its own window with tabs:** Full screen, always on top, drag tabs into windows of their own, and clickable theme-aware top-bar logo.
- **16-bit Cozy Pixel Themes & Dynamic Theme Icons:** Built-in **SillyTavern** and **Fox** themes plus 4 example themes (**Tavern Night**, **Snowfall**, **Soft Glass**, and **Midnight Study**), no-code **Theme Studio**, `.sttheme` sharing, and live theme-aware icons across the Launcher, Taskbar, System Tray, Top Bar, and Retro Boot Splash.
- **Safe updates & backups:** One-click updates for SillyTavern and its extensions with automatic backups before updating, scheduled backups, and one-click restore.
- **Profiles & Data Migration:** Run multiple SillyTavern installs or versions side by side, and migrate characters, chats, presets, and extensions item by item with undo.
- **AI apps on your own PC:** KoboldCpp, llama.cpp, ComfyUI, Forge, AllTalk and more—installed in one click with models matched to your GPU.
- **Phone & remote access:** Scan a QR code over Wi-Fi, or connect securely from outside with Cloudflare Tunnel or Tailscale.
- **Drag and drop** character cards, lorebooks, themes, and `.png`/`.json` presets straight onto the window.
- **Six languages:** English, Bahasa Indonesia, 日本語, 한국어, 简体中文, 繁體中文.

<table>
  <tr>
    <td><img src="docs/images/screenshot-settings.png" alt="Settings Appearance with six cozy 16-bit themes including Tavern Night, Snowfall, Soft Glass and Midnight Study"></td>
    <td><img src="docs/images/screenshot-aiapps.png" alt="AI apps: KoboldCpp, llama.cpp and more, one click to install"></td>
  </tr>
  <tr>
    <td align="center">Cozy 16-bit themes, live theme icons & Theme Studio</td>
    <td align="center">AI apps: install, start, connect</td>
  </tr>
</table>

The [user guide](docs/USER-GUIDE.md) covers everything in detail.

## Help and contributing

- Something not working? See [Troubleshooting](docs/TROUBLESHOOTING.md), then open an [issue](https://github.com/Lab-Fox/sillytavern-desktop/issues) with the system report from **Tools → Help**.
- Want to help? Read [For developers](docs/DEVELOPERS.md). Translations are welcome too: [add your language](locales/README.md), it's one file.
- Add-ons for the app: [how to make one](EXTENSIONS.md), and the [add-on catalog](https://github.com/Lab-Fox/sillytavern-desktop-extensions).

<details>
<summary><b>Credits</b></summary>

- [SillyTavern](https://github.com/SillyTavern/SillyTavern), the software this app runs. Go give it a star.
- SillyTavern's own `src/electron` launcher showed that this approach works.
- [CodeMirror 6](https://codemirror.net/) (MIT) powers the lazy-loaded Universal Prompt & Macro IDE.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) draws the phone QR code.
- [electron-chrome-extensions and electron-chrome-web-store](https://github.com/samuelmaddock/electron-browser-shell) by Samuel Maddock (MIT) make Chrome extensions and the Chrome Web Store work.
- Extension safety ratings: TavernKeeper scans from [Tavernary](https://tavernary.org) (ODbL).
- Writing helper word lists (downloaded by the add-on, not included): [SCOWL / en-wl wordlist](https://github.com/en-wl/wordlist) by Kevin Atkinson and contributors (MIT-like) and [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave (CC BY-SA 4.0, from OpenSubtitles).
- Pixel art, mascot sprites, banner, and custom *Tavern* / *Tally* pixel fonts crafted for this project (see [`tools/art`](tools/art)).
- Fonts: [Departure Mono](https://departuremono.com/) by Helena Zhang, [DotGothic16](https://fonts.google.com/specimen/DotGothic16), [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) and [VT323](https://fonts.google.com/specimen/VT323) (all SIL Open Font License; the licences are in `fonts/`).

</details>

## License

[AGPL-3.0](LICENSE), the same as SillyTavern.
