// guide/map.json: the map of SillyTavern controls the ask mode explains.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const map = JSON.parse(fs.readFileSync(path.join(APP, 'guide', 'map.json'), 'utf8'));

test('map has page and bar entries, about 300 or more, no duplicate ids', () => {
    assert.ok(Array.isArray(map.page) && Array.isArray(map.bar));
    assert.ok(map.page.length >= 300, `page entries: ${map.page.length}`);
    assert.ok(map.bar.length >= 10, `bar entries: ${map.bar.length}`);
    const ids = new Set();
    for (const e of [...map.page, ...map.bar]) {
        assert.match(e.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, e.id);
        assert.equal(ids.has(e.id), false, `duplicate id ${e.id}`);
        ids.add(e.id);
    }
    assert.ok(ids.size >= 300);
});

test('every entry has valid selectors, name, text, basic, words and doc', () => {
    for (const e of [...map.page, ...map.bar]) {
        assert.ok(Array.isArray(e.sel), `${e.id}: sel array`);
        for (const s of e.sel) {
            assert.equal(typeof s, 'string', `${e.id}: selector string`);
            assert.ok(s.trim().length >= 1, `${e.id}: empty selector`);
            assert.equal(/[{};]/.test(s), false, `${e.id}: bad selector ${s}`);
        }
        if (e.sel.length === 0) assert.equal(map.page.includes(e), true, `${e.id}: only page entries may have no selector (data-guide)`);
        assert.equal(typeof e.name, 'string', `${e.id}: name`);
        assert.ok(e.name.length >= 2 && e.name.length <= 60, `${e.id}: name length`);
        assert.equal(typeof e.text, 'string', `${e.id}: text`);
        assert.ok(e.text.length >= 20 && e.text.length <= 340, `${e.id}: text length ${e.text.length}`);
        assert.equal(/[<>]/.test(e.text), false, `${e.id}: plain text only`);
        assert.equal(typeof e.basic, 'boolean', `${e.id}: basic`);
        assert.ok(Array.isArray(e.words) && e.words.length >= 1 && e.words.length <= 14, `${e.id}: words`);
        for (const w of e.words) assert.equal(typeof w, 'string', `${e.id}: word`);
        if (e.doc !== undefined) {
            assert.match(e.doc, /^https:\/\/docs\.sillytavern\.app\/[a-z0-9/.-]*\/$/, `${e.id}: doc URL`);
        }
    }
});

test('the main controls of every drawer and the chat are in the map', () => {
    const sels = new Set(map.page.flatMap(e => e.sel));
    const must = [
        '#send_textarea', '#send_but', '#options_button', '#leftNavDrawerIcon', '#rightNavDrawerIcon', '#WIDrawerIcon',
        '#settings_preset_openai', '#temp_openai', '#openai_max_context', '#stream_toggle',
        '#context_presets', '#instruct_presets', '#sysprompt_select', '#custom_stopping_strings',
        '#world_info', '#world_info_depth', '#world_popup_new', '#world_create_button',
        '#description_textarea', '#firstmessage_textarea', '#character_name_pole', '#world_button',
        '#persona_description', '#create_dummy_persona', '#connection_profiles', '#chat_completion_source', '#api_key_openai',
        '#tts_provider', '#sd_source', '#sd_model', '#qr--isEnabled', '#expression_api', '#translation_provider',
        '#caption_source', '#summary_source', '#open_regex_editor', '#vectors_source',
        '#themes', '#ui_language_select', '#font_scale', '#chat_truncation', '#send_on_enter',
        '#background_fitting', '#add_background_button_top', '#auto_swipe', '#auto_continue_enabled',
        '#stscript_autocomplete_state', '#extensions_details', '#third_party_extension_button',
        '.mes .mes_text', '.swipe_left', '.swipe_right', '.mes_edit', '.mes_copy', '.mes_create_branch',
    ];
    for (const s of must) assert.equal(sels.has(s), true, `missing selector ${s}`);
    // Bar controls.
    const barSels = new Set(map.bar.flatMap(e => e.sel));
    for (const s of ['#btnAsk', '#btnNewTab', '#btnNewMenu', '.tab', '.tab button', '#btnPanel', '#btnReload', '#btnLayer', '#btnFull', '#btnMenu']) {
        assert.equal(barSels.has(s), true, `missing bar selector ${s}`);
    }
});

test('map has entries for drawer names and section groups', () => {
    const names = new Set(map.page.map(e => e.name.toLowerCase()));
    for (const n of ['characters', 'you', 'ai', 'connection', 'presets', 'formatting', 'lorebooks', 'extensions', 'background', 'settings']) {
        assert.equal(names.has(n), true, `missing ${n}`);
    }
    const ids = new Set(map.page.map(e => e.id));
    for (const id of ['grp-quick-prompts', 'grp-utility-prompts', 'grp-theme-colors', 'grp-reverse-proxy', 'grp-ext-expressions', 'grp-ext-sd', 'grp-ext-tts', 'grp-ext-qr', 'grp-ext-regex', 'grp-ext-vectors']) {
        assert.equal(ids.has(id), true, `missing group ${id}`);
    }
});

test('every data-guide tag in page scripts exists in the map, including per-panel rail ids', () => {
    const ids = new Set([...map.page, ...map.bar].map(e => e.id));
    const dir = path.join(APP, 'page');
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        for (const m of src.matchAll(/(?:setAttribute\(\s*['"]data-guide['"]\s*,\s*|data-guide[=:]\s*|dataset\.guide\s*=\s*)['"`]([a-z0-9-]+)['"`](?!\s*\+)/g)) {
            assert.equal(ids.has(m[1]), true, `${f}: data-guide ${m[1]} not in map`);
        }
    }
    for (const k of ['characters', 'persona', 'lorebooks', 'ai', 'extensions', 'settings']) assert.equal(ids.has('layout-open-' + k), true, k);
    for (const k of ['characters', 'persona', 'connection', 'presets', 'formatting', 'lorebooks', 'extensions', 'background', 'settings']) assert.equal(ids.has('layout-tab-' + k), true, k);
    const noSel = map.page.filter(e => e.sel.length === 0).map(e => e.id);
    for (const id of noSel) assert.match(id, /^(layout-|chat-|people-|ai-|ui-preset-|ui-plus-)/, `${id}: entry without selector must be an own-UI data-guide`);
});
