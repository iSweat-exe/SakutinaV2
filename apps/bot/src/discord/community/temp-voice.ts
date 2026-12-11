import { ChannelType, PermissionFlagsBits, type Client, type GuildMember, type VoiceBasedChannel, type VoiceState } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { enteredHub, tempVoiceName } from "@/domain/community/temp-voice.ts";
import { logger } from "@/shared/logger.ts";

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const REASON = "Vocal temporaire";

/** Créations en cours : un membre qui clique dix fois sur le salon d'origine n'obtient qu'un salon. */
const creating = new Set<string>();

/** Le bot est en train de créer un vocal temporaire sur ce serveur : le journal n'annonce pas ce salon-là. */
export const tempVoiceBusy = (guildId: string) => [...creating].some((key) => key.startsWith(`${guildId}:`));

/** Il ne reste que des bots (ou personne) : le salon peut disparaître. */
const hasNoHuman = (channel: VoiceBasedChannel) => channel.members.every((member) => member.user.bot);

/** Le bot peut-il créer des salons et déplacer des membres ? Sans cela, rien n'est tenté. */
function canManage(member: GuildMember): boolean {
  return member.guild.members.me?.permissions.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers]) ?? false;
}

/** Supprime un vocal temporaire et l'oublie (même si Discord l'avait déjà supprimé). */
async function remove({ communityService }: HandlerContext, channel: VoiceBasedChannel): Promise<void> {
  await channel
    .delete(REASON)
    .catch((error: unknown) =>
      logger.warn("Could not delete a temporary voice channel", { channelId: channel.id, error: errorText(error) }),
    );
  await communityService.releaseTempVoice(channel.id);
}

/**
 * Entrer dans le salon d'origine crée un vocal au nom du membre, juste à côté, et l'y déplace ; le vocal disparaît quand
 * plus aucun humain n'y est. Un membre n'a qu'un vocal à la fois : il retrouve le sien s'il en a déjà un.
 */
async function createFor(context: HandlerContext, member: GuildMember, hub: VoiceBasedChannel): Promise<void> {
  const { communityService } = context;
  const key = `${member.guild.id}:${member.id}`;

  if (creating.has(key) || !canManage(member)) {
    return;
  }

  creating.add(key);

  try {
    const owned = await communityService.tempVoiceOwnedBy(member.guild.id, member.id);
    const existing = owned ? member.guild.channels.cache.get(owned.channelId) : undefined;

    if (existing?.isVoiceBased()) {
      await member.voice.setChannel(existing, REASON);
      return;
    }

    if (owned) {
      // Son ancien vocal n'existe plus : on l'oublie et on lui en crée un autre.
      await communityService.releaseTempVoice(owned.channelId);
    }

    const { voice } = await communityService.settings(member.guild.id);
    const channel = await member.guild.channels.create({
      name: tempVoiceName(voice.nameTemplate, member.displayName),
      type: ChannelType.GuildVoice,
      parent: hub.parentId,
      userLimit: voice.userLimit,
      bitrate: hub.bitrate,
      // Le propriétaire gère son salon (nom, limite, expulsions) ; rien d'autre ne lui est donné.
      permissionOverwrites: [{ id: member.id, allow: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] }],
      reason: `${REASON} de ${member.displayName}`,
    });

    // Suivi avant le déplacement : un arrêt entre les deux laisse un salon que le balayage du démarrage retrouve.
    await communityService.registerTempVoice(member.guild.id, channel.id, member.id);

    try {
      await member.voice.setChannel(channel, REASON);
    } catch {
      // Le membre est parti entre-temps : personne n'y entrera, inutile de le garder.
      await remove(context, channel);
    }
  } catch (error) {
    logger.warn("Could not create a temporary voice channel", { guildId: member.guild.id, error: errorText(error) });
  } finally {
    creating.delete(key);
  }
}

/** Branché sur `voiceStateUpdate` : création à l'entrée dans le salon d'origine, suppression quand un vocal temporaire se vide. */
export async function handleTempVoice(context: HandlerContext, oldState: VoiceState, newState: VoiceState): Promise<void> {
  const member = newState.member ?? oldState.member;

  if (!member || member.user.bot) {
    return;
  }

  const { communityService } = context;
  const { voice } = await communityService.settings(newState.guild.id);

  if (enteredHub(voice, oldState.channelId, newState.channelId) && newState.channel) {
    await createFor(context, member, newState.channel);
  }

  const left = oldState.channel;

  // Un seul accès à la base, et seulement quand le salon quitté vient de se vider.
  if (left && oldState.channelId !== newState.channelId && hasNoHuman(left) && (await communityService.tempVoice(left.id))) {
    await remove(context, left);
  }
}

/**
 * Au démarrage : les vocaux temporaires supprimés pendant l'arrêt sont oubliés, ceux qui se sont vidés sont supprimés.
 */
export async function sweepTempVoice(context: HandlerContext, client: Client): Promise<number> {
  let removed = 0;

  for (const tracked of await context.communityService.allTempVoice()) {
    const guild = client.guilds.cache.get(tracked.guildId);

    // Serveur indisponible ou quitté : on ne sait rien de ses salons (le départ du serveur les fait oublier).
    if (!guild) {
      continue;
    }

    const channel = guild.channels.cache.get(tracked.channelId);

    if (!channel?.isVoiceBased()) {
      await context.communityService.releaseTempVoice(tracked.channelId);
      removed += 1;
    } else if (hasNoHuman(channel)) {
      await remove(context, channel);
      removed += 1;
    }
  }

  return removed;
}
