'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {join}=require('node:path');
const game=require('../assets/penalty');
const competition=require('../assets/competition');
const master=require('../data/players.json');
const {describe}=require('../assets/challenge-poster');
const {buildTeamKit}=require('../scripts/build-team-kit.cjs');
const current=game.roster(competition,master);
const all=game.allPlayers(competition,master);
const past=all.slice(current.length);
const source='https://test.example/club/?private=1&edit=1#photo-invite=discard';
const names=pair=>pair.map(p=>p.name);

test('the expanded shootout includes every distinct name once, without changing the classic pool or its keys',()=>{
  assert.deepEqual(all.slice(0,33),current);
  const old=competition.buildPlayerData('legacy-11',master);
  const everyone=[...current,...old.starters,...old.bench,...old.legends,...master.alumni,old.coach,old.manager];
  assert.deepEqual(new Set(names(all)),new Set(names(everyone)));
  assert.equal(all.length,46);
  for(const select of [game.playerKey,p=>p.id,p=>p.name])assert.equal(new Set(all.map(select)).size,46);
  for(const p of all){
    assert.ok(p.id && p.special[0] && p.special[1],p.name);
    assert.ok(p.src && p.home && p.src!==p.home,p.name);
    for(const src of [p.src,p.home])assert.ok(existsSync(join(__dirname,'..',src)),src);
  }
  assert.equal(past.length,13);
  assert.deepEqual(past.filter(p=>p.jersey).map(p=>p.name).sort(),['樊世洲','张柔和','许艺'].sort());
  assert.ok(past.every(p=>p.team==='legacy-11' && p.side===2 && p.historyCode));
  assert.deepEqual(current.map(game.playerKey),current.map(p=>String(p.num)));
  assert.deepEqual(past.filter(p=>current.some(q=>q.num===p.num)).map(p=>p.num),[9,10,14,41]);
  const leader=all.find(p=>game.playerKey(p)==='hm');
  assert.equal(leader.name,'许俊秋');
  assert.equal(game.badge(leader,game.profile()),'领队');
  assert.equal(typeof leader.num,'string');
});

test('every ordered pair keeps its players and mode, including an old shirt against its current wearer',()=>{
  let combinations=0;
  for(const first of all)for(const second of all){
    if(first===second)continue;
    const pair=[first,second];
    for(const mode of game.modes){
      const code=game.matchCode(pair,mode);
      assert.equal(game.validMatchCode(code),true);
      const actual=game.initial(all,code);
      assert.equal(actual.mode,mode);
      assert.equal(actual.pair[0],first);
      assert.equal(actual.pair[1],second);
      combinations++;
    }
    const url=game.shareLink(source,pair,'solo','k0526',true,3);
    const target=new URL(url);
    assert.equal(target.searchParams.get('team'),first.team);
    assert.equal(target.searchParams.get('card'),game.matchCode(pair,'solo'));
    assert.doesNotMatch(url,/private|edit|invite|#|%/);
    const poster=describe({url,mode:'drill',score:3,total:5},source,all);
    assert.equal(poster.history,pair.some(p=>!!p.historyCode));
    assert.deepEqual(names(poster.pair),names(pair));
    assert.equal(poster.red,true);
    assert.equal(poster.metric,'3 / 5');
  }
  assert.equal(combinations,6210);
});

test('the two 14s are independently searchable and historic keys never fall back to a current wearer',()=>{
  const pair=game.initial(all,'h14-14-duo').pair;
  assert.deepEqual(names(pair),['钱诚浩','范小睿']);
  for(const n of [9,10,14,41]){
    const players=game.initial(all,n+'-h'+n+'-duo').pair;
    assert.equal(game.matchup(players),'两代 '+n+' 号');
    assert.equal(game.matchup(players.reverse()),'两代 '+n+' 号');
  }
  assert.equal(game.matchup(game.initial(all,'hm-h22-solo').pair),'历届阵容');
  assert.equal(game.matchup(game.initial(all,'18-77-solo').pair),'');
  for(const q of ['14','#14','＃14號','14号'])assert.deepEqual(names(all.filter(p=>game.matches(p,q))),['范小睿','钱诚浩']);
  for(const q of ['老14','老14号','钱诚浩'])assert.deepEqual(names(all.filter(p=>game.matches(p,q))),['钱诚浩']);
  assert.notEqual(pair[0].id,pair[1].id);
  const moved=game.withHistory(current,[{name:'钱诚浩',num:55,home:'new-red',cover:'new-blue'}]);
  assert.equal(game.playerKey(moved.at(-1)),'h14');
  assert.deepEqual(names(game.initial(moved,'h14-14-duo').pair),names(pair));
  assert.deepEqual(game.initial(current,'h14-14-solo'),game.initial(current));
  for(const code of ['14-14-solo','h14-h14-duo','hm-hm-solo','h014-14-duo','014-14-solo','h14-14-duo?kit=red',
    'hm-h0-solo','h1-14-flash','h99-1-solo','H14-14-solo','14-h14-flash-1','h14-14-flash\n',{},null,['hm-14-solo']]){
    assert.deepEqual(game.initial(all,code),game.initial(all));
  }
  const invalid=game.shareLink(source,pair,'solo','k0526',true).replace('h14-14-solo','h99-14-solo');
  assert.equal(describe({mode:'drill',url:invalid,score:null,total:5},source,all),null);
});

test('the independent team kit does not carry the club history, even in the embedded game rules',()=>{
  const html=buildTeamKit();
  for(const p of past){
    assert.equal(html.includes(p.name),false,p.name);
    assert.equal(html.includes(p.src),false,p.name);
    assert.equal(html.includes(p.home),false,p.name);
  }
});
