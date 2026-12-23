'use strict'
const book=require('../../book')
Page({
  data:{player:null,large:'',slide:0},
  onLoad(options){this.trail=[];this.show(options && options.id,options && options.side)},
  show(id,side){
    const player=book.picture(id,side)
    this.setData({player,slide:player?player.slide:0,large:'',hasPrevious:this.trail.length>0})
    book.top()
  },
  jump(e){
    const id=book.data(e).id
    if(!book.find(id))return
    const {player,slide}=this.data
    this.trail.push({id:player.id,side:player.sides[slide].side})
    if(this.trail.length>20)this.trail.shift()
    this.show(id,'home')
  },
  previous(){
    const p=this.trail.pop()
    if(p)this.show(p.id,p.side)
  },
  flip(e){
    const i=Number(e.detail && e.detail.current!=null?e.detail.current:book.data(e).index)
    if(this.data.player && this.data.player.sides[i])this.setData({slide:i})
  },
  zoom(){
    const {player,slide}=this.data
    if(player)this.setData({large:player.sides[slide].src})
  },
  close(){this.setData({large:''})},
  album(){wx.switchTab({url:'/pages/album/album'})},
  onShareAppMessage(){
    const {player,slide}=this.data
    return player?book.shareCard(player.id,player.sides[slide].side):book.shareCard()
  }
})
