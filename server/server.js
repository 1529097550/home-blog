/**
 * 动态博客服务端（零依赖版本）
 * 仅使用 Node 内置模块：http / fs / path / crypto / node:sqlite
 *
 * 启动：node server.js
 * 访问：http://localhost:3000       前台
 *       http://localhost:3000/admin/  后台
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const { api, DATA_DIR, backend } = require("./db");
const { render, esc, withToc, readingLabel, wordCount } = require("./markdown");
const auth = require("./auth");

/* ============================================================
   配置
   ============================================================ */
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const SITE_TITLE = process.env.SITE_TITLE || "个人博客";
const SITE_SUBTITLE = process.env.SITE_SUBTITLE || "记录一些想法、笔记和折腾过的技术细节。";
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const ADMIN_USER = process.env.ADMIN_USER || "admin";

const PUBLIC_DIR = path.join(__dirname, "public");
const ASSETS_DIR = path.join(__dirname, "..", "assets");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- 初始化管理员密码 ---------- */
(function initAdmin() {
  const row = api.get("SELECT value FROM settings WHERE key=?", "admin_password");
  if (!row) {
    const initial = process.env.ADMIN_PASSWORD || "admin123";
    api.run("INSERT INTO settings (key,value) VALUES (?,?)", "admin_password", auth.hashPassword(initial));
    console.log("=".repeat(58));
    console.log("  首次启动，已创建管理员账号");
    console.log(`  用户名：${ADMIN_USER}`);
    console.log(`  密码：  ${initial}`);
    console.log("  ⚠ 请登录后在后台修改密码！");
    console.log("=".repeat(58));
  }
})();

/* ============================================================
   工具
   ============================================================ */
// 数据库里存的是 ISO(UTC) 字符串，展示时统一换算到本地时区，
// 避免出现「11.28 的显示成 11.29」这种偏差。
const DISPLAY_TZ = process.env.DISPLAY_TZ || "Asia/Shanghai";
const dtFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: DISPLAY_TZ,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function dateParts(s) {
  if (!s) return null;
  const d = new Date(String(s));
  if (Number.isNaN(d.getTime())) return null;
  const parts = {};
  for (const p of dtFormatter.formatToParts(d)) parts[p.type] = p.value;
  return parts;
}

/** 2026-11-28 */
function fmtDate(s) {
  const p = dateParts(s);
  if (p) return `${p.year}-${p.month}-${p.day}`;
  return s ? String(s).slice(0, 10) : "";
}

/** 11-28 14:35 */
function fmtDateTime(s) {
  const p = dateParts(s);
  if (p) return `${p.month}-${p.day} ${p.hour}:${p.minute}`;
  return s ? String(s).slice(0, 16).replace("T", " ") : "";
}

/** 2026-11-28 14:35 */
function fmtFullDateTime(s) {
  const p = dateParts(s);
  if (p) return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  return s ? String(s).slice(0, 16).replace("T", " ") : "";
}

function tagsOf(t) {
  return String(t || "").split(",").map(x => x.trim()).filter(Boolean);
}

/** slug 转 URL 安全形式（中文等非 ASCII 字符需要编码） */
function urlSlug(s) {
  return encodeURIComponent(String(s || ""));
}

function makeSlug(input) {
  const s = String(input || "").toLowerCase().trim()
    // 只保留 ASCII 字母数字和连字符：中文标题直接用时间戳兜底，
    // 避免生成非 ASCII 路径导致链接无法直接访问
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || `post-${Date.now().toString(36)}`;
}

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  res.writeHead(status, {
    "Content-Length": buf.length,
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(buf);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { "Content-Type": "application/json; charset=utf-8" });
}

function sendHtml(res, status, html) {
  send(res, status, html, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > limit) { reject(new Error("请求体过大")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString("utf8")); }
  catch { throw new Error("JSON 格式错误"); }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2",
};

