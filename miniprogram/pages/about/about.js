const { sandbox }=require('../../generated/channel')
const web='https://laohe-wings-lineup-d3cz65831519b-1429692601.tcloudbaseapp.com/'
const ui=require('../../utils/cloud')
Page({
  data:{sandbox},
  website(){ wx.setClipboardData({data:web+'?team='+ui.appTeam()}) },
  privacy(){
    if(!wx.openPrivacyContract)return ui.toast('请升级微信查看官方隐私指引')
    wx.openPrivacyContract({fail:()=>ui.toast('当前版本尚未提供微信隐私指引')})
  }
})
