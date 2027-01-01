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

[SillyTavern](https://github.com/SillyTavern/SillyTavern) is a free, open-source app for chatting and roleplaying with AI characters. **SillyTavern Desktop** runs *your own* SillyTavern for you: it installs it, starts it, updates it, backs it up and opens it in a window of its own. It is made for people who are just trying SillyTavern out, and for those who have used it for years.

It **wraps, never forks**: your SillyTavern stays the standard version, and the app never edits its files or your `config.yaml`. Everything the app adds to SillyTavern's pages can be switched off again. This is a community project, not made by the SillyTavern team.

## Get started

1. **Download** from the [latest release](https://github.com/Lab-Fox/sillytavern-desktop/releases/latest). Pick one:
   - `SillyTavern-Desktop-Setup.exe`, the installer (recommended): asks where to install and suggests a drive other than `C:` if you have one. Adds Start menu and desktop shortcuts. No admin rights needed.
   - `SillyTavern-Desktop.exe`, the portable version: nothing to install, run it from anywhere, even a USB stick. It takes a few seconds longer to open.
2. **Run it.** If you already have SillyTavern, the app finds it and uses it as it is. If not, the welcome screen installs it for you, along with Node.js and Git, which SillyTavern needs.

> Windows may show a SmartScreen warning because the app isn't code-signed. Click **More info → Run anyway**.

Needs **Windows 10 or 11 (64-bit)**. Built and tested with the newest SillyTavern (1.20).

**Already using the app?** Home shows a new version when there is one: **Download update**, then **Restart and update**.

## Why use it

| | Doing it by hand | With this app |
|---|---|---|
| **Setting up** | Install Node.js and Git, clone SillyTavern, run `npm install` | The welcome screen does it for you |
| **Starting** | Run `Start.bat`, keep its black window open, find the browser tab | Double-click the app |
| **Updating** | `git pull` and `npm install`, and hope nothing breaks | One button: back up, update, restart |
| **Backups** | Copy the `data` folder by hand | One click, before every update, or on a schedule. Restore anytime |
| **Long chats** | "Show all" in a chat of 1,000 messages can freeze the page for seconds | Messages are drawn in small pieces, so the page keeps answering |
| **Extensions** | Check each one yourself | Safety ratings, a review before updating, and Undo |
| **Problems** | Scroll through a terminal | A health check and one-click repairs |
| **On your phone** | Edit `config.yaml` and find your PC's address | One switch, then scan a QR code |

## SillyTavern+

A calmer SillyTavern, behind one switch on **Home**. It is off until you turn it on, comes and goes without a reload, and leaves SillyTavern's files alone.

<p align="center">
  <img src="docs/images/screenshot-chat.png" width="820" alt="SillyTavern+: a quiet chat with the list of characters and chats beside it">
</p>

**The chat**
- A few icons on the left instead of a row of drawers. Panels open beside the chat, not over it, and the header hides by itself. **Focus** (`Alt+Z`) leaves only the chat.
- One **+** menu for what SillyTavern and your extensions can do, and a **⋯** (or right-click) on each message with everything else by name.
- Click the chat's name in the header to switch, find, rename or delete chats. `Alt+X` jumps to the chat before. SillyTavern opens where you stopped.
- The list of characters can be SillyTavern's own or **With chats**: sorted by last use, with the last words and all chats of the open one.
- A click on somebody's picture shows it large beside the chat. Long thoughts of the AI scroll in a box of their own.
- Mark words in a message and click **Translate** to read them in your language. It uses the service set in SillyTavern, and nothing is sent before you click.

**Finding and undoing**
- **One search** (`Ctrl+F`): this chat and all others, characters, presets, settings in everyday words, lorebooks and commands. `Ctrl+H` replaces words in the chat.
- Each panel shows the **usual settings first**; "All settings" shows the rest. What you changed always stays in sight.
- Deleted chats, messages, prompts and presets come back with **Undo** (chats for 30 days). What you typed and didn't send waits in its chat. Errors say in plain words what is wrong and what to do.

**Presets and prompts**
- **One prompt list** in the Presets panel. Click a prompt and its text opens beside the list, with `{{macros}}` in color. Drag to sort, choose several with `Ctrl+Click`, copy prompts to another preset, undo everything.
- **Versions of a prompt:** change it to your taste, the original waits behind it. Prompts that shouldn't be on together can be marked, and the app asks before both are on.
- **What is sent** shows the next prompt as the AI gets it, without sending anything, and lets you drag a prompt to where the AI should read it. A **graph** shows which prompt uses which variable.
- **Quick settings** keep the switches and values you change most near the top of the panel.
- **Update a preset** to its maker's new version and keep your own changes.
- A **preset library** with folders, stars, notes, pictures and search. Presets can be shared as `.json` or as a picture card (`.png`).
- **Regexes in plain words**, and new ones made without knowing regex.

**Lorebooks and cards**
- Lorebooks as a readable list with search and filters. **Try** says which entries a sentence would bring up. Change, copy or move several at once.
- A large editor for every long text field, with colors, macro suggestions, and find and replace.
- **Clean up** beside a greeting takes out stray `*` and quotes, with a preview and Undo.

<table>
  <tr>
    <td><img src="docs/images/screenshot-prompts.png" alt="The prompt list in the Presets panel, with the text of one prompt and its regexes beside it"></td>
    <td><img src="docs/images/screenshot-lorebook.png" alt="A lorebook as a list, with one entry open beside it"></td>
  </tr>
  <tr>
    <td align="center">The prompt list, with one prompt open</td>
    <td align="center">A lorebook, enlarged</td>
  </tr>
</table>

New to all this? **Ask mode** (`Shift+F1`, or the magnifier with a question mark in the top bar) explains any button you click, without pressing it. It works without SillyTavern+ too, and so does the one-minute tour.

## Add-ons

Optional extras in a side panel, in the text box or in the launcher. Get them in the launcher under **Extensions → Desktop add-ons → Get add-ons**. Each one stays off until you turn it on.

| Add-on | What it does | Goes online? |
|---|---|---|
| [**Co-pilot**](addons/copilot/README.md) | An assistant that makes and fixes cards, lorebooks, personas, presets and chat messages. Every change waits for your click and can be undone. | Your own AI connection |
| [**Chat**](addons/chat/README.md) (with 1.9.3) | A plain chat with an AI in the launcher, apart from SillyTavern and its characters: your own service, or an AI app on your PC. Files, web search, and every version of an answer stays. | The AI you pick, and a search engine when you click Web |
| [**Writing helper**](addons/writing-helper/README.md) | Word suggestions, autocorrect and a dictionary that knows roleplay words and your characters' names. | Only to download its word lists once |
| [**Story Reader**](addons/story-reader/README.md) | Searches all your chats, jumps to the message, and shows a chat like a book. Bookmarks, and export as `.epub`, `.html` or `.md`. | No |
| [**Card Tracker**](addons/card-tracker/README.md) | Tells you when a card from Chub.ai has a new version, shows what changed, and updates the parts you choose. Your own edits stay. | Chub.ai, when you check |
| [**Card Image Fixer**](addons/card-image-fixer/README.md) | Finds cards with a missing or broken picture and dead picture links, and helps you find a new one. | Picture sites, when you search or check links |
| [**Auto-Loadouts**](addons/char-loadouts/README.md) | Switches connection, preset, persona, lorebooks and theme by chat, character or tag. | No |
| [**Scene Atmosphere**](addons/scene-atmosphere/README.md) | Fits SillyTavern's colors and background to the scene (a tavern, a starship, rain). | Wallpaper sites, when you search |

Want to make your own? See the [extension guide](EXTENSIONS.md).

## Everything else

- **Performance modes** next to **Open SillyTavern**: **Off**, **Auto** (long chats stay smooth), **High** (also keeps SillyTavern loaded, so it opens at once) and **Custom** (memory, processor cores, graphics card).
- **A window with tabs:** full screen, always on top, tabs you can drag into windows of their own, and Chrome extensions from the Chrome Web Store.
- **Profiles and migration:** several SillyTavern folders side by side, any version to download, and characters, chats, presets and extensions copied from one to another with Undo.
- **AI apps on your own PC:** KoboldCpp, llama.cpp, ComfyUI, Forge, AllTalk and more, installed with one click, with models suggested for your graphics card.
- **Phone and away from home:** a QR code for your Wi-Fi, or a Cloudflare link or Tailscale from outside.
- **Drag and drop** character cards, lorebooks and presets onto the launcher to import them.
- **Screenshots with `F8`:** choose an area, draw on it, hide private text, then copy or save it.
- **Themes:** SillyTavern and Fox are built in, with four example themes, a Theme Studio that needs no code, and `.sttheme` files to share.
- **Six languages:** English, Bahasa Indonesia, 日本語, 한국어, 简体中文 and 繁體中文. SillyTavern+ and Ask mode are in English and Indonesian so far. The add-ons are in English, Chat speaks all six.

<table>
  <tr>
    <td><img src="docs/images/screenshot-settings.png" alt="Settings, Appearance: six pixel themes, with Tavern Night in use"></td>
    <td><img src="docs/images/screenshot-aiapps.png" alt="AI apps: KoboldCpp, llama.cpp and more, one click to install"></td>
  </tr>
  <tr>
    <td align="center">Themes</td>
    <td align="center">AI apps</td>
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
- [CodeMirror 6](https://codemirror.net/) (MIT) powers the text editor for prompts and other long texts.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) draws the phone QR code.
- [electron-chrome-extensions and electron-chrome-web-store](https://github.com/samuelmaddock/electron-browser-shell) by Samuel Maddock (MIT) make Chrome extensions and the Chrome Web Store work.
- Extension safety ratings: TavernKeeper scans from [Tavernary](https://tavernary.org) (ODbL).
- Writing helper word lists (downloaded by the add-on, not included): [SCOWL / en-wl wordlist](https://github.com/en-wl/wordlist) by Kevin Atkinson and contributors (MIT-like) and [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave (CC BY-SA 4.0, from OpenSubtitles).
- Pixel art, mascot sprites, banner, and custom *Tavern* / *Tally* pixel fonts crafted for this project (see [`tools/art`](tools/art)).
- Fonts: [Departure Mono](https://departuremono.com/) by Helena Zhang, [DotGothic16](https://fonts.google.com/specimen/DotGothic16), [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) and [VT323](https://fonts.google.com/specimen/VT323) (all SIL Open Font License; the licences are in `fonts/`).

</details>

## License

[AGPL-3.0](LICENSE), the same as SillyTavern.
