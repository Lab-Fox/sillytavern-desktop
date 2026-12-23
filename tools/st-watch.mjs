// What changed in SillyTavern that this app depends on?
//   node tools/st-watch.mjs <folder of a throwaway SillyTavern> [--since <commit>] [--no-update]
// Updates the clone to the newest commit of its branch, then compares the places
// our page code touches: controls (ids in its page), functions it imports,
// files whose format we read or write. Prints a short report; exit code 1 when
// something we use is gone. Never point it at a SillyTavern that is in use.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// Files whose data format or behaviour we rely on beyond the names below.
const FORMATS = ['public/scripts/world-info.js', 'public/scripts/world-info-character-filter.js', 'public/scripts/openai.js', 'public/scripts/preset-manager.js', 'public/scripts/PromptManager.js',
    'public/scripts/personas.js', 'public/scripts/extensions/connection-manager/index.js', 'public/scripts/st-context.js', 'public/scripts/events.js', 'public/scripts/actions.js', 'public/scripts/welcome-screen.js',
    'src/endpoints/chats.js', 'src/endpoints/characters.js', 'src/endpoints/settings.js', 'src/endpoints/presets.js', 'src/endpoints/worldinfo.js', 'default/config.yaml'];

// ---- pure helpers (tests/unit/st-watch.test.mjs) ----
export const idsIn = html => new Set([...html.matchAll(/\sid="([^"\s{}$]+)"/g)].map(m => m[1]));
// "#some_id" in our selectors (not colours like #fff).
export const idsUsed = code => new Set([...code.matchAll(/#([A-Za-z][\w-]{2,})/g)].map(m => m[1]).filter(x => !/^[0-9a-f]{3,8}$/i.test(x)));
// const wi = await import('/scripts/world-info.js') … wi.saveWorldInfo → { '/scripts/world-info.js': Set(saveWorldInfo) }
export function importsUsed(code) {
    const out = {}, put = (f, n) => (out[f] ||= new Set()).add(n);
    for (const m of code.matchAll(/(\w+)\s*=\s*await import\('(\/scripts?[^']*\.js)'\)/g)) for (const u of code.matchAll(new RegExp(`(?<![\\w.$])${m[1]}\\??\\.([A-Za-z_]\\w*)`, 'g'))) put(m[2], u[1]);
    for (const m of code.matchAll(/\{([^{}]*)\}\s*=\s*await import\('(\/scripts?[^']*\.js)'\)/g)) for (const n of m[1].split(',')) if (n.trim()) put(m[2], n.split(':')[0].trim());
    for (const m of code.matchAll(/\(await import\('(\/scripts?[^']*\.js)'\)(?:\.catch\(\(\) => \w+\))?\)\??\.([A-Za-z_]\w*)/g)) put(m[1], m[2]);
    return out;
}
export function exportsOf(code) {
    const out = new Set();
    for (const m of code.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) out.add(m[1]);
    for (const m of code.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const n of m[1].replace(/\/\/.*$/gm, '').split(',')) { const x = n.trim().split(/\s+as\s+/).at(-1); if (x) out.add(x); }
    return out;
}

// The folder is the first word that is no option and no option's value.
export function readArgs(args, clone = '') {
    const s = args.indexOf('--since');
    return { dir: args.find((a, i) => !a.startsWith('--') && (s < 0 || i !== s + 1)) || clone || '', since: s < 0 ? '' : args[s + 1] || '', update: !args.includes('--no-update') };
}

function main() {
    const args = readArgs(process.argv.slice(2), process.env.ST_CLONE), dir = path.resolve(args.dir);
    const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', maxBuffer: 1e8 }).trim();
    if (!fs.existsSync(path.join(dir, 'server.js')) || !fs.existsSync(path.join(dir, '.git'))) { console.log('Give the folder of a throwaway SillyTavern clone.'); process.exit(2); }
    if (fs.existsSync(path.join(dir, 'data', 'default-user', 'characters')) && fs.readdirSync(path.join(dir, 'data', 'default-user', 'characters')).length > 20) { console.log('That SillyTavern has many characters: is it in use? Nothing was done.'); process.exit(2); }
    const was = args.since || git('rev-parse', 'HEAD');
    if (args.update) { git('fetch', '--tags', '-q'); git('merge', '--ff-only', '-q', '@{upstream}'); }
    const now = git('rev-parse', 'HEAD'), at = (c, f) => { try { return git('show', `${c}:${f}`); } catch { return ''; } };
    const version = c => { try { return JSON.parse(at(c, 'package.json')).version; } catch { return '?'; } };
    console.log(`SillyTavern ${version(was)} (${was.slice(0, 9)}) → ${version(now)} (${now.slice(0, 9)}), ${git('rev-list', '--count', `${was}..${now}`)} commits, newest ${git('log', '-1', '--format=%cs')}`);
    if (git('diff', '--name-only', was, now, '--', 'package.json', 'package-lock.json')) console.log('Packages changed: run npm install in the clone.');

    const ours = ['stpage.js', 'main.js', 'pagekit.js', ...fs.readdirSync(path.join(ROOT, 'page')).filter(f => /\.(js|css)$/.test(f)).map(f => `page/${f}`)].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8')), used = new Set([...idsUsed(ours), ...idsUsed(JSON.stringify(map.page.map(e => e.sel)))]);
    // The page, and what is built from templates and code.
    // (all files in one call: one git call each takes half a minute)
    const texts = c => { const files = ['public/index.html', ...git('ls-tree', '-r', '--name-only', c, 'public/scripts', 'public/script.js').split('\n').filter(f => /\.(html|js)$/.test(f) && !/\/lib\//.test(f))]; return execFileSync('git', ['cat-file', '--batch'], { cwd: dir, encoding: 'utf8', maxBuffer: 1e9, input: files.map(f => `${c}:${f}`).join('\n') + '\n' }); };
    const [oldAll, newAll] = [texts(was), texts(now)], names = t => id => new RegExp(`[\\s"'\`#]${id.replace(/[-]/g, '\\-')}(?![\\w-])`).test(t);
    const inOld = names(oldAll), inNew = names(newAll), gone = [...used].filter(id => inOld(id) && !inNew(id));
    const oldIds = idsIn(at(was, 'public/index.html')), fresh = [...idsIn(at(now, 'public/index.html'))].filter(id => !oldIds.has(id));
    const missing = [];
    for (const [f, list] of Object.entries(importsUsed(ours))) { const a = exportsOf(at(was, `public${f}`)), b = exportsOf(at(now, `public${f}`)); for (const n of list) if (a.has(n) && !b.has(n)) missing.push(`${f}: ${n}`); }
    const formats = git('diff', '--stat=120', was, now, '--', ...FORMATS).split('\n').slice(0, -1).map(l => l.trim()).filter(Boolean);

    const list = (title, l, none) => console.log(`\n${title}\n${l.length ? l.map(x => `  ${x}`).join('\n') : `  ${none}`}`);
    list('Controls we use that are gone:', gone.map(x => `#${x}`), 'none');
    list('Functions we import that are gone:', missing, 'none');
    list('Files with formats we rely on that changed (read their diff):', formats, 'none');
    list('New controls (they may need an entry in guide/map.json: tests/app/mapcoverage.mjs says):', fresh.map(x => `#${x}`), 'none');
    const tags = git('tag', '--contains', was, '--sort=creatordate').split('\n').filter(t => t && !git('tag', '--points-at', was).split('\n').includes(t));
    list('Releases since then (read their notes):', tags.map(t => `https://github.com/SillyTavern/SillyTavern/releases/tag/${t}`), 'none');
    console.log('\nThen run on it: mapcoverage, pluslayout, pluspresets, plusguide, pagekit, copilot, st-access.');
    process.exitCode = gone.length || missing.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
