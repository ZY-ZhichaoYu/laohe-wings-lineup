'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const security = require('./security');
const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');

function snapshot(workspaceId = 'wings-8') {
  const matchFormat = workspaceId === 'legacy-11' ? 11 : 8;
  return {
    workspaceId, matchFormat, formation: matchFormat === 8 ? '8-232' : '4231',
    squadData: { starters: Array.from({ length: matchFormat }, (_, i) => ({ num: String(i + 1), name: 'Player ' + (i + 1) })), bench: [] },
    reviewsData: [], attendanceData: [], mvpVotesData: []
  };
}
function fakeDatabase(initial = {}) {
  const records = structuredClone(initial);
  const generations = {};
  let directWrites = 0;
  let failCommit = false;
  const clone = value => value === undefined ? undefined : structuredClone(value);
  const db = {
    collection: () => ({
      doc: id => ({
        get: async () => ({ data: records[id] ? [clone(records[id])] : [] }),
        set: async value => { directWrites++; records[id] = clone(value); },
        update: async value => { directWrites++; records[id] = { ...records[id], ...clone(value) }; }
      })
    }),
    startTransaction: async () => {
      const reads = new Map();
      const writes = new Map();
      return {
        collection: () => ({
          doc: id => ({
            get: async () => {
              reads.set(id, generations[id] || 0);
              return { data: records[id] ? [clone(records[id])] : [] };
            },
            set: async value => { writes.set(id, clone(value)); },
            update: async value => { writes.set(id, { ...clone(records[id]), ...clone(value) }); }
          })
        }),
        commit: async () => {
          if (failCommit) throw new Error('simulated commit failure');
          for (const [id, generation] of reads) {
            if ((generations[id] || 0) !== generation) throw new Error('transaction conflict');
          }
          for (const [id, value] of writes) { records[id] = value; generations[id] = (generations[id] || 0) + 1; }
        },
        rollback: async () => {}
      };
    }
  };
  return { db, records, directWrites: () => directWrites, setFailCommit: value => { failCommit = value; } };
}
function backend(database, editSecret = 'server-test-secret', storage = {}, pairs = '') {
  const exports = {};
  const sandbox = {
    require: name => name === '@cloudbase/node-sdk'
      ? { init: () => ({ database: () => database, ...storage }) }
      : name === './security' ? security : require(name),
    exports, process: { env: { EDIT_SECRET: editSecret, EDIT_HAN_PAIRS: pairs } }, Buffer, URL,
    setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }
  };
  vm.runInNewContext(source, sandbox, { filename: 'publishLineup/index.js' });
  return exports.main;
}
test('legacy review submissions are closed even with the shared editor secret', async () => {
  const main = backend({ collection:()=>{ throw new Error('must not touch existing records'); } });
  for (const action of ['submitReview','replyReview']) {
    const old = {action,editToken:'server-test-secret',review:{reviewerAuth:'team_edit'}};
    assert.equal((await main(old)).code,'ACCOUNT_REQUIRED');
    assert.equal((await main({body:JSON.stringify(old)})).code,'ACCOUNT_REQUIRED');
  }
  const attempted = { action:'club',op:'post',team:'wings-8',scope:'public' };
  assert.equal((await main({body:attempted})).code,'LOGIN_REQUIRED');
  assert.equal((await main({...attempted,headers:{}})).code,'LOGIN_REQUIRED');
});
const request = (patch = {}) => ({
  action: 'publishLineup', workspaceId: 'wings-8', docId: 'current-wings-8',
  editToken: 'server-test-secret', baseUpdatedAt: '', snapshot: snapshot(), ...patch
});

