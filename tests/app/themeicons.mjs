// End-to-end test for Batch 18F: Fox Mascot & ST Emblems, Dynamic Theme-Aware
// Window/Tray/Top-Bar Icons, and Retro-Pixel Themed Boot Splash.
// Throwaway clone only (ST_CLONE). Never calls any AI provider.
import { launch, sleep, check, finish, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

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

const a = await launch({
    name: 'themeicons',
    settings: {
        ...TEST_SETTINGS,
        theme: 'fox',
        closeToTray: true,
    },
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});

try {
    // 1. Launcher renders new crisp assets/fox-logo.png in Fox theme
    await until(() => a.launcher.ev(`(() => {
        const img = document.querySelector('.brand img[data-logo]');
        return !!img && img.complete && img.naturalWidth >= 128;
    })()`), 15000);
    const foxLauncher = await a.launcher.ev(`(() => {
        const imgs = [...document.querySelectorAll('img[data-logo]')];
        return {
            count: imgs.length,
            src: imgs[0]?.getAttribute('src') || '',
            naturalW: imgs[0]?.naturalWidth || 0,
        };
    })()`);
    check('Launcher renders new nine-tailed fox emblem at full crisp resolution in Fox theme',
        foxLauncher.count >= 2 && foxLauncher.src.startsWith('data:image/png;base64,') && foxLauncher.naturalW === 256,
        JSON.stringify({ count: foxLauncher.count, isPngData: foxLauncher.src.startsWith('data:image/png;base64,'), naturalW: foxLauncher.naturalW }));

    // 2. Start server and verify SillyTavern top bar (#barLogo) displays the active Fox theme icon
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await a.page('stbar.html', 240);
    const foxBar = await until(() => bar.ev(`(() => {
        const btn = document.getElementById('barLogo');
        const img = document.getElementById('barLogoImg');
        if (!btn || btn.hidden || !img || !img.src || !img.complete || img.naturalWidth === 0) return null;
        return { visible: !btn.hidden, srcLen: img.src.length, srcHead: img.src.slice(0, 48), w: img.naturalWidth };
    })()`), 30000);
    check('Top bar shows crisp theme icon (#barLogo) matching Fox theme',
        !!foxBar?.visible && foxBar.srcHead.startsWith('data:image/png;base64,') && foxBar.w === 256,
        JSON.stringify(foxBar));

    // 3. Switch theme to SillyTavern -> Launcher logo, Top Bar #barLogo, Window & Tray icons switch live!
    await a.launcher.ev(`await D.setTheme('sillytavern'); 'ok'`);
    await sleep(450);
    const stLauncher = await a.launcher.ev(`(() => {
        const img = document.querySelector('.brand img[data-logo]');
        return { src: img?.getAttribute('src') || '', w: img?.naturalWidth || 0 };
    })()`);
    const stBar = await until(() => bar.ev(`(() => {
        const img = document.getElementById('barLogoImg');
        if (!img || !img.src || !img.complete || img.naturalWidth === 0) return null;
        return { srcLen: img.src.length, srcHead: img.src.slice(0, 48), w: img.naturalWidth };
    })()`), 10000);
    check('Switching to SillyTavern theme updates Launcher & Top Bar icons live to SillyTavern logo',
        stLauncher.w >= 64 && stLauncher.src !== foxLauncher.src && !!stBar && stBar.srcLen !== foxBar.srcLen,
        JSON.stringify({ stLauncher: { w: stLauncher.w, isData: stLauncher.src.startsWith('data:') }, stBar, foxBarLen: foxBar.srcLen }));

    // 4. Switch back to Fox -> Top Bar icon immediately returns to exact Fox emblem!
    await a.launcher.ev(`await D.setTheme('fox'); 'ok'`);
    await sleep(450);
    const foxBarBack = await bar.ev(`(() => {
        const img = document.getElementById('barLogoImg');
        return { srcLen: img?.src?.length || 0, w: img?.naturalWidth || 0 };
    })()`);
    check('Switching back to Fox theme restores the nine-tailed fox Top Bar icon cleanly',
        foxBarBack.srcLen === foxBar.srcLen && foxBarBack.w === 256,
        JSON.stringify({ foxBarBack, expectedLen: foxBar.srcLen }));

    // 5. Clicking #barLogo focuses the Launcher window cleanly
    await bar.ev(`document.getElementById('barLogo').click(); 'ok'`);
    await sleep(250);
    const launcherVisible = await a.main.ev(`(() => {
        const { BrowserWindow } = require('electron');
        const lw = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('launcher.html'));
        return Boolean(lw && lw.isVisible());
    })()`);
    check('Clicking #barLogo shows and focuses the Launcher window', !!launcherVisible);

    // 6. Verify bar-logo exists in bar-guide Ask map
    const barMapHasLogo = await bar.ev(`(() => {
        const btn = document.getElementById('barLogo');
        return btn?.getAttribute('data-guide') === 'bar-logo';
    })()`);
    check('Top bar #barLogo carries data-guide="bar-logo" for Ask mode', !!barMapHasLogo);

    // 7. Install example themes -> Midnight Study & Snowfall switch Top Bar & Launcher icons to custom emblems!
    await a.launcher.ev(`await D.themeExamples(); 'ok'`);
    await sleep(400);
    await a.launcher.ev(`await D.setTheme('pkg:midnight-study'); 'ok'`);
    await sleep(500);
    const studyCheck = await a.launcher.ev(`await D.themeCheck('pkg:midnight-study')`);
    const studyBadOrWarn = studyCheck.filter(x => x.level === 'bad' || x.level === 'warn');
    const studyBar = await until(() => bar.ev(`(() => {
        const img = document.getElementById('barLogoImg');
        if (!img || !img.src || !img.complete || img.naturalWidth === 0) return null;
        return { srcLen: img.src.length, w: img.naturalWidth };
    })()`), 10000);
    check('Packaged Midnight Study theme passes themeCheck cleanly and updates Top Bar icon to custom emblem',
        studyBadOrWarn.length === 0 && !!studyBar && studyBar.srcLen !== foxBar.srcLen && studyBar.srcLen !== stBar.srcLen && studyBar.w === 256,
        JSON.stringify({ studyCheck, studyBar, foxBarLen: foxBar.srcLen, stBarLen: stBar.srcLen }));
} finally {
    await a.quit();
}
finish();
