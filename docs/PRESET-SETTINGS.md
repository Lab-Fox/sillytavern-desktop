# Settings inside a preset

For people who make SillyTavern presets. You mark a value in a prompt, and SillyTavern+ shows it in the Quick settings of the preset panel: a number, a list, a switch or a text. Whoever uses your preset changes it there, without looking for it in the prompts.

**It stays one preset for everybody.** Everything here is SillyTavern's own macros. Without this app the preset works the same; the value is then changed by hand in the prompt.

## Make one by clicking

Open a prompt of your preset (the pencil of a prompt, or **Edit** above the list). Select something in the text, and two buttons appear below it:

1. **Make a setting:** select what should be changeable, for example the `300` in "Response length: 300 words". Name, kind and unit are filled in when they stand there. Press **Make it** (or Enter).
2. **Only when...:** select a text, choose a setting and a value. The text is only sent then, for example only when the theme is Dark.

Then press **Save**. Ctrl+Z takes one step back.

Not sure what to write? **{{ }} Macros** above the text → **Quick settings** has an example of each kind, and **Insert** puts it into your prompt.

| Kind | What it makes of the selected text |
|---|---|
| Number | A number to change, with a range if you like |
| List | One of several choices. The selected word is the first one |
| On / off | The selected text is only sent while it is on |
| Text | A text to change |

The new lines go to the top of the same prompt. Do other prompts use the setting too? Then move its two lines into a prompt further up.

**Something can't work?** The number of issues below the text says so, and the place is underlined: a setting that is used before it is set, is set twice, is in a prompt that is switched off, or a choice that isn't in the list.

**An example to look at:** [Preset with settings.json](examples/Preset%20with%20settings.json). Download it and import it as a Chat Completion preset. It has one setting of each kind.

## A preset that has variables already

Many presets work like this: a prompt near the top empties a variable (`{{setvar::tense::}}`), and one of several prompts below fills it. You switch the one you want on, and the others off.

**+ Add** beside **Quick settings** lists all of these, and short values like `{{setvar::length::300}}`. Tick the ones you want there. Then "Tense" is a list with the names of its prompts, and choosing one switches it on and the others off. With a single prompt it is a switch.

A tick only writes the line described below into the preset. What the AI gets stays the same (only a value left over from an earlier reply is cleared), and without this app you switch the prompts by hand as before. Untick to take the line out again (**+ Add** again).

## A new version of a preset

Your own values come along. A setting is found by the name of its variable, and only a value the new version allows is taken over.

- **Same name:** what you changed in the Quick settings is kept, and everything that differs from the maker's `default`. A note says which. It works with SillyTavern's own import, and in the preset window, where you can untick **Keep my settings**.
- **Another name, in the preset window:** choose **Update**. Or add it as a new preset and tick **Keep my settings** under Details.
- **Another name, with SillyTavern's own import** ("My preset 2.0" after "My preset 1.0"): a notice and the Quick settings offer to **update "My preset 1.0" with it**; the values stay.

**Preset makers:** a `default` in your line tells your own improvements apart from what a user changed. Prompts switched on or off that belong to no setting are not taken over: nobody can tell your change from the maker's.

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
| `prompts` | A list of prompts, or a switch when it is only one | For `{{setvar::tense::}}` with an empty value: the prompts below that fill `tense` |
| nothing | | A number, `on` / `off` or a text, by the value |

A part `default 300` adds a small arrow that puts this value back.

## Good to know

- **Why an empty `{{setvar::tense::}}` at the top?** SillyTavern keeps variables in the chat, from one reply to the next. That is on purpose, but when the prompt that fills one is switched off, the value of the last reply is still there. The empty line clears it. A number, list, switch or text made with **Make a setting** doesn't need it: its line always sets the value. **Add settings from this preset** writes a missing one by itself, but not for a variable that counts, or that is read before it is filled: there the old value is wanted.
- **Above, not below:** a value counts for the prompts after it. In a prompt before it, it is still the one from the last message.
- **`{{trim}}` at the end** of a prompt that only has settings, or empty lines are sent.
- **A text with `::` in it** needs the long form, `{{setvar::writer}}...{{/setvar}}`. The panel uses it by itself when it has to.
- **Only prompts that are on** show their settings. A name used twice: the later one counts, unless that prompt is only sent for some kinds of replies (its triggers).
- **`{{#if}}`** keeps spaces and line breaks as you wrote them. `{{if}}` works too, but cuts them off at both ends.
- **`{{if}}` and the long form** need SillyTavern's "Experimental Macro Engine" (User Settings). It is on unless somebody turned it off. Then the panel says so, and SillyTavern asks once whether to turn it on.
- Something doesn't show up? Then the line has a typo, or there is text between it and its `{{setvar}}`. The preset works all the same.
- For now only for Chat Completion presets.
