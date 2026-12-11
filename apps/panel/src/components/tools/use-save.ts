"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SaveResult } from "@/lib/panel-db/tools/save-result";

export type Notice = { tone: "ok" | "error"; text: string };

/** Runs a save action in a transition, keeps its outcome as the save bar's message and refreshes the page data. */
export function useSave() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  function run(action: () => Promise<SaveResult>, done = "Saved.", after?: () => void) {
    setNotice(null);
    start(async () => {
      const result = await action();

      setNotice(result.ok ? { tone: "ok", text: done } : { tone: "error", text: result.message });

      if (result.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  return { busy, notice, setNotice, run };
}
