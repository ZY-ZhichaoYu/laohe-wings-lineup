'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const T = require('../assets/team-studio.js');
const { buildTeamKit } = require('../scripts/build-team-kit.cjs');

const empty = () => T.team({ name:'青松', shape:'5-211' });
const roster = () => T.append(empty(), '1 门将甲 门将\n7 乙 中场\n6 丙 后卫\n3 丁 后卫\n8 戊 前锋\n11 己');
const names = squad => squad.slots.map(id => squad.players.find(p=>p.id===id)?.name);
const seed = html => JSON.parse(html.match(/<script id="studio-seed" type="application\/json">([\s\S]+?)<\/script>/)[1]);
const web = fs.readFileSync(path.resolve(__dirname,'../teams.html'),'utf8');

test('paste accepts spreadsheet, Chinese number order, full-width digits and future explicit numbers', () => {
  const rows = T.parseRows('姓名\t号码\t位置\r\n未指定\n乙 ５ 后卫；1号 丙；№7 甲 前锋\r\n２号丁\nAlex Lee,9,FW\n10\tTaylor Jones\t中场', [{num:3}]);
  assert.deepEqual(rows.map(p=>[p.num,p.name,p.role]), [
    [4,'未指定',''],[5,'乙','后卫'],[1,'丙',''],[7,'甲','前锋'],[2,'丁',''],
    [9,'Alex Lee','FW'],[10,'Taylor Jones','中场']
  ]);
  assert.equal(new Set(rows.map(p=>p.id)).size,rows.length);
  assert.deepEqual(T.parseRows(''),[]);
});

test('invalid bulk input is rejected atomically, including duplicate numbers already in use', () => {
  const original = roster(), saved = JSON.stringify(original);
  for (const rows of ['9 甲\n9 乙','0 甲','100 乙','99','4.5 小王','8 另一人','9 乙 10','-5 小王']) {
    assert.throws(()=>T.append(original,rows),/第 \d+ 行/);
  }
  assert.throws(()=>T.append(original,Array(100).fill('替补').join('\n')),/最多/);
  assert.equal(JSON.stringify(original),saved);
});

test('all formations fit the pitch, preserve the roster and fill compatible roles first', () => {
  const original=roster();
  assert.deepEqual(names(original),['戊','乙','丙','丁','门将甲']);
  let t=original;
  for (const key of T.layouts) {
    const formation=T.formation(key);
    assert.equal(formation.rows.reduce((n,r)=>n+r.count,0),formation.size);
    t=T.arrange(t,key);
    assert.equal(t.slots.length,formation.size);
    assert.equal(new Set(t.slots.filter(Boolean)).size,Math.min(formation.size,6));
    assert.equal(names(t).at(-1),'门将甲');
    assert.deepEqual(t.players,original.players);
  }
  assert.throws(()=>T.formation('13-6321'));
});

test('two taps swap starters or move to an empty position without duplicating anyone', () => {
  const original=roster();
  const swap=T.sub(original,1,original.slots[0]);
  assert.deepEqual(names(swap),['乙','戊','丙','丁','门将甲']);
  const benched=T.sub(swap,2,null);
  const moved=T.sub(benched,2,swap.slots[1]);
  assert.deepEqual(names(moved),['乙',undefined,'戊','丁','门将甲']);
  const sub=T.sub(moved,0,original.players.at(-1).id);
  assert.deepEqual(names(sub),['己',undefined,'戊','丁','门将甲']);
  assert.deepEqual(names(T.append(sub,'12 庚')),['己','庚','戊','丁','门将甲']);
  assert.deepEqual(names(original),['戊','乙','丙','丁','门将甲']);
  assert.throws(()=>T.sub(sub,5,null));
  assert.throws(()=>T.sub(sub,1,'other-team'));
});

test('repeated empty-slot taps add players until a substitute or a selected starter can fill the slot', () => {
  const first=empty();
  assert.equal(T.canAddAt(first,2,null,null),true);
  const t=T.setMember(first,{name:'小甲',num:3},null,2);
  assert.equal(T.canAddAt(t,2,null,null),false);
  assert.equal(T.canAddAt(t,4,null,null),true);
  const second=T.setMember(t,{name:'小乙',num:8},null,4);
  assert.deepEqual(names(second),[undefined,undefined,'小甲',undefined,'小乙']);
  assert.equal(T.canAddAt(second,1,2,null),false);
  assert.equal(T.canAddAt(second,1,null,second.slots[4]),false);
  assert.equal(names(T.sub(second,1,second.slots[2]))[1],'小甲');
  const allOnBench=T.sub(t,2,null);
  assert.equal(T.canAddAt(allOnBench,2,null,null),false);
  assert.deepEqual(T.bench(allOnBench),t.players);
  const full=T.append(first,Array.from({length:99},(_,i)=>(i+1)+' 队员'+(i+1)).join('\n'));
  const room=T.sub(full,0,null);
  assert.equal(T.canAddAt(room,0,null,null),false);
  assert.equal(T.bench(room).length,95);
  assert.equal(T.bench(T.sub(room,0,T.bench(room)[0].id)).length,94);
});

