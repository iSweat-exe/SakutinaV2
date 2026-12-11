import type { ActivityRoomStore } from "@/domain/casino/activity-room-store.ts";
import { logger } from "@/shared/logger.ts";
import type { TableRegistry } from "@/tables/table-room.ts";

/** The panel treats a row older than 90 s as gone, so this must stay well under that. */
export const SNAPSHOT_EVERY_MS = 15_000;

/** Publishes the open rooms to the store now and then; `stop` also clears them so the panel shows none once the bot is down. */
export function startRoomSnapshots(
  registry: TableRegistry,
  store: ActivityRoomStore,
  everyMs = SNAPSHOT_EVERY_MS,
): Readonly<{ stop: () => Promise<void>; publishNow: () => Promise<void> }> {
  const publishNow = async () => {
    try {
      await store.publish(registry.snapshots(), new Date());
    } catch (error) {
      logger.warn("Activity room snapshot failed", { error: error instanceof Error ? error.message : String(error) });
    }
  };
  const timer = setInterval(() => void publishNow(), everyMs);

  timer.unref?.();

  return {
    publishNow,
    stop: async () => {
      clearInterval(timer);
      await store.publish([], new Date()).catch(() => undefined);
    },
  };
}
