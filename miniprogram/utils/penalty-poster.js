'use strict'
// Only packaged cards are decoded. No screenshots, remote images or album access.
const ink='#071b33', gold='#f6cf82', paper='#f7fbff', muted='#c2d7e9'
const modes={solo:'人机对战',duo:'双人同屏',flash:'闪电扑救',drill:'同题挑战'}
const accents=['#89dcf4','#ffaf94']
const failed=()=>new Error('无法生成战报')
const cardPath=src=>typeof src==='string' && /^\/generated\/cards\/[0-9a-f]{16}\.jpg$/.test(src)
function clean(text,limit) {
  if(typeof text!=='string' || /(?:\w+:\/\/|data:|#photo-invite=)/i.test(text)) return ''
  const line=Array.from(text.trim().replace(/\s+/g,' '))
  return line.length>limit ? line.slice(0,limit-1).join('')+'…' : line.join('')
}
function snapshot(model) {
  const {pair,mode,score,complete}=model
  if (!Object.keys(modes).includes(mode) || !Array.isArray(pair) || pair.length!==2 ||
      !Array.isArray(score) || score.length!==2 || Array.from(score).some(n=>!Number.isSafeInteger(n)||n<0||n>9999)) throw failed()
  const cards=Array.from(pair,p=>{
    if (!p || !cardPath(p.cover)) throw failed()
    const name=clean(p.name,9)
    if (!name) throw failed()
    const manager=p.historyCode==='hm'
    if (manager ? (p.team!=='legacy-11' || p.num!=='领') : (!Number.isInteger(p.num) || p.num<1 || p.num>99)) throw failed()
    return {name,num:p.num,src:p.cover,badge:manager?'领队':clean(p.badge,20),
      light:name==='张天乐' && Number.isInteger(p.light) ? Math.min(6,Math.max(0,p.light)) : 0}
  })
  const saves=mode==='flash'||mode==='drill'
  if (complete && saves && (!score[1] || score[0]>score[1])) throw failed()
  const winner=!complete || saves || score[0]===score[1] ? -1 : score[0]>score[1] ? 0 : 1
  return {
    cards,mode,winner,score:complete ? score.join(saves?' / ':' : ') : 'VS',
    caption:!complete ? '赛前对阵' : saves ? '成功扑救' : '全场比分',
    title:clean(model.title,18) || (saves ? modes[mode] : '点球大战'),
    subtitle:clean(model.subtitle,38) || (complete ?
      (saves ? cards[0].name+' 扑出 '+score[0]+' 球' : winner<0 ? '平局' : cards[winner].name+' 获胜') : '来比一局'),
    changes:complete && Array.isArray(model.changes) ? model.changes.slice(-10).map(s=>clean(s,40)).filter(Boolean) : []
  }
}
// Information for an arcade card comes only from the completed round. Never
// print the answer key, wrong guesses, local best, identity or incoming link.
function arcadeSnapshot(model) {
  const {mode,score,total,longest,covers,history}=model
  const memory=mode==='memory',passes=mode==='passes'
  if (total!==(memory?6:passes?25:8) || !Number.isSafeInteger(score) ||
      (memory ? score<total || score>999999 : score<0 || score>total) ||
      !Number.isInteger(longest) || longest<0 || longest>(memory?total:score) ||
      !Array.isArray(covers) || covers.length!==2 || !cardPath(covers[0]) || !cardPath(covers[1])) throw failed()
  const scope=history?'历届阵容 · 好友挑战':'本届阵容 · 好友挑战'
  const cards=[{src:covers[0],name:'客场',badge:'蓝卡'},{src:covers[1],name:'主场',badge:'红卡'}]
  if(passes)return {
    title:'传球接力',scope,cards,winner:-1,caption:'触球得分',score:score+' / '+total,touches:score,
    subtitle:'看一遍，按顺序点队友',
    changes:['5 轮各记 3、4、5、6、7 次触球','最长连续正确触球 '+longest+' 次']
  }
  const rate=Math.round(100*(memory?total/score:score/total))
  const subtitle=memory ? (score===total?'6 步全配对，你也能一步不差吗？':'同样的 6 对卡，你能用更少的步数吗？') :
    (score===total?'8 题全对，你也能认出所有人吗？':'同样的 8 张卡，你能认出几个？')
  return {
    title:memory?'阵容翻牌':'看脸猜队友',scope,cards,
    winner:-1,caption:memory?'配齐 6 对':'答对题数',score:memory?score+' 步':score+' / '+total,subtitle,
    changes:[(memory?'配对率 ':'正确率 ')+rate+'%    ·    最长连'+(memory?'配 ':'对 ')+longest+(memory?' 对':' 题')]
  }
}
function rect(g,x,y,w,h,fill) {
  g.fillStyle=fill
  g.fillRect(x,y,w,h)
}
function label(g,text,x,y,size,width,color=paper,align='center',bold=true) {
  if(!text) return
  const font=n=>(bold?'bold ':'')+n+'px "PingFang SC","Microsoft YaHei",sans-serif'
  g.font=font(size)
  const measured=g.measureText(text).width
  if (measured>width) g.font=font(Math.floor(size*width/measured))
  g.textAlign=align
  g.textBaseline='middle'
  g.fillStyle=color
  g.fillText(text,x,y,width)
}
function card(g,img,p,i,y,won) {
  const x=i ? 778 : 182
  const accent=won?gold:accents[i]
  g.save()
  g.translate(x,y)
  g.rotate(i ? .048 : -.048)
  rect(g,-138,-167,276,363,'rgba(0,10,28,.42)')
  rect(g,-136,-180,272,360,accent)
  g.drawImage(img,-132,-176,264,352)
  if (p.light && g.createRadialGradient) {
    const glow=g.createRadialGradient(0,-60,8,0,-60,74)
    glow.addColorStop(0,'rgba(255,255,255,'+(p.light*.056)+')')
    glow.addColorStop(1,'rgba(255,255,255,0)')
    rect(g,-75,-135,150,150,glow)
  }
  g.restore()
  label(g,p.name,x,y+236,47,294)
  label(g,p.badge || p.num+' 号',x,y+291,33,304,accent)
}
function board(g,m,images,report) {
  const h=report?1280:768
  const y=report?(m.changes.length?481:561):350
  const passes=m.touches!==undefined,accent=passes?'#ccff88':gold
  const bg=g.createLinearGradient(0,0,0,h)
  bg.addColorStop(0,ink)
  bg.addColorStop(.42,'#16426b')
  bg.addColorStop(1,ink)
  rect(g,0,0,960,h,bg)
  rect(g,0,0,960,10,accent)
  rect(g,0,h-10,960,10,accent)
  // A faint centre circle and pitch markings frame the score.
  const line='rgba(189,227,240,.18)'
  rect(g,478,y-202,4,404,line)
  g.beginPath()
  g.arc(480,y,184,0,Math.PI*2)
  g.strokeStyle=line
  g.lineWidth=3
  g.stroke()
  rect(g,42,report?54:34,7,34,gold)
  label(g,'老和山足球',68,report?71:51,32,380,paper,'left')
  const section=m.scope || (m.title===modes[m.mode]?'点球大战':modes[m.mode])
  label(g,section,918,report?71:51,30,380,gold,'right')
  if(report) rect(g,42,123,876,2,'#396086')
  label(g,m.title,480,report?(m.changes.length?204:247):122,report?78:59,874)
  m.cards.forEach((p,i)=>card(g,images[i],p,i,y,m.winner===i))
  rect(g,337,y-96,286,192,ink)
  rect(g,337,y-96,286,4,accent)
  label(g,m.caption,480,y-47,31,254,muted)
  label(g,m.score,480,y+(passes?16:30),passes?76:92,258,accent)
  if(passes)for(let i=0;i<25;i++)rect(g,356+i*10,y+68,6,12,i<m.touches?accent:'#35516d')
  const subtitleY=report?(m.changes.length?872:1045):711
  if(report) rect(g,42,y+338,876,2,'#396086')
  label(g,m.subtitle,480,subtitleY,report?48:38,870,gold)
  if(!report) return
  if (!m.changes.length) {
    rect(g,410,1162,140,5,gold)
    return
  }
  const count=m.changes.length
  const step=Math.min(73,286/count)
  rect(g,42,929,876,2,'#396086')
  m.changes.forEach((text,i)=>{
    const last=i===count-1
    label(g,text,480,1088+(i-(count-1)/2)*step,Math.min(37,Math.floor(step*.78)),868,last?paper:muted,'center',last)
  })
}

// Some runtimes do not call back when an offscreen image cannot be decoded.
function run(start,timeout=2400) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(failed()),timeout)
    const done=value=>{clearTimeout(timer);resolve(value)}
    const fail=()=>{clearTimeout(timer);reject(failed())}
    try { start(done,fail) } catch(e) { fail() }
  })
}
function image(canvas,src) {
  return run((done,fail)=>{
    const img=canvas.createImage()
    img.onload=()=>img.width && img.height ? done(img) : fail()
    img.onerror=fail
    img.src=src
  })
}
function pathOf(result) {
  const path=result && result.tempFilePath
  if(typeof path!=='string' || !/^(?:wxfile:\/\/|https?:\/\/tmp\/|\/(?!\/)|file:\/\/\/).+/.test(path)) throw failed()
  return path
}
let sequence=0
async function exportImage(canvas,width,height) {
  try {
    const result=await run((success,fail)=>wx.canvasToTempFilePath({
      canvas,x:0,y:0,width,height,destWidth:width,destHeight:height,fileType:'jpg',quality:.94,success,fail
    }))
    return pathOf(result)
  } catch(e) {
    // On clients without direct offscreen export, compress a short-lived local
    // image into a native temporary path. Delete only this call's scratch file.
    if (!canvas.toDataURL || !wx.getFileSystemManager || !wx.compressImage || !wx.env || !wx.env.USER_DATA_PATH) throw failed()
    const url=canvas.toDataURL('image/jpeg',.96)
    const png=typeof url==='string' && url.startsWith('data:image/png;base64,')
    const head=png?'data:image/png;base64,':'data:image/jpeg;base64,'
    if (!url || !url.startsWith(head) || url.length<=head.length || url.length>5000000) throw failed()
    const fs=wx.getFileSystemManager()
    if (!fs || !fs.writeFileSync || !fs.unlinkSync) throw failed()
    const file=wx.env.USER_DATA_PATH+'/lh-match-'+Date.now()+'-'+(++sequence)+(png?'.png':'.jpg')
    fs.writeFileSync(file,url.slice(head.length),'base64')
    try {
      const result=await run((success,fail)=>wx.compressImage({src:file,quality:96,success,fail}))
      const dest=pathOf(result)
      if (dest===file) throw failed()
      return dest
    } finally {
      try { fs.unlinkSync(file) } catch (e) {}
    }
  }
}

async function render(model,format) {
  if(!model || !['report','cover'].includes(format) || typeof wx==='undefined' || !wx.createOffscreenCanvas) throw failed()
  const m=['memory','faces','passes'].includes(model.mode) ? arcadeSnapshot(model) : snapshot(model)
  const width=960, height=format==='report'?1280:768
  const canvas=wx.createOffscreenCanvas({type:'2d',width,height})
  const g=canvas && canvas.getContext('2d')
  if (!g) throw failed()
  const images=await Promise.all(m.cards.map(p=>image(canvas,p.src)))
  board(g,m,images,format==='report')
  return exportImage(canvas,width,height)
}
module.exports={render}
