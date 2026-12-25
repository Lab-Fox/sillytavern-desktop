// End-to-end tests for Batch 18E: Preset Picture Icons & Portable Preset Cards (.png / .json)
// with selective Export/Import checkboxes and 100% vanilla SillyTavern compatibility.
// Throwaway clone only (ST_CLONE). Never calls any AI provider.
import fs from 'fs';
import path from 'path';
import { launch, sleep, check, finish, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const OAI_DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');

// Valid 4x4 bright amber PNG so it is clearly visible in thumbnails & screenshots.
const SAMPLE_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFElEQVR42mP8z8DwnwEJMDIyMgAAKAEFBQ0T3nYAAAAASUVORK5CYII=';
const SAMPLE_PNG_DATAURL = `data:image/png;base64,${SAMPLE_PNG_B64}`;

const until = async (fn, ms = 20000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn().catch(() => null);
        if (r) return r;
        await sleep(180);
    }
    return r;
};

const putBack = keepClone(CLONE); // (the preset it selects is deleted again: its name must not stay in settings.json)
const a = await launch({
    name: 'plus18e',
    settings: {
        ...TEST_SETTINGS,
        plus: true,
        plusParts: { strip: true, quickBar: true, picker: true, wheel: true, chatSearch: true, promptPro: true, allowCustomCss: true },
    },
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});

