'use strict'
const book=require('../../book')
Page({
  data:{groups:book.categories,term:'',side:'home',group:'all',cards:[]},
  onLoad(){this.bad=new Set();this.ready=false},
  onShow(){
    if(!this.bad)this.bad=new Set()
    const app=getApp().globalData,next=app.albumTeam
    app.albumTeam=''
    if(next){this.previous='';this.ready=true;this.update({group:book.team(next).id,term:''});book.top()}
    else if(!this.ready){this.ready=true;this.update({})}
  },
  update(patch){
    const {group,term,side}={...this.data,...patch}
    const bad=this.bad||new Set()
    const cards=book.albumCards(group,term,side).map(c=>bad.has(c.src)?{...c,failed:true}:c)
    const elsewhere=!cards.length && term && group!=='all'?book.albumCards('all',term,side).length:0
    this.setData({...patch,cards,elsewhere,failures:cards.filter(c=>c.failed).length})
  },
  allResults(){this.update({group:'all'});book.top()},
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
  imgError(e){
    const {src}=book.data(e)
    if(!src)return
    if(!this.bad)this.bad=new Set()
    if(this.bad.has(src))return
    this.bad.add(src)
    this.update({})
  },
  retry(){
    for(const c of this.data.cards)if(c.failed)this.bad.delete(c.src)
    this.update({})
  },
  open(e){
    const id=book.data(e).id
    const list=this.data.cards.map(c=>c.id)
    book.open(id,this.data.side,list)
  },
  onShareAppMessage(){return {title:'老和山足球 · 球员册',path:'/pages/album/album',imageUrl:'/generated/crest.jpg'}},
  onShareTimeline(){return {title:'老和山足球 · 球员册',query:'',imageUrl:'/generated/crest.jpg'}}
})
