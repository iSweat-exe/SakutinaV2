import type { EventPost, EventPostStore } from "@/domain/community/event-post-store.ts";

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryEventPostStore implements EventPostStore {
  readonly posts = new Map<string, EventPost>();

  async save(post: EventPost): Promise<void> {
    this.posts.set(post.guildId, post);
  }

  async remove(guildId: string): Promise<void> {
    this.posts.delete(guildId);
  }

  async all(): Promise<readonly EventPost[]> {
    return [...this.posts.values()];
  }
}
