'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {teams} = require('../miniprogram/generated/roster');
const script = fs.readFileSync(require.resolve('../miniprogram/utils/penalty-poster'),'utf8');
const players = teams['wings-8'].starters.concat(teams['wings-8'].bench);
const player = n => players.find(p=>p.num===n);
function example() {
  return {
    pair:[{...player(18),cover:player(18).home,badge:'天乐白了 2 度',light:2},
      {...player(77),badge:'wangchangqiang',light:0}],
    score:[3,1],mode:'solo',complete:true,title:'弹无虚发',subtitle:'张天乐获胜',
    changes:['张天乐 · 1° → 2°','第 1 球升档 · wangchangqiang → 强哥','输球降一档 · 强哥 → wangchangqiang'],
    draft:'private',avatar:'https://private.invalid',token:'private'
  };
}

// No device, external connection, photo-album API or real filesystem writes.
function device(scenario='') {
  const log = {labels:[],dimensions:[],images:[],drawn:[],glow:0,written:[],removed:[],exports:[]};
  const ctx = {
    createLinearGradient:()=>({addColorStop(){}}),
    createRadialGradient:()=>{log.glow++;return {addColorStop(){}};},
    fillRect(){},save(){},translate(){},rotate(){},restore(){},beginPath(){},arc(){},stroke(){},
    drawImage:img=>log.drawn.push(img.path),
    measureText:s=>({width:Array.from(s).length*40}),
    fillText:(s,x,y,max)=>log.labels.push({s,x,y,max})
  };
  const canvas = {
    createImage() {
      return {width:240,height:320,set src(src) {
        log.images.push(src);
        this.path=src;
        if (scenario==='stall') return;
        queueMicrotask(()=>scenario==='broken' ? this.onerror() : this.onload());
      }};
    },
    getContext:type=>type==='2d' ? ctx : null,
    toDataURL:()=>scenario==='empty' ? 'data:,' :
      scenario==='png' ? 'data:image/png;base64,iVBORw0KGgo=' : 'data:image/jpeg;base64,/9j/2Q=='
  };
  const wx = {
    createOffscreenCanvas(opts) { log.dimensions.push([opts.type,opts.width,opts.height]);return canvas; },
    canvasToTempFilePath(opts) {
      log.exports.push([opts.canvas===canvas,opts.destWidth,opts.destHeight,opts.fileType]);
      if (scenario==='network') return opts.success({tempFilePath:'https://private.invalid/remote.jpg'});
      if (scenario) return opts.fail();
      opts.success({tempFilePath:'wxfile://tmp_score.jpg'});
    }
  };
  if (['fallback','fail','empty','png'].includes(scenario)) {
    wx.env={USER_DATA_PATH:'wxfile://usr'};
    wx.getFileSystemManager = () => ({
      writeFileSync:(path,data,encoding)=>log.written.push([path,data,encoding]),
      unlinkSync:path=>log.removed.push(path)
    });
    wx.compressImage=opts=>scenario==='fail' ? opts.fail() : opts.success({tempFilePath:'http://tmp/score.jpg'});
  }
  const mod = {exports:{}};
  vm.runInNewContext(script,{module:mod,wx,clearTimeout,setTimeout:(fn,ms)=>setTimeout(fn,scenario==='stall'?5:ms)});
  return {render:mod.exports.render,log,labels:()=>log.labels.map(v=>v.s)};
}

test('share cover draws two chosen packaged cards and score at 5:4; report includes the final title changes at 3:4',async()=>{
  const model = example();
  for (const [format,height] of [['cover',768],['report',1280]]) {
    const {render,log,labels} = device();
    assert.equal(await render(model,format),'wxfile://tmp_score.jpg');
    assert.deepEqual(log.dimensions,[['2d',960,height]]);
    assert.deepEqual(log.images,[player(18).home,player(77).cover]);
    assert.deepEqual(log.drawn,log.images);
    assert.deepEqual(log.exports,[[true,960,height,'jpg']]);
    assert.equal(log.glow,1);
    const printed = labels();
    for(const expected of ['张天乐','汪昌强','wangchangqiang','3 : 1',model.title,model.subtitle]) assert.ok(printed.includes(expected));
    for(const change of model.changes) assert.equal(printed.includes(change),format==='report');
    assert.doesNotMatch(printed.join(''),/private/);
    assert.ok(log.labels.every(l=>l.x>0 && l.x<960 && l.y>0 && l.y<height));
    assert.equal(log.written.length,0);
  }
});

test('two generations of 14 and a numberless manager keep distinct cards on penalty covers and reports',async()=>{
  const legacy=teams['legacy-11'];
  const old14=legacy.starters.concat(legacy.bench).find(p=>p.name==='钱诚浩');
  const manager={...legacy.staff.find(p=>p.role==='领队'),team:'legacy-11',historyCode:'hm',num:'领'};
  const first={...old14,team:'legacy-11',historyCode:'h14',badge:'队史 · 14 号'};
  const model={mode:'duo',score:[2,0],complete:true};
  for(const side of [player(14),manager]){
    for(const format of ['cover','report']){
      const {render,log,labels}=device();
      const pair=[first,{...side,cover:side.home}];
      await render({...model,pair},format);
      assert.deepEqual(log.drawn,[old14.cover,side.home]);
      assert.ok(labels().includes('钱诚浩') && labels().includes(side.name));
      assert.ok(labels().includes('队史 · 14 号'));
      assert.ok(labels().includes(side===manager?'领队':'14 号'));
      assert.doesNotMatch(labels().join(''),/领 号|undefined/);
    }
  }
  const {render,log}=device();
  for(const patch of [{num:14},{num:'领队'},{historyCode:'h14'},{team:'wings-8'},{num:'领',historyCode:undefined}]){
    await assert.rejects(render({...model,pair:[first,{...manager,...patch}]},'report'));
  }
  assert.equal(log.dimensions.length,0);
});

