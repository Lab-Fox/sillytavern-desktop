---
name: preset-settings
title: Settings inside a preset
description: Use when a value in a preset should become a setting: a number, a list, a switch or a text to change in the panel.
triggers: preset setting, preset settings, make preset setting, make preset settings, add preset setting, length setting, tense setting, add switch preset, add dropdown preset, add toggle preset, dropdown preset, editable number, editable preset, adjustable preset, small panel, ai panel, pengaturan preset, プリセット 設定項目, 프리셋 설정 항목, 预设 设置项, 預設 設定項
---
A setting is a comment directly in front of a setvar. The app shows it in the small AI panel; the value stays part of the preset, and the comment is never sent to the model.

Steps
1. Read the preset and find the passage with the value.
2. Propose one edit_preset_prompt for each setting. "find" is that passage. "replace" is, without a line break between them: the comment, the setvar with the value of now, then the passage with a getvar or an if in place of the value.
3. Tell the user where it shows up (the small AI panel at the top), and that the preset works the same without the app.

Copy these forms exactly
Number ("Response length: 300 words" becomes):
    {{// @setting Response length | number | words }}{{setvar::length::300}}Response length: {{getvar::length}} words
One of several words:
    {{// @setting Tense | choice past, present }}{{setvar::tense::past}}Write in {{getvar::tense}} tense.
A different passage for each word (the comparison keeps its own inner braces):
    {{// @setting Mood | choice cozy, dark }}{{setvar::mood::cozy}}{{#if {{.mood == cozy}}}}Keep it warm.{{/if}}{{#if {{.mood == dark}}}}Hope is rare.{{/if}}
On or off, a passage that is sent or not:
    {{// @setting Inner thoughts | switch }}{{setvar::thoughts::on}}{{#if .thoughts}}Show what {{char}} thinks.{{/if}}
A free text:
    {{// @setting Writer | text }}{{setvar::writer::a dry novelist}}Write like {{getvar::writer}}.

Rules
- A range is possible: number 50-2000. Give one only if the user wants it.
- A variable's name is one short word, not used yet in this preset. The choices are the words that go into the text, with commas between them.
- Set each value once, in a prompt that is on, above every place that uses it. Nothing may stand between the comment and its setvar.
- Change only that passage. Don't repeat the value anywhere else: if two prompts name it, both use the same getvar.
- Does the preset already fill variables from prompts one switches on and off? Then nothing needs writing: the user clicks "Add settings from this preset" in the small AI panel.
