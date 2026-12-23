'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {room,event,tick,gate,WINGS,BIRDS,OLD,ui,mini}=require('./mini-room.cjs');
const model=require('../miniprogram/utils/lineup');
const {seasons}=require('../cloudfunctions/publishLineup/club-roster');
const {resolveWorkspace}=require('../cloudfunctions/publishLineup/security');
const {runClub}=require('../cloudfunctions/publishLineup/club');
const teams=[WINGS,BIRDS,OLD];
const key=team=>'lineups/'+resolveWorkspace({workspaceId:team}).docId;
const num=p=>p.num;
const calls=(r,op='saveTrial')=>r.calls.filter(c=>c.op===op);
const swap=(page,a,b)=>{page.select(event({num:a}));page.select(event({num:b}));};
const choose=(page,formation)=>page.chooseFormation(event({formation}));
const pitch=page=>page.data.rows.flatMap(row=>row.players);
const view=page=>JSON.stringify(page.data);

function clock(t){
  const timers=new Set();
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(global,'setInterval',(run,ms)=>{
    const timer={run,ms,at:now+ms,unref(){this.unreferenced=true;}};
    timers.add(timer);
    return timer;
  });
  t.mock.method(global,'clearInterval',timer=>timers.delete(timer));
  const advance=async(ms=30000)=>{
    now+=ms;
    for(const timer of [...timers]){
      if(timer.at>now)continue;
      timer.at+=timer.ms;
      timer.run();
    }
    await tick();
  };
  return {timers,advance};
}

function record(team){
  const {matchFormat:n,formations}=resolveWorkspace({workspaceId:team});
  const roster=Array.from({length:n+3},(_,i)=>({num:String(i+1),name:'同学'+(i+1),
    status:i===3?'injured':'fit',role:'private-role',avatarHome:'private-photo',stars:3}));
  return {updatedAtText:'2026-09-01T00:00:00.000Z',snapshot:{
    ...(team===OLD?{}:{workspaceId:team,matchFormat:n}),formation:formations[0],
    squadData:{starters:roster.slice(0,n),bench:roster.slice(n)},
    attendanceData:[{memo:'private-place'}],mvpVotesData:[{vote:2}],reviewsData:[{text:'private'}]
  }};
}

// The native and web contacts share a store in memory, using both real
// permission checks. No secret, developer bypass or privileged page flag.
async function setup(team=WINGS){
  const r=room();
  ui.setTeam(team);
  for(const k of teams)await r.store.set(key(k),record(k));
  const admin=await r.join('admin');
  await r.store.set('settings',{systemAdmins:[admin]});
  const members=seasons[team].members.filter(p=>p.num!=null);
  const web=(op,fields={})=>runClub(r.store,'web-user',{op,team,...fields},'account');
  async function player(client,index){
    const {me}=await client('saveProfile',{nickname:'同名好友'});
    await client('claim',{person:members[index].person});
    const {claims}=await r.api('admin','pending',{},team);
    const request=claims.find(c=>c.code===me.code).id;
    assert.equal((await r.api('admin','approve',{code:me.code,request},team)).ok,true);
    return me.code;
  }
  const code=await player((op,data)=>r.api('friend',op,data,team),0);
  await player(web,1);
  const sync=async(index=0)=>{
    const {lineup,trial}=await web('trialForEdit');
    const base=trial || lineup,starters=base.starters.map(num),bench=base.bench.map(num);
    [starters[index],bench[0]]=[bench[0],starters[index]];
    const result=await web('saveTrial',{trialData:{starters,bench,formation:base.formation,
      baseUpdatedAt:lineup.updatedAt,baseTrialAt:trial?trial.updatedAt:''}});
    return result.trial;
  };
  return {...r,web,code,sync};
}

