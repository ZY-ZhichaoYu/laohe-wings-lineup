'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../assets/team-studio.js');
const { buildTeamKit } = require('../scripts/build-team-kit.cjs');

const roles = ['GK','守门员','中卫','RB','前腰','CM','右边锋','ST','机动',''];
const expected = ['门将','门将','后卫','后卫','中场','中场','前锋','前锋','',''];
const roster = n => Array.from({length:n},(_,i)=>({
  id:'localid'+(i+1),num:i+1,name:'同名队友',role:roles[i%roles.length],home:'private-photo',away:'private-photo'
}));
const ids = group => group.map(p=>p.id).sort();
const fixed = () => 0.3;

test('2 to 99 attendees each appear once, with positions and headcounts balanced even after redraw',()=>{
  for (let n=2;n<=99;n++) {
    const players=roster(n);
    const first=T.splitTeams(players,null,fixed);
    const again=T.splitTeams(players,first,fixed);
    assert.notDeepEqual(ids(again[0]),ids(first[0]));
    if (n>2) assert.notDeepEqual(ids(again[0]),ids(first[1]));
    for (const sides of [first,again]) {
      assert.deepEqual(ids(sides.flat()),ids(players));
      assert.equal(Math.abs(sides[0].length-sides[1].length),n%2);
      for (const p of sides.flat()) {
        assert.equal(p.role,expected[(p.num-1)%roles.length]);
        assert.deepEqual(Object.keys(p).sort(),['id','name','num','role']);
      }
      for (const role of new Set(expected)) {
        const [a,b]=sides.map(group=>group.filter(p=>p.role===role).length);
        assert.ok(Math.abs(a-b)<=1);
      }
    }
  }
});

test('single goalkeeper, unknown positions and all-distinct roles still allow a fresh draw',()=>{
  const players=roster(5).map((p,i)=>({...p,role:['门将','后卫','中场','前锋',''][i]}));
  for (const pool of [players,players.map(p=>({...p,role:''}))]) {
    const a=T.splitTeams(pool,null,fixed);
    const b=T.splitTeams(pool,a,fixed);
    assert.notDeepEqual(ids(b[0]),ids(a[0]));
    assert.notDeepEqual(ids(b[0]),ids(a[1]));
    assert.deepEqual(ids(b.flat()),ids(pool));
  }
  const odd=T.splitTeams(players,null,fixed);
  assert.equal(odd.flat().filter(p=>p.role==='门将').length,1);
});

test('swaps use player IDs, keep both team sizes, and never affect the original lineup or exports',()=>{
  const t=T.demo();
  t.players[0].home='data:image/png;base64,iVBORw0KGgoAAA=';
  t.players[1].name=t.players[0].name;
  const original=structuredClone(t),backup=T.pack(t);
  const sides=T.splitTeams(t.players,null,fixed);
  const old=structuredClone(sides);
  const a=sides[0][0],b=sides[1][1];
  const swapped=T.swapSplit(sides,b.id,a.id);
  assert.equal(swapped[0][0].id,b.id);
  assert.equal(swapped[1][1].id,a.id);
  assert.deepEqual(swapped.map(s=>s.length),sides.map(s=>s.length));
  assert.deepEqual(T.swapSplit(swapped,a.id,b.id),sides);
  assert.throws(()=>T.swapSplit(sides,a.id,sides[0][1].id));
  assert.throws(()=>T.swapSplit(sides,a.id,'not-in-roster'));
  assert.deepEqual(sides,old);
  assert.deepEqual(t,original);
  assert.deepEqual(T.pack(t),backup);
});

test('group copy only lists attendees, shirt numbers and goalkeeper labels, including duplicate names',()=>{
  const players=roster(4);
  players[1].name='缺席球员';
  players[2].role='自填备注';
  const sides=T.splitTeams([players[0],players[2],players[3]],null,fixed);
  const text=T.splitText('青松联',sides);
  assert.ok(text.startsWith('青松联 · 3 人到场\n\n主队（2 人）'));
  assert.match(text,/客队（1 人）/);
  assert.match(text,/#1 同名队友（门将）/);
  assert.match(text,/#3 同名队友/);
  assert.match(text,/#4 同名队友/);
  assert.doesNotMatch(text,/缺席球员|#2 |自填备注|photo|localid/);
});

test('invalid attendance counts and repeated IDs or numbers cannot enter the draw',()=>{
  const [a,b]=roster(2);
  for (const list of [[],[a],roster(100),[a,a],[a,{...b,num:a.num}],[a,{...b,id:a.id}]]) {
    assert.throws(()=>T.splitTeams(list));
  }
});

test('a self-contained offline kit carries the attendance, draw, swap and manual copy controls',()=>{
  const html=buildTeamKit();
  assert.match(html,/id="ts-split-template"/);
  assert.match(html,/id="ts-checklist"/);
  assert.match(html,/id="ts-copy-list"/);
  assert.match(html,/T\.splitTeams\(/);
  assert.match(html,/T\.swapSplit\(/);
  assert.match(html,/T\.splitText\(/);
});
