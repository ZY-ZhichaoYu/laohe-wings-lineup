'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {room,event,tick,gate,WINGS,BIRDS,OLD,ui,mini}=require('./mini-room.cjs');
const model=require('../miniprogram/utils/lineup');
const {slots}=require('../cloudfunctions/publishLineup/club-formations');
const {seasons}=require('../cloudfunctions/publishLineup/club-roster');
const {clubStore}=require('../cloudfunctions/publishLineup/club-store');
const {runClub}=require('../cloudfunctions/publishLineup/club');
const {resolveWorkspace}=require('../cloudfunctions/publishLineup/security');

const teams=[WINGS,BIRDS,OLD];
const key=team=>'lineups/'+resolveWorkspace({workspaceId:team}).docId;
const claimFor=(code,team,person,extra={})=>{
  const {name,num}=seasons[team].members.find(p=>p.person===person);
  return {code,team,person,name,num,expires:new Date(Date.now()+60000).toISOString(),...extra};
};
async function adminRoom(){
  const r=room();
  const admin=await r.join('operator','球场边');
  const approvals=[claimFor(admin,BIRDS,'p21')];
  await r.store.set('settings',{systemAdmins:[admin],operatorApprovals:approvals,other:'keep'});
  r.client.user='operator';
  return {...r,admin,approvals};
}
async function approve(r,user,team,person){
  const code=await r.join(user);
  const claim=await r.api(user,'claim',{person},team);
  assert.equal(claim.ok,true);
  const {claims}=await r.api('operator','pending',{},team);
  const {id}=claims.find(c=>c.code===code);
  assert.equal((await r.api('operator','approve',{code,request:id},team)).ok,true);
  return code;
}
function fixture(team){
  const count=team===OLD?11:8;
  const build=(k,i)=>({num:String(i+1),name:'同学'+(i+1),status:i===2?'yellow':'fit',pos:'A'+i,
    role:'原位置'+i,stats:[2,5],id:'player'+i,captain:i===3,positions:['ST','GK'],
    avatarHome:'photo-'+i,avatarAway:'',useDefaultPhotos:false,extra:{keep:true}});
  const all=Array.from({length:count+4},build);
  return {updatedAtText:'2030-01-01T00:00:00.000Z',schemaVersion:2,snapshot:{
    ...(team===OLD?{}:{workspaceId:team,matchFormat:8}),formation:team===OLD?'4231':'8-322',
    squadData:{starters:all.slice(0,count),bench:all.slice(count),custom:'preserve'},
    attendanceData:[{memo:'带球'}],mvpVotesData:[{vote:2}],reviewsData:[{unique:'private'}],
    teamData:{name:'不改名'},coachData:{name:'教练'},legendsData:['legends']}};
}
async function setup(){
  const r=await adminRoom();
  for(const team of teams)await r.store.set(key(team),fixture(team));
  const member=await approve(r,'friend',WINGS,'p03');
  return {...r,member};
}

