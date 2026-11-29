/**
 * 补全示例文章（用于已经初始化过的数据库）
 *
 * 用法：在 server 目录执行
 *   node scripts/seed-extra.js
 *
 * 只会插入「数据库里还不存在的 slug」，不会覆盖你已经写过的文章。
 * 想改成自己的内容，直接编辑 ../seed-data.js。
 */
const path = require("node:path");
const { api } = require(path.join(__dirname, "..", "db"));
const seeds = require(path.join(__dirname, "..", "seed-data"));

let added = 0;
let skipped = 0;

for (const post of seeds) {
  const exists = api.get("SELECT 1 AS x FROM posts WHERE slug=?", post.slug);
  if (exists) {
    skipped += 1;
    console.log(`跳过（已存在）：${post.slug}`);
    continue;
  }
  const iso = new Date(post.published).toISOString();
  api.run(
    `INSERT INTO posts (slug,title,summary,body,tags,status,created_at,updated_at,published_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    post.slug, post.title, post.summary, post.body, post.tags, "published", iso, iso, iso
  );
  added += 1;
  console.log(`新增：${post.title}`);
}

console.log(`\n完成：新增 ${added} 篇，跳过 ${skipped} 篇`);
