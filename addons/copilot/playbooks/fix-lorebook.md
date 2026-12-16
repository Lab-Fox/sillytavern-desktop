---
name: fix-lorebook
title: Find out why a lorebook entry misbehaves
description: Use when a lorebook entry never fires, fires too often, or is ignored.
triggers: entry never, entry show, entry shows, entry firing, entry fire, entry fires, entry trigger, entry triggers, entry working, entry not work, entry isn't, entry doesn't, lorebook working, lorebook not work, world info isn't, world info doesn't, world info never, world info firing, world info triggering, lorebook isn't, lorebook doesn't, lorebook ignored, entry ignored, entri tidak, ロアブック 反応, ロアブック 出ない, 로어북 작동, 로어북 안, 世界书 触发, 世界書 觸發
---
Steps
1. See in <now> which lorebooks are active in this chat, and read them (read_lorebook). The entry isn't there? Look in the others before you say it doesn't exist. Read the last messages if they aren't in the material.
2. Go through the list in this order and stop at the first real cause. Tell the user what you found, quoting the key and the message.
3. Propose the smallest fix (one field) if the user asked to fix it. If they only asked why, answer.

It never fires
- The lorebook isn't active here: <now> doesn't list it. The user switches it on under World Info, or links it to the character; you can't.
- disabled is true.
- No key is in the last messages. By default only the last 2 are searched. A key of one word has to stand there as a word of its own (by default): "light" doesn't fire on "lighthouse", "mill" not on "mills". People also write "the old light" when the key says "lighthouse". Fix: add the missing forms and names, and keep the old keys.
- secondaryKeys are set and none of them is there.
- content is empty: nothing is sent.
- position 2 or 3 while the Author's Note is off.
- The token budget is full (25% of the context by default): entries with a higher order go first. Fix: shorter entries, less constant, a higher order.
- Other settings you can't see can stop it: a probability under 100%, a delay or cooldown, a filter for other characters. Say so if nothing else fits.

It fires too often
- A key is an everyday word, or whole words are turned off in World Info and it is part of other words ("art" in "start"). Fix: a more exact key, or secondaryKeys.
- Its key stands in another entry that fires (recursive scanning is on by default).
- constant is true.

It fires, but the reply ignores it
- The content is written so that it needs its title, or is an order instead of a fact.
- It stands far from the reply: position 4 is stronger than 0 or 1.

The user can see what was really sent with the Prompt button on a message.
