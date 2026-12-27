'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const competition = require('../assets/competition.js');
const master = require('../data/players.json');
const all = data => [...data.starters, ...data.bench];
const build = id => competition.buildPlayerData(competition.profiles[id], master);

test('query routing defaults to wings and rejects arbitrary document ids', () => {
  assert.equal(competition.getProfile('').id, 'wings-8');
  assert.equal(competition.getProfile('?team=zhiyin-8').docId, 'current-zhiyin-8');
  assert.equal(competition.getProfile('?team=legacy-11').docId, 'current');
  assert.equal(competition.getProfile('?team=__proto__').id, 'wings-8');
  assert.equal(competition.getProfile('?team=another-document').id, 'wings-8');
});

test('poster rosters have 15 and 18 distinct memberships with eight screenshot starters', () => {
  const wings = build('wings-8');
  const zhiyin = build('zhiyin-8');
  assert.deepEqual([wings.starters.length, wings.bench.length], [8, 7]);
  assert.deepEqual([zhiyin.starters.length, zhiyin.bench.length], [8, 10]);
  const expectedWings = '4:徐多,7:蒋天鸿,8:宋健,11:田子玉,14:范小睿,18:张天乐,20:张子冲,28:邓翔宇,31:黄于翀,35:徐潇,55:张启行,77:汪昌强,82:徐粟一,84:黄焜宇,86:黎兆荣';
  const expectedZhiyin = '1:吴优,2:李骁,5:俞智超,9:李炳灿,10:张文杰,15:程志伟,17:徐正昊,19:沈熙洲,21:徐文浩,24:刘方年,29:孙一凡,33:梁之恒,37:王开来,39:郑又畅,41:王宇畅,47:赖飞扬,83:张宏飞,88:徐乾洲';
  const text = data => all(data).sort((a, b) => a.num - b.num).map(player => `${player.num}:${player.name}`).join(',');
  assert.equal(text(wings), expectedWings);
  assert.equal(text(zhiyin), expectedZhiyin);
  assert.equal(new Set([...all(wings), ...all(zhiyin)].map(player => player.id)).size, 33);
  assert.equal(wings.starters[7].name, '黄焜宇');
  assert.equal(zhiyin.starters[7].name, '吴优');
  assert.equal(wings.competition.initialLineupDraft, false);
  assert.equal(wings.competition.lineupSource, 'user-provided');
  assert.equal(competition.profiles['wings-8'].defaultFormation, '8-322');
  assert.equal(competition.profiles['zhiyin-8'].defaultFormation, '8-331');
  assert.deepEqual(wings.starters.map(player => player.num), [18, 11, 77, 20, 31, 4, 8, 84]);
  assert.deepEqual(zhiyin.starters.map(player => player.num), [9, 37, 10, 47, 2, 5, 15, 1]);
  assert.deepEqual(wings.starters.map(player => player.pos), ['ST', 'ST', 'CM', 'CM', 'LB', 'CB', 'RB', 'GK']);
  assert.deepEqual(zhiyin.starters.map(player => player.pos), ['ST', 'LM', 'CM', 'RM', 'LB', 'CB', 'RB', 'GK']);
});

