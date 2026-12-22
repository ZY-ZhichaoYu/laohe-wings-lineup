'use strict'
const {teams,legends,archive} = require('../../utils/cloud')
const {Session} = require('../../generated/arcade')
const poster = require('../../utils/penalty-poster')
const players = []
for (const key of ['wings-8','zhiyin-8']) players.push(...teams[key].starters,...teams[key].bench)
const old=teams['legacy-11']
const history=players.concat(old.starters,old.bench,legends,archive,old.staff)
const store = {
  get:key => wx.getStorageSync(key),
  set:(key,score) => wx.setStorageSync(key,score)
}

Page({
  data:{v:null,previewing:false},
  onLoad(options={}) {
    this.visible=true
    this.openPool(options)
  },
  onShow() { this.visible=true },
  openPool({game,seed,target,pool}) {
    clearTimeout(this.timer)
    this.round = new Session(pool==='history'?history:players,{game,seed,target,pool},store)
    this.draw()
  },
  onHide() {
    this.visible=false
    clearTimeout(this.timer)
    if (this.round && this.round.watching && this.round.act('pause',null,this.round.turn)) this.draw()
    if (this.round && this.round.waiting) this.settle()
  },
  onUnload() {
    clearTimeout(this.timer)
    this.visible=false
    this.card=null
    this.round = null
  },
  shareImage() {
    return this.card && this.card.cover || '/generated/board-cover.jpg'
  },
  onShareAppMessage() {
    const {title,query} = this.round.share()
    return {title,path:'/pages/arcade/arcade?' + query,imageUrl:this.shareImage()}
  },
  onShareTimeline() {
    const {title,query} = this.round.share()
    return {title,query,imageUrl:this.shareImage()}
  },
  draw(top=false) {
    const v = this.round.view()
    if (v.screen!=='result' || v.practice) this.card=null
    else if (!this.card) this.prepareCard()
    this.setData({v,previewing:!!(this.card && this.card.loading)})
    if (top && wx.pageScrollTo) wx.pageScrollTo({scrollTop:0,duration:0})
  },
  prepareCard() {
    const {game,seed,score,total,longest,history}=this.round
    // Independent of shuffled questions. Only bundled, public cards can be used.
    const pool=history?archive:players
    const blue=pool[seed%pool.length]
    const red=game==='memory'?blue:pool[(seed+1)%pool.length]
    const model={mode:game,score,total,longest,history,covers:[blue.cover,red.home]}
    const card=this.card={model}
    if(wx.createOffscreenCanvas)poster.render(model,'cover').then(path=>{
      if(this.card===card)card.cover=path
    }).catch(()=>{}) // The title and link are still usable on older devices.
  },
  async report(){
    const card=this.card
    if(!card || card.loading || !this.visible)return
    card.loading=true
    this.setData({previewing:true})
    try {
      const src=card.report || await poster.render(card.model,'report')
      if(this.card!==card || !this.visible)return
      card.report=src
      wx.previewImage({current:src,urls:[src]})
    } catch(e) {
      if(this.card===card && this.visible)wx.showToast({title:'暂时无法出图，仍可转发同一局',icon:'none'})
    } finally {
      card.loading=false
      if(this.card===card)this.setData({previewing:false})
    }
  },
  broken(event) {
    const {src} = event.currentTarget.dataset
    if (this.round && src && !this.round.broken.has(src)) {
      this.round.broken.add(src)
      this.draw()
    }
  },
  settle() {
    if (this.round && this.round.act('settle')) this.draw(this.round.screen === 'result')
  },
  scheduleCue() {
    const round=this.round
    if (!this.visible || !round || !round.watching) return
    const {turn,cue}=round
    const id=this.timer=setTimeout(()=>{
      if (!this.visible || this.timer!==id || this.round!==round || !round.act('cue',cue,turn)) return
      this.draw()
      this.scheduleCue()
    },round.cueDelay)
  },
  act(event) {
    if (!this.visible) return
    const {act,i,turn,step} = event.currentTarget.dataset
    if(act==='history' || act==='cup')return this.openPool({pool:act})
    if (!this.round || !this.round.act(act,Number(i),Number(turn),Number(step))) return
    clearTimeout(this.timer)
    this.draw(!['pick','answer','watch','pass','pause'].includes(act))
    this.scheduleCue()
    if (this.round.waiting) this.timer = setTimeout(() => this.settle(),this.round.streak ? 390 : 950)
  },
  home() { wx.switchTab({url:'/pages/home/home'}) }
})
