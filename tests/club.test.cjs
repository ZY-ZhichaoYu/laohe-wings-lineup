'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {runClub, handleClub} = require('../cloudfunctions/publishLineup/club');
const {accountUid, clubStore} = require('../cloudfunctions/publishLineup/club-store');
const {seasons} = require('../cloudfunctions/publishLineup/club-roster');
const {buildPlayerData} = require('../assets/competition');
const master = require('../data/players.json');
const team = 'wings-8';
const nonce = i => String(i).padStart(24,'0');
const source = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const clone = structuredClone;
const profile = uid => ({TCB_UUID:uid,TCB_CONTEXT_KEYS:'TCB_UUID,LOGINTYPE',TCB_SOURCE:'web',LOGINTYPE:'OAuth',TCB_ISANONYMOUS_USER:'false'});
const env = user => ({environment:JSON.stringify(user)});
const app = { auth:()=>({ getEndUserInfo:async uid => ({userInfo:{uid,username:'private-login',hasPassword:true}}) }) };
function fixture() {
  const rows = new Map();
  const access = source => ({
    get:async id => clone(source.get(id)),
    set:async (id,data)=>source.set(id,clone(data))
  });
  // Serialize operations as a reference for the server-side transactions.
  let tail = Promise.resolve();
  const store = {
    ...access(rows),
    list:async (feed,before,n)=>clone([...rows.values()].filter(x=>x.feed===feed && (!before||x.sort<before))
      .sort((a,b)=>b.sort.localeCompare(a.sort)).slice(0,n)),
    atomic(task) {
      const result = tail.then(async()=>{
        const draft = clone(rows);
        const value = await task(access(draft));
        for (const [id,row] of draft) rows.set(id,row);
        return value;
      });
      tail = result.catch(()=>{});
      return result;
    }
  };
  const call = (uid,op,payload={}) => runClub(store,uid,{team,op,scope:'public',...payload});
  const join = async uid => (await call(uid,'saveProfile',{nickname:'看台同学'})).me.code;
  const grant = code => store.set('settings',{captains:{[team]:[code]}});
  return { rows,store,call,join,grant };
}
const denied = (promise,code) => assert.rejects(promise,e=>e.clubCode===code);
test('club roster preserves the published edition, people and both No.14s',()=>{
  for (const [team,season] of Object.entries(seasons)) {
    const data = buildPlayerData(team,master);
    const list = data.starters.concat(data.bench);
    for (const p of list) assert.ok(season.members.some(m=>m.name===p.name && m.num===Number(p.num)),p.name);
    assert.equal(new Set(season.members.map(m=>m.person)).size,season.members.length);
  }
  const old = seasons['legacy-11'].members.find(m=>m.num===14);
  const current = seasons[team].members.find(m=>m.num===14);
  assert.equal(old.name,'钱诚浩');
  assert.equal(current.name,'范小睿');
  assert.notEqual(old.person,current.person);
  assert.ok(master.alumni.every(p=>seasons['legacy-11'].members.some(m=>m.name===p.name)));
});
test('only a named account from this invocation can sign a request',async()=>{
  const user = profile('current-uid');
  assert.equal(await accountUid(app,env(user)),user.TCB_UUID);
  for (const overrides of [{LOGINTYPE:'ANONYMOUS'},{TCB_ISANONYMOUS_USER:true},{TCB_ISANONYMOUS_USER:undefined},
    {TCB_SOURCE:null},{TCB_UUID:''},{TCB_CONTEXT_KEYS:''}]) {
    assert.equal(await accountUid(app,env({...user,...overrides})),'');
  }
  for (const context of [{},{auth:{uid:'client'},environment:'{'},{userInfo:user}]) {
    assert.equal(await accountUid(app,context),'');
  }
  for (const patch of [{uid:'previous-user'},{hasPassword:false},{username:''}]) {
    const lookup={auth:()=>({getEndUserInfo:async uid=>({userInfo:{uid,username:'a',hasPassword:true,...patch}})})};
    assert.equal(await accountUid(lookup,env(user)),'');
  }
});
test('gateway public reads never inherit a previous signed invocation, even with an edit token',async()=>{
  const {rows,store}=fixture();
  const req={app,context:env(profile('member')),store,input:{team,op:'saveProfile',nickname:'球迷'}};
  assert.equal((await handleClub(req)).ok,true);
  const initial=clone(rows);
  for (const op of ['saveProfile','post','reply','edit','remove','claim','pending','approve']) {
    const r=await handleClub({...req,publicOnly:true,input:{op,team,scope:'public'}});
    assert.equal(r.code,'LOGIN_REQUIRED');
  }
  const forged=await handleClub({...req,publicOnly:true,input:{team,op:'post',editToken:'example'}});
  assert.equal(forged.ok,false);
  assert.equal((await handleClub({...req,publicOnly:true,input:{op:'hello',team}})).me,null);
  assert.deepEqual(rows,initial);
});
test('same names receive distinct permanent public tags and retain post-time nicknames', async()=>{
  const {call,join,rows}=fixture();
  const [a,b]=await Promise.all([join('secret-a'),join('secret-b')]);
  assert.notEqual(a,b);
  assert.match(a,/^LH-[A-Z2-9]{6}$/);
  const {item}=await call('secret-a','post',{text:'好球',nonce:nonce(1)});
  await call('secret-b','reply',{id:item.id,text:'这脚真漂亮',nonce:nonce(2)});
  await call('secret-a','saveProfile',{nickname:'新名字'});
  const feed=await call('','feed');
  assert.equal(feed.items[0].author.nickname,'看台同学');
  assert.equal(feed.items[0].author.code,a);
  assert.equal(feed.items[0].replies[0].author.code,b);
  assert.equal((await call('','profile',{code:a})).profile.nickname,'新名字');
  assert.equal((await call('secret-a','hello')).me.code,a);
  assert.doesNotMatch(JSON.stringify([feed,...rows.values()]),/secret-a|secret-b|userId|openid|username|deviceId|ipMasked|reviewMeta/);
  assert.deepEqual(Object.keys(feed.items[0].author).sort(),['badge','code','nickname','source']);
  assert.equal(feed.items[0].author.source,'account');
});
test('anonymous writes, self-awarded badges and invented identities are rejected',async()=>{
  const {call,join}=fixture();
  await join('user');
  await denied(call('','post'),'LOGIN_REQUIRED');
  await denied(call('new','post'),'NEED_NICKNAME');
  for (const field of ['uid','userId','author','role','isAdmin','badge','reviewerNum','editToken','created','shortId']) {
    await denied(call('user','post',{[field]:'forged',text:'hello',nonce:nonce(2)}),'INVALID');
  }
  for (const name of ['认证队员','队长','<img>','🏅','LH-ABCDEF','a\u202eb','12345678901','***','ADMIN','ＬＨ－ＡＢＣＤＥＦ']) {
    await denied(call('user','saveProfile',{nickname:name}),'NICKNAME');
  }
  await denied(call('user','post',{text:'too long '.repeat(100),nonce:nonce(1)}),'TEXT');
  await denied(call('user','post',{text:' ',nonce:nonce(1)}),'TEXT');
  await denied(call('user','hello',{team:'__proto__'}),'INVALID');
  assert.equal((await call('','feed')).items.length,0);
});
test('only the actual owner edits a post or a reply, and lost responses can be retried safely',async()=>{
  const {call,join}=fixture();
  await join('a');await join('b');
  const write={text:'球场见',nonce:nonce(3)};
  const {item:{id}}=await call('a','post',write);
  assert.equal((await call('a','post',write)).item.id,id);
  const r={id,text:'好',nonce:nonce(4)};
  const reply=(await call('b','reply',r)).item.replies[0].id;
  await call('b','reply',r);
  assert.equal((await call('','feed')).items[0].replies.length,1);
  for(const op of ['edit','remove']) {
    await denied(call('b',op,{id,text:'冒名'}),'FORBIDDEN');
    await denied(call('a',op,{id,reply,text:'冒名'}),'FORBIDDEN');
  }
  await call('b','edit',{id,reply,text:'收到'});
  await call('a','edit',{id,text:'明天见'});
  assert.equal((await call('','feed')).items[0].replies[0].text,'收到');
  await call('b','remove',{id,reply});
  assert.equal((await call('','feed')).items[0].replies.length,0);
  await call('a','remove',{id});
  assert.equal((await call('','feed')).items.length,0);
  await denied(call('b','reply',r),'MISSING');
});
test('captains must be granted out of band and cannot approve themselves or the same player twice',async()=>{
  const {call,join,grant,rows}=fixture();
  const [a,b,c]=await Promise.all(['a','b','c'].map(join));
  await denied(call('a','pending'),'FORBIDDEN');
  await grant(a);
  for (const uid of ['a','b','c']) await call(uid,'claim',{person:'p03'});
  const claims=(await call('a','pending')).claims;
  const decision=code=>({code,request:claims.find(r=>r.code===code).id});
  await denied(call('a','approve',decision(a)),'FORBIDDEN');
  await denied(call('b','approve',decision(c)),'FORBIDDEN');
  await denied(call('a','approve',{...decision(c),team:'zhiyin-8'}),'FORBIDDEN');
  const result=await Promise.allSettled([b,c].map(code=>call('a','approve',decision(code))));
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result[1].reason.clubCode,'OCCUPIED');
  assert.equal((await call('b','hello')).me.badge.name,'汪昌强');
  assert.equal((await call('c','hello')).me.badge,null);
  assert.equal((await call('b','hello')).captain,false);
  await call('c','cancelClaim');
  await denied(call('a','approve',decision(c)),'NO_CLAIM');
  await call('a','revoke',{code:b});
  await denied(call('b','feed',{scope:'team'}),'MEMBERS_ONLY');
  assert.equal([...rows.values()].filter(r=>['approve','revoke'].includes(r.op)).length,2);
});
test('private threads never leak across teams, guest feeds, ids or a change of visibility',async()=>{
  const {call,join,grant}=fixture();
  await grant(await join('captain'));
  await join('fan');
  const args={scope:'team',text:'private',nonce:nonce(5)};
  const {item:{id}}=await call('captain','post',args);
  assert.equal((await call('','feed')).items.length,0);
  await denied(call('','feed',{scope:'team'}),'MEMBERS_ONLY');
  await denied(call('fan','feed',{scope:'team'}),'MEMBERS_ONLY');
  await denied(call('captain','feed',{scope:'team',team:'legacy-11'}),'MEMBERS_ONLY');
  await denied(call('fan','post',args),'MEMBERS_ONLY');
  await denied(call('fan','reply',{id,text:'public',nonce:nonce(6)}),'MISSING');
  await denied(call('captain','edit',{id,text:'move',scope:'public'}),'MISSING');
  await denied(call('fan','profile',{code:{$ne:null}}),'INVALID');
  await denied(call('captain','feed',{before:{$lt:'a'}}),'INVALID');
  await denied(call('captain','post',{...args,nonce:nonce(9),photos:['https://example.test/private']}),'PHOTO');
});
test('one score per person per match, even across visibility, keeps the two No.14s separate',async()=>{
  const {call,join,grant}=fixture();
  await grant(await join('a'));
  const note={person:'p11',rating:3,nonce:nonce(1)};
  const {item}=await call('a','post',note);
  assert.equal(item.target.name,'范小睿');
  await denied(call('a','post',{...note,scope:'team',nonce:nonce(3)}),'ALREADY_RATED');
  await denied(call('a','post',{...note,person:'p36'}),'TARGET');
  const old=(await call('a','post',{...note,team:'legacy-11',person:'p36'})).item;
  assert.equal(old.target.name,'钱诚浩');
  assert.notEqual(old.id,item.id);
  await call('a','edit',{id:item.id,rating:5});
  assert.equal((await call('','feed')).items[0].rating,5);
  assert.equal((await call('','feed',{team:'legacy-11'})).items[0].rating,3);
  await denied(call('a','edit',{id:item.id,rating:8}),'RATING');
});
test('a reported post is visible only to the correct moderation queue, removal is audited and a pause is read-only',async()=>{
  const {call,join,grant,store,rows}=fixture();
  await grant(await join('captain'));await join('a');await join('b');
  const data={text:'reported',nonce:nonce(9)};
  const {item:{id}}=await call('a','post',data);
  await call('b','report',{id});await call('b','report',{id});
  assert.equal((await call('captain','pending')).reports.length,1);
  await denied(call('a','pending'),'FORBIDDEN');
  await denied(call('a','dismiss',{id}),'FORBIDDEN');
  await call('captain','remove',{id});
  assert.equal((await call('captain','pending')).reports.length,0);
  assert.equal([...rows.values()].filter(r=>r.op==='remove').length,1);
  await denied(call('a','post',data),'HIDDEN');
  await store.set('settings',{paused:true});
  await denied(call('b','post',data),'PAUSED');
  assert.equal((await call('','hello')).paused,true);
});
test('feed pagination has no overlap and only accepts the public comment upload namespace',async()=>{
  const {call,join}=fixture();
  await join('a');
  const id='cloud://laohe-wings-lineup-d3cz65831519b.bucket/uploads/reviews/club-0123456789abcdef01234567-image-1797573507421.webp';
  for(const value of [id.replace('uploads/reviews','uploads/private'),id.replace('cloud://','https://'),id+'?x',id.replace('laohe','other')]){
    await denied(call('a','post',{nonce:nonce(55),photos:[value]}),'PHOTO');
  }
  for(let i=0;i<15;i++) await call('a','post',{nonce:nonce(i),photos:[id]});
  const first=await call('','feed');
  const second=await call('','feed',{before:first.before});
  assert.equal(first.items.length,10);
  assert.equal(second.items.length,5);
  assert.equal(new Set([...first.items,...second.items].map(row=>row.id)).size,15);
  assert.equal(second.before,'');
});
test('database wrapper is isolated, retries an atomic conflict and rolls back incomplete writes',async()=>{
  const log=[];
  let failed=false;
  const fake={startTransaction:async()=>({
    collection:name=>{
      assert.equal(name,'laohe_club_v1');
      return { doc:id=>({get:async()=>({data:[{_id:id,value:1}]}),set:async value=>log.push(value.value)}) };
    },
    commit:async()=>{ if (!failed){failed=true;throw new Error('conflict');}log.push('commit'); },
    rollback:async()=>{ log.push('rollback'); }
  })};
  await clubStore(fake).atomic(async tx=>{
    const row=await tx.get('p');
    assert.deepEqual(row,{value:1});
    await tx.set('p',{value:row.value+1});
  });
  assert.deepEqual(log,[2,'rollback',2,'commit']);
});
test('a callable SDK proxy restores the same session, first visits can browse, outages never downgrade a member',async()=>{
  const vm=require('node:vm');
  const src=source('assets/lineup.js');
  const context=vm.createContext({});
  vm.runInContext(src.slice(src.indexOf('async function signInCloudBase('),src.indexOf('function normalizeCloudRecord(')),context);
  let anonymous=0;
  let session={data:{session:{user:{id:'named'}}}};
  const auth={getSession:async()=>session,signInAnonymously:async()=>{anonymous++;return {data:{}};}};
  const app={auth:new Proxy(()=>auth,{get:()=>undefined})};
  assert.equal((await context.signInCloudBase(app)).user.id,'named');
  assert.equal(anonymous,0);
  session={data:{session:null},error:{message:'credentials not found'}};
  await context.signInCloudBase(app);
  assert.equal(anonymous,1);
  session={error:{message:'network down'}};
  await assert.rejects(context.signInCloudBase(app));
  assert.equal(anonymous,1);
});
test('a website application is reviewed by a WeChat system admin without making anyone a captain',async()=>{
  const {store,call,join}=fixture();
  const admin=(op,fields={})=>runClub(store,'weixin-reviewer',{team,op,...fields},'wechat');
  const adminCode=(await admin('saveProfile',{nickname:'场边同学甲'})).me.code;
  await store.set('settings',{systemAdmins:[adminCode]});
  const code=await join('web-applicant');
  await call('web-applicant','claim',{person:'p03'});
  const {claims,reports}=await admin('pending');
  assert.equal(claims.length,1);
  assert.equal(claims[0].code,code);
  assert.deepEqual(reports,[]);
  const request=claims[0].id;
  await denied(call('web-applicant','feed',{scope:'team'}),'MEMBERS_ONLY');
  await denied(admin('approve',{team:'zhiyin-8',request,code}),'NO_CLAIM');
  await admin('approve',{request,code});
  const page=await call('web-applicant','hello');
  assert.equal(page.teamReader,true);
  assert.equal(page.pending,null);
  const {name,num,role}=seasons[team].members.find(member=>member.person==='p03');
  assert.deepEqual(page.me.badge,{team,name,num,role});
  assert.equal(page.captain,false);
  assert.equal(page.canReviewMembers,false);
  assert.equal((await admin('hello')).captain,false);
  await denied(admin('feed',{scope:'team'}),'MEMBERS_ONLY');
  await denied(call('web-applicant','feed',{team:'zhiyin-8',scope:'team'}),'MEMBERS_ONLY');
  await call('web-applicant','post',{scope:'team',text:'仅本队',nonce:nonce(138)});
  assert.equal((await call('web-applicant','feed',{scope:'team'})).items.length,1);
  assert.equal((await call('web-applicant','feed',{scope:'public'})).items.length,0);
  await admin('revoke',{code});
  await denied(call('web-applicant','feed',{scope:'team'}),'MEMBERS_ONLY');
  assert.equal((await call('web-applicant','hello')).me.badge,null);
});

