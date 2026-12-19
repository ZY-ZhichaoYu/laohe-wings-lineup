'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const game=require('../assets/penalty');
const {describe,drawCode}=require('../assets/challenge-poster');
const competition=require('../assets/competition');
const players=game.roster(competition,require('../data/players.json'));
const base='https://club.example/ball/';
const source=base+'?edit=1&invite=secret#not-public';
const pair=game.initial(players,'77-18-solo').pair;

test('the invitation and round-trip saves for both shooters use the same shots without any extra URL parameters',()=>{
  for(const shooter of [0,1])for(let total=2;total<=5;total++){
    const shots=[0,1,0,2,1].slice(0,total);
    const code=game.challengeCode(shots,shooter);
    const c=game.parseChallenge(code,'solo');
    for(const score of [null,...Array.from({length:total+1},(_,i)=>i)]){
      const url=game.shareLink(source,pair,'solo',code,true,score);
      assert.ok(!/secret|invite|edit|#/.test(url));
      const p=new URL(url).searchParams;
      assert.equal(p.get('saved'),score===null?null:String(score));
      assert.equal(game.parseSharedSaves(c,p.get('saved')),score);
      assert.equal(p.get('kit'),'red');
      assert.deepEqual(game.parseChallenge(p.get('play'),'solo').shots,shots);
      const card=describe({url,mode:'drill',score,total},base,players);
      assert.deepEqual(card.pair.map(p=>p.name),[pair[shooter].name,pair[1-shooter].name]);
      assert.equal(card.metric,score===null?total+' 球':score+' / '+total);
      assert.equal(card.intro.includes('挑战成功'),score!==null && score>=c.need);
    }
  }
});

test('empty, padded and out-of-range results never become a score, including on normal or flash links',()=>{
  const c=game.parseChallenge('k020','solo');
  const f=game.parseChallenge('f50','flash');
  for(const bad of [null,undefined,'',' ',false,{},[],['1'],'00','02','3','1.0',1.5,-1,3,'+1','0\n',NaN,Infinity]){
    assert.equal(game.parseSharedSaves(c,bad),null,String(bad));
    assert.ok(!new URL(game.shareLink(source,pair,'solo',c.code,false,bad)).searchParams.has('saved'));
  }
  assert.equal(game.parseSharedSaves(f,'0'),null);
  assert.equal(game.parseSharedSaves(null,0),null);
  assert.doesNotMatch(game.shareLink(source,pair,'flash',f.code,false,1),/saved=/);
  assert.doesNotMatch(game.shareLink(source,pair,'duo','',false,0),/saved=/);
  assert.match(game.challengeText(pair,f,true),/好友扑出 5 球/);
  assert.match(game.challengeText(pair,f),/我扑出 5 球/);
});

test('the same eight shots can be replayed, while changing the group always deals a new order',()=>{
  const prior=Array(8).fill(1);
  const fresh=game.flashGroup(prior,()=>0.5);
  assert.equal(fresh.length,game.flashRounds);
  assert.notDeepEqual(fresh,prior);
  assert.deepEqual(prior,Array(8).fill(1));
  assert.deepEqual(game.parseChallenge(game.challengeCode(fresh,1,0),'flash').shots,fresh);
});

test('only a canonical public same-page link matching the completed game is eligible for a QR poster',()=>{
  const choices=[
    {url:base+'?cup=arcade&game=faces&seed=77&target=0&pool=history',mode:'faces',pool:'history',score:0,total:8},
    {url:base+'?cup=arcade&game=memory&seed=42&target=6',mode:'pairs',pool:'current',score:6,total:6},
    {url:game.shareLink(base,pair,'solo','k0526',false,4),mode:'drill',score:4,total:5}
  ];
  for(const item of choices){
    const card=describe(item,base,players);
    assert.equal(card.score,item.score);
    const bad=[item.url+'#photo-invite=bad',item.url+'&token=x',item.url+'&saved=1',item.url+'&edit=1',
      item.url.replace('club.example','user:pass@club.example'),item.url.replace('club.example','elsewhere.example'),
      item.url.replace('/ball/','/teams.html'),item.url.replace('https:','http:')];
    for(const url of bad)assert.equal(describe({...item,url},base,players),null);
    for(const key of ['total','score'])assert.equal(describe({...item,[key]:item[key]+1},base,players),null);
  }
  for(const bad of ['0','-1','01','2147483647','1.0']){
    const item=choices[0];
    assert.equal(describe({...item,url:item.url.replace('seed=77','seed='+bad)},base,players),null);
  }
  assert.equal(describe({...choices[0],pool:'current'},base,players),null);
  assert.equal(describe({...choices[1],mode:'faces'},base,players),null);
  assert.equal(describe({...choices[2],score:'4'},base,players),null);
  assert.equal(drawCode(null,'',0,0,400),false);
});

test('QR export paints whole cells and at least four quiet modules on every side at both poster sizes',t=>{
  const saved={document:global.document,QRCode:global.QRCode};
  t.after(()=>{ for(const [k,v] of Object.entries(saved)){if(v===undefined)delete global[k];else global[k]=v;} });
  global.document={createElement:()=>({})};
  for(const n of [33,37,41,45,49,53,57]){
    global.QRCode=class {
      static CorrectLevel={M:0};
      constructor(){this._oQRCode={getModuleCount:()=>n,isDark:(r,c)=>r===c};}
    };
    for(const size of [360,396]){
      const boxes=[];
      assert.ok(drawCode({fillRect:(...q)=>boxes.push(q)},base,624,1032,size));
      const [bg,first]=boxes,last=boxes.at(-1);
      assert.deepEqual(bg,[624,1032,size,size]);
      assert.equal(boxes.length,n+1);
      assert.ok(boxes.flat().every(Number.isInteger));
      for(let i=0;i<=1;i++){
        const cell=first[i+2];
        assert.ok(first[i]-bg[i]>=4*cell);
        assert.ok(bg[i]+size-last[i]-cell>=4*cell);
      }
    }
  }
});
