---
name: first-message
title: Write a first message
description: Use when the user wants a first message or greeting written, changed, or more of them.
triggers: first message, greeting, opening message, intro message, first mes, pesan pertama, salam pembuka, 最初 メッセージ, 挨拶, 첫 메시지, 인사말, 开场白, 開場白, 第一条 消息
---
Where it goes
- The card's own greeting is first_mes. More of them are alternate_greetings, a list: add new ones with "find": [] and "replace": [the new ones], so the old ones stay as they are.

Steps
1. Read the card: the greeting has to fit its scenario, its way of talking and its formatting.
2. Changing a greeting: keep what the user didn't complain about. "Shorter" or "longer" means the same scene, not another one.
3. A new one: a different situation, mood or place, not the same scene in other words. If the scenario field only fits the first greeting, say so.

What makes it work
- It teaches the model how to write. Length, point of view, tense, *actions* and "speech" are copied in the replies, so write it the way the replies should be.
- Start in the middle of something. One clear place, {{char}} doing one thing, one or two spoken lines in {{char}}'s own voice, one detail that can't belong to anybody else.
- Give {{user}} a reason to answer: something happens, is offered, hidden, or goes wrong.
- About 80 to 250 words, unless the user or the card's other greetings say otherwise.

Check before you propose
- {{user}} does nothing, says nothing, feels nothing, and isn't described. "The door opens" is fine; "you open the door" is not.
- It doesn't end on a question that can only be answered one way ("Are you ready?").
- It doesn't retell the description.
- {{char}} and {{user}} instead of names, every * and quote closed, the same language as the card.
