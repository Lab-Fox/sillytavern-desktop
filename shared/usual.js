// Usual settings first (page/panels.js): what stands in SillyTavern's panels before "All settings" is clicked.
// A control stands there when it is usual, when somebody changed or touched it, or when it isn't SillyTavern's own (an extension's).
// Labels, headings and boxes go when nothing they belong to is left. Unsure means: it stays.
// Without a page, so the unit tests can ask it. Put into SillyTavern's page by pagekit.js as window.__stDesktopUsual.

// usual: these are, the others aren't. more: the other way round, for panels that are mostly usual. keep: every control in there.
// stay: things without a control of their own that must not go with their neighbours. templates: the texts of a chosen template
export const PANELS = {
    '#user-settings-block': {
        usual: ['#ui_language_select', '#account_button', '#admin_button', '#logout_button', '#settingsSearch', '#themes', '#avatar_style', '#chat_display', '#chat_width_slider', '#font_scale', '#messageTimestampsEnabled', '#smooth_streaming', '#play_message_sound', '#send_on_enter', '#confirm_message_delete'],
        folds: true,
    },
    '#PersonaManagement': {
        usual: ['#create_dummy_persona', '#persona_search_bar', '#persona_rename_button', '#persona_set_image_button', '#persona_delete_button', '#persona_description', '#lock_persona_default', '#lock_persona_to_char', '#lock_user_name'],
        keep: '#user_avatar_block, .persona_description_controls, .editor_maximize',
    },
    '#left-nav-panel': {
        usual: ['#settings_preset', '#settings_preset_novel', '#settings_preset_openai', '#settings_preset_textgenerationwebui', '#update_oai_preset', '#openai_max_context', '#openai_max_tokens', '#stream_toggle', '#temp_openai', '#openai_show_thoughts', '#openai_reasoning_effort',
            '#amount_gen', '#max_context', '#streaming_textgenerationwebui', '#streaming_kobold', '#streaming_novel', '#temp_textgenerationwebui', '#top_p_textgenerationwebui', '#min_p_textgenerationwebui', '#rep_pen_textgenerationwebui', '#temp', '#top_p', '#rep_pen', '#temp_novel', '#rep_pen_novel', '#nai_prefix'],
        keep: '#completion_prompt_manager_list',
    },
    '#AdvancedFormatting': {
        usual: ['#context_presets', '#instruct_enabled', '#instruct_presets', '#sysprompt_enabled', '#sysprompt_select', '#sysprompt_content', '#custom_stopping_strings', '#reasoning_auto_parse', '#reasoning_auto_expand', '#start_reply_with'],
        folds: true, templates: true,
    },
    '#WorldInfo': { more: ['#wiActivationSettings *', '#OpenAllWIEntries', '#CloseAllWIEntries', '#world_backfill_memos', '#world_apply_current_sorting', '#world_duplicate', '#world_refresh'], keep: '#world_popup_entries_list' },
    '#Backgrounds': { more: ['#background_fitting', '#auto_background', '#bg_add_folder_button', '#bg_group_add_to_folder_button', '#bg_selection_mode_button', '#bg_thumb_zoom_out', '#bg_thumb_zoom_in'], stay: '.bg_tab_button' },
    '#rm_api_block': {
        more: ['#view_connection_profile', '#reload_connection_profile', '#openai_proxy_preset', '#save_proxy', '#delete_proxy', '#openai_reverse_proxy_name', '#openai_reverse_proxy', '#openai_proxy_access_key', '#openai_proxy_access_key_show', '#openai_token_limit_parameter', '#openai_bypass_status_check', '#openai_show_external_models', '#custom_prompt_post_processing', '#cc_sort_models', '#cc_group_models', '#customize_additional_parameters',
            '#openrouter_use_fallback', '#openrouter_allow_fallbacks', '#openrouter_allow_fallbacks_textgenerationwebui', '.openrouter_providers', '.openrouter_quantizations', '#bypass_status_check_textgenerationwebui', '#context_size_derived', '#nanogpt_payg_override', '#horde_auto_adjust_context_length', '#horde_auto_adjust_response_length', '#horde_trusted_workers_only', '#featherless_category_selection', '#featherless_class_selection'],
        stay: '#kobold_horde_block > ul', // (extra parameters in use stand in our own row, page/params.js)
    },
};

