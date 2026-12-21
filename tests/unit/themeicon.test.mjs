import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveThemeIconData, renderSplashHtml } from '../../themeicon.js';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('resolveThemeIconData resolves fox emblem, ST install icon, ST fallback, custom data URL, and packaged theme logo', () => {
    const tmp = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'stdesk-ticon-'));
    try {
        // 1. Built-in fox theme -> assets/fox-logo.png
        const fox = resolveThemeIconData({ id: 'fox', logo: 'fox' }, { appDir: APP_DIR });
        assert.equal(fox.source, 'fox');
        assert.ok(fox.dataUrl.startsWith('data:image/png;base64,'));
        assert.ok(fox.path.endsWith(path.join('assets', 'fox-logo.png')));

        // 2. SillyTavern theme without install -> assets/st-logo.png fallback
        const stFb = resolveThemeIconData({ id: 'sillytavern', logo: 'st' }, { appDir: APP_DIR, stDir: path.join(tmp, 'missing-st') });
        assert.equal(stFb.source, 'st-fallback');
        assert.ok(stFb.path.endsWith(path.join('assets', 'st-logo.png')));

        // 3. SillyTavern theme with real install icon -> reads ST's own icon
        const fakeSt = path.join(tmp, 'fake-st');
        fs.mkdirSync(path.join(fakeSt, 'public', 'img'), { recursive: true });
        fs.writeFileSync(path.join(fakeSt, 'public', 'img', 'apple-icon-144x144.png'), TINY_PNG);
        const stReal = resolveThemeIconData({ id: 'sillytavern', logo: 'st' }, { appDir: APP_DIR, stDir: fakeSt });
        assert.equal(stReal.source, 'st-install');
        assert.ok(stReal.path.endsWith('apple-icon-144x144.png'));

        // 4. Custom theme inline data URL
        const dataUrl = `data:image/png;base64,${TINY_PNG.toString('base64')}`;
        const custom = resolveThemeIconData({ id: 'custom:my', logo: dataUrl }, { appDir: APP_DIR });
        assert.equal(custom.source, 'custom');
        assert.equal(custom.dataUrl, dataUrl);

        // 5. Packaged .sttheme custom logo file + traversal refusal
        const pkgs = path.join(tmp, 'packages');
        fs.mkdirSync(path.join(pkgs, 'cozy-pack', 'assets'), { recursive: true });
        fs.writeFileSync(path.join(pkgs, 'cozy-pack', 'assets', 'logo.png'), TINY_PNG);
        const pkgIcon = resolveThemeIconData({ id: 'pkg:cozy-pack', logo: 'st', logoFile: 'assets/logo.png' }, { appDir: APP_DIR, packagesDir: pkgs });
        assert.equal(pkgIcon.source, 'package');
        assert.equal(pkgIcon.dataUrl, dataUrl);

        const traversal = resolveThemeIconData({ id: 'pkg:cozy-pack', logo: 'fox', logoFile: '../../outside.png' }, { appDir: APP_DIR, packagesDir: pkgs });
        assert.equal(traversal.source, 'fox');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('renderSplashHtml embeds theme colors, logo data URL, escapes text, and respects motion/error flags', () => {
    const dataUrl = `data:image/png;base64,${TINY_PNG.toString('base64')}`;
    const html = renderSplashHtml({
        colors: { bg: '#1a1310', panel: '#251b16', border: '#45342b', accent: '#f28c38', title: '#f5ebe0', text: '#e9ddd0', muted: '#ab9a8d' },
        logoDataUrl: dataUrl,
        text: 'Starting <Tavern>…',
        motion: true,
    });
    assert.ok(html.includes('#f28c38'));
    assert.ok(html.includes(dataUrl));
    assert.ok(html.includes('Starting &lt;Tavern&gt;…'));
    assert.ok(html.includes('sp-step'));
    assert.ok(html.includes('sp-seg'));

    const staticErr = renderSplashHtml({ colors: { bad: '#ff7f6e' }, logoDataUrl: 'javascript:alert(1)', text: 'Failed', motion: false, isError: true });
    assert.ok(!staticErr.includes('javascript:alert'));
    assert.ok(!staticErr.includes('sp-step'));
    assert.ok(!staticErr.includes('<i class="sp-seg">'));
    assert.ok(staticErr.includes('#ff7f6e'));
});
