'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const dir=path.join(__dirname,'..','miniprogram');
const source=file=>fs.readFileSync(path.join(dir,file),'utf8');
const ui=require('../miniprogram/utils/cloud');
const club=require('../miniprogram/utils/club');
const config=require('../miniprogram/app.json');
const {caller,handle}=require('../cloudfunctions/clubWeChat/identity');
const game=require('../assets/penalty');
const WINGS='wings-8', BIRDS='zhiyin-8', OLD='legacy-11';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const event=(dataset={},value)=>({currentTarget:{dataset},detail:{value}});

function device() {
  const storage=new Map(),nav=[];
  const app={globalData:{team:WINGS,cloudReady:false}};
  global.getApp=()=>app;
  global.wx={getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),
    switchTab:opts=>nav.push(opts.url),navigateTo:opts=>nav.push(opts.url),
    showModal:o=>o.success({confirm:true}),showToast(){},stopPullDownRefresh(){},pageScrollTo(){}};
  function page(name) {
    const file=path.join(dir,'pages',name,name+'.js');
    let obj;
    global.Page=p=>{obj=p;};
    delete require.cache[require.resolve(file)];
    require(file);
    obj.setData=(updates,cb)=>{
      for(const [key,val] of Object.entries(updates)){
        const parts=key.split('.');
        const field=parts.pop();
        const target=parts.reduce((node,k)=>node[k],obj.data);
        target[field]=val;
      }
      if(cb)cb();
    };
    return obj;
  }
  return {app,storage,nav,page};
}

test('all WeChat routes, event handlers, short paths and tab targets exist',()=>{
  const {page}=device();
  for(const tab of config.tabBar.list)assert.ok(config.pages.includes(tab.pagePath));
  const routed=config.pages.concat(['custom-tab-bar/index']);
  for(const route of routed){
    const base=route.split('/').at(-1);
    let screen;
    if(base==='index'){
      global.Component=component=>{screen=component.methods;};
      require(path.join(dir,route+'.js'));
    }else screen=page(base);
    assert.ok(JSON.parse(source(route+'.json')));
    const markup=source(route+'.wxml');
    assert.ok(source(route+'.wxss').length>0);
    for(const [,method] of markup.matchAll(/(?:bind|catch):?\w+="(\w+)"/g)){
      assert.equal(typeof screen[method],'function',route+'/'+method);
    }
    assert.doesNotMatch(markup,/https?:\/\/|open-type="getUserInfo"|<web-view/);
    assert.doesNotMatch(source(route+'.js'),/\?\.|\?\?|\.signIn|console\.|\.getUserProfile|\.getUserInfo|openid|appsecret/i);
  }
  const project=require('../miniprogram/project.config.json');
  assert.equal(project.appid,'touristappid');
  // Without an explicit project type, Nightly may restart the compiler during upload.
  assert.equal(project.compileType,'miniprogram');
  assert.deepEqual(project.packOptions.include,[{type:'folder',value:'generated/cards'}]);
  assert.ok(source('pages/me/me.wxml').includes('open-type="chooseAvatar"'));
  assert.ok(source('pages/me/me.wxml').includes('type="nickname"'));
  assert.doesNotMatch(source('pages/me/me.js'),/storage/i);
});

test('the mini build reuses the site assets, both editions and exactly the approved archive',()=>{
  assert.equal(source('generated/penalty.js'),source('../assets/penalty.js'));
  const mini=require('../miniprogram/generated/roster');
  const players=Object.values(mini.teams).flatMap(t=>t.starters.concat(t.bench));
  const current=[WINGS,BIRDS].flatMap(k=>mini.teams[k].starters.concat(mini.teams[k].bench));
  assert.equal(current.length,33);
  for (const p of current)assert.ok(p.cover && game.specials[p.name]);
  assert.equal(mini.archive.length,6);
  assert.equal(mini.archive.find(p=>p.name==='徐戈').status,'交流中');
  assert.equal(mini.archive.filter(p=>p.status==='已毕业').length,5);
  assert.equal(current.find(p=>p.num===14).name,'范小睿');
  assert.ok(mini.teams[OLD].starters.concat(mini.teams[OLD].bench).some(p=>p.num===14&&p.name==='钱诚浩'));
  const everyone=players.concat(...Object.values(mini.teams).map(t=>t.staff),mini.archive,mini.legends);
  const images=new Set(everyone.flatMap(p=>[p.cover,p.home,...p.pictures||[]]).filter(Boolean));
  assert.ok(images.size>=101);
  assert.deepEqual(new Set(fs.readdirSync(path.join(dir,'generated/cards')).map(n=>'/generated/cards/'+n)),images);
  let bytes=0;
  for(const src of images){
    assert.match(src,/^\/generated\/cards\/[0-9a-f]{16}\.jpg$/);
    const data=fs.readFileSync(path.join(dir,src));
    assert.equal(data.subarray(0,3).toString('hex'),'ffd8ff');
    assert.equal(data.subarray(-2).toString('hex'),'ffd9');
    assert.equal(path.basename(src,'.jpg'),require('node:crypto').createHash('sha256').update(data).digest('hex').slice(0,16));
    bytes+=data.length;
  }
  assert.ok(bytes<1800000);
  assert.doesNotMatch(JSON.stringify(mini),/attendanceData|mvpVotesData|reviewsData|editToken|reviewMeta|userId|openid|https:/i);
  for (const f of ['club','club-store','club-roster','club-identity','security','club-lineup','club-formations']){
    assert.equal(source('../cloudfunctions/clubWeChat/shared/'+f+'.js'),source('../cloudfunctions/publishLineup/'+f+'.js'));
  }
});

