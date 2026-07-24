import { useEffect, useMemo, useRef } from "react";
import { FileQuestion } from "lucide-react";
import { renderMarkdownBasic } from "../lib/markdown.mjs";
import Deck from "./Deck.jsx";
import { useVault } from "../vault.jsx";

export default function EditorPane() {
  const v = useVault();
  const taRef = useRef(null);
  const previewRef = useRef(null);

  const html = useMemo(
    () => (v.activePath ? renderMarkdownBasic(v.activeContent) : ""),
    [v.activePath, v.activeContent]
  );

  const insertAtCursor = (text) => {
    const ta = taRef.current;
    if (!ta) {
      v.setContent(v.activeContent + text);
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const next = v.activeContent.slice(0, start) + text + v.activeContent.slice(end);
    v.setContent(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + text.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  // Pasted image → write to attachments/, insert markdown. (Browser mode only;
  // the Scratchpad cannot store binary — insertImage rejects gracefully.)
  const onPaste = async (e) => {
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const blob = it.getAsFile();
        if (!blob) continue;
        e.preventDefault();
        const name = blob.name && blob.name !== "image.png" ? blob.name : null;
        const rel = await v.insertImage(blob, name);
        if (rel) insertAtCursor(`![](${rel})\n`);
        return;
      }
    }
  };

  // Preview interactions: wikilinks open a note, tags filter the tree.
  const onPreviewClick = (e) => {
    const a = e.target.closest("[data-wikilink]");
    if (a) {
      e.preventDefault();
      v.openByWikilink(a.getAttribute("data-wikilink"));
      return;
    }
    const tag = e.target.closest("[data-tag]");
    if (tag) {
      e.preventDefault();
      v.setFilter(`#${tag.getAttribute("data-tag")}`);
    }
  };

  // Resolve relative/attachment image src → blob URLs (browser mode). This is
  // the latent broken-image fix: a relative `attachments/x.png` otherwise 404s
  // against the page URL, so we read the file via the FS handle and swap in a
  // blob URL. Absolute/data/blob URLs are left untouched. resolveImageSrc caches
  // the blob URL and owns its lifetime (revoked on vault switch), so we do NOT
  // revoke here — revoking a cached URL would break the image on the next
  // re-render, since every keystroke rebuilds the preview HTML.
  const { resolveImageSrc } = v;
  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    let cancelled = false;
    const imgs = [...root.querySelectorAll("img")];
    for (const img of imgs) {
      const src = img.getAttribute("src") || "";
      if (!src) continue;
      if (/^(https?:|data:|blob:|mailto:|tel:|#)/i.test(src)) continue;
      (async () => {
        const url = await resolveImageSrc(src);
        if (cancelled || !url) return;
        img.setAttribute("src", url);
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [html, resolveImageSrc]);

  if (!v.activePath) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-faint">
        <FileQuestion size={32} />
        <p className="text-sm">Select a note on the left, or create a new one.</p>
      </div>
    );
  }

  const editorEl = (
    <textarea
      ref={taRef}
      className="h-full w-full resize-none border-0 bg-transparent p-5 font-mono text-sm leading-relaxed text-text outline-none"
      spellCheck={false}
      value={v.activeContent}
      onChange={(e) => v.setContent(e.target.value)}
      onPaste={onPaste}
      placeholder="Write in Markdown…"
    />
  );

  const previewEl = (
    <div
      ref={previewRef}
      className="prose h-full overflow-y-auto p-6"
      onClick={onPreviewClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );

  if (v.view === "edit") return <div className="h-full overflow-hidden">{editorEl}</div>;
  if (v.view === "read") return <div className="h-full overflow-hidden">{previewEl}</div>;

  if (v.view === "slides") {
    const slidesEl = (
      <div className="h-full w-full overflow-hidden">
        <Deck markdown={v.activeContent} />
      </div>
    );
    return (
      <div className="grid h-full grid-cols-1 lg:grid-cols-2">
        <div className="min-h-0 overflow-hidden border-b border-border lg:border-b-0 lg:border-r">{editorEl}</div>
        <div className="min-h-0 overflow-hidden">{slidesEl}</div>
      </div>
    );
  }

  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-2">
      <div className="min-h-0 overflow-hidden border-b border-border lg:border-b-0 lg:border-r">{editorEl}</div>
      <div className="min-h-0 overflow-hidden">{previewEl}</div>
    </div>
  );
}
