/**
 * 数据库层：纯 Node 标准库实现
 *
 * 使用内置 node:sqlite（Node 22+ 实验特性，Node 24 已稳定），
 * 无需编译原生模块、无需 npm install。
 * 如果运行环境不支持，自动降级为 JSON 文件存储。
 */
const path = require("node:path");
const fs = require("node:fs");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });

let backend = "sqlite";
let api = null;

/* ============================================================
   尝试加载内置 sqlite
   ============================================================ */
try {
  const { DatabaseSync } = require("node:sqlite");
  const dbPath = path.join(DATA_DIR, "blog.db");
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS posts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      slug         TEXT    NOT NULL UNIQUE,
      title        TEXT    NOT NULL,
      summary      TEXT    NOT NULL DEFAULT '',
      body         TEXT    NOT NULL DEFAULT '',
      tags         TEXT    NOT NULL DEFAULT '',
      status       TEXT    NOT NULL DEFAULT 'draft',
      views        INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT    NOT NULL,
      updated_at   TEXT    NOT NULL,
      published_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  api = {
    all(sql, ...params) {
      return db.prepare(sql).all(...params);
    },
    get(sql, ...params) {
      return db.prepare(sql).get(...params);
    },
    run(sql, ...params) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
    },
    exec(sql) {
      db.exec(sql);
    },
  };
} catch (err) {
  /* ============================================================
     降级：JSON 文件存储
     ============================================================ */
  backend = "json";
  console.warn(`[db] node:sqlite 不可用（${err.message}），改用 JSON 文件存储`);

  const FILE = path.join(DATA_DIR, "data.json");
  let store = { posts: [], settings: {}, nextId: 1 };
  if (fs.existsSync(FILE)) {
    try {
      store = JSON.parse(fs.readFileSync(FILE, "utf8"));
    } catch {
      console.warn("[db] data.json 解析失败，使用空库");
    }
  }

  const persist = () => {
    const tmp = FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, FILE);
  };

  // 极简 SQL 解释器：仅支持本项目用到的几种固定形式，
  // 通过正则匹配来路由到对应的 JS 操作。
  api = {
    all(sql, ...p) {
      if (/FROM posts WHERE status\s*=\s*\?/i.test(sql) || /FROM posts/i.test(sql)) {
        let rows = store.posts.slice();
        // 处理 status = ?
        if (/status\s*=\s*\?/i.test(sql) && p.length) {
          rows = rows.filter(r => r.status === p[0]);
        }
        if (/ORDER BY published_at DESC/i.test(sql)) {
          rows.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")) || b.id - a.id);
        }
        if (/ORDER BY created_at DESC/i.test(sql)) {
          rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")) || b.id - a.id);
        }
        const m = /LIMIT\s+(\d+)/i.exec(sql);
        if (m) rows = rows.slice(0, Number(m[1]));
        return rows;
      }
      return [];
    },
    get(sql, ...p) {
      if (/FROM settings WHERE key\s*=\s*\?/i.test(sql)) {
        const v = store.settings[p[0]];
        return v === undefined ? undefined : { value: v };
      }
      if (/FROM posts WHERE slug\s*=\s*\?/i.test(sql)) {
        return store.posts.find(r => r.slug === p[0]);
      }
      if (/FROM posts WHERE id\s*=\s*\?/i.test(sql)) {
        return store.posts.find(r => r.id === Number(p[0]));
      }
      if (/COUNT\(\*\)/i.test(sql)) {
        return { n: store.posts.length };
      }
      if (/FROM posts WHERE slug\s*=\s*\? AND id\s*<>\s*\?/i.test(sql)) {
        return store.posts.find(r => r.slug === p[0] && r.id !== Number(p[1]));
      }
      return undefined;
    },
    run(sql, ...p) {
      if (/INSERT INTO posts/i.test(sql)) {
        const [slug, title, summary, body, tags, status, created_at, updated_at, published_at] = p;
        const rec = {
          id: store.nextId++, slug, title, summary, body, tags, status, views: 0,
          created_at, updated_at, published_at: published_at ?? null,
        };
        store.posts.push(rec);
        persist();
        return { changes: 1, lastInsertRowid: rec.id };
      }
      if (/UPDATE posts SET views/i.test(sql)) {
        const r = store.posts.find(x => x.id === Number(p[0]));
        if (r) { r.views += 1; persist(); return { changes: 1 }; }
        return { changes: 0 };
      }
      if (/UPDATE posts SET slug/i.test(sql)) {
        const r = store.posts.find(x => x.id === Number(p[9]));
        if (!r) return { changes: 0 };
        Object.assign(r, {
          slug: p[0], title: p[1], summary: p[2], body: p[3], tags: p[4],
          status: p[5], updated_at: p[6], published_at: p[7] ?? null,
        });
        persist();
        return { changes: 1 };
      }
      if (/DELETE FROM posts/i.test(sql)) {
        const i = store.posts.findIndex(x => x.id === Number(p[0]));
        if (i < 0) return { changes: 0 };
        store.posts.splice(i, 1);
        persist();
        return { changes: 1 };
      }
      if (/INSERT INTO settings/i.test(sql)) {
        store.settings[p[0]] = p[1];
        persist();
        return { changes: 1 };
      }
      if (/UPDATE settings SET value/i.test(sql)) {
        store.settings[p[1]] = p[0];
        persist();
        return { changes: 1 };
      }
      return { changes: 0 };
    },
    exec() {},
  };
}

