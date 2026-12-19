'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../assets/lineup.js'), 'utf8');

function production(name) {
  const match = source.match(new RegExp('^function ' + name + '\\([^]*?^\\}', 'm'));
  assert.ok(match, name);
  return match[0];
}

// Exercise the real event handlers with only the DOM, prompts and uploads stubbed.
function fixture() {
  const handlers = {};
  const calls = [];
  const player = {
    id: 'test-one', name: '甲', num: '12', positions: ['LM', 'LW'], role: '左翼',
    stats: { goals: 0, assists: 1, appearances: 5 }, status: 'fit',
    avatarHome: 'assets/red.jpg', avatarAway: 'assets/blue.jpg'
  };
  const c = {
    calls, handlers, player, editable: false, approve: false,
    SQUAD_DATA: { starters: [player], bench: [] }, LEGENDS_DATA: [],
    photoManager: {
      closest: () => ({ addEventListener() {} }),
      addEventListener: (name, handler) => { handlers[name] = handler; }
    },
    window: { confirm: message => { calls.push(message); return c.approve; } },
    canEdit: () => c.editable,
    uploadPhoto: (...args) => calls.push(args),
    renderAll: () => calls.push('render'),
    saveLastState: () => calls.push('save'),
    getPortraitPreview: () => '',
    cloudImageUrlCache: new Map(), cloudImageFileIdByUrl: new Map(),
    refreshCloudImageUrl: id => calls.push(id), CLOUD_IMAGE_REFERENCE_TTL_MS: 300000
  };
  vm.createContext(c);
  const helpers = ['escapeHtml', 'escapeAttr', 'renderImageTag', 'parseCloudImageReference',
    'isCloudImageUrlFresh', 'resolveImageSource', 'clearPhoto'].map(production);
  const manager = source.slice(source.indexOf('const rosterStatusLabels'), source.indexOf('function getReviewablePlayers'));
  const events = source.slice(source.indexOf('function confirmRosterClear'), source.indexOf("pitch.addEventListener('input'"));
  vm.runInContext([...helpers, manager, events].join('\n'), c);
  return c;
}

test('sorted names and shirts keep original write indexes, ids and legacy identities', () => {
  const c = fixture();
  const second = { name: '乙', num: 2 };
  const squad = { starters: [c.player], bench: [{ name: '丙', num: 20 }, second] };
  const entries = c.getRosterEntries(squad, [{ name: '丁', num: '8' }]);
  assert.deepEqual(Array.from(entries, item => [item.list, item.index]), [
    ['bench', 1], ['legends', 0], ['starters', 0], ['bench', 0]
  ]);
  assert.strictEqual(squad.bench[1], second);
  assert.equal(c.rosterMemberKey(c.player, 'starters'), c.rosterMemberKey({ ...c.player, name: '新名', num: '98' }, 'bench'));
  assert.equal(c.rosterMemberKey(second, 'starters'), c.rosterMemberKey({ ...second, num: '2' }, 'bench'));
  assert.notEqual(c.rosterMemberKey(second, 'starters'), c.rosterMemberKey(second, 'legends'));
  assert.notEqual(c.rosterMemberKey(second, 'bench'), c.rosterMemberKey({ ...second, num: 3 }, 'bench'));
});

test('search accepts Chinese, fullwidth numbers and exact shirt notation, even with spacing', () => {
  const c = fixture();
  assert.ok(c.rosterMatches('汪昌强', 77, ' 昌 强 '));
  assert.ok(c.rosterMatches('甲', 77, '＃７７号'));
  assert.ok(c.rosterMatches('甲', 77, '7'));
  assert.ok(!c.rosterMatches('甲', 77, '#7'));
  assert.ok(!c.rosterMatches('甲', 77, '7号'));
  assert.ok(c.rosterMatches('Alex Lee', '', 'alex'));
});

test('group and missing counts follow search, preserving the active row until a new search', () => {
  const c = fixture();
  const records = [
    ['首发甲', '1', 'starters', 'false'], ['乙', '12', 'bench', 'true'], ['甲', '2', 'legends', 'true']
  ].map(([name, number, list, missing]) => ({ dataset: { name, number, list, missing } }));
  const buttons = ['all', 'starters', 'bench', 'legends', 'missing'].map(filter => ({
    dataset: { filter }, span: {}, querySelector() { return this.span; },
    setAttribute(key, value) { this[key] = value; }
  }));
  const fields = {
    '.roster-query': { value: '甲' }, '.roster-members': { children: records, scrollTop: 45 },
    '.roster-empty': {}, '.roster-count': {}
  };
  c.photoManager.dataset = { activeFilter: 'missing' };
  c.photoManager.querySelector = key => fields[key];
  c.photoManager.querySelectorAll = () => buttons;
  c.filterRoster();
  assert.deepEqual(records.map(row => row.hidden), [true, true, false]);
  assert.deepEqual(buttons.map(button => button.span.textContent), [2, 1, 0, 1, 1]);
  assert.equal(buttons[4]['aria-pressed'], 'true');
  c.filterRoster({ pin: records[1] });
  assert.equal(records[1].hidden, false);
  assert.equal(fields['.roster-members'].scrollTop, 45);
  fields['.roster-query'].value = '无';
  c.filterRoster({ resetScroll: true });
  assert.ok(records.every(row => row.hidden));
  assert.equal(fields['.roster-empty'].hidden, false);
  assert.equal(fields['.roster-members'].scrollTop, 0);
});

