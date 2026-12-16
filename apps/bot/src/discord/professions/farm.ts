import { encodeId } from "@/discord/components/custom-id.ts";
import { discordTime, formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import type { ProfessionHandler } from "@/discord/professions/handlers.ts";
import { growthLabel, itemName } from "@/discord/professions/shared.ts";
import { button, buttonRow, selectRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { respondPrivately, update, type Repliable } from "@/discord/ui/replies.ts";
import { CROPS, FARMING_ID, seedIdOf, type PlotStatus } from "@/domain/professions/farming.ts";

const text = messages.job.farm;

export const BUY_QUANTITIES = [1, 5, 10] as const;

function plotLine(status: PlotStatus): string {
  const slot = status.slot + 1;

  switch (status.kind) {
    case "empty":
      return text.empty(slot);
    case "growing":
      return text.growing(slot, itemName(status.crop.id), discordTime(status.readyAt, "R"));
    case "ready":
      return text.ready(slot, itemName(status.crop.id), discordTime(status.witheredAt, "R"));
    case "withered":
      return text.withered(slot, itemName(status.crop.id));
  }
}

/** L'écran de la ferme : parcelles, graines, et les contrôles pour récolter, planter et acheter des graines. */
export async function buildFarmPanel(
  context: HandlerContext,
  guildId: string,
  ownerId: string,
  notes: readonly string[] = [],
): Promise<Panel> {
  const [farm, { currencyName }] = await Promise.all([
    context.farmingService.farm(guildId, ownerId),
    context.guildService.settings(guildId),
  ]);
  const harvestable = farm.plots.some((plot) => plot.kind === "ready" || plot.kind === "withered");
  const seeds = [...farm.seeds].map(([id, quantity]) => `**${itemName(id)}** ×${quantity}`);
  const planting = CROPS.filter((crop) => (farm.seeds.get(seedIdOf(crop.id)) ?? 0) > 0 && farm.level >= crop.minLevel);
  const buying = CROPS.filter((crop) => farm.level >= crop.minLevel);
  const rows = [
    buttonRow(
      button({ id: encodeId("fm", "harvest", ownerId), label: text.harvest, intent: "success", disabled: !harvestable }),
      button({ id: encodeId("fm", "refresh", ownerId), label: text.refresh }),
    ),
  ];

  if (planting.length > 0) {
    rows.push(
      selectRow({
        id: encodeId("fm", "plant", ownerId),
        placeholder: text.plantPlaceholder,
        options: planting.map((crop) => ({
          label: text.plantOption(itemName(crop.id), farm.seeds.get(seedIdOf(crop.id)) ?? 0),
          value: crop.id,
          description: `${growthLabel(crop.growMs)} · ${text.yieldAbout(crop.yield)}`,
        })),
      }),
    );
  }

  rows.push(
    selectRow({
      id: encodeId("fm", "buy", ownerId),
      placeholder: text.buyPlaceholder,
      options: buying.flatMap((crop) =>
        BUY_QUANTITIES.map((quantity) => ({
          label: text.buyOption(itemName(seedIdOf(crop.id)), quantity, formatCoins(crop.seedPrice * quantity, currencyName)),
          value: `${crop.id}:${quantity}`,
          description: text.buyDescription(growthLabel(crop.growMs), text.yieldAbout(crop.yield), String(crop.price)),
        })),
      ),
    }),
  );

  return createPanel({
    category: "economy",
    title: text.title,
    description: [...notes, text.level(farm.level, farm.xp)].join("\n"),
    fields: [
      { name: text.plots, value: farm.plots.map(plotLine).join("\n") },
      { name: text.seeds, value: seeds.length > 0 ? seeds.join("\n") : text.noSeeds },
    ],
    footer: text.sellHint,
    rows,
  });
}

/** `/job play farming` : l'écran de la ferme, visible de vous seul. */
export const farmingHandler: ProfessionHandler = {
  professionId: FARMING_ID,
  async play(interaction, context) {
    const panel = await buildFarmPanel(context, guildIdOf(interaction), interaction.user.id);

    await respondPrivately(interaction as Repliable, panel);
  },
};

/** Met l'écran de la ferme à jour (composant) avec des notes en tête. */
export async function updateFarm(
  interaction: Parameters<typeof update>[0],
  context: HandlerContext,
  ownerId: string,
  notes: readonly string[] = [],
): Promise<void> {
  await update(interaction, await buildFarmPanel(context, guildIdOf(interaction), ownerId, notes));
}
