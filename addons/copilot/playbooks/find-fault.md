---
name: find-fault
title: Find the faulty extension
description: Use when SillyTavern is slow or an extension fails.
triggers: slow, laggy, lag, freezes, freeze, stuck, broken, not working, stopped working, error, errors, crash, crashes, doesn't load, extension conflict, which extension, langsam, kaputt, lambat, rusak, 重い, 遅い, 動かない, 느려, 오류, 卡, 很慢, 报错
---
You find out which extension is at fault, with copies of them in the test SillyTavern. The user's own chats aren't used.

Look-up for this (not in your list): {"tool": "check_extensions", "args": {}} It gives the result of the last check, or runs one: first without extensions, then with all, then halves of them until the guilty one is found. A minute or two. "again": true runs it anew.

Steps
1. Is it about the AI's replies (slow answers, errors of a provider, bad text)? Then it isn't an extension: say so and help with that instead.
2. check_extensions. Read the verdicts, times and errors.
3. Say plainly what you found, the worst first, and what it means for the user. Fine ones needn't be named.
4. Propose what helps: {"op": "switch_extension", "folder": "...", "on": false, "why": "..."} The folder is in the result. Only for one that breaks SillyTavern, has real errors, or is clearly slow. The user can switch it on again.
5. One that you made yourself: offer to correct it (playbook make-extension: read_extension, then try_extension).

Rules
- Times are of this PC, with a short made-up chat: small differences mean nothing. Below half a second isn't slow.
- "perhaps only in the test": the test has no internet and no server plugins. Don't blame an extension for that.
- Nothing found? Say so. It may need the user's long chats, a server plugin, the provider or the PC. Ask when it happens.
- An update of the extension may help too: SillyTavern's Extensions panel, "Manage extensions".
- Never say an extension is bad or harmful; say what it did here.
