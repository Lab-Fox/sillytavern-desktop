import { tr } from './words.js';
// A file the user adds, read here in the sealed page: text, the text of a PDF, or a picture in a size that models take.
const SIDE = 1568, SMALL = 600000, MOST = 60000000;
const base64 = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

function textOf(bytes) {
    const as = name => new TextDecoder(name, { fatal: name === 'utf-8' }).decode(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be');
    if (bytes.subarray(0, 65536).includes(0)) return null;
    try { return as('utf-8'); } catch { return as('windows-1252'); }
}
async function picture(file) {
    let b; try { b = await createImageBitmap(file); } catch { return null; }
    const part = Math.min(1, SIDE / Math.max(b.width, b.height));
    const w = Math.max(1, Math.round(b.width * part)), h = Math.max(1, Math.round(b.height * part));
    if (part === 1 && file.size <= SMALL && /^image\/(png|jpeg|webp)$/.test(file.type)) { b.close(); return { type: file.type, w, h, data: await base64(file) }; }
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close();
    return { type: 'image/jpeg', w, h, data: await base64(await new Promise(r => { c.toBlob(r, 'image/jpeg', 0.88); })) };
}
// (Mozilla's pdf.js, loaded with the first PDF. A sealed page can't start workers: it runs here.)
let lib = null;
async function pdfText(bytes, name) {
    lib ||= (async () => { const pdf = await import('./pdf/pdf.js'); globalThis.pdfjsWorker = await import('./pdf/worker.js'); return pdf; })().catch(e => { lib = null; throw e; });
    const pdf = await lib; let doc;
    try { doc = await pdf.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true, useWasm: false, useWorkerFetch: false, verbosity: 0 }).promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? tr('"{name}" is locked with a password.', { name }) : tr('"{name}" can\'t be read: the PDF is damaged.', { name })); }
    try {
        const out = [];
        for (let i = 1; i <= doc.numPages; i++) { const page = await doc.getPage(i), t = await page.getTextContent(); out.push(t.items.map(x => (x.str || '') + (x.hasEOL ? '\n' : '')).join('').trim()); page.cleanup(); }
        const text = out.filter(Boolean).join('\n\n'); if (!text) throw new Error(tr('There is no text in "{name}". It is probably scanned: add pictures of its pages.', { name }));
        return text;
    } finally { doc.loadingTask?.destroy?.(); }
}
export async function readFile(file) {
    const name = file.name || 'picture.png';
    if (file.size > MOST) throw new Error(tr('"{name}" is too big.', { name }));
    if (/^image\/(?!svg)/.test(file.type)) { const p = await picture(file); if (!p) throw new Error(tr('"{name}" can\'t be read as a picture.', { name })); return { name, kind: 'picture', ...p }; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-') return { name, kind: 'text', text: await pdfText(bytes, name) };
    const text = textOf(bytes); if (text === null) throw new Error(tr('"{name}" can\'t be read. Text files, PDFs and pictures can.', { name }));
    return { name, kind: 'text', text: text.replace(/^\ufeff/, '') };
}
