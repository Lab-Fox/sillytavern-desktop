'use strict';

const zlib = require('zlib');
const crypto = require('crypto');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Valid bit depths per PNG color type (ISO/IEC 15948).
const VALID_BIT_DEPTHS = {
    0: [1, 2, 4, 8, 16], // Grayscale
    2: [8, 16],          // Truecolor RGB
    3: [1, 2, 4, 8],     // Indexed-color
    4: [8, 16],          // Grayscale with alpha
    6: [8, 16],          // Truecolor with alpha
};

const CHANNELS_BY_COLOR_TYPE = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

// Adam7 interlace pass definitions.
const ADAM7_PASSES = [
    { xStart: 0, yStart: 0, xStep: 8, yStep: 8 },
    { xStart: 4, yStart: 0, xStep: 8, yStep: 8 },
    { xStart: 0, yStart: 4, xStep: 4, yStep: 8 },
    { xStart: 2, yStart: 0, xStep: 4, yStep: 4 },
    { xStart: 0, yStart: 2, xStep: 2, yStep: 4 },
    { xStart: 1, yStart: 0, xStep: 2, yStep: 2 },
    { xStart: 0, yStart: 1, xStep: 1, yStep: 2 },
];

// IEEE 802.3 CRC-32 lookup table for makeTestPng.
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([typeBuf, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([lenBuf, body, crcBuf]);
}

function parseTextChunk(data) {
    const nul = data.indexOf(0);
    if (nul < 1) return null;
    const keyword = data.subarray(0, nul).toString('latin1');
    const text = data.subarray(nul + 1).toString('latin1');
    return { type: 'tEXt', keyword, text };
}

function parseITXtChunk(data) {
    const nul1 = data.indexOf(0);
    if (nul1 < 1 || nul1 + 3 > data.length) return null;
    const keyword = data.subarray(0, nul1).toString('latin1');
    const compressionFlag = data[nul1 + 1];
    const compressionMethod = data[nul1 + 2];
    const nul2 = data.indexOf(0, nul1 + 3);
    if (nul2 === -1) return null;
    const nul3 = data.indexOf(0, nul2 + 1);
    if (nul3 === -1) return null;
    const textBytes = data.subarray(nul3 + 1);
    let text;
    if (compressionFlag === 1) {
        if (compressionMethod !== 0) return null;
        try {
            text = zlib.inflateSync(textBytes).toString('utf8');
        } catch {
            return null;
        }
    } else if (compressionFlag === 0) {
        text = textBytes.toString('utf8');
    } else {
        return null;
    }
    return { type: 'iTXt', keyword, text };
}

function parseChunks(buf) {
    const empty = {
        ok: false,
        error: 'Not a valid PNG buffer',
        ihdr: null,
        idatBuffers: [],
        plte: null,
        trns: null,
        textChunks: [],
        hasIend: false,
    };

    if (!Buffer.isBuffer(buf) || buf.length < 33) {
        return { ...empty, error: 'PNG buffer is missing or too short' };
    }
    if (!buf.subarray(0, 8).equals(PNG_SIG)) {
        return { ...empty, error: 'Missing PNG signature' };
    }

    let ihdr = null;
    const idatBuffers = [];
    let plte = null;
    let trns = null;
    const textChunks = [];
    let hasIend = false;

    let offset = 8;
    while (offset < buf.length) {
        if (offset + 12 > buf.length) {
            return { ok: false, error: 'Truncated PNG chunk header', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
        }
        const len = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
        const dataStart = offset + 8;
        const dataEnd = dataStart + len;
        if (dataEnd + 4 > buf.length) {
            return { ok: false, error: `Truncated PNG chunk: ${type}`, ihdr, idatBuffers, plte, trns, textChunks, hasIend };
        }
        const data = buf.subarray(dataStart, dataEnd);
        offset = dataEnd + 4;

        if (type === 'IHDR') {
            if (len !== 13) {
                return { ok: false, error: 'Invalid IHDR length', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            const width = data.readUInt32BE(0);
            const height = data.readUInt32BE(4);
            const bitDepth = data[8];
            const colorType = data[9];
            const compression = data[10];
            const filter = data[11];
            const interlace = data[12];

            if (width <= 0 || height <= 0 || width > 32768 || height > 32768) {
                return { ok: false, error: `Invalid PNG dimensions: ${width}x${height}`, ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            if (compression !== 0 || filter !== 0) {
                return { ok: false, error: 'Unsupported PNG compression or filter method', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            if (interlace !== 0 && interlace !== 1) {
                return { ok: false, error: 'Unsupported PNG interlace method', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            const allowedDepths = VALID_BIT_DEPTHS[colorType];
            if (!allowedDepths || !allowedDepths.includes(bitDepth)) {
                return { ok: false, error: `Unsupported PNG colorType=${colorType} bitDepth=${bitDepth}`, ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            ihdr = { width, height, bitDepth, colorType, compression, filter, interlace };
        } else if (type === 'IDAT') {
            idatBuffers.push(data);
        } else if (type === 'PLTE') {
            if (len === 0 || len % 3 !== 0) {
                return { ok: false, error: 'Invalid PLTE chunk', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
            }
            plte = data;
        } else if (type === 'tRNS') {
            trns = data;
        } else if (type === 'tEXt') {
            const parsed = parseTextChunk(data);
            if (parsed) textChunks.push(parsed);
        } else if (type === 'iTXt') {
            const parsed = parseITXtChunk(data);
            if (parsed) textChunks.push(parsed);
        } else if (type === 'IEND') {
            hasIend = true;
            break;
        }
    }

    if (!ihdr) {
        return { ok: false, error: 'Missing IHDR chunk', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
    }
    if (ihdr.colorType === 3 && !plte) {
        return { ok: false, error: 'Indexed PNG missing PLTE chunk', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
    }
    if (idatBuffers.length === 0) {
        return { ok: false, error: 'Missing IDAT image data', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
    }
    if (!hasIend) {
        return { ok: false, error: 'Missing IEND chunk (truncated file)', ihdr, idatBuffers, plte, trns, textChunks, hasIend };
    }

    return { ok: true, ihdr, idatBuffers, plte, trns, textChunks, hasIend };
}

function asParsed(parsedOrBuf) {
    if (Buffer.isBuffer(parsedOrBuf)) return parseChunks(parsedOrBuf);
    if (parsedOrBuf && typeof parsedOrBuf === 'object' && 'ok' in parsedOrBuf) return parsedOrBuf;
    return { ok: false, error: 'Invalid PNG input' };
}

function normalizeStringArray(val) {
    if (Array.isArray(val)) {
        return val.map(v => String(v ?? '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
        return [val.trim()];
    }
    return [];
}

function extractCardJson(parsedOrBuf) {
    const parsed = asParsed(parsedOrBuf);
    if (!parsed.ok) return { ok: false, error: parsed.error || 'Invalid PNG' };

    const chunks = parsed.textChunks || [];
    let chunk = chunks.find(c => c.keyword.toLowerCase() === 'ccv3');
    if (!chunk) {
        chunk = chunks.find(c => c.keyword.toLowerCase() === 'chara');
    }
    if (!chunk) {
        return { ok: false, error: 'No character metadata chunk (ccv3/chara) found' };
    }

    let raw;
    try {
        const cleaned = String(chunk.text || '').replace(/\s+/g, '');
        const jsonStr = Buffer.from(cleaned, 'base64').toString('utf8');
        raw = JSON.parse(jsonStr);
    } catch (err) {
        return { ok: false, error: `Invalid character JSON: ${err.message}` };
    }

    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Character metadata is not an object' };
    }

    const d = (raw.data && typeof raw.data === 'object') ? raw.data : raw;
    const spec = raw.spec || (raw.data ? 'chara_card_v2' : 'chara_card_v1');

    return {
        ok: true,
        spec: String(spec),
        name: String(d.name ?? raw.name ?? ''),
        nickname: String(d.nickname ?? ''),
        description: String(d.description ?? raw.description ?? ''),
        personality: String(d.personality ?? raw.personality ?? ''),
        scenario: String(d.scenario ?? raw.scenario ?? ''),
        first_mes: String(d.first_mes ?? raw.first_mes ?? ''),
        mes_example: String(d.mes_example ?? raw.mes_example ?? ''),
        creator_notes: String(d.creator_notes ?? raw.creator_notes ?? ''),
        creator: String(d.creator ?? raw.creator ?? ''),
        tags: normalizeStringArray(d.tags ?? raw.tags),
        alternate_greetings: Array.isArray(d.alternate_greetings)
            ? d.alternate_greetings.map(g => String(g ?? ''))
            : [],
        source: normalizeStringArray(d.source),
        assets: Array.isArray(d.assets) ? d.assets : [],
        extensions: (d.extensions && typeof d.extensions === 'object' && !Array.isArray(d.extensions))
            ? d.extensions
            : {},
        raw,
    };
}

function idatHash(parsedOrBuf) {
    const parsed = asParsed(parsedOrBuf);
    if (!parsed.ok) return null;
    const h = crypto.createHash('sha256');
    const { width, height, bitDepth, colorType } = parsed.ihdr;
    h.update(`${width},${height},${bitDepth},${colorType};`);
    if (parsed.plte) {
        h.update('PLTE:');
        h.update(parsed.plte);
    }
    if (parsed.trns) {
        h.update('tRNS:');
        h.update(parsed.trns);
    }
    h.update('IDAT:');
    for (const part of parsed.idatBuffers) {
        h.update(part);
    }
    return h.digest('hex');
}

function paethPredictor(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
}

function unfilterPass(raw, offset, w, h, bpp, rowBytes) {
    const stride = rowBytes;
    const scanlines = new Uint8Array(h * stride);
    let pos = offset;
    for (let y = 0; y < h; y++) {
        if (pos + 1 + stride > raw.length) {
            return { ok: false, error: 'Inflated PNG data is shorter than expected' };
        }
        const filterType = raw[pos++];
        const rowOut = y * stride;
        const prevRowOut = (y - 1) * stride;

        if (filterType === 0) {
            scanlines.set(raw.subarray(pos, pos + stride), rowOut);
        } else if (filterType === 1) {
            for (let i = 0; i < stride; i++) {
                const a = i >= bpp ? scanlines[rowOut + i - bpp] : 0;
                scanlines[rowOut + i] = (raw[pos + i] + a) & 0xff;
            }
        } else if (filterType === 2) {
            for (let i = 0; i < stride; i++) {
                const b = y > 0 ? scanlines[prevRowOut + i] : 0;
                scanlines[rowOut + i] = (raw[pos + i] + b) & 0xff;
            }
        } else if (filterType === 3) {
            for (let i = 0; i < stride; i++) {
                const a = i >= bpp ? scanlines[rowOut + i - bpp] : 0;
                const b = y > 0 ? scanlines[prevRowOut + i] : 0;
                scanlines[rowOut + i] = (raw[pos + i] + ((a + b) >>> 1)) & 0xff;
            }
        } else if (filterType === 4) {
            for (let i = 0; i < stride; i++) {
                const a = i >= bpp ? scanlines[rowOut + i - bpp] : 0;
                const b = y > 0 ? scanlines[prevRowOut + i] : 0;
                const c = (y > 0 && i >= bpp) ? scanlines[prevRowOut + i - bpp] : 0;
                scanlines[rowOut + i] = (raw[pos + i] + paethPredictor(a, b, c)) & 0xff;
            }
        } else {
            return { ok: false, error: `Invalid PNG scanline filter type: ${filterType}` };
        }
        pos += stride;
    }
    return { ok: true, scanlines, nextOffset: pos };
}

function writePassToRgba(scanlines, rgba, fullW, passW, passH, xStart, yStart, xStep, yStep, ihdr, plte, trns) {
    const { bitDepth, colorType } = ihdr;
    const channels = CHANNELS_BY_COLOR_TYPE[colorType];
    const rowBytes = Math.ceil((passW * channels * bitDepth) / 8);
    const maxSample = (1 << bitDepth) - 1;
    const scaleTo255 = (val) => (bitDepth === 8 ? val : bitDepth === 16 ? (val >>> 8) : Math.round((val * 255) / maxSample));

    const trnsGray = (colorType === 0 && trns && trns.length >= 2) ? trns.readUInt16BE(0) : -1;
    const trnsRgb = (colorType === 2 && trns && trns.length >= 6)
        ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
        : null;

    for (let py = 0; py < passH; py++) {
        const y = yStart + py * yStep;
        const rowOffset = py * rowBytes;
        for (let px = 0; px < passW; px++) {
            const x = xStart + px * xStep;
            const outIdx = (y * fullW + x) * 4;
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 255;

            if (colorType === 0) {
                let sample;
                if (bitDepth === 16) {
                    const p = rowOffset + px * 2;
                    sample = (scanlines[p] << 8) | scanlines[p + 1];
                } else if (bitDepth === 8) {
                    sample = scanlines[rowOffset + px];
                } else {
                    const bitPos = px * bitDepth;
                    const byteVal = scanlines[rowOffset + (bitPos >>> 3)];
                    const shift = 8 - bitDepth - (bitPos & 7);
                    sample = (byteVal >>> shift) & maxSample;
                }
                const gray = scaleTo255(sample);
                r = g = b = gray;
                if (trnsGray >= 0 && sample === trnsGray) a = 0;
            } else if (colorType === 2) {
                if (bitDepth === 16) {
                    const p = rowOffset + px * 6;
                    const rs = (scanlines[p] << 8) | scanlines[p + 1];
                    const gs = (scanlines[p + 2] << 8) | scanlines[p + 3];
                    const bs = (scanlines[p + 4] << 8) | scanlines[p + 5];
                    r = rs >>> 8;
                    g = gs >>> 8;
                    b = bs >>> 8;
                    if (trnsRgb && rs === trnsRgb[0] && gs === trnsRgb[1] && bs === trnsRgb[2]) a = 0;
                } else {
                    const p = rowOffset + px * 3;
                    r = scanlines[p];
                    g = scanlines[p + 1];
                    b = scanlines[p + 2];
                    if (trnsRgb && r === trnsRgb[0] && g === trnsRgb[1] && b === trnsRgb[2]) a = 0;
                }
            } else if (colorType === 3) {
                let idx;
                if (bitDepth === 8) {
                    idx = scanlines[rowOffset + px];
                } else {
                    const bitPos = px * bitDepth;
                    const byteVal = scanlines[rowOffset + (bitPos >>> 3)];
                    const shift = 8 - bitDepth - (bitPos & 7);
                    idx = (byteVal >>> shift) & maxSample;
                }
                const pOff = idx * 3;
                if (pOff + 2 < plte.length) {
                    r = plte[pOff];
                    g = plte[pOff + 1];
                    b = plte[pOff + 2];
                }
                if (trns && idx < trns.length) {
                    a = trns[idx];
                }
            } else if (colorType === 4) {
                if (bitDepth === 16) {
                    const p = rowOffset + px * 4;
                    r = g = b = scanlines[p];
                    a = scanlines[p + 2];
                } else {
                    const p = rowOffset + px * 2;
                    r = g = b = scanlines[p];
                    a = scanlines[p + 1];
                }
            } else if (colorType === 6) {
                if (bitDepth === 16) {
                    const p = rowOffset + px * 8;
                    r = scanlines[p];
                    g = scanlines[p + 2];
                    b = scanlines[p + 4];
                    a = scanlines[p + 6];
                } else {
                    const p = rowOffset + px * 4;
                    r = scanlines[p];
                    g = scanlines[p + 1];
                    b = scanlines[p + 2];
                    a = scanlines[p + 3];
                }
            }

            rgba[outIdx] = r;
            rgba[outIdx + 1] = g;
            rgba[outIdx + 2] = b;
            rgba[outIdx + 3] = a;
        }
    }
}

function decodePixels(parsedOrBuf, opts = {}) {
    const maxPixels = opts.maxPixels ?? 16_000_000;
    const parsed = asParsed(parsedOrBuf);
    if (!parsed.ok) return { ok: false, error: parsed.error || 'Invalid PNG' };

    const { ihdr, idatBuffers, plte, trns } = parsed;
    const { width, height, bitDepth, colorType, interlace } = ihdr;
    if (width * height > maxPixels) {
        return { ok: false, error: `PNG dimensions exceed limit (${width}x${height})` };
    }

    let raw;
    try {
        raw = zlib.inflateSync(Buffer.concat(idatBuffers));
    } catch (err) {
        return { ok: false, error: `Failed to decompress PNG image data: ${err.message}` };
    }

    const channels = CHANNELS_BY_COLOR_TYPE[colorType];
    const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
    const rgba = new Uint8Array(width * height * 4);

    if (interlace === 0) {
        const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
        const res = unfilterPass(raw, 0, width, height, bpp, rowBytes);
        if (!res.ok) return res;
        writePassToRgba(res.scanlines, rgba, width, width, height, 0, 0, 1, 1, ihdr, plte, trns);
    } else {
        let offset = 0;
        for (const pass of ADAM7_PASSES) {
            if (width <= pass.xStart || height <= pass.yStart) continue;
            const passW = Math.ceil((width - pass.xStart) / pass.xStep);
            const passH = Math.ceil((height - pass.yStart) / pass.yStep);
            if (passW <= 0 || passH <= 0) continue;
            const rowBytes = Math.ceil((passW * channels * bitDepth) / 8);
            const res = unfilterPass(raw, offset, passW, passH, bpp, rowBytes);
            if (!res.ok) return res;
            writePassToRgba(res.scanlines, rgba, width, passW, passH, pass.xStart, pass.yStart, pass.xStep, pass.yStep, ihdr, plte, trns);
            offset = res.nextOffset;
        }
    }

    return { ok: true, width, height, rgba };
}

function computeVisualStats(rgba, width, height) {
    // 64-bit dHash over a 9x8 area-averaged luminance grid.
    const gridW = 9;
    const gridH = 8;
    const grid = new Float64Array(gridW * gridH);
    for (let gy = 0; gy < gridH; gy++) {
        const y0 = Math.floor((gy * height) / gridH);
        const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / gridH));
        for (let gx = 0; gx < gridW; gx++) {
            const x0 = Math.floor((gx * width) / gridW);
            const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / gridW));
            let sum = 0;
            let count = 0;
            const stepY = Math.max(1, Math.floor((y1 - y0) / 16));
            const stepX = Math.max(1, Math.floor((x1 - x0) / 16));
            for (let y = y0; y < y1; y += stepY) {
                for (let x = x0; x < x1; x += stepX) {
                    const idx = (y * width + x) * 4;
                    const a = rgba[idx + 3] / 255;
                    const lum = (0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]) * a;
                    sum += lum;
                    count++;
                }
            }
            grid[gy * gridW + gx] = count > 0 ? sum / count : 0;
        }
    }

    let hi = 0;
    let lo = 0;
    let bitIndex = 0;
    for (let gy = 0; gy < gridH; gy++) {
        for (let gx = 0; gx < 8; gx++) {
            const bit = grid[gy * gridW + gx] < grid[gy * gridW + gx + 1] ? 1 : 0;
            if (bitIndex < 32) {
                hi = ((hi << 1) | bit) >>> 0;
            } else {
                lo = ((lo << 1) | bit) >>> 0;
            }
            bitIndex++;
        }
    }
    const dHash = hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');

    // Sample up to 128x128 evenly spaced pixels for color/blank statistics.
    const maxDim = 128;
    const sampleW = Math.min(width, maxDim);
    const sampleH = Math.min(height, maxDim);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let opaqueCount = 0;
    let transparentCount = 0;
    let lumSum = 0;
    let lumSqSum = 0;
    let totalSamples = 0;
    const buckets = new Map();
    let maxBucket = 0;

    for (let sy = 0; sy < sampleH; sy++) {
        const y = sampleH === height ? sy : Math.floor(((sy + 0.5) * height) / sampleH);
        for (let sx = 0; sx < sampleW; sx++) {
            const x = sampleW === width ? sx : Math.floor(((sx + 0.5) * width) / sampleW);
            const idx = (y * width + x) * 4;
            const r = rgba[idx];
            const g = rgba[idx + 1];
            const b = rgba[idx + 2];
            const a = rgba[idx + 3];
            totalSamples++;

            if (a < 10) {
                transparentCount++;
                lumSum += 0;
                lumSqSum += 0;
            } else {
                opaqueCount++;
                rSum += r;
                gSum += g;
                bSum += b;
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                lumSum += lum;
                lumSqSum += lum * lum;
            }

            const key = ((r >>> 3) << 15) | ((g >>> 3) << 10) | ((b >>> 3) << 5) | (a >>> 3);
            const nextCount = (buckets.get(key) || 0) + 1;
            buckets.set(key, nextCount);
            if (nextCount > maxBucket) maxBucket = nextCount;
        }
    }

    const meanRgb = opaqueCount > 0
        ? [Math.round(rSum / opaqueCount), Math.round(gSum / opaqueCount), Math.round(bSum / opaqueCount)]
        : [0, 0, 0];
    const meanLum = totalSamples > 0 ? lumSum / totalSamples : 0;
    const rawVar = totalSamples > 0 ? (lumSqSum / totalSamples) - (meanLum * meanLum) : 0;
    const variance = rawVar < 1e-9 ? 0 : rawVar;
    const stdDev = Math.sqrt(variance);
    const transparentRatio = totalSamples > 0 ? transparentCount / totalSamples : 1;
    const dominantRatio = totalSamples > 0 ? maxBucket / totalSamples : 1;

    return { dHash, meanRgb, stdDev, transparentRatio, dominantRatio };
}

function hammingHex64(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 16 || b.length !== 16) {
        return 64;
    }
    const aHi = parseInt(a.slice(0, 8), 16) >>> 0;
    const bHi = parseInt(b.slice(0, 8), 16) >>> 0;
    const aLo = parseInt(a.slice(8, 16), 16) >>> 0;
    const bLo = parseInt(b.slice(8, 16), 16) >>> 0;
    if (Number.isNaN(aHi) || Number.isNaN(bHi) || Number.isNaN(aLo) || Number.isNaN(bLo)) {
        return 64;
    }
    let x1 = (aHi ^ bHi) >>> 0;
    let x2 = (aLo ^ bLo) >>> 0;
    let dist = 0;
    while (x1) {
        x1 &= x1 - 1;
        dist++;
    }
    while (x2) {
        x2 &= x2 - 1;
        dist++;
    }
    return dist;
}

function fingerprintBuffer(buf, opts = {}) {
    const parsed = parseChunks(buf);
    if (!parsed.ok) {
        return { ok: false, error: parsed.error };
    }
    const hash = idatHash(parsed);
    const decoded = decodePixels(parsed, opts);
    if (!decoded.ok) {
        return { ok: false, error: decoded.error, width: parsed.ihdr.width, height: parsed.ihdr.height };
    }
    const stats = computeVisualStats(decoded.rgba, decoded.width, decoded.height);
    return {
        ok: true,
        width: decoded.width,
        height: decoded.height,
        idatHash: hash,
        dHash: stats.dHash,
        meanRgb: stats.meanRgb,
        stdDev: stats.stdDev,
        transparentRatio: stats.transparentRatio,
        dominantRatio: stats.dominantRatio,
    };
}

function makeTestPng(width, height, pixelFn, textChunks = {}) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const stride = width * 4;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        const rowStart = y * (stride + 1);
        raw[rowStart] = 0; // filter None
        for (let x = 0; x < width; x++) {
            const [r, g, b, a] = pixelFn(x, y, width, height);
            const p = rowStart + 1 + x * 4;
            raw[p] = r & 0xff;
            raw[p + 1] = g & 0xff;
            raw[p + 2] = b & 0xff;
            raw[p + 3] = (a === undefined ? 255 : a) & 0xff;
        }
    }

    const chunks = [PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw))];
    for (const [key, value] of Object.entries(textChunks || {})) {
        const data = Buffer.concat([
            Buffer.from(String(key), 'latin1'),
            Buffer.from([0]),
            Buffer.from(String(value), 'latin1'),
        ]);
        chunks.push(makeChunk('tEXt', data));
    }
    chunks.push(makeChunk('IEND', Buffer.alloc(0)));
    return Buffer.concat(chunks);
}

module.exports = {
    PNG_SIG,
    parseChunks,
    extractCardJson,
    idatHash,
    decodePixels,
    computeVisualStats,
    hammingHex64,
    fingerprintBuffer,
    makeTestPng,
};
