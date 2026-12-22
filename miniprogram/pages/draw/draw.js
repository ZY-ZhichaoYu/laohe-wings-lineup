const ui=require('../../utils/cloud')
const duel=require('../../utils/duel-entry')

function drawnMatch(team,card){
  if(card.kind==='球队幕后')return duel.entry(team,card,true)
  if(card.kind==='绝版人物')return duel.entry('legends',card)
  if(card.kind==='隐藏人物' && card.num==='∞'){
    // The hidden card replaces the shirt number with a decorative symbol.
    const original=ui.archive.find(p=>p.name===card.name && p.home===card.home)
    return duel.entry('archive',original)
  }
  return duel.entry(team,card)
}

Page({
  data:{card:null,title:'',draws:0,size:0},
  onLoad(){ this.load() },
  onShareAppMessage(){ return ui.share(this.data.title+' · 看看你会抽到谁','draw') },
  async load(){
    const lineup=await ui.lineup(ui.appTeam())
    this.team=lineup.key
    this.pool=ui.drawPool(lineup)
    this.deck=[]
    this.setData({title:lineup.title,size:this.pool.length})
    this.drawCard()
  },
  drawCard(){
    if(!this.pool || !this.pool.length)return
    if(!this.deck.length)this.deck=this.pool.slice()
    const card=this.deck.splice(Math.floor(Math.random()*this.deck.length),1)[0]
    this.setData({card,match:drawnMatch(this.team,card),red:!!card.home && !card.cover,draws:this.pool.length-this.deck.length})
  },
  toDuel(){ duel.open(this.data.match,this.data.red) },
  flip(){ if(this.data.card.home && this.data.card.cover)this.setData({red:!this.data.red}) },
  next(){ wx.navigateTo({url:'/pages/memory/memory'}) }
})
