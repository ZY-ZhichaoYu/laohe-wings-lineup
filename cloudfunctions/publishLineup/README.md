# publishLineup：发布与互动接口

此函数部署后才会改变线上写入行为；本地代码通过测试并不能证明生产环境已更新。

## 配置与部署顺序

1. 备份数据库集合 lineups 的现有文档及当前云函数版本。
2. 保持数据库客户端权限为 ADMINWRITE，禁止网页直接写入 lineups。
3. 保留原有 `EDIT_SECRET`、`EDIT_HAN_PAIRS` 和 `REVIEW_IP_HASH_SALT`。另建私有集合 `laohe_club_v1`，权限为 `ADMINONLY`。
4. 上传本目录所有运行时 JS 和 `package.json`，排除 `*.test.js`。由云端安装 `@cloudbase/node-sdk` 3.18.3。确认包含 `member-photos.js` 和 `club` 开头的四个模块。
5. 再上传配套前端版本。新函数要求发布请求提供 baseUpdatedAt；旧页面需要刷新，不能继续发布。
6. 如使用本项目之外的照片域名，在 IMAGE_PROXY_ALLOWED_HOSTS 中添加精确主机名，逗号分隔。例如 images.example.com。不支持通配符、HTTP、IP字面量、非443端口。
7. 用测试队伍检查发布、同步、图片导出和并发互动，再通知队员使用。不要在生产数据中留下测试评价。

图片代理默认只放行本项目的两个 CloudBase 应用域名。属于本环境的 cloud:// 文件由服务端 SDK 换取临时 URL，单次仅信任这个 URL 的确切主机；每一跳重定向仍检查白名单。DNS 只使用经过私网/保留地址检查的 IPv4。图片仅接受 JPEG、PNG、WebP、GIF、AVIF，大小上限8MB。

## 编辑口令的繁简兼容

默认逐字校验。只有云函数配置了 `EDIT_HAN_PAIRS`，才允许指定的汉字成对互换，支持同一次输入里混用繁简。每组两个不同的基本区汉字，组间用英文逗号分隔，组与组不能共用字。配置缺失、格式不对或有重叠时，整份配置失效，恢复逐字校验。

解锁和受保护的写入共用一处校验。口令本身仍从 `EDIT_SECRET` 读取，换照链接使用原始值签名。调整繁简配置不会使链接失效，轮换口令则需重新生成链接。两项配置只放在云端，切勿把实际值写入仓库。

## 队伍与云端文档

| workspaceId | docId | matchFormat | 阵型 |
| --- | --- | --- | --- |
| legacy-11 | current | 11 | 433、442、352、4231 |
| wings-8 | current-wings-8 | 8 | 8-232、8-322、8-331 |
| zhiyin-8 | current-zhiyin-8 | 8 | 8-232、8-322、8-331 |

阵容、报名、投票、历史互动按 `workspaceId` 或 `docId` 选择文档，两者同时提供时必须匹配。看台单独使用 `team`，只接受表中三种球队键。

8人快照必须含 workspaceId、matchFormat: 8、匹配的 formation，以及恰好8名首发。首发和替补内号码不能重复。原11人快照可省略新增身份字段，发布后会补齐。

## 发布

请求字段：action: publishLineup、workspaceId、docId、editToken、snapshot、baseUpdatedAt。

baseUpdatedAt 是上一次读取云端文档时的 updatedAtText，首次创建新文档传空字符串。不要用本机当前时间代替。成功响应提供新的 updatedAt，前端应保存作为下一次发布的基准。

- BASE_VERSION_REQUIRED：缺少基准版本，刷新并读取云端后重试。
- VERSION_CONFLICT：其他人已更新，不可自动重试覆盖。保留本地修改，由编辑者重新载入后合并。
- TRANSACTIONS_REQUIRED / TRANSACTION_FAILED：停止写入；没有普通读改写回退。保留本地修改并检查部署或稍后重试。

发布在事务中比较版本并写入，始终保留服务器已有的 reviewsData、attendanceData、mvpVotesData。发布不能用于导入、清空或回滚互动记录；这些字段必须经各自的互动接口操作。所有写入更新时间保持单调递增，避免同毫秒更新共享版本号。

## 验证

无需连接线上数据库即可执行：

    node --test cloudfunctions/publishLineup/security.test.js

测试使用模拟数据库，覆盖权限、队伍隔离、阵型人数、SSRF URL检查、并发报名、发布版本冲突与保留互动、事务失败拒写。上线后仍需在真实 CloudBase 环境验证事务、存储临时URL和手机导出。

## 仍有边界

报名、投票继续自报身份。`submitReview` 与 `replyReview` 拒绝旧客户端写入。旧记录保留，管理员可经 `deleteReview` 和 `deleteReply` 管理。新看台允许本人撤回，由云端判定短号所有权，详见[账号和署名](../../docs/CLUB.md)。

个人换照需要专属邀请令牌，独立于球队账号、队长权限与存储权限。