// (a fresh SillyTavern leaves this number empty and counts with 1)
const SAME = { reasoning_max_additions: ['', '1'] };
// Another value than SillyTavern's own? What it doesn't know and a button (null) are not changed. list: a <select>, empty until its
// entries came. own: what the chosen template says, for its texts. The number beside a slider goes with the slider.
export function changed(id, value, defaults, { list = false, own } = {}) {
    if (!id || !Object.hasOwn(defaults, id) || /_counter(_|$)/.test(id)) return false;
    const was = own ?? defaults[id];
    if (was === null || value === undefined || value === null || SAME[id]?.includes(String(value))) return false;
    if (typeof was === 'boolean') return !!value !== was;
    const a = String(value), b = String(was);
    if (a === b || (list && a === '')) return false;
    if (a.trim() !== '' && b.trim() !== '' && Number.isFinite(Number(a)) && Number.isFinite(Number(b))) return Math.abs(Number(a) - Number(b)) > 1e-4;
    return true;
}
// 'show', 'hide', or '' (nobody knows: it goes the way of its neighbours)
// mine: what the user decided (true: touched it or put it in with the pin, false: took it out). It wins over the lists and the value.
export function stateOf({ id = '', value, mode, usual = false, more = false, keep = false, list, own, mine }, defaults) {
    const other = () => changed(id, value, defaults, { list, own });
    if (keep || mine === true) return 'show';
    if (mine === false) return 'hide';
    if (usual) return 'show';
    if (mode === 'more') return more ? (other() ? 'show' : 'hide') : id ? 'show' : '';
    if (!id) return '';
    return Object.hasOwn(defaults, id) && !other() ? 'hide' : 'show';
}

// ---- Which elements go ----
// node: { ref, state } a control; { ref, kids } a box; text: it has words of its own, own: the state of the control its label names, kind: 'head' (a heading) | 'hint' (a
// description). Gives the refs to hide, the outermost ones.
const kidsOf = n => n.kids || [];
function status(n) {
    if (n.state !== undefined) return n.state || 'none';
    const all = kidsOf(n).map(status);
    return all.includes('show') ? 'show' : all.includes('hide') ? 'hide' : all.includes('none') ? 'none' : 'text';
}
const inner = n => (n.state !== undefined ? (n.state === 'hide' ? [n.ref] : []) : among(kidsOf(n), true));
function among(kids, only = false) {
    const st = kids.map(status), out = [], isHead = i => kids[i].kind === 'head';
    const group = i => { const l = []; for (let k = i + 1; k < kids.length && !isHead(k); k++) l.push(st[k]); return l; };
    for (const [i, k] of kids.entries()) {
        if (k.own && st[i] === 'text') { if (k.own === 'hide' && !only) out.push(k.ref); } else if (isHead(i)) {
            const g = group(i), goes = g.includes('hide') && !g.includes('show') && st[i] !== 'show';
            if (goes || (st[i] === 'hide' && !g.includes('show') && !g.includes('none'))) out.push(k.ref); else if (st[i] !== 'text') out.push(...inner(k));
        } else if (st[i] === 'hide') out.push(k.ref); else if (st[i] === 'show') { if (k.state === undefined) out.push(...among(kidsOf(k))); } else if (st[i] === 'text' && k.text && !only) {
            const next = () => { for (let j = i + 1; j < kids.length && !isHead(j); j++) if (st[j] !== 'text') return st[j]; return ''; }, prev = () => { for (let j = i - 1; j >= 0 && !isHead(j); j--) if (st[j] !== 'text') return st[j]; return ''; };
            const near = k.kind === 'hint' ? prev() || next() : next() || prev();
            if (near === 'hide') out.push(k.ref);
        }
    }
    return out;
}
export const hidden = root => among(kidsOf(root));
