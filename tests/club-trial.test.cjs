'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {room,WINGS,BIRDS,OLD} = require('./mini-room.cjs');
const {handleClub,runClub} = require('../cloudfunctions/publishLineup/club');
const {resolveWorkspace} = require('../cloudfunctions/publishLineup/security');
const {seasons} = require('../cloudfunctions/publishLineup/club-roster');
const teams = [WINGS,BIRDS,OLD];
const key = team=>'lineups/'+resolveWorkspace({workspaceId:team}).docId;
const app = {auth:()=>({getEndUserInfo:async uid=>({userInfo:{uid,username:'mock',hasPassword:true}})})};
const profile = uid=>({environment:{TCB_UUID:uid,TCB_CONTEXT_KEYS:'TCB_UUID,LOGINTYPE',
  TCB_SOURCE:'web',LOGINTYPE:'OAuth',TCB_ISANONYMOUS_USER:'false'}});
const nonce = n=>String(n).padStart(24,'0');
function fixture(team) {
  const {matchFormat,formations} = resolveWorkspace({workspaceId:team});
  const all = Array.from({length:matchFormat+3},(_,i)=>({
    num:String(i+1),name:'队员'+(i+1),pos:'原位',status:i===2?'injured':'fit',
    avatarHome:'private-photo',id:'keep-'+i,stats:[1,2],captain:i===5
  }));
  return {updatedAtText:'2026-12-01T00:00:00.000Z',snapshot:{
    ...(team===OLD?{}:{workspaceId:team,matchFormat}),formation:formations[0],
    squadData:{starters:all.slice(0,matchFormat),bench:all.slice(matchFormat),custom:'untouched'},
    attendanceData:[{memo:'私密'}],mvpVotesData:[{vote:2}],reviewsData:[{text:'secret'}]
  }};
}
async function setup(team=WINGS) {
  const r = room();
  const admin = await r.join('admin');
  await r.store.set('settings',{systemAdmins:[admin]});
  for (const t of teams) await r.store.set(key(t),fixture(t));
  const web = (user,op,data={},t=team)=>handleClub({app,context:profile(user || 'previous-user'),
    publicOnly:!user,store:r.store,input:{action:user?'club':'clubPublic',op,team:t,...data}});
  const wx = (op,data={},t=team)=>r.api('player',op,data,t);
  const members = seasons[team].members.filter(m=>m.num!=null);
  const approved = async(client,person)=>{
    const {me} = await client('saveProfile',{nickname:'同名球迷'});
    assert.ok((await client('claim',{person})).ok);
    const {claims} = await r.api('admin','pending',{},team);
    const request = claims.find(c=>c.code===me.code).id;
    assert.ok((await r.api('admin','approve',{request,code:me.code},team)).ok);
    return me.code;
  };
  const member = await approved(wx,members[0].person);
  const account = await approved((...args)=>web('other',...args),members[1].person);
  return {...r,web,wx,admin,member,account};
}
function change(result,position=0) {
  const {lineup,trial} = result;
  const current = trial||lineup;
  const starters=current.starters.map(p=>p.num),bench=current.bench.map(p=>p.num);
  [starters[position],bench[0]]=[bench[0],starters[position]];
  return {baseUpdatedAt:lineup.updatedAt,baseTrialAt:trial?.updatedAt||'',formation:current.formation,starters,bench};
}
function checkPublic(trial) {
  assert.deepEqual(Object.keys(trial).sort(),['bench','formation','starters','team','updatedAt']);
  assert.ok(Number.isFinite(Date.parse(trial.updatedAt)));
  for (const player of [...trial.starters,...trial.bench]) {
    assert.deepEqual(Object.keys(player).sort(),['name','num']);
    assert.equal(player.name,'队员'+player.num);
  }
}
test('shared selections cross from WeChat to a guest phone and back via the website for every team',async()=>{
  for (const team of teams) {
    const {wx,web,rows,member,account,store}=await setup(team);
    assert.deepEqual(await web('','getTrial'),{ok:true,trial:null});
    const start=await wx('trialForEdit',{userInfo:{},metadata:'opaque',trialData:{}});
    assert.equal(start.editor,member);
    assert.equal(start.trial,null);
    checkPublic(start.lineup);
    const input=change(start);
    for (const formation of resolveWorkspace({workspaceId:team}).formations) {
      const result=await wx('saveTrial',{trialData:{...input,formation}});
      assert.equal(result.editor,member);
      checkPublic(result.trial);
      const publicResult={ok:true,trial:result.trial};
      assert.deepEqual(await web('','getTrial'),publicResult);
      assert.deepEqual(await web('other','getTrial'),publicResult);
      assert.deepEqual(await wx('getTrial'),publicResult);
      assert.equal(result.trial.starters[0].num,input.starters[0]);
      assert.equal(result.trial.formation,formation);
      input.baseTrialAt=result.trial.updatedAt;
      for (const other of teams.filter(t=>t!==team)) assert.deepEqual(await web('','getTrial',{},other),{ok:true,trial:null});
    }
    const edit=await web('other','trialForEdit');
    assert.equal(edit.editor,account);
    const saved=await web('other','saveTrial',{trialData:change(edit,3)});
    assert.ok(saved.ok);
    assert.deepEqual((await wx('getTrial')).trial,saved.trial);
    assert.deepEqual((await runClub(store,'guest-id',{op:'getTrial',team},'guest')).trial,saved.trial);
    assert.ok(Date.parse(saved.trial.updatedAt)>Date.parse(edit.trial.updatedAt));
    const trials=[...rows].filter(([k])=>k.startsWith('trial_'));
    assert.equal(trials.length,1);
    assert.doesNotMatch(JSON.stringify(trials),/status|photo|captain|votes|reviews|LH-|队员|editor|email|openid/i);
    const last=[...rows.values()].filter(x=>x.op==='saveTrial').at(-1);
    assert.equal(last.by,account);
    assert.equal(last.team,team);
    for (const t of teams) assert.deepEqual(rows.get(key(t)),fixture(t));
  }
});

