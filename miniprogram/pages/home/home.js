const ui = require('../../utils/cloud')
const duel = require('../../utils/duel-entry')
function inSquad(squad,p){
  return p.staff ? squad.staff.some(q=>q.name===p.name && q.role===p.role) :
    squad.starters.concat(squad.bench).some(q=>q.num===p.num && q.name===p.name)
}
Page({
  data:{ sandbox:require('../../generated/channel').sandbox, teamList:ui.teamList,team:'wings-8',squad:null,picked:null,loading:true },
  onShow(){
    ui.selectTab(this,0)
    this.load()
  },
  onHide(){ this.serial = (this.serial || 0)+1; this.setData({picked:null}) },
  onPullDownRefresh(){ this.load().finally(()=>wx.stopPullDownRefresh()) },
  onShareAppMessage(){ return {...ui.share(ui.teams[this.data.team].title+' · 来看看今天的首发','home'),imageUrl:'/generated/board-cover.jpg'} },
  onShareTimeline(){ return {title:ui.teams[this.data.team].title+' · 来看看今天的首发',query:'team='+this.data.team,imageUrl:'/generated/board-cover.jpg'} },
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
    // A starter may have been replaced while the offline card was open.
    const picked=this.data.picked
    const patch={squad,loading:false}
    if(picked && !inSquad(squad,picked)){
      patch.picked=null
      ui.toast('阵容已更新，请重新选人')
    }else if(picked && !picked.staff){
      const refreshed=squad.starters.concat(squad.bench).find(p=>p.num===picked.num)
      patch.picked={...picked,role:refreshed.role,pos:refreshed.pos,stateLabel:refreshed.stateLabel || ''}
    }
    this.setData(patch)
  },
  player(e){
    const squad=this.data.squad
    const {num,name,role}=e.currentTarget.dataset
    const staff=role!==undefined
    const selected=staff ? squad.staff.find(p=>p.name===name && p.role===role) :
      squad.starters.concat(squad.bench).find(p=>p.num===Number(num))
    if (!selected || name!==undefined && name!==selected.name) return
    const match=duel.entry(this.data.team,selected,staff)
    this.setData({picked:{...selected,staff,canDuel:!!match,match},red:!!selected.home && !selected.cover})
  },
  flip(){this.setData({red:!this.data.red})},
  retryPhoto(){
    const {picked,squad}=this.data
    if(!picked || !picked.failed || !inSquad(squad,picked))return
    // Retry only from the current roster. A removed or replaced photo stays removed.
    const latest=picked.staff ? squad.staff.find(p=>p.name===picked.name && p.role===picked.role) :
      squad.starters.concat(squad.bench).find(p=>p.num===picked.num && p.name===picked.name)
    const red=picked.failed==='home' ? !!latest.home : !latest.cover && !!latest.home
    this.setData({picked:{...latest,staff:picked.staff,canDuel:picked.canDuel,match:picked.match},red})
  },
  preview(){
    const {picked,red}=this.data
    if(!picked)return
    const current=red?picked.home:picked.cover
    if (!current && picked.failed) return this.retryPhoto()
    if(current)wx.previewImage({current,urls:[picked.home,picked.cover].filter(Boolean)})
  },
  dismiss(){ this.setData({picked:null}) },
  stop(){},
  toDuel(){
    const {picked,squad,red}=this.data
    if(picked && picked.canDuel && inSquad(squad,picked))duel.open(picked.match,red)
  },
  board(){
    this.dismiss()
    const app=getApp().globalData
    app.publicBoard=ui.appTeam()
    app.teamBoard=''
    wx.switchTab({url:'/pages/board/board'})
  },
  trial(){
    const team=this.data.team
    if(team===ui.appTeam())wx.navigateTo({url:'/pages/trial/trial?team='+team})
  },
  adjust(){
    const {team,sandbox,loading,squad}=this.data
    if(!sandbox && !loading && squad && squad.live && team===ui.appTeam()){
      wx.navigateTo({url:'/pages/lineup/lineup?team='+team})
    }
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
    const original=picked.allowOriginal && ui.imageRef(src) && (picked.staff ? base.staff.find(p=>p.name===picked.name) :
      base.starters.concat(base.bench).find(p=>p.num===picked.num && p.name===picked.name))
    const replacement=original && original[side] || ''
    const other=picked[red?'cover':'home']
    this.setData({['picked.'+side]:replacement,['picked.'+side+'Original']:!!replacement,
      'picked.failed':replacement ? picked.failed || '' : side,
      red:(!replacement && other)?!red:red})
  }
})
