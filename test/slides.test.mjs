import { test } from "node:test";
import assert from "node:assert/strict";
import { splitSlides } from "../src/lib/slides.mjs";
import { renderMarkdownBasic } from "../src/lib/markdown.mjs";

test("splitSlides: null/undefined/empty -> no slides", () => {
  assert.deepEqual(splitSlides(null), { slides: [], frontMatter: null });
  assert.deepEqual(splitSlides(undefined), { slides: [], frontMatter: null });
  assert.deepEqual(splitSlides(""), { slides: [], frontMatter: null });
});

test("splitSlides: single slide with no separator", () => {
  const { slides, frontMatter } = splitSlides("# Hello\n\nbody");
  assert.equal(frontMatter, null);
  assert.equal(slides.length, 1);
  assert.equal(slides[0].length, 1);
  assert.equal(slides[0][0], "# Hello\n\nbody");
});

test("splitSlides: --- splits horizontal slides", () => {
  const { slides } = splitSlides("a\n---\nb");
  assert.deepEqual(slides, [["a"], ["b"]]);
});

test("splitSlides: -- splits vertical sub-slides within one group", () => {
  const { slides } = splitSlides("a\n--\nb");
  assert.deepEqual(slides, [["a", "b"]]);
});

test("splitSlides: mix of --- (horizontal) and -- (vertical)", () => {
  const { slides } = splitSlides("title\n---\np1\n--\np2\n---\nend");
  assert.deepEqual(slides, [["title"], ["p1", "p2"], ["end"]]);
});

test("splitSlides: leading separator produces no empty first slide", () => {
  const { slides } = splitSlides("---\nbody");
  assert.deepEqual(slides, [["body"]]);
});

test("splitSlides: trailing separator produces no empty last slide", () => {
  const { slides } = splitSlides("body\n---");
  assert.deepEqual(slides, [["body"]]);
});

test("splitSlides: consecutive separators produce no empty slides", () => {
  const { slides } = splitSlides("a\n---\n---\nb");
  assert.deepEqual(slides, [["a"], ["b"]]);
});

test("splitSlides: --- inside a fenced code block is literal (not a split)", () => {
  const { slides } = splitSlides("```\n---\n```");
  assert.equal(slides.length, 1);
  assert.equal(slides[0].length, 1);
  assert.equal(slides[0][0], "```\n---\n```");
});

test("splitSlides: --- inside an unclosed fence runs to EOF as one slide", () => {
  const { slides } = splitSlides("```\n---\nstill code");
  assert.deepEqual(slides, [["```\n---\nstill code"]]);
});

test("splitSlides: leading YAML front matter is stripped and returned", () => {
  const { slides, frontMatter } = splitSlides("---\ntitle: Talk\n tags: [x]\n---\n# Slide");
  assert.equal(frontMatter, "title: Talk\n tags: [x]");
  assert.deepEqual(slides, [["# Slide"]]);
});

test("splitSlides: malformed front matter (no closing fence) is a normal separator", () => {
  const { slides, frontMatter } = splitSlides("---\nbody");
  assert.equal(frontMatter, null);
  assert.deepEqual(slides, [["body"]]);
});

test("splitSlides: trailing whitespace on a separator still splits", () => {
  const { slides } = splitSlides("a\n---   \nb");
  assert.deepEqual(slides, [["a"], ["b"]]);
});

test("splitSlides: an indented --- is literal, not a separator", () => {
  const { slides } = splitSlides("a\n   ---\nb");
  assert.equal(slides.length, 1);
  assert.ok(slides[0][0].includes("---"));
});

test("splitSlides: *** is NOT a slide separator (only dashes split)", () => {
  const { slides } = splitSlides("a\n***\nb");
  assert.equal(slides.length, 1);
});

test("splitSlides: CRLF input splits identically to LF", () => {
  const { slides } = splitSlides("a\r\n---\r\nb");
  assert.deepEqual(slides, [["a"], ["b"]]);
});

test("splitSlides: a script tag in a slide passes through to the XSS-safe renderer escaped", () => {
  const { slides } = splitSlides("# t\n---\n<script>alert(1)</script>");
  const html = renderMarkdownBasic(slides[1][0]);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>alert"));
});
