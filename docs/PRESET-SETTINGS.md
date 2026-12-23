# Settings inside a preset

For people who make SillyTavern presets. You mark a value in a prompt, and SillyTavern+ shows it in the small AI panel: a number, a list, a switch or a text. Whoever uses your preset changes it there, without looking for it in the prompts.

**It stays one preset for everybody.** Everything here is SillyTavern's own macros. Without this app the preset works the same; the value is then changed by hand in the prompt.

## Make one by clicking

Open a prompt of your preset (**Edit prompts** in the small AI panel, then the pencil). The two buttons are above the text:

1. **Make a setting:** select what should be changeable, for example the `300` in "Response length: 300 words", or only click into that line. Name, kind and unit are filled in when they stand there. Press **Make it** (or Enter).
2. **Only when...:** select a text, choose a setting and a value. The text is only sent then, for example only when the theme is Dark.

Then save the prompt, and the preset. Ctrl+Z takes one step back.

| Kind | What it makes of the selected text |
|---|---|
| Number | A number to change, with a range if you like |
| List | One of several choices. The selected word is the first one |
| On / off | The selected text is only sent while it is on |
| Text | A text to change |

The new lines go to the top of the same prompt. Do other prompts use the setting too? Then move its two lines into a prompt further up.

**Something can't work?** The number of issues below the text says so, and the place is underlined: a setting that is used before it is set, is set twice, is in a prompt that is switched off, or a choice that isn't in the list.

**An example to look at:** [Preset with settings.json](examples/Preset%20with%20settings.json). Download it and import it as a Chat Completion preset. It has one setting of each kind.

## What it looks like in the prompt

You can also write it yourself. A prompt near the top of the list, for example "Settings":

```
{{// @setting Response length | number 50-2000 | words | default 300 }}
{{setvar::length::300}}
{{// @setting Theme | choice Cozy, Dark, Slow burn }}
{{setvar::theme::Dark}}
{{// @setting Show thoughts | switch }}
{{setvar::thoughts::on}}
{{// @setting Writer | text }}
{{setvar::writer}}A dry, witty novelist{{/setvar}}
{{trim}}
```

Any prompt below it uses the values:

```
Response length: {{getvar::length}} words
{{#if .thoughts}}Show what {{char}} thinks, in italics.{{/if}}
{{#if {{.theme == Dark}}}}Nobody is safe. Hope is rare.{{/if}}
{{#if {{.length > 500}}}}Take time for the surroundings.{{else}}Get to the point.{{/if}}
```

## The line above the value

`{{// @setting Name | kind | more }}`, directly followed by `{{setvar::...}}`. It is a comment: the AI never gets it.

| Kind | In the panel | Notes |
|---|---|---|
| `number` or `number 50-2000` | A number | Stays in the range. A third part, like `words` in the example, stands behind the field |
| `choice A, B, C` | A list | One of these goes into the prompt as it stands here (only `1.0` becomes 1 and `007` becomes 7: SillyTavern does that) |
| `switch` | On or off | Writes `on` / `off`, `true` / `false` or `1` / `0`, whichever you started with |
| `text` | A text field | Macros like `{{char}}` work in it. Best named: without a kind, it is only a text as long as it doesn't look like a number |
| nothing | | A number, `on` / `off` or a text, by the value |

A part `default 300` adds a small arrow that puts this value back.

## Good to know

- **Above, not below:** a value counts for the prompts after it. In a prompt before it, it is still the one from the last message.
- **`{{trim}}` at the end** of a prompt that only has settings, or empty lines are sent.
- **A text with `::` in it** needs the long form, `{{setvar::writer}}...{{/setvar}}`. The panel uses it by itself when it has to.
- **Only prompts that are on** show their settings. A name used twice: the later one counts, unless that prompt is only sent for some kinds of replies (its triggers).
- **`{{#if}}`** keeps spaces and line breaks as you wrote them. `{{if}}` works too, but cuts them off at both ends.
- **`{{if}}` and the long form** need SillyTavern's "Experimental Macro Engine" (User Settings). It is on unless somebody turned it off. Then the panel says so, and SillyTavern asks once whether to turn it on.
- Something doesn't show up? Then the line has a typo, or there is text between it and its `{{setvar}}`. The preset works all the same.
- For now only for Chat Completion presets.
