'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {Session}=require('../assets/arcade');
const {Session:Phone}=require('../miniprogram/generated/arcade');
const competition=require('../assets/competition');
const master=require('../data/players.json');
const current=require('../assets/penalty').roster(competition,master);
const legacy=competition.buildPlayerData('legacy-11',master);
const all=current.concat(legacy.starters,legacy.bench,legacy.legends,master.alumni,legacy.coach,legacy.manager);
const {teams,legends,archive}=require('../miniprogram/generated/roster');
const local=['wings-8','zhiyin-8'].flatMap(key=>teams[key].starters.concat(teams[key].bench));
const old=teams['legacy-11'];
const history=local.concat(old.starters,old.bench,legends,archive,old.staff);
const opts={pool:'history',game:'passes',seed:20261222,target:'19'};
const layout=s=>s.rounds.map(r=>[r.squad.map(p=>[p.name,p.num,p.role]),r.route]);
const act=(s,a,i,turn=s.turn,step=s.step)=>s.act(a,i,turn,step);

function watch(s){
  const visible=[];
  assert.ok(act(s,'watch'));
  const turn=s.turn;
  while (s.watching) {
    const v=s.view();
    const active=v.field.filter(p=>p.state==='lit');
    assert.equal(active.length,1);
    assert.equal(!!v.trail,!!visible.length);
    assert.ok(!/NaN|undefined/.test(v.trail));
    visible.push(active[0].index);
    assert.equal(act(s,'pass',active[0].index),false);
    assert.ok(act(s,'cue',s.cue));
    assert.equal(act(s,'cue',visible.length-1,turn),false);
  }
  assert.equal(s.view().phase,'play');
  assert.equal(s.view().field.some(p=>p.state),false);
  return visible;
}

function finish(s,points=[3,4,5,6,7]){
  for(const [turn,limit] of points.entries()) {
    assert.equal(s.turn,turn);
    const v=s.view();
    assert.equal(v.length,3+turn);
    assert.equal(v.phase,'ready');
    assert.equal(v.field.some(p=>p.state),false);
    assert.equal(v.trail,'');
    assert.ok(!('route' in v));
    assert.ok(!('rounds' in v));
    const route=watch(s);
    assert.equal(route.length,v.length);
    for(let step=0;step<route.length;step++){
      const index=route[step],right=step<limit;
      const before=s.score;
      assert.ok(act(s,'pass',right?index:(index+1)%v.field.length));
      assert.equal(s.score,before+Number(right));
      assert.equal(act(s,'pass',index,turn,step),false,'ignore stale touch');
      assert.equal(act(s,'watch'),false);
      if(!right)break;
    }
    assert.equal(s.view().phase,'review');
    assert.equal(s.view().complete,limit===v.length);
    assert.deepEqual(s.view().marks.map(m=>m.label),route.map(i=>String(v.field[i].num||v.field[i].role)));
    assert.ok(act(s,'next'));
    assert.equal(act(s,'next',0,turn),false);
  }
  assert.equal(s.view().screen,'result');
  assert.equal(s.score,points.reduce((a,b)=>a+b,0));
}

test('both public rosters deal the same 3→7 passes across the website and WeChat, including older teammates',()=>{
  const names=new Set();
  for(const pool of ['current','history'])for(let seed=1;seed<2147483646;seed+=15054797){
    const c={...opts,seed,pool};
    const web=new Session(pool==='history'?all:current,c);
    const phone=new Phone((pool==='history'?history:local).slice().reverse(),c);
    assert.deepEqual(layout(web),layout(phone));
    assert.equal(new Set(web.rounds.flatMap(r=>r.squad)).size,30);
    for(const [i,r] of web.rounds.entries()){
      assert.equal(r.squad.length,6);
      assert.equal(new Set(r.squad.map(p=>p.num||p.role)).size,6);
      r.squad.forEach(p=>names.add(p.name));
      assert.equal(r.route.length,3+i);
      assert.equal(new Set(r.route.slice(0,3)).size,3);
      for(const [j,n] of r.route.entries()){
        assert.ok(r.squad[n]);
        assert.notEqual(n,r.route[j-1]);
      }
    }
  }
  assert.equal(names.size,46);
  assert.ok(names.has('钱诚浩') && names.has('范小睿') && names.has('许俊秋'));
});

