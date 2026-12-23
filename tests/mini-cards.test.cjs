'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = require('../miniprogram/utils/cloud');
const file = require.resolve('../miniprogram/pages/cards/cards.js');
const source = fs.readFileSync(file,'utf8');
const tap = dataset => ({currentTarget:{dataset},detail:{}});
const query = path => Object.fromEntries(new URLSearchParams(path.split('?')[1]));

function screen(options={},override={}) {
  let page;
  const cloud = {teams:ui.teams,archive:ui.archive,legends:ui.legends,appTeam:()=> 'wings-8',...override};
  const scroll = [];
  vm.runInNewContext(source,{
    Page:p=>{page=p;},
    wx:{pageScrollTo:o=>scroll.push(o.scrollTop)},
    require:name=>{
      if (name==='../../utils/duel-entry') return require('../miniprogram/utils/duel-entry');
      assert.equal(name,'../../utils/cloud');
      return cloud;
    }
  });
  page.setData = (updates,callback) => {
    Object.assign(page.data,updates);
    if (callback) callback();
  };
  page.scroll = scroll;
  page.onLoad(options);
  return page;
}

test('gallery uses preset players in each team, archive and legends without a cloud request',() => {
  const p = screen();
  assert.equal(p.data.group,'wings-8');
  for (const [key,team] of Object.entries(ui.teams)) {
    p.select(tap({key}));
    assert.equal(p.data.cards.length,team.starters.length+team.bench.length);
    assert.ok(p.data.cards.every((card,i,pool) => !i || card.num >= pool[i-1].num));
  }
  for (const key of ['archive','legends']) {
    p.select(tap({key}));
    assert.equal(p.data.cards.length,ui[key].length);
  }
  p.select(tap({key:'all'}));
  assert.equal(p.data.cards.length,77);
  assert.equal(p.data.cards.length,new Set(p.data.cards.map(c=>c.key)).size);
  for (const card of p.data.cards) {
    assert.ok(!card.src || /^\/generated\/cards\/[0-9a-f]{16}\.jpg$/.test(card.src));
    p.open(tap(card));
    const share = p.onShareAppMessage();
    assert.equal(share.path.split('?')[0],'/pages/cards/cards');
    const q = query(share.path);
    assert.deepEqual(Object.keys(q),['team','card','kit']);
    assert.equal(q.team,p.data.player.team);
    assert.equal(q.card,p.data.player.id);
    assert.equal(p.onShareTimeline().query,share.path.split('?')[1]);
    p.back();
  }
  assert.equal(p.data.player,null);
  assert.equal(p.link().query,'team=all&kit=blue');
});

