# Auto-Loadouts

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Automatically switches your SillyTavern **Connection Profile**, **Preset**, **Persona**, **Lorebooks**, and **ST Theme** using clean **Chat > Character > Tag > Default** rules — **100% local, zero AI, zero API keys, and zero network requests**.

## Features

- **Strict Precedence with Slot-Level Inheritance:**
  `Chat > Character > Tag > Default` (with optional `priorityOffset` from `-50` to `+50`). Each slot inherits independently from the highest matching rule that configures it, and the **Active Chat** tab shows a provenance pill naming the winning rule for every slot.
- **Supported Slots:**
  - **Connection Profile** (`/profile await=true timeout=2000 ...` — always runs first so API switches before `/preset`)
  - **Preset** (`/preset ...`)
  - **Persona** (`/persona-set mode=lookup ...` — never creates accidental temp names)
  - **Lorebooks** (`keep`, `add`, or `replace`; runs `/world state=off silent=true` before `state=on`)
  - **ST Theme** (`/theme ...`)
- **Capture Current Setup:**
  Turn your live SillyTavern setup into a **Character** or **Default** rule in one click.
- **Safety Guards:**
  - **Pause / Resume** button (plus a quick toggle in the window's Extensions menu).
  - Never auto-applies while SillyTavern is generating a reply.
  - Only sends slash commands for slots that actually differ from the live state.
  - Escapes STscript metacharacters (`\`, `|`, newlines) in names.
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
| `page.js` | SillyTavern page bridge reading live context/options and running slash commands safely |
| `schema.cjs` | Loadout & rule normalization/validation, `st-char-loadouts-v1` JSON import/export |
| `resolver.cjs` | Tag collector, rule matcher, precedence resolver with provenance, minimal diff & revert builder |
| `commands.cjs` | STscript argument escaper and ordered slash command builder |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Active Chat / Rules / Activity**), Rule Editor, JSON modal |
