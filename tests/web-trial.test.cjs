'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Trial = require('../assets/club-trial');
const competition = require('../assets/competition');
const {room,gate,WINGS,BIRDS,OLD} = require('./mini-room.cjs');
const {handleClub} = require('../cloudfunctions/publishLineup/club');
const {seasons} = require('../cloudfunctions/publishLineup/club-roster');
const {resolveWorkspace} = require('../cloudfunctions/publishLineup/security');

function lineup(team=WINGS) {
  const {matchFormat,formations} = resolveWorkspace({workspaceId:team});
  const all = Array.from({length:matchFormat+2},(_,num)=>({
    num,name:'同名'+num%2,status:'injured',privateNote:'do not copy',avatar:'private'
  }));
  return {team,formation:formations[0],updatedAt:'2026-11-27T00:01:00.000Z',
    starters:all.slice(0,matchFormat),bench:all.slice(matchFormat)};
}
const session = () => ({signedIn:true,badge:WINGS,canTrial:true,code:'FIXTURE'});
function client(options={}) {
  return Trial.create({
    active:WINGS, access:session, changed(){}, denied(){},
    read:async id=>({ok:true,trial:lineup(id)}),
    request:async()=>({ok:true,lineup:lineup(),trial:null,editor:'FIXTURE'}),
    ...options
  });
}

test('the real pitch slot order is used for every format, including 4-2-3-1 and 3-5-2',()=>{
  const main = fs.readFileSync(require.resolve('../assets/lineup.js'),'utf8');
  const formations = vm.runInNewContext(main.slice(main.indexOf('const FORMATIONS ='),
    main.indexOf('const SVG_AVATAR ='))+'\nFORMATIONS;', {LaoheCompetition:competition});
  for (const id of [WINGS,BIRDS,OLD]) {
    for (const formation of resolveWorkspace({workspaceId:id}).formations) {
      const sheet = Trial.project(id,{...lineup(id),formation});
      const rows = Trial.rows(sheet,formations);
      assert.deepEqual(rows.flat().map(p=>p.num),Array.from(formations[formation].slots,s=>s.playerIndex));
      assert.equal(rows.at(-1)[0].role,'门将');
      assert.equal(rows.at(-1).length,1);
      assert.doesNotMatch(JSON.stringify(sheet),/private|avatar|status|injured/);
    }
  }
});

test('anonymous, unverified, other-team and site-admin accounts cannot request an editor',async()=>{
  for (const identity of [{}, {...session(),signedIn:false}, {...session(),badge:BIRDS},
    {...session(),canTrial:false,systemAdmin:true,canEditLineup:true,teamReader:true},
    {...session(),canTrial:undefined}, {...session(),paused:true}]) {
    let writes=0;
    const c=client({access:()=>identity,request:async()=>{writes++;}});
    for (const id of [WINGS,BIRDS,OLD]) {
      await c.open(id);
      await c.edit();
      await c.save();
      assert.equal(c.current().trial.team,id);
      assert.ok(!c.current().draft);
    }
    assert.equal(writes,0);
  }
});

test('a late public response cannot replace another team, a newer revision, or a closed page',async()=>{
  const old=gate();
  let slow=true;
  const c=client({read:async id=>slow ? old.wait : {ok:true,trial:lineup(id)}});
  const a=c.open(WINGS);
  slow=false;
  await c.open(BIRDS);
  old.release({ok:true,trial:lineup(WINGS)});
  await a;
  assert.equal(c.current().trial.team,BIRDS);
  assert.equal(c.owner(),'');
  const next=gate();
  let n=0;
  const v=client({read:async()=>++n===2?{ok:true,trial:lineup()}:next.wait});
  const before=v.open();
  await v.refresh();
  next.release({ok:true,trial:null});
  await before;
  assert.equal(v.current().trial.team,WINGS);
  const open=v.refresh();
  v.close();
  await open;
  assert.equal(v.current(),null);
});

test('mismatched teams, rosters and editors, duplicate numbers and revoked credentials fail closed',async()=>{
  const bad=lineup();
  bad.starters[0].num=bad.starters[1].num;
  for (const raw of [bad,lineup(OLD),{...lineup(),formation:'433'},{...lineup(),updatedAt:''}]) {
    assert.throws(()=>Trial.project(WINGS,raw));
  }
  const other=lineup();
  other.bench[0].name='新队员';
  for (const response of [{editor:'other'}, {trial:other}, {lineup:lineup(BIRDS)}, {ok:false,code:'MEMBERS_ONLY'}]) {
    const c=client({request:async()=>({ok:true,editor:'FIXTURE',lineup:lineup(),trial:null,...response})});
    await c.open(); await c.edit();
    assert.ok(!c.current().draft);
    assert.equal(c.current().error,true);
  }
  const identity=session();
  const c=client({access:()=>identity});
  await c.open(); await c.edit();
  c.adjust(null,0);
  c.adjust(null,8);
  assert.equal(c.current().draft.starters[0].num,8);
  identity.code='changed';
  c.identityChanged();
  assert.ok(!c.current().draft);
  assert.ok(!c.current().lineup);
});

