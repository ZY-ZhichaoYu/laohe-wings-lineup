'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path').posix;
const vm=require('node:vm');
const {buildFiles}=require('../scripts/build-personal.cjs');
const {files,bytes,portraits}=buildFiles();
const read=name=>files.get(name).toString('utf8');
const clone=v=>JSON.parse(JSON.stringify(v));
const press=(dataset={})=>({currentTarget:{dataset},detail:{}});
function device(){
  const app={globalData:{team:'wings-8'}},saved=new Map(),notices=[],nav=[],warn=[];
  const scroll=[];
  const wx={showToast:o=>notices.push(o.title),pageScrollTo:o=>scroll.push(o),hideShareMenu(){},navigateTo:o=>nav.push(o.url),
    switchTab:o=>nav.push(o.url),getStorageSync:key=>saved.get(key),
    setStorageSync:(key,value)=>saved.set(key,clone(value)),removeStorageSync:key=>saved.delete(key),
    enableAlertBeforeUnload:()=>warn.push(true),disableAlertBeforeUnload:()=>warn.push(false)};
  const cache=new Map();
  let page;
  function load(name){
    if(cache.has(name))return cache.get(name);
    const module={exports:{}};
    assert.ok(files.has(name),'Unbundled dependency '+name);
    vm.runInNewContext(read(name),{module,wx,getApp:()=>app,Page:o=>{page=o;},
      require:id=>load(path.join(path.dirname(name),id+'.js'))},{filename:name});
    cache.set(name,module.exports);
    return module.exports;
  }
  function show(view,query={}){
    const file='pages/'+view+'/'+view+'.js';
    cache.delete(file);
    load(file);
    const screen=page;
    screen.setData=(o,callback)=>{Object.assign(screen.data,o);if(callback)callback();};
    if(screen.onLoad)screen.onLoad(query);
    if(screen.onShow)screen.onShow();
    return screen;
  }
  return {book:load('book.js'),show,wx,saved,notices,nav,warn,scroll};
}

test('personal project is an independent public album with no social, gaming or network code',()=>{
  const cfg=JSON.parse(read('app.json'));
  assert.equal(cfg.pages.length,5);
  assert.deepEqual(cfg.tabBar.list.map(t=>t.text),['阵容','球员册','往事']);
  for(const tab of cfg.tabBar.list){
    assert.ok(files.has(tab.iconPath) && files.has(tab.selectedIconPath));
    assert.equal(files.get(tab.iconPath).readUInt32BE(0),0x89504e47);
    assert.equal(files.get(tab.selectedIconPath).readUInt32BE(0),0x89504e47);
  }
  assert.ok(bytes<2097152 && portraits>=101);
  const paths=Array.from(files.keys());
  for(const member of paths){
    assert.doesNotMatch(member,/cloud|club|login|board|penalty|arcade|account|channel|admin|moderator|draw/i);
    if(/\.(wxml|wxss|js|json)$/.test(member))assert.ok(!read(member).includes('\r\n'));
    if(!/\.(wxml|js|json)$/.test(member))continue;
    const source=read(member);
    assert.doesNotMatch(source,/wx\.(?:cloud|login|getUser|request|upload|download|openCustomerServiceChat|choose|saveImage)|https?:|web-view|open-data|approve|comment|发言|私聊|编辑口令|邀请|球队短号|队内讨论|上传照片|看台|抽卡|小游戏|点球大战|给球员评分|发布留言/);
    for(const ref of source.matchAll(/\/generated\/cards\/[a-f0-9]{16}\.jpg/g))assert.ok(files.has(ref[0].slice(1)));
  }
  const data=read('generated/catalog.js');
  assert.doesNotMatch(data,/updatedAt|status"|attendance|votes|reviews|avatar|doc"|appId|phone|userInfo|openid|莫斯科|moscow/i);
  assert.doesNotMatch(read('pages/draft/draft.wxml')+read('pages/draft/draft.js'),/onShare|open-type|button-share/);
  assert.equal(JSON.parse(read('sitemap.json')).rules[0].action,'disallow');
});

