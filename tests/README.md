# Tests

Everything here runs outside the app build (`package.json` lists the shipped files one by one).

## Quick check

    npm test

Checks the theme CSS checker with hostile samples, and the folder rules, the data-folder logic, the change journal add-ons use, the SillyTavern+ search, usual settings, switches, wheel, Chat Search and prompt helpers (`search.test.mjs`, `plusfind.test.mjs`, `usual.test.mjs`, `plusparts.test.mjs`, `pluswheel.test.mjs`, `textreplace.test.mjs`, `promptops.test.mjs`) and the speed-test chat maker and bench limits (`unit/`; set `ST_TEST_DATA` to keep their temporary folders off C:, Node's own test runner). Needs nothing else.

## Speed (`perf/`)

    node tests/perf/bench.mjs --messages 1000 --name base
    node tests/perf/bench.mjs --compare base smooth
    node tests/perf/bench.mjs --quick
    node tests/perf/load.mjs --name load
    node tests/perf/server.mjs
    node tests/perf/make-chat.mjs --out <file.jsonl> --messages 1000 --min 300 --max 1000 --seed 1

Throwaway clone only (`ST_CLONE`); never a real install. `make-chat` writes a random chat (300–1,000 tokens a message, roleplay marks, same seed = same chat) and refuses paths under a real SillyTavern. `bench` runs the app on a clone with 1,000 messages: open, save, prompt, a streamed reply through `tests/copilot/fake-model.mjs`, typing, scrolling, and "Show more messages"/"Show all"; `--compare a b` prints a table of two saved runs; `--quick` runs only the long-chat part and exits 1 unless the Batch 12 limits hold: typing p95 under 60 ms, scrolling under 1.5 s, no "Show all" block over 200 ms. `load` profiles the first load and three reloads; `server` measures SillyTavern's server with 450 made-up cards and 94 presets. Test data and results go to `.test-runs\` (ignored by git, on the SSD) by default; `ST_PERF_RUNS` overrides it. Do not put it on S: — a hard disk makes loading tests five times too slow. Set `ST_EXE` to test a built app. Delete `.test-runs` afterwards.

## Theme suites (`theme/`)

These start the real app on throwaway data:

    node tests/theme/t3.mjs <exe> <app folder or -> <test data folder> <SillyTavern clone> <output folder>

For a source run, `<exe>` is `node_modules/electron/dist/electron.exe` and the app folder is `.`. For a built app, pass the exe and `-`.

| File | Checks |
|---|---|
| `t1` | theme file route, file: guard, safe start |
| `t2` | top bar |
| `t3` | token contract |
| `t4` | hostile `.sttheme` files |
| `t5` | layers, pausing, GPU use |
| `t6` | theme options |
| `t7` | Theme Studio and creator tools |
| `t8` | scene attacks, with local HTTP and UDP listeners |
| `t9` | example themes and their cost |
| `t10` | languages and startup |
| `t11` | release smoke test |
| `cap` + `pngdiff` | pixel comparison of every screen |

## App checks (`app/`)

These start the app on throwaway data. Set `ST_RUNS` (a folder for test data) and `ST_CLONE` (a throwaway SillyTavern). Set `ST_EXE` to test a built app instead of the source.

    node tests/app/favicon.mjs
    node tests/app/header.mjs
    node tests/app/pages-lang.mjs
    node tests/app/underlines.mjs
    node tests/app/datadir.mjs
    node tests/app/server-start.mjs
    node tests/app/pagekit.mjs
    node tests/app/nozip.mjs
    node tests/app/motion-startup.mjs
    node tests/app/addon-relaunch.mjs
    node tests/app/sidepanel.mjs
    node tests/app/order41.mjs
    node tests/app/faults42.mjs
    node tests/app/addons43.mjs
    node tests/app/capture44.mjs
    node tests/app/greetings45.mjs
    node tests/app/versions46.mjs
    node tests/app/card-image-fixer.mjs
    node tests/app/card-image-fixer-edge.mjs
    node tests/app/card-tracker.mjs
    node tests/app/card-tracker-edge.mjs
    node tests/app/char-loadouts.mjs
    node tests/app/char-loadouts-edge.mjs
    node tests/app/scene-atmosphere.mjs
    node tests/app/scene-atmosphere-edge.mjs
    node tests/app/story-reader.mjs
    node tests/app/story-reader-edge.mjs
    node tests/app/st-access.mjs
    node tests/app/copilot.mjs
    node tests/app/perfmode.mjs
    node tests/app/pluspresets.mjs
    node tests/app/pluslayout.mjs
    node tests/app/mapcoverage.mjs
    node tests/app/plusguide.mjs
    node tests/app/plusbatch17.mjs
    node tests/app/plus17a.mjs
    node tests/app/panels.mjs
    node tests/app/panels64.mjs
    node tests/app/persona67.mjs
    node tests/app/found28.mjs
    node tests/app/found30.mjs
    node tests/app/thinking30.mjs
    node tests/app/snap.mjs
    node tests/app/recorder.mjs
    node tests/app/onewindow59.mjs
    node tests/app/macroguide61.mjs
    node tests/app/sections62.mjs
    node tests/app/copilotpick.mjs
    node tests/app/copilot65.mjs
    node tests/app/workbench66.mjs
    node tests/app/looks67.mjs
    node tests/app/bench68.mjs
    node tests/app/build69.mjs
    node tests/app/repair70.mjs
    node tests/app/overhaul71.mjs
    node tests/app/web72.mjs
    node tests/app/room73.mjs
    node tests/app/tools75.mjs
    node tests/app/settings77.mjs
    node tests/app/talk79.mjs
    node tests/app/bench78.mjs
    node tests/app/hunt80.mjs
    node tests/app/keep81.mjs
    node tests/app/own82.mjs
    node tests/app/chat84.mjs
    node tests/app/chat85.mjs
    node tests/app/chat86.mjs
    node tests/app/modelfit62.mjs
    node tests/app/focus.mjs
    node tests/app/pluspage.mjs
    node tests/app/kind.mjs
    node tests/app/access.mjs
    node tests/app/plus17c.mjs
    node tests/app/plus17d.mjs
    node tests/app/plus17e.mjs
    node tests/app/plus17f.mjs
    node tests/app/graph47.mjs
    node tests/app/plus17h.mjs
    node tests/app/tutorial.mjs
    node tests/app/plus18b.mjs
    node tests/app/plus18c.mjs
    node tests/app/plus18d.mjs
    node tests/app/plus18e.mjs
    node tests/app/calm.mjs
    node tests/app/clicks.mjs
    node tests/app/prompteditor.mjs
    node tests/app/panel52.mjs
    node tests/app/panel53.mjs
    node tests/app/pane54.mjs
    node tests/app/list55.mjs
    node tests/app/rivals56.mjs
    node tests/app/still57.mjs
    node tests/app/later.mjs
    node tests/app/promptsafe.mjs
    node tests/app/chatscreen.mjs
    node tests/app/people.mjs
    node tests/app/search.mjs
    node tests/app/searchsafe.mjs
    node tests/app/aipanel.mjs
    node tests/app/aisafe.mjs
    node tests/app/presetsettings.mjs
    node tests/app/settingsmaker.mjs
    node tests/app/settingskeep.mjs
    node tests/app/peoplesafe.mjs
    node tests/app/nativepins.mjs
    node tests/app/themeicons.mjs
    node tests/app/keptready.mjs
    node tests/app/perftray.mjs
    node tests/app/addon-update.mjs
    pwsh -File tests/app/portable-second.ps1 -Exe <portable exe> -Run <empty test folder>

`modelfit62` covers Default at the sliders, the settings hidden for a model, the levels of Reasoning Effort, a refusal and the co-pilot's way in, with every service made up in the page: each request is caught there and compared with what SillyTavern itself would send. `--shots <folder>` takes pictures, `--dump <file>` writes the caught requests for a look at what SillyTavern's server makes of them. `copilotpick` picks parts of a card, a preset, a lorebook and the chat for the co-pilot and reads what goes out (a fake model). `sections62` opens and closes sections of the prompt list, by mouse and by key: the panel has to stay where it is. `macroguide61` runs every example of the guide "Macros" through SillyTavern's own engine (what the guide says the AI gets has to come out word for word), then the guide itself at a prompt and in the large editor. `prompteditor` covers the one prompt editor with real clicks, keys and dragging: list, text, several at once, sections, undo, what is sent, the graph inside it, the ways in from SillyTavern's own list, the large editor behind ⛶, and off. `later` covers that the prompt list, the editor and the graph go into the page only when they are used: closed and pinned panel, the graph from anywhere, the switch, a reload. `still57` covers that the page itself never slides away when a row is brought into view, and comes back when something else moves it. `rivals56` covers prompts that don't go together: the question, the sign, marking, the hint, the maker's own rules, Quick settings, the graph and copying to another preset; it also looks at pixels whether every row is drawn. `list55` covers the looks of the list in a theme that lets its picture through, the role before each name, prompts that are not linked, quotes after a lone `<` and a chat that goes back after the wheel. `pane54` covers the list and the text together with everything else that changes the same preset (Quick settings, an extension, SillyTavern's own regex panel), Undo across them, the icons under the mouse, dragging past the edge, the panel pinned on the right and the room of the chat. `panel53` (and `tests/unit/panel53.test.mjs`) covers the Batch 53 non-modal docked pane beside the Presets prompt list: placement, no duplicate list, live row switch and arrow-key follow, resize persistence, whole page, Graph expand/return, narrow overlay, and closing the Presets panel. `promptregex` covers the regexes there: our rules against SillyTavern's own engine, the line at a prompt, that nothing done to a prompt changes a regex, the list, sorting, Undo, Save, SillyTavern's own panel afterwards, the place in the chat, copying along. `presetcame` (and `tests/unit/presetcame-page.test.mjs` with a stand-in for SillyTavern, for orders and failures) covers how presets came: imported, first seen, saved, renamed, duplicated, deleted, one's own copy, another device, only a part of a file, and "As it came" in both prompt lists. `listkeys` covers the keys known from Windows in the prompts, regexes, presets and chats, and prompts through the clipboard (it writes to the clipboard of the screen it runs on). `versionregex` covers regexes that are only for one version of a prompt, putting several prompts into one and taking one out again, copying versions to another preset, Export and Compare. `presetupdate` covers updating a preset: the import window, Details, Undo, "Back to", new ids, after SillyTavern's own import, between two installed ones, one the app didn't see coming, and what follows a new name. `promptversions` covers versions of a prompt with real clicks and keys: the branch, looking before switching, new, rename, delete, the notice at the original, Undo to the letter, Save, and the same in SillyTavern's own list with its Duplicate and Delete. `regexattach` covers regexes attached to a prompt: moved, deleted, duplicated and copied with it, the notices, Undo to the letter, Save, a pattern that hangs. `regexmaker` covers making one: when "+ Regex" shows, the two questions, before and after as SillyTavern draws it, a text of one's own, a pattern that is broken or hangs, the fields of a regex, Undo, a preset without any. `regexkeep` covers one's own regexes and a new version of the preset: same name, other name, the import window, renamed, deleted, saved under another name, one's own copy again, replaced on another device. `copilotregex` covers a regex proposed by the co-pilot (fake model): the card, Apply, an edit, Undo to the byte, and the ones that never get a card. `promptsafe` covers what must not go wrong there: text or names lost while typing, saving or switching, Undo that takes back too much, a press that is no drag, a field that is redrawn under the large editor, and Undo of a deleted message (its number, its swipes, a message being edited). `clicks` does everyday jobs with the mouse and counts the clicks (made-up AI on port 20146). `calm` counts the buttons and words on each screen of SillyTavern+ against a budget (`--shots <folder>` keeps pictures), and checks that windows close each other and that the chat is a page of readable width. `search` covers the one search box with a real keyboard and mouse: the best of each kind, this chat, other chats, lorebook entries, the fields of the service in use, late answers, the small bar and replacing, and its speed with 500 characters and 3000 messages. `searchsafe` covers what must not go wrong there: Enter pressed twice while replacing, the chat changing under a replacement, SillyTavern taking the focus for its message box, late lines, two lorebooks, hidden messages, dialogs, and every combination of switches. `aipanel` covers the AI's small panel, what it sends (to a made-up AI on port 20130), the dot for unsaved changes over a restart, and the preset window. `settingsmaker` covers making them in the prompt editor with real clicks and keys, the warnings, and the example preset in `docs/examples` (made-up AI on port 20134). `settingskeep` covers settings out of a preset that only uses `setvar`, choosing between its prompts, and a new version of a preset that keeps one's values, in all three ways to import (made-up AI on port 20135). `presetsettings` covers the settings a preset maker marked: shown, changed, saved, what the AI gets, and that it gets the same with SillyTavern+ off. `aisafe` covers what can go wrong there: a Save that fails, work on another preset, a model with lower limits, an add-on that asks in the middle of a reply, small windows, the keyboard. `people` covers the characters and chats: the start page, last words, day names, rename, pins, search, filter, the + menu, the card, groups, extension icons, opening where you stopped, 500 characters within 100 ms, and off; it makes its own characters and deletes them. `chatscreen` covers the chat itself: panel titles, the + and ⋯ menus, the star, right-click, day names, the memory line, editing, who is writing, the text box with and without an AI (a stand-in on localhost), narrow windows, and that off gives everything back. `nativepins` pins panels in SillyTavern itself: they open one at a time while SillyTavern+ is on, and the pins are back when it is off.

`datadir` (built app only, see below) covers where the app keeps its data and moving it; `favicon` covers the tab icon (http, HTTPS, another site, too big, not a picture), `header` the page titles in every language, `pages-lang` every page and Settings tab at 820 and 1024 px in other languages (nothing leaves its card, no sideways scrolling, no script errors, new strings translated; `LANGS=ja,zh-CN` by default, with a control that must be caught), `recorder` the recorder of the Developer app, with a chat, a character and a lorebook full of words that must not be in its files (`--dev` with a built app whose version has `-dev`), `snap` how long a click takes until the picture changes, with a long chat, 172 prompts and 211 lorebook entries (run it alone: other tests beside it make it slower), `lore32` the lorebook as a list (`--part 1` list, entry, saving; `--part 2` which lorebook, where it is used, Try, others that write), `lore33` the entry beside the list and several at once (`--part 1` one entry, narrow and wide, others that write; `--part 2` several, titles, other lorebooks, clipboard), `found36` what the second hunt found with large amounts (the prompt list of the panel, the graph, the + menu, Ask mode), `editor35` the prompt editor with more room, regexes in plain words, versions with a star (two halves; `--part 1|2`), `found34b` what the review of 2026-12-26 found in the pages (its other half: `tests/unit/found34b.test.mjs`), `chatbar34` the chats in the header (`--part 1` the list: find, open, rename, delete, New chat; `--part 2` ⋯, persona, Alt+X, export, saved connections), `params31` the extra parameters that belong to a model (`--part 1` the row and the editor, `--part 2` connections and requests; NanoGPT is played by the page), `models83` the list of models there (600 of them: wheel, search, keys, several), `found28` what the user found in daily use (no switch in any panel goes away under the hand, the pin, a prompt opens at its beginning, the row under a message with "Expand message actions", the chat's name in the header, no field too narrow to read), `found30` the header that hides by itself, panel widths, Enlarge and the names in lorebooks, `thinking30` the area of the AI's thoughts and the thinking format of a preset (with a stand-in for the AI; NemoPresetExt is off there, `--others` leaves it on), `panels` the usual settings first (each panel: no label without its control, "All settings" and back, what was changed or comes from an extension stays, folding, the ⓘ, off means off), `focus` Focus (Alt+Z, + and Esc, both edges, panels over the chat, a pinned one, at start, without the strip), `kind` Batch 27 (the card "Things moved", the small line, ×2, errors in plain words with a fake AI, unsent texts per chat and after a restart, deleted chats and presets that come back, off means off), `access` names, contrast, small screens, zoom, motion and the Tab key in every window, `pluspage` the page SillyTavern+ (every switch, reset, what was switched off before, Home and the wheel for new users), `underlines` the spellchecker on a new profile, `portable-second` a second launch of the portable, `server-start` two starts at once (one server, Stop reaches it) and quitting with the server running (it only counts and cleans up servers started with `--port 8123`), `pagekit` the smooth page part (off from start leaves SillyTavern's DOM, on by default with 60 shown messages, live off/on without a reload, custom switch, read-only tab, other pages not possible), `nozip` the app's own SillyTavern asked for unzipped answers (control: the server zips when gzip is accepted; own page fetch arrives whole with no content-encoding; another server on this PC keeps its header), `perfmode` the performance modes (Home drop-down and honest menu with this PC's line, Off/Auto/High/Custom, live page switches, server values at next server start with `needsRestart`, Custom dialog with this PC's limits and low-memory warning, Back to Auto, real server cache/heap/priority/affinity, extra servers, graphics-card ask and app restart), `pluspresets` the SillyTavern+ preset library (500 OpenAI presets with odd names, picker opens on SillyTavern's own select and stays under 50 ms, search/keys, details with stats, prompt tokens and notes, Sort for me preview/apply/undo, folders and nesting, drag/ctrl-click/menu, rename/duplicate/delete/export/import through SillyTavern's own functions, unsaved-change dot and Save/Switch without saving/Cancel, all preset kinds, same name in two kinds, NemoPresetExt and preset-cards installed, Connection Manager switching a profile's preset, launcher profile switch, and the SillyTavern+ switch on Home and the SillyTavern window menu off and on without a reload), `pluslayout` the SillyTavern+ layout (strip order and names, icons only at 820 px with the chat beside it, drawers docked beside the chat one at a time with the dragged width remembered and a second pinned on the right, quick bar chips switching Connection/Model/Preset/Persona/Lorebooks in two clicks, the preset chip opening the Batch 14 picker, options menu groups, extensions heading, message buttons on hover with names, "to the end", body class and CSS on and off, look-changing features refused once with the page untouched, and drawers opening as fast with the layout as without, measured), `mapcoverage` opens every drawer of a throwaway clone and compares the controls with `guide/map.json`: every drawer, group, main button and SillyTavern+ control must have an entry and the big drawers at least 90% of visible controls, with no entry left without a control; it prints unmapped controls and stale entries (the work after a SillyTavern update; run it on the pinned clone and a newest one) and writes `mapcoverage-report.json` in `ST_RUNS`, `plusguide` Ask mode (the top bar's magnifier-with-question-mark button, Shift+F1 and the window menu checkbox; hovering frames any control and announces it, clicking explains it from the map with a docs link and never presses it - page, SillyTavern+, top bar, side panel button, right/double/middle click, keys, submit and drag all held; mapped entries and own `data-guide` controls; controls not in the map show their own tooltip, label, heading, extension and a docs search; "More in the documentation"/"Search the documentation" open the browser; "Ask the co-pilot" only with the add-on, opens its panel and fills the question without sending; Tab/Enter/Shift+Tab, live regions, 150% zoom, a small window, SillyTavern's own popup with the frame painted above its backdrop, an extension frame shielded and explained as a whole, and Ask mode moving to a new tab and ending with Escape), `plusbatch17` SillyTavern+ Batch 17 (strip Find button, `Ctrl+Shift+K` toggle and focus restoration, control `Ctrl+K` untouched, everyday words like "shorter replies" opening the drawer/scrolling/flashing, expanding collapsed inline-drawers, presets/characters/open-character chats/lorebooks/draft-preserving slash commands; Chats card in Characters listing open-character and <=10 recent chats with pinned chats first and switching chats; per-piece switches under `"SillyTavern+ …"` on Home and in the window menu, partial updates, picker-only, quick-bar-only clearing open drawers with preset fallback, strip-only, and master off tearing down cleanly without reload), `plus17a` SillyTavern+ Batch 17A (dynamic `--stdesk-form-h` scroll-end tracking and single hover label without double native `title` tooltips, live `allowCustomCss` opt-in without reload, searchable `>8`-item quick-bar dropdowns with keyboard selection, narrow quick-bar `•••` overflow menu, Context Token Meter & read-only Dry-Run Prompt Inspector with zero API calls, upgraded Chats card with `+` New Chat, filter, Pin/Unpin, inline Rename and Find integration, and Preset Library note search, manual drag-to-reorder with Undo, and 2-preset side-by-side Compare modal), `plus17c` SillyTavern+ Batch 17C Radial Pie Wheel (quick right-click and text-input right-click leaving native `contextmenu` untouched, holding RMB opening the 8-slice SVG radial wheel and suppressing only that release's `contextmenu`, angle selection and action execution on release, center deadzone and Escape cancel, Ask mode and `data-stdesk-no-wheel` guards, Customizer modal with live SVG preview, 4/6/8 slice switcher, `insertCommand` non-sending action, persistence in `plus/wheel.json`, Reset defaults, and live off/on without reload), `plus17d` SillyTavern+ Batch 17D Chat Search & Replace (top-bar `#btnSearch` toggle, `Ctrl+F`/`Ctrl+H` shortcuts and IDE-focus routing, live CSS Custom Highlight API highlighting with zero DOM mutation, Match Case / Whole Word / Regex / invalid-regex / Speaker / All Swipes / Hidden scopes, AI Slop Watchlist persistence in `plus/slop.json`, busy-guard refusal, Replace All with Preserve Case `AB`, `changes.js` `.jsonl` backup creation, 1-click Undo byte-identical restore, and live off/on without reload), `plus17e` SillyTavern+ Batch 17E Prompt Manager Pro (overhauled searchable & grouped Prompt Selector intercepting the native `<select>` without removing it, `Ctrl+Click`/checkbox multi-select + Floating Bulk Action Bar + bulk toggle/move, right-click context menu without Radial Wheel clashes + Cross-Preset Migration without switching presets + `changes.js` backup & 1-click Undo, sticky body/macro filter toolbar + Compact density + Quick-Jump pills + Virtual Collapsible Sections persisted in `plus/prompt-groups.json` without touching preset JSON, and live off/on without reload), `plus17f` SillyTavern+ Batch 17F Universal Prompt & Macro IDE (verifies CodeMirror 6 stays unloaded on startup until first IDE open, universal IDE launcher buttons attach across writing surfaces, Prompt Edit popup embeds CM6 IDE with always-on Find & Replace, `data-macros-autocomplete="hide"`, live textarea sync, linting diagnostics, and zero-mutation read-only Dry-Run Preview, Universal IDE modal opens for Persona with embedded Find & Replace and `Apply & Close` sync, and live off/on without reload), `quick51` (AI icon, Quick settings, switches of prompts), `panel52` (Batch 52 one list: our prompt editor list mounted before the hidden ST list, 5-control toolbar, hover/focus 4 inline icons with amber version & regex badges, unified row menu, `Move to…` + Undo, Quick settings sync, `+ Add`, `⋯` menu, Compact list, external `promptManager.render()`, WhiteLotus lock forwarding, 160-prompt speed, Text Completion hide, clean Off/On; unit half: `tests/unit/panel52.test.mjs`), `capture50` (F8: choosing, moving, numbers, own notes), `chatwheel49` (the wheel moves the chat, also when something keeps it still), `graph47` Batch 47 calm 3-column Prompt Graph (fixed columns for sources/variables, send-order prompts across 3 stages, and inspector/problems; lines only on hover or click plus `Show all lines`; folded off prompts; draggable section boxes reordering `prompt_order`; orphan section removal via `.frame-tidy`; 1-click repairs with Undo for read-before-write, missing scenario, and duplicates; search, drag-to-wire variables, dry run, duplicate, preserved legacy `positions`/`reroutes`/`viewport`/`color` keys, and 160-prompt stress test at 1280×800), `plus17h` SillyTavern+ Batch 17H Final Overhaul Audit (verifies Home `#plusPop` exposes all 9 granular switches with updated labels, zero startup cost with CM6 & Node Studio unloaded at launch, every individual SillyTavern+ piece toggles off/on live with clean DOM teardown and zero reload, and master off cleanly removes all 9 ST+ parts and hosts), `tutorial` Batch 18 Interactive Tutorial (verifies the one-time welcome question with Try SillyTavern+ preview & live toggle, waiting while SillyTavern's onboarding dialog is open, the tour of 4 steps working with SillyTavern+ on and off, automatic drawer opening, live Done badges, offline notes without AI calls, pause & exact-step resume, Skip tour & zero startup DOM after reload, the "Yes, I know my way" Ask-button hint, reopening via Settings `D.showTutorial()`, and zero auto-prompt on read-only tabs), `plus18b` the settings shown follow the connection (Chat or Text Completion: hiding Text Completion formatting/presets/APIs and Find items in Chat mode, hiding Chat Completion UI/presets/Prompt Manager/Node Studio and Find items in Text mode while updating the Context Meter, auto-syncing on external `#main_api` changes, launcher `#plusCompletionMode` sync, and clean live restore on SillyTavern+ off), `plus18c` Batch 18C Review #2 Polish (verifies Text Completion Model chip never shows stale Chat model, Preset Library Kind Switcher hops between Text/Context/Instruct/System in Text mode, Radial Wheel shows a friendly mode toast when triggering Prompt Studio in Text mode, Chat focus filters `/instruct` slash commands out of Find, and Tutorial/Guide cards adapt to light themes), `plus18d` Batch 18D Tier 3 Expansions (verifies Prompt Studio Snapshot Diff against baseline & Pin Snapshot plus standalone SVG/PNG diagram export, Chat Search 1-click "Scan all" watchlist batch scan with ranked hits & Undoable replace), `plus18e` Batch 18E Preset Picture Icons & Portable Preset Cards (verifies setting/clearing preset icons stored in `<userData>/plus/preset-icons/` and displayed across Preset Library, Details, Quick Bar & Node Studio without altering ST preset files, selective Export dialog checkboxes for `.png` Preset Cards & `.json` Standard Presets, importing a SillyTavern+-exported `.json` with extras into regular vanilla SillyTavern with SillyTavern+ OFF, selective Import dialog with preview/checkboxes stripping extras before saving clean JSON via ST's PresetManager, partial icon-only import, and orphan icon cleanup), `themeicons` Batch 18F-A Dynamic Theme-Aware Icons & Emblems (verifies new crisp 256×256 nine-tailed fox emblem on Launcher & Top Bar `#barLogo` in Fox theme, live switching to SillyTavern logo across Launcher & Top Bar when switching to SillyTavern theme, restoring Fox cleanly, `#barLogo` focusing the Launcher window, and `data-guide="bar-logo"` Ask mode coverage), `keptready` High's kept-ready hidden window (server and page ready after idle, muted and guarded: no sound/pop-ups/questions; 4 GB free floor; Open in under a second without reload; closing re-arms; Off/Stop stop, Start/Open unblock; Auto needs "start the server with the app"; Custom switch), `perftray` tray and phone access with High (tray Open/Minimize/Restore/Stop/Start while kept ready, phone access on makes the server listen for the LAN, a plain phone request gets unmodified SillyTavern while the app's page keeps its parts), `motion-startup` the Theme animations setting from the first moment, `addon-relaunch` an add-on restarting the app (same data, switches kept; with `ST_EXE` + `ST_PORTABLE=1` also through the portable exe), `sidepanel` add-on side panels (bar button, docking, the bridge both ways, resize and its limits, tab switches, reloads, full screen, the profile and quit events), `st-access` add-ons reaching SillyTavern (API requests, a server restart, user accounts on, the named page functions, streamed generation through a Connection Profile pointing at `tests/copilot/fake-model.mjs`: order, no preset prompts sent, Stop, a reload mid-request, Connection Manager off, the change journal through an add-on; it adds a test profile and points the clone's Chat Completion connection at the fake model), `copilot` the co-pilot add-on in its panel (profiles and where they send, a streamed reply, the request it makes, Stop, a failed reply, sessions, lookups, proposals, applying and undoing changes to cards, lorebooks, the open chat, personas and presets, the guard, Apply all, the Changes view, the server stopping and starting, a read-only tab, a profile switch; `SHOT=<png>` and `SHOT9=<png>` save pictures of the panel), `picture38` a picture large beside the chat (place, size, zoom, keep, message pictures), the background beside and behind the text, windows of extensions and the figure of Expressions, jQuery's rules (49), `translate39` marked words translated: the button, the box, the right-click menu, Replace and Undo, our editor, dialogs, errors (53; a stand-in answers, nothing leaves the PC), `sent40` what the AI really gets, word for word against SillyTavern's own code and a stand-in service, the meter, "What is sent", the pictures for settings (30), `sidepanel-frames` frame times of the real SillyTavern page with a side panel open and closed (`ST_REAL=<folder>`; `PANEL=copilot` for the co-pilot's panel).

`datadir.mjs` needs a built app (`ST_EXE`; add `ST_PORTABLE=1` for the portable exe): it runs without `--user-data-dir` and with fake "%APPDATA%" folders in `ST_RUNS` (`ST_DESKTOP_APPDATA`), so a real install's data is never read.

## Installer (`installer/`)

    pwsh -File tests/installer/sidebyside.ps1 -New <new Setup.exe> -Old <old one-click Setup.exe> -Root <empty test folder>

Build both with `-c.appId=com.fox.sillytaverndesktop.test "-c.productName=ST Desktop Test"`, and the old one with `-c.nsis.oneClick=true` and an Open-with id of its own. Every install gets an explicit folder: a one-click default would be the real app's folder. It checks the folder page (suggestion, refused Windows folders, no admin prompt), install, update, uninstall, an old one-click install updating, moving to another folder, and that the real install is untouched.

## Writing helper (`writing-helper/`)

`lexcheck.cjs` and `audit.cjs` test the word engine. Put the public word lists (the Hunspell zip and `en_50k.txt` from the add-on's downloads) in a folder and set `ST_WORD_LISTS` to it. `maintest.cjs` runs `main.cjs` with a stand-in app.

`editor.mjs` times the frames around SillyTavern's big editor with the add-on off (the control) and on, in turns. `suite.mjs`, `heavy.mjs`, `stale.mjs` and `marks.mjs` drive a running test copy through its debug port (9444), with the add-on on and a page of a throwaway SillyTavern open. `quit.mjs` closes that copy through its inspector port (9244); set `ST_TEST_DATA` to its data folder so it can confirm it closed the right one.

Run `stale.mjs` before `suite.mjs` in a fresh test copy only if you restart in between: after `stale.mjs`, one `suite.mjs` check fails the same way with every version (state left behind). On a real install, `heavy.mjs` and `editor.mjs` take the test character's name and stop as soon as another character is open: the page can reload and open the last real chat.

## Rules

- Always use a separate `--user-data-dir` and a throwaway SillyTavern clone. Keep both off the C: drive where you can.
- Never run the installer on a PC where the app is installed for real: it replaces that copy.
- Never press Enter in SillyTavern's chat box in a test: it calls the AI provider.

## The closed page for plugins

`notes96` covers the chat width as one smooth scale (real mouse on the slider, typed numbers, a new start, **Automatic**), the X in every add-on panel, one that knows nothing of it too, and Scene Atmosphere (edit a built-in theme, undo it, how it works); `--shots` keeps pictures in `ST_RUNS`.

### The seat test (`seat/`): an agent in the model's place

Run it before and after every change to how Co-pilot works with a model (its instructions, tools, results, limits, summaries). Unit tests show that the code does what we meant. This shows what it is like for a model that knows nothing about it.

    node tests/seat/run.mjs --seat <folder>             the app, a throwaway SillyTavern, and a user who writes seven messages in one session
    node tests/seat/seat.mjs <folder> next              the agent: waits for the next request and prints what is new in it
    node tests/seat/seat.mjs <folder> reply <file | ->  the agent: answers it

`run.mjs` plays the user: it sends the messages of `world.mjs`, applies the cards, picks the first answer, and at the end checks in SillyTavern what is true now (`log.txt`, "9 of 12"). The requests are the real ones of the app. `--context` sets the size of the context (500,000), `--only 1,2` takes some of the messages, `--auto` switches on "Apply changes by itself". Nothing reaches an AI provider: the chat's own AI is made up, too.

The agent must be a fresh one that hasn't seen this project: start it without project notes, and tell it only how to use `seat.mjs`, to do the user's jobs as well as it can, and to report at the end what confused it, held it back or was missing, with the number of the request. Give it no other tools and no hints. Then fix what it reports and run another fresh agent: one that has seen the first run knows too much.

`agents.mjs` does all of it for several models, one after the other, and writes a table and their reports:

    node tests/seat/agents.mjs --out <folder> --start "<a command that starts run.mjs with --seat {seat}, and returns>" claude:claude-opus-5-6:high claude:claude-haiku-5-5:high agy:gemini-helium-high

`claude:<model>:<effort>` uses Claude Code without its customizations (`--safe-mode`), `agy:<model>` the Antigravity CLI (`--agy-settings` is a file that allows the command of the test). Each agent works in an empty folder of its own, with `prompt.md` as its only instructions. One that ends its turn too early is sent on, and the table says how often. Use a strong, a middle and a small model: each of them trips over other things.


`node node_modules/electron/cli.js tests/sandbox/main.mjs` runs `sandbox.js` in a real Electron without the app, and tries to get out of it: a server on this PC stands for "outside" and must never be asked. In the app, `plugins92` covers a plugin from being made to being deleted, `skills91` skills in the open format, and `mem88` long notes, the size of memory and house rules.
