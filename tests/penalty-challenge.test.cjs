'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const game=require('../assets/penalty');
const pair=game.initial(game.roster(require('../assets/competition'),require('../data/players.json')),'18-77-duo').pair;

test('decisive kick, progression and ledger agree for either role, all previous ranks and all paths through sudden death',()=>{
  const titles=['强弟','小强子','wangchangqiang','强哥','强圣','强神'];
  const cases=new Set();
  function walk(match){
    if(match.winner===null){
      if(match.played.length===8)return;
      for(const dive of [0,1])walk(game.resolve(match,0,dive));
      return;
    }
    cases.add(match.played.length);
    assert.throws(()=>game.resolve(match,0,1));
    for(const side of [0,1]){
      const team=side?pair:pair.slice().reverse();
      const goals=match.score[side],lost=match.winner!==side;
      for(let start=0;start<=5;start++){
        const before=team.map(()=>game.profile({rank:start,light:5,games:5,wins:2,goals:9,saves:3}));
        const frozen=structuredClone(before);
        const {records,changes}=game.report(team,before,match);
        const peak=Math.min(5,start+goals);
        const target=Math.max(0,peak-Number(lost));
        const wang=records[side],zhang=records[1-side];
        assert.equal(wang.rank,target);
        assert.equal(game.badge(team[side],wang),titles[target]);
        assert.equal(wang.games,6);
        assert.equal(wang.wins,2+Number(!lost));
        assert.equal(wang.goals,9+goals);
        assert.equal(wang.saves,3+match.taken[1-side]-match.score[1-side]);
        assert.equal(zhang.light,lost?6:5);
        assert.equal(changes.filter(line=>line.includes('输球')).length,Number(lost));
        assert.equal(changes.filter(line=>line.includes('升档')).length,peak-start);
        assert.deepEqual(before,frozen);
        const invite=game.parseChallenge(game.invite('duo',match,[]),'solo');
        assert.equal(invite.shooter,match.winner);
        assert.equal(invite.keeper,1-match.winner);
        assert.deepEqual(invite.shots,match.played.filter(k=>k.kicker===match.winner).map(k=>k.shot));
      }
    }
  }
  walk(game.create());
  assert.deepEqual([...cases].sort(),[4,5,6,8]);
});

test('five-shot and eight-shot challenges preserve leading lefts, benchmark and shot order',()=>{
  for(const n of [2,3,4,5,8]){
    const codes=new Set();
    const flash=n===8;
    for(let value=0;value<3**n;value++){
      const shots=Array.from(value.toString(3).padStart(n,'0'),Number);
      for(const side of flash?[1]:[0,1]){
        const benchmark=flash?value%9:undefined;
        const code=game.challengeCode(shots,side,benchmark);
        assert.ok(code.length<=6 && !codes.has(code));
        codes.add(code);
        const challenge=game.parseChallenge(code,flash?'flash':'solo');
        assert.deepEqual(challenge.shots,shots);
        assert.equal(challenge.benchmark,benchmark);
        assert.equal(challenge.shooter,side);
        assert.equal(challenge.need,flash?Math.min(8,benchmark+1):Math.ceil(n/2));
        assert.equal(game.parseChallenge(code,'duo'),null);
        if(flash)continue;
        let step={plays:[]};
        for(const d of shots)step=game.drillStep(challenge,step.plays,d);
        assert.ok(step.passed&&step.complete);
        assert.equal(step.score[1-side],n);
        assert.throws(()=>game.drillStep(challenge,step.plays,1));
      }
    }
  }
});

test('round-trip public challenges strip unrelated flags, fragments, authority credentials and invalid drill codes',()=>{
  const c=game.challengeCode([0,0,2,0,1],1);
  const href='https://name:secret@example.test/ball/?invite=private&edit=1&team=other#private';
  const link=new URL(game.shareLink(href,pair,'solo',c,true));
  assert.deepEqual([...link.searchParams.keys()],['team','cup','card','play','kit']);
  assert.equal(link.username+link.password+link.hash,'');
  assert.equal(link.searchParams.get('play'),c);
  assert.equal(link.searchParams.get('kit'),'red');
  assert.equal(new URL(game.shareLink(href,pair,'duo',c)).searchParams.has('play'),false);
  for(const bad of ['','k010','k0200','k220','k020&','k029','k1500','f900','f000','f8zzz','k151234','0',[],{},42,undefined]){
    for(const mode of game.modes)assert.equal(game.parseChallenge(bad,mode),null);
  }
  for(const shots of [[0],[0,1,2,0,1,2],[0,3],[0,-1],[0,NaN],['0',1],new Array(2)])assert.equal(game.challengeCode(shots,0),'');
});

test('flash results use inclusive reaction windows, tie at the top, and never alter match achievements',()=>{
  const plays=Array.from({length:8},(_,i)=>{
    const limit=game.flashWindow(i);
    for(const elapsed of [-1,NaN,Infinity,limit+1])assert.equal(game.flashAttempt(i,1,1,elapsed).guess,null);
    return game.flashAttempt(i,1,1,limit);
  });
  const record=game.profile({games:7,rank:5,best:3,runs:9});
  const challenge=game.parseChallenge(game.invite('flash',null,plays),'flash');
  const report=game.flashReport(record,plays,challenge);
  assert.equal(report.count,8);
  assert.match(report.changes[0],/打平/);
  assert.deepEqual(report.record,{...record,best:8,runs:10});
  assert.throws(()=>game.flashReport(record,plays.slice(1),challenge));
});
