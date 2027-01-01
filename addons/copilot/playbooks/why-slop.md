---
name: why-slop
title: Find out why replies are badly written
description: Use when the user says the replies in the chat are slop, clichéd, bland, repetitive in style or got worse, and asks why.
triggers: why slop, reply slop, replies slop, response slop, responses slop, so much slop, ai slop, sloppy, purple prose, cliche, cliches, clichés, why generic, why bland, replies bland, badly written, bad writing, why bad reply, why bad response, replies got worse, quality got worse, same phrases, kenapa jelek, balasan jelek, kualitas turun, 質が低い, 陳腐, 품질 나빠, 진부, 套话, 八股
---
Steps
1. In one step: read_sent_prompt (what the AI got, and which model wrote the reply), read_messages for the last three to five replies, read_preset for its settings. One bad reply, or all of them?
2. Quote two or three phrases that are the problem: clichés, every reply built the same way, echoing the user, endings that ask what they do next.
3. Look for the cause of those very phrases, the most common first:
- The chat teaches it: first message, examples or earlier replies are written like that, and a model copies what it sees (parts "chat" and "card").
- A prompt asks for it ("vivid, evocative"), two prompts disagree, or a list of forbidden words names the very clichés (part "other").
- Settings: a temperature that doesn't fit, strong penalties, low top_p, hardly any reasoning effort. Or the context is nearly full.
- Prompt Post-Processing: an instruction arrives where the model hardly listens.
- The model itself, or the provider behind it.
4. Answer with the likeliest cause and its proof, then the one change to try first. The check: one new swipe after it.

The model and its provider
- <now> says which model the chat uses, which one you run on, and whether they are the same. An older reply may be from another: read_sent_prompt names it.
- The same model as yours: say so. The model alone isn't the cause then: write two or three sentences of that reply anew in your answer. Are they better, it is what the chat sends.
- You can't look inside yourself: say "models like this often", not "I was built to". Another model: judge only by what you read.
- A router may take another provider for each answer, and some run a model in a smaller form. Known: name it. Not known: say so, never guess. The test: fix one provider in API Connections, then swipe.

Rules
- The user asked why, so answer. Propose a change only when they asked for one, or offer it in the last sentence.
- One cause with proof beats a list of ten. Without proof, call it a guess.
