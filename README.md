# 果子园 3.0

虎牙主播果子的应援站。使用 React 19、TypeScript、Vite 和 Tailwind CSS。首屏以 CSS 3D 展开云端小卡，镀铬挂件共享 WebGL 2 画布，在不支持 WebGL 或选择减少动态效果时显示静态图形。点击小卡或爱心可以打 Call，左右滑动或使用方向键可以切换封面。自动轮播由访客手动开启。

同一浏览器首次进入首页播放约 3 秒开场，回访约 0.8 秒。点击、滚动或按键均可跳过。直达栏目和开启减少动态效果时直接展示内容。

## 本地开发

```bash
npm install --legacy-peer-deps
npm run dev                      # http://localhost:5173
```

```bash
npm run build    # 类型检查 + 打包到 dist/
npm run preview  # 本地预览构建产物
npm run review   # 构建并在 127.0.0.1:4173 验收，表情包使用本机独立临时目录
npm run test:server  # 仅在回环地址运行后端防护回归
```

## 维护内容

| 位置 | 用途 |
|---|---|
| `src/data/content.ts` | 配置写真、内置表情包、社交链接、留言示例。设置 `fanEmail` 后显示投稿邮箱 |
| `public/music/love-frequency.mp3` | 右下角播放器使用 Sasablue《恋爱频率》。曲目信息配置在 `content.music`，进站尝试循环播放，浏览器限制时等待首次有效交互。主动暂停及音量设置保存在访客浏览器中 |
| `src/data/huya-photos.json` | 虎牙照片的原帖、日期和图号。大图底部链接到本人投稿或直播回放，日期取发布日或直播分组日期 |
| `src/data/huya-frames.json` | 展馆开头的视频定格。`second` 记录截帧秒数，`focusX` 控制横图在竖版卡片上的水平取景百分比，完整照片保留原画幅 |
| `src/data/timeline.ts` | 按月整理的时光轴，`cover` 对应当月虎牙照片编号。事件使用 B 站 BV 号或虎牙视频 ID，切片按发布日期记录，回放按直播日期记录 |
| `public/photos/` | 总览按卡片像素需求取 `thumbs/` 或 `grid/`。日常浏览用 `screen/` 长边 1600 的 WebP，打开或放大照片时按屏幕实际像素需求切换至 `full/` 长边 3840 的 JPEG。点「8K 超分」后才加载 `8k/` 长边 7680 的 WebP |
| `public/memes/` | 内置 GIF 使用同名 WebP 首帧预览。桌面悬停或键盘聚焦可播放，手机点开查看原动图 |
| `public/fonts/` | 本地字形和授权说明，中文标题只包含“果子园”三个字 |
| `src/components/` | 按章节划分的组件，封面样式在 `src/cover.css`，公共样式在 `src/index.css` |

写真查看器支持双指缩放、双击、鼠标滚轮和拖动。左右方向键切图，`+`、`-` 调整倍率，`0` 恢复完整画幅。超分尺寸指处理后的输出尺寸。下载期间可以继续操作预览，切图或退出查看器会释放当前图片。

## 直播、回放与高能切片

放映厅在开播时展示虎牙直播间，休息时从最近收录日优先选择可站内播放的 B 站回放。`src/data/content.ts` 的 `pinnedClips` 接受切片清单中的 BV 号，按顺序置顶最多两条。空位按发布日期从新到旧补齐，同日优先短片，尽量选择不同作者。点「浏览全部切片」可搜索、排序和翻页。

日历合并不同来源，按播放地址去重，月度统计同时列出日期数和录像条数。同一天可能有多段录像，也可能收录了不同平台的版本。空白日期表示未收录回放。

| 文件 | 来源 | 更新方式 |
|---|---|---|
| `src/data/streams.json` | [B 站果子纯净流录播](https://space.bilibili.com/3707028832783215/lists/8892206?type=season) | `npm run fetch-replays` |
| `src/data/huya-streams.json` | [虎牙直播录像](https://www.huya.com/video/u/1199666136547?tabName=live&pageIndex=1) | `npm run fetch-huya`，合并新数据并保留历史 |
| `src/data/bili-streams.json` | [B 站补充录播](https://space.bilibili.com/44883841/upload/video) | 人工整理链接 |
| `src/data/bili-clips.json` | [果子合集](https://space.bilibili.com/44883841/lists/8904357?type=season)等 B 站投稿 | `npm run fetch-clips` 同步合集，其他 UP 主的投稿可手动补入 |
| `public/live-status.json` | [虎牙 158924](https://www.huya.com/158924) | 本地运行 `npm run fetch-live-status`，线上服务器由 cron 单独更新 |

`.github/workflows/update-replays.yml` 每天北京时间 11:17 分别同步虎牙录像、B 站纯净流回放和切片合集。更新进入仓库后，需要重新构建前端才会出现在日历中。默认 Actions 令牌产生的推送通常不会触发部署工作流，可以单独运行 Deploy。开播状态独立于前端构建，浏览器每 2 分钟轮询一次。服务器定时任务使用 `LIVE_STATUS_OUT` 指向站点根目录的状态文件。

高能切片与日历中的 B 站回放共用[官方外链播放器](https://player.bilibili.com/)。点击后按 BV 号加载，关闭后移除播放器。虎牙回放仍在新标签页打开。站点只保存视频信息和链接，封面由浏览器按需从 B 站加载。同步按 BV 号合并，保留其他 UP 主的手动选片。来源不可用时保留上次成功的清单。

## 表情包广场（公开上传）

- **后端**：`server/meme-api.mjs`（零依赖 node:http），跑在服务器 `127.0.0.1:8787`（systemd 服务 `guoziyuan-api`），nginx 反代 `/api/`
- **存储**：文件在服务器 `/opt/guoziyuan/uploads/files/`（nginx `^~ /memes/uploads/` 直接静态服务），索引 `index.json`
- **防护**：单张图片 8 MiB 上限，每个来源每分钟最多 2 次上传，滚动 24 小时最多 15 次。10 分钟内删除鉴权失败 5 次后进入冷却。Nginx 必须在 `/api/` 内配置 `proxy_set_header X-Real-IP $remote_addr;`。详见[防护验收记录](server/SECURITY.md)。
- **删除**：上传者凭 localStorage 里的令牌删自己的；管理员用 `/opt/guoziyuan/uploads/admin-token`（请求头 `X-Admin-Token`）可删任意
- `npm run dev` 和 `npm run preview` 将 `/api` 和 `/memes/uploads` 代理到生产站点。验证上传和删除请使用 `npm run review`，每次启动会创建新的临时目录。

## 部署

推送 `main` 后 GitHub Actions 自动构建并 rsync 部署到自有服务器（`.github/workflows/deploy.yml`）：`ubuntu@101.35.250.122:/opt/guoziyuan/web`，由 nginx 服务 `guoziyuan.cn`。

服务器部署需要在仓库 **Settings → Secrets and variables → Actions** 添加 `GUOZIYUAN_DEPLOY_KEY`（专用部署私钥，公钥已加到服务器 `~ubuntu/.ssh/authorized_keys`）。

## 边界

星光留言存在访问者浏览器 localStorage；表情包广场是**公开共享**的（见上节）；原始照片素材放在本地 `果子素材/`（已 gitignore），仓库只提交 `public/` 里的副本。部署流程继续排除服务器上的旧 `clips/` 目录。
