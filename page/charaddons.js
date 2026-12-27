// page/charaddons.js — Add-on buttons & notices in SillyTavern's character edit form (Batch 43.2 & 43.3).
// Only active when at least one enabled add-on registers api.character.button(...).
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.charaddons) return;

    const PART_ATTR = 'data-stdesk-part';
    const PART_VAL = 'char-addons';
    const BADGE_HOST = 'data-stdesk-badge-host';

    let on = false;
    let seq = 0;
    let timer = 0;
    let panelObs = null;
    let previewObs = null;
    let stSubs = [];
    let winBound = false;

    const $ = s => document.querySelector(s);
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    function clearDom() {
        for (const n of document.querySelectorAll(`[${PART_ATTR}="${PART_VAL}"]`)) n.remove();
        for (const h of document.querySelectorAll(`[${BADGE_HOST}]`)) h.removeAttribute(BADGE_HOST);
    }

    function parseAvatarFromSrc(src) {
        if (!src || typeof src !== 'string') return '';
        try {
            const u = new URL(src, location.href);
            if (u.pathname.endsWith('/thumbnail') && u.searchParams.get('type') === 'avatar') {
                return u.searchParams.get('file') || '';
            }
            const m = /\/characters\/([^/?#]+)$/i.exec(u.pathname);
            if (m) return decodeURIComponent(m[1]);
        } catch {
            return '';
        }
        return '';
    }

    function resolveAvatar() {
        const panel = $('#right-nav-panel');
        if (!panel) return '';
        const menu = panel.dataset.menuType || '';
        if (menu === 'create' || menu === 'group_create' || menu === 'group_edit') return '';
        const ctx = getCtx();
        if (ctx && ctx.characterId != null && ctx.characters?.[ctx.characterId]?.avatar) {
            return String(ctx.characters[ctx.characterId].avatar);
        }
        const img = $('#avatar_load_preview');
        return img ? parseAvatarFromSrc(img.getAttribute('src') || '') : '';
    }

    function clickButton(b, avatar) {
        window.__stDesktopPlus?.addons?.('charClick', {
            extId: b.extId,
            btnId: b.btnId,
            avatar,
        });
    }

    async function refresh() {
        if (!on) { clearDom(); return; }
        const avatar = resolveAvatar();
        const block = $('.form_create_bottom_buttons_block');
        if (!avatar || !block) { clearDom(); return; }
        const fn = window.__stDesktopPlus?.addons;
        if (typeof fn !== 'function') { clearDom(); return; }
        const mySeq = ++seq;
        let buttons = [];
        try {
            const res = await fn('charButtons', { avatar });
            buttons = Array.isArray(res?.buttons) ? res.buttons : [];
        } catch {
            buttons = [];
        }
        if (!on || mySeq !== seq) return;
        clearDom();
        if (!buttons.length || resolveAvatar() !== avatar) return;
        const targetBlock = $('.form_create_bottom_buttons_block');
        if (!targetBlock) return;

        let noticeBtn = null;
        for (const b of buttons) {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'menu_button stdesk-char-addon-btn' + (b.highlight ? ' stdesk-amber' : '');
            el.setAttribute(PART_ATTR, PART_VAL);
            el.setAttribute('data-guide', 'char-addon-btn');
            el.setAttribute('data-ext-id', b.extId);
            el.setAttribute('data-btn-id', b.btnId);
            el.title = b.title || b.label;
            el.setAttribute('aria-label', b.title || b.label);
            const ic = document.createElement('i');
            ic.className = b.icon || 'fa-solid fa-puzzle-piece';
            ic.setAttribute('aria-hidden', 'true');
            el.append(ic);
            el.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                clickButton(b, avatar);
            });
            targetBlock.append(el);
            if (!noticeBtn && b.notice) noticeBtn = b;
        }

        if (noticeBtn) {
            const avHost = $('#avatar_div_div');
            if (avHost) {
                avHost.setAttribute(BADGE_HOST, '1');
                const badge = document.createElement('span');
                badge.className = 'stdesk-avatar-badge';
                badge.setAttribute(PART_ATTR, PART_VAL);
                badge.setAttribute('aria-hidden', 'true');
                badge.textContent = '!';
                const img = $('#avatar_load_preview');
                if (img && img.offsetWidth > 0 && img.offsetHeight > 0) {
                    const top = Math.max(0, img.offsetTop - 2);
                    const left = Math.max(0, img.offsetLeft + img.offsetWidth - 18);
                    badge.style.setProperty('--stdesk-badge-top', `${Math.round(top)}px`);
                    badge.style.setProperty('--stdesk-badge-left', `${Math.round(left)}px`);
                    badge.style.setProperty('--stdesk-badge-right', 'auto');
                }
                avHost.append(badge);
            }
            const bar = document.createElement('div');
            bar.className = 'stdesk-char-notice';
            bar.setAttribute(PART_ATTR, PART_VAL);
            bar.setAttribute('role', 'status');
            const text = document.createElement('span');
            text.textContent = noticeBtn.notice;
            bar.append(text);
            if (noticeBtn.noticeAction) {
                const act = document.createElement('button');
                act.type = 'button';
                act.className = 'stdesk-char-notice-link';
                act.setAttribute('data-guide', 'char-addon-notice');
                act.textContent = noticeBtn.noticeAction;
                act.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    clickButton(noticeBtn, avatar);
                });
                bar.append(act);
            }
            targetBlock.after(bar);
        }
    }

    function schedule() {
        if (!on) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { timer = 0; refresh(); }, 40);
    }

    function attachStEvents() {
        const ctx = getCtx();
        const es = ctx?.eventSource;
        const types = ctx?.eventTypes;
        if (!es || !types || stSubs.length) return;
        for (const k of ['CHARACTER_EDITED', 'CHAT_CHANGED', 'CHARACTER_DELETED', 'CHARACTER_DUPLICATED']) {
            const key = types[k] || k.toLowerCase();
            const fn = () => schedule();
            try { es.on(key, fn); stSubs.push({ es, key, fn }); } catch { /* ignore */ }
        }
    }

    function attachObservers() {
        const panel = $('#right-nav-panel');
        if (panel && !panelObs) {
            panelObs = new MutationObserver(schedule);
            panelObs.observe(panel, { attributes: true, attributeFilter: ['class', 'data-menu-type'] });
        }
        const preview = $('#avatar_load_preview');
        if (preview && !previewObs) {
            previewObs = new MutationObserver(schedule);
            previewObs.observe(preview, { attributes: true, attributeFilter: ['src'] });
        }
    }

    kit.parts.charaddons = {
        enable() {
            if (on) { attachObservers(); attachStEvents(); schedule(); return 'on'; }
            on = true;
            attachObservers();
            attachStEvents();
            if (!winBound) {
                window.addEventListener('stdesk:addons-changed', schedule);
                winBound = true;
            }
            refresh();
            return 'on';
        },
        disable() {
            on = false;
            seq++;
            if (timer) { clearTimeout(timer); timer = 0; }
            panelObs?.disconnect(); panelObs = null;
            previewObs?.disconnect(); previewObs = null;
            if (winBound) {
                window.removeEventListener('stdesk:addons-changed', schedule);
                winBound = false;
            }
            for (const s of stSubs.splice(0)) {
                try {
                    if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                    else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
                } catch { /* ignore */ }
            }
            clearDom();
        },
        refresh,
    };
})();
