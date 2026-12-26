# Story Reader

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Adds fast, streaming global search across all your SillyTavern `.jsonl` chats, 1-click **Jump to Message**, bookmarks with notes, a distraction-free **Story Reader**, and native zero-dependency **`.epub`**, **`.html`**, and **`.md`** export — **100% local, zero AI, zero server plugins, and zero `config.yaml` edits**.

## Features

- **Streaming Global Chat Search:**
  Searches all character and group `.jsonl` chat logs directly in Electron's Node process (no SillyTavern server plugin needed). Supports phrase search, case-sensitive toggle, regex, speaker filter (`All / Character / User`), character name filter, optional swipe scanning, highlighted snippets, progress updates, and instant cancel.
- **1-Click Jump to Message:**
  Opens the character or group and the chat in SillyTavern, expands paginated history if needed, scrolls the message into view, and briefly highlights it. It never makes a chat: when the chat is gone, or SillyTavern is writing an answer, it says so.
- **Distraction-Free Story Reader:**
  Choose **Dark**, **Sepia**, or **Light** paper, **Serif** or **Sans** fonts, adjust text size (`A-` / `A+`), toggle `Hide <think>`, `Hide OOC`, `Speakers` and `Hidden messages` (those taken out of the AI's sight with `/hide`; they are part of the story, so they are shown unless you turn them off). The HTML that cards put into messages is taken away and its text kept; what is left is escaped before `**bold**`, `*italic*`, headings and lines are shown.
- **Bookmarks & Chapter Breaks:**
  Save bookmarks per `(chat, message)`, up to `500`, and write a note to each in the **Bookmarks** tab. With `Chapters at bookmarks` on, each one starts a chapter in exports, named after its note.
- **Zero-Dependency Native Export:**
  - **EPUB 3 (`.epub`)** — built with an internal IEEE CRC32 ZIP writer (`mimetype` entry 0 uncompressed per EPUB spec, `META-INF/container.xml`, `content.opf`, `nav.xhtml`, `toc.ncx`, `style.css`, and valid XHTML chapter files).
  - **Standalone HTML (`.html`)** — responsive book layout with embedded Light / Sepia / Dark theme toggle and clickable Table of Contents.
  - **Markdown (`.md`)** — clean chaptered story transcript.

## Privacy & Safety

- **100% local & read-only on chats.** Never modifies SillyTavern `.jsonl` files, `config.yaml`, or character cards.
- **Zero AI, zero API keys, zero network requests.**
- Strict path-containment guards ensure only `.jsonl` files inside your SillyTavern `chats/` or `group chats/` folders can be read.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Add-on metadata (`1.0.0`, `minAppVersion: 1.9.0`, uses `files`, `pages`) |
| `main.cjs` | Main-process IPC, safe chat resolution, streaming search, prefs, Save-dialog export |
| `jobs.cjs` | Hands work to one page of the SillyTavern in use (never another install, a read-only copy or a hidden page) |
| `page.js` | The Jump: opens the chat in the SillyTavern page, checking every step |
| `chats.cjs` | Character/group `.jsonl` discovery, traversal guard, streaming `readline` parser |
| `search.cjs` | Global search matcher, snippet builder, progress & cancel support |
| `formatter.cjs` | `<think>`/OOC/HTML cleaner, strict HTML/XML escaping, inline markup that always nests, chapter splitter |
| `zip.cjs` | Zero-dependency IEEE CRC32 `STORE`/`DEFLATE` ZIP builder |
| `exporter.cjs` | Native EPUB 3, standalone HTML5, and Markdown exporters |
| `bookmarks.cjs` | Local bookmark store with notes and chapter-break flags |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Search / Reader / Bookmarks**) |
