# Story Reader

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Adds fast, streaming global search across all your SillyTavern `.jsonl` chats, 1-click **Jump to Message**, bookmarks with notes, a distraction-free **Story Reader**, and native zero-dependency **`.epub`**, **`.html`**, and **`.md`** export — **100% local, zero AI, zero server plugins, and zero `config.yaml` edits**.

## Features

- **Streaming Global Chat Search:**
  Searches all character and group `.jsonl` chat logs directly in Electron's Node process (no SillyTavern server plugin needed). Supports phrase search, case-sensitive toggle, regex, speaker filter (`All / Character / User`), character name filter, optional swipe scanning, highlighted snippets, progress updates, and instant cancel.
- **1-Click Jump to Message:**
  Opens the target character and chat in SillyTavern, expands paginated history if needed, scrolls the message into view, and briefly highlights it.
- **Distraction-Free Story Reader:**
  Choose **Dark**, **Sepia**, or **Light** paper, **Serif** or **Sans** fonts, adjust text size (`A-` / `A+`), toggle `Hide <think>`, `Hide OOC`, and `Speakers`. All raw HTML is escaped before rendering safe `**bold**` and `*italic*` markup.
- **Bookmarks & Chapter Breaks:**
  Save bookmarks per `(chat, message)` with optional notes (`st-story-reader-bookmarks-v1`, up to `500`). Bookmarked messages can act as chapter breaks when exporting.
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
| `page.js` | SillyTavern page bridge for `active-chat` and `jump-to-message` |
| `chats.cjs` | Character/group `.jsonl` discovery, traversal guard, streaming `readline` parser |
| `search.cjs` | Global search matcher, snippet builder, progress & cancel support |
| `formatter.cjs` | `<think>`/OOC cleaner, strict HTML/XML escaping, safe inline markup, chapter splitter |
| `zip.cjs` | Zero-dependency IEEE CRC32 `STORE`/`DEFLATE` ZIP builder |
| `exporter.cjs` | Native EPUB 3, standalone HTML5, and Markdown exporters |
| `bookmarks.cjs` | Local bookmark store with notes, chapter-break flags, and JSON import/export |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Search / Reader / Bookmarks**) |
