'use strict'
const ui=require('./cloud')
const channel=require('../generated/channel')
const messages={
  SETUP_REQUIRED:'小程序还没接通微信账号。阵容和点球可以先玩。',
  LOGIN_REQUIRED:'没有取得微信身份，请从微信重新打开。',
  NEED_NICKNAME:'请刷新后确认发言昵称。',
  ACCOUNT_REQUIRED:'请用微信登录后继续。',
  AVATAR:'头像处理失败，请换一张图片再试。',
  NICKNAME:'昵称需包含文字或数字，限 18 字，不能含认证标识、职务或联系方式。',
  CONTENT:'内容未通过微信检查，请调整后重试。',
  MEMBERS_ONLY:'队内区仅本队认证队员和队长可见。',
  FORBIDDEN:'没有操作权限。', MISSING:'内容有变化，请刷新。',
  TEXT:'请填写 1 至 360 字。', RATING:'请选择 1 至 5 分。', TARGET:'请重新选择这支球队的队员。',
  OCCUPIED:'此球员已认领，请联系管理员或本队队长。', ALREADY_CLAIMED:'已有认证或待确认的申请。',
  NO_CLAIM:'申请已经处理，请刷新。', ALREADY_RATED:'本场已给他打过分，请在原评价里修改。',
  REPLY_LIMIT:'这条留言已满 80 条回复。', QUEUE_FULL:'待处理的内容较多，请稍后再试。',
  HIDDEN:'内容已被隐藏。', PAUSED:'暂时只读，恢复后可以编辑。', PHOTO:'小程序看台暂只支持文字和评分。',
  LINEUP_UNAVAILABLE:'暂时读不到完整的云端阵容，请稍后再试。', INVALID_LINEUP:'名单或阵型有变，请刷新后重试。',
  VERSION_CONFLICT:'云端已有新内容，请核对后再保存。',
  SLOW_DOWN:'操作太快，请稍后再试。', INVALID:'请检查内容后再试。', UNAVAILABLE:'暂时连不上球队看台，稍后再试。'
}
const problem = code=>Object.assign(new Error(messages[code]||messages.UNAVAILABLE),{code})
const explain = error=>messages[error && error.code] || messages.UNAVAILABLE
const name = id=>ui.teams[id] ? ui.teams[id].title : '球队'
const label = p=>[p.num!=null?p.num+' 号':'',p.name,p.role && p.role!=='球员'?p.role:''].filter(Boolean).join(' · ')
function display(person,avatars){
  if (!person) return null
  const source=({guest:'访客',account:'网站账号',wechat:'微信登录',demo:'本机演示'})[person.source] || '球迷'
  const image=person.avatar || avatars && avatars[person.code] || ''
  return {code:person.code,nickname:person.nickname,initial:Array.from(person.nickname)[0],source,
    avatar:/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)?image:'',
    badge:person.badge?name(person.badge.team)+' · '+label(person.badge):''}
}
function date(iso){
  const d=new Date(iso)
  const n=x=>('0'+x).slice(-2)
  return n(d.getMonth()+1)+'/'+n(d.getDate())+' '+n(d.getHours())+':'+n(d.getMinutes())
}
function message(item,avatars){
  const author=display(item.author,avatars)
  const result={id:item.id,mine:item.mine,author:{...author,avatar:''},text:item.text,when:date(item.created),
    edited:!!item.edited,photos:(item.photos||[]).filter(p=>ui.imageRef(p) && p.indexOf('/uploads/reviews/club-')>0)}
  if (item.replies) {
    result.replies=item.replies.map(reply=>message(reply,avatars))
    result.target=item.target?label(item.target):''
    result.rating=item.rating || 0
  }
  return result
}
async function request(op,team,payload){
  if (channel.sandbox) return channel.request(op,team,payload)
  if (!ui.ready()) throw problem('SETUP_REQUIRED')
  if (!ui.valid(team)) throw problem('INVALID')
  let response
  try {
    // Keep lineup fields separate from metadata added to the event in transit.
    const data=op==='lineupForEdit' || op==='saveLineup'
      ? {team,op,lineupData:payload || {}} : {...payload,team,op}
    response=await wx.cloud.callFunction({name:'clubWeChat',data})
  } catch (e) { throw problem('UNAVAILABLE') }
  const result=response && response.result
  if (!result || !result.ok) throw problem(result && result.code || 'UNAVAILABLE')
  return result
}
function nonce(){
  // Request de-duplication only. Never used to sign in or authorize a change.
  const piece=()=>Math.floor(Math.random()*0x1000000).toString(16).padStart(6,'0')
  return piece()+piece()+piece()+piece()
}
async function avatar(page,path) {
  const canvas=await new Promise((resolve,reject)=>{
    wx.createSelectorQuery().in(page).select('#avatarCutter').fields({node:true,size:true}).exec(result=>{
      if (result && result[0] && result[0].node) resolve(result[0].node)
      else reject(problem('AVATAR'))
    })
  })
  canvas.width=96
  canvas.height=96
  const image=canvas.createImage()
  await new Promise((resolve,reject)=>{
    let settled=false
    const timer=setTimeout(()=>{if(!settled){settled=true;reject(problem('AVATAR'))}},5000)
    image.onload=()=>{if(!settled){settled=true;clearTimeout(timer);resolve()}}
    image.onerror=()=>{if(!settled){settled=true;clearTimeout(timer);reject(problem('AVATAR'))}}
    image.src=path
  })
  const ctx=canvas.getContext('2d')
  const size=Math.min(image.width,image.height)
  if (!size) throw problem('AVATAR')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,96,96)
  ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,96,96)
  const data=canvas.toDataURL('image/jpeg',.78)
  if (!data || !data.startsWith('data:image/jpeg;base64,') || data.length>16408)throw problem('AVATAR')
  return data
}
module.exports={problem,explain,name,label,display,message,request,nonce,avatar}
