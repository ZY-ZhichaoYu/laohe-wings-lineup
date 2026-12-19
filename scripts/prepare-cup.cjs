'use strict';
// The source archive stores cup artwork as base64. Production builds serve
// decoded WebPs. Refuse to clobber edits or follow links in generated output.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const input = path.join(root, 'media', 'cup26');
const output = path.join(root, 'assets', 'cup26');
fs.mkdirSync(output, { recursive: true });
if (fs.realpathSync(output) !== path.join(fs.realpathSync(root), 'assets', 'cup26')) {
  throw new Error('Unexpected cup output directory');
}
for (const source of fs.readdirSync(input)) {
  if (!/^(?:(?:blue|red)-\d+|legacy-\d+-(?:home|away)|coach|final-\d+|memory-\d+-(?:home|away|front|side))\.webp\.b64$/.test(source)) continue;
  const file = path.join(output, source.slice(0, -4));
  const text = fs.readFileSync(path.join(input, source), 'utf8').trim();
  const bytes = Buffer.from(text, 'base64');
  if (text !== bytes.toString('base64') || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) + 8 !== bytes.length) {
    throw new Error('Invalid cup artwork: ' + source);
  }
  if (!fs.existsSync(file)) fs.writeFileSync(file, bytes, { flag: 'wx' });
  else if (fs.lstatSync(file).isSymbolicLink() || !fs.readFileSync(file).equals(bytes)) {
    throw new Error('Conflicting generated WebP, back up your changes first: ' + file);
  }
}
