const ui=require('../../utils/cloud')
const club=require('../../utils/club')
Page({
  data:{sandbox:require('../../generated/channel').sandbox,teamList:ui.teamList,team:'wings-8',loading:true,connected:false,editing:false,saving:false,
    person:null,pending:'',error:'',photo:'',nickname:'',memberIndex:-1,members:[],claiming:false,captain:false},
  onShow(){ ui.selectTab(this,3); this.load() },
  onPullDownRefresh(){ this.load().finally(()=>wx.stopPullDownRefresh()) },
  onHide(){ this.serial=(this.serial||0)+1;this.setData({queue:null,checking:false}) },
  async load(){
    if(this.data.saving)return
    const team=ui.appTeam()
    const serial=this.serial=(this.serial||0)+1
    this.setData({team,teamName:club.name(team),error:'',loading:true,queue:null,checking:false})
    try {
      const result=await club.request('hello',team)
      if(serial!==this.serial)return
      const person=club.display(result.me)
      const pending=result.pending
      this.pendingTeam=pending && pending.team
      this.people=result.members
      this.setData({connected:true,loading:false,person,
        pending:pending ? club.name(pending.team)+' · '+club.label(pending) : '',
        captain:!!result.captain,paused:!!result.paused,memberIndex:-1,members:result.members.map(club.label),
        nickname:person?person.nickname:'',photo:person?person.avatar:'',editing:!person,claiming:false})
      this.newPhoto=undefined
    } catch(e) {
      if(serial===this.serial)this.setData({loading:false,connected:false,person:null,error:club.explain(e),editing:false})
    }
  },
  edit(){
    const p=this.data.person
    this.newPhoto=undefined
    this.setData({editing:true,claiming:false,photo:p.avatar,nickname:p.nickname,error:''})
  },
  cancel(){ this.newPhoto=undefined; this.setData({editing:false,claiming:false,error:''}) },
  async chooseAvatar(e){
    const path=e.detail.avatarUrl
    if(!path || this.data.saving)return
    this.setData({saving:true,error:''})
    try {
      this.newPhoto=await club.avatar(this,path)
      this.setData({photo:this.newPhoto})
    } catch(e){ this.setData({error:club.explain({code:'AVATAR'})}) }
    finally { this.setData({saving:false}) }
  },
  removeAvatar(){this.newPhoto='';this.setData({photo:''})},
  async save(e){
    if(this.data.saving || !this.data.connected || this.data.paused)return
    const nickname=String(e.detail.value.nickname || '').trim()
    if(!nickname){this.setData({error:'请填写昵称，或从键盘上方选择微信昵称。'});return}
    const data={nickname}
    if(this.newPhoto!==undefined)data.avatar=this.newPhoto
    this.setData({saving:true,error:''})
    try {
      await club.request('saveProfile',this.data.team,data)
      this.setData({saving:false})
      await this.load()
      if(this.data.connected)ui.toast('球队名片已保存')
    } catch(e) {this.setData({saving:false,error:club.explain(e)})}
  },
  claim(){this.setData({claiming:true,memberIndex:-1,error:''})},
  chooseTeam(e){
    const team=e.currentTarget.dataset.team
    if(!ui.valid(team) || team===this.data.team || this.data.saving)return
    ui.setTeam(team)
    this.load().then(()=>{if(this.data.connected)this.claim()})
  },
  selectMember(e){this.setData({memberIndex:Number(e.detail.value)})},
  async changeClaim(){
    if(this.data.saving)return
    const pending=!!this.data.pending
    const selected=this.people[this.data.memberIndex]
    if(!pending && !selected)return
    const team=pending?this.pendingTeam:this.data.team
    const ok=await ui.confirm(pending?'撤回申请':'认领队员身份',pending?'队长将不再看到这次申请。':
      '确认本人是'+club.name(team)+'的'+club.label(selected)+'？通过后，姓名、球队和号码将随新发言公开显示。')
    if(!ok)return
    this.setData({saving:true,error:''})
    try{
      await club.request(pending?'cancelClaim':'claim',team,pending?{}:{person:selected.person})
      this.setData({saving:false})
      await this.load()
      ui.toast(this.data.sandbox?'仅本机模拟，未提交':pending?'申请已撤回':'请将短号告诉队长核对')
    }catch(e){this.setData({saving:false,error:club.explain(e)})}
  },
  board(){wx.switchTab({url:'/pages/board/board'})},
  async review(){
    if(!this.data.captain || this.data.checking || this.data.paused)return
    const serial=this.serial
    this.setData({checking:true,error:''})
    try{
      const result=await club.request('pending',this.data.team)
      if(this.serial!==serial)return
      const claims=result.claims.map(c=>({code:c.code,nickname:c.nickname,player:club.label(c.player),id:c.id}))
      const reports=result.reports.map(r=>({id:r.id,item:r.item,reply:r.reply,scope:r.scope,
        author:club.display(r.author),text:r.text,photos:r.photos.map(ui.imageRef).filter(Boolean)}))
      this.setData({checking:false,queue:{claims,reports}})
    }catch(e){if(this.serial===serial)this.setData({queue:null,checking:false,error:club.explain(e)})}
  },
  closeQueue(){this.setData({queue:null})},
  async decide(e){
    const {op,index}=e.currentTarget.dataset
    const {team,queue,captain,checking}=this.data
    const serial=this.serial
    if(!captain || checking || !queue || !['approve','reject','dismiss','remove'].includes(op))return
    const claim=op==='approve'||op==='reject'
    const item=(claim?queue.claims:queue.reports)[Number(index)]
    if(!item || claim && item.code===this.data.person.code)return
    const question={approve:'确认已核对本人和短号，允许进入本队队内区？',reject:'拒绝本次认领？',
      remove:'隐藏被举报的发言？隐藏主帖也会隐藏回复。',dismiss:'保留发言并结束本次举报？'}
    if(!await ui.confirm('队长审核',question[op]) || serial!==this.serial)return
    this.setData({checking:true})
    try{
      const payload=claim?{code:item.code,request:item.id}:{id:item.id,reply:item.reply||'',scope:item.scope}
      await club.request(op,team,payload)
      if(this.serial!==serial)return
      this.setData({checking:false})
      await this.review()
    }catch(e){if(this.serial===serial)this.setData({checking:false,error:club.explain(e)})}
  },
  photo(e){
    const src=ui.imageRef(e.currentTarget.dataset.src)
    if(src && src.includes('/uploads/reviews/club-'))wx.previewImage({urls:[src]})
  },
  about(){wx.navigateTo({url:'/pages/about/about'})},
  copy(){if(this.data.person)wx.setClipboardData({data:this.data.person.code})}
})
