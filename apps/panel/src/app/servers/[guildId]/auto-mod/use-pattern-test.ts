"use client";

import { useEffect, useState } from "react";

export type PatternTest = "idle" | "match" | "none" | "slow";

const TIMEOUT_MS = 300;

/** Whether `pattern` (already known to be valid) matches `text`, computed in a worker stopped after 300 ms. */
export function usePatternTest(pattern: string, text: string): PatternTest {
  const [result, setResult] = useState<Readonly<{ key: string; value: PatternTest }> | null>(null);
  const key = JSON.stringify([pattern, text]);
  const idle = !pattern || !text;

  useEffect(() => {
    if (idle) return;

    const worker = new Worker(new URL("./pattern-test.worker.ts", import.meta.url));
    const timer = window.setTimeout(() => {
      worker.terminate();
      setResult({ key, value: "slow" });
    }, TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<boolean>) => {
      window.clearTimeout(timer);
      worker.terminate();
      setResult({ key, value: event.data ? "match" : "none" });
    };
    worker.postMessage({ pattern, text });

    return () => {
      window.clearTimeout(timer);
      worker.terminate();
    };
  }, [idle, key, pattern, text]);

  // A previous answer is kept until the next one arrives, so the text does not flicker while typing.
  return idle ? "idle" : (result?.value ?? "idle");
}