test('the website only copies the signed-in owner code and supports manual selection',async()=>{
  const script=source('assets/club.js');
  const copy=script.slice(script.indexOf('async function copyOwnCode()'),script.indexOf('async function refreshClaim()'));
  const me={code:'TEST-CODE',nickname:'另一个名字'};
  const writes=[];
  const status={appendChild(node){this.node=node;}};
  const context={state:{signedIn:true,me},navigator:{clipboard:{writeText:value=>writes.push(value)}},
    byId:id=>id==='club-copy-status'?status:null,
    document:{createElement:tag=>({tag,setAttribute(){},select(){this.selected=true;}})}};
  const invoke=require('node:vm').runInNewContext(copy+'\ncopyOwnCode;',context);
  await invoke();
  assert.deepEqual(writes,[me.code]);
  context.state.signedIn=false;
  await invoke();
  assert.equal(writes.length,1);
  context.state.signedIn=true;
  delete context.navigator.clipboard;
  await invoke();
  assert.equal(status.node.value,me.code);
  assert.equal(status.node.readOnly,true);
  assert.equal(status.node.selected,true);
  assert.doesNotMatch(script,/提交给队长|请联系队长核对|正在等待.*队长确认/);
});

test('a locked team tab stays usable when the claim dialog is closed after submission or withdrawal',async()=>{
  const script=source('assets/club.js');
  const methods=['loadAccount','paintComposer'].map((name,i)=>{
    const start=script.indexOf((i?'':'async ')+'function '+name+'(');
    return script.slice(start,script.indexOf('\n  }',start)+4);
  }).join('\n');
  const view={state:{teamReader:false},scope:'team',drafts:new Map(),dialog:{open:false},items:[],
    composer:{replaceChildren(){this.innerHTML='';}},feed:{replaceChildren(){}},
    toolbar:{querySelectorAll:()=>[]},byId:()=>({}),markButtons(){},sessionId:'sample',visitorId:'',
    identities:()=>({member:'sample',guest:''}),currentSession:async()=>({}),action:(name,label)=>name+' '+label};
  let pending=true;
  view.request=async()=>({ok:true,signedIn:true,me:{},teamReader:false,pending:pending?{team}:null});
  const load=require('node:vm').runInNewContext(methods+'\nloadAccount;',view);
  await load();
  assert.equal(view.scope,'team');
  assert.match(view.composer.innerHTML,/account 查看认领进度/);
  pending=false;
  await load();
  assert.match(view.composer.innerHTML,/claim 认领队员身份/);
  view.state.teamReader=true;
  view.drafts.set('team',{});
  await load();
  assert.equal(view.scope,'public');
  assert.equal(view.drafts.has('team'),false);
  assert.equal(view.composer.innerHTML,'');
});

