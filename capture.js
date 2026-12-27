// capture.js — Main-process F8 screen capture overlay controller (Batch 44).
// Freezes the active window (SillyTavern, top bar, side panel, dialogs, or launcher)
// inside a sandboxed WebContentsView above all content so nothing leaves the PC.
import { WebContentsView, ipcMain, clipboard, nativeImage, dialog, screen } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { boxesAt } from './shared/capture.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_PNG_BYTES = 40 * 1024 * 1024; // (the same in recorder.js)
const MAX_AREAS = 8;

const WORLD = 7441; // (a world of its own in the page: SillyTavern's scripts and extensions don't see it)
const AT = `(${boxesAt})`;

let host = null;
let ipcWired = false;
const active = new Map(); // win -> session
const bySender = new Map(); // overlay webContents.id -> session
const starting = new Set(); // windows currently capturing

const isValidPng = buf => Buffer.isBuffer(buf) && buf.length > 8 && buf.length <= MAX_PNG_BYTES && buf.subarray(0, 8).equals(PNG_SIG);

function decodePngBase64(raw) {
    if (typeof raw !== 'string') return null;
    const stripped = raw.replace(/^data:image\/png;base64,/, '');
    if (!stripped || stripped.length > Math.ceil(MAX_PNG_BYTES * 4 / 3) + 64) return null;
    const buf = Buffer.from(stripped, 'base64');
    return isValidPng(buf) ? buf : null;
}

