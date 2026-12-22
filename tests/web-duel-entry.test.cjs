'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const game=require('../assets/penalty');
const competition=require('../assets/competition');
const master=require('../data/players.json');
const {cupCatalogue,cupPitchCard,cupPublicLink}=require('../assets/cup');
const base='https://example.test/lineup/';
const old='legacy-11';
const roster=team=>competition.buildPlayerData(team,master);
const cards=cupCatalogue(competition,master,old,roster(old));
const players=game.allPlayers(competition,master);
const source=file=>fs.readFileSync(require.resolve('../assets/'+file+'.js'),'utf8');
const cup=new vm.Script(source('app-ui')+'\n'+source('cup')+'\nsetupCup()');
const penalty=new vm.Script(source('penalty-ui'));
const drawSource=source('lineup');
const draw=new vm.Script(drawSource.slice(drawSource.indexOf('function renderDrawCard('),drawSource.indexOf('function drawRandomPlayer(')));

// The game, gallery, draw renderer, listener registration and URL changes run
// unmodified. Only browser primitives and image loading are replaced.
function web(link,team=old,{cold=false,denyHistory=false}={}){
  const location=new URL(link,base);
  const nodes=new Map(),ready=new Set();
  class Element{
    constructor(){this.dataset={};this.events={};this.firstElementChild={};this.lastElementChild={};}
    addEventListener(k,f){this.events[k]=f;}
    showModal(){this.open=true;}
    close(){this.open=false;this.events.close();}
    querySelector(key){return get(key);}
    setAttribute(k,v){this[k]=v;}
    before(el){this.previous=el;}
    replaceChildren(){this.innerHTML='';}
    focus(){} append(){} prepend(){}
  }
  const get=k=>{
    if(!nodes.has(k))nodes.set(k,new Element());
    return nodes.get(k);
  };
  const document={readyState:cold?'loading':'complete',getElementById:get,querySelectorAll:()=>[],
    createElement:()=>new Element(),addEventListener:(k,f)=>{if(k==='DOMContentLoaded')ready.add(f);},
    removeEventListener:(k,f)=>ready.delete(f)};
  const history={replaceState(state,t,url){if(denyHistory)throw Error('no history');location.href=url;}};
  const window={LaoheCompetition:competition,LaohePenalty:game,LAOHE_PLAYER_DATA:master};
  const squad=roster(team);
  const ctx=vm.createContext({URL,URLSearchParams,location,history,window,document,Image:Element,
    LaoheCompetition:competition,ACTIVE_PROFILE:competition.profiles[team],PLAYER_COUNT:squad.starters.length,
    SQUAD_DATA:squad,ALUMNI_DATA:squad.alumni,LEGENDS_DATA:squad.legends,COACH_DATA:squad.coach,
    MANAGER_DATA:squad.manager,poster:get('poster'),canEdit:()=>false,memberPhotoRequested:false,
    currentKit:'home',drawCard:get('draw-card'),currentDrawnPlayer:null,getCardIntro:()=>'',
    getCurrentAvatar:()=>'',getLegendAvatar:()=>'',getStaffAvatar:()=>'',SVG_AVATAR:'',
    resolveImageSource:s=>s,getDefaultPlayerAvatar:()=>'',safeFileName:s=>s,escapeHtml:s=>s,
    localStorage:{getItem:()=>null},clearTimeout(){},cancelAnimationFrame(){}});
  cup.runInContext(ctx);
  draw.runInContext(ctx);
  function load(){
    penalty.runInContext(ctx);
    document.readyState='complete';
    ready.forEach(fn=>fn());
  }
  if(!cold)load();
  return {ctx,location,get,load,view:()=>vm.runInContext('openRequestedCupView()',ctx),
    button:()=>get('.cup-links').previous};
}