test('board private state is not persisted or included in a public snapshot',()=>{
  const script=source('assets/club.js');
  assert.doesNotMatch(script,/localStorage|sessionStorage|document\.cookie|console\.|deviceId|editToken|reviewMeta|ipRegion/i);
  const main=source('assets/lineup.js');
  const snapshot=main.slice(main.indexOf('function createSnapshot()'),main.indexOf('function normalizeReviewsForSnapshot'));
  assert.doesNotMatch(snapshot,/LaoheClub|club-board|password|sessionId/);
  assert.doesNotMatch(source('cloudfunctions/publishLineup/index.js'),/updatedBy\s*[:=]\s*auth\./);
});

const { avatarData, visitorUid, handleVisitor } = require('../cloudfunctions/publishLineup/club-identity');
const portrait = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAcFBQYFBAcGBgYIBwcICxILCwoKCxYPEA0SGhYbGhkWGRgcICgiHB4mHhgZIzAkJiorLS4tGyIyNTEsNSgsLSz/2wBDAQcICAsJCxULCxUsHRkdLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCz/wAARCABgAGADASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAgH/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABYBAQEBAAAAAAAAAAAAAAAAAAAGB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AM+AU6cAAAAAAAAAAAAVcAz9YgAAAAAJRAaAjgAFXAM/WIAAAAACUQGgI4ABVwDP1iAAAAAAlEBoCOAAVcAz9YgAAAAAJRAaAjgAAAAAAAAAAAH/2Q==';
test('the guest route verifies its bearer on the fixed issuer and never trusts a provided id',async()=>{
  let requests = 0;
  const bearer='Bearer '+('x'.repeat(44));
  const send = async(url,opts)=>{
    requests++;
    assert.equal(url,'https://laohe-wings-lineup-d3cz65831519b.api.tcloudbasegateway.com/auth/v1/user/me');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.Authorization,bearer);
    return {status:200,json:async()=>({sub:'test-visitor'})};
  };
  const event={headers:{authorization:bearer},httpMethod:'POST',body:'{}'};
  assert.equal(await visitorUid(event,send),'test-visitor');
  assert.equal(await visitorUid({...event,headers:{},uid:'test-visitor'},send),'');
  assert.equal(await visitorUid({...event,httpMethod:'GET'},send),'');
  assert.equal(await visitorUid({...event,headers:{Authorization:bearer+'\nsecret'}},send),'');
  assert.equal(await visitorUid(event,async()=>({status:401})),'');
  assert.equal(requests,1);
  const {rows,store}=fixture();
  const params={event,store,send,input:{op:'saveProfile',team,nickname:'小明⚽',avatar:portrait}};
  assert.equal((await handleVisitor(params)).me.source,'guest');
  assert.equal((await handleVisitor({...params,send:async()=>{throw Error('offline');}})).ok,false);
  assert.doesNotMatch(JSON.stringify([...rows]),/test-visitor|Bearer|[x]{15}/);
});
test('visitors, accounts and WeChat are separate even with identical provider IDs and display names',async()=>{
  const {store,grant,call}=fixture();
  const invoke=(source,op,data={})=>runClub(store,'example',{team,scope:'public',op,...data},source);
  const join = async source=>(await invoke(source,'saveProfile',{nickname:'熟悉的昵称'})).me;
  const [g,a,w]=await Promise.all(['guest','account','wechat'].map(join));
  assert.equal(new Set([g.code,a.code,w.code]).size,3);
  assert.deepEqual([g.source,a.source,w.source],['guest','account','wechat']);
  await grant(g.code);
  assert.equal((await invoke('guest','hello')).teamReader,false);
  assert.equal((await invoke('guest','hello')).signedIn,false);
  await denied(invoke('guest','claim',{person:'p03'}),'ACCOUNT_REQUIRED');
  await denied(invoke('guest','pending'),'ACCOUNT_REQUIRED');
  await denied(invoke('guest','feed',{scope:'team'}),'MEMBERS_ONLY');
  await denied(invoke('guest','post',{photos:['pretend']}),'PHOTO');
  for (const key of ['source','provider','uid','openid','isMember','isCaptain']) {
    await denied(invoke('guest','post',{[key]:'wechat'}),'INVALID');
  }
  const {item}=await invoke('guest','post',{text:'来看球的',nonce:nonce(1)});
  await denied(call('example','remove',{id:item.id}),'FORBIDDEN');
  await invoke('wechat','reply',{id:item.id,nonce:nonce(3),text:'场边见！'});
  const feed=await call('','feed');
  assert.equal(feed.items[0].author.source,'guest');
  assert.equal(feed.items[0].replies[0].author.source,'wechat');
  await invoke('guest','edit',{id:item.id,text:'赛后见'});
  assert.equal((await invoke('guest','feed')).items[0].mine,true);
});
test('profiles keep only a small square JPEG, never in post snapshots, and removing updates old threads',async()=>{
  const cleaned=avatarData(portrait);
  assert.ok(cleaned.length<portrait.length);
  assert.equal(avatarData(cleaned),cleaned);
  const raw = Buffer.from(portrait.split(',')[1],'base64');
  const insert=(position,str)=>'data:image/jpeg;base64,'+Buffer.concat([raw.subarray(0,position),Buffer.from(str,'hex'),raw.subarray(position)]).toString('base64');
  const huge=Buffer.from(raw);
  huge.writeUInt16BE(32000,raw.indexOf(Buffer.from('ffc0','hex'))+5);
  for(const invalid of [null,'https://example.org','data:image/svg+xml;x',portrait+'?',portrait.slice(0,700),portrait.repeat(50),
    insert(2,'ffe100044141'),insert(raw.length-2,'ffd9'),'data:image/jpeg;base64,'+huge.toString('base64')]){
    assert.throws(()=>avatarData(invalid),e=>e.clubCode==='AVATAR');
  }
  const {call,rows}=fixture();
  const profile={nickname:'天台同学'};
  const {me}=await call('a','saveProfile',{...profile,avatar:portrait});
  await call('a','post',{nonce:nonce(1),text:'赛后见'});
  await call('a','saveProfile',{nickname:'新名字'});
  const feed=await call('','feed');
  assert.equal(feed.avatars[me.code],cleaned);
  assert.equal((await call('a','hello')).me.avatar,cleaned);
  assert.equal((await call('','profile',{code:me.code})).profile.avatar,cleaned);
  assert.equal(feed.items[0].author.nickname,profile.nickname);
  assert.equal([...rows.values()].filter(x=>JSON.stringify(x).includes(cleaned)).length,1);
  await call('a','saveProfile',{...profile,avatar:''});
  assert.deepEqual((await call('','feed')).avatars,{});
  assert.ok(!JSON.stringify([...rows.values()]).includes(cleaned));
});
test('a guest cannot flood the feed with rapid writes or reuse a tag as a credential',async()=>{
  const {store,call}=fixture();
  const guest=(op,data={})=>runClub(store,'test-visitor',{op,team,scope:'public',...data},'guest');
  const {me}=await guest('saveProfile',{nickname:'看台同学'});
  for(let i=0;i<11;i++)await guest('post',{text:'好球',nonce:nonce(i)});
  await denied(guest('post',{text:'再来',nonce:nonce(15)}),'SLOW_DOWN');
  await denied(call(me.code,'post',{text:'偷用短号',nonce:nonce(3)}),'NEED_NICKNAME');
});