test('daily route changes at Beijing midnight and the old link keeps the original puzzle',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-22T15:59:59.999Z'));
  const a=new Session(all,{game:'passes',pool:'history',target:'23'});
  assert.equal(a.seed,20261222);
  assert.equal(a.target,null);
  assert.equal(a.view().daily,true);
  const packet=a.share();
  assert.equal(packet.query,'cup=arcade&game=passes&seed=20261222&pool=history');
  Date.now.mock.mockImplementation(()=>Date.parse('2026-12-22T16:00:00Z'));
  const b=new Phone(history,Object.fromEntries(new URLSearchParams(packet.query)));
  assert.equal(b.view().daily,false);
  assert.deepEqual(layout(a),layout(b));
  assert.ok(b.act('hub') && b.act('passes'));
  assert.equal(b.seed,20261223);
  assert.notDeepEqual(layout(a),layout(b));
  assert.ok(b.act('new'));
  assert.notEqual(b.seed,20261223);
  assert.ok(b.act('hub') && b.act('passes'));
  assert.equal(b.seed,20261223);
});

test('full game, handoff, missed touch, zero, ties and best scores share the exact same challenge',()=>{
  const entries=new Map(),writes=[];
  const store={get:k=>entries.get(k),set(k,v){writes.push(v);entries.set(k,String(v));}};
  const s=new Session(all,opts,store);
  const first=layout(s);
  assert.equal(s.view().target,'19/25 分');
  finish(s);
  assert.equal(s.view().verdict,'赢下挑战');
  assert.equal(s.view().longest,25);
  assert.equal(s.view().rate,100);
  assert.equal(s.view().best,'25/25 分');
  assert.equal(s.share().query,'cup=arcade&game=passes&seed=20261222&target=25&pool=history');
  assert.ok(s.act('restart'));
  assert.equal(s.target,19);
  finish(s,[3,4,5,6,1]);
  assert.equal(s.view().verdict,'平局');
  assert.equal(s.view().longest,19);
  assert.equal(s.view().rate,76);
  assert.ok(s.act('relay'));
  assert.equal(s.target,19);
  assert.deepEqual(layout(s),first);
  finish(s,[0,0,0,0,0]);
  assert.equal(s.view().verdict,'对手领先');
  assert.equal(s.share().query,'cup=arcade&game=passes&seed=20261222&target=0&pool=history');
  assert.deepEqual(writes,[25]);
  const p=new Phone(history,Object.fromEntries(new URLSearchParams(s.share().query)),store);
  assert.equal(p.view().best,'25/25 分');
  assert.equal(p.view().target,'0/25 分');
  assert.equal(p.act('practice'),false);
  assert.ok(p.act('new'));
  assert.equal(p.target,null);
  assert.notDeepEqual(layout(p),first);
  assert.equal(new Session(current,{game:'passes'},store).view().best,'');
});

test('invalid scores, unsupported rosters and private team images never create challenge parameters',()=>{
  for(const seed of [0,-1,'xy','01','123.4',2147483647,{},true,null]){
    const s=new Session(all,{...opts,seed});
    assert.equal(s.target,null);
    assert.doesNotMatch(s.share().query,/target/);
  }
  for(const target of ['01','26','3.5','1&edit=1',-2,999,{},true]){
    const s=new Session(all,{...opts,target});
    assert.equal(s.target,null);
    assert.doesNotMatch(s.share().query,/target/);
  }
  for(const count of [0,1,2,3,4,5,6,7]){
    const players=Array.from({length:count},(_,i)=>({num:i+1,name:'同名',home:'bad-home',away:'bad-away'}));
    const localGame=new Session(players,opts,{get(){throw Error('blocked');},set(){throw Error('full');}},'example');
    assert.equal(localGame.share(),null);
    if(count<2){assert.equal(localGame.screen,'hub');continue;}
    localGame.broken.add('bad-home');
    localGame.broken.add('bad-away');
    const v=localGame.view();
    assert.equal(v.field.length,Math.min(count,6));
    assert.ok(v.field.every(p=>p.src==='' && p.x>=16 && p.x<=84 && p.y>=25 && p.y<=75));
    assert.equal(new Set(v.field.map(p=>p.x+'-'+p.y)).size,v.field.length);
    finish(localGame);
    assert.equal(localGame.share(),null);
  }
});

