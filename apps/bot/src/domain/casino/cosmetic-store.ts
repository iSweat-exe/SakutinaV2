/** Cosmetics bought in the Activity shop, per member and server (`slot:id` keys). */
export interface CosmeticStore {
  owned(guildId: string, memberId: string): Promise<readonly string[]>;
  /** `false` when the member already had it. */
  add(guildId: string, memberId: string, item: string, at: Date): Promise<boolean>;
  /** `/me forget`: everything this member bought on this server. */
  forget(guildId: string, memberId: string): Promise<void>;
}
