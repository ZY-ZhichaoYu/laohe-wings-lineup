'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '../assets/lineup.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../assets/app-shell.css'), 'utf8');
const section = (start,end) => {
  const a=js.indexOf(start), b=js.indexOf(end,a);
  assert.ok(a>=0 && b>a);
  return js.slice(a,b);
};
const source = section('function setEditPasswordVisible(', 'function lockEditing(') +
  section('async function unlockEditing(', 'function updateEditMode(');

function element(fields={}) {
  const listeners = new Map();
  const classes = new Set();
  return {
    ...fields, disabled:false, readOnly:false,
    classList:{
      toggle(name,flag){ if(flag) classes.add(name); else classes.delete(name); },
      contains(name){ return classes.has(name); }
    },
    setAttribute(name,value){ this[name]=value; },
    addEventListener(type, fn) { listeners.set(type,fn); },
    send(type,props={}) {
      const event={ preventDefault(){ this.defaultPrevented=true; }, ...props };
      listeners.get(type)?.(event);
      return event;
    },
    blur(){ this.send('blur'); this.focused=false; },
    focus(){ this.focused=true; }
  };
}
function setup({cloud=true,ready=true,verify=async()=>({ok:false}),connection=null}={}) {
  const input=element({type:'text',value:''}), toggle=element({'aria-label':'显示口令'}), submit=element();
  const entry=element({hidden:true});
  const mask=element({replaceChildren(...items){this.dots=items;}});
  const calls=[], unlocked=[], doc=element({createElement:()=>({})}), win=element();
  const status={textContent:'', classList:{remove(){}}};
  const context=vm.createContext({
    editPasswordInput:input, editRevealBtn:toggle, unlockEditBtn:submit,
    editPasswordEntry:entry, editMask:mask, cloudSyncState:{ready:connection},
    document:doc, window:win, editStatus:status,
    isCloudBaseSyncHost:()=>cloud, isCloudPublishReady:()=>typeof ready==='function'?ready():ready,
    canEdit:()=>unlocked.length>0,
    updateSyncStatus:(_,message)=>{status.textContent=message;},
    callPublishFunction: async payload=>{
      calls.push(payload);
      return {response:await verify(payload)};
    },
    normalizePublishResult:r=>r,
    setEditUnlocked:value=>{unlocked.push(value);input.value='';}
  });
  vm.runInContext(source+'\nbindEditPassword();',context);
  return {input,toggle,submit,calls,unlocked,doc,win,status,entry,mask,unlock:context.unlockEditing};
}

