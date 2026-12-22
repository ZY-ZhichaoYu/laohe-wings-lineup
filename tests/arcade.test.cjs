'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Session } = require('../assets/arcade');
const roster = require('../assets/penalty').roster(require('../assets/competition'),require('../data/players.json'));
const { teams } = require('../miniprogram/generated/roster');
const mini = ['wings-8','zhiyin-8'].flatMap(k => teams[k].starters.concat(teams[k].bench));
const options = (game,seed=77,target) => ({game,seed,target});
const layout = s => s.deck.map(c => c.player.num + '-' + c.kit);
const quiz = s => s.questions.map(q => [q.player.num,q.kit,...q.options.map(p => p.num)]);
const round = (game,seed,target) => new Session(roster,options(game,seed,target));

function completePairs(s) {
  const first = new Map();
  s.deck.forEach(({player:{num}},i) => {
    if (!first.has(num)) first.set(num,i);
    else {
      assert.ok(s.act('pick',first.get(num)));
      assert.ok(s.act('pick',i));
      assert.ok(s.act('settle'));
    }
  });
  assert.equal(s.screen,'result');
}
function answer(s,hit) {
  const q = s.questions[s.turn];
  const i = q.options.findIndex(p => (p === q.player) === hit);
  const n = s.turn;
  assert.ok(s.act('answer',i,n));
  assert.equal(s.view().right,hit);
  assert.equal(s.act('answer',i,n),false);
  assert.ok(s.act('next',null,n));
  assert.equal(s.act('next',null,n),false);
}

test('all 33 cup players participate, same shuffled board and quiz on Web and mini',() => {
  assert.equal(mini.length,33);
  const seen = new Set();
  for (let seed=77; seed<2000000000; seed+=19823773) {
    const m = round('memory',seed);
    const f = round('faces',seed);
    assert.deepEqual(layout(m),layout(new Session(mini.slice().reverse(),options('memory',seed))));
    assert.deepEqual(quiz(f),quiz(new Session(mini,options('faces',seed))));
    assert.equal(m.deck.length,12);
    assert.equal(new Set(layout(m)).size,12);
    assert.equal(new Set(m.deck.map(c => c.player.num)).size,6);
    assert.equal(new Set(f.questions.map(q => q.player.num)).size,8);
    for (const q of f.questions) {
      assert.equal(new Set(q.options.map(p=>p.num)).size,4);
      assert.ok(q.options.includes(q.player));
      seen.add(q.player.num);
    }
  }
  assert.deepEqual(seen,new Set(roster.map(p=>p.num)));
  assert.equal(round('faces').players.find(p=>p.num===14).name,'范小睿');
});

test('memory reveals only picked cards, counts pairs once and locks fast third taps',() => {
  const s = round('memory',77,8);
  assert.deepEqual(s.view().cards,Array.from({length:12},(_,index)=>({index})));
  for (const i of [null,-1,0.5,'0',12]) assert.equal(s.act('pick',i),false);
  assert.ok(s.act('pick',0));
  assert.equal(s.act('pick',0),false);
  assert.equal(s.view().cards.filter(c=>c.up).length,1);
  assert.equal(s.score,0);
  assert.ok(s.act('pick',1));
  assert.ok(s.waiting);
  assert.equal(s.act('pick',8),false);
  assert.equal(s.score,1);
  assert.ok(s.act('settle'));
  assert.equal(s.view().cards.filter(c=>c.up).length,0);
  completePairs(s);
  assert.equal(s.view().result,'7 步');
  assert.equal(s.view().verdict,'赢下挑战');
  assert.equal(s.view().longest,6);
  assert.equal(s.share().query,'cup=arcade&game=memory&seed=77&target=7');
  const dealt = layout(s);
  assert.ok(s.act('restart'));
  assert.deepEqual(layout(s),dealt);
  assert.equal(s.view().target,'8 步');
  assert.equal(s.score,0);
  assert.equal(s.view().hits,0);
  assert.equal(s.share().query,'cup=arcade&game=memory&seed=77&target=8');
  s.act('pick',0); s.act('pick',1); s.act('settle');
  completePairs(s);
  assert.ok(s.act('relay'));
  assert.equal(s.target,7);
  assert.equal(s.score,0);
  assert.deepEqual(layout(s),dealt);
  s.act('pick',0);
  s.act('pick',8);
  s.act('settle');
  assert.equal(s.act('pick',8),false);
  assert.ok(s.act('restart'));
  assert.equal(s.hits.size,0);
  assert.equal(s.target,7);
  completePairs(s);
  assert.equal(s.view().best,'6 步');
  assert.ok(s.act('new'));
  assert.notEqual(s.seed,77);
  assert.equal(s.target,null);
});

