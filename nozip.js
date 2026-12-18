// nozip.js — ask this PC's own SillyTavern server for unzipped answers (Batch 12.5).
// Text is faster to hand to the page without unzipping. Only plain http to
// this PC's own servers: never HTTPS, remote SillyTavern servers, other
// ports or phones (they don't use these Electron sessions).
//
// Electron keeps one webRequest listener per event and session, so a session
// is attached once (WeakSet of the Session object).
const attached = new WeakSet();

export function isOwnServerUrl(url, host, port, extraPorts) {
    try {
        const u = new URL(url);
        if (u.protocol !== 'http:') return false;
        const p = Number(u.port || 80);
        const mainPort = Number(port || 80);
        if (p !== mainPort && !extraPorts?.has?.(p)) return false;
        const h = u.hostname.toLowerCase();
        return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h === String(host || '').toLowerCase();
    } catch {
        return false;
    }
}

export function attachNoZip(ses, check) {
    if (!ses?.webRequest?.onBeforeSendHeaders || attached.has(ses)) return false;
    attached.add(ses);
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*'] }, (details, callback) => {
        if (!check(details.url)) { callback({}); return; }
        const requestHeaders = { ...(details.requestHeaders || {}) };
        for (const key of Object.keys(requestHeaders)) {
            if (key.toLowerCase() === 'accept-encoding') delete requestHeaders[key];
        }
        requestHeaders['Accept-Encoding'] = 'identity';
        callback({ requestHeaders });
    });
    return true;
}