test('a deleted player can be restored in the displayed kit, including photos and former slot', () => {
  const t=roster(),other=T.demo();
  t.players[0].home='data:image/jpeg;base64,/9j/4AAQ';
  t.players[0].away='data:image/webp;base64,UklGRiAAAABXRUJQ';
  const before={teams:[t,other],active:t.id};
  const deleted={...before,teams:[T.remove(t,t.players[0].id),other]};
  let snapshot=T.changeKit(deleted,before,'away');
  assert.equal(snapshot.state.teams[0].players.length,5);
  assert.equal(snapshot.state.teams[0].kit,'away');
  assert.equal(snapshot.undo.teams[0].kit,'away');
  assert.deepEqual(snapshot.undo.teams[0].players,t.players);
  assert.deepEqual(snapshot.undo.teams[0].slots,t.slots);
  assert.equal(snapshot.undo.teams[1],other);
  assert.equal(before.teams[0].kit,'home');
  snapshot=T.changeKit(snapshot.state,snapshot.undo,'home');
  assert.deepEqual(snapshot.undo,before);
  assert.equal(T.changeKit(before,null,'away').undo,null);
  assert.throws(()=>T.changeKit(before,null,'unexpected'));
});

test('poster data exposes only the chosen starter kit and the number of substitutes', () => {
  const t=roster();
  t.kit='away';
  t.players[0].home='unused-kit';
  t.players[0].away='chosen-kit';
  t.players.at(-1).name='private-substitute';
  t.players.at(-1).away='private-image';
  const poster=T.posterData(t);
  assert.equal(poster.name,t.name);
  assert.equal(poster.shape,t.shape);
  assert.equal(poster.color,t.awayColor);
  assert.equal(poster.benchCount,1);
  assert.equal(poster.starters.length,5);
  assert.deepEqual(poster.starters.at(-1),{name:t.players[0].name,num:1,photo:'chosen-kit'});
  assert.doesNotMatch(JSON.stringify(poster),/private-|unused-kit/);
  const noStarters=T.posterData({...t,slots:t.slots.map(()=>null)});
  assert.equal(noStarters.benchCount,6);
  assert.ok(noStarters.starters.every(p=>p===null));
  assert.equal(T.posterData(empty()).benchCount,0);
});

test('editing a member keeps the same ID and field position until explicitly removed', () => {
  const t=roster();
  const old=t.players[0];
  const edited=T.setMember(t,{...old,num:17,name:'守门员'},old.id);
  assert.equal(edited.players[0].id,old.id);
  assert.equal(edited.slots.at(-1),old.id);
  assert.equal(names(edited).at(-1),'守门员');
  assert.throws(()=>T.setMember(edited,{num:17,name:'重复'}),/已被使用/);
  assert.throws(()=>T.setMember(edited,{num:2,name:'未知'},'not-here'));
  assert.throws(()=>T.setMember(edited,{num:2,name:'占位'},null,0));
  const removed=T.remove(edited,old.id);
  assert.equal(removed.slots.at(-1),null);
  assert.equal(removed.players.length,t.players.length-1);
  const added=T.setMember(removed,{num:17,name:'替身'},null,4);
  assert.equal(names(added).at(-1),'替身');
  assert.notEqual(added.slots.at(-1),old.id);
});

test('browser state restores game IDs and rejects a foreign slot, invalid ID or duplicate team', () => {
  const a=roster(),b=T.demo();
  const state={teams:[a,b],active:a.id};
  assert.deepEqual(T.restore(JSON.parse(JSON.stringify(state))),state);
  const copy=structuredClone(state);
  copy.teams[0].slots[0]=b.slots[0];
  assert.throws(()=>T.restore(copy));
  assert.throws(()=>T.restore({...state,active:'missing'}));
  assert.throws(()=>T.restore({...state,teams:[a,a]}));
  assert.throws(()=>T.restore({...state,teams:[{...a,id:'<tag>'}]}));
});

test('portable JSON contains only allowed fields, creates fresh IDs and preserves current kit, photos and positions', () => {
  const t=T.sub(roster(),2,null);
  t.kit='away';
  t.players[0].home='data:image/jpeg;base64,/9j/4AAQ';
  t.players[0].away='data:image/webp;base64,UklGRiAAAABXRUJQ';
  t.players[0].privateNote='not-portable';
  t.players[0].userId='not-portable';
  t.secret='not-portable';
  t.history=[{note:'not-portable'}];
  const packed=T.pack(t);
  const text=JSON.stringify(packed);
  for (const privateValue of ['not-portable',t.id,...t.players.map(p=>p.id)]) {
    assert.equal(text.includes(privateValue),false);
  }
  const copy=T.unpack(JSON.parse(text));
  assert.notEqual(copy.id,t.id);
  assert.notEqual(copy.players[0].id,t.players[0].id);
  assert.deepEqual(names(copy),names(t));
  assert.deepEqual(T.pack(copy),packed);
});

