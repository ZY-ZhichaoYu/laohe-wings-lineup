const ui=require('../../utils/cloud')
Page({
  data:{card:null,title:'',draws:0,size:0},
  onLoad(){ this.load() },
  onShareAppMessage(){ return ui.share(this.data.title+' · 看看你会抽到谁','draw') },
  async load(){
    const lineup=await ui.lineup(ui.appTeam())
    this.pool=ui.drawPool(lineup)
    this.deck=[]
    this.setData({title:lineup.title,size:this.pool.length})
    this.drawCard()
  },
  drawCard(){
    if(!this.pool || !this.pool.length)return
    if(!this.deck.length)this.deck=this.pool.slice()
    const card=this.deck.splice(Math.floor(Math.random()*this.deck.length),1)[0]
    this.setData({card,red:!!card.home && !card.cover,draws:this.pool.length-this.deck.length})
  },
  flip(){ if(this.data.card.home && this.data.card.cover)this.setData({red:!this.data.red}) },
  next(){ wx.navigateTo({url:'/pages/memory/memory'}) }
})
