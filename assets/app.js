/* ============================================================
   文章数据 —— 唯一需要日常维护的文件
   新增文章：在 posts 数组最前面插入一个对象即可。
   slug 会作为文件名（post-<slug>.html），只用小写字母/数字/连字符。
   ============================================================ */

const SITE = {
  title: "个人博客",
  subtitle: "记录一些想法、笔记和折腾过的技术细节。",
  author: "Home Server",
};

const posts = [
  {
    slug: "hello-world",
    title: "第一篇文章",
    summary: "欢迎来到我的博客。",
    date: "2026-11-27",
    tags: ["开始"],
    // body 支持 HTML 片段：<p> <h2> <h3> <ul> <ol> <blockquote> <pre><code> <img> <a> <hr>
    body: `
      <p>欢迎来到我的博客。这台机器由一台闲置的旧电脑充当家庭服务器，通过 Tailscale 从外网访问。</p>
      <h2>为什么要自建</h2>
      <p>主要有三个原因：</p>
      <ul>
        <li>内容完全归自己所有，不受平台规则限制；</li>
        <li>不需要每月付托管费，硬件本来就是闲置的；</li>
        <li>折腾的过程本身就是目的。</li>
      </ul>
      <h2>技术栈</h2>
      <p>整套方案非常轻量：</p>
      <pre><code>旧电脑 (Linux/Windows)  →  nginx :8090  →  Tailscale 隧道  →  域名访问</code></pre>
      <p>静态页面没有数据库，也没有后端进程，因此几乎不存在被攻击面。备份就是复制一个文件夹。</p>
      <blockquote>简单的东西不容易坏，坏了也容易修。</blockquote>
    `,
  },
];

/* ============================================================
   渲染逻辑（一般不需要改）
   ============================================================ */

/** HTML 转义，避免标题/摘要里的特殊字符破坏结构 */
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** 估算阅读时长：按每分钟 300 字 */
function readingTime(html) {
  const text = html.replace(/<[^>]*>/g, "");
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((cjk + words) / 300));
}

/** 渲染首页 */
function renderHome(root) {
  document.title = `${SITE.title}`;

  root.innerHTML = `
    <section class="hero">
      <h1>${esc(SITE.title)}</h1>
      <p>${esc(SITE.subtitle)}</p>
    </section>
    <ul class="post-list">
      ${posts.map(p => `
        <li>
          <a class="post-card" href="post-${esc(p.slug)}.html">
            <h2>${esc(p.title)}</h2>
            <p>${esc(p.summary)}</p>
            <div class="post-meta">
              <time datetime="${esc(p.date)}">${esc(p.date)}</time>
              <span>·</span>
              <span>${readingTime(p.body)} 分钟</span>
              ${(p.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join("")}
            </div>
          </a>
        </li>
      `).join("")}
    </ul>
  `;
}

/** 渲染文章页 */
function renderPost(root, slug) {
  const post = posts.find(p => p.slug === slug);
  if (!post) {
    root.innerHTML = `
      <section class="article-header">
        <h1>文章不存在</h1>
        <p>这篇内容可能已被删除。</p>
      </section>
      <p><a href="index.html">← 返回首页</a></p>
    `;
    return;
  }

  document.title = `${post.title} · ${SITE.title}`;

  root.innerHTML = `
    <article>
      <header class="article-header">
        <a class="back-link" href="index.html">← 返回首页</a>
        <h1>${esc(post.title)}</h1>
        <div class="post-meta">
          <time datetime="${esc(post.date)}">${esc(post.date)}</time>
          <span>·</span>
          <span>${readingTime(post.body)} 分钟</span>
          ${(post.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join("")}
        </div>
      </header>
      <div class="article-body">${post.body}</div>
      <footer class="article-footer">
        <a class="back-link" href="index.html" style="margin:0">← 返回首页</a>
      </footer>
    </article>
  `;
}

/** 页面路由入口：<body data-page="home"> 或 data-page="post" data-slug="xxx" */
function boot() {
  const root = document.getElementById("app");
  if (!root) return;
  const page = document.body.dataset.page;
  if (page === "post") {
    renderPost(root, document.body.dataset.slug);
  } else {
    renderHome(root);
  }
}

document.addEventListener("DOMContentLoaded", boot);
