const ui=require('../../utils/cloud')
const club=require('../../utils/club')

const noRole=()=>({captain:false,systemAdmin:false,canReviewMembers:false,canEditLineup:false,canTrial:false,teamReader:false})
const emptyLookup=()=>({lookupOpen:false,lookupCode:'',candidate:null,lookupError:''})
const emptyReview=()=>({queue:null,checking:false,...emptyLookup()})
const emptyClaim=()=>({memberIndex:-1,search:'',matches:[],claiming:false})
function findMembers(people,input){
  const query=input.trim().replace(/\s/g,'').toLowerCase()
  return people.map((p,index)=>({index,label:club.label(p),num:p.num==null?'':String(p.num)}))
    .filter(item=>!query || (/^\d+号?$/.test(query) ? item.num===query.replace(/号$/,'') :
      item.label.toLowerCase().replace(/\s/g,'').includes(query)))
}
function shortCode(value){
  const text=String(value || '').trim().toUpperCase().replace(/\s/g,'')
  const full=text.length===6?'LH-'+text:text
  return /^LH-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(full)?full:''
}
Page({
  data:{sandbox:require('../../generated/channel').sandbox,teamList:ui.teamList,team:'wings-8',loading:true,
    connected:false,editing:false,saving:false,person:null,pending:'',error:'',photo:'',nickname:'',
    members:[],...noRole(),badgeTeam:'',badgeName:'',joining:false,paused:false,
    ...emptyClaim(),...emptyReview()},
  onShow(){
    ui.selectTab(this,3)
    const data=getApp().globalData
    if(data.memberEntry===ui.appTeam())this.joinTeam=data.memberEntry
    data.memberEntry=''
    return this.load()
  },
  onPullDownRefresh(){return this.load().finally(()=>wx.stopPullDownRefresh())},
  onHide(){
    this.serial=(this.serial||0)+1
    this.newPhoto=undefined
    this.people=[]
    this.pendingTeam=''
    this.setData({connected:false,saving:false,loading:false,...noRole(),person:null,
      pending:'',photo:'',nickname:'',members:[],badgeTeam:'',badgeName:'',editing:false,error:'',...emptyReview(),...emptyClaim()})
  },
  current(serial){return this.serial===serial && this.data.team===ui.appTeam()},
  async load(){
    if(this.data.saving || this.data.checking)return
    const team=ui.appTeam()
    const serial=this.serial=(this.serial||0)+1
    if(this.joinTeam!==team)this.joinTeam=''
    this.pendingTeam=''
    this.people=[]
    this.newPhoto=undefined
    this.setData({team,teamName:club.name(team),error:'',loading:true,connected:false,person:null,
      pending:'',...noRole(),badgeTeam:'',badgeName:'',editing:false,joining:!!this.joinTeam,
      members:[],nickname:'',photo:'',...emptyReview(),...emptyClaim()})
    try {
      const result=await club.request('hello',team)
      if(!this.current(serial))return
      const person=club.display(result.me)
      const pending=result.pending
      this.pendingTeam=pending && pending.team
      this.people=result.members
      if(pending || person && person.badge || result.teamReader)this.joinTeam=''
      const claiming=!!(this.joinTeam && person && !result.paused)
      this.setData({connected:true,loading:false,person,
        pending:pending ? club.name(pending.team)+' · '+club.label(pending) : '',
        captain:!!result.captain,systemAdmin:!!result.systemAdmin,canReviewMembers:!!(result.canReviewMembers || result.captain),
        canEditLineup:!!result.canEditLineup,teamReader:!!(person && result.teamReader),paused:!!result.paused,
        canTrial:!!(person && result.canTrial===true && result.me.badge && result.me.badge.team===team),
        badgeTeam:person && person.badge ? result.me.badge.team : '',
        badgeName:person && person.badge ? club.name(result.me.badge.team) : '',
        members:this.people.map(club.label),matches:claiming?findMembers(this.people,''):[],
        nickname:person?person.nickname:'',photo:person?person.avatar:'',editing:!person,
        joining:!!this.joinTeam,claiming})
    } catch(e) {
      if(this.current(serial))this.setData({loading:false,error:club.explain(e)})
    }
  },
  edit(){
    const p=this.data.person
    if(!p || this.data.paused || this.data.saving || this.data.checking)return
    this.newPhoto=undefined
    this.joinTeam=''
    this.setData({editing:true,joining:false,photo:p.avatar,nickname:p.nickname,error:'',...emptyClaim(),...emptyReview()})
  },
  cancel(){
    if(this.data.saving)return
    this.newPhoto=undefined
    this.joinTeam=''
    this.setData({editing:false,joining:false,error:'',...emptyClaim()})
  },
  typeName(e){if(this.data.editing && !this.data.saving)this.setData({nickname:e.detail.value})},
  async chooseAvatar(e){
    const path=e.detail.avatarUrl
    if(!path || this.data.saving || !this.data.editing || !this.data.connected || this.data.paused)return
    const serial=this.serial
    this.setData({saving:true,error:''})
    try {
      const photo=await club.avatar(this,path)
      if(!this.current(serial))return
      this.newPhoto=photo
      this.setData({photo})
    }catch(e){if(this.current(serial))this.setData({error:club.explain({code:'AVATAR'})})}
    finally{if(this.current(serial))this.setData({saving:false})}
  },
  removeAvatar(){if(!this.data.saving){this.newPhoto='';this.setData({photo:''})}},
  async save(e){
    const {saving,editing,connected,paused,team,person}=this.data
    const serial=this.serial
    if(saving || !editing || !connected || paused || !this.current(serial))return
    const value=e.detail.value.nickname
    const nickname=String(typeof value==='string'?value:this.data.nickname).trim()
    if(!nickname){this.setData({error:'请填写昵称，或从键盘上方选择微信昵称。'});return}
    const data={nickname}
    if(this.newPhoto!==undefined)data.avatar=this.newPhoto
    this.setData({saving:true,error:''})
    try {
      if(!person){
        const state=await club.request('hello',team)
        if(!this.current(serial))return
        if(state.me || state.paused){
          this.setData({saving:false})
          await this.load()
          if(state.me && this.data.connected)ui.toast('已找到你的名片')
          return
        }
      }
      await club.request('saveProfile',team,data)
      if(!this.current(serial))return
      this.setData({saving:false})
      await this.load()
      if(this.data.connected)ui.toast(this.data.claiming?'请再选择本人':'球队名片已保存')
    }catch(e){if(this.current(serial))this.setData({saving:false,error:club.explain(e)})}
  },
  claim(){
    const {person,connected,pending,paused,saving,checking}=this.data
    if(!connected || !person || person.badge || pending || paused || saving || checking)return
    this.joinTeam=this.data.team
    this.setData({...emptyClaim(),...emptyReview(),claiming:true,joining:true,matches:findMembers(this.people,''),error:''})
  },
  chooseTeam(e){
    const team=e.currentTarget.dataset.team
    const {saving,checking,editing,claiming,connected}=this.data
    if(!ui.valid(team) || team===this.data.team || saving || checking || editing || !connected)return
    this.joinTeam=claiming?team:''
    ui.setTeam(team)
    return this.load()
  },
  filterMembers(e){
    if(!this.data.claiming || this.data.saving)return
    const search=String(e.detail.value || '')
    this.setData({search,matches:findMembers(this.people,search),memberIndex:-1,error:''})
  },
  selectMember(e){
    const index=Number(e.currentTarget.dataset.index)
    if(!this.data.claiming || this.data.saving || !this.data.matches.some(m=>m.index===index))return
    this.setData({memberIndex:index,error:''})
  },
  async changeClaim(){
    const {person,connected,saving,paused,checking,claiming,memberIndex}=this.data
    if(!connected || !person || person.badge || saving || paused || checking)return
    const serial=this.serial,pending=!!this.data.pending
    const selected=this.people[memberIndex]
    if(!pending && (!claiming || !selected))return
    const team=pending?this.pendingTeam:this.data.team
    const ok=await ui.confirm(pending?'撤回申请':'确认是你本人',pending?'撤回「'+this.data.pending+'」的申请？':
      club.name(team)+' · '+club.label(selected)+'。核实后，姓名、球队和号码会在名片和新发言旁公开。',pending?'撤回':'提交申请')
    if(!ok || !this.current(serial) || this.data.saving || this.data.checking ||
      (!pending && (!this.data.claiming || this.data.memberIndex!==memberIndex)))return
    this.setData({saving:true,error:''})
    try{
      await club.request(pending?'cancelClaim':'claim',team,pending?{}:{person:selected.person})
      if(!this.current(serial))return
      this.joinTeam=''
      this.setData({saving:false})
      await this.load()
      if(this.data.connected)ui.toast(this.data.sandbox?'仅本机模拟，未提交':pending?'申请已撤回':
        this.data.badgeTeam?'队员身份已确认':'请私发短号给管理员核对')
    }catch(e){if(this.current(serial))this.setData({saving:false,error:club.explain(e)})}
  },
  openBoard(team,inside){
    if(!ui.valid(team) || this.data.saving || this.data.checking)return
    const app=getApp().globalData
    ui.setTeam(team)
    app.publicBoard=inside?'':team
    app.teamBoard=inside?team:''
    this.joinTeam=''
    wx.switchTab({url:'/pages/board/board',fail:()=>{
      app.publicBoard=''
      app.teamBoard=''
      this.load()
    }})
  },
  board(){this.openBoard(this.data.team,false)},
  teamBoard(){
    const {connected,team,teamReader,badgeTeam}=this.data
    if(connected && (teamReader || badgeTeam))this.openBoard(teamReader?team:badgeTeam,true)
  },
  trial(){
    const {team,connected,canTrial,saving,checking}=this.data
    if(connected && canTrial && !saving && !checking && team===ui.appTeam()){
      wx.navigateTo({url:'/pages/trial/trial?team='+team})
    }
  },
  lineup(){
    const {team,connected,canEditLineup,saving,checking,paused}=this.data
    if(connected && canEditLineup && !saving && !checking && !paused && team===ui.appTeam()){
      wx.navigateTo({url:'/pages/lineup/lineup?team='+team})
    }
  },
  canReview(){
    const {canReviewMembers,person,checking,connected,paused,saving,editing,claiming}=this.data
    return !!(connected && person && canReviewMembers && !checking && !paused && !saving &&
      !editing && !claiming && this.data.team===ui.appTeam())
  },
  async review(){
    if(!this.canReview())return
    const serial=this.serial
    this.setData({checking:true,error:'',...emptyLookup()})
    try{
      const result=await club.request('pending',this.data.team)
      if(!this.current(serial))return
      const claims=result.claims.map(c=>({code:c.code,nickname:c.nickname,player:club.label(c.player),id:c.id}))
      const reports=result.reports.map(r=>({id:r.id,item:r.item,reply:r.reply,scope:r.scope,
        author:club.display(r.author),text:r.text,photos:(r.photos||[]).map(ui.imageRef).filter(Boolean)}))
      this.setData({checking:false,queue:{claims,reports}})
    }catch(e){this.reviewError(serial,e)}
  },
  reviewError(serial,e){
    if(!this.current(serial))return
    this.setData({...emptyReview(),error:club.explain(e)})
    if(['FORBIDDEN','PAUSED','LOGIN_REQUIRED','NEED_NICKNAME'].includes(e.code)){
      this.setData({connected:false,...noRole()})
    }
  },
  closeQueue(){if(!this.data.checking)this.setData({...emptyReview(),error:''})},
  async decide(e){
    const {op,index}=e.currentTarget.dataset
    const {team,queue,person}=this.data
    const serial=this.serial
    if(!this.canReview() || !queue || !['approve','reject','dismiss','remove'].includes(op))return
    const claim=op==='approve'||op==='reject'
    const item=(claim?queue.claims:queue.reports)[Number(index)]
    if(!item || claim && item.code===person.code || !claim && !this.data.captain)return
    const question={approve:'已和本人核对短号，允许参加本队讨论、同步球队试排、调整正式阵容和球员状态？',reject:'拒绝这次认领？',
      remove:'隐藏被举报的发言？隐藏主帖也会隐藏回复。',dismiss:'保留发言并结束本次举报？'}
    let who=claim?item.player+'\n'+item.nickname+' · '+item.code+'\n':''
    if(op==='approve'){
      this.setData({checking:true,error:''})
      try{
        const {profile}=await club.request('profile',team,{code:item.code})
        if(!this.current(serial))return
        if(!profile || profile.code!==item.code || profile.badge || !['wechat','account'].includes(profile.source)){
          throw club.problem('NO_CLAIM')
        }
        const current=club.display(profile)
        who=item.player+'\n'+current.source+' · '+current.nickname+' · '+item.code+'\n'
        if(current.nickname!==item.nickname)who+='申请时的昵称为“'+item.nickname+'”，请重新核对。\n'
        this.setData({checking:false})
      }catch(e){this.reviewError(serial,e);return}
    }
    const ok=await ui.confirm(club.name(team)+(claim?' · 队员审核':' · 举报处理'),who+question[op],op==='approve'?'允许加入':'确认')
    if(!ok || !this.current(serial) || !this.canReview() || this.data.queue!==queue)return
    this.setData({checking:true,error:''})
    try{
      const payload=claim?{code:item.code,request:item.id}:{id:item.id,reply:item.reply||'',scope:item.scope}
      await club.request(op,team,payload)
      if(!this.current(serial))return
      this.setData({checking:false})
      ui.toast(op==='approve'?'已允许加入本队':op==='reject'?'已拒绝申请':'已处理')
      await this.review()
    }catch(e){this.reviewError(serial,e)}
  },
  toggleLookup(){
    if(!this.canReview() || !this.data.queue)return
    this.setData({...emptyLookup(),lookupOpen:!this.data.lookupOpen})
  },
  writeCode(e){
    if(!this.canReview() || !this.data.lookupOpen)return
    this.setData({lookupCode:e.detail.value,candidate:null,lookupError:''})
  },
  async findMember(){
    if(!this.canReview() || !this.data.queue || !this.data.lookupOpen)return
    const {team,lookupCode,person}=this.data
    const serial=this.serial,code=shortCode(lookupCode)
    if(!code || code===person.code){
      this.setData({candidate:null,lookupError:!code?'请填 LH- 开头的短号或末尾六位。':'不能撤销自己的认证。'})
      return
    }
    this.setData({checking:true,candidate:null,lookupError:'',lookupCode:code})
    try{
      const {profile}=await club.request('profile',team,{code})
      if(!this.current(serial))return
      if(!profile || profile.code!==code || !profile.badge || profile.badge.team!==team)throw club.problem('MISSING')
      // Display just the verified identity, never copy a full record into the queue.
      const {nickname,badge}=club.display(profile)
      this.setData({checking:false,candidate:{code,nickname,badge}})
    }catch(e){
      if(!this.current(serial))return
      this.setData({checking:false,lookupError:e.code==='MISSING'?'这张名片没有本队认证，请核对球队和短号。':club.explain(e)})
    }
  },
  async revoke(){
    const {team,candidate,queue,lookupCode,person}=this.data
    const serial=this.serial
    if(!this.canReview() || !queue || !candidate || candidate.code!==lookupCode || candidate.code===person.code)return
    const ok=await ui.confirm('撤销队员认证',candidate.badge+'\n'+candidate.nickname+' · '+candidate.code+
      '\n撤销后不再凭此认证参加队内讨论、同步试排或调整正式阵容。管理权限独立保留。','撤销认证')
    if(!ok || !this.current(serial) || !this.canReview() || candidate!==this.data.candidate || queue!==this.data.queue)return
    this.setData({checking:true,lookupError:''})
    try{
      const code=candidate.code
      const {profile}=await club.request('profile',team,{code})
      if(!this.current(serial))return
      if(!profile || profile.code!==code || !profile.badge || profile.badge.team!==team ||
        profile.nickname!==candidate.nickname || club.display(profile).badge!==candidate.badge){
        this.setData({checking:false,candidate:null,lookupError:'名片或身份已变动，请重新查询。'})
        return
      }
      await club.request('revoke',team,{code})
      if(!this.current(serial))return
      this.setData({checking:false,...emptyLookup()})
      ui.toast('已撤销队员认证')
      await this.review()
    }catch(e){this.reviewError(serial,e)}
  },
  photoError(e){
    const src=e.currentTarget.dataset.src
    if(src && !(this.data.brokenPhotos && this.data.brokenPhotos[src]))
      this.setData({brokenPhotos:{...(this.data.brokenPhotos||{}),[src]:true}})
  },
  photo(e){
    const {src,report}=e.currentTarget.dataset
    const valid=ui.imageRef(src)
    if(!valid || !valid.includes('/uploads/reviews/club-') || (this.data.brokenPhotos && this.data.brokenPhotos[src]))return
    const entry=this.data.queue && this.data.queue.reports && this.data.queue.reports[Number(report)]
    const list=entry && Array.isArray(entry.photos)
      ? entry.photos.map(ui.imageRef).filter(p=>p && p.includes('/uploads/reviews/club-') && !(this.data.brokenPhotos && this.data.brokenPhotos[p]))
      : []
    wx.previewImage({current:valid,urls:list.includes(valid)?list:[valid]})
  },
  about(){wx.navigateTo({url:'/pages/about/about'})},
  copy(){if(this.data.person)wx.setClipboardData({data:this.data.person.code})}
})
