'use strict'
const { teams, archive, legends } = require('../generated/roster')
const { slots, statuses } = require('../generated/formations')
const ENV = 'laohe-wings-lineup-d3cz65831519b'
const teamList = ['wings-8','zhiyin-8','legacy-11'].map(key=>({key,title:teams[key].title}))
const valid = id => teamList.some(t=>t.key===id)
const appTeam = () => valid(getApp().globalData.team) ? getApp().globalData.team : 'wings-8'
const ready = () => !!getApp().globalData.cloudReady

function restoreTeam() {
  try {
    const key = wx.getStorageSync('laohe.team')
    if (valid(key)) return key
  } catch (e) {}
  return 'wings-8'
}
function setTeam(key,app) {
  if (!valid(key)) return
  const target = app || getApp()
  target.globalData.team = key
  try { wx.setStorageSync('laohe.team',key) } catch (e) {}
}
function selectTab(page,index) {
  const bar = page.getTabBar && page.getTabBar()
  if (bar) bar.setData({selected:index})
}
function share(title,page,extra) {
  return { title, path:'/pages/'+page+'/'+page+'?team='+appTeam()+(extra || '') }
}
function toast(title) { wx.showToast({title,icon:'none',duration:2200}) }
function confirm(title,content,button) {
  return new Promise(resolve=>wx.showModal({
    title,content,confirmText:button || '确认',
    success:r=>resolve(!!r.confirm),fail:()=>resolve(false)
  }))
}
function humanFormation(value) {
  const v=String(value || '').replace(/^8-/,'')
  return /^\d{3,4}$/.test(v) ? v.split('').join('-') : ''
}
function lineupView(team,live) {
  const f=humanFormation(team.formation)
  const formationRows=f.split('-').map(Number).reverse().concat([1])
  const counts=formationRows.reduce((total,count)=>total+count,0)===team.starters.length
    ? formationRows : team.starters.length===8?[2,2,3,1]:[3,3,4,1]
  const order=slots[team.formation]
  const visual=Array.isArray(order) && order.length===team.starters.length ?
    order.map(slot=>team.starters[slot[0]]) : team.starters
  let cursor=0
  const rows=counts.map((n,i)=>{
    const players=visual.slice(cursor,cursor+n)
    cursor+=n
    return {id:i,players}
  })
  return { ...team,rows,formationLabel:f,live }
}
function imageRef(value) {
  let raw=String(value || '')
  if (raw.indexOf('cloudimg:')===0) {
    try { raw=JSON.parse(decodeURIComponent(raw.slice(9))).fileID } catch (e) { return '' }
  }
  if (typeof raw !== 'string' || raw.length>450 || raw.indexOf('..')!==-1) return ''
  return raw.indexOf('cloud://'+ENV+'.')===0 && /^cloud:\/\/[a-z0-9.-]+\/(?:uploads|portraits)\/[^?#]+$/i.test(raw) ? raw : ''
}
// Only copy football fields. Do not put raw snapshots, voter information,
// historical comment metadata or arbitrary remote image URLs in page state.
function normalize(team,snapshot) {
  const base=teams[team]
  if (!base || !snapshot || snapshot.workspaceId && snapshot.workspaceId!==team) return null
  const squad=snapshot.squadData
  if (!squad || !Array.isArray(squad.starters) || !Array.isArray(squad.bench) ||
      squad.starters.length!==base.starters.length || squad.bench.length>110) return null
  const roster=base.starters.concat(base.bench)
  const all=squad.starters.concat(squad.bench)
  if (all.some(p=>!p || !Number.isInteger(Number(p.num)) || typeof p.name!=='string' || !p.name.trim()) ||
      new Set(all.map(p=>Number(p.num))).size !== all.length) return null
  const player=p=>{
    const num=Number(p.num)
    const fallback=roster.find(q=>q.num===num && q.name===p.name)
    // Never resurrect an explicitly removed photo, borrow the other strip or
    // match an older player using a recycled shirt number alone.
    const kit=(src,field)=>imageRef(src) || (p.useDefaultPhotos!==false || String(src||'').startsWith('assets/')) &&
      fallback && fallback[field] || ''
    const cover=kit(p.avatarAway,'cover')
    const home=kit(p.avatarHome || (p.avatarHome == null ? imageRef(p.avatar) : ''),'home')
    const status=typeof p.status==='string' && Object.prototype.hasOwnProperty.call(statuses,p.status) ? p.status : 'fit'
    return {num,name:p.name.slice(0,24),status,stateLabel:status==='fit'?'':statuses[status],role:String(p.role || '').slice(0,24),pos:String(p.pos || '').slice(0,10),
      captain:!!p.captain,cover,home,allowOriginal:!!fallback && p.useDefaultPhotos!==false,
      jersey:!!(fallback && fallback.jersey && !imageRef(p.avatarAway) && !imageRef(p.avatarHome))}
  }
  const staff=[snapshot.coachData,snapshot.managerData].filter(p=>p && p.show!==false && p.name)
    .map(p=>{
      const original=base.staff.find(s=>s.name===p.name)
      return {name:String(p.name).slice(0,24),role:String(p.role||p.posLabel||'').slice(0,24),
        cover:imageRef(p.avatarAway)||p.useDefaultPhotos!==false && original && original.cover||'',
        home:imageRef(p.avatarHome || (p.avatarHome == null ? p.avatar : ''))||p.useDefaultPhotos!==false && original && original.home||'',
        allowOriginal:!!original && p.useDefaultPhotos!==false}
    })
  const formation=(team==='legacy-11'?['433','442','352','4231']:['8-322','8-331','8-232']).includes(snapshot.formation)
    ? snapshot.formation:base.formation
  return lineupView({...base,formation,starters:squad.starters.map(player),bench:squad.bench.map(player),staff},true)
}
async function lineup(team) {
  if (!valid(team)) team='wings-8'
  const base=teams[team]
  if (ready()) {
    try {
      const db=wx.cloud.database({env:ENV})
      const result=await db.collection('lineups').where({_id:base.doc}).field({
        'snapshot.squadData':true,'snapshot.formation':true,'snapshot.workspaceId':true,
        'snapshot.managerData':true,'snapshot.coachData':true
      }).limit(1).get()
      const row=result.data[0]
      const data=normalize(team,row && row.snapshot)
      if (data) return data
    } catch (e) {}
  }
  return lineupView(base,false)
}
function drawPool(team) {
  const pool=team.starters.concat(team.bench).map(p=>({...p,kind:team.title}))
  if (team.key==='legacy-11') {
    for (const legend of legends) pool.push({...legend,kind:'绝版人物'})
    for (const staff of team.staff) pool.push({...staff,num:'★',kind:'球队幕后'})
    const extra=archive.find(m=>m.name==='王泊乔')
    if (extra) pool.push({name:extra.name,cover:extra.cover||extra.pictures[0],home:extra.home,num:'∞',kind:'隐藏人物',role:'航院大前锋'})
  }
  return pool
}

module.exports={ENV,teamList,teams,archive,legends,appTeam,ready,valid,setTeam,restoreTeam,selectTab,share,toast,confirm,
  humanFormation,lineupView,normalize,lineup,imageRef,drawPool}
