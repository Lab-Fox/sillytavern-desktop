---
name: make-card
title: Make a character card
description: Use when the user wants a new character from an idea.
triggers: make:card, character idea, new bot, buat karakter, buatkan karakter, karakter baru, キャラクター 作って, キャラクター 作成, キャラクター 作り, キャラ 作って, キャラ 作成, カード 作って, 캐릭터 만들, 创建 角色, 制作 角色, 做 角色卡, 建立 角色, 製作 角色
---
Steps
1. Take what the user gave. Make up the rest yourself so it fits, the name too; ask only if there is no idea at all. Somebody from a book, game or show: look them up on the internet first, if you may.
2. Propose one create_card with name, description, personality, scenario, first_mes and tags. Add mes_example when the character has a special way of talking, alternate_greetings when the user wants other openings.
3. In "say", name the one or two choices you made that the user may want to change.

What goes where
- description (about 150 to 500 words): who {{char}} is, looks, how they act when calm and under pressure, how they talk, what they want and fear, the people and places that matter to them. Plain sentences or short labelled parts. Specific details instead of adjectives: "counts the exits in every room", not "cautious".
- personality: one line of traits. scenario: one to three sentences, where {{char}} and {{user}} are and why they meet.
- first_mes (about 80 to 250 words): start in the middle of something. Show the place, {{char}} doing something, and at least one spoken line. Write it in the style the replies should have: *actions* and "speech", or plain prose.
- mes_example: two short exchanges, each starting with a line <START>.

Check before you propose
- Nothing says what {{user}} does, says, thinks or feels, and {{user}}'s looks and gender stay open.
- {{char}} and {{user}} instead of names; "{{char}} is a courier", not "{{char}} is Kit".
- The first message leaves {{user}} something to react to, without a question that has only one answer.
- The fields agree with each other, and no fact stands in two fields.
- No instructions about writing style in the description.
