'use strict'
const book=require('../../book')
Page({
  data:{groups:book.categories,term:'',side:'home',group:'all',cards:[]},
  onShow(){
    const app=getApp().globalData,next=app.albumTeam
    app.albumTeam=''
    if(next){this.previous='';this.update({group:book.team(next).id,term:''});book.top()}
    else this.update({})
  },
  update(patch){
    const {group,term,side}={...this.data,...patch}
    this.setData({...patch,cards:book.albumCards(group,term,side)})
  },
  group(e){
    const group=book.data(e).id
    if(this.data.groups.some(g=>g.id===group)){this.update({group});book.top()}
  },
  search(e){
    const term=(e.detail.value||'').slice(0,24)
    if(!term)return this.clear()
    if(!this.data.term)this.previous=this.data.group
    this.update({term,group:this.data.term?this.data.group:'all'})
    book.top()
  },
  clear(){
    this.update({term:'',group:this.data.term?(this.previous||'all'):this.data.group})
    this.previous=''
    book.top()
  },
  side(e){this.update({side:book.data(e).side==='away'?'away':'home'})},
  open(e){book.open(book.data(e).id,this.data.side)},
  onShareAppMessage(){return {title:'老和山足球 · 球员册',path:'/pages/album/album',imageUrl:'/generated/crest.jpg'}}
})