test('every album image belongs to the public set and has a repeatable link with no user text or lineup positions',()=>{
  const {book,show}=device();
  const seen=new Set(),pics=new Set();
  for(const p of book.players){
    assert.ok(!seen.has(p.id));
    seen.add(p.id);
    if(p.num==='')assert.ok(p.sides.length>=1);
    else assert.deepEqual(clone(p.sides.slice(0,2).map(s=>s.side)),['home','away']);
    const sideIds=new Set();
    for(const [i,side] of p.sides.entries()){
      assert.ok(!sideIds.has(side.side));
      sideIds.add(side.side);
      pics.add(side.src);
      assert.ok(files.has(side.src.slice(1)));
      const card=show('card',{id:p.id,side:side.side});
      assert.equal(card.data.slide,i);
      card.zoom();
      assert.equal(card.data.large,side.src);
      card.close();
      const shared=card.onShareAppMessage().path;
      const params=Object.fromEntries(new URLSearchParams(shared.split('?')[1]));
      assert.deepEqual(params,{id:p.id,side:side.side});
      assert.equal(book.picture(params.id,params.side).slide,i);
      assert.match(shared,/^\/pages\/card\/card\?id=[a-z0-9-]+&side=(home|away|photo\d+)$/);
    }
  }
  assert.equal(pics.size,portraits);
  const invalid=show('card',{id:'nonexistent',side:'external'});
  assert.equal(invalid.data.player,null);
  assert.equal(invalid.onShareAppMessage().path,'/pages/album/album');
  assert.doesNotMatch(book.shareCard(book.players[0].id,'away&name=other').path,/other/);
});

test('same artwork folds only in the overview and number 14 routes to the correct editions',()=>{
  const {show,book,nav}=device();
  const home=show('home');
  home.album();
  const album=show('album');
  assert.equal(album.data.group,'wings-8');
  album.search({detail:{value:' ＃１４号 '}});
  assert.equal(album.data.group,'all');
  assert.equal(album.data.cards.length,2);
  const active=album.data.cards.find(p=>p.name==='范小睿'),old=album.data.cards.find(p=>p.name==='钱诚浩');
  assert.ok(active && old && active.id!==old.id);
  assert.match(old.caption,/十一人制.*往事/);
  album.side(press({side:'away'}));
  album.open(press({id:active.id}));
  assert.ok(nav.at(-1).endsWith('id='+active.id+'&side=away'));
  const page=show('card',{id:old.id});
  assert.ok(page.data.player.related.some(p=>p.id===active.id));
  page.jump(press({id:active.id}));
  assert.equal(page.data.player.name,'范小睿');
  page.previous();
  assert.equal(page.data.player.name,'钱诚浩');
  album.group(press({id:'legacy-11'}));
  assert.equal(album.data.cards.length,1);
  assert.equal(album.data.cards[0].group,'legacy-11');
  album.clear();
  assert.equal(album.data.group,'wings-8');
  assert.ok(book.browse('all','1','home').every(p=>p.num===1));
  assert.ok(book.browse('all','吴优','home').some(p=>p.num===90));
  assert.equal(book.memory.filter(p=>p.role==='交流中').length,1);
  assert.equal(book.memory.find(p=>p.num===26).role,'交流中');
  assert.equal(book.memory.filter(p=>p.role==='已毕业').length,5);
  assert.equal(new Set(book.albumCards('all','','home').map(p=>p.id)).size,book.albumCards('all','','away').length);
});

test('a name and shirt number may be searched together in either order without exposing the previous filter',()=>{
  const {show,book}=device();
  const album=show('album');
  album.group(press({id:'wings-8'}));
  for(const value of ['５号 俞智超',' #5 俞','俞智超 ＃５号','俞智超5']){
    album.search({detail:{value}});
    assert.equal(album.data.cards.length,1);
    assert.equal(album.data.cards[0].name,'俞智超');
    assert.equal(album.data.cards[0].num,5);
  }
  assert.ok(book.browse('all','5 俞智超','home').some(p=>p.group==='zhiyin-8'));
  assert.equal(book.browse('all','5张启行','home').length,0);
  assert.equal(book.browse('all','55 张启行','home').length>0,true);
  assert.deepEqual(clone(book.albumCards('all','14钱诚浩','home').map(p=>p.name)),['钱诚浩']);
  assert.deepEqual(clone(book.albumCards('all','范小睿14号','away').map(p=>p.name)),['范小睿']);
  album.clear();
  assert.equal(album.data.group,'wings-8');
  album.group(press({id:'past'}));
  album.search({detail:{value:''}});
  assert.equal(album.data.group,'past');
});

test('seven formation views keep every slot and substitute and never mutate the printed roster',()=>{
  const {show,book}=device();
  const original=JSON.stringify(book.players);
  const tried=new Set();
  for(const {id} of book.groups){
    const t=book.team(id),draft=show('draft',{team:id});
    const ids=book.initial(t).ids;
    for(const f of draft.data.options){
      draft.formation(press({value:f.value}));
      const lines=draft.data.field.rows;
      const players=lines.flatMap(line=>line.people);
      assert.equal(players.length,t.starters.length);
      assert.equal(players.at(-1).pos,'GK');
      assert.deepEqual(clone(lines.map(r=>r.people.length)),f.label.split('-').map(Number).reverse().concat(1));
      assert.equal(new Set([...players,...draft.data.field.bench].map(p=>p.id)).size,ids.length);
      draft.open(press({id:ids[0]}));
      draft.open(press({id:ids.at(-1)}));
      assert.equal(draft.current.ids[0],ids.at(-1));
      draft.undo();
      assert.deepEqual(clone(draft.current.ids),clone(ids));
      tried.add(f.value);
    }
    draft.reset();
    assert.equal(draft.data.dirty,false);
  }
  assert.equal(tried.size,7);
  assert.equal(JSON.stringify(book.players),original);
});

