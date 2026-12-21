// themeicon.js — Resolves the active theme's logo for window icons, taskbar,
// system tray, top bar (#barLogo), and the retro-pixel boot splash (Batch 18F-A).
// Works in pure Node (unit tests) and with Electron's nativeImage in main.js.
import fs from 'fs';
import path from 'path';

const MAX_BYTES = 512 * 1024;
const MIME_OF = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
};

function readFileAsDataUrl(filePath) {
    try {
        const st = fs.statSync(filePath);
        if (!st.isFile() || st.size <= 0 || st.size > MAX_BYTES) return null;
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_OF[ext] || 'image/png';
        const buf = fs.readFileSync(filePath);
        return { kind: 'file', path: filePath, mime, dataUrl: `data:${mime};base64,${buf.toString('base64')}` };
    } catch {
        return null;
    }
}

function safePackageFile(packagesDir, themeId, relFile) {
    if (!packagesDir || !themeId || !relFile) return null;
    const slug = String(themeId).startsWith('pkg:') ? String(themeId).slice(4) : String(themeId);
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(slug)) return null;
    const base = path.resolve(packagesDir, slug);
    const full = path.resolve(base, String(relFile).replace(/^[/\\]+/, ''));
    if (!full.startsWith(base + path.sep)) return null;
    return full;
}

export function resolveThemeIconData(theme, opts = {}) {
    const appDir = opts.appDir || process.cwd();
    const stDir = opts.stDir || '';
    const packagesDir = opts.packagesDir || '';

    // 1. Packaged .sttheme custom logo file (e.g. assets/logo.png)
    if (theme && typeof theme.logoFile === 'string' && theme.logoFile && theme.id?.startsWith('pkg:')) {
        const pkgPath = safePackageFile(packagesDir, theme.id, theme.logoFile);
        const loaded = pkgPath ? readFileAsDataUrl(pkgPath) : null;
        if (loaded) return { ...loaded, source: 'package' };
    }

    const logo = theme?.logo || 'st';

    // 2. Custom theme inline data URL
    if (typeof logo === 'string' && /^data:image\/(png|jpeg|gif|webp);base64,/i.test(logo)) {
        const mime = /^data:(image\/[a-z]+);/i.exec(logo)?.[1]?.toLowerCase() || 'image/png';
        return { kind: 'dataUrl', mime, dataUrl: logo, source: 'custom' };
    }

    // 3. Built-in nine-tailed fox emblem
    if (logo === 'fox') {
        const fox = readFileAsDataUrl(path.join(appDir, 'assets', 'fox-logo.png'))
            || readFileAsDataUrl(path.join(appDir, 'icon.png'));
        if (fox) return { ...fox, source: 'fox' };
    }

    // 4. Built-in SillyTavern logo (prefers user's real SillyTavern install icon, else crisp pixel fallback)
    if (stDir) {
        for (const rel of ['public/img/apple-icon-144x144.png', 'public/img/logo.png']) {
            const stIcon = readFileAsDataUrl(path.join(stDir, rel));
            if (stIcon) return { ...stIcon, source: 'st-install' };
        }
    }

    const fallback = readFileAsDataUrl(path.join(appDir, 'assets', 'st-logo.png'))
        || readFileAsDataUrl(path.join(appDir, 'icon.png'));
    if (fallback) return { ...fallback, source: 'st-fallback' };

    return { kind: 'none', mime: 'image/png', dataUrl: '', source: 'none' };
}

export function toNativeImage(nativeImageApi, resolved, fallbackIcoPath = '') {
    if (!nativeImageApi) return null;
    try {
        if (resolved?.dataUrl && typeof nativeImageApi.createFromDataURL === 'function') {
            const img = nativeImageApi.createFromDataURL(resolved.dataUrl);
            if (img && !img.isEmpty()) return img;
        }
        if (resolved?.path && typeof nativeImageApi.createFromPath === 'function') {
            const img = nativeImageApi.createFromPath(resolved.path);
            if (img && !img.isEmpty()) return img;
        }
    } catch { /* fall through to fallback */ }
    if (fallbackIcoPath && typeof nativeImageApi.createFromPath === 'function') {
        try {
            const fb = nativeImageApi.createFromPath(fallbackIcoPath);
            if (fb && !fb.isEmpty()) return fb;
        } catch { /* ignore */ }
    }
    return null;
}

