import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const themes = require('../../addons/scene-atmosphere/themes.cjs');
const detector = require('../../addons/scene-atmosphere/detector.cjs');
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
