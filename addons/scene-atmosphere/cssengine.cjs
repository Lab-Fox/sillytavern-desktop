'use strict';

const themes = require('./themes.cjs');

const FONT_STACKS = Object.freeze({
    inherit: null,
    sans: 'system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
    serif: 'Georgia, "Palatino Linotype", "Book Antiqua", serif',
    mono: '"Cascadia Mono", Consolas, "Courier New", monospace',
});

// Layout and positioning properties blocked from user custom CSS so themes never break ST or ST+.
const FORBIDDEN_CSS_PROPS = new Set([
    'position', 'display', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
    'top', 'left', 'right', 'bottom', 'inset', 'z-index', 'flex', 'flex-direction', 'flex-wrap',
    'flex-grow', 'flex-shrink', 'flex-basis', 'grid', 'grid-template-columns', 'grid-template-rows',
    'float', 'clear', 'overflow', 'overflow-x', 'overflow-y', 'visibility', 'pointer-events',
    'transform', 'translate', 'scale', 'rotate', 'zoom', 'contain', 'content-visibility', 'columns', 'column-count', 'order', 'box-sizing', 'appearance', 'behavior', 'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
]);

// The same properties in their long and logical forms.
const LAYOUT_PROP_RE = /^-?(?:margin|padding|inset|min-|max-|block-size|inline-size|flex|grid|overflow|overscroll|scroll|float|position-|place-|align-|justify-|gap|row-gap|column-|break-|writing-mode|animation)/;
// Only functions that can't reach the internet. (url() has many ways to be written: image-set("…"), u\72l(…), src(…).)
const SAFE_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'light-dark', 'var', 'calc', 'min', 'max', 'clamp',
    'linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient',
    'blur', 'brightness', 'contrast', 'drop-shadow', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia']);

function safeScopeId(id) {
    return String(id || 'custom').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'custom';
}