const createdFiles = [];
try {
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && (SillyTavern.getContext().characters?.length || 0) > 0 && (!document.querySelector('#preloader') || getComputedStyle(document.querySelector('#preloader')).display === 'none') && document.body.classList.contains('stdesk-plus-layout') && !!window.__stDesktopPageKit?.parts?.presets?.isOn?.()`), 60000);
    await sleep(400);
    await openTestChat(P);
    await sleep(400);

    const activePreset = await P.ev(`SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName()`);
    const origDiskPath = path.join(OAI_DIR, `${activePreset}.json`);
    const origDiskBytes = fs.existsSync(origDiskPath) ? fs.readFileSync(origDiskPath) : null;

    // 1. Set a Preset Picture Icon -> verify Preset Library, Details pane, Quick Bar chip, Node Studio pill, and untouched ST preset file!
    const iconRes = await P.ev(`
        const pr = window.__stDesktopPageKit.parts.presets;
        localStorage.setItem('stdesk-presets.details', '1');
        const ok = await pr.setIconFromDataUrl('openai', ${JSON.stringify(activePreset)}, ${JSON.stringify(SAMPLE_PNG_DATAURL)});
        await pr.openFor(document.querySelector('#settings_preset_openai'));
        await new Promise(r => setTimeout(r, 250));
        const sr = document.querySelector('[data-stdesk-part="presets"]').shadowRoot;
        const rowIco = sr.querySelector('.row.current img.row-ico')?.src?.startsWith('data:image/png');
        const detHas = sr.querySelector('.d-ico-slot')?.classList.contains('has-ico');
        const detClearVis = !sr.querySelector('.d-ico-btns .d-ico-btn:last-child')?.hidden;
        const qbIco = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-preset"] img.chip-ico');
        const qbVis = !!qbIco && !qbIco.hidden && qbIco.src.startsWith('data:image/png');
        // Close picker & open Node Studio to check topbar preset pill icon
        sr.querySelector('.close').click();
        await window.__stDesktopPageKit.parts.nodestudio.open();
        await new Promise(r => setTimeout(r, 200));
        const nsIco = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot?.querySelector('img.preset-ico');
        const nsVis = !!nsIco && !nsIco.hidden && nsIco.src.startsWith('data:image/png');
        window.__stDesktopPageKit.parts.nodestudio.close();
        ({ ok, rowIco, detHas, detClearVis, qbVis, nsVis });
    `);
    const diskUnchanged = origDiskBytes ? Buffer.compare(origDiskBytes, fs.readFileSync(origDiskPath)) === 0 : true;
    check('preset picture icon displays across Library, Details, Quick Bar & Node Studio without altering ST preset JSON',
        !!iconRes?.ok && !!iconRes.rowIco && !!iconRes.detHas && !!iconRes.detClearVis && !!iconRes.qbVis && !!iconRes.nsVis && diskUnchanged,
        JSON.stringify({ ...iconRes, diskUnchanged }));

    // 2. Add note, star, folder & Prompt Manager Pro section, then verify Export dialog checkboxes + .png Card & .json packages
    const expRes = await P.ev(`
        const plus = window.__stDesktopPlus;
        const pr = window.__stDesktopPageKit.parts.presets;
        const name = ${JSON.stringify(activePreset)};
        const fr = await plus.call('addFolder', 'openai', { name: 'Fox Makers', color: '#61afef', parent: null });
        await plus.call('meta', 'openai', name, { star: true, note: 'Crafted preset card note', folder: fr.id });
        await plus.promptmgr('saveGroups', name, { compact: false, showCheckboxes: false, sections: [{ id: 'sec_1', name: 'Core Rules', color: '#2a84c2', collapsed: false, promptIds: ['main'] }] });
        await pr.openFor(document.querySelector('#settings_preset_openai'));
        await new Promise(r => setTimeout(r, 250));
        const sr = document.querySelector('[data-stdesk-part="presets"]').shadowRoot;
        sr.querySelector('.d-actions button[data-guide="ui-preset-export"]').click();
        await new Promise(r => setTimeout(r, 250));
        const fmtBtns = sr.querySelectorAll('.pkg-fmt').length;
        const chkKeys = [...sr.querySelectorAll('input[data-exp-key]')].map(i => i.dataset.expKey);
        const rawLink = !!sr.querySelector('.pkg-raw-link');
        // Cancel modal and test programmatic package generation
        sr.querySelector('.dlg-buttons .dlg-btn:last-child').click();
        await new Promise(r => setTimeout(r, 120));

        const pngArt = await pr.exportPresetPackage(name, 'openai', {
            format: 'png',
            include: { settings: true, prompts: true, icon: true, meta: true, sections: true, studio: false },
        });
        const jsonFull = await pr.exportPresetPackage(name, 'openai', {
            format: 'json',
            include: { settings: true, prompts: true, icon: true, meta: true, sections: true, studio: false },
        });
        const jsonPure = await pr.exportPresetPackage(name, 'openai', {
            format: 'json',
            include: { settings: true, prompts: true, icon: false, meta: false, sections: false, studio: false },
        });
        window.__b18ePngBytes = Array.from(pngArt.bytes);
        window.__b18eJsonFullText = jsonFull.jsonText;
        const decPng = window.__stDesktopPresetCard.decodePresetPng(pngArt.bytes);
        sr.querySelector('.close').click();
        ({
            fmtBtns,
            chkKeys,
            rawLink,
            pngOk: decPng.ok && decPng.data?.extensions?.st_desktop_preset?.iconFromImage === true && !decPng.data?.extensions?.st_desktop_preset?.icon,
            jsonFullHasExt: !!jsonFull.pkg.data?.extensions?.st_desktop_preset?.icon,
            jsonPureClean: !jsonPure.pkg.data?.extensions?.st_desktop_preset,
        });
    `);
    check('Export dialog exposes format switcher & checkboxes, producing valid .png Preset Card, full .json & pure vanilla .json',
        expRes?.fmtBtns === 2 && expRes.chkKeys?.length === 6 && expRes.rawLink && expRes.pngOk && expRes.jsonFullHasExt && expRes.jsonPureClean,
        JSON.stringify(expRes));

    // 3. Vanilla SillyTavern Compatibility: turn SillyTavern+ OFF and import the FULL .json (with all extras) via regular ST's #openai_preset_import_file!
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    await until(() => P.ev(`!document.body.classList.contains('stdesk-plus-layout') && !window.__stDesktopPageKit?.parts?.presets?.isOn?.()`), 10000);
    const vanillaName = 'Vanilla Compat Import 18E';
    createdFiles.push(path.join(OAI_DIR, `${vanillaName}.json`));
    const vanillaRes = await P.ev(`
        const inp = document.querySelector('#openai_preset_import_file');
        const dt = new DataTransfer();
        dt.items.add(new File([window.__b18eJsonFullText], ${JSON.stringify(vanillaName + '.json')}, { type: 'application/json' }));
        inp.files = dt.files;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        let found = false;
        let dialogOpen = false;
        for (let i = 0; i < 40; i++) {
            const dlg = document.querySelector('dialog[open]');
            if (dlg) { dialogOpen = true; dlg.querySelector('.popup-button-ok')?.click(); }
            const names = SillyTavern.getContext().getPresetManager('openai').getAllPresets();
            if (names.includes(${JSON.stringify(vanillaName)})) { found = true; break; }
            await new Promise(r => setTimeout(r, 150));
        }
        const saved = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName(${JSON.stringify(vanillaName)});
        const toasts = [...document.querySelectorAll('.toast-message')].map(x => x.textContent.trim());
        ({ inputFound: !!inp, found, dialogOpen, toasts, hasPrompts: Array.isArray(saved?.prompts) && saved.prompts.length > 0 });
    `);
    check('SillyTavern+-exported .json with all extras imports cleanly into regular SillyTavern with SillyTavern+ OFF',
        !!vanillaRes?.found && !!vanillaRes.hasPrompts,
        JSON.stringify(vanillaRes));

    // 4. Turn SillyTavern+ back ON & import the .png Preset Card through the selective Import Dialog!
    await a.launcher.ev(`await D.saveSettings({ plus: true }); 'ok'`);
    await until(() => P.ev(`document.body.classList.contains('stdesk-plus-layout') && !!window.__stDesktopPageKit?.parts?.presets?.isOn?.()`), 15000);
    const cardImportName = 'Imported Fox Card 18E';
    createdFiles.push(path.join(OAI_DIR, `${cardImportName}.json`));
    const impRes = await P.ev(`
        const pr = window.__stDesktopPageKit.parts.presets;
        await pr.openFor(document.querySelector('#settings_preset_openai'));
        await new Promise(r => setTimeout(r, 250));
        const file = new File([new Uint8Array(window.__b18ePngBytes)], 'FoxCard.png', { type: 'image/png' });
        const dlgPromise = pr.openImportDialog(file);
        await new Promise(r => setTimeout(r, 300));
        const sr = document.querySelector('[data-stdesk-part="presets"]').shadowRoot;
        const impKeys = [...sr.querySelectorAll('input[data-imp-key]')].map(i => i.dataset.impKey);
        const nameInp = sr.querySelector('.dlg-body input.prompt-input');
        nameInp.value = ${JSON.stringify(cardImportName)};
        nameInp.dispatchEvent(new Event('input', { bubbles: true }));
        sr.querySelector('.dlg-btn.primary').click();
        await dlgPromise;
        await new Promise(r => setTimeout(r, 350));

        const allNames = SillyTavern.getContext().getPresetManager('openai').getAllPresets();
        const hasNew = allNames.includes(${JSON.stringify(cardImportName)});
        const newIcon = pr.getIconUrl('openai', ${JSON.stringify(cardImportName)});
        const lib = await window.__stDesktopPlus.call('load');
        const meta = lib?.kinds?.openai?.presets?.[${JSON.stringify(cardImportName)}];
        const grp = await window.__stDesktopPlus.promptmgr('loadGroups', ${JSON.stringify(cardImportName)});
        ({
            impKeys,
            hasNew,
            hasIcon: !!newIcon && newIcon.startsWith('data:image/png'),
            star: !!meta?.star,
            noteOk: meta?.note === 'Crafted preset card note',
            hasFolder: !!meta?.folder,
            secCount: grp?.state?.sections?.length || 0,
        });
    `);
    const importedDiskObj = fs.existsSync(path.join(OAI_DIR, `${cardImportName}.json`))
        ? JSON.parse(fs.readFileSync(path.join(OAI_DIR, `${cardImportName}.json`), 'utf8'))
        : null;
    const diskStripped = !!importedDiskObj && !importedDiskObj?.extensions?.st_desktop_preset;
    check('Import dialog reads .png Preset Card, restores settings/prompts/icon/note/folder/sections, and strips extras from ST disk JSON',
        impRes?.hasNew && impRes.hasIcon && impRes.star && impRes.noteOk && impRes.hasFolder && impRes.secCount === 1 && diskStripped,
        JSON.stringify({ ...impRes, diskStripped }));

    // 5. Partial checkbox import (icon only onto existing preset without changing its settings/prompts)
    const partialRes = await P.ev(`
        const pr = window.__stDesktopPageKit.parts.presets;
        const pm = SillyTavern.getContext().getPresetManager('openai');
        const target = ${JSON.stringify(vanillaName)};
        const beforeBody = JSON.stringify(pm.getCompletionPresetByName(target));
        const file = new File([new Uint8Array(window.__b18ePngBytes)], 'FoxCard.png', { type: 'image/png' });
        const dlgPromise = pr.openImportDialog(file);
        await new Promise(r => setTimeout(r, 300));
        const sr = document.querySelector('[data-stdesk-part="presets"]').shadowRoot;
        const nameInp = sr.querySelector('.dlg-body input.prompt-input');
        nameInp.value = target;
        nameInp.dispatchEvent(new Event('input', { bubbles: true }));
        for (const cb of sr.querySelectorAll('input[data-imp-key]')) {
            cb.checked = cb.dataset.impKey === 'icon';
        }
        sr.querySelector('.dlg-btn.primary').click();
        await dlgPromise;
        await new Promise(r => setTimeout(r, 250));
        const afterBody = JSON.stringify(pm.getCompletionPresetByName(target));
        const iconAfter = pr.getIconUrl('openai', target);
        sr.querySelector('.close').click();
        ({ sameBody: beforeBody === afterBody, gotIcon: !!iconAfter && iconAfter.startsWith('data:image/png') });
    `);
    check('selective checkbox import (icon only) applies icon without touching existing preset settings or prompts',
        !!partialRes?.sameBody && !!partialRes.gotIcon,
        JSON.stringify(partialRes));

    // 6. Clear icon reverts Quick Bar chip cleanly and deletes orphaned icon file
    const clearRes = await P.ev(`
        const pr = window.__stDesktopPageKit.parts.presets;
        await pr.clearIcon('openai', ${JSON.stringify(activePreset)});
        await pr.clearIcon('openai', ${JSON.stringify(cardImportName)});
        await pr.clearIcon('openai', ${JSON.stringify(vanillaName)});
        await new Promise(r => setTimeout(r, 200));
        // Switch back to original preset so Quick Bar reflects it
        const pm = SillyTavern.getContext().getPresetManager('openai');
        const val = pm.findPreset(${JSON.stringify(activePreset)});
        if (val !== undefined && val !== null) await pm.selectPreset(val);
        await new Promise(r => setTimeout(r, 250));
        const qbIco = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-preset"] img.chip-ico');
        const qbFa = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-chip-preset"] i');
        ({ icoHidden: !qbIco || qbIco.hidden, faShown: !!qbFa && !qbFa.hidden });
    `);
    const iconsDirPath = path.join(a.data, 'plus', 'preset-icons');
    const remainingIcons = fs.existsSync(iconsDirPath) ? fs.readdirSync(iconsDirPath).length : 0;
    check('clearing icons restores default Quick Bar sliders icon and prunes orphaned icon files',
        !!clearRes?.icoHidden && !!clearRes.faShown && remainingIcons === 0,
        JSON.stringify({ ...clearRes, remainingIcons }));

    // Delete temp presets from ST via API
    for (const nm of [cardImportName, vanillaName]) {
        await P.ev(`
            const pm = SillyTavern.getContext().getPresetManager('openai');
            if (pm.getAllPresets().includes(${JSON.stringify(nm)})) await pm.deletePreset(${JSON.stringify(nm)});
            'ok';
        `).catch(() => {});
    }
} finally {
    await a.quit();
    putBack();
    for (const f of createdFiles) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {} }
}
finish();
