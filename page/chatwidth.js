// page/chatwidth.js — SillyTavern's "Chat Width" as one smooth scale (Batch 96). Goes into the page with page/chatscreen.js (pagekit.js),
// which turns it on. Fox, 2027-01-02: 50 was narrow and 51 half as wide again, so a width could hardly be set.
//
//   why       who never touched the width (SillyTavern's own 50) gets a page of about 75 letters a line (page/chatscreen.css). That is
//             33 % of a wide window, while the slider said 50
//   now       the slider shows the width there really is, and every number counts once somebody has set one, 50 too. "Automatic" under it
//             goes back to the page of 75 letters
//   drag      the chat follows the slider while it moves (SillyTavern waits until it is let go), and its end stays its end
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.chatwidth) return;

    const KEY = 'stdesk-chat.widthSet', USUAL = 50, READ = 'stdesk-read-page', LETTERS = 42, LEAST = 640, LONG = 60;
    let on = false, raf = 0, button = null, timer = 0;
    const $ = s => document.querySelector(s), slider = () => $('#chat_width_slider'), counter = () => $('#chat_width_slider_counter');
    const power = () => { try { return window.SillyTavern?.getContext?.()?.powerUserSettings || null; } catch { return null; } };
    const kept = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
    const keep = yes => { try { if (yes) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* storage off */ } };
    const automatic = () => !kept() && Number(power()?.chat_width ?? USUAL) === USUAL;
    // How much of the window the page of 75 letters takes, in SillyTavern's numbers
    function share() {
        const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mainFontSize')) || 15;
        return Math.max(25, Math.min(100, Math.round(Math.max(LEAST, size * LETTERS) / Math.max(1, window.innerWidth) * 100)));
    }
    // (only what the two fields show: SillyTavern keeps its 50, so nothing is saved)
    function show() {
        const s = slider(), c = counter();
        if (!s) return;
        place(s, c);
        const auto = automatic(), v = String(auto ? share() : Number(power()?.chat_width ?? USUAL));
        for (const e of [s, c]) if (e && e.value !== v && e !== document.activeElement) e.value = v;
        if (button) { if (button.getAttribute('aria-pressed') !== String(auto)) button.setAttribute('aria-pressed', String(auto)); }
    }
    function place(s, c) {
        if (button?.isConnected) return;
        button = document.createElement('button');
        button.type = 'button'; button.className = 'stdesk-width-auto'; button.textContent = Tx('Automatic'); button.setAttribute('data-guide', 'chat-width-auto'); button.title = Tx('As wide as a page to read: about 75 letters a line');
        button.addEventListener('click', toAutomatic);
        (c || s).after(button);
    }
    function keepingEnd(run) {
        const chat = $('#chat'), atEnd = chat && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
        run();
        if (atEnd) chat.scrollTop = chat.scrollHeight;
    }
    function toAutomatic() {
        const s = slider(), $j = window.jQuery;
        if (!s || !$j) return;
        keep(false);
        // (SillyTavern's own way: kept in its settings and applied at once)
        keepingEnd(() => { s.value = String(USUAL); $j(s).trigger('input', { forced: true }); document.body.classList.add(READ); });
        s.blur(); show();
    }
    // Somebody moves the slider or types a number (SillyTavern's own changes come through jQuery and are not heard here).
    function onInput(e) {
        const own = e.target === slider();
        if (!own && e.target !== counter()) return;
        const v = Number(e.target.value);
        if (!(v >= 25 && v <= 100)) return;
        keep(true);
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
            raf = 0;
            if (!on) return;
            keepingEnd(() => {
                document.body.classList.remove(READ);
                // (a very long chat is laid out once, when the slider is let go, as SillyTavern does it)
                if (!own || document.querySelectorAll('#chat > .mes').length < LONG) document.documentElement.style.setProperty('--sheldWidth', `${v}vw`);
            });
            show();
        });
    }
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (on) show(); }, 150); };

    kit.chatwidth = {
        automatic, share,
        enable() { if (on) return; on = true; document.addEventListener('input', onInput, true); window.addEventListener('resize', soon); document.body.classList.toggle(READ, automatic()); show(); },
        disable() {
            if (!on) return;
            on = false; document.removeEventListener('input', onInput, true); window.removeEventListener('resize', soon); clearTimeout(timer);
            button?.remove(); button = null;
            const v = String(power()?.chat_width ?? USUAL); for (const e of [slider(), counter()]) if (e) e.value = v;
        },
        refresh() { if (on) { document.body.classList.toggle(READ, automatic()); show(); } },
    };
})();