console.log(`[db] 存储后端：${backend}  数据目录：${DATA_DIR}`);

/* ============================================================
   示例数据
   ============================================================ */
const n = api.get("SELECT COUNT(*) AS n FROM posts").n;
if (n === 0) {
  const now = new Date().toISOString();
  const seeds = [
    {
      slug: "hello-world",
      title: "第一篇文章",
      summary: "欢迎来到我的博客。现在它是个真正的动态站点了。",
      tags: "开始,随笔",
      body: `## 为什么要自建

主要有三个原因：

- 内容完全归自己所有，不受平台规则限制；
- 不需要每月付托管费，硬件本来就是闲置的；
- 折腾的过程本身就是目的。

## 现在的架构

\`\`\`
浏览器 → Tailscale → home-server:3000 → Node.js → SQLite
\`\`\`

文章存在数据库里，可以在 [/admin/](/admin/) 后台直接写，不用改代码。

## 和之前静态版的区别

| 项目 | 静态版 | 动态版 |
|---|---|---|
| 写文章 | 改 \`app.js\` 再推送 | 后台点几下 |
| 数据 | 硬编码在文件里 | SQLite 数据库 |
| 图片 | 手动放文件 | 拖拽上传 |

> 简单的东西不容易坏，坏了也容易修。但能自己写文章，才叫博客。`,
    },
    {
      slug: "tailscale-note",
      title: "Tailscale 使用笔记",
      summary: "用 Tailscale 打通本机和家庭服务器的过程，以及踩过的坑。",
      tags: "网络,工具",
      body: `Tailscale 基于 WireGuard，两台设备登录同一账号后自动组成虚拟内网，IP 落在 \`100.64.0.0/10\` 段。

## 最关键的一步：让浏览器绕过代理

本地开着系统代理时，浏览器会尝试通过代理访问 \`100.x.x.x\`，结果返回 502。而 curl 加 \`--noproxy "*"\` 反而正常，很容易误判成服务端故障。

解决办法是在代理绕过列表里加上 \`100.*\` 和 \`*.ts.net\`。

## serve 和 funnel 的区别

| 命令 | 可见范围 |
|---|---|
| \`tailscale serve\` | 仅 Tailscale 内网 |
| \`tailscale funnel\` | 公网可见 |

> 先 serve 通了再考虑 funnel，别一上来就暴露公网。`,
    },
  ];

  for (const s of seeds) {
    api.run(
      `INSERT INTO posts (slug,title,summary,body,tags,status,created_at,updated_at,published_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      s.slug, s.title, s.summary, s.body, s.tags, "published", now, now, now
    );
  }
  console.log(`[db] 已写入示例文章 ${seeds.length} 篇`);
}

module.exports = { api, DATA_DIR, backend };
