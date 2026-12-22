'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ui=require('../miniprogram/utils/cloud');
const game=require('../miniprogram/generated/penalty');
const duel=require('../miniprogram/utils/duel-entry');
const tap=dataset=>({currentTarget:{dataset},detail:{}});
const OLD='legacy-11';

function device(team=OLD){
  const app={globalData:{team,cloudReady:false}};
  const tabs=[],messages=[];
  global.getApp=()=>app;
  global.wx={switchTab:options=>tabs.push(options),showToast:o=>messages.push(o.title),
    getStorageSync:()=>undefined,pageScrollTo(){}};
  function page(name){
    const file=require.resolve('../miniprogram/pages/'+name+'/'+name);
    let screen;
    global.Page=definition=>{screen=definition;};
    delete require.cache[file];
    require(file);
    screen.setData=(patch,done)=>{Object.assign(screen.data,patch);if(done)done();};
    return screen;
  }
  const penalty=page('penalty');
  function play(screen,name,red){
    const g=app.globalData;
    Object.assign(g,{challenge:'18-77-solo',play:game.challengeCode([2,0,1],1),saved:'2',red:!red});
    screen.toDuel();
    assert.equal(tabs.pop().url,'/pages/penalty/penalty');
    assert.equal(g.play,'');
    assert.equal(g.saved,'');
    const code=g.challenge;
    penalty.onShow();
    assert.equal(penalty.data.phase,'select');
    assert.equal(penalty.sharedSaves,null);
    assert.equal(penalty.data.red,red);
    assert.equal(penalty.pair[0].name,name);
    assert.equal(penalty.data.pair[0].cover,red?penalty.pair[0].home:penalty.pair[0].cover);
    assert.notEqual(penalty.pair[0].name,penalty.pair[1].name);
    assert.equal(game.matchCode(penalty.pair,'solo'),code);
    assert.doesNotMatch(penalty.onShareAppMessage().path,/play=|saved=|cloud:|invite=/);
    assert.deepEqual(g,{team,cloudReady:false});
    return code;
  }
  return {app,page,tabs,messages,penalty,play};
}

test('all 154 gallery sides preselect the right person, preserve kit and leave card shares intact',()=>{
  const {page,play}=device();
  const cards=page('cards');
  cards.onLoad({team:'all'});
  const names=new Set();
  for(const c of cards.data.cards){
    cards.open(tap(c));
    names.add(c.name);
    for(const i of [0,1]){
      cards.flip({detail:{source:'touch',current:i}});
      const share=cards.onShareAppMessage();
      const code=play(cards,c.name,!!i);
      assert.deepEqual(cards.onShareAppMessage(),share);
      if(c.name==='范小睿')assert.equal(code,'14-h14-solo');
      if(c.name==='钱诚浩')assert.equal(code,'h14-14-solo');
      if(c.name==='吴优' && c.num===90){
        assert.equal(code,'1-77-solo');
        assert.equal(cards.data.player.match.label,'用 1 号罚球');
      }
      if(c.name==='许俊秋')assert.equal(code,'hm-77-solo');
      if(c.name==='汪昌强')assert.equal(code,'77-18-solo');
    }
    cards.back();
  }
  assert.equal(cards.data.cards.length,77);
  assert.equal(names.size,46);
  assert.equal(duel.players.length,names.size);
});

test('offline home, reserves, staff and all drawn cards resolve in their own edition',async()=>{
  for(const team of Object.keys(ui.teams)){
    const {page,play}=device(team);
    const home=page('home');
    await home.load();
    const squad=home.data.squad;
    for(const p of squad.starters.concat(squad.bench)){
      home.player(tap({num:p.num,name:p.name}));
      play(home,p.name,false);
      home.flip();
      play(home,p.name,true);
    }
    for(const p of squad.staff){
      home.player(tap({role:p.role,name:p.name}));
      assert.equal(home.data.picked.staff,true);
      play(home,p.name,false);
    }
    const draw=page('draw');
    await draw.load();
    for(let i=0;i<draw.data.size;i++){
      if(i)draw.drawCard();
      const p=draw.data.card;
      play(draw,p.name,false);
      draw.flip();
      play(draw,p.name,true);
    }
  }
});

