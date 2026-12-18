# 老和山足球小程序

提供两支本届八人制球队、历史十一人制、六人球队记忆、抽卡、点球、球队看台和名片。看阵容和玩游戏不需要授权头像。管理员排阵、报名、MVP、原有历史评论及个人换照继续使用网页。

## 测试号和正式账号

[微信测试号](https://developers.weixin.qq.com/miniprogram/dev/devtools/sandbox.html)可用于开发和本人真机预览。腾讯云说明[测试号不能开通微信云开发](https://docs.cloudbase.net/practices/ai-cli-mini-program)。测试版只使用离线名单和内存名片，退出进程后清空演示发言。项目不包含正式云函数，界面标明「本机演示」。没有注册正式账号前不应向朋友宣称已上线。

在仓库根目录用 PowerShell 运行。AppID 在微信公众平台的开发管理中查找，只传 AppID，不需要 AppSecret。启动微信开发者工具后把对应的构建目录作为项目根目录。测试项目和正式项目互相独立。

```powershell
npm.cmd run check
npm.cmd test
$env:LAOHE_TEST_APPID = Read-Host '小程序测试号 AppID'
npm.cmd run build:mini -- --sandbox
```

输出为 `wx-trial/`。其中的 `project.config.json` 包含本机测试号的 AppID，禁止把整个目录提交到 Git。正式包另行构建。

```powershell
$env:LAOHE_MINI_APPID = Read-Host '正式小程序 AppID'
npm.cmd run build:mini
```

输出为 `wx-dist/`。未设置正式 AppID 时只生成占位包用于本地静态验证。脚本从公开名册、网页缩略图和点球模块生成小程序资源，拷贝云端看台服务到独立函数。修改名单或后端后重新构建，避免上传旧文件。不要直接把网页的 `dist/` 当作小程序。

## 微信身份与云端接入

1. 使用正式小程序的管理员微信核对[腾讯云账号关联](https://docs.cloudbase.net/faq/account)，确认目标是球队正在使用的上海环境。按控制台指引使用已有腾讯云环境。遇到不同账号或需转换的确认页先核对影响，无需新建同名集合或重导球队数据。
2. 确认 `lineups` 可读不可直接写，`laohe_club_v1` 为 `ADMINONLY`。参照[球队看台](../docs/CLUB.md)设置队长。两支八人制分别读 `current-wings-8` 与 `current-zhiyin-8`，十一人制读 `current`。只投影比赛和名单字段。读取失败时会标明使用随包资料。
3. 部署 `wx-dist/cloudfunctions/clubWeChat`，入口 `index.main`，Node.js 18 或兼容版本，安装目录中声明的依赖。独立配置环境变量 `CLUB_WECHAT_APPID` 为正式小程序 AppID，保持仅供小程序调用，不创建公开 HTTP 路由。确保云调用配置包含 `security.msgSecCheck`。不要给该函数添加网页管理员编辑口令。
4. 原生端通过 `wx.cloud.init` 初始化，服务端比较本次上下文与微信 SDK 提供的身份，并核对允许的应用。缺失、冲突、未配置或内容检查失败均拒绝写入。昵称和头像由本人通过[微信头像昵称填写](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/userProfile.html)确认。昵称与评论在服务端走[文本检查](https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_msgseccheck.html)。不展示或记录微信登录标识、密钥和会话。
5. 依据实际功能核对小程序名称、主体、服务类目、头像昵称用途、用户内容治理、隐私指引、联系方式、备案及微信后台提示。不要自动代替管理员确认协议或点付费服务。体验版核实后，再由管理员按平台流程提交审核与发布。
6. 正式版验收需要两部手机，用同一微信确认短号恢复、另一微信确认重名分离，再核对队内权限、跨端展示、队长审核、举报、头像更换、弱网和真实扫码分享。测试号预览不等于正式账号验收。

## 点球和照片

本届 33 人可参加人机、双人和闪电扑救。张天乐的亮度与汪昌强的称号使用网页相同规则。战绩只存在本机，不修改原卡。旧 14 号钱诚浩和本届 14 号范小睿保持独立，球队记忆不会额外进入点球名单。分享只包含球队与对阵参数，不包含编辑口令、照片邀请或队内内容。

## 给朋友试用

1. 在微信开发者工具中打开正式构建目录。分别切换三支球队，首页应显示「云端阵容」。出现「离线名单」时仍可看卡和玩点球。若刚激活云环境，请核对两个控制台中的环境 ID 和项目 AppID，等绑定同步后重新编译。不要重新导入阵容或开放数据库写权限。
2. 管理员用「预览」扫码，在「我的」确认显示「微信登录」。请本人选择常用昵称，头像选填。保存后应出现固定短号，重新打开后短号不变。若读取正常但保存失败，检查微信云函数的[文本检查权限](https://docs.cloudbase.net/faq/knowledge/cloud-call-604101-permission-error)，保留服务端检查。
3. 开发者工具上传代码后，在[微信公众平台](https://mp.weixin.qq.com/)的「管理 → 版本管理 → 开发版本」核对版本号，选择要体验的版本。在「成员管理 → 体验成员」添加朋友，向体验成员提供后台的体验版二维码。朋友使用自己的微信进入，无需开发权限或网站编辑口令。
4. 用两部手机确认名片、球迷区与队内区的区别。用双人同屏验证交接时隐藏射门方向。确认小屏幕下头像为圆形、阵容人数和分享按钮各自完整、六人记忆入口为两行三列。测试完成后再单独决定是否提审。
