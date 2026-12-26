import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const themes = require('../../addons/scene-atmosphere/themes.cjs');
const detector = require('../../addons/scene-atmosphere/detector.cjs');
const backgrounds = require('../../addons/scene-atmosphere/backgrounds.cjs');
const cssengine = require('../../addons/scene-atmosphere/cssengine.cjs');

describe('themes.cjs', () => {
    test('all 12 built-in themes normalize cleanly and meet WCAG >= 4.5:1 contrast', () => {
        assert.equal(themes.BUILTIN_THEMES.length, 12);
        const ids = new Set();
        for (const t of themes.BUILTIN_THEMES) {
            assert.equal(ids.has(t.id), false, `duplicate id: ${t.id}`);
            ids.add(t.id);
            const norm = themes.normalizeTheme(t);
            assert.equal(norm.ok, true, `failed normalize: ${t.id}`);
            const surf = themes.compositeOver(themes.parseColor(t.palette.chatTint));
            const body = themes.parseColor(t.palette.body);
            const ratio = themes.contrastRatio(body, surf);
            assert.ok(ratio >= 4.5, `${t.id} contrast ${ratio.toFixed(2)} < 4.5`);
        }
    });

    test('ensureReadablePalette rescues low-contrast dark-on-dark and light-on-light inputs', () => {
        const darkFixed = themes.ensureReadablePalette({
            chatTint: 'rgba(18, 18, 22, 0.95)',
            body: '#222228',
            quote: '#1d1d24',
        });
        assert.ok(darkFixed.contrast.bodyContrast >= 4.5, `dark rescue failed: ${darkFixed.contrast.bodyContrast}`);
        assert.ok(darkFixed.contrast.quoteContrast >= 3.5, `quote rescue failed: ${darkFixed.contrast.quoteContrast}`);

        const lightFixed = themes.ensureReadablePalette({
            chatTint: 'rgba(245, 244, 240, 1)',
            body: '#ecebe6',
            quote: '#ffffff',
        });
        assert.ok(lightFixed.contrast.bodyContrast >= 4.5, `light rescue failed: ${lightFixed.contrast.bodyContrast}`);
    });

    test('paletteFromRgbSamples builds readable palettes from warm, cool, and monochrome art', () => {
        const warm = themes.paletteFromRgbSamples([[220, 110, 40], [180, 75, 25], [90, 40, 20]]);
        assert.ok(warm.contrast.bodyContrast >= 4.5);

        const cool = themes.paletteFromRgbSamples([[30, 120, 220], [20, 60, 140], [10, 30, 70]]);
        assert.ok(cool.contrast.bodyContrast >= 4.5);

        const mono = themes.paletteFromRgbSamples([[128, 128, 128], [60, 60, 60], [200, 200, 200]]);
        assert.ok(mono.contrast.bodyContrast >= 4.5);
        assert.equal(mono.quote.toLowerCase(), '#d8a24a'); // warm gold fallback
    });

    test('exportThemeJson and importThemeJson round-trip and reject invalid JSON', () => {
        const json = themes.exportThemeJson({
            name: 'Enchanted Bakery',
            triggers: { eras: ['fantasy'], locations: ['cafe'], keywords: 'bakery, oven, pastry' },
            style: { font: 'serif', frame: 'ornate', ambient: 'candlelight', radiusPx: 10 },
            palette: { body: '#f0e8d8', chatTint: 'rgba(30,22,18,0.85)', quote: '#e8a85a' },
        });
        const imp = themes.importThemeJson(json);
        assert.equal(imp.ok, true);
        assert.equal(imp.theme.builtin, false);
        assert.equal(imp.theme.id, 'enchanted-bakery');
        assert.deepEqual(imp.theme.triggers.keywords, ['bakery', 'oven', 'pastry']);

        assert.equal(themes.importThemeJson('{bad json').ok, false);
        assert.equal(themes.importThemeJson(JSON.stringify({ name: '' })).ok, false);
    });
});