test('drafts are per-device and per-team, support recovery, and cannot enter a shared roster',()=>{
  const {book,show,saved,wx,notices,warn}=device();
  const draft=show('draft',{team:'wings-8'});
  const ids=draft.current.ids;
  draft.open(press({id:ids[0]}));
  draft.open(press({id:ids[0]}));
  assert.equal(draft.data.dirty,false);
  draft.open(press({id:ids[0]}));
  draft.open(press({id:ids.at(-1)}));
  draft.formation(press({value:'8-331'}));
  assert.equal(warn.at(-1),true);
  draft.save();
  assert.equal(warn.at(-1),false);
  const home=show('home',{team:'wings-8'});
  const original=book.team('wings-8');
  assert.equal(home.data.hasDraft,true);
  assert.equal(home.data.field.formation,original.formation);
  assert.equal(home.data.field.rows[0].people[0].id,ids[0]);
  const shared=home.onShareAppMessage();
  assert.equal(shared.path,'/pages/home/home?team=wings-8');
  assert.doesNotMatch(JSON.stringify(shared),/8-331|3-3-1|draft/);
  assert.equal(show('draft',{team:'wings-8'}).current.ids[0],ids.at(-1));
  assert.equal(device().show('draft',{team:'wings-8'}).current.ids[0],ids[0]);
  assert.equal(show('home',{team:'zhiyin-8'}).data.hasDraft,false);
  assert.equal(saved.size,1);
  draft.reset();
  draft.save();
  assert.equal(saved.size,0);
  const initial=book.initial(original);
  for(const item of [{ids:[ids[0]],formation:'8-322'},{ids:ids.map(()=>ids[0]),formation:'8-322'},
    {ids,formation:'__proto__'},{ids:ids.map((p,i)=>i?'bad':p),formation:'8-322'},'invalid']){
    assert.deepEqual(clone(book.restore(original,item)),clone(initial));
  }
  wx.setStorageSync=()=>{throw Error('full')};
  draft.formation(press({value:'8-232'}));
  draft.save();
  assert.match(notices.at(-1),/空间/);
  assert.ok(draft.data.dirty);
});

test('a private lookup stays in memory and never appears in a forwarded page or a saved formation',()=>{
  const {book,show,saved,wx}=device();
  const marker='仅用于本机查找的词';
  const writes=[];
  const save=wx.setStorageSync;
  wx.setStorageSync=(key,value)=>{writes.push([key,clone(value)]);save(key,value);};
  const album=show('album'),original=clone(album.onShareAppMessage());
  album.search({detail:{value:marker}});
  assert.equal(album.data.term,marker);
  assert.deepEqual(clone(album.onShareAppMessage()),original);
  assert.equal(original.imageUrl,'/generated/crest.jpg');
  assert.equal(original.path,'/pages/album/album');
  assert.equal(show('album').data.term,'');
  assert.equal(writes.length,0);
  for(const {id} of book.groups){
    const team=book.team(id),base=book.initial(team);
    const home=show('home',{team:id});
    const share=clone(home.onShareAppMessage());
    assert.equal(share.imageUrl,'/generated/crest.jpg');
    const draft=show('draft',{team:id});
    draft.open(press({id:base.ids[0]}));
    draft.open(press({id:base.ids.at(-1)}));
    draft.save();
    const [key,state]=writes.at(-1);
    assert.equal(key,book.storage(id));
    assert.deepEqual(Object.keys(state).sort(),['formation','ids']);
    assert.deepEqual(state.ids.slice().sort(),clone(base.ids).sort());
    home.onShow();
    assert.deepEqual(clone(home.onShareAppMessage()),share);
  }
  assert.equal(writes.length,book.groups.length);
  assert.equal(saved.size,book.groups.length);
  const past=show('memory').onShareAppMessage();
  assert.equal(past.path,'/pages/memory/memory');
  assert.equal(past.imageUrl,'/generated/crest.jpg');
  assert.equal(JSON.stringify([writes,past,original]).includes(marker),false);
  const first=show('draft',{team:book.groups[0].id});
  first.reset();
  assert.equal(saved.size,book.groups.length);
  first.save();
  assert.equal(saved.size,book.groups.length-1);
  assert.equal(saved.has(book.storage(book.groups[0].id)),false);
});

