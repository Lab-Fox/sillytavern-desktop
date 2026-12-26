# Auto-Loadouts

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Automatically switches your SillyTavern **Connection Profile**, **Preset**, **Persona**, **Lorebooks**, and **ST Theme** using clean **Chat > Character > Tag > Default** rules — **100% local, zero AI, zero API keys, and zero network requests**.

## Features

- **Strict Precedence with Slot-Level Inheritance:**
  `Chat > Character > Tag > Default` (with optional `priorityOffset` from `-50` to `+50`). Each slot inherits independently from the highest matching rule that configures it, and the **Active Chat** tab shows a provenance pill naming the winning rule for every slot.
- **Supported Slots:**
  - **Connection Profile** (always first: it brings a preset of its own, and a preset in the rule wins over that)
  - **Preset**
  - **Persona**
  - **Lorebooks** (`keep`, `add`, or `replace`)
  - **ST Theme**
- **What Was There Before Comes Back:**
  A rule's settings stay as long as a rule wants them. In a chat no rule is about, each slot goes back to what it was before. What you change by hand in between stays yours. A persona that SillyTavern itself has locked to a chat or character is left alone. A connection that wasn't saved as a profile can't come back by itself: the add-on tells you.
- **Exact Names:**
  Values are set by their exact name. When a preset, profile, persona, theme or lorebook of a rule is gone, the add-on says so instead of taking a similar one.
- **Capture Current Setup:**
  Turn your live SillyTavern setup into a **Character** or **Default** rule in one click.
- **Safety Guards:**
  - **Pause / Resume** button (plus a quick toggle in the window's Extensions menu).
  - Never applies while SillyTavern is generating a reply; it waits until the reply is done.
  - Applies once when a chat is opened. When the same chat loads again, your own choices stay.
  - **Unsaved changes:** with SillyTavern+ on, a preset with changes you haven't saved is never switched away; the add-on asks you to save it first. Without SillyTavern+ such changes are lost, as with every switch in SillyTavern. Your Custom CSS is put back with your theme; other unsaved changes of a theme's colours are not.
  - Only touches slots that actually differ from the live state.
- **Activity Log & 1-Click Revert:**
  Keeps the last `25` apply/revert entries with exact prior values so you can restore only the slots that changed.
- **JSON Import / Export:**
  Back up or share rules using the `st-char-loadouts-v1` JSON format (Merge or Replace).

## Privacy

- **100% local.** No outbound HTTP requests, no AI calls, and no API keys.
- All rules and activity history stay inside the add-on's own storage.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Add-on metadata (`1.0.0`, `minAppVersion: 1.9.0`, uses `pages`) |
| `main.cjs` | Main-process rule storage, event dedupe, Pause/generating guards, Capture, Activity/Revert, IPC |
| `jobs.cjs` | Hands work to one page of the SillyTavern in use (never another install, a read-only copy or a hidden page) |
| `page.js` | Reads SillyTavern's state and sets values in it, by exact name, checking each |
| `schema.cjs` | Loadout & rule normalization/validation, `st-char-loadouts-v1` JSON import/export |
| `resolver.cjs` | Tag collector, rule matcher, precedence resolver with provenance, minimal diff & revert builder |
| `steps.cjs` | A plan as steps for the page, in the right order |
| `carry.cjs` | Remembers what was there before a rule, and says what goes back |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Active Chat / Rules / Activity**), Rule Editor, JSON modal |
