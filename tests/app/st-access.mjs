// SillyTavern access for add-ons: requests to its server routes, and named page
// functions incl. streamed generation through a Connection Profile pointing at
// a fake model (tests/copilot/fake-model.mjs: nothing reaches a real provider).
// Needs ST_CLONE (a throwaway SillyTavern; its settings get a test profile) and ST_RUNS.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addLorebook, openTestChat, LORE, MESSAGES as CHAT_LEN, skipWelcome, plainClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
process.on('exit', plainClone(CLONE)); // (also when the test stops halfway)
const NAME = 'st-access';
const DATA = path.join(RUNS, NAME);
const ID = 'st-test';
const ONLY = process.env.ONLY || ''; // 'requests' or 'page'

function seed(settings = {}) {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dir = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: 'ST test', version: '1.0.0', main: 'main.cjs' }));
    // Launcher → add-on handlers; errors come back as { err }.
    fs.writeFileSync(path.join(dir, 'main.cjs'), `
const wrap = fn => async (...a) => { try { return { ok: await fn(...a) }; } catch (e) { return { err: String(e && e.message || e) }; } };
let last = null;
module.exports = { activate(api) {
    api.handle('req', wrap((m, p, b) => api.sillytavern.request(m, p, b)));
    api.handle('page', wrap((n, a) => api.sillytavern.page(n, a)));
    // The change journal: record a file, change it, put it back.
    api.handle('chg', wrap(async file => {
        const fs = require('fs'), crypto = require('crypto');
        const h = () => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        const before = h();
        const id = await api.changes.record({ folder: api.sillytavern.folder(), kind: 'test', target: 'desktop-test', files: [file] });
        fs.writeFileSync(file, '{"changed":true}');
        await api.changes.finish(id);
        const listed = api.changes.list({ folder: api.sillytavern.folder() }).some(e => e.id === id);
        await api.changes.restoreFile(id, file);
        let refused = '';
        try { await api.changes.record({ folder: api.sillytavern.folder(), kind: 'test', target: 'x', files: ['config.yaml'] }); } catch (e) { refused = e.message; }
        return { same: h() === before, listed, refused };
    }));
    api.handle('genStopIn', wrap(async (args, ms) => {
        const ctl = new AbortController(); const t0 = Date.now();
        setTimeout(() => ctl.abort(), ms);
        try { await api.sillytavern.page('generate', args, { signal: ctl.signal }); return { done: true, ms: Date.now() - t0 }; }
        catch (e) { e.message = e.message + ' | after ' + (Date.now() - t0) + ' ms'; throw e; }
    }));
    api.handle('gen', wrap(async (args, stopAfter) => {
        const chunks = [];
        const ctl = new AbortController();
        last = ctl;
        try {
            const result = await api.sillytavern.page('generate', args, { signal: ctl.signal, onChunk: c => { chunks.push(c.text); if (stopAfter && chunks.length >= stopAfter) ctl.abort(); } });
            return { chunks, result };
        } catch (e) { e.message = e.message + ' | chunks ' + chunks.length; throw e; }
    }));
} };`);
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, profiles: [], desktopExtensions: { [ID]: true }, ...settings }));
}
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn(); if (r) return r; await sleep(300); } return r; };

let a;
const call = (ch, ...args) => a.launcher.ev(`await D.extInvoke('${ID}', '${ch}', ...${JSON.stringify(args)})`);

if (ONLY !== 'page') {
    // ---- Task 2.1: requests ----
    seed();
    a = await launch({ name: NAME, keep: true });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    await until(async () => (await a.launcher.ev(`(await D.getState()).running`)) === true, 60000);
    let r = await call('req', 'POST', '/api/characters/all', {});
    check('route read', Array.isArray(r.ok), JSON.stringify(r).slice(0, 120));
    r = await call('req', 'GET', '/version');
    check('version route', typeof r.ok?.pkgVersion === 'string', JSON.stringify(r).slice(0, 120));
    await a.launcher.ev(`await D.serverRestart(); 'ok'`);
    await until(async () => (await a.launcher.ev(`(await D.getState()).running`)) === true, 60000);
    await sleep(1500);
    r = await call('req', 'POST', '/api/characters/all', {});
    check('survives a server restart', Array.isArray(r.ok), JSON.stringify(r).slice(0, 160));
    r = await call('req', 'GET', '/api/../csrf-token/../x');
    const r2 = await call('req', 'GET', 'http://example.com/api/x');
    const r3 = await call('req', 'DELETE', '/api/characters/all');
    const testFile = path.join(CLONE, 'data', 'default-user', 'worlds', 'desktop-test-journal.json');
    fs.writeFileSync(testFile, '{"entries":{}}');
    const rc = await call('chg', testFile);
    fs.rmSync(testFile, { force: true });
    check('api.changes through an add-on', rc.ok?.same === true && rc.ok.listed === true && /outside/i.test(rc.ok.refused), JSON.stringify(rc).slice(0, 200));
    const r4 = await call('req', 'POST', '/api/secrets/view', {});
    check('a refusal of its own is not "user accounts"', !!r4.err && !/user accounts/i.test(r4.err), JSON.stringify(r4).slice(0, 160));
    check('only SillyTavern\'s API', !!(r.err && r2.err && r3.err), JSON.stringify([r, r2, r3]).slice(0, 200));
    await a.quit();
    await sleep(1000);

    seed({ serverOverrides: { enableUserAccounts: true } });
    a = await launch({ name: NAME, keep: true });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    await until(async () => (await a.launcher.ev(`(await D.getState()).running`)) === true, 60000);
    await sleep(1500);
    r = await call('req', 'POST', '/api/characters/all', {});
    check('user accounts on', /user accounts/i.test(r.err || ''), JSON.stringify(r).slice(0, 160));
    await a.quit();
    await sleep(1000);
}


