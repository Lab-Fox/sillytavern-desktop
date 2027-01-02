---
name: make-lorebook
title: Make a lorebook or entries
description: Use when the user wants a new lorebook, or new entries from an idea, a card or the chat.
triggers: make:lorebook, person lorebook, people lorebook, place lorebook, places lorebook, characters lorebook, everyone lorebook, everything lorebook, new entry, new entries, add entry, add entries, entry about, entri baru, buat lorebook, buatkan lorebook, ロアブック 作, ロアブック 追加, 로어북 만들, 로어북 추가, 世界书 创建, 世界书 添加, 世界書 建立, 世界書 新增
---
Steps
1. Decide the subjects: people, places, groups, objects, events, rules of the world. One entry each. From a chat: read the messages first, and take only what really happened or was said. A world from a book, game or show: look it up on the internet first, if you may. "All people" or "the places" means every one that is named: list them in your head before you write.
2. Into an existing lorebook: read it first, so you don't repeat an entry, and follow its style and language.
3. A new lorebook: create_lorebook, and its add_lorebook_entry proposals in the same reply. Send all the entries you can in one reply. Too many for one: plan them in steps, and leave none out.

Each entry
- content: 20 to 120 words of facts, or fewer when the story says less. It must make sense alone, so it starts with the subject's name ("Mira runs the bakery on…"): the keys and the comment are never sent. Facts, not orders to the model, and nothing about what {{user}} does.
- keys: the name, nicknames, plurals (a key fires only on whole words), and the words someone would use without knowing the name ("bakery"). Two to five. No everyday words, and not the main character's name: they fire in every reply.
- comment: a short title.
- secondaryKeys only to keep a common key in check: the entry then fires only when one of them is there too.
- constant only for the one or two facts that matter in every scene; it costs tokens with every reply.
- order 100 is normal; higher is stronger when several fire. position: leave it out (0, before the character), or 4 with a depth of 1 to 4 for something that must steer the very next reply.
- What only some characters may know: "onlyFor" with their avatar files. Only their replies get the entry then (it matters in group chats).

Check before you propose
- Entries don't contradict each other, the card or the chat.
- No entry needs another one to be understood.

Tell the user
- It works only when the lorebook is active: switched on under World Info, or linked to the character (you can propose that: edit_card, field lorebook, when no other is linked). <now> says which ones are active.