test('one pre-verified claim joins the intended team and leaves three management scopes separate from private discussions',async()=>{
  const {api,store,admin,join,show,nav,rows}=await adminRoom();
  const twin=await join('twin','球场边');
  for(const team of teams){
    const state=await api('operator','hello',{},team);
    assert.ok(state.systemAdmin && state.canReviewMembers && state.canEditLineup);
    assert.equal(state.teamReader,false);
    assert.equal(state.captain,false);
    assert.equal((await api('twin','hello',{},team)).systemAdmin,false);
    assert.equal((await api('operator','feed',{scope:'team'},team)).code,'MEMBERS_ONLY');
    assert.equal((await api('operator','pending',{},team)).ok,true);
    for(const spoof of [{systemAdmin:true},{teamReader:true},{canManage:true},{canReviewMembers:true},{canEditLineup:true},{operatorApprovals:[]}]){
      assert.equal((await api('twin','hello',spoof,team)).code,'INVALID');
    }
  }
  assert.notEqual(twin,admin);
  const me=await show('me');
  assert.equal(me.data.systemAdmin,true);
  assert.equal(me.data.captain,false);
  await me.chooseTeam(event({team:BIRDS}));
  me.claim();
  me.filterMembers(event({},'5'));
  assert.equal(me.data.matches.length,1);
  me.selectMember(event({index:me.data.matches[0].index}));
  await me.changeClaim();
  assert.equal(me.data.badgeTeam,BIRDS);
  assert.match(me.data.person.badge,/5 号.*俞智超/);
  assert.equal(me.data.pending,'');
  me.lineup();
  assert.deepEqual(nav,['/pages/lineup/lineup?team='+BIRDS]);
  assert.deepEqual(await store.get('player_p21'),{code:admin});
  assert.deepEqual(await store.get('settings'),{systemAdmins:[admin],other:'keep',operatorApprovals:[]});
  assert.equal([...rows.values()].filter(x=>x.op==='operatorVerified').length,1);
  assert.equal((await api('operator','claim',{person:'p21'},BIRDS)).code,'ALREADY_CLAIMED');
  assert.equal((await api('twin','claim',{person:'p21'},BIRDS)).code,'OCCUPIED');
  for(const team of teams){
    const info=await api('operator','hello',{},team);
    assert.equal(info.teamReader,team===BIRDS);
    assert.equal(info.captain,false);
    assert.equal(info.canEditLineup,true);
    assert.equal((await api('operator','feed',{scope:'team'},team)).ok,team===BIRDS);
  }
  const item=(await api('operator','post',{text:'到场',scope:'public',nonce:'a'.repeat(24)},WINGS)).item;
  assert.equal(item.author.badge.num,5);
  assert.equal(item.author.badge.team,BIRDS);
  const pub=(await api('twin','profile',{code:admin})).profile;
  for(const data of [pub,item.author]){
    assert.equal(data.nickname,'球场边');
    assert.deepEqual(Object.keys(data).filter(k=>/admin|member|manage|captain|openid|identity|operator|claims/i.test(k)),[]);
  }
  await me.chooseTeam(event({team:OLD}));
  await me.review();
  assert.deepEqual(me.data.queue,{claims:[],reports:[]});
  assert.equal(me.data.teamReader,false);
  me.onHide();
  assert.equal(me.data.systemAdmin,false);
  assert.equal(me.data.canEditLineup,false);
  assert.equal(me.data.queue,null);
});

test('wrong team, person, profile, expired or stale pre-verification cannot turn self-approval into a grant',async()=>{
  for(const extra of [{team:OLD},{person:'p01'},{code:'other'},{name:'不同名'},{num:99},{expires:'2020-01-01'},{expires:''}]){
    const {store,admin,api}=await adminRoom();
    const row=claimFor(admin,BIRDS,'p21',extra);
    await store.set('settings',{systemAdmins:[admin],operatorApprovals:[row]});
    const pending=await api('operator','claim',{person:'p21'},BIRDS);
    assert.equal(pending.pending.person,'p21');
    assert.equal((await api('operator','hello',{},BIRDS)).teamReader,false);
    const req=(await api('operator','pending',{},BIRDS)).claims[0];
    assert.equal((await api('operator','approve',{code:admin,request:req.id},BIRDS)).code,'FORBIDDEN');
    assert.equal(await store.get('player_p21'),undefined);
  }
  const {store,api,admin,approvals}=await adminRoom();
  await store.set('player_p21',{code:'different'});
  assert.equal((await api('operator','claim',{person:'p21'},BIRDS)).code,'OCCUPIED');
  assert.deepEqual((await store.get('settings')).operatorApprovals,approvals);
  assert.equal((await store.get('p_'+admin)).badge,null);
  for(const source of ['account','guest']){
    const me=await runClub(store,source,{team:WINGS,op:'saveProfile',nickname:'同名同学'},source);
    await store.set('settings',{systemAdmins:[me.me.code]});
    const result=await runClub(store,source,{team:WINGS,op:'hello'},source);
    assert.equal(result.systemAdmin,false);
    assert.equal(result.canEditLineup,false);
  }
});

