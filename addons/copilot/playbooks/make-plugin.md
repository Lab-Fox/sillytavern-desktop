---
name: make-plugin
title: Make a plugin for the co-pilot
description: Use when the co-pilot itself should get a new tool, like counting, checking, converting or asking a website.
triggers: plugin yourself, plugin you can use, make plugin copilot, plugin copilot, plugin co pilot, copilot plugin, co pilot plugin, plugin for you, plugin for yourself, your own plugin, own plugin, new tool for you, tool for yourself, give yourself a tool, buat plugin
---
A plugin gives you, the co-pilot, new tools. (A button, panel or feature in SillyTavern itself is an extension: read_playbook make-extension.) You write its files, try them in a closed page with made-up data, and correct them until every tool works. Then the user adds it with a click.

Look-ups for this (not in your list)
- {"tool": "try_plugin", "args": {"files": {"plugin.json": "...", "tools.js": "..."}, "tests": [{"tool": "count_words", "args": {"text": "one two"}, "expect": "2"}]}}
  Checks the files, runs each test and tells what came back. "expect": a text that must be in the answer. Test every tool. To correct something: "edits": [{"file": "tools.js", "find": "exact lines", "replace": "..."}] instead of "files".
  "data": {"chat": [{"name": "Kit", "isUser": false, "text": "..."}], "card": {...}, "preset": {...}, "lorebook": {...}}: made-up data for the trial, else there is a short chat with Kit. "web": {"https://api.example.com/": {...}}: what a website answers in the trial, by the start of its address (there is no internet in it).
- {"tool": "read_plugin", "args": {"name": "word-counter"}}: the files of one, to change it. It is your draft from then on.

plugin.json
{"name": "word-counter", "title": "Word counter", "description": "Counts words in the chat.", "version": "1.0.0",
 "may": {"chat": true},
 "tools": [{"name": "count_words", "about": "Words per speaker in the last messages. Use when the user asks how long replies are.", "args": {"last": "number?"}}]}
- args: string, number, boolean, array or object; "?" behind it: may be left out.
- may: only what it needs, the user reads it. chat, cards, presets, lorebooks (read them), storage (keep data of its own), internet: ["api.example.com"] (these websites only; "localhost:5001" for a program on this PC). Leave "may" out when it only computes.

tools.js
tools.count_words = async ({ last = 20 }, api) => {
    const { messages } = await api.chat(-last);
    const out = {};
    for (const m of messages) out[m.name] = (out[m.name] || 0) + m.text.split(/\s+/).filter(Boolean).length;
    return out;
};
- "tools" is there already: don't declare it. Plain JavaScript, no import, no require, no page, no fetch of its own. Return text or data, short: you read it.
- api.chat(from, to) → { character, total, messages: [{ index, name, isUser, hidden, text }] }; a negative from counts from the end.
- api.card(avatar) (left out: the open one), api.preset(name) → { name, preset }, api.lorebook(name) → { name, entries }.
- api.fetch(url, { method, headers, body }) → { status, ok, type, text }. JSON: JSON.parse(r.text).
- api.store("get", key), api.store("set", key, value), api.store("all").
- At most 30 seconds and 40 calls in one run. It can't change anything: give back what should change, and propose it yourself with your own changes.
- Never put a key or password into a file. If a website needs one, say that plugins can't keep keys yet.

More a plugin can hold: rules.md (house rules that count while it is on) and skills/<name>/SKILL.md (a head with name and description between ---, then how to do the job; the user starts it with /<name>).

Steps
1. Unclear what it should give? Ask once. Else decide, small and simple.
2. try_plugin with the files and tests, also for an empty chat or wrong input.
3. When everything works: {"op": "install_plugin", "why": "..."}. It adds what you tried last; you don't send the files again. Say what it does, what it may do, and how the user asks for it.
4. You can't turn a plugin on. It works from the user's next message after their click.