describe('detector.cjs', () => {
    test('distinguishes Modern Home from Medieval Cottage (Fox example)', () => {
        const modern = detector.detectScene({
            card: { name: 'Roommate', description: 'Modern slice of life in a cozy city apartment.' },
            messages: ['We sit on the sofa in the living room watching TV while I check my phone.'],
        });
        assert.equal(modern.era, 'modern');
        assert.equal(modern.location, 'home');
        assert.equal(modern.themeId, 'modern-home');

        const medieval = detector.detectScene({
            card: { name: 'Village Blacksmith', description: 'A medieval fantasy kingdom of knights and cobblestone roads.' },
            messages: ['Inside the small cottage, the hearth crackles under candlelight as we rest at home.'],
        });
        assert.equal(medieval.era, 'medieval');
        assert.equal(medieval.themeId, 'medieval-hearth');
    });

    test('recency shifts vibe when leaving tavern for enchanted forest', () => {
        const res = detector.detectScene({
            card: { name: 'Ranger', description: 'A fantasy adventure starting in a tavern.' },
            messages: [
                'We drank mead inside the warm tavern.',
                'Leaving the tavern behind, we stepped into the quiet enchanted forest clearing under the moonlight.',
            ],
        });
        assert.equal(res.location, 'forest');
        assert.equal(res.themeId, 'enchanted-forest');
        assert.ok(res.sceneryChips.some(c => c.booruTag === 'forest' && c.active));
    });

    test('negation guard ignores negated dungeon/castle clues', () => {
        const res = detector.detectScene({
            card: { name: 'Barista', description: 'No dungeon, not a castle, just a cozy modern coffee shop.' },
            messages: ['Welcome to the cafe. Fresh espresso smells warm today.'],
        });
        assert.equal(res.themeId, 'cozy-cafe');
    });

    test('detects cyberpunk, scifi, japanese shrine, royal castle, rain, snow, and seaside', () => {
        assert.equal(detector.detectScene({ card: { description: 'Cyberpunk megacity' }, messages: ['Neon rain falls in the street.'] }).themeId, 'cyberpunk-neon');
        assert.equal(detector.detectScene({ card: { description: 'Sci-fi starship' }, messages: ['We stand on the command bridge near the airlock.'] }).themeId, 'scifi-starship');
        assert.equal(detector.detectScene({ card: { description: 'Kyoto ryokan' }, messages: ['She sits on the tatami mat beside the torii shrine.'] }).themeId, 'japanese-shrine');
        assert.equal(detector.detectScene({ card: { description: 'Medieval kingdom' }, messages: ['The royal throne room inside the grand castle.'] }).themeId, 'royal-castle');
        assert.equal(detector.detectScene({ card: { description: 'Modern city' }, messages: ['Walking through downtown in heavy rain at night with an umbrella.'] }).themeId, 'moonlit-rain');
        assert.equal(detector.detectScene({ card: { description: 'Mountain getaway' }, messages: ['Blizzard snow piles up outside our winter cabin.'] }).themeId, 'winter-snowfall');
        assert.equal(detector.detectScene({ card: { description: 'Summer trip' }, messages: ['Waves crash on the beach at sunset during golden hour.'] }).themeId, 'sunset-seaside');
    });

    test('custom dynamic theme wins when its keywords match and stays quiet otherwise', () => {
        const custom = themes.normalizeTheme({
            name: 'Enchanted Bakery',
            triggers: { eras: ['fantasy'], locations: ['cafe'], keywords: ['bakery', 'croissant', 'oven'] },
            palette: { quote: '#f2b872' },
        }, { forceCustom: true }).theme;

        const hit = detector.detectScene({
            card: { description: 'A fantasy town with magic.' },
            messages: ['Warm steam rises from the bakery oven beside fresh croissant trays.'],
        }, [custom]);
        assert.equal(hit.themeId, 'enchanted-bakery');

        const miss = detector.detectScene({
            card: { description: 'Cyberpunk megacity.' },
            messages: ['Neon holograms flash across the rainy cyberpunk street.'],
        }, [custom]);
        assert.equal(miss.themeId, 'cyberpunk-neon');
    });
});

