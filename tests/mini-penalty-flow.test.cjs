'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const game=require('../miniprogram/generated/penalty');
const ui=require('../miniprogram/utils/cloud');
const source=name=>fs.readFileSync(path.resolve(__dirname,'../miniprogram',name),'utf8');
const tap=dir=>({currentTarget:{dataset:{dir}}});
const key=n=>'laohe.penalty.26.wings-8.'+n;
const parse=share=>Object.fromEntries(new URLSearchParams(share.path.split('?')[1]));
const choose=dataset=>({currentTarget:{dataset}});
const historyKey=code=>'laohe.penalty.26.legacy-11.'+code;

function phone(query={duel:'18-77-duo'},options={}){
  const storage=new Map(),writes=[],timers=new Map();
  if(options.rank!=null)storage.set(key(77),{rank:options.rank});
  let app,page,id=0,time=0;
  const wx={
    getStorageSync:k=>storage.get(k),
    setStorageSync(k,v){
      if(options.locked)throw Error('no space');
      storage.set(k,v);
      if(k.startsWith('laohe.penalty.'))writes.push(k);
    }
  };
  class Field{
    mount(){this.mounted=!!options.stalled;}
    play(){return !!options.stalled;}
    close(){this.mounted=false;}
    idle(){}
  }
  const cloud={...ui,selectTab(){},confirm:async()=>true,setTeam(team,app){
    if(ui.valid(team))app.globalData.team=team;
  }};
  const deps={'../../utils/cloud':cloud,'./utils/cloud':cloud,'./generated/channel':{sandbox:true},'./generated/penalty':game,
    '../../generated/penalty':game,'../../utils/duel-entry':require('../miniprogram/utils/duel-entry'),
    '../../utils/penalty-poster':{},'../../utils/penalty-field':Field};
  const context={wx,getApp:()=>app,App:o=>{app=o;},Page:o=>{page=o;},require:name=>deps[name],
    Date:{now:()=>time},setTimeout(fn,ms){timers.set(++id,{fn,ms});return id;},clearTimeout:token=>timers.delete(token)};
  if(options.random)context.Math=Object.assign(Object.create(Math),{random:options.random});
  vm.runInNewContext(source('app.js'),context);
  vm.runInNewContext(source('pages/penalty/penalty.js'),context);
  page.setData=(data,cb)=>{Object.assign(page.data,data);if(cb)cb();};
  const open=query=>{
    app.onShow({path:'pages/penalty/penalty',query});
    page.onShow();
  };
  open(query);
  function tick(){
    const [token,timer]=[...timers][0]||[];
    assert.ok(timer,'there is an outstanding timer');
    timers.delete(token);
    time+=timer.ms;
    timer.fn();
  }
  const kick=(goal,advance=true)=>{
    page.pick(tap(2));
    assert.equal(page.data.phase,'handoff');
    assert.equal(page.data.shot,-1);
    assert.equal(page.data.dive,-1);
    page.pick(tap(0));
    assert.equal(page.locked,2);
    page.handoff();
    page.pick(tap(goal?0:2));
    if(advance)page.next();
  };
  return {app,page,storage,writes,timers,open,tick,kick};
}

