'use strict'
const book=require('../../book')
Page({
  data:{entries:book.memory.map(p=>({...book.cover(p,'home'),note:p.note})),special:book.special.map(p=>book.cover(p,'away'))},
  open(e){const {id,side}=book.data(e);book.open(id,side)},
  onShareAppMessage(){return {title:'老和山足球 · 球队往事',path:'/pages/memory/memory',imageUrl:'/generated/crest.jpg'}}
})
