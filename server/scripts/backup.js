/**
 * 备份脚本（零依赖）
 * 用 SQLite VACUUM INTO 生成一致性快照，再复制图片目录
 * 用法：node scripts/backup.js [备份目录]
 */
const fs = require("node:fs");
const path = require("node:path");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_PATH = path.join(DATA_DIR, "blog.db");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const BACKUP_ROOT = process.argv[2] || path.join(__dirname, "..", "backups");
const KEEP = 14;

fs.mkdirSync(BACKUP_ROOT, { recursive: true });

if (!fs.existsSync(DB_PATH)) {
  console.error(`数据库不存在：${DB_PATH}`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = path.join(BACKUP_ROOT, stamp);
fs.mkdirSync(outDir, { recursive: true });

try {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  // VACUUM INTO 生成一致的快照（WAL 模式下安全）
  const target = path.join(outDir, "blog.db").replace(/\\/g, "/");
  db.exec(`VACUUM INTO '${target}'`);
  db.close();
  console.log(`✓ 数据库快照：${target}`);
} catch (err) {
  console.warn(`[warn] VACUUM INTO 失败（${err.message}），改为直接复制`);
  fs.copyFileSync(DB_PATH, path.join(outDir, "blog.db"));
}

if (fs.existsSync(UPLOAD_DIR)) {
  fs.cpSync(UPLOAD_DIR, path.join(outDir, "uploads"), { recursive: true });
  const n = fs.readdirSync(UPLOAD_DIR).length;
  console.log(`✓ 图片目录：${n} 个文件`);
}

fs.writeFileSync(
  path.join(outDir, "README.txt"),
  [
    `备份时间：${new Date().toString()}`,
    `源数据库：${DB_PATH}`,
    "",
    "恢复方法：",
    `  1. 停止服务`,
    `  2. 把 blog.db 复制回 ${DATA_DIR}/`,
    `  3. 把 uploads/ 复制回 ${DATA_DIR}/uploads/`,
    `  4. 重新启动服务`,
    "",
  ].join("\n"),
  "utf8"
);

// 清理旧备份
const dirs = fs.readdirSync(BACKUP_ROOT).filter(d => /^\d{4}-/.test(d)).sort().reverse();
dirs.slice(KEEP).forEach(d => {
  fs.rmSync(path.join(BACKUP_ROOT, d), { recursive: true, force: true });
  console.log(`已清理旧备份：${d}`);
});

function dirSize(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

console.log(`\n备份完成：${outDir}`);
console.log(`大小：${(dirSize(outDir) / 1024 / 1024).toFixed(2)} MB`);
