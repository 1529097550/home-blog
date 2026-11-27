/* ============================================================
   文章数据与站点配置
   ------------------------------------------------------------
   新增文章：在 posts 数组最前面插入一个对象。
   slug   仅用小写字母、数字、连字符，决定访问路径 /post-<slug>.html
   body   支持 HTML 片段：p h2 h3 ul ol blockquote pre code img a hr strong em
   tags   用于标签筛选，建议 1~3 个
   ============================================================ */

const SITE = {
  title: "个人博客",
  subtitle: "记录一些想法、笔记和折腾过的技术细节。",
  author: "Home Server",
  // 社交/联系链接，留空则不显示
  links: [
    { label: "GitHub", href: "https://github.com/1529097550" },
  ],
};

const posts = [
  {
    slug: "hello-world",
    title: "第一篇文章",
    summary: "欢迎来到我的博客。这台机器由一台闲置的旧电脑充当家庭服务器，通过 Tailscale 从外网访问。",
    date: "2026-11-27",
    tags: ["开始", "随笔"],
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
      <pre><code>旧电脑 (Linux/Windows) → nginx :8090 → Tailscale 隧道 → 域名访问</code></pre>
      <p>静态页面没有数据库，也没有后端进程，因此几乎不存在被攻击面。备份就是复制一个文件夹。</p>
      <blockquote>简单的东西不容易坏，坏了也容易修。</blockquote>
    `,
  },
  {
    slug: "tailscale-note",
    title: "Tailscale 使用笔记：把两台机器连成内网",
    summary: "记录用 Tailscale 打通本机和家庭服务器的过程，以及踩过的坑：代理绕过、MagicDNS、serve 与 funnel 的区别。",
    date: "2026-11-26",
    tags: ["网络", "工具"],
    body: `
      <p>Tailscale 基于 WireGuard，两台设备登录同一账号后会自动组成一个虚拟内网，IP 落在 <code>100.64.0.0/10</code> 这个 CGNAT 段里。</p>
      <h2>最关键的一步：让浏览器绕过代理</h2>
      <p>如果本地开着 Clash 之类的系统代理，浏览器会尝试通过代理去访问 <code>100.x.x.x</code>，结果就是 502。而 curl 加 <code>--noproxy "*"</code> 反而正常，很容易误判成服务端问题。</p>
      <p>解决办法是在代理绕过列表里加上 <code>100.*</code> 和 <code>*.ts.net</code>：</p>
      <pre><code>ProxyOverride = localhost;127.*;192.168.*;10.*;...;100.*;*.ts.net</code></pre>
      <h2>serve 和 funnel 的区别</h2>
      <ul>
        <li><code>tailscale serve</code>：只在 Tailscale 内网可见，最安全；</li>
        <li><code>tailscale funnel</code>：对公网开放，会分配一个 <code>*.ts.net</code> 域名。</li>
      </ul>
      <blockquote>先 serve 通了再考虑 funnel，别一上来就暴露公网。</blockquote>
      <h2>一个容易忽略的细节</h2>
      <p>通配符证书 <code>*.pages.dev</code> 只覆盖一级子域名，二级的预览域名（形如 <code>e6077913.xxx.pages.dev</code>）会握手失败。所以要用主域名，而不是预览地址。</p>
    `,
  },
  {
    slug: "static-site-why",
    title: "为什么我把博客做成了纯静态页",
    summary: "从 WordPress 换成静态页面之后，维护成本降到几乎为零。聊聊这个决定背后的取舍。",
    date: "2026-11-25",
    tags: ["随笔", "工具"],
    body: `
      <p>最早想装 WordPress，方案是 PHP + MySQL + nginx，后来放弃了。</p>
      <h2>WordPress 的代价</h2>
      <p>它需要三项持续投入：</p>
      <ol>
        <li>数据库要备份、要升级；</li>
        <li>插件和主题每月都有安全更新；</li>
        <li><code>wp-login.php</code> 会被机器人反复爆破。</li>
      </ol>
      <p>对一天只有零星访问的个人博客来说，这是纯粹的负担。</p>
      <h2>静态页的取舍</h2>
      <p>静态页没有数据库，没有后端进程，部署就是把文件复制过去。CDN 缓存之后，打开速度还更快。</p>
      <p>代价是评论、搜索、点赞这类动态功能得另想办法。但目前并不需要。</p>
      <h3>一个真实的坑</h3>
      <p>如果 SPA 用了 <code>/* → /index.html</code> 这种全量兜底规则，资源缺失时会静默返回 HTML，浏览器把它当 CSS 解析，页面变成纯文本且不报错。排查起来非常痛苦。</p>
      <p>所以重写规则只对文章页生效：</p>
      <pre><code>/post-*  /index.html  200</code></pre>
    `,
  },
  {
    slug: "learning-notes",
    title: "关于记笔记这件小事",
    summary: "写下来的意义不在于保存，而在于逼迫自己把模糊的理解理清楚。",
    date: "2026-11-20",
    tags: ["随笔"],
    body: `
      <p>很长一段时间我都不记笔记，理由是「记了也不会看」。后来发现，这个理由本身就搞错了记笔记的目的。</p>
      <h2>写下来的真正作用</h2>
      <p>一个想法在脑子里时，总是显得完整而清晰。真正落笔的时候，才会发现中间少了好几环。</p>
      <blockquote>你以为你懂了，直到你试着把它写出来。</blockquote>
      <p>所以笔记的价值大部分产生在<strong>写的那个瞬间</strong>，而不是在回头翻阅的时候。翻阅是附赠的收益。</p>
      <h2>我的做法</h2>
      <ul>
        <li>不追求完整，一句话也可以；</li>
        <li>记录当时的<em>困惑</em>，而不只是结论；</li>
        <li>定期整理一次，把零散的东西合并。</li>
      </ul>
      <p>这大概也是这个博客存在的理由之一。</p>
    `,
  },
];

/* ============================================================
   工具函数
   ============================================================ */

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** 估算阅读时长：中文按 300 字/分钟，英文按单词 */
function readingTime(html) {
  const text = html.replace(/<[^>]*>/g, "");
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = text.replace(/[\u4e00-\u9fff]/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((cjk + words) / 300));
}

/** 格式化日期，只取年月日 */
function fmtDate(d) {
  return String(d).slice(0, 10);
}

/** 从正文中提取 h2/h3 生成目录，并注入 id 锚点 */
function buildToc(html) {
  const toc = [];
  let idx = 0;
  const processed = html.replace(/<h([23])(\s[^>]*)?>(.*?)<\/h\1>/g, (m, level, attrs, text) => {
    idx += 1;
    const id = `sec-${idx}`;
    const plain = text.replace(/<[^>]*>/g, "");
    toc.push({ id, level: Number(level), text: plain });
    return `<h${level} id="${id}">${text}</h${level}>`;
  });
  return { html: processed, toc };
}

/** 统计全站标签 */
function collectTags() {
  const map = new Map();
  posts.forEach(p => (p.tags || []).forEach(t => map.set(t, (map.get(t) || 0) + 1)));
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

/* ============================================================
   组件渲染
   ============================================================ */

/** 文章卡片 */
function postCard(p) {
  return `
    <li class="post-card-item">
      <a class="post-card" href="/post-${esc(p.slug)}.html">
        <h2>${esc(p.title)}</h2>
        <p>${esc(p.summary)}</p>
        <div class="post-meta">
          <time datetime="${esc(fmtDate(p.date))}">${esc(fmtDate(p.date))}</time>
          <span class="dot">·</span>
          <span>${readingTime(p.body)} 分钟</span>
          ${(p.tags || []).map(t => `<span class="tag" data-tag="${esc(t)}">${esc(t)}</span>`).join("")}
        </div>
      </a>
    </li>`;
}

/** 搜索框 */
function searchBox() {
  return `
    <div class="search-wrap">
      <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
      </svg>
      <input type="search" id="search" class="search-input" placeholder="搜索文章标题或摘要…"
             autocomplete="off" aria-label="搜索文章">
      <kbd class="search-kbd">/</kbd>
    </div>`;
}

/** 标签筛选栏 */
function tagBar(activeTag) {
  const tags = collectTags();
  if (!tags.length) return "";
  const chip = (label, value, count) => `
    <button class="chip${activeTag === value ? " is-active" : ""}" data-filter="${esc(value)}">
      ${esc(label)}${count != null ? `<span class="chip-count">${count}</span>` : ""}
    </button>`;
  return `
    <div class="filter-bar" role="group" aria-label="按标签筛选">
      ${chip("全部", "")}
      ${tags.map(([t, n]) => chip(t, t, n)).join("")}
    </div>`;
}

/** 空状态 */
function emptyState(msg) {
  return `<div class="empty-state"><p>${esc(msg)}</p></div>`;
}

/* ============================================================
   页面：首页
   ============================================================ */

function renderHome(root) {
  document.title = SITE.title;
  const state = { tag: "", q: "" };

  root.innerHTML = `
    <section class="hero">
      <h1>${esc(SITE.title)}</h1>
      <p>${esc(SITE.subtitle)}</p>
    </section>
    ${searchBox()}
    ${tagBar("")}
    <div class="result-info" id="result-info"></div>
    <ul class="post-list" id="post-list"></ul>
  `;

  const listEl = root.querySelector("#post-list");
  const infoEl = root.querySelector("#result-info");
  const searchEl = root.querySelector("#search");

  function apply() {
    const q = state.q.trim().toLowerCase();
    let list = posts.slice();
    if (state.tag) list = list.filter(p => (p.tags || []).includes(state.tag));
    if (q) {
      list = list.filter(p =>
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        (p.tags || []).some(t => t.toLowerCase().includes(q))
      );
    }
    listEl.innerHTML = list.length
      ? list.map(postCard).join("")
      : emptyState(q ? `没有找到包含「${state.q}」的文章` : "这个标签下还没有文章");

    infoEl.textContent = (state.tag || q)
      ? `筛选出 ${list.length} 篇 / 共 ${posts.length} 篇`
      : `共 ${posts.length} 篇文章`;
  }

  // 标签筛选
  root.querySelector(".filter-bar").addEventListener("click", e => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    state.tag = btn.dataset.filter;
    root.querySelectorAll(".chip").forEach(c => c.classList.toggle("is-active", c === btn));
    apply();
  });

  // 搜索（防抖）
  let timer;
  searchEl.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = searchEl.value; apply(); }, 120);
  });

  // 快捷键 / 聚焦搜索
  document.addEventListener("keydown", e => {
    if (e.key === "/" && document.activeElement !== searchEl) {
      e.preventDefault();
      searchEl.focus();
    }
    if (e.key === "Escape" && document.activeElement === searchEl) {
      searchEl.value = ""; state.q = ""; apply(); searchEl.blur();
    }
  });

  apply();
}

