'use strict'
const {slots,statuses}=require('../generated/formations')
const ui=require('./cloud')
const all=model=>model.starters.concat(model.bench)
const numbers=list=>list.map(p=>p.num)
const order=model=>[model.formation].concat(numbers(all(model))).join(',')
const byNum=model=>new Map(all(model).map(p=>[p.num,p]))
const statusList=Object.keys(statuses).map(value=>({value,label:statuses[value]}))

function formations(size){
  return (size===8?['8-232','8-322','8-331']:['433','442','352','4231'])
    .map(value=>({value,label:ui.humanFormation(value)}))
}
function validRoster(model,team){
  if(!model || model.team!==team || !ui.valid(team) || typeof model.updatedAt!=='string' ||
    !Array.isArray(model.starters) || !Array.isArray(model.bench) || model.bench.length>40)return false
  const size=team==='legacy-11'?11:8
  return model.starters.length===size && formations(size).some(f=>f.value===model.formation) &&
    all(model).every(p=>p && Number.isInteger(p.num) && typeof p.name==='string' && p.name) &&
    byNum(model).size===all(model).length
}
function valid(model,team){
  return validRoster(model,team) && all(model).every(p=>statusList.some(s=>s.value===p.status))
}
function put(model,people){
  const count=model.starters.length
  return {...model,starters:people.slice(0,count),bench:people.slice(count)}
}
function swap(model,a,b){
  const people=all(model)
  const i=people.findIndex(p=>p.num===a),j=people.findIndex(p=>p.num===b)
  if(i<0 || j<0 || i===j)return model
  const before=people[i]
  people[i]=people[j]
  people[j]=before
  return put(model,people)
}
function status(model,num,value){
  const player=byNum(model).get(num)
  if(!player || !statusList.some(s=>s.value===value) || player.status===value)return model
  return put(model,all(model).map(p=>p.num===num?{...p,status:value}:p))
}
function change(base,draft){
  const previous=byNum(base)
  const changes=all(draft).filter(p=>previous.get(p.num).status!==p.status)
    .map(p=>({num:p.num,status:p.status}))
  return {baseUpdatedAt:base.updatedAt,formation:draft.formation,
    starters:numbers(draft.starters),bench:numbers(draft.bench),changes}
}
function summary(base,draft){
  const previous=byNum(base),old=all(base),notes=[]
  const positions=slots[draft.formation]
  if(base.formation!==draft.formation)notes.push('阵型 '+ui.humanFormation(base.formation)+' → '+ui.humanFormation(draft.formation))
  all(draft).forEach((p,i)=>{
    const info=[]
    if(p.num!==old[i].num){
      const slot=positions.find(s=>s[0]===i)
      info.push(slot?'首发 · '+slot[2]:'替补第 '+(i-draft.starters.length+1)+' 位')
    }
    if(previous.get(p.num).status!==p.status)info.push(statuses[previous.get(p.num).status]+' → '+statuses[p.status])
    if(info.length)notes.push(p.num+' 号 '+p.name+'　'+info.join('，'))
  })
  return notes
}
// Preserve unrelated changes (e.g. votes or a teammate's status update).
// Formation and player order are a single decision. Never silently replace
// another arrangement, a conflicting status or a recycled shirt number.
function merge(base,draft,fresh){
  if(!valid(fresh,base.team) || all(base).length!==all(fresh).length)return null
  const live=byNum(fresh),local=byNum(draft),merged=new Map()
  const localOrder=order(base)!==order(draft)
  if(localOrder && order(base)!==order(fresh) && order(draft)!==order(fresh))return null
  for(const player of all(base)){
    const next=live.get(player.num),ours=local.get(player.num)
    if(!next || next.name!==player.name || !ours || ours.name!==player.name)return null
    const edited=ours.status!==player.status
    if(edited && next.status!==player.status && next.status!==ours.status)return null
    merged.set(player.num,edited?{...next,status:ours.status}:next)
  }
  const layout=localOrder?draft:fresh
  return put({...fresh,formation:layout.formation},all(layout).map(p=>merged.get(p.num)))
}
function pitch(model){
  const positions=slots[model.formation]
  const style=p=>({...p,tag:!p.status || p.status==='fit'?'':statuses[p.status]})
  const starters=model.starters.map((p,i)=>{
    const slot=positions.find(s=>s[0]===i)
    return {...style(p),pos:slot[1],role:slot[2]}
  })
  const rows=ui.lineupView({formation:model.formation,starters},true).rows
  return {rows,bench:model.bench.map(style)}
}
module.exports={all,valid,validRoster,order,swap,status,statusList,formations,change,summary,merge,pitch}