test('reports never disclose other teams to an administrator, including author, body and moderation actions',async()=>{
  const r=await adminRoom();
  await approve(r,'friend',WINGS,'p01');
  await approve(r,'other',WINGS,'p02');
  for(const scope of ['public','team']){
    const post=await r.api('friend','post',{text:scope==='team'?'只给队内看':'球场上',scope,nonce:'c'.repeat(24)});
    assert.equal(post.ok,true);
    const id=post.item.id;
    assert.equal((await r.api('other','report',{scope,id})).ok,true);
    if(scope==='team'){
      for(const op of ['dismiss','remove','reply','report']){
        assert.equal((await r.api('operator',op,{scope,id})).code,'MEMBERS_ONLY');
      }
      assert.equal((await r.api('operator','remove',{scope:'public',id})).code,'MISSING');
    }
  }
  const queue=await r.api('operator','pending');
  assert.deepEqual(queue.reports,[]);
  const publicReport=(await r.store.get('reports_'+WINGS)).items[0];
  for(const op of ['remove','dismiss']){
    assert.equal((await r.api('operator',op,{id:publicReport.id,scope:'public'})).code,'FORBIDDEN');
  }
  assert.doesNotMatch(JSON.stringify(queue),/只给队内看/);
  const me=await r.show('me');
  await me.review();
  assert.equal(me.data.queue.reports.length,0);
  assert.deepEqual((await r.store.get('reports_'+WINGS)).items.map(i=>i.scope),['public','team']);
});

test('a team member can edit only the verified team and a revoked or paused session cannot save',async()=>{
  const {api,member,store,admin,join,rows}=await setup();
  const watcher=await join('watcher'),captain=await join('captain');
  await store.set('settings',{systemAdmins:[admin],captains:{[WINGS]:[captain]}});
  assert.ok(watcher);
  assert.equal((await api('captain','hello')).teamReader,true);
  for(const user of ['watcher','captain']){
    assert.equal((await api(user,'lineupForEdit')).code,'FORBIDDEN');
    assert.equal((await api(user,'saveLineup')).code,'FORBIDDEN');
  }
  for(const team of [BIRDS,OLD]){
    assert.equal((await api('friend','lineupForEdit',{},team)).code,'FORBIDDEN');
    assert.equal((await api('friend','saveLineup',{},team)).code,'FORBIDDEN');
  }
  const {lineup}=await api('friend','lineupForEdit');
  const save=model.change(lineup,model.swap(lineup,1,2));
  await store.set('settings',{systemAdmins:[admin],paused:true});
  assert.equal((await api('operator','saveLineup',save)).code,'PAUSED');
  assert.equal((await api('friend','saveLineup',save)).code,'PAUSED');
  await store.set('settings',{systemAdmins:[admin]});
  assert.equal((await api('operator','revoke',{code:member})).ok,true);
  assert.equal((await api('friend','saveLineup',save)).code,'FORBIDDEN');
  assert.equal((await api('friend','feed',{scope:'team'})).code,'MEMBERS_ONLY');
  assert.deepEqual(rows.get(key(WINGS)),fixture(WINGS));
});

test('all seven formations retain web slot order, bench, photos and match data on round-trip edits',async()=>{
  const src=fs.readFileSync(path.join(mini,'..','assets','lineup.js'),'utf8');
  const object=src.split('const FORMATIONS = ')[1].split(/\r?\n};/)[0];
  const web=vm.runInNewContext('('+object+'\n})',{LaoheCompetition:require('../assets/competition')});
  assert.deepEqual(Object.keys(slots).sort(),Object.keys(web).sort());
  const {api,rows,admin}=await setup();
  for(const team of teams){
    const original=fixture(team),old=original.snapshot.squadData;
    const originals=old.starters.concat(old.bench);
    for(const option of model.formations(old.starters.length)){
      const formation=option.value;
      const {lineup}=await api('operator','lineupForEdit',{},team);
      assert.equal(model.valid(lineup,team),true);
      assert.doesNotMatch(JSON.stringify(lineup),/photo|reviews|vote|coach|private|avatar|captain|id|attendance/);
      const changed=model.status(model.swap({...lineup,formation},1,12),3,'red');
      const body=model.change(lineup,changed);
      const result=await api('operator','saveLineup',body,team);
      assert.equal(result.ok,true);
      assert.equal(result.editor,admin);
      assert.ok(Date.parse(result.lineup.updatedAt)>Date.parse(lineup.updatedAt));
      const record=rows.get(key(team)),saved=record.snapshot,after=saved.squadData;
      assert.deepEqual({...saved,squadData:old,formation:original.snapshot.formation},original.snapshot);
      assert.equal(after.custom,'preserve');
      const expected=Array.from(web[formation].slots,slot=>[slot.playerIndex,slot.pos,slot.role]);
      assert.deepEqual(slots[formation],expected);
      const wanted=expected.map(([i])=>body.starters[i]);
      assert.deepEqual(model.pitch(result.lineup).rows.flatMap(row=>row.players.map(p=>p.num)),wanted);
      assert.deepEqual(ui.normalize(team,saved).rows.flatMap(row=>row.players.map(p=>p.num)),wanted);
      for(const [i,pos,role] of expected){
        const player=after.starters[i];
        if(formation!==lineup.formation || Number(player.num)!==lineup.starters[i].num){
          assert.equal(player.pos,pos);
          assert.equal(player.role,role);
        }
      }
      for(const player of after.starters.concat(after.bench)){
        const {name,status,pos,role,...stable}=player;
        const before=originals.find(p=>p.num===player.num);
        assert.equal(name,before.name);
        assert.equal(status,player.num==='3'?'red':before.status);
        assert.deepEqual({...stable,name,status:before.status,pos:before.pos,role:before.role},before);
      }
      assert.equal(ui.normalize(team,saved).starters.find(p=>p.num===3).stateLabel,'红牌');
    }
  }
  const audit=[...rows.values()].filter(row=>row.op==='saveLineup');
  assert.equal(audit.length,10);
  assert.ok(audit.every(row=>row.by===admin && !JSON.stringify(row).includes('photo-')));
});

