'use strict';
// DevTools can render local WebP files that the uploader silently excludes.
// https://developers.weixin.qq.com/miniprogram/dev/framework/structure.html
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const digest = bytes => createHash('sha256').update(bytes).digest('hex').slice(0,16);
const cardPath = /^generated\/cards\/([0-9a-f]{16})\.jpg$/;

function checkPortrait(file,bytes) {
  const match = cardPath.exec(file);
  if (!match || match[1] !== digest(bytes) || bytes.length < 4 ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length-2) !== 0xffd9) {
    throw Error('Expected a verified JPEG for the WeChat package: '+file);
  }
}

function encodeCards(previews) {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const data = execFileSync(python,[path.join(__dirname,'mini-jpeg.py')],{
    input:JSON.stringify(previews.map(bytes=>bytes.toString('base64'))),
    encoding:'utf8',maxBuffer:8*1024*1024
  });
  const images = JSON.parse(data);
  if (!Array.isArray(images) || images.length !== previews.length) throw Error('Incomplete JPEG set');
  return images.map(image=>{
    const bytes = Buffer.from(image,'base64');
    const file = 'generated/cards/'+digest(bytes)+'.jpg';
    checkPortrait(file,bytes);
    return {file,bytes};
  });
}

// A folder forced into the package may contain only the current, verified cards.
// Preserve hand edits, unknown files and links by stopping before cleanup.
function staleCards(root,keep) {
  const dir = path.join(root,'generated','cards');
  if (!fs.existsSync(dir)) return [];
  if (fs.realpathSync(dir) !== dir) throw Error('Unexpected card directory link');
  const stale = [];
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir,name);
    if (!/^[0-9a-f]{16}\.(webp|jpg)$/.test(name) || !fs.lstatSync(file).isFile() ||
        digest(fs.readFileSync(file)) !== name.slice(0,16)) throw Error('Check unexpected card: '+file);
    if (!keep.has('generated/cards/'+name)) stale.push(file);
  }
  return stale;
}
module.exports = {encodeCards,checkPortrait,staleCards};
