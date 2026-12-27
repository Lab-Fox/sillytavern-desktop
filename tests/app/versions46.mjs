// Batch 46 app test: A card with two versions (Card Tracker + Batch 45 bridge).
// Uses a local mock Chub server on 127.0.0.1 — ZERO requests to api.chub.ai.
//   node tests/app/versions46.mjs [--shots <folder>]
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE); // (settings and chats as they were: other suites run on this copy)

const require = createRequire(import.meta.url);
const pngReader = require('../../addons/card-tracker/png.cjs');

const at = process.argv.indexOf('--shots');
const SHOTS = at > 0 ? process.argv[at + 1] : '';

const NAME = 'versions46-app';
const DATA = path.join(RUNS, NAME);
const ID = 'card-tracker';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/card-tracker');
const CHARS_DIR = path.join(CLONE, 'data', 'default-user', 'characters');

const MATCHED_FILE = 'v46_matched.png';
const UNKNOWN_FILE = 'v46_unknown.png';
const OLDER_FILE = 'v46_older.png';
const CREATED = [MATCHED_FILE, UNKNOWN_FILE, OLDER_FILE];

for (const f of CREATED) {
    if (fs.existsSync(path.join(CHARS_DIR, f))) {
        throw new Error(`Refusing to overwrite existing test card in ST_CLONE: ${f}`);
    }
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
}
function makeCardPng(cardObj, rgb = [70, 110, 170]) {
    const w = 64, h = 64;
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) {
        const rs = y * (w * 4 + 1);
        for (let x = 0; x < w; x++) {
            const p = rs + 1 + x * 4;
            raw[p] = rgb[0]; raw[p + 1] = rgb[1]; raw[p + 2] = rgb[2]; raw[p + 3] = 255;
        }
    }
    const b64 = Buffer.from(JSON.stringify(cardObj), 'utf8').toString('base64');
    const textData = Buffer.concat([Buffer.from('chara\0', 'latin1'), Buffer.from(b64, 'latin1')]);
    return Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('tEXt', textData), makeChunk('IEND', Buffer.alloc(0))]);
}
const readCard = f => pngReader.extractCardFields(pngReader.readCardFromPngFile(path.join(CHARS_DIR, f)).card);

function copyAddon() {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dest = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(ADDON_SRC, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(ADDON_SRC, d.name), path.join(dest, d.name));
    }
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: { [ID]: true },
    }));
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const r = await Promise.resolve().then(fn).catch(() => false);
        if (r) return r;
        await sleep(150);
    }
    return false;
};

const matchedNode = {
    fullPath: 'v46maker/matched',
    lastActivityAt: '2026-01-01T00:00:00Z',
    topics: ['fantasy'],
    definition: {
        name: 'V46 Matched',
        personality: 'Harbour keeper v1.',
        tavern_personality: 'Calm',
        scenario: 'Quiet pier v1.',
        first_message: '*She opens the door.* "Welcome."',
        example_dialogs: '',
        description: 'Notes v1.',
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: ['*Alt one.* "Hi."'],
        extensions: {},
    },
};
const unknownNode = {
    fullPath: 'v46maker/unknown',
    lastActivityAt: '2026-03-01T00:00:00Z', // newer than create_date
    topics: ['sci-fi'],
    definition: {
        name: 'V46 Unknown',
        personality: 'Pilot v2 from Chub.',
        tavern_personality: 'Bold',
        scenario: 'Orbital dock.',
        first_message: '*She waves from the cockpit.* "Board now."',
        example_dialogs: '',
        description: 'Notes.',
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: [],
        extensions: {},
    },
};
const olderNode = {
    fullPath: 'v46maker/older',
    lastActivityAt: '2025-09-01T00:00:00Z', // older than create_date -> auto-baseline
    topics: ['slice'],
    definition: {
        name: 'V46 Older',
        personality: 'Original creator text.',
        tavern_personality: 'Kind',
        scenario: 'Bakery.',
        first_message: 'Fresh bread!',
        example_dialogs: '',
        description: 'Notes.',
        system_prompt: '',
        post_history_instructions: '',
        alternate_greetings: [],
        extensions: {},
    },
};

