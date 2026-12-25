'use strict'
const ui=require('../../utils/cloud')
const club=require('../../utils/club')
const model=require('../../utils/lineup')

// This page handles one public team proposal. Only the controller holds a
// member code, the comparison versions and any unsubmitted changes.
const empty=()=>({ready:false,loading:false,saving:false,editing:false,conflict:false,
  dirty:false,undoable:false,hasTrial:false,selected:null,rows:[],bench:[],notes:[],
  updated:'',formation:'',label:'',error:'',message:'',canTrial:false,teamReader:false})
const restricted=code=>['MEMBERS_ONLY','FORBIDDEN','LOGIN_REQUIRED','ACCOUNT_REQUIRED','NEED_NICKNAME','PAUSED'].includes(code)
function actor(info,team){
  const p=info && info.me
  return p && p.code && p.badge && p.badge.team===team && info.canTrial===true && !info.paused?p.code:''
}
function read(value,team){
  if(!model.validRoster(value,team) || !Number.isFinite(Date.parse(value.updatedAt)) ||
     model.all(value).some(p=>p.num<0 || p.num>999 || !p.name.trim() || p.name.length>32)){
    throw club.problem('LINEUP_UNAVAILABLE')
  }
  const clean=p=>({num:p.num,name:p.name})
  return {team,formation:value.formation,updatedAt:value.updatedAt,
    starters:value.starters.map(clean),bench:value.bench.map(clean)}
}
const trialOf=(value,team)=>value===null?null:read(value,team)
function sameRoster(a,b){
  const names=new Map(model.all(a).map(p=>[p.num,p.name]))
  return names.size===model.all(b).length && model.all(b).every(p=>names.get(p.num)===p.name)
}
function stamp(trial){
  if(!trial)return ''
  const date=new Date(trial.updatedAt)
  const pad=n=>('0'+n).slice(-2)
  return date.getFullYear()+'/'+pad(date.getMonth()+1)+'/'+pad(date.getDate())+' '+pad(date.getHours())+':'+pad(date.getMinutes())
}
function field(lineup){
  return {...model.pitch(lineup),formation:lineup.formation,label:ui.humanFormation(lineup.formation)}
}
function publicField(trial){
  return {hasTrial:!!trial,updated:stamp(trial),
    ...(trial?field(trial):{rows:[],bench:[],formation:'',label:''})}
}
Page({
  data:{...empty(),team:'',title:'',formations:[]},
  onLoad(options={}){
    this.target=options.team===undefined?ui.appTeam():ui.valid(options.team)?options.team:''
  },
  onShow(){
    if(this.target===undefined)this.target=ui.appTeam()
    this.hidden=false
    this.setData({team:this.target,title:ui.valid(this.target)?club.name(this.target):'球队'})
    return this.refresh()
  },
  onHide(){
    this.stopWatch()
    this.hidden=true
    this.serial=(this.serial||0)+1
    this.actor=''
    this.setData(empty())
  },
  onUnload(){
    this.stopWatch()
    this.hidden=true
    this.serial=(this.serial||0)+1
    this.clear()
    this.live=this.actor=null
  },
  onPullDownRefresh(){return this.refresh().finally(()=>wx.stopPullDownRefresh())},
  onShareAppMessage(){
    const team=ui.appTeam()
    return {...ui.share(club.name(team)+' · 看看球队试排','trial'),imageUrl:'/generated/board-cover.jpg'}
  },
  current(id){
    if(this.hidden || id!==this.serial)return false
    if(this.target===ui.appTeam() && this.data.team===this.target)return true
    this.stopWatch()
    this.serial++
    this.clear()
    this.live=this.actor=null
    this.setData({...empty(),error:'球队已切换，请返回阵容页重新选择。'})
    return false
  },
  idle(){return this.current(this.serial) && !this.data.saving && !this.data.loading},
  stopWatch(){
    if(this.timer!=null)clearInterval(this.timer)
    this.timer=this.pollToken=null
  },
  viewing(id){
    return this.current(id) && this.data.ready && !this.session && !this.data.editing &&
      !this.data.loading && !this.data.saving && !this.data.conflict
  },
  watch(){
    this.stopWatch()
    const id=this.serial
    if(!this.viewing(id))return
    this.timer=setInterval(async()=>{
      if(!this.viewing(id))return
      // The cloud call cannot be aborted. A slow tick expires independently
      // of the next tick and can never repaint a newer view or a local draft.
      const token=this.pollToken={},started=Date.now()
      try{
        const response=await club.request('getTrial',this.target)
        if(token!==this.pollToken || !this.viewing(id) || Date.now()-started>=15000)return
        const live=trialOf(response.trial,this.target)
        if(!live && !this.live || live && this.live && Date.parse(live.updatedAt)<=Date.parse(this.live.updatedAt))return
        this.live=live
        this.setData({...publicField(live),message:'',error:''})
      }catch(_){ /* Keep the last verified public lineup until a good reply. */ }
    },30000)
    if(this.timer && this.timer.unref)this.timer.unref()
  },
  guard(dirty){
    if(!!this.warn===dirty)return
    this.warn=dirty
    if(dirty && wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'试排还没同步，确定离开？'})
    if(!dirty && wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload({})
  },
  clear(){
    this.session=null
    this.guard(false)
  },
  publishView(message='',extra){
    const trial=this.live
    const canTrial=extra && extra.canTrial!==undefined?extra.canTrial:this.data.canTrial
    const teamReader=extra && extra.teamReader!==undefined?extra.teamReader:this.data.teamReader
    this.clear()
    this.setData({...empty(),canTrial,teamReader,ready:true,...publicField(trial),message})
    this.watch()
  },
  async refresh(afterConflict=false){
    if(this.hidden || this.data.loading || this.data.saving)return
    this.stopWatch()
    const team=this.target,id=this.serial=(this.serial||0)+1
    if(!this.current(id))return
    this.setData({...empty(),loading:true})
    this.actor=''
    // A failed identity request must not make the public trial disappear.
    const [response,info]=await Promise.all([
      club.request('getTrial',team).catch(error=>({error})),
      club.request('hello',team).catch(()=>null)
    ])
    if(!this.current(id))return
    this.actor=actor(info,team)
    const canTrial=!!this.actor,teamReader=!!(info && info.me && info.teamReader===true)
    if(info && this.session && this.actor!==this.session.owner)this.clear()
    try{
      if(response.error)throw response.error
      this.live=trialOf(response.trial,team)
      if(this.session && canTrial){this.setData({canTrial,teamReader});return this.readEditor(id,afterConflict===true)}
      // Keep a draft in memory on a temporary identity failure, out of the
      // rendered page until its original owner is verified again.
      if(this.session){
        this.setData({canTrial,teamReader,loading:false,error:'暂时无法核对身份。草稿仍在，请下拉重试。'})
        return
      }
      this.publishView(!info?'身份暂时无法核对，下拉可重试。':info.paused?'球队暂时只读。':'',{canTrial,teamReader})
    }catch(e){
      this.setData({canTrial,teamReader,loading:false,error:club.explain(e)+(this.session?' 草稿仍在，请下拉重试。':'')})
    }
  },
  edit(){
    if(!this.idle() || !this.data.ready || !this.data.canTrial || !this.actor || this.session)return
    this.stopWatch()
    this.setData({loading:true,error:'',message:''})
    return this.readEditor(++this.serial)
  },
  async readEditor(id,afterConflict=false){
    const team=this.target
    try{
      const result=await club.request('trialForEdit',team)
      if(!this.current(id))return
      if(result.editor!==this.actor)throw club.problem('MEMBERS_ONLY')
      const official=read(result.lineup,team)
      const trial=trialOf(result.trial,team)
      if(trial && !sameRoster(official,trial))throw club.problem('LINEUP_UNAVAILABLE')
      this.live=trial
      const base=trial || official
      const old=this.session
      const dirty=old && model.order(old.base)!==model.order(old.draft)
      if(old && !dirty && trial && !old.trialAt){
        this.publishView('已有队员同步了第一版，当前显示云端试排。')
        return
      }
      if(dirty && trial && sameRoster(old.draft,trial) && model.order(trial)===model.order(old.draft)){
        this.publishView('云端已同步这些调整。')
        return
      }
      if(dirty && (!sameRoster(old.base,base) || model.order(old.base)!==model.order(base))){
        this.render({conflict:true,message:'队友已更新试排或名单，你的调整还在，没有覆盖云端。'})
        return
      }
      const trialAt=trial?trial.updatedAt:''
      const changed=dirty && (old.baseAt!==official.updatedAt || old.trialAt!==trialAt)
      this.session={owner:this.actor,baseAt:official.updatedAt,trialAt,base,
        draft:dirty?old.draft:base,history:dirty?old.history:[]}
      this.render({message:changed || afterConflict?'云端已更新，请核对后再同步。':''})
    }catch(e){
      if(!this.current(id))return
      if(restricted(e.code))return this.lock(e)
      this.setData({loading:false,error:club.explain(e)+(this.session?' 草稿仍在，请下拉重试。':'')})
      this.watch()
    }
  },
  lock(e){
    this.actor=''
    this.setData({canTrial:false,teamReader:false})
    this.publishView(e.code==='PAUSED'?club.explain(e):'身份或队员认证已变更。当前只能查看试排。')
  },
  render(extra={}){
    const {base,draft,history}=this.session
    const notes=model.summary(base,draft)
    this.guard(notes.length>0)
    this.setData({...field(draft),ready:true,editing:true,loading:false,saving:false,
      updated:stamp(this.live),hasTrial:!!this.live,formations:model.formations(draft.starters.length),
      notes,dirty:!!notes.length,undoable:!!history.length,selected:null,message:'',error:'',conflict:false,...extra})
  },
  active(){
    return this.idle() && this.data.editing && !this.data.conflict && this.data.canTrial &&
      !!this.session && this.session.owner===this.actor
  },
  change(next){
    const s=this.session
    if(!this.active() || next===s.draft)return
    s.history.push(s.draft)
    if(s.history.length>40)s.history.shift()
    s.draft=next
    this.render()
  },
  select(e){
    if(!this.active())return
    const num=Number(e.currentTarget.dataset.num),selected=this.data.selected
    const p=model.all(this.session.draft).find(p=>p.num===num)
    if(!p)return
    if(selected && selected.num!==num)this.change(model.swap(this.session.draft,selected.num,num))
    else this.setData({selected:selected?null:p})
  },
  cancel(){if(this.active())this.setData({selected:null})},
  chooseFormation(e){
    const formation=e.currentTarget.dataset.formation
    if(this.active() && formation!==this.data.formation && this.data.formations.some(f=>f.value===formation)){
      this.change({...this.session.draft,formation})
    }
  },
  undo(){
    if(!this.active() || !this.session.history.length)return
    this.session.draft=this.session.history.pop()
    this.render()
  },
  async discard(){
    if(!this.idle() || !this.session)return
    const id=this.serial
    if(this.warn && !await ui.confirm('退出试排编辑','将放弃本页未同步的调整，回到大家看到的版本。','放弃调整'))return
    if(this.current(id) && this.idle())this.publishView()
  },
  async save(){
    if(!this.active() || this.data.selected || (!this.data.dirty && this.data.hasTrial))return
    const id=++this.serial,team=this.target
    const {draft,baseAt,trialAt,owner}=this.session
    this.setData({saving:true,error:'',message:''})
    const ok=await ui.confirm('同步到'+club.name(team)+'？','所有人都能在网站和小程序看到这份试排。正式阵容和球员状态保持原样。','确认同步')
    if(!this.current(id))return
    if(!ok){this.setData({saving:false});return}
    try{
      const info=await club.request('hello',team)
      if(!this.current(id))return
      if(info.paused)throw club.problem('PAUSED')
      if(actor(info,team)!==owner)throw club.problem('MEMBERS_ONLY')
      const trialData={baseUpdatedAt:baseAt,baseTrialAt:trialAt,formation:draft.formation,
        starters:draft.starters.map(p=>p.num),bench:draft.bench.map(p=>p.num)}
      const result=await club.request('saveTrial',team,{trialData})
      if(!this.current(id))return
      if(result.editor!==owner)throw club.problem('MEMBERS_ONLY')
      const synced=read(result.trial,team)
      if(!sameRoster(draft,synced) || model.order(draft)!==model.order(synced))throw club.problem('UNAVAILABLE')
      this.live=synced
      this.publishView('已同步到网站和小程序。')
    }catch(e){
      if(!this.current(id))return
      if(restricted(e.code))return this.lock(e)
      this.setData({saving:false})
      if(e.code==='VERSION_CONFLICT')return this.refresh(true)
      this.setData({error:e.code==='INVALID_LINEUP'?club.explain(e):'暂未确认同步结果，请下拉核对。你的调整仍在。'})
    }
  },
  board(e){
    const team=this.target,inside=e.currentTarget.dataset.scope==='team'
    if(!this.idle() || this.session || inside && !this.data.teamReader)return
    const app=getApp().globalData
    app.publicBoard=inside?'':team
    app.teamBoard=inside?team:''
    wx.switchTab({url:'/pages/board/board',fail(){app.publicBoard=app.teamBoard=''}})
  },
  mine(){
    if(!this.idle() || this.session)return
    const app=getApp().globalData
    app.memberEntry=this.target
    wx.switchTab({url:'/pages/me/me',fail(){app.memberEntry=''}})
  },
  async back(){
    if(this.data.saving || this.hidden)return
    const id=this.serial
    if(this.warn && !await ui.confirm('返回正式阵容','未同步的试排调整会丢失，确定返回？','返回'))return
    if(this.serial!==id || this.hidden)return
    this.clear()
    wx.switchTab({url:'/pages/home/home'})
  }
})
