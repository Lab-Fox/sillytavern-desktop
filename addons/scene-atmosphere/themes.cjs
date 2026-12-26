'use strict';

const VALID_FONTS = new Set(['inherit', 'sans', 'serif', 'mono']);
const VALID_FRAMES = new Set(['soft', 'crisp', 'ornate', 'tech']);
const VALID_AMBIENTS = new Set(['none', 'candlelight', 'rain', 'snow', 'fireflies', 'neon', 'sunbeam']);
const MAX_CUSTOM_CSS_BYTES = 8192;

const DEFAULT_BASE_BG = Object.freeze({ r: 18, g: 18, b: 22, a: 1 });

function clamp(num, min, max, fallback) {
    const n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

function parseColor(str) {
    if (typeof str !== 'string') return null;
    const s = str.trim().toLowerCase();
    if (!s) return null;

    if (s.startsWith('#')) {
        const hex = s.slice(1);
        if (/^[0-9a-f]{3}$/.test(hex)) {
            return {
                r: parseInt(hex[0] + hex[0], 16),
                g: parseInt(hex[1] + hex[1], 16),
                b: parseInt(hex[2] + hex[2], 16),
                a: 1,
            };
        }
        if (/^[0-9a-f]{6}$/.test(hex)) {
            return {
                r: parseInt(hex.slice(0, 2), 16),
                g: parseInt(hex.slice(2, 4), 16),
                b: parseInt(hex.slice(4, 6), 16),
                a: 1,
            };
        }
        if (/^[0-9a-f]{8}$/.test(hex)) {
            return {
                r: parseInt(hex.slice(0, 2), 16),
                g: parseInt(hex.slice(2, 4), 16),
                b: parseInt(hex.slice(4, 6), 16),
                a: parseInt(hex.slice(6, 8), 16) / 255,
            };
        }
        return null;
    }

    const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/.exec(s);
    if (!m) return null;
    return {
        r: Math.round(clamp(m[1], 0, 255, 0)),
        g: Math.round(clamp(m[2], 0, 255, 0)),
        b: Math.round(clamp(m[3], 0, 255, 0)),
        a: m[4] === undefined ? 1 : clamp(m[4], 0, 1, 1),
    };
}

function rgbToHex({ r, g, b }) {
    const h = v => Math.round(clamp(v, 0, 255, 0)).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
}

function toRgbaString({ r, g, b, a = 1 }) {
    const alpha = Math.round(clamp(a, 0, 1, 1) * 100) / 100;
    return `rgba(${Math.round(clamp(r, 0, 255, 0))}, ${Math.round(clamp(g, 0, 255, 0))}, ${Math.round(clamp(b, 0, 255, 0))}, ${alpha})`;
}

function compositeOver(fg, bg = DEFAULT_BASE_BG) {
    if (!fg) return { r: bg.r, g: bg.g, b: bg.b };
    const a = clamp(fg.a ?? 1, 0, 1, 1);
    return {
        r: Math.round(fg.r * a + bg.r * (1 - a)),
        g: Math.round(fg.g * a + bg.g * (1 - a)),
        b: Math.round(fg.b * a + bg.b * (1 - a)),
    };
}

function relativeLuminance(r, g, b) {
    const chan = v => {
        const s = clamp(v, 0, 255, 0) / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

function contrastRatio(c1, c2) {
    const l1 = relativeLuminance(c1.r, c1.g, c1.b);
    const l2 = relativeLuminance(c2.r, c2.g, c2.b);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        h /= 6;
    }
    return { h, s, l };
}

function hslToRgb(h, s, l) {
    if (s === 0) {
        const v = Math.round(l * 255);
        return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return {
        r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
        g: Math.round(hue2rgb(p, q, h) * 255),
        b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    };
}

function nudgeContrast(colorRgb, surfaceRgb, targetRatio) {
    if (contrastRatio(colorRgb, surfaceRgb) >= targetRatio) {
        return { rgb: colorRgb, ratio: contrastRatio(colorRgb, surfaceRgb) };
    }
    // Lighter or darker, whichever can get further away from the surface.
    const WHITE = { r: 255, g: 255, b: 255 }, BLACK = { r: 0, g: 0, b: 0 };
    const isDarkSurface = contrastRatio(WHITE, surfaceRgb) >= contrastRatio(BLACK, surfaceRgb);
    const hsl = rgbToHsl(colorRgb.r, colorRgb.g, colorRgb.b);
    let best = colorRgb;
    let bestRatio = contrastRatio(colorRgb, surfaceRgb);
    const step = isDarkSurface ? 0.04 : -0.04;
    let l = hsl.l;
    for (let i = 0; i < 25; i++) {
        l = clamp(l + step, 0.02, 0.96, l);
        const cand = hslToRgb(hsl.h, hsl.s, l);
        const ratio = contrastRatio(cand, surfaceRgb);
        if (ratio > bestRatio) {
            best = cand;
            bestRatio = ratio;
        }
        if (ratio >= targetRatio) {
            return { rgb: cand, ratio };
        }
    }
    // Hard safe fallback
    const soft = isDarkSurface ? { r: 236, g: 236, b: 242 } : { r: 20, g: 20, b: 24 };
    const fallback = contrastRatio(soft, surfaceRgb) >= targetRatio ? soft : isDarkSurface ? WHITE : BLACK;
    return { rgb: fallback, ratio: contrastRatio(fallback, surfaceRgb) };
}

function ensureReadablePalette(rawPalette) {
    const p = { ...DEFAULT_PALETTE, ...(rawPalette || {}) };
    const chatRgb = parseColor(p.chatTint) || parseColor(DEFAULT_PALETTE.chatTint);
    const surf = compositeOver(chatRgb, DEFAULT_BASE_BG);

    const bodyParsed = parseColor(p.body) || parseColor(DEFAULT_PALETTE.body);
    const bodyFixed = nudgeContrast(bodyParsed, surf, 4.8);
    p.body = rgbToHex(bodyFixed.rgb);

    const quoteParsed = parseColor(p.quote) || parseColor(DEFAULT_PALETTE.quote);
    const quoteFixed = nudgeContrast(quoteParsed, surf, 3.6);
    p.quote = rgbToHex(quoteFixed.rgb);

    p.blurPx = Math.round(clamp(p.blurPx, 0, 24, 10));
    return {
        ...p,
        contrast: {
            bodyContrast: Number(bodyFixed.ratio.toFixed(2)),
            quoteContrast: Number(quoteFixed.ratio.toFixed(2)),
        },
    };
}

function paletteFromRgbSamples(samples) {
    const valid = Array.isArray(samples)
        ? samples.filter(s => Array.isArray(s) && s.length >= 3)
        : [];
    if (valid.length === 0) {
        return ensureReadablePalette(DEFAULT_PALETTE);
    }

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let bestAccent = null;
    let bestScore = -1;

    for (const s of valid) {
        const r = clamp(s[0], 0, 255, 128);
        const g = clamp(s[1], 0, 255, 128);
        const b = clamp(s[2], 0, 255, 128);
        rSum += r;
        gSum += g;
        bSum += b;

        const hsl = rgbToHsl(r, g, b);
        // Prefer vivid mid-brightness accents, avoiding near-black or washed-out white
        const brightnessWeight = (hsl.l >= 0.22 && hsl.l <= 0.80) ? 1 : 0.2;
        const score = hsl.s * brightnessWeight;
        if (score > bestScore) {
            bestScore = score;
            bestAccent = { r, g, b, hsl };
        }
    }

    const avgHsl = rgbToHsl(rSum / valid.length, gSum / valid.length, bSum / valid.length);
    const baseSat = Math.min(0.28, avgHsl.s * 0.65);
    const chatRgb = hslToRgb(avgHsl.h, baseSat, 0.11);
    const blurRgb = hslToRgb(avgHsl.h, baseSat, 0.13);
    const userRgb = hslToRgb(avgHsl.h, Math.min(0.32, baseSat + 0.05), 0.17);
    const botRgb = hslToRgb(avgHsl.h, baseSat, 0.13);

    const accentRgb = (bestAccent && bestAccent.hsl.s >= 0.14)
        ? hslToRgb(bestAccent.hsl.h, clamp(bestAccent.hsl.s, 0.45, 0.82, 0.6), clamp(bestAccent.hsl.l, 0.56, 0.72, 0.64))
        : { r: 216, g: 162, b: 74 }; // warm gold fallback for monochrome art

    const bodyRgb = hslToRgb(avgHsl.h, 0.12, 0.91);
    const emRgb = hslToRgb(avgHsl.h, 0.14, 0.68);
    const underlineRgb = hslToRgb(accentRgb.r ? rgbToHsl(accentRgb.r, accentRgb.g, accentRgb.b).h : avgHsl.h, 0.42, 0.78);

    return ensureReadablePalette({
        body: rgbToHex(bodyRgb),
        em: rgbToHex(emRgb),
        quote: rgbToHex(accentRgb),
        underline: rgbToHex(underlineRgb),
        blurTint: toRgbaString({ ...blurRgb, a: 0.84 }),
        chatTint: toRgbaString({ ...chatRgb, a: 0.80 }),
        userMes: toRgbaString({ ...userRgb, a: 0.62 }),
        botMes: toRgbaString({ ...botRgb, a: 0.55 }),
        border: toRgbaString({ ...accentRgb, a: 0.34 }),
        shadow: 'rgba(0, 0, 0, 0.55)',
        accentGlow: toRgbaString({ ...accentRgb, a: 0.18 }),
        blurPx: 10,
    });
}

const DEFAULT_PALETTE = Object.freeze({
    body: '#e8e8ee',
    em: '#a8a8b8',
    quote: '#d8a24a',
    underline: '#b8dcc8',
    blurTint: 'rgba(22, 22, 28, 0.86)',
    chatTint: 'rgba(18, 18, 24, 0.84)',
    userMes: 'rgba(38, 42, 56, 0.62)',
    botMes: 'rgba(28, 28, 36, 0.58)',
    border: 'rgba(216, 162, 74, 0.28)',
    shadow: 'rgba(0, 0, 0, 0.52)',
    accentGlow: 'rgba(216, 162, 74, 0.14)',
    blurPx: 10,
});

const BUILTIN_THEMES = Object.freeze([
    {
        id: 'modern-home',
        name: 'Modern Cozy Home',
        builtin: true,
        badge: 'Modern',
        description: 'Warm frosted glass, clean sans typography, soft lamp-lit accents.',
        triggers: { eras: ['modern'], locations: ['home'], moods: [], keywords: ['apartment', 'living room', 'sofa', 'kitchen', 'bedroom', 'condo', 'modern home'], priority: 60 },
        palette: {
            body: '#edeae4', em: '#b8b0a4', quote: '#e5b27a', underline: '#cde3d8',
            blurTint: 'rgba(32, 30, 29, 0.84)', chatTint: 'rgba(26, 24, 24, 0.80)',
            userMes: 'rgba(56, 50, 46, 0.56)', botMes: 'rgba(38, 35, 34, 0.52)',
            border: 'rgba(229, 178, 122, 0.24)', shadow: 'rgba(0, 0, 0, 0.42)',
            accentGlow: 'rgba(229, 178, 122, 0.12)', blurPx: 14,
        },
        style: { font: 'sans', frame: 'soft', ambient: 'sunbeam', radiusPx: 14 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'medieval-hearth',
        name: 'Medieval Cottage & Tavern',
        builtin: true,
        badge: 'Medieval',
        description: 'Warm dark oak, serif storytelling font, brass double borders, candlelight glow.',
        triggers: { eras: ['medieval', 'fantasy'], locations: ['home', 'tavern'], moods: [], keywords: ['tavern', 'inn', 'hearth', 'fireplace', 'cottage', 'alehouse', 'mead', 'torchlight', 'candlelit'], priority: 62 },
        palette: {
            body: '#efe5d2', em: '#bda98d', quote: '#e6a552', underline: '#d9c496',
            blurTint: 'rgba(28, 20, 15, 0.88)', chatTint: 'rgba(23, 16, 12, 0.85)',
            userMes: 'rgba(58, 40, 27, 0.58)', botMes: 'rgba(35, 25, 19, 0.56)',
            border: 'rgba(214, 158, 86, 0.36)', shadow: 'rgba(0, 0, 0, 0.62)',
            accentGlow: 'rgba(230, 150, 62, 0.18)', blurPx: 8,
        },
        style: { font: 'serif', frame: 'ornate', ambient: 'candlelight', radiusPx: 6 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'royal-castle',
        name: 'Royal Castle & Grand Hall',
        builtin: true,
        badge: 'Royal',
        description: 'Deep burgundy and slate stone framed in antique gold.',
        triggers: { eras: ['medieval', 'fantasy'], locations: ['castle'], moods: [], keywords: ['castle', 'throne', 'palace', 'citadel', 'courtyard', 'banquet', 'ballroom', 'chateau'], priority: 65 },
        palette: {
            body: '#f0eae0', em: '#b8adb8', quote: '#e7bd67', underline: '#dfd0a8',
            blurTint: 'rgba(26, 19, 26, 0.88)', chatTint: 'rgba(20, 15, 22, 0.84)',
            userMes: 'rgba(62, 34, 44, 0.58)', botMes: 'rgba(34, 26, 36, 0.56)',
            border: 'rgba(231, 189, 103, 0.40)', shadow: 'rgba(0, 0, 0, 0.65)',
            accentGlow: 'rgba(231, 189, 103, 0.16)', blurPx: 9,
        },
        style: { font: 'serif', frame: 'ornate', ambient: 'candlelight', radiusPx: 6 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'dark-dungeon',
        name: 'Dark Fantasy & Dungeon',
        builtin: true,
        badge: 'Dark',
        description: 'Stark obsidian stone with muted crimson accents and crisp edges.',
        triggers: { eras: ['gothic', 'fantasy', 'medieval'], locations: ['dungeon'], moods: [], keywords: ['dungeon', 'crypt', 'catacomb', 'labyrinth', 'cavern', 'cave', 'prison', 'abyss', 'ruins'], priority: 64 },
        palette: {
            body: '#e3e0dc', em: '#9d9595', quote: '#e07b72', underline: '#c8b2b0',
            blurTint: 'rgba(15, 13, 15, 0.92)', chatTint: 'rgba(12, 11, 13, 0.90)',
            userMes: 'rgba(42, 26, 28, 0.62)', botMes: 'rgba(24, 21, 24, 0.60)',
            border: 'rgba(208, 92, 82, 0.34)', shadow: 'rgba(0, 0, 0, 0.72)',
            accentGlow: 'rgba(190, 68, 58, 0.14)', blurPx: 6,
        },
        style: { font: 'serif', frame: 'crisp', ambient: 'none', radiusPx: 4 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'enchanted-forest',
        name: 'Enchanted Forest',
        builtin: true,
        badge: 'Nature',
        description: 'Mossy twilight greens, pale gold accents, and drifting fireflies.',
        triggers: { eras: ['fantasy', 'medieval'], locations: ['forest'], moods: [], keywords: ['forest', 'woods', 'glade', 'grove', 'woodland', 'meadow', 'elven', 'treehouse'], priority: 62 },
        palette: {
            body: '#e6efe7', em: '#a3baa8', quote: '#9ad99e', underline: '#dbe8a4',
            blurTint: 'rgba(16, 27, 22, 0.86)', chatTint: 'rgba(13, 22, 18, 0.82)',
            userMes: 'rgba(30, 52, 40, 0.58)', botMes: 'rgba(20, 34, 27, 0.54)',
            border: 'rgba(132, 206, 144, 0.32)', shadow: 'rgba(0, 0, 0, 0.56)',
            accentGlow: 'rgba(176, 228, 126, 0.14)', blurPx: 12,
        },
        style: { font: 'serif', frame: 'soft', ambient: 'fireflies', radiusPx: 12 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'cyberpunk-neon',
        name: 'Cyberpunk Neon',
        builtin: true,
        badge: 'Cyberpunk',
        description: 'Deep indigo glass, angular cyan/magenta borders, subtle neon bloom.',
        triggers: { eras: ['cyberpunk'], locations: ['city', 'home'], moods: [], keywords: ['cyberpunk', 'neon', 'megacity', 'arcology', 'netrunner', 'cyberware', 'dystopia', 'hologram'], priority: 70 },
        palette: {
            body: '#e4f0f8', em: '#9ab0c8', quote: '#4ae3f5', underline: '#f082c8',
            blurTint: 'rgba(12, 15, 29, 0.88)', chatTint: 'rgba(10, 12, 24, 0.84)',
            userMes: 'rgba(22, 34, 62, 0.62)', botMes: 'rgba(28, 18, 44, 0.58)',
            border: 'rgba(74, 227, 245, 0.42)', shadow: 'rgba(0, 0, 0, 0.68)',
            accentGlow: 'rgba(74, 227, 245, 0.18)', blurPx: 10,
        },
        style: { font: 'sans', frame: 'tech', ambient: 'neon', radiusPx: 3 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'scifi-starship',
        name: 'Sci-Fi Starship',
        builtin: true,
        badge: 'Sci-Fi',
        description: 'Clean steel-blue bridge console with monospace readouts.',
        triggers: { eras: ['scifi'], locations: ['spaceship', 'city'], moods: [], keywords: ['starship', 'spaceship', 'space station', 'airlock', 'orbital', 'galaxy', 'cockpit'], priority: 68 },
        palette: {
            body: '#e2ebf4', em: '#95adc2', quote: '#6ec4ff', underline: '#9be7d8',
            blurTint: 'rgba(13, 21, 32, 0.88)', chatTint: 'rgba(10, 17, 27, 0.84)',
            userMes: 'rgba(24, 44, 66, 0.60)', botMes: 'rgba(16, 28, 42, 0.56)',
            border: 'rgba(110, 196, 255, 0.34)', shadow: 'rgba(0, 0, 0, 0.60)',
            accentGlow: 'rgba(110, 196, 255, 0.14)', blurPx: 8,
        },
        style: { font: 'mono', frame: 'tech', ambient: 'none', radiusPx: 4 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'japanese-shrine',
        name: 'Japanese Shrine & Tatami',
        builtin: true,
        badge: 'Traditional',
        description: 'Warm ink charcoal, vermilion shrine accents, serene crisp framing.',
        triggers: { eras: ['traditional_jp'], locations: ['shrine', 'home', 'forest'], moods: [], keywords: ['shrine', 'torii', 'tatami', 'ryokan', 'kyoto', 'onsen', 'sakura', 'engawa', 'kimono', 'temple'], priority: 66 },
        palette: {
            body: '#f2ece4', em: '#baa9a0', quote: '#f08972', underline: '#f2b8c6',
            blurTint: 'rgba(26, 20, 22, 0.86)', chatTint: 'rgba(22, 17, 19, 0.82)',
            userMes: 'rgba(54, 34, 38, 0.56)', botMes: 'rgba(32, 25, 28, 0.54)',
            border: 'rgba(232, 114, 92, 0.36)', shadow: 'rgba(0, 0, 0, 0.54)',
            accentGlow: 'rgba(242, 152, 168, 0.14)', blurPx: 10,
        },
        style: { font: 'serif', frame: 'crisp', ambient: 'fireflies', radiusPx: 6 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'cozy-cafe',
        name: 'Cozy Cafe & Academy',
        builtin: true,
        badge: 'Slice of Life',
        description: 'Espresso tones, latte accents, rounded calm cards for everyday scenes.',
        triggers: { eras: ['modern'], locations: ['cafe', 'school'], moods: [], keywords: ['cafe', 'coffee shop', 'bakery', 'library', 'classroom', 'school', 'academy', 'campus', 'tea shop'], priority: 60 },
        palette: {
            body: '#f1eae0', em: '#c0ae9c', quote: '#dfb07d', underline: '#b7d4c0',
            blurTint: 'rgba(34, 26, 22, 0.85)', chatTint: 'rgba(28, 21, 18, 0.80)',
            userMes: 'rgba(62, 46, 36, 0.56)', botMes: 'rgba(40, 31, 26, 0.52)',
            border: 'rgba(223, 176, 125, 0.28)', shadow: 'rgba(0, 0, 0, 0.44)',
            accentGlow: 'rgba(223, 176, 125, 0.14)', blurPx: 12,
        },
        style: { font: 'sans', frame: 'soft', ambient: 'sunbeam', radiusPx: 14 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'moonlit-rain',
        name: 'Moonlit Rain',
        builtin: true,
        badge: 'Weather',
        description: 'Slate blue night palette with soft raindrops drifting in the background.',
        triggers: { eras: ['modern', 'gothic'], locations: ['city'], moods: ['rain', 'night'], keywords: ['rain', 'rainy', 'downpour', 'drizzle', 'puddles', 'umbrella', 'thunderstorm'], priority: 58 },
        palette: {
            body: '#e4ecf4', em: '#9ab0c4', quote: '#88c0f0', underline: '#a8d6e8',
            blurTint: 'rgba(17, 23, 33, 0.86)', chatTint: 'rgba(13, 18, 28, 0.82)',
            userMes: 'rgba(30, 44, 62, 0.58)', botMes: 'rgba(20, 29, 42, 0.54)',
            border: 'rgba(136, 192, 240, 0.28)', shadow: 'rgba(0, 0, 0, 0.56)',
            accentGlow: 'rgba(136, 192, 240, 0.14)', blurPx: 14,
        },
        style: { font: 'sans', frame: 'soft', ambient: 'rain', radiusPx: 12 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'winter-snowfall',
        name: 'Winter Snowfall',
        builtin: true,
        badge: 'Winter',
        description: 'Frosty twilight slate with crisp ice-blue highlights and drifting snow.',
        triggers: { eras: [], locations: ['winter_cabin'], moods: ['snow'], keywords: ['snow', 'snowing', 'blizzard', 'frost', 'winter', 'glacier', 'tundra', 'chalet'], priority: 61 },
        palette: {
            body: '#edf3f8', em: '#abc0d4', quote: '#9ad5f8', underline: '#d8eefc',
            blurTint: 'rgba(20, 28, 38, 0.84)', chatTint: 'rgba(16, 23, 33, 0.80)',
            userMes: 'rgba(36, 52, 70, 0.56)', botMes: 'rgba(24, 34, 48, 0.52)',
            border: 'rgba(164, 214, 248, 0.30)', shadow: 'rgba(0, 0, 0, 0.48)',
            accentGlow: 'rgba(190, 228, 255, 0.14)', blurPx: 14,
        },
        style: { font: 'sans', frame: 'soft', ambient: 'snow', radiusPx: 12 },
        linkedBackground: '',
        customCss: '',
    },
    {
        id: 'sunset-seaside',
        name: 'Sunset & Seaside',
        builtin: true,
        badge: 'Evening',
        description: 'Warm twilight violet and coral glow inspired by ocean sunsets.',
        triggers: { eras: [], locations: ['beach'], moods: ['sunset'], keywords: ['beach', 'sunset', 'shoreline', 'ocean', 'seaside', 'boardwalk', 'dusk', 'golden hour'], priority: 60 },
        palette: {
            body: '#f5eae6', em: '#c8aab2', quote: '#f59c72', underline: '#f8cc9c',
            blurTint: 'rgba(34, 22, 34, 0.84)', chatTint: 'rgba(28, 18, 29, 0.80)',
            userMes: 'rgba(66, 38, 52, 0.56)', botMes: 'rgba(40, 25, 38, 0.52)',
            border: 'rgba(245, 156, 114, 0.30)', shadow: 'rgba(0, 0, 0, 0.50)',
            accentGlow: 'rgba(245, 156, 114, 0.16)', blurPx: 12,
        },
        style: { font: 'sans', frame: 'soft', ambient: 'sunbeam', radiusPx: 14 },
        linkedBackground: '',
        customCss: '',
    },
]);

// A name without latin letters gets an id made of its characters.
function nameHash(str) {
    let h = 0x811c9dc5;
    for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
    return h.toString(36);
}

function slugifyThemeId(name) {
    const slug = String(name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+/, '')
        .slice(0, 48)
        .replace(/-+$/, '');
    return slug || (String(name || '').trim() ? `theme-${nameHash(String(name).trim())}` : 'custom-theme');
}

function cleanStringList(val, maxItems = 30) {
    if (Array.isArray(val)) {
        return val
            .map(v => String(v || '').trim().toLowerCase())
            .filter(Boolean)
            .slice(0, maxItems);
    }
    if (typeof val === 'string') {
        return val
            .split(',')
            .map(v => v.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, maxItems);
    }
    return [];
}

function normalizeTheme(raw, opts = {}) {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Theme must be an object.' };
    }
    const name = String(raw.name || '').trim().slice(0, 60);
    if (!name) {
        return { ok: false, error: 'Theme needs a name.' };
    }

    const forceCustom = Boolean(opts.forceCustom);
    const builtin = forceCustom ? false : Boolean(raw.builtin);
    const id = slugifyThemeId(raw.id || name);

    const p = raw.palette && typeof raw.palette === 'object' ? raw.palette : {};
    const sanitizedPalette = {};
    for (const k of ['body', 'em', 'quote', 'underline', 'blurTint', 'chatTint', 'userMes', 'botMes', 'border', 'shadow', 'accentGlow']) {
        sanitizedPalette[k] = parseColor(p[k]) ? String(p[k]).trim() : DEFAULT_PALETTE[k];
    }
    sanitizedPalette.blurPx = Math.round(clamp(p.blurPx, 0, 24, DEFAULT_PALETTE.blurPx));
    const readablePalette = ensureReadablePalette(sanitizedPalette);

    const s = raw.style && typeof raw.style === 'object' ? raw.style : {};
    const font = VALID_FONTS.has(s.font) ? s.font : 'inherit';
    const frame = VALID_FRAMES.has(s.frame) ? s.frame : 'soft';
    const ambient = VALID_AMBIENTS.has(s.ambient) ? s.ambient : 'none';
    const radiusPx = Math.round(clamp(s.radiusPx, 0, 20, 10));

    const t = raw.triggers && typeof raw.triggers === 'object' ? raw.triggers : {};
    const triggers = {
        eras: cleanStringList(t.eras, 12),
        locations: cleanStringList(t.locations, 16),
        moods: cleanStringList(t.moods, 10),
        keywords: cleanStringList(t.keywords, 40),
        priority: Math.round(clamp(t.priority, 0, 100, builtin ? 50 : 75)),
    };

    const rawCss = typeof raw.customCss === 'string' ? raw.customCss : '';
    const customCss = Buffer.byteLength(rawCss, 'utf8') > MAX_CUSTOM_CSS_BYTES
        ? rawCss.slice(0, MAX_CUSTOM_CSS_BYTES)
        : rawCss;

    const linkedBackground = typeof raw.linkedBackground === 'string'
        ? raw.linkedBackground.trim().slice(0, 200)
        : '';

    return {
        ok: true,
        theme: {
            id,
            name,
            builtin,
            badge: String(raw.badge || (builtin ? 'Built-in' : 'Custom')).trim().slice(0, 24),
            description: String(raw.description || '').trim().slice(0, 200),
            triggers,
            palette: readablePalette,
            style: { font, frame, ambient, radiusPx },
            linkedBackground,
            customCss,
        },
    };
}

// A new theme never takes the place of one that is there: "Cafe" becomes "Cafe (2)".
function asNewTheme(theme, customThemes = []) {
    const all = [...BUILTIN_THEMES, ...customThemes];
    const taken = t => all.some(x => x.id === t.id || x.name.toLowerCase() === t.name.toLowerCase());
    const base = theme.name.replace(/ \(\d+\)$/, '');
    let t = { ...theme, id: slugifyThemeId(theme.name) };
    for (let n = 2; taken(t); n++) {
        const name = `${base.slice(0, 54)} (${n})`;
        t = { ...theme, name, id: `${slugifyThemeId(base).slice(0, 44).replace(/-+$/, '')}-${n}` };
    }
    return t;
}

function exportThemeJson(theme) {
    const res = normalizeTheme(theme);
    if (!res.ok) throw new Error(res.error);
    return JSON.stringify({
        format: 'st-scene-atmosphere-theme',
        version: 1,
        theme: res.theme,
    }, null, 2);
}

function importThemeJson(jsonStr) {
    let parsed;
    try {
        parsed = JSON.parse(String(jsonStr || ''));
    } catch (err) {
        return { ok: false, error: `Invalid JSON: ${err.message}` };
    }
    if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Theme file must be a JSON object.' };
    }
    const candidate = parsed.format === 'st-scene-atmosphere-theme' ? parsed.theme : parsed;
    return normalizeTheme(candidate, { forceCustom: true });
}

function findThemeById(id, customThemes = []) {
    const target = String(id || '').trim().toLowerCase();
    return customThemes.find(t => t.id === target)
        || BUILTIN_THEMES.find(t => t.id === target)
        || null;
}

module.exports = {
    VALID_FONTS,
    VALID_FRAMES,
    VALID_AMBIENTS,
    MAX_CUSTOM_CSS_BYTES,
    DEFAULT_PALETTE,
    BUILTIN_THEMES,
    parseColor,
    rgbToHex,
    toRgbaString,
    compositeOver,
    relativeLuminance,
    contrastRatio,
    ensureReadablePalette,
    paletteFromRgbSamples,
    slugifyThemeId,
    asNewTheme,
    normalizeTheme,
    exportThemeJson,
    importThemeJson,
    findThemeById,
};
