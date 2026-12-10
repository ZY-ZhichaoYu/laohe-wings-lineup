'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/lineup.js'), 'utf8');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, 'source section exists: ' + start);
  return source.slice(a, b);
}
const syncSource = [
  section('function cloudDraftKey()', 'function getFileExtension('),
  section('async function publishCloudSnapshot(', 'async function initCloudBaseSync('),
  section('function saveLastState()', 'function applySnapshot('),
  section('async function readInitialState()', 'function renderPresetSelect(')
].join('\n');
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
function snapshot(formation = '8-232', workspaceId = 'wings-8') {
  return {
    workspaceId, matchFormat: 8, formation,
    squadData: { starters: Array.from({ length: 8 }, (_, i) => ({ num: i + 1, name: 'Player ' + i })), bench: [] },
    reviewsData: [], attendanceData: [], mvpVotesData: []
  };
}
const version = n => '2026-10-29T12:00:00.' + String(n).padStart(3, '0') + 'Z';
function fixture() {
  let current = snapshot();
  let remote = { snapshot: snapshot(), updatedAtText: version(1) };
  let editing = true;
  let listener;
  let onWatchError;
  const events = {};
  const timers = new Map();
  let timerId = 0;
  const doc = { hidden: false, addEventListener: (name, fn) => { events[name] = fn; } };
  let publishImpl = async () => ({ response: { ok: true, updatedAt: version(2) }, mode: 'http' });
  const values = new Map();
  const status = [];
  const state = {
    initialized: true, applyingRemote: false, remoteSnapshot: clone(current),
    latestRemoteRecord: null, baseUpdatedAt: version(1), localDirty: false,
    publishing: false, lastError: '', app: { callFunction() {} },
    documentRef: {
      get: async () => clone(remote),
      watch(callbacks) { listener = callbacks.onChange; onWatchError = callbacks.onError; return { close() {} }; }
    }
  };
  const storage = {
    name: 'test',
    readJson: (key, fallback) => values.has(key) ? clone(values.get(key)) : fallback,
    writeJson: (key, value) => { values.set(key, clone(value)); return true; },
    readLastState: () => clone(values.get('lastState') || null),
    writeLastState: value => { values.set('lastState', clone(value)); return true; }
  };
  const context = vm.createContext({
    cloudSyncState: state, ACTIVE_PROFILE: { id: 'wings-8', docId: 'current-wings-8' }, PLAYER_COUNT: 8,
    CLOUDBASE_CONFIG: { currentDocId: 'current-wings-8', publishFunction: 'publishLineup' },
    localStorageAdapter: storage, activeStorageAdapter: storage,
    localStorage: { removeItem: key => values.delete(key) },
    createSnapshot: () => clone(current),
    canEdit: () => editing,
    clone, extractCloudRecord: value => value,
    extractCloudSnapshot: record => record && record.snapshot,
    shouldApplyRemoteSnapshot: value => JSON.stringify(value) !== JSON.stringify(state.remoteSnapshot),
    applySnapshot: value => { current = clone(value); return true; },
    mergeMissingBenchPlayers() {}, renderPresetSelect() {},
    updateSyncStatus: (kind, message) => status.push({ kind, message }),
    callPublishFunction: payload => publishImpl(payload),
    normalizePublishResult: result => result,
    getCloudErrorMessage: error => error.message,
    compactStatusMessage: (message, detail) => message + ': ' + detail,
    editToken: 'test-secret', saveTimer: null,
    document: doc, navigator: { onLine: true },
    window: {
      addEventListener: (name, fn) => { events[name] = fn; },
      clearTimeout: id => timers.delete(id),
      setTimeout: (run, ms) => { timers.set(++timerId, { run, ms }); return timerId; }
    },
    console: { warn() {}, log() {}, error() {} }
  });
  const api = vm.runInContext(syncSource + '\n({readInitialState, readCloudSnapshot, startCloudWatch, publishCloudSnapshot, queueSaveLastState, saveLastState, queueCloudPublish})', context);
  return {
    state, values, status, api, events, timers, doc, context, storage,
    disconnect() { onWatchError(new Error('offline')); },
    get current() { return current; },
    set current(value) { current = clone(value); },
    set remote(value) { remote = clone(value); },
    set editing(value) { editing = value; },
    set publish(value) { publishImpl = value; },
    watch(record) { listener(clone(record)); }
  };
}

