import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as pc from '../../shared/presetcard.js';
import * as pluspresets from '../../pluspresets.js';

// Minimal valid 1x1 transparent PNG (67 bytes).
const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_BYTES = new Uint8Array(Buffer.from(TINY_PNG_B64, 'base64'));
const TINY_PNG_DATAURL = `data:image/png;base64,${TINY_PNG_B64}`;

test('PNG tEXt preset card round-trip with Unicode, emoji, and overwrite deduplication', () => {
    assert.equal(pc.isPngBytes(TINY_PNG_BYTES), true);
    assert.equal(pc.isPngBytes(new Uint8Array([1, 2, 3, 4])), false);
    const plain = pc.decodePresetPng(TINY_PNG_BYTES);
    assert.equal(plain.ok, false);
    assert.equal(plain.hasChunk, false);

    const payload = {
        temperature: 0.9,
        openai_max_context: 16384,
        prompts: [{ identifier: 'main', name: 'Main ✨ 日本語', content: 'Hello {{char}} — “quoted”' }],
        extensions: {
            [pc.EXT_KEY]: { v: 1, kind: 'openai', name: 'Fox RP Card', iconFromImage: true },
        },
    };
    const encoded = pc.encodePresetPng(TINY_PNG_BYTES, payload);
    assert.equal(pc.isPngBytes(encoded), true);
    assert.ok(encoded.length > TINY_PNG_BYTES.length);

    const decoded = pc.decodePresetPng(encoded);
    assert.equal(decoded.ok, true);
    assert.equal(decoded.hasChunk, true);
    assert.deepEqual(decoded.data, payload);

    // Re-encoding replaces the old stpreset chunk cleanly instead of duplicating it.
    const encoded2 = pc.encodePresetPng(encoded, { temperature: 0.7 });
    const decoded2 = pc.decodePresetPng(encoded2);
    assert.equal(decoded2.ok, true);
    assert.deepEqual(decoded2.data, { temperature: 0.7 });
    assert.ok(encoded2.length < encoded.length);
});

