// Electron app test for Auto-Loadouts add-on (Batch 3).
// Runs against a throwaway SillyTavern clone (ST_CLONE) and isolated user data (ST_RUNS).
// Never presses Enter or generates.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const NAME = 'char-loadouts-app';
const DATA = path.join(RUNS, NAME);
const ID = 'char-loadouts';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/char-loadouts');
const SHOT_DIR = path.join(RUNS, 'char-loadouts');
const SHOT_ACTIVE = path.join(SHOT_DIR, 'panel-active.png');
const SHOT_RULES = path.join(SHOT_DIR, 'panel-rules.png');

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
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(250);
    }
    return r;
};

fs.mkdirSync(SHOT_DIR, { recursive: true });
copyAddon();

let app;
try {
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);

    const stPage = await app.page(':8123/');
    await until(() => stPage.ev(`Boolean(window.SillyTavern?.getContext?.()?.executeSlashCommandsWithOptions && window.__stCharLoadouts)`).catch(() => false), 25000);

    // Ensure characters finished loading, then open the first character so avatar + chatId exist
    await until(() => stPage.ev(`(window.SillyTavern?.getContext?.()?.characters?.length || 0) > 0`).catch(() => false), 20000);
    const hasChar = await stPage.ev(`Boolean(window.__stCharLoadouts.readSnapshot()?.avatar)`);
    if (!hasChar) {
        await stPage.ev(`await window.SillyTavern.getContext().selectCharacterById(0)`).catch(() => {});
        await until(() => stPage.ev(`Boolean(window.__stCharLoadouts.readSnapshot()?.avatar)`).catch(() => false), 15000);
    }

    const activeAvatar = await stPage.ev(`window.__stCharLoadouts.readSnapshot()?.avatar || ''`);
    const origTheme = await stPage.ev(`window.__stCharLoadouts.readSnapshot()?.current?.theme || ''`);
    const themeOptions = await stPage.ev(`window.__stCharLoadouts.readSnapshot()?.options?.themes || []`);
    check('Active character chat is open', Boolean(activeAvatar), activeAvatar);
    check('SillyTavern reports at least 2 themes', Array.isArray(themeOptions) && themeOptions.length >= 2, `count=${themeOptions?.length}`);

    const others = themeOptions.filter(t => t !== origTheme);
    const themeA = others[0];
    const themeB = others[1] || others[0];

    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    const P = await app.page(`${ID}/panel.html`);
    await until(() => P.ev(`document.readyState === 'complete' && document.querySelector('#slotList .slot-row')`).catch(() => false), 15000);

    // Pause auto-apply while authoring rules so we test deterministic preview -> Apply Now
    await P.ev(`document.querySelector('#btnPause').click(); 'ok'`);
    const pausedTxt = await until(() => P.ev(`document.querySelector('#btnPause').textContent === 'Resume'`).catch(() => false), 5000);
    check('Pause toggle switches button to Resume', Boolean(pausedTxt));

    // Create Default rule (themeA)
    await P.ev(`document.querySelector('#tabRules').click(); 'ok'`);
    await P.ev(`document.querySelector('#btnNewRule').click(); 'ok'`);
    await until(() => P.ev(`!document.querySelector('#ruleModal').hidden`).catch(() => false), 5000);
    await P.ev(`(() => {
        document.querySelector('#edName').value = 'Test Default';
        document.querySelector('#edScope').value = 'default';
        document.querySelector('#edScope').dispatchEvent(new Event('change'));
        document.querySelector('#edTheme').value = ${JSON.stringify(themeA)};
        document.querySelector('#btnRuleSave').click();
        return 'ok';
    })()`);
    await until(() => P.ev(`Number(document.querySelector('#cntRules').textContent) === 1`).catch(() => false), 8000);

    // Create Character rule (themeB) -> must beat Default
    await P.ev(`document.querySelector('#btnNewRule').click(); 'ok'`);
    await until(() => P.ev(`!document.querySelector('#ruleModal').hidden`).catch(() => false), 5000);
    await P.ev(`(() => {
        document.querySelector('#edName').value = 'Test Char Override';
        document.querySelector('#edScope').value = 'character';
        document.querySelector('#edScope').dispatchEvent(new Event('change'));
        document.querySelector('#edAvatar').value = ${JSON.stringify(activeAvatar)};
        document.querySelector('#edTheme').value = ${JSON.stringify(themeB)};
        document.querySelector('#btnRuleSave').click();
        return 'ok';
    })()`);
    const twoRules = await until(() => P.ev(`Number(document.querySelector('#cntRules').textContent) === 2`).catch(() => false), 8000);
    check('Created Default and Character rules via Rule Editor', Boolean(twoRules));

    // Capture Rules screenshot
    const s2 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_RULES, Buffer.from(s2.result.data, 'base64'));
    check('panel-rules.png saved', fs.existsSync(SHOT_RULES) && fs.statSync(SHOT_RULES).size > 2000);

    // Switch to Active Chat tab -> verify Character > Default precedence & Apply Now enabled
    await P.ev(`document.querySelector('#tabActive').click(); 'ok'`);
    const provOk = await until(() => P.ev(`document.querySelector('#slotList')?.textContent?.includes('Test Char Override') && !document.querySelector('#btnApplyNow').disabled`).catch(() => false), 8000);
    check('Active Chat shows Character > Default provenance and enables Apply Now', Boolean(provOk), `${themeB} > ${themeA}`);

    // Capture Active Chat screenshot
    const s1 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_ACTIVE, Buffer.from(s1.result.data, 'base64'));
    check('panel-active.png saved', fs.existsSync(SHOT_ACTIVE) && fs.statSync(SHOT_ACTIVE).size > 2000);

    // Click Apply Now -> verify live SillyTavern theme changed to themeB
    await P.ev(`document.querySelector('#btnApplyNow').click(); 'ok'`);
    const appliedTheme = await until(() => stPage.ev(`window.__stCharLoadouts.readSnapshot()?.current?.theme === ${JSON.stringify(themeB)}`).catch(() => false), 15000);
    const liveThemeNow = await stPage.ev(`window.__stCharLoadouts.readSnapshot()?.current?.theme || ''`);
    check('Apply Now switches live SillyTavern theme', Boolean(appliedTheme), `expected=${themeB} got=${liveThemeNow}`);

    // Activity tab -> Revert restores original theme
    await P.ev(`document.querySelector('#tabActivity').click(); 'ok'`);
    const actReady = await until(() => P.ev(`document.querySelectorAll('#activityList .item').length === 1`).catch(() => false), 8000);
    check('Activity tab recorded the apply', Boolean(actReady));
    await P.ev(`document.querySelector('#activityList .item button').click(); 'ok'`);
    const revertedTheme = await until(() => stPage.ev(`window.__stCharLoadouts.readSnapshot()?.current?.theme === ${JSON.stringify(origTheme)}`).catch(() => false), 15000);
    const liveAfterRev = await stPage.ev(`window.__stCharLoadouts.readSnapshot()?.current?.theme || ''`);
    check('Revert restores original SillyTavern theme', Boolean(revertedTheme), `expected=${origTheme} got=${liveAfterRev}`);

    // Capture for Character + Export JSON + Delete
    await P.ev(`document.querySelector('#tabActive').click(); 'ok'`);
    await P.ev(`document.querySelector('#btnCaptureChar').click(); 'ok'`);
    const capCount = await until(() => P.ev(`Number(document.querySelector('#cntRules').textContent) === 3`).catch(() => false), 8000);
    check('Capture for Character adds a rule', Boolean(capCount));

    const exp = await P.ev(`await desktopPanel.invoke('export-rules')`);
    check('Export JSON returns valid st-char-loadouts-v1 payload', Boolean(exp?.ok && exp.json.includes('st-char-loadouts-v1')));

    // Delete rules back to 0 cleanly
    await P.ev(`document.querySelector('#tabRules').click(); 'ok'`);
    await P.ev(`document.querySelector('#ruleList .item button.danger').click(); 'ok'`);
    const delOk = await until(() => P.ev(`Number(document.querySelector('#cntRules').textContent) === 2`).catch(() => false), 5000);
    check('Delete removes rule cleanly', Boolean(delOk));

    // Resume auto-apply toggle check
    await P.ev(`document.querySelector('#btnPause').click(); 'ok'`);
    const resumedTxt = await until(() => P.ev(`document.querySelector('#btnPause').textContent === 'Pause'`).catch(() => false), 5000);
    check('Resume toggle switches button back to Pause', Boolean(resumedTxt));

    bar.close();
    P.close();
    stPage.close();
} finally {
    if (app) await app.quit().catch(() => {});
    await sleep(600);
}

finish();