test('mini picker keeps all current players and adds distinct history identities including the numberless manager',()=>{
  const {page:p,writes}=phone();
  p.picker(choose({seat:0}));
  const list=p.data.results;
  assert.equal(list.length,46);
  assert.equal(new Set(list.map(x=>x.playerKey)).size,46);
  assert.equal(new Set(list.map(x=>x.name)).size,46);
  assert.deepEqual(Array.from(p.data.filters),['全部','之翼','只因','队史']);
  const names=p=>Array.from(p.data.results,x=>x.name);
  for(const [filter,count,club] of [[1,15,'之翼'],[2,18,'只因'],[3,13,'队史']]){
    p.filter(choose({filter}));
    assert.equal(p.data.results.length,count);
    assert.ok(p.data.results.every(x=>x.club===club));
  }
  assert.deepEqual(Array.from(p.data.results.filter(x=>x.jersey),x=>x.num),[12,23,41]);
  p.search({detail:{value:'领队'}});
  assert.deepEqual(names(p),['许俊秋']);
  assert.equal(p.data.results[0].identity,'队史 · 领队');
  assert.equal(p.data.results[0].playerKey,'hm');
  assert.ok(p.data.options.every(s=>!s.includes('领 号')));
  p.search({detail:{value:'老14'}});
  assert.deepEqual(names(p),['钱诚浩']);
  p.filter(choose({filter:0}));
  for(const value of ['#14','14号','14號']){
    p.search({detail:{value}});
    assert.deepEqual(names(p),['范小睿','钱诚浩']);
  }
  p.select(choose({playerKey:'h14'}));
  p.picker(choose({seat:1}));
  p.search({detail:{value:'14'}});
  assert.ok(p.data.results.find(x=>x.playerKey==='h14').opponent);
  assert.ok(!p.data.results.find(x=>x.playerKey==='14').opponent);
  for(const playerKey of ['h14','h99']){
    p.select(choose({playerKey}));
    assert.equal(p.data.phase,'pick');
    assert.equal(p.pair[1].name,'汪昌强');
  }
  p.select(choose({playerKey:'14'}));
  assert.equal(parse(p.onShareAppMessage()).duel,'h14-14-duo');
  assert.equal(writes.length,0);
  const wxml=source('pages/penalty/penalty.wxml');
  assert.doesNotMatch(wxml,/wx:key="num"/);
  assert.match(wxml,/bindtap="generations">两代 14 号/);
  assert.match(wxml,/data-player-key="{{item.playerKey}}"/);
});

test('all 13 history players round-trip blue and red links, with the correct team and identity on both sides',()=>{
  const {page:p,open,app,writes}=phone();
  p.picker(choose({seat:0}));
  const list=p.data.results;
  const old=list.filter(x=>x.historyCode);
  assert.equal(old.length,13);
  const overlaps=[];
  for(const player of old){
    const active=list.find(x=>!x.historyCode && x.num===player.num);
    if(active)overlaps.push(player.num);
    const rival=active||list.find(x=>x.playerKey==='77');
    const duel=player.historyCode+'-'+rival.num+'-solo';
    for(const red of [false,true]){
      const data={duel,team:'legacy-11',...(red?{kit:'red'}:{})};
      open(data);
      assert.equal(app.globalData.team,'legacy-11');
      assert.equal(p.data.phase,'select');
      assert.equal(p.data.pair[0].name,player.name);
      assert.equal(p.data.pair[1].name,rival.name);
      assert.equal(p.data.pair[0].cover,red?player.home:player.cover);
      assert.equal(p.data.pair[1].cover,red?rival.home:rival.cover);
      assert.deepEqual(parse(p.onShareAppMessage()),data);
      p.swap();
      const reply=parse(p.onShareAppMessage());
      assert.equal(reply.duel,rival.num+'-'+player.historyCode+'-solo');
      assert.equal(reply.team,rival.team);
      open(reply);
      assert.equal(app.globalData.team,rival.team);
      assert.equal(p.data.pair[1].playerKey,player.historyCode);
      assert.equal(p.data.pair[1].cover,red?player.home:player.cover);
    }
  }
  assert.deepEqual(overlaps,[9,10,14,41]);
  assert.equal(writes.length,0);
});

