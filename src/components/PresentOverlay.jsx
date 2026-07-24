import { useEffect, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { IconButton } from "@alansynn/design";
import Deck from "./Deck.jsx";
import { useVault } from "../vault.jsx";

// Fullscreen presentation overlay. Renders the open note as a reveal.js deck
// covering the viewport; Esc (or the ✕) exits. Separate from the inline Slides
// preview — this is the kiosk/viewer, editor state is untouched underneath.
export default function PresentOverlay() {
  const v = useVault();
  const open = v.presentOpen;
  const rootRef = useRef(null);
  const prevFocusRef = useRef(null);

  // Capture the focused element before the Deck child mounts and steals focus
  // into itself, so we can return to it on exit. useLayoutEffect runs before the
  // Deck's passive init effect, so we read activeElement before it changes.
  useLayoutEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement;
  }, [open]);

  // Esc exits (capture, ahead of reveal's own listener); Tab is trapped inside
  // the overlay so keyboard/screen-reader users can't reach the editor behind it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        v.setPresentOpen(false);
        return;
      }
      if (e.key === "Tab") {
        const root = rootRef.current;
        if (!root) return;
        const focusable = root.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      const el = prevFocusRef.current;
      if (el && typeof el.focus === "function") {
        try {
          el.focus();
        } catch {}
      }
      prevFocusRef.current = null;
    };
  }, [open, v]);

  if (!open) return null;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[100] bg-bg"
      role="dialog"
      aria-modal="true"
      aria-label="Presentation"
    >
      <Deck markdown={v.activeContent} />
      <div className="absolute right-4 top-4 z-[101]">
        <IconButton
          variant="secondary"
          size="sm"
          onClick={() => v.setPresentOpen(false)}
          title="Exit (Esc)"
          aria-label="Exit presentation"
        >
          <X size={16} />
        </IconButton>
      </div>
    </div>
  );
}
