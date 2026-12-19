Component({
  data: { selected:0, tabs:[{"pagePath":"pages/home/home","text":"阵容"},{"pagePath":"pages/board/board","text":"看台"},{"pagePath":"pages/penalty/penalty","text":"游戏"},{"pagePath":"pages/me/me","text":"我的"}] },
  methods: {
    choose(e) {
      const index = Number(e.currentTarget.dataset.slot)
      const tab = this.data.tabs[index]
      if (tab && index !== this.data.selected) wx.switchTab({ url:'/'+tab.pagePath })
    }
  }
})