test('two generations of shirt 14 can play on one phone, retain separate records and send the exact rematch',()=>{
  const {page:p,open,kick,writes,storage}=phone();
  storage.set(key(14),{games:6,wins:4,goals:13});
  p.kit();
  p.generations();
  assert.equal(p.data.mode,1);
  assert.equal(p.data.red,true);
  assert.equal(p.data.pair[0].name,'钱诚浩');
  assert.equal(p.data.pair[1].name,'范小睿');
  assert.equal(p.data.pair[1].stats,'6 场 · 4 胜');
  p.start();
  for(const goal of [true,false,true,false])kick(goal);
  assert.equal(p.data.phase,'result');
  assert.deepEqual(writes,[historyKey('h14'),key(14)]);
  assert.equal(storage.get(key(14)).games,7);
  assert.equal(storage.get(key(14)).wins,4);
  assert.equal(storage.get(historyKey('h14')).games,1);
  assert.equal(storage.get(historyKey('h14')).wins,1);
  const reply=parse(p.onShareAppMessage());
  assert.equal(reply.duel,'h14-14-solo');
  assert.ok(reply.play);
  assert.equal(reply.kit,'red');
  open(reply);
  assert.equal(p.data.phase,'invite');
  assert.equal(p.pair[0].name,'钱诚浩');
  assert.equal(p.pair[1].name,'范小睿');
  assert.equal(parse(finishDrill(p,[2,2],1)).duel,'h14-14-solo');
  p.build();
  for(let i=0;i<5;i++)p.setShot(tap(i%3));
  assert.equal(parse(p.onShareAppMessage()).duel,'14-h14-solo');
  assert.equal(writes.length,2);
  p.resetPair();
  assert.equal(parse(p.onShareAppMessage()).duel,'18-77-solo');
  p.history();
  assert.deepEqual(Array.from(p.data.ledger,x=>x.playerKey),['14','h14']);
});

test('a manager flash result and malformed history links never reuse a saved puzzle or invent a shirt number',()=>{
  const shots=[2,1,1,2,0,0,1,2];
  const phoneA=phone({duel:'hm-h14-flash',play:game.challengeCode(shots,1,5)});
  const {page:p,open,writes,storage}=phoneA;
  assert.equal(p.data.phase,'invite');
  assert.equal(p.data.pair[0].num,'领');
  p.start();
  assert.deepEqual(finishFlash(phoneA,7),shots);
  assert.equal(storage.get(historyKey('hm')).best,7);
  assert.equal(parse(p.onShareAppMessage()).duel,'hm-h14-flash');
  assert.match(p.onShareAppMessage().title,/许俊秋.*7/);
  const invite={duel:'14-h14-solo',play:game.challengeCode([0,2],0),saved:'2',kit:'red'};
  for(const duel of ['h14-h14-solo','hm-hm-solo','h77-14-solo','h14-99-solo','h014-14-duo','h14-14-solo&invite=private']){
    open(invite);
    assert.equal(p.data.phase,'invite');
    open({...invite,duel});
    assert.equal(p.data.phase,'select');
    assert.deepEqual(parse(p.onShareAppMessage()),{team:'wings-8',duel:'18-77-solo'});
  }
  assert.deepEqual(writes,[historyKey('hm')]);
});

test('mini commits on the deciding kick before report or exit, without double writes on replay',async()=>{
  const {page:p,storage,writes,kick,tick}=phone();
  p.start();
  kick(false);kick(true);kick(false);
  assert.equal(writes.length,0);
  assert.equal(p.data.pair[1].badge,'强哥');
  kick(true,false);
  assert.equal(p.data.phase,'reveal');
  assert.equal(p.data.finalKick,true);
  assert.equal(p.data.pair[1].badge,'强圣');
  assert.equal(storage.get(key(77)).rank,4);
  assert.equal(storage.get(key(77)).games,1);
  assert.equal(writes.length,2);
  p.replay();p.next();
  assert.equal(p.data.flight,true);
  tick();p.replay();p.onHide();p.onShow();
  assert.equal(p.data.flight,false);
  assert.equal(p.data.shot,2);
  await p.restart();
  assert.equal(p.data.phase,'select');
  assert.equal(p.data.pair[1].badge,'强圣');
  assert.equal(writes.length,2);
  p.start();
  kick(true);kick(false);kick(true);kick(false,false);
  assert.equal(p.data.pair[1].badge,'强哥');
  assert.match(p.data.reaction,/强圣 → 强哥/);
  p.next();p.next();p.end();p.toggleRecap();p.compare();
  assert.equal(p.data.phase,'result');
  assert.equal(storage.get(key(77)).games,2);
  assert.equal(storage.get(key(18)).light,1);
  assert.equal(writes.length,4);
  assert.equal(p.data.recap.length,4);
  assert.match(p.data.changes.join(' '),/强圣 → 强哥/);
  const link=parse(p.onShareAppMessage());
  assert.equal(link.duel,'18-77-solo');
  assert.deepEqual(game.parseChallenge(link.play,'solo').shots,[2,2]);
});