/* ============================================================
   页面：文章
   ============================================================ */

function renderPost(root, slug) {
  const post = posts.find(p => p.slug === slug);

  if (!post) {
    document.title = `文章不存在 · ${SITE.title}`;
    root.innerHTML = `
      <section class="article-header">
        <h1>文章不存在</h1>
        <p class="muted">这篇内容可能已被删除，或者链接有误。</p>
      </section>
      <p><a class="back-link" href="/">← 返回首页</a></p>`;
    return;
  }

  document.title = `${post.title} · ${SITE.title}`;
  const { html, toc } = buildToc(post.body);
  const idx = posts.findIndex(p => p.slug === slug);
  const prev = posts[idx + 1];
  const next = posts[idx - 1];
  const related = posts
    .filter(p => p.slug !== slug && (p.tags || []).some(t => (post.tags || []).includes(t)))
    .slice(0, 2);

  const tocHtml = toc.length >= 2 ? `
    <nav class="toc" aria-label="目录">
      <p class="toc-title">目录</p>
      <ul>${toc.map(t => `<li class="toc-lv${t.level}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ul>
    </nav>` : "";

  root.innerHTML = `
    <article class="article">
      <header class="article-header">
        <a class="back-link" href="/">← 返回首页</a>
        <h1>${esc(post.title)}</h1>
        <div class="post-meta">
          <time datetime="${esc(fmtDate(post.date))}">${esc(fmtDate(post.date))}</time>
          <span class="dot">·</span>
          <span>${readingTime(post.body)} 分钟</span>
          ${(post.tags || []).map(t => `<a class="tag" href="/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}
        </div>
      </header>
      <div class="article-layout">
        <div class="article-body">${html}</div>
        ${tocHtml}
      </div>
      <footer class="article-footer">
        <nav class="pager">
          ${prev ? `<a class="pager-item pager-prev" href="/post-${esc(prev.slug)}.html">
            <span class="pager-label">← 上一篇</span>
            <span class="pager-title">${esc(prev.title)}</span></a>` : `<span></span>`}
          ${next ? `<a class="pager-item pager-next" href="/post-${esc(next.slug)}.html">
            <span class="pager-label">下一篇 →</span>
            <span class="pager-title">${esc(next.title)}</span></a>` : `<span></span>`}
        </nav>
        ${related.length ? `
        <section class="related">
          <p class="related-title">相关文章</p>
          <ul>${related.map(r => `<li><a href="/post-${esc(r.slug)}.html">${esc(r.title)}</a>
            <time datetime="${esc(fmtDate(r.date))}">${esc(fmtDate(r.date))}</time></li>`).join("")}</ul>
        </section>` : ""}
        <p class="article-end"><a class="back-link" href="/">← 返回首页</a></p>
      </footer>
    </article>`;

  // 目录高亮当前阅读位置
  if (toc.length >= 2) {
    const links = [...root.querySelectorAll(".toc a")];
    const heads = toc.map(t => root.querySelector(`#${t.id}`)).filter(Boolean);
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        links.forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === `#${en.target.id}`));
      });
    }, { rootMargin: "-20% 0px -70% 0px" });
    heads.forEach(h => io.observe(h));
  }
}

/* ============================================================
   入口
   ============================================================ */

function boot() {
  const root = document.getElementById("app");
  if (!root) return;

  const page = document.body.dataset.page;

  if (page === "post") {
    renderPost(root, document.body.dataset.slug);
  } else {
    renderHome(root);
    // 支持 /?tag=xxx 直达某个标签
    const tag = new URLSearchParams(location.search).get("tag");
    if (tag) {
      const btn = root.querySelector(`[data-filter="${CSS.escape(tag)}"]`);
      if (btn) btn.click();
    }
  }

  // 页脚年份
  const y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
}

document.addEventListener("DOMContentLoaded", boot);