test('154 public card links open the correct shooter and kit, then return to the same card',()=>{
  const sites=new Map();
  for(const card of cards)for(const kit of ['red','blue']){
    if(!sites.has(card.team))sites.set(card.team,web(base,card.team));
    const {get,view,button,location}=sites.get(card.team);
    const url=cupPublicLink(base,card.team,kit,card.key);
    location.href=url;
    view();
    assert.equal(button().hidden,false,card.key);
    button().onclick();
    const code=location.searchParams.get('card');
    const {pair,mode}=game.initial(players,code);
    assert.equal(mode,'solo');
    assert.equal(code,game.matchCode(pair,mode));
    assert.equal(pair[0].name,card.name);
    assert.equal(location.searchParams.get('kit'),kit==='red'?'red':null);
    assert.ok(get('pk-main').innerHTML.includes(kit==='red'?pair[0].home:pair[0].src));
    assert.equal(get('pk').dataset.screen,'home');
    assert.equal(get('cup-dialog').open,true);
    if(card.name==='钱诚浩')assert.equal(code,'h14-14-solo');
    if(card.name==='范小睿')assert.equal(code,'14-h14-solo');
    if(card.name==='许俊秋')assert.equal(code,'hm-77-solo');
    get('pk').close();
    assert.equal(location.href,url);
    assert.equal(get('cup-dialog').open,true);
  }
  assert.equal(cards.length,77);
});

test('pitch, bench, staff and legends use exact card identity even without ids or on a reused number',()=>{
  const {get,button,location,ctx}=web('?team='+old);
  for(const [kind,list] of [['player',ctx.SQUAD_DATA.starters],['player',ctx.SQUAD_DATA.bench],
    ['legend',ctx.LEGENDS_DATA],['coach',[ctx.COACH_DATA]],['manager',[ctx.MANAGER_DATA]]]){
    for(const [i,person] of list.entries()){
      const selected=cupPitchCard(cards,old,kind,person);
      assert.equal(selected.name,person.name);
      assert.equal(selected.num,String(person.num));
      const selector=kind==='player'?(list===ctx.SQUAD_DATA.starters?'.player-card':'.bench-item'):
        kind==='legend'?'.legend-item':'.staff-item';
      const card={matches:s=>s===selector,dataset:{starterIndex:i,benchIndex:i,swapValue:kind==='coach'?'coach:0':''},
        querySelector:()=>({dataset:{legendIndex:i}})};
      get('poster').events.click({type:'click',target:{closest:()=>card}});
      assert.match(get('cup-body').innerHTML,new RegExp('<h3>'+person.name+'</h3>'));
      assert.equal(button().hidden,false);
      button().onclick();
      assert.equal(game.initial(players,location.searchParams.get('card')).pair[0].name,person.name);
      get('pk').close();
    }
  }
  assert.equal(cupPitchCard(cards,old,'player',{name:'范小睿',num:14}),null);
  ctx.SQUAD_DATA.bench.find(p=>Number(p.num)===14).name='范小睿';
  const index=ctx.SQUAD_DATA.bench.findIndex(p=>Number(p.num)===14);
  const card={matches:s=>s==='.bench-item',dataset:{benchIndex:index}};
  get('poster').events.click({type:'click',target:{closest:()=>card}});
  assert.equal(button().hidden,true);
  assert.equal(button().onclick,null);
});

test('a late game script activates the original memory, including the selected photograph',()=>{
  const url=base+'?team=legacy-11&cup=memory&card=alumnus-qian-chenghao&photo=1';
  const {get,button,view,location,load}=web(url,old,{cold:true});
  view();
  assert.equal(button().hidden,true);
  load();
  assert.equal(button().hidden,false);
  button().onclick();
  assert.equal(location.searchParams.get('card'),'h14-14-solo');
  assert.equal(location.searchParams.get('kit'),null);
  assert.equal(location.searchParams.has('photo'),false);
  get('pk').close();
  assert.equal(location.href,url);
});