test('quiz feedback, stale clicks, score ties, missed-only practice and same-device handoff',() => {
  const s = round('faces',77,7);
  const initial = quiz(s);
  assert.ok(s.view().options.every(o => !o.state));
  assert.ok(!s.view().number);
  assert.equal(s.act('next',null,0),false);
  assert.equal(s.act('answer',1,-1),false);
  assert.equal(s.act('answer',4,0),false);
  answer(s,false);
  for (let n=1;n<8;n++) answer(s,true);
  assert.equal(s.view().wrong.length,1);
  assert.equal(s.view().wrong[0].name,'赖飞扬');
  assert.equal(s.view().rate,88);
  assert.equal(s.view().verdict,'平局');
  assert.equal(s.view().best,'7/8 题');
  assert.equal(s.share().query,'cup=arcade&game=faces&seed=77&target=7');
  assert.ok(s.act('practice'));
  assert.equal(s.view().total,1);
  assert.equal(s.share().query,'cup=arcade');
  answer(s,true);
  assert.equal(s.view().wrong.length,0);
  assert.equal(s.view().best,'');
  assert.equal(s.best.faces,7);
  assert.equal(s.act('relay'),false);
  assert.ok(s.act('restart'));
  assert.deepEqual(quiz(s),initial);
  assert.equal(s.view().target,'7/8 题');
  for (let n=0;n<8;n++) answer(s,false);
  assert.ok(s.act('relay'));
  assert.equal(s.view().target,'0/8 题');
  assert.deepEqual(quiz(s),initial);
  for (let n=0;n<8;n++) answer(s,true);
  assert.equal(s.view().verdict,'赢下挑战');
  assert.equal(s.best.faces,8);
});

test('the incoming target survives repeated missed-only practice, including a zero-score challenge',()=>{
  for(const target of [0,7]){
    const s=round('faces',77,target);
    const original=quiz(s);
    for(let i=0;i<8;i++)answer(s,i>=2);
    assert.equal(s.share().query,'cup=arcade&game=faces&seed=77&target=6');
    assert.ok(s.act('practice'));
    assert.equal(s.view().target,'');
    assert.equal(s.view().total,2);
    answer(s,true); answer(s,false);
    assert.equal(s.view().verdict,'挑战完成');
    assert.ok(s.act('practice'));
    assert.equal(s.view().total,1);
    answer(s,true);
    assert.equal(s.view().verdict,'全对！');
    assert.equal(s.view().target,'');
    assert.equal(s.share().query,'cup=arcade');
    assert.ok(s.act('restart'));
    assert.deepEqual(quiz(s),original);
    assert.equal(s.view().target,target+'/8 题');
    assert.equal(s.view().best,'6/8 题');
    assert.equal(s.share().query,'cup=arcade&game=faces&seed=77&target='+target);
  }
});

test('challenge accepts only bounded game parameters and keeps private text out of the link',() => {
  const injection = '&token=private#draft';
  for (const invalid of ['012','',0,'-1','1.0','2e5',{},[],2147483647,'66'+injection]) {
    const s = round('faces',invalid,7);
    assert.match(s.share().query,/^cup=arcade&game=faces&seed=[1-9]\d{0,9}$/);
    assert.equal(s.target,null);
  }
  for (const invalid of [9,-1,'02',injection,null]) assert.equal(round('faces',42,invalid).target,null);
  assert.equal(round('memory',42,5).target,null);
  assert.equal(round('memory',42,9999999).target,null);
  assert.equal(round('faces','77','0').target,0);
  assert.equal(round('faces'+injection).screen,'hub');
  const s = new Session(roster,{game:'faces',seed:77,token:'private',draft:'draft',photo:'unlisted'});
  assert.deepEqual(s.share().query,'cup=arcade&game=faces&seed=77');
});

