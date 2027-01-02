(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const inv = (ch, ...args) => window.desktopPanel.invoke(ch, ...args);
    let state = null;

    function render(s) {
        if (!s || typeof s !== 'object') return;
        state = s;
        $('siteBadge').textContent = s.site === 'music' ? 'YouTube Music' : 'YouTube';
        $('btnYT').classList.toggle('on', s.site !== 'music');
        $('btnYTM').classList.toggle('on', s.site === 'music');

        const p = s.playback || {};
        $('nowTitle').textContent = p.title || (s.loaded ? (s.url || 'Loaded') : 'Not loaded yet');
        $('nowSub').textContent = p.author || (s.loaded ? `Mode: ${s.mode}` : 'Pick a mode or enter a URL above');
        if (p.thumbnail) {
            if ($('nowThumb').getAttribute('src') !== p.thumbnail) $('nowThumb').src = p.thumbnail;
            $('nowThumb').hidden = false;
        } else {
            $('nowThumb').hidden = true;
        }
        $('btnPlay').textContent = p.playing ? 'Pause' : 'Play';
        $('btnMute').classList.toggle('on', Boolean(p.muted));

        for (const b of $('modeBtns').querySelectorAll('[data-mode]')) {
            b.classList.toggle('on', b.dataset.mode === s.mode);
        }
        for (const b of $('cornerBtns').querySelectorAll('[data-corner]')) {
            b.classList.toggle('on', b.dataset.corner === s.pip?.corner);
        }
        for (const b of $('splitBtns').querySelectorAll('[data-split]')) {
            b.classList.toggle('on', b.dataset.split === s.split?.side);
        }

        const dimPct = Math.round((Number(s.bg?.dim) || 0) * 100);
        if (document.activeElement !== $('bgDim')) $('bgDim').value = String(dimPct);
        $('bgDimVal').textContent = `${dimPct}%`;
        const blurPx = Math.round(Number(s.bg?.blur) || 0);
        if (document.activeElement !== $('bgBlur')) $('bgBlur').value = String(blurPx);
        $('bgBlurVal').textContent = `${blurPx}px`;

        $('btnPillToggle').textContent = `Floating Pill: ${s.pill?.visible === false ? 'Off' : 'On'}`;
    }

    function showErr(e) {
        $('errText').textContent = e ? String(e.message || e) : '';
    }

    $('urlForm').addEventListener('submit', async e => {
        e.preventDefault();
        showErr('');
        try { render(await inv('load', $('urlInput').value)); } catch (err) { showErr(err); }
    });
    $('btnYT').onclick = () => inv('switchSite', 'youtube').then(render, showErr);
    $('btnYTM').onclick = () => inv('switchSite', 'music').then(render, showErr);
    $('btnBack').onclick = () => inv('nav', 'back').catch(showErr);
    $('btnFwd').onclick = () => inv('nav', 'forward').catch(showErr);
    $('btnReload').onclick = () => inv('nav', 'reload').catch(showErr);
    $('btnPrev').onclick = () => inv('cmd', 'prev').then(render, showErr);
    $('btnPlay').onclick = () => inv('cmd', 'togglePlay').then(render, showErr);
    $('btnNext').onclick = () => inv('cmd', 'next').then(render, showErr);
    $('btnMute').onclick = () => inv('cmd', 'toggleMute').then(render, showErr);

    $('modeBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-mode]');
        if (!b) return;
        showErr('');
        inv('setMode', b.dataset.mode).then(render, showErr);
    });
    $('cornerBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-corner]');
        if (!b) return;
        inv('setPip', { corner: b.dataset.corner }).then(render, showErr);
    });
    $('sizeBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-size]');
        if (!b) return;
        const [w, h] = b.dataset.size.split('x').map(Number);
        inv('setPip', { width: w, height: h }).then(render, showErr);
    });
    $('splitBtns').addEventListener('click', e => {
        const b = e.target.closest('[data-split]');
        if (!b) return;
        inv('setSplit', { side: b.dataset.split }).then(render, showErr);
    });
    $('bgDim').addEventListener('input', () => {
        const dim = Number($('bgDim').value) / 100;
        $('bgDimVal').textContent = `${$('bgDim').value}%`;
        inv('setBg', { dim }).then(render, showErr);
    });
    $('bgBlur').addEventListener('input', () => {
        const blur = Number($('bgBlur').value);
        $('bgBlurVal').textContent = `${blur}px`;
        inv('setBg', { blur }).then(render, showErr);
    });
    $('btnPillToggle').onclick = () => {
        inv('setPill', { visible: state?.pill?.visible === false }).then(render, showErr);
    };

    window.desktopPanel.onMessage(msg => {
        if (msg?.type === 'state') render(msg.state);
    });
    inv('state').then(render, showErr);
})();
