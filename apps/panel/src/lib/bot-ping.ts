import "server-only";
import { botBaseUrl } from "./bot-health";

const SAMPLES = 3;
const TIMEOUT_MS = 4_000;

/**
 * Round-trip time from the panel's server to the bot, in ms: the median of a few requests to its health endpoint, or `null`
 * if it does not answer. Never cached (a cached ping would be a lie) and never throws.
 */
export async function measureBotPing(): Promise<number | null> {
  const times: number[] = [];

  for (let i = 0; i < SAMPLES; i += 1) {
    const start = performance.now();

    try {
      const response = await fetch(`${botBaseUrl()}/api/v1/health`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });

      await response.arrayBuffer();
      times.push(performance.now() - start);
    } catch {
      // A missed sample is simply left out.
    }
  }

  if (times.length === 0) {
    return null;
  }

  times.sort((a, b) => a - b);

  return Math.round(times[Math.floor(times.length / 2)]!);
}
