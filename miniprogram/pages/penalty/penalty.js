'use strict'
const ui=require('../../utils/cloud')
const game=require('../../generated/penalty')
const Field=require('../../utils/penalty-field')
const poster=require('../../utils/penalty-poster')
const modes=['人机对战','双人同屏','闪电扑救']
const rules=['你先射门，下一球换你守门。每人 3 球，平局加赛。','射手先选方向，再把手机交给门将。每人 3 球，平局加赛。','你来守门，跟着亮起的位置扑 8 球。越往后越快。']
const current=[]
for(const key of game.teams){
  const team=ui.teams[key]
  team.starters.concat(team.bench).sort((a,b)=>a.num-b.num).forEach(p=>{
    const club=key==='wings-8'?'之翼':'只因'
    current.push({...p,team:key,club,special:game.specials[p.name]})
  })
}
const old=ui.teams['legacy-11']
const players=game.withHistory(current,[...old.starters,...old.bench,...ui.legends,...ui.archive,...old.staff])
const filters=[...game.teams,'legacy-11']
const identity=p=>p.club+' · '+(p.num==='领'?'领队':p.num+' 号')
// Current players keep their original local storage keys. A history code
// identifies a different person even if their shirt number is still in use.
const storeKey=p=>'laohe.penalty.26.'+p.team+'.'+game.playerKey(p)
const cache={}
function read(p){
  const key=storeKey(p)
  try{return game.profile(cache[key]||wx.getStorageSync(key))}catch(err){return game.profile(cache[key])}
}
function save(p,record){
  const key=storeKey(p)
  cache[key]=game.profile(record)
  try{wx.setStorageSync(key,cache[key]);return true}catch(e){return false}
}
function card(p,r,red){
  return {...p,playerKey:game.playerKey(p),identity:identity(p),
    cover:red?p.home:p.cover,badge:game.badge(p,r),light:p.name==='张天乐'?r.light:0,
    stats:r.games+' 场 · '+r.wins+' 胜',best:r.best}
}
function cards(pair,records,red){return pair.map((p,i)=>card(p,records[i],red))}
const event=e=>e.currentTarget.dataset
const scroll=()=>{if(wx.pageScrollTo)wx.pageScrollTo({scrollTop:0,duration:0})}
const pips=plays=>plays.slice(-6).map(p=>p?'●':'×').join(' ')
function challengeTitle(pair,c,saved,forwarded){
  const keeper=pair[c.keeper].name
  if(c.flash)return keeper+'守门 · '+game.challengeText(pair,c,forwarded)
  if(saved===null)return (forwarded?'好友出题 · ':'')+game.challengeText(pair,c)
  return keeper+'守门，'+(forwarded?'好友':'我')+'扑出 '+saved+'/'+c.shots.length+' 球。'+
    (saved===c.shots.length?'你也能全扑吗？':'同一组球，你能扑得更多吗？')
}
const blank={
  score:[0,0],shot:-1,dive:-1,cue:-1,kicker:0,turn:'',tip:'',reaction:'',goal:false,flight:false,
  animated:false,changes:[],pips:['',''],winner:null,finalKick:false,award:'',recap:[],expanded:false,
  drill:false,need:0,count:0,compared:false,previewing:false,temporary:false
}
const data={
  ...blank,phase:'select',pair:[],mode:0,red:false,modes,rules,options:players.map(p=>identity(p)+' '+p.name),
  dirs:game.directions,arrows:['↖','↑','↗'],stages:game.titles,haptic:false,showLevels:false,
  slots:[0,1,2,3,4],filters:['全部','之翼','只因','队史']
}

