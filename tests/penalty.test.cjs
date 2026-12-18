'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const penalty = require('../assets/penalty.js');
const competition = require('../assets/competition.js');
const data = require('../data/players.json');
const players = penalty.roster(competition, data);
const { pair } = penalty.initial(players);
const [zhang,wang] = pair;
const records = () => pair.map(()=>penalty.profile());
const play = results => results.reduce((m,goal)=>penalty.resolve(m,0,goal ? 2 : 0),penalty.create());

test('the arcade uses all 33 current players, with a unique nickname and line per card', () => {
  assert.equal(players.length,33);
  assert.deepEqual(penalty.teams.map(team=>players.filter(p=>p.team===team).length),[15,18]);
  for (const key of ['id','num','name','src']) {
    assert.equal(new Set(players.map(p=>p[key])).size,33);
  }
  for(const p of players) {
    assert.ok(p.src && penalty.specials[p.name]);
    assert.ok(p.special[0] && p.special[1]);
  }
  assert.equal(new Set(players.map(p=>p.special[0])).size,33);
  assert.deepEqual(pair.map(p=>p.name),['张天乐','汪昌强']);
});

test('challenge URLs keep the ordered pair and mode and strip invitations, drafts and tracking', () => {
  const page='https://tests.example/club/?open=member-photo&draft=example&from=app#private';
  for (const mode of penalty.modes) {
    for (const [i,p] of players.entries()) {
      const ordered=[p,players[(i+1)%players.length]];
      const url=new URL(penalty.shareLink(page,ordered,mode));
      assert.equal(url.pathname,'/club/');
      assert.equal(url.hash,'');
      assert.equal(url.searchParams.get('team'),p.team);
      assert.equal(url.searchParams.get('cup'),'penalty');
      assert.deepEqual([...url.searchParams.keys()],['team','cup','card']);
      assert.deepEqual(penalty.initial(players,url.searchParams.get('card')),{pair:ordered,mode});
    }
  }
  for(const invalid of ['','18-18-duo','18-99-solo','17-77-flash-1','99-10-flash','12-70-invalid','18-77-duo#x']) {
    assert.deepEqual(penalty.initial(players,invalid),{pair,mode:'solo'});
  }
});

test('all nine combinations resolve exactly once and equal directions always save', () => {
  for(let shot=0;shot<3;shot++) for(let dive=0;dive<3;dive++) {
    const start=penalty.create();
    const end=penalty.resolve(start,shot,dive);
    assert.deepEqual(start,penalty.create());
    assert.equal(end.played[0].goal,shot!==dive);
    assert.deepEqual(end.score,[Number(shot!==dive),0]);
    assert.deepEqual(end.taken,[1,0]);
  }
  for(const invalid of [-1,3,0.1,null,'1',NaN]) {
    assert.throws(()=>penalty.resolve(penalty.create(),invalid,0));
    assert.throws(()=>penalty.resolve(penalty.create(),2,invalid));
  }
});

test('all regulation paths clinch at the first mathematically conclusive kick', () => {
  let ties=0;
  for(let n=0;n<64;n++) {
    let m=penalty.create();
    for(let kick=0;kick<6;kick++) {
      m=penalty.resolve(m,1,n&(1<<kick)?0:1);
      const stillPossible=Array.from({length:2},(_,side)=>m.score[side]+(3-m.taken[side])>=m.score[1-side]);
      if(!stillPossible[0]||!stillPossible[1]) {
        assert.equal(m.winner,stillPossible[0]?0:1);
        assert.throws(()=>penalty.resolve(m,2,1));
        break;
      }
      assert.equal(m.winner,null);
    }
    if(m.winner===null){
      assert.deepEqual(m.taken,[3,3]);
      assert.equal(m.score[0],m.score[1]);
      ties++;
    }
  }
  assert.equal(ties,20);
});

test('sudden death always allows both shots even after multiple tied pairs', () => {
  let m=play([1,1,1,1,1,1]);
  for(let i=0;i<15;i++) {
    assert.equal(penalty.roundText(m),'加赛第 '+(i+1)+' 轮');
    for(let shot=0;shot<2;shot++) {
      m=penalty.resolve(m,i%2,0);
      assert.equal(m.winner,null);
    }
  }
  const goal=penalty.resolve(m,1,2);
  const miss=penalty.resolve(m,2,2);
  assert.equal(goal.winner,null);
  assert.equal(miss.winner,null);
  assert.equal(penalty.resolve(goal,2,2).winner,0);
  assert.equal(penalty.resolve(miss,0,2).winner,1);
});

