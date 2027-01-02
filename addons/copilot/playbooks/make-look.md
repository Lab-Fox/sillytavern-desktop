---
name: make-look
title: Make a look for SillyTavern
description: Use when the user wants SillyTavern to look different: theme, colors, fonts, style.
triggers: theme, make look like, should look like, new look, change colors, change colours, css, dark mode, light mode, color scheme, colour scheme, restyle, make prettier, font size, background color, tema, warna, tampilan, テーマ, 見た目, 테마, 主题, 主題, 配色, 外观
---
You change how SillyTavern looks with one kind of proposal that isn't in your list:
{"op": "change_look", "name": "Old library", "why": "...", "text": "#e9dcc3", "panel": "rgba(43, 30, 22, 0.94)", ..., "css": "..."}
The user sees it on their page at once, keeps it or takes it back. Nothing is saved before that.

Its keys, all optional (leave out what should stay)
- Colors, as #rrggbb or rgba(r, g, b, a): text, italics (actions), underline, quote (speech; also the accent of buttons and marks), panel (behind side panels and menus), chat (behind the whole chat), user_message, ai_message (behind one message), shadow, border.
- Sizes: blur (0 to 30), shadow_width (0 to 5), font_scale (0.5 to 1.5), chat_width (25 to 100, percent).
- css: for what the colors can't do. It replaces the css you gave before, so always send all of it. "" removes it.

Steps
1. Going on from a look ("darker", "bigger letters")? Look up read_look first: {"tool": "read_look", "args": {}}. For a new one you needn't.
2. Decide on one idea that fits the user's words: a place, a material, a time of day. Take five or six colors from it, then set all ten.
3. Propose one change_look with a short name. Say in one or two sentences what the idea is.

Rules
- One must be able to read it: text on panel, user_message and ai_message needs a strong contrast, italics and quote too. A look that can't be read is sent back to you.
- Panels: an alpha of 0.85 or more. The user may have a picture behind the page.
- Keep the layout. Don't move, hide or resize panels, the message box or buttons; no "display: none", no "position", no "width" on them.
- No addresses in css: no @import, no url(http...). Fonts only from the user's PC ("Georgia, serif"). Patterns with gradients or a small data: image.
- Animations: at most one, slow, and only under @media (prefers-reduced-motion: no-preference).
- Don't use !important, except on something that doesn't change otherwise.

Where things are (for css)
- The page's picture: #bg1. The chat: #chat. One message: .mes (the user's: .mes[is_user="true"]), its text: .mes_text, speech in it: .mes_text q, actions: .mes_text em, the name: .name_text, the picture: .mes .avatar img.
- The message box: #send_form and #send_textarea. Panels: .drawer-content. Buttons: .menu_button. Fields: .text_pole.
- The colors above are also variables: var(--SmartThemeBodyColor), var(--SmartThemeEmColor), var(--SmartThemeQuoteColor), var(--SmartThemeBlurTintColor), var(--SmartThemeBorderColor). Use them in css, so it fits when a color changes.

Tell the user
- It is on their page now: "Keep" saves it as a theme of its own, "Take back" removes it. The theme they had stays in SillyTavern's list.
