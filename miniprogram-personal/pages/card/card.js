'use strict'
const book=require('../../book')
Page({
  data:{player:null,large:'',slide:0,hasBrowse:false,posText:'',failed:false},
  onLoad(options){
    this.trail=[]
    this.bad=new Set()
    const app=getApp()
    const raw=app && app.globalData && Array.isArray(app.globalData.browseList)?app.globalData.browseList:[]
    const list=[]
    for(const item of raw){
      if(book.find(item) && !list.includes(item))list.push(item)
    }
    const id=options && options.id
    this.browse=id && list.length>1 && list.includes(id)?list:[]
    this.show(id,options && options.side)
  },
  show(id,side){
    const raw=book.picture(id,side)
    const bad=this.bad||new Set()
    const player=raw?{...raw,sides:raw.sides.map(s=>({...s,failed:bad.has(s.src)}))}:null
    const slide=player?player.slide:0
    const idx=player && this.browse?this.browse.indexOf(player.id):-1
    const hasBrowse=idx>=0 && this.browse.length>1
    this.setData({player,slide,large:'',hasPrevious:this.trail.length>0,hasBrowse,
      posText:hasBrowse?(idx+1)+' / '+this.browse.length:'',
      failed:!!(player && player.sides[slide] && player.sides[slide].failed)})
    book.top()
  },
  step(e){
    const {player,slide}=this.data
    if(!player || !this.browse || this.browse.length<2)return
    const idx=this.browse.indexOf(player.id)
    if(idx<0)return
    const dir=book.data(e).dir==='prev'?-1:1
    const nextId=this.browse[(idx+dir+this.browse.length)%this.browse.length]
    const currentSide=player.sides[slide]?player.sides[slide].side:'home'
    this.show(nextId,currentSide)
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
    const {player,large}=this.data
    if(player && player.sides[i]){
      const next=player.sides[i]
      this.setData({slide:i,failed:!!next.failed,large:large && !next.failed?next.src:''})
    }
  },
  imgError(e){
    const {src}=book.data(e)
    const {player,slide}=this.data
    if(!src || !player)return
    if(!this.bad)this.bad=new Set()
    this.bad.add(src)
    const sides=player.sides.map(s=>s.src===src?{...s,failed:true}:s)
    const activeFailed=!!(sides[slide] && sides[slide].failed)
    this.setData({player:{...player,sides},failed:activeFailed,large:activeFailed?'':this.data.large})
  },
  retryImg(){
    const {player,slide}=this.data
    if(!player || !player.sides[slide])return
    const target=player.sides[slide]
    if(this.bad)this.bad.delete(target.src)
    const sides=player.sides.map((s,i)=>i===slide?{...s,failed:false}:s)
    this.setData({player:{...player,sides},failed:false})
  },
  zoom(){
    const {player,slide}=this.data
    if(player && player.sides[slide] && !player.sides[slide].failed)this.setData({large:player.sides[slide].src})
  },
  close(){this.setData({large:''})},
  album(){wx.switchTab({url:'/pages/album/album'})},
  onShareAppMessage(){
    const {player,slide}=this.data
    return player?book.shareCard(player.id,player.sides[slide].side):book.shareCard()
  },
  onShareTimeline(){
    const {player,slide}=this.data
    return player?book.timelineCard(player.id,player.sides[slide].side):book.timelineCard()
  }
})
