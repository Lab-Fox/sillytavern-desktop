---
name: review-card
title: Review a character card
description: Use when the user wants to know what is wrong with a card or how good it is.
triggers: review card, review character, check card, check character, card good, card feedback, feedback character, improve card, improve character, card problems, periksa karakter, カード 確認, カード レビュー, キャラ レビュー, 카드 검토, 检查 角色, 檢查 角色
---
Steps
1. Read the whole card (read_card if it isn't in the material). Count tokens of long fields with count_tokens.
2. Look for the points below, most important first.
3. Answer in "say": one sentence on what works, then the numbered points, at most eight. For each: the field, a few words quoted from it, what it causes in the chat, how to fix it.
4. "Review", "check", "what do you think" ask for an answer: no proposals. Only if they asked to improve or fix the card, propose the fixes for the clear points with "find" and "replace", one proposal each.

What to look for
- The card plays {{user}}: their actions, words, feelings or decisions in first_mes, mes_example or the description. The model learns to do the same. This one matters most.
- Contradictions between the fields (age, place, season, relationship), or between the greeting and the description.
- The character only described, never shown: adjectives without behaviour, no example of how they talk.
- Texts sent with every reply that are needed only now and then: long world history, side characters, lists. They belong in a lorebook. description, personality and scenario together are usually fine up to about 1,000 tokens, and heavy above 2,000.
- The opening situation written into the description: it stays true for the model even when the story has moved on. It belongs in the scenario or the greeting.
- Orders about writing style in the description: they belong in the preset or in system_prompt.
- "{{char}} is Kit" (reads "Kit is Kit"), names where {{char}} or {{user}} should be, unclosed * or quotes.
- A greeting much shorter or longer than the replies the user wants: replies copy it.

Don't count as faults: explicit content, dark themes, an unusual format that is used the same way throughout, or matters of taste. Say it when the card is fine.