Page({
  data,
  onShow(){
    this.visible=true
    ui.selectTab(this,2)
    if(!this.field)this.field=new Field(this)
    const app=getApp().globalData
    if(app.challenge || !this.pair){
      const start=game.initial(players,app.challenge)
      const valid=app.challenge===game.matchCode(start.pair,start.mode)
      const link=valid && game.parseChallenge(app.play,start.mode)
      const saved=game.parseSharedSaves(link,app.saved)
      const red=!!(valid && app.red)
      delete app.challenge
      delete app.play
      delete app.saved
      delete app.red
      this.configure(start.pair,game.modes.indexOf(start.mode),link||null,red,saved)
    }else if(this.data.phase==='paused')this.next()
    else if(this.data.phase==='flash-result' && this.summary)this.end()
    else if(['shoot','save','handoff','reveal'].includes(this.data.phase))this.field.mount()
  },
  onHide(){
    this.cancelFlight()
    this.visible=false
    if(['wait','cue','flash-result'].includes(this.data.phase) && !this.summary)
      this.setData({phase:'paused',shot:-1,cue:-1,dive:-1,tip:'已暂停'})
  },
  onUnload(){
    this.visible=false
    this.cancelFlight()
    this.coverId=(this.coverId||0)+1
    this.field=null
  },
  cancelFlight(){
    clearTimeout(this.tick)
    clearTimeout(this.flightTimer)
    if(this.restoreMove && this.visible)this.restoreMove()
    this.restoreMove=null
    this.token=(this.token||0)+1
    if(this.field)this.field.close()
    if(this.data.flight && this.visible)this.setData({flight:false})
  },
  configure(pair,mode,challenge=null,red=this.data.red,sharedSaves=null){
    this.cancelFlight()
    this.pair=pair
    this.before=pair.map(read)
    this.challenge=challenge
    // Received results are comparison hints only. Neither profiles nor the
    // rendered score starts with a friend's saves.
    this.sharedSaves=sharedSaves
    this.flashPlan=challenge && challenge.flash?challenge.shots:null
    this.summary=null
    this.locked=null
    this.draft=[]
    this.shareCode=challenge?challenge.code:''
    this.setData({...blank,phase:challenge?'invite':'select',pair:cards(pair,this.before,red),mode,red,
      draft:[],results:[],ledger:[],filter:0,search:'',wanRank:read(players.find(p=>game.playerKey(p)==='77')).rank,
      tip:challenge?challengeTitle(pair,challenge,sharedSaves,true):'',kicker:challenge?challenge.shooter:0,
      drill:!!(challenge&&!challenge.flash),need:challenge?challenge.need:0,count:challenge?challenge.shots.length:0})
    scroll()
    this.cover()
  },
  model(){
    const d=this.data, complete=d.phase==='result'
    const title=complete?d.tip:game.matchup(this.pair)||(d.phase==='invite'||d.phase==='build'?'好友挑战':modes[d.mode])
    const subtitle=complete?d.award:d.phase==='build'?'猜 5 球，扑出 3 球就过关':d.phase==='invite'?d.tip:'选方向，来踢一场'
    const score=d.drill?[d.score[1-d.kicker],d.count]:d.mode===2?[d.score[0],game.flashRounds]:d.score
    return {pair:d.pair,score,mode:d.drill?'drill':game.modes[d.mode],title,subtitle,complete,changes:d.changes}
  },
  cover(){
    const id=this.coverId=(this.coverId||0)+1
    this.image=''
    if(!wx.createOffscreenCanvas)return
    poster.render(this.model(),'cover').then(path=>{
      if(this.coverId===id)this.image=path
    }).catch(()=>{})
  },
  async report(){
    if(this.data.phase!=='result' || this.data.previewing)return
    this.setData({previewing:true})
    const id=this.coverId
    try{
      const src=await poster.render(this.model(),'report')
      if(id===this.coverId && this.visible)wx.previewImage({current:src,urls:[src]})
    }catch(err){if(this.visible)ui.toast('当前设备无法出图，可直接转发挑战')}
    finally{if(this.field)this.setData({previewing:false})}
  },
  shareData(){
    const p=this.pair,d=this.data
    const code=['build','result','invite'].includes(d.phase)?this.shareCode:''
    const mode=code&&d.mode!==2?'solo':game.modes[d.mode]
    const c=game.parseChallenge(code,mode)
    const forwarded=d.phase==='invite'
    const own=d.phase==='result' && d.drill && this.summary
    const saved=game.parseSharedSaves(c,own?this.summary.count:forwarded?this.sharedSaves:null)
    const query='team='+p[0].team+'&duel='+game.matchCode(p,mode)+
      (c?'&play='+c.code:'')+(d.red?'&kit=red':'')+(saved===null?'':'&saved='+saved)
    const score=c && d.phase==='result' && !d.drill && d.mode!==2 ? d.score.join('∶')+' · ':''
    const matchup=game.matchup(p)
    const title=(matchup?matchup+' · ':'')+(c?score+challengeTitle(p,c,saved,forwarded):p[0].name+' vs '+p[1].name+' · '+modes[d.mode]+'，来试一场！')
    return {title,query,imageUrl:this.image||'/generated/board-cover.jpg'}
  },
  onShareAppMessage(){
    const {title,query,imageUrl}=this.shareData()
    return {title,imageUrl,path:'/pages/penalty/penalty?'+query}
  },
  onShareTimeline(){return this.shareData()},
  arcade(e){
    const route=event(e).game
    if(route==='history')return wx.navigateTo({url:'/pages/arcade/arcade?pool=history'})
    if(['memory','faces'].includes(route))wx.navigateTo({url:'/pages/arcade/arcade?game='+route})
  },
  kit(){this.configure(this.pair,this.data.mode,null,!this.data.red)},
  swap(){this.configure(this.pair.slice().reverse(),this.data.mode)},
  resetPair(){this.configure(game.initial(players).pair,this.data.mode)},
  generations(){
    const code='h14-14-'+game.modes[this.data.mode]
    const {pair,mode}=game.initial(players,code)
    if(game.matchCode(pair,mode)!==code)return ui.toast('暂未找到两代 14 号的球员卡')
    this.configure(pair,this.data.mode)
  },
  shuffle(){
    const i=Math.floor(Math.random()*players.length)
    const j=(i+1+Math.floor(Math.random()*(players.length-1)))%players.length
    this.configure([players[i],players[j]],this.data.mode)
  },
  switchMode(e){
    const mode=Number(event(e).mode)
    if(modes[mode])this.configure(this.pair,mode)
  },
  toggleHaptic(){
    this.haptic=!this.haptic
    this.setData({haptic:this.haptic})
  },
  picker(e){
    const seat=Number(event(e).seat)
    if(![0,1].includes(seat))return
    this.setData({phase:'pick',seat,filter:0,search:''})
    this.search()
    scroll()
  },
  filter(e){
    this.setData({filter:Number(event(e).filter)})
    this.search()
  },
  search(e){
    const term=e?e.detail.value:this.data.search
    const {filter,seat,red}=this.data
    const results=[]
    players.forEach((p,i)=>{
      if(filter && p.team!==filters[filter-1])return
      const r=read(p)
      if(!game.matches(p,term,game.badge(p,r)))return
      results.push({...card(p,r,red),i,opponent:p===this.pair[1-seat],selected:p===this.pair[seat]})
    })
    this.setData({results,search:term})
  },
  select(e){
    const {playerKey,index}=event(e)
    const p=playerKey===undefined?players[Number(index)]:players.find(v=>game.playerKey(v)===String(playerKey))
    const seat=this.data.seat
    if(this.data.phase!=='pick'||!p || ![0,1].includes(seat) || p.name===this.pair[1-seat].name)return
    const pair=this.pair.slice()
    pair[seat]=p
    this.configure(pair,this.data.mode)
  },
  history(){
    const ledger=players.map(p=>({...card(p,read(p),this.data.red),...read(p)}))
      .filter(p=>p.games||p.runs).sort((a,b)=>b.wins-a.wins||b.best-a.best||b.goals-a.goals)
    this.setData({phase:'ledger',ledger})
    scroll()
  },
  build(){
    if(this.data.phase==='result' && this.data.drill && this.challenge.keeper===1)this.pair=this.pair.slice().reverse()
    this.configure(this.pair,0)
    this.setData({phase:'build'})
  },
  setShot(e){
    if(this.data.phase!=='build')return
    const dir=Number(event(e).dir)
    if(dir===-1)this.draft.pop()
    else if([0,1,2].includes(dir) && this.draft.length<5)this.draft.push(dir)
    this.shareCode=this.draft.length===5?game.challengeCode(this.draft,0):''
    this.setData({draft:this.draft.map(d=>this.shareCode?'✓':this.data.arrows[d])})
    if(this.shareCode)this.cover()
  },
  accept(){
    const c=game.parseChallenge(this.shareCode,'solo')
    if(c)this.configure(this.pair,0,c)
  },
  newFlash(){
    if(this.data.phase!=='result'||this.data.mode!==2)return
    this.challenge=null
    this.flashPlan=game.flashGroup(this.flashPlan)
    this.start()
  },
  start(){
    if(!['select','invite','result'].includes(this.data.phase))return
    this.cancelFlight()
    this.match=game.create()
    this.before=this.pair.map(read)
    this.live=this.before.map(game.profile)
    // Plans stay off the render tree. Replaying a local set must not create a
    // fictional friend benchmark from the previous run.
    if(this.data.mode===2 && !this.flashPlan)this.flashPlan=game.flashGroup()
    this.flash=[]
    this.attempts=[]
    this.summary=null
    this.shareCode=this.challenge?this.challenge.code:''
    const c=this.challenge
    this.setData({...blank,phase:'opening',drill:!!c && !c.flash,need:c?c.need:0,count:c?c.shots.length:0,
      pair:cards(this.pair,this.before,this.data.red)})
    this.cover()
    this.next()
  },
  next(){
    if(this.data.flight || !['opening','paused','reveal','flash-result'].includes(this.data.phase))return
    clearTimeout(this.tick)
    this.locked=null
    if(this.summary)return this.end()
    if(this.data.mode===2)return this.flashWait()
    const c=this.challenge
    const kicker=c?c.shooter:this.match.played.length%2
    const shoot=!c && (this.data.mode===1 || kicker===0)
    const tip=c?'你来扑救，猜对方会踢哪边':this.data.mode===1?this.pair[kicker].name+' 选射门方向，门将先别看':
      shoot?'你来射门，避开门将':'你来守门，猜他踢哪边'
    this.computer=c?c.shots[this.attempts.length]:game.cpu(this.match)
    const turn=c?'第 '+(this.attempts.length+1)+' / '+c.shots.length+' 球':game.roundText(this.match)
    this.setData({phase:shoot?'shoot':'save',kicker,turn,tip,shot:-1,dive:-1,cue:-1,finalKick:false,
      reaction:c?'扑出 '+c.need+' 球过关':'点球门或下方按钮选方向'},()=>this.readyField())
  },
  readyField(){
    if(!this.visible || !this.field)return
    if(!this.field.mounted)this.field.mount()
    else this.field.idle()
  },
  handoff(){
    if(this.data.phase!=='handoff')return
    this.setData({phase:'save',tip:this.pair[1-this.data.kicker].name+' 猜射门方向',reaction:'猜中就能扑出'})
  },
  pick(e){this.choose(Number(event(e).dir))},
  choose(d){
    if(![0,1,2].includes(d) || this.data.flight || this.confirming)return
    const {phase,mode,kicker,drill}=this.data
    if(phase==='cue')return this.react(d)
    if(phase!=='shoot' && phase!=='save')return
    const player=this.pair[kicker],keeper=this.pair[1-kicker]
    if(mode===1 && phase==='shoot'){
      // Do not disclose the shot in the render tree or a phone handoff.
      this.locked=d
      this.setData({phase:'handoff',tip:'方向已锁定，把手机交给 '+keeper.name,reaction:''})
      return
    }
    const shot=phase==='shoot'?d:mode===1?this.locked:this.computer
    const dive=phase==='save'?d:this.computer
    this.locked=null
    const goal=shot!==dive
    let score,bars=['',''],reaction,temporary=false
    if(drill){
      const step=game.drillStep(this.challenge,this.attempts,dive)
      this.attempts=step.plays
      score=step.score
      reaction='已扑出 '+step.saves+' 球，过关需要 '+this.challenge.need+' 球'
      if(step.complete)this.summary={passed:step.passed,count:step.saves,changes:['这次挑战不计入常规比赛战绩。']}
    }else{
      const old=this.live[kicker].rank
      this.match=game.resolve(this.match,shot,dive)
      this.live[kicker].rank=game.rankAfterGoal(player,this.live[kicker],goal)
      score=this.match.score
      reaction=game.reaction(shot,dive,player,keeper,old,this.live[kicker].rank,game.badge(keeper,this.live[1-kicker]))
      bars=[0,1].map(i=>pips(this.match.played.filter(p=>p.kicker===i).map(p=>p.goal)))
      if(this.match.winner!==null){
        // This is the only match commit. Playback and opening a report are read-only.
        this.summary=game.report(this.pair,this.before,this.match)
        this.live=this.summary.records
        temporary=this.pair.map((p,i)=>save(p,this.live[i])).includes(false)
        this.shareCode=game.invite(game.modes[mode],this.match,[])
        const loser=this.pair[1-this.match.winner]
        if(loser.name==='汪昌强')reaction=this.summary.changes.find(line=>line.includes('输球'))||reaction
      }
    }
    const tip=goal?player.name+' 打进'+game.directions[shot]+'！':keeper.name+' 在'+game.directions[dive]+' 扑出！'
    this.setData({phase:'reveal',shot,dive,score,goal,pips:bars,tip,reaction,temporary,
      pair:cards(this.pair,this.live,this.data.red),finalKick:!!this.summary})
    this.animate()
  },
  animate(after){
    const token=++this.token
    let finished=false
    const finish=()=>{
      if(finished || token!==this.token || !this.visible)return
      finished=true
      clearTimeout(this.flightTimer)
      this.setData({flight:false})
      if(after)after()
    }
    const {shot,dive}=this.data
    if(this.field.mounted){
      this.setData({flight:true})
      if(this.field.play(shot,dive,finish)){
        // A suspended render thread must not leave the controls locked.
        this.flightTimer=setTimeout(finish,1650)
        return
      }
    }
    if(after)this.flightTimer=setTimeout(finish,760)
    else finish()
  },
  replay(){
    if(this.data.phase!=='reveal'||this.data.flight)return
    if(!this.field.mounted){
      const {shot,dive}=this.data
      this.setData({shot:-1,dive:-1,flight:true})
      const restore=()=>{this.restoreMove=null;this.setData({shot,dive,flight:false})}
      this.flightTimer=setTimeout(restore,150)
      this.restoreMove=restore
      return
    }
    this.animate()
  },
  flashWait(){
    const count=this.flash.length
    const token=this.token
    const turn='第 '+(count+1)+' / '+game.flashRounds+' 球'
    this.setData({phase:'wait',turn,shot:-1,dive:-1,cue:-1,tip:'盯紧球门…',kicker:1,
      reaction:this.challenge?'好友扑出 '+this.challenge.benchmark+' 球':'等方向亮起再扑救'},()=>this.readyField())
    this.tick=setTimeout(()=>{
      if(!this.visible || token!==this.token || this.data.phase!=='wait')return
      const cue=this.flashPlan[count]
      const windowMs=game.flashWindow(count)
      this.began=null
      this.setData({phase:'cue',cue,tip:'扑'+game.directions[cue]+'！',reaction:(windowMs/1000).toFixed(2)+' 秒',windowMs},()=>{
        if(this.data.phase!=='cue' || !this.visible || this.token!==token)return
        this.readyField()
        this.began=Date.now()
        this.tick=setTimeout(()=>this.react(-1),windowMs)
      })
    },(count?460:980)+Math.floor(Math.random()*470))
  },
  react(dir){
    if(this.data.phase!=='cue'||this.began==null)return
    clearTimeout(this.tick)
    const cue=this.data.cue
    const shot=game.flashAttempt(this.flash.length,cue,dir,Date.now()-this.began)
    this.began=null
    this.flash.push(shot)
    const n=this.flash.filter(p=>p.saved).length
    let temporary=false
    if(this.flash.length===game.flashRounds){
      this.summary=game.flashReport(this.before[0],this.flash,this.challenge)
      this.live[0]=this.summary.record
      temporary=!save(this.pair[0],this.summary.record)
      this.shareCode=game.invite('flash',this.match,this.flash)
    }
    const tip=shot.saved?'扑到了！ '+shot.ms+' ms':shot.guess===null?'慢了一步':'方向猜反了'
    this.setData({phase:'flash-result',score:[n,this.flash.length-n],shot:cue,dive:shot.guess===null?-1:shot.guess,
      cue:-1,tip,goal:!shot.saved,temporary,finalKick:!!this.summary,reaction:'来球在'+game.directions[cue]+' · 已扑出 '+n+' 球'})
    this.animate(()=>this.next())
  },
  end(){
    if(!this.summary || this.data.phase==='result')return
    this.cancelFlight()
    const d=this.data
    let tip,award=this.summary.achievement,winner=null
    const changes=this.summary.changes.slice()
    let recap
    if(d.drill){
      const c=this.challenge,n=this.summary.count
      tip=this.pair[c.keeper].name+' 扑出 '+n+' / '+c.shots.length+' 球'
      award=this.summary.passed?'挑战成功':'还差 '+(c.need-n)+' 球'
      const target=this.sharedSaves
      if(target!==null)changes.unshift(n===target?'和好友打平 · 各扑出 '+n+' 球':
        n>target?'比好友多扑 '+(n-target)+' 球':'比好友少扑 '+(target-n)+' 球')
      recap=this.attempts.map((q,i)=>({label:'第 '+(i+1)+' 球',result:q.saved?'扑出':'射进',
        details:'射'+game.directions[q.shot]+' / 扑'+game.directions[q.dive]}))
    }else{
      recap=game.recap(this.pair,this.match,this.flash)
      if(d.mode===2)tip=this.pair[0].name+' 扑出 '+this.summary.count+' / '+game.flashRounds+' 球'
      else{
        winner=this.match.winner
        const star=this.pair[winner]
        tip=star.name+' 赢了！'
        changes.push(star.name==='汪昌强'?'现在请叫我 '+game.badge(star,this.live[winner]):star.special[1])
      }
    }
    this.setData({phase:'result',tip,winner,award,changes,recap,expanded:false,pair:cards(this.pair,this.live,d.red)})
    this.cover()
    scroll()
  },
  toggleRecap(){this.setData({expanded:!this.data.expanded})},
  compare(){this.setData({compared:!this.data.compared})},
  async restart(){
    if(this.confirming || this.data.flight)return
    const playing=['shoot','save','handoff','reveal','wait','cue','flash-result','paused'].includes(this.data.phase)
    if(playing && !this.summary){
      this.confirming=true
      if(this.data.mode===2){
        this.cancelFlight()
        this.setData({phase:'paused',cue:-1})
      }
      const quit=await ui.confirm('重新选人','未结束的比赛不会计入战绩。','重新选')
      this.confirming=false
      if(!this.field || !this.visible)return
      if(!quit){
        if(this.data.phase==='paused')this.next()
        return
      }
    }
    this.configure(this.pair,this.data.mode)
  },
})