test('a test account never initializes CloudBase, formal initialization is once and shares contain no identities',()=>{
  const {app}=device();
  let called=0;
  wx.getAccountInfoSync=()=>({miniProgram:{appId:'wx'+'1'.repeat(16)}});
  wx.cloud={init:args=>{called++;assert.equal(args.env,ui.ENV);}};
  for(const sandbox of [true,false]){
    let entry;
    vm.runInNewContext(source('app.js'),{App:o=>{entry=o;},wx,require:id=>id==='./utils/cloud'?ui:id==='./generated/penalty'?game:{sandbox}});
    entry.onLaunch({query:{team:BIRDS,duel:'18-77-duo',secret:'no'}});
    assert.equal(entry.globalData.cloudReady,!sandbox);
    assert.equal(called,sandbox?0:1);
    assert.equal(entry.globalData.team,BIRDS);
    assert.equal(entry.globalData.challenge,'18-77-duo');
    entry.onShow({query:{team:'wrong',duel:'x&invite=bad'}});
    assert.equal(entry.globalData.team,BIRDS);
    assert.equal(entry.globalData.challenge,'18-77-duo');
  }
  assert.equal(ui.share('test','board').path,'/pages/board/board?team='+app.globalData.team);
  assert.equal(require('../miniprogram/generated/channel').sandbox,false);
});

test('a forwarded stand opens the public feed without a profile, screenshot, private draft or team access',async()=>{
  const {app,page}=device();
  let entry;
  vm.runInNewContext(source('app.js'),{App:o=>{entry=o;},wx,require:id=>id==='./utils/cloud'?ui:id==='./generated/penalty'?game:{sandbox:false}});
  entry.globalData=app.globalData;
  app.globalData.cloudReady=true;
  const board=page('board');
  const calls=[];
  wx.cloud={callFunction:async({data})=>{
    calls.push(data);
    if(data.op==='hello')return {result:{ok:true,me:null,members:[],teamReader:false}};
    return {result:{ok:true,items:[],avatars:{},before:''}};
  }};
  for(const team of [WINGS,BIRDS,OLD]){
    ui.setTeam(team);
    board.setData({team,scope:'team',selected:{nickname:'privateName'},items:[{text:'privateText'}],
      avatars:{player:'privateAvatar'},me:{code:'privateCode'},'draft.text':'privateDraft'});
    const share=board.onShareAppMessage();
    assert.deepEqual(share,{title:club.name(team)+' · 来球迷区聊球',path:'/pages/board/board?team='+team,
      imageUrl:'/generated/board-cover.jpg'});
    assert.ok(fs.readFileSync(path.join(dir,share.imageUrl)).equals(fs.readFileSync(path.join(dir,'../assets/team/logo-home.jpg'))));
    const [route,search]=share.path.split('?');
    entry.onShow({path:route.slice(1),query:{...Object.fromEntries(new URLSearchParams(search)),scope:'team'}});
    board.onShow();
    await tick();
    assert.equal(board.data.scope,'public');
    assert.equal(board.data.connected,true);
    assert.equal(board.data.allowed,true);
    assert.equal(board.data.me,null);
    assert.doesNotMatch(JSON.stringify(board.data),/private(?:Name|Text|Draft|Avatar|Code)/);
    assert.deepEqual(calls.splice(0),[{op:'hello',team},{op:'feed',team,scope:'public',before:''}]);
    assert.equal(app.globalData.publicBoard,'');
  }
  assert.match(source('pages/board/board.wxml'),/scope==='public' && !sandbox[^>]+open-type="share"/);
});

