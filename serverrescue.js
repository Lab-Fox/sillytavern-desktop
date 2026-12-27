// serverrescue.js — SillyTavern's server ended and nobody asked it to (Batch 42): it is started again, twice at most in ten minutes,
// and the open pages stay as they are, with what is typed in them.

export function createRescue({ max = 2, within = 10 * 60 * 1000, now = Date.now } = {}) {
    let tries = [];
    return {
        // 'restart', 'give-up' (it keeps ending), or 'no': it never got going, so it would only end again.
        next({ up }) {
            tries = tries.filter(t => now() - t < within);
            if (!up && !tries.length) return 'no';
            if (tries.length >= max) { tries = []; return 'give-up'; }
            tries.push(now());
            return 'restart';
        },
    };
}

// In each page of this server when it is back: does it still work? Then nothing is loaded anew.
export const PAGE_WORKS = `(async () => {
    const c = window.SillyTavern?.getContext?.();
    if (!c?.getRequestHeaders) return false;
    const r = await fetch('/api/ping', { method: 'POST', headers: c.getRequestHeaders() });
    return r.ok;
})()`;
export const pageSays = (kind, text, stays) => `window.toastr?.${kind}(${JSON.stringify(text)}, 'SillyTavern', ${stays ? '{ timeOut: 0, extendedTimeOut: 0 }' : '{ timeOut: 8000 }'}); 1`;
