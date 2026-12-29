# Translating SillyTavern Desktop

The app ships in English, Bahasa Indonesia, 日本語, 한국어, 简体中文 and 繁體中文. Anyone can add another language, or improve these. The translations other than English were made with the help of AI and are waiting for native speakers to polish them.

## How it works

- English text is the key. `ja.json` maps `"Open SillyTavern"` to `"SillyTavern を開く"`.
- Every `locales/<id>.json` file is a language. The app finds it by itself: no code to change. `<id>` is a language tag such as `pt-BR`, `fr`, `vi`.
- A missing or empty string shows the English text, so a half-done file already works.
- The texts inside SillyTavern's page have files of their own, with only `strings` in them. They are optional: a language without them shows English there.

| File | What it holds |
|---|---|
| `locales/<id>.json` | the launcher, menus, dialogs and the top bar |
| `locales/page/<id>.json` | SillyTavern+ |
| `locales/guide/<id>.json` | the explanations of Ask mode |

So far Indonesian has all three; the other languages have the first.

```json
{
  "language": "Português (Brasil)",
  "english": "Portuguese (Brazil)",
  "sillytavern": "pt-pt",
  "fonts": "\"Segoe UI\"",
  "strings": {
    "Open SillyTavern": "Abrir SillyTavern"
  }
}
```

- `language`: the name in that language, as people pick it in the app.
- `sillytavern`: SillyTavern's own code for the same language (a file name in SillyTavern's `public/locales`, such as `pt-pt`), or `null`. With it, "Also switch SillyTavern's own language" also changes SillyTavern.
- `fonts`: Windows fonts that have your letters, in CSS font-family form. The app's pixel fonts only cover Latin letters. Examples: `"Microsoft YaHei UI"` (Chinese), `"Yu Gothic UI"` (Japanese), `"Malgun Gothic"` (Korean), `"Leelawadee UI"` (Thai).

## Keep these exactly

- `{name}`, `{n}`, `{version}`: values the app fills in. Move them where your grammar needs them, but keep them all, spelled the same.
- `<0>…</0>`, `<1/>`, `<b>…</b>`, `<br>`: markup. Translate the text inside `<0>…</0>` and `<b>…</b>`; keep `<1/>` as it is (it stands for something like a file name or a button).
- `one|many`: keys with `|` have plural forms. Give your language's forms in [CLDR order](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html) (one, few, many, other): one form for Chinese or Japanese, two for Spanish (`archivo|archivos`), three for Russian (one|few|many).
- Names stay as they are: SillyTavern, Node.js, Git, config.yaml, Start.bat, Tampermonkey, Tavernary.
- `{{char}}`, `{{user}}` and other text in double braces are SillyTavern's macros.
- Buttons and settings of SillyTavern itself: write them the way SillyTavern shows them in your language. If SillyTavern doesn't have your language (Indonesian, for example), leave them in English, or people won't find them. In `locales/guide/` their names may stay empty; the check doesn't count them as missing.

## Steps

From the `ST-Desktop` folder (after `npm install`):

1. Start a language with every key, all empty:
   ```
   npx electron tools/i18n-check.mjs --new pt-BR "Português (Brasil)" "Portuguese (Brazil)"
   ```
2. Fill in `strings` in `locales/pt-BR.json`, and in `locales/page/pt-BR.json` and `locales/guide/pt-BR.json` if you want to do those too. Keep them UTF-8.
3. Check it: `npm run i18n`. For each of the three parts it lists what is missing, and anything broken (a placeholder or tag that went missing, too many plural forms).
4. Try it: `npm start`, click the globe in the top right, pick your language. Open SillyTavern pages show it after a reload.
5. Open a pull request on [Lab-Fox/sillytavern-desktop](https://github.com/Lab-Fox/sillytavern-desktop).

When the app gets new text, `npx electron tools/i18n-check.mjs --fill pt-BR` adds the new keys (empty) and drops the ones no longer used.

## For developers

- In the main process: `import { t } from './i18n.js'` and `t('Text with {name}', { name })`. For strings defined ahead of time, mark them with `N('…')` and translate them with `t(value)` where they are shown.
- In the launcher: `T('…')` (from `i18n-dom.js`). Static HTML is translated automatically; mark brand names and sample text with `translate="no"`.
- In `page/` and `shared/`: `Tx('…')`, without an import in `page/` (`pagekit.js` puts it into the page with the translations). Texts that are kept somewhere in English and shown later are marked with `Nx('…')` and translated with `Tx(value)`. In `shared/`, `import { Tx } from './say.js'`.
- Never compare a visible text with an English word, and never save a translated text: what goes into a preset, a card or to the AI stays as it is.
- Ask mode's texts are written in English in `guide/map.json`; the app fills in the translation before the page gets them.
- Keys must be plain string literals, so the checker can find them. Values go in `{…}` placeholders, never glued into the key.
- The Console shows log lines in English on purpose: they are for bug reports.
