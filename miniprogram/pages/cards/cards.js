'use strict'
const ui = require('../../utils/cloud')
const duel = require('../../utils/duel-entry')
const labels = {all:'全部','wings-8':'之翼','zhiyin-8':'只因','legacy-11':'十一人',archive:'队史',legends:'绝版',staff:'教练组'}
const groups = Object.keys(labels).map(key => ({key,name:labels[key]}))
const valid = key => groups.some(g => g.key === key)
const art = src => /^\/generated\/cards\/[a-f0-9]{16}\.jpg$/.test(src) ? src : ''
const sides = [{key:'blue',name:'客场蓝'},{key:'red',name:'主场红'}]
const data = event => event.currentTarget.dataset
const top = y => { if (wx.pageScrollTo) wx.pageScrollTo({scrollTop:y,duration:0}) }

// Links resolve against this packaged list only. Both the number and the
// published name are needed: different seasons can reuse either of them.
const pool = []
for (const team of Object.keys(labels).slice(1)) {
  const t = ui.teams[team]
  const roster = team === 'staff' ? ui.teams['legacy-11'].staff || [] : t ? t.starters.concat(t.bench) : ui[team]
  for (const p of roster.slice().sort((a,b) => a.num-b.num)) {
    const num = team === 'staff' ? '' : p.num
    const id = (num || 'staff') + '-' + Array.from(p.name,c => c.codePointAt(0).toString(36)).join('.')
    const key = team + '.' + id
    const pages = sides.map((s,i) => ({...s,src:art(i ? p.home : p.cover)}))
    for (const [i,file] of (p.pictures || []).entries()) {
      const src = art(file)
      if (src && !pages.some(v => v.src === src)) {
        pages.push({key:'photo'+i,name:(p.labels || [])[i] || '原照',src})
      }
    }
    pool.push({id,key,team,group:team === 'staff' ? p.role : labels[team],name:p.name,num,jersey:!!p.jersey,
      mark:p.status || p.role || p.pos || '',caption:p.caption || '',pages})
  }
}
function matches(p,term) {
  const q = term.toLowerCase().replace(/[\s#号]/g,'')
  return !q || (/^\d+$/.test(q) ? Number(q) === p.num : p.name.toLowerCase().includes(q))
}

Page({
  data:{groups,sides,group:'all',term:'',kit:'blue',cards:[],player:null,slide:0,large:''},
  onLoad(options={}) {
    this.bad = new Set()
    const group = valid(options.team) ? options.team : ui.appTeam()
    const kit = options.kit === 'red' ? 'red' : 'blue'
    this.list(group,'',kit)
    const selected = this.results.find(p => p.team === options.team && p.id === options.card)
    if (selected) this.detail(selected,options.kit)
  },
  list(group,term,kit) {
    this.results = pool.filter(p => (group === 'all' || p.team === group) && matches(p,term))
    const cards = this.results.map(p => {
      const page = p.pages.find(v => v.key === kit && v.src) || p.pages[2]
      const src = page && !this.bad.has(page.src) ? page.src : ''
      return {key:p.key,num:p.num,name:p.name,group:p.group,src,failed:!!page && !src,jersey:p.jersey,original:!!page && page.key !== kit}
    })
    this.setData({group,term,kit,cards})
  },
  select(event) {
    const {key} = data(event)
    const {group,term,kit} = this.data
    if (valid(key)) this.list(key,term,kit)
    else if (sides.some(s => s.key === key)) this.list(group,term,key)
  },
  search(event) {
    const {term,group,kit} = this.data
    const text = event.detail.value || ''
    if (!term && text) this.prior = group
    this.list(!text ? this.prior || group : term ? group : 'all',text,kit)
  },
  clear() { this.list(this.prior || this.data.group,'',this.data.kit) },
  onPageScroll(e) { if (!this.data.player) this.y = e.scrollTop },
  open(event) {
    const p = this.results.find(v => v.key === data(event).key)
    if (!p) return
    const side = p.pages.find(v => v.key === this.data.kit && v.src) || p.pages[2]
    if (side) this.retry(side.src)
    this.detail(p,this.data.kit,true)
  },
  detail(p,kit,preferOriginal=false) {
    this.selected = p
    const match = p.team === 'staff' ? duel.entry('legacy-11',{name:p.name,role:p.group},true) : duel.entry(p.team,p)
    const pages = p.pages.map(v => ({...v,failed:this.bad.has(v.src),src:this.bad.has(v.src) ? '' : v.src}))
    let slide = pages.findIndex(v => v.key === kit)
    if (slide < 0) slide = 0
    if (slide < 2) this.red = slide === 1
    if (preferOriginal && !pages[slide].src && pages[2]) slide = 2
    this.setData({player:{...p,pages,match},slide,large:''})
    top(0)
  },
  back() {
    this.selected = null
    this.red = false
    this.setData({player:null,large:''},() => top(this.y || 0))
  },
  step(event) {
    const n = this.results.length
    const dir = data(event).dir === 'prev' ? -1 : 1
    const i = (this.results.indexOf(this.selected) + dir + n) % n
    this.detail(this.results[i],this.selected.pages[this.data.slide].key,true)
  },
  flip(event) {
    const i = event.detail.source === 'touch' ? event.detail.current : Number(data(event).i)
    if (this.selected && this.selected.pages[i]) {
      if (i < 2) this.red = i === 1
      this.setData({slide:i})
    }
  },
  toDuel() { if (this.data.player) duel.open(this.data.player.match,this.red) },
  zoom() {
    const {player,slide} = this.data
    this.setData({large:this.data.large ? '' : player.pages[slide].src})
  },
  retry(src) {
    if (!this.bad.delete(src)) return
    const {group,term,kit} = this.data
    this.list(group,term,kit)
  },
  retryPhoto() {
    const p = this.selected
    const side = p && p.pages[this.data.slide]
    if (!side || !this.bad.has(side.src)) return
    this.retry(side.src)
    this.detail(p,side.key)
  },
  error(event) {
    const {src} = data(event)
    if (!src || this.bad.has(src)) return
    this.bad.add(src)
    const {group,term,kit,player,slide} = this.data
    this.list(group,term,kit)
    if (player) this.detail(this.selected,player.pages[slide].key)
  },
  link() {
    const {group,kit,slide} = this.data
    const p = this.selected
    const side = p && p.pages[slide]
    const title = p ? p.group+' · '+(p.num ? p.num+' 号 ' : '')+p.name+' · '+(side.src && !p.jersey ? side.name : '背号卡') : '老和山足球 · 红蓝球员图鉴'
    const query = p ? 'team='+p.team+'&card='+p.id+'&kit='+side.key : 'team='+group+'&kit='+kit
    return {title,query,imageUrl:side && side.src || '/generated/board-cover.jpg'}
  },
  onShareAppMessage() {
    const {title,query,imageUrl} = this.link()
    return {title,path:'/pages/cards/cards?'+query,imageUrl}
  },
  onShareTimeline() { return this.link() }
})
