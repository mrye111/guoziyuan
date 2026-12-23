# 果子园 3.0

虎牙主播果子的应援站。使用 React 19、TypeScript、Vite 和 Tailwind CSS。首屏以 CSS 3D 展开云端小卡，镀铬挂件共享 WebGL 2 画布，在不支持 WebGL 或选择减少动态效果时显示静态图形。点击小卡或爱心可以打 Call，左右滑动或使用方向键可以切换封面。自动轮播由访客手动开启。

同一浏览器首次进入首页播放约 3 秒开场，回访约 0.8 秒。点击、滚动或按键均可跳过。直达栏目和开启减少动态效果时直接展示内容。

## 本地开发

使用 Node.js 22.23 或 24。相册服务使用 `node:sqlite` 和 `sharp`，安装时保留当前平台的可选依赖。

```bash
npm install --legacy-peer-deps
npm run dev                      # http://localhost:5173
```

```bash
npm run build    # 类型检查 + 打包到 dist/
npm run preview  # 本地预览构建产物
npm run review   # 构建并在 127.0.0.1:4173 验收，照片和表情包均使用本机临时目录
npm run test:server  # 仅在回环地址运行后端防护回归
```

## 维护内容

| 位置 | 用途 |
|---|---|
| `src/data/content.ts` | 配置内置表情包、社交链接、留言示例。设置 `fanEmail` 后显示投稿邮箱 |
| `public/music/love-frequency.mp3` | 右下角播放器使用 Sasablue《恋爱频率》。曲目信息配置在 `content.music`，进站尝试循环播放，浏览器限制时等待首次有效交互。主动暂停及音量设置保存在访客浏览器中 |
| `src/data/huya-photos.json`、`src/data/huya-frames.json` | 初始照片与视频定格的出处记录。`second` 是截帧秒数，`focusX` 为横向取景百分比 |
| `src/data/timeline.ts` | 按月整理的时光轴事件。使用 B 站 BV 号或虎牙视频 ID，切片按发布日期记录，回放按直播日期记录 |
| `server/gallery-seed.json`、`public/photos/` | 首次初始化相册的 62 张照片、来源、首页轮播与月份封面。总览按卡片尺寸取 `thumbs/` 或 `grid/`，整图取 `screen/` 长边最多 1600 像素 |
| `public/memes/` | 内置 GIF 使用同名 WebP 首帧预览。桌面悬停或键盘聚焦可播放，手机点开查看原动图 |
| `public/fonts/` | 本地字形和授权说明，中文标题只包含“果子园”三个字 |
| `src/components/` | 按章节划分的组件，封面样式在 `src/cover.css`，公共样式在 `src/index.css` |

## 照片管理

打开 `/admin.html`，使用站主账号和密码登录。桌面左侧菜单可切换照片库、首页轮播、时光轴封面和账号设置，手机点左上角展开菜单。`dev`、`preview`、`review` 每次启动都会创建独立的测试账号与数据库，终端会提示 `local-login.json` 所在位置。

登录会话有效期为 8 小时，刷新页面会恢复登录。退出使当前会话失效。在「账号设置」中输入当前密码和新密码，保存后所有设备都需要重新登录。新密码长度为 12 至 128 个字符。同一来源在 10 分钟内验证失败 5 次后将暂时限制登录。

上传 JPG、PNG、WebP 后生成三档 WebP 草稿，单张上限 8 MiB、5000 万像素。在照片库中修改标题、出处和顺序，点「上架」后可选作首页轮播或月份封面。点击「保存更改」一次提交，访客刷新页面即可看到。下架前先替换已引用的封面，恢复时从草稿重新上架。下架会隐藏公开列表中的照片，已知图片直链仍可访问。展馆支持滑动、方向键切换和 Esc 关闭，整图保留原画幅。

相册服务 `server/gallery.mjs` 监听 `127.0.0.1:8788`。首次启动从种子文件和三档图片初始化。后续以 `GALLERY_DIR` 下的 `private/gallery.sqlite` 为准，保存说明、排序、上下架状态和封面引用。Nginx 直接从 `files/` 提供独立图片地址。备份时暂停写入或使用 SQLite 在线备份，连同 `files/` 一起保存。`private/account.json` 保存账号与加盐密码哈希，仅服务账号可访问。

## 直播、回放与高能切片

放映厅在开播时展示虎牙直播间，休息时从最近收录日优先选择可站内播放的 B 站回放。`src/data/content.ts` 的 `pinnedClips` 接受切片清单中的 BV 号，按顺序置顶最多两条。空位优先展示最新发布的切片，同一天内按发布时间排序，第二条兼顾不同作者。点「浏览全部切片」可搜索、排序和翻页。

日历合并不同来源，按播放地址去重，月度统计同时列出日期数和录像条数。同一天可能有多段录像，也可能收录了不同平台的版本。空白日期表示未收录回放。