test('buildExportPackage & stripDesktopExtras keep pure vanilla JSON and selective checkboxes accurate', () => {
    const sample = {
        temperature: 1.0,
        top_p: 0.95,
        openai_max_context: 8192,
        reverse_proxy: 'https://secret.example/v1',
        proxy_password: 'secret-password',
        prompts: [{ identifier: 'main', name: 'Main', content: 'System' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    };

    // Pure vanilla export (no extras ticked) adds zero extensions key and strips sensitive proxy fields by default.
    const vanilla = pc.buildExportPackage({
        name: 'Pure',
        kind: 'openai',
        presetData: sample,
        iconDataUrl: TINY_PNG_DATAURL,
        meta: { note: 'Secret', star: true, folderName: 'RP' },
        include: { settings: true, prompts: true, icon: false, meta: false, sections: false, studio: false },
        format: 'json',
    });
    assert.equal(vanilla.hasExtras, false);
    assert.equal(vanilla.isVanillaCompatible, true);
    assert.equal('extensions' in vanilla.data, false);
    assert.equal('reverse_proxy' in vanilla.data, false);
    assert.equal('proxy_password' in vanilla.data, false);
    assert.equal(vanilla.data.temperature, 1.0);
    assert.equal(vanilla.data.prompts.length, 1);

    // Full JSON export with extras embeds inert extensions.st_desktop_preset and strips cleanly on import.
    const full = pc.buildExportPackage({
        name: 'Rich RP',
        kind: 'openai',
        presetData: sample,
        iconDataUrl: TINY_PNG_DATAURL,
        meta: { note: 'Great for dialogue', star: true, folderName: 'Favorites', folderColor: '#61afef' },
        sections: [{ id: 's1', name: 'Core', color: '#2a84c2', collapsed: false, promptIds: ['main'] }],
        studio: { positions: { main: { x: 100, y: 120 } }, frames: [], reroutes: [] },
        include: { settings: true, prompts: true, icon: true, meta: true, sections: true, studio: true },
        format: 'json',
    });
    assert.equal(full.hasExtras, true);
    assert.equal(full.data.temperature, 1.0);
    assert.equal(full.data.prompts.length, 1);
    assert.equal(full.data.extensions[pc.EXT_KEY].icon, TINY_PNG_DATAURL);

    const inspected = pc.inspectImportPackage(full.data, { filename: 'Rich RP.json', sourceFormat: 'json' });
    assert.equal(inspected.ok, true);
    assert.equal(inspected.name, 'Rich RP');
    assert.equal(inspected.detectedKind, 'openai');
    assert.equal(inspected.hasSettings, true);
    assert.equal(inspected.hasPrompts, true);
    assert.equal(inspected.promptCount, 1);
    assert.equal(inspected.hasIcon, true);
    assert.equal(inspected.iconDataUrl, TINY_PNG_DATAURL);
    assert.equal(inspected.hasMeta, true);
    assert.equal(inspected.hasSections, true);
    assert.equal(inspected.sectionCount, 1);
    assert.equal(inspected.hasStudio, true);
    assert.equal(inspected.studioNodeCount, 1);
    assert.equal('extensions' in inspected.cleanPreset, false);

    // PNG export uses iconFromImage instead of duplicating base64 bytes inside the text chunk.
    const pngPkg = pc.buildExportPackage({
        name: 'Card',
        kind: 'openai',
        presetData: sample,
        iconDataUrl: TINY_PNG_DATAURL,
        include: { settings: true, prompts: true, icon: true, meta: false, sections: false, studio: false },
        format: 'png',
    });
    assert.equal(pngPkg.data.extensions[pc.EXT_KEY].iconFromImage, true);
    assert.equal('icon' in pngPkg.data.extensions[pc.EXT_KEY], false);

    const pngInspected = pc.inspectImportPackage(pngPkg.data, {
        filename: 'Card.png',
        sourceFormat: 'png',
        imageDataUrl: TINY_PNG_DATAURL,
    });
    assert.equal(pngInspected.ok, true);
    assert.equal(pngInspected.hasIcon, true);
    assert.equal(pngInspected.iconDataUrl, TINY_PNG_DATAURL);
});

test('mergePresetForImport supports selective settings-only, prompts-only, and extras-only imports', () => {
    const existing = {
        temperature: 0.5,
        top_p: 0.8,
        prompts: [{ identifier: 'old', name: 'Old', content: 'Old body' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'old', enabled: true }] }],
    };
    const incoming = {
        temperature: 1.2,
        top_p: 0.95,
        prompts: [{ identifier: 'new', name: 'New', content: 'New body' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'new', enabled: true }] }],
    };

    const settingsOnly = pc.mergePresetForImport({ existingPreset: existing, incomingClean: incoming, kind: 'openai', include: { settings: true, prompts: false } });
    assert.equal(settingsOnly.temperature, 1.2);
    assert.equal(settingsOnly.prompts[0].identifier, 'old');

    const promptsOnly = pc.mergePresetForImport({ existingPreset: existing, incomingClean: incoming, kind: 'openai', include: { settings: false, prompts: true } });
    assert.equal(promptsOnly.temperature, 0.5);
    assert.equal(promptsOnly.prompts[0].identifier, 'new');

    const extrasOnly = pc.mergePresetForImport({ existingPreset: existing, incomingClean: incoming, kind: 'openai', include: { settings: false, prompts: false } });
    assert.equal(extrasOnly, null);
});

