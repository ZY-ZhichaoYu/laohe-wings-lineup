'use strict'
// Use the same joint animation, perspective and net physics as the web game.
// Rendering is disposable. The page owns scoring and can always run without 2D.
const Pitch=require('../generated/penalty-pitch')

class Field {
  constructor(page) {
    this.page=page
    this.sequence=0
  }
  mount() {
    if(this.mounted || this.loading || !wx.createSelectorQuery || !wx.createOffscreenCanvas)return
    this.loading=true
    const id=this.sequence
    try {
      wx.createSelectorQuery().in(this.page).select('#pk-pitch').fields({node:true,size:true}).exec(rows=>{
        if(id!==this.sequence)return
        this.loading=false
        const node=rows && rows[0] && rows[0].node
        if(!node || !node.requestAnimationFrame || !this.page.visible)return
        try {
          if(!this.layer)this.layer=Pitch.backdrop('',wx.createOffscreenCanvas({type:'2d',width:960,height:540}))
          this.pitch=new Pitch(node,{platform:node,layer:this.layer,clock:()=>Date.now(),
            active:()=>this.page.visible && id===this.sequence,onError:()=>this.close()})
          this.mounted=true
          this.idle()
          if(this.mounted)this.page.setData({animated:true})
        } catch(err){this.close()}
      })
    }catch(err){this.close()}
  }
  close(){
    this.sequence++
    if(this.pitch)this.pitch.stop()
    this.mounted=false
    this.loading=false
    this.pitch=null
    if(this.page.visible && this.page.data.animated)this.page.setData({animated:false})
  }
  idle(){
    if(!this.pitch)return
    const d=this.page.data
    const side=1-d.kicker
    const quick=d.mode===2
    try{
      if(d.shot>=0){
        this.pitch.stop()
        this.pitch.render(d.pair[side],side,{shot:d.shot,dive:d.dive<0?null:d.dive},1.22)
      }else this.pitch.idle(d.pair[side],side,quick?d.cue+1:1,quick)
    }catch(err){this.close()}
  }
  play(shot,dive,done){
    if(!this.pitch)return false
    const d=this.page.data,side=1-d.kicker
    try {
      this.pitch.play(d.pair[side],side,{shot,dive:dive<0?null:dive},()=>{
        if(this.page.haptic && wx.vibrateShort)wx.vibrateShort({type:shot===dive?'light':'medium',fail(){}})
      },done)
      return true
    }catch(err){this.close();return false}
  }
}
module.exports=Field