test('a late cloud photo error cannot clear a different kit or restore an intentionally cleared portrait',()=>{
  const {page}=device();
  const home=page('home');
  const team=ui.teams[OLD];
  const img='cloud://'+ui.ENV+'.bucket/portraits/legacy-11/32/';
  const homeSrc=img+'red.jpg', awaySrc=img+'blue.jpg';
  const roster=structuredClone({starters:team.starters,bench:team.bench});
  const p=roster.starters.concat(roster.bench).find(p=>p.num===32);
  Object.assign(p,{avatarHome:homeSrc,avatarAway:awaySrc});
  function pick() {
    home.setData({team:OLD,squad:ui.normalize(OLD,{workspaceId:OLD,squadData:roster})});
    home.player(event({num:32}));
  }
  pick();
  assert.equal(home.data.picked.cover,awaySrc);
  home.imageError(event({side:'home',src:homeSrc}));
  assert.equal(home.data.picked.home,homeSrc);
  home.imageError(event({side:'cover',src:img+'old.jpg'}));
  assert.equal(home.data.picked.cover,awaySrc);
  home.imageError(event({side:'cover',src:awaySrc}));
  assert.equal(home.data.picked.cover,p.cover);
  assert.equal(home.data.picked.coverOriginal,true);
  home.flip();
  home.imageError(event({side:'home',src:homeSrc}));
  assert.equal(home.data.picked.home,p.home);
  assert.equal(home.data.squad.bench.find(v=>v.num===32).home,homeSrc);
  home.dismiss();
  home.imageError(event({side:'home',src:homeSrc}));
  assert.equal(home.data.picked,null);
  p.useDefaultPhotos=false;
  pick();
  home.imageError(event({side:'cover',src:awaySrc}));
  assert.equal(home.data.picked.cover,'');
  assert.equal(home.data.red,true);
  assert.equal(home.data.picked.home,homeSrc);
  p.name='同号新人';
  p.useDefaultPhotos=true;
  pick();
  home.imageError(event({side:'cover',src:awaySrc}));
  assert.equal(home.data.picked.cover,'');
  assert.match(source('pages/home/home.wxml'),/data-src=.+data-side=.+binderror="imageError"/);
});

test('the wings 20 modal retries a failed kit and never revives a removed photo',()=>{
  const {page}=device();
  const home=page('home');
  const squad=structuredClone(ui.lineupView(ui.teams[WINGS],false));
  home.setData({team:WINGS,squad});
  home.player(event({num:20,name:'张子冲'}));
  const {cover,home:red}=home.data.picked;
  for(const src of [cover,red]){
    assert.match(src,/^\/generated\/cards\/[0-9a-f]{16}\.jpg$/);
    assert.ok(fs.existsSync(path.join(dir,src)));
  }
  assert.notEqual(red,cover);
  home.imageError(event({side:'cover',src:cover}));
  assert.equal(home.data.red,true);
  home.retryPhoto();
  assert.equal(home.data.red,false);
  assert.equal(home.data.picked.cover,cover);
  home.imageError(event({side:'cover',src:cover}));
  home.imageError(event({side:'home',src:red}));
  assert.equal(home.data.picked.failed,'home');
  home.preview();
  assert.equal(home.data.picked.home,red);
  assert.equal(home.data.red,true);
  home.imageError(event({side:'home',src:red}));
  const selected=squad.starters.concat(squad.bench).find(p=>p.num===20);
  selected.home='';
  home.retryPhoto();
  assert.equal(home.data.picked.home,'');
  assert.equal(home.data.red,false);
  assert.equal(home.data.picked.cover,cover);
  home.dismiss();
  home.retryPhoto();
  assert.equal(home.data.picked,null);
});

