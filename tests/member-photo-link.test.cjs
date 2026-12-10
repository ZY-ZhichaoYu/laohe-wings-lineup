'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/member-photo.js'), 'utf8');
const token = 'fixture.' + 'A'.repeat(43);
const base = 'https://example.test/club/?team=wings-8';
const share = base + '&open=member-photo#photo-invite=' + token;

function loadEntry(href) {
  const context = vm.createContext({
    URL, location: new URL(href), history: { replaceState(_state, _title, next) { context.location = new URL(next, context.location); } }
  });
  vm.runInContext(source, context);
  return { url: context.location.href, requested: vm.runInContext('memberPhotoRequested', context),
    token: vm.runInContext('memberPhotoToken', context), read: text => context.tokenFromPersonalPhotoLink(text, context.location, 'wings-8') };
}

test('a lost invite fragment opens recovery without a token, leaving a clean team URL', () => {
  const entry = loadEntry(share.split('#')[0]);
  assert.equal(entry.requested, true);
  assert.equal(entry.token, '');
  assert.equal(entry.url, base);
  assert.equal(loadEntry(base).requested, false);
  for (const url of [share, share.replace('&open=member-photo', '')]) {
    const complete = loadEntry(url);
    assert.equal(complete.token, token);
    assert.equal(complete.url, base);
    assert.equal(entry.read(url), token);
  }
});

test('recovery accepts only a complete personal link for the exact site, page and team', () => {
  const entry = loadEntry(base);
  for (const url of [
    share.replace('example.test', 'other.test'), share.replace('https:', 'http:'),
    share.replace('/club/', '/other/'), share.replace('wings-8', 'zhiyin-8'),
    share.replace('?team=', '?team=zhiyin-8&team='), share.replace('example.test', 'x@example.test'),
    share.split('#')[0], share.replace('#photo-invite=', '&token='), token, share + '&extra=1'
  ]) assert.equal(entry.read(url), '');
});