test('a visitor sees the same web trial on all three teams and can enter public comments only',async()=>{
  for(const team of teams){
    const r=await setup(team);
    const saved=await r.sync();
    r.client.user='spectator';
    const home=r.page('home');
    home.setData({team});
    home.trial();
    assert.equal(r.nav.pop(),'/pages/trial/trial?team='+team);
    const page=await r.show('trial');
    assert.equal(page.data.ready,true);
    assert.equal(page.data.label,ui.humanFormation(saved.formation));
    assert.match(page.data.updated,/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
    assert.deepEqual(pitch(page).map(num),model.pitch(saved).rows.flatMap(row=>row.players.map(num)));
    assert.deepEqual(page.data.bench.map(num),saved.bench.map(num));
    assert.equal(page.data.canTrial,false);
    assert.equal(page.data.teamReader,false);
    assert.doesNotMatch(view(page),/avatar|private|injured|status|LH-|owner|editor|attendance|vote/i);
    await page.edit();
    swap(page,1,2);
    choose(page,'8-331');
    await page.save();
    page.board(event({scope:'team'}));
    assert.deepEqual(r.nav,[]);
    assert.deepEqual(r.calls.map(c=>c.op),['getTrial','hello']);
    page.board(event({scope:'public'}));
    assert.equal(r.nav.pop(),'/pages/board/board');
    const board=await r.show('board');
    assert.equal(board.data.scope,'public');
    assert.equal(board.data.allowed,true);
    assert.deepEqual(page.onShareAppMessage(),{title:ui.teams[team].title+' · 看看球队试排',
      path:'/pages/trial/trial?team='+team,imageUrl:'/generated/board-cover.jpg'});
    assert.deepEqual(r.rows.get(key(team)),record(team));
  }
});

test('the home formal editor only offers verification to visitors with or without a profile',async()=>{
  const r=await setup();
  r.client.user='spectator';
  const home=r.page('home');
  home.setData({team:WINGS,sandbox:false,loading:false,squad:{live:true}});
  for(const registered of [false,true]){
    if(registered)await r.join('spectator');
    home.adjust();
    assert.equal(r.nav.pop(),'/pages/lineup/lineup?team='+WINGS);
    const formal=await r.show('lineup');
    assert.equal(formal.data.ready,false);
    assert.equal(formal.data.join,true);
    assert.deepEqual(formal.data.rows,[]);
    assert.deepEqual(formal.data.bench,[]);
    assert.doesNotMatch(view(formal),/同学|private|avatar|LH-/);
    swap(formal,1,2);
    await formal.save();
    assert.equal(calls(r,'saveLineup').length,0);
    formal.mine();
    assert.equal(r.app.globalData.memberEntry,WINGS);
    assert.equal(r.nav.pop(),'/pages/me/me');
    const me=await r.show('me');
    assert.equal(me.data.canTrial,false);
    assert.equal(me.data.canEditLineup,false);
  }
  assert.equal(calls(r,'lineupForEdit').length,2);
});

test('an authenticated member can swap, undo and choose any legal formation without publishing until confirmation',async()=>{
  for(const team of teams){
    const r=await setup(team);
    const me=await r.show('me');
    assert.equal(me.data.canTrial,true);
    me.trial();
    assert.equal(r.nav.pop(),'/pages/trial/trial?team='+team);
    const page=await r.show('trial');
    assert.equal(page.data.hasTrial,false);
    assert.equal(page.data.canTrial,true);
    assert.equal(page.data.teamReader,true);
    assert.equal(calls(r,'trialForEdit').length,0);
    const share=page.onShareAppMessage();
    await page.edit();
    assert.equal(page.data.editing,true);
    assert.equal(page.data.dirty,false);
    assert.doesNotMatch(view(page),/avatar|private|injured|status|LH-|owner|editor|attendance|vote/i);
    const n=team===OLD?11:8;
    choose(page,team===OLD?'8-322':'4231');
    assert.equal(page.data.dirty,false);
    for(const f of model.formations(n)){
      choose(page,f.value);
      assert.equal(page.data.label,f.label);
      assert.equal(pitch(page).length,n);
      assert.ok(pitch(page).every(p=>p.role && !p.tag));
    }
    const active=page.data.formation;
    swap(page,1,n+1);
    assert.equal(page.data.bench[0].num,1);
    page.undo();
    assert.equal(page.data.bench[0].num,n+1);
    swap(page,1,n+1);
    assert.deepEqual(page.onShareAppMessage(),share);
    page.select(event({num:1}));
    await page.save();
    assert.equal(r.dialogs.length,0);
    page.cancel();
    r.client.confirm=false;
    await page.save();
    assert.equal(calls(r).length,0);
    assert.equal((await r.web('getTrial')).trial,null);
    r.client.confirm=true;
    await Promise.all([page.save(),page.save()]);
    assert.equal(calls(r).length,1);
    const req=calls(r)[0];
    assert.deepEqual(Object.keys(req).sort(),['op','team','trialData']);
    assert.deepEqual(Object.keys(req.trialData).sort(),['baseTrialAt','baseUpdatedAt','bench','formation','starters']);
    assert.equal(req.trialData.formation,active);
    assert.equal(req.trialData.baseTrialAt,'');
    assert.equal(req.trialData.baseUpdatedAt,record(team).updatedAtText);
    assert.ok(req.trialData.starters.concat(req.trialData.bench).every(Number.isInteger));
    assert.equal(req.trialData.starters[0],n+1);
    assert.equal(page.data.hasTrial,true);
    assert.equal(page.data.editing,false);
    assert.equal(page.data.dirty,false);
    const {trial}=await r.web('getTrial');
    assert.deepEqual(trial.starters.map(num),req.trialData.starters);
    assert.equal(calls(r,'saveLineup').length,0);
    assert.deepEqual(r.rows.get(key(team)),record(team));
    page.board(event({scope:'team'}));
    assert.equal((await r.show('board')).data.scope,'team');
    page.board(event({scope:'public'}));
    assert.equal((await r.show('board')).data.scope,'public');
  }
});

test('a system administrator in another team retains formal editing only, and a captain alone cannot edit a trial',async()=>{
  const r=await setup();
  r.client.user='admin';
  ui.setTeam(BIRDS);
  const me=await r.show('me');
  assert.equal(me.data.canEditLineup,true);
  assert.equal(me.data.canTrial,false);
  me.trial();
  me.lineup();
  assert.deepEqual(r.nav,['/pages/lineup/lineup?team='+BIRDS]);
  const admin=await r.show('trial');
  await admin.edit();
  assert.equal(admin.data.canTrial,false);
  assert.equal(admin.data.teamReader,false);
  const captain=await r.join('captain');
  await r.grant(captain,BIRDS);
  r.client.user='captain';
  const leader=await r.show('trial');
  assert.equal(leader.data.teamReader,true);
  assert.equal(leader.data.canTrial,false);
  await leader.edit();
  assert.equal(calls(r,'trialForEdit').length,0);
  r.client.user='friend';
  const other=await r.show('trial');
  assert.equal(other.data.canTrial,false);
  assert.equal(other.data.teamReader,false);
  const forged=r.page('trial');
  forged.onLoad({team:'constructor',canTrial:true,editor:r.code});
  const count=r.calls.length;
  await forged.onShow();
  await forged.edit();
  assert.equal(r.calls.length,count);
  assert.deepEqual(forged.data.rows,[]);
});

test('the first proposal may publish an unchanged formation, but an intervening web proposal wins',async()=>{
  const r=await setup();
  const page=await r.show('trial');
  await page.edit();
  const peer=await r.sync();
  await page.save();
  assert.equal(page.data.editing,false);
  assert.match(page.data.message,/第一版/);
  assert.deepEqual((await r.web('getTrial')).trial,peer);
  const other=await setup(BIRDS);
  const initial=await other.show('trial');
  await initial.edit();
  await initial.save();
  assert.equal(calls(other).length,1);
  await initial.edit();
  await initial.save();
  assert.equal(calls(other).length,1);
});

test('simultaneous trial edits preserve both views and require explicit discard before loading the newer one',async()=>{
  const r=await setup();
  const original=await r.sync();
  const page=await r.show('trial');
  await page.edit();
  swap(page,2,3);
  const local=page.data.rows;
  const latest=await r.sync(4);
  await page.save();
  assert.equal(page.data.conflict,true);
  assert.match(page.data.message,/你的调整还在，没有覆盖云端/);
  assert.deepEqual(page.data.rows,local);
  assert.equal(calls(r)[0].trialData.baseTrialAt,original.updatedAt);
  assert.deepEqual((await r.web('getTrial')).trial,latest);
  page.undo();
  swap(page,4,5);
  choose(page,'8-331');
  await page.save();
  assert.equal(calls(r).length,1);
  assert.deepEqual(page.data.rows,local);
  r.client.confirm=false;
  await page.discard();
  assert.equal(page.data.conflict,true);
  r.client.confirm=true;
  await page.discard();
  assert.equal(page.data.editing,false);
  assert.deepEqual(page.data.rows,model.pitch(latest).rows);
  assert.deepEqual(r.rows.get(key(WINGS)),record(WINGS));
});

test('a formal status change needs another confirmation, while a recycled shirt blocks all edits',async()=>{
  const r=await setup();
  await r.sync();
  const page=await r.show('trial');
  await page.edit();
  swap(page,3,4);
  const local=page.data.rows;
  const row=r.rows.get(key(WINGS));
  row.updatedAtText='2026-10-12T01:02:03.000Z';
  row.snapshot.squadData.starters[0].status='suspended';
  await page.save();
  assert.equal(calls(r).length,1);
  assert.equal(page.data.dirty,true);
  assert.equal(page.data.conflict,false);
  assert.match(page.data.message,/核对/);
  assert.deepEqual(page.data.rows,local);
  assert.doesNotMatch(view(page),/suspended|injured/);
  await page.save();
  assert.equal(calls(r).length,2);
  assert.equal(r.dialogs.length,2);
  assert.equal(calls(r)[1].trialData.baseUpdatedAt,row.updatedAtText);
  assert.deepEqual(r.rows.get(key(WINGS)),row);
  await page.edit();
  swap(page,1,3);
  const newer=r.rows.get(key(WINGS));
  newer.snapshot.squadData.starters[0].name='新人';
  newer.updatedAtText='2026-10-13T01:02:03.000Z';
  await page.save();
  assert.equal(page.data.conflict,true);
  assert.doesNotMatch(view(page),/新人/);
  assert.equal((await r.web('getTrial')).trial,null);
  await page.discard();
  assert.equal(page.data.hasTrial,false);
  assert.equal(page.data.rows.length,0);
  await page.edit();
  assert.ok(pitch(page).some(p=>p.name==='新人'));
});

test('hidden pages ignore late results, recheck roles on return and never expose another team or editor',async()=>{
  const r=await setup();
  const page=r.page('trial');
  const block=gate();
  wx.cloud.callFunction=async req=>{const res=await r.cloud(req);await block.wait;return res;};
  const early=page.onShow();
  await tick();
  page.onHide();
  wx.cloud.callFunction=r.cloud;
  const now=await r.sync();
  await page.onShow();
  block.release();
  await early;
  assert.deepEqual(page.data.rows,model.pitch(now).rows);
  await page.edit();
  swap(page,1,2);
  const local=page.data.rows;
  page.onHide();
  assert.deepEqual(page.data.rows,[]);
  assert.equal(page.data.canTrial,false);
  await page.onShow();
  assert.deepEqual(page.data.rows,local);
  assert.equal(page.data.dirty,true);
  page.onHide();
  r.client.user='admin';
  await page.onShow();
  assert.equal(page.session,null);
  assert.equal(page.data.canTrial,false);
  assert.equal(page.data.teamReader,false);
  assert.deepEqual(page.data.rows,model.pitch(now).rows);
  r.client.user='friend';
  await page.refresh();
  const slow=gate();
  wx.cloud.callFunction=async req=>{const res=await r.cloud(req);await slow.wait;return res;};
  const editing=page.edit();
  await tick();
  page.onHide();
  ui.setTeam(OLD);
  await page.onShow();
  slow.release();
  await editing;
  assert.equal(page.data.editing,false);
  assert.equal(page.data.canTrial,false);
  assert.deepEqual(page.data.rows,[]);
  assert.equal(page.session,null);
  assert.match(page.data.error,/切换/);
  await page.save();
  assert.equal(calls(r).length,0);
});

test('permission changes while confirming or before saving cancel writes even for valid former members',async()=>{
  for(const scenario of ['hidden','revoked','paused','switched','team']){
    const r=await setup();
    const page=await r.show('trial');
    await page.edit();
    swap(page,1,2);
    let done;
    wx.showModal=o=>{done=()=>o.success({confirm:true});};
    const pending=page.save();
    if(scenario==='hidden')page.onHide();
    if(scenario==='switched')r.client.user='admin';
    if(scenario==='team')ui.setTeam(BIRDS);
    if(scenario==='revoked')assert.ok((await r.api('admin','revoke',{code:r.code})).ok);
    if(scenario==='paused')await r.store.set('settings',{paused:true});
    done();
    await pending;
    assert.equal(calls(r).length,0);
    assert.equal((await r.web('getTrial')).trial,null);
    assert.equal(page.data.editing,false);
    assert.equal(page.data.saving,false);
    if(scenario!=='hidden')assert.equal(page.session,null);
  }
});

test('a lost acknowledgement reconciles on refresh, and an identity outage keeps the draft off screen',async()=>{
  const r=await setup();
  const page=await r.show('trial');
  await page.edit();
  swap(page,1,9);
  wx.cloud.callFunction=async req=>{
    const response=await r.cloud(req);
    if(req.data.op==='saveTrial')throw Error('lost reply');
    return response;
  };
  await page.save();
  assert.equal(page.data.dirty,true);
  assert.match(page.data.error,/核对/);
  wx.cloud.callFunction=r.cloud;
  await page.onPullDownRefresh();
  assert.equal(page.data.editing,false);
  assert.equal(page.data.hasTrial,true);
  assert.equal(calls(r).length,1);
  await page.edit();
  swap(page,2,3);
  const draft=page.data.rows;
  page.onHide();
  wx.cloud.callFunction=async req=>{
    if(req.data.op==='hello')throw Error('private transport diagnostics');
    return r.cloud(req);
  };
  await page.onShow();
  assert.deepEqual(page.data.rows,[]);
  assert.doesNotMatch(view(page),/private/);
  assert.equal(page.data.canTrial,false);
  const guest=await r.show('trial');
  assert.equal(guest.data.hasTrial,true);
  assert.equal(guest.data.canTrial,false);
  wx.cloud.callFunction=r.cloud;
  await page.refresh();
  assert.deepEqual(page.data.rows,draft);
  assert.equal(page.data.dirty,true);
  assert.equal(calls(r).length,1);
});

test('a second phone sees first sync, newer orders and invalidation on public ticks without fetching profiles',async t=>{
  const {timers,advance}=clock(t);
  const r=await setup();
  r.client.user='spectator';
  const page=await r.show('trial');
  assert.equal(timers.size,1);
  assert.ok([...timers][0].unreferenced);
  const first=await r.sync();
  await advance(29999);
  assert.equal(page.data.hasTrial,false);
  await advance(1);
  assert.deepEqual(page.data.rows,model.pitch(first).rows);
  const rows=page.data.rows;
  await advance();
  assert.equal(page.data.rows,rows);
  const next=await r.sync(1);
  await advance();
  assert.deepEqual(page.data.rows,model.pitch(next).rows);
  assert.deepEqual(page.data.bench,model.pitch(next).bench);
  wx.cloud.callFunction=async()=>{throw new Error('private transport error');};
  await advance();
  assert.deepEqual(page.data.rows,model.pitch(next).rows);
  assert.equal(page.data.error,'');
  wx.cloud.callFunction=r.cloud;
  const row=r.rows.get(key(WINGS));
  row.snapshot.squadData.starters[0].name='新人';
  row.updatedAtText='2026-09-02T00:00:00.000Z';
  await advance();
  assert.equal(page.data.hasTrial,false);
  assert.equal(page.data.updated,'');
  assert.deepEqual(page.data.rows,[]);
  assert.deepEqual(page.data.bench,[]);
  assert.equal(page.data.label,'');
  assert.equal(calls(r,'hello').length,1);
  assert.equal(calls(r,'getTrial').length,5);
  assert.equal(calls(r).length,0);
  assert.deepEqual(r.nav,[]);
  assert.deepEqual(r.dialogs,[]);
  page.onHide();
  assert.equal(timers.size,0);
  await advance();
  assert.equal(calls(r,'getTrial').length,5);
  await page.onShow();
  assert.equal(timers.size,1);
  page.onUnload();
  assert.equal(timers.size,0);
});

test('slow refreshes expire and old polls cannot replace a newer read or a local editor',async t=>{
  const {timers,advance}=clock(t);
  const r=await setup();
  const page=await r.show('trial');
  const first=await r.sync();
  async function pending(){
    const delay=gate();
    wx.cloud.callFunction=async req=>{const res=await r.cloud(req);await delay.wait;return res;};
    await advance();
    wx.cloud.callFunction=r.cloud;
    return async()=>{delay.release();await tick();};
  }
  const expired=await pending();
  await advance(16000);
  await expired();
  assert.equal(page.data.hasTrial,false);
  await advance(14000);
  assert.deepEqual(page.data.rows,model.pitch(first).rows);
  const stale=await pending();
  const latest=await r.sync(1);
  await page.onPullDownRefresh();
  assert.equal(timers.size,1);
  await stale();
  assert.deepEqual(page.data.rows,model.pitch(latest).rows);
  const beforeEdit=await pending();
  await page.edit();
  swap(page,2,3);
  const local=page.data.rows;
  assert.equal(timers.size,0);
  await beforeEdit();
  const count=r.calls.length;
  await advance();
  assert.equal(r.calls.length,count);
  assert.equal(page.data.rows,local);
  const peer=await r.sync(4);
  await page.save();
  assert.equal(page.data.conflict,true);
  assert.equal(timers.size,0);
  await page.discard();
  assert.deepEqual(page.data.rows,model.pitch(peer).rows);
  assert.equal(timers.size,1);
  const beforeHide=await pending();
  page.onHide();
  await beforeHide();
  assert.equal(timers.size,0);
  assert.deepEqual(page.data.rows,[]);
});

test('a background poll never calls the new team after a switch, or displays an invalid response',async t=>{
  const {timers,advance}=clock(t);
  const r=await setup();
  const saved=await r.sync();
  const page=await r.show('trial');
  wx.cloud.callFunction=async()=>({result:{ok:true,trial:{...saved,team:BIRDS,updatedAt:'2030-01-01T00:00:00.000Z'}}});
  await advance();
  assert.deepEqual(page.data.rows,model.pitch(saved).rows);
  wx.cloud.callFunction=r.cloud;
  ui.setTeam(BIRDS);
  await advance();
  assert.equal(calls(r,'getTrial').length,1);
  assert.equal(timers.size,0);
  assert.equal(page.data.canTrial,false);
  assert.deepEqual(page.data.rows,[]);
});

test('the public projection drops stray metadata and rejects malformed or cross-team results',async()=>{
  const r=await setup();
  const trial=await r.sync();
  const page=r.page('trial');
  trial.starters[0].status='injured';
  trial.starters[0].avatar='private-photo';
  trial.bench[0].private='private';
  trial.editor=r.code;
  wx.cloud.callFunction=async req=>req.data.op==='getTrial'?{result:{ok:true,trial}}:r.cloud(req);
  await page.onShow();
  assert.equal(page.data.hasTrial,true);
  assert.doesNotMatch(view(page),/private|LH-|injured|avatar/);
  for(const malformed of [{team:BIRDS},{formation:'433'},{updatedAt:'invalid'},
    {bench:[trial.starters[0]]},{starters:trial.starters.slice(1)}]){
    wx.cloud.callFunction=async req=>req.data.op==='getTrial'?{result:{ok:true,trial:{...trial,...malformed}}}:r.cloud(req);
    await page.refresh();
    assert.equal(page.data.ready,false);
    assert.deepEqual(page.data.rows,[]);
    await page.edit();
    assert.equal(calls(r,'trialForEdit').length,0);
  }
});

test('trial and official views share the pitch and keep status and trial actions separate',()=>{
  const source=file=>fs.readFileSync(path.join(mini,file),'utf8');
  const trial=source('pages/trial/trial.wxml');
  const official=source('pages/lineup/lineup.wxml');
  assert.match(trial,/import src="\.\.\/lineup\/lineup.wxml"/);
  for(const markup of [trial,official])assert.match(markup,/is="lineupPitch"/);
  assert.match(official,/bindtap="chooseStatus"/);
  assert.doesNotMatch(trial,/chooseStatus/);
  assert.match(trial,/保存并同步/);
  assert.match(trial,/公开评论/);
  assert.match(trial,/队内讨论/);
  assert.match(trial,/球队试排 · 所有人可见/);
  assert.match(source('pages/home/home.wxml'),/bindtap="trial">球队试排/);
  assert.match(source('pages/home/home.wxml'),/bindtap="adjust"/);
  const rules=JSON.parse(source('sitemap.json')).rules;
  assert.equal(rules.find(r=>r.page==='pages/trial/trial').action,'disallow');
});
