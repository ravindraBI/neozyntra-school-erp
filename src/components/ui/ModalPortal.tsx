"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface ModalPortalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  maxWidthClass?: string;
  overlayClassName?: string;
  panelClassName?: string;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

/**
 * Viewport-safe accessible modal portal:
 * - Renders directly into `document.body` so ancestor `transform`/`overflow` can never clip it
 *   behind the fixed Topbar or Sidebar.
 * - Uses `overflow-y-auto` + `items-start` + `my-auto` so tall modals on short viewports
 *   (e.g. `1024x640`) never clip their header/first field above the viewport.
 * - Locks body scroll, closes on Escape, traps Tab focus, and restores focus on close.
 */
export function ModalPortal({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  maxWidthClass = "max-w-lg",
  overlayClassName = "",
  panelClassName = "",
  children,
}: ModalPortalProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;

    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus inside modal on open
    const panel = panelRef.current;
    if (panel) {
      const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusable.length > 0) {
        focusable[0].focus({ preventScroll: true });
      } else {
        panel.focus({ preventScroll: true });
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const nodes = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey) {
        if (
          document.activeElement === first ||
          !panelRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !panelRef.current.contains(document.activeElement)
      ) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      const toRestore = prevFocusedRef.current;
      if (toRestore && typeof toRestore.focus === "function") {
        window.setTimeout(() => toRestore.focus({ preventScroll: true }), 0);
      }
    };
  }, [open, mounted]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClick={() => onCloseRef.current()}
      className={`animate-ui-backdrop fixed inset-0 z-[100] overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-4 ${overlayClassName}`}
    >
      <div className="flex min-h-full items-start justify-center">
        <div
          ref={panelRef}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className={`animate-ui-modal my-auto flex max-h-[calc(100dvh-1.5rem)] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl outline-none dark:border-[#2C2C30] dark:bg-[#121212] sm:max-h-[calc(100dvh-2rem)] ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
