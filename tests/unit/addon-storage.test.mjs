// What an add-on keeps (data.json, extensions.js) while another program holds the file (Batch 42).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';

const NAMES = ['app', 'BrowserWindow', 'clipboard', 'contentTracing', 'crashReporter', 'desktopCapturer', 'dialog', 'globalShortcut', 'Menu', 'MenuItem', 'nativeImage', 'nativeTheme', 'Notification', 'powerMonitor', 'powerSaveBlocker', 'protocol', 'safeStorage', 'screen', 'session', 'shell', 'Tray', 'utilityProcess', 'webContents', 'WebContentsView', 'webFrameMain'];
const ELECTRON = `data:text/javascript,${encodeURIComponent(`export const ${NAMES.map(n => `${n} = {}`).join(', ').replace('protocol = {}', 'protocol = { registerSchemesAsPrivileged() {}, handle() {} }')}, net = { fetch: (...a) => globalThis.__fetch(...a) }, ipcMain = { handle() {}, on() {} }; export default {};`)}`;
registerHooks({ resolve: (s, c, next) => (s === 'electron' ? { url: ELECTRON, shortCircuit: true } : s === 'original-fs' ? { url: 'node:fs', shortCircuit: true } : next(s, c)) });
const X = await import('../../extensions.js');

test('a held file is tried again, and is never taken for an empty one', async () => {
    const dir = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'st-addon-')), home = path.join(dir, 'extensions', 'keeper'), file = path.join(home, 'data.json');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'manifest.json'), JSON.stringify({ id: 'keeper', name: 'Keeper', version: '1.0.0', main: 'main.cjs' }));
    fs.writeFileSync(path.join(home, 'main.cjs'), 'exports.activate = api => { globalThis.__keeper = api.storage; };');
    fs.writeFileSync(file, JSON.stringify({ links: { a: 1 } }));
    X.initExtensions({ userData: dir, logLine() {}, appVersion: '9.9.9', sillytavern: {}, isEnabled: () => true });
    await X.activate('keeper');
    const store = globalThis.__keeper, read = fs.readFileSync, rename = fs.renameSync;
    let held = 0;
    const busy = Object.assign(new Error('held'), { code: 'EBUSY' });
    fs.readFileSync = (p, ...a) => { if (p === file && held-- > 0) throw busy; return read(p, ...a); };
    fs.renameSync = (a, b) => { if (b === file && held-- > 0) throw busy; return rename(a, b); };
    try {
        held = 2; store.set('x', 1);
        assert.deepEqual(JSON.parse(read(file, 'utf8')), { links: { a: 1 }, x: 1 });
        held = 1000; assert.throws(() => store.set('x', 2), /held/); assert.equal(store.get('links', 'none'), 'none');
        held = 0; assert.deepEqual(store.get('links'), { a: 1 });
    } finally { fs.readFileSync = read; fs.renameSync = rename; await X.deactivate('keeper'); fs.rmSync(dir, { recursive: true, force: true }); }
});