test('photo reuse matches identities, never a recycled shirt number', () => {
  const roster = [...all(build('wings-8')), ...all(build('zhiyin-8'))];
  for (const name of ['范小睿', '王宇畅']) {
    const player = roster.find(item => item.name === name);
    assert.equal(player.avatarHome, 'assets/cup26/red-'+player.num+'.webp');
    assert.equal(player.avatarAway, `assets/cup26/blue-${player.num}.webp`);
  }
  const li = roster.find(player => player.name === '李炳灿');
  assert.equal(li.avatarHome, 'assets/players/9-李炳灿-home-v2.png');
  assert.equal(li.avatarAway, 'assets/players/9-李炳灿-away-v2.png');
  const withoutNewPhoto = all(competition.buildPlayerData('zhiyin-8', { ...master, competitionPlayers: [] }));
  assert.equal(withoutNewPhoto.find(player => player.name === '李炳灿').avatarHome, '');
  const wu = roster.find(player => player.name === '吴优');
  assert.equal(wu.avatarHome, 'assets/players/1-吴优-home.png');
  for (const name of ['王开来', '黄焜宇']) {
    assert.match(roster.find(player => player.name === name).avatarHome, /^assets\/legends\//);
  }
});

test('all 33 have matching home and away cards', () => {
  const wings = all(build('wings-8'));
  const zhiyin = all(build('zhiyin-8'));
  assert.equal(wings.filter(player => player.avatarHome).length, 15);
  assert.equal(zhiyin.filter(player => player.avatarHome).length, 18);
  assert.equal(wings.filter(player => player.avatarAway).length, 15);
  assert.equal(zhiyin.filter(player => player.avatarAway).length, 18);
  assert.equal([...wings, ...zhiyin].filter(player => !player.avatarHome).length, 0);
  const lai = zhiyin.find(player => player.name === '赖飞扬');
  assert.equal(lai.avatarHome, 'assets/players/47-赖飞扬-home.png');
  assert.equal(lai.avatarAway, 'assets/players/47-赖飞扬-away.png');
  for (const player of [...wings, ...zhiyin]) {
    for (const field of ['avatarHome', 'avatarAway']) {
      if (player[field]) assert.ok(fs.existsSync(path.join(__dirname, '..', player[field])), player[field]);
    }
  }
});

test('captains, staff and match statistics are isolated per competition', () => {
  for (const id of ['wings-8', 'zhiyin-8']) {
    const data = build(id);
    assert.deepEqual(all(data).filter(player => player.captain).map(player => player.name), [competition.profiles[id].captain]);
    assert.equal(data.manager.name, competition.profiles[id].manager);
    assert.equal(data.manager.role, id === 'wings-8' ? '领队' : '教练');
    assert.equal(data.coach.show, false);
    assert.deepEqual(data.legends, []);
    all(data).forEach(player => {
      assert.equal(player.status, id === 'wings-8' && [7, 28].includes(player.num) ? 'injured' : 'fit');
      assert.deepEqual(player.stats, { goals: 0, assists: 0, appearances: 0 });
    });
  }
  assert.equal(build('zhiyin-8').manager.avatarHome, 'assets/cup26/coach.webp');
  assert.equal(build('zhiyin-8').manager.avatarAway, 'assets/cup26/coach.webp');
});

test('Tian replaces Deng up front and the two Wings absences stay on the bench', () => {
  const wings = build('wings-8');
  assert.deepEqual(wings.starters.filter(p => p.pos === 'ST').map(p => p.name), ['张天乐', '田子玉']);
  assert.ok(wings.starters.every(p => p.status === 'fit'));
  assert.deepEqual(wings.bench.filter(p => p.status === 'injured').map(p => p.name), ['蒋天鸿', '邓翔宇']);
  assert.deepEqual(build('legacy-11'), master);
});

test('historical availability remains separate from eight-a-side', () => {
  const legacy = build('legacy-11');
  assert.equal(all(legacy).find(player => player.name === '蒋天鸿').status, 'injured');
  assert.equal(all(legacy).find(player => player.name === '陈炫').status, 'injured');
  assert.equal(legacy.coach.name, '陈炫');
  assert.equal(legacy.coach.status, 'injured');
  assert.equal(all(build('wings-8')).find(player => player.name === '蒋天鸿').status, 'injured');
  assert.equal(all(build('zhiyin-8')).find(player => player.name === '张文杰').status, 'fit');
});

test('each eight-a-side formation has seven outfield slots plus one goalkeeper', () => {
  for (const formation of Object.values(competition.formations8)) {
    assert.equal(formation.slots.length, 8);
    assert.deepEqual(formation.slots.map(slot => slot.playerIndex).sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(formation.slots.filter(slot => slot.pos === 'GK').length, 1);
    assert.equal(formation.slots.find(slot => slot.pos === 'GK').playerIndex, 7);
    assert.equal(new Set(formation.slots.map(slot => slot.coord.join(','))).size, 8);
    formation.slots.forEach(slot => slot.coord.forEach(coord => assert.ok(coord >= 10 && coord <= 90)));
    assert.equal(formation.label.split('-').reduce((total, count) => total + Number(count), 0), 7);
  }
});

test('legacy squad is an independent exact clone and seed building never mutates source data', () => {
  const before = JSON.stringify(master);
  const legacy = build('legacy-11');
  assert.deepEqual(legacy, master);
  assert.notEqual(legacy, master);
  legacy.starters[0].name = 'changed only in clone';
  const wings = build('wings-8');
  wings.starters[0].avatarHome = 'changed only in draft';
  build('zhiyin-8');
  assert.equal(JSON.stringify(master), before);
  assert.equal(competition.playerId('吴优'), competition.playerId(' 吴优 '));
});

test('browser UMD exports the same public interface without CommonJS', () => {
  const browser = { URLSearchParams };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/competition.js'), 'utf8'), browser);
  assert.equal(browser.LaoheCompetition.getProfile('?team=zhiyin-8').id, 'zhiyin-8');
  assert.equal(browser.LaoheCompetition.buildPlayerData('wings-8', master).starters.length, 8);
});

test('the six shared club profiles are independent of the current squads and the legacy 11', () => {
  assert.deepEqual(master.alumni.map(p => `${p.num}:${p.name}`),
    ['9:金世纪','10:王泊乔','14:钱诚浩','22:万江源','26:徐戈','36:田治华']);
  assert.equal(new Set(master.alumni.map(p => p.id)).size,6);
  assert.equal(master.alumni.filter(p=>p.status==='graduated').length,5);
  const exchange = master.alumni.find(p=>p.status==='exchange');
  assert.equal(exchange.name,'徐戈');
  assert.deepEqual(exchange.photos.map(p=>p.label),['正面','侧身']);
  assert.ok(exchange.photos.every(p=>fs.existsSync(path.join(__dirname,'..',p.src))));
  assert.equal(exchange.avatarHome,'assets/cup26/legacy-26-home.webp');
  assert.equal(exchange.avatarAway,'assets/cup26/legacy-26-away.webp');
  assert.ok(exchange.photos.every(p=>p.src!==exchange.avatarHome && p.src!==exchange.avatarAway));
  const before = JSON.stringify(master.alumni);
  for (const id of ['wings-8','zhiyin-8','legacy-11']) {
    const data = build(id);
    assert.deepEqual(data.alumni, master.alumni);
    assert.notEqual(data.alumni, master.alumni);
    if (id !== 'legacy-11') assert.ok(all(data).every(p => !master.alumni.some(a=>a.name===p.name)));
    for (const person of data.alumni) for (const field of ['avatar','avatarHome','avatarAway']) {
      if (person[field]) assert.ok(fs.existsSync(path.join(__dirname,'..',person[field])),person[field]);
    }
    data.alumni[0].name = 'changed only in clone';
  }
  assert.equal(JSON.stringify(master.alumni), before);
  assert.notEqual(all(build('zhiyin-8')).find(p=>p.num===9).avatarHome, master.alumni[0].avatarHome);
});

test('the 14 handover follows a player id and never a replacement who happens to wear 14', () => {
  const old=master.alumni.find(p=>p.num===14);
  const legacy=all(build('legacy-11')).find(p=>p.num===14);
  const wings=build('wings-8');
  const current=all(wings).find(p=>p.num===14);
  assert.equal(legacy.name,old.name);
  assert.equal(current.name,'范小睿');
  assert.equal(current.id,old.successor.id);
  assert.equal(old.successor.team,'wings-8');
  const ui=fs.readFileSync(path.join(__dirname,'../assets/app-ui.js'),'utf8');
  const ctx=vm.createContext({ LaoheCompetition:competition, SQUAD_DATA:wings,
    ACTIVE_PROFILE:{id:'wings-8'}, window:{LAOHE_PLAYER_DATA:master} });
  vm.runInContext(ui.slice(ui.indexOf('function archivePortraits('),ui.indexOf('function renderAlumniArchive(')),ctx);
  assert.equal(ctx.archiveSuccessor(old).name,'范小睿');
  current.id='another-player';
  assert.equal(ctx.archiveSuccessor(old),null);
  ctx.ACTIVE_PROFILE.id='zhiyin-8';
  assert.equal(ctx.archiveSuccessor(old).name,'范小睿');
  assert.equal(ctx.archivePortraits({photos:[{src:'https://example.com/x.png'},{src:'assets/players/../bad.jpg'}]}).length,0);
});