function serveStatic(res, filePath, cache = "no-cache") {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { send(res, 404, "Not Found", { "Content-Type": "text/plain" }); return; }
    const ext = path.extname(filePath).toLowerCase();
    const data = fs.readFileSync(filePath);
    send(res, 200, data, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": cache,
    });
  });
}

/** 解析 multipart/form-data，取出第一个文件 */
function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType || "");
  if (!m) throw new Error("不是 multipart 请求");
  const boundary = Buffer.from("--" + (m[1] || m[2]).trim());
  const parts = [];
  let start = buf.indexOf(boundary);
  if (start < 0) throw new Error("找不到分隔符");

  while (start >= 0) {
    start += boundary.length;
    // 结束标记 --\r\n
    if (buf.slice(start, start + 2).toString() === "--") break;
    // 跳过 \r\n
    if (buf.slice(start, start + 2).toString() === "\r\n") start += 2;

    const headEnd = buf.indexOf("\r\n\r\n", start);
    if (headEnd < 0) break;
    const head = buf.slice(start, headEnd).toString("utf8");
    const bodyStart = headEnd + 4;

    const next = buf.indexOf(boundary, bodyStart);
    if (next < 0) break;
    const bodyEnd = next - 2; // 去掉尾部 \r\n

    const nameM = /name="([^"]*)"/.exec(head);
    const fileM = /filename="([^"]*)"/.exec(head);
    const typeM = /Content-Type:\s*([^\r\n]+)/i.exec(head);

    parts.push({
      name: nameM ? nameM[1] : "",
      filename: fileM ? fileM[1] : null,
      contentType: typeM ? typeM[1].trim() : null,
      data: buf.slice(bodyStart, bodyEnd),
    });

    start = next;
  }
  return parts;
}

/* ============================================================
   页面模板
   ============================================================ */
function layout({ title, desc = "", body, page = "" }) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="/assets/style.css">
<link rel="stylesheet" href="/assets/journal.css">
${page === "post" ? '<script src="/assets/journal.js" defer></script>' : ""}
<link rel="alternate" type="application/rss+xml" title="${esc(SITE_TITLE)}" href="/feed.xml">
</head>
<body class="journal" data-page="${esc(page)}">
<a class="journal-skip" href="#app">跳到正文</a>
<header class="site-header">
  ${page === "post" ? '<div class="journal-progress" aria-hidden="true"></div>' : ""}
  <div class="wrap">
    <a class="brand" href="/">${esc(SITE_TITLE)}</a>
    <nav class="site-nav" aria-label="网站导航">
      <a href="/"${page === "home" ? ' aria-current="page"' : ""}>首页</a>
      <a href="/archive"${page === "archive" ? ' aria-current="page"' : ""}>归档</a>
      <a href="/tags"${page === "tags" ? ' aria-current="page"' : ""}>标签</a>
      <a href="/about"${page === "about" ? ' aria-current="page"' : ""}>关于</a>
      <a href="/admin/">管理</a>
    </nav>
  </div>
</header>
<main class="wrap" id="app" tabindex="-1">${body}</main>
<footer class="site-footer">
  <div class="wrap">
    <span>© ${new Date().getFullYear()} ${esc(SITE_TITLE)}</span>
    <nav class="journal-footnav" aria-label="页脚导航">
      <a href="/archive">归档</a>
      <a href="/tags">标签</a>
      <a href="/about">关于</a>
      <a href="/feed.xml">RSS</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
}

function postCard(post, featured = false) {
  const raw = post.published_at || post.created_at;
  const date = esc(fmtDate(raw));
  const stamp = esc(fmtDateTime(raw));
  return `<li class="post-card-item${featured ? " journal-featured" : ""}">
  <a class="post-card" href="/p/${urlSlug(post.slug)}">
    <time class="journal-date" datetime="${esc(raw)}">${stamp}</time>
    <div class="journal-entry">
      <h3>${esc(post.title)}</h3>
      ${post.summary ? `<p>${esc(post.summary)}</p>` : ""}
      <div class="post-meta">
        <span>${wordCount(post.body)} 字</span>
        <span class="dot" aria-hidden="true">·</span><span>${post.views} 次浏览</span>
        ${tagsOf(post.tags).map(tag => `<span class="tag">${esc(tag)}</span>`).join("")}
      </div>
    </div>
  </a>
</li>`;
}

