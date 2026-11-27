# home-blog

一个纯静态博客站点，零构建、零依赖，直接由静态文件构成。

线上地址：<https://home-blog-2z9.pages.dev/>

## 已有功能

- **文章列表**：卡片式布局，显示日期、阅读时长、标签
- **标签筛选**：点击标签只看该分类，支持 `/ ?tag=标签名` 直达
- **实时搜索**：按标题、摘要、标签搜索，按 `/` 键快速聚焦，`Esc` 清空
- **文章目录**：根据正文 `h2`/`h3` 自动生成，宽屏显示在右侧并高亮当前阅读位置
- **上下篇导航**：自动按文章顺序串联
- **相关文章**：按共同标签推荐
- **暗色模式**：跟随系统偏好自动切换
- **RSS 订阅**：`/feed.xml`
- **响应式**：移动端自动收窄，宽屏显示侧边目录

## 目录结构

```
.
├── index.html               首页骨架
├── post-<slug>.html         文章页骨架（每篇一个）
├── 404.html                 自定义 404
├── assets/
│   ├── style.css            全部样式
│   └── app.js               文章数据 + 渲染逻辑  ← 日常只改这里
├── feed.xml                 RSS 订阅源
├── sitemap.xml              站点地图
├── _headers                 Cloudflare Pages 响应头（CSP / 缓存）
├── _redirects               Cloudflare Pages 重写规则
└── robots.txt
```

## 发布一篇新文章

### 1. 在 `assets/app.js` 的 `posts` 数组最前面插入一条

```js
{
  slug: "my-new-post",          // 决定访问地址 /post-my-new-post.html
  title: "文章标题",
  summary: "首页显示的摘要",
  date: "2026-11-28",
  tags: ["随笔"],               // 1~3 个，自动出现在筛选栏
  body: `
    <p>正文写在这里。</p>
    <h2>小标题</h2>            <!-- 自动生成目录 -->
    <p>支持 <strong>粗体</strong>、<a href="#">链接</a>、<code>行内代码</code>。</p>
    <pre><code>代码块</code></pre>
    <blockquote>引用</blockquote>
    <ul><li>列表项</li></ul>
  `,
}
```

`slug` 只能用小写字母、数字和连字符。

### 2. 复制一个文章页骨架

```powershell
Copy-Item post-hello-world.html post-my-new-post.html
```

修改新文件里的 `<title>`、`<meta name="description">`、`<body data-slug>` 三处。
`data-slug` 必须与上面填的 `slug` 一致，否则页面显示「文章不存在」。

> 新增多个文章时也可以直接批量生成，注意 `data-slug` 与 `slug` 一一对应。

### 3. 同步更新订阅与地图（可选）

- `feed.xml`：加一个 `<item>`
- `sitemap.xml`：加一个 `<url>`

## 本地预览

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 <http://127.0.0.1:8000/>。

> 注意：直接双击打开 `index.html`（`file://` 协议）会因为 `/assets/` 是绝对路径而加载失败，必须用本地服务器。

## 部署

### Cloudflare Pages（对外主站）

在 Pages 项目里连接本仓库，设置：

- **Build command**：留空
- **Output directory**：`/`

之后每次 `git push` 会自动构建并上线。

### 家庭服务器（nginx 备用站）

在服务器上首次拉取：

```powershell
git clone https://github.com/1529097550/home-blog.git
```

之后更新：

```powershell
git pull
```

让 nginx 的 `root` 指向该目录即可。

## 注意事项

- 样式和脚本使用**绝对路径**（`/assets/...`），站点必须部署在域名根路径下。
- `_redirects` 只对 `/post-*` 做兜底，**不要**改成 `/* → /index.html`。那样一旦资源缺失会静默返回 HTML，样式丢失且不报 404，极难排查。
- `assets/` 设置了 `immutable` 长缓存。改动 CSS/JS 后如果浏览器仍是旧样式，把 `index.html` 里的引用改成 `/assets/style.css?v=2` 这样的版本参数。
- 正文是前端渲染，不在 HTML 里，对搜索引擎收录不利。若将来需要 SEO，建议迁移到 Hugo / Astro 等静态生成器。
- 更换域名时记得同步修改 `feed.xml`、`sitemap.xml`、`robots.txt` 里的绝对地址。