test('mini no partial match writes, capped scorer drops once after loss and local fallback survives storage failure',async()=>{
  const {page:p,writes,kick}=phone({duel:'77-18-duo'},{rank:5,locked:true});
  p.start();
  kick(true);
  await p.restart();
  assert.equal(writes.length,0);
  assert.equal(p.data.pair[0].stats,'0 场 · 0 胜');
  p.start();
  for(const goal of [true,true,false,true,false])kick(goal);
  assert.equal(p.data.phase,'result');
  assert.equal(p.data.temporary,true);
  assert.match(p.data.changes.join(' '),/强神 → 强圣/);
  assert.equal(p.data.pair[0].badge,'强圣');
  await p.restart();
  assert.equal(p.data.pair[0].stats,'1 场 · 0 胜');
  assert.equal(p.data.pair[0].badge,'强圣');
  assert.equal(writes.length,0);
});

test('mini native share builds a five-ball drill, strips private context and supports warm launches and returning the challenge',()=>{
  const {page:p,writes,open}=phone({duel:'77-18-solo',team:'wings-8',kit:'red',invite:'private'});
  p.build();
  const shots=[0,0,1,2,2];
  for(const d of shots)p.setShot(tap(d));
  const gift=p.onShareAppMessage();
  assert.doesNotMatch(gift.path,/invite|private/);
  assert.deepEqual(Object.keys(parse(gift)),['team','duel','play','kit']);
  assert.deepEqual(Array.from(p.data.draft),Array(5).fill('✓'));
  p.setShot(tap(-1));
  assert.equal(parse(p.onShareAppMessage()).play,undefined);
  p.onHide();open(parse(gift));
  assert.equal(p.data.phase,'invite');
  assert.equal(p.data.red,true);
  assert.equal(p.data.pair[0].cover,p.pair[0].home);
  p.start();
  for(const dir of shots){
    assert.equal(p.data.phase,'save');
    p.pick(tap(dir));p.next();
  }
  assert.equal(p.data.award,'挑战成功');
  assert.equal(p.data.recap.length,5);
  assert.equal(p.data.score[1],5);
  assert.equal(writes.length,0);
  p.build();
  assert.equal(p.pair[0].num,18);
  assert.equal(p.data.phase,'build');
});

test('mini pauses on background, ignores stale input, and finishes a shared flash challenge if the renderer stalls',()=>{
  const shots=[0,1,2,0,1,2,0,0];
  const play=game.challengeCode(shots,1,6);
  const {page:p,storage,writes,timers,tick}=phone({duel:'77-18-flash',play},{stalled:true});
  p.start();tick();
  p.onHide();
  assert.equal(timers.size,0);
  p.pick(tap(0));
  assert.equal(p.flash.length,0);
  p.onShow();
  for(const [i,dir] of shots.entries()){
    tick();
    assert.equal(p.data.cue,dir);
    if(i===0)tick();else p.pick(tap(dir));
    p.pick(tap(dir));
    assert.equal(p.flash.length,i+1);
    assert.equal(p.data.flight,true);
    if(i===7){p.onHide();p.onShow();}else tick();
  }
  assert.equal(p.data.phase,'result');
  assert.equal(p.data.score[0],7);
  assert.match(p.data.changes[0],/超过好友/);
  assert.equal(storage.get(key(77)).rank,2);
  assert.equal(storage.get(key(77)).games,0);
  assert.equal(storage.get(key(77)).best,7);
  assert.equal(writes.length,1);
  assert.equal(timers.size,0);
  const next=game.parseChallenge(parse(p.onShareAppMessage()).play,'flash');
  assert.equal(next.benchmark,7);
  assert.deepEqual(next.shots,shots);
});

