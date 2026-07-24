// Pure slide splitter for the Present feature.
//
// Turns a note's Markdown into a tree of slides for reveal.js:
//   - a line that is exactly `---` starts a new HORIZONTAL slide (reveal's
//     top-level <section>); this mirrors the renderer's `---` -> <hr> rule, so
//     every `---` we consume would have been an <hr> anyway.
//   - a line that is exactly `--` starts a new VERTICAL sub-slide (a nested
//     <section> inside the current horizontal one). reveal's native 2-axis model.
//   - `---` / `--` inside a fenced code block (``` ... ```) are literal — never
//     split. Fence rule mirrors src/lib/markdown.mjs (backticks only).
//   - a leading Obsidian-style YAML front-matter block (`---\n...\n---`) is
//     stripped from the slide list and returned separately.
//
// Returns { slides: string[][], frontMatter: string|null } where the outer
// array is horizontal slide groups and each inner array is that group's
// vertical sub-slides (Markdown strings; index 0 is the main slide). Empty /
// whitespace-only slides are dropped, so leading/trailing/consecutive
// separators never produce blank slides.
//
// DOM-free on purpose: imported by the React Deck and by the node:test suite.

const HORIZ = /^---\s*$/; // exactly three dashes (matches the renderer's hr rule)
const VERT = /^--\s*$/; // exactly two dashes (never matches `---`)
const FENCE = /^```/; // ``` or ```lang  (mirrors src/lib/markdown.mjs)

export function splitSlides(md) {
  if (md == null || md === "") return { slides: [], frontMatter: null };
  const lines = String(md)
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n");

  // Leading YAML front matter: `---` ... `---` (Obsidian convention). Only
  // recognized when the very first line is `---` AND a matching closing `---`
  // exists with at least one line between them. Otherwise the leading `---` is
  // an ordinary horizontal separator.
  let frontMatter = null;
  let start = 0;
  if (HORIZ.test(lines[0])) {
    let close = -1;
    for (let j = 1; j < lines.length; j++) {
      if (HORIZ.test(lines[j])) {
        close = j;
        break;
      }
    }
    if (close >= 2) {
      frontMatter = lines.slice(1, close).join("\n");
      start = close + 1;
    }
  }

  const groups = []; // string[][] — outer = horizontal groups, inner = verticals
  let stack = []; // current group's vertical slides (markdown strings)
  let buf = []; // current slide's raw lines

  const flushSlide = () => {
    const raw = buf.join("\n").replace(/^\n+|\n+$/g, "");
    if (raw.trim() !== "") stack.push(raw);
    buf = [];
  };
  const flushGroup = () => {
    flushSlide();
    if (stack.length) groups.push(stack);
    stack = [];
  };

  let inFence = false;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    if (!inFence && HORIZ.test(line)) {
      flushGroup();
      continue;
    }
    if (!inFence && VERT.test(line)) {
      flushSlide();
      continue;
    }
    buf.push(line);
  }
  flushGroup();

  return { slides: groups, frontMatter };
}
