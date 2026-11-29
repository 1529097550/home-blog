/**
 * 极简 Markdown 渲染器（零依赖）
 * 覆盖博客常用语法：标题、段落、列表、引用、代码块、表格、链接、图片、强调
 * 输出会对 HTML 特殊字符做转义，避免注入
 */

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** 行内语法：代码、图片、链接、粗体、斜体、删除线 */
function inline(text) {
  let s = esc(text);

  // 行内代码优先（避免内部内容被其它规则处理）
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => {
    codes.push(`<code>${c}</code>`);
    return `\u0000IC${codes.length - 1}\u0000`;
  });

  // 图片
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (m, alt, src, title) =>
      `<img src="${src}" alt="${alt}"${title ? ` title="${title}"` : ""} loading="lazy">`);

  // 链接
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (m, txt, href, title) =>
      `<a href="${href}" rel="noopener noreferrer"${title ? ` title="${title}"` : ""}>${txt}</a>`);

  // 裸链接
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (m, pre, url) => `${pre}<a href="${url}" rel="noopener noreferrer">${url}</a>`);

  // 强调
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  // 还原行内代码
  s = s.replace(/\u0000IC(\d+)\u0000/g, (m, i) => codes[Number(i)]);
  return s;
}

/** 渲染 Markdown 为 HTML */
function render(md) {
  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    /* ---------- 围栏代码块 ---------- */
    const fence = /^\s*```(\w*)\s*$/.exec(line);
    if (fence) {
      const lang = fence[1];
      i += 1;
      const buf = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1; // 跳过收尾 ```
      out.push(`<pre><code${lang ? ` class="language-${lang}"` : ""}>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }

    /* ---------- 空行 ---------- */
    if (!line.trim()) { i += 1; continue; }

    /* ---------- 分隔线 ---------- */
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    /* ---------- 标题 ---------- */
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const lv = h[1].length;
      out.push(`<h${lv}>${inline(h[2].trim())}</h${lv}>`);
      i += 1;
      continue;
    }

    /* ---------- 引用 ---------- */
    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      out.push(`<blockquote>${render(buf.join("\n"))}</blockquote>`);
      continue;
    }

    /* ---------- 表格 ---------- */
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map(c => {
        const t = c.trim();
        if (/^:.*:$/.test(t)) return "center";
        if (/^:/.test(t)) return "left";
        if (/:$/.test(t)) return "right";
        return "";
      });
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      const cell = (tag, txt, idx) =>
        `<${tag}${aligns[idx] ? ` align="${aligns[idx]}"` : ""}>${inline(txt.trim())}</${tag}>`;
      out.push(`<table><thead><tr>${header.map((c, x) => cell("th", c, x)).join("")}</tr></thead>
<tbody>${rows.map(r => `<tr>${r.map((c, x) => cell("td", c, x)).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }

    /* ---------- 无序列表 ---------- */
    if (/^\s*[-*+]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        buf.push(`<li>${inline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
        i += 1;
      }
      out.push(`<ul>${buf.join("")}</ul>`);
      continue;
    }

    /* ---------- 有序列表 ---------- */
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        buf.push(`<li>${inline(lines[i].replace(/^\s*\d+[.)]\s+/, ""))}</li>`);
        i += 1;
      }
      out.push(`<ol>${buf.join("")}</ol>`);
      continue;
    }

    /* ---------- 独立图片 ---------- */
    if (/^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(line)) {
      out.push(inline(line.trim()));
      i += 1;
      continue;
    }

    /* ---------- 段落 ---------- */
    const buf = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,6})\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*```/.test(lines[i])
    ) {
      buf.push(lines[i]);
      i += 1;
    }
    if (buf.length) out.push(`<p>${inline(buf.join("\n")).replace(/\n/g, "<br>")}</p>`);
  }

  return out.join("\n");
}

function splitRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
}

/** 提取 h2/h3 生成目录，并注入锚点 */
function withToc(html) {
  const toc = [];
  let n = 0;
  const out = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (m, lv, text) => {
    n += 1;
    const id = `sec-${n}`;
    toc.push({ id, level: Number(lv), text: text.replace(/<[^>]*>/g, "") });
    return `<h${lv} id="${id}">${text}</h${lv}>`;
  });
  return { html: out, toc };
}

/** 阅读时长：中文 350 字/分，英文 200 词/分，代码块每块 +30 秒 */
function readingTime(md) {
  const text = String(md || "");
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = text.replace(/[\u4e00-\u9fff]/g, " ").split(/\s+/).filter(Boolean).length;
  const codeBlocks = (text.match(/```[\s\S]*?```/g) || []).length;
  const minutes = cjk / 350 + words / 200 + codeBlocks * 0.5;
  // 不足 1 分钟按 1 分钟，但显示更细的粒度
  return Math.max(1, Math.ceil(minutes));
}

/** 更精细的阅读时长描述 */
function readingLabel(md) {
  const text = String(md || "");
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = text.replace(/[\u4e00-\u9fff]/g, " ").split(/\s+/).filter(Boolean).length;
  const codeBlocks = (text.match(/```[\s\S]*?```/g) || []).length;
  const minutes = cjk / 350 + words / 200 + codeBlocks * 0.5;
  if (minutes < 1) return "不到 1 分钟";
  return `${Math.ceil(minutes)} 分钟`;
}

/** 字数统计：中文按字计，英文按词计 */
function wordCount(md) {
  const text = String(md || "");
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = text.replace(/[\u4e00-\u9fff]/g, " ").split(/\s+/).filter(Boolean).length;
  return cjk + words;
}

module.exports = { render, inline, esc, withToc, readingTime, readingLabel, wordCount };
