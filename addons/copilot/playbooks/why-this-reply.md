---
name: why-this-reply
title: Find out why a reply came out like that
description: Use when the user asks why a reply forgot, ignored or said something.
triggers: why reply, why answer, why forgot, why did forget, why does forget, why forgets, keeps forgetting, character forgets, character forgot, why ignore, why ignored, why ignores, why did she say, why did he say, out of character, what was sent, was message sent, were messages sent, what AI got, what AI know, kenapa lupa, kenapa balasan, なぜ 忘れ, どうして 忘れ, 왜 잊, 왜 까먹, 为什么 忘, 為什麼 忘
---
Steps
1. read_sent_prompt first: for the reply the user means, or the newest. It shows what the AI really got, so don't guess. Is it about a fact (a letter, a wound, a name)? In the same step look with search_messages where it was said, with a word in the language of the chat.
2. Compare. The usual reasons, the most common first:
- The message with the fact wasn't sent any more: the context was full. The line "NOT sent" says which.
- It was never in this chat, or only in another one. Or its message is hidden: hidden ones aren't sent.
- A lorebook entry that should have told it wasn't in: test_lorebooks with its name and uid says why (check_lorebook_keys: whether its keys ever come up).
- A part of the card, the persona or the Author's Note isn't listed: look in the part "other" first. Not there either: its prompt is off in the preset (read_preset), or its text is empty.
- Two texts disagree: read the parts "card", "lorebooks" and "other" and quote both lines.
- It was all there, but far from the end, where a model listens less. Or it is simply how the model writes: then say so.
3. Answer in two or three sentences, with the proof: which message, sent or not, which entry. Then the one thing that helps most.

What helps
- The fact must never be lost: a lorebook entry (constant, or with good keys), or the Author's Note.
- The chat is too long: a summary as an entry and the old messages hidden, or a bigger Context Size if the model can take it.
- The same mistake again and again: the character's note or the last prompt of the preset, because they stand close to the reply.
- A one-time slip: a new swipe, or correcting the message. Nothing else needs to change.

Rules
- The user asked why, so answer. Propose a change only when they asked for one, or offer it in the last sentence.
- No record of that reply: say that SillyTavern has none (it was written elsewhere, or imported), say what is likely, and that you can look after the next reply.
- Say only what you saw. "It wasn't sent" needs the record.
