import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { itemName, professionName, rarityName } from "@/discord/professions/shared.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { PROFESSIONS } from "@/domain/professions/catalog.ts";
import type { ProfessionStatus, Quote } from "@/domain/professions/profession-service.ts";

const text = messages.job;

/** `/job list` : chaque métier, son état pour le membre et son prix d'accès. */
export function buildListPanel(statuses: readonly ProfessionStatus[], currency: string): Panel {
  return createPanel({
    category: "economy",
    title: text.list.title,
    description: text.list.intro,
    fields: statuses.map((status) => ({
      name: professionName(status.professionId),
      value: [
        text.professions[status.professionId]?.tagline ?? "",
        status.unlocked ? text.list.unlocked(status.level, status.xp) : text.list.locked(formatCoins(status.unlockPrice, currency)),
      ]
        .filter(Boolean)
        .join("\n"),
    })),
  });
}

/** Confirmation d'un accès payant : le métier ne se débloque qu'au clic. */
export function buildUnlockConfirm(professionId: string, price: number, ownerId: string, currency: string): Panel {
  return createPanel({
    category: "economy",
    title: text.choose.title,
    description: text.choose.confirm(professionName(professionId), formatCoins(price, currency)),
    rows: [
      buttonRow(
        button({
          id: encodeId("jb", "unlock", ownerId, professionId),
          label: text.choose.confirmButton(formatCoins(price, currency)),
          intent: "success",
        }),
        button({ id: encodeId("jb", "cancel", ownerId), label: text.choose.cancelButton }),
      ),
    ],
  });
}

/** Sélecteur de jeu quand plusieurs métiers sont débloqués : un bouton par métier. */
export function buildPlayPicker(professionIds: readonly string[], ownerId: string): Panel {
  return createPanel({
    category: "economy",
    title: text.play.title,
    description: text.play.pick,
    rows: [
      buttonRow(
        ...professionIds.map((professionId) =>
          button({
            id: encodeId("jb", "play", ownerId, professionId),
            label: text.play.open(professionName(professionId)),
            intent: "primary",
          }),
        ),
      ),
    ],
  });
}

/** `/job inventory` : intrants et produits, valeur de revente du moment, bouton « Tout vendre ». */
export async function buildInventoryPanel(context: HandlerContext, guildId: string, ownerId: string, notice?: string): Promise<Panel> {
  const [view, { currencyName }] = await Promise.all([
    context.professionService.inventory(guildId, ownerId),
    context.guildService.settings(guildId),
  ]);
  const inputs = view.stacks.filter((stack) => stack.item.kind === "input");
  const products = view.stacks.filter((stack) => stack.item.kind === "product");
  const fields = [
    ...(inputs.length > 0
      ? [
          {
            name: text.inventory.inputs,
            value: inputs
              .map((stack) => text.inventory.line(itemName(stack.item.id), stack.quantity, rarityName(stack.item.rarity)))
              .join("\n"),
          },
        ]
      : []),
    ...(products.length > 0
      ? [
          {
            name: text.inventory.products,
            value: products
              .map((stack) =>
                text.inventory.value(
                  itemName(stack.item.id),
                  stack.quantity,
                  rarityName(stack.item.rarity),
                  formatCoins(stack.value, currencyName),
                ),
              )
              .join("\n"),
          },
        ]
      : []),
  ];

  return createPanel({
    category: "economy",
    title: text.inventory.title,
    description: [notice, view.stacks.length === 0 ? text.inventory.empty : text.inventory.total(formatCoins(view.total, currencyName))]
      .filter(Boolean)
      .join("\n"),
    fields,
    rows:
      products.length > 0
        ? [buttonRow(button({ id: encodeId("jb", "sellAll", ownerId), label: text.inventory.sellAll, intent: "success" }))]
        : [],
  });
}

/** `/job market` : les prix du moment de chaque produit, d'après l'offre et la demande du serveur. */
export function buildMarketPanel(
  market: ReadonlyArray<Readonly<{ professionId: string; quotes: readonly Quote[] }>>,
  currency: string,
): Panel {
  return createPanel({
    category: "economy",
    title: text.market.title,
    description: text.market.intro,
    fields: market
      .filter((entry) => PROFESSIONS.some((profession) => profession.id === entry.professionId))
      .map((entry) => ({
        name: professionName(entry.professionId),
        value: entry.quotes
          .map((quote) =>
            text.market.line(
              itemName(quote.item.id),
              formatCoins(quote.price, currency),
              quote.percent,
              formatCoins(quote.item.basePrice, currency),
            ),
          )
          .join("\n"),
      })),
  });
}
