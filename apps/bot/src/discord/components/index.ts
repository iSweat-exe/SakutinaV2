import { changelogComponents } from "@/discord/components/changelog.ts";
import { achievementsComponents } from "@/discord/components/achievements.ts";
import { balanceComponents } from "@/discord/components/balance.ts";
import { blackjackComponents } from "@/discord/components/blackjack.ts";
import { casinoReplayComponents } from "@/discord/components/casino-replay.ts";
import { eventComponents } from "@/discord/components/events.ts";
import { forgetComponents } from "@/discord/components/forget.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { historyComponents } from "@/discord/components/history.ts";
import { leaderboardComponents } from "@/discord/components/leaderboard.ts";
import { itemEditorComponents } from "@/discord/components/item-editor.ts";
import { searchComponents } from "@/discord/components/search.ts";
import { inventoryComponents } from "@/discord/components/inventory.ts";
import { shopComponents } from "@/discord/components/shop.ts";
import { interactComponents } from "@/discord/components/interact.ts";
import { marryComponents } from "@/discord/components/marry.ts";
import { roleComponents } from "@/discord/components/roles.ts";
import { rolePanelComponents } from "@/discord/components/role-panels.ts";
import { ticketComponents } from "@/discord/components/tickets.ts";
import { statsComponents } from "@/discord/components/stats.ts";
import { bugComponents } from "@/discord/components/bug.ts";
import { farmComponents } from "@/discord/components/farm.ts";
import { fishingComponents } from "@/discord/components/fishing.ts";
import { jobComponents } from "@/discord/components/job.ts";
import { giveawayComponents } from "@/discord/components/giveaway.ts";
import { verificationComponents } from "@/discord/components/verification.ts";

/** Seule liste des gestionnaires de composants : un par espace de noms d'identifiant. */
export const componentHandlers: readonly ComponentHandler[] = [
  leaderboardComponents,
  verificationComponents,
  statsComponents,
  historyComponents,
  balanceComponents,
  forgetComponents,
  blackjackComponents,
  shopComponents,
  inventoryComponents,
  interactComponents,
  marryComponents,
  eventComponents,
  itemEditorComponents,
  searchComponents,
  casinoReplayComponents,
  achievementsComponents,
  changelogComponents,
  ticketComponents,
  rolePanelComponents,
  roleComponents,
  jobComponents,
  farmComponents,
  fishingComponents,
  bugComponents,
  giveawayComponents,
];

export function findComponentHandler(namespace: string): ComponentHandler | undefined {
  return componentHandlers.find((handler) => handler.namespace === namespace);
}
