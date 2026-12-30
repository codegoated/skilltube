import { crc32, deflateRawSync } from 'node:zlib';

/** Minimal ZIP writer. entries: { 'folder/file': string | Buffer } */
export function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, value] of Object.entries(entries)) {
    const raw = Buffer.from(value), data = deflateRawSync(raw), n = Buffer.from(name);
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8);
    h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
    local.push(Buffer.from('PK\x03\x04', 'latin1'), h, n, data);
    const tail = Buffer.alloc(14); tail.writeUInt32LE((0o644 << 16) >>> 0, 6); tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x03', 'latin1'), h, tail.subarray(0, 14), n);
    offset += 30 + n.length + data.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(entries).length;
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, c, end]);
}
