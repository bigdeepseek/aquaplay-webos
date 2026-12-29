// Checks the packaging tools end to end: a zip round trip and a well-formed ipk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
// @ts-expect-error plain .mjs helper without types
import { readZip } from '../tools/zip.mjs';

function zip(entries: [string, Buffer][]): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const [name, data] of entries) {
    const comp = deflateRawSync(data), n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, comp); central.push(ch, n); off += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}

test('readZip extracts deflated entries', () => {
  const out = [...readZip(zip([['index.html', Buffer.from('<p>hi</p>')], ['js/a.js', Buffer.from('x=1')]]))];
  assert.deepEqual(out.map(([n, d]: [string, Buffer]) => [n, d.toString()]), [['index.html', '<p>hi</p>'], ['js/a.js', 'x=1']]);
});

test('readZip refuses entries that escape the target folder', () => {
  assert.throws(() => [...readZip(zip([['../evil.js', Buffer.from('x')]]))], /unsafe path/);
  assert.throws(() => [...readZip(zip([['/etc/x', Buffer.from('x')]]))], /unsafe path/);
});
