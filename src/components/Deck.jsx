import { useEffect, useMemo, useRef } from "react";
import { splitSlides } from "../lib/slides.mjs";
import { renderMarkdownBasic } from "../lib/markdown.mjs";
import { useVault } from "../vault.jsx";

// One reveal.js deck, shared by the inline Slides preview and the fullscreen
// Present overlay. reveal.js is lazy-loaded (dynamic import) so it ships as a
// separate chunk and never weighs down the editor's first paint.
//
// SECURITY: each slide's Markdown is run through the app's XSS-safe renderer
// (renderMarkdownBasic) — reveal.js's own markdown plugin is intentionally NOT
// used, so untrusted note content never reaches a parser outside the tested
// boundary. reveal is configured with `embedded` + `keyboardCondition:'focused'`
// + `postMessage:false` and no plugins, so it can't hijack editor keys, can't
// be driven via postMessage, and works under the strict CSP unchanged.
//
// LIFECYCLE: the deck is created on mount and destroyed on unmount (deferred +
// guarded so React StrictMode's double-invoke in dev doesn't double-init). When
// the note is edited, React re-renders the <section> tree and we call
// deck.sync() so reveal re-indexes the new slides.
export default function Deck({ markdown, className }) {
  const v = useVault();
  const hostRef = useRef(null); // the .reveal element reveal mounts into
  const deckRef = useRef(null); // the RevealApi instance

  // slidesHtml: string[][] — outer = horizontal slide groups, inner = vertical
  // sub-slides, each already rendered to sanitized HTML by the XSS-safe renderer.
  const slidesHtml = useMemo(() => {
    const { slides } = splitSlides(markdown);
    return slides.map((group) => group.map((md) => renderMarkdownBasic(md)));
  }, [markdown]);

  // Init once on mount; tear down on unmount.
  useEffect(() => {
    let alive = true;
    (async () => {
      const Reveal = (await import("reveal.js")).default;
      await import("reveal.js/reveal.css");
      await import("./slideshow.css");
      if (!alive || !hostRef.current) return;
      const deck = new Reveal(hostRef.current, {
        embedded: true, // scope viewport + fullscreen to this element, not <body>
        keyboard: true,
        keyboardCondition: "focused", // only grab keys when the deck is focused
        postMessage: false, // close the postMessage control surface
        controls: true,
        progress: true,
        hash: false,
        history: false,
        overview: false, // keep Esc unambiguous (exit Present, not toggle overview)
        center: true,
        transition: "slide",
        plugins: [], // NO markdown/highlight — we bring sanitized HTML
      });
      deckRef.current = deck;
      try {
        await deck.initialize();
        deck.sync();
        hostRef.current?.focus?.();
      } catch {
        /* ignore init races on fast unmount */
      }
    })();
    return () => {
      alive = false;
      const d = deckRef.current;
      deckRef.current = null;
      // StrictMode's first cycle never reaches `new Reveal`: the `alive` guard
      // above short-circuits after the dynamic import resolves, so deckRef is
      // still null here and there is nothing to destroy. The microtask deferral
      // is belt-and-braces for a rapid non-Strict mount/unmount.
      Promise.resolve().then(() => {
        try {
          d?.destroy();
        } catch {}
      });
    };
  }, []);

  // Re-sync the deck when the slide set changes (note edited).
  useEffect(() => {
    deckRef.current?.sync?.();
  }, [slidesHtml]);

  // Resolve relative attachment images -> blob URLs (Browser mode only), mirroring
  // EditorPane. Scratchpad has no binary, so resolveImageSrc yields null there.
  // resolveImageSrc caches the blob URL and owns its lifetime (revoked on vault
  // switch), so we do NOT revoke here — revoking a cached URL would break the
  // image on the next re-render, since every keystroke rebuilds the <section>
  // tree from markdown and re-resolves the same (now-dead) cached URL.
  const { resolveImageSrc } = v;
  useEffect(() => {
    const root = hostRef.current;
    if (!root) return;
    let cancelled = false;
    for (const img of [...root.querySelectorAll("img")]) {
      const src = img.getAttribute("src") || "";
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
  }, [slidesHtml, resolveImageSrc]);

  // reveal reads slides as <section> children of .slides; a horizontal group with
  // verticals is a <section> containing nested <section>s (reveal's 2-axis model).
  return (
    <div className={`reveal ${className || ""}`} ref={hostRef} tabIndex={-1}>
      <div className="slides">
        {slidesHtml.map((group, gi) =>
          group.length > 1 ? (
            <section key={gi}>
              {group.map((html, vi) => (
                <section key={vi} dangerouslySetInnerHTML={{ __html: html }} />
              ))}
            </section>
          ) : (
            <section key={gi} dangerouslySetInnerHTML={{ __html: group[0] }} />
          )
        )}
      </div>
    </div>
  );
}
