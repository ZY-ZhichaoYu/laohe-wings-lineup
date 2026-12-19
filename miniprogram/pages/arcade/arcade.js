'use strict'
const {teams,legends,archive} = require('../../utils/cloud')
const {Session} = require('../../generated/arcade')
const players = []
for (const key of ['wings-8','zhiyin-8']) players.push(...teams[key].starters,...teams[key].bench)
const old=teams['legacy-11']
const history=players.concat(old.starters,old.bench,legends,archive,old.staff)
const store = {
  get:key => wx.getStorageSync(key),
  set:(key,score) => wx.setStorageSync(key,score)
}

Page({
  data:{v:null},
  onLoad(options={}) {
    this.openPool(options)
  },
  openPool({game,seed,target,pool}) {
    clearTimeout(this.timer)
    this.round = new Session(pool==='history'?history:players,{game,seed,target,pool},store)
    this.draw()
  },
  onHide() {
    clearTimeout(this.timer)
    if (this.round && this.round.waiting) this.settle()
  },
  onUnload() {
    clearTimeout(this.timer)
    this.round = null
  },
  onShareAppMessage() {
    const {title,query} = this.round.share()
    return {title,path:'/pages/arcade/arcade?' + query,imageUrl:'/generated/board-cover.jpg'}
  },
  onShareTimeline() {
    const {title,query} = this.round.share()
    return {title,query,imageUrl:'/generated/board-cover.jpg'}
  },
  draw(top=false) {
    this.setData({v:this.round.view()})
    if (top && wx.pageScrollTo) wx.pageScrollTo({scrollTop:0,duration:0})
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
  act(event) {
    const {act,i,turn} = event.currentTarget.dataset
    if(act==='history' || act==='cup')return this.openPool({pool:act})
    if (!this.round || !this.round.act(act,Number(i),Number(turn))) return
    clearTimeout(this.timer)
    this.draw(act !== 'pick' && act !== 'answer')
    if (this.round.waiting) this.timer = setTimeout(() => this.settle(),this.round.streak ? 390 : 950)
  },
  home() { wx.switchTab({url:'/pages/home/home'}) }
})
