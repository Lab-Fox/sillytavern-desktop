// logtext.js — the app's log file without the user's texts (Batch 42). SillyTavern prints every request with the whole chat in it. The
// launcher's console still shows it all; the file, which people send along with a question, only says how long each text was.

const STRING = /(['"\u0060])((?:\\.|(?!\1).)*)\1/g;
const OWN = new Set('content prompt text mes input query system system_prompt systemInstruction negative_prompt user_input name user_name char_name name1 name2 username charname assistant_prefill thinking reasoning reasoning_content thought signature thoughtSignature arguments partial_json grammar documents transcript caption tts_text description'.split(' '));
const FAULT = new Set('error message detail details reason code cause path stack statusText'.split(' '));
const KEY = /(?:^|[\s{,[(])['"]?([\w-]+)['"]?\s*:\s*\[?\s*$/;
const ONLY = /^ ?(?:\[stderr\] ?)?(?:['"]?[\w-]+['"]? ?:)? ?(?:\.\.\. \d+ more items?)? ?$/;   // nothing on this line but texts (brackets and commas are taken out before)
const PLACE = /^(?:[a-z]:[\\/]|\/|\.{0,2}[\\/]|https?:\/\/)\S*$/i;
// What SillyTavern prints as it is (src/endpoints: translate, classify, caption, speech, novelai, chat-completions, stable-diffusion)
const BARE = /^((?:\[stderr\]\s*)?(?:Input text|Translated text|Classify input|Image caption|Transcribed audio|Tokenizer failed to encode|Pollinations request URL|NovelAI Output):?)\s*(.*)$/;
const AFTER = /^(?:\[stderr\]|Streaming request finished|Server exited with code|Stopping server|Input text:|Translated text:)/; // what can follow such a text at once

const size = s => `‹${s.length} character${s.length === 1 ? '' : 's'}›`;

export function withoutText(line) {
    const bare = BARE.exec(line);
    if (bare) return bare[2] ? `${bare[1]} ${size(bare[2])}` : line;
    // (Somebody prints a whole request as one line: enough to know what it was.)
    if (line.length > 100000) return `${/^[^'"\u0060{[]{0,80}/.exec(line)[0]}${size(line)}`;
    const strings = [...line.matchAll(STRING)];
    if (!strings.length) {
        // (a text SillyTavern cut at a length has no end)
        const open = /^(\s*(?:\[stderr\]\s*)?(?:['"]?([\w-]+)['"]?\s*:\s*)?)(['"\u0060])(.*)$/.exec(line);
        return open && (!open[2] || OWN.has(open[2])) ? open[1] + size(open[4]) : line;
    }
    const only = ONLY.test(line.replace(STRING, '').replace(/(?:\[(?!stderr\])|(?<!\[stderr)\]|[\s(),+])+/g, ' ')), many = strings.length > 1;
    return line.replace(STRING, (m, _quote, text, at) => {
        const key = KEY.exec(line.slice(Math.max(0, at - 80), at))?.[1] || '';
        if (OWN.has(key) || (only && (!key || many))) return size(text);
        return key && text.length > 120 && !FAULT.has(key) && !PLACE.test(text) ? size(text) : m;
    });
}

// The same for a stream of lines: a text printed as it is may have several. They come at the same moment, and nobody can tell from its
// look whether a line is a text: rather one line too many hidden than the rest of a message shown.
export function createLogFilter(now = Date.now) {
    let bare = 0;
    return line => {
        const out = withoutText(line);
        if (BARE.test(line)) { bare = now(); return out; }
        if (bare && now() - bare < 30 && !AFTER.test(line)) { bare = now(); return size(line); }
        bare = 0;
        return out;
    };
}
