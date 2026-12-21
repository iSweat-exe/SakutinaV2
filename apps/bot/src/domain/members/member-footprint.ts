/** Where a member has left data, so that `/me forget` also reaches the servers the bot has left. */
export interface MemberFootprint {
  /** Servers holding data about the member, or `null` when the storage cannot tell (every known server must then be visited). */
  guildsOf(memberId: string): Promise<readonly string[] | null>;
}

export const unknownFootprint: MemberFootprint = { guildsOf: async () => null };