test('minimal and custom teams remain offline, isolated, and playable when either or both images fail',() => {
  const records = new Map();
  const members = [{name:'同名',num:1,home:'red',away:'blue'}, {name:'同名',num:2}];
  const local = (team,players=members) => new Session(players,options('memory'),records,team);
  assert.equal(local('small',members.slice(0,1)).screen,'hub');
  const a = local('a');
  assert.equal(a.total,2);
  completePairs(a);
  assert.equal(a.share(),null);
  assert.equal(local('a').view().best,'2 步');
  assert.equal(local('b').view().best,'');
  a.act('faces');
  assert.equal(a.share(),null);
  assert.equal(new Set(a.view().options.map(o=>o.name)).size,2);
  const player = a.players.find(p=>p.num===1);
  a.broken.add('blue');
  assert.equal(a.picture(player,'away'),'red');
  a.broken.add('red');
  assert.equal(a.view().number,a.questions[0].player.num);
  answer(a,true);
  answer(a,true);
  assert.equal(a.view().result,'2/2 题');
  const jerseys = new Session(members.map(p=>({...p,jersey:true,home:'red'})),options('faces'));
  assert.equal(jerseys.view().src,'');
  assert.ok(jerseys.view().number);
  const badStore = { get:()=>{throw Error('blocked');}, set:()=>{throw Error('full');} };
  completePairs(new Session(members,options('memory'),badStore));
  assert.ok([...records.values()].every(Number.isInteger));
});

function device(poster=null) {
  let page;
  const timers = new Map();
  const records = new Map();
  let id = 0;
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/arcade/arcade.js'),'utf8'), {
    require:path => {
      if(path==='../../utils/penalty-poster')return poster||{};
      assert.ok(['../../generated/arcade','../../utils/cloud'].includes(path));
      return path === '../../utils/cloud' ? require('../miniprogram/generated/roster') : {Session};
    },
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},
    clearTimeout:handle=>timers.delete(handle),
    wx:{getStorageSync:k=>records.get(k),setStorageSync:(k,v)=>records.set(k,v),
      ...(poster?{createOffscreenCanvas(){},previewImage:image=>poster.previews.push(image),showToast:()=>poster.errors++}:{})},
    Page:p=>{page=p;}
  });
  page.setData = updates => Object.assign(page.data,updates);
  const tap = (act,i) => page.act({currentTarget:{dataset:{act,i,turn:page.data.v.turn}}});
  return {page,timers,tap};
}

test('mini-program lifecycle cancels flips, handles missing images and exports only the public challenge',() => {
  const {page,timers,tap} = device();
  page.onLoad({game:'memory',seed:'77',target:'8',draft:'private'});
  tap('pick',0);tap('pick',1);tap('pick',6);
  assert.equal(page.data.v.score,1);
  assert.equal(timers.size,1);
  tap('restart');
  assert.equal(timers.size,0);
  tap('pick',0);tap('pick',8);
  page.onHide();
  assert.equal(timers.size,0);
  assert.equal(page.data.v.hits,1);
  tap('hub');
  assert.equal(page.data.v.screen,'memory');
  page.onShow();
  tap('hub');
  assert.equal(page.data.v.size,33);
  page.onLoad({game:'faces',seed:'77',target:'7',token:'private'});
  for(let i=0;i<2;i++) page.broken({currentTarget:{dataset:{src:page.data.v.src}}});
  assert.equal(page.data.v.number,47);
  for(const letter of 'CADCAABB') {
    tap('answer','ABCD'.indexOf(letter));
    tap('next');
  }
  assert.equal(page.data.v.result,'8/8 题');
  const share = page.onShareAppMessage();
  assert.equal(share.path,'/pages/arcade/arcade?cup=arcade&game=faces&seed=77&target=8');
  assert.equal(share.imageUrl,'/generated/board-cover.jpg');
  assert.equal(page.onShareTimeline().query,share.path.split('?')[1]);
  page.onUnload();
  assert.equal(page.round,null);
});