test('a disconnected watch polls while visible and stops polling on watch recovery', async () => {
  const f = fixture();
  f.api.startCloudWatch();
  f.remote = { snapshot: snapshot('8-331'), updatedAtText: version(2) };
  f.disconnect();
  await new Promise(setImmediate);
  assert.equal(f.current.formation, '8-331');
  assert.deepEqual([...f.timers.values()].map(timer => timer.ms), [30000]);
  f.doc.hidden = true;
  f.events.visibilitychange();
  assert.equal(f.timers.size, 0);
  f.doc.hidden = false;
  f.events.visibilitychange();
  await new Promise(setImmediate);
  assert.equal(f.timers.size, 1);
  f.watch({ snapshot: snapshot('8-322'), updatedAtText: version(3) });
  assert.equal(f.current.formation, '8-322');
  assert.equal(f.timers.size, 0);
});

test('fallback reads are single-flight and preserve a conflicting local draft', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.api.queueCloudPublish(f.current);
  let calls = 0, finish;
  f.state.documentRef.get = () => {
    calls++;
    return new Promise(resolve => { finish = resolve; });
  };
  delete f.state.documentRef.watch;
  f.api.startCloudWatch();
  f.api.startCloudWatch();
  f.events.online();
  assert.equal(calls, 1);
  finish({ snapshot: snapshot('8-331'), updatedAtText: version(3) });
  await new Promise(setImmediate);
  assert.equal(f.current.formation, '8-322');
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.status.at(-1).kind, 'error');
  assert.equal(f.values.get('laohe-wings-8-draft').snapshot.formation, '8-322');
});

test('failed fallback reads back off and return to normal after a successful read', async () => {
  const f = fixture();
  const originalGet = f.state.documentRef.get;
  f.state.documentRef.get = async () => { throw new Error('timeout'); };
  f.api.startCloudWatch();
  f.disconnect();
  await new Promise(setImmediate);
  assert.deepEqual([...f.timers.values()].map(timer => timer.ms), [60000]);
  await [...f.timers.values()][0].run();
  assert.deepEqual([...f.timers.values()].map(timer => timer.ms), [120000]);
  f.state.documentRef.get = originalGet;
  await f.events.online();
  assert.deepEqual([...f.timers.values()].map(timer => timer.ms), [30000]);
});

test('saved draft restores its original base before reading a newer cloud version', async () => {
  const f = fixture();
  const draft = snapshot('8-322');
  f.values.set('laohe-wings-8-draft', { snapshot: draft, baseUpdatedAt: version(1) });
  f.values.set('lastState', clone(draft));
  f.remote = { snapshot: snapshot('8-331'), updatedAtText: version(2) };
  f.editing = false;
  const restored = await f.api.readInitialState();
  assert.equal(restored.formation, '8-322');
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.state.localDirty, true);
  assert.equal(f.state.latestRemoteRecord.updatedAtText, version(2));
  assert.equal(f.values.get('lastState').formation, '8-322');
});

test('dirty is set and persisted before debounce, and locking never permits overwriting it', () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.api.queueSaveLastState();
  assert.equal(f.state.localDirty, true);
  assert.equal(f.values.get('laohe-wings-8-draft').snapshot.formation, '8-322');
  f.editing = false;
  f.api.startCloudWatch();
  f.watch({ snapshot: snapshot('8-331'), updatedAtText: version(2) });
  assert.equal(f.current.formation, '8-322');
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.state.latestRemoteRecord.updatedAtText, version(2));
});