test('personal link replaces a single photo and validates team, expiry, version and retry', async () => {
  const photo = { id: 'player-test', num: '1', name: 'Player 1', avatarHome: 'original-home', avatarAway: '' };
  const board = snapshot();
  board.squadData.starters[0] = photo;
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: board } });
  const uploaded = [];
  const main = backend(fake.db, 'server-test-secret', { uploadFile: async ({ cloudPath }) => {
    uploaded.push(cloudPath);
    return { fileID: 'cloud://laohe-wings-lineup-d3cz65831519b.bucket/' + cloudPath };
  } });
  const call = (action, fields) => main({ action, docId: 'current-wings-8', workspaceId: 'wings-8', ...fields });
  assert.equal((await call('createPhotoInvite', { playerId: photo.id })).code, 'EDIT_SECRET_REQUIRED');
  const { token } = await call('createPhotoInvite', { playerId: photo.id, editToken: 'server-test-secret' });
  const read = await call('readPhotoInvite', { token });
  assert.equal(read.player.name, photo.name);
  assert.equal((await call('readPhotoInvite', { token: token + 'a' })).code, 'INVALID_INVITE');
  assert.equal((await main({ action: 'readPhotoInvite', workspaceId: 'zhiyin-8', token })).code, 'INVALID_INVITE');
  const expired = Buffer.from(JSON.stringify(['wings-8', photo.id, 1000])).toString('base64url');
  const sig = require('node:crypto').createHmac('sha256','server-test-secret').update('member-portrait-v1.' + expired).digest('base64url');
  assert.equal((await call('readPhotoInvite', { token: expired + '.' + sig })).code, 'INVITE_EXPIRED');
  const image = 'data:image/jpeg;base64,' + Buffer.from('ffd8ffc0000b080010001001011100ffda0008010100003f001234ffd9','hex').toString('base64');
  const fields = { token, kit: 'away', expectedPhotoVersion: read.photoVersions.away, imageData: image };
  assert.equal((await call('updateMemberPhoto', { ...fields, imageData:'data:image/jpeg;base64,YmFk' })).code, 'INVALID_IMAGE');
  assert.equal((await call('updateMemberPhoto', { ...fields, expectedPhotoVersion:'outdated' })).code, 'PHOTO_CHANGED');
  assert.equal(uploaded.length, 0);
  assert.equal((await call('updateMemberPhoto', fields)).ok, true);
  const updated = fake.records['current-wings-8'].snapshot.squadData.starters[0];
  assert.match(updated.avatarAway, /^cloud:\/\//);
  assert.equal(updated.avatarHome, 'original-home');
  assert.equal((await call('updateMemberPhoto', fields)).ok, true);
  assert.equal(uploaded.length, 1);
  assert.equal(JSON.stringify(fake.records).includes(token), false);
});

