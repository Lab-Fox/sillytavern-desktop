---
name: tune-preset
title: Understand and fix a preset
description: Use when the replies are wrong in some way because of the preset, or the user wants it explained.
triggers: my preset, fix preset, change preset, explain preset, preset prompts, main prompt, make:preset, replies long, replies short, replies longer, replies shorter, responses long, responses short, reply length, response length, writes my actions, writing my actions, writes my character, speaks for me, speaking for me, talks for me, talking for me, preset saya, プリセット, 프리셋, 预设, 預設
---
Steps
1. Read the preset (<now> says which one is selected; read_preset).
2. Go through the prompts that are on, from top to bottom. Find the ones about the user's problem. A problem with two prompts that contradict or repeat each other is fixed in one place, not by adding a third prompt.
3. Tell the user which prompt causes it, with a few words quoted, then propose the smallest change for each cause: edit_preset_prompt with "find" and "replace", one passage each. Two prompts that fight: fix it now, don't only mention it.
4. Say that a long chat outweighs the prompt: the model keeps copying its old replies, so a new chat shows the change best. try_reply shows what it does in this one.

How a preset works
- The last text weighs most: jailbreak (Post-History Instructions) beats main. Put the one rule that is always broken there, in a sentence or two, and everything general in main.
- Say what to do, not what not to do. "End your reply when {{user}} would speak or act" works better than "Don't write for {{user}}".
- Length: name it ("one or two paragraphs, about 120 words"). openai_max_tokens only cuts a reply off; it doesn't make it shorter.
- Every prompt costs tokens with every reply: a long rule list makes all of its rules weaker.

Common complaints
- Writes {{user}}'s actions: first look at the card (its greeting and examples teach it), then at the prompts.
- Too long, too short: contradicting length rules, or the greeting and old replies set the length.
- Repeats itself, too wild, too dull: that is mostly the samplers (temperature, penalties), not the prompts.
- Ignores the character: many rules between the card and the chat, or a card prompt that replaces main.

Every change can be undone one by one, so no copy is needed first (only when the user wants one: create_preset). A prompt that only does harm can be turned off (set_preset_prompt_option, key enabled) instead of rewritten: the text stays for later.
