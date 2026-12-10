'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lineup = fs.readFileSync(path.resolve(__dirname, '../assets/lineup.js'), 'utf8');
const original = 'assets/players/20-张子冲-away-v4.png';
const preview = 'assets/previews/players/20-张子冲-away-v4.png.hash.webp';
function session(overrides = {}) {
  const context = {
    window: { LAOHE_PORTRAIT_PREVIEWS: { [original]: preview } }, location: { protocol: 'https:' },
    escapeAttr: String, waitForImageReady: async () => {}, cloudImageFileIdByUrl: new Map(), ...overrides
  };
  vm.createContext(context);
  for (const name of ['getPortraitPreview', 'renderImageTag', 'prepareImagesForExport', 'handleImageError']) {
    const fn = lineup.match(new RegExp('^(?:async )?function ' + name + '\\([^]*?^\\}', 'm'));
    assert.ok(fn, name);
    vm.runInContext(fn[0], context);
  }
  return context;
}

test('only exact bundled paths select previews, cleared and custom photos retain their sources', () => {
  const c = session();
  const markup = photo => c.renderImageTag('player-avatar-img', photo);
  assert.ok(markup(original).includes(`src="${preview}" data-portrait-original="${original}"`));
  for (const source of ['data:image/png;base64,abc', 'https://cdn.test/player.png', 'assets/players/new.png']) {
    assert.ok(markup(source).includes(`src="${source}"`));
    assert.ok(!markup(source).includes('data-portrait-original'));
  }
  assert.equal(markup(''), '');
  c.location.protocol = 'file:';
  assert.ok(markup(original).includes(`src="${original}"`));
});

test('a failed WebP loads its full-size original once', () => {
  const c = session();
  const image = { src: preview, dataset: { portraitOriginal: original } };
  c.handleImageError({ target: { closest: () => image } });
  assert.equal(image.src, original);
  assert.equal(image.dataset.portraitOriginal, undefined);
});

test('export decodes the full-size portrait and restores the preview and lazy loading afterwards', async () => {
  const fetched = [];
  const dataUrl = 'data:image/png;base64,full';
  const c = session({ getExportSafeImageSource: async source => { fetched.push(source); return dataUrl; } });
  const attrs = new Map([['src', preview], ['loading', 'lazy']]);
  const image = {
    dataset: { portraitOriginal: original },
    getAttribute: key => attrs.get(key) ?? null, setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: key => attrs.delete(key)
  };
  const restore = await c.prepareImagesForExport({ querySelectorAll: () => [image] });
  assert.deepEqual(fetched, [original]);
  assert.equal(attrs.get('src'), dataUrl);
  assert.equal(image.loading, 'eager');
  restore();
  assert.equal(attrs.get('src'), preview);
  assert.equal(attrs.get('loading'), 'lazy');
});
