const ui=require('../../utils/cloud')
Page({
  data:{ people:ui.archive,selected:0,person:ui.archive[0] },
  onLoad(query) {
    const num=Number(query.num)
    const index=ui.archive.findIndex(p=>p.num===num)
    this.showPerson(index<0?0:index)
  },
  onShareAppMessage(){
    const p=this.data.person
    return ui.share('球队记忆 · '+p.num+' 号 '+p.name,'memory','&num='+p.num)
  },
  select(e){ this.showPerson(Number(e.currentTarget.dataset.index)) },
  showPerson(selected){
    const person=ui.archive[selected]
    if (person) this.setData({ selected,person,photo:0 })
  },
  next(){ this.showPerson((this.data.selected+1)%ui.archive.length) },
  flip(e){ if (e.detail.source==='touch') this.setData({photo:e.detail.current}) },
  tapPhoto(){ if(this.data.person.pictures.length>1)this.setData({photo:this.data.photo?0:1}) }
})
