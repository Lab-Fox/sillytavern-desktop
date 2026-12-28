// Batch 41: the order things are sent in. Prompts dragged in "What is sent" with a real mouse, moved with keys, sent in the order of
// the list; lorebook entries dragged, across two lorebooks. What counts is what SillyTavern itself puts together afterwards.
//   node tests/app/order41.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up content; the settings file is put back.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, plainClone, addProfile, addPeople, removePeople } from '../copilot/clone-setup.mjs';
import { start } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const J = JSON.stringify, at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';

skipWelcome(CLONE); const keep = keepClone(CLONE), plain = plainClone(CLONE), M = await start({ port: 20130 });
const WORLD = path.join(CLONE, 'data', 'default-user', 'worlds', 'S41 lore.json'); let a, P, made = [];
const C = 'SillyTavern.getContext()', K = 'window.__stDesktopPageKit', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, E = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, PIC = `document.querySelector('[data-stdesk-part="setting-pics"]')?.shadowRoot`, PPP = `document.querySelector('#custom_prompt_post_processing')`;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await P.ev(e).catch(() => 0)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });

try {
    fs.mkdirSync(path.dirname(WORLD), { recursive: true });
    const entry = (uid, comment, content, more) => ({ uid, key: ['pier'], keysecondary: [], comment, content, constant: true, disable: false, order: 100, position: 0, probability: 100, useProbability: true, depth: 4, role: 0, ...more });
    fs.writeFileSync(WORLD, J({ entries: { 0: entry(0, 'The pier', 'The pier is old.', { order: 20 }), 1: entry(1, 'The bell', 'The bell rings at six.', { order: 10 }), 2: entry(2, 'The council', 'The council is asleep.', { position: 4, depth: 1 }), 3: entry(3, 'The tide', 'The tide is early.', { position: 1 }) } }));
    a = await launch({ name: 'order41', settings: { ...TEST_SETTINGS, plus: true } }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    await until(`!!${K}?.parts?.prompteditor && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000); await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const say = Array.from({ length: 8 }, (_, i) => (i % 2 ? `I nod for the ${i}. time.` : `"The tide is early," she says. (${i})`));
    made = await addPeople(P, CLONE, [{ name: 'S41 Mira', avatar: 'hsl(200 45% 40%)', chats: [{ file: 'one', ago: 5, say }] }]);
    await addProfile(P, M.url);
    await P.ev(`await (async () => { const c = ${C}, o = await import('/scripts/openai.js'), pm = o.promptManager, wi = await import('/scripts/world-info.js'); await wi.updateWorldInfoList(); $('#world_info').val([...document.querySelectorAll('#world_info option')].filter(x => x.textContent === 'S41 lore').map(x => x.value)).trigger('change');
        await c.executeSlashCommandsWithOptions('/api custom').catch(() => {}); Object.assign(c.chatCompletionSettings, { chat_completion_source: 'custom', custom_url: '${M.url}', custom_model: 'fake-model', stream_openai: false, openai_max_context: 4095, openai_max_tokens: 300 });
        const ord = pm.getPromptOrderForCharacter(pm.activeCharacter), add = (id, name, role, content, at) => { pm.serviceSettings.prompts.push({ identifier: id, name, role, content, system_prompt: false, marker: false, ...(at ? { injection_position: 1, injection_depth: at[0], injection_order: at[1] } : { injection_position: 0 }) }); ord.splice(at ? ord.length : 2, 0, { identifier: id, enabled: true }); };
        add('s41-style', 'Writing style', 'system', 'Write for {{char}} in short sentences. '.repeat(30)); add('s41-me', 'As me', 'user', 'I like rain.'); add('A', 'Rules', 'system', '{{user}} is tired.', [1, 100]); add('B', 'Plan', 'assistant', 'First I think.', [1, 100]); add('C', 'Tone', 'user', 'Quiet, please.', [1, 100]); add('D', 'More rules', 'system', 'It rains.', [1, 100]); add('E', 'At fifty', 'system', 'Fifty.', [1, 50]); add('F', 'Last', 'system', 'Stay in character.', [0, 200]); add('G', 'Very deep', 'system', 'Deep.', [40, 100]);
        document.querySelector('#api_button_openai').click(); return 'ok'; })()`); await until(`!document.querySelector('#send_form.no-connection')`);
    await P.ev(`await ${K}.people.bar.person('char:${made[0]}'); 'ok'`); await until(`document.querySelectorAll('#chat .mes').length === 8`); await P.ev(`for (const [id, v, ev] of [['#extension_floating_prompt', 'It is cold.', 'input'], ['#extension_floating_interval', 1, 'input'], ['#extension_floating_depth', 3, 'input'], ['#extension_floating_role', 0, 'input']]) $(id).val(v).trigger(ev); $('#extension_floating_position_depth').prop('checked', true).trigger('input').trigger('change'); Object.assign(${C}.powerUserSettings, { persona_description: 'I am a sailor.', persona_description_position: 4, persona_description_depth: 2, persona_description_role: 1 }); 'ok'`);

    const M_ = `${K}.parts.prompteditor.getState().moving`;
    // What SillyTavern puts together, asked for as its own prompt list does (no AI): the order of the texts we know
    const KNOWN = { style: 'in short sentences', me: 'I like rain', A: 'is tired', B: 'First I think', C: 'Quiet, please', D: 'It rains', E: 'Fifty', F: 'Stay in character', G: 'Deep.', note: 'It is cold', you: 'I am a sailor', council: 'council is asleep', '#5': 'the 5. time', '#6': '(6)', '#7': 'the 7. time', '#0': '(0)' };
    await P.ev(`(() => { const c = ${C}, t = c.eventTypes || c.event_types; window.__o41 = null; c.eventSource.on(t.GENERATE_AFTER_DATA, (d, dry) => { if (dry) window.__o41 = JSON.stringify((d.prompt || []).map(m => typeof m.content === 'string' ? m.content : '')); }); return 1; })()`);
    const really = async () => { await until(`!${M_}.busy`, 6000); await P.ev(`await (async () => { window.__o41 = null; const o = await import('/scripts/openai.js'); await o.promptManager.tryGenerate(); })(); 1`); const all = JSON.parse(await P.ev('window.__o41') || '[]').join('\n'); return Object.entries(KNOWN).map(([k, t]) => [k, all.indexOf(t)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]); };
    const key = async (k, alt) => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k, modifiers: alt ? 1 : 0, windowsVirtualKeyCode: { Escape: 27, Enter: 13, ArrowDown: 40, ArrowUp: 38, z: 90 }[k] }); };
    const undo = async () => { await P.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 }); await sleep(500); };
    const numbers = () => P.ev(`(async () => JSON.stringify((await import('/scripts/openai.js')).oai_settings.prompts.filter(p => /^[A-G]$|^s41/.test(p.identifier)).map(p => [p.identifier, p.injection_position, p.injection_depth ?? 4, p.injection_order ?? 100])))()`.replace(/^/, 'await '));
    const piece = id => `[...${E}.querySelectorAll('.sent .snt-p')].find(n => n.dataset.id === '${id}')`, part = text => `[...${E}.querySelectorAll('.sent .snt-p')].find(n => n.textContent.includes(${J('X')}.replace('X', ${J(text)})))`;
    // Drags a piece to just above or below another one, step by step, as a hand does
    const drag = async (from, to, below, { drop = true, look } = {}) => {
        await until(`!${M_}.busy`, 6000); await P.ev(`${from}.scrollIntoView({ block: 'center' }); 1`); await sleep(80);
        const a = JSON.parse(await P.ev(`(r => JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]))(${from}.querySelector('.grip').getBoundingClientRect())`)); await mouse('mouseMoved', ...a); await mouse('mousePressed', ...a, { button: 'left', buttons: 1, clickCount: 1 });
        await mouse('mouseMoved', a[0] + 3, a[1] + 8, { button: 'left', buttons: 1 }); let b;
        for (let i = 0; i < 160; i++) { // (near the edge the page goes on by itself)
            b = JSON.parse(await P.ev(`(() => { const r = ${to}.getBoundingClientRect(), s = ${E}.querySelector('.sent').getBoundingClientRect(), y = ${below ? 'r.bottom - 3' : 'r.top + 3'}; return JSON.stringify([r.left + 40, Math.max(s.top + 10, Math.min(s.bottom - 10, y)), y > s.top + 38 && y < s.bottom - 38]); })()`)); await mouse('mouseMoved', b[0], b[1], { button: 'left', buttons: 1 }); if (b[2]) break; await sleep(40);
        }
        await mouse('mouseMoved', b[0], b[1] + 1, { button: 'left', buttons: 1 }); await mouse('mouseMoved', b[0], b[1], { button: 'left', buttons: 1 }); const seen = look ? await P.ev(look) : null;
        if (!drop) { await key('Escape'); } await mouse('mouseReleased', b[0], b[1], { button: 'left', clickCount: 1 }); await sleep(120); return seen;
    };

    await P.ev(`await ${K}.parts.prompteditor.open({ id: 'A' }); 'ok'`); await until(`!!${E}?.querySelector('.row[data-id="A"]')`, 15000); await P.ev(`await ${K}.parts.prompteditor.setView('sent'); 'ok'`); await until(`!!${E}?.querySelector('.sent .snt-p[data-from]')`, 15000); await sleep(500);
    const first = await really(), had = await numbers(); console.log('  before:', first.join(' '));
    check('before: as SillyTavern sorts it', J(first.filter(x => 'ABCDEF'.includes(x))) === J(['E', 'B', 'C', 'A', 'D', 'F']), J(first));
    const ours = () => P.ev(`JSON.stringify(${K}.sent.now().messages.flatMap(m => m.parts.map(p => p.piece.id)))`).then(JSON.parse);
    check('our view says the same', J((await ours()).filter(x => /^[A-G]$/.test(x))) === J(first.filter(x => /^[A-G]$/.test(x))));

    // ---- It says where the list is another ----
    const note = `[...${E}.querySelectorAll('.sent .snt-note.ask')]`;
    check('one line says that it differs from the list, and why', await P.ev(`${note}.length === 1 && /sorts by who says it/.test(${note}[0].textContent) && ${note}[0].querySelector('button').textContent === 'Send in my order'`), await P.ev(`${note}.map(n => n.textContent).join(' | ')`));
    const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`;
    check('a small sign at these prompts in the list, at no other', J(await P.ev(`JSON.stringify([...${PL}.querySelectorAll('.odd')].map(n => n.closest('.row').dataset.id).sort())`).then(JSON.parse)) === J(['A', 'B', 'C', 'D', 'E']), await P.ev(`JSON.stringify([...${PL}.querySelectorAll('.odd')].map(n => n.closest('.row').dataset.id))`));
    // (a prompt that sends no text has no place)
    const said = () => P.ev(`JSON.stringify([...${PL}.querySelectorAll('.odd')].map(n => n.closest('.row').dataset.id))`), text = async v => { await P.ev(`await (async () => { const o = await import('/scripts/openai.js'); const p = o.oai_settings.prompts.find(p => p.identifier === 'E'); p.content = ${J('V')}.replace('V', ${J('X')}.replace('X', '${'$'}{v}')); o.promptManager.render(true); })(); 1`.replace('${v}', v)); await sleep(1100); };
    await text('{{setvar::o41::1}}'); check('a prompt that only sets a variable has no sign', !JSON.parse(await said()).includes('E') && JSON.parse(await said()).includes('A'), await said()); await text('Fifty.'); check('with a text again: it has', JSON.parse(await said()).includes('E'), await said());
    check('nothing was changed by looking', await numbers() === had); await P.ev(`${note}[0].scrollIntoView({ block: 'center' }); 1`); await sleep(150); await shot('1-differs');
    await P.ev(`${note}[0].querySelector('button').focus(); ${note}[0].querySelector('button').click(); 1`); await sleep(300); const mine = await really();
    check('"Send in my order": as in the list', J(mine.filter(x => 'ABCDE'.includes(x))) === J(['A', 'B', 'C', 'D', 'E']), J(mine)); await until(`!${note}.length`, 4000);
    check('then nothing is said any more', await P.ev(`${note}.length === 0 && !${PL}.querySelector('.odd')`)); await undo();
    check('Undo: as it was', await numbers() === had && J(await really()) === J(first));

    // ---- Dragged ----
    const want = (l, id, to, below) => { const r = l.filter(x => x !== id), i = r.indexOf(to); r.splice(i + (below ? 1 : 0), 0, id); return r; };
    const tries = [['A', 'E', false, 'A', 'E'], ['A', 'F', true, 'A', 'F'], ['B', 'C', true, 'B', 'C'], ['s41-style', 'C', false, 'style', 'C'], ['F', 's41-me', true, 'F', 'me'], ['D', 'B', false, 'D', 'B']]; let line = await really(), bad = '';
    for (const [id, to, below, k, t] of tries) {
        await drag(piece(id), piece(to), below); await sleep(200); const now = await really(), w = want(line, k, t, below); if (J(now) !== J(w)) bad ||= J({ id, to, below, now, want: w, had: line }); line = now;
        const v = (await ours()).map(x => x.replace('s41-', '')).filter(x => x.length < 6), r = now.filter(x => v.includes(x)); if (J(v.filter(x => r.includes(x))) !== J(r)) bad ||= `view ${J({ id, v, r })}`;
    }
    check(`${tries.length} drags: SillyTavern sends exactly that order`, !bad, bad);
    for (const _ of tries) await undo(); check('Undo for each of them, back to the beginning', await numbers() === had && J(await really()) === J(first), J([had, await numbers()]));
    // past a message of the chat: another depth
    await drag(piece('C'), part('(6)'), false); await sleep(200); line = await really(); check('past messages of the chat', line.indexOf('C') === line.indexOf('#6') - 1, J(line)); await shot('2-moved'); await undo();

    // ---- What SillyTavern doesn't allow ----
    await P.ev(`(async () => { const o = (await import('/scripts/openai.js')).oai_settings.prompts; o.find(p => p.identifier === 'B').injection_depth = 3; $('#extension_floating_role').val(1).trigger('input'); $('#extension_floating_depth').val(1).trigger('input'); })(); 1`.replace(/^/, 'await ')); await P.ev(`await (async () => { const o = await import('/scripts/openai.js'); o.promptManager.render(true); })(); 1`); await sleep(900);
    const council = `[...${E}.querySelectorAll('.sent .snt-p')].find(n => n.textContent.includes('council is asleep'))`, before = await numbers();
    check('a note and a lorebook have no grip', await P.ev(`!${council}.querySelector('.grip') && !${part('It is cold')}.querySelector('.grip')`));
    const no = await drag(piece('B'), part('It is cold'), true, { look: `(n => n && n.classList.contains('no') ? n.textContent : 'nothing')(${E}.querySelector('.snt-drop'))` });
    console.log('  dragged between the two:', no); check('between those two: allowed only where the numbers can say it', await numbers() === before ? /stay together/.test(no) : (l => l.indexOf('B') === l.indexOf('note') + 1)(await really()), no);

    // ---- Keys ----
    await P.ev(`(async () => { const o = (await import('/scripts/openai.js')).oai_settings.prompts; o.find(p => p.identifier === 'B').injection_depth = 1; })(); 1`.replace(/^/, 'await ')); await P.ev(`await (async () => { const o = await import('/scripts/openai.js'); o.promptManager.render(true); })(); 1`); await sleep(900);
    await P.ev(`${piece('F')}.querySelector('.snt-go').focus(); 1`); line = await really(); for (let i = 0; i < 3; i++) await key('ArrowUp', true); await sleep(2200); const up = await really();
    check('Alt+↑ three times, fast: three places up', up.indexOf('F') < line.indexOf('F') && up.filter(x => x !== 'F').join() === line.filter(x => x !== 'F').join(), J([line, up])); check('the keyboard stays with it', await P.ev(`${E}.activeElement?.closest?.('.snt-p')?.dataset.id === 'F'`));
    const pos = await P.ev(`(() => { const l = ${K}.sent.now().messages.flatMap(m => m.parts.map(p => p.piece.id)); return l.length - l.indexOf('F'); })()`); console.log('  F is now the', pos, 'th from the end');
    await P.ev(`document.activeElement.blur?.(); 1`);

    // ---- An AI text at the very end ----
    await P.ev(`await (async () => { const o = (await import('/scripts/openai.js')); Object.assign(o.oai_settings.prompts.find(p => p.identifier === 'B'), { injection_depth: 0, injection_order: 900 }); o.promptManager.render(true); })(); 1`); await sleep(900);
    const ends = await P.ev(`${K}.sent.now().final.at(-1).role`); check('an AI text at the end is mentioned', ends !== 'assistant' || await P.ev(`/last word/.test(${E}.querySelector('.sent').textContent)`), ends);
    await key('Escape'); await sleep(300);

    // ---- Lorebooks ----
    const W2 = path.join(path.dirname(WORLD), 'S41 other.json'); fs.writeFileSync(W2, J({ entries: { 0: entry(0, 'The harbour', 'The harbour is full.', { position: 0, order: 15 }), 1: entry(1, 'The rope', 'The rope is wet.', { position: 0, order: 100 }), 2: entry(2, 'The gull', 'The gull is loud.', { position: 0, order: 100 }) } }));
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); await wi.updateWorldInfoList(); $('#world_info').val([...document.querySelectorAll('#world_info option')].filter(x => /^S41/.test(x.textContent)).map(x => x.value)).trigger('change'); })(); 1`); await sleep(400);
    const LO = `document.querySelector('[data-stdesk-part="lore"]')?.shadowRoot`, lore = async () => { await P.ev(`await (async () => { window.__o41 = null; const o = await import('/scripts/openai.js'); await o.promptManager.tryGenerate(); })(); 1`); const all = JSON.parse(await P.ev('window.__o41') || '[]').join('\n'); return Object.entries({ pier: 'pier is old', bell: 'bell rings', harbour: 'harbour is full', rope: 'rope is wet', gull: 'gull is loud' }).map(([k, t]) => [k, all.indexOf(t)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]).join(' '); };
    check('two lorebooks: SillyTavern mixes them by their numbers', /^bell harbour pier (rope gull|gull rope)$/.test(await lore()), await lore());
    await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); if (!document.querySelector('#WorldInfo').classList.contains('openDrawer')) document.querySelector('#WI-SP-button .drawer-toggle').click(); await new Promise(r => setTimeout(r, 500)); $('#world_editor_select').val(String(wi.world_names.indexOf('S41 lore'))).trigger('change'); })(); 1`); await until(`${LO}?.querySelectorAll('.list .e').length === 4`, 8000);
    await P.ev(`[...${LO}.querySelectorAll('.list .e')].find(n => n.textContent.includes('The pier')).click(); 1`); await until(`/after/.test(${LO}.querySelector('.stand span')?.textContent || '')`, 6000);
    const stands = await P.ev(`${LO}.querySelector('.stand span').textContent`); check('the entry says where it stands, across both', /after “The harbour”, before “The (rope|gull)”/.test(stands), stands); await shot('3-stands');
    await P.ev(`${LO}.querySelector('.stand .btn').click(); 1`); await until(`${LO}.querySelectorAll('.olist .o').length === 5`, 6000); const rows = () => P.ev(`JSON.stringify([...${LO}.querySelectorAll('.olist .o b')].map(n => n.textContent.replace('The ', '')))`).then(JSON.parse);
    check('all that go there, in the order they are sent', (await rows()).join(' ') === await lore(), J([await rows(), await lore()])); check('it says that some stand by chance', await P.ev(`/2 of these share a number/.test(${LO}.querySelector('.form').textContent)`)); await shot('4-arrange');
    // the gull above the bell, with the mouse
    const row = t => `[...${LO}.querySelectorAll('.olist .o')].find(n => n.textContent.includes('${t}'))`, xy = async (e, y) => JSON.parse(await P.ev(`(r => JSON.stringify([r.left + 12, ${y}]))(${e}.getBoundingClientRect())`));
    const pull = async (from, to, y) => { await P.ev(`${from}.scrollIntoView({ block: 'nearest' }); 1`); const a = await xy(from, 'r.top + r.height / 2'); await mouse('mouseMoved', ...a); await mouse('mousePressed', ...a, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseMoved', a[0], a[1] - 9, { button: 'left', buttons: 1 }); const b = await xy(to, y); await mouse('mouseMoved', ...b, { button: 'left', buttons: 1 }); await mouse('mouseReleased', ...b, { button: 'left', clickCount: 1 }); await sleep(700); };
    await pull(row('The gull'), row('The bell'), 'r.top + 3'); check('dragged to the top: sent first', (await lore()).startsWith('gull bell') && (await rows()).join(' ') === await lore(), J([await rows(), await lore()]));
    const disk = n => JSON.parse(fs.readFileSync(path.join(path.dirname(WORLD), n), 'utf8')).entries; check('written into the lorebook it belongs to', disk('S41 other.json')[2].order < 10 && disk('S41 other.json')[1].order === 100, J([disk('S41 other.json')[2].order]));
    await P.ev(`${row('The pier')}.focus(); 1`); await key('ArrowUp', true); await sleep(700); check('Alt+↑: one up', (await rows()).join(' ') === await lore() && /pier harbour/.test(await lore()), await lore()); check('the keyboard stays there', await P.ev(`${LO}.activeElement?.textContent.includes('The pier')`));
    await P.ev(`[...${LO}.querySelectorAll('.said button')].at(-1).click(); 1`); await sleep(700); check('Undo there', /harbour pier/.test(await lore()), await lore());
    await P.ev(`const e = document.querySelector('#world_editor_select'); $(e).val(String((await import('/scripts/world-info.js')).world_names.indexOf('S41 other'))).trigger('change'); 1`); await until(`${LO}?.querySelectorAll('.list .e').length === 3`, 8000); await sleep(1200); check('nothing of it is left unsaved', disk('S41 lore.json')[0].order === 20, J(disk('S41 lore.json')[0].order));
    fs.rmSync(W2, { force: true });

} catch (e) { check('no error', false, String(e.stack || e).slice(0, 900)); } finally {
    try { if (P && made.length) await removePeople(P, made); } catch (e) { console.log('(cleaning up)', String(e.message).slice(0, 200)); }
    await a?.quit().catch(() => {}); await M.close(); plain(); keep(); fs.rmSync(WORLD, { force: true });
}
finish();
