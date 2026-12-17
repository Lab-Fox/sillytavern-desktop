---
name: rename
title: Rename someone or something
description: Use when a name or word should become another one, in the chat, a card, lorebooks or the persona.
triggers: rename, replace everywhere, change name, change every, ganti nama, ubah nama, 名前 変え, 名前 変更, 改名, 置き換え, 이름 바꿔, 이름 변경, 名字 改, 替换, 替換
---
Steps
1. Change it only where the user said: "in this chat" or "in the last messages" is the chat alone, "in this card" the card alone. No place said: the chat. If the name stands in the card or a lorebook too, say that in one sentence and propose nothing there. "Everywhere": the chat, the open card, the lorebooks active in this chat, the persona in use.
2. The chat: one replace_in_chat with only "find" and "replace". Add "from" and "to" only when the user names a part (the last N messages: from the last index minus N plus 1, to the last index). Never one edit_message per message, and no need to read the messages first.
3. A card, lorebook entry or persona the user meant: read it if it isn't in the material. For every text that has the name, one edit with "find": the name alone, "replace": the new one and "every": true. An entry's keys too: "find": ["Elara"], "replace": ["Sarah"] on the list; the old name may stay as a second key if the chat still has it.
4. Other forms of the name each need their own change: a nickname ("Ellie"), only the first or the last name, a title, the name inside a made-up word. search_messages finds them. Propose those that are clear, ask about the others.

Watch out
- "Mill" also finds MILL, but not mill, and not Miller. For any case: "case": false. A name that is an ordinary word too ("Rose", "Will"): the places at the start of a sentence may mean the word, so say that the user can untick those.
- Cards, lorebooks and personas should have {{char}} and {{user}} where the character or the persona is meant. If a text has the macro, there is nothing to change.
- You can't rename the character itself or a persona: the name above each message comes from the character's and the persona's name. Tell the user to do it in Character Management or Persona Management.
- Two names that should change places: not two replaces at once (both would end up with the same name). First one of them to a made-up word, then, in the next two replies, the other one and the made-up word.
- If the new name is somebody else's already in the chat, say so first: afterwards the two can't be told apart.

Tell the user
- For the chat: single messages can be unticked on the card before it is applied.