test('WeChat transport metadata is isolated from a strict lineup body on reads and saves',async()=>{
  const {client,cloud,show,rows,calls,api}=await setup();
  client.user='friend';
  const extra={userInfo:{openId:'not-used'},runtimeTrace:{request:'opaque'}};
  assert.equal((await api('friend','lineupForEdit',extra)).code,'INVALID_LINEUP');
  wx.cloud.callFunction=options=>cloud({...options,data:{...options.data,...extra}});
  const page=await show('lineup');
  assert.equal(page.data.ready,true);
  assert.deepEqual(calls.at(-1).lineupData,{});
  page.select(event({num:1}));
  page.chooseStatus(event({status:'yellow'}));
  await page.save();
  assert.equal(page.data.saved,true);
  const packet=calls.at(-1);
  assert.equal(packet.op,'saveLineup');
  assert.equal(packet.formation,undefined);
  assert.deepEqual(packet.lineupData.changes,[{num:1,status:'yellow'}]);
  assert.equal(rows.get(key(WINGS)).snapshot.squadData.starters[0].status,'yellow');
  assert.deepEqual(rows.get(key(OLD)),fixture(OLD));
  assert.equal([...rows.values()].filter(r=>r.op==='saveLineup').length,1);
  assert.doesNotMatch(JSON.stringify([...rows.values()]),/opaque|not-used/);
});

test('nested lineup data cannot override the operation, team, permissions or stored profile',async()=>{
  const {rows,api}=await setup();
  const read={lineupData:{},metadata:'opaque'};
  const {lineup}=await api('friend','lineupForEdit',read);
  const body=model.change(lineup,model.swap(lineup,1,9));
  for(const bad of [null,false,[],12,'data',{op:'saveLineup'},{team:OLD},{userInfo:{}},{systemAdmin:true},
    {docId:'current'},{workspaceId:OLD},{snapshot:{}},{profile:{}},{formation:body.formation}]){
    assert.equal((await api('friend','lineupForEdit',{lineupData:bad})).code,'INVALID_LINEUP');
  }
  for(const bad of [{op:'lineupForEdit'},{team:OLD},{systemAdmin:true},{captain:true},{lineupData:{}},
    {avatarHome:'keep'},{snapshot:{}},{docId:'current'},{profile:{}},{userInfo:{}},{changes:[{num:1,status:'fit',name:'x'}]}]){
    assert.equal((await api('friend','saveLineup',{lineupData:{...body,...bad}})).code,'INVALID_LINEUP');
  }
  assert.equal((await api('friend','saveLineup',{lineupData:body,bench:body.bench})).code,'INVALID_LINEUP');
  assert.equal((await api('friend','saveLineup',{lineupData:body,systemAdmin:true})).code,'INVALID');
  assert.equal((await api('friend','saveLineup',{lineupData:body},BIRDS)).code,'FORBIDDEN');
  assert.deepEqual(rows.get(key(WINGS)),fixture(WINGS));
  assert.deepEqual(rows.get(key(BIRDS)),fixture(BIRDS));
  assert.equal([...rows.values()].some(r=>r.op==='saveLineup'),false);
});

