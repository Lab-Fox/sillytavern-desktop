// SillyTavern's notices, calmer (page/notices.js, Batch 27): what is only a small line, and what an error means in plain words.
// Without a page, so the unit tests can ask it. Put into SillyTavern's page by pagekit.js as window.__stDesktopNotices.

// Good news and short notes: a small line above the text box. What can be clicked, waits for something or is long stays a notice.
import { Tx } from './say.js';
export function isLine({ type, message, title, options } = {}) {
    if (type !== 'success' && type !== 'info') return false;
    if (typeof message !== 'string' || (title && typeof title !== 'string') || !`${message}${title || ''}`.trim()) return false;
    const o = options || {};
    if (o.onclick || o.onCloseClick || o.closeButton || o.timeOut === 0 || o.tapToDismiss === false || o.escapeHtml === false || o.progressBar || Number(o.timeOut) > 6000) return false; // (whoever gives it more time wants it read)
    return message.length + (title || '').length <= 140 && !/\n/.test(message);
}
export const lineTime = text => Math.round(Math.min(5500, 1800 + String(text || '').length * 32));

// ---- Errors ----
// step: { label, act } the one thing that helps next; page/notices.js knows how
const CONNECTION = { label: Tx('Open connection'), act: 'connection' }, AGAIN = { label: Tx('Try again'), act: 'again' }, PRESETS = { label: Tx('Open presets'), act: 'presets' };
export const KNOWN = {
    key: { says: Tx("The AI service didn't accept the key."), step: CONNECTION },
    credits: { says: Tx('No credits left at the AI service.'), step: CONNECTION },
    long: { says: Tx('The chat is too long for this model.'), hint: Tx('A smaller context size helps.'), step: PRESETS },
    model: { says: Tx("The AI service doesn't know this model."), hint: Tx('Choose another one.'), step: CONNECTION },
    often: { says: Tx('Too many requests. Wait a moment, then try again.'), step: AGAIN },
    down: { says: Tx('The AI service has a problem right now.'), step: AGAIN },
    away: { says: Tx("The AI service can't be reached."), hint: Tx('Is it running, and is the address right?'), step: CONNECTION },
    refused: { says: Tx('The AI service refused this text.') },
    forbidden: { says: Tx("The AI service doesn't allow this."), step: CONNECTION },
    settings: { says: Tx("The AI service doesn't accept one of the settings."), step: PRESETS },
    big: { says: Tx("The prompts don't fit into the context size."), hint: Tx('Make it bigger, or switch some prompts off.'), step: PRESETS },
    test: { says: Tx('No answer from the AI service.'), hint: Tx('Look at the key, the address and the model.'), step: CONNECTION },
    server: { says: Tx("SillyTavern itself doesn't answer."), hint: Tx('Start it again in the app.') },
    chat: { says: Tx("The chat couldn't be saved."), hint: Tx('The last changes are only on this page.'), step: { label: Tx('Save again'), act: 'save' } },
    kept: { says: Tx("The settings couldn't be saved."), step: { label: Tx('Save again'), act: 'saveSettings' } },
};
// SillyTavern's own words for errors about the connection to an AI
const API_TITLES = ['Chat Completion API', 'Text Completion API', 'API returned an error', 'API Error', 'Text generation error'];
const TITLES = { 'ST Server cannot be reached': 'server', 'Chat could not be saved': 'chat', 'Settings could not be saved': 'kept' };
const TEXTS = { 'Mandatory prompts exceed the context size.': 'big', 'Could not get a reply from API. Check your connection settings / API key and try again.': 'test' };
// The first that fits. (A bare number counts only at the start or after "status", "code", "error".) Providers' words: OpenAI, Anthropic, Google, OpenRouter, DeepSeek and those that speak like them.
const MEANS = [
    ['refused', /moderation|content (management |usage )?policy|safety system|content.?filter|was flagged|prohibited.?content/i],
    ['long', /context.{0,12}(length|window|limit|size)|(prompt|input|request|messages?).{0,12}(is|are) too (long|large)|too many (input |prompt )?tokens|token count.{0,60}exceeds|reduce the length/i],
    ['often', /rate.?limit|too many requests|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})429\b|resource (has been |is )?exhausted|requests? per (minute|day)/i],
    ['credits', /insufficient.{0,8}(quota|credits?|balance|funds)|exceeded your current quota|payment required|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})402\b|credit balance|(more|out of|add) credits|billing/i],
    ['key', /unauthori[sz]ed|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})401\b|authentication|(api|x-api|access).?.?key.{0,60}(invalid|not valid|incorrect|missing|expired|required)|(invalid|incorrect|missing|no|expired|bad).{0,14}(api|x-api|access).?.?key|no (cookie )?auth|invalid (credentials|token)|^user not found/i],
    ['down', /overloaded|service unavailable|bad gateway|gateway time.?out|internal (server )?error|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})(50[0234]|529)\b|provider returned error|upstream error|at capacity|high demand|temporarily/i],
    ['away', /ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|connection (refused|reset|error)|fetch failed|failed to fetch|socket hang up|network (timeout|error)|time[d-]? ?out|certificate/i],
    ['settings', /no endpoints found (matching|that)/i],
    ['model', /no endpoints found|not a valid model|model.{0,80}(not (found|exist|available)|does ?n.t exist|unknown|deprecated|retired)|(unknown|no such) model|^model: |^not found$|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})404\b/i],
    ['forbidden', /forbidden|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})403\b|permission|(country|region).{0,40}(not supported|unsupported)/i],
    ['settings', /bad request|(?:^|(?:status|code|error|http)(?: code)?[\s:(\[]{0,3})400\b|unsupported (parameter|value)|not permitted|invalid (parameter|value|argument|request)|unrecognized|: range:|invalid type|validation error|extra (inputs|fields)|(unknown|unexpected|extra) (field|parameter|property|argument)|must be (of type|one of|an? (boolean|bool|number|integer|string|object))/i],
];
// tr: SillyTavern's translation of its own texts. null: nobody knows, it stays as it is.
// about: { id, name } of a setting that was sent and that the message names.
// extras: extra parameters went out with the request (page/params.js) and it can be sent again.
export function explain({ title, message } = {}, tr = s => s, { extras = false, about = null } = {}) {
    const head = typeof title === 'string' ? title.trim() : '', text = typeof message === 'string' ? message.trim() : '', is = (s, x) => !!x && (x === s || x === tr(s));
    let id = '';
    for (const [s, k] of Object.entries(TITLES)) if (is(s, head)) id = k;
    for (const [s, k] of Object.entries(TEXTS)) if (is(s, text)) id = k;
    if (!id && text && API_TITLES.some(s => is(s, head))) id = (MEANS.find(([, re]) => re.test(text)) || [''])[0];
    // (one of the settings is named: page/modelfit.js can leave it out)
    if (id === 'settings' && about) return { id, ...KNOWN[id], hint: Tx('It is about {name}.', { name: about.name }), step: { label: Tx('Leave it out for this model and try again'), act: 'leave' }, about: about.id };
    if (id === 'settings' && extras) return { id, ...KNOWN[id], hint: Tx('Extra parameters were sent with it.'), step: { label: Tx('Try without them'), act: 'bare' } };
    return id ? { id, ...KNOWN[id] } : null;
}