test('pluspresets icon store saves, deduplicates, follows rename, and cleans up orphaned files', () => {
    const base = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'stdesk-icons-'));
    try {
        pluspresets.init({ userData: base });
        const folder = 'S:\\fake-st';

        // Rejects invalid/non-image payloads
        assert.ok(pluspresets.setIcon(folder, 'openai', 'A', 'data:text/plain;base64,aGVsbG8=').error);
        assert.ok(pluspresets.setIcon(folder, 'openai', 'A', 'data:image/png;base64,aGVsbG8=').error);

        const r1 = pluspresets.setIcon(folder, 'openai', 'Preset A', TINY_PNG_DATAURL);
        assert.ok(!r1.error);
        assert.ok(r1.icon && r1.icon.endsWith('.png'));
        const iconPath = path.join(pluspresets.iconsDir(), r1.icon);
        assert.equal(fs.existsSync(iconPath), true);

        // Deduplicates identical icon on second preset
        const r2 = pluspresets.setIcon(folder, 'openai', 'Preset B', TINY_PNG_DATAURL);
        assert.equal(r2.icon, r1.icon);

        // getIcons & getIcon return data URLs
        const all = pluspresets.getIcons(folder, 'openai');
        assert.equal(all.icons['Preset A'], TINY_PNG_DATAURL);
        assert.equal(all.icons['Preset B'], TINY_PNG_DATAURL);
        assert.equal(pluspresets.getIcon(folder, 'openai', 'Preset A').dataUrl, TINY_PNG_DATAURL);

        // Rename preserves icon
        pluspresets.rename(folder, 'openai', 'Preset A', 'Preset A Renamed');
        assert.equal(pluspresets.getIcon(folder, 'openai', 'Preset A Renamed').dataUrl, TINY_PNG_DATAURL);
        assert.equal(pluspresets.getIcon(folder, 'openai', 'Preset A').dataUrl, null);

        // Clearing one still keeps shared file while Preset B uses it
        pluspresets.clearIcon(folder, 'openai', 'Preset A Renamed');
        assert.equal(fs.existsSync(iconPath), true);

        // Clearing last user deletes orphaned file from disk
        pluspresets.clearIcon(folder, 'openai', 'Preset B');
        assert.equal(fs.existsSync(iconPath), false);
    } finally {
        fs.rmSync(base, { recursive: true, force: true });
    }
});

test('presetcard respects iconFromImage:false and pluspresets.rename cleans up overwritten orphan icon', () => {
    const pkg = pc.buildExportPackage({
        name: 'NoIconCard',
        kind: 'openai',
        presetData: { temperature: 0.7, prompts: [] },
        iconDataUrl: TINY_PNG_DATAURL,
        include: { settings: true, prompts: true, meta: true, icon: false },
        format: 'png',
    });
    const pngBytes = pc.encodePresetPng(TINY_PNG_BYTES, pkg.data);
    const decoded = pc.decodePresetPng(pngBytes);
    assert.equal(decoded.ok, true);
    const inspected = pc.inspectImportPackage(decoded.data, {
        filename: 'NoIconCard.png',
        sourceFormat: 'png',
        imageDataUrl: TINY_PNG_DATAURL,
    });
    assert.equal(inspected.hasIcon, false);
    assert.equal(inspected.iconDataUrl, null);

    const base = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'stdesk-icons-ren-'));
    try {
        pluspresets.init({ userData: base });
        const folder = 'S:\\fake-st';
        const imgB = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
        const rA = pluspresets.setIcon(folder, 'openai', 'Src', TINY_PNG_DATAURL);
        const rB = pluspresets.setIcon(folder, 'openai', 'Dst', imgB);
        assert.notEqual(rA.icon, rB.icon);
        const pathB = path.join(pluspresets.iconsDir(), rB.icon);
        assert.equal(fs.existsSync(pathB), true);
        pluspresets.rename(folder, 'openai', 'Src', 'Dst');
        assert.equal(fs.existsSync(pathB), false);
    } finally {
        fs.rmSync(base, { recursive: true, force: true });
    }
});

