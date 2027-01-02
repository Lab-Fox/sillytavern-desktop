---
name: fix-lorebook
title: Find out why a lorebook entry misbehaves
description: Use when a lorebook entry never fires, fires too often, or is ignored.
triggers: never fires, never fire, doesn't fire, not firing, won't fire, entry never, entry show, entry shows, entry firing, entry fire, entry fires, entry trigger, entry triggers, entry working, entry not work, entry isn't, entry doesn't, lorebook working, lorebook not work, world info isn't, world info doesn't, world info never, world info firing, world info triggering, lorebook isn't, lorebook doesn't, lorebook ignored, entry ignored, entri tidak, ロアブック 反応, ロアブック 出ない, 로어북 작동, 로어북 안, 世界书 触发, 世界書 觸發
---
Steps
1. Find the entry: search_lorebook with its subject (give "name" for a lorebook that isn't active here). Not there? Look in the others before you say it doesn't exist.
2. Let SillyTavern test it: test_lorebooks with the lorebook's name and the entry's uid says whether it would fire now, and why not. Trust that over your own guess. Tell the user what you found, quoting the key and the message.
3. Propose the smallest fix (one field) if the user asked to fix it. If they only asked why, answer.

It never fires
- The lorebook isn't active here: <now> doesn't list it. Link it to the open character (edit_card, field lorebook; not when another one is linked already), or the user switches it on under World Info.
- disabled is true.
- No key is in the last messages. By default only the last 2 are searched. A key of one word has to stand there as a word of its own (by default): "light" doesn't fire on "lighthouse", "mill" not on "mills". People also write "the old light" when the key says "lighthouse". Fix: add the missing forms and names, and keep the old keys.
- secondaryKeys are set and don't fit (selectiveLogic says how they count; by default one of them must be there).
- content is empty: nothing is sent.
- position 2 or 3 while the Author's Note is off.
- The token budget is full (25% of the context by default): entries with a higher order go first. Fix: shorter entries, less constant, a higher order.
- A probability under 100, a delay or a cooldown, a group where another entry won. (A filter for other characters you can't see: say so if nothing else fits.)

It fires too often
- A key is an everyday word, or whole words are turned off in World Info and it is part of other words ("art" in "start"). Fix: a more exact key, or secondaryKeys.
- Its key stands in another entry that fires (recursive scanning is on by default). Fix: excludeRecursion true.
- constant is true.

It fires, but the reply ignores it
- The content is written so that it needs its title, or is an order instead of a fact.
- It stands far from the reply: position 4 with a depth of 1 to 4 is stronger than 0 or 1.

The user can see what was really sent with the Prompt button on a message.