test('update arriving during publish is reconciled after the response', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.api.queueSaveLastState();
  f.api.startCloudWatch();
  let complete;
  f.publish = () => new Promise(resolve => { complete = resolve; });
  const pending = f.api.publishCloudSnapshot(f.current);
  const newest = snapshot('8-322');
  newest.reviewsData = [{ id: 'arrived-during-post' }];
  f.remote = { snapshot: newest, updatedAtText: version(3) };
  f.watch({ snapshot: newest, updatedAtText: version(3) });
  assert.equal(f.current.reviewsData.length, 0);
  complete({ response: { ok: true, updatedAt: version(2) }, mode: 'http' });
  await pending;
  assert.equal(f.current.reviewsData[0].id, 'arrived-during-post');
  assert.equal(f.state.baseUpdatedAt, version(3));
  assert.equal(f.state.localDirty, false);
  assert.equal(f.values.has('laohe-wings-8-draft'), false);
});

test('edits made while publishing stay as a draft with the committed base', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.api.queueSaveLastState();
  f.api.startCloudWatch();
  let complete;
  f.publish = () => new Promise(resolve => { complete = resolve; });
  const pending = f.api.publishCloudSnapshot(f.current);
  f.current = snapshot('8-331');
  f.api.queueSaveLastState();
  const server = { snapshot: snapshot('8-322'), updatedAtText: version(3) };
  f.remote = server;
  f.watch(server);
  complete({ response: { ok: true, updatedAt: version(2) }, mode: 'http' });
  await pending;
  assert.equal(f.current.formation, '8-331');
  assert.equal(f.state.localDirty, true);
  assert.equal(f.state.baseUpdatedAt, version(2));
  assert.equal(f.state.latestRemoteRecord.updatedAtText, version(3));
  const draft = f.values.get('laohe-wings-8-draft');
  assert.equal(draft.baseUpdatedAt, version(2));
  assert.equal(draft.snapshot.formation, '8-331');
  assert.equal(f.status.at(-1).kind, 'error');
});

test('failed publish retains draft and never advances the base version', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.publish = async () => ({ response: { ok: false, code: 'VERSION_CONFLICT', message: 'newer server version' }, mode: 'http' });
  await f.api.publishCloudSnapshot(f.current);
  assert.equal(f.state.localDirty, true);
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.values.get('laohe-wings-8-draft').snapshot.formation, '8-322');
});

test('out-of-order read and watch callbacks cannot regress the accepted version', async () => {
  const f = fixture();
  f.api.startCloudWatch();
  f.watch({ snapshot: snapshot('8-331'), updatedAtText: version(3) });
  f.watch({ snapshot: snapshot('8-322'), updatedAtText: version(2) });
  f.remote = { snapshot: snapshot('8-232'), updatedAtText: version(1) };
  const result = await f.api.readCloudSnapshot();
  assert.equal(result.formation, '8-331');
  assert.equal(f.current.formation, '8-331');
  assert.equal(f.state.baseUpdatedAt, version(3));
});

test('reading a cloud snapshot only discards drafts with explicit discardDraft', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.api.queueSaveLastState();
  f.remote = { snapshot: snapshot('8-331'), updatedAtText: version(2) };
  await f.api.readCloudSnapshot();
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.state.localDirty, true);
  assert.equal(f.values.has('laohe-wings-8-draft'), true);
  await f.api.readCloudSnapshot({ discardDraft: true });
  assert.equal(f.state.baseUpdatedAt, version(2));
  assert.equal(f.state.localDirty, false);
  assert.equal(f.values.has('laohe-wings-8-draft'), false);
});

test('watch events from another workspace do not change state or version', () => {
  const f = fixture();
  f.api.startCloudWatch();
  f.watch({ snapshot: snapshot('8-331', 'zhiyin-8'), updatedAtText: version(2) });
  assert.equal(f.current.workspaceId, 'wings-8');
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.state.latestRemoteRecord, null);
});