if (ONLY !== 'requests') {
    // ---- Task 2.2: page functions ----
    const fake = await fakeModel({ port: 20130 });
    seed();
    a = await launch({ name: NAME, keep: true });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager`).catch(() => false), 90000);
    await sleep(3000); await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager`).catch(() => false), 60000); // (it may load once more)
    // A test profile in the throwaway clone: Custom (OpenAI-compatible) → the fake model.
    await P.ev(`(() => { const c = SillyTavern.getContext(); const cm = c.extensionSettings.connectionManager;
        cm.profiles = cm.profiles.filter(p => p.id !== 'desktop-test');
        cm.profiles.push({ id: 'desktop-test', name: 'Desktop test (fake model)', mode: 'cc', api: 'custom', model: 'fake-model', 'api-url': '${fake.url}', preset: 'Default' });
        c.saveSettingsDebounced(); return 'ok'; })()`);
    const MESSAGES = [{ role: 'system', content: 'You help with tests.' }, { role: 'user', content: 'Say something.' }];
    const args = extra => ({ profileId: 'desktop-test', messages: MESSAGES, maxTokens: 100, stream: true, ...extra });

    let r = await call('page', 'version');
    check('version', typeof r.ok?.version === 'string' && r.ok.version.length > 0, JSON.stringify(r));
    r = await until(async () => { const x = await call('page', 'profiles'); return x.ok && x; }, 60000); // (an error while SillyTavern loads)
    check('profiles list the test profile', r.ok?.available === true && r.ok.profiles.some(p => p.id === 'desktop-test' && p.model === 'fake-model'), JSON.stringify(r).slice(0, 200));
    r = await call('page', 'tokenCount', { text: 'Hello world, this is a test.' });
    check('token count', r.ok?.count > 0, JSON.stringify(r));
    r = await call('page', 'nothing');
    check('unknown function', /no page function/i.test(r.err || ''), JSON.stringify(r));

    // ---- Task 5.1: what the co-pilot can read ----
    await addLorebook(P);
    const msgCount = await openTestChat(P);
    await sleep(1500);
    r = await call('page', 'context');
    check('context of the open chat', r.ok?.characterName === 'Seraphina' && r.ok.messageCount === CHAT_LEN && !!r.ok.chatId && msgCount === CHAT_LEN, 'setup ' + JSON.stringify(msgCount) + ' ' + JSON.stringify(r).slice(0, 200));
    r = await call('page', 'chatMessages', { from: CHAT_LEN - 20, to: CHAT_LEN - 1 });
    const cm = r.ok?.messages || [];
    check('chat messages by range', cm.length === 20 && cm[0].index === 5 && cm[19].index === 24 && /Test message 24/.test(cm[19].text) && r.ok.total === CHAT_LEN && typeof cm[0].isUser === 'boolean', JSON.stringify(r).slice(0, 200));
    const lists = (await call('page', 'lists')).ok;
    const sera = lists?.characters.find(x => x.name === 'Seraphina');
    check('lists', !!sera && lists.presets.includes('Default') && lists.lorebooks.includes(LORE) && Array.isArray(lists.personas), JSON.stringify(lists).slice(0, 200));
    // ---- Batch 2 (co-pilot 2): what is open, what the user has ----
    r = await call('page', 'now');
    check('now: the open chat, persona, preset, main API', r.ok?.characterName === 'Seraphina' && r.ok.characterAvatar === sera?.avatar && r.ok.messageCount === CHAT_LEN && r.ok.personaName.length > 0 && typeof r.ok.preset === 'string' && r.ok.mainApi === 'openai' && r.ok.generating === false && Array.isArray(r.ok.lorebooks), JSON.stringify(r).slice(0, 300));
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chatMetadata.world_info = '${LORE}'; return 'ok'; })()`);
    r = await call('page', 'now');
    check('now: the chat\'s own lorebook counts as active', r.ok?.lorebooks?.includes(LORE), JSON.stringify(r.ok?.lorebooks));
    await P.ev(`(() => { delete SillyTavern.getContext().chatMetadata.world_info; return 'ok'; })()`);
    r = await call('page', 'overview', { lorebooks: 1 });
    check('overview: counts, recent characters first, the selected preset first, capped lists', r.ok?.characters.count === lists.characters.length && r.ok.characters.recent[0]?.name === 'Seraphina' && r.ok.presets.count === lists.presets.length && r.ok.presets.list[0]?.selected === true && r.ok.lorebooks.count === lists.lorebooks.length && r.ok.lorebooks.list.length === 1 && r.ok.personas.count === lists.personas.length, JSON.stringify(r).slice(0, 400));
    const prof2 = (await call('page', 'profiles')).ok;
    const mine = prof2?.profiles.find(p => p.id === 'desktop-test');
    check('profiles say their mode and address, and the current connection', mine?.mode === 'cc' && /127\.0\.0\.1:20130/.test(mine.url) && prof2.current?.mode === 'cc' && typeof prof2.current.api === 'string', JSON.stringify({ mine, current: prof2?.current }));
    r = await call('page', 'character', { avatar: sera?.avatar });
    check('character fields raw', r.ok?.name === 'Seraphina' && r.ok.description.length > 100 && /\{\{char\}\}|\{\{user\}\}/.test(r.ok.description + r.ok.first_mes + r.ok.mes_example), JSON.stringify(r).slice(0, 160));
    r = await call('page', 'persona', { avatar: null });
    check('persona', typeof r.ok?.name === 'string' && r.ok.name.length > 0 && typeof r.ok.description === 'string', JSON.stringify(r).slice(0, 160));
    r = await call('page', 'preset', { name: 'Default' });
    check('preset has prompts', r.ok?.name === 'Default' && Array.isArray(r.ok.preset?.prompts) && r.ok.preset.prompts.some(p => p.identifier === 'main') && typeof r.ok.preset.temperature === 'number', JSON.stringify(r).slice(0, 160));
    r = await call('page', 'lorebook', { name: LORE });
    const ents = r.ok?.entries || [];
    check('lorebook entries', ents.length === 2 && ents.some(e => e.uid === 1 && e.constant === true && e.keys.includes('cellar') && e.secondaryKeys.includes('door')), JSON.stringify(r).slice(0, 200));
    r = await call('page', 'tokenCounts', { texts: ['one', 'one two three four five six', ''] });
    check('token counts in order', r.ok?.counts?.length === 3 && r.ok.counts[1] > r.ok.counts[0] && r.ok.counts[2] === 0, JSON.stringify(r));
    r = await call('page', 'profiles');
    await P.ev(`(() => { const cm = SillyTavern.getContext().extensionSettings.connectionManager;
        cm.profiles = cm.profiles.filter(p => !['desktop-tc-size', 'desktop-cc-nopreset'].includes(p.id));
        cm.profiles.push({ id: 'desktop-tc-size', name: 'Desktop test (TC size)', mode: 'tc', api: 'koboldcpp', 'api-url': 'http://127.0.0.1:20131', preset: 'Default' });
        cm.profiles.push({ id: 'desktop-cc-nopreset', name: 'Desktop test (no preset)', mode: 'cc', api: 'custom', model: 'x', 'api-url': 'http://127.0.0.1:20130/v1', preset: '' });
        return 'ok'; })()`);
    const sizes = await call('page', 'profiles');
    const tcMax = await P.ev(`SillyTavern.getContext().maxContext`);
    const tcSize = sizes.ok?.profiles?.find(x => x.id === 'desktop-tc-size')?.maxContext;
    const noPreset = sizes.ok?.profiles?.find(x => x.id === 'desktop-cc-nopreset')?.maxContext;
    check('text completion profiles use their own context size', tcSize === tcMax && noPreset === sizes.ok.currentMaxContext, JSON.stringify({ tcSize, tcMax, noPreset, current: sizes.ok?.currentMaxContext }));
    await P.ev(`(() => { const cm = SillyTavern.getContext().extensionSettings.connectionManager; cm.profiles = cm.profiles.filter(p => !['desktop-tc-size', 'desktop-cc-nopreset'].includes(p.id)); return 'ok'; })()`);
    check('profiles have a context size', r.ok?.profiles?.find(p => p.id === 'desktop-test')?.maxContext > 0, JSON.stringify(r).slice(0, 200));

    // ---- Task 7.1: writing safely (page functions) ----
    const SERA = 'default_Seraphina.png';
    const getCard = async () => (await call('req', 'POST', '/api/characters/get', { avatar_url: SERA })).ok;
    const card0 = await getCard();
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, scenario: 'DESKTOP TEST SCENARIO', data: { scenario: 'DESKTOP TEST SCENARIO' } });
    r = await call('page', 'characterRefresh', { avatar: SERA });
    const formScenario = await P.ev(`document.querySelector('#scenario_pole').value`);
    check('merge write + characterRefresh refills the open form', !r.err && formScenario === 'DESKTOP TEST SCENARIO', JSON.stringify(r) + ' | ' + formScenario);

    await P.ev(`(() => { const d = document.querySelector('#description_textarea'); d.value = d.value + ' TYPED BY TEST'; return 'ok'; })()`);
    r = await call('page', 'characterFlush', { avatar: SERA });
    const afterFlush = await getCard();
    check('characterFlush saves pending typing first', r.ok?.flushed === true && (afterFlush?.data?.description || afterFlush?.description || '').endsWith(' TYPED BY TEST'), JSON.stringify(r) + ' | ' + JSON.stringify(String(afterFlush?.data?.description || '').slice(-40)));
    r = await call('page', 'characterFlush', { avatar: SERA });
    check('characterFlush with nothing typed saves nothing', r.ok?.flushed === false, JSON.stringify(r));
    // With a field: only that box changes; typing in another box stays.
    await P.ev(`(() => { const d = document.querySelector('#personality_textarea'); d.value = 'TYPED IN ANOTHER BOX'; return 'ok'; })()`);
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, scenario: 'SECOND TEST SCENARIO', data: { scenario: 'SECOND TEST SCENARIO' } });
    r = await call('page', 'characterRefresh', { avatar: SERA, field: 'scenario' });
    const boxes = await P.ev(`({ scenario: document.querySelector('#scenario_pole').value, personality: document.querySelector('#personality_textarea').value })`);
    check('characterRefresh with a field keeps typing in the other boxes', r.ok?.box === true && boxes.scenario === 'SECOND TEST SCENARIO' && boxes.personality === 'TYPED IN ANOTHER BOX', JSON.stringify(r) + ' | ' + JSON.stringify(boxes));
    await P.ev(`(() => { document.querySelector('#personality_textarea').value = ${JSON.stringify(card0.data?.personality ?? card0.personality ?? '')}; return 'ok'; })()`);
    // back as it was
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, scenario: card0.scenario, description: card0.description, data: { scenario: card0.data.scenario, description: card0.data.description } });
    await call('page', 'characterRefresh', { avatar: SERA });

    // ---- Batch 5: typing in a box the old flush didn't look at (its pending save was cancelled) ----
    await sleep(1500);
    await P.ev(`(() => { const n = document.querySelector('#depth_prompt_prompt'); n.value = 'TYPED NOTE'; n.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);
    r = await call('page', 'characterFlush', { avatar: SERA });
    const noteNow = (await getCard())?.data?.extensions?.depth_prompt?.prompt;
    check('characterFlush saves typing in the Character\'s Note too', r.ok?.flushed === true && noteNow === 'TYPED NOTE', JSON.stringify({ r, noteNow }));
    r = await call('page', 'characterFlush', { avatar: SERA });
    check('and nothing is saved again after it', r.ok?.flushed === false, JSON.stringify(r));
    // The talkativeness slider moves in steps: a card with something between them isn't "changed".
    const talk0 = (await getCard())?.data?.extensions?.talkativeness ?? '0.5';
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, talkativeness: 0.333, data: { extensions: { talkativeness: 0.333 } } });
    await call('page', 'characterRefresh', { avatar: SERA });
    r = await call('page', 'characterFlush', { avatar: SERA });
    check('a value the slider rounds is not typing', r.ok?.flushed === false, JSON.stringify(r));
    // (SillyTavern shows 0.5 for a card that says 0, and no role for one it doesn't know)
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, talkativeness: 0, data: { extensions: { talkativeness: 0, depth_prompt: { prompt: 'x', depth: 4, role: 'narrator' } } } });
    await call('page', 'characterRefresh', { avatar: SERA });
    r = await call('page', 'characterFlush', { avatar: SERA });
    check('a talkativeness of 0 and an unknown role are not typing', r.ok?.flushed === false, JSON.stringify(r));
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, talkativeness: talk0, data: { extensions: { talkativeness: talk0 } } });
    await call('page', 'characterRefresh', { avatar: SERA });
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, data: { extensions: { depth_prompt: { prompt: 'BY THE SERVER', depth: 2, role: 'user' } } } });
    for (const field of ['character_note', 'character_note_depth', 'character_note_role']) await call('page', 'characterRefresh', { avatar: SERA, field });
    const noteForm = await P.ev(`['#depth_prompt_prompt', '#depth_prompt_depth', '#depth_prompt_role'].map(q => document.querySelector(q).value)`);
    check('the form shows a changed Character\'s Note', noteForm.join('|') === 'BY THE SERVER|2|user', noteForm.join('|'));
    r = await call('page', 'character', { avatar: SERA });
    check('a card\'s note and linked lorebook are read', r.ok?.character_note === 'BY THE SERVER' && r.ok.character_note_depth === 2 && r.ok.character_note_role === 'user' && typeof r.ok.lorebook === 'string', JSON.stringify({ n: r.ok?.character_note, l: r.ok?.lorebook }));

    // What else shapes the chat, and the dry run of the lorebooks.
    const note0 = await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chatMetadata.world_info = '${LORE}'; c.chatMetadata.note_prompt = 'Keep it rainy.'; const { setFloatingPrompt } = await import('/scripts/authors-note.js'); setFloatingPrompt(); return c.extensionPrompts['2_floating_prompt']?.value ?? null; })()`);
    r = await call('page', 'chatDetails');
    check('chatDetails: the lorebook and where it comes from, the settings, the notes, the persona', r.ok?.books.some(b => b.name === LORE && b.from === 'linked to this chat' && b.exists) && Number.isInteger(r.ok.settings.scanDepth) && r.ok.authorsNote.text === 'Keep it rainy.' && r.ok.characterNote?.text === 'BY THE SERVER' && r.ok.persona.name.length > 0, JSON.stringify(r).slice(0, 500));
    const ownNote = await P.ev(`await (async () => { const c = SillyTavern.getContext(), n = c.extensionSettings.note, had = n.chara; n.chara = [{ name: 'default_Seraphina', prompt: 'Speak in rhyme.', useChara: true, position: 1 }]; window.__had = had; return 'ok'; })()`);
    r = await call('page', 'chatDetails');
    await P.ev(`(() => { const n = SillyTavern.getContext().extensionSettings.note; if (window.__had === undefined) delete n.chara; else n.chara = window.__had; return 'ok'; })()`);
    check('chatDetails: the character\'s own Author\'s Note', ownNote === 'ok' && r.ok?.authorsNote.character?.text === 'Speak in rhyme.' && r.ok.authorsNote.character.how === 1, JSON.stringify(r.ok?.authorsNote));
    // An entry for the Author's Note whose key stands in the newest message, one with a key that is far back.
    const adds = [];
    adds.push(await call('page', 'lorebookEntry', { name: LORE, op: 'add', values: { key: ['Test message 24'], content: 'INTO THE NOTE', comment: 'Newest', position: 2 } }));
    adds.push(await call('page', 'lorebookEntry', { name: LORE, op: 'add', values: { key: ['message 3'], matchWholeWords: false, content: 'Far back.', comment: 'Far' } }));
    adds.push(await call('page', 'lorebookEntry', { name: LORE, op: 'add', values: { key: ['zeppelin'], content: 'Nowhere.', comment: 'Nowhere' } }));
    check('three entries added in a row', adds.every((x, i) => x.ok?.uid === 2 + i), JSON.stringify(adds));
    const lb = (await call('page', 'lorebook', { name: LORE })).ok.entries;
    const uidOf = c => lb.find(e => e.comment === c)?.uid;
    check('lorebook entries come with the rest of their fields', lb.find(e => e.comment === 'Far')?.raw?.matchWholeWords === false && lb.find(e => e.comment === 'Newest')?.raw?.position === 2, JSON.stringify(lb.at(-1)));
    r = await call('page', 'loreScan');
    const fired = (r.ok?.fired || []).map(x => x.comment);
    check('loreScan: the constant entry and the one whose key is in the newest message', fired.includes('The cellar') && fired.includes('Newest') && !fired.includes('Nowhere') && !fired.includes('Far') && /message 24/.test(r.ok.fired.find(x => x.comment === 'Newest').why) && r.ok.fired.find(x => x.comment === 'The cellar').why === 'constant', JSON.stringify(r).slice(0, 600));
    // (SillyTavern runs its own dry run now and then, which writes the note too: tried again then)
    let was = note0, note1 = await P.ev(`SillyTavern.getContext().extensionPrompts['2_floating_prompt']?.value ?? null`);
    for (let k = 0; k < 3 && note1 !== was; k++) {
        await sleep(1500);
        const now = () => P.ev(`SillyTavern.getContext().extensionPrompts['2_floating_prompt']?.value ?? null`);
        was = await now(); await call('page', 'loreScan'); note1 = await now();
    }
    check('and the Author\'s Note is as it was before the dry run', note1 === was, JSON.stringify({ note0, was, note1 }));
    r = await call('page', 'loreScan', { book: LORE, uid: uidOf('Far') });
    check('why an entry doesn\'t fire: its key is too far back', r.ok?.entry.fires === false && /last 2 messages/.test(r.ok.entry.reasons.join()) && /was last in message/.test(r.ok.entry.reasons.join()), JSON.stringify(r.ok?.entry));
    r = await call('page', 'loreScan', { book: LORE, uid: uidOf('Nowhere') });
    check('why an entry doesn\'t fire: its key is nowhere', r.ok?.entry.fires === false && /none of its keys/.test(r.ok.entry.reasons.join()) && !/was last/.test(r.ok.entry.reasons.join()), JSON.stringify(r.ok?.entry));
    // ---- after the review: sticky and cooldown (a dry run of SillyTavern's skips them), decorators ----
    const setEntry = (comment, values) => call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: uidOf(comment), values });
    const timed = (kind, comment, from, to, more = {}) => P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'), c = SillyTavern.getContext(); const n = c.chat.filter(m => !m.is_system).length, e = (await wi.getSortedEntries()).find(x => x.world === '${LORE}' && x.uid === ${uidOf(comment)}); c.chatMetadata.timedWorldInfo = { sticky: {}, cooldown: {} }; c.chatMetadata.timedWorldInfo['${kind}']['${LORE}.${uidOf(comment)}'] = { hash: e.hash, start: n + ${from}, end: n + ${to}, protected: false, ...${JSON.stringify(more)} }; return 'ok'; })()`);
    const scan = async comment => { const x = (await call('page', 'loreScan', comment ? { book: LORE, uid: uidOf(comment) } : {})).ok; return { list: (x?.fired || []).map(f => f.comment), why: Object.fromEntries((x?.fired || []).map(f => [f.comment, f.why])), entry: x?.entry }; };
    await setEntry('Nowhere', { sticky: 3 });
    await timed('sticky', 'Nowhere', -1, 2);
    let t = await scan('Nowhere');
    check('loreScan: a sticky entry stays without its key', t.entry?.fires === true && t.list.includes('Nowhere') && /sticky.*2 more/.test(t.entry.why) && !/none of its keys/.test(t.entry.reasons.join()), JSON.stringify(t));
    await timed('sticky', 'Nowhere', -4, -1);
    t = await scan('Nowhere');
    check('and not any more when its time is over', t.entry?.fires === false && !t.list.includes('Nowhere'), JSON.stringify(t));
    await setEntry('Newest', { cooldown: 5 });
    await timed('cooldown', 'Newest', -1, 4);
    t = await scan('Newest');
    check('loreScan: an entry that cools down doesn\'t fire, and why', t.entry?.fires === false && !t.list.includes('Newest') && /cool.*4 more/.test(t.entry.reasons.join()), JSON.stringify(t));
    await timed('cooldown', 'Newest', 0, 5);
    t = await scan('Newest');
    check('but it does when the chat went back to before that', t.entry?.fires === true && t.list.includes('Newest') && !/4 more|5 more/.test(t.entry.reasons.join()), JSON.stringify(t));
    const left = await P.ev(`Object.keys(SillyTavern.getContext().chatMetadata.timedWorldInfo.cooldown).length`);
    check('and the test changes nothing about it', left === 1, String(left));
    await P.ev(`(() => { delete SillyTavern.getContext().chatMetadata.timedWorldInfo; return 'ok'; })()`);
    await setEntry('Newest', { content: '@@dont_activate\nINTO THE NOTE' });
    t = await scan('Newest');
    check('loreScan: @@dont_activate is named as the reason', t.entry?.fires === false && /@@dont_activate/.test(t.entry.reasons.join()), JSON.stringify(t));
    await setEntry('Newest', { content: 'INTO THE NOTE', probability: 100 });
    // an entry fired by another one: no "none of its keys" next to "would fire"
    await setEntry('Nowhere', { key: ['INTO THE NOTE'] });
    const rec = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return !!wi.world_info_recursive; })()`);
    t = await scan('Nowhere');
    check('loreScan: an entry fired by another entry has no reason against it', rec ? t.entry?.fires === true && !/none of its keys/.test(t.entry.reasons.join()) : t.entry?.fires === false, JSON.stringify({ rec, t }));
    // SillyTavern scans the chat's lorebooks whenever it likes: what it keeps in memory must be
    // what was written, or the change looks undone and a later save puts the old text back.
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); window.__scan = setInterval(() => { wi.loadWorldInfo('${LORE}').catch(() => {}); }, 1); return 'ok'; })()`);
    let stale = 0, lost = 0;
    for (let k = 0; k < 15; k++) {
        const w = await setEntry('Far', { content: 'Round ' + k });
        await sleep(40);
        const seen = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return Object.values((await wi.loadWorldInfo('${LORE}')).entries).find(e => e.uid === ${uidOf('Far')})?.content; })()`);
        if (seen !== 'Round ' + k) stale++;
        if (!w.ok || !fs.readFileSync(path.join(CLONE, 'data', 'default-user', 'worlds', LORE + '.json'), 'utf8').includes('"Round ' + k + '"')) lost++;
    }
    await P.ev(`(() => { clearInterval(window.__scan); return 'ok'; })()`);
    check('lorebook changes while SillyTavern scans: none is lost or shown as it was before', stale === 0 && lost === 0, `${stale} stale, ${lost} lost of 15`);
    // SillyTavern doesn't look whether its save worked (a file another program holds open)
    const failing = n => P.ev(`(() => { const real = window.__fetch || (window.__fetch = window.fetch); let n = ${n}; window.fetch = (u, o) => (String(u).includes('/api/worldinfo/edit') && n-- > 0 ? Promise.resolve(new Response('EPERM', { status: 500 })) : real(u, o)); return 'ok'; })()`);
    await failing(1);
    const once = await setEntry('Far', { content: 'Saved at the second try' });
    await failing(99);
    const never = await setEntry('Far', { content: 'Never saved' });
    await P.ev(`(() => { window.fetch = window.__fetch; return 'ok'; })()`);
    const kept = (await call('page', 'lorebook', { name: LORE })).ok.entries.find(e => e.comment === 'Far').content;
    check('a lorebook save that fails is tried again, and said when it stays that way', once.ok?.ok === true && /could not save/.test(never.err || '') && kept === 'Saved at the second try', JSON.stringify({ once, never, kept }));
    // fields taken out by an Undo go from the imported copy of the entry too
    const origin = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); const d = structuredClone(await wi.loadWorldInfo('${LORE}')); d.originalData = { entries: [{ uid: ${uidOf('Far')}, extensions: { depth: 2 } }] }; d.entries[Object.keys(d.entries).find(k => d.entries[k].uid === ${uidOf('Far')})].depth = 2; await wi.saveWorldInfo('${LORE}', d, true); return 'ok'; })()`);
    await call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: uidOf('Far'), values: {}, drop: ['depth'] });
    const dropped = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); const d = await wi.loadWorldInfo('${LORE}'); return { own: 'depth' in Object.values(d.entries).find(e => e.uid === ${uidOf('Far')}), copy: d.originalData.entries[0] }; })()`);
    check('a field that is dropped goes from the imported copy too', origin === 'ok' && dropped.own === false && dropped.copy.extensions && !('depth' in dropped.copy.extensions), JSON.stringify(dropped));
    await P.ev(`(() => { const c = SillyTavern.getContext(); delete c.chatMetadata.world_info; c.chatMetadata.note_prompt = ''; return 'ok'; })()`);
    r = await call('page', 'loreScan', { book: LORE, uid: uidOf('Newest') });
    check('why an entry doesn\'t fire: its lorebook is off', r.ok?.entry.fires === false && /not active/.test(r.ok.entry.reasons.join()), JSON.stringify(r.ok?.entry));
    r = await call('page', 'loreScan', { book: LORE, uid: 999 });
    check('an entry that isn\'t there is an error', /no entry 999/.test(r.err || ''), JSON.stringify(r));
    await addLorebook(P);
    await P.ev(`(async () => { const wi = await import('/scripts/world-info.js'); wi.worldInfoCache.delete('${LORE}'); return 'ok'; })()`);
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: SERA, data: { extensions: { depth_prompt: { prompt: card0.data?.extensions?.depth_prompt?.prompt ?? '', depth: card0.data?.extensions?.depth_prompt?.depth ?? 4, role: card0.data?.extensions?.depth_prompt?.role ?? 'system' } } } });
    await call('page', 'characterRefresh', { avatar: SERA });

    // Lorebook: open it in the World Info editor first.
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); wi.reloadEditor(${JSON.stringify(LORE)}, true); await new Promise(r => setTimeout(r, 1500)); return 'ok'; })()`);
    const book0 = (await call('req', 'POST', '/api/worldinfo/get', { name: LORE })).ok;
    const book1 = structuredClone(book0);
    book1.entries['0'].content = 'Saved through the page by the test.';
    r = await call('page', 'lorebookSave', { name: LORE, data: book1 });
    const disk1 = (await call('req', 'POST', '/api/worldinfo/get', { name: LORE })).ok;
    const cache1 = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return (await wi.loadWorldInfo(${JSON.stringify(LORE)})).entries['0'].content; })()`);
    check('lorebookSave updates file, cache and editor', !r.err && disk1.entries['0'].content === 'Saved through the page by the test.' && cache1 === 'Saved through the page by the test.', JSON.stringify(r) + ' | ' + cache1);

    const book2 = structuredClone(book0);
    book2.entries['0'].content = 'Written from outside the page.';
    await call('req', 'POST', '/api/worldinfo/edit', { name: LORE, data: book2 });
    r = await call('page', 'lorebookReload', { name: LORE });
    const cache2 = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return (await wi.loadWorldInfo(${JSON.stringify(LORE)})).entries['0'].content; })()`);
    check('lorebookReload after an outside write', !r.err && cache2 === 'Written from outside the page.', JSON.stringify(r) + ' | ' + cache2);

    r = await call('page', 'lorebookFlush');
    check('lorebookFlush runs', !r.err, JSON.stringify(r));
    // What is typed in the editor (SillyTavern saves it a second later) is waited for, not written twice.
    const onDisk = async (n = LORE) => (await call('req', 'POST', '/api/worldinfo/get', { name: n })).ok;
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); const d = structuredClone(await wi.loadWorldInfo(${JSON.stringify(LORE)})); d.entries['0'].content = 'Typed by the user.'; wi.saveWorldInfo(${JSON.stringify(LORE)}, d); return 'ok'; })()`);
    r = await call('page', 'lorebookFlush');
    check('typing in the World Info editor is on disk after a flush', r.ok?.flushed === LORE && (await onDisk()).entries['0'].content === 'Typed by the user.', JSON.stringify(r));
    // The book shown in the editor was edited on another device: no write from here undoes that.
    const there = await onDisk();
    there.entries['50'] = { ...there.entries['0'], uid: 50, comment: 'From the phone' };
    there.entries['0'].content = 'Changed on the phone.';
    await call('req', 'POST', '/api/worldinfo/edit', { name: LORE, data: there });
    r = await call('page', 'lorebookFlush');
    const kept1 = await onDisk();
    await call('req', 'POST', '/api/worldinfo/edit', { name: LORE, data: { ...there, entries: { ...there.entries, 51: { ...there.entries['0'], uid: 51, comment: 'Also' } } } });
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: 1, values: { content: 'From the co-pilot.' } });
    const kept2 = await onDisk();
    const shown2 = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return Object.keys((await wi.loadWorldInfo(${JSON.stringify(LORE)})).entries).join(); })()`);
    check('a lorebook edited on another device is never written over', kept1.entries['50']?.comment === 'From the phone' && kept1.entries['0'].content === 'Changed on the phone.' && !!kept2.entries['50'] && !!kept2.entries['51'] && kept2.entries['1'].content === 'From the co-pilot.' && shown2.includes('51'), JSON.stringify({ r, k1: Object.keys(kept1.entries), k2: Object.keys(kept2.entries), shown2 }));
    await call('page', 'lorebookSave', { name: LORE, data: book0 });


    // lorebookEntry: one entry changed inside the page with SillyTavern's own helpers.
    const bookNow = async () => (await call('req', 'POST', '/api/worldinfo/get', { name: LORE })).ok;
    const e0 = (await bookNow()).entries['1'];
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: 1, values: { content: 'Changed by lorebookEntry.', disable: true }, expect: e0 });
    let bk = await bookNow();
    check('lorebookEntry set', !r.err && bk.entries['1'].content === 'Changed by lorebookEntry.' && bk.entries['1'].disable === true && bk.entries['0'].content === book0.entries['0'].content, JSON.stringify(r));
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: 1, values: { content: 'x' }, expect: e0 });
    check('lorebookEntry refuses when the entry changed meanwhile', /changed/i.test(r.err || ''), JSON.stringify(r));
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'add', values: { key: ['harbour'], content: 'A new entry.', comment: 'Added' } });
    bk = await bookNow();
    const newUid = r.ok?.uid;
    check('lorebookEntry add', Number.isInteger(newUid) && bk.entries[String(newUid)]?.content === 'A new entry.' && bk.entries[String(newUid)].key[0] === 'harbour', JSON.stringify(r));
    const added = bk.entries[String(newUid)];
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'delete', uid: newUid, expect: added });
    bk = await bookNow();
    check('lorebookEntry delete', !r.err && !(String(newUid) in bk.entries), JSON.stringify(r));
    // A book made from a card: its copy of the entry goes with it, and comes back with it.
    {
        const CB = 'Desktop test card book';
        const orig = [{ uid: 0, keys: ['a'], content: 'A' }, { uid: 1, keys: ['b'], content: 'B' }, { uid: 2, keys: ['c'], content: 'C' }];
        const ents = Object.fromEntries(orig.map(o => [o.uid, { uid: o.uid, key: o.keys, keysecondary: [], comment: '', content: o.content, constant: false, disable: false, order: 100, position: 0 }]));
        await call('req', 'POST', '/api/worldinfo/edit', { name: CB, data: { entries: ents, originalData: { entries: orig } } });
        await call('page', 'lorebookReload', { name: CB });
        const was = JSON.stringify((await call('req', 'POST', '/api/worldinfo/get', { name: CB })).ok);
        const gone = await call('page', 'lorebookEntry', { name: CB, op: 'delete', uid: 1, expect: ents[1] });
        const mid = (await call('req', 'POST', '/api/worldinfo/get', { name: CB })).ok;
        await call('page', 'lorebookEntry', { name: CB, op: 'put', uid: 1, entry: ents[1], original: gone.ok?.original });
        const back = JSON.stringify((await call('req', 'POST', '/api/worldinfo/get', { name: CB })).ok);
        check('an entry of a card-made book comes back with the card\'s copy of it', mid.originalData.entries.length === 2 && back === was, back.slice(0, 300));
        await call('page', 'lorebookDelete', { name: CB });
    }
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'put', uid: newUid, entry: added });
    bk = await bookNow();
    check('lorebookEntry put back with its uid', !r.err && bk.entries[String(newUid)]?.content === 'A new entry.', JSON.stringify(r));
    // Typing in the editor that SillyTavern hasn't saved yet (its save waits) is kept.
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); const d = await wi.loadWorldInfo(${JSON.stringify(LORE)}); d.entries['0'].comment = 'PENDING EDITOR TYPING'; wi.saveWorldInfo(${JSON.stringify(LORE)}, d); return 'ok'; })()`);
    r = await call('page', 'lorebookEntry', { name: LORE, op: 'set', uid: 1, values: { content: 'Set while the editor waited.' }, expect: (await bookNow()).entries['1'] });
    await sleep(2500);
    bk = await bookNow();
    check('lorebookEntry keeps the editor\'s pending typing', !r.err && bk.entries['0'].comment === 'PENDING EDITOR TYPING' && bk.entries['1'].content === 'Set while the editor waited.', JSON.stringify(r) + ' | ' + JSON.stringify([bk.entries['0'].comment, bk.entries['1'].content]));
    await call('page', 'lorebookSave', { name: LORE, data: book0 });

    await call('req', 'POST', '/api/worldinfo/edit', { name: 'Desktop delete me', data: { entries: {} } });
    await call('page', 'lorebookReload', { name: 'Desktop delete me' });
    const listed = (await call('page', 'lists')).ok.lorebooks.includes('Desktop delete me');
    r = await call('page', 'lorebookDelete', { name: 'Desktop delete me' });
    const gone = !(await call('page', 'lists')).ok.lorebooks.includes('Desktop delete me');
    check('lorebookDelete', listed && gone && !r.err, JSON.stringify({ listed, gone, r }));

    const made = await call('req', 'POST', '/api/characters/create', { ch_name: 'Desktop new card', description: 'Made by the test.', first_mes: 'Hi.', file_name: 'Desktop new card test' });
    r = await call('page', 'characterListRefresh');
    const has = (await call('page', 'lists')).ok.characters.some(c => c.avatar === 'Desktop new card test.png');
    const del = await call('page', 'characterDelete', { avatar: 'Desktop new card test.png' });
    const hasAfter = (await call('page', 'lists')).ok.characters.some(c => c.avatar === 'Desktop new card test.png');
    check('characterListRefresh lists a new card; characterDelete removes it', !made.err && has && !hasAfter && !del.err, JSON.stringify({ made: made.ok ?? made.err, has, hasAfter, del }));

    // ---- Task 8.1: the open chat ----
    let cs = (await call('page', 'chatState', { indexes: [3, 4] })).ok;
    const chatFile = cs?.file ? path.join(CLONE, 'data', 'default-user', cs.file) : '';
    check('chatState names the open chat, its file and messages', !!cs?.chatId && fs.existsSync(chatFile) && cs.busy === null && cs.messages.length === 2 && cs.messages[0].index === 3 && cs.length === CHAT_LEN, JSON.stringify(cs).slice(0, 240));
    // (SillyTavern counts its saves in the head of a chat since 1.20.2: that number is new after every save)
    const fileSha = () => (chatFile ? crypto.createHash('sha256').update(fs.readFileSync(chatFile, 'utf8').replace(/"save_sequence":\d+,?/, '')).digest('hex') : '');
    const fileLine = i => JSON.parse(fs.readFileSync(chatFile, 'utf8').split('\n').filter(Boolean)[i + 1]);
    // (a first save: SillyTavern's own additions, like token counts, are in the file from here on)
    await call('page', 'chatApply', { chatId: cs.chatId, ops: [] });
    const chat0 = fileSha();
    const m3 = cs.messages[0].message;
    const m3b = { ...m3, mes: 'Changed through chatApply.' };
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'set', index: 3, expect: m3, patch: { fields: { mes: m3b.mes } } }] });
    const shownText = await P.ev(`document.querySelector('#chat .mes[mesid="3"] .mes_text')?.textContent || ''`);
    check('chatApply changes a message, on screen and in the file', !r.err && !r.ok?.refused && fileLine(3).mes === 'Changed through chatApply.' && shownText.includes('Changed through chatApply.'), JSON.stringify(r) + ' | ' + shownText.slice(0, 60));
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'set', index: 3, expect: m3, patch: { fields: { mes: m3.mes } } }] });
    check('chatApply refuses a message that changed since it was read', r.ok?.refused && r.ok.changed === true && fileLine(3).mes === 'Changed through chatApply.', JSON.stringify(r));
    r = await call('page', 'chatApply', { chatId: 'some other chat', ops: [{ kind: 'set', index: 3, expect: m3b, patch: { fields: { mes: m3.mes } } }] });
    check('chatApply refuses when another chat is open', r.ok?.refused && r.ok.changed === false && /isn't open/.test(r.ok.refused), JSON.stringify(r));
    await P.ev(`(() => { const t = document.createElement('textarea'); t.className = 'edit_textarea desktop-test'; document.querySelector('#chat').append(t); return 'ok'; })()`);
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'set', index: 3, expect: m3b, patch: { fields: { mes: m3.mes } } }] });
    await P.ev(`(document.querySelector('.desktop-test')?.remove(), 'ok')`);
    check('chatApply refuses while a message is being edited', /being edited/.test(r.ok?.refused || ''), JSON.stringify(r));
    await P.ev(`(SillyTavern.getContext().eventSource.emit('generation_started', 'normal', {}, true), 'ok')`);
    const busyDry = (await call('page', 'chatState')).ok?.busy;
    await P.ev(`(SillyTavern.getContext().eventSource.emit('generation_started'), 'ok')`);
    const busyGen = (await call('page', 'chatState')).ok?.busy;
    await P.ev(`(SillyTavern.getContext().eventSource.emit('generation_ended', 0), 'ok')`);
    const busyAfter = (await call('page', 'chatState')).ok?.busy;
    check('busy from the moment a generation starts until it ends (not for a dry run)', busyDry === null && /writing a reply/.test(busyGen || '') && busyAfter === null, JSON.stringify({ busyDry, busyGen, busyAfter }));
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'set', index: 3, expect: m3b, patch: { fields: { mes: m3.mes } } }] });
    check('putting the message back gives the same file, byte for byte', !r.ok?.refused && fileSha() === chat0, JSON.stringify(r));
    const m4 = cs.messages[1].message;
    // What the screen shows: one more message, the new one in its place, and every message numbered in order.
    const screen = () => P.ev(`(() => { const els = [...document.querySelectorAll('#chat .mes')]; return { count: els.length, ids: els.map(e => Number(e.getAttribute('mesid'))), at5: els.find(e => e.getAttribute('mesid') === '5')?.querySelector('.mes_text')?.textContent || '' }; })()`);
    const domBefore = await screen();
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'insert', index: 5, prev: m4, make: { isUser: false, name: 'Seraphina', text: 'Inserted by the test.' } }] });
    const madeMsg = r.ok?.made?.[0];
    const domAfter = await screen();
    const inOrder = s => s.ids.every((id, i) => i === 0 || id === s.ids[i - 1] + 1);
    const inserted = !r.ok?.refused && madeMsg?.mes === 'Inserted by the test.' && fileLine(5).mes === 'Inserted by the test.' && (await call('page', 'chatState')).ok.length === CHAT_LEN + 1;
    const shownRight = domAfter.count === domBefore.count + 1 && domAfter.at5.includes('Inserted by the test.') && inOrder(domAfter);
    r = await call('page', 'chatApply', { chatId: cs.chatId, ops: [{ kind: 'remove', index: 5, expect: madeMsg }] });
    const domGone = await screen();
    check('insert in the middle, drawn in its place, and removed again byte for byte', inserted && shownRight && domGone.count === domBefore.count && inOrder(domGone) && !domGone.at5.includes('Inserted by the test.') && !r.ok?.refused && fileSha() === chat0, JSON.stringify({ inserted, domBefore: domBefore.count, domAfter: domAfter.count, at5: domAfter.at5.slice(0, 40), domGone: domGone.count, r }));

    // ---- Task 8.2: personas ----
    const settingsFile = path.join(CLONE, 'data', 'default-user', 'settings.json');
    const pu = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8')).power_user;
    let ps = (await call('page', 'personaState')).ok;
    check('personaState: the persona in use', ps?.ready === true && !!ps.current && ps.avatar === ps.current && ps.exists === true, JSON.stringify(ps).slice(0, 200));
    const inUse = ps.current, inUseText = String(ps.descriptor?.description ?? '');
    const pid = `${Date.now()}-Desktoptestpersona.png`;
    r = await call('page', 'personaApply', { op: 'create', avatar: pid, name: 'Desktop test persona', description: 'Made by the test.' });
    const picFile = path.join(CLONE, 'data', 'default-user', 'User Avatars', pid);
    const listedP = await P.ev(`!!document.querySelector('#user_avatar_block [data-avatar-id="${pid}"], #user_avatar_block [imgfile="${pid}"]')`);
    check('personaApply create: picture, settings, listed in SillyTavern, not switched to', !r.err && listedP && fs.existsSync(picFile) && pu().personas[pid] === 'Desktop test persona' && pu().persona_descriptions[pid].description === 'Made by the test.' && (await call('page', 'personaState')).ok.current === inUse, JSON.stringify({ r, listedP }));
    r = await call('page', 'personaApply', { op: 'set', avatar: pid, description: 'Changed.', expect: 'Not what it says.' });
    check('personaApply refuses a description that changed', r.ok?.refused && r.ok.changed === true && pu().persona_descriptions[pid].description === 'Made by the test.', JSON.stringify(r));
    r = await call('page', 'personaApply', { op: 'set', avatar: inUse, description: 'Description set by the test.', expect: inUseText });
    const box = await P.ev(`document.querySelector('#persona_description')?.value`);
    check('personaApply set on the persona in use: settings and the description box', !r.err && pu().persona_descriptions[inUse].description === 'Description set by the test.' && pu().persona_description === 'Description set by the test.' && box === 'Description set by the test.', JSON.stringify({ r, box }));
    await call('page', 'personaApply', { op: 'set', avatar: inUse, description: inUseText });
    r = await call('page', 'personaApply', { op: 'remove', avatar: inUse });
    check('personaApply never removes the persona in use', /in use/.test(r.ok?.refused || ''), JSON.stringify(r));
    r = await call('page', 'personaApply', { op: 'remove', avatar: pid });
    check('personaApply remove: picture and entries gone', !r.err && !fs.existsSync(picFile) && !(pid in pu().personas) && !(pid in pu().persona_descriptions) && pu().persona_descriptions[inUse].description === inUseText, JSON.stringify(r));

    // ---- Batch 9: a group chat (members, a message by a member, in the group's own file) ----
    const grp = (await call('req', 'POST', '/api/groups/create', { name: 'Desktop test group', members: ['default_Seraphina.png'] })).ok;
    await P.ev(`await (async () => { const g = await import('/scripts/group-chats.js'); await SillyTavern.getContext().getCharacters(); await g.openGroupById(${JSON.stringify(grp?.id)}); await new Promise(r => setTimeout(r, 1500)); return 'ok'; })()`);
    let gs = (await call('page', 'chatState', { indexes: [0] })).ok;
    const gFile = gs?.file ? path.join(CLONE, 'data', 'default-user', gs.file) : '';
    const gLen = gs?.length ?? -1;
    r = await call('page', 'chatApply', { chatId: gs?.chatId, ops: [{ kind: 'insert', index: gLen, prev: gs?.messages?.[gLen - 1]?.message ?? (gLen === 0 ? null : undefined), make: { isUser: false, name: 'Seraphina', text: 'Said in the test group.' } }] });
    const gMade = r.ok?.made?.[0];
    const gLines = gFile && fs.existsSync(gFile) ? fs.readFileSync(gFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    const gOk = !!grp?.id && gs?.groupId === grp.id && JSON.stringify(gs.members) === JSON.stringify(['Seraphina']) && /^group chats\//.test(gs.file) && gMade?.name === 'Seraphina' && gLines.at(-1)?.mes === 'Said in the test group.';
    // after the review: a member's lorebook counts only while that member speaks
    await addLorebook(P);
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: 'default_Seraphina.png', data: { extensions: { world: LORE } } });
    await P.ev(`await (async () => { await SillyTavern.getContext().getCharacters(); return 'ok'; })()`);
    const gScan = (await call('page', 'loreScan', { book: LORE, uid: 1 })).ok;
    check('loreScan in a group: the member\'s lorebook is named, its entry fires while that one speaks', gScan?.members?.some(m => m.name === 'Seraphina' && m.books.includes(LORE)) && gScan.entry?.fires === true && gScan.entry.speaker === 'Seraphina' && !gScan.fired.some(f => f.book === LORE) && !/not active/.test(gScan.entry.reasons.join()), JSON.stringify(gScan));
    await call('req', 'POST', '/api/characters/merge-attributes', { avatar: 'default_Seraphina.png', data: { extensions: { world: '' } } });
    await P.ev(`await (async () => { await SillyTavern.getContext().getCharacters(); return 'ok'; })()`);
    r = await call('page', 'chatApply', { chatId: gs?.chatId, ops: [{ kind: 'remove', index: gLen, expect: gMade }] });
    gs = (await call('page', 'chatState')).ok;
    check('a group chat: its members, a member\'s message in the group\'s own file, and out again', gOk && !r.ok?.refused && gs.length === gLen, JSON.stringify({ id: grp?.id, groupId: gs?.groupId, members: gs?.members, file: gs?.file, made: gMade?.name, last: gLines.at(-1)?.mes, r }).slice(0, 300));
    await openTestChat(P);
    await call('req', 'POST', '/api/groups/delete', { id: grp?.id });

    const TEXT = 'The quick brown fox jumps over the lazy dog near the old tavern.';
    fake.reply({ text: TEXT, chunks: 5, delayMs: 80 });
    r = await call('gen', args());
    const ch = r.ok?.chunks || [];
    check('streamed in order', ch.length >= 3 && ch.every((c, i) => i === 0 || c.length > ch[i - 1].length) && r.ok.result.text === TEXT, JSON.stringify(r).slice(0, 240));
    const sent = fake.requests.at(-1)?.body;
    check('no preset prompts sent', JSON.stringify((sent?.messages || []).map(m => ({ role: m.role, content: m.content }))) === JSON.stringify(MESSAGES) && sent?.stream === true,
        JSON.stringify(sent?.messages)?.slice(0, 240));

    // Steady settings (co-pilot 2, Batch 1): temperature at most 0.6, the preset's when lower;
    // an override wins; without steady the preset's own value is sent.
    const presetTemp = (await call('page', 'preset', { name: 'Default' })).ok?.preset?.temperature;
    fake.reply({ text: 'steady' });
    r = await call('gen', args({ steady: true }));
    check('steady: temperature min(preset, 0.6)', typeof presetTemp === 'number' && fake.requests.at(-1)?.body?.temperature === Math.min(presetTemp, 0.6) && r.ok?.result?.mode === 'cc',
        JSON.stringify({ presetTemp, sent: fake.requests.at(-1)?.body?.temperature, mode: r.ok?.result?.mode }));
    fake.reply({ text: 'override' });
    await call('gen', args({ steady: true, overridePayload: { temperature: 0.1 } }));
    check('an override payload wins', fake.requests.at(-1)?.body?.temperature === 0.1, JSON.stringify(fake.requests.at(-1)?.body?.temperature));
    fake.reply({ text: 'plain' });
    r = await call('gen', args());
    check('without steady the preset\'s temperature is sent', fake.requests.at(-1)?.body?.temperature === presetTemp && typeof r.ok?.result?.reasoningTemplate?.prefix === 'string',
        JSON.stringify({ sent: fake.requests.at(-1)?.body?.temperature, presetTemp, tmpl: r.ok?.result?.reasoningTemplate }));

    fake.reply({ text: 'Plain answer.' });
    r = await call('gen', args({ stream: false }));
    check('not streamed', r.ok?.result?.text === 'Plain answer.' && r.ok.chunks.length === 0, JSON.stringify(r).slice(0, 200));

    fake.reply({ text: 'x'.repeat(400), chunks: 20, delayMs: 200 });
    r = await call('gen', args(), 2);
    await sleep(800);
    check('stop mid-stream', /abort/i.test(r.err || '') && fake.requests.at(-1)?.closedEarly === true, JSON.stringify(r).slice(0, 200) + ' closedEarly=' + fake.requests.at(-1)?.closedEarly);

    // A navigation that starts but never commits (a link that opens in the browser, a download).
    fake.reply({ text: 'z'.repeat(100), chunks: 10, delayMs: 150 });
    await a.launcher.ev(`window.__nav = D.extInvoke('${ID}', 'gen', ${JSON.stringify(args())}); 'ok'`);
    await sleep(500);
    await a.main.ev(`(() => { const { webContents } = require('electron'); const wc = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://localhost:8123')); wc.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'http://localhost:8123/elsewhere' }, 'http://localhost:8123/elsewhere', false, true); return 'ok'; })()`);
    r = await a.launcher.ev(`await window.__nav`);
    check('a navigation that never happens is not a reload', r.ok?.result?.text === 'z'.repeat(100), JSON.stringify(r).slice(0, 160));

    // Stop while the page is busy (a long script, a dialog): the add-on hears at once.
    fake.reply({ text: 'w'.repeat(200), chunks: 20, delayMs: 200 });
    await a.launcher.ev(`window.__busy = D.extInvoke('${ID}', 'genStopIn', ${JSON.stringify(args())}, 1500); 'ok'`);
    await sleep(800);
    P.send('Runtime.evaluate', { expression: 'setTimeout(() => { const t = Date.now(); while (Date.now() - t < 7000); }, 0); 1' }).catch(() => {});
    r = await a.launcher.ev(`await window.__busy`);
    const ms = Number(/after (\d+) ms/.exec(r.err || '')?.[1] || 99999);
    check('stop answers while the page is busy', /abort/i.test(r.err || '') && ms < 4000, JSON.stringify(r).slice(0, 160));
    await sleep(7000);

    // Text completion profiles keep their roles (the instruct template formats them).
    await P.ev(`(() => { const c = SillyTavern.getContext(); const cm = c.extensionSettings.connectionManager;
        cm.profiles = cm.profiles.filter(p => p.id !== 'desktop-tc');
        cm.profiles.push({ id: 'desktop-tc', name: 'Desktop test (text completion)', mode: 'tc', api: 'koboldcpp', 'api-url': 'http://127.0.0.1:20131', instruct: 'ChatML', preset: 'Default' });
        // Test only: answer SillyTavern's text completion request in the page and keep what it sent.
        if (!window.__realFetch) window.__realFetch = window.fetch;
        window.fetch = async (url, init) => {
            if (String(url).includes('/api/backends/text-completions/generate')) { window.__tcSent = JSON.parse(init.body); return new Response(JSON.stringify({ results: [{ text: 'TC answer' }], choices: [{ text: 'TC answer', index: 0 }] }), { headers: { 'content-type': 'application/json' } }); }
            return window.__realFetch(url, init);
        };
        return 'ok'; })()`);
    r = await call('gen', args({ profileId: 'desktop-tc', stream: false }));
    const prompt = await P.ev(`String(window.__tcSent?.prompt ?? '')`);
    await P.ev(`window.fetch = window.__realFetch; 'ok'`);
    check('text completion keeps the roles', r.ok?.result?.text === 'TC answer' && /<\|im_start\|>system/.test(prompt) && /<\|im_start\|>user\s*\nSay something\./.test(prompt), JSON.stringify(r).slice(0, 100) + ' ' + JSON.stringify(prompt.slice(0, 160)));

    fake.reply({ text: 'y'.repeat(400), chunks: 20, delayMs: 300 });
    const bar = await a.page('stbar.html');
    await a.launcher.ev(`window.__gen = D.extInvoke('${ID}', 'gen', ${JSON.stringify(args())}); 'ok'`);
    await sleep(1500);
    await bar.ev(`bar.action('reload'); 'ok'`);
    r = await a.launcher.ev(`await Promise.race([window.__gen, new Promise(r => setTimeout(() => r({ err: 'still waiting after 20 s' }), 20000))])`);
    check('reload mid-request', /reloaded/i.test(r.err || ''), JSON.stringify(r).slice(0, 200));

    // Connection Manager off: the current connection (pointed at the fake model) is used.
    // After the reload above: the page the app's calls run in, loaded and ready
    // (the first page found can be the one being replaced, or still loading).
    // While the page loads, the list of profiles is an error or the real list, never an empty one.
    const early = [];
    await until(async () => { const x = await call('page', 'profiles'); early.push(x.err ? 'error' : x.ok.profiles.length ? 'list' : 'EMPTY'); return x.ok?.available === true && x.ok.profiles.length > 0; }, 90000);
    check('profiles while SillyTavern loads: never an empty list', early.includes('list') && !early.includes('EMPTY'), [...new Set(early)].join());
    const ready = async () => { const p = await a.page('localhost:8123/', 240); return (await p.ev(`await import('/script.js').then(s => s.settingsReady === true)`).catch(() => false)) && p; };
    let P2 = await until(ready, 90000);
    await sleep(1000);
    const cmOff = `(() => { const c = SillyTavern.getContext(); const s = c.chatCompletionSettings;
        $('#main_api').val('openai').trigger('change');
        s.chat_completion_source = 'custom'; s.custom_url = '${fake.url}'; s.custom_model = 'fake-model';
        if (!c.extensionSettings.disabledExtensions.includes('connection-manager')) c.extensionSettings.disabledExtensions.push('connection-manager'); return 'ok'; })()`;
    await P2.ev(cmOff);
    // Until the app's page says so: if not, the page found was another one.
    for (let i = 0; i < 10 && (await call('page', 'profiles')).ok?.available !== false; i++) {
        await sleep(500);
        P2 = (await until(ready, 20000)) || P2;
        await P2.ev(cmOff).catch(() => {});
    }
    fake.reply({ text: 'From the current connection.' });
    r = await call('gen', args({ stream: false }));
    check('no Connection Manager', r.ok?.result?.text === 'From the current connection.' && r.ok.result.fallback === true, JSON.stringify(r).slice(0, 200));
    // Back on, saved at once (a debounced save can be lost when the app quits right after).
    await P2.ev(`await (async () => { const c = SillyTavern.getContext(); c.extensionSettings.disabledExtensions = c.extensionSettings.disabledExtensions.filter(x => x !== 'connection-manager'); await (await import('/script.js')).saveSettings(); return 'ok'; })()`);
    await sleep(500);
    P.close(); P2.close(); bar.close();
    await a.quit();
    await fake.close();
}

finish();
