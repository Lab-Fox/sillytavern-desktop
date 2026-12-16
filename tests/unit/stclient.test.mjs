// Requests to a SillyTavern server (stclient.js): an answer always comes, also
// when the server stops in the middle of one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';

import { request } from '../../stclient.js';

const serve = fn => new Promise(r => { const s = http.createServer(fn); s.listen(0, '127.0.0.1', () => r(s)); });
test('a server that stops in the middle of its answer gives an error, not silence', async () => {
    const s = await serve((q, res) => { res.writeHead(200, { 'Content-Length': 1000 }); res.write('half'); setTimeout(() => res.destroy(), 50); });
    const r = await Promise.race([request(`http://127.0.0.1:${s.address().port}`, 'GET', '/').then(() => 'answered', e => `error: ${e.message}`), new Promise(x => setTimeout(() => x('nothing after 3 s'), 3000))]);
    s.close();
    assert.match(r, /^error: .*stopped/);
});
test('a whole answer is as before', async () => {
    const s = await serve((q, res) => res.end('{"a":1}'));
    const r = await request(`http://127.0.0.1:${s.address().port}`, 'GET', '/');
    s.close();
    assert.deepEqual([r.status, r.text], [200, '{"a":1}']);
});
