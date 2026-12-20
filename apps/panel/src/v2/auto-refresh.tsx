"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-runs the server page every `ms` while the tab is visible; renders nothing. */
export function AutoRefresh({ ms }: Readonly<{ ms: number }>) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(timer);
  }, [router, ms]);

  return null;
}
