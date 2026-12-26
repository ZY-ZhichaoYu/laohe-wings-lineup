'use strict'
const book=require('../../book')
Page({
  data:{selected:'',dirty:false,undoable:false,redoable:false,comparing:false,expanded:false,details:false},
  onLoad(options){
    if(wx.hideShareMenu)wx.hideShareMenu()
    this.team=book.team(options && options.team)
    this.base=book.initial(this.team)
    this.stored=book.saved(this.team)
    this.history=[]
    this.future=[]
    this.setData({name:this.team.label,options:book.options(this.team)})
    this.render(this.stored)
    if(options && options.team===this.team.id && this.stored.ids.includes(options.pick))this.select(options.pick)
  },
  guard(dirty){
    if(dirty===this.data.dirty)return
    if(dirty && wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'本机试排尚未保存，确定离开？'})
    if(!dirty && wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload({})
  },
  render(state,notice=''){
    this.current=state
    const dirty=!book.equal(this.stored,state)
    this.guard(dirty)
    const changed=!book.equal(this.base,state)
    this.setData({field:book.pitch(this.team,state),dirty,changed,changes:changed?book.changes(this.team,state):null,
      comparing:false,notice,undoable:!!this.history.length,redoable:!!this.future.length,
      selected:'',selectedDesc:'',choices:[],onPitch:false,expanded:false,details:false})
  },
  apply(next,notice){
    if(this.data.comparing || this.data.details || book.equal(this.current,next))return
    this.history.push(this.current)
    if(this.history.length>36)this.history.shift()
    this.future=[]
    this.render(next,notice)
  },
  compare(){
    if(!this.data.changed || this.data.selected || this.data.details)return
    // The original is a temporary view only. Never replace the working copy,
    // clear its undo stack, or dismiss its unsaved-changes guard here.
    const comparing=!this.data.comparing
    this.setData({comparing,field:book.pitch(this.team,comparing?this.base:this.current)})
  },
  toggleDetails(){
    if(this.data.changed && !this.data.comparing && !this.data.selected)this.setData({details:!this.data.details})
  },
  toggleChoices(){
    if(this.data.selected && this.data.choices.length)this.setData({expanded:!this.data.expanded})
  },
  formation(e){
    const value=book.data(e).value
    if(this.data.options.some(o=>o.value===value))this.apply({...this.current,formation:value},'已切换为 '+book.formationText(value))
  },
  open(e){
    const {id,from}=book.data(e),first=this.data.selected
    if(this.data.comparing || this.data.details || (from && from!==first) || !this.current.ids.includes(id))return
    if(id===first)return this.cancel()
    const n=this.team.starters.length
    if(first){
      const a=this.current.ids.indexOf(first)<n,b=this.current.ids.indexOf(id)<n
      const one=book.find(first).name,two=book.find(id).name
      const notice=a===b?one+' 和 '+two+' 已换位':(a?two:one)+' 上场 · '+(a?one:two)+' 下场'
      this.apply(book.swap(this.current,first,id),notice)
    }
    else this.select(id)
  },
  select(id){
    if(!this.current.ids.includes(id) || this.data.details || this.data.comparing)return
    const p=book.find(id)
    const starters=this.data.field.rows.reduce((a,r)=>a.concat(r.people),[])
    const onPitch=starters.find(x=>x.id===id)
    const loc=onPitch?onPitch.role:'替补'
    const desc=(p.num!==''?p.num+' 号 ':'')+p.name+(loc?' · '+loc:'')
    this.setData({selected:id,selectedDesc:desc,onPitch:!!onPitch,expanded:false,choices:onPitch?this.data.field.bench:starters})
  },
  cancel(){this.setData({selected:'',selectedDesc:'',choices:[],onPitch:false,expanded:false})},
  undo(){
    if(!this.history.length || this.data.comparing || this.data.details)return
    this.future.push(this.current)
    this.render(this.history.pop(),'已撤销上一步')
  },
  redo(){
    if(!this.future.length || this.data.comparing || this.data.details)return
    this.history.push(this.current)
    this.render(this.future.pop(),'已重做上一步')
  },
  reset(){
    if(!this.data.changed || this.data.comparing)return
    this.apply(this.base,'已恢复原阵，保存后生效')
  },
  save(){
    if(!this.data.dirty || this.data.selected || this.data.comparing || this.data.details)return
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
