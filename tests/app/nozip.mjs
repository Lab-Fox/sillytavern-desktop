// Not zipped (nozip.js, Batch 12.5): the app asks this PC's own SillyTavern
// for uncompressed answers (Accept-Encoding: identity), so text reaches the
// page faster. HTTPS, remote servers and other ports stay as they were.
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const NAME = 'nozip';
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await new Promise(x => setTimeout(x, 200)); } return r; };

// Control: a server that isn't this app's own. It reports the Accept-Encoding
// it saw, so the test can tell whether Electron changed the header.
const seen = [];
const echo = http.createServer((req, res) => {
    const ae = String(req.headers['accept-encoding'] || '');
    seen.push(ae);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'X-Saw-Accept-Encoding');
    res.setHeader('X-Saw-Accept-Encoding', ae);
    if (/gzip/.test(ae)) {
        res.setHeader('Content-Encoding', 'gzip');
        res.end(zlib.gzipSync('echo body '.repeat(200)));
    } else {
        res.end('echo body '.repeat(200));
    }
});
await new Promise(r => echo.listen(0, '127.0.0.1', r));
const echoPort = echo.address().port;

// Control: the same SillyTavern server, asked directly with gzip accepted,
// does compress. (Proves the server would zip if Electron didn't ask for plain.)
const fetchRaw = (url, ae) => new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.get({ hostname: '127.0.0.1', port: u.port, path: u.pathname, headers: ae ? { 'Accept-Encoding': ae } : {} }, res => {
        let bytes = 0;
        res.on('data', d => { bytes += d.length; });
        res.on('end', () => resolve({ enc: res.headers['content-encoding'] || null, bytes, status: res.statusCode }));
    });
    req.on('error', reject);
});

const scriptBytes = fs.statSync(path.join(CLONE, 'public', 'script.js')).size;
const a = await launch({ name: NAME, settings: TEST_SETTINGS, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext`), 90000);
    await sleep(1000);
    const direct = await fetchRaw('http://127.0.0.1:8123/script.js', 'gzip, deflate, br');
    check('control: server itself zips when gzip is accepted', /gzip|br/.test(direct.enc || '') && direct.bytes < scriptBytes, JSON.stringify({ ...direct, scriptBytes }));

    // The app's own server: plain text, no gzip, same bytes as the file.
    const own = await P.ev(`await (async () => {
        const r = await fetch('/script.js', { cache: 'no-store' });
        const b = await r.arrayBuffer();
        return { enc: r.headers.get('content-encoding'), bytes: b.byteLength, status: r.status };
    })()`);
    check('own server: not zipped (identity), whole file arrives', own?.status === 200 && own.enc === null && own.bytes === scriptBytes, JSON.stringify({ ...own, scriptBytes }));

    // Another server on this PC: header untouched, still compressed.
    const other = await P.ev(`await (async () => {
        const r = await fetch('http://127.0.0.1:${echoPort}/x', { cache: 'no-store' });
        return { saw: r.headers.get('X-Saw-Accept-Encoding'), text: (await r.text()).length };
    })()`);
    check('other server (not the app\'s own): header left alone', /gzip/.test(other?.saw || '') && other.text === 'echo body '.repeat(200).length, JSON.stringify({ ...other, seen }));
} finally {
    await a.quit();
    echo.close();
}
finish();
