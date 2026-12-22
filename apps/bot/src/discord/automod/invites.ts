import type { Message } from "discord.js";

import { inviteCodes } from "@/domain/moderation/automod.ts";

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_LIMIT = 1_000;
/** A message full of codes must not turn into as many requests to Discord. */
const MAX_LOOKUPS = 3;

const cache = new Map<string, { guildId: string | null; expiresAt: number }>();

async function guildOfInvite(message: Message<true>, code: string): Promise<string | null> {
  const hit = cache.get(code);

  if (hit && hit.expiresAt > Date.now()) return hit.guildId;

  const guildId = await message.client.fetchInvite(code).then(
    (invite) => invite.guild?.id ?? null,
    () => null,
  );

  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(code, { guildId, expiresAt: Date.now() + CACHE_TTL_MS });

  return guildId;
}

/** Whether the text invites to another server. A code that cannot be resolved counts as another server. */
export async function hasForeignInvite(message: Message<true>, text: string): Promise<boolean> {
  const { codes, thirdParty } = inviteCodes(text);

  if (thirdParty || codes.length > MAX_LOOKUPS) return true;

  for (const code of codes) {
    if (code === message.guild.vanityURLCode) continue;
    if ((await guildOfInvite(message, code)) !== message.guildId) return true;
  }

  return false;
}
