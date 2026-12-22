'use strict'
const ui=require('./cloud')
const game=require('../generated/penalty')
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

// Use the same packaged identities as the penalty tab. Never forward a live
// player record, a photo URL or a nickname to the game.
function entry(group,card,staff=false){
  if(!staff && (group==='archive' || group==='legends'))return game.cardMatch(players,ui[group],card)
  if(!ui.valid(group))return null
  const team=ui.teams[group]
  return game.cardMatch(players,staff?team.staff:team.starters.concat(team.bench),card,staff)
}

let sequence=0
function open(match,red){
  if(!match)return
  const app=getApp().globalData
  const serial=++sequence
  Object.assign(app,{challenge:match.code,play:'',saved:'',red:!!red})
  wx.switchTab({url:'/pages/penalty/penalty',fail(){
    if(serial!==sequence || app.challenge!==match.code || app.play || app.saved || app.red!==!!red)return
    delete app.challenge
    delete app.play
    delete app.saved
    delete app.red
    ui.toast('点球页未打开，请重试')
  }})
}
module.exports={players,entry,open}
