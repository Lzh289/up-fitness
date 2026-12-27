/**
 * 轻量、零依赖、防 XSS 的 Markdown 渲染器（专为移动端 AI 教练回复排版优化）
 * 支持：标题 (h1-h4)、加粗/斜体/删除线、行内代码、代码块、无序/有序列表、引用块、表格、分割线。
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sanitizeHttpUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!/^https?:\/\/[^\s<>"']+$/i.test(s)) return null;
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch (_err) {
    return null;
  }
}

function renderInline(raw) {
  const slots = [];
  const stash = (html) => {
    const idx = slots.length;
    slots.push(html);
    return `\uE000SLOT${idx}\uE001`;
  };

  let text = escapeHtml(raw);

  // 1. 先提取行内代码，避免内部星号/链接被误解析
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code class="md-code">${code}</code>`));

  // 2. 提取标准 Markdown 链接 [文本](URL)（严格只放行 http/https，过滤 javascript:/data: 等危险协议）
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, urlEncoded) => {
    const rawUrl = urlEncoded.replaceAll("&amp;", "&");
    const safe = sanitizeHttpUrl(rawUrl);
    const cleanLabel = label
      .replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
    if (!safe) return cleanLabel;
    return stash(
      `<a class="md-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${cleanLabel}<span class="md-ext" aria-hidden="true">↗</span></a>`
    );
  });

  // 3. 自动识别裸露的 https:// 或 http:// 网址（避开末尾中文/英文标点）
  text = text.replace(/(https?:\/\/[^\s<>"'，。；：、！？）】》\]]+)/g, (matched) => {
    let urlPart = matched;
    let trail = "";
    while (/[.,;:!?)]$/.test(urlPart)) {
      if (urlPart.endsWith(")") && (urlPart.match(/\(/g) || []).length >= (urlPart.match(/\)/g) || []).length) {
        break;
      }
      trail = urlPart.slice(-1) + trail;
      urlPart = urlPart.slice(0, -1);
    }
    const rawUrl = urlPart.replaceAll("&amp;", "&");
    const safe = sanitizeHttpUrl(rawUrl);
    if (!safe) return matched;
    let display = urlPart;
    try {
      const u = new URL(safe);
      display = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname.slice(0, 28)}${u.pathname.length > 28 ? "…" : ""}`;
    } catch (_err) {
      // keep raw
    }
    return (
      stash(
        `<a class="md-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(display)}<span class="md-ext" aria-hidden="true">↗</span></a>`
      ) + trail
    );
  });

  // 4. 粗斜体 / 粗体 / 斜体 / 删除线
  text = text.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  text = text.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_\n]+?)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~\n]+?)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");

  // 5. 还原占位槽位
  text = text.replace(/\uE000SLOT(\d+)\uE001/g, (_m, idx) => slots[Number(idx)] || "");
  return text;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function renderMarkdown(source) {
  const raw = String(source || "").replace(/\r\n?/g, "\n").trim();
  if (!raw) return "";

  const lines = raw.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 跳过空行
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 围栏代码块 ```
    const fence = line.match(/^\s*```(\w*)\s*$/);
    if (fence) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(`<pre class="md-pre"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // 水平分割线
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push('<hr class="md-hr" />');
      i += 1;
      continue;
    }

    // 标题 # / ## / ### / ####
    const heading = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*$/);
    if (heading) {
      const lvl = Math.min(4, Math.max(2, heading[1].length + 1));
      blocks.push(`<h${lvl} class="md-h md-h${heading[1].length}">${renderInline(heading[2])}</h${lvl}>`);
      i += 1;
      continue;
    }

    // 表格（表头 + 分隔行）
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = rows.length
        ? `<tbody>${rows
            .map((r) => `<tr>${headers.map((_h, idx) => `<td>${renderInline(r[idx] || "")}</td>`).join("")}</tr>`)
            .join("")}</tbody>`
        : "";
      blocks.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
      continue;
    }

    // 引用块 >
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(`<blockquote class="md-quote">${quoteLines.map((q) => renderInline(q)).join("<br>")}</blockquote>`);
      continue;
    }

    // 无序列表 - / * / •
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const content = [lines[i].replace(/^\s*[-*•]\s+/, "")];
        i += 1;
        while (
          i < lines.length &&
          lines[i].trim() &&
          !/^\s*(?:[-*•]\s+|\d+[.)]\s+|#{1,4}\s+|>\s?|```|[-*_]{3,}\s*$)/.test(lines[i]) &&
          !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
          content.push(lines[i].trim());
          i += 1;
        }
        items.push(`<li>${renderInline(content.join(" "))}</li>`);
      }
      blocks.push(`<ul class="md-list md-ul">${items.join("")}</ul>`);
      continue;
    }

    // 有序列表 1. / 1)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const content = [lines[i].replace(/^\s*\d+[.)]\s+/, "")];
        i += 1;
        while (
          i < lines.length &&
          lines[i].trim() &&
          !/^\s*(?:[-*•]\s+|\d+[.)]\s+|#{1,4}\s+|>\s?|```|[-*_]{3,}\s*$)/.test(lines[i]) &&
          !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
          content.push(lines[i].trim());
          i += 1;
        }
        items.push(`<li>${renderInline(content.join(" "))}</li>`);
      }
      blocks.push(`<ol class="md-list md-ol">${items.join("")}</ol>`);
      continue;
    }

    // 普通段落
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(?:[-*•]\s+|\d+[.)]\s+|#{1,4}\s+|>\s?|```|[-*_]{3,}\s*$)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(`<p class="md-p">${paraLines.map((p) => renderInline(p)).join("<br>")}</p>`);
  }

  return `<div class="md-body">${blocks.join("")}</div>`;
}