test('regexes come and stay with the prompts, not with the settings', () => {
    const P = (text, rx, more = {}) => ({ temperature: 1, prompts: [{ identifier: 'a', content: text }], prompt_order: [], extensions: { regex_scripts: [{ id: rx }], ...more } });
    const old = P('old', 'old', { other: 1, st_desktop_regex: { links: { old: ['a'] } } }), now = P('new', 'new', { other: 2 });
    const go = include => pc.mergePresetForImport({ existingPreset: old, incomingClean: now, kind: 'openai', include });
    const prompts = go({ settings: false, prompts: true }), settings = go({ settings: true, prompts: false });
    assert.deepEqual([prompts.prompts[0].content, prompts.extensions], ['new', { other: 1, regex_scripts: [{ id: 'new' }] }]);
    assert.deepEqual([settings.prompts[0].content, settings.extensions], ['old', { other: 2, regex_scripts: [{ id: 'old' }], st_desktop_regex: { links: { old: ['a'] } } }]);
    assert.deepEqual(go({ settings: true, prompts: true }).extensions, now.extensions);
    // a version without any: the old ones don't stay behind
    assert.equal('extensions' in pc.mergePresetForImport({ existingPreset: P('old', 'old'), incomingClean: { prompts: [] }, kind: 'openai', include: { settings: false, prompts: true } }), false);
});

test('versions and regexes go with the prompts, out and in; other versions only when wanted', () => {
    const V = 'st_desktop_versions', prompts = [{ identifier: 'a', name: 'A', content: 'shown', system_prompt: false, marker: false }], ver = (id, more = {}) => ({ [id]: { on: 'x', list: [{ id: 'x', name: 'X', regexes: ['rx'] }, { id: 'y', name: 'Y', regexes: ['ry'], body: { content: 'draft' } }] }, ...more });
    const re = (id, disabled) => ({ id, scriptName: id, findRegex: '/<m>/g', replaceString: id, placement: [2], disabled, markdownOnly: true }), p = { temperature: 1, prompts, prompt_order: [], extensions: { other: 1, regex_scripts: [re('rx', false), re('ry', true)], st_desktop_regex: { links: { rx: ['a'], ry: ['a'] } }, [V]: ver('a', ver('gone')) } };
    const out = include => pc.buildExportPackage({ name: 'P', kind: 'openai', presetData: p, include: { icon: false, meta: false, sections: false, studio: false, ...include } }).data;
    assert.deepEqual(Object.keys(out({}).extensions[V]), ['a']); assert.equal(JSON.stringify(out({ versions: false })).includes('draft'), false); assert.deepEqual(out({ versions: false }).extensions.regex_scripts.map(r => r.id), ['rx']); assert.equal(JSON.stringify(p.extensions[V]).includes('gone'), true);
    assert.deepEqual(Object.keys(out({ settings: false }).extensions).sort(), ['regex_scripts', 'st_desktop_regex', V]); assert.deepEqual(out({ prompts: false }).extensions, { other: 1 });
    // coming in: settings only leaves those that are there, prompts only brings the new ones
    const old = { ...p, extensions: { ...p.extensions, other: 2 } }, now = { temperature: 2, prompts: [{ identifier: 'b', content: 'B' }], prompt_order: [], extensions: { other: 3, [V]: ver('b') } }, go = include => pc.mergePresetForImport({ existingPreset: old, incomingClean: now, kind: 'openai', include });
    assert.deepEqual(go({ settings: true, prompts: false }).extensions[V], old.extensions[V]); assert.deepEqual(go({ settings: false, prompts: true }).extensions, { other: 2, [V]: ver('b') });
});

test('a file with prompts only, imported as a new preset: its versions and regexes are there; with settings only they are not', () => {
    const ext = { other: 1, regex_scripts: [{ id: 'r' }], st_desktop_regex: { links: { r: ['a'] } }, st_desktop_versions: { a: { on: 'x', list: [] } } }, file = { temperature: 1, prompts: [{ identifier: 'a', content: 'A' }], prompt_order: [], extensions: ext }, go = include => pc.mergePresetForImport({ existingPreset: null, incomingClean: file, kind: 'openai', include });
    assert.deepEqual(Object.keys(go({ settings: false, prompts: true }).extensions).sort(), ['regex_scripts', 'st_desktop_regex', 'st_desktop_versions']); assert.deepEqual(go({ settings: true, prompts: false }).extensions, { other: 1 });
});
