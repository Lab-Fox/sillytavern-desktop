// An add-on's own page in the launcher (manifest "page"): st-addon://<id>/<file>, shown in a frame of the launcher.
// The frame is sealed (no origin, no Node, no preload, no network): it gets the files beside its page and the app's own
// look (/_app/…), and talks to its add-on through the launcher (addonpage.js).
// (allow-forms: without it a form's submit event never comes. Sending one anywhere is stopped by form-action.)
import { protocol } from 'electron';
import path from 'path';
import fs from 'fs';
import { TYPES, inside, safeRel } from './themeroute.js';

const PAGE_TYPES = { ...TYPES, '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const typeOf = f => PAGE_TYPES[path.extname(f).toLowerCase()];

const csp = self => [
    'sandbox allow-scripts allow-forms', "default-src 'none'", `script-src ${self}`, `style-src 'unsafe-inline' ${self}`, `img-src ${self} data: blob:`, `font-src ${self}`,
    "connect-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'none'", "webrtc 'block'",
].join('; ');

// { root, rel } of an address, or null. page(id) → { root } of an add-on that is on.
export function addonFile(url, page, appDir) {
    let u, rel;
    try { u = new URL(url); rel = decodeURIComponent(u.pathname.slice(1)); } catch { return null; }
    if (u.protocol !== 'st-addon:' || !ID.test(u.hostname) || u.username || u.password || u.port || /%(2f|5c|00)/i.test(u.pathname)) return null;
    if (!safeRel(rel) || !typeOf(rel)) return null;
    const p = page(u.hostname);
    if (!p) return null;
    if (!rel.startsWith('_app/')) return { root: p.root, rel };
    const name = rel.slice(5);
    if (name === 'page.js' || name === 'page.css') return { root: appDir, rel: `addon${name}` };
    return /^fonts\/[a-z0-9-]+\.woff2$/.test(name) ? { root: appDir, rel: name } : null;
}

async function serve(request, { page, appDir }) {
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    const origin = request.headers.get('origin');
    if (origin && origin !== 'file://' && origin !== 'null') return new Response(null, { status: 403 });
    const found = addonFile(request.url, page, appDir);
    if (!found) return new Response(null, { status: 404 });
    const file = path.join(found.root, ...found.rel.split('/'));
    let body;
    try {
        // (links on disk are followed first; inside the built app's archive there are none)
        if (found.root !== appDir && !inside(await fs.promises.realpath(found.root), await fs.promises.realpath(file))) return new Response(null, { status: 404 });
        body = await fs.promises.readFile(file);
    } catch { return new Response(null, { status: 404 }); }
    const u = new URL(request.url);
    return new Response(body, { headers: {
        'content-type': typeOf(file), 'x-content-type-options': 'nosniff', 'content-security-policy': csp(`${u.protocol}//${u.host}`),
        'access-control-allow-origin': origin || 'null', 'cache-control': 'no-cache',
    } });
}

export function initAddonPages(o) {
    protocol.handle('st-addon', request => serve(request, o).catch(() => new Response(null, { status: 500 })));
}
