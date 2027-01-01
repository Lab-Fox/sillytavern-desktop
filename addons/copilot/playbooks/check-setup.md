---
name: check-setup
title: Check my setup
description: Use when the user asks if their setup is right: connection, post-processing, preset, samplers, lorebooks.
triggers: check setup, check my setup, is my setup right, setup right, review my setup, review setup, what is wrong with my settings, check my settings, best settings, cek setup, cek pengaturan, 設定を確認, 設定をチェック, 설정 점검, 설정 확인, 检查设置, 檢查設定
---
Look first, all at once: read_preset of the selected preset, chat_details, read_sent_prompt (when a chat is open). <now> and <setup> have the rest.

Check these, in this order
1. Roles. Post-Processing semi-strict, strict or single: System prompts further down arrive as User. Name the ones it hits. They still work; only their role is lost. A model that takes System messages anywhere does better with merge or none.
2. Contradictions: two prompts that ask for the opposite (length, person, tense, who writes for the user), or the same rule three times.
3. Size: openai_max_context against what was really sent; openai_max_tokens under 1,000 with a reasoning model (it thinks inside that limit).
4. Samplers: values far from the usual, two that do the same job, or one the model doesn't take (<now> says so).
5. Lorebooks: constant entries that are long, a scan depth under 2.
6. Extensions that do the same job twice (two memories, two summaries).

Answer
- At most five findings, the one that matters most first: what it is, what it does to the replies, what to change. Say what is fine in one sentence.
- Only what you saw. Not sure what a model needs? Say so, or look it up if <internet> is on.
- Propose changes only if the user asked you to fix things; else end with the one you would change first.
