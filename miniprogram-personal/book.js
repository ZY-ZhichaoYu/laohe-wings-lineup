'use strict'
const {teams,memory,special}=require('./generated/catalog')
const slots=require('./generated/slots')
const team=id=>teams.find(t=>t.id===id) || teams[0]
const order=t=>t.starters.concat(t.bench)
const players=teams.reduce((a,t)=>a.concat(order(t),t.staff),[]).concat(memory,special)
const byId=new Map(players.map(p=>[p.id,p]))
const find=id=>byId.get(id)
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
function locate(id){
  const p=find(id)
  if(!p || !position(id))return
  const app=getApp().globalData
  app.team=p.group
  app.focusId=id
  wx.switchTab({url:'/pages/home/home'})
}
// Only a fixed roster entry goes into the local navigation path. The draft
// itself is always read from this device, never from the incoming link.
function selectForDraft(id){
  const p=find(id)
  if(p && position(id))wx.navigateTo({url:'/pages/draft/draft?team='+p.group+'&pick='+p.id})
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
// Local aliases only. Keep the printed names and share URLs untouched.
const roman={
  张天乐:'zhang tian le',邓翔宇:'deng xiang yu',汪昌强:'wang chang qiang',张子冲:'zhang zi chong',
  黄于翀:'huang yu chong',徐多:'xu duo',宋健:'song jian',黄焜宇:'huang kun yu',蒋天鸿:'jiang tian hong',
  田子玉:'tian zi yu',范小睿:'fan xiao rui',徐潇:'xu xiao',张启行:'zhang qi xing',徐粟一:'xu su yi',
  黎兆荣:'li zhao rong',许俊秋:'xu jun qiu',李炳灿:'li bing can',王开来:'wang kai lai',张文杰:'zhang wen jie',
  赖飞扬:'lai fei yang',李骁:'li xiao',俞智超:'yu zhi chao',程志伟:'cheng zhi wei',吴优:'wu you',
  徐正昊:'xu zheng hao',沈熙洲:'shen xi zhou',徐文浩:'xu wen hao',刘方年:'liu fang nian',孙一凡:'sun yi fan',
  梁之恒:'liang zhi heng',郑又畅:'zheng you chang',王宇畅:'wang yu chang',张宏飞:'zhang hong fei',
  徐乾洲:'xu qian zhou',孟红历:'meng hong li',金世纪:'jin shi ji',陈炫:'chen xuan',樊世洲:'fan shi zhou',
  钱诚浩:'qian cheng hao',万江源:'wan jiang yuan',徐戈:'xu ge',张帆:'zhang fan',许艺:'xu yi',
  王泊乔:'wang bo qiao',田治华:'tian zhi hua',张柔和:'zhang rou he'
}
const variants={张天乐:'zhang tian yue',张启行:'zhang qi hang',王泊乔:'wang po qiao'}
const simplified={
  張:'张',樂:'乐',鄧:'邓',強:'强',黃:'黄',沖:'冲',衝:'冲',蔣:'蒋',鴻:'鸿',範:'范',瀟:'潇',啟:'启',啓:'启',
  榮:'荣',許:'许',燦:'灿',開:'开',來:'来',傑:'杰',賴:'赖',飛:'飞',揚:'扬',驍:'骁',誌:'志',偉:'伟',吳:'吴',
  優:'优',瀋:'沈',劉:'刘',孫:'孙',恆:'恒',鄭:'郑',暢:'畅',紅:'红',歷:'历',曆:'历',紀:'纪',陳:'陈',錢:'钱',
  誠:'诚',萬:'万',華:'华',藝:'艺',喬:'乔',號:'号',後:'后',門:'门',將:'将',鋒:'锋',衛:'卫',場:'场',
  隊:'队',補:'补',練:'练',領:'领',長:'长',發:'发',邊:'边',員:'员',畢:'毕',業:'业',簡:'简'
}
function normalize(term){
  return String(term||'').replace(/[０-９Ａ-Ｚａ-ｚ]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
    .replace(/[\u3400-\u9fff]/g,c=>simplified[c]||c).replace(/[\s#号＃·.。'’\-]/g,'').toLowerCase()
}
// Index individual editions before folding identical artwork. A player may
// start in one team, be on the bench in another and appear again in the archive.
const index=players.map(p=>{
  const place=position(p.id)
  const words=[p.role||'',place?place.label:'',p.captain?'队长':'']
  if(place && !place.bench){
    const slot=place.label
    if(slot.includes('门将'))words.push('守门员','gk')
    if(/中卫|边卫|翼卫/.test(slot))words.push('后卫')
    if(/前卫|后腰|前腰/.test(slot))words.push('中场')
    if(/中锋|边锋/.test(slot))words.push('前锋')
  }
  const names=[roman[p.name],variants[p.name]].filter(Boolean).map(s=>{
    const parts=s.split(' ')
    return {spelling:parts.join(''),initials:parts.map(v=>v[0]).join('')}
  })
  return {p,words,names,place}
}).sort((a,b)=>(a.p.num===''?999:a.p.num)-(b.p.num===''?999:b.p.num))
function browse(group,term,side){
  const q=normalize(term)
  // Let people paste either “5号 俞智超” or “俞智超 5”. Numeric parts
  // must match the full jersey number, so “5” never includes “55”.
  const number=q.match(/^\d+|\d+$/)
  const name=number?q.slice(0,number.index)+q.slice(number.index+number[0].length):q
  return index.filter(({p,words,names})=>{
    if(group!=='all' && p.group!==group && !(group==='past' && (p.group==='memory'||p.group==='special')))return false
    if(number && (p.num==='' || p.num!==Number(number[0])))return false
    if(!name || p.name.includes(name) || words.some(w=>w.includes(name)))return true
    return names.some(n=>n.initials===name || n.spelling.startsWith(name) ||
      (name.length>=3 && n.spelling.includes(name)))
  }).map(({p,place})=>({...cover(p,side),place:place?place.label:''}))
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
// Compare the actual positions on the two pitches, not the order of the
// user's taps. The formation table can put a slot in a different column.
function placements(t,state){
  const sheet=pitch(t,state)
  const places=new Map()
  for(const row of sheet.rows){
    for(const person of row.people){
      const same=row.people.filter(p=>p.role===person.role)
      const suffix=same.length===1?'':same.indexOf(person)===0?'（左）':'（右）'
      places.set(person.id,person.role+suffix)
    }
  }
  return places
}
function changes(t,state){
  const base=initial(t),work=restore(t,state)
  const before=placements(t,base),after=placements(t,work)
  const incoming=[],outgoing=[],moved=[]
  function record(id,kind,label){
    const p=find(id)
    return {id,num:p.num,name:p.name,kind,label,from:before.get(id)||'替补席',to:after.get(id)||'替补席'}
  }
  for(const [id,role] of after){
    if(!before.has(id))incoming.push(record(id,'in','换上'))
    else if(before.get(id)!==role)moved.push(record(id,'move','换位'))
  }
  for(const id of before.keys())if(!after.has(id))outgoing.push(record(id,'out','换下'))
  // Substitutions alone do not count as rearranging remaining substitutes.
  const stayed=ids=>ids.filter(id=>!before.has(id) && !after.has(id))
  const oldBench=stayed(base.ids)
  const benchChanged=stayed(work.ids).some((id,i)=>id!==oldBench[i])
  const from=formationText(base.formation),to=formationText(work.formation)
  const parts=[]
  if(incoming.length)parts.push('换上 '+incoming.length+' 人')
  if(moved.length)parts.push('换位 '+moved.length+' 人')
  if(!parts.length && from!==to)parts.push('阵型有变化')
  if(!parts.length && benchChanged)parts.push('替补顺序有变化')
  return {from,to,benchChanged,rows:incoming.concat(outgoing,moved),label:parts.join(' · ')}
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
      app.globalData.browseSide=side==='away'?'away':'home'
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
module.exports={team,groups,categories,players,memory,special,find,caption,tag,cover,position,locate,selectForDraft,picture,browse,albumCards,formationText,options,
  initial,equal,restore,swap,pitch,changes,storage,saved,open,shareCard,timelineCard,data,toast,top}