test('interaction changes alone do not create a tactical draft', () => {
  const f = fixture();
  const current = f.current;
  current.reviewsData.push({ id: 'own-new-review' });
  f.current = current;
  f.api.queueCloudPublish(f.current);
  assert.equal(f.state.localDirty, false);
  assert.equal(f.values.has('laohe-wings-8-draft'), false);
});

test('missing or invalid publish confirmation does not report success', async () => {
  const f = fixture();
  f.current = snapshot('8-322');
  f.publish = async () => ({ response: {}, mode: 'http' });
  await f.api.publishCloudSnapshot(f.current);
  assert.equal(f.state.baseUpdatedAt, version(1));
  assert.equal(f.state.localDirty, true);
  assert.equal(f.status.at(-1).kind, 'error');
});

test('clean initial load accepts the current server snapshot', async () => {
  const f = fixture();
  f.remote = { snapshot: snapshot('8-331'), updatedAtText: version(2) };
  const initial = await f.api.readInitialState();
  assert.equal(initial.formation, '8-331');
  assert.equal(f.state.baseUpdatedAt, version(2));
  assert.equal(f.state.localDirty, false);
});

test('full local storage cannot prevent a fresh device displaying cloud photos or another device publishing them', async () => {
  const editor = fixture(), viewer = fixture();
  const id = 'cloud://team.bucket/uploads/portraits/2-away.jpg';
  editor.current.squadData.starters[1].avatarAway = id;
  editor.storage.writeJson = editor.storage.writeLastState = () => { throw Error('QuotaExceededError'); };
  viewer.storage.writeLastState = editor.storage.writeLastState;
  editor.api.saveLastState();
  assert.equal(editor.state.localDirty, true);
  editor.publish = async payload => {
    viewer.remote = editor.remote = { snapshot: payload.snapshot, updatedAtText: version(2) };
    return { response: { ok: true, updatedAt: version(2) }, mode: 'http' };
  };
  await editor.api.publishCloudSnapshot(editor.current);
  const fromServer = await viewer.api.readInitialState();
  assert.equal(fromServer.squadData.starters[1].avatarAway, id);
  assert.equal(editor.state.localDirty, false);
  assert.equal(viewer.state.baseUpdatedAt, version(2));
});

test('publishing an old browser draft sends compact file IDs once per photo and keeps edits made during storage upload', async () => {
  const f = fixture();
  const inline = 'data:image/jpeg;base64,cGhvdG8=';
  const id = 'cloud://team.bucket/uploads/portraits/old.jpg';
  const p = f.current.squadData.starters[2];
  p.avatarAway = p.avatarHome = inline;
  Object.assign(f.context, {
    SQUAD_DATA: f.current.squadData, LEGENDS_DATA: [], COACH_DATA: {}, MANAGER_DATA: {}, TEAM_DATA: {},
    renderAll() {}, fetch, uploadImageToCloudStorage: async image => {
      assert.equal(await image.text(), 'photo');
      p.avatarHome = 'https://example.test/changed-during-upload.jpg';
      return id;
    }
  });
  let published;
  f.publish = async payload => {
    published = payload.snapshot;
    f.remote = { snapshot: published, updatedAtText: version(2) };
    return { response: { ok: true, updatedAt: version(2) }, mode: 'http' };
  };
  await f.api.publishCloudSnapshot(f.current);
  assert.equal(published.squadData.starters[2].avatarAway, id);
  assert.equal(published.squadData.starters[2].avatarHome, id);
  assert.equal(f.current.squadData.starters[2].avatarHome, 'https://example.test/changed-during-upload.jpg');
  assert.equal(f.current.squadData.starters[2].avatarAway, id);
  assert.equal(f.state.localDirty, true);
});