test('all 154 sides open the same named card, including the coach and manager in their own roles',()=>{
  const page=screen({team:'all'});
  const urls=new Set();
  for(const item of page.data.cards){
    page.open(tap(item));
    for(const i of [0,1]){
      page.flip(tap({i}));
      const {title,path,imageUrl}=page.onShareAppMessage();
      assert.match(imageUrl,/^\/generated\/cards\//);
      assert.ok(fs.existsSync(require('node:path').join(__dirname,'../miniprogram',imageUrl)));
      assert.doesNotMatch(title,/undefined|· 号/);
      const linked=screen(query(path));
      assert.equal(linked.data.player.key,item.key);
      assert.equal(linked.data.slide,i);
      assert.equal(linked.data.player.pages[i].src,imageUrl);
      urls.add(path);
    }
    page.back();
  }
  assert.equal(urls.size,154);
  page.select(tap({key:'staff'}));
  assert.deepEqual(Array.from(page.data.cards,p=>p.group+p.name),['教练陈炫','领队许俊秋']);
});

test('full-team search preserves the two number 14s and narrows to the chosen squad',() => {
  const p = screen();
  p.search({detail:{value:'#14 号'}});
  assert.equal(p.data.group,'all');
  assert.ok(p.data.cards.every(c=>c.num===14));
  const index = () => Array.from(p.data.cards,c=>c.name);
  assert.ok(index().includes('钱诚浩'));
  assert.ok(index().includes('范小睿'));
  p.select(tap({key:'legacy-11'}));
  assert.deepEqual(index(),['钱诚浩']);
  p.select(tap({key:'wings-8'}));
  assert.deepEqual(index(),['范小睿']);
  p.clear();
  assert.equal(p.data.term,'');
  p.search({detail:{value:'徐戈'}});
  assert.ok(p.data.cards.some(c=>c.group==='队史'));
  p.search({detail:{value:'不存在的球员'}});
  assert.equal(p.data.cards.length,0);
  assert.doesNotMatch(JSON.stringify(p.link()),/不存在/);
});

test('red and blue sharing keeps the selected player after reordering, duplicate numbers, and duplicate names',() => {
  const captain = ui.teams['wings-8'].starters[0];
  const players = [captain,{...captain,name:'甲'}, {...captain,name:'甲',num:55}];
  const stub = roster => ({teams:{...ui.teams,'legacy-11':{starters:roster,bench:[]}}});
  const p = screen({team:'legacy-11'},stub(players));
  p.select(tap({key:'red'}));
  p.onPageScroll({scrollTop:420});
  p.open(tap(p.data.cards[1]));
  assert.equal(p.data.player.name,'甲');
  assert.equal(p.data.slide,1);
  p.zoom();
  assert.equal(p.data.large,captain.home);
  p.zoom();
  assert.equal(p.data.large,'');
  const red = p.onShareAppMessage();
  assert.equal(red.imageUrl,captain.home);
  const next = screen(query(red.path),stub(players.slice().reverse()));
  assert.equal(next.data.slide,1);
  assert.equal(next.data.player.name,'甲');
  assert.equal(next.data.player.num,captain.num);
  p.flip({detail:{source:'touch',current:0}});
  assert.equal(p.onShareAppMessage().imageUrl,captain.cover);
  p.step(tap({dir:'next'}));
  assert.equal(p.data.player.num,55);
  p.step(tap({dir:'prev'}));
  assert.equal(p.data.player.num,captain.num);
  p.back();
  assert.equal(p.scroll.at(-1),420);
});

test('original archive photographs, jersey-only cards and broken files remain navigable',() => {
  const p = screen({team:'archive'});
  const member = p.data.cards.find(c=>c.name==='徐戈');
  p.open(tap(member));
  assert.equal(p.data.player.mark,'交流中');
  for (const original of ui.archive.find(a=>a.name==='徐戈').pictures) {
    const i = p.data.player.pages.findIndex(v=>v.src===original);
    assert.notEqual(i,-1);
    p.flip(tap({i}));
    const restored = screen(query(p.onShareAppMessage().path));
    assert.equal(restored.data.player.pages[restored.data.slide].src,original);
  }
  const file = ui.teams['wings-8'].starters[0].cover;
  const one = {num:14,name:'甲',home:'https://private.invalid/a',cover:file,jersey:true};
  const stub = {teams:{...ui.teams,'legacy-11':{starters:[one],bench:[]}}};
  const q = screen({team:'legacy-11'},stub);
  q.open(tap(q.data.cards[0]));
  assert.match(q.onShareAppMessage().title,/背号卡/);
  q.flip(tap({i:1}));
  assert.equal(q.data.player.pages[1].src,'');
  assert.equal(q.onShareAppMessage().imageUrl,'/generated/board-cover.jpg');
  q.error(tap({src:file}));
  assert.ok(q.data.player.pages.every(v=>!v.src));
  assert.equal(q.data.cards[0].src,'');
});

test('the 18 Zhiyin cards are packaged on both sides, a failed photo can be retried without changing sides',()=>{
  const p=screen({team:'zhiyin-8'});
  for(const kit of ['blue','red']){
    p.select(tap({key:kit}));
    assert.equal(p.data.cards.length,18);
    for(const card of p.data.cards){
      assert.match(card.src,/^\/generated\/cards\/[a-f0-9]{16}\.jpg$/);
      assert.ok(fs.existsSync(path.join(__dirname,'../miniprogram',card.src)));
      assert.equal(card.failed,false);
    }
    const one=p.data.cards.find(c=>c.name==='俞智超' && c.num===5);
    p.error(tap(one));
    const failed=p.data.cards.find(c=>c.key===one.key);
    assert.equal(failed.failed,true);
    assert.equal(failed.src,'');
    p.open(tap(failed));
    const current=()=>p.data.player.pages[p.data.slide];
    assert.equal(current().src,one.src);
    p.error(tap(one));
    assert.equal(current().failed,true);
    p.retryPhoto();
    assert.equal(current().src,one.src);
    assert.equal(current().key,kit);
    assert.equal(current().failed,false);
    assert.equal(p.data.cards.find(c=>c.key===one.key).src,one.src);
    p.back();
  }
});

test('gallery ignores arbitrary paths, unknown team and mismatched preset ids, stays within 14 KiB',()=>{
  const unknown = {team:'constructor',card:'draft&raw=private',kit:'red&raw=private',photo:'private'};
  const p = screen(unknown);
  assert.equal(p.data.player,null);
  assert.equal(p.data.group,'wings-8');
  assert.doesNotMatch(JSON.stringify(p.onShareAppMessage()),/private|draft|constructor/);
  p.open(tap(p.data.cards.find(c=>c.name==='范小睿')));
  const q = query(p.onShareAppMessage().path);
  assert.equal(screen({...q,team:'legacy-11'}).data.player,null);
  const dir = path.dirname(file);
  const size = ['js','json','wxml','wxss'].reduce((sum,ext)=>sum+fs.statSync(path.join(dir,'cards.'+ext)).size,0);
  assert.ok(size<=14*1024);
});
