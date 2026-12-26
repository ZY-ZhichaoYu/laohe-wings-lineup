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
