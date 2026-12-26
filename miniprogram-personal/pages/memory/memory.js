'use strict'
const book=require('../../book')
const buildEntries=bad=>book.memory.map(p=>{
  const item={...book.cover(p,'home'),note:p.note,photoCount:p.sides.length}
  return bad && bad.has(item.src)?{...item,failed:true}:item
})
const buildSpecial=bad=>book.special.map(p=>{
  const item=book.cover(p,'away')
  return bad && bad.has(item.src)?{...item,failed:true}:item
})
Page({
  data:{entries:buildEntries(),special:buildSpecial(),failures:0},
  onLoad(){this.bad=new Set()},
  open(e){
    const {id,side,group}=book.data(e)
    const list=(group==='special'?this.data.special:this.data.entries).map(p=>p.id)
    book.open(id,side,list)
  },
  imgError(e){
    const {src}=book.data(e)
    if(!src || !this.data.entries.concat(this.data.special).some(c=>c.src===src))return
    if(!this.bad)this.bad=new Set()
    if(this.bad.has(src))return
    this.bad.add(src)
    this.setData({entries:buildEntries(this.bad),special:buildSpecial(this.bad),failures:this.bad.size})
  },
  retry(){
    this.bad=new Set()
    this.setData({entries:buildEntries(),special:buildSpecial(),failures:0})
  },
  onShareAppMessage(){return {title:'老和山足球 · 球队往事',path:'/pages/memory/memory',imageUrl:'/generated/crest.jpg'}},
  onShareTimeline(){return {title:'老和山足球 · 球队往事',query:'',imageUrl:'/generated/crest.jpg'}}
})
