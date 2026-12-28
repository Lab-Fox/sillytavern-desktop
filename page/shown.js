// page/shown.js — quotes keep their colour after a lone "<" (Batch 55). Goes into the page with page/chatscreen.js (pagekit.js), which
// turns it on. SillyTavern takes everything from a "<" to the next ">" as a tag, so after ">_<" the quotes up to the next ">" had no
// colour. Here such a "<" becomes "&lt;" in what is shown, through SillyTavern's own hook for it; the message itself stays as it is.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.shown) return;
    const S = window.__stDesktopChatScreen;
    let on = false, hooked = false, timer = 0;
    const ctx = () => { try { return window.SillyTavern?.getContext?.(); } catch { return null; } };

    // (a hook can't be taken away again: while this is off it does nothing)
    function hook() {
        const f = ctx()?.messageFormatter;
        if (hooked || !f?.addHook || !S?.loneAngles) return hooked;
        f.addHook((mes, about) => (on && !about.isSystem && !ctx()?.powerUserSettings?.encode_tags ? S.loneAngles(mes) : mes), { stage: f.stage.AFTER_REGEX, order: f.order.LATEST });
        hooked = true;
        return true;
    }
    // The messages that are on the screen already
    function again() {
        const c = ctx();
        for (const e of document.querySelectorAll('#chat > .mes')) {
            const id = Number(e.getAttribute('mesid')), m = c?.chat?.[id];
            if (!m?.mes || S.loneAngles(m.mes) === m.mes || e.querySelector('.edit_textarea, .reasoning_edit_textarea, iframe') || document.body.dataset.generating === 'true') continue;
            try { c.updateMessageBlock(id, m); } catch { /* with the next drawing */ }
        }
    }
    function start(left = 80) {
        clearTimeout(timer);
        if (!on) return;
        if (hook()) again(); else if (left) timer = setTimeout(() => start(left - 1), 500);
    }
    kit.shown = { enable() { if (on) return; on = true; start(); }, disable() { if (!on) return; on = false; clearTimeout(timer); if (hooked) again(); }, isOn: () => on };
})();