test('a current coach or manager opens a shareable portrait first without changing the album count',()=>{
  for(const team of game.teams){
    const {get,button,ctx,location}=web(base,team);
    const selected=ctx.MANAGER_DATA;
    const card={matches:s=>s==='.staff-item',dataset:{}};
    const event={type:'keydown',key:'Enter',preventDefault(){},target:{closest:()=>card}};
    get('poster').events.keydown(event);
    assert.equal(get('cup-dialog').open,true);
    assert.ok(get('cup-body').innerHTML.includes(selected.name));
    assert.ok(get('cup-body').innerHTML.includes(selected.role));
    assert.ok(!get('pk').open);
    button().onclick();
    assert.equal(game.initial(players,location.searchParams.get('card')).pair[0].name,selected.name);
    get('pk').close();
    assert.equal(cupCatalogue(competition,master,team,ctx.SQUAD_DATA).length,77);
    const staff=cupCatalogue(competition,master,team,ctx.SQUAD_DATA,true)
      .find(p=>p.team===team && p.kind==='manager');
    const shared=web(cupPublicLink(base,team,'blue',staff.key),team);
    shared.view();
    assert.ok(shared.get('cup-body').innerHTML.includes(selected.name));
    shared.button().onclick();
    assert.equal(shared.location.searchParams.has('kit'),false);
    selected.name='代理教练';
    get('poster').events.keydown(event);
    assert.ok(get('cup-body').innerHTML.includes(selected.name));
    assert.equal(button().hidden,true);
    ctx.canEdit=()=>true;
    get('cup-dialog').close();
    get('poster').events.keydown(event);
    assert.equal(get('cup-dialog').open,false);
  }
});

test('drawing again, including before the script is ready, never reuses a previous shooter or opponent',()=>{
  const {get,ctx,load,location}=web(base,old,{cold:true});
  const button=get('draw-duel-btn');
  const drawCard=(name,num)=>ctx.renderDrawCard({name,num,cardType:'player'});
  drawCard('钱诚浩',14);
  drawCard('吴优',90);
  load();
  assert.equal(button.textContent,'用 1 号罚球');
  button.onclick();
  assert.equal(location.searchParams.get('card'),'1-77-solo');
  get('pk').close();
  drawCard('范小睿',14);
  assert.equal(button.hidden,true);
  assert.equal(button.onclick,null);
  for(const team of Object.keys(competition.profiles)){
    const site=web(base,team);
    site.ctx.renderDrawCard({...site.ctx.MANAGER_DATA,cardType:'staff'});
    site.get('draw-duel-btn').onclick();
    assert.equal(game.initial(players,site.location.searchParams.get('card')).pair[0].name,site.ctx.MANAGER_DATA.name);
  }
});

test('a previous friend result never leaks into the next card and a private invitation exposes no entry',()=>{
  const play=game.challengeCode([0,2,1],0);
  const {get,ctx,location}=web('?team=wings-8&cup=penalty&card=18-77-solo&play='+play+'&saved=1&kit=red');
  assert.equal(get('pk').dataset.screen,'invite');
  get('pk').close();
  ctx.currentKit='away';
  ctx.renderDrawCard({name:'钱诚浩',num:14,cardType:'player'});
  get('draw-duel-btn').onclick();
  assert.equal(get('pk').dataset.screen,'home');
  assert.deepEqual([...location.searchParams.keys()],['team','cup','card']);
  assert.equal(location.searchParams.get('card'),'h14-14-solo');
  const privateSite=web('?open=member-photo#photo-invite=hidden');
  privateSite.ctx.renderDrawCard({name:'钱诚浩',num:14,cardType:'player'});
  assert.equal(privateSite.get('draw-duel-btn').hidden,true);
  const restricted=web('?team=legacy-11',old,{denyHistory:true});
  restricted.ctx.renderDrawCard({name:'钱诚浩',num:14,cardType:'player'});
  restricted.get('draw-duel-btn').onclick();
  assert.match(restricted.get('pk-main').innerHTML,/钱诚浩/);
  assert.equal(restricted.location.search,'?team=legacy-11');
});