test('an offline draft hides the WeChat share menu each time and no other page inherits draft data',()=>{
  const {show,book,wx}=device();
  let hidden=0;
  wx.hideShareMenu=()=>hidden++;
  for(const {id} of book.groups){
    const draft=show('draft',{team:id});
    assert.equal(draft.onShareAppMessage,undefined);
    assert.equal(draft.onShareTimeline,undefined);
    const source=book.team(id);
    const home=show('home',{team:id,ids:['bogus'],formation:'arbitrary',draft:'1'});
    assert.equal(home.data.field.formation,source.formation);
    assert.equal(home.onShareAppMessage().path,'/pages/home/home?team='+id);
  }
  assert.equal(hidden,book.groups.length);
  const unexpected=show('home',{team:'missing&draft=1'});
  assert.equal(unexpected.onShareAppMessage().path,'/pages/home/home?team=wings-8');
});

test('captains, browse stepping, zoom side switching, image fallback retry and timeline shares stay offline and private',()=>{
  const {book,show,saved}=device();
  const wings=book.team('wings-8'),zhiyin=book.team('zhiyin-8');
  assert.equal(wings.starters.filter(p=>p.captain).map(p=>p.name).join(','),'张子冲');
  assert.equal(zhiyin.starters.filter(p=>p.captain).map(p=>p.name).join(','),'程志伟');

  const album=show('album');
  const firstCount=album.data.cards.length;
  let updates=0;
  const origSetData=album.setData;
  album.setData=o=>{updates++;origSetData(o);};
  album.onShow();
  assert.equal(updates,0);
  album.setData=origSetData;
  assert.equal(album.data.cards.length,firstCount);

  album.open(press({id:album.data.cards[0].id}));
  const card=show('card',{id:album.data.cards[0].id,side:'home'});
  assert.equal(card.data.hasBrowse,true);
  assert.equal(card.data.posText,'1 / '+firstCount);
  const firstId=card.data.player.id;
  card.step(press({dir:'next'}));
  assert.notEqual(card.data.player.id,firstId);
  assert.equal(card.data.posText,'2 / '+firstCount);
  card.step(press({dir:'prev'}));
  assert.equal(card.data.player.id,firstId);

  const share=card.onShareAppMessage();
  const timeline=card.onShareTimeline();
  assert.match(share.imageUrl,/^\/generated\/cards\/[a-f0-9]{16}\.jpg$/);
  assert.equal(timeline.imageUrl,share.imageUrl);
  assert.equal(timeline.query,share.path.split('?')[1]);
  assert.doesNotMatch(timeline.query,/browseList|draft/);

  // Zoom overlay switches sides cleanly when flipping while zoomed
  if(card.data.player.sides.length>1){
    card.zoom();
    assert.equal(card.data.large,card.data.player.sides[0].src);
    card.flip(press({index:1}));
    assert.equal(card.data.slide,1);
    assert.equal(card.data.large,card.data.player.sides[1].src);
    card.close();
    assert.equal(card.data.large,'');
  }

  // Image error triggers fallback and retry restores the card image
  const brokenSrc=card.data.player.sides[card.data.slide].src;
  card.imgError(press({src:brokenSrc}));
  assert.equal(card.data.failed,true);
  assert.equal(card.data.player.sides[card.data.slide].failed,true);
  card.zoom();
  assert.equal(card.data.large,'');
  card.retryImg();
  assert.equal(card.data.failed,false);
  assert.equal(card.data.player.sides[card.data.slide].failed,false);

  // Album and memory image errors mark only the failed card without writing storage
  const tileSrc=album.data.cards[0].src;
  album.imgError(press({src:tileSrc}));
  assert.equal(album.data.cards[0].failed,true);

  const mem=show('memory');
  assert.ok(mem.data.entries.every(e=>e.photoCount>=2));
  assert.equal(mem.onShareTimeline().imageUrl,'/generated/crest.jpg');
  mem.imgError(press({src:mem.data.entries[0].src}));
  assert.equal(mem.data.entries[0].failed,true);
  mem.imgError(press({src:mem.data.entries[0].src}));
  mem.imgError(press({src:'not-a-photo'}));
  assert.equal(mem.data.failures,1);
  mem.imgError(press({src:mem.data.special[0].src}));
  assert.equal(mem.data.failures,2);
  mem.retry();
  assert.equal(mem.data.failures,0);
  assert.ok(mem.data.entries.concat(mem.data.special).every(p=>!p.failed));
  mem.imgError(press({src:mem.data.entries[0].src}));
  mem.imgError(press({src:'not-a-photo'}));
  assert.equal(mem.data.failures,1);
  mem.imgError(press({src:mem.data.special[0].src}));
  assert.equal(mem.data.failures,2);
  mem.retry();
  assert.equal(mem.data.failures,0);
  assert.ok(mem.data.entries.concat(mem.data.special).every(p=>!p.failed));

  // Home timeline share and draft selection description stay strictly isolated
  const home=show('home',{team:'zhiyin-8'});
  assert.equal(home.onShareTimeline().query,'team=zhiyin-8');
  assert.equal(home.onShareTimeline().imageUrl,'/generated/crest.jpg');
  const draft=show('draft',{team:'wings-8'});
  draft.open(press({id:draft.current.ids[0]}));
  assert.match(draft.data.selectedDesc,/号/);
  assert.equal(saved.size,0);
});

