/* zip.js — a tiny "stored" (uncompressed) ZIP writer. The frames are already
 * compressed (PNG/JPEG), so there's nothing to gain from deflating them. Entries
 * are kept as Blobs, so the browser can page big archives out to disk. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  class ZipWriter {
    constructor() { this.parts = []; this.central = []; this.offset = 0; }
    /** @param name path inside the zip  @param data Uint8Array or string */
    add(name, data) {
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      const nameB = new TextEncoder().encode(name);
      const crc = crc32(bytes), size = bytes.length;
      if (this.offset + size > 0xfffffff0) throw new Error('The archive is too large (over 4 GB). Try JPEG frames, a smaller size or a lower frame rate.');
      const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
      this.parts.push(lh.buffer, nameB, new Blob([bytes]));
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, nameB.length, true); ch.setUint32(38, name.endsWith('.sh') ? (0o100755 << 16) >>> 0 : 0, true); ch.setUint32(42, this.offset, true);
      this.central.push(ch.buffer, nameB);
      this.offset += 30 + nameB.length + size;
      this.count = (this.count || 0) + 1;
    }
    finish() {
      const cdSize = this.central.reduce((n, p) => n + (p.byteLength || p.length), 0);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.count, true); end.setUint16(10, this.count, true);
      end.setUint32(12, cdSize, true); end.setUint32(16, this.offset, true);
      return new Blob([...this.parts, ...this.central, end.buffer], { type: 'application/zip' });
    }
  }
  FL.ZipWriter = ZipWriter;
  FL.crc32 = crc32;
})();
