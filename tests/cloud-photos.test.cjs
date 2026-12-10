'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.resolve(__dirname, '../assets/lineup.js'), 'utf8');
const fileID = 'cloud://team.bucket/uploads/players/9-away.jpg';
function device(services = {}) {
  const c = {
    cloudSyncState: { initialized: true, app: services }, cloudImageUrlCache: new Map(),
    pendingCloudImageRefreshes: new Map(), cloudImageFileIdByUrl: new Map(),
    CLOUD_IMAGE_REFERENCE_TTL_MS: 300000, isCloudBaseSyncHost: () => true, renderAll() {},
    updateSyncStatus() {}, buildCloudImagePath: () => 'uploads/players/9-away.jpg',
    preparePortraitFile: async f => f, readFileAsDataUrl: () => { throw Error('unexpected inline fallback'); },
    getCloudErrorMessage: e => e.message, console: { warn() {} }
  };
  vm.createContext(c);
  const names = ['parseCloudImageReference','createCloudImageReference','isCloudImageUrlFresh','refreshCloudImageUrl',
    'getFreshCloudImageUrl','getTempFileUrlFromResponse','resolveImageSource','uploadImageToCloudStorage','getUploadImageSource'];
  for (const name of names) vm.runInContext(code.match(new RegExp('^(?:async )?function ' + name + '\\([^]*?^\\}', 'm'))[0], c);
  return c;
}
test('uploaded photos survive independent device sessions even when anonymous URL signing is unavailable', async () => {
  const editor = device({ uploadFile: async () => ({ fileID }), getTempFileURL: async () => { throw Error('signing unavailable'); } });
  const saved = await editor.getUploadImageSource({ name: 'portrait.jpg' });
  const viewer = device({ getTempFileURL: async () => { throw Error('denied'); } });
  const bytes = 'data:image/jpeg;base64,cG9ydHJhaXQ=';
  let requested = 0;
  viewer.proxyImageAsDataUrl = async (url, options) => {
    assert.equal(options.fileID, fileID);
    assert.equal(url, '');
    requested++;
    return bytes;
  };
  for (const value of [saved, fileID]) {
    const ref = viewer.parseCloudImageReference(value);
    assert.equal(ref.fileID, fileID);
    viewer.resolveImageSource(value);
  }
  await new Promise(setImmediate);
  assert.equal(requested, 1);
  assert.equal(viewer.resolveImageSource(saved), bytes);
  assert.equal(viewer.resolveImageSource(fileID), bytes);
});
test('expired cached links refresh without losing the persisted identity or rebinding a remote custom photo', async () => {
  const next = 'https://cdn.test/9-away.jpg?sign=new';
  const older = 'https://cdn.test/9-away.jpg?sign=old';
  const c = device({ getTempFileURL: async () => ({ fileList: [{ tempFileURL: next }] }) });
  c.cloudImageUrlCache.set(fileID, { url: older, refreshedAt: Date.now() - 3600000 });
  assert.equal(c.resolveImageSource(fileID), older);
  await new Promise(setImmediate);
  assert.equal(c.resolveImageSource(fileID), next);
  assert.equal(c.resolveImageSource('https://custom.test/photo.jpg'), 'https://custom.test/photo.jpg');
  assert.equal(c.resolveImageSource(''), '');
});
test('production upload errors leave the previous photo untouched instead of storing a local data URL', async () => {
  const c = device({ uploadFile: async () => { throw Error('storage denied'); } });
  await assert.rejects(c.getUploadImageSource({ name: 'card.jpg' }), /storage denied/);
  c.cloudSyncState.initialized = false;
  await assert.rejects(c.getUploadImageSource({ name: 'card.jpg' }), /云存储尚未连接/);
});
