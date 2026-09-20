# 听一听 · 本机英语音频点播

纯静态网页，部署在现有 GitHub Pages 网站的 `/learning/english-audio/`。
不需要后端、账号、商业模型 API 或构建步骤。**仓库不包含教材音频**。

## 使用

1. iPhone 用 Safari 打开网页；若使用“添加到主屏幕”，建议先添加，再从图标打开并导入。
2. 将自己的原始教材音频 ZIP 保存到“文件”，点击“导入音频 ZIP”。
3. 等待校验和保存完成。输入“练习五”“Reading five”“课本第一单元词汇”，或直接点选曲目。
4. 支持暂停、继续、重播、停止、单曲循环、变速、收藏、最近播放和进度恢复。

Reading / Practice / Exercise / 练习 1–10 是同义点播。不需要说年级、册别。
当标题在多个来源中重复时，需要选择来源，不会任意播放第一项。

## 隐私、存储和限制

- 音频 ZIP 在本机 Web Worker 中逐项读取、解压及 CRC32 校验；原目录和文件名保留。
- 兼容 UTF-8 和本套附件的 GBK/GB18030 中文 ZIP 文件名编码。只读取 MP3。
- IndexedDB 保存本机音频，localStorage 保存收藏、最近播放和进度。文字指令在本机按规则解析。
- 不包含分析统计、广告、遥测、外部脚本或上传接口。CSP 禁止页面网络连接；只从本站加载静态代码。
- 初次打开网页仍会请求现有网站的静态资源，网站托管方可能有常规访问日志。
- 浏览器语音识别是可选能力，须单独同意，指令录音可能由浏览器厂商服务处理，不保证离线。键盘听写也遵循系统自己的隐私设置。
- Service Worker 只缓存该目录下显式列出的网页资源，不缓存 MP3 或用户 ZIP，不修改网站其他功能的缓存。
- 页面缓存完成且音频导入后，文字点播与播放可离线使用。网页按钮的语音识别、后台播放、锁屏控制取决于浏览器和系统支持。
- 数据只属于当前设备、浏览器及网站存储空间，不会跨设备同步。Safari 与主屏幕网页应用不应假定共用数据。
- 浏览器可能回收存储；无痕浏览或清除网站数据也会丢失音频。**必须保留原 ZIP**。申请持久存储不是永久保存保证。
- 同域名下其他受信任网页共享浏览器存储安全边界；本应用不是加密保险库。不要在同一域名托管不可信脚本。
- 新曲库全部导入后才切换；失败保留旧曲库。替换时需同时容纳新旧数据，空间不足会提示失败。
- 限制：ZIP 512 MiB、解压总量 512 MiB、单 MP3 32 MiB、最多 2000 个目录项。暂不支持 ZIP64、加密、分卷、符号链接。

## 源码

`catalog.mjs` 根据用户导入的实际目录生成曲库，没有随网页发布固定教材清单。
`intent.mjs` 提供中英文解析；`zip.mjs` 校验 ZIP；`storage.mjs` 管理事务；`player.mjs` 管理音频状态；`app.mjs` 连接界面。

第三方依赖仅 `vendor/fflate.mjs`（fflate 0.8.2 的 `esm/browser.js`，MIT，原样随站点提供）；许可证见 `vendor/fflate-LICENSE.txt`。运行时不依赖 npm 或 CDN。

更新静态资源时须同步修改 `sw.js` 的 CACHE 版本。新缓存下载后，关闭该应用的所有页面再打开以启用更新。

## 测试

Node 22+：

```sh
node --test learning/english-audio/tests/core.test.mjs learning/english-audio/tests/player.test.mjs
```

完整验收可通过环境变量指定私有测试资料（不提交这些资料）：

- `AUDIO_SOURCE_ZIP`：原始 ZIP 路径，校验全部 118 个文件的 CRC、目录及总量。
- `NATIVE_CATALOG`：原生 App 的 tracks.json，核对完整路径和元数据。
- `FAKE_IDB_MODULE`：外部安装的 fake-indexeddb 6.2.4 的 `build/esm/index.js`，运行 storage.test.mjs。

```sh
node --test learning/english-audio/tests/*.test.mjs
```

测试依赖不参与网站运行。不要把任何教材 MP3、原始 ZIP、浏览器用户数据或 API 密钥加入仓库。