test('the editor distinguishes validation errors from a connection failure and preserves drafts',async()=>{
  const {client,cloud,page}=await setup();
  client.user='friend';
  const screen=page('lineup');
  const reply=code=>async()=>({result:{ok:false,code}});
  wx.cloud.callFunction=reply('INVALID_LINEUP');
  await screen.onShow();
  assert.match(screen.data.error,/未通过校验/);
  assert.doesNotMatch(screen.data.error,/未保存/);
  wx.cloud.callFunction=cloud;
  await screen.refresh();
  screen.select(event({num:1}));
  screen.select(event({num:9}));
  wx.cloud.callFunction=reply('LINEUP_UNAVAILABLE');
  await screen.refresh();
  assert.match(screen.data.error,/完整的云端阵容.*未保存/);
  assert.equal(screen.data.dirty,true);
  assert.equal(screen.data.rows[0].players[0].num,9);
});

test('edits accept only complete permutations, approved statuses and the matching version',async()=>{
  const {api,rows}=await setup();
  const {lineup}=await api('friend','lineupForEdit');
  const input=model.change(lineup,model.swap(lineup,1,9));
  const bad=[{starters:[...input.starters,99]},{bench:[]},{bench:[0,1,2,3]},
    {starters:input.starters.map(()=>1)},{formation:'433'},{formation:'__proto__'},
    {snapshot:{}},{docId:'current'},{workspaceId:OLD},{captain:true},{profile:{}},{changes:null},
    {changes:[{num:0,status:'fit'}]},{changes:[{num:2,status:'fit',name:'匿名'}]},
    {changes:[{num:2,status:'red'},{num:2,status:'fit'}]},
    {changes:[{num:2,status:'__proto__'}]},{changes:[{num:2,status:'unlisted'}]},
    {changes:[{num:2,status:'suspended',avatarHome:'replace'}]}];
  for(const item of bad){
    const result=await api('friend','saveLineup',{...input,...item});
    assert.ok(['INVALID','INVALID_LINEUP'].includes(result.code));
  }
  assert.equal((await api('friend','saveLineup',{...input,baseUpdatedAt:''})).code,'VERSION_CONFLICT');
  assert.equal((await api('friend','saveLineup',model.change(lineup,lineup))).lineup.updatedAt,lineup.updatedAt);
  assert.deepEqual(rows.get(key(WINGS)),fixture(WINGS));
  assert.equal([...rows.values()].some(r=>r.op==='saveLineup'),false);
  rows.get(key(WINGS)).snapshot.workspaceId=BIRDS;
  assert.equal((await api('friend','lineupForEdit')).code,'LINEUP_UNAVAILABLE');
  assert.equal((await api('friend','saveLineup',input)).code,'LINEUP_UNAVAILABLE');
});

test('simultaneous member and manager saves cannot replace each other or restore deleted data',async()=>{
  const {api,rows,member}=await setup();
  const {lineup}=await api('friend','lineupForEdit');
  const first=model.status(lineup,1,'injured');
  const second=model.status(lineup,2,'suspended');
  const answers=await Promise.all([api('friend','saveLineup',model.change(lineup,first)),
    api('operator','saveLineup',model.change(lineup,second))]);
  assert.equal(answers[0].ok,true);
  assert.equal(answers[1].code,'VERSION_CONFLICT');
  assert.equal([...rows.values()].find(row=>row.op==='saveLineup').by,member);
  const live=answers[0].lineup;
  const merged=model.merge(lineup,second,live);
  const mix=await api('operator','saveLineup',model.change(live,merged));
  assert.deepEqual(mix.lineup.starters.slice(0,2).map(p=>p.status),['injured','suspended']);
  assert.equal(model.merge(lineup,model.status(lineup,1,'red'),live),null);
  assert.equal(model.merge(lineup,model.swap(lineup,1,4),model.swap(lineup,3,5)),null);
  const renamed=structuredClone(live);
  renamed.bench[1].name='新队员';
  assert.equal(model.merge(lineup,second,renamed),null);
  assert.equal(model.merge(lineup,second,{...live,bench:[]}),null);
});

