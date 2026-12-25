// Calm notices and errors in plain words (shared/notices.js, Batch 27).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isLine, lineTime, explain, KNOWN } from '../../shared/notices.js';

test('good news and short notes are a small line, what asks for something stays a notice', () => {
    const n = (type, message, title, options) => isLine({ type, message, title, options });
    assert.equal(n('success', 'Preset updated'), true); assert.equal(n('info', 'Copied!', '', { timeOut: 2000 }), true); assert.equal(n('success', 'Your messages will now be sent as Fox', 'Persona Changed'), true);
    assert.equal(n('warning', 'Character Deleted: X'), false); assert.equal(n('error', 'x'), false);
    assert.equal(n('info', 'Click for more', 'Temporary Persona', { onclick() {} }), false, 'a click on it does something');
    assert.equal(n('info', 'Working', '', { timeOut: 0 }), false, 'it stays until it is done'); assert.equal(n('info', 'Working', '', { tapToDismiss: false }), false);
    assert.equal(n('info', 'Reason', 'Moderation', { timeOut: 10000 }), false, 'somebody wants it to stay longer'); assert.equal(n('success', 'x', '', { timeOut: 1500 }), true); assert.equal(n('info', '<b>x</b>', '', { escapeHtml: false }), false); assert.equal(n('info', 'one\ntwo'), false); assert.equal(n('success', 'x'.repeat(200)), false); assert.equal(n('success', { jquery: '3' }), false); assert.equal(n('success', ''), false);
    assert.ok(lineTime('Copied!') >= 1800 && lineTime('x'.repeat(130)) <= 6000 && lineTime('x'.repeat(130)) > lineTime('Copied!'));
});

// What providers and SillyTavern's server really say, and what it should become
const API = 'Chat Completion API';
const SAID = {
    key: ['Unauthorized', 'Incorrect API key provided: abc. You can find your API key at https://platform.openai.com/account/api-keys.', 'invalid x-api-key', 'API key not valid. Please pass a valid API key.', 'No auth credentials found', 'Authentication Fails, Your api key: ****abcd is invalid', 'Invalid API Key', 'No cookie auth credentials found', 'User not found.'],
    credits: ['Payment Required', 'You exceeded your current quota, please check your plan and billing details.', 'Insufficient Balance', 'Your credit balance is too low to access the Anthropic API.', 'This request requires more credits, or fewer max_tokens.', 'Insufficient credits. Add more using https://openrouter.ai/credits'],
    long: ["This model's maximum context length is 8192 tokens. However, your messages resulted in 9000 tokens.", 'prompt is too long: 210000 tokens > 200000 maximum', 'Input is too long for requested model.', 'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).', "This endpoint's maximum context length is 32768 tokens.", 'input length and max_tokens exceed context limit: 199000 + 8000 > 200000', 'the request exceeds the available context size, try increasing it'],
    model: ['Not Found', 'The model `gpt-9` does not exist or you do not have access to it.', 'No endpoints found for fake/model.', 'model: claude-0', 'models/gemini-0 is not found for API version v1beta', 'Model not found', 'fake/model is not a valid model ID'],
    often: ['Too Many Requests', 'Rate limit reached for gpt-5 in organization org-x on tokens per min', 'Rate limit exceeded: free-models-per-day', 'Resource has been exhausted (e.g. check quota).', 'Number of request tokens has exceeded your per-minute rate limit'],
    down: ['Service Unavailable', 'Bad Gateway', 'Internal Server Error', 'Overloaded', 'The model is overloaded. Please try again later.', 'Gateway Timeout', 'Provider returned error', 'Upstream error from X'],
    away: ['Connection refused: request to http://127.0.0.1:5001/v1/chat/completions failed, reason: connect ECONNREFUSED 127.0.0.1:5001', 'request to https://x.y/v1 failed, reason: getaddrinfo ENOTFOUND x.y', 'fetch failed', 'network timeout at: https://x', 'socket hang up', 'read ECONNRESET'],
    refused: ['The response was filtered due to the prompt triggering content management policy.', 'x-ai/grok requires moderation on OpenRouter. Your input was flagged for "violence".', 'Your request was rejected as a result of our safety system.'],
    settings: ['Bad Request', 'top_k: Extra inputs are not permitted', "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.", 'temperature: range: 0..1', 'No endpoints found matching your data policy.', 'No endpoints found that support tool use.', 'No endpoints found that support image input'],
};
for (const [id, texts] of Object.entries(SAID)) test(`plain words: ${id}`, () => { for (const message of texts) assert.equal(explain({ title: API, message })?.id, id, message); });
test('every known one says it in few plain words, with a step or none', () => {
    for (const [id, k] of Object.entries(KNOWN)) { assert.ok(k.says.split(' ').length <= 11, id); assert.ok(!/\b(API|HTTP|token|endpoint|[45]\d\d)\b/i.test(k.says), k.says); assert.ok(!k.step || (k.step.label.split(' ').length <= 3 && ['connection', 'presets', 'again', 'save', 'saveSettings'].includes(k.step.act)), id); }
});
test('only what SillyTavern says about these things is touched', () => {
    assert.equal(explain({ title: 'Image Generation', message: 'Unauthorized' }), null); assert.equal(explain({ title: '', message: 'Failed to create character' }), null); assert.equal(explain({ title: API, message: 'Something nobody knows' }), null); assert.equal(explain({ title: API, message: 'max_new: Expected a value <= 500' })?.id === 'down', false); assert.equal(explain({ title: API, message: 'Requested 404 pieces' })?.id === 'model', false); assert.equal(explain({ title: API, message: 'Got status 503' }).id, 'down'); assert.equal(explain({ title: API, message: '404 page not here' }).id, 'model'); assert.equal(explain({}), null);
    assert.equal(explain({ title: 'Chat could not be saved', message: 'Check the server connection and reload the page to prevent data loss.' }).id, 'chat'); assert.equal(explain({ title: 'Settings could not be saved', message: 'x' }).id, 'kept'); assert.equal(explain({ title: 'ST Server cannot be reached', message: 'Verify that the server is running and accessible.' }).id, 'server'); assert.equal(explain({ message: 'Mandatory prompts exceed the context size.' }).id, 'big');
});
test('SillyTavern in another language: its own titles are found through its translation', () => {
    const tr = s => ({ 'API returned an error': 'API がエラーを返しました', 'Chat could not be saved': 'チャットを保存できませんでした' })[s] || s;
    assert.equal(explain({ title: 'API がエラーを返しました', message: 'Unauthorized' }, tr).id, 'key'); assert.equal(explain({ title: 'チャットを保存できませんでした', message: 'x' }, tr).id, 'chat'); assert.equal(explain({ title: 'API がエラーを返しました', message: 'Unauthorized' }), null);
});
test('refused with extra parameters in it: once without them', () => {
    const e = message => explain({ title: 'Chat Completion API', message }, s => s, { extras: true });
    for (const m of ['Bad Request', 'Invalid type for do_sample', 'thinking.clear_thinking must be a boolean', 'Unknown parameter: foo', '1 validation error for ChatRequest']) assert.deepEqual([e(m)?.id, e(m)?.step?.act], ['settings', 'bare'], m);
    assert.equal(e('Unauthorized').id, 'key'); assert.equal(e('Unauthorized').step.act, 'connection'); assert.equal(explain({ title: 'Chat Completion API', message: 'Bad Request' }).step.act, 'presets');
});
