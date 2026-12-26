'use strict';

const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_INFLATE_BYTES = 16 * 1024 * 1024; // 16 MB cap against zip-bomb chunks

function decodeLatin1Key(buf, start, end) {
    const nul = buf.indexOf(0, start);
    if (nul === -1 || nul >= end) return null;
    return {
        keyword: buf.toString('latin1', start, nul),
        after: nul + 1,
    };
}

function parseTextChunk(type, data) {
    const keyInfo = decodeLatin1Key(data, 0, data.length);
    if (!keyInfo) return null;
    const { keyword, after } = keyInfo;

    if (type === 'tEXt') {
        return { keyword, text: data.toString('latin1', after) };
    }

    if (type === 'zTXt') {
        if (after >= data.length) return null;
        const method = data[after];
        if (method !== 0) return null;
        const inflated = zlib.inflateSync(data.subarray(after + 1), { maxOutputLength: MAX_INFLATE_BYTES });
        return { keyword, text: inflated.toString('latin1') };
    }

    if (type === 'iTXt') {
        if (after + 2 > data.length) return null;
        const compFlag = data[after];
        const compMethod = data[after + 1];
        let pos = after + 2;
        const langEnd = data.indexOf(0, pos);
        if (langEnd === -1) return null;
        pos = langEnd + 1;
        const transEnd = data.indexOf(0, pos);
        if (transEnd === -1) return null;
        pos = transEnd + 1;
        const payload = data.subarray(pos);
        if (compFlag === 1) {
            if (compMethod !== 0) return null;
            const inflated = zlib.inflateSync(payload, { maxOutputLength: MAX_INFLATE_BYTES });
            return { keyword, text: inflated.toString('utf8') };
        }
        return { keyword, text: payload.toString('utf8') };
    }

    return null;
}

function readCardFromPngBuffer(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 8) {
        return { ok: false, error: 'Buffer is not a valid PNG.' };
    }
    if (!buf.subarray(0, 8).equals(PNG_SIG)) {
        return { ok: false, error: 'Invalid PNG signature.' };
    }

    const rawChunks = {};
    let pos = 8;
    try {
        while (pos + 12 <= buf.length) {
            const length = buf.readUInt32BE(pos);
            const type = buf.toString('ascii', pos + 4, pos + 8);
            const dataStart = pos + 8;
            const dataEnd = dataStart + length;
            if (dataEnd + 4 > buf.length) {
                return { ok: false, error: `Truncated PNG chunk "${type}".` };
            }

            if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
                const parsed = parseTextChunk(type, buf.subarray(dataStart, dataEnd));
                if (parsed && parsed.keyword) {
                    const low = parsed.keyword.toLowerCase();
                    if (low === 'ccv3' || low === 'chara') {
                        rawChunks[low] = parsed.text;
                    }
                }
            }

            pos = dataEnd + 4;
            if (type === 'IEND') break;
        }
    } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'Failed to parse PNG chunks.' };
    }

    const preferred = rawChunks.ccv3 ? 'ccv3' : (rawChunks.chara ? 'chara' : null);
    if (!preferred) {
        return { ok: false, error: 'No character card metadata found in PNG.' };
    }

    let card;
    try {
        const jsonText = Buffer.from(rawChunks[preferred].trim(), 'base64').toString('utf8');
        card = JSON.parse(jsonText);
    } catch {
        return { ok: false, error: `Invalid base64 JSON in "${preferred}" chunk.` };
    }

    if (!card || typeof card !== 'object') {
        return { ok: false, error: 'Decoded character card is not an object.' };
    }

    const spec = preferred === 'ccv3' || card.spec === 'chara_card_v3'
        ? 'v3'
        : (card.spec === 'chara_card_v2' || (card.data && typeof card.data === 'object') ? 'v2' : 'v1');

    return { ok: true, spec, chunk: preferred, card, rawChunks };
}

// Tells pictures apart, whatever text is in the file.
function pictureHash(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return '';
    const hash = crypto.createHash('sha1');
    for (let pos = 8; pos + 12 <= buf.length;) {
        const end = pos + 8 + buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        if (['IHDR', 'PLTE', 'tRNS', 'IDAT'].includes(type)) hash.update(buf.subarray(pos + 8, end));
        pos = end + 4;
    }
    return hash.digest('hex');
}

function readCardFromPngFile(filePath) {
    try {
        const buf = fs.readFileSync(filePath);
        return readCardFromPngBuffer(buf);
    } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'Failed to read PNG file.' };
    }
}

function asString(v) {
    return typeof v === 'string' ? v : (v == null ? '' : String(v));
}

function asStringArray(v) {
    if (!Array.isArray(v)) return [];
    return v.map(x => asString(x));
}

function extractCardFields(card) {
    if (!card || typeof card !== 'object') {
        return {
            name: '',
            description: '',
            personality: '',
            scenario: '',
            first_mes: '',
            mes_example: '',
            creator_notes: '',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: [],
            tags: [],
            creator: '',
            character_version: '',
            character_book: null,
            extensions: {},
            create_date: '',
        };
    }

    const d = card.data && typeof card.data === 'object' ? card.data : card;
    const rawExt = d.extensions && typeof d.extensions === 'object'
        ? d.extensions
        : (card.extensions && typeof card.extensions === 'object' ? card.extensions : {});
    const rawBook = d.character_book && typeof d.character_book === 'object'
        ? d.character_book
        : (card.character_book && typeof card.character_book === 'object' ? card.character_book : null);

    return {
        name: asString(d.name ?? card.name),
        description: asString(d.description ?? card.description),
        personality: asString(d.personality ?? card.personality),
        scenario: asString(d.scenario ?? card.scenario),
        first_mes: asString(d.first_mes ?? card.first_mes),
        mes_example: asString(d.mes_example ?? card.mes_example),
        creator_notes: asString(d.creator_notes ?? card.creator_notes),
        system_prompt: asString(d.system_prompt ?? card.system_prompt),
        post_history_instructions: asString(d.post_history_instructions ?? card.post_history_instructions),
        alternate_greetings: asStringArray(d.alternate_greetings ?? card.alternate_greetings),
        tags: asStringArray(d.tags ?? card.tags),
        creator: asString(d.creator ?? card.creator),
        character_version: asString(d.character_version ?? card.character_version),
        character_book: rawBook ? JSON.parse(JSON.stringify(rawBook)) : null,
        extensions: JSON.parse(JSON.stringify(rawExt)),
        create_date: asString(card.create_date ?? d.create_date), // when SillyTavern brought it in
    };
}

module.exports = {
    MAX_INFLATE_BYTES,
    readCardFromPngBuffer,
    readCardFromPngFile,
    pictureHash,
    extractCardFields,
};
