'use strict'
const book=require('../../book')
Page({
  data:{groups:book.groups},
  onLoad(query){
    if(query && query.team)getApp().globalData.team=book.team(query.team).id
  },
  onShow(){this.load(getApp().globalData.team)},
  load(id){
    const t=book.team(id)
    getApp().globalData.team=t.id
    const base=book.initial(t),draft=book.saved(t)
    this.setData({team:t.id,name:t.label,season:t.season,staff:t.staff.map(book.tag),field:book.pitch(t,base),
      hasDraft:!book.equal(base,draft),draftLabel:book.formationText(draft.formation)})
  },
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
