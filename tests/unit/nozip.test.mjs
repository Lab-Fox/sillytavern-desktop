// nozip.js (Batch 12.5): only this PC's own plain-http SillyTavern servers get
// Accept-Encoding: identity; HTTPS, remote servers and other ports do not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOwnServerUrl, attachNoZip } from '../../nozip.js';

test('own server: plain http on this PC and its app ports only', () => {
    const extra = new Set([8456]);
    assert.equal(isOwnServerUrl('http://localhost:8123/api/settings/get', 'localhost', 8123, extra), true);
    assert.equal(isOwnServerUrl('http://127.0.0.1:8123/', '127.0.0.1', 8123, extra), true);
    assert.equal(isOwnServerUrl('http://[::1]:8123/', 'localhost', 8123, extra), true);
    assert.equal(isOwnServerUrl('http://st-pc.local:8123/', 'st-pc.local', 8123, extra), true);
    assert.equal(isOwnServerUrl('http://localhost:8456/', 'localhost', 8123, extra), true);
    assert.equal(isOwnServerUrl('http://localhost:8456/', 'localhost', 8123, new Map([[8456, 'srv']])), true);
    assert.equal(isOwnServerUrl('http://localhost:8199/', 'localhost', 8123, extra), false);
});

test('not https, remote servers, other hosts or other ports', () => {
    assert.equal(isOwnServerUrl('https://localhost:8123/', 'localhost', 8123), false);
    assert.equal(isOwnServerUrl('https://st-pc.local:8123/', 'st-pc.local', 8123), false);
    assert.equal(isOwnServerUrl('http://203.0.113.9:8123/', '127.0.0.1', 8123), false);
    assert.equal(isOwnServerUrl('http://203.0.113.9:8123/', 'localhost', 8123), false);
    assert.equal(isOwnServerUrl('http://localhost:8000/', 'localhost', 8123), false);
    assert.equal(isOwnServerUrl('ws://localhost:8123/', 'localhost', 8123), false);
    assert.equal(isOwnServerUrl('not a url', 'localhost', 8123), false);
    assert.equal(isOwnServerUrl('http://localhost/', 'localhost', 80), true);
});

test('attachOnce: sets identity on own requests, leaves others alone, one listener per session', () => {
    const regs = [];
    const ses = { webRequest: { onBeforeSendHeaders(filter, fn) { regs.push({ filter, fn }); } } };
    const own = url => url.includes(':8123/');
    assert.equal(attachNoZip(ses, own), true);
    assert.equal(attachNoZip(ses, own), false);
    assert.equal(regs.length, 1);
    assert.deepEqual(regs[0].filter, { urls: ['http://*/*'] });
    const call = (url, headers) => {
        let out = null;
        regs[0].fn({ url, requestHeaders: headers }, r => { out = r; });
        return out;
    };
    const changed = call('http://localhost:8123/x', { 'accept-encoding': 'gzip, br', 'X-Test': '1' });
    assert.equal(changed.requestHeaders['Accept-Encoding'], 'identity');
    assert.equal(Object.keys(changed.requestHeaders).some(k => k.toLowerCase() === 'accept-encoding' && k !== 'Accept-Encoding'), false);
    assert.equal(changed.requestHeaders['X-Test'], '1');
    assert.deepEqual(call('http://localhost:8199/x', { 'Accept-Encoding': 'gzip' }), {});
    assert.equal(attachNoZip(null, own), false);
    assert.equal(attachNoZip({}, own), false);
});
