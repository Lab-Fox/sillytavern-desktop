// Auto-Loadouts in a real SillyTavern: profile, preset, persona, lorebooks and theme.
import { check, finish, sleep } from './lib.mjs';
import { openAddon, until, makeCharacter, openCharacter } from './addon-kit.mjs';

const { app, st, P, loaded } = await openAddon('char-loadouts');
const now = () => st.ev(`(() => { const { personaId, personaLocked, ...c } = window.__stCharLoadouts.readSnapshot().current; return { ...c, persona: personaId === 'al-persona.png' ? 'rowen' : personaId, lorebooks: c.lorebooks.join('|') }; })()`);
const rule = (avatar, loadout) => P.ev(`await desktopPanel.invoke('save-rule', { rule: ${JSON.stringify({ name: avatar, scope: 'character', match: { avatar }, loadout })} })`);
const clear = () => P.ev(`await (async () => { for (const r of (await desktopPanel.invoke('refresh')).rules) await desktopPanel.invoke('delete-rule', { id: r.id }); return 1; })()`);
// Without an API a profile switch waits two seconds for the connection.
const go = async (avatar, done) => { await openCharacter(st, avatar); await sleep(900); if (done) await until(async () => done(await now()), 9000); else await sleep(2500); return now(); };
const flat = v => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).sort() : v);
const same = (a, b) => flat(a) === flat(b);
const preset = n => st.ev(`await (async () => { const pm = SillyTavern.getContext().getPresetManager('openai'); await pm.selectPreset(pm.findPreset(${JSON.stringify(n)})); return 1; })()`);
const last = () => P.ev(`(await desktopPanel.invoke('refresh')).activity[0]`);

try {
    const a = await makeCharacter(st, 'AlAlpha'), b = await makeCharacter(st, 'AlBeta');
    await st.ev(`await (async () => {
        const c = SillyTavern.getContext();
        await c.executeSlashCommandsWithOptions('/api openai');
        await new Promise(r => setTimeout(r, 1000));
        const pm = c.getPresetManager('openai'), base = structuredClone(pm.getPresetSettings(pm.getSelectedPresetName()));
        for (const n of ['Al One', 'Al Two', 'Al Two Long Version', 'mood=dark', 'Al  Spaces']) await pm.savePreset(n, base);
        for (const n of ['Al Book', 'Al, Comma']) await c.saveWorldInfo(n, { entries: {} }, true);
        const cm = c.extensionSettings.connectionManager;
        cm.profiles.push({ id: 'al-1', mode: 'cc', name: 'Al Profile 1', api: 'openai', preset: 'Al One', exclude: [] }, { id: 'al-2', mode: 'cc', name: 'Al Profile = 2', api: 'openai', preset: 'Al Two', exclude: [] });
        c.powerUserSettings.personas['al-persona.png'] = 'Al "Rowen" = x';
        c.saveSettingsDebounced();
        await new Promise(r => setTimeout(r, 2000));
        setTimeout(() => location.reload(), 50);
        return 1;
    })()`);
    await sleep(3000);
    await loaded();
    await until(() => st.ev(`!!window.__stCharLoadouts && document.querySelectorAll('#world_info option').length >= 2`));
    await sleep(1500);
    await openCharacter(st, b);
    await st.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile Al Profile 1'); 1`);
    await sleep(1200);
    await preset('mood=dark');
    await sleep(500);
    const start = await now();
    check('set up', start.profile === 'Al Profile 1' && start.preset === 'mood=dark', JSON.stringify(start));

    await rule(a, { profile: 'Al Profile = 2', preset: 'mood=dark', persona: 'Al "Rowen" = x', theme: 'Azure', lorebooks: { mode: 'add', names: ['Al Book', 'Al, Comma'] } });
    const inA = await go(a, x => x.theme === 'Azure');
    check('all five are set, by their exact names, and the preset of the rule wins', same(inA, { profile: 'Al Profile = 2', preset: 'mood=dark', persona: 'rowen', lorebooks: 'Al Book|Al, Comma', theme: 'Azure' }), JSON.stringify(inA));
    const inB = await go(b, x => same(x, start));
    check('a chat without a rule is as it was before', same(inB, start), JSON.stringify([start, inB]));

    await clear();
    await rule(a, { profile: 'Al Profile = 2' });
    check('a profile alone brings its own preset', (await go(a, x => x.preset === 'Al Two')).preset === 'Al Two');
    check('and both go back', same(await go(b, x => same(x, start)), start), JSON.stringify(await now()));
    await go(a, x => x.preset === 'Al Two');
    await until(async () => { const l = await last(); return l.avatar === a && l.applied.some(s => /Al Profile = 2/.test(s)); }, 6000);
    await P.ev(`await desktopPanel.invoke('revert-activity', { activityId: ${JSON.stringify((await last()).id)} })`);
    check('Revert brings back the preset too', same(await now(), start), JSON.stringify(await now()));
    await go(b, () => true);

    await clear();
    await rule(a, { preset: 'Al Two Lon', theme: 'Azur', persona: 'Nobody' });
    const gone = await go(a), said = await last();
    check('names that are gone: said, and nothing similar taken', same(gone, start) && said.errors.length === 3 && !said.applied.length, JSON.stringify([gone, said.errors]));
    await clear();
    await rule(a, { preset: 'Al One' });
    await go(b, () => true);
    await go(a, x => x.preset === 'Al One');
    await preset('Al Two');
    await st.ev(`await SillyTavern.getContext().reloadCurrentChat(); 1`);
    await sleep(1800);
    check('chosen by hand stays when the same chat loads again', (await now()).preset === 'Al Two', (await now()).preset);

    await clear();
    await rule(a, { preset: 'Al  Spaces' });
    await go(b, () => true);
    check('a name with two spaces', (await go(a, x => x.preset === 'Al  Spaces')).preset === 'Al  Spaces', (await now()).preset);

    // The editor, with a lorebook that has a comma in its name
    await clear();
    await rule(a, { lorebooks: { mode: 'replace', names: ['Al, Comma'] } });
    await P.ev(`document.querySelector('#btnRefresh').click(); 1`);
    await sleep(800);
    await P.ev(`document.querySelector('#tabRules').click(); [...document.querySelectorAll('#ruleList button')].find(x => x.textContent === 'Edit').click(); document.querySelector('#btnRuleSave').click(); 1`);
    await sleep(600);
    const names = await P.ev(`(await desktopPanel.invoke('refresh')).rules[0].loadout.lorebooks.names`);
    check('Edit and Save leaves a name with a comma whole', same(names, ['Al, Comma']), JSON.stringify(names));
} finally {
    await app.quit().catch(() => {});
}
finish();