test('only explicit save sends the five proposal fields. A conflict keeps the proposal until reload',async()=>{
  const original=lineup(),requests=[],broadcast=gate();
  const c=client({request:async(op,payload)=>{
    requests.push({op,payload});
    if (op==='saveTrial') return broadcast.wait;
    return {ok:true,lineup:original,trial:null,editor:'FIXTURE'};
  }});
  await c.open(); await c.edit();
  c.adjust(null,0); c.adjust(null,8); c.adjust('8-331');
  await c.open(BIRDS); await c.refresh();
  assert.equal(c.current().team,WINGS);
  assert.deepEqual(requests.map(r=>r.op),['trialForEdit']);
  assert.equal(original.starters[0].num,0);
  const syncing=c.save();
  await c.save();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[1],{op:'saveTrial',payload:{trialData:{
    formation:'8-331',starters:[8,1,2,3,4,5,6,7],bench:[0,9],
    baseUpdatedAt:original.updatedAt,baseTrialAt:''
  }}});
  broadcast.release({ok:false,code:'VERSION_CONFLICT'});
  await syncing;
  assert.equal(c.current().conflict,true);
  assert.equal(c.current().draft.starters[0].num,8);
  await c.save();
  assert.equal(requests.length,2);
  await c.edit();
  assert.equal(c.current().draft.starters[0].num,0);
  assert.equal(c.current().conflict,false);
});

test('the browser controller and actual club API share one proposal without touching the official document',async()=>{
  const r=room(), initial=lineup();
  const key='lineups/'+resolveWorkspace({workspaceId:WINGS}).docId;
  const doc={updatedAtText:initial.updatedAt,snapshot:{workspaceId:WINGS,matchFormat:8,
    formation:initial.formation,squadData:{starters:initial.starters,bench:initial.bench}}};
  await r.store.set(key,doc);
  const admin=await r.join('manager');
  await r.store.set('settings',{systemAdmins:[admin]});
  const app={auth:()=>({getEndUserInfo:async uid=>({userInfo:{uid,username:'sample',hasPassword:true}})})};
  const invoke=(op,fields={},isPublic=false)=>handleClub({app,context:{environment:{
    TCB_UUID:'web-tester',TCB_CONTEXT_KEYS:'TCB_UUID,LOGINTYPE',TCB_SOURCE:'web',LOGINTYPE:'OAuth',TCB_ISANONYMOUS_USER:'false'}},
    store:r.store,publicOnly:isPublic,input:{team:WINGS,action:isPublic?'clubPublic':'club',op,...fields}});
  const {me}=await invoke('saveProfile',{nickname:'试排队员'});
  const person=seasons[WINGS].members.find(m=>m.num!=null).person;
  await invoke('claim',{person});
  const {claims}=await r.api('manager','pending');
  await r.api('manager','approve',{request:claims[0].id,code:me.code});
  const a=await invoke('hello');
  const c=client({access:()=>({...a,code:a.me.code,badge:a.me.badge.team}),
    read:()=>invoke('getTrial',{},true),request:invoke});
  await c.open();
  assert.equal(c.current().trial,null);
  await c.edit();
  c.adjust(null,0); c.adjust(null,8);
  assert.equal((await invoke('getTrial',{},true)).trial,null);
  await c.save();
  assert.equal(c.current().trial.starters[0].num,8);
  assert.deepEqual(c.current().trial,(await invoke('getTrial',{},true)).trial);
  assert.deepEqual(await r.store.get(key),doc);
});

test('mirror links always start from the fixed domain and reject query or fragment injection',()=>{
  const origin='https://example.test';
  assert.equal(Trial.trialURL(origin,BIRDS),origin+'/?team=zhiyin-8&trial=1');
  assert.throws(()=>Trial.trialURL(origin,WINGS+'#private'));
});

test('quiet checks show first sync, revisions and invalidation without repainting an unchanged or empty sheet',async()=>{
  let trial=null, paints=0, offline=false, reads=0;
  const c=client({changed:()=>paints++,read:async()=>{
    reads++;
    if (offline) throw Error('connection lost');
    return {ok:true,trial};
  }});
  await c.open();
  const initial=paints;
  await c.refresh(true);
  c.identityChanged();
  assert.equal(paints,initial);
  trial=lineup();
  await c.refresh(true);
  assert.equal(paints,initial+1);
  await c.refresh(true);
  assert.equal(paints,initial+1);
  trial={...trial,formation:'8-331',updatedAt:'2026-11-29T12:00:01.000Z'};
  await c.refresh(true);
  assert.equal(c.current().trial.formation,'8-331');
  offline=true;
  await c.refresh(true);
  assert.equal(c.current().trial.formation,'8-331');
  assert.match(c.current().note,/手动刷新/);
  const stopped=reads;
  await c.refresh(true);
  assert.equal(reads,stopped);
  offline=false;
  await c.refresh();
  trial=null;
  await c.refresh(true);
  assert.equal(c.current().trial,null);
  assert.match(c.current().note,/失效/);
});

test('an in-flight quiet check stops on backgrounding, never overlaps and cannot clobber an editor',async()=>{
  let n=0;
  const wait=gate();
  const c=client({read:async()=>++n===1?{ok:true,trial:lineup()}:wait.wait});
  await c.open();
  const old=c.refresh(true);
  await c.refresh(true);
  assert.equal(n,2);
  c.pause();
  wait.release({ok:true,trial:null});
  await old;
  assert.equal(c.current().trial.team,WINGS);
  const late=gate();
  const t=client({read:async()=>++n===3?{ok:true,trial:lineup()}:late.wait});
  await t.open();
  const pending=t.refresh(true);
  await t.edit();
  t.adjust('8-331');
  late.release({ok:true,trial:null});
  await pending;
  await t.refresh(true);
  assert.equal(n,4);
  assert.equal(t.current().draft.formation,'8-331');
});
