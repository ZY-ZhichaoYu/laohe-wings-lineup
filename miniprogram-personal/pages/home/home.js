'use strict'
const book=require('../../book')
Page({
  data:{groups:book.groups},
  onLoad(query){
    if(query && query.team)getApp().globalData.team=book.team(query.team).id
  },
  onShow(){
    const app=getApp().globalData,focus=app.focusId
    app.focusId=''
    this.load(app.team,focus)
  },
  load(id,focusId){
    const t=book.team(id)
    getApp().globalData.team=t.id
    const base=book.initial(t),draft=book.saved(t)
    const spot=base.ids.includes(focusId)?book.position(focusId):null
    const p=spot && book.find(focusId)
    this.setData({team:t.id,name:t.label,season:t.season,staff:t.staff.map(book.tag),field:book.pitch(t,base),
      selected:p?p.id:'',focus:p?p.num+' 号 '+p.name+' · '+spot.label:'',
      hasDraft:!book.equal(base,draft),draftLabel:book.formationText(draft.formation)},()=>{
      if(!p)return
      if(spot.bench)wx.pageScrollTo({selector:'#player-'+p.id,offsetTop:-160,duration:180})
      else book.top()
    })
  },
  clearFocus(){this.setData({selected:'',focus:''})},
  choose(e){this.load(book.data(e).id)},
  open(e){
    const t=book.team(this.data.team)
    const ids=t.starters.concat(t.bench,t.staff).map(p=>p.id)
    book.open(book.data(e).id,'home',ids)
  },
  album(){
    getApp().globalData.albumTeam=this.data.team
    wx.switchTab({url:'/pages/album/album'})
  },
  draft(){wx.navigateTo({url:'/pages/draft/draft?team='+this.data.team})},
  onShareAppMessage(){
    const t=book.team(this.data.team)
    return {title:t.label+' · '+book.formationText(t.formation)+' 阵容',path:'/pages/home/home?team='+t.id,imageUrl:'/generated/crest.jpg'}
  },
  onShareTimeline(){
    const t=book.team(this.data.team)
    return {title:t.label+' · '+book.formationText(t.formation)+' 阵容',query:'team='+t.id,imageUrl:'/generated/crest.jpg'}
  }
})
