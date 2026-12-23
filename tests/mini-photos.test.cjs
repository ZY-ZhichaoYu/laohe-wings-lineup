'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {checkPortrait,staleCards} = require('../scripts/mini-photos.cjs');
const hash = bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,16);
const approved = Object.values(require('../media/mini-kits.json'))[0];
const webp = Buffer.from(approved.image,'base64');

test('a correct digest alone cannot admit WebP or a renamed WebP into the WeChat package',()=>{
  const file = 'generated/cards/'+hash(webp);
  assert.throws(()=>checkPortrait(file+'.webp',webp),/verified JPEG/);
  assert.throws(()=>checkPortrait(file+'.jpg',webp),/verified JPEG/);
  const {teams} = require('../miniprogram/generated/roster');
  const jpeg = fs.readFileSync(path.join(__dirname,'../miniprogram',teams['wings-8'].starters[0].cover));
  checkPortrait('generated/cards/'+hash(jpeg)+'.jpg',jpeg);
  const truncated = jpeg.subarray(0,-8);
  assert.throws(()=>checkPortrait('generated/cards/'+hash(truncated)+'.jpg',truncated),/verified JPEG/);
  assert.throws(()=>checkPortrait(file+'.jpg',jpeg),/verified JPEG/);
});

test('only verified obsolete card exports can be retired, never edits or extra photos',t=>{
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'laohe-photo-')));
  const dir = path.join(root,'generated','cards');
  const exported = hash(webp)+'.webp';
  const original = path.join(dir,exported);
  const extra = path.join(dir,'my-photo.jpg');
  fs.mkdirSync(dir,{recursive:true});
  t.after(()=>{
    for (const file of [extra,original]) if(fs.existsSync(file)) fs.unlinkSync(file);
    for (const folder of [dir,path.dirname(dir),root]) fs.rmdirSync(folder);
  });
  fs.writeFileSync(original,webp);
  assert.deepEqual(staleCards(root,new Set(['generated/cards/'+exported])),[]);
  assert.deepEqual(staleCards(root,new Set()),[original]);
  fs.writeFileSync(extra,webp);
  assert.throws(()=>staleCards(root,new Set()),/unexpected card/);
  assert.deepEqual(fs.readFileSync(extra),webp);
  fs.unlinkSync(extra);
  fs.appendFileSync(original,'edited');
  assert.throws(()=>staleCards(root,new Set()),/unexpected card/);
  assert.equal(fs.statSync(original).size,webp.length+6);
});
