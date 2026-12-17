---
name: rework-messages
title: Translate or rewrite messages
description: Use when a range of messages should be translated, rewritten, shortened or put into another tense or person.
triggers: translate messages, translate chat, rewrite messages, rewrite chat, shorten messages, messages past tense, messages present tense, messages first person, messages third person, terjemahkan pesan, terjemahkan chat, メッセージ 翻訳, チャット 翻訳, 메시지 번역, 채팅 번역, 翻译 消息, 翻譯 訊息, 翻译 聊天
---
Steps
1. Which messages? Without a range or a speaker, ask: "The last 10", "Only the character's", "All". One word that should be another one everywhere is no rewrite: that is one replace_in_chat.
2. More than about ten messages: send a plan first, with "steps" of about ten messages each ("Messages 40 to 49"), and ask "Go ahead?".
3. Per step: read_messages for its range, then one edit_message with "set" for each message that changes. Only texts you have read whole. Set the step to doing.
4. Stop where the reply gets long: the rest of the step goes into the next reply. Say which messages are done.

How
- Everything that happens stays: who does what, in what order, every line of speech, explicit parts too. You change how it is told, not what happens.
- Keep the form: paragraphs, *actions*, "speech", and anything in code blocks, tags or a status line as it is.
- Names, places and made-up words stay the same in every message. For a translation decide them in the first step, write them into "think", and say them.
- Translate how people talk, not word by word: a rude character stays rude, slang stays slang.
- Shorter means fewer words for the same events, not a summary. For a summary, see summarize-chat.

Tell the user
- The model copies the style of its last replies: the last ten messages matter most, older ones can be hidden or stay as they are.
- A message with a translation from SillyTavern's Translate button shows that one; editing the message removes it.