test('guest comments remain public, membership adds team discussion and trial editing but only for that team',async()=>{
  const {web,wx,api,join,store,rows,member}=await setup();
  const guest=(op,data={})=>runClub(store,'visitor',{op,team:WINGS,scope:'public',...data},'guest');
  await guest('saveProfile',{nickname:'球迷'});
  const {item}=await guest('post',{text:'漂亮',nonce:nonce(1)});
  assert.equal((await wx('feed',{scope:'public'})).items[0].text,'漂亮');
  assert.ok((await wx('reply',{scope:'public',id:item.id,text:'谢谢',nonce:nonce(2)})).ok);
  assert.equal((await guest('feed')).items[0].replies[0].text,'谢谢');
  await wx('post',{scope:'team',text:'队内约球',nonce:nonce(3)});
  assert.equal((await web('other','feed',{scope:'team'})).items[0].text,'队内约球');
  assert.equal((await wx('hello')).canTrial,true);
  assert.equal((await wx('hello',{},BIRDS)).canTrial,false);
  assert.equal((await web('','hello')).canTrial,false);
  assert.equal((await guest('hello')).canTrial,false);
  assert.equal((await api('admin','hello')).canEditLineup,true);
  assert.equal((await api('admin','hello')).canTrial,false);
  assert.equal((await api('admin','feed',{scope:'team'})).code,'MEMBERS_ONLY');
  await assert.rejects(guest('feed',{scope:'team'}),{clubCode:'MEMBERS_ONLY'});
  await assert.rejects(guest('post',{scope:'team',text:'越界',nonce:nonce(4)}),{clubCode:'MEMBERS_ONLY'});
  assert.doesNotMatch(JSON.stringify(await web('','feed',{scope:'public'})),/队内约球/);
  await join('pending');
  await api('pending','claim',{person:seasons[WINGS].members[3].person});
  const trialData=change(await wx('trialForEdit'));
  const before=structuredClone(rows);
  for (const op of ['trialForEdit','saveTrial']) {
    const args=op==='saveTrial'?{trialData}:{};
    assert.equal((await web('',op,args)).code,'LOGIN_REQUIRED');
    await assert.rejects(guest(op,args),{clubCode:'ACCOUNT_REQUIRED'});
    assert.equal((await api('pending',op,args)).code,'MEMBERS_ONLY');
    assert.equal((await api('admin',op,args)).code,'MEMBERS_ONLY');
    assert.equal((await web('other',op,args,BIRDS)).code,'MEMBERS_ONLY');
    assert.equal((await wx(op,args,OLD)).code,'MEMBERS_ONLY');
    assert.equal((await wx(op,{...args,canTrial:true})).code,'INVALID');
  }
  assert.deepEqual(before,rows);
  assert.ok((await wx('saveTrial',{trialData})).ok);
  const visible=await web('','getTrial');
  assert.doesNotMatch(JSON.stringify(visible),/队内约球|LH-/);
  const proposal=change(await wx('trialForEdit'),1);
  assert.ok((await api('admin','revoke',{code:member})).ok);
  assert.equal((await wx('saveTrial',{trialData:proposal})).code,'MEMBERS_ONLY');
  assert.equal((await wx('feed',{scope:'team'})).code,'MEMBERS_ONLY');
  assert.deepEqual(await wx('getTrial'),visible);
});

