// Checks the translations in locales/ against the app's English text.
//   npx electron tools/i18n-check.mjs              report per language
//   npx electron tools/i18n-check.mjs --all        list everything that is missing, not only the first five
//   npx electron tools/i18n-check.mjs --keys F     also write every key to F (JSON)
//   npx electron tools/i18n-check.mjs --strict     exit 1 when something is missing or broken
//   npx electron tools/i18n-check.mjs --new pt-BR "Português (Brasil)" "Portuguese (Brazil)"
//                                                  start a language: every key, all empty
//   npx electron tools/i18n-check.mjs --fill ja    add keys that are new since (empty), drop unused ones
// Three parts, each with files of its own (tools/i18n-keys.mjs finds the keys of the last two):
//   launcher      locales/        t('…') / T('…') / N('…') calls in the code, and the static text of
//                                 launcher.html and stbar.html (found the way i18n-dom.js finds it)
//   SillyTavern+  locales/page/   Tx('…') / Nx('…') calls in page/ and shared/
//   Ask mode      locales/guide/  the names and texts of guide/map.json
import { app, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { callKeys, guideKeys, plusKeys, problems } from './i18n-keys.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] || true : null; };

// ----- keys in code -----
const CODE = fs.readdirSync(ROOT).filter(f => /\.(js|cjs|html)$/.test(f) && !['i18n-dom.js', 'i18n.js'].includes(f));

// ----- keys in static page text -----
async function pageKeys(file) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');
    const tmp = path.join(ROOT, `.i18n-check-${process.pid}-${file}`); // next to fonts/
    fs.writeFileSync(tmp, html);
    const win = new BrowserWindow({ show: false, webPreferences: { javascript: true } });
    try {
        await win.loadFile(tmp);
        const dom = fs.readFileSync(path.join(ROOT, 'i18n-dom.js'), 'utf8');
        return await win.webContents.executeJavaScript(`${dom};I18N.collect(document.body)`);
    } finally {
        win.destroy();
        fs.rmSync(tmp, { force: true });
    }
}

// Windows come and go one per page: that must not end the app.
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
    let failed = false;
    try {
        const keys = callKeys(CODE, ['t', 'T', 'N']);
        for (const f of ['launcher.html', 'stbar.html']) for (const k of await pageKeys(f)) if (!keys.has(k)) keys.set(k, f);
        const guide = guideKeys();
        // may: keys that can stay English without counting as missing
        const parts = [
            { name: 'launcher', dir: '', keys },
            { name: 'SillyTavern+', dir: 'page', keys: plusKeys() },
            { name: 'Ask mode', dir: 'guide', keys: guide.keys, may: guide.may, plain: true },
        ].map(p => ({ may: new Set(), plain: false, ...p, all: [...p.keys.keys(), ...(p.may || [])] }));
        if (opt('--keys')) fs.writeFileSync(opt('--keys'), JSON.stringify(Object.fromEntries(parts.map(p => [p.dir || 'launcher', p.all])), null, 1));
        const LOCALES = path.join(ROOT, 'locales'), fileOf = (p, id) => path.join(LOCALES, p.dir, `${id}.json`);
        const read = (p, id) => { try { return JSON.parse(fs.readFileSync(fileOf(p, id), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`locales/${path.posix.join(p.dir, `${id}.json`)}: ${e.message}`); } };
        // Empty strings fall back to English until someone translates them.
        const write = (p, id, file) => {
            const strings = Object.fromEntries(p.all.map(k => [k, file.strings?.[k] || '']));
            fs.mkdirSync(path.join(LOCALES, p.dir), { recursive: true });
            fs.writeFileSync(fileOf(p, id), `${JSON.stringify({ ...file, strings }, null, 2)}\n`);
            console.log(`wrote locales/${path.posix.join(p.dir, `${id}.json`)}`);
        };
        const empty = p => ({ note: `The texts of ${p.name}. English text is the key. See locales/README.md.`, strings: {} });
        if (opt('--new')) {
            const i = args.indexOf('--new');
            const [id, language, english] = args.slice(i + 1, i + 4);
            if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(id || '') || !language) throw new Error('usage: --new <id like pt-BR> "<name in that language>" "<name in English>"');
            if (fs.existsSync(fileOf(parts[0], id))) throw new Error(`locales/${id}.json already exists (use --fill ${id})`);
            for (const p of parts) write(p, id, p.dir ? empty(p) : { language, english: english || language, sillytavern: null, fonts: '"Segoe UI"', note: 'English text is the key. See locales/README.md.', strings: {} });
        }
        if (opt('--fill')) {
            const id = opt('--fill');
            if (!read(parts[0], id)) throw new Error(`there is no locales/${id}.json (start it with --new)`);
            for (const p of parts) write(p, id, read(p, id) || empty(p));
        }
        const langs = fs.readdirSync(LOCALES).filter(x => x.endsWith('.json')).sort().map(f => f.replace(/\.json$/, ''));
        for (const p of parts) {
            console.log(`\n${p.name}: ${p.keys.size} keys (${p.dir ? `locales/${p.dir}/` : `${CODE.length} files, locales/`})`);
            for (const lang of langs) {
                const file = read(p, lang);
                // (a part nobody has begun is in English, and is no mistake)
                if (!file) { console.log(`${lang.padEnd(6)} not translated yet, shows English`); continue; }
                const strings = file.strings || {}, known = new Set(p.all), need = [...p.keys.keys()];
                const missing = need.filter(k => !strings[k]);
                const unused = Object.keys(strings).filter(k => !known.has(k));
                const bad = Object.entries(strings).filter(([k, v]) => v && known.has(k)).map(([k, v]) => [k, problems(k, v, lang, p)]).filter(([, x]) => x.length);
                console.log(`${lang.padEnd(6)} ${need.length - missing.length}/${need.length} translated, ${missing.length} missing, ${unused.length} unused, ${bad.length} broken`);
                for (const k of missing.slice(0, opt('--all') ? Infinity : 5)) console.log(`   missing: ${k.slice(0, 100)}`);
                for (const [k, x] of bad) console.log(`   broken: ${k.slice(0, 80)} → ${x.join('; ')}`);
                if (missing.length || bad.length) failed = true;
            }
        }
    } catch (e) {
        console.error(e);
        failed = true;
    }
    app.exit(opt('--strict') && failed ? 1 : 0);
});
