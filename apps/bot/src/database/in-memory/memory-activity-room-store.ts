import type { ActivityRoomRow, ActivityRoomStore } from "@/domain/casino/activity-room-store.ts";

/** Stockage de développement et de test : le dernier instantané publié. */
export class MemoryActivityRoomStore implements ActivityRoomStore {
  rooms: readonly ActivityRoomRow[] = [];

  async publish(rooms: readonly ActivityRoomRow[]): Promise<void> {
    this.rooms = rooms;
  }
}