test('substitute tray, reverse swaps, compare and undo leave the working lineup and save guard intact',()=>{
  for(const team of ['wings-8','zhiyin-8','legacy-11']){
    const {show,book,saved,warn}=device();
    const t=book.team(team),base=book.initial(t),draft=show('draft',{team});
    const from=t.starters[0],to=t.bench.at(-1);
    draft.open(press({id:from.id}));
    assert.equal(draft.data.onPitch,true);
    assert.deepEqual(clone(draft.data.choices.map(p=>p.id)),clone(t.bench.map(p=>p.id)));
    assert.equal(draft.data.field.bench.at(-1).id,to.id);
    const choose=press({id:to.id,from:from.id});
    draft.open(choose);
    draft.open(choose); // late tap on the same shortcut cannot start a new swap
    assert.equal(draft.data.selected,'');
    assert.equal(draft.data.choices.length,0);
    assert.equal(draft.data.notice,to.name+' 上场 · '+from.name+' 下场');
    const working=clone(draft.current);
    assert.equal(working.ids[0],to.id);
    draft.compare();
    assert.equal(draft.data.comparing,true);
    assert.deepEqual(clone(draft.data.field),clone(book.pitch(t,base)));
    draft.open(press({id:from.id}));
    draft.formation(press({value:draft.data.options.at(-1).value}));
    draft.save();draft.undo();draft.reset();draft.redo();
    assert.equal(draft.data.selected,'');
    assert.equal(saved.size,0);
    assert.deepEqual(warn,[true]);
    assert.deepEqual(clone(draft.current),working);
    draft.compare();
    assert.equal(draft.data.comparing,false);
    assert.deepEqual(clone(draft.data.field),clone(book.pitch(t,working)));
    draft.undo();
    assert.equal(draft.data.dirty,false);
    assert.equal(draft.data.redoable,true);
    draft.redo();
    assert.deepEqual(clone(draft.current),working);
    draft.undo();
    draft.open(press({id:to.id}));
    assert.equal(draft.data.onPitch,false);
    assert.deepEqual(clone(draft.data.choices.map(p=>p.id).sort()),clone(t.starters.map(p=>p.id).sort()));
    draft.open(press({id:from.id,from:to.id}));
    assert.deepEqual(clone(draft.current),working);
    assert.equal(draft.data.redoable,false);
    assert.equal(draft.data.notice,to.name+' 上场 · '+from.name+' 下场');
    draft.save();
    assert.deepEqual(saved.get(book.storage(team)),working);
    draft.compare();draft.compare();
    assert.equal(draft.data.dirty,false);
    draft.undo();draft.redo();
    assert.equal(draft.data.dirty,false);
  }
});

test('every printed starter and substitute can be located by edition, with no focus leaking into shares',()=>{
  const {show,book,nav,scroll,saved}=device();
  const home=show('home');
  for(const p of book.players){
    const card=show('card',{id:p.id,side:'away'});
    const t=book.team(p.group);
    const inTeam=t.starters.concat(t.bench).includes(p);
    assert.equal(!!card.data.position,inTeam);
    const old=nav.length;
    card.locate();
    if(!inTeam){assert.equal(nav.length,old);continue;}
    assert.equal(nav.at(-1),'/pages/home/home');
    home.onShow();
    assert.equal(home.data.team,p.group);
    assert.equal(home.data.selected,p.id);
    assert.ok(home.data.focus.includes(p.name));
    if(t.bench.includes(p)){
      assert.equal(scroll.at(-1).selector,'#player-'+p.id);
      assert.match(home.data.focus,/替补席/);
    }else{
      assert.equal(scroll.at(-1).scrollTop,0);
      const slot=home.data.field.rows.flatMap(row=>row.people).find(q=>q.id===p.id);
      assert.ok(home.data.focus.includes(slot.role));
    }
    assert.equal(home.onShareAppMessage().path,'/pages/home/home?team='+p.group);
    assert.equal(home.onShareTimeline().query,'team='+p.group);
    home.onShow();
    assert.equal(home.data.selected,'');
  }
  assert.equal(saved.size,0);
});

