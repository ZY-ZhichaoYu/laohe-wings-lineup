const ui=require('../../utils/cloud')
const club=require('../../utils/club')
const model=require('../../utils/lineup')
const empty=()=>({ready:false,rows:[],bench:[],selected:null,notes:[],conflict:false,
  dirty:false,undoable:false,formation:'',message:'',error:'',saved:false})
const restricted=code=>['FORBIDDEN','LOGIN_REQUIRED','NEED_NICKNAME','PAUSED','SETUP_REQUIRED'].includes(code)
Page({
  data:{...empty(),loading:false,saving:false,team:'',title:'',formations:[],states:model.statusList,join:false},
  onLoad(options){
    this.target=options && options.team || ui.appTeam()
    if(wx.hideShareMenu)wx.hideShareMenu()
  },
  onShow(){
    const team=this.target || ui.appTeam()
    this.setData({team,title:ui.valid(team)?club.name(team):'球队'})
    return this.refresh()
  },
  onHide(){
    this.serial=(this.serial||0)+1
    this.setData({...empty(),loading:false,saving:false,join:false})
  },
  onUnload(){
    this.serial=(this.serial||0)+1
    this.clear()
  },
  onPullDownRefresh(){return this.refresh().finally(()=>wx.stopPullDownRefresh())},
  current(id){return this.serial===id && this.data.team===ui.appTeam()},
  active(){
    return this.data.ready && !this.data.saving && !this.data.loading && !this.data.conflict &&
      this.data.team===ui.appTeam()
  },
  guard(dirty){
    if(!!this.warn===dirty)return
    this.warn=dirty
    if(dirty && wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'还有调整没保存，确定离开？'})
    else if(!dirty && wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload({})
  },
  clear(){
    this.guard(false)
    this.base=this.draft=this.editor=null
    this.history=[]
  },
  locked(e){
    this.clear()
    const join=['FORBIDDEN','NEED_NICKNAME'].includes(e.code)
    const error=join?'本队认证队员和系统管理员可以调整阵容。请到「我的」查看认证，其他球队的认证不通用。':club.explain(e)
    this.setData({...empty(),error,join,saving:false,loading:false})
  },
  mine(){
    if(!this.data.join || !this.current(this.serial))return
    getApp().globalData.memberEntry=this.data.team
    wx.switchTab({url:'/pages/me/me'})
  },
  back(){
    wx.switchTab({url:'/pages/home/home'})
  },
  async refresh(discard){
    if(this.data.saving || this.data.loading)return
    const team=this.data.team
    const id=this.serial=(this.serial||0)+1
    if(!ui.valid(team) || team!==ui.appTeam()){
      this.clear()
      this.setData({...empty(),join:false,error:'当前球队已切换，请回到阵容页重新选择。'})
      return
    }
    this.setData({loading:true,join:false,error:'',saved:false})
    try{
      const response=await club.request('lineupForEdit',team)
      if(!this.current(id))return
      const fresh=response.lineup
      if(!response.editor || !model.valid(fresh,team))throw club.problem('LINEUP_UNAVAILABLE')
      const kept=this.base && this.base.team===team && this.editor===response.editor && discard!==true
      const dirty=kept && model.summary(this.base,this.draft).length>0
      const changed=kept && this.base.updatedAt!==fresh.updatedAt
      const local=dirty?model.merge(this.base,this.draft,fresh):fresh
      if(!local){
        this.render(null,{conflict:true,loading:false,saving:false,
          message:'队友改了同一处或名单有变。这些调整还没保存，请核对后读取新阵容。'})
        return
      }
      if(!kept || changed || !dirty)this.history=[]
      this.base=fresh
      this.draft=local
      this.editor=response.editor
      const pending=model.summary(fresh,local).length>0
      this.render(null,{loading:false,saving:false,conflict:false,
        message:changed && dirty?(pending?'已保留你的调整，其他变动已同步。请核对后再保存。':'云端已有这些调整。'):''})
    }catch(e){
      if(!this.current(id))return
      if(restricted(e.code))this.locked(e)
      else {
        const reason=e.code==='INVALID_LINEUP'?'阵容请求未通过校验。请重新打开小程序。'
          :e.code==='LINEUP_UNAVAILABLE'?club.explain(e):'读取失败。请检查连接后再试。'
        this.setData({loading:false,error:reason+(this.data.dirty?'未保存的调整仍留在本页。':'')})
      }
    }
  },
  async reload(){
    if(!this.data.conflict || this.data.loading || this.data.saving)return
    const serial=this.serial
    const ok=await ui.confirm('读取新阵容','读取成功后将放弃本页未保存的调整，继续吗？','读取新版')
    if(ok && this.current(serial))return this.refresh(true)
  },
  render(num,extra){
    const notes=model.summary(this.base,this.draft)
    const selected=model.all(this.draft).find(p=>p.num===num) || null
    this.guard(notes.length>0)
    this.setData({...model.pitch(this.draft),ready:true,selected,
      formations:model.formations(this.draft.starters.length),formation:this.draft.formation,
      notes,dirty:notes.length>0,undoable:this.history.length>0,error:'',saved:false,message:'',...extra})
  },
  change(next){
    if(next===this.draft)return
    this.history.push(this.draft)
    if(this.history.length>40)this.history.shift()
    this.draft=next
    this.render(null)
  },
  select(e){
    if(!this.active())return
    const num=Number(e.currentTarget.dataset.num),first=this.data.selected
    if(!model.all(this.draft).some(p=>p.num===num))return
    if(first && first.num!==num)this.change(model.swap(this.draft,first.num,num))
    else this.render(first?null:num)
  },
  cancel(){if(this.active())this.render(null)},
  chooseStatus(e){
    if(!this.active() || !this.data.selected)return
    const value=e.currentTarget.dataset.status
    if(value===this.data.selected.status){this.cancel();return}
    this.change(model.status(this.draft,this.data.selected.num,value))
  },
  chooseFormation(e){
    const value=e.currentTarget.dataset.formation
    if(!this.active() || value===this.data.formation || !this.data.formations.some(f=>f.value===value))return
    this.change({...this.draft,formation:value})
  },
  undo(){
    if(!this.active() || !this.history.length)return
    this.draft=this.history.pop()
    this.render(null)
  },
  async save(){
    if(!this.active() || !this.data.dirty || this.data.selected)return
    const serial=this.serial,team=this.data.team,notes=this.data.notes
    this.setData({saving:true,error:'',message:''})
    const detail=notes.slice(0,5).join('\n')+(notes.length>5?'\n共 '+notes.length+' 项调整':'')
    const ok=await ui.confirm('保存到'+club.name(team)+'？',detail+'\n保存后，大家在小程序和网站都能看到。','确认保存')
    if(!this.current(serial))return
    if(!ok){this.setData({saving:false});return}
    try{
      const result=await club.request('saveLineup',team,model.change(this.base,this.draft))
      if(!this.current(serial))return
      if(this.editor!==result.editor || !model.valid(result.lineup,team))throw club.problem('UNAVAILABLE')
      this.base=this.draft=result.lineup
      this.history=[]
      this.render(null,{saving:false,saved:true,message:'已保存到'+club.name(team)+'。'})
      ui.toast('阵容已保存')
    }catch(e){
      if(!this.current(serial))return
      if(restricted(e.code)){this.locked(e);return}
      this.setData({saving:false})
      if(e.code==='VERSION_CONFLICT')return this.refresh()
      this.setData({error:e.code==='INVALID_LINEUP'?club.explain(e):'没有收到保存结果。调整还在，下拉刷新可以核对云端。'})
    }
  }
})