test('workspace routing preserves legacy and rejects cross-team documents', () => {
  assert.equal(security.resolveWorkspace({}).docId, 'current');
  assert.equal(security.resolveWorkspace({ workspaceId: 'wings-8' }).docId, 'current-wings-8');
  assert.equal(security.resolveWorkspace({ docId: 'current-zhiyin-8' }).workspaceId, 'zhiyin-8');
  assert.equal(security.resolveWorkspace({ workspaceId: 'wings-8', docId: 'current-zhiyin-8' }).ok, false);
  assert.equal(security.resolveWorkspace({ docId: 'arbitrary' }).ok, false);
});
test('eight-player validation rejects bad formations, count, duplicate and wrong team', () => {
  const workspace = security.resolveWorkspace({ workspaceId: 'wings-8' });
  assert.equal(security.validateSnapshot(snapshot(), workspace), '');
  for (const key of ['8-232', '8-322', '8-331']) assert.equal(security.validateSnapshot({ ...snapshot(), formation: key }, workspace), '');
  assert.match(security.validateSnapshot({ ...snapshot(), formation: '4231' }, workspace), /formation/);
  assert.match(security.validateSnapshot(snapshot('zhiyin-8'), workspace), /workspace/);
  const count = snapshot(); count.squadData.starters.pop();
  assert.match(security.validateSnapshot(count, workspace), /starter count/);
  const duplicate = snapshot(); duplicate.squadData.bench.push({ num: '01', name: 'Duplicate' });
  assert.match(security.validateSnapshot(duplicate, workspace), /duplicate/);
});
test('proxy restricts hosts, protocol, port, credentials and every redirect URL', () => {
  const hosts = security.imageHostAllowlist('images.example.com');
  assert.equal(security.validateImageUrl('https://images.example.com/a.png', hosts).hostname, 'images.example.com');
  for (const url of [
    'http://images.example.com/a.png', 'https://images.example.com:8443/a.png',
    'https://user:pass@images.example.com/a.png', 'https://images.example.com.evil.test/a.png',
    'https://127.0.0.1/a', 'https://2130706433/a', 'https://0x7f000001/a',
    'https://169.254.169.254/a', 'https://[::1]/a', 'https://[::ffff:127.0.0.1]/a',
    'https://unlisted.example/a'
  ]) assert.throws(() => security.validateImageUrl(url, hosts), undefined, url);
});
test('proxy DNS blocks private and reserved IPv4', () => {
  for (const address of ['0.0.0.0','10.0.0.1','100.64.0.1','127.0.0.1','169.254.169.254','172.31.1.2','192.168.1.1','192.0.2.4','198.18.0.1','198.51.100.1','203.0.113.4','224.0.0.1','255.255.255.255']) {
    assert.equal(security.isPrivateIpv4(address), true, address);
  }
  assert.equal(security.isPrivateIpv4('8.8.8.8'), false);
  assert.equal(security.isPrivateIpv4('1.1.1.1'), false);
});
test('cloud file IDs must belong to this environment', () => {
  assert.equal(security.isOwnCloudFileId('cloud://laohe-wings-lineup-d3cz65831519b.bucket/photos/p.png'), true);
  assert.equal(security.isOwnCloudFileId('cloud://another-environment.bucket/photos/p.png'), false);
  assert.equal(security.isOwnCloudFileId('https://example.com/p.png'), false);
});
test('configured Han pairs work independently for verification and protected writes', async () => {
  const fake = fakeDatabase();
  const main = backend(fake.db, 'A云门7', {}, '云雲,门門');
  for (const editToken of ['A云门7', 'A雲门7', 'A云門7', 'A雲門7']) {
    const result = await main({ action: 'verifyEditToken', editToken });
    assert.equal(result.ok, true);
    assert.deepEqual(Object.keys(result).sort(), ['configured', 'functionVersion', 'ok']);
  }
  assert.equal(Object.keys(fake.records).length, 0);
  assert.equal((await main(request({ editToken: 'A雲門7' }))).ok, true);
  assert.equal(JSON.stringify(fake.records).includes('A雲門7'), false);
});
test('variant matching never accepts typos, case changes, nonstrings or an unset secret', async () => {
  const fake = fakeDatabase();
  const main = backend(fake.db, 'A云门7', {}, '云雲,门門');
  for (const editToken of ['a云门7', 'A运門7', 'A云門７', 'A门云7', ' A云门7', 'A云门', '', null, ['A云门7'], { value: 'A云门7' }]) {
    assert.equal((await main({ action: 'verifyEditToken', editToken })).ok, false);
    assert.equal((await main(request({ editToken }))).code, 'EDIT_SECRET_REQUIRED');
  }
  const disabled = backend(fake.db, '', {}, '云雲,门門');
  assert.equal((await disabled({ action: 'verifyEditToken', editToken: '' })).ok, false);
  assert.equal(Object.keys(fake.records).length, 0);
});
test('missing, malformed or overlapping Han pairs keep exact verification', async () => {
  for (const pairs of ['', '云雲,', '云雲,门', '云雲,Aa', '云雲,雲门', '云雲,门门']) {
    const main = backend(fakeDatabase().db, 'A云门7', {}, pairs);
    assert.equal((await main({ action: 'verifyEditToken', editToken: 'A云门7' })).ok, true);
    assert.equal((await main({ action: 'verifyEditToken', editToken: 'A雲门7' })).ok, false);
  }
});
test('enabling alternate spellings does not change existing photo signatures', async () => {
  const board = snapshot();
  board.squadData.starters[0].id = 'test-player';
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: board } });
  const original = backend(fake.db, 'A雲門7');
  const updated = backend(fake.db, 'A雲門7', {}, '云雲,门門');
  const create = { action: 'createPhotoInvite', workspaceId: 'wings-8', playerId: 'test-player' };
  const old = await original({ ...create, editToken: 'A雲門7' });
  const fresh = await updated({ ...create, editToken: 'A云門7' });
  const read = token => ({ action: 'readPhotoInvite', workspaceId: 'wings-8', token });
  assert.equal((await updated(read(old.token))).ok, true);
  assert.equal((await original(read(fresh.token))).ok, true);
});
test('publishing requires server secret and a known base version', async () => {
  const fake = fakeDatabase();
  const main = backend(fake.db);
  assert.equal((await main(request({ editToken: '' }))).code, 'EDIT_SECRET_REQUIRED');
  assert.equal((await backend(fake.db, '')(request())).code, 'EDIT_SECRET_REQUIRED');
  const missingVersion = request(); delete missingVersion.baseUpdatedAt;
  assert.equal((await main(missingVersion)).code, 'BASE_VERSION_REQUIRED');
  assert.equal(fake.directWrites(), 0);
  assert.equal(Object.keys(fake.records).length, 0);
});
test('publishing preserves current interactions and rejects a stale version', async () => {
  const record = {
    snapshot: { ...snapshot(), reviewsData: [{ id: 'new-review' }], attendanceData: [{ id: 'new-attendance' }], mvpVotesData: [{ id: 'new-vote' }] },
    updatedAtText: '2026-10-29T12:00:00.000Z'
  };
  const fake = fakeDatabase({ 'current-wings-8': record });
  const main = backend(fake.db);
  const success = await main(request({ baseUpdatedAt: record.updatedAtText }));
  assert.equal(success.ok, true);
  assert.equal(fake.records['current-wings-8'].snapshot.reviewsData[0].id, 'new-review');
  assert.equal(fake.records['current-wings-8'].snapshot.attendanceData[0].id, 'new-attendance');
  assert.equal(fake.records['current-wings-8'].snapshot.mvpVotesData[0].id, 'new-vote');
  assert.equal((await main(request({ baseUpdatedAt: record.updatedAtText }))).code, 'VERSION_CONFLICT');
  assert.equal(fake.directWrites(), 0);
});
test('separate teams publish to isolated documents', async () => {
  const fake = fakeDatabase();
  const main = backend(fake.db);
  assert.equal((await main(request())).ok, true);
  assert.equal((await main(request({ workspaceId: 'zhiyin-8', docId: 'current-zhiyin-8', snapshot: snapshot('zhiyin-8') }))).ok, true);
  assert.equal(fake.records['current-wings-8'].snapshot.workspaceId, 'wings-8');
  assert.equal(fake.records['current-zhiyin-8'].snapshot.workspaceId, 'zhiyin-8');
  assert.equal((await main(request({ docId: 'current-zhiyin-8' }))).code, 'INVALID_WORKSPACE');
});
test('failed or unavailable transactions never fall back to direct writes', async () => {
  const fake = fakeDatabase();
  fake.setFailCommit(true);
  assert.equal((await backend(fake.db)(request())).code, 'TRANSACTION_FAILED');
  assert.equal(fake.directWrites(), 0);
  assert.equal(Object.keys(fake.records).length, 0);
  delete fake.db.startTransaction;
  assert.equal((await backend(fake.db)(request())).code, 'TRANSACTIONS_REQUIRED');
  assert.equal(fake.directWrites(), 0);
});
test('concurrent attendance submissions both survive transaction retry', async () => {
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: snapshot(), updatedAtText: '2026-10-29T12:00:00.000Z' } });
  const main = backend(fake.db);
  const submit = number => main({
    action: 'submitAttendance', workspaceId: 'wings-8', docId: 'current-wings-8',
    attendance: { playerNum: String(number), status: 'in', deviceId: 'private-device-' + number }
  });
  const results = await Promise.all([submit(1), submit(2)]);
  assert.equal(results.every(result => result.ok), true);
  assert.equal(fake.records['current-wings-8'].snapshot.attendanceData.length, 2);
  assert.equal(fake.directWrites(), 0);
});
test('interaction transaction failure is fail-closed', async () => {
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: snapshot(), updatedAtText: '2026-10-29T12:00:00.000Z' } });
  fake.setFailCommit(true);
  const result = await backend(fake.db)({
    action: 'submitAttendance', workspaceId: 'wings-8',
    attendance: { playerNum: '1', status: 'in', deviceId: 'private-device' }
  });
  assert.equal(result.code, 'TRANSACTION_FAILED');
  assert.equal(fake.records['current-wings-8'].snapshot.attendanceData.length, 0);
  assert.equal(fake.directWrites(), 0);
});

