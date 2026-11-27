# home-blog

一个纯静态博客站点，零构建、零依赖，直接由静态文件构成。

线上地址：<https://my-home-blog.pages.dev/>

## 目录结构

```
.
├── index.html              首页骨架
├── post-hello-world.html   文章页骨架（每篇文章对应一个）
├── 404.html                自定义 404
├── assets/
│   ├── style.css           全部样式（含暗色模式 / 移动端 / 打印）
│   └── app.js              文章数据 + 渲染逻辑
├── _headers                Cloudflare Pages 响应头（CSP / 缓存）
├── _redirects              Cloudflare Pages 重写规则
├── robots.txt
└── sitemap.xml
```

## 如何发布一篇新文章

### 1. 在 `assets/app.js` 的 `posts` 数组最前面插入一条

```js
{
  slug: "my-new-post",          // 决定访问地址 /post-my-new-post.html
  title: "文章标题",
  summary: "首页显示的摘要",
  date: "2026-11-28",
  tags: ["随笔"],
  body: `
    <p>正文写在这里。</p>
    <h2>小标题</h2>
    <p>支持 <strong>粗体</strong>、<a href="#">链接</a>、<code>行内代码</code>。</p>
    <pre><code>代码块</code></pre>
    <blockquote>引用</blockquote>
  `,
}
```

`slug` 只能用小写字母、数字和连字符。

### 2. 复制一个文章页骨架

```powershell
Copy-Item post-hello-world.html post-my-new-post.html
```

然后修改新文件里的 `<title>`、`<meta name="description">`、`<body data-slug>` 三处。
`data-slug` 必须与上面填的 `slug` 一致，否则页面会显示「文章不存在」。

## 本地预览

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 <http://127.0.0.1:8000/>。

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

- 样式和脚本使用**绝对路径**（`/assets/...`），因此站点必须部署在域名根路径下，不能放在子目录。
- `_redirects` 只对 `/post-*` 做兜底，**不要**改成 `/* → /index.html`。那样一旦资源缺失会静默返回 HTML，页面样式丢失且不报 404，极难排查。
- `assets/` 设置了 `immutable` 长缓存。改动 CSS/JS 后如果浏览器仍是旧样式，把引用改成 `/assets/style.css?v=2` 这样的版本参数。
- 文章数据是纯前端渲染，正文不在 HTML 里，对搜索引擎收录不利。若将来需要 SEO，建议迁移到 Hugo / Astro 等静态生成器。
