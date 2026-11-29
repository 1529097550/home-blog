# 动态博客部署指南

零第三方依赖，只需要 **Node.js 22.5+**（内置 `node:sqlite`）。

## 为什么不用 Express / better-sqlite3

最初用 Express + better-sqlite3 写的，但那两个都需要 npm 安装，而 `better-sqlite3` 还要编译原生模块，在 WSL 里容易卡在 node-gyp。

现在全部改用 Node 标准库：

| 需求 | 之前 | 现在 |
|---|---|---|
| HTTP 服务 | Express | `node:http` |
| 数据库 | better-sqlite3 | `node:sqlite`（内置） |
| Markdown | marked + sanitize-html | 自己写的渲染器 |
| 文件上传 | multer | 手写 multipart 解析 |
| 密码哈希 | bcrypt | `node:crypto` 的 scrypt |

结果：**`npm install` 完全不需要跑**，`node server.js` 直接启动。

## 快速开始

```bash
cd server

# 1. 配置（可选，不配也有默认值）
cp .env.example .env
# 编辑 .env，改掉 ADMIN_PASSWORD

# 2. 启动
node server.js
```

看到这些输出就成功了：

```
[db] 存储后端：sqlite  数据目录：.../server/data
  首次启动，已创建管理员账号
  用户名：admin
  密码：  admin123          ← 你设的密码
  博客服务已启动
  前台：   http://localhost:3000/
  后台：   http://localhost:3000/admin/
```

首次启动会自动：
- 创建 `data/blog.db`
- 建表
- 写入 2 篇示例文章
- 创建管理员账号

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | 3000 | 监听端口 |
| `HOST` | 0.0.0.0 | 监听地址，`0.0.0.0` 才能被外部访问 |
| `SITE_TITLE` | 个人博客 | 站点标题 |
| `SITE_SUBTITLE` | （见默认） | 副标题 |
| `SITE_URL` | http://localhost:PORT | RSS/Sitemap 里的绝对地址，**必须改成实际访问地址** |
| `ADMIN_USER` | admin | 管理员用户名 |
| `ADMIN_PASSWORD` | admin123 | 仅首次启动时使用，之后以数据库为准 |
| `DATA_DIR` | server/data | 数据库和图片目录 |

## 后台功能

访问 `/admin/`：

- **文章列表**：显示发布状态、日期、阅读时长、浏览量
- **新建文章**：Markdown 编辑器 + 实时预览，左右分栏
- **草稿/发布**：草稿不出现在前台，发布后才可见
- **图片上传**：拖拽进编辑区、粘贴截图、或点「图片」按钮
- **快捷操作**：`Ctrl+S` 存草稿，Tab 插入缩进

## 前台功能

- 服务端渲染，**不依赖 JavaScript**（对 SEO 友好）
- 搜索、标签筛选（通过 URL 参数，可分享）
- 文章列表分页，首页首篇高亮显示
- 侧栏含搜索、标签云、热门文章（按浏览量）
- 文章目录自动生成，宽屏固定在右侧，顶部有阅读进度条
- 上下篇、相关文章
- 显示发布时间（本地时区，精确到分钟）与字数，不再估算阅读时长
- 浏览量统计
- 独立页面：`/archive` 归档、`/tags` 标签云、`/about` 关于
- RSS（`/feed.xml`）和 Sitemap（`/sitemap.xml`）

### 补全示例文章

新库首次启动会自动写入 6 篇示例文章。如果数据库已经初始化过，想补充这些示例，执行：

```bash
node scripts/seed-extra.js
```

只插入数据库里不存在的 slug，不会覆盖已有文章。示例内容在 `seed-data.js` 中修改。

### 自定义「关于」页

在 `.env` 里设置 `SITE_ABOUT`，段落之间空一行；留空则使用默认文案。

## 在 home-server 上部署

### 1. 启动服务

```bash
cd ~/home-blog/server
export PORT=3000
export SITE_URL=http://home-server.tail09f197.ts.net:3000
node server.js
```

### 2. 用 Tailscale 暴露

```bash
# 仅内网可见
tailscale serve --bg --http=3000 http://127.0.0.1:3000

# 或者用 nginx 反代（你已经在 8090 跑着 nginx 了）
```

nginx 配置示例：

```nginx
server {
    listen 8090;
    server_name home-server.tail09f197.ts.net;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 3. 开机自启（systemd）

```bash
sudo tee /etc/systemd/system/home-blog.service > /dev/null <<'EOF'
[Unit]
Description=Home Blog
After=network.target

[Service]
Type=simple
User=你的用户名
WorkingDirectory=/home/你的用户名/home-blog/server
Environment=PORT=3000
Environment=SITE_URL=http://home-server.tail09f197.ts.net:3000
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now home-blog
sudo systemctl status home-blog
```

### 4. 定时备份

```bash
# 每天凌晨 3 点备份
(crontab -l 2>/dev/null; echo "0 3 * * * cd /home/你的用户名/home-blog/server && /usr/bin/node scripts/backup.js >> backups/cron.log 2>&1") | crontab -
```

## 数据位置

```
server/
├── data/
│   ├── blog.db          ← SQLite 数据库（全部文章）
│   ├── blog.db-wal      ← WAL 日志
│   └── uploads/         ← 上传的图片
└── backups/             ← 备份快照
```

**备份就是把 `data/` 整个复制走。** 或者跑 `node scripts/backup.js`。

## 常见问题

**Q：`node:sqlite` 报错说不可用？**

需要 Node 22.5+。查版本：`node --version`。如果版本不够，程序会自动降级为 JSON 文件存储（功能一样，但性能差些）。

**Q：忘记密码了？**

删除 `data/blog.db` 里的 settings 表记录，或者直接删整个 `data/` 目录重新初始化（**会丢失文章**）。更安全的做法：

```bash
node -e "
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync('data/blog.db');
db.prepare('DELETE FROM settings WHERE key=?').run('admin_password');
console.log('已重置，重启服务后会重新创建默认密码');
"
```

**Q：图片上传失败？**

检查 `data/uploads/` 目录权限。默认上限 8MB。

**Q：前台显示的时间不对？**

数据库存的是 UTC，显示时取前 10 位。如果需要本地时区，在 `server.js` 里搜索 `fmtDate` 修改。
