// For the app tests of add-ons (*-edge.mjs): the app with one add-on on, its panel
// open, and helpers to fill the clone. ST_ADDON_SRC: a folder with another version
// of the add-ons, to see a test fail on the old one.
import fs from 'fs';
import path from 'path';
import { launch, sleep, RUNS, CLONE, TEST_SETTINGS, ROOT } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

export const USER = path.join(CLONE, 'data', 'default-user');
export const until = async (fn, ms = 20000) => {
    for (const end = Date.now() + ms; ;) {
        const r = await Promise.resolve().then(fn).catch(() => null);
        if (r || Date.now() > end) return r;
        await sleep(200);
    }
};

export async function openAddon(id, settings = {}) {
    const name = `${id}-edge`, data = path.join(RUNS, name);
    fs.rmSync(data, { recursive: true, force: true });
    fs.cpSync(path.join(process.env.ST_ADDON_SRC || path.join(ROOT, 'addons'), id), path.join(data, 'extensions', id), { recursive: true, filter: f => path.basename(f) !== 'user' });
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, plus: true, performance: { mode: 'off', custom: {} }, desktopExtensions: { [id]: true }, ...settings }));
    const app = await launch({ name, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`));
    const st = await app.page(':8123/');
    const loaded = () => until(() => st.ev(`SillyTavern.getContext().characters.length > 0 && !document.querySelector('#preloader')`), 40000);
    await loaded();
    await sleep(1000);
    const toggle = () => bar.ev(`bar.action('side-panel', { id: '${id}' }); 'ok'`);
    const panel = async () => { const P = await app.page(`${id}/panel.html`); await until(() => P.ev(`document.readyState === 'complete' && !!window.desktopPanel`)); await sleep(800); return P; };
    await toggle();
    return { app, bar, st, loaded, toggle, panel, P: await panel() };
}

const js = JSON.stringify;
export const post = (st, url, body) => st.ev(`await (async () => { const r = await fetch(${js(url)}, { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify(${js(body)}) }); const t = await r.text(); try { return JSON.parse(t); } catch { return t; } })()`);
export const makeCharacter = (st, name) => st.ev(`await (async () => { const c = SillyTavern.getContext(), f = new FormData(); f.append('ch_name', ${js(name)}); f.append('first_mes', 'Hello from ' + ${js(name)}); f.append('description', 'x'); const r = await fetch('/api/characters/create', { method: 'POST', headers: c.getRequestHeaders({ omitContentType: true }), body: f }); const a = await r.text(); await c.getCharacters(); return a; })()`);
export const openCharacter = async (st, avatar) => {
    await st.ev(`await (async () => { const c = SillyTavern.getContext(); await c.selectCharacterById(c.characters.findIndex(x => x.avatar === ${js(avatar)})); return 1; })()`);
    await until(() => st.ev(`(() => { const c = SillyTavern.getContext(); return c.characters[c.characterId]?.avatar === ${js(avatar)} && c.chat.length > 0; })()`));
};
