"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
export default function EntryActions({
  children,
  actions,
  enabled,
  className,
  siteWide = false,
}: {
  children: ReactNode;
  actions: ReactNode;
  enabled: boolean;
  className?: string;
  siteWide?: boolean;
}) {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const entry = useRef<HTMLDivElement>(null),
    menu = useRef<HTMLDivElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    held = useRef(false);
  function cancel() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  function open(x: number, y: number) {
    if (enabled)
      setPosition({
        x: Math.max(8, Math.min(x, window.innerWidth - 210)),
        y: Math.max(8, Math.min(y, window.innerHeight - 140)),
      });
  }
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!position) return;
    menu.current
      ?.querySelector<HTMLElement>("a,button")
      ?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setPosition(null);
    }
    function dismiss() {
      setPosition(null);
    }
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [position]);
  return (
    <div
      ref={entry}
      className={className}
      tabIndex={enabled ? 0 : undefined}
      aria-keyshortcuts={enabled ? "Shift+F10" : undefined}
      aria-haspopup={enabled ? "dialog" : undefined}
      onContextMenu={(e) => {
        if (!siteWide) e.stopPropagation();
        if (enabled) {
          e.preventDefault();
          e.stopPropagation();
          cancel();
          open(e.clientX, e.clientY);
        }
      }}
      onKeyDown={(e) => {
        if (!siteWide && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")))
          e.stopPropagation();
        if (
          enabled &&
          (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
        ) {
          e.preventDefault();
          e.stopPropagation();
          const rect = entry.current!.getBoundingClientRect();
          open(rect.left + 16, Math.max(16, rect.top + 16));
        }
      }}
      onPointerDown={(e) => {
        if (!siteWide && e.pointerType === "touch") e.stopPropagation();
        if (
          !enabled ||
          e.pointerType !== "touch" ||
          menu.current?.contains(e.target as Node)
        )
          return;
        e.stopPropagation();
        cancel();
        held.current = false;
        const { clientX, clientY } = e;
        timer.current = setTimeout(() => {
          held.current = true;
          open(clientX, clientY);
        }, 550);
      }}
      onPointerMove={cancel}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onClickCapture={(e) => {
        if (held.current) {
          if (!menu.current?.contains(e.target as Node)) e.preventDefault();
          held.current = false;
        }
      }}
    >
      {children}
      {position &&
        createPortal(
          <div
            ref={menu}
            className="entry-action-menu"
            role="dialog"
            aria-label={siteWide ? "Administrator actions" : "Entry actions"}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            style={{ left: position.x, top: position.y }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setPosition(null);
                entry.current?.focus();
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const items = Array.from(
                  menu.current!.querySelectorAll<HTMLElement>("a,button"),
                );
                const index = items.indexOf(
                  document.activeElement as HTMLElement,
                );
                items[
                  (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                    items.length
                ]?.focus();
              }
            }}
          >
            {actions}
          </div>,
          document.body,
        )}
    </div>
  );
}
