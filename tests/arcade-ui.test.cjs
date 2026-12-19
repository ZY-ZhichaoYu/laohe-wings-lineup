'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../assets/arcade-ui.js'),'utf8');
const league = {
  LaoheArcade:require('../assets/arcade'),LaohePenalty:require('../assets/penalty'),
  LaoheCompetition:require('../assets/competition'),LAOHE_PLAYER_DATA:require('../data/players.json')
};
const base='https://example.test/lineup/';
const quiz='?cup=arcade&game=faces&seed=77&target=';

// Exercise the actual dialog event handlers without a clipboard, a browser, or an account.
function web(path,{navigator={},studio=false,poster=true,denyHistory=false}={}) {
  const location = new URL(path,base);
  const events={},posters=[],timers=[];
  const message={appendChild(node){this.field=node;},scrollIntoView(){}};
  const root={};
  const body={
    scrollTop:0,replaceChildren(){this.innerHTML='';},
    contains:n=>n===message || n===root || n.tagName==='IMG',
    querySelector(q){
      if(!this.innerHTML.includes(q.slice(1))) return null;
      return q==='.ac-message' ? message : q==='.ac-poster-root' ? root : null;
    }
  };
  const dialog={
    setAttribute(){},dataset:{},classList:{toggle(){}},
    addEventListener:(k,fn)=>{events[k]=fn;},
    querySelector:q=>q==='.ac-body' ? body : {},
    showModal(){this.open=true;},close(){this.open=false;events.close();}
  };
  const document={
    body:{appendChild(){}},addEventListener(){},getElementById(){return null;},
    createElement:tag=>tag==='dialog' ? dialog : {
      style:{},scrollHeight:100,setAttribute(){},select(){},setSelectionRange(a,b){this.selection=[a,b];}
    }
  };
  const history={replaceState(state,title,url){
    if(denyHistory)throw Error('webview restriction');
    location.href=url;
  }};
  const window={...league};
  if(studio)window.TeamStudio={current:()=>({id:'local',name:'私人队伍',players:[{num:1,name:'甲'},{num:2,name:'乙'}]})};
  if(poster)window.LaoheChallengePoster={open:p=>posters.push({...p})};
  vm.runInNewContext(source,{URL,location,history,document,window,navigator,clearTimeout(){},setTimeout:f=>timers.push(f)});
  const click=(ac,i,turn)=>{
    assert.ok(body.innerHTML.includes('data-ac="'+ac+'"') || ['close','hub'].includes(ac));
    events.click({target:{closest:()=>({dataset:{ac,i,turn}})}});
  };
  const play=(letters='AADDAABB')=>Array.from(letters).forEach((letter,n)=>{
    click('answer','ABCD'.indexOf(letter),n);
    click('next',null,n);
  });
  return {window,location,body,root,posters,message,click,play,timers,events};
}

test('address bar, manual copy and lazy poster all use the new challenge score, replay restores the old one',()=>{
  const {location,body,click,play,posters,message,root}=web(quiz+'7&draft=hidden#unlisted');
  assert.equal(location.href,base+quiz+'7');
  assert.doesNotMatch(body.innerHTML,/data-ac="poster"/);
  play();
  assert.equal(location.href,base+quiz+'6');
  assert.equal(posters.length,0);
  click('share');
  const field=message.field;
  assert.ok(field.readOnly);
  assert.deepEqual(field.selection,[0,field.value.length]);
  const [title,url]=field.value.split('\n');
  assert.match(title,/6\/8 题/);
  assert.equal(url,location.href);
  click('poster');
  assert.deepEqual(posters,[{title,url,mode:'faces',total:8,score:6,pool:'current',root}]);
  click('practice');
  assert.equal(location.href,base+'?cup=arcade');
  assert.doesNotMatch(body.innerHTML,/data-ac="(poster|share)"/);
  click('restart');
  assert.equal(location.href,base+quiz+'7');
  play();
  click('relay');
  assert.equal(location.href,base+quiz+'6');
  click('new');
  assert.match(location.search,/^\?cup=arcade&game=faces&seed=\d+$/);
  click('close');
  assert.equal(location.href,base+'?draft=hidden#unlisted');
});

test('pair score is copied after rejected native sharing, cancellation leaves the clipboard unchanged',async()=>{
  let error='NotAllowedError';
  const copied=[],sent=[];
  const navigator={share:async p=>{sent.push(p);throw {name:error};},clipboard:{writeText:async t=>copied.push(t)}};
  const {location,click,timers,posters}=web('?cup=arcade&game=memory&seed=77&target=8',{navigator});
  for(const [a,b] of [[0,8],[1,5],[2,11],[3,9],[4,7],[6,10]]){
    click('pick',a);click('pick',b);timers.shift()();
  }
  click('poster');click('share');
  await new Promise(setImmediate);
  assert.equal(location.search,'?cup=arcade&game=memory&seed=77&target=6');
  assert.equal(sent[0].url,location.href);
  assert.equal(posters[0].url,location.href);
  assert.equal(posters[0].mode,'pairs');
  assert.equal(posters[0].score,6);
  assert.equal(posters[0].total,6);
  assert.deepEqual(copied,[sent[0].title+'\n'+location.href]);
  error='AbortError';
  click('share');
  await new Promise(setImmediate);
  assert.equal(sent.length,2);
  assert.equal(copied.length,1);
});

test('a late failed photo in the review replaces just the thumbnail, preserving the poster and copy controls',()=>{
  const {play,click,events,body}=web(quiz+'7');
  play();click('poster');click('share');
  const parentElement={};
  const target={
    tagName:'IMG',parentElement,getAttribute:()=>body.innerHTML.match(/data-review="0"[^]*?<img alt="" src="([^"]+)"/)[1],
    closest:q=>q==='[data-review]' ? {dataset:{review:0}} : null
  };
  Object.freeze(body);
  events.error({target});
  assert.match(parentElement.innerHTML,/ac-kit|<img/);
});

test('public sharing survives blocked history and missing poster code, private and local games stay offline',()=>{
  const publicGame=web(quiz+'7&pool=history&draft=hidden',{poster:false,denyHistory:true});
  publicGame.play('AAAAAAAA');
  assert.doesNotMatch(publicGame.body.innerHTML,/data-ac="poster"/);
  publicGame.click('share');
  assert.equal(publicGame.message.field.value.split('\n')[1],base+quiz+'1&pool=history');
  for(const path of ['?open=member-photo','#photo-invite=hidden','?scope=team','?private=1','?edit=1','teams.html','file:///teams/index.html']){
    const studio=path==='teams.html';
    const {window,play,body,location,click}=web(path,{studio});
    const original=location.href;
    window.LaoheArcadeUI.open('faces',77,7);
    assert.doesNotMatch(body.innerHTML,/data-ac="(poster|share)"/);
    play(studio?'AA':'AADDAABB');
    assert.doesNotMatch(body.innerHTML,/data-ac="(poster|share)"/);
    assert.match(body.innerHTML,/同机换人/);
    click('restart');
    click('close');
    assert.equal(location.href,original);
  }
});
