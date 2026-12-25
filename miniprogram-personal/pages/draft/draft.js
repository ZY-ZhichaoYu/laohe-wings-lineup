'use strict'
const book=require('../../book')
Page({
  data:{selected:'',dirty:false,undoable:false},
  onLoad(options){
    if(wx.hideShareMenu)wx.hideShareMenu()
    this.team=book.team(options && options.team)
    this.base=book.initial(this.team)
    this.stored=book.saved(this.team)
    this.history=[]
    this.setData({name:this.team.label,options:book.options(this.team)})
    this.render(this.stored)
  },
  guard(dirty){
    if(dirty===this.data.dirty)return
    if(dirty && wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'本机试排尚未保存，确定离开？'})
    if(!dirty && wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload({})
  },
  render(state){
    this.current=state
    const dirty=!book.equal(this.stored,state)
    this.guard(dirty)
    this.setData({field:book.pitch(this.team,state),dirty,changed:!book.equal(this.base,state),
      undoable:!!this.history.length,selected:'',selectedName:'',selectedDesc:''})
  },
  apply(next){
    if(book.equal(this.current,next))return
    this.history.push(this.current)
    if(this.history.length>36)this.history.shift()
    this.render(next)
  },
  formation(e){
    const value=book.data(e).value
    if(this.data.options.some(o=>o.value===value))this.apply({...this.current,formation:value})
  },
  open(e){
    const {id}=book.data(e),first=this.data.selected
    if(!this.current.ids.includes(id))return
    if(id===first)return this.cancel()
    if(first)this.apply(book.swap(this.current,first,id))
    else{
      const p=book.find(id)
      const onPitch=this.data.field.rows.reduce((a,r)=>a.concat(r.people),[]).find(x=>x.id===id)
      const loc=onPitch?onPitch.role:'替补'
      const desc=(p.num!==''?p.num+' 号 ':'')+p.name+(loc?' · '+loc:'')
      this.setData({selected:id,selectedName:p.name,selectedDesc:desc})
    }
  },
  cancel(){this.setData({selected:'',selectedName:'',selectedDesc:''})},
  undo(){if(this.history.length)this.render(this.history.pop())},
  reset(){
    if(!this.data.changed)return
    this.apply(this.base)
  },
  save(){
    if(!this.data.dirty || this.data.selected)return
    try{
      if(this.data.changed)wx.setStorageSync(book.storage(this.team.id),this.current)
      else wx.removeStorageSync(book.storage(this.team.id))
    }catch(e){book.toast('暂未保存，请检查本机空间');return}
    this.stored=this.current
    this.render(this.stored)
    book.toast(this.data.changed?'试排已保存在本机':'已恢复原阵容')
  },
  onUnload(){this.guard(false)}
})