test('album recovers from a narrow search or failed image and preserves kit across shirt histories',()=>{
  const {show,saved,book}=device(),album=show('album');
  album.search({detail:{value:'14'}});
  album.group(press({id:'zhiyin-8'}));
  assert.equal(album.data.elsewhere,2);
  album.allResults();
  assert.equal(album.data.term,'14');
  assert.equal(album.data.cards.length,2);
  album.side(press({side:'away'}));
  const [one,two]=album.data.cards;
  album.imgError(press({src:one.src}));
  assert.equal(album.data.failures,1);
  album.retry();
  assert.equal(album.data.failures,0);
  assert.equal(album.data.side,'away');
  album.open(press({id:one.id}));
  const card=show('card',{id:one.id,side:'away'});
  assert.equal(card.data.posText,'1 / 2');
  card.jump(press({id:two.id}));
  card.flip({detail:{source:'',current:0}});
  card.imgError(press({src:one.src}));
  assert.equal(card.data.failed,false);
  assert.equal(card.onShareAppMessage().imageUrl,two.src);
  card.previous();
  assert.equal(card.onShareAppMessage().imageUrl,one.src);
  const linked=show('card',{id:one.id,side:'away'});
  assert.equal(linked.browse.length,book.browse(one.group,'','away').length);
  assert.ok(linked.browse.every(id=>book.find(id).group===one.group));
  assert.equal(saved.size,0);
});

test('all printed names support offline spelling and initials, including combined numbers and traditional input',()=>{
  const {book,show,nav,saved}=device();
  const names={
    张天乐:'ztl',邓翔宇:'dxy',汪昌强:'wcq',张子冲:'zzc',黄于翀:'hyc',徐多:'xd',宋健:'sj',黄焜宇:'hky',
    蒋天鸿:'jth',田子玉:'tzy',范小睿:'fxr',徐潇:'xx',张启行:'zqx',徐粟一:'xsy',黎兆荣:'lzr',许俊秋:'xjq',
    李炳灿:'lbc',王开来:'wkl',张文杰:'zwj',赖飞扬:'lfy',李骁:'lx',俞智超:'yzc',程志伟:'czw',吴优:'wy',
    徐正昊:'xzh',沈熙洲:'sxz',徐文浩:'xwh',刘方年:'lfn',孙一凡:'syf',梁之恒:'lzh',郑又畅:'zyc',
    王宇畅:'wyc',张宏飞:'zhf',徐乾洲:'xqz',孟红历:'mhl',金世纪:'jsj',陈炫:'cx',樊世洲:'fsz',
    钱诚浩:'qch',万江源:'wjy',徐戈:'xg',张帆:'zf',许艺:'xy',王泊乔:'wbq',田治华:'tzh',张柔和:'zrh'
  };
  for(const p of book.players){
    const initials=names[p.name];
    assert.ok(initials,p.name);
    const matched=book.browse('all',initials.toUpperCase(),'away');
    assert.ok(matched.some(c=>c.id===p.id),p.name);
    assert.ok(matched.every(c=>c.name===p.name),initials);
  }
  for(const [query,expected] of [['５號ＹＺＣ','俞智超'],['YU zhi chao 5','俞智超'],['張子衝','张子冲'],
    ['#77 wangChangQiang','汪昌强'],['黃焜宇','黄焜宇'],['錢誠浩１４','钱诚浩'],['張天樂','张天乐'],
    ['24liu fang nian','刘方年'],['＃１７號 徐正昊','徐正昊']]){
    const hits=book.browse('all',query,'home');
    assert.ok(hits.length && hits.every(c=>c.name===expected),query);
  }
  const keepers=['吴优','黄焜宇'];
  for(const query of ['门将','守門員','GK'])assert.deepEqual(clone(book.albumCards('all',query,'home').map(p=>p.name)),keepers);
  assert.equal(book.browse('all','５５ yzc','home').length,0);
  assert.equal(book.browse('all','队长','home').every(p=>p.captain),true);
  assert.equal(book.browse('all','替補','away').length,38);
  assert.equal(book.browse('all','首發','home').length,27);
  const album=show('album');
  album.confirm({detail:{value:'14'}});
  assert.equal(nav.length,0);
  album.confirm({detail:{value:'5号 YZC'}});
  assert.equal(nav.length,1);
  assert.ok(nav[0].includes('zhiyin-8-5-'));
  assert.equal(saved.size,0);
});