test('the production store uses narrow fields on the transaction and rolls back failed saves',async()=>{
  const log=[];
  const doc=fixture(OLD);
  let failSave=false;
  const transaction={
    collection(collection){return {doc(id){
      log.push([collection,id]);
      return {get:async()=>({data:[doc]}),update:async patch=>{log.push(patch);return {updated:failSave?0:1};}};
    }};},
    commit:async()=>log.push('commit'),rollback:async()=>log.push('rollback')
  };
  const db={startTransaction:async()=>transaction};
  const update=()=>clubStore(db).atomic(async tx=>{
    const row=await tx.readLineup('current');
    assert.ok(!row.snapshot.mvpVotesData && !row.snapshot.reviewsData);
    await tx.saveLineup('current',row.snapshot.formation,row.snapshot.squadData,new Date());
  });
  await update();
  assert.deepEqual(log.slice(0,2),[['lineups','current'],['lineups','current']]);
  assert.deepEqual(Object.keys(log[2]).sort(),['snapshot.formation','snapshot.squadData.starters',
    'snapshot.squadData.bench','updatedAt','updatedAtText','updatedBy','clientUpdatedAt'].sort());
  assert.equal(log[2].updatedBy,'team-member');
  assert.equal(log[3],'commit');
  log.length=0;
  failSave=true;
  await assert.rejects(update,/lineup unavailable/);
  assert.equal(log.filter(s=>s==='rollback').length,3);
  assert.equal(log.includes('commit'),false);
});

test('lineup editor works from home and member profile and only writes after explicit confirmation',async()=>{
  const {client,show,page,api,app,calls,nav,rows,dialogs}=await setup();
  client.user='friend';
  const home=page('home');
  home.setData({squad:{live:true},loading:false});
  home.adjust();
  const me=await show('me');
  me.lineup();
  assert.deepEqual(nav,Array(2).fill('/pages/lineup/lineup?team='+WINGS));
  const lineup=await show('lineup');
  assert.equal(lineup.data.ready,true);
  assert.equal(lineup.data.dirty,false);
  assert.equal(lineup.data.team,WINGS);
  assert.equal(lineup.data.rows.length,4);
  assert.doesNotMatch(JSON.stringify(lineup.data),/photo-|avatar|private|attendance|custom|LH-/);
  lineup.select(event({num:1}));
  await lineup.save();
  assert.equal(dialogs.length,0);
  lineup.select(event({num:9}));
  assert.equal(lineup.data.rows[0].players[0].num,9);
  assert.equal(lineup.data.bench[0].num,1);
  lineup.undo();
  assert.equal(lineup.data.dirty,false);
  lineup.chooseFormation(event({formation:'4231'}));
  assert.equal(lineup.data.dirty,false);
  lineup.chooseFormation(event({formation:'8-331'}));
  lineup.select(event({num:1}));
  lineup.select(event({num:9}));
  lineup.select(event({num:9}));
  lineup.chooseStatus(event({status:'injured'}));
  assert.ok(lineup.data.notes.length>2);
  client.confirm=false;
  await lineup.save();
  assert.equal(calls.filter(c=>c.op==='saveLineup').length,0);
  assert.deepEqual(rows.get(key(WINGS)),fixture(WINGS));
  assert.match(dialogs.at(-1),/健康 → 受伤/);
  client.confirm=true;
  await Promise.all([lineup.save(),lineup.save()]);
  assert.equal(calls.filter(c=>c.op==='saveLineup').length,1);
  assert.equal(lineup.data.dirty,false);
  assert.equal(lineup.data.saved,true);
  assert.equal(lineup.data.undoable,false);
  const result=(await api('friend','lineupForEdit')).lineup;
  assert.equal(result.formation,'8-331');
  assert.equal(result.starters[0].num,9);
  assert.equal(result.starters[0].status,'injured');
  assert.equal(result.bench[0].num,1);
  lineup.select(event({num:2}));
  lineup.select(event({num:3}));
  app.globalData.team=BIRDS;
  await lineup.save();
  assert.equal(calls.filter(c=>c.op==='saveLineup').length,1);
  lineup.onUnload();
  assert.equal(lineup.draft,null);
});

