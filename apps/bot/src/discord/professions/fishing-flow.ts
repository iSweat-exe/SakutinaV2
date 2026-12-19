import { MessageFlags, type ChatInputCommandInteraction, type Client, type Message, type MessageComponentInteraction } from "discord.js";

import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { LiveCast } from "@/discord/professions/fishing-board.ts";
import {
  baitPrice,
  bitingPanel,
  castingPanel,
  caughtPanel,
  earlyPanel,
  escapedPanel,
  fastPanel,
  hubPanel,
  interruptedPanel,
} from "@/discord/professions/fishing-panels.ts";
import type { ProfessionHandler } from "@/discord/professions/handlers.ts";
import type { Panel } from "@/discord/ui/panels.ts";
import { removeLater } from "@/discord/ui/auto-cleanup.ts";
import {
  deleteViaInteraction,
  editPosted,
  editViaInteraction,
  respondPrivately,
  respondPublic,
  type Repliable,
} from "@/discord/ui/replies.ts";
import { BAIT_ID, FISHING_ID, REEL_GRACE_MS, type ReelOutcome } from "@/domain/professions/fishing.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import type { SettledCast } from "@/domain/professions/fishing-service.ts";
import { logger } from "@/shared/logger.ts";

/** La réaction que le joueur doit cliquer. */
export const REEL_EMOJI = "\u{1F3A3}";

type CastInteraction = ChatInputCommandInteraction | MessageComponentInteraction;

const warn = (message: string, error: unknown, extra: Record<string, string> = {}) =>
  logger.warn(message, { ...extra, error: error instanceof Error ? error.message : String(error) });

/** Où en est le joueur : son écran privé (niveau, appâts, boutons). */
export async function buildHub(context: HandlerContext, guildId: string, memberId: string, note?: string): Promise<Panel> {
  const [state, { currencyName }] = await Promise.all([
    context.professionService.inventory(guildId, memberId),
    context.guildService.settings(guildId),
  ]);
  const overview = (await context.professionService.overview(guildId, memberId)).find((entry) => entry.professionId === FISHING_ID);

  if (!overview?.unlocked) {
    throw new ProfessionError("not_unlocked", { professionId: FISHING_ID });
  }

  const bait = state.stacks.find((stack) => stack.item.id === BAIT_ID)?.quantity ?? 0;

  return hubPanel(memberId, overview.level, overview.xp, bait, baitPrice(), currencyName, note);
}

/**
 * Lance la ligne : un appât est consommé, le message public annonce qu'un poisson peut mordre à tout moment, puis un
 * minuteur programme la touche. Sans appât, c'est l'écran privé de la pêche qui s'ouvre.
 */
export async function startCast(interaction: CastInteraction, context: HandlerContext): Promise<void> {
  const guildId = guildIdOf(interaction);
  const memberId = interaction.user.id;

  let biteAt: Date;

  try {
    ({ biteAt } = await context.fishingService.cast(guildId, memberId));
  } catch (error) {
    if (error instanceof ProfessionError && error.code === "no_bait") {
      await respondPrivately(interaction as Repliable, await buildHub(context, guildId, memberId));

      return;
    }

    throw error;
  }

  const name = interaction.user.displayName;

  try {
    const message = await respondPublic(interaction, castingPanel(name));

    await context.fishingService.attach(guildId, memberId, message.channelId, message.id);

    const live: LiveCast = {
      guildId,
      memberId,
      channelId: message.channelId,
      messageId: message.id,
      name,
      timers: [],
      // Le jeton de l'interaction (15 min) suffit pour toute la pêche et n'exige aucune permission dans le salon.
      edit: async (panel) => {
        await editViaInteraction(interaction, message.id, panel);
      },
      remove: async () => {
        await deleteViaInteraction(interaction, message.id);
      },
      react: async () => {
        await message.react(REEL_EMOJI);
      },
    };

    context.fishingBoard.put(live);
    live.timers.push(
      setTimeout(
        () => void onBite(context, live).catch((error: unknown) => warn("Fishing bite failed", error)),
        Math.max(biteAt.getTime() - Date.now(), 0),
      ),
    );
  } catch (error) {
    // Le message n'est pas parti : l'appât est rendu plutôt que perdu.
    await context.fishingService.abandon(guildId, memberId).catch(() => undefined);

    throw error;
  }
}