test('roster view separates each occurrence, preserves filters and locates the exact edition',()=>{
  const {book,show,nav,saved}=device();
  const home=show('home'),album=show('album');
  album.group(press({id:'wings-8'}));
  album.side(press({side:'away'}));
  album.search({detail:{value:'5號'}});
  const shared=album.onShareAppMessage();
  assert.equal(album.data.cards.length,1);
  album.toggleList();
  assert.equal(album.data.list,true);
  assert.equal(album.data.cards.length,2);
  assert.deepEqual(clone(album.data.cards.map(p=>p.place)),['首发 · 中后卫','替补席']);
  const current=album.data.cards[0],historical=album.data.cards[1];
  assert.equal(current.src,historical.src);
  album.locate(press({id:book.team('wings-8').starters[0].id}));
  assert.equal(nav.length,0);
  album.locate(press({id:historical.id}));
  home.onShow();
  assert.equal(home.data.team,'legacy-11');
  assert.equal(home.data.selected,historical.id);
  album.open(press({id:current.id}));
  assert.ok(nav.at(-1).endsWith('side=away'));
  const card=show('card',{id:current.id,side:'away'});
  card.step(press({dir:'next'}));
  assert.equal(card.data.player.id,historical.id);
  album.toggleList();
  assert.equal(album.data.term,'5號');
  assert.equal(album.data.side,'away');
  assert.equal(album.data.cards.length,1);
  assert.deepEqual(album.onShareAppMessage(),shared);
  album.clear();
  assert.equal(album.data.group,'wings-8');
  album.toggleList();
  album.group(press({id:'all'}));
  assert.equal(album.data.cards.length,book.players.length);
  album.imgError(press({src:'unrelated'}));
  assert.equal(album.data.failures,0);
  album.imgError(press({src:current.src}));
  assert.equal(album.data.failures,2);
  album.retry();
  assert.equal(album.data.failures,0);
  assert.equal(saved.size,0);
});

test('pitch photos follow each roster and kit, and failures leave playable, correctly numbered jerseys',()=>{
  const {book,show,nav,saved}=device();
  const home=show('home');
  for(const {id} of book.groups){
    const t=book.team(id);
    home.choose(press({id}));
    const share=home.onShareAppMessage();
    for(const mode of ['kit','home','away']){
      home.display(press({mode}));
      assert.deepEqual(home.onShareAppMessage(),share);
      for(const p of t.starters){
        const target=mode==='kit'||p.jersey?undefined:p.sides.find(s=>s.side===mode).src;
        assert.equal(home.data.faces[p.id],target);
      }
      const player=t.starters[0];
      home.open(press({id:player.id}));
      assert.ok(nav.at(-1).endsWith('side='+(mode==='away'?'away':'home')));
    }
    home.album();
    const album=show('album');
    assert.equal(album.data.side,'away');
    assert.equal(album.data.group,id);
  }
  const p=book.team('legacy-11').starters[0];
  const src=home.data.faces[p.id];
  home.display(press({mode:'kit'}));
  home.imgError(press({id:p.id,src}));
  home.display(press({mode:'away'}));
  assert.equal(home.data.faces[p.id],src);
  home.imgError(press({id:p.id,src}));
  assert.equal(home.data.faces[p.id],undefined);
  assert.equal(home.data.field.rows.flatMap(r=>r.people).find(q=>q.id===p.id).num,p.num);
  home.display(press({mode:'home'}));
  assert.equal(home.data.faces[p.id],p.sides[0].src);
  assert.equal(saved.size,0);
});

test('card stepping remembers the chosen kit through a single-sided staff record',()=>{
  const {book,show}=device();
  const t=book.team('zhiyin-8');
  const first=t.starters[0],staff=t.staff.find(p=>p.sides.length===1),last=t.starters[1];
  const ids=[first.id,staff.id,last.id];
  book.open(first.id,'away',ids);
  const card=show('card',{id:first.id,side:'away'});
  card.step(press({dir:'next'}));
  assert.equal(card.data.player.id,staff.id);
  assert.equal(card.data.slide,0);
  card.step(press({dir:'next'}));
  assert.equal(card.data.player.id,last.id);
  assert.equal(card.data.slide,1);
  card.flip(press({index:0,id:first.id}));
  assert.equal(card.data.slide,1);
  card.flip(press({index:0,id:last.id}));
  card.step(press({dir:'prev'}));card.step(press({dir:'prev'}));
  assert.equal(card.data.slide,0);
  book.open(staff.id,'away',ids);
  const fromStaff=show('card',{id:staff.id,side:'photo0'});
  fromStaff.step(press({dir:'next'}));
  assert.equal(fromStaff.data.slide,1);
});

