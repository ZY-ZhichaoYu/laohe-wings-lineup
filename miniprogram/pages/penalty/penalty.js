const ui=require('../../utils/cloud')
const game=require('../../generated/penalty')
const modeNames=['人机对战','双人同屏','闪电扑救']
const rules=['你先射门，下一球换你守门。每人 3 球，平局加赛。','射手偷偷选方向，把手机交给门将。每人 3 球，平局加赛。','你当门将。看球门亮起的位置，连扑 8 球，越来越快。']
const players=[]
for (const key of ['wings-8','zhiyin-8']) {
  const team=ui.teams[key]
  team.starters.concat(team.bench).sort((a,b)=>a.num-b.num).forEach(p=>{
    players.push({...p,team:key,special:game.specials[p.name],option:(key==='wings-8'?'之翼':'只因')+' · '+p.num+' 号 '+p.name})
  })
}
const find=p=>players.findIndex(item=>item.name===p.name && item.num===p.num)
const storeKey=p=>'laohe.penalty.26.'+p.team+'.'+p.num
const cache={}
function read(p) {
  try { return game.profile(cache[storeKey(p)] || wx.getStorageSync(storeKey(p))) }
  catch (e) { return game.profile(cache[storeKey(p)]) }
}
function save(p,record) {
  cache[storeKey(p)] = record
  try { wx.setStorageSync(storeKey(p),record) } catch(e) { ui.toast('本次战绩仅本次打开有效') }
}
function cards(pair,records) {
  return pair.map((p,i)=>{
    const r=records[i]
    return {...p,badge:game.badge(p,r),light:p.name==='张天乐'?r.light:0,stats:r.games+' 场 · '+r.wins+' 胜',best:r.best}
  })
}
const data={
  mode:0,modes:modeNames,rules,options:players.map(p=>p.option),index:[],pair:[],dirs:game.directions,
  phase:'select',score:[0,0],turn:'',kicker:0,shot:-1,dive:-1,goal:false,tip:'',cue:-1,
  changes:[],pips:['',''],winner:null,stages:game.titles.join(' → ')
}
Page({
  data,
  onShow(){
    ui.selectTab(this,2)
    const app=getApp()
    if (app.globalData.challenge || !this.pair) {
      const start=game.initial(players,app.globalData.challenge)
      delete app.globalData.challenge
      this.configure(start.pair,game.modes.indexOf(start.mode))
    } else if(this.data.phase==='paused') this.next()
  },
  onHide(){
    clearTimeout(this.tick)
    if (['cue','wait','flash-result'].includes(this.data.phase))this.setData({phase:'paused',cue:-1})
  },
  onUnload(){clearTimeout(this.tick)},
  onShareAppMessage(){
    const p=this.pair
    const path='/pages/penalty/penalty?team='+p[0].team+'&duel='+p[0].num+'-'+p[1].num+'-'+game.modes[this.data.mode]
    const result=this.data.phase==='result'?this.data.score.join('∶'):' vs '
    return {title:p[0].name+' '+result+' '+p[1].name+' · '+modeNames[this.data.mode]+'，来试一场！',path}
  },
  configure(pair,mode){
    clearTimeout(this.tick)
    this.pair=pair
    this.before=pair.map(read)
    this.setData({phase:'select',pair:cards(pair,this.before),mode,index:pair.map(find),changes:[],winner:null,tip:''})
  },
  select(e){
    const position=Number(e.currentTarget.dataset.seat)
    const newPlayer=players[Number(e.detail.value)]
    if (!newPlayer || ![0,1].includes(position))return
    if (newPlayer===this.pair[1-position])return ui.toast('请选两位不同的球员')
    const pair=this.pair.slice()
    pair[position]=newPlayer
    this.configure(pair,this.data.mode)
  },
  shuffle(){
    const a=Math.floor(Math.random()*players.length)
    const b=(a+1+Math.floor(Math.random()*(players.length-1)))%players.length
    this.configure([players[a],players[b]],this.data.mode)
  },
  switchMode(e){
    const mode=Number(e.currentTarget.dataset.mode)
    if(modeNames[mode])this.configure(this.pair,mode)
  },
  start(){
    clearTimeout(this.tick)
    this.match=game.create()
    this.before=this.pair.map(read)
    this.live=this.before.map(game.profile)
    this.flash=[]
    this.setData({score:[0,0],winner:null,pips:['',''],changes:[],pair:cards(this.pair,this.before)})
    this.next()
  },
  next(){
    clearTimeout(this.tick)
    this.locked=null
    if(this.data.mode===2){
      if(this.flash.length===game.flashRounds)return this.finishFlash()
      const turn='第 '+(this.flash.length+1)+' / 8 球'
      this.setData({phase:'wait',turn,shot:-1,dive:-1,cue:-1,tip:'准备，盯紧球门…',kicker:1})
      this.tick=setTimeout(()=>{
        const cue=Math.floor(Math.random()*3)
        this.setData({phase:'cue',cue,tip:'快扑！'},()=>{
          if(this.data.phase!=='cue')return
          this.began=Date.now()
          this.tick=setTimeout(()=>this.react(-1),game.flashWindow(this.flash.length))
        })
      },480+Math.floor(Math.random()*520))
      return
    }
    if (this.match.winner!==null)return this.finish()
    const kicker=this.match.played.length%2
    const shoot=this.data.mode===1 || !kicker
    const tip=this.data.mode===1?this.pair[kicker].name+' 选射门方向，门将先别看':shoot?'你来射门，避开门将':'你来守门，猜他踢哪边'
    // Lock the computer's move before any direction can be chosen.
    this.computer=game.cpu(this.match)
    this.setData({phase:shoot?'shoot':'save',kicker,turn:game.roundText(this.match),tip,shot:-1,dive:-1,cue:-1})
  },
  handoff(){
    if(this.data.phase!=='handoff')return
    this.setData({phase:'save',tip:this.pair[1-this.data.kicker].name+' 猜射门方向'})
  },
  pick(e){
    const d=Number(e.currentTarget.dataset.dir)
    if(![0,1,2].includes(d))return
    const {phase,mode,kicker}=this.data
    if(phase==='cue')return this.react(d)
    if(!['shoot','save'].includes(phase))return
    if(mode===1 && phase==='shoot'){
      // The shot is intentionally kept out of the render tree until the save.
      this.locked=d
      this.setData({phase:'handoff',tip:'方向已锁定，把手机交给 '+this.pair[1-kicker].name})
      return
    }
    const shot=phase==='shoot'?d:mode===1?this.locked:this.computer
    const dive=phase==='save'?d:this.computer
    this.match=game.resolve(this.match,shot,dive)
    const goal=shot!==dive
    const player=this.pair[kicker]
    this.live[kicker].rank=game.rankAfterGoal(player,this.live[kicker],goal)
    const pips=[0,1].map(i=>this.match.played.filter(p=>p.kicker===i).slice(-6).map(p=>p.goal?'●':'○').join(' '))
    const tip=goal?player.name+' 打进'+game.directions[shot]+'！':this.pair[1-kicker].name+' 在'+game.directions[dive]+' 扑出！'
    this.setData({phase:'reveal',shot,dive,score:this.match.score,goal,pips,tip,pair:cards(this.pair,this.live),finalKick:this.match.winner!==null})
  },
  react(dir){
    if(this.data.phase!=='cue')return
    clearTimeout(this.tick)
    const cue=this.data.cue
    const elapsed=Date.now()-this.began
    const play=game.flashAttempt(this.flash.length,cue,dir,elapsed)
    this.flash.push(play)
    const n=this.flash.filter(p=>p.saved).length
    const tip=play.saved?'扑到了！ '+play.ms+' ms':play.guess===null?'慢了一步':'方向猜反了'
    this.setData({phase:'flash-result',score:[n,this.flash.length-n],shot:cue,dive:dir,cue:-1,tip,goal:!play.saved})
    this.tick=setTimeout(()=>this.next(),780)
  },
  finishFlash(){
    const record=read(this.pair[0])
    record.best=Math.max(record.best,this.data.score[0])
    record.runs++
    save(this.pair[0],record)
    this.setData({phase:'result',tip:'扑出 '+this.data.score[0]+' / 8 球',changes:['本机最佳 '+record.best+' / 8'],
      pair:cards(this.pair,this.pair.map(read))})
  },
  finish(){
    if(this.data.phase==='result')return
    const records=game.finish(this.pair,this.before,this.match)
    const changes=[]
    this.pair.forEach((p,i)=>{
      save(p,records[i])
      const line=game.change(p,this.before[i],records[i],this.match.score[i],i!==this.match.winner)
      if(line)changes.push(line)
    })
    const winner=this.pair[this.match.winner]
    changes.push(winner.special[1])
    this.setData({phase:'result',tip:winner.name+' 赢了！',winner:this.match.winner,changes,pair:cards(this.pair,records)})
  },
  async restart(){
    if(this.data.phase!=='result' && !await ui.confirm('重新选人','未完成的比赛不计入本机战绩。','重新选'))return
    this.configure(this.pair,this.data.mode)
  }
})