/** La touche : le message change, la réaction est ajoutée, la fenêtre de remontée s'ouvre. */
export async function onBite(context: HandlerContext, live: LiveCast): Promise<void> {
  const expiresAt = await context.fishingService.bite(live.guildId, live.memberId);

  if (!expiresAt) {
    context.fishingBoard.release(live.guildId, live.memberId);

    return;
  }

  live.timers.push(
    setTimeout(
      () => void onExpire(context, live).catch((error: unknown) => warn("Fishing expiry failed", error)),
      Math.max(expiresAt.getTime() - Date.now(), 0) + REEL_GRACE_MS + 50,
    ),
  );

  // Le bouton du message sert de secours : sans la permission d'ajouter des réactions, le joueur peut quand même remonter.
  await Promise.all([
    live
      .edit(bitingPanel(live.name, live.memberId))
      .catch((error: unknown) => warn("Fishing bite message failed", error, { guildId: live.guildId })),
    live.react().catch((error: unknown) => warn("Fishing reaction failed", error, { guildId: live.guildId })),
  ]);
}

/** La fenêtre est passée : le poisson s'échappe. */
export async function onExpire(context: HandlerContext, live: LiveCast): Promise<void> {
  if (!(await context.fishingService.expire(live.guildId, live.memberId))) {
    return;
  }

  context.fishingBoard.release(live.guildId, live.memberId);
  await live.edit(escapedPanel(live.name)).catch((error: unknown) => warn("Fishing expiry message failed", error));
  removeLater(live.remove);
}

async function panelFor(context: HandlerContext, live: LiveCast, outcome: ReelOutcome): Promise<Panel | null> {
  switch (outcome.kind) {
    case "none":
      return null;
    case "early":
      return earlyPanel(live.name);
    case "too_fast":
      return fastPanel(live.name);
    case "late":
      return escapedPanel(live.name);
    case "caught": {
      const [market, { currencyName }] = await Promise.all([
        context.professionService.market(live.guildId),
        context.guildService.settings(live.guildId),
      ]);
      const quote = market.find((entry) => entry.professionId === FISHING_ID)?.quotes.find((entry) => entry.item.id === outcome.fish.id);

      return caughtPanel(
        live.name,
        outcome.fish,
        formatCoins(quote?.price ?? outcome.fish.price, currencyName),
        outcome.xp,
        outcome.levelAfter > outcome.levelBefore ? outcome.levelAfter : null,
      );
    }
  }
}

/** Le joueur remonte la ligne (réaction ou bouton). Ne fait rien si la ligne n'est plus à l'eau. */
export async function reel(context: HandlerContext, guildId: string, memberId: string): Promise<ReelOutcome> {
  const live = context.fishingBoard.of(guildId, memberId);

  if (!live) {
    return { kind: "none" };
  }

  const outcome = await context.fishingService.reel(guildId, memberId);

  if (outcome.kind === "none") {
    return outcome;
  }

  context.fishingBoard.release(guildId, memberId);

  const panel = await panelFor(context, live, outcome);

  if (panel) {
    await live.edit(panel).catch((error: unknown) => warn("Fishing result message failed", error, { guildId }));
    removeLater(live.remove);
  }

  return outcome;
}

/** Une réaction sur un message : seule celle du propriétaire de la ligne, avec la bonne icône, remonte le poisson. */
export async function handleFishingReaction(
  context: HandlerContext,
  reaction: Readonly<{ messageId: string; emoji: string | null }>,
  userId: string,
): Promise<void> {
  if (reaction.emoji !== REEL_EMOJI) {
    return;
  }

  const live = context.fishingBoard.ofMessage(reaction.messageId);

  if (!live || live.memberId !== userId) {
    return;
  }

  await reel(context, live.guildId, userId);
}

/**
 * Lignes reprises après coup (redémarrage, minuteur perdu) : le message est mis à jour là où il est publié, sans jeton
 * d'interaction, avec les permissions du bot dans le salon. Un message disparu ou inaccessible n'est pas une erreur.
 */
export async function settleStale(client: Client, context: HandlerContext, settled: readonly SettledCast[]): Promise<void> {
  for (const entry of settled) {
    const live = context.fishingBoard.release(entry.guildId, entry.memberId);
    const panel = entry.kind === "abandoned" ? interruptedPanel() : escapedPanel(live?.name ?? "");

    try {
      if (live) {
        await live.edit(panel);
      } else if (entry.channelId && entry.messageId) {
        const channel = await client.channels.fetch(entry.channelId);

        if (channel?.isTextBased()) {
          await editPosted(channel, entry.messageId, panel);
          removeLater(() => channel.messages.delete(entry.messageId!));
        }
      }
      if (live) {
        removeLater(live.remove);
      }
    } catch (error) {
      warn("Could not update a stale fishing message", error, { guildId: entry.guildId });
    }
  }
}

/** `/job play fishing` : lancer la ligne. */
export const fishingHandler: ProfessionHandler = {
  professionId: FISHING_ID,
  play: startCast,
};
