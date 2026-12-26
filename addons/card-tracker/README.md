# Card Tracker

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Tracks your linked **Chub.ai** character cards without AI or API keys, displays line-level field diffs before updating, lets you selectively update chosen fields while keeping pinned local edits safe, and automatically saves pre-update snapshots for 1-click Undo.

## Features

- **Automatic Source Detection:**
  Scans your SillyTavern `characters/` PNG cards (`ccv3` and `chara` chunks) and identifies linked Chub.ai sources in priority order: manual link override → `extensions.chub.full_path` → `extensions.source_url` → Chub/CharacterHub URL inside `creator_notes`.
- **Line-Level Diff Viewer:**
  Compares `name`, `description`, `personality`, `scenario`, `first_mes`, `mes_example`, `creator_notes`, `system_prompt`, `post_history_instructions`, `alternate_greetings`, `tags`, `character_book`, and optional `avatar`. Ignores differences that change nothing (line ends, trailing spaces, SillyTavern's own way to write a lorebook), so a card that is the same has no updates.
- **Pinned Fields & Selective Apply:**
  Check only the fields you want to update. Pin fields you customized locally (such as a rewritten `First Message`): they stay unchecked and no longer count as an update. Text that is only in your card, with nothing on Chub, is never chosen by itself. Updates go through SillyTavern's `POST /api/characters/merge-attributes` so existing chats remain intact.
- **Embedded Lorebooks:**
  When a card's lorebook lives in World Info, that is the one your chats use. The update says its name, is never chosen by itself, and replaces that World Info too.
- **Optional Avatar Image Update:**
  A new picture on Chub is noticed by the date and the fingerprint its server gives (one small extra request per card, no download). Avatar updates are always unchecked by default. When opted in, the current PNG is backed up before calling `POST /api/characters/edit-avatar`.
- **1-Click Undo Snapshots:**
  Every applied update saves a pre-update snapshot in `user/snapshots/` (up to `30`, auto-pruned oldest-first) including the avatar PNG and the World Info. When you changed something after the update, Undo asks before it replaces that too. Restore from the **History** tab or directly inside a card's diff panel.
- **Manual Linking & Search:**
  Paste any `creator/slug` or `chub.ai` / `characterhub.org` URL, or explicitly click **Search** to find a character on Chub.ai and link it. Ignore cards you don't want checked.

## Privacy & Security

- **Zero AI & zero API keys.** Public Chub metadata works keyless (optional token supported in storage, never logged).
- Outbound requests run **only** when you click **Check Updates**, **Check**, or **Search** — card names and metadata are never sent automatically.
- `safeFetch` validates every redirect hop manually (max 5 hops), blocks private/loopback hosts, restricts hosts to Chub domains, strips sensitive headers on cross-host redirects, and rate-limits per host (`350 ms`).
- PNG `zTXt`/`iTXt` inflation is capped at `16 MB`, and downloaded avatars are magic-byte checked and capped at `15 MB`.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Add-on metadata (`1.0.0`, `minAppVersion: 1.9.0`, uses `files`, `pages`) |
| `main.cjs` | Main-process IPC, scan/check/apply/undo orchestration, snapshot store, safe filename guards |
| `jobs.cjs` | Hands work to one page of the SillyTavern in use (never another install, a read-only copy or a hidden page) |
| `page.js` | SillyTavern page bridge for `merge-attributes`, `edit-avatar` and World Info |
| `png.cjs` | Bounds-checked PNG chunk reader (`tEXt`, `zTXt`, `iTXt`) and V1/V2/V3 field normalizer |
| `scanner.cjs` | `parseChubPath`, `detectCardSource`, and `scanCharactersDir` |
| `diff.cjs` | Exact Chub → Tavern V2 mapper, bounded line diff, `diffCard`, merge/undo payload builders |
| `chub.cjs` | SSRF-guarded Chub.ai public API client, rate limiter, avatar fetcher, bounded batch checker |
| `snapshots.cjs` | Atomic pre-update snapshot store with optional avatar PNG backup & auto-pruning |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Updates / Tracked / Unlinked / History**), diff viewer, Link modal |
