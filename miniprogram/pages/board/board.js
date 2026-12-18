const ui=require('../../utils/cloud')
const club=require('../../utils/club')
const ratings=['5 分','4 分','3 分','2 分','1 分']
const blank=()=>({text:'',subject:0,stars:0,reply:'',id:'',owner:'',op:'post',hint:'',nonce:club.nonce()})
Page({
  data:{
    sandbox:require('../../generated/channel').sandbox,
    teamList:ui.teamList,team:'wings-8',scope:'public',allowed:false,loading:false,saving:false,
    connected:false,me:null,paused:false,items:[],avatars:{},before:'',ratings,
    choices:['给球队留言'],draft:blank(),error:'',captain:false,selected:null
  },
  onShow(){
    ui.selectTab(this,1)
    const app=getApp()
    const shared=app.globalData.publicBoard===ui.appTeam()
    app.globalData.publicBoard=''
    if(shared && this.data.scope!=='public')this.clearDiscussion('public')
    this.load()
  },
  onHide(){this.clearDiscussion(this.data.scope)},
  clearDiscussion(scope){
    this.serial=(this.serial||0)+1
    const clear={scope,items:[],avatars:{},selected:null,before:'',connected:false,allowed:false,me:null}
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
    this.leaveDraft(()=>{ui.setTeam(team);this.setData({scope:'public',draft:blank()});this.load()})
  },
  scope(e){
    const next=e.currentTarget.dataset.scope
    if(!['public','team'].includes(next) || next===this.data.scope || this.data.saving)return
    this.leaveDraft(()=>{this.setData({scope:next,draft:blank(),selected:null});this.load()})
  },
  async leaveDraft(task){
    if(this.data.draft.text && !await ui.confirm('离开当前讨论','切换后未发布的草稿将清空。','切换'))return
    task()
  },
  async load(more=false){
    if(this.data.saving || more===true && (this.data.loading || !this.data.before))return
    const team=ui.appTeam(), keep=more===true && this.data.team===team
    const scope=this.data.team===team?this.data.scope:'public'
    const serial=this.serial=(this.serial||0)+1
    if(this.data.team!==team)this.setData({draft:blank()})
    const start=keep?this.data.before:''
    this.setData({team,scope,loading:true,error:'',selected:null,
      ...(!keep?{items:[],avatars:{},before:'',connected:false,allowed:false}: {})})
    const fresh=()=>serial===this.serial && ui.appTeam()===team
    try{
      const info=await club.request('hello',team)
      if(!fresh())return
      const me=club.display(info.me)
      const allowed=scope==='public'||info.teamReader
      this.members=info.members
      if(!allowed || !me || this.data.draft.owner && this.data.draft.owner!==me.code) this.setData({draft:blank()})
      this.setData({me,connected:true,allowed,paused:info.paused,captain:info.captain,
        choices:['给球队留言'].concat(info.members.map(club.label))})
      if(!allowed){this.setData({loading:false,items:[],avatars:{},before:''});return}
      const next=await club.request('feed',team,{scope,before:start})
      if(!fresh())return
      const avatars=Object.assign({},keep?this.data.avatars:{},next.avatars||{})
      const items=keep?this.data.items.slice():[]
      for(const row of next.items)if(!items.some(i=>i.id===row.id))items.push(club.message(row,avatars))
      this.setData({items,avatars,before:next.before,loading:false})
    }catch(e){
      if(!fresh())return
      this.setData({loading:false,connected:false,allowed:false,items:[],before:'',avatars:{},error:club.explain(e)})
    }
  },
  more(){this.load(true)},
  reset(){this.setData({draft:blank(),error:''})},
  write(e){this.setData({'draft.text':e.detail.value})},
  pickSubject(e){this.setData({'draft.subject':Number(e.detail.value)})},
  pickStars(e){this.setData({'draft.stars':Number(e.detail.value)})},
  me(){wx.switchTab({url:'/pages/me/me'})},
  async send(){
    const {team,scope,me,draft,paused,saving,loading,connected,allowed}=this.data
    if(!connected || !me || !allowed || saving || loading || paused)return
    const subject=this.members[draft.subject-1]
    const text=draft.text.trim()
    if(!text && !(draft.op==='post' && subject || draft.op==='edit' && draft.score))return ui.toast('写一句再发吧')
    this.setData({saving:true,error:''})
    const input={scope,text,nonce:draft.nonce}
    if(draft.op==='post' && subject){input.person=subject.person;input.rating=5-draft.stars}
    if(draft.id)input.id=draft.id
    if(draft.reply)input.reply=draft.reply
    if(draft.score)input.rating=5-draft.stars
    try{
      await club.request(draft.op,team,input)
      this.setData({saving:false,draft:blank()})
      if(!this.data.connected)return
      ui.toast(this.data.sandbox?'仅本机可见':draft.op==='edit'?'已保存':'已发布')
      await this.load()
    }catch(e){this.setData({saving:false,error:club.explain(e)})}
  },
  async startResponse(event){
    if(this.data.saving || !this.data.me)return
    const {op,id,reply}=event.currentTarget.dataset
    const row=this.data.items.find(item=>item.id===id)
    const chosen=reply && row?row.replies.find(r=>r.id===reply):row
    if(!chosen)return
    if(['reply','edit'].includes(op)){
      this.leaveDraft(()=>{
        const edit=op==='edit'
        const draft={...blank(),op,id,reply:reply||'',owner:this.data.me.code,
          hint:edit?'修改发言，保留原署名':'回复 '+chosen.author.nickname,
          text:edit?chosen.text:'',score:!!(edit && chosen.rating),stars:edit&&chosen.rating?5-chosen.rating:0}
        this.setData({draft,error:''})
        wx.pageScrollTo({selector:'#compose',duration:180})
      })
      return
    }
    if(!['report','remove'].includes(op))return
    const report=op==='report'
    const scope=this.data.scope,team=this.data.team
    if(!await ui.confirm(report?'举报发言':chosen.mine?'删除发言':'隐藏发言',
      report?'队长会看到该发言及你的球队短号。':reply?'确定处理这条回复？':'主帖和下面的回复将一起隐藏。'))return
    if(this.data.scope!==scope || this.data.team!==team || this.data.saving)return
    this.setData({saving:true})
    try {
      await club.request(op,team,{scope,id,reply:reply||''})
      this.setData({saving:false})
      if(!this.data.connected)return
      if(this.data.draft.id===id)this.reset()
      ui.toast(report?'已提交给队长':'已处理')
      await this.load()
    }catch(e){this.setData({saving:false,error:club.explain(e)})}
  },
  async profile(e){
    const code=e.currentTarget.dataset.code
    const serial=this.serial
    try {
      const info=await club.request('profile',this.data.team,{code})
      if(this.serial===serial)this.setData({selected:club.display(info.profile)})
    }catch(e){ui.toast(club.explain(e))}
  },
  dismiss(){this.setData({selected:null})},
  stop(){},
  preview(e){
    const path=ui.imageRef(e.currentTarget.dataset.file)
    if (path && path.indexOf('/uploads/reviews/club-')>0) wx.previewImage({urls:[path]})
  }
})
