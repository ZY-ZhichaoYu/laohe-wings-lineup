const { ENV, restoreTeam, setTeam, valid } = require('./utils/cloud')
const channel = require('./generated/channel')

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
    this.globalData.publicBoard = data && valid(data.team) &&
      /^\/?pages\/board\/board$/.test(options.path || '') ? data.team : ''
    if (data && typeof data.duel === 'string' && /^\d{1,2}-\d{1,2}-(solo|duo|flash)$/.test(data.duel)) {
      this.globalData.challenge = data.duel
      this.globalData.play = typeof data.play==='string' && /^[kf][a-z0-9]{2,5}$/.test(data.play) ? data.play : ''
      this.globalData.saved = typeof data.saved==='string' && /^[0-5]$/.test(data.saved) ? data.saved : ''
      this.globalData.red = data.kit==='red'
    }
  }
})
