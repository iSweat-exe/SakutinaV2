import { useEffect, useRef, useState } from "react";

import type { ErrorCode } from "@sakutina/activity-protocol";
import { errors } from "@/shared/net/messages.ts";

const SHOWN_MS = 2_800;

/**
 * The refusal the server just sent, as French text, for a few seconds. `errorAt` tells a fresh refusal from one the
 * screen already showed (or one received before it opened).
 */
export function useErrorToast(
  error: ErrorCode | null,
  errorAt: number,
  messages: Readonly<Partial<Record<ErrorCode, string>>> = errors,
): string | null {
  const [shown, setShown] = useState<string | null>(null);
  const seen = useRef(errorAt);

  useEffect(() => {
    if (!error || errorAt === seen.current) return;

    seen.current = errorAt;
    setShown(messages[error] ?? errors[error]);

    const timer = setTimeout(() => setShown(null), SHOWN_MS);

    return () => clearTimeout(timer);
  }, [error, errorAt, messages]);

  return shown;
}
