const ui=require('../../utils/cloud')
const club=require('../../utils/club')
const ratings=['5 分','4 分','3 分','2 分','1 分']
const newIdentity=()=>({firstName:'',firstPhoto:'',readingPhoto:false})
const blank=()=>({text:'',subject:0,stars:0,reply:'',id:'',owner:'',op:'post',hint:'',nonce:club.nonce()})
Page({
  data:{
    sandbox:require('../../generated/channel').sandbox,
    teamList:ui.teamList,team:'wings-8',scope:'public',allowed:false,loading:false,saving:false,
    connected:false,me:null,paused:false,items:[],avatars:{},brokenPhotos:{},before:'',ratings,
    choices:['给球队留言'],draft:blank(),error:'',captain:false,selected:null,
    pending:'',badgeTeam:'',teamName:'',...newIdentity()
  },
  onShow(){
    ui.selectTab(this,1)
    const app=getApp()
    const target=ui.appTeam()
    const shared=app.globalData.publicBoard===target
    const privateEntry=!shared && app.globalData.teamBoard===target
    app.globalData.publicBoard=''
    app.globalData.teamBoard=''
    if(shared && this.data.scope!=='public')this.clearDiscussion('public')
    if(privateEntry){
      this.clearDiscussion('team')
      this.setData({team:target,draft:blank()})
    }
    return this.load()
  },
  onHide(){this.clearDiscussion(this.data.scope)},
  clearDiscussion(scope){
    this.serial=(this.serial||0)+1
    this.members=[]
    const clear={scope,items:[],avatars:{},brokenPhotos:{},selected:null,before:'',connected:false,allowed:false,me:null,
      saving:false,loading:false,captain:false,badgeTeam:'',pending:'',error:'',...newIdentity()}
    if(this.data.scope==='team')clear.draft=blank()
    this.setData(clear)
  },
  onShareAppMessage(){
    return {...ui.share(club.name(ui.appTeam())+' · 来球迷区聊球','board'),imageUrl:'/generated/board-cover.jpg'}
  },
  onPullDownRefresh(){this.load().finally(()=>wx.stopPullDownRefresh())},
  chooseTeam(e){
    const team=e.currentTarget.dataset.team
    if(!ui.valid(team) || team===this.data.team || this.data.saving)return
    return this.leaveDraft(()=>{ui.setTeam(team);this.setData({scope:'public',draft:blank()});return this.load()})
  },
  scope(e){
    const next=e.currentTarget.dataset.scope
    if(!['public','team'].includes(next) || next===this.data.scope || this.data.saving)return
    return this.leaveDraft(()=>{this.setData({scope:next,draft:blank(),selected:null});return this.load()})
  },
  async leaveDraft(task){
    if(this.data.readingPhoto || this.data.saving)return
    const serial=this.serial
    const {text,subject}=this.data.draft
    if((text || subject) && !await ui.confirm('离开当前讨论','切换后未发布的草稿将清空。','切换'))return
    if(this.serial===serial && !this.data.saving && !this.data.readingPhoto)return task()
  },
  async load(more=false){
    if(this.data.saving || this.data.readingPhoto || more===true && (this.data.loading || !this.data.before))return
    const team=ui.appTeam(), keep=more===true && this.data.team===team
    const scope=this.data.team===team?this.data.scope:'public'
    const serial=this.serial=(this.serial||0)+1
    const start=keep?this.data.before:''
    this.setData({team,scope,teamName:club.name(team),loading:true,error:'',selected:null,
      ...(this.data.team!==team?{draft:blank()}:{}),
      ...(this.data.team!==team || scope==='team'?newIdentity():{}),
      ...(!keep?{items:[],avatars:{},brokenPhotos:{},before:'',connected:false,allowed:false}: {})})
    const fresh=()=>serial===this.serial && ui.appTeam()===team
    try{
      const info=await club.request('hello',team)
      if(!fresh())return
      const me=club.display(info.me)
      const allowed=scope==='public' || !!(me && info.teamReader)
      this.members=info.members
      const prior=this.data.draft.owner
      const resetDraft=!allowed || prior && (!me || prior!==me.code) || scope==='team' && info.paused
      const metaPatch={me,connected:true,allowed,paused:!!info.paused,captain:!!info.captain,
        ...(resetDraft?{draft:blank()}:{}),
        ...(me?newIdentity():{}),
        pending:info.pending?club.name(info.pending.team)+' · '+club.label(info.pending):'',
        badgeTeam:info.me && info.me.badge?info.me.badge.team:'',
        choices:['给球队留言'].concat(info.members.map(club.label))}
      if(!allowed){this.setData({...metaPatch,loading:false,items:[],avatars:{},before:''});return}
      this.setData(metaPatch)
      const next=await club.request('feed',team,{scope,before:start})
      if(!fresh())return
      const avatars=Object.assign({},keep?this.data.avatars:{},next.avatars||{})
      const items=keep?this.data.items.slice():[]
      for(const row of next.items)if(!items.some(i=>i.id===row.id))items.push(club.message(row,avatars))
      this.setData({items,avatars,before:next.before,loading:false})
    }catch(e){
      if(!fresh())return
      this.setData({loading:false,connected:false,allowed:false,items:[],before:'',avatars:{},error:club.explain(e),
        ...(scope==='team'?{draft:blank(),me:null,pending:'',captain:false}: {})})
    }
  },
  more(){this.load(true)},
  reset(){this.setData({draft:blank(),error:''})},
  write(e){if(!this.data.saving)this.setData({'draft.text':e.detail.value,'draft.owner':this.data.me?this.data.me.code:''})},
  writeName(e){if(!this.data.saving && !this.data.me)this.setData({firstName:e.detail.value})},
  async chooseAvatar(e){
    const path=e.detail.avatarUrl
    if(!path || this.data.me || this.data.scope!=='public' || !this.data.connected || !this.data.allowed || this.data.saving || this.data.readingPhoto)return
    const serial=this.serial
    this.setData({readingPhoto:true,error:''})
    try{
      const firstPhoto=await club.avatar(this,path)
      if(this.serial===serial)this.setData({firstPhoto})
    }catch(e){if(this.serial===serial)this.setData({error:club.explain({code:'AVATAR'})})}
    finally{if(this.serial===serial)this.setData({readingPhoto:false})}
  },
  removeAvatar(){if(!this.data.saving && !this.data.readingPhoto)this.setData({firstPhoto:''})},
  pickSubject(e){
    const index=Number(e.detail.value)
    if(!this.data.saving && Number.isInteger(index) && this.data.choices[index])this.setData({'draft.subject':index})
  },
  pickStars(e){
    const index=Number(e.detail.value)
    if(!this.data.saving && Number.isInteger(index) && ratings[index])this.setData({'draft.stars':index})
  },
  me(){
    const app=getApp()
    app.globalData.memberEntry=this.data.scope==='team' && !this.data.allowed?this.data.team:''
    wx.switchTab({url:'/pages/me/me',fail:()=>{app.globalData.memberEntry=''}})
  },
  about(){wx.navigateTo({url:'/pages/about/about'})},
  copy(){if(this.data.me)wx.setClipboardData({data:this.data.me.code})},
  myTeam(){
    const team=this.data.badgeTeam
    if(!ui.valid(team) || team===this.data.team || this.data.saving)return
    ui.setTeam(team)
    this.clearDiscussion('team')
    this.setData({team,draft:blank()})
    return this.load()
  },
  async refreshAfterDenial(err){
    if(!['MEMBERS_ONLY','PAUSED','LOGIN_REQUIRED','NEED_NICKNAME','FORBIDDEN'].includes(err.code))return false
    this.setData({saving:false})
    if(this.data.scope==='team')this.clearDiscussion('team')
    await this.load()
    return true
  },
  async send(e){
    const {team,scope,me,draft,paused,saving,loading,connected,allowed,readingPhoto}=this.data
    if(!connected || !allowed || saving || loading || paused || readingPhoto || ui.appTeam()!==team)return
    if(!me && (scope!=='public' || !['post','reply'].includes(draft.op)))return
    const fields=e && e.detail && e.detail.value || {}
    const nickname=String(typeof fields.nickname==='string'?fields.nickname:this.data.firstName).trim()
    if(!me && !nickname){
      this.setData({error:'点昵称框选择微信昵称，或填写朋友熟悉的名字。'})
      wx.pageScrollTo({scrollTop:0,duration:180})
      return
    }
    const serial=this.serial
    const fresh=()=>serial===this.serial && ui.appTeam()===team
    const subject=this.members[draft.subject-1]
    if(draft.op==='post' && draft.subject && !subject)return this.setData({error:club.explain({code:'TARGET'})})
    const text=(typeof fields.text==='string'?fields.text:draft.text).trim()
    if(!text && !(draft.op==='post' && subject || draft.op==='edit' && draft.score))return ui.toast('写一句再发吧')
    this.setData({saving:true,error:'','draft.text':text})
    const input={scope,text,nonce:draft.nonce}
    if(draft.op==='post' && subject){input.person=subject.person;input.rating=5-draft.stars}
    if(draft.id)input.id=draft.id
    if(draft.reply)input.reply=draft.reply
    if(draft.score)input.rating=5-draft.stars
    let savedProfile=false
    try{
      if(!me){
        // A different device may already have confirmed a name. Never silently
        // rename that profile or publish this draft under an unexpected name.
        const current=await club.request('hello',team)
        if(!fresh())return
        if(current.paused)throw club.problem('PAUSED')
        if(current.me){
          this.setData({saving:false,me:club.display(current.me),'draft.owner':current.me.code,
            ...newIdentity(),error:'已有球队名片，请核对署名后再发布。'})
          return
        }
        const data={nickname}
        if(this.data.firstPhoto)data.avatar=this.data.firstPhoto
        const result=await club.request('saveProfile',team,data)
        if(!fresh())return
        if(!result.me || !result.me.code)throw club.problem('UNAVAILABLE')
        savedProfile=true
        const author=club.display(result.me)
        this.setData({me:{...author,avatar:this.data.firstPhoto || author.avatar},
          'draft.owner':author.code,...newIdentity()})
      }
      await club.request(draft.op,team,input)
      if(!fresh())return
      this.setData({saving:false,draft:blank()})
      // The new post is committed even if refreshing its thread fails.
      ui.toast(this.data.sandbox?'仅本机可见':draft.op==='edit'?'已保存':'已发布')
      await this.load()
    }catch(err){
      if(!fresh())return
      if(await this.refreshAfterDenial(err) || !fresh())return
      this.setData({saving:false,error:(savedProfile?'名片已保存。':'')+club.explain(err)})
      wx.pageScrollTo({scrollTop:0,duration:180})
    }
  },
  async startResponse(event){
    if(this.data.saving || this.data.readingPhoto || !this.data.connected || this.data.paused || !this.data.allowed)return
    const {op,id,reply}=event.currentTarget.dataset
    if(!this.data.me && !(op==='reply' && this.data.scope==='public'))return
    const row=this.data.items.find(item=>item.id===id)
    const chosen=reply && row?row.replies.find(r=>r.id===reply):row
    if(!chosen)return
    if(['reply','edit'].includes(op)){
      return this.leaveDraft(()=>{
        const edit=op==='edit'
        const draft={...blank(),op,id,reply:reply||'',owner:this.data.me?this.data.me.code:'',
          hint:edit?'修改发言，保留原署名':'回复 '+chosen.author.nickname,
          text:edit?chosen.text:'',score:!!(edit && chosen.rating),stars:edit&&chosen.rating?5-chosen.rating:0}
        this.setData({draft,error:''})
        wx.pageScrollTo({selector:'#compose',duration:180})
      })
    }
    if(!['report','remove'].includes(op))return
    const report=op==='report'
    const scope=this.data.scope,team=this.data.team,serial=this.serial
    if(!await ui.confirm(report?'举报发言':chosen.mine?'删除发言':'隐藏发言',
      report?'负责处理举报的人会看到这条发言和你的短号。':reply?'确定处理这条回复？':'主帖和下面的回复将一起隐藏。'))return
    if(this.serial!==serial || this.data.scope!==scope || this.data.team!==team || this.data.saving)return
    this.setData({saving:true})
    try {
      await club.request(op,team,{scope,id,reply:reply||''})
      if(this.serial!==serial)return
      this.setData({saving:false})
      if(!this.data.connected)return
      if(this.data.draft.id===id)this.reset()
      ui.toast(report?'举报已提交':'已处理')
      await this.load()
    }catch(e){
      if(this.serial!==serial || await this.refreshAfterDenial(e) || this.serial!==serial)return
      this.setData({saving:false,error:club.explain(e)})
    }
  },
  async profile(e){
    const code=e.currentTarget.dataset.code
    const serial=this.serial
    try {
      const info=await club.request('profile',this.data.team,{code})
      if(this.serial===serial)this.setData({selected:club.display(info.profile)})
    }catch(e){if(this.serial===serial)ui.toast(club.explain(e))}
  },
  dismiss(){this.setData({selected:null})},
  stop(){},
  photoError(e){
    const file=e.currentTarget.dataset.file
    if(file && !this.data.brokenPhotos[file])this.setData({brokenPhotos:{...this.data.brokenPhotos,[file]:true}})
  },
  preview(e){
    const {file,id,reply}=e.currentTarget.dataset
    const path=ui.imageRef(file)
    if (!path || path.indexOf('/uploads/reviews/club-')<=0 || this.data.brokenPhotos[file]) return
    const post=id && this.data.items.find(i=>i.id===id)
    const owner=post && reply ? (post.replies||[]).find(r=>r.id===reply) : post
    const list=owner && Array.isArray(owner.photos)
      ? owner.photos.map(ui.imageRef).filter(p=>p && p.indexOf('/uploads/reviews/club-')>0 && !this.data.brokenPhotos[p])
      : []
    const urls=list.includes(path)?list:[path]
    wx.previewImage({current:path,urls})
  }
})
