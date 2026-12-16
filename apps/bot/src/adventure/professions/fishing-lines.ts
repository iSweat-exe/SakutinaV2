import { REEL_GRACE_MS } from "@/domain/professions/fishing.ts";
import type { FishingService } from "@/domain/professions/fishing-service.ts";
import { logger } from "@/shared/logger.ts";

const keyOf = (guildId: string, memberId: string) => `${guildId}:${memberId}`;

/**
 * Lines cast from the Activity. The rules live in `FishingService` (every transition is atomic in the database); this only
 * owns the timers the service never starts: the bite, then the end of the reel-in window. A line this process does not own
 * (cast from Discord, whose message the Discord handler keeps up to date) is never reeled from here.
 */
export class FishingLines {
  private readonly lines = new Map<string, Array<ReturnType<typeof setTimeout>>>();

  constructor(private readonly fishing: FishingService) {}

  owns(guildId: string, memberId: string): boolean {
    return this.lines.has(keyOf(guildId, memberId));
  }

  /** The line is in the water: the bite is due at `biteAt`. */
  start(guildId: string, memberId: string, biteAt: Date): void {
    this.release(guildId, memberId);

    const timer = setTimeout(() => void this.bite(guildId, memberId), Math.max(biteAt.getTime() - Date.now(), 0));

    this.lines.set(keyOf(guildId, memberId), [timer]);
  }

  /** The line is done (reeled, escaped or abandoned). */
  release(guildId: string, memberId: string): void {
    for (const timer of this.lines.get(keyOf(guildId, memberId)) ?? []) {
      clearTimeout(timer);
    }

    this.lines.delete(keyOf(guildId, memberId));
  }

  /** Shutdown: the lines still in the water are abandoned at the next start, bait refunded. */
  dispose(): void {
    for (const timers of this.lines.values()) {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    }

    this.lines.clear();
  }

  private async bite(guildId: string, memberId: string): Promise<void> {
    try {
      const expiresAt = await this.fishing.bite(guildId, memberId);

      if (!expiresAt) {
        this.release(guildId, memberId);

        return;
      }

      // The grace covers latency: the service itself refuses to expire the line before it has elapsed.
      const timer = setTimeout(
        () => void this.expire(guildId, memberId),
        Math.max(expiresAt.getTime() - Date.now(), 0) + REEL_GRACE_MS + 50,
      );

      this.lines.set(keyOf(guildId, memberId), [timer]);
    } catch (error) {
      logger.warn("Activity fishing bite failed", { error: error instanceof Error ? error.message : String(error) });
      this.release(guildId, memberId);
    }
  }

  private async expire(guildId: string, memberId: string): Promise<void> {
    try {
      await this.fishing.expire(guildId, memberId);
    } catch (error) {
      logger.warn("Activity fishing expiry failed", { error: error instanceof Error ? error.message : String(error) });
    } finally {
      this.release(guildId, memberId);
    }
  }
}
