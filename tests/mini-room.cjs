'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {handle}=require('../cloudfunctions/clubWeChat/identity');
const ui=require('../miniprogram/utils/cloud');
const mini=path.join(__dirname,'..','miniprogram');
const WINGS='wings-8', BIRDS='zhiyin-8', OLD='legacy-11';
const event=(dataset={},value)=>({currentTarget:{dataset},detail:{value}});
const form=(nickname,text)=>event({},{nickname,text});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function gate(){
  let release;
  return {wait:new Promise(resolve=>{release=resolve;}),release};
}

// Exercise the actual page handlers and the native cloud entry together.
// All identities, moderation decisions and database documents live in this test.
function room(){
  const appid='wx'+'b'.repeat(16),rows=new Map();
  const access=source=>({
    get:async k=>structuredClone(source.get(k)),
    set:async(k,v)=>source.set(k,structuredClone(v)),
    readLineup:async id=>structuredClone(source.get('lineups/'+id)),
    async saveLineup(id,formation,squad,now){
      const row=source.get('lineups/'+id);
      row.snapshot.formation=formation;
      Object.assign(row.snapshot.squadData,structuredClone(squad));
      row.updatedAtText=now.toISOString();
    }
  });
  let tail=Promise.resolve();
  const store={...access(rows),
    list:async(feed,before,count)=>structuredClone([...rows.values()].filter(x=>
      x.feed===feed && !x.removed && (!before || x.sort<before)).sort((a,b)=>b.sort.localeCompare(a.sort)).slice(0,count)),
    atomic(task){
      const operation=tail.then(async()=>{
        const draft=structuredClone(rows);
        const result=await task(access(draft));
        for(const [key,row] of draft)rows.set(key,row);
        return result;
      });
      tail=operation.catch(()=>{});
      return operation;
    }
  };
  const app={globalData:{cloudReady:true,team:WINGS}},calls=[],nav=[],dialogs=[],toasts=[];
  const client={user:'friend',confirm:true,check:async()=>({result:{suggest:'pass'}})};
  const api=(who,op,fields={},team=WINGS)=>{
    const openid='mock-wechat-'+who;
    return handle({appid,event:{team,op,...fields},context:{environment:{WX_APPID:appid,WX_OPENID:openid}},
      getWXContext:()=>({OPENID:openid,APPID:appid}),checkText:client.check,getStore:()=>store});
  };
  const join=async(who,nickname='看球同学')=>(await api(who,'saveProfile',{nickname})).me.code;
  const grant=async(code,team=WINGS)=>store.set('settings',{captains:{[team]:[code]}});
  const cloud=async({name,data})=>{
    assert.equal(name,'clubWeChat');
    const {team,op,...fields}=data;
    calls.push(structuredClone(data));
    return {result:await api(client.user,op,fields,team)};
  };
  global.getApp=()=>app;
  global.wx={cloud:{callFunction:cloud},setStorageSync(){},switchTab:o=>nav.push(o.url),navigateTo:o=>nav.push(o.url),
    showToast:o=>toasts.push(o.title),showModal:o=>{dialogs.push(o.content);o.success({confirm:client.confirm});},
    pageScrollTo(){},stopPullDownRefresh(){},setClipboardData:o=>{client.copied=o.data;}};
  function page(name){
    let obj;
    const file=path.join(mini,'pages',name,name+'.js');
    global.Page=p=>{obj=p;};
    delete require.cache[require.resolve(file)];
    require(file);
    obj.setData=(patch,callback)=>{
      for(const [key,value] of Object.entries(patch)){
        const parts=key.split('.'),last=parts.pop();
        parts.reduce((node,k)=>node[k],obj.data)[last]=value;
      }
      if(callback)callback();
    };
    return obj;
  }
  const show=async name=>{
    const screen=page(name);
    await screen.onShow();
    await tick();
    return screen;
  };
  return {app,rows,client,calls,api,cloud,show,page,join,store,grant,nav,dialogs,toasts};
}

module.exports={room,event,form,tick,gate,WINGS,BIRDS,OLD,ui,mini};