test('challenge previews hide stale scores; complete drills show saves over total, never a fabricated opponent score',async()=>{
  for (const mode of ['solo','duo','flash','drill']) {
    const {render,labels} = device();
    const m = {...example(),mode,complete:false};
    await render(m,'report');
    assert.ok(labels().includes('VS'));
    assert.ok(!labels().includes('3 : 1'));
    assert.ok(m.changes.every(s=>!labels().includes(s)));
    const saved = device();
    const game = {...example(),mode,score:[3,8],title:'',subtitle:'',changes:[]};
    const pending = saved.render(game,'cover');
    game.pair[1].badge='stale';
    game.pair[1].cover='https://private.invalid/changed';
    game.score[1]=7;
    await pending;
    assert.ok(saved.labels().includes(['solo','duo'].includes(mode)?'3 : 8':'3 / 8'));
    assert.doesNotMatch(saved.labels().join(''),/stale/);
  }
});

test('quiz and matching covers show scope, scores and no guessed names or question answers',async()=>{
  const covers=[player(77).cover,player(77).home];
  for(const [mode,score,total,label,result] of [
    ['faces',0,8,'看脸猜队友','0 / 8'],['faces',8,8,'看脸猜队友','8 / 8'],
    ['memory',6,6,'阵容翻牌','6 步'],['memory',13,6,'阵容翻牌','13 步']
  ]){
    for(const format of ['cover','report']){
      const {render,labels,log}=device();
      const model={mode,score,total,history:true,longest:Math.min(score,total),covers,changes:['private'],guess:'private'};
      await render(model,format);
      assert.ok(labels().includes(result) && labels().includes(label));
      assert.ok(labels().includes('历届阵容 · 好友挑战'));
      assert.equal(labels().some(t=>t.includes('最长连')),format==='report');
      assert.doesNotMatch(labels().join(''),/private|汪昌强|张天乐|点球/);
      assert.deepEqual(log.drawn,covers);
      assert.deepEqual(log.dimensions,[['2d',960,format==='cover'?768:1280]]);
    }
  }
  const {render,log}=device();
  for(const patch of [{total:7},{score:9},{score:-1},{score:0,longest:1},{mode:'memory',total:6,score:5},
    {covers:['cloud://x',covers[0]]},{covers:[covers[0],'/generated/cards/../../abc.webp']}]){
    await assert.rejects(render({mode:'faces',score:3,total:8,longest:1,covers,...patch},'cover'));
  }
  assert.equal(log.dimensions.length,0);
});

test('rejects cloud, remote, malformed and traversal images before even creating a canvas',async()=>{
  const {render,log} = device();
  const image = player(77).cover;
  for (const bad of ['https://private.invalid'+image,'cloud://files/77','data:image/jpeg;base64,da','wxfile://avatar',
    image+'?token=private',image+'#invite',image.replace('cards','cards/..'),image.replace('cards','photos'),'',null]) {
    const m = example();
    m.pair[1].cover=bad;
    await assert.rejects(render(m,'report'));
  }
  for (const patch of [{mode:'constructor'},{score:[2,-1]},{mode:'drill',score:[4,3]},{pair:[]}]) {
    await assert.rejects(render({...example(),...patch},'cover'));
  }
  await assert.rejects(render(example(),'public'));
  assert.equal(log.dimensions.length,0);
  const m = {...example(),title:'https://private.invalid',subtitle:'cloud://private',changes:['#photo-invite=private']};
  await render(m,'report');
  assert.doesNotMatch(JSON.stringify(log),/private/);
});

test('image errors, stalled decodes and invalid native paths reject for the page fallback',async()=>{
  for (const scenario of ['broken','stall','network','empty']) {
    const {render,log} = device(scenario);
    await assert.rejects(render(example(),'report'));
    assert.equal(log.written.length,0);
  }
  assert.ok(Buffer.byteLength(script)<=11*1024);
});

test('a long shootout retains each promotion, capped goals, loss and final names on the report',async()=>{
  const game=require('../assets/penalty');
  const m=example();
  const changes=game.progression(m.pair[1],{rank:0},6,true).events;
  const summary=[m.changes[0],...changes,'张天乐获胜'];
  const {render,labels}=device();
  await render({...m,score:[7,6],changes:summary},'report');
  assert.equal(summary.length,9);
  assert.deepEqual(labels().slice(-summary.length),summary);
});

test('offscreen compatibility export returns a temporary path and removes its own scratch image even on failure',async()=>{
  for(const which of ['fallback','png','fail']) {
    const {render,log} = device(which);
    const result = await Promise.allSettled(['cover','report'].map(format=>render(example(),format)));
    assert.ok(result.every(r=>which==='fail'?r.status==='rejected':r.value==='http://tmp/score.jpg'));
    const paths = log.written.map(entry=>entry[0]);
    assert.equal(new Set(paths).size,2);
    assert.ok(paths.every(p=>/^wxfile:\/\/usr\/lh-match-\d+-\d+\.(jpg|png)$/.test(p)));
    assert.ok(log.written.every(([,data,encoding])=>data===(which==='png'?'iVBORw0KGgo=':'/9j/2Q==') && encoding==='base64'));
    assert.deepEqual(log.removed,paths);
  }
});
