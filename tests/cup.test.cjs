'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { cupQuestions, cupPublicLink } = require('../assets/cup.js');
const competition = require('../assets/competition.js');
const defaults = require('../assets/defaults.js');
const master = require('../data/players.json');
const all = data => data.starters.concat(data.bench);
const seed = team => competition.buildPlayerData(team, master);

test('the new edition contains 33 distinct away cards, 33 home cards and four separate posters', () => {
  const players = ['wings-8','zhiyin-8'].flatMap(team => all(seed(team)));
  assert.equal(new Set(players.map(p => p.avatarAway)).size, 33);
  assert.equal(new Set(players.map(p => p.avatarHome)).size, 33);
  assert.deepEqual(players.filter(p => p.avatarHome && p.avatarHome.includes('/cup26/red-')).map(p => p.num).sort((a,b) => a-b), [11,14,17,29,33,35,41,82,83,86]);
  for (const player of players.filter(p => p.avatarAway.includes('/cup26/'))) {
    assert.equal(player.avatarAway, `assets/cup26/blue-${player.num}.webp`);
  }
  assert.equal(master.cupFinal.posters.length, 4);
  assert.equal(new Set(master.cupFinal.posters.map(p => p.src)).size, 4);
  for (const file of [master.cupFinal.coach, ...master.cupFinal.posters.map(p => p.src),
    ...players.flatMap(p => [p.avatarHome, p.avatarAway]).filter(name => name.endsWith('.webp'))]) {
    const actual = fs.readFileSync(path.resolve(__dirname, '..', file));
    assert.equal(actual.toString('ascii',8,12),'WEBP');
    assert.equal(actual.readUInt32LE(4) + 8, actual.length);
  }
  assert.equal(players.some(p => ['陈炫', '许俊秋', '孟红历'].includes(p.name)), false);
});

test('only the tournament #77 gets the new pose and keeps his original positions and red card', () => {
  const player = team => all(seed(team)).find(p => p.name === '汪昌强');
  const legacy = player('legacy-11');
  const cup = player('wings-8');
  assert.equal(legacy.avatarAway, 'assets/players/77-汪昌强-away.png');
  assert.equal(cup.avatarAway, 'assets/cup26/blue-77.webp');
  assert.deepEqual(cup.positions, legacy.positions);
  assert.equal(cup.avatarHome, legacy.avatarHome);
  const profile = competition.profiles['wings-8'];
  for (const [avatarAway, useDefaultPhotos, expected] of [
    [legacy.avatarAway, true, cup.avatarAway], ['cloud://user/photo', true, 'cloud://user/photo'],
    ['', false, ''], [legacy.avatarAway, false, legacy.avatarAway]
  ]) {
    const squadData = seed(profile);
    const target = all(squadData).find(p => p.num === 77);
    Object.assign(target, {avatarAway, useDefaultPhotos, status: 'yellow'});
    const snapshot = { defaultsRevision: 6, squadData, reviewsData: [{comment:'保留'}], formation:'8-331', kit: 'home' };
    const result = defaults.upgrade(snapshot, profile, seed(profile), competition.formations8);
    const expectedCopy = structuredClone(snapshot);
    expectedCopy.defaultsRevision = defaults.revision;
    all(expectedCopy.squadData).find(p => p.num === 77).avatarAway = expected;
    assert.deepEqual(result, expectedCopy);
    assert.equal(target.avatarAway, avatarAway);
    assert.equal(defaults.upgrade(result, profile, seed(profile), competition.formations8), result);
  }
});

test('old staff defaults migrate by name, keeping custom photos and explicit removals', () => {
  const profile = competition.profiles['zhiyin-8'];
  for (const [away, useDefaultPhotos, expected] of [
    ['assets/players/25-孟红历-away.png',true,'assets/cup26/coach.webp'],
    ['cloud://team/coach.jpg',true,'cloud://team/coach.jpg'], ['',false,'']
  ]) {
    const managerData = { name:'孟红历', avatarAway:away, avatarHome:'https://example.test/photo', useDefaultPhotos, role:'领队', posLabel:'MGR' };
    const snapshot = { defaultsRevision:6, squadData:seed(profile), managerData };
    const result = defaults.upgrade(snapshot, profile, seed(profile), competition.formations8);
    assert.deepEqual(result.managerData, {...managerData, avatarAway:expected, role:'教练', posLabel:'COACH'});
    managerData.name = '另一名队员';
    assert.deepEqual(defaults.upgrade(snapshot, profile, seed(profile), competition.formations8).managerData, managerData);
  }
});

test('a round has five different portraits and four unambiguous choices per question', () => {
  for (const team of ['wings-8', 'zhiyin-8']) {
    const pool = all(seed(team)).map(p => ({name:p.name, src:p.avatarAway}));
    pool.push({name:'已清除', src:''}, {...pool[0]});
    const before = structuredClone(pool);
    for (const random of [() => 0, () => .999, Math.random]) {
      const questions = cupQuestions(pool, random);
      assert.equal(questions.length,5);
      assert.equal(new Set(questions.map(q => q.answer.name)).size,5);
      for (const {options, answer} of questions) {
        assert.equal(options.length,4);
        assert.equal(new Set(options.map(p => p.name)).size,4);
        assert.equal(options.filter(p => p === answer).length,1);
        assert.ok(options.every(p => p.src));
      }
    }
    assert.deepEqual(pool, before);
    assert.deepEqual(cupQuestions(pool.slice(0,3)), []);
  }
});

test('public card and result links discard invite fragments and preserve a Pages subdirectory', () => {
  const privateUrl = 'https://example.test/lineup/?open=member-photo&team=wings-8&debug=1#photo-invite=private';
  assert.equal(cupPublicLink(privateUrl, 'zhiyin-8', 'blue', 17), 'https://example.test/lineup/?team=zhiyin-8&cup=blue&card=17');
  assert.equal(cupPublicLink(privateUrl, 'wings-8', 'quiz'), 'https://example.test/lineup/?team=wings-8&cup=quiz');
});
