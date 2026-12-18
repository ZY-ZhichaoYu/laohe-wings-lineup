// Injected ONLY into wx-trial/generated/channel.js. There is no network,
// account binding, public publishing, real membership or durable storage.
const { teams } = require('./roster')
const lanes={}
let me=null
let claim=null
const fail=code=>{throw Object.assign(new Error('sandbox'),{code})}
const byline=()=>({code:me.code,nickname:me.nickname,source:'demo'})
const now=()=>new Date().toISOString()
function author(input) {
  return {id:input.nonce,author:byline(),mine:true,text:input.text || '',created:now(),photos:[]}
}
async function request(op,team,input){
  const data=input || {}
  const t=teams[team]
  if (!t)fail('INVALID')
  const members=t.starters.concat(t.bench).map(p=>({name:p.name,num:p.num,role:'球员',person:'p'+p.num}))
  const posts=lanes[team] || (lanes[team]=[])
  const denied=data.scope==='team'
  if(denied)fail('MEMBERS_ONLY')
  if(op==='hello')return {me,pending:claim,teamReader:false,captain:false,paused:false,members}
  if(op==='feed')return {items:posts,avatars:me&&me.avatar?{[me.code]:me.avatar}:{},before:''}
  if(op==='saveProfile'){
    const nickname=(data.nickname||'').trim()
    if(!nickname || nickname.length>18)fail('NICKNAME')
    me={nickname,code:'体验名片',source:'demo',avatar:data.avatar===undefined?(me && me.avatar || ''):data.avatar}
    return {me}
  }
  if(!me)fail('NEED_NICKNAME')
  if(op==='profile' && me.code===data.code)return {profile:me}
  if(op==='claim'){
    const p=members.find(m=>m.person===data.person)
    if(!p)fail('TARGET')
    claim={...p,team}
    return {}
  }
  if(op==='cancelClaim'){claim=null;return {}}
  if(op==='post'){
    const target=members.find(p=>p.person===data.person)
    if(target && posts.some(p=>p.target && p.target.num===target.num))fail('ALREADY_RATED')
    if(!posts.some(item=>item.id===data.nonce))posts.unshift({...author(data),target:target||null,rating:data.rating||0,replies:[]})
    return {}
  }
  const item=posts.find(p=>p.id===data.id)
  if(!item)fail('MISSING')
  if(op==='reply'){
    if(!item.replies.some(r=>r.id===data.nonce))item.replies.push(author(data))
    return {}
  }
  const list=data.reply?item.replies:posts
  const idx=list.findIndex(p=>p.id===(data.reply||data.id))
  if(idx<0)fail('MISSING')
  if(op==='remove')list.splice(idx,1)
  else if(op==='edit'){
    list[idx].text=data.text
    list[idx].edited=now()
    if(data.rating)list[idx].rating=data.rating
  }else fail('INVALID')
  return {}
}
module.exports={sandbox:true,request}
