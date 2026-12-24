---
name: make-regex
title: Make or fix a regex of the preset
description: Use when a part of the replies (a status block, a tag) should look different, be hidden or not be sent, or a regex fails.
triggers: regex, regexes, regexp, status block, status box, hide the tag, hide the tags, hide the block, in a box, collapsible, sembunyikan blok, 正規表現, 정규식, 正则, 正則
---
Steps
1. See how the replies write it: read_messages, the newest few. Copy it exactly: tags, brackets, line breaks.
2. See what the preset has: read_preset with "regexes": a word from it (the tag's name). Is there one for the same part? Change that one (edit_preset_regex), don't add a second. Look also which prompt asks the AI for the part: give its identifier, so that the regex stays with it.
3. No prompt asks for it and no reply has it? Then the AI won't write it: propose the prompt too (add_preset_prompt, with an identifier of its own), and give the regex that identifier and an "example".
4. One regex per wish. Hide it: where screen, no replacement. The AI shouldn't get old ones: where ai, no replacement, last 1 to 3. Neither seen nor sent: where both. In a box: where screen, with a replacement.
5. Say in one sentence what will look different. The card shows a reply before and after.

Patterns
- A block: /<status>([\s\S]*?)<\/status>/g . *? stops at the first end; [\s\S] also crosses line breaks, a dot doesn't.
- Taken away: \s* in front, so that no empty lines stay.
- Allow small differences (gi, \s*), but never leave the end out: a block that was never closed would take the story with it.
- Never nest repeats, like (a+)+ : they can freeze the chat.

Replacements
- A box: two line breaks, <div style="border:1px solid currentColor;border-radius:8px;padding:8px 12px">$1</div>, two line breaks.
- To open: <details><summary>Status</summary>, an empty line, $1, an empty line, </details>.

It doesn't work? It is off; one above it changes the text first; the replies write it differently; or the preset's regexes aren't allowed (Extensions, Regex). The user deletes and sorts them (Edit prompts).