test('WeChat lineup uses fresh live data, falls back offline and does not carry old interactions or foreign photos',async()=>{
  const {app,page,nav}=device();
  const home=page('home');
  home.onShow();
  await tick();
  assert.equal(home.data.squad.starters.length,8);
  assert.equal(home.data.squad.live,false);
  home.player(event({num:18}));
  assert.equal(home.data.picked.canDuel,true);
  home.toDuel();
  assert.deepEqual(nav,['/pages/penalty/penalty']);
  assert.equal(app.globalData.challenge,'18-77-solo');
  home.chooseTeam(event({team:OLD}));await tick();
  home.player(event({num:14}));
  assert.equal(home.data.picked.name,'钱诚浩');
  assert.equal(home.data.picked.canDuel,true);
  home.toDuel();
  assert.equal(app.globalData.challenge,'h14-14-solo');
  assert.equal(home.data.squad.rows.flatMap(r=>r.players).length,11);
  assert.ok(ui.drawPool(home.data.squad).some(p=>p.name==='王泊乔'));
  const team=ui.teams[BIRDS];
  const roster=structuredClone({starters:team.starters,bench:team.bench});
  const image='cloud://'+ui.ENV+'.bucket/portraits/zhiyin-8/id/away/avatar.jpg';
  roster.starters[0].avatarAway='cloudimg:'+encodeURIComponent(JSON.stringify({fileID:image,url:'https://example.org/private'}));
  roster.starters[1].avatarAway='cloud://evil.bucket/uploads/x.jpg';
  roster.starters[2].useDefaultPhotos=false;
  roster.starters[2].avatarAway='';
  const snap={workspaceId:BIRDS,squadData:roster,formation:'8-232',reviewsData:['private'],attendanceData:['private']};
  assert.equal(ui.normalize(WINGS,snap),null);
  assert.equal(ui.normalize(BIRDS,{...snap,squadData:{starters:[],bench:[]}}),null);
  app.globalData.cloudReady=true;
  const op={};
  const query={
    where(args){op.where=args;return this;},
    field(args){op.fields=args;return this;},
    limit(n){op.count=n;return this;},
    async get(){return {data:[{snapshot:snap}]};}
  };
  wx.cloud={database:()=>({collection:key=>{op.table=key;return query;}})};
  const current=await ui.lineup(BIRDS);
  assert.equal(current.live,true);
  assert.equal(current.rows[0].players.length,2);
  assert.equal(current.starters[0].cover,image);
  assert.equal(current.starters[2].cover,'');
  assert.equal(op.table,'lineups');
  assert.deepEqual(op.where,{_id:'current-zhiyin-8'});
  assert.doesNotMatch(JSON.stringify([op,current]),/private|evil|example\.org|reviewsData|attendanceData|mvpVotesData/);
  wx.cloud.database=()=>{throw Error('offline');};
  assert.equal((await ui.lineup(OLD)).live,false);
});

test('two people use one phone without revealing the shot and effects persist only after settling',async()=>{
  const {app,page,storage}=device();
  app.globalData.challenge='18-77-duo';
  const p=page('penalty');
  p.onShow();
  assert.equal(p.data.mode,1);
  assert.equal(p.data.options.length,46);
  assert.deepEqual(p.data.pair.map(a=>a.name),['张天乐','汪昌强']);
  const link=p.onShareAppMessage();
  assert.match(link.path,/^\/pages\/penalty\/penalty\?team=wings-8&duel=18-77-duo$/);
  p.start();
  const kick=(shot,dive)=>{
    p.pick(event({dir:shot}));assert.equal(p.data.phase,'handoff');
    assert.equal(p.data.shot,-1);assert.equal(p.data.dive,-1);
    assert.ok(!Object.hasOwn(p.data,'locked'));
    p.handoff();p.pick(event({dir:dive}));assert.equal(p.data.phase,'reveal');p.next();
  };
  kick(0,1);kick(1,1);
  assert.equal(storage.size,0);
  kick(2,0);kick(2,2);
  assert.equal(p.data.phase,'result');
  assert.equal(p.data.pair[0].light,1);
  assert.equal(p.data.pair[1].badge,'小强子');
  assert.equal(storage.size,2);
  p.start();kick(0,0);kick(1,2);
  assert.equal(p.data.pair[1].badge,'wangchangqiang');
  await p.restart();
  assert.equal(p.data.pair[1].badge,'小强子');
  p.switchMode(event({mode:2}));p.start();p.onHide();
  assert.equal(p.data.phase,'paused');
  p.onShow();assert.equal(p.data.phase,'wait');p.onUnload();
});