| 文件 | 来源 | 更新方式 |
|---|---|---|
| `src/data/streams.json` | [B 站果子纯净流录播](https://space.bilibili.com/3707028832783215/lists/8892206?type=season) | `npm run fetch-replays` |
| `src/data/huya-streams.json` | [虎牙直播录像](https://www.huya.com/video/u/1199666136547?tabName=live&pageIndex=1) | `npm run fetch-huya`，合并新数据并保留历史 |
| `src/data/bili-streams.json` | [B 站补充录播](https://space.bilibili.com/44883841/upload/video) | 人工整理链接 |
| `src/data/bili-clips.json` | [果子合集](https://space.bilibili.com/44883841/lists/8904357?type=season)与已收录 UP 主的 B 站投稿 | `npm run fetch-clips` 抓取合集与近期投稿，`npm run fetch-clips -- --from-site` 合并线上清单 |
| `public/live-status.json` | [虎牙 158924](https://www.huya.com/158924) | 本地运行 `npm run fetch-live-status`，线上服务器由 cron 单独更新 |

正式站每小时第 15 和 45 分钟运行 `guoziyuan-clips.timer`，根据 `scripts/bili-clip-search.mjs` 中的 UP 主 UID、标题和时长筛选 B 站最新搜索结果，并合并原有合集。搜索范围受公开页面收录进度影响。切片按 BV 号去重，保留手动标题，写入完成后原子替换清单。页面打开时加载 `/bili-clips.json`，可见期间每 10 分钟复查一次，读取失败时保留已加载的切片。

`.github/workflows/update-replays.yml` 每天北京时间 11:17 计划同步虎牙录像、B 站纯净流回放并将线上切片清单归档到仓库。回放数据进入日历仍需构建前端。开播状态由服务器定时任务使用 `LIVE_STATUS_OUT` 单独更新，浏览器每 2 分钟轮询一次。

高能切片与日历中的 B 站回放共用[官方外链播放器](https://player.bilibili.com/)。点击后按 BV 号加载，关闭后移除播放器。虎牙回放仍在新标签页打开。站点只保存视频信息和链接，封面由浏览器按需从 B 站加载。同步按 BV 号合并，保留其他 UP 主的手动选片。来源不可用时保留上次成功的清单。

部署切片同步服务时，将 `package.json`、`package-lock.json` 和 `scripts/{fetch-clips,bili-clip-search}.mjs` 放入 `/opt/guoziyuan/clip-sync/`，执行 `npm ci --omit=dev --legacy-peer-deps --ignore-scripts`。首次部署将 `src/data/bili-clips.json` 复制为 `data/bili-clips.json`，该目录由服务账号写入、Nginx 读取。安装 `server/guoziyuan-clips.{service,timer}` 至 `/etc/systemd/system/`，执行 `systemctl daemon-reload` 和 `systemctl enable --now guoziyuan-clips.timer`。在站点 `server` 块引入 `server/guoziyuan-clips.conf` 的已安装副本，检查配置并重载 Nginx。可随时用 `systemctl start guoziyuan-clips.service` 补跑，用 `journalctl -u guoziyuan-clips.service` 查看结果。

## 表情包广场（公开上传）

- **后端**：`server/meme-api.mjs`（零依赖 node:http），跑在服务器 `127.0.0.1:8787`（systemd 服务 `guoziyuan-api`），nginx 反代 `/api/`
- **存储**：文件在服务器 `/opt/guoziyuan/uploads/files/`（nginx `^~ /memes/uploads/` 直接静态服务），索引 `index.json`
- **防护**：单张图片 8 MiB 上限，每个来源每分钟最多 2 次上传，滚动 24 小时最多 15 次。10 分钟内删除鉴权失败 5 次后进入冷却。Nginx 必须在 `/api/` 内配置 `proxy_set_header X-Real-IP $remote_addr;`。详见[防护验收记录](server/SECURITY.md)。
- **删除**：上传者凭 localStorage 里的令牌删自己的；管理员用 `/opt/guoziyuan/uploads/admin-token`（请求头 `X-Admin-Token`）可删任意
- `npm run dev` 和 `npm run preview` 将 `/api/memes`、`/api/health` 和 `/memes/uploads` 代理到生产站点。验证表情包上传和删除请使用 `npm run review`，每次启动会创建新的临时目录。

## 部署

推送 `main` 后 GitHub Actions 自动构建并 rsync 部署到自有服务器（`.github/workflows/deploy.yml`）：`ubuntu@101.35.250.122:/opt/guoziyuan/web`，由 nginx 服务 `guoziyuan.cn`。

服务器部署需要在仓库 **Settings → Secrets and variables → Actions** 添加 `GUOZIYUAN_DEPLOY_KEY`（专用部署私钥，公钥已加到服务器 `~ubuntu/.ssh/authorized_keys`）。

GitHub Actions 部署前端。相册服务独立部署，首次上线时先准备三档种子图片，再启用服务和反向代理。

1. 在 `/opt/guoziyuan/gallery-app` 放置 `package.json`、`package-lock.json`、`server/gallery.mjs`、`server/gallery-seed.json` 和用于查重的 `public/memes/`，运行 `npm ci --omit=dev --legacy-peer-deps --include=optional`。同步更新独立表情包服务的 `server/meme-api.mjs` 并重启该服务。
2. 为服务账号创建可写的 `/opt/guoziyuan/gallery`，确保 Nginx 可读取 `files/`。首次部署或从旧版升级时，以服务账号执行 `node server/gallery.mjs --init-account`，通过标准输入传入含 `username`、`password` 的 JSON。账号允许 3 至 48 位字母、数字、点、下划线和连字符。已有账号时初始化会中止。
3. 将 `server/guoziyuan-gallery.service` 安装至 `/etc/systemd/system/`，运行 `systemctl daemon-reload` 和 `systemctl enable --now guoziyuan-gallery`。更新服务代码后重启该服务，重启会使已有登录会话失效。
4. 将 `server/guoziyuan-gallery.conf` 安装到 `/etc/nginx/`，在站点的 `server` 块内引入 `include /etc/nginx/guoziyuan-gallery.conf;`。运行 `nginx -t` 通过后重载，验证 `/api/gallery` 和返回的图片地址。

## 边界

星光留言存在访问者浏览器 localStorage；表情包广场是**公开共享**的（见上节）；原始照片素材放在本地 `果子素材/`（已 gitignore），仓库只提交 `public/` 里的副本。部署流程继续排除服务器上的旧 `clips/` 目录。