test('a double save, stale phone or new official roster cannot silently replace a proposal',async()=>{
  const {wx,web,rows,store,admin}=await setup();
  const first=await wx('trialForEdit');
  const attempts=await Promise.all([wx('saveTrial',{trialData:change(first)}),
    web('other','saveTrial',{trialData:change(first,2)})]);
  assert.equal(attempts.filter(x=>x.ok).length,1);
  assert.equal(attempts.find(x=>!x.ok).code,'VERSION_CONFLICT');
  const synced=attempts.find(x=>x.ok).trial;
  const second=await wx('trialForEdit');
  const auditCount=()=>[...rows.values()].filter(x=>x.op==='saveTrial').length;
  const duplicate=await wx('saveTrial',{trialData:{...change(second),
    starters:synced.starters.map(p=>p.num),bench:synced.bench.map(p=>p.num)}});
  assert.deepEqual(duplicate.trial,synced);
  assert.equal(auditCount(),1);
  const next=change(second,2);
  const official=rows.get(key(WINGS));
  official.updatedAtText='2030-01-01T00:00:00.000Z';
  const people=official.snapshot.squadData.starters;
  people[0].status='suspended';
  [people[0],people[1]]=[people[1],people[0]];
  assert.equal((await wx('saveTrial',{trialData:next})).code,'VERSION_CONFLICT');
  assert.deepEqual((await web('','getTrial')).trial,synced);
  people[0].name='新队员';
  official.updatedAtText='2030-01-02T00:00:00.000Z';
  assert.equal((await web('','getTrial')).trial,null);
  const fresh=await wx('trialForEdit');
  assert.equal(fresh.trial,null);
  assert.equal(fresh.lineup.starters[0].name,'新队员');
  assert.equal((await wx('saveTrial',{trialData:next})).code,'VERSION_CONFLICT');
  const published=await web('other','saveTrial',{trialData:change(fresh,2)});
  assert.ok(published.ok);
  assert.notEqual(published.trial.updatedAt,synced.updatedAt);
  assert.equal(published.trial.starters[0].name,'新队员');
  await store.set('settings',{systemAdmins:[admin],paused:true});
  assert.equal((await wx('saveTrial',{trialData:change(fresh)})).code,'PAUSED');
  assert.deepEqual((await wx('getTrial')).trial,published.trial);
  assert.equal(auditCount(),2);
});

test('only complete number permutations are accepted, no submitted status, name, message, extra player or identifier',async()=>{
  const {wx,rows,web}=await setup();
  const data=change(await wx('trialForEdit'));
  const before=structuredClone(rows);
  for (const patch of [{formation:'433'},{formation:'other'},{starters:[]},{bench:[]},
    {starters:[String(data.starters[0]),...data.starters.slice(1)]},
    {starters:[data.bench[0],...data.starters.slice(1)]},{bench:[999,...data.bench.slice(1)]},
    {starters:[{num:data.starters[0],name:'自定'},...data.starters.slice(1)]},{team:BIRDS},
    {op:'saveLineup'},{canTrial:true},{changes:[]},{status:'yellow'},{avatar:'secret'},{note:'队内'},
    {editor:'wrong'},{text:'留言'},{lineupData:{}}]) {
    const response=await wx('saveTrial',{trialData:{...data,...patch}});
    assert.equal(response.code,'INVALID_LINEUP',JSON.stringify(patch));
  }
  for (const extra of [{trialData:null},{trialData:[]},{trialData:{}},{starters:data.starters},
    {lineupData:{}},{trialData:undefined},{text:'队内'}]) {
    assert.equal((await web('other','saveTrial',{trialData:data,...extra})).code,'INVALID_LINEUP');
  }
  for (const patch of [{baseTrialAt:0},{baseTrialAt:'earlier'},{baseUpdatedAt:'invalid'}]){
    assert.equal((await wx('saveTrial',{trialData:{...data,...patch}})).code,'VERSION_CONFLICT');
  }
  assert.deepEqual(rows,before);
  const saved=await wx('saveTrial',{trialData:data,userInfo:{test:true},metadata:'opaque'});
  assert.ok(saved.ok);
  const record=[...rows.entries()].find(([k])=>k.startsWith('trial_'))[1];
  record.note='不能展示';
  record.editor='不能展示';
  assert.deepEqual((await web('','getTrial')).trial,saved.trial);
  record.starters[0]=record.starters[1];
  assert.deepEqual(await web('','getTrial'),{ok:false,code:'LINEUP_UNAVAILABLE'});
  rows.delete(key(WINGS));
  assert.equal((await wx('trialForEdit')).code,'LINEUP_UNAVAILABLE');
  assert.equal((await wx('getTrial')).code,'LINEUP_UNAVAILABLE');
});

test('a failed private audit write rolls back the entire selection',async()=>{
  const {wx,web,store,rows}=await setup();
  const input=change(await wx('trialForEdit'));
  const before=structuredClone(rows);
  const atomic=store.atomic;
  store.atomic=task=>atomic(tx=>task({...tx,async set(id,record) {
    if (id.startsWith('a_')) throw Error('offline');
    return tx.set(id,record);
  }}));
  assert.deepEqual(await web('other','saveTrial',{trialData:input}),{ok:false,code:'UNAVAILABLE'});
  assert.deepEqual(rows,before);
  assert.deepEqual(await web('','getTrial'),{ok:true,trial:null});
});