describe('cssengine.cjs', () => {
    test('compiles all 12 built-in themes cleanly scoped with transitions and reduced-motion', () => {
        for (const t of themes.BUILTIN_THEMES) {
            const out = cssengine.compileThemeCss(t, { ambient: true });
            assert.equal(out.ok, true);
            assert.ok(out.css.includes(`html[data-scene-theme="${t.id}"]`));
            assert.ok(out.css.includes('--SmartThemeBodyColor:'));
            assert.ok(out.css.includes('prefers-reduced-motion: reduce'));
            assert.ok(out.bodyContrast >= 4.5);
        }

        const noAmbient = cssengine.compileThemeCss(themes.BUILTIN_THEMES[1], { ambient: false });
        assert.ok(!noAmbient.css.includes('@keyframes st-scene-flicker'));
    });

    test('sanitizeCustomCss keeps safe cosmetics and strips layout/unsafe rules', () => {
        const hostile = `
            @import url("https://evil.example/x.css");
            .mes {
                border-radius: 12px;
                letter-spacing: 0.02em;
                display: none;
                width: 10px;
                position: fixed;
                z-index: 99999;
                background-image: url("https://evil.example/track.png");
                color: expression(alert(1));
            }
        `;
        const clean = cssengine.sanitizeCustomCss(hostile);
        assert.equal(clean.ok, true);
        assert.ok(clean.css.includes('border-radius: 12px;'));
        assert.ok(clean.css.includes('letter-spacing: 0.02em;'));
        assert.ok(!clean.css.includes('@import'));
        assert.ok(!clean.css.includes('display:'));
        assert.ok(!clean.css.includes('width:'));
        assert.ok(!clean.css.includes('position:'));
        assert.ok(!clean.css.includes('z-index:'));
        assert.ok(!clean.css.includes('url('));
        assert.ok(!clean.css.includes('expression('));
        assert.ok(clean.warnings.length >= 6);
    });
});