const server = http.createServer((req, res) => {
    const u = req.url || '';
    const base = `http://127.0.0.1:${server.address().port}`;
    const sendNode = n => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ node: { ...n, avatar_url: `${base}/av.png`, max_res_url: `${base}/av.png` } }));
    };
    if (u.includes('v46maker/matched')) return sendNode(matchedNode);
    if (u.includes('v46maker/unknown')) return sendNode(unknownNode);
    if (u.includes('v46maker/older')) return sendNode(olderNode);
    res.setHeader('content-type', 'image/png');
    res.end(makeCardPng({ data: { name: 'av' } }));
});

const writeCard = (file, createDate, fullPath, data) => {
    fs.writeFileSync(path.join(CHARS_DIR, file), makeCardPng({
        spec: 'chara_card_v2',
        create_date: createDate,
        data: { ...data, extensions: { chub: { full_path: fullPath } } },
    }));
};

let a, P, SP;
try {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    process.env.ST_CARD_TRACKER_MOCK_BASE = `http://127.0.0.1:${server.address().port}`;

    writeCard(MATCHED_FILE, '2026-01-10T00:00:00Z', 'v46maker/matched', {
        name: 'V46 Matched', description: 'Harbour keeper v1.', personality: 'Calm',
        scenario: 'Quiet pier v1.', first_mes: '*She opens the door.* "Welcome."',
        mes_example: '', creator_notes: 'Notes v1.', system_prompt: '', post_history_instructions: '',
        alternate_greetings: ['*Alt one.* "Hi."'], tags: ['fantasy'],
    });
    writeCard(UNKNOWN_FILE, '2026-01-10T00:00:00Z', 'v46maker/unknown', {
        name: 'V46 Unknown', description: 'My local pilot text.', personality: 'Bold',
        scenario: 'Orbital dock.', first_mes: '*She waves from the cockpit.* "Board now."',
        mes_example: '', creator_notes: 'Notes.', system_prompt: '', post_history_instructions: '',
        alternate_greetings: [], tags: ['sci-fi'],
    });
    writeCard(OLDER_FILE, '2026-01-10T00:00:00Z', 'v46maker/older', {
        name: 'V46 Older', description: 'My own edited bakery text.', personality: 'Kind',
        scenario: 'Bakery.', first_mes: 'Fresh bread!',
        mes_example: '', creator_notes: 'Notes.', system_prompt: '', post_history_instructions: '',
        alternate_greetings: [], tags: ['slice'],
    });

    copyAddon();
    a = await launch({ name: NAME, keep: true, settings: {} });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.__stCardTracker && !!window.__stDesktopPageKit?.parts?.plus && SillyTavern.getContext().characters.length > 0 && !document.querySelector('.splash-screen')`), 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

    // Open Card Tracker side panel
    const bar = await a.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    SP = await a.page(`${ID}/panel.html`, 60);
    await until(() => SP.ev(`document.readyState === 'complete' && !!document.getElementById('cardList') && !!window.desktopPanel`), 20000);
    const panelCall = (ch, args) => SP.ev(`await window.desktopPanel.invoke(${JSON.stringify(ch)}, ${JSON.stringify(args)})`);
    const shot = async name => {
        if (!SHOTS) return;
        fs.mkdirSync(SHOTS, { recursive: true });
        const { result } = await SP.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
    };

    await panelCall('init');

    // 1. Matched card -> auto-establishes original & Yours | Creator's original switch
    let res = await panelCall('check-one', { avatar: MATCHED_FILE });
    check('Matched card auto-establishes original version', res?.card?.versions?.hasOriginal === true && res.card.versions.baseSource === 'matched', JSON.stringify(res?.card?.versions));

    // 2. Older remote date card -> auto-establishes original without flagging user edit as update
    res = await panelCall('check-one', { avatar: OLDER_FILE });
    check('Older Chub date card auto-establishes original & keeps user edit', res?.card?.versions?.hasOriginal === true && res.card.versions.baseSource === 'inferred-date' && res.card.check.hasUpdates === false, JSON.stringify({ v: res?.card?.versions, u: res?.card?.check?.hasUpdates }));

    // 3. Unknown original card (creator newer than create_date) -> asks part by part once
    res = await panelCall('check-one', { avatar: UNKNOWN_FILE });
    const unkField = res?.card?.diff?.changedFields?.find(f => f.key === 'description');
    check('Existing card with unknown original asks part by part once', res?.card?.versions?.firstUnknownOriginal === true && unkField?.status === 'ask', JSON.stringify({ v: res?.card?.versions, st: unkField?.status }));

    // 4. Edit matched card description directly + clean up first_mes via Batch 45 bridge (46.4)
    await P.ev(`await (async () => {
        const ctx = SillyTavern.getContext();
        const chid = ctx.characters.findIndex(c => c.avatar === ${JSON.stringify(MATCHED_FILE)});
        await ctx.selectCharacterById(chid, { switchMenu: true });
        await new Promise(r => setTimeout(r, 400));
        localStorage.setItem('stdesk-greetings.style', JSON.stringify({ stars: 'strip', quotes: true, bold: false, repair: false, extra: '' }));
        document.querySelector('#description_textarea').value = 'My custom harbour keeper.';
        const st = await import('/script.js');
        await st.createOrEditCharacter();
        await window.__stDesktopPageKit.parts.plus.greetings().applyMyStyle(-1);
        return 'ok';
    })()`);
    await sleep(700);
    const localAfterEdit = readCard(MATCHED_FILE);
    check('Batch 45 My style cleaned matched card first_mes', localAfterEdit.first_mes === 'She opens the door. Welcome.', localAfterEdit.first_mes);

    // 5. Creator releases v2 updating scenario (only-creator), first_mes (conflict with Batch 45!), personality (conflict!)
    matchedNode.lastActivityAt = '2026-02-01T00:00:00Z';
    matchedNode.definition.scenario = 'Stormy lighthouse at dawn.';
    matchedNode.definition.first_message = '*She raises a brighter lantern.* "Welcome aboard!"';
    matchedNode.definition.tavern_personality = 'Strict';

    // Also modify personality locally so it conflicts too
    await P.ev(`await (async () => {
        const ctx = SillyTavern.getContext();
        const chid = ctx.characters.findIndex(c => c.avatar === ${JSON.stringify(MATCHED_FILE)});
        document.querySelector('#personality_textarea').value = 'Playful';
        const st = await import('/script.js');
        await st.createOrEditCharacter();
        return 'ok';
    })()`);
    await sleep(400);

    // Re-check in panel UI
    await panelCall('init');
    res = await panelCall('check-one', { avatar: MATCHED_FILE });
    const byKey = new Map((res?.card?.diff?.changedFields || []).map(f => [f.key, f]));
    check('v2 detects only-creator, conflict (incl. Batch 45 cleaned greeting), and only-yours',
        byKey.get('scenario')?.status === 'only-creator' &&
        byKey.get('first_mes')?.status === 'conflict' &&
        byKey.get('first_mes')?.ownEditBy === 'greetings-cleanup' &&
        byKey.get('personality')?.status === 'conflict' &&
        byKey.get('description')?.status === 'only-yours',
        JSON.stringify([...byKey.entries()].map(([k, v]) => [k, v.status, v.ownEditBy]))
    );

    // Trigger real UI Scan + Check so panel.js state updates just like a real user click
    await SP.ev(`document.getElementById('btnScan').click(); 'ok'`);
    await sleep(400);
    await SP.ev(`document.getElementById('tabTracked').click(); 'ok'`);
    await until(() => SP.ev(`!!document.querySelector('.card-row[data-avatar="${MATCHED_FILE}"]')`), 8000);
    await SP.ev(`[...document.querySelectorAll('.card-row[data-avatar="${MATCHED_FILE}"] button')].find(b => b.textContent.trim() === 'Check')?.click(); 'ok'`);
    await until(() => SP.ev(`!!document.querySelector('.card-row[data-avatar="${MATCHED_FILE}"] .diff-panel')`), 8000);
    await sleep(200);
    const hasSwitch = await SP.ev(`!!document.querySelector('.card-row[data-avatar="${MATCHED_FILE}"] .ver-switch button[data-version="original"]')`);
    check('Card Tracker panel renders Yours / Creator\'s original switch', hasSwitch);
    await shot('card-versions-switch');

    // Click Compare on first_mes and screenshot
    await SP.ev(`[...document.querySelectorAll('.card-row[data-avatar="${MATCHED_FILE}"] .diff-field')].find(d => d.textContent.includes('First Message'))?.querySelector('.choice-bar button:not(.choice-btn)')?.click(); 'ok'`);
    await sleep(200);
    const cmpCols = await SP.ev(`document.querySelectorAll('.card-row[data-avatar="${MATCHED_FILE}"] .cmp-col').length`);
    check('Compare opens 3-way side-by-side columns (Original before / Yours / Creator\'s new)', cmpCols === 3, String(cmpCols));
    await shot('card-versions-compare');

    // Choose Take theirs on personality, keep mine on first_mes, apply!
    await SP.ev(`[...document.querySelectorAll('.card-row[data-avatar="${MATCHED_FILE}"] .diff-field')].find(d => d.textContent.includes('Personality'))?.querySelector('button[data-choice="take"]')?.click(); 'ok'`);
    await sleep(100);
    await SP.ev(`document.querySelector('.card-row[data-avatar="${MATCHED_FILE}"] .btn-apply')?.click(); 'ok'`);
    await until(() => {
        const c = readCard(MATCHED_FILE);
        return c.scenario === 'Stormy lighthouse at dawn.' && c.personality === 'Strict';
    }, 8000);
    const afterMerge = readCard(MATCHED_FILE);
    check('Merge takes scenario + personality, keeps cleaned first_mes + user description',
        afterMerge.scenario === 'Stormy lighthouse at dawn.' &&
        afterMerge.personality === 'Strict' &&
        afterMerge.first_mes === 'She opens the door. Welcome.' &&
        afterMerge.description === 'My custom harbour keeper.',
        JSON.stringify({ sc: afterMerge.scenario, pe: afterMerge.personality, fm: afterMerge.first_mes, de: afterMerge.description })
    );

    // 6. Switch to Creator's original -> card becomes exact Chub v2!
    const toOrig = await panelCall('switch-version', { avatar: MATCHED_FILE, target: 'original' });
    const origCard = readCard(MATCHED_FILE);
    check("Switch to Creator's original puts Chub v2 into the live card",
        toOrig?.ok === true &&
        origCard.description === 'Harbour keeper v1.' &&
        origCard.first_mes === '*She raises a brighter lantern.* "Welcome aboard!"',
        JSON.stringify({ ok: toOrig?.ok, de: origCard.description, fm: origCard.first_mes })
    );

    // 7. Switch back to Yours -> restores exact user edits!
    const toYours = await panelCall('switch-version', { avatar: MATCHED_FILE, target: 'yours' });
    const backCard = readCard(MATCHED_FILE);
    check("Switch back to Yours restores user's exact edits",
        toYours?.ok === true &&
        backCard.description === 'My custom harbour keeper.' &&
        backCard.first_mes === 'She opens the door. Welcome.' &&
        backCard.scenario === 'Stormy lighthouse at dawn.' &&
        backCard.personality === 'Strict',
        JSON.stringify({ ok: toYours?.ok, de: backCard.description, fm: backCard.first_mes })
    );

    // 8. Undo snapshot restores card AND version state
    const snaps = (await panelCall('init'))?.snapshots || [];
    const snap = snaps.find(s => s.avatar === MATCHED_FILE);
    const undone = await panelCall('undo-snapshot', { snapshotId: snap?.id, force: true });
    const undoneCard = readCard(MATCHED_FILE);
    check('Undo restores card back before merge', undone?.ok === true && undoneCard.scenario === 'Quiet pier v1.' && undoneCard.personality === 'Playful', JSON.stringify({ ok: undone?.ok, sc: undoneCard.scenario, pe: undoneCard.personality }));
} catch (e) {
    check('no error', false, String(e.stack || e).slice(0, 900));
} finally {
    await a?.quit().catch(() => {});
    server.close();
    for (const f of CREATED) {
        try { fs.rmSync(path.join(CHARS_DIR, f), { force: true }); } catch {}
    }
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {}
}
keep();
finish();
