// Scene Atmosphere: the colours arrive, nothing gets lost, off is off.
import fs from 'fs';
import path from 'path';
import { check, finish, sleep } from './lib.mjs';
import { openAddon, until, USER } from './addon-kit.mjs';

const x = await openAddon('scene-atmosphere');
const { app, st } = x;
let P = x.P;
const call = (c, a = {}) => P.ev(`await desktopPanel.invoke('${c}', ${JSON.stringify(a)})`);
const look = () => st.ev(`(() => { const s = getComputedStyle(document.documentElement), rgb = v => { const d = document.createElement('i'); d.style.color = s.getPropertyValue(v); document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }; return { theme: document.documentElement.dataset.sceneTheme || null, body: rgb('--SmartThemeBodyColor'), quote: rgb('--SmartThemeQuoteColor'), chat: rgb('--SmartThemeChatTintColor'), box: getComputedStyle(document.querySelector('#send_textarea')).color }; })()`);
const rgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const nums = c => c.match(/[\d.]+/g).map(Number).join();
const theme = async () => (await look()).theme;

try {
    const before = await look();
    const themes = (await call('init')).builtinThemes;
    const wrong = [];
    await st.ev(`document.head.insertAdjacentHTML('beforeend', '<style id="sa-quick">* { transition: none !important; }</style>'); 1`); // no waiting for 12 fades
    for (const t of themes) {
        await call('apply-theme', { themeId: t.id });
        await until(async () => (await theme()) === t.id, 4000);
        const l = await look();
        if (l.body !== rgb(t.palette.body) || l.quote !== rgb(t.palette.quote) || nums(l.chat) !== nums(t.palette.chatTint) || l.box !== l.body) wrong.push([t.id, l]);
    }
    check('all 12 themes show their own colours', themes.length === 12 && !wrong.length, JSON.stringify(wrong.slice(0, 1)));
    await P.ev(`document.querySelector('#btnReset').click(); 1`);
    await sleep(900);
    check('Reset: SillyTavern\'s own colours again', JSON.stringify(await look()) === JSON.stringify(before), JSON.stringify([before, await look()]));

    // Off is off, also with Auto
    const say = () => st.ev(`await SillyTavernDesktop.invoke('scene-atmosphere', 'scene-ping', { card: null, messages: [{ text: 'The knight enters the tavern. The hearth burns, the innkeeper pours mead.' }] })`);
    await P.ev(`document.querySelector('#modeAuto').click(); 1`);
    await sleep(300);
    await say();
    const auto = await until(theme, 4000);
    await P.ev(`document.querySelector('#btnReset').click(); 1`);
    await sleep(600);
    await say();
    await sleep(900);
    check('Reset turns Auto off too', auto === 'medieval-hearth' && await theme() === null && await P.ev(`document.querySelector('#modeManual').classList.contains('active')`), `${auto}, ${await theme()}`);

    // Two themes with names in Japanese, and one name twice
    for (const name of ['夜の街', '森の家', 'Twice', 'Twice']) await call('save-custom-theme', { theme: { name, id: '' } });
    const names = (await call('init')).customThemes.map(t => t.name);
    check('new themes don\'t replace each other', names.join() === '夜の街,森の家,Twice,Twice (2)', names.join());

    // Edit without a change
    const linked = fs.readdirSync(path.join(USER, 'backgrounds')).find(f => /\.jpe?g$/i.test(f));
    const T = { name: 'Keepsake', linkedBackground: linked, palette: { body: '#ffeedd', em: '#ff8800', quote: '#88ccff', underline: '#00ff99', chatTint: 'rgba(10, 10, 20, 0.3)', userMes: 'rgba(1, 2, 3, 0.2)', shadow: 'rgba(10, 0, 0, 0.9)' }, triggers: { moods: ['rain'], keywords: ['x'], priority: 0 }, style: {} };
    await call('import-theme', { json: JSON.stringify(T) });
    await x.toggle(); await sleep(700); await x.toggle();
    P = await x.panel();
    const mine = async () => JSON.stringify((await call('init')).customThemes.find(t => t.name === 'Keepsake'));
    const old = await mine();
    const edit = extra => P.ev(`(() => { document.querySelector('#tabThemes').click(); [...document.querySelector('.theme-row[data-theme-id="keepsake"]').querySelectorAll('button')].find(b => b.textContent === 'Edit').click(); ${extra} document.querySelector('#btnEdSave').click(); return 1; })()`);
    await edit('');
    await sleep(700);
    check('Edit and Save without a change changes nothing', await mine() === old, `${old}\n${await mine()}`);
    await edit(`document.querySelector('#edQuote').value = '#ff0000';`);
    await sleep(700);
    const now = JSON.parse(await mine()).palette, was = JSON.parse(old).palette;
    check('one colour changed: only what is made of it changes', now.quote !== was.quote && now.em === was.em && now.chatTint === was.chatTint && now.shadow === was.shadow, JSON.stringify(now));
    await call('clear-theme');

    // A preview nobody saved
    await P.ev(`document.querySelector('#btnNewTheme').click(); document.querySelector('#edBody').value = '#ff0000'; document.querySelector('#edBody').dispatchEvent(new Event('input')); 1`);
    const shown = await until(theme, 4000);
    await sleep(8500);
    const still = await theme();
    await x.toggle();
    await until(async () => (await theme()) === null, 10000);
    check('an unsaved preview stays while the editor is open and goes with the panel', shown && still === shown && await theme() === null, `${shown}, ${still}, ${await theme()}`);
    await x.toggle();
    P = await x.panel();

    const dir = path.join(USER, 'backgrounds'), pics = fs.readdirSync(dir).filter(f => /\.(jpe?g|png)$/i.test(f) && !f.startsWith('_')).slice(0, 3);
    const bg = () => st.ev(`(async () => 1)() && document.querySelector('#bg1').style.backgroundImage`);
    // A folder is open in SillyTavern's list, so the picture has no tile
    await st.ev(`document.querySelectorAll('.bg_example[bgfile="' + ${JSON.stringify(pics[2])} + '"]').forEach(e => e.remove()); 1`);
    const lent = await call('apply-local-bg', { file: pics[2] });
    check('a background without a tile is set, and nothing is left behind', lent.ok && (await bg()).includes(encodeURIComponent(pics[2])) && await st.ev(`!document.querySelector('body > .bg_example')`), JSON.stringify([lent, await bg()]));
    // The chat has its own background
    await st.ev(`await (async () => { const c = SillyTavern.getContext(); if (!c.getCurrentChatId()) await c.selectCharacterById(0); await new Promise(r => setTimeout(r, 800)); SillyTavern.getContext().chatMetadata.custom_background = 'url("backgrounds/__transparent.png")'; return 1; })()`);
    const locked = await call('apply-local-bg', { file: pics[0] });
    check('a chat with its own background keeps it, and that is said', locked.ok && locked.chatLocked && await st.ev(`SillyTavern.getContext().chatMetadata.custom_background`) === 'url("backgrounds/__transparent.png")', JSON.stringify(locked));
    await st.ev(`delete SillyTavern.getContext().chatMetadata.custom_background; 1`);

    // Off and on again
    await call('apply-theme', { themeId: 'royal-castle' });
    await until(async () => (await theme()) === 'royal-castle', 4000);
    await app.main.ev(`const { dialog } = require('electron'); dialog.showMessageBox = async () => ({ response: 0 }); 1`); // "Turn on?" yes
    await app.launcher.ev(`await D.extSetEnabled('scene-atmosphere', false); 'ok'`);
    const off = await until(async () => (await theme()) === null, 5000);
    await app.launcher.ev(`await D.extSetEnabled('scene-atmosphere', true); 'ok'`);
    const on = await until(async () => (await theme()) === 'royal-castle', 5000);
    check('the add-on turned off takes its look away, turned on brings it back', off && on, `${off}, ${on}`);
    await sleep(500);
    await x.toggle(); await sleep(700);
    P = await Promise.race([x.panel().catch(() => null), sleep(2500).then(() => null)]) || (await x.toggle(), await x.panel());
    await call('clear-theme');

    // Undo when the background before is gone
    const copy = 'sa edge gone.jpg';
    fs.copyFileSync(path.join(dir, pics[0]), path.join(dir, copy));
    await call('apply-local-bg', { file: pics[0] });
    await call('apply-local-bg', { file: copy });
    await call('apply-local-bg', { file: pics[1] });
    fs.rmSync(path.join(dir, copy));
    const first = await call('undo-bg'), second = await call('undo-bg');
    check('a background that is gone doesn\'t block Undo', !first.ok && /isn't there any more/.test(first.error) && second.ok, JSON.stringify([first.error, second.error || second.bg]));
} finally {
    await app.quit().catch(() => {});
}
finish();
