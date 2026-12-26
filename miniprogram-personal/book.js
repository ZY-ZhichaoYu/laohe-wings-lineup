'use strict'
const {teams,memory,special}=require('./generated/catalog')
const slots=require('./generated/slots')
const team=id=>teams.find(t=>t.id===id) || teams[0]
const order=t=>t.starters.concat(t.bench)
const players=teams.reduce((a,t)=>a.concat(order(t),t.staff),[]).concat(memory,special)
const find=id=>players.find(p=>p.id===id)
const groups=teams.map(t=>({id:t.id,label:t.title}))
const categories=[{id:'all',label:'全部'}].concat(groups,[{id:'past',label:'往事'}])
const numText=p=>p.num===''?p.role:p.num+' 号'
const caption=p=>p.group==='memory'?'球队往事':p.group==='special'?'纪念卡':team(p.group).title
const tag=p=>({id:p.id,group:p.group,name:p.name,num:p.num,badge:numText(p),caption:caption(p),role:p.role,jersey:p.jersey,captain:!!p.captain})
const cover=(p,side)=>Object.assign(tag(p),p.sides.find(s=>s.side===side)||p.sides[0])
// Only edition-specific entries on a printed roster have a pitch position.
// A matching number, duplicated portrait or name is not enough.
function position(id){
  const p=find(id)
  const t=p && teams.find(t=>t.id===p.group)
  if(!t)return null
  const index=t.starters.indexOf(p)
  if(index<0)return t.bench.includes(p)?{bench:true,label:'替补席'}:null
  const role=slots[t.formation].find(s=>s[0]===index)[2]
  return {bench:false,label:'首发 · '+role}
}
const shortGroup={'wings-8':'之翼','zhiyin-8':'只因','legacy-11':'十一人制',memory:'往事',special:'纪念卡'}
// Fold repeated artwork in the album, without merging people, seasons, or
// their detail pages. A shirt number by itself is never an identity.
function albumCards(group,term,side){
  const results=new Map()
  for(const item of browse(group,term,side)){
    const p=find(item.id)
    const key=JSON.stringify([p.name,p.num,p.num===''?p.role:'',...p.sides.slice(0,2).map(s=>s.src)])
    const prev=results.get(key)
    if(!prev){results.set(key,item);continue}
    const origins=(prev.origins||[prev.group]).concat(p.group)
    const main=p.group==='memory'?item:prev
    results.set(key,{...main,origins,caption:origins.map(id=>shortGroup[id]).join(' · ')})
  }
  return Array.from(results.values())
}
const picture=(id,side)=>{
  const p=find(id)
  if(!p)return null
  const index=p.sides.findIndex(s=>s.side===side)
  return {...tag(p),sides:p.sides,slide:index<0?0:index,note:p.note||'',
    related:players.filter(q=>q!==p && (q.name===p.name || q.num!=='' && q.num===p.num && q.group!==p.group))
      .sort((a,b)=>Number(b.name===p.name)-Number(a.name===p.name)).map(tag)}
}
function browse(group,term,side){
  const q=String(term||'').trim().replace(/[\s#号＃]/g,'').replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296)).toLowerCase()
  // Let people paste either “5号 俞智超” or “俞智超 5”. Numeric parts
  // must match the full jersey number, so “5” never includes “55”.
  const number=q.match(/^\d+|\d+$/)
  const name=number?q.slice(0,number.index)+q.slice(number.index+number[0].length):q
  const matches=p=>(!number || p.num!=='' && p.num===Number(number[0])) && p.name.toLowerCase().includes(name)
  return players.filter(p=>matches(p) && (group==='all'||p.group===group ||
    (group==='past'&&['memory','special'].includes(p.group))))
    .sort((a,b)=>(a.num===''?999:a.num)-(b.num===''?999:b.num)).map(p=>cover(p,side))
}
function formationText(v){return String(v).replace(/^8-/,'').split('').join('-')}
function options(t){
  return (t.starters.length===8?['8-232','8-322','8-331']:['433','442','352','4231'])
    .map(value=>({value,label:formationText(value)}))
}
const initial=t=>({formation:t.formation,ids:order(t).map(p=>p.id)})
const equal=(a,b)=>a.formation===b.formation && a.ids.length===b.ids.length && a.ids.every((x,i)=>x===b.ids[i])
function restore(t,state){
  const base=initial(t)
  if(!state || !Array.isArray(state.ids) || state.ids.length!==base.ids.length ||
    !options(t).some(o=>o.value===state.formation) || !base.ids.every(id=>state.ids.includes(id)))return base
  return {formation:state.formation,ids:state.ids.slice()}
}
function swap(state,first,second){
  const ids=state.ids.slice(),a=ids.indexOf(first),b=ids.indexOf(second)
  if(a<0 || b<0 || a===b)return state
  ids[a]=second
  ids[b]=first
  return {formation:state.formation,ids}
}
function pitch(t,state){
  const {ids,formation}=restore(t,state)
  const label=formationText(formation)
  const sorted=slots[formation].map(([index,pos,role])=>({...tag(find(ids[index])),pos,role}))
  const rows=label.split('-').map(Number).reverse().concat(1).map((n,i)=>({id:i,people:sorted.splice(0,n)}))
  return {label,rows,bench:ids.slice(t.starters.length).map(id=>tag(find(id))),count:ids.length,formation}
}
const storage=id=>'album.v1.'+team(id).id
function saved(t){
  try{return restore(t,wx.getStorageSync(storage(t.id)))}catch(e){return initial(t)}
}
const cardPath=(p,side)=>'/pages/card/card?id='+p.id+'&side='+(p.sides.some(s=>s.side===side)?side:p.sides[0].side)
function open(id,side,list){
  const p=find(id)
  if(!p)return
  if(typeof getApp==='function'){
    const app=getApp()
    if(app && app.globalData){
      app.globalData.browseList=Array.isArray(list)?list.slice():[]
      app.globalData.browseTarget=id
    }
  }
  wx.navigateTo({url:cardPath(p,side)})
}
function shareCard(id,side){
  const p=find(id)
  if(!p)return {title:'老和山足球 · 球员册',path:'/pages/album/album',imageUrl:'/generated/crest.jpg'}
  const chosen=p.sides.find(s=>s.side===side)||p.sides[0]
  return {title:caption(p)+' · '+numText(p)+' '+p.name,path:cardPath(p,chosen.side),imageUrl:chosen.src||'/generated/crest.jpg'}
}
function timelineCard(id,side){
  const s=shareCard(id,side)
  const i=s.path.indexOf('?')
  return {title:s.title,query:i>=0?s.path.slice(i+1):'',imageUrl:s.imageUrl}
}
const data=e=>e.currentTarget.dataset
const toast=title=>wx.showToast({title,icon:'none'})
const top=()=>wx.pageScrollTo({scrollTop:0,duration:0})
module.exports={team,groups,categories,players,memory,special,find,caption,tag,cover,position,picture,browse,albumCards,formationText,options,
  initial,equal,restore,swap,pitch,storage,saved,open,shareCard,timelineCard,data,toast,top}
