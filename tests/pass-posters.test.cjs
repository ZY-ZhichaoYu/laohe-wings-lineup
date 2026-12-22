'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const game = require('../assets/penalty');
const competition = require('../assets/competition');
const data = require('../data/players.json');
const {describe} = require('../assets/challenge-poster');
const {teams} = require('../miniprogram/generated/roster');
const [blue,red] = teams['wings-8'].starters;
const base = 'https://zy-zhichaoyu.github.io/laohe-wings-lineup/';
const source = base+'?invite=private#photo-invite=private';
const script = path => fs.readFileSync(require.resolve(path),'utf8');
const mini = script('../miniprogram/utils/penalty-poster');
const web = script('../assets/challenge-poster');
const hidden = {title:'private',avatar:'https://private.invalid',changes:['private'],route:['private'],best:'private'};

test('an evergreen relay invitation allows only the public daily route with no player, score or fixed seed',()=>{
  for(const pool of ['history','current']){
    const url=base+'?cup=arcade&game=passes'+(pool==='history'?'&pool=history':'');
    const invite={url,mode:'passes',pool,total:25,score:null,daily:true,...hidden};
    const card=describe(invite,source);
    assert.equal(card.metric,'每日一局');
    assert.equal(card.history,pool==='history');
    assert.equal(card.score,null);
    assert.doesNotMatch(JSON.stringify(card),/private/);
    for(const d of [{score:0},{daily:false},{mode:'faces'},{total:5},{pool:'secret'},
      {url:url+'&seed=190'},{url:url+'&target=0'},{url:url+'#secret'},{url:url+'&photo=private'}]){
      assert.equal(describe({...invite,...d},source),null);
    }
  }
});

function result(score=19,pool='history',seed=20261222) {
  const url=base+'?cup=arcade&game=passes&seed='+seed+'&target='+score+(pool==='history'?'&pool=history':'');
  return {mode:'passes',total:25,score,pool,url,...hidden};
}
test('relay posters accept exactly the completed public round, including zero, perfect and seed boundaries',()=>{
  for(const pool of ['current','history'])for(const seed of [1,20261222,2147483646])for(let score=0;score<=25;score++){
    const card=describe(result(score,pool,seed),source);
    assert.equal(card.heading,'传球接力');
    assert.equal(card.metric,score+' / 25');
    assert.equal(card.intro,'看一遍，按顺序点队友');
    assert.equal(card.history,pool==='history');
    assert.equal(card.seed,seed);
    assert.doesNotMatch(JSON.stringify(card),/private|route|avatar/);
  }
  const model=result(), u=model.url;
  for(const url of [u+'&token=private',u+'#x',u+'&seed=1',u.replace('passes','faces'),u.replace('target=19','target=019'),
    u.replace('target=19','target=17'),u.replace('target=19&',''),u.replace('https:','http:'),
    u.replace('github.io','example.com'),u.replace('lineup/','lineup/teams.html'),u.replace('history','current'),
    result(19,'current').url+'&pool=current',...['0','01','-1','1.0','2147483647'].map(n=>result(19,'history',n).url)]){
    assert.equal(describe({...model,url},source),null,url);
  }
  for(const patch of [{mode:'faces'},{pool:'current'},{pool:'private'},{total:24},{total:'25'},
    ...[-1,26,2.5,NaN,Infinity,null,'19'].map(score=>result(score))]){
    assert.equal(describe({...model,...patch},source),null);
  }
});

// Offline canvases record the exported labels, card assets and score strip.
function canvasLog(){
  const images=[],labels=[],rects=[];
  const noop=()=>{};
  const g={
    createLinearGradient:()=>({addColorStop:noop}),measureText:s=>({width:s.length*36}),
    fillText:(text,x,y)=>labels.push({text,x,y}),drawImage:img=>{if(img.src)images.push(img.src);},
    fillRect:(x,y,w,h)=>rects.push({x,y,w,h,color:g.fillStyle}),
    save:noop,restore:noop,translate:noop,transform:noop,rotate:noop,stroke:noop,fill:noop,
    beginPath:noop,arc:noop,moveTo:noop,lineTo:noop
  };
  class Image {
    constructor(){this.width=240;this.height=320;}
    set src(path){this.path=path;if(this.onload)queueMicrotask(()=>this.onload());}
    get src(){return this.path;}
    async decode(){}
  }
  const canvas={getContext:()=>g,createImage:()=>new Image(),toDataURL:()=> 'data:image/png;base64,QQ=='};
  return {canvas,images,labels,rects,Image};
}
function checkBoard(log,score,w,h,cell){
  const texts=log.labels.map(v=>v.text);
  for(const s of ['传球接力','看一遍，按顺序点队友','触球得分',score+' / 25'])assert.ok(texts.includes(s));
  assert.ok(log.labels.every(t=>t.x>0 && t.x<w && t.y>0 && t.y<h));
  assert.doesNotMatch(JSON.stringify([texts,log.images]),/private|扑救|点球|答对题数/);
  const ticks=log.rects.filter(r=>r.w===cell && r.h===(cell===6?12:24));
  assert.equal(ticks.length,25);
  assert.equal(ticks.filter(r=>r.color==='#ccff88').length,score);
  return texts;
}