test('card to draft selects by edition and current local order without saving or sharing the pick',()=>{
  const {book,show,nav,saved,warn}=device();
  for(const {id} of book.groups){
    const t=book.team(id);
    const a=t.starters[0],b=t.bench.at(-1);
    const local=show('draft',{team:id});
    local.open(press({id:a.id}));local.open(press({id:b.id}));local.save();
    const original=JSON.stringify(saved.get(book.storage(id)));
    const before=warn.length;
    for(const p of [...t.starters,...t.bench]){
      const card=show('card',{id:p.id,side:'away'});
      const share=clone(card.onShareAppMessage());
      card.pick();
      assert.equal(nav.at(-1),'/pages/draft/draft?team='+id+'&pick='+p.id);
      const query=Object.fromEntries(new URLSearchParams(nav.at(-1).split('?')[1]));
      const draft=show('draft',query);
      assert.equal(draft.data.selected,p.id);
      assert.equal(draft.data.onPitch,local.current.ids.indexOf(p.id)<t.starters.length);
      assert.equal(draft.data.dirty,false);
      draft.toggleChoices();
      assert.equal(draft.data.expanded,true);
      draft.toggleDetails();
      assert.equal(draft.data.details,false);
      draft.cancel();
      assert.equal(draft.data.expanded,false);
      assert.equal(JSON.stringify(saved.get(book.storage(id))),original);
      assert.deepEqual(clone(card.onShareAppMessage()),share);
      assert.doesNotMatch(JSON.stringify(share),/pick=|draft|team=/);
    }
    assert.equal(warn.length,before);
    const old=nav.length;
    for(const p of t.staff.concat(book.memory,book.special))show('card',{id:p.id}).pick();
    assert.equal(nav.length,old);
    const wrong=book.groups.find(g=>g.id!==id);
    assert.equal(show('draft',{team:wrong.id,pick:a.id}).data.selected,'');
    assert.equal(show('draft',{team:'bad',pick:a.id}).data.selected,'');
    assert.equal(show('draft',{team:id,pick:'invalid'}).data.selected,'');
  }
});

test('change sheet reflects current lineup only; compare and dismiss never alter the draft',()=>{
  for(const {id} of device().book.groups){
    const {book,show,saved,warn}=device();
    const t=book.team(id),base=book.initial(t);
    const first=t.starters[0],second=t.starters[1],last=t.bench.at(-1);
    const draft=show('draft',{team:id,pick:first.id});
    draft.toggleChoices();
    assert.equal(draft.data.choices.at(-1).id,last.id);
    draft.open(press({id:last.id,from:first.id}));
    assert.equal(draft.data.expanded,false);
    assert.equal(draft.data.changes.label,'换上 1 人');
    assert.deepEqual(clone(draft.data.changes.rows.map(m=>[m.id,m.kind])),[[last.id,'in'],[first.id,'out']]);
    draft.open(press({id:second.id}));
    draft.open(press({id:last.id}));
    const changes=clone(draft.data.changes);
    assert.equal(changes.rows.length,3);
    assert.equal(changes.rows.filter(c=>c.kind==='move')[0].id,second.id);
    assert.equal(changes.benchChanged,false);
    const state=clone(draft.current);
    draft.toggleDetails();
    draft.save();draft.reset();draft.undo();draft.redo();draft.compare();
    draft.formation(press({value:draft.data.options.at(-1).value}));
    draft.open(press({id:second.id}));
    assert.equal(draft.data.details,true);
    assert.equal(draft.data.selected,'');
    assert.equal(draft.data.comparing,false);
    assert.deepEqual(clone(draft.current),state);
    assert.deepEqual(warn,[true]);
    assert.equal(saved.size,0);
    draft.toggleDetails();
    draft.compare();draft.toggleDetails();
    assert.equal(draft.data.details,false);
    draft.compare();
    assert.deepEqual(clone(draft.data.changes),changes);
    draft.undo();draft.undo();
    assert.equal(draft.data.changes,null);
    assert.equal(draft.data.dirty,false);
    assert.deepEqual(clone(draft.current),clone(base));
    draft.redo();draft.redo();
    assert.deepEqual(clone(draft.data.changes),changes);
    draft.save();
    assert.deepEqual(saved.get(book.storage(id)),state);
    const restored=show('draft',{team:id});
    assert.deepEqual(clone(restored.data.changes),changes);
    restored.reset();
    assert.equal(restored.data.changes,null);
    restored.save();
    assert.equal(saved.size,0);
  }
});

test('draft comparisons handle every pair and seven formations including repeated position names',()=>{
  const {book}=device();
  for(const {id} of book.groups){
    const t=book.team(id),base=book.initial(t),n=t.starters.length;
    for(const o of book.options(t)){
      const diff=book.changes(t,{...base,formation:o.value});
      assert.equal(diff.to,o.label);
      assert.ok(diff.rows.every(d=>d.kind==='move' && d.from!==d.to));
      assert.equal(Boolean(diff.label),o.value!==base.formation);
    }
    for(let i=0;i<base.ids.length;i++)for(let j=i+1;j<base.ids.length;j++){
      const swapped=book.swap(base,base.ids[i],base.ids[j]);
      const diff=book.changes(t,swapped);
      assert.equal(diff.benchChanged,i>=n);
      assert.equal(diff.rows.length,i>=n?0:2);
      assert.ok(diff.label);
      assert.equal(diff.rows.filter(m=>m.kind==='move').length,j<n?2:0);
      assert.equal(diff.rows.filter(m=>m.kind==='in').length,i<n&&j>=n?1:0);
      assert.ok(diff.rows.every(m=>m.from!==m.to));
      const back=book.swap(swapped,base.ids[i],base.ids[j]);
      assert.equal(book.changes(t,back).label,'');
    }
  }
});