test('copying a public deviceId cannot delete a review or reply', async () => {
  const review = { id: 'review-1', deviceId: 'public-id', createdAt: '2020-01-01T00:00:00Z', replies: [{ id: 'reply-1', deviceId: 'public-id' }] };
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: { ...snapshot(), reviewsData: [review] } } });
  const main = backend(fake.db);
  for (const action of ['deleteReview', 'deleteReply']) {
    const result = await main({ action, workspaceId: 'wings-8', reviewId: 'review-1', replyId: 'reply-1', deviceId: 'public-id' });
    assert.equal(result.code, 'EDIT_SECRET_REQUIRED');
  }
  assert.equal(fake.records['current-wings-8'].snapshot.reviewsData.length, 1);
  assert.equal(fake.records['current-wings-8'].snapshot.reviewsData[0].replies.length, 1);
  assert.equal(fake.directWrites(), 0);
});

test('authorized administrator can remove old replies and reviews', async () => {
  const review = { id: 'review-1', deviceId: 'public-id', createdAt: '2020-01-01T00:00:00Z', replies: [{ id: 'reply-1', deviceId: 'public-id' }] };
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: { ...snapshot(), reviewsData: [review] } } });
  const main = backend(fake.db);
  const moderation = { workspaceId: 'wings-8', reviewId: 'review-1', editToken: 'server-test-secret' };
  assert.equal((await main({ ...moderation, action: 'deleteReply', replyId: 'reply-1' })).ok, true);
  assert.equal(fake.records['current-wings-8'].snapshot.reviewsData[0].replies.length, 0);
  assert.equal((await main({ ...moderation, action: 'deleteReview' })).ok, true);
  assert.equal(fake.records['current-wings-8'].snapshot.reviewsData.length, 0);
  assert.equal(fake.directWrites(), 0);
});

