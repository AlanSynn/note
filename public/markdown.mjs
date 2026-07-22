// Pure Markdown renderer + link sanitiser.
// No DOM dependencies on purpose: imported by app.js (browser) and by the
// node:test suite so the security boundary (safeHref, escaping) is covered.

export function escapeHtml(s) {
  return (s ?? "")
    .toString()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// NUL, built at runtime so the source stays printable. Used for token ids that
// must never collide with anything a user could type.
const NUL = String.fromCharCode(0);

// C0 control chars (0x00-0x1f) + DEL (0x7f). Built from a printable pattern
// string so no literal control bytes live in source. These can smuggle a
// dangerous scheme past a naive prefix check (e.g. "java<TAB>script:") -> strip
// them before any scheme decision.
const CONTROL_RE = new RegExp("[\\x00-\\x1f\\x7f]", "g");
function stripControlChars(s) {
  return (s ?? "").toString().replaceAll(CONTROL_RE, "");
}

// Allowlist sanitiser for href/src taken from user Markdown.
// - "#" fragments: safe (same document).
// - Explicit scheme: only http / https / mailto / tel survive.
// - No scheme (relative / protocol-relative): safe from script execution, kept.
// Everything else (javascript:, data:, vbscript:, unknown schemes) -> "".
export function safeHref(href) {
  const raw = stripControlChars(href).trim();
  if (!raw) return "";
  if (raw.startsWith("#")) return raw;
  const m = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(raw);
  if (m) {
    const scheme = m[1].toLowerCase();
    if (scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel") return raw;
    return "";
  }
  return raw;
}

export function renderMarkdownBasic(md) {
  const lines = (md ?? "").toString().replaceAll("\r\n", "\n").replaceAll("\r", "\n").split("\n");
  let i = 0;
  let html = "";
  let inCode = false;
  let codeFence = "";
  let listType = null; // "ul" | "ol"
  let inBlockquote = false;

  const closeList = () => {
    if (listType) html += `</${listType}>`;
    listType = null;
  };
  const closeBlockquote = () => {
    if (inBlockquote) html += "</blockquote>";
    inBlockquote = false;
  };

  const inline = (text) => {
    const tokens = [];
    const tokenFor = (htmlFragment) => {
      const id = `${NUL}T${tokens.length}${NUL}`;
      tokens.push({ id, html: htmlFragment });
      return id;
    };

    let s = (text ?? "").toString();
    // NUL never appears in real text; strip it so it can never collide with the
    // placeholder ids used below (defence against placeholder-token collision).
    s = s.replaceAll(NUL, "");

    // Inline code first to avoid parsing tags/links inside it.
    s = s.replaceAll(/`([^`]+)`/g, (_m, code) => tokenFor(`<code>${escapeHtml(code)}</code>`));

    s = s.replaceAll(/\[\[([^\]]+)\]\]/g, (_m, inner) => {
      const [left, ...rest] = (inner || "").split("|");
      const targetRaw = (left || "").trim();
      const labelRaw = (rest.length ? rest.join("|") : left || "").trim();
      const fileTarget = targetRaw.split("#")[0].trim();
      if (!fileTarget) return escapeHtml(labelRaw || targetRaw || "");
      const data = encodeURIComponent(fileTarget);
      const labelHtml = escapeHtml(labelRaw || targetRaw);
      return tokenFor(`<a href="#" data-wikilink="${escapeHtml(data)}">${labelHtml}</a>`);
    });

    // Obsidian tags: #tag or #tag/sub-tag
    s = s.replaceAll(/(^|[^A-Za-z0-9_\\/])#([A-Za-z0-9][A-Za-z0-9_\\/-]*)/g, (_m, prefix, tag) => {
      const t = (tag || "").trim();
      if (!t) return `${prefix}#`;
      const tagEsc = escapeHtml(t);
      return `${prefix}${tokenFor(`<span class="tag" data-tag="${tagEsc}">#${tagEsc}</span>`)}`;
    });

    s = escapeHtml(s);
    s = s.replaceAll(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replaceAll(/\*([^*]+)\*/g, "<em>$1</em>");
    s = s.replaceAll(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, href) => {
      const safe = safeHref(href);
      if (!safe) return "";
      // href + alt are taken from text already escaped by escapeHtml() above;
      // re-escaping here would double-encode (& -> &amp;amp;) in query strings.
      return `<img src="${safe}" alt="${alt || ""}" loading="lazy" />`;
    });
    s = s.replaceAll(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
      const safe = safeHref(href);
      const labelEsc = label; // already escaped above
      if (!safe) return labelEsc;
      // href is already escaped above; re-escaping would double-encode query strings.
      const rel = safe.startsWith("#") ? "" : ' rel="noreferrer noopener" target="_blank"';
      return `<a href="${safe}"${rel}>${labelEsc}</a>`;
    });

    for (const t of tokens) s = s.replaceAll(t.id, t.html);
    return s;
  };

  const isTableSeparator = (line) => {
    const s = (line || "").trim();
    if (!s.includes("|")) return false;
    const compact = s.replaceAll(/\s+/g, "");
    if (!/^[\|\-:\.]+$/.test(compact)) return false;
    // Require at least one dash group like --- between pipes.
    return /\-/.test(compact);
  };

  const parseTableRow = (line) => {
    let s = (line || "").trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map((c) => c.trim());
  };

  const flushParagraph = (buf) => {
    if (!buf.length) return;
    html += `<p>${buf.map((l) => inline(l)).join("<br />")}</p>`;
    buf.length = 0;
  };

  const paragraph = [];

  while (i < lines.length) {
    const line = lines[i];
    i += 1;

    const fenceMatch = line.match(/^```(.*)$/);
    if (fenceMatch) {
      flushParagraph(paragraph);
      closeList();
      closeBlockquote();
      if (!inCode) {
        inCode = true;
        codeFence = fenceMatch[1] || "";
        html += `<pre><code>`;
      } else {
        inCode = false;
        codeFence = "";
        html += `</code></pre>`;
      }
      continue;
    }

    if (inCode) {
      html += `${escapeHtml(line)}\n`;
      continue;
    }

    if (/^\s*$/.test(line)) {
      flushParagraph(paragraph);
      closeList();
      closeBlockquote();
      continue;
    }

    if (/^---\s*$/.test(line) || /^\*\*\*\s*$/.test(line)) {
      flushParagraph(paragraph);
      closeList();
      closeBlockquote();
      html += "<hr />";
      continue;
    }

    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      flushParagraph(paragraph);
      closeList();
      if (!inBlockquote) {
        inBlockquote = true;
        html += "<blockquote>";
      }
      html += `<p>${inline(bq[1])}</p>`;
      continue;
    } else {
      closeBlockquote();
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph(paragraph);
      closeList();
      const level = heading[1].length;
      html += `<h${level}>${inline(heading[2].trim())}</h${level}>`;
      continue;
    }

    // Tables (GitHub/Obsidian style): header row + separator row.
    if (line.includes("|") && i < lines.length && isTableSeparator(lines[i])) {
      flushParagraph(paragraph);
      closeList();
      closeBlockquote();

      const headerCells = parseTableRow(line);
      const sepCells = parseTableRow(lines[i]);
      i += 1;

      const colCount = Math.max(headerCells.length, sepCells.length);
      const header = Array.from({ length: colCount }, (_, idx) => headerCells[idx] ?? "");

      html += "<table><thead><tr>";
      for (const cell of header) html += `<th>${inline(cell)}</th>`;
      html += "</tr></thead><tbody>";

      while (i < lines.length) {
        const rowLine = lines[i];
        if (/^\s*$/.test(rowLine)) break;
        if (!rowLine.includes("|")) break;
        if (isTableSeparator(rowLine)) break;
        const rowCells = parseTableRow(rowLine);
        html += "<tr>";
        for (let c = 0; c < colCount; c += 1) html += `<td>${inline(rowCells[c] ?? "")}</td>`;
        html += "</tr>";
        i += 1;
      }

      html += "</tbody></table>";
      continue;
    }

    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ol) {
      flushParagraph(paragraph);
      if (listType && listType !== "ol") closeList();
      if (!listType) (listType = "ol"), (html += "<ol>");
      html += `<li>${inline(ol[1])}</li>`;
      continue;
    }

    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    if (ul) {
      flushParagraph(paragraph);
      if (listType && listType !== "ul") closeList();
      if (!listType) (listType = "ul"), (html += "<ul>");
      html += `<li>${inline(ul[1])}</li>`;
      continue;
    }

    closeList();
    paragraph.push(line.trim());
  }

  flushParagraph(paragraph);
  closeList();
  closeBlockquote();
  if (inCode) html += `</code></pre>`;
  if (!html) return `<div class="muted">Empty document. Click to edit…</div>`;
  return html;
}
