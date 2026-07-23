import { test } from "node:test";
import assert from "node:assert/strict";
import { safeHref, escapeHtml, renderMarkdownBasic } from "../src/lib/markdown.mjs";

// Control chars are built at runtime so this file's source stays 100% printable
// (no literal NUL/tab/newline bytes). Mirrors markdown.mjs's own approach.
const NUL = String.fromCharCode(0);
const TAB = String.fromCharCode(9);
const LF = String.fromCharCode(10);
const VT = String.fromCharCode(11);

// --- safeHref: allowlist + control-char bypass -------------------------------

test("safeHref allows http, https, mailto, tel and fragments", () => {
  assert.equal(safeHref("https://example.com"), "https://example.com");
  assert.equal(safeHref("HTTP://EXAMPLE.com/Path"), "HTTP://EXAMPLE.com/Path");
  assert.equal(safeHref("mailto:a@b.com"), "mailto:a@b.com");
  assert.equal(safeHref("tel:+15551234"), "tel:+15551234");
  assert.equal(safeHref("#section"), "#section");
});

test("safeHref allows relative / protocol-relative URLs (safe from script exec)", () => {
  assert.equal(safeHref("/img/foo.png"), "/img/foo.png");
  assert.equal(safeHref("page.md"), "page.md");
  assert.equal(safeHref("./x/y"), "./x/y");
});

test("safeHref blocks javascript: and variants", () => {
  assert.equal(safeHref("javascript:alert(1)"), "");
  assert.equal(safeHref("JavaScript:alert(1)"), "");
  assert.equal(safeHref("  javascript:alert(1)  "), "");
});

test("safeHref strips control chars that smuggle a dangerous scheme", () => {
  // Tab inside the scheme -- the original blocklist bypass.
  assert.equal(safeHref("java" + TAB + "script:alert(1)"), "");
  // NUL prefix.
  assert.equal(safeHref(NUL + "javascript:alert(1)"), "");
  // Newline splitting.
  assert.equal(safeHref("java" + LF + "script:alert(1)"), "");
  // Vertical tab / other C0.
  assert.equal(safeHref("java" + VT + "script:alert(1)"), "");
});

test("safeHref blocks data: and vbscript: and unknown schemes", () => {
  assert.equal(safeHref("data:text/html,<script>1</script>"), "");
  assert.equal(safeHref("vbscript:msgbox"), "");
  assert.equal(safeHref("blob:foo"), "");
  assert.equal(safeHref("file:///etc/passwd"), "");
});

test("safeHref empty/blank returns empty string", () => {
  assert.equal(safeHref(""), "");
  assert.equal(safeHref(null), "");
  assert.equal(safeHref(undefined), "");
  assert.equal(safeHref("   "), "");
});

// --- escapeHtml --------------------------------------------------------------

test("escapeHtml escapes the HTML-significant characters", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

// --- renderMarkdownBasic: XSS containment -----------------------------------

test("raw HTML / script in markdown stays escaped (no execution)", () => {
  const out = renderMarkdownBasic("hello <script>alert(1)</script> world");
  assert.ok(!/<script>/i.test(out), "raw <script> must not survive");
  assert.ok(out.includes("&lt;script&gt;"));
});

test("javascript: link payload is neutralised", () => {
  // Label survives as plain text; the dangerous href is dropped entirely.
  const out = renderMarkdownBasic("[click me](javascript:alert)");
  assert.ok(!/href="javascript:/i.test(out), "must not emit a javascript: href");
  assert.ok(out.includes(">click me<"), "label text preserved");
});

test("control-char javascript: link payload is neutralised", () => {
  const out = renderMarkdownBasic("[x](java" + TAB + "script:alert(1))");
  assert.ok(!/java[\s\S]*?script:/i.test(out), "control-char smuggled scheme must not survive");
});

test("data: image payload is dropped", () => {
  const out = renderMarkdownBasic("![x](data:text/html,<script>1</script>)");
  assert.ok(!/<img[^>]*data:/i.test(out));
});

test("safe http link and image survive", () => {
  const link = renderMarkdownBasic("[a](https://example.com)");
  assert.ok(link.includes('href="https://example.com"'));
  const img = renderMarkdownBasic("![alt](https://example.com/a.png)");
  assert.ok(img.includes('src="https://example.com/a.png"'));
});

test("query string in a link/image is encoded once, not double-escaped", () => {
  const link = renderMarkdownBasic("[x](https://example.com/a?b=1&c=2)");
  assert.ok(link.includes('href="https://example.com/a?b=1&amp;c=2"'), "single &amp; encoding expected");
  assert.ok(!link.includes("&amp;amp;"), "must not double-encode the ampersand");
  const img = renderMarkdownBasic("![alt](https://example.com/i?t=1&u=2)");
  assert.ok(img.includes('src="https://example.com/i?t=1&amp;u=2"'));
  assert.ok(!img.includes("&amp;amp;"));
});

test("NUL in input does not collide with placeholder tokens", () => {
  // If NUL weren't stripped, this could collide with the internal placeholder token.
  const out = renderMarkdownBasic("[[A" + NUL + "B]]");
  assert.ok(!out.includes(NUL), "no raw NUL should remain in output");
});
