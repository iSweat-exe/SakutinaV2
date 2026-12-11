"use client";

import { useState, useTransition } from "react";
import type { ShopResult } from "@/app/servers/[guildId]/shop/actions";
import { number } from "@/lib/format";
import type { ItemEffect, ItemKind, ShopItem } from "@/lib/panel-db/shop/shop-schema";

export const KIND_LABELS: Record<ItemKind, string> = { role: "Role", boost: "Money boost", object: "Object", consumable: "Consumable" };
export const TARGET_LABELS = { work: "/economy work", daily: "/economy daily", interest: "Bank interest" } as const;

/** What an active effect of a member's inventory is called (`member_effect.kind`). */
export const EFFECT_LABELS: Record<string, string> = {
  boost_work: `Boost on ${TARGET_LABELS.work}`,
  boost_daily: `Boost on ${TARGET_LABELS.daily}`,
  boost_interest: `Boost on ${TARGET_LABELS.interest}`,
  tax_shield: "Tax shield",
};

/** 90 → "1 min", 7200 → "2 h", 86400 → "1 d". */
export function formatSeconds(seconds: number): string {
  if (seconds % 86_400 === 0) return `${number(seconds / 86_400)} d`;
  if (seconds % 3_600 === 0) return `${number(seconds / 3_600)} h`;

  return `${number(Math.round(seconds / 60))} min`;
}

export const multiplier = (percent: number) => `×${(percent / 100).toFixed(2).replace(/0$/, "").replace(/\.0$/, "")}`;

/** "Mar 4, 18:30 UTC". */
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export function effectSummary(effect: ItemEffect): string {
  switch (effect.type) {
    case "none":
      return "A collectible with no effect";
    case "role":
      return `Gives role ${effect.roleId} ${effect.durationSeconds === null ? "for good" : `for ${formatSeconds(effect.durationSeconds)}`}`;
    case "boost":
      return `${multiplier(effect.percent)} on ${effect.targets.map((target) => TARGET_LABELS[target]).join(", ")} for ${formatSeconds(effect.durationSeconds)}`;
    case "money":
      return effect.min === effect.max ? `Pays ${number(effect.min)}` : `Pays ${number(effect.min)} to ${number(effect.max)}`;
    case "work_reset":
      return "Resets the /economy work cooldown";
    case "tax_shield":
      return `Skips the weekly tax for ${formatSeconds(effect.durationSeconds)}`;
  }
}

export const itemLabel = (item: Pick<ShopItem, "icon" | "name">) => (item.icon ? `${item.icon} ${item.name}` : item.name);

export type Notice = Readonly<{ tone: "ok" | "error"; text: string }>;

/** Runs a server action in a transition and keeps its outcome as a message. */
export function useShopAction() {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  function run<T>(action: () => Promise<ShopResult<T>>, onDone: (data: T) => void, done: string) {
    setNotice(null);
    start(async () => {
      const result = await action();

      if (result.ok) {
        onDone(result.data);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    });
  }

  return { pending, notice, run, clear: () => setNotice(null) };
}