test('imports reject invalid positions, repeated players, HTML, remote photos and oversized data', () => {
  for (const change of [
    d=>d.format='legacy', d=>d.version=2, d=>d.team.shape='11-442',
    d=>d.team.homeColor='red;position:fixed', d=>d.team.kit='unexpected',
    d=>d.team.players[0].num=2.5, d=>d.team.players[1].num=1,
    d=>d.team.players[0].name='\n', d=>d.team.starters[0]=99,
    d=>d.team.starters[0]=d.team.starters[1],
    d=>d.team.players[0].home='https://example.org/photo.jpg',
    d=>d.team.players[0].home='data:image/svg+xml,<svg onload="x"/>',
    d=>d.team.players[0].home='data:image/png;base64,iVBORw0KGgo" onerror="bad',
    d=>d.team.players[0].away='data:image/png;base64,iVBORw0KGgo'+'x'.repeat(T.MAX_IMAGE)
  ]) {
    const d=T.pack(roster());
    change(d);
    assert.throws(()=>T.unpack(d));
  }
});

test('offline export fetches only the same version of the approved scripts and styles as the active site',()=>{
  const page='https://test.example/club/teams.html?private=test#internal';
  const file='penalty.js',bare='https://test.example/club/assets/penalty.js';
  for(const query of ['?source=22','?v=5ad9fb3567cb']){
    assert.equal(T.exportResource(file,page,bare+query+'#fragment').href,bare+query);
  }
  for(const other of [bare+'?v=oops',bare+'?source=22&more=1',bare+'?private=test',
    bare+'?v=../oops','https://other.example/club/assets/penalty.js?source=20','./oops?source=20']){
    assert.equal(T.exportResource(file,page,other).href,bare);
  }
  assert.throws(()=>T.exportResource('../secrets',page,bare));
  const urls=[...web.matchAll(/(?:href|src)="\.\/assets\/([^"?]+)\?source=\d+" data-studio-file="([^"]+)"/g)];
  assert.deepEqual(urls.map(m=>m[1]),[...T.styles,...T.scripts]);
  assert.ok(urls.every(m=>m[1]===m[2]));
});

test('offline compiler keeps only fixed assets, strips the original player gallery and parses every inline script', () => {
  const html=buildTeamKit();
  assert.equal(seed(html).data,null);
  assert.equal(seed(buildTeamKit(seed(html).scope)).scope,seed(html).scope);
  assert.throws(()=>buildTeamKit('web'));
  assert.doesNotMatch(html,/cloudbase-config\.js|assets\/players-data\.js|银泉快递|<script\s+src=|<link\s+rel="stylesheet"/i);
  assert.match(html,/const specials = \{\};/);
  assert.match(html,/Content-Security-Policy.*default-src 'none'/);
  const css=[...html.matchAll(/^<style data-studio-file="([^"]+)">/gm)];
  const js=[...html.matchAll(/<script data-studio-file="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.deepEqual(css.map(m=>m[1]),T.styles);
  assert.deepEqual(js.map(m=>m[1]),T.scripts);
  assert.equal(html.match(/<\/script>/gi).length,T.scripts.length+1);
  for (const [,filename,source] of js) assert.doesNotThrow(()=>new vm.Script(source,{filename}));
  const ids=[...web.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for (const id of ['penalty-btn','pk','pk-title','pk-main','ts-cards','ts-pitch']) assert.ok(ids.includes(id));
  assert.deepEqual([...web.matchAll(/data-studio-file="([^"]+)"/g)].map(m=>m[1]),[...T.styles,...T.scripts]);
});

test('embedded names and source strings cannot terminate inline blocks; a second export stays portable', () => {
  const t=roster();
  t.name='</script><img src=x>';
  t.players[0].name='</ScRiPt> & " <';
  const sources=Object.fromEntries([...T.styles,...T.scripts].map(f=>[
    f, f.endsWith('.js')?'const sample="</script>";':'/* </style> */'
  ]));
  sources['penalty.js']='// team-specials:start\nconst specials = {private:1};\n// team-specials:end\n';
  sources['unauthorized.js']='private-data';
  const html=T.standalone('<main></main>',sources,t);
  assert.equal(html.match(/<\/script>/gi).length,T.scripts.length+1);
  assert.equal(html.match(/<\/style>/gi).length,T.styles.length);
  assert.doesNotMatch(html,/private-data|private:1|<img src=x>/);
  assert.deepEqual(seed(html).data,T.pack(t));
  assert.notEqual(seed(html).scope,seed(T.standalone('<main></main>',sources,t)).scope);
  const second=Object.fromEntries([...html.matchAll(/<(?:script|style) data-studio-file="([^"]+)">([\s\S]*?)<\/(?:script|style)>/g)].map(m=>[m[1],m[2]]));
  assert.deepEqual(seed(T.standalone('<main></main>',second,t)).data,T.pack(t));
  assert.throws(()=>T.standalone('<script>bad</script>',sources));
  assert.throws(()=>T.standalone('<main></main>',{...sources,'penalty.js':'missing markers'}));
  assert.throws(()=>T.standalone('<main></main>',{...sources,'arcade.js':''}));
});
