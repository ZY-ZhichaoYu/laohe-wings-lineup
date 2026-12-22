const { ENV, restoreTeam, setTeam } = require('./utils/cloud')
const channel = require('./generated/channel')
const { validMatchCode } = require('./generated/penalty')

App({
  globalData: { envId:ENV, team:'wings-8', cloudReady:false },
  onLaunch(options) {
    this.globalData.team = restoreTeam()
    this.followShare(options)
    if (channel.sandbox) return
    try {
      const info = wx.getAccountInfoSync()
      const appid = info.miniProgram.appId
      if (wx.cloud && /^wx[a-f0-9]{16}$/.test(appid)) {
        wx.cloud.init({ env:ENV, traceUser:true })
        this.globalData.cloudReady = true
      }
    } catch (error) {
      this.globalData.cloudReady = false
    }
  },
  onShow(options) { this.followShare(options) },
  followShare(options) {
    const data = options && options.query
    if (data && data.team) setTeam(data.team,this)
    // A forwarded card can reopen an existing tab that was showing private posts.
    const opensBoard=options && /^\/?pages\/board\/board$/.test(options.path || '')
    this.globalData.publicBoard = opensBoard ? this.globalData.team : ''
    if(opensBoard)this.globalData.teamBoard=''
    if (data && typeof data.duel === 'string') {
      const duel=validMatchCode(data.duel)
      if (!duel && !/^\/?pages\/penalty\/penalty$/.test(options.path || '')) return
      // A malformed link to an open tab must not revive an earlier friend's puzzle.
      this.globalData.challenge = duel ? data.duel : '18-77-solo'
      this.globalData.play = duel && typeof data.play==='string' && /^[kf][a-z0-9]{2,5}$/.test(data.play) ? data.play : ''
      this.globalData.saved = duel && typeof data.saved==='string' && /^[0-5]$/.test(data.saved) ? data.saved : ''
      this.globalData.red = duel && data.kit==='red'
    }
  }
})
