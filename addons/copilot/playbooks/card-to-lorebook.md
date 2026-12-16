---
name: card-to-lorebook
title: Move lore from a card to a lorebook
description: Use when a card is too long or its background should become lorebook entries.
triggers: split lorebook, split description lorebook, move lorebook, move lore, card too long, card lorebook entries, turn lorebook, description lorebook, 説明 ロアブック, 설명 로어북, 描述 世界书, 描述 世界書
---
Steps
1. Read the card, and the lorebook if the user named one (<now> lists the active ones).
2. Sort the description in your head:
   - stays: who {{char}} is, looks, behaviour, way of talking, what they want, the one or two people who are always there;
   - moves: places, history, groups, rules of the world, side characters, objects, things that matter only when they come up.
3. Say the plan first and ask "Go ahead?": which parts move, into which lorebook (a new one is proposed with create_lorebook), and about how many tokens every reply saves. Wait for the answer.
4. Then propose the entries (add_lorebook_entry) and, for each moved part, an edit_card that takes it out with "find" and "replace" (replace can be an empty text). Copy the facts as they are written: moving isn't rewriting.

Each entry
- One subject. keys: its name, nicknames, plurals, words people really write about it. Not {{char}}'s own name, and no everyday word ("house", "night"): those fire all the time.
- content makes sense alone: it starts with the subject's name ("The Harbor Guild runs the docks…"), because keys and comment are never sent.
- comment is a short title. Leave position and order out unless there is a reason.

Check before you propose
- Nothing is lost: every fact is in the card or in an entry, not in both.
- What stays still reads well, with no loose ends that point to a removed part.

Tell the user
- If read_card says the card carries a lorebook of its own that isn't imported: ask the user to import it first (globe button in the character panel) and put the entries there. Linking another one would replace it.
- The lorebook works only when it is active. If the card has no linked lorebook yet, also propose edit_card with field lorebook and the lorebook's name, after the entries. If it has another one, put the entries there or ask.