test('web relay renders only independent public cards and the canonical QR, with a 25-touch tally',async()=>{
  for(const [score,pool] of [[0,'current'],[19,'history'],[25,'history']]){
    const model=result(score,pool);
    const log=canvasLog(),qr=[],img={},link={},close={focus(){}};
    const root={isConnected:true,replaceChildren(node){this.node=node;node.isConnected=true;}};
    const document={createElement:tag=>tag==='canvas'?log.canvas:{
      setAttribute(){},scrollIntoView(){},querySelector:key=>({img,a:link,button:close})[key]
    }};
    class QRCode {
      static CorrectLevel={Q:3};
      constructor(node,opts){
        qr.push([opts.text,opts.correctLevel]);
        this._oQRCode={getModuleCount:()=>49,isDark:()=>false};
      }
    }
    const window={LaohePenalty:game,LaoheCompetition:competition,LAOHE_PLAYER_DATA:data,LaohePitch:{backdrop:()=>({})}};
    vm.runInNewContext(web,{window,location:new URL(source),document,navigator:{},URL,QRCode,Image:log.Image,setTimeout,clearTimeout});
    await window.LaoheChallengePoster.open({...model,root});
    assert.equal(root.node.className,'challenge-print');
    assert.deepEqual(qr,[[model.url,3]]);
    assert.deepEqual([log.canvas.width,log.canvas.height],[1080,1440]);
    assert.equal(link.download,'老和山足球-传球接力 · '+score+'-25.png');
    assert.ok(img.alt.includes('看一遍，按顺序点队友'));
    const roster=pool==='history'?data.alumni.map(p=>({src:p.avatarAway,home:p.avatarHome})):game.roster(competition,data);
    assert.deepEqual(log.images,[roster[20261222%roster.length].src,roster[20261223%roster.length].home]);
    checkBoard(log,score,1080,1440,24);
  }
});

function device(){
  const log=canvasLog(),mod={},exports=[];
  const wx={
    createOffscreenCanvas:opts=>{log.opts=opts;return log.canvas;},
    canvasToTempFilePath:opts=>{
      exports.push([opts.canvas===log.canvas,opts.destWidth,opts.destHeight,opts.fileType]);
      opts.success({tempFilePath:'wxfile://tmp/report.jpg'});
    }
  };
  vm.runInNewContext(mini,{wx,module:mod,setTimeout,clearTimeout});
  return {...mod.exports,log,exports};
}
test('WeChat relay cover and report freeze the same score, and reserve streaks for the report',async()=>{
  for(const [format,h] of [['cover',768],['report',1280]])for(const score of [0,19,25])for(const history of [false,true]){
    const {log,render,exports}=device();
    const longest=score===19?6:score;
    const model={...result(score),history,longest,covers:[blue.cover,red.home]};
    const pending=render(model,format);
    model.score=12;model.covers[0]='wxfile://private';
    assert.equal(await pending,'wxfile://tmp/report.jpg');
    assert.deepEqual(exports,[[true,960,h,'jpg']]);
    assert.deepEqual(log.images,[blue.cover,red.home]);
    const labels=checkBoard(log,score,960,h,6);
    assert.ok(labels.includes((history?'历届':'本届')+'阵容 · 好友挑战'));
    assert.equal(labels.includes('最长连续正确触球 '+longest+' 次'),format==='report');
    assert.equal(labels.includes('5 轮各记 3、4、5、6、7 次触球'),format==='report');
  }
});
test('WeChat rejects invalid scores, streaks and non-packaged relay covers before decoding',async()=>{
  const {log,render}=device();
  const model={...result(),history:true,longest:6,covers:[blue.cover,red.home]};
  for(const patch of [{score:-1},{score:26},{score:8.2},{score:'19'},{total:24},{total:'25'},
    {longest:20},{longest:-1},{longest:1.1},{longest:NaN},{covers:[]},{covers:['wxfile://avatar',red.home]},
    {covers:[blue.cover,red.home+'?photo=private']},{covers:[blue.cover,'https://private.invalid/photo.webp']}]){
    await assert.rejects(render({...model,...patch},'report'));
  }
  assert.equal(log.opts,undefined);
});
