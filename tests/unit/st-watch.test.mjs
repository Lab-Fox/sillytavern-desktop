// tools/st-watch.mjs: which controls and functions of SillyTavern our code uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idsIn, idsUsed, importsUsed, exportsOf, readArgs } from '../../tools/st-watch.mjs';

test('ids in the page, and the ones we name (colours aren\'t)', () => {
    assert.deepEqual([...idsIn('<div id="chat"><b class="x" id="top-bar"></b><i id="${x}">')], ['chat', 'top-bar']);
    assert.deepEqual([...idsUsed("document.querySelector('#chat .mes'); a { color: #fff; border: #a1b2c3 } '#send_form > #top-bar'")], ['chat', 'send_form', 'top-bar']);
});

test('functions we take from SillyTavern\'s modules, in every way we write it', () => {
    const u = importsUsed(`const wi = await import('/scripts/world-info.js'); wi.saveWorldInfo(1); wi?.world_names; other.wi.nope;
        const { power_user, a: b } = await import('/scripts/power-user.js'); (await import('/script.js')).settingsReady;
        const me = (await import('/scripts/personas.js').catch(() => null))?.user_avatar;`);
    assert.deepEqual(Object.fromEntries(Object.entries(u).map(([k, v]) => [k, [...v]])), { '/scripts/world-info.js': ['saveWorldInfo', 'world_names'], '/scripts/power-user.js': ['power_user', 'a'], '/script.js': ['settingsReady'], '/scripts/personas.js': ['user_avatar'] });
    assert.deepEqual([...exportsOf('export async function a() {}\nexport let b = 1;\nexport { c, d as e };\nexport default class F {}\nfunction g() {}')], ['a', 'b', 'F', 'c', 'e']);
});

test('the folder given is the folder used, wherever it stands', () => {
    assert.deepEqual(readArgs(['D:/st'], 'E:/other'), { dir: 'D:/st', since: '', update: true });
    assert.deepEqual(readArgs(['D:/st', '--since', 'abc', '--no-update'], ''), { dir: 'D:/st', since: 'abc', update: false });
    assert.deepEqual(readArgs(['--since', 'abc', 'D:/st'], ''), { dir: 'D:/st', since: 'abc', update: true });
    assert.deepEqual(readArgs(['--no-update'], 'E:/other'), { dir: 'E:/other', since: '', update: false });
});