function sanitizeCustomCss(rawCss) {
    const warnings = [];
    if (typeof rawCss !== 'string' || !rawCss.trim()) {
        return { ok: true, css: '', warnings };
    }

    let src = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

    // Strip dangerous @-rules
    src = src.replace(/@(?:import|charset|namespace)\b[^;]*;?/gi, match => {
        warnings.push(`Blocked directive: ${match.trim().slice(0, 40)}`);
        return '';
    });

    // Reject block-level rules that are not standard selector blocks
    const blocks = [];
    const blockRe = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = blockRe.exec(src)) !== null) {
        const rawSelector = m[1].trim();
        const body = m[2];
        if (!rawSelector || rawSelector.startsWith('@') || /[\\;]|\(\s*url|url\s*\(|\/\*/i.test(rawSelector) || (rawSelector.split('"').length - 1) % 2 || (rawSelector.split('\'').length - 1) % 2) {
            warnings.push(`Blocked rule: ${rawSelector.slice(0, 40)}`);
            continue;
        }

        const safeDecls = [];
        for (const decl of body.split(';')) {
            const trimmed = decl.trim();
            if (!trimmed) continue;
            const colon = trimmed.indexOf(':');
            if (colon < 1) continue;
            const prop = trimmed.slice(0, colon).trim().toLowerCase();
            const val = trimmed.slice(colon + 1).trim();

            if (!/^-{0,2}[a-z][a-z0-9-]*$/.test(prop)) {
                warnings.push(`Blocked property: ${prop.slice(0, 40)}`);
                continue;
            }
            if (FORBIDDEN_CSS_PROPS.has(prop) || LAYOUT_PROP_RE.test(prop)) {
                warnings.push(`Blocked layout property: ${prop}`);
                continue;
            }
            // An open quote or comment would swallow what comes after it.
            if ((val.split('"').length - 1) % 2 || (val.split('\'').length - 1) % 2 || /\/\*|\*\//.test(val)) {
                warnings.push(`Blocked unfinished text in ${prop}`);
                continue;
            }
            if (val.includes('\\')) {
                warnings.push(`Blocked escaped characters in ${prop}`);
                continue;
            }
            if (/url\s*\(/i.test(val)) {
                warnings.push(`Blocked url() in ${prop}`);
                continue;
            }
            if (/expression\s*\(|-moz-binding/i.test(val) || prop === 'behavior') {
                warnings.push(`Blocked unsafe CSS value in ${prop}`);
                continue;
            }
            const strange = [...val.matchAll(/([\w-]*)\s*\(/g)].map(x => x[1].toLowerCase()).find(name => name && !SAFE_FUNCTIONS.has(name));
            if (strange) {
                warnings.push(`Blocked ${strange}() in ${prop}`);
                continue;
            }
            safeDecls.push(`${prop}: ${val};`);
        }

        if (safeDecls.length > 0) {
            blocks.push({ selector: rawSelector, decls: safeDecls.join(' ') });
        }
    }

    const css = blocks.map(b => `${b.selector} { ${b.decls} }`).join('\n');
    return { ok: true, css, warnings };
}

function scopeCssBlocks(sanitizedCss, scopeSelector) {
    if (!sanitizedCss) return '';
    return sanitizedCss.replace(/([^{}]+)\{([^{}]*)\}/g, (_all, rawSel, body) => {
        const scoped = rawSel
            .split(/,(?![^()]*\))/) // not the commas in :is(a, b)
            .map(s => s.trim())
            .filter(Boolean)
            .map(s => (s.startsWith(scopeSelector) ? s : `${scopeSelector} ${s}`))
            .join(', ');
        return `${scoped} {${body}}`;
    });
}

function frameCssFor(frame, scope, radiusPx) {
    const r = `${radiusPx}px`;
    if (frame === 'ornate') {
        return `
${scope} .mes {
  border-radius: ${r};
  border-style: double;
  border-width: 3px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: inset 0 0 0 1px rgba(255, 224, 170, 0.08), 0 6px 20px var(--SmartThemeShadowColor);
}
${scope} #send_form {
  border-radius: ${r};
  border-style: double;
  border-width: 3px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: 0 0 22px var(--scene-accent-glow);
}
${scope} .drawer-content {
  border-color: var(--SmartThemeBorderColor);
}`;
    }
    if (frame === 'tech') {
        return `
${scope} .mes {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-left-width: 3px;
  border-color: var(--SmartThemeBorderColor);
  border-left-color: var(--SmartThemeQuoteColor);
  box-shadow: 0 0 14px var(--scene-accent-glow);
}
${scope} #send_form {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: 0 0 18px var(--scene-accent-glow);
}
${scope} .drawer-content {
  border-color: var(--SmartThemeBorderColor);
}`;
    }
    if (frame === 'crisp') {
        return `
${scope} .mes {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: 0 4px 14px var(--SmartThemeShadowColor);
}
${scope} #send_form {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-color: var(--SmartThemeBorderColor);
}`;
    }
    // Default: 'soft'
    return `
${scope} .mes {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: 0 6px 18px var(--SmartThemeShadowColor);
}
${scope} #send_form {
  border-radius: ${r};
  border-style: solid;
  border-width: 1px;
  border-color: var(--SmartThemeBorderColor);
  box-shadow: 0 4px 20px var(--scene-accent-glow);
}`;
}

function ambientCssFor(ambient, scope) {
    if (!ambient || ambient === 'none') return '';
    const base = `
${scope} #st-scene-ambient {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 1;
  overflow: hidden;
}`;
    if (ambient === 'candlelight') {
        return `${base}
${scope} #st-scene-ambient {
  background: radial-gradient(ellipse at 50% 100%, var(--scene-accent-glow) 0%, transparent 62%);
  animation: st-scene-flicker 5s ease-in-out infinite alternate;
}
@keyframes st-scene-flicker {
  0% { opacity: 0.65; }
  50% { opacity: 0.95; }
  100% { opacity: 0.72; }
}`;
    }
    if (ambient === 'rain') {
        return `${base}
${scope} #st-scene-ambient {
  background-image: repeating-linear-gradient(108deg, rgba(160, 210, 255, 0.08) 0px, rgba(160, 210, 255, 0.08) 1px, transparent 1px, transparent 42px);
  background-size: 200% 200%;
  animation: st-scene-rain 1.8s linear infinite;
}
@keyframes st-scene-rain {
  from { background-position: 0 0; }
  to { background-position: -84px 220px; }
}`;
    }
    if (ambient === 'snow') {
        return `${base}
${scope} #st-scene-ambient {
  background-image:
    radial-gradient(2px 2px at 20% 25%, rgba(255, 255, 255, 0.5), transparent),
    radial-gradient(1.5px 1.5px at 70% 15%, rgba(255, 255, 255, 0.45), transparent),
    radial-gradient(2px 2px at 45% 65%, rgba(255, 255, 255, 0.35), transparent),
    radial-gradient(1.5px 1.5px at 85% 80%, rgba(255, 255, 255, 0.4), transparent);
  background-size: 280px 280px;
  animation: st-scene-snow 14s linear infinite;
}
@keyframes st-scene-snow {
  from { background-position: 0 0; }
  to { background-position: 60px 280px; }
}`;
    }
    if (ambient === 'fireflies') {
        return `${base}
${scope} #st-scene-ambient {
  background-image:
    radial-gradient(3px 3px at 18% 72%, var(--scene-accent-glow), transparent),
    radial-gradient(2.5px 2.5px at 62% 38%, rgba(220, 255, 175, 0.35), transparent),
    radial-gradient(3px 3px at 84% 64%, rgba(220, 255, 175, 0.28), transparent);
  animation: st-scene-flicker 6s ease-in-out infinite alternate;
}
@keyframes st-scene-flicker {
  0% { opacity: 0.4; }
  100% { opacity: 0.95; }
}`;
    }
    if (ambient === 'neon') {
        return `${base}
${scope} #st-scene-ambient {
  box-shadow: inset 0 0 90px var(--scene-accent-glow);
  opacity: 0.75;
}`;
    }
    if (ambient === 'sunbeam') {
        return `${base}
${scope} #st-scene-ambient {
  background: radial-gradient(ellipse at 12% 0%, var(--scene-accent-glow) 0%, transparent 58%);
  opacity: 0.85;
}`;
    }
    return '';
}

function compileThemeCss(rawTheme, opts = {}) {
    const norm = themes.normalizeTheme(rawTheme);
    if (!norm.ok) return { ok: false, error: norm.error, css: '', warnings: [] };

    const t = norm.theme;
    const id = safeScopeId(t.id);
    const scope = `html[data-scene-theme="${id}"]`;
    const transitionMs = Math.max(0, Math.min(2000, Number(opts.transitionMs ?? 450)));
    const p = t.palette;
    const fontStack = FONT_STACKS[t.style.font] || null;
    const warnings = [];

    const text = themes.parseColor(p.body);
    const vars = [
        `--SmartThemeBodyColor: ${p.body};`,
        `--SmartThemeEmColor: ${p.em};`,
        `--SmartThemeQuoteColor: ${p.quote};`,
        `--SmartThemeUnderlineColor: ${p.underline};`,
        `--SmartThemeBlurTintColor: ${p.blurTint};`,
        `--SmartThemeChatTintColor: ${p.chatTint};`,
        `--SmartThemeUserMesBlurTintColor: ${p.userMes};`,
        `--SmartThemeBotMesBlurTintColor: ${p.botMes};`,
        `--SmartThemeBorderColor: ${p.border};`,
        `--SmartThemeShadowColor: ${p.shadow};`,
        `--SmartThemeBlurStrength: ${p.blurPx}px;`,
        // SillyTavern makes the colour of ticks in boxes from these.
        `--SmartThemeCheckboxBgColorR: ${text.r};`,
        `--SmartThemeCheckboxBgColorG: ${text.g};`,
        `--SmartThemeCheckboxBgColorB: ${text.b};`,
        `--scene-accent-glow: ${p.accentGlow};`,
        `--scene-radius: ${t.style.radiusPx}px;`,
    ];
    if (fontStack) {
        vars.push(`--mainFontFamily: ${fontStack};`);
    }

    const parts = [
        `/* Scene Atmosphere: ${id} */`, // (never the name: it could end the comment)
        // SillyTavern writes its own colours on <html> itself: only !important wins over that.
        `${scope} {\n  ${vars.map(v => v.replace(/;$/, ' !important;')).join('\n  ')}\n}`,
        `${scope} #chat, ${scope} .mes, ${scope} #send_form, ${scope} .drawer-content, ${scope} #top-bar {`,
        `  transition: background-color ${transitionMs}ms ease, border-color ${transitionMs}ms ease, color ${transitionMs}ms ease, box-shadow ${transitionMs}ms ease;`,
        `}`,
        frameCssFor(t.style.frame, scope, t.style.radiusPx),
    ];

    if (fontStack) {
        parts.push(`${scope} .mes_text, ${scope} #send_textarea { font-family: ${fontStack}; }`);
    }

    if (opts.ambient !== false && t.style.ambient !== 'none') {
        parts.push(ambientCssFor(t.style.ambient, scope));
    }

    if (t.customCss) {
        const clean = sanitizeCustomCss(t.customCss);
        warnings.push(...clean.warnings);
        if (clean.css) {
            parts.push(scopeCssBlocks(clean.css, scope));
        }
    }

    parts.push(`@media (prefers-reduced-motion: reduce) {
  ${scope} #chat, ${scope} .mes, ${scope} #send_form, ${scope} .drawer-content, ${scope} #top-bar { transition: none !important; }
  ${scope} #st-scene-ambient { animation: none !important; display: none !important; }
}`);

    return {
        ok: true,
        id,
        css: parts.join('\n\n'),
        warnings,
        bodyContrast: p.contrast?.bodyContrast || 0,
    };
}

module.exports = {
    FONT_STACKS,
    FORBIDDEN_CSS_PROPS,
    safeScopeId,
    sanitizeCustomCss,
    compileThemeCss,
};