test('memory shares preserve actual photograph and playing a red or blue card uses the displayed kit',()=>{
  const {page,play}=device();
  const memory=page('memory');
  for(const p of ui.archive){
    memory.onLoad({num:p.num});
    for(const [i,src] of p.pictures.entries()){
      memory.flip({detail:{source:'touch',current:i}});
      const shared=memory.onShareAppMessage().path;
      memory.onLoad(Object.fromEntries(new URLSearchParams(shared.split('?')[1])));
      assert.equal(memory.data.photo,i);
      play(memory,p.name,src===p.home);
    }
  }
  memory.onLoad({num:14,photo:'999'});
  assert.equal(memory.data.photo,0);
  const cards=page('cards');
  cards.onLoad({team:'archive',kit:'red'});
  cards.open(tap(cards.data.cards.find(p=>p.name==='徐戈')));
  cards.flip(tap({i:2}));
  play(cards,'徐戈',true);
  cards.flip(tap({i:0}));
  cards.flip(tap({i:2}));
  play(cards,'徐戈',false);
});

test('reassigned shirts, wrong roles and unrelated teams never become a different preset shooter',async()=>{
  const {app,page,tabs}=device();
  const home=page('home');
  const {starters,bench}=structuredClone(ui.teams[OLD]);
  const replacement=bench.find(p=>p.num===14);
  replacement.name='范小睿';
  const squad=ui.normalize(OLD,{workspaceId:OLD,squadData:{starters,bench}});
  home.setData({team:OLD,squad});
  home.player(tap({num:14,name:'钱诚浩'}));
  assert.equal(home.data.picked,null);
  home.player(tap({num:14,name:replacement.name}));
  assert.equal(home.data.picked.canDuel,false);
  home.toDuel();
  const draw=page('draw');
  draw.team=OLD;
  draw.pool=[replacement];
  draw.deck=[];
  draw.drawCard();
  draw.toDuel();
  assert.equal(tabs.length,0);
  assert.equal(app.globalData.challenge,undefined);
  assert.equal(duel.entry(OLD,{name:'王泊乔',num:10}),null);
  assert.equal(duel.entry('wings-8',{name:'钱诚浩',num:14}),null);
  assert.equal(duel.entry('zhiyin-8',{name:'吴优',num:90}),null);
  assert.equal(duel.entry(OLD,{name:'许俊秋',role:'教练'},true),null);
  assert.equal(duel.entry('constructor',{name:'汪昌强',num:77}),null);
});

test('a late replacement closes the offline card, a failed transition cannot erase a newer challenge',async()=>{
  const {page,app,tabs,messages}=device();
  const home=page('home');
  const {starters,bench}=structuredClone(ui.teams[OLD]);
  const snapshot={workspaceId:OLD,squadData:{starters,bench}};
  bench.find(p=>p.num===14).name='临时队员';
  let resolve;
  const db={collection(){return this;},where(){return this;},field(){return this;},limit(){return this;},
    get(){return new Promise(done=>{resolve=done;});}};
  app.globalData.cloudReady=true;
  wx.cloud={database:()=>db};
  const load=home.load();
  home.player(tap({num:14}));
  assert.equal(home.data.picked.name,'钱诚浩');
  resolve({data:[{snapshot}]});
  await load;
  home.toDuel();
  assert.equal(tabs.length,0);
  assert.equal(home.data.picked,null);
  assert.match(messages.pop(),/重新选人/);
  home.player(tap({num:77}));
  home.toDuel();
  const first=tabs.pop();
  home.toDuel();
  first.fail();
  assert.equal(app.globalData.challenge,'77-18-solo');
  tabs.pop().fail();
  assert.deepEqual(app.globalData,{team:OLD,cloudReady:true});
  assert.match(messages.pop(),/重试/);
});
