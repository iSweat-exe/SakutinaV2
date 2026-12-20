import type { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import { AVATAR_MAX_BYTES } from "@/domain/phaethon/phaethon-rules.ts";
import { logger } from "@/shared/logger.ts";

const FETCH_TIMEOUT_MS = 5_000;
/** Discord rate-limits nothing on its CDN, but a burst of changes must not pile up downloads. */
const MAX_IN_FLIGHT = 20;
const inFlight = new Set<string>();

type AvatarSink = Pick<PhaethonService, "hasAvatar" | "saveAvatar">;

/**
 * Keeps a small WebP thumbnail of a profile picture. Discord resizes and re-encodes on its side (`size` and `.webp` in
 * the URL), so the bot never decodes an image: it downloads a few kilobytes and stores them as they are.
 */
export async function captureAvatar(
  phaethon: AvatarSink,
  guildIds: readonly string[],
  memberId: string,
  hash: string | null,
  url: string | null,
): Promise<void> {
  if (!hash || !url || guildIds.length === 0) {
    return;
  }

  const key = `${memberId}:${hash}`;

  if (inFlight.has(key) || inFlight.size >= MAX_IN_FLIGHT) {
    return;
  }

  inFlight.add(key);

  try {
    const missing: string[] = [];

    for (const guildId of guildIds) {
      if (!(await phaethon.hasAvatar(guildId, memberId, hash))) {
        missing.push(guildId);
      }
    }

    if (missing.length === 0) {
      return;
    }

    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

    if (!response.ok) {
      return;
    }

    const image = new Uint8Array(await response.arrayBuffer());

    if (image.byteLength > AVATAR_MAX_BYTES) {
      return;
    }

    for (const guildId of missing) {
      await phaethon.saveAvatar(guildId, memberId, hash, image);
    }
  } catch (error) {
    logger.warn("Avatar thumbnail not kept", { memberId, error: error instanceof Error ? error.message : String(error) });
  } finally {
    inFlight.delete(key);
  }
}
