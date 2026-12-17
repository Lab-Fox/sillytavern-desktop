---
name: summarize-chat
title: Summarize a chat
description: Use when the user wants a summary, a recap, or a long chat made shorter for the model.
triggers: summarize, summarise, summary, recap, what happened so far, ringkas, rangkum, 要約, まとめ, 요약, 总结, 總結, 摘要
---
Steps
1. Read the part to sum up with read_messages, about 40 at a time: a long result is cut, and one reply can only read so much. <now> gives the last index. Keep track of the range you really received, and go by that, not by what you asked for. A long chat is done in parts: this reply up to message 120, say, the rest when the user says "go on".
2. The user only wants to know: answer in "say".
3. The user wants the model to remember: that is the story so far (the playbook story-so-far): read_story, then update_story, which keeps it as an entry of this chat that is always sent. Only if the user also wants the chat shorter: propose one hide_messages with from and to for the messages the summary really covers, never the last 20.

What to keep
- Where the characters are now, what they want next, and open promises, threats and secrets, and who knows them.
- Changes that stay: relationships, injuries, deaths, things gained or lost, names that were revealed.
- Places and side characters that can come back.

What to leave out
- Scenes beat by beat, descriptions, jokes, and what the card or the lorebook says already.

How to write it
- Past tense for what happened, present tense for how it is now. Short sentences with names, no "he" that could be two people. In the language of the chat.
- 100 to 300 words for a story that is sent with every reply.
- Only what is in the messages. What you aren't sure about you leave out, or you say so.
- Explicit scenes: what happened and what it changed, in plain words.
