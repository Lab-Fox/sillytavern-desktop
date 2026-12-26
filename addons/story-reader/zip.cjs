'use strict';

const zlib = require('zlib');

// Standard IEEE 802.3 CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

// Fixed DOS date/time: 2026-01-01 00:00:00
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const UTF8_FLAG = 0x0800;

function buildZipBuffer(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of Array.isArray(entries) ? entries : []) {
        const nameBuf = Buffer.from(String(entry.name || ''), 'utf8');
        const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data ?? ''), 'utf8');
        const checksum = crc32(rawBuf);
        const useStore = Boolean(entry.store);
        const method = useStore ? 0 : 8;
        const bodyBuf = useStore ? rawBuf : zlib.deflateRawSync(rawBuf, { level: 6 });

        // Local file header (30 bytes + name)
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0); // signature
        lh.writeUInt16LE(20, 4);         // version needed
        lh.writeUInt16LE(UTF8_FLAG, 6);  // flags (UTF-8)
        lh.writeUInt16LE(method, 8);     // compression method
        lh.writeUInt16LE(DOS_TIME, 10);
        lh.writeUInt16LE(DOS_DATE, 12);
        lh.writeUInt32LE(checksum, 14);
        lh.writeUInt32LE(bodyBuf.length, 18);
        lh.writeUInt32LE(rawBuf.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        lh.writeUInt16LE(0, 28);         // extra field length (0 required for EPUB mimetype)

        localParts.push(lh, nameBuf, bodyBuf);

        // Central directory header (46 bytes + name)
        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0); // signature
        ch.writeUInt16LE(20, 4);         // version made by
        ch.writeUInt16LE(20, 6);         // version needed
        ch.writeUInt16LE(UTF8_FLAG, 8);
        ch.writeUInt16LE(method, 10);
        ch.writeUInt16LE(DOS_TIME, 12);
        ch.writeUInt16LE(DOS_DATE, 14);
        ch.writeUInt32LE(checksum, 16);
        ch.writeUInt32LE(bodyBuf.length, 20);
        ch.writeUInt32LE(rawBuf.length, 24);
        ch.writeUInt16LE(nameBuf.length, 28);
        ch.writeUInt16LE(0, 30);         // extra length
        ch.writeUInt16LE(0, 32);         // comment length
        ch.writeUInt16LE(0, 34);         // disk start
        ch.writeUInt16LE(0, 36);         // internal attrs
        ch.writeUInt32LE(0, 38);         // external attrs
        ch.writeUInt32LE(offset, 42);    // local header offset

        centralParts.push(ch, nameBuf);
        offset += lh.length + nameBuf.length + bodyBuf.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, eocd]);
}

module.exports = {
    crc32,
    buildZipBuffer,
};