test('malformed JSON body returns INVALID_INPUT and proxyImage restricts private cloud paths', async () => {
  const main = backend(fakeDatabase().db);
  assert.equal((await main({ body: '{not-valid-json' })).code, 'INVALID_INPUT');
  const blocked = await main({
    action: 'proxyImage',
    fileID: 'cloud://laohe-wings-lineup-d3cz65831519b.bucket/private/secret.png'
  });
  assert.equal(blocked.ok, false);
  const traversal = await main({
    action: 'proxyImage',
    fileID: 'cloud://laohe-wings-lineup-d3cz65831519b.bucket/portraits/../private/secret.png'
  });
  assert.equal(traversal.ok, false);
});

test('attendance mutation drops null entries and bounds clientUpdatedAt', async () => {
  const fake = fakeDatabase({
    'current-wings-8': { snapshot: { ...snapshot(), attendanceData: [null, undefined] } }
  });
  const main = backend(fake.db);
  const res = await main({
    action: 'submitAttendance',
    workspaceId: 'wings-8',
    clientUpdatedAt: 'x'.repeat(200),
    attendance: { playerNum: '1', status: 'in', deviceId: 'clean-device' }
  });
  assert.equal(res.ok, true);
  assert.equal(fake.records['current-wings-8'].snapshot.attendanceData.length, 1);
  assert.equal(fake.records['current-wings-8'].clientUpdatedAt.length, 64);
});

test('member photo upload strips EXIF/COM metadata segments and rejects corrupt scan bytes', async () => {
  const photo = { id: 'player-test', num: '1', name: 'Player 1', avatarHome: '', avatarAway: '' };
  const board = snapshot();
  board.squadData.starters[0] = photo;
  const fake = fakeDatabase({ 'current-wings-8': { snapshot: board } });
  const stored = [];
  const main = backend(fake.db, 'server-test-secret', {
    uploadFile: async ({ cloudPath, fileContent }) => {
      stored.push(fileContent);
      return { fileID: 'cloud://laohe-wings-lineup-d3cz65831519b.bucket/' + cloudPath };
    }
  });
  const call = (action, fields) => main({ action, docId: 'current-wings-8', workspaceId: 'wings-8', ...fields });
  const { token } = await call('createPhotoInvite', { playerId: photo.id, editToken: 'server-test-secret' });
  const read = await call('readPhotoInvite', { token });
  // SOI + APP1(EXIF "Exif..") + SOF0(16x16) + SOS + clean scan + EOI
  const withExif = Buffer.from(
    'ffd8ffe10008457869660000ffc0000b080010001001011100ffda0008010100003f001234ffd9',
    'hex'
  );
  const res = await call('updateMemberPhoto', {
    token, kit: 'away', expectedPhotoVersion: read.photoVersions.away,
    imageData: 'data:image/jpeg;base64,' + withExif.toString('base64')
  });
  assert.equal(res.ok, true);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].includes(Buffer.from('Exif')), false);
  // Corrupt unstuffed 0xFF 0xAA marker inside entropy scan must be rejected
  const corrupt = Buffer.from('ffd8ffc0000b080010001001011100ffda0008010100003f0012ffaa34ffd9', 'hex');
  const bad = await call('updateMemberPhoto', {
    token, kit: 'home', expectedPhotoVersion: read.photoVersions.home,
    imageData: 'data:image/jpeg;base64,' + corrupt.toString('base64')
  });
  assert.equal(bad.code, 'INVALID_IMAGE');
});

test('club-store retries transient startTransaction errors and guards non-array avatars', async () => {
  const { clubStore } = require('./club-store');
  let starts = 0;
  const db = {
    command: { in: v => v, lt: v => v },
    collection: () => ({
      where: () => ({ limit: () => ({ get: async () => ({ data: null }) }) })
    }),
    async startTransaction() {
      starts += 1;
      if (starts === 1) throw new Error('transient');
      return {
        collection: () => ({ doc: () => ({ get: async () => ({ data: [] }) }) }),
        commit: async () => {},
        rollback: async () => {}
      };
    }
  };
  const store = clubStore(db, 'laohe_club_v1');
  assert.deepEqual(await store.avatars(['LH-123456']), {});
  assert.equal(await store.atomic(async () => 'ok'), 'ok');
  assert.equal(starts, 2);
});
