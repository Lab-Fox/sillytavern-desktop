# Scene Atmosphere

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Detects the current roleplay scene (era, location, and weather) locally with **zero AI and zero API keys**, smoothly adapts SillyTavern's colors and ambient effects without touching layout geometry, lets you build custom dynamic themes, and finds matching 16:9 anime scenery wallpapers to apply globally.

## Features

- **12 Built-in Era × Location Themes:**
  `Modern Cozy Home`, `Medieval Cottage & Tavern`, `Royal Castle`, `Dark Dungeon`, `Enchanted Forest`, `Cyberpunk Neon`, `Sci-Fi Starship`, `Japanese Shrine`, `Cozy Café`, `Moonlit Rain`, `Winter Snowfall`, and `Sunset Seaside`.
- **Safe Dynamic UI Overhaul:**
  All overrides use `--SmartTheme*` CSS variables scoped strictly under `html[data-scene-theme="..."]` with smooth transitions and `prefers-reduced-motion` support. Zero layout, sizing, or positioning rules are applied, so it works cleanly with SillyTavern and SillyTavern+ and tears down 100% on **Reset / Off**.
- **WCAG Contrast Guard:**
  Built-in, custom, and auto-matched palettes automatically enforce readable `>= 4.5:1` text contrast.
- **Custom Dynamic Theme Studio:**
  Create, edit, duplicate, preview live, delete, and import/export themes as JSON (`st-scene-atmosphere-theme`). Customize colors, font style, frame style, ambient FX (`candlelight`, `rain`, `snow`, `fireflies`, `neon`, `sunbeam`), trigger keywords/eras, optional linked local background, and **safe custom CSS**.
- **Custom CSS Sanitizer:**
  Allows only functions that can't load anything (colours, gradients, filters, `calc`), and strips `@import`, `url(...)`, `expression()`, and layout-breaking properties (`display`, `position`, `width`, `height`, etc.) while keeping safe cosmetic tweaks like `border-radius` and colors.
- **Every theme can be edited**, the built-in ones too: **Edit** in the list or beside the theme that is on. **Undo my changes** brings a built-in theme back as it was made.
- **Who changes the theme:** `Me`, `Suggest` or `Auto`, plus **Keep it** to hold the current theme while chatting. **Turn off** brings your own SillyTavern theme back, and turns Auto off. **How it works** explains it in the panel.
- **Keyless 16:9 Scenery Search & Global Backgrounds:**
  Scans your local `backgrounds/` folder and searches 4 keyless landscape providers (`Wallhaven`, `Safebooru`, `Konachan`, `Wikimedia Commons`) with URL deduplication and round-robin interleaving. Applies backgrounds **globally** in SillyTavern with an **Undo BG** stack.
- **Match UI Colors to Background:**
  Samples colors from any local or searched wallpaper locally in the panel and opens the Theme Studio pre-filled with a readable matched palette.

## Privacy

- **Zero AI & zero API keys.**
- Scene detection runs 100% on-device.
- Outbound wallpaper searches run **only** when you click **Search** — chat messages and card names are never sent automatically.
- Redirects are manually validated hop-by-hop to block private/loopback hosts, with per-host rate limiting.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Add-on metadata (`1.0.0`, `minAppVersion: 1.9.0`, uses `files`, `pages`) |
| `main.cjs` | Main-process IPC, storage, job bridge, local background scanning, image fetch cache, Undo stack |
| `jobs.cjs` | Hands work to one page of the SillyTavern in use (never another install, a read-only copy or a hidden page) |
| `page.js` | SillyTavern page script: theme/ambient injection, clean teardown, global background apply & verification |
| `themes.cjs` | 12 built-in themes, WCAG contrast guard, `paletteFromRgbSamples`, theme normalization & JSON import/export |
| `detector.cjs` | Zero-AI Era × Location × Mood classifier with negation guard and recency weighting |
| `cssengine.cjs` | Scoped `--SmartTheme*` CSS compiler, ambient FX, reduced-motion block, custom CSS sanitizer |
| `backgrounds.cjs` | Local `backgrounds/` scanner, path tokenizer, keyword matcher, safe filename helper |
| `sources.cjs` | SSRF-guarded `safeFetch`, per-host rate limiter, 4 keyless 16:9 providers, image buffer downloader |
| `panel.html` / `panel.css` / `panel.js` | Side panel UI (**Scene / Backgrounds / Themes**) and live Theme Studio |
