// shared/capture.js — Pure geometry, annotation drawing, and irreversible redaction
// helpers for Batch 44 (F8 screen capture). Runs cleanly in both capture.html and Node unit tests.

export const MIN_AREA = 12;
export const MAX_AREAS = 8;
export const COLORS = ['#e85449', '#f0a93a', '#4ec98b', '#58a6ff', '#f4f5f7'];
export const HIDE_BG = '#181a20';
export const HIDE_TILE = '#2a2d36';

export function normalizeRect(x0, y0, x1, y1, maxW, maxH) {
    const W = Number.isFinite(maxW) ? Math.max(0, Math.round(maxW)) : 0;
    const H = Number.isFinite(maxH) ? Math.max(0, Math.round(maxH)) : 0;
    const left = Math.max(0, Math.min(W, Math.round(Math.min(x0, x1))));
    const right = Math.max(0, Math.min(W, Math.round(Math.max(x0, x1))));
    const top = Math.max(0, Math.min(H, Math.round(Math.min(y0, y1))));
    const bottom = Math.max(0, Math.min(H, Math.round(Math.max(y0, y1))));
    const width = right - left;
    const height = bottom - top;
    if (width < MIN_AREA || height < MIN_AREA) return null;
    return { x: left, y: top, width, height };
}

export function scaleRect(rect, scaleX, scaleY, imgW, imgH) {
    const sx = Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1;
    const sy = Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1;
    const W = Math.max(1, Math.round(imgW));
    const H = Math.max(1, Math.round(imgH));
    const x = Math.max(0, Math.min(W - 1, Math.round(rect.x * sx)));
    const y = Math.max(0, Math.min(H - 1, Math.round(rect.y * sy)));
    const right = Math.max(x + 1, Math.min(W, Math.round((rect.x + rect.width) * sx)));
    const bottom = Math.max(y + 1, Math.min(H, Math.round((rect.y + rect.height) * sy)));
    return { x, y, width: right - x, height: bottom - y };
}

// Irreversible opaque checkerboard fill: completely overwrites original pixels with alpha = 1.
function drawHide(ctx, item, scale) {
    const x = Math.round(item.x);
    const y = Math.round(item.y);
    const w = Math.round(item.width);
    const h = Math.round(item.height);
    if (w <= 0 || h <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = HIDE_BG;
    ctx.fillRect(x, y, w, h);
    const tile = Math.max(6, Math.round(8 * scale));
    ctx.fillStyle = HIDE_TILE;
    for (let ty = 0; ty < h; ty += tile) {
        const th = Math.min(tile, h - ty);
        const rowOdd = Math.floor(ty / tile) & 1;
        for (let tx = rowOdd ? tile : 0; tx < w; tx += tile * 2) {
            const tw = Math.min(tile, w - tx);
            ctx.fillRect(x + tx, y + ty, tw, th);
        }
    }
    ctx.restore();
}

export function drawAnnotation(ctx, item, scale = 1) {
    if (!item || typeof item !== 'object') return;
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    if (item.tool === 'hide') {
        drawHide(ctx, item, s);
        return;
    }
    const color = typeof item.color === 'string' && item.color ? item.color : COLORS[0];
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (item.tool === 'pen') {
        const pts = Array.isArray(item.points) ? item.points : [];
        if (pts.length === 1) {
            const r = Math.max(1.5, 2 * s);
            ctx.beginPath();
            ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
            ctx.fill();
        } else if (pts.length > 1) {
            ctx.lineWidth = Math.max(2, 3 * s);
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
        }
    } else if (item.tool === 'arrow') {
        const { x0, y0, x1, y1 } = item;
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len >= 2) {
            const lw = Math.max(2, 3 * s);
            const headLen = Math.min(len * 0.6, Math.max(10, 14 * s));
            const angle = Math.atan2(dy, dx);
            const spread = Math.PI / 6;
            const shaftEndX = x1 - Math.cos(angle) * headLen * 0.55;
            const shaftEndY = y1 - Math.sin(angle) * headLen * 0.55;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(shaftEndX, shaftEndY);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x1 - headLen * Math.cos(angle - spread), y1 - headLen * Math.sin(angle - spread));
            ctx.lineTo(x1 - headLen * Math.cos(angle + spread), y1 - headLen * Math.sin(angle + spread));
            ctx.closePath();
            ctx.fill();
        }
    } else if (item.tool === 'box') {
        ctx.lineWidth = Math.max(2, 2.5 * s);
        ctx.strokeRect(item.x, item.y, item.width, item.height);
    } else if (item.tool === 'text') {
        const text = String(item.text || '');
        if (text) {
            const px = Math.max(11, Math.round(15 * s));
            ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
            ctx.textBaseline = 'top';
            ctx.lineWidth = Math.max(2, 3 * s);
            ctx.strokeStyle = 'rgba(15, 17, 22, 0.88)';
            ctx.strokeText(text, item.x, item.y);
            ctx.fillText(text, item.x, item.y);
        }
    }
    ctx.restore();
}

export function translateStroke(item, dx, dy, sx = 1, sy = 1) {
    if (item.tool === 'pen') {
        return { ...item, points: (item.points || []).map(p => ({ x: (p.x - dx) * sx, y: (p.y - dy) * sy })) };
    }
    if (item.tool === 'arrow') {
        return { ...item, x0: (item.x0 - dx) * sx, y0: (item.y0 - dy) * sy, x1: (item.x1 - dx) * sx, y1: (item.y1 - dy) * sy };
    }
    if (item.tool === 'box' || item.tool === 'hide') {
        return { ...item, x: (item.x - dx) * sx, y: (item.y - dy) * sy, width: item.width * sx, height: item.height * sy };
    }
    if (item.tool === 'text') {
        return { ...item, x: (item.x - dx) * sx, y: (item.y - dy) * sy };
    }
    return item;
}

// hides: what is covered in the whole window (window coordinates). It is covered in every area, whichever it was drawn in.
export function renderAreaToCanvas(baseCanvas, area, scaleX, scaleY, createCanvas, hides = []) {
    const src = scaleRect(area.rect, scaleX, scaleY, baseCanvas.width, baseCanvas.height);
    const out = createCanvas(src.width, src.height);
    const ctx = out.getContext('2d');
    ctx.drawImage(baseCanvas, src.x, src.y, src.width, src.height, 0, 0, src.width, src.height);
    const avgScale = (scaleX + scaleY) / 2;
    for (const item of hides) drawAnnotation(ctx, translateStroke(item, area.rect.x, area.rect.y, scaleX, scaleY), avgScale);
    for (const item of area.strokes || []) {
        drawAnnotation(ctx, translateStroke(item, area.rect.x, area.rect.y, scaleX, scaleY), avgScale);
    }
    return out;
}

export function compositeAreaCanvases(canvases, createCanvas, gap = 12) {
    if (!canvases.length) return null;
    if (canvases.length === 1) return canvases[0];
    const pad = 12;
    const width = Math.max(...canvases.map(c => c.width)) + pad * 2;
    const height = canvases.reduce((sum, c) => sum + c.height, 0) + gap * (canvases.length - 1) + pad * 2;
    const out = createCanvas(width, height);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#14161c';
    ctx.fillRect(0, 0, width, height);
    let y = pad;
    for (const c of canvases) {
        const x = Math.round((width - c.width) / 2);
        ctx.drawImage(c, x, y);
        ctx.strokeStyle = '#3a3d47';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 0.5, y - 0.5, c.width + 1, c.height + 1);
        y += c.height + gap;
    }
    return out;
}