test('parallel edits require a new confirmation or a deliberate reload and never silently overwrite',async()=>{
  const {client,show,api,calls}=await setup();
  client.user='friend';
  const screen=await show('lineup');
  screen.select(event({num:1}));
  screen.select(event({num:2}));
  let current=(await api('operator','lineupForEdit')).lineup;
  await api('operator','saveLineup',model.change(current,model.status(current,2,'red')));
  await screen.save();
  assert.equal(screen.data.conflict,false);
  assert.match(screen.data.message,/再保存/);
  assert.equal(screen.data.dirty,true);
  assert.equal(screen.data.rows[0].players[0].status,'red');
  assert.equal(calls.filter(c=>c.op==='saveLineup').length,1);
  current=(await api('operator','lineupForEdit')).lineup;
  assert.equal(current.starters[0].num,1);
  await api('operator','saveLineup',model.change(current,model.swap(current,2,3)));
  await screen.save();
  assert.equal(screen.data.conflict,true);
  assert.equal(screen.data.rows[0].players[0].num,2);
  screen.undo();
  await screen.save();
  assert.equal(calls.filter(c=>c.op==='saveLineup').length,2);
  client.confirm=false;
  await screen.reload();
  assert.equal(screen.data.conflict,true);
  client.confirm=true;
  await screen.reload();
  assert.equal(screen.data.conflict,false);
  assert.equal(screen.data.rows[0].players[0].num,1);
  assert.equal(screen.data.rows[0].players[1].num,3);
  assert.equal(screen.data.dirty,false);
});

test('lost save response, account changes and revoked membership are reconciled without replaying drafts',async()=>{
  const {client,show,api,member,cloud,rows}=await setup();
  client.user='friend';
  const screen=await show('lineup');
  screen.select(event({num:1}));
  screen.select(event({num:2}));
  wx.cloud.callFunction=async p=>{
    const value=await cloud(p);
    if(p.data.op==='saveLineup')throw Error('transport');
    return value;
  };
  await screen.save();
  assert.equal(screen.data.dirty,true);
  assert.match(screen.data.error,/保存结果/);
  wx.cloud.callFunction=cloud;
  await screen.refresh();
  assert.equal(screen.data.dirty,false);
  assert.equal([...rows.values()].filter(x=>x.op==='saveLineup').length,1);
  screen.select(event({num:3}));
  screen.chooseStatus(event({status:'red'}));
  screen.onHide();
  assert.equal(screen.data.ready,false);
  assert.deepEqual(screen.data.rows,[]);
  client.user='operator';
  await screen.onShow();
  assert.equal(screen.data.dirty,false);
  client.user='friend';
  await screen.refresh();
  screen.select(event({num:4}));
  screen.select(event({num:5}));
  await api('operator','revoke',{code:member});
  await screen.save();
  assert.equal(screen.data.ready,false);
  assert.equal(screen.data.join,true);
  assert.equal(screen.draft,null);
  assert.equal([...rows.values()].filter(x=>x.op==='saveLineup').length,1);
});

test('an unauthorised visitor gets a membership link and late replies cannot reopen an editor',async()=>{
  const {client,show,cloud,nav,app,calls,page}=await setup();
  client.user='visitor';
  const screen=await show('lineup');
  assert.equal(screen.data.join,true);
  screen.mine();
  assert.equal(app.globalData.memberEntry,WINGS);
  assert.deepEqual(nav,['/pages/me/me']);
  screen.select(event({num:2}));
  await screen.save();
  assert.equal(calls.some(c=>c.op==='saveLineup'),false);
  client.user='operator';
  const delay=gate();
  wx.cloud.callFunction=async p=>{await delay.wait;return cloud(p);};
  const view=page('lineup');
  const loading=view.onShow();
  await tick();
  view.onHide();
  delay.release();
  await loading;
  assert.equal(view.data.ready,false);
  assert.deepEqual(view.data.rows,[]);
  assert.ok(!JSON.parse(fs.readFileSync(path.join(mini,'sitemap.json'),'utf8')).rules
    .filter(rule=>rule.page==='pages/lineup/lineup').some(rule=>rule.action!=='disallow'));
});