function finishDrill(p,shots,saves){
  p.start();
  for(const [i,dir] of shots.entries()){
    assert.equal(p.data.phase,'save');
    p.pick(tap(i<saves?dir:(dir+1)%3));
    p.next();
  }
  assert.equal(p.data.phase,'result');
  assert.deepEqual(Array.from(p.model().score),[saves,shots.length]);
  const share=p.onShareAppMessage();
  assert.equal(p.onShareTimeline().title,share.title);
  assert.equal(p.onShareTimeline().query,share.path.split('?')[1]);
  return share;
}

test('a forwarded perfect drill and a zero-save reply keep one puzzle but attribute each result correctly',()=>{
  const shots=[0,1,2,2,0];
  const invite={team:'wings-8',duel:'18-77-solo',play:game.challengeCode(shots,0),kit:'red'};
  const {page:p,writes,storage,app,open}=phone({...invite,invite:'private',other:'private'});
  assert.deepEqual(parse(p.onShareAppMessage()),invite);
  const perfect=finishDrill(p,shots,5);
  assert.match(perfect.title,/汪昌强.*我扑出 5\/5/);
  assert.deepEqual(parse(perfect),{...invite,saved:'5'});
  p.onHide();open(parse(perfect));
  assert.equal(p.data.phase,'invite');
  assert.equal(Object.hasOwn(app.globalData,'saved'),false);
  assert.equal(p.data.score.join(','),'0,0');
  assert.match(p.data.tip,/好友扑出 5\/5/);
  assert.match(p.onShareAppMessage().title,/好友扑出 5\/5/);
  assert.doesNotMatch(p.onShareTimeline().title,/我扑出/);
  assert.equal(p.onShareAppMessage().path,perfect.path);
  const zero=finishDrill(p,shots,0);
  assert.match(zero.title,/汪昌强.*我扑出 0\/5/);
  assert.deepEqual(parse(zero),{...invite,saved:'0'});
  assert.match(p.data.changes[0],/比好友少扑 5/);
  assert.notEqual(zero.path,perfect.path);
  const other=phone(parse(zero));
  assert.match(other.page.onShareAppMessage().title,/好友扑出 0\/5/);
  assert.equal(other.page.onShareAppMessage().path,zero.path);
  finishDrill(other.page,shots,2);
  assert.match(other.page.data.changes[0],/比好友多扑 2/);
  p.build();
  assert.equal(p.pair[0].num,77);
  shots.forEach(d=>p.setShot(tap(d)));
  assert.equal(parse(p.onShareAppMessage()).saved,undefined);
  p.accept();
  assert.equal(p.data.phase,'invite');
  assert.doesNotMatch(p.data.tip,/好友扑出/);
  assert.match(finishDrill(p,shots,3).title,/张天乐.*我扑出 3\/5/);
  assert.equal(writes.length+storage.size+other.writes.length+other.storage.size,0);
});

test('only a valid drill uses the one-digit benchmark, including short match invites and older links',()=>{
  const shots=[1,2], link={duel:'18-77-solo',play:game.challengeCode(shots,1)};
  const {page:p,open,writes}=phone({...link,saved:'2'});
  assert.match(p.data.tip,/张天乐.*好友扑出 2\/2/);
  for(const saved of [undefined,'','-1','01','2.0','3',' 1','+1','1&private=1',1,['1']]){
    open({...link,saved});
    assert.equal(p.data.phase,'invite');
    assert.doesNotMatch(p.data.tip,/好友扑出/);
    assert.equal(parse(p.onShareAppMessage()).saved,undefined);
  }
  const own=finishDrill(p,shots,1);
  assert.match(own.title,/张天乐.*我扑出 1\/2/);
  assert.equal(parse(own).saved,'1');
  p.start();
  assert.equal(parse(p.onShareAppMessage()).saved,undefined);
  for(const bad of [{play:'k05z0'},{duel:'18-18-solo'},{duel:'18-77-duo'},{play:''}]){
    open({...link,saved:'1',...bad});
    assert.equal(p.data.phase,'select');
    assert.equal(parse(p.onShareAppMessage()).saved,undefined);
  }
  assert.equal(writes.length,0);
});

