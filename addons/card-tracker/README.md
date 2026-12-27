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
- **Gentle with Chub:**
  **Check Updates** asks about one card every few seconds, at most 100 an hour, in the background, the longest not looked at first. A card that was answered within a week isn't asked about again (**Check** on the card does it at once). Answers are kept, also when the app closes; a check that was going on goes on at the next start. When Chub says "too many", the add-on stops at once, says until when Chub is closed, and asks nothing before. Without internet it tries again after 1, 5 and then every 15 minutes.
- **What is yours stays yours:**
  When the creator hasn't touched a card since it came to you, the differences are most likely your own work: it says "Probably your changes" and is no update. (SillyTavern gives a card the date of its import: an older file you imported later looks the same. Open the card to see the differences.) A lorebook Chub doesn't give isn't one either.
- **Two versions (Yours / Creator's original):**
  Once a card's original is known (automatically when it matches Chub or when Chub hasn't changed since the card arrived, or after your first per-part update), Card Tracker keeps the texts of the **Creator's original** beside **Yours**. Use the **Yours | Creator's original** switch on the card at any time (chats use the active one). Updates go into **Creator's original** first; **Yours** automatically keeps edits you made (including Batch 45 greeting cleanups, marked **Cleaned up**), and asks **Keep mine / Take theirs / Compare** whenever both sides changed the same part. You can even click **Update original (keep mine)** to store the latest Chub version without touching a word of yours.
- **Optional Avatar Image Update:**
  A new picture on Chub is noticed by the date and the fingerprint its server gives (one small extra request per card, no download). Avatar updates are always unchecked by default. When opted in, the current PNG is backed up before calling `POST /api/characters/edit-avatar`.
- **1-Click Undo Snapshots:**
  Every applied update saves a pre-update snapshot in `user/snapshots/` (up to `30`, auto-pruned oldest-first) including the avatar PNG and the World Info. When you changed something after the update, Undo asks before it replaces that too. Restore from the **History** tab or directly inside a card's diff panel.
- **Manual Linking & Search:**
  Paste any `creator/slug` or `chub.ai` / `characterhub.org` URL, or explicitly click **Search** to find a character on Chub.ai and link it. Ignore cards you don't want checked.

## Privacy & Security

- **Zero AI & zero API keys.** Public Chub metadata works keyless (optional token supported in storage, never logged).
- Outbound requests run **only** after you click **Check Updates**, **Check**, or **Search**. A check you started goes on in the background, also after a restart, until it is done or you click **Stop**.
- `safeFetch` validates every redirect hop manually (max 5 hops), blocks private/loopback hosts, restricts hosts to Chub domains, strips sensitive headers on cross-host redirects, and keeps a distance between requests.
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
| `chub.cjs` | SSRF-guarded Chub.ai public API client, rate limiter, avatar fetcher |
| `checks.cjs` | The pace, the queue of a long check, and which cards are due |
| `remotes.cjs` | What Chub said about each card, kept in `user/chub/` |
| `versions.cjs` | Two-version store (`user/versions/`; records of cards that are gone go to `kept/`) and the 3-way merge planner |
| `twoversions.cjs` | The switch between the two: your text is on the disk before the card is changed, a switch that was cut off is finished by the next click, nothing you wrote is thrown away |
| `snapshots.cjs` | Atomic pre-update snapshot store with optional avatar PNG backup & auto-pruning |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Updates / Tracked / Unlinked / History**), diff viewer, Link modal |
