// Builds a webOS .ipk from dist/ with Node's stdlib only (no ares-cli and its
// dependency tree). An ipk is an `ar` archive: debian-binary, control.tar.gz,
// data.tar.gz, the same layout ares-package produces.
import { gzipSync } from 'node:zlib';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const appinfo = JSON.parse(readFileSync('dist/appinfo.json', 'utf8'));
const { id, version } = appinfo;
const MTIME = 1700000000; // fixed for reproducible builds

function tarHeader(name, size, type, mode) {
  const h = Buffer.alloc(512);
  let prefix = '';
  if (Buffer.byteLength(name) > 100) { const i = name.lastIndexOf('/', 154); prefix = name.slice(0, i); name = name.slice(i + 1); }
  h.write(name, 0, 100);
  h.write(mode.toString(8).padStart(7, '0') + '\0', 100);
  h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write(size.toString(8).padStart(11, '0') + '\0', 124);
  h.write(MTIME.toString(8).padStart(11, '0') + '\0', 136);
  h.write('        ', 148); h.write(type, 156);
  h.write('ustar\0' + '00', 257); h.write('root', 265); h.write('root', 297);
  h.write(prefix, 345, 155);
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return h;
}
function tar(entries) { // entries: [path, Buffer|null(dir)]
  const parts = [];
  for (const [p, data] of entries) {
    if (data === null) { parts.push(tarHeader(p.endsWith('/') ? p : p + '/', 0, '5', 0o755)); continue; }
    parts.push(tarHeader(p, data.length, '0', 0o644), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts), { level: 9 });
}
function walk(dir, base, out) {
  for (const n of readdirSync(dir).sort()) {
    const full = join(dir, n), rel = './' + posix.join(base, n);
    if (statSync(full).isDirectory()) { out.push([rel, null]); walk(full, rel, out); }
    else out.push([rel, readFileSync(full)]);
  }
  return out;
}
function ar(files) {
  const parts = [Buffer.from('!<arch>\n')];
  for (const [name, data] of files) {
    // dpkg-deb style member names: no trailing slash
    const h = name.padEnd(16) + String(MTIME).padEnd(12) + '0     0     100644  ' + String(data.length).padEnd(10) + '`\n';
    parts.push(Buffer.from(h), data);
    if (data.length % 2) parts.push(Buffer.from('\n'));
  }
  return Buffer.concat(parts);
}

const appDir = `usr/palm/applications/${id}`;
const data = [['.', null], ['./usr', null], ['./usr/palm', null], ['./usr/palm/applications', null], ['./' + appDir, null]];
walk('dist', './' + appDir, data);
const size = data.reduce((n, [, d]) => n + (d ? d.length : 0), 0);
const control = `Package: ${id}\nVersion: ${version}\nSection: misc\nPriority: optional\nArchitecture: all\nInstalled-Size: ${size}\nMaintainer: ${appinfo.vendor}\nDescription: ${appinfo.title}\nwebOS-Package-Format-Version: 2\nwebOS-Packager-Version: x.y.x\n`;

mkdirSync('out', { recursive: true });
const file = `out/${id}_${version}_all.ipk`;
writeFileSync(file, ar([
  ['debian-binary', Buffer.from('2.0\n')],
  ['control.tar.gz', tar([['.', null], ['./control', Buffer.from(control)]])],
  ['data.tar.gz', tar(data)],
]));
console.log(`packaged ${file} (${(statSync(file).size / 1024).toFixed(0)} KB)`);
