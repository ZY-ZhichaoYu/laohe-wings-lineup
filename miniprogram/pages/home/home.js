const ui = require('../../utils/cloud')
Page({
  data:{ sandbox:require('../../generated/channel').sandbox, teamList:ui.teamList,team:'wings-8',squad:null,picked:null,loading:true },
  onShow(){
    ui.selectTab(this,0)
    this.load()
  },
  onHide(){ this.setData({picked:null}) },
  onPullDownRefresh(){ this.load().finally(()=>wx.stopPullDownRefresh()) },
  onShareAppMessage(){ return ui.share(ui.teams[this.data.team].title+' · 来看看今天的首发','home') },
  chooseTeam(e){
    const key = e.currentTarget.dataset.team
    if (!ui.valid(key) || key===this.data.team) return
    ui.setTeam(key)
    this.load()
  },
  async load(){
    const team = ui.appTeam()
    const serial = this.serial = (this.serial || 0)+1
    const local = ui.lineupView(ui.teams[team],false)
    this.setData({team,loading:true,picked:null,squad:this.data.team===team && this.data.squad || local})
    const squad = await ui.lineup(team)
    if (this.serial!==serial || ui.appTeam()!==team) return
    this.setData({squad,loading:false})
  },
  player(e){
    const squad=this.data.squad
    const num=Number(e.currentTarget.dataset.num)
    const selected=squad.starters.concat(squad.bench).find(p=>p.num===num)
    if (!selected) return
    const edition=ui.teams[this.data.team]
    const canDuel=this.data.team!=='legacy-11' && edition.starters.concat(edition.bench)
      .some(p=>p.num===num && p.name===selected.name)
    this.setData({ picked:{...selected,canDuel},red:!!selected.home && !selected.cover })
  },
  flip(){this.setData({red:!this.data.red})},
  preview(){
    const {picked,red}=this.data
    if(!picked)return
    const current=red?picked.home:picked.cover
    if(current)wx.previewImage({current,urls:[picked.home,picked.cover].filter(Boolean)})
  },
  dismiss(){ this.setData({picked:null}) },
  stop(){},
  toDuel(){
    const p=this.data.picked
    if (p && p.canDuel) Object.assign(getApp().globalData,{
      challenge:p.num+'-'+(p.num===77?18:77)+'-solo',play:'',red:this.data.red
    })
    this.dismiss()
    wx.switchTab({url:'/pages/penalty/penalty'})
  },
  board(){
    this.dismiss()
    wx.switchTab({url:'/pages/board/board'})
  },
  open(e){
    const page=e.currentTarget.dataset.page
    if (['draw','memory','cards','arcade'].includes(page)) wx.navigateTo({url:'/pages/'+page+'/'+page})
  },
  imageError(e){
    const {picked,red,team}=this.data
    const {side,src}=e.currentTarget.dataset
    // An old load can fail after flipping the card or picking another player.
    if(!picked || side!==(red?'home':'cover') || !src || picked[side]!==src)return
    const base=ui.teams[team]
    const original=picked.allowOriginal && ui.imageRef(src) && base.starters.concat(base.bench)
      .find(p=>p.num===picked.num && p.name===picked.name)
    const replacement=original && original[side] || ''
    const other=picked[red?'cover':'home']
    this.setData({['picked.'+side]:replacement,['picked.'+side+'Original']:!!replacement,
      red:(!replacement && other)?!red:red})
  }
})