describe('what went wrong in 1.0.0 before its release', () => {
    test('the colours win over the ones SillyTavern writes on <html>', () => {
        const { css } = cssengine.compileThemeCss(themes.BUILTIN_THEMES[0]);
        const vars = /\{\n([\s\S]*?)\n\}/.exec(css)[1].split('\n');
        assert.ok(vars.length > 12);
        for (const line of vars) assert.match(line, / !important;$/);
    });

    test('custom CSS can\'t fetch anything, however it is written', () => {
        for (const bad of ['background: image-set("https://x.example/a.png" 1x)', 'background: -webkit-image-set("https://x.example/a.png" 1x)', 'background: u\\72l(https://x.example/a.png)', 'background: URL (https://x.example/a.png)',
            'background: src("https://x.example/a")', 'background: cross-fade(url(a), url(b))', 'back\\67round: red', 'margin-inline: 9px', 'padding-block-start: 9px', 'translate: 9px', 'inset-inline: 0', 'min-inline-size: 9px']) {
            const out = cssengine.sanitizeCustomCss(`.mes { ${bad}; color: red; }`);
            assert.equal(out.css, '.mes { color: red; }', bad);
            assert.equal(out.warnings.length, 1, bad);
        }
        for (const good of ['background: linear-gradient(90deg, rgba(1,2,3,.5), var(--x))', 'filter: blur(2px) drop-shadow(0 0 2px #000)', 'color: color-mix(in srgb, red 20%, blue)', 'border-radius: calc(2px + 1px)', 'transition: color 1s', 'font-family: "My Font", serif']) {
            assert.equal(cssengine.sanitizeCustomCss(`.mes { ${good} }`).css, `.mes { ${good}; }`);
        }
        const { css } = cssengine.compileThemeCss({ name: 'x', customCss: ':is(.a, .b) p, .c { color: red }' });
        assert.ok(css.includes('html[data-scene-theme="x"] :is(.a, .b) p, html[data-scene-theme="x"] .c {'));
    });

    test('everyday words are no places', () => {
        const place = t => { const d = detector.detectScene({ messages: [t] }); return [d.era, d.location]; };
        for (const t of ['"Keep walking, keep quiet," he says.', '"Lord, you are funny!"', 'Her voice was flat.', 'He was clearing his throat, freezing in place.', 'We study all day.']) assert.deepEqual(place(t), [null, null], t);
        const sure = t => detector.detectScene({ messages: [t] }).confidence >= 0.55;
        for (const t of ['She raised her blade.', 'They crossed the bridge at dawn.', 'He dealt the last card from the deck.', 'She was clearing her throat.', 'A storm of emotions rose in her.', 'His voice was flat.', 'He saw a cave.']) assert.equal(sure(t), false, t);
        for (const t of ['We went into the tavern.', 'Rain fell on the street.', 'The starship left the space station.']) assert.equal(sure(t), true, t);
        assert.equal(place('I check my android phone.')[0], 'modern');
        assert.equal(place('They climbed the old keep.')[1], 'castle');
        assert.equal(place('The androids woke up.')[0], 'scifi');
        assert.equal(place('We went back to my flat.')[1], 'home');
        assert.equal(place('We rested in a clearing.')[1], 'forest');
        const none = detector.detectScene({ messages: ['Hm.'] });
        assert.deepEqual([none.themeId, none.themeName, none.confidence], [null, '', 0]);
    });

    test('keywords in every script', () => {
        const mine = themes.normalizeTheme({ name: 'x', triggers: { keywords: ['神社', 'таверна', 'café', 'c/o'] } }, { forceCustom: true }).theme;
        const hits = t => detector.detectScene({ messages: [t] }, [mine]).matchedKeywords;
        assert.deepEqual(hits('夜の神社に着いた。'), ['神社']);
        assert.deepEqual(hits('Они вошли. Таверна была пуста.'), ['таверна']);
        assert.deepEqual(hits('We sat in the café.'), ['café']);
        assert.deepEqual(hits('таверная'), []);
    });

    test('text can be read on every chat colour', () => {
        for (let v = 0; v < 256; v += 5) {
            for (const body of ['#e8e8ee', '#202020', '#7788aa']) {
                const p = themes.normalizeTheme({ name: 'x', palette: { chatTint: `rgba(${v}, ${v}, ${v}, 0.98)`, body } }).theme.palette;
                const real = themes.contrastRatio(themes.parseColor(p.body), themes.compositeOver(themes.parseColor(p.chatTint)));
                assert.ok(real >= 4.5, `${v} ${body}: ${real}`);
            }
        }
    });

    test('neither a name nor an open quote can bring in an address', () => {
        const evil = [{ name: '*/body{background:url(//x.example/a)}/*' }, { name: 'q', customCss: "body{color:'}\nx\n;background:url(//x.example/b);y{color:red}" }, { name: 'r', customCss: 'a[href="url(//x)"]{color:red}' }, { name: 's', customCss: 'b{color:red /* }\n c{background:url(//x)} */' }];
        for (const t of evil) assert.ok(!/url\s*\(|x\.example/i.test(cssengine.compileThemeCss(t).css), JSON.stringify(t));
    });

    test('a long name keeps one id, however often it is read', () => {
        for (let n = 30; n < 60; n++) {
            const t = themes.asNewTheme(themes.normalizeTheme({ name: 'a quiet evening at the cafe near the river bank again and again'.slice(0, n) }).theme, []);
            assert.equal(themes.normalizeTheme(t).theme.id, t.id);
            assert.equal(themes.normalizeTheme(themes.asNewTheme(t, [t])).theme.id, themes.asNewTheme(t, [t]).id);
        }
    });

    test('a new theme never replaces another one', () => {
        const make = (name, have) => themes.asNewTheme(themes.normalizeTheme({ name }, { forceCustom: true }).theme, have);
        const have = [];
        for (const n of ['夜の街', '森の家', 'My Cafe', 'my cafe', 'My Cafe!', 'Dark Dungeon', 'My Cafe (2)']) have.push(make(n, have));
        assert.equal(new Set(have.map(t => t.id)).size, have.length);
        assert.equal(new Set(have.map(t => t.name.toLowerCase())).size, have.length);
        for (const t of have) {
            assert.ok(!themes.BUILTIN_THEMES.some(b => b.id === t.id));
            assert.equal(themes.normalizeTheme(t).theme.id, t.id); // the same after it was saved and read
            assert.equal(cssengine.compileThemeCss(t).id, t.id);
        }
    });

    test('another picture gets another file name, the same one the same', () => {
        const name = mark => backgrounds.safeBackgroundFilename('forest-wallhaven', '.jpg', mark);
        assert.equal(name('aaaa1111'), 'forest-wallhaven-aaaa1111.jpg');
        assert.notEqual(name('aaaa1111'), name('bbbb2222'));
        assert.equal(backgrounds.safeBackgroundFilename('con', '.png', 'ab'), 'scene-background-ab.png');
    });
});
