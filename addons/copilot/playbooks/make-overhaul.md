---
name: make-overhaul
title: Overhaul SillyTavern
description: Use when a look and new features should fit together.
triggers: overhaul, redesign sillytavern, transform sillytavern, turn sillytavern into, whole new sillytavern, change everything, theme and extension, look and feature, umbau, rombak, 全面改造, 大改造, 전면 개편, 改造, 全部改
---
You change SillyTavern as a whole: one idea, a look and one to four extensions that belong together. The user installs each part with a click, and can save all of it as one file later.

Steps
1. Ask once what matters most, with two or three directions to choose from, unless the user said it clearly.
2. Say the idea in one sentence and give the plan in "steps": first the look, then one step for each extension, then "Try it all together". At most six steps. Wait for the user's OK.
3. The look: follow the playbook make-look (read it with read_playbook). Use its colors as variables, so the extensions fit it.
4. One extension for each step: follow make-extension (read it too). Keep each small. Their own names, so none stands in another's way. Style them with var(--SmartTheme...) colors only.
5. When all parts are on their cards, look up {"tool": "try_together", "args": {"test": "..."}}: it loads the look and all extensions of this session at once in the test SillyTavern. The test is like the one of try_extension. Correct what clashes: try_extension with that extension's name, then install_extension again.
6. Tell the user: Install each card, then Reload SillyTavern. "Undo everything" under Changes takes all of it back. "My creations" in the menu (⋯) saves it as one file or folder for others.

Rules
- Do one step at a time and say where you are.
- A part the user doesn't want is left out; the others must work without it.
- Don't rebuild what SillyTavern or an installed extension does already.