function finishFlash(device,saves){
  const {page:p,tick}=device;
  const seen=[];
  for(let i=0;i<game.flashRounds;i++){
    assert.equal(p.data.phase,'wait');
    tick();
    const cue=p.data.cue;
    seen.push(cue);
    p.pick(tap(i<saves?cue:(cue+1)%3));
    tick();
  }
  assert.equal(p.data.phase,'result');
  const shared=parse(p.onShareAppMessage());
  assert.equal(shared.saved,undefined);
  const decoded=game.parseChallenge(shared.play,'flash');
  assert.equal(decoded.benchmark,saves);
  assert.deepEqual(decoded.shots,seen);
  return seen;
}

test('flash forwards the friend benchmark, replays all eight original shots and starts a distinct local group',()=>{
  const shots=Array(8).fill(0);
  const gift={duel:'77-18-flash',play:game.challengeCode(shots,1,6),saved:'5',kit:'red'};
  const device=phone(gift,{random:()=>0});
  const {page:p,writes,storage}=device;
  assert.match(p.data.tip,/好友扑出 6 球/);
  assert.match(p.onShareAppMessage().title,/汪昌强.*好友扑出 6 球/);
  assert.doesNotMatch(p.onShareTimeline().title,/我扑出/);
  assert.equal(parse(p.onShareAppMessage()).saved,undefined);
  assert.equal(writes.length,0);
  p.start();
  assert.equal(Object.hasOwn(p.data,'flashPlan'),false);
  assert.deepEqual(finishFlash(device,0),shots);
  assert.match(p.onShareAppMessage().title,/我扑出 0 球/);
  assert.equal(storage.get(key(77)).best,0);
  p.start();
  assert.deepEqual(finishFlash(device,8),shots);
  assert.match(p.data.changes[0],/超过好友 2/);
  assert.match(p.onShareTimeline().title,/汪昌强.*我扑出 8 球/);
  p.newFlash();p.newFlash();
  assert.equal(p.data.red,true);
  assert.doesNotMatch(p.data.reaction,/好友/);
  const fresh=finishFlash(device,3);
  assert.notDeepEqual(fresh,shots);
  assert.doesNotMatch(p.data.changes.join(''),/好友/);
  p.start();
  assert.deepEqual(finishFlash(device,4),fresh);
  assert.doesNotMatch(p.data.changes.join(''),/好友/);
  assert.equal(storage.get(key(77)).runs,4);
  assert.equal(writes.length,4);
});

test('a self-started flash can repeat its exact shots without treating the player as their own friend',()=>{
  const device=phone({duel:'18-77-flash'});
  const {page:p}=device;
  p.start();
  const first=finishFlash(device,3);
  p.start();
  assert.deepEqual(finishFlash(device,5),first);
  assert.doesNotMatch(p.data.changes.join(''),/好友/);
  p.newFlash();
  assert.notDeepEqual(finishFlash(device,4),first);
});

test('the result screen exposes native forwarding, return challenge, replay, new set and report',()=>{
  const markup=source('pages/penalty/penalty.wxml');
  const result=markup.slice(markup.indexOf('<block wx:if="{{phase===\'result\'}}">'));
  assert.match(result,/open-type="share".*分享我的扑救成绩/);
  assert.match(result,/bindtap="start">重扑这/);
  assert.match(result,/bindtap="build">我也出 5 球/);
  assert.match(result,/bindtap="newFlash">换一组/);
  assert.match(result,/bindtap="report"/);
});