test('the CPU can only use prior directions and may counter repeated choices', () => {
  assert.equal(penalty.cpu(penalty.create(),()=>0.999),2);
  assert.equal(penalty.cpu(play([1,1,1,1]),()=>0),0);
  assert.equal(penalty.cpu(play([0,0,0,0,0]),()=>0),1);
  assert.equal(penalty.cpu(play([1,1,1,1]),()=>0.85),2);
});

test('77 moves up each goal through all six names and down once per lost game', () => {
  assert.deepEqual(penalty.titles,['强弟','小强子','wangchangqiang','强哥','强圣','强神']);
  const start=records();
  assert.equal(penalty.badge(wang,start[1]),'wangchangqiang');
  const loss=play([1,0,1,0]);
  let stats=penalty.finish(pair,start,loss);
  assert.equal(penalty.badge(wang,stats[1]),'小强子');
  stats=penalty.finish(pair,stats,loss);
  assert.equal(penalty.badge(wang,stats[1]),'强弟');
  assert.equal(penalty.finish(pair,stats,loss)[1].rank,0);
  for(let i=1;i<6;i++){
    assert.equal(penalty.rankAfterGoal(wang,stats[1],false),i-1);
    stats[1].rank=penalty.rankAfterGoal(wang,stats[1],true);
    assert.equal(penalty.badge(wang,stats[1]),penalty.titles[i]);
  }
  assert.equal(penalty.rankAfterGoal(wang,stats[1],true),5);
  const win=penalty.finish(pair,start,play([1,1,1,1,0,1]));
  assert.equal(win[1].rank,5);
  assert.equal(win[1].goals,3);
  assert.equal(win[1].wins,1);
  assert.equal(win[1].saves,1);
  assert.deepEqual(start,records());
});

test('a goal and a loss in one game show the peak and demotion only once', () => {
  const start=records();
  const end=penalty.finish(pair,start,play([1,1,1,0,1]));
  assert.equal(end[1].rank,2);
  assert.equal(penalty.change(wang,start[1],end[1],1,true),'输球降一档　wangchangqiang → 强哥 → wangchangqiang');
  const high={...start[1],rank:5};
  assert.equal(penalty.finish(pair,[start[0],high],play([1,1,1,0,1]))[1].rank,4);
  assert.equal(penalty.change(wang,high,{rank:4},1,true),'输球降一档　强神 → 强圣');
});

test('18 gains one level per completed win, capped at six, without touching any card', () => {
  const cards=JSON.stringify(pair);
  let stats=records();
  assert.throws(()=>penalty.finish(pair,stats,play([1,1])));
  for(let i=1;i<=9;i++) {
    const next=penalty.finish(pair,stats,play([1,0,1,0]));
    assert.equal(next[0].light,Math.min(i,6));
    assert.equal(next[0].saves,2*i);
    assert.equal(next[0].wins,i);
    assert.equal(next[1].light,0);
    assert.equal(next[0].rank,2);
    assert.equal(next[1].games,i);
    stats=next;
  }
  const swapped=penalty.finish([wang,zhang],stats.slice().reverse(),play([1,0,1,0]));
  assert.equal(swapped[1].light,6);
  assert.equal(swapped[0].rank,2);
  assert.equal(JSON.stringify(pair),cards);
  for(const p of players.filter(p=>p!==zhang&&p!==wang)){
    const standard=penalty.finish([p,wang],records(),play([1,0,1,0]))[0];
    assert.equal(standard.light,0);
    assert.equal(standard.rank,2);
    assert.equal(penalty.badge(p,standard),p.special[0]);
  }
});

test('flash reaction windows tighten, timeout never counts as a save', () => {
  assert.equal(penalty.flashRounds,8);
  for(let i=0;i<8;i++) {
    const ms=penalty.flashWindow(i);
    assert.equal(ms,1300-i*110);
    assert.equal(penalty.flashAttempt(i,2,2,ms).saved,true);
    assert.equal(penalty.flashAttempt(i,1,0,ms/2).saved,false);
    for(const invalid of [Infinity,-1,NaN,ms+0.1]) {
      assert.deepEqual(penalty.flashAttempt(i,2,2,invalid),{target:2,guess:null,saved:false,ms:null});
    }
    assert.equal(penalty.flashAttempt(i,0,null,1).saved,false);
  }
  assert.throws(()=>penalty.flashAttempt(1,3,1,1));
});

test('corrupt or excessive local stats cannot invent levels or play outside the game', () => {
  const p=penalty.profile({rank:-1,light:700,goals:'a',games:NaN,wins:-10,runs:[],saves:2.4,best:50,draft:true});
  assert.deepEqual(p,{rank:2,light:6,wins:0,games:0,goals:0,runs:0,saves:0,best:8});
  assert.deepEqual(penalty.profile(null),penalty.profile());
});
