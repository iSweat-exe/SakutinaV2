import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { itemName, rarityName } from "@/discord/professions/shared.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, errorPanel, infoPanel, successPanel, warningPanel, type Panel } from "@/discord/ui/panels.ts";
import { BAIT_ID, BITE_WINDOW_MS, type Fish } from "@/domain/professions/fishing.ts";
import { itemOf } from "@/domain/professions/catalog.ts";

const text = messages.job.fishing;

/** Le message public de la pêche, tant que rien ne mord. */
export const castingPanel = (name: string): Panel =>
  infoPanel({ category: "economy", title: text.waitingTitle(name), description: `${text.waiting}\n-# ${text.waitingWarning}` });

/** Ça mord : la réaction de pêche est ajoutée au message ; le bouton sert de secours quand le bot ne peut pas réagir. */
export const bitingPanel = (name: string, ownerId: string): Panel =>
  warningPanel({
    category: "economy",
    title: text.bitingTitle(name),
    description: text.biting(Math.round(BITE_WINDOW_MS / 1_000)),
    rows: [buttonRow(button({ id: encodeId("fs", "reel", ownerId), label: text.reelButton, intent: "success" }))],
  });

export const caughtPanel = (name: string, fish: Fish, price: string, xp: number, levelUp: number | null): Panel =>
  successPanel({
    category: "economy",
    title: text.caughtTitle(name),
    description: [
      text.caught(itemName(fish.id), rarityName(fish.rarity), price),
      text.xp(xp),
      levelUp ? text.levelUp(levelUp) : null,
      `-# ${text.caughtHint}`,
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
  });

export const escapedPanel = (name: string): Panel =>
  errorPanel({ category: "economy", title: text.escapedTitle(name), description: text.escaped });

export const earlyPanel = (name: string): Panel =>
  errorPanel({ category: "economy", title: text.earlyTitle(name), description: text.early });

export const fastPanel = (name: string): Panel => errorPanel({ category: "economy", title: text.fastTitle(name), description: text.fast });

export const interruptedPanel = (): Panel =>
  warningPanel({ category: "economy", title: text.interruptedTitle, description: text.interrupted });

/** Écran privé de la pêche : niveau, appâts, et les boutons pour lancer ou acheter des appâts. */
export function hubPanel(
  ownerId: string,
  level: number,
  xp: number,
  bait: number,
  baitPrice: number,
  currency: string,
  note?: string,
): Panel {
  const quantity = 5;

  return createPanel({
    category: "economy",
    title: text.title,
    description: [note, text.status(level, xp, bait), bait === 0 ? text.noBait : text.openHint].filter(Boolean).join("\n"),
    rows: [
      buttonRow(
        button({ id: encodeId("fs", "cast", ownerId), label: text.cast, intent: "primary", disabled: bait === 0 }),
        button({
          id: encodeId("fs", "bait", ownerId, quantity),
          label: text.buyBait(quantity, formatCoins(baitPrice * quantity, currency)),
        }),
      ),
    ],
  });
}

export const baitPrice = (): number => itemOf(BAIT_ID)?.basePrice ?? 0;