test('read-only details are inert, editors expose the original fields and legend position stays fixed', () => {
  const c = fixture();
  const suspect = { ...c.player, role: '"><script>alert(1)</script>' };
  const details = c.rosterEditor(suspect, 'bench', false);
  assert.doesNotMatch(details, /<input|<select|<button|<script/);
  assert.match(details, /&lt;script&gt;/);
  assert.match(details, /<dd>0<\/dd>/);
  const editor = c.rosterEditor(suspect, 'starters', true);
  for (const key of ['num', 'name', 'positions', 'role', 'goals', 'assists', 'appearances']) {
    assert.ok(editor.includes('data-field="' + key + '"'));
  }
  assert.match(editor, /data-action="update-status"/);
  assert.doesNotMatch(editor, /<script/);
  const legend = c.rosterEditor({ name: '甲', num: 8, role: '绝版' }, 'legends', true);
  assert.match(legend, /data-field="positions"[^>]+disabled/);
  assert.doesNotMatch(legend, /update-stat|clear-photo/);
});

test('thumbnails keep kit boundaries and distinguish cleared, custom and pending cloud sources', () => {
  const c = fixture();
  const legacy = { avatar: 'assets/legacy.jpg', avatarAway: 'data:image/png;base64,QQ==' };
  assert.equal(c.rosterPhotoSources(legacy).avatarHome, legacy.avatar);
  assert.equal(c.rosterPhotoSources(legacy).avatarAway, legacy.avatarAway);
  assert.equal(c.rosterPhotoSources({ ...legacy, avatarHome: 'assets/new.jpg' }).avatarHome, 'assets/new.jpg');
  const cleared = c.rosterPhotoSources({ useDefaultPhotos: false, avatarAway: legacy.avatarAway });
  assert.equal(cleared.avatarHome, '');
  assert.doesNotMatch(c.renderRosterPhoto('avatarHome', cleared.avatarHome, true), /<img/);
  assert.match(c.renderRosterPhoto('avatarAway', cleared.avatarAway, false), /disabled[^]*data:image\/png/);
  const cloud = 'cloudimg:' + encodeURIComponent(JSON.stringify({
    fileID: 'cloud://test/photo', url: 'https://test.invalid/away.jpg', refreshedAt: Date.now()
  }));
  assert.match(c.renderRosterPhoto('avatarAway', cloud, true), /src="https:\/\/test\.invalid\/away\.jpg"/);
  assert.match(c.renderRosterPhoto('avatarHome', 'cloud://test/queued', true), /…/);
  assert.deepEqual(c.calls, ['cloud://test/queued']);
});

test('a shirt-only card still needs a portrait until the last shirt is replaced', () => {
  const c = fixture();
  const jerseys = new Set(['shirt-home', 'shirt-away']);
  const player = { avatarHome: 'shirt-home', avatarAway: 'shirt-away' };
  assert.equal(c.rosterPhotoState(player, jerseys).missing, true);
  player.avatarAway = 'cloud://photo';
  assert.equal(c.rosterPhotoState(player, jerseys).shirt, true);
  player.avatarHome = 'assets/real.png';
  assert.equal(c.rosterPhotoState(player, jerseys).missing, false);
  player.avatarHome = '';
  assert.equal(c.rosterPhotoState(player, jerseys).shirt, false);
  assert.equal(c.rosterPhotoState(player, jerseys).missing, true);
});

test('upload uses the requested side and clearing requires edit permission plus explicit consent', () => {
  const c = fixture();
  const click = action => c.handlers.click({ target: { closest: () => ({
    dataset: { action, list: 'starters', index: '0', field: 'avatarAway' }
  }) } });
  click('upload-photo');
  click('clear-photo');
  assert.deepEqual(c.calls, []);
  c.editable = true;
  click('upload-photo');
  assert.deepEqual(c.calls.pop(), ['starters', 0, 'avatarAway']);
  click('clear-photo');
  assert.match(c.calls.pop(), /12 号 甲 的主场和客场照片/);
  assert.ok(c.player.avatarHome && c.player.avatarAway);
  c.player.avatarAway = '';
  c.approve = true;
  click('clear-photo');
  assert.match(c.calls.shift(), /甲 的主场照片/);
  assert.equal(c.player.avatarHome, '');
  assert.equal(c.player.useDefaultPhotos, false);
  assert.deepEqual(c.calls, ['render', 'save']);
  click('clear-photo');
  assert.deepEqual(c.calls, ['render', 'save']);
});
