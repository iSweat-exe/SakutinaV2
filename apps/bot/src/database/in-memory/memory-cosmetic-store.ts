import type { CosmeticStore } from "@/domain/casino/cosmetic-store.ts";

/** Development and test storage: lost on restart. */
export class MemoryCosmeticStore implements CosmeticStore {
  private readonly items = new Map<string, Set<string>>();

  async owned(guildId: string, memberId: string): Promise<readonly string[]> {
    return [...(this.items.get(`${guildId}:${memberId}`) ?? [])];
  }

  async add(guildId: string, memberId: string, item: string): Promise<boolean> {
    const set = this.items.get(`${guildId}:${memberId}`) ?? new Set<string>();

    this.items.set(`${guildId}:${memberId}`, set);

    if (set.has(item)) return false;

    set.add(item);

    return true;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    this.items.delete(`${guildId}:${memberId}`);
  }
}
