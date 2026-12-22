const ui=require('../../utils/cloud')
const duel=require('../../utils/duel-entry')
Page({
  data:{ people:ui.archive,selected:0,person:ui.archive[0] },
  onLoad(query={}) {
    const num=Number(query.num)
    const index=ui.archive.findIndex(p=>p.num===num)
    this.showPerson(index<0?0:index,index<0?0:Number(query.photo))
  },
  onShareAppMessage(){
    const p=this.data.person
    return ui.share('球队记忆 · '+p.num+' 号 '+p.name,'memory','&num='+p.num+(this.data.photo?'&photo='+this.data.photo:''))
  },
  select(e){ this.showPerson(Number(e.currentTarget.dataset.index)) },
  showPerson(selected,photo=0){
    const person=ui.archive[selected]
    if (!person)return
    if (!Number.isInteger(photo) || !person.pictures[photo])photo=0
    this.setData({selected,person,photo,match:duel.entry('archive',person)})
  },
  toDuel(){
    const {person,photo,match}=this.data
    duel.open(match,person.pictures[photo]===person.home)
  },
  next(){ this.showPerson((this.data.selected+1)%ui.archive.length) },
  flip(e){ if (e.detail.source==='touch') this.setData({photo:e.detail.current}) },
  tapPhoto(){ this.setData({photo:(this.data.photo+1)%this.data.person.pictures.length}) }
})