const escHtml = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const safeColor = (v, fb) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : fb);

// Cozy 16-bit retro-pixel themed Boot Splash HTML used while a SillyTavern server boots.
// Pure string builder (zero external dependencies) so reloadTab() data:-URL handling keeps working.
export function renderSplashHtml({ colors = {}, logoDataUrl = '', title = 'SillyTavern Desktop', text = 'Starting SillyTavern…', motion = true, isError = false } = {}) {
    const bg = safeColor(colors.bg, '#1c1d21');
    const panel = safeColor(colors.panel, '#26272d');
    const border = safeColor(colors.border, '#3d3e47');
    const accent = safeColor(isError ? colors.bad : colors.accent, isError ? '#f28a6c' : '#d65a52');
    const titleCol = safeColor(colors.title, '#efede6');
    const textCol = safeColor(colors.text, '#d9d7d0');
    const muted = safeColor(colors.muted, '#9c9ba4');
    const hasLogo = typeof logoDataUrl === 'string' && /^data:image\/[a-z0-9+.-]+;base64,/i.test(logoDataUrl);
    const logoTag = hasLogo
        ? `<img class="sp-logo" src="${logoDataUrl}" alt="">`
        : `<div class="sp-logo sp-ph">ST</div>`;
    const animCss = motion && !isError
        ? '@keyframes sp-step{0%,100%{opacity:.22;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}.sp-seg{animation:sp-step 1.1s steps(2) infinite}.sp-seg:nth-child(2){animation-delay:.12s}.sp-seg:nth-child(3){animation-delay:.24s}.sp-seg:nth-child(4){animation-delay:.36s}.sp-seg:nth-child(5){animation-delay:.48s}.sp-seg:nth-child(6){animation-delay:.6s}.sp-seg:nth-child(7){animation-delay:.72s}.sp-seg:nth-child(8){animation-delay:.84s}'
        : '';
    const barHtml = isError
        ? ''
        : '<div class="sp-bar" aria-hidden="true">' + '<i class="sp-seg"></i>'.repeat(8) + '</div>';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${escHtml(text)}</title><style>*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;overflow:hidden;background:${bg};color:${textCol};font:15px/1.45 "Departure Mono","Consolas","Segoe UI",monospace;-webkit-font-smoothing:none}body{display:flex;align-items:center;justify-content:center;padding:24px;background-image:radial-gradient(circle at 50% 42%,color-mix(in srgb,${accent} 10%,transparent),transparent 62%)}.sp-card{position:relative;width:min(420px,100%);padding:26px 24px 22px;background:${panel};border:2px solid ${border};box-shadow:0 0 0 2px ${bg},6px 6px 0 rgba(0,0,0,.48);text-align:center}.sp-card::before{content:"";position:absolute;left:-2px;right:-2px;top:-2px;height:4px;background:${accent}}.sp-logo{width:84px;height:84px;margin:0 auto 14px;display:block;image-rendering:pixelated;border:2px solid ${border};background:${bg};box-shadow:3px 3px 0 rgba(0,0,0,.4)}.sp-ph{display:flex;align-items:center;justify-content:center;color:${titleCol};font-weight:700;font-size:26px}.sp-title{color:${titleCol};font-size:18px;font-weight:700;letter-spacing:.6px;margin-bottom:6px}.sp-msg{color:${muted};font-size:13.5px;min-height:20px;word-break:break-word}.sp-bar{display:inline-flex;gap:5px;margin-top:16px;padding:4px 6px;background:${bg};border:2px solid ${border}}.sp-seg{display:block;width:12px;height:10px;background:${accent}}${animCss}</style></head><body><div class="sp-card">${logoTag}<div class="sp-title">${escHtml(title)}</div><div class="sp-msg">${escHtml(text)}</div>${barHtml}</div></body></html>`;
}
