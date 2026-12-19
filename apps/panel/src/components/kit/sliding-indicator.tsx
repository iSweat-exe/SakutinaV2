"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";

type Box = Readonly<{ x: number; y: number; w: number; h: number }>;

/**
 * A highlight that glides to whichever child matches `activeSelector` (a tab, the current menu entry). Only `transform`
 * and the box size animate, on an absolutely positioned layer: nothing around it moves. The container must be
 * `position: relative`; it receives `data-indicator-ready` once the first measure is done, so the active child can drop its
 * own background (until then, and on the server, the child paints it and nothing flashes).
 */
export function SlidingIndicator({
  container,
  activeSelector,
  className,
}: Readonly<{ container: RefObject<HTMLElement | null>; activeSelector: string; className?: string }>) {
  const [box, setBox] = useState<Box | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;

    const measure = () => {
      const active = root.querySelector<HTMLElement>(activeSelector);
      if (!active) {
        root.removeAttribute("data-indicator-ready");
        setBox(null);
        return;
      }
      root.setAttribute("data-indicator-ready", "");
      const next = { x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight };
      setBox((previous) =>
        previous && previous.x === next.x && previous.y === next.y && previous.w === next.w && previous.h === next.h ? previous : next,
      );
    };

    measure();
    const frame = requestAnimationFrame(() => setAnimate(true));
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    root.querySelectorAll<HTMLElement>("*").forEach((child) => child.parentElement === root && resize.observe(child));
    const mutation = new MutationObserver(measure);
    mutation.observe(root, { attributes: true, attributeFilter: ["data-state", "aria-current"], subtree: true, childList: true });

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      root.removeAttribute("data-indicator-ready");
    };
  }, [container, activeSelector]);

  if (!box) return null;

  return (
    <span
      aria-hidden="true"
      data-slot="sliding-indicator"
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-0",
        animate && "transition-[transform,width,height] duration-(--dur-slow) ease-(--ease-out-strong)",
        className,
      )}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }}
    />
  );
}
