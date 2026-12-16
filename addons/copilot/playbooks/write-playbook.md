---
name: write-playbook
title: Write a playbook
description: Use when the user wants the co-pilot to do a job their way every time.
triggers: make playbook, write playbook, create playbook, save playbook, new playbook, change playbook, my playbook, playbook for my, playbook, プレイブック, 플레이북, 指南
---
A playbook is a short guide like this one. It is read when the user does that kind of job, so it is the right place for "always do it like this" about one job: how they like their cards, how they write entries, a checklist.

Steps
1. Find out the job and what the user wants done their way. Use what they did and corrected in this conversation; ask only for what is missing.
2. A playbook with that name may exist: read_playbook first, and change it instead of making a second one.
3. Propose one save_playbook:
   - name: small letters and -, like my-card-style. Not the name of a built-in one, unless the user wants to replace that one.
   - description: one line that starts with "Use when…".
   - triggers: three to eight short phrases the user will type later when they want this job done ("new card", "make character"), not the words of this request. Every word of a phrase has to be in their message.
   - text: what the user wants, every point they named, as steps; then what to check. Under 400 words. Don't copy the text of another playbook.

How to write the text
- To the co-pilot, as plain orders: "Write the description in third person, past tense."
- Only what it wouldn't do by itself. One rule a line, the important ones first, with the reason when the user gave one.
- General rules, nothing about one certain card or chat.
- No text copied from cards, chats or lorebooks, except a style example the user asked for.

Tell the user
- They can read and change it any time under Playbooks, and use it by hand with /its-name.
