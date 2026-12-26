'use strict'
const book=require('../../book')
Page({
  data:{groups:book.categories,term:'',side:'home',group:'all',cards:[],list:false},
  onLoad(){this.bad=new Set();this.ready=false},
  onShow(){
    if(!this.bad)this.bad=new Set()
    const app=getApp().globalData,next=app.albumTeam,side=app.albumSide
    app.albumTeam=''
    app.albumSide=''
    if(next){
      this.previous=''
      this.ready=true
      this.update({group:book.team(next).id,term:'',side:side==='away'||side==='home'?side:this.data.side})
      book.top()
    }
    else if(!this.ready){this.ready=true;this.update({})}
  },
  update(patch){
    const {group,term,side,list}={...this.data,...patch}
    const bad=this.bad||new Set()
    const query=list?book.browse:book.albumCards
    const cards=query(group,term,side).map(c=>bad.has(c.src)?{...c,failed:true}:c)
    const elsewhere=!cards.length && term && group!=='all'?query('all',term,side).length:0
    this.setData({...patch,cards,elsewhere,failures:cards.filter(c=>c.failed).length})
  },
  toggleList(){this.update({list:!this.data.list});book.top()},
  locate(e){
    const id=book.data(e).id
    if(this.data.list && this.data.cards.some(c=>c.id===id && c.place))book.locate(id)
  },
  allResults(){this.update({group:'all'});book.top()},
  group(e){
    const group=book.data(e).id
    if(this.data.groups.some(g=>g.id===group)){this.update({group});book.top()}
  },
  search(e){
    const term=(e.detail.value||'').slice(0,24)
    if(term===this.data.term)return
    if(!term)return this.clear()
    if(!this.data.term)this.previous=this.data.group
    this.update({term,group:this.data.term?this.data.group:'all'})
    book.top()
  },
  confirm(e){
    const value=e.detail.value||''
    if(value!==this.data.term)this.search(e)
    const {term,cards,side}=this.data
    if(term.trim() && cards.length===1)book.open(cards[0].id,side,[cards[0].id])
  },
  clear(){
    this.update({term:'',group:this.data.term?(this.previous||'all'):this.data.group})
    this.previous=''
    book.top()
  },
  side(e){
    const side=book.data(e).side==='away'?'away':'home'
    if(side!==this.data.side)this.update({side})
  },
  imgError(e){
    const {src}=book.data(e)
    if(!src || !this.data.cards.some(c=>c.src===src))return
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
    if(list.includes(id))book.open(id,this.data.side,list)
  },
  onShareAppMessage(){return {title:'老和山足球 · 球员册',path:'/pages/album/album',imageUrl:'/generated/crest.jpg'}},
  onShareTimeline(){return {title:'老和山足球 · 球员册',query:'',imageUrl:'/generated/crest.jpg'}}
})
