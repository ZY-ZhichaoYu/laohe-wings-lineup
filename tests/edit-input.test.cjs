'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '../assets/lineup.js'), 'utf8');
const section = (start,end) => {
  const a=js.indexOf(start), b=js.indexOf(end,a);
  assert.ok(a>=0 && b>a);
  return js.slice(a,b);
};
const source = section('function setEditPasswordVisible(', 'function lockEditing(') +
  section('async function unlockEditing(', 'function updateEditMode(');

function element(fields={}) {
  const listeners = new Map();
  return {
    ...fields, disabled:false, readOnly:false,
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
function setup({cloud=true,ready=true,verify=async()=>({ok:false})}={}) {
  const input=element({type:'password',value:''}), toggle=element(), submit=element();
  const calls=[], unlocked=[], doc=element(), win=element();
  const status={textContent:'', classList:{remove(){}}};
  const context=vm.createContext({
    editPasswordInput:input, editRevealBtn:toggle, unlockEditBtn:submit,
    document:doc, window:win, editStatus:status,
    isCloudBaseSyncHost:()=>cloud, isCloudPublishReady:()=>ready,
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
  return {input,toggle,submit,calls,unlocked,doc,win,status,unlock:context.unlockEditing};
}

test('the edit field begins concealed, accepts pasted text and uses a non-submit reveal button',()=>{
  assert.match(html,/<div id="edit-password-entry" hidden>/);
  const [tag]=html.match(/<input[^>]*id="edit-password-input"[^>]*>/g);
  assert.match(tag,/type="password"/);
  assert.match(tag,/inputmode="text"/);
  assert.match(tag,/autocomplete="off"/);
  assert.doesNotMatch(tag,/pattern=|value=|maxlength=/);
  assert.match(html,/<button[^>]*id="edit-reveal-btn"[^>]*type="button"[^>]*aria-controls="edit-password-input"/);
});

test('explicit text mode preserves the value and refocuses, blur and page hiding conceal it',()=>{
  const {input,toggle,doc,win}=setup();
  input.value='中文示例Ａ9';
  for (const conceal of [()=>toggle.send('click'),()=>input.blur(),()=>win.send('blur'),()=>win.send('pagehide'),
    ()=>{doc.hidden=true;doc.send('visibilitychange');}]) {
    toggle.send('click');
    assert.equal(input.type,'text');
    assert.ok(input.focused);
    assert.equal(toggle.textContent,'隐藏口令');
    conceal();
    assert.equal(input.type,'password');
    assert.equal(toggle.textContent,'显示口令');
    assert.equal(input.value,'中文示例Ａ9');
  }
});

test('IME candidate selection, keyCode 229 and key repeat do not submit the edit form',async()=>{
  const {input,toggle,calls}=setup();
  toggle.send('click');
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
  assert.equal(input.type,'password');
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'verifyEditToken');
  assert.equal(calls[0].editToken,'選字示例 １２Ａ');
});

test('only one check can run at a time and failed checks never grant access',async()=>{
  let finish;
  const {input,toggle,submit,unlock,calls,unlocked,status}=setup({verify:()=>new Promise(done=>{finish=done;})});
  input.value='临时样例';
  toggle.send('click');
  const pending=unlock();
  await unlock();
  assert.equal(calls.length,1);
  assert.ok(input.readOnly && toggle.disabled && submit.disabled);
  assert.equal(input.type,'password');
  finish({ok:false});
  await pending;
  assert.equal(unlocked.length,0);
  assert.match(status.textContent,/不匹配/);
  assert.doesNotMatch(status.textContent,/临时样例/);
  assert.ok(!input.readOnly && !toggle.disabled && !submit.disabled);
});

test('an empty field, unavailable service and transport errors leave editing locked',async()=>{
  for(const opts of [{},{ready:false},{verify:async()=>{throw Error('offline');}}]){
    const {input,toggle,unlock,calls,unlocked}=setup(opts);
    if(Object.keys(opts).length)input.value='测试文本';
    toggle.send('click');
    await unlock();
    assert.equal(unlocked.length,0);
    assert.equal(calls.length,opts.verify?1:0);
    assert.equal(input.type,'password');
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
  assert.equal(local.input.type,'password');
  await local.unlock();
  assert.equal(local.calls.length,0);
  assert.deepEqual(local.unlocked,['']);
});
