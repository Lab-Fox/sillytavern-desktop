---
name: story-so-far
title: Keep the story so far
description: Use when the AI should remember a long chat: write or continue its story so far.
triggers: story so far, remember chat, remember this chat, never forget chat, continue story, update story, chat too long, long chat forgets, cerita sejauh ini, ingat chat, これまでのあらすじ, あらすじ, 지금까지 줄거리, 줄거리, 前情提要, 到目前为止
---
Steps
1. read_story first. It gives the story there is, which messages it covers and which come next. "Write", "continue", "add" and "remember" mean the change in step 3; only a question ("what happened so far?") is answered in "say".
2. read_messages (not search_messages) for the next part, about 40 at a time, in several lookups if it fits: the range the user named, or as much as you can read in one reply.
3. Propose one update_story. "to" is the last message you really read. With a story there: "add", only what is new, as the next paragraph. Without one: "text".
4. Not at the end yet (the newest 20 messages don't count): say up to where it goes now, and that you go on when the user says "go on". Then the same again from there.

What goes in
- What happened and changed things: meetings, promises, secrets and who knows them, injuries and whether they healed, deaths, gifts, things lost, broken or repaired, where everybody is now, what they want next.
- Small facts people come back to: who has the letter, which hand is hurt, names, dates, places.
- Who knows what: "Only Mira knows that ...". But in a group chat the story goes to every character: what only some of them know stays OUT of it, and becomes an entry of its own with "onlyFor".

What stays out
- What is in the card or the lorebook already, moods, descriptions, jokes, scenes beat by beat.
- Guesses. If something is open, write that it is open: "Wren says the ring is lost". Nobody's plans as facts.

How to write it
- In the language of the chat. Past tense for what happened, present tense for how things are. Names, not "he" or "she" when two could be meant.
- 60 to 150 words for 40 messages; fewer when little happened. Plain sentences, no headings.
- Never repeat in "add" what the story says already. If something changed (the letter was delivered), say the new state.
- It is sent with every reply. Over about 900 words: write it anew with "text", the older half in a few sentences, the last part as it is. No fact from the list above gets lost: check the old text line by line.

Tell the user
- Nothing is hidden by this: the AI gets old messages as long as they fit, and the story always.
- The card shows the whole text. They should read it: the AI will take every word of it for true.
