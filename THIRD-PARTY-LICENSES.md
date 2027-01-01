# Third-Party Licenses

SillyTavern Desktop is licensed under AGPL-3.0 (see `LICENSE`). It bundles or uses the following third-party open-source components:

## CodeMirror 6 & Lezer (`page/vendor/cm6.js`)

- Packages: `@codemirror/state`, `@codemirror/view`, `@codemirror/language`, `@codemirror/commands`, `@codemirror/autocomplete`, `@codemirror/lint`, `@lezer/highlight`
- Copyright (C) 2018-2026 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- License: **MIT**

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## streaming-markdown (`addons/chat/page/smd.js`)

- `@paulrichez/streaming-markdown` 0.4.3 by Paul Richez (https://github.com/PaulRichez/streaming-markdown), a fork of `streaming-markdown`, Copyright (c) 2024 Damian Tarnawski
- License: **MIT** (full text: `addons/chat/page/smd-LICENSE.txt`)

## PDF.js (`addons/chat/page/pdf/`)

- `pdfjs-dist` 6.5.438 by Mozilla and others (https://github.com/mozilla/pdf.js), unchanged: `build/pdf.min.mjs` and `build/pdf.worker.min.mjs`, renamed
- License: **Apache-2.0** (full text: `addons/chat/page/pdf/LICENSE.txt`)

## ST-Copilot (`stsettings.js`)

Reading settings from the controls in SillyTavern's panels, and the pattern of names that stand for secrets, follow ST-Copilot by Supker (https://github.com/Supker/ST-Copilot), licensed under AGPL-3.0 like this app.

## Bundled Fonts (`fonts/`)

Departure Mono, DotGothic16, Pixelify Sans, and VT323 are licensed under the SIL Open Font License (OFL). Individual license files are stored alongside the fonts in `fonts/`.