test('the WeChat actor is request-scoped, app-bound, not forged through event fields or inherited from another invocation',async()=>{
  const openid='test-identity-opaque';
  const appid='wx'+'a'.repeat(16);
  const context={environment:JSON.stringify({WX_APPID:appid,WX_OPENID:openid})};
  const native={APPID:appid,OPENID:openid};
  assert.equal(caller(context,native,appid),openid);
  for(const c of [{},{environment:'{'},{environment:{WX_OPENID:openid,WX_APPID:'other'}}])assert.equal(caller(c,native,appid),'');
  assert.equal(caller(context,{...native,OPENID:'someone-else-here'},appid),'');
  assert.equal(caller(context,native,''),'');
  const rows=new Map();
  const store={get:async k=>structuredClone(rows.get(k)),set:async(k,v)=>rows.set(k,structuredClone(v)),
    atomic:async f=>f(store),list:async feed=>[...rows.values()].filter(r=>r.feed===feed)};
  const calls=[];
  const deps={context,appid,getWXContext:()=>native,getStore:()=>store,checkText:async args=>{
    calls.push(args);return {errCode:0,result:{suggest:'pass'}};
  }};
  const invoke=(op,data={},patch={})=>handle({...deps,...patch,event:{op,team:WINGS,scope:'public',...data}});
  const input={nickname:'微信昵称'};
  assert.equal((await invoke('hello',{}, {appid:''})).code,'SETUP_REQUIRED');
  assert.equal((await invoke('hello',{headers:{}})).code,'LOGIN_REQUIRED');
  assert.equal((await invoke('saveProfile',input,{context:{}})).code,'LOGIN_REQUIRED');
  assert.equal((await invoke('saveProfile',input,{checkText:async()=>({result:{suggest:'review'}})})).code,'CONTENT');
  assert.equal((await invoke('saveProfile',input,{checkText:async()=>{throw Error('timeout');}})).ok,false);
  assert.equal((await invoke('saveProfile',{...input,openid:'someone'})).ok,false);
  assert.equal(rows.size,0);
  const joined=await invoke('saveProfile',input);
  assert.equal(joined.me.source,'wechat');
  const message=await invoke('post',{text:'来看球',nonce:'a'.repeat(24)});
  assert.equal(message.item.author.code,joined.me.code);
  assert.equal((await invoke('feed')).items[0].mine,true);
  assert.equal(calls.at(-1).version,2);
  assert.equal(calls.at(-1).scene,2);
  assert.equal(calls.at(-1).openid,openid);
  assert.ok(calls.some(c=>c.scene===1));
  const unrelated=await invoke('hello',{userInfo:{openId:openid}},{getWXContext:()=>({})});
  assert.equal(unrelated.code,'LOGIN_REQUIRED');
  assert.ok(!JSON.stringify([...rows,joined,message]).includes(openid));
  assert.ok(!JSON.stringify([...rows,joined,message]).includes(appid));
  assert.equal((await invoke('claim',{person:'p03'})).ok,true);
  assert.equal((await invoke('feed',{scope:'team'})).code,'MEMBERS_ONLY');
});

test('mini profile uses submitted nickname, the feed strips hidden user fields and team data is cleared when hidden',async()=>{
  const {app,page}=device();
  app.globalData.cloudReady=true;
  const p={nickname:'队友小熊',code:'LH-ACDEFG',source:'wechat',badge:null};
  let saved=null;
  const observed=[];
  wx.cloud={callFunction:async({name,data})=>{
    assert.equal(name,'clubWeChat');
    observed.push(data);
    if(data.op==='saveProfile')saved={...p,nickname:data.nickname};
    if(data.op==='feed')return {result:{ok:true,items:[{author:p,replies:[],id:'m_1',created:new Date().toISOString(),
      text:data.scope==='team'?'队内记录':'公开记录',secret:'redact',photos:[]}],before:''}};
    return {result:{ok:true,me:saved,members:[],teamReader:true}};
  }};
  const me=page('me');
  me.onShow();await tick();
  assert.equal(me.data.editing,true);
  await me.save(event({}, {nickname:p.nickname}));
  assert.equal(me.data.person.nickname,p.nickname);
  assert.deepEqual(observed.find(r=>r.op==='saveProfile'),{op:'saveProfile',team:WINGS,nickname:p.nickname});
  const board=page('board');
  board.onShow();await tick();board.scope(event({scope:'team'}));await tick();
  assert.equal(board.data.items[0].text,'队内记录');
  assert.doesNotMatch(JSON.stringify(board.data),/redact/);
  board.write(event({},'队内草稿'));board.onHide();
  assert.doesNotMatch(JSON.stringify(board.data),/队内/);
  assert.doesNotMatch(JSON.stringify(board.onShareAppMessage()),/scope|reply|name=|code=|队内/);
  app.globalData.cloudReady=false;
  await assert.rejects(club.request('hello',WINGS),e=>e.code==='SETUP_REQUIRED');
});