test('the portable lineup JSON has no attendance, legacy commentary or voter records',()=>{
  const vm=require('node:vm');
  const src=source('assets/lineup.js');
  const f=src.slice(src.indexOf('function lineupExportJson('));
  const end=f.indexOf('\n}',f.indexOf('return JSON.stringify'))+2;
  const convert=vm.runInNewContext(f.slice(0,end)+'\nlineupExportJson');
  const input={squadData:{starters:['a']},formation:'8-322',reviewsData:[{ipRegion:'private'}],
    attendanceData:[{deviceId:'private'}],mvpVotesData:['private']};
  const original=structuredClone(input);
  assert.deepEqual(JSON.parse(convert(input)),{squadData:input.squadData,formation:input.formation});
  assert.deepEqual(input,original);
});

function followBoardLink(path) {
  const script = source('assets/club.js');
  const code = script.slice(script.indexOf('function prepareBoardLink()'),script.indexOf('let alignBoard;'));
  const win = new EventTarget();
  const state = { moved:false, scrolls:0, top:870, link:{}, document:{hidden:false}, dialog:{open:false} };
  const board = {
    parentElement:{prepend:node=>{ assert.equal(node,board); state.moved=true; }},
    getBoundingClientRect:()=>({top:state.top}),
    scrollIntoView:()=>state.scrolls++
  };
  state.document.querySelector=()=>state.link;
  state.location=new URL(path,'https://example.test/');
  state.render = require('node:vm').runInNewContext(code+'\nprepareBoardLink();',{
    window:win, URL, board, document:state.document, dialog:state.dialog,
    location:state.location, requestAnimationFrame:fn=>{ state.frame=fn; }
  });
  state.interact=type=>win.dispatchEvent(new Event(type));
  return state;
}