const stampName = () => {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `sillytavern-note-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
};

function wireIpc() {
    if (ipcWired) return;
    ipcWired = true;
    const getSession = e => bySender.get(e.sender?.id) || null;

    ipcMain.handle('capture:init', e => {
        const s = getSession(e);
        if (!s) throw new Error('not a capture overlay');
        return {
            contentSize: s.contentSize,
            scaleFactor: s.scaleFactor,
            views: s.views,
            canNote: Boolean(host?.isRecorderOn?.()),
            from: s.from,
            hasMoment: Boolean(s.moment),
            before: host?.lastMark?.() || null, notes: host?.isRecorderOn?.() ? host.marks().length : 0,
        };
    });

    // What stands at this point of the window (the page below is still there)
    ipcMain.handle('capture:at', async (e, x, y) => {
        const s = getSession(e);
        if (!s || !Number.isFinite(x) || !Number.isFinite(y)) return [];
        return below(s, x, y);
    });

    // The user's own notes
    const own = e => (getSession(e) && host?.isRecorderOn?.() ? host : null);
    ipcMain.handle('capture:notes', e => (own(e)?.marks() || []).slice(0, 200).map(n => ({ t: n.t, word: n.word || '', kind: n.kind || '', follows: n.follows || 0, pictures: (n.areas?.length ? n.areas.map(a => a.picture) : [n.picture]).filter(Boolean) })));
    ipcMain.handle('capture:picture', (e, name, small) => {
        const file = own(e)?.pictureFile(name); if (!file) return '';
        try { const img = nativeImage.createFromPath(file), z = img.getSize(); if (img.isEmpty()) return ''; return (small ? img.resize(z.width > z.height ? { width: Math.min(z.width, 150) } : { height: Math.min(z.height, 110) }) : img).toDataURL(); } catch { return ''; }
    });
    ipcMain.handle('capture:change', async (e, t, word) => (await own(e)?.changeMark(Number(t), word === null ? null : String(word ?? ''))) || { error: 'off' });
    ipcMain.on('capture:folder', e => own(e)?.openFolder?.());

    ipcMain.handle('capture:copy', (e, pngBase64) => {
        const s = getSession(e);
        if (!s) return { ok: false, error: 'not a capture overlay' };
        const buf = decodePngBase64(pngBase64);
        if (!buf) return { ok: false, error: 'Invalid PNG image.' };
        const img = nativeImage.createFromBuffer(buf);
        if (img.isEmpty()) return { ok: false, error: 'Empty PNG image.' };
        clipboard.writeImage(img);
        return { ok: true };
    });

    ipcMain.handle('capture:save-as', async (e, pngBase64) => {
        const s = getSession(e);
        if (!s || s.win.isDestroyed()) return { ok: false, error: 'not a capture overlay' };
        const buf = decodePngBase64(pngBase64);
        if (!buf) return { ok: false, error: 'Invalid PNG image.' };
        const res = await dialog.showSaveDialog(s.win, {
            title: 'Save screenshot',
            defaultPath: stampName(),
            filters: [{ name: 'PNG Image', extensions: ['png'] }],
        });
        if (res.canceled || !res.filePath) return { ok: true, canceled: true };
        try { fs.writeFileSync(res.filePath, buf); } catch (err) { host?.logLine?.(`Saving a screenshot failed: ${err.message}`); return { ok: false, error: 'It couldn\'t be saved there. Try another folder.' }; }
        return { ok: true, canceled: false, filePath: res.filePath };
    });

    ipcMain.handle('capture:note', async (e, payload) => {
        const s = getSession(e);
        if (!s) return { ok: false, error: 'not a capture overlay' };
        if (!host?.isRecorderOn?.()) return { ok: false, error: 'Recorder is off.' };
        const rawAreas = Array.isArray(payload?.areas) ? payload.areas.slice(0, MAX_AREAS) : [];
        const pictures = [];
        for (const a of rawAreas) {
            const buf = decodePngBase64(a?.pngBase64);
            if (!buf) return { ok: false, error: 'The picture is too large to keep. Mark a smaller area, or use Save as.' };
            const rect = Array.isArray(a?.rect) && a.rect.length === 4
                ? a.rect.map(v => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0))
                : undefined;
            // (what is under a mark: the one who reads the note knows which button the arrow means)
            const marks = [];
            for (const m of Array.isArray(a?.marks) ? a.marks.slice(0, 40) : []) marks.push({ tool: m?.tool, n: m?.n, text: m?.text, tokens: Number.isFinite(m?.x) && Number.isFinite(m?.y) ? (await below(s, m.x, m.y))[0]?.tokens : undefined });
            const mid = Array.isArray(a?.tokens) ? a.tokens : rect && (await below(s, rect[0] + rect[2] / 2, rect[1] + rect[3] / 2)).find(b => b.rect[2] >= rect[2] * 0.8 && b.rect[3] >= rect[3] * 0.8)?.tokens;
            pictures.push({ png: buf, rect, marks, tokens: mid || undefined });
        }
        const word = String(payload?.word ?? '');
        const r = await host.mark({
            ...(s.moment || { open: [], before: [], size: s.contentSize }),
            from: s.from,
            word, kind: payload?.kind, follows: Number(payload?.follows) || undefined,
            pictures,
        }, null);
        if (!r?.ok) return { ok: false, error: 'The note couldn\'t be written.' };
        if (pictures.length && r.areas !== pictures.length) return { ok: false, error: 'The words are kept, but the picture couldn\'t be written. Save as still works.' };
        s.done = true;
        setTimeout(() => { if (active.get(s.win) === s) close(s.win); }, 700); // (it says "Noted." for a moment)
        return { ok: true, count: pictures.length };
    });

    ipcMain.on('capture:close', e => {
        const s = getSession(e);
        if (s) close(s.win);
    });
}

async function below(s, x, y) {
    for (const v of [...s.targets].reverse()) { // (the last one lies on top)
        const wc = v.webContents; if (!wc || wc.isDestroyed()) continue;
        const b = v.getBounds(); if (x < b.x || y < b.y || x >= b.x + b.width || y >= b.y + b.height) continue;
        const z = wc.getZoomFactor() || 1;
        const got = await Promise.race([wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${AT}(${(x - b.x) / z}, ${(y - b.y) / z})` }]).catch(() => []), new Promise(r => setTimeout(r, 250, []))]);
        return (Array.isArray(got) ? got : []).map(o => ({ rect: [b.x + o.rect[0] * z, b.y + o.rect[1] * z, o.rect[2] * z, o.rect[3] * z].map(Math.round), tokens: o.tokens, name: host?.nameOf?.(o.tokens) || '' }));
    }
    return [];
}

// host: { isRecorderOn(), mark(raw, wc), logLine, getMoment(stWin), nameOf(tokens), marks(), lastMark(), changeMark(t, word), pictureFile(name), openFolder() }
export function initCapture(h) {
    host = h;
    wireIpc();
}

export const isOpen = win => active.has(win);

