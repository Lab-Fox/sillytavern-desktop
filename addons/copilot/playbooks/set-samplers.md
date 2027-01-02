---
name: set-samplers
title: Set temperature and other samplers
description: Use when replies are too wild, dull, repetitive or cut off, or the user asks about samplers.
triggers: sampler, samplers, temperature, top p, top k, min p, penalty, repetition, repetitive, replies repeat, repeats itself, repeating itself, repeat themselves, keeps repeating, keep repeating, too random, too wild, reply cut off, replies cut off, response cut off, responses cut off, sampler settings, suhu, 温度, 溫度, サンプラー, 샘플러, 采样, 採樣
---
Steps
1. Read the preset's values (<now> says which preset is selected; read_preset).
2. Change one setting at a time, two at most, with edit_preset_setting. Say what the user should notice, and what to set back if it gets worse.

What they do
- temperature: how freely words are chosen. 0.7 to 1.0 is usual; 1.1 or more is wilder; under 0.6 is flat.
- top_p: 1 is off; 0.9 to 0.95 cuts the strangest words. top_k: 0 is off. min_p: 0 is off; 0.02 to 0.1 does the same job better for local models. Use one of the three, not all.
- frequency_penalty and presence_penalty: 0 is off; 0.1 to 0.4 against repeated words. Above 0.7 the language gets odd.
- repetition_penalty: 1 is off; 1.05 to 1.15 for local models. Not together with the two above.
- "default" as the value of any of these: it isn't sent at all and the model's own value counts. Good for newer models whose maker says to leave the samplers alone. A number switches it on again.
- openai_max_tokens: the longest reply. Raise it when replies stop in the middle of a sentence.
- openai_max_context: how much is sent. It must fit the model. Too small and the model forgets the start of the chat.

Symptom, first try
- Nonsense, wrong words, other languages: temperature down by 0.2, or top_p 0.95.
- Dull, always the same phrases: temperature up by 0.1 to 0.2.
- The same sentences or gestures again and again: not the temperature, but frequency_penalty 0.2 (local: repetition_penalty 1.08). Old replies in the chat keep it going: ask whether you should take the repeated sentences out of them (replace_in_chat with an empty "replace").
- Cut off: openai_max_tokens up.

Say it when it applies
- Not every provider takes every setting: many ignore top_k, min_p and repetition_penalty, and reasoning models may ignore temperature. SillyTavern Desktop hides the ones the model in use doesn't take and doesn't send them.
- seed: -1 is random (the usual); a number gives the same reply for the same prompt, where the provider supports it.
- These are the settings of chat completion presets. If <now> says Text Completion, its samplers are other settings: find_settings with "place": "AI Response Configuration", then change_setting. They count at once; the user saves the preset to keep them in it.
- Length, style and writing for the user are prompt problems, not sampler problems.