/* ============================================================
   首页
   ============================================================ */
function handleHome(req, res, url) {
  const q = String(url.searchParams.get("q") || "").trim();
  const tag = String(url.searchParams.get("tag") || "").trim();

  let rows = api.all("SELECT * FROM posts WHERE status=? ORDER BY published_at DESC, id DESC", "published");
  const total = rows.length;
  const pageUrl = (selectedTag, page = 1) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (selectedTag) query.set("tag", selectedTag);
    if (page > 1) query.set("page", String(page));
    return query.size ? `/?${esc(query.toString())}` : "/";
  };

  const allTags = new Map();
  rows.forEach(p => tagsOf(p.tags).forEach(t => allTags.set(t, (allTags.get(t) || 0) + 1)));

  if (tag) rows = rows.filter(p => tagsOf(p.tags).includes(tag));
  if (q) {
    const k = q.toLowerCase();
    rows = rows.filter(p =>
      p.title.toLowerCase().includes(k) ||
      String(p.summary).toLowerCase().includes(k) ||
      String(p.body).toLowerCase().includes(k) ||
      tagsOf(p.tags).some(t => t.toLowerCase().includes(k))
    );
  }

  const search = `<form class="search-wrap" role="search" method="get" action="/">
    <input type="search" name="q" class="search-input" aria-label="搜索文章" value="${esc(q)}" placeholder="标题、标签或正文">
    ${tag ? `<input type="hidden" name="tag" value="${esc(tag)}">` : ""}
    <button class="journal-button" type="submit">搜索</button>
  </form>`;

  const filterChip = (label, value, count) => {
    const active = tag === value;
    return `<a class="chip${active ? " is-active" : ""}"${active ? ' aria-current="true"' : ""} href="${pageUrl(value)}">${esc(label)}${count == null ? "" : `<span class="chip-count">${count}</span>`}</a>`;
  };
  const tagBar = `<nav class="filter-bar" aria-label="按标签筛选">
    ${filterChip("全部", "")}
    ${[...allTags.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => filterChip(value, value, count)).join("")}
  </nav>`;

  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const requestedPage = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pageCount, Math.max(1, requestedPage)) : 1;
  const latest = !q && !tag && page === 1 ? rows[0] : null;
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const pagination = pageCount > 1 ? `<nav class="journal-pagination" aria-label="文章分页">
    ${page > 1 ? `<a href="${pageUrl(tag, page - 1)}" rel="prev">← 上一页</a>` : '<span></span>'}
    <span>第 ${page} / ${pageCount} 页</span>
    ${page < pageCount ? `<a href="${pageUrl(tag, page + 1)}" rel="next">下一页 →</a>` : '<span></span>'}
  </nav>` : "";
  const list = rows.length
    ? `<ul class="post-list">${visible.map(post => postCard(post, post === latest)).join("")}</ul>${pagination}`
    : `<div class="empty-state"><p>${q || tag ? "没有符合条件的文章" : "这里还没有文章"}</p>${q || tag ? '<a href="/">清除筛选</a>' : ""}</div>`;

  const latestPost = rows[0];
  const statsLine = `<p class="journal-stats">
    <span><b>${total}</b> 篇文章</span>
    <span><b>${allTags.size}</b> 个标签</span>
    ${latestPost ? `<span>最近更新 <time datetime="${esc(latestPost.published_at || latestPost.created_at)}">${esc(fmtDate(latestPost.published_at || latestPost.created_at))}</time></span>` : ""}
  </p>`;

  const hot = rows.slice().sort((a, b) => (b.views || 0) - (a.views || 0)).filter(p => p.views > 0).slice(0, 5);
  const hotList = hot.length ? `<section class="journal-hot" aria-labelledby="hot-title">
    <h3 id="hot-title">热门文章</h3>
    <ol>${hot.map((p, i) => `<li><a href="/p/${urlSlug(p.slug)}"><span class="journal-hot-rank">${i + 1}</span>${esc(p.title)}</a></li>`).join("")}</ol>
  </section>` : "";

  sendHtml(res, 200, layout({
    title: SITE_TITLE,
    desc: SITE_SUBTITLE,
    page: "home",
    body: `<section class="journal-hero" aria-labelledby="journal-title">
      <div>
        <h1 id="journal-title">${esc(SITE_TITLE)}</h1>
        <p>${esc(SITE_SUBTITLE)}</p>
        ${statsLine}
      </div>
      <a class="journal-archive-link" href="/archive">浏览归档 <span aria-hidden="true">↗</span></a>
    </section>
    <div class="journal-home-grid">
      <aside class="journal-discover" aria-labelledby="discover-title">
        <h2 id="discover-title">查找文章</h2>
        ${search}
        ${allTags.size ? `<h3>文章标签</h3>${tagBar}` : ""}
        ${hotList}
      </aside>
      <section class="journal-catalog" aria-labelledby="catalog-title">
        <header class="journal-section-head"><h2 id="catalog-title">${q || tag ? "筛选结果" : "最新文章"}</h2><span>${q || tag ? `${rows.length} / ${total}` : total} 篇</span></header>
        ${rows.length && (q || tag) ? '<a class="journal-clear" href="/">清除筛选</a>' : ""}
        ${list}
      </section>
    </div>`,
  }));
}