test('interruptions and stale playback leave no partial score and no hint on the next attempt',()=>{
  const writes=[];
  const s=new Session(all,opts,{set:(k,v)=>writes.push(v)});
  assert.equal(act(s,'pass',0),false);
  assert.ok(act(s,'watch'));
  assert.equal(act(s,'next'),false);
  assert.ok(act(s,'cue',0));
  assert.ok(act(s,'pause'));
  assert.equal(s.view().phase,'ready');
  assert.equal(act(s,'cue',1),false);
  const route=watch(s);
  assert.deepEqual(watch(s),route);
  assert.equal(act(s,'pass',-1),false);
  assert.equal(act(s,'pass',NaN),false);
  assert.equal(act(s,'pass',route[0],-1),false);
  assert.ok(act(s,'pass',route[0]));
  assert.equal(act(s,'watch'),false);
  assert.equal(act(s,'pause'),false);
  assert.equal(s.score,1);
  assert.ok(s.act('restart'));
  assert.equal(s.score,0);
  assert.deepEqual(watch(s),route);
  assert.deepEqual(writes,[]);
});

test('mini player pauses on hide and ignores old cues, then shares a clean round, cover and report',async()=>{
  let page,id=0;
  const timers=new Map(),posters=[],previews=[];
  const poster={async render(data,kind){posters.push([data.mode,kind,data.score,data.total]);return kind+'.jpg';}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/arcade/arcade.js'),'utf8'),{
    Page:p=>{page=p;},
    require:key=>({'../../utils/penalty-poster':poster,'../../generated/arcade':{Session:Phone},
      '../../utils/cloud':{teams,archive,legends}})[key],
    setTimeout:(fn,ms)=>{assert.ok(ms>=680 && ms<=900);timers.set(++id,fn);return id;},
    clearTimeout:n=>timers.delete(n),
    wx:{createOffscreenCanvas(){},previewImage:p=>previews.push(p.current),getStorageSync(){},setStorageSync(){}}
  });
  page.setData=d=>Object.assign(page.data,d);
  const read=()=>page.data.v;
  const tap=(act,i,step=read().step)=>page.act({currentTarget:{dataset:{act,turn:read().turn,i,step}}});
  const advance=()=>{const [[i,cb]]=timers;timers.delete(i);cb();};
  page.onLoad({...opts,token:'unpublished',invite:'unpublished'});
  assert.equal(page.onShareTimeline().query,'cup=arcade&game=passes&seed=20261222&target=19&pool=history');
  tap('watch');
  const late=timers.get(id);
  page.onHide();
  assert.equal(timers.size,0);
  assert.equal(read().phase,'ready');
  tap('watch');
  assert.equal(timers.size,0);
  page.onShow();tap('watch');late();
  assert.equal(read().marks[0].state,'lit');
  assert.equal(timers.size,1);
  for(let turn=0;turn<5;turn++){
    if(turn)tap('watch');
    const path=[];
    while(read().phase==='watch'){
      path.push(read().field.find(p=>p.state==='lit').index);
      advance();
    }
    assert.equal(path.length,3+turn);
    for(let step=0;step<path.length;step++){
      tap('pass',path[step]);tap('pass',path[step],step);
      if(!turn && !step){
        page.onHide();page.onShow();
        assert.equal(read().score,1);
        assert.equal(read().phase,'play');
      }
    }
    assert.ok(read().complete);
    tap('next');
  }
  await Promise.resolve();
  const share=page.onShareAppMessage();
  assert.equal(share.path,'/pages/arcade/arcade?cup=arcade&game=passes&seed=20261222&target=25&pool=history');
  assert.equal(share.imageUrl,'cover.jpg');
  assert.equal(share.path.split('?')[1],page.onShareTimeline().query);
  await page.report();
  assert.deepEqual(posters,[['passes','cover',25,25],['passes','report',25,25]]);
  assert.deepEqual(previews,['report.jpg']);
  tap('relay');tap('watch');
  const last=timers.get(id);
  page.onUnload();last();
  assert.equal(timers.size,0);
  assert.equal(page.round,null);
});