test('stand links account for late roster layout and preserve normal match, invite and editor links',()=>{
  for (const path of ['?team=wings-8&club=1','?team=zhiyin-8&club=login','#club-board']) {
    const state=followBoardLink(path);
    assert.ok(state.moved);
    assert.match(state.link.textContent,/↑/);
    state.render(); state.frame();
    assert.equal(state.scrolls,1);
    state.frame();
    assert.equal(state.scrolls,1);
  }
  for (const path of ['','?club=2','?club=1&edit=1','?club=1&cup=memory','?club=1#photo-invite=sample','#team-play-tool','?club=login#poster-stage']) {
    const state=followBoardLink(path);
    assert.equal(state.moved,false);
    assert.equal(state.render,undefined);
  }
});

test('delayed club initialization respects manual scrolling, browser navigation and active dialogs',()=>{
  for (const type of ['wheel','touchstart','pointerdown','keydown','hashchange','pagehide']) {
    const state=followBoardLink('?club=1');
    state.render();
    state.interact(type);
    state.frame();
    assert.equal(state.scrolls,0,type);
  }
  for (const mutate of [s=>s.top=76,s=>s.document.hidden=true,s=>s.dialog.open=true,s=>s.location.hash='#lineup-controls']) {
    const state=followBoardLink('?club=1');
    mutate(state);
    state.render(); state.frame();
    assert.equal(state.scrolls,0);
  }
});