function handleArchive(res) {
  const posts = api.all("SELECT * FROM posts WHERE status=? ORDER BY published_at DESC, id DESC", "published");
  const years = new Map();
  for (const post of posts) {
    const year = fmtDate(post.published_at || post.created_at).slice(0, 4);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(post);
  }
  const groups = [...years].map(([year, entries]) => `<section class="journal-year">
    <header class="journal-section-head"><h2>${esc(year || "未注明日期")}</h2><span>${entries.length} 篇</span></header>
    <ul>${entries.map(post => {
      const date = fmtDate(post.published_at || post.created_at);
      return `<li><a href="/p/${urlSlug(post.slug)}"><time datetime="${esc(date)}">${esc(date.slice(5))}</time><span>${esc(post.title)}</span><span aria-hidden="true">↗</span></a></li>`;
    }).join("")}</ul>
  </section>`).join("");
  sendHtml(res, 200, layout({
    title: `文章归档 · ${SITE_TITLE}`,
    page: "archive",
    body: `<header class="journal-page-head"><h1>文章归档</h1><p>共 ${posts.length} 篇已发布文章</p></header>
      ${groups || '<div class="empty-state">这里还没有文章</div>'}`,
  }));
}

function tagCounts() {
  const posts = api.all("SELECT tags FROM posts WHERE status=?", "published");
  const counts = new Map();
  posts.forEach(post => tagsOf(post.tags).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
}

function handleTags(res) {
  const tags = tagCounts();
  const cloud = tags.length
    ? `<div class="journal-tagcloud">${tags.map(([tag, count]) => `<a class="journal-tagcloud-item" href="/?tag=${encodeURIComponent(tag)}">${esc(tag)}<span>${count}</span></a>`).join("")}</div>`
    : `<div class="empty-state">还没有标签</div>`;
  sendHtml(res, 200, layout({
    title: `标签 · ${SITE_TITLE}`,
    page: "tags",
    body: `<header class="journal-page-head"><h1>标签</h1><p>共 ${tags.length} 个标签，点击查看该主题下的文章</p></header>
      ${cloud}`,
  }));
}

function handleAbout(res) {
  const posts = api.all("SELECT body FROM posts WHERE status=?", "published");
  const words = posts.reduce((sum, post) => sum + wordCount(post.body), 0);
  const tags = tagCounts();
  const about = process.env.SITE_ABOUT
    || `${SITE_TITLE}是一个自己搭建的博客，用来记录想法、笔记和折腾过的技术细节。\n\n本站不使用任何前端框架，由 Node.js 提供服务端渲染，文章数据保存在 SQLite 中，可以直接在后台写作和发布。`;
  const paragraphs = String(about).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  sendHtml(res, 200, layout({
    title: `关于 · ${SITE_TITLE}`,
    page: "about",
    body: `<header class="journal-page-head"><h1>关于</h1></header>
      <div class="journal-about">
        ${paragraphs}
        <dl class="journal-about-stats">
          <div><dt>文章</dt><dd>${posts.length} 篇</dd></div>
          <div><dt>标签</dt><dd>${tags.length} 个</dd></div>
          <div><dt>总字数</dt><dd>${words.toLocaleString("zh-CN")} 字</dd></div>
        </dl>
        <p class="journal-about-links"><a href="/feed.xml">RSS 订阅</a> · <a href="/archive">文章归档</a> · <a href="/tags">全部标签</a></p>
      </div>`,
  }));
}

/* ============================================================
   文章页
   ============================================================ */
function handlePost(req, res, slug) {
  const p = api.get("SELECT * FROM posts WHERE slug=? AND status=?", slug, "published");
  if (!p) return false;

  api.run("UPDATE posts SET views = views + 1 WHERE id=?", p.id);
  p.views += 1;

  const { html, toc } = withToc(render(p.body));
  const myTags = tagsOf(p.tags);

  const all = api.all("SELECT * FROM posts WHERE status=? ORDER BY published_at DESC, id DESC", "published");
  const idx = all.findIndex(x => x.id === p.id);
  const prev = idx >= 0 ? all[idx + 1] : null;
  const next = idx > 0 ? all[idx - 1] : null;
  const related = all
    .filter(x => x.id !== p.id && tagsOf(x.tags).some(t => myTags.includes(t)))
    .slice(0, 3);

  const tocHtml = toc.length ? `<aside class="journal-outline">
    <details open>
      <summary>本文目录 <span>${toc.length} 节</span></summary>
      <nav class="toc" aria-label="本文目录">
        <ul>${toc.map(t => `<li class="toc-lv${t.level}"><a href="#${t.id}">${esc(t.text).replace(/&amp;(amp|lt|gt|quot|#39);/g, "&$1;")}</a></li>`).join("")}</ul>
      </nav>
    </details>
  </aside>` : "";

  sendHtml(res, 200, layout({
    title: `${p.title} · ${SITE_TITLE}`,
    desc: p.summary,
    page: "post",
    body: `<article class="article">
      <header class="article-header">
        <a class="back-link" href="/">← 返回首页</a>
        <h1>${esc(p.title)}</h1>
        <div class="post-meta">
          <span>发布于 <time datetime="${esc(p.published_at || p.created_at)}">${esc(fmtFullDateTime(p.published_at || p.created_at))}</time></span>
          <span class="dot">·</span><span>${wordCount(p.body)} 字</span>
          <span class="dot">·</span><span>${p.views} 次浏览</span>
          ${myTags.map(t => `<a class="tag" href="/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}
        </div>
      </header>
      <div class="article-layout${toc.length ? ' has-outline' : ''}">
        ${tocHtml}
        <div class="article-body">${html}</div>
      </div>
      <footer class="article-footer">
        <nav class="pager">
          ${prev ? `<a class="pager-item pager-prev" href="/p/${urlSlug(prev.slug)}"><span class="pager-label">← 上一篇</span><span class="pager-title">${esc(prev.title)}</span></a>` : "<span></span>"}
          ${next ? `<a class="pager-item pager-next" href="/p/${urlSlug(next.slug)}"><span class="pager-label">下一篇 →</span><span class="pager-title">${esc(next.title)}</span></a>` : "<span></span>"}
        </nav>
        ${related.length ? `<section class="related"><p class="related-title">相关文章</p><ul>
          ${related.map(r => `<li><a href="/p/${urlSlug(r.slug)}">${esc(r.title)}</a><time>${esc(fmtDate(r.published_at))}</time></li>`).join("")}        </ul></section>` : ""}
        <p class="article-end"><a class="back-link" href="/">← 返回首页</a></p>
      </footer>
    </article>`,
  }));
  return true;
}

/* ============================================================
   API 路由
   ============================================================ */
function currentUser(req) {
  const cookies = auth.parseCookies(req.headers.cookie);
  const s = auth.getSession(cookies.sid);
  return s ? s.user : null;
}

async function handleApi(req, res, url, pathname) {
  const method = req.method;
  const user = currentUser(req);

  /* ---------- 登录 ---------- */
  if (pathname === "/api/login" && method === "POST") {
    const ip = req.socket.remoteAddress || "unknown";
    const rate = auth.checkRate(ip);
    if (!rate.ok) return sendJson(res, 429, { error: `尝试过多，请 ${rate.wait} 秒后再试` });

    const body = await readJson(req);
    const row = api.get("SELECT value FROM settings WHERE key=?", "admin_password");
    const ok = body.username === ADMIN_USER && row && auth.verifyPassword(body.password, row.value);

    if (!ok) {
      auth.recordFail(ip);
      return sendJson(res, 401, { error: "用户名或密码错误" });
    }
    auth.resetFail(ip);
    const token = auth.createSession(body.username);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`,
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === "/api/logout" && method === "POST") {
    const cookies = auth.parseCookies(req.headers.cookie);
    auth.destroySession(cookies.sid);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": "sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === "/api/me") {
    return sendJson(res, 200, { loggedIn: !!user, user });
  }

  /* ---------- 以下均需登录 ---------- */
  if (pathname.startsWith("/api/") && !user) {
    return sendJson(res, 401, { error: "未登录" });
  }

  if (pathname === "/api/password" && method === "POST") {
    const body = await readJson(req);
    const row = api.get("SELECT value FROM settings WHERE key=?", "admin_password");
    if (!auth.verifyPassword(body.oldPassword, row.value)) {
      return sendJson(res, 400, { error: "原密码不正确" });
    }
    if (String(body.newPassword || "").length < 8) {
      return sendJson(res, 400, { error: "新密码至少 8 位" });
    }
    api.run("UPDATE settings SET value=? WHERE key=?", auth.hashPassword(body.newPassword), "admin_password");
    return sendJson(res, 200, { ok: true });
  }

  /* ---------- 文章列表 ---------- */
  if (pathname === "/api/posts" && method === "GET") {
    const rows = api.all("SELECT * FROM posts ORDER BY created_at DESC");
    return sendJson(res, 200, rows.map(r => ({
      ...r, tags: tagsOf(r.tags), wordCount: wordCount(r.body),
    })));
  }

  /* ---------- 单篇 ---------- */
  const mId = /^\/api\/posts\/(\d+)$/.exec(pathname);
  if (mId) {
    const id = Number(mId[1]);

    if (method === "GET") {
      const r = api.get("SELECT * FROM posts WHERE id=?", id);
      if (!r) return sendJson(res, 404, { error: "文章不存在" });
      return sendJson(res, 200, { ...r, tags: tagsOf(r.tags) });
    }

    if (method === "PUT") {
      const old = api.get("SELECT * FROM posts WHERE id=?", id);
      if (!old) return sendJson(res, 404, { error: "文章不存在" });
      const body = await readJson(req);
      if (!String(body.title || "").trim()) return sendJson(res, 400, { error: "标题不能为空" });

      let slug = body.slug ? makeSlug(body.slug) : old.slug;
      if (slug !== old.slug) {
        let n = 1; const base = slug;
        while (api.get("SELECT 1 AS x FROM posts WHERE slug=? AND id<>?", slug, id)) slug = `${base}-${++n}`;
      }

      const status = body.status === "published" ? "published" : "draft";
      const now = new Date().toISOString();
      const pubAt = status === "published" ? (old.published_at || now) : null;

      api.run(
        "UPDATE posts SET slug=?, title=?, summary=?, body=?, tags=?, status=?, updated_at=?, published_at=? WHERE id=?",
        slug, String(body.title).trim(), String(body.summary || ""), String(body.body || ""),
        Array.isArray(body.tags) ? body.tags.join(",") : String(body.tags || ""),
        status, now, pubAt, id
      );
      return sendJson(res, 200, { ok: true, id, slug });
    }

    if (method === "DELETE") {
      const r = api.run("DELETE FROM posts WHERE id=?", id);
      if (!r.changes) return sendJson(res, 404, { error: "文章不存在" });
      return sendJson(res, 200, { ok: true });
    }
  }

  /* ---------- 新建 ---------- */
  if (pathname === "/api/posts" && method === "POST") {
    const body = await readJson(req);
    if (!String(body.title || "").trim()) return sendJson(res, 400, { error: "标题不能为空" });

    let slug = body.slug ? makeSlug(body.slug) : makeSlug(body.title);
    let n = 1; const base = slug;
    while (api.get("SELECT 1 AS x FROM posts WHERE slug=?", slug)) slug = `${base}-${++n}`;

    const now = new Date().toISOString();
    const status = body.status === "published" ? "published" : "draft";
    const r = api.run(
      "INSERT INTO posts (slug,title,summary,body,tags,status,views,created_at,updated_at,published_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      slug, String(body.title).trim(), String(body.summary || ""), String(body.body || ""),
      Array.isArray(body.tags) ? body.tags.join(",") : String(body.tags || ""),
      status, 0, now, now, status === "published" ? now : null
    );
    return sendJson(res, 200, { ok: true, id: r.lastInsertRowid, slug });
  }

  /* ---------- 图片上传 ---------- */
  if (pathname === "/api/upload" && method === "POST") {
    const buf = await readBody(req, 10 * 1024 * 1024);
    const parts = parseMultipart(buf, req.headers["content-type"]);
    const file = parts.find(p => p.filename);
    if (!file || !file.data.length) return sendJson(res, 400, { error: "没有收到文件" });

    const okTypes = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"];
    if (!okTypes.includes(file.contentType)) {
      return sendJson(res, 400, { error: "只允许上传 png/jpg/gif/webp/svg 图片" });
    }

    let ext = path.extname(file.filename).toLowerCase();
    if (!ext || ext.length > 6) {
      ext = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif",
              "image/webp": ".webp", "image/svg+xml": ".svg" }[file.contentType] || ".png";
    }
    const name = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), file.data);
    return sendJson(res, 200, { ok: true, url: `/uploads/${name}` });
  }

  return sendJson(res, 404, { error: "接口不存在" });
}

/* ============================================================
   RSS / Sitemap
   ============================================================ */
function handleFeed(req, res) {
  const rows = api.all("SELECT * FROM posts WHERE status=? ORDER BY published_at DESC", "published").slice(0, 30);
  const items = rows.map(p => `    <item>
      <title>${esc(p.title)}</title>
      <link>${SITE_URL}/p/${urlSlug(p.slug)}</link>
      <guid>${SITE_URL}/p/${urlSlug(p.slug)}</guid>
      <pubDate>${new Date(p.published_at || p.created_at).toUTCString()}</pubDate>
      <description>${esc(p.summary)}</description>
    </item>`).join("\n");

  send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
    <title>${esc(SITE_TITLE)}</title>
    <link>${SITE_URL}/</link>
    <description>${esc(SITE_SUBTITLE)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
</channel></rss>`, { "Content-Type": "application/rss+xml; charset=utf-8" });
}

function handleSitemap(req, res) {
  const rows = api.all("SELECT slug,updated_at FROM posts WHERE status=?", "published");
  const urls = rows.map(p => `  <url><loc>${SITE_URL}/p/${urlSlug(p.slug)}</loc><lastmod>${fmtDate(p.updated_at)}</lastmod></url>`).join("\n");
  send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE_URL}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>
  <url><loc>${SITE_URL}/archive</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${SITE_URL}/tags</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${SITE_URL}/about</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>
${urls}
</urlset>`, { "Content-Type": "application/xml; charset=utf-8" });
}

/* ============================================================
   主路由
   ============================================================ */
const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return send(res, 400, "Bad Request", { "Content-Type": "text/plain" });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    // 非法的百分号编码，直接按原样使用，避免整个请求 500
    pathname = url.pathname;
  }

  try {
    /* ---------- 静态资源 ---------- */
    if (pathname.startsWith("/assets/")) {
      const f = path.join(ASSETS_DIR, pathname.slice("/assets/".length));
      if (!f.startsWith(ASSETS_DIR)) return send(res, 403, "Forbidden", { "Content-Type": "text/plain" });
      return serveStatic(res, f);
    }

    if (pathname.startsWith("/uploads/")) {
      const f = path.join(UPLOAD_DIR, pathname.slice("/uploads/".length));
      if (!f.startsWith(UPLOAD_DIR)) return send(res, 403, "Forbidden", { "Content-Type": "text/plain" });
      return serveStatic(res, f, "public, max-age=604800");
    }

    if (pathname === "/favicon.ico") return send(res, 204, "");

    /* ---------- API ---------- */
    if (pathname.startsWith("/api/")) {
      return await handleApi(req, res, url, pathname);
    }

    /* ---------- 后台页面 ---------- */
    if (pathname === "/admin") {
      // 统一补斜杠，必须在 /admin/ 判断之前
      res.writeHead(302, { Location: "/admin/" });
      return res.end();
    }
    if (pathname === "/admin/") {
      if (!currentUser(req)) {
        res.writeHead(302, { Location: "/admin/login.html" });
        return res.end();
      }
      return serveStatic(res, path.join(PUBLIC_DIR, "admin.html"));
    }
    if (pathname === "/admin/login.html") {
      return serveStatic(res, path.join(PUBLIC_DIR, "login.html"));
    }
    if (pathname === "/admin/editor.html") {
      if (!currentUser(req)) {
        res.writeHead(302, { Location: "/admin/login.html" });
        return res.end();
      }
      return serveStatic(res, path.join(PUBLIC_DIR, "editor.html"));
    }

    /* ---------- 站点 ---------- */
    if (pathname === "/") return handleHome(req, res, url);
    if (pathname === "/archive" || pathname === "/archive/") return handleArchive(res);
    if (pathname === "/tags" || pathname === "/tags/") return handleTags(res);
    if (pathname === "/about" || pathname === "/about/") return handleAbout(res);
    if (pathname === "/feed.xml") return handleFeed(req, res);
    if (pathname === "/sitemap.xml") return handleSitemap(req, res);
    if (pathname === "/health") {
      const n = api.get("SELECT COUNT(*) AS n FROM posts").n;
      return sendJson(res, 200, { ok: true, posts: n, backend, uptime: Math.round(process.uptime()) });
    }

    const mPost = /^\/p\/([^/]+)\/?$/.exec(pathname);
    if (mPost) {
      if (handlePost(req, res, mPost[1])) return;
    }

    /* ---------- 404 ---------- */
    sendHtml(res, 404, layout({
      title: `页面不存在 · ${SITE_TITLE}`,
      body: `<section class="hero"><h1>404</h1><p>这个页面不存在，或者已经被移走了。</p>
        <p style="margin-top:1.5rem"><a href="/" style="color:var(--accent)">← 回到首页</a></p></section>`,
    }));
  } catch (err) {
    console.error("[error]", err);
    if (pathname.startsWith("/api/")) sendJson(res, 500, { error: err.message || "服务器内部错误" });
    else send(res, 500, "服务器内部错误", { "Content-Type": "text/plain; charset=utf-8" });
  }
});

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  博客服务已启动");
  console.log(`  前台：   http://localhost:${PORT}/`);
  console.log(`  后台：   http://localhost:${PORT}/admin/`);
  console.log(`  数据库： ${DATA_DIR}/blog.db  (${backend})`);
  console.log(`  监听：   ${HOST}:${PORT}`);
  console.log("");
});
