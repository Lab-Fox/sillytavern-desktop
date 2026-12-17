// Get and update the co-pilot from a local add-on list: what it saved stays
// (moved, not copied), also when an update was cut off. Needs ST_RUNS.
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { check, finish, sleep, RUNS, ROOT } from './lib.mjs';

const NAME = 'addon-update', DATA = path.join(RUNS, NAME), WORK = path.join(RUNS, `${NAME}-zips`);
for (const d of [DATA, WORK]) fs.rmSync(d, { recursive: true, force: true });
// Two versions of the add-on, packed as a release is.
const pack = version => {
    const src = path.join(WORK, 'src', 'addons', 'copilot');
    fs.rmSync(path.join(WORK, 'src'), { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'addons', 'copilot'), src, { recursive: true, filter: s => !/[\\/](user|downloads)$|data\.json$/.test(s) });
    const m = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
    fs.writeFileSync(path.join(src, 'manifest.json'), JSON.stringify({ ...m, version, minAppVersion: '1.0.0' }));
    fs.copyFileSync(path.join(ROOT, 'addons', 'build.cjs'), path.join(WORK, 'src', 'addons', 'build.cjs'));
    const out = execFileSync(process.execPath, [path.join(WORK, 'src', 'addons', 'build.cjs'), 'copilot', WORK], { encoding: 'utf8', env: { ...process.env, NODE_PATH: path.join(ROOT, 'node_modules') } });
    return { ...JSON.parse(out.slice(out.indexOf('{'))), download: `http://127.0.0.1:20141/copilot-${version}.zip` };
};
const v1 = pack('1.0.0'), v2 = pack('1.0.1');
let entry = v1;
const server = http.createServer((q, res) => {
    if (q.url.endsWith('.zip')) { res.writeHead(200, { 'content-type': 'application/zip' }); fs.createReadStream(path.join(WORK, path.basename(q.url))).pipe(res); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ schema: 1, addons: [entry] }));
}).listen(20141, '127.0.0.1');
process.env.ST_DESKTOP_ADDONS_URL = 'http://127.0.0.1:20141/catalog.json';
const { launch } = await import('./lib.mjs');

let a = await launch({ name: NAME, settings: { desktopExtensions: {} } });
const dest = path.join(DATA, 'extensions', 'copilot');
const version = () => { try { return JSON.parse(fs.readFileSync(path.join(dest, 'manifest.json'), 'utf8')).version; } catch { return null; } };
const install = async () => { await a.launcher.ev(`await D.addons(true); 'ok'`); return a.launcher.ev(`await D.addonInstall('copilot').then(r => JSON.stringify(r ?? null), e => 'ERROR ' + e.message)`); };
const r1 = await install();
check('get the add-on', version() === '1.0.0', String(r1));
// What a user has after a while.
fs.mkdirSync(path.join(dest, 'user', 'sessions', 'abc'), { recursive: true });
fs.writeFileSync(path.join(dest, 'user', 'sessions', 'abc', 'x.json'), 'a talk');
fs.writeFileSync(path.join(dest, 'data.json'), '{"retention":{"days":7}}');
const ino = fs.statSync(path.join(dest, 'user', 'sessions', 'abc', 'x.json')).ino;
entry = v2;
const r2 = await install();
await sleep(500);
check('update it: sessions and choices are moved over', version() === '1.0.1' && fs.readFileSync(path.join(dest, 'user', 'sessions', 'abc', 'x.json'), 'utf8') === 'a talk' && fs.statSync(path.join(dest, 'user', 'sessions', 'abc', 'x.json')).ino === ino && /days/.test(fs.readFileSync(path.join(dest, 'data.json'), 'utf8')) && !fs.existsSync(`${dest}.old`), `${r2} ${version()}`);
await a.quit();

// An update cut off after the new version was put in place: the next start brings the rest.
fs.mkdirSync(`${dest}.old`);
fs.renameSync(path.join(dest, 'user'), path.join(`${dest}.old`, 'user'));
a = await launch({ name: NAME, keep: true });
check('after an update that was cut off, the next start finds what was saved', fs.existsSync(path.join(dest, 'user', 'sessions', 'abc', 'x.json')) && !fs.existsSync(`${dest}.old`));
await a.quit();
server.close();
finish();
