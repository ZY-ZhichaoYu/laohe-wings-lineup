'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { cupCatalogue, cupLinkedCard, cupSearch, cupPublicLink, cupQuestions } = require('../assets/cup.js');
const competition = require('../assets/competition.js');
const master = require('../data/players.json');
const roster = team => competition.buildPlayerData(team, master);
const album = (team, active = roster(team)) => cupCatalogue(competition, master, team, active);
const cards = album('wings-8');

test('album covers both tournament teams, historic roles and memories, without changing the roster', () => {
  const before = structuredClone(master);
  const groups = ['current', 'legacy', 'memory'].map(scope => cards.filter(p => p.scope === scope));
  assert.deepEqual(groups.map(group => group.length), [33, 38, 6]);
  assert.equal(groups[1].filter(p => p.kind === 'legend').length, master.legends.length);
  assert.equal(groups[1].filter(p => ['coach', 'manager'].includes(p.kind)).length, 2);
  for (const card of cards) {
    for (const kit of ['home', 'away']) {
      assert.ok(card[kit], card.key);
      assert.ok(existsSync(join(__dirname, '..', card[kit])), card[kit]);
    }
  }
  assert.deepEqual(master, before);
});

test('both colors round trip by team, role, number and person using only the public route fields', () => {
  const link = 'https://u:pw@example.test/lineup/?open=member-photo&private=1#photo-invite=private';
  const lists = Object.fromEntries(Object.keys(competition.profiles).map(team => [team, album(team)]));
  const urls = new Set();
  for (const p of cards) {
    for (const side of ['blue', 'red']) {
      const url = new URL(cupPublicLink(link, p.team, side, p.key));
      assert.equal(url.origin + url.pathname, 'https://example.test/lineup/');
      assert.equal(url.username + url.password + url.hash, '');
      assert.deepEqual([...url.searchParams.keys()], ['team', 'cup', 'card']);
      const found = cupLinkedCard(lists[p.team], url.searchParams.get('team'), url.searchParams.get('card'));
      assert.equal(found?.name, p.name);
      assert.equal(found.kind, p.kind);
      assert.equal(found.num, p.num);
      const kit = url.searchParams.get('cup') === 'blue' ? 'away' : 'home';
      assert.equal(found[kit], p[kit]);
      urls.add(url.href);
    }
  }
  assert.equal(urls.size, cards.length * 2);
  assert.equal(cupLinkedCard(cards, 'wings-8', '14').name, '范小睿');
  assert.equal(cupLinkedCard(cards, 'legacy-11', '14').name, '钱诚浩');
  assert.equal(cupLinkedCard(cards, 'zhiyin-8', '41').name, '王宇畅');
  assert.equal(cupLinkedCard(cards, 'legacy-11', '41').name, '许艺');
  assert.equal(cupLinkedCard(cards, 'wings-8', '999'), null);
  const current = cupLinkedCard(cards, 'wings-8', '14');
  assert.equal(cupLinkedCard(cards, 'legacy-11', current.key), null);
  assert.equal(cupLinkedCard([...cards, current], current.team, current.key), null);
});

test('shirt search distinguishes duplicate numbers, separate staff cards and alternate numbers', () => {
  const found = cupSearch(cards, '＃１４号');
  assert.deepEqual(found.map(p => p.scope), ['current', 'legacy', 'memory']);
  assert.deepEqual(cupSearch(cards, '吴优90').map(p => p.num), ['90']);
  const staff = cupSearch(cards, '3 陈炫');
  assert.deepEqual(staff.map(p => p.kind), ['player', 'coach']);
  assert.notEqual(staff[0].key, staff[1].key);
  assert.deepEqual(cupSearch(cards, '暂不存在'), []);
});

test('shirt-only artwork is labeled and excluded from face questions, including older legend snapshots', () => {
  const historic = roster('legacy-11');
  historic.legends.forEach(p => { delete p.jerseyCard; });
  const records = album('legacy-11', historic);
  for (const kit of ['home', 'away']) {
    const marked = records.filter(p => p.jersey[kit]);
    assert.deepEqual(marked.map(p => Number(p.num)).sort((a, b) => a - b), [12, 23, 41]);
    assert.ok(marked.every(p => p.scope === 'legacy'));
    const players = records.map(p => ({ name: p.name, src: p[kit], jerseyCard: p.jersey[kit] }));
    const shirts = players.filter(p => p.jerseyCard);
    const people = players.filter(p => !p.jerseyCard).slice(0, 4);
    assert.deepEqual(cupQuestions([...shirts, ...people.slice(0, 3)]), []);
    const questions = cupQuestions([...shirts, ...people]);
    assert.equal(questions.length, 4);
    assert.ok(questions.every(q => q.options.every(p => !p.jerseyCard)));
  }
});

test('active uploaded or explicitly empty sides survive the catalogue without becoming shirt cards', () => {
  const squad = roster('legacy-11');
  const player = squad.bench.find(p => Number(p.num) === 12);
  Object.assign(player, { avatarHome: '', avatar: '', avatarAway: 'cloud://custom/away', useDefaultPhotos: false });
  const before = structuredClone(squad);
  const entry = cupLinkedCard(album('legacy-11', squad), 'legacy-11', '12');
  assert.equal(entry.home, '');
  assert.equal(entry.away, player.avatarAway);
  assert.equal(entry.useDefaultPhotos, false);
  assert.deepEqual(entry.jersey, { home: false, away: false });
  assert.deepEqual(squad, before);
});

test('archive keeps original photo indexes on the homepage and offers extra cards inside the dialog', () => {
  const script = readFileSync(join(__dirname, '../assets/app-ui.js'), 'utf8');
  const fn = script.match(/^function archivePortraits\([^]*?^\}/m)[0];
  const portraits = vm.runInNewContext('(' + fn + ')');
  for (const person of master.alumni) {
    const first = portraits(person);
    const full = portraits(person, true);
    assert.deepEqual(Array.from(full.slice(0, first.length), p => p.src), Array.from(first, p => p.src));
    assert.ok(first.length <= 2);
    assert.ok(full.some(p => p.src === person.avatarHome) && full.some(p => p.src === person.avatarAway));
    assert.equal(new Set(full.map(p => p.src)).size, full.length);
    if (person.name === '徐戈') assert.deepEqual(Array.from(first, p => p.label), ['正面', '侧身']);
    if (person.name === '王泊乔') assert.deepEqual(Array.from(first, p => p.src), [person.avatar]);
  }
});
