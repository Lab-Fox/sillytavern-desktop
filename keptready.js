// keptready.js - the page side of "kept ready" (Batch 13.3).
//
// While SillyTavern runs in a hidden window it must not play sounds or ask
// questions (and it draws nothing, because the window is not shown). The
// preload runs GUARD in every frame of a kept-ready page before page scripts;
// main.js sets __stDesktopKeptReadyHidden to false when the window is shown.
// SillyTavern has no "mark messages as read" feature; the hidden page leaves
// chat files untouched (checked in tests/app/keptready.mjs).
export const GUARD = `(() => {
    if (window.__stDesktopKeptReady) return;
    window.__stDesktopKeptReady = true;
    window.__stDesktopKeptReadyHidden = true;
    const hidden = () => window.__stDesktopKeptReadyHidden === true;
    window.__stDesktopKeptReadyHiddenGet = () => hidden();
    const patch = (obj, key, make) => {
        try {
            const orig = obj[key];
            if (typeof orig === 'function') obj[key] = make(orig);
        } catch { /* frozen or absent here */ }
    };
    // Sounds: audio and video attachments, message sounds, TTS players.
    patch(HTMLMediaElement.prototype, 'play', orig => function (...args) {
        if (hidden()) {
            try { this.pause(); } catch { /* not ready */ }
            return Promise.resolve();
        }
        return orig.apply(this, args);
    });
    patch(Navigator.prototype, 'vibrate', orig => function (...args) {
        return hidden() ? false : orig.apply(this, args);
    });
    // Questions and pop-ups: browser dialogs, SillyTavern's <dialog> popups,
    // windows opened by the page, full screen, print and desktop notifications.
    patch(window, 'open', orig => function (...args) {
        return hidden() ? null : orig.apply(this, args);
    });
    patch(window, 'alert', orig => function (...args) {
        if (hidden()) return undefined;
        return orig.apply(this, args);
    });
    patch(window, 'confirm', orig => function (...args) {
        if (hidden()) return false;
        return orig.apply(this, args);
    });
    patch(window, 'prompt', orig => function (...args) {
        if (hidden()) return null;
        return orig.apply(this, args);
    });
    patch(window, 'print', orig => function (...args) {
        if (hidden()) return undefined;
        return orig.apply(this, args);
    });
    patch(window, 'focus', orig => function (...args) {
        if (hidden()) return undefined;
        return orig.apply(this, args);
    });
    if (window.HTMLDialogElement) {
        patch(HTMLDialogElement.prototype, 'showModal', orig => function (...args) {
            if (hidden()) return undefined;
            return orig.apply(this, args);
        });
        patch(HTMLDialogElement.prototype, 'show', orig => function (...args) {
            if (hidden()) return undefined;
            return orig.apply(this, args);
        });
    }
    const NativeNotification = window.Notification;
    if (typeof NativeNotification === 'function') {
        try {
            window.Notification = new Proxy(NativeNotification, {
                construct(target, args) {
                    if (hidden()) return { close() {}, addEventListener() {}, removeEventListener() {} };
                    return Reflect.construct(target, args);
                },
                get(target, prop) {
                    if (hidden() && prop === 'permission') return 'denied';
                    if (hidden() && prop === 'requestPermission') return () => Promise.resolve('denied');
                    const v = Reflect.get(target, prop);
                    return typeof v === 'function' ? v.bind(target) : v;
                },
            });
        } catch { /* leave notifications alone if they cannot be wrapped */ }
    }
})();`;
export default GUARD;
