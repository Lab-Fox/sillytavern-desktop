---
name: tidy-chat
title: Clean up a chat
description: Use when messages of the open chat need typos, formatting or continuity fixed, or should be hidden.
triggers: clean chat, clean messages, tidy chat, tidy messages, typo message, typo chat, typos chat, fix chat, fix messages, formatting chat, formatting messages, proofread chat, proofread messages, continuity chat, rapikan chat, 誤字 メッセージ, チャット 直, 채팅 정리, 오타 메시지, 聊天 错别字, 聊天 整理
---
Steps
1. Read the messages the user means (read_messages; at most 200 at once). Without a range: the ones in the material, and say which ones you looked at.
2. The same mistake in several messages (a name, a date, a wrong word): one replace_in_chat for all of them. Otherwise one edit_message per message, with "find" and "replace" for single words and "set" only when most of the message changes. No proposal for a message that is fine.
3. Many messages (more than about ten): do the first ones, and say where you stopped.

Rules
- Fix only what was asked. Typos means typos: not the style, not explicit words, not slang, and not the way a character talks ("ain't", "them boats", "yer"). If you can't tell whether something is on purpose, leave it and mention it.
- Keep *actions* and "speech" the way the chat writes them. Close an open * or quote where it clearly belongs.
- Real names in messages, never {{char}} or {{user}}.
- Keep what later messages depend on. When a fixed detail (a name, a place, a wound on the other arm) appears again later, fix it there too, or say where it still stands.

Hide or delete
- A run of messages goes as "from" and "to", in one change.
- hide_messages keeps them in the chat, but the model no longer gets them: good for side talk, failed scenes and old parts that were summarized.
- delete_messages takes them out; only when the user says delete. The numbers of later messages change after it, so propose other changes to later messages first, or in the next reply.

Tell the user
- The model copies the style of its old replies: cleaning the last ten messages changes the next reply more than cleaning the first hundred.
