# YouTube Studio (SillyTavern Desktop Add-on)

Watch YouTube and listen to YouTube Music right inside your SillyTavern tab — with zero reloads across 5 modes, a 60fps Video Background behind chat, Morphe-inspired playback tweaks, a Web Audio EQ/normalizer, synced lyrics, Chrome Web Store extension mirroring, and a built-in Tampermonkey-compatible `.user.js` userscript manager.

## Features

- **5 Zero-Reload Live Modes** (powered by an isolated `persist:addon-youtube-studio` session):
  - **Video Background (`BG`):** Full 60fps YouTube video playing behind transparent SillyTavern chat with Dim, Blur, Chat Tint, Whole-Screen vs Clear-Sides readability, Cover/Contain fit, and optional Ambient Auto-Mute / Volume restore.
  - **Floating Mini-Player (`PiP`):** Rounded corner video above your SillyTavern tab with 4 corner presets & 3 sizes.
  - **Split View (`Split`):** Docks beside or above your chat.
  - **Full Browse (`Full`):** Full `youtube.com` or `music.youtube.com` with your Google login, Home, Subscriptions, Search, and Playlists.
  - **Audio-Only (`Audio`):** Hides the video surface while music keeps playing.
- **Top-Bar Toggle + Floating Liquid Glass Pill:** Control playback, scrub with SponsorBlock & A–B markers, switch modes, toggle YT ↔ YT Music, open quick Favorites (`★`) or Synced Lyrics (`Lyr`), or collapse/lock the pill.
- **Ambience Library, Per-Character/Chat Pins & Continue Watching:** Save tagged favorites, pin videos/playlists to any character or chat (`Off / Suggest / Auto`), and resume your last video + timestamp across restarts.
- **Morphe-Inspired Power Pack (all toggleable):**
  - Built-in Ad Blocker (`webRequest` + CSS) & Instant Ad Skipper fallback.
  - SponsorBlock (`sponsor.ajay.app` privacy SHA-256 prefix, configurable categories including Non-Music, scrub markers, 1-click Unskip toast).
  - Return YouTube Dislike + DeArrow clean titles.
  - Ghost Play (History Shield), Never Nag ("Are you still watching?"), Remember Quality / Speed / Repeat, Force Original Audio, UI Declutter toggles, Custom Start Page, A–B Section Loop, and per-video timestamp Bookmarks.
- **Web Audio Engine, Synced Lyrics & Hotkeys:**
  - Loudness Normalization, 5-band EQ (`Flat`, `Warm`, `Bass`, `Lo-Fi`, `Vocal`, `Custom`), Pause When Muted, Sleep Timer with 15s smooth fade-out, Auto-Duck on SillyTavern TTS.
  - Adaptive Liquid Glass accent color sampled from the live video + idle pill opacity + lock position.
  - Synced LRC lyrics (YT Music DOM or `lrclib.net`) with active-line highlight & click-to-seek.
  - Hotkeys: `Alt+Shift+P` (Play/Pause), `Alt+Shift+B` (Background), `Alt+Shift+M` (PiP), `Alt+Shift+F` (Full), `Alt+Shift+U` (Mute), `Alt+Shift+L` (Lyrics), plus optional global Hardware Media Keys.
- **Chrome Web Store Extensions & Built-in `.user.js` Userscript Manager:**
  - Automatically mirrors ST-Desktop's installed Chrome Web Store extensions into the YouTube session.
  - Built-in `.user.js` manager supporting paste, local `.user.js` file import, and HTTPS URL install with preview, full `==UserScript==` `@match`/`@include`/`@exclude`/`@run-at`/`@grant` parsing, `GM_addStyle`, `GM_getValue`/`GM_setValue`/`GM_deleteValue`/`GM_listValues`, `GM_xmlhttpRequest` (via main process), `GM_registerMenuCommand`, and `unsafeWindow` with isolated error reporting.
  - *Electron compatibility note:* Electron does not implement `declarativeNetRequest` or `chrome.userScripts`, so MV3 ad-blockers (like uBlock Origin Lite) and Tampermonkey MV3 may miss features via Chrome extensions — use the built-in Ad Blocker and built-in Userscript Manager for full reliability.