test('mini-program group covers use the current result and ignore stale artwork, wrong answers and old scores',async()=>{
  const queue=[],poster={previews:[],errors:0,render(model,kind){
    return new Promise((resolve,reject)=>queue.push({model,kind,resolve,reject}));
  }};
  const {page,tap}=device(poster);
  function play(){
    for (let i=0;i<8;i++) {
      const q=page.round.questions[i];
      tap('answer',q.options.findIndex(p=>p!==q.player));tap('next');
    }
  }
  const fallback='/generated/board-cover.jpg';
  page.onLoad({game:'faces',seed:'77',pool:'history',target:'5',invite:'not-public'});
  play();
  assert.equal(queue.length,1);
  assert.equal(queue[0].kind,'cover');
  const {model}=queue[0];
  assert.deepEqual(Object.keys(model).sort(),['covers','history','longest','mode','score','total']);
  assert.equal(model.score,0);
  assert.equal(model.total,8);
  assert.equal(model.history,true);
  assert.ok(model.covers.every(file=>/^\/generated\/cards\/[0-9a-f]{16}\.webp$/.test(file)));
  const original=page.onShareAppMessage();
  assert.equal(original.imageUrl,fallback);
  assert.match(original.path,/target=0&pool=history$/);
  const first=page.report();
  assert.equal(queue[1].kind,'report');
  assert.equal(page.data.previewing,true);
  await page.report();
  assert.equal(queue.length,2);
  tap('restart');
  queue[0].resolve('wxfile://stale.jpg');
  queue[1].resolve('wxfile://stale-large.jpg');
  await first;
  assert.deepEqual(poster.previews,[]);
  assert.equal(page.data.previewing,false);
  assert.equal(page.onShareTimeline().imageUrl,fallback);
  play();
  queue[2].resolve('wxfile://current.jpg');
  await new Promise(setImmediate);
  assert.equal(page.onShareAppMessage().imageUrl,'wxfile://current.jpg');
  assert.equal(page.onShareTimeline().imageUrl,'wxfile://current.jpg');
  assert.equal(page.onShareAppMessage().path,original.path);
  const report=page.report();
  queue[3].resolve('wxfile://report.jpg');
  await report;
  await page.report();
  assert.equal(poster.previews.length,2);
  assert.ok(poster.previews.every(image=>image.current==='wxfile://report.jpg'));
  assert.equal(queue.length,4);
  tap('practice');
  assert.equal(page.onShareTimeline().imageUrl,fallback);
  await page.report();
  assert.equal(queue.length,4);
  page.onUnload();
});

test('mini-program matching round keeps the correct challenge even when the cover or preview fails',async()=>{
  const poster={previews:[],errors:0,render:async()=>{throw Error('unsupported');}};
  const {page,tap}=device(poster);
  page.onLoad({game:'memory',seed:'77'});
  const first=new Map();
  for(const [i,{player}] of page.round.deck.entries()){
    if(!first.has(player)){first.set(player,i);continue;}
    tap('pick',first.get(player));tap('pick',i);page.settle();
  }
  assert.equal(page.card.model.mode,'memory');
  assert.equal(page.card.model.score,6);
  assert.equal(page.card.model.longest,6);
  assert.notEqual(page.card.model.covers[0],page.card.model.covers[1]);
  await page.report();
  assert.equal(page.data.previewing,false);
  assert.equal(poster.errors,1);
  assert.equal(page.onShareAppMessage().imageUrl,'/generated/board-cover.jpg');
  assert.match(page.onShareAppMessage().path,/game=memory&seed=77&target=6$/);
  page.onUnload();
});

