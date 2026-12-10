'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const lineup = fs.readFileSync(path.join(__dirname, '../assets/lineup.js'), 'utf8');
const functions = lineup.slice(lineup.indexOf('async function portraitImageType('), lineup.indexOf('async function prepareMemberPortrait('));
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const jpeg = Buffer.from('ffd8ffe0', 'hex');
const webp = Buffer.from('RIFF....WEBP');

function fixture() {
  const decodedTypes = [];
  const context = vm.createContext({
    async loadImageElementFromFile(file) {
      decodedTypes.push(file.type);
      return { naturalWidth: 240, naturalHeight: 320 };
    },
    document: { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }) }) },
    canvasToJpegFile: async () => new Blob(['jpeg fixture'], { type: 'image/jpeg' })
  });
  vm.runInContext(functions, context);
  return { context, decodedTypes };
}

test('picker files with missing or generic MIME use their actual JPEG, PNG or WebP type for decoding', async () => {
  const {context, decodedTypes} = fixture();
  for (const type of ['', 'application/octet-stream']) {
    for (const [header, actualType] of [[jpeg,'image/jpeg'], [png,'image/png'], [webp,'image/webp']]) {
      const file = new Blob([header], {type});
      const result = await context.preparePortraitFile(file);
      assert.equal(decodedTypes.at(-1), actualType);
      assert.equal(result.type, 'image/jpeg');
    }
  }
});

test('unsupported signatures, truncated photos, empty files and oversized inputs cannot be submitted', async () => {
  const {context, decodedTypes} = fixture();
  for (const bytes of [Buffer.from('GIF89a'), Buffer.from('RIFF....WAVE'), Buffer.from([255,216])]) {
    await assert.rejects(context.preparePortraitFile(new Blob([bytes], {type:'image/jpeg'})), /无法识别/);
  }
  await assert.rejects(context.preparePortraitFile(new Blob()), /12 MB/);
  await assert.rejects(context.preparePortraitFile({size:12*1024*1024+1}), /12 MB/);
  assert.equal(decodedTypes.length, 0);
  context.loadImageElementFromFile = async () => { throw Error('decode failed'); };
  await assert.rejects(context.preparePortraitFile(new Blob([png])), /文件是否完整/);
});

test('older file pickers can read the header with FileReader when Blob.arrayBuffer is unavailable', async () => {
  const {context} = fixture();
  const file = { slice(start, end) { assert.deepEqual([start,end], [0,12]); return {}; } };
  context.FileReader = class {
    readAsArrayBuffer() {
      this.result = Uint8Array.from(webp).buffer;
      this.onload();
    }
  };
  assert.equal(await context.portraitImageType(file), 'image/webp');
});