test('the first tap always has a text keyboard and no read-only pill or reveal prerequisite',()=>{
  assert.match(html,/<div id="edit-password-entry" hidden>/);
  const [tag]=html.match(/<input[^>]*id="edit-password-input"[^>]*>/g);
  assert.match(tag,/type="text"/);
  assert.match(tag,/inputmode="text"/);
  assert.match(tag,/autocomplete="off"/);
  assert.doesNotMatch(tag,/pattern=|value=|maxlength=/);
  assert.match(html,/<button[^>]*id="edit-reveal-btn"[^>]*type="button"[^>]*aria-controls="edit-password-input"/);
  assert.match(html,/<span id="edit-mask" aria-hidden="true">/);
  assert.doesNotMatch(html,/只读模式|显示后可用中文输入法/);
  assert.doesNotMatch(source,/editPasswordInput\.(type\s*=|blur\()/);
  assert.doesNotMatch(css,/-webkit-text-security/);
  assert.match(css,/#edit-password-input\s*\{[^}]+color:\s*transparent/);
  assert.ok(html.indexOf('id="edit-password-input"')<html.indexOf('class="ctrl-btn formation-btn'));
});

test('a direct edit link only opens the controls and respects other shared destinations',()=>{
  const ui=fs.readFileSync(path.join(__dirname,'../assets/app-ui.js'),'utf8');
  const nav=ui.slice(ui.indexOf('function syncWorkspaceNavigation('),ui.indexOf('function setupWorkspaceShell('));
  const run=path=>{
    const url=new URL(path,'https://example.test/');
    const state={views:[],scrolls:[],team:{dataset:{workspace:'zhiyin-8'}}};
    const document={
      querySelectorAll:()=>[state.team],
      getElementById:id=>({
        closest:selector=>selector==='#'+id,
        scrollIntoView:()=>state.scrolls.push(id)
      })
    };
    vm.runInNewContext(nav+'\nsyncWorkspaceNavigation();',{
      location:url,URL,document,window:{matchMedia:()=>({matches:true})},
      setMobileWorkspaceView:view=>state.views.push(view),requestAnimationFrame:fn=>fn()
    });
    return state;
  };
  const direct=run('?team=wings-8&edit=1');
  assert.deepEqual(direct.views,['controls']);
  assert.deepEqual(direct.scrolls,['lineup-controls']);
  assert.equal(new URL(direct.team.href).searchParams.get('edit'),'1');
  assert.deepEqual(run('?team=wings-8').views,['lineup']);
  assert.deepEqual(run('?edit=1&cup=penalty').views,['lineup']);
  assert.deepEqual(run('?edit=1#poster-stage').views,['lineup']);
  assert.deepEqual(run('#lineup-controls').views,['controls']);
});

test('a single focused field supports typing, masks without a plaintext copy and prevents accidental copying',()=>{
  const {input,entry,mask,toggle}=setup();
  assert.equal(entry.hidden,false);
  input.focus();
  input.value='示例a';
  input.send('input');
  assert.deepEqual(mask.dots,[{},{},{className:'narrow'}]);
  assert.equal(entry.classList.contains('is-revealed'),false);
  for (const action of ['copy','cut','dragstart']) assert.ok(input.send(action).defaultPrevented);
  assert.ok(!input.send('paste').defaultPrevented);
  toggle.send('click');
  assert.ok(!input.send('copy').defaultPrevented);
  input.value='';
  input.send('input');
  assert.equal(mask.dots.length,0);
  assert.equal(entry.classList.contains('is-revealed'),false);
});

test('optional visibility keeps keyboard mode and selection, blur and page hiding conceal it',()=>{
  const {input,toggle,doc,win,entry}=setup();
  input.value='中文示例Ａ9';
  for (const conceal of [()=>toggle.send('click'),()=>input.blur(),()=>win.send('blur'),()=>win.send('pagehide'),
    ()=>{doc.hidden=true;doc.send('visibilitychange');}]) {
    toggle.send('click');
    assert.equal(input.type,'text');
    assert.ok(input.focused);
    assert.equal(toggle['aria-label'],'隐藏口令');
    assert.ok(entry.classList.contains('is-revealed'));
    conceal();
    assert.equal(input.type,'text');
    assert.ok(!entry.classList.contains('is-revealed'));
    assert.equal(toggle['aria-label'],'显示口令');
    assert.equal(input.value,'中文示例Ａ9');
  }
});

test('IME candidate selection, keyCode 229 and key repeat do not submit the edit form',async()=>{
  const {input,entry,calls}=setup();
  input.focus();
  input.value=' 選字示例 １２Ａ ';
  const enter=options=>input.send('keydown',{key:'Enter',...options});
  input.send('compositionstart');
  assert.ok(!enter().defaultPrevented);
  input.send('compositionend');
  for(const options of [{isComposing:true},{keyCode:229},{repeat:true},{key:'Escape'}]){
    assert.ok(!enter(options).defaultPrevented);
  }
  assert.equal(calls.length,0);
  assert.equal(input.type,'text');
  assert.equal(enter().defaultPrevented,true);
  assert.ok(!entry.classList.contains('is-revealed'));
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'verifyEditToken');
  assert.equal(calls[0].editToken,'選字示例 １２Ａ');
});

test('only one check can run at a time and failed checks never grant access',async()=>{
  let finish;
  const {input,toggle,submit,unlock,calls,unlocked,status,entry}=setup({verify:()=>new Promise(done=>{finish=done;})});
  input.value='临时样例';
  toggle.send('click');
  const pending=unlock();
  await unlock();
  assert.equal(calls.length,1);
  assert.ok(input.readOnly && toggle.disabled && submit.disabled);
  assert.equal(input.type,'text');
  assert.ok(!entry.classList.contains('is-revealed'));
  finish({ok:false});
  await pending;
  assert.equal(unlocked.length,0);
  assert.match(status.textContent,/不匹配/);
  assert.doesNotMatch(status.textContent,/临时样例/);
  assert.ok(!input.readOnly && !toggle.disabled && !submit.disabled);
  input.send('input');
  assert.equal(status.textContent,'');
});

test('early input while CloudBase connects is submitted exactly once after initialization',async()=>{
  let finish, online=false;
  const connection=new Promise(resolve=>{finish=()=>{online=true;resolve(true);};});
  const {input,unlock,calls,unlocked,status}=setup({connection,ready:()=>online,verify:async()=>({ok:true})});
  input.value='校验样例';
  const pending=unlock();
  await unlock();
  assert.match(status.textContent,/连接/);
  assert.equal(calls.length,0);
  finish();
  await pending;
  assert.equal(calls.length,1);
  assert.deepEqual(unlocked,['校验样例']);
});

test('an empty field, unavailable service and transport errors leave editing locked',async()=>{
  for(const opts of [{},{ready:false},{verify:async()=>{throw Error('offline');}}]){
    const {input,toggle,unlock,calls,unlocked,entry}=setup(opts);
    if(Object.keys(opts).length)input.value='测试文本';
    toggle.send('click');
    await unlock();
    assert.equal(unlocked.length,0);
    assert.equal(calls.length,opts.verify?1:0);
    assert.ok(!entry.classList.contains('is-revealed'));
    assert.equal(input.readOnly,false);
  }
});

test('success follows the verification result, while local drafts skip cloud checks',async()=>{
  const live=setup({verify:async()=>({ok:true})});
  live.input.value='校验样例';
  await live.unlock();
  assert.deepEqual(live.unlocked,['校验样例']);
  assert.equal(live.input.value,'');
  const local=setup({cloud:false});
  local.toggle.send('click');
  assert.ok(local.entry.hidden);
  await local.unlock();
  assert.equal(local.calls.length,0);
  assert.deepEqual(local.unlocked,['']);
});