test('mini-program replay keeps the original target, relay takes the new score, and new rounds clear both',()=>{
  const {page,tap}=device();
  const path='/pages/arcade/arcade?cup=arcade&game=faces&seed=77&target=';
  page.onLoad({game:'faces',seed:'77',target:'7',pool:'history'});
  const original=quiz(page.round);
  const play=()=>{
    for(let i=0;i<8;i++){
      const q=page.round.questions[i];
      tap('answer',q.options.findIndex(p=>(p===q.player)===(i>=2)));
      tap('next');
    }
    assert.equal(page.onShareAppMessage().path,path+'6&pool=history');
    assert.equal(page.onShareTimeline().query,page.onShareAppMessage().path.split('?')[1]);
  };
  play();
  tap('practice');
  assert.equal(page.data.v.target,'');
  assert.equal(page.onShareTimeline().query,'cup=arcade&pool=history');
  tap('restart');
  assert.equal(page.onShareAppMessage().path,path+'7&pool=history');
  assert.deepEqual(quiz(page.round),original);
  play();
  tap('restart');
  assert.equal(page.data.v.target,'7/8 题');
  play();
  tap('relay');
  assert.deepEqual(quiz(page.round),original);
  assert.equal(page.data.v.target,'6/8 题');
  tap('new');
  assert.notEqual(page.round.seed,77);
  assert.equal(page.data.v.target,'');
  assert.match(page.onShareTimeline().query,/^cup=arcade&game=faces&seed=[1-9]\d*&pool=history$/);
  page.onUnload();
});

test('all-time pool includes every name and separates two 14s, keeps shirt-only cards out of face questions',()=>{
  const source=require('../data/players.json');
  const legacy=require('../assets/competition').buildPlayerData('legacy-11',source);
  const web=roster.concat([...legacy.starters,...legacy.bench,...legacy.legends,...source.alumni,legacy.coach,legacy.manager]
    .map(p=>({...p,home:p.avatarHome,away:p.avatarAway,jersey:p.jerseyCard})));
  const {page,tap}=device();
  page.onLoad({});
  tap('history');
  assert.equal(page.data.v.size,46);
  assert.equal(page.round.faces.length,43);
  assert.deepEqual(page.round.players.filter(p=>p.num===14).map(p=>p.name).sort(),['范小睿','钱诚浩']);
  assert.deepEqual(page.round.players.filter(p=>p.jersey).map(p=>p.name),['樊世洲','张柔和','许艺']);
  assert.ok(page.round.players.find(p=>p.name==='许俊秋' && p.role==='领队'));
  const all=new Set(),pictured=new Set();
  let duplicateRound=false;
  // Small consecutive seeds always move the first player to the end on the
  // initial shuffle. Exercise all parts of the public seed range.
  for(let seed=1;seed<=2100000000;seed+=10248149){
    const pool='history';
    const memory=new Session(web,{game:'memory',pool,seed});
    const faces=new Session(web,{game:'faces',pool,seed});
    const order=s=>s.deck.map(x=>x.player.name+'-'+x.kit);
    const quiz=s=>s.questions.map(q=>[q.player.name,q.kit,...q.options.map(p=>p.name)]);
    page.onLoad({game:'memory',pool,seed});
    assert.deepEqual(order(page.round),order(memory));
    page.onLoad({game:'faces',pool,seed});
    assert.deepEqual(quiz(page.round),quiz(faces));
    assert.equal(page.onShareTimeline().query,'cup=arcade&game=faces&seed='+seed+'&pool=history');
    for(const {player,options} of faces.questions){
      assert.ok(!player.jersey);
      assert.ok(options.every(p=>!p.jersey));
      assert.equal(options.length,4);
      assert.equal(options.filter(p=>p.num===player.num).length,1);
      pictured.add(player.name);
    }
    const seen=new Map();
    duplicateRound ||= new Set(memory.deck.map(c=>c.player.num)).size<6;
    for(const [i,{player}] of memory.deck.entries()){
      all.add(player.name);
      if(!seen.has(player.name))seen.set(player.name,i);
      else{
        assert.ok(memory.act('pick',seen.get(player.name)));
        assert.ok(memory.act('pick',i));
        assert.ok(memory.act('settle'));
      }
    }
    assert.equal(memory.view().result,'6 步');
    assert.match(memory.share().query,/&target=6&pool=history$/);
    assert.notEqual(memory.key,round('memory',seed).key);
  }
  assert.ok(duplicateRound);
  assert.equal(all.size,46);
  assert.equal(pictured.size,43);
  tap('hub');tap('cup');
  assert.equal(page.data.v.size,33);
  assert.equal(page.round.history,false);
  page.onUnload();
});