export function close(win) {
    const s = active.get(win);
    if (!s) return false;
    active.delete(win);
    bySender.delete(s.wcId);
    if (!win.isDestroyed()) {
        try { win.removeListener('resize', s.onResize); } catch { /* gone */ }
        try { win.removeListener('closed', s.onClosed); } catch { /* gone */ }
        try { win.contentView.removeChildView(s.view); } catch { /* gone */ }
    }
    if (!s.view.webContents.isDestroyed()) {
        try { s.view.webContents.close(); } catch { /* gone */ }
    }
    // Return focus to what was underneath.
    if (!win.isDestroyed()) {
        const target = s.stWin?.active?.view?.webContents || win.webContents;
        if (target && !target.isDestroyed()) {
            try { target.focus(); } catch { /* gone */ }
        }
    }
    return true;
}

export async function start({ win, stWin = null, from = 'st', panelId = '' } = {}) {
    if (!win || win.isDestroyed() || starting.has(win)) return false;
    if (active.has(win)) {
        const again = active.get(win).done; // ("Noted." still stands there: the next one)
        close(win);
        if (!again) return false;
    }
    starting.add(win);
    try {
        const [cw, ch] = win.getContentSize();
        if (cw < 1 || ch < 1) return false;

        let moment = null;
        if (host?.isRecorderOn?.()) {
            try {
                if (stWin && typeof host.getMoment === 'function') {
                    moment = await host.getMoment(stWin);
                }
            } catch { /* fall back */ }
            if (!moment || typeof moment !== 'object') {
                moment = { open: [], before: [], size: [cw, ch] };
            }
            const extraOpen = Array.isArray(moment.open) ? [...moment.open] : [];
            if (from === 'launcher' && !extraOpen.includes('launcher')) extraOpen.push('launcher');
            moment = { ...moment, open: extraOpen, size: [cw, ch] };
        }

        const targets = stWin
            ? [stWin.bar, stWin.active?.view, stWin.side?.view].filter(v => v && !v.webContents.isDestroyed() && v.getBounds().width > 0 && v.getBounds().height > 0)
            : [{ webContents: win.webContents, getBounds: () => ({ x: 0, y: 0, width: cw, height: ch }) }];

        const views = [];
        let scaleFactor = 0;
        for (const v of targets) {
            if (!v.webContents || v.webContents.isDestroyed()) continue;
            const b = v.getBounds();
            if (b.width <= 0 || b.height <= 0) continue;
            try {
                const img = await v.webContents.capturePage();
                const sz = img.getSize();
                if (sz.width <= 0 || sz.height <= 0) continue;
                if (!scaleFactor) scaleFactor = sz.width / b.width;
                views.push({
                    bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
                    pixelSize: [sz.width, sz.height],
                    dataUrl: img.toDataURL(),
                });
            } catch (err) {
                host?.logLine?.(`Capture view failed: ${err?.message || err}`);
            }
        }
        if (!views.length) return false;
        if (!scaleFactor || !Number.isFinite(scaleFactor)) {
            try { scaleFactor = screen.getDisplayMatching(win.getBounds()).scaleFactor || 1; } catch { scaleFactor = 1; }
        }
        if (win.isDestroyed()) return false;

        const view = new WebContentsView({
            webPreferences: {
                preload: path.join(__dirname, 'capture-preload.cjs'),
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                partition: 'capture-overlay',
            },
        });
        const wc = view.webContents;
        const onResize = () => {
            if (win.isDestroyed() || view.webContents.isDestroyed()) return;
            const [w, h] = win.getContentSize();
            view.setBounds({ x: 0, y: 0, width: w, height: h });
        };
        const onClosed = () => close(win);
        const session = {
            win,
            stWin,
            view,
            wcId: wc.id,
            contentSize: [cw, ch],
            scaleFactor,
            views, targets, done: false,
            from: from === 'sidepanel' || from === 'launcher' ? from : 'st',
            panelId: String(panelId || ''),
            moment,
            onResize,
            onClosed,
        };
        active.set(win, session);
        bySender.set(wc.id, session);
        win.on('resize', onResize);
        win.on('closed', onClosed);
        win.contentView.addChildView(view);
        view.setBounds({ x: 0, y: 0, width: cw, height: ch });
        wc.setWindowOpenHandler(() => ({ action: 'deny' }));
        wc.on('will-navigate', e => e.preventDefault());
        await wc.loadFile(path.join(__dirname, 'capture.html'));
        wc.focus();
        return true;
    } catch (err) {
        host?.logLine?.(`Capture start failed: ${err?.message || err}`);
        close(win);
        return false;
    } finally {
        starting.delete(win);
    }
}
