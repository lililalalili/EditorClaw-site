# 听一听 · 登录后在线播放

这是现有本机 ZIP 版的独立在线版本。代码可公开；音频、完整曲库和登录邮箱名单不提交 GitHub。
部署目标是 Cloudflare Workers + Access + 私有 R2。**仅把这些文件放到 GitHub Pages 不会得到可用的登录版**。

## 当前状态

已提供服务端签名验证、邮箱白名单、私有音频流、中文/英文点播、播放控制、变速、循环、收藏、最近播放与进度恢复。
运行时不依赖大模型。浏览器语音识别为可选能力，会在启用前提示浏览器厂商可能在线处理语音。

本目录以 `_` 开头，默认不会成为现有 Jekyll/GitHub Pages 网站入口。原 `/learning/english-audio/` 保持原样。
完整音频不在本目录的版本记录中。准备、上传和发布是三个独立步骤，准备命令不会上传任何数据。

## 访问保护

- Cloudflare Access 负责邮箱验证码登录，只允许指定的三个邮箱；Cloudflare 管理账号采用什么登录方式，与访客登录方式是两件事。
- Worker 再用 `jose` 验证 Access JWT 的 RS256 签名、issuer、audience、过期时间、必要声明和邮箱白名单。
- 仅提供邮箱请求头、伪造 Cookie、错误应用签名或过期凭据均无法访问资源。
- `run_worker_first: true` 确保 HTML、JS、API、音频均经过身份校验；配置不完整时返回 503，默认拒绝访问。
- `workers.dev`、预览网址关闭；Worker 只接受配置的正式域名。
- R2 的 `r2.dev` 和直接 R2 域名必须保持关闭；音频只能由验证身份后的 Worker 读取。
- 上传程序会在上传前和发布曲库前检查 R2 未开放公开访问；检查失败即停止。
- 音频、目录和网页响应都设置 `private, no-store`，不部署 Service Worker，不建立离线音频库。
- 浏览器播放支持 HTTP Range / 206，拖动进度不需要先下载完整文件。
- 登出或检测到失效会话后停止播放、清除媒体地址与页面曲库。已经授权传输或缓冲到设备的内容无法远程收回；本应用不是 DRM，不能阻止授权用户录音/保存。
- Access 和 Worker 的白名单都应同步更新。Access 撤销会话的传播及已缓冲音频可能有延迟。
- 不发送站点自建遥测；Cloudflare 作为托管和登录服务可能保存自身访问/认证日志。Worker 可观测日志默认关闭。

## 部署前的账户设置

需要 Node.js 22+、现有 Cloudflare 账号、该账号内可用的 R2，以及该账号能管理的自定义域名。
R2 或账户开通如出现付款/订阅提示，应由账户本人确认；代码不会替你开通付费计划。
若 `editorclaw.ai` 不在这个 Cloudflare 账号中，应先确认域名管理方式；不要在没有备份既有 DNS 的情况下修改域名服务器。

1. Cloudflare Zero Trust → Settings / Integrations → Identity providers，启用 **One-time PIN**。
2. Access → Applications 新建 **Self-hosted application**，覆盖播放器完整域名，例如 `audio.editorclaw.ai`，不只保护首页路径。
3. 新建 Allow policy，Include 仅填写被授权的三个具体邮箱；不要使用 Everyone、邮箱域名通配或 Bypass。选择 One-time PIN 登录，建议会话 24 小时。
4. 保存应用，记录应用 AUD 和 `https://团队名.cloudflareaccess.com`。Cloudflare Account ID 在管理后台可查看。
5. 建立独立 R2 bucket `editorclaw-textbook-audio-private`，保持 Public Development URL disabled，无直接 R2 custom domain。
6. 以下命令在 `_apps/english-audio-online` 中运行。

```sh
npm ci
npx wrangler login
npm run configure
```

`configure` 只在本机写入 `deployment-settings.private.json` 和 `wrangler.private.json`，提示填入账号 ID、正式域名、团队域名、AUD、bucket 和邮箱白名单。这些文件已加入 `.gitignore`。
若已拿到预填的 `deployment-settings.private.json`，先放到本目录，再运行 `configure`；已有项可直接回车保留。
不要把 Cloudflare token、API key 或密码放进该配置，也不要粘贴进聊天或公开 Issue。

如果还未建立 R2 bucket，可在完成配置后运行：

```sh
npx wrangler r2 bucket create editorclaw-textbook-audio-private --config wrangler.private.json
```

准备原始音频并部署：

```sh
npm test
npm run prepare-audio -- "/自己的路径/AI音频点播app.zip"
npm run deploy
npm run upload-audio
```

部署命令先发布默认拒绝访问的 Worker，再通过标准输入设置服务端 `ALLOWED_EMAILS` secret。音频上传前会检查 R2 的公开入口状态；先上传所有音频，全部成功后才替换 `catalog.json`。中断时不会替换旧曲库，重新运行上传命令即可。
音频按 SHA-256 生成存储键，原 ZIP 中文目录和原始文件名保存在受保护的曲库中。旧音频不会被自动删除，以免更新失败破坏既有数据。

## 发布验收

- 未登录：访问首页必须先登录；直接请求目录及 MP3 不能获得内容。
- 白名单中的三个邮箱：均能收到验证码并访问播放器。其他邮箱无权访问。
- 用“练习五”和“Reading five”点播同一篇；Unit 1 Topic words 存在多个来源时先选择。
- 检查暂停、继续、重播、停止、变速、收藏、重新打开后的进度恢复。
- 用 iPhone Safari 检查在线播放、拖动进度、锁屏与可选语音输入；这些设备行为不能由桌面模拟测试替代。
- 退出后用新的无痕窗口访问旧 MP3 地址，确认无权访问；不要把已登录设备的缓存播放误当成未登录访问成功。
- 确认 R2 所有公开入口关闭。登录成功且允许名单生效后再分享播放器网址。

## 自动验证

`npm test` 会构建并运行签名/白名单/匿名请求/配置缺失/备用域名/HTTP Range/播放器/页面交互测试。
若本机存在预填配置，权限测试会用实际允许邮箱签发仅测试用 JWT；测试密钥临时生成，永不用于正式部署。
页面交互测试使用 jsdom 与模拟媒体状态，不代表 iPhone 真机或 Cloudflare 线上验收。

```sh
npx wrangler deploy --dry-run
```

该命令只验证打包，不发布。实际 Cloudflare 登录配置、R2 账号权限、DNS 和邮件投递仍需在部署后验收。

## 官方参考

- [Access 邮箱验证码](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)
- [Worker 验证 Access JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- [私有 R2 与公开入口](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- [Worker 优先于静态资源](https://developers.cloudflare.com/workers/static-assets/binding/)
